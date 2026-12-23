/**
 * AudioManager（基础设施 · 音频）。
 *
 * 阶段 3.5 只做一件事：**按"已移动距离"触发脚步**。
 *
 * 为什么不用 <audio loop> 或定时器：
 * - 整段 loop 会让步频与移动速度脱钩。人物停下、加速、贴墙滑行时，
 *   脚步声还在机械地响，出戏感极强。
 * - 定时器同样有这个问题，而且 setInterval 在标签页后台会被节流。
 *
 * 做法：每帧读水平位移，累加进"步距银行"；累计走过一个步距就触发一次落脚声。
 * 步幅由速度决定（走 2.0m / 跑 2.7m），因此脚步天然跟随加减速，
 * 停下就不响，慢走自然就变慢——不需要任何状态机。
 *
 * 音频管线：AudioBufferSourceNode（一次性，播完自动回收）
 *   → GainNode（分类音量）→ masterGain → destination
 * 同一步的切片随机挑一个 + 随机微调 playbackRate，避免听出循环感。
 *
 * 素材来源（阶段 3.6 更换）：B 站 BV1xZ421u7TT 的 00:53–01:23 段（先跑后慢走），
 * 切片脚本 scripts/prepare-audio.mjs。相关许可待确认，见 ASSET_CREDITS.md。
 */
import { GameConfig } from '../../config/GameConfig';

/** 一个已解码的可播放音频片段。 */
interface Clip {
  buffer: AudioBuffer;
  /** 原始时长（秒），用于估算"上一脚是否还没放完" */
  duration: number;
}

export type StepKind = 'walk' | 'run';

/**
 * 走/跑判定阈值（m/s）。
 *
 * 取值依据：PlayerMotor 里 WALK_SPEED = 4.4、SPRINT_SPEED = 7.0。
 * 阈值放在偏上位置，让"半速小跑"用走路音（更稳），只有明确冲刺才用跑步音。
 * 与 PlayerMotor 的常量改动需要同步 —— 见下方 assert 注释。
 *
 * 和新素材的步频也匹配：切片跑步 0.257s／走路 0.400s，
 * 而 4.4 m/s ÷ 2.0m 步距 = 455ms 一步、7.0 m/s ÷ 2.7m = 386ms 一步，
 * 游戏里的落脚间隔都长于素材原生步间隔，相邻两脚不会互相盖住。
 */
const RUN_SPEED_THRESHOLD = 5.6;

/** 与 prepare-audio.mjs 输出一致：每类 6 个变体。 */
const WALK_CLIPS = [
  'assets/audio/steps/walk_01.wav',
  'assets/audio/steps/walk_02.wav',
  'assets/audio/steps/walk_03.wav',
  'assets/audio/steps/walk_04.wav',
  'assets/audio/steps/walk_05.wav',
  'assets/audio/steps/walk_06.wav',
];
const RUN_CLIPS = [
  'assets/audio/steps/run_01.wav',
  'assets/audio/steps/run_02.wav',
  'assets/audio/steps/run_03.wav',
  'assets/audio/steps/run_04.wav',
  'assets/audio/steps/run_05.wav',
  'assets/audio/steps/run_06.wav',
];

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private mix: { walk: GainNode; run: GainNode } | null = null;
  private clips: Record<StepKind, Clip[]> = { walk: [], run: [] };

  /** 上一次播放的切片索引（避免同一片段连续两次） */
  private lastIndex: Record<StepKind, number> = { walk: -1, run: -1 };
  /** 步距银行：累计走过的水平距离，满一个步幅就清零并触发 */
  private travel = 0;
  private ready = false;
  /** 未能创建 AudioContext（老浏览器 / 被策略阻止）时为 true，之后不再尝试 */
  private failed = false;

  /** 玩家设定的总音量 0~1（设置界面可调；与"暂停静音"是两个独立维度） */
  private volume = 1;
  /** 是否处于静音（Paused 态强制静音用） */
  private muted = false;

  /**
   * 加载并解码全部脚步片段。
   *
   * 解码失败不影响游戏：ready=false 时所有播放调用直接返回。
   * AudioContext 在这里创建，但真正解除浏览器"用户手势"限制
   * 需要 resume()——由 GameSession 在点击开始行动时调 unlock()。
   */
  async loadStepAudio(): Promise<void> {
    if (this.ready || this.failed) return;
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) throw new Error('AudioContext 不可用');

      const ctx = new Ctor();
      this.ctx = ctx;

      const master = ctx.createGain();
      /**
       * 初始增益用 `volume × masterVolume`（= applyGain 的公式），
       * 不能直接写 GameConfig 的默认值 —— 否则玩家把音量调低后重启游戏，
       * 第一声脚步会以满音量响一下再降下来。
       */
      master.gain.value = this.muted ? 0 : this.volume * GameConfig.audio.masterVolume;
      master.connect(ctx.destination);
      this.master = master;

      // 走/跑分两条支路：跑步更响一档（听感上"更用力"）
      const walkGain = ctx.createGain();
      walkGain.gain.value = 0.55;
      walkGain.connect(master);
      const runGain = ctx.createGain();
      runGain.gain.value = 0.8;
      runGain.connect(master);
      this.mix = { walk: walkGain, run: runGain };

      await Promise.all([
        this.loadClips(ctx, WALK_CLIPS, 'walk'),
        this.loadClips(ctx, RUN_CLIPS, 'run'),
      ]);

      // 两类都为空说明素材缺失，禁用播放避免每帧空转
      this.ready = this.clips.walk.length > 0 || this.clips.run.length > 0;
      if (!this.ready) console.warn('[AudioManager] 脚步音频全部加载失败，静音运行');
    } catch (err) {
      this.failed = true;
      console.warn('[AudioManager] 音频初始化失败（不影响游玩）:', err);
    }
  }

  private async loadClips(ctx: AudioContext, urls: string[], kind: StepKind): Promise<void> {
    const results = await Promise.all(
      urls.map(async (url) => {
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const raw = await res.arrayBuffer();
          const buffer = await ctx.decodeAudioData(raw);
          return { buffer, duration: buffer.duration } as Clip;
        } catch (err) {
          console.warn(`[AudioManager] 切片加载失败 ${url}:`, err);
          return null;
        }
      }),
    );
    this.clips[kind] = results.filter((c): c is Clip => c !== null);
  }

  /**
   * 解除浏览器自动播放限制。必须在用户手势（点击）调用栈内执行。
   * 返回后音频上下文才是 running 状态。
   */
  async unlock(): Promise<void> {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch (err) {
        console.warn('[AudioManager] resume 失败:', err);
      }
    }
  }

  get isReady(): boolean {
    return this.ready;
  }

  /**
   * 每帧调用：根据本帧实际水平位移决定是否落脚。
   *
   * 参数来自 PlayerController（相机实际位移），而不是"意图速度"。
   * 用实际位移的好处：撞墙、贴墙滑行、被掩体挡住时位移本来就小，
   * 脚步会自动稀疏甚至停下，与画面完全一致。
   *
   * 走/跑由**实际速度**判定，而不是"是否按着 Shift"：
   * 从静止起步时速度是 0→4.4→7.0 渐变的，按 Shift 判断会让开头几步
   * 明明还在慢走却放跑步音效；松开 Shift 减速时同理会出现"人在减速、
   * 脚下还在猛跺"。按速度判定后，加减速过程自然过渡。
   *
   * @param dx 本帧水平位移 x（米）
   * @param dz 本帧水平位移 z（米）
   * @param speed 本帧实际水平速度（m/s），由 moved / delta 得出
   * @param grounded 是否在地面（空中不响）
   */
  updateFootsteps(dx: number, dz: number, speed: number, grounded: boolean): void {
    if (!this.ready || !this.ctx) return;

    const dist = Math.hypot(dx, dz);

    // 离地：清空步距银行，落地后重新从 0 累计，
    // 避免"空中走了一半"的位移在落地瞬间立刻补一声。
    if (!grounded) {
      this.travel = 0;
      return;
    }

    // 位移过小（起步/急停/被卡住）：不累计，防原地抖动连响
    if (dist < 1e-4) return;

    this.travel += dist;

    /**
     * 走跑阈值取 5.6 m/s（走 4.4 / 跑 7.0 的中点偏上）。
     * 偏移 0.6 是为了让"贴着路肩小跑"这类介于两者之间的速度偏向走路音，
     * 听感上更稳（跑步音效更响更锐，误触发很扎耳）。
     */
    const running = speed > RUN_SPEED_THRESHOLD;
    const stride = running ? GameConfig.audio.runStride : GameConfig.audio.walkStride;
    if (this.travel < stride) return;

    // 超出部分保留：一帧位移超过一个步幅时（掉帧/瞬移），
    // 只补一声并把余量留着，不连发，避免爆音。
    this.travel -= stride;
    this.playStep(running ? 'run' : 'walk');
  }

  /** 立即播放一次落脚声。 */
  playStep(kind: StepKind): void {
    if (!this.ctx || !this.mix) return;
    const list = this.clips[kind];
    if (list.length === 0) return;

    // 随机挑一个，且不与上一脚重复
    let idx = Math.floor(Math.random() * list.length);
    if (list.length > 1 && idx === this.lastIndex[kind]) {
      idx = (idx + 1) % list.length;
    }
    this.lastIndex[kind] = idx;

    const clip = list[idx];
    const src = this.ctx.createBufferSource();
    src.buffer = clip.buffer;

    // 音高微扰：同一片段连续出现时靠这个拉开差异
    const jitter = GameConfig.audio.stepPitchJitter;
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * jitter;

    src.connect(this.mix[kind]);
    src.start();
    // BufferSource 播完自动断开；显式 stop 反而可能截断尾部混响，
    // 这里只在节点结束后解绑，让音频线程自己回收。
    src.onended = () => {
      try {
        src.disconnect();
      } catch {
        /* 已断开 */
      }
    };
  }

  /**
   * 总音量（0~1）。设置界面用。
   *
   * 为什么不能直接用 `master.gain.value = v` 就完事：
   * 静音（Paused 态）与音量是**两个独立维度** —— 玩家把音量调到 0
   * 然后恢复游戏，如果用同一个 gain 表达，恢复时会写回 masterVolume，
   * 音量就这么"自己变回来了"。所以静音单独存一个 flag，
   * 实际增益 = 音量 × (静音 ? 0 : 1)。
   *
   * 用 `setTargetAtTime` 而不是直接赋 value：后者会在波形中间跳变，
   * 正在播放的脚步会出现咔哒声（数字阶跃）。
   */
  setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, v));
    this.applyGain();
  }

  getVolume(): number {
    return this.volume;
  }

  /** 暂停/恢复：切状态时停掉正在发声的节点（简单做法：静音总增益）。 */
  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyGain();
  }

  /** 把「音量 × 静音」写进 master 增益（唯一写入口）。 */
  private applyGain(): void {
    if (!this.master || !this.ctx) return;
    const target = this.muted ? 0 : this.volume * GameConfig.audio.masterVolume;
    /**
     * **AudioContext 未运行（suspended）时必须直接赋值，不能用 setTargetAtTime。**
     *
     * 这是本会话发现的真实缺陷：浏览器在用户手势之前把 AudioContext
     * 置于 suspended，此时 `currentTime` **不前进**。而
     * `setTargetAtTime` 是挂在时间轴上的自动化事件 ——
     * 时间不走，它就永远不执行，`gain.value` 保持初始值不变。
     *
     * 症状极具欺骗性：设置界面里音量/静音**看起来都生效**
     * （存储改了、UI 高亮改了、getVolume() 也对），
     * 但读 master.gain.value 发现是初始值 —— 一解锁音频就"跳"到
     * 很久以前排的那次自动化结果，或者干脆不跳。
     *
     * 无运行音频时也不需要平滑（没有波形正在播放，不存在阶跃咔哒声），
     * 直接赋值即可。
     */
    if (this.ctx.state !== 'running') {
      this.master.gain.value = target;
      return;
    }
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
  }

  /** 重置步距银行（重生/传送时调用，避免立刻响一声）。 */
  resetTravel(): void {
    this.travel = 0;
  }

  dispose(): void {
    this.clips = { walk: [], run: [] };
    this.ready = false;
    this.mix = null;
    this.master = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}