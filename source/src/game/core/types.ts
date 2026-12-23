/**
 * 共享核心类型（Core 层）。
 * 原则：Core 尽量零第三方依赖，不引用 React / DOM / Three.js 具体实现。
 */

/** 游戏全局状态枚举 —— 状态切换统一由 GameSession 执行（架构规范 §4）。 */
export enum GameState {
  Boot = 'Boot',
  Menu = 'Menu',
  Loading = 'Loading',
  Playing = 'Playing',
  Paused = 'Paused',
  Victory = 'Victory',
  Defeat = 'Defeat',
}

/** 应用 → 游戏方向的命令（架构规范 §14：命令表达"希望执行的动作"）。 */
export type GameCommand = 'StartMission' | 'ReturnToMenu' | 'Pause' | 'Resume';


/** 玩家状态摘要（低频，来自 PlayerMotor 位姿）。 */
export interface PlayerReadout {
  x: number;
  y: number;
  z: number;
  grounded: boolean;
  /** 正在攀爬（空格吸附后为 true） */
  climbing: boolean;
  /** 站在梯子旁可以按空格吸附（HUD 交互提示） */
  nearLadder: boolean;
  /** 站在门口可以按 E 交互（HUD 提示"开门/关门"） */
  nearDoor: boolean;
  /** 最近一樘门的目标状态：true = 正在开/已开 */
  doorOpen: boolean;
}

/** 游戏 → UI 方向的只读状态快照（低频、按需订阅）。 */
export interface HudSnapshot {
  state: GameState;
  /** 帧率（Hz），开发阶段验证运行时正常 */
  fps: number;
  /** 最近 1 秒最差帧间隔（ms），尖峰诊断 */
  worstFrameMs: number;
  /** 最近 1 秒单帧最小位移（米），"冻结帧"诊断 */
  minFrameMove: number;
  /** Pointer Lock 是否生效 */
  pointerLocked: boolean;
  /** 最近一次指针锁请求是否被浏览器拒绝（Esc 冷却期），UI 据此提示重试 */
  lockDenied: boolean;
  /** 玩家位姿；非 Playing 态为 null */
  player: PlayerReadout | null;
  /**
   * 当前环境的显示名（如「黄昏 · 暴雨」）。
   *
   * 由合成层拼好 —— UI 不需要知道"此刻是哪个时间配哪个天气"。
   */
  weatherLabel: string;
  /** 距下一档天气还有多少秒 */
  weatherRemaining: number;
  /** 自动天气轮换是否开启 */
  weatherAuto: boolean;
  /**
   * 当前时间的显示名（如「黄昏」）。
   *
   * 与 weatherLabel 分开：时间与天气是两个独立维度，
   * HUD 要能分别展示（也便于验收脚本分别断言）。
   */
  timeLabel: string;
  /** 距下一档时间还有多少秒 */
  timeRemaining: number;
  /** 自动时间轮换是否开启（太阳是否在移动） */
  timeAuto: boolean;
  /**
   * 椅子交互提示：'sit' = 可坐下（E），'stand' = 已坐下可起身（E）。
   * null = 不在椅子旁、也未坐着。
   */
  chairPrompt: 'sit' | 'stand' | null;
  /** 照相模式是否开启（HUD 隐藏，只留退出提示） */
  photoMode: boolean;
  /** 靠近时空门时的提示文案（如「时空门 · 通往海边黄昏」）；不在门边为 null */
  portalPrompt: string | null;
  /** 当前是否在第二场景「海边黄昏小径」 */
  inSeaside: boolean;
}

/** 游戏发布的事件（架构规范 §14：事件表达"已经发生的事实"）。 */
export type GameEventName =
  | 'state:changed'
  | 'session:error';

export interface StateChangedPayload {
  from: GameState;
  to: GameState;
}
