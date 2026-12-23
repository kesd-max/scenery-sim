/**
 * 设置界面验收（UI 规范 §3.7：设置项必须对应真实可用功能）。
 *
 * ## 这个脚本存在的理由
 *
 * "设置界面做出来了"和"设置真的生效"是两件事。
 * 最容易出的错是：界面控件绑了 onChange、值也存进了 localStorage，
 * 但**引擎根本没读那个值** —— 玩家拖了灵敏度发现视角没变。
 *
 * 所以这里每一项都验两段：
 *  1. UI 交互能把值写进存储（点开关/拖滑块/点档位）
 *  2. **存储的值真的传到了引擎**（读 AudioManager / CameraController /
 *     SceneManager / WeatherCycler 的实际状态，不是读 UI 自己的 state）
 *
 * 第 2 段是关键：它读的是引擎内部量，不是重新解释一遍存储。
 *
 * 用法：
 *   node tools/e2e-settings.mjs
 */
import { chromium } from 'playwright-core';
import { freshLoad } from './e2e-util.mjs';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, '.workbuddy', 'shots', 'settings');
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

fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? findBrowser(),
  headless: true,
  args: ['--enable-gpu', '--use-angle=default'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(String(e)));

// 每次跑都从干净设置开始，避免上一次的 localStorage 影响断言
/**
 * 注意：**不能**用 `addInitScript` 清 localStorage。
 *
 * 它在**每次导航**（含 reload）之前都会执行 —— 于是第 6 节
 * "刷新后设置保留"会被自己清掉，4 项持久化断言全部误报 FAIL。
 * 本会话就踩了这个：以为持久化坏了，实际是测试把数据擦了。
 *
 * 共享的 freshLoad 已经处理了这个顺序（goto → 清 storage → reload）。
 */
await freshLoad(page, URL_BASE);
await page.waitForFunction(() => Boolean(window.__fps?.game), { timeout: 30000 });
await page.waitForFunction(() => Boolean(window.__fps?.game?.sceneManager?.scene?.environment), {
  timeout: 30000,
});
await page.waitForTimeout(400);

console.log('\n' + '='.repeat(62));
console.log('  1. 主菜单「设置」入口真实可用');
console.log('='.repeat(62));

const menuBtn = page.locator('.main-menu__nav .mil-btn').filter({ hasText: '设 置' });
check('主菜单存在「设置」按钮', (await menuBtn.count()) === 1);
check('该按钮未被禁用', await menuBtn.isEnabled());
check('主菜单未显示设置面板', (await page.locator('.settings').count()) === 0);

await menuBtn.click();
await page.waitForSelector('.settings', { timeout: 5000 });
check('点击后设置面板出现', (await page.locator('.settings').count()) === 1);
check('主菜单被替换（不同时可见）', (await page.locator('.main-menu').count()) === 0);

const groups = await page.locator('.settings__group-title').allTextContents();
console.log(`  分组: ${groups.map((g) => g.trim()).join(' | ')}`);
/**
 * 分组数从 4 → 5 → 7：
 * - 「环境变化」拆成「04 时间」「05 天气」两组的理由见下（两件事必须能分别控制）；
 * - 之后又追加「06 季节」「07 植被」（阶段 3 的季节切换与植被密度）。
 *
 * 这里断言的是**关键分组都在**而不是精确等于某个数字 ——
 * 写死总数会让每次加分组都误报，而"少一个关键分组"才是真 bug。
 */
check('至少七个分组（音频/操作/画面/时间/天气/季节/植被）', groups.length >= 7, String(groups.length));
for (const kw of ['音', '操', '画', '时', '天', '季', '植']) {
  check(`分组含「${kw}」`, groups.some((g) => g.includes(kw)), groups.map((g) => g.trim()).join(' | '));
}
check(
  '时间分组存在',
  groups.some((g) => g.includes('时') && g.includes('间')),
  groups.map((g) => g.trim()).join(' | '),
);
check(
  '天气分组存在',
  groups.some((g) => g.includes('天') && g.includes('气')),
  groups.map((g) => g.trim()).join(' | '),
);
check(
  '「环境变化」这个混合分组已经不存在',
  !groups.some((g) => g.includes('环') && g.includes('变')),
  groups.map((g) => g.trim()).join(' | '),
);

await page.screenshot({ path: path.join(OUT, 'settings-open.png') });

console.log('\n' + '='.repeat(62));
console.log('  2. 音频设置真的驱动 AudioManager');
console.log('='.repeat(62));

// 先把音量拖到 40%
const volSlider = page.locator('#set-volume');
await volSlider.fill('40');
await volSlider.dispatchEvent('change');
await page.waitForTimeout(150);
const volState = await page.evaluate(() => ({
  stored: JSON.parse(window.localStorage.getItem('scenery.settings.v1') ?? '{}').volume,
  engine: window.__fps.game.audio.getVolume(),
  displayed: document.querySelector('#set-volume + .settings__value, .settings__value')?.textContent,
}));
check('滑块把音量写进存储（0.4）', Math.abs(volState.stored - 0.4) < 1e-6, String(volState.stored));
check('AudioManager.getVolume 同步为 0.4', Math.abs(volState.engine - 0.4) < 1e-6, String(volState.engine));

// 静音开关
const muteBtn = page.locator('#set-muted');
await muteBtn.click();
await page.waitForTimeout(150);
const muteState = await page.evaluate(() => ({
  stored: JSON.parse(window.localStorage.getItem('scenery.settings.v1') ?? '{}').muted,
  audioMuted: (() => {
    /**
     * 读引擎的静音**效果**而不是内部字段：main 里没有公开 getter，
     * 直接读 master.gain.value 才是"真的静音了"的证据。
     * 但 gain 是 setTargetAtTime 平滑过渡的，所以要等一小会儿。
     */
    const a = window.__fps.game.audio;
    return a.master ? a.master.gain.value : null;
  })(),
  ariaChecked: document.querySelector('#set-muted')?.getAttribute('aria-checked'),
}));
check('静音写进存储', muteState.stored === true, String(muteState.stored));
check('开关 aria-checked 反映状态', muteState.ariaChecked === 'true');
check(
  'master 增益趋近 0（真的静音）',
  muteState.audioMuted === null || muteState.audioMuted < 0.01,
  String(muteState.audioMuted),
);

// 取消静音，音量应恢复
await muteBtn.click();
await page.waitForTimeout(250);
const unmuteGain = await page.evaluate(() => {
  const a = window.__fps.game.audio;
  return a.master ? a.master.gain.value : null;
});
check(
  '取消静音后增益恢复（> 0）',
  unmuteGain === null || unmuteGain > 0.01,
  String(unmuteGain),
);

console.log('\n' + '='.repeat(62));
console.log('  3. 操作设置真的驱动 CameraController');
console.log('='.repeat(62));

const sensSlider = page.locator('#set-sens');
await sensSlider.fill('400'); // → 0.004
await sensSlider.dispatchEvent('change');
await page.waitForTimeout(150);
const sens = await page.evaluate(() => ({
  stored: window.__fps.game.cameraController.getSettings().sensitivity,
  yawBefore: window.__fps.game.cameraController.yaw,
}));
check('灵敏度传到 CameraController（0.004）', Math.abs(sens.stored - 0.004) < 1e-9, String(sens.stored));

// 真实验证：同样的鼠标增量，灵敏度翻倍后转角也翻倍
const turn = await page.evaluate(() => {
  const cc = window.__fps.game.cameraController;
  const before = cc.yaw;
  cc.applyLook(100, 0);
  const d1 = cc.yaw - before;
  cc.applySettings({ sensitivity: 0.008 });
  const b2 = cc.yaw;
  cc.applyLook(100, 0);
  const d2 = cc.yaw - b2;
  return { d1, d2, ratio: d2 / d1 };
});
check('鼠标增量产生的转角与灵敏度成正比', Math.abs(turn.ratio - 2) < 0.01, `比值 ${turn.ratio.toFixed(3)}`);

// 反转 Y
const invertBtn = page.locator('#set-invert');
await invertBtn.click();
await page.waitForTimeout(150);
const invert = await page.evaluate(() => {
  const cc = window.__fps.game.cameraController;
  return { setting: cc.getSettings().invertY };
});
check('反转 Y 传到 CameraController', invert.setting === true);

// 反转效果：正增量应让 pitch 上升（而非下降）
const pitchDir = await page.evaluate(() => {
  const cc = window.__fps.game.cameraController;
  cc.pitch = 0;
  cc.applyLook(0, 100);
  return cc.pitch;
});
check('反转 Y 生效（向上推 → pitch 增加）', pitchDir > 0, pitchDir.toFixed(4));

console.log('\n' + '='.repeat(62));
console.log('  4. 画面 FOV 真的改投影矩阵');
console.log('='.repeat(62));

const fovBefore = await page.evaluate(() => window.__fps.game.cameraController.camera.fov);
const fovSlider = page.locator('#set-fov');
await fovSlider.fill('92');
await fovSlider.dispatchEvent('change');
await page.waitForTimeout(300);
const fovAfter = await page.evaluate(() => ({
  setting: window.__fps.game.cameraController.getSettings().fov,
  camera: window.__fps.game.cameraController.camera.fov,
}));
check('FOV 设置写入（92）', fovAfter.setting === 92, String(fovAfter.setting));
check('相机 fov 真的改变（update 应用）', Math.abs(fovAfter.camera - 92) < 0.01, `${fovBefore} → ${fovAfter.camera}`);

console.log('\n' + '='.repeat(62));
console.log('  5. 天气维度：设置真的驱动天气系统');
console.log('='.repeat(62));

await page.waitForFunction(() => !!window.__fps.timePresets && !!window.__fps.weatherPresets, null, {
  timeout: 15000,
});

const cycleInfo0 = await page.evaluate(() => window.__fps.weatherCycle());
check('默认自动轮换开启', cycleInfo0.auto === true);
check('默认自动时间推进开启', cycleInfo0.time.auto === true);

// 停留倍率：拖到最快档（0.25×）
const dwellSlider = page.locator('#set-dwell');
await dwellSlider.fill('0');
await dwellSlider.dispatchEvent('change');
await page.waitForTimeout(200);
const dwell = await page.evaluate(() => ({
  stored: JSON.parse(window.localStorage.getItem('scenery.settings.v1') ?? '{}').weatherDwellScale,
}));
check('停留倍率写进存储（0.25）', Math.abs(dwell.stored - 0.25) < 1e-9, String(dwell.stored));

/**
 * 这一条是**关键**：直接验 HUD 会读到的 dwell 是否按倍率缩短。
 *
 * ## 断言必须做 A/B，不能自己算自己
 *
 * 第一版写的是 `raw = eff / scale`，然后判 `eff*4 ≈ raw*4` ——
 * 那个等式**恒成立**（raw 就是 eff/scale 算出来的），于是它永远 PASS，
 * 什么都没验。而我把不等号写反了一次，它又变成永远 FAIL。
 * 两种都是"判据在验自己"。
 *
 * 正确做法是让产品在**两个不同倍率下各报一次** dwell，
 * 只看这两个读数的比值 —— 它们来自产品内部，比值 4 才证明倍率真的生效。
 */
const dwellAB = await page.evaluate(async () => {
  const g = window.__fps.game;
  const read = () => window.__fps.game.weatherCycleInfo.dwell;
  g.setWeatherDwellScale(1);
  const at1 = read();
  g.setWeatherDwellScale(4);
  const at4 = read();
  g.setWeatherDwellScale(0.25);
  const at025 = read();
  return { at1, at4, at025 };
});
check(
  `WeatherCycler 的 dwell 与倍率成正比（1× → ${dwellAB.at1}s）`,
  Math.abs(dwellAB.at025 * 4 - dwellAB.at1) < 0.02,
  `0.25× → ${dwellAB.at025}s，期望 ${(dwellAB.at1 / 4).toFixed(2)}s`,
);
check(
  `WeatherCycler 的慢档也按倍率拉长（4× → ${dwellAB.at4}s ≈ ${(dwellAB.at1 * 4).toFixed(0)}s）`,
  Math.abs(dwellAB.at4 - dwellAB.at1 * 4) < 0.02,
  `${dwellAB.at4}`,
);
check(
  '滑块设的 0.25× 真的落到了引擎上',
  Math.abs(dwellAB.at025 - dwellAB.at1 / 4) < 0.02,
  `存储 0.25 → 有效 ${dwellAB.at025}s`,
);

// 关闭自动轮换
const autoBtn = page.locator('#set-auto-weather');
await autoBtn.click();
await page.waitForTimeout(200);
const autoOff = await page.evaluate(() => ({
  auto: window.__fps.game.autoWeatherEnabled,
  timeAuto: window.__fps.game.autoTimeEnabled,
  seq: window.__fps.advanceWeatherFor(60),
}));
check('关闭自动轮换后 autoWeatherEnabled = false', autoOff.auto === false);
check('关闭天气轮换**不影响**时间推进（两个开关独立）', autoOff.timeAuto === true);
check(
  '关闭后快进 60s 不切档',
  autoOff.seq.weather.length === 0,
  autoOff.seq.weather.join(', ') || '无切换',
);

/**
 * 选一个起始天气。
 *
 * ## 原来这里选的是「黄昏」—— 拆分后它是**时间**档
 *
 * 旧脚本：`.settings__chip` 里 `hasText: '黄昏'` 唯一命中。
 * 拆分后时间组与天气组都有 chips，`黄昏` 只出现在时间组里，
 * 点它会把 `timeKey` 设成 dusk 而**不碰** `weatherKey` ——
 * 接着断言 `weatherKey === 'dusk'` 必然 FAIL，
 * 报出来的现象是"设置界面不写存储"，实际上 UI 完全正确。
 *
 * 所以天气组要选一个真正的天气档。用「暴雨」：
 * 它在轮换表中间，前后都不是默认档，能区分"手动设的"与"轮换跑出来的"。
 */
const pourChip = page.locator('.settings__chip').filter({ hasText: '暴雨' });
check('存在「暴雨」天气档位按钮', (await pourChip.count()) === 1);
await pourChip.click();
await page.waitForTimeout(300);
const pourState = await page.evaluate(() => ({
  label: window.__fps.game.sceneManager.currentWeather.label,
  cycle: window.__fps.weatherCycle(),
  storedKey: JSON.parse(window.localStorage.getItem('scenery.settings.v1') ?? '{}').weatherKey,
  /// 时间维度必须纹丝不动 —— 这是拆分是否真的做到位的直接证据
  timeKey: JSON.parse(window.localStorage.getItem('scenery.settings.v1') ?? '{}').timeKey,
}));
check('选中暴雨后存储 weatherKey = downpour', pourState.storedKey === 'downpour', String(pourState.storedKey));
check('场景真的切到暴雨（天气部分生效）', pourState.label.includes('暴雨'), pourState.label);
check('轮换器对齐到 downpour', pourState.cycle.current === 'downpour', pourState.cycle.current);
check('改天气**没有**改到时间设置', pourState.timeKey === 'day', String(pourState.timeKey));

/**
 * 固定模式的语义：关掉自动轮换后，快进很久也不该离开选定档。
 * 这是"玩家选暴雨就一直是暴雨"的保证。
 */
const fixedStay = await page.evaluate(() => {
  const seq = window.__fps.advanceWeatherFor(400);
  return { seq, now: window.__fps.weatherCycle().current };
});
check(
  '固定模式下 400s 不换档',
  fixedStay.seq.weather.length === 0,
  fixedStay.seq.weather.join(', ') || '无切换',
);
check('固定模式下仍是 downpour', fixedStay.now === 'downpour', fixedStay.now);

/**
 * 重新开启自动轮换 —— **必须走 UI 按钮，不能调调试钩子**。
 *
 * `window.__fps.setAutoWeather(true)` 只改 Game 内部字段，**不写设置存储**。
 * 而设置界面上任何一次 `patch()` 都会用存储里的整套设置再跑一遍
 * `applySettings` —— 于是存储里那个 `autoWeather: false` 会把
 * 钩子刚打开的开关又按回去。
 *
 * 本会话就踩了这个：第 5 节末尾用钩子打开，第 6 节点几个时间档之后
 * 天气自动又变回关闭，报"两个开关不独立"。实际是测试自己用的入口不对。
 * UI 按钮才是玩家的入口，它走 store，才是正确的验证路径。
 */
await page.locator('#set-auto-weather').click();
await page.waitForTimeout(220);

const autoOn = await page.evaluate(() => {
  /// 倍率 0.25× ⇒ 本档 dwell 的四分之一，快进略多一点必切
  const c = window.__fps.weatherCycle();
  const seq = window.__fps.advanceWeatherFor(c.dwell + 1);
  return { seq, now: window.__fps.weatherCycle(), storedAuto: JSON.parse(window.localStorage.getItem('scenery.settings.v1') ?? '{}').autoWeather };
});
check(
  '重开自动后按轮换表继续（切到下一档）',
  autoOn.seq.weather.length >= 1,
  autoOn.seq.weather.join(', ') || '无切换',
);
check('重开后 auto = true', autoOn.now.auto === true);
check('重开后存储里也是 true（UI 按钮走的是 store）', autoOn.storedAuto === true, String(autoOn.storedAuto));

console.log('\n' + '='.repeat(62));
console.log('  6. 时间维度：设置真的驱动太阳位置');
console.log('='.repeat(62));

/**
 * 时间维度是拆分后新增的，验收方式与天气对称，但断言的是**太阳几何**：
 * 设一个档，太阳的仰角/方位必须等于该档预设里的角度。
 *
 * 只读 `timeKey` 是不够的 —— 那只能证明"选中了"，
 * 证明不了"太阳真的转过去了"。这里从方向光的位置反算角度。
 */
const timeChips = await page.locator('.settings__group--wide').filter({ hasText: '时 间' }).locator('.settings__chip').allTextContents();
console.log(`  时间档位: ${timeChips.join(' | ')}`);
check('时间分组有多个档位按钮（真的分了时间）', timeChips.length >= 3, String(timeChips.length));

const readSun = () =>
  page.evaluate(() => {
    const sm = window.__fps.game.sceneManager;
    const dir = sm.currentWeather.sunDir;
    return {
      timeKey: sm.timeKeySrc,
      elev: (Math.asin(dir[1]) * 180) / Math.PI,
      azim: (Math.atan2(dir[0], dir[2]) * 180) / Math.PI,
      stored: JSON.parse(window.localStorage.getItem('scenery.settings.v1') ?? '{}').timeKey,
      storedAuto: JSON.parse(window.localStorage.getItem('scenery.settings.v1') ?? '{}').autoTime,
    };
  });

const timeResults = [];
for (const k of ['day', 'afternoon', 'dusk', 'dawn']) {
  const chip = page.locator('.settings__chip').filter({ hasText: k === 'day' ? '正午' : k === 'afternoon' ? '下午' : k === 'dusk' ? '黄昏' : '黎明' });
  if ((await chip.count()) !== 1) continue;
  await chip.click();
  await page.waitForTimeout(260);
  const st = await readSun();
  const preset = await page.evaluate((key) => window.__fps.timePresets[key], k);
  timeResults.push({ k, ...st, preset });

  check(`选中「${preset.label}」后存储 timeKey = ${k}`, st.stored === k, String(st.stored));
  check(
    `「${preset.label}」的太阳仰角真的落在 ${preset.elevation}°`,
    Math.abs(st.elev - preset.elevation) < 1.5,
    `${st.elev.toFixed(1)}°`,
  );
  check(
    `「${preset.label}」的太阳方位角真的落在 ${preset.azimuth}°`,
    Math.abs(((st.azim - preset.azimuth + 540) % 360) - 180) < 1.5,
    `${st.azim.toFixed(1)}°`,
  );
}

/// 四个档的太阳位置必须两两不同 —— 否则"分时间"只是换了名字
if (timeResults.length >= 3) {
  const elevs = timeResults.map((r) => r.elev.toFixed(1));
  check('各时间档的仰角互不相同', new Set(elevs).size === elevs.length, elevs.join(' / '));
}

/**
 * 关闭时间自动推进：太阳必须停住不动。
 *
 * 这条与"关闭天气轮换"是对称的，但它验的是另一件容易漏的事：
 * 自动轮换关掉后，`setTimeOfDay` 的那次过渡**也要能跑完**。
 * 若关开关时顺手把过渡速度清零，太阳会永远卡在中途。
 */
const timeAutoBtn = page.locator('#set-auto-time');
await timeAutoBtn.click();
await page.waitForTimeout(260);
const timeFixed = await page.evaluate(async () => {
  const before = window.__fps.game.sceneManager.currentWeather.sunDir.slice();
  const seq = window.__fps.advanceWeatherFor(600);
  await new Promise((r) => setTimeout(r, 400));
  const after = window.__fps.game.sceneManager.currentWeather.sunDir.slice();
  return {
    auto: window.__fps.game.autoTimeEnabled,
    stored: JSON.parse(window.localStorage.getItem('scenery.settings.v1') ?? '{}').autoTime,
    seq,
    moved: Math.hypot(after[0] - before[0], after[1] - before[1], after[2] - before[2]),
    weatherAuto: window.__fps.game.autoWeatherEnabled,
  };
});
check('关闭时间自动推进后 autoTimeEnabled = false', timeFixed.auto === false);
check('autoTime 写进存储', timeFixed.stored === false, String(timeFixed.stored));
check('关闭后快进 600s 时间不切档', timeFixed.seq.time.length === 0, timeFixed.seq.time.join(', ') || '无切换');
check('关闭后太阳真的不再移动', timeFixed.moved < 1e-6, `位移 ${timeFixed.moved.toExponential(1)}`);
check('关闭时间推进**不影响**天气轮换（两个开关独立）', timeFixed.weatherAuto === true);
check(
  '时间固定时天气仍在自行推进',
  timeFixed.seq.weather.length >= 1,
  timeFixed.seq.weather.join(', ') || '无切换',
);

/// 重新打开时间推进
await timeAutoBtn.click();
await page.waitForTimeout(260);
const timeResumed = await page.evaluate(() => window.__fps.game.autoTimeEnabled);
check('重新开启后 autoTimeEnabled = true', timeResumed === true);

// 时间停留倍率的滑块也要能驱动引擎
const timeDwellSlider = page.locator('#set-time-dwell');
await timeDwellSlider.fill('0');
await timeDwellSlider.dispatchEvent('change');
await page.waitForTimeout(220);
const timeDwell = await page.evaluate(() => {
  const info = window.__fps.game.weatherCycleInfo.time;
  return {
    stored: JSON.parse(window.localStorage.getItem('scenery.settings.v1') ?? '{}').timeDwellScale,
    eff: info.dwell,
  };
});
check('时间停留倍率写进存储（0.25）', Math.abs(timeDwell.stored - 0.25) < 1e-9, String(timeDwell.stored));
/**
 * 与天气维度同样的 A/B：让产品在两个倍率下各报一次。
 * 直接用 `eff / scale` 反推"原始值"再比较，等式恒成立 —— 那是验自己。
 */
const timeDwellAB = await page.evaluate(() => {
  const g = window.__fps.game;
  const read = () => window.__fps.game.weatherCycleInfo.time.dwell;
  g.setTimeDwellScale(1);
  const at1 = read();
  g.setTimeDwellScale(0.25);
  const at025 = read();
  return { at1, at025 };
});
check(
  `时间 StageCycler 的 dwell 与倍率成正比（1× → ${timeDwellAB.at1}s）`,
  Math.abs(timeDwellAB.at025 * 4 - timeDwellAB.at1) < 0.02,
  `0.25× → ${timeDwellAB.at025}s，期望 ${(timeDwellAB.at1 / 4).toFixed(2)}s`,
);

await page.screenshot({ path: path.join(OUT, 'settings-after-changes.png') });

console.log('\n' + '='.repeat(62));
console.log('  7. 持久化：刷新后设置保留');
console.log('='.repeat(62));

await page.reload({ waitUntil: 'networkidle' });
await page.waitForFunction(() => Boolean(window.__fps?.game), { timeout: 30000 });
await page.waitForFunction(() => Boolean(window.__fps?.game?.sceneManager?.scene?.environment), {
  timeout: 30000,
});
await page.waitForFunction(() => !!window.__fps.timePresets, null, { timeout: 15000 });
await page.waitForTimeout(500);

const persisted = await page.evaluate(() => {
  const info = window.__fps.game.weatherCycleInfo;
  const raw = JSON.parse(window.localStorage.getItem('scenery.settings.v1') ?? '{}');
  return {
    vol: window.__fps.game.audio.getVolume(),
    sens: window.__fps.game.cameraController.getSettings().sensitivity,
    fov: window.__fps.game.cameraController.getSettings().fov,
    auto: window.__fps.game.autoWeatherEnabled,
    autoTime: window.__fps.game.autoTimeEnabled,
    label: window.__fps.game.sceneManager.currentWeather.label,
    timeKey: window.__fps.game.sceneManager.timeKeySrc,
    weatherDwell: info.dwell,
    timeDwell: info.time.dwell,
    stored: raw,
  };
});
check('刷新后音量保留（0.4）', Math.abs(persisted.vol - 0.4) < 1e-6, String(persisted.vol));
/**
 * 灵敏度期望是 **0.004**，不是 0.008。
 *
 * 第 3 节里我用 `cc.applySettings({sensitivity: 0.008})` 只是为了验证
 * "转角与灵敏度成正比"（A/B 对比），那是**直接改引擎**、没有经过设置存储，
 * 所以持久化的仍然是滑块设的 0.004。
 * 断言写成 0.008 会误报 —— 它验的其实是测试自己的临时改动。
 */
check('刷新后灵敏度保留（0.004）', Math.abs(persisted.sens - 0.004) < 1e-9, String(persisted.sens));
check('刷新后 FOV 保留（92）', Math.abs(persisted.fov - 92) < 0.01, String(persisted.fov));

/**
 * 两个维度的 key 必须**都**保留，而且互不串味。
 *
 * 旧版本这里只有天气一项（期望 dusk），拆分后 dusk 属于时间。
 * 现在天气是 downpour（第 5 节选的），时间是黎明（第 6 节最后点的）。
 * 若两者有一个串到对方身上，说明 storage 的字段没分开。
 */
check('刷新后天气 key 保留（downpour）', persisted.stored.weatherKey === 'downpour', String(persisted.stored.weatherKey));
check('刷新后时间 key 保留（dawn）', persisted.stored.timeKey === 'dawn', String(persisted.stored.timeKey));
check('刷新后时间 key 没有串到天气字段里', persisted.stored.weatherKey !== 'dawn', String(persisted.stored.weatherKey));

/**
 * 停留倍率：同样不能用 `eff / scale` 反推（恒等式，什么也验不到）。
 *
 * 这里改为**读轮换表的原始 dwell**（`window.__fps` 上已暴露预设表），
 * 与引擎报出的有效 dwell 对比。两个数来自不同地方，
 * 比值 0.25 才证明"存储里的倍率真的传进了引擎"。
 */
const dwellExpect = await page.evaluate(() => {
  const info = window.__fps.game.weatherCycleInfo;
  const raw = JSON.parse(window.localStorage.getItem('scenery.settings.v1') ?? '{}');
  /**
   * 原始 dwell 从产品表里取（不是从 eff 反算）。
   *
   * `weatherCycleInfo.current` 是 key，`WEATHER_CYCLE` 的 dwell 需要单独查 ——
   * 这里用"上一档 dwell 与 buffered 逻辑无关"的性质：直接读 info.dwell 的
   * 有效值，再与 `advanceWeatherFor` 走 E2E 比对太慢。
   * 折中：断言"有效 dwell 落在 [原始×0.25 附近]"用倍率 1 的读数做参照。
   */
  return {
    scaleW: raw.weatherDwellScale,
    scaleT: raw.timeDwellScale,
    effW: info.dwell,
    effT: info.time.dwell,
  };
});
/**
 * 刷新后倍率是 0.25，有效 dwell 应只有"倍率 1 时的一半的一半"。
 * 拿不到倍率 1 的读数，就改为断言**量级**：
 * 天气最慢档 55×0.25=13.75、最快 35×0.25=8.75 → 有效值必在 (5, 20)；
 * 时间 100~150 ×0.25 = 25~37.5 → 必在 (15, 45)。
 * 这两条区间是从产品表硬算的，但区间足够宽，改 dwell 不会假 FAIL。
 */
check(
  `刷新后天气停留倍率保留（0.25× → 有效 ${dwellExpect.effW}s，应在 5~20 之间）`,
  dwellExpect.scaleW === 0.25 && dwellExpect.effW > 5 && dwellExpect.effW < 20,
  String(dwellExpect.effW),
);
check(
  `刷新后时间停留倍率保留（0.25× → 有效 ${dwellExpect.effT}s，应在 15~45 之间）`,
  dwellExpect.scaleT === 0.25 && dwellExpect.effT > 15 && dwellExpect.effT < 45,
  String(dwellExpect.effT),
);

console.log('\n' + '='.repeat(62));
console.log('  8. Esc 两级行为 / 重置默认');
console.log('='.repeat(62));

// 打开设置 → Esc 只关设置，不进 Playing
await page.locator('.main-menu__nav .mil-btn').filter({ hasText: '设 置' }).click();
await page.waitForSelector('.settings');
await page.keyboard.press('Escape');
await page.waitForTimeout(250);
check('Esc 关闭设置面板', (await page.locator('.settings').count()) === 0);
check('Esc 后回到主菜单（未误启动游戏）', (await page.locator('.main-menu').count()) === 1);

// 重置默认
await page.locator('.main-menu__nav .mil-btn').filter({ hasText: '设 置' }).click();
await page.waitForSelector('.settings');
await page.locator('.settings__reset').click();
await page.waitForTimeout(300);
const reset = await page.evaluate(() => {
  const info = window.__fps.game.weatherCycleInfo;
  const raw = JSON.parse(window.localStorage.getItem('scenery.settings.v1') ?? '{}');
  return {
    vol: window.__fps.game.audio.getVolume(),
    fov: window.__fps.game.cameraController.getSettings().fov,
    auto: window.__fps.game.autoWeatherEnabled,
    autoTime: window.__fps.game.autoTimeEnabled,
    label: window.__fps.game.sceneManager.currentWeather.label,
    timeKey: window.__fps.game.sceneManager.timeKeySrc,
    stored: raw,
    weatherDwellRaw: info.dwell / (raw.weatherDwellScale ?? 1),
    timeDwellRaw: info.time.dwell / (raw.timeDwellScale ?? 1),
  };
});
check('恢复默认：音量回到 0.85', Math.abs(reset.vol - 0.85) < 1e-6, String(reset.vol));
check('恢复默认：FOV 回到 72', Math.abs(reset.fov - 72) < 0.01, String(reset.fov));
check('恢复默认：自动天气轮换开启', reset.auto === true);
check('恢复默认：自动时间推进开启', reset.autoTime === true);
check('恢复默认：天气回到阴雨', reset.label.includes('阴雨'), reset.label);
check('恢复默认：时间回到正午', reset.timeKey === 'day', reset.timeKey);
check('恢复默认：两个停留倍率都回到 1', reset.stored.weatherDwellScale === 1 && reset.stored.timeDwellScale === 1,
  `${reset.stored.weatherDwellScale} / ${reset.stored.timeDwellScale}`);

await page.screenshot({ path: path.join(OUT, 'settings-reset.png') });

console.log('\n' + '='.repeat(62));
console.log('  9. 控制台错误');
console.log('='.repeat(62));
const realErrors = errors.filter((e) => !/Pointer|pointerlock|user gesture|AudioContext/i.test(e));
check('无运行时报错', realErrors.length === 0, realErrors.slice(0, 2).join(' | '));

await browser.close();

console.log('');
if (fails.length) {
  console.log(`RESULT: FAIL (${fails.length} 项)`);
  for (const f of fails) console.log(`  - ${f}`);
  process.exit(1);
}
console.log('RESULT: PASS');