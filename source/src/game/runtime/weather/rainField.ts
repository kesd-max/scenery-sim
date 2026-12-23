/**
 * 分层雨（近 / 中 / 远三层 + 落错落的雨幕）。
 *
 * ## 移植来源
 *
 * 参考项目 「D:/Hillpasstrail-main/src/fx_rain.js」 的 `RainFX`（第 27~553 行）。
 * 核心是 `_buildRainLayer` + `draw` 里的三层绘制。
 *
 * ## 为什么必须分层（这是本轮最重要的认知）
 *
 * 第一版我用单层 620 条雨丝，盒体 34m。问题是：
 * **盒体尺寸同时决定了「密度感」和「贴脸感」，这两件事是冲突的**。
 *
 * - 盒子小（14m）→ 同样的雨丝数在这个体积里密集，近处观感浓，
 *   但盒子外没有雨，玩家一眼能看到"雨只下在我周围 14 米"。
 * - 盒子大（62m）→ 铺满整个视野，但为了填满 62×62 的面积，
 *   每一条雨丝在世界空间里必须拉得很长很粗，近处就成了白色棍子。
 *
 * 参考项目的解法是**三个盒子叠在一起**，各管一段距离：
 *
 * | 层 | 盒宽 | 盒高 | 雨丝长 | 雨丝宽 | alpha | 观感 |
 * |---|---|---|---|---|---|---|
 * | near | 14m | 11.5m | 0.86m | 0.0028 | 0.30 | 镜头前的粗雨线，数量少但显眼 |
 * | mid | 34m | 17m | 1.05m | 0.0046 | 0.17 | 中景雨幕主体 |
 * | far | 62m | 24m | 1.48m | 0.0095 | 0.085 | 远处一层灰雾，几乎看不出单条 |
 *
 * 关键洞察：**宽度递增但 alpha 递减**。远处的雨丝更宽（否则亚像素
 * 会闪烁成噪点），但因为叠加了大量半透明条带，整体变成"雾"而不是"线"。
 * 这就是真实雨景的观感 —— 近处能数清雨丝，远处只是一片灰。
 *
 * ## 每层受天气预设控制
 *
 * `rainDensity` 直接截断 `instanceCount`（不是改透明度），
 * 因为"雨小"在物理上是**雨滴数少**，不是"每条雨滴变透明"。
 * 截断实例数还能省顶点开销。
 *
 * ## 与前版的差异
 *
 * - 去掉单车游戏的 `uCarFwd` 后掠（我们是步兵，走路 5m/s 没有后掠感）
 * - 保留参考项目的 `velDir` 轻微倾斜（7°），让雨不是"下落虚线"
 * - 三层共享一个材质，靠 uniform 分别设参 —— 避免三次 shader 编译
 */

import * as THREE from 'three';
import { OCCLUDER_GLSL, buildBuildingOccluders } from './buildingOccluders';

/** 单层参数 */
interface RainLayerSpec {
  /** 雨丝数量上限 */
  count: number;
  /** 盒体边长（米） */
  boxSize: number;
  /** 盒体高度（米） */
  boxHeight: number;
  /** 下落速度（米/秒） */
  fallSpeed: number;
  /** 雨丝长度（米） */
  streakLength: number;
  /** 雨丝宽度（米） */
  streakWidth: number;
  /** 不透明度基准 */
  baseOpacity: number;
  /** 近处淡出区间（米）：小于 [0] 完全透明，大于 [1] 完全可见 */
  nearFade: [number, number];
}

/**
 * 三层参数（照搬参考项目 fx_rain.js 第 499~526 行）。
 *
 * 各层的 `boxSize` 与 `count` 是配套的：
 * 密度 ≈ count / boxSize²。三层算下来密度接近，所以看起来是同一场雨，
 * 只是距离不同 —— 这是分层方案能"看不出来"的关键。
 */
const LAYERS: RainLayerSpec[] = [
  {
    // Tier 1：贴镜头的粗雨线
    count: 700,
    boxSize: 14,
    boxHeight: 11.5,
    fallSpeed: 30,
    streakLength: 0.86,
    streakWidth: 0.0028,
    baseOpacity: 0.30,
    nearFade: [0.9, 2.6],
  },
  {
    // Tier 2：中景雨幕主体
    count: 1400,
    boxSize: 34,
    boxHeight: 17,
    fallSpeed: 26,
    streakLength: 1.05,
    streakWidth: 0.0046,
    baseOpacity: 0.17,
    nearFade: [2.5, 7.0],
  },
  {
    // Tier 3：远景雨雾（宽而淡，几乎不成条）
    count: 1100,
    boxSize: 62,
    boxHeight: 24,
    fallSpeed: 19,
    streakLength: 1.48,
    streakWidth: 0.0095,
    baseOpacity: 0.085,
    nearFade: [10, 26],
  },
];

const RAIN_VERT = /* glsl */ `
precision highp float;
attribute vec3 aSeed;
attribute vec2 aCorner;

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform float uTime;
uniform float uBoxSize;
uniform float uBoxHeight;
uniform float uFallSpeed;
uniform float uStreakLen;
uniform float uStreakW;
uniform vec2 uNearFade;
/** 风：XZ 方向（单位向量）+ 强度 0~1（0 = 无风、1 = 最大档） */
uniform vec2 uWindDir;
uniform float uWindStrength;

/**
 * 建筑遮挡（室内不下雨）。
 *
 * 与 LeafField 共用 buildingOccluders.ts 的同一段 GLSL 与同一份数据 ——
 * 「雪不进室内」和「雨不进室内」必须是同一个语义，否则会出现
 * 「站在屋里听雨但看不到雨」这类更难查的不一致。
 * 注意这只影响**可见性**，雨声是天气预设控制的（声音不分室内外）。
 */
${OCCLUDER_GLSL}

varying vec2 vCorner;
varying float vFade;

void main() {
  vec3 p = aSeed;
  float hw = uBoxSize * 0.5;

  /**
   * 下落 + 环绕。
   *
   * x/z 用「mod(x - camX + hw, boxW) - hw + camX」：
   * 减去相机位置 → 环绕到 [-hw, hw) → 加回相机位置。
   * 效果是盒子永远跟着相机，但雨丝的世界坐标是连续的（不会"跳"）。
   */
  p.y = mod(p.y - uTime * uFallSpeed, uBoxHeight) - 2.0;
  p.x = mod(p.x - uCamPos.x + hw, uBoxSize) - hw + uCamPos.x;
  p.z = mod(p.z - uCamPos.z + hw, uBoxSize) - hw + uCamPos.z;

  vec3 rel = p - uCamPos;
  float camDist = length(rel);

  /**
   * 近处淡出。
   *
   * 每层的区间不同 —— near 层在 0.9~2.6m 淡出，
   * far 层在 10~26m 才完全可见。
   *
   * 为什么 far 层也需要近处淡出：far 层的盒子是 62m，
   * 但玩家可能站在盒子边缘，此时"远处"的雨丝其实离玩家只有几米，
   * 会被放大成粗白条。淡出区间随层半径线性放大，就不会有这个瑕疵。
   */
  vFade = smoothstep(uNearFade.x, uNearFade.y, camDist);

  /**
   * ---- 风：雨的倾斜与横向漂移（用户："风应该影响雨的方向"）----
   *
   * 两件事必须**同时**做，只做一件都不像风吹雨：
   *
   * 1. **雨丝倾斜**（velDir 带水平分量）—— 只做这一件时，
   *    雨丝是斜的，但每条雨丝还落在原地，看起来像"一整块斜着的布"。
   * 2. **下落过程的横向位移** —— 雨点从盒顶落到地面期间被吹走
   *    slant × 高度 米。位移必须从盒顶 0 线性增到地面最大：
   *    反过来写（顶部最大）会让雨点看起来**逆风飞行**（实拍能立刻看出来）。
   *
   * 两项用**同一个斜率** slant：位移的斜率就是速度的水平分量，
   * 雨丝方向 = 雨点轨迹方向，两者不一致会看到"斜着的虚线在横着走"。
   *
   * 0.62 是最大档的斜率，约等于 32° 倾角 —— 真实暴雨在强风里的量级。
   */
  float slant = uWindStrength * 0.62;
  float fallT = uBoxHeight - (p.y + 2.0);
  p.x += uWindDir.x * slant * fallT;
  p.z += uWindDir.y * slant * fallT;

  /**
   * 速度方向：竖直向下 + 7° 基础倾斜（约 0.12 水平分量）+ 风的分量。
   * 完全竖直会让雨看起来像"下落的虚线"。
   */
  vec3 velDir = normalize(vec3(-0.12 + uWindDir.x * slant, -1.0, 0.05 + uWindDir.y * slant));

  /**
   * 条带横向轴 = velDir × viewDir。
   *
   * 这个叉乘保证条带永远侧对相机：从任何角度看都是一条细线，
   * 而不是有时看到正方形正面、有时看到侧棱（变成一条竖线消失）。
   */
  vec3 viewDir = normalize(rel + vec3(1e-4));
  vec3 sideAxis = cross(velDir, viewDir);
  float sl = length(sideAxis);
  sideAxis = (sl > 1e-4) ? (sideAxis / sl) : uCamRight;

  vec3 wp = p
    + velDir * (uStreakLen * aCorner.y)
    + sideAxis * (aCorner.x * uStreakW);

  /**
   * 室内不下雨。
   *
   * 雨盒跟随相机，站在屋里时整盒雨丝会穿过屋顶落进房间。
   * 判断用的是条带的**下端**（wp，aCorner.y = 1 那一头）：
   * 条带只有一米长，端点判定足以覆盖"一半在屋檐下一半在屋里"的情况，
   * 而且比两端各判一次便宜。
   *
   * 与雪同理：从窗口看出去雨还在（室外部分不受影响），
   * 只有建筑体积内部被挖空 —— 观感就是"雨落到屋顶为止"。
   */
  if (insideBuilding(wp)) vFade = 0.0;

  vCorner = aCorner;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

const RAIN_FRAG = /* glsl */ `
precision highp float;
uniform float uOpacity;
uniform vec3 uTint;
varying vec2 vCorner;
varying float vFade;

void main() {
  /// 横向：中心亮、两侧透明。指数 1.5 让"芯"清晰、边缘雾化
  float edge = pow(max(1.0 - abs(vCorner.x), 0.0), 1.5);

  /// 纵向：尾端（上）淡、头端（下）实 —— 符合雨丝拖尾的观感
  float along = 1.0 - vCorner.y * 0.55;

  float a = edge * along * vFade * uOpacity;
  if (a < 0.004) discard;

  gl_FragColor = vec4(uTint, a);
}
`;

/**
 * 一层雨。
 *
 * 每层独立 geometry + Mesh，共享 shader 源码但**不共享材质对象**
 * （material 里存着 boxSize/streakW 等每层不同的 uniform）。
 */
class RainLayer {
  readonly geometry: THREE.InstancedBufferGeometry;
  readonly material: THREE.ShaderMaterial;
  readonly mesh: THREE.Mesh;
  readonly spec: RainLayerSpec;
  /** 当前实际绘制的实例数（受天气密度控制） */
  activeCount: number;

  constructor(spec: RainLayerSpec, occluders: { boxes: THREE.Vector4[]; tops: number[] }) {
    this.spec = spec;
    const { count, boxSize, boxHeight } = spec;

    const geometry = new THREE.InstancedBufferGeometry();
    const corners = [
      [-1, 0], [1, 0], [1, 1],
      [-1, 0], [1, 1], [-1, 1],
    ];
    const positions = new Float32Array(corners.length * 3);
    const cornerAttr = new Float32Array(corners.length * 2);
    corners.forEach(([cx, cy], i) => {
      // position 全 0：真实位置由 shader 的 aSeed + mod 算出。
      // 给 0 是为了让几何有效（否则包围球算出 NaN）。
      positions[i * 3] = 0;
      positions[i * 3 + 1] = 0;
      positions[i * 3 + 2] = 0;
      cornerAttr[i * 2] = cx;
      cornerAttr[i * 2 + 1] = cy;
    });
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aCorner', new THREE.BufferAttribute(cornerAttr, 2));

    /**
     * 种子位置用固定种子的 LCG 而不是 Math.random。
     *
     * 理由：三层的种子如果每次启动都不同，截图对比就没有基线了。
     * 本项目的所有验证工具（e2e-shots / e2e-flicker）都依赖
     * "同一份代码拍出同一张图"，随机种子会直接破坏这个前提。
     */
    let seed = 0x2f6e2b1 + count;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      seeds[i * 3] = (rnd() - 0.5) * boxSize;
      seeds[i * 3 + 1] = rnd() * boxHeight;
      seeds[i * 3 + 2] = (rnd() - 0.5) * boxSize;
    }
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
    geometry.instanceCount = count;

    /**
     * 包围球无穷大，强制不剔除。
     * 真实位置在 shader 里算，几何包围球恒为原点 ——
     * 不这样设，Three 会因为"这团在原点、相机在 30 米外"剔掉整层雨。
     */
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uViewProj: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() },
        uCamRight: { value: new THREE.Vector3(1, 0, 0) },
        uTime: { value: 0 },
        uBoxSize: { value: boxSize },
        uBoxHeight: { value: boxHeight },
        uFallSpeed: { value: spec.fallSpeed },
        uStreakLen: { value: spec.streakLength },
        uStreakW: { value: spec.streakWidth },
        uNearFade: { value: new THREE.Vector2(spec.nearFade[0], spec.nearFade[1]) },
        /** 风：三层共用一个状态（由 RainField.setWind 写，见 update） */
        uWindDir: { value: new THREE.Vector2(0.94, 0.34) },
        uWindStrength: { value: 0 },
        uOpacity: { value: spec.baseOpacity },
        /** 建筑遮挡：室内不落雨（与 LeafField 共用同一份数组） */
        uOccluder: { value: occluders.boxes },
        uOccluderTop: { value: occluders.tops },
        /// 雨色：极淡冷白。纯白在暗背景上像划痕，给一点蓝才融进雨天。
        /// 必须用 LinearSRGBColorSpace —— 默认会被当 sRGB 解码一次，偏暗。
        uTint: { value: new THREE.Color().setRGB(0.80, 0.86, 0.95, THREE.LinearSRGBColorSpace) },
      },
      vertexShader: RAIN_VERT,
      fragmentShader: RAIN_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      /**
       * **必须 DoubleSide。缺了这一行，整场雨一个像素都画不出来。**
       *
       * 这个坑极难查：几何体合法、draw call 正常、uniform 全对、
       * 实例数正确、没有任何报错 —— 但就是什么都看不见。
       * 实测把材质换成「宽 0.5m + 纯红不透明」仍然是 0 个红色像素，
       * 而同坐标用 Points 画能出 79000 个像素，说明坐标是对的。
       *
       * 根本原因是**顶点着色器完全重写了 `gl_Position`**，几何体原本的
       * 绕序（corners 数组的顺序）不再决定朝向。实际朝向由
       * `sideAxis × velDir` 决定，而 `sideAxis = velDir × viewDir`：
       *
       *   sideAxis × velDir = viewDir - velDir·(velDir·viewDir)
       *
       * 这个向量大致指向 `viewDir` —— 即**从相机指向雨丝**，也就是背离相机。
       * 法线朝外 ⇒ 默认的 FrontSide 把每个三角形当背面剔掉。
       *
       * 而 `LeafField` 一开始就写了 DoubleSide，所以叶子能看见、雨看不见 ——
       * 两个同类对象一个可见一个不可见，这才让人怀疑到雨场内部参数上去。
       *
       * 顺带一提：条带类效果（雨、光柱、纸片）本就该 DoubleSide ——
       * 它们的朝向由着色器逐帧算出，没有"正面"这个概念的稳定含义。
       */
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    /**
     * renderOrder 必须按层递增。
     *
     * 三层都是半透明，渲染顺序决定叠加结果。near 最后画（最靠前），
     * far 最先画 —— 这样远处的雾在底下，近处的雨线叠在上面，
     * 层次才对。反了会看到"近处雨线被远处雾盖住"。
     */
    this.mesh.renderOrder = 10;
    this.geometry = geometry;
    this.activeCount = count;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export class RainField {
  readonly root = new THREE.Group();
  private readonly layers: RainLayer[] = [];
  /** 复用的临时对象，避免每帧分配 */
  private readonly tmpCamPos = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();

  /**
   * 风：XZ 方向 + 强度 0~1。
   *
   * 强度不是"倍率"而是 0~1 的归一化值：设置里的 0.2~2.2 映射到
   * (scale - 0.2) / 2.0 —— 最小档无风（雨竖直下落），最大档 32° 斜雨。
   * 用归一化值是因为着色器里只管"倾斜多少"，不需要知道玩家的滑块语义。
   */
  private readonly windDir = new THREE.Vector2(0.94, 0.34).normalize();
  private windStrength = 0;

  constructor() {
    this.root.name = 'rain';
    /**
     * 建筑遮挡表只建一次，三层共用同一份数组对象。
     *
     * Three 上传 uniform 数组时是逐元素读的，共享同一批 Vector4
     * 不会互相干扰（内容只读）。三层各建一份既浪费内存，
     * 又多三处可能忘记同步的地方。
     */
    const occluders = buildBuildingOccluders();
    for (let i = 0; i < LAYERS.length; i++) {
      const layer = new RainLayer(LAYERS[i], occluders);
      layer.mesh.renderOrder = 10 + i;
      this.layers.push(layer);
      this.root.add(layer.mesh);
    }
  }

  /**
   * 每帧更新。
   *
   * @param time 秒
   * @param camera 当前相机（雨盒跟随它）
   * @param density 雨密度（0~2，来自天气预设），截断实例数
   * @param opacity 雨不透明度（0~2，来自天气预设）
   */
  update(time: number, camera: THREE.Camera, density = 1, opacity = 1): void {
    camera.updateMatrixWorld();
    const viewProj = new THREE.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    this.tmpCamPos.setFromMatrixPosition(camera.matrixWorld);
    this.tmpRight.setFromMatrixColumn(camera.matrixWorld, 0);

    for (const layer of this.layers) {
      const u = layer.material.uniforms;
      u.uTime.value = time;
      u.uViewProj.value.copy(viewProj);
      u.uCamPos.value.copy(this.tmpCamPos);
      u.uCamRight.value.copy(this.tmpRight);
      /// 风每帧写一遍：材质可能在上一次 setWind 之后才编译出 uniform
      (u.uWindDir.value as THREE.Vector2).copy(this.windDir);
      u.uWindStrength.value = this.windStrength;

      /**
       * 密度控制实例数，不是透明度。
       *
       * "雨小"在物理上是雨滴数少。改透明度会让雨丝变淡但仍在地面上
       * 划出等量的痕迹，观感是"雨变虚了"而不是"雨变小了"。
       * 截断实例数还能省顶点开销 —— 暴雨档反而更费，符合直觉。
       */
      const n = Math.round(layer.spec.count * Math.min(2, Math.max(0, density)));
      layer.activeCount = Math.min(layer.spec.count, n);
      layer.geometry.instanceCount = layer.activeCount;

      /// 不透明度整体缩放（每层有自己的基准值）
      u.uOpacity.value = layer.spec.baseOpacity * opacity;
    }

    this.root.visible = !this.manualHidden && density > 0.01 && opacity > 0.01;
  }

  /**
   * 设置风（方向 + 倍率）。
   *
   * 三层共享同一个风向/强度：雨是一个整体，三层各自偏一点方向
   * 会立刻露馅（远层往左斜、近层往右斜）。
   */
  setWind(scale: number, dirX: number, dirZ: number): void {
    this.windDir.set(dirX, dirZ);
    const len = this.windDir.length();
    if (len > 1e-6) this.windDir.multiplyScalar(1 / len);
    const s = Math.min(2.2, Math.max(0.2, scale));
    this.windStrength = (s - 0.2) / 2.0;
  }

  /** 当前风通道（诊断/验收用） */
  get windInfo(): { dir: [number, number]; strength: number; slantDeg: number } {
    const slant = this.windStrength * 0.62;
    return {
      dir: [this.windDir.x, this.windDir.y],
      strength: this.windStrength,
      slantDeg: (Math.atan(slant) * 180) / Math.PI,
    };
  }

  /** 当前绘制总雨丝数（调试/验收用） */
  get totalStreaks(): number {
    return this.layers.reduce((s, l) => s + l.activeCount, 0);
  }

  /**
   * 逐层诊断信息（验收工具用）。
   *
   * 为什么需要这个 getter 而不是让工具直接摸 `rain.layers`：
   * 那些字段在 TS 里是 private，工具绕过类型系统去读，
   * 一旦内部结构改名（比如把 `spec` 换成扁平字段），工具会**静默读到 undefined**
   * 然后报"雨没画出来"—— 假告警比没有告警更糟。
   * 走一个显式的只读快照，结构变动会在编译期暴露。
   */
  get layerInfo(): Array<{
    count: number;
    active: number;
    boxSize: number;
    boxHeight: number;
    streakWidth: number;
    baseOpacity: number;
    instanceCount: number;
    renderOrder: number;
    visible: boolean;
    opacity: number;
    /** 顶点着色器是否真的做了室内遮挡判定（防"表建好了但没用"） */
    indoorMasked: boolean;
    /** 判定是否写在 gl_Position 之前（顺序错了等于没算） */
    indoorMaskBeforeClip: boolean;
  }> {
    return this.layers.map((l) => {
      const at = l.material.vertexShader.indexOf('insideBuilding(wp)');
      return {
        count: l.spec.count,
        active: l.activeCount,
        boxSize: l.spec.boxSize,
        boxHeight: l.spec.boxHeight,
        streakWidth: l.spec.streakWidth,
        baseOpacity: l.spec.baseOpacity,
        instanceCount: l.geometry.instanceCount,
        renderOrder: l.mesh.renderOrder,
        visible: l.mesh.visible,
        opacity: l.material.uniforms.uOpacity.value as number,
        indoorMasked: at >= 0,
        indoorMaskBeforeClip: at >= 0 && at < l.material.vertexShader.lastIndexOf('gl_Position = uViewProj'),
      };
    });
  }

  /** 单独开关某一层（验收：逐层检查贡献） */
  setLayerVisible(index: number, visible: boolean): void {
    const l = this.layers[index];
    if (l) l.mesh.visible = visible;
  }

  /** 开关整个雨场 */
  setVisible(visible: boolean): void {
    /**
     * 必须记一个「手动隐藏」标志，不能只写 `root.visible`。
     *
     * `update()` 末尾会根据天气密度重算 `root.visible`，
     * 所以外部写的 false 会在**下一帧被覆写回 true** ——
     * 验收脚本于是拍到两张"都有雨"的图，差分恒为 0，
     * 然后得出"雨没画出来"的错误结论（实际是雨画了、但开关没生效）。
     *
     * 这个坑很隐蔽：`setVisible(false)` 当下读 `root.visible` 确实是 false，
     * 只有等一帧才会变回来。所以判据不能是"读回 false"而要看实际像素。
     */
    this.manualHidden = !visible;
    this.root.visible = visible;
  }

  /** 外部强制隐藏（天气密度不会覆写它） */
  private manualHidden = false;

  dispose(): void {
    for (const l of this.layers) l.dispose();
    this.layers.length = 0;
    this.root.clear();
  }
}