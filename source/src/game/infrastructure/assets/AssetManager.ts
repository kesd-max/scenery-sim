import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MODEL_MANIFEST, type ModelAsset } from '../data/assetManifest';

/**
 * AssetManager（基础设施 · 资源管理，架构规范 §11）。
 *
 * 职责：
 * - 统一加载：同一路径只下载/解析一次（缓存 + 并发去重）。
 * - 生命周期：区分全局资源与关卡资源，dispose 时统一释放几何体、材质、贴图。
 * - 错误处理：加载失败有日志与明确失败返回，不静默吞掉（风险文档 §2.1）。
 *
 * 用法：
 *   const asset = await assets.loadModel('building_warehouse');
 *   if (!asset) { /* 回退到程序化几何 *\/ }
 *   const inst = assets.instantiate(asset); // 克隆实例，各实例共享几何/材质
 */

export interface LoadedModel {
  /** 原始场景（共享，不直接入场景，避免多实例互相干扰） */
  scene: THREE.Group;
  asset: ModelAsset;
  /** 原始包围盒 */
  bounds: THREE.Box3;
  /**
   * 动画剪辑（GLTF `animations` 直接带出来）。
   *
   * 必须在这里带出来：剪辑只存在于 loader 的返回值里，
   * 一旦不在 LoadedModel 上留一份，调用方就得绕过资源层再 load 一次
   * 同一个 glb（下载 + 解析双份）。
   * 注意剪辑**属于骨架、不属于某个克隆实例**：每个实例要各自建
   * AnimationMixer 来绑定自己的骨骼（见 PlayerModel）。
   */
  animations: THREE.AnimationClip[];
}

export class AssetManager {
  private loader = new GLTFLoader();
  /** path → 加载中或已完成的 Promise（并发去重） */
  private cache = new Map<string, Promise<LoadedModel | null>>();
  /** 已加载资源，用于统一释放 */
  private loaded = new Set<LoadedModel>();
  /** 本会话创建的可释放对象（纹理/几何/材质） */
  private textures = new Set<THREE.Texture>();
  private geometries = new Set<THREE.BufferGeometry>();
  private materials = new Set<THREE.Material>();

  /** 按清单 id 加载模型。清单未登记或无文件时返回 null（调用方回退）。 */
  async loadModel(id: string): Promise<LoadedModel | null> {
    const asset = MODEL_MANIFEST.find((m) => m.id === id);
    if (!asset) {
      console.warn(`[AssetManager] 清单未登记模型 "${id}"，将使用程序化几何回退`);
      return null;
    }
    return this.loadPath(asset);
  }

  /** 直接按路径加载（仅内部/调试用，正式代码走 loadModel(id)）。 */
  private loadPath(asset: ModelAsset): Promise<LoadedModel | null> {
    const cached = this.cache.get(asset.path);
    if (cached) return cached;

    const promise = this.loader
      .loadAsync(asset.path)
      .then((gltf) => {
        const scene = gltf.scene;
        // 收集本模型的可释放资源
        scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            if (mesh.geometry) this.geometries.add(mesh.geometry);
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) {
              if (!m) continue;
              this.materials.add(m);
              const anyMat = m as THREE.MeshStandardMaterial;
              if (anyMat.map) {
                this.textures.add(anyMat.map);
                this.geometries.add(anyMat.map as unknown as THREE.BufferGeometry);
              }
            }
            mesh.castShadow = true;
            mesh.receiveShadow = true;
          }
        });

        const bounds = new THREE.Box3().setFromObject(scene);
        const model: LoadedModel = {
          scene,
          asset,
          bounds,
          animations: gltf.animations ?? [],
        };
        this.loaded.add(model);
        return model;
      })
      .catch((err) => {
        // 加载失败：记录明确日志，返回 null 让调用方回退，避免整个场景启动失败
        console.error(`[AssetManager] 模型加载失败 "${asset.path}":`, err);
        return null;
      });

    this.cache.set(asset.path, promise);
    return promise;
  }

  /** 克隆一份可入场景的实例（几何/材质共享，不额外占显存）。 */
  /**
   * 克隆一份可入场景的实例（几何/材质共享，不额外占显存）。
   *
   * **蒙皮模型不能用 `Object3D.clone()`**：克隆出来的 SkinnedMesh
   * 仍然引用**原层级里的骨骼**，而那份骨骼没被克隆进新树 ——
   * 结果就是模型"加载成功、材质正常、但整个身体塌成一个点"
   * （实测世界包围盒 0.005m，屏幕上什么都看不见，且没有任何报错）。
   * Three 为此提供 `SkeletonUtils.clone`：它会连同骨架一起正确克隆。
   * 这里统一走它，调用方不需要知道模型有没有蒙皮。
   */
  instantiate(model: LoadedModel): THREE.Object3D {
    return SkeletonUtils.clone(model.scene);
  }

  /** 释放全部资源（会话销毁）。 */
  dispose(): void {
    for (const tex of this.textures) tex.dispose();
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    this.textures.clear();
    this.geometries.clear();
    this.materials.clear();
    this.loaded.clear();
    this.cache.clear();
  }
}