/**
 * 浏览器端行走验收（开发工具，不打包进游戏）。
 *
 * 在真实浏览器里按住 W 从出生点(0,30)沿 -Z 直行，每 0.7s 采样 HUD 的
 * 坐标与 MINMOVE（最近 1 秒内单帧最小位移），用来验收：
 *   1. 玩家确实在移动（不是撞墙卡死）
 *   2. 全程 MINMOVE > 0（没有冻结帧）
 *   3. 能走出生通道的完整长度（约 24 米）
 *
 * 运行前需 dev server 已启动：npm run dev
 * 并临时安装浏览器驱动：npm i -D playwright-core
 * 运行：node tools/e2e-walk.mjs
 * （用完可 npm uninstall playwright-core，它不是项目依赖）
 *
 * 注意：headless + SwiftShader 软件渲染下帧率只有 10~20Hz，
 * 不能用来判断真实帧率，只能验证"是否卡死/是否出现零位移"。
 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
page.on('pageerror', e => console.log('[err]', e.message));
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'load', timeout: 40000 });
await page.waitForFunction(() => document.body.innerText.includes('自由模式'), { timeout: 40000 });
await page.waitForTimeout(3500);
await page.getByRole('button', { name: /自由模式/ }).click();
await page.waitForTimeout(1500);

const read = () => page.evaluate(() => {
  const t = document.body.innerText;
  const m = t.match(/X\s+(-?[\d.]+)\s*·\s*Y\s+(-?[\d.]+)\s*·\s*Z\s+(-?[\d.]+)/);
  const mm = t.match(/MINMOVE\s+([\d.]+)/);
  const lock = /LOCK/.test(t);
  return {
    pos: m ? { x: +m[1], y: +m[2], z: +m[3] } : null,
    minmove: mm ? +mm[1] : null,
    lock,
  };
});

const samples = [];
samples.push(await read());
await page.keyboard.down('KeyW');
for (let i = 0; i < 8; i++) {
  await page.waitForTimeout(700);
  samples.push(await read());
}
await page.keyboard.up('KeyW');
await page.waitForTimeout(500);
samples.push(await read());

console.log('采样序列（每 0.7s）：');
for (const s of samples) {
  console.log(`  pos=${s.pos ? `(${s.pos.x}, ${s.pos.y}, ${s.pos.z})` : 'null'}  MINMOVE=${s.minmove}  LOCK=${s.lock}`);
}
const valid = samples.filter(s => s.pos);
if (valid.length >= 2) {
  const a = valid[0].pos, b = valid[valid.length - 1].pos;
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  console.log(`\n总位移 ${d.toFixed(2)} m  ${d > 1 ? 'PASS 移动生效' : 'FAIL 未移动'}`);
  const mms = valid.map(s => s.minmove).filter(v => v !== null);
  console.log(`MINMOVE 采样: ${mms.join(', ')}`);
}
await browser.close();
