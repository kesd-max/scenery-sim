import * as THREE from 'three';
import { GameConfig } from '../config/GameConfig';
import type { AssetManager } from '../infrastructure/assets/AssetManager';
import type { TextureManager } from '../infrastructure/assets/TextureManager';
import type { GroundShaderHandle } from './shaders/groundShader';
import { VegetationField } from './vegetation/VegetationField';
import { GroundCoverField } from './vegetation/GroundCoverField';
import { IvyField } from './vegetation/ivyField';
import { FootballField } from './footballField';
import { StreetLampField } from './streetLamps';
import { RainField } from './weather/rainField';
import { LeafField } from './weather/leafField';
import { DEFAULT_LEAF_STYLE, type LeafStyle } from '../infrastructure/data/leafPresets';
import type { SeasonKey } from '../infrastructure/data/seasonPresets';
import { SkySystem, type TrackFn } from './scene/skySystem';
import { buildGround } from './scene/groundKit';
import { LevelKit } from './scene/levelKit';
import { EnvironmentSystem } from './scene/environmentSystem';

/**
 * 场景管理（Runtime 层 · 场景门面）。
 *
 * ## 分区（原 2000 行的 God class 按职责拆成 4 个模块，位于 ./scene/）
 *
 * | 模块 | 职责 |
 * |---|---|
 * | `scene/skySystem.ts`        | 天空穹顶、太阳方向、IBL 环境贴图烘焙与跟随 |
 * | `scene/groundKit.ts`        | 地形网格、程序化地面/路面、远景地形 |
 * | `scene/levelKit.ts`         | 建筑材质套组、盒体合批、窗玻璃、PBR 贴图注入 |
 * | `scene/environmentSystem.ts`| 时间 × 天气 × 季节状态机与唯一写入口（光照/雾/湿滑/灯火） |
 *
 * 本类保留**原有公开 API 不变**（Game / UI / 验收脚本都按这些名字调用），
 * 内部只做三件事：
 * 1. 构造顺序编排（天空 → 光照 → 地面 → 建筑 → 玻璃 → 植被/雨/叶）；
 * 2. 每帧更新（环境推进 + 雨/落叶/树冠/地被的 uniform 喂值）；
 * 3. 植被与天气特效字段的持有 + 诊断快照转发。
 *
 * 设计铁律不变：视觉与碰撞同源 —— 所有盒体都来自 levelLayout.LEVEL_BOXES，
 * 树位来自 levelLayout.TREES，路面来自 ROAD_SEGMENTS。
 */
export class SceneManager {
  readonly scene: THREE.Scene;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  /** 天空分区 */
  private readonly sky: SkySystem;
  /** 建筑分区 */
  private readonly level: LevelKit;
  /** 环境状态机与唯一写入口 */
  private readonly env: EnvironmentSystem;

  /** 地面与路面的积雪/湿润句柄（每帧写涟漪相位与积雪用） */
  private groundSnow: GroundShaderHandle | null = null;
  private roadSnow: GroundShaderHandle | null = null;

  /** 植被（实例化树木）。null 表示未初始化。 */
  private vegetation: VegetationField | null = null;
  /**
   * 地被（草 / 野花 / 蕨，实例化）。
   *
   * 与树木分开两个类的理由见 GroundCoverField 顶部注释：
   * 树走标准 PBR、要投阴影、按物种分组；地被走自定义风摆动着色器、
   * 不投阴影、按高矮+色系分组。合在一个类里每个方法都要先判类型。
   */
  private groundCover: GroundCoverField | null = null;
  /** 爬山虎（贴墙藤叶，单 Mesh）。 */
  private ivy: IvyField | null = null;
  /** 足球场（草皮 + 角旗）。 */
  private football: FootballField | null = null;
  /** 路灯（灯柱 + 夜间光池）。 */
  private streetLamps: StreetLampField | null = null;
  /** 雨（三层分层雨丝）。 */
  private rain: RainField | null = null;
  /** 漂落树叶（环境动态元素）。 */
  private leaves: LeafField | null = null;

  /**
   * 植被类设置（风力 / 飘落物样式）。
   *
   * 存在这里而不是只写给 LeafField：`buildVegetation` 可能
   * 晚于 `applySettings` 执行（设置在主菜单就能改），字段在这里兜底，
   * 建好的一刻按当前值套用一次，避免"菜单里设了樱花雨，进游戏还是秋叶"。
   */
  private windScale = 1;
  private leafStyle: LeafStyle = DEFAULT_LEAF_STYLE;

  /** 把 track 作为泛型函数传给分区模块用 */
  private readonly trackFn: TrackFn = (res) => this.track(res);

  constructor(private readonly assets?: AssetManager) {
    this.scene = new THREE.Scene();
    // 穹顶已经覆盖全部视野，background 只是"万一穹顶没画到"的兜底色。
    // 取天顶与地平线的中值，即使漏画也不会跳成突兀的色块。
    this.scene.background = new THREE.Color(GameConfig.world.skyHorizon);
    this.scene.fog = new THREE.Fog(
      GameConfig.world.fogColor,
      GameConfig.world.fogNear,
      GameConfig.world.fogFar,
    );

    // ① 天空（穹顶 + 太阳方向）
    this.sky = new SkySystem(this.scene, this.trackFn);
    // ② 光照 + 默认环境（此时地面/建筑尚未建，writeEnvironment 对 null 全部兜底）
    this.env = new EnvironmentSystem(this.scene, this.sky);
    // ③ 地面 / 路面 / 远景；建完立刻补一次湿润度（见 EnvironmentSystem.applyWetness）
    const ground = buildGround(this.scene, this.trackFn);
    this.groundSnow = ground.groundSnow;
    this.roadSnow = ground.roadSnow;
    this.env.attachGround(this.groundSnow, this.roadSnow);
    // ④ 建筑：材质套组 + 盒体合批 + 窗玻璃 + 贴图注入入口
    this.level = new LevelKit(this.scene, this.trackFn, (m) => this.env.patchRoofSnow(m));
    this.level.build();
    this.env.attachLamps(this.level.lampMat, null);
    this.level.buildWindows();
    this.env.attachLamps(this.level.lampMat, this.level.glassMat);
    /// 玻璃建好比光照晚：立刻补一次环境写入，否则首个黄昏不亮
    this.env.refresh();
    // ⑤ 植被 / 球场地标 / 路灯 / 雨 / 落叶
    this.buildVegetation();
  }

  private track<T extends THREE.BufferGeometry | THREE.Material>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  // ---------------- 天空 ----------------

  /**
   * 烘焙环境贴图并赋给 scene.environment（必须在渲染器存在之后调用）。
   * 由 Game.loadLevelAssets 触发，早于玩家进入 Playing。
   */
  bakeEnvironment(renderer: THREE.WebGLRenderer): void {
    this.sky.bakeEnvironment(renderer);
  }

  /** 天空穹顶跟随相机水平位置（避免贴边时看到球体外侧）。 */
  syncSky(cameraX: number, cameraZ: number): void {
    this.sky.sync(cameraX, cameraZ);
  }

  /** 每帧推进云层漂移。传入累计秒数（不是 delta）。 */
  updateSky(elapsedSeconds: number): void {
    this.sky.setTime(elapsedSeconds);
  }

  /**
   * 每帧更新环境（时间/天气过渡）与天气特效（雨、落叶、地被光照）。
   *
   * 必须传相机：雨盒/叶盒都以相机为中心，投影矩阵也每帧变。
   * 与 syncSky 同理 —— 要用 `Game.activeCamera()` 那一个。
   *
   * @param dt 帧间隔（秒），用于推进时间与天气过渡
   */
  updateWeather(elapsedSeconds: number, dt: number, camera: THREE.Camera): void {
    /// 先推进过渡，再用最新的合成值画雨 —— 否则雨会比天空晚一帧
    this.env.tick(dt);

    /** 合成后的环境参数（含时间 × 天气） */
    const w = this.env.currentWeather;
    this.rain?.update(elapsedSeconds, camera, w.rainDensity, w.rainOpacity);

    /**
     * 积水涟漪的相位。
     *
     * 传**视觉时间**而不是内部累加器：`freezeClock` 一停，
     * 水面也得跟着静止 —— 否则验收脚本做"有/无积水"的差分时，
     * 涟漪自己就会贡献几千个变化像素。
     */
    this.groundSnow?.setWetTime(elapsedSeconds);
    this.roadSnow?.setWetTime(elapsedSeconds);

    /**
     * 落叶的光照倍率：
     * 太阳强度 1.8~4.2 映射到 0.62~1.15。
     * 夜晚再乘 (1 - 0.6×starAmount)：透明卡片不吃场景光照，
     * 按白天倍率渲染会变成一颗颗悬浮的橙黄光点（像萤火虫）。
     */
    const leafLight =
      (0.62 + (w.sunIntensity - 1.8) * 0.22) * (1 - 0.6 * w.starAmount);
    this.leaves?.update(elapsedSeconds, camera, Math.max(0.2, leafLight));

    /**
     * 树冠摆动的时间基与太阳状态。
     *
     * 用**视觉时间**：冻结时钟时树要一起停，否则验收截图做差分时
     * 满屏树冠都在动，"开/关某个效果"的对比全被噪声吃掉。
     */
    this.vegetation?.updateWind(elapsedSeconds);
    this.vegetation?.setSun(w.sunDir, w.sunColor, w.sunIntensity);

    /**
     * 地被：传相机 XZ —— 地被要按距离剔除。
     * 不传的话它会退回 (0,0)，表现为"走到地图边上草全没了"，而且这种错**不会报错**。
     */
    this.groundCover?.update(
      elapsedSeconds,
      {
        sunDir: w.sunDir,
        sunColor: w.sunColor,
        sunIntensity: w.sunIntensity,
      },
      camera.position.x,
      camera.position.z,
    );
  }

  // ---------------- 环境（转发 EnvironmentSystem，公开 API 不变） ----------------

  /** 请求切换到某一档时间（平滑过渡）。 */
  setTimeOfDay(key: string, instant = false): void {
    this.env.setTimeOfDay(key, instant);
  }

  /** 请求切换到某一档天气（平滑过渡）。 */
  setWeather(key: string, instant = false): void {
    this.env.setWeather(key, instant);
  }

  /**
   * 设置过渡速度（秒）。用于自动轮换 —— 让环境**慢慢演变**而不是切档。
   */
  setTransitionSeconds(weatherSeconds: number, timeSeconds: number): void {
    this.env.setTransitionSeconds(weatherSeconds, timeSeconds);
  }

  /** 单独设置**天气**过渡时长（秒）。 */
  setWeatherTransitionSeconds(seconds: number): void {
    this.env.setWeatherTransitionSeconds(seconds);
  }

  /** 单独设置**时间**过渡时长（秒）。 */
  setTimeTransitionSeconds(seconds: number, ease: 'linear' | 'smooth' = 'smooth'): void {
    this.env.setTimeTransitionSeconds(seconds, ease);
  }

  /** 当前生效的过渡时长（秒）。诊断/验收用。 */
  get transitionSeconds(): { weather: number; time: number; timeEaseLinear: boolean } {
    return this.env.transitionSeconds;
  }

  /** 当前天气档位的 key（调试/轮换器用，如 `downpour`） */
  get weatherKeySrc(): string {
    return this.env.weatherKeySrc;
  }

  /** 当前时间档位的 key（如 `dusk`） */
  get timeKeySrc(): string {
    return this.env.timeKeySrc;
  }

  /** 当前的显示名，如「黄昏 · 暴雨」。 */
  get weatherLabel(): string {
    return this.env.weatherLabel;
  }

  /** 当前时间的显示名（如「黄昏」）。 */
  get timeLabel(): string {
    return this.env.timeLabel;
  }

  /** 当前**正在渲染**的那套环境参数（Game.render 每帧读它同步曝光与色调）。 */
  get currentWeather(): EnvironmentSystem['currentWeather'] {
    return this.env.currentWeather;
  }

  /** 当前时间状态（验收用：要读太阳角度） */
  get currentTime(): EnvironmentSystem['currentTime'] {
    return this.env.currentTime;
  }

  /** 当前是否仍在过渡中 */
  get weatherTransitioning(): boolean {
    return this.env.weatherTransitioning;
  }

  get timeTransitioning(): boolean {
    return this.env.timeTransitioning;
  }

  /** 曝光倍率（由 Game 每帧乘进渲染器曝光） */
  get weatherExposure(): number {
    return this.env.weatherExposure;
  }

  /** 每帧推进时间/天气过渡（原私有方法；验收脚本与 updateWeather 共用同一入口）。 */
  tickEnvironment(dt: number): void {
    this.env.tick(dt);
  }

  /** 一键切换季节（春 / 夏 / 秋 / 冬）。 */
  setSeason(key: SeasonKey): void {
    this.env.setSeason(key);
  }

  /** 当前季节（设置回显 / 验收读取）。 */
  get seasonInfo(): EnvironmentSystem['seasonInfo'] {
    return this.env.seasonInfo;
  }

  /** 阴影质量（玩家设置）。size = 0 表示关闭投影。 */
  setShadowQuality(size: number): void {
    this.env.setShadowQuality(size);
  }

  /** 合成环境快照（验收工具用）。 */
  get envInfo(): EnvironmentSystem['envInfo'] {
    return this.env.envInfo;
  }

  /** 湿地状态快照（诊断/验收用）。 */
  get wetnessInfo(): EnvironmentSystem['wetnessInfo'] {
    return this.env.wetnessInfo;
  }

  /**
   * 雨场与落叶的只读访问器（验收工具用）。
   *
   * 加 getter 而不是把字段改成 public，是为了让"只读"由类型系统保证：
   * 工具能读、能调 setVisible，但没法把 `this.rain` 整个换掉。
   */
  get rainField(): RainField | null {
    return this.rain;
  }

  get leafField(): LeafField | null {
    return this.leaves;
  }

  /**
   * 爬山虎的只读统计（验收工具用）。
   * 截图只能证明"墙上有绿东西"，证明不了它爬了几面墙。
   */
  get ivyInfo(): { faces: number; vines: number; leaves: number } | null {
    return this.ivy?.stats ?? null;
  }

  /**
   * 设置飘落物样式（秋叶 / 樱花）。
   *
   * 只切 uniform，不重建几何（见 LeafField.setStyle 注释）——
   * 玩家在设置界面点一下就能立刻看到满脸花瓣，不需要重进关卡。
   */
  setLeafStyle(style: LeafStyle): void {
    this.leafStyle = style;
    this.leaves?.setStyle(style);
  }

  /**
   * 植被密度（玩家设置的"低配模式"）。
   *
   * 只落到地被：它是全场唯一"数量级"的开销（6.5 万实例）。
   * 树不动 —— 树是实例化的，砍它对帧率几乎没有收益，却会明显改变画面构图。
   */
  setVegetationDensity(k: number): void {
    this.groundCover?.setDensity(k);
  }

  /**
   * 画质相关诊断（性能验收工具读）。
   *
   * 三个数字合起来回答"设置有没有落到底层"：
   * 阴影贴图尺寸与开关、地被当前实例数与原始实例数。
   */
  get qualityInfo(): {
    shadowMapSize: number;
    shadowOn: boolean;
    groundCover: { slots: number; drawn: number; total: number } | null;
  } {
    return {
      ...this.env.shadowInfo,
      groundCover: this.groundCover?.densityInfo ?? null,
    };
  }

  /**
   * 设置风力倍率。四个消费者，量级与物理含义完全不同：
   * - 树冠：按高度加权的水平位移（0.075 × scale^1.8 米）
   * - 草地：顶点摆幅（0.11 × scale^1.7 米，含阵风包络与恒定压弯）
   * - 飘落物：摆动幅度 + 沿风向的累积推进速度
   * - 雨：雨丝倾角与下落期间的横向位移（最大约 32°）
   *
   * ## 风向只有一份
   *
   * `SceneManager.WIND_DIR` 在这里统一下发，四套系统各自**不再**硬编码方向
   * （曾经雨往左斜、叶子往右飘，比完全没有风更假）。
   *
   * 注意：这一步必须在**雨/叶/树都构建之后**调用（见 buildVegetation 末尾）。
   */
  setWindScale(scale: number): void {
    this.windScale = scale;
    const d = SceneManager.WIND_DIR;
    this.leaves?.setWind(scale, d.x, d.y);
    this.groundCover?.setWindScale(scale, d.x, d.y);
    this.vegetation?.setWind(scale, d.x, d.y);
    this.rain?.setWind(scale, d.x, d.y);
  }

  /**
   * 全场统一的风向（XZ 单位向量）：西南偏西吹向东北。
   *
   * 关卡主轴是南北向 —— 斜着吹时树冠/雨丝/草的倾斜在屏幕上同时有横向与纵深分量；
   * 正对着吹（±X）时沿路看过去雨丝几乎是直的，看不出风。
   */
  private static readonly WIND_DIR = new THREE.Vector2(0.94, 0.34).normalize();

  /** 地被诊断信息（验收脚本用：确认丛数 / draw call / 是否真的挂进场景）。 */
  get groundCoverInfo(): { plants: number; drawCalls: number; slots: { name: string; count: number }[] } {
    if (!this.groundCover) return { plants: 0, drawCalls: 0, slots: [] };
    return {
      plants: this.groundCover.plantCount,
      drawCalls: this.groundCover.drawCalls,
      slots: this.groundCover.slotInfo,
    };
  }

  /** 地被根节点是否在场景里（防止"建好了但忘了 add"这类静默失败）。 */
  get groundCoverAttached(): boolean {
    return this.groundCover !== null && this.groundCover.root.parent === this.scene;
  }

  /**
   * 风通道汇总（验收工具用）。
   *
   * 一次读全四套系统的实时风状态，而不是让工具逐个摸私有字段：
   * 用户抱怨的正是"风不明显"，而最常见的原因是**某一套消费者没接线**（或方向不一致）。
   */
  get windInfo(): {
    scale: number;
    dir: [number, number];
    rain: RainField['windInfo'] | null;
    leaves: LeafField['windInfo'] | null;
    trees: VegetationField['windInfo'] | null;
    cover: GroundCoverField['windInfo'] | null;
    /** 树冠 / 树干两套材质拿到的风是否一致（曾经树冠有风、树干没有，大风下树叶飘离树干） */
    trunkCoherence: VegetationField['windCoherence'] | null;
  } {
    return {
      scale: this.windScale,
      dir: [SceneManager.WIND_DIR.x, SceneManager.WIND_DIR.y],
      rain: this.rain?.windInfo ?? null,
      leaves: this.leaves?.windInfo ?? null,
      trees: this.vegetation?.windInfo ?? null,
      cover: this.groundCover?.windInfo ?? null,
      trunkCoherence: this.vegetation?.windCoherence ?? null,
    };
  }

  // ---------------- 植被 / 球场地标 / 路灯 / 雨 / 落叶 ----------------

  /**
   * 植被：实例化树木（树位来自 levelLayout.TREES，与物理层共用同一份数据）。
   * 放在建筑之后：树木的禁放判定已经排除了所有盒体。
   */
  private buildVegetation(): void {
    this.vegetation = new VegetationField();
    this.scene.add(this.vegetation.root);

    /**
     * 地被（草 / 花 / 蕨）。放在树木之后创建。
     * **不投阴影、不接收阴影**：草叶是单层三角面，投影会退化成薄片状黑条。
     */
    this.groundCover = new GroundCoverField();
    this.scene.add(this.groundCover.root);

    /**
     * 爬山虎（用户："房屋太空了，外面加上爬山虎"）。
     * 必须在季节套用**之前**建：它读的是 LEVEL_BOXES 的落地外墙盒，与建筑几何同源。
     */
    this.ivy = new IvyField();
    this.scene.add(this.ivy.root);

    /**
     * 足球场（用户："我圈住的地方弄个足球场"）。
     * 只有草皮与角旗在这里建 —— 球门是盒体（LEVEL_BOXES），位置由同一个
     * FOOTBALL_PITCH 常量派生，避免"看到的门"和"撞到的门"分家。
     */
    this.football = new FootballField();
    this.scene.add(this.football.root);

    /**
     * 路灯（用户："加路灯"）。必须放在建筑之后：候选点要拿 LEVEL_BOXES 做净空过滤。
     * 灯柱本身走 InstancedMesh；主街上少数几盏挂真实 PointLight。
     */
    this.streetLamps = new StreetLampField();
    this.scene.add(this.streetLamps.root);

    /**
     * 把**当前季节**套用一次，并把各消费者交给 EnvironmentSystem。
     * 玩家可能在主菜单就切到冬天，而那时场景还没建 —— 这里必须补写，
     * 否则进游戏是"冬天却一片绿"。
     */
    this.env.attachNature({
      vegetation: this.vegetation,
      groundCover: this.groundCover,
      ivy: this.ivy,
      streetLamps: this.streetLamps,
    });

    /**
     * 雨：雨盒以相机为中心循环，位置完全由 `update(camera)` 每帧写入 uniform。
     */
    this.rain = new RainField();
    this.scene.add(this.rain.root);

    /**
     * 漂落树叶：全场景唯一"看得见形状、轨迹不规则"的持续运动元素。
     * 与雨分开成独立类：两者生命周期、渲染顺序、控制参数都不同。
     */
    this.leaves = new LeafField();
    this.leaves.setStyle(this.leafStyle);
    this.scene.add(this.leaves.root);

    /**
     * 四套风消费者到这里才全部建好（树在上方、雨/叶在这里），
     * 所以**只在这里下发一次**。统一入口之后，加第五个消费者只改 setWindScale 一处。
     */
    this.setWindScale(this.windScale);
  }

  // ---------------- PBR 贴图注入（转发 LevelKit） ----------------

  /**
   * 贴图就绪后整体替换建筑材质（墙体灰泥 / 屋顶瓦片 / 混凝土）。
   * 详见 LevelKit.applyTextures。
   */
  applyTextures(tm: TextureManager): void {
    this.level.applyTextures(tm);
  }

  /** 预留：阶段 3 后续接入 GLB 时，由外部调用替换指定盒体。 */
  async tryLoadModels(): Promise<void> {
    if (!this.assets) return;
    const assets = this.assets;
    // 当前无登记模型，直接返回；接入真实资源后在此遍历 MODEL_MANIFEST 替换视觉。
    void assets;
  }

  dispose(): void {
    for (const res of this.disposables) res.dispose();
    this.disposables.length = 0;
    this.level.dispose();
    /**
     * 地被 / 爬山虎 / 足球场 / 路灯必须显式释放：它们的几何/材质不在
     * `disposables` 里（由各自管理器动态生成）；`scene.clear()` 只断开
     * 父子关系，不会释放 GPU 资源 —— HMR 反复重载时不清就是显存泄漏。
     */
    this.groundCover?.dispose();
    this.groundCover = null;
    this.ivy?.dispose();
    this.ivy = null;
    this.football?.dispose();
    this.football = null;
    this.streetLamps?.dispose();
    this.streetLamps = null;
    this.sky.dispose();
    this.scene.clear();
  }
}