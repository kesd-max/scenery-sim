/**
 * 程序化 IBL（图像基础光照）环境贴图。
 *
 * ## 为什么必须要它
 *
 * Three.js 的 MeshStandardMaterial 在 `metalness > 0` 时：
 *   漫反射项 × (1 - metalness)   → 金属几乎不参与漫反射
 *   镜面项采样 envMap            → 没有 envMap 就采样不到任何东西
 *
 * 两者相乘的结果是**纯金属变成黑块**。本项目现状：
 *   container   metalness 0.35
 *   windowSill  metalness 0.50
 *   doorFrame   metalness 0.40
 * 这三类材质在没有 envMap 的情况下只能靠半球光"照着漫反射"，金属感完全丢失，
 * 观感是一片脏灰（实测墙面 rgb 136,117,70，饱和度低且偏黄）。
 *
 * 参考实现（Hill Pass Trail）的解法是在每个像素的片元着色器里手写
 * `sampleRainyIBL()` —— 函数式近似环境光。那个做法在原生 WebGL 里成立，
 * 但在 Three.js 里没必要：`PMREMGenerator` 能把一张立方图预过滤成
 * 各粗糙度级别的 mipmap，运行时零成本采样，还能被 PBR 着色器正确使用。
 *
 * ## 做法
 *
 * 1. 用 `CubeCamera` 把**天空穹顶**渲染进一张立方图 —— 不需要另外写天空代码，
 *    直接复用玩家看到的那片天，环境光与视觉天空严格一致。
 * 2. 地面方向（立方图下半球）天空着色器输出的是地平线色，但真实环境里
 *    地面会反射回"土黄/草绿"的有色光。所以在烘焙前，往场景里临时加一块
 *    大地面配色的内翻球罩，只影响烘焙、不影响正片渲染。
 * 3. `PMREMGenerator.fromCubemap()` 预过滤，赋给 `scene.environment`。
 * 4. 烘焙完成后立刻销毁临时对象，显存不残留。
 *
 * ## 为什么只烘焙一次
 *
 * 天空是静态的（只有云在缓慢漂移）。环境光的低频分量几秒钟才变化一点点，
 * 每帧重烘焙 PMREM 要几十毫秒，完全不值得。云漂移对 IBL 的影响
 * 肉眼不可辨，所以烘焙一次就够。
 */

import * as THREE from 'three';

export interface EnvBakeOptions {
  renderer: THREE.WebGLRenderer;
  /** 参与烘焙的天空对象（会被临时移到原点上） */
  skyMesh: THREE.Mesh;
  /** 烘焙后立方图的分辨率（每面） */
  size?: number;
  /**
   * 下半球（地面方向）的回弹色。
   * 不设会让朝下的面只收到天空色 —— 而现实里朝下的面收到的是地面反射的土色，
   * 这里给一个偏暖的灰绿来模拟湿土/草地。
   */
  groundBounce?: THREE.Color;
}

export interface EnvBakeResult {
  /** 可直接赋给 scene.environment 的预过滤贴图 */
  texture: THREE.Texture;
  dispose(): void;
}

/**
 * 把天空烘焙成 PMREM 环境贴图。
 *
 * 注意：调用前 `skyMesh` 必须已经在场景里（或至少几何体有效），
 * 且它的材质不能依赖相机位置（本项目天空只有方向依赖，满足条件）。
 */
export function bakeSkyEnvironment(options: EnvBakeOptions): EnvBakeResult {
  const { renderer, skyMesh } = options;
  const size = options.size ?? 256;
  const groundBounce = options.groundBounce ?? new THREE.Color(0x6b6650);

  // ---- 1. 临时场景：只有天空 + 地面回弹罩 ----
  const tmpScene = new THREE.Scene();

  // 天空本来挂在主场景里并有位置更新；烘焙时挪到原点，保证立方图以原点为中心
  const prevParent = skyMesh.parent;
  const prevPosition = skyMesh.position.clone();
  tmpScene.add(skyMesh);
  skyMesh.position.set(0, 0, 0);

  /**
   * 地面回弹罩：一个内翻的球，只覆盖下半球。
   *
   * 用 `phiStart/phiLength` 切出下半球而不是整球垫一层地面，
   * 是因为立方图的下半部分需要"渐变的土色"而不是一块平色板 ——
   * 球罩内壁自带从赤道到极点的渐变，正好模拟地面由远及近的色温变化。
   *
   * 材质用 MeshBasicMaterial（不受光），颜色已按线性空间给值：
   * 地面反照率约 0.20，环境光把它照亮后向上反弹的光大致在这个量级。
   */
  const groundGeo = new THREE.SphereGeometry(
    size * 0.5,
    16,
    12,
    Math.PI,      // phiStart：只切下半球
    Math.PI,
    0,
    Math.PI / 2,
  );
  const groundMat = new THREE.MeshBasicMaterial({
    color: groundBounce.clone().multiplyScalar(0.30),
    side: THREE.BackSide,
    fog: false,
  });
  const groundShell = new THREE.Mesh(groundGeo, groundMat);
  tmpScene.add(groundShell);

  // ---- 2. 用 CubeCamera 抓立方图 ----
  const cubeRT = new THREE.WebGLCubeRenderTarget(size, {
    type: THREE.HalfFloatType, // HDR：天空有 >1 的值，8bit 会截断高光
    generateMipmaps: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });

  const cubeCamera = new THREE.CubeCamera(1, 4000, cubeRT);
  cubeCamera.position.set(0, 0, 0);

  // 渲染器的 tone mapping 不能在烘焙时生效：否则环境贴图会被压暗一次，
  // 赋回 scene.environment 后又被压一次，整体亮度掉两档。
  const prevToneMapping = renderer.toneMapping;
  const prevTarget = renderer.getRenderTarget();
  renderer.toneMapping = THREE.NoToneMapping;

  try {
    cubeCamera.update(renderer, tmpScene);
  } finally {
    renderer.toneMapping = prevToneMapping;
    renderer.setRenderTarget(prevTarget);
    // 还原天空到主场景
    if (prevParent) prevParent.add(skyMesh);
    skyMesh.position.copy(prevPosition);
    groundGeo.dispose();
    groundMat.dispose();
  }

  // ---- 3. PMREM 预过滤 ----
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();
  const envRT = pmrem.fromCubemap(cubeRT.texture);

  // 立方图与生成器都可以立刻释放：PMREM 结果已经是一张独立的 2D 贴图
  cubeRT.dispose();
  pmrem.dispose();

  return {
    texture: envRT.texture,
    dispose() {
      envRT.dispose();
    },
  };
}

/**
 * 兜底：无法烘焙时（如渲染器异常）用一张纯色环境贴图代替。
 *
 * 有 envMap 但内容平坦，仍然比"完全没有 envMap"好得多：
 * 至少金属会呈现统一的天空色，而不是黑块。
 */
export function createFallbackEnvironment(
  renderer: THREE.WebGLRenderer,
  skyColor: THREE.Color,
): EnvBakeResult {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const scene = new THREE.Scene();
  scene.background = skyColor.clone();

  // fromScene 会渲染这个极简场景（只有背景色）→ 得到均匀环境
  const envRT = pmrem.fromScene(scene, 0, 0.1, 100);
  pmrem.dispose();

  return {
    texture: envRT.texture,
    dispose() {
      envRT.dispose();
    },
  };
}