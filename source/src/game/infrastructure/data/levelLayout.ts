/**
 * 关卡布局数据（基础设施 · data 层）。
 *
 * 关键设计：视觉（SceneManager）与碰撞（PhysicsWorld）共用这一份数据，
 * 从源头杜绝"看到的墙和撞到的墙不一致"（风险文档 §3：一致且可验证的规则）。
 *
 * 坐标系约定：1 单位 = 1 米（MVP 文档 §4.3）；y 轴向上，几何以中心定位。
 * 后续接入真实 GLB 时，用 AssetManager/ModelAdapter 按 id 替换视觉，
 * 本文件的碰撞数据（colliders）保持不变。
 *
 * 阶段 3.5 变更：
 * - 道路升为布局的一等公民（ROAD_BANDS），建筑与掩体的位置必须避开路面。
 *   校验见 tools/probe-layout.ts（node tools/run.mjs layout），不靠肉眼。
 * - 建筑支持多门（doors 数组），每栋 2~3 个出入口，避免只有一条进出路线。
 */

export type BoxKind = 'building' | 'crate' | 'metal' | 'wall' | 'barrier' | 'tower';

/**
 * 碰撞/视觉盒体。
 * 门洞与窗洞不用 CSG 挖洞（成本高、易出错），而是拆成若干实心盒体拼接 ——
 * 墙体（左段 + 右段）、门楣（上方横梁），这也是关卡设计的常规做法。
 */
export interface BoxDef {
  /** 中心坐标（米） */
  x: number;
  y: number;
  z: number;
  /** 半尺寸（half-extents），Rapier cuboid 直接用半尺寸 */
  hx: number;
  hy: number;
  hz: number;
  kind: BoxKind;
  /**
   * 外形提示：视觉层据此选材质/贴图风格（碰撞无影响）。
   * `trim` = 白色线脚（窗套/门套/檐口/勒脚/栏杆，纯视觉）；
   * `lamp` = 门头壁灯（黄昏自发光）。
   */
  variant?: 'wall' | 'roof' | 'doorFrame' | 'windowSill' | 'concrete' | 'ladder' | 'trim' | 'lamp';
  /**
   * 可选色调（sRGB 0xRRGGBB）。同 variant 的盒体按 tint 分桶合并 ——
   * 不填 = 跟随该 variant 的默认色。
   *
   * 引入动机：整片基地共用一桶墙材质时，所有房子是同一身"橄榄米色砌块"，
   * 用户原话"房屋颜色很难看"。每栋楼/每段围栏带自己的墙色与瓦色之后，
   * 村落才有"这栋奶白、那栋灰蓝"的辨识度（见 SceneManager 的分桶逻辑）。
   */
  tint?: number;
  /** 是否投射/接收阴影（静态大件开启） */
  shadow?: boolean;
  /**
   * 攀爬介质（CS2 式梯子）。true = **不生成碰撞体**，玩家靠
   * `LADDERS` 区域触发攀爬；几何（梯柱/横档）只是视觉。
   * 这是"楼梯碰撞体积太大、必须跳才能上"的终极解法：
   * 梯子上没有碰撞，也就没有"顶脚"；上楼 = 自动滑到踏板顶。
   */
  climb?: boolean;
  /**
   * true = 纯视觉盒（无碰撞）。用于窗户玻璃：洞口是真的挖穿
   * （能看到室内），玻璃只是反光贴片 —— 给玻璃做碰撞等于给整面
   * 采光墙糊一层透明墙，玩家在屋里会被一块"看不见的板"挡住。
   */
  visual?: boolean;
}

/**
 * 一架梯子的攀爬区域（世界坐标）。布局生成、玩家控制器、物理共用。
 *
 * CS2 式：碰到梯子按前进就上、按后退就下；**踩空掉进洞口也会被捕获**
 * （捕获区间向下放 0.3m），所以洞口不需要护栏。
 *
 * bottomY / topY 是两层的**踏面高度**（楼板顶面），不是板心 ——
 * 出梯瞬间脚必须正好落在踏面上，差 SLAB_T/2 就会出现"出梯悬空 6cm
 * 再吧嗒落地"。
 */
export interface LadderZone {
  x: number;
  z: number;
  hx: number;
  hz: number;
  /** 捕获下界（= 下层踏面 − 0.3，坠落途中也能抓住） */
  y0: number;
  /** 捕获上界（= 上层踏面 + 0.55，出梯后还能再爬一点站上平台） */
  y1: number;
  /** 下层踏面 */
  bottomY: number;
  /** 上层踏面 */
  topY: number;
  /** 出梯方向（朝房间内侧，避免出梯面贴墙） */
  dirX: number;
  dirZ: number;
  /** 爬到顶后自动站上的落点（楼板实面，越过洞口边缘 0.45m） */
  exitX: number;
  exitZ: number;
  /** 归属建筑名（诊断用） */
  building: string;
}

/**
 * 场地边长（米）。
 *
 * 历史：48 → 72 → 96 → 120 → 150 → **210**。
 *
 * 72 时代场地 5184 m²，容纳 5 栋单层小屋刚好。但用户要求
 * "把房屋建成楼房 + 再建一个教堂 + 植被更密"，三件事都要地。
 * 96→120 是"楼房+教堂+分区"；120→150 是"扩大的部分不用房屋，
 * 直接用植被和树木"。
 *
 * **210 → 300**（44100 → 90000 m²，面积 ×2.041）是用户要求
 * "扩大面积"，直接动机是**标准 105×68 足球场在 210m 里放不下**：
 * 圈定位在西南角，离西围墙只有 34m，而 11 人制半场宽就要 52.5m。
 *
 * 与 150→210 同一套做法：**中心区（房区矩形、出生点、主路、东西路、
 * 教堂、仓库、球场以外的既有建筑）绝对坐标一律不动**，只把四边各推
 * 45m，多出来的 45900 m² 全部是外围森林 + 山丘 + 那块标准球场。
 * 南北主路与东西路本来就是贯穿式主轴，场地变大后自动长到新边界，
 * 正是想要的"路通向远方"。
 *
 * 三处必须随面积同步缩放的量（改了 ARENA_SIZE 一定要一起看）：
 * 1. 撒点尝试次数（树 ATTEMPTS / 地被 count）—— 它们是**绝对个数**，
 *    不跟着 ARENA_SIZE 走，密度会腰斩（见 generateTrees 注释）。
 *    本轮 ×2.041。
 * 2. 物理 trimesh 段数 N —— 固定 90 段在 210m 上是 2.33m 网格，
 *    对 7m 波长的起伏只剩 3 点采样，脚会踩到"看不见的坑"。
 *    这里按 `ARENA_SIZE / 1.67` 自动算，随边长走 ✓ 不用手改。
 * 3. 阴影相机正交盒 + bias —— bias 与 texel 尺寸成正比，box 变宽
 *    texel 就变大，沿用旧 bias 会漏光/起条纹。
 *
 * **性能是本轮的已知代价**：地被从 6.5 万丛涨到 13.3 万丛，
 * 每帧三角形会从约 924 万涨到约 1800 万。所以配套做了
 * `GroundCoverField` 的**空间分块 + 距离/视锥剔除**——
 * 远处草丛不再提交实例。密度是地景成立的前提（用户选择"密度不变"），
 * 可协商的是"每帧画多少"，这一刀切在距离上而不是切在密度上。
 */
export const ARENA_SIZE = 300;

/** 场地半边长 */
const HALF = ARENA_SIZE / 2;

/** 围墙参数：边界围墙已移除（用户要求），场地由森林环带围合。 */

/**
 * 玩家出生点（南侧开阔区，正对南北主路，面向基地）。
 *
 * 声明位置必须在 `generateTrees` 之前 —— 树撒点的分区判据（townDist）
 * 以此为房区原点，而 TREES 在模块加载期就求值。
 */
export const PLAYER_SPAWN = { x: 0, y: 1, z: 30 };

// ============================================================
// 地形：分区与山丘
// ============================================================

/**
 * 房区半径。距离出生点(0,30) 不超过该值的区域是"房区"：
 * 强制平地（terrainHeight = 0），所有建筑必须整体落在里面，
 * 地被稀疏、树木只允许庭院点缀。
 */
export const TOWN_RADIUS = 58;

/**
 * 小山丘（山堡）。森林带的骨架 —— 用户原话"不能全是平地，得有小山堡"。
 *
 * ## 三条选址铁律
 *
 * 1. **全部在房区外**。任何一座都不能进入 TOWN_RADIUS，
 *    否则建筑要按坡地基础处理（当前建筑全部假设地基水平 y=0）。
 *    判据：山脚半径 = amp × σ × 2.4（高斯降到 4% 处），
 *    山脚到最近建筑边缘 ≥ 6m。
 * 2. **不能盖住道路**。道路强制平地 —— 坡着修路不是这个 MVP 的事，
 *    而且路是布局的一等公民（阶段 3.5 铁律），山丘让路不让。
 * 3. **山脚贴场地边**。森林环抱北/西/东三侧，丘也在这一环上，
 *    从房区望出去是"远处起了丘、丘上长满树"的层次。
 */
export interface HillDef {
  cx: number;
  cz: number;
  /** 峰值高度（米） */
  amp: number;
  /** 高斯标准差（米）。amp×σ×2.4 ≈ 山脚半径 */
  sigma: number;
}

export const HILLS: HillDef[] = [
  /**
   * 选址是一个**夹逼区**（第一轮三版位置全部被 probe 打回）：
   * - 离开道路/建筑/堆场台地过渡带（否则峰被削平）；
   * - outsideTown ≥ 10（房区遮罩过渡带外，否则坡进房区，分区 FAIL）；
   * - edge ≤ 52（围墙压平带外沿，否则山脚撞进墙带，两个梯度叠加
   *   出 51° 陡坡 —— 位置 (-44,-54.7)，probe 坡度断言抓到）。
   *
   * 坡度峰值 amp·0.858/σ（主山 ≈29°）低于 maxSlopeClimbAngle(50°)，可走。
   *
   * ## 150 → 210 的重排
   *
   * 旧六座（旧三座）山心在 ±52 一带，那是 150 场地"贴着围墙"的位置。
   * 场地推到 ±105 之后它们变成**场地中部的土包**，把新扩出来的
   * 60m 环带切成两半，而且山脚离房区只有几米，过渡梯度叠加后
   * 最大坡度冲到 41°（probe 实测）。
   *
   * 现在按"山心半径 ≈ 房区矩形外 30~40m、山脚刚好伸到 ±95 压平带"
   * 重排成 360° 环形，房区落在谷地中央。六座山心 |x| 或 |z| 全部
   * 落在 60~80，即：
   * - 山脚（2.4σ）最远到 103，由 edge 压平带自然收掉山麓；
   * - 山脚离房区矩形 ≥ 34m（≥ 山脚半径 + 12m 房区过渡），不叠加；
   * - 离道路中线 ≥ 32m，主路/东西路是贯穿式主轴，不会被山劈。
   *
   * 结论：**"小山堡"要体量不要海拔**，amp≤6.5 / σ≥9.5 ⇒
   * 固有坡 0.858·amp/σ ≤ 26°，给遮罩梯度留 19° 余量。
   */
  /// 西北主山：林海尽头最高的一道天际线（房区西北角之外）
  { cx: -64, cz: -66, amp: 6.5, sigma: 12 },
  /// 东北丘：与主山隔出主路北出口的谷口
  { cx: 60, cz: -66, amp: 5.5, sigma: 11 },
  /// 西丘：向西走的收束点（东西路北侧）
  { cx: -78, cz: -24, amp: 4.6, sigma: 10 },
  /// 东丘：东侧林海的坡地
  { cx: 80, cz: -20, amp: 4.2, sigma: 9.5 },
  /*
   * 西南丘 —— **本轮删除，位置让给足球场**。
   *
   * 用户圈定的建场点正压在这座山（原 (-78, 70)）上，而球场要一整块
   * 平到边线的草皮：台地一压，山就没了（probe-layout 的"每座山中心
   * 必须保住声明高度"当场判死）。
   *
   * 试过把山迁走（(-72,26) / (60,40) / (45,45) 三个候选），全部被
   * probe-layout 打回：前两个与既有山丘或西径的压平带叠加出 48°~58°
   * 陡坡，第三个落在房区压平遮罩里根本起不了坡。**六座山的环形布局
   * 已经没有第六座的空位**，而"圈住的地方建球场"是明确要求 ——
   * 所以让场地取代这座山，而不是把山塞进不该塞的地方。
   *
   * 剩下五座山仍在：西北主山 / 东北丘（隔出主路北出口谷口）、
   * 西丘 / 东丘（东西两向的收束点）、东南丘（出生点背后的林坡）。
   * 场地本身在西南留下的是一整块平地 + 一圈树，从南往西看仍然有层次。
   */
  /// 东南丘：出生点背后东南方向的林坡（让南望也有层次）
  { cx: 78, cz: 66, amp: 4.2, sigma: 9.5 },
  /**
   * ---- 本轮随地图 210→300 新增的三座外环山 ----
   *
   * 扩出来的 45900 m² 如果只是平地 + 树，从中心望出去会看到
   * "地平线突然变平"的一条带 —— 山丘环形包围谷地的结构必须
   * 跟着长到新边界，否则"房区在山谷里"这件事不成立。
   *
   * 选址约束（与既有六座的同一套）：山心离既有山 ≥ 3σ（避免叠加成
   * 超宽山体）、离道路/建筑台地 ≥ 山脚半径 + 12m、山脚最远伸到
   * 新压平带附近。三座分别封住**东南、西南、东**三个原本敞口的方向。
   */
  { cx: 120, cz: 110, amp: 5.2, sigma: 12 },
  { cx: -125, cz: -110, amp: 5.6, sigma: 13 },
  { cx: 130, cz: -95, amp: 4.6, sigma: 11 },
];

/**
 * 人工平整的台地矩形（堆场等）。
 *
 * 混凝土路障是平底盒体，搁在 ±2m 的坡面上会一角悬空或大半个埋进土里。
 * 与其把山挪走（北侧本来就需要山体做天际线终点），不如像真实基地那样
 * **把堆场挖平** —— 北部山脚的一片平整堆场反而更有"人工设施"感。
 */
export const FLAT_ZONES: Array<{ name: string; cx: number; cz: number; width: number; depth: number }> = [
  /// 北侧堆场（仓库正前方）
  { name: '北侧堆场', cx: -6, cz: -57, width: 44, depth: 14 },
  /// 东侧堆场（东北丘以南，台地边缘正好接山脚起坡处）
  { name: '东侧堆场', cx: 44, cz: -15, width: 14, depth: 34 },
  /**
   * 足球场台地。比草皮每边多出 8m：球场要一整块平到边线的草皮，
   * 而 FLAT_ZONES 的外沿还有 10m 高斯过渡（bandMask(d, 0, 10)），
   * 只压到线宽的话，边线外就是起坡的土，球门区会歪在一边。
   *
   * 中心必须与 `FOOTBALL_PITCH` 一致（probe-football 会断言两者
   * 偏差 < 1m —— 台地和球场各走一套坐标，就是"球场建在山坡上"）。
   */
  { name: '足球场', cx: -86, cz: 92, width: 121, depth: 84 },
];

/**
 * 足球场几何（用户圈在地图西南角那块林地/坡地）。
 *
 * ## 尺寸演进：60×42 → 标准 105×68
 *
 * 第一版只能做 60×42，因为当时地图是 210m：圈定位离西围墙只有 34m，
 * 而 11 人制半场宽就要 34m，**怎么摆都会顶到围墙外**。
 * 用户随后要求"扩大面积"，地图扩到 300m，标准场就放得下了 ——
 * 所以现在就是 **FIFA 推荐的 105×68**，球门也换成标准 7.32×2.44。
 *
 * 中心取 (-86, 92) 而不是圈心 (-71, 73)：105m 长以圈心摆会顶到
 * 生活楼院墙（x -49.5~-32.5）与新边界，往西南挪到当前位置后
 * 四面都留出缓冲区，且仍然在用户圈的那片区域里。
 *
 * ## 与"不要有房屋"的对应
 *
 * 判据写死在 `insidePitch`：场地矩形（含 apron）内不允许任何
 * building / wall 盒体与树，`probe-football` 每次验收都会复查 ——
 * 以后谁往这里塞房子或让竹林长过来，都会被当场拦下。
 */
export const FOOTBALL_PITCH = {
  cx: -86,
  cz: 92,
  /**
   * 草皮长（沿 X）与宽（沿 Z），米 —— **标准 11 人制 105×68**。
   *
   * 上一版是 60×42，不是我想缩水，而是 210m 场地里放不下：
   * 圈定位离西围墙只有 34m，而半场宽就要 34m。本轮把地图扩到
   * 300m 之后，这块地放得下了（占地区 x -138.5~-33.5 / z 58~126，
   * 距新边界 ±150 最短还有 7.5m）。
   */
  length: 105,
  width: 68,
  /** 球门内宽 / 横梁高度，米（7.32×2.44 = FIFA 标准球门） */
  goalW: 7.32,
  goalH: 2.44,
  /** 边线/球门线相对草皮网格边缘的内缩距离（米）：避免白线被网格边缘裁半 */
  lineInset: 0.6,
  /** 场地外的清场缓冲带（树、地被、建筑都退到这个距离之外） */
  apron: 8,
} as const;

/**
 * 点是否落在足球场矩形内（含外扩 pad）。
 *
 * 导出给撒点判据、地被判据与探针共用 —— 球场的边界只能有一套坐标，
 * 与道路/建筑同一铁律。
 */
export function insidePitch(x: number, z: number, pad = 0): boolean {
  const p = FOOTBALL_PITCH;
  return (
    Math.abs(x - p.cx) <= p.length / 2 + pad &&
    Math.abs(z - p.cz) <= p.width / 2 + pad
  );
}

/** 高斯求和（未遮罩的地形本体）。 */
function hillHeight(x: number, z: number): number {
  let h = 0;
  for (const hill of HILLS) {
    const dx = x - hill.cx;
    const dz = z - hill.cz;
    const s2 = 2 * hill.sigma * hill.sigma;
    h += hill.amp * Math.exp(-(dx * dx + dz * dz) / s2);
  }
  return h;
}

/** 1 维 smoothstep：t ≤ 0 → 0，t ≥ 1 → 1。 */
function sstep(t: number): number {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/**
 * 带内压平遮罩：到带边缘距离 ≤ inner 时返回 1（完全压平），
 * ≥ inner + falloff 返回 0（不受影响），中间 smoothstep 过渡。
 */
function bandMask(d: number, inner: number, falloff: number): number {
  return 1 - sstep((d - inner) / falloff);
}

// ============================================================
// 地表起伏（"崎岖"）
// ============================================================

/**
 * 确定性哈希：整数格点 → 0~1。
 *
 * 全部走 Math.imul（32 位整数乘法）。用普通 `* ` 会溢出成浮点、
 * 低位被舍入掉，同一格在不同机器上算出不同值 —— 布局就不再可复现。
 */
function hashCell(ix: number, iz: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 值噪声（双线性 + smoothstep）。返回 0~1。 */
function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  /// smoothstep 插值：线性插值会在格子边界留下折痕，坡面上一眼看出网格
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hashCell(ix, iz);
  const b = hashCell(ix + 1, iz);
  const c = hashCell(ix, iz + 1);
  const d = hashCell(ix + 1, iz + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

/**
 * 起伏振幅与波长（米）。**改这里就是改"崎岖程度"**。
 *
 * ## 为什么原来的地形不平，却"看起来平"
 *
 * 之前只有三座高斯山（σ≥9m，全在场地角落）。山丘之间是数学意义上的
 * 平面：玩家走进森林，脚下是一条完美的水平线，整片林地像铺在桌面上的毯子。
 * 山再高也救不了这个 —— 需要的是**脚下的地面不再是一张纸**。
 *
 * ## 三个倍频的分工
 *
 * - 34m / 0.60m：大起伏，"这片地在缓缓起落"
 * - 14m / 0.26m：中起伏，决定单个坡面的形状
 * -  7m / 0.09m：细节，让地面的轮廓线不光滑（只在近处可见）
 *
 * 叠加后最大 ±0.95m、典型 ±0.35m；坡度上界约
 * 0.60·2π/34 + 0.26·2π/14 + 0.09·2π/7 ≈ 0.31 → 17°。
 * 远低于角色控制器 50° 的爬升上限，也低于 probe 的 45° 断言。
 */
const RUGGED_OCTAVES: Array<{ wavelength: number; amp: number }> = [
  { wavelength: 34, amp: 0.60 },
  { wavelength: 14, amp: 0.26 },
  { wavelength: 7, amp: 0.09 },
];

/**
 * 房区内保留多少起伏（0 = 完全平）。
 *
 * 军事基地的操场是被压实的，但**街道不该是一块玻璃**：
 * 给 0.3 之后房区仍有 ±0.28m 的细微起伏，走起来能感到地面，
 * 又不会让摆在 y=0 的地基与箱子错位（probe 的房区起伏上限是 0.6m）。
 */
const TOWN_RUGGED_KEEP = 0.3;

function ruggedHeight(x: number, z: number): number {
  let h = 0;
  for (const o of RUGGED_OCTAVES) {
    /// 值噪声是 0~1，减 0.5 变成有符号；直接加会把整片地面整体抬高半个振幅
    h += (valueNoise(x / o.wavelength, z / o.wavelength) - 0.5) * 2 * o.amp;
  }
  return h;
}

/**
 * 世界坐标下的地面高度（米）。渲染、物理、植被撒点**共用这一个函数** ——
 * 与"视觉与碰撞同源"的项目铁律一致：踩到的地形就是看到的地形。
 *
 * ## 组成 = 高斯山丘 × (1 − 压平遮罩)
 *
 * 压平遮罩取以下三者的最大值（任一命中即该处强制平地）：
 * 1. **道路带**：每条 `ROAD_BANDS` 边缘内 1.5m 全平、向外 5m 过渡
 *    （泛化自旧的「主路 |x| ≤ 8、东西路 |z−12| ≤ 8」两条硬编码带，
 *    加路不再需要在这里抄一遍坐标）。路是布局的一等公民 ——
 *    坡着修路不是 MVP 的事。北丘中心恰好在 x=0，于是山被主路劈成
 *    两坡，路从鞍部穿过，这是有意为之的地貌（比"山整体偏在一边"
 *    更有目的感）。
 * 2. **建筑台地**：每栋建筑外轮廓扩 8m 的矩形全平，向外 8m 过渡。
 *    当前建筑全部假设地基水平（墙体/楼梯都是轴对齐盒），
 *    所以台地是**正确性要求**而不是美观选择 —— 断言见 probe-layout。
 * 3. **围墙边**：最外 10m 收坡到 0。围墙是一整条直盒、底边在 y=0，
 *    若墙脚地面隆起 4m，墙会被埋掉甚至低于地势，玩家从坡上直接
 *    "翻"出场地。压平后丘的余脉贴到墙根自然消失，像山麓伸进围墙。
 *
 * 注：函数引用了文件后段定义的 `BUILDING_FOOTPRINTS`。安全性依赖
 * 模块加载顺序 —— 本函数最早的调用发生在 TREES 生成（体量清单之后）。
 */
export function terrainHeight(x: number, z: number): number {
  /** 硬压平遮罩（1 = 完全平）：道路、建筑台地、堆场、林区道具、场地边带 */
  /**
   * 道路带：循环 `ROAD_BANDS`（本函数最早的调用发生在
   * `generateTrees`，那时 ROAD_BANDS 已初始化，模块顺序安全）。
   *
   * 判据用「到道路矩形的欧氏距离」而不是逐轴 max：
   * 道路端头因此得到圆形过渡（像一块石子路尽头的小空地），
   * 而不是一条突兀的横向断面。
   */
  let mask = 0;
  for (const band of ROAD_BANDS) {
    const dx = Math.max(0, Math.abs(x - band.cx) - band.hx);
    const dz = Math.max(0, Math.abs(z - band.cz) - band.hz);
    const m = bandMask(Math.hypot(dx, dz), 1.5, 5);
    if (m > mask) mask = m;
    if (mask >= 1) return 0;
  }

  /**
   * 房区 = 整块平地（分区的定义性事实）。
   *
   * 用户要求"把房区和森林分开，得有小山堡"——分开的最直白形态就是
   * 房区一片坦途、出了房区界起山。山丘的选址虽然都在森林带，
   * 但高斯尾巴会伸进房区（北丘山脚跨过 z=−40），靠逐栋台地遮罩
   * 挡不住"任意位置"的房区空地。这里加一道**分区级遮罩**：
   * 房区内（outsideTown=0）全平，界外 12m 过渡把坡放出来。
   */
  /**
   * 房区遮罩（1 = 房区中心）。
   *
   * **不再参与 mask 的 max**：以前它把房区整块压成 0，山丘进不来，
   * 但连"轻微起伏"也一起关掉了，于是房区成了全场最假的一块平面。
   * 现在它只削弱起伏（乘 TOWN_RUGGED_KEEP），山丘仍然进不来。
   */
  const townMask = bandMask(outsideTown(x, z), 0, 12);

  for (const f of BUILDING_FOOTPRINTS) {
    // 点到矩形边界的欧氏距离（矩形内为 0）。
    // 不能用切比雪夫 max(dx,dz)：那会把过渡环扩成"方形"，
    // 方形角恰好捅进附近山腰 —— 台地过渡 + 丘坡两个梯度叠加，
    // 实测 (-39,-48) 处 57°（probe 的坡度断言抓到过）。
    const dx = Math.max(0, Math.abs(x - f.cx) - f.width / 2);
    const dz = Math.max(0, Math.abs(z - f.cz) - f.depth / 2);
    const d = Math.hypot(dx, dz);
    const m = bandMask(d, 4, 10);
    if (m > mask) mask = m;
    if (mask >= 1) return 0;
  }

  for (const fz of FLAT_ZONES) {
    const dx = Math.max(0, Math.abs(x - fz.cx) - fz.width / 2);
    const dz = Math.max(0, Math.abs(z - fz.cz) - fz.depth / 2);
    const d = Math.hypot(dx, dz);
    const m = bandMask(d, 0, 10);
    if (m > mask) mask = m;
    if (mask >= 1) return 0;
  }

  /**
   * 落地道具（混凝土路障、水井、院墙、菜畦栏）脚下的台地。
   *
   * 它们的 y 是**硬编码**的（路障底面正好落在 y=0），因为历史上
   * "平地"是全局事实。有了起伏之后，摆在林区/菜园边的道具会一半悬空
   * 一半埋进土里。与其改它们的 y（那会把盒体变成斜面，碰撞盒还是轴对齐的），
   * 不如像真实工地那样**在物件脚下压一小块平**。
   *
   * 只取非建筑盒体：建筑有自己更大的台地，重复叠加没有意义。
   */
  for (const p of PROP_PADS) {
    const dx = Math.max(0, Math.abs(x - p.x) - p.hx);
    const dz = Math.max(0, Math.abs(z - p.z) - p.hz);
    const m = bandMask(Math.hypot(dx, dz), 0.6, 3);
    if (m > mask) mask = m;
    if (mask >= 1) return 0;
  }

  // 围墙边压平
  const edge = Math.max(Math.abs(x), Math.abs(z));
  const mEdge = sstep((edge - (HALF - 10)) / 10);
  if (mEdge > mask) mask = mEdge;
  if (mask >= 1) return 0;

  /// 山丘在房区里仍然归零（房区内不能有山），起伏只削到 30%
  const hillK = 1 - Math.max(mask, townMask);
  const rugK = (1 - mask) * (1 - (1 - TOWN_RUGGED_KEEP) * townMask);
  return hillHeight(x, z) * hillK + ruggedHeight(x, z) * rugK;
}

// ============================================================
// 道路
// ============================================================

/**
 * 道路占位（半宽 + 带范围）。这是**布局约束的来源**：
 * 所有建筑与掩体的 AABB 不得与此处任一带相交。
 *
 * 动脉网 = 十字主轴 + 办公街区环线：
 * - 南北主路贯通全场（出生点引导线），东西路在 z=12 横穿；
 * - 北横街（z=−20）串起教堂北侧、仓库与东北主楼；
 * - 东环路（x=36）把北横街与东西路连起来。
 * 后两条是 5 米宽的服务街，与主轴一起把办公楼所在的街区围成环 ——
 * 玩家可以从主路任意一侧绕楼走一圈，而不是只能沿十字主轴折返。
 *
 * 数组顺序 = 交叉口归属的优先级（见 ROAD_SEGMENTS 的切分规则），
 * 新路一律追加在末尾。
 */
export interface RoadBand {
  id: string;
  /** 带中心 */
  cx: number;
  cz: number;
  /** 半宽（x 向） */
  hx: number;
  /** 半深（z 向） */
  hz: number;
}

export const ROAD_BANDS: RoadBand[] = [
  /**
   * 南北主路：宽 7 米，z −52..46。
   *
   * **不再贯通全场**（曾经 depth = ARENA_SIZE，两条主轴一路劈到地图边）。
   * 用户反馈"路网不合理"：柏油路顶着一条直线插进原始森林、直通屏幕外，
   * 没有任何一条真实林区道路长这样。现在路面在房区边缘收住，
   * 出界之后改由 `TRAILS`（土径）延续进林子 —— 铺装消失、小径变窄，
   * 既保留了"路通向远方"的动线，又不再像地图贴图上的两条直线。
   */
  { id: 'ns', cx: 0, cz: -3, hx: 3.5, hz: 49 },
  /// 东西路：宽 6 米，z 9..15，x −54..54（两端同样在林缘收住）
  { id: 'ew', cx: 0, cz: 12, hx: 54, hz: 3 },
  /**
   * 北横街：宽 4.6 米，z −22.3..−17.7，西起 x −46、东至 x 38.5。
   *
   * 选址夹在教堂中殿屋顶出檐（南至 −16.1）与东北主楼屋顶出檐
   * （南至 −23.95）之间 —— 两者只剩 7.85m，扣掉两侧各 1.5m 净空
   * 后路面最多 4.85m，所以取 4.6m（单车道服务街的常见宽度）。
   * 仓库（北缘 −29）与办公楼（北缘 −11.5）远，不是约束。
   * 西端伸到房区界外一点，在林缘收住 —— 像一条钻回林子的服务路。
   */
  { id: 'north', cx: -3.75, cz: -20, hx: 42.25, hz: 2.3 },
  /**
   * 东环路：宽 5 米，x 33.5..38.5，北接北横街南缘（−17.7）、
   * 南抵东西路北缘（9）。
   *
   * 夹在办公楼（东墙 27，含出檐 27.55）与东侧堆场（西缘 37）之间：
   * 西侧净空 5.95m、东北主楼东墙 31.5 净空 2m，
   * 东侧堆场留 4.25m —— 正好是一条沿堆场走的环路。
   */
  { id: 'east', cx: 36, cz: -4.35, hx: 2.5, hz: 13.35 },
];

/**
 * 路面视觉分段。
 *
 * 为什么拆段而不是几条整面：平面在交汇处完全共面重叠，
 * 深度值逐像素相同 → 随机胜负 → 路口那片地面持续闪烁
 * （用户反馈的"偏中间的地面贴图一直在闪"就是它）。
 *
 * 切分规则：按 `ROAD_BANDS` 的**声明顺序**排优先级，后声明的道路在
 * 前一条的边界处断开 —— 交汇口的路面由优先级高的那条覆盖。
 * 这样任意两条路都不会产生重叠面积，从几何上根除闪烁。
 *
 * 当前 6 段：
 * - 南北主路整条不断（优先级最高）
 * - 东西路在南北路两侧断开（2 段）
 * - 北横街在南北路两侧断开（2 段）
 * - 东环路：北端止于北横街南缘（−17.5）、南端止于东西路北缘（9）
 */
export interface RoadSegment {
  cx: number;
  cz: number;
  width: number;
  depth: number;
}

export const ROAD_SEGMENTS: RoadSegment[] = [
  // 南北主路整条：z −52..46（depth 98）
  { cx: 0, cz: -3, width: 7, depth: 98 },
  // 东西路：x −54..−3.5 / 3.5..54（两端与主路同长收进林缘）
  { cx: -28.75, cz: 12, width: 50.5, depth: 6 },
  { cx: 28.75, cz: 12, width: 50.5, depth: 6 },
  // 北横街：西段 −46..−3.5 / 东段 3.5..38.5
  { cx: (-46 - 3.5) / 2, cz: -20, width: 42.5, depth: 4.6 },
  { cx: (38.5 + 3.5) / 2, cz: -20, width: 35, depth: 4.6 },
  // 东环路
  { cx: 36, cz: -4.35, width: 5, depth: 26.7 },
];

/**
 * 土径（trodden trail）。
 *
 * 路面在房区边缘收住之后，"路通向远方"改由土径承担：
 * 一条踩出来的小径从柏油尽头延伸进森林，宽 6 米收窄到 1 米出头，
 * 两侧树冠拱起 —— 这是真实林区该有的样子，也是徒步的动线。
 *
 * 同一套数据结构还服务三处更贴近生活的路径：
 * - 每栋住宅门前到街道的小径（此前所有人都是"从草里直接跨出来"）；
 * - 菜园里踩出的菜畦；
 * - 既有多层楼的门前道。
 *
 * 几何表达：每个 TrailDef 是一条**变宽胶囊折线**。`w0/w1` 是首尾半宽，
 * 中间按累计弧长线性插值（见 TRAIL_SEGMENTS）。渲染（groundShader 的
 * 土色混合）、植被禁放（treeBlocked / groundCoverBlocked）读同一份数据 ——
 * 与路网同一铁律：小径只有一套坐标。
 */
export interface TrailDef {
  name: string;
  /** 折线控制点（世界坐标 xz），按行进顺序 */
  pts: ReadonlyArray<readonly [number, number]>;
  /** 起点半宽（米） */
  w0: number;
  /** 终点半宽（米） */
  w1: number;
}

export const TRAILS: readonly TrailDef[] = [
  /* ---- 主轴的四条森林延续（起点贴住柏油尽头，半宽对齐车道） ---- */
  { name: '北径', pts: [[0, -50], [1.8, -60], [-1.2, -72], [2.2, -84], [0.8, -94], [-1.6, -108], [1.4, -122], [-0.6, -136]], w0: 3.2, w1: 0.7 },
  { name: '南径', pts: [[0, 44], [-1.5, 54], [1.2, 64], [-0.8, 76], [0.4, 88], [0, 96], [1.6, 110], [-1.2, 124], [0.6, 138]], w0: 3.2, w1: 0.8 },
  { name: '西径', pts: [[-52, 12], [-62, 12.8], [-74, 11.2], [-86, 12.4], [-96, 12], [-110, 13.2], [-124, 11.6], [-138, 12.8]], w0: 3.0, w1: 0.7 },
  { name: '东径', pts: [[52, 12], [62, 11.4], [74, 12.6], [86, 11.8], [96, 12.2], [110, 11.4], [124, 12.6], [138, 11.8]], w0: 3.0, w1: 0.7 },
  /* ---- 村庄步道：住宅门 → 街道 ---- */
  { name: 'C1 门前道', pts: [[-12, 24], [-8, 23.8], [-3, 23.2]], w0: 0.6, w1: 0.6 },
  { name: 'C2 门前道', pts: [[-25, 31], [-20, 33], [-14, 34.5], [-3, 34]], w0: 0.6, w1: 0.6 },
  { name: 'C3 门前道', pts: [[21, 20.6], [14, 19], [8, 18.5], [3, 18.5]], w0: 0.6, w1: 0.6 },
  { name: 'C4 门前道', pts: [[-14, 38.5], [-9, 37.5], [-3, 37]], w0: 0.6, w1: 0.6 },
  { name: '水井小径', pts: [[-8, 23.8], [-9, 27], [-9.5, 30.2]], w0: 0.5, w1: 0.5 },
  /* ---- 菜园：两条踩实的菜畦 ---- */
  { name: '菜畦西', pts: [[-30.3, 36.6], [-30.3, 38.4]], w0: 1.1, w1: 1.1 },
  { name: '菜畦东', pts: [[-26.7, 36.6], [-26.7, 38.4]], w0: 1.1, w1: 1.1 },
  /* ---- 既有建筑的门前道（此前全是"从草里跨出来"） ---- */
  { name: '办公楼前道', pts: [[13, -6], [8, -6], [3.4, -6]], w0: 0.75, w1: 0.75 },
  { name: '主楼南道', pts: [[24, -24.5], [23.8, -21], [23.6, -17.9]], w0: 0.75, w1: 0.75 },
  { name: '仓库东道', pts: [[-12.6, -34], [-12, -27], [-12, -22.4]], w0: 0.75, w1: 0.75 },
  { name: '哨所门前', pts: [[10.5, 30], [7, 29.7], [3.4, 29.4]], w0: 0.6, w1: 0.6 },
  /* ---- 本轮新增的四条（用户："还有多些小路"）----
   *
   * 选址原则不是"再画一条线"，而是补上四种**真实会被人踩出来**的路：
   * 住户门口通向林子的那条、岔进一片好看林子的那条、
   * 从主街拐到教堂门口的那条、绕到建筑背面去看东西的那条。
   * 每条都从已有的路/门前接出去，不会凭空断在草里。
   */
  /// 生活楼西门 → 院门 → 向西钻进林子（与新的生活楼院门 z 36.8..39.2 对齐）
  { name: '生活楼门前道', pts: [[-46, 38], [-49.5, 38], [-54, 36.6], [-59, 34.4], [-64, 32]], w0: 0.6, w1: 0.7 },
  /// 北径岔口 → 扎进竹林（竹丛按 distanceToTrail 自动让开这条线）
  { name: '竹径', pts: [[-1.2, -72], [-5.2, -74], [-8.6, -76.6], [-11.5, -79.5]], w0: 0.9, w1: 0.5 },
  /// 北横街 → 沿钟楼西侧到教堂西门
  { name: '教堂西小径', pts: [[-46, -17.7], [-46, -14], [-44.8, -11.6], [-43.4, -10.2]], w0: 0.7, w1: 0.6 },
  /// 东西路东口 → 绕到东侧堆场南面，去看东径的起点
  { name: '东园小径', pts: [[36, 9], [37.5, 14], [35.5, 19], [32, 24]], w0: 0.7, w1: 0.6 },
  /// 足球场南门 → 接生活楼门前道（球场不是孤岛，得有人走过去）
  { name: '球场小径', pts: [[-86, 58], [-90, 50], [-88, 42], [-78, 36], [-64, 32]], w0: 1.2, w1: 0.7 },
];

/** 小径的线段化形式（供着色器与距离查询共用，宽度已按弧长插值）。 */
export interface TrailSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** 起点/终点处的半宽 */
  wa: number;
  wb: number;
}

function buildTrailSegments(trails: readonly TrailDef[]): TrailSegment[] {
  const out: TrailSegment[] = [];
  for (const t of trails) {
    const cum = [0];
    for (let i = 1; i < t.pts.length; i++) {
      const [px, pz] = t.pts[i - 1];
      const [qx, qz] = t.pts[i];
      cum.push(cum[i - 1] + Math.hypot(qx - px, qz - pz));
    }
    const total = Math.max(cum[cum.length - 1], 1e-6);
    const widthAt = (u: number) => t.w0 + (t.w1 - t.w0) * u;
    for (let i = 0; i < t.pts.length - 1; i++) {
      out.push({
        ax: t.pts[i][0], az: t.pts[i][1],
        bx: t.pts[i + 1][0], bz: t.pts[i + 1][1],
        wa: widthAt(cum[i] / total),
        wb: widthAt(cum[i + 1] / total),
      });
    }
  }
  return out;
}

export const TRAIL_SEGMENTS: readonly TrailSegment[] = buildTrailSegments(TRAILS);

/**
 * 到最近土径**边缘**的距离（米；负值 = 在径面上）。
 * 负得越多说明越靠近径中心。植被禁放与地被稀疏都调用它。
 */
export function distanceToTrail(x: number, z: number): number {
  let best = Infinity;
  for (const s of TRAIL_SEGMENTS) {
    const abx = s.bx - s.ax;
    const abz = s.bz - s.az;
    const len2 = abx * abx + abz * abz;
    let t = len2 > 1e-9 ? ((x - s.ax) * abx + (z - s.az) * abz) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const dx = x - (s.ax + abx * t);
    const dz = z - (s.az + abz * t);
    const d = Math.hypot(dx, dz) - (s.wa + (s.wb - s.wa) * t);
    if (d < best) best = d;
  }
  return best;
}

/** 路面相对地面的抬升（米）。配合材质的 polygonOffset 消除共面闪烁。 */
export const ROAD_LIFT = 0.01;

/**
 * 判断一个 AABB 是否压到路面（含 margin 安全距离）。
 * 供 tools/probe-layout.ts 做回归，避免手工改坐标后不知不觉把房子放到路上。
 */
export function overlapsRoad(
  x: number,
  z: number,
  hx: number,
  hz: number,
  margin = 0,
): string | null {
  for (const band of ROAD_BANDS) {
    const dx = Math.abs(x - band.cx) - (band.hx + hx + margin);
    const dz = Math.abs(z - band.cz) - (band.hz + hz + margin);
    if (dx < 0 && dz < 0) return band.id;
  }
  return null;
}

// ============================================================
// 建筑
// ============================================================

export type WallSide = 'north' | 'south' | 'east' | 'west';

/** 一个门洞：哪面墙 + 沿墙偏移 + 尺寸。 */
export interface DoorSpec {
  side: WallSide;
  /** 沿墙方向的中心偏移（米），0 = 该墙中点；超出范围会被自动夹住 */
  offset?: number;
  width?: number;
  height?: number;
}

/**
 * 屋顶形式。
 *
 * - `flat`：平顶（旧行为，仅教堂侧廊/机房这类附件保留）
 * - `gable`：双坡屋顶（屋脊沿某条水平轴，两面斜）
 * - `hip`：四坡屋顶（四面都斜，比 gable 更像"房子"）
 * - `spire`：尖塔（教堂钟楼用，四棱锥 + 十字架）
 *
 * 为什么必须换掉平顶：平顶在 FPS 视角下是"没有屋顶"——
 * 站在地面仰视只能看到一圈檐口，分不出是房子还是货柜。
 * 有坡才有轮廓线，远处的天际线才有起伏。
 */
export type RoofKind = 'flat' | 'gable' | 'hip' | 'spire';

/**
 * 建筑描述：参数化生成带门洞的房屋墙体 + 楼层 + 坡屋顶 + 楼梯/梯子。
 *
 * ## 从「单层空盒子」升级为「楼房」
 *
 * 旧实现每栋房子只是一个 4 面墙的空盒，高度 3~8m 但内部完全空。
 * 站在里面抬头就是屋顶底面 —— 那不像楼房，像大棚。
 *
 * 现在支持 `floors`：
 * - 每层生成一圈墙（带门洞/窗洞）
 * - 层与层之间生成**楼板**（中间留楼梯井洞口）
 * - 楼板洞口旁生成**楼梯**（`stair`）或**直梯**（`ladder`）
 *
 * ## 为什么楼梯用盒子拼而不是斜板
 *
 * Rapier 的角色控制器靠 `enableAutostep(0.45m)` 上台阶。
 * 斜板需要 `maxSlopeClimbAngle > 50°` 才能走上去，
 * 而放宽坡度上限会让玩家能爬上所有"看起来是墙"的斜面 —— 
 * 那是比"上不了楼"严重得多的手感问题。
 * 用 0.28m 高的踏步盒拼楼梯，正好落在 autostep 能力内，
 * 而且碰撞体与视觉完全一致（还是同一份 BoxDef）。
 */
interface BuildingSpec {
  cx: number;
  cz: number;
  width: number; // x 向宽度
  depth: number; // z 向深度
  /** 单层高度（米）。楼层数由 floors 决定，总高 = height × floors */
  height: number;
  /** 楼层数（默认 1）。>1 时自动生成楼板与楼梯 */
  floors?: number;
  doors?: DoorSpec[];
  /** 是否有窗（每段实墙按间距开一个穿透窗洞） */
  windows?: boolean;
  /**
   * 窗洞放大倍率（默认 1）。
   *
   * 用户："高楼窗户开大一点以便看风景"。三层办公楼 / 四层主楼给 1.9~2.0，
   * 洞宽从 1.9m 上限放宽到约 3.6~3.8m（受实墙长度约束），站在楼上
   * 往外看才是一幅"景"而不是一条缝。
   */
  windowScale?: number;
  /** 窗台高度占层高的比例（默认 0.30，且不低于 0.9m） */
  windowSillFrac?: number;
  /** 窗顶高度占层高的比例（默认 0.78） */
  windowTopFrac?: number;
  /**
   * **不开窗的墙面**（共墙 / 被别的体量贴死的那一面）。
   *
   * 教堂是判定出来的：中殿南墙被侧廊整个贴住（侧廊是室内空间，
   * 不是外立面），中殿西墙与钟楼东墙同面共线。这两面开窗，
   * 洞后面就是另一个房间的墙 —— 从街上看着是块黑板，
   * 探针也会判"窗被挡住"（`probe-windows` 就是这么抓到的）。
   */
  windowlessSides?: WallSide[];
  /** 是否有屋顶（默认 true） */
  roof?: boolean;
  /** 屋顶形式（默认 gable —— 平顶只给附件用） */
  roofKind?: RoofKind;
  /** 屋顶额外高度（米）。不填按宽度推算 */
  roofRise?: number;
  /** 上行方式（已统一为 CS2 式梯子；字段保留给未来"坡道/楼梯间"类建筑） */
  climb?: 'ladder';
  /** 梯洞位置（哪面墙的内侧）。默认 'east' */
  stairSide?: WallSide;
  /** 建筑用途，仅供视觉层选材质（楼梯间/教堂等可以换调子） */
  style?: 'standard' | 'church';
  /** 体量清单里的显示名（不填 = 按序号生成"楼房#N"） */
  name?: string;
  /**
   * 墙面色调（sRGB）。不填 = 默认奶白灰泥。
   * 视觉层的 plaster 贴图是中性噪点，材质 color 直接落成这个色
   * （不再乘"砖纹均值"补偿 —— 灰泥的明度本来就是从 tint 来的）。
   */
  wallTint?: number;
  /**
   * 瓦面色调（sRGB）。不填 = 默认深石墨。
   * 程序化瓦片底图是**近白**的（明度几乎全部来自 tint），
   * 所以这里填的就是瓦的观感色本身 —— 旧版"乘砌块纹理需反算浅一档"
   * 的约定已随屋顶材质重做而废除。
   */
  roofTint?: number;
  /**
   * 阳台（立面精装，用户参考图的"二层露台"）。
   *
   * 只做**白栏杆平阳台**：底板 + 上下横杆 + 立柱栏杆 + 牛腿托架，
   * 全部是 `visual` 盒体（无碰撞、不投影），探针不受影响。
   * floor 从 1 起算（1 = 首层之上那一层）。
   */
  balconies?: Array<{
    side: WallSide;
    floor: number;
    /** 沿墙中心偏移（与门 offset 同坐标系） */
    offset?: number;
    /** 阳台宽（默认 4.6m） */
    width?: number;
    /** 阳台进深（默认 1.3m） */
    depth?: number;
  }>;
}

const WALL_HALF_T = 0.35; // 墙厚 0.7 米
const DEFAULT_DOOR_W = 1.8;
const DEFAULT_DOOR_H = 2.3;

/** 勒脚石色（墙裙比白线脚深一档，把房子"压"在地上；白线脚本身走 trim 材质不染色）。 */
const PLINTH_TINT = 0xa39c90;

/**
 * 窗洞记录（"空窗"的显式声明）。
 *
 * 为什么不用玻璃**盒**当窗：用户第二轮反馈"窗户做空，不要挡住" ——
 * 不透明玻璃片从街上和屋里看都是"一块糊住的板"，本质仍是堵。
 *
 * 现在墙被真挖穿（0.7m 墙厚自带洞口侧壁 = 窗套），洞口里只有
 * SceneManager 的**一张透明视觉网格**（本轮用户要"透明窗户"），
 * 没有碰撞、不进 LEVEL_BOXES。所以"哪些位置有窗"必须由产品
 * 显式登记 —— 视觉层拿它铺玻璃，探针据此断言
 * "洞里没有实体盒 / 从外面到洞心没有遮挡"。
 */
export interface WindowOpening {
  /** 洞心（墙面中面上） */
  x: number;
  y: number;
  z: number;
  /** 洞宽 / 洞高（米） */
  w: number;
  h: number;
  side: WallSide;
  /** 朝外法线（单位轴向量） */
  nx: number;
  nz: number;
}

/** 全部窗洞（模块初始化时由 makeWall 填充）。 */
const WINDOW_OPENINGS: WindowOpening[] = [];

/**
 * 门洞记录（"门可按 E 交互"的显式声明）。
 *
 * 与窗洞同一思路：墙上的洞是真的（`makeWall` 挖穿），门扇是运行时
 * `DoorSystem` 生成的一整块可旋转的板（合页在洞的一侧），**不是**
 * BoxDef —— 否则门扇会进入 `LEVEL_BOXES`，静态碰撞把门永远焊死，
 * 也会被 `probe-windows` 判成"窗洞被实体挡住"。
 *
 * 这里登记的是几何事实（合页位置、洞宽高、开门方向），
 * 视觉层、碰撞层（DoorSystem 的独立运动学刚体）、探针共用这一份。
 */
export interface DoorOpening {
  /** 合页位置（门洞下沿、墙中面上的一点） */
  hingeX: number;
  hingeZ: number;
  /** 门槛高度（底层为 0，与墙的 baseY 一致） */
  baseY: number;
  /** 门洞宽 / 高（米） */
  width: number;
  height: number;
  side: WallSide;
  /** 关门时门板的 yaw（Three 的 rotation.y：局部 +X → (cosθ, 0, −sinθ)） */
  closedYaw: number;
  /** 开门旋转方向：+1 / −1。由 side 推出，保证门板转进室内一侧 */
  swingSign: 1 | -1;
  /** 所属建筑（调试与探针报错用） */
  building: string;
}

/** 全部门洞（模块初始化时由 makeWall 填充）。 */
const DOOR_OPENINGS: DoorOpening[] = [];

/** 开门角度（约 100°）：门板贴向室内，不占过道，看上去是"敞开迎客"。 */
export const DOOR_OPEN_ANGLE = (100 * Math.PI) / 180;
/** 门板厚度（米）。薄于墙厚一个量级，开门后不会啃到门套。 */
export const DOOR_THICKNESS = 0.09;
/**
 * 合页从墙中面**向室内**缩进的距离（米）。
 *
 * 门板绕墙中线的合页旋转时，近合页段会切进合页侧门垛（见 makeWall
 * 登记处的注释）。把合页放到内墙面外 1cm，整个扫掠空间都落在室内。
 */
export const DOOR_HINGE_INSET = WALL_HALF_T + DOOR_THICKNESS / 2 + 0.01;

/** 墙侧 → 室内方向的符号（沿墙厚轴）。 */
function inwardSign(side: WallSide): 1 | -1 {
  return side === 'north' || side === 'west' ? 1 : -1;
}

/**
 * 门洞在**墙中面**上的中心点（含墙厚轴的墙心坐标）。
 *
 * 门板实体在内墙面（比墙中面缩进 DOOR_HINGE_INSET），所以
 * "两樘门是不是同一个门洞"（教堂共墙门去重、probe-doors 的重叠检查）
 * 必须在墙中面上比较 —— 直接比合页会把同一洞的两面门判成两樘。
 */
export function doorWallCenter(d: DoorOpening): { x: number; z: number } {
  const axis = d.side === 'north' || d.side === 'south' ? 'x' : 'z';
  const off = inwardSign(d.side) * DOOR_HINGE_INSET;
  return axis === 'x'
    ? { x: d.hingeX + d.width / 2, z: d.hingeZ - off }
    : { x: d.hingeX - off, z: d.hingeZ + d.width / 2 };
}

/**
 * 门板姿态：t=0 关门，t=1 全开。返回门板中心（底边中点）与 yaw。
 * 视觉层与碰撞层都从这一处取数，避免"看到的门"和"挡人的门"错位。
 */
export function doorPanelPose(
  d: DoorOpening,
  t: number,
): { x: number; z: number; yaw: number } {
  const yaw = d.closedYaw + d.swingSign * DOOR_OPEN_ANGLE * t;
  const half = d.width / 2;
  return {
    x: d.hingeX + Math.cos(yaw) * half,
    z: d.hingeZ - Math.sin(yaw) * half,
    yaw,
  };
}

/**
 * 双开门单扇姿态：leaf=0 是原合页一侧，leaf=1 是对侧合页。
 *
 * 两扇各占门洞一半宽度，关门时在中线合拢；开门时向**同一个室内侧**
 * 旋转（这样两扇都贴向室内墙面，不会一扇开一扇关）。
 * 视觉层与碰撞层都从这一处取数，仍然只有一份布局。
 */
export function doorLeafPose(
  d: DoorOpening,
  leaf: 0 | 1,
  t: number,
): { x: number; z: number; yaw: number; hingeX: number; hingeZ: number; width: number } {
  const width = d.width / 2;
  const open = DOOR_OPEN_ANGLE * t;
  if (leaf === 0) {
    const yaw = d.closedYaw + d.swingSign * open;
    return {
      x: d.hingeX + Math.cos(yaw) * width,
      z: d.hingeZ - Math.sin(yaw) * width,
      yaw,
      hingeX: d.hingeX,
      hingeZ: d.hingeZ,
      width,
    };
  }

  /// 对侧合页：沿关门时门板的 +X 方向走一个洞宽
  const dx = Math.cos(d.closedYaw);
  const dz = -Math.sin(d.closedYaw);
  const hingeX = d.hingeX + dx * d.width;
  const hingeZ = d.hingeZ + dz * d.width;
  /**
   * 对侧门扇的局部 +X 朝回洞心，所以关门 yaw 要加 π；
   * 开门时旋转方向与第一扇相反（-swingSign），两扇才同时转向室内。
   */
  const yaw = d.closedYaw + Math.PI - d.swingSign * open;
  return {
    x: hingeX + Math.cos(yaw) * width,
    z: hingeZ - Math.sin(yaw) * width,
    yaw,
    hingeX,
    hingeZ,
    width,
  };
}

/** 楼板厚度（米）。0.24 是现浇板的常见值，也是"踩上去有厚度"的下限。 */
const SLAB_T = 0.12;

/** 生成一面带门洞的墙（供内部逐层复用）。 */
function makeWall(
  out: BoxDef[],
  spec: BuildingSpec,
  side: WallSide,
  axis: 'x' | 'z',
  center: number,
  span: number,
  height: number,
  baseY: number,
  doors: DoorSpec[],
): void {
  const { cx, cz } = spec;
  const t = WALL_HALF_T;
  const lo = -span / 2;
  const hi = span / 2;

  const cut = doors
    .filter((d) => d.side === side)
    .map((d) => {
      const w = Math.min(d.width ?? DEFAULT_DOOR_W, Math.max(1.2, span - 0.8));
      const raw = d.offset ?? 0;
      const c = Math.max(lo + w / 2, Math.min(hi - w / 2, raw));
      return { a: c - w / 2, b: c + w / 2, h: Math.min(d.height ?? DEFAULT_DOOR_H, height - 0.15) };
    })
    .sort((p, q) => p.a - q.a);

  const solids: Array<[number, number]> = [];
  let cursor = lo;
  for (const d of cut) {
    if (d.a > cursor + 0.05) solids.push([cursor, d.a]);
    cursor = Math.max(cursor, d.b);
  }
  if (cursor < hi - 0.05) solids.push([cursor, hi]);

  /**
   * 放置基元：along = 沿墙局部偏移（相对墙心），lenHalf = 沿墙半长，
   * thick = 墙厚方向的半厚（默认满墙厚），visual = true 标记纯视觉盒
   * （PhysicsWorld 跳过碰撞）。`windowSill` 材质目前没有盒子在用 ——
   * 窗是空的，不再有窗台板/玻璃；留着这个变体是为了将来加窗套装饰条。
   */
  const box = (
    along: number, yc: number, yh: number, lenHalf: number,
    variant: 'wall' | 'doorFrame' | 'windowSill', thick = t, visual = false,
  ) => {
    const b: BoxDef = axis === 'x'
      ? { x: cx + along, y: yc, z: center, hx: lenHalf, hy: yh, hz: thick, kind: 'building', variant, shadow: true }
      : { x: center, y: yc, z: cz + along, hx: thick, hy: yh, hz: lenHalf, kind: 'building', variant, shadow: true };
    /// 墙面继承建筑的墙色；门楣/窗台是配件，保持各自的金属材质
    if (variant === 'wall' && spec.wallTint !== undefined) b.tint = spec.wallTint;
    if (visual) { b.visual = true; b.shadow = false; }
    out.push(b);
  };

  const yCenter = baseY + height / 2;
  const yHalf = height / 2;

  /**
   * 勒脚（石质墙裙）：只做首层，沿每段实墙在**外表面**贴一条
   * 0.56m 高、外凸 7cm 的深色石脚。
   *
   * 位置直接复用 `solids` —— 它们已经按门洞断开，所以石脚不会横穿
   * 门洞（"门口被一条石带拦住"就是这么避免的）。纯视觉盒体：
   * 7cm 的凸出量不值得进碰撞，玩家贴着墙走不会有"被台阶顶住"的错觉。
   */
  if (baseY < 0.01) {
    const outSign = -inwardSign(side);
    for (const [a0, b0] of solids) {
      const lenHalf = (b0 - a0) / 2 + 0.02;
      const along = (a0 + b0) / 2;
      out.push(axis === 'x'
        ? {
          x: cx + along, y: 0.28, z: center + outSign * 0.34,
          hx: lenHalf, hy: 0.28, hz: 0.08,
          kind: 'building', variant: 'trim', tint: PLINTH_TINT, visual: true, shadow: false,
        }
        : {
          x: center + outSign * 0.34, y: 0.28, z: cz + along,
          hx: 0.08, hy: 0.28, hz: lenHalf,
          kind: 'building', variant: 'trim', tint: PLINTH_TINT, visual: true, shadow: false,
        });
    }
  }

  /**
   * 真窗口洞（用户三轮反馈：**"没有窗口啊" → "弄窗口" → "窗户做空，不要挡住"**）。
   *
   * 演进：
   * 1. 第一版在墙面外侧贴一块 7cm 深色板 —— 0.7m 厚墙的轮廓里
   *    一块同平面色带没有体积感，远看等于没窗；
   * 2. 第二版把墙挖穿、洞里挂 4cm 玻璃（无碰撞）—— 洞口是真的，
   *    但玻璃不透明，从街上/屋里看仍是"一块糊住的板"；
   * 3. 第三版：洞彻底空掉（用户"窗户做空，不要挡住"）；
   * 4. 现在（本轮）：结构上仍是空洞，但视觉层在洞心铺**透明玻璃**
   *    （用户"添加透明窗户"）。玻璃不在 LEVEL_BOXES、没有碰撞，
   *    所以 0.7m 墙厚的洞口侧壁、视线与物理穿透都保持原样。
   *
   * 洞四周留墙的办法与门洞同一套路数：上/下通长条 + 左/右端块，
   * 所以碰撞与视觉仍然是同一份 BoxDef —— 玩家摸到的是墙，
   * 只有洞口位置是空的。
   */
  const windowsOn = spec.windows === true && !(spec.windowlessSides ?? []).includes(side);
  for (const [a, b] of solids) {
    const len = b - a;
    if (len < 0.12) continue;
    if (!windowsOn || len < 2.8) {
      box((a + b) / 2, yCenter, yHalf, len / 2, 'wall');
      continue;
    }
    /**
     * 窗洞尺寸：默认 1.9m 宽上限、30%~78% 层高；高楼用 spec 的三个
     * 倍率放大（用户："高楼窗户开大一点以便看风景"）。
     * 宽度再大也要给两侧留 ≥0.5m 墙垛（`len - 1.0`），否则段墙会被
     * 窗洞吃穿、探针的"无遮挡视线"会从墙垛边上漏过去。
     */
    const winScale = spec.windowScale ?? 1;
    const winW = Math.min(1.9 * winScale, len - 1.0);
    const winC = (a + b) / 2;
    const holeH0 = baseY + Math.max(0.9, height * (spec.windowSillFrac ?? 0.30));
    const holeH1 = baseY + height * (spec.windowTopFrac ?? 0.78);
    if (holeH1 - holeH0 < 1.0) {
      box((a + b) / 2, yCenter, yHalf, len / 2, 'wall');
      continue;
    }
    const sideW = (len - winW) / 2;
    if (sideW > 0.06) {
      box(a + sideW / 2, yCenter, yHalf, sideW / 2, 'wall');
      box(b - sideW / 2, yCenter, yHalf, sideW / 2, 'wall');
    }
    const belowH = holeH0 - baseY;
    if (belowH > 0.06) box(winC, baseY + belowH / 2, belowH / 2, winW / 2, 'wall');
    const aboveH = baseY + height - holeH1;
    if (aboveH > 0.06) box(winC, holeH1 + aboveH / 2, aboveH / 2, winW / 2, 'wall');

    /// 登记洞心（探针据此验证"真穿透 + 无遮挡"，也为将来的射击穿透留口）
    WINDOW_OPENINGS.push({
      x: axis === 'x' ? cx + winC : center,
      y: holeH0 + (holeH1 - holeH0) / 2,
      z: axis === 'x' ? center : cz + winC,
      w: winW,
      h: holeH1 - holeH0,
      side,
      nx: side === 'east' ? 1 : side === 'west' ? -1 : 0,
      nz: side === 'south' ? 1 : side === 'north' ? -1 : 0,
    });
  }

  for (const d of cut) {
    const lintelH = height - d.h;
    if (lintelH > 0.1) {
      box((d.a + d.b) / 2, baseY + d.h + lintelH / 2, lintelH / 2, (d.b - d.a) / 2, 'doorFrame');
    }
    /**
     * 登记门洞：合页放在 a 边（沿墙坐标较小的一侧），关门时门板
     * 沿墙线铺开（axis 'x' → yaw 0；axis 'z' → yaw −90°）。
     * 开门方向由 side 决定：门板必须转进室内，否则会扫到街上的
     * 玩家或插进院墙 —— north/east 取 −1，south/west 取 +1，
     * 与建筑内外侧各差 90° 的几何关系一致（见 doorPanelPose 的注释）。
     *
     * ## 合页为什么要向室内缩进 0.4m
     *
     * 墙厚 0.7m，若合页在墙中线上，门板转过 90° 后**近合页那一段
     * 仍在墙厚范围里**，转到 100° 时板边会切进合页侧的门垛
     * （probe-doors 的"全开穿模"就是这么抓到的：办公楼北门
     * x=15.38,z=−11.37 落在墙体盒内 2cm）。
     *
     * 把门整体移到**内墙面外侧**（墙半厚 0.35 + 板半厚 0.045 + 1cm 余量），
     * 门板绕内墙面的合页旋转，扫掠空间全部在室内，物理与视觉都干净；
     * 代价是门洞在外侧留下 0.4m 深的门洞侧壁 —— 厚墙建筑本来就是这样，
     * 从街上看到"深门洞里的木门"反而更像回事。
     */
    const inward = inwardSign(side);
    DOOR_OPENINGS.push({
      hingeX: axis === 'x' ? cx + d.a : center + inward * DOOR_HINGE_INSET,
      hingeZ: axis === 'x' ? center + inward * DOOR_HINGE_INSET : cz + d.a,
      baseY,
      width: d.b - d.a,
      height: d.h,
      side,
      closedYaw: axis === 'x' ? 0 : -Math.PI / 2,
      swingSign: side === 'north' || side === 'east' ? -1 : 1,
      building: spec.name ?? `建筑@(${cx},${cz})`,
    });
  }
}

/**
 * 双坡屋顶。
 *
 * ## 为什么用"一层层缩小的盒子"堆出坡，而不是旋转一个斜盒
 *
 * 斜盒（旋转过的 BoxGeometry）与碰撞不一致：Rapier 的 cuboid 是轴对齐的，
 * 要做旋转碰撞就得给整栋楼的每个盒子配四元数 —— 那会让
 * `LEVEL_BOXES` 从 `BoxDef[]` 变成带旋转的复杂结构，
 * 牵连物理、探针、UV 计算三处。
 *
 * 用多层递减的薄盒子堆出视觉上的坡，代价是每栋房子多 20 个盒体
 * （渲染层合并后 draw call 不变），收益是**碰撞与视觉永远是同一份数据**，
 * 而且玩家真的能走上屋顶（层高约 0.14m 时 autostep 直接吃下）。
 *
 * ## 轮廓为什么是直线，不再是 cos 弧
 *
 * 旧版宽度按 `cos(u·π/2)` 收窄 —— 底部近乎全宽、越往上越陡，
 * 九层盒子堆出来是"宝塔/钟形"曲线，正是用户说的"房顶太难看"：
 * 真实双坡屋面是一个**平的斜面**。现在宽度按 (1−u) 直线收窄、
 * 层数提到 20，坡面读起来是一条干净的三角轮廓。
 *
 * 层高 = rise/20，小屋顶（村舍 rise 2.7）约 0.135m/层，
 * 仍在 autostep 0.14m 的爬升范围内 —— 屋脊照旧可以走上去。
 *
 * 屋脊沿 z 轴（南北），所以宽度（x 向）逐层收窄。
 */
function buildGableRoof(
  out: BoxDef[],
  cx: number, cz: number,
  width: number, depth: number,
  baseY: number, rise: number,
  tint?: number,
): void {
  const layers = 20;
  const eaveOverhang = 0.55;
  const baseW = width + eaveOverhang * 2;
  for (let i = 0; i < layers; i++) {
    /// u=0 在最下一层（完整出檐）、u=1 在屋脊（收成一条窄脊）
    const u = i / (layers - 1);
    const w = baseW * (1 - u) * 0.98 + 0.12;
    const y = baseY + rise * ((i + 1) / layers);
    out.push({
      x: cx, y: y - rise / layers / 2, z: cz,
      hx: w / 2, hy: rise / layers / 2, hz: (depth + eaveOverhang * 2) / 2,
      kind: 'building',
      variant: 'roof',
      tint,
      shadow: true,
    });
  }
  /// 屋脊压条：让顶部有一条明确的高光线，否则坡顶是钝的
  out.push({
    x: cx, y: baseY + rise + 0.06, z: cz,
    hx: 0.26, hy: 0.07, hz: (depth + eaveOverhang * 2) / 2,
    kind: 'building', variant: 'roof', tint, shadow: true,
  });
}

/** 四坡屋顶：x 与 z 双向收窄，四面都是斜坡（直线轮廓，与双坡一致）。 */
function buildHipRoof(
  out: BoxDef[],
  cx: number, cz: number,
  width: number, depth: number,
  baseY: number, rise: number,
  tint?: number,
): void {
  const layers = 20;
  const over = 0.55;
  const baseW = width + over * 2;
  const baseD = depth + over * 2;
  for (let i = 0; i < layers; i++) {
    const u = i / (layers - 1);
    const w = baseW * (1 - u) * 0.98 + 0.12;
    const d = baseD * (1 - u) * 0.98 + 0.12;
    const y = baseY + rise * ((i + 1) / layers);
    out.push({
      x: cx, y: y - rise / layers / 2, z: cz,
      hx: w / 2, hy: rise / layers / 2, hz: d / 2,
      kind: 'building', variant: 'roof', tint, shadow: true,
    });
  }
}

/**
 * 尖塔（教堂钟楼顶）。
 *
 * 八棱锥：用逐层收窄的盒子近似，顶部收成一个点。
 * 塔尖上方立一个十字架 —— 直接用两个细盒交叉，
 * 不引入新模型，也不影响碰撞（十字架在 12m 高空，玩家碰不到）。
 */
function buildSpire(
  out: BoxDef[],
  cx: number, cz: number,
  width: number,
  baseY: number, rise: number,
  tint?: number,
): void {
  const layers = 18;
  for (let i = 0; i < layers; i++) {
    const u = (i + 1) / layers;
    const w = width * Math.pow(1 - u, 0.85) + 0.05;
    const y = baseY + rise * u;
    out.push({
      x: cx, y: y - rise / layers / 2, z: cz,
      hx: w / 2, hy: rise / layers / 2, hz: w / 2,
      kind: 'building', variant: 'roof', tint, shadow: true,
    });
  }
  /// 十字架：竖杆 + 横杆
  const topY = baseY + rise;
  out.push({
    x: cx, y: topY + 0.85, z: cz,
    hx: 0.07, hy: 0.85, hz: 0.07,
    kind: 'building', variant: 'doorFrame', shadow: true,
  });
  out.push({
    x: cx, y: topY + 1.15, z: cz,
    hx: 0.42, hy: 0.07, hz: 0.07,
    kind: 'building', variant: 'doorFrame', shadow: true,
  });
}

// ============================================================
// 立面精装（用户："房屋还是太简陋了"，参考白色联排别墅的立面）
// ============================================================
//
// 这一组盒体全部是 `visual`（无碰撞、不投影）：装饰线条只有几厘米厚，
// 给它们做碰撞只会让玩家贴着墙走时被看不见的凸起顶住；不投影是因为
// 细条盒的阴影贴图分辨率不够，会在墙面刷出一层噪点。
//
// 数据归属：仍进 LEVEL_BOXES —— 探针的"洞内无实体 / 门板不穿模"
// 判定都按 `!b.visual` 过滤，所以窗洞、门洞的结构验证完全不受影响。

/** 立面精装盒（纯视觉、不投影，跟随线脚/灯具材质）。 */
function trimBox(
  out: BoxDef[], x: number, y: number, z: number,
  hx: number, hy: number, hz: number,
  variant: 'trim' | 'lamp' = 'trim', tint?: number,
): void {
  out.push({ x, y, z, hx, hy, hz, kind: 'building', variant, tint, visual: true, shadow: false });
}

/**
 * 每栋楼的"骨架线脚"：勒脚在 makeWall 里（要按门洞断开），这里补
 * 檐口、楼层腰线、封檐板与阳台。
 */
function decorateFacade(
  out: BoxDef[], spec: BuildingSpec, totalH: number, floors: number, floorH: number,
): void {
  const { cx, cz, width, depth } = spec;
  const halfW = width / 2, halfD = depth / 2;

  /**
   * 沿四面墙贴一圈线脚。`protrude` 是外凸量，`thick` 是断面板厚
   * （大半埋进墙里，只露 `protrude`）—— 埋进去的部分让线脚和墙面
   * 不会共面闪烁。南北条做通长（包住转角），东西条只补中段。
   */
  const ring = (y: number, hy: number, protrude: number, thick: number) => {
    const dist = protrude - thick / 2;
    trimBox(out, cx, y, cz - (halfD + dist), halfW + protrude, hy, thick / 2);
    trimBox(out, cx, y, cz + (halfD + dist), halfW + protrude, hy, thick / 2);
    trimBox(out, cx - (halfW + dist), y, cz, thick / 2, hy, halfD + protrude);
    trimBox(out, cx + (halfW + dist), y, cz, thick / 2, hy, halfD + protrude);
  };

  /// 檐口：屋顶下沿一圈 0.22m 高、外凸 0.13m 的白线脚
  ring(totalH - 0.11, 0.11, 0.13, 0.24);
  /// 楼层腰线：每层楼板处一圈细线脚，把高墙"分段"
  for (let f = 1; f < floors; f++) ring(f * floorH - 0.02, 0.045, 0.07, 0.16);

  /// 封檐板：屋顶出檐下沿的白板条（双坡两条长边 / 四坡四面）
  const kind = spec.roofKind ?? 'gable';
  if (kind === 'gable' || kind === 'hip') {
    const y = totalH + 0.02;
    trimBox(out, cx - (halfW + 0.50), y, cz, 0.03, 0.12, halfD + 0.55);
    trimBox(out, cx + (halfW + 0.50), y, cz, 0.03, 0.12, halfD + 0.55);
    if (kind === 'hip') {
      trimBox(out, cx, y, cz - (halfD + 0.50), halfW + 0.55, 0.12, 0.03);
      trimBox(out, cx, y, cz + (halfD + 0.50), halfW + 0.55, 0.12, 0.03);
    }
  }

  for (const b of spec.balconies ?? []) decorateBalcony(out, spec, b, floorH);
}

/**
 * 白栏杆平阳台（参考图二层的露台）：底板 + 扶手/下横杆 + 立柱 +
 * 牛腿托架。栏杆立柱间距 ~0.3m，全部白色线脚材质。
 *
 * 只有前沿那一排构件会落在建筑外轮廓 +0.9m 的判归属框之外，
 * 它们与底板在竖直方向不相交（栏杆从板顶之上起），
 * 所以 probe-layout 的跨物体重叠检查不会误报。
 */
function decorateBalcony(
  out: BoxDef[],
  spec: BuildingSpec,
  b: NonNullable<BuildingSpec['balconies']>[number],
  floorH: number,
): void {
  const { cx, cz, width, depth } = spec;
  const halfW = width / 2, halfD = depth / 2;
  const bw = b.width ?? 4.6;
  const bd = b.depth ?? 1.3;
  const off = b.offset ?? 0;
  const y0 = b.floor * floorH;
  const alongX = b.side === 'north' || b.side === 'south';
  const sign = b.side === 'west' || b.side === 'north' ? -1 : 1;
  const face = alongX
    ? (b.side === 'north' ? cz - halfD : cz + halfD)
    : (b.side === 'west' ? cx - halfW : cx + halfW);

  /** alongC = 沿墙偏移；outD = 距墙面的外凸量（盒中心）； */
  const put = (
    alongC: number, outD: number, y: number,
    alongHalf: number, yHalf: number, outHalf: number,
  ) => {
    if (alongX) trimBox(out, cx + off + alongC, y, face + sign * outD, alongHalf, yHalf, outHalf);
    else trimBox(out, face + sign * outD, y, cz + off + alongC, outHalf, yHalf, alongHalf);
  };

  /// 底板：0.16m 厚，顶面略高于室内楼面（水不会倒灌的"门槛"）
  put(0, bd / 2 - 0.02, y0 + 0.02, bw / 2, 0.08, bd / 2);
  /// 前沿：扶手 + 下横杆 + 立柱栏杆
  put(0, bd - 0.03, y0 + 1.10, bw / 2, 0.04, 0.03);
  put(0, bd - 0.03, y0 + 0.20, bw / 2, 0.03, 0.025);
  const n = Math.max(6, Math.round((bw - 0.2) / 0.30));
  for (let i = 0; i <= n; i++) {
    const a = -(bw / 2 - 0.10) + (i * (bw - 0.20)) / n;
    put(a, bd - 0.03, y0 + 0.60, 0.016, 0.46, 0.016);
  }
  /// 两侧：扶手 + 3 根立柱
  for (const s of [-1, 1]) {
    const a = s * (bw / 2 - 0.03);
    put(a, bd / 2, y0 + 1.10, 0.03, 0.04, bd / 2 - 0.05);
    for (const dOut of [0.18, 0.6, 1.02]) put(a, dOut, y0 + 0.60, 0.016, 0.46, 0.016);
  }
  /// 牛腿托架（两支，顶住底板）
  for (const s of [-1, 1]) put(s * (bw / 2 - 0.45), 0.28, y0 - 0.26, 0.07, 0.20, 0.28);
}


/**
 * 楼板：一层地面上除了楼梯井洞口，其余铺满。
 *
 * 绕开洞口的方式是**四块板拼接**（上/下/左/右），
 * 与墙体绕开门洞同一套路数 —— 比 CSG 简单、比"整块板留个洞"精确，
 * 而且碰撞天然正确（玩家会真的从洞口掉下去，那正是楼梯井的用途）。
 *
 * ## 洞口必须是"长槽"而不是 1.9×1.9 方块
 *
 * 用户反馈"楼梯我上不去"。根因：踏步沿前进方向排开约 4m，
 * 方块洞口只罩住前 1.9m —— 第 8 级之后头顶就是楼板的实心底面
 * （板底 ≈ 层高 −0.06m，比踏面高不到 1.8m），胶囊撞板底被截停。
 * 现在洞口 = 梯段包围盒 + 两端余量，由 buildBuilding 用同一组
 * `stairMetrics` 算出，楼梯与洞口不可能再各说各话。
 */
function buildSlab(
  out: BoxDef[],
  cx: number, cz: number,
  width: number, depth: number,
  y: number,
  slot: { x0: number; x1: number; z0: number; z1: number },
): void {
  const hx = width / 2 - WALL_HALF_T;
  const hz = depth / 2 - WALL_HALF_T;

  const push = (x0: number, x1: number, z0: number, z1: number) => {
    if (x1 - x0 < 0.05 || z1 - z0 < 0.05) return;
    out.push({
      x: cx + (x0 + x1) / 2, y, z: cz + (z0 + z1) / 2,
      hx: (x1 - x0) / 2, hy: SLAB_T / 2, hz: (z1 - z0) / 2,
      kind: 'building', variant: 'roof', shadow: false,
    });
  };

  /// 洞口北侧整条
  push(-hx, hx, -hz, slot.z0);
  /// 洞口南侧整条
  push(-hx, hx, slot.z1, hz);
  /// 洞口西侧、东侧两条（夹在南北之间）
  push(-hx, slot.x0, slot.z0, slot.z1);
  push(slot.x1, hx, slot.z0, slot.z1);
}

/**
 * 生成一架**视觉梯子**（无碰撞，climb:true）。
 *
 * 用户反馈链：楼梯踏步"碰撞体积太大、必须跳才能上" → 改踏步高度、
 * 修楼层偏移后仍不跟手 → 最终方案：**干脆删掉楼梯**，全部换成
 * CS2 式梯子 —— 攀爬不靠碰撞走台阶，靠 PlayerMotor 的梯子状态机
 * （按住 W 上行 / S 下行），梯子在物理上**完全不存在**，
 * 所以永远不可能"顶脚"或"卡住"。
 *
 * 几何：两根竖梁 + 若干横档，立在洞口贴墙一侧。
 * 顶部多出 0.9m 的梁头是"抓握段"（CS2 梯子也有出梯扶手）。
 */
function buildLadderVisual(
  out: BoxDef[],
  cx: number, cz: number,
  dirX: number, dirZ: number,
  baseY: number, rise: number,
): void {
  const HALF_W = 0.4;           // 竖梁间距（半）
  const T = 0.05;               // 梁截面
  const runBack = -0.45;        // 梯子贴向洞口起点侧（墙侧）
  const px = -dirZ, pz = dirX;  // 垂直于上行方向
  const bx = cx + dirX * runBack;
  const bz = cz + dirZ * runBack;
  const H = rise + 0.9;

  for (const s of [-1, 1]) {
    out.push({
      x: bx + px * HALF_W * s, y: baseY + H / 2, z: bz + pz * HALF_W * s,
      hx: T, hy: H / 2, hz: T,
      kind: 'building', variant: 'ladder', shadow: false, climb: true,
    });
  }
  /// 横档：0.45m 一根（视觉足够，mesh 数受控）
  const rungY0 = baseY + 0.5;
  const rungN = Math.max(2, Math.floor((rise + 0.3) / 0.45));
  for (let i = 0; i < rungN; i++) {
    const y = rungY0 + i * 0.45;
    out.push({
      x: bx, y, z: bz,
      hx: Math.abs(dirX) > 0.5 ? 0.05 : HALF_W,
      hy: 0.04,
      hz: Math.abs(dirZ) > 0.5 ? 0.05 : HALF_W,
      kind: 'building', variant: 'ladder', shadow: false, climb: true,
    });
  }
}

function buildBuilding(spec: BuildingSpec, ladders: LadderZone[]): BoxDef[] {
  const { cx, cz, width, depth } = spec;
  const halfW = width / 2;
  const halfD = depth / 2;
  const t = WALL_HALF_T;
  const floors = Math.max(1, spec.floors ?? 1);
  const floorH = spec.height;
  const boxes: BoxDef[] = [];
  const doors = spec.doors ?? [];
  const stairSide = spec.stairSide ?? 'east';

  /**
   * 梯洞（局部坐标）。1.0 × 1.4 米：
   * - 宽 1.0 容得下胶囊（半径 0.3）+ 左右摆位；
   * - 深 1.4 让"出梯迈步"有落脚地（洞太小会一脚踩空掉回下层）。
   * 贴墙布置，离墙 0.35 + 洞深半 0.7 + 余量 —— 攀爬者背贴梯梁。
   */
  const SLOT_W = 1.0, SLOT_D = 1.4;
  const inset = WALL_HALF_T + SLOT_D / 2 + 0.35;
  let wellX = 0, wellZ = 0;
  let dirX = 0, dirZ = 1;
  if (stairSide === 'east') { wellX = halfW - inset; wellZ = -halfD + inset; dirX = 0; dirZ = 1; }
  else if (stairSide === 'west') { wellX = -halfW + inset; wellZ = -halfD + inset; dirX = 0; dirZ = 1; }
  else if (stairSide === 'north') { wellX = halfW - inset; wellZ = -halfD + inset; dirX = -1; dirZ = 0; }
  else { wellX = halfW - inset; wellZ = halfD - inset; dirX = -1; dirZ = 0; }

  const px = Math.abs(dirX) > 0.5 ? 0 : 1; // 垂直方向分量轴
  const pw = SLOT_W / 2 + 0.15, pd = SLOT_D / 2;
  /**
   * 梯洞矩形（局部坐标）：SLOT_D 沿上行方向、SLOT_W 横向。
   * 方向判断必须用 dirX/dirZ（上行轴），别用 px —— 写反过一次，
   * north/south 塔的洞口变成"横躺"，攀爬区域与梯梁完全错位。
   */
  const slot = dirZ !== 0
    ? { x0: wellX - pw, x1: wellX + pw, z0: wellZ - pd, z1: wellZ + pd }
    : { x0: wellX - pd, x1: wellX + pd, z0: wellZ - pw, z1: wellZ + pw };
  void px;

  /// 楼太小放不下梯洞就单层（哨所 7×6.5 是下限，放得下）
  const ihx = halfW - WALL_HALF_T, ihz = halfD - WALL_HALF_T;
  const fitsLadder = floors > 1 &&
    slot.x0 > -ihx && slot.x1 < ihx && slot.z0 > -ihz && slot.z1 < ihz;

  for (let f = 0; f < floors; f++) {
    const baseY = f * floorH;
    /**
     * 只有**首层**有外门。上层没有门洞 —— 
     * 把门洞复制到每一层会得到"悬在半空的洞"，
     * 从外面看是一排黑方块，很怪；真实楼房上层也只有窗。
     */
    const levelDoors = f === 0 ? doors : [];
    makeWall(boxes, spec, 'north', 'x', cz - halfD, width, floorH, baseY, levelDoors);
    makeWall(boxes, spec, 'south', 'x', cz + halfD, width, floorH, baseY, levelDoors);
    makeWall(boxes, spec, 'east', 'z', cx + halfW, depth, floorH, baseY, levelDoors);
    makeWall(boxes, spec, 'west', 'z', cx - halfW, depth, floorH, baseY, levelDoors);

    /// 楼板 + 梯洞 + 梯子（最后一层之上不需要）
    if (f < floors - 1) {
      if (fitsLadder) {
        buildSlab(boxes, cx, cz, width, depth, baseY + floorH, slot);
        buildLadderVisual(
          boxes, cx + wellX, cz + wellZ, dirX, dirZ,
          baseY, floorH + SLAB_T,
        );
        /**
         * 攀爬区域：世界坐标。竖直区间从**本层地面 −0.3**（踩空掉落
         * 途中也能被捕获，等于 CS2 的"落到梯子上抓住"）到
         * **上层踏面 +0.6**（出洞后还能继续爬一点站上平台）。
         * 水平矩形比洞口宽 0.35 —— 站在洞边按空格就该吸附，
         * 不必精确站进洞里。
         */
        /**
         * 踏面（楼板顶面）精确高度：
         * - 下层（本层 f）：首层地面 = baseY；f≥1 时脚下是上一洞楼板，
         *   其中心在 baseY、顶面在 baseY + SLAB_T/2。
         * - 上层：本洞楼板中心 baseY + floorH，顶面 +SLAB_T/2。
         * 攀爬结束会把胶囊放到"脚 = 踏面"，若取成板心会**嵌进板里
         * 6cm**，出梯即被控制器卡死（比上不去更糟）。
         */
        const floorTop = f === 0 ? baseY : baseY + SLAB_T / 2;
        const ceilTop = baseY + floorH + SLAB_T / 2;
        /**
         * 出梯落点：沿出梯方向越过洞口边缘 0.6m（井心 +1.3m）。
         * 两个夹逼条件：
         * - 太近（旧值 1.15）：落点还站在捕获区里，而玩家上梯全程
         *   按着 W（朝梯方向），滑出完成后输入恢复水平行走 = 继续
         *   朝洞走 → 0.3s 后踩空掉回一楼。这是"上完梯又摔下来"的根因。
         * - 太远（>1.5）：哨塔/钟楼 6.2m 面宽放不下（内墙距 1.85m，
         *   胶囊半径 0.3，落点离远墙只剩 0.15 会卡墙）。
         * 1.3m 时落点距近侧内墙 0.55m、距洞沿 0.6m，配合电机侧的
         * "站稳缓冲"彻底解决回踩掉落。
         */
        ladders.push({
          x: cx + wellX, z: cz + wellZ,
          /**
           * 交互区边距 0.55：**必须大于胶囊半径 0.3**。
           * 抓梯现在要求"脚踩实地板"，站在楼板上的人离洞心至少
           * 0.7（洞口半深）+ 一点点，边距给 0.2 时人根本没站进判定区，
           * 按空格毫无反应；0.55 让"站在洞沿一脚宽的位置"也能上梯，
           * 同时出梯落点（+1.3）仍在区外，不会一下梯就被重新抓回去。
           */
          hx: (slot.x1 - slot.x0) / 2 + 0.55,
          hz: (slot.z1 - slot.z0) / 2 + 0.55,
          bottomY: floorTop,
          topY: ceilTop,
          /**
           * E 键交互的判定区间（不再是坠落磁吸捕获区）。
           * 上下各放 0.6m：站在洞口旁的板上/洞下按空格都应该够得着。
           */
          y0: floorTop - 0.6,
          y1: ceilTop + 0.6,
          dirX, dirZ,
          exitX: cx + wellX + dirX * 1.3,
          exitZ: cz + wellZ + dirZ * 1.3,
          building: `楼房@(${cx},${cz}) L${f + 1}→${f + 2}`,
        });
      } else {
        /// 放不下梯子就整层实心楼板（不能留洞 —— 玩家会掉下去且爬不上来）
        buildSlab(boxes, cx, cz, width, depth, baseY + floorH,
          { x0: 1e6, x1: 1e6 + 1, z0: 1e6, z1: 1e6 + 1 });
      }
    }
  }

  // ---- 屋顶 ----
  const totalH = floorH * floors;
  if (spec.roof === false) return boxes;
  const kind: RoofKind = spec.roofKind ?? 'gable';
  /// 屋脊高度按宽度推算：坡度约 0.42，是民居屋顶的常见坡度
  const rise = spec.roofRise ?? Math.min(width * 0.42, 6.5);

  if (kind === 'gable') {
    buildGableRoof(boxes, cx, cz, width, depth, totalH, rise, spec.roofTint);
  } else if (kind === 'hip') {
    buildHipRoof(boxes, cx, cz, width, depth, totalH, rise, spec.roofTint);
  } else if (kind === 'spire') {
    buildSpire(boxes, cx, cz, width, totalH, rise, spec.roofTint);
  } else {
    boxes.push({
      x: cx, y: totalH + 0.15, z: cz,
      hx: halfW + t, hy: 0.15, hz: halfD + t,
      kind: 'building', variant: 'roof', shadow: true,
    });
  }

  decorateFacade(boxes, spec, totalH, floors, floorH);

  return boxes;
}

/**
 * 教堂：中殿 + 双坡屋顶 + 钟楼尖塔 + 侧廊。
 *
 * ## 为什么单独一个函数而不是硬塞进 BuildingSpec
 *
 * 教堂的形体是**组合体**：一个长中殿、一个更矮更窄的侧廊、
 * 一个凸出的钟楼，三者屋顶形式还不同。
 * 用 BuildingSpec 拼三栋会得到"三个独立小屋挨在一起"，
 * 屋顶交界处会出现三条互不相干的檐口 —— 一眼就是拼的。
 *
 * 这里显式写三段，并让中殿与侧廊**共用同一面墙**
 * （侧廊贴在中殿南墙上，中殿那面墙不开门），
 * 于是内部是连通的一整个空间，符合教堂的观感。
 *
 * 尺寸取 22×11m 中殿 + 4.5m 宽侧廊，钟楼 6×6m 高 19m ——
 * 在 72m 场地里刚好成为天际线的最高点，从出生点就能看见。
 */
function buildChurch(ladders: LadderZone[]): BoxDef[] {
  const boxes: BoxDef[] = [];
  /**
   * 教堂配色：白灰泥 + 蓝板岩。
   *
   * 白色是石灰抹面教堂的本色（用户嫌"砌块米色"难看，教堂必须先跳出这片土黄）；
   * 板岩瓦是**深蓝灰**（0x4d5666）—— 瓦片底图近白，tint 就是观感色，
   * 不再需要旧的"乘砌块均值反算浅一档"。
   */
  const CHURCH_WALL = 0xefe9da;
  const CHURCH_ROOF = 0x4d5666;

  // ---- 中殿（长轴沿 x，东西向）----
  const naveCx = -26, naveCz = -10;
  const naveW = 22, naveD = 11;
  const naveH = 7.5;
  const naveWalls: BuildingSpec = {
    cx: naveCx, cz: naveCz, width: naveW, depth: naveD, height: naveH,
    floors: 1,
    doors: [
      /// 正门朝西（面向主路一侧）：2.8m 双开大门，教堂尺度但不过分
      { side: 'west', offset: 0, width: 2.8, height: 3.3 },
      /// 南侧廊门
      { side: 'south', offset: -5, width: 1.8, height: 2.6 },
    ],
    windows: true,
    /**
     * 南墙 = 侧廊的共用墙（侧廊是室内空间，不是外立面）；
     * 西墙 = 钟楼东墙（同面共线）。这两面开窗的话，洞后
     * 紧贴另一堵实墙 —— 远看是一块黑板，实测被探针判"窗被挡住"。
     */
    windowlessSides: ['south', 'west'],
    roof: false,
    style: 'church',
    wallTint: CHURCH_WALL,
  };
  boxes.push(...buildBuilding(naveWalls, ladders));
  /// 中殿屋顶：坡高 4.6m，屋脊明显高于墙顶
  buildGableRoof(boxes, naveCx, naveCz, naveW, naveD, naveH, 4.6, CHURCH_ROOF);

  // ---- 侧廊（贴南墙，矮一截）----
  const aisleD = 4.4;
  const aisleCz = naveCz + naveD / 2 + aisleD / 2;
  const aisleH = 4.0;
  /**
   * 侧廊与中殿之间**不建墙** —— 那一面由中殿自己的南墙承担。
   * 于是本段只生成东/西/南三面墙（north 面用零长度隐去）。
   */
  const aisleSpec: BuildingSpec = {
    cx: naveCx, cz: aisleCz, width: naveW, depth: aisleD, height: aisleH,
    doors: [
      { side: 'south', offset: 4, width: 1.8, height: 2.5 },
      /**
       * 东门宽度必须小于侧廊进深方向的可用长度。
       *
       * 侧廊 depth = 4.4m，东墙的 span 就是 4.4m，
       * 门宽 2.0 居中本来放得下 —— 但 makeWall 会把 offset 夹进
       * [−span/2+w/2, span/2−w/2] = [−1.2, 1.2]，落在 0 是合法的。
       * 报错的是"超出教堂中殿墙面"：因为 side='east' 的墙在
       * x = naveCx + naveW/2 = −15，而门楣沿 z 展开跨度 2.0m ——
       * 判据这里把"东西墙"的跨度拿去和"南北向范围"比了。
       * 收窄到 1.6m 并偏移到 −0.6，两侧都留余量，判据就干净了。
       */
      { side: 'east', offset: -0.6, width: 1.6 },
    ],
    windows: true,
    roof: false,
    style: 'church',
    wallTint: CHURCH_WALL,
  };
  /// 手工只加三面（避开与中殿共用的一面）
  makeWall(boxes, aisleSpec, 'south', 'x', aisleCz + aisleD / 2, naveW, aisleH, 0, aisleSpec.doors ?? []);
  makeWall(boxes, aisleSpec, 'east', 'z', naveCx + naveW / 2, aisleD, aisleH, 0, aisleSpec.doors ?? []);
  makeWall(boxes, aisleSpec, 'west', 'z', naveCx - naveW / 2, aisleD, aisleH, 0, aisleSpec.doors ?? []);
  /// 侧廊单坡简化成矮的四坡（视觉上是被中殿屋檐压住的小披檐）
  buildHipRoof(boxes, naveCx, aisleCz, naveW, aisleD, aisleH, 1.6, CHURCH_ROOF);

  // ---- 钟楼（西立面正中，与中殿**共墙**）----
  /**
   * 塔心 x = 中殿西墙所在 −37 − 半塔宽 ⇒ 塔东墙与中殿西墙**同面共线**。
   * 中殿正门（west, offset 0）与塔东墙门（east, offset 0, 同宽同高）
   * 洞洞对齐 —— 穿过正门先进塔内门厅，再进中殿，是教堂西塔的标准平面。
   *
   * 两墙盒在同一平面重叠（0.7m 厚的同位墙），由 `church-nave` 组放行。
   *
   * 历史教训：第一版让塔身插进中殿 1.2m（`+1.2`），于是
   * 塔的东墙成为一段横在中殿内部的实墙 —— 正门洞被塔的实心墙段
   * 挡住（视觉上"门后还有一堵墙"），且塔墙/楼板/檐口与中殿山墙
   * 大面积相交（13 条重叠 FAIL）。共墙方案同时解决可达性与几何冲突。
   */
  const towerW = 6.2;
  const towerH = 15.0;
  const towerCx = naveCx - naveW / 2 - towerW / 2;
  const towerCz = naveCz;
  /**
   * 4 层 × 3.75m，不是 3 层 × 5m。
   *
   * 直梯的可达高度受塔内水平空间封顶：0.36m 踏步 × 3.75m 层高
   * ≈ 10 级 × 0.34m 深 = 3.4m 梯段，6.2m 的塔身刚好放得下
   * （含洞口余量）。若层高 5m，梯段要 4.5m，洞口顶穿外墙 ——
   * 生成器会判定"放不下楼梯"退化为实心楼板，塔就上不去了。
   */
  const towerFloors = 4;
  const towerSpec: BuildingSpec = {
    cx: towerCx, cz: towerCz, width: towerW, depth: towerW,
    height: towerH / towerFloors,
    floors: towerFloors,
    doors: [
      /// 塔外正门（朝西）
      { side: 'west', offset: 0, width: 1.8, height: 2.8 },
      /// 与中殿连通的门洞：必须与 nave west 门同 offset/width/height
      { side: 'east', offset: 0, width: 2.8, height: 3.3 },
      /// 南侧后门
      { side: 'south', offset: 0, width: 1.6, height: 2.4 },
    ],
    windows: true,
    /**
     * 东墙 = 中殿西墙（同面共线，塔门与正门洞洞对齐）。这一面是
     * 室内共墙：开窗会开进中殿，且中殿门楣/坡屋面正好糊在窗上
     * （探针实测：窗心落在 doorFrame 盒内、外视线被 roof 盒切断）。
     */
    windowlessSides: ['east'],
    roof: false,
    climb: 'ladder',
    stairSide: 'north',
    style: 'church',
    wallTint: CHURCH_WALL,
  };
  boxes.push(...buildBuilding(towerSpec, ladders));
  /// 尖塔：8m 高的锥顶 + 十字架
  buildSpire(boxes, towerCx, towerCz, towerW * 0.92, towerH, 8.5, CHURCH_ROOF);

  return boxes;
}

/**
 * 窗套 + 窗棂 + 窗台（全窗洞通用，含教堂）。
 *
 * 参考图里的窗之所以"不简陋"，靠的是三件事：白色窗套把洞描边、
 * 十字窗棂把大玻璃分格、底下的窗台板在墙面投一条窄影。
 * 全部按 `WINDOW_OPENINGS` 的洞心/宽高生成，纯视觉盒体 ——
 * 不挡"洞是真挖穿"的结构判定（探针只看非 visual 盒体）。
 *
 * 窗棂放在洞内、靠近外表面的平面（距外表面 0.10m）：
 * 放在墙中面会被 0.7m 深的洞口侧壁吃掉对比，放在外表面又会
 * 和墙套共面。3.6m 的超大窗（办公楼/主楼）加两条立梃三分格。
 */
function decorateWindows(out: BoxDef[]): void {
  for (const w of WINDOW_OPENINGS) {
    /**
     * 坐标约定与 makeWall 的登记一致：N/S 窗（nx=0）沿 x 排布、
     * 墙面在 z=w.z±0.35；E/W 窗（nz=0）沿 z 排布、墙面在 x=w.x±0.35。
     * put 的第一参 alongC 是**沿墙**偏移（N/S→x，E/W→z），
     * 第二参 outD 是**离外表面**的外凸量（一律沿法向）。
     */
    const nsWindow = w.nx === 0;
    const hw = w.w / 2, hh = w.h / 2;
    const put = (
      alongC: number, outD: number, y: number,
      alongHalf: number, yHalf: number, outHalf: number,
    ) => {
      if (nsWindow) {
        trimBox(out, w.x + alongC, y, w.z + w.nz * (WALL_HALF_T + outD), alongHalf, yHalf, outHalf);
      } else {
        trimBox(out, w.x + w.nx * (WALL_HALF_T + outD), y, w.z + alongC, outHalf, yHalf, alongHalf);
      }
    };
    /// 窗台（最外凸的一件：雨滴线，下沿会在墙上留窄影）
    put(0, 0.02, w.y - hh - 0.07, hw + 0.20, 0.07, 0.13);
    /// 侧窗套 / 顶窗套
    put(-(hw + 0.06), 0.01, w.y, 0.06, hh, 0.08);
    put(hw + 0.06, 0.01, w.y, 0.06, hh, 0.08);
    put(0, 0.01, w.y + hh + 0.06, hw + 0.14, 0.06, 0.08);
    /// 窗棂：一横一竖；超宽窗改成"三竖一横"的六格窗
    const muntinD = -(WALL_HALF_T - 0.10);
    put(0, muntinD, w.y, 0.022, hh - 0.02, 0.015);
    put(0, muntinD, w.y, hw - 0.02, 0.022, 0.015);
    if (w.w > 2.6) {
      put(-w.w / 6, muntinD, w.y, 0.018, hh - 0.02, 0.015);
      put(w.w / 6, muntinD, w.y, 0.018, hh - 0.02, 0.015);
    }
  }
}

/**
 * 门套 + 雨棚 + 门头灯（全部门，含教堂）。
 *
 * 雨棚外挑 0.6m、门套外凸 9cm；两盏小灯笼挂在门套外侧，
 * 黄昏时由 SceneManager 的 `lamp` 自发光材质点亮。
 * 灯的位置卡在"门套外 0.24m"：多数门边是 0.5~0.6m 的墙垛，
 * 更远就会压到相邻窗套上（办公楼西门的墙垛只有 0.5m，实测过）。
 */
function decorateDoors(out: BoxDef[]): void {
  for (const d of DOOR_OPENINGS) {
    const c = doorWallCenter(d);
    const ox = d.side === 'east' ? 1 : d.side === 'west' ? -1 : 0;
    const oz = d.side === 'south' ? 1 : d.side === 'north' ? -1 : 0;
    const hw = d.width / 2;
    const y0 = d.baseY;
    /** 同 decorateWindows：alongC 沿墙（N/S→x，E/W→z），outD 沿外法向。 */
    const put = (
      alongC: number, outD: number, y: number,
      alongHalf: number, yHalf: number, outHalf: number,
      variant: 'trim' | 'lamp' = 'trim',
    ) => {
      if (oz !== 0) {
        trimBox(out, c.x + alongC, y, c.z + oz * (WALL_HALF_T + outD), alongHalf, yHalf, outHalf, variant);
      } else {
        trimBox(out, c.x + ox * (WALL_HALF_T + outD), y, c.z + alongC, outHalf, yHalf, alongHalf, variant);
      }
    };
    /// 门套：左右门柱 + 顶板
    for (const s of [-1, 1]) put(s * (hw + 0.06), 0.01, y0 + d.height / 2, 0.06, d.height / 2, 0.09);
    put(0, 0.01, y0 + d.height + 0.07, hw + 0.13, 0.07, 0.09);
    /// 雨棚：外挑 0.6m 的白板 + 两支檐下牛腿
    put(0, 0.30, y0 + d.height + 0.22, hw + 0.28, 0.05, 0.33);
    for (const s of [-1, 1]) put(s * (hw - 0.02), 0.16, y0 + d.height + 0.02, 0.05, 0.14, 0.16);
    /// 门头灯 ×2
    const ly = y0 + Math.min(2.05, d.height - 0.25);
    for (const s of [-1, 1]) put(s * (hw + 0.24), 0.05, ly, 0.05, 0.09, 0.06, 'lamp');
  }
}

/**
 * 基地建筑清单（楼房化 + 坡屋顶 + 教堂）。
 *
 * ## 场地为什么扩到 96×96
 *
 * 原场地 72×72（5184 m²）在塞进教堂（中殿 22×11 + 钟楼）之后，
 * 可用空地只剩不到 1800 m²，楼与楼之间会挤到走不过去。
 * 用户要求"建成楼房 + 教堂 + 植被更密"，这三件事都要地。
 *
 * 96×96 = 9216 m²，净增 4032 m²，正好容下：
 * - 教堂 22×15（含侧廊）占西北
 * - 三栋多层楼房（3~4 层）
 * - 疏散通道、街区绿化、外围树林
 *
 * 扩张是**对称的**（各边 +12m），所以出生点相对场地的比例没变，
 * 主路仍在 x=0，东西路仍在 z=12 —— 动线不变。
 */
const BUILDINGS: BuildingSpec[] = [
  /**
   * 东侧办公楼：三层，是最"正规"的一栋。
   * 门朝西（面向主路），楼梯贴西墙内侧一条直跑上到三层。
   */
  {
    cx: 20, cz: -6, width: 14, depth: 11, height: 3.9,
    floors: 3,
    doors: [
      { side: 'west', offset: 0, width: 2.4, height: 2.8 },
      { side: 'north', offset: -3.5, width: 1.6 },
    ],
    windows: true,
    /// 三层办公楼：整层通透的大窗（窗宽约 3.6m，窗洞高约 2.6m）
    windowScale: 1.9,
    windowSillFrac: 0.24,
    windowTopFrac: 0.90,
    roofKind: 'hip',
    stairSide: 'west',
    style: 'standard',
    name: '办公楼',
    /// 立面精装：二层西阳台（面向主路 —— 黄昏灯火与"看风景"的主角立面）
    balconies: [{ side: 'west', floor: 1, width: 4.6 }],
    /// 冷白抹灰 + 石墨四坡瓦（办公楼是全区最"正规"的一栋）
    wallTint: 0xd9dbda,
    roofTint: 0x55606c,
  },
  /**
   * 东北主楼：四层，场地最高的人工建筑（除教堂钟楼）。
   * 屋顶用双坡 —— 与办公楼的四坡形成对比，天际线才不单调。
   */
  {
    cx: 24, cz: -30, width: 15, depth: 11, height: 3.7,
    floors: 4,
    doors: [
      { side: 'south', offset: 0, width: 2.6, height: 2.9 },
      { side: 'west', offset: 3, width: 1.8 },
      { side: 'east', offset: -2, width: 1.8 },
    ],
    windows: true,
    /// 四层主楼：窗洞再放大一档（宽约 3.8m、高约 2.4m），高处看风景
    windowScale: 2.0,
    windowSillFrac: 0.24,
    windowTopFrac: 0.90,
    roofKind: 'gable',
    stairSide: 'east',
    style: 'standard',
    name: '东北主楼',
    /// 立面精装：二层西侧观景阳台（四层主楼的"看风景"位）
    balconies: [{ side: 'west', floor: 1, width: 4.8 }],
    /// 暖沙色抹灰 + 深石墨双坡瓦
    wallTint: 0xd2c9b4,
    roofTint: 0x4f555b,
  },
  /**
   * 西南仓库：大跨度两层，南、北双开大门方便"横穿"。
   * 屋顶坡高给到 5.2m（跨度大，屋顶自然更高）。
   */
  {
    cx: -22, cz: -34, width: 18, depth: 10, height: 4.2,
    floors: 2,
    doors: [
      { side: 'south', offset: 4, width: 3.0, height: 3.2 },
      { side: 'north', offset: -4, width: 2.4, height: 2.8 },
      { side: 'east', offset: 0, width: 2.0, height: 2.4 },
    ],
    windows: true,
    roofKind: 'gable',
    roofRise: 5.2,
    stairSide: 'east',
    style: 'standard',
    name: '仓库',
    /// 旧仓库：灰褐抹灰 + 深苔绿铁皮瓦
    wallTint: 0xc4b9a2,
    roofTint: 0x525a54,
  },
  /**
   * 东南哨塔：三层小体量，用梯子上楼（占地小、更像军事设施）。
   * 尖顶 —— 高瘦体量配尖顶才有"塔"的感觉。
   */
  {
    cx: 30, cz: 32, width: 6.4, depth: 6.4, height: 3.6,
    floors: 3,
    doors: [
      { side: 'west', offset: 0, width: 1.4 },
      { side: 'south', offset: 0, width: 1.4 },
    ],
    windows: true,
    roofKind: 'spire',
    roofRise: 4.2,
    climb: 'ladder',
    stairSide: 'north',
    style: 'standard',
    name: '哨塔',
    /// 哨塔：奶白抹灰 + 深蓝灰尖顶（军哨感）
    wallTint: 0xd5cdb9,
    roofTint: 0x46505a,
  },
  /// 哨所：主路东侧路口的单层岗哨（保留一处"低矮"对比，否则全是高楼）
  {
    cx: 14, cz: 30, width: 7, depth: 6.5, height: 3.2,
    doors: [
      { side: 'west', offset: 0, width: 1.6 },
      { side: 'north', offset: 0, width: 1.4 },
    ],
    windows: true,
    roofKind: 'gable',
    roofRise: 2.4,
    style: 'standard',
    name: '哨所',
    wallTint: 0xcec5ae,
    roofTint: 0x7d5a46,
  },
  /**
   * 西南生活楼：两层，守住出生点左手边的街口。
   * 放在房区最西南角，与仓库（楼房#3）之间留 7m 巷道。
   */
  {
    cx: -40, cz: 38, width: 12, depth: 10, height: 3.6,
    floors: 2,
    doors: [
      { side: 'west', offset: 0, width: 1.8 },
      { side: 'south', offset: 2, width: 1.6 },
    ],
    windows: true,
    roofKind: 'hip',
    stairSide: 'east',
    style: 'standard',
    name: '生活楼',
    /// 生活楼：暖米白 + 深紫灰四坡瓦
    wallTint: 0xdacfb8,
    roofTint: 0x565260,
  },
  /**
   * ---- 村庄村舍（C1~C4，单层坡顶民居）----
   *
   * 用户："房屋和环境有点不合理"——六栋功能楼之间原本是大片空草坪，
   * 没有任何"住人的痕迹"。四栋村舍补上生活该有的密度：
   * 每栋单层、双门、带菜园/院墙/水井，门前小径接到街上（见 TRAILS）。
   *
   * 选址几何（全部避开路面 1.5m 净空与既有建筑）：
   * - C1 (−16,24) 东门朝主路，与哨所(14,30)隔街相望；
   * - C2 (−29,31) 在 C1 西侧，两家后院相邻；
   * - C3 (25,20.6) 在东西路南侧，东门朝主路；
   * - C4 (−18,38.5) 守出生点西侧，与生活楼(−40,38)成巷。
   * C3 的屋面挑檐距东西路净空边 (z=16.5) 仅 0.3m 余量 —— 探针按 1.5m
   * 净空校验，合法但贴边，改动时先跑 `node tools/run.mjs layout`。
   */
  {
    cx: -16, cz: 24, width: 8, depth: 6.5, height: 2.75,
    doors: [
      { side: 'east', offset: 0, width: 1.3, height: 2.05 },
      { side: 'north', offset: 0, width: 1.2, height: 2.0 },
    ],
    windows: true,
    roofKind: 'gable',
    roofRise: 2.7,
    style: 'standard',
    name: '村舍#1',
    /// 奶黄抹灰 + 陶土红瓦
    wallTint: 0xe6d1a4,
    roofTint: 0x8f5a43,
  },
  {
    cx: -29, cz: 31, width: 8, depth: 6, height: 2.75,
    doors: [
      { side: 'east', offset: 0, width: 1.3, height: 2.05 },
      { side: 'south', offset: 0, width: 1.2, height: 2.0 },
    ],
    windows: true,
    roofKind: 'gable',
    roofRise: 2.7,
    style: 'standard',
    name: '村舍#2',
    /// 灰绿抹灰 + 赭石瓦
    wallTint: 0xc4caa2,
    roofTint: 0x98644e,
  },
  {
    cx: 25, cz: 20.6, width: 8, depth: 6.5, height: 2.75,
    doors: [
      { side: 'west', offset: 0, width: 1.3, height: 2.05 },
      { side: 'north', offset: 0, width: 1.2, height: 2.0 },
    ],
    windows: true,
    roofKind: 'gable',
    roofRise: 2.7,
    style: 'standard',
    name: '村舍#3',
    /// 土黄抹灰 + 深赭瓦
    wallTint: 0xd8be8e,
    roofTint: 0x84523d,
  },
  {
    cx: -18, cz: 38.5, width: 8, depth: 6, height: 2.7,
    doors: [
      { side: 'east', offset: 0, width: 1.3, height: 2.05 },
      { side: 'south', offset: 0, width: 1.2, height: 2.0 },
    ],
    windows: true,
    roofKind: 'gable',
    roofRise: 2.6,
    style: 'standard',
    name: '村舍#4',
    /// 粉米色抹灰 + 陶土红瓦
    wallTint: 0xd6b79c,
    roofTint: 0x9a6750,
  },
];

/**
 * 全部建筑盒体（楼房 + 教堂三段）与攀爬梯区域。
 *
 * ## 楼内交通是 CS2 式梯子，不是楼梯（用户拍板）
 *
 * 演进过程：
 * 1. 盒子拼的直跑楼梯 —— 踏步"碰撞体积太大、必须跳才能上"；
 * 2. 修了踏步高度/楼层偏移/洞口尺寸，仍不够跟手；
 * 3. 最终：**删掉全部楼梯几何**。梯子是纯视觉（climb:true，
 *    物理层跳过），攀爬由 PlayerMotor 状态机直接移动胶囊 ——
 *    没有碰撞就不可能被卡，"按 W 就上、按 S 就下、松手停在梯上"。
 * LADDERS 是这份布局的副产物，运行时（PlayerMotor）与工具
 * （probe-layout 可达性断言）读同一份。
 */
const LADDER_ZONES: LadderZone[] = [];
const BUILDING_BOXES: BoxDef[] = [
  ...BUILDINGS.flatMap((b) => buildBuilding(b, LADDER_ZONES)),
  ...buildChurch(LADDER_ZONES),
];

/** 全场攀爬梯区域（每栋多层楼每层间一架）。 */
export const LADDERS: readonly LadderZone[] = LADDER_ZONES;

/**
 * 共墙门洞去重：教堂中殿西墙与钟楼东墙同面共线（x=−37），两个
 * `makeWall` 各自登记了一樘同尺寸的门 —— 平面图上它们本来就是
 * **同一个门洞**。不去重的话 DoorSystem 会在同一点叠两块门板，
 * 开门动画一交叉就穿帮。保留先登记的一樘（中殿西门，朝中殿内开）。
 */
{
  for (let i = DOOR_OPENINGS.length - 1; i > 0; i--) {
    const a = DOOR_OPENINGS[i];
    const ca = doorWallCenter(a);
    const dup = DOOR_OPENINGS.slice(0, i).some((b) => {
      const cb = doorWallCenter(b);
      return (
        Math.abs(ca.x - cb.x) < 0.05 &&
        Math.abs(ca.z - cb.z) < 0.05 &&
        Math.abs(a.baseY - b.baseY) < 0.05 &&
        Math.abs(a.width - b.width) < 0.05 &&
        Math.abs(a.height - b.height) < 0.05
      );
    });
    if (dup) DOOR_OPENINGS.splice(i, 1);
  }
}

/// —— 立面精装：窗套/窗棂、门套/雨棚/门头灯 ——
/// 纯视觉盒（visual:true），不做碰撞也不参与结构断言；
/// 必须在去重之后跑，否则共墙门洞会多出一圈贴皮门套。
{
  const trims: BoxDef[] = [];
  decorateWindows(trims);
  decorateDoors(trims);
  BUILDING_BOXES.push(...trims);
}

/** 全场窗洞（空窗；探针用 `node tools/run.mjs windows` 验真穿透/无遮挡）。 */
export const WINDOWS: readonly WindowOpening[] = WINDOW_OPENINGS;

/** 全部门洞（E 交互；DoorSystem 的视觉与运动学碰撞共用这一份）。 */
export const DOORS: readonly DoorOpening[] = DOOR_OPENINGS;

/**
 * 门前净空区（世界坐标 AABB）。
 *
 * 用户："门前不要有障碍物，包括围栏"。每个门洞沿外法线方向留出
 * 3.2m 深、门宽 + 两侧各 0.9m 的空地：
 * - 围栏生成后按这些矩形切开（不会出现"院门开着、两侧围栏还夹着"）；
 * - 树与地被也读同一份数据，门前不会冒出草墙或树冠。
 *
 * 三处净空来自同一份数据，避免"门开了、草还堵着"。
 */
export interface DoorApproach {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
}

/** 净空深度（米）：从墙中面往外。 */
const APPROACH_DEPTH = 3.2;
/** 门洞两侧的额外净宽（米）。 */
const APPROACH_SIDE = 0.9;

const OUTWARD: Record<WallSide, [number, number]> = {
  north: [0, -1],
  south: [0, 1],
  west: [-1, 0],
  east: [1, 0],
};

export const DOOR_APPROACHES: DoorApproach[] = DOORS.map((d) => {
  const c = doorWallCenter(d);
  const [ox, oz] = OUTWARD[d.side];
  const halfW = d.width / 2 + APPROACH_SIDE;
  return {
    cx: c.x + (ox * APPROACH_DEPTH) / 2,
    cz: c.z + (oz * APPROACH_DEPTH) / 2,
    hx: Math.abs(ox) > 0 ? APPROACH_DEPTH / 2 : halfW,
    hz: Math.abs(oz) > 0 ? APPROACH_DEPTH / 2 : halfW,
  };
});

/** 点是否落在某个门前净空区内（pad 为额外外扩）。 */
export function insideDoorApproach(x: number, z: number, pad = 0): boolean {
  for (const a of DOOR_APPROACHES) {
    if (Math.abs(x - a.cx) < a.hx + pad && Math.abs(z - a.cz) < a.hz + pad) return true;
  }
  return false;
}

/**
 * 建筑体量清单（供验收工具使用）。
 *
 * ## 为什么必须导出，而不是让探针从盒体反推
 *
 * 坡屋顶由 9~12 层递减薄盒堆成，楼板又是四块拼接 ——
 * 一栋楼会产生 40+ 个盒体。探针原来按"一个 roof 盒 = 一栋楼"聚类，
 * 在坡屋顶下立刻碎成几十个"建筑"，报出大量假 FAIL
 * （"@(-27,-12) 5×-0 只有 0 个门" 就是这么来的）。
 *
 * 从盒体反推建筑边界本质上是不可能准确的：盒子里没有任何
 * "我属于第几栋"的信息。所以改为由产品**显式声明**体量，
 * 探针直接读 —— 这也是项目铁律"工具必须调产品数据"的体现。
 */
export interface BuildingFootprint {
  /** 名称（报错时可读） */
  name: string;
  cx: number;
  cz: number;
  /** 外轮廓尺寸（米，不含屋顶出檐） */
  width: number;
  depth: number;
  /** 总高（含屋顶） */
  top: number;
  /** 楼层数 */
  floors: number;
  /** 外门数量（首层） */
  doors: number;
  roofKind: RoofKind;
  /**
   * 归属分组（可选）。同组的体量在几何上**共墙搭接**，
   * 搭接是设计意图而不是错误，验收工具需要据此放行。
   *
   * 唯一用到它的是教堂：中殿南墙就是侧廊的北墙，
   * 侧廊披檐必须压进中殿墙体里 —— 否则两者之间会有一条漏光的缝。
   * 但它们的外轮廓是两个矩形，会被判成"两栋楼互相插进对方"。
   */
  group?: string;
}

/**
 * 教堂的中殿 / 侧廊 / 钟楼三段（与 buildChurch 里的常量保持一致）。
 *
 * 中殿与侧廊同属 `church-nave` 组：它们共用一面墙、屋顶有意搭接。
 * 钟楼单独一组 —— 它贴在中殿西立面**外侧**（西墙共面），
 * 通过一层门廊与中殿连通，体量上不与中殿嵌套
 * （曾把钟楼插进中殿 1.2m，结果塔墙在中殿内部隔出死间、
 * 塔檐盒与山墙盒大面积相交，probe 报 13 条真实重叠）。
 */
const CHURCH_FOOTPRINTS: BuildingFootprint[] = [
  {
    name: '教堂中殿', cx: -26, cz: -10, width: 22, depth: 11,
    top: 7.5 + 4.6, floors: 1, doors: 2, roofKind: 'gable',
    group: 'church-nave',
  },
  {
    name: '教堂侧廊', cx: -26, cz: -2.3, width: 22, depth: 4.4,
    top: 4.0 + 1.6, floors: 1, doors: 2, roofKind: 'hip',
    group: 'church-nave',
  },
  {
    name: '教堂钟楼', cx: -40.1, cz: -10, width: 6.2, depth: 6.2,
    top: 15 + 8.5, floors: 3, doors: 3, roofKind: 'spire',
    group: 'church-nave',
  },
];

/** 全部建筑体量（楼房 + 教堂）。 */
export const BUILDING_FOOTPRINTS: BuildingFootprint[] = [
  ...BUILDINGS.map((b, i) => ({
    name: b.name ?? `楼房#${i + 1}`,
    cx: b.cx,
    cz: b.cz,
    width: b.width,
    depth: b.depth,
    top: b.height * (b.floors ?? 1) + (b.roofRise ?? Math.min(b.width * 0.42, 6.5)),
    floors: b.floors ?? 1,
    doors: (b.doors ?? []).length,
    roofKind: b.roofKind ?? 'gable',
  })),
  ...CHURCH_FOOTPRINTS,
];

/**
 * 与路面之间要求的最小净空（米），供 probe-layout 校验。
 *
 * 建筑需要留出通行余量（贴着房子走的人要能从房子和路之间过），
 * 掩体本身就承担"沿路肩布置"的战术作用，只要求不压到路面上。
 */
export const ROAD_CLEARANCE = 1.5;
export const BARRIER_CLEARANCE = 0.3;

/** 按物体类型取净空要求。 */
export function clearanceFor(kind: BoxKind): number {
  return kind === 'barrier' || kind === 'crate' ? BARRIER_CLEARANCE : ROAD_CLEARANCE;
}

/** 混凝土路障 */
function barrier(x: number, z: number, rotY: 0 | 90): BoxDef {
  const isRot = rotY === 90;
  return {
    x, y: 0.55, z,
    hx: isRot ? 0.5 : 1.8,
    hy: 0.55,
    hz: isRot ? 1.8 : 0.5,
    kind: 'barrier',
    variant: 'concrete',
    shadow: true,
  };
}

/**
 * 村庄配套（用户："房屋和环境有点不合理"）。
 *
 * 六栋功能楼 + 四栋村舍之外，一个"有人住"的村落还需要四件小东西：
 * 1. **烟囱** —— 穿出每栋村舍屋脊的砖垛，屋顶有烟囱才像家；
 * 2. **院墙** —— 0.5m 高的矮墙圈出前院，墙上留出院门缺口对准门前小径；
 * 3. **水井** —— 村道的交汇点，一口带辘轳架和顶棚的石井（社交地标）；
 * 4. **菜园** —— 村舍#2 南侧两块踩实的菜畦 + 木栏。
 *
 * ## 三个探针硬约束（写坐标时的依据，不要凭感觉挪）
 *
 * 1. **0.04m² 重叠线**：院墙的拐角一律对头拼接（共面不共体），
 *    且离建筑墙面 ≥0.15m —— 院墙横带一旦插进墙体，面积立刻超线；
 * 2. **0.5m 高的院墙 < 0.9m 的窗台底**：永远不可能挡住任何窗的视线
 *    （探针从窗外 2.5m 平视窗心，院墙顶在窗心以下）；
 * 3. **贴建筑的部分不用楼板逻辑**：烟囱归建筑体量（探针按归属豁免），
 *    其余全部是 kind='wall'，自动获得脚下压平（PROP_PADS）与 1.5m 路面净空。
 */

/** 轴对齐矮墙一段（端头对头拼接，不产生体量重叠）。 */
function fenceRun(
  out: BoxDef[],
  ax: number, az: number,
  bx: number, bz: number,
  tint: number,
  height = 0.5,
): void {
  const hy = height / 2;
  if (Math.abs(az - bz) < 0.01) {
    out.push({
      x: (ax + bx) / 2, y: hy, z: az,
      hx: Math.abs(bx - ax) / 2, hy, hz: 0.13,
      kind: 'wall', variant: 'wall', tint,
    });
  } else {
    out.push({
      x: ax, y: hy, z: (az + bz) / 2,
      hx: 0.13, hy, hz: Math.abs(bz - az) / 2,
      kind: 'wall', variant: 'wall', tint,
    });
  }
}

/**
 * 一圈院落围栏（矩形 + 院门缺口）。
 *
 * 用户："给院子加围栏"。四栋村舍本来就有矮墙，但办公楼 / 生活楼 /
 * 哨所 / 仓库这四个院子是**纯敞开的草坪** —— 房子直接坐在草地上，
 * 没有"这是某栋房子的院子"的边界感，村落因此显得空。
 *
 * ## 拼接约定（照 C1~C4 的既有做法，别改）
 *
 * 两条**竖边**（x 固定）按 z0..z1 通长；两条**横边**（z 固定）内缩到
 * 竖边的侧面（±0.13 = 墙厚一半）。于是四个角是"共面不共体"的对头
 * 拼接，重叠面积为 0 —— probe-layout 的 0.04m² 体量重叠红线就是为
 * 这个定的，随手写成"x0..x1 通长 + z0..z1 通长"会在四个角各叠出
 * 0.13×0.13 的方块，直接判 FAIL。
 *
 * ## 院门
 *
 * `gates` 给的是**缺口区间**：东西边填 z 区间、南北边填 x 区间。
 * 每个缺口都必须对准一条门前小径（TRAILS），否则会出现
 * "院门开着但门外是两步宽的草"这种没道理的空间。
 */
function yardFence(
  out: BoxDef[],
  x0: number, z0: number, x1: number, z1: number,
  tint: number,
  gates: Array<{ side: 'n' | 's' | 'e' | 'w'; a: number; b: number }> = [],
  height = 0.5,
): void {
  /** 把一条边按若干缺口切成连续段 */
  const runs = (lo: number, hi: number, side: 'n' | 's' | 'e' | 'w'): Array<[number, number]> => {
    const cuts = gates
      .filter((g) => g.side === side)
      .map((g) => [Math.max(lo, Math.min(g.a, g.b)), Math.min(hi, Math.max(g.a, g.b))])
      .sort((p, q) => p[0] - q[0]);
    const segs: Array<[number, number]> = [];
    let cursor = lo;
    for (const [a, b] of cuts) {
      if (a > cursor + 0.05) segs.push([cursor, a]);
      cursor = Math.max(cursor, b);
    }
    if (cursor < hi - 0.05) segs.push([cursor, hi]);
    return segs;
  };

  /// 竖边通长（先立起来，横边好内缩到它的侧面）
  for (const [x, side] of [[x0, 'w'], [x1, 'e']] as Array<[number, 'w' | 'e']>) {
    for (const [a, b] of runs(z0, z1, side)) {
      fenceRun(out, x, a, x, b, tint, height);
    }
  }
  /// 横边内缩到竖边侧面（0.13 = fenceRun 的墙半厚）
  for (const [z, side] of [[z0, 'n'], [z1, 's']] as Array<[number, 'n' | 's']>) {
    for (const [a, b] of runs(x0 + 0.13, x1 - 0.13, side)) {
      fenceRun(out, a, z, b, z, tint, height);
    }
  }
}

/** 烟囱：从屋顶里长出来的砖垛（中心落在建筑体量内，归属该栋）。 */
function chimney(out: BoxDef[], x: number, z: number, baseY: number, topY: number, tint: number): void {
  out.push({
    x, y: (baseY + topY) / 2, z,
    hx: 0.3, hy: (topY - baseY) / 2, hz: 0.3,
    kind: 'building', variant: 'wall', tint, shadow: true,
  });
}

/** 水井（石圈 + 双柱 + 辘轳横轴 + 双坡井棚）。 */
function buildWell(out: BoxDef[], wx: number, wz: number): void {
  const STONE = 0xb9b3a6;
  const TIMBER = 0x7d6a52;
  const ROOF = 0x6e6a62;
  /// 石圈：南北两条通长、东西两条缩短到内侧面（对头拼接）
  for (const s of [-1, 1]) {
    out.push({
      x: wx, y: 0.4, z: wz + s * 0.76,
      hx: 0.9, hy: 0.4, hz: 0.14,
      kind: 'wall', variant: 'wall', tint: STONE,
    });
    out.push({
      x: wx + s * 0.76, y: 0.4, z: wz,
      hx: 0.14, hy: 0.4, hz: 0.62,
      kind: 'wall', variant: 'wall', tint: STONE,
    });
    /// 井柱：立在石圈外侧（与圈壁留 2cm 缝），从地面到 2.1m
    out.push({
      x: wx + s * 1.0, y: 1.05, z: wz,
      hx: 0.08, hy: 1.05, hz: 0.08,
      kind: 'wall', variant: 'wall', tint: TIMBER,
    });
  }
  /// 辘轳横轴：两端顶在井柱内侧面上（恰好接触，不相交）
  out.push({
    x: wx, y: 1.78, z: wz,
    hx: 0.92, hy: 0.05, hz: 0.05,
    kind: 'wall', variant: 'doorFrame', shadow: true,
  });
  /// 双坡井棚：三层递减盒，底面 = 井柱顶面（y 不相交）
  const caps: Array<[number, number, number, number]> = [
    [2.16, 0.06, 1.05, 0.78],
    [2.33, 0.06, 0.68, 0.78],
    [2.48, 0.05, 0.12, 0.78],
  ];
  for (const [y, hy, hx, hz] of caps) {
    out.push({
      x: wx, y, z: wz,
      hx, hy, hz,
      kind: 'wall', variant: 'roof', tint: ROOF, shadow: true,
    });
  }
}

function buildVillageExtras(): BoxDef[] {
  const out: BoxDef[] = [];
  const WALL = 0xb3ac9c;

  /* ---- 烟囱：四栋村舍各一 ---- */
  chimney(out, -17.6, 25.3, 1.2, 6.0, 0x8f8578); // C1
  chimney(out, -30.6, 32.2, 1.2, 6.0, 0x8f8578); // C2
  chimney(out, 26.4, 21.2, 1.2, 6.0, 0x8f8578); // C3
  chimney(out, -19.6, 39.6, 1.2, 5.7, 0x8f8578); // C4

  /* ---- 院墙（村舍东/西侧前院，院门对准门前小径）---- */
  /// C1：前院在东（朝主路），院门 z 23.35..24.65 对准东门
  fenceRun(out, -11.1, 19.55, -11.1, 23.35, WALL);
  fenceRun(out, -11.1, 24.65, -11.1, 28.45, WALL);
  fenceRun(out, -20.5, 19.55, -11.23, 19.55, WALL);
  fenceRun(out, -20.5, 28.45, -11.23, 28.45, WALL);
  /// C2：前院在东，院门 z 30.35..31.65 对准东门
  fenceRun(out, -23.9, 27.05, -23.9, 30.35, WALL);
  fenceRun(out, -23.9, 31.65, -23.9, 34.95, WALL);
  fenceRun(out, -32.5, 27.05, -24.03, 27.05, WALL);
  fenceRun(out, -32.5, 34.95, -24.03, 34.95, WALL);
  /// C3：前院在西（朝主路），院门 z 19.95..21.25 对准西门。
  /// 南侧不做回墙：东西路净空边 z=16.5，回墙带必然压线
  fenceRun(out, 20.1, 17.3, 20.1, 19.95, WALL);
  fenceRun(out, 20.1, 21.25, 20.1, 24.55, WALL);
  fenceRun(out, 20.23, 24.55, 29.5, 24.55, WALL);
  /// C4：前院在东，院门 z 37.85..39.15 对准东门
  fenceRun(out, -12.9, 34.3, -12.9, 37.85, WALL);
  fenceRun(out, -12.9, 39.15, -12.9, 42.7, WALL);
  fenceRun(out, -21.5, 34.3, -13.03, 34.3, WALL);
  fenceRun(out, -21.5, 42.7, -13.03, 42.7, WALL);

  /* ---- 四栋功能楼的院子（用户："给院子加围栏"）----
   *
   * 村舍有矮墙、办公楼/生活楼/哨所/仓库却是**完全敞开的草坪**，
   * 于是那四块地方既不像院子也不像公共绿地 —— 房子直接坐在草地上，
   * 没有边界就没有"这是谁家的院子"。四圈围栏按各自的门与小径开口。
   */
  /// 办公楼（x 13..27 / z -11.5..-0.5）：院门在西，对准办公楼前道 z=-6
  yardFence(out, 9.0, -13.5, 28.5, 1.5, WALL, [{ side: 'w', a: -7.2, b: -4.8 }]);
  /// 生活楼（x -46..-34 / z 33..43）：院门在西，对准西门与新的生活楼门前道
  yardFence(out, -49.5, 30.5, -32.5, 45.5, WALL, [{ side: 'w', a: 36.8, b: 39.2 }]);
  /// 哨所（x 10.5..17.5 / z 26.75..33.25）：院门在西，对准哨所门前
  yardFence(out, 9.0, 24.5, 20.5, 36.5, WALL, [{ side: 'w', a: 28.7, b: 31.0 }]);
  /// 仓库（x -31..-13 / z -39..-29）：院门在东，对准东门与仓库东道
  yardFence(out, -33.5, -41.5, -13.5, -27.5, WALL, [{ side: 'e', a: -35.2, b: -32.8 }]);

  /* ---- 水井（村道交汇点）---- */
  buildWell(out, -9.5, 31.2);

  /* ---- 菜园：村舍#2 南侧，木栏 + 两条菜畦（菜畦在 TRAILS 里上色）---- */
  const RAIL = 0x9a8a72;
  fenceRun(out, -31.9, 35.8, -25.1, 35.8, RAIL, 0.35);
  fenceRun(out, -31.9, 39.2, -25.1, 39.2, RAIL, 0.35);
  fenceRun(out, -31.9, 35.9, -31.9, 39.1, RAIL, 0.35);
  fenceRun(out, -25.1, 35.9, -25.1, 39.1, RAIL, 0.35);

  return out;
}

/** 把一条轴对齐的细长围栏按门前净空矩形切成若干段（无交集则原样返回）。 */
function carveFenceByApproaches(boxes: BoxDef[]): BoxDef[] {
  const out: BoxDef[] = [];
  for (const b of boxes) {
    /// 只切院墙/菜园栏这类细长墙；建筑、井、烟囱不动
    if (b.kind !== 'wall' || b.variant !== 'wall') {
      out.push(b);
      continue;
    }
    let pieces = [{ x0: b.x - b.hx, x1: b.x + b.hx, z0: b.z - b.hz, z1: b.z + b.hz }];
    for (const a of DOOR_APPROACHES) {
      const rx0 = a.cx - a.hx;
      const rx1 = a.cx + a.hx;
      const rz0 = a.cz - a.hz;
      const rz1 = a.cz + a.hz;
      const next: typeof pieces = [];
      for (const p of pieces) {
        const overlapX = p.x0 < rx1 && p.x1 > rx0;
        const overlapZ = p.z0 < rz1 && p.z1 > rz0;
        if (!overlapX || !overlapZ) {
          next.push(p);
          continue;
        }
        const w = p.x1 - p.x0;
        const d = p.z1 - p.z0;
        if (w >= d) {
          /// 东西向围栏：沿 x 切掉与净空区重叠的一段
          if (p.x0 < rx0) next.push({ x0: p.x0, x1: Math.min(p.x1, rx0), z0: p.z0, z1: p.z1 });
          if (p.x1 > rx1) next.push({ x0: Math.max(p.x0, rx1), x1: p.x1, z0: p.z0, z1: p.z1 });
        } else {
          /// 南北向围栏：沿 z 切
          if (p.z0 < rz0) next.push({ x0: p.x0, x1: p.x1, z0: p.z0, z1: Math.min(p.z1, rz0) });
          if (p.z1 > rz1) next.push({ x0: p.x0, x1: p.x1, z0: Math.max(p.z0, rz1), z1: p.z1 });
        }
      }
      pieces = next;
    }
    for (const p of pieces) {
      const w = p.x1 - p.x0;
      const d = p.z1 - p.z0;
      if (w < 0.05 || d < 0.05) continue;
      const piece: BoxDef = {
        ...b, x: (p.x0 + p.x1) / 2, z: (p.z0 + p.z1) / 2, hx: w / 2, hz: d / 2,
      };
      /// 切割边界会留下贴着净空区的碎段（浮点/半宽相交）；
      /// 这些也一并去掉，保证门前是"完全空"的一条通道。
      if (boxHitsDoorApproach(piece)) continue;
      out.push(piece);
    }
  }
  return out;
}

/** 盒体是否压到任一门前净空区（用于路障/箱子这类不可切的障碍）。 */
function boxHitsDoorApproach(b: BoxDef): boolean {
  for (const a of DOOR_APPROACHES) {
    if (Math.abs(a.cx - b.x) < a.hx + b.hx && Math.abs(a.cz - b.z) < a.hz + b.hz) return true;
  }
  return false;
}

const VILLAGE_BOXES: BoxDef[] = carveFenceByApproaches(buildVillageExtras());

/**
 * 掩体：沿路与房区间空地布置，为战斗提供遮挡。
 *
 * 三条硬约束：
 * 1. 不得压在路面上（ROAD_BANDS）——路是动线，堵路等于堵人。
 * 2. 出生点 (0,30) 朝 −Z 的**出生通道必须保持通畅**。
 * 3. 只放在平地（路肩带、堆场台地、自然平地）。混凝土路障底面平整，
 *    搁在坡上会一角悬空，一眼假。
 */
const BARRIER_BOXES: BoxDef[] = [
  barrier(-6.6, 4, 0), // 路口西北侧路肩
  barrier(6.6, 4, 0), // 路口东北侧路肩
  barrier(-6.6, 19, 0), // 出生通道西侧路肩
  barrier(6.6, 19, 0), // 出生通道东侧路肩
  // 北横街北侧路肩（原 (±12,−18)，正压在新路面上，北移让出车道）
  barrier(-8, -26, 90),
  barrier(8, -26, 90),
  barrier(-16, -52, 0), // 北侧堆场台地前沿
  barrier(12, -52, 0),
  barrier(-26, -52, 0),
  barrier(46, -30, 90), // 东侧堆场台地
  barrier(-56, 28, 90),
  barrier(58, 26, 90),
  barrier(30, 4.5, 90),
  /// 用户："门前不要有障碍物" —— 压到门前净空的路障/箱子直接不放
].filter((b) => !boxHitsDoorApproach(b));

/**
 * 边界围墙：已按用户要求移除（"不要用墙围着了"）。
 * 场地的围合感改由**森林环带**承担 —— 密林本身就是"到此为止"的视觉语言，
 * 比一排水泥墙自然。物理上仍安全：trimesh 地形覆盖全场且场地外无碰撞体，
 * 玩家走到边缘会被树林减速带般的树干挡住大部分方向。
 */
/**
 * 球门（足球场的一部分，随场地常量派生）。
 *
 * 用盒体系统搭，而不是在渲染层另建一套 mesh —— 这样门柱自动获得
 * 碰撞（跑过头会撞停而不是穿过去）、阴影、白色线脚材质与脚下压平，
 * 不必为一件新道具再写一遍生命周期。净网没做：贴图的网在斜视角下
 * 会露出平面感，两根柱 + 横梁在 FPS 距离上已经读得出"球门"。
 */
function buildPitchBoxes(): BoxDef[] {
  const p = FOOTBALL_PITCH;
  const halfW = p.goalW / 2;
  const out: BoxDef[] = [];
  for (const s of [-1, 1]) {
    /// 球门立在画出来的球门线上（贴图白线内缩 lineInset），不是草皮网格边界
    const gx = p.cx + s * (p.length / 2 - p.lineInset);
    /// 门柱
    for (const zs of [-1, 1]) {
      out.push({
        x: gx, y: p.goalH / 2, z: p.cz + zs * halfW,
        hx: 0.07, hy: p.goalH / 2, hz: 0.07,
        kind: 'metal', variant: 'trim', shadow: true,
      });
    }
    /// 横梁（两端正好接到门柱的外侧面，不产生体量重叠）
    out.push({
      x: gx, y: p.goalH, z: p.cz,
      hx: 0.07, hy: 0.07, hz: halfW,
      kind: 'metal', variant: 'trim', shadow: true,
    });
  }
  return out;
}

export const LEVEL_BOXES: BoxDef[] = [
  ...BUILDING_BOXES,
  ...VILLAGE_BOXES,
  ...BARRIER_BOXES,
  ...buildPitchBoxes(),
];

/**
 * 林区道具的"脚下台地"（供 `terrainHeight` 压平）。
 *
 * 路障 / 院墙 / 井台 / 菜园栏的 y 是**硬编码**的（底面落在 y=0），
 * 历史上"平地"是全局事实。有了地形起伏之后，摆在林区或房区边缘的
 * 平底道具会一半悬空、一半埋进土里。这里汇总它们的占位，
 * 让地形在物件脚下压一小块平 —— 像真实的工地那样"先把这块地平出来再摆东西"。
 *
 * 建筑不在列表里：它们已经有更大的台地，重复叠加只是白算。
 */
const PROP_PADS: Array<{ x: number; z: number; hx: number; hz: number }> = LEVEL_BOXES
  .filter((b) => b.kind !== 'building')
  .map((b) => ({ x: b.x, z: b.z, hx: b.hx, hz: b.hz }));

// ============================================================
// 植被
// ============================================================

/**
 * 树种。
 *
 * 松 / 阔叶 / 白桦三种，都是**温带/北方针叶林**的组合 —— 这是本项目
 * 目标环境的定位（秋季林地基地，参考截图里绿/青主导 + 金黄点缀）。
 *
 * 为什么加白桦（用户："我希望植被的种类多一点"）：白桦与阔叶共享
 * 尺度与冠幅约定，但树干银白、冠层窄而透亮，隔着三十米就能认出来 ——
 * 它补的是"林子里还有一种树"的辨识度。
 *
 * 白桦**不进随机流**：撒点仍只抽松/阔叶两种，白桦由位置哈希在入列时
 * 替换一部分阔叶（见 generateTrees 的替换段）—— 随机流与历史版本
 * 逐次一致，森林布局一棵不动，已验收的机位构图不作废。
 *
 * 竹（用户："你要加竹林"）同样**不进随机流**：它只由北径两侧的人工
 * 定植产生（见 generateTrees 末尾的竹林段）。原因与白桦一致但更强 ——
 * 竹丛的间距要求远低于乔木，一旦进入撒点抽签，接受/拒绝序列全变，
 * 整片森林重排，全部截图基线作废。
 */
export type TreeSpecies = 'pine' | 'broadleaf' | 'birch' | 'bamboo' | 'willow';

/**
 * 一棵树（或灌木）的布局定义。
 *
 * 视觉（TreeField）与碰撞（PhysicsWorld）共用这一份数据 ——
 * 与 BoxDef 同样的原则：不允许"看到的树"和"撞到的树"是两套坐标。
 */
export interface TreeDef {
  x: number;
  z: number;
  /**
   * 地面高度（米）。由 `terrainHeight(x, z)` 在布局生成时求值写死 ——
   * 山丘上的树必须"长在坡上"，如果渲染仍按 y=0 摆放，坡顶的树会
   * 下半截埋进山里、视觉上"树是飘在山体表面的一层皮"。
   * 物理（树干圆柱碰撞）与渲染（实例矩阵）都读这个值，同源不重复计算。
   */
  y: number;
  species: TreeSpecies;
  /** 整体缩放（1.0 = 原型高度；松树约 15m，阔叶约 8m） */
  scale: number;
  /**
   * 水平/垂直非均匀缩放（可选）。
   *
   * 千年古树用：`scaleXZ` 放大、`scaleY` 压低，得到"粗壮低矮"的体量。
   * 缺省时两者都等于 `scale`，普通树完全不受影响。
   */
  scaleXZ?: number;
  scaleY?: number;
  /** 绕 y 轴旋转（弧度），打破"全部朝同一方向"的重复感 */
  rotY: number;
  /** 变体索引 0~2（不同高宽比与倾斜方向） */
  variant: 0 | 1 | 2;
  /**
   * 树干碰撞半径（米）。只有树干进碰撞，树冠不进 ——
   * 树冠那么高那么散，按 AABB 挡人会让玩家在离树 2 米的地方就被拦住，
   * 手感极差；只挡树干才符合"树是障碍物"的直觉。
   */
  trunkR: number;
  /**
   * 叶色偏移 0~1（0 = 冷深绿，0.35 = 基准，0.7 = 黄绿，1 = 秋黄）。
   *
   * 用户："树叶的颜色能多种吗"。做成每棵树一个数而不是多套材质：
   * 片元里按这个数在四档色阶间查表，draw call 仍然只有 6 组。
   * 松树集中在 0~0.5（针叶林颜色统一才像林海），阔叶铺满 0~1
   * （院子里的阔叶树本来就有黄有绿）。
   */
  foliageTint: number;
  /**
   * 花树编码（0 / 未填 = 普通树）。
   *
   * - **1 = 蓝花楹**（用户参考图里的紫色行道树）；
   * - **2 = 海棠**（用户："可以加海棠树了" —— 十字路口那块空地
   *   当初就是为它开的天窗，见 CROSSROAD_CLEARING）。
   *
   * 复用的仍是阔叶几何/图集/实例化管线，只是着色时整冠铺绝对花色 ——
   * 紫与粉都不可能从绿色树冠"乘"出来，必须在 accent 之后再叠一层
   * （与樱花/枫同一原理，见 foliageShader 的花树段）。
   * 季节樱/枫改色先发生、花色后叠加，所以花树全年保持自己的花色。
   */
  blossom?: number;
  /**
   * 人工定植标记（蓝花楹 / 行道树）。
   *
   * 这些树的位置来自手写坐标表而不是撒点；探针据此单独校验
   * "定植行的间距与净空"，程序化撒点树没有这个字段。
   */
  planted?: boolean;
}

/**
 * 树的禁放区判定。
 *
 * 三条硬约束，与建筑/掩体完全一致：
 * 1. 不压路面（ROAD_BANDS）—— 路是动线。
 * 2. 不压任何建筑/掩体/围墙的 AABB —— 否则树会长在墙里。
 * 3. 不堵出生通道 —— 出生点 (0,30) 沿 -Z 24 米内不得有树。
 *
 * 第 3 条单独处理而不依赖第 1 条：出生点本身在路上，理论上不会撞树，
 * 但树冠是散的，视觉上如果有一棵大树贴着路口，主观感受仍是"被挡住"。
 */
function treeBlocked(x: number, z: number, radius: number, ignoreClearings = false): boolean {
  /**
   * radius 必须传**树冠半径**，不是树干半径。
   *
   * 踩过的坑：第一版传的是 `trunkR`（0.26~0.44m），于是树可以贴着墙/路缘长。
   * 但树冠实际半径约 `1.9 × scale`（1.2~2.0m），结果树冠糊在墙上、
   * 悬在路面正中，甚至把整条通道堵死 ——
   * `doors` 机位的相机距一棵松树只有 1.84m，画面被树叶填满，
   * 亮度 p50 从 123 掉到 31，看起来像"曝光坏了"，实际是构图被树毁了。
   *
   * 净空分级（与建筑/掩体一致）：
   * - 道路：多留 0.9m，树冠不能压到路面上方（会挡住通行视线）
   * - 建筑：多留 0.8m，树冠不能贴墙（贴墙会穿模、且遮住门）
   */
  /**
   * 道路两侧的树冠退让 2.2m（原 0.9m）。
   *
   * 用户："有些地方树太多看不见"。0.9m 时树冠悬在路沿上方，北向主路
   * 变成一条"树洞隧道"—— 两侧全是 15m 高的松树，抬头看不到山，
   * 也看不到教堂尖塔。退让 2.2m 后路边是一条开阔的草肩，
   * 林子的压迫感还在，但视线能顺着道路望到地形轮廓。
   */
  if (overlapsRoad(x, z, radius, radius, 2.2)) return true;

  /**
   * 足球场：场上不长树（用户："我圈住的地方弄个足球场"）。
   *
   * 判据带上了树自己的冠幅 `radius`，所以树冠也不会悬在草皮上方 ——
   * 只按树干判的话，场边那排树会长成"树荫里的球场"。
   */
  if (insidePitch(x, z, FOOTBALL_PITCH.apron + radius)) return true;

  /**
   * 土径：树干不能长在小径上（`distanceToTrail` 负值 = 在径面上）。
   * 只退 0.5m —— 森林小径上方的树冠是要合拢成拱的，树冠压径是景，
   * 树干杵在路中间才是灾。
   */
  if (distanceToTrail(x, z) < 0.5) return true;

  /**
   * 门前净空：用户"门前不要有障碍物，包括围栏"。
   *
   * 只按**树干位置**退让 0.9m，不把整团树冠算进去 ——
   * 树冠可以在门口上方形成树荫，但树干不能站在门前的通道里。
   * 十字路口那棵大海棠（CROSSROAD_CLEARING 圆心）离最近的门前净空
   * 只有 3.9m；按冠幅退让会把它误删，按树干就不会。
   */
  if (insideDoorApproach(x, z, 0.9)) return true;

  for (const box of LEVEL_BOXES) {
    // AABB 到点的距离：只要树心落在盒体扩张 radius 后的范围内就算相交
    if (
      Math.abs(x - box.x) < box.hx + radius + 0.8 &&
      Math.abs(z - box.z) < box.hz + radius + 0.8
    ) {
      return true;
    }
  }

  // 出生通道：z ∈ [6, 33]、|x| < 6 的矩形内不放任何树
  if (Math.abs(x) < 6 && z > 6 && z < 33) return true;

  /**
   * 相机机位净空。
   *
   * e2e 截图机位是**验收基准**，不能因为撒点随机而恰好有棵树贴上去。
   * 每个机位按 3.5m 半径排除（树冠半径上限 ~2.0m + 相机后撤余量）。
   * 这不影响游戏性 —— 只是保证"拍出来的图能用来判断其他问题"。
   */
  for (const cam of CAMERA_CLEARANCES) {
    if (Math.hypot(x - cam.x, z - cam.z) < cam.r) return true;
  }

  /**
   * 林间空地：圆内一棵树都不放（用户："有些地方树太多看不见"）。
   *
   * 只排除**树**，不排除地被 —— 空地之所以是空地，是"有草没有树"的
   * 林窗，而不是一块裸土。地被的禁放判据在 `groundCoverBlocked` 里，
   * 与这里**故意不同**（那边只避建筑与车道）。
   *
   * `ignoreClearings = true` 是给"空地本身就是为它留的"那棵树用的：
   * CROSSROAD_CLEARING 当初就是按"以后要种一棵大海棠"开的天窗
   * （见该常量注释），按常规判据它自己反而种不进去。
   */
  if (!ignoreClearings) {
    for (const c of TREE_CLEARINGS) {
      if (Math.hypot(x - c.x, z - c.z) < c.r) return true;
    }
  }

  /**
   * 山顶林窗：按 σ 比例给每座山留一块露天顶（用户："小山堡植被少点，
   * 我都看不见太阳了"）。
   *
   * 为什么必须按 σ 而不是按高度阈值：六座山 amp 从 4.2 到 6.5，
   * 用绝对高度（比如 >5m）只有两座山够格，另外四座山顶照样是密林。
   * 按 σ 放大是"每座山按自己的体量留同样观感的顶"。
   *
   * 1.25σ 的来历（纯几何，不是拍脑袋）：
   * 站在山顶 6.5m + 眼高 1.7m = 视点 8.2m，树高 20m。树要在 10m 外
   * 才不会把整块屏幕填满（仰角 61°）。1.25×12 = 15m 给到 1.5 倍余量。
   * 实测 1.0σ（12m）时画面仍是"从树缝里看出去"。
   *
   * 这条判据只排除树，不排除草 —— 山顶是**草甸**，不是秃地。
   */
  for (const hill of HILLS) {
    if (Math.hypot(x - hill.cx, z - hill.cz) < hill.sigma * HILL_TOP_CLEAR) return true;
  }

  return false;
}

/**
 * 需要保持净空的相机位置（与 tools/e2e-shots.mjs 的机位一致）。
 *
 * 只列水平位置 —— 树是竖直的，与相机高度无关。
 * r 取 3.5m：树冠最大半径约 2.0m，再留 1.5m 让相机不在树冠正下方仰视。
 */
const CAMERA_CLEARANCES = [
  { x: 0, z: 30, r: 3.5 },    // spawn
  { x: 0, z: 22, r: 3.5 },    // crossroad
  /**
   * building 机位：主路东、路口偏北，拍街口的单层哨所 + 远处东北主楼，
   * 一帧里同时有"低矮对比 + 四层高楼 + 山脊天际线"。
   */
  { x: 6, z: 26, r: 3.5 },    // building（哨所与街口）
  /**
   * doors 机位：教堂正西、钟楼外 5m，正对西立面山墙。
   *
   * 钟楼改为与中殿共墙后，塔西墙在 x = −43.2；旧机位 (−34,−8)
   * 会落在塔身里。挪到 (−48,−10)：钟楼台地遮罩内（地形被压平，
   * 相机不悬坡），视线第一对象就是教堂正门 + 尖塔。
   */
  { x: -48, z: -10, r: 3.5 }, // doors（教堂西立面）
  /**
   * highrise 机位：东北主楼南侧 16m，仰拍四层楼与坡屋顶轮廓。
   * 在东北丘台地遮罩外但高度 <0.5m，不干扰机位构图。
   */
  { x: 24, z: -14, r: 3.5 },  // highrise（东北主楼）
  { x: 0, z: 20, r: 3.5 },    // sun
  /**
   * village 机位：主路西缘斜看村委会街区（C4→C1→水井→C2 一帧收全）。
   */
  { x: 2, z: 35, r: 3.5 },    // village（村庄街区）
  /**
   * well 机位：C1 院墙外的低机位，正对水井与菜园。
   */
  { x: -6, z: 25.5, r: 3.5 }, // well（水井近景）
  /**
   * trail 机位：北主路尽头回望林径 —— 柏油收住、土径钻进林子的衔接点。
   */
  { x: 0.5, z: -44, r: 3.5 }, // trail（林径入口）
];

/**
 * 树位生成。
 *
 * ## 为什么是确定性伪随机而不是手写坐标表
 *
 * 手写 40 棵树的坐标既难维护又容易压路（改一处布局要重排全部）。
 * 这里用一个**固定种子**的线性同余发生器在场地内撒点，再逐点做禁放判定 ——
 * 好处是结果可复现（每次启动都是同一片林子），又不用手工维护坐标。
 *
 * 种子固定还有一个隐性收益：树的碰撞体也就固定了，
 * 不会出现"这次启动树在这里、下次在别处"的诡异 bug。
 *
 * ## 为什么撒点而不是网格
 *
 * 网格会形成明显的行列感，一眼看出是程序生成。用"拒绝采样 + 最小间距"
 * 能得到自然的不规则疏密（参考项目也是这么做的）。
 */
/**
 * 树间最小间距（米）。**导出**给验收工具读同一份数值 ——
 * 探针手抄过期的 gap（写死 2.6）曾把 broadleaf 2.2 的正常间距
 * 报成"过密树对"，这是项目铁律"工具必须调产品数据"的老案例。
 *
 * 白桦必须与阔叶**取同一个值**：白桦由"入列时替换阔叶"产生，
 * 而间距判定读的是 `trees` 里已入列树的物种 —— 两值不同的话，
 * 替换会让后续候选的接受与否发生变化，随机流整体重排。
 * （probe-trees 有一条断言钉住这个等式。）
 */
export const TREE_MIN_GAP: Record<TreeSpecies, number> = {
  /**
   * 本轮按用户"非道路添加树，看起来像深林"整体收紧：
   * 树冠允许搭在一起（郁闭），树干之间仍留 1.5m 以上净空。
   * 探针读取的也是这份常量，不会出现"产品更密、测试报过密"。
   */
  pine: 3.0,
  broadleaf: 2.3,
  birch: 2.3,
  /**
   * 竹丛 2.1m：一丛本身占地半径约 0.55m，2.1m 的丛心间距让相邻丛的
   * 叶蓬**搭在一起**（竿墙连成片），但丛心之间仍留 1m 上下的穿行缝
   * —— 竹林要"密得能看见竿墙、又走得进去"，这是同时满足两者的区间
   * （3.0m 以上就散成"竹桩公园"，1.6m 以下丛与丛糊成一团分不清）。
   * 与乔木之间仍按**双方较大值**判定（见撒点循环），所以竹丛
   * 不会挤进松树的树冠里。
   */
  bamboo: 2.1,
  /**
   * 垂柳 2.8m：柳是**人工定植**在村口主路两侧的行道级乔木
   * （不进随机流），2.8m 保证两棵柳的柳帘不缠在一起，
   * 同时允许它们与既有行道树（白桦/阔叶）错位站成一片街景。
   */
  willow: 2.8,
};

/**
 * 山堡留白参数（用户："小山堡植被少点，我都看不见太阳了，欣赏不来风景了"）。
 *
 * - `HILL_TREE_FADE`：归一化高度分母。取 4.0m 而不是主山峰值 6.5 ——
 *   因为山与山会叠加（两座 σ 相接处实测可到 8m），除以 4.0 让"4m 以上
 *   就算山顶"，削平叠加区的差异，各山留白大小才一致。
 * - `HILL_TREE_CUT`：山顶最多砍掉多少接受率。0.72 → 山顶保留 28%。
 *   **砍到 8% 反而更糟**：稀疏之后剩下的仍是 20m 巨松，站在山顶
 *   周围还是一圈柱子（实拍验证过）。所以留白的主力是下面的"压矮"，
 *   稀疏只负责让林冠有缺口。
 */
const HILL_TREE_FADE = 4.0;
const HILL_TREE_CUT = 0.6;

/**
 * 山顶树高压到多少（×scale）。
 *
 * 这是"站在山上看风景"的关键量，而且是纯几何：
 * 主山顶 ~6.5m + 眼高 1.7m = 视点 8.2m。要让视线越过周围一圈树，
 * 那些树的**树顶必须低于 8.2m**，即 scale ≲ 0.42（松树 20m 基准）。
 *
 * 取 0.32（松 ~6.5m / 阔叶 ~3.5m）留 1.7m 余量，顺便覆盖"站在山腰
 * 往上望"的情况。视觉上这就是真实山区的**树线**：海拔越高树越矮，
 * 山顶是矮林 + 草坡，不是"密林顶上开个洞"。
 */
const HILL_TREE_SHRINK = 0.32;

/**
 * 山顶露天顶的半径（× 山体 σ）。见 treeBlocked 里的几何推导。
 */
const HILL_TOP_CLEAR = 1.5;

/**
 * 房区外缘的清树缓冲带（林缘草甸）宽度与边界处保留率。
 *
 * 用户这一轮的原话是"**林缘软过渡**"：旧的 16m 缓冲带里，
 * 树从"没有"到"满密度"只用了十几米，从街区望出去仍是一刀切开的树墙。
 *
 * 26m 是"走进去 20 步才进林子"的深度：20m 高的树在 26m 外，
 * 从街口看它的仰角只有 38°，树变成"远处的背景"而不是"门口的墙"。
 * 配上 1.5 次方曲线（比旧 k² 更早开始起量），越靠近边界越稀，
 * 林缘像自然疏林而不是伐木线。
 *
 * 边界保留率降到 12% —— 贴边的树是断断续续的"探路先锋"，
 * 不是一排站岗的哨兵。
 */
const TOWN_TREE_CLEAR = 26;
const TOWN_TREE_EDGE_KEEP = 0.12;

/**
 * 林间空地（用户："有些地方树太多看不见"）。
 *
 * 森林带是"进林子就看不见房子"的密度，但**整片无空隙**会让玩家
 * 在树林里完全失去参照 —— 方向感没了、地形看不见、连山丘轮廓都被
 * 树冠糊住。真实的林地本来就有林窗（windthrow / 空地）。
 *
 * 每块空地是一个圆（米）。半径给 8~10：小于 6 时从林子里看不出
 * "这里有片空地"，大于 12 又会把森林切碎成三块孤岛。
 *
 * 选址都按"能看见什么"来定，不是随手撒的 —— 而且**必须跟着山走**：
 * 150→210 重排山丘后，原来三块空地（-44,-46 / 30,-52 / -56,-14）
 * 全部落在"没有山的林子里"，等于白开三个洞。现在都挪到新山
 * **朝房区的那面山腰**（南坡 / 东坡）—— 从街上看过去，林窗正好
 * 切在山脊的轮廓线上，露出一段山体 + 山顶的天空。
 */
/**
 * 十字路口旁的空地（用户："在十字路口旁留一个空地，我准备放一个大的
 * 海棠树"，本轮："可以加海棠树了"）。
 *
 * ## 坐标被路网改造挪过一次位
 *
 * 旧值 (-15, 1.5) 是**东西路还在 z≈-4 时代**的路口西北角。路网改造后
 * 东西路到了 z 9..15，那块地既不在路口上、还正压着一栋村舍
 * （海棠种下去全部被净空判据拒绝，probe-trees 直接报"海棠 0 棵"）。
 * 现在按"东西路南缘 × 南北主路东缘"的真实交点重定到 (-10, -1)：
 * 主路西侧、东西路以南的那块街口转角，白桦行道树列（x=-6.3）正好
 * 从它东边擦过 —— 路口望过去第一眼就是这棵树。
 * 半径收到 3.6：再大会把西列白桦圈进去，那块地就不是"只留一棵海棠"
 * 而是"连行道树都要拔"了。
 *
 * 这块地的规则与林窗**不同**：林窗只是"无树、草照旧"，而这里连
 * 高草/野花/蕨都不长（`groundCoverBlocked` 只放行低草），
 * 否则"空地"会被 1m 高的草墙糊住，树下也看不清。
 */
export const CROSSROAD_CLEARING = {
  x: -10,
  z: -1,
  r: 3.6,
  note: '十字路口旁空地（海棠树位）',
} as const;

export const TREE_CLEARINGS: readonly { x: number; z: number; r: number; note: string }[] = [
  { x: -58, z: -58, r: 9.5, note: '主山南坡林窗（从房区望山脊）' },
  { x: 56, z: -58, r: 8.5, note: '东北丘南坡林窗（望向谷口）' },
  { x: -70, z: -22, r: 8.0, note: '西丘东坡林窗（从主路向西不闷）' },
  CROSSROAD_CLEARING,
];

function generateTrees(): TreeDef[] {
  const trees: TreeDef[] = [];

  // 固定种子：改这个数就会换一片完全不同的林子
  let seed = 0x9e3779b9;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  /**
   * 蓝花楹行道树（用户参考图里的紫冠树，人工定植 5 棵）。
   *
   * 头两棵在主街西侧（教堂南墙外），两棵在办公楼西侧的围合院里，
   * 一棵在十字路口东北角 —— 正好把"沿主路走进房区"的第一眼
   * 铺成一条紫色花街。全部先于随机撒点入列：后面 ATTEMPTS 循环
   * 对 `trees` 逐个做最小间距检查，程序化树会自动长在它们身边
   * 而不是穿进去。位置错了这里一目了然，不用翻随机流。
   *
   * 注意**不消耗 rnd()**：随机流一旦提前拨动，整片森林会重排，
   * 已验收的机位构图全部作废。转角直接用定值。
   */
  const jacarandas: Array<[number, number, number, 0 | 1 | 2, number]> = [
    [-8.6, -16.4, 1.15, 1, 0.4],
    [-8.4, -8.3, 1.05, 0, 2.1],
    [8.8, -16.5, 1.20, 2, 4.0],
    [8.2, -13.2, 1.00, 1, 1.2],
    [8.4, 17.6, 1.10, 0, 5.0],
  ];
  for (const [jx, jz, js, jv, jr] of jacarandas) {
    trees.push({
      x: jx, z: jz, y: terrainHeight(jx, jz),
      species: 'broadleaf',
      scale: js,
      rotY: jr,
      variant: jv,
      trunkR: 0.36 * js,
      // 中性叶色：紫冠由 blossom 通道整冠覆盖，底色调不影响花色
      foliageTint: 0.5,
      blossom: 1,
      planted: true,
    });
  }

  /** 最小间距：松树之间留得多（它是高大乔木），灌木留得少 */
  const MIN_GAP = TREE_MIN_GAP;

  /**
   * 千年古树（用户："在当前这个位置加上粗壮的低矮千年大树"）。
   *
   * 位置选在 C1 与 C4 之间的村中草甸（村舍正前方），树冠会盖过
   * 两侧屋檐与井台，但不移动任何房屋/球场。水平放大、垂直压低：
   * 树干粗、树冠宽而低，和行道树的中等体量拉开层次。
   *
   * 代价是阔叶几何的叶片卡大小不随实例矩阵缩放（billboard 展开
   * 在视图空间里做），所以树冠会比普通树略通透 —— 对一棵老树
   * 来说反而更像"枝干撑开的伞"。
   */
  const ancient = {
    x: -8.5,
    z: 35.5,
    trunkR: 0.5,
    rotY: 0.9,
    tint: 0.38,
  };
  {
    const { x, z, trunkR, rotY, tint } = ancient;
    const tooClose = trees.some((t) => {
      const gap = Math.max(MIN_GAP.broadleaf, MIN_GAP[t.species]);
      return Math.hypot(t.x - x, t.z - z) < gap - 1e-9;
    });
    const hitBox = LEVEL_BOXES.some(
      (b) => Math.abs(x - b.x) < b.hx + trunkR && Math.abs(z - b.z) < b.hz + trunkR,
    );
    const onRoad = overlapsRoad(x, z, trunkR, trunkR, 0.6);
    if (!tooClose && !hitBox && !onRoad) {
      trees.push({
        x, z, y: terrainHeight(x, z),
        species: 'broadleaf',
        scale: 1,
        scaleXZ: 1.9,
        scaleY: 1.0,
        rotY,
        variant: 0,
        trunkR,
        foliageTint: tint,
        planted: true,
      });
    }
  }

  /**
   * 撒点密度与分区（本轮核心变更：房区与森林分开）。
   *
   * 用户原话"把房区和森林分开"。旧撒点全场均匀，结果是
   * "每栋房子都杵在树丛里" —— 既没有街区感，也没有林海感。
   * 现在按 `outsideTown`（到房区矩形的距离）分两带：
   *
   * 1. **森林带**（房区外）：北、西、东三面山丘区 + 南侧远角。
   *    尝试量全部集中在这里，配合收紧的间距形成
   *    "进林子就看不见房子"的密度。北丘、西北丘、东北丘都在
   *    这一带（山脚/坡上长树，这正是"小山堡"成立的关键 ——
   *    光有丘没有树就是土堆）。
   * 2. **房区**：只允许"庭院树"点缀 ——
   *    每个尝试点以约 5% 的概率通过，总量控制在 40~60 棵，
   *    且树冠半径减半要求（院内 2m 冠幅的树是合理的）。
   *    房区没有树会像沙盘；树多了又变回"林中房"。
   *
   * 历史换算仍然成立：净空判据 ×1.5 ⇒ 尝试次数 ×2.1。
   */
  const ATTEMPTS = 12000;

  for (let i = 0; i < ATTEMPTS; i++) {
    // 场地内留 2.2m 边距，避免树贴着围墙长（视觉上会穿模）
    const x = (rnd() - 0.5) * (ARENA_SIZE - 4.4);
    const z = (rnd() - 0.5) * (ARENA_SIZE - 4.4);

    /**
     * 分区判定（先于树种/尺寸，两带的参数完全不同）。
     */
    const ot = outsideTown(x, z);
    const inForest = ot > 0;
    if (!inForest && rnd() > 0.05) continue;

    /**
     * 林缘边界"波纹"（用户："林缘软过渡"）。
     *
     * 以 21m 为波长扰动"到房区距离" ±4.5m：林缘线因此弯进弯出、
     * 疏密成片，而不是沿房区矩形切出四条笔直的边。
     * 用同一个 valueNoise（地形起伏用的那个），波谷处树更稀、
     * 波峰处树探进草甸 —— 站在街口看，林缘是"有进有退"的一段坡地。
     */
    const edgeWobble = (valueNoise(x / 21 + 7.3, z / 21 - 3.1) - 0.5) * 9;
    const otEff = Math.max(0, ot + edgeWobble);

    /**
     * 山堡留白：**山顶不种树**。
     *
     * 用户原话"小山堡植被少点，我都看不见太阳了，欣赏不来风景了"。
     *
     * 之前的撒点只按"房区 / 森林带"分区，山丘与林地一视同仁 ——
     * 于是每座 6.5m 的山堡被 15~20m 的松树包成一个绿球，从房区望出去
     * 只能看到树冠墙：山形、天空、落日全被挡死，"小山堡"三个字
     * 在画面上完全不成立。
     *
     * 现在按**高度**给接受率打折（不是按坡度、也不是按到山心的距离）：
     * 高度正是"看得见风景"的那个量 —— 山脚照旧是密林，越往上越疏，
     * 山顶保留 14%，形成一圈自然的林窗。这样：
     * 1. 从房区平视，能看到山脊线 + 山脊后面的天空（太阳落山时有戏）；
     * 2. 走上去的路是"穿过林子→树越来越稀→站在草地上看全场"，
     *    这正好是"欣赏风景"的动线；
     * 3. 稀疏是连续的，不会出现"一圈树、一条硬边、一片空地"。
     *
     * 指数 1.4 让稀疏集中在**顶部**而不是整面坡：hk^1.4 在 hk=0.5 时
     * 只有 0.38，山腰仍有 67% 的树，林海不会被挖出一个洞。
     */
    let hillK = 0;
    if (inForest) {
      hillK = Math.min(1, hillHeight(x, z) / HILL_TREE_FADE);
      if (rnd() > 1 - Math.pow(hillK, 1.4) * HILL_TREE_CUT) continue;

      /**
       * 房区外缘清树（基地射界 / 采光 / 抬头能看见天；本轮按用户
       * "林缘软过渡"加宽到 26m 并做边界波纹）。
       *
       * 越靠近房区越稀（边界处 12%）、越矮，26m 外恢复满密度，
       * 且判据用**加了波纹的 otEff** —— 林缘线是弯的，不是矩形直边。
       * 指数 1.5（旧 k² 改成 k^1.5）：起量更早、过渡更长，
       * 从街口望出去是"疏林→密林"的连续渐变，而不是一刀切的树墙。
       */
      if (otEff < TOWN_TREE_CLEAR) {
        const k = otEff / TOWN_TREE_CLEAR;
        if (rnd() > TOWN_TREE_EDGE_KEEP + (1 - TOWN_TREE_EDGE_KEEP) * Math.pow(k, 1.5)) continue;
      }
    }

    /**
     * 树种按区域倾向分配，而不是各 50%。
     *
     * 参考截图里针叶（深色高树）在远处成片、阔叶/灌木在前景。
     * 分区后这个倾向变成"林带以松为主，房区庭院以阔叶为主"。
     *
     * ## 本轮按用户意见下调（"针叶林少一点，多点其他树和竹子"）
     *
     * 旧值 0.55 + 深度×0.20 → 森林带 55%~75% 是松，实测松:阔 = 748:261，
     * 林下又暗又闷（用户上一句"在树林里面走，明显感觉挡住视野"的
     * 另一半原因就在这）。现在森林带 28%~40%，阔叶成为主体。
     *
     * **代价要说清楚：森林会重排。**
     * 抽签本身只消耗一次 `rnd()`，改概率不动随机流；但**松与阔叶的
     * 尺寸区间不同**（0.60~1.30 vs 0.55~1.05），冠幅 `1.9×scale` 又直接
     * 进 `treeBlocked` 的净空判定 —— 物种一变，某些点的"通过/拒绝"
     * 就变，拒绝少消耗 3 次 `rnd()`，后续整片林子跟着挪位。
     * 这是本轮想要的结果（林相本来就要改），但要知道：**所有
     * 依赖树木位置的截图基线都要重拍复核**。
     */
    const forestDepth = Math.min(1, ot / 16);
    const pineChance = inForest ? 0.28 + forestDepth * 0.12 : 0.18;
    const species: TreeSpecies = rnd() < pineChance ? 'pine' : 'broadleaf';

    /**
     * 高度分布要**拉开**，这是"高植被不茂密"的另一半原因。
     *
     * 森林带里把跨度拉满（松 0.60~1.30 = 9~20m）：
     * 高低差 + 山丘起伏叠加，林冠线才是锯齿状而不是齐平的一条。
     * 房区庭院树压低（0.45~0.75），不遮窗户不压屋顶。
     *
     * 山顶压到 32%（树线）：稀疏之后如果留下的还是 20m 巨松，
     * 站在山顶周围仍是一圈柱子，"看得见风景"只做了一半。
     * 压矮才是那条几何线的直接解 —— 树顶必须低于视点（见 HILL_TREE_SHRINK）。
     *
     * 房区缓冲带内再压 30~38%（越贴边界越矮，用加波纹的 otEff）：
     * 树高 14m 时 20m 外的树顶仰角约 35°，抬头是天空。
     */
    const edgeK = inForest && otEff < TOWN_TREE_CLEAR ? 0.62 + 0.38 * (otEff / TOWN_TREE_CLEAR) : 1;
    const hillScaleK = 1 - (1 - HILL_TREE_SHRINK) * hillK;
    const scale = inForest
      ? (species === 'pine' ? 0.60 + rnd() * 0.70 : 0.55 + rnd() * 0.50) * hillScaleK * edgeK
      : 0.45 + rnd() * 0.30;

    const trunkR = (species === 'pine' ? 0.42 : 0.36) * scale;

    /**
     * 树冠半径：与 treeGeometry.ts 的树冠原型一致（约 1.9 × scale）。
     *
     * 净空判定要用它而不是 trunkR —— 树干细但树冠宽，
     * 按树干算会让树冠长进墙里（见 treeBlocked 的注释）。
     */
    const crownR = 1.9 * scale;

    if (treeBlocked(x, z, crownR)) continue;

    // 与已有的树保持最小间距
    let tooClose = false;
    for (const t of trees) {
      const gap = Math.max(MIN_GAP[t.species], MIN_GAP[species]);
      if (Math.hypot(t.x - x, t.z - z) < gap) { tooClose = true; break; }
    }
    if (tooClose) continue;

    /**
     * 白桦替换（用户："植被的种类多一点"）。
     *
     * 树种抽签仍然只在"松 / 阔叶"之间发生 —— 这里是**入列时**把
     * 一部分阔叶按位置哈希换成白桦，而不是在随机流里再抽一次：
     * 上一次 rnd() 的增减都会让整片森林重排，已验收的机位构图作废。
     * 哈希用 sin 取小数（与 treeGeometry 的 hash 同一手法），无状态。
     *
     * 替换发生在 treeBlocked / 间距判定**之后**：白桦与阔叶同间距
     * （MIN_GAP 3.0）、同尺度区间、同冠幅约定（≤1.9×scale）⇒
     * 森林的位置、尺寸、数量与替换前逐一相同，只是外观换了树种。
     * 森林里的白桦占比约三成（房区庭院略高），成片但不喧宾。
     */
    let finalSpecies: TreeSpecies = species;
    if (species === 'broadleaf') {
      const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
      const h01 = h - Math.floor(h);
      if (h01 < (inForest ? 0.30 : 0.38)) finalSpecies = 'birch';
    }

    /// 取数顺序保持与历史版本一致：rotY → variant → 叶色
    const rotY = rnd() * Math.PI * 2;
    const variant = Math.floor(rnd() * 3) as 0 | 1 | 2;
    const tintRoll = rnd();
    trees.push({
      x, z, y: terrainHeight(x, z), species: finalSpecies, scale,
      rotY,
      variant,
      trunkR,
      /**
       * 叶色：松树窄幅（成片松林要统一），阔叶大幅（有黄有绿才像自然）。
       *
       * 阔叶用 `rnd^0.7` 做轻微偏置：偏向暖黄端，让"转色"的树占多数。
       * 均匀分布时会有一半的树落在基准附近的窄区间里，远看仍然一片同色 ——
       * 偏置后黄绿/秋黄的树明显更多，从街上看过去层次才出得来。
       *
       * 白桦取中段 0.28~0.88：它的底配色本来就是亮黄绿，
       * 再叠极端档（冷青/橙金）会失去"银干亮叶"的辨识度。
       */
      foliageTint:
        finalSpecies === 'pine'
          ? tintRoll * 0.5
          : finalSpecies === 'birch'
            ? 0.28 + tintRoll * 0.6
            : 0.10 + Math.pow(tintRoll, 0.7) * 0.9,
    });
  }

  /* ------------------------------------------------------------------
   * 行道树（用户："街道两旁有树"）—— 人工定植，追加在撒点之后。
   *
   * ## 为什么追加在循环之后，而不是像蓝花楹那样先入列
   *
   * 先入列会让撒点循环多拒绝一批贴街的候选 —— 每次拒绝都少消耗
   * 3 次入列用的 rnd()（rotY / variant / 叶色），随机流从第一个
   * 被拒点开始整体错位，整片森林重排（蓝花楹当年就是这样，
   * 代价是全部机位重拍）。现在森林已经是验收基线，不能再动：
   * 行道树放最后，与既有树冲突的那一棵**放弃**（门口、路口
   * 本来就会断开，空一格是街道的常态），森林一棵不动。
   *
   * ## 布局
   *
   * 南北主路两侧各一排，x = ±6.3：离路缘 2.8m 的草肩。
   * 树冠半径 ≈1.9×scale（≤1.7m），冠缘不越车道；
   * 再靠里是出生通道（|x|<6, z 6..33），再靠外就离了街的"面"。
   * - 西列白桦：第三树种第一次亮相，银白树干衬着村舍一侧；
   * - 东列绿阔叶：与蓝花楹（紫冠）错位站，主街"两排绿 + 点紫"；
   * - 东西路南缘三棵：把林荫延伸到办公街区路口
   *   （北缘被 C3 挑檐压到 z≈16.8，放不下第二排）。
   *
   * 坐标全部人工核对：离开相机机位 3.5m、避开门前小径
   * （办公楼前道 / 哨所门前 / C1·C3 门前道）、路障 AABB
   * （±6.6,4 / −6.6,19 / 8,−26 / 30,4.5）与停放的拉力车
   * （7.5,26，东南侧留 4m 空档）。probe-trees 会再跑一遍间距与路面。
   *
   * 与蓝花楹同一铁律：**不消耗 rnd()**。
   * ------------------------------------------------------------------ */
  const streetRows: Array<{
    species: TreeSpecies;
    x: number;
    /** [z, scale, variant, rotY, 叶色] */
    items: ReadonlyArray<readonly [number, number, 0 | 1 | 2, number, number]>;
  }> = [
    {
      species: 'birch',
      x: -6.3,
      items: [
        [-34, 0.82, 0, 1.1, 0.58],
        [-30, 0.74, 2, 2.6, 0.46],
        [-14, 0.86, 1, 0.5, 0.52],
        [-10, 0.72, 0, 3.4, 0.62],
        [-6, 0.8, 2, 1.9, 0.4],
        [0, 0.75, 1, 4.2, 0.55],
        [8, 0.84, 0, 0.9, 0.5],
        [16.8, 0.73, 2, 2.2, 0.6],
        [21, 0.78, 1, 5.1, 0.44],
        [33, 0.7, 0, 3.8, 0.56],
      ],
    },
    {
      species: 'broadleaf',
      x: 6.3,
      items: [
        [-33, 0.85, 1, 0.6, 0.55],
        [-29, 0.78, 0, 2.9, 0.42],
        [-23.5, 0.88, 2, 4.4, 0.62],
        [-9.5, 0.76, 1, 1.4, 0.48],
        [7.5, 0.84, 0, 3.1, 0.58],
        [22, 0.8, 2, 5.3, 0.4],
        [31, 0.74, 1, 2.0, 0.52],
      ],
    },
  ];

  /** 东西路南缘散点：[x, z, scale, variant, rotY, 叶色] */
  const streetSolos: ReadonlyArray<readonly [number, number, number, 0 | 1 | 2, number, number]> = [
    [12.0, 7.2, 0.82, 2, 0.8, 0.6],
    [20.5, 7.2, 0.76, 0, 3.6, 0.46],
    [12.5, 16.8, 0.72, 1, 2.4, 0.5],
  ];
  const plantStreetTree = (
    species: TreeSpecies, x: number, z: number, scale: number,
    variant: 0 | 1 | 2, rotY: number, tint: number,
  ) => {
    const ownGap = MIN_GAP[species];
    for (const t of trees) {
      const gap = Math.max(ownGap, MIN_GAP[t.species]);
      if (Math.hypot(t.x - x, t.z - z) < gap) return;
    }
    trees.push({
      x, z, y: terrainHeight(x, z), species, scale, rotY, variant,
      trunkR: (species === 'birch' ? 0.3 : 0.36) * scale,
      foliageTint: tint,
      planted: true,
    });
  };

  for (const row of streetRows) {
    for (const [z, scale, variant, rotY, tint] of row.items) {
      plantStreetTree(row.species, row.x, z, scale, variant, rotY, tint);
    }
  }
  for (const [x, z, scale, variant, rotY, tint] of streetSolos) {
    plantStreetTree('broadleaf', x, z, scale, variant, rotY, tint);
  }

  /* ------------------------------------------------------------------
   * 垂柳（用户："树能做成柳树那种效果吗"）。
   *
   * 村口主路两侧各一列柳树，x = ±10.5 一带的草肩：
   * - 避开出生通道（|x|<6）、行道树列（±6.3）与路缘净空；
   * - 柳帘垂到 ~2.4m，从村口望过去两排柳条正好在主街两侧形成"门帘"；
   * - 与既有树冲突的那一棵**放弃**（与行道树同一套规则），
   *   全部人工坐标、不消耗 rnd()，森林布局一棵不动。
   * ------------------------------------------------------------------ */
  /** [x, z, scale, variant, rotY, 叶色] */
  const willows: ReadonlyArray<readonly [number, number, number, 0 | 1 | 2, number, number]> = [
    [-9.4, 38.2, 0.98, 1, 2.4, 0.6],
    [-9.6, 40.5, 0.92, 0, 4.4, 0.56],
    [-9.2, 43.5, 1.0, 2, 3.2, 0.64],
    [-9.4, 47.0, 0.9, 1, 1.1, 0.54],
    [-9.0, 51.0, 1.02, 0, 2.9, 0.58],
    [10.2, 42.5, 1.05, 1, 1.9, 0.52],
    [10.0, 45.0, 0.92, 2, 4.6, 0.6],
    [9.6, 48.5, 1.02, 0, 3.3, 0.55],
    [9.4, 52.0, 0.96, 1, 0.7, 0.62],
    [-9.0, -45.0, 0.94, 2, 5.0, 0.52],
  ];
  for (const [wx, wz, ws, wv, wr, wt] of willows) {
    /// 柳冠比阔叶宽（柳帘外缘 ~2.8m），净空按它算
    if (treeBlocked(wx, wz, 2.8 * ws)) continue;
    let tooClose = false;
    for (const t of trees) {
      const gap = Math.max(MIN_GAP.willow, MIN_GAP[t.species]);
      if (Math.hypot(t.x - wx, t.z - wz) < gap) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    trees.push({
      x: wx, z: wz, y: terrainHeight(wx, wz),
      species: 'willow',
      scale: ws,
      rotY: wr,
      variant: wv,
      trunkR: 0.34 * ws,
      /// 柳取色阶中段偏黄（基准绿 → 黄绿的嫩柳色）
      foliageTint: wt,
      planted: true,
    });
  }

  /* ------------------------------------------------------------------
   * 海棠（用户："可以加海棠树了"）。
   *
   * 主角那棵种在 CROSSROAD_CLEARING 正中 —— 那块空地当初就是
   * "我准备放一个大的海棠树"开出来的天窗，现在兑现（半径按现在的
   * 路网与行道树收到 3.6m，见该常量的注释）。
   * 因此它是**唯一**允许落在林间空地里的树：`treeBlocked` 的
   * `ignoreClearings` 参数就是为它加的（其余几棵仍走完整判据）。
   *
   * 其余几棵散在路口四周的草肩与村口，形成"路口一棵大的 + 周围几棵
   * 小的"的树群，而不是孤零零一棵。全部人工坐标、不消耗 rnd()，
   * 与行道树同一套放弃规则（与既有树冲突就不种）。
   * ------------------------------------------------------------------ */
  /** [x, z, scale, variant, rotY, 是否空地主角] */
  const crabapples: ReadonlyArray<readonly [number, number, number, 0 | 1 | 2, number, boolean]> = [
    [-10.0, -1.0, 1.45, 0, 0.7, true],  // 路口空地主角（CROSSROAD_CLEARING 圆心）
    /// 主角西南的一小丛 + 沿东西路南侧向西的一列（z=4 是同一排，故意齐）
    [-11.0, -6.0, 1.05, 1, 2.4, false],
    [-12.0, 4.0, 1.00, 2, 4.1, false],
    [-15.0, 4.0, 0.95, 0, 1.3, false],
    [-18.0, 4.0, 1.00, 1, 5.2, false],
    [-11.0, -10.0, 0.90, 2, 3.3, false],
  ];
  for (const [cx, cz, cs, cv, cr, isCenter] of crabapples) {
    const crownR = 1.9 * cs;
    if (treeBlocked(cx, cz, crownR, isCenter)) continue;
    let tooClose = false;
    for (const t of trees) {
      const gap = Math.max(MIN_GAP.broadleaf, MIN_GAP[t.species]);
      if (Math.hypot(t.x - cx, t.z - cz) < gap) { tooClose = true; break; }
    }
    if (tooClose) continue;
    trees.push({
      x: cx, z: cz, y: terrainHeight(cx, cz),
      species: 'broadleaf',
      scale: cs,
      rotY: cr,
      variant: cv,
      trunkR: 0.36 * cs,
      /// 花色由 blossom=2 整冠覆盖，底色不参与最终观感
      foliageTint: 0.5,
      blossom: 2,
      planted: true,
    });
  }

  /* ------------------------------------------------------------------
   * 竹林（用户："你要加竹林"，本轮"多点竹子"）—— 沿径定植，追加在最后。
   *
   * ## 为什么沿土径
   *
   * 北径是主路向北的延续（柏油在 z=-50 收住，土径钻进林海到 z≈-94），
   * 南径是向南的延续。两条动线各配一片竹海，条件都是别的点位给不了的：
   * 1. **两侧有 24~30m 宽的林带可以整段换成竹子** —— 从路口望过去
   *    就是"一条钻进竹林的小路"，这是竹林最有戏的构图；
   * 2. 北侧那片被堆场（FLAT_ZONES 北侧堆场，z -64..-50）自然挡住起点，
   *    竹丛不会长在混凝土堆场里；
   * 3. 它们是**走得到的路**：竹林不是背景贴图，玩家能走进丛里，
   *      竿墙、节环、叶蓬的透光在近景全部成立。
   *
   * ## 为什么必须"先清带"
   *
   * 第一版只定植、不清场，结果**一丛都没种上**（probe-trees 当场抓到
   * "竹丛 0"）：森林带是按"任意两树 ≥3.6m"撒满的泊松盘采样，
   * 饱和之后域内几乎每一点都落在某棵树的排除圆里 —— 竹丛要求同样
   * 量级的间距，可放置集合在数学上就近乎为空。竹林本来就是要
   * **替换**这一段的林子，所以先按弧长+横向偏移清出竹带再撒丛。
   * 清理发生在撒点循环**之后**：不消耗 rnd()、不碰循环本身，
   * 带外的森林不受这次改动影响。
   * ------------------------------------------------------------------ */
  /** 无状态哈希（与 treeGeometry 的 hash 同一手法） */
  const h01 = (n: number) => {
    const v = Math.sin(n * 127.1) * 43758.5453;
    return v - Math.floor(v);
  };

  const bambooOwnGap = MIN_GAP.bamboo;
  const plantBamboo = (x: number, z: number, scale: number, variant: 0 | 1 | 2, rotY: number) => {
    /// 冠幅按丛的外缘算（丛半径 0.55×scale + 叶蓬外挑）
    if (treeBlocked(x, z, 1.5 * scale)) return;
    for (const t of trees) {
      const gap = Math.max(bambooOwnGap, MIN_GAP[t.species]);
      if (Math.hypot(t.x - x, t.z - z) < gap) return;
    }
    trees.push({
      x, z, y: terrainHeight(x, z),
      species: 'bamboo',
      scale,
      rotY,
      variant,
      /// 碰撞按整丛算：一丛竹子的竿墙是连成片的，挡人合理
      trunkR: 0.5 * scale,
      /**
       * 竹是常绿的，叶色不抽秋黄 —— 但取的是色阶的**中段偏黄**
       * （0.50~0.75：基准绿→黄绿），不是阔叶那种铺满全幅。
       * 第一版取 0.34~0.56（深绿侧），近景截图里整片竹丛发暗发青，
       * 像针叶林；竹的观感是"嫩、亮、黄绿"，色阶必须落在中段以上。
       */
      foliageTint: 0.50 + h01(x * 3.1 + z * 7.7) * 0.25,
      planted: true,
    });
  };

  /**
   * 沿一条土径种一片竹带：先按"弧长 + 横向偏移"清带，再定植。
   *
   * `salt` 只是把哈希索引整体挪开，让两片竹林的疏密节奏不同 ——
   * 同一片竹林复制两份，一眼就能看出来。
   */
  const plantGrove = (trail: TrailDef, s0: number, s1: number, half: number, salt: number) => {
    const cum: number[] = [0];
    for (let i = 1; i < trail.pts.length; i++) {
      const [px, pz] = trail.pts[i - 1];
      const [qx, qz] = trail.pts[i];
      cum.push(cum[i - 1] + Math.hypot(qx - px, qz - pz));
    }
    const total = cum[cum.length - 1];
    /** 沿径按弧长取点：返回 [x, z, 单位切线] */
    const atArc = (s: number): [number, number, number, number] => {
      const u = Math.min(total - 1e-4, Math.max(0, s));
      let i = 1;
      while (i < cum.length - 1 && cum[i] < u) i++;
      const segLen = cum[i] - cum[i - 1] || 1;
      const f = (u - cum[i - 1]) / segLen;
      const [ax, az] = trail.pts[i - 1];
      const [bx, bz] = trail.pts[i];
      return [ax + (bx - ax) * f, az + (bz - az) * f, (bx - ax) / segLen, (bz - az) / segLen];
    };
    /** 点到径的最近参数：[弧长 s, 有符号横向偏移 off]（切线向左为正） */
    const nearPath = (x: number, z: number): [number, number] => {
      let bestD = Infinity;
      let bestS = 0;
      let bestOff = 0;
      for (let i = 1; i < trail.pts.length; i++) {
        const [ax, az] = trail.pts[i - 1];
        const [bx, bz] = trail.pts[i];
        const dx = bx - ax;
        const dz = bz - az;
        const l2 = dx * dx + dz * dz || 1e-6;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const px = ax + dx * t;
        const pz = az + dz * t;
        const d = Math.hypot(x - px, z - pz);
        if (d < bestD) {
          const len = Math.sqrt(l2);
          bestD = d;
          bestS = cum[i - 1] + t * len;
          bestOff = (x - px) * (-dz / len) + (z - pz) * (dx / len);
        }
      }
      return [bestS, bestOff];
    };

    /// 1. 清场：竹带内的程序化乔木移走（定植树一律保留）
    for (let i = trees.length - 1; i >= 0; i--) {
      const t = trees[i];
      if (t.planted) continue;
      const [gs, goff] = nearPath(t.x, t.z);
      if (gs >= s0 && gs <= s1 && Math.abs(goff) <= half) trees.splice(i, 1);
    }

    /// 2. 定植：每 2.0m 弧长一个取点，两侧各三道
    for (let s = s0 + 1, n = 0; s <= s1; s += 2.0, n++) {
      const [cx, cz, tx, tz] = atArc(s);
      for (const side of [-1, 1]) {
        for (const band of [0, 1, 2]) {
          const k = salt + n * 2 + (side > 0 ? 1 : 0) + band * 97;
          const off = band === 0
            ? 3.6 + h01(k * 3.7) * 3.4
            : band === 1
              ? 7.4 + h01(k * 5.9) * 3.2
              : 11.2 + h01(k * 7.1) * 3.0;
          const jitter = (h01(k * 9.1) - 0.5) * 1.8;
          /// 切线的法向（左转 90°）= 横向；沿切线再抖一点，行列不成线
          const x = cx + -tz * off * side + tx * jitter;
          const z = cz + tx * off * side + tz * jitter;
          const scale = 0.95 + h01(k * 11.3) * 0.35;
          const variant = Math.floor(h01(k * 13.7) * 3) as 0 | 1 | 2;
          plantBamboo(x, z, scale, variant, h01(k * 17.9) * Math.PI * 2);
        }
      }
    }
  };

  /// 北径竹海（主路向北的延续）+ 南径竹海（出生点向南的延续）
  plantGrove(TRAILS[0], 17, 46, 15, 0);
  plantGrove(TRAILS[1], 12, 48, 13, 731);

  /* ------------------------------------------------------------------
   * 村内补林（用户："非道路添加树，看起来像深林"）。
   *
   * ## 为什么单独一遍，而不是把主循环的房区接受率调高
   *
   * 主循环的随机流牵动整片森林与所有截图基线；把 5% 改成 30%
   * 会让 12,000 次尝试的接受/拒绝序列全变，已有的森林构图作废。
   * 这里用**独立种子**在村域（|x|≤44、z −40..75）再撒一遍：
   * 已有树木一棵不动，新增树只填空地。
   *
   * ## 净空仍然按产品同一套判据
   *
   * `treeBlocked` 会排除路面、建筑、球场、门前净空、出生通道与
   * 验收机位；再按 TREE_MIN_GAP 做泊松盘间距 —— 所以"深林"是
   * 路外成片的树，路面上和门口仍然是空的。
   * ------------------------------------------------------------------ */
  {
    let seed2 = 0x6d2b79f5;
    const rnd2 = () => {
      seed2 = (seed2 * 1664525 + 1013904223) >>> 0;
      return seed2 / 4294967296;
    };
    const TRIES = 16000;
    for (let i = 0; i < TRIES; i++) {
      const x = -44 + rnd2() * 88;
      const z = -40 + rnd2() * 115;
      if (rnd2() > 0.55) continue;

      const u = rnd2();
      const species: TreeSpecies = u < 0.30 ? 'pine' : u < 0.45 ? 'birch' : 'broadleaf';
      const scale = 0.7 + rnd2() * 0.4;
      const crownR = 1.9 * scale;
      if (treeBlocked(x, z, crownR)) continue;

      let tooClose = false;
      for (const t of trees) {
        const gap = Math.max(MIN_GAP[t.species], MIN_GAP[species]);
        if (Math.hypot(t.x - x, t.z - z) < gap) { tooClose = true; break; }
      }
      if (tooClose) continue;

      trees.push({
        x, z, y: terrainHeight(x, z),
        species,
        scale,
        rotY: rnd2() * Math.PI * 2,
        variant: Math.floor(rnd2() * 3) as 0 | 1 | 2,
        trunkR: (species === 'pine' ? 0.42 : 0.36) * scale,
        foliageTint: 0.2 + rnd2() * 0.65,
        planted: false,
      });
    }
  }

  /* ------------------------------------------------------------------
   * 林区补密（用户："非城镇部分也要多加树"）。
   *
   * 主循环受林缘退让与山顶留白限制，森林带仍有大量空隙。
   * 这里再撒一遍，只补**城镇外**（outsideTown > 0），并沿用主循环
   * 同一条林缘过渡与山顶稀疏公式 —— 密的是林子，不是把山堡封死。
   * 独立随机种子，已有树的构图不动。
   * ------------------------------------------------------------------ */
  {
    let seed3 = 0x51ed270b;
    const rnd3 = () => {
      seed3 = (seed3 * 1664525 + 1013904223) >>> 0;
      return seed3 / 4294967296;
    };
    const TRIES = 12000;
    for (let i = 0; i < TRIES; i++) {
      const x = (rnd3() - 0.5) * (ARENA_SIZE - 4.4);
      const z = (rnd3() - 0.5) * (ARENA_SIZE - 4.4);
      const ot = outsideTown(x, z);
      if (ot <= 0) continue;

      /// 林缘软过渡（与主循环同一条波纹与保留率）
      const edgeWobble = (valueNoise(x / 21 + 7.3, z / 21 - 3.1) - 0.5) * 9;
      const otEff = Math.max(0, ot + edgeWobble);
      if (otEff < TOWN_TREE_CLEAR) {
        const k = otEff / TOWN_TREE_CLEAR;
        if (rnd3() > TOWN_TREE_EDGE_KEEP + (1 - TOWN_TREE_EDGE_KEEP) * Math.pow(k, 1.5)) continue;
      } else if (rnd3() > 0.65) {
        continue;
      }

      /// 山顶留白（与主循环同一公式，保住"看得见风景"的山脊）
      const hillK = Math.min(1, hillHeight(x, z) / HILL_TREE_FADE);
      if (rnd3() > 1 - Math.pow(hillK, 1.4) * HILL_TREE_CUT) continue;

      const u = rnd3();
      const forestDepth = Math.min(1, ot / 16);
      const pineChance = 0.28 + forestDepth * 0.12;
      const species: TreeSpecies =
        u < pineChance ? 'pine' : u < pineChance + 0.15 ? 'birch' : 'broadleaf';
      const scale = species === 'pine'
        ? 0.60 + rnd3() * 0.70
        : 0.55 + rnd3() * 0.50;
      const crownR = 1.9 * scale;
      if (treeBlocked(x, z, crownR)) continue;

      let tooClose = false;
      for (const t of trees) {
        const gap = Math.max(MIN_GAP[t.species], MIN_GAP[species]);
        if (Math.hypot(t.x - x, t.z - z) < gap) { tooClose = true; break; }
      }
      if (tooClose) continue;

      trees.push({
        x, z, y: terrainHeight(x, z),
        species,
        scale,
        rotY: rnd3() * Math.PI * 2,
        variant: Math.floor(rnd3() * 3) as 0 | 1 | 2,
        trunkR: (species === 'pine' ? 0.42 : 0.36) * scale,
        foliageTint: 0.15 + rnd3() * 0.8,
        planted: false,
      });
    }
  }

  return trees;
}

/**
 * 树木布局。渲染与碰撞的唯一来源。
 *
 * 注意：这是**模块加载时算一次**的结果，不是每帧生成。
 */
export const TREES: TreeDef[] = generateTrees();

/** 敌人巡逻点候选（阶段 5 使用，先占位记录关卡设计意图）。 */
export const PATROL_POINTS = [
  { x: 0, y: 0, z: 8 },
  { x: -16, y: 0, z: -12 },
  { x: 18, y: 0, z: -14 },
  { x: -22, y: 0, z: 18 },
  { x: 16, y: 0, z: 0 },
];
// ============================================================
// 地被植物（草 / 野花 / 蕨）
// ============================================================

/**
 * 一丛地被植物的布局定义。
 *
 * 与 TreeDef 的区别：地被**不进碰撞**。
 * 玩家踩着草走是 FPS 的正常体验，如果每丛草都是障碍物，
 * 场地会变成"看不见的减速带"。所以这里只有视觉坐标。
 */
export interface GroundCoverDef {
  x: number;
  z: number;
  /** 地面高度（terrainHeight 快照，山坡上的草要跟着坡走） */
  y: number;
  /** 整体缩放 */
  scale: number;
  /** 绕 y 轴旋转 */
  rotY: number;
  /** 颜色变体索引：决定花的花色、草的冷暖倾向 */
  tint: number;
}

/**
 * 地被植物的禁放判定。
 *
 * ## 与树（treeBlocked）的规则**故意不同**
 *
 * 树不能压路面：树冠会挡住通行视线，而且路面下方有树根很怪。
 * 地被的密度提升只作用于**非道路区域**（用户澄清："我说的是
 * 非道路上面植被密度提高"）—— 路面保持干净，两侧的高草把路夹窄，
 * 远看几乎被植被吞掉，但柏油上没有草。
 *
 * 所以这里只排除五种情况：
 * 1. **建筑/院墙内部**（草长在房子里毫无意义，还会从地板缝冒出来）
 * 2. **路面整幅**（含 0.25m 路缘；密度只加在路外）
 * 3. **门前净空区**（用户："门前不要有障碍物，包括围栏"）
 * 4. 十字路口旁预留空地（海棠树位，只放行低草）
 * 5. 相机机位 1.5m 内（验收机位不能被草糊住，理由同树）
 *
 * 掩体（crate/barrier）内部也排除 —— 箱子里的草是穿模。
 */
function groundCoverBlocked(x: number, z: number, radius: number): boolean {
  /**
   * 建筑与掩体：按 AABB 扩张 radius 判相交。
   *
   * 注意这里**不加**树的 0.8m 额外净空 ——
   * 草贴着墙根长才是自然的（真实世界里墙脚全是杂草）。
   * 但盒子内部必须排除，否则草会从建筑地板里穿出来。
   */
  for (const box of LEVEL_BOXES) {
    if (
      Math.abs(x - box.x) < box.hx + radius * 0.4 &&
      Math.abs(z - box.z) < box.hz + radius * 0.4
    ) {
      return true;
    }
  }

  /**
   * 足球场：草皮上不长野草丛（用户圈地建球场）。
   *
   * 判据带 radius，所以高草/蕨/野花一律退到场地边线之外；
   * 只按点判的话，1m 高的高草会从白线里穿出来。
   */
  if (insidePitch(x, z, radius * 0.5)) return true;

  /**
   * 路面：**整幅不长草**。用户澄清："我说的是非道路上面植被密度提高" ——
   * 密度提升只作用于路外，柏油路面保持干净；两侧的高草把路"夹"窄，
   * 从远处看路几乎被植被吞掉，但路面上本身没有草。
   */
  for (const band of ROAD_BANDS) {
    if (
      Math.abs(x - band.cx) < band.hx + 0.25 + radius * 0.4 &&
      Math.abs(z - band.cz) < band.hz + 0.25 + radius * 0.4
    ) {
      return true;
    }
  }

  /// 土径：路面中心不长草（径面由着色器画成土的），径缘外留一圈花
  if (distanceToTrail(x, z) < Math.max(0.35, radius * 0.5)) return true;

  /**
   * 门前净空：用户"门前不要有障碍物，包括围栏"。
   * 草虽然不是碰撞体，但一丛高草糊在门口同样影响使用；门前往外
   * 留出与围栏同一份净空区（略收一点边，避免边缘草悬在门框上）。
   */
  if (insideDoorApproach(x, z, radius * 0.5 + 0.15)) return true;

  /**
   * 十字路口旁的空地：只留低草（radius 0.26 < 0.3），
   * 中草/高草/花/蕨全部退出 —— 给海棠树留一块能看见树下的干净地。
   */
  if (
    radius > 0.3 &&
    Math.hypot(x - CROSSROAD_CLEARING.x, z - CROSSROAD_CLEARING.z) < CROSSROAD_CLEARING.r
  ) {
    return true;
  }

  /// 相机机位：1.5m 内不长草（比树的 3.5m 小得多 —— 草只有 0.4m 高，糊不住镜头）
  for (const cam of CAMERA_CLEARANCES) {
    if (Math.hypot(x - cam.x, z - cam.z) < 1.5) return true;
  }

  return false;
}

/**
 * 撒点（确定性伪随机，理由同 generateTrees）。
 *
 * ## 密度是这次的核心诉求
 *
 * 用户明确要求"植被一定要多"。所以这里不是几十丛，而是**数千丛**。
 *
 * 为什么敢开到几千：全部走 InstancedMesh，draw call 与数量无关。
 * 真正的成本是顶点数 —— 一丛草约 42 顶点（6 叶 × 7 顶点），
 * 3000 丛 = 126k 顶点，对现代 GPU 是小菜（一张 1M 顶点的场景很正常）。
 * 花的顶点更多（9 叶 + 9 花 ≈ 180 顶点/丛），所以花的数量要少一个量级。
 *
 * ## 为什么用「拒绝采样」而不是网格抖动
 *
 * 网格抖动虽然均匀，但密度变化一眼可辨（行列感）。
 * 拒绝采样配合固定种子能得到自然的疏密斑块 —— 有的地方密、有的地方稀，
 * 这才是野外地被的样子。
 */
function scatterGroundCover(
  count: number,
  seedInit: number,
  opts: {
    /** 最小间距（米）。草可以很密，蕨要留空间 */
    minGap: number;
    /** 场地边距 */
    margin: number;
    /** 概率性地偏爱某处（0~1 返回 true 表示接受），用于做出疏密斑块 */
    bias?: (x: number, z: number, rnd: () => number) => boolean;
    /** 尺寸范围 */
    scaleMin: number;
    scaleMax: number;
    /** 颜色变体数量 */
    tints: number;
    /**
     * 尝试次数倍率（默认 3.4）。簇状 bias（草甸斑块）把接受率压到
     * 均匀撒点的一半左右，花组要相应提高倍率才够达到目标丛数。
     */
    attemptScale?: number;
  },
): GroundCoverDef[] {
  const out: GroundCoverDef[] = [];
  let seed = seedInit;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  /**
   * 尝试次数 = 目标数量 × 3.2。
   *
   * 这个倍率是实测出来的：地被的禁放区比树小得多（只有建筑内部 + 车道中心），
   * 所以拒绝率远低于树（树要 2.1 倍尝试才够）。
   * 3.2 倍能稳定达到目标数量；如果后续改禁放规则，这个数要跟着调。
   *
   * 注意：**最小间距也会造成拒绝**。密度越高，间距冲突越多，
   * 达标的难度越大 —— 低草 6800 丛 / minGap 0.28m 时，
   * 靠 3.2 倍尝试刚好够，再密就要提这个倍率。
   */
  const attempts = Math.ceil(count * (opts.attemptScale ?? 3.4));

  /**
   * 空间哈希网格做最小间距判定。
   *
   * 原来是对 `out` 做线性扫描（O(n²)）。2600 丛时是 340 万次、
   * 约 30ms 尚可接受；但提到 6800 丛后会变成 **2300 万次 hypot**，
   * 实测要 400ms 以上 —— 这发生在模块加载期，会直接拖慢首屏。
   *
   * 网格边长取 minGap，于是"可能冲突"的候选只落在相邻 3×3 个格子里，
   * 单次查询从 O(n) 降到 O(1)（每格约 1~2 个点）。
   * 这是标准的均匀网格加速，坐标范围固定，不需要动态扩容。
   */
  const cell = Math.max(0.05, opts.minGap);
  const grid = new Map<string, GroundCoverDef[]>();
  const cellKey = (ix: number, iz: number) => `${ix},${iz}`;
  const insert = (d: GroundCoverDef) => {
    const k = cellKey(Math.floor(d.x / cell), Math.floor(d.z / cell));
    const bucket = grid.get(k);
    if (bucket) bucket.push(d);
    else grid.set(k, [d]);
  };
  const closeToExisting = (x: number, z: number): boolean => {
    const cx = Math.floor(x / cell);
    const cz = Math.floor(z / cell);
    /// 只需查 3×3：间距 ≥ cell 时，更远的格子不可能有冲突
    for (let ix = cx - 1; ix <= cx + 1; ix++) {
      for (let iz = cz - 1; iz <= cz + 1; iz++) {
        const bucket = grid.get(cellKey(ix, iz));
        if (!bucket) continue;
        for (const g of bucket) {
          if (Math.hypot(g.x - x, g.z - z) < opts.minGap) return true;
        }
      }
    }
    return false;
  };

  for (let i = 0; i < attempts && out.length < count; i++) {
    const x = (rnd() - 0.5) * (ARENA_SIZE - opts.margin * 2);
    const z = (rnd() - 0.5) * (ARENA_SIZE - opts.margin * 2);

    if (groundCoverBlocked(x, z, opts.minGap)) continue;
    if (opts.bias && !opts.bias(x, z, rnd)) continue;
    if (closeToExisting(x, z)) continue;

    const d: GroundCoverDef = {
      x,
      z,
      y: terrainHeight(x, z),
      scale: opts.scaleMin + rnd() * (opts.scaleMax - opts.scaleMin),
      rotY: rnd() * Math.PI * 2,
      tint: Math.floor(rnd() * opts.tints),
    };
    out.push(d);
    insert(d);
  }

  return out;
}

/**
 * 各组地被的最小间距（米）。
 *
 * **导出而非内联在 scatter 调用里**，唯一的理由是：
 * 验收工具必须能读到与产品完全相同的数值。
 * 曾经的教训 —— 测试里手抄一份 minGap（0.42/0.9/1.4…），
 * 产品调密到 0.28 之后测试立刻报 6 项假 FAIL，
 * 而"过近 2092 对"这个数字看起来完全像是产品真的出了问题。
 *
 * 顺手也是一张"物种密度"速查表：草能挤到 28cm，
 * 蕨要 1.7m —— 这个斜率反映的是植株冠幅，调参时有用。
 */
export const GROUND_COVER_MIN_GAP = {
  grassLow: 0.26,
  grassMid: 0.34,
  grassTall: 0.52,
  flowerViolet: 0.92,
  flowerWhite: 0.96,
  flowerGold: 1.0,
  fern: 1.55,
} as const;

/**
 * 房区边界（矩形）。用户要求"把房区和森林分开"：
 * 房区 = z ≥ −40 且 |x| ≤ 44 的东南大半场（出生点、街道、6 栋楼、教堂都在这）；
 * 房区之外（北侧山地带 + 东西远角）是森林。
 * 返回值 = 到房区矩形的距离（0 = 在房区内）。
 *
 * 用矩形而不是"到出生点半径"：半径判据会把教堂（x −43）划进森林，
 * 撒点就会往教堂尖塔边上长松树 —— 分区判据必须跟着**地块形状**走。
 */
export function outsideTown(x: number, z: number): number {
  const dz = Math.max(0, -40 - z);
  const dx = Math.max(0, Math.abs(x) - 44);
  return Math.hypot(dz, dx);
}

/**
 * 森林度（0~1）：离开房区后 12m 内爬满。
 * 地被的各组 bias 全部改用它做"森林密、房区疏"的分区权重，
 * 这是"低植被没有层次"的另一半答案：层次不仅是高度分段，
 * 还得有**平面斑块** —— 路边一片、林下一片，而不是全场均匀撒盐。
 */
function forestScore(x: number, z: number): number {
  return Math.max(0, Math.min(1, (outsideTown(x, z) - 2) / 12));
}

/**
 * 草甸斑块（0~1）：把地被从"全场均匀撒盐"整理成**成片草甸 + 空地**。
 *
 * 用户："植被不要杂乱无章"。上一版加入 forestScore 只解决了
 * "房区疏、林区密"的大分区，房区内部与林下仍然是均匀噪声 ——
 * 每 0.3m 一丛草、花随机插在草丛里，近看就是一张碎花地毯。
 *
 * 真实草甸是有斑块的：一片草叶密的洼地，隔几米是一片矮草/裸土，
 * 边界由水、踩踏、光照决定。这里用两级值噪声叠出这种中尺度斑块：
 * 主斑约 24m、细斑约 8.5m（都远大于植株间距，落在斑块里的人才会成片）。
 *
 * 返回值直接当**接受概率因子**用（0~1 再接各组自己的增益），
 * 所以斑块之间的差别是"草密/草稀"，而不是"有/无" —— 完全空白的
 * 秃斑在视觉上比均匀草更假。
 */
function meadowPatch(x: number, z: number): number {
  const broad = valueNoise(x / 24 + 3.7, z / 24 - 1.9);
  const fine = valueNoise(x / 8.5 - 5.3, z / 8.5 + 8.1);
  return broad * 0.72 + fine * 0.28;
}

/**
 * 草：低草 + 高草两层。
 *
 * 分层是参考项目的做法（0.35~0.5m 翡翠绿 + 0.9~1.05m 金色莎草）。
 * 好处是纵向层次：贴地的细密草 + 穿插的高草，
 * 比单一高度的草皮真实得多。
 *
 * ## 数量照覆盖率倒推（基数随场地边长换算）
 *
 * 120×120 = 14400 m²，去掉建筑/道路后约 11000 m² 可用地面。
 * 要"看着像草地"需 60% 覆盖 → 11000×0.6/0.2 ≈ 33000 丛上限；
 * 但地被是纯填充率换顶点数的活，先取中位：
 * 低草 16000 + 中草 6000 + 高草 5000 ≈ 27000 丛（覆盖率约 50%），
 * 其中约七成落在森林带（林下草甸），三成落在房区路肩。
 *
 * **150 → 210（面积 ×1.96）时八组数量全部 ×1.96**：
 * 这几个 count 是**绝对丛数**，不跟着 ARENA_SIZE 走，只改边长会让
 * 扩出来的环带密度腰斩（21600 m² 新地面铺半密的草 = 一眼看出新旧边界）。
 * 放大后 71540 丛、约 3.3M 三角面 —— 这是本轮性能的主要增量，
 * 若帧时间吃紧，第一刀应砍在"远处草丛不实例化"（见 GroundCoverField），
 * 而不是把这里改小：密度是地景成立的前提，距离才是可协商的。
 */
export const GRASS_LOW: GroundCoverDef[] = scatterGroundCover(90000, 0x2545f491, {
  minGap: GROUND_COVER_MIN_GAP.grassLow,
  margin: 1.0,
  scaleMin: 0.55,
  scaleMax: 0.95,
  tints: 3,
  /// 斑块把接受率压掉约一成，尝试倍率相应补回来
  attemptScale: 5.0,
  /**
   * 疏密偏好：路边草旺 + 森林带整体更密（房区只留稀疏点缀），
   * 再乘草甸斑块（0.62~1.17，低草只随斑块轻微起伏 —— 它是"底"，
   * 跟着斑块一起大起大落会让地面露出秃斑）。
   * 接受概率 = 路侧增益 × 分区 × (0.62 + 0.55 × 斑块)。
   */
  bias: (x, z, rnd) => {
    let d = Infinity;
    for (const band of ROAD_BANDS) {
      const dx = Math.max(0, Math.abs(x - band.cx) - band.hx);
      const dz = Math.max(0, Math.abs(z - band.cz) - band.hz);
      d = Math.min(d, Math.hypot(dx, dz));
    }
    const roadGain = d < 6 ? 1.0 : 0.72 + 0.28 * Math.max(0, 1 - (d - 6) / 18);
    const patch = 0.62 + 0.55 * meadowPatch(x, z);
    return rnd() < roadGain * (0.35 + 0.65 * forestScore(x, z)) * patch;
  },
});

/**
 * 中层草：0.6~0.85m。
 *
 * ## 这一层是"低植被没有层次"的主要解药
 *
 * 原来只有低草（0.32~0.55m）和高草（0.74~1.11m）两层。
 * 但高草只有 1600 丛、覆盖率不到 15%，视觉上等于"稀疏的高草戳在矮草坪里"。
 * 中间那档高度几乎没有实例，纵向就是断的。
 *
 * 补一层 0.55~0.85m、数量 4200 的中草之后：
 * 低草铺底 → 中草过渡 → 高草点缀 → 灌木起坡 → 树冠收顶，
 * 五段高度连续上升,才有"植被分层"的观感。
 */
export const GRASS_MID: GroundCoverDef[] = scatterGroundCover(36000, 0x7f4a7c15, {
  minGap: GROUND_COVER_MIN_GAP.grassMid,
  margin: 1.2,
  scaleMin: 0.55,
  scaleMax: 0.82,
  tints: 3,
  attemptScale: 5.0,
  /// 中草：不再避开道路 —— 用户要"几乎看不见路"，路面与路肩都要长草；
  /// 斑块权重 0.3~1.82（中草是"草甸感"的主体，斑块起伏给足）
  bias: (x, z, rnd) => {
    const patch = 0.3 + 1.52 * meadowPatch(x, z);
    return rnd() < (0.45 + 0.55 * forestScore(x, z)) * patch;
  },
});

export const GRASS_TALL: GroundCoverDef[] = scatterGroundCover(34000, 0x68e31da4, {
  minGap: GROUND_COVER_MIN_GAP.grassTall,
  margin: 1.4,
  scaleMin: 0.78,
  scaleMax: 1.1,
  tints: 3,
  attemptScale: 4.8,
  /**
   * 高草：森林带林缘 + **道路两侧的路肩**最密。
   *
   * 路侧权重是这一轮"看不见路"的主力：高草 0.8~1.1m，
   * 在路肩成片之后，从远处只能看到一条被草浪掩住的轮廓。
   * 路面本身仍被 groundCoverBlocked 排除，不会长到柏油上。
   * 斑块权重 0.16~1.8 —— 高草成片是要么没有、要么一大片。
   */
  bias: (x, z, rnd) => {
    const dc = Math.hypot(x, z) / (ARENA_SIZE * 0.5);
    let d = Infinity;
    for (const band of ROAD_BANDS) {
      const dx = Math.max(0, Math.abs(x - band.cx) - band.hx);
      const dz = Math.max(0, Math.abs(z - band.cz) - band.hz);
      d = Math.min(d, Math.hypot(dx, dz));
    }
    const road = d < 7 ? 1.0 : 0.45;
    const patch = 0.16 + 1.64 * meadowPatch(x + 61, z - 43);
    return rnd() < Math.min(
      1,
      road * (0.4 + dc * 0.3) * (0.3 + 0.7 * forestScore(x, z)) * patch,
    );
  },
});

/**
 * 野花：三个色系簇。
 *
 * 分成三组而不是随机染色，是因为**成片同色的花才好看**。
 * 真实野花是成片同种的（一片紫、一片白、一片黄），
 * 如果每朵随机取色会变成"彩色噪点"。
 *
 * 所以这里用三个独立的撒点集合，每组偏一处区域 ——
 * 走到场地不同角落会看到不同色的花带。
 */
export const FLOWERS_VIOLET: GroundCoverDef[] = scatterGroundCover(12000, 0x1b873593, {
  minGap: GROUND_COVER_MIN_GAP.flowerViolet,
  margin: 1.6,
  scaleMin: 0.75,
  scaleMax: 1.2,
  tints: 1,
  /// 花簇斑块（平方项）把接受率压到均值 ~0.7，尝试倍率补到 6
  attemptScale: 6.0,
  /**
   * 偏爱 +X 半场 × 森林带。
   *
   * **必须返回 boolean**。之前写成 `(x > -6 ? 1 : 0.3) * (rnd() < 0.95 ? 1 : 0)`，
   * 返回的是数字 1 / 0.3 / 0，而调用方是 `if (!bias(...)) continue`——
   * `!0.3 === false`，等式右边永远是"通过"，实际效果退化成
   * "全局 5% 拒绝"，花均匀铺满整个场地，和"成片同色花带"的设计完全相反。
   * 这类 bug 不会报错，只会让花的位置看起来"随机得没道理"。
   *
   * 分界线取 **0**（正中间），不取 -6 这类偏心值 ——
   * bias 的分界与验收断言的分界必须是同一条线，
   * 否则"偏向某半场"这件事无法被验证（曾经取 z>4 而断言判 z>0，
   * 中间 4m 的狭窄区间以 0.35 的低概率被接受，把比例从 2.9 稀释到 1.57）。
   */
  bias: (x, z, rnd) => {
    const p = meadowPatch(x + 37, z + 11);
    const clump = 0.25 + 1.5 * p * p;
    return rnd() < (x > 0 ? 1.0 : 0.3) * (0.25 + 0.75 * forestScore(x, z)) * clump;
  },
});

export const FLOWERS_WHITE: GroundCoverDef[] = scatterGroundCover(10800, 0xcc9e2d51, {
  minGap: GROUND_COVER_MIN_GAP.flowerWhite,
  margin: 1.6,
  scaleMin: 0.75,
  scaleMax: 1.15,
  tints: 1,
  attemptScale: 6.0,
  /// 偏爱 -X 半场 × 森林带（理由同上：返回概率比较、分界线取 0）；
  /// 花簇用偏移相位，紫/白/金三色各占不同的斑块
  bias: (x, z, rnd) => {
    const p = meadowPatch(x - 29, z + 53);
    const clump = 0.25 + 1.5 * p * p;
    return rnd() < (x < 0 ? 1.0 : 0.3) * (0.25 + 0.75 * forestScore(x, z)) * clump;
  },
});

export const FLOWERS_GOLD: GroundCoverDef[] = scatterGroundCover(9000, 0x85ebca6b, {
  minGap: GROUND_COVER_MIN_GAP.flowerGold,
  margin: 1.8,
  scaleMin: 0.7,
  scaleMax: 1.1,
  tints: 1,
  attemptScale: 5.0,
  /**
   * 金色莎草 = "进场第一眼的路边草甸"，设计意图是**向阳开阔处**：
   * 南侧（出生点方向）密、房区路肩密，森林深处反而稀
   * —— 与紫/白花的"进林"权重相反。前几版给它也乘了 forestScore，
   * 结果 -Z 林带的金花把南侧比例稀释到 1.51，被"≥1.6"断言打回
   * （断言是对的， bias 写错了场景）。
   */
  bias: (x, z, rnd) => {
    const south = z > 0 ? 1.0 : 0.35;
    const open = 1 - forestScore(x, z) * 0.7; // 林外 1.0，林内 0.3
    const p = meadowPatch(x - 71, z - 47);
    const clump = 0.25 + 1.5 * p * p;
    return rnd() < south * open * clump;
  },
});

/**
 * 蕨类：放在森林带与围墙根。
 * 120m 场地下旧的 "22~33 环带" 判据已经对不上分区，
 * 改成"森林度 × 边界环带"双权重。
 */
export const FERNS: GroundCoverDef[] = scatterGroundCover(9500, 0xc2b2ae35, {
  minGap: GROUND_COVER_MIN_GAP.fern,
  margin: 2.0,
  scaleMin: 0.85,
  scaleMax: 1.45,
  tints: 1,
  attemptScale: 5.0,
  /// 蕨类同样按斑块集群（森林阴湿处成片），相位与其他组错开
  bias: (x, z, rnd) => {
    const dc = Math.max(Math.abs(x), Math.abs(z));
    const nearWall = dc > 42 && dc < 55;
    const patch = 0.3 + 1.4 * meadowPatch(x - 19, z + 23);
    return rnd() < (nearWall ? 1 : 0.3) * (0.3 + 0.7 * forestScore(x, z)) * patch;
  },
});

/**
 * 地被植物总数（诊断用）。
 *
 * 曾经的 SHRUBS（0.9~1.7m 的中层灌木）已删除 ——
 * 用户："那个灌木最好删掉，因为太高挡视野"。
 * 它原本补的是"草 → 树冠"之间的高度空白，但对第一人称来说
 * 1m+ 的实心团块正好糊住路面与地平线，代价远大于层次收益。
 */
export const GROUND_COVER_TOTAL =
  GRASS_LOW.length +
  GRASS_MID.length +
  GRASS_TALL.length +
  FLOWERS_VIOLET.length +
  FLOWERS_WHITE.length +
  FLOWERS_GOLD.length +
  FERNS.length;
