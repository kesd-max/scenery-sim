/**
 * 路灯（路侧灯柱 + 夜间点光源）。
 *
 * ## 为什么单独一个运行时模块
 *
 * 路灯的杆/臂/灯罩是**圆柱与细杆**，不是 LEVEL_BOXES 里的盒体；
 * 它还要在黄昏时点亮、在夜里投出真实的光池。把灯柱塞进建筑材质
 * 体系会得到"一根方盒子路灯"，而逐盏建 Group 又会把 draw call
 * 从 2 次推到几十次 —— 所以这里沿用树木/藤蔓的做法：
 * 单位灯柱 + InstancedMesh，全场景 2 次 draw call（杆 + 灯罩）。
 *
 * ## 位置
 *
 * 沿南北主街与东西路的路肩摆放，灯臂伸向路面。候选点在构建时
 * 会做两道净空检查：
 * - 不落进建筑墙体盒（LEVEL_BOXES，排除屋面/纯装饰）；
 * - 离树干中心 ≥1.8m，避免灯柱插在行道树里。
 *
 * ## 照明
 *
 * 灯罩走自发光（`emissiveIntensity` 随黄昏因子 0→1），负责"看得见"；
 * 只有主街上的少数几盏额外挂了真实 PointLight，负责地面上的光池。
 * 全场景十几盏 PointLight 的着色开销不划算，而玩家活动最密的就是
 * 主街中段 —— 把真实光源集中在那里，远处用自发光交代。
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LEVEL_BOXES, TREES, terrainHeight } from '../infrastructure/data/levelLayout';

interface LampDef {
  x: number;
  z: number;
  /** 灯臂朝向（局部 +X 旋转到此角度） */
  yaw: number;
  /** 是否挂真实 PointLight */
  light: boolean;
}

/** 灯柱总高（米） */
const POLE_H = 4.1;
/** 灯臂长度 */
const ARM_LEN = 0.62;
/** 灯罩中心离地高度 */
const HEAD_Y = 3.92;

function buildUnitPole(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, x: number, y: number, z = 0) => {
    g.translate(x, y, z);
    parts.push(g);
  };
  /// 底座 + 杆
  add(new THREE.CylinderGeometry(0.15, 0.19, 0.26, 8), 0, 0.13);
  add(new THREE.CylinderGeometry(0.048, 0.072, POLE_H, 8), 0, POLE_H / 2 + 0.2);
  /// 杆顶装饰环
  add(new THREE.CylinderGeometry(0.085, 0.085, 0.07, 8), 0, POLE_H + 0.16);
  /// 横臂（朝 +X）
  add(new THREE.BoxGeometry(ARM_LEN, 0.052, 0.052), ARM_LEN / 2, POLE_H + 0.06);
  /// 灯罩挂点（短竖杆）
  add(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 6), ARM_LEN, POLE_H - 0.01);
  /// 灯罩顶盖（深色）
  add(new THREE.CylinderGeometry(0.02, 0.17, 0.10, 6), ARM_LEN, HEAD_Y + 0.18);
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('StreetLampField: 灯柱几何合并失败');
  return merged;
}

function buildUnitHead(): THREE.BufferGeometry {
  /// 六棱灯罩：上窄下宽，像一只玻璃灯笼
  const g = new THREE.CylinderGeometry(0.105, 0.145, 0.30, 6);
  g.translate(ARM_LEN, HEAD_Y, 0);
  return g;
}

/** 候选灯位：先摆一圈，再按建筑/树木净空过滤。 */
function buildCandidates(): LampDef[] {
  const out: LampDef[] = [];

  /// 南北主街：x = ±4.55（路面半宽 3.5 之外），灯臂朝路心
  const westZ = [-38, -18, 4, 26, 40];
  const eastZ = [-37, -19, -2, 26, 38];
  for (const z of westZ) out.push({ x: -4.55, z, yaw: 0, light: z === 26 || z === 4 });
  for (const z of eastZ) out.push({ x: 4.55, z, yaw: Math.PI, light: z === 26 || z === -2 });

  /// 东西路：北侧 z=8.4（臂朝 +Z），南侧 z=15.6（臂朝 -Z）
  for (const x of [-28, 24, 40]) out.push({ x, z: 8.4, yaw: -Math.PI / 2, light: x === 24 });
  for (const x of [-28, 28]) out.push({ x, z: 15.6, yaw: Math.PI / 2, light: false });

  return out;
}

function insideBuilding(x: number, z: number): boolean {
  for (const b of LEVEL_BOXES) {
    if (b.visual) continue;
    if (b.kind !== 'building') continue;
    if (b.variant === 'roof') continue;
    if (Math.abs(x - b.x) < b.hx + 0.45 && Math.abs(z - b.z) < b.hz + 0.45) return true;
  }
  return false;
}

function nearTree(x: number, z: number): boolean {
  for (const t of TREES) {
    if (Math.hypot(t.x - x, t.z - z) < 1.8) return true;
  }
  return false;
}

export class StreetLampField {
  readonly root = new THREE.Group();
  private readonly poleGeo: THREE.BufferGeometry;
  private readonly headGeo: THREE.BufferGeometry;
  private readonly poleMat: THREE.MeshStandardMaterial;
  private readonly headMat: THREE.MeshStandardMaterial;
  private readonly lamps: LampDef[] = [];
  private readonly lights: THREE.PointLight[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor() {
    this.root.name = 'street-lamps';
    this.poleGeo = buildUnitPole();
    this.headGeo = buildUnitHead();
    this.disposables.push(this.poleGeo, this.headGeo);

    this.poleMat = new THREE.MeshStandardMaterial({
      color: 0x24282b,
      roughness: 0.62,
      metalness: 0.55,
    });
    this.headMat = new THREE.MeshStandardMaterial({
      color: 0x3a332a,
      roughness: 0.38,
      metalness: 0.2,
      emissive: 0xffb466,
      emissiveIntensity: 0,
    });
    this.disposables.push(this.poleMat, this.headMat);

    this.lamps = buildCandidates().filter((l) => !insideBuilding(l.x, l.z) && !nearTree(l.x, l.z));

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3(1, 1, 1);

    const poles = new THREE.InstancedMesh(this.poleGeo, this.poleMat, this.lamps.length);
    poles.name = 'street-lamp-poles';
    poles.castShadow = true;
    poles.receiveShadow = true;
    const heads = new THREE.InstancedMesh(this.headGeo, this.headMat, this.lamps.length);
    heads.name = 'street-lamp-heads';

    this.lamps.forEach((l, i) => {
      const y = terrainHeight(l.x, l.z);
      pos.set(l.x, y, l.z);
      q.setFromAxisAngle(up, l.yaw);
      m.compose(pos, q, scl);
      poles.setMatrixAt(i, m);
      heads.setMatrixAt(i, m);

      if (l.light) {
        const head = new THREE.Vector3(ARM_LEN, HEAD_Y, 0)
          .applyAxisAngle(up, l.yaw)
          .add(new THREE.Vector3(l.x, y, l.z));
        const light = new THREE.PointLight(0xffb066, 0, 20, 2);
        light.position.copy(head);
        light.castShadow = false;
        this.root.add(light);
        this.lights.push(light);
      }
    });
    poles.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;

    this.root.add(poles, heads);
    // 生成后统计（诊断/验收用）
  }

  get count(): number {
    return this.lamps.length;
  }

  get lightCount(): number {
    return this.lights.length;
  }

  /**
   * 黄昏因子 0~1：灯罩自发光与真实光池一起亮起。
   * 与 SceneManager 的门头灯同一份 evening 值，避免"门灯亮、路灯不亮"。
   */
  setNight(evening: number): void {
    const k = Math.min(1, Math.max(0, evening));
    this.headMat.emissiveIntensity = 3.8 * k;
    for (const light of this.lights) {
      /// 22 cd（原 18）：光池更亮，与增强后的泛光/环境对比匹配
      light.intensity = 22 * k;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.lamps.length = 0;
    this.lights.length = 0;
  }
}
