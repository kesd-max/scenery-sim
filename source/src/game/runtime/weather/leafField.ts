/**
 * 漂落树叶（环境动态元素）。
 *
 * ## 移植来源
 *
 * 参考项目 「D:/Hillpasstrail-main/src/fx_rain.js」 的 `_initLeafShader`
 * （第 66~123 行）与 `draw` 里的叶子绘制（第 529~544 行）。
 *
 * ## 为什么这个效果值得抄
 *
 * 它是**全场景唯一持续运动的近景元素**。雨虽然也在动，但雨丝太细、
 * 太均匀，眼睛不会去追它。而树叶是"看得见形状的、轨迹不规则的"东西 ——
 * 它给了画面一个持续的时间信号："风在吹，这是真实的野外"。
 *
 * 参考项目写得很妙的是两件事：
 *
 * 1. **翻转抖颤（flutter）**：把四边形在 Y 方向按
 *    `0.42 + 0.58 * |sin(t*w + phase)|` 缩放。
 *    这一项让叶子在翻面 —— 正面亮、侧面只剩一条线，
 *    非常像真的落叶。没有它，叶子就是一堆平移的贴纸。
 *
 * 2. **旋转 + 漂移各自独立相位**：漂移沿风向累积 + 两个垂直于/平行于风向的摆动。
 *    前半截是来回摆（风的涡流），后半截是整体平移（风的方向）。
 *    两者叠加才是"被风推着、同时打旋"的轨迹。
 *
 * ## 与本项目的差异
 *
 * - 参考项目有 7 套调色板（对应 7 个生物群系）。我们是秋季温带林地，
 *   只用一套：暖黄 → 棕红，配少量青绿（还没落的叶子）。
 * - 参考项目的叶子不做光照计算，直接 `mix(colA, colB) * (0.78 + 0.35 * lightColor)`。
 *   这里保持同样做法 —— 叶子是透明卡片，走真实光照的收益远小于成本，
 *   而且会跟 cel 风格的树冠不搭。
 * - 数量从 180 减到 140：我们的视野比开阔山路窄（被建筑和树切断），
 *   180 片在 34m 盒子里会很密。
 */

import * as THREE from 'three';
import {
  LEAF_STYLES,
  DEFAULT_LEAF_STYLE,
  type LeafStyle,
} from '../../infrastructure/data/leafPresets';
import { OCCLUDER_GLSL, buildBuildingOccluders } from './buildingOccluders';

/**
 * 种子池容量（= 最大的样式数量）。
 *
 * 秋叶 140、樱花 200、雪 1200（雪幕要连续，雪花又比叶子小）——
 * 种子按容量一次性生成，切样式时只改 `instanceCount`，
 * 不重建 attribute（重建会让满屏花瓣在同一帧"换一批"，像闪了一下）。
 *
 * 1200 片 × 6 顶点 = 7200 顶点，一次 draw call，代价可以忽略；
 * 真正的成本是片元的 overdraw，靠 3~34m 的距离淡出控住。
 */
const LEAF_SEED_CAPACITY = 1200;
/** 盒体边长（米） */
const BOX_W = 34;
/** 盒体高度（米） */
const BOX_H = 13;

const LEAF_VERT = /* glsl */ `
precision highp float;
attribute vec3 aSeed;
attribute vec2 aCorner;

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uTime;
/** 风力倍率：同时放大"摆动幅度"和"被推着走"的速度 */
uniform float uWind;
/** 风推位移的**累积量**（米），由 CPU 按 ∫wind·dt 累加 */
uniform float uWindDrift;
/** 风：XZ 方向（单位向量）。累积位移沿它推，侧向摆与它垂直 */
uniform vec2 uWindDir;
/** 下落速度 / 自转 / 尺寸倍率（秋叶与花瓣的手感差异） */
uniform float uFallScale;
uniform float uSpinScale;
uniform float uSizeScale;
/** 水平飘摆倍率（雪在风里左右飘得最远） */
uniform float uDriftScale;
/** 距离淡出区间（近处淡入 a→b；远处 1−smoothstep(b,a)） */
uniform float uFadeInA;
uniform float uFadeInB;
uniform float uFadeOutA;
uniform float uFadeOutB;

/**
 * 建筑遮挡（室内不落雪）。
 *
 * 粒子盒跟随相机，不知道墙的存在 —— 站在室内时整盒粒子会穿过屋顶
 * 落到房间里。遮挡表与判断函数见 buildingOccluders.ts
 * （雨与飘落物共用同一份，语义必须一致）。
 */
${OCCLUDER_GLSL}

varying vec2 vUv;
varying float vKind;
varying float vFade;

void main() {
  /**
   * 每片叶子一个稳定的随机数（0~1）。
   *
   * 用 sin-dot 哈希而不是传 attribute：省一个 float3 的显存，
   * 而且这个值只由 aSeed 决定，永远一致。
   * 它同时决定了：下落速度、漂移相位、翻转速度、大小、颜色。
   * —— 全部从一个数派生，叶子之间才不会"整齐划一"。
   */
  float seedW = fract(sin(dot(aSeed.xz, vec2(12.9898, 78.233))) * 43758.5453);

  /// 下落速度 0.72~1.37（再乘样式倍率：花瓣 0.78 更飘）
  float fallSpd = (0.72 + seedW * 0.65) * uFallScale;

  /**
   * 水平漂移 = 摆动 + 平移。
   *
   * 「sin(...) * 2.1 * uWind」 是风涡引起的来回摆（幅度随风力放大）；
   * 「uWindDrift」 是整体被风推走的**累积**位移 —— 用累积量而不是
   * 「uTime × 速度」，是因为玩家拖动风力滑块的瞬间，后者会让全场叶子
   * 按新的速度系数重新乘一遍时间 → 整片叶子瞬移。
   */
  float swayA = sin(uTime * (0.85 + seedW * 0.7) + aSeed.x * 1.7) * 2.1 * uWind * uDriftScale;
  float swayB = cos(uTime * (0.70 + seedW * 0.6) + aSeed.z * 1.5) * 1.8 * uWind * uDriftScale;

  /**
   * 风的两个分量必须**分开**加，不能合起来当标量用。
   *
   * 第一版把累积位移只加在 x 上（风向被硬编码成 +X），所以风向这个概念
   * 在飘落物里是假的 —— 用户"风应该影响树叶"的感受里，
   * 一大半是"叶子和雨、和草不是一个方向"造成的。
   *
   * 现在：累积位移沿 uWindDir（被风推着走），
   * 摆动分量沿风向、侧向分量与风向垂直（涡流里的横摆）。
   * 两条都与 uWindDir 同源，所以风向一变整场雨/叶/草一起转。
   */
  vec2 drift = uWindDir * (uWindDrift * uDriftScale + swayA)
             + vec2(-uWindDir.y, uWindDir.x) * swayB;

  /// 盒体环绕（与雨同一套做法，盒子跟随相机）
  vec3 rel = vec3(
    mod(aSeed.x + drift.x - uCamPos.x, ${BOX_W.toFixed(1)}) - ${(BOX_W * 0.5).toFixed(1)},
    mod(aSeed.y - uTime * fallSpd - uCamPos.y, ${BOX_H.toFixed(1)}) - ${(BOX_H * 0.35).toFixed(1)},
    mod(aSeed.z + drift.y - uCamPos.z, ${BOX_W.toFixed(1)}) - ${(BOX_W * 0.5).toFixed(1)}
  );
  vec3 wp = uCamPos + rel;

  /**
   * 自转 + 翻转抖颤。
   *
   * ang 是绕视线方向的自转；
   * flutter 把 Y 轴压扁到 0.42~1.0，模拟叶子翻面时投影面积变小。
   * 这一项是"像落叶"与"像贴纸"的分界线。
   */
  float ang = uTime * (1.8 + seedW * 2.4) * uSpinScale + aSeed.x * 3.1;
  float ca = cos(ang), sa = sin(ang);
  float flutter = 0.42 + 0.58 * abs(sin(uTime * (2.6 + seedW * 2.1) * uSpinScale + aSeed.y * 2.3));

  /// 大小 0.075~0.143m（真实阔叶约 10cm；花瓣乘 0.86）
  float sz = (0.075 + seedW * 0.068) * uSizeScale;
  vec2 c2 = vec2(aCorner.x, aCorner.y * 2.0 - 1.0);
  vec2 rC = vec2(c2.x * ca - c2.y * sa, (c2.x * sa + c2.y * ca) * flutter);
  wp += (uCamRight * rC.x + uCamUp * rC.y) * sz;

  vUv = c2 * 0.5 + 0.5;
  vKind = seedW;

  /**
   * 距离淡出：近处淡入、远处淡出。
   *
   * 近处淡出是必须的（贴在镜头上的粒子会糊满半个屏幕）；
   * 远处淡出更重要 —— 34m 盒子里远处的粒子只有几个像素，
   * 会变成闪烁的噪点。
   *
   * 远处用 1 − smoothstep(near, far, d) 而不是 smoothstep(far, near, d)：
   * 后者 edge0 > edge1，是 GLSL 规范里的**未定义行为**。
   * 多数驱动碰巧能跑，但那是在赌实现（换台机器可能整片消失）。
   * 雪的 far 给到 34m（远处也要看到在下雪），秋叶只有 18.5m。
   */
  float d = length(rel);
  vFade = smoothstep(uFadeInA, uFadeInB, d) * (1.0 - smoothstep(uFadeOutB, uFadeOutA, d));

  /**
   * 室内不上雪（用户："怎么屋里也下雪"）。
   *
   * 粒子盒跟随相机，不知道墙的存在 —— 站在室内时整盒粒子会穿过屋顶
   * 落到房间里。这里按每片雪的世界坐标判断是否在建筑体积内：
   * 在 footprint 内且低于屋顶 → 直接透明。
   *
   * 视觉上等价于"雪花落到屋顶就停了"，从窗户/门口往外看仍有雪
   * （室外部分不受影响），只有建筑体积内部被挖空。
   */
  if (insideBuilding(wp)) vFade = 0.0;

  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

const LEAF_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying float vKind;
varying float vFade;

uniform vec3 uLeafColA;
uniform vec3 uLeafColB;
uniform float uLight;
/** 0 = 秋叶（长椭圆 + 叶脉），1 = 樱花瓣（顶端带缺口），2 = 雪花（圆形柔边） */
uniform float uStyle;

void main() {
  vec2 p = vUv * 2.0 - 1.0;

  float leafMask;
  if (uStyle < 0.5) {
    /**
     * 秋叶轮廓：椭圆遮罩。
     *
     * 「abs(p.x)*1.25 + p.y*p.y*0.95」 在中心为 0、边缘到 1 附近，
     * 用 smoothstep(0.95, 0.42, ...) 反相 → 中心 1、边缘 0。
     * 1.25 让形状横向收窄（叶子是长的，不是圆的）。
     */
    leafMask = smoothstep(0.95, 0.42, abs(p.x) * 1.25 + p.y * p.y * 0.95);
  } else if (uStyle < 1.5) {
    /**
     * 樱花瓣：下窄上宽 + 顶端中央一个缺口。
     *
     * 宽度系数随 p.y 从 1.9（根部/窄）变到 1.2（瓣尖/宽），
     * 于是轮廓是"水滴"而不是椭圆；顶端再用一条细窄的缺口切一刀，
     * 这是樱花花瓣最好认的特征（远看只有一个像素宽也成立）。
     */
    float dPetal = abs(p.x) * (1.90 - 0.35 * p.y) + p.y * p.y * 0.85;
    float petal = smoothstep(0.98, 0.40, dPetal);
    float notch = smoothstep(0.10, 0.0, abs(p.x)) * smoothstep(0.35, 0.85, p.y);
    leafMask = petal * (1.0 - 0.85 * notch);
  } else {
    /**
     * 雪花：圆形 + 软边。
     *
     * 不做六角形 —— 一片雪在这个项目里只占 3~6 像素，
     * 六角的细节全在亚像素上，只会变成闪烁。圆形柔边反而更"像雪"：
     * 真实雪片在失焦时本来就是一团圆点。
     */
    leafMask = smoothstep(1.02, 0.55, length(p));
  }
  if (leafMask < 0.08) discard;

  vec3 col;
  if (uStyle < 1.5) {
    /// 中脉：秋叶明显一点，花瓣几乎没有
    float vein = smoothstep(0.14, 0.0, abs(p.x)) * (uStyle < 0.5 ? 0.20 : 0.05);
    col = mix(uLeafColA, uLeafColB, vKind) * uLight * (1.0 - vein);
  } else {
    /**
     * 雪：中心亮、边缘略暗（有一点点厚度感）。
     *
     * 亮度不直接用 uLight —— 阴天 uLight 只有 0.6，雪会变成灰点，
     * 看起来像下灰而不是下雪。取 0.55 + 0.45*uLight：
     * 亮处仍随天气变化，但暗不到失去"白"的身份。
     */
    float core = smoothstep(0.75, 0.0, length(p));
    col = mix(uLeafColA, uLeafColB, core) * (0.55 + 0.45 * uLight);
  }

  if (leafMask * vFade < 0.02) discard;
  gl_FragColor = vec4(col, leafMask * vFade * (uStyle > 1.5 ? 0.78 : 0.90));
}
`;

export class LeafField {
  readonly root = new THREE.Group();
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly mesh: THREE.Mesh;
  private readonly tmpCamPos = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();

  /** 当前样式与风力（设置改完立刻重写 uniform，不改几何） */
  private style: LeafStyle = DEFAULT_LEAF_STYLE;
  private windScale = 1;
  /**
   * 风推位移的累积量（米）。
   *
   * 用 ∫wind·dt 而不是 `time * wind`：玩家拖动风力滑块的瞬间，
   * 后者会把新的倍率乘回全部历史时间 → 满屏叶子瞬移一次。
   */
  private windDrift = 0;
  /**
   * 风向（XZ 单位向量）。
   *
   * 与地被、雨、树冠**同一份常量**（由 SceneManager 统一下发）：
   * 四套系统各自硬编码一个方向，就会出现"雨往左斜、叶子往右飘"。
   */
  private readonly windDir = new THREE.Vector2(0.94, 0.34).normalize();
  private lastTime: number | null = null;

  constructor() {
    this.root.name = 'leaves';

    const geometry = new THREE.InstancedBufferGeometry();
    const corners = [
      [-0.5, -0.5], [0.5, -0.5], [0.5, 0.5],
      [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5],
    ];
    const positions = new Float32Array(corners.length * 3);
    const cornerAttr = new Float32Array(corners.length * 2);
    corners.forEach(([cx, cy], i) => {
      positions[i * 3] = 0;
      positions[i * 3 + 1] = 0;
      positions[i * 3 + 2] = 0;
      // aCorner 约定 x∈[-1,1]、y∈[-1,1]（叶子是中心对称的卡片）
      cornerAttr[i * 2] = cx * 2;
      cornerAttr[i * 2 + 1] = cy + 0.5;
    });
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aCorner', new THREE.BufferAttribute(cornerAttr, 2));

    /// 固定种子（理由同 rainField：截图对比需要可复现）
    let seed = 0x51ed270b;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const seeds = new Float32Array(LEAF_SEED_CAPACITY * 3);
    for (let i = 0; i < LEAF_SEED_CAPACITY; i++) {
      seeds[i * 3] = (rnd() - 0.5) * BOX_W;
      seeds[i * 3 + 1] = rnd() * BOX_H;
      seeds[i * 3 + 2] = (rnd() - 0.5) * BOX_W;
    }
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
    geometry.instanceCount = LEAF_STYLES[DEFAULT_LEAF_STYLE].count;
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    this.geometry = geometry;

    /**
     * 建筑遮挡表：从布局的 `BUILDING_FOOTPRINTS` 直接生成（见 buildingOccluders）。
     *
     * 用数据层而不是手抄坐标 —— 建筑挪位置时遮挡盒会自动跟着走，
     * 不会出现"房子搬了但雪还在旧位置被裁掉"。
     */
    const { boxes: occluders, tops: occluderTops } = buildBuildingOccluders();

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uViewProj: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() },
        uCamRight: { value: new THREE.Vector3(1, 0, 0) },
        uCamUp: { value: new THREE.Vector3(0, 1, 0) },
        uTime: { value: 0 },
        uLeafColA: { value: new THREE.Vector3() },
        uLeafColB: { value: new THREE.Vector3() },
        /** 建筑遮挡：占地 AABB + 屋顶高度（室内不落雪） */
        uOccluder: { value: occluders },
        uOccluderTop: { value: occluderTops },
        /** 风：摆动幅度 / 累积位移 / 样式手感的三个倍率 */
        uWind: { value: 1 },
        uWindDrift: { value: 0 },
        /** 风向（XZ 单位向量） */
        uWindDir: { value: new THREE.Vector2(0.94, 0.34).normalize() },
        uFallScale: { value: 1 },
        uSpinScale: { value: 1 },
        uSizeScale: { value: 1 },
        uDriftScale: { value: 1 },
        uFadeInA: { value: 2.6 },
        uFadeInB: { value: 5.2 },
        uFadeOutA: { value: 18.5 },
        uFadeOutB: { value: 9.5 },
        /** 0 = 秋叶，1 = 樱花瓣，2 = 雪花 */
        uStyle: { value: 0 },
        /**
         * 光照倍率。
         *
         * 参考项目传 「PV.LIGHT.color」（一个 1.1~1.3 的三元组）。
         * 这里简化为单值，由天气预设的太阳强度映射过来 ——
         * 阴天叶子就该暗一点，不然会像自己发光。
         */
        uLight: { value: 1.0 },
      },
      vertexShader: LEAF_VERT,
      fragmentShader: LEAF_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    });

    this.setStyle(DEFAULT_LEAF_STYLE);

    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20; // 在雨之上
    this.root.add(this.mesh);
  }

  update(time: number, camera: THREE.Camera, light = 1): void {
    camera.updateMatrixWorld();

    /**
     * 风推位移累加。
     *
     * `time` 是**视觉时间**（`freezeClock` 会让它停住）—— 冻结时
     * dt = 0，累积量也停住，截图差分才不会被飘落物污染。
     * 上限 0.1s：切后台回来或首帧的巨大 dt 不能把叶子一次性推出去几米。
     */
    const dt = this.lastTime === null ? 0 : Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    /**
     * 推进速度 1.1 × 倍率：标准风 1.1m/s、最大档 2.4m/s。
     *
     * 原来给 0.65，最大档也只有 1.4m/s —— 落叶在 34m 的盒子里
     * 每秒才挪一个身位，配合盒体环绕（出盒从另一侧回来）几乎看不出
     * "被风推着走"。给到 2.4m/s 才明显是"风把叶子吹跑了"。
     */
    this.windDrift += dt * 1.1 * this.windScale;

    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uWind.value = this.windScale;
    u.uWindDrift.value = this.windDrift;
    (u.uWindDir.value as THREE.Vector2).copy(this.windDir);
    u.uViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.tmpCamPos.setFromMatrixPosition(camera.matrixWorld);
    this.tmpRight.setFromMatrixColumn(camera.matrixWorld, 0);
    this.tmpUp.setFromMatrixColumn(camera.matrixWorld, 1);
    u.uCamPos.value.copy(this.tmpCamPos);
    u.uCamRight.value.copy(this.tmpRight);
    u.uCamUp.value.copy(this.tmpUp);
    u.uLight.value = light;
  }

  /**
   * 切换飘落物样式（无 / 秋叶 / 樱花 / 雪）。
   *
   * 只改 uniform，不重建几何：形状差异在片元遮罩里，配色在 uniform 里，
   * 所以切换是零成本、无闪烁的（重建 InstancedBufferGeometry 会让
   * 满屏粒子在同一帧"换一批"，像闪了一下）。
   */
  setStyle(style: LeafStyle): void {
    const p = LEAF_STYLES[style] ?? LEAF_STYLES[DEFAULT_LEAF_STYLE];
    this.style = p.key;
    const u = this.material.uniforms;
    u.uLeafColA.value.set(p.colA[0], p.colA[1], p.colA[2]);
    u.uLeafColB.value.set(p.colB[0], p.colB[1], p.colB[2]);
    u.uStyle.value = p.key === 'sakura' ? 1 : p.key === 'snow' ? 2 : 0;
    u.uSizeScale.value = p.sizeScale;
    u.uFallScale.value = p.fallScale;
    u.uSpinScale.value = p.spinScale;
    u.uDriftScale.value = p.driftScale;
    u.uFadeInA.value = p.fadeIn[0];
    u.uFadeInB.value = p.fadeIn[1];
    u.uFadeOutA.value = p.fadeOut[0];
    u.uFadeOutB.value = p.fadeOut[1];
    /**
     * 数量也随样式换（种子池按最大容量预先分配好）。
     *
     * `none` 是 0 片 —— 直接不绘制，比"隐藏 root"更好：
     * 隐藏会让诊断信息里的 visible 变成 false，而"夏天没有飘落物"
     * 和"飘落物系统坏了"是两件事，验收脚本要能区分。
     */
    this.geometry.instanceCount = Math.min(LEAF_SEED_CAPACITY, p.count);
  }

  /**
   * 设置风力倍率（0.2~2.2）。
   *
   * 影响两件事：摆动的**幅度**（sin 项）与整体被推走的**速度**。
   * 速度通过累积量积分，所以中途改倍率不会让叶子瞬移。
   */
  setWind(scale: number, dirX: number, dirZ: number): void {
    this.windScale = Math.min(2.2, Math.max(0.2, scale));
    this.windDir.set(dirX, dirZ);
    const len = this.windDir.length();
    if (len > 1e-6) this.windDir.multiplyScalar(1 / len);
  }

  /** 当前风通道（诊断/验收用） */
  get windInfo(): { dir: [number, number]; scale: number; drift: number } {
    return { dir: [this.windDir.x, this.windDir.y], scale: this.windScale, drift: this.windDrift };
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.root.clear();
  }

  /**
   * 诊断快照（验收工具用）。
   *
   * 理由同 RainField.layerInfo：不让工具绕过 private 摸内部字段，
   * 结构改动应该在编译期报错，而不是让验收脚本读到 undefined 后假告警。
   */
  get info(): {
    count: number;
    renderOrder: number;
    visible: boolean;
    hasFade: boolean;
    indoorMasked: boolean;
    indoorMaskBeforeClip: boolean;
    style: LeafStyle;
    wind: number;
  } {
    return {
      count: this.geometry.instanceCount,
      renderOrder: this.mesh.renderOrder,
      visible: this.root.visible,
      /**
       * 片元里必须消费 vFade。
       * 少了这一项，叶子在近处会糊满屏幕、远处闪成噪点，
       * 而且**不会有任何报错**（varying 声明了不用，GLSL 合法）。
       */
      hasFade: this.material.fragmentShader.includes('vFade'),
      /**
       * 顶点着色器里必须真的调用了室内判定。
       *
       * 这一项防的是"遮挡表建好了、但忘了在 shader 里用"——
       * 那种情况下一切都是合法的（uniform 存在、数组满长度、无报错），
       * 只有站进屋里才发现雪还在下。验收工具据此断言。
       */
      indoorMasked: this.material.vertexShader.includes('insideBuilding(wp)'),
      /**
       * 判定还必须写在 `gl_Position` 赋值**之前**。
       *
       * 结果上两者等价（vFade 是 varying，片元读的是插值后的值），
       * 但顺序是"这段代码确实在算顶点"的直观证据：一旦有人为了
       * "少一次分支"把它挪到末尾的 return 之后，就会静默失效。
       */
      indoorMaskBeforeClip:
        this.material.vertexShader.indexOf('insideBuilding(wp)') >= 0 &&
        this.material.vertexShader.indexOf('insideBuilding(wp)') <
          this.material.vertexShader.lastIndexOf('gl_Position = uViewProj'),
      style: this.style,
      wind: this.windScale,
    };
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
  }
}