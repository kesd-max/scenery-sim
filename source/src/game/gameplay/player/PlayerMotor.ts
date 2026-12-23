import type { PhysicsWorld } from '../../infrastructure/physics/PhysicsWorld';
import { PLAYER_EYE_OFFSET, PLAYER_HALF_HEIGHT, PLAYER_RADIUS } from '../../infrastructure/physics/PhysicsWorld';
import { LADDERS, type LadderZone } from '../../infrastructure/data/levelLayout';

/**
 * PlayerMotor（架构规范 §7）：速度、重力、跳跃、地面检测、**攀爬**。
 * 不处理 UI / 弹药 / 视角旋转；碰撞求解全部委托 PhysicsWorld（角色控制器）。
 *
 * 所有数值基于 deltaTime（规范 §5）：速度 m/s，重力 m/s²。
 */

export interface MoveIntent {
  /** 世界系水平移动方向，已归一化，长度 0~1 */
  dirX: number;
  dirZ: number;
  wantJump: boolean;
  sprint: boolean;
  /**
   * 攀爬轴（只给梯上用）：W = +1（上），S = −1（下），0 = 挂住不动。
   *
   * 为什么不用 dirX/dirZ 投影：CS2 里梯子上的 W/S 是**按键语义**
   * 而不是"朝哪看"。玩家背对梯子、侧身贴梯时，把移动方向投到梯道轴上
   * 会得到"按 W 反而往下"的反直觉结果。直接读键轴就没有这个问题。
   */
  climbY?: number;
}

export interface PlayerPose {
  x: number;
  y: number; // 脚底高度
  z: number;
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  grounded: boolean;
  /** 正在攀爬（HUD/音频可用来切状态） */
  climbing: boolean;
}

const GRAVITY = 19.6;
const JUMP_SPEED = 6.4; // 约 1.05m 跳跃高度
const WALK_SPEED = 4.4;
const SPRINT_SPEED = 7.0;
const GROUND_ACCEL = 42; // m/s²，快速响应
const AIR_ACCEL = 10; // 空中操控弱化
const STOP_SPEED = 10; // 无输入时减速

/** 攀爬速度（CS2 默认 ladder speed ≈ 100 units/s ≈ 2.5 m/s 观感） */
const CLIMB_SPEED = 2.6;
/** 到顶自动"滑上平台"的滑出速度（米/秒），比爬速略快显得干脆 */
const MOUNT_SPEED = 3.2;

export class PlayerMotor {
  private vy = 0;
  /** 水平速度（世界系） */
  private vx = 0;
  private vz = 0;
  private wasGrounded = true;
  /** 离地后仍允许起跳的时间窗（秒） */
  private coyoteTimer = 0;

  /**
   * 攀爬状态机（CS2 式梯子，用户定稿："在梯子附近点击 jump 吸附，
   * W 是上、S 是下，到目标层就是点击 jump，取消吸附"）。
   *
   * 演进（每一步都是用户退回来的原因，别改回去）：
   * 1. 盒拼楼梯：踏步立面挡人，"必须跳才能上" → 梯子无碰撞化
   *    （BoxDef.climb → PhysicsWorld 跳过，攀爬直接改坐标）；
   * 2. 区域磁吸（靠近洞口自动挂梯）：在二楼房间路过洞口被吸住、
   *    松方向键被甩下去 → 用户明确否决："不能用磁吸"；
   * 3. E 键绑定：能用，但**键盘上 E 离 W/S 太远**，一只手要离开
   *    移动键去够，CS2 玩惯了的人第一反应是按空格；
   * 4. 现在（用户最新的原话）：**空格吸附 / 空格取消吸附**，
   *    W 上、S 下。空格是边沿事件（点一下），不是持续态。
   *
   * 关键约束：
   * - 吸附**不搬人**：水平零位移，脚高也原样保留。按空格的瞬间画面
   *   完全不动，只是"挂上去"——这是"不磁吸"的唯一可验证定义；
   * - 爬到本段 topY/bottomY **停住等待**，不再自动滑上板（自动滑出
   *   会让"到目标层点 jump"无从发生）；玩家点空格才滑出到实地板；
   * - 半梯点空格 = 就近站上某层板（沿出梯方向放到实地板，不会丢在
   *   洞口正上方掉下去）。
   */
  private ladder: LadderZone | null = null;
  private mounting = false;

  constructor(private readonly physics: PhysicsWorld) {}

  /** 脚底世界高度（胶囊中心 − 半高 − 半径）。 */
  private feetY(): number {
    return this.physics.playerPosition().y - PLAYER_HALF_HEIGHT - PLAYER_RADIUS;
  }

  /**
   * 够得着的梯子（空格吸附的候选）：水平在洞口气区内、脚高落在
   * [bottomY−0.5, topY+0.5]。多层楼洞口垂直贯通时取
   * |feet − bottomY| 最小的一段 —— 站在二楼板按空格是抓去三楼的梯，
   * 不会挂上从头顶贯穿下来的那截。
   */
  private nearestLadder(): LadderZone | null {
    const p = this.physics.playerPosition();
    const fy = this.feetY();
    let best: LadderZone | null = null;
    let bestErr = Infinity;
    for (const L of LADDERS) {
      if (Math.abs(p.x - L.x) > L.hx) continue;
      if (Math.abs(p.z - L.z) > L.hz) continue;
      if (fy < L.bottomY - 0.5 || fy > L.topY + 0.5) continue;
      const err = Math.abs(fy - L.bottomY);
      if (err < bestErr) { bestErr = err; best = L; }
    }
    return best;
  }

  /** 是否处于攀爬（HUD 提示用）。 */
  get isClimbing(): boolean {
    return this.ladder !== null;
  }

  /** 能否按空格吸附（HUD"按空格上梯"提示用；攀爬中此值为 false）。 */
  get nearLadder(): boolean {
    return this.ladder === null && this.nearestLadder() !== null;
  }

  /**
   * 吸附（空格边沿事件 → PlayerController 每渲染帧调用一次）。
   *
   * 只在"够得着且当前不在梯上"时返回 true；已挂梯时返回 false
   * （取消吸附走 `releaseClimb`，两者语义分开，避免一次按键先上后下）。
   *
   * 吸附**零位移**：过去把脚高钳到 bottomY/topY，跳着够梯子会看到
   * 一次瞬移 —— 那就是"磁吸"体感。现在人原地挂上，之后 W/S 才移动。
   */
  requestClimb(): boolean {
    if (this.mounting) return false; // 滑出过程中不响应（防止中途翻转）
    if (this.ladder) return false; // 已在梯上：上/下梯是 releaseClimb
    const L = this.nearestLadder();
    if (!L) return false;
    this.ladder = L;
    this.mounting = false;
    this.vx = this.vy = this.vz = 0;
    return true;
  }

  /**
   * 取消吸附（空格边沿事件 / 到目标层后点空格）。
   *
   * 不是"松手掉下去"—— 而是选离脚最近的板层作终点，沿出梯方向
   * 滑到洞口的实地板上（mount 滑出：水平缓移 + 高度缓动），
   * 所以人在洞口点空格会**站上板**，不会直坠回梯道。
   */
  releaseClimb(): boolean {
    const L = this.ladder;
    if (!L || this.mounting) return false;
    const fy = this.feetY();
    const toTop = Math.abs(fy - L.topY) <= Math.abs(fy - L.bottomY);
    this.mountX = L.exitX;
    this.mountZ = L.exitZ;
    this.mountY = toTop ? L.topY : L.bottomY;
    this.mounting = true;
    return true;
  }

  update(delta: number, intent: MoveIntent): PlayerPose {
    if (delta <= 0) return this.pose();

    // ---------------- 攀爬分支（仅由空格 requestClimb 进入） ----------------
    /**
     * 没有"靠近洞口自动挂梯"的回检 —— 磁吸是用户明确否决的行为。
     * 玩家在梯上时 movePlayer 完全不参与（梯子无碰撞，走位即改坐标）；
     * 取消吸附只走 `releaseClimb`（空格边沿事件，由 PlayerController
     * 保证一帧只消费一次）。这里**不看 wantJump**：跳跃是持续态，
     * 按住空格的人会被每帧解绑一次，观感是"手一松就掉"。
     */
    if (this.ladder) {
      this.climbStep(delta);
      return this.pose();
    }

    // 地面判定使用上一帧结果（本帧尚未求解碰撞）
    const grounded = this.wasGrounded;
    this.coyoteTimer = grounded ? 0.12 : Math.max(0, this.coyoteTimer - delta);

    // 水平：朝目标速度加速（带惯性，手感比瞬时赋值好，且全部基于 dt）
    const targetSpeed = (intent.sprint ? SPRINT_SPEED : WALK_SPEED) *
      Math.min(1, Math.hypot(intent.dirX, intent.dirZ));
    const len = Math.hypot(intent.dirX, intent.dirZ);
    const tvx = len > 0.001 ? (intent.dirX / Math.max(len, 1)) * targetSpeed : 0;
    const tvz = len > 0.001 ? (intent.dirZ / Math.max(len, 1)) * targetSpeed : 0;

    const accel = grounded ? GROUND_ACCEL : AIR_ACCEL;
    if (len > 0.001) {
      this.vx = approach(this.vx, tvx, accel * delta);
      this.vz = approach(this.vz, tvz, accel * delta);
    } else {
      const decel = (grounded ? STOP_SPEED : AIR_ACCEL) * delta;
      this.vx = approach(this.vx, 0, decel);
      this.vz = approach(this.vz, 0, decel);
    }

    // 垂直：跳跃或重力
    if (intent.wantJump && (grounded || this.coyoteTimer > 0)) {
      this.vy = JUMP_SPEED;
      this.coyoteTimer = 0;
    } else if (grounded && this.vy <= 0) {
      // 贴地且没有上升速度：垂直位移直接给 0。
      //
      // 这是卡顿的第二个根因（勿改回"每帧都施加 v*dt 重力"）：
      // 贴地时若仍传 -g*dt 的下沉位移，控制器会先下沉、再被 enableSnapToGround
      // 拉回并抬高约 0.0001m；下一个子步又下沉……角色在 y 上以 2~3mm 幅度
      // 持续振荡，接触状态在"贴地/离地"之间反复横跳。
      // 实测代价：平地冲刺 400 帧出现 29 次水平位移被完全吃成 0 的帧
      // （每帧位移均值只有理想值的 92.8%，sd 高达 0.0113m），
      // 观感就是"走一段就顿一下"。垂直位移归零后：零帧 0 次、sd 0.000000。
      // 注意不要改成"微量下压"（如 -0.005）——那会让控制器持续判定碰撞，
      // 实测 400 帧里 390 帧完全无法移动。
      this.vy = 0;
    } else {
      this.vy -= GRAVITY * delta;
      if (this.vy < -50) this.vy = -50; // 终端速度，防穿透
    }

    const desiredX = this.vx * delta;
    const desiredZ = this.vz * delta;
    // 贴地时垂直期望位移为 0（见上方注释）；离地/跳跃时按速度积分
    const desiredY = grounded && this.vy <= 0 ? 0 : this.vy * delta;
    const moved = this.physics.movePlayer({
      x: desiredX,
      y: desiredY,
      z: desiredZ,
    });

    // 贴墙滑行：用碰撞法线把**速度**投影到墙面（切向保留、法向归零）。
    // 不再用 moved/dt 反推速度——控制器每步的实际位移有微小数值波动，
    // 反推会让速度跟着抖，沿着墙面就表现为"滑行发抖"。
    // 投影是纯几何操作，速度沿墙恒定，滑行平滑。
    if (moved.hit) {
      const dot = this.vx * moved.nx + this.vz * moved.nz;
      if (dot < 0) {
        // 只削掉"撞向墙"的那部分速度，沿墙分量完整保留
        this.vx -= dot * moved.nx;
        this.vz -= dot * moved.nz;
      }
    }
    if (moved.grounded && this.vy < 0) this.vy = 0;
    this.wasGrounded = moved.grounded;

    // 物理步进已在 PhysicsWorld.movePlayer 内部随子步完成（见该方法注释），
    // 这里只需读取最新位姿。
    return this.pose();
  }

  /**
   * 攀爬单步（子步频率，全部基于 delta）。
   *
   * - 升降只看键轴：`climbY = +1`（W）向上、`−1`（S）向下，
   *   与朝向无关（背对梯子按 W 也是上，符合 CS2 的按键语义）。
   * - 有升降输入时水平**慢速**贴向梯梁（洞心 −dir×0.3）：视觉上
   *   贴着梯柱爬；没有输入时人完全静止，不会被"慢慢拽过去"。
   * - 到本段 topY / bottomY **钳住等待**，不自动滑出 —— 用户要的是
   *   "到目标层点击 jump 取消吸附"，自动滑走就没机会按了。
   * - mount 滑出态（由 releaseClimb 开启）：水平向 exit 平移、脚高向
   *   mountY 缓动，两者都到位才退出 —— 点空格是**滑着站上板**，
   *   不是瞬移也不是直坠。
   */
  private readonly lastIntent: { dirX: number; dirZ: number; climbY: number } = {
    dirX: 0,
    dirZ: 0,
    climbY: 0,
  };
  private mountX = 0;
  private mountZ = 0;
  private mountY = 0;

  private climbStep(delta: number): void {
    const L = this.ladder;
    if (!L) return;
    const p = this.physics.playerPosition();
    const half = PLAYER_HALF_HEIGHT + PLAYER_RADIUS;

    if (this.mounting) {
      const dx = this.mountX - p.x;
      const dz = this.mountZ - p.z;
      const dist = Math.hypot(dx, dz);
      const step = MOUNT_SPEED * delta;
      const fy = this.feetY();
      const dy = this.mountY - fy;
      const yMove = Math.sign(dy) * Math.min(Math.abs(dy), step);
      const doneY = Math.abs(dy - yMove) < 0.005;
      if (dist <= step || dist < 1e-4) {
        this.physics.teleportPlayer(this.mountX, this.mountY + half, this.mountZ);
        this.ladder = null;
        this.mounting = false;
        this.vx = this.vy = this.vz = 0;
        this.wasGrounded = true;
      } else {
        const k = step / dist;
        this.physics.teleportPlayer(
          p.x + dx * k, fy + yMove + half, p.z + dz * k,
        );
        void doneY;
      }
      return;
    }

    /// 水平锚点：梯梁侧（洞心 −dir×0.3），只在有升降输入时才靠过去
    const ax = L.x - L.dirX * 0.3;
    const az = L.z - L.dirZ * 0.3;
    let nx = p.x;
    let nz = p.z;

    /**
     * 升降只看键轴（W=上 / S=下），不看朝向 —— 见 MoveIntent.climbY。
     * 水平靠拢**只在真的有升降输入时**发生：挂在梯上不动时人完全静止，
     * 否则"站着不动却被慢慢拽到梯梁线上"又是一种磁吸观感。
     */
    const up = this.lastIntent.climbY;
    let fy = this.feetY();
    if (up !== 0) {
      const pull = Math.min(1, (CLIMB_SPEED * delta) / Math.max(1e-6, Math.hypot(ax - p.x, az - p.z)));
      nx += (ax - p.x) * pull;
      nz += (az - p.z) * pull;
      fy += up > 0 ? CLIMB_SPEED * delta : -CLIMB_SPEED * delta;
    }

    /**
     * 到层就**钳住**（不滑出）：玩家在这里点空格才 `releaseClimb`
     * 滑上/滑下板面。钳制同时兼作安全网 —— 梯段两端之外没有落脚点。
     */
    if (fy < L.bottomY) {
      /**
       * 同一竖井按"每层一段"建模（层板要各自开洞），所以从三楼往下爬
       * 会在二楼层高处撞到下一段的底 —— 这里做**层间交接**：接管
       * 下面那段梯，继续降；没有下一段才是真正的底。
       * 不做交接的话：站二楼按空格吸附的是"二楼→三楼"那段（底部正好
       * 在脚下），一按 S 立刻到底，永远下不去一楼。
       */
      const below = this.segmentAcross(L, L.bottomY, 'down');
      if (below) {
        this.ladder = below;
        fy = below.topY;
      } else fy = L.bottomY;
    } else if (fy > L.topY) {
      /** 同理向上交接：连续按 W 可以一路爬到顶层，不必每层按一次空格。 */
      const above = this.segmentAcross(L, L.topY, 'up');
      if (above) {
        this.ladder = above;
        fy = above.bottomY;
      } else fy = L.topY;
    }

    this.physics.teleportPlayer(nx, fy + half, nz);
  }

  /**
   * 同一竖井里紧邻的另一段梯（层间交接用）。
   *
   * 判据三件套：同一个洞（x/z 相同）、同一侧墙（dir 相同）、
   * 高度正好咬合（本段顶 = 下段底 / 本段底 = 上段顶）。
   * 用 2cm 容差而不是全等 —— 层高是浮点算出来的，两段不可能位对齐。
   */
  private segmentAcross(from: LadderZone, y: number, dir: 'up' | 'down'): LadderZone | null {
    for (const M of LADDERS) {
      if (M === from) continue;
      if (Math.abs(M.x - from.x) > 0.02 || Math.abs(M.z - from.z) > 0.02) continue;
      if (Math.abs(M.dirX - from.dirX) > 0.02 || Math.abs(M.dirZ - from.dirZ) > 0.02) continue;
      if (dir === 'up') {
        if (Math.abs(M.bottomY - y) < 0.02 && M.topY > y + 0.1) return M;
      } else if (Math.abs(M.topY - y) < 0.02 && M.bottomY < y - 0.1) return M;
    }
    return null;
  }

  /** PlayerController 每帧写入意图（攀爬分支要用 climbY 判断升/降）。 */
  setIntent(intent: MoveIntent): void {
    this.lastIntent.dirX = intent.dirX;
    this.lastIntent.dirZ = intent.dirZ;
    this.lastIntent.climbY = intent.climbY ?? 0;
  }

  /**
   * 组装位姿。
   *
   * 复用同一个对象而非每次新建：本方法在每个物理子步都会被调用
   * （160Hz 单步、60Hz 两步），逐次分配会让 GC 持续有垃圾要收。
   * 调用方（PlayerController）只在当前子步内使用返回值，不跨帧持有。
   */
  private readonly poseOut: PlayerPose = {
    x: 0, y: 0, z: 0, eyeX: 0, eyeY: 0, eyeZ: 0, grounded: true, climbing: false,
  };
  private pose(): PlayerPose {
    const c = this.physics.playerPosition();
    const out = this.poseOut;
    // 胶囊中心 → 脚底 / 眼睛
    out.x = c.x;
    out.y = c.y - 0.85;
    out.z = c.z;
    out.eyeX = c.x;
    out.eyeY = c.y + PLAYER_EYE_OFFSET;
    out.eyeZ = c.z;
    out.grounded = this.wasGrounded || this.ladder !== null;
    out.climbing = this.ladder !== null;
    return out;
  }

  reset(): void {
    this.physics.resetPlayer();
    this.resetMotion();
  }

  /** 只清运动状态（速度/攀爬），不重置位置。载具下车等场景用。 */
  resetMotion(): void {
    this.vx = this.vy = this.vz = 0;
    this.coyoteTimer = 0;
    this.ladder = null;
    this.mounting = false;
  }
}

function approach(current: number, target: number, maxDelta: number): number {
  const d = target - current;
  if (Math.abs(d) <= maxDelta) return target;
  return current + Math.sign(d) * maxDelta;
}
