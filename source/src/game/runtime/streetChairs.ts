/**
 * 街边长椅（用户："在街道两边放几个椅子，并加动作" → "椅子是长椅"）。
 *
 * ## 为什么是程序化长椅
 *
 * 工程约定是"地图用程序化几何、外部模型必须登记授权"（见
 * assetManifest）。几张长椅用一个合并几何 + InstancedMesh 就够了：
 * 1 次 draw call、零下载、风格与村口的木栏/井台一致；
 * 换成网上的 GLB 反而要处理缩放、朝向、材质与授权登记。
 *
 * ## 给了什么"动作"
 *
 * - 走近长椅：HUD 出现「E 坐下」；按 E 坐下，再按 E 起身；
 * - 坐下时：人物（模型/物理）不动、相机可自由转视角，
 *   第三人称模型切到"长椅坐姿"（见 PlayerModel.applyBenchPose）；
 * - 长椅本身有静态碰撞体，走路不会穿过去（PhysicsWorld.addStaticBox）。
 *
 * 坐下状态由 Game 统一驱动：本类只提供锚点（眼睛位置 + 朝向）与
 * 交互仲裁，不直接改相机 —— 相机仍由 PlayerController 独占写入。
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { terrainHeight } from '../infrastructure/data/levelLayout';
import type { PhysicsWorld } from '../infrastructure/physics/PhysicsWorld';

/** 椅面高度（米） */
const SEAT_H = 0.45;
/** 坐下时眼睛离椅面的高度（米）。站立眼高约 2.0，坐下 ~1.07 是合理落差 */
const EYE_ABOVE_SEAT = 0.62;
/** 可交互距离（米）：从胶囊位置到长椅中心的水平距离 */
const SIT_RANGE = 2.4;
/** 长椅总长（米，沿街方向） */
const BENCH_LEN = 1.7;

interface BenchDef {
  x: number;
  z: number;
  /** 长椅正面朝向（局部 +Z 绕 Y 旋转后的角度）。长椅面朝马路。 */
  yaw: number;
}

/**
 * 长椅位置：主街两侧的草肩上（x=±5.15，在路灯 x=±4.55 与行道树 x=±6.3 之间）。
 *
 * 面向路心：西侧 front=+X（yaw=π/2），东侧 front=-X（yaw=-π/2）。
 * 长椅长边沿街（局部 X 轴旋转后正好落到 Z 方向），每侧 4 张，
 * 避开路灯（z≈26）与行道树干；yaw 上给 ±0.05 的抖动，别像站岗一样齐。
 *
 * 用户反馈"椅子不要在路上"：东西路横穿 z=9..15，之前 z=11.5 / 13.0
 * 的两张正好压在路面上。现在全部挪到 z≥17 或 z≥37 的草肩，
 * 离路缘留出净空（东西路北缘 z=15 以上 2m+）。
 */
const BENCHES: readonly BenchDef[] = [
  /// 村口附近（出生点前方，第一眼就能看到）
  { x: -5.15, z: 28.0, yaw: Math.PI / 2 + 0.03 },
  { x: 5.15, z: 28.5, yaw: -Math.PI / 2 - 0.03 },
  { x: -5.15, z: 22.5, yaw: Math.PI / 2 + 0.02 },
  { x: -5.15, z: 17.0, yaw: Math.PI / 2 - 0.03 },
  { x: -5.15, z: 37.0, yaw: Math.PI / 2 + 0.04 },
  { x: 5.15, z: 24.0, yaw: -Math.PI / 2 - 0.02 },
  { x: 5.15, z: 18.5, yaw: -Math.PI / 2 + 0.03 },
  { x: 5.15, z: 37.5, yaw: -Math.PI / 2 - 0.04 },
];

/**
 * 单位长椅：四条腿 + 三条座板 + 两片靠背 + 两根靠背立柱。
 *
 * 局部坐标：原点在**地面**，正面朝 +Z（靠背在 -Z 一侧），
 * 长边沿 X（宽 1.7m）。所有零件都是盒体，merge 后一个 draw call。
 */
function buildUnitBench(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number) => {
    g.translate(x, y, z);
    parts.push(g);
  };

  /// 四条腿：两端各一对（前后）
  for (const lx of [-BENCH_LEN / 2 + 0.09, BENCH_LEN / 2 - 0.09]) {
    for (const lz of [-0.16, 0.16]) {
      add(new THREE.BoxGeometry(0.06, SEAT_H, 0.06), lx, SEAT_H / 2, lz);
    }
  }
  /// 座面：三条木板（留缝，坐下去有"木条长椅"的观感）
  for (const sz of [-0.14, 0, 0.14]) {
    add(new THREE.BoxGeometry(BENCH_LEN, 0.045, 0.115), 0, SEAT_H, sz);
  }
  /// 靠背立柱：两端各一根，略向后仰的一点点由靠板厚度表达
  for (const lx of [-BENCH_LEN / 2 + 0.09, BENCH_LEN / 2 - 0.09]) {
    add(new THREE.BoxGeometry(0.06, 0.5, 0.06), lx, SEAT_H + 0.25, -0.2);
  }
  /// 靠背两条横板
  add(new THREE.BoxGeometry(BENCH_LEN - 0.06, 0.09, 0.035), 0, SEAT_H + 0.4, -0.2);
  add(new THREE.BoxGeometry(BENCH_LEN - 0.06, 0.07, 0.035), 0, SEAT_H + 0.23, -0.2);

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('StreetChairField: 长椅几何合并失败');
  return merged;
}

export class StreetChairField {
  readonly root = new THREE.Group();
  private readonly geo: THREE.BufferGeometry;
  private readonly mat: THREE.MeshStandardMaterial;
  private readonly benches = BENCHES;
  /** 每张长椅的地面高度（构建时求值一次） */
  private readonly groundY: number[] = [];
  /** 当前坐着的长椅索引（-1 = 未坐） */
  private seatedIndex = -1;

  constructor(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    /** 当前玩家脚底位置；未开局为 null */
    private readonly playerPos: () => { x: number; y: number; z: number } | null,
  ) {
    this.root.name = 'street-benches';
    this.geo = buildUnitBench();
    this.mat = new THREE.MeshStandardMaterial({
      /// 风化原木：偏灰的暖棕，与村舍木栏/井台同一族
      color: 0x8a6f52,
      roughness: 0.85,
      metalness: 0,
    });

    const mesh = new THREE.InstancedMesh(this.geo, this.mat, this.benches.length);
    mesh.name = 'street-bench-instances';
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3(1, 1, 1);

    this.benches.forEach((c, i) => {
      const y = terrainHeight(c.x, c.z);
      this.groundY[i] = y;
      pos.set(c.x, y, c.z);
      q.setFromAxisAngle(up, c.yaw);
      m.compose(pos, q, scl);
      mesh.setMatrixAt(i, m);

      /// 碰撞体：座面以下到靠背顶。长椅朝向 ±90°，长边落在 Z 方向
      physics.addStaticBox(c.x, y + 0.5, c.z, 0.24, 0.5, BENCH_LEN / 2);
    });
    mesh.instanceMatrix.needsUpdate = true;
    this.root.add(mesh);
    scene.add(this.root);
  }

  /**
   * 最近的长椅索引（-1 = 不在交互范围内）。
   * 只按**水平距离**判定：坐长椅不要求面朝它，路过按 E 就能坐。
   */
  private nearestIndex(): number {
    const p = this.playerPos();
    if (!p) return -1;
    let best = -1;
    let bestD = SIT_RANGE;
    for (let i = 0; i < this.benches.length; i++) {
      const c = this.benches[i];
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  /**
   * E 键交互：坐着就起身，站在长椅旁就坐下。
   * @returns true = 这次 E 已被长椅消费（Game 不再把它当梯子/其它交互）
   */
  tryUse(): boolean {
    if (this.seatedIndex >= 0) {
      this.stand();
      return true;
    }
    const i = this.nearestIndex();
    if (i < 0) return false;
    this.seatedIndex = i;
    return true;
  }

  stand(): void {
    this.seatedIndex = -1;
  }

  get seated(): boolean {
    return this.seatedIndex >= 0;
  }

  /**
   * 当前坐姿锚点（眼睛位置 / 相机朝向 / 模型脚底位置）。
   *
   * 相机 yaw 与长椅正面方向差 π：本工程相机前向是 `(-sin yaw, -cos yaw)`，
   * 而长椅局部 +Z 经 yaw 旋转后是 `(sin yaw, cos yaw)` —— 两者反向，
   * 所以坐下时相机 yaw = 长椅 yaw + π，视线正好从靠背朝马路面出去。
   */
  get anchor(): {
    eye: { x: number; y: number; z: number };
    yaw: number;
    ground: { x: number; y: number; z: number };
  } | null {
    if (this.seatedIndex < 0) return null;
    const c = this.benches[this.seatedIndex];
    const gy = this.groundY[this.seatedIndex];
    const fx = Math.sin(c.yaw);
    const fz = Math.cos(c.yaw);
    return {
      /// 眼睛略往前（座面中心偏 6cm），避免镜头贴在靠背上
      eye: { x: c.x + fx * 0.06, y: gy + SEAT_H + EYE_ABOVE_SEAT, z: c.z + fz * 0.06 },
      yaw: c.yaw + Math.PI,
      /// 第三人称模型坐位：长椅中心、地面高度
      ground: { x: c.x, y: gy, z: c.z },
    };
  }

  /** HUD 提示：'sit' = 可坐下；'stand' = 已坐下可起身；null = 不在长椅旁 */
  get prompt(): 'sit' | 'stand' | null {
    if (this.seatedIndex >= 0) return 'stand';
    return this.nearestIndex() >= 0 ? 'sit' : null;
  }

  /** 诊断（探针/截图断言用） */
  get info(): {
    count: number;
    seated: boolean;
    benches: Array<{ x: number; z: number; yaw: number }>;
  } {
    return {
      count: this.benches.length,
      seated: this.seatedIndex >= 0,
      benches: this.benches.map((c) => ({ x: c.x, z: c.z, yaw: c.yaw })),
    };
  }

  /** 调试：直接坐到第 i 张长椅（验收脚本用，跳过走近判定） */
  sitAt(i: number): boolean {
    if (i < 0 || i >= this.benches.length) return false;
    this.seatedIndex = i;
    return true;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}
