/**
 * 资源清单（基础设施 · data 层，架构规范 §11"资源路径用集中配置"）。
 *
 * 所有模型/贴图/音频路径只在此处出现，玩法代码不得硬编码路径。
 * credits 字段对应风险文档 §8 的授权登记要求：
 * 每个外部资源必须记录作者、来源、许可证、下载日期。
 *
 * 当前阶段：暂无外部 GLB 资源，地图使用程序化几何（SceneManager）；
 * 主人公已改为程序化生成的 MC 风格方块人（见 runtime/playerModel.ts）。
 * 后续替换真实模型时，在此登记 id → path，并在 ASSET_CREDITS.md 补授权记录。
 */

export interface ModelAsset {
  /** 逻辑 id，玩法/场景代码只引用它 */
  id: string;
  /** 相对 public/ 的路径 */
  path: string;
  /** 目标尺寸（米）。ModelAdapter 会按包围盒缩放至该尺寸区间 */
  targetSize?: { width?: number; height?: number; depth?: number };
  /** 模型正面朝向修正（弧度），用于统一"前向为 -Z"的约定 */
  yawOffset?: number;
  /** 是否需要生成简化碰撞体（建筑/掩体类） */
  collides?: boolean;
  credits?: {
    author: string;
    source: string;
    license: string;
    downloaded: string;
  };
}

/**
 * 模型清单。
 *
 * 地图与植被仍是程序化几何（不依赖外部资源）；这里只登记**确实被
 * 加载**的模型。每一项都必须能在运行时追到消费者，否则就是死资源。
 *
 * 新增一行的最小格式：
 *
 * { id: 'building_warehouse', path: 'assets/models/buildings/warehouse.glb',
 *   targetSize: { height: 5.2 }, collides: true,
 *   credits: { author: '...', source: 'https://...', license: 'CC0', downloaded: '2026-12-02' } }
 */
export const MODEL_MANIFEST: ModelAsset[] = [
  /**
   * 主人公已改为程序化 MC 风格方块人（runtime/playerModel.ts），
   * 不再加载 `player.glb`。旧白膜文件已从 public/ 删除，减少 GitHub 包体积。
   */
];

// ============================================================
// PBR 贴图组清单
//
// 材质目录约定（由 scripts/prepare-textures.mjs 产出）：
//   <base>diffuse.webp    基础色（sRGB）
//   <base>normal.webp     切线空间法线（由 disp 高度图 Sobel 生成）
//   <base>roughness.webp  粗糙度（灰度）
//   <base>ao.webp         环境光遮蔽（灰度）
//
// 源资源为 4K EXR，diffuse/normal 压到 1K、AO/roughness 512，WebP 后全部约 0.7MB。
// ============================================================

export interface TextureSetAsset {
  /** 逻辑 id，材质代码只引用它 */
  id: string;
  /** 相对 public/ 的目录，末尾带斜杠 */
  base: string;
  /** 基础色文件名 */
  diffuse: string;
  /** 法线文件名，缺省表示该组无法线 */
  normal?: string;
  /** 粗糙度文件名 */
  roughness?: string;
  /** AO 文件名 */
  ao?: string;
  credits?: {
    author: string;
    source: string;
    license: string;
    downloaded: string;
  };
}

/** 工作区自带模型资源包内的 PBR 材质（见 ASSET_CREDITS.md 登记）。 */
const LOCAL_ASSET_CREDITS = {
  author: '工作区自带资源包（来源待补充）',
  source: 'D:/fps/游戏模型',
  license: '待确认（内部使用）',
  downloaded: '2026-12-02',
};

export const TEXTURE_MANIFEST: TextureSetAsset[] = [
  {
    id: 'ground_grass',
    base: 'assets/textures/pbr/grass/',
    diffuse: 'diffuse.webp',
    normal: 'normal.webp',
    roughness: 'roughness.webp',
    ao: 'ao.webp',
    credits: LOCAL_ASSET_CREDITS,
  },
  {
    id: 'wall_block',
    base: 'assets/textures/pbr/block/',
    diffuse: 'diffuse.webp',
    normal: 'normal.webp',
    roughness: 'roughness.webp',
    ao: 'ao.webp',
    credits: LOCAL_ASSET_CREDITS,
  },
];

export function findTextureAsset(id: string): TextureSetAsset | undefined {
  return TEXTURE_MANIFEST.find((t) => t.id === id);
}

/** 按 id 查清单，未登记时返回 undefined（调用方需回退到程序化几何）。 */
export function findModelAsset(id: string): ModelAsset | undefined {
  return MODEL_MANIFEST.find((m) => m.id === id);
}
