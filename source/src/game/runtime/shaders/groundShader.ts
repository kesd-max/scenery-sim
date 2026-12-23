/**
 * 环境地面着色（全程序化，零贴图）。
 *
 * ## 定位
 *
 * 这份实现是「参考项目 「D:/Hillpasstrail-main/src/track_ground.js」 的地面片元着色器」
 * 在 Three.js 标准材质管线上的**移植**。用户要求优先参考该项目的代码、
 * 并且可以不用贴图 —— 于是这里把它真正有价值的部分整段搬了过来，
 * 同时保留 Three.js 的光照 / IBL / 雾 / 阴影，不重写 「evalPBR」。
 *
 * ## 从参考项目搬了什么
 *
 * ### 1. 五层地表混合（核心结构）
 *
 * 参考项目的地面不是「一张贴图 × 一个颜色」，而是五层按掩码混合：
 *
 * 「」「
 * mudAlb  ──┐
 *           ├─ screeMix ─┐
 * rockAlb ──┘            ├─ groundAlb
 * grassAlb ──────────────┘
 * 「」「
 * 再叠 「mossStrip」（草与土交界的苔藓带）与 「goldenLeaves」（秋季落叶层）。
 *
 * 这个结构的关键不是"层数多"，而是**每层的掩码都由世界坐标噪声驱动**，
 * 所以层与层的交界是不规则、无周期的 —— 贴图做不到这一点，
 * 贴图只能给出"同一块斑在某处又出现了"。
 *
 * ### 2. 颜色全部用线性空间数值直接给
 *
 * 参考项目里到处是 「vec3(0.32, 0.21, 0.055)」 这样的裸数值。
 * 它们是**线性空间**的反照率（不是 sRGB），所以看起来比直觉暗很多 ——
 * 0.32 线性约等于 sRGB 152。照搬时必须保持线性语义，
 * 否则整套配色会亮一档并且失去参考项目的灰绿/金黄分离。
 *
 * ### 3. 多尺度噪声的"角色分工"
 *
 * 参考项目对不同物理量用不同频率，这个分工是它最值得学的地方：
 *
 * | 物理量 | 频率 | 理由 |
 * |---|---|---|
 * | 岩层走向 (「strata」) | 沿 y 的 sin | 沉积岩是水平的，必须沿高度做周期 |
 * | 裸露岩石区 (「rockOutcropNoise」) | 0.14 | 米级~十米级的大片出露 |
 * | 碎石脉 (「screeVein」) | 0.34 | 更细的碎石带 |
 * | 泥土团块 (「mudChunk」) | 1.45 | 厘米级，只在近处可见 |
 * | 路面颗粒 (「mudStreak」) | 38 / 74 | 细到接近屏幕像素，纯手感 |
 *
 * 如果所有东西都用同一个频率，画面会变成"一层噪点"，看不出材质差别。
 *
 * ### 4. 落叶的网格哈希
 *
 * 参考项目用 「floor(p) / fract(p)」 划出 1.42 米见方的格子，
 * 每格用哈希决定"这里有没有一片叶子"，再在格内随机旋转、缩放出一个
 * 椭圆叶片。这比用噪声画叶子清楚得多 —— 噪声只会得到一团模糊的斑，
 * 而网格法能得到**边缘锐利的独立叶片**，这是"秋季林地"的关键观感。
 *
 * ## 没有搬什么
 *
 * - 「sampleRainyIBL」：假的天空反射。我们的 scene.environment 是 PMREM 烘焙的
 *   真环境贴图，比它准得多。
 * - 「sampleShadowPCF」：手写阴影。Three.js 的 shadowMap 已在用。
 * - 「evalPBR」：手写 PBR。同上，用 Three 的。
 * - 车辙 / 水洼 / 车灯反射：本项目是步兵关卡，没有车。
 *
 * ## 代价与限制
 *
 * 这套片元着色比"贴图 × 噪声"贵不少：约 25 次噪声采样 / 像素。
 * 用 「detailFade」 在 26~72m 内淡出到零，所以只有近处付这个代价。
 * 若日后低画质档需要，把 「LOCAL_GROUND_GLSL」 整段换成简版即可。
 */

import * as THREE from 'three';
import { OCCLUDER_GLSL, buildBuildingOccluders } from '../weather/buildingOccluders';
import { ROAD_BANDS, TRAIL_SEGMENTS } from '../../infrastructure/data/levelLayout';
import { NOISE_GLSL } from './glslCommon';

/**
 * 由布局数据生成的路面距离函数（GLSL）。
 *
 * 着色器需要两件关于路网的事实：
 * - 地面：到最近**路缘**的距离（画草肩与苔藓带的过渡）；
 * - 路面：到最近路缘的**内缩量**（画路缘积灰）。
 *
 * 之前这些量是手抄的（`abs(x)` / `abs(z)` 加一个 4.8 的半宽），
 * 路网一变就静默失真 —— 新加的路不会有草肩、旧路的肩膀贴错位置。
 * 现在直接从 `levelLayout.ROAD_BANDS` 生成，与碰撞/压平/植被禁放
 * 读的是同一份数据（项目铁律：不允许两套道路坐标）。
 */
const ROAD_LAYOUT_GLSL = /* glsl */ `
/**
 * 到最近道路路缘的欧氏距离（路面内 = 0，路外为正）。
 * 每条路是一个轴对齐矩形带，取矩形 SDF 的最小值。
 */
float fpsRoadEdgeDist(vec2 p) {
  float d = 1e6;
${ROAD_BANDS.map(
  (b) => `  {
    vec2 q = vec2(abs(p.x - (${b.cx.toFixed(3)})) - ${b.hx.toFixed(3)},
                  abs(p.y - (${b.cz.toFixed(3)})) - ${b.hz.toFixed(3)});
    d = min(d, length(max(q, 0.0)));
  }`,
).join('\n')}
  return d;
}

/**
 * 到最近路缘的内缩量（路面内为正，路外为负）。
 * 每条带沿**短轴**量到自己的中心线，取 max（最近的那条路缘）：
 * 南北向带的短轴是 x，东西向带的短轴是 z。
 */
float fpsRoadInset(vec2 p) {
  float d = -1e6;
${ROAD_BANDS.map((b) =>
  b.hz >= b.hx
    ? `  d = max(d, ${b.hx.toFixed(3)} - abs(p.x - (${b.cx.toFixed(3)})));`
    : `  d = max(d, ${b.hz.toFixed(3)} - abs(p.y - (${b.cz.toFixed(3)})));`,
).join('\n')}
  return d;
}
`;

/**
 * 由布局数据生成的土径距离函数（GLSL）。
 *
 * 与 ROAD_LAYOUT_GLSL 同源同理：`TRAIL_SEGMENTS` 是 levelLayout 把
 * `TRAILS` 折线按弧长变宽展开后的线段表，植被禁放（treeBlocked /
 * groundCoverBlocked）读的也是它 —— 径的显示、可走、不长树是同一份坐标。
 *
 * 每条线段是一次"变宽胶囊"求值：点到线段距离减去该处半宽，
 * 负值 = 在径面上。总段数约 30，代码量换来的是**没有一张手绘图**、
 * 改折线立刻生效。
 */
const TRAIL_LAYOUT_GLSL = /* glsl */ `
/**
 * 到最近土径边缘的有符号距离（负 = 在径面上，即"踩进土里的深度"）。
 */
float fpsTrailDist(vec2 p) {
  float d = 1e6;
${TRAIL_SEGMENTS.map(
  (s) => `  {
    vec2 a = vec2(${s.ax.toFixed(2)}, ${s.az.toFixed(2)});
    vec2 b = vec2(${s.bx.toFixed(2)}, ${s.bz.toFixed(2)});
    vec2 ab = b - a;
    vec2 ap = p - a;
    float t = clamp(dot(ap, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    d = min(d, length(ap - ab * t) - mix(${s.wa.toFixed(2)}, ${s.wb.toFixed(2)}, t));
  }`,
).join('\n')}
  return d;
}
`;

/**
 * 雨点落水的水花涟漪（法线扰动 + 水面碎光）。
 *
 * 依赖 `NOISE_GLSL` 的 `fpsHash21`，注入顺序必须排在它后面。
 *
 * ## 为什么必须换成"格子环"而不是噪声
 *
 * 第一版用的是双相位噪声梯度（`fpsNoise2` 在两个时间相位间插值）。
 * 那种做法的观感是**水面在缓慢起伏**，像一潭被风吹动的死水，
 * 玩家看到的是"地上一片会晃的深色玻璃"，完全没有"雨点在打"的感觉
 * （用户原话：**没有水花溅起**）。
 *
 * 雨点涟漪的视觉特征是三条，噪声给不了其中任何一条：
 * 1. **同心环**：从落点向外扩散，环心固定（噪声只有平移的花纹）；
 * 2. **有限寿命**：起 → 扩 → 淡出（噪声永远在）；
 * 3. **落点离散**：一格格随机分布，环与环之间有空地（噪声处处都有值）。
 *
 * 唯一能做到这三点的廉价办法就是网格哈希：把世界切成格子，每格哈希出
 * 一个"落点 + 相位 + 周期"，环半径由相位推进，环本身用高斯环带
 * 求法线梯度（梯度方向就是环的径向，正好是水面被顶起来的方向）。
 *
 * ## 尺度：必须是"雨点"，不是"水波"
 *
 * 这个函数改过三轮，每轮都是因为尺度不对被实拍打回来：
 *
 * 1. **1.5m 环**（照抄参考项目的格子尺寸）→ 一圈圈缓慢扩散的大水波，
 *    像有人往水里丢了石头。
 * 2. **0.62m 格 / 0.5m 环**（"缩小一点"）→ 用户第二次打回来，原话是
 *    **"涟漪这个波纹看着很晕，不真实"**。看过图才明白问题不在"大"，
 *    而在**环的对比度太高、尺寸一律、满屏铺开**：路面像铺了一张会动的
 *    同心圆网格，眼睛一直被迫追着几十个白环跑 —— 那当然晕。
 * 3. 现在这版：格子 0.32m、环半径上限 **0.125m**（直径 25cm）、
 *    周期 **0.25~0.45 秒**。
 *
 * 三条一起改才成立，缺一条都会退回"晕"：
 * - **环要小**（25cm 直径 ≈ 真实雨点溅起的水冠）；
 * - **要快**（0.3 秒走完一生）。慢环 = 水波，快环 = 雨点，这是人眼区分
 *   两者最主要的线索，比尺寸还重要；
 * - **要淡**。波脊幅度从 1.55 压到 0.55，水面上看到的是"细碎闪动"，
 *   而不是一圈圈描白边的圆。
 *
 * 密度反而是**加大**的（0.32m 格 ≈ 每平米 10 个落点）：雨点本来就密，
 * 靠"小而密 + 短命"糊成一片噼啪的质感，才是雨打在水上的样子。
 * 稀疏的大环是"几滴雨"，密集的小环才是"下雨"。
 *
 * - 主环（3.1 格/米 → 格子 0.32m，环半径 ≤ 0.125m）：16m 内可见
 * - 毛细飞溅（7.1 格/米 → 格子 0.14m，环半径 ≤ 0.05m）：6m 内可见
 *
 * 远处不画不是因为"看不清"，而是**高频环在远处会闪烁**（环带比像素还窄，
 * 每帧相位一推就在屏幕上跳成噪点），必须淡掉。淡出半径按"环带宽度 ≈
 * 2~3 个像素"反推，别凭感觉给。
 *
 * 另外：主环的环半径（0.125m）小于半格（0.16m），所以 3x3 邻域就够，
 * 比上一版的 5x5 便宜 —— 视觉更真实的版本同时更快。
 *
 * ## 与参考项目的两处差异（都是踩坑修正）
 *
 * 1. 参考项目写 `exp(-pow((r - ringR) / 0.048, 2.0))`。`pow` 的底数在
 *    环内侧是**负数**，GLSL 规范里 `pow(负, 非整)` 是未定义行为 ——
 *    桌面驱动大多把 `pow(x,2.0)` 特化成 `x*x` 所以能跑，换驱动就可能出 NaN
 *    （NaN 一进法线，整块水面直接变黑或变白）。这里改成显式平方。
 * 2. 参考项目把 `ringSparkle` 加到颜色上表达"水光"。这里保留这个思路，
 *    但**只在最外圈起跳的最初 0.13 秒加一个中心亮点**（`crown`）——
 *    那才是"水花溅起"的一瞬间；全程加碎光会让水面像撒了亮片。
 */
const RAIN_RIPPLE_GLSL = /* glsl */ `
/**
 * 返回 vec4(法线扰动 x, 法线扰动 z, 波脊, 落点闪光)。
 *
 * 法线扰动不加归一化，由调用方按积水强度加权后叠到地面上。
 *
 * ## 为什么除了法线还要单独返回"波脊"
 *
 * 只给法线扰动时，涟漪**只有在中远距离才看得见** —— 那里的水面在掠射，
 * 法线一偏，反射到的天色就变了，环就浮出来了。可雨点恰恰是打在**脚边**
 * 最该看见：俯视时视野角只有三十来度，菲涅尔权重掉到 0.05，水面基本是
 * 一层深色水底，法线怎么偏都还是那个深色，环彻底消失（实拍确认过）。
 *
 * 真实水环在俯视下是靠**波峰接光更亮、波谷更暗**被看见的，所以这里额外
 * 返回一个有符号的波脊值（正 = 峰，负 = 谷），由调用方在最后一段直接加到
 * 像素上。这不是物理光照，是把"水面起伏"用一个显式项补回来，
 * 代价只有一次加法。
 *
 * 第 4 个分量只放落点中心那一瞬的亮点（水花溅起），恒为正。
 */
vec4 fpsRainRipples(vec2 wp, float t, float viewDist) {
  vec2 totN = vec2(0.0);
  float crest = 0.0;
  float flash = 0.0;

  /**
   * ---- 八度 0：主涟漪 3x3 格 ----
   *
   * 环半径上限 0.125m < 半格 0.16m，邻格的环最多伸进本格 0.125m，
   * 3x3 已完全覆盖。格子再小就会让"每格都有环"糊成噪声，再大就回到
   * 大水波 —— 0.32m 是"一眼能数出几个环、但整体是密的"那个区间。
   */
  float nearFade = smoothstep(16.0, 7.0, viewDist);
  if (nearFade > 0.02) {
    vec2 p = wp * 3.1;
    vec2 baseCell = floor(p);
    vec2 f = fract(p);
    for (int dy = -1; dy <= 1; dy++) {
      for (int dx = -1; dx <= 1; dx++) {
        vec2 cell = baseCell + vec2(float(dx), float(dy));
        float h = fpsHash21(cell + 13.7);
        /// 只有 72% 的格子真的落雨：全落会让整片水面糊成"沸腾"，看不出环
        if (h < 0.28) continue;
        /**
         * 周期 0.25~0.45 秒。
         *
         * 上一版是 0.6~0.95 秒（环慢慢扩张）—— 那正是"晕"的根源：
         * 慢环在水面上划出一道道清晰的圆弧扫过去，眼睛会不由自主地跟着追。
         * 真实雨点打出的水冠 0.2 秒内就散完了。
         */
        float ph = fract(t * (2.4 + h * 2.2) + h * 3.7);
        /// 落点在格内随机偏 0.15~0.85，避免所有环同心（那是靶子不是雨）
        vec2 center = vec2(float(dx), float(dy)) + 0.15
                    + 0.70 * vec2(fpsHash21(cell + 3.1), fpsHash21(cell + 9.7));
        vec2 d = f - center;
        float r = length(d) + 1e-4;

        float ringR = ph * 0.125;
        /// 前半程迅速长起来，后半程随 (1-ph)^2 变淡 —— 真实水环也是这样
        float fade = (1.0 - ph) * (1.0 - ph) * smoothstep(0.0, 0.05, ph);
        float q1 = (r - ringR) / 0.021;
        float q2 = (r - ringR * 0.62) / 0.013;
        float ring1 = exp(-q1 * q1) * fade;
        float ring2 = exp(-q2 * q2) * fade * 0.50;
        /// 环带内再乘一层高频正弦：一个环其实是"一圈圈"的，不是单薄的一条线
        float wave = sin((r - ringR) * 105.0) * (ring1 + ring2);
        totN += (d / r) * wave * 0.22 * nearFade;
        crest += wave * 0.55 * nearFade;

        /// 落点中心的一瞬亮点 = 水花溅起（只在寿命最初 0.10 秒）
        float qc = r / 0.022;
        flash += exp(-qc * qc) * smoothstep(0.10, 0.0, ph) * 0.55 * nearFade;
      }
    }
  }

  /**
   * ---- 八度 1：毛细水花 3x3 格 ----
   *
   * 频率是主涟漪的 2.3 倍、寿命更短、没有次环 —— 它不负责"涟漪"的形状，
   * 只负责近处那层"噼里啪啦"的细节。
   */
  float fineFade = smoothstep(6.0, 2.5, viewDist);
  if (fineFade > 0.02) {
    vec2 p = wp * 7.1;
    vec2 baseCell = floor(p);
    vec2 f = fract(p);
    for (int dy = -1; dy <= 1; dy++) {
      for (int dx = -1; dx <= 1; dx++) {
        vec2 cell = baseCell + vec2(float(dx), float(dy));
        float h = fpsHash21(cell + 51.3);
        float ph = fract(t * (3.4 + h * 2.8) + h * 5.1);
        vec2 center = vec2(float(dx), float(dy)) + 0.18
                    + 0.64 * vec2(fpsHash21(cell + 11.4), fpsHash21(cell + 23.9));
        vec2 d = f - center;
        float r = length(d) + 1e-4;
        float ringR = ph * 0.050;
        float fade = (1.0 - ph) * (1.0 - ph) * smoothstep(0.0, 0.06, ph);
        float q1 = (r - ringR) / 0.007;
        float ring1 = exp(-q1 * q1) * fade;
        float w1 = sin((r - ringR) * 190.0) * ring1;
        totN += (d / r) * w1 * 0.055 * fineFade;
        crest += w1 * 0.28 * fineFade;
        flash += ring1 * 0.22 * fineFade;
      }
    }
  }

  return vec4(totN, clamp(crest, -0.9, 0.9), min(flash, 1.2));
}
`;

/**
 * 参考项目的地表材质 GLSL 主体。
 *
 * 输入（由调用方保证存在）：
 * - 「vec3 vGroundWorld」 世界坐标
 * - 「float fViewDist」 到相机的距离（米）
 * - 「vec3 groundNormal」 世界空间法线
 *
 * 输出（写入两个片元级全局量）：
 * - 「vec3 gEnvAlbedo」 线性空间反照率
 * - 「float gEnvRough」 粗糙度 0~1
 * - 「vec3 gEnvNormal」 世界空间法线（含梯度扰动）
 */
export const GROUND_SHADER_GLSL = /* glsl */ `
/**
 * 表层基底参数（线性空间）。
 *
 * 这些数值来自参考项目 track_ground.js 的 Theme 4「GOLDEN BIRCH VALLEY」
 * 一系（本项目目标环境：秋季林地军事基地）。用户提供的参考截图
 * （clipboard 那张）实测主色是：
 *   上部 rgb(148,161,147)  绿偏灰（远处林地）
 *   中部 rgb(105,133,125)  青绿（近处深林）
 *   底部 rgb(86,86,84)     深灰（地面阴影）
 * 特点是**绿/青占比高、饱和度低、整体偏冷**，与绿野林的印象相反 ——
 * 参考截图是一片背光的密林，颜色被压暗压灰了。
 *
 * 所以草地基准色不能取"鲜草绿"，要取偏冷、偏灰的青绿；
 * 落叶是点缀而不是主色，密度必须控住。
 */
const vec3 GRASS_BASE   = vec3(0.058, 0.104, 0.078);   // 冷青绿（阴处草地，蓝通道保留）
const vec3 GRASS_WARM   = vec3(0.118, 0.122, 0.062);   // 秋草偏黄
const vec3 MUD_DRY      = vec3(0.150, 0.128, 0.082);   // 干土压暗（降低土黄冲击）
const vec3 MUD_WET      = vec3(0.052, 0.048, 0.036);
const vec3 LEAF_GOLD_A  = vec3(0.320, 0.210, 0.055);
const vec3 LEAF_GOLD_B  = vec3(0.460, 0.300, 0.075);
const vec3 MOSS_DARK    = vec3(0.042, 0.108, 0.046);
const vec3 MOSS_LIGHT   = vec3(0.098, 0.196, 0.072);
const vec3 ROCK_DARK    = vec3(0.062, 0.068, 0.062);
const vec3 ROCK_WARM    = vec3(0.148, 0.140, 0.120);

/**
 * 一片落叶：网格哈希法。
 *
 * 参考项目 track_ground.js 731-765 行的实现，做了三点简化：
 *  - 去掉 「vAttr.x」（路面横向位置），改用世界坐标判断"是否在草丛里"
 *  - 叶形用更少的运算（参考项目那版为了动画做了额外旋转）
 *
 * 为什么必须用网格而不是噪声：噪声给出的是连续斑块，边缘永远糊；
 * 而落叶在视觉上**必须是边缘锐利的独立小块**。哈希网格天然做到这点。
 */
vec3 goldenLeafLayer(vec2 wp, vec3 baseAlb, float leafDensity) {
  if (leafDensity < 0.01) return baseAlb;

  vec2 grid = wp * 1.42;
  vec2 cell = floor(grid);
  vec2 f = fract(grid) - 0.5;

  /** 三个独立哈希：是否长叶 / 叶心偏移 / 叶朝向与大小 */
  float h1 = fpsHash21(cell + 11.3);
  float h2 = fpsHash21(cell + 27.1);
  float h3 = fpsHash21(cell + 43.9);

  /**
   * 阈值控制密度。参考项目按"路面边缘/内侧"给不同的阈值
   * （0.825 / 0.948），这里按 leafDensity 连续插值。
   */
  float thresh = mix(0.96, 0.78, leafDensity);
  if (h1 <= thresh) return baseAlb;

  // 叶心在格内随机偏移，避免所有叶子都长在格子中心形成可见网格
  vec2 off = f - (vec2(h2, h3) - 0.5) * 0.52;

  // 随机旋转：不转的话所有叶子朝向一致，一眼就看出是程序生成
  float ang = h1 * 28.0;
  float ca = cos(ang), sa = sin(ang);
  vec2 r = vec2(off.x * ca - off.y * sa, off.x * sa + off.y * ca);

  /**
   * 叶形：椭圆 + 垂直于长轴的二次项。
   *
   * 「length(vec2(x, y * (1.85 + 0.55*|x|)))」 中那个随 |x| 增长的比例，
   * 让叶尖比叶身更细，得到尖头形状 —— 这是参考项目里最精巧的一处，
   * 只用一次 length 就做出了杨柳叶轮廓。
   */
  float scale = mix(0.15, 0.24, fract(h2 * 9.7));
  vec2 lp = r / scale;
  float d = length(vec2(lp.x, lp.y * (1.85 + 0.55 * abs(lp.x))));
  float leaf = smoothstep(1.0, 0.46, d);
  if (leaf < 0.01) return baseAlb;

  // 叶脉：沿短轴的暗线
  float vein = smoothstep(0.18, 0.0, abs(lp.y)) * 0.26;

  // 叶色在金黄~橙褐之间按哈希选择，避免一整片同色
  vec3 leafCol = mix(
    mix(LEAF_GOLD_A, LEAF_GOLD_B, h2),
    vec3(0.300, 0.280, 0.095),
    step(0.68, h3)
  ) * (0.88 + vein);

  // 叶子下方的接地阴影：参考项目用了 0.34 的压暗，这里同值
  float shadow = smoothstep(1.30, 0.72, d) * (1.0 - leaf) * 0.34;
  baseAlb *= (1.0 - shadow);
  return mix(baseAlb, leafCol, leaf * 0.92);
}

/**
 * 计算地表反照率、粗糙度与法线扰动。
 *
 * 这一整段是参考项目 track_ground.js 第 545~628 行的结构移植，
 * 去掉了贴图采样（用户要求）与车辆相关项（本项目无车）。
 */
void fpsGroundShade(
  vec3 wp, vec3 V, vec3 baseN, float viewDist,
  out vec3 albedo, out float rough, out vec3 normal
) {
  vec2 p = wp.xz;

  /**
   * ---- 1. 斜率与"岩石出露"掩码 ----
   *
   * 参考项目用 「slope = 1 - N.y」，然后 「rockMask = max(坡度项, 陡坎项)」。
   * 我们的关卡地面是平的（N.y = 1），所以坡度项恒为 0，
   * 岩石出露完全由噪声决定 —— 这正是"军事基地平整地块里有几块裸土"的效果。
   */
  float slope = 1.0 - clamp(baseN.y, 0.0, 1.0);
  float rockOutcrop = fpsFbm3(p * 0.14 + vec2(-1.7, 3.4));
  float screeVein = fpsFbm3(p * 0.34 + vec2(5.1, -2.8));
  float earthPatch = smoothstep(0.42, 0.76, fpsFbm3(p * 0.19 + vec2(-4.3, 1.6)));

  float rockMask = smoothstep(0.42, 0.68, rockOutcrop * 0.72 + screeVein * 0.28 + slope * 0.4);

  /**
   * ---- 2. 泥土层 ----
   *
   * 干湿双极插值：「mix(MUD_DRY, MUD_WET, wetness)」。
   * 参考项目用 capillaryRim + rutMask 决定湿度；我们没有车辙，
   * 改用低频噪声当"低洼积水处"，这样雨后的水洼会在固定位置出现，不会随机跳。
   */
  float wetness = smoothstep(0.46, 0.74, fpsFbm3(p * 0.085 + vec2(2.6, -1.2)));
  vec3 mudAlb = mix(MUD_DRY, MUD_WET, wetness);

  /**
   * 碎石与土团。
   *
   * 参考项目这两项都在厘米级（3.8 / 9.5 / 1.45），
   * 且**叠加而不是混合**（「mudAlb *= 0.74 + 0.46*mudClod」）——
   * 乘法的好处是不会把泥底色冲掉，只在上面加明暗颗粒。
   */
  float gravel = smoothstep(0.56, 0.80, fpsNoise2(p * 3.8 + vec2(1.7, -2.3))) * 0.65
               + smoothstep(0.60, 0.84, fpsNoise2(p * 9.5 - vec2(4.1, 2.9))) * 0.35;
  float mudChunk = smoothstep(0.54, 0.78, fpsFbm3(p * 1.45 + vec2(0.8, 3.1)));
  mudAlb *= (0.74 + 0.46 * mudChunk);

  vec3 wetStone = mix(vec3(0.150, 0.145, 0.135), vec3(0.280, 0.270, 0.255),
                      fpsNoise2(p * 14.0));
  mudAlb = mix(mudAlb, wetStone, smoothstep(0.48, 0.82, gravel) * 0.62);

  /**
   * ---- 3. 岩石层 ----
   *
   * 参考项目的 strata 是"沿世界 y 的正弦 + 噪声相位偏移"，
   * 因为沉积岩是水平层状。我们的地面没有高度差，照搬会得到一条水平纹理
   * 在整个平面上滑动 —— 所以这里改用 xz 平面内的走向，
   * 用 「p.x + p.y」 的对角方向模拟岩层倾角。
   */
  float strataPhase = p.x * 0.62 + p.y * 0.78;
  float strata = 0.5 + 0.5 * sin(strataPhase * 3.2 + fpsFbm3(p * 0.24) * 4.4);
  vec3 rockAlb = mix(ROCK_DARK, ROCK_WARM, clamp(strata * 0.62 + rockOutcrop * 0.38, 0.0, 1.0));
  rockAlb *= (0.72 + 0.28 * fpsNoise2(p * 6.5));

  /**
   * ---- 4. 草地层 ----
   *
   * 参考项目草地是 「grassAlb * (1.08, 1.02, 0.86)」（秋季偏黄）。
   * 这里用两级噪声在 GRASS_BASE / GRASS_WARM 之间插值：
   * 大尺度决定"这块地是青草还是枯草"，小尺度给草丛的疏密。
   */
  float grassTone = smoothstep(0.34, 0.72, fpsFbm3(p * 0.21 + vec2(-3.2, 1.4)));
  vec3 grassAlb = mix(GRASS_BASE, GRASS_WARM, grassTone);
  // 草丛的明暗斑（参考项目里叫 detailG，是草叶自身的密度差）
  grassAlb *= (0.82 + 0.36 * fpsNoise2(p * 2.6));
  grassAlb *= (0.90 + 0.20 * fpsNoise2(p * 11.0));

  /**
   * ---- 5. 五层混合 ----
   *
   * 参考项目的结构（track_ground.js 625-627）：
   *   screeMix = mix(grassAlb, mix(mudAlb*0.92, rockAlb*0.88, screeVein), earthPatch*0.52)
   *   groundAlb = mix(mudAlb, mix(screeMix, rockAlb, rockMask), grassMask)
   *
   * 注意 「*0.92 / *0.88」 这种压暗：参考项目用它表达"过渡带比纯材质略暗"，
   * 因为过渡带上往往有更多阴影和碎屑。照搬，因为它确实让五层的接缝不明显。
   */
  vec3 screeMix = mix(grassAlb, mix(mudAlb * 0.92, rockAlb * 0.88, smoothstep(0.35, 0.72, screeVein)),
                      earthPatch * 0.52);

  /**
   * ⚠️ 关键差异：这里没有 vAttr.x（路面横向位置）。
   *
   * 参考项目用 「grassMask = smoothstep(0.94, 1.18, edgeCoord)」 把路面和
   * 路肩分开，因为它的几何是沿道路生成的一条带子，天生有"横向坐标"。
   * 我们的几何是**一整块平面**，没有这个概念。
   *
   * 所以用"到最近路缘的距离"重建这个坐标 —— 路网由
   * fpsRoadEdgeDist 从 levelLayout.ROAD_BANDS 生成（见文件顶部），
   * 加路/改路时这里不需要动。
   */
  float distToRoad = fpsRoadEdgeDist(p);

  /**
   * 路面到草地的过渡，加噪声扰动让边界不规则（参考项目的 edgeFbm）。
   *
   * 过渡宽度只给 1.8m（0.4 → 2.2）：给到 4m 会让"路肩"变成一大片土黄，
   * 而参考截图里土黄只占很小比例，画面主体是绿。这是"绿不够"的直接原因，
   * 第一版给 0.4~2.2 时路侧 2m 全是泥。
   */
  float edgeFbm = fpsFbm3(p * 0.34);
  float edgeCoord = distToRoad + (edgeFbm - 0.48) * 1.6;
  float grassMask = smoothstep(0.3, 1.6, edgeCoord);

  // 苔藓带：草与土交界那条深绿带。参考项目给 0.56 的混合强度
  float mossStrip = smoothstep(-0.2, 0.5, edgeCoord)
                  * (1.0 - smoothstep(0.5, 1.8, edgeCoord));

  vec3 groundAlb = mix(mudAlb, mix(screeMix, rockAlb, rockMask), grassMask);
  groundAlb = mix(groundAlb, mix(MOSS_DARK, MOSS_LIGHT, rockOutcrop), mossStrip * 0.56);

  /**
   * ---- 5.5 土径 ----
   *
   * 用户这一轮要求"路网合理"：柏油路在房区边缘收住之后，
   * "路通向远方"由 levelLayout.TRAILS 的土径承担（林径 + 村道 + 菜畦）。
   * 这里按"到径缘的有符号距离"混入踩实的土色：
   *
   * - 边缘用与路肩同一套 edgeFbm 扰动（幅度 0.9m，比路肩的 1.6m 小）：
   *   土径是被脚踩出来的，边界比推土机铺的路更毛糙、更窄；
   * - 内芯 94% 混土、留 6% 草色 —— 踩不死的那几根草比"纯土条"真实；
   * - 径面把落叶密度清掉（见下方 leafDensity 一行）：
   *   人来人往的小径不会积一层金叶，这是"有人走"的暗示。
   */
  float trailDist = fpsTrailDist(p);
  float trailEdge = trailDist + (edgeFbm - 0.48) * 0.9;
  float trailK = smoothstep(0.45, -0.15, trailEdge);
  vec3 trailAlb = mix(vec3(0.118, 0.098, 0.066), vec3(0.150, 0.132, 0.094),
                      fpsNoise2(p * 0.9 + vec2(2.2, -1.3)));
  trailAlb *= (0.82 + 0.36 * gravel);
  trailAlb *= (0.92 + 0.16 * fpsNoise2(p * 7.0));

  /**
   * ---- 6. 落叶层 ----
   *
   * 参考项目只把落叶放在草地区域，且路面留少量。
   * 我们反过来：落叶主要落在**草地靠路的一侧**，路面基本干净 ——
   * 军事基地有人打扫，路上不该铺满叶子。
   *
   * 密度必须控住：第一版给 「0.55 + 0.45*noise」，结果整片草地铺满金黄，
   * 与参考截图（绿色主导、金黄只是零星点缀）完全不符。
   * 现在降到 「0.18 + 0.30*noise」，只在部分区域成片，其余是散叶。
   */
  float leafDensity = grassMask * (0.18 + 0.30 * fpsNoise2(p * 0.42 + vec2(1.9, 0.0)));
  leafDensity *= 1.0 - trailK;
  groundAlb = goldenLeafLayer(p, groundAlb, leafDensity);
  groundAlb = mix(groundAlb, trailAlb, trailK * 0.94);

  albedo = groundAlb;

  /**
   * ---- 7. 粗糙度 ----
   *
   * 参考项目：泥土 0.84→0.46（湿处更光滑），草地 0.96→0.88，岩石 0.88→0.66。
   * 我们的取值区间基本一致，只是把"湿→光滑"的幅度收窄了一点，
   * 因为本项目是白天，水膜反射不如参考项目的阴雨天那么强。
   */
  float mudRough = mix(0.84, 0.56, wetness);
  mudRough = mix(mudRough, 0.72, smoothstep(0.55, 0.82, gravel));
  float grassRough = mix(0.96, 0.90, grassTone);
  float rockRough = mix(0.88, 0.72, rockOutcrop);
  rough = mix(mix(mudRough, rockRough, rockMask), grassRough, grassMask);
  /// 土径被踩实：比周围草地光滑（0.88），但仍远不如岩面
  rough = mix(rough, 0.88, trailK * 0.8);

  /**
   * ---- 8. 法线扰动 ----
   *
   * 参考项目把法线扰动分成三路再合成：
   *   - 泥层：贴图法线 + 车辙坡度 + 石粒梯度
   *   - 岩层：贴图法线 + 岩层梯度
   *   - 草层：贴图法线 + 起伏梯度
   * 我们没贴图，只保留**梯度**这一路（也就是参考项目里 「stoneGradX」 /
   * 「undX」 那些中心差分项）。原因是梯度是程序化能算出的唯一真实凹凸线索，
   * 而"把噪声当法线贴图用"只会得到均匀的磨砂感，没有结构。
   *
   * 三路分别对应三个尺度：
   *   - 大：地形的缓起伏（这里地面是平的，只给极小的呼吸感）
   *   - 中：土包与碎石（1.5 米级）
   *   - 小：颗粒（10 厘米级）
   */
  float e = 0.08;
  float g1x = fpsNoise2(p * 0.55 + vec2(e, 0.0)) - fpsNoise2(p * 0.55 - vec2(e, 0.0));
  float g1z = fpsNoise2(p * 0.55 + vec2(0.0, e)) - fpsNoise2(p * 0.55 - vec2(0.0, e));
  float g2x = fpsNoise2(p * 4.2 + vec2(e, 0.0)) - fpsNoise2(p * 4.2 - vec2(e, 0.0));
  float g2z = fpsNoise2(p * 4.2 + vec2(0.0, e)) - fpsNoise2(p * 4.2 - vec2(0.0, e));
  float g3x = fpsNoise2(p * 13.0 + vec2(e, 0.0)) - fpsNoise2(p * 13.0 - vec2(e, 0.0));
  float g3z = fpsNoise2(p * 13.0 + vec2(0.0, e)) - fpsNoise2(p * 13.0 - vec2(0.0, e));

  /**
   * 各路权重是"材质差异"的体现，不是随手给的：
   * - 草地：只有中等尺度的起伏（草丛成团），颗粒项几乎为 0（草叶不产生法线）
   * - 泥地：碎石颗粒最明显
   * - 岩石：大尺度走向 + 颗粒都有
   */
  float nMix = mix(mix(2.2, 1.0, gravel), 0.6, grassMask);
  vec3 perturb = vec3(
    (g1x * 1.2 + g2x * nMix + g3x * (1.0 - grassMask) * 1.4) * 0.55,
    0.0,
    (g1z * 1.2 + g2z * nMix + g3z * (1.0 - grassMask) * 1.4) * 0.55
  );
  /// 土径是踩实的平面：凹凸收敛（不然脚边的小径像条搓衣板）
  perturb *= 1.0 - 0.45 * trailK;
  normal = normalize(baseN + perturb);
}
`;

/**
 * 路面着色（程序化水泥 / 碎石）。
 *
 * ## 为什么单独写一份
 *
 * 地面那套是五层混合（草/叶/土/岩/苔），主打"自然过渡"；
 * 路面恰恰相反 —— 它应该是**人工铺装**：颜色单一、边界清楚、
 * 只允许出现磨损和裂缝，不能长出草和叶子。
 *
 * 所以两者不能共用一个函数：拿地面着色画路面，路面会变成一条
 * 土黄色的"没修好的野路"（第一版就是这样，实测 rgb(160,148,105)，
 * 与参考截图的灰青色调完全冲突）。
 *
 * ## 结构（同样照参考项目的写法）
 *
 * 参考项目 track_ground.js 的路面（mudAlb 一系）本质是三层：
 * 1. 基色 —— 单色但带双极（干/湿）
 * 2. 碎石 —— 高频噪声决定"哪几块石子露出来"，混入更亮的石灰岩色
 * 3. 磨损 —— 沿车辙/人行的方向性条纹，压暗并降粗糙度
 *
 * 再叠一层裂缝（低频噪声取阈值），就给水泥路了"年久"的暗示。
 */
export const ROAD_SHADER_GLSL = /* glsl */ `
/**
 * 路面配色（线性空间）。
 *
 * ## 为什么"中性灰"渲出来是土黄
 *
 * 第一版这四色给的是近中性（PAVE_BASE 0.098/0.100/0.098），
 * 按直觉"水泥就是中性灰"，实测却是 rgb(119,109,86) —— 明显土黄。
 *
 * 原因：albedo 不是像素值，它还要乘上入射光。本项目白天化的太阳和
 * 天空 IBL 都是**暖调**（见 GameConfig.world 的 sunColor 与 skyHorizon），
 * 中性 albedo 反射暖光，结果必然偏黄。地面草地之所以看着是青绿，
 * 是因为它的 albedo（0.058,0.104,0.078）蓝通道本来就高于直觉值。
 *
 * 所以路面要做到视觉中性，albedo 必须**反向偏蓝**。
 * 实测染色比 r:g:b ≈ 1.09 : 1 : 0.79，这里按 1/1.09 与 1/0.79 反算，
 * 再往青灰方向多给一点（参考截图的铺装是冷调），取 b/g ≈ 1.22。
 *
 * 以后若改了太阳色温或天空色，这四个数值必须重新标定 ——
 * 它们不是"水泥的真实颜色"，而是"在这套光照下看着像水泥的颜色"。
 */
const vec3 PAVE_BASE   = vec3(0.092, 0.100, 0.122);   // 水泥灰（反比补偿暖光 → 偏青）
const vec3 PAVE_WORN   = vec3(0.139, 0.148, 0.177);   // 磨白处
const vec3 PAVE_DARK   = vec3(0.055, 0.060, 0.075);   // 裂缝/积灰
const vec3 PAVE_STONE  = vec3(0.165, 0.172, 0.199);   // 露出的碎石

/**
 * 路面着色。
 *
 * 参数 roadInset 是"到最近路缘的内缩量"（由 fpsRoadInset 从
 * ROAD_BANDS 生成）—— 用来在路缘处轻微加深：真实路面靠边的地方
 * 积灰更多，而且这个暗边能让"路"和"路肩"在不看贴图的情况下也能
 * 分辨出来。
 *
 * 注意：本文件所有模板字符串内的注释**禁止出现反引号**，
 * 否则会提前闭合模板（本项目已踩过 4 次，esbuild 报的是
 * "Expected ";" but found ..."，位置指向注释里的英文单词，极易误判）。
 */
void fpsRoadShade(
  vec3 wp, vec3 V, vec3 baseN, float viewDist, float roadInset,
  out vec3 albedo, out float rough, out vec3 normal
) {
  vec2 p = wp.xz;

  /// ---- 1. 基色：双极 + 大尺度浇筑斑驳 ----
  float pavePatch = fpsFbm3(p * 0.09 + vec2(3.1, -1.4));
  vec3 col = mix(PAVE_BASE, PAVE_WORN, smoothstep(0.36, 0.72, pavePatch));

  /// ---- 2. 碎石 ----
  /**
   * 两级频率叠加。参考项目用 3.8 / 9.5，我们照搬但把混合强度提到 0.5：
   * 水泥本身比土更均匀，如果不给足够的碎石颗粒，
   * 路面会变成一块毫无细节的灰板 —— 尤其在无贴图的情况下。
   */
  float gravel = smoothstep(0.58, 0.82, fpsNoise2(p * 3.8 + vec2(1.7, -2.3))) * 0.62
               + smoothstep(0.62, 0.86, fpsNoise2(p * 9.5 - vec2(4.1, 2.9))) * 0.38;
  col = mix(col, PAVE_STONE, smoothstep(0.44, 0.78, gravel) * 0.50);

  /// ---- 3. 裂缝 ----
  /**
   * 用低频噪声取窄阈值带当作裂缝。
   *
   * 关键是**不要用平滑梯度**：裂缝必须是"几乎没有过渡"的细线，
   * 所以两个 smoothstep 的区间都很窄（0.485→0.500）。
   * 给宽了会变成一片模糊的暗斑，看起来像污渍而不是裂缝。
   */
  float crackNoise = fpsFbm3(p * 0.28 + vec2(-2.4, 5.7));
  float crack = smoothstep(0.485, 0.500, crackNoise) * (1.0 - smoothstep(0.512, 0.528, crackNoise));
  col = mix(col, PAVE_DARK, crack * 0.72);

  /// ---- 4. 路缘积灰 ----
  /**
   * 路缘 0.9m 内渐暗。参考项目用 vAttr.x（横向坐标）做这件事，
   * 我们传入路缘内缩量（roadInset，≥0 = 路面内）。
   */
  float edgeDirt = 1.0 - smoothstep(0.0, 0.9, roadInset);
  col *= (1.0 - edgeDirt * 0.22);

  /// ---- 5. 细颗粒（近处才有意义）----
  float fine = fpsNoise2(p * 26.0);
  col *= (0.94 + 0.12 * fine);

  albedo = col;

  /**
   * 粗糙度。
   *
   * 水泥白天是干的：0.82 左右。裂缝处更粗糙（积灰、吸水），给 0.95。
   * 磨白处反而光滑一点（0.68）—— 被轮胎/鞋底磨平了。
   * 这个"磨白处更光滑"的关系是参考项目里 capillaryRim 的用法，
   * 它让路面上那些亮的地方同时有一点反光，看起来才是硬的。
   */
  rough = mix(mix(0.82, 0.68, smoothstep(0.36, 0.72, pavePatch)), 0.95, crack);
  rough = mix(rough, 0.74, smoothstep(0.44, 0.78, gravel) * 0.4);

  /**
   * 法线。
   *
   * 只有三路：碎石颗粒、裂缝边缘、以及裂缝两侧的微小下沉。
   * 不加大尺度起伏 —— 水泥路是平的，给了就会像搓衣板。
   */
  float e = 0.06;
  float gx1 = fpsNoise2(p * 4.8 + vec2(e, 0.0)) - fpsNoise2(p * 4.8 - vec2(e, 0.0));
  float gz1 = fpsNoise2(p * 4.8 + vec2(0.0, e)) - fpsNoise2(p * 4.8 - vec2(0.0, e));
  float gx2 = fpsNoise2(p * 15.0 + vec2(e, 0.0)) - fpsNoise2(p * 15.0 - vec2(e, 0.0));
  float gz2 = fpsNoise2(p * 15.0 + vec2(0.0, e)) - fpsNoise2(p * 15.0 - vec2(0.0, e));

  /// 裂缝边缘：用噪声梯度方向把法线往裂缝两侧推，得到"下陷"感
  float crackGX = (fpsFbm3(p * 0.28 + vec2(0.3, 0.0)) - fpsFbm3(p * 0.28 - vec2(0.3, 0.0))) * crack * 3.0;
  float crackGZ = (fpsFbm3(p * 0.28 + vec2(0.0, 0.3)) - fpsFbm3(p * 0.28 - vec2(0.0, 0.3))) * crack * 3.0;

  vec3 perturb = vec3(
    (gx1 * 1.1 + gx2 * 0.9 + crackGX) * 0.42,
    0.0,
    (gz1 * 1.1 + gz2 * 0.9 + crackGZ) * 0.42
  );
  normal = normalize(baseN + perturb);
}
`;

export interface GroundShaderOptions {
  /**
   * 着色模式。
   * - `ground`（默认）：自然地表五层混合（草/叶/土/岩/苔）
   * - `road`：人工铺装（水泥/碎石/裂缝），不含任何植被
   */
  mode?: 'ground' | 'road';
  /** 细节开始淡出的距离（米） */
  fadeNear?: number;
  /** 细节完全消失的距离（米） */
  fadeFar?: number;
  /**
   * 室内不积雪（默认 false）。
   *
   * 建筑**没有独立地板网格** —— 走进去踩到的就是这块地形。
   * 于是冬天进教堂会看到"屋里一片雪原"（墙、屋顶都在挡，
   * 唯独地面还在按室外逻辑积雪）。开启后按 footprint 剔除积雪，
   * 与雨雪的室内遮挡用同一份 `buildingOccluders` 数据。
   *
   * 只对 ground 模式有意义：路面不会穿进建筑内部。
   */
  hideIndoors?: boolean;
}

/** 地面着色器的外部控制句柄（季节积雪 / 雨天湿地面走这里）。 */
export interface GroundShaderHandle {
  /**
   * 设置积雪覆盖 0~1。
   *
   * 纯 uniform 写入，不重建材质、不重新编译 —— 切季是即时的。
   * 雪是**叠在反照率之上**的一层，与五层地表混合、落叶层、
   * 距离淡出都无关：远景（>130m）没有程序化细节，但一样要白。
   */
  setSnow(amount: number): void;
  /**
   * 设置地面湿润度 0~1（雨天积水与反光）。
   *
   * 与雪**互斥**：雪量上去时这里会被上层乘成 0（雪盖住了地面），
   * 所以两个通道不会在同一个像素上打架。
   */
  setWetness(amount: number): void;
  /**
   * 推进涟漪时间（秒）。
   *
   * 用**视觉时钟**（`freezeClock` 会让它停住）：
   * 验收脚本做"开/关积水"的差分时必须让水面静止，否则涟漪本身
   * 就会贡献几百个变化像素，把结论搅浑。
   */
  setWetTime(seconds: number): void;
  /**
   * 天空反射用的两个色（地平线 / 中天，线性）。
   *
   * 为什么需要两个：只给一个色时整个水面是**同一个亮度**，
   * 远看就是一块白斑（实拍被当成残雪）。真实水面的反射方向随视角变化 ——
   * 俯视反射中天（暗蓝）、掠射反射地平线（亮）。
   * 两个色按反射向量 y 插值，才有"近黑远亮"的水面梯度。
   */
  setSkyTint(horizon: readonly [number, number, number], mid: readonly [number, number, number]): void;
}

/**
 * 把全程序化地面着色挂到标准材质上。
 *
 * 与 「envDetail.ts」 的区别：
 * - 「envDetail」 是"在贴图上叠噪声"，用于保留贴图的场合
 * - 本函数是**完全替换反照率**，不读贴图（用户明确说贴图可以不用）
 */
export function applyGroundShader(
  material: THREE.MeshStandardMaterial,
  options: GroundShaderOptions = {},
): GroundShaderHandle {
  const mode = options.mode ?? 'ground';
  const fadeNear = options.fadeNear ?? 30;
  const fadeFar = options.fadeFar ?? 90;

  /**
   * 雪量 uniform 在**材质编译之前**就创建。
   *
   * 若放进 onBeforeCompile 里创建，玩家在首帧渲染前切到冬天就会落空
   * （材质还不知道自己要下雪）。放在这里，`shader.uniforms` 直接引用
   * 同一个对象，编译前后写值都有效。
   */
  const snowUniform = { value: 0 };
  /** 湿地面：湿润度 / 涟漪时间 / 被反射的天空色 */
  const wetUniform = { value: 0 };
  const wetTimeUniform = { value: 0 };
  const wetSkyUniform = { value: new THREE.Vector3(0.6, 0.68, 0.8) };
  const wetSkyTopUniform = { value: new THREE.Vector3(0.2, 0.3, 0.5) };

  /**
   * 室内不积雪。
   *
   * 遮挡表只在需要时构建（路面材质不需要），shader 片段同理：
   * `hideIndoors` 为假时源码里根本没有 uOccluder 声明与循环，
   * 不会白白多出 16 次比较。
   */
  const occluders = options.hideIndoors ? buildBuildingOccluders() : null;
  const indoorMaskGLSL = occluders ? OCCLUDER_GLSL : '';
  /**
   * 室内判定**每个片元只算一次**，雪与积水共用。
   *
   * 分开写会变成两轮 16 次盒体比较（雪一轮、积水一轮）。而且这两个通道
   * 必须用同一个判据，否则会出现"室内雪没了但地上一滩水"的半修状态 ——
   * 用户上一轮反馈的就是室内下雪，这一轮如果把积水漏掉，
   * 同一个 bug 会以另一种形态回来。
   */
  const indoorMaskExpr = occluders
    ? /* glsl */ `/// 室内（footprint 内且低于屋顶）—— 地面就在里面，雨雪都进不来
          float indoorK = insideBuilding(vGroundWorld) ? 1.0 : 0.0;`
    : /* glsl */ `float indoorK = 0.0;`;

  /**
   * 按模式选择着色函数与 GLSL 主体。
   *
   * 两个模式的差异只在"用什么函数算 albedo/rough/normal"，
   * 注入点的骨架（varying、中转量、三个 replace）完全共用 ——
   * 所以只在这里分叉一次，而不是复制两份 onBeforeCompile。
   */
  const shadeLib = mode === 'road' ? ROAD_SHADER_GLSL : GROUND_SHADER_GLSL;
  const shadeCall =
    mode === 'road'
      ? /* glsl */ `
            // 路缘内缩量由 levelLayout.ROAD_BANDS 生成（见 fpsRoadInset）
            float roadInset = fpsRoadInset(vGroundWorld.xz);
            fpsRoadShade(vGroundWorld, V, normalize(vGroundNormalW), fViewDist,
                         roadInset, alb, rgh, nrm);`
      : /* glsl */ `
            fpsGroundShade(vGroundWorld, V, normalize(vGroundNormalW), fViewDist, alb, rgh, nrm);`;

  /**
   * 积水阈值（按模式）。
   *
   * 草地和路面的持水能力完全不同：路面是夯实的、水排不掉 → 成片积水；
   * 草地会渗，只在低洼处积一小片。若两边用同一个阈值，
   * 暴雨时草地上会出现大片镜面 —— 那不是草，是一地白斑（实拍被当成雪）。
   *
   * ## 阈值不是"调到手感合适"，要对着噪声分布算
   *
   * pn = 0.6*noise(0.26) + 0.4*noise(0.93)，均值 0.5、标准差约 0.16。
   * 第一版路面给 0.46~0.60：均值处 smoothstep 只有 0.08，意味着**一条雨中的
   * 马路几乎不积水** —— 而积水恰恰是最该出现在路面上的（夯实、排不掉）。
   * 实拍排查时把 puddle 画成红色才看清：红全在草地路肩上，路面是灰的。
   *
   * 现在路面给 0.34~0.54：均值处 0.78，pn 偏低的区域才露干路面，
   * 于是整条路是"大片水面 + 几块干斑"，正是暴雨里马路的样子。
   * 草地反而抬到 0.62~0.78（只积在最低洼处），因为草根会把水吸走。
   */
  const puddleExpr =
    mode === 'road'
      ? 'smoothstep(0.34, 0.54, pn) * flatness * uWet'
      : 'smoothstep(0.62, 0.78, pn) * flatness * uWet';

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnow = snowUniform;
    shader.uniforms.uWet = wetUniform;
    shader.uniforms.uWetTime = wetTimeUniform;
    shader.uniforms.uWetSky = wetSkyUniform;
    shader.uniforms.uWetSkyTop = wetSkyTopUniform;
    if (occluders) {
      shader.uniforms.uOccluder = { value: occluders.boxes };
      shader.uniforms.uOccluderTop = { value: occluders.tops };
    }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vGroundWorld;
        varying vec3 vGroundNormalW;`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        vGroundWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        // 世界空间法线：地面是旋转过的平面，几何法线在物体空间是 +Z，
        // 直接拿 normal 会得到"朝上"之外的结果，必须过 normalMatrix 再转世界。
        vGroundNormalW = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vGroundWorld;
        varying vec3 vGroundNormalW;
        /**
         * 三段注入之间的中转量。
         *
         * 必须是**片元级全局变量**而不是局部变量：color_fragment、
         * roughnessmap_fragment、normal_fragment_maps 是三段独立的
         * 顶层语句块，块内声明的变量出了块就没了。
         * 声明必须放在所有使用点之前，所以统一挂在 common 上。
         */
        float gEnvRough = 0.9;
        vec3 gEnvNormal = vec3(0.0, 1.0, 0.0);
        float gEnvHasDetail = 0.0;
        /** 季节积雪 0~1（由 SceneManager.setSeason 写入） */
        uniform float uSnow;
        /** 雨天湿地：湿润度 / 涟漪时间 / 被反射的天空色 */
        uniform float uWet;
        uniform float uWetTime;
        uniform vec3 uWetSky;
        uniform vec3 uWetSkyTop;
        /**
         * 湿地通道的片元级中转量。
         *
         * 与 gEnvRough 同理必须挂在全局：积水的高光补光在
         * dithering_fragment（最后一段）才加，而它算在
         * color_fragment 里 —— 中间隔着 roughness/normal 两段注入，
         * 局部变量活不过去。
         */
        float gWetPuddle = 0.0;
        /** 水面波脊 −1.7~1.7（有符号：峰亮谷暗，在 dithering 里直接加） */
        float gWetCrest = 0.0;
        /** 落点闪光 0~1.2（水花溅起的一瞬，恒为正） */
        float gWetSparkle = 0.0;
        ${indoorMaskGLSL}
        ${NOISE_GLSL}
        ${RAIN_RIPPLE_GLSL}
        ${ROAD_LAYOUT_GLSL}
        ${TRAIL_LAYOUT_GLSL}
        ${shadeLib}`,
      )
      /**
       * 反照率整段替换。
       *
       * 注意顺序：「color_fragment」 之后 「diffuseColor」 已经是 color × map。
       * 我们要"不用贴图"，所以**直接赋值**而不是乘 ——
       * 如果写成 「*=」 就会把贴图也算进去，等于没去掉贴图。
       */
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          /**
           * 细节淡出。
           *
           * 远处（>fadeFar）直接用材质的 color 兜底，而不是继续算：
           * 这套着色约 25 次噪声采样/像素，在 72m 外那些像素只占几个像素面积，
           * 全额计算纯属浪费；更关键的是高频噪声在远处会产生"爬雪花"。
           */
          /**
           * 视距必须在**片元**里算，不能在顶点里算完插值过来。
           *
           * 顶点方案只在网格足够密时成立：地形是 160x160 段（0.75m 一格）没问题，
           * 但路面是 PlaneGeometry(w, d) —— **只有 4 个顶点**的长条。一条 40m 长的
           * 路段，插值出来的"距离"在整个表面上都是 20~30m，而那片像素其实离相机
           * 只有 2m。后果是路面永远拿不到近场效果：雨点涟漪的 26m 淡出闸门恒为 0，
           * 整段水花代码一次都没执行（排查了两轮才定位到，用"把湿地块涂洋红"
           * 确认块本身在跑，再逐项排查闸门）。
           */
          float fViewDist = distance(vGroundWorld, cameraPosition);

          float detailFade = smoothstep(${fadeFar.toFixed(1)}, ${fadeNear.toFixed(1)}, fViewDist);

          if (detailFade > 0.004) {
            vec3 V = normalize(cameraPosition - vGroundWorld);
            vec3 alb; float rgh; vec3 nrm;
            ${shadeCall}

            // 远处淡出回材质本色（避免"远端突然换了一套配色"）
            diffuseColor.rgb = mix(diffuseColor.rgb, alb, detailFade);

            gEnvRough = rgh;
            gEnvNormal = normalize(mix(normalize(vGroundNormalW), nrm, detailFade));
            gEnvHasDetail = 1.0;
          } else {
            gEnvHasDetail = 0.0;
          }

          /**
           * ---- 季节积雪 ----
           *
           * 刻意放在 detailFade 判断**之外**：远处地面没有程序化细节
           * （只显示材质兜底色），但雪必须一起白 —— 否则中景会出现
           * 一条"近处白、远处绿"的硬接缝，比不下雪还假。
           *
           * 三层调制：
           * 1. 坡度 —— 陡坡挂不住雪（山丘侧壁会露出草/岩）；
           * 2. 双频噪声 —— 雪被风吹成厚薄斑块，不是一整块白布；
           * 3. 亮色也在两档之间随噪声插值 —— 迎光的雪面更亮，
           *    背风处略暗（单色白会像塑料）。
           *
           * 雪的反照率给 0.52~0.88 线性：真实新雪约 0.8，但我们的太阳
           * 是暖调且曝光有上限，直接给 0.9 会整屏过曝、丢失颗粒边界。
           */
          ${indoorMaskExpr}

          if (uSnow > 0.001) {
            vec3 nW = normalize(vGroundNormalW);
            float slopeK = smoothstep(0.55, 0.92, nW.y);
            float pn = fpsNoise2(vGroundWorld.xz * 0.33) * 0.62
                     + fpsNoise2(vGroundWorld.xz * 1.65) * 0.38;
            float cover = uSnow * slopeK * mix(0.70, 1.0, smoothstep(0.28, 0.66, pn));
            /// 室内地板不积雪（沿用同一份 indoorK）
            cover *= 1.0 - indoorK;
            vec3 snowAlb = mix(
              vec3(0.515, 0.555, 0.615),
              vec3(0.800, 0.830, 0.880),
              smoothstep(0.18, 0.80, pn)
            );
            diffuseColor.rgb = mix(diffuseColor.rgb, snowAlb, cover);
            /// 雪面比土地/草地都光滑（微晶表层），但仍是漫反射为主
            gEnvRough = mix(gEnvRough, 0.62, cover);
            gEnvHasDetail = 1.0;
          }

          /**
           * ---- 雨天湿地与积水（用户："下雨的时候地面有积水，有反光"）----
           *
           * 移植思路来自参考项目 track_ground.js 的积水段（第 780~850 行）：
           * 1. **水膜压暗**：湿反照率约为干的 0.6 —— 水把入射光折射进表层，
           *    漫反射被吸收掉一部分，这是"湿了会变黑"的物理原因；
           * 2. **积水遮罩**：低频噪声 + 只认平缓地面（陡坡存不住水）；
           * 3. **粗糙度下探到 0.035**：让 scene.environment 的 IBL 变成近镜面反射
           *    —— 这一步是真的"反光"，天空会在水面上出现，而且随视角移动；
           * 4. **雨点涟漪**：静态镜面太假，用哈希格环做落点水花（见
           *    RAIN_RIPPLE_GLSL 的注释，第一版用噪声被用户判为"没有水花"）；
           * 5. 掠射角的菲涅尔天空补光（在 dithering_fragment 里加，
           *    见下方 gWetPuddle）。
           *
           * 与雪的关系：uWet 由上层按 (1 - snowCover) 预乘过，
           * 所以雪地和湿地永远不会同时生效（雪盖住地面就没有水面）。
           */
          if (uWet > 0.001) {
            vec3 nW = normalize(vGroundNormalW);
            /// 只有平缓处积水：0.55 以下（约 33° 坡）存不住水
            float flatness = smoothstep(0.55, 0.92, nW.y);
            float pn = fpsNoise2(vGroundWorld.xz * 0.26) * 0.60
                     + fpsNoise2(vGroundWorld.xz * 0.93) * 0.40;
            /// 阈值按模式分（路面成片、草地只积在低洼），见 puddleExpr 的注释
            /**
             * 室内没有积水也没有涟漪：雨打在屋顶上，屋里地面是干的。
             *
             * 两个都要乘 —— 只压 puddle 的话，室内地面仍会因为 damp
             * 变暗变光滑（像刚拖过地），而雪和雨都已经"进不来"了，
             * 只有地面是湿的会很违和。
             */
            float puddle = ${puddleExpr} * (1.0 - indoorK);
            /// 湿（不积水）的程度：地面整体都潮，只是没有水面
            float damp = uWet * mix(0.42, 1.0, flatness) * (1.0 - indoorK);
            diffuseColor.rgb *= mix(1.0, 0.62, damp);

            if (puddle > 0.01) {
              /// 水底：吸光的深灰蓝（不是纯黑，纯黑在暗环境里跟阴影糊在一起）
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.038, 0.045, 0.050), puddle * 0.90);

              /**
               * 雨点涟漪。
               *
               * 只有**积水**才起水花：湿但没积水的路面只有水膜，雨点砸上去
               * 溅不起来（那是"潮"，不是"泡在水里"）。所以这里乘 puddle，
               * 不乘 damp —— 乘 damp 会让整片湿路都在抖。
               *
               * 时间用 uWetTime（视觉时钟），冻结时钟时涟漪必须静止，
               * 否则验收脚本的"开/关积水"差分会被涟漪本身污染。
               */
              vec4 rip = fpsRainRipples(vGroundWorld.xz, uWetTime, fViewDist);
              gEnvNormal = normalize(gEnvNormal + vec3(rip.x, 0.0, rip.y) * puddle);
              gWetCrest = rip.z * puddle;
              gWetSparkle = rip.w * puddle;

              gEnvRough = mix(gEnvRough, 0.035, puddle);
              gWetPuddle = puddle;
            } else {
              /// 只是潮：整片更光滑一点，但还不至于照出天空
              gEnvRough = mix(gEnvRough, gEnvRough * 0.62, damp);
            }
            gEnvHasDetail = 1.0;
          }
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
        if (gEnvHasDetail > 0.5) roughnessFactor = clamp(gEnvRough, 0.04, 1.0);`,
      )
      /**
       * 法线替换。
       *
       * 「gEnvNormal」 是**世界空间**，而这里的 「normal」 是视图空间。
       * 用 viewMatrix 转一下即可 —— 只取旋转部分（w=0），
       * 平移量不会影响方向。
       */
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        if (gEnvHasDetail > 0.5) {
          normal = normalize((viewMatrix * vec4(gEnvNormal, 0.0)).xyz);
        }`,
      )
      /**
       * 积水的水面高光。
       *
       * ## 为什么是"混合"而不是"叠加"（这一步踩过）
       *
       * 第一版写成 `+= sky * (0.05 + 0.55 * fres) * puddle`，实拍出来的
       * 亮部**像一块块残雪**：地面本身被压得很暗（湿反照率 0.58 倍），
       * 再往上加 0.4 的线性亮度，反差接近十倍，ACES 之后直接推到
       * 接近纯白 —— 形状又是噪声斑块，眼睛立刻读成"雪"。
       *
       * 改成 mix 之后有两个天然的好处：
       * 1. **结果不会超过天空亮度** —— 水面反射的上限就是天空，物理上对；
       * 2. 近处（俯角大）fres 小 → 水面偏暗、看得见水底的深色；
       *    远处（掠射）fres 大 → 整片变成天空色。这正是真实水面的
       *    "近黑远亮"，也是"一眼认出这是水而不是雪"的关键特征。
       *
       * 水的反射率不完全是菲涅尔（还有水底散射），所以权重给一个
       * 0.30 的底：即便正面俯视，水面也有三成天光。
       */
      .replace(
        '#include <dithering_fragment>',
        /* glsl */ `#include <dithering_fragment>
        if (gWetPuddle > 0.01) {
          vec3 vWet = normalize(cameraPosition - vGroundWorld);
          /// 法线带涟漪微扰：完全平的水面反射是一块纯色，加起伏才有碎光
          vec3 nWet = normalize(gEnvNormal);
          float ndv = clamp(dot(nWet, vWet), 0.0, 1.0);
          float wetFres = pow(1.0 - ndv, 4.0);
          /**
           * 反射方向决定看到天空的哪一段：俯视（R 朝上）→ 中天（暗蓝）；
           * 掠射（R 贴地平线）→ 地平线（亮）。这一步是"水"与"白斑"的分界线，
           * 少了它整个水面同亮度，眼睛立刻读成雪/漆。
           */
          vec3 R = reflect(-vWet, nWet);
          vec3 skyRefl = mix(uWetSky, uWetSkyTop, smoothstep(0.05, 0.62, clamp(R.y, 0.0, 1.0)));
          /**
           * 云影。
           *
           * 只有一个"平均天空色"时，积水在掠射角会变成一片**均匀的白**
           * ——实拍看起来像铺了一地白漆/残雪。真实水面照出的是带云的天，
           * 亮暗斑驳。把反射方向投影成"天空 uv"取一次低频噪声，
           * 得到的就是随视角滑动的云影，几乎不花钱。
           */
          float skyUv = 1.6 / max(0.30, R.y + 0.40);
          float cloudK = fpsNoise2(R.xz * skyUv + vec2(3.1, 7.7));
          skyRefl *= 0.70 + 0.42 * cloudK;
          /// 水底：极暗的蓝绿（俯视时看得见，掠射时被天空盖住）
          vec3 waterBody = vec3(0.034, 0.043, 0.047);
          vec3 reflCol = mix(waterBody, skyRefl, 0.28 + 0.60 * wetFres);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, reflCol, gWetPuddle * (0.50 + 0.34 * wetFres));

          /**
           * 水花碎光。
           *
           * 涟漪的环顶把天光**反到眼睛里**那一瞬是"白色小亮点"，
           * 这是"雨在水面上"最直接的证据 —— 只有法线扰动没有亮度的话，
           * 环看起来像水在呼吸，不像有东西在砸。
           *
           * 之所以能在这里直接加：dithering_fragment 已经过了
           * tone mapping 与色彩空间转换（见 meshphysical 的片元尾部顺序），
           * gl_FragColor 此刻是 0~1 的显示值，加一个 0.05~0.15 就是
           * "亮 13~38 级"，正好是小亮点而不是过曝块。
           *
           * 幅度必须随 wetFres 走：正面俯视时水面本来就在反射中天（暗），
           * 一个恒定亮度的点会像贴在玻璃上的贴纸。
           */
          /**
           * 波脊分两笔写：峰抬亮、谷压暗，但**幅度不对称**（亮 0.46 / 暗 0.29）。
           *
           * 对称写会让整片水面看起来像刻上去的黑白线条（实拍第一版就是这样，
           * 因为水面本来就暗，再往下压 0.2 就顶到底了，谷变成一条纯黑色描边）。
           * 真实水面的波谷只是"反射方向偏了一点"，不会比水体本身黑多少。
           */
          float crestK = 0.46 + 0.26 * wetFres;
          gl_FragColor.rgb += vec3(0.62, 0.72, 0.88) * max(gWetCrest, 0.0) * crestK;
          gl_FragColor.rgb *= 1.0 - clamp(-gWetCrest, 0.0, 1.0) * crestK * 0.62;
          gl_FragColor.rgb += vec3(0.86, 0.92, 1.00) * gWetSparkle * (0.12 + 0.16 * wetFres);
        }`,
      );
  };

  /**
   * 独立的 program cache key。
   *
   * 必须与 envDetail 的 key 不同，否则两者会串用同一份编译产物。
   * 这里用 fade 参数区分就够：全项目只有地面用本函数。
   */
  material.customProgramCacheKey = () =>
    `groundShader-${mode}-${fadeNear}-${fadeFar}-${occluders ? 'in' : 'out'}`;
  material.needsUpdate = true;

  return {
    setSnow(amount: number): void {
      snowUniform.value = Math.min(1, Math.max(0, amount));
    },
    setWetness(amount: number): void {
      wetUniform.value = Math.min(1, Math.max(0, amount));
    },
    setWetTime(seconds: number): void {
      /// 取模防止长时间运行后浮点精度掉到"涟漪卡住"
      wetTimeUniform.value = seconds % 3600;
    },
    setSkyTint(horizon: readonly [number, number, number], mid: readonly [number, number, number]): void {
      wetSkyUniform.value.set(horizon[0], horizon[1], horizon[2]);
      wetSkyTopUniform.value.set(mid[0], mid[1], mid[2]);
    },
  };
}