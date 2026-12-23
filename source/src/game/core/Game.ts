import * as THREE from 'three';
import { GameConfig } from '../config/GameConfig';
import { SceneManager } from '../runtime/SceneManager';
import { RendererManager } from '../runtime/Renderer';
import { ThirdPersonView } from '../runtime/thirdPersonView';
import { EnvironmentDirector } from '../runtime/environmentDirector';
import { VolumetricTracker } from '../runtime/postfx/volumetricTracker';
import { CameraRig } from '../runtime/CameraRig';
import { CameraController } from '../runtime/CameraController';
import { InputManager } from '../runtime/InputManager';
import { PhysicsWorld } from '../infrastructure/physics/PhysicsWorld';
import { AssetManager } from '../infrastructure/assets/AssetManager';
import { AudioManager } from '../infrastructure/audio/AudioManager';
import { PlayerMotor } from '../gameplay/player/PlayerMotor';
import { PlayerController } from '../gameplay/player/PlayerController';
import { DoorSystem } from '../runtime/DoorSystem';
import { StreetChairField } from '../runtime/streetChairs';
import { TextureManager } from '../infrastructure/assets/TextureManager';
import { GameTime } from './Time';
import { GameState } from './types';
import type { LeafStyle } from '../infrastructure/data/leafPresets';
import type { SeasonKey } from '../infrastructure/data/seasonPresets';
import { PortalSystem, type SceneId } from '../runtime/portals/portalSystem';
import { SeasideScene } from '../runtime/portals/seasideScene';
import { disposePortalShared } from '../runtime/portals/portalGate';

/**
 * 原场景里「时空门」的落点：主路中段（x=0 是主路中心，z∈[12,34] 一段没有任何碰撞体）。
 * 门只是视觉效果，不建碰撞体 —— 触发靠玩家与门心的水平距离。
 */
const ORIGIN_GATE_POS = { x: 0, y: 0, z: 22 };

/**
 * Game（Runtime 组合根）。
 *
 * 风景模拟器：第一人称自由行走 + 环境系统（天空 / 时间 / 天气 / 季节 / 植被）。
 * 观察相机（CameraRig）用于菜单环绕镜头；Playing/Paused 使用第一人称相机
 * （CameraController + PlayerController + Rapier）。
 * 不依赖 React 组件生命周期（架构规范 §1）。
 */
export class Game {
  readonly sceneManager: SceneManager;
  readonly cameraRig: CameraRig;
  readonly cameraController: CameraController;
  readonly input: InputManager;
  readonly physics: PhysicsWorld;
  readonly assets: AssetManager;
  readonly textures: TextureManager;
  readonly audio: AudioManager;
  readonly motor: PlayerMotor;
  readonly playerController: PlayerController;
  readonly doorSystem: DoorSystem;
  /** 街边木椅（按 E 坐下 / 起身） */
  readonly chairs: StreetChairField;
  private renderer: RendererManager | null = null;
  /** 环境轮换导演：时间 × 天气两条独立计时线（独立系统） */
  private readonly envDirector: EnvironmentDirector;
  /** 第三人称视图：主人公模型 + 越肩跟随相机（独立系统） */
  private readonly thirdPersonView: ThirdPersonView;
  /** 体积光追踪：太阳投影 → 体积光参数（独立系统） */
  private readonly volumetric = new VolumetricTracker();
  /** 会话状态切换时设置：true = 使用第一人称相机渲染 */
  private useFpsCamera = false;
  /**
   * 自由相机（仅开发用）：由调试钩子置位后接管渲染。
   * 生产构建里不会被启用，也不占额外显存（懒创建）。
   */
  private freeCamera: THREE.PerspectiveCamera | null = null;

  /** 时空门系统（attach 后才有；管原场景/海边两扇门与转场状态） */
  private portalSystem: PortalSystem | null = null;
  /** 第二场景：海边黄昏小径（第一次穿门时才构建） */
  private seaside: SeasideScene | null = null;
  /** 进海边前原场景的玩家位姿（胶囊中心 + 视角），回来时原样恢复 */
  private originReturn: { cx: number; cy: number; cz: number; yaw: number; pitch: number } | null = null;
  /** 玩家设置里的两项渲染参数，进海边期间临时改动，回来要还原 */
  private userPixelCap: number = GameConfig.renderer.maxPixelRatio;
  private userVolumetric = true;
  /** 玩家设置里的「时空门」开关；挂载 PortalSystem 之前先记下来，创建后立刻落地 */
  private userPortalEnabled = true;
  /** 海边场景的渲染分辨率与村庄保持一致（跟随设置里的像素比上限），不再强制 0.5 倍低清像素化。 */

  constructor(physics: PhysicsWorld) {
    this.physics = physics;
    this.assets = new AssetManager();
    // 各向异性过滤需要渲染器能力，attach 时才知道；先用保守值 4
    this.textures = new TextureManager(4);
    this.audio = new AudioManager();
    this.sceneManager = new SceneManager(this.assets);
    this.cameraRig = new CameraRig();
    this.cameraController = new CameraController(GameConfig.camera.near, GameConfig.camera.far);
    this.input = new InputManager();
    this.motor = new PlayerMotor(physics);
    this.playerController = new PlayerController(
      this.input,
      this.cameraController,
      this.motor,
      this.audio,
    );
    /**
     * 门系统：视觉面板挂进场景，碰撞体已由 PhysicsWorld 在构造时建好。
     * E 键仲裁交给 PlayerController —— 门口按 E 开门、别处仍是攀爬备用键。
     */
    this.doorSystem = new DoorSystem(this.sceneManager.scene, physics);
    /**
     * E 键仲裁：门优先，其次是椅子（坐下/起身）。
     * 门返回 true 表示这次 E 已经用来开关门了，椅子不再响应。
     */
    this.chairs = new StreetChairField(this.sceneManager.scene, physics, () => this.playerPosNow());
    this.playerController.onUseAction = () => {
      if (this.doorSystem.tryToggle()) return true;
      if (!this.chairs.tryUse()) return false;
      this.syncSeat();
      return true;
    };
    this.envDirector = new EnvironmentDirector(this.sceneManager);
    this.thirdPersonView = new ThirdPersonView({
      scene: this.sceneManager.scene,
      input: this.input,
      playerController: this.playerController,
      cameraController: this.cameraController,
      chairs: this.chairs,
    });
  }

  
  /**
   * 门的交互状态（HUD 每帧读）：null = 不在任何门前。
   * `open` 是目标状态，门刚开始动时提示就切成"关门"。
   */
  get doorPrompt(): { near: boolean; open: boolean } | null {
    return this.doorSystem.prompt;
  }

  /** 椅子交互提示（HUD 每帧读）：'sit' 可坐 / 'stand' 可起身 / null 不在椅旁。 */
  get chairPrompt(): 'sit' | 'stand' | null {
    return this.chairs.prompt;
  }

  /** 照相模式是否开启（HUD 隐藏 + 人物冻结 + 滚轮变焦）。 */
  private photoMode = false;
  /** 进入照相模式前的 FOV，退出时还原 */
  private photoFovBefore = 72;

  get photoModeEnabled(): boolean {
    return this.photoMode;
  }

  /**
   * 开关照相模式。
   *
   * - 人物冻结（零意图、不跳、不交互），**视角仍可自由转动**；
   * - 滚轮变焦 24°~85°（窄焦拍特写、广角拍全景）；
   * - HUD 隐藏，只留一行"P 退出"提示（见 Hud.tsx）。
   *
   * 不暂停世界：云、雨、落叶照常走，拍照时画面有生气。
   */
  setPhotoMode(on: boolean): void {
    if (on === this.photoMode) return;
    this.photoMode = on;
    this.playerController.setFrozen(on);
    if (on) {
      this.photoFovBefore = this.cameraController.settings.fov;
    } else {
      this.cameraController.settings.fov = this.photoFovBefore;
    }
  }

  /** 椅子诊断（调试/截图断言用）。 */
  get chairInfo(): StreetChairField['info'] {
    return this.chairs.info;
  }

  /**
   * 当前玩家脚底位置：优先物理位姿，第一帧物理还没跑时退回胶囊推算。
   * 椅子系统用，避免两处各写一份"脚底在哪"。
   */
  private playerPosNow(): { x: number; y: number; z: number } {
    const pose = this.playerController.pose;
    if (pose) return pose;
    const c = this.physics.playerPosition();
    return { x: c.x, y: c.y - 0.85, z: c.z };
  }

  /** 把椅子系统的坐姿锚点同步给玩家控制器（坐 / 站两种方向）。 */
  private syncSeat(): void {
    const a = this.chairs.anchor;
    if (a) {
      this.playerController.setSeated({ x: a.eye.x, y: a.eye.y, z: a.eye.z, yaw: a.yaw });
    } else {
      this.playerController.setSeated(null);
    }
  }

  /** 调试/验收钩子：直接开合某扇门（截图用）。 */
  setDoorOpen(index: number, open: boolean, instant = false): void {
    this.doorSystem.setOpen(index, open, instant);
  }

  /** 挂载 canvas：渲染器、尺寸同步、输入绑定。 */
  attach(canvas: HTMLCanvasElement, container: HTMLElement): void {
    this.renderer = new RendererManager(canvas);
    this.renderer.attachResize(container, (w, h) => {
      this.cameraRig.setAspect(w, h);
      this.cameraController.setAspect(w, h);
    });
    this.input.attach(canvas);
    /**
     * 时空门：原场景主路中段那扇门放进 sceneManager.scene；
     * 玩家走近 → 黑屏淡出 → onPortalSwitch 做真正的场景切换。
     */
    this.portalSystem?.dispose();
    this.portalSystem = new PortalSystem(container, this.sceneManager.scene, ORIGIN_GATE_POS, (to) =>
      this.onPortalSwitch(to),
    );
    this.portalSystem.setEnabled(this.userPortalEnabled);
  }

  /**
   * 「时空门」开关落地：原场景的门体显隐/触发由 PortalSystem 管，
   * 海边那扇回程门在 SeasideScene 里，一并同步可见性。
   */
  private applyPortalEnabled(on: boolean): void {
    if (this.seaside) this.seaside.gate.group.visible = on;
    this.portalSystem?.setEnabled(on);
  }

  /** 当前所在场景（'origin' 村庄 / 'seaside' 海边小径） */
  get activeScene(): SceneId {
    return this.portalSystem?.activeScene ?? 'origin';
  }

  /** 靠近时空门时的提示文案；远离时为 null（HUD 每帧读） */
  get portalPrompt(): string | null {
    if (!this.portalSystem || this.portalSystem.activeScene !== 'origin') return null;
    return this.portalSystem.prompt;
  }

  /** 场景切换的实际落地：保存/恢复原场景位姿，切像素风与体积光。 */
  private onPortalSwitch(to: SceneId): void {
    if (this.photoMode) this.setPhotoMode(false); // 先退照相，fov 还原
    if (to === 'seaside') {
      const c = this.physics.playerPosition();
      this.originReturn = {
        cx: c.x,
        cy: c.y,
        cz: c.z,
        yaw: this.cameraController.yaw,
        pitch: this.cameraController.pitch,
      };
      if (!this.seaside) this.seaside = new SeasideScene(this.cameraController);
      this.seaside.resetPose();
      this.renderer?.setVolumetricEnabled(false);
      // 分辨率跟村庄一致：用设置里的像素比上限 + 正常的平滑缩放
      this.renderer?.setPixelatedLook(false);
      this.renderer?.setPixelRatioCap(this.userPixelCap);
    } else {
      this.renderer?.setPixelatedLook(false);
      this.renderer?.setVolumetricEnabled(this.userVolumetric);
      this.renderer?.setPixelRatioCap(this.userPixelCap);
      const r = this.originReturn;
      if (r) {
        this.physics.teleportPlayer(r.cx, r.cy, r.cz);
        this.motor.resetMotion();
        this.cameraController.yaw = r.yaw;
        this.cameraController.pitch = r.pitch;
        this.originReturn = null;
      }
    }
    // 丢弃切场景前残留的鼠标/按键增量，避免刚落地就甩视角
    this.input.consumeLookDelta();
  }

  /**
   * 加载场景资源并注入场景。会话 mount 期间调用（处于 Loading 态）。
   * 贴图失败不抛错：保留纯色照常可用。
   *
   * 音效已按用户要求全部移除（公共音频文件与脚步加载均已删除），
   * 这里的加载只剩贴图。
   */
  async loadLevelAssets(): Promise<void> {
    await this.textures.preloadAll();
    this.sceneManager.applyTextures(this.textures);
    /**
     * 烘焙环境贴图（IBL）。
     *
     * 必须等渲染器就绪：PMREM 需要真实的 WebGL 上下文。
     * 放在 applyTextures 之后、进入 Playing 之前，所以玩家看不到
     * "金属先是黑块、进场后才变亮"的跳变。
     *
     * 只用一次烘焙：天空仅云在缓慢漂移，环境光的低频分量几秒才变一点点，
     * 每帧重烘要几十毫秒，完全不值得（详见 environmentIbl.ts 的说明）。
     */
    if (this.renderer) {
      this.sceneManager.bakeEnvironment(this.renderer.renderer);
    }

    /**
     * 主人公模型：MC 风格方块人由代码生成，调用即就绪（见 ThirdPersonView.load）。
     */
    this.thirdPersonView.load();
  }

  /** 主人公模型状态（验收/调试用） */
  get playerModelInfo(): ThirdPersonView['info'] {
    return this.thirdPersonView.info;
  }

  /**
   * 解除音频自动播放限制。必须在用户点击（手势调用栈）内执行。
   * GameSession 在进入 Playing 时调用。
   */
  unlockAudio(): void {
    void this.audio.unlock();
  }

  update(time: GameTime, state: GameState): void {
    /**
     * 天空穹顶跟随**当前实际渲染用的那个相机**的水平位置。
     *
     * 这里踩过一个很隐蔽的坑：原来写的是
     *   `this.useFpsCamera ? cameraController.camera : cameraRig.camera`
     * 但 `render()` 用的是 `freeCamera ?? (...)` —— 两者在 freeCamera
     * 模式下不是同一个对象。于是穹顶跟着 menu 里的环绕相机（每帧在转圈）
     * 移动，而画面由静止的 freeCamera 渲染，穹顶相对相机每帧都在滑，
     * 屏幕顶边出现地平线色/天顶色交替的像素（8 帧连拍极差 93）。
     *
     * 现在抽一个 activeCamera() 让 update 和 render 共用同一份判断，
     * 顺便保证"跟随"永远跟随正在渲染的那个。
     */
    const visualTime = this.clockFreeze ?? time.nowMs / 1000;
    const portal = this.portalSystem;
    /**
     * 第二场景（海边黄昏小径）：完全绕开原场景的天空/天气/物理/门/椅子/第三人称，
     * 只推进 SeasideScene 自己的第一人称走与动画，再用同一台相机做门触发检测。
     */
    if (portal && portal.activeScene === 'seaside') {
      if (this.photoMode) this.setPhotoMode(false);
      if (state === GameState.Playing) {
        const ss = this.seaside!;
        ss.update(time.delta, visualTime, this.input);
        portal.update(time.delta, visualTime, this.cameraController.camera.position);
      } else if (state === GameState.Paused) {
        this.input.consumeLookDelta();
      } else {
        this.cameraRig.update(time.delta);
      }
      return;
    }

    const cam = this.activeCamera();
    this.sceneManager.syncSky(cam.position.x, cam.position.z);
    /**
     * 冻结时刻（验收工具用）。
     *
     * 设了 `__fps.freezeClock(t)` 之后，天空/雨/落叶全部按这个固定时间渲染，
     * 于是连续两张截图除了"被开关的那个对象"之外**逐像素一致**，
     * 差分就能干净地隔离出目标对象。
     *
     * 为什么必须有这个：没有它，云在漂移 —— 实测天空区域首末帧差 26.8%，
     * 差分图里满是云造成的假信号，把雨的 1.2% 淹掉。
     * 之前 e2e-flicker 也踩过同一个坑（最后改成判相邻帧差）。
     *
     * 只影响**视觉时间**，不冻结物理与输入：验收脚本要能自由移相机。
     */
    this.sceneManager.updateSky(visualTime);
    /**
     * 天气（雨 / 落叶 / 天气过渡）必须和天空用同一个相机
     * （见 activeCamera 的注释）。
     * 雨的盒体以相机为中心，用错相机会表现为"雨跟着菜单镜头飘"。
     *
     * 传 delta 是为了推进天气过渡 —— 用累计时间算过渡会让
     * "切档那一刻的 time 值"变成起点，帧率一变过渡速度就跟着变。
     */
    this.sceneManager.updateWeather(visualTime, this.clockFreeze === null ? time.delta : 0, cam);

    /**
     * 环境变化：Playing 时按轮换表推进天气。
     *
     * ## 为什么只在 Playing 推进
     *
     * 菜单/暂停/加载时天气不该继续变 —— 那两个状态下玩家没有在"经历"世界，
     * 而且更重要：**截图与验收脚本都在 Menu 态跑**。
     * 如果菜单里也推进，每次跑 e2e-shots / e2e-flicker 拍到的天气都不同，
     * 像素基线立刻失去可比性（历史上踩过一次：以为画面变暗是光照问题，
     * 实际是云量碰巧高了一档）。
     *
     * 闸门条件（autoWeather / 状态 / 冻结时钟）全部收在 EnvironmentDirector.tick 里，
     * 与验收快进共用同一份判断（见 runtime/environmentDirector.ts）。
     */
    this.envDirector.tick(time.delta, state === GameState.Playing, this.clockFreeze !== null);

    switch (state) {
      case GameState.Menu:
      case GameState.Loading:
        this.cameraRig.update(time.delta);
        break;
      case GameState.Playing:
        // 每帧顺序（规范 §5）：输入已采样 → 视角+移动+物理 → 相机贴眼
        // 门先于玩家：门的运动学姿态在玩家步进的 world.step 里生效，
        // 玩家这一帧撞到的是门"此刻"的位置（不会晚一帧）。
        /**
         * 坐姿状态以椅子系统为唯一真相：任何路径改了坐/站（E 交互、调试钩子），
         * 都在这里补一次同步，避免相机与椅子各说各话。
         */
        if (this.chairs.seated !== this.playerController.seated) this.syncSeat();
        /// P：照相模式开关；开启时滚轮变焦（人物由 PlayerController 冻结）
        if (this.input.consumePhotoEdge()) this.setPhotoMode(!this.photoMode);
        if (this.photoMode) {
          const wheel = this.input.consumeWheel();
          if (wheel !== 0) {
            this.cameraController.settings.fov = Math.min(
              85,
              Math.max(24, this.cameraController.settings.fov + wheel * 0.03),
            );
          }
        }
        this.doorSystem.update(time.delta);
        this.playerController.update(time.delta, time.nowMs);
        this.thirdPersonView.update(time.delta);
        /**
         * 时空门检测放在玩家步进之后：用的是这一帧相机最终落到眼位的位置。
         * portal.update 内部若触发切换，会同步调 onPortalSwitch（先黑屏满再切）。
         */
        if (portal) portal.update(time.delta, visualTime, this.cameraController.camera.position);
        break;
      case GameState.Paused:
        // 冻结模拟；吞掉残留鼠标增量（规范 §6：暂停清空持续状态）
        /// 暂停即退出照相模式：避免"照相提示浮在暂停菜单上"的错位
        if (this.photoMode) this.setPhotoMode(false);
        this.input.consumeLookDelta();
        /**
         * 不再在这里写 `audio.setMuted(true)`。
         *
         * 静音现在有两个来源（暂停 + 玩家的设置开关），必须合并成
         * 一个写入口 —— 就是 GameSession.syncMute()。
         * 两处各写一次会互相覆盖：暂停静音后玩家取消静音，
         * 下一帧这里又把 muted 置回 true（或者反过来）。
         */
        break;
    }
  }

private activeCamera(): THREE.PerspectiveCamera {
    return this.freeCamera
      ? this.freeCamera
      : this.useFpsCamera
        ? this.cameraController.camera
        : this.cameraRig.camera;
  }

  render(): void {
    if (!this.renderer) return;

    /**
     * 第二场景（海边黄昏小径）：用自己的场景与固定的调色/曝光/泛光。
     * 体积光 pass 在切进来时已关掉（海边没有太阳体积光，也省一趟 pass）。
     */
    if (this.portalSystem?.activeScene === 'seaside' && this.seaside) {
      this.renderer.setExposure(1.08);
      this.gradeShadow.set(1.0, 1.0, 1.0);
      this.gradeHighlight.set(1.0, 1.0, 1.0);
      this.renderer.setGradeTints(this.gradeShadow, this.gradeHighlight);
      this.renderer.setGradeSaturation(1.14);
      this.renderer.setBloom(0.42);
      const cam = this.freeCamera ?? this.cameraController.camera;
      this.renderer.render(this.seaside.scene, cam);
      return;
    }

    /**
     * 天气驱动的曝光与色调，每帧同步到渲染器。
     *
     * 为什么放在 render() 而不是 update()：
     * render 一定会紧跟着画面生成，而 update 在某些状态下（比如暂停）
     * 可能被跳过。放这里能保证"这一帧画出去的，用的就是这一帧的天气值"，
     * 不会出现"雨已经变大了但曝光还是上一档"的一帧延迟。
     */
    const w = this.sceneManager.currentWeather;
    this.renderer.setExposure(GameConfig.renderer.exposure * w.exposure);
    this.gradeShadow.set(w.gradeShadowTint[0], w.gradeShadowTint[1], w.gradeShadowTint[2]);
    this.gradeHighlight.set(w.gradeHighlightTint[0], w.gradeHighlightTint[1], w.gradeHighlightTint[2]);
    this.renderer.setGradeTints(this.gradeShadow, this.gradeHighlight);
    /// 饱和度跟时间：黄昏 / 黎明的色彩浓度比正午高（见 timePresets）
    this.renderer.setGradeSaturation(w.gradeSaturation);
    /// 泛光跟环境：太阳低角时高光溢出更强（见 environment.ts 的合成规则）
    this.renderer.setBloom(w.bloomStrength);

    /**
     * 体积光与最终画面必须用**同一个**相机。
     * 与 syncSky 踩过的坑同源：两处各算一次 activeCamera 必然漂移。
     */
    const cam = this.activeCamera();
    this.volumetric.update(cam, w, this.renderer);

    this.renderer.render(this.sceneManager.scene, cam);
  }

  /**
   * 体积光的当前参数（验收用）。详见 VolumetricTracker.info。
   *
   * 用户报的是"镜头转到一定角度，太阳就不发散光线了"—— 那是**连续量
   * 出现台阶**的问题，只有把 visibility 逐角度采样才能判；
   * 看截图是看不出来的（单帧永远"看着还行"）。
   */
  get volumetricInfo(): { visibility: number; strength: number } {
    return this.volumetric.info;
  }

// ---------------- 环境变化（时间 × 天气 双维度轮换） ----------------
  //
  // 轮换状态机（weatherCycler / timeCycler / autoWeather / autoTime /
  // 过渡节奏 / 验收快进）已迁到 EnvironmentDirector（runtime/environmentDirector.ts）。
  // Game 只保留委托入口，对外 API 不变。

  /**
   * 手动切换天气（会关闭天气自动轮换）—— 委托 EnvironmentDirector。
   *
   * 这是对外的唯一天气入口 —— UI、场景脚本、调试钩子都走这里，
   * 而不是直接拿 sceneManager 调（那样会自动轮换状态不同步）。
   *
   * @param instant true = 立刻落档（验收脚本/设置界面用）；
   *                false = 按当前过渡速度平滑过去（轮换/脚本用）
   */
  setWeather(key: string, instant = false): void {
    this.envDirector.setWeather(key, instant);
  }

  /** 手动切换时间（会关闭时间自动轮换）。与 setWeather 完全对称。 */
  setTimeOfDay(key: string, instant = false): void {
    this.envDirector.setTimeOfDay(key, instant);
  }

  /** 开关自动天气轮换。开启时把轮换器对齐到当前档，避免立刻跳档。 */
  setAutoWeather(enabled: boolean): void {
    this.envDirector.setAutoWeather(enabled);
  }

  /** 开关自动时间轮换（太阳继续走 / 钉住不动）。 */
  setAutoTime(enabled: boolean): void {
    this.envDirector.setAutoTime(enabled);
  }

  /** 设置天气轮换的停留时长倍率（设置界面用） */
  setWeatherDwellScale(scale: number): void {
    this.envDirector.setWeatherDwellScale(scale);
  }

  /** 设置时间轮换的停留时长倍率（设置界面用） */
  setTimeDwellScale(scale: number): void {
    this.envDirector.setTimeDwellScale(scale);
  }

  /** 自动轮换是否开启（天气维度） */
  get autoWeatherEnabled(): boolean {
    return this.envDirector.autoWeatherEnabled;
  }

  /** 自动轮换是否开启（时间维度） */
  get autoTimeEnabled(): boolean {
    return this.envDirector.autoTimeEnabled;
  }

  /**
   * 环境轮换的只读快照（HUD / 验收用）。
   *
   * 两个维度各自给出 current/next/remaining，外加当前显示名；
   * 详见 EnvironmentDirector.weatherCycleInfo。
   */
  get weatherCycleInfo(): EnvironmentDirector['weatherCycleInfo'] {
    return this.envDirector.weatherCycleInfo;
  }

  /**
   * 快进轮换器（仅验收工具用），详见 EnvironmentDirector.advanceWeatherFor。
   */
  advanceWeatherFor(seconds: number): { weather: string[]; time: string[] } {
    return this.envDirector.advanceWeatherFor(seconds);
  }

  /**
   * 应用整套玩家设置（设置界面的**唯一**落地点）。
   *
   * 分五块：音频 → 相机 → 画质三项 → 时间/天气（委托环境导演）→ 植被/季节。
   * 幂等：可以每帧调用（设置界面在 onChange 里调，一次性）。
   */
  applySettings(s: {
    volume: number;
    sensitivity: number;
    invertY: boolean;
    fov: number;
    pixelRatioCap: number;
    /** 阴影贴图边长（0 = 关阴影）。由 app 层从画质档位换算而来 */
    shadowMapSize: number;
    /** 地被密度倍率 0~1。同样由 app 层换算，Game 不认识"档位名" */
    vegetationDensity: number;
    volumetric: boolean;
    autoWeather: boolean;
    weatherKey: string;
    weatherDwellScale: number;
    autoTime: boolean;
    timeKey: string;
    timeDwellScale: number;
    windScale: number;
    leafStyle: LeafStyle;
    seasonKey: SeasonKey;
    /** 时空门总开关（app 层设置项 portalEnabled 原样透传） */
    portalEnabled: boolean;
  }): void {
    this.audio.setVolume(s.volume);
    this.cameraController.applySettings({
      sensitivity: s.sensitivity,
      invertY: s.invertY,
      fov: s.fov,
    });
    /**
     * 画质三项。放在最前面：它们改的是 RT / 阴影纹理的尺寸，
     * 与后面的环境写入互不依赖，但**必须在建好 renderer 之后** ——
     * 主菜单里改设置时 Game 已经有了 renderer（构造顺序保证），
     * 所以这里不需要再判空 renderer，只有 sceneManager 的灯光
     * 可能还没建（`buildLighting` 之前），那由 setShadowQuality
     * 内部的 `if (!sun) return` 兜住，建好之后 `applySettings`
     * 会因为设置订阅再跑一次。
     */
    this.userPixelCap = s.pixelRatioCap;
    this.userVolumetric = s.volumetric;
    if (this.portalSystem?.activeScene === 'seaside') {
      // 人在海边时改设置：分辨率继续跟随玩家设置（不再锁低清像素风）；体积光只在海边关
      this.renderer?.setPixelatedLook(false);
      this.renderer?.setPixelRatioCap(s.pixelRatioCap);
      this.renderer?.setVolumetricEnabled(false);
    } else {
      this.renderer?.setPixelRatioCap(s.pixelRatioCap);
      this.renderer?.setVolumetricEnabled(s.volumetric);
    }
    this.sceneManager.setShadowQuality(s.shadowMapSize);
    this.sceneManager.setVegetationDensity(s.vegetationDensity);

    /*
     * 时空门开关。放在渲染分支之后：若关掉时人正在海边，
     * setEnabled(false) 会触发 onPortalSwitch('origin') 把相机/渲染参数还原回原场景，
     * 不能被前面刚写好的"海边渲染参数"再覆盖回来。
     */
    this.userPortalEnabled = s.portalEnabled;
    this.applyPortalEnabled(s.portalEnabled);

    /// 时间 / 天气（自动开关、停留倍率、过渡节奏）统一委托环境导演
    this.envDirector.applySettings({
      autoWeather: s.autoWeather,
      weatherKey: s.weatherKey,
      weatherDwellScale: s.weatherDwellScale,
      autoTime: s.autoTime,
      timeKey: s.timeKey,
      timeDwellScale: s.timeDwellScale,
    });

    /**
     * 植被 / 季节项。
     *
     * 放在最后、且**不受 auto* 分支影响** —— 它们不是"轮换档位"，
     * 没有自动与手动的区分：设成多少就是多少，一直生效。
     *
     * 顺序上先季节、后飘落物：季节的 `applyEnvironment` 会重写光/雾，
     * 飘落物只是 uniform，两者不冲突。但语义上季节先落地，
     * 万一将来季节表里带了默认 leafStyle，也不会覆盖玩家本次的选择。
     */
    this.sceneManager.setWindScale(s.windScale);
    this.sceneManager.setSeason(s.seasonKey);
    this.sceneManager.setLeafStyle(s.leafStyle);
  }

  /**
   * 渲染器诊断快照（性能验收工具用）。
   *
   * `this.renderer` 是 private —— 工具读的是这个只读快照，
   * 而不是绕过封装去摸私有字段（那样一改字段名工具就静默失效）。
   */
  get perfInfo(): {
    calls: number;
    triangles: number;
    geometries: number;
    textures: number;
    programs: number;
    pixelRatio: number;
    bufferWidth: number;
    bufferHeight: number;
    volumetricOn: boolean;
  } | null {
    const rm = this.renderer;
    if (!rm) return null;
    return { ...rm.perfInfo, volumetricOn: rm.volumetricPassEnabled };
  }

  /** 跨帧统计真实 draw call（见 RendererManager.measureFramePasses） */
  measureFramePasses(frames = 3): Promise<{ callsPerFrame: number; trisPerFrame: number }> {
    return this.renderer?.measureFramePasses(frames) ?? Promise.resolve({ callsPerFrame: -1, trisPerFrame: -1 });
  }

  /** 天气色调的复用向量（每帧写，避免分配） */
  private readonly gradeShadow = new THREE.Vector3(0.90, 0.99, 1.10);
  private readonly gradeHighlight = new THREE.Vector3(1.06, 1.03, 0.98);

  /**
   * 开发调试：把渲染切换到指定机位的自由相机。
   * 用于截图验收（tools/e2e-shots.mjs）——headless 环境里没法用指针锁转视角。
   * eye / look 都是世界坐标。
   *
   * 注：本方法与 freeCamera 字段会留在生产包内（约 300 字节），
   * 但调用入口 window.__fps 已被 import.meta.env.DEV 门控，生产环境无法触达。
   * 不为此再拆一个 dev-only 模块——那会让 Game 多一层间接，收益不值。
   */
  setFreeCamera(eye: [number, number, number], look: [number, number, number]): void {
    if (!this.freeCamera) {
      this.freeCamera = new THREE.PerspectiveCamera(
        GameConfig.camera.fov,
        16 / 9,
        GameConfig.camera.near,
        GameConfig.camera.far,
      );
    }
    this.freeCamera.position.set(eye[0], eye[1], eye[2]);
    this.freeCamera.lookAt(look[0], look[1], look[2]);
    this.freeCamera.updateMatrixWorld(true);
  }

  /** 开发调试：退出自由相机，回到会话控制的相机。 */
  clearFreeCamera(): void {
    this.freeCamera = null;
  }

  /**
   * 视觉时钟冻结值（null = 正常走时）。
   *
   * 验收工具用它把云/雨/落叶的时间钉死，这样"开/关某个对象"的两张截图
   * 之间除了目标对象之外逐像素一致，差分才是干净的。
   * 见 update() 里 visualTime 的注释。
   */
  private clockFreeze: number | null = null;

  /** 开发调试：冻结/解冻视觉时钟。传 null 恢复。 */
  freezeClock(t: number | null): void {
    this.clockFreeze = t;
  }

  /** 会话在状态切换时调用：Playing/Paused 用第一人称相机。 */
  setActiveCamera(useFps: boolean): void {
    this.useFpsCamera = useFps;
  }

  /**
   * 会话切回菜单 / 重开一局时调用：强制回到原场景（若在海边会还原像素比、
   * 体积光与玩家位姿），并取消进行中的过场、解除当前帧的触发武装。
   */
  resetPortal(): void {
    this.portalSystem?.reset('origin');
  }

  /** 调试/验收：不走过场直接切场景。 */
  debugEnterScene(to: SceneId): void {
    this.portalSystem?.forceScene(to);
  }

  /** 调试/验收：直接摆海边机位（z 沿路，offsetX 相对路中心，yaw/pitch 弧度）。 */
  debugSetSeasidePose(z: number, offsetX: number, yaw: number, pitch: number): void {
    this.seaside?.debugSetPose(z, offsetX, yaw, pitch);
  }

  /** 调试/验收：沿海边回路线弧长 s 米处摆机位（yaw 省略时顺行进方向）。 */
  debugSetSeasideLoopPose(s: number, off: number, yaw?: number, pitch?: number): void {
    this.seaside?.debugSetLoopPose(s, off, yaw, pitch);
  }

  /** 调试/验收：传送门与第二场景状态快照。 */
  get portalInfo(): { activeScene: SceneId; fade: number; prompt: string | null; seasidePose: { x: number; y: number; z: number; yaw: number; pitch: number } | null } {
    return {
      activeScene: this.activeScene,
      fade: this.portalSystem?.fade ?? 0,
      prompt: this.portalPrompt,
      seasidePose: this.seaside ? this.seaside.pose : null,
    };
  }

  dispose(): void {
    this.portalSystem?.dispose();
    this.portalSystem = null;
    this.thirdPersonView.dispose();
    this.seaside?.dispose();
    this.seaside = null;
    this.input.detach();
    this.cameraRig.dispose();
    this.renderer?.dispose();
    this.renderer = null;
    disposePortalShared();
    this.chairs.dispose();
    this.doorSystem.dispose();
    this.sceneManager.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.assets.dispose();
    this.physics.dispose();
  }
}

export { GameConfig };

/**
 * 异步工厂：先加载 Rapier wasm 并构建物理世界，再组装 Game。
 * 会话 mount 时 await 本函数（期间处于 Loading 态，架构规范 §4）。
 */
export async function createGame(): Promise<Game> {
  const physics = await PhysicsWorld.create();
  const game = new Game(physics);
  return game;
}
