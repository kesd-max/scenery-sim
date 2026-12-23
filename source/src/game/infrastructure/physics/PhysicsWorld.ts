import RAPIER from '@dimforge/rapier3d';
import { GameConfig } from '../../config/GameConfig';
import {
  ARENA_SIZE,
  DOORS,
  DOOR_THICKNESS,
  LEVEL_BOXES,
  PLAYER_SPAWN,
  TREES,
  doorLeafPose,
  terrainHeight,
} from '../data/levelLayout';
import {
  GROUPS_MOVEMENT_QUERY,
  GROUPS_PLAYER,
  GROUPS_PLAYER_RAY,
  GROUPS_WORLD,
  Layers,
} from './CollisionLayers';

/** 射线命中结果（复用对象，调用方须立即消费）。 */
export interface RayHit {
  x: number;
  y: number;
  z: number;
  /** 命中面法线（世界空间） */
  nx: number;
  ny: number;
  nz: number;
  distance: number;
  /** 命中的是地形（用于弹孔/火花区分） */
  ground: boolean;
  colliderHandle: number;
}

/**
 * PhysicsWorld（基础设施 · 物理封装）。
 *
 * - 使用 @dimforge/rapier3d（wasm 作为独立文件加载），由 Vite 的 wasm 插件
 *   在模块求值时完成实例化；不再内嵌 4MB base64 到 JS 主包里。
 * - 玩家使用运动学胶囊 + Rapier KinematicCharacterController：
 *   移动由我们计算的意图驱动，碰撞求解交给物理引擎，保证贴墙不穿模、可上台阶、不爬垂直墙。
 * - 静态环境优先简化碰撞体（架构规范 §10）：本阶段全部为盒体，与视觉同源。
 */

/**
 * 地面碰撞体（物理侧）。
 *
 * ## 为什么是 trimesh 而不是 heightfield
 *
 * 阶段 3.9 引入山丘后，物理地面必须与渲染地面同源（同一个
 * `terrainHeight`）。若仍是顶面 y=0 的大盒，玩家走上山坡时
 * 脚底踩着 0 高的空气 —— 最恶劣的"看到≠撞到"。
 *
 * Rapier 0.21.0（compat）的 `ColliderDesc.heightfield` 在 wasm 侧
 * 直接 `RuntimeError: unreachable`（已用 2×2/3×3/4×4 四种参数组合实测，
 * 全部崩溃；trimesh 正常）。所以地形用 trimesh。
 *
 * ## 为什么从 60 段提到 90 段，以及现在的"按边长自适应"
 *
 * 60 段 = 2.5m 网格。山丘（σ≥9m）能过，但**地表起伏**最细的一档是 7m
 * 波长 —— 2.5m 采样只有 2.8 个点/波长，采样点落在坡峰坡谷之外的相位上，
 * 物理地面会比画面低/高十几厘米，玩家在起伏上走会感到"脚下突然一沉"。
 * 90 段 = 1.67m 网格（4.2 点/波长），弦高误差降到 3cm 量级。
 *
 * 场地扩到 210m 后，写死 90 段会变成 2.33m 网格（3.0 点/波长）——
 * 又退回"踩到看不见的坑"。所以段数改成**按 1.67m 目标节点距反算**：
 * 150 → 90、210 → 126，以后再扩也不用记得改这里。
 * 代价是三角形 16200 → 31752、构建约 32 → 63ms，只发生在加载期，
 * 实测每帧 movePlayer 仍 <0.4ms。
 */
function buildGroundTrimesh(): { verts: Float32Array; indices: Uint32Array } {
  /** 目标节点距 1.67m（对 7m 波长保持 4.2 个采样点） */
  const N = Math.round(ARENA_SIZE / 1.67);
  const half = ARENA_SIZE / 2;
  const step = ARENA_SIZE / N;
  const verts = new Float32Array((N + 1) * (N + 1) * 3);
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const x = -half + i * step;
      const z = -half + j * step;
      const o = (j * (N + 1) + i) * 3;
      verts[o] = x;
      verts[o + 1] = terrainHeight(x, z);
      verts[o + 2] = z;
    }
  }
  const indices = new Uint32Array(N * N * 6);
  let p = 0;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i;
      const b = a + 1;
      const c = a + (N + 1);
      const d = c + 1;
      // 绕序：上方法线朝 +y（Rapier 的 trimesh 单面性靠绕序，实测朝上可踩）
      indices[p++] = a; indices[p++] = c; indices[p++] = b;
      indices[p++] = b; indices[p++] = c; indices[p++] = d;
    }
  }
  return { verts, indices };
}

/** 玩家胶囊参数（米）。总高 = 2*halfHeight + radius = 1.7，眼高在其上部。 */
export const PLAYER_RADIUS = 0.3;
export const PLAYER_HALF_HEIGHT = 0.55;
export const PLAYER_EYE_OFFSET = 0.55; // 胶囊中心 → 眼睛
export const PLAYER_STEP_HEIGHT = 0.45;

/** yaw → Y 轴四元数（门板姿态与视觉共用同一个角度）。 */
function yawQuat(yaw: number): { x: number; y: number; z: number; w: number } {
  const h = yaw / 2;
  return { x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) };
}

export class PhysicsWorld {
  readonly world: RAPIER.World;
  private readonly controller: RAPIER.KinematicCharacterController;
  private playerBody: RAPIER.RigidBody | null = null;
  private playerCollider: RAPIER.Collider | null = null;
  /** 地形碰撞体 handle：命中反馈区分"土/石"与"混凝土" */
  private groundColliderHandle = -1;
  /** 每樘门一个运动学刚体（与 DOORS 同序，DoorSystem 按下标写入姿态） */
  private readonly doorBodies: RAPIER.RigidBody[] = [];
  /** 射线查询对象（复用，避免每次查询分配） */
  private readonly queryRay = new RAPIER.Ray(
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: -1 },
  );
  private readonly rayHitOut: RayHit = {
    x: 0, y: 0, z: 0,
    nx: 0, ny: 1, nz: 0,
    distance: 0,
    ground: false,
    colliderHandle: -1,
  };

  private constructor(world: RAPIER.World) {
    this.world = world;
    // 0.21 起控制器必须由 World 工厂创建（内部共享刚体/碰撞集合）
    this.controller = world.createCharacterController(0.02);
    this.controller.setUp({ x: 0, y: 1, z: 0 });
    this.controller.enableSnapToGround(0.3);
    this.controller.setSlideEnabled(true);
    this.controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((35 * Math.PI) / 180);
    this.controller.setApplyImpulsesToDynamicBodies(true);
    this.controller.setCharacterMass(80);
    this.controller.enableAutostep(PLAYER_STEP_HEIGHT, 0.2, true);
    this.buildStaticLevel();
    this.buildDoorColliders();
    this.spawnPlayer();
    /**
     * 先步进一次以初始化 Rapier 的查询管线（broadphase / query pipeline）。
     *
     * 踩过：刚 create() 完直接 castRay 永远返回 null —— 静态 collider 虽已建好，
     * 但查询结构要等第一次 world.step() 才填充。游戏里 movePlayer 每帧都会 step，
     * 所以正常运行时感知不到；但"开局第一次射线"和纯逻辑探针会踩到。
     * 此时场上只有静态盒体和尚未移动的玩家，步进没有任何副作用。
     */
    this.world.step();
  }

  /** 会话 mount 时 await */
  static async create(): Promise<PhysicsWorld> {
    /**
     * 浏览器构建使用 @dimforge/rapier3d（独立 .wasm 文件，Vite 的 wasm 插件
     * 负责实例化，没有 init()）。Node 探针用 esbuild 打包时会把 import 别名到
     * @dimforge/rapier3d-compat（内嵌 wasm，需要先 await init()）。
     * 两种入口共用同一份 PhysicsWorld 代码。
     */
    const compatibleInit = Reflect.get(RAPIER as unknown as object, 'init');
    if (typeof compatibleInit === 'function') {
      await (compatibleInit as () => Promise<void>).call(RAPIER);
    }
    const world = new RAPIER.World({ x: 0, y: -19.6, z: 0 });
    // 物理积分步长与游戏侧固定步一致（规范 §5：两边 dt 统一，防高速位移脉冲）
    world.timestep = GameConfig.sim.fixedDt;
    return new PhysicsWorld(world);
  }

  private buildStaticLevel(): void {
    for (const box of LEVEL_BOXES) {
      /// 梯子（climb:true）与玻璃（visual:true）是纯视觉 ——
      /// 攀爬由 PlayerMotor 状态机驱动；给它们做碰撞等于在洞口
      /// 立一根"顶头的栏杆"、在窗洞糊一面"看不见的墙"
      /// （上一版楼梯"碰撞体积太大、必须跳"的观感正是这么来的）。
      if (box.climb || box.visual) continue;
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(box.x, box.y, box.z),
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(box.hx, box.hy, box.hz)
          .setCollisionGroups(GROUPS_WORLD)
          .setFriction(0.8),
        body,
      );
    }

    // 地面：与渲染同源的 trimesh 地形（小山丘能真的走上去）
    const ground = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0, 0),
    );
    const tm = buildGroundTrimesh();
    const groundCollider = this.world.createCollider(
      RAPIER.ColliderDesc.trimesh(tm.verts, tm.indices)
        .setCollisionGroups(GROUPS_WORLD)
        .setFriction(0.9),
      ground,
    );
    this.groundColliderHandle = groundCollider.handle;

    /**
     * 隐形边界（四面 20m 高薄盒，仅碰撞、无渲染）。
     *
     * 用户要求拆掉围墙。墙是视觉元素，但场地外 trimesh 没有地面，
     * 走出去会坠入虚空 —— 所以围合职责移到**物理层**：
     * 视觉无墙、身体有墙。内侧贴 ±HALF，与地形压平带边缘重合。
     */
    const half = ARENA_SIZE / 2;
    const edgeWalls: Array<[number, number, number, number]> = [
      // x, z, hx, hz
      [0, -half - 0.25, half + 0.5, 0.25],
      [0, half + 0.25, half + 0.5, 0.25],
      [-half - 0.25, 0, 0.25, half + 0.5],
      [half + 0.25, 0, 0.25, half + 0.5],
    ];
    for (const [x, z, hx, hz] of edgeWalls) {
      const b = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(x, 10, z),
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, 10, hz).setCollisionGroups(GROUPS_WORLD),
        b,
      );
    }

    this.buildTreeColliders();
  }

  /**
   * 门扇碰撞体（运动学位置驱动，**每樘双开门两扇各一个**）。
   *
   * ## 为什么不用固定刚体
   *
   * 固定刚体一旦创建就焊死，开门只是"视觉转了、碰撞还在原地" ——
   * 玩家会撞在一扇已经打开的门板原位上的空气墙。运动学刚体可以
   * 由 `setDoorPose` 逐帧写入姿态，Rapier 负责把新姿态当作"不可阻挡
   * 的移动体"处理，玩家会被门板推开而不是穿过去。
   *
   * ## 为什么碰撞体比视觉薄一点
   *
   * 碰撞半厚取 `DOOR_THICKNESS/2`（4.5cm）。加厚会让门板在门洞里
   * 与门套（墙洞侧壁）互相啃住 —— 开门瞬间门板转角处的 AABB
   * 扫过墙垛，角色控制器会把它当成"门被墙卡死"，玩家推不开。
   */
  private buildDoorColliders(): void {
    for (const d of DOORS) {
      for (const leaf of [0, 1] as const) {
        const pose = doorLeafPose(d, leaf, 0);
        const body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.kinematicPositionBased()
            .setTranslation(pose.x, d.baseY + d.height / 2, pose.z)
            .setRotation(yawQuat(pose.yaw)),
        );
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(
            d.width / 4, d.height / 2, DOOR_THICKNESS / 2,
          )
            .setCollisionGroups(GROUPS_WORLD)
            .setFriction(0.5),
          body,
        );
        this.doorBodies.push(body);
      }
    }
  }

  /**
   * 写入第 index 樘门、第 leaf 扇的姿态（下一次 `world.step` 生效）。
   * DoorSystem 在动画帧里调用；视觉与碰撞由同一个 pose 驱动。
   */
  setDoorPose(
    index: number,
    leaf: 0 | 1,
    x: number, y: number, z: number, yaw: number,
  ): void {
    const body = this.doorBodies[index * 2 + leaf];
    if (!body) return;
    body.setNextKinematicTranslation({ x, y, z });
    body.setNextKinematicRotation(yawQuat(yaw));
  }

  /**
   * 树干碰撞。
   *
   * ## 为什么用圆柱而不是 AABB
   *
   * 绕树走一圈时，方形碰撞体在四个角会让角色"卡一下"——
   * 因为角色控制器求解的是最近点，方角处的法线会突然从 +x 跳到 +x+z，
   * 玩家感觉像被绊了一下。圆柱的径向法线是连续的，绕圈顺滑。
   *
   * Rapier 的 `cylinder(halfHeight, radius)` 是 y 轴圆柱，正好对上树干。
   *
   * ## 为什么只挡树干、不挡树冠
   *
   * 树冠半径 1.5~2.5m、离地 2.3m 起。若按树冠做碰撞，
   * 玩家会在离树干 2 米的地方被空气墙挡住 —— 手感极差。
   * 真实世界里人也只是被树干挡。所以碰撞半径用 `trunkR`（0.2~0.45m）。
   *
   * ## 为什么碰撞体高度取 3m
   *
   * 不需要跟树一样高。角色胶囊中心约 y=1.1，向上摸到 3m 已经
   * 覆盖了跳跃最高点（约 1.6m）。再高纯属浪费 broadphase 的 AABB 体积。
   */
  private buildTreeColliders(): void {
    for (const t of TREES) {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(t.x, t.y + 1.5, t.z),
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.cylinder(1.5, t.trunkR)
          .setCollisionGroups(GROUPS_WORLD)
          .setFriction(0.7),
        body,
      );
    }
  }

  private spawnPlayer(): void {
    // 运动学位置驱动：位移由 PlayerMotor 计算意图，控制器求解碰撞后写回
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        PLAYER_SPAWN.x,
        PLAYER_SPAWN.y + PLAYER_HALF_HEIGHT + PLAYER_RADIUS,
        PLAYER_SPAWN.z,
      ),
    );
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(PLAYER_HALF_HEIGHT, PLAYER_RADIUS)
        .setCollisionGroups(GROUPS_PLAYER),
      body,
    );
    this.playerBody = body;
    this.playerCollider = collider;
  }

  /**
   * 步进玩家：给定本帧期望位移（米），由角色控制器求解碰撞后写回位置。
   * 返回值与中间向量全部复用同一批对象——160Hz 下每帧多次调用，
   * 逐帧新建 {x,y,z} 会产生大量短命对象，触发 GC 微停顿（表现为"突然停一下"）。
   *
   * 同时输出本次碰撞的主法线（若无碰撞则为零向量），供 PlayerMotor 做
   * "速度沿墙投影"——这是贴墙滑行不抖的关键（见 PlayerMotor 注释）。
   */
  private readonly tmpDesired = { x: 0, y: 0, z: 0 };
  private readonly tmpMoveResult = {
    dx: 0,
    dy: 0,
    dz: 0,
    grounded: true,
    /** 碰撞法线（水平面内），无碰撞时为 (0,0) */
    nx: 0,
    nz: 0,
    /** 是否发生碰撞 */
    hit: false,
  };
  private readonly tmpPos = { x: 0, y: 0, z: 0 };

  movePlayer(desired: { x: number; y: number; z: number }): typeof this.tmpMoveResult {
    const out = this.tmpMoveResult;
    out.hit = false;
    out.nx = 0;
    out.nz = 0;
    if (!this.playerBody || !this.playerCollider) {
      out.dx = out.dy = out.dz = 0;
      out.grounded = true;
      return out;
    }
    this.tmpDesired.x = desired.x;
    this.tmpDesired.y = desired.y;
    this.tmpDesired.z = desired.z;
    this.controller.computeColliderMovement(
      this.playerCollider,
      this.tmpDesired,
      undefined,
      GROUPS_MOVEMENT_QUERY,
    );
    const moved = this.controller.computedMovement();
    out.dx = moved.x;
    out.dy = moved.y;
    out.dz = moved.z;
    out.grounded = this.controller.computedGrounded();

    // 收集水平方向的碰撞法线：取最"正面"的一次（法线越接近运动反方向越优先）
    //
    // 关键过滤条件（曾导致大面积卡顿，勿改回 lenSq 判断）：
    // 角色控制器的碰撞列表里会混入**地面接触**。平地上的地面法线并不是理想的
    // (0,1,0)，实测会出现 (-0.353, 0.309, 0.883) 这类带明显水平分量的斜法线
    // ——水平分量平方和高达 0.90。若只判断「水平分量是否接近 0」，这些地面法线
    // 会被整片当成"撞墙"，PlayerMotor 随即把速度投影到该法线上，
    // 表现为：vz 被莫名削减、凭空生成 vx（角色横向漂移）、单帧位移塌陷到 0。
    // 正确判据是「法线是否基本朝上/朝下」：竖直分量接近 ±1 的一律视为地面接触。
    const n = this.controller.numComputedCollisions();
    let bestDot = -Infinity;
    for (let i = 0; i < n; i++) {
      const col = this.controller.computedCollision(i); // 复用内部对象，勿持有
      if (!col) continue;
      const n1 = col.normal1;
      // 地面/天花板接触：|ny| 接近 1，不参与滑行计算
      if (Math.abs(n1.y) > 0.7) continue;
      const lenSq = n1.x * n1.x + n1.z * n1.z;
      if (lenSq < 1e-6) continue;
      // 法线与期望位移反方向的吻合度
      const dot = -(n1.x * desired.x + n1.z * desired.z);
      if (dot > bestDot) {
        bestDot = dot;
        const invLen = 1 / Math.sqrt(lenSq);
        out.nx = n1.x * invLen;
        out.nz = n1.z * invLen;
        out.hit = true;
      }
    }

    const pos = this.playerBody.translation();
    this.tmpPos.x = pos.x + moved.x;
    this.tmpPos.y = pos.y + moved.y;
    this.tmpPos.z = pos.z + moved.z;
    this.playerBody.setNextKinematicTranslation(this.tmpPos);
    // 运动学位置刚体必须 step() 后 setNextKinematicTranslation 才真正生效；
    // 每子步立即推进，保证多子步累积的位移不被覆盖（否则只有最后一个子步生效、
    // 位移偏小甚至为 0，表现为"停顿一下"）。
    this.world.step();
    return out;
  }

  /** 玩家胶囊中心位置（复用缓冲，调用方须立即消费）。 */
  playerPosition(): { x: number; y: number; z: number } {
    const t = this.playerBody?.translation();
    if (t) {
      this.tmpPos.x = t.x;
      this.tmpPos.y = t.y;
      this.tmpPos.z = t.z;
      return this.tmpPos;
    }
    this.tmpPos.x = PLAYER_SPAWN.x;
    this.tmpPos.y = 1;
    this.tmpPos.z = PLAYER_SPAWN.z;
    return this.tmpPos;
  }

  /**
   * 直接放置玩家（不经碰撞求解）。
   *
   * 两处使用：
   * - 攀爬：梯子上没有任何碰撞体，走 computeColliderMovement
   *   是浪费；而且出梯那一步必须穿进楼板厚度范围（脚从板下沿
   *   走到板顶面），碰撞求解器会把它当成"穿墙"截停。
   * - 开发工具的落位（probe-climb 把玩家放到指定楼层起点）。
   */
  teleportPlayer(x: number, y: number, z: number): void {
    if (!this.playerBody) return;
    /// 用 setTranslation（即时生效）而不是 setNextKinematicTranslation
    /// （要等 step 才写入）—— 攀爬同帧内还要读回位置算眼睛高度，
    /// 慢一帧会导致相机比人低/高 0.04m 一闪。
    this.playerBody.setTranslation({ x, y, z }, true);
  }

  resetPlayer(): void {
    if (!this.playerBody) return;
    this.playerBody.setTranslation(
      { x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y + PLAYER_HALF_HEIGHT + PLAYER_RADIUS, z: PLAYER_SPAWN.z },
      true,
    );
  }

  /**
   * 运行时追加一个静态盒体碰撞（街边椅子等小道具用）。
   *
   * 为什么不塞进 LEVEL_BOXES：那份表也是**树木撒点的净空判据**，
   * 中途加道具会让整片森林的接受/拒绝序列重排，已验收的构图全废。
   * 小道具只需要"挡住人"，不需要参与布局生成。
   */
  addStaticBox(x: number, y: number, z: number, hx: number, hy: number, hz: number): void {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setCollisionGroups(GROUPS_WORLD)
        .setFriction(0.8),
      body,
    );
  }

  /**
   * 世界射线查询（探针 / 验收工具通用）。
   *
   * ## 为什么不用 Three.Raycaster
   *
   * 视觉网格有上万个实例（树、草、雨），Raycaster 会对它们逐个求交；
   * 而 Rapier 的 broadphase 已经把静态盒体/地形整理成查询结构。
   * 更重要的是**规则必须一致**：玩家身体走 Rapier 碰撞求解，
   * 射线也必须用同一批碰撞体判定遮挡，否则会出现"看得见却穿过去"
   * 或"贴墙能打穿墙外目标"。
   *
   * 过滤层 GROUPS_PLAYER_RAY 只含 WORLD —— 射线从眼睛出发，
   * 玩家自己的胶囊不会挡住自己。
   *
   * 返回复用对象，调用方须立即拷贝所需字段（下一次查询会覆盖）。
   */
  raycast(
    origin: { x: number; y: number; z: number },
    dir: { x: number; y: number; z: number },
    maxDistance: number,
  ): RayHit | null {
    const ray = this.queryRay;
    ray.origin.x = origin.x; ray.origin.y = origin.y; ray.origin.z = origin.z;
    ray.dir.x = dir.x; ray.dir.y = dir.y; ray.dir.z = dir.z;
    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDistance,
      true,
      undefined,
      GROUPS_PLAYER_RAY,
    );
    if (!hit) return null;
    const out = this.rayHitOut;
    const t = hit.timeOfImpact;
    out.x = origin.x + dir.x * t;
    out.y = origin.y + dir.y * t;
    out.z = origin.z + dir.z * t;
    out.nx = hit.normal.x; out.ny = hit.normal.y; out.nz = hit.normal.z;
    out.distance = t;
    out.colliderHandle = hit.collider.handle;
    out.ground = hit.collider.handle === this.groundColliderHandle;
    return out;
  }

  /** 射线查询的过滤层引用（供探针/验收脚本复用同一分层）。 */
  static readonly MOVEMENT_QUERY_GROUPS = GROUPS_MOVEMENT_QUERY;
  static readonly LAYER = Layers;

  /** 注意：世界步进由 movePlayer 内部随每个运动子步完成，
   *  不要在外部再调 world.step()，否则会双重积分导致位移跳变。 */

  dispose(): void {
    this.world.removeCharacterController(this.controller);
    this.playerCollider = null;
    this.playerBody = null;
    this.world.free();
  }
}
