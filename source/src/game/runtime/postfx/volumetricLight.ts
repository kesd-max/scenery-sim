/**
 * 体积光 / 丁达尔效应（crepuscular rays）。
 *
 * ## 移植来源
 *
 * 参考项目 「Hillpasstrail-main/src/frame_post.js」 第 507~539 行的
 * 28-tap 径向采样实现。核心思路是**屏幕空间散射**：
 * 从太阳在屏幕上的位置向当前像素做射线，沿线累加"亮且开阔"的采样点，
 * 就得到沿太阳方向拉长的光柱。
 *
 * 我们保留了它的：
 * - 28 tap（衰减系数 decay 从 0.946 收到 0.938、总增益从 1.55 收到
 *   1.05 —— 用户反馈"光线太明显，不具有真实感"，见 FRAG 里的推导）
 * - IGN 抖动（interleaved gradient noise）—— 用噪声偏移每像素的起点，
 *   把 28 个采样点的条带伪影打散成细噪点，比纯 28 tap 干净得多
 * - 用深度纹理判"这道光是空中还是被墙挡住"（`skyOpen`）
 *
 * 砍掉了参考项目的：
 * - `uTunnelFactor`（隧道洞口浓度）—— 我们没有隧道
 * - `uEyeGlare`（人眼自适应眩光）—— 那是驾驶舱视角的修辞，步兵不加
 * - 三色光谱折射（core/mid/halo 三段混色）—— 我们的天空色已经很干净，
 *   三段混色只会让光柱偏紫。改成单色乘一个暖偏。
 *
 * ## 为什么这一步必须在 tone mapping 之前
 *
 * 光柱是**加上去的辐亮度**。如果放在 ACES 之后（sRGB 编码后的 0~1 空间里）
 * 加，叠加会直接把值推到 1 然后被 clamp —— 光柱变成一片死白。
 * 放在 ACES 之前，叠加的是线性 HDR 值，ACES 会把超出 1 的部分
 * 平滑压成亮而不糊的高光。
 *
 * ## 与 colorGrade 的执行顺序
 *
 * ```text
 * RenderPass（线性 HDR + depth）
 *   → VolumetricLightPass（线性空间叠加光柱）
 *   → ColorGradePass（ACES → 调色 → sRGB，renderToScreen）
 * ```
 *
 * 所以本 pass **不能** renderToScreen，也**不能** include tonemapping chunk
 * （它拿到的是线性值，不是显示值）。
 */

import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/** 可调参数 */
export interface VolumetricParams {
  /** 强度（0 = 关闭）。与天气预设的 tyndallStrength 同量级 */
  strength: number;
  /** 光柱颜色（线性） */
  color: THREE.Color;
  /** 太阳在屏幕上的位置，[0,1] 的 UV。由 Game 每帧从太阳方向投影算出 */
  sunScreen: THREE.Vector2;
  /** 太阳是否在画面内；不在时本 pass 直接跳过（省 28 次纹理采样） */
  sunVisible: boolean;
}

const VERT = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

 const FRAG = /* glsl */ `
precision highp float;

uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform vec2 uSunScreen;
uniform vec3 uColor;
uniform float uStrength;
uniform float uAspect;
uniform float uNear;
uniform float uFar;

varying vec2 vUv;

/**
 * IGN 抖动（Interleaved Gradient Noise）。
 *
 * 三个魔数 0.06711056 / 0.00583715 / 52.9829189 是 Jimenez 2014 给的，
 * 性质是"相邻像素的返回值互不相关，但整体分布均匀"。
 * 用它偏移每条射线的起点，28 个采样点的条带伪影就变成细噪点 ——
 * 视觉上干净得多，而且不需要额外一张噪声贴图。
 */
float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

/**
 * 深度 → 线性视空间距离。
 *
 * 保留这一手是因为"光柱该多浓"必须跟距离相关：
 * 近处的空气只有几米厚，远处的空气有上百米，散射量差两个数量级。
 * 用「mix(0.14, 1.0, smoothstep(8,48,z))」就够了 —— 不需要精确的
 * 比尔-朗伯积分，那个在游戏里看不出差别，还更容易暴露"柱状分层"。
 */
float linearDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}

void main() {
  vec3 base = texture2D(tScene, vUv).rgb;

  /// 太阳不在画面内 / 强度为 0 → 直接返回原值（不要写 discard，会把深度也丢了）
  if (uStrength < 0.004) {
    gl_FragColor = vec4(base, 1.0);
    return;
  }

  /**
   * 径向采样。
   *
   * rayDelta 是指向太阳的步长（28 步走完 84% 的路程）。
   * 不走到 100% 是刻意的：太阳本体所在的那几个像素本来就很亮，
   * 采样进去会把光柱的源头烧成一个白斑。
   */
  vec2 delta = (uSunScreen - vUv) * (1.0 / 28.0) * 0.84;
  vec2 uv = vUv + delta * ign(gl_FragCoord.xy);

  float accum = 0.0;
  /**
   * 衰减系数。参考项目给 0.946，这里压到 0.938。
   *
   * 用户原话"太阳的光线太明显，不具有真实感"。0.946 时第 28 个采样点
   * 仍有 0.946^28 ≈ 0.21 的权重 —— 光柱能一路拉到屏幕对角，
   * 变成两条"探照灯"。0.938 让远处只剩 0.17，配合下面收窄的 falloff，
   * 光柱集中在太阳附近一段，才是肉眼在云缝里看到的样子。
   */
  float decay = 1.0;
  for (int i = 0; i < 28; i++) {
    uv += delta;
    vec2 cuv = clamp(uv, vec2(0.002), vec2(0.998));

    /**
     * 「开阔度」判据：只看**足够远**的像素。
     *
     * 光柱只存在于中远距离的空气中；近处（< 8m）是玩家脚下的地面，
     * 那里的亮度不该被当成"透过来的阳光"。这也是参考项目
     * 「skyOpen = smoothstep(0.962, 0.9985, sd)」 的用意：
     * 它用深度接近 1（远裁剪面）来筛"天空/远景"像素。
     */
    float sd = texture2D(tDepth, cuv).r;
    float skyOpen = smoothstep(0.968, 0.9992, sd);

    vec3 sc = texture2D(tScene, cuv).rgb;
    /// 亮度权重偏绿（人眼最敏感），只有"亮"的远处像素才算透光点
    float lum = dot(sc, vec3(0.25, 0.55, 0.20));
    float bright = smoothstep(0.22, 0.78, lum) * skyOpen;

    accum += bright * decay;
    decay *= 0.938;
  }
  accum /= 28.0;

  /**
   * 从太阳出发的衰减。
   *
   * 「distFromLight」 用椭圆距离（x 乘 1.38）—— 屏幕是 16:9，
   * 不拉宽 x 的话光柱在水平方向会伸得太远，看起来像横向条带。
   *
   * ## 这里**不能乘 aspect**
   *
   * 第一版写成 「* vec2(1.38, 1.0) * uAspect「，结果光柱一个像素都不出现。
   * 原因：vUv 已经是归一化 [0,1] 坐标，(1,0.5) 这个位置的两个轴
   * 在屏幕上代表 1280px 与 360px 的**物理不等距** ——
   * 如果目标是把椭圆拉成"屏幕上看起来是圆"，该乘 aspect 的是 y 轴
   * （或除以 x），而且顺序应当是「vec2(aspect*1.38, 1.0)」归一化后再说。
   *
   * 乘上 aspect（1.78）之后，整个 uv 空间的距离被整体放大 1.78 倍，
   * 「distFromLight「 的典型值从 0.3~1.0 变成 0.5~1.8，
   * 而 falloff 的衰减区间是 (1.55, 0.03) —— 于是绝大多数像素直接落到 0，
   * 光柱被"算没了"。而且**不留任何报错**，只能靠读回浮点画面才发现。
   *
   * 现在用固定的 1.38/1.0（与参考项目一致），它在 16:9 下正好
   * 把椭圆压成视觉上的圆。不改分辨率就不用管 aspect。
   */
  float distFromLight = length((vUv - uSunScreen) * vec2(1.38, 1.0));
  /**
   * 衰减半径从 1.55 收到 1.25（用户："光线太明显，不具有真实感"）。
   *
   * 1.55 覆盖了几乎整条对角线，于是光柱铺满全屏、把远处的山和房子
   * 一起糊成白雾。1.25 让光柱集中在太阳周边约 2/3 屏的范围内，
   * 边缘自然散掉；起点 0.06 而不是 0.03，避免太阳本体那几像素
   * 被叠成一个死白的圆斑。
   */
  float falloff = smoothstep(1.25, 0.06, distFromLight) * smoothstep(0.06, 0.62, vUv.y);

  /**
   * 距离调制：远处的空气厚，散射多。
   * 近处几乎为 0，避免"光柱糊在脸上"。
   */
  float linZ = linearDepth(texture2D(tDepth, vUv).r);
  float depthScat = mix(0.10, 1.0, smoothstep(8.0, 52.0, linZ));

  /**
   * 色温偏移：tone mapping 会压高光，所以这里要**略微过头**地给暖色，
   * ACES 压完之后才是自然的一点金黄。给 1.12 / 1.04 / 0.90 是试出来的
   * （给 1.0/0.95/0.85 压完后几乎看不出色偏）。
   */
  vec3 tint = uColor * vec3(1.12, 1.04, 0.90);

  /**
   * 总增益 1.55 → 1.05。
   *
   * 1.55 是"演示效果"时代的数字：一开 tyndall 就满屏光柱，
   * 截图好看但一眼假。真实丁达尔光是**薄薄一层**——
   * 亮度叠加在 base 上应当只有 10~30%，靠 bloom 把它晕开才像空气。
   * 与 decay / falloff 的收窄是同一件事的三个面，三个一起调才有
   * "有光柱但不抢戏"的结果（只调这一个会把光柱调成一条灰带）。
   */
  vec3 col = base + tint * accum * falloff * depthScat * uStrength * 1.05;
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * 体积光 pass。
 *
 * 用 RawShaderMaterial 的理由与 colorGrade 一致：ShaderMaterial 会被
 * renderer 自动注入一堆 prefix（含 tonemapping），与这里的语义冲突。
 *
 * ## 为什么这个 pass 要自己管理一张中间 RT（读了半天才搞明白）
 *
 * 一开始让它跟普通 ShaderPass 一样「读 readBuffer、写 writeBuffer」，
 * 结果浏览器每帧刷一团：
 *
 * ```text
 * GL_INVALID_OPERATION: glDrawArrays: Feedback loop formed
 * between Framebuffer and active Texture.
 * ```
 *
 * 原因是**深度纹理挂在两张 RT 上**（composer 的 rt1/rt2 都需要它）。
 * 于是当 pass 在 rt1 上渲染时，rt1 自己的 depthTexture 仍是 framebuffer 的
 * 深度附件 —— 而这个 pass 又在 shader 里采样它，构成读写同一附件的回环。
 * WebGL 直接拒绝这次 draw，画面里体积光一像素都没有。
 *
 * 解法：pass 先写进**自己的** RT（`_tmp`），与读的 RT 完全无关，
 * 不会形成回环；然后再把结果 copy 回 writeBuffer。
 * 代价是一次全屏 blit，在现代 GPU 上约 0.1ms，可以接受。
 */
export class VolumetricLightPass extends ShaderPass {
  /** 独立目标，避免与 depthTexture 的读写回环 */
  private tmp: THREE.WebGLRenderTarget | null = null;
  private copyQuad: THREE.Mesh | null = null;
  private copyScene: THREE.Scene | null = null;
  private copyCam: THREE.OrthographicCamera | null = null;
  private copyMat: THREE.RawShaderMaterial | null = null;

  constructor() {
    const material = new THREE.RawShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tDepth: { value: null },
        uSunScreen: { value: new THREE.Vector2(0.5, 0.7) },
        uColor: { value: new THREE.Color(1, 1, 1) },
        uStrength: { value: 0 },
        uAspect: { value: 16 / 9 },
        uNear: { value: 0.1 },
        uFar: { value: 1000 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
    });
    super(material);
    /**
     * needsSwap = true：pass 把结果写进 writeBuffer 后，
     * composer 交换 read/write，下一个 pass 才能读到光柱。
     */
    this.needsSwap = true;
  }

  /** 每帧由 Renderer 灌参数（纹理不在这里给，见 render） */
  private params: VolumetricParams = {
    strength: 0,
    color: new THREE.Color(1, 1, 1),
    sunScreen: new THREE.Vector2(0.5, 0.7),
    sunVisible: false,
  };

  setParams(params: VolumetricParams): void {
    this.params = params;
  }

  setCameraParams(near: number, far: number, aspect: number): void {
    const u = (this.material as THREE.RawShaderMaterial).uniforms;
    u.uNear.value = near;
    u.uFar.value = far;
    u.uAspect.value = aspect;
  }

  override setSize(width: number, height: number): void {
    if (this.tmp) {
      this.tmp.setSize(width, height);
    } else {
      this.tmp = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
        colorSpace: THREE.LinearSRGBColorSpace,
      });
    }
    /**
     * blit 用的全屏四边形与正交相机。
     *
     * 自己搭而不是复用 `FullScreenQuad`（examples 内部类不导出），
     * 但保持同样极简：一个 2x2 平面 + 一个 [-1,1] 的正交相机。
     */
    if (!this.copyScene) {
      this.copyMat = new THREE.RawShaderMaterial({
        uniforms: { tSrc: { value: null } },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform sampler2D tSrc;
          varying vec2 vUv;
          void main() { gl_FragColor = texture2D(tSrc, vUv); }
        `,
        depthTest: false,
        depthWrite: false,
      });
      this.copyScene = new THREE.Scene();
      this.copyQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.copyMat);
      this.copyQuad.frustumCulled = false;
      this.copyScene.add(this.copyQuad);
      this.copyCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    }
  }

  /**
   * 纹理必须在 render 里从 `readBuffer` 取，不能在外部预先塞。
   *
   * ## 为什么（composer 的一个真陷阱）
   *
   * `RenderPass.needsSwap = false`，它渲染到 **readBuffer**；
   * 而 `EffectComposer` 每帧末尾把 read/write **交换**。
   * 于是第 1 帧场景在 rt2、第 2 帧在 rt1、第 3 帧又回 rt2 ——
   * 帧号奇偶决定场景在哪张纹理上。
   *
   * 如果在外面固定写 `tScene = renderTarget1.texture`，会**每隔一帧**读到
   * 上一帧的旧内容：表现为光柱以 30Hz 闪、位置滞后一帧。
   * 这种"隔帧错"极难判断，因为单帧截图完全正常。
   *
   * 所以在 render 里拿 `readBuffer` —— 那一刻它一定就是场景 RT，
   * 不用关心奇偶。顺带深度纹理也从同一张 RT 上取，天然对齐。
   */
  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
    /**
     * `_deltaTime` / `_maskActive` 是 composer 的固定签名，本 pass 用不到。
     * 前缀下划线是让 TS 的 noUnusedParameters 放行 ——
     * 不能直接删，删了就不再是合法的 override。
     */
    _deltaTime: number,
    _maskActive: boolean,
  ): void {
    const u = (this.material as THREE.RawShaderMaterial).uniforms;
    u.tScene.value = readBuffer.texture;

    const depth = readBuffer.depthTexture;
    /**
     * 没有深度纹理时强度压 0：宁可不画，也不要画出一片没有遮挡的光柱。
     * "把每个像素都当开阔天空"会让光柱糊满屏幕，比不画难看十倍。
     */
    u.tDepth.value = depth;
    u.uStrength.value = depth && this.params.sunVisible ? this.params.strength : 0;
    (u.uColor.value as THREE.Color).copy(this.params.color);
    (u.uSunScreen.value as THREE.Vector2).copy(this.params.sunScreen);

    /**
     * 强度为 0 时**什么都不做**：既不渲染也不 blit。
     * 直接 return 会让 writeBuffer 里留着上一帧的旧内容
     * （composer 不会自动清），所以必须把 readBuffer 原样拷过去。
     */
    if (u.uStrength.value < 0.004) {
      this.blit(renderer, readBuffer.texture, writeBuffer);
      return;
    }

    /// 1. 先渲进自己的 RT（与 readBuffer 的深度附件无关，避免回环）
    /**
     * 不能调 `super.render(...)`：它内部会用 `writeBuffer` 做目标，
     * 且会把 `this.uniforms[this.textureID]`（默认 tDiffuse）指向 readBuffer ——
     * 我们用的是自己声明的 `tScene`，两套并存会互相覆盖。
     * 这里直接用父类暴露的 `fsQuad` 手动画一次。
     */
    const quad = (this as unknown as { fsQuad: { render: (r: THREE.WebGLRenderer) => void } })
      .fsQuad;
    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.tmp!);
    renderer.clear();
    quad.render(renderer);

    /// 2. 把结果 blit 到 writeBuffer
    renderer.setRenderTarget(prevTarget);
    this.blit(renderer, this.tmp!.texture, writeBuffer);
  }

  private blit(
    renderer: THREE.WebGLRenderer,
    src: THREE.Texture,
    dst: THREE.WebGLRenderTarget,
  ): void {
    if (!this.copyScene || !this.copyMat) return;
    this.copyMat.uniforms.tSrc.value = src;
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    renderer.setRenderTarget(dst);
    renderer.autoClear = false;
    renderer.render(this.copyScene, this.copyCam!);
    renderer.autoClear = prevAutoClear;
    renderer.setRenderTarget(prevTarget);
  }

  override dispose(): void {
    this.tmp?.dispose();
    this.tmp = null;
    this.copyMat?.dispose();
    super.dispose();
  }
}