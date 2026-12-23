/**
 * 足球场布局校验（纯逻辑）。
 *
 * 用户："我圈住的地方弄个足球场，面积不够往外扩，不要有房屋"。
 * 这句话里的三个硬要求都能用数据判死，不需要看截图：
 * **放得下**（不越界、地面是平的）、**没房子**（矩形内无建筑/围墙盒体）、
 * **没树**（撒点与定植都让开了）。截图只负责"像不像球场"。
 */
import {
  TREES,
  LEVEL_BOXES,
  FLAT_ZONES,
  TRAILS,
  ARENA_SIZE,
  FOOTBALL_PITCH,
  insidePitch,
  terrainHeight,
} from '../src/game/infrastructure/data/levelLayout.ts';

const H = ARENA_SIZE / 2;
let fail = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? `：${detail}` : ''}`);
};

const p = FOOTBALL_PITCH;
console.log('=== 足球场校验 ===');
console.log(
  `场地 ${p.length}×${p.width}m 中心 (${p.cx}, ${p.cz}) · 缓冲带 ${p.apron}m · ` +
    `占地区 x ${p.cx - p.length / 2}~${p.cx + p.length / 2} / z ${p.cz - p.width / 2}~${p.cz + p.width / 2}`,
);

/* ---- 1. 放得下 ---- */
const margin = 2;
check(
  '场地（含缓冲带）不越出围墙',
  Math.abs(p.cx) + p.length / 2 + p.apron <= H - margin &&
    Math.abs(p.cz) + p.width / 2 + p.apron <= H - margin,
  `西缘 ${(p.cx - p.length / 2 - p.apron).toFixed(1)} / 南缘 ${(p.cz + p.width / 2 + p.apron).toFixed(1)} / 界 ±${H}`,
);

/**
 * 台地必须**盖住整块场地再加一圈**：FLAT_ZONES 的高斯外沿虽然还有
 * 10m 过渡，但台地矩形本身如果比场地小，边线外就会立刻起坡 ——
 * 表现是"球场建在山坡上，四角悬空"。
 */
const zone = FLAT_ZONES.find((f) => f.name.includes('足球'));
check('有对应的台地压平区', !!zone, zone ? `${zone.width}×${zone.depth}` : '未登记');
if (zone) {
  check(
    '台地比场地每边至少多出 5m',
    zone.width >= p.length + 10 && zone.depth >= p.width + 10 &&
      Math.abs(zone.cx - p.cx) < 1 && Math.abs(zone.cz - p.cz) < 1,
    `台地 ${zone.width}×${zone.depth} @ (${zone.cx}, ${zone.cz})`,
  );
}

/** 场地四角与中心的实际地形高度必须为 0（压平生效）。 */
const corners: Array<[number, number]> = [
  [p.cx - p.length / 2, p.cz - p.width / 2],
  [p.cx + p.length / 2, p.cz - p.width / 2],
  [p.cx + p.length / 2, p.cz + p.width / 2],
  [p.cx - p.length / 2, p.cz + p.width / 2],
  [p.cx, p.cz],
];
const bumps = corners
  .map(([x, z], i) => [i, terrainHeight(x, z)] as const)
  .filter(([, y]) => Math.abs(y) > 0.05);
check('场地四角与中心地面平整（|y| ≤ 0.05m）', bumps.length === 0, bumps.map(([i, y]) => `${i}:${y.toFixed(2)}`).join(' '));

/* ---- 2. 不要有房屋 ---- */
/**
 * 判据用"盒体中心落在场地矩形内"或"盒体与矩形相交"？
 * 取**相交**（含半尺寸），否则一栋楼只要压住边线就漏判了。
 * 球门自己是 metal/trim 盒体，按 kind 排除。
 */
const pad = p.apron * 0; // 建筑判据只看场地本身，缓冲带允许有围栏
const hits = LEVEL_BOXES.filter(
  (b) =>
    (b.kind === 'building' || b.kind === 'wall') &&
    Math.abs(b.x - p.cx) < p.length / 2 + b.hx + pad &&
    Math.abs(b.z - p.cz) < p.width / 2 + b.hz + pad,
);
check(
  '场地内没有任何房屋/围墙盒体',
  hits.length === 0,
  hits.slice(0, 3).map((b) => `${b.kind}@${b.x.toFixed(1)},${b.z.toFixed(1)}`).join(' '),
);

/* ---- 3. 场上没有树 ---- */
const treesOn = TREES.filter((t) => insidePitch(t.x, t.z, p.apron));
check('场地与缓冲带内无树', treesOn.length === 0, treesOn.slice(0, 3).map((t) => `${t.species}@${t.x.toFixed(1)},${t.z.toFixed(1)}`).join(' '));

/* ---- 4. 球门 ---- */
const posts = LEVEL_BOXES.filter(
  (b) => b.kind === 'metal' && Math.abs(b.z - p.cz) <= p.goalW / 2 + 0.1 &&
    (Math.abs(b.x - (p.cx - p.length / 2 + p.lineInset)) < 0.2 ||
      Math.abs(b.x - (p.cx + p.length / 2 - p.lineInset)) < 0.2),
);
/**
 * 两座门 = 4 根柱 + 2 根横梁 = 6 个盒体。
 * 横梁的 hz 正好是 goalW/2（端头接在门柱外侧面），所以它的中心也在
 * |z-cz| ≤ goalW/2 的窗口里 ✓。
 */
check('球门盒体齐全（6 件）', posts.length === 6, `${posts.length} 件`);
/**
 * 门柱必须落地（4 根），横梁架在柱顶（所以它的底面在 1.93m，
 * 不该被"落地"判据算进去）。整体顶沿 = goalH + 梁厚。
 */
const grounded = posts.filter((b) => b.y - b.hy <= 0.01);
check('门柱 4 根落地', grounded.length === 4, `${grounded.length} 根贴地`);
check(
  `球门顶沿不超过 goalH(${p.goalH}) + 梁厚`,
  posts.every((b) => b.y + b.hy <= p.goalH + 0.15),
  posts.map((b) => (b.y + b.hy).toFixed(2)).join(' '),
);

/* ---- 5. 有人走得进去 ---- */
const link = TRAILS.find((t) => t.name.includes('球场'));
check('有一条球场小径接出去', !!link, link ? `${link.pts.length} 个控制点` : '缺失');
if (link) {
  /// 小径的某一端必须落在场地边上（否则是"断在草里的路"）
  const touches = link.pts.some(([x, z]) => insidePitch(x, z, 2));
  check('球场小径接在场地边线上', touches);
}

console.log(`\n${fail === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${fail} 项)`}`);
process.exit(fail === 0 ? 0 : 1);
