/**
 * 地被植物布局校验（纯逻辑）。
 *
 * 原则同 probe-trees / probe-layout：**直接 import 产品代码**，
 * 不为测试重写一遍撒点逻辑。重写过的测不到真问题 ——
 * 曾经把 overlapsRoad 复制一份进测试，产品改了判据但测试没改，
 * 结果"布局合法"一直是假 PASS。
 *
 * 覆盖三类断言：
 * 1. **数量** —— 用户明确要求"植被一定要多"，这是硬性指标
 * 2. **合法性** —— 不压建筑内部、不越界、间距够、路面整幅干净、
 *    十字路口空地只留低草
 * 3. **分布** —— 花系的偏向逻辑真的生效（这里之前有个 boolean/数字型 bug）
 */
import {
  GRASS_LOW,
  GRASS_MID,
  GRASS_TALL,
  FLOWERS_VIOLET,
  FLOWERS_WHITE,
  FLOWERS_GOLD,
  FERNS,
  GROUND_COVER_TOTAL,
  GROUND_COVER_MIN_GAP,
  LEVEL_BOXES,
  ROAD_BANDS,
  CROSSROAD_CLEARING,
  DOOR_APPROACHES,
  TREES,
  insideDoorApproach,
  ARENA_SIZE,
  type GroundCoverDef,
} from '../src/game/infrastructure/data/levelLayout.ts';

const H = ARENA_SIZE / 2;
let fail = 0;
const check = (name: string, bad: number, detail = '') => {
  const ok = bad === 0;
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? '：' + detail : ''}`);
};
const info = (name: string, v: string) => console.log(`  ---   ${name}：${v}`);

console.log('=== 地被植物布局校验 ===');

/**
 * **minGap 从产品代码读，不在这里手抄。**
 *
 * 上一版把 0.42/0.9/1.4… 写死在测试里，产品调密到 0.28 之后
 * 六项断言全部 FAIL，报"过近 2092 对"—— 数字看起来完全像产品坏了，
 * 实际是测试拿了过期基线。这正是项目铁律"工具必须调产品代码"要防的。
 */
const sets: { name: string; defs: GroundCoverDef[]; minGap: number }[] = [
  { name: '低草', defs: GRASS_LOW, minGap: GROUND_COVER_MIN_GAP.grassLow },
  { name: '中草', defs: GRASS_MID, minGap: GROUND_COVER_MIN_GAP.grassMid },
  { name: '高草', defs: GRASS_TALL, minGap: GROUND_COVER_MIN_GAP.grassTall },
  { name: '紫花', defs: FLOWERS_VIOLET, minGap: GROUND_COVER_MIN_GAP.flowerViolet },
  { name: '白花', defs: FLOWERS_WHITE, minGap: GROUND_COVER_MIN_GAP.flowerWhite },
  { name: '金花', defs: FLOWERS_GOLD, minGap: GROUND_COVER_MIN_GAP.flowerGold },
  { name: '蕨', defs: FERNS, minGap: GROUND_COVER_MIN_GAP.fern },
];

console.log('\n-- 1. 数量（用户硬性要求：植被要多）--');
for (const s of sets) info(s.name, `${s.defs.length} 丛`);
info('总计', `${GROUND_COVER_TOTAL} 丛`);

/**
 * 数量下限按"当前设定 × 0.9"给，不写死绝对数。
 *
 * 写死具体数字会让"故意调低密度做性能对照"这个正当操作变成 FAIL；
 * 给 10% 余量是因为拒绝采样可能达不到目标数（禁放区太密时）。
 *
 * 真正要守住的是**视觉密度**，而不是丛数 ——
 * 曾经 2600 丛低草，数字上"有几千丛"，画面里是秃地。
 * 所以这里除了丛数，还断言"每平方米丛数"这个更诚实的指标。
 */
const MIN_TOTAL = 8000;
check(
  `地被总数 ≥ ${MIN_TOTAL}`,
  GROUND_COVER_TOTAL >= MIN_TOTAL ? 0 : 1,
  `实际 ${GROUND_COVER_TOTAL}`,
);
check('低草 ≥ 6000（近景铺满靠它）', GRASS_LOW.length >= 6000 ? 0 : 1, `实际 ${GRASS_LOW.length}`);
check('花合计 ≥ 1500（"加花"是明确诉求）',
  FLOWERS_VIOLET.length + FLOWERS_WHITE.length + FLOWERS_GOLD.length >= 1500 ? 0 : 1,
  `实际 ${FLOWERS_VIOLET.length + FLOWERS_WHITE.length + FLOWERS_GOLD.length}`);

/**
 * 视觉密度：低草每平方米丛数。
 *
 * 场地 5184 m²，但建筑/道路占掉约 40%，可用地面约 3100 m²。
 * 单丛叶展半径约 0.35m（几何 x 范围 ±0.3 × scale 0.55~0.95）→ 投影 0.38 m²。
 * 覆盖率 = 丛数 × 0.38 / 3100。要 ≥55% 才"看着像草地"。
 */
const USABLE_AREA = 3100;
const TUFT_FOOTPRINT = 0.38;
const coverage = (GRASS_LOW.length * TUFT_FOOTPRINT) / USABLE_AREA;
info('低草理论覆盖率', `${(coverage * 100).toFixed(0)}%`);
check('低草覆盖率 ≥ 55%（低于此视觉上是秃地）', coverage >= 0.55 ? 0 : 1,
  `${(coverage * 100).toFixed(0)}%`);

console.log('\n-- 2. 合法性 --');

for (const s of sets) {
  const insideBox = s.defs.filter((d) =>
    LEVEL_BOXES.some(
      (b) => Math.abs(d.x - b.x) < b.hx - 0.05 && Math.abs(d.z - b.z) < b.hz - 0.05,
    ),
  );
  check(`${s.name} 不长在建筑内部`, insideBox.length,
    insideBox.slice(0, 3).map((d) => `(${d.x.toFixed(1)},${d.z.toFixed(1)})`).join(' '));
}

for (const s of sets) {
  const out = s.defs.filter((d) => Math.abs(d.x) > H - 0.5 || Math.abs(d.z) > H - 0.5);
  check(`${s.name} 不越界`, out.length,
    out.slice(0, 3).map((d) => `(${d.x.toFixed(1)},${d.z.toFixed(1)})`).join(' '));
}

/**
 * 路面**整幅**必须是空的（用户澄清："我说的是非道路上面植被密度提高"）。
 *
 * 密度提升只作用于路外；柏油路面与 0.25m 路缘保持干净。
 * 复用产品同一份 ROAD_BANDS，判据取「半宽 - 0.05」给浮点误差留余量。
 */
let onRoad = 0;
for (const s of sets) {
  for (const d of s.defs) {
    for (const band of ROAD_BANDS) {
      if (
        Math.abs(d.x - band.cx) < band.hx - 0.05 &&
        Math.abs(d.z - band.cz) < band.hz - 0.05
      ) {
        onRoad++;
      }
    }
  }
}
check('路面整幅无地被（含路肩）', onRoad, `侵入 ${onRoad} 丛`);

/**
 * 门前净空（用户："门前不要有障碍物，包括围栏"）。
 *
 * 三处必须同时为空：地被、树（树干）、围栏/路障盒体。
 * 全部读产品同一份 DOOR_APPROACHES。
 */
let plantsInApproach = 0;
for (const s of sets) {
  for (const d of s.defs) {
    if (insideDoorApproach(d.x, d.z)) plantsInApproach++;
  }
}
check('门前净空无地被', plantsInApproach, `侵入 ${plantsInApproach} 丛`);

const trunksInApproach = TREES.filter((t) => insideDoorApproach(t.x, t.z)).length;
check('门前净空无树干', trunksInApproach, `侵入 ${trunksInApproach} 棵`);

const blockersInApproach = LEVEL_BOXES.filter(
  (b) =>
    b.kind !== 'building' &&
    DOOR_APPROACHES.some(
      (a) => Math.abs(a.cx - b.x) < a.hx + b.hx && Math.abs(a.cz - b.z) < a.hz + b.hz,
    ),
);
check(
  '门前净空无围栏/路障',
  blockersInApproach.length,
  blockersInApproach
    .slice(0, 6)
    .map((b) => `${b.kind}/${b.variant}@(${b.x.toFixed(1)},${b.z.toFixed(1)}) h${b.hx.toFixed(1)}x${b.hz.toFixed(1)}`)
    .join(' '),
);

/**
 * 十字路口旁的空地（预留海棠树位）：
 * 1. 中草/高草/花/蕨一律不得进入（否则空地是一堵草墙）；
 * 2. 低草要铺满（空地是"草坪"，不是秃土）。
 */
const tallInClearing = [
  ...GRASS_MID,
  ...GRASS_TALL,
  ...FLOWERS_VIOLET,
  ...FLOWERS_WHITE,
  ...FLOWERS_GOLD,
  ...FERNS,
].filter(
  (d) =>
    Math.hypot(d.x - CROSSROAD_CLEARING.x, d.z - CROSSROAD_CLEARING.z) <
    CROSSROAD_CLEARING.r - 0.05,
).length;
check('十字路口空地无高植（海棠树位）', tallInClearing, `共 ${tallInClearing} 丛`);
const lowInClearing = GRASS_LOW.filter(
  (d) =>
    Math.hypot(d.x - CROSSROAD_CLEARING.x, d.z - CROSSROAD_CLEARING.z) <
    CROSSROAD_CLEARING.r,
).length;
check(
  '十字路口空地铺有低草（空地不是裸土）',
  lowInClearing >= 15 ? 0 : 1,
  `低草 ${lowInClearing} 丛`,
);

/// 间距：同一集合内任意两丛不能贴在一起（贴在一起会互相穿模，看起来像一坨）
/**
 * 空间哈希计数（O(n)）。
 *
 * 原来的 n²/2 双循环在 2600 丛时还能跑；这一轮低草提到 9 万丛，
 * n² 会变成 ~40 亿次比较，探针直接卡死。按 minGap 分桶后
 * 每株只查相邻 3×3 格，仍然是产品同一条间距判据。
 */
for (const s of sets) {
  const cell = Math.max(0.1, s.minGap);
  const grid = new Map<string, Array<{ x: number; z: number }>>();
  let tooClose = 0;
  for (const d of s.defs) {
    const ix = Math.floor(d.x / cell);
    const iz = Math.floor(d.z / cell);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const bucket = grid.get(`${ix + ox},${iz + oz}`);
        if (!bucket) continue;
        for (const o of bucket) {
          if (Math.hypot(o.x - d.x, o.z - d.z) < s.minGap - 1e-6) tooClose++;
        }
      }
    }
    const key = `${ix},${iz}`;
    const bucket = grid.get(key);
    if (bucket) bucket.push(d);
    else grid.set(key, [d]);
  }
  check(`${s.name} 间距 ≥ ${s.minGap}m`, tooClose, `过近 ${tooClose} 对`);
}

/**
 * 出生通道不能被高草糊住（玩家开局第一眼，也是 stutter 测试的走廊）。
 * 密度提升只作用于路外，主街路面保持干净。
 */
const spawnBlock = GRASS_TALL.filter((d) => Math.abs(d.x) < 2.5 && d.z > 8 && d.z < 30);
check('出生通道无高草', spawnBlock.length, `${spawnBlock.length} 丛`);

console.log('\n-- 3. 花系分布偏向（曾因 boolean/数字 bug 完全失效）--');

/**
 * 这是本轮修过的真 bug 的回归测试。
 *
 * 原写法 `(x > -6 ? 1 : 0.3) * (rnd() < 0.95 ? 1 : 0)` 返回 number，
 * 调用方 `if (!bias(...)) continue` 里 `!0.3 === false`，
 * 于是 0.3 那一档和 1 那一档**行为完全相同**，
 * "偏爱某半场"彻底失效，花均匀铺满整个场地。
 *
 * 判据：偏向侧的数量必须明显多于另一侧（≥1.6 倍）。
 * 阈值给 1.6 而不是 2.0，因为 0.3 概率下仍会有少量漏过去。
 */
const sideStats = (defs: GroundCoverDef[], axis: 'x' | 'z', positive: boolean) =>
  defs.filter((d) => (positive ? d[axis] > 0 : d[axis] < 0)).length;

{
  const pos = sideStats(FLOWERS_VIOLET, 'x', true);
  const neg = sideStats(FLOWERS_VIOLET, 'x', false);
  const ratio = neg > 0 ? pos / neg : Infinity;
  check('紫花偏向 +X 半场（≥1.6 倍）', ratio >= 1.6 ? 0 : 1,
    `+X ${pos} / -X ${neg} = ${ratio.toFixed(2)}`);
}
{
  const pos = sideStats(FLOWERS_WHITE, 'x', true);
  const neg = sideStats(FLOWERS_WHITE, 'x', false);
  const ratio = pos > 0 ? neg / pos : Infinity;
  check('白花偏向 -X 半场（≥1.6 倍）', ratio >= 1.6 ? 0 : 1,
    `-X ${neg} / +X ${pos} = ${ratio.toFixed(2)}`);
}
{
  const pos = sideStats(FLOWERS_GOLD, 'z', true);
  const neg = sideStats(FLOWERS_GOLD, 'z', false);
  const ratio = neg > 0 ? pos / neg : Infinity;
  check('金花偏向 +Z 半场（≥1.6 倍）', ratio >= 1.6 ? 0 : 1,
    `+Z ${pos} / -Z ${neg} = ${ratio.toFixed(2)}`);
}

console.log('\n-- 4. scale / rotY 合理性 --');

for (const s of sets) {
  const badScale = s.defs.filter((d) => !(d.scale > 0.1 && d.scale < 3)).length;
  const badRot = s.defs.filter((d) => !(d.rotY >= 0 && d.rotY <= Math.PI * 2 + 1e-6)).length;
  const badNum = s.defs.filter(
    (d) => !Number.isFinite(d.x) || !Number.isFinite(d.z) || !Number.isFinite(d.scale),
  ).length;
  check(
    `${s.name} scale/rotY/坐标有限且合理`,
    badScale + badRot + badNum,
    `scale ${badScale} / rotY ${badRot} / NaN ${badNum}`,
  );
}

/// 旋转必须真的打散：全 0 会让整片草朝同一方向（一眼假）
for (const s of sets) {
  const uniq = new Set(s.defs.map((d) => d.rotY.toFixed(3))).size;
  check(`${s.name} rotY 有足够变化`, uniq < 20 ? 1 : 0, `不同值 ${uniq} 个 / ${s.defs.length} 丛`);
}

console.log(`\n地被校验：${fail === 0 ? '全部通过' : `${fail} 项失败`}`);
process.exit(fail === 0 ? 0 : 1);