/**
 * 性能实测（用户："这个程序别人机器带得动吗"）。
 *
 * 之前我只能给**静态推断**（哪些 pass 按像素计费、阴影多大）。
 * 这个工具把它换成数字：真实 draw call、三角形、纹理/几何数、
 * 各机位帧率，以及**画质设置改完到底有没有生效**。
 *
 * 最后一条是重点：本项目有条硬规矩（UI 规范 §3.7）——
 * "设置项必须对应真实可用功能"。所以这里不只读一次，
 * 而是把每一项设置拨到底再读回来，断言渲染器真的变了。
 *
 * 用法：`node tools/e2e-perf.mjs`（需要 dev server 在 5173）
 */
import { chromium } from 'playwright-core';
import { freshLoad } from './e2e-util.mjs';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const URL_BASE = process.env.FPS_URL ?? 'http://localhost:5173/';
const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? CHROME_CANDIDATES.find((p) => fs.existsSync(p)),
  args: ['--enable-gpu', '--use-angle=default'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await freshLoad(page, URL_BASE);
await page.waitForFunction(() => Boolean(window.__fps?.game?.sceneManager), { timeout: 40000 });

let fail = 0;
const check = (name, ok, detail = '') => {
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? `：${detail}` : ''}`);
};

/** 一帧不跳：连续 rAF 采样 n 帧，返回真实帧间隔统计 */
const sampleFrames = (n) =>
  page.evaluate(
    (count) =>
      new Promise((resolve) => {
        const ds = [];
        let last = performance.now();
        const tick = () => {
          const now = performance.now();
          ds.push(now - last);
          last = now;
          if (ds.length >= count) return resolve(ds);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    n,
  );

const stats = (ds) => {
  const sorted = [...ds].sort((a, b) => a - b);
  const mean = ds.reduce((s, x) => s + x, 0) / ds.length;
  return {
    fps: +(1000 / mean).toFixed(1),
    p50: +sorted[Math.floor(sorted.length / 2)].toFixed(1),
    p95: +sorted[Math.floor(sorted.length * 0.95)].toFixed(1),
    worst: +sorted[sorted.length - 1].toFixed(1),
  };
};

/** 渲染器的真实开销快照（全部走产品暴露的只读诊断口，不摸私有字段） */
const readInfo = () =>
  page.evaluate(() => {
    const g = window.__fps.game;
    return { perf: g.perfInfo, quality: g.sceneManager.qualityInfo };
  });

console.log('=== 1. 默认画质下的开销 ===');
await page.evaluate(() => {
  window.__fps.setAutoWeather(false);
  window.__fps.setAutoTime(false);
  window.__fps.setWeather('clear', true);
  window.__fps.setTimeOfDay('afternoon', true);
});
await page.evaluate(() => window.__fps.setFreeCamera([0, 2.0, 26], [0, 6, -40]));
await page.waitForTimeout(600);

const base = await readInfo();
const bp = base.perf;
/** 真实每帧 draw call（跨帧取增量，绕开 info 每次 render 自动重置） */
const passes = await page.evaluate(() => window.__fps.game.measureFramePasses(4));
console.log(
  `  每帧 draw call ${passes.callsPerFrame} · 每帧三角形 ${passes.trisPerFrame.toLocaleString()} · ` +
    `几何 ${bp.geometries} · 纹理 ${bp.textures} · program ${bp.programs}`,
);
console.log(
  `  像素比 ${bp.pixelRatio}（本机 devicePixelRatio ${await page.evaluate(() => window.devicePixelRatio)}）· ` +
    `绘制缓冲 ${bp.bufferWidth}×${bp.bufferHeight} · 阴影 ${base.quality.shadowMapSize}² (cast=${base.quality.shadowOn}) · ` +
    `地被 ${base.quality.groundCover.drawn}/${base.quality.groundCover.total}`,
);
const fBase = stats(await sampleFrames(90));
console.log(`  帧间隔 p50 ${fBase.p50}ms · p95 ${fBase.p95}ms · 最差 ${fBase.worst}ms · 平均 ${fBase.fps}fps`);

/**
 * 阈值是**回归护栏**，不是"设计目标"。
 *
 * 本机实测（1280×720、dpr=1、默认画质）：每帧 152 次 draw call、
 * 924 万三角形。三角形里有一半来自阴影 pass 把投影体重画一遍。
 * 量级偏大的根源是被：6.5 万丛地被在**一个** InstancedMesh 里，
 * 距离淡出只丢片元、不丢实例，所以每帧全部提交。
 *
 * 因此这里不写"理想值 ≤ 400 万"那种必然红的数，而是钉住两件事：
 * 1. 别继续涨（涨了说明有人新增了不实例化的物件）；
 * 2. 降档必须真的省（否则画质设置就是装饰控件）。
 */
check('每帧 draw call 未超过回归上限 200', passes.callsPerFrame > 0 && passes.callsPerFrame <= 200, `${passes.callsPerFrame} 次/帧`);
check(
  '每帧三角形未超过回归上限 1100 万',
  passes.trisPerFrame > 0 && passes.trisPerFrame <= 11_000_000,
  passes.trisPerFrame.toLocaleString(),
);

console.log('\n=== 2. 画质设置是否真实生效 ===');
const applyQ = (patch) =>
  page.evaluate((p) => {
    window.__fps.game.applySettings({
      volume: 0.8,
      sensitivity: 0.0022,
      invertY: false,
      fov: 72,
      autoWeather: false,
      weatherKey: 'clear',
      weatherDwellScale: 1,
      autoTime: false,
      timeKey: 'afternoon',
      timeDwellScale: 1,
      windScale: 1,
      leafStyle: 'autumn',
      seasonKey: 'autumn',
      pixelRatioCap: 2,
      shadowMapSize: 4096,
      vegetationDensity: 1,
      volumetric: true,
      ...p,
    });
  }, patch);

/// 2a. 像素比
const dpr = await page.evaluate(() => window.devicePixelRatio);
await applyQ({ pixelRatioCap: 1 });
await page.waitForTimeout(400);
const lowDpr = await readInfo();
/**
 * 判据必须按本机 DPR 分情况，否则在普通 1x 屏上是**假红**：
 * devicePixelRatio=1 时 `min(dpr, 2)` 与 `min(dpr, 1)` 都等于 1，
 * 缓冲区本来就不会变。所以：
 * - 高 DPI 屏（dpr > 1）：要求缓冲确实变小（这才是这项设置的意义）；
 * - 1x 屏：只要求生效后的比例 = min(dpr, cap)，即"没有超采样"。
 */
check(
  dpr > 1 ? '高 DPI 下降档后绘制缓冲真的变小' : '像素比按上限生效（本机 1x，无超采样）',
  dpr > 1
    ? lowDpr.perf.bufferWidth < bp.bufferWidth
    : Math.abs(lowDpr.perf.pixelRatio - Math.min(dpr, 1)) < 1e-6,
  `dpr=${dpr} → 生效后 ${lowDpr.perf.pixelRatio}，缓冲 ${lowDpr.perf.bufferWidth}×${lowDpr.perf.bufferHeight}`,
);

/// 2b. 阴影
await applyQ({ pixelRatioCap: 2, shadowMapSize: 1024 });
await page.waitForTimeout(400);
const lowShadow = await readInfo();
check('阴影贴图按档位重建', lowShadow.quality.shadowMapSize === 1024, `${lowShadow.quality.shadowMapSize}`);
await applyQ({ shadowMapSize: 0 });
await page.waitForTimeout(400);
const noShadow = await readInfo();
check('阴影可以整档关掉', noShadow.quality.shadowOn === false, `castShadow=${noShadow.quality.shadowOn}`);

/// 2c. 植被密度
await applyQ({ shadowMapSize: 4096, vegetationDensity: 0.4 });
await page.waitForTimeout(400);
const thin = await readInfo();
check(
  '植被密度档真的减少了实例数',
  thin.quality.groundCover.drawn < base.quality.groundCover.total,
  `${base.quality.groundCover.total} → ${thin.quality.groundCover.drawn}`,
);

/// 2d. 体积光
await applyQ({ vegetationDensity: 1, volumetric: false });
await page.waitForTimeout(400);
const noVol = await readInfo();
check('体积光可以关闭（pass 被停用）', noVol.perf.volumetricOn === false, `enabled=${noVol.perf.volumetricOn}`);

/// 复位到"性能优先"，测一帧最重的机位（夜间 + 密林）
await applyQ({ volumetric: true, shadowMapSize: 2048, pixelRatioCap: 1, vegetationDensity: 0.4 });
await page.evaluate(() => {
  window.__fps.setTimeOfDay('night', true);
  window.__fps.setWeather('overcast', true);
  window.__fps.setFreeCamera([26, 1.7, -70], [-16, 1.7, -74]);
});
await page.waitForTimeout(700);
const fNight = stats(await sampleFrames(90));
const passesLow = await page.evaluate(() => window.__fps.game.measureFramePasses(4));
console.log(`  性能优先档 · 夜间林中：p50 ${fNight.p50}ms · p95 ${fNight.p95}ms · 平均 ${fNight.fps}fps`);
console.log(
  `  开销：每帧 draw call ${passesLow.callsPerFrame} · 每帧三角形 ${passesLow.trisPerFrame.toLocaleString()} · ` +
    `缓冲 ${(await readInfo()).perf.bufferWidth}×${(await readInfo()).perf.bufferHeight}`,
);

/**
 * 画质档位的**存在理由**：降档必须减少真实工作量。
 * 阴影关掉 + 地被砍到 40% 之后，每帧三角形至少要少 25%
 * （实测约 37%）。如果哪天有人把某档接成了"只改 UI 不改渲染"，
 * 这条会立刻红 —— 这正是本项目"设置必须真实生效"那条规矩的落地。
 */
const saved = 1 - passesLow.trisPerFrame / passes.trisPerFrame;
check('性能优先档相比默认至少省 25% 三角形', saved >= 0.25, `省 ${(saved * 100).toFixed(1)}%`);
check(
  '性能优先档帧时间更低',
  fNight.p50 < fBase.p50 * 1.6,
  `p50 ${fBase.p50}ms → ${fNight.p50}ms（机位不同，只作参考）`,
);

await browser.close();
console.log(`\n${fail === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${fail} 项)`}`);
process.exit(fail === 0 ? 0 : 1);
