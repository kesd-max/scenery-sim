/**
 * 出生通道通畅性检查（开发工具）。
 * 验证从出生点(0,30)沿 -Z 前进到基地中心 z=6 的走廊没有障碍物，
 * 避免玩家开局一往前走就撞墙（会被误感知为"卡住"）。
 */
import { LEVEL_BOXES, PLAYER_SPAWN } from '../src/game/infrastructure/data/levelLayout';

const PLAYER_RADIUS = 0.3;
const corridor = PLAYER_RADIUS + 0.05; // 留 5cm 余量

console.log(`出生点 (${PLAYER_SPAWN.x}, ${PLAYER_SPAWN.z})，沿 -Z 前进`);
console.log(`走廊半宽 ${corridor.toFixed(2)}m（玩家半径 ${PLAYER_RADIUS} + 余量）\n`);

let blocked = false;
const hits: string[] = [];
for (const b of LEVEL_BOXES) {
  const xMin = b.x - b.hx;
  const xMax = b.x + b.hx;
  const zMin = b.z - b.hz;
  const zMax = b.z + b.hz;
  const overlapX = xMax > -corridor && xMin < corridor;
  const inPath = zMax > 6 && zMin < PLAYER_SPAWN.z;
  if (overlapX && inPath) {
    hits.push(
      `  x[${xMin.toFixed(2)}, ${xMax.toFixed(2)}]  z[${zMin.toFixed(2)}, ${zMax.toFixed(2)}]  ${b.kind}/${b.variant ?? '-'}`,
    );
    blocked = true;
  }
}

console.log(hits.length ? `阻挡物 ${hits.length} 个：\n${hits.join('\n')}` : '  无阻挡');
console.log(`\n判定: ${blocked ? 'FAIL 出生通道被堵' : 'PASS 出生通道通畅（可直行约 24 米）'}`);
process.exit(blocked ? 1 : 0);