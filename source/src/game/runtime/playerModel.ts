/**
 * 主人公模型 —— Minecraft 风格方块人（程序化生成，无外部模型 / 贴图）。
 *
 * 用户要求把原来的白膜人体换成「MC 里的方块人」，并且第一人称下不显示自己
 * （按 V 切到第三人称才看到方块人）。这里直接用 Three.js 的 BoxGeometry
 * 拼出经典比例：头 8×8×8 px、躯干 8×12×4 px、四肢 4×12×4 px，
 * 32 px 高对应 1.6 m（用户反馈 1.8 m 在场景里偏大，整体缩到 1.6 m）。
 * 贴图是 8×8 / 8×12 / 4×12 的像素画，用
 * NearestFilter 放大，保留 MC 的像素质感。
 *
 * 没有外部 GLB 依赖：原 male-mannequin-pack 的授权未确认，而且它的
 * 动画剪辑绑定的是一套人体骨骼，无法直接套到方块人上。这里改成
 * 纯程序化姿态动画（待机 / 走 / 跑 / 跳 / 蹲 / 坐长椅 / 躺地），
 * 状态机仍沿用原实现的两个输入：速度 + 静态意图。
 *
 * 坐标约定与工程一致：模型正面朝 -Z，root 原点在脚底，y 向上。
 * 第三人称相机按 headTop（1.6 m）对齐头顶。
 */

import * as THREE from 'three';

type PoseState = 'idle' | 'walk' | 'jog' | 'sprint' | 'jump' | 'sit' | 'crouch' | 'relax';

/** 支持的姿态（info.clips 用，便于调试时确认状态机已覆盖所有档位）。 */
const POSE_STATES: PoseState[] = ['idle', 'walk', 'jog', 'sprint', 'jump', 'sit', 'crouch', 'relax'];

const POSE_LABEL: Record<PoseState, string> = {
  idle: 'Idle',
  walk: 'Walk',
  jog: 'Jog',
  sprint: 'Sprint',
  jump: 'Jump',
  sit: 'Sit',
  crouch: 'Crouch',
  relax: 'Relax',
};

/**
 * 速度判档（米/秒）沿用原实现：
 * - 不按冲刺的常规移动走 Walk；
 * - 按住冲刺且达到 JOG_MIN 走 Jog，到 SPRINT_MIN 走 Sprint；
 * - 0.4 以下回 Idle。
 */
const WALK_MIN = 0.4;
const JOG_MIN = 1.8;
const SPRINT_MIN = 5.6;

/** 1 MC 像素 = 1.6m / 32px = 0.05m。 */
const PX = 1.6 / 32;
const p = (n: number): number => n * PX;

/**
 * 坐姿时骨盆离 root（脚底）的高度。
 * ThirdPersonView 把坐姿 root 放在椅面以上 0.3m，骨盆再高 0.15m，
 * 正好落在约 0.45m 高的椅面上。站立时骨盆高 12px = 0.6m。
 */
const SIT_HIP = 0.15;
const SIT_DROP = p(12) - SIT_HIP;

// ============================================================
// 像素皮肤（经典 MC 配色：棕发、青色上衣、蓝紫长裤、灰鞋）
// ============================================================

type Palette = Record<string, string>;

const PALETTE: Palette = {
  S: '#c8956f', // 皮肤
  s: '#b07d5b', // 皮肤暗部
  H: '#3b2a1d', // 头发
  h: '#2b1f15', // 头发暗部
  W: '#f2f2f2', // 眼白
  D: '#3d4a8f', // 眼睛（蓝紫）
  N: '#a86c4c', // 鼻子
  M: '#7d4a37', // 嘴
  T: '#2f9d9a', // 上衣
  t: '#248581', // 上衣暗部
  P: '#3f3f9e', // 裤子
  p: '#323282', // 裤子暗部
  G: '#5c5c5c', // 鞋
  g: '#464646', // 鞋底
};

/** 脸部 8×8（正面：-Z 方向）。左右眼对称，避免 UV 镜像造成眼神方向不对。 */
const HEAD_FACE = [
  'HHHHHHHH',
  'HHHHHHHH',
  'HSSSSSSH',
  'SSSSSSSS',
  'SWDSSDWS',
  'SSSNNSSS',
  'SSMMMMSS',
  'SSSSSSSS',
];

const HEAD_SIDE = [
  'HHHHHHHH',
  'HHHHHHHH',
  'HHHHHHHH',
  'SHHHHHHS',
  'SSSSSSSS',
  'SSSSSSSS',
  'SSSSSSSS',
  'SSSSSSSS',
];

const HEAD_BACK = [
  'HHHHHHHH',
  'HHHHHHHH',
  'HHHHHHHH',
  'HHHHHHHH',
  'HHHHHHHH',
  'SSSSSSSS',
  'SSSSSSSS',
  'SSSSSSSS',
];

const solid = (w: number, h: number, ch: string): string[] =>
  Array.from({ length: h }, () => ch.repeat(w));

const BODY_FRONT = [
  'TTTTTTTT',
  'TTTTTTTT',
  'TTTTTTTT',
  'TTTTTTTT',
  'TTTTTTTT',
  'TTTTTTTT',
  'TTTTTTTT',
  'TTTTTTTT',
  'TTTTTTTT',
  'tTTTTTTt',
  'TTTTTTTT',
  'TTTTTTTT',
];

const BODY_SIDE = solid(4, 12, 'T').map((row, i) => (i === 2 ? 'tTTT' : row));

/** 手臂 4×12：上 4 行袖子，下面露皮肤。 */
const ARM = [
  'TTTT',
  'TTTT',
  'TTTT',
  'TTTT',
  'SSSS',
  'sSSS',
  'SSSS',
  'SSSS',
  'SSSS',
  'SSSS',
  'SSSS',
  'sSSS',
];

/** 腿 4×12：上面裤子，最后 3 行是鞋。 */
const LEG = [
  'PPPP',
  'PPPP',
  'PPPP',
  'PPPP',
  'PPPP',
  'pPPP',
  'PPPP',
  'PPPP',
  'PPPP',
  'GGGG',
  'GGGG',
  'gggg',
];

/** 画一张像素贴图：每个字符对应一个色块，NearestFilter 保持硬边。 */
function pixelTexture(rows: string[]): THREE.CanvasTexture {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    for (let y = 0; y < height; y++) {
      const row = rows[y] ?? '';
      for (let x = 0; x < width; x++) {
        ctx.fillStyle = PALETTE[row[x] ?? ''] ?? '#ff00ff';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================
// 程序化姿态
// ============================================================

interface PoseChannels {
  /** 大腿绕 X 摆动（正 = 向前） */
  legL: number;
  legR: number;
  /** 腿绕 Z 张开（负 = 向左/右外侧） */
  legLZ: number;
  legRZ: number;
  /** 手臂绕 X 摆动（正 = 向前） */
  armL: number;
  armR: number;
  /** 手臂绕 Z 张开 */
  armLZ: number;
  armRZ: number;
  /** 躯干前倾（负 = 向前），pivot 在髋部 */
  torsoLean: number;
  /** 躯干整体下沉（蹲下时用，腿保持竖直） */
  torsoDrop: number;
  /** 整个身体相对 root 的升降（坐下 / 躺下） */
  bodyY: number;
  /** 整个身体绕 X 旋转（躺下 = +π/2） */
  bodyTilt: number;
  /** 头部俯仰 */
  headTilt: number;
}

/** 站直、双臂自然下垂的基础姿态。 */
const REST_POSE: PoseChannels = {
  legL: 0,
  legR: 0,
  legLZ: 0,
  legRZ: 0,
  armL: 0,
  armR: 0,
  armLZ: -0.06,
  armRZ: 0.06,
  torsoLean: 0,
  torsoDrop: 0,
  bodyY: 0,
  bodyTilt: 0,
  headTilt: 0,
};

const POSE_KEYS: Array<keyof PoseChannels> = [
  'legL',
  'legR',
  'legLZ',
  'legRZ',
  'armL',
  'armR',
  'armLZ',
  'armRZ',
  'torsoLean',
  'torsoDrop',
  'bodyY',
  'bodyTilt',
  'headTilt',
];

export class PlayerModel {
  readonly root = new THREE.Group();
  private ready = false;

  /** 所有部位挂在这个组下：坐/躺时整组升降、旋转，不影响 root 的脚底位置 */
  private posture!: THREE.Group;
  /** 髋部 pivot，躯干 + 双臂 + 头都是它的子节点 */
  private torso!: THREE.Group;
  private head!: THREE.Group;
  private legL!: THREE.Group;
  private legR!: THREE.Group;
  private armL!: THREE.Group;
  private armR!: THREE.Group;

  private facing = 0;
  private readonly last = new THREE.Vector3();
  private hasLast = false;
  /** 平滑后的实际移动速度（m/s），驱动步频与判档 */
  private speed = 0;
  /** 本帧播放的姿态（在 pickState 里选出来） */
  private state: PoseState = 'idle';
  /** 步态相位（弧度），由实际位移速度推进 */
  private phase = 0;
  /** 待机呼吸 / 摆臂用的时间 */
  private clock = 0;

  /** 当前实际姿态（向 target 平滑过渡） */
  private readonly pose: PoseChannels = { ...REST_POSE };
  private readonly target: PoseChannels = { ...REST_POSE };

  /** 程序化生成的可释放资源（几何 / 材质 / 贴图） */
  private readonly resources: Array<{ dispose(): void }> = [];

  private measuredHeight = 1.6;
  private footOffset = 0;
  private headTop = 1.6;

  constructor() {
    this.root.name = 'player-model';
    /// 默认第一人称：不显示自己，按 V 切第三人称后才显示
    this.root.visible = false;
  }

  /**
   * 生成方块人。程序化模型不需要下载，调用即就绪；
   * 保留 `load()` 这个入口，ThirdPersonView 的生命周期不用改。
   */
  load(): boolean {
    if (this.ready) return true;
    this.build();
    this.ready = true;
    return true;
  }

  /** 拼装方块人。尺寸全部按 MC 像素比例，1px = 0.05625m。 */
  private build(): void {
    const geometry = (w: number, h: number, d: number): THREE.BoxGeometry => {
      const g = new THREE.BoxGeometry(w, h, d);
      this.resources.push(g);
      return g;
    };
    const material = (rows: string[]): THREE.MeshStandardMaterial => {
      const tex = pixelTexture(rows);
      this.resources.push(tex);
      const m = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.95,
        metalness: 0,
      });
      this.resources.push(m);
      return m;
    };
    const mesh = (geo: THREE.BoxGeometry, mats: THREE.Material[]): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mats);
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };

    const posture = new THREE.Group();
    posture.name = 'posture';
    this.posture = posture;
    this.root.add(posture);

    // ---- 腿 ----
    const legGeo = geometry(p(4), p(12), p(4));
    const legSide = material(LEG);
    const legTop = material(solid(4, 4, 'P'));
    const legBottom = material(solid(4, 4, 'g'));
    const legMats = [legSide, legSide, legTop, legBottom, legSide, legSide];

    const mkLeg = (x: number): THREE.Group => {
      const group = new THREE.Group();
      group.position.set(x, p(12), 0);
      const m = mesh(legGeo, legMats);
      m.position.y = -p(6);
      group.add(m);
      posture.add(group);
      return group;
    };
    this.legL = mkLeg(-p(2));
    this.legR = mkLeg(p(2));

    // ---- 躯干（髋部 pivot 在 y = 12px）----
    const torso = new THREE.Group();
    torso.position.set(0, p(12), 0);
    this.torso = torso;
    posture.add(torso);

    const torsoGeo = geometry(p(8), p(12), p(4));
    const shirtFront = material(BODY_FRONT);
    const shirtBack = material(BODY_FRONT);
    const shirtSide = material(BODY_SIDE);
    const shirtTop = material(solid(8, 4, 'T'));
    const shirtBottom = material(solid(8, 4, 't'));
    const torsoMesh = mesh(torsoGeo, [
      shirtSide,
      shirtSide,
      shirtTop,
      shirtBottom,
      shirtBack,
      shirtFront,
    ]);
    torsoMesh.position.y = p(6);
    torso.add(torsoMesh);

    // ---- 手臂（肩部 pivot 在 y = 24px，即躯干顶部）----
    const armGeo = geometry(p(4), p(12), p(4));
    const armSide = material(ARM);
    const armTop = material(solid(4, 4, 'T'));
    const armBottom = material(solid(4, 4, 'S'));
    const armMats = [armSide, armSide, armTop, armBottom, armSide, armSide];

    const mkArm = (x: number): THREE.Group => {
      const group = new THREE.Group();
      group.position.set(x, p(12), 0);
      const m = mesh(armGeo, armMats);
      m.position.y = -p(6);
      group.add(m);
      torso.add(group);
      return group;
    };
    this.armL = mkArm(-p(6));
    this.armR = mkArm(p(6));

    // ---- 头（颈部 pivot 在躯干顶部 y = 24px）----
    const head = new THREE.Group();
    head.position.set(0, p(12), 0);
    this.head = head;
    torso.add(head);

    const headGeo = geometry(p(8), p(8), p(8));
    const faceFront = material(HEAD_FACE);
    const faceSide = material(HEAD_SIDE);
    const faceBack = material(HEAD_BACK);
    const faceTop = material(solid(8, 8, 'H'));
    const faceBottom = material(solid(8, 8, 'S'));
    const headMesh = mesh(headGeo, [
      faceSide,
      faceSide,
      faceTop,
      faceBottom,
      faceBack,
      faceFront,
    ]);
    headMesh.position.y = p(4);
    head.add(headMesh);

    this.measuredHeight = p(32);
    this.footOffset = 0;
    this.headTop = p(32);
  }

  get loaded(): boolean {
    return this.ready;
  }

  /** 装载诊断（"看不见人"时第一个要看的就是这组数） */
  get info(): {
    ready: boolean;
    measuredHeight: number;
    footOffset: number;
    headTop: number;
    clips: string[];
    hasMixer: boolean;
    state: PoseState;
  } {
    return {
      ready: this.ready,
      measuredHeight: this.measuredHeight,
      footOffset: this.footOffset,
      headTop: this.headTop,
      clips: POSE_STATES.map((s) => POSE_LABEL[s]),
      /// 程序化姿态，不再有 AnimationMixer；字段保留给调试面板兼容
      hasMixer: false,
      state: this.state,
    };
  }

  /**
   * 每帧跟随碰撞胶囊 + 驱动程序化动画。
   *
   * 位置用脚底（PlayerPose.y 本来就是脚底高度）；朝向跟移动方向，
   * 几乎不动时回镜头方向。与原来的蒙皮模型保持一致。
   */
  update(
    feet: THREE.Vector3,
    camYaw: number,
    dt: number,
    opts: {
      sprinting: boolean;
      airborne: boolean;
      sitting: boolean;
      crouching: boolean;
      relaxing: boolean;
    },
  ): void {
    if (!this.ready) return;

    if (!this.hasLast) {
      this.last.copy(feet);
      this.hasLast = true;
    }
    const dx = feet.x - this.last.x;
    const dz = feet.z - this.last.z;
    const moved = Math.hypot(dx, dz);
    const inst = dt > 1e-4 ? moved / dt : 0;
    this.speed += (inst - this.speed) * Math.min(1, dt * 10);
    this.last.copy(feet);

    this.root.position.set(feet.x, feet.y, feet.z);

    const heading = moved > 1e-5 ? Math.atan2(-dx, -dz) : null;
    const targetFacing = this.speed > 0.5 && heading !== null ? heading : camYaw;
    let d = targetFacing - this.facing;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const turnRate = this.speed > 0.5 ? 11 : 5.5;
    this.facing += d * Math.min(1, dt * turnRate);
    this.root.rotation.y = this.facing;

    const next = this.pickState(opts);
    this.state = next;

    this.clock += dt;
    if (next === 'walk' || next === 'jog' || next === 'sprint') {
      /// 步频按实际速度 / 步幅推进：走快时腿摆得快，停住时相位不再前进
      const stride = next === 'walk' ? 1.5 : next === 'sprint' ? 2.2 : 1.9;
      const cadence = Math.min(4.5, Math.max(0.8, this.speed / stride));
      this.phase += cadence * Math.PI * 2 * dt;
    }

    this.computeTarget(next);
    const k = dt > 1e-4 ? 1 - Math.exp(-dt * 14) : 0;
    for (const key of POSE_KEYS) {
      this.pose[key] += (this.target[key] - this.pose[key]) * k;
    }

    // ---- 把通道值写到关节上 ----
    this.legL.rotation.x = this.pose.legL;
    this.legR.rotation.x = this.pose.legR;
    this.legL.rotation.z = this.pose.legLZ;
    this.legR.rotation.z = this.pose.legRZ;
    this.armL.rotation.x = this.pose.armL;
    this.armR.rotation.x = this.pose.armR;
    this.armL.rotation.z = this.pose.armLZ;
    this.armR.rotation.z = this.pose.armRZ;
    this.torso.rotation.x = this.pose.torsoLean;
    this.torso.position.y = p(12) + this.pose.torsoDrop;
    this.head.rotation.x = this.pose.headTilt;
    this.posture.rotation.x = this.pose.bodyTilt;

    /// 走路时的上下颠簸（每个步点一次），叠加在整体升降上
    let bob = 0;
    if (next === 'walk' || next === 'jog' || next === 'sprint') {
      const amp = next === 'walk' ? 0.03 : next === 'jog' ? 0.045 : 0.055;
      bob = Math.abs(Math.sin(this.phase)) * amp;
    }
    this.posture.position.y = this.pose.bodyY + bob;
  }

  /** 状态优先级：腾空 > 坐 > 冲刺/跑 > 走 > 躺 > 蹲 > 待机 */
  private pickState(o: {
    sprinting: boolean;
    airborne: boolean;
    sitting: boolean;
    crouching: boolean;
    relaxing: boolean;
  }): PoseState {
    if (o.airborne) return 'jump';
    if (o.sitting) return 'sit';
    const s = this.speed;
    if (o.sprinting && s >= JOG_MIN) return s >= SPRINT_MIN ? 'sprint' : 'jog';
    if (s >= WALK_MIN) return 'walk';
    if (o.relaxing) return 'relax';
    if (o.crouching) return 'crouch';
    return 'idle';
  }

  /** 计算当前状态的姿态目标（由 update 平滑逼近）。 */
  private computeTarget(state: PoseState): void {
    const t = this.target;
    Object.assign(t, REST_POSE);
    const s = Math.sin(this.phase);

    switch (state) {
      case 'walk':
        t.legL = s * 0.62;
        t.legR = -s * 0.62;
        t.armL = -s * 0.45;
        t.armR = s * 0.45;
        t.torsoLean = -0.06 + Math.sin(this.phase * 2) * 0.015;
        break;
      case 'jog':
        t.legL = s * 0.85;
        t.legR = -s * 0.85;
        t.armL = -s * 0.7;
        t.armR = s * 0.7;
        t.torsoLean = -0.16;
        break;
      case 'sprint':
        t.legL = s * 1.0;
        t.legR = -s * 1.0;
        t.armL = -s * 0.9;
        t.armR = s * 0.9;
        t.torsoLean = -0.24;
        break;
      case 'jump':
        /// MC 起跳没有腾空剪辑；这里给一个收腿 + 摆臂的瞬间姿态
        t.legL = 0.28;
        t.legR = -0.32;
        t.armL = -0.35;
        t.armR = -0.4;
        t.torsoLean = -0.08;
        t.headTilt = 0.05;
        break;
      case 'crouch':
        /// MC 潜行：躯干下沉 + 前倾，腿保持竖直（方块腿没有膝盖）
        t.torsoDrop = -0.2;
        t.torsoLean = -0.26;
        t.headTilt = 0.2;
        t.armL = 0.15;
        t.armR = 0.15;
        break;
      case 'sit':
        /// 长椅坐姿：骨盆降到椅面，腿前伸，手搭在腿边
        t.bodyY = -SIT_DROP;
        t.legL = 1.5;
        t.legR = 1.5;
        t.legLZ = -0.07;
        t.legRZ = 0.07;
        t.armL = 0.55;
        t.armR = 0.55;
        t.armLZ = -0.16;
        t.armRZ = 0.16;
        t.torsoLean = -0.03;
        break;
      case 'relax':
        /// 躺地放松：整体绕脚底向后放平，胳膊略张开
        t.bodyTilt = Math.PI / 2;
        t.bodyY = 0.16;
        t.armLZ = -0.45;
        t.armRZ = 0.45;
        t.legLZ = -0.12;
        t.legRZ = 0.12;
        t.headTilt = 0.15;
        break;
      default: {
        /// 待机：轻微呼吸与摆臂，避免完全静止像蜡像
        const sway = Math.sin(this.clock * 1.4);
        t.armL = 0.03 + sway * 0.025;
        t.armR = 0.03 - sway * 0.025;
        t.torsoLean = -0.015 + Math.sin(this.clock * 1.1) * 0.008;
        t.headTilt = Math.sin(this.clock * 0.6) * 0.02;
        break;
      }
    }
  }

  /** 第三人称可见性（第一人称时整个身体隐藏，避免怼脸穿模） */
  setVisible(on: boolean): void {
    this.root.visible = on && this.ready;
  }

  /** 会话销毁时释放程序化几何 / 材质 / 贴图。 */
  dispose(): void {
    for (const r of this.resources) r.dispose();
    this.resources.length = 0;
    this.root.clear();
    this.ready = false;
  }
}
