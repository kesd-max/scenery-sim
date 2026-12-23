/**
 * CameraController（架构规范 §7）。
 * 负责第一人称视角：Yaw/Pitch、FOV、灵敏度、反转 Y 轴。
 * 约束：Pitch 钳制在 ±89°，避免相机翻转；移动方向只取 yaw（规范 §7）。
 */
import * as THREE from 'three';

const MAX_PITCH = Math.PI / 2 - 0.01;

export interface CameraSettings {
  sensitivity: number; // 像素 → 弧度
  invertY: boolean;
  fov: number;
}

export class CameraController {
  readonly camera: THREE.PerspectiveCamera;
  yaw = 0;
  pitch = 0;
  settings: CameraSettings = { sensitivity: 0.0022, invertY: false, fov: 72 };

  /** 本帧视角朝向的水平前向向量（供 PlayerMotor 计算移动方向）。 */
  readonly forward = new THREE.Vector3(0, 0, -1);

  constructor(near: number, far: number) {
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, 16 / 9, near, far);
    this.camera.rotation.order = 'YXZ'; // 先 yaw 后 pitch，避免万向锁翻滚
  }

  setAspect(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  applyLook(deltaX: number, deltaY: number): void {
    this.yaw -= deltaX * this.settings.sensitivity;
    this.pitch -= (this.settings.invertY ? -1 : 1) * deltaY * this.settings.sensitivity;
    this.pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, this.pitch));
    // yaw 归一化，长时间旋转不累积精度损失
    if (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    if (this.yaw < -Math.PI) this.yaw += Math.PI * 2;
  }

  /** 同步相机到世界位置（眼睛位置）。 */
  setPosition(x: number, y: number, z: number): void {
    this.camera.position.set(x, y, z);
  }

  /**
   * 更新操作/画面设置（设置界面调用）。
   *
   * 只写差异字段：`settings` 对象被 `applyLook` 每帧读，
   * 整对象替换会打断正在持握的引用（且没必要）。
   *
   * ## FOV 必须在这里立即重建投影矩阵
   *
   * 原本想把它留给 `update()` 统一处理（"投影矩阵只在 update 里变"），
   * 但 `update()` **只在 Playing 态被调用** —— 玩家在主菜单/暂停界面
   * 拖 FOV 滑块时画面毫无变化，会以为滑块坏了。
   *
   * 所以这里主动重建一次；`update()` 里那段"检测到差异才重建"保留着，
   * 它负责兜住"设置之外的人改 fov"的情况，两者不冲突
   * （`updateProjectionMatrix` 是幂等的）。
   */
  applySettings(patch: Partial<CameraSettings>): void {
    if (patch.sensitivity !== undefined) {
      /// 钳制到合理区间：0 会让视角完全不动，过大则难以控制
      this.settings.sensitivity = Math.min(0.012, Math.max(0.0004, patch.sensitivity));
    }
    if (patch.invertY !== undefined) this.settings.invertY = patch.invertY;
    if (patch.fov !== undefined) {
      /// 40~100：低于 40 太窄（无法感知侧向），高于 100 透视变形明显
      this.settings.fov = Math.min(100, Math.max(40, patch.fov));
      this.syncFov();
    }
  }

  /** 把 settings.fov 应用到投影矩阵（立即生效，不等 update）。 */
  private syncFov(): void {
    if (Math.abs(this.camera.fov - this.settings.fov) <= 0.001) return;
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();
  }

  getSettings(): CameraSettings {
    return { ...this.settings };
  }

  update(_delta = 0): void {
    this.camera.rotation.set(this.pitch, this.yaw, 0);
    // 水平前向：只由 yaw 决定，垂直视角不影响移动（规范 §7）
    this.forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));

    // 兜住"设置之外的人改了 fov"：与 settings 不一致就重建投影
    if (Math.abs(this.camera.fov - this.settings.fov) > 0.001) this.syncFov();
  }
}
