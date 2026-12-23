import * as THREE from 'three';
import { GameConfig } from '../../config/GameConfig';
import { buildSkyDome, type SkyDomeHandle } from '../shaders/skyDome';
import {
  bakeSkyEnvironment,
  createFallbackEnvironment as fallbackEnvironment,
  type EnvBakeResult,
} from '../shaders/environmentIbl';
import { SUN_POS } from './sun';

/**
 * 天空系统（SkySystem）：程序化天空穹顶 + 太阳方向 + IBL 环境贴图烘焙。
 *
 * 从 SceneManager.ts 拆出来的独立分区（原本混在 2000 行的场景管理器里）。
 * 只负责"天"本身：建穹顶、跟随相机、推进云层时间、烘焙 envMap。
 * 天空的颜色/云量等参数由 EnvironmentSystem 通过 `dome` 句柄写入。
 */

export type TrackFn = <T extends THREE.BufferGeometry | THREE.Material>(res: T) => T;

export class SkySystem {
  private handle: SkyDomeHandle | null = null;
  /** 天空 mesh（烘焙 IBL 时需要单独取出来） */
  private mesh: THREE.Mesh | null = null;
  private envBake: EnvBakeResult | null = null;
  /**
   * 白天的 IBL 基准强度（0.85；烘焙失败回退 0.6）。
   * writeEnvironment 按 starAmount 在此基准上压暗（夜晚 ×0.05），
   * 所以烘焙时的赋值只是"基准"，运行时以写入点为准。
   */
  envBaseIntensity = 0.85;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly track: TrackFn,
  ) {
    this.build();
  }

  /** 天空穹顶句柄（EnvironmentSystem 写天空参数用）。 */
  get dome(): SkyDomeHandle | null {
    return this.handle;
  }

  /**
   * 程序化天空穹顶 + 太阳。
   *
   * 阶段 3.7 换掉了原来的"两色渐变天空"。旧实现的问题是实测出来的：
   * 俯瞰机位 p50 = p75 = p95 = 207（整片天空同一个色块），
   * 色相直方图里 210–240° 的真天空蓝占比 0，全被 tone mapping 压到青区。
   *
   * 新实现在 shaders/skyDome.ts：
   * - 三段式大气梯度 + 两层程序化云（透视投影 + 贴地云带）+ 银边 + Mie 前向散射
   * - 输出线性 HDR 值（允许 >1），不做内联 tone mapping，交给渲染器压高光，
   *   这样 p95/p99 才有真正的亮部层次
   *
   * 太阳本体与光晕全部画在天空 shader 里（不再是独立 mesh）：
   * 太阳在无限远，**它只能是方向，不能是位置** —— 用 mesh 会因视差
   * 与天空 shader 里的太阳圆盘错位成"竖着的鸡蛋"。
   */
  private build(): void {
    const zenith = new THREE.Color(GameConfig.world.skyZenith);
    const mid = new THREE.Color(GameConfig.world.skyMid);
    const horizon = new THREE.Color(GameConfig.world.skyHorizon);

    const sky = buildSkyDome({
      /**
       * 半径必须**小于相机 far**，否则整个穹顶被远裁剪面裁掉。
       *
       * 约束是：远景地形(900) < 穹顶 < 相机 far(1000)。
       * 取 950：比远景大（远山不会被穹顶盖住），又比 far 小（不会被裁）。
       */
      radius: 950,
      params: {
        zenith,
        mid,
        horizon,
        coverage: GameConfig.sky.coverage,
        drift: GameConfig.sky.drift,
        cloudOctaves: GameConfig.sky.cloudOctaves,
      },
    });
    this.handle = sky;
    this.track(sky.material);
    this.track(sky.mesh.geometry);
    // 穹顶跟随相机水平位置，避免走到场地边缘时"穿出"天空球
    this.mesh = sky.mesh;
    this.scene.add(sky.mesh);

    /// 把太阳方向同步给天空着色器：太阳圆盘、云层银边、Mie 光晕都依赖它
    sky.setSunDirection(SUN_POS.clone().normalize());
  }

  /**
   * 烘焙环境贴图并赋给 scene.environment。
   *
   * 必须在渲染器存在之后调用（需要 WebGL 上下文）。由 Game.loadLevelAssets 触发，
   * 早于玩家进入 Playing，因此不会有"金属先黑一下再变亮"的突变。
   *
   * 失败不抛错：退化成纯色环境贴图，此时金属至少不是黑块。
   */
  bakeEnvironment(renderer: THREE.WebGLRenderer): void {
    if (!this.mesh || this.envBake) return;
    try {
      this.envBake = bakeSkyEnvironment({
        renderer,
        skyMesh: this.mesh,
        size: GameConfig.sky.envMapSize,
        groundBounce: new THREE.Color(0x8a8268),
      });
      this.scene.environment = this.envBake.texture;
      // 环境光强度：太强会让阴影面发灰、失去"白天"的对比
      this.envBaseIntensity = 0.85;
      this.scene.environmentIntensity = this.envBaseIntensity;
    } catch (err) {
      console.warn('[SkySystem] IBL 烘焙失败，退化为纯色环境:', err);
      this.envBake = fallbackEnvironment(renderer, new THREE.Color(GameConfig.world.skyHorizon));
      this.scene.environment = this.envBake.texture;
      this.envBaseIntensity = 0.6;
      this.scene.environmentIntensity = this.envBaseIntensity;
    }
  }

  /** 天空穹顶跟随相机水平位置（避免贴边时看到球体外侧）。 */
  sync(cameraX: number, cameraZ: number): void {
    if (this.mesh) this.mesh.position.set(cameraX, 0, cameraZ);
  }

  /** 每帧推进云层漂移。传入累计秒数（不是 delta）。 */
  setTime(elapsedSeconds: number): void {
    this.handle?.setTime(elapsedSeconds);
  }

  /** 释放环境贴图并断开句柄（几何/材质由 SceneManager 的 disposables 统一释放）。 */
  dispose(): void {
    // 环境贴图必须显式释放：它不在 disposables 里（由 PMREM 生成，生命周期独立）
    this.envBake?.dispose();
    this.envBake = null;
    this.scene.environment = null;
    this.handle = null;
    this.mesh = null;
  }
}