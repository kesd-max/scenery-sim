/**
 * 环境合成：把「时间」与「天气」两个正交维度合成为一套渲染参数。
 *
 * ## 为什么必须有这一层
 *
 * 拆分之后有两份独立的插值状态：
 * - `TimeOfDayPreset`（太阳高度/方位、天光色、曝光、色调）
 * - `WeatherPreset`（云、雨、雾、太阳透射率）
 *
 * `SceneManager.applyWeather` 只认一种结构（`Environment`）。
 * 如果让 SceneManager 自己去读两个表，它就要知道
 * "太阳色该乘透射率""雾距离该乘密度"这些合成规则 ——
 * 那是**领域知识**，塞进渲染类里会让它越来越难改。
 *
 * 所以合成规则集中在这里，且做成**纯函数**：
 * 可以在 Node 里对任意 (时间, 天气) 组合做确定性验证，
 * 不需要开浏览器。
 *
 * ## 合成规则（每条都有物理理由）
 *
 * 1. **太阳色 = 时间色 × 透射率**，强度同乘。
 *    阴天的太阳不是"变蓝"而是"变暗并被散射"，所以只压强度不改色相。
 * 2. **环境光 = 时间天空色 × (1 + (boost-1) × 云量的影响)**。
 *    厚云把直射光转成无方向的天空光 → 阴天 ambient 反而更高。
 *    这是"阴天没有影子但整体不暗"的真实原因。
 * 3. **雾距离 = 时间基准 × 天气密度**。暴雨 0.30 会把 120m 压到 36m。
 * 4. **雾色 = 时间雾色 × (1-a) + 天气雾色 × a**。
 *    下雨时雾必须变灰，否则"下着雨但天还很蓝"。
 * 5. **云的亮暗色直接用天气给的** —— 云是天气的一部分，与时间无关。
 *    但云的**受光程度**要跟太阳强度走，否则黄昏的云不受暖光。
 * 6. **曝光 = 时间曝光 × 天气曝光修正**（暴雨要补光，否则雨幕压死画面）。
 * 7. **体积光 = 天气强度 × 时间太阳色**。光柱的颜色是被阳光染出来的。
 */

import type { TimeOfDayPreset } from './timePresets';
import { sunDirection } from './timePresets';
import type { WeatherPreset } from './weatherPresets';

/**
 * 最终交给渲染层的环境参数。
 *
 * 这是 `SceneManager.applyWeather()` 唯一接受的结构。
 * 字段名刻意与旧 `WeatherPreset` 保持一致的部分（sunDir/sunColor/…）
 * 是为了让 applyWeather 的改动降到最小。
 */
export interface Environment {
  /** 调试标签，如 "黄昏 · 暴雨" */
  label: string;
  /// ---- 太阳 ----
  sunDir: [number, number, number];
  sunColor: [number, number, number];
  sunIntensity: number;
  /// ---- 环境光（半球光） ----
  hemiSky: [number, number, number];
  hemiGround: [number, number, number];
  hemiIntensity: number;
  /// ---- 雾 ----
  fogColor: [number, number, number];
  fogNear: number;
  fogFar: number;
  /// ---- 天空 ----
  skyZenith: [number, number, number];
  skyMid: [number, number, number];
  skyHorizon: [number, number, number];
  /// ---- 云 ----
  cloudBright: [number, number, number];
  cloudDark: [number, number, number];
  cloudCoverage: number;
  /**
   * 晚霞层云强度 0~1（贴地平线的横向云街）。
   *
   * 主积云层是"投影法"的团状云，做不出参考图里那种
   * **平行于地平线、一层摞一层的橙红云条**。这一项单独驱动
   * 天空 shader 里的横向层云：太阳越低越强，是黄昏/黎明的专属语汇。
   */
  cloudStreak: number;
  /// ---- 曝光 ----
  exposure: number;
  /**
   * 泛光强度（Post 层高光溢出，电影感的主要来源之一）。
   *
   * 只对**线性 HDR 中超过阈值**的部分生效（太阳圆盘/光晕、黄昏亮窗、
   * 门头灯），普通受光墙面不会溢光 —— 否则整幅画面会糊成一片雾。
   * 太阳低角时给得更高：日落的光晕感本来就是"亮部在膨胀"。
   */
  bloomStrength: number;
  /// ---- 雨 ----
  rainDensity: number;
  rainOpacity: number;
  /**
   * 地面湿润度 0~1（积水 + 反光）。
   *
   * 与雨量**不是**同一个量：雨后神光档雨几乎停了，但地面仍然湿得发亮。
   * 季节层（冬天）会在 `SceneManager` 里把它乘成 0 —— 雪盖住地面时没有水。
   */
  wetness: number;
  /// ---- 体积光 ----
  tyndallColor: [number, number, number];
  tyndallStrength: number;
  /// ---- 分离色调 ----
  gradeShadowTint: [number, number, number];
  gradeHighlightTint: [number, number, number];
  /** 调色饱和度倍率（黄昏/黎明给得比白天高，见 timePresets） */
  gradeSaturation: number;
  /**
   * 星点可见度 0~1（只由时间给，见 timePresets 的 starAmount）。
   *
   * 透传给天空着色器（星点 + 城市辉光）与季节层（夜里抑制雾的提亮）。
   * 合成里**不乘雨量**：夜晚的雨本来就会用云量与雨幕把星点盖掉，
   * 那是着色器里的自然结果，再乘一次会让"雨刚起"时星星提前消失。
   */
  starAmount: number;
}

/** 雾距离基准（米）—— 时间维度的 fogScale 乘在它上面。 */
const FOG_BASE_NEAR = 120;
const FOG_BASE_FAR = 700;

/**
 * 把线性空间的 RGB 三元组写进一个 Three.Color。
 *
 * ## 为什么必须显式声明色彩空间
 *
 * `Color.setRGB(r, g, b)` 默认按 **SRGBColorSpace** 解释入参，
 * 内部会做一次 sRGB → Linear 的解码。而本项目所有预设表
 * （timePresets / weatherPresets / 这里合成出的值）存的都是
 * **已经是线性空间**的值。
 *
 * 如果不声明，同一个 0.5 会先被 `pow(0.5, 2.2) ≈ 0.22` 再上线，
 * 所有颜色都暗一档且整体偏冷。改用 `renderer.outputColorSpace`
 * 之前的历史 bug 就是这个 —— 症状是"怎么调预设都偏灰"。
 *
 * 声明成 LinearSRGBColorSpace 后 `setRGB` 是纯赋值，不做解码。
 * 这与项目铁律一致：**线性值进、线性值用**，编解码只发生在
 * 后处理 pass 的末尾（见 grade 的 sRGB OETF）。
 */
export function toLinearColor(
  rgb: readonly [number, number, number],
  out: { setRGB: (r: number, g: number, b: number, space?: string) => unknown },
): void {
  out.setRGB(rgb[0], rgb[1], rgb[2], 'srgb-linear');
}

/**
 * 太阳最低高度角（度）以内的"地平线暖化"。
 *
 * 太阳贴地平线时，光线穿过更厚的大气，蓝色被散射掉，
 * 剩下红橙。这不靠调色盘模拟（那会与太阳色打架），
 * 而是作为额外的一层大气衰减乘上去。
 *
 * 取 20° 为界：超过 20° 就不再有明显大气红移。
 */
const HORIZON_WARM_ANGLE = 20;

/**
 * 合成一套环境参数。
 *
 * @param time 当前时间（已插值）
 * @param weather 当前天气（已插值）
 * @param out 复用对象（每帧调用，避免分配）
 */
export function composeEnvironment(
  time: TimeOfDayPreset,
  weather: WeatherPreset,
  out?: Environment,
): Environment {
  const dst = out ?? ({} as Environment);

  /// 1. 太阳方向：由角度算，保证沿天球移动
  dst.sunDir = sunDirection(time.elevation, time.azimuth);

  /**
   * 2. 太阳色与强度：乘透射率。
   *
   * 大气红移在这里做：低角度时把蓝通道额外压掉，
   * 系数取 `1 - 0.35 * (1 - el/20)`，即贴地平线时蓝只剩 65%。
   *
   * 为什么不在 time 表里直接给更暖的色：
   * 那样"正午的暖"和"黄昏的暖"会混在一起无法区分，
   * 而这两者的暖**成因不同**（前者是太阳色温，后者是大气散射）。
   * 分开表达以后，改太阳色温不会误伤地平线红移。
   */
  const el = Math.max(0, time.elevation);
  const horizonK = el >= HORIZON_WARM_ANGLE ? 0 : 1 - el / HORIZON_WARM_ANGLE;
  /**
   * "太阳有多低" 0~1：26° 以下开始起势，贴地平线时到 1。
   *
   * 与 horizonK 分开：horizonK 只管大气红移（20° 为界），
   * 而晚霞层云/泛光在 26° 内就逐渐增强 —— 下午偏晚的天空
   * 已经有层云了，不必等到太阳压到 20° 以下。
   */
  const lowSun = Math.max(0, 1 - el / 26);
  const blueLoss = 1 - 0.35 * horizonK;
  const tr = weather.sunTransmission;
  dst.sunColor = [
    time.sunColor[0] * tr,
    time.sunColor[1] * tr,
    time.sunColor[2] * tr * blueLoss,
  ];
  dst.sunIntensity = time.sunIntensity * tr;

  /// 3. 环境光：天光 × boost，同时受地平线暖化影响（黄昏的地面光偏暖）
  const amb = time.ambientIntensity * weather.ambientBoost;
  dst.hemiSky = [
    time.skyAmbient[0] * amb,
    time.skyAmbient[1] * amb,
    time.skyAmbient[2] * amb * (1 - 0.18 * horizonK),
  ];
  dst.hemiGround = [
    time.groundAmbient[0] * amb,
    time.groundAmbient[1] * amb,
    time.groundAmbient[2] * amb,
  ];
  /**
   * `hemiIntensity` 固定 1.0，因为强度已经乘进颜色里了。
   *
   * 为什么不分开：Three 的 HemisphereLight 会把 intensity 乘到颜色上，
   * 两条路都能调，但同时用会让"改一个地方算两遍"，
   * 调参时永远搞不清是哪个在起作用。这里只保留颜色这一条路。
   */
  dst.hemiIntensity = 1.0;

  /// 4. 雾距离 = 时间基准 × 天气密度
  dst.fogNear = FOG_BASE_NEAR * time.fogScale * weather.fogDensity;
  dst.fogFar = FOG_BASE_FAR * time.fogScale * weather.fogDensity;

  /// 5. 雾色：时间色向天气色偏移
  /**
   * 夜里天气雾色的偏移量要缩水（× 0.2）。
   *
   * 天气表里的"雨雾灰"（0.40~0.50）是**白天的绝对灰度** ——
   * 白昼的雨雾是被阳光散射亮的。夜里同样的绝对灰度比夜空
   * （线性 0.005 量级）亮几十倍，下雨的夜会变成"发光的大雾"；
   * 而且它会让"晴比暴雨亮"的合成不变量在夜晚被判反。
   * 真夜雾是暗的，只剩远处城市辉光托底（天空着色器负责）。
   */
  const fa = weather.fogTintAmount * (1 - 0.8 * time.starAmount);
  dst.fogColor = [
    time.fogColor[0] * (1 - fa) + weather.fogTint[0] * fa,
    time.fogColor[1] * (1 - fa) + weather.fogTint[1] * fa,
    time.fogColor[2] * (1 - fa) + weather.fogTint[2] * fa,
  ];

  /// 6. 天空三档色直接用时间的（天空色由太阳高度决定，雨只会让它变灰）
  /**
   * 雨的"变灰"通过混向雾色实现，而不是另给一套天空色。
   *
   * 混向雾色在物理上是对的：雨天能见度低，
   * 你看到的"天空"其实是近处的雾。
   * 而且这样只有一条通路，不会出现"天空按 A 变灰、雾按 B 变灰"的不一致。
   */
  const grayK = weather.fogTintAmount * 0.55;
  const mixFog = (
    c: [number, number, number],
  ): [number, number, number] => [
    c[0] * (1 - grayK) + dst.fogColor[0] * grayK,
    c[1] * (1 - grayK) + dst.fogColor[1] * grayK,
    c[2] * (1 - grayK) + dst.fogColor[2] * grayK,
  ];
  dst.skyZenith = mixFog(time.zenith);
  dst.skyMid = mixFog(time.mid);
  dst.skyHorizon = mixFog(time.horizon);

  /// 7. 云：亮色跟太阳强度走（黄昏的云要被暖光染），暗色直接用天气的
  const cloudLit = 0.42 + 0.58 * Math.min(1, time.sunIntensity / 4.0);
  dst.cloudBright = [
    weather.cloudBright[0] * time.sunColor[0] * cloudLit,
    weather.cloudBright[1] * time.sunColor[1] * cloudLit,
    weather.cloudBright[2] * time.sunColor[2] * cloudLit * blueLoss,
  ];
  /**
   * 云暗部：太阳低时向**天顶的冷蓝**偏移（coolK 随 horizonK 起势）。
   *
   * 这是参考图里最关键的色彩对：被落日从下方点亮的云是橙红的，
   * 而云背光面/背阴云块是**钢蓝偏紫**的 —— 橙与蓝的互补对比
   * 是"电影晚霞"和"加了橙色滤镜"的分水岭。
   * 只在天顶本来就很暗蓝（黄昏/黎明）时偏移，正午的蓝天白云不受影响。
   */
  const darkK = 0.7 + 0.3 * time.sunIntensity / 4;
  const coolK = 0.6 * horizonK;
  dst.cloudDark = [
    weather.cloudDark[0] * darkK * (1 - coolK) + time.zenith[0] * 2.4 * coolK,
    weather.cloudDark[1] * darkK * (1 - coolK) + time.zenith[1] * 2.4 * coolK,
    weather.cloudDark[2] * darkK * (1 - coolK) + time.zenith[2] * 2.4 * coolK,
  ];
  /**
   * 7.8 夜晚：云变暗、云量收敛。
   *
   * 云的颜色公式是"天气云色 × 月光 × 受光率"——白天成立，因为
   * 云的亮度本来就从太阳来。但到了夜里，"晴"档那套 0.96 的云色
   * 仍会算出约 0.2 的线性亮度 —— 那是夜空的 40 倍，整片天会像
   * 一大块灰板，星点全被糊掉。
   *
   * 所以夜里把云色压到 15%（暗云剪影），云量也收敛
   * （×0.3）：长曝光照片里云是"挡星的暗影"，不能是主角。
   * 暴雨档压完仍有 0.28 云量，"雨夜阴天"的语义还在。
   */
  const cloudNight = 1 - 0.85 * time.starAmount;
  dst.cloudBright = [
    dst.cloudBright[0] * cloudNight,
    dst.cloudBright[1] * cloudNight,
    dst.cloudBright[2] * cloudNight,
  ];
  dst.cloudDark = [
    dst.cloudDark[0] * cloudNight,
    dst.cloudDark[1] * cloudNight,
    dst.cloudDark[2] * cloudNight,
  ];
  dst.cloudCoverage = weather.cloudCoverage * (1 - 0.7 * time.starAmount);
  /**
   * 7.5 晚霞层云：太阳越低越强、云量越大越厚，雨天被雾洗掉大半。
   *
   * 不直接用 cloudCoverage 的线性值：0.46 云量的晴天也该有
   * 几道横云条（参考图的晚霞本来就是薄层云），所以给 0.55 的底。
   */
  dst.cloudStreak = lowSun * (0.55 + 0.45 * weather.cloudCoverage) * (1 - 0.6 * weather.fogTintAmount);

  /// 8. 曝光：时间基准
  dst.exposure = time.exposure;
  /**
   * 8.5 泛光：太阳低角时亮部溢出更强；雨雾天收敛。
   *
   * 夜里（低太阳 + 亮窗）是这个场景最需要"高光会呼吸"的时刻，
   * 0.28 的底（光影增强后）让正午的太阳圆盘边上也有一圈光晕。
   */
  /**
   * 光影增强：底噪与日落增益都往上抬一档（0.16→0.28，0.42→0.68）。
   * 阈值仍在 Renderer 的 1.35（只吃太阳/窗灯/门头灯这类 HDR 高光），
   * 这里只让已有高光的光晕更饱满，受光白墙不会整片发糊。
   */
  dst.bloomStrength = (0.28 + 0.68 * lowSun) * (1 - 0.30 * weather.fogTintAmount);

  /// 9. 雨：直接透传
  dst.rainDensity = weather.rainDensity;
  dst.rainOpacity = weather.rainOpacity;
  /**
   * 10. 地面湿润度：只由天气给。
   *
   * 刻意**不**乘太阳强度或云量：湿不湿是"下过雨没有"的物理事实，
   * 与当下阳光多亮无关。若这里乘一个亮度系数，黄昏的湿地会比正午干
   * —— 那是错的，也正好毁掉"黄昏 + 暴雨"这组最好看的组合。
   * 冬天的归零由季节层做（`SceneManager.applySeasonFields`）。
   */
  dst.wetness = weather.wetness;

  /// 10. 体积光：颜色被阳光染，强度由天气给
  dst.tyndallColor = [
    weather.tyndallTint[0] * time.sunColor[0],
    weather.tyndallTint[1] * time.sunColor[1],
    weather.tyndallTint[2] * time.sunColor[2] * blueLoss,
  ];
  /**
   * 夜里光柱强度几乎归零（×0.15）：体积光是"阳光穿云缝"的语汇，
   * 月光下不存在可见光柱。留一点残余是因为暴雨夜本来就看不见光柱，
   * 清零只影响"夜晚 + 晴"这类组合 —— 而那一档的主角是星空。
   */
  /**
   * 光影增强：光柱整体加强 35%。仍然保留天气间的强弱关系
   * （暴雨 0.10 < 0.2 的护栏；雨后神光 0.85 最强），
   * 只是让晴天/雨后的丁达尔光在画面里更"有存在感"。
   */
  dst.tyndallStrength =
    weather.tyndallStrength * 1.35 * (1 - 0.85 * time.starAmount);

  /// 11. 分离色调跟时间
  dst.gradeShadowTint = [...time.gradeShadowTint] as [number, number, number];
  dst.gradeHighlightTint = [...time.gradeHighlightTint] as [number, number, number];
  /**
   * 12. 饱和度跟时间。
   *
   * 黄昏给得比白天高（1.32 vs 1.10）：日落时大气把蓝光散掉，
   * 剩下的橙红本来就更纯。这是"黄昏颜色要重"最直接的一个通道 ——
   * 比继续压太阳色更安全，因为它不会让物体反照率失真。
   */
  dst.gradeSaturation = time.gradeSaturation;

  /// 13. 星点：直接透传时间值（夜晚 1、白天 0，过渡线性淡入）
  dst.starAmount = time.starAmount;

  dst.label = `${time.label} · ${weather.label}`;
  return dst;
}
