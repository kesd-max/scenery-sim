/**
 * 窗户几何校验（开发工具）：node tools/run.mjs windows
 *
 * 用户反馈链："没有窗口啊" → "弄窗口" → "窗户做空，不要挡住"
 * →（本轮）"添加透明窗户"。
 *
 * 注意：现在的玻璃是 SceneManager 里的一张**纯视觉透明网格**
 * （见 buildWindowGlass），不在 LEVEL_BOXES、没有碰撞。所以本探针
 * 验的是"洞在**结构上**是不是空的"：
 *
 * 1. 洞心 + 洞内采样点处**没有实体盒**（墙真被挖穿，不是贴皮）；
 * 2. 从洞外 2.5m 打一条到洞心的直线，**不被任何实体盒挡住**
 *    （侧廊、钟楼、屋面这些贴墙体量会把窗糊死 —— 实测抓到过 4 处）；
 * 3. 窗洞数量与分布合理（每栋楼的每个外立面都该看得到窗）。
 *
 * 玻璃"挡不挡视线"由肉眼验收图判断（tools/e2e-shots.mjs 的
 * facade / windowEye 机位），不在这里用几何断言 —— 一层面片
 * 本来就不该被物理层看见。
 */
import { LEVEL_BOXES, WINDOWS, type BoxDef } from '../src/game/infrastructure/data/levelLayout';

let fail = 0;
const ok = (m: string) => console.log(`  ok    ${m}`);
const bad = (m: string) => { fail++; console.log(`  FAIL  ${m}`); };

const solid = LEVEL_BOXES.filter((b) => !b.climb && !b.visual);

console.log(`窗洞 ${WINDOWS.length}，实体盒 ${solid.length}`);
if (WINDOWS.length < 28) bad(`窗洞太少（${WINDOWS.length} < 28）—— 窗没生成`);
else ok(`窗洞 ${WINDOWS.length} 个（每面 ≥2.8m 的实墙一个，共墙面除外）`);

/** 点在盒内（shrink 为内向容差，避免边界误判）。 */
function inside(b: BoxDef, x: number, y: number, z: number, shrink = 0.005): boolean {
  return (
    Math.abs(x - b.x) < b.hx - shrink &&
    Math.abs(y - b.y) < b.hy - shrink &&
    Math.abs(z - b.z) < b.hz - shrink
  );
}

/**
 * 线段 vs AABB（slab 法）。用于"从外面能不能看进窗"。
 * 命中判据用 t ∈ [0,1]，端点处的墙面本身不计（洞心在墙中面上，
 * 但洞内是空的，两侧墙体分别在洞的上下左右，不会跨过洞心）。
 */
function segHitsBox(
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  b: BoxDef,
): boolean {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  let tmin = 0, tmax = 1;
  const axes: Array<[number, number, number, number]> = [
    [x0, dx, b.x - b.hx, b.x + b.hx],
    [y0, dy, b.y - b.hy, b.y + b.hy],
    [z0, dz, b.z - b.hz, b.z + b.hz],
  ];
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (o <= lo || o >= hi) return false;
      continue;
    }
    let t0 = (lo - o) / d;
    let t1 = (hi - o) / d;
    if (t0 > t1) { const t = t0; t0 = t1; t1 = t; }
    if (t0 > tmin) tmin = t0;
    if (t1 < tmax) tmax = t1;
    if (tmin >= tmax) return false;
  }
  return tmax > tmin + 1e-6;
}

let openHoles = 0;
let occluded = 0;
for (const w of WINDOWS) {
  /// 洞内采样：中心 + 宽/高 0.75 范围内的 4 个角点，以及在墙厚方向
  /// 两端各偏 0.3m（洞口侧壁区域内必须是空的，否则"洞"只是一块薄皮）
  const pts: Array<[number, number, number]> = [];
  for (const sx of [-0.75, 0, 0.75]) {
    for (const sy of [-0.75, 0, 0.75]) {
      for (const sn of [-0.3, 0, 0.3]) {
        pts.push([
          w.x + (w.nx !== 0 ? w.nx * sn : sx * w.w / 2),
          w.y + sy * w.h / 2,
          w.z + (w.nz !== 0 ? w.nz * sn : sx * w.w / 2),
        ]);
      }
    }
  }
  let blockedPt: string | null = null;
  for (const [px, py, pz] of pts) {
    for (const b of solid) {
      if (inside(b, px, py, pz)) {
        blockedPt = `@(${px.toFixed(2)},${py.toFixed(2)},${pz.toFixed(2)}) 落在 ${b.variant} 盒内`;
        break;
      }
    }
    if (blockedPt) break;
  }
  if (blockedPt) {
    bad(`窗 @(${w.x.toFixed(1)},${w.y.toFixed(1)},${w.z.toFixed(1)}) ${w.side}：洞不是空的 —— ${blockedPt}`);
  } else openHoles++;

  /// 外部视线：从洞外 2.5m 平视打进来
  const ex = w.x + w.nx * 2.5;
  const ez = w.z + w.nz * 2.5;
  let blocker: BoxDef | null = null;
  for (const b of solid) {
    if (segHitsBox(ex, w.y, ez, w.x, w.y, w.z, b)) { blocker = b; break; }
  }
  if (blocker) {
    occluded++;
    if (occluded <= 6) {
      bad(`窗 @(${w.x.toFixed(1)},${w.y.toFixed(1)},${w.z.toFixed(1)}) ${w.side} 被 ${blocker.variant} 盒 @(${blocker.x.toFixed(1)},${blocker.y.toFixed(1)},${blocker.z.toFixed(1)}) 挡住`);
    }
  }
}

if (openHoles === WINDOWS.length) ok(`全部 ${openHoles}/${WINDOWS.length} 个窗洞内部无实体（真挖穿）`);
if (occluded === 0) ok('全部窗洞外部视线通畅（没有被侧廊/钟楼/屋面糊死）');

/// 分布：至少覆盖 8 个 10m 网格块（楼房 + 教堂全域），避免全挤在一栋楼
const blocks = new Set(WINDOWS.map((w) => `${Math.round(w.x / 10)},${Math.round(w.z / 10)}`));
if (blocks.size < 8) bad(`窗洞只覆盖 ${blocks.size} 个 10m 网格块（< 8）—— 分布过窄`);
else ok(`窗洞覆盖 ${blocks.size} 个 10m 网格块`);

console.log(fail === 0 ? '\nWINDOWS: PASS' : `\nWINDOWS: FAIL (${fail})`);
process.exit(fail === 0 ? 0 : 1);
