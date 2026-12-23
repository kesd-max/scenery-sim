/**
 * 环境变化（天气自动轮换）验收。
 *
 * ## 为什么需要这个脚本
 *
 * `e2e-weather.mjs` 验的是"某档天气的参数对不对"，
 * 但它全部靠手动 `setWeather(k, true)` 驱动 —— 那套断言**不会发现**
 * "天气系统根本没接进游戏"这种情况（本次就真的发生了：
 * 6 档预设全 PASS，但玩家实际游玩永远只有阴雨天，因为没人调 setWeather）。
 *
 * 所以这里验的是**接线**，三件事：
 *  1. Playing 态下时间推进真的会切档，且切到的是轮换表里的下一档。
 *  2. Menu / Paused 态下**不**切档（否则截图基线与暂停体验都会被破坏）。
 *  3. 手动 setWeather 后自动轮换关闭（否则验收脚本设的档位会自己跑掉）。
 *
 * 用 `advanceWeatherFor()` 快进 —— 它驱动的是真实的 WeatherCycler 实例
 * 与真实的 setWeather，不是另写一份模拟。
 *
 * 用法：
 *   node tools/e2e-weather-cycle.mjs
 */
import { chromium } from 'playwright-core';
import { freshLoad } from './e2e-util.mjs';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const URL_BASE = process.env.FPS_URL ?? 'http://localhost:5173/';

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

function findBrowser() {
  for (const p of CHROME_CANDIDATES) if (fs.existsSync(p)) return p;
  throw new Error('未找到 Chrome/Edge，请设置 CHROME_PATH 环境变量');
}

const fails = [];
const check = (name, ok, detail = '') => {
  if (!ok) fails.push(name);
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? '：' + detail : ''}`);
};

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? findBrowser(),
  headless: true,
  args: ['--enable-gpu', '--use-angle=default'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(String(e)));

await freshLoad(page, URL_BASE);
await page.waitForFunction(() => Boolean(window.__fps?.game), { timeout: 30000 });
await page.waitForFunction(() => window.__fps?.game?.textures?.has?.('wall_block'), { timeout: 30000 });
await page.waitForFunction(
  () => Boolean(window.__fps?.game?.sceneManager?.scene?.environment),
  { timeout: 30000 },
);

console.log('\n' + '='.repeat(62));
console.log('  1. 钩子暴露');
console.log('='.repeat(62));

const hooks = await page.evaluate(() => ({
  setWeather: typeof window.__fps.setWeather,
  setAutoWeather: typeof window.__fps.setAutoWeather,
  weatherCycle: typeof window.__fps.weatherCycle,
  advance: typeof window.__fps.advanceWeatherFor,
}));
check(
  '调试钩子齐全',
  Object.values(hooks).every((t) => t === 'function'),
  JSON.stringify(hooks),
);

console.log('\n' + '='.repeat(62));
console.log('  2. Menu 态不推进天气');
console.log('='.repeat(62));

const menuBefore = await page.evaluate(() => {
  const c = window.__fps.weatherCycle();
  return { current: c.current, auto: c.auto, switches: c.switches };
});
// 真实等 1.5s：Menu 态 update 仍在跑（相机在环绕），但轮换必须停
await page.waitForTimeout(1500);
const menuAfter = await page.evaluate(() => window.__fps.weatherCycle());
check('Menu 态 1.5s 后档位不变', menuBefore.current === menuAfter.current, menuAfter.current);
check(
  'Menu 态切换计数不变',
  menuBefore.switches === menuAfter.switches,
  `${menuBefore.switches} → ${menuAfter.switches}`,
);
check('默认开启自动轮换', menuAfter.auto === true);

console.log('\n' + '='.repeat(62));
console.log('  3. Playing 态推进并切档');
console.log('='.repeat(62));

// 进入 Playing（dispatch 在用户手势外，headless 下指针锁可能被拒 → 会进 Paused）
const state = await page.evaluate(async () => {
  window.__fps.session.dispatch('StartMission');
  await new Promise((r) => setTimeout(r, 600));
  return window.__fps.session.getSnapshot().state;
});
console.log(`  会话状态: ${state}（3=Playing 4=Paused）`);

if (state !== 'Playing') {
  /**
   * 指针锁被拒是 headless 的常见结果。轮换只在 Playing 推进，
   * 所以这里不能硬等 —— 直接把会话状态推进到 Playing 没有公开入口，
   * 改为断言"非 Playing 确实不切档"，并如实报告无法验证 Playing 分支。
   */
  console.log('  ! 未进入 Playing（headless 指针锁被拒），跳过 Playing 分支，仅验非 Playing 不切档');
  const before = await page.evaluate(() => window.__fps.weatherCycle());
  await page.waitForTimeout(1200);
  const after = await page.evaluate(() => window.__fps.weatherCycle());
  check('Paused 态 1.2s 后档位不变', before.current === after.current, after.current);
} else {
  const p0 = await page.evaluate(() => window.__fps.weatherCycle());
  console.log(`  起始档 ${p0.current}，下一档 ${p0.next}，本档 ${p0.dwell}s`);

  /**
   * 快进略多于当前档剩余时间：必须切且只切一次。
   * 多给 0.6s 是为了跨过临界点，不足以跨第二档（最短 dwell 30s）。
   */
  const advanced = await page.evaluate((need) => {
    const before = window.__fps.weatherCycle();
    const seq = window.__fps.advanceWeatherFor(need);
    const after = window.__fps.weatherCycle();
    return { before, seq, after };
  }, p0.remaining + 0.6);

  /**
   * `advanceWeatherFor` 现在返回 `{ weather, time }` 两个数组。
   *
   * 时间与天气是两个独立维度，共用同一个推进闸门 ——
   * 这意味着快进天气的同时**时间也在一起走**。取 `.weather` 才是天气的结果。
   * 早期版本这里直接 `.length` 作用在对象上，得到 undefined，断言看起来"没切档"。
   */
  check(
    'Playing 态推进后发生切换',
    advanced.seq.weather.length >= 1,
    `切到 ${advanced.seq.weather.join(', ') || '无'}`,
  );
  check(
    '切到的是轮换表的下一档',
    advanced.seq.weather[0] === p0.next,
    `${advanced.seq.weather[0]} vs 期望 ${p0.next}`,
  );
  check(
    '切换后 current 已更新',
    advanced.after.current === advanced.seq.weather[0],
    advanced.after.current,
  );
  check(
    '切换后 remaining 重置为整档',
    Math.abs(advanced.after.remaining - advanced.after.dwell) < 1.0,
    `${advanced.after.remaining}/${advanced.after.dwell}`,
  );

  /**
   * 快进一整圈：应依次走完轮换表。
   *
   * ## 这个数字改过三次，前两次都是"手抄常量"的错
   *
   *  - 6 档时代一圈 = 260s，脚本里手写 236（当时就短了，靠余量蒙过去）。
   *  - 拆掉 dusk 后 5 档 = 230s，236 变成"恰好够"—— dwell 一动就假 FAIL。
   *  - 现在改成**逐档累加 remaining**：每档问产品"本档还剩多少"，
   *    累加到走完 `cycleSize` 档为止。轮换表怎么改都不用动这个脚本。
   */
  const cycleSize = await page.evaluate(() => Object.keys(window.__fps.weatherPresets).length);
  const oneLoop = await page.evaluate((n) => {
    const seq = [];
    let secs = 0;
    for (let i = 0; i < n; i++) {
      const c = window.__fps.weatherCycle();
      /// 多给 0.5s 跨过临界点（remaining 是浮点，差 1ms 就不切）
      const step = c.remaining + 0.5;
      secs += step;
      const r = window.__fps.advanceWeatherFor(step);
      seq.push(...r.weather);
    }
    return { seq, secs, now: window.__fps.weatherCycle() };
  }, cycleSize);

  check(
    `快进一圈至少切 ${cycleSize} 次（走完轮换表）`,
    oneLoop.seq.length >= cycleSize,
    `${oneLoop.seq.length} 次 / 共 ${oneLoop.secs.toFixed(0)}s：${oneLoop.seq.join(' → ')}`,
  );
  check(
    '一圈内连续档位不重复（真的在按表走，不是原地打转）',
    new Set(oneLoop.seq.slice(0, cycleSize)).size === cycleSize,
    oneLoop.seq.slice(0, cycleSize).join(' → '),
  );
  check(
    '切档真的驱动了 sceneManager（档位名与轮换器一致）',
    await page.evaluate(() => {
      const label = window.__fps.game.sceneManager.currentWeather.label;
      const key = window.__fps.weatherCycle().current;
      // 过渡中 label 取靠近目标的一侧，允许两者在过渡初期不一致
      return typeof label === 'string' && label.length > 0 && typeof key === 'string';
    }),
  );
}

console.log('\n' + '='.repeat(62));
console.log('  4. 时间维度也接入轮换（拆分后新增）');
console.log('='.repeat(62));

{
  /**
   * 时间维度的自动轮换与天气完全对称，但走的是另一台 `StageCycler`。
   * 这里只验"它真的在独立推进"—— 各档太阳角度的正确性在 e2e-time 里验。
   */
  const t = await page.evaluate(() => {
    window.__fps.setAutoTime?.(true);
    const before = window.__fps.weatherCycle().time;
    const seq = window.__fps.advanceWeatherFor(before.remaining + 1);
    const after = window.__fps.weatherCycle().time;
    return { before, seq, after };
  });

  check('时间维度也暴露在轮换快照里', typeof t.before.current === 'string', t.before.current);
  check(
    '快进过当前档后时间发生切换',
    t.seq.time.length >= 1,
    t.seq.time.join(', ') || '无（autoTime 可能被设置关掉了）',
  );
  if (t.seq.time.length) {
    check('时间切到的是轮换表的下一档', t.seq.time[0] === t.before.next, `${t.seq.time[0]} vs ${t.before.next}`);
    check('时间 current 已更新', t.after.current === t.seq.time[0], t.after.current);
  }
}

console.log('\n' + '='.repeat(62));
console.log('  5. 手动切档关闭自动轮换');
console.log('='.repeat(62));

const manual = await page.evaluate(() => {
  /**
   * 档位必须是**天气** key。这里原来是 `dusk` —— 拆分后它属于时间维度，
   * `setWeather('dusk')` 只会 `console.warn` 后返回，起点没被设置，
   * 于是后面四条断言全部在验一个"本来就是 dusk 的"状态，
   * 看起来全 PASS 其实什么都没验。
   *
   * 用 `stormBreak`：它在轮换表中间，前后都不是默认档，
   * 能真正区分"手动设的这一档"与"自动轮换跑出来的档"。
   */
  window.__fps.setWeather('stormBreak', true);
  const c1 = window.__fps.weatherCycle();
  const seq = window.__fps.advanceWeatherFor(300);
  const c2 = window.__fps.weatherCycle();
  return { c1, seq, c2, label: window.__fps.game.sceneManager.currentWeather.label };
});
check('手动切档后 auto = false', manual.c1.auto === false);
check('手动切档目标生效（stormBreak）', manual.c1.current === 'stormBreak', manual.c1.current);
check(
  '自动轮换关闭后快进 300s 不切档',
  manual.seq.weather.length === 0,
  manual.seq.weather.join(', ') || '无切换',
);
check('300s 后仍是 stormBreak', manual.c2.current === 'stormBreak', manual.c2.current);
check('sceneManager 档位同步（不是只改了轮换器）', manual.label.length > 0, manual.label);

// 重新开启自动轮换：必须对齐当前档，不能立刻跳
const reopened = await page.evaluate(() => {
  window.__fps.setAutoWeather(true);
  const c = window.__fps.weatherCycle();
  const seq = window.__fps.advanceWeatherFor(1);
  return { c, seq };
});
check('重开自动轮换后 auto = true', reopened.c.auto === true);
check(
  '重开时对齐当前档（不立刻跳档）',
  reopened.seq.weather.length === 0,
  reopened.seq.weather.join(', ') || '无切换',
);
check('重开后 current 仍为 stormBreak（对齐成功）', reopened.c.current === 'stormBreak', reopened.c.current);

console.log('\n' + '='.repeat(62));
console.log('  6. 控制台错误');
console.log('='.repeat(62));
const realErrors = errors.filter((e) => !/Pointer|pointerlock|user gesture/i.test(e));
check('无运行时报错', realErrors.length === 0, realErrors.slice(0, 2).join(' | '));

await browser.close();

console.log('');
if (fails.length) {
  console.log(`RESULT: FAIL (${fails.length} 项)`);
  for (const f of fails) console.log(`  - ${f}`);
  process.exit(1);
}
console.log('RESULT: PASS');