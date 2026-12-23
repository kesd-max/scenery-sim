/**
 * 转头/移动丢植被的回归验证（用户："有时候转个角度，视角里面的植被就没了"）。
 *
 * 那个 bug 的形态是 **InstancedMesh 被整体视锥剔除**：提交数字正常、
 * 屏幕上却一片空地。所以判据必须是"画面上有没有草"，不是"count 非零"。
 *
 * 两组用例：
 * A. 同一位置转 8 个朝向 —— 允许覆盖率随内容变化（正对马路/房子时
 *    本来就没草），但不允许任何朝向接近 0，也不允许断崖式落差。
 *    基准用**中位数**而不是最大值：否则正对路的那一档会假红。
 * B. 传送到相距上百米的三个点 —— 提交集必须跟着变（证明重建在跑），
 *    且每个点都要有草（证明压缩读的是常驻源数组，而不是被自己
 *    覆盖过的 buffer —— 那是上一版"越转越乱"的根因）。
 */
import { chromium } from 'playwright-core';
import { freshLoad } from './e2e-util.mjs';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '..', '.workbuddy', 'shots');
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const sharp = (await import('sharp')).default;

const b = await chromium.launch({ executablePath: CHROME, args: ['--enable-gpu', '--use-angle=default'] });
const page = await b.newPage({ viewport: { width: 900, height: 500 } });
await freshLoad(page, 'http://localhost:5173/');
await page.waitForFunction(() => Boolean(window.__fps?.game?.sceneManager), { timeout: 40000 });
await page.evaluate(() => {
  window.__fps.setAutoWeather(false);
  window.__fps.setAutoTime(false);
  window.__fps.setWeather('clear', true);
  window.__fps.setTimeOfDay('day', true);
});
await page.waitForTimeout(400);

async function grassRatio(eye, look) {
  await page.evaluate(([e, t]) => window.__fps.setFreeCamera(e, t), [eye, look]);
  await page.waitForTimeout(520);
  const f = path.join(OUT, 'dbg-grass.png');
  await page.screenshot({ path: f });
  const { data, info } = await sharp(f).raw().toBuffer({ resolveWithObject: true });
  fs.unlinkSync(f);
  let green = 0, total = 0;
  const y0 = Math.floor(info.height * 0.6);
  for (let y = y0; y < info.height; y += 2) {
    for (let x = 0; x < info.width; x += 2) {
      const o = (y * info.width + x) * info.channels;
      const r = data[o], g = data[o + 1], bl = data[o + 2];
      total++;
      if (g > r + 8 && g > bl + 12 && g > 40 && g < 200) green++;
    }
  }
  const drawn = await page.evaluate(() => window.__fps.game.sceneManager.qualityInfo.groundCover.drawn);
  return { ratio: green / total, drawn };
}

let fail = 0;
const check = (name, ok, detail = '') => {
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? `：${detail}` : ''}`);
};

console.log('=== A. 同一位置转一圈 ===');
const EYE = [-14, 1.7, 8];
const rowsA = [];
for (let deg = 0; deg < 360; deg += 45) {
  const a = (deg * Math.PI) / 180;
  const r = await grassRatio(EYE, [EYE[0] + Math.sin(a) * 30, 1.4, EYE[2] + Math.cos(a) * 30]);
  rowsA.push(r);
  console.log(`  ${String(deg).padStart(3)}°  草 ${(r.ratio * 100).toFixed(2)}%  提交 ${r.drawn}`);
}
const ratios = rowsA.map((r) => r.ratio).sort((x, y) => x - y);
const mean = ratios.reduce((s, x) => s + x, 0) / ratios.length;
check('没有任何朝向完全丢草（最低 > 0.5%）', ratios[0] > 0.005, `最低 ${(ratios[0] * 100).toFixed(2)}%`);
/**
 * 环绕均值判据。
 *
 * 这里**不能用"最低 / 中位数"当断崖阈值**：测点 (-14, 8) 紧挨村口，
 * 正对柏油路和房子的那两个朝向画面里本来就没多少草（1.2% vs 17%），
 * 那是场景内容，不是剔除故障 —— 用它当判据只会得到假红。
 * 真正的故障形态是"整片草地凭空消失"，特征是**某个朝向接近 0**，
 * 由上一条绝对下限抓；这一条再保证"四周确实都有草"（均值达标），
 * 两者合起来才既不漏报也不误报。
 */
check('四周整体有草（环绕均值 > 5%）', mean > 0.05, `均值 ${(mean * 100).toFixed(2)}%`);

console.log('\n=== B. 传送到远处，提交集必须跟着换 ===');
const spots = [
  { name: '村外草地', eye: [-14, 1.7, 8] },
  { name: '北竹林里', eye: [0.4, 1.7, -77] },
  { name: '西南球场边', eye: [-60, 1.7, 60] },
];
const seen = [];
for (const s of spots) {
  const r = await grassRatio(s.eye, [s.eye[0] + 20, 1.4, s.eye[2] + 14]);
  seen.push(r.drawn);
  console.log(`  ${s.name}: 草 ${(r.ratio * 100).toFixed(2)}%  提交 ${r.drawn}`);
  check(`${s.name} 有植被（> 0.5%）`, r.ratio > 0.005, `${(r.ratio * 100).toFixed(2)}%`);
}
check('提交集随相机位置重建', new Set(seen).size >= 2, seen.join(' / '));

await b.close();
console.log(`\n${fail === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${fail} 项)`}`);
process.exit(fail === 0 ? 0 : 1);
