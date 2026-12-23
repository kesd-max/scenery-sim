/**
 * 空中飘落物样式预设（无 / 秋叶 / 樱花 / 雪）。
 *
 * ## 为什么单独一个数据文件
 *
 * 配色与形状参数要同时被三处读：
 * - `LeafField`（着色器 uniform）
 * - `SettingsScreen`（档位按钮的标签）
 * - `settings.ts`（localStorage 的合法性校验：key 必须在表里）
 *
 * 抄在两边就会漂移 —— 项目里已经吃过"探针手抄 TREE_MIN_GAP"的亏。
 * 这里沿用 `weatherPresets` / `timePresets` 的写法：数据一张表，
 * 谁用谁 import。
 *
 * ## 季节与飘落物是两层
 *
 * `seasonPresets` 的一键切换会**同时**设定这里的 `leafStyle`
 * （春=樱花、夏=无、秋=秋叶、冬=雪），但玩家之后仍可单独改飘落物。
 * 两层不是重复：季节是"世界状态"，飘落物是"空中粒子的表现"，
 * 后者可以在季节之上被临时覆盖（例如"冬天的秋叶"这种实验性组合）。
 *
 * ## 颜色是线性空间的反照率
 *
 * 与 `FOLIAGE_PALETTES` 同理：这些值还要乘光照倍率（0.62~1.15），
 * 最终像素由 sRGB OETF 转换。所以数值看着"偏暗"是正常的 ——
 * 写 0.9 的线性值转成 sRGB 已经接近 0.96 的白。
 */

export type LeafStyle = 'none' | 'autumn' | 'sakura' | 'snow';

export interface LeafPreset {
  key: LeafStyle;
  /** UI 标签 */
  label: string;
  /** 一句话说明（UI 提示 / 文档） */
  note: string;
  /** 颜色渐变两端（线性空间） */
  colA: [number, number, number];
  /** 颜色渐变另一端 */
  colB: [number, number, number];
  /** 尺寸倍率（花瓣与雪花比秋叶小一圈） */
  sizeScale: number;
  /** 下落速度倍率（花瓣更轻、雪更慢） */
  fallScale: number;
  /** 自转/翻转速度倍率（花瓣打旋更明显；雪几乎不翻） */
  spinScale: number;
  /** 水平飘摆倍率（雪在风里左右飘得最远） */
  driftScale: number;
  /** 同屏飘落物数量（雪要密才像下雪） */
  count: number;
  /**
   * 距离淡出区间。
   *
   * `in` 是近处淡入（贴着镜头的一颗粒子会糊满屏幕），
   * `out` 是远处淡出（太远的粒子只有几个像素，会闪成噪点）。
   * 雪的 out 给到 34m —— 雪幕本身是远景的一部分，
   * 只画 18m 的话抬头看不见"天在下雪"。
   */
  fadeIn: [number, number];
  fadeOut: [number, number];
}

export const LEAF_STYLES: Record<LeafStyle, LeafPreset> = {
  /** 无：盛夏空中没有飘落物（不是"关掉功能"，是季节本身就没有） */
  none: {
    key: 'none',
    label: '无',
    note: '空中不出现飘落物',
    colA: [0, 0, 0],
    colB: [0, 0, 0],
    sizeScale: 0,
    fallScale: 0,
    spinScale: 0,
    driftScale: 0,
    count: 0,
    fadeIn: [0, 0],
    fadeOut: [0, 0],
  },

  autumn: {
    key: 'autumn',
    label: '秋叶',
    note: '暖黄 → 棕红，配少量未转色的青绿',
    /// 与初版一致：介于"未转色青黄"与"典型秋叶橙"之间
    colA: [0.62, 0.36, 0.10],
    colB: [0.92, 0.55, 0.16],
    sizeScale: 1.0,
    fallScale: 1.0,
    spinScale: 1.0,
    driftScale: 1.0,
    /**
     * 同屏 340 片（用户："落叶和樱花飘落的密度再大一点"）。
     *
     * 原值 140 在 34×34×13m 的盒体里等于每 110m³ 才一片 ——
     * 走在林间偶尔才看见一片，"秋意"完全靠树冠颜色撑。
     * 340 片是"抬头能看见一片帘子、但还数得清单片"的位置；
     * 上限受 `LEAF_SEED_CAPACITY`（1200，雪档在用）约束。
     */
    count: 340,
    fadeIn: [2.6, 5.2],
    fadeOut: [18.5, 9.5],
  },

  sakura: {
    key: 'sakura',
    label: '樱花',
    note: '淡粉花瓣，飘落更慢、打旋更明显',
    /**
     * 花瓣的"白里透粉"。
     *
     * 第一版取 [0.82,0.50,0.58] / [0.99,0.78,0.84]，实拍出来是**白点**
     * （线性 0.99 经 sRGB 转换已经贴到 1.0，再乘暖阳就纯白）——
     * 看起来像下雪而不是樱花。现在整体压暗一档，让粉在暖光下还留得住：
     * 转换后大约是 rgb(0.83,0.57,0.64) → 明显的粉。
     */
    colA: [0.62, 0.26, 0.34],
    colB: [0.86, 0.50, 0.60],
    sizeScale: 0.95,
    fallScale: 0.78,
    spinScale: 1.35,
    driftScale: 1.15,
    /**
     * 同屏 460 片（用户："落叶和樱花飘落的密度再大一点"）。
     *
     * 花瓣比落叶小、颜色浅，同样的"每立方米片数"在视觉上更稀疏，
     * 所以樱花给得比秋叶更高一档。460 仍低于 `LEAF_SEED_CAPACITY`
     * 的 1200 —— 雪幕要占满整个容量，不能挤掉它。
     */
    count: 460,
    fadeIn: [2.4, 4.8],
    fadeOut: [16.0, 8.5],
  },

  /**
   * 雪。
   *
   * ## 为什么雪也放在飘落物系统里
   *
   * 它和落叶的物理行为完全同类：一堆 billboard 在相机周围盒子里下落、
   * 被风推着飘、按距离淡出。另写一套 SnowField 只会复制这 300 行，
   * 然后两套的风力/淡出/盒体逻辑各自漂移。
   *
   * ## 参数为什么是这些
   *
   * - 颜色：近白但**偏冷**（线性 0.74~0.94）。给纯白 (1,1,1) 在暖阳下
   *   会整片过曝、丢失所有颗粒边界 —— 和樱花第一版踩的是同一个坑。
   * - 落速 0.75：真实雪 0.8~1.5 m/s，我们的单位是米，取慢端更像"飘"。
   * - 数量 1200：盒体 34×34×13m，1200 片才有连续的雪幕感；
   *   200 片看起来像"下雪刚开始"。雪花比叶子小得多，数量必须更高。
   * - fadeOut 34m：雪要能抬头看到远处在下，18m 的盒子边缘会露馅。
   */
  snow: {
    key: 'snow',
    label: '雪',
    note: '冷白雪花，落得慢、飘得远',
    colA: [0.74, 0.78, 0.84],
    colB: [0.92, 0.95, 0.99],
    sizeScale: 0.38,
    fallScale: 0.75,
    spinScale: 0.45,
    driftScale: 1.75,
    count: 1200,
    fadeIn: [3.0, 6.0],
    fadeOut: [34.0, 16.0],
  },
};

/** 设置界面按这个顺序排档位 */
export const LEAF_STYLE_ORDER: readonly LeafStyle[] = ['none', 'autumn', 'sakura', 'snow'];

/** 默认样式（保持现状：秋季落叶） */
export const DEFAULT_LEAF_STYLE: LeafStyle = 'autumn';
