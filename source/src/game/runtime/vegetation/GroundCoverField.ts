/**
 * 地被植物渲染（草 / 野花 / 蕨）。
 *
 * ## 为什么单独一个类，不塞进 VegetationField
 *
 * 树的树干走标准 PBR（`MeshStandardMaterial` + 顶点色），
 * 而地被**必须**走自定义顶点着色器 —— 风摆动要按"归一化高度 t²" 加权，
 * 标准材质做不到。两套材质的生命周期、阴影设置、剔除策略也都不同
 * （树要投阴影，草不投；树按物种分组，草按"高矮 + 色系"分组）。
 *
 * 塞进一个类会让每个方法都要先判"现在是树还是草"，代价比多一个类大得多。
 *
 * ## 实例化策略
 *
 * 每个"变体"一个 InstancedMesh，draw call 与丛数无关：
 * - 低/中/高草各 3 个色变体 → 9 次
 * - 花 3 个色系（每系一个几何）→ 3 次
 * - 蕨 1 次
 * 共 13 次 draw call，承载约 6 万丛。
 *
 * ## 关于实例化 + 顶点色 + 自定义 shader
 *
 * `InstancedMesh` 会自动注入 `instanceMatrix` 属性，
 * 但**自定义 ShaderMaterial 必须自己声明并使用它** ——
 * Three 只在 `USE_INSTANCING` 分支里为内置材质拼这段代码。
 * 所以顶点着色器里手写 `instanceMatrix` 的乘法，
 * 并且**不要**在 `position` 上再用 `modelMatrix`
 * （InstancedMesh 的 modelMatrix 是单位阵，乘了也无害，但没必要）。
 */

import * as THREE from 'three';
import {
  GRASS_LOW,
  GRASS_MID,
  GRASS_TALL,
  FLOWERS_VIOLET,
  FLOWERS_WHITE,
  FLOWERS_GOLD,
  FERNS,
  type GroundCoverDef,
} from '../../infrastructure/data/levelLayout';
import {
  buildGrassTuft,
  buildFlowerCluster,
  buildFern,
  toBufferGeometry,
  type PlantGeometry,
} from './plantGeometry';

/**
 * 地被着色器（挂在 MeshStandardMaterial 上的注入版）。
 *
 * ## 为什么从自写 ShaderMaterial 换成"标准材质 + 注入"（重做）
 *
 * 旧实现自己写 Lambert（太阳 + 一个凑出来的环境项）。它和世界的
 * 光照是**两套系统**：草的 receiveShadow 一直关着、自定义 shader
 * 也不采样 shadowMap —— 建筑与树冠落到草上的影子在草这里断掉，
 * 整片草地永远和太阳一样亮，这是植被"假"的最大来源。
 * 另一个短板是透光：逆光下草叶本应发亮（薄叶透射），旧 shader 没有。
 *
 * 换成标准管线后，草与建筑/地面/树共用同一盏太阳、同一份 IBL、
 * 同一张 shadowMap、同一套雾。我们只注入四件事：
 * 1. 顶点：实例化风摆（按 uv.x 高度加权、uv.y 逐叶相位、冬季整丛暂隐）
 * 2. 反照率：根深梢亮 / 逐丛冷暖 / 大尺度草甸斑块 / 季节 / 雪埋
 * 3. 发光：逆光透光（薄叶次表面透射的近似）
 * 4. 输出：距离 alpha 淡出（远处亚像素的草不闪烁）
 *
 * ## 注入锚点为什么是这几个
 *
 * - `color_fragment` 之后：diffuseColor 已乘完顶点色，所有反照率修饰都在这
 * - `emissivemap_fragment`：totalEmissiveRadiance 已定义、光照尚未结算，
 *   透光在这里加进去，会被 tonemapping 与雾正确对待
 * - `opaque_fragment`：outgoingLight 已就绪，替换它以注入 alpha 淡出
 *
 * 注意：模板字符串里的 GLSL 注释**不能含反引号**（本项目已踩过多次，
 * tools/check-glsl.mjs 会抓）。
 */

/** 顶点阶段：uniform 与 varying 声明（注入 common 之后）。 */
const PLANT_VERT_PARS = /* glsl */ `
uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindStrength;
uniform float uSnowCover;
varying float vPlantH;
varying float vPlantPhase;
varying float vPlantRand;
varying vec3 vPlantWorld;
`;

/**
 * 顶点阶段：风摆主逻辑（注入 begin_vertex 之后）。
 *
 * 相位 = 实例世界 xz 的慢波 + **uv.y 的逐叶偏移**。
 * 旧版只有实例相位，整丛 9 片叶同步摆，近看像一块刚体布；
 * 逐叶相位让每片叶子各甩各的，才有草的感觉。
 */
const PLANT_VERT_MAIN = /* glsl */ `
float plantT = uv.x;
#ifdef USE_INSTANCING
  vec3 plantInst = instanceMatrix[3].xyz;
#else
  vec3 plantInst = vec3(0.0);
#endif
float plantRand = fract(sin(dot(plantInst.xz, vec2(12.9898, 78.233))) * 43758.5453);

/**
 * 冬季整丛暂隐：把顶点坍缩成零面积三角形（比移到屏幕外省一次
 * 实例可见性上传，也不会留下可被拾取/投影的残影）。
 * 阴影 pass 不跑这段（深度材质没有注入），但草本来就不投影。
 */
if (plantRand < uSnowCover * 0.86) {
  transformed = vec3(0.0);
} else {
  float plantPhase = plantInst.x * 0.24 + plantInst.z * 0.21
                   + sin(plantInst.x * 0.07 + plantInst.z * 0.052) * 1.7
                   + uv.y * 6.2831853;
  float gust = 0.72 + 0.28 * sin(uTime * 0.9 + plantPhase * 0.18);
  float flutter = sin(uTime * 2.4 + plantPhase) * 0.72
                + sin(uTime * 5.3 + plantPhase * 2.3) * 0.28;
  float bladeAmp = 0.8 + 0.4 * fract(uv.y * 7.31 + 0.17);
  float wind = (flutter + 0.42) * gust * uWindStrength * plantT * plantT * bladeAmp;
  transformed.x += uWindDir.x * wind;
  transformed.z += uWindDir.y * wind;
}
vPlantH = plantT;
vPlantPhase = uv.y;
vPlantRand = plantRand;

/**
 * 世界坐标：透光方向与距离淡出都要用。
 * 必须在实例矩阵之后取（InstancedMesh 的实例变换就在实例矩阵里）。
 */
vec4 plantWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  plantWorld = instanceMatrix * plantWorld;
#endif
vPlantWorld = (modelMatrix * plantWorld).xyz;
`;

/** 片元阶段：uniform 与 varying 声明。 */
const PLANT_FRAG_PARS = /* glsl */ `
uniform vec3 uSunDirW;
uniform vec3 uSunColorK;
uniform vec3 uSeasonTint;
uniform float uSnowCover;
uniform float uFadeNear;
uniform float uFadeFar;
varying float vPlantH;
varying float vPlantPhase;
varying float vPlantRand;
varying vec3 vPlantWorld;
`;

/**
 * 片元阶段：反照率修饰（注入 color_fragment 之后）。
 *
 * 四层叠加，各管一件事：
 * - micro：逐叶明暗差（相位种子顺带当随机数）
 * - patch：~30m 尺度的草甸斑块（冷暖/干湿），打破"整片一个色"
 * - 根暗梢亮：Albedo 层面的假 AO（真实阴影由 shadowMap 负责）
 * - 季节 / 雪埋：与旧版同语义，接线探针不变
 */
const PLANT_FRAG_ALBEDO = /* glsl */ `
{
  float micro = 0.92 + 0.16 * fract(vPlantPhase * 13.7 + vPlantRand * 31.7);
  diffuseColor.rgb *= micro;

  float patchA = sin(vPlantWorld.x * 0.16 + sin(vPlantWorld.z * 0.11) * 2.1);
  float patchB = sin(vPlantWorld.z * 0.13 + sin(vPlantWorld.x * 0.07) * 1.7);
  float patchMix = patchA * patchB * 0.5 + 0.5;

  diffuseColor.rgb *= mix(0.62, 1.0, 0.35 + 0.65 * vPlantH);

  vec3 hueCool = vec3(0.90, 1.04, 0.98);
  vec3 hueWarm = vec3(1.12, 1.02, 0.72);
  diffuseColor.rgb *= mix(hueCool, hueWarm, vPlantRand);
  diffuseColor.rgb *= mix(vec3(0.90, 0.98, 1.02), vec3(1.10, 1.02, 0.82), patchMix);
  diffuseColor.rgb *= uSeasonTint;

  if (uSnowCover > 0.001) {
    float snowK = uSnowCover * (0.85 - 0.65 * vPlantH);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.58, 0.63), snowK);
  }
}
`;

/**
 * 片元阶段：逆光透光（注入 emissivemap_fragment 之后）。
 *
 * 近似模型：视线越接近"正对太阳"，说明太阳在草的背面，
 * 薄叶把光透过来 —— 用视线与反日方向的对齐度做前向散射，
 * 越靠梢部越薄越亮。乘 diffuseColor 让透出来的光带草自己的色，
 * 乘太阳色与强度让阴天/黄昏自动变弱变暖。
 */
const PLANT_FRAG_GLOW = /* glsl */ `
{
  vec3 plantView = normalize(cameraPosition - vPlantWorld);
  float backlight = pow(clamp(dot(plantView, -normalize(uSunDirW)), 0.0, 1.0), 4.0);
  float thin = 0.30 + 0.70 * vPlantH;
  totalEmissiveRadiance += diffuseColor.rgb * uSunColorK * (backlight * thin);
}
`;

/**
 * 片元阶段：输出（替换 opaque_fragment）。
 *
 * alpha 淡出的边沿按距离收口，完全透明时 discard 省掉混合开销。
 * fog_fragment 在它之后执行（标准管线的 include 顺序），
 * 所以远处的草会淡向雾色而不是淡向透明 —— 与旧版观感一致。
 */
const PLANT_FRAG_OUTPUT = /* glsl */ `
{
  float plantFade = 1.0 - smoothstep(uFadeNear, uFadeFar, distance(vPlantWorld, cameraPosition));
  if (plantFade < 0.02) discard;
  gl_FragColor = vec4(outgoingLight, diffuseColor.a * plantFade);
}
`;

/** 一个变体的实例化网格。 */
interface CoverSlot {
  mesh: THREE.InstancedMesh;
  /** 该槽的实例总数（密度倍率作用前的原始数量） */
  count: number;
  /**
   * 全部实例的矩阵（16 × count），按原始顺序连续存放。
   * 剔除时把"近处的那批"整块拷进 mesh.instanceMatrix，
   * 所以这份源数据必须常驻（它只有几十 KB ~ 几 MB，换来的是
   * 每帧提交量从 13 万降到一万出头）。
   */
  mats: Float32Array;
  xs: Float32Array;
  zs: Float32Array;
  /** 网格桶：cellKey → 该格内的实例下标 */
  cells: Map<number, number[]>;
}

/** 地被颜色的调色板（线性空间）。 */
interface PlantPalette {
  /** 草：根部色 / 中部色 / 梢部色（按高度插值） */
  root: [number, number, number];
  mid: [number, number, number];
  tip: [number, number, number];
}

/**
 * 草的调色板。
 *
 * 三档：翡翠绿（冷）、橄榄绿（中性）、枯黄（暖）。
 * 这对应参考项目里的 pine-moss / emerald / olive / warm-sedge 四档，
 * 我们取三档 —— 秋季林地以绿为主、黄为辅。
 *
 * 全部是**线性空间**值，不能直接写 sRGB hex。
 */
const GRASS_PALETTES: PlantPalette[] = [
  // 翡翠绿（最冷，靠水/背阴处）
  { root: [0.018, 0.055, 0.028], mid: [0.055, 0.16, 0.062], tip: [0.12, 0.29, 0.10] },
  // 橄榄绿（主体）
  { root: [0.028, 0.062, 0.026], mid: [0.10, 0.20, 0.068], tip: [0.20, 0.32, 0.11] },
  // 枯黄（暖，秋季转色的部分）
  { root: [0.048, 0.058, 0.024], mid: [0.16, 0.19, 0.06], tip: [0.34, 0.30, 0.11] },
];

/**
 * 花的色系（每朵花一个色，同系内多朵微调）。
 *
 * 三组对应 FLOWERS_VIOLET / WHITE / GOLD。
 * 每组给 3 个近似色 —— 一片花丛里颜色略有差异才是真的。
 */
const FLOWER_PALETTES: [number, number, number][][] = [
  // 紫罗兰系
  [
    [0.58, 0.32, 0.86],
    [0.72, 0.40, 0.80],
    [0.46, 0.30, 0.88],
  ],
  // 白 / 淡青系
  [
    [0.88, 0.90, 0.86],
    [0.82, 0.88, 0.90],
    [0.94, 0.92, 0.84],
  ],
  // 金黄系
  [
    [0.88, 0.72, 0.24],
    [0.92, 0.80, 0.30],
    [0.84, 0.64, 0.20],
  ],
];

/** 一份撒点集合 + 对应几何/调色板的构建指令。 */
interface CoverGroup {
  name: string;
  defs: GroundCoverDef[];
  /** 生成几何的函数（每个色变体调一次） */
  build: (tint: number) => PlantGeometry;
  /** 该组有几种色变体 */
  tints: number;
  /** 是否投射阴影（草不投，蕨投） */
  castShadow: boolean;
}

export class GroundCoverField {
  readonly root = new THREE.Group();
  private readonly slots: CoverSlot[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];

  /**
   * 共享材质：所有地被组用同一份 MeshStandardMaterial。
   *
   * 旧实现每个"组 × 色档"各建一份 ShaderMaterial（最多 10 份），
   * 差异只有 uniform 值。换成标准管线后 uniform 走共享 holder 对象，
   * 一份材质就够：程序只编译一次，改季节/风只写 holder，
   * 不存在"漏掉某个变体"的可能（旧注释里那种
   * "草地变色了但花还是绿的"事故在结构上消失）。
   */
  private readonly material: THREE.MeshStandardMaterial;

  /**
   * 标准风力下的摆幅基准（米）。
   *
   * 玩家设置的 `windScale` 只是**倍率**，真正进着色器的是
   * `0.11 × scale`。分成两步是为了让"标准风"有一个可回归的常量：
   * 探针/截图对照都按 1.0 倍率跑，改基准值必须是有意的决定。
   */
  private static readonly BASE_WIND_STRENGTH = 0.11;
  /**
   * 强度映射的指数。
   *
   * 线性映射下"最大档只比标准档大一倍"，玩家把滑块拉到顶几乎看不出变化
   * （用户原话："哪怕拉到最大值的风，也感觉不明显"）。
   * 用 1.7 次方之后：标准 0.11m、最大 0.11 × 2.2^1.7 ≈ 0.42m ——
   * 对 0.3~0.5m 高的草来说，这是"整片草被压向下风向"的量级。
   */
  private static readonly WIND_EXPONENT = 1.7;
  private windScale = 1;

  /**
   * 季节通道：色相倍率 + 被雪掩埋比例。
   *
   * 共享 holder（所有地被组引用同一个 value）：切季一次改全部变体，
   * 逐个写容易漏掉"花/蕨"里的某一个 ——
   * 表现是"草地变色了但花还是绿的"，非常难查。
   */
  private readonly seasonTint = { value: new THREE.Vector3(1, 1, 1) };
  private readonly seasonSnow = { value: 0 };

  /**
   * 距离分层：内圈**全部实例不透明**，之外按 alpha 渐隐到零。
   *
   * 着色器里的 `uFadeNear/uFadeFar` 就是这两个数：40m 以内是全量、
   * 40~52m 是"部分渲染"的过渡带、52m 处不透明度归零。
   */
  private static readonly FADE_NEAR = 40;
  private static readonly FADE_FAR = 52;

  /**
   * 其余 uniform 的共享 holder。
   *
   * 用对象而不是"每帧给材质逐个写值"：holder 在材质编译前就存在，
   * `onBeforeCompile` 里直接把 holder 的**引用**挂进 shader.uniforms，
   * 于是"进游戏前就拖风力滑块/切季节"与"进游戏后再改"走同一条路，
   * 不会因为材质尚未编译而落空。
   */
  private readonly uTime = { value: 0 };
  private readonly uWindDir = { value: new THREE.Vector2(0.94, 0.34) };
  private readonly uWindStrength = { value: GroundCoverField.BASE_WIND_STRENGTH };
  /** 太阳方向（世界空间），透光项用 */
  private readonly uSunDirW = { value: new THREE.Vector3(0.36, 0.72, 0.49).normalize() };
  /** 太阳色 × 强度的透光系数（SceneManager 每帧写） */
  private readonly uSunColorK = { value: new THREE.Vector3(0.4, 0.36, 0.28) };
  private readonly uFadeNear = { value: GroundCoverField.FADE_NEAR };
  private readonly uFadeFar = { value: GroundCoverField.FADE_FAR };

  /** 每帧复用的临时对象（热路径不分配） */
  private readonly tmpSunDir = new THREE.Vector3();
  /**
   * 风向（XZ 单位向量，只用于诊断）。
   *
   * 验收脚本要能**读到**当前方向去比对四套系统是否同向 ——
   * uniform holder 虽然也是共享的，但留一份语义明确的副本让
   * windInfo 不必关心材质结构。
   */
  private readonly windDir = new THREE.Vector2(0.94, 0.34);

  constructor() {
    this.root.name = 'groundcover';
    this.material = this.track(this.createMaterial());
    this.build();
  }

  /**
   * 植被密度倍率（设置里的"低配模式"）。
   *
   * 只改 `mesh.count`，**不重建几何、不重新撒点**：撒点顺序是
   * 确定论伪随机（不按空间排序），所以"取前 N 个实例"在地图上
   * 仍是均匀的一成 —— 不会出现东半边有草、西半边裸土这种断层。
   *
   * 倍率上钳 1：这个开关只用来减负。调到 1.5 不会凭空长出 50% 的草
   * （那要重新撒点，还会连带改净空判定与顶点预算）。
   */
  setDensity(k: number): void {
    this.density = Math.max(0.05, Math.min(1, k));
    /// 强制下一帧重建提交集
    this.rebuilt = false;
  }

  /** 密度倍率（1 = 全量） */
  private density = 1;

  /**
   * 提交半径（米）。
   *
   * **必须 ≥ 淡出终点 + 重建步长**：相机两次重建之间最多移动
   * REBUILD_STEP 米，于是朝任意方向至少还留着
   * `CULL_R - REBUILD_STEP = 52m` 的已提交实例，淡出边界永远落在
   * 提交集内部。旧实现取 56 且按 56m 跨格重建，相机在一个格子里
   * 就能走出提交集（最远 79m），淡出带被硬切成一个圆 ——
   * 用户看到的"植被突然出现"就是这么来的。
   */
  private static readonly CULL_R = 60;
  /** 相机移动超过这个距离才重建提交集（跨格抖动 → 连续跟随的折中） */
  private static readonly REBUILD_STEP = 8;
  /**
   * 空间桶边长。
   *
   * 只影响重建时找候选的开销，与剔除半径解耦：按相机半径覆盖的
   * 格范围遍历，不再依赖"3×3 邻域覆盖"这种半径必须等于格边长的隐含约束。
   */
  private static readonly CELL = 20;
  /** 上次重建提交集时的相机位置（用于"移动够远才重建"） */
  private lastCX = NaN;
  private lastCZ = NaN;
  private rebuilt = false;

  private cellKey(x: number, z: number): number {
    return (Math.floor(x / GroundCoverField.CELL) << 16) ^ (Math.floor(z / GroundCoverField.CELL) & 0xffff);
  }

  /**
   * 以相机为中心重建每个槽要提交的实例集合。
   *
   * ## 为什么必须做这件事
   *
   * 地被是**一个变体一个 InstancedMesh**。地图 300m 边长后总量约 13 万丛，
   * 而相机 60m 半径只覆盖约 1.1 万 m² —— 也就是**九成以上的实例
   * 每帧都在提交，然后在片元里被淡出丢掉**。这是纯浪费，也是
   * 扩面积后帧率的主要风险点。
   *
   * ## 为什么按"移动距离"重建而不是按"跨格"
   *
   * 旧实现按 56m 跨格重建，相机在一个格子内可以走出提交集，
   * 于是前方的草先是缺失、跨格瞬间又整圈补齐 —— 表现为
   * "地面的植被突然出现"。现在提交集始终以**相机当前位置**为圆心，
   * 只有相机移动超过 REBUILD_STEP 才重建；半径留了
   * `CULL_R ≥ FADE_FAR + REBUILD_STEP` 的余量，所以两次重建之间
   * 淡出边界也永远不会被提交集截断。
   *
   * ## 为什么不是每帧重建
   *
   * 重建要拷矩阵（每个 16 float）。每帧拷一万多次是 1MB+/帧的写入，
   * 会把 CPU 顶出一个可见的尖峰。8m 的重建间隔下，正常步行约
   * 每 1~2 秒一次，摊销成本可以忽略。
   */
  cullTo(camX: number, camZ: number): void {
    if (this.rebuilt) {
      const mx = camX - this.lastCX;
      const mz = camZ - this.lastCZ;
      if (mx * mx + mz * mz < GroundCoverField.REBUILD_STEP * GroundCoverField.REBUILD_STEP) return;
    }
    this.lastCX = camX;
    this.lastCZ = camZ;
    this.rebuilt = true;

    const R = GroundCoverField.CULL_R;
    const CELL = GroundCoverField.CELL;
    const r2 = R * R;
    /**
     * 覆盖半径所需的格范围。
     *
     * 桶边长与半径解耦后，不能再假设"3×3 邻域必然覆盖" ——
     * 半径 60m 而格 20m 时，邻域是 7×7 左右，必须按范围遍历。
     */
    const minGX = Math.floor((camX - R) / CELL);
    const maxGX = Math.floor((camX + R) / CELL);
    const minGZ = Math.floor((camZ - R) / CELL);
    const maxGZ = Math.floor((camZ + R) / CELL);

    for (const s of this.slots) {
      const dst = s.mesh.instanceMatrix.array as Float32Array;
      const limit = Math.round(s.count * this.density);
      let w = 0;
      outer: for (let gx = minGX; gx <= maxGX; gx++) {
        for (let gz = minGZ; gz <= maxGZ; gz++) {
          const key = (gx << 16) ^ (gz & 0xffff);
          const bucket = s.cells.get(key);
          if (!bucket) continue;
          for (const i of bucket) {
            if (i >= limit) continue;
            const ddx = s.xs[i] - camX;
            const ddz = s.zs[i] - camZ;
            if (ddx * ddx + ddz * ddz > r2) continue;
            /**
             * **必须从 s.mats（常驻源数组）读，不能从 dst 自己拷。**
             *
             * 上一版写成 `dst.copyWithin(w*16, i*16, ...)`，第一次重建
             * 看着是对的，但它把结果写回了同一块 buffer —— 于是实例 i
             * 的矩阵不再位于下标 i，第二次重建读到的是**已被覆盖的
             * 别的实例**，越跑越乱，表现为"转个头草就没了"。
             * 源与目标必须分开，这是原地压缩的经典坑。
             */
            dst.set(s.mats.subarray(i * 16, i * 16 + 16), w * 16);
            w++;
            if (w >= limit) break outer;
          }
        }
      }
      s.mesh.count = w;
      s.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** 当前实例数（验收用：低配档必须真的少画了）。 */
  get densityInfo(): { slots: number; drawn: number; total: number } {
    let drawn = 0;
    let total = 0;
    for (const s of this.slots) {
      drawn += s.mesh.count;
      total += Math.round(s.count * this.density);
    }
    return { slots: this.slots.length, drawn, total };
  }

  /**
   * 风力倍率（设置项的唯一落地点之一，另一个是 LeafField）。
   *
   * 只改 uniform：草的摆幅是纯顶点位移，改强度零成本、无闪烁。
   * 上钳 2.2 / 下钳 0.2 与 `settings.ts` 的校验区间保持一致 ——
   * 两边不一致会出现"设置里拖到 0 但草还在抖"这种假生效。
   */
  setWindScale(scale: number, dirX = 0.94, dirZ = 0.34): void {
    this.windScale = Math.min(2.2, Math.max(0.2, scale));
    const s = GroundCoverField.BASE_WIND_STRENGTH
            * Math.pow(this.windScale, GroundCoverField.WIND_EXPONENT);
    this.windDir.set(dirX, dirZ);
    const len = this.windDir.length();
    if (len > 1e-6) this.windDir.multiplyScalar(1 / len);
    /**
     * 写共享 holder 即可（所有地被组共用一份材质）：
     * 四套系统（草/树冠/雨/飘落物）必须是同一个方向，
     * 否则会出现"雨往左斜、草往右倒"——比没有风更假。
     */
    this.uWindStrength.value = s;
    this.uWindDir.value.copy(this.windDir);
  }

  /** 当前风通道（诊断/验收用） */
  get windInfo(): { scale: number; strength: number; dir: [number, number] } {
    return {
      scale: this.windScale,
      strength: GroundCoverField.BASE_WIND_STRENGTH
        * Math.pow(this.windScale, GroundCoverField.WIND_EXPONENT),
      dir: [this.windDir.x, this.windDir.y],
    };
  }

  /**
   * 季节：草色倍率 + 被雪掩埋。
   *
   * 冬天草不是"消失"，而是**根部被雪埋住、梢部还露在外面** ——
   * 片元里按 `vHeight` 加权混向雪色，所以近处能看到雪里的枯草尖。
   * 直接把草整片变白或整片隐藏都不对：前者像白漆，后者像被剃了。
   */
  setSeason(tint: [number, number, number], snow: number, flowers: boolean): void {
    this.seasonTint.value.set(tint[0], tint[1], tint[2]);
    this.seasonSnow.value = Math.min(1, Math.max(0, snow));

    /**
     * 花与蕨的分组可见性。
     *
     * - **花只在春天开**（季节表 `flowers`）。夏天/秋天继续开着，
     *   草地上会一直铺着一层彩色噪点 —— 每朵花在远处只有几个像素，
     *   饱和度再高一点就像一地 LED。
     * - **蕨在冬天隐藏**：红褐色的枯蕨立在雪里非常扎眼。
     * - 草可以在雪里露枯尖（不整组关），由顶点着色器按实例稀疏化。
     *
     * 按 mesh 名判定而不是再传一份分组表：名字由 `build()` 统一生成
     * （`cover-flower-*` / `cover-fern-*`），加新花组只要沿用命名就生效。
     */
    for (const slot of this.slots) {
      const n = slot.mesh.name;
      if (n.includes('flower')) slot.mesh.visible = flowers && snow < 0.5;
      else if (n.includes('fern')) slot.mesh.visible = snow < 0.5;
    }
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  private build(): void {
    const groups: CoverGroup[] = [
      {
        name: 'grass-low',
        defs: GRASS_LOW,
        /**
         * 低草：原型 1.06m × 实例 scale 0.30~0.52 = **0.32~0.55m**。
         *
         * heightScale 必须给 1.0，不要再在几何上缩一次。
         * 曾经写成 buildGrassTuft(0.46)，再乘实例 scale 0.43 ——
         * 双重缩放得到 0.20m，草几乎贴在地上，俯视时只剩一层绿噪点。
         * 现在约定：**几何即原型尺寸，最终高度全由实例 scale 决定**，
         * 于是 scale 的数值就是米数，验收时可以直接读出来核对。
         */
        build: () => buildGrassTuft(1),
        tints: 3,
        castShadow: false,
      },
      {
        name: 'grass-mid',
        defs: GRASS_MID,
        /// 中草：原型 1.06m × 实例 scale 0.55~0.82 = **0.58~0.87m**
        build: () => buildGrassTuft(1),
        tints: 3,
        castShadow: false,
      },
      {
        name: 'grass-tall',
        defs: GRASS_TALL,
        /// 高草：原型 1.06m × 实例 scale 0.78~1.10 = **0.83~1.17m**
        build: () => buildGrassTuft(1),
        tints: 3,
        castShadow: false,
      },
      {
        name: 'flower-violet',
        defs: FLOWERS_VIOLET,
        build: () => buildFlowerCluster(FLOWER_PALETTES[0]),
        tints: 1,
        castShadow: false,
      },
      {
        name: 'flower-white',
        defs: FLOWERS_WHITE,
        build: () => buildFlowerCluster(FLOWER_PALETTES[1]),
        tints: 1,
        castShadow: false,
      },
      {
        name: 'flower-gold',
        defs: FLOWERS_GOLD,
        build: () => buildFlowerCluster(FLOWER_PALETTES[2]),
        tints: 1,
        castShadow: false,
      },
      {
        name: 'fern',
        defs: FERNS,
        /// 蕨：原型即 1.35 倍（叶展 0.92~1.35m、高约 0.6m），实例 scale 0.85~1.45
        build: () => buildFern(1.35),
        tints: 1,
        /// 蕨是唯一投阴影的地被：它够高够厚，投影能柔化墙角
        castShadow: true,
      },
    ];

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    for (const group of groups) {
      if (group.defs.length === 0) continue;

      for (let tint = 0; tint < group.tints; tint++) {
        /// 只取该 tint 的实例
        const defs = group.defs.filter((d) => d.tint === tint);
        if (defs.length === 0) continue;

        const geo = this.track(toBufferGeometry(group.build(tint)));

        /**
         * 顶点色已被几何烘好（草的绿、花的花色）。
         * 但草需要按 tint 换成不同调色板 —— 几何里的颜色是固定的。
         *
         * 做法：在几何生成之后**重写 color 属性**。
         * 这样同一份几何函数可以服务三种配色，不必生成三份几何。
         */
        if (group.name.startsWith('grass')) {
          this.applyGrassPalette(geo, GRASS_PALETTES[tint]);
        }

        const mesh = new THREE.InstancedMesh(geo, this.material, defs.length);
        mesh.name = `cover-${group.name}-${tint}`;
        mesh.castShadow = group.castShadow;
        /**
         * **关掉 Three 的视锥剔除**，改由本类的距离分块负责。
         *
         * InstancedMesh 的可见性判定用一份**缓存的包围球**。而我们的
         * 剔除会把"当前近处的实例"压缩到 buffer 前段并改 count ——
         * 缓存球还是按原始全量算的,与压缩后的实际内容脱节,于是
         * 转头时整个 mesh 会被误判成"不在视锥内"而**一次性消失**
         * (用户报的"转个角度视角里的植被就没了")。
         *
         * 这里不靠重算包围球解决:那要在每次重建后遍历上万个实例,
         * 等于把省下的开销还回去。既然提交集已经是"相机 56m 半径",
         * 视锥剔除对这些 mesh 没有额外价值,直接关掉最干净。
         */
        mesh.frustumCulled = false;
        /**
         * 接收阴影是本次重做的核心收益：树冠（本次起真投影）、
         * 建筑、围墙的影子会落在草地上 —— 旧版 receiveShadow=false，
         * 草地永远和太阳一样亮，这是植被"假"的最大来源。
         */
        mesh.receiveShadow = true;

        const n = defs.length;
        const mats = new Float32Array(n * 16);
        const xs = new Float32Array(n);
        const zs = new Float32Array(n);
        const cells = new Map<number, number[]>();

        for (let i = 0; i < n; i++) {
          const d = defs[i];
          /// y 用地形快照（草/花要跟着坡走，见 GroundCoverDef.y）
          pos.set(d.x, d.y, d.z);
          q.setFromAxisAngle(up, d.rotY);
          scl.set(d.scale, d.scale, d.scale);
          m.compose(pos, q, scl);
          mesh.setMatrixAt(i, m);
          m.toArray(mats, i * 16);
          xs[i] = d.x;
          zs[i] = d.z;
          const key = this.cellKey(d.x, d.z);
          const bucket = cells.get(key);
          if (bucket) bucket.push(i);
          else cells.set(key, [i]);
        }
        mesh.instanceMatrix.needsUpdate = true;

        /**
         * 包围球放大：草的风摆动会超出原始几何范围。
         *
         * 不放大时，屏幕边缘会出现"草在视锥边缘突然消失"。
         * 摆动幅度约 0.11m，加上花的高度，1.6 倍足够。
         */
        const bs = geo.boundingSphere;
        if (bs) bs.radius *= 1.6;

        this.root.add(mesh);
        this.slots.push({ mesh, count: defs.length, mats, xs, zs, cells });
      }
    }
  }

  /**
   * 按高度把草的顶点色重写成 root→mid→tip 的渐变。
   *
   * 高度来自 **uv.x**（由 `pack()` 写入），不是 color.r。
   *
   * 这里曾经读 color.r，代价是 `pack()` 必须把高度覆盖到 color.r 上 ——
   * 而那会连带毁掉所有不走本函数的组（花/蕨）：它们的红通道被
   * 高度顶掉，花冠因此渲染成红褐色。现在高度只有 uv.x 一个来源，
   * 顶点色保持几何构建时的原值。
   */
  private applyGrassPalette(geo: THREE.BufferGeometry, pal: PlantPalette): void {
    const colorAttr = geo.getAttribute('color') as THREE.BufferAttribute;
    const uvAttr = geo.getAttribute('uv') as THREE.BufferAttribute;
    const n = colorAttr.count;
    const arr = colorAttr.array as Float32Array;

    for (let i = 0; i < n; i++) {
      /// 归一化高度（0 = 根、1 = 梢）
      const t = uvAttr.getX(i);
      /// root → mid → tip 两段线性插值
      let c: [number, number, number];
      if (t < 0.5) {
        const k = t / 0.5;
        c = [
          pal.root[0] + (pal.mid[0] - pal.root[0]) * k,
          pal.root[1] + (pal.mid[1] - pal.root[1]) * k,
          pal.root[2] + (pal.mid[2] - pal.root[2]) * k,
        ];
      } else {
        const k = (t - 0.5) / 0.5;
        c = [
          pal.mid[0] + (pal.tip[0] - pal.mid[0]) * k,
          pal.mid[1] + (pal.tip[1] - pal.mid[1]) * k,
          pal.mid[2] + (pal.tip[2] - pal.mid[2]) * k,
        ];
      }
      arr[i * 3] = c[0];
      arr[i * 3 + 1] = c[1];
      arr[i * 3 + 2] = c[2];
    }
    colorAttr.needsUpdate = true;
  }

  /**
   * 标准材质 + 注入（见文件头的四段 GLSL 注入说明）。
   *
   * 参数选择的理由：
   * - vertexColors：草的颜色（含三种调色板）由几何顶点色承载
   * - DoubleSide：草叶是单层三角面；背面法线翻转由标准管线的
   *   normal_fragment_begin 在 DOUBLE_SIDED 下自动处理
   * - transparent + depthWrite：淡出用 alpha 混合，但植被有厚度，
   *   深度照写（关掉会让后排草透过前排草，像一层绿雾）
   * - roughness 0.88：草叶有蜡质微光但绝不反光成塑料；
   *   metalness 0
   */
  private createMaterial(): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: true,
    });

    mat.onBeforeCompile = (shader) => {
      /// 共享 holder 直接挂引用：改字段即改 uniform
      shader.uniforms.uTime = this.uTime;
      shader.uniforms.uWindDir = this.uWindDir;
      shader.uniforms.uWindStrength = this.uWindStrength;
      shader.uniforms.uSnowCover = this.seasonSnow;
      shader.uniforms.uSeasonTint = this.seasonTint;
      shader.uniforms.uSunDirW = this.uSunDirW;
      shader.uniforms.uSunColorK = this.uSunColorK;
      shader.uniforms.uFadeNear = this.uFadeNear;
      shader.uniforms.uFadeFar = this.uFadeFar;

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${PLANT_VERT_PARS}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${PLANT_VERT_MAIN}`);

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${PLANT_FRAG_PARS}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>\n${PLANT_FRAG_ALBEDO}`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>\n${PLANT_FRAG_GLOW}`,
        )
        .replace('#include <opaque_fragment>', PLANT_FRAG_OUTPUT);
    };

    /**
     * 独立 program cache key：与地面/树皮/树冠的注入材质区分开。
     * 撞 key 的表现是"地面用上了草的风"，本项目已踩过一次。
     */
    mat.customProgramCacheKey = () => 'plant-standard';

    /**
     * 验收通道：把共享 holder 挂上 userData。
     *
     * e2e-groundcover 曾直接读旧自定义材质的 `uniforms`；换成标准材质
     * 后 shader.uniforms 只在编译回调里存在，验收就没法取样了。
     * 这里暴露的是**同一批 holder 引用**（改哪边都同步），
     * 与叶冠的 `foliageUniforms`、树干的 `treeWindUniforms` 同一模式。
     */
    mat.userData.plantUniforms = {
      uTime: this.uTime,
      uWindStrength: this.uWindStrength,
      uSunDirW: this.uSunDirW,
      uSunColorK: this.uSunColorK,
    };
    return mat;
  }

  /**
   * 每帧更新。
   *
   * 光照不再从这里逐材质写 —— 标准管线直接用场景里的太阳/半球光/IBL
   * 与 shadowMap。这里只更新与植被自身有关的共享 uniform：
   * 风的时间基与太阳方向/强度（透光项用）。
   *
   * @param time 视觉时间（秒）—— 可被 freezeClock 冻结，
   *             冻结时草与树一起停，验收截图差分才不被摆动污染
   * @param env 天气环境参数（太阳方向/颜色/强度）
   */
  update(
    time: number,
    env: {
      sunDir: [number, number, number];
      sunColor: [number, number, number];
      sunIntensity: number;
    },
    camX = 0,
    camZ = 0,
  ): void {
    /// 先做距离剔除：跨一格才真正重建，其余帧这里只是一次整数比较
    this.cullTo(camX, camZ);
    this.uTime.value = time;

    /// 太阳方向归一化一次就够（透光项与树冠共用同一套语义）
    const sunDir = this.tmpSunDir
      .set(env.sunDir[0], env.sunDir[1], env.sunDir[2])
      .normalize();
    this.uSunDirW.value.copy(sunDir);

    /**
     * 透光系数：太阳色 × 强度 × 经验衰减。
     *
     * 不透光（k=0）时草在逆光下是一坨死绿；过强会像自发光。
     * 0.15 的标定：晴天（强度 4.2 → k 0.63）逆光时亮部约提升
     * 反照率的六成，与参考照片里"逆光草叶发亮但不过曝"接近。
     * 下钳 0.18 保证阴天（1.8）也有柔和的透光。
     */
    const k = Math.min(0.7, Math.max(0.18, env.sunIntensity * 0.15));
    this.uSunColorK.value.set(
      env.sunColor[0] * k,
      env.sunColor[1] * k,
      env.sunColor[2] * k,
    );
  }

  /** 地被总丛数（诊断用）。 */
  get plantCount(): number {
    let n = 0;
    for (const s of this.slots) n += s.count;
    return n;
  }

  /** draw call 数（诊断用）。 */
  get drawCalls(): number {
    return this.slots.length;
  }

  /** 逐变体明细（验收用）。 */
  get slotInfo(): { name: string; count: number }[] {
    return this.slots.map((s) => ({ name: s.mesh.name, count: s.count }));
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.root.clear();
  }
}