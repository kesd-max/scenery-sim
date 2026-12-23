/**
 * 雨 / 落叶验收：断言三层雨与落叶**真的被画进画面**。
 *
 * ## 为什么不能只看截图
 *
 * 「雨看不见」有至少四种完全不同的原因，截图全都长一个样：
 *  1. 雨根本没创建（visible=false / 实例数为 0）
 *  2. 雨创建了但被视锥剔除（boundingSphere 算错）
 *  3. 雨画了但完全透明（uOpacity 乘成了 0）
 *  4. 雨画了、不透明、但雨丝宽度只有亚像素 —— 成了噪点，人眼看不见
 *
 * 所以判据必须分层：
 *  - **链路**：读 totalStreaks / instanceCount，验证密度真的截断了实例数
 *  - **像素**：同一场景「雨开 / 雨关」两张图做差分，差值必须显著
 *  - **分层**：逐层单独开启，验证每层都在贡献像素（三层都得有用）
 *
 * 落叶同理，且额外验 flutter：它让叶子投影面积周期变化，
 * 所以**时间上的方差**应该显著大于静止元素。
 */
import { chromium } from 'playwright-core';
import { freshLoad } from './e2e-util.mjs';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, '.workbuddy', 'shots', 'weather');
const URL_BASE = process.env.FPS_URL ?? 'http://localhost:5173/';

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];
function findBrowser() {
  for (const p of CHROME_CANDIDATES) if (fs.existsSync(p)) return p;
  throw new Error('未找到 Chrome/Edge');
}

/** 雨观察机位：正对一栋浅色建筑，雨丝在它前面最容易数清 */
const RAIN_EYE = [-2, 2.0, 12];
const RAIN_LOOK = [16, 2.5, 0];

async function grayscale(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

/**
 * 两张图的差异统计。
 *
 * 只统计**变化像素占比**与**平均绝对差**：
 * 雨是细线，占比不会很大（几条百分比），但每条线的差值很明确，
 * 所以两个指标要一起看 —— 只看占比会把"稀疏但很硬的线"漏掉，
 * 只看均值会被大面积未变化区域稀释。
 */
function diff(a, b) {
  const n = a.data.length / 4;
  let changed = 0;
  let sum = 0;
  let maxDiff = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const d =
      Math.abs(a.data[o] - b.data[o]) +
      Math.abs(a.data[o + 1] - b.data[o + 1]) +
      Math.abs(a.data[o + 2] - b.data[o + 2]);
    if (d > 12) changed++;
    sum += d / 3;
    if (d / 3 > maxDiff) maxDiff = d / 3;
  }
  return {
    changedPct: +((changed / n) * 100).toFixed(2),
    meanAbs: +(sum / n).toFixed(2),
    maxDiff: +maxDiff.toFixed(1),
  };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? findBrowser(),
    args: ['--enable-gpu', '--use-angle=default'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  await freshLoad(page, URL_BASE);
  await page.waitForFunction(() => Boolean(window.__fps?.game), { timeout: 30000 });
  await page.waitForFunction(() => window.__fps?.game?.textures?.has?.('wall_block'), { timeout: 30000 });
  await page.waitForFunction(
    () => Boolean(window.__fps?.game?.sceneManager?.scene?.environment),
    { timeout: 30000 },
  );
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const keep = new Set();
    let node = canvas;
    while (node && node !== document.body) { keep.add(node); node = node.parentElement; }
    const walk = (el) => {
      for (const child of el.children) {
        if (keep.has(child)) walk(child); else child.style.display = 'none';
      }
    };
    walk(document.body);
  });

  await page.evaluate(({ eye, look }) => window.__fps.setFreeCamera(eye, look), {
    eye: RAIN_EYE, look: RAIN_LOOK,
  });
  // 固定到 overcast（雨量 1.0，三层全开），并冻结天气过渡
  await page.evaluate(() => {
    window.__fps.game.sceneManager.setWeather('overcast', true);
  });
  /**
   * 冻结视觉时钟：云必须停住。
   *
   * 不冻结的话，两张相隔几百毫秒的截图之间云已经漂了一段，
   * 天空区域的首末帧差实测 26.8%，差分图里全是云的假信号。
   * 雨的像素只占 1.2%，会被彻底淹掉，于是"雨很淡"这个结论完全不成立。
   */
  await page.evaluate(() => window.__fps.freezeClock(12.0));
  await page.waitForTimeout(500);

  const fails = [];

  // ---------- 1. 链路：三层实例数与密度截断 ----------
  const chain = await page.evaluate(async () => {
    const sm = window.__fps.game.sceneManager;
    const rain = sm.rainField;
    if (!rain) return { error: 'sceneManager.rainField 为 null（雨场没创建）' };
    /**
     * 密度是 `update()` 里写的，不是 `setWeather()` 里写的 ——
     * 必须等过一帧才能读到。这里用 rAF 明确等两帧，
     * 而不是 setTimeout 猜一个毫秒数（headless 下帧率不稳，猜不准）。
     */
    const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    await nextFrame();
    const base = rain.layerInfo;
    const total = rain.totalStreaks;

    // 切到细雨，验证实例数真的被截断（而不是只改透明度）
    sm.setWeather('drizzle', true);
    await nextFrame();
    const drizzle = rain.layerInfo.map((l) => ({ active: l.active, opacity: l.opacity }));

    sm.setWeather('overcast', true);
    await nextFrame();
    const back = rain.layerInfo.map((l) => l.active);
    return { base, total, drizzle, back, rootVisible: rain.root.visible };
  });

  if (chain.error) {
    fails.push(chain.error);
  } else {
    const L = chain.base;
    console.log('\n雨层参数：');
    for (let i = 0; i < L.length; i++) {
      const l = L[i];
      console.log(
        `  layer${i}  box ${l.boxSize}x${l.boxHeight}m  雨丝数 ${l.count}(活跃 ${l.active})  ` +
        `宽 ${l.streakWidth}  alpha ${l.baseOpacity}  实例 ${l.instanceCount}  order ${l.renderOrder}`,
      );
    }
    if (L.length !== 3) fails.push(`雨层数 ${L.length}，预期 3`);
    // 三层必须"盒越大、雨丝越长越宽、alpha 越低"
    for (let i = 1; i < L.length; i++) {
      if (!(L[i].boxSize > L[i - 1].boxSize)) fails.push(`layer${i} 盒体不比上一层大`);
      if (!(L[i].streakWidth > L[i - 1].streakWidth)) fails.push(`layer${i} 雨丝不比上一层宽`);
      if (!(L[i].baseOpacity < L[i - 1].baseOpacity)) fails.push(`layer${i} alpha 不比上一层低`);
      if (!(L[i].renderOrder > L[i - 1].renderOrder)) fails.push(`layer${i} renderOrder 未递增`);
    }
    if (!chain.rootVisible) fails.push('雨 root.visible=false（整层被关掉了）');
    if (chain.total < 1000) fails.push(`总雨丝数只有 ${chain.total}，太少`);
    /**
     * 密度必须靠截断实例数实现。
     * drizzle 的 rainDensity=0.5 ⇒ 实例数应约为一半，且 uOpacity 也要降。
     */
    const drizzleTotal = chain.drizzle.reduce((s, d) => s + d.active, 0);
    const ratio = drizzleTotal / chain.total;
    console.log(
      `\n密度验证：overcast 合计 ${chain.total} 条 → drizzle ${drizzleTotal} ` +
      `(${(ratio * 100).toFixed(0)}%)，` +
      `各层 alpha ${chain.drizzle.map((d) => d.opacity.toFixed(3)).join(' / ')}`,
    );
    if (!(ratio > 0.35 && ratio < 0.65)) {
      fails.push(`drizzle 实例数比例 ${(ratio * 100).toFixed(0)}%，预期约 50%（密度没靠截断实现）`);
    }
    if (chain.back.join() !== L.map((l) => l.active).join()) {
      fails.push('切回 overcast 后实例数没恢复');
    }
    // 三层的 alpha 必须真的不同（不是共享材质）
    const alphas = new Set(L.map((l) => l.opacity.toFixed(4)));
    if (alphas.size !== L.length) fails.push('三层 uOpacity 相同 —— 材质被共享了');
  }

  // ---------- 2. 像素：雨开 / 雨关差分 ----------
  const shotWith = path.join(OUT, 'rain-on.png');
  await page.waitForTimeout(400);
  await page.screenshot({ path: shotWith });

  await page.evaluate(() => {
    window.__fps.game.sceneManager.rainField.setVisible(false);
  });
  await page.waitForTimeout(300);
  const shotWithout = path.join(OUT, 'rain-off.png');
  await page.screenshot({ path: shotWithout });
  const d1 = diff(await grayscale(shotWith), await grayscale(shotWithout));
  console.log(`\n雨差分（开 vs 关）：变化像素 ${d1.changedPct}%  平均差 ${d1.meanAbs}  最大 ${d1.maxDiff}`);
  if (d1.changedPct < 0.15) {
    fails.push(`雨关掉后只差 ${d1.changedPct}% 像素 —— 雨基本没画出来`);
  }
  if (d1.maxDiff < 8) fails.push(`雨差分最大只有 ${d1.maxDiff}，雨丝太淡（亚像素宽度）`);
  await page.evaluate(() => { window.__fps.game.sceneManager.rainField.setVisible(true); });

  // ---------- 3. 分层：每层单独都要有贡献 ----------
  console.log('\n逐层贡献（只开一层 vs 全关）：');
  for (let i = 0; i < 3; i++) {
    // 先全关
    await page.evaluate(() => {
      const r = window.__fps.game.sceneManager.rainField;
      for (let k = 0; k < 3; k++) r.setLayerVisible(k, false);
    });
    await page.waitForTimeout(250);
    const onlyOff = path.join(OUT, 'rain-solo-off.png');
    await page.screenshot({ path: onlyOff });
    // 只开第 i 层
    await page.evaluate((idx) => {
      window.__fps.game.sceneManager.rainField.setLayerVisible(idx, true);
    }, i);
    await page.waitForTimeout(250);
    const onlyOne = path.join(OUT, `rain-solo-${i}.png`);
    await page.screenshot({ path: onlyOne });
    const d = diff(await grayscale(onlyOff), await grayscale(onlyOne));
    console.log(`  layer${i}: 变化像素 ${d.changedPct}%  平均差 ${d.meanAbs}  最大 ${d.maxDiff}`);
    if (d.changedPct < 0.02) {
      fails.push(`layer${i} 单独开启几乎不产生像素变化（这一层是死的）`);
    }
  }
  // 恢复
  await page.evaluate(() => {
    const r = window.__fps.game.sceneManager.rainField;
    for (let k = 0; k < 3; k++) r.setLayerVisible(k, true);
  });

  // ---------- 4. 落叶：链路 + 像素 + 时间方差 ----------
  const leafChain = await page.evaluate(() => {
    const lf = window.__fps.game.sceneManager.leafField;
    if (!lf) return { error: 'sceneManager.leafField 为 null（落叶没创建）' };
    return lf.info;
  });
  if (leafChain.error) {
    fails.push(leafChain.error);
  } else {
    console.log(`\n落叶：${leafChain.count} 片  renderOrder ${leafChain.renderOrder}  可见 ${leafChain.visible}`);
    if (leafChain.count < 50) fails.push(`落叶数只有 ${leafChain.count}`);
    if (leafChain.renderOrder < 20) fails.push(`落叶 renderOrder ${leafChain.renderOrder} < 20（会被雨盖住）`);
    if (!leafChain.hasFade) fails.push('叶本着色器缺 vFade');
  }

  const leafOn = path.join(OUT, 'leaf-on.png');
  await page.waitForTimeout(350);
  await page.screenshot({ path: leafOn });
  await page.evaluate(() => { window.__fps.game.sceneManager.leafField.setVisible(false); });
  await page.waitForTimeout(300);
  const leafOff = path.join(OUT, 'leaf-off.png');
  await page.screenshot({ path: leafOff });
  const dLeaf = diff(await grayscale(leafOn), await grayscale(leafOff));
  console.log(`落叶差分（开 vs 关）：变化像素 ${dLeaf.changedPct}%  平均差 ${dLeaf.meanAbs}  最大 ${dLeaf.maxDiff}`);
  if (dLeaf.changedPct < 0.03) {
    fails.push(`落叶关掉后只差 ${dLeaf.changedPct}% 像素 —— 叶子没画出来`);
  }
  await page.evaluate(() => { window.__fps.game.sceneManager.leafField.setVisible(true); });

  /**
   * flutter 验证：叶子必须**在动**。
   *
   * 这里要临时解冻时钟 —— 冻结是为了拍静态差分，
   * 而"叶子在动"这个判据恰恰需要时间推进。
   * 用两个不同的冻结值（12.0 → 12.30）而不是解冻，
   * 这样云仍然纹丝不动，只有叶子与雨的相位变了 —— 但雨这时是关的，
   * 于是差分图里剩下的信号只可能来自叶子。
   */
  await page.evaluate(() => { window.__fps.game.sceneManager.rainField.setVisible(false); });
  await page.evaluate(() => window.__fps.freezeClock(12.0));
  await page.waitForTimeout(300);
  const f1 = path.join(OUT, 'leaf-t0.png');
  await page.screenshot({ path: f1 });
  await page.evaluate(() => window.__fps.freezeClock(12.3));
  await page.waitForTimeout(300);
  const f2 = path.join(OUT, 'leaf-t1.png');
  await page.screenshot({ path: f2 });
  const dMotion = diff(await grayscale(f1), await grayscale(f2));
  console.log(`落叶运动（关雨 + 只推进时钟 0.3s）：变化像素 ${dMotion.changedPct}%  最大 ${dMotion.maxDiff}`);
  if (dMotion.changedPct < 0.02) {
    fails.push(`关雨后两帧只差 ${dMotion.changedPct}% —— 叶子没在动（flutter/漂移失效）`);
  }
  await page.evaluate(() => { window.__fps.game.sceneManager.rainField.setVisible(true); });
  // 恢复走时（让游戏回到正常状态）
  await page.evaluate(() => window.__fps.freezeClock(null));

  if (errors.length) {
    console.log(`\n控制台错误 ${errors.length} 条：`);
    for (const e of errors.slice(0, 6)) console.log(`  ${e}`);
    fails.push(`控制台有 ${errors.length} 条错误`);
  }

  console.log(fails.length ? `\nRESULT: FAIL (${fails.length})` : '\nRESULT: PASS');
  for (const f of fails) console.log(`  FAIL ${f}`);
  await browser.close();
  process.exit(fails.length ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });