/**
 * InputManager（基础设施 · 输入集中管理，架构规范 §6）。
 *
 * - 全项目唯一绑定键盘/鼠标/Pointer Lock 事件的模块；
 *   PlayerController 只读取这里的动作状态，不得各自绑事件。
 * - 键位集中配置于 bindings，不散落键码。
 * - 失焦 / 暂停 / 指针锁退出时清空持续按键，防止角色漂移（规范 §6 处理要点）。
 */

export type ActionName = 'forward' | 'back' | 'left' | 'right' | 'jump' | 'sprint' | 'use' | 'view' | 'crouch' | 'relax' | 'photo';

/** 集中键位表（后续接入可配置键位时替换此表即可）。 */
const BINDINGS: Record<ActionName, string[]> = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  /// 交互键：开门 / 坐下·起身 / 抓梯（用户要求攀爬必须绑定动作，不做区域磁吸）
  use: ['KeyE'],
  /// 视角切换键（第一 / 第三人称）
  view: ['KeyV'],
  /**
   * 蹲下（按住）。剪辑名 "Crouch"。
   *
   * 用户："同时按C是蹲下" —— C 是蹲下的主键；Ctrl / Z 保留为
   * 备选（浏览器里部分 Ctrl 组合会被系统截走，纯字母键保证可达）。
   * 坐下不再是切换键：坐在椅子上用 E 交互（见 StreetChairField）。
   */
  crouch: ['KeyC', 'ControlLeft', 'ControlRight', 'KeyZ'],
  /// 躺地放松（切换，对应剪辑 "Relax on the ground"）
  relax: ['KeyG'],
  /// 照相模式（切换：冻结人物、隐藏 HUD、滚轮变焦）
  photo: ['KeyP'],
};

export class InputManager {
  private pressed = new Set<string>();
  /** 本帧累积的鼠标增量（消费后清零） */
  lookDeltaX = 0;
  lookDeltaY = 0;
  /**
   * E 键的一次性边沿事件（按下瞬间为 true，consumeUse 消费后清零）。
   * 不能复用 isDown 的持续状态做"抓梯"判定：长按 E 会反复触发
   * 上梯/松梯切换，一帧内来回翻转。
   */
  private usePending = false;
  /** V 键的边沿事件（切换第一/第三人称，见 consumeViewEdge） */
  private viewPending = false;
  /** G 键的边沿事件（躺下 / 起身） */
  private relaxPending = false;
  /** P 键的边沿事件（照相模式开关） */
  private photoPending = false;
  /** 滚轮累计（照相模式变焦用，消费后清零） */
  private wheelAccum = 0;
  /**
   * 空格（jump）的一次性边沿事件。
   *
   * 跳跃本身用的是**持续态** `jumpPressed()`（按住空格起跳后仍算"想跳"，
   * 由电机自己判断能不能跳）；但梯子的"吸附 / 取消吸附"是**点一下**的
   * 动作 —— 用持续态会让按住空格的玩家在梯上每帧被解绑一次再抓回来。
   * 两个语义必须分开，所以这里单独存一份边沿。
   */
  private jumpPending = false;

  private pointerLocked = false;
  private canvas: HTMLCanvasElement | null = null;

  /** 指针锁定请求是否被浏览器拒绝（用户刚按过 Esc 时会有 ~1s 冷却） */
  pointerLockDenied = false;
  onPointerLockChange: ((locked: boolean) => void) | null = null;

  private keyDownHandler = (e: KeyboardEvent) => {
    if (e.code === 'Space' && this.pointerLocked) e.preventDefault(); // 防滚动页面
    /// e.repeat：按住不放会以 ~30Hz 重发 keydown，边沿事件必须过滤
    if (!e.repeat && BINDINGS.use.includes(e.code)) this.usePending = true;
    if (!e.repeat && BINDINGS.jump.includes(e.code)) this.jumpPending = true;
    if (!e.repeat && BINDINGS.view.includes(e.code)) this.viewPending = true;
    if (!e.repeat && BINDINGS.relax.includes(e.code)) this.relaxPending = true;
    if (!e.repeat && BINDINGS.photo.includes(e.code)) this.photoPending = true;
    this.pressed.add(e.code);
  };
  private keyUpHandler = (e: KeyboardEvent) => this.pressed.delete(e.code);
  private mouseMoveHandler = (e: MouseEvent) => {
    if (!this.pointerLocked) return;
    this.lookDeltaX += e.movementX;
    this.lookDeltaY += e.movementY;
  };
  private contextMenuHandler = (e: Event) => {
    if (this.pointerLocked) e.preventDefault();
  };
  private blurHandler = () => this.clearHeld();
  private lockChangeHandler = () => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
    if (!this.pointerLocked) this.clearHeld();
    this.onPointerLockChange?.(this.pointerLocked);
  };
  /**
   * 滚轮：照相模式变焦。只累计、不在这里做任何判断 ——
   * 是否消费由 Game 决定（非照相模式下滚轮不该改变 FOV）。
   */
  private wheelHandler = (e: WheelEvent) => {
    this.wheelAccum += e.deltaY;
  };

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    window.addEventListener('keydown', this.keyDownHandler);
    window.addEventListener('keyup', this.keyUpHandler);
    window.addEventListener('mousemove', this.mouseMoveHandler);
    window.addEventListener('blur', this.blurHandler);
    window.addEventListener('wheel', this.wheelHandler, { passive: true });
    document.addEventListener('pointerlockchange', this.lockChangeHandler);
    document.addEventListener('contextmenu', this.contextMenuHandler);
  }

  detach(): void {
    window.removeEventListener('keydown', this.keyDownHandler);
    window.removeEventListener('keyup', this.keyUpHandler);
    window.removeEventListener('mousemove', this.mouseMoveHandler);
    window.removeEventListener('blur', this.blurHandler);
    window.removeEventListener('wheel', this.wheelHandler);
    document.removeEventListener('pointerlockchange', this.lockChangeHandler);
    document.removeEventListener('contextmenu', this.contextMenuHandler);
    this.canvas = null;
    this.clearHeld();
    this.pointerLocked = false;
  }

  isDown(action: ActionName): boolean {
    for (const code of BINDINGS[action]) if (this.pressed.has(code)) return true;
    return false;
  }

  /**
   * 一次性消费鼠标增量（每帧 update 后调用）。
   *
   * 返回复用对象而非新建：本方法在 160Hz 下每秒调用 160 次，
   * 逐帧 `return { x, y }` 会产生大量短命对象喂给 GC。
   * 调用方必须**立即消费**返回值（如 `const l = input.consumeLookDelta()` 后直接取 l.x/l.y），
   * 不得跨帧持有。
   */
  private readonly lookDeltaOut = { x: 0, y: 0 };
  consumeLookDelta(): { x: number; y: number } {
    const out = this.lookDeltaOut;
    out.x = this.lookDeltaX;
    out.y = this.lookDeltaY;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    return out;
  }

  /**
   * 移动轴：[-1,1]，经过按键组合归一化由消费者处理。z：前=-1（相机 -Z 为前），后=+1。
   * 同样返回复用对象，调用方须立即消费、不得持有。
   */
  private readonly moveAxesOut = { x: 0, z: 0 };
  moveAxes(): { x: number; z: number } {
    const out = this.moveAxesOut;
    out.x = (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0);
    out.z = (this.isDown('back') ? 1 : 0) - (this.isDown('forward') ? 1 : 0);
    return out;
  }

  jumpPressed(): boolean {
    return this.isDown('jump');
  }

  /** 消费一次"本帧按过 E"事件（每渲染帧恰好调用一次）。 */
  consumeRelaxEdge(): boolean {
    const v = this.relaxPending;
    this.relaxPending = false;
    return v;
  }

  /** 消费一次"本帧按过 P"事件（照相模式开关）。 */
  consumePhotoEdge(): boolean {
    const v = this.photoPending;
    this.photoPending = false;
    return v;
  }

  /** 消费累计滚轮量（照相模式变焦；每渲染帧调用一次）。 */
  consumeWheel(): number {
    const v = this.wheelAccum;
    this.wheelAccum = 0;
    return v;
  }

  consumeViewEdge(): boolean {
    const v = this.viewPending;
    this.viewPending = false;
    return v;
  }

  consumeUse(): boolean {
    const v = this.usePending;
    this.usePending = false;
    return v;
  }

  /**
   * 消费一次"本帧按过空格"事件（每渲染帧恰好调用一次）。
   * 只给梯子的吸附/取消吸附用；起跳仍走 `jumpPressed()` 的持续态。
   */
  consumeJumpEdge(): boolean {
    const v = this.jumpPending;
    this.jumpPending = false;
    return v;
  }

  sprintHeld(): boolean {
    return this.isDown('sprint');
  }

  get locked(): boolean {
    return this.pointerLocked;
  }

  /** 必须在用户手势（点击/按键）调用栈内请求锁定。 */
  async requestPointerLock(): Promise<boolean> {
    if (!this.canvas || this.pointerLocked) return this.pointerLocked;
    try {
      await this.canvas.requestPointerLock();
      this.pointerLockDenied = false;
      return true;
    } catch {
      this.pointerLockDenied = true;
      return false;
    }
  }

  releasePointerLock(): void {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  private clearHeld(): void {
    this.pressed.clear();
    /**
     * 边沿事件也必须清：失焦/暂停前按下的 E 若留在 usePending 里，
     * 恢复游戏的**第一帧**就会被消费掉 —— 玩家会看到"什么都没按，
     * 人却被梯子吸住"。这是"接触磁吸"观感的其中一个来源。
     */
    this.usePending = false;
    this.jumpPending = false;
    this.photoPending = false;
    this.wheelAccum = 0;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
  }
}
