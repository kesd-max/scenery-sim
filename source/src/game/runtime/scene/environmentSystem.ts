import * as THREE from 'three';
import { GameConfig } from '../../config/GameConfig';
import { ARENA_SIZE } from '../../infrastructure/data/levelLayout';
import type { GroundShaderHandle } from '../shaders/groundShader';
import type { VegetationField } from '../vegetation/VegetationField';
import type { GroundCoverField } from '../vegetation/GroundCoverField';
import type { IvyField } from '../vegetation/ivyField';
import type { StreetLampField } from '../streetLamps';
import type { SkySystem } from './skySystem';
import { SUN_DISTANCE, SUN_POS } from './sun';
import {
  SEASONS,
  DEFAULT_SEASON,
  applySeasonToEnvironment,
  type SeasonKey,
  type SeasonPreset,
} from '../../infrastructure/data/seasonPresets';
import {
  WEATHER_PRESETS,
  DEFAULT_WEATHER,
  lerpWeather,
  clonePreset,
  type WeatherPreset,
} from '../../infrastructure/data/weatherPresets';
import {
  TIME_PRESETS,
  DEFAULT_TIME,
  lerpTime,
  cloneTime,
  type TimeOfDayPreset,
} from '../../infrastructure/data/timePresets';
import {
  composeEnvironment,
  toLinearColor,
  type Environment,
} from '../../infrastructure/data/environment';

/**
 * 环境系统（EnvironmentSystem）：时间 × 天气 × 季节的唯一状态机与唯一写入口。
 *
 * 从 SceneManager.ts 拆出来的独立分区（约 800 行，原本和建模/植被混在一个类里）。
 *
 * ## 状态为什么是两个正交维度
 *
 * - **时间**决定太阳位置、天光色、曝光、色调
 * - **天气**决定云量、雨、雾
 *
 * 混在一起的后果见 weatherPresets.ts 顶部注释（黄昏不可能下雨）。
 * 拆开后各自独立过渡：可以"同一时刻既在变天、又在变时间"，
 * 而且两个过渡的速度可以完全不同。
 *
 * ## 每个维度都是 current → target 的双份状态
 *
 * `current` 是**正在渲染的那一套值**，逐帧朝 `target` 逼近；
 * 直接切 target 会让太阳方向、雾色、曝光同时跳变，像画面闪了一下。
 *
 * ## 唯一写入口
 *
 * `applyEnvironment` → `writeEnvironment` 是**整个环境系统唯一的写入口**。
 * 时间、天气、季节切换、玩家手动切档、验收脚本快进 —— 全部最终汇到这里。
 * 分散赋值必然有一处漏改（表现是"换了天气但阴影方向没变"）。
 */

/**
 * 手动切天气的过渡时长（秒）。
 *
 * 1.5 秒：雨帘与雾的视觉变化比太阳位置更"即时"，玩家点下去要立刻看到。
 */
const MANUAL_WEATHER_SECONDS = 1.5;

/**
 * 手动切时间的过渡时长（秒）。
 *
 * 比天气稍长：太阳位移涉及的画面变化（阴影方向、天光色、雾色）
 * 比下雨"重"得多，1.5 秒会显得画面在闪；2.5 秒既看得出"它在动"，
 * 又不至于让玩家等。自动轮换则用"下一档 dwell"（100~150 秒），
 * 两者差 60 倍，这就是"手动要反馈、演变要无感"的分界。
 */
const MANUAL_TIME_SECONDS = 2.5;

export interface NatureRefs {
  vegetation: VegetationField | null;
  groundCover: GroundCoverField | null;
  ivy: IvyField | null;
  streetLamps: StreetLampField | null;
}

export class EnvironmentSystem {
  /** 受环境控制的光源（构建后填入，writeEnvironment 时直接改） */
  private hemiLight: THREE.HemisphereLight | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private fillLight: THREE.DirectionalLight | null = null;

  /** 地面与路面的着色器句柄（积雪/湿润度写入点） */
  private groundSnow: GroundShaderHandle | null = null;
  private roadSnow: GroundShaderHandle | null = null;

  /** 季节通道的各消费者（attachNature 之后填入） */
  private vegetation: VegetationField | null = null;
  private groundCover: GroundCoverField | null = null;
  private ivy: IvyField | null = null;
  private streetLamps: StreetLampField | null = null;

  /** 暮色灯火句柄（门头灯 + 窗玻璃的暖光，writeEnvironment 统一驱动） */
  private lampMat: THREE.MeshStandardMaterial | null = null;
  private glassMat: THREE.MeshStandardMaterial | null = null;

  /**
   * 屋顶积雪（共享 uniform）。
   *
   * 屋顶是关卡里最大块的"朝上表面"，按**世界法线朝上程度**混白：
   * 坡屋顶（法线 y≈0.5~0.7）挂薄雪，立面（y≈0）完全不挂，
   * 不需要额外的雪盖几何，也不会破坏原有贴图与污渍细节。
   */
  private readonly roofSnowUniform = { value: 0 };

  /**
   * 当前季节。
   *
   * 存在这里而不是只在 Game 上：地面/树/草都可能在 `applySettings` 之后
   * 才建好（玩家在主菜单就能切季节），字段先记下来，
   * 建好的一刻按当前值套用一次。
   */
  private season: SeasonPreset = SEASONS[DEFAULT_SEASON];

  private timeTarget: TimeOfDayPreset = TIME_PRESETS[DEFAULT_TIME];
  private timeCurrent: TimeOfDayPreset = cloneTime(this.timeTarget);
  private timeFrom: TimeOfDayPreset = cloneTime(this.timeTarget);
  private timeT = 1;
  /**
   * 当前请求的**档位 key**（不是 label）。
   *
   * 必须单独存：预设里的 `label` 是给人看的中文名，可能重命名、
   * 也可能两档撞名；而轮换器、设置持久化、验收脚本要的是**稳定的 key**。
   * 旧实现把 `weatherKey` 实现成 `return this.weatherTarget.label`，
   * 一旦改文案，`setWeather('overcast')` 会被误判成"已经在阴雨档"而拒绝切档。
   */
  private timeKeySrcName: string = DEFAULT_TIME;

  private weatherTarget: WeatherPreset = WEATHER_PRESETS[DEFAULT_WEATHER];
  private weatherCurrent: WeatherPreset = clonePreset(this.weatherTarget);
  private weatherFrom: WeatherPreset = clonePreset(this.weatherTarget);
  private weatherT = 1;
  private weatherKeySrcName: string = DEFAULT_WEATHER;

  /** 合成后的最终环境参数（每帧重算，复用对象） */
  private readonly env: Environment = composeEnvironment(this.timeCurrent, this.weatherCurrent);

  /**
   * 过渡速度（每秒完成的比例）。
   *
   * 0.8 ≈ 1.25 秒换完一档 —— 这是**手动切档**用的速度。
   * 自动轮换会通过 `setTransitionSeconds()` 把它拉长到数分钟级。
   */
  private weatherSpeed = 0.8;
  /** 时间维度的过渡速度。默认比天气慢 2.5 倍 —— 太阳不会几分钟走完全天 */
  private timeSpeed = 0.32;
  /**
   * 时间插值是否用线性（true）而不是 smoothstep（false）。
   *
   * ## 为什么默认 smoothstep 是错的（太阳会"抽搐"）
   *
   * smoothstep 在两端导数为 0：自动轮换里每一档都是
   * "过渡开始 → 过渡结束 → 下一档过渡开始"，于是太阳会在每个关键帧处
   * **减速到 0 再重新加速** —— 观感正是"走一下、顿一下、再走一下"。
   * 自动轮换改用 linear：上一段末尾的速度 == 下一段开头的速度，全程匀速。
   */
  private timeEaseLinear = false;

  /** 曝光倍率（由 Game 每帧乘进渲染器曝光） */
  private exposureScale = 1;

  /**
   * 天气写入用的复用对象。
   *
   * 过渡期间 writeEnvironment 每帧跑一次，若每次都 new Color/Vector3，
   * 一秒就是几百个短命对象 —— 这种分配在 60fps 下会被 GC 打成交错卡顿。
   */
  private readonly skyTmp = {
    zenith: new THREE.Color(),
    mid: new THREE.Color(),
    horizon: new THREE.Color(),
    cloudLit: new THREE.Color(),
    cloudDark: new THREE.Color(),
    sunTint: new THREE.Color(),
    coverage: 0.5,
    streak: 0,
    starAmount: 0,
  };
  private readonly sunDirTmp = new THREE.Vector3(0, 1, 0);

  constructor(
    private readonly scene: THREE.Scene,
    private readonly sky: SkySystem,
  ) {
    this.buildLighting();
  }

  // ---------------- 挂接（SceneManager 建造各分区后调用） ----------------

  /** 挂上地面/路面着色器句柄，并补一次湿润度（见 applyWetness 注释）。 */
  attachGround(groundSnow: GroundShaderHandle | null, roadSnow: GroundShaderHandle | null): void {
    this.groundSnow = groundSnow;
    this.roadSnow = roadSnow;
    this.applyWetness();
  }

  /** 挂上暮色灯火材质（门头灯 / 窗玻璃）。 */
  attachLamps(lampMat: THREE.MeshStandardMaterial | null, glassMat: THREE.MeshStandardMaterial | null): void {
    this.lampMat = lampMat;
    this.glassMat = glassMat;
  }

  /** 挂上季节通道的消费者，并按当前季节补写一次（玩家可能在主菜单就切了季）。 */
  attachNature(refs: NatureRefs): void {
    this.vegetation = refs.vegetation;
    this.groundCover = refs.groundCover;
    this.ivy = refs.ivy;
    this.streetLamps = refs.streetLamps;
    this.applySeasonFields();
  }

  /** 重新套用一次环境（玻璃等后建对象建好后补写，对应原 buildWindowGlass 末尾的调用）。 */
  refresh(): void {
    this.applyEnvironment();
  }

  // ---------------- 光照 ----------------

  private buildLighting(): void {
    const { scene } = this;

    // 天空/地面环境光：蓝天反射偏冷，地面反射偏暖
    const hemi = new THREE.HemisphereLight(
      GameConfig.world.skyMid,
      0x6b6455,
      GameConfig.world.hemiIntensity,
    );
    scene.add(hemi);

    // 太阳主光：拉开阴影层次，是整个场景明暗关系的唯一来源
    const sun = new THREE.DirectionalLight(0xfff0d2, GameConfig.world.sunIntensity);
    sun.position.copy(SUN_POS);
    sun.castShadow = true;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 280;
    const d = ARENA_SIZE * 0.62;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    /**
     * 阴影偏移（这里踩过坑，勿随手调小）。
     *
     * 偏移量与 **texel 尺寸成正比** —— 这是阴影 bias 的唯一正确标定方式。
     * **210m 场地**：覆盖 260m。若仍用 2048²，texel 12.72cm（2.92 倍）
     * —— 树影和墙体接触阴影会糊成一片，台阶阴影直接消失。所以这一轮
     * 把贴图提到 **4096²**：texel = 6.36cm，反而比 150m 时代更细（0.70 倍）。
     *   bias -0.0045 × 0.70 → **-0.0031**
     *   normalBias 0.166 × 0.70 → **0.116**
     * 不重标的症状：平地（尤其山丘的斜面上）出现大块半透明暗斑，
     * 很容易被误判成"雾太浓"。
     */
    sun.shadow.mapSize.set(4096, 4096);
    sun.shadow.bias = -0.0031;
    sun.shadow.normalBias = 0.116;
    scene.add(sun);
    scene.add(sun.target);
    sun.target.position.set(0, 0, 0);

    /**
     * 补光：白天场景只留一盏弱反向补光，把阴影面从纯黑提亮到能看清材质。
     */
    const fill = new THREE.DirectionalLight(0xbdd4e8, 0.5);
    fill.position.set(-40, 26, -34);
    scene.add(fill);

    /**
     * 保存光源引用，交给环境系统驱动。
     *
     * 为什么不在 buildLighting 里写死参数、而是统一由 writeEnvironment 写：
     * 天气预设里太阳方向/颜色/强度、半球光三个分量、雾色雾距是**成组**的，
     * 分散在两处赋值必然会有一处漏改 —— 表现是"换了天气但阴影方向没变"。
     * 现在所有环境参数只有一个写入口。
     */
    this.hemiLight = hemi;
    this.sunLight = sun;
    this.fillLight = fill;

    /// 立即套用一次默认环境，避免"构造完到第一次 update 之间"参数不一致
    this.applyEnvironment();
  }

  // ---------------- 时间 × 天气 状态机 ----------------

  /**
   * 请求切换到某一档**时间**（平滑过渡）。
   *
   * 手动切换用较快的速度（约 3 秒），因为玩家在设置里点了"黄昏"，
   * 期望的是"马上看到黄昏"，而不是"慢慢等它转过去"。
   */
  setTimeOfDay(key: string, instant = false): void {
    const preset = TIME_PRESETS[key];
    if (!preset) {
      console.warn(`[EnvironmentSystem] 未知时间档位: ${key}`);
      return;
    }
    /**
     * 同一档重复请求要幂等返回（理由同 setWeather）。
     * 比较的是 **key**，不是 label —— 见 timeKeySrcName 的注释。
     */
    if (!instant && this.timeT < 1 && this.timeKeySrcName === key) return;
    /**
     * 手动切档恢复快速过渡 + 柔和缓动（理由同 `setWeather` 的长注释）。
     *
     * 时间维度额外要把缓动切回 `smooth`：自动轮换用 `linear`
     * 是为了让太阳全程匀速不停顿，但起步太"硬"，
     * 手动切档看着像画面被猛地推了一下。
     */
    if (instant || this.timeT >= 1) {
      if (this.timeSpeed < 1 / 5) {
        this.timeSpeed = 1 / MANUAL_TIME_SECONDS;
        this.timeEaseLinear = false;
      }
    }
    this.timeFrom = cloneTime(this.timeCurrent);
    this.timeTarget = cloneTime(preset);
    this.timeKeySrcName = key;
    this.timeT = instant ? 1 : 0;
    if (instant) {
      lerpTime(this.timeTarget, this.timeTarget, 1, this.timeCurrent);
      this.applyEnvironment();
    }
  }

  /** 请求切换到某一档**天气**（平滑过渡）。
   *
   * ## 过渡速度的归属：调用方每次都要显式指定
   *
   * 这里刻意**不在方法内切换速度**。速度是"这一段过渡该走多快"的属性，
   * 由调用方（Game 的自动轮换 vs 手动切档）决定：
   * - 自动轮换：`setWeatherTransitionSeconds(dwell × 0.6)` → 慢慢演变
   * - 手动切档：`setWeatherTransitionSeconds(1.5)` → 立刻有反馈
   *
   * 如果这里偷偷改速度，两条路径就会互相覆盖 ——
   * 本项目已经因为"两处各写一次"踩过静音与 hemiIntensity 的坑。
   */
  setWeather(key: string, instant = false): void {
    const preset = WEATHER_PRESETS[key];
    if (!preset) {
      console.warn(`[EnvironmentSystem] 未知天气档位: ${key}`);
      return;
    }
    /**
     * **同一档重复请求要幂等返回**，不能重置过渡进度。
     * 自动轮换每帧都可能重复请求同一个 key；每次都把 weatherT 归零，
     * 过渡会永远卡在起点 —— 画面缓慢地来回摆动，永远到不了目标档。
     */
    if (!instant && this.weatherT < 1 && this.weatherKeySrcName === key) return;
    /**
     * ## 逐档落档（instant）时必须把速度复位回快速
     *
     * `instant` 只让**这一次**不过渡，但 `weatherSpeed` 是常驻状态 ——
     * 若它此刻是自动轮换留下的慢速（1/33 每秒），那么紧接着的
     * 下一次**非** instant 切档就会被慢速拖住。
     *
     * ## 为什么还要求 `weatherT >= 1`
     *
     * 自动轮换在推进中会连续请求同一目标档。那种情况下必须保留慢速，
     * 否则每帧都会被复位成快速，过渡变成"一帧到位"。
     */
    if (instant || this.weatherT >= 1) {
      if (this.weatherSpeed < 1 / 3) this.weatherSpeed = 1 / MANUAL_WEATHER_SECONDS;
    }
    // 存下当前实际值作为过渡起点
    this.weatherFrom = clonePreset(this.weatherCurrent);
    this.weatherTarget = clonePreset(preset);
    this.weatherKeySrcName = key;
    this.weatherT = instant ? 1 : 0;
    if (instant) {
      /**
       * 瞬时切换必须**同时更新 weatherCurrent**。
       *
       * 踩过的坑：只调 applyEnvironment() 以为光源对了就够 —— 但
       * tickWeather 在 weatherT >= 1 时直接 return，weatherCurrent 永远
       * 停在上一个档。症状极具欺骗性：光源、天空色、雾全部正确，
       * 唯独雨和落叶的光照不对（切到暴雨没雨、切到晴反而在下雨）。
       */
      lerpWeather(this.weatherTarget, this.weatherTarget, 1, this.weatherCurrent);
      this.applyEnvironment();
    }
  }

  /**
   * 设置过渡速度（秒）。用于自动轮换 —— 让环境**慢慢演变**而不是切档。
   *
   * @param weatherSeconds 天气过渡时长（秒）。0 或负数 = 用默认快速过渡
   * @param timeSeconds 时间过渡时长（秒）。太阳位置就该动得很慢
   */
  setTransitionSeconds(weatherSeconds: number, timeSeconds: number): void {
    this.setWeatherTransitionSeconds(weatherSeconds);
    this.setTimeTransitionSeconds(timeSeconds);
  }

  /** 单独设置**天气**过渡时长（秒）。 */
  setWeatherTransitionSeconds(seconds: number): void {
    this.weatherSpeed = seconds > 0 ? 1 / seconds : 0.8;
  }

  /**
   * 当前生效的过渡时长（秒）。诊断/验收用。
   *
   * 验收脚本必须能读到它 —— 否则"自动轮换把速度调慢了，
   * 导致手动切档也要等半分钟"这类问题只能靠肉眼发现。
   */
  get transitionSeconds(): { weather: number; time: number; timeEaseLinear: boolean } {
    return {
      weather: this.weatherSpeed > 0 ? 1 / this.weatherSpeed : 0,
      time: this.timeSpeed > 0 ? 1 / this.timeSpeed : 0,
      timeEaseLinear: this.timeEaseLinear,
    };
  }

  /**
   * 单独设置**时间**过渡时长（秒）。
   *
   * @param seconds 过渡时长
   * @param ease `smooth` = 两端减速（手动切档，起止柔和）；
   *             `linear` = 匀速（自动轮换，全程不停顿）
   */
  setTimeTransitionSeconds(seconds: number, ease: 'linear' | 'smooth' = 'smooth'): void {
    this.timeSpeed = seconds > 0 ? 1 / seconds : 0.32;
    this.timeEaseLinear = ease === 'linear';
  }

  /** 当前天气档位的 **key**（调试/轮换器用，如 `downpour`） */
  get weatherKeySrc(): string {
    return this.weatherKeySrcName;
  }

  /** 当前时间档位的 **key**（如 `dusk`） */
  get timeKeySrc(): string {
    return this.timeKeySrcName;
  }

  /**
   * 当前的**显示名**，如「黄昏 · 暴雨」。
   * 由合成层给出（`composeEnvironment` 里拼的）。
   */
  get weatherLabel(): string {
    return this.env.label;
  }

  /** 当前时间的显示名（如「黄昏」）—— 取自插值后的当前值，过渡中会变。 */
  get timeLabel(): string {
    return this.timeCurrent.label;
  }

  /**
   * 当前**正在渲染**的那套环境参数（过渡中也返回插值后的合成结果）。
   * Game.render 每帧读它来同步曝光与分离色调。
   */
  get currentWeather(): Environment {
    return this.env;
  }

  /** 当前时间状态（验收用：要读太阳角度） */
  get currentTime(): TimeOfDayPreset {
    return this.timeCurrent;
  }

  /** 当前是否仍在过渡中 */
  get weatherTransitioning(): boolean {
    return this.weatherT < 1;
  }

  get timeTransitioning(): boolean {
    return this.timeT < 1;
  }

  /** 曝光倍率（由 Game 每帧乘进渲染器曝光） */
  get weatherExposure(): number {
    return this.exposureScale;
  }

  // ---------------- 季节 ----------------

  /**
   * 一键切换季节（春 / 夏 / 秋 / 冬）。
   *
   * 一个季节同时决定五件事（见 `seasonPresets`）：
   * 树冠色相与落叶比例、地被草色与覆雪、地面/路面积雪、环境色温与曝光。
   * 全部是 uniform 写入，**不重建几何、不重新编译材质** —— 切季是即时的。
   *
   * 飘落物不在这里改：那是 `setLeafStyle` 的职责，由 Game 在应用设置时
   * 一起写入（季节是一键的"组合动作"，由上层按季节表把 leafStyle 一起设）。
   */
  setSeason(key: SeasonKey): void {
    this.season = SEASONS[key] ?? SEASONS[DEFAULT_SEASON];
    this.applySeasonFields();
    /**
     * 光/雾/曝光是 `applyEnvironment` 的产物（compose 后再叠季节修正），
     * 改完季节必须重跑一次合成，否则要等到下一次天气/时间过渡才生效。
     */
    this.applyEnvironment();
  }

  /** 把季节的"体量"通道写进各子系统（不含光雾，那走 applyEnvironment）。 */
  private applySeasonFields(): void {
    const s = this.season;
    this.groundSnow?.setSnow(s.snowCover);
    /// 路面踩化：给 1 会把路缘和裂缝全糊掉，看不出这是路
    this.roadSnow?.setSnow(s.snowCover * s.roadSnowScale);
    this.groundCover?.setSeason(s.groundCoverTint, s.groundCoverSnow, s.flowers);
    this.vegetation?.setSeason(s.foliageTint, s.foliageKeep, s.accent);
    /**
     * 爬山虎复用**阔叶**的落叶通道：地锦和院子里的阔叶树一样是
     * 落叶藤本（冬天只剩褐色细茎），另开一个 `ivyKeep` 字段只会多一处漏同步。
     */
    this.ivy?.setSeason(s.foliageTint, s.foliageKeep.broadleaf);
    /// 屋顶比地面薄一点（斜面上雪挂不住那么厚）
    this.roofSnowUniform.value = s.snowCover * 0.92;
  }

  /** 当前季节（设置回显 / 验收读取）。 */
  get seasonInfo(): {
    key: SeasonKey;
    snowCover: number;
    roadSnow: number;
    groundCoverSnow: number;
    foliageKeep: { pine: number; broadleaf: number; birch: number; bamboo: number };
    foliageTint: [number, number, number];
    accent: { color: [number, number, number] | null; start: number; amount: number };
  } {
    const s = this.season;
    return {
      key: s.key,
      snowCover: s.snowCover,
      roadSnow: s.snowCover * s.roadSnowScale,
      groundCoverSnow: s.groundCoverSnow,
      foliageKeep: s.foliageKeep,
      foliageTint: s.foliageTint,
      /**
       * 强调树读**植被场**里的实时状态，而不是季节表。
       * 验收脚本读这里就能抓到"表改了、树没变"的漏接线。
       */
      accent: this.vegetation?.seasonState.accent ?? { color: null, start: 1, amount: 0 },
    };
  }

  /**
   * 给屋顶材质补一层"季节积雪"。
   *
   * ## 为什么要链式接在 `onBeforeCompile` 上
   *
   * 屋顶材质后面还会被 `applyEnvDetail` 接管（贴图污渍 + 法线扰动），
   * 它同样写 `material.onBeforeCompile`。直接覆盖会让污渍静默消失；
   * 而 `applyEnvDetail` 本身已经实现了"串联调用 previous"，
   * 所以我们只要在它**之前**挂上自己的补丁，就能两头都保留。
   *
   * ## 为什么注入在 `dithering_fragment`
   *
   * `applyEnvDetail` 已经替换了 `color_fragment`，同一个锚点第二次 replace
   * 会找不到目标字符串而**静默失效**（replace 不报错）。`dithering_fragment`
   * 是整段片元里没人碰过的锚点，位于所有光照之后 —— 正好适合"往最终颜色
   * 上叠雪"，而且不需要了解 PBR 的中间量。
   */
  patchRoofSnow(material: THREE.MeshStandardMaterial): void {
    const previous = material.onBeforeCompile;
    const uniform = this.roofSnowUniform;

    material.onBeforeCompile = (shader, renderer) => {
      previous?.call(material, shader, renderer);
      shader.uniforms.uRoofSnow = uniform;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          varying vec3 vRoofNrmW;`,
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `#include <begin_vertex>
          vRoofNrmW = normalize(mat3(modelMatrix) * objectNormal);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          varying vec3 vRoofNrmW;
          uniform float uRoofSnow;`,
        )
        .replace(
          '#include <dithering_fragment>',
          /* glsl */ `{
            float upK = clamp(vRoofNrmW.y, 0.0, 1.0);
            /// 0.32→0.78：坡屋顶（y≈0.5~0.7）挂薄雪，立面完全不挂
            float snowK = uRoofSnow * smoothstep(0.32, 0.78, upK);
            if (snowK > 0.001) {
              /**
               * 保留 25% 原亮度再叠雪色：纯 mix 到常数会让屋顶变成
               * 一块不受光的白板，暗面与背面也一样亮。
               */
              vec3 snowTone = vec3(0.62, 0.66, 0.72);
              gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.25 + snowTone, snowK);
            }
          }
          #include <dithering_fragment>`,
        );
    };
    material.needsUpdate = true;
  }

  /**
   * 阴影质量（玩家设置）。size = 0 表示关闭投影。
   *
   * 改 `mapSize` 之后**必须把旧的 shadow.map 释放并置空**：
   * Three 只在 `shadow.map === null` 时才按新尺寸重新分配纹理，
   * 否则继续复用那张 4096² 的旧纹理 —— 表现就是"滑块拖到底，
   * 画面和显存都没变化"。
   *
   * `off` 走 `castShadow = false`：整个深度 pass 不再执行，
   * 这是弱机上除后处理之外最值钱的一档。
   */
  setShadowQuality(size: number): void {
    const sun = this.sunLight;
    if (!sun) return;
    if (size <= 0) {
      sun.castShadow = false;
      return;
    }
    if (sun.shadow.map && sun.shadow.mapSize.x !== size) {
      sun.shadow.map.dispose();
      sun.shadow.map = null as unknown as THREE.WebGLRenderTarget;
    }
    sun.shadow.mapSize.set(size, size);
    sun.castShadow = true;
    /**
     * 只重算 texel 密度，**不动阴影相机的世界覆盖范围**：
     * 降档如果顺带缩小覆盖，远处的影子会直接消失（比锯齿难看得多）。
     * needsUpdate 让 Three 在下一帧按新尺寸重分配纹理。
     */
    sun.shadow.needsUpdate = true;
  }

  // ---------------- 每帧推进与唯一写入口 ----------------

  /**
   * 每帧推进**时间与天气**两套过渡，然后重新合成环境（原 tickEnvironment）。
   *
   * ## 为什么进度用 t 而不是"每帧 lerp 固定比例"
   *
   * 前者与帧率无关（0.8/秒 就是 1.25 秒换完），后者在 144Hz 下会比 60Hz 快 2.4 倍。
   *
   * ## 为什么要先推进再合成
   *
   * 合成是纯函数（`composeEnvironment`），它读的是两个 `current`。
   * 如果先合成再推进，画面会比状态晚一帧 —— 手动切档时会明显"卡一下"。
   */
  tick(dt: number): void {
    let dirty = false;

    if (this.timeT < 1) {
      this.timeT = Math.min(1, this.timeT + dt * this.timeSpeed);
      const t = this.timeT;
      /**
       * 缓动方式由 `timeEaseLinear` 决定 —— 自动轮换用线性（太阳匀速滑行），
       * 手动切档用 smoothstep（起止柔和，避免"啪"地跳到黄昏）。
       */
      const k = this.timeEaseLinear ? t : t * t * (3 - 2 * t);
      lerpTime(this.timeFrom, this.timeTarget, k, this.timeCurrent);
      dirty = true;
    }

    if (this.weatherT < 1) {
      this.weatherT = Math.min(1, this.weatherT + dt * this.weatherSpeed);
      const t = this.weatherT;
      /**
       * 天气可以放心用 smoothstep：云量的变化本来就该"起势慢、中间快、
       * 收尾慢"，而且天气档之间切换是**不连续的事件**。
       */
      lerpWeather(this.weatherFrom, this.weatherTarget, t * t * (3 - 2 * t), this.weatherCurrent);
      dirty = true;
    }

    if (dirty) this.applyEnvironment();
  }

  /**
   * 把合成好的环境参数写进 Three 的具体对象。
   *
   * **这是整个环境系统唯一的写入口。**
   * 时间、天气、玩家手动切档、验收脚本快进 —— 全部最终汇到这里。
   */
  private applyEnvironment(): void {
    const w = this.env;
    composeEnvironment(this.timeCurrent, this.weatherCurrent, this.env);
    /**
     * 季节修正（色温 / 雾色 / 曝光）必须紧跟在 compose 之后。
     *
     * 它是**纯乘法**（每次都从合成原值重算，不是累乘），所以过渡期间
     * 每帧调用安全；而且它挂在这个唯一写入口上，手动切档、自动轮换、
     * 验收快进都会自动带上季节，没有第二条路会漏。
     */
    applySeasonToEnvironment(w, this.season);
    this.writeEnvironment(w);
  }

  /** 把合成结果写进 Three 对象（单一写入口，见 applyEnvironment）。 */
  private writeEnvironment(w: Environment): void {
    const { scene } = this;

    /// 1. 雾：颜色 + 距离。雾色必须与天空地平线色接近，否则远景会出现一条色带
    if (scene.fog instanceof THREE.Fog) {
      toLinearColor(w.fogColor, scene.fog.color);
      scene.fog.near = w.fogNear;
      scene.fog.far = w.fogFar;
    }
    /// background 是"穹顶没画到"的兜底色，取地平线色保证不突兀
    toLinearColor(w.skyHorizon, scene.background as THREE.Color);

    /// 2. 天空穹顶：三档色 + 云量 + 云色
    const skyDome = this.sky.dome;
    if (skyDome) {
      /**
       * 复用同一个颜色对象，避免每次调 applyEnvironment 都分配 5 个 Color。
       * 过渡期间这个函数每帧都跑，高频分配会喂 GC。
       */
      toLinearColor(w.skyZenith, this.skyTmp.zenith);
      toLinearColor(w.skyMid, this.skyTmp.mid);
      toLinearColor(w.skyHorizon, this.skyTmp.horizon);
      toLinearColor(w.cloudBright, this.skyTmp.cloudLit);
      toLinearColor(w.cloudDark, this.skyTmp.cloudDark);
      /// 太阳圆盘/光晕与地面受光同一个色系（黄昏时整颗太阳是橙金的）
      toLinearColor(w.sunColor, this.skyTmp.sunTint);
      this.skyTmp.coverage = w.cloudCoverage;
      this.skyTmp.streak = w.cloudStreak;
      /// 星点随时间的 starAmount 淡入淡出（夜晚 1、白天 0）
      this.skyTmp.starAmount = w.starAmount;
      skyDome.applyParams(this.skyTmp);

      /// 太阳方向变了，穹顶的圆盘/银边/Mie 都要跟着走
      const [sx, sy, sz] = w.sunDir;
      this.sunDirTmp.set(sx, sy, sz);
      skyDome.setSunDirection(this.sunDirTmp);
    }

    /// 3. 半球光
    if (this.hemiLight) {
      toLinearColor(w.hemiSky, this.hemiLight.color);
      toLinearColor(w.hemiGround, this.hemiLight.groundColor);
      this.hemiLight.intensity = w.hemiIntensity;
    }

    /// 4. 太阳：颜色 + 强度 + **位置**（方向乘距离）
    if (this.sunLight) {
      toLinearColor(w.sunColor, this.sunLight.color);
      this.sunLight.intensity = w.sunIntensity;
      /**
       * 太阳位置 = 方向 × 距离（SUN_DISTANCE = SUN_POS 的模长）。
       * 只改方向不改模长，阴影相机的覆盖范围就不会变。
       */
      const [dx, dy, dz] = w.sunDir;
      this.sunLight.position.set(dx * SUN_DISTANCE, dy * SUN_DISTANCE, dz * SUN_DISTANCE);
    }

    /// 5. 补光：阴天补光更明显（阴影里要能看清），强光下减半避免冲淡对比
    if (this.fillLight) {
      /**
       * 夜晚把补光压到三成：白天 0.44 相对太阳（最高 5.0）很弱；
       * 夜里月光只有 0.35 时同样的补光反而成了主光 —— 白墙面会被照得像白天。
       */
      /**
       * 光影增强：补光略收一点（强光 0.30→0.26，阴雨 0.50→0.44）。
       * 太阳已经提高了一档，若补光不降，受光面与阴影面的亮度差会被
       * "一起提亮"抹平；收补光才能把树影、墙影压出层次。
       */
      const fillBase = w.sunIntensity > 3.5 ? 0.26 : 0.44;
      this.fillLight.intensity = fillBase * (1 - 0.7 * w.starAmount);
    }

    /// 6. 曝光跟环境走（暴雨要提亮一点，否则雨幕把画面压死）
    this.exposureScale = w.exposure;

    /**
     * 6.5 IBL 压暗 —— 夜晚的关键一步。
     *
     * `scene.environment` 的贴图是**加载时按白天天空烘焙的**，不随时间
     * 重烘。到了夜晚天空已黑透，IBL 却仍在用白天的天光从上方照亮屋顶、
     * 树冠 —— 表现是"夜空很黑，但房子亮得像开着探照灯"。
     * 用 environmentIntensity 把 IBL 按 starAmount 压下去（夜晚 ≈0.04 倍）。
     * 白天再统一收 6%：阴影里的天光反射少一点，直射/阴影的层次更清楚。
     */
    scene.environmentIntensity =
      this.sky.envBaseIntensity *
      (1 - 0.06 * (1 - w.starAmount)) *
      (1 - 0.95 * w.starAmount);

    /// 7. 地面湿滑（雨天积水与反光）
    this.applyWetness();

    /**
     * 8. 暮色灯火：太阳越低，门头灯与窗内暖光越亮。
     *
     * 按**太阳高度**做渐变：afternoon 仰角 34°（sin≈0.56）完全不亮，
     * 黄昏 12° 亮到约 75%，夜晚 8° 亮满 —— 黄昏进村时一排暖窗，
     * 夜里整条街只剩窗户与门灯的光，就是参考图的气质。
     */
    const sunY = w.sunDir[1];
    const evening = Math.min(1, Math.max(0, (0.42 - sunY) / 0.28));
    /**
     * 光影增强：门头灯/窗灯自发光提高一档（2.4→3.0，1.6→2.0）。
     * 有更强泛光的配合，黄昏的暖窗与灯笼会在冷色街道上"亮出来"。
     */
    if (this.lampMat) this.lampMat.emissiveIntensity = 3.0 * evening;
    if (this.glassMat) this.glassMat.emissiveIntensity = 2.0 * evening;
    this.streetLamps?.setNight(evening);
  }

  /**
   * 地面湿润度（唯一的写入点）。
   *
   * ## 为什么单独抽一个方法
   *
   * `buildLighting()` 在 buildGround() **之前**跑，会先调一次
   * `applyEnvironment()` —— 那时两个地面句柄还是 null。所以建完地面
   * 必须自己再补一次（attachGround 里调），否则"一进游戏是晴天、
   * 雨在转但地面一直干"，直到下一次天气过渡才突然变湿。
   *
   * ## 为什么乘 `(1 - snowCover)`
   *
   * 冬天的雪盖住地面，没有水面可以照。让雪和湿共享同一个通道，
   * 天然互斥，不用在季节表里多维护一个 wetness 字段。
   *
   * 反射色取**地平线色**而不是天顶色：水面照到的主要是低空的天。
   */
  private applyWetness(): void {
    const wet = this.env.wetness * (1 - this.season.snowCover);
    this.groundSnow?.setWetness(wet);
    this.roadSnow?.setWetness(wet);
    this.groundSnow?.setSkyTint(this.env.skyHorizon, this.env.skyMid);
    this.roadSnow?.setSkyTint(this.env.skyHorizon, this.env.skyMid);
  }

  // ---------------- 诊断快照（验收工具用） ----------------

  /**
   * 湿地状态快照（诊断/验收用）。
   *
   * 验收脚本无法从像素上分辨"地面只是暗"还是"积水在反光"；
   * 有了这个只读快照，脚本可以断言"暴雨 applied=1、冬天 applied=0"。
   */
  get wetnessInfo(): { weather: number; applied: number; snowCover: number } {
    return {
      weather: this.env.wetness,
      applied: this.env.wetness * (1 - this.season.snowCover),
      snowCover: this.season.snowCover,
    };
  }

  /**
   * 合成环境快照（验收工具用）。
   *
   * 验收要断的不变量（天气只缩放天光、不改天光色相；太阳方向只由时间决定）
   * 仍是产品语义，只是观测点回升到合成层 —— 把唯一合成源按快照暴露出来，
   * 而不是让工具去逆向灯光对象（灯光颜色经过 sRGB→linear 转换，比值判据会被 gamma 扭曲）。
   */
  get envInfo(): {
    label: string;
    sunDir: [number, number, number];
    sunColor: [number, number, number];
    sunIntensity: number;
    hemiSky: [number, number, number];
  } {
    const w = this.env;
    return {
      label: w.label,
      sunDir: [w.sunDir[0], w.sunDir[1], w.sunDir[2]],
      sunColor: [w.sunColor[0], w.sunColor[1], w.sunColor[2]],
      sunIntensity: w.sunIntensity,
      hemiSky: [w.hemiSky[0], w.hemiSky[1], w.hemiSky[2]],
    };
  }

  /** 阴影相关的只读状态（SceneManager.qualityInfo 用）。 */
  get shadowInfo(): { shadowMapSize: number; shadowOn: boolean } {
    const sun = this.sunLight;
    return {
      shadowMapSize: sun?.shadow.mapSize.x ?? 0,
      shadowOn: sun?.castShadow ?? false,
    };
  }
}
