import * as THREE from 'three';
import type { VolumetricParams } from './volumetricLight';
import type { Environment } from '../../infrastructure/data/environment';
import type { RendererManager } from '../Renderer';

/**
 * 体积光追踪器（VolumetricTracker）。
 *
 * 从 Game.ts 拆出来的独立系统：把太阳方向投影到屏幕，驱动体积光参数。
 *
 * ## 为什么用方向而不是"太阳 mesh 的位置"
 *
 * 太阳在无限远，它只有方向。天空 shader 已经是按 `sunDir` 画的
 * （见 skyDome.ts 里那段"太阳只能是方向不能是位置"的注释）。
 * 如果这里改用某个 mesh 的世界坐标投影，得到的屏幕位置会因为
 * 视差而与天空里那个圆盘错位 —— 光柱的源头和太阳本体分家。
 *
 * ## 用 `project` 而不是手算矩阵
 *
 * `Vector3.project(camera)` 内部就是 `matrixWorldInverse` × `projectionMatrix`，
 * 与 GPU 走的完全一致。手算反而容易漏 `updateMatrixWorld`。
 */
export class VolumetricTracker {
  /** 体积光用的复用对象（每帧写，避免分配） */
  private readonly sunWorld = new THREE.Vector3();
  private readonly sunProjected = new THREE.Vector3();
  private readonly sunDirTmp = new THREE.Vector3();
  private readonly volumetricParams: VolumetricParams = {
    strength: 0,
    color: new THREE.Color(1, 1, 1),
    sunScreen: new THREE.Vector2(0.5, 0.7),
    sunVisible: false,
  };

  /** 上一帧算出的太阳屏幕可见度（0~1），见 update */
  private sunVisibility = 0;

  /**
   * 把太阳方向投影到屏幕，驱动体积光。
   *
   * ## "不在画面内"要先排除，但要**渐变**排除
   *
   * 太阳在背后时 `project` 会给出 z > 1 且 xy 反转的结果 ——
   * 直接 clamp 到 [0,1] 会得到"光从错误方向射来"。
   * 判据用 `z < 1`（在前方），画面外的部分不再一刀切：
   * 按投影点到画面边缘的距离做 smoothstep 淡出（见下方可见性注释），
   * 否则转镜头时整片光柱会在一帧之内凭空消失。
   */
  update(camera: THREE.PerspectiveCamera, w: Environment, rm: RendererManager): void {
    if (w.tyndallStrength < 0.01) {
      this.sunVisibility = 0;
      rm.setVolumetric(null);
      return;
    }

    const [sx, sy, sz] = w.sunDir;
    /**
     * 太阳点在"相机前方 300m 处、沿 sunDir 方向"。
     * 距离只影响投影的透视，不影响方向 —— 取一个远大于场景的固定值，
     * 让投影点落在视锥内的概率最大化。
     */
    this.sunWorld
      .copy(camera.position)
      .add(this.sunDirTmp.set(sx, sy, sz).multiplyScalar(300));
    this.sunProjected.copy(this.sunWorld).project(camera);

    /**
     * 可见性：**边缘淡出**，不是硬开关。
     *
     * 旧写法是 `|x| < 1.6 && |y| < 1.6` 一个布尔 —— 用户原话
     * "镜头转到一定角度，太阳就不发散光线了"。那个"一定角度"就是
     * 投影点跨过 1.6 的瞬间：光柱从满强度**一帧内跳到零**，
     * 转镜头时像有人按了开关。
     *
     * 现在按投影点离画面边缘的距离平滑衰减：
     * - 完全在画面内（≤1.0）：1.0，光柱满强度；
     * - 1.0 → 2.4：smoothstep 淡出（源头出画后光仍会从画面边缘
     *   斜射进来，这是真实的丁达尔现象，只是越来越弱）；
     * - 2.4 以外 / 投影点在相机背后（z ≥ 1）：0。
     *
     * ## 上界为什么是 2.4 而不是 1.9
     *
     * 第一版收到 1.9，e2e-tyndall 当场判"坡太窄"：NDC 与转角是
     * **正切关系**，edge 从 1.0 走到 1.9 只对应约 18° 的转角，
     * 5° 采样下相邻落差仍有 0.40（观感是"转一下就没了"）。
     * 放宽到 2.4（约 27° 转角）后落差降到 0.28 以下，
     * 而且 2.4 对应"太阳在侧向 60° 开外" —— 那个角度本来
     * 就不该再有光柱，淡出终点选得再远就变成"背后也在发光"。
     *
     * 背后必须单独判：`project` 在 z > 1 时给出的 xy 是**镜像**的，
     * 直接拿来做淡出会得到"太阳在脑后、光柱却从正前方射来"。
     */
    const edge = Math.max(Math.abs(this.sunProjected.x), Math.abs(this.sunProjected.y));
    const vk = Math.min(1, Math.max(0, (2.4 - edge) / 1.4));
    const visibility = this.sunProjected.z < 1 ? vk * vk * (3 - 2 * vk) : 0;
    this.sunVisibility = visibility;

    /// NDC [-1,1] → UV [0,1]
    this.volumetricParams.sunScreen.set(
      this.sunProjected.x * 0.5 + 0.5,
      this.sunProjected.y * 0.5 + 0.5,
    );
    this.volumetricParams.sunVisible = visibility > 0.004;
    this.volumetricParams.strength = w.tyndallStrength * visibility;
    this.volumetricParams.color.setRGB(
      w.tyndallColor[0],
      w.tyndallColor[1],
      w.tyndallColor[2],
      THREE.LinearSRGBColorSpace,
    );
    rm.setVolumetric(this.volumetricParams);
  }

  /**
   * 体积光的当前参数（验收用）。
   *
   * 用户报的是"镜头转到一定角度，太阳就不发散光线了"—— 那是**连续量
   * 出现台阶**的问题，只有把 visibility 逐角度采样才能判；
   * 看截图是看不出来的（单帧永远"看着还行"）。
   */
  get info(): { visibility: number; strength: number } {
    return { visibility: this.sunVisibility, strength: this.volumetricParams.strength };
  }
}