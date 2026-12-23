/**
 * 树木布局校验（纯逻辑）。
 *
 * 与 tools/probe-layout.ts 同样的原则：直接 import 产品代码，
 * 不为测试重写一遍生成逻辑 —— 重写过的测不到真问题。
 */
import {
  TREES, LEVEL_BOXES, overlapsRoad, ARENA_SIZE, TREE_MIN_GAP, TREE_CLEARINGS,
  CROSSROAD_CLEARING, FLAT_ZONES, distanceToTrail,
} from '../src/game/infrastructure/data/levelLayout.ts';

const H = ARENA_SIZE / 2;
let fail = 0;
const check = (name: string, bad: number, detail = '') => {
  const ok = bad === 0;
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? '：' + detail : ''}`);
};

console.log('=== 树木布局校验 ===');
console.log(`树总数 ${TREES.length}`);

const by = { pine: 0, broadleaf: 0, birch: 0, bamboo: 0, willow: 0 };
for (const t of TREES) by[t.species]++;
console.log(`分布 松树 ${by.pine} / 阔叶 ${by.broadleaf} / 白桦 ${by.birch} / 竹丛 ${by.bamboo} / 垂柳 ${by.willow}`);
console.log(
  `  垂柳: ${TREES.filter((t) => t.species === 'willow').map((t) => `(${t.x},${t.z})`).join(' ') || '无'}`,
);
console.log(
  `  海棠: ${TREES.filter((t) => t.blossom === 2).map((t) => `(${t.x},${t.z})`).join(' ') || '无'}`,
);

/**
 * 树种间距不变量：白桦必须与阔叶同间距。
 *
 * 白桦是"撒点之后替换物种"实现的（见 levelLayout 的 sin-hash 替换），
 * 替换本身不改变任何接受/拒绝对 — 前提是两者的 MIN_GAP 相等。
 * 一旦有人只改其中一个值，随机流会整体错位、森林重排，
 * 所有验收机位的构图作废。这条断言就是那个前提的哨兵。
 */
check(
  '白桦与阔叶同间距（随机流不变量）',
  TREE_MIN_GAP.birch === TREE_MIN_GAP.broadleaf ? 0 : 1,
  `birch=${TREE_MIN_GAP.birch} broadleaf=${TREE_MIN_GAP.broadleaf}`,
);

// 1. 不压路
check('不压路面', TREES.filter((t) => overlapsRoad(t.x, t.z, t.trunkR, t.trunkR, 0.6)).length);

// 2. 不压建筑/掩体/围墙
const hitBox = TREES.filter((t) =>
  LEVEL_BOXES.some(
    (b) => Math.abs(t.x - b.x) < b.hx + t.trunkR && Math.abs(t.z - b.z) < b.hz + t.trunkR,
  ),
);
check('不与任何盒体相交', hitBox.length, hitBox.slice(0, 3).map((t) => `(${t.x.toFixed(1)},${t.z.toFixed(1)})`).join(' '));

// 3. 出生通道
check('不堵出生通道', TREES.filter((t) => Math.abs(t.x) < 6 && t.z > 6 && t.z < 33).length);

// 4. 场地边界
check('不越界', TREES.filter((t) => Math.abs(t.x) > H - 2 || Math.abs(t.z) > H - 2).length);

// 5. 最小间距（两棵树不能长在一起）
/**
 * 判据从产品读（TREE_MIN_GAP），不再手抄 2.6 —— 上一版手抄值
 * 把 broadleaf 的合法间距 2.2 报成"过密"，属于基线过期误报。
 *
 * 检查规则改成**逐对取双方要求的较大值**（与撒点循环的接受判据
 * 完全一致）。旧写法是"全局取最小间距"：竹丛（2.6m）加入后会把
 * 全局下限拉到 2.6，等于顺手放松了松树对（3.6）的断言 ——
 * 放松基线正是这类"共用一个下限"写法最容易埋的洞。
 */
let close = 0;
let worstPair = '';
for (let i = 0; i < TREES.length; i++) {
  for (let j = i + 1; j < TREES.length; j++) {
    const gap = Math.max(TREE_MIN_GAP[TREES[i].species], TREE_MIN_GAP[TREES[j].species]);
    const d = Math.hypot(TREES[i].x - TREES[j].x, TREES[i].z - TREES[j].z);
    if (d < gap - 1e-9) {
      close++;
      if (!worstPair) worstPair = `${TREES[i].species}/${TREES[j].species} ${d.toFixed(2)}<${gap}`;
    }
  }
}
check('无过密树对（逐对按双方较大间距）', close, worstPair);

/**
 * 5b. 定植树（蓝花楹 / 行道树）的自洽性。
 *
 * `planted` 树是手写坐标 + "与既有树冲突就放弃"的产出（见
 * plantStreetTree）。两条结构断言：
 * - 留下的每一棵与**任何**树的距离 ≥ 双方间距要求的较大值
 *   （这正是培育规则本身，违反说明规则被绕过）；
 * - 南北主路两侧的列都真的有树（西列白桦 / 东列阔叶），
 *   否则"街道两旁有树"名存实亡 —— 全部被挤掉也是合法输出，
 *   但那说明坐标表需要重排。
 */
const planted = TREES.filter((t) => t.planted);
console.log(`定植树 ${planted.length} 棵（蓝花楹 5 + 行道树 + 竹丛）`);
check('定植树数量 ≥ 12', planted.length >= 12 ? 0 : 1);
let plantedClose = 0;
for (const p of planted) {
  for (const t of TREES) {
    if (t === p) continue;
    const gap = Math.max(TREE_MIN_GAP[p.species], TREE_MIN_GAP[t.species]);
    if (Math.hypot(p.x - t.x, p.z - t.z) < gap - 1e-9) plantedClose++;
  }
}
check('定植树与所有树满足双方间距', plantedClose);
const westRow = planted.filter((t) => Math.abs(t.x + 6.3) < 0.01);
const eastRow = planted.filter((t) => Math.abs(t.x - 6.3) < 0.01);
console.log(`  主路西列 ${westRow.length} 棵 / 东列 ${eastRow.length} 棵`);
check('西列（白桦）≥ 5 棵', westRow.length >= 5 ? 0 : 1);
check('东列（阔叶）≥ 3 棵', eastRow.length >= 3 ? 0 : 1);

/**
 * 5c. 竹林（用户："你要加竹林"）。
 *
 * 这四条钉的是"竹林"这个词的全部含义：
 * - **成片**：少于 25 丛就是"路边几根竹子"，不是竹林；
 * - **沿北径**：竹丛必须贴着北径两侧（定植逻辑本身如此），
 *   偏离说明坐标算错了方向（法向/切线写反是这类代码的常见错）；
 * - **不长在堆场里**：北侧堆场是混凝土场地，竹丛从它北缘之外起；
 * - **全部 planted**：竹不进随机流是"森林布局不作废"的前提，
 *   一旦有人把它接进撒点循环，这条立刻红。
 */
/**
 * 竹丛成片（≥ 25 丛）。
 *
 * 两片竹海都挂在土径上（北径 + 南径），所以判据是"离**任意**一条
 * 土径 ≤ 16m"，而不是钉死某一条 —— 钉死北径的话，下次加第三片
 * 竹林就会被这条断言误伤，而它想防的其实只是"竹子乱撒到全场"。
 */
const bamboo = TREES.filter((t) => t.species === 'bamboo');
check('竹丛成片（≥ 25 丛）', bamboo.length >= 25 ? 0 : 1, `${bamboo.length} 丛`);
check('竹丛全部标记 planted（不进随机流）', bamboo.every((t) => t.planted) ? 0 : 1);
const farTrail = bamboo.filter((t) => distanceToTrail(t.x, t.z) > 16).length;
check('竹丛都贴在土径两侧 16m 内', farTrail, `最远 ${Math.max(0, ...bamboo.map((t) => distanceToTrail(t.x, t.z))).toFixed(1)}m`);
const yard = FLAT_ZONES[0];
const inYard = bamboo.filter(
  (t) => Math.abs(t.x - yard.cx) < yard.width / 2 && Math.abs(t.z - yard.cz) < yard.depth / 2,
).length;
check(`竹丛不长进「${yard.name}」`, inYard, `${inYard} 丛`);

// 6. 密度合理性（太多会掉帧，太少不像林子）
/**
 * 区间**按 ARENA_SIZE 推导**，不写死个数。
 *
 * 旧写法是 `250~1400`，那是 210m（44100 m²）时代的绝对数：地图扩到
 * 300m 后树本来就该更多（撒点次数随面积 ×2.04），写死的上限会把
 * 一次正确的改动报成 FAIL —— 这正是本项目反复踩的"基线过期误报"，
 * 和当年手抄 TREE_MIN_GAP=2.6 是同一类错误。
 *
 * 换算依据：210m 时实测约 1150 棵 ≈ 每 1000 m² 有 26 棵。
 * 下界 14（再稀就不像林子、玩家会抱怨"纸片森林"），
 * 上界 46（再密实例数与阴影 pass 的开销开始失控）。
 */
const perK = TREES.length / (ARENA_SIZE * ARENA_SIZE / 1000);
const count = TREES.length;
const densityOk = perK >= 14 && perK <= 46;
console.log(
  `${densityOk ? '  ok  ' : '  FAIL'}  树密度每 1000m² 在 14~46 之间：` +
    `${count} 棵 / ${ARENA_SIZE}m 方 → ${perK.toFixed(1)}`,
);
if (!densityOk) fail++;

// 7. 覆盖度：四个象限都应分到树（避免全挤在一个角落）
const quad = [0, 0, 0, 0];
for (const t of TREES) quad[(t.x > 0 ? 1 : 0) + (t.z > 0 ? 2 : 0)]++;
const quadOk = quad.every((q) => q >= 4);
console.log(`${quadOk ? '  ok  ' : '  FAIL'}  四象限分布 ${quad.join(' / ')}（每象限 ≥4）`);
if (!quadOk) fail++;

/**
 * 8. 相机机位净空（这条是踩坑后补的，别删）。
 *
 * `doors` 机位曾有一棵松树长在相机正前 1.84m 处，树冠直接把画面填满：
 * 平均色 rgb(17,42,44) 深绿、亮度 p50 从 123 掉到 31。
 * 当时误判成"后处理把画面压暗了"，查了两轮色彩空间才排到植被。
 *
 * 机位是验收基准，必须保证拍出来的图能用来判断**其他**问题。
 * 树冠半径上限 ~2.0m，这里留 3.0m。
 */
const CAMS: Array<[string, number, number]> = [
  ['spawn', 0, 30],
  ['crossroad', 0, 22],
  ['building', -2, 12],
  ['doors', -30, -8],
  ['sun', 0, 20],
];
let camHit = 0;
for (const [name, cx, cz] of CAMS) {
  let nearest = Infinity;
  for (const t of TREES) {
    const d = Math.hypot(t.x - cx, t.z - cz);
    if (d < nearest) nearest = d;
  }
  const ok = nearest >= 3.0;
  if (!ok) {
    console.log(`  FAIL  机位 ${name} 被树贴脸：最近 ${nearest.toFixed(2)}m（需 ≥3.0m）`);
    camHit++;
  }
}
if (camHit === 0) console.log(`  ok    五个截图机位 3m 内无树`);
fail += camHit;

/**
 * 9. 林间空地必须真的是空的（用户："有些地方树太多看不见"）。
 *
 * 空地是"有草没有树"的林窗，是玩家在林子里的参照点与视线出口。
 * 判据从产品读（TREE_CLEARINGS），不手抄坐标 —— 手抄的基线
 * 上次就过期过（TREE_MIN_GAP 写死 2.6 那次）。
 *
 * **唯一的例外是路口那块地**：它当初就是"我准备放一个大的海棠树"
 * 开的天窗（见 CROSSROAD_CLEARING 注释），用户这轮说"可以加海棠树了"。
 * 例外必须是**精确的一棵**：圆心里那棵海棠（blossom=2、planted），
 * 别的树仍然不许进来 —— 否则"天窗"会一点点被随机树填满。
 */
let clearingHit = 0;
for (const c of TREE_CLEARINGS) {
  const inside = TREES.filter((t) => Math.hypot(t.x - c.x, t.z - c.z) < c.r);
  const isCrabapple = (t: (typeof TREES)[number]) => t.planted === true && t.blossom === 2;
  const unexpected = c === CROSSROAD_CLEARING ? inside.filter((t) => !isCrabapple(t)) : inside;
  if (unexpected.length > 0) {
    console.log(
      `  FAIL  空地「${c.note}」里有 ${unexpected.length} 棵不该有的树（应完全空出 r=${c.r}m）`,
    );
    clearingHit++;
  }
}
if (clearingHit === 0) {
  console.log(`  ok    ${TREE_CLEARINGS.length} 块林间空地无杂树（路口只留海棠主角）`);
}
fail += clearingHit;

/**
 * 9b. 海棠（用户："可以加海棠树了"）。
 *
 * 路口那棵是这块空地的**存在理由**，必须真的种上；
 * 其余几棵是配角，只要求"路口之外还有海棠"（≥ 2 棵），
 * 不钉死数量 —— 数量会随净空判定变，钉死就是给下次改动埋雷。
 */
const crab = TREES.filter((t) => t.blossom === 2);
check('海棠已种上（≥ 2 棵）', crab.length >= 2 ? 0 : 1, `${crab.length} 棵`);
const inClearing = crab.filter((t) => Math.hypot(t.x - CROSSROAD_CLEARING.x, t.z - CROSSROAD_CLEARING.z) < 1.5);
check('路口空地正中那棵大海棠在位', inClearing.length === 1 ? 0 : 1, `${inClearing.length} 棵`);
check(
  '海棠是全场最高的树（"大的海棠树"）',
  crab.length > 0 && Math.max(...crab.map((t) => t.scale)) >= 1.4 ? 0 : 1,
  `最高 scale ${crab.length ? Math.max(...crab.map((t) => t.scale)).toFixed(2) : '-'}`,
);

const xs = TREES.map((t) => t.x);
const zs = TREES.map((t) => t.z);
console.log(
  `\nx 范围 ${Math.min(...xs).toFixed(1)} ~ ${Math.max(...xs).toFixed(1)}` +
    `   z 范围 ${Math.min(...zs).toFixed(1)} ~ ${Math.max(...zs).toFixed(1)}`,
);

console.log(`\n${fail === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${fail} 项)`}`);
process.exit(fail === 0 ? 0 : 1);