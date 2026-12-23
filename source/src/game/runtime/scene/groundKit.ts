import * as THREE from 'three';
import { ARENA_SIZE, ROAD_SEGMENTS, ROAD_LIFT, terrainHeight } from '../../infrastructure/data/levelLayout';
import { buildBackdrop } from '../shaders/terrainBackdrop';
import { applyGroundShader, type GroundShaderHandle } from '../shaders/groundShader';
import type { TrackFn } from './skySystem';

/**
 * 地面分区（GroundKit）：地形网格 + 程序化地面/路面材质 + 远景地形。
 *
 * 从 SceneManager.ts 拆出来的独立分区。产出两个着色器句柄
 * （groundSnow / roadSnow），交给 EnvironmentSystem 驱动
 * 积雪 / 湿润度 / 积水涟漪 —— 本模块不持有任何环境状态。
 */

export interface GroundBuild {
  groundSnow: GroundShaderHandle | null;
  roadSnow: GroundShaderHandle | null;
}

export function buildGround(scene: THREE.Scene, track: TrackFn): GroundBuild {
  const size = ARENA_SIZE;
  /**
   * 地面网格：按 0.94m 目标节点距分段 + 顶点按 terrainHeight 位移。
   *
   * 山丘（阶段 3.9）要求视觉地面与物理 trimesh（同一个 terrainHeight
   * 函数）逐点一致 —— 若地面仍是 4 顶点的大平面，物理层玩家走上 8m 的
   * 山而画面还是一片平地，属于最恶劣的"看到≠撞到"。
   *
   * 段数按 0.94m 反算：150→160、210→224（写死 160 在 210m 场地会让
   * 7m 波长的起伏只剩 5 个折点，轮廓开始看得出多边形）。
   *
   * PlaneGeometry 在局部 XY 平面、绕 X 转 −90° 后局部 (x,y,dz)
   * 映射为世界 (x, dz, −y) —— 位移写局部 z，采样用世界坐标
   * terrainHeight(x, −y)。
   */
  const seg = Math.round(size / 0.94);
  const groundGeo = track(new THREE.PlaneGeometry(size, size, seg, seg));
  {
    const pos = groundGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = -pos.getY(i);
      pos.setZ(i, terrainHeight(wx, wz));
    }
    pos.needsUpdate = true;
    groundGeo.computeVertexNormals();
  }
  /**
   * 地面：全程序化着色，不挂贴图（`applyGroundShader`：草地/泥土/岩石/
   * 落叶/苔藓五层按世界坐标噪声混合）。
   *
   * 为什么这条路比贴图好：
   * - 地面是 1K 贴图铺 8 米，72×72 横向重复 9 次，一眼能找出周期；
   *   程序化噪声没有周期。
   * - 贴图只有一张"草地"，做不出"草地→落叶→裸土→碎石"的过渡带。
   * - 不占下载体积，不占显存。
   *
   * 代价是片元着色变重（约 25 次噪声/像素），用 55~130m 的距离淡出控制。
   * 材质 color 保留为远景淡出时的兜底色（0x65774e，与程序化草地平均色接近，
   * 改程序化草地色必须重标这个值，否则中景会出现色相突变横带）。
   */
  const groundMat = track(
    new THREE.MeshStandardMaterial({ color: 0x65774e, roughness: 0.94, metalness: 0 }),
  );
  const groundSnow = applyGroundShader(groundMat, { fadeNear: 55, fadeFar: 130, hideIndoors: true });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  /**
   * 路面：按 ROAD_SEGMENTS 分段铺（含主路十字与办公街区环线）。
   *
   * 闪烁（z-fighting）的根因是两片路面在交汇处**完全共面重叠**。
   * 两处修正，缺一不可：
   *  1. 几何上按路网优先级切段，各段互不重叠（ROAD_SEGMENTS 的切分规则）。
   *  2. 材质开 polygonOffset 把路面往前推一点，即便与地面相距 1cm
   *     也不会在斜视时因深度精度不足而打架。
   *
   * 路面同样走程序化（`mode: 'road'`），彻底不挂贴图；
   * fadeNear/fadeFar 与地面同档，避免路和草在远处出现两套淡出节奏。
   */
  const roadMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x5c6058,
      roughness: 0.85,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    }),
  );
  const roadSnow = applyGroundShader(roadMat, { mode: 'road', fadeNear: 55, fadeFar: 130 });

  for (const seg2 of ROAD_SEGMENTS) {
    const geo = track(new THREE.PlaneGeometry(seg2.width, seg2.depth));
    const road = new THREE.Mesh(geo, roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(seg2.cx, ROAD_LIFT, seg2.cz);
    road.receiveShadow = true;
    scene.add(road);
  }

  /**
   * 远景地形：场地外的世界边界（半径 900m，远超 fogFar=190；
   * flatRadius 取场地半宽 + 2m，保证与关卡地面有 2m 重叠不留缝）。
   */
  const backdrop = buildBackdrop({
    radius: 900,
    segments: 200,
    flatRadius: ARENA_SIZE / 2 + 2,
  });
  track(backdrop.mesh.geometry);
  track(backdrop.mesh.material as THREE.Material);
  scene.add(backdrop.mesh);

  return { groundSnow, roadSnow };
}