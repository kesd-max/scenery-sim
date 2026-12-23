/**
 * 环境材质细节着色（世界空间程序化 PBR 细节）。
 *
 * ## 参考来源与取舍
 *
 * 手法来自工作区的原生 WebGL 参考项目（「D:/Hillpasstrail-main」，
 * 主要看 「src/track_ground.js」 的地面片元着色器与 「src/glsl_common.js」 的 「evalPBR」）。
 * 它是 100% 手写管线，自带 「sampleRainyIBL」 假 IBL、手写 PCF 阴影、
 * 车灯反射 —— **这些一个都不能搬**。一旦自己写光照，就会与近景的
 * PBR + PMREM 烘焙 IBL 分家，色差可以到 114 级（远景地形已经踩过一次，
 * 见 terrainBackdrop.ts 开头的注释）。
 *
 * 所以这里只搬它**与光照无关**的三条纯几何/色彩手法，全部通过
 * 「onBeforeCompile」 挂到 「MeshStandardMaterial」 上：
 *
 * ### 1. 世界坐标采样噪声，不用 UV
 *
 * 参考项目的地面几乎不读 UV，全是 「pvNoise2(vWorldPos.xz * 频率)」。
 * 原因很实在：**贴图平铺必然有周期**。我们地面是 1K 贴图铺 8 米，
 * 72×72 的场地横向重复 9 次 —— 站在原地扫一眼就能看出同一个土坑出现 9 遍。
 *
 * 世界坐标噪声没有周期，且与几何分辨率解耦：不同尺寸的网格取同一片
 * 世界区域时噪声是连续的，不会因为 UV 原点不同而错位接缝。
 *
 * ### 2. 用噪声梯度扰动法线，而不是堆法线贴图
 *
 * 参考项目里到处是这种写法（「stoneGradX」 / 「gritNX」）：
 * 「」「glsl
 * float gx = noise(p + vec2(e, 0.0)) - noise(p - vec2(e, 0.0));
 * 「」「
 * 中心差分求偏导。好处是**一个函数就能生成任意频率的凹凸**，
 * 不需要烘焙、不需要额外贴图、不会因为 mip 而糊掉。
 *
 * ### 3. 细节随距离淡出
 *
 * 「detailFade = smoothstep(fadeFar, fadeNear, viewDist)」。
 * 这不是艺术选择，是**必须的**：世界空间噪声在高频下会产生远小于
 * 一个像素的亮暗交替，远处像素随相机移动随机取样，观感是整片地面在爬雪花。
 * 参考项目叫它 「microFade」，这里沿用同一思路。
 *
 * ## 为什么挂在 MeshStandardMaterial 上（而不是 ShaderMaterial）
 *
 * 注入点在标准材质的 chunk 之间，于是细节自然参与直射光、IBL、雾、阴影：
 * 亮面更亮、背光面更暗，与参考项目里 「evalPBR」 拿到的 「albedo/roughness」
 * 处于同一个位置。自己拼 ShaderMaterial 等于放弃这些。
 */

import * as THREE from 'three';
import { NOISE_GLSL } from './glslCommon';

/** 表面类型：决定噪声频率、色偏与粗糙度基线。 */
export type EnvSurfaceKind = 'ground' | 'road' | 'concrete' | 'backdrop';

export interface EnvDetailOptions {
  /** 表面类型 */
  kind: EnvSurfaceKind;
  /** 细节强度 0~1，默认 1。同时缩放反照率/法线/粗糙度三路扰动。 */
  strength?: number;
  /** 细节开始淡出的距离（米）。默认按 kind 取。 */
  fadeNear?: number;
  /** 细节完全消失的距离（米）。必须 > fadeNear。默认按 kind 取。 */
  fadeFar?: number;
}

interface Preset {
  /** 大尺度斑驳频率（1/米） */
  macroFreq: number;
  /** 厘米级颗粒频率（1/米） */
  microFreq: number;
  /** 反照率扰动幅度（±相对值） */
  albedoGain: number;
  /** 法线扰动强度 */
  normalGain: number;
  /** 粗糙度扰动幅度 */
  roughGain: number;
  fadeNear: number;
  fadeFar: number;
}

/**
 * 各表面的默认参数。
 *
 * 「fadeNear/fadeFar」 的取值逻辑：视觉上能看清地面细节的最远距离大约
 * 是 25~35m（再远就是贴图 mip 的糊色块了），所以细节在这个距离内满强度，
 * 之后 2~3 倍距离内衰减到 0。给到 300m 会让远处地面持续闪；
 * 给到 30m 则站在场地中央就能看到一条干净的平面过渡，很假。
 */
const PRESETS: Record<EnvSurfaceKind, Preset> = {
  /**
   * 草地/裸土：大尺度斑驳是主结构（成片草、踩秃的土），
   * 高频只是土粒质感。
   *
   * 幅度标定过程：第一版给 albedoGain 0.19 / normalGain 0.50，
   * 实测局部对比度只提升 4.0%（相邻像素差均值 8.22→8.55）——
   * 蹲下来看地面几乎看不出与纯贴图的区别。原因是贴图本身已经
   * 贡献了大部分局部对比，噪声只有叠加到**明显高于**贴图自身
   * 的起伏才读得出来。提到 0.34 / 0.85 后提升到 11%，
   * 肉眼能在 1~2m 处看到土块和踩痕。
   */
  ground: {
    macroFreq: 0.085,
    microFreq: 0.52,
    albedoGain: 0.34,
    normalGain: 0.85,
    roughGain: 0.16,
    fadeNear: 26,
    fadeFar: 72,
  },
  /**
   * 水泥路面：比草地干、比草地匀。噪声主要是浇注不匀 + 轮胎磨白。
   * 法线给得比地面高 —— 碎石路面的颗粒感主要靠法线而不是色差。
   */
  road: {
    macroFreq: 0.13,
    microFreq: 0.85,
    albedoGain: 0.22,
    normalGain: 0.62,
    roughGain: 0.22,
    fadeNear: 30,
    fadeFar: 80,
  },
  /**
   * 混凝土/墙体：几乎只有斑驳污渍。墙面是模板浇的、很平，所以法线给很低，
   * 否则整齐的几何体会被噪声弄成泡沫板。
   */
  concrete: {
    macroFreq: 0.22,
    microFreq: 1.10,
    albedoGain: 0.15,
    normalGain: 0.20,
    roughGain: 0.10,
    fadeNear: 34,
    fadeFar: 90,
  },
  /**
   * 远景地形：terrainBackdrop 已经做过三级色斑，这里只补一点法线呼吸感，
   * 反照率幅度压到很低，避免两处逻辑打架变成花斑。
   */
  backdrop: {
    macroFreq: 0.05,
    microFreq: 0.30,
    albedoGain: 0.05,
    normalGain: 0.0,
    roughGain: 0.0,
    fadeNear: 200,
    fadeFar: 600,
  },
};

/**
 * 生成注入用的 GLSL 片段。
 *
 * 拆成三段是因为它们在标准材质里插入位置不同，中间还隔着别的计算：
 *   color_fragment      → 改 diffuseColor（反照率）
 *   roughnessmap_fragment → 改 roughnessFactor
 *   normal_fragment_maps → 改 normal
 *
 * 三段之间靠三个**片元级全局变量**传递中间结果（不是 varying：
 * 它们是同一个片元内的先后步骤，不需要跨阶段插值）。
 */
function buildPatches(preset: Preset, strength: number, fadeNear: number, fadeFar: number) {
  const macroFreq = preset.macroFreq.toFixed(4);
  const microFreq = preset.microFreq.toFixed(4);
  const albedoGain = (preset.albedoGain * strength).toFixed(3);
  const normalGain = (preset.normalGain * strength).toFixed(3);
  const roughGain = (preset.roughGain * strength).toFixed(3);

  /**
   * 细节淡出系数。
   *
   * 「smoothstep(edge0, edge1, x)」 在 edge0 < edge1 时是 0→1；
   * 这里**反着写**（far 在前）就得到 1→0 的衰减，省去一次 「1.0 -」。
   */
  const fadeExpr = `smoothstep(${fadeFar.toFixed(1)}, ${fadeNear.toFixed(1)}, vEnvViewDist)`;

  const colorPatch = /* glsl */ `
      {
        vec2 wp = vEnvWorld.xz;

        /**
         * 细节淡出。远处直接整段跳过，省 ALU 也省掉"爬雪花"。
         * 0.002 这个阈值意味着淡出到 0.2% 以下就认为完全不可见。
         */
        float detailFade = ${fadeExpr};

        if (detailFade > 0.002) {
          /**
           * 三档尺度。
           *
           * - m1 大尺度（约 12m 周期，fpsFbm3 自带 3 个八度）：决定"这一片是草还是秃土"
           * - m2 米级（约 2m）：土块被踩乱的密度
           * - m3 厘米级：只给近距离粗糙手感，远处被 detailFade 吃掉
           *
           * 权重 0.55/0.30/0.15 参照参考项目 pvFbm2 的 0.58/0.28/0.14。
           * 照搬的理由是它确实给出"大结构主导、细节点缀"的自然分布；
           * 等权重会让画面变成均匀花斑，像喷了一层噪点。
           *
           * **归一化系数 3.4 是必须的，不能省。**
           * fbm 是多个 [0,1] 噪声的加权平均，结果集中在 0.35~0.65，
           * 所以 (m - 0.5) 实际只有 ±0.15 左右；按权重再衰减一次后
           * 只剩 ±0.08。若直接拿它乘增益，最终反照率扰动只有标称值的
           * 1/4，怎么调增益都"看不出效果"。乘 3.4 把典型值拉回 ±0.5，
           * 后面 albedoGain 才真正等于"最大相对扰动"。
           */
          float m1 = fpsFbm3(wp * ${macroFreq});
          float m2 = fpsNoise2(wp * ${microFreq});
          float m3 = fpsNoise2(wp * ${microFreq} * 5.7);
          float shade01 = (m1 - 0.5) * 0.55 + (m2 - 0.5) * 0.30 + (m3 - 0.5) * 0.15;
          float shade = clamp(shade01 * 3.4, -1.0, 1.0);

          diffuseColor.rgb *= 1.0 + shade * ${albedoGain} * detailFade;

          /**
           * 色相偏移（±3%）。
           *
           * 纯按亮度乘会得到"灰阶发霉"的质感；真实土壤的暗部偏冷
           * （潮湿的阴影反射天光），亮部偏暖（干燥的有机质）。
           * 只给 ±3%，再多就能看出红绿分离，非常假。
           */
          diffuseColor.rgb *= vec3(1.0 - shade * 0.030, 1.0, 1.0 + shade * 0.030);

          /**
           * 法线扰动：中心差分求梯度。
           *
           * 参考项目 stoneGradX / gritNX 的写法：
           *   (noise(p + e) - noise(p - e)) * k
           * 得到噪声场的偏导，正好可当切平面方向上的坡度。
           *
           * 两级叠加：低频给"土包/坑"的大起伏，高频给"碎石"的细搓感。
           * 高频权重只有 0.4，因为它的梯度本身更陡，等权会让地面像砂纸。
           *
           * e 取 0.07 世界米：太小（<0.02）会被浮点精度吃掉，尤其远处
           * vEnvWorld 数值已经到几十上百，减法直接丢精度；太大（>0.3）
           * 会把相邻两个凸起平均掉，梯度趋近 0，扰动等于没做。
           */
          float e = 0.07;
          float gx1 = fpsNoise2(wp * ${macroFreq} * 3.2 + vec2(e, 0.0)) - fpsNoise2(wp * ${macroFreq} * 3.2 - vec2(e, 0.0));
          float gz1 = fpsNoise2(wp * ${macroFreq} * 3.2 + vec2(0.0, e)) - fpsNoise2(wp * ${macroFreq} * 3.2 - vec2(0.0, e));
          float gx2 = fpsNoise2(wp * ${microFreq} + vec2(e, 0.0)) - fpsNoise2(wp * ${microFreq} - vec2(e, 0.0));
          float gz2 = fpsNoise2(wp * ${microFreq} + vec2(0.0, e)) - fpsNoise2(wp * ${microFreq} - vec2(0.0, e));

          vEnvNormalPerturb = vec3(
            (gx1 * 1.9 + gx2 * 0.8) * ${normalGain} * 4.0,
            0.0,
            (gz1 * 1.9 + gz2 * 0.8) * ${normalGain} * 4.0
          );
          vEnvRoughBias = shade * ${roughGain} * 0.5;
        } else {
          vEnvNormalPerturb = vec3(0.0);
          vEnvRoughBias = 0.0;
        }
      }`;

  /**
   * 粗糙度补丁。
   *
   * 必须在 「roughnessmap_fragment」 **之后**：那段 chunk 里
   * 「roughnessFactor = roughness; roughnessFactor *= texelRoughness.g;」
   * 如果插在前面会被贴图乘掉，扰动幅度就随贴图漂移了。
   */
  const roughPatch = /* glsl */ `
      roughnessFactor = clamp(roughnessFactor + vEnvRoughBias, 0.04, 1.0);`;

  /**
   * 法线补丁。
   *
   * 关键：「normal_fragment_maps」 之后的 「normal」 是**视图空间**的
   * （「normal_fragment_begin」 里 「normal = normalize(vNormal)」，vNormal 是
   * normalMatrix × 几何法线，落在视图空间）。而我们算出的扰动是**世界空间**的
   * XZ 分量，直接相加会让扰动方向随相机朝向转动 —— 转头时地面凹凸会"跟着转"，
   * 一眼假。所以必须先用 viewMatrix 转到视图空间。
   *
   * viewMatrix 的旋转部分保持长度，所以变换后仍是单位量级，可以直接相加再归一化。
   */
  const normalPatch = /* glsl */ `
      normal = normalize(normal + (viewMatrix * vec4(vEnvNormalPerturb, 0.0)).xyz);`;

  return { colorPatch, roughPatch, normalPatch };
}

/**
 * 材质 → 自增 id。用于 「customProgramCacheKey」，见 「applyEnvDetail」 末尾的说明。
 * 用 WeakMap 而不是给 material 挂属性：不污染 Three 的对象，材质被回收时自动释放。
 */
const materialIds = new WeakMap<THREE.Material, number>();
let materialIdSeq = 0;

/**
 * 给一个标准材质挂上环境细节。
 *
 * 会**串联**调用方已有的 「onBeforeCompile」（例如远景地形的色斑注入），
 * 而不是覆盖它 —— 覆盖会让先前注入的代码静默消失，且编译不报错，极难排查。
 */
export function applyEnvDetail(
  material: THREE.MeshStandardMaterial,
  options: EnvDetailOptions,
): void {
  const { kind, strength = 1 } = options;
  const preset = PRESETS[kind];
  const fadeNear = options.fadeNear ?? preset.fadeNear;
  const fadeFar = options.fadeFar ?? preset.fadeFar;

  const patches = buildPatches(preset, strength, fadeNear, fadeFar);
  const previous = material.onBeforeCompile;

  material.onBeforeCompile = (shader, renderer) => {
    if (previous) previous(shader, renderer);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vEnvWorld;
        varying float vEnvViewDist;`,
      )
      /**
       * 世界坐标注入点选 「begin_vertex」 而不是 「worldpos_vertex」。
       *
       * 原因：「worldpos_vertex」 整段被
       * 「#if defined(USE_ENVMAP) || defined(DISTANCE) || ... 」 包着，
       * 材质没开 envMap 时那段代码整块不生成，我们追加的内容也会一起消失。
       * 这个 bug 特别阴 —— 有环境贴图的材质正常、没有的材质静默失效。
       *
       * 「begin_vertex」 里 「transformed」 已由 position 赋值，且不与任何
       * 可选特性耦合。我们全是静态网格，不涉及 morph / skinning 改写。
       */
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        vEnvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        // 与相机的距离在世界空间算。不能用 gl_FragCoord.z：
        // 那是屏幕空间非线性深度，换算成米还要拆投影矩阵，得不偿失。
        vEnvViewDist = distance(vEnvWorld, cameraPosition);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vEnvWorld;
        varying float vEnvViewDist;
        // 三段注入之间的片元级中转量（不是 varying，同一片元内先后使用）
        vec3 vEnvNormalPerturb = vec3(0.0);
        float vEnvRoughBias = 0.0;
        ${NOISE_GLSL}`,
      )
      .replace('#include <color_fragment>', `#include <color_fragment>\n${patches.colorPatch}`)
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>\n${patches.roughPatch}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>\n${patches.normalPatch}`,
      );
  };

  /**
   * program cache key。
   *
   * Three.js 用「shaderID + defines + 若干布尔 + customProgramCacheKey」
   * 的组合缓存已编译程序（见 WebGLPrograms.js 的 getProgramCacheKey）。
   * 两个材质如果 「onBeforeCompile」 不同但 key 相同，会**共用同一份编译产物** ——
   * 后编译的覆盖先编译的，表现为地面用上了墙面的噪声频率，控制台毫无提示。
   * 这是注入式材质最常见也最难查的坑。
   *
   * 「Material」 的默认实现是 「return this.onBeforeCompile.toString()」，
   * 也就是拿整个函数源码当 key。它虽然能用，但有两个问题：
   *  - key 是一段几 KB 的字符串，每次编译都参与拼接与比较；
   *  - 两个材质即便参数相同，只要函数是各自创建的（本函数每次都新建闭包），
   *    源码里捕获的数值不同就会得到不同 key，等于放弃复用。
   *
   * 这里改成显式的短 key：**材质身份 + 参数**。用模块级自增 id 而不是参数组合，
   * 是因为材质总数只有个位数（地面 1 + 路面 1 + 建筑 4 种共享），
   * 多编译几份 shader 的代价可以忽略，而"程序串用"一旦发生几乎无法靠读代码发现。
   */
  material.customProgramCacheKey = () => {
    let id = materialIds.get(material);
    if (id === undefined) {
      id = ++materialIdSeq;
      materialIds.set(material, id);
    }
    return `envDetail#${id}-${kind}-${strength.toFixed(2)}-${fadeNear}-${fadeFar}`;
  };

  material.needsUpdate = true;
}