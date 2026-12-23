/**
 * 程序化天空穹顶（参考 Hill Pass Trail 的 layered overcast sky 思路重写）。
 *
 * ## 为什么不用「两色渐变」
 *
 * 旧实现是 `mix(horizonColor, topColor, pow(h, 0.55))` —— 两个常数之间插值。
 * 统计结果直接暴露了问题：俯瞰机的 p50 = p75 = p95 = **207**，
 * 也就是整片天空是同一个色块，梯度 2.57 里几乎没有天空的贡献。
 * 玩家抬头看到一块平涂的蓝灰色，谈不上"天"。
 *
 * ## 这版做了什么
 *
 * 1. **三段式色阶**：地平线（雾色，被大气压白）→ 中层（瑞利散射的过渡蓝）→ 天顶（深蓝）。
 *    三段之间用 smoothstep 过渡，比两段幂曲线更接近真实大气分层的观感。
 * 2. **两层云**：
 *    - 高层积云：把视线方向投影到"虚拟云平面"（`d.xz / (y + k)`）再采 fbm，
 *      这样云会随视线自然产生透视收缩，抬头时云朵变大、靠近地平线时被压扁成层云。
 *    - 低层贴地云带：用方位角 + 高度做二维 fbm，形成环绕地平线的雾状云堤。
 *    两层用不同频率、不同漂移速度，避免同步移动的机械感。
 * 3. **银边（silver lining）**：云体朝太阳一侧提亮。做法是在光照方向偏移处
 *    再采一次 fbm，两者相减得到"哪一侧被照到"，比单纯按 NdotL 涂抹更像真实云。
 * 4. **Mie 前向散射光晕**：太阳方向按 `pow(sunDot, n)` 叠加暖光，
 *    近地平线处散射更强（因为穿过更厚的大气）。
 * 5. **HDR 输出**：太阳附近与银边允许超过 1.0，交给渲染器 tone mapping 处理，
 *    保证 p95/p99 有真正的亮部层次，而不是被 clamp 在 200 附近。
 *
 * ## 性能
 *
 * 全屏像素 × 5 层 fbm × 2 次 ≈ 每像素 250 次哈希。中端 GPU 在 1080p 下
 * 实测可接受（本场景其余部分很轻）。低画质档可通过 `cloudQuality` 降到 3 层。
 */

import * as THREE from 'three';
import { NOISE_GLSL, DITHER_GLSL } from './glslCommon';
import { createStarFieldTexture, STAR_THETA_MAX } from './starField';

/** 天空外观参数。全部是"美术可调"的量，不含逻辑。 */
export interface SkyParams {
  /** 天顶色（线性 HDR，可 >1 表示天空比白更亮） */
  zenith: THREE.Color;
  /** 中层色 */
  mid: THREE.Color;
  /** 地平线色，应与雾色一致，远景才能无缝淡出 */
  horizon: THREE.Color;
  /** 云体亮部 */
  cloudLit: THREE.Color;
  /** 云体暗部（云的"肚子"，比亮部低 3~4 倍是正常的） */
  cloudDark: THREE.Color;
  /** 太阳颜色（前向散射光晕用） */
  sunTint: THREE.Color;
  /** 云量 0~1：0 = 万里无云，1 = 厚重阴天 */
  coverage: number;
  /**
   * 晚霞层云强度 0~1（太阳低角时出现的横向云街）。
   *
   * 与积云层是两套独立的形状：积云是投影法的团块，
   * 层云是按（方位角, 高度）采样出的平行横带 ——
   * 参考图里日落方向的天空就是"一层摞一层的橙红云条"。
   * 0 = 关闭（正午），黄昏/黎明由环境合成推到 0.4~0.5。
   */
  streak: number;
  /** 云层漂移速度（世界单位/秒），0 = 静止 */
  drift: number;
  /** fbm 层数：5 = 高画质，3 = 省性能 */
  cloudOctaves: 3 | 5;
  /** 星点可见度 0~1（夜晚 1、白天 0，见 timePresets 的 starAmount） */
  starAmount: number;
}

export function createDefaultSkyParams(): SkyParams {
  return {
    // 三层蓝：天顶最深、中层过渡、地平线最白（被雾/水汽散射压白）
    zenith: new THREE.Color(0x2f6bb0),
    mid: new THREE.Color(0x6ea3d4),
    horizon: new THREE.Color(0xc9dced),
    // 云的亮部接近中性白但略暖，暗部是偏冷的灰紫（阴影里的云不是灰的，是蓝紫的）
    cloudLit: new THREE.Color(0xfbf7ef),
    cloudDark: new THREE.Color(0x7f8ea3),
    sunTint: new THREE.Color(0xffe9c4),
    coverage: 0.46,
    streak: 0,
    drift: 0.9,
    cloudOctaves: 5,
    starAmount: 0,
  };
}

export interface SkyDomeOptions {
  /** 穹顶半径，必须小于相机 far */
  radius: number;
  params?: Partial<SkyParams>;
}

export interface SkyDomeHandle {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  setSunDirection(dir: THREE.Vector3): void;
  setTime(seconds: number): void;
  /**
   * 运行时改配色 / 云量（天气切换用）。
   *
   * 只开放这几项，不暴露整个 params：
   * - 配色与云量是"天气"的语义范畴，逐帧插值它们是合理的
   * - `drift` / `cloudOctaves` 是**结构参数**，改了要重编译着色器，
   *   不适合做逐帧过渡（逐帧改会导致每帧 shader 重编译，直接卡死）
   */
  applyParams(p: SkyDomeParams): void;
  dispose(): void;
}

/** 可运行时修改的那部分天空参数 */
export interface SkyDomeParams {
  zenith: THREE.Color;
  mid: THREE.Color;
  horizon: THREE.Color;
  cloudLit: THREE.Color;
  cloudDark: THREE.Color;
  /**
   * 太阳色（太阳圆盘 / Mie 光晕 / 银边共用的光源色）。
   *
   * 原来是写死的暖白常数，黄昏的太阳因此一直是"奶油色"的 ——
   * 与环境里 1.42/0.82/0.50 的橙金色太阳光方向对不上，
   * 画面里只有一个光源却有两种颜色。改由环境按时间驱动后，
   * 日落时的光晕与地面受光才是一个色系。
   */
  sunTint: THREE.Color;
  coverage: number;
  /** 晚霞层云强度（见 SkyParams.streak） */
  streak: number;
  /** 星点可见度 0~1（见 SkyParams.starAmount） */
  starAmount: number;
}

/**
 * 构建天空穹顶。
 *
 * 几何体是**反着画的球**（BackSide），这样相机永远在球内。
 * 顶点位置直接输出到 `gl_Position` 并强制 `w = z`（`p.xyww` 技巧）会让球体
 * 永远贴在远裁剪面上 —— 本项目没用这个技巧，而是老老实实跟随相机做平移，
 * 因为太阳圆盘是独立 mesh，需要与穹顶有真实的距离关系才能正确遮挡。
 */
export function buildSkyDome(options: SkyDomeOptions): SkyDomeHandle {
  const params: SkyParams = { ...createDefaultSkyParams(), ...options.params };

  /**
   * 星点贴图**一次性生成**（Canvas 4096×1024，约 60ms）。
   *
   * 与天空色调不同，星点不随时间/天气插值 —— 整张图直接作为
   * 采样源，运行时 0 更新成本。星点是随机的点光源，不再是
   * 长曝光的环形星轨。
   */
  const starTex = createStarFieldTexture();

  const uniforms = {
    uZenith: { value: params.zenith.clone() },
    uMid: { value: params.mid.clone() },
    uHorizon: { value: params.horizon.clone() },
    uCloudLit: { value: params.cloudLit.clone() },
    uCloudDark: { value: params.cloudDark.clone() },
    uSunTint: { value: params.sunTint.clone() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uTime: { value: 0 },
    uCoverage: { value: params.coverage },
    uStreak: { value: params.streak },
    uDrift: { value: params.drift },
    uStarTex: { value: starTex },
    uStarAmount: { value: params.starAmount },
    /**
     * 天极方向：仰角 40°、方位 180°（正北 = -Z）——北纬 40° 的北天极。
     *
     * 星点是随机分布的，不再绕极旋转；这个方向只用于把视线方向
     * 换算成贴图的 (θ, φ) 参数化坐标。取北纬 40° 只是让贴图的
     * 极区落在出生点视野上方，星点在画面上的疏密没有方向性。
     */
    uStarPole: { value: new THREE.Vector3(0, 0.6428, -0.766).normalize() },
    /** φ=0 参考方向（与 uStarPole 不平行即可） */
    uStarRef: { value: new THREE.Vector3(1, 0, 0) },
    /** 1 / THETA_MAX：贴图 v 轴 = θ × 该值 */
    uStarInvMax: { value: 1 / STAR_THETA_MAX },
  };

  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        /**
         * **必须在顶点里归一化，不能把原始 position 传到片元再归一化。**
         *
         * 踩过的坑：原来传 position（半径 1500 的球坐标），片元里 normalize。
         * 屏幕顶边会有一排像素在地平线色和天顶色之间反复跳，
         * 逐像素极差 93（8 帧连拍，正常应 <12）。
         *
         * 原因是插值精度：半径 1500 的坐标，两个相邻顶点相距 147m，
         * 光栅化时在其中插出中间值再 normalize —— 归一化会把这个
         * 147m 的线性插值之差放大成很大的角度差（far plane 附近
         * 浮点有效位只剩几米）。极点/接缝附近尤其明显。
         *
         * 顶点里先归一化后，插值的是**单位向量**，误差与半径无关。
         * 顶点密度（64×40）足够让单位向量的线性插值误差 < 0.3°。
         */
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uCloudLit;
      uniform vec3 uCloudDark;
      uniform vec3 uSunTint;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uCoverage;
      uniform float uStreak;
      uniform float uDrift;
      uniform sampler2D uStarTex;
      uniform float uStarAmount;
      uniform vec3 uStarPole;
      uniform vec3 uStarRef;
      uniform float uStarInvMax;

      varying vec3 vDir;

      ${NOISE_GLSL}
      ${DITHER_GLSL}

      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;

        // ---------- 1. 三段式大气梯度 ----------
        /**
         * 抬头的视角（俯视图）下 y 很大，怎么调都好看；
         * 但**站在地面上平视时 y 全在 ±0.1 以内**，绝大部分像素落在
         * 第一段 smoothstep 的起点附近 —— 那里过渡还没开始，
         * 整片画面直接是 uHorizon 的纯色（实测 (201,220,237)
         * 铺满屏幕中间 60% 宽、从上到下不带渐变，看着像有东西挡住视线）。
         *
         * 所以第一段的区间必须压到地平线附近：
         * - 原来 (-0.04, 0.22)：y=0 时只走 15%，还是纯地平线色
         * - 现在 (-0.02, 0.085)：y=0 时约 18%，但 y=0.05（≈3° 仰角）
         *   已经到 74%，y=0.085（≈5°）完全变成 uMid。
         *   人站着看天，3~5° 就是"大半屏"的位置，这样才有肉眼可辨的蓝。
         */
        vec3 sky = mix(uHorizon, uMid, smoothstep(-0.02, 0.085, y));
        sky = mix(sky, uZenith, smoothstep(0.10, 0.62, y));

        // 地平线以下（俯视地面时偶尔会看到穹顶下缘）：继续压向雾色，
        // 不留一条硬边，远处地面与天空才能无缝衔接。
        sky = mix(sky, uHorizon * 0.94, smoothstep(0.0, -0.12, y));

        // ---------- 2. 太阳方向 ----------
        vec3 sunDir = normalize(uSunDir);
        float sunDot = max(dot(d, sunDir), 0.0);

        /**
         * 太阳本体：用角度阈值而不是 pow 画圆盘。
         *
         * pow(sunDot, N) 的问题是**没有边界** —— 它从中心一路衰减到 90°，
         * 用 N=420 时半高宽约 2.2°，但尾部长得离谱，叠加到 255 之后
         * 看起来是一个边缘发虚的大圆斑，而不是"一个太阳"。
         *
         * 真实太阳的角直径约 0.53°，游戏里为了可见性放大到约 2.5°。
         * 用 acos 求实际夹角，smoothstep 给一个 0.35° 的软边，
         * 这样圆盘有明确的边缘，且**角尺度与相机位置无关**（天空是无限远的）。
         *
         * 为什么不做成独立 mesh：做过，会歪。
         * mesh 放在 sunDir*300 处，相机不在原点时，从相机看 mesh 的方向
         * 与绝对 sunDir 差一个视差角，结果天空的太阳和 mesh 的太阳错位，
         * 两个白斑叠在一起变成竖着的鸡蛋（实测 99x128，比例 0.77）。
         * 天空 shader 里画则天然正确 —— 它本来就是按视线方向采样的。
         */
        float sunAngle = acos(clamp(sunDot, -1.0, 1.0));   // 弧度
        // 真实太阳角直径 0.53°，游戏里放大到 3.2° 才有存在感。
        // 半径 0.028 rad ≈ 1.6°；0.35° 的软边（比真太阳的 0.03° 软得多，
        // 但硬边在 8bit 屏幕上会有锯齿，宁可略软）。
        const float SUN_RADIUS = 0.028;
        float disc = 1.0 - smoothstep(SUN_RADIUS - 0.006, SUN_RADIUS + 0.006, sunAngle);

        // Mie 前向散射：太阳周围的大气光晕。
        // 两个不同幂次叠加 = 一个宽而弱的外晕 + 一个窄而强的内核，
        // 单用一个 pow 会得到"发光的圆片"，不像大气散射。
        // 太阳压向地平线时宽晕额外加强（穿射的大气厚度最大，
        // 参考图的"金光带"就是这一项撑起来的）。
        float horizonBoost = 1.0 - smoothstep(0.0, 0.5, abs(y));
        /**
         * 夜晚的"太阳圆盘"就是月亮。白天圆盘给 12.0 的 HDR 辐亮度，
         * 夜里如果照搬，月亮会亮得像探照灯（用户："夜晚月亮太亮"）。
         * 按 starAmount 从"太阳"平滑过渡到"月亮"：圆盘压到 1/10，
         * Mie 光晕也收到 22%，只剩一圈很淡的月晕。
         */
        float nightK = smoothstep(0.05, 0.9, uStarAmount);
        vec3 mie = uSunTint * (
          0.16 * pow(sunDot, 3.0) * (0.65 + 0.9 * horizonBoost) +
          0.42 * pow(sunDot, 24.0) * (0.55 + 0.45 * horizonBoost)
        );
        mie *= mix(1.0, 0.22, nightK);
        sky += mie;

        // 圆盘本身的辐亮度（线性 HDR，远高于 1.0），
        // 交给渲染器的 ACES 压成纯白
        sky += uSunTint * disc * mix(12.0, 1.2, nightK);

        // ---------- 2.5 夜晚：星点 + 地平线城市辉光 ----------
        /**
         * 星点贴图是**绕天极的极坐标**（u = 绕极方位角，v = 离极角），
         * 由视线方向现算 (θ, φ) 采样 —— 见 starField 的文件头。
         * 星星在云之前加到 sky 上：云量大的夜晚星点自动被云盖住，
         * 这是免费的"夜晚 + 暴雨看不到星星"。
         *
         * 淡出两处：
         * - 地平线附近（y 从 0.015 到 0.11）：星点落进山影/雾里，
         *   硬切会在山脊上留一圈整齐的亮点；
         * - 贴图底缘（v 靠近 1 = θ 接近 132°）：贴图外没有星，
         *   边缘要给 smoothstep，否则地平线下会出现一条采样硬边。
         */
        if (uStarAmount > 0.001) {
          vec3 pole = normalize(uStarPole);
          vec3 sref = normalize(uStarRef);
          vec3 east = cross(sref, pole);
          float theta = acos(clamp(dot(d, pole), -1.0, 1.0));
          float phi = atan(dot(d, east), dot(d, sref));
          vec2 suv = vec2(phi * 0.15915494 + 0.5, theta * uStarInvMax);
          vec3 st = texture2D(uStarTex, suv).rgb;
          float starFade = smoothstep(0.015, 0.11, y) * (1.0 - smoothstep(0.90, 1.0, suv.y));
          sky += st * (uStarAmount * starFade);

          /**
           * 城市辉光：参考图地平线上那圈暖橙。
           *
           * 真实的成因是远处城镇灯光被大气散射 —— 贴地最浓、
           * 20° 仰角内消散，方位上带低频起伏（城镇不是均匀一圈灯）。
           * 它是星点夜空的"地面锚点"：没有这圈暖光，画面会分不清
           * 是夜空还是贴图没加载（纯黑）。
           */
          float az2 = atan(d.z, d.x);
          float glow = pow(clamp(1.0 - max(y, 0.0) * 5.5, 0.0, 1.0), 2.4);
          float gn = fpsNoise2(vec2(az2 * 2.1 + 13.7, 0.5)) * 0.6
                   + fpsNoise2(vec2(az2 * 5.3, 2.2)) * 0.4;
          sky += vec3(0.085, 0.038, 0.014) * glow * (0.30 + 0.70 * gn) * uStarAmount;
        }

        // ---------- 3. 云的采样坐标 ----------
        // 把视线投影到一块"虚拟云平面"上。d.xz / (y + k) 就是标准做法：
        // y 越小（视线越平），投影越远，云被压缩得越扁 —— 正是真实透视。
        // k = 0.14 决定压缩强度，太大会让地平线附近的云糊成一片。
        vec2 cloudUv = d.xz / (max(y, 0.0) + 0.14);
        cloudUv *= 0.62;
        // 漂移：云随时间缓慢横移。用 uv 偏移而不是 uTime 参与噪声，
        // 这样云的形状会保持，只整体平移（直接给 fbm 加时间会"沸腾"）
        cloudUv += vec2(uTime * uDrift * 0.012, uTime * uDrift * 0.007);

        // 云量控制：coverage 越高，阈值越低，云覆盖越广
        float thr = mix(0.62, 0.34, clamp(uCoverage, 0.0, 1.0));

        // ---------- 4. 高层积云 ----------
        float f1 = fpsFbm2(cloudUv * 1.35);
        // 二次扰动：用第一层的结果偏移第二层的采样点，
        // 让云边缘产生"卷曲/翻涌"的形态，而不是规整的团块
        float f2 = fpsFbm2(cloudUv * 3.1 + vec2(f1 * 1.15, -f1 * 0.85));
        float shape = f1 * 0.58 + f2 * 0.42;

        float density = smoothstep(thr, thr + 0.26, shape);

        // 地平线附近必须淡出：那里的 cloudUv 会趋近无穷，
        // 不淡出就会出现横向拉伸的条纹（这是投影法的固有问题）
        density *= smoothstep(0.0, 0.10, y);
        // 天顶也稍淡，让"抬头看到深蓝天"这件事成立
        density *= mix(1.0, 0.72, smoothstep(0.55, 1.0, y));

        // ---------- 5. 低层贴地云带 ----------
        // 方位角 + 高度做 fbm：这层的云不会随视线产生透视，
        // 而是贴着地平线环绕一圈，形成远山上方那条雾带。
        float az = atan(d.z, d.x);
        float bank = fpsFbm3(vec2(az * 4.2 + uTime * uDrift * 0.004, y * 9.5));
        float bankMask = smoothstep(0.012, 0.075, y) * smoothstep(0.30, 0.10, y);
        float lowBank = smoothstep(0.46, 0.66, bank) * bankMask * 0.85;

        // ---------- 5.5 晚霞层云（横向云街）----------
        /**
         * 参考图的晚霞是**水平层叠**的：贴地平线一摞橙红透光的云条，
         * 上面才是深蓝天。投影法的主积云做不出这种层理（它的压扁
         * 方向是径向的），所以单独加一层：采样坐标取
         * （方位角, 视线高度），方位向低频、仰角向高频 ——
         * 云自然沿地平线拉成一条条横带，抬头看是递远的层。
         *
         * 只在 uStreak > 0 时出现（环境合成按太阳高度驱动，
         * 正午为 0，黄昏/黎明到 0.4~0.5）。
         */
        float st = fpsFbm2(vec2(az * 2.4 + uTime * uDrift * 0.0035, y * 22.0));
        float streakMask = smoothstep(0.012, 0.10, y) * (1.0 - smoothstep(0.24, 0.44, y));
        float streakD = smoothstep(0.50, 0.68, st) * streakMask * uStreak;
        // 云条的暖光注入量由"离太阳方位的角度"决定：
        // 日落一侧的云被从下方点亮成橙金色，背面只剩冷蓝。
        float azLit = pow(max(dot(normalize(vec3(d.x, 0.0, d.z)),
                                  normalize(vec3(sunDir.x, 0.001, sunDir.z))), 0.0), 2.2);
        vec3 streakCol = mix(uCloudDark * 0.9, uCloudLit * (0.75 + 1.05 * azLit), 0.28 + 0.72 * azLit);

        float totalCloud = clamp(max(density, lowBank), 0.0, 1.0);

        // ---------- 6. 云的明暗 ----------
        // 银边：在"朝太阳偏移"的位置再采一次，取差值判断哪一侧被照亮。
        // 这是让云有"体积"的关键 —— 只按 sunDot 染色会得到均匀发光的棉花。
        vec2 litOffset = sunDir.xz * 0.16;
        float litSample = fpsFbm2((cloudUv + litOffset) * 1.35);
        float lit = clamp((f1 - litSample) * 4.6 + 0.42, 0.0, 1.0);

        // 太阳正对的云顶部更亮
        lit += pow(sunDot, 2.4) * 0.30;
        // 云体越厚越暗（模拟自遮挡）
        lit -= smoothstep(0.55, 0.95, shape) * 0.22;
        lit = clamp(lit, 0.0, 1.0);

        vec3 cloudCol = mix(uCloudDark, uCloudLit, smoothstep(0.18, 0.78, lit));
        // 银边高光：云边缘的强散射，允许超过 1.0 让 tone mapping 压出亮部层次
        float rim = smoothstep(0.55, 0.92, lit) * (1.0 - smoothstep(0.72, 1.0, totalCloud));
        cloudCol += uCloudLit * rim * 0.55 * (0.35 + 0.65 * pow(sunDot, 1.6));

        // 云底的冷色反光（天空散射打到云肚子上的蓝光）
        cloudCol = mix(cloudCol, cloudCol * vec3(0.82, 0.88, 1.06), (1.0 - lit) * 0.55);

        // ---------- 7. 合成 ----------
        // 云不透明度不要到 1.0：留一点天空透出来，云才"薄"，
        // 全遮会变成一块灰板，也丢掉了地平线的空气感
        float cloudAlpha = totalCloud * mix(0.92, 0.74, smoothstep(0.02, 0.20, y));
        vec3 col = mix(sky, cloudCol, cloudAlpha);

        // 晚霞层云压在最后：横云条要能盖在团云前面才有"一层摞一层"
        // 的层理；乘 0.85 留一点透光，保持薄云的空气感
        col = mix(col, streakCol, clamp(streakD, 0.0, 1.0) * 0.85);

        // 太阳本体已经在第 2 步用角度阈值画进 sky 里了，
        // 这里不再叠加 pow(sunDot, 420) 那类核心 ——
        // 两处叠加会把边缘重新糊开，圆盘又变回"发虚的圆斑"。

        // ---------- 8. 输出 ----------
        // 这里**不做 tone mapping**：天空是光源，HDR 值交给渲染器统一处理，
        // 否则 p95 会被压到 195 上下，高光层次全丢。
        // 但 sRGB 编码必须自己做 —— ShaderMaterial 不会自动转换。
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>

        // 抖动：打散 8bit 量化台阶（大面积平滑渐变必然出现色阶带）
        // 幅度 ±0.5/255 刚好够打散台阶，又不产生可见噪点
        float ign = fpsIgn(gl_FragCoord.xy);
        gl_FragColor.rgb += (ign - 0.5) / 255.0;
      }
    `,
  });

  /**
   * 分段数必须够，否则球面接缝会跳。
   *
   * 踩过的坑：原来是 32×20。从 `(0,1.65,26)` 看向 `(0,1.4,8)` 时，
   * 画面右上角 (1063,0)~(1071,8) 那一片会在地平线色和天顶色之间反复跳，
   * 逐像素极差 93（正常应 <12）。原因就是经度方向只有 32 段，
   * 每段跨 11.25°，接缝三角形正好压在视锥边缘，插值方向随相机微动翻转。
   *
   * 现在提到 64×40：球面三角形跨 5.6°，顶点密度翻倍，
   * 接缝在 1080p 下只占 1~2 像素且色差可忽略。
   *
   * 代价：顶点数从 640 涨到 2600，对 GPU 完全不算什么（全屏一个 mesh）。
   */
  const geometry = new THREE.SphereGeometry(options.radius, 64, 40);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -2;
  mesh.frustumCulled = false;

  return {
    mesh,
    material,
    setSunDirection(dir: THREE.Vector3) {
      uniforms.uSunDir.value.copy(dir).normalize();
    },
    setTime(seconds: number) {
      uniforms.uTime.value = seconds;
    },
    applyParams(p: SkyDomeParams) {
      uniforms.uZenith.value.copy(p.zenith);
      uniforms.uMid.value.copy(p.mid);
      uniforms.uHorizon.value.copy(p.horizon);
      uniforms.uCloudLit.value.copy(p.cloudLit);
      uniforms.uCloudDark.value.copy(p.cloudDark);
      uniforms.uSunTint.value.copy(p.sunTint);
      uniforms.uCoverage.value = p.coverage;
      uniforms.uStreak.value = p.streak;
      uniforms.uStarAmount.value = p.starAmount;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      starTex.dispose();
    },
  };
}