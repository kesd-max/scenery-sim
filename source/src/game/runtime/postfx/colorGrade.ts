/**
 * 分离色调（split-toning）+ 输出编码。
 *
 * ## 移植来源
 *
 * 参考项目 「D:/Hillpasstrail-main/src/frame_post.js」 第 643~680 行。
 * 用户给的截图里"多个色调组成"指的就是这段：它不是给整个画面蒙一层色，
 * 而是**按亮度分段给不同色相**：
 *
 * | 亮度区间 | 参考项目给的方向 | 观感 |
 * |---|---|---|
 * | 暗部 (lum 0~0.15) | `vec3(0.91, 0.98, 1.04)` 蓝偏青 | 阴影冷、深 |
 * | 中间调 | 过渡 | 中性 |
 * | 高光 (lum 0.74~1.0) | `vec3(1.10, 1.05, 0.95)` 暖 | 受光暖、透气 |
 *
 * 这个"冷暗部 + 暖高光"的分离，是电影调色最基本的语言。
 * 如果只蒙一层整体色（比如整屏加黄），画面会立刻变脏变平 ——
 * 因为亮部和暗部的色彩对比消失，眼睛就读不出光照方向。
 *
 * ## 参考项目的三件套，逐个说明为什么都要
 *
 * ### 1. 轻微 S 曲线（`col*col*(3-2col)`）
 *
 * `smoothstep` 形状的对比度曲线。参考项目用 0.22 的混合量；
 * 本项目在"光影增强"后提高到 0.35，把亮部与暗部的层次拉开，
 * 但仍低于 0.4 的暗部细节红线。
 *
 * ### 2. 分离色调（`mix(shadowTint, highlightTint, smoothstep(0.14, 0.74, lum))`）
 *
 * 用 `lum` 做插值权重，对每个通道分别乘不同的系数。
 * smoothstep 的区间 (0.14, 0.74) 很重要：
 * - 下界太高（0.3）→ 中间调也被染成蓝，画面发闷
 * - 上界太低（0.55）→ 高光过早变暖，天空会泛黄
 *
 * ### 3. 饱和度回复（`mix(vec3(lum), col, 1.18)`）
 *
 * 上面两步都在"压缩"颜色（乘系数、走 S 曲线），
 * 结果必然掉饱和。这一步把饱和度乘回去。
 * 少了这步，画面会变成"灰蒙蒙的调色"，而不是"有情绪的调色"。
 *
 * ## ACES 不要手写，但**必须在本 pass 里调用 Three 自带的那份**（踩了两次）
 *
 * ### 第一次弯路：手写 Narkowicz 近似
 *
 * 第一版在这里手写了 Narkowicz 的 ACES 近似，并关掉 renderer.toneMapping。
 * 结果全机位亮度中位数从 147 掉到 113，`doors` 机位从 126 掉到 **37**（接近死黑）。
 * 根因：Narkowicz 是"够用"的廉价拟合，而 Three 的 `ACESFilmicToneMapping`
 * 用的是 Stephen Hill 的拟合（带输入/输出色彩矩阵），**暗部提亮明显更多**。
 *
 * ### 第二次弯路：以为"把 tone mapping 还给 renderer"就行了
 *
 * 修完第一次后改回 `renderer.toneMapping = ACESFilmicToneMapping`，
 * 想当然地认为 renderer 会往 RT 里写 tone mapping 后的值 —— **完全不会**。
 * 结果 p50 从 147 掉到 30，`doors` 掉到 6（几乎全黑）。
 *
 * 真正的规则在 three 源码 `WebGLRenderer.setProgram()` 里：
 *
 * ```js
 * let toneMapping = NoToneMapping;
 * if ( material.toneMapped ) {
 *   if ( _currentRenderTarget === null || _currentRenderTarget.isXRRenderTarget === true ) {
 *     toneMapping = _this.toneMapping;          // ← 只有渲染到屏幕才给 tone mapping
 *   }
 * }
 * const colorSpace = ( _currentRenderTarget === null )
 *   ? _this.outputColorSpace
 *   : ( ... : LinearSRGBColorSpace );           // ← 渲染到 RT 一律线性
 * ```
 *
 * 也就是说：**只要走 composer，`renderer.toneMapping` 和
 * `renderer.outputColorSpace` 就完全失效**，RT 里躺的是原始线性 HDR。
 * tone mapping 必须在 pass 里做，没有第二条路。
 *
 * ### 正确做法：调 Three 自带的 chunk，而不是抄公式
 *
 * 片元里 `#include <tonemapping_pars_fragment>` + `#include <colorspace_pars_fragment>`，
 * 直接调用官方 `ACESFilmicToneMapping(color)` 与 `sRGBTransferOETF(color)`。
 * 公式永远与直出路径一致，之前草/路/树冠的反照率标定不会作废。
 * （官方 `OutputPass` 也是这么写的，但它不调色，所以这里自建一份。）
 *
 * 注意 `ACESFilmicToneMapping` 内部**自己会乘 `toneMappingExposure`**，
 * 用 `ShaderMaterial` 时 renderer 不会自动注入这个 uniform（只给内置材质注入），
 * 必须自己声明并每帧传值。漏传 = 曝光 0 = 全黑，这和"ACES 没跑"的症状一样。
 *
 * ## 调色作用在 tone mapping 之后、sRGB 编码之前
 *
 * 顺序是唯一的：ACES 把 HDR 压进 0~1（这段不能调色，否则被曲线二次扭曲），
 * 然后按亮度分段上色（此时数值已是"显示意图"，0.5 就是中灰），
 * 最后 OETF 编码输出。若把 sRGB 编码放在调色之前，亮度阈值全部失准。
 *
 * 一个反直觉的点：**感知空间里暗部数值被抬高了**。
 * 线性 0.02 编码成 sRGB 约 0.15，所以 `splitLow = 0.14` 实际覆盖的是
 * 线性 0.017 以下的极暗部，比在线性空间里做分离色调更"克制"。
 * 这是好事 —— 天空那种线性 0.3~0.6 的亮区不会被误染成蓝色。
 */

import * as THREE from 'three';

export interface ColorGradeOptions {
  /** S 曲线强度，参考项目默认 0.26。超过 0.4 开始丢暗部 */
  contrast: number;
  /** 饱和度回复，参考项目 1.18 */
  saturation: number;
  /** 暗部色调（通道系数，<1 压暗该通道） */
  shadowTint: THREE.Vector3;
  /** 高光色调 */
  highlightTint: THREE.Vector3;
  /** 分离色调的亮度区间下界 */
  splitLow: number;
  /** 分离色调的亮度区间上界 */
  splitHigh: number;
  /** 暗角强度，参考项目 0.24 */
  vignette: number;
  /**
   * 胶片颗粒振幅（显示空间 0~0.03）。
   *
   * 模拟银盐胶片的颗粒感：电影质感的一半来自"画面不是数学一样干净"。
   * 幅度同时被亮度调制（暗部颗粒明显、亮部几乎无感，与真实胶片一致），
   * 太大（>0.03）会变成噪点视频，0.01 左右是"若隐若现"。
   */
  grain: number;
}

/**
 * 本项目的调色档位。
 *
 * 目标环境是"秋季阴雨林地基地"（参考截图：青绿主导、低饱和、偏冷）。
 * 所以与参考项目的 CINEMA 档（暖金高光）不同，这里高光只给很轻的暖
 * （1.06 / 1.03 / 0.98），暗部给明显的青蓝（0.90 / 0.99 / 1.10）。
 *
 * 这个偏向的理由：参考截图里天空和远景都是冷的，
 * 如果高光给足暖金，天空会变成黄绿色，与参考完全不符。
 */
export const GAME_GRADE: ColorGradeOptions = {
  /** 光影增强：S 曲线 0.22→0.35，亮部更亮、暗部更沉，仍保留暗部细节 */
  contrast: 0.35,
  saturation: 1.18,
  shadowTint: new THREE.Vector3(0.90, 0.99, 1.10),
  highlightTint: new THREE.Vector3(1.06, 1.03, 0.98),
  splitLow: 0.14,
  splitHigh: 0.74,
  vignette: 0.28,
  grain: 0.012,
};

/**
 * 运行时改调色参数（天气切换时用）。
 *
 * ## 为什么分离色调要跟天气走
 *
 * 参考项目的分离色调是**每一档天气各自标定**的，不是一个固定公式。
 * 理由很实在：阴天的暗部确实偏蓝（天光散射），
 * 但黄昏时"暗部偏蓝"就错了 —— 黄昏的阴影应该是偏紫褐的，
 * 因为主光源本身是橙的，补光少，阴影里剩下的是天光的余光 + 地面反射。
 *
 * 如果把 `GAME_GRADE` 锁死成"暗部压青"，黄昏档整片阴影会发绿，
 * 和暖橙的天空直接打架。
 *
 * 所以这里开放运行时覆盖 —— 天气预设里带着 `gradeShadowTint` /
 * `gradeHighlightTint` 两个字段（见 weatherPresets.ts）。
 */
export function applyGradeTints(
  material: THREE.ShaderMaterial,
  shadowTint: THREE.Vector3,
  highlightTint: THREE.Vector3,
): void {
  const u = material.uniforms;
  if (u.uShadowTint) (u.uShadowTint.value as THREE.Vector3).copy(shadowTint);
  if (u.uHighlightTint) (u.uHighlightTint.value as THREE.Vector3).copy(highlightTint);
}

/**
 * 分离色调着色器。
 *
 * 输入是**线性 HDR** 的 RT（renderer 渲染到 target 时不做 tone mapping、
 * 不做 sRGB 编码），输出是可直接上屏的 sRGB 值。
 *
 * ## 为什么用 RawShaderMaterial 而不是 ShaderMaterial
 *
 * 普通 `ShaderMaterial` 的片元会被 Three 自动加上一段 prefix，里面已经
 * 包含了 `tonemapping_pars_fragment` 与 `colorspace_pars_fragment`
 * （因为本 pass renderToScreen，`currentRenderTarget === null`，
 * 于是 `parameters.toneMapping = renderer.toneMapping`，chunk 就被注入）。
 *
 * 我们再 `#include` 一次，编译器直接报：
 * `'AgXToneMapping' : function already has a body` / `'sRGBTransferOETF' : ...`
 * —— 一长串重复定义，且**整段片元编译失败**，画面退回未调色的原样。
 *
 * `RawShaderMaterial` 不走 prefix，所有声明都得自己写（连 attribute/uniform
 * 矩阵都要）。代价是多几行，收益是"我 include 什么就是什么"，
 * 不受 renderer 内部注入策略变化影响。Three 官方的 `OutputPass` 也是这么做的。
 */
export function createColorGradeShader(options: ColorGradeOptions): THREE.ShaderMaterial {
  return new THREE.RawShaderMaterial({
    uniforms: {
      tDiffuse: { value: null as THREE.Texture | null },
      /**
       * `ACESFilmicToneMapping()` 内部第一行就是 `color *= toneMappingExposure`。
       * 用 RawShaderMaterial 时 renderer 不会注入这个 uniform，
       * 必须自己声明 + 每帧从 `renderer.toneMappingExposure` 抄过来
       * （见 Renderer.ts 的 render()）。漏传 = 曝光 0 = 全黑。
       */
      toneMappingExposure: { value: 1 },
      uContrast: { value: options.contrast },
      uSaturation: { value: options.saturation },
      uShadowTint: { value: options.shadowTint.clone() },
      uHighlightTint: { value: options.highlightTint.clone() },
      uSplitLow: { value: options.splitLow },
      uSplitHigh: { value: options.splitHigh },
      uVignette: { value: options.vignette },
      uGrain: { value: options.grain },
      /** 每帧由 Renderer.render 写入（秒），驱动颗粒随时间翻滚 */
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      precision highp float;

      uniform mat4 modelViewMatrix;
      uniform mat4 projectionMatrix;

      attribute vec3 position;
      attribute vec2 uv;

      varying vec2 vUv;

      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      uniform sampler2D tDiffuse;
      uniform float uContrast;
      uniform float uSaturation;
      uniform vec3 uShadowTint;
      uniform vec3 uHighlightTint;
      uniform float uSplitLow;
      uniform float uSplitHigh;
      uniform float uVignette;
      uniform float uGrain;
      uniform float uTime;
      varying vec2 vUv;

      /// 直接复用 Three 的实现，公式与直出路径逐字一致。
      /// 手抄公式是上一次画面变暗的根因，别改回手写。
      ///
      /// 注意：tonemapping_pars_fragment **自己就声明了**
      /// 「uniform float toneMappingExposure;」，所以这里不能再声明一次
      /// （会报 'toneMappingExposure' : redefinition，整段编译失败）。
      /// 上层 uniforms 里同名的那个 uniform 直接喂给 chunk 就行。
      #include <tonemapping_pars_fragment>
      #include <colorspace_pars_fragment>

      void main() {
        vec3 col = texture2D(tDiffuse, vUv).rgb;

        /// ---- 0. tone mapping（ACES，Stephen Hill 拟合）----
        /// 输入是线性 HDR，可能远大于 1；这一步把它压进 0~1。
        col = ACESFilmicToneMapping(col);

        /// ---- 1. 轻微 S 曲线（拉开中间调）----
        vec3 sCurve = col * col * (3.0 - 2.0 * col);
        col = mix(col, sCurve, uContrast);

        /// ---- 2. 分离色调 ----
        /**
         * 用感知亮度做权重。
         *
         * 系数 (0.2126, 0.7152, 0.0722) 是 Rec.709 的亮度权重 ——
         * 必须用它而不是 (r+g+b)/3，因为人眼对绿色最敏感：
         * 等权平均会把"亮绿色"误判成中等亮度，导致草地拿不到高光色调。
         */
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 tint = mix(uShadowTint, uHighlightTint, smoothstep(uSplitLow, uSplitHigh, lum));
        col *= tint;

        /// ---- 3. 饱和度回复 ----
        float lum2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(lum2), col, uSaturation);

        /// ---- 3.5 胶片颗粒 ----
        /**
         * 逐像素哈希噪声，uTime 让图案随时间翻滚（静止的颗粒看起来像坏点）。
         * 亮度调制 (1 - 0.55*lum)：暗部颗粒明显、高光干净 —— 真实胶片
         * 的颗粒在阴影里最可见。幅度 0.012 ≈ 3/255，肉眼"有感"但不刺眼。
         */
        float gr = fract(
          sin(dot(vUv * vec2(1937.0, 1213.0) + fract(uTime * 0.617), vec2(127.1, 311.7)))
          * 43758.5453
        );
        col += (gr - 0.5) * uGrain * (1.0 - 0.55 * lum2);

        /// ---- 4. 暗角 ----
        /**
         * 用 uv 到中心的**椭圆**距离（不是圆形），
         * 否则 16:9 画面上暗角会变成上下被切掉的形状。
         */
        vec2 d = vUv - 0.5;
        d.x *= 1.15;
        float rad = length(d) * 1.42;
        col *= 1.0 - smoothstep(0.50, 1.02, rad) * uVignette;

        /// ---- 5. sRGB 编码（OETF）----
        /// RT 是线性值，屏幕要 sRGB。这一步不能省，
        /// 否则整幅画面被当线性显示 = 严重偏暗（就是 p50 30 那个 bug）。
        gl_FragColor = sRGBTransferOETF(vec4(clamp(col, 0.0, 1.0), 1.0));
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
}
