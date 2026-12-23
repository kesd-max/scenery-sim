import { GameConfig } from '../../config/GameConfig';
import type { InputManager } from '../../runtime/InputManager';
import type { CameraController } from '../../runtime/CameraController';
import type { AudioManager } from '../../infrastructure/audio/AudioManager';
import type { MoveIntent, PlayerMotor, PlayerPose } from './PlayerMotor';

/**
 * PlayerController（架构规范 §7）：协调输入 → 视角 → 移动意图。
 *
 * 移动积分方案（阶段 2 最终版）：
 * 把每帧 delta 切成不超过 1/120s 的连续小区间逐步积分，而不是"累加器 + 固定步 + 两帧间插值"。
 * 原因：累加器方案在物理步回落时 alpha 会降到 ~0，相机被渲染回上一个物理位置，
 * 与前一帧位置重复 → 画面上就是"突然停一帧"。无论帧率怎么配比都会周期性重现。
 * 连续小区间积分保证**每个渲染帧相机都严格前进 v*dt**，不存在重复帧，
 * 同时物理步长仍被限制在 1/120s 以内，避免大 delta 下的穿透与抖动放大。
 */
const MAX_STEP = GameConfig.sim.fixedDt; // 单个物理子步上限
const MAX_SUBSTEPS = GameConfig.sim.maxSubsteps;

export class PlayerController {
  pose: PlayerPose | null = null;
  /** 平滑后的眼睛高度（吸收贴地吸附/上台阶引起的高度突变） */
  private smoothEyeY: number | null = null;
  /**
   * 坐下锚点（null = 未坐下）。由街边椅子系统写入。
   *
   * 坐下时**不移动、不跳跃**，只保留鼠标视角；相机钉在椅面高度上。
   * 物理胶囊仍留在起身点（不做瞬移），所以站起后不会从椅子中间
   * 弹出来 —— 椅子本身有碰撞体，弹出会穿模。
   */
  private seatAnchor: { x: number; y: number; z: number } | null = null;
  /** 蹲下时眼睛下沉量（米）。按住 C 生效，松开平滑恢复。 */
  private static readonly CROUCH_EYE_DROP = 0.55;
  /**
   * 照相模式：冻结移动/跳跃，只保留视角。
   * 与"坐姿"不同 —— 相机仍站在原位，不吸附到椅子锚点。
   */
  private frozen = false;
  /** 复用的意图对象，避免逐帧分配 */
  private readonly intent: MoveIntent = { dirX: 0, dirZ: 0, wantJump: false, sprint: false };
  /** 诊断：最近 1 秒内单帧最小位移（米）；0 表示出现冻结帧 */
  minFrameMove = Infinity;
  private diagWindowStart = 0;
  /**
   * E 键的动作仲裁点（由 Game 注入 DoorSystem.tryToggle）。
   *
   * 返回 true 表示"这一下 E 已经用来开门/关门了"，梯子不再响应；
   * false 则回退成原来的"E = 攀爬备用键"。
   * 仲裁顺序固定为**门优先**：玩家站在门口时，开门永远是他想要的；
   * 而梯子附近通常没有门（LADDER_ZONES 都在楼内侧/钟楼），冲突极少。
   */
  onUseAction: (() => boolean) | null = null;

  constructor(
    private readonly input: InputManager,
    private readonly camera: CameraController,
    private readonly motor: PlayerMotor,
    private readonly audio?: AudioManager,
  ) {}

  update(delta: number, nowMs: number): void {
    // 1. 视角：每渲染帧消费鼠标增量
    const look = this.input.consumeLookDelta();
    if (look.x !== 0 || look.y !== 0) {
      this.camera.applyLook(look.x, look.y);
    }
    // delta=0：这里只把本帧鼠标增量落到相机旋转上
    this.camera.update(0);

    /**
     * 坐下：冻结移动/跳跃，只推进一帧零意图的物理（保持落地姿态），
     * 相机钉在椅子给出的眼睛位置。视角仍可自由转动。
     */
    if (this.seatAnchor) {
      /**
       * 坐姿下 E 仍然要能"起身"：正常路径的 E 仲裁在移动之后，
       * 而这里已经提前返回了，所以必须单独消费一次。
       * 照相模式下 E 一律吞掉（不希望拍照时被椅子交互打断）。
       */
      const use = this.input.consumeUse();
      if (use && !this.frozen) this.onUseAction?.();
      if (!this.seatAnchor) return;

      this.intent.dirX = 0;
      this.intent.dirZ = 0;
      this.intent.wantJump = false;
      this.intent.sprint = false;
      this.intent.climbY = 0;
      this.motor.setIntent(this.intent);
      const step = Math.min(Math.max(delta, 0), MAX_STEP);
      if (step > 1e-6) this.pose = this.motor.update(step, this.intent);
      this.camera.setPosition(this.seatAnchor.x, this.seatAnchor.y, this.seatAnchor.z);
      return;
    }

    /**
     * 照相模式：人物定住（零意图），相机保持站立眼位、视角可转。
     * 物理仍在推进一帧，保证 pose 有效（影子里的人物不会僵在半空）。
     */
    if (this.frozen) {
      this.input.consumeUse();
      this.intent.dirX = 0;
      this.intent.dirZ = 0;
      this.intent.wantJump = false;
      this.intent.sprint = false;
      this.intent.climbY = 0;
      this.motor.setIntent(this.intent);
      const step = Math.min(Math.max(delta, 0), MAX_STEP);
      if (step > 1e-6) this.pose = this.motor.update(step, this.intent);
      if (this.pose) this.camera.setPosition(this.pose.eyeX, this.pose.eyeY, this.pose.eyeZ);
      return;
    }

    // 2. 移动意图：按键轴 → 基于 yaw 的世界方向（垂直视角不影响移动）
    const axes = this.input.moveAxes();
    let dirX = 0;
    let dirZ = 0;
    if (axes.x !== 0 || axes.z !== 0) {
      const fwd = this.camera.forward;
      const rightX = -fwd.z;
      const rightZ = fwd.x;
      dirX = fwd.x * -axes.z + rightX * axes.x;
      dirZ = fwd.z * -axes.z + rightZ * axes.x;
      const len = Math.hypot(dirX, dirZ);
      if (len > 1) {
        dirX /= len;
        dirZ /= len;
      }
    }
    this.intent.dirX = dirX;
    this.intent.dirZ = dirZ;
    this.intent.sprint = this.input.sprintHeld();
    /**
     * 攀爬轴：W(+1 上) / S(−1 下)。
     * `moveAxes().z` 是"前=−1"，取反得到"W=+1"。
     */
    this.intent.climbY = -axes.z;

    /**
     * 梯子 = **空格点按**（用户最新规则："在梯子附近点击 jump 吸附，
     * W 是上、S 是下，到目标层就是点击 jump，取消吸附"）。
     *
     * 必须用**边沿事件**（`consumeJumpEdge`）而不是 `jumpPressed()`：
     * 后者按住空格期间恒为 true，挂在梯上会被每帧解绑/重绑。
     * E 现在是**门交互主键**（用户："门可按 E 交互"），
     * 只有在附近没有门时才回退为攀爬的备用键。
     *
     * 一帧只消费一次、且只在渲染帧消费（子步循环一帧跑 2~4 步，
     * 在循环里消费会让同一次按键先吸附再解绑，人一按就抽一下）。
     */
    const jumpEdge = this.input.consumeJumpEdge();
    const useEdge = this.input.consumeUse();
    /// 门优先：门口按 E 是开门；不在门口（或已挂在梯上）才轮到梯子
    const usedByDoor = useEdge && !this.motor.isClimbing
      ? (this.onUseAction?.() ?? false)
      : false;
    let ladderAction = false;
    if (jumpEdge || (useEdge && !usedByDoor)) {
      ladderAction = this.motor.isClimbing
        ? this.motor.releaseClimb()
        : this.motor.requestClimb();
    }
    /**
     * 吸附/取消吸附那一帧**不能同时起跳**：否则抓梯的瞬间人被弹起来，
     * 就是我们一直在拆的"磁吸一下"。
     */
    this.intent.wantJump = this.input.jumpPressed() && !ladderAction;
    /// 攀爬分支需要原始意图判断升/降（电机在梯子上不用 movePlayer）
    this.motor.setIntent(this.intent);

    // 3. 连续小区间积分：每帧都推进，绝不留下不前进的帧
    const prevX = this.camera.camera.position.x;
    const prevZ = this.camera.camera.position.z;

    let remaining = Math.max(delta, 0);
    let guard = 0;
    do {
      const step = Math.min(remaining, MAX_STEP);
      this.pose = this.motor.update(step, this.intent);
      remaining -= step;
      guard++;
    } while (remaining > 1e-6 && guard < MAX_SUBSTEPS);
    // 极端积压（长时间掉帧）直接丢弃，不追帧
    if (guard >= MAX_SUBSTEPS) remaining = 0;

    // 4. 相机位置 = 物理位置；Y 做指数平滑吸收 snap-to-ground 顿挫，XZ 不平滑保手感
    if (this.pose) {
      /**
       * 蹲下时眼睛下沉 0.55m（按住 C）。
       *
       * 下沉量加在**目标眼高**上而不是直接改相机 Y，这样松开 C
       * 会和落地顿挫走同一条平滑曲线，不会"站起来时镜头一跳"。
       * 碰撞胶囊不变（本工程的蹲下只影响观感，不做低矮通道）。
       */
      const crouchDrop = this.input.isDown('crouch') ? PlayerController.CROUCH_EYE_DROP : 0;
      const iy = this.pose.eyeY - crouchDrop;
      if (this.smoothEyeY === null || delta <= 0) {
        this.smoothEyeY = iy;
      } else {
        const k = 1 - Math.exp(-18 * delta);
        this.smoothEyeY += (iy - this.smoothEyeY) * k;
      }
      this.camera.setPosition(this.pose.eyeX, this.smoothEyeY, this.pose.eyeZ);

      // 诊断：统计单帧水平位移最小值，用于确认是否出现"冻结帧"。
      // 只在有移动输入时统计——站立不动时位移本来就是 0，
      // 若一并计入，HUD 会一直显示 MINMOVE 0.0000，看起来像还在卡。
      const movedX = this.camera.camera.position.x - prevX;
      const movedZ = this.camera.camera.position.z - prevZ;
      const moved = Math.hypot(movedX, movedZ);
      const hasMoveInput = dirX !== 0 || dirZ !== 0;
      if (hasMoveInput) {
        if (nowMs - this.diagWindowStart > 1000) {
          this.diagWindowStart = nowMs;
          this.minFrameMove = moved;
        } else if (moved < this.minFrameMove) {
          this.minFrameMove = moved;
        }
      }

      // 脚步：用**实际位移与实际速度**驱动。
      // 撞墙/贴墙/被挡时位移小，脚步自然变稀；走跑由真实速度判定，
      // 不会出现"按着 Shift 但还在慢走就放跑步音"。
      this.audio?.updateFootsteps(
        movedX,
        movedZ,
        delta > 1e-6 ? moved / delta : 0,
        this.pose.grounded,
      );
    }
  }

  /** 坐下 / 起身（椅子系统调用）。anchor 为眼睛位置 + 面朝方向的相机 yaw。 */
  setSeated(anchor: { x: number; y: number; z: number; yaw: number } | null): void {
    if (anchor) {
      this.seatAnchor = { x: anchor.x, y: anchor.y, z: anchor.z };
      this.camera.yaw = anchor.yaw;
      this.camera.pitch = -0.05;
    } else {
      this.seatAnchor = null;
    }
    /// 无论起坐都重锚眼高，避免从坐姿高度平滑"滑"回站姿
    this.smoothEyeY = null;
  }

  get seated(): boolean {
    return this.seatAnchor !== null;
  }

  /** 照相模式冻结（Game.photoMode 驱动）。 */
  setFrozen(on: boolean): void {
    this.frozen = on;
    if (!on) this.smoothEyeY = null;
  }

  get isFrozen(): boolean {
    return this.frozen;
  }

  reset(): void {
    this.seatAnchor = null;
    this.motor.reset();
    this.smoothEyeY = null;
    this.minFrameMove = Infinity;
    this.audio?.resetTravel();
  }

  /** 站在梯子旁可按空格吸附（HUD 交互提示，4Hz 快照读取）。 */
  get nearLadder(): boolean {
    return this.motor.nearLadder;
  }
}