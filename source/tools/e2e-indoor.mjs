/**
 * 室内降水验收（浏览器）：屋里不下雨、不下雪。
 *
 * ## 起因
 *
 * 用户反馈「怎么屋里也下雪」。雨/雪的粒子盒是以相机为中心的环绕盒，
 * 站在室内时整盒粒子会穿过屋顶落进房间。修法见
 * `src/game/runtime/weather/buildingOccluders.ts`：把建筑 footprint 传进
 * 顶点着色器，粒子落在建筑体积内就淡出。
 *
 * ## 怎么验（为什么不是"看截图"）
 *
 * 人眼看"有没有雨丝"在这个项目里不可靠：雪是白点、雨是灰线，
 * 在暗室内都能被误当成噪点/压缩痕迹。所以这里做**两侧对照的差分**：
 *
 * 1. 冻结视觉时钟（`freezeClock`）→ 粒子与云全部静止，
 *    两张图除了"粒子显不显示"之外**逐像素应当完全一致**；
 * 2. 拍 A：粒子可见；拍 B：`rainField/leafField.setVisible(false)`；
 * 3. 数"亮度差 > 8 的像素占比"。
 *
 * 判据必须是**双向**的：
 * - 室内：差分 ≈ 0（粒子确实没进屋里）；
 * - 室外：差分明显 > 0（说明这套测法本身能测出粒子 —— 否则"室内是 0"
 *   可能只是因为粒子根本没在画 / 相机对着墙 / 测量坏了）。
 *
 * 只有两侧同时成立，结论才可信。这是本项目一贯的做法：
 * 一个"没有变化"的结果，必须配一个"应该有变化"的对照。
 *
 * ## 为什么用 localStorage 预置季节
 *
 * `window.__fps` 没有暴露 setSeason（季节属于玩家设置，走 UI 更自然），
 * 但设置是持久化的：写一份只含目标字段的 JSON 就够 ——
 * `loadSettings` 逐字段校验并回退默认值，缺的字段自动取默认。
 *
 * 用法：`node tools/e2e-indoor.mjs`（需要 dev server + 本机 Edge/Chrome）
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

/** 机位 */
const VIEWS = {
  /** 教堂中殿内部抬头（cy=7.5 的中殿，抬头应只有屋顶） */
  indoorUp: { eye: [-26, 1.7, -10], look: [-26, 7.2, -10] },
  /** 中殿内部平视：能看到两侧墙与窗洞，窗外仍应有雨雪 */
  indoorFlat: { eye: [-26, 1.7, -12], look: [-26, 2.2, 4] },
  /** 室外对照（主路，天空开阔 —— 粒子最多的地方） */
  outdoor: { eye: [0, 2.2, 30], look: [0, 1.6, -6] },
};

let fail = 0;
const check = (name, ok, detail = '') => {
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? '：' + detail : ''}`);
};

/** 逐像素差分：返回"亮度差 > 阈值"的像素占比 */
async function diffRatio(bufA, bufB, threshold = 8) {
  const sharp = (await import('sharp')).default;
  const a = await sharp(bufA).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(bufB).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (a.info.width !== b.info.width || a.info.height !== b.info.height) {
    throw new Error('两帧尺寸不一致');
  }
  const n = a.info.width * a.info.height;
  let hit = 0;
  for (let i = 0; i < n; i++) {
    const d0 = Math.abs(a.data[i * 3] - b.data[i * 3]);
    const d1 = Math.abs(a.data[i * 3 + 1] - b.data[i * 3 + 1]);
    const d2 = Math.abs(a.data[i * 3 + 2] - b.data[i * 3 + 2]);
    if (Math.max(d0, d1, d2) > threshold) hit++;
  }
  return hit / n;
}

async function main() {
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
  /// 预置：冬季（雪）+ 暴雨（雨），并关掉自动轮换，免得途中自己换档
  await page.evaluate(() => {
    window.localStorage.setItem(
      'scenery.settings.v1',
      JSON.stringify({
        autoWeather: false,
        weatherKey: 'downpour',
        seasonKey: 'winter',
        leafStyle: 'snow',
        windScale: 1.0,
      }),
    );
  });
  await page.reload({ waitUntil: 'networkidle' });

  await page.waitForFunction(() => Boolean(window.__fps?.game), { timeout: 30000 });
  await page.waitForFunction(() => window.__fps?.game?.textures?.has?.('wall_block'), { timeout: 30000 });
  await page.waitForFunction(() => Boolean(window.__fps?.game?.sceneManager?.scene?.environment), {
    timeout: 30000,
  });
  /// 明确设一遍天气（不依赖 localStorage 与默认值的一致性）
  await page.evaluate(() => window.__fps.setWeather('downpour', true));
  await page.waitForTimeout(600);

  /// 隐藏 canvas 之外的所有 DOM（主菜单暗色蒙版会把亮度压低 40%，见 e2e-shots）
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

  /// 冻结视觉时钟：粒子与云静止，A/B 两帧的差别只可能来自"粒子显不显示"
  await page.evaluate(() => window.__fps.freezeClock(4.0));

  const canvas = page.locator('canvas.viewport__canvas');
  const results = {};

  for (const [name, view] of Object.entries(VIEWS)) {
    await page.evaluate((v) => window.__fps.setFreeCamera(v.eye, v.look), view);
    await page.waitForTimeout(420);

    /// A：粒子/雨可见
    await page.evaluate(() => {
      window.__fps.game.sceneManager.rainField?.setVisible(true);
      window.__fps.game.sceneManager.leafField?.setVisible(true);
    });
    await page.waitForTimeout(180);
    const withFx = await canvas.screenshot({ path: path.join(OUT, `shot-indoor-${name}-on.png`) });

    /// B：整层隐藏
    await page.evaluate(() => {
      window.__fps.game.sceneManager.rainField?.setVisible(false);
      window.__fps.game.sceneManager.leafField?.setVisible(false);
    });
    await page.waitForTimeout(180);
    const noFx = await canvas.screenshot({ path: path.join(OUT, `shot-indoor-${name}-off.png`) });

    const ratio = await diffRatio(withFx, noFx);
    results[name] = ratio;
    console.log(`${name.padEnd(11)} 粒子差分 ${(ratio * 100).toFixed(3)}%`);
  }

  console.log('');

  /**
   * 判据。
   *
   * 室内两档给 0.02%：1280×720 = 921600 像素，0.02% ≈ 184 像素。
   * 冻结时钟 + 固定机位下理论差分应为 0，留这点余量是给
   * 半透明粒子的排序抖动（同一批像素的混合顺序不同）留活口。
   *
   * 室外对照要求 > 0.10%（≈922 像素）：雪幕在开阔天空下覆盖面积
   * 远大于此，达不到就说明"测法本身失效"，室内那个 0 也就不算证据。
   */
  check('室内抬头：无雨雪（差分 ≈ 0）', results.indoorUp < 0.0002, `${(results.indoorUp * 100).toFixed(3)}%`);
  check('室内平视：无雨雪（差分 ≈ 0）', results.indoorFlat < 0.0002, `${(results.indoorFlat * 100).toFixed(3)}%`);
  check('室外对照：粒子确实在画（差分 > 0.10%）', results.outdoor > 0.001, `${(results.outdoor * 100).toFixed(3)}%`);
  check(
    '室外差分显著高于室内（遮挡是"室内挖空"而不是"整体没画"）',
    results.outdoor > results.indoorUp * 10,
    `${(results.outdoor * 100).toFixed(2)}% vs ${(results.indoorUp * 100).toFixed(3)}%`,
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
