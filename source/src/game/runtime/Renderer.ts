import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GameConfig } from '../config/GameConfig';
import { createColorGradeShader, GAME_GRADE } from './postfx/colorGrade';
import { VolumetricLightPass, type VolumetricParams } from './postfx/volumetricLight';

/**
 * 渲染器封装（Runtime 层）。
 * 负责 WebGLRenderer 创建、canvas 挂载、尺寸同步与销毁。
 * 窗口缩放时更新相机宽高比与渲染尺寸（风险文档 §9）。
 *
 * ## 后处理链
 *
 * 渲染路径从「renderer.render(scene, camera) 直出」改成了
 * 「RenderPass → ShaderPass（分离色调）→ 屏幕」。
 *
 * 为什么必须改：用户要的"多个色调组成"是**全屏按亮度分段调色**，
 * 这件事只能拿到整幅画面的最终像素之后才能做
 * （材质里看到的只是局部颜色，不知道自己在画面里算亮还是暗）。
 *
 * ### 关键：tone mapping 必须在 pass 里做
 *
 * Three 在 `renderer.render()` 直出屏幕时，会往每个片元末尾注入
 * ACES tone mapping + sRGB 编码。**但一旦有 render target，这两个就全被跳过**：
 *
 * ```js
 * // three/src/renderers/WebGLRenderer.js setProgram()
 * if ( material.toneMapped ) {
 *   if ( currentRenderTarget === null || currentRenderTarget.isXRRenderTarget ) {
 *     toneMapping = renderer.toneMapping;   // ← 有 RT 就不给
 *   }
 * }
 * ```
 *
 * 结论：RT 里是**原始线性 HDR**。所以由 `ShaderPass` 负责
 * ACES → 调色 → sRGB 编码（实现在 `colorGrade.ts`，
 * 公式直接 include Three 自带 chunk，不手抄）。
 *
 * 顺序错了会出现"画面整体偏亮/偏暗/偏灰/天空发白"——
 * 这类症状极容易被误诊为光照问题，实际是色彩链断了一节。
 */
export class RendererManager {
  readonly renderer: THREE.WebGLRenderer;
  private resizeObserver: ResizeObserver | null = null;
  private composer: EffectComposer | null = null;
  private gradePass: ShaderPass | null = null;
  private volumetricPass: VolumetricLightPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: GameConfig.renderer.antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, GameConfig.renderer.maxPixelRatio),
    );
    /**
     * 这两个设置**只对直出屏幕生效**，走 composer 时它们全部失效。
     *
     * three 的 `WebGLRenderer.setProgram()` 里有硬编码：
     * - `toneMapping` 只在 `currentRenderTarget === null`（直接画到屏幕）时才赋值
     * - `outputColorSpace` 渲染到普通 RT 时一律被强制成 `LinearSRGBColorSpace`
     *
     * 所以 RT 里存的是**原始线性 HDR**。真正做 ACES 的是
     * `postfx/colorGrade.ts` 里的 ShaderPass（它 include 了 Three 自带的
     * `ACESFilmicToneMapping()` 与 `sRGBTransferOETF()`，公式与直出逐字一致）。
     *
     * 这里仍然设上 ACES + sRGB，理由有二：
     * 1. 若以后有人临时绕过 composer 直出，色彩链依然正确；
     * 2. `toneMappingExposure` 就是从这个字段读的，pass 每帧抄它，
     *    所以 `setExposure()` 只需改一处。
     *
     * 踩过的两次坑都写进 colorGrade.ts 文件头了（手写 Narkowicz → 掉到 p50 113；
     * 以为 renderer 会写 tone mapping 后的值 → 掉到 p50 30）。
     */
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = GameConfig.renderer.exposure;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    /**
     * RenderPass 自己会 clear RT（见其 render()），所以全局关掉自动清屏是安全的。
     * 保留此设置：调试时若绕过 composer 直出，不会因自动清屏丢内容。
     */
    this.renderer.autoClear = false;
  }

  /** 跟随尺寸变化的容器（改像素比时要按它的 CSS 尺寸重建 RT） */
  private container: HTMLElement | null = null;
  private resizeCb: ((w: number, h: number) => void) | null = null;
  /**
   * 当前生效的像素比上限（玩家可改，见设置的 `pixelRatioCap`）。
   * 构造时取配置默认值，之后由 `setPixelRatioCap` 覆盖。
   */
  private pixelRatioCap: number = GameConfig.renderer.maxPixelRatio;

  /**
   * 改渲染分辨率上限。
   *
   * 必须**重新走一遍 setSize + composer.setSize**：只调
   * `setPixelRatio` 不会重建已有的 render target，
   * 结果就是"画面糊了但开销没降"（RT 还是原来那么大）。
   */
  setPixelRatioCap(cap: number): void {
    if (cap === this.pixelRatioCap) return;
    this.pixelRatioCap = cap;
    if (!this.container) return;
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, cap));
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.resizeCb?.(w, h);
  }

  /**
   * 画布放大时是否用最近邻（像素风）。
   * 只改 CSS，不动像素比；配合 Game 在第二场景临时压低像素比一起用。
   */
  setPixelatedLook(on: boolean): void {
    this.renderer.domElement.style.imageRendering = on ? 'pixelated' : '';
  }

  /**
   * 体积光总开关。
   *
   * `enabled = false` 让 composer **整个跳过**这一 pass ——
   * 比"把强度调成 0"更省：强度为 0 时本 pass 仍要做一次全屏 blit
   * （见 VolumetricLightPass.render 的注释，writeBuffer 不会自动带过来）。
   */
  setVolumetricEnabled(on: boolean): void {
    if (this.volumetricPass) this.volumetricPass.enabled = on;
  }

  /** 体积光 pass 当前是否启用（验收用：证明开关不是摆设） */
  get volumetricPassEnabled(): boolean {
    return this.volumetricPass?.enabled ?? false;
  }

  /** 渲染器真实开销快照（验收/性能工具读，不要靠猜） */
  get perfInfo(): {
    calls: number;
    triangles: number;
    geometries: number;
    textures: number;
    programs: number;
    pixelRatio: number;
    bufferWidth: number;
    bufferHeight: number;
  } {
    const gl = this.renderer.getContext();
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      programs: this.renderer.info.programs?.length ?? 0,
      pixelRatio: this.renderer.getPixelRatio(),
      bufferWidth: gl?.drawingBufferWidth ?? 0,
      bufferHeight: gl?.drawingBufferHeight ?? 0,
    };
  }

  /**
   * 统计"一整帧"的 draw call 与三角形。
   *
   * 不能直接读 `renderer.info.render.calls`：Three 在**每次 render()
   * 开头**都会 `info.reset()`，而 composer 一帧要 render 四五次
   * （场景 + 体积光 + bloom 各级 + 调色），于是读到的永远是最后那趟
   * 全屏 quad 的"1 次"—— 一个会把人带偏的假数字。
   *
   * 做法：关掉自动重置，跨若干帧取增量再除回每帧均值。
   */
  async measureFramePasses(frames = 3): Promise<{ callsPerFrame: number; trisPerFrame: number }> {
    const r = this.renderer;
    r.info.autoReset = false;
    const c0 = r.info.render.calls;
    const t0 = r.info.render.triangles;
    await new Promise<void>((resolve) => {
      let n = 0;
      const tick = () => {
        if (++n >= frames) return resolve();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const callsPerFrame = Math.round((r.info.render.calls - c0) / frames);
    const trisPerFrame = Math.round((r.info.render.triangles - t0) / frames);
    r.info.autoReset = true;
    return { callsPerFrame, trisPerFrame };
  }

  /** 跟随容器尺寸渲染，返回实际逻辑尺寸。 */
  attachResize(container: HTMLElement, cb: (w: number, h: number) => void): void {
    this.container = container;
    this.resizeCb = cb;
    const apply = () => {
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      this.renderer.setSize(w, h, false);
      if (this.composer) {
        /**
         * composer.setSize 会按 renderer 的像素比重建 render target。
         * 必须传 CSS 尺寸（不是 devicePixel）—— 它内部会乘 pixelRatio。
         */
        this.composer.setSize(w, h);
      }
      cb(w, h);
    };
    apply();
    this.resizeObserver = new ResizeObserver(apply);
    this.resizeObserver.observe(container);
  }

  /**
   * 首次渲染时惰性建 composer。
   *
   * 为什么不放构造函数：composer 需要知道场景与相机，
   * 而这两者在 Game 里是构造 SceneManager 之后才有的。
   * 惰性建还有个好处 —— 初始化早期若相机还没就绪，不会建一个空 composer。
   */
  private ensureComposer(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.composer) {
      // 相机/场景都可能被替换（自由相机 ↔ FPS 相机；原场景 ↔ 海边场景），每帧同步
      const rp = this.composer.passes[0];
      if (rp instanceof RenderPass) {
        rp.camera = camera;
        rp.scene = scene;
      }
      return;
    }

    const size = this.renderer.getSize(new THREE.Vector2());
    const pr = this.renderer.getPixelRatio();

    /**
     * RT 必须用 **HalfFloat + 线性**。
     *
     * 因为 renderer 渲染到这个 target 时不做 tone mapping
     * （见构造函数注释里的 three 源码摘录），里面是原始线性 HDR 值：
     * - 天空/太阳的线性值可以远超 1.0（本场景太阳圆盘到过 3~4），
     *   8 位会被直接截断成纯白，ACES 再怎么压也救不回渐变；
     * - 暗部线性值常在 0.002~0.02 之间，8 位量化台阶 1/255 ≈ 0.004，
     *   在这一段会造成明显的色带（banding）—— 正好是阴影区。
     *
     * colorSpace 必须留 `LinearSRGBColorSpace`（默认值）。
     * 曾错标成 `SRGBColorSpace`，采样时被 OETF 反向解码一次、
     * 输出又没编码，等于在线性值上套了 pow(x, 2.2)，整屏变暗。
     */
    const target = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(size.x * pr)),
      Math.max(1, Math.floor(size.y * pr)),
      {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
        colorSpace: THREE.LinearSRGBColorSpace,
        /**
         * 深度纹理：体积光需要它判断"这道光是在空中还是被墙挡住"。
         *
         * 用 `DepthTexture` + `UnsignedIntType`（24 位深度）——
         * 光柱的遮挡判据是 `smoothstep(0.968, 0.9992, depth)`，
         * 这个区间落在归一化深度的最后 3%，对应 far/near=1000/0.1 时
         * 约 30m~1000m 的范围。16 位深度在这一段只有几十个量化台阶，
         * 会让光柱边界出现明显的锯齿台阶；24 位足够。
         *
         * **必须同时给 renderTarget2 也挂上**（见下面 clone 后的处理）：
         * composer 双缓冲每帧交换，只挂一张的话会隔帧读到没有深度的 RT。
         */
        depthTexture: new THREE.DepthTexture(
          Math.max(1, Math.floor(size.x * pr)),
          Math.max(1, Math.floor(size.y * pr)),
          THREE.UnsignedIntType,
        ),
      },
    );
    const depthTex = target.depthTexture;
    if (depthTex) depthTex.format = THREE.DepthFormat;

    this.composer = new EffectComposer(this.renderer, target);
    /**
     * renderTarget2 是 renderTarget1 的 clone —— `clone()` 里
     * `if (source.depthTexture !== null) this.depthTexture = source.depthTexture.clone()`
     * 会**克隆同一个深度纹理对象**，但 clone 出来的 DepthTexture 需要
     * 自己 setSize。这里显式再设一次，保证两张 RT 的深度纹理尺寸一致
     * （否则 swap 之后采样越界，光柱会以一半分辨率计算）。
     */
    const rt2 = this.composer.renderTarget2;
    if (rt2.depthTexture) {
      rt2.depthTexture.image.width = target.width;
      rt2.depthTexture.image.height = target.height;
      rt2.depthTexture.needsUpdate = true;
    }

    this.composer.addPass(new RenderPass(scene, camera));

    /**
     * 体积光必须**排在 RenderPass 之后、调色之前**。
     *
     * 它在**线性 HDR 空间**里叠加光柱的辐亮度。
     * 放到调色 pass 之后就会在 sRGB 编码后的 0~1 空间里加 ——
     * 叠加结果直接被 clamp 到 1，光柱变成一片死白（这个错误不可逆，
     * 调亮度再也救不回来，因为信息已经被截断了）。
     */
    this.volumetricPass = new VolumetricLightPass();
    this.composer.addPass(this.volumetricPass);

    /**
     * 泛光（Bloom）：线性 HDR 里**超过阈值**的亮部在画面上膨胀出光晕。
     *
     * 位置同样在调色之前（线性 HDR 空间）：泛光是"加上去的辐亮度"，
     * 必须在 ACES 压缩前叠加，否则 0~1 空间里一加就死白（与体积光同理）。
     *
     * 阈值 1.35：只有太阳圆盘（~12）、Mie 光晕、黄昏亮窗与门头灯
     * （自发光 1.6~2.4）会溢光，**受光的白墙（≈0.6~1.0）不参与** ——
     * 阈值定低了整幅画面会糊成一片雾，比不开还糟。
     *
     * 强度不写死：由环境合成按太阳高度给出（见 setBloom 与
     * environment.ts 的 bloomStrength），黄昏最亮、雨雾天收敛。
     */
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(size.x, size.y),
      0.2,   // strength：每帧被 setBloom 覆盖
      0.45,  // radius：光晕半径，0.45 是中远景通用的柔度
      1.35,  // threshold：只吃 HDR 高光
    );
    this.composer.addPass(this.bloomPass);

    const gradeShader = createColorGradeShader(GAME_GRADE);
    this.gradePass = new ShaderPass(gradeShader);
    // 最后一个 pass 必须 renderToScreen，否则结果写进纹理、屏幕上看不到
    this.gradePass.renderToScreen = true;
    this.composer.addPass(this.gradePass);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.ensureComposer(scene, camera);
    /**
     * 每帧把曝光同步到 pass 的 uniform。
     *
     * `ACESFilmicToneMapping()` 内部会乘 `toneMappingExposure`，
     * 但 renderer 只会给**内置材质**自动注入这个 uniform，
     * ShaderMaterial 必须自己传。漏传 = 乘 0 = 全黑。
     *
     * 每帧抄一次而不是只在 setExposure 里写：这样任何直接改
     * renderer.toneMappingExposure 的地方（比如调试面板）也能生效。
     */
    if (this.gradePass) {
      const u = (this.gradePass.material as THREE.ShaderMaterial).uniforms;
      if (u.toneMappingExposure) {
        u.toneMappingExposure.value = this.renderer.toneMappingExposure;
      }
      /// 胶片颗粒的时间轴（秒）：让颗粒每帧翻滚，避免"静止噪点"
      if (u.uTime) u.uTime.value = performance.now() * 0.001;
    }
    /**
     * 体积光也需要自己传相机参数与视口宽高比。
     *
     * 只传 near/far（shader 用它把深度反解成米）与 aspect
     * （用它把屏幕空间距离拉成椭圆）。
     */
    if (this.volumetricPass && camera instanceof THREE.PerspectiveCamera) {
      const size = this.renderer.getSize(new THREE.Vector2());
      this.volumetricPass.setCameraParams(
        camera.near,
        camera.far,
        size.y > 0 ? size.x / size.y : 16 / 9,
      );
    }
    this.composer!.render();
  }

  /**
   * 设置体积光参数（Game 每帧按天气 + 太阳屏幕位置驱动）。
   *
   * 传 null 或 strength=0 关闭。关闭时 pass 里会提前 return，
   * 不消耗那 28 次纹理采样。
   */
  setVolumetric(params: VolumetricParams | null): void {
    if (!this.volumetricPass) return;
    this.volumetricPass.setParams(
      params ?? {
        strength: 0,
        color: new THREE.Color(1, 1, 1),
        sunScreen: new THREE.Vector2(0.5, 0.7),
        sunVisible: false,
      },
    );
  }

  /**
   * 设置泛光强度（环境合成每帧驱动，见 Game.render）。
   *
   * 只改 strength 不改 threshold/radius：那两项是光学参数（镜头特性），
   * 不应该随"几点钟"变化；强度表达的是"亮部有多膨胀"。
   */
  setBloom(v: number): void {
    if (this.bloomPass) this.bloomPass.strength = v;
  }

  /** 运行时调整调色（调试/画质档用）。 */
  /**
   * 运行时调整曝光。
   *
   * 写 renderer 的 toneMappingExposure，`render()` 每帧把它同步给
   * 调色 pass 的同名 uniform（pass 里的 ACES 需要它）。
   */
  setExposure(v: number): void {
    this.renderer.toneMappingExposure = v;
  }

  /**
   * 运行时调整分离色调的两个色偏（天气切换时由 Game 每帧驱动）。
   *
   * 为什么需要：固定一套"暗部压青"的色调只在阴天成立。
   * 到了黄昏档，阴影里剩下的是暖色余晖 + 地面反射，
   * 再压青就会和橙色天空打架（见 colorGrade.ts 的 applyGradeTints 注释）。
   *
   * 传入的是**线性空间**系数，与天气预设里的一致。
   */
  setGradeTints(shadowTint: THREE.Vector3, highlightTint: THREE.Vector3): void {
    if (!this.gradePass) return;
    const u = (this.gradePass.material as THREE.ShaderMaterial).uniforms;
    const s = u.uShadowTint?.value as THREE.Vector3 | undefined;
    const h = u.uHighlightTint?.value as THREE.Vector3 | undefined;
    if (s) s.copy(shadowTint);
    if (h) h.copy(highlightTint);
  }

  /**
   * 运行时调整调色饱和度（时间档驱动：黄昏 > 正午）。
   *
   * 这是"黄昏颜色要重"最安全的一级：不改反照率、不改光照方向，
   * 只把画面上已有的色差拉开。若改成压太阳色，物体本身的颜色会失真。
   *
   * 与 `setGradeTints` 一样每帧写（过渡期间值在变），
   * 直接写 uniform 的成本可以忽略。
   */
  setGradeSaturation(v: number): void {
    if (!this.gradePass) return;
    const u = (this.gradePass.material as THREE.ShaderMaterial).uniforms;
    if (u.uSaturation) u.uSaturation.value = v;
  }

  dispose(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.composer?.dispose();
    this.composer = null;
    this.gradePass = null;
    this.volumetricPass = null;
    this.bloomPass = null;
    this.renderer.dispose();
  }
}