import type { Game } from '../game/core/Game';
import { GameLoop } from '../game/core/GameLoop';
import { EventBus } from '../game/core/EventBus';
import { GameState } from '../game/core/types';
import type { GameCommand, HudSnapshot, StateChangedPayload } from '../game/core/types';
import { settingsStore, SHADOW_MAP_SIZES, DETAIL_LEVELS } from './settings';
import type { SettingsState } from './settings';

/**
 * GameSession（应用层 · 会话入口，架构规范 §4/§12）。
 *
 * - 持有唯一 GameLoop；统一维护 GameState，UI 只读快照 + 发命令（单向数据流）。
 * - Playing = 第一人称自由行走（Pointer Lock 在场）；Menu/Loading = 观察相机。
 * - Pointer Lock 丢失自动转 Paused；Resume/StartMission 在用户手势栈内请求锁定，
 *   被拒绝则保持 Paused 并提示点击重试（风险文档 §9：申请/释放/拒绝都要处理）。
 * - 暂停冻结模拟但保持渲染（UI 规范 §3.5 保留场景背景）。
 */
export class GameSession {
  readonly bus = new EventBus();
  private game: Game | null = null;
  private loop: GameLoop | null = null;
  private state: GameState = GameState.Boot;
  private visibilityHandler: (() => void) | null = null;
  private mounting = false;
  private lockDenied = false;

  /**
   * 从主菜单开始自由模式。
   *
   * 开局前恢复玩家保存的时间 / 天气 / 季节 / 画质设置；
   * 随后派发 StartMission 请求指针锁并进入 Playing。
   */
  start(): void {
    if (this.game) this.applySettings(settingsStore.load());
    this.dispatch('StartMission');
  }

  /**
   * 应用一套玩家设置（设置界面每改一项就调一次）。
   *
   * ## 静音的两个来源必须分开
   *
   * `AudioManager.muted` 被两处写：
   *   a) 暂停时 GameSession 强制静音（`setMuted(true)`）
   *   b) 玩家在设置里打开"静音"
   *
   * 如果两者共用一个字段，恢复游戏时会把玩家的静音意图冲掉，
   * 或者玩家取消静音时会误把暂停静音也解掉。
   * 这里让设置只写 **volume**，静音交给 `mutedBySettings` 与暂停状态
   * 合并后写一次 —— 合并点在 `syncMute()`。
   */
  applySettings(s: SettingsState): void {
    this.mutedBySettings = s.muted;
    if (this.game) {
      /**
       * 画质档位在这里**换算成物理量**再交给 Game。
       *
       * `shadowQuality: 'medium'` 这种字符串属于"设置界面"的语言，
       * 而引擎只该认识"阴影贴图 2048"。换算收在桥接层，
       * Game 就无需 import 设置模块（那会让 core 反向依赖 app）。
       */
      this.game.applySettings({
        ...s,
        shadowMapSize: SHADOW_MAP_SIZES[s.shadowQuality],
        vegetationDensity: DETAIL_LEVELS[s.detailLevel],
      });
      this.syncMute();
    }
  }

  /** 玩家在设置里指定的静音（与暂停静音独立） */
  private mutedBySettings = false;

  /**
   * 把「玩家静音 ∨ 暂停中」合并后写入音频层。
   *
   * 单一写入口 —— 任何影响静音的路径（进入/退出暂停、改设置）
   * 都必须调它，否则两个来源会互相覆盖。
   */
  private syncMute(): void {
    if (!this.game) return;
    this.game.audio.setMuted(this.mutedBySettings || this.state === GameState.Paused);
  }

  getSnapshot(): HudSnapshot {
    const inSeaside = this.game?.activeScene === 'seaside';
    const pose = this.state === GameState.Playing && !inSeaside ? this.game?.playerController.pose : null;
    return {
      state: this.state,
      fps: Math.round(this.loop?.time.fps ?? 0),
      worstFrameMs: Math.round((this.loop?.time.worstFrameMs ?? 0) * 10) / 10,
      minFrameMove:
        this.state === GameState.Playing
          ? Math.round((this.game?.playerController.minFrameMove ?? 0) * 10000) / 10000
          : 0,
      pointerLocked: this.game?.input.locked ?? false,
      lockDenied: this.lockDenied,
      player: pose
        ? {
            x: pose.x, y: pose.y, z: pose.z, grounded: pose.grounded,
            climbing: pose.climbing,
            nearLadder: this.game?.playerController.nearLadder ?? false,
            nearDoor: this.game?.doorPrompt?.near ?? false,
            doorOpen: this.game?.doorPrompt?.open ?? false,
          }
        : null,
      weatherLabel: this.game?.sceneManager.weatherLabel ?? '',
      weatherRemaining: Math.round(this.game?.weatherCycleInfo.remaining ?? 0),
      weatherAuto: this.game?.autoWeatherEnabled ?? false,
      /**
       * HUD 的环境显示拆成「时间」与「天气」两段。
       *
       * 合并成一个字符串（如「黄昏 · 暴雨」）在这里也能拼，
       * 但拆开传给 UI 更利于排版：时间可以作为主标题、天气作为副标题，
       * 也便于验收脚本分别断言两个维度各自在推进。
       */
      timeLabel: this.game?.sceneManager.timeLabel ?? '',
      timeRemaining: Math.round(this.game?.weatherCycleInfo.time.remaining ?? 0),
      timeAuto: this.game?.autoTimeEnabled ?? false,
      chairPrompt:
        this.state === GameState.Playing ? (this.game?.chairPrompt ?? null) : null,
      photoMode: this.game?.photoModeEnabled ?? false,
      portalPrompt: this.state === GameState.Playing ? (this.game?.portalPrompt ?? null) : null,
      inSeaside,
    };
  }

  /** 创建 3D 世界与物理，完成后进入菜单态。 */
  async mount(canvas: HTMLCanvasElement, container: HTMLElement): Promise<void> {
    if (this.game || this.mounting) return; // 幂等：避免双循环/双物理世界
    this.mounting = true;
    try {
      this.setState(GameState.Loading);
      /**
       * 先让浏览器把「启动中」菜单真正画到屏幕上，再开始解析 wasm / 构建场景。
       * 否则重型模块求值会顶掉首帧，用户看到的仍是很久以后的菜单。
       */
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0)));
      });
      /**
       * 延迟加载 3D 引擎：首屏只加载 React 菜单壳，物理 wasm / Three 场景
       * 的下载与实例化放进后台动态 chunk；菜单能先出现，不再空白等很久。
       */
      const { createGame } = await import('../game/core/Game');
      this.game = await createGame();
      this.game.attach(canvas, container);
      /**
       * 引擎就绪后立刻套用一次持久化设置。
       *
       * 必须放在 loadLevelAssets **之前**：
       * - 音量要在创建 GainNode 之前设进去，否则第一声脚步会满音量响
       * - 相机 FOV 要在第一次 update 之前定好，否则会有一帧 72° 再跳变
       * - 天气要在天空穹顶建好之后（createGame 内已建）才能 applyWeather
       */
      this.applySettings(settingsStore.load());
      // 贴图在挂载后加载并注入：期间已有纯色场景可渲染，用户不会看到黑屏
      await this.game.loadLevelAssets();
      this.game.input.onPointerLockChange = (locked) => {
        // 锁丢失（用户按 Esc / 浏览器拒绝后）：自由行走中自动暂停
        if (!locked && this.state === GameState.Playing) {
          this.setState(GameState.Paused);
        }
      };

      this.loop = new GameLoop(
        (time) => this.game?.update(time, this.state),
        () => this.game?.render(),
      );

      this.visibilityHandler = () => {
        if (document.hidden && this.state === GameState.Playing) {
          this.dispatch('Pause');
        } else if (!document.hidden) {
          this.loop?.time.reset();
        }
      };
      document.addEventListener('visibilitychange', this.visibilityHandler);

      this.loop.start();
      this.setState(GameState.Menu);
    } catch (err) {
      console.error('[GameSession] 初始化失败:', err);
      this.bus.emit('session:error', { message: String(err) });
      this.setState(GameState.Menu); // 兜底：仍可展示菜单（场景未挂载时为空白）
    } finally {
      this.mounting = false;
      // 开发调试钩子：截图/探针脚本通过 window.__fps 控制自由相机。
      // 仅在 dev 构建挂载；生产构建 import.meta.env.DEV 为 false，这段被摇树移除。
      if (import.meta.env.DEV && this.game) {
        (window as unknown as { __fps?: unknown }).__fps = {
          game: this.game,
          session: this,
          setFreeCamera: (eye: [number, number, number], look: [number, number, number]) =>
            this.game?.setFreeCamera(eye, look),
          clearFreeCamera: () => this.game?.clearFreeCamera(),
          /** 门系统（验收用）：列出门位 / 直接开合 / 读交互提示 */
          doors: () => this.game?.doorSystem.debugList ?? [],
          setDoorOpen: (index: number, open: boolean, instant = false) =>
            this.game?.setDoorOpen(index, open, instant),
          doorPrompt: () => this.game?.doorPrompt ?? null,
          /**
           * 冻结视觉时钟：验收脚本做"开/关某对象"的差分时，
           * 必须让云停住，否则天空的漂移会淹掉目标信号。
           */
          freezeClock: (t: number | null) => this.game?.freezeClock(t),
          /** 切换天气（会关闭天气自动轮换，保证验收脚本设的档位不会自己跑掉） */
          setWeather: (key: string, instant = false) => this.game?.setWeather(key, instant),
          setAutoWeather: (enabled: boolean) => this.game?.setAutoWeather(enabled),
          /**
           * 切换时间（太阳位置）—— 与 setWeather 完全对称且**互不影响**。
           *
           * 这是验收脚本的核心理由之一：
           * 要能验"黄昏 + 暴雨"这种组合档位。
           */
          setTimeOfDay: (key: string, instant = false) => this.game?.setTimeOfDay(key, instant),
          setAutoTime: (enabled: boolean) => this.game?.setAutoTime(enabled),
          weatherCycle: () => this.game?.weatherCycleInfo,
          advanceWeatherFor: (s: number) => this.game?.advanceWeatherFor(s),
          /** 射线回显：地形/遮挡查询（探针脚本通用工具）。 */
          /** 时空门 / 第二场景（验收用）：直接切场景、摆机位、读状态 */
          portal: () => this.game?.portalInfo ?? null,
          enterScene: (to: 'origin' | 'seaside') => this.game?.debugEnterScene(to),
          seasidePose: (z: number, offsetX: number, yaw: number, pitch: number) =>
            this.game?.debugSetSeasidePose(z, offsetX, yaw, pitch),
          seasideLoopPose: (s: number, off: number, yaw?: number, pitch?: number) =>
            this.game?.debugSetSeasideLoopPose(s, off, yaw, pitch),
          castRay: (o: [number, number, number], d: [number, number, number], range = 300) => {
            const h = this.game?.physics.raycast(
              { x: o[0], y: o[1], z: o[2] },
              { x: d[0], y: d[1], z: d[2] },
              range,
            );
            return h
              ? { x: h.x, y: h.y, z: h.z, distance: h.distance, ground: h.ground }
              : null;
          },
        };
        /**
         * 天气预设表也挂上去：验收脚本要按 key 枚举档位、读目标值做对比。
         * 只读异步导入 —— 不能在这里同步 import，否则会把 weatherPresets
         * 及其依赖拖进主包（生产构建里这段整体被摇掉，白挂一个依赖）。
         */
        void import('../game/infrastructure/data/weatherPresets').then((m) => {
          (window as unknown as { __fpsWeather?: unknown }).__fpsWeather = m;
          ((window as unknown as { __fps: Record<string, unknown> }).__fps).weatherPresets =
            m.WEATHER_PRESETS;
        });
        /** 时间预设表同理：验收脚本要按 key 枚举、读太阳角度做断言。 */
        void import('../game/infrastructure/data/timePresets').then((m) => {
          (window as unknown as { __fpsTime?: unknown }).__fpsTime = m;
          ((window as unknown as { __fps: Record<string, unknown> }).__fps).timePresets =
            m.TIME_PRESETS;
        });
        // 探针脚本需要构造对比材质（如不受光的 Basic），把 THREE 也暴露出来
        void import('three').then((m) => {
          (window as unknown as { __THREE?: unknown }).__THREE = m;
        });
      }
    }
  }

  /** UI 命令入口。必须在用户手势调用栈内同步派发（Pointer Lock 要求）。 */
  dispatch(command: GameCommand): void {
    if (!this.game || !this.loop) return;
    switch (command) {
      case 'StartMission': {
        if (this.state !== GameState.Menu) break;
        this.game.resetPortal();
        this.game.playerController.reset();
        this.game.cameraController.yaw = 0;
        this.game.cameraController.pitch = 0;
        void this.enterPlaying();
        break;
      }
      case 'Pause': {
        if (this.state !== GameState.Playing) break;
        this.game.input.releasePointerLock();
        this.setState(GameState.Paused);
        break;
      }
      case 'Resume': {
        if (this.state !== GameState.Paused) break;
        void this.enterPlaying();
        break;
      }
      case 'ReturnToMenu': {
        if (this.state === GameState.Menu) break;
        this.game.input.releasePointerLock();
        this.game.resetPortal();
        this.setState(GameState.Menu);
        break;
      }
    }
  }

  /** 请求指针锁；成功后才进入 Playing（避免"没锁上的进入态"）。 */
  private async enterPlaying(): Promise<void> {
    if (!this.game) return;
    const ok = await this.game.input.requestPointerLock();
    this.lockDenied = !ok;
    if (!ok) {
      // 浏览器拒绝（如刚按过 Esc 的冷却期）：转入 Paused 面板，用户点击重试即可再次请求
      this.setState(GameState.Paused);
      return;
    }
    // 音频解锁必须在用户手势调用栈内。requestPointerLock 已 await 过一次，
    // 但仍在点击的微任务链上，Chromium/Firefox 都认可这一时序。
    this.game.unlockAudio();
    this.loop?.time.reset();
    this.game.setActiveCamera(true);
    this.setState(GameState.Playing);
    /**
     * 恢复音量走 syncMute 而不是 `setMuted(false)`。
     *
     * 原来写死 false 会**冲掉玩家在设置里开的静音** ——
     * 玩家静音后暂停再恢复，声音就自己回来了。
     * 合并逻辑见 syncMute。
     */
    this.syncMute();
  }

  private setState(next: GameState): void {
    if (next === this.state) return;
    const prev = this.state;
    this.state = next;
    if (this.game) {
      this.game.setActiveCamera(next === GameState.Playing || next === GameState.Paused);
      /**
       * 状态变化可能改变"是否该静音"（Playing ⇄ Paused），
       * 所以在这里统一重算一次 —— 这是静音状态的唯一触发点之一，
       * 另一个是玩家改设置（applySettings）。
       */
      this.syncMute();
    }
    this.bus.emit<StateChangedPayload>('state:changed', { from: prev, to: next });
  }

  onStateChange(handler: (p: StateChangedPayload) => void): () => void {
    return this.bus.on<StateChangedPayload>('state:changed', handler);
  }

  /** 会话销毁：停循环、解绑监听与输入、释放场景与物理资源（架构规范 §4 Cleanup）。 */
  destroy(): void {
    this.loop?.stop();
    this.loop = null;
    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    this.game?.dispose();
    this.game = null;
    this.bus.clear();
    this.state = GameState.Boot;
  }
}

/** 全局单例会话（MVP 单会话）。 */
export const gameSession = new GameSession();
