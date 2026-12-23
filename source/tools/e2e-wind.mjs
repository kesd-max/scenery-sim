/**
 * 风的验收（浏览器）：树冠 / 草 / 雨 / 飘落物有没有真的被风影响。
 *
 * ## 起因
 *
 * 用户："我觉得风还不明显，我觉得他应该影响植被和树叶还有雨的方向，
 * 哪怕我拉到最大值的风，也感觉不明显。"
 *
 * 排查结论有三条，这个脚本专门盯住它们：
 * 1. **树冠根本不动**（当时是静态实例化几何，注释里甚至写着"不随风摆动"）；
 * 2. **风向有三份互相矛盾的实现**（草用常量 (0.94,0.34)、叶写死 +X、
 *    雨是固定的 (-0.12, 0.05) 倾斜），所以"风"在画面上没有统一方向；
 * 3. **强度是线性的**，最大档只比标准档大一倍 → 滑块拉到顶几乎没变化。
 *
 * ## 怎么验（不是"看截图猜"）
 *
 * 1. **状态断言**：四套系统的 `windInfo` 必须同向、且强度在两端拉开量级
 *    （雨的最大档倾角要 > 25°）。这条防"着色器改了但没接线"。
 * 2. **运动断言（关键）**：把雨与飘落物隐藏，只留静态场景，
 *    让时钟继续走，隔 0.6 秒拍两张，算**画面下 60%** 的差分。
 *    - 最大风：树冠在动 → 差分明显 > 0；
 *    - 最小风：树冠几乎不动 → 差分接近 0。
 *    两者相比必须拉开 3 倍以上 —— 这就是"风真的变强了"的证据，
 *    而不是"我把某个系数改了"的自我安慰。
 *
 * 下方 60% 是刻意选的：天空的云在漂，会把全屏差分抬高，
 * 而树/草/地面都在下半屏。
 *
 * 用法：
 *   node tools/e2e-wind.mjs            # 最小档 + 最大档对比
 *   node tools/e2e-wind.mjs max        # 只拍最大档（出图看效果）
 */
import { chromium } from 'playwright-core';
import { freshLoad } from './e2e-util.mjs';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, '.workbuddy', 'shots');
const URL_BASE = process.env.FPS_URL ?? 'http://localhost:5173/';

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];
const findBrowser = () => {
  for (const p of CHROME_CANDIDATES) if (fs.existsSync(p)) return p;
  throw new Error('未找到 Chrome/Edge，请设置 CHROME_PATH');
};

/** 机位：主路正对树林与草地（下半屏全是树冠/草，几乎没天空） */
const VIEW = { eye: [0, 2.1, 30], look: [0, 1.7, -8] };

let fail = 0;
const check = (name, ok, detail = '') => {
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? '：' + detail : ''}`);
};

/**
 * 逐像素差分，只统计 `top` 以下的部分。
 *
 * threshold 给 6：树冠是 alpha 裁剪的硬边卡片，
 * 移动后"叶片边缘"处色差极大，6 已经能滤掉压缩噪声。
 */
async function diffRatio(bufA, bufB, topRatio = 0.4, threshold = 6) {
  const sharp = (await import('sharp')).default;
  const a = await sharp(bufA).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(bufB).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = a.info;
  if (width !== b.info.width || height !== b.info.height) throw new Error('两帧尺寸不一致');
  const y0 = Math.floor(height * topRatio);
  let hit = 0;
  let total = 0;
  for (let y = y0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      const d = Math.max(
        Math.abs(a.data[i] - b.data[i]),
        Math.abs(a.data[i + 1] - b.data[i + 1]),
        Math.abs(a.data[i + 2] - b.data[i + 2]),
      );
      if (d > threshold) hit++;
      total++;
    }
  }
  return hit / total;
}

async function hideUI(page) {
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const keep = new Set();
    let node = canvas;
    while (node && node !== document.body) {
      keep.add(node);
      node = node.parentElement;
    }
    const walk = (el) => {
      for (const child of el.children) {
        if (keep.has(child)) walk(child);
        else child.style.display = 'none';
      }
    };
    walk(document.body);
  });
}

/** 读风通道汇总（SceneManager.windInfo：四套系统 + 全局风向） */
async function windState(page) {
  return page.evaluate(() => {
    const sm = window.__fps.game.sceneManager;
    return {
      scale: sm.windInfo.scale,
      dir: sm.windInfo.dir,
      rain: sm.windInfo.rain,
      leaves: sm.windInfo.leaves,
      trees: sm.windInfo.trees,
      cover: sm.windInfo.cover,
      trunk: sm.windInfo.trunkCoherence,
    };
  });
}

async function main() {
  const only = process.argv[2];
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? findBrowser(),
    args: ['--enable-gpu', '--use-angle=default'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));

  await freshLoad(page, URL_BASE);

  const canvas = page.locator('canvas.viewport__canvas');

  /** 跑一档风力，返回 { state, motion } */
  async function runCase(scale, tag) {
    await page.evaluate((w) => {
      window.localStorage.setItem(
        'scenery.settings.v1',
        JSON.stringify({
          autoWeather: false,
          autoTime: false,
          weatherKey: 'downpour',
          seasonKey: 'autumn',
          leafStyle: 'autumn',
          timeKey: 'day',
          windScale: w,
        }),
      );
    }, scale);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__fps?.game), { timeout: 30000 });
    await page.waitForFunction(() => window.__fps?.game?.textures?.has?.('wall_block'), { timeout: 30000 });
    await page.waitForTimeout(900);
    await hideUI(page);
    await page.evaluate((v) => window.__fps.setFreeCamera(v.eye, v.look), VIEW);
    await page.waitForTimeout(500);

    const state = await windState(page);

    /// 先拍一张带雨的存档图（看雨丝倾角，这是"风影响雨"的直观证据）
    await canvas.screenshot({ path: path.join(OUT, `shot-wind-${tag}-full.png`) });

    /**
     * ---- 差分测量必须在**干燥**天气下做 ----
     *
     * 第一版在 downpour 下直接测，最小档也测出 5.6% 差分、最大档只有
     * 16.2%，比值 2.9 差一点点过不了 3 倍线。查下去发现抬高低档基线的
     * 不是风，而是**路面雨点涟漪**：涟漪由 uWetTime 驱动，与风力无关，
     * 却是满屏高频图案，每帧都在变 —— 它把"风的贡献"整个盖住了。
     *
     * 这跟"没有变化要配一个该有变化的对照"是同一个方法论问题：
     * 一个测不出差异的指标，先要确认它测的是**这一件事**。
     * 所以这里显式切到 clear（wetness = 0 → 涟漪彻底消失），
     * 再隐藏雨与飘落物，剩下的位移只可能来自树冠与草。
     */
    await page.evaluate(() => {
      window.__fps.setWeather('clear', true);
      window.__fps.game.sceneManager.rainField?.setVisible(false);
      window.__fps.game.sceneManager.leafField?.setVisible(false);
    });
    await page.waitForTimeout(700);

    const a = await canvas.screenshot();
    await page.waitForTimeout(600);
    const b = await canvas.screenshot();
    await canvas.screenshot({ path: path.join(OUT, `shot-wind-${tag}.png`) });
    const motion = await diffRatio(a, b);

    console.log(`  ${tag}: 风力 ${scale} → 树冠位移 ${state.trees?.strength?.toFixed(3)}m`
      + ` / 雨倾角 ${state.rain?.slantDeg?.toFixed(1)}° / 下 60% 差分 ${(motion * 100).toFixed(3)}%`);
    return { state, motion };
  }

  const lo = await runCase(0.2, 'lo');
  const hi = await runCase(2.2, 'hi');

  console.log('');

  /// ---- 1. 状态：四套同向 ----
  const dirs = [lo.state.rain, lo.state.leaves, lo.state.trees, lo.state.cover]
    .map((v) => (v && v.dir ? v.dir.map((n) => n.toFixed(2)).join(',') : 'null')).filter((d) => d !== 'null');
  check('四套系统都有风状态', dirs.length === 4, dirs.join(' | '));
  check('四套系统风向一致', new Set(dirs).size === 1, dirs.join(' | '));

  /**
   * ---- 1b. 树干与树冠必须共用同一阵风 ----
   *
   * 用户："大风的时候有些树叶整体离开树干，很出戏"。
   * 根因是树冠有位移、树干没有 —— 所以这里断言的不是"效果好不好看"，
   * 而是**两套材质拿到的是同一组数字**。只要有一条不等，
   * 那个 bug 就回来了。
   */
  const tc = hi.state.trunk;
  check('树干接了风（否则树冠会飘离树干）', Boolean(tc?.trunkPatched), tc ? `trunkPatched=${tc.trunkPatched}` : 'null');
  check(
    '树干与树冠风强一致',
    tc != null && tc.trunkStrength === tc.crownStrength,
    tc ? `${tc.trunkStrength} vs ${tc.crownStrength}` : 'null',
  );
  check(
    '树干与树冠时间一致',
    tc != null && tc.trunkTime === tc.crownTime,
    tc ? `${tc.trunkTime} vs ${tc.crownTime}` : 'null',
  );

  /// ---- 2. 状态：最小/最大档拉开量级 ----
  check('最小档雨几乎竖直（< 3°）', (lo.state.rain?.slantDeg ?? 99) < 3, `${lo.state.rain?.slantDeg?.toFixed(1)}°`);
  check('最大档雨明显倾斜（> 25°）', (hi.state.rain?.slantDeg ?? 0) > 25, `${hi.state.rain?.slantDeg?.toFixed(1)}°`);
  check(
    '最大档树冠位移 > 最小档 10 倍',
    (hi.state.trees?.strength ?? 0) > (lo.state.trees?.strength ?? 1) * 10,
    `${hi.state.trees?.strength?.toFixed(3)} vs ${lo.state.trees?.strength?.toFixed(3)}`,
  );
  check(
    '树冠位移上限压在 1m 内（超过就会脱离树干）',
    (hi.state.trees?.strength ?? 99) < 1.0,
    `${hi.state.trees?.strength?.toFixed(3)}m`,
  );
  check(
    '最大档草摆幅 ≥ 0.3m（草高 0.3~0.5m，属于明显倒伏）',
    (hi.state.cover?.strength ?? 0) >= 0.3,
    `${hi.state.cover?.strength?.toFixed(3)}m`,
  );

  /// ---- 3. 运动：树冠真的在动，且最大档动得更多 ----
  check('最大档：树冠在动（下 60% 差分 > 0.30%）', hi.motion > 0.003, `${(hi.motion * 100).toFixed(3)}%`);
  check(
    '最大档运动量 ≥ 最小档 3 倍',
    hi.motion > lo.motion * 3,
    `${(hi.motion * 100).toFixed(3)}% vs ${(lo.motion * 100).toFixed(3)}%`,
  );

  if (errors.length) {
    console.log(`\n控制台错误 ${errors.length} 条：`);
    for (const e of errors.slice(0, 8)) console.log(`  ${e}`);
  } else {
    console.log('\n控制台无错误');
  }

  console.log('');
  console.log(fail === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${fail} 项)`);
  await browser.close();
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
