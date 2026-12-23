import * as THREE from 'three';
import { SEASIDE_ROAD_HALF, SEA_Y, seasideCenterX, seasideRoadY } from './seasideTerrain';

/**
 * 海边小径的「回路」几何：一条首尾相连的环形路线。
 *
 * 路线（从坡顶主路入口出发，沿行进方向）：
 *   1. 主路下坡：z = +20 → −52（沿用原来的 seasideCenterX / seasideRoadY 下坡路）
 *   2. 坡底发卡弯：以 BOTTOM_CENTER 为圆心、半径 13m 的半圆，向右（+X）绕过海角，
 *      从主路高度抬升到上层小径高度（inner 侧是坡底小花园，外弧中点伸出海面观景台）
 *   3. 上层花园小径：x = 路中心 + 26，z = −52 → +20，沿房子后面的台地往坡顶走
 *      （右手边隔着矮墙俯瞰屋顶和大海，左手边是山坡花园）
 *   4. 坡顶发卡弯：以 TOP_CENTER 为圆心、半径 13m 的半圆，向左（−X）绕回主路 z=+20，
 *      下降回主路高度，闭环。
 *
 * 场景（seasideScene / seasideVegetation）与行走约束（SeasideScene.update）共用这一份数学，
 * 避免台地、路面、碰撞各写一套而对不上。
 *
 * 极角 a 的约定：a∈[0, π]。
 * - 坡顶弯：a=0 在 +X 侧（上层小径端），a=π 在 −X 侧（主路端），z = cz + R·sin a（向北鼓）
 * - 坡底弯：a=0 在 +X 侧（上层小径端），a=π 在 −X 侧（主路端），z = cz − R·sin a（向南鼓）
 */

export const LOOP_MAIN_TOP_Z = 20;
export const LOOP_MAIN_BOTTOM_Z = -52;
export const HAIRPIN_R = 13;
/** 回路的行车道半宽（上层小径与发卡弯；主路仍是 SEASIDE_ROAD_HALF） */
export const LOOP_LANE_HALF = 2.3;
/** 上层小径中心相对主路中心的横向偏移 */
export const UPPER_LANE_OFF = 26;
/** 上层小径地面相对主路路面的高差（= 台地在 off=26 处的抬高量） */
export const UPPER_LANE_Y_OFF = 1.35;

/** 玩家可走的走廊半宽 */
export const CORRIDOR_MAIN = 2.55;
export const CORRIDOR_UPPER = 1.85;
export const CORRIDOR_ARC = 2.0;

/** 坡底发卡弯圆心（z = −52 线上，主路中心右移 R） */
export const BOTTOM_CENTER = {
  x: seasideCenterX(LOOP_MAIN_BOTTOM_Z) + HAIRPIN_R,
  z: LOOP_MAIN_BOTTOM_Z,
};
/** 坡顶发卡弯圆心 */
export const TOP_CENTER = {
  x: seasideCenterX(LOOP_MAIN_TOP_Z) + HAIRPIN_R,
  z: LOOP_MAIN_TOP_Z,
};

/** 坡底弯弧线高度：a=0 → 上层小径端，a=π → 主路端 */
export function bottomArcY(a: number): number {
  const u = THREE.MathUtils.clamp(a / Math.PI, 0, 1);
  const s = u * u * (3 - 2 * u);
  return THREE.MathUtils.lerp(upperLaneY(LOOP_MAIN_BOTTOM_Z), seasideRoadY(LOOP_MAIN_BOTTOM_Z), s);
}

/** 坡顶弯弧线高度：a=0 → 上层小径端，a=π → 主路端 */
export function topArcY(a: number): number {
  const u = THREE.MathUtils.clamp(a / Math.PI, 0, 1);
  const s = u * u * (3 - 2 * u);
  return THREE.MathUtils.lerp(upperLaneY(LOOP_MAIN_TOP_Z), seasideRoadY(LOOP_MAIN_TOP_Z), s);
}

export function upperLaneX(z: number): number {
  return seasideCenterX(z) + UPPER_LANE_OFF;
}

export function upperLaneY(z: number): number {
  return seasideRoadY(z) + UPPER_LANE_Y_OFF;
}

/**
 * 发卡弯的路面半宽：在接主路的那一端从主路半宽 3.5m 平滑收窄到上层小径的 2.3m，
 * 这样主路与弯道是同一张连续路面，不会在接缝处出现宽窄错位的土缝。
 * bottom: a=π 是主路端，a=0 是上层小径端；top: a=0 是上层小径端，a=π 是主路端。
 */
export function arcHalfWidth(which: 'top' | 'bottom', a: number): number {
  const sm = (e0: number, e1: number, x: number): number => {
    const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  if (which === 'bottom') {
    const u = (Math.PI - a) / Math.PI;
    return THREE.MathUtils.lerp(SEASIDE_ROAD_HALF, LOOP_LANE_HALF, sm(0, 0.22, u));
  }
  const u = a / Math.PI;
  return THREE.MathUtils.lerp(LOOP_LANE_HALF, SEASIDE_ROAD_HALF, sm(0.78, 1, u));
}

/** 发卡弯弧上的点（世界坐标）。center 为圆心，side=+1 坡顶弯（向北），-1 坡底弯（向南）。 */
export function hairpinPoint(
  which: 'top' | 'bottom',
  a: number,
  radius: number,
): { x: number; y: number; z: number } {
  const c = which === 'top' ? TOP_CENTER : BOTTOM_CENTER;
  const side = which === 'top' ? 1 : -1;
  return {
    x: c.x + Math.cos(a) * radius,
    y: (which === 'top' ? topArcY : bottomArcY)(a),
    z: c.z + side * Math.sin(a) * radius,
  };
}

/** 坡底海角观景台：位于坡底发卡弯最南端外侧，回程时空门立在这里 */
const APEX_Y = bottomArcY(Math.PI / 2);
export const LOOKOUT = {
  x: BOTTOM_CENTER.x,
  z: BOTTOM_CENTER.z - HAIRPIN_R - 4.9,
  y: APEX_Y - 0.005,
  /** 台面视觉半径 */
  radius: 4.6,
  /** 可站立半径（比台面小一圈，留出栏墙） */
  walkRadius: 3.9,
  /** 面向主路方向（+Z）的开口半角 */
  openingHalf: 0.46,
};

export function seasideGatePosition(): { x: number; y: number; z: number } {
  return { x: LOOKOUT.x, y: LOOKOUT.y, z: LOOKOUT.z };
}

// =====================================================================
// 山顶 / 海角 两个半圆土丘的高度场
// =====================================================================

/** 半圆土丘外半径（覆盖整个横断面，与 z = zEdge 处被裁断的原地形对齐） */
export const KNOLL_R = 60;

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** 断面高度：与左侧斜坡 / 路面 / 右侧台地在 zEdge 处的公式完全一致。 */
export function sectionYAt(x: number, zEdge: number): number {
  const c = seasideCenterX(zEdge);
  const ry = seasideRoadY(zEdge);
  const innerL = c - SEASIDE_ROAD_HALF - 0.1;
  if (x < innerL) {
    const t = THREE.MathUtils.clamp((innerL - x) / (46 - (SEASIDE_ROAD_HALF + 0.1)), 0, 1);
    const y0 = ry - 0.12;
    return y0 + (SEA_Y - 0.05 - y0) * t;
  }
  // 台地抬升点放到石墙背面（墙前脸在路中心 +3.44、墙背在 +4.28），避免 1m 网格在墙前形成斜坡挡住墙脚
  const innerR = c + SEASIDE_ROAD_HALF + 0.78;
  if (x <= innerR) return ry;
  const t = THREE.MathUtils.clamp((x - innerR) / (70 - innerR), 0, 1);
  return ry + 1.15 + 0.6 * t;
}

function knollY(
  which: 'top' | 'bottom',
  r: number,
  a: number,
  x: number,
  outerTarget: (x: number, a: number, r: number) => number,
): number {
  const laneAt = which === 'top' ? topArcY : bottomArcY;
  const laneH = laneAt(a);
  const laneW = arcHalfWidth(which, a);
  // 弯心花园到内侧路缘外沿为止（藏在路缘石下面，不留裸露的缝隙带）
  const rInnerEdge = HAIRPIN_R - laneW - 0.1;
  const rOut = HAIRPIN_R + laneW;

  let h: number;
  if (r <= rInnerEdge) {
    // 弯心花园：小土丘，比路面略高；越靠圆心越脱离极角依赖（保证圆心唯一高度）
    const mound = 1 - smoothstep(rInnerEdge - 6.5, rInnerEdge, r);
    const baseL = THREE.MathUtils.lerp(laneAt(Math.PI / 2), laneH, smoothstep(1.5, rInnerEdge, r));
    h = baseL + 0.05 + 0.5 * mound;
  } else if (r <= rOut + 0.45) {
    // 路基带（路面 ribbon 盖在上面）
    h = laneH - 0.03;
  } else {
    // 外肩：往外过渡到与场地其他部分衔接的目标高度
    const k = smoothstep(rOut + 0.45, rOut + 7.5, r);
    h = THREE.MathUtils.lerp(laneH - 0.03, outerTarget(x, a, r), k);
  }

  // 在 a=0 / a=π 两条接缝线上，强制与原地形断面一致，保证无缝
  const edgeW = 1 - smoothstep(0, 0.16, Math.min(a, Math.PI - a));
  if (edgeW > 0) {
    const zEdge = which === 'top' ? LOOP_MAIN_TOP_Z : LOOP_MAIN_BOTTOM_Z;
    h = THREE.MathUtils.lerp(h, sectionYAt(x, zEdge), edgeW);
  }
  return h;
}

/** 坡顶半圆土丘（z ≥ +20）：花园缓坡，外肩落 2.2m */
export function topKnollY(x: number, z: number): number | null {
  const dx = x - TOP_CENTER.x;
  const dz = z - TOP_CENTER.z;
  if (dz < -0.001) return null;
  const r = Math.hypot(dx, dz);
  if (r > KNOLL_R) return null;
  const a = Math.atan2(Math.max(dz, 0), dx);
  return knollY('top', r, a, x, (xx) => sectionYAt(xx, LOOP_MAIN_TOP_Z));
}

/** 坡底半圆海角（z ≤ −52）：外肩落到海面以下，形成伸进海里的草坡岬角 */
export function bottomKnollY(x: number, z: number): number | null {
  const dx = x - BOTTOM_CENTER.x;
  const dz = BOTTOM_CENTER.z - z;
  if (dz < -0.001) return null;
  const r = Math.hypot(dx, dz);
  if (r > KNOLL_R) return null;
  const a = Math.atan2(Math.max(dz, 0), dx);
  // 靠 +X 台地那一侧保持台地高度（上层小径和房子后面要落地），
  // 朝正南（海）的方向才一路滑落到海面以下；观景台周围留出一块与台面齐平的岬角平台，
  // 免得圆形台面悬在陡坡上、四周露出一圈「漏空」的缝。
  return knollY('bottom', r, a, x, (xx, aa, rr) => {
    const wetBase = smoothstep(0.26, 0.72, Math.sin(aa));
    const seaT = THREE.MathUtils.lerp(sectionYAt(xx, LOOP_MAIN_BOTTOM_Z), SEA_Y - 0.7, wetBase);
    const shelf = (1 - smoothstep(0.55, 0.82, Math.abs(aa - Math.PI / 2))) * (1 - smoothstep(21, 26, rr));
    return THREE.MathUtils.lerp(seaT, bottomArcY(aa) - 0.1, shelf);
  });
}

/** 两个土丘任一处的地面高度；都不在土丘范围内返回 null */
export function seasideKnollY(x: number, z: number): number | null {
  const t = topKnollY(x, z);
  if (t !== null) return t;
  return bottomKnollY(x, z);
}

/** 极坐标取土丘高度（给径向网格用） */
export function knollPolarY(which: 'top' | 'bottom', r: number, a: number): number {
  const center = which === 'top' ? TOP_CENTER : BOTTOM_CENTER;
  const x = center.x + r * Math.cos(a);
  return which === 'top'
    ? knollY('top', r, a, x, (xx) => sectionYAt(xx, LOOP_MAIN_TOP_Z))
    : knollY('bottom', r, a, x, (xx, aa, rr) => {
        const wetBase = smoothstep(0.26, 0.72, Math.sin(aa));
        const seaT = THREE.MathUtils.lerp(sectionYAt(xx, LOOP_MAIN_BOTTOM_Z), SEA_Y - 0.7, wetBase);
        const shelf = (1 - smoothstep(0.55, 0.82, Math.abs(aa - Math.PI / 2))) * (1 - smoothstep(21, 26, rr));
        return THREE.MathUtils.lerp(seaT, bottomArcY(aa) - 0.1, shelf);
      });
}

// =====================================================================
// 闭环中心线采样 + 投影约束
// =====================================================================

interface LoopSample {
  x: number;
  y: number;
  z: number;
  halfW: number;
  /** 行进方向的右侧法线（单位向量） */
  rx: number;
  rz: number;
  /** 从起点累计的弧长（米） */
  s: number;
}

/** 玩家走廊的「额外可达区」：坡底观景台圆盘 */
function platformContains(x: number, z: number): boolean {
  return Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) <= LOOKOUT.walkRadius + 0.001;
}

function buildLoopSamples(): LoopSample[] {
  const raw: Array<{ x: number; y: number; z: number; halfW: number }> = [];

  // 1) 主路下坡：z=+20 → −52
  for (let z = LOOP_MAIN_TOP_Z; z > LOOP_MAIN_BOTTOM_Z + 1e-6; z -= 1) {
    raw.push({ x: seasideCenterX(z), y: seasideRoadY(z), z, halfW: CORRIDOR_MAIN });
  }
  raw.push({
    x: seasideCenterX(LOOP_MAIN_BOTTOM_Z),
    y: seasideRoadY(LOOP_MAIN_BOTTOM_Z),
    z: LOOP_MAIN_BOTTOM_Z,
    halfW: CORRIDOR_MAIN,
  });

  // 2) 坡底发卡弯：a 从 π 递减到 0（主路端 → 海角 → 上层小径端）
  const arcSteps = 44;
  for (let k = 1; k <= arcSteps; k++) {
    const a = Math.PI * (1 - k / arcSteps);
    const p = hairpinPoint('bottom', a, HAIRPIN_R);
    raw.push({ x: p.x, y: p.y, z: p.z, halfW: CORRIDOR_ARC });
  }

  // 3) 上层花园小径：z = −52 → +20（跳过起点与底弯终点重复）
  for (let z = LOOP_MAIN_BOTTOM_Z + 1; z <= LOOP_MAIN_TOP_Z - 1e-6; z += 1) {
    raw.push({ x: upperLaneX(z), y: upperLaneY(z), z, halfW: CORRIDOR_UPPER });
  }

  // 4) 坡顶发卡弯：a 从 0 到 π（上层小径端 → 山顶花园 → 主路端 = 闭合回起点）
  for (let k = 1; k < arcSteps; k++) {
    const a = (Math.PI * k) / arcSteps;
    const p = hairpinPoint('top', a, HAIRPIN_R);
    raw.push({ x: p.x, y: p.y, z: p.z, halfW: CORRIDOR_ARC });
  }

  const n = raw.length;
  const out: LoopSample[] = [];
  let s = 0;
  for (let i = 0; i < n; i++) {
    const cur = raw[i];
    const prev = raw[(i - 1 + n) % n];
    const next = raw[(i + 1) % n];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    // 行进方向右侧法线：行进 (0,-1)（主路下坡）时 → (+1, 0)
    const rx = -tz / tl;
    const rz = tx / tl;
    if (i > 0) {
      const p = raw[i - 1];
      s += Math.hypot(cur.x - p.x, cur.z - p.z);
    }
    out.push({ ...cur, rx, rz, s });
  }
  return out;
}

const LOOP: LoopSample[] = buildLoopSamples();
const LOOP_LEN = (() => {
  const last = LOOP[LOOP.length - 1];
  const first = LOOP[0];
  return last.s + Math.hypot(first.x - last.x, first.z - last.z);
})();

export const SEASIDE_LOOP_LENGTH = LOOP_LEN;

interface LoopProjection {
  /** 中心线上的最近点 */
  px: number;
  py: number;
  pz: number;
  /** 从中心线指向查询点的单位法线（与行进右侧法线同向为正） */
  nx: number;
  nz: number;
  /** 带符号的横向偏移（右正左负） */
  off: number;
  halfW: number;
  s: number;
}

function projectToLoop(x: number, z: number): LoopProjection {
  const n = LOOP.length;
  let bestDist = Infinity;
  let best: LoopProjection | null = null;
  for (let i = 0; i < n; i++) {
    const a = LOOP[i];
    const b = LOOP[(i + 1) % n];
    const ax = a.x;
    const az = a.z;
    const bx = b.x;
    const bz = b.z;
    const ex = bx - ax;
    const ez = bz - az;
    const el2 = ex * ex + ez * ez;
    let t = el2 > 1e-9 ? ((x - ax) * ex + (z - az) * ez) / el2 : 0;
    t = THREE.MathUtils.clamp(t, 0, 1);
    const qx = ax + ex * t;
    const qz = az + ez * t;
    const ddx = x - qx;
    const ddz = z - qz;
    const d2 = ddx * ddx + ddz * ddz;
    if (d2 < bestDist) {
      bestDist = d2;
      const rx = a.rx + (b.rx - a.rx) * t;
      const rz = a.rz + (b.rz - a.rz) * t;
      const rl = Math.hypot(rx, rz) || 1;
      const nrx = rx / rl;
      const nrz = rz / rl;
      const off = ddx * nrx + ddz * nrz;
      const segLen = Math.hypot(ex, ez);
      best = {
        px: qx,
        py: a.y + (b.y - a.y) * t,
        pz: qz,
        nx: nrx,
        nz: nrz,
        off,
        halfW: a.halfW + (b.halfW - a.halfW) * t,
        s: a.s + segLen * t,
      };
    }
  }
  return best!;
}

/**
 * 行走约束：把候选位置约束到「回路线廊 ∪ 观景台圆盘」内，并返回地面高度。
 * 靠近观景台时允许离开主线路面走到圆形平台上。
 */
export function constrainSeasideLoop(x: number, z: number): { x: number; z: number; y: number } {
  const lp = projectToLoop(x, z);
  const inCorridor = Math.abs(lp.off) <= lp.halfW + 1e-4;
  if (inCorridor) {
    return { x, z, y: lp.py };
  }
  if (platformContains(x, z)) {
    return { x, z, y: LOOKOUT.y };
  }
  // 都不在：夹回主线路面
  const clampedOff = THREE.MathUtils.clamp(lp.off, -lp.halfW, lp.halfW);
  return {
    x: lp.px + lp.nx * clampedOff,
    z: lp.pz + lp.nz * clampedOff,
    y: lp.py,
  };
}

/** 巡检/调试：取回线上弧长 s 处的点（off 为横向偏移，右正左负），并给出行进方向 yaw。 */
export function loopPointAt(
  s: number,
  off = 0,
): { x: number; y: number; z: number; groundY: number; yaw: number } {
  const total = LOOP_LEN;
  let ss = ((s % total) + total) % total;
  const n = LOOP.length;
  let idx = 0;
  for (let i = 0; i < n; i++) {
    const a = LOOP[i];
    const b = LOOP[(i + 1) % n];
    const aS = a.s;
    const bS = i === n - 1 ? total : b.s;
    if (ss >= aS && ss <= bS) {
      idx = i;
      break;
    }
  }
  const a = LOOP[idx];
  const b = LOOP[(idx + 1) % n];
  const aS = a.s;
  const bS = idx === n - 1 ? total : b.s;
  const t = bS > aS ? (ss - aS) / (bS - aS) : 0;
  const px = a.x + (b.x - a.x) * t;
  const pz = a.z + (b.z - a.z) * t;
  const py = a.y + (b.y - a.y) * t;
  const rx = a.rx + (b.rx - a.rx) * t;
  const rz = a.rz + (b.rz - a.rz) * t;
  const rl = Math.hypot(rx, rz) || 1;
  const nrx = rx / rl;
  const nrz = rz / rl;
  // 行进方向 = 右侧法线逆时针转 90°：right=(1,0)（主路下坡）→ forward=(0,-1)
  const fx = nrz;
  const fz = -nrx;
  const yaw = Math.atan2(-fx, -fz);
  const x = px + nrx * off;
  const z = pz + nrz * off;
  const groundY = Math.abs(Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z)) <= LOOKOUT.walkRadius ? LOOKOUT.y : py;
  return { x, y: py, z, groundY, yaw };
}
