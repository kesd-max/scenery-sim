import * as THREE from 'three';
import { GameConfig } from '../config/GameConfig';

/**
 * 相机装置（Runtime 层）。
 * 阶段 1：静态观察相机缓慢环绕验证场景，证明"场景在动、循环在跑"。
 * 阶段 2 将由 CameraController 接管（Yaw/Pitch + Pointer Lock），本类移除或退化为基准位。
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private readonly pivot = new THREE.Vector3(0, 0, 0);
  private radius = 46;
  private height = 22;
  private angle = Math.PI * 0.25;
  /** 环绕速度（弧度/秒）——菜单背景用，极慢 */
  private readonly orbitSpeed = 0.05;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(
      GameConfig.camera.fov,
      16 / 9,
      GameConfig.camera.near,
      GameConfig.camera.far,
    );
  }

  setAspect(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  update(delta: number): void {
    this.angle += this.orbitSpeed * delta;
    this.camera.position.set(
      this.pivot.x + Math.cos(this.angle) * this.radius,
      this.pivot.y + this.height,
      this.pivot.z + Math.sin(this.angle) * this.radius,
    );
    this.camera.lookAt(this.pivot);
  }

  dispose(): void {
    // 相机本身无 GPU 资源；保留方法以统一 Runtime 生命周期
  }
}
