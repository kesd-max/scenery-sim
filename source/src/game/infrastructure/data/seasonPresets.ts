/**
 * 季节预设（春 / 夏 / 秋 / 冬）。
 *
 * ## 为什么季节是"一张表 + 一次写入"
 *
 * 用户要的是**一键切换**，而不是再散出一排"树色 / 草色 / 雪量"滑块。
 * 所以一个季节必须同时决定下面这些事，且它们必须来自同一份数据：
 *
 * | 通道 | 消费者 |
 * |---|---|
 * | `foliageTint` / `foliageKeep` | 树冠着色器（色相 + 落叶比例） |
 * | `groundCoverTint` / `groundCoverSnow` | 地被着色器（草色 + 被雪埋） |
 * | `snowCover` / `roadSnowScale` | 地面与路面着色器（积雪） |
 * | `leafStyle` | 空中飘落物（樱花 / 无 / 秋叶 / 雪） |
 * | `sunTint` / `fogTint` / `exposure` | 环境合成（光色、雾、曝光） |
 *
 * 如果把这些拆成多个设置项，玩家会调出"冬天下樱花"这种自相矛盾的组合，
 * 而且要切四次才能换季。季节是一等公民，其余是它的展开。
 *
 * ## 和「时间 / 天气」的关系
 *
 * 三者**正交**：季节管"世界的状态"，时间管"太阳在哪"，天气管"天在下什么"。
 * 所以「冬天的暴雨」是合法组合（雨雪交加），「秋天正午」也合法。
 * UI 上季节是独立一组，不与天气轮换互相干扰。
 *
 * ## 颜色都是线性空间
 *
 * 与 `FOLIAGE_PALETTES` / `GRASS_PALETTES` 一致：这些值是**倍率**
 * （乘在原有配色上），不是最终像素。乘法的好处是季节不会破坏
 * 每个子系统自己标定过的明暗关系 —— 这一点在树冠色阶上踩过坑
 * （换整套 palette 会让树与树的明暗结构都不一致）。
 */

import type { LeafStyle } from './leafPresets';
import type { TreeSpecies } from './levelLayout';

export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter';

/**
 * 「强调树」（樱花 / 枫）。
 *
 * ## 为什么不做成两个新树种
 *
 * 加树种意味着新的几何、新的图集、新的实例分组 —— 而树木的实例化是
 * 按「物种 × 变体」分组的，多两个物种就是多 6 次 draw call 与两套贴图，
 * 换来的只是"这批树换个颜色"。真正的差别在**颜色**上：
 * 樱花树与枫树的识别度来自冠色，不是叶片形状（10cm 的叶在世界里只有几个像素）。
 *
 * 所以做成"按每棵树的叶色偏移挑一批改色"：
 * - 春：`vTint` 最高的一批阔叶 → 樱花粉（夹杂在新绿里，正是春天的样子）
 * - 秋：较高的一批 → 枫红（在金黄林相里散着红枫）
 *
 * 松树的 `vTint` 上限只有 0.5（见 levelLayout 的 foliageTint 生成），
 * 而阈值都在 0.7 以上，所以松树**永远不会**变成樱花或枫 —— 不需要额外判物种。
 */
export interface SeasonAccent {
  /**
   * 强调树的**受光色**（线性反照率）。`null` = 本季没有强调树。
   *
   * 给的是 cel 三档里"受光"那一档，暗档/中间调由 shader 按 0.30 / 0.62
   * 的比例推出来 —— 这样强调树的立体感和普通树一致。
   */
  color: [number, number, number] | null;
  /** 阈值：树的 `foliageTint` 高于它才改色（0~1，越大改色的树越少） */
  start: number;
  /** 改色强度 0~1（留一点本色，树冠不会变成纯色块） */
  strength: number;
}

export interface SeasonPreset {
  key: SeasonKey;
  /** UI 标签 */
  label: string;
  /** 一句话说明（UI 提示） */
  note: string;

  /// ---- 树冠 ----
  /**
   * 树冠色相倍率（乘在每棵树的叶色阶之上）。
   *
   * 春给一点黄绿、夏压红提绿、冬整体偏冷偏蓝。
   * 超过 1 是允许的（线性值乘 1.1 仍远未到白），
   * 但不要给到 1.5 以上 —— 会把 cel 阴影档一起推亮，树冠失去层次。
   */
  foliageTint: [number, number, number];
  /**
   * 保留的树冠卡片比例（0~1），按树种分。
   *
   * 冬天阔叶/白桦落叶，靠**整卡剔除**实现：树冠几何本来就是一簇 cards，
   * 丢掉一部分卡片就是"叶子掉了"，比把叶片缩小更像落叶后的枝干。
   * 松树常绿，只掉少量老针（0.9）；白桦与阔叶同为零（银白枝干配雪，
   * 正是冬天最好认的树）。
   */
  foliageKeep: Record<TreeSpecies, number>;
  /**
   * 强调树（樱花 / 枫）。见 `SeasonAccent`。
   *
   * 春天是"林子里夹着几棵樱花树"，不是"整片林子变成粉色" ——
   * 所以阈值给得高（只有最暖的那 20~30% 阔叶改色）。
   */
  accent: SeasonAccent;

  /// ---- 地被 ----
  /** 草/花/蕨的颜色倍率 */
  groundCoverTint: [number, number, number];
  /** 被雪掩埋的比例 0~1（草尖露在雪外，不是整片消失） */
  groundCoverSnow: number;
  /**
   * 野花是否开放。
   *
   * 只有春天给 true：草丛里的紫/白/金三色野花是春最强的识别信号，
   * 夏天与秋天继续让它们开着，草地上会一直铺着一层彩色噪点
   * （每朵花在远处只有几个像素，饱和度高时像一地 LED）。
   * 冬天由雪埋判定单独关掉，不必重复写 false。
   */
  flowers: boolean;

  /// ---- 飘落物 ----
  /** 一键切换季节时同时设定的空中飘落物 */
  leafStyle: LeafStyle;

  /// ---- 积雪 ----
  /** 地面积雪覆盖 0~1（0 = 无雪） */
  snowCover: number;
  /**
   * 路面积雪相对草地的比例。
   *
   * 路面是踩踏/清扫过的，雪比草地薄；给 1 会让整条路变成纯白，
   * 看不出这是路（路缘、裂缝全被抹平）。
   */
  roadSnowScale: number;

  /// ---- 光与雾 ----
  /** 太阳/天光色温倍率 */
  sunTint: [number, number, number];
  /** 季节雾色（与时间×天气的雾色混合） */
  fogTint: [number, number, number];
  /** 季节雾色混合强度 0~1 */
  fogTintAmount: number;
  /** 曝光倍率：雪地反照率高，冬天要压一点，否则整屏过曝 */
  exposure: number;
}

export const SEASONS: Record<SeasonKey, SeasonPreset> = {
  /**
   * 春：嫩绿、樱花。
   *
   * 树冠乘一点黄绿（新叶没有夏天那么厚），地被也提亮，
   * 空中飘樱花瓣 —— 这三件事一起才像"春天"，只换花瓣会像秋天开樱花。
   */
  spring: {
    key: 'spring',
    label: '春',
    note: '嫩绿新叶 + 樱花飘落',
    foliageTint: [1.10, 1.12, 0.86],
    foliageKeep: { pine: 1.0, broadleaf: 1.0, birch: 1.0, bamboo: 1.0, willow: 1.0 },
    accent: { color: [0.255, 0.082, 0.112], start: 0.74, strength: 0.92 },
    groundCoverTint: [1.10, 1.12, 0.90],
    groundCoverSnow: 0,
    flowers: true,
    leafStyle: 'sakura',
    snowCover: 0,
    roadSnowScale: 0,
    sunTint: [1.02, 1.0, 0.97],
    fogTint: [0.62, 0.72, 0.76],
    fogTintAmount: 0.12,
    exposure: 1.0,
  },

  /**
   * 夏：最浓的绿，空中没有飘落物。
   *
   * 压红提绿（0.92 / 1.06 / 0.94）：夏天叶绿素最密，反照率就是偏绿偏暗。
   * 飘落物给 `none` —— 盛夏没有落叶也没有花瓣，这是季节差异里最容易被
   * 忽略、但一旦给错就"四季都像秋天"的一项。
   */
  summer: {
    key: 'summer',
    label: '夏',
    note: '深绿浓荫，无飘落物',
    foliageTint: [0.88, 1.08, 0.94],
    foliageKeep: { pine: 1.0, broadleaf: 1.0, birch: 1.0, bamboo: 1.0, willow: 1.0 },
    accent: { color: null, start: 1.0, strength: 0 },
    groundCoverTint: [0.86, 1.04, 0.90],
    groundCoverSnow: 0,
    flowers: false,
    leafStyle: 'none',
    snowCover: 0,
    roadSnowScale: 0,
    sunTint: [1.0, 1.0, 1.0],
    fogTint: [0.54, 0.64, 0.72],
    fogTintAmount: 0.10,
    exposure: 1.0,
  },

  /**
   * 秋：严格基线（项目原有配色就是按秋季林地标定的）。
   *
   * 所有倍率取 1、雾色强度 0、曝光 1 —— 这一档必须**完全不改画面**：
   * 它是默认季节，也是所有历史截图基线的对照。
   * 树冠的秋黄来自每棵树的 `foliageTint`，不靠季节再染一次；
   * 一旦这里给了非 1 的色温，以后所有"和之前对比"的截图都不作数。
   */
  autumn: {
    key: 'autumn',
    label: '秋',
    note: '秋黄林相 + 落叶（基线）',
    foliageTint: [1.0, 1.0, 1.0],
    foliageKeep: { pine: 1.0, broadleaf: 1.0, birch: 1.0, bamboo: 1.0, willow: 1.0 },
    accent: { color: [0.205, 0.034, 0.016], start: 0.70, strength: 0.95 },
    groundCoverTint: [1.0, 1.0, 1.0],
    groundCoverSnow: 0,
    flowers: false,
    leafStyle: 'autumn',
    snowCover: 0,
    roadSnowScale: 0,
    sunTint: [1.0, 1.0, 1.0],
    fogTint: [0.56, 0.60, 0.56],
    fogTintAmount: 0,
    exposure: 1.0,
  },

  /**
   * 冬：落叶 + 下雪 + 地面积雪。
   *
   * 三件事必须同时到位，缺一件就不像冬天：
   * 1. **阔叶树树冠全部剔除**（只剩枝干；留一点点残叶会变成雪地里的红褐色斑块）；
   * 2. **空中下雪**（900 片、慢落、飘摆大）—— 不是"白点雨"；
   * 3. **地面与路面铺雪**（噪声斑块 + 路面踩化到 72%）。
   *
   * 曝光压到 0.94：雪的反照率接近 0.75 线性，是草地的 7 倍，
   * 不压的话整屏高光会糊成一片白（这是雪景渲染最常见的问题）。
   *
   * 雾色给冷蓝（0.68,0.74,0.82），强度 0.35 —— 冬雾在画面里
   * 是"远处发白"，不是"近处发灰"，强度再高会把教堂尖塔吞掉。
   */
  winter: {
    key: 'winter',
    label: '冬',
    note: '落叶 + 降雪 + 地面积雪',
    foliageTint: [0.72, 0.74, 0.72],
    foliageKeep: { pine: 0.90, broadleaf: 0, birch: 0, bamboo: 0.95, willow: 0.08 },
    accent: { color: null, start: 1.0, strength: 0 },
    groundCoverTint: [0.62, 0.56, 0.44],
    groundCoverSnow: 0.62,
    flowers: false,
    leafStyle: 'snow',
    snowCover: 1.0,
    roadSnowScale: 0.72,
    sunTint: [0.92, 0.97, 1.06],
    fogTint: [0.68, 0.74, 0.82],
    fogTintAmount: 0.35,
    exposure: 0.94,
  },
};

/** 设置界面按这个顺序排（自然顺序：春夏秋冬） */
export const SEASON_ORDER: readonly SeasonKey[] = ['spring', 'summer', 'autumn', 'winter'];

/** 默认季节：秋（项目原有画面基线） */
export const DEFAULT_SEASON: SeasonKey = 'autumn';

/** 环境合成结果的季节修正面（只取需要改的字段，避免耦合 Environment 全类型）。 */
export interface SeasonEnvTarget {
  sunColor: [number, number, number];
  hemiSky: [number, number, number];
  fogColor: [number, number, number];
  exposure: number;
  /**
   * 星点/夜晚强度 0~1（来自时间档）。
   *
   * 只用来**抑制雾色混入**：`season.fogTint` 那些值（冬 0.68~0.82）
   * 是白天标定的绝对灰度，夜里往上混会让冬夜大雾发光。
   */
  starAmount: number;
}

/**
 * 把季节的色温/雾/曝光乘到已合成的环境上。
 *
 * ## 为什么在 `composeEnvironment` 之后做，而不是塞进那个纯函数
 *
 * `composeEnvironment(time, weather)` 是"太阳 × 天气"的合成，
 * 它的入参是两套预设；把季节变成第三个参数会改掉所有调用点，
 * 而且季节**只做修正**（乘色温、混雾），不改变合成结构。
 *
 * 写成"合成后再修正"还有一个好处：`applyEnvironment` 是全项目
 * 唯一的环境写入口，季节挂在这里，任何路径（手动切档、自动轮换、
 * 验收快进）都会带上季节，不会有一条路漏掉。
 *
 * ## 幂等
 *
 * 每次都从 compose 的原始结果重新乘，不是累乘 —— 所以每帧调用安全。
 */
export function applySeasonToEnvironment(w: SeasonEnvTarget, season: SeasonPreset): void {
  const [sr, sg, sb] = season.sunTint;
  w.sunColor = [w.sunColor[0] * sr, w.sunColor[1] * sg, w.sunColor[2] * sb];
  /// 天光跟着太阳色温走（雪天的天空光偏蓝，草地反弹光偏灰）
  w.hemiSky = [w.hemiSky[0] * sr, w.hemiSky[1] * sg, w.hemiSky[2] * sb];

  /**
   * 夜里雾色混入量缩到 1/10。
   *
   * `season.fogTint` 是**白天**的绝对灰度（冬雾 0.68/0.74/0.82）——
   * 白昼的雾被天光照亮，那个值是眼睛看到的样子。夜里的夜空是
   * 线性 0.005 量级，混进 0.35 × 0.7 ≈ 0.25 的灰雾会把雪夜
   * 变成"整屏发光的大雾"，星点全部被吃掉。缩到 1/10 后，
   * 冬夜仍有一丝冷蓝的雾感（时间雾色本身就是冷蓝）。
   *
   * 太阳色温与曝光的乘法不用抑制 —— 它们是**乘性的**，
   * 在暗值上乘仍然是暗值，不会产生绝对亮度。
   */
  const k = Math.min(1, Math.max(0, season.fogTintAmount)) * (1 - 0.9 * w.starAmount);
  if (k > 0) {
    w.fogColor = [
      w.fogColor[0] + (season.fogTint[0] - w.fogColor[0]) * k,
      w.fogColor[1] + (season.fogTint[1] - w.fogColor[1]) * k,
      w.fogColor[2] + (season.fogTint[2] - w.fogColor[2]) * k,
    ];
  }

  w.exposure *= season.exposure;
}
