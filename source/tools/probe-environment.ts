/**
 * 环境合成探针（纯逻辑，无浏览器）。
 *
 * `composeEnvironment(时间, 天气)` 是整个环境系统的**唯一合成点**。
 * 它的正确性不靠"看截图觉得还行"，而是靠一批**单调性断言**：
 *
 *   - 暴雨必须比晴天暗（sunTransmission 0.35 vs 1.0）
 *   - 阴天必须有雨、晴天必须没有
 *   - 暴雨的雾必须比晴天近
 *   - 黄昏的地平线必须比正午更暖
 *   - 同一时间下，天气越差太阳越弱（**单调**，不允许交叉）
 *
 * ## 为什么要测"单调"而不是测"等于某个值"
 *
 * 等于某个值的断言会在每次调参时全部失败，于是没人再跑这个测试。
 * 而单调性断言表达的是**设计意图**（"天气越差越暗"），
 * 调参区间内它应该一直成立 —— 一旦不成立就说明改出了逻辑矛盾。
 *
 * ## 为什么特别要测"跨维度组合"
 *
 * 旧结构里"黄昏 + 暴雨"这一档根本不存在，所以合成逻辑只要
 * 单维度自洽就够了。拆开之后任意 (时间, 天气) 组合都会被算出来 ——
 * 组合爆炸的同时，也让"某些组合会产生荒谬结果"成为新风险。
 * 这里把 5×5 = 25 种组合全部跑一遍。
 */

import { TIME_PRESETS, DEFAULT_TIME, sunDirection } from '../src/game/infrastructure/data/timePresets.ts';
import { WEATHER_PRESETS, DEFAULT_WEATHER } from '../src/game/infrastructure/data/weatherPresets.ts';
import { composeEnvironment } from '../src/game/infrastructure/data/environment.ts';

let fails = 0;
function check(label, ok, detail) {
  if (!ok) {
    fails++;
    console.log(`  FAIL  ${label}${detail ? `  → ${detail}` : ''}`);
  } else {
    console.log(`  ok    ${label}${detail ? `  (${detail})` : ''}`);
  }
}

const tKeys = Object.keys(TIME_PRESETS);
const wKeys = Object.keys(WEATHER_PRESETS);
const DEG = 180 / Math.PI;

/** 亮度代理：太阳强度 × 环境光强度（不含颜色，只看"进来多少光"） */
const lum = (e) => e.sunIntensity + (e.hemiSky[0] + e.hemiSky[1] + e.hemiSky[2]) * 0.5;

/** 屏幕可见的整体亮度粗估：太阳 + 天光 + 天空三档色 */
const screenLum = (e) => {
  const sky = (e.skyZenith[0] + e.skyZenith[1] + e.skyZenith[2]
    + e.skyMid[0] + e.skyMid[1] + e.skyMid[2]
    + e.skyHorizon[0] + e.skyHorizon[1] + e.skyHorizon[2]) / 3;
  return e.sunIntensity * 0.5 + sky + (e.hemiSky[0] + e.hemiSky[2]) * 0.5;
};

/** 暖度：红蓝比 */
const warmth = (c) => c[0] / Math.max(1e-6, c[2]);

console.log('='.repeat(64));
console.log('  环境合成（时间 × 天气）');
console.log('='.repeat(64));
console.log(`时间 ${tKeys.length} 档 × 天气 ${wKeys.length} 档 = ${tKeys.length * wKeys.length} 种组合`);

// ---------------------------------------------------------------
// 0. 合成不抛错、字段齐全（20 种组合全跑）
// ---------------------------------------------------------------
{
  const bad = [];
  for (const t of tKeys) {
    for (const w of wKeys) {
      try {
        const e = composeEnvironment(TIME_PRESETS[t], WEATHER_PRESETS[w]);
        const missing = ['label', 'sunDir', 'sunColor', 'sunIntensity', 'hemiSky', 'hemiGround',
          'fogColor', 'fogNear', 'fogFar', 'skyZenith', 'skyMid', 'skyHorizon',
          'cloudBright', 'cloudDark', 'cloudCoverage', 'exposure', 'rainDensity',
          'rainOpacity', 'tyndallColor', 'tyndallStrength',
          'gradeShadowTint', 'gradeHighlightTint', 'wetness', 'gradeSaturation']
          .filter((k) => e[k] === undefined);
        if (missing.length) bad.push(`${t}+${w}: 缺 ${missing.join(',')}`);
      } catch (err) {
        bad.push(`${t}+${w}: ${err.message}`);
      }
    }
  }
  check('全部组合都能合成且字段齐全', bad.length === 0, bad.slice(0, 3).join(' | ') || `${tKeys.length * wKeys.length} 种`);
}

// ---------------------------------------------------------------
// 1. 太阳方向 = 时间的严格函数（与天气无关）
// ---------------------------------------------------------------
{
  /**
   * 天气**不能**影响太阳方向。
   *
   * 这一条看着显然，但很容易被"给暴雨加一点光照方向修正"这种
   * 补偿性改动破坏 —— 一旦天气能改方向，太阳就会在切天气时**跳位置**，
   * 而玩家会把它理解为"太阳瞬移了"。
   */
  const bad = [];
  for (const t of tKeys) {
    const ref = sunDirection(TIME_PRESETS[t].elevation, TIME_PRESETS[t].azimuth);
    for (const w of wKeys) {
      const e = composeEnvironment(TIME_PRESETS[t], WEATHER_PRESETS[w]);
      const d = Math.hypot(e.sunDir[0] - ref[0], e.sunDir[1] - ref[1], e.sunDir[2] - ref[2]);
      if (d > 1e-9) bad.push(`${t}+${w}`);
    }
  }
  check('太阳方向只由时间决定（切天气不改变太阳位置）', bad.length === 0, bad.slice(0, 3).join(','));
}

// ---------------------------------------------------------------
// 2. 天气对亮度的影响必须单调
// ---------------------------------------------------------------
{
  /**
   * 固定同一时间，按 sunTransmission 排序天气后，
   * 合成的太阳强度必须**同序**（严格单调）。
   *
   * 这抓的是"某个天气档把 sunTransmission 改了但忘了改补偿系数"，
   * 导致暴雨比阴天还亮这类逻辑矛盾 ——
   * 注意这个错误在单档看数值时完全发现不了（每个数字看着都合理）。
   */
  const sorted = [...wKeys].sort(
    (a, b) => WEATHER_PRESETS[a].sunTransmission - WEATHER_PRESETS[b].sunTransmission,
  );
  const bad = [];
  for (const t of tKeys) {
    const vals = sorted.map((w) => composeEnvironment(TIME_PRESETS[t], WEATHER_PRESETS[w]).sunIntensity);
    for (let i = 1; i < vals.length; i++) {
      if (!(vals[i] > vals[i - 1])) {
        bad.push(`${t}: ${sorted[i - 1]}=${vals[i - 1].toFixed(2)} → ${sorted[i]}=${vals[i].toFixed(2)}`);
      }
    }
  }
  check('太阳强度对太阳透射率严格单调（天气越差越暗）', bad.length === 0, bad.slice(0, 2).join(' | '));
}

{
  /**
   * 晴必须比暴雨明显更亮 —— 用**屏幕亮度代理**而不是只看 sunIntensity。
   *
   * 只看 sunIntensity 会漏掉一种情况：太阳压暗了，但天光/天空色
   * 被 ambientBoost 抬得更高，整屏反而更亮。
   * 项目历史上踩过这个坑：e2e 用 stormBreak（神光档）当"暗档"，
   * 它比晴天还亮，而断言写的是 `Math.abs(a-b) >= N`，方向错了也 PASS。
   *
   * 夜晚档（starAmount > 0.5）允许打平：合成层刻意把天气对天空
   * 色板/云色的影响压到接近零（environment.ts §7.8 —— 夜的主角是
   * 星点，暴雨夜在画面上表现为"云影遮星"，不该亮成一片雾）。
   * 所以夜里"晴 vs 暴雨"的亮度差天然趋近 0，这不违反方向不变量；
   * 但暴雨**比晴更亮**（方向反了）依然不允许。
   */
  const bad = [];
  for (const t of tKeys) {
    const ec = composeEnvironment(TIME_PRESETS[t], WEATHER_PRESETS.clear);
    const ep = composeEnvironment(TIME_PRESETS[t], WEATHER_PRESETS.downpour);
    const clear = screenLum(ec);
    const pour = screenLum(ep);
    const tieOk = ec.starAmount > 0.5 && pour <= clear + 0.03;
    if (!(clear > pour) && !tieOk) {
      bad.push(`${t}: 晴 ${clear.toFixed(2)} vs 暴雨 ${pour.toFixed(2)}`);
    }
  }
  check('每个时间档下，晴不暗于暴雨（夜晚允许打平，方向不能反）', bad.length === 0, bad.slice(0, 2).join(' | ') || `${tKeys.length} 档全通过`);
}

// ---------------------------------------------------------------
// 3. 雨与雾
// ---------------------------------------------------------------
{
  const clear = composeEnvironment(TIME_PRESETS[DEFAULT_TIME], WEATHER_PRESETS.clear);
  const pour = composeEnvironment(TIME_PRESETS[DEFAULT_TIME], WEATHER_PRESETS.downpour);
  check('晴天没有雨（rainDensity = 0）', clear.rainDensity === 0, `clear=${clear.rainDensity}`);
  check('暴雨有明显的雨（rainDensity ≥ 1）', pour.rainDensity >= 1, `downpour=${pour.rainDensity}`);
  check('暴雨的雾比晴天近（能见度更差）', pour.fogFar < clear.fogFar, `晴 far=${clear.fogFar.toFixed(0)}m · 暴雨 far=${pour.fogFar.toFixed(0)}m`);

  /**
   * 雾距离必须为正且 near < far。
   *
   * near >= far 会让 Three 的 Fog 退化成"全屏单色"——
   * 画面变成一片平涂，看起来像渲染挂了。极端天气 × 极端时间的
   * 乘积很容易把它压过头，所以这里扫全部 20 种组合。
   */
  const badFog = [];
  for (const t of tKeys) {
    for (const w of wKeys) {
      const e = composeEnvironment(TIME_PRESETS[t], WEATHER_PRESETS[w]);
      if (!(e.fogNear > 0) || !(e.fogFar > e.fogNear)) {
        badFog.push(`${t}+${w}: ${e.fogNear.toFixed(0)}/${e.fogFar.toFixed(0)}`);
      }
    }
  }
  check('全部组合的雾距离合法（0 < near < far）', badFog.length === 0, badFog.slice(0, 3).join(' | '));
}

// ---------------------------------------------------------------
// 4. 时间对冷暖的影响
// ---------------------------------------------------------------
{
  /**
   * 地平线暖化：低仰角时地平线应当更暖。
   *
   * 但**必须与晴天对比着看** —— 暴雨的雾把天空混成灰色，
   * 那时"暖"被洗掉了是**正确行为**（下雨天不该有金黄晚霞）。
   * 所以这条只在晴天条件下断言。
   */
  const dayE = composeEnvironment(TIME_PRESETS.day, WEATHER_PRESETS.clear);
  const duskE = composeEnvironment(TIME_PRESETS.dusk, WEATHER_PRESETS.clear);
  const dayW = warmth(dayE.skyHorizon);
  const duskW = warmth(duskE.skyHorizon);
  check(
    '晴天时黄昏的地平线比正午更暖',
    duskW > dayW * 1.05,
    `正午 r/b=${dayW.toFixed(2)} → 黄昏 r/b=${duskW.toFixed(2)}`,
  );

  /**
   * 天顶在黄昏**仍然以蓝色为主** —— 暖色必须挤在地平线带。
   *
   * ## 为什么判据是「r/b < 1」而不是「不比正午更暖」
   *
   * 第一版写的是"黄昏天顶的 r/b 不超过正午的 1.15 倍"，结果
   * 正午天顶 r/b = 0.065（几乎纯蓝），黄昏 0.44 —— 比值 6.79×，
   * 断言直接 FAIL。但**产品是对的**：0.44 仍然是蓝色为主
   * （b 是 r 的 2.3 倍），只是不像正午那样"极纯"。
   *
   * 相对比值在这里没有意义，因为正午的分母趋近 0。
   * 真正该守的不变量是"天顶不能变成暖色"，即 **r/b < 1**。
   *
   * 这条来自历史教训：验收"黄昏要暖"时采了天顶，
   * 误判成"暖调没生效"，然后把天顶也调暖了，结果整片天空发黄。
   */
  const zenithDusk = warmth(duskE.skyZenith);
  check(
    '黄昏的天顶仍以蓝色为主（暖色挤在地平线带，没染到天顶）',
    zenithDusk < 1,
    `黄昏天顶 r/b = ${zenithDusk.toFixed(2)}（地平线 ${duskW.toFixed(2)}）`,
  );

  /**
   * 而且天顶必须**明显比地平线冷** —— 这是"渐变"的存在性证明。
   *
   * 如果两者一样暖，天空就是一片单色平涂，纵深全失。
   */
  check(
    '黄昏时地平线明显暖于天顶（天空有冷暖渐变）',
    duskW > zenithDusk * 2,
    `地平线 ${duskW.toFixed(2)} vs 天顶 ${zenithDusk.toFixed(2)}`,
  );

  /**
   * 太阳色随仰角下降而更暖（大气红移）。
   *
   * 合成层用 blueLoss 压蓝通道，所以低仰角的 sunColor 红蓝比更高。
   */
  const sunW = (e) => warmth(e.sunColor);
  check(
    '太阳色随仰角降低而变暖（大气红移生效）',
    sunW(duskE) > sunW(dayE) * 1.15,
    `正午 ${sunW(dayE).toFixed(2)} → 黄昏 ${sunW(duskE).toFixed(2)}`,
  );
}

// ---------------------------------------------------------------
// 5. 曝光与色调
// ---------------------------------------------------------------
{
  /**
   * 曝光只跟时间走，不跟天气走。
   *
   * 若天气也能改曝光，那"暴雨要补光"就会和"黄昏要补光"叠加，
   * 两个补光互相放大 —— 黄昏+暴雨会亮得不像话（实测过的坑）。
   */
  const bad = [];
  for (const t of tKeys) {
    const vals = wKeys.map((w) => composeEnvironment(TIME_PRESETS[t], WEATHER_PRESETS[w]).exposure);
    if (Math.max(...vals) - Math.min(...vals) > 1e-9) bad.push(`${t}: ${vals.map((v) => v.toFixed(3)).join(',')}`);
  }
  check('曝光只由时间决定（天气不参与，避免补光叠加）', bad.length === 0, bad.slice(0, 2).join(' | '));

  /// 曝光在合理区间：>1.5 会整片泛白，<0.6 会压成黑
  const badExp = [];
  for (const t of tKeys) {
    for (const w of wKeys) {
      const e = composeEnvironment(TIME_PRESETS[t], WEATHER_PRESETS[w]);
      if (e.exposure < 0.6 || e.exposure > 1.5) badExp.push(`${t}+${w}: ${e.exposure}`);
    }
  }
  check('曝光在 (0.6, 1.5]', badExp.length === 0, badExp.slice(0, 3).join(','));
}

// ---------------------------------------------------------------
// 6. 体积光
// ---------------------------------------------------------------
{
  const sb = composeEnvironment(TIME_PRESETS[DEFAULT_TIME], WEATHER_PRESETS.stormBreak);
  const clear = composeEnvironment(TIME_PRESETS[DEFAULT_TIME], WEATHER_PRESETS.clear);
  const pour = composeEnvironment(TIME_PRESETS[DEFAULT_TIME], WEATHER_PRESETS.downpour);
  check('雨后神光的体积光最强（设计上它是光柱档）', sb.tyndallStrength > clear.tyndallStrength && sb.tyndallStrength > pour.tyndallStrength, `break=${sb.tyndallStrength} clear=${clear.tyndallStrength} pour=${pour.tyndallStrength}`);

  /**
   * 暴雨的体积光必须很弱 —— 云厚到 0.92，太阳基本被挡住。
   *
   * 若这里给了强光柱，"暴雨里一柱阳光"会非常出戏。
   */
  check('暴雨的体积光很弱（<0.2）', pour.tyndallStrength < 0.2, String(pour.tyndallStrength));

  /**
   * 光柱颜色必须被时间染 —— 黄昏的神光要是暖的。
   */
  const duskBreak = composeEnvironment(TIME_PRESETS.dusk, WEATHER_PRESETS.stormBreak);
  check(
    '光柱颜色被时间染（黄昏暖于正午）',
    warmth(duskBreak.tyndallColor) > warmth(sb.tyndallColor) * 1.1,
    `正午 ${warmth(sb.tyndallColor).toFixed(2)} → 黄昏 ${warmth(duskBreak.tyndallColor).toFixed(2)}`,
  );
}

// ---------------------------------------------------------------
// 7. 标签
// ---------------------------------------------------------------
{
  const e = composeEnvironment(TIME_PRESETS.dusk, WEATHER_PRESETS.downpour);
  check(
    '标签同时包含时间与天气（如「黄昏 · 暴雨」）',
    e.label.includes('黄昏') && e.label.includes('暴雨'),
    e.label,
  );

  /// 所有组合的标签都不重复但可区分
  const labels = new Set();
  let dup = 0;
  for (const t of tKeys) {
    for (const w of wKeys) {
      const l = composeEnvironment(TIME_PRESETS[t], WEATHER_PRESETS[w]).label;
      if (labels.has(l)) dup++;
      labels.add(l);
    }
  }
  check('组合标签互不重复', dup === 0, `${labels.size} 个唯一标签`);
}

// ---------------------------------------------------------------
// 8. 默认值可用
// ---------------------------------------------------------------
{
  const e = composeEnvironment(TIME_PRESETS[DEFAULT_TIME], WEATHER_PRESETS[DEFAULT_WEATHER]);
  const ok = e.rainDensity > 0 && e.sunIntensity > 1;
  check('默认环境可见（有雨、有可用的直射光）', ok, `${e.label} · 雨 ${e.rainDensity} · 太阳 ${e.sunIntensity.toFixed(2)}`);
  /// 默认值下太阳仰角必须够高，否则进游戏第一眼看到的是长影子的傍晚
  const elev = Math.asin(e.sunDir[1]) * DEG;
  check('默认环境太阳仰角 > 40°（开局是白天不是傍晚）', elev > 40, `${elev.toFixed(1)}°`);
}

// ---------------------------------------------------------------
// 9. 湿地面（雨天积水）与调色饱和度
// ---------------------------------------------------------------
{
  /**
   * 湿润度是"下过雨没有"的物理事实，与雨量不是同一个量：
   *
   * - 晴天必须 0（没下雨却满地积水 —— 一眼假）；
   * - 暴雨给满 1.0；
   * - **雨后神光仍然湿**（0.62）：雨几乎停了，但地面还亮着水光，
   *   那是最好看的一帧。若用 rainDensity 推湿度，这里会退化成
   *   "雨一停地就干"。
   */
  const bad = [];
  for (const w of wKeys) {
    const v = WEATHER_PRESETS[w].wetness;
    if (!(v >= 0 && v <= 1)) bad.push(`${w}=${v}`);
  }
  check('湿润度都在 0~1', bad.length === 0, bad.join(' '));
  check('晴天地面是干的', WEATHER_PRESETS.clear.wetness === 0, String(WEATHER_PRESETS.clear.wetness));
  check('暴雨地面湿透（1.0）', WEATHER_PRESETS.downpour.wetness === 1, String(WEATHER_PRESETS.downpour.wetness));
  check(
    '雨后神光地面仍然湿（雨停了但水还在）',
    WEATHER_PRESETS.stormBreak.wetness > 0.4,
    String(WEATHER_PRESETS.stormBreak.wetness),
  );
  check(
    '湿润度穿透到 Environment（否则地面着色器读不到）',
    wKeys.every((w) => composeEnvironment(TIME_PRESETS.day, WEATHER_PRESETS[w]).wetness === WEATHER_PRESETS[w].wetness),
  );

  /// 饱和度：黄昏最浓、正午最淡，且都在安全区间
  const satBad = tKeys.filter((t) => {
    const v = TIME_PRESETS[t].gradeSaturation;
    return !(v >= 1.0 && v <= 1.45);
  });
  check('饱和度倍率都在 1.0~1.45', satBad.length === 0, satBad.join(' '));
  check(
    '黄昏饱和度明显高于正午（"黄昏颜色更重"的主通道）',
    TIME_PRESETS.dusk.gradeSaturation > TIME_PRESETS.day.gradeSaturation * 1.15,
    `正午 ${TIME_PRESETS.day.gradeSaturation} → 黄昏 ${TIME_PRESETS.dusk.gradeSaturation}`,
  );
  check(
    '饱和度穿透到 Environment',
    tKeys.every((t) => composeEnvironment(TIME_PRESETS[t], WEATHER_PRESETS.clear).gradeSaturation === TIME_PRESETS[t].gradeSaturation),
  );
}

// ---------------------------------------------------------------
// 10. 夜晚：最暗档 + 星点通道
// ---------------------------------------------------------------
{
  /**
   * 夜晚必须是**最暗**的时间档（晴天对比）。
   *
   * 这条防的是一种荒谬组合：夜里给某个通道（天光/天空色）
   * 留了白天的量级 —— 切到夜晚却发现比黄昏还亮。
   */
  const lums = tKeys.map((t) => ({
    t,
    lum: screenLum(composeEnvironment(TIME_PRESETS[t], WEATHER_PRESETS.clear)),
  }));
  lums.sort((a, b) => a.lum - b.lum);
  check(
    '夜晚是晴天组合里最暗的时间档',
    lums[0].t === 'night',
    lums.map((x) => `${x.t}=${x.lum.toFixed(2)}`).join(' '),
  );

  /**
   * 夜晚的亮度要比第二暗的黎明再暗一个量级 ——
   * 白天的"暗档"（黎明/黄昏）和真的夜之间必须有断崖，
   * 否则中间插值的过渡期会长时间停在"grey zone"：
   * 天不够黑、星星出不来、画面又暗得看不清。
   */
  check(
    '夜晚比次暗档再暗 3 倍以上（夜与昼的分界是断崖不是斜坡）',
    lums[1].lum > lums[0].lum * 3,
    `${lums[0].t}=${lums[0].lum.toFixed(2)} vs ${lums[1].t}=${lums[1].lum.toFixed(2)}`,
  );

  /// starAmount 只在夜晚为 1、其余为 0
  const starHot = tKeys.filter((t) => TIME_PRESETS[t].starAmount > 0);
  check(
    'starAmount 只在夜晚开启（其余是 0，太阳一出星星就没了）',
    starHot.length === 1 && starHot[0] === 'night',
    starHot.join(',') || '无',
  );
  check(
    'starAmount 穿透到 Environment（任何天气下都不被改写）',
    tKeys.every((t) =>
      wKeys.every((w) => composeEnvironment(TIME_PRESETS[t], WEATHER_PRESETS[w]).starAmount === TIME_PRESETS[t].starAmount),
    ),
  );

  /**
   * 夜的云必须被压暗（见 compose 的 7.8 段）：
   * 夜里云色若仍按白天公式，亮度会是夜空的几十倍，星点全被糊掉。
   */
  const nightClear = composeEnvironment(TIME_PRESETS.night, WEATHER_PRESETS.clear);
  const dayClear = composeEnvironment(TIME_PRESETS.day, WEATHER_PRESETS.clear);
  const maxC = (c: [number, number, number]) => Math.max(...c);
  check(
    '夜的云比白天暗一个量级以上（云是暗影不是主角）',
    maxC(nightClear.cloudBright) < maxC(dayClear.cloudBright) * 0.1,
    `夜 ${maxC(nightClear.cloudBright).toFixed(3)} vs 昼 ${maxC(dayClear.cloudBright).toFixed(2)}`,
  );
  check(
    '夜里云量收敛（晴天夜给星点让出天空）',
    nightClear.cloudCoverage < WEATHER_PRESETS.clear.cloudCoverage * 0.5,
    `${nightClear.cloudCoverage.toFixed(2)} vs 白天 ${WEATHER_PRESETS.clear.cloudCoverage}`,
  );
}

console.log(`\n${fails === 0 ? '全部通过。' : `${fails} 项失败。`}\n`);
process.exit(fails === 0 ? 0 : 1);