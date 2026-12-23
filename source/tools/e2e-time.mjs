/**
 * 时间 / 天气双维度浏览器验收。
 *
 * ## 这个脚本回答用户的原话
 *
 * 「雨这些天气应该和时间分开，黄昏是时间，你要分为不同时间，
 *   太阳的位置随着慢慢动」
 *
 * 拆成四条可验证的事实：
 *   1. **解耦**：`setTimeOfDay` 与 `setWeather` 互不影响
 *      （设时间不改雨的密度，设天气不改太阳方向）
 *   2. **分时间**：存在多个不同的时间档，且它们的天光/太阳位置真的不同
 *   3. **太阳慢慢动**：逐帧采样太阳方向，路径连续、无跳变
 *   4. **组合可达**：「黄昏 + 暴雨」这种旧结构里不存在的组合能真的出现
 *
 * ## 为什么必须在浏览器里再验一遍
 *
 * 纯逻辑探针（probe-time / probe-environment）验的是**纯函数**。
 * 但真正让玩家看到太阳的是 `SceneManager.writeEnvironment` →
 * `sunLight.position` → `skyDome.setSunDirection` 这条链路。
 * 中间任何一环写错（比如忘了同步 `timeCurrent`、或者方向用错对象），
 * 纯函数依然全部 PASS，画面却纹丝不动。
 *
 * 本项目已有教训：`setWeather` 六档纯逻辑全 PASS，但全项目无人调用。
 *
 * ## 用法
 *   node tools/e2e-time.mjs
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '../.workbuddy/shots');
const URL_BASE = process.env.FPS_URL || 'http://localhost:5173/';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

let fail = 0;
const check = (name, ok, detail = '') => {
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? '：' + detail : ''}`);
};
const info = (name, v) => console.log(`  ---   ${name}：${v}`);

if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: EDGE,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

await page.addInitScript(() => {
  try {
    window.localStorage.removeItem('scenery.settings.v1');
  } catch {
    /* 隐私模式：本来也是默认值 */
  }
});

await page.goto(URL_BASE, { waitUntil: 'networkidle' });
await page.waitForFunction(() => !!window.__fps, null, { timeout: 30000 });
/// 等时间/天气预设表异步挂上
await page.waitForFunction(() => !!window.__fps.timePresets && !!window.__fps.weatherPresets, null, {
  timeout: 15000,
});
await page.waitForTimeout(600);

/**
 * 等"真的渲染过 N 帧"。无头 SwiftShader 只有 10~20Hz，
 * 固定毫秒会偶发抢在渲染之前读到旧 uniform（本项目踩过）。
 */
const waitFrames = async (n = 4) =>
  page.evaluate(
    (count) =>
      new Promise((resolve) => {
        let i = 0;
        const tick = () => {
          i++;
          if (i >= count) resolve(i);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    n,
  );

/** 读当前渲染链路上的真实值（不是读预设表，是读 Three 对象） */
const readState = () =>
  page.evaluate(() => {
    const g = window.__fps.game;
    const sm = g.sceneManager;
    const env = sm.currentWeather;
    /// 直接读场景里的光源与太阳方向 —— 这才证明"太阳真的被写进去了"
    const scene = sm.scene;
    let sun = null;
    let hemi = null;
    scene.traverse((o) => {
      if (o.isDirectionalLight && o.castShadow) sun = o;
      if (o.isHemisphereLight && !hemi) hemi = o;
    });
    return {
      timeKey: sm.timeKeySrc,
      weatherKey: sm.weatherKeySrc,
      timeLabel: sm.timeLabel,
      label: env.label,
      sunDir: env.sunDir,
      sunColor: env.sunColor,
      sunIntensity: env.sunIntensity,
      hemiSky: env.hemiSky,
      rainDensity: env.rainDensity,
      skyHorizon: env.skyHorizon,
      skyZenith: env.skyZenith,
      /// 光源对象上的实际值（证明 writeEnvironment 跑过）
      lightPos: sun ? [sun.position.x, sun.position.y, sun.position.z] : null,
      lightIntensity: sun ? sun.intensity : null,
      lightColor: sun ? [sun.color.r, sun.color.g, sun.color.b] : null,
      hemiColor: hemi ? [hemi.color.r, hemi.color.g, hemi.color.b] : null,
      timeTransitioning: sm.timeTransitioning,
      weatherTransitioning: sm.weatherTransitioning,
      cycle: g.weatherCycleInfo,
    };
  });

const setTime = async (k) => {
  await page.evaluate((key) => window.__fps.setTimeOfDay(key, true), k);
  await waitFrames(3);
};
const setWeather = async (k) => {
  await page.evaluate((key) => window.__fps.setWeather(key, true), k);
  await waitFrames(3);
};

const tKeys = await page.evaluate(() => Object.keys(window.__fps.timePresets));
const wKeys = await page.evaluate(() => Object.keys(window.__fps.weatherPresets));
info('时间档', tKeys.join(' / '));
info('天气档', wKeys.join(' / '));

console.log('\n=== 1. 基本可用性 ===');
{
  const s = await readState();
  check('__fps.setTimeOfDay 存在', await page.evaluate(() => typeof window.__fps.setTimeOfDay === 'function'));
  check('读取到时间为合法 key', tKeys.includes(s.timeKey), s.timeKey);
  check('读取到天气为合法 key', wKeys.includes(s.weatherKey), s.weatherKey);
  check('太阳方向是单位向量', Math.abs(Math.hypot(...s.sunDir) - 1) < 1e-3, Math.hypot(...s.sunDir).toFixed(4));
  /**
   * 方向光位置 = 方向 × SUN_DISTANCE，且与方向**同向**。
   *
   * 不写死距离值（产品里是 `SUN_POS.length()`，改阴影标定会变），
   * 而是反过来验两件真正重要的事：
   *   1. 位置向量的模长是**常量**（所有档位同一距离 → 阴影相机不用重标）
   *   2. 位置归一化后等于 sunDir（方向真的被写进去了）
   */
  const posLen = Math.hypot(...s.lightPos);
  const posDir = s.lightPos.map((v) => v / posLen);
  const dirErr = Math.hypot(
    posDir[0] - s.sunDir[0],
    posDir[1] - s.sunDir[1],
    posDir[2] - s.sunDir[2],
  );
  check(
    '方向光位置与 sunDir 同向（writeEnvironment 真的写过光源）',
    s.lightPos !== null && dirErr < 1e-3,
    `距离 ${posLen.toFixed(1)}m · 方向误差 ${dirErr.toExponential(1)}`,
  );
  info('当前', `${s.label} · 太阳 ${s.sunIntensity.toFixed(2)} · 雨 ${s.rainDensity}`);
}

console.log('\n=== 2. 各时间档的太阳位置必须真的不同 ===');
{
  const seen = [];
  for (const k of tKeys) {
    await setTime(k);
    const s = await readState();
    seen.push({
      k,
      label: s.timeLabel,
      elev: (Math.asin(s.sunDir[1]) * 180) / Math.PI,
      azim: (Math.atan2(s.sunDir[0], s.sunDir[2]) * 180) / Math.PI,
      intensity: s.sunIntensity,
      horizon: s.skyHorizon,
      pos: s.lightPos,
    });
  }
  for (const v of seen) {
    info(
      `${v.k} (${v.label})`,
      `仰角 ${v.elev.toFixed(1)}° · 方位 ${v.azim.toFixed(1)}° · 强度 ${v.intensity.toFixed(2)}`,
    );
  }

  /// 仰角必须两两不同（否则"分时间"只是换了名字）
  const elevs = seen.map((v) => v.elev);
  const uniqElev = new Set(elevs.map((e) => e.toFixed(2)));
  check('各时间档的太阳仰角互不相同', uniqElev.size === seen.length, elevs.map((e) => e.toFixed(1)).join(' / '));

  /// 方位角也要有两档以上不同（太阳不是只在一条竖直线上上下下）
  const azims = seen.map((v) => v.azim);
  check('方位角存在差异（太阳会绕行，不只是升降）', new Set(azims.map((a) => a.toFixed(1))).size >= 3, azims.map((a) => a.toFixed(1)).join(' / '));

  /// 方向光位置必须跟着变（证明真的写进了 Three 对象）
  const positions = seen.map((v) => v.pos.map((x) => x.toFixed(1)).join(','));
  check('方向光位置随档位改变（不是只改了 uniform）', new Set(positions).size === seen.length, positions.join(' | '));

  /// 方向光在**所有档位**距离都必须相同（阴影相机按这个距离标定过 far=220）
  {
    const lens = new Set();
    for (const k of tKeys) {
      await setTime(k);
      const st = await readState();
      lens.add(Math.hypot(...st.lightPos).toFixed(3));
    }
    check('所有档位的方向光距离一致（阴影相机不用重标）', lens.size === 1, [...lens].join(','));
  }

  /// 正午必须比黄昏亮
  const day = seen.find((v) => v.k === 'day');
  const dusk = seen.find((v) => v.k === 'dusk');
  if (day && dusk) {
    check('正午太阳强于黄昏', day.intensity > dusk.intensity, `${day.intensity.toFixed(2)} > ${dusk.intensity.toFixed(2)}`);
    check('黄昏太阳仰角低于正午', dusk.elev < day.elev, `${dusk.elev.toFixed(1)}° < ${day.elev.toFixed(1)}°`);
  }
}

console.log('\n=== 3. 解耦：设时间不改天气，设天气不改太阳 ===');
{
  /// 先固定一个天气与时间
  await setWeather('overcast');
  await setTime('day');
  const base = await readState();

  /// 只改时间，天气量必须纹丝不动
  await setTime('dusk');
  const afterTime = await readState();
  check(
    '改时间不影响雨密度（两个维度正交）',
    Math.abs(afterTime.rainDensity - base.rainDensity) < 1e-9,
    `${base.rainDensity} → ${afterTime.rainDensity}`,
  );
  check('改时间不影响天气 key', afterTime.weatherKey === base.weatherKey, `${base.weatherKey} → ${afterTime.weatherKey}`);
  check(
    '改时间确实改变了太阳方向',
    Math.hypot(
      afterTime.sunDir[0] - base.sunDir[0],
      afterTime.sunDir[1] - base.sunDir[1],
      afterTime.sunDir[2] - base.sunDir[2],
    ) > 0.05,
    `位移 ${Math.hypot(afterTime.sunDir[0] - base.sunDir[0], afterTime.sunDir[1] - base.sunDir[1], afterTime.sunDir[2] - base.sunDir[2]).toFixed(3)}`,
  );

  /// 只改天气，太阳方向必须纹丝不动
  await setWeather('downpour');
  const afterWeather = await readState();
  check(
    '改天气不影响太阳方向（切天气太阳不会瞬移）',
    Math.hypot(
      afterWeather.sunDir[0] - afterTime.sunDir[0],
      afterWeather.sunDir[1] - afterTime.sunDir[1],
      afterWeather.sunDir[2] - afterTime.sunDir[2],
    ) < 1e-9,
    '位移 0',
  );
  check('改天气确实改变了降雨', afterWeather.rainDensity > afterTime.rainDensity, `${afterTime.rainDensity} → ${afterWeather.rainDensity}`);
  check('改天气不改变时间 key', afterWeather.timeKey === afterTime.timeKey, `${afterTime.timeKey} → ${afterWeather.timeKey}`);
  check(
    '改天气压暗太阳（透射率生效）',
    afterWeather.sunIntensity < afterTime.sunIntensity,
    `${afterTime.sunIntensity.toFixed(2)} → ${afterWeather.sunIntensity.toFixed(2)}`,
  );
}

console.log('\n=== 4. 组合可达：「黄昏 + 暴雨」这类旧结构不存在的档 ===');
{
  await setTime('dusk');
  await setWeather('downpour');
  const s = await readState();
  check('黄昏 + 暴雨可同时存在', s.timeKey === 'dusk' && s.weatherKey === 'downpour', s.label);
  check('标签同时反映两个维度', s.label.includes('黄昏') && s.label.includes('暴雨'), s.label);
  /// 它的太阳必须比"黄昏 + 晴"弱，比"正午 + 暴雨"低
  const duskPour = s.sunIntensity;
  await setWeather('clear');
  const duskClear = await readState();
  check(
    '黄昏+暴雨比黄昏+晴更暗（天气仍在起作用）',
    duskPour < duskClear.sunIntensity,
    `${duskPour.toFixed(2)} vs ${duskClear.sunIntensity.toFixed(2)}`,
  );

  /// 20 种组合全部可设，且互不冲突
  let bad = [];
  for (const t of tKeys) {
    for (const w of wKeys) {
      await page.evaluate(([tk, wk]) => {
        window.__fps.setTimeOfDay(tk, true);
        window.__fps.setWeather(wk, true);
      }, [t, w]);
      await waitFrames(2);
      const st = await readState();
      if (st.timeKey !== t || st.weatherKey !== w) bad.push(`${t}+${w}→${st.timeKey}+${st.weatherKey}`);
    }
  }
  check(
    `全部 ${tKeys.length * wKeys.length} 种组合都能独立设置`,
    bad.length === 0,
    bad.slice(0, 3).join(' | ') || `${tKeys.length * wKeys.length} 种`,
  );
}

console.log('\n=== 5. 太阳沿天球平滑移动（逐帧采样，这是用户的核心诉求）===');
{
  /**
   * 用**真实的平滑过渡**（instant = false）从 day 切到 dusk，逐帧读太阳方向。
   *
   * 这里不能用 instant —— 那会直接跳到终点，
   * 而"太阳慢慢动"恰恰验的是中间过程。
   *
   * ## 为什么采样必须在**页面内**做
   *
   * 第一版是"每帧 evaluate 一次 readState"，结果只采到 4 帧就退出了。
   * 原因是往返一次 CDP 约 30~80ms，而无头 SwiftShader 一帧也是 100ms 上下，
   * 于是**每次读取都错过好几帧**，2.5 秒的过渡被抽成 4 个样本。
   * 抽稀后"单帧位移"实际上是"5 帧位移"，连续性判据就失去意义了。
   *
   * 改成在页面里用 rAF 自采：同一个渲染节奏，一帧不漏。
   */
  await setTime('day');
  const samples = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const out = [];
        const sm = window.__fps.game.sceneManager;
        window.__fps.setTimeOfDay('dusk', false);
        const tick = () => {
          const d = sm.currentWeather.sunDir;
          out.push([d[0], d[1], d[2]]);
          /**
           * 退出条件：过渡结束 **且** 已采够 3 帧。
           * 只看 transitioning 会在第一帧就退出（那一帧 t 可能刚好是 0），
           * 于是只剩 1 个样本，连续性无从判断。
           */
          if (!sm.timeTransitioning && out.length > 3) return resolve(out);
          /// 兜底：最多采 600 帧（约 60 秒 @10Hz），防止真的卡死时无限等
          if (out.length >= 600) return resolve(out);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );

  info('采样帧数', samples.length);
  check('过渡确实经历了多个中间帧（不是一步到位）', samples.length >= 8, `${samples.length} 帧`);

  const angle = (a, b) => {
    const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
    return (Math.acos(dot) * 180) / Math.PI;
  };
  const steps = [];
  for (let i = 1; i < samples.length; i++) steps.push(angle(samples[i - 1], samples[i]));
  const mean = steps.reduce((s, x) => s + x, 0) / steps.length;
  const max = Math.max(...steps);
  const total = steps.reduce((s, x) => s + x, 0);

  info('单帧角位移', `平均 ${mean.toFixed(3)}° · 最大 ${max.toFixed(3)}° · 累计 ${total.toFixed(1)}°`);

  /**
   * 无头 SwiftShader 只有 10~20Hz，dt 大，单帧角位移本来就大。
   * 所以判据用**相对值**：最大单帧 ≤ 平均的 8 倍。
   * 真出现"太阳瞬移"（比如忘了同步 current）时，某一帧会吃掉整段角差，
   * 比值会飙到几十倍。
   */
  check(
    '太阳路径连续：单帧位移无突变（最大 ≤ 平均 × 8）',
    mean > 1e-9 && max / mean <= 8,
    `${(max / mean).toFixed(2)}×`,
  );

  /// day 58° → dusk 12° 共 46°，采样必须覆盖大部分
  check('过渡中太阳确实移动了一段可观的角度', total > 30, `累计 ${total.toFixed(1)}°`);

  /// 仰角单调下降（day 58° → dusk 12°）
  const elevs = samples.map((s) => (Math.asin(s[1]) * 180) / Math.PI);
  let rises = 0;
  for (let i = 1; i < elevs.length; i++) if (elevs[i] > elevs[i - 1] + 0.5) rises++;
  check(
    '过渡中仰角单调下降（太阳一路下沉，不来回摆）',
    rises === 0,
    `${elevs[0].toFixed(1)}° → ${elevs[elevs.length - 1].toFixed(1)}° · 反弹 ${rises} 次`,
  );

  /// 终点必须真的到达 dusk（不是走到一半就断了）
  const endElev = elevs[elevs.length - 1];
  check('过渡终点真的抵达黄昏（仰角 ≈ 12°）', Math.abs(endElev - 12) < 2, `${endElev.toFixed(2)}°`);
}

console.log('\n=== 6. 自动轮换：两个维度各自独立推进 ===');
{
  /**
   * 快进时长必须**从产品的轮换表算**，不能随手写个 120。
   *
   * 时间档停留 100~150 秒、天气档停留 35~60 秒。写死 120 秒时
   * 时间维度可能一次都切不了，于是"只有时间维度发生切换"必假 FAIL ——
   * 数字看起来完全像产品坏了。
   *
   * ## 必须在**设定状态之后**再读 dwell
   *
   * 第一版在设档之前读，读到的是上一节留下的 `dusk`（dwell 100），
   * 而实际要启动的是 `day`（dwell 150）—— 于是按 140 秒快进，
   * 差 10 秒没跨过门槛，报"时间维度没切换"。
   * 这类错误的特征是**数字看起来自洽**，只有比对层级才能发现。
   */
  const dwellAfter = async () => {
    const t = await page.evaluate(() => window.__fps.game.weatherCycleInfo.time.dwell);
    const w = await page.evaluate(() => window.__fps.game.weatherCycleInfo.dwell);
    return { t, w, advance: Math.max(t, w) * 1.4 };
  };

  /// 只开时间、关天气：太阳动，雨不动
  await page.evaluate(() => {
    window.__fps.setTimeOfDay('day', true);
    window.__fps.setWeather('overcast', true);
    window.__fps.game.setAutoWeather(false);
    window.__fps.game.setAutoTime(true);
  });
  const snapA = await readState();
  check('时间自动开启', snapA.cycle.time.auto === true);
  check('天气自动关闭', snapA.cycle.auto === false);

  const d1 = await dwellAfter();
  info('快进时长', `${d1.advance.toFixed(0)}s（时间档 ${d1.t}s / 天气档 ${d1.w}s）`);

  const advanced = await page.evaluate((s) => window.__fps.advanceWeatherFor(s), d1.advance);
  info('快进结果', `时间 [${advanced.time.join(',')}] · 天气 [${advanced.weather.join(',')}]`);
  check(
    '只有时间维度发生了切换（天气被钉住）',
    advanced.time.length > 0 && advanced.weather.length === 0,
    `time=${advanced.time.length} weather=${advanced.weather.length}`,
  );

  /// 反过来：只开天气、关时间
  await page.evaluate(() => {
    window.__fps.game.setAutoTime(false);
    window.__fps.game.setAutoWeather(true);
  });
  const d2 = await dwellAfter();
  const advanced2 = await page.evaluate((s) => window.__fps.advanceWeatherFor(s), d2.advance);
  info('再快进', `${d2.advance.toFixed(0)}s · 时间 [${advanced2.time.join(',')}] · 天气 [${advanced2.weather.join(',')}]`);
  check(
    '只有天气维度发生了切换（时间被钉住）',
    advanced2.weather.length > 0 && advanced2.time.length === 0,
    `time=${advanced2.time.length} weather=${advanced2.weather.length}`,
  );

  /// 两个都开：两维度都在切（默认玩法）
  await page.evaluate(() => {
    window.__fps.game.setAutoTime(true);
    window.__fps.game.setAutoWeather(true);
  });
  const d3 = await dwellAfter();
  const advancedBoth = await page.evaluate((s) => window.__fps.advanceWeatherFor(s), d3.advance);
  info('两个都开', `${d3.advance.toFixed(0)}s · 时间 [${advancedBoth.time.join(',')}] · 天气 [${advancedBoth.weather.join(',')}]`);
  check(
    '两个都开时，两个维度各自按自己的节奏切换',
    advancedBoth.time.length > 0 && advancedBoth.weather.length > 0,
    `time=${advancedBoth.time.length} weather=${advancedBoth.weather.length}`,
  );

  /// 两个都关：都不动（这是截图基线的必要条件）
  await page.evaluate(() => {
    window.__fps.game.setAutoTime(false);
    window.__fps.game.setAutoWeather(false);
  });
  const advanced3 = await page.evaluate(() => window.__fps.advanceWeatherFor(300));
  check(
    '两个都关时完全不推进（截图基线稳定）',
    advanced3.time.length === 0 && advanced3.weather.length === 0,
    `time=${advanced3.time.length} weather=${advanced3.weather.length}`,
  );

  /// HUD 快照要能同时给出两个维度的名字
  const snap = await page.evaluate(() => window.__fps.session.getSnapshot());
  check('HUD 快照含 timeLabel', typeof snap.timeLabel === 'string' && snap.timeLabel.length > 0, snap.timeLabel);
  check('HUD 快照含 weatherLabel', typeof snap.weatherLabel === 'string' && snap.weatherLabel.length > 0, snap.weatherLabel);
  check('HUD 的两个标签不是同一个值', snap.timeLabel !== snap.weatherLabel, `${snap.timeLabel} / ${snap.weatherLabel}`);
}

console.log('\n=== 7. 画面证据：不同时间档的像素不同 ===');
{
  /// 隐藏 UI（截图会把暗色蒙版叠进去，亮度低 40%，本项目踩过）
  await page.evaluate(() => {
    document.querySelectorAll('body > div:not(#root)').forEach((el) => {
      el.style.display = 'none';
    });
    const root = document.getElementById('root');
    if (root) {
      for (const child of Array.from(root.children)) {
        if (child.tagName !== 'CANVAS' && !child.querySelector('canvas')) {
          child.style.display = 'none';
        }
      }
    }
  });

  /**
   * 截画布。
   *
   * **不能用 `locator('canvas').screenshot()`**：上面刚把非画布元素
   * 全部 display:none，画布所在的容器因此重新布局，尺寸在接下来几帧
   * 里持续变化 —— Playwright 的元素截图会一直等"元素稳定"，等到超时
   * （这个测试就是这么在"第 7 节 画面证据"挂掉的，且只在隐藏 UI 之后挂）。
   *
   * 改成读一次包围盒、再按视口裁剪截整页：绕开稳定性判据，
   * 拿到的像素与元素截图完全等价。
   */
  const shot = async (name) => {
    const p = path.join(OUT, `time-${name}.png`);
    const box = await page.locator('canvas').boundingBox();
    await page.screenshot({
      path: p,
      clip: box
        ? { x: box.x, y: box.y, width: box.width, height: box.height }
        : undefined,
    });
    return p;
  };

  /// 固定天气为晴，只变时间 —— 画面差异只能来自太阳
  await setWeather('clear');
  const files = {};
  for (const k of tKeys) {
    await setTime(k);
    await waitFrames(4);
    files[k] = await shot(k);
  }

  /// 用 sharp 统计平均亮度
  const sharpMod = await import('sharp');
  const sharp = sharpMod.default;
  const stats = {};
  for (const [k, f] of Object.entries(files)) {
    const { data, info: meta } = await sharp(f).raw().toBuffer({ resolveWithObject: true });
    let sum = 0;
    const n = meta.width * meta.height;
    for (let i = 0; i < n; i++) {
      const o = i * meta.channels;
      sum += (data[o] * 0.299 + data[o + 1] * 0.587 + data[o + 2] * 0.114);
    }
    stats[k] = sum / n;
    info(`画面亮度 ${k}`, (sum / n).toFixed(1));
  }

  /// 正午必须比黄昏亮（否则"时间"没进画面）
  if (stats.day !== undefined && stats.dusk !== undefined) {
    check('正午画面比黄昏亮（太阳位置真的影响画面）', stats.day > stats.dusk + 2, `day ${stats.day.toFixed(1)} vs dusk ${stats.dusk.toFixed(1)}`);
  }

  /// 至少有两个档的亮度差 > 1.5（证明不是全都一样）
  const vals = Object.values(stats);
  check('不同时间档的画面存在可见差异', Math.max(...vals) - Math.min(...vals) > 1.5, `极差 ${(Math.max(...vals) - Math.min(...vals)).toFixed(1)}`);
}

console.log('\n=== 8. 黄昏的天光证据（暖调来自时间，不是天气） ===');
{
  /**
   * ## 这一段是从 e2e-weather.mjs 迁过来的，而且是**必须迁**
   *
   * 原来它写在天气验收里：`if (byKey.dusk) { ...断言天空偏暖... }`。
   * 拆分成两个维度之后 `dusk` 不再是天气 key，
   * `Object.keys(WEATHER_PRESETS)` 里没有它，于是 `byKey.dusk` 恒为 `undefined` ——
   * **那段断言再也不会执行，却还留在文件里看着像在验**。
   *
   * 这是拆分重构最阴的一类残留：测试没红、代码没删、覆盖率悄悄掉了。
   * 暖调本来就是"低太阳角"的产物，属于时间维度，所以搬到这里才对。
   *
   * ## 判据为什么不是"黄昏比正午更暖"
   *
   * 正午天顶 r/b ≈ 0.065（接近纯蓝），黄昏 ≈ 0.44 —— 比值 6.8 倍，
   * 但那是**分母太小**放大的，不能据此说"黄昏天顶该更暖"。
   * 产品在这个点上是对的：黄昏天顶仍然以蓝为主。
   *
   * 真正该守的两条不变量：
   *   1. 黄昏**地平线**明显暖于自身天顶（> 2×）—— 暖调真的加在地平线附近
   *   2. 黄昏**天顶**仍然 r < b —— 没有把整片天空染橙（过度修正）
   */
  const readSky = () =>
    page.evaluate(() => {
      const sm = window.__fps.game.sceneManager;
      const mesh = sm.scene.getObjectByName?.('skyDome') ?? sm.skyMesh ?? null;
      const u = mesh?.material?.uniforms;
      if (!u) return null;
      return { horizon: u.uHorizon.value.toArray(), zenith: u.uZenith.value.toArray() };
    });

  /// 固定晴天，排除云的干扰 —— 这里只验太阳角度对天光的影响
  await setWeather('clear');

  await setTime('day');
  const daySky = await readSky();
  await setTime('dusk');
  const duskSky = await readSky();
  await setTime('dawn');
  const dawnSky = await readSky();

  if (!daySky || !duskSky || !dawnSky) {
    check('能读到 skyDome 的 uniform', false, '找不到 uHorizon/uZenith');
  } else {
    const rb = (c) => c[0] / c[2];
    info('day', `地平 r/b ${rb(daySky.horizon).toFixed(2)} · 天顶 ${rb(daySky.zenith).toFixed(2)}`);
    info('dusk', `地平 r/b ${rb(duskSky.horizon).toFixed(2)} · 天顶 ${rb(duskSky.zenith).toFixed(2)}`);
    info('dawn', `地平 r/b ${rb(dawnSky.horizon).toFixed(2)} · 天顶 ${rb(dawnSky.zenith).toFixed(2)}`);

    check(
      '黄昏地平线偏暖（r > b）',
      duskSky.horizon[0] > duskSky.horizon[2],
      `r=${duskSky.horizon[0].toFixed(3)} b=${duskSky.horizon[2].toFixed(3)}`,
    );
    check(
      '黄昏地平线明显暖于自身天顶（> 2×）',
      rb(duskSky.horizon) > rb(duskSky.zenith) * 2,
      `${rb(duskSky.horizon).toFixed(2)} vs ${rb(duskSky.zenith).toFixed(2)}`,
    );
    /// 防过度修正：整片天空都染橙就错了
    check(
      '黄昏天顶仍以蓝为主（没把整片天空染橙）',
      duskSky.zenith[2] > duskSky.zenith[0],
      `r=${duskSky.zenith[0].toFixed(3)} b=${duskSky.zenith[2].toFixed(3)}`,
    );
    /// 正午天顶必须比黄昏更"纯蓝"
    check(
      '正午天顶比黄昏更纯蓝',
      rb(daySky.zenith) < rb(duskSky.zenith),
      `${rb(daySky.zenith).toFixed(2)} < ${rb(duskSky.zenith).toFixed(2)}`,
    );
    /// 同一天空下两个低角档的光色都要有所变化，但暖调量应各自独立
    check(
      '黄昏与黎明不是同一套光色（时间档真的不同）',
      JSON.stringify(duskSky.horizon.map((v) => v.toFixed(3))) !==
        JSON.stringify(dawnSky.horizon.map((v) => v.toFixed(3))),
      `dusk ${duskSky.horizon.map((v) => v.toFixed(2)).join(',')} | dawn ${dawnSky.horizon.map((v) => v.toFixed(2)).join(',')}`,
    );
  }

  /**
   * 天气维度**不该**改太阳方向 —— 这条同时证明暖调真的来自时间。
   * 如果切暴雨时天光也变暖，说明天气预设里藏了太阳角度的逻辑。
   */
  await setTime('day');
  await setWeather('clear');
  const clearSky = await readSky();
  await setWeather('downpour');
  const pourSky = await readSky();
  if (clearSky && pourSky) {
    check(
      '切到暴雨不改天顶色相方向（暖调只能来自时间）',
      pourSky.zenith[2] > pourSky.zenith[0],
      `r=${pourSky.zenith[0].toFixed(3)} b=${pourSky.zenith[2].toFixed(3)}`,
    );
  }
  await setWeather('clear');
}

console.log('\n=== 9. 控制台 ===');
{
  /// 忽略已知无害的告警（如 WebGL 性能提示）
  const real = errors.filter(
    (e) => !/WebGL|SwiftShader|GroupMarkerNotSet|Automatic fallback|deprecated/i.test(e),
  );
  if (real.length) for (const e of real.slice(0, 6)) console.log(`  ---   ${e}`);
  check('无意外控制台错误', real.length === 0, real.length ? `${real.length} 条` : '');
}

await browser.close();
console.log('');
console.log(fail === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${fail} 项)`);
process.exit(fail === 0 ? 0 : 1);