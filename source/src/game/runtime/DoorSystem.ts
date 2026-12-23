import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  DOORS,
  DOOR_THICKNESS,
  doorLeafPose,
  doorPanelPose,
  type DoorOpening,
} from '../infrastructure/data/levelLayout';
import type { PhysicsWorld } from '../infrastructure/physics/PhysicsWorld';

/**
 * DoorSystem（Runtime 层）：可交互的门。
 *
 * 数据（门洞位置/尺寸/开向）全部来自 `levelLayout.DOORS` ——
 * 视觉层在这里，碰撞层在 PhysicsWorld 的运动学刚体，两边都从
 * `doorLeafPose` 取姿态，**不存在第二份布局**。
 *
 * ## 为什么用两个 InstancedMesh，而不是每樘门一个 Group
 *
 * 28 樘双开门 × 2 扇 × （木框 + 玻璃）= 112 个 Mesh，光是这些门
 * 就顶得上半个场景的 draw call。把"单位门板"烘成两份几何
 * （木框 / 玻璃），每扇门只写一个实例矩阵
 * `T(合页) · R(yaw) · S(半洞宽,高,1)`，于是全部门只有 2 次 draw call，
 * 开门动画也只是每帧重写 56 个矩阵。
 *
 * 单位几何按**比例**设计（下部实心裙板 0~30%、玻璃 38~91%），
 * 非均匀缩放到任意门洞尺寸后，框料会按门高加粗 —— 对 3.8m 的
 * 仓库大门反而正好是"厚重木门"的观感。
 */

/** 交互半径（米）：门洞中心到玩家的水平距离。 */
const INTERACT_RADIUS = 2.6;
/** 开门/关门时长（秒）。太快像弹簧，太慢挡路。 */
const SWING_SECONDS = 0.55;

const UP = new THREE.Vector3(0, 1, 0);

interface DoorState {
  def: DoorOpening;
  /** 0=关，1=开（原始进度，姿态用 smoothstep 缓动） */
  t: number;
  target: 0 | 1;
}

function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

/** 单位门板（x/y ∈ [0,1]，z 为真实厚度）。 */
function buildUnitWood(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const T = DOOR_THICKNESS;
  const push = (x: number, y: number, sx: number, sy: number, sz = T) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    g.translate(x, y, 0);
    parts.push(g);
  };
  /// 两侧边梃 + 顶梁
  push(0.04, 0.5, 0.08, 1.0);
  push(0.96, 0.5, 0.08, 1.0);
  push(0.5, 0.955, 1.0, 0.09);
  /// 下部实心裙板 + 中横档
  push(0.5, 0.15, 1.0, 0.3);
  push(0.5, 0.35, 0.96, 0.06);
  /// 把手（双面凸出，转过门板看得到）
  push(0.9, 0.5, 0.035, 0.055, T + 0.1);
  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  if (!merged) throw new Error('DoorSystem: 门板几何合并失败');
  return merged;
}

/** 单位玻璃片：嵌在 38%~91% 高度之间。 */
function buildUnitGlass(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(0.84, 0.53);
  g.translate(0.5, 0.645, 0);
  return g;
}

export class DoorSystem {
  private readonly root = new THREE.Group();
  private readonly states: DoorState[] = [];
  private readonly wood: THREE.InstancedMesh;
  private readonly glass: THREE.InstancedMesh;
  private readonly woodGeo: THREE.BufferGeometry;
  private readonly glassGeo: THREE.BufferGeometry;
  private readonly woodMat: THREE.MeshStandardMaterial;
  private readonly glassMat: THREE.MeshStandardMaterial;

  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();

  /** 最近可交互门的索引（-1 = 不在任何门前） */
  private nearestIndex = -1;

  constructor(
    scene: THREE.Scene,
    private readonly physics: PhysicsWorld,
  ) {
    this.root.name = 'doors';
    this.woodGeo = buildUnitWood();
    this.glassGeo = buildUnitGlass();
    this.woodMat = new THREE.MeshStandardMaterial({
      color: 0x5d4934,
      roughness: 0.72,
      metalness: 0.02,
    });
    this.glassMat = new THREE.MeshStandardMaterial({
      color: 0xbfd8e2,
      roughness: 0.06,
      metalness: 0,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
      envMapIntensity: 1.3,
    });

    /**
     * 双开门：每樘两个门扇，所以实例数是门洞数的两倍。
     * 两个门扇共用同一份单位几何、同一套材质 —— draw call 仍是 2 次。
     */
    const count = DOORS.length * 2;
    this.wood = new THREE.InstancedMesh(this.woodGeo, this.woodMat, count);
    this.glass = new THREE.InstancedMesh(this.glassGeo, this.glassMat, count);
    for (const mesh of [this.wood, this.glass]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      /// 实例矩阵逐帧变化，包围球不再可信，直接跳过视锥剔除（28 个实例）
      mesh.frustumCulled = false;
      this.root.add(mesh);
    }
    this.wood.castShadow = true;
    this.wood.receiveShadow = true;
    this.glass.castShadow = false;

    DOORS.forEach((def, i) => {
      this.states.push({ def, t: 0, target: 0 });
      this.apply(i);
    });
    scene.add(this.root);
  }

  get count(): number {
    return this.states.length;
  }

  /**
   * 当前交互提示（HUD 用）。
   * `open` 是**目标状态**而不是进度 —— 门刚点开 0.2s 时提示就应
   * 立刻变成"关门"，否则玩家会以为按键没生效而连点。
   */
  get prompt(): { near: boolean; open: boolean } | null {
    if (this.nearestIndex < 0) return null;
    return { near: true, open: this.states[this.nearestIndex].target === 1 };
  }

  /** 调试/验收：全部门的位置与开合状态。 */
  get debugList(): Array<{
    index: number;
    building: string;
    side: string;
    x: number;
    z: number;
    open: boolean;
  }> {
    return this.states.map((s, index) => ({
      index,
      building: s.def.building,
      side: s.def.side,
      x: s.def.hingeX,
      z: s.def.hingeZ,
      open: s.target === 1,
    }));
  }

  update(dt: number): void {
    const step = dt / SWING_SECONDS;
    for (let i = 0; i < this.states.length; i++) {
      const s = this.states[i];
      if (s.t === s.target) continue;
      s.t += (s.target > s.t ? 1 : -1) * step;
      s.t = Math.max(0, Math.min(1, s.t));
      this.apply(i);
    }
    this.nearestIndex = this.findNearest();
  }

  /**
   * E 键落地：切换最近一樘门。返回是否真的操作了门 ——
   * PlayerController 用这个返回值仲裁"E 是开门还是攀爬梯子"。
   */
  tryToggle(): boolean {
    const i = this.findNearest();
    this.nearestIndex = i;
    if (i < 0) return false;
    this.setOpen(i, this.states[i].target === 0);
    return true;
  }

  /** 直接设置开合（调试钩子/验收截图用）。instant = 跳过动画。 */
  setOpen(index: number, open: boolean, instant = false): void {
    const s = this.states[index];
    if (!s) return;
    s.target = open ? 1 : 0;
    if (instant) {
      s.t = s.target;
      this.apply(index);
    }
  }

  private findNearest(): number {
    if (this.states.length === 0) return -1;
    const p = this.physics.playerPosition();
    const px = p.x;
    const py = p.y;
    const pz = p.z;
    let best = -1;
    let bestD = INTERACT_RADIUS;
    for (let i = 0; i < this.states.length; i++) {
      const def = this.states[i].def;
      /// 只认同层的门：站在屋顶上不应该能开楼下的门
      if (Math.abs(py - (def.baseY + 1.0)) > 2.2) continue;
      const center = doorPanelPose(def, 0);
      const d = Math.hypot(center.x - px, center.z - pz);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  /** 把第 i 樘门当前进度写进两扇门的视觉矩阵与物理运动学刚体。 */
  private apply(i: number): void {
    const s = this.states[i];
    const def = s.def;
    const t = ease(s.t);
    for (const leaf of [0, 1] as const) {
      const pose = doorLeafPose(def, leaf, t);
      this.pos.set(pose.hingeX, def.baseY + 0.02, pose.hingeZ);
      this.quat.setFromAxisAngle(UP, pose.yaw);
      this.scale.set(pose.width, def.height, 1);
      this.matrix.compose(this.pos, this.quat, this.scale);

      const instance = i * 2 + leaf;
      this.wood.setMatrixAt(instance, this.matrix);
      this.glass.setMatrixAt(instance, this.matrix);
      this.physics.setDoorPose(
        i, leaf,
        pose.x, def.baseY + def.height / 2, pose.z, pose.yaw,
      );
    }
    this.wood.instanceMatrix.needsUpdate = true;
    this.glass.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.wood.dispose();
    this.glass.dispose();
    this.woodGeo.dispose();
    this.glassGeo.dispose();
    this.woodMat.dispose();
    this.glassMat.dispose();
    this.states.length = 0;
  }
}
