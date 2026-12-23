/**
 * 体积光可见度的**连续性**验收（用户："镜头转到一定角度，会出现太阳不再发散光线"）。
 *
 * 那条反馈的本质是连续量出现台阶：旧实现用 `|x|<1.6 && |y|<1.6`
 * 一个布尔判定，投影点跨过阈值的那一帧，光柱从满强度直接跳到零。
 * 这种 bug 截图看不出来（每一帧单看都"正常"），只能把可见度
 * 沿水平转角逐角度采样，看**相邻采样的落差**。
 *
 * 采样步长 2°（180 个点）而不是 5°：可见度对转角是**正切关系**，
 * 5° 步长下光柱淡出的最大斜率会被量化成 0.36 的台阶，
 * 与"硬开关"只差不到 3 倍，判据没有区分度。2° 步长下
 * 平滑淡出的斜率 ≈ 0.11、硬开关仍是 1.0，两者差一个数量级。
 *
 * 两条断言：
 * 1. 相邻 2° 之间可见度落差 ≤ 0.20（硬开关时这里是 1.0）；
 * 2. 存在 ≥ 16 个采样点落在 (0.02, 0.98) 的**中间地带** ——
 *    证明淡出是一段坡，而不是只有 0 和 1 两个值。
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
await page.waitForFunction(() => Boolean(window.__fps?.game?.volumetricInfo), { timeout: 30000 });

await page.evaluate(() => {
  window.__fps.setAutoWeather(false);
  window.__fps.setAutoTime(false);
  window.__fps.setWeather('clear', true);
  window.__fps.setTimeOfDay('afternoon', true);
});
await page.waitForTimeout(300);

const EYE = [0, 2.0, 20];
const STEP = 2;
const samples = [];
for (let yaw = 0; yaw < 360; yaw += STEP) {
  const a = (yaw * Math.PI) / 180;
  const target = [
    EYE[0] + Math.sin(a) * 100,
    // 俯角对准下午的太阳（elevation 34°），否则太阳根本不在竖直方向上扫过
    EYE[1] + Math.tan((30 * Math.PI) / 180) * 100,
    EYE[2] + Math.cos(a) * 100,
  ];
  const v = await page.evaluate(
    ([e, t]) => {
      window.__fps.setFreeCamera(e, t);
      return new Promise((res) => {
        requestAnimationFrame(() => requestAnimationFrame(() => res(window.__fps.game.volumetricInfo)));
      });
    },
    [EYE, target],
  );
  samples.push({ yaw, visibility: v.visibility, strength: v.strength });
}
await browser.close();

const vis = samples.map((s) => s.visibility);
let maxJump = 0;
let jumpAt = 0;
for (let i = 1; i < samples.length; i++) {
  const d = Math.abs(samples[i].visibility - samples[i - 1].visibility);
  if (d > maxJump) {
    maxJump = d;
    jumpAt = samples[i].yaw;
  }
}
/// 收尾闭合（最后一个转角 → 0°）
const wrap = Math.abs(samples[0].visibility - samples[samples.length - 1].visibility);
if (wrap > maxJump) {
  maxJump = wrap;
  jumpAt = 0;
}
const mid = samples.filter((s) => s.visibility > 0.02 && s.visibility < 0.98).length;
const peak = Math.max(...vis);

console.log(`采样 ${samples.length} 个转角（步长 ${STEP}°）· 可见度峰值 ${peak.toFixed(3)} · 中间值采样 ${mid} 个`);
console.log(`最大相邻落差 ${maxJump.toFixed(3)}（出现在 ${jumpAt}°）`);

let fail = 0;
const check = (name, ok, detail) => {
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? `：${detail}` : ''}`);
};
check(`相邻 ${STEP}° 落差 ≤ 0.20（无硬开关）`, maxJump <= 0.2, `最大 ${maxJump.toFixed(3)} @ ${jumpAt}°`);
check('存在淡出坡（≥ 16 个中间值采样）', mid >= 16, `${mid} 个`);
check('太阳在画面内时可见度接近 1', peak > 0.9, `峰值 ${peak.toFixed(3)}`);

console.log(`\n${fail === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${fail} 项)`}`);
process.exit(fail === 0 ? 0 : 1);
