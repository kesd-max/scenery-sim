import * as THREE from 'three';
import { createPortalGate, ORIGIN_PORTAL_PALETTE, type PortalGate } from './portalGate';
import { seasideGatePosition } from './seasideScene';

/**
 * 场景传送门系统（「时空门」）。
 *
 * 管两件事：
 * 1. 把原场景里的那扇门放进 THREE.Scene，并让两扇门持续播放漩涡/呼吸动画；
 * 2. 状态机：走近门 → 淡出黑屏 → 切场景（回调 Game 做实际的相机/渲染切换）→ 淡入。
 *
 * 为什么用"走近自动触发"而不是按 E：
 * 时空门的感觉是"跨过去就过去了"。而且原场景的 E 键已经给了开门/椅子，
 * 再抢一个交互键只会让 HUD 提示打架。
 *
 * 防止在门前反复横跳：切换后 `armed=false`，必须离开触发半径 + 2.2m 才会重新武装。
 */

export type SceneId = 'origin' | 'seaside';

const TRIGGER_RADIUS = 2.4;
const REARM_DISTANCE = 4.8;
/** 距离门多远开始显示提示（HUD） */
const PROMPT_DISTANCE = 7.5;

export class PortalSystem {
  activeScene: SceneId = 'origin';
  /** 0 = 全亮，1 = 全黑（由 Game 每帧写进 DOM 覆盖层） */
  fade = 0;
  /** 靠近门时的 HUD 提示文案；不在附近为 null */
  prompt: string | null = null;

  private readonly originGate: PortalGate;
  private readonly originPos: { x: number; y: number; z: number };
  private readonly seasidePos: { x: number; y: number; z: number };
  private readonly overlay: HTMLDivElement;
  private readonly prevContainerPosition: string;

  /** 时空门总开关（设置界面可关）。关闭时门体隐藏、不触发、不提示。 */
  enabled = true;

  private phase: 'idle' | 'out' | 'in' = 'idle';
  private pending: SceneId | null = null;
  private armed = false;

  constructor(
    private readonly container: HTMLElement,
    originScene: THREE.Scene,
    originGatePos: { x: number; y: number; z: number },
    private readonly onSwitch: (to: SceneId) => void,
  ) {
    this.originPos = originGatePos;
    this.seasidePos = seasideGatePosition();

    // 原场景的门
    this.originGate = createPortalGate(ORIGIN_PORTAL_PALETTE, { baseY: originGatePos.y, radius: 1.7 });
    this.originGate.group.position.x = originGatePos.x;
    this.originGate.group.position.z = originGatePos.z;
    originScene.add(this.originGate.group);

    // 黑屏过渡层（游戏容器内绝对定位；容器若为 static 就临时补一个 relative）
    const computed = window.getComputedStyle(container);
    this.prevContainerPosition = container.style.position;
    if (computed.position === 'static') container.style.position = 'relative';
    const overlay = document.createElement('div');
    overlay.setAttribute('data-portal-overlay', '');
    Object.assign(overlay.style, {
      position: 'absolute',
      inset: '0',
      background: '#05070d',
      opacity: '0',
      pointerEvents: 'none',
      transition: 'none',
      zIndex: '30',
    } satisfies Partial<CSSStyleDeclaration>);
    container.appendChild(overlay);
    this.overlay = overlay;

    // 刚进游戏时玩家不在门边，直接武装即可
    this.armed = true;
  }

  /**
   * 每帧推进：动画、触发检测、淡入淡出。
   * @param currentPos 当前场景里"眼睛"的位置
   * @param elapsedSeconds 全局视觉时间（动画用）
   */
  update(dt: number, elapsedSeconds: number, currentPos: { x: number; y: number; z: number }): void {
    if (!this.enabled) {
      // 关掉之后门体不可见、不提示、不触发；正在进行的过渡直接收尾回原场景
      if (this.phase !== 'idle') this.forceCancel();
      if (this.overlay.style.opacity !== '0') this.overlay.style.opacity = '0';
      this.prompt = null;
      return;
    }
    this.originGate.update(elapsedSeconds);

    const step = Math.min(Math.max(dt, 0), 0.05);
    const target = this.activeScene === 'origin' ? this.originPos : this.seasidePos;
    const dist = Math.hypot(currentPos.x - target.x, currentPos.z - target.z);

    if (this.phase === 'idle') {
      this.prompt = dist < PROMPT_DISTANCE ? (this.activeScene === 'origin' ? '时空门 · 通往海边黄昏' : '时空门 · 返回村庄') : null;
      if (!this.armed) {
        if (dist > REARM_DISTANCE) this.armed = true;
      } else if (dist < TRIGGER_RADIUS) {
        this.phase = 'out';
        this.pending = this.activeScene === 'origin' ? 'seaside' : 'origin';
        this.prompt = null;
      }
    } else if (this.phase === 'out') {
      this.fade = Math.min(1, this.fade + step * 2.4);
      if (this.fade >= 1) {
        const to = this.pending ?? 'origin';
        this.pending = null;
        this.activeScene = to;
        this.armed = false;
        this.phase = 'in';
        this.onSwitch(to);
      }
    } else {
      this.fade = Math.max(0, this.fade - step * 1.6);
      if (this.fade <= 0) this.phase = 'idle';
    }

    this.overlay.style.opacity = this.fade.toFixed(3);
  }

  /**
   * 设置界面的「时空门」开关。
   *
   * - 关：隐藏原场景的门体，取消进行中的过渡；若人已在海边，立刻切回原场景
   *   （Game.onPortalSwitch 负责恢复相机与渲染参数）。重新武装留到再次打开时。
   * - 开：门体恢复可见；armed 置 false，等玩家离开门口 REARM 距离后才会再触发。
   */
  setEnabled(on: boolean): void {
    if (this.enabled === on) return;
    this.enabled = on;
    this.originGate.group.visible = on;
    this.forceCancel();
    this.armed = false;
    if (!on && this.activeScene !== 'origin') {
      this.activeScene = 'origin';
      this.onSwitch('origin');
    }
  }

  /** 调试/验收用：不走淡入淡出，直接切场景并重新武装（离开后才会再触发）。 */
  forceScene(scene: SceneId): void {
    this.forceCancel();
    this.activeScene = scene;
    this.onSwitch(scene);
  }

  /** 取消进行中的过渡（回主菜单/重开时用）。 */
  reset(scene: SceneId = 'origin', notify = true): void {
    this.forceCancel();
    if (this.activeScene !== scene) {
      this.activeScene = scene;
      if (notify) this.onSwitch(scene);
    }
    this.armed = false;
  }

  private forceCancel(): void {
    this.phase = 'idle';
    this.pending = null;
    this.fade = 0;
    this.prompt = null;
    this.overlay.style.opacity = '0';
  }

  dispose(): void {
    this.originGate.group.removeFromParent();
    this.originGate.dispose();
    this.overlay.remove();
    this.container.style.position = this.prevContainerPosition;
  }
}