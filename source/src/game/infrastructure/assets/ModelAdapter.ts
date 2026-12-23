import * as THREE from 'three';
import type { LoadedModel } from './AssetManager';

/**
 * ModelAdapter（基础设施 · 模型适配，架构规范 §11 / 风险文档 §2.1）。
 *
 * 外部 GLB 来自不同作者，在以下方面必然不统一：
 * 单位比例、正面朝向、原点位置、地面高度、材质命名、是否需要简化碰撞体。
 * 本类的职责就是把这些差异在**入口处**抹平，让玩法代码只面对项目约定：
 *
 *   项目约定：
 *   - 1 世界单位 = 1 米
 *   - 模型正面朝 -Z（与 Three.js 相机默认前向一致）
 *   - 原点位于底部中心（y=0 即地面）
 *   - 包围盒中心在 XZ 的 (0,0)
 *
 * 这样替换模型时不需要改任何玩法代码。
 */

export interface AdaptResult {
  /** 适配后的对象，已按约定摆放好，可直接 add 到场景 */
  object: THREE.Object3D;
  /** 适配后的世界尺寸（米），供碰撞体生成参考 */
  size: THREE.Vector3;
  /** 底部中心的世界坐标偏移（用于放置到目标位置） */
  center: THREE.Vector3;
}

export class ModelAdapter {
  /**
   * 按项目约定适配模型：
   * 1. 按 targetSize 缩放（可选，等比）
   * 2. 应用 yawOffset 统一正面朝向
   * 3. 平移到"原点在底部中心"
   * 4. 重算包围盒
   */
  static adapt(model: LoadedModel, yawOffset = 0): AdaptResult {
    const object = model.scene.clone(true);

    // 1. 缩放：以高度为主参考（多数建筑模型高度语义最明确）
    const target = model.asset.targetSize;
    if (target) {
      const box = new THREE.Box3().setFromObject(object);
      const size = box.getSize(new THREE.Vector3());
      let scale = 1;
      if (target.height && size.y > 1e-4) {
        scale = target.height / size.y;
      } else if (target.width && size.x > 1e-4) {
        scale = target.width / size.x;
      }
      if (scale !== 1 && Number.isFinite(scale) && scale > 0) {
        object.scale.multiplyScalar(scale);
      }
    }

    // 2. 朝向修正
    if (yawOffset !== 0) {
      object.rotation.y += yawOffset;
    }

    // 3. 原点归到底部中心：先整体算包围盒，再反向平移
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    object.position.x -= center.x;
    object.position.z -= center.z;
    object.position.y -= box.min.y; // 底部对齐 y=0

    return { object, size, center: new THREE.Vector3(0, 0, 0) };
  }

  /**
   * 为模型生成简化碰撞盒（不直接用渲染网格做物理，风险文档 §3）。
   * 返回盒体半尺寸与相对底部中心的偏移，交给 PhysicsWorld 创建 cuboid。
   */
  static deriveBoxCollider(size: THREE.Vector3): {
    hx: number;
    hy: number;
    hz: number;
    offsetY: number;
  } {
    return {
      hx: size.x / 2,
      hy: size.y / 2,
      hz: size.z / 2,
      offsetY: size.y / 2, // 原点在底部，中心需抬高半个高度
    };
  }
}