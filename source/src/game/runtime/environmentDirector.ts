import { DEFAULT_WEATHER } from '../infrastructure/data/weatherPresets';
import { DEFAULT_TIME, TIME_CYCLE } from '../infrastructure/data/timePresets';
import { StageCycler, WEATHER_CYCLE } from './weather/weatherCycler';
import type { SceneManager } from './SceneManager';

/**
 * 环境轮换导演（EnvironmentDirector）。
 *
 * 从 Game.ts 拆出来的独立系统：管**时间 × 天气**两条独立轮换线的
 * 「自动/手动开关、停留倍率、过渡节奏、验收快进」。
 *
 * 它不碰 Three 对象，只通过 SceneManager 的公开方法落档；
 * 真正的写入口仍是 SceneManager 的 applyEnvironment。
 *
 * ## 两个维度为什么各有一个开关
 *
 * 共用会出现"我只想固定时间、天气继续变"表达不出来 ——
 * 而这恰恰是最常见的诉求（"让天一直下着雨，我想看看太阳慢慢落"）。
 * 两个开关相互独立，四种组合都可达。
 */

export interface EnvironmentSettings {
  autoWeather: boolean;
  weatherKey: string;
  weatherDwellScale: number;
  autoTime: boolean;
  timeKey: string;
  timeDwellScale: number;
}

export class EnvironmentDirector {
  /**
   * 天气轮换器（云 / 雨 / 雾）。
   *
   * 起始档跟随 SceneManager 的默认档，避免"进游戏第一秒就跳一次"。
   */
  private readonly weatherCycler = new StageCycler(WEATHER_CYCLE, DEFAULT_WEATHER);

  /**
   * 时间轮换器（太阳高度与方位）。
   *
   * **与天气是两条完全独立的计时线** —— 这是本次重构的核心。
   * 它们可以同时推进、也可以各自被单独钉住：
   * 玩家想要"黄昏 + 暴雨"，就是 `setTimeOfDay('dusk')` 配 `setWeather('downpour')`，
   * 不再需要预设表里存在 "dusk+downpour" 这一档。
   */
  private readonly timeCycler = new StageCycler(TIME_CYCLE, DEFAULT_TIME);

  /**
   * 是否允许自动推进环境。
   *
   * 一旦有人手动 `setWeather` / `setTimeOfDay`（验收脚本逐档遍历、
   * 未来的场景脚本触发天气），就关掉对应维度的自动轮换 ——
   * 让"我设的档位"保持住。
   * 想恢复自动就调 `setAutoWeather(true)` / `setAutoTime(true)`。
   *
   * 这个开关是**必须**的：没有它，验收脚本设完 dusk 再等 40 秒，
   * 时间会自己跑到下一档，断言结果取决于跑了多久，等于测不出东西。
   *
   * ## 为什么两个维度各有一个开关，而不是共用一个
   *
   * 见文件头。
   */
  private autoWeather = true;
  private autoTime = true;

  constructor(private readonly world: SceneManager) {}

  /**
   * 手动切换天气（会关闭天气自动轮换）。
   *
   * 这是对外的唯一天气入口 —— UI、场景脚本、调试钩子都走这里，
   * 而不是直接拿 sceneManager 调（那样会自动轮换状态不同步）。
   *
   * @param instant true = 立刻落档（验收脚本/设置界面用）；
   *                false = 按当前过渡速度平滑过去（轮换/脚本用）
   */
  setWeather(key: string, instant = false): void {
    this.autoWeather = false;
    /**
     * 过渡速度由 `SceneManager.setWeather` 自己恢复成快速（那才是唯一归属地，
     * 见它的注释）。这里**不重复设置** —— 两处各写一次就会互相覆盖，
     * 本项目已经在静音与 hemiIntensity 上踩过这个坑。
     */
    this.world.setWeather(key, instant);
    this.weatherCycler.reset(key);
  }

  /**
   * 手动切换时间（会关闭时间自动轮换）。与 `setWeather` 完全对称。
   *
   * 太阳位置随过渡平滑移动 —— 这正是用户要的"太阳的位置随着慢慢动"。
   * 过渡速度同样由 SceneManager 自己恢复（手动 2.5 秒 / 自动 dwell 级）。
   */
  setTimeOfDay(key: string, instant = false): void {
    this.autoTime = false;
    this.world.setTimeOfDay(key, instant);
    this.timeCycler.reset(key);
  }

  /** 开关自动天气轮换。开启时把轮换器对齐到当前档，避免立刻跳档。 */
  setAutoWeather(enabled: boolean): void {
    this.autoWeather = enabled;
    if (enabled) this.weatherCycler.reset(this.world.weatherKeySrc);
  }

  /** 开关自动时间轮换（太阳继续走 / 钉住不动）。 */
  setAutoTime(enabled: boolean): void {
    this.autoTime = enabled;
    if (enabled) this.timeCycler.reset(this.world.timeKeySrc);
  }

  /** 设置天气轮换的停留时长倍率（设置界面用） */
  setWeatherDwellScale(scale: number): void {
    this.weatherCycler.setDwellScale(scale);
  }

  /** 设置时间轮换的停留时长倍率（设置界面用） */
  setTimeDwellScale(scale: number): void {
    this.timeCycler.setDwellScale(scale);
  }

  /**
   * 应用设置里的时间 / 天气部分（Game.applySettings 的一部分）。
   *
   * 3. **环境（时间 + 天气）**：`auto*` 与 `*Key` 必须**一起**判断。
   *    只设 key 不设 auto 会出现"玩家选晴天但轮换照跑"，
   *    反之则是"关掉轮换但停在一个没选过的档"。
   *    **时间与天气各自独立处理** —— 玩家可以"天气一直阴着，但让太阳慢慢走"。
   */
  applySettings(s: EnvironmentSettings): void {
    this.weatherCycler.setDwellScale(s.weatherDwellScale);
    this.timeCycler.setDwellScale(s.timeDwellScale);
    this.wireAutoTransitions();

    /**
     * ## 为什么两个维度都用 `instant = true`
     *
     * 玩家在设置里点"黄昏"，期望的是"现在就是黄昏"，
     * 而不是"从现在开始花几分钟慢慢转过去"。
     * `instant` 只影响这一个动作；之后自动轮换的档间过渡
     * 仍然是缓慢的（那由 `wireAutoTransitions` 设置的过渡时长决定）。
     */
    if (s.autoWeather) {
      this.world.setWeather(s.weatherKey, true);
      this.setAutoWeather(true);
    } else {
      /**
       * 固定模式：只套用该档，轮换器**不推进**。
       *
       * 注意顺序：显式写 `autoWeather = false` 而不是靠 setWeather 副作用 ——
       * 让"这个分支就是要停住"这件事一眼可见。
       */
      this.autoWeather = false;
      this.world.setWeather(s.weatherKey, true);
      this.weatherCycler.reset(s.weatherKey);
    }

    if (s.autoTime) {
      this.world.setTimeOfDay(s.timeKey, true);
      this.setAutoTime(true);
    } else {
      this.autoTime = false;
      this.world.setTimeOfDay(s.timeKey, true);
      this.timeCycler.reset(s.timeKey);
    }
  }

  /** 自动轮换是否开启（天气维度） */
  get autoWeatherEnabled(): boolean {
    return this.autoWeather;
  }

  /** 自动轮换是否开启（时间维度） */
  get autoTimeEnabled(): boolean {
    return this.autoTime;
  }

  /**
   * 环境轮换的只读快照（HUD / 验收用）。
   *
   * 两个维度各自给出 `current/next/remaining`，外加当前**显示名**。
   * 验收脚本要能分别断言"时间在推进"和"天气在推进"，
   * 合并成一个大字符串就没法断言了。
   */
  get weatherCycleInfo(): {
    current: string;
    next: string;
    remaining: number;
    dwell: number;
    auto: boolean;
    switches: number;
    label: string;
    time: {
      current: string;
      next: string;
      remaining: number;
      dwell: number;
      auto: boolean;
      switches: number;
    };
  } {
    return {
      current: this.weatherCycler.currentKey,
      next: this.weatherCycler.nextKey,
      remaining: this.weatherCycler.remaining,
      dwell: this.weatherCycler.dwell,
      auto: this.autoWeather,
      switches: this.weatherCycler.switchCount,
      label: this.world.weatherLabel,
      time: {
        current: this.timeCycler.currentKey,
        next: this.timeCycler.nextKey,
        remaining: this.timeCycler.remaining,
        dwell: this.timeCycler.dwell,
        auto: this.autoTime,
        switches: this.timeCycler.switchCount,
      },
    };
  }

  /**
   * 环境推进的**唯一闸门**（时间与天气共用一次调用）。
   *
   * `Game.update()`（每帧真实推进）与 `advanceWeatherFor()`（验收快进）
   * 都必须走这里 —— 否则快进会绕开 `auto*` / `freeze` /
   * 状态这三个条件，于是"关闭自动轮换后不该切档"这条永远测不出来
   * （第一版快进是直接驱动 cycler 的，测试当场 FAIL 暴露了这点）。
   *
   * 这与项目铁律一致：**工具必须调产品代码，不能为构造场景重写一遍逻辑**。
   * 重写过的测不到真问题。
   *
   * @param dt 帧间隔（秒）
   * @param canAdvance 当前状态是否允许推进（只有 Playing 允许）
   * @param frozen 视觉时钟是否被冻结（验收工具用，冻结时环境也停走）
   * @returns 这一帧实际发生的切换（`weather` / `time`，各自可能为 null）
   */
  tick(
    dt: number,
    canAdvance: boolean,
    frozen = false,
  ): { weather: string | null; time: string | null } {
    const none = { weather: null, time: null };
    if (!canAdvance || frozen) return none;

    let weather: string | null = null;
    let time: string | null = null;

    if (this.autoWeather) {
      const next = this.weatherCycler.tick(dt);
      if (next) {
        this.world.setWeather(next);
        /**
         * 切档后立刻重算过渡时长：新一段"缓慢演变"的节奏
         * 应该跟着新档的 dwell 走，而不是沿用上一档的。
         */
        this.world.setWeatherTransitionSeconds(
          Math.max(4, this.weatherCycler.dwell * 0.6),
        );
        weather = next;
      }
    }

    if (this.autoTime) {
      const next = this.timeCycler.tick(dt);
      if (next) {
        this.world.setTimeOfDay(next);
        /**
         * 时间维度的过渡时长 = 新档的 dwell，配 linear 缓动。
         * 于是太阳匀速滑行、在抵达的同时开始下一段 —— 见 wireAutoTransitions。
         */
        this.world.setTimeTransitionSeconds(this.timeCycler.dwell, 'linear');
        time = next;
      }
    }

    return { weather, time };
  }

  /**
   * 快进轮换器（**仅验收工具用**）。
   *
   * 真实等待一轮时间要 470 秒、天气要 230 秒 —— 验收脚本跑不动。
   * 这里按 0.25s 一段逐段调用**同一个 tick 闸门**，
   * 所以验的是真实逻辑（含 auto* / 状态限制），不是模拟。
   *
   * 返回这段时间内发生的切换序列（对应维度的 auto 为 false 时必然是空数组）。
   */
  advanceWeatherFor(seconds: number): { weather: string[]; time: string[] } {
    const out = { weather: [] as string[], time: [] as string[] };
    const STEP = 0.25;
    let left = seconds;
    while (left > 1e-6) {
      const dt = Math.min(STEP, left);
      left -= dt;
      const r = this.tick(dt, true);
      if (r.weather) out.weather.push(r.weather);
      if (r.time) out.time.push(r.time);
    }
    return out;
  }

  /**
   * 把"缓慢演变"的过渡时长接进 SceneManager。
   *
   * ## 为什么过渡时长要等于下一档的停留时长（而不是随便给个值）
   *
   * 轮换的语义是"这一帧切到下一目标档"，过渡是**朝目标逼近的过程**。
   * 如果过渡比停留短，就会"转完了干等着"—— 太阳走到位然后停住，
   * 玩家会看到明显的"到点一顿"。
   * 如果过渡比停留长，下一档又来了，太阳永远追不上目标，越走越偏。
   *
   * 取"等长"（过渡时长 = 下一档 dwell）恰好让太阳**不停地在走**：
   * 抵达下一档的同一刻，下一段过渡开始。这就是匀速滑行。
   *
   * ## 为什么天气给的是 dwell × 0.6
   *
   * 天气不是匀速运动，它是"一场雨下起来 → 下完 → 停"。
   * 留 40% 的静止时间让玩家看清"现在是什么天气"，
   * 否则云量一直在动，反而看不出档位。
   */
  private wireAutoTransitions(): void {
    /**
     * 用当前档的 dwell 估算下一段过渡时长。
     *
     * 之所以不精确取"下一档"的 dwell：轮换器随时可能被手动 reset 到别的档，
     * 而这里只是"给一个大致对的节奏"。每帧重算的开销可以忽略，
     * 但不是每帧都要调 —— 只在设置变化与每次切档后调一次即可。
     */
    const timeDwell = this.timeCycler.dwell;
    const weatherDwell = this.weatherCycler.dwell;
    this.world.setTimeTransitionSeconds(timeDwell, 'linear');
    this.world.setWeatherTransitionSeconds(Math.max(4, weatherDwell * 0.6));
  }
}