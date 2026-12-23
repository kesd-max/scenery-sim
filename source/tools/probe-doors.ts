/**
 * 门扇姿态校验（纯逻辑）。
 *
 * 原则同 probe-windows：直接 import 产品代码（DOORS / doorPanelPose /
 * LEVEL_BOXES），不为测试重写一份开门几何。
 *
 * 断言三件事：
 * 1. **数量与去重** —— 28 樘门（教堂中殿西门与钟楼东门共墙同位，
 *    已由 levelLayout 去重；若回归会在这里多出一樘重叠门）。
 * 2. **不穿模** —— 关门 / 半开(50°) / 全开(100°) 三个姿态下，
 *    门板采样点不得落在任何实体盒（墙/楼板/屋面）内部。
 * 3. **可交互性** —— 全部门都在地面层、洞心在场地内、开合姿态不同。
 */
import {
  DOORS,
  DOOR_OPEN_ANGLE,
  doorLeafPose,
  doorPanelPose,
  doorWallCenter,
  LEVEL_BOXES,
  ARENA_SIZE,
  terrainHeight,
} from '../src/game/infrastructure/data/levelLayout.ts';

let fail = 0;
const check = (name: string, bad: number, detail = '') => {
  const ok = bad === 0;
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? '：' + detail : ''}`);
};

console.log('=== 门扇布局校验 ===');

/** 与 PhysicsWorld 一致：climb（梯子）与 visual 盒体没有碰撞。 */
const solids = LEVEL_BOXES.filter((b) => !b.climb && !b.visual);

const insideSolid = (x: number, y: number, z: number): boolean =>
  solids.some(
    (b) =>
      Math.abs(x - b.x) < b.hx - 0.02 &&
      Math.abs(y - b.y) < b.hy - 0.02 &&
      Math.abs(z - b.z) < b.hz - 0.02,
  );

console.log(`门总数 ${DOORS.length}（已去重），实体盒 ${solids.length}`);
check('门数 ≥ 20（每栋建筑都有门）', DOORS.length >= 20 ? 0 : 1, `实际 ${DOORS.length}`);

/// 1. 去重：按**墙中面**上的洞心比较（门板实体在内墙面，合页比不准）
let dup = 0;
for (let i = 0; i < DOORS.length; i++) {
  const a = doorWallCenter(DOORS[i]);
  for (let j = i + 1; j < DOORS.length; j++) {
    const b = doorWallCenter(DOORS[j]);
    const sameSpot = Math.hypot(a.x - b.x, a.z - b.z) < 0.3;
    const sameSize =
      Math.abs(DOORS[i].width - DOORS[j].width) < 0.05 &&
      Math.abs(DOORS[i].height - DOORS[j].height) < 0.05;
    if (sameSpot && sameSize) dup++;
  }
}
check('无重叠门（共墙门洞已去重）', dup, `${dup} 对`);

/// 2. 三姿态穿模采样
const POSES: Array<[string, number]> = [
  ['关门', 0],
  ['半开', 0.5],
  ['全开', 1],
];
for (const [label, t] of POSES) {
  let hits = 0;
  const samples: string[] = [];
  for (const d of DOORS) {
    for (const leaf of [0, 1] as const) {
      const pose = doorLeafPose(d, leaf, t);
      const dirX = Math.cos(pose.yaw);
      const dirZ = -Math.sin(pose.yaw);
      const nX = Math.sin(pose.yaw);
      const nZ = Math.cos(pose.yaw);
      for (const u of [0.06, 0.3, 0.5, 0.7, 0.94]) {
        for (const v of [0.05, 0.3, 0.55, 0.8, 0.95]) {
          for (const off of [-0.04, 0.04]) {
            const px = pose.x + (u - 0.5) * pose.width * dirX + off * nX;
            const pz = pose.z + (u - 0.5) * pose.width * dirZ + off * nZ;
            const py = d.baseY + v * d.height;
            if (insideSolid(px, py, pz)) {
              hits++;
              if (samples.length < 5) {
                samples.push(`${d.building}/${d.side}/${leaf}(${px.toFixed(1)},${py.toFixed(1)},${pz.toFixed(1)})`);
              }
            }
          }
        }
      }
    }
  }
  check(`${label}姿态门板不穿模`, hits, samples.join(' '));
}

/// 3. 全部门在地面层（门扇从 y=0 起，玩家无需上台阶就能交互）
const raised = DOORS.filter((d) => Math.abs(d.baseY) > 0.01);
check('全部门位于地面层', raised.length,
  raised.slice(0, 3).map((d) => `${d.building}/${d.side} baseY=${d.baseY}`).join(' '));

/// 4. 门洞心在场地内（离边界留 1m）
const outside = DOORS.filter((d) => {
  const cx = d.hingeX;
  const cz = d.hingeZ;
  return Math.abs(cx) > ARENA_SIZE / 2 - 1 || Math.abs(cz) > ARENA_SIZE / 2 - 1;
});
check('门洞都在场地内', outside.length,
  outside.slice(0, 3).map((d) => `${d.building}/${d.side}`).join(' '));

/// 5. 开合姿态必须不同（防止 swingSign/角度算成 0）
let noSwing = 0;
for (const d of DOORS) {
  for (const leaf of [0, 1] as const) {
    const a = doorLeafPose(d, leaf, 0);
    const b = doorLeafPose(d, leaf, 1);
    const moved = Math.hypot(a.x - b.x, a.z - b.z);
    if (moved < 0.5) noSwing++;
  }
}
check('全部门扇开门位移 > 0.5m', noSwing, `${noSwing} 扇`);

/// 6. 门槛高度与地形一致（门洞不能悬在坡上/埋进土里）
let terrainMismatch = 0;
const mismatchDetail: string[] = [];
for (const d of DOORS) {
  const pose = doorPanelPose(d, 0);
  const h = terrainHeight(pose.x, pose.z);
  if (Math.abs(h - d.baseY) > 0.2) {
    terrainMismatch++;
    if (mismatchDetail.length < 3) {
      mismatchDetail.push(`${d.building}/${d.side} 地形 ${h.toFixed(2)} vs baseY ${d.baseY}`);
    }
  }
}
check('门槛贴地（与地形高差 ≤0.2m）', terrainMismatch, mismatchDetail.join(' '));

/// 7. 开门角度合理性（75°~120° 才是"敞开门"而不是门缝或穿墙）
const angleDeg = (DOOR_OPEN_ANGLE * 180) / Math.PI;
check('开门角度在 75°~120° 之间', angleDeg >= 75 && angleDeg <= 120 ? 0 : 1,
  `${angleDeg.toFixed(0)}°`);

/// 分栋统计，便于肉眼核对
const byBuilding = new Map<string, number>();
for (const d of DOORS) byBuilding.set(d.building, (byBuilding.get(d.building) ?? 0) + 1);
for (const [name, n] of byBuilding) console.log(`  ---   ${name}：${n} 樘`);

console.log(`\n门扇校验：${fail === 0 ? '全部通过' : `${fail} 项失败`}`);
process.exit(fail === 0 ? 0 : 1);
