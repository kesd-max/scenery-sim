/**
 * 天气预设（只描述"天在下什么"）。
 *
 * ## 这里**不再有**太阳位置和天光色
 *
 * 那些属于「时间」，见 `timePresets.ts`。
 *
 * 旧设计把两件事混在一张表里，最直接的后果是**黄昏不可能下雨** ——
 * 表里没有 "dusk+downpour" 这一档，想表达就必须再塞一档，
 * 组合数从 5+1 变成 5×N。而且旧 `dusk` 档的 `rainDensity: 0.9`
 * 是"碰巧给它配了小雨"，不是"黄昏必然下雨"，语义完全错位。
 *
 * 现在天气表只保留三组**纯气象**量：
 * 1. **云**（cloudCoverage / 云亮暗色 / 太阳遮挡系数）
 * 2. **降水**（rainDensity / rainOpacity）
 * 3. **雾**（fogDensity —— 相对时间基准的距离缩放）
 *
 * 再加一个"太阳遮挡"系数，它是天气对光照的**唯一**影响途径：
 * 暴雨时太阳被云挡住，实际到达地面的光只有晴天的 55%。
 * 这样"光照 = 时间给的太阳色 × 天气给的透射率"，
 * 物理上说得通，也避免了在天气表里再抄一份太阳色。
 */

/**
 * 一套天气参数（纯气象）。
 *
 * 所有颜色是**线性空间**。
 */
export interface WeatherPreset {
  /** 中文名（HUD 用） */
  label: string;
  /**
   * 云量 0~1。
   *
   * 影响三件事：天空的云层覆盖、太阳遮挡系数的基准、
   * 以及"雨后神光"能不能开出缝（0.5 左右才有光柱）。
   */
  cloudCoverage: number;
  /** 云的受光色（线性）—— 这一项**确实**属于天气：见不到太阳时云是灰的 */
  cloudBright: [number, number, number];
  /** 云的背光色 */
  cloudDark: [number, number, number];
  /**
   * 太阳透射率 0~1：云层让多少阳光到达地面。
   *
   * 这是天气影响光照的**唯一**通道。
   * 时间维度给出"太阳本来多亮"，乘上它得到"实际多亮"。
   *
   * 为什么单独一个参数而不从 cloudCoverage 推导：
   * 二者不是线性关系 —— 0.74 云量的阴天还能透 60% 的光（云薄），
   * 0.92 云量的暴雨只透 35%（云厚且水滴密集）。
   * 强行写成 `1 - coverage` 会让阴天暗得不像话。
   */
  sunTransmission: number;
  /** 天光增强：厚云会把阳光散射成无方向的天空光，所以阴天 ambient 反而略高 */
  ambientBoost: number;
  /** 雨密度 0~2：控制实例数截断 */
  rainDensity: number;
  /** 雨不透明度 0~2 */
  rainOpacity: number;
  /**
   * 地面湿润度 0~1（积水与反光的**唯一**驱动量）。
   *
   * 为什么不从 `rainDensity` 推导：两者不同步。
   * 「细雨」雨很密但地面只是潮（0.42），「暴雨」则满地积水（1.0）；
   * 而「雨后神光」（rainDensity 只有 0.35）地面**仍然湿得发亮** ——
   * 这正是雨后最好看的一刻。用 rainDensity 推会得到"雨小了地立刻干"，
   * 一眼假。
   *
   * 冬天由季节层再乘 `(1 - snowCover)` 归零：雪盖住了地面，没有水面。
   */
  wetness: number;
  /**
   * 雾距离倍率（乘在时间维度的基准距离上）。
   *
   * <1 = 雾更近（能见度差）。暴雨 0.30 会把 120m 压到 36m；
   * 薄雾 0.26（near ~31m / far ~180m）是"远景入雾、近景清晰"的克制档。
   */
  fogDensity: number;
  /** 雾色偏移：与时间的雾色混到这个色（雨雾是灰的，不是蓝的） */
  fogTint: [number, number, number];
  /** 雾色偏移强度 0~1 */
  fogTintAmount: number;
  /** 体积光（丁达尔）强度 0~1.5 —— 只在天晴且云有缝时才有 */
  tyndallStrength: number;
  /** 体积光颜色微调（乘在时间给的光色上） */
  tyndallTint: [number, number, number];
}

/**
 * 六档天气。
 *
 * 顺序 = 一场天气叙事的推进方向（见 WeatherCycler 的轮换表）：
 *   overcast 阴 → downpour 暴雨 → fog 薄雾 → stormBreak 雨后神光 → drizzle 细雨 → clear 晴
 *
 * 注意 `clear` 取代了原来的 `day`：名字改成"晴"的**天气**含义，
 * 而不再是"白天"那个**时间**含义。原来的 `day` 是双关的，
 * 拆分后 "clear + dusk" = 晴朗的黄昏，语义终于不打架了。
 */
export const WEATHER_PRESETS: Record<string, WeatherPreset> = {
  /**
   * 晴。
   *
   * 云量 0.60（用户："多加点云"——旧值 0.46 的天空几乎全蓝），
   * 透射率 1.0 —— 太阳仍是直射。云多了但都是薄积云，
   * 天空从"纯蓝渐变"变成"有絮状云层的晴空"，才是参考图的观感。
   * 雾给 1.0（即时间基准距离），是最通透的一档。
   */
  clear: {
    label: '晴',
    cloudCoverage: 0.60,
    cloudBright: [0.9647, 0.9301, 0.8632],
    cloudDark: [0.2122, 0.2705, 0.3663],
    sunTransmission: 1.0,
    ambientBoost: 1.0,
    rainDensity: 0,
    rainOpacity: 0,
    wetness: 0.0,
    fogDensity: 1.0,
    fogTint: [0.5841, 0.7157, 0.8469],
    fogTintAmount: 0.0,
    tyndallStrength: 0.25,
    tyndallTint: [0.94, 0.95, 0.88],
  },

  /**
   * 阴雨（默认档）。
   *
   * 参考截图对应的天气：灰蓝天空、低对比、地面湿润。
   *
   * 透射率 0.60：阴天太阳被云挡掉四成，但仍是方向光的唯一来源 ——
   * 压太狠（0.35 那种）地面就没明暗结构了，整场变成平光。
   * 这是实测过的：第一版照搬参考项目给 0.35，
   * spawn 机位 p50 从 100 掉到 89、doors 掉到 67。
   *
   * 环境光反而提到 1.12：厚云把阳光散射成无方向的天空光，
   * 这是阴天"没有影子但整体不暗"的真实原因。
   */
  overcast: {
    label: '阴雨',
    cloudCoverage: 0.82,
    cloudBright: [0.82, 0.86, 0.91],
    cloudDark: [0.15, 0.21, 0.29],
    sunTransmission: 0.6,
    ambientBoost: 1.12,
    rainDensity: 1.0,
    rainOpacity: 1.0,
    wetness: 0.55,
    fogDensity: 0.78,
    fogTint: [0.50, 0.58, 0.66],
    fogTintAmount: 0.55,
    tyndallStrength: 0.30,
    tyndallTint: [0.80, 0.89, 0.96],
  },

  /**
   * 暴雨。
   *
   * 透射率 0.35、云量 0.92、雨密度 2.0。
   * 雾密度 0.30 —— 120m 基准压到 36m，100m 外的建筑开始消失（刻意）。
   *
   * 环境光给 1.20：雨幕本身是灰的，不补天光整场会糊成一团黑。
   * 这一档的雾色偏移量给到 0.85，因为暴雨的雾**必须**是灰的，
   * 不能是晴天的蓝 —— 否则"下雨了天还很蓝"。
   */
  downpour: {
    label: '暴雨',
    cloudCoverage: 0.92,
    cloudBright: [0.62, 0.67, 0.72],
    cloudDark: [0.13, 0.16, 0.21],
    sunTransmission: 0.35,
    ambientBoost: 1.2,
    rainDensity: 2.0,
    rainOpacity: 1.45,
    wetness: 1.0,
    fogDensity: 0.30,
    fogTint: [0.40, 0.45, 0.50],
    fogTintAmount: 0.85,
    tyndallStrength: 0.10,
    tyndallTint: [0.64, 0.72, 0.80],
  },

  /**
   * 薄雾。
   *
   * 用户："全局的浓雾不要太浓了" —— 这是一个**克制的雾天**，
   * 不是之前那版伸手不见五指的白墙：
   * 雾密度 0.26，120m 基准压到 ~31m、700m 压到 ~180m ——
   * 100m 内的房子、树、路都还看得清，只有远景（山脊、林缘）
   * 会化进灰白色的空气里，是"起雾了"而不是"屏幕蒙了一层布"。
   *
   * 透射率 0.50：雾里的日光被水滴散掉一半，但天光要补
   * （ambientBoost 1.18）—— 雾天是"暗而不黑"，四周是漫射的灰白。
   * 不下雨（rainDensity 0），地面只是潮（wetness 0.25）。
   * 夜晚配薄雾时可用这一档：夜色里有一层薄雾，但路灯、
   * 房屋与远处的轮廓都保留可见性。
   */
  fog: {
    label: '薄雾',
    cloudCoverage: 0.82,
    cloudBright: [0.88, 0.90, 0.92],
    cloudDark: [0.26, 0.29, 0.33],
    sunTransmission: 0.5,
    ambientBoost: 1.18,
    rainDensity: 0,
    rainOpacity: 0,
    wetness: 0.25,
    fogDensity: 0.26,
    fogTint: [0.68, 0.71, 0.74],
    fogTintAmount: 0.7,
    tyndallStrength: 0.12,
    tyndallTint: [0.90, 0.92, 0.94],
  },

  /**
   * 雨后神光。
   *
   * 云量 0.62 —— 比旧值 0.50 有更多云（用户要"多加点云"），
   * 但天空 shader 的阈值是 mix(0.62, 0.34, coverage)，
   * 0.62 云量对应约 0.45 的密度阈值，fbm 噪声仍有足够低于阈值的
   * "云缝"，体积光照样能从缝里打下来。
   * 透射率 0.85（云正在散，阳光已经能直射）。
   * 体积光强度 0.85，是全套最高。
   */
  stormBreak: {
    label: '雨后神光',
    cloudCoverage: 0.62,
    cloudBright: [0.95, 0.93, 0.88],
    cloudDark: [0.16, 0.22, 0.30],
    sunTransmission: 0.85,
    ambientBoost: 1.02,
    rainDensity: 0.35,
    rainOpacity: 0.40,
    wetness: 0.62,
    fogDensity: 0.66,
    fogTint: [0.50, 0.55, 0.60],
    fogTintAmount: 0.45,
    tyndallStrength: 0.85,
    tyndallTint: [0.98, 0.92, 0.80],
  },

  /**
   * 细雨。
   *
   * 雨刚停/刚下的过渡态。透射率 0.92，雾密度 0.85。
   * 这一档的雾色偏移最小（0.25）—— 细雨时空气还是通透的，
   * 只是微微发灰，不该像暴雨那样整片洗白。
   */
  drizzle: {
    label: '细雨',
    cloudCoverage: 0.70,
    cloudBright: [0.92, 0.94, 0.96],
    cloudDark: [0.20, 0.26, 0.34],
    sunTransmission: 0.92,
    ambientBoost: 1.04,
    rainDensity: 0.5,
    rainOpacity: 0.55,
    wetness: 0.42,
    fogDensity: 0.85,
    fogTint: [0.52, 0.60, 0.66],
    fogTintAmount: 0.25,
    tyndallStrength: 0.45,
    tyndallTint: [0.94, 0.95, 0.88],
  },
};

/**
 * 默认天气：阴雨。
 *
 * 不用 `clear` —— 它的 rainDensity 是 0，一进游戏就看不到雨，
 * 等于默认关掉了"天气"这个功能。阴雨档既能展示雨，
 * 亮度与基线也只差 5（p50 108 vs 113）。
 */
export const DEFAULT_WEATHER = 'overcast';

/**
 * 在两组天气预设之间插值。
 *
 * 全部是标量或颜色，没有方向向量 —— 方向归时间管了，
 * 这也是拆分带来的一个好处：天气插值不再需要 normalize，
 * 不会出现"插值中间态不是单位向量"的隐患。
 */
export function lerpWeather(
  a: WeatherPreset,
  b: WeatherPreset,
  t: number,
  out?: WeatherPreset,
): WeatherPreset {
  const k = Math.min(1, Math.max(0, t));
  const mix = (x: number, y: number) => x + (y - x) * k;
  const mix3 = (
    x: [number, number, number],
    y: [number, number, number],
  ): [number, number, number] => [mix(x[0], y[0]), mix(x[1], y[1]), mix(x[2], y[2])];

  const dst = out ?? ({} as WeatherPreset);
  dst.label = k < 0.5 ? a.label : b.label;
  dst.cloudCoverage = mix(a.cloudCoverage, b.cloudCoverage);
  dst.cloudBright = mix3(a.cloudBright, b.cloudBright);
  dst.cloudDark = mix3(a.cloudDark, b.cloudDark);
  dst.sunTransmission = mix(a.sunTransmission, b.sunTransmission);
  dst.ambientBoost = mix(a.ambientBoost, b.ambientBoost);
  dst.rainDensity = mix(a.rainDensity, b.rainDensity);
  dst.rainOpacity = mix(a.rainOpacity, b.rainOpacity);
  dst.wetness = mix(a.wetness, b.wetness);
  dst.fogDensity = mix(a.fogDensity, b.fogDensity);
  dst.fogTint = mix3(a.fogTint, b.fogTint);
  dst.fogTintAmount = mix(a.fogTintAmount, b.fogTintAmount);
  dst.tyndallStrength = mix(a.tyndallStrength, b.tyndallStrength);
  dst.tyndallTint = mix3(a.tyndallTint, b.tyndallTint);
  return dst;
}

/** 复制一档天气。 */
export function clonePreset(p: WeatherPreset): WeatherPreset {
  return {
    ...p,
    cloudBright: [...p.cloudBright] as [number, number, number],
    cloudDark: [...p.cloudDark] as [number, number, number],
    fogTint: [...p.fogTint] as [number, number, number],
    tyndallTint: [...p.tyndallTint] as [number, number, number],
  };
}