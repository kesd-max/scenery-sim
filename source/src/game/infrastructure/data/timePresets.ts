/**
 * 一天中的时间（太阳高度与天光）。
 *
 * ## 为什么必须和「天气」拆开
 *
 * 原来的 `WEATHER_PRESETS` 把两件**互相独立**的事塞在同一张表里：
 * - `day`（晴）、`overcast`（阴雨）、`downpour`（暴雨）、`drizzle`（细雨）、
 *   `stormBreak`（雨后神光）—— 这些是**天气**（云量、雨、雾）
 * - `dusk`（黄昏）—— 这是**时间**（太阳的高度与方位）
 *
 * 混在一起的直接后果是：**黄昏不可能下雨**。
 * 表里没有 "dusk+downpour" 这一档，于是想表达"暴雨中的黄昏"
 * 就必须再塞一档，6 档变 12 档、12 档变 24 档，组合爆炸。
 * 而且 `dusk` 那一档的雨密度是 0.9 —— 那是"碰巧给它配了小雨"，
 * 不是"黄昏必然下雨"，语义完全错位。
 *
 * 拆开之后两个维度正交：
 *   最终环境 = 时间表(sunDir/天光色) × 天气表(云/雨/雾) 的物理合成
 *
 * 于是"黄昏 + 暴雨"、"正午 + 雷雨"、"黎明 + 薄雾"全都是免费得到的。
 *
 * ## 太阳位置的定义方式
 *
 * **只给"太阳高度角 + 方位角"，方向向量由三角函数算出来。**
 *
 * 不能像旧表那样手写 `sunDir: [0.50, 0.30, 0.62]`：
 * - 那种写法里 y 是"随便凑出来的第三个分量"，不是真实的仰角
 * - 插值三个分量再归一化，得到的仰角**不是**线性的
 *   （两个 y=0.3 的方向中间值 y 会跑到 0.42 附近，视觉上太阳"跳了一下"）
 * - 更致命的是：手写向量无法保证"太阳沿天球平滑移动"，
 *   相邻两档的方位角可能差 40°，看起来太阳在瞬移
 *
 * 用 (elevation, azimuth) 参数化之后，插值就是角度的线性插值，
 * **太阳沿天球大圆匀速移动**，这才是用户要的"太阳的位置慢慢动"。
 */

/**
 * 一档时间的关键帧。
 *
 * 所有颜色都是**线性空间**（同 weatherPresets 的约定）。
 */
export interface TimeOfDayPreset {
  /** 中文名（HUD 用） */
  label: string;
  /**
   * 太阳高度角（度）。
   *
   * 0 = 地平线，90 = 天顶，负 = 地平线以下（夜晚）。
   * **dayHeight 必须 > 0**：太阳在地平线下时方向光的 y 分量朝下，
   * 会把整个场景从下方照亮（看起来像手电筒从地里往上打）。
   * 需要"夜晚"就往很低但仍是正的角度取（现最低 6°）。
   */
  elevation: number;
  /**
   * 太阳方位角（度，0 = +Z 方向，顺时针增加）。
   *
   * 项目铁律：**太阳必须在玩家背后偏上**。
   * 玩家出生在 (0,30) 朝 -Z 看，所以太阳应落在 +Z 侧（背后）。
   * 方位角 0 附近 = +Z = 玩家背后，正是需要的。
   */
  azimuth: number;
  /** 太阳颜色（线性） */
  sunColor: [number, number, number];
  /** 太阳光强度（黎明/黄昏天然更弱） */
  sunIntensity: number;
  /** 半球光天空色（线性）—— 天顶散射色 */
  skyAmbient: [number, number, number];
  /** 半球光地面色（线性）—— 地面反弹色 */
  groundAmbient: [number, number, number];
  /** 半球光强度 */
  ambientIntensity: number;
  /** 天空天顶色（线性） */
  zenith: [number, number, number];
  /** 天空中段色 */
  mid: [number, number, number];
  /** 天空地平线色 */
  horizon: [number, number, number];
  /** 雾的基准色（线性）。天气会在它上面叠"雨雾变灰" */
  fogColor: [number, number, number];
  /**
   * 雾的基准距离系数（1 = 标准）。
   *
   * 不用绝对米数：雾距离其实主要由**天气**决定（暴雨 40m、晴 120m），
   * 时间只做整体缩放（黎明/黄昏空气更浑，乘 0.8）。
   */
  fogScale: number;
  /** 曝光补偿（黄昏要提亮，否则暗得看不清敌人） */
  exposure: number;
  /**
   * 分离色调的暗部/高光色调 —— 跟时间走。
   *
   * 黄昏的高光必须是暖的（1.10/1.00/0.92），
   * 正午可以中性偏冷。这一项放在时间维度是对的：
   * 它是"阳光的光谱"决定的，与下不下雨无关。
   */
  gradeShadowTint: [number, number, number];
  gradeHighlightTint: [number, number, number];
  /**
   * 调色饱和度倍率。
   *
   * 全局档位 `GAME_GRADE.saturation = 1.14` 是按"秋日阴雨林地"标定的：
   * 青绿主导、低饱和。但一天里的色彩浓度本来就不一样 ——
   * 正午阳光被大气散射得最厉害、画面最"白"；日落时蓝光被吃掉，
   * 剩下的橙红非常纯。
   *
   * 这是"黄昏颜色要重"最安全的一个通道：它不改反照率、不改光照方向，
   * 只把画面上**已有**的色差拉开。压太阳色反而会让物体失去本来颜色。
   *
   * 取值 1.0~1.45：低于 1 画面发灰；高于 1.45 时草地与树冠的中间调
   * 会被推成纯色块（cel 三档反而糊成一片）。
   */
  gradeSaturation: number;
  /**
   * 星点可见度 0~1。
   *
   * 白天必须是 0（太阳一出星星就没了），夜晚给 1。
   * 它同时控制三件事（都在天空着色器里）：
   * - 星点贴图的叠加强度
   * - 地平线附近城市辉光的暖带
   * - 季节雾色的抑制（见 seasonPresets：夜里雾上不能有"发光"的色）
   *
   * ## 为什么星点跟"时间档"走，而不是一个独立开关
   *
   * 星点是**夜空本身**的一部分，不是一个效果项。玩家要的是
   * "切到夜晚 → 看到星空"，中间不该有第二步。与天气正交：
   * 夜晚 + 暴雨 = 星星被云全遮住（云量在天空着色器里后叠加，
   * 天然盖住星点），夜晚 + 晴 = 满天星，这是免费的。
   */
  starAmount: number;
}

/**
 * 一天的五个时间点。
 *
 * 为什么只有五个：太阳在天球上的轨迹是连续的，
 * 关键帧之间的插值才是主体。五个点已经能表达
 * "太阳从背后升起 → 升高 → 偏斜 → 落向地平线 → 入夜 → 黎明"的完整弧线。
 *
 * ## 方位角的走法（这是"太阳慢慢动"的关键）
 *
 * day(晴, 也是正午) → afternoon → dusk → night → dawn
 *
 * - 正午：elevation 58°（偏高，但不到天顶 —— 天顶光太硬，
 *   阴影短到看不出立体感，FPS 里不舒服）
 * - 下午：elevation 34°，方位角从 0 转到 -28°
 * - 黄昏：elevation 12°，方位角 -46°（太阳沉到侧后方，色调最暖）
 * - 夜晚：elevation 8°，方位角 +24°（"月亮"低悬，冷光 + 星点）
 * - 黎明：elevation 10°，方位角 +62°
 *
 * **相邻档的方位角差刻意小于 130°**：一来太阳本来就不会在几小时内
 * 横穿天空，二来方位角跨太大时，插值过程中阴影会扫过大片建筑，
 * 帧与帧之间的明暗跳动比"太阳在动"更显眼。
 *
 * ## 为什么加了"夜"，以及夜是怎么实现的
 *
 * 用户要的是**星点夜空**（随机点光源），那是夜的招牌画面。
 * 完整夜战（手电、枪口焰、夜视）仍然是以后的事 —— 这里做的是
 * "黄昏之后的一段夜景"：冷色低强度平行光（当作月亮）、
 * 深蓝天穹、星点、窗户与路灯自动亮起（见 SceneManager 的 evening 因子）。
 *
 * 太阳高度角仍然必须 > 0（见 elevation 字段的约定），
 * 夜晚档取 8° 的"月亮"而不是把太阳压到地平线下 ——
 * 方向光从下方照上来会把场景掀翻。
 */
export const TIME_PRESETS: Record<string, TimeOfDayPreset> = {
  /**
   * 正午。
   *
   * 这一档的数值**从旧的 day 档反算**，保证历史截图基线的亮度不变：
   * 旧 day 的 sunDir (0.36, 0.72, 0.49) 归一化后 elevation = 46°。
   * 但旧表 `.y = 0.72` 其实是个"看起来还行"的凑数，
   * 真正标定时看重的是整体亮度 —— 现在 elevation 取 58°。
   * 后来为"光影增强"把太阳强度从 4.0 提到 5.0（仍低于护栏 6）。
   * 天光强度保持原值：增亮的是直射光与高光溢出，整体画面不该因此变暗。
   */
  day: {
    label: '正午',
    elevation: 58,
    azimuth: 0,
    sunColor: [1.0, 0.8714, 0.6445],
    sunIntensity: 5.0,
    skyAmbient: [0.1559, 0.3663, 0.6584],
    groundAmbient: [0.147, 0.1274, 0.0908],
    ambientIntensity: 0.9,
    zenith: [0.0284, 0.147, 0.4342],
    mid: [0.1559, 0.3663, 0.6584],
    horizon: [0.5841, 0.7157, 0.8469],
    fogColor: [0.5841, 0.7157, 0.8469],
    fogScale: 1.0,
    exposure: 1.0,
    gradeShadowTint: [0.90, 0.99, 1.10],
    gradeHighlightTint: [1.06, 1.03, 0.98],
    gradeSaturation: 1.10,
    starAmount: 0,
  },

  /**
   * 下午。
   *
   * 太阳压低到 34°、方位角偏到 -28°（向玩家左侧后方移动）。
   * 颜色开始微微偏暖（1.08/0.93/0.78），但还不至于橙 ——
   * 这一档的作用是**给正午与黄昏之间提供中点**，
   * 否则从 58° 直接插到 12°，中间那段光影变化太剧烈。
   */
  afternoon: {
    label: '下午',
    elevation: 34,
    azimuth: -28,
    sunColor: [1.08, 0.93, 0.78],
    sunIntensity: 4.8,
    skyAmbient: [0.19, 0.31, 0.50],
    groundAmbient: [0.14, 0.125, 0.088],
    ambientIntensity: 0.95,
    zenith: [0.075, 0.18, 0.40],
    mid: [0.24, 0.36, 0.55],
    horizon: [0.66, 0.68, 0.72],
    fogColor: [0.58, 0.66, 0.76],
    fogScale: 0.95,
    exposure: 1.02,
    gradeShadowTint: [0.92, 0.99, 1.08],
    gradeHighlightTint: [1.08, 1.02, 0.96],
    gradeSaturation: 1.18,
    starAmount: 0,
  },

  /**
   * 黄昏。
   *
   * 从旧 `dusk` 档反算：旧 sunDir (0.50, 0.30, 0.62) 的 elevation ≈ 22°、
   * 方位角 ≈ 39°。这里 elevation 取 12°（更低、更贴地平线，暖色最强），
   * azimuth 取 -46°（沉到玩家侧后方）。
   *
   * 天顶仍然是**蓝**的（0.12/0.15/0.27）—— 真实黄昏的天顶就是蓝紫，
   * 暖色全挤在地平线一圈。验收"黄昏要暖"必须**采地平线带**，
   * 采天顶会误判成"暖调没生效"（这个坑已经踩过一次）。
   */
  dusk: {
    label: '黄昏',
    elevation: 12,
    azimuth: -46,
    sunColor: [1.42, 0.82, 0.50],
    sunIntensity: 4.0,
    skyAmbient: [0.22, 0.26, 0.38],
    groundAmbient: [0.11, 0.10, 0.09],
    ambientIntensity: 1.05,
    zenith: [0.10, 0.12, 0.29],
    mid: [0.48, 0.28, 0.34],
    horizon: [1.05, 0.50, 0.22],
    fogColor: [0.58, 0.40, 0.34],
    fogScale: 0.82,
    exposure: 1.02,
    gradeShadowTint: [0.88, 0.88, 1.16],
    gradeHighlightTint: [1.22, 0.98, 0.80],
    gradeSaturation: 1.40,
    starAmount: 0,
  },

  /**
   * 夜晚 —— 星点 + 月光。
   *
   * 方位角 +24°（玩家背后偏右）：月光从背后打来，正前方（-Z）
   * 无月亮直射 —— 星点是随机分布的，天极方向只用于天空贴图的
   * (θ, φ) 参数化，不再有旋涡构图。出生点朝前看就是一片随机星空。
   * 这也遵循项目铁律"光源在玩家背后"，所有建筑正面有冷色轮廓光
   * 而不是死黑剪影。
   *
   * ## 数值怎么来的
   *
   * 月光是"缩小 12 倍的太阳"：强度 0.35（白天 4.0 的 1/11），
   * 颜色冷蓝 (0.42/0.50/0.70)。强度这一步被截图打回过一次：
   * 第一版 0.55 时白墙被月亮照得像白天，夜空的黑全被墙面亮度抵消。
   * 月光只需要勾出轮廓，**窗户才是夜里的主角光源**。
   * 天光压到 2~6% —— 夜里能看清轮廓但不能天亮。雾色深蓝
   * (0.016/0.022/0.045)：远处山脊融进夜空，城市辉光的暖带
   * （天空着色器画）在地平线托底。
   *
   * 曝光 1.30 是**刻意提的**：线性值已经压得很低，不提亮的话
   * ACES 会把暗部全部挤到 0（整屏纯黑，星点是唯一亮点，
   * 地面完全看不见）。提亮后暗部落在 ~0.02~0.06 的可见区间，
   * 是"月夜"而不是"黑屏"。
   *
   * ## gradeSaturation 只有 1.06
   *
   * 夜里画面本来就靠冷蓝主导，饱和度给高（像黄昏 1.40）会把
   * 窗户暖光推到橙红过曝、星点的颜色差异反而被压掉 ——
   * 星点贴图本身已经画好了颜色，调色不该再染一遍。
   */
  night: {
    label: '夜晚',
    elevation: 8,
    azimuth: 24,
    sunColor: [0.42, 0.50, 0.70],
    sunIntensity: 0.35,
    skyAmbient: [0.020, 0.030, 0.062],
    groundAmbient: [0.008, 0.009, 0.016],
    ambientIntensity: 1.1,
    zenith: [0.0035, 0.0055, 0.016],
    mid: [0.008, 0.013, 0.032],
    horizon: [0.022, 0.030, 0.062],
    fogColor: [0.016, 0.022, 0.045],
    fogScale: 0.85,
    exposure: 1.30,
    gradeShadowTint: [0.82, 0.92, 1.22],
    gradeHighlightTint: [1.02, 1.0, 1.06],
    gradeSaturation: 1.06,
    starAmount: 1,
  },

  /**
   * 黎明 —— 与黄昏**对称但不是镜像**。
   *
   * 关键差异：黎明空气更湿更浑（fogScale 0.24，比黄昏 0.82
   * 浓三倍多）—— 清晨的低空水汽把远山和树线压进一层灰白雾里，
   * 这是"黎明"与"黄昏"最直观的时间差。天光更冷（skyAmbient 偏蓝），
   * 太阳色略淡（1.16/0.94/0.80 而非 1.26/0.92/0.68）。
   * 真实世界里晨光被水汽散射得更散，没有傍晚那么"金"。
   *
   * 方位角 +62°（与黄昏 -46° 不同侧）—— 太阳从另一侧升起。
   * 这不是为了物理正确（我们的场地不追踪真太阳），
   * 而是为了让"早"和"晚"在视觉上可区分：光从不同方向来，
   * 建筑的投影方向不同，玩家一眼能看出时间变了。
   */
  dawn: {
    label: '黎明',
    elevation: 10,
    azimuth: 62,
    sunColor: [1.16, 0.94, 0.8],
    sunIntensity: 3.6,
    skyAmbient: [0.2, 0.28, 0.44],
    groundAmbient: [0.1, 0.105, 0.1],
    ambientIntensity: 1.0,
    zenith: [0.13, 0.19, 0.33],
    mid: [0.38, 0.42, 0.52],
    horizon: [0.88, 0.62, 0.46],
    fogColor: [0.64, 0.66, 0.70],
    fogScale: 0.24,
    exposure: 1.06,
    gradeShadowTint: [0.92, 0.98, 1.12],
    gradeHighlightTint: [1.06, 1.02, 0.96],
    gradeSaturation: 1.26,
    starAmount: 0,
  },
};

/** 默认时间。 */
export const DEFAULT_TIME = 'day';

/**
 * 时间轮换顺序（一天的自然推进）。
 *
 * day → afternoon → dusk → night → dawn → day
 *
 * 夜晚插在黄昏与黎明之间 —— 这是唯一"物理正确"的排法，
 * 也保证了夜景的进出都是平滑的：黄昏的暖调在 100 秒里褪成
 * 深蓝（星点淡入），黎明再从深蓝里亮起来。
 *
 * 相邻两跳的方位角差都 < 130°（-46° → +24° 是 +70°，
 * +24° → +62° 是 +38°），插值不会出现"太阳扫过视野"的跳变
 * （e2e-time 对此有断言）。
 *
 * ## 为什么五档要排这么密
 *
 * 关键帧之间全靠插值，所以档位间隔不能太大：如果只有
 * `day → dusk` 两档，中间那个"太阳缓慢下沉"的连续感就全靠
 * 一条长插值撑着，一旦过渡时间短就显得像跳变。
 * 五档让每一段的角距都在 25~35° 内。
 */
export const TIME_ORDER: readonly string[] = ['day', 'afternoon', 'dusk', 'night', 'dawn'];

/**
 * 时间轮换表：每档停多久（秒）。
 *
 * ## 为什么比天气慢这么多
 *
 * 天气档平均停 45~60 秒，一圈约 4 分钟 —— 那是在讲"一场雨从下起到停"。
 * 时间若也 4 分钟一圈，"太阳从正午走到黄昏"要几秒钟，观感是快放。
 *
 * 这里一圈 560 秒（约 9.3 分钟）：一局十分钟的战斗刚好能经历
 * "正午 → 下午 → 黄昏"两个多档位，太阳是真的在缓慢下沉。
 *
 * ## 为什么 dwell 递减（150 → 90）
 *
 * 正午停最久（150s），因为它是最"普通"的一档，玩家多半在看它；
 * 夜晚与黎明只停 90~100s，因为这两档是**视觉事件**，
 * 停太久会让画面长时间处于暗调/冷调，反而单调。
 *
 * ## 结构上为什么用裸对象而不是 import StageDef
 *
 * `StageDef` 定义在 `runtime/weather/weatherCycler.ts`。
 * `infrastructure/data` 层 import `runtime` 层是分层倒置 ——
 * 数据层会反过来依赖运行时状态机。这里用结构化类型（鸭子类型）
 * 避开依赖：`{ key, dwell }` 天然可赋给 `readonly StageDef[]`。
 */
export const TIME_CYCLE: readonly { key: string; dwell: number }[] = [
  { key: 'day', dwell: 150 },
  { key: 'afternoon', dwell: 120 },
  { key: 'dusk', dwell: 100 },
  { key: 'night', dwell: 90 },
  { key: 'dawn', dwell: 100 },
];

/** 时间一圈总时长（秒）。 */
export const TIME_CYCLE_TOTAL = TIME_CYCLE.reduce((s, x) => s + x.dwell, 0);

/** 把 (elevation, azimuth) 转成归一化方向向量。 */
export function sunDirection(elevationDeg: number, azimuthDeg: number): [number, number, number] {
  const el = (elevationDeg * Math.PI) / 180;
  const az = (azimuthDeg * Math.PI) / 180;
  /// 方位角 0 = +Z（玩家背后），顺时针（+X 方向）增加
  const horiz = Math.cos(el);
  return [Math.sin(az) * horiz, Math.sin(el), Math.cos(az) * horiz];
}

/**
 * 在两组时间预设之间插值。
 *
 * **太阳用角度插值**，这是与旧实现最本质的区别：
 * 旧实现把 sunDir 的三个分量线性插值再归一化，
 * 结果是"弦上的点"而不是"弧上的点" ——
 * 两个方向夹角 40° 时，中点的实际仰角会偏离线性中点约 3°，
 * 并且**方位角的变化速度不均匀**（中段最快、两端最慢），
 * 视觉上像太阳"抽搐了一下"。
 *
 * 现在对 elevation/azimuth 各自线性插值，太阳严格沿大圆匀速移动。
 * 方位角的插值需要处理"跨 180°"的情况（dusk -46° → night +24°
 * 是正常的 +70°，但 +170° → -170° 应走 +20° 而不是 -340°）。
 */
export function lerpTime(
  a: TimeOfDayPreset,
  b: TimeOfDayPreset,
  t: number,
  out?: TimeOfDayPreset,
): TimeOfDayPreset {
  const k = Math.min(1, Math.max(0, t));
  const mix = (x: number, y: number) => x + (y - x) * k;
  const mix3 = (
    x: [number, number, number],
    y: [number, number, number],
  ): [number, number, number] => [mix(x[0], y[0]), mix(x[1], y[1]), mix(x[2], y[2])];

  /// 方位角走最短弧：差值规整到 -180~180
  let dAz = b.azimuth - a.azimuth;
  while (dAz > 180) dAz -= 360;
  while (dAz < -180) dAz += 360;

  const dst = out ?? ({} as TimeOfDayPreset);
  dst.label = k < 0.5 ? a.label : b.label;
  dst.elevation = mix(a.elevation, b.elevation);
  dst.azimuth = a.azimuth + dAz * k;
  dst.sunColor = mix3(a.sunColor, b.sunColor);
  dst.sunIntensity = mix(a.sunIntensity, b.sunIntensity);
  dst.skyAmbient = mix3(a.skyAmbient, b.skyAmbient);
  dst.groundAmbient = mix3(a.groundAmbient, b.groundAmbient);
  dst.ambientIntensity = mix(a.ambientIntensity, b.ambientIntensity);
  dst.zenith = mix3(a.zenith, b.zenith);
  dst.mid = mix3(a.mid, b.mid);
  dst.horizon = mix3(a.horizon, b.horizon);
  dst.fogColor = mix3(a.fogColor, b.fogColor);
  dst.fogScale = mix(a.fogScale, b.fogScale);
  dst.exposure = mix(a.exposure, b.exposure);
  dst.gradeShadowTint = mix3(a.gradeShadowTint, b.gradeShadowTint);
  dst.gradeHighlightTint = mix3(a.gradeHighlightTint, b.gradeHighlightTint);
  dst.gradeSaturation = mix(a.gradeSaturation, b.gradeSaturation);
  /// 星点随过渡线性淡入/淡出（黄昏 → 夜晚的 30 秒里星点逐渐显形）
  dst.starAmount = mix(a.starAmount, b.starAmount);
  return dst;
}

/** 复制一档时间（避免持有预设表的引用）。 */
export function cloneTime(p: TimeOfDayPreset): TimeOfDayPreset {
  return {
    ...p,
    sunColor: [...p.sunColor] as [number, number, number],
    skyAmbient: [...p.skyAmbient] as [number, number, number],
    groundAmbient: [...p.groundAmbient] as [number, number, number],
    zenith: [...p.zenith] as [number, number, number],
    mid: [...p.mid] as [number, number, number],
    horizon: [...p.horizon] as [number, number, number],
    fogColor: [...p.fogColor] as [number, number, number],
    gradeShadowTint: [...p.gradeShadowTint] as [number, number, number],
    gradeHighlightTint: [...p.gradeHighlightTint] as [number, number, number],
  };
}
