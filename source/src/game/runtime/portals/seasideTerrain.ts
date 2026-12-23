import * as THREE from 'three';

/**
 * 海边小径的地形数学（场景与植被共用一份，避免两边各写一份高度函数而错位）。
 *
 * 坐标：道路沿 -Z 下坡，z=+24 附近是坡顶，z=-58 降到海平面。
 * 左手边是 -X（海），右手边是 +X（石墙、台地、房子）。
 */

/** 路面半宽（米） */
export const SEASIDE_ROAD_HALF = 3.5;
/** 海平面高度 */
export const SEA_Y = -2.9;
/** 左侧斜坡外缘距路中心的距离（到海为止）与高度 */
const SLOPE_OUT = 46;
/** 右侧台地外缘距路中心的距离 */
const TERRACE_OUT = 70;
/** 坡顶入口（从原场景传送过来时的落点） */
export const SEASIDE_ENTRY_Z = 16;

/**
 * 院门（石墙 + 铁栏的开口）的 z 坐标，各自对齐一栋房子的入户门：
 * - 4.5   → 第一栋（两层带阳台的别墅，门在 z≈5.1）
 * - -16.5 → 第二栋（带遮阳篷，门在 z≈-16.4）
 * - -37.5 → 第三栋（带花架，门在 z≈-37.6）
 *
 * 数值故意取在 3m 墙段的段中点（24 - 3k - 1.5）上：墙身、压顶、
 * 铁栏都是按同一网格分段的，取段中点 = 整段让位，不会出现半截墙/半截栏杆。
 */
export const SEASIDE_GATEWAY_Z: readonly number[] = [4.5, -16.5, -37.5];
/** 院门开口的半个宽度（= 一整段 3m 墙段的一半） */
export const SEASIDE_GATEWAY_HALF = 1.5;

/** 道路中心线（随 z 缓慢摆动的 S 弯，避免一条笔直的透视走廊）。 */
export function seasideCenterX(z: number): number {
  return 2.2 * Math.sin((z - 20) * 0.035);
}

/** 路面高度：z=+24 坡顶约 7m，z=-58 降到 0。 */
export function seasideRoadY(z: number): number {
  const t = THREE.MathUtils.clamp((z + 58) / 82, 0, 1);
  return 7.2 * Math.pow(t, 1.18);
}


/** 左侧斜坡高度：路缘外侧 x 处的地面（从路缘一路降到海面）。 */
export function seasideLeftSlopeY(x: number, z: number): number {
  const c = seasideCenterX(z);
  const inner = c - SEASIDE_ROAD_HALF - 0.1;
  const d = inner - x;
  const t = THREE.MathUtils.clamp(d / (SLOPE_OUT - (SEASIDE_ROAD_HALF + 0.1)), 0, 1);
  const y0 = seasideRoadY(z) - 0.12;
  return y0 + (SEA_Y - 0.05 - y0) * t;
}

/** 右侧台地高度：石墙顶上的那一层土（房子、花树、草都坐在上面）。 */
export function seasideTerraceY(x: number, z: number): number {
  const c = seasideCenterX(z);
  const inner = c + SEASIDE_ROAD_HALF + 0.3;
  const t = THREE.MathUtils.clamp((x - inner) / (TERRACE_OUT - (SEASIDE_ROAD_HALF + 0.3)), 0, 1);
  return seasideRoadY(z) + 1.15 + 0.6 * t;
}