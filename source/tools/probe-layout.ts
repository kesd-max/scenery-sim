/**
 * 布局回归（开发工具，不打包进游戏）：node tools/run.mjs layout
 *
 * 校验 4 件事：
 * 1. 建筑/集装箱/路障的 AABB 不得压到路面（含 ROAD_CLEARANCE 净空）。
 * 2. 出生点朝北的中线通道必须全程无遮挡（卡顿问题第 3 根因的自动化守卫）。
 * 3. 建筑之间、建筑与边界之间不重叠、不悬在场地外。
 * 4. 每栋建筑至少 2 个门，且门洞在墙上开得下（不越过墙角）。
 *
 * 这里只做盒体几何校验，不涉及物理引擎，跑得极快，可以每次改坐标后都跑一遍。
 */
import {
  LEVEL_BOXES,
  ROAD_BANDS,
  ROAD_CLEARANCE,
  ROAD_SEGMENTS,
  PLAYER_SPAWN,
  overlapsRoad,
  clearanceFor,
  BUILDING_FOOTPRINTS,
  ARENA_SIZE,
  terrainHeight,
  HILLS,
  FLAT_ZONES,
  outsideTown,
  TREES,
  type BoxDef,
} from '../src/game/infrastructure/data/levelLayout';

interface Report {
  ok: boolean;
  lines: string[];
}

const report: Report = { ok: true, lines: [] };

function fail(msg: string) {
  report.ok = false;
  report.lines.push(`  FAIL  ${msg}`);
}
function info(msg: string) {
  report.lines.push(`  ok    ${msg}`);
}

/** 盒体在 xz 平面的 AABB */
function aabb(b: BoxDef) {
  return { x0: b.x - b.hx, x1: b.x + b.hx, z0: b.z - b.hz, z1: b.z + b.hz };
}

function overlapArea(a: ReturnType<typeof aabb>, b: ReturnType<typeof aabb>) {
  const dx = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const dz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
  return dx > 0 && dz > 0 ? dx * dz : 0;
}

// ============================================================
// 1. 路面侵入
// ============================================================

console.log('='.repeat(66));
console.log('  1. 建筑 / 掩体压路检查');
console.log('='.repeat(66));

const HALF = ARENA_SIZE / 2;
/**
 * 边界围墙不算"压在路上"——南北墙确实横跨主路，那是场地围合，不是障碍物。
 * 判据：kind=wall 且厚度极薄（0.4m）且贴在场地边缘。
 */
const isBoundary = (b: BoxDef) => {
  if (b.kind !== 'wall') return false;
  const thin = Math.min(b.hx, b.hz) < 0.3;
  const onEdge =
    Math.abs(Math.abs(b.x) + b.hx - HALF) < 0.02 ||
    Math.abs(Math.abs(b.z) + b.hz - HALF) < 0.02;
  return thin && onEdge;
};

let checked = 0;
for (const box of LEVEL_BOXES) {
  if (isBoundary(box)) continue;
  /**
   * 纯视觉装饰盒（`visual: true`：窗台/窗套/门套/雨棚/线脚）没有碰撞，
   * 物理层直接跳过 —— 15cm 的窗台凸边不会挡人走路，不参与压路判定。
   * 同一条原则见 probe-windows / probe-doors 的 `!b.visual` 过滤。
   */
  if (box.visual) continue;
  checked++;
  const hit = overlapsRoad(box.x, box.z, box.hx, box.hz, clearanceFor(box.kind));
  if (hit) {
    const a = aabb(box);
    fail(
      `${box.kind}/${box.variant ?? '-'} @ (${box.x.toFixed(1)}, ${box.z.toFixed(1)}) ` +
      `半尺寸(${box.hx.toFixed(2)}, ${box.hz.toFixed(2)}) 侵入路面 "${hit}" ` +
      `[x ${a.x0.toFixed(1)}..${a.x1.toFixed(1)}, z ${a.z0.toFixed(1)}..${a.z1.toFixed(1)}]`,
    );
  }
}
info(`检查了 ${checked} 个非边界盒体，建筑净空 ${ROAD_CLEARANCE}m / 掩体净空 ${clearanceFor('barrier')}m`);

// 另外把"擦边"的（净空不足 3m）列出来，不改判失败，只提醒
const nearMiss: string[] = [];
for (const box of LEVEL_BOXES) {
  if (isBoundary(box) || box.visual) continue;
  const hit = overlapsRoad(box.x, box.z, box.hx, box.hz, 0);
  if (hit) continue; // 已在上面报错
  for (const band of ROAD_BANDS) {
    // 盒体到路带的真实 AABB 间距：两个轴向的间隙都计入欧氏距离，
    // 只在带端延长线上"轴向接近"不算贴近（如远处哨塔对上东环路）。
    const gapX = Math.abs(box.x - band.cx) - band.hx - box.hx;
    const gapZ = Math.abs(box.z - band.cz) - band.hz - box.hz;
    const gap = Math.hypot(Math.max(0, gapX), Math.max(0, gapZ));
    if (gap > 0 && gap < 1.0) {
      nearMiss.push(
        `${box.kind}@(${box.x.toFixed(1)},${box.z.toFixed(1)}) 距路面 "${band.id}" 仅 ${gap.toFixed(2)}m`,
      );
    }
  }
}
if (nearMiss.length) {
  report.lines.push('  提示  以下物体贴近路面（<1m），确认是否刻意贴边：');
  for (const m of nearMiss) report.lines.push(`         ${m}`);
}

// ============================================================
// 2. 出生通道
// ============================================================

console.log('\n' + '='.repeat(66));
console.log('  2. 出生通道（x=0 中线，从出生点到北墙）');
console.log('='.repeat(66));

/** 玩家胶囊半径 + 余量；通道净宽至少 1.6m 才走得舒服 */
const PLAYER_CLEAR = 0.8;

const zStart = PLAYER_SPAWN.z;
let firstBlock: { box: BoxDef; z: number } | null = null;
for (const box of LEVEL_BOXES) {
  // 只看会挡在 x=±0.8 带内的东西，且比脚踝高。
  // 边界围墙本身是场地围合（通道的终点），不算"挡住"。
  if (isBoundary(box)) continue;
  if (box.y - box.hy > 0.35) continue;
  if (Math.abs(box.x) - box.hx > PLAYER_CLEAR) continue;
  const zEnter = box.z + box.hz;
  if (zEnter < zStart - 2 && (!firstBlock || zEnter > firstBlock.z)) {
    firstBlock = { box, z: zEnter };
  }
}
if (firstBlock) {
  fail(
    `出生通道在 z=${firstBlock.z.toFixed(1)} 被 ${firstBlock.box.kind} 挡住 ` +
    `(玩家从 z=${zStart} 出发只能走 ${(zStart - firstBlock.z).toFixed(1)} m)`,
  );
} else {
  info(`x=±${PLAYER_CLEAR} 带内从 z=${zStart} 到北墙全程无遮挡`);
}

// 主路宽度上的净空（沿主路走一圈，检查两侧）
let minHalfWidth = Infinity;
for (const box of LEVEL_BOXES) {
  if (isBoundary(box)) continue;
  if (box.y - box.hy > 0.35) continue;
  const a = aabb(box);
  // 与主路 z 范围有交集才算侧向障碍
  if (a.z1 < -HALF || a.z0 > HALF) continue;
  // 左右两侧最近的障碍到中线的距离
  if (a.x1 <= 0) minHalfWidth = Math.min(minHalfWidth, -a.x1);
  if (a.x0 >= 0) minHalfWidth = Math.min(minHalfWidth, a.x0);
}
info(`主路中线到最近侧向障碍 ${minHalfWidth.toFixed(2)} m（半宽 ${minHalfWidth.toFixed(2)}）`);

// ============================================================
// 3. 重叠 / 越界
// ============================================================

console.log('\n' + '='.repeat(66));
console.log('  3. 建筑之间重叠 / 悬空越界');
console.log('='.repeat(66));

/**
 * 重叠检查必须排除"同一栋房子内部的墙段"——
 * 房子的四面墙在四角本来就是搭接的（墙角那 0.7×0.7 的方块必然重叠
 * 0.1225 m²），门楣又骑在两段墙上方，楼板与墙也是有意搭接。
 * 这些是拼接，不是错误。做法：先把盒体归属到某栋楼，再只比较跨组对。
 *
 * ## 归属判据必须用体量清单，不能用"屋顶盒"
 *
 * 旧实现拿 `variant === 'roof'` 的盒体当建筑锚点，再判"盒体是否落在
 * 某个屋顶的 AABB 内"。平顶时代每栋只有一个屋顶盒，成立。
 *
 * 坡屋顶是 9~12 层递减盒，最底层那一层贴着墙顶、宽度接近建筑外轮廓，
 * 于是**所有墙角盒都被判成"属于另一个屋顶的 bld"** ——
 * 同一栋楼的墙角搭接被误判成"跨楼重叠"，
 * 报出一串 `0.122 m²`（正好 = 墙厚 0.7 × 0.7 的一半，即墙角方块）。
 *
 * 现在直接读 `BUILDING_FOOTPRINTS` 的水平范围判归属：
 * 落在哪栋的外扩矩形内就是那栋的。落不进任何一栋（掩体/集装箱）就自成一类。
 *
 * ## 共墙搭接要按 `group` 归并
 *
 * 教堂的中殿与侧廊**共用同一面墙**（中殿南墙），侧廊的披檐还必须
 * 压进这面墙里 —— 否则两者之间会留下一条漏光的缝。
 * 但它们是两个外轮廓矩形，按矩形判归属就成了"两栋楼互相插进对方"，
 * 报出 13 条 `3.430 m²` 之类的重叠。
 *
 * 所以归属先看 `group`：同组的体量视为同一栋。
 */
function ownerOf(b: BoxDef): string {
  for (let i = 0; i < BUILDING_FOOTPRINTS.length; i++) {
    const f = BUILDING_FOOTPRINTS[i];
    const hw = f.width / 2 + 0.9;
    const hd = f.depth / 2 + 0.9;
    if (Math.abs(b.x - f.cx) < hw && Math.abs(b.z - f.cz) < hd) {
      return f.group ? `grp:${f.group}` : `bld${i}`;
    }
  }
  return `${b.kind}@${b.x.toFixed(1)},${b.z.toFixed(1)}`;
}

const solids = LEVEL_BOXES.filter(
  (b) => !isBoundary(b) && b.y > 0.35 && b.variant !== 'windowSill',
);
let pairs = 0;
let overlapBad = 0;
for (let i = 0; i < solids.length; i++) {
  for (let j = i + 1; j < solids.length; j++) {
    const A = solids[i];
    const B = solids[j];
    if (ownerOf(A) === ownerOf(B)) continue; // 同一栋，合法拼接
    const area = overlapArea(aabb(A), aabb(B));
    if (area <= 0) continue;
    pairs++;
    // 垂直方向也要有交叠才算真重叠
    const yOverlap =
      Math.min(A.y + A.hy, B.y + B.hy) - Math.max(A.y - A.hy, B.y - B.hy);
    if (yOverlap > 0.02 && area > 0.04) {
      overlapBad++;
      fail(
        `盒体重叠 ${area.toFixed(3)} m²：` +
        `${A.kind}@(${A.x.toFixed(1)},${A.y.toFixed(1)},${A.z.toFixed(1)}) × ` +
        `${B.kind}@(${B.x.toFixed(1)},${B.y.toFixed(1)},${B.z.toFixed(1)})`,
      );
    }
    if (overlapBad > 12) break;
  }
  if (overlapBad > 12) break;
}
info(`跨物体 AABB 相交 ${pairs} 对，其中体积重叠 ${overlapBad} 对（同栋墙段拼接已排除）`);

let outside = 0;
for (const box of LEVEL_BOXES) {
  if (isBoundary(box)) continue;
  const a = aabb(box);
  if (a.x0 < -HALF - 0.01 || a.x1 > HALF + 0.01 || a.z0 < -HALF - 0.01 || a.z1 > HALF + 0.01) {
    outside++;
    fail(
      `${box.kind}@(${box.x.toFixed(1)},${box.z.toFixed(1)}) 超出场地 ` +
      `[x ${a.x0.toFixed(1)}..${a.x1.toFixed(1)}, z ${a.z0.toFixed(1)}..${a.z1.toFixed(1)}]`,
    );
  }
}
info(`越界物体 ${outside} 个`);

// ============================================================
// 4. 门洞数量与合法性
// ============================================================

console.log('\n' + '='.repeat(66));
console.log('  4. 门洞：每栋 ≥2 个，且落在墙上');
console.log('='.repeat(66));

/**
 * ## 为什么这里改成读「建筑体量清单」而不是从盒体反推
 *
 * 旧实现按"`variant === 'roof'` 的盒体 = 一栋楼"聚类。
 * 那在**平顶时代**成立 —— 每栋房子恰好一个 16×0.3×10 的屋顶盒。
 *
 * 换成坡屋顶之后，一个屋顶是 9~12 层递减薄盒；楼板又是 4 块拼接；
 * 楼梯是 12 级踏步。于是"屋顶"盒从 5 个变成 100+ 个，
 * 聚类结果碎成几十个 1×1 的假建筑，报出
 * `建筑 @(-27,-9) 3×3 有 23 个门洞越过墙角` 这种完全无法解读的 FAIL。
 *
 * 而且从盒体反推**原理上不可能准确**：盒子里没有"我属于第几栋"的信息。
 * 正确做法是让产品显式声明体量（`BUILDING_FOOTPRINTS`），探针直接读。
 */
info(`建筑体量 ${BUILDING_FOOTPRINTS.length} 栋（楼房 + 教堂）`);

/**
 * 盒体中心落在哪个体量的"归属矩形"内（不含余量），取面积最小者。
 * 体量互相嵌套时（钟楼贴在中殿西端），用最小面积保证不会误判到大矩形上。
 */
function nearestFootprint(x: BoxDef): typeof BUILDING_FOOTPRINTS[number] | null {
  let best: typeof BUILDING_FOOTPRINTS[number] | null = null;
  let bestArea = Infinity;
  for (const f of BUILDING_FOOTPRINTS) {
    if (Math.abs(x.x - f.cx) >= f.width / 2) continue;
    if (Math.abs(x.z - f.cz) >= f.depth / 2) continue;
    const area = f.width * f.depth;
    if (area < bestArea) { bestArea = area; best = f; }
  }
  return best;
}

for (const b of BUILDING_FOOTPRINTS) {
  const label = `${b.name} @(${b.cx.toFixed(0)},${b.cz.toFixed(0)}) ` +
    `${b.width.toFixed(0)}×${b.depth.toFixed(0)} · ${b.floors}层 · ${b.roofKind}`;

  /// 每栋楼至少 2 个外门（单门会让室内外只有一条路线）
  if (b.doors < 2) {
    fail(`${label} 只有 ${b.doors} 个门（要求 ≥2）`);
  } else {
    info(`${label}：${b.doors} 个门`);
  }

  /**
   * 屋顶必须有实体（坡顶/尖顶/平顶都要落到盒体上），且要盖住墙体。
   *
   * ## 不能用「矩形 + 2m 余量」粗筛屋顶盒
   *
   * 粗筛让教堂中殿的测量范围扩到 x −39..−13，
   * 而钟楼尖塔正好在 x=−38.9 —— 于是中殿的"屋脊高度"
   * 被报成 25.2m（塔尖），声明的 12.1m 完全没被验。
   * 这类假通过比 FAIL 更危险：判据看着是绿的，实际什么都没测。
   *
   * 改法：每个屋顶盒先找**包含它中心的最近体量**，
   * 只有归属到当前这栋的盒体才计入。屋顶出檐 0.55m 只影响盒体尺寸，
   * 不影响盒体中心（各层都居中），所以中心判据是准的。
   */
  const roofBoxes = LEVEL_BOXES.filter((x) => {
    if (x.variant !== 'roof' && x.variant !== 'doorFrame') return false;
    return nearestFootprint(x) === b;
  });
  if (roofBoxes.length === 0) {
    fail(`${label} 找不到任何屋顶盒体`);
  } else {
    const top = Math.max(...roofBoxes.map((x) => x.y + x.hy));
    if (top < b.top - 1.2) {
      fail(`${label} 屋顶最高点只有 ${top.toFixed(1)}m，声明的是 ${b.top.toFixed(1)}m`);
    } else {
      info(`  屋脊 ${top.toFixed(1)}m（声明 ${b.top.toFixed(1)}m，${roofBoxes.length} 个盒体）`);
    }
  }
}

/**
 * 门洞合法性：门框（lintel）必须落在**它所属那栋楼**的墙面内。
 *
 * ## 必须先归属再校验（否则必然假 FAIL）
 *
 * 第一版对每根门楣遍历**所有**建筑，只要落在任何一栋的墙线上就校验。
 * 但场地里的楼都排在整数网格上，一栋楼的北墙（z=−11.5）
 * 很容易与另一栋的某条边共线 —— 于是门楣被拿去跟"别人的墙面"
 * 比对，报 `@(26.8,32.0) 跨度 2.00m 超出墙面 −11.5..−0.5`。
 * 那个 x 范围根本是另一栋楼的，门完全没问题。
 *
 * 所以：先按"到楼心的距离"选出最近的归属楼，再只对这一栋校验。
 */
let doorChecked = 0;
let doorBad = 0;
for (const L of LEVEL_BOXES) {
  if (L.variant !== 'doorFrame') continue;
  /// 门楣是"一长一薄"的过梁；楼梯踏步（同样 doorFrame）两边都宽，排除掉
  const isLintel = (L.hx > 0.6 && L.hz < 0.5) || (L.hz > 0.6 && L.hx < 0.5);
  if (!isLintel) continue;

  /// 选归属楼：先把"门楣确实压在某栋的墙线上"的挑出来，再取最近的一栋
  let owner: typeof BUILDING_FOOTPRINTS[number] | null = null;
  let ownerDist = Infinity;
  for (const b of BUILDING_FOOTPRINTS) {
    const hw = b.width / 2, hd = b.depth / 2;
    const onNS = Math.abs(L.z - (b.cz - hd)) < 0.5 || Math.abs(L.z - (b.cz + hd)) < 0.5;
    const onEW = Math.abs(L.x - (b.cx - hw)) < 0.5 || Math.abs(L.x - (b.cx + hw)) < 0.5;
    if (!onNS && !onEW) continue;
    /**
     * 还要求门楣**沿墙方向**落在这面墙的范围内。
     *
     * 只判"共线"不够：场地里的楼排在整数网格上，
     * 一栋楼的北墙 z 很容易与另一栋的南墙 z 共线。
     * 不加这条就会把自己家的门拿去跟别人家的墙面比，
     * 报出 `@(-22,-0.1) 超出 楼房#1 的墙面 13.0..27.0` —— x 差 40 米。 
     */
    const alongOk = onNS
      ? L.x > b.cx - hw - 1 && L.x < b.cx + hw + 1
      : L.z > b.cz - hd - 1 && L.z < b.cz + hd + 1;
    if (!alongOk) continue;
    const d = Math.hypot(L.x - b.cx, L.z - b.cz);
    if (d < ownerDist) { ownerDist = d; owner = b; }
  }
  if (!owner) continue;

  doorChecked++;
  const hw = owner.width / 2, hd = owner.depth / 2;
  const horiz = L.hx > L.hz;
  const halfSpan = horiz ? L.hx : L.hz;
  const along = horiz ? L.x : L.z;
  const lo = horiz ? owner.cx - hw : owner.cz - hd;
  const hi = horiz ? owner.cx + hw : owner.cz + hd;
  if (along - halfSpan < lo - 0.01 || along + halfSpan > hi + 0.01) {
    doorBad++;
    fail(`门洞越过墙角：@(${L.x.toFixed(1)},${L.z.toFixed(1)}) ` +
      `跨度 ${(halfSpan * 2).toFixed(2)}m 超出 ${owner.name} 的墙面 ${lo.toFixed(1)}..${hi.toFixed(1)}`);
  }
}
info(`检查了 ${doorChecked} 个门楣，越界 ${doorBad} 个`);

// ============================================================
// 5. 路面分段拼接（避免共面重叠导致闪烁）
// ============================================================

console.log('\n' + '='.repeat(66));
console.log('  5. 路面分段互不重叠');
console.log('='.repeat(66));

let segOverlap = 0;
for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
  for (let j = i + 1; j < ROAD_SEGMENTS.length; j++) {
    const A = ROAD_SEGMENTS[i];
    const B = ROAD_SEGMENTS[j];
    const a = { x0: A.cx - A.width / 2, x1: A.cx + A.width / 2, z0: A.cz - A.depth / 2, z1: A.cz + A.depth / 2 };
    const b = { x0: B.cx - B.width / 2, x1: B.cx + B.width / 2, z0: B.cz - B.depth / 2, z1: B.cz + B.depth / 2 };
    const area = overlapArea(a, b);
    if (area > 1e-6) {
      segOverlap++;
      fail(`路面段 ${i} 与 ${j} 重叠 ${area.toFixed(3)} m²（会造成 z-fighting 闪烁）`);
    }
  }
}
if (segOverlap === 0) info(`${ROAD_SEGMENTS.length} 段路面两两无重叠`);

// 路面段是否完整覆盖 ROAD_BANDS（只是提示，不影响判定）
const coverArea = ROAD_SEGMENTS.reduce((s, r) => s + r.width * r.depth, 0);
const bandArea =
  ROAD_BANDS.reduce((s, b) => s + b.hx * 2 * b.hz * 2, 0);
info(`路面段总面积 ${coverArea.toFixed(0)} m²，路段定义面积 ${bandArea.toFixed(0)} m²（差值=十字路口重叠部分）`);

// ============================================================
// 6. 地形：山丘起坡 / 平地物体坐在平地上 / 房区森林分区成立
// ============================================================

console.log('\n' + '='.repeat(66));
console.log('  6. 地形与分区');
console.log('='.repeat(66));

/** 矩形足迹内 |terrainHeight| 的最大值（n×n 采样）。 */
function maxAbsH(x: number, z: number, hx: number, hz: number, n = 5): number {
  let m = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const px = x - hx + (2 * hx * i) / (n - 1);
      const pz = z - hz + (2 * hz * j) / (n - 1);
      const h = Math.abs(terrainHeight(px, pz));
      if (h > m) m = h;
    }
  }
  return m;
}

// ---- 6a. 山丘必须真的起坡（压平遮罩吃掉峰体是历史上反复踩的坑）----
let hillsGood = 0;
for (const h of HILLS) {
  const peak = terrainHeight(h.cx, h.cz);
  if (peak < h.amp * 0.5) {
    fail(
      `山丘 @(${h.cx},${h.cz}) 声明 ${h.amp}m，实得 ${peak.toFixed(1)}m —— ` +
      `被压平遮罩吃掉（离开道路/建筑/堆场台地的过渡外沿）`,
    );
  } else {
    hillsGood++;
  }
}
if (hillsGood === HILLS.length) {
  info(`${HILLS.length} 座山丘全部起坡（峰值 ≥ 声明的 50%）`);
}

// ---- 6b. 所有"平底盒物体"的足迹内地形必须 ≈ 0 ----
/**
 * 建筑/集装箱/掩体都是底面在 y=0 的轴对齐盒体（物理、渲染同源）。
 * 地形一旦在它们的足迹下起坡，就会出现"墙脚悬空 / 箱子半埋"——
 * 这类问题靠肉眼极难发现（贴地视角只看得到一面），必须逐盒断言。
 * 边界围墙跳过（它在 ±HALF 边压平带内，另由 terrainHeight 的边遮罩保证）。
 */
let sunk = 0;
for (const b of LEVEL_BOXES) {
  if (isBoundary(b)) continue;
  const m = maxAbsH(b.x, b.z, b.hx, b.hz);
  if (m > 0.15) {
    sunk++;
    if (sunk <= 6) {
      fail(
        `${b.kind}/${b.variant ?? '-'} @(${b.x.toFixed(1)},${b.z.toFixed(1)}) ` +
        `足迹内地形起伏 ${m.toFixed(2)}m（平底盒体不能放在坡上）`,
      );
    }
  }
}
if (sunk === 0) {
  info(`全部平底盒体（含 ${FLAT_ZONES.length} 块堆场台地）足迹内 |地形高度| ≤ 0.15m`);
} else if (sunk > 6) {
  fail(`（另有 ${sunk - 6} 处同类问题省略）`);
}

// ---- 6c. 道路沿线必须平地 ----
let roadH = 0;
for (const band of ROAD_BANDS) {
  for (let t = 0; t <= 1; t += 1 / 60) {
    if (band.hx > band.hz) {
      // 南北向带：沿 z 采样
      roadH = Math.max(roadH, maxAbsH(band.cx, band.cz - band.hz + 2 * band.hz * t, band.hx, 0.6));
    } else {
      roadH = Math.max(roadH, maxAbsH(band.cx - band.hx + 2 * band.hx * t, band.cz, 0.6, band.hz));
    }
  }
}
if (roadH > 0.1) {
  fail(`道路沿线地形起伏 ${roadH.toFixed(2)}m（路必须修在平地上）`);
} else {
  info('道路中线两侧全程平地');
}

// ---- 6d. 分区成立：房区无坡、森林有树、山上有树 ----
let townMaxH = 0;
/** 房区矩形与 outsideTown 的定义保持一致：z ≥ −40 且 |x| ≤ 44 */
for (let i = 0; i <= 44; i++) {
  for (let j = 0; j <= 44; j++) {
    const x = -44 + (88 * i) / 44;
    const z = -40 + ((ARENA_SIZE / 2 + 40) * j) / 44;
    if (outsideTown(x, z) > 0) continue;
    townMaxH = Math.max(townMaxH, Math.abs(terrainHeight(x, z)));
  }
}
if (townMaxH > 0.6) {
  fail(`房区内出现 ${townMaxH.toFixed(1)}m 地形起伏（分区要求：房区是平地）`);
} else {
  info(`房区（含街道与所有建筑）全程平地（最大起伏 ${townMaxH.toFixed(2)}m）`);
}

let forestTrees = 0;
let townTrees = 0;
let hillTrees = 0;
for (const t of TREES) {
  if (outsideTown(t.x, t.z) > 0) forestTrees++; else townTrees++;
  if (t.y > 1.2) hillTrees++;
}
if (forestTrees < 180) {
  fail(`森林带树只有 ${forestTrees} 棵（"进林子看不见房子"的密度线是 180）`);
} else {
  info(`森林带 ${forestTrees} 棵 / 房区庭院树 ${townTrees} 棵（分区比 ${(forestTrees / Math.max(1, townTrees)).toFixed(1)}:1）`);
}
if (hillTrees === 0) {
  fail('没有任何一棵树的地面高度 > 1.2m —— 山上没长树，"小山堡"不成立');
} else {
  info(`坡上山树 ${hillTrees} 棵（山丘被森林覆盖）`);
}

// ---- 6e. 坡度可行走（供参考：> 40° 的坡会有滑行风险）----
let maxSlope = 0;
for (let i = 0; i < 120; i++) {
  for (let j = 0; j < 120; j++) {
    const x = -ARENA_SIZE / 2 + (ARENA_SIZE * i) / 119;
    const z = -ARENA_SIZE / 2 + (ARENA_SIZE * j) / 119;
    const h = terrainHeight(x, z);
    if (h < 0.5) continue;
    const dx = Math.abs(terrainHeight(x + 1, z) - h);
    const dz = Math.abs(terrainHeight(x, z + 1) - h);
    const slope = Math.atan(Math.max(dx, dz)) * 180 / Math.PI;
    if (slope > maxSlope) maxSlope = slope;
  }
}
if (maxSlope > 45) {
  fail(`地形最大坡度 ${maxSlope.toFixed(0)}°，超过 45° 会有下坡滑行问题`);
} else {
  info(`最大坡度 ${maxSlope.toFixed(0)}°（< 50° 爬升上限，可自由行走）`);
}

// ============================================================
// 汇总
// ============================================================

console.log('\n' + report.lines.join('\n'));
console.log('\n' + '='.repeat(66));
console.log(report.ok ? '  RESULT: PASS' : '  RESULT: FAIL');
console.log('='.repeat(66));
process.exit(report.ok ? 0 : 1);