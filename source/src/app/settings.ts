/**
 * 玩家设置（画面 / 音频 / 操作 / 环境）。
 *
 * ## 设计原则
 *
 * UI 规范 §3.7 写得很明确：**「设置项必须对应真实可用功能，
 * 不要放置没有行为的装饰性控件」**。
 *
 * 所以这个模块里每一个字段都必须能一路追到"谁读了它"：
 *
 * | 设置项            | 消费方                                    |
 * |-------------------|-------------------------------------------|
 * | volume            | AudioManager.setVolume → masterGain       |
 * | muted             | AudioManager.setMuted                     |
 * | sensitivity       | CameraController.applyLook（每帧读）      |
 * | invertY           | CameraController.applyLook                |
 * | fov               | CameraController.update → 投影矩阵        |
 * | autoWeather       | Game.tickAutoEnvironment（天气维度闸门）  |
 * | weatherKey        | Game.setWeather → SceneManager.setWeather |
 * | weatherDwellScale | Game → StageCycler 的停留时长倍率         |
 * | autoTime          | Game.tickAutoEnvironment（时间维度闸门）  |
 * | timeKey           | Game.setTimeOfDay → SceneManager          |
 * | timeDwellScale    | Game → 时间 StageCycler 的停留时长倍率    |
 * | windScale         | LeafField 漂移幅度 + GroundCoverField 摆幅 |
 * | leafStyle         | LeafField.setStyle（秋叶 / 樱花 / 雪）    |
 * | seasonKey         | SceneManager.setSeason（树色/草色/积雪/光雾） |
 * | pixelRatioCap     | Renderer.setPixelRatioCap → 重建 composer RT |
 * | shadowQuality     | SceneManager.setShadowQuality（0 = 关阴影） |
 * | detailLevel       | GroundCoverField.setDensity（地被实例数倍率） |
 * | volumetric        | Renderer.setVolumetricEnabled（跳过整条 pass） |
 * | portalEnabled     | Game.applySettings → PortalSystem.setEnabled（时空门显隐/触发） |
 *
 * ## 画质档位是**这一轮**才加的
 *
 * 之前这里写着"分辨率缩放、画质档位一律不做（阶段 8 范围）"，
 * 理由是§3.7"不放没有行为的装饰性控件"。用户问了"别人机器带得动吗"，
 * 而这套渲染（4096² 阴影 + 28 tap 体积光 + 五级 bloom + DPR 上限 2）
 * 在核显机器上确实需要退路 —— 所以这四个字段是**先有真实消费者、
 * 再进设置表**的，不是先放控件。
 *
 * 做不到真实生效的东西（按键重绑定）**仍然不做**，理由同上。
 *
 * ## 为什么时间与天气是两组独立设置
 *
 * 用户明确要求「雨这些天气应该和时间分开，黄昏是时间」。
 * 拆开之后玩家可以"让天气固定在暴雨，但让太阳慢慢走"——
 * 这在合并成一组的旧结构里表达不出来（旧表里 dusk 是一个"天气档"）。
 *
 * 所以设置界面必须给两个独立的开关与两组档位选择，
 * 而不是一个"环境"下拉框。
 *
 * ## 为什么用模块级单例 + 订阅
 *
 * 设置要在"没有 Game 实例"时也能存在（主菜单里改设置、
 * 页面刷新后恢复），所以不能挂在 Game 上。用模块级单例 +
 * 轻量订阅，让 React 与 Game 两侧都读到同一份值。
 *
 * ## 持久化
 *
 * 写 localStorage。注意 `JSON.parse` 可能拿到旧版本的结构，
 * 所以读取时**逐字段校验并回退到默认值** —— 不能让一个
 * 手改过的 localStorage 把游戏搞崩（那是最难排查的一类故障）。
 */

import { WEATHER_PRESETS, DEFAULT_WEATHER } from '../game/infrastructure/data/weatherPresets';
import { TIME_PRESETS, DEFAULT_TIME } from '../game/infrastructure/data/timePresets';
import { LEAF_STYLES, DEFAULT_LEAF_STYLE, type LeafStyle } from '../game/infrastructure/data/leafPresets';
import { SEASONS, DEFAULT_SEASON, type SeasonKey } from '../game/infrastructure/data/seasonPresets';

export type ShadowQuality = 'off' | 'low' | 'medium' | 'high';

/** 阴影贴图边长（0 = 关阴影）。级间是 4 倍像素差，不是线性差。 */
export const SHADOW_MAP_SIZES: Record<ShadowQuality, number> = {
  off: 0,
  low: 1024,
  medium: 2048,
  high: 4096,
};

/** 植被密度档（乘在地被实例数上；1 = 当前设计密度）。 */
export const DETAIL_LEVELS = { full: 1, reduced: 0.4 } as const;
export type DetailLevel = keyof typeof DETAIL_LEVELS;

export interface SettingsState {
  // ---- 音频 ----
  /** 总音量 0~1 */
  volume: number;
  /** 是否静音 */
  muted: boolean;
  // ---- 操作 ----
  /** 鼠标灵敏度（像素 → 弧度） */
  sensitivity: number;
  /** 反转 Y 轴 */
  invertY: boolean;
  // ---- 画面 ----
  /** 视场角（度） */
  fov: number;
  /**
   * 渲染分辨率上限（设备像素比封顶）。
   *
   * 后处理链是**按像素计费**的：体积光每像素约 56 次纹理读取、
   * bloom 还有五级降采样，全都与场景复杂度无关，只与像素数有关。
   * 高分屏上 devicePixelRatio=2 等于按 4 倍像素跑 —— 核显机器最
   * 直接的减负点就是这里。0.75 是给"愿意糊一点换流畅"的机器。
   */
  pixelRatioCap: number;
  /**
   * 阴影质量。
   *
   * 4096² 的阴影图每帧要跑一遍全场深度，是本工程第二贵的固定开销
   * （仅次于后处理）。`off` 直接跳过深度 pass 与 PCF 采样。
   * 改档位时除了 `mapSize.set`，**必须把旧的 shadow.map 释放并置空**，
   * 否则 Three 会继续用已经按旧尺寸分配好的纹理（表现为"改了没反应"）。
   */
  shadowQuality: ShadowQuality;
  /**
   * 植被密度档。
   *
   * `reduced` 把地被实例数砍到 40%。之所以"取前缀"就能均匀变稀：
   * 撒点顺序本身是确定论伪随机的（不是按区域排序），
   * 前 40% 在地图上就是均匀的一成 —— 不需要重新撒点。
   */
  detailLevel: DetailLevel;
  /**
   * 体积光（丁达尔光柱）总开关。
   *
   * 关掉之后这条 pass 整个跳过（连"强度为 0 时也要做一次全屏 blit"
   * 都省了）。弱机上是收益最大的单项开关。
   */
  volumetric: boolean;
  // ---- 环境变化（天气维度） ----
  /** 是否启用天气自动轮换 */
  autoWeather: boolean;
  /** 手动指定的天气档位 key；autoWeather 为 true 时它是轮换起点 */
  weatherKey: string;
  /** 天气每档停留时长倍率：0.25 = 快（演示用），1 = 默认，4 = 慢 */
  weatherDwellScale: number;
  // ---- 环境变化（时间维度） ----
  /**
   * 是否启用时间自动轮换（太阳是否在移动）。
   *
   * 与 autoWeather 完全独立：关掉天气轮换、但让太阳继续走，
   * 是最常见的用法（"我想固定下雨，但看太阳慢慢落"）。
   */
  autoTime: boolean;
  /** 手动指定的时间档位 key；autoTime 为 true 时它是轮换起点 */
  timeKey: string;
  /** 时间每档停留时长倍率 */
  timeDwellScale: number;
  // ---- 植被 ----
  /**
   * 风力倍率（0.2~2.2，1 = 标准）。
   *
   * 消费者有三个：
   * - `LeafField` 漂落树叶的漂移幅度/推进速度
   * - `GroundCoverField` 草叶摆幅（`uWindStrength`）
   * 调大风并不会改树冠几何（树冠是静态实例化的），这点在 UI 上
   * 用提示写明，避免玩家以为"调风树没动就是坏了"。
   */
  windScale: number;
  /**
   * 飘落物的样式：秋叶 or 樱花。
   *
   * 只影响**飘落物**（贴图/配色/大小/下落速度），不改树冠颜色 ——
   * 两者混在一个开关里会让"我想要樱花雨，但树还是绿的"这种
   * 合理诉求表达不出来。
   */
  leafStyle: LeafStyle;
  /**
   * 季节：春 / 夏 / 秋 / 冬。
   *
   * 它不是"一个颜色开关"，而是**一组联动状态**的一键入口：
   * 树冠色相与落叶比例、地被草色、地面积雪、光雾色温、曝光。
   * 展开成五六个滑块会让玩家调出"冬天下樱花"这种自相矛盾的组合，
   * 所以季节是一等公民，其余是它的展开（见 `seasonPresets`）。
   *
   * 与时间 / 天气**正交**：季节管"世界的状态"，时间管"太阳在哪"，
   * 天气管"天在下什么"，三者可任意组合（冬天 + 暴雨是合法的）。
   */
  seasonKey: SeasonKey;
  /**
   * 时空门总开关（主路中段那扇通往海边黄昏小径的传送门）。
   *
   * 消费者：`Game.applySettings` → `PortalSystem.setEnabled`。
   * 关闭时：门体视觉与 HUD 提示一并隐藏、不再触发传送；若玩家正身处
   * 海边场景，会被直接送回原场景（不播黑屏过渡）。重新打开后门体恢复，
   * 需离开门边才会重新武装（避免站在门口被立刻吞进去）。
   */
  portalEnabled: boolean;
}

/**
 * localStorage 存储键。
 *
 * 历史键 `fps.settings.v1` 是项目前身（FPS）时代的命名，风景模拟器
 * 发布后不再沿用；旧键只在 `load()` 里做一次静默迁移：
 * 新键不存在而旧键有时，读旧键、写到新键。迁移失败也不影响启动。
 */
const STORAGE_KEY = 'scenery.settings.v1';
const LEGACY_STORAGE_KEY = 'fps.settings.v1';

export const DEFAULT_SETTINGS: SettingsState = {
  volume: 0.85,
  muted: false,
  sensitivity: 0.0022,
  invertY: false,
  fov: 72,
  /** 默认与历史行为一致（不超过设备 DPR，且封顶 2） */
  pixelRatioCap: 2,
  shadowQuality: 'high',
  detailLevel: 'full',
  volumetric: true,
  autoWeather: true,
  weatherKey: DEFAULT_WEATHER,
  weatherDwellScale: 1,
  autoTime: true,
  timeKey: DEFAULT_TIME,
  timeDwellScale: 1,
  windScale: 1,
  leafStyle: DEFAULT_LEAF_STYLE,
  seasonKey: DEFAULT_SEASON,
  portalEnabled: true,
};

/**
 * 全局设置：自由模式与游戏模式**共用**的项。
 *
 * 音频、操作、画面/性能不随模式变化；未来的游戏模式可以直接读这一组。
 */
export const GLOBAL_SETTING_KEYS = [
  'volume',
  'muted',
  'sensitivity',
  'invertY',
  'fov',
  'pixelRatioCap',
  'shadowQuality',
  'detailLevel',
  'volumetric',
] as const;
export type GlobalSettingKey = (typeof GLOBAL_SETTING_KEYS)[number];

/**
 * 自由模式的环境设置：时间 / 天气 / 季节 / 植被。
 *
 * 这是"沙盒"的一部分；游戏模式上线后由独立的环境配置接管，
 * 不继承这里的天气与季节选择（只继承上面的全局设置）。
 */
export const FREE_MODE_SETTING_KEYS = [
  'autoWeather',
  'weatherKey',
  'weatherDwellScale',
  'autoTime',
  'timeKey',
  'timeDwellScale',
  'windScale',
  'leafStyle',
  'seasonKey',
  'portalEnabled',
] as const;
export type FreeModeSettingKey = (typeof FREE_MODE_SETTING_KEYS)[number];

/**
 * 校验：给定的 key 必须是预设表里**真实存在**的档位。
 *
 * ## 为什么不能只校验"是个短字符串"
 *
 * 旧实现是 `typeof v === 'string' && v.length < 40` —— 任何字符串都放行。
 * 于是 localStorage 里一个手改的 `weatherKey: 'dusk'`（旧版本遗留，
 * 或者干脆是 `'sunny'` 这种不存在的名字）会被当成合法值读进来，
 * 一路传到 `SceneManager.setWeather` 才被 `console.warn` 丢掉，
 * 表现为"设置里选的那一档不生效，但也没有任何报错"。
 *
 * 校验必须绑定到真实的 key 集合上，这样旧版本的脏数据
 * 会在**读取时**就被回退成默认值，而不是延迟到渲染层才静默失败。
 */
function presetKey(valid: readonly string[]) {
  return (v: unknown): string | undefined =>
    typeof v === 'string' && valid.includes(v) ? v : undefined;
}

/** 每个字段的合法区间/类型校验表。读取时逐项过一遍。 */
const VALIDATORS: { [K in keyof SettingsState]: (v: unknown) => SettingsState[K] | undefined } = {
  volume: clampNum(0, 1),
  muted: bool,
  sensitivity: clampNum(0.0004, 0.012),
  invertY: bool,
  fov: clampNum(40, 100),
  /**
   * 渲染分辨率：只接受**离散档位**，不接受任意小数。
   *
   * clampNum 会把 0.3 也放行，而 0.3 的 DPR 会让画面糊到不可接受 ——
   * 画质类参数必须校验"是这几个档之一"，而不是"在区间内"。
   */
  pixelRatioCap: enumNum([0.75, 1, 1.5, 2]),
  shadowQuality: presetKey(['off', 'low', 'medium', 'high']) as (v: unknown) => ShadowQuality | undefined,
  detailLevel: presetKey(Object.keys(DETAIL_LEVELS)) as (v: unknown) => DetailLevel | undefined,
  volumetric: bool,
  autoWeather: bool,
  weatherKey: presetKey(Object.keys(WEATHER_PRESETS)),
  weatherDwellScale: clampNum(0.1, 10),
  autoTime: bool,
  timeKey: presetKey(Object.keys(TIME_PRESETS)),
  timeDwellScale: clampNum(0.1, 10),
  windScale: clampNum(0.2, 2.2),
  leafStyle: presetKey(Object.keys(LEAF_STYLES)) as (v: unknown) => LeafStyle | undefined,
  seasonKey: presetKey(Object.keys(SEASONS)) as (v: unknown) => SeasonKey | undefined,
  portalEnabled: bool,
};

function bool(v: unknown): boolean | undefined {
  return typeof v === 'boolean' ? v : undefined;
}

/** 离散数值档校验：必须是列出来的某一个值，否则回退默认。 */
function enumNum(allowed: readonly number[]) {
  return (v: unknown): number | undefined =>
    typeof v === 'number' && allowed.includes(v) ? v : undefined;
}

function clampNum(min: number, max: number) {
  return (v: unknown): number | undefined => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
    return Math.min(max, Math.max(min, v));
  };
}

/**
 * 从任意对象读出一套**合法**设置。
 *
 * 缺字段/类型不对/超范围一律回退到默认值，而不是抛错 ——
 * localStorage 里的内容不可信（用户可能手改、可能是旧版本写的）。
 */
export function sanitizeSettings(raw: unknown): SettingsState {
  const out: SettingsState = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object') return out;
  const src = raw as Record<string, unknown>;
  for (const key of Object.keys(VALIDATORS) as (keyof SettingsState)[]) {
    const v = VALIDATORS[key](src[key]);
    if (v !== undefined) {
      /// 每个 key 的类型都已被 VALIDATORS 保证，这里的断言是安全的
      out[key] = v as never;
    }
  }
  return out;
}

type Listener = (s: SettingsState) => void;

class SettingsStore {
  private state: SettingsState = { ...DEFAULT_SETTINGS };
  private listeners = new Set<Listener>();
  /** 是否已从 localStorage 读过（mount 前读一次即可） */
  private loaded = false;

  /** 读取持久化设置（幂等）。localStorage 不可用时静默用默认值。 */
  load(): SettingsState {
    if (this.loaded) return this.state;
    this.loaded = true;
    try {
      let raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        /// 旧键迁移：老版本用户的时间/天气/音设置不丢，迁完写到新键
        raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
        if (raw) window.localStorage.setItem(STORAGE_KEY, raw);
      }
      if (raw) this.state = sanitizeSettings(JSON.parse(raw));
    } catch {
      /// 隐私模式 / 存储被禁 / JSON 损坏：全部退回默认值，游戏照常跑
      this.state = { ...DEFAULT_SETTINGS };
    }
    return this.state;
  }

  get(): SettingsState {
    return this.state;
  }

  /** 批量更新。返回实际生效的值（可能被钳制过）。 */
  patch(patch: Partial<SettingsState>): SettingsState {
    this.state = sanitizeSettings({ ...this.state, ...patch });
    this.persist();
    for (const fn of this.listeners) fn(this.state);
    return this.state;
  }

  /** 恢复默认（"重置"按钮用）。 */
  reset(): SettingsState {
    this.state = { ...DEFAULT_SETTINGS };
    this.persist();
    for (const fn of this.listeners) fn(this.state);
    return this.state;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private persist(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      /// 写失败不影响本次会话内的设置生效，只是下次启动不保留
    }
  }
}

export const settingsStore = new SettingsStore();