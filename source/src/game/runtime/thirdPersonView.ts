import * as THREE from 'three';
import { PlayerModel } from './playerModel';
import type { InputManager } from './InputManager';
import type { PlayerController } from '../gameplay/player/PlayerController';
import type { CameraController } from './CameraController';
import type { StreetChairField } from './streetChairs';

/**
 * 第三人称视图（主人公模型 + 越肩跟随相机）。
 *
 * 从 Game.ts 拆出来的独立系统：只负责"人物站哪、播哪段动作、相机怎么跟"。
 * - V 键切换第一 / 第三人称；G 键躺地放松；移动会打断躺地。
 * - 主人公是程序化生成的 MC 风格方块人，创建即就绪；
 *   第一人称默认隐藏，切到第三人称才显示。
 *
 * 相机位置**每帧从相机反推**，而不是让玩法层再传一份"玩家坐标"：
 * 相机的位置就是眼睛位置（CameraController 每帧按碰撞结果写），
 * 再传一份就会有两个真相来源 —— 本项目在穹顶跟随
 * 已经踩过一次（两处各算一次 activeCamera，结果穹顶相对相机滑动）。
 */

export interface ThirdPersonViewDeps {
  scene: THREE.Scene;
  input: InputManager;
  playerController: PlayerController;
  cameraController: CameraController;
  chairs: StreetChairField;
}

export class ThirdPersonView {
  /** 主人公模型（挂载前为 null） */
  private model: PlayerModel | null = null;
  /** 是否第三人称（V 键切换） */
  private thirdPerson = false;
  /** 躺地意图（G 键切换，对应 Relax 姿态） */
  private relaxing = false;
  /** 摆身体用的复用向量（每帧写，避免分配） */
  private readonly tmpFeet = new THREE.Vector3();

  /**
   * 第三人称的相机后移距离（米）。
   *
   * 高度**不在这里定**：相机抬到"头顶 + 余量"（见 update），
   * 因为头顶高度属于模型自己量出来的事实。曾经这里还有一个自定的
   * "眼高 1.62"用来反推脚底，那正是"人悬空 / 跳跃时人与相机不同步"的
   * 根因 —— 物理已经把脚底高度给出来了（`pose.y`），不该再猜第二次。
   */
  private static readonly TPP_BACK = 2.9;

  /**
   * 越肩视角的横向偏移（米，向角色右肩一侧）。
   *
   * 用户："追踪人物的相机视角换成越肩视角"。正后方跟随会被后脑勺
   * 挡住正前方向；右移 0.7m 后人物落在画面左侧，准线角度留给场景。
   */
  private static readonly TPP_SHOULDER = 0.72;

  /** 第三人称相机在头顶之上的余量（米） */
  private static readonly TPP_HEAD_GAP = 0.32;

  constructor(private readonly deps: ThirdPersonViewDeps) {}

  /**
   * 创建主人公模型并挂进场景。
   *
   * 用户要求换成 MC 风格方块人：模型现在是程序化生成的，不下载 GLB，
   * 调用即就绪。仍然保持"第一人称 hide、按 V 才显示"的默认规则。
   */
  load(): void {
    const pm = new PlayerModel();
    this.model = pm;
    this.deps.scene.add(pm.root);
    pm.load();
    pm.setVisible(this.thirdPerson);
  }

  /** 会话销毁：从场景摘掉方块人并释放程序化资源。 */
  dispose(): void {
    if (!this.model) return;
    this.deps.scene.remove(this.model.root);
    this.model.dispose();
    this.model = null;
  }

  /** 主人公模型状态（验收/调试用） */
  get info(): {
    present: boolean;
    ready: boolean;
    thirdPerson: boolean;
    measuredHeight: number;
    footOffset: number;
    clips: string[];
    hasMixer: boolean;
    /** 当前姿态（idle/walk/jog/sprint/jump/sit/crouch/relax）—— 验收"动作有没有切对" */
    state: string;
  } {
    const info = this.model?.info;
    return {
      present: !!this.model,
      ready: this.model?.loaded ?? false,
      thirdPerson: this.thirdPerson,
      measuredHeight: info?.measuredHeight ?? 0,
      footOffset: info?.footOffset ?? 0,
      clips: info?.clips ?? [],
      hasMixer: info?.hasMixer ?? false,
      state: info?.state ?? 'none',
    };
  }

  /**
   * 每帧更新：主人公模型跟随 + 第三人称切换（V 键）。
   *
   * 越肩跟随不改俯仰枢轴：完整做法是把相机轨道挂在角色肩膀上做球面跟随，
   * 那要重写 CameraController 的整条投射逻辑（包括与墙体的碰撞回缩）。
   * 这里只做"后移 + 右肩横移 + 抬升"：人物落在画面左侧、
   * 前方视线不被自己挡住（越肩视角）；后移方向就是玩家视线反方向，
   * 只有背对墙时才会穿模，那种情况在 FPS 里本来就少见。
   */
  update(dt: number): void {
    const pm = this.model;
    if (!pm) return;
    const { input, playerController, cameraController, chairs } = this.deps;

    if (input.consumeViewEdge()) {
      this.thirdPerson = !this.thirdPerson;
      pm.setVisible(this.thirdPerson);
    }
    if (input.consumeRelaxEdge()) this.relaxing = !this.relaxing;
    /**
     * 移动就打断"躺地"。
     *
     * 躺是"停下来的动作"：玩家按了前进还让他继续躺着走，
     * 会出现"躺着滑行"。这里直接把意图清掉，比在动画层做混合更诚实。
     */
    if (this.movingNow()) this.relaxing = false;

    const pose = playerController.pose;
    const cam = cameraController.camera;
    /**
     * 动画与摆位只取物理给的事实：
     * - 脚底 `(pose.x, pose.y, pose.z)` —— `y` 就是脚底高度，
     *   用它而不是"相机 Y 减眼高"，才不会出现人与地面两套高度；
     * - `grounded` 判腾空；`sprint` 键判冲刺意图。
     *
     * 坐在椅子上时，模型摆到椅心、播放 Sit 剪辑（相机由
     * PlayerController 的坐姿锚点负责，不走 pose 眼高）。
     */
    const seat = playerController.seated ? chairs.anchor : null;
    /**
     * 坐姿模型抬到椅面高度：Sit floor idle 是"坐地上"的剪辑，
     * 根节点留在地面会让人坐进椅子腿里。抬 0.3m 后臀部约在椅面
     * （0.45m）上，腿自然垂在椅前，第三人称才像"坐在椅子上"。
     */
    const feet = seat
      ? this.tmpFeet.set(seat.ground.x, seat.ground.y + 0.3, seat.ground.z)
      : this.tmpFeet.set(pose?.x ?? cam.position.x, pose?.y ?? 0, pose?.z ?? cam.position.z);
    pm.update(feet, cameraController.yaw, dt, {
      sprinting: input.isDown('sprint'),
      airborne: !seat && !(pose?.grounded ?? true),
      sitting: !!seat,
      crouching: !seat && input.isDown('crouch'),
      relaxing: !seat && this.relaxing,
    });
    if (!this.thirdPerson) return;

    /**
     * 第三人称相机：架在**头顶**上方一点，而不是沿用第一人称的眼高。
     *
     * 用户反馈"跳跃时人物高度太低而相机高度太高" —— 眼高 2.0m 是
     * 玩法给第一人称定的舒适值，而这个骑士蒙皮后头顶只有约 1.7m，
     * 直接拿眼高当第三人称高度，就会永远俯视一个比自己矮的人，
     * 起跳时差距还叠加成"人没跳、镜头跳了"。
     * 现在相机高度 = 脚底 + 头顶 + 余量，跳起来时脚底跟着物理走，
     * 人与相机同涨同落。
     *
     * 蹲下时头顶跟着 Crouch 剪辑下沉，相机也乘 0.72 —— 否则
     * 人会越蹲越矮、镜头却纹丝不动，看起来像"镜头在俯视地面"。
     */
    /**
     * 越肩视角（用户："追踪人物的相机视角换成越肩视角"）。
     *
     * 相机从正后方移到**右肩外 0.55m、后 2.9m**：人物落在画面左侧，
     * 正前方视线不被后脑勺挡住 —— 这是越肩构图的关键。
     * 坐姿时相机高度按坐高（1.35m）算，否则会悬在坐着的头顶上方。
     */
    const crouched = !seat && input.isDown('crouch');
    const headY = seat ? feet.y + 1.35 : feet.y + pm.info.headTop * (crouched ? 0.72 : 1);
    const y = cameraController.yaw;
    /// yaw 对应的"右"方向：前向 (-sin, -cos) 右转 90° → (cos, -sin)
    const rightX = Math.cos(y);
    const rightZ = -Math.sin(y);
    cam.position.x += Math.sin(y) * ThirdPersonView.TPP_BACK + rightX * ThirdPersonView.TPP_SHOULDER;
    cam.position.z += Math.cos(y) * ThirdPersonView.TPP_BACK + rightZ * ThirdPersonView.TPP_SHOULDER;
    cam.position.y = headY + ThirdPersonView.TPP_HEAD_GAP;
  }

  /** 本帧是否有移动输入（用来打断坐/躺这类静态姿势） */
  private movingNow(): boolean {
    const i = this.deps.input.moveAxes();
    return i.x !== 0 || i.z !== 0;
  }
}
