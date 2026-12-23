/**
 * 时间维度探针（纯逻辑，无浏览器）。
 *
 * 验的是用户这句诉求背后的三件事：
 *   1. **太阳只由 (elevation, azimuth) 决定**，方向向量是它的严格函数
 *   2. **插值沿天球平滑移动**（不是"三个分量线性插值再归一化"的弦上点）
 *   3. **方位角走最短弧**（dusk -46° → dawn +62° 不该绕 340° 反方向转）
 *
 * ## 为什么这些必须在 Node 里验，而不是开浏览器看
 *
 * "太阳在动"是个**连续量**。靠截图只能看到起点和终点两个静止画面，
 * 完全测不出中间是匀速、是抽搐、还是走了反方向 ——
 * 而这三者恰恰是这次改动最容易出错的地方。
 *
 * 相反，纯函数 `sunDirection` / `lerpTime` 可以逐帧算几百个采样点，
 * 断言"相邻采样点的角位移没有突变"这种只有数值才能表达的性质。
 */

import {
  TIME_PRESETS,
  TIME_ORDER,
  TIME_CYCLE,
  TIME_CYCLE_TOTAL,
  DEFAULT_TIME,
  sunDirection,
  lerpTime,
  cloneTime,
} from '../src/game/infrastructure/data/timePresets.ts';

let fails = 0;
/** @param ok true = 符合预期 */
function check(label, ok, detail) {
  if (!ok) {
    fails++;
    console.log(`  FAIL  ${label}${detail ? `  → ${detail}` : ''}`);
  } else {
    console.log(`  ok    ${label}${detail ? `  (${detail})` : ''}`);
  }
}

const DEG = 180 / Math.PI;

/** 两个单位向量的夹角（度） */
function angleBetween(a, b) {
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  return Math.acos(dot) * DEG;
}

/** 从方向向量反解仰角（度） */
const elevOf = (v) => Math.asin(Math.max(-1, Math.min(1, v[1]))) * DEG;
/** 从方向向量反解方位角（度，0 = +Z） */
const azimOf = (v) => Math.atan2(v[0], v[2]) * DEG;

console.log('='.repeat(64));
console.log('  时间维度（太阳位置 / 插值 / 最短弧）');
console.log('='.repeat(64));

const keys = Object.keys(TIME_PRESETS);
console.log(`时间表 ${keys.length} 档：${TIME_ORDER.join(' → ')}`);
console.log(`轮换一圈 ${TIME_CYCLE_TOTAL}s（${(TIME_CYCLE_TOTAL / 60).toFixed(1)} 分钟）`);

// ---------------------------------------------------------------
// 1. 预设表自身的一致性
// ---------------------------------------------------------------
{
  const sameSet =
    keys.length === TIME_ORDER.length && TIME_ORDER.every((k) => TIME_PRESETS[k]);
  check('TIME_ORDER 与 TIME_PRESETS 的 key 集合一致', sameSet, keys.join(','));

  const missing = TIME_CYCLE.filter((s) => !TIME_PRESETS[s.key]).map((s) => s.key);
  check('轮换表每档都在预设表里', missing.length === 0, missing.join(',') || '全命中');

  check('默认时间在轮换表里', TIME_CYCLE.some((s) => s.key === DEFAULT_TIME), DEFAULT_TIME);
  check('轮换表 dwell 全为正', TIME_CYCLE.every((s) => s.dwell > 0));

  const dupAdj = TIME_CYCLE.filter(
    (s, i) => TIME_CYCLE[(i - 1 + TIME_CYCLE.length) % TIME_CYCLE.length].key === s.key,
  );
  check('轮换表没有相邻重复档', dupAdj.length === 0, dupAdj.map((s) => s.key).join(',') || '');

  /**
   * 仰角必须为正。
   *
   * 太阳在地平线下时方向光 y < 0，会把整个场景**从下方照亮**——
   * 看起来像有人从地里打手电。这个限制写在预设表注释里，
   * 这里用断言钉住，防止后来的人"为了做夜景"随手填个负值。
   */
  const minElev = Math.min(...keys.map((k) => TIME_PRESETS[k].elevation));
  check('所有档位的太阳仰角 > 0（否则光从地下打上来）', minElev > 0, `最低 ${minElev}°`);

  /**
   * 太阳必须在玩家背后。
   *
   * 玩家出生 (0,30) 朝 -Z 看，背后是 +Z → 方位角绝对值 < 90°。
   * 超过 90° 太阳跑到视野前方 → 整片逆光，所有建筑变成剪影。
   */
  const front = keys
    .filter((k) => Math.abs(TIME_PRESETS[k].azimuth) >= 90)
    .map((k) => `${k}:${TIME_PRESETS[k].azimuth}°`);
  check('所有档位的太阳都在玩家背后（|azimuth| < 90°）', front.length === 0, front.join(' ') || keys.map((k) => `${k}:${TIME_PRESETS[k].azimuth}°`).join(' '));

  /**
   * 太阳强度的护栏。
   *
   * 上界 6：超过会把白墙打到 ACES 泛白（历史值 4.0 已是"正午"）。
   * 下界 0.2：本意是抓"0 或负数"这类笔误。夜晚月光 0.35 是
   * 经过截图校准的弱档（0.55 时月光把白墙照得像白天，星空的黑
   * 全被墙面亮度抵消），不能按白天的"太阳"标准要求 ≥0.5。
   */
  const minInt = Math.min(...keys.map((k) => TIME_PRESETS[k].sunIntensity));
  const maxInt = Math.max(...keys.map((k) => TIME_PRESETS[k].sunIntensity));
  check('太阳强度在 (0.2, 6]', minInt > 0.2 && maxInt <= 6, `${minInt} ~ ${maxInt}`);

  const badColor = keys.filter((k) => TIME_PRESETS[k].sunColor.some((c) => c <= 0 || c > 1.6));
  check('太阳色分量在 (0, 1.6]（超过会 ACES 泛白）', badColor.length === 0, badColor.join(',') || '');
}

// ---------------------------------------------------------------
// 2. sunDirection 是 (elevation, azimuth) 的严格函数
// ---------------------------------------------------------------
{
  const bad = keys.filter((k) => {
    const p = TIME_PRESETS[k];
    const v = sunDirection(p.elevation, p.azimuth);
    const len = Math.hypot(v[0], v[1], v[2]);
    /// 三重校验：单位长度、仰角复原、方位角复原
    return (
      Math.abs(len - 1) > 1e-6 ||
      Math.abs(elevOf(v) - p.elevation) > 1e-4 ||
      Math.abs(azimOf(v) - p.azimuth) > 1e-4
    );
  });
  check('sunDirection 往返精确（单位长度 + 角度复原）', bad.length === 0, bad.join(',') || '4 档全准');
}

// ---------------------------------------------------------------
// 3. 插值：沿天球平滑移动
// ---------------------------------------------------------------

/** 采一段过渡，返回逐采样点的仰角/方位角/方向 */
function sampleSegment(aKey, bKey, steps = 240) {
  const a = TIME_PRESETS[aKey];
  const b = TIME_PRESETS[bKey];
  const out = [];
  const tmp = cloneTime(a);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    lerpTime(a, b, t, tmp);
    out.push({ t, elev: tmp.elevation, azim: tmp.azimuth, dir: sunDirection(tmp.elevation, tmp.azimuth) });
  }
  return out;
}

const SEGMENTS = [
  ['day', 'afternoon'],
  ['afternoon', 'dusk'],
  ['dusk', 'dawn'],
];

for (const [aKey, bKey] of SEGMENTS) {
  const pts = sampleSegment(aKey, bKey);
  const steps = [];
  for (let i = 1; i < pts.length; i++) steps.push(angleBetween(pts[i - 1].dir, pts[i].dir));
  const mean = steps.reduce((s, x) => s + x, 0) / steps.length;
  const max = Math.max(...steps);
  const min = Math.min(...steps);
  const total = steps.reduce((s, x) => s + x, 0);

  /**
   * ## 为什么判据是「无突变」而不是「严格匀速」
   *
   * 产品实现是对 elevation 与 azimuth **各自线性插值**。
   * 这两条弧线不正交，所以合成后的角速度**天然有起伏**
   * （实测 day→afternoon 极差 16.7%，两端慢中段快）。
   *
   * 要真正严格匀速，得对方向向量做 slerp —— 但那样就得放弃
   * elevation/azimuth 这两个可读、可断言的参数（slerp 只给向量，
   * 仰角得反解回来，且插值目标不再是"某个角度的预设"）。
   *
   * 16.7% 的速度起伏在视觉上**完全不可见**（这不是"抽搐"，
   * 抽搐来自两端导数为 0 的 smoothstep 缓动，见 SceneManager.timeEaseLinear）。
   * 真正必须为 0 的是**突变**：相邻步长之间的跳变。
   *
   * 所以判据改成：相邻步长的相对变化 < 12%。
   * 若某天有人把实现改成"三分量线性插值再归一化"，这个值会飙到 100%+。
   */
  let maxStepDelta = 0;
  for (let i = 1; i < steps.length; i++) {
    maxStepDelta = Math.max(maxStepDelta, Math.abs(steps[i] - steps[i - 1]) / mean);
  }
  check(
    `${aKey} → ${bKey} 角速度无突变（相邻步长变化 < 12%）`,
    maxStepDelta < 0.12,
    `最大跳变 ${(maxStepDelta * 100).toFixed(2)}% · 总转 ${total.toFixed(1)}° · 极差 ${(((max - min) / mean) * 100).toFixed(1)}%`,
  );

  /// 仰角必须单调（同一段内不来回摆动）
  const d = Math.sign(pts[pts.length - 1].elev - pts[0].elev);
  const monotone = pts.every((p, i) => i === 0 || (p.elev - pts[i - 1].elev) * d >= -1e-9);
  check(
    `${aKey} → ${bKey} 仰角单调（不来回摆动）`,
    monotone,
    `${pts[0].elev.toFixed(1)}° → ${pts[pts.length - 1].elev.toFixed(1)}°`,
  );
}

// ---------------------------------------------------------------
// 4. 方位角走最短弧
// ---------------------------------------------------------------
{
  /**
   * 构造一对 azimuth = 170° 与 -170° 的预设。
   * 最短弧差值是 +20°，中点应落在 ±180° 附近；
   * 若实现直接线性插值，中点会落在 0°（绕 340° 反向）。
   */
  const a = { ...TIME_PRESETS.day, azimuth: 170 };
  const b = { ...TIME_PRESETS.day, azimuth: -170 };
  const tmp = cloneTime(a);
  lerpTime(a, b, 0.5, tmp);
  const okArc = Math.abs(Math.abs(tmp.azimuth) - 180) < 5;
  check('方位角跨 ±180° 走最短弧（+20° 而非 -340°）', okArc, `中点 azimuth = ${tmp.azimuth.toFixed(1)}°`);

  for (let i = 0; i < TIME_ORDER.length; i++) {
    const aKey = TIME_ORDER[i];
    const bKey = TIME_ORDER[(i + 1) % TIME_ORDER.length];
    const a2 = TIME_PRESETS[aKey];
    const b2 = TIME_PRESETS[bKey];
    if (!a2 || !b2) continue;
    let d = b2.azimuth - a2.azimuth;
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    check(
      `${aKey} → ${bKey} 方位角增量合理（|Δ| < 130°，太阳不会横穿视野）`,
      Math.abs(d) < 130,
      `Δ = ${d.toFixed(0)}°`,
    );
  }
}

// ---------------------------------------------------------------
// 5. lerpTime 的边界与不变量
// ---------------------------------------------------------------
{
  const a = TIME_PRESETS.day;
  const b = TIME_PRESETS.dusk;
  const tmp = cloneTime(a);

  lerpTime(a, b, 0, tmp);
  const at0 = tmp.elevation === a.elevation && Math.abs(tmp.azimuth - a.azimuth) < 1e-9;
  lerpTime(a, b, 1, tmp);
  const at1 = tmp.elevation === b.elevation && Math.abs(tmp.azimuth - b.azimuth) < 1e-9;
  check('lerpTime t=0 精确返回起点、t=1 精确返回终点', at0 && at1);

  /// 越界 t 必须钳制，不能外推（外推会让太阳跑到地平线下）
  lerpTime(a, b, -5, tmp);
  const clampLo = tmp.elevation === a.elevation;
  lerpTime(a, b, 5, tmp);
  const clampHi = tmp.elevation === b.elevation;
  check('lerpTime 对越界 t 做钳制（不外推）', clampLo && clampHi);
}

// ---------------------------------------------------------------
// 6. 冷暖差异：时间档之间真的不一样
// ---------------------------------------------------------------
{
  const warm = (p) => p.sunColor[0] / p.sunColor[2];
  const day = TIME_PRESETS.day;
  const dusk = TIME_PRESETS.dusk;
  check(
    '黄昏的红蓝比 > 正午 × 1.1（时间档真的有冷暖差异）',
    warm(dusk) > warm(day) * 1.1,
    `正午 ${warm(day).toFixed(2)} → 黄昏 ${warm(dusk).toFixed(2)}`,
  );

  /// 黎明与黄昏要能区分（否则"时间"只是两个同义词）
  const dawn = TIME_PRESETS.dawn;
  check(
    '黎明与黄昏的方位角不同侧（光从不同方向来，影子方向不同）',
    Math.sign(dawn.azimuth) !== Math.sign(dusk.azimuth),
    `黎明 ${dawn.azimuth}° vs 黄昏 ${dusk.azimuth}°`,
  );
}

// ---------------------------------------------------------------
// 7. 整圈连续推进（轮换 + 过渡合起来）
// ---------------------------------------------------------------

/**
 * 用产品代码跑一整圈，逐帧采样太阳方向。
 *
 * 这里验的是**轮换 + 过渡合起来**的连续性 ——
 * 单看 lerpTime 只能证明"一段内平滑"，但如果切换那一刻两段不接续
 * （比如切档时忘了把 current 同步给 from），太阳会在档位交界处**跳一下**。
 * 这个跳变只有跑整圈才能抓到。
 *
 * 计时骨架与 `StageCycler` + `SceneManager.tickEnvironment` 等价：
 * 每帧推进 t、t 到位就切下一档并把 current 作为新起点、线性缓动。
 * **太阳算法仍调产品代码 `lerpTime / sunDirection`**，不重写。
 */
function runFullCycle({ dt = 1 / 60, dwellScale = 0.02 } = {}) {
  const cycle = TIME_CYCLE.map((s) => ({ key: s.key, dwell: s.dwell * dwellScale }));
  const TR = cycle[0].dwell; // 与产品一致：过渡时长 = 停留时长

  let idx = 0;
  let elapsed = 0;
  let t = 1;
  let from = cloneTime(TIME_PRESETS[cycle[0].key]);
  let target = cloneTime(from);
  const current = cloneTime(from);

  const dirs = [];
  const elevs = [];
  const stepsN = Math.ceil((cycle.reduce((s, x) => s + x.dwell, 0) * 1.5) / dt);

  for (let i = 0; i < stepsN; i++) {
    if (t < 1) {
      t = Math.min(1, t + dt / TR);
      /// 自动轮换用线性缓动（产品行为，见 SceneManager.timeEaseLinear）
      lerpTime(from, target, t, current);
    }
    elapsed += dt;
    if (elapsed >= cycle[idx].dwell) {
      elapsed -= cycle[idx].dwell;
      idx = (idx + 1) % cycle.length;
      from = cloneTime(current);
      target = cloneTime(TIME_PRESETS[cycle[idx].key] ?? target);
      t = 0;
    }
    dirs.push(sunDirection(current.elevation, current.azimuth));
    elevs.push(current.elevation);
  }
  return { dirs, elevs };
}

{
  const { dirs, elevs } = runFullCycle();

  const jumps = [];
  for (let i = 1; i < dirs.length; i++) jumps.push(angleBetween(dirs[i - 1], dirs[i]));
  const mean = jumps.reduce((s, x) => s + x, 0) / jumps.length;
  const max = Math.max(...jumps);
  const ratio = mean > 1e-9 ? max / mean : 0;

  /**
   * 单帧角位移不得超过平均值的 6 倍。
   *
   * 平滑滑行时每帧约 0.1°；一旦有档位接缝跳变，该帧会出现整档的角差。
   * 用**相对**阈值而不是绝对值：平均角速度随压缩倍率变化。
   */
  check(
    '整圈太阳逐帧连续（无档位接缝跳变）',
    ratio < 6,
    `最大/平均帧位移 = ${ratio.toFixed(2)}×（平均 ${mean.toFixed(4)}°，最大 ${max.toFixed(4)}°）`,
  );

  const totalTurn = jumps.reduce((s, x) => s + x, 0);
  check('整圈太阳实际转过 > 100°', totalTurn > 100, `累计 ${totalTurn.toFixed(1)}°`);

  const elMin = Math.min(...elevs);
  const elMax = Math.max(...elevs);
  check(
    '整圈里太阳确实下沉到低仰角、再升回高处（"落日"真的发生）',
    elMin < 20 && elMax > 45,
    `仰角 ${elMin.toFixed(1)}° ~ ${elMax.toFixed(1)}°`,
  );

  /// 仰角也不许突变（跨档位时同样的接缝风险）
  let maxElevJump = 0;
  for (let i = 1; i < elevs.length; i++) {
    maxElevJump = Math.max(maxElevJump, Math.abs(elevs[i] - elevs[i - 1]));
  }
  const elevRange = elMax - elMin;
  check(
    '单帧仰角变化 < 全Range 的 2%（没有瞬间跳档）',
    maxElevJump < elevRange * 0.02,
    `最大单帧 ${maxElevJump.toFixed(3)}° / 全范围 ${elevRange.toFixed(1)}°`,
  );
}

// ---------------------------------------------------------------
// 8. 起播姿态：开局不该是傍晚
// ---------------------------------------------------------------
{
  const d = TIME_PRESETS[DEFAULT_TIME];
  const v = sunDirection(d.elevation, d.azimuth);
  const elev = elevOf(v);
  check('默认时间太阳仰角 > 45°（开局是白天，不是傍晚）', elev > 45, `${elev.toFixed(1)}°`);
  /// 方位角要在玩家背后偏一点，避免正后方的死板对称
  check('默认时间太阳在背后（|azimuth| < 90°）', Math.abs(d.azimuth) < 90, `${d.azimuth}°`);
}

console.log(`\n${fails === 0 ? '全部通过。' : `${fails} 项失败。`}\n`);
process.exit(fails === 0 ? 0 : 1);