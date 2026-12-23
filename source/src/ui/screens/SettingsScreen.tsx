import { useEffect, useState } from 'react';
import { gameSession } from '../../app/game-session';
import { settingsStore, DEFAULT_SETTINGS, SHADOW_MAP_SIZES, DETAIL_LEVELS, GLOBAL_SETTING_KEYS, FREE_MODE_SETTING_KEYS } from '../../app/settings';
import type { SettingsState, ShadowQuality, DetailLevel } from '../../app/settings';
import { WEATHER_PRESETS } from '../../game/infrastructure/data/weatherPresets';
import { TIME_PRESETS, TIME_CYCLE } from '../../game/infrastructure/data/timePresets';
import { WEATHER_CYCLE } from '../../game/runtime/weather/weatherCycler';
import { LEAF_STYLES, LEAF_STYLE_ORDER } from '../../game/infrastructure/data/leafPresets';
import { SEASONS, SEASON_ORDER } from '../../game/infrastructure/data/seasonPresets';

/**
 * 设置界面（UI 规范 §3.7：分组列表、方正紧凑的滑块与开关）。
 *
 * ## 为什么只有这五组、这些项
 *
 * §3.7 要求「设置项必须对应真实可用功能，不要放置没有行为的装饰性控件」。
 * 这里的每一组都真的接进了引擎：
 *
 * - **音频**：`AudioManager.setVolume / setMuted` 改写 masterGain。
 * - **操作**：`CameraController.applySettings` 改写每帧读的 sensitivity/invertY。
 * - **画面**：FOV 走 `CameraController.update` 重建投影矩阵。
 * - **时间**：`Game.setTimeOfDay / setAutoTime` —— 太阳的位置与天光。
 * - **天气**：`Game.setWeather / setAutoWeather` —— 云、雨、雾。
 *
 * ## 为什么「时间」和「天气」是两组而不是一组
 *
 * 用户明确要求「雨这些天气应该和时间分开，黄昏是时间」。
 * 旧结构把 dusk 当成一个"天气档"，后果是**黄昏不可能下雨**
 * （表里没有 "dusk+downpour" 这一档）。拆成两组独立控件之后：
 *
 * - 关掉时间轮换、打开天气轮换 → 太阳钉住不动，雨照常由阴转暴雨
 * - 打开时间轮换、关掉天气轮换 → 天一直阴着，但太阳慢慢落下
 * - 两个都关 → 完全静态的一个时刻（做截图基线用）
 *
 * 这在旧的一组合并控件里表达不出来。
 *
 * 刻意**没有**做的：分辨率缩放、阴影质量、按键重绑定、语言。
 * 它们都需要真实的渲染器/输入层改造，属于阶段 8；现在放上去就是装饰品。
 *
 * ## 为什么档位是方正的按钮而不是下拉
 *
 * 「自动轮换」是个持续过程，玩家真正想调的是**它多久变一次**
 * —— 而不是"选一档然后永远不变"。所以主控件是开关 + 停留时长倍率，
 * 起始档位用一排档位按钮（可直接预览每一档的名字）。
 */

interface Props {
  /** 关闭设置（返回上一层：主菜单或暂停菜单） */
  onClose: () => void;
}

/** 停留倍率的离散档位（滑块取值 → 倍率）。离散化是为了避免玩家滑出一堆无意义的小数。 */
const DWELL_STEPS = [0.25, 0.5, 1, 2, 4];

/**
 * 画质档位表。文案刻意用"流畅/标准/清晰/原生"而不是 0.75×/1×/2× ——
 * 玩家不知道 devicePixelRatio 是什么，但知道自己要"流畅"还是要"清晰"。
 * 具体倍率放在 title 悬停提示里给想要精确值的人。
 */
const PIXEL_STAGES: ReadonlyArray<readonly [number, string]> = [
  [0.75, '流畅'],
  [1, '标准'],
  [1.5, '清晰'],
  [2, '原生'],
];

const SHADOW_STAGES: ReadonlyArray<readonly [ShadowQuality, string]> = [
  ['off', '关'],
  ['low', '低'],
  ['medium', '中'],
  ['high', '高'],
];

const DETAIL_STAGES: ReadonlyArray<readonly [DetailLevel, string]> = [
  ['full', '全量'],
  ['reduced', '精简'],
];

/**
 * 一键预设。三档的差别只在"能不能接受糊/没有影子"，
 * 所以每档都把四项一起定死，不给玩家留组合出错的空间。
 */
const PRESETS: ReadonlyArray<readonly [string, Partial<SettingsState>]> = [
  ['性能优先', { pixelRatioCap: 1, shadowQuality: 'low', detailLevel: 'reduced', volumetric: false }],
  ['均衡', { pixelRatioCap: 1.5, shadowQuality: 'medium', detailLevel: 'full', volumetric: true }],
  ['高画质', { pixelRatioCap: 2, shadowQuality: 'high', detailLevel: 'full', volumetric: true }],
];

/**
 * 把倍率映射到滑块下标。
 *
 * 表外值（localStorage 里手改出来的 0.37）回退到"标准"那一档 ——
 * 否则 `indexOf` 返回 -1，滑块跑到最左端显示 0.25×，
 * 而实际生效的仍是 0.37，控件显示与实际行为不一致。
 */
const dwellIndex = (scale: number) => {
  const i = DWELL_STEPS.indexOf(scale);
  return i >= 0 ? i : 2;
};

const dwellText = (scale: number) => (scale === 1 ? '标准' : `${scale}×`);

/**
 * 风力显示。
 *
 * 滑块的数值（20~220）对玩家没有直觉，用文字档位 + 百分比混排：
 * 两端给名字（微风 / 大风），中间给百分比 —— 玩家既知道"现在大不大"，
 * 也知道"具体调了多少"。
 */
const windText = (scale: number) => {
  if (scale <= 0.55) return `微风 ${Math.round(scale * 100)}%`;
  if (scale >= 1.6) return `大风 ${Math.round(scale * 100)}%`;
  if (Math.abs(scale - 1) < 0.001) return '标准 100%';
  return `${Math.round(scale * 100)}%`;
};

export default function SettingsScreen({ onClose }: Props) {
  const [s, setS] = useState<SettingsState>(() => settingsStore.load());

  /// 订阅存储：外部（如调试钩子）改了设置，界面同步
  useEffect(() => settingsStore.subscribe(setS), []);

  /**
   * 改一项就立刻应用。
   *
   * 为什么不做"应用/取消"两段式：这些参数都是**即时可感知**的
   * （音量、灵敏度、FOV、时间、天气），没有"改错了会造成不可逆后果"的风险。
   * 两段式反而会让玩家反复点"应用"去听效果。
   */
  const patch = (p: Partial<SettingsState>) => {
    const next = settingsStore.patch(p);
    gameSession.applySettings(next);
  };

  /**
   * 恢复某一作用域的默认值。
   *
   * 全局与自由模式各自有"恢复默认"，不会互相覆盖；页脚的
   * "全部恢复默认"仍然重置所有项（e2e 的旧入口）。
   */
  const resetScope = (keys: readonly (keyof SettingsState)[]) => {
    const next: Partial<SettingsState> = {};
    for (const k of keys) {
      (next as Record<string, unknown>)[k] = DEFAULT_SETTINGS[k];
    }
    patch(next);
  };

  const jumpTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="settings">
      <div className="settings__panel">
        <header className="settings__header">
          <div>
            <div className="mil-label">SYSTEM CONFIGURATION</div>
            <h2 className="settings__title">设 置</h2>
            <nav className="settings__scope-nav">
              <button onClick={() => jumpTo('settings-global')}>全局设置</button>
              <span>/</span>
              <button onClick={() => jumpTo('settings-free')}>自由模式</button>
            </nav>
          </div>
          <button className="settings__close" onClick={onClose} aria-label="关闭设置">
            ESC / 返回
          </button>
        </header>

        <div className="settings__body">
          {/* ---------------- 作用域：全局 ---------------- */}
          <div id="settings-global" className="settings__scope">
            <div>
              <div className="settings__scope-kicker">GLOBAL</div>
              <div className="settings__scope-title">全局设置</div>
              <p className="settings__scope-desc">
                音频、操作、画面 —— 自由模式与游戏模式共用。
              </p>
            </div>
            <button
              className="settings__scope-reset"
              onClick={() => resetScope(GLOBAL_SETTING_KEYS)}
            >
              恢复全局默认
            </button>
          </div>

          {/* ---------------- 音频 ---------------- */}
          <section className="settings__group">
            <h3 className="settings__group-title">
              <span className="settings__group-idx">01</span>音 频
            </h3>

            <div className="settings__row">
              <label className="settings__label" htmlFor="set-volume">
                总音量
              </label>
              <input
                id="set-volume"
                className="settings__range"
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(s.volume * 100)}
                disabled={s.muted}
                onChange={(e) => patch({ volume: Number(e.target.value) / 100 })}
              />
              <span className="settings__value">{s.muted ? 'MUTE' : `${Math.round(s.volume * 100)}%`}</span>
            </div>

            <div className="settings__row">
              <label className="settings__label" htmlFor="set-muted">
                静音
              </label>
              <button
                id="set-muted"
                className={`settings__switch${s.muted ? ' is-on' : ''}`}
                role="switch"
                aria-checked={s.muted}
                onClick={() => patch({ muted: !s.muted })}
              >
                {s.muted ? 'ON' : 'OFF'}
              </button>
              <span className="settings__hint">暂停时自动静音，与此开关独立</span>
            </div>
          </section>

          {/* ---------------- 操作 ---------------- */}
          <section className="settings__group">
            <h3 className="settings__group-title">
              <span className="settings__group-idx">02</span>操 作
            </h3>

            <div className="settings__row">
              <label className="settings__label" htmlFor="set-sens">
                鼠标灵敏度
              </label>
              <input
                id="set-sens"
                className="settings__range"
                type="range"
                min={20}
                max={400}
                step={5}
                value={Math.round(s.sensitivity * 100000)}
                onChange={(e) => patch({ sensitivity: Number(e.target.value) / 100000 })}
              />
              <span className="settings__value">{(s.sensitivity * 100000).toFixed(0)}</span>
            </div>

            <div className="settings__row">
              <label className="settings__label" htmlFor="set-invert">
                反转 Y 轴
              </label>
              <button
                id="set-invert"
                className={`settings__switch${s.invertY ? ' is-on' : ''}`}
                role="switch"
                aria-checked={s.invertY}
                onClick={() => patch({ invertY: !s.invertY })}
              >
                {s.invertY ? 'ON' : 'OFF'}
              </button>
              <span className="settings__hint">上推视角向下</span>
            </div>
          </section>

          {/*
              画面组跨两列。
              它只有 FOV 一项，如果只占左列，右边会留一大块空白，
              观感上像"布局坏了"。跨列后内容居中铺开，行数也更紧凑。
            */}
          <section className="settings__group settings__group--wide">
            <h3 className="settings__group-title">
              <span className="settings__group-idx">03</span>画 面
            </h3>

            <div className="settings__row">
              <label className="settings__label" htmlFor="set-fov">
                视场角 FOV
              </label>
              <input
                id="set-fov"
                className="settings__range"
                type="range"
                min={60}
                max={100}
                step={1}
                value={Math.round(s.fov)}
                onChange={(e) => patch({ fov: Number(e.target.value) })}
              />
              <span className="settings__value">{Math.round(s.fov)}°</span>
            </div>

            {/*
              ---------------- 性能 ----------------
              每一项都对应渲染管线里一个**真实可省的开销**，
              不是装饰性开关（见 settings.ts 的消费者表）：
              分辨率 → 后处理链按像素计费；阴影 → 每帧全场深度 pass；
              植被密度 → 6.5 万地被实例；体积光 → 每像素约 56 次纹理读取。
            */}
            <div className="settings__row settings__row--stack">
              <span className="settings__label">渲染分辨率</span>
              <div className="settings__chips">
                {PIXEL_STAGES.map(([v, label]) => (
                  <button
                    key={v}
                    className={`settings__chip${s.pixelRatioCap === v ? ' is-on' : ''}`}
                    onClick={() => patch({ pixelRatioCap: v })}
                    title={`像素比上限 ${v}（本机 devicePixelRatio ${typeof window !== 'undefined' ? window.devicePixelRatio : '-'}）`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings__row settings__row--stack">
              <span className="settings__label">阴影质量</span>
              <div className="settings__chips">
                {SHADOW_STAGES.map(([k, label]) => (
                  <button
                    key={k}
                    className={`settings__chip${s.shadowQuality === k ? ' is-on' : ''}`}
                    onClick={() => patch({ shadowQuality: k })}
                    title={
                      k === 'off'
                        ? '关闭投影：跳过整条深度 pass'
                        : `阴影贴图 ${SHADOW_MAP_SIZES[k]}×${SHADOW_MAP_SIZES[k]}`
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings__row settings__row--stack">
              <span className="settings__label">植被密度</span>
              <div className="settings__chips">
                {DETAIL_STAGES.map(([k, label]) => (
                  <button
                    key={k}
                    className={`settings__chip${s.detailLevel === k ? ' is-on' : ''}`}
                    onClick={() => patch({ detailLevel: k })}
                    title={`地被实例数 ×${DETAIL_LEVELS[k]}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings__row settings__row--stack">
              <span className="settings__label">阳光光柱</span>
              <div className="settings__chips">
                {[true, false].map((on) => (
                  <button
                    key={String(on)}
                    className={`settings__chip${s.volumetric === on ? ' is-on' : ''}`}
                    onClick={() => patch({ volumetric: on })}
                    title={on ? '体积光（丁达尔光柱）开启' : '关闭整条 pass，弱机上收益最大的单项'}
                  >
                    {on ? '开' : '关'}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings__row settings__row--stack">
              <span className="settings__label">一键预设</span>
              <div className="settings__chips">
                {PRESETS.map(([name, vals]) => (
                  <button
                    key={name}
                    className="settings__chip"
                    onClick={() => patch(vals)}
                    title="同时设置分辨率 / 阴影 / 植被 / 光柱"
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* ---------------- 作用域：自由模式 ---------------- */}
          <div id="settings-free" className="settings__scope settings__scope--free">
            <div>
              <div className="settings__scope-kicker">FREE MODE</div>
              <div className="settings__scope-title">自由模式 · 环境与植被</div>
              <p className="settings__scope-desc">
                时间、天气、季节、风力。后续的游戏模式会使用独立的环境配置，只继承全局设置。
              </p>
            </div>
            <button
              className="settings__scope-reset"
              onClick={() => resetScope(FREE_MODE_SETTING_KEYS)}
            >
              恢复自由模式默认
            </button>
          </div>

          {/* ---------------- 时间（太阳的位置） ---------------- */}
          <section className="settings__group settings__group--wide">
            <h3 className="settings__group-title">
              <span className="settings__group-idx">01</span>时 间
            </h3>

            <div className="settings__row">
              <label className="settings__label" htmlFor="set-auto-time">
                时间自动推进
              </label>
              <button
                id="set-auto-time"
                className={`settings__switch${s.autoTime ? ' is-on' : ''}`}
                role="switch"
                aria-checked={s.autoTime}
                onClick={() => patch({ autoTime: !s.autoTime })}
              >
                {s.autoTime ? 'ON' : 'OFF'}
              </button>
              <span className="settings__hint">
                {s.autoTime ? '太阳持续沿天球移动，光色随之缓慢变化' : '固定为下方选定的时刻'}
              </span>
            </div>

            <div className="settings__row">
              <label className="settings__label" htmlFor="set-time-dwell">
                每档停留
              </label>
              <input
                id="set-time-dwell"
                className="settings__range"
                type="range"
                min={0}
                max={4}
                step={1}
                value={dwellIndex(s.timeDwellScale)}
                onChange={(e) => patch({ timeDwellScale: DWELL_STEPS[Number(e.target.value)] })}
              />
              <span className="settings__value">{dwellText(s.timeDwellScale)}</span>
            </div>

            <div className="settings__row settings__row--stack">
              <span className="settings__label">起始时刻</span>
              <div className="settings__chips">
                {TIME_CYCLE.map((stage) => {
                  const preset = TIME_PRESETS[stage.key];
                  if (!preset) return null;
                  return (
                    <button
                      key={stage.key}
                      className={`settings__chip${s.timeKey === stage.key ? ' is-on' : ''}`}
                      onClick={() => patch({ timeKey: stage.key })}
                      /*
                        悬停提示里带上太阳角度 —— 这是「时间是太阳位置」这件事
                        唯一能被玩家直接验证的地方（角度越大影子越短）。
                      */
                      title={`${stage.key} · 太阳 ${preset.elevation}° / ${preset.azimuth}° · 停留 ${Math.round(stage.dwell * s.timeDwellScale)}s`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="settings__note">
              推进顺序：{TIME_CYCLE.map((x) => TIME_PRESETS[x.key]?.label ?? x.key).join(' → ')}
              。一圈约 {Math.round(TIME_CYCLE.reduce((a, x) => a + x.dwell, 0) * s.timeDwellScale)} 秒，
              档间过渡与停留等长（太阳全程匀速移动，不停顿）。
            </p>
          </section>

          {/* ---------------- 天气（云 / 雨 / 雾） ---------------- */}
          <section className="settings__group settings__group--wide">
            <h3 className="settings__group-title">
              <span className="settings__group-idx">02</span>天 气
            </h3>

            <div className="settings__row">
              <label className="settings__label" htmlFor="set-auto-weather">
                天气自动轮换
              </label>
              <button
                id="set-auto-weather"
                className={`settings__switch${s.autoWeather ? ' is-on' : ''}`}
                role="switch"
                aria-checked={s.autoWeather}
                onClick={() => patch({ autoWeather: !s.autoWeather })}
              >
                {s.autoWeather ? 'ON' : 'OFF'}
              </button>
              <span className="settings__hint">
                {s.autoWeather ? '行动中按顺序循环切换天气' : '固定为下方选定的天气'}
              </span>
            </div>

            <div className="settings__row">
              <label className="settings__label" htmlFor="set-dwell">
                每档停留
              </label>
              <input
                id="set-dwell"
                className="settings__range"
                type="range"
                min={0}
                max={4}
                step={1}
                value={dwellIndex(s.weatherDwellScale)}
                onChange={(e) => patch({ weatherDwellScale: DWELL_STEPS[Number(e.target.value)] })}
              />
              <span className="settings__value">{dwellText(s.weatherDwellScale)}</span>
            </div>

            <div className="settings__row settings__row--stack">
              <span className="settings__label">起始天气</span>
              <div className="settings__chips">
                {WEATHER_CYCLE.map((stage) => {
                  const preset = WEATHER_PRESETS[stage.key];
                  if (!preset) return null;
                  return (
                    <button
                      key={stage.key}
                      className={`settings__chip${s.weatherKey === stage.key ? ' is-on' : ''}`}
                      onClick={() => patch({ weatherKey: stage.key })}
                      title={`${stage.key} · 停留 ${Math.round(stage.dwell * s.weatherDwellScale)}s`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="settings__note">
              轮换顺序：{WEATHER_CYCLE.map((x) => WEATHER_PRESETS[x.key]?.label ?? x.key).join(' → ')}
              。一圈约 {Math.round(WEATHER_CYCLE.reduce((a, x) => a + x.dwell, 0) * s.weatherDwellScale)} 秒。
              下雨与雨后地面会变湿并积起水洼（路面成片、草地只在低洼处），水洼会照出天空；
              不下雨时地面会慢慢变干。冬天雪盖住地面，不会积水。
              时间与天气互相独立，可任意组合（例如「黄昏 + 暴雨」）。
            </p>
          </section>

          {/* ---------------- 季节（一键切换） ---------------- */}
          <section className="settings__group settings__group--wide">
            <h3 className="settings__group-title">
              <span className="settings__group-idx">03</span>季 节
            </h3>

            <div className="settings__row settings__row--stack">
              <span className="settings__label">一键切换</span>
              <div className="settings__chips">
                {SEASON_ORDER.map((key) => {
                  const preset = SEASONS[key];
                  return (
                    <button
                      key={key}
                      className={`settings__chip${s.seasonKey === key ? ' is-on' : ''}`}
                      /**
                       * 一键 = 季节 + 它对应的空中飘落物一起写。
                       *
                       * 只改 seasonKey 的话，切到冬天还飘着秋叶、切到夏天
                       * 还在下樱花 —— "季节"这件事就没做到。之后玩家仍可在
                       * 「植被」里单独改飘落物（那是覆盖，不是矛盾）。
                       */
                      onClick={() => patch({ seasonKey: key, leafStyle: preset.leafStyle })}
                      title={preset.note}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="settings__note">
              当前：{SEASONS[s.seasonKey]?.note ?? '—'}。
              季节同时决定树冠叶色与落叶量、草地颜色、地面积雪、空中飘落物与光雾色温；
              <b>春天</b>林子最暖的一批阔叶会开成樱花树、草地里有野花，
              <b>秋天</b>会有一批红枫混在金黄林相里，
              <b>冬天</b>地面、路面与屋顶积雪、下雪、阔叶只剩枝干。
              季节与时间 / 天气互相独立，可组合出「冬天 + 暴雨」「秋日正午」等。
            </p>
          </section>

          {/* ---------------- 植被（风 / 飘落物） ---------------- */}
          <section className="settings__group settings__group--wide">
            <h3 className="settings__group-title">
              <span className="settings__group-idx">04</span>植 被
            </h3>

            <div className="settings__row">
              <label className="settings__label" htmlFor="set-wind">
                风力
              </label>
              <input
                id="set-wind"
                className="settings__range"
                type="range"
                min={20}
                max={220}
                step={10}
                value={Math.round(s.windScale * 100)}
                onChange={(e) => patch({ windScale: Number(e.target.value) / 100 })}
              />
              <span className="settings__value">{windText(s.windScale)}</span>
            </div>

            <div className="settings__row settings__row--stack">
              <span className="settings__label">飘落物</span>
              <div className="settings__chips">
                {LEAF_STYLE_ORDER.map((key) => {
                  const preset = LEAF_STYLES[key];
                  return (
                    <button
                      key={key}
                      className={`settings__chip${s.leafStyle === key ? ' is-on' : ''}`}
                      onClick={() => patch({ leafStyle: key })}
                      title={preset.note}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="settings__note">
              风力同时作用于四样东西，方向是同一个：树（树干与树冠一起朝下风侧弯并左右晃）、
              草丛倒伏、空中的飘落物被吹走、雨丝倾斜（最大档约 32°）。
              越大越明显 —— 最小档无风，最大档是"暴雨前的强风"。
              飘落物可以被季节一键切换覆盖（春樱花 / 夏无 / 秋叶 / 冬雪），
              这里的选择是**在季节之上再覆盖一次** —— 想让冬天也飘秋叶，直接点即可。
            </p>
          </section>

          {/* ---------------- 时空门（场景跳转开关） ---------------- */}
          <section className="settings__group settings__group--wide">
            <h3 className="settings__group-title">
              <span className="settings__group-idx">05</span>时 空 门
            </h3>

            <div className="settings__row">
              <label className="settings__label" htmlFor="set-portal-enabled">
                时空门
              </label>
              <button
                id="set-portal-enabled"
                className={`settings__switch${s.portalEnabled ? ' is-on' : ''}`}
                role="switch"
                aria-checked={s.portalEnabled}
                onClick={() => patch({ portalEnabled: !s.portalEnabled })}
              >
                {s.portalEnabled ? 'ON' : 'OFF'}
              </button>
              <span className="settings__hint">
                {s.portalEnabled
                  ? '主路中段的时空门已开启：走近即可穿越到「黄昏 · 海边小径」'
                  : '已关闭：门体与提示隐藏，不再触发场景跳转'}
              </span>
            </div>

            <p className="settings__note">
              时空门立在村庄主路中段，靠近时自动切换场景；海边小径尽头有另一扇门可以返回。
              关闭开关会立刻收起门体（若正在海边则送回村庄），随时可以再打开。
            </p>
          </section>
        </div>

        <footer className="settings__footer">
          <button className="mil-btn settings__reset" onClick={() => patch({ ...DEFAULT_SETTINGS })}>
            全部恢复默认
          </button>
          <button className="mil-btn settings__done" onClick={onClose}>
            <span className="mil-btn__index">↵</span>完 成
          </button>
        </footer>
      </div>
    </div>
  );
}