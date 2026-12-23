/**
 * 环境轮换器（时间 / 天气共用，**纯逻辑，零依赖**）。
 *
 * ## 为什么是一个泛化状态机而不是两套
 *
 * 拆分之后「时间」与「天气」是两个互相独立、但**推进机制完全相同**的维度：
 * 都是"一份 key 序列 + 每档停留时长"，都是"到点切下一档"。
 *
 * 如果各写一份，两份的 bug 会不一样：一份把余数带走、另一份没带走，
 * 于是时间维度在 144Hz 下比天气维度快一帧一圈 —— 这种差异只有在
 * 长时间运行后才会显形，排查成本极高。共用同一台状态机从源头杜绝。
 *
 * 差异只在**数据**（`TIME_CYCLE` vs `WEATHER_CYCLE`）和**过渡速度**上。
 *
 * ## 为什么要单独一个模块
 *
 * `SceneManager.setWeather()/setTimeOfDay()` 只负责"把某一档套上去"，
 * 它不知道"该什么时候换"。如果把计时也塞进 SceneManager，
 * 那个类就同时管了"渲染参数"和"关卡节奏"两件不相干的事 ——
 * 而且会变成**只能靠跑浏览器才能验证**的代码。
 *
 * 这里抽成一个不 import three / 不碰 SceneManager 的小状态机：
 * 输入 `dt`，输出"这一帧该切到哪一档（或者不切）"。
 * 于是可以用 `tools/run.mjs time` / `weather` 在 Node 里跑几万帧做确定性验证。
 *
 * ## 计时规则
 *
 * 每个档位给一个 `dwell`（停留秒数）。累计到 dwell 就切下一档。
 *
 * 切换时**把余数带走**而不是归零：
 * `elapsed = 0` 的做法会让每次切换的时机都往后拖最多一帧，
 * 6 档转一圈就累计 6 帧误差，30Hz 与 144Hz 下同一天的天气会对不上。
 *
 * 但如果某次 dt 巨大（切后台回来），余数可能一下子跨过好几档。
 * 那种情况下把余数清掉，保证**一帧最多发一次切换**——
 * 同一帧连发多次 setWeather 只会让最后一次生效，反而更乱。
 */

/** 一档环境在轮换表里的定义。 */
export interface StageDef {
  /** 对应预设表的 key（TIME_PRESETS / WEATHER_PRESETS） */
  key: string;
  /** 停留秒数（从切过去那一刻算起，含过渡动画时间） */
  dwell: number;
}

/**
 * 天气轮换表：一场"天气叙事"，一圈约 4 分钟。
 *
 * 顺序不是随便排的 —— 它必须读起来像一个**连贯的天气演变**：
 *
 *   overcast 阴雨  →  downpour 暴雨  →  stormBreak 雨后神光
 *        ↑                                      ↓
 *     clear 晴   ←   drizzle 细雨  ←───────────
 *
 * 即：阴下来 → 越下越大 → 雨停太阳破云（光柱最漂亮的一档）→
 * 只剩细雨 → 彻底放晴 → 又阴下来。
 *
 * ## 为什么这里**没有** dusk（黄昏）
 *
 * 这是本次重构的核心：黄昏是**时间**，不是天气。
 * 旧表把两者混在一起，直接后果是**黄昏不可能下雨** ——
 * 表里没有 "dusk+downpour" 这一档，想表达"暴雨中的黄昏"
 * 就必须再塞一档，组合数从 5+1 变成 5×N，组合爆炸。
 *
 * 现在黄昏在 `TIME_CYCLE` 里，与天气正交：
 * 任何时间都能配任何天气。
 *
 * ## 为什么把 stormBreak 排在 downpour 后面
 *
 * 那一档的体积光强度是全套最高的（0.85），云量又刚好 0.50 能开缝。
 * 它只有在"刚下完大雨、空气还湿"的语境里才合理；单独拎出来会被当成滤镜。
 *
 * 薄雾（fog）插在暴雨与神光之间：雨幕停成雾、雾再被光撕开，
 * 这个"暴雨 → 薄雾 → 云缝透光"的顺序比"暴雨直接放晴"更像真实的天气推进。
 */
export const WEATHER_CYCLE: readonly StageDef[] = [
  { key: 'overcast', dwell: 55 },
  { key: 'downpour', dwell: 45 },
  { key: 'fog', dwell: 40 },
  { key: 'stormBreak', dwell: 35 },
  { key: 'drizzle', dwell: 35 },
  { key: 'clear', dwell: 60 },
];

/** 天气一圈总时长（秒）。 */
export const WEATHER_CYCLE_TOTAL = WEATHER_CYCLE.reduce((s, x) => s + x.dwell, 0);

/**
 * 停留时长倍率：0.25 = 快（演示/验收用），1 = 默认，4 = 慢。
 *
 * 支持倍率是为了让玩家能"看得到天气在变"——
 * 默认一圈 270 秒，刚进游戏的人很可能半小时都察觉不到环境变化；
 * 调到 0.25× 时一圈只要 67.5 秒，一眼就能看出这套系统在工作。
 *
 * 实现放在 StageCycler 内部而不是改 WEATHER_CYCLE 的常量：
 * 后者是**模块级共享数据**，改它会污染所有实例（包括验收脚本看到的表）。
 */
export class StageCycler {
  private readonly stages: readonly StageDef[];
  private index = 0;
  private elapsed = 0;
  /** 累计发过多少次切换（调试/验收用） */
  private switches = 0;
  /** 停留时长倍率（tick 内部把 elapsed 与 dwell 都除以它，见 tick） */
  private dwellScale = 1;

  constructor(stages: readonly StageDef[], startKey?: string) {
    if (stages.length === 0) throw new Error('StageCycler: 轮换表不能为空');
    this.stages = stages;
    if (startKey !== undefined) {
      const i = stages.findIndex((s) => s.key === startKey);
      /**
       * 找不到就从头开始，不抛错 —— 轮换表是可配置的，
       * 调用方传一个这表里没有的起始档（比如手动切到了某个表外档）时，
       * 游戏应该继续跑，而不是崩掉。
       */
      this.index = i >= 0 ? i : 0;
    }
  }

  /**
   * 推进计时。返回"这一帧需要切换到的档位 key"，不需要切换则返回 null。
   *
   * 调用方负责真正执行 `setWeather/setTimeOfDay` —— 本模块不碰渲染。
   */
  tick(dt: number): string | null {
    if (!(dt > 0)) return null;
    this.elapsed += dt;
    /**
     * 比较的是**有效停留时长**（原始 dwell × 倍率），
     * elapsed 里累计的始终是真实秒数 —— 这样改倍率时不需要
     * 换算已累计的量，玩家一拖滑块立刻按新节奏走。
     */
    const curDwell = this.stages[this.index].dwell * this.dwellScale;
    if (this.elapsed < curDwell) return null;

    this.elapsed -= curDwell;
    this.index = (this.index + 1) % this.stages.length;
    this.switches++;

    /**
     * 余数跨过了下一档（dt 异常大 / 长时间冻结后恢复）：
     * 清掉余数，保证一帧最多发一次切换。
     */
    if (this.elapsed >= this.stages[this.index].dwell * this.dwellScale) this.elapsed = 0;

    return this.stages[this.index].key;
  }

  /**
   * 设置停留时长倍率（设置界面用）。
   *
   * 钳制到 0.1~10：0 会让 `dwell * 0 = 0`，于是每帧都满足切换条件，
   * 环境会以帧率速度狂切（并且 setWeather 会不断重置过渡进度）。
   */
  setDwellScale(scale: number): void {
    if (!Number.isFinite(scale)) return;
    this.dwellScale = Math.min(10, Math.max(0.1, scale));
  }

  get dwellScaleValue(): number {
    return this.dwellScale;
  }

  /** 手动强制到某一档（不改变轮换顺序，只把计时归零）。 */
  reset(key?: string): void {
    this.elapsed = 0;
    if (key === undefined) return;
    const i = this.stages.findIndex((s) => s.key === key);
    if (i >= 0) this.index = i;
  }

  /** 当前档位 key */
  get currentKey(): string {
    return this.stages[this.index].key;
  }

  /** 下一档 key（HUD/调试展示用） */
  get nextKey(): string {
    return this.stages[(this.index + 1) % this.stages.length].key;
  }

  /**
   * 当前档还剩多少秒切换。
   *
   * 必须按**有效停留时长**算（dwell × 倍率），否则 HUD 显示
   * "还剩 48 秒"但实际 12 秒就切了（0.25× 时）—— 玩家会当成 bug。
   */
  get remaining(): number {
    return Math.max(0, this.dwell - this.elapsed);
  }

  /** 当前档的有效停留时长（已乘倍率） */
  get dwell(): number {
    return this.stages[this.index].dwell * this.dwellScale;
  }

  /** 已发出的切换次数 */
  get switchCount(): number {
    return this.switches;
  }
}