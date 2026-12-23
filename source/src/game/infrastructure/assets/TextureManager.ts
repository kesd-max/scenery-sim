import * as THREE from 'three';
import { TEXTURE_MANIFEST, findTextureAsset, type TextureSetAsset } from '../data/assetManifest';

/**
 * TextureManager（基础设施 · 资源管理）。
 *
 * 两件事：
 * 1. 加载 PBR 贴图组：diffuse / normal / roughness / ao 四张图，构建完整
 *    MeshStandardMaterial。同一组贴图只下载一次（缓存去重）。
 * 2. 程序化纹理：金属、灰泥、混凝土这类没现成素材的表面，用 Canvas 现画
 *    噪声/划痕，避免整片纯色带来的"塑料感"，也零额外下载体积。
 *
 * 设计要点（风险文档 §2.1 加载失败不阻断启动）：
 * - 贴图加载失败时回退为同色纯材质，场景照常可玩。
 * - dispose 统一释放，会话销毁不留显存泄漏。
 * - 每张贴图按需设置 wrap / colorSpace / anisotropy：
 *   diffuse 是颜色数据（sRGB），normal/roughness/ao 是线性数据（Linear）。
 */

/** 材质使用方式：控制 UV 平铺次数（世界尺寸 → 贴图重复比）。 */
export interface TextureOptions {
  /** 贴图在世界空间中的覆盖尺寸（米）。值越小，纹理越密。 */
  tileSize?: number;
  /** 基础色调，与贴图相乘，用于区分同贴图的不同物体 */
  tint?: number;
  /** 覆盖 roughness，缺省用贴图通道 */
  roughness?: number;
  /** 覆盖 metalness（贴图组不含金属度） */
  metalness?: number;
}

interface TextureSet {
  map: THREE.Texture;
  normalMap?: THREE.Texture;
  roughnessMap?: THREE.Texture;
  aoMap?: THREE.Texture;
}

export class TextureManager {
  private loader = new THREE.TextureLoader();
  /** 已加载完成的贴图组 */
  private sets = new Map<string, TextureSet>();
  /** 并发去重：同一组只加载一次 */
  private pending = new Map<string, Promise<TextureSet | null>>();
  /** 全部由本管理器创建、需在 dispose 释放的资源 */
  private textures = new Set<THREE.Texture>();
  private materials = new Set<THREE.Material>();
  private anisotropy = 1;

  constructor(maxAnisotropy = 1) {
    this.anisotropy = Math.max(1, Math.min(8, maxAnisotropy));
  }

  /** 预加载清单内全部贴图组（并行）。失败项记录日志并跳过。 */
  async preloadAll(): Promise<void> {
    await Promise.all(TEXTURE_MANIFEST.map((set) => this.loadSet(set)));
  }

  private loadSet(asset: TextureSetAsset): Promise<TextureSet | null> {
    const cached = this.pending.get(asset.id);
    if (cached) return cached;

    const load = (file: string, colorSpace: string) =>
      new Promise<THREE.Texture | null>((resolve) => {
        this.loader.load(
          asset.base + file,
          (tex) => {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.colorSpace = colorSpace as THREE.ColorSpace;
            tex.anisotropy = this.anisotropy;
            this.textures.add(tex);
            resolve(tex);
          },
          undefined,
          (err) => {
            console.error(`[TextureManager] 贴图加载失败 ${asset.base}${file}:`, err);
            resolve(null);
          },
        );
      });

    const promise = (async () => {
      const [map, normalMap, roughnessMap, aoMap] = await Promise.all([
        load(asset.diffuse, THREE.SRGBColorSpace),
        asset.normal ? load(asset.normal, THREE.LinearSRGBColorSpace) : Promise.resolve(null),
        asset.roughness
          ? load(asset.roughness, THREE.LinearSRGBColorSpace)
          : Promise.resolve(null),
        asset.ao ? load(asset.ao, THREE.LinearSRGBColorSpace) : Promise.resolve(null),
      ]);

      // 基础色缺失 → 整组不可用，调用方回退纯色
      if (!map) return null;

      const set: TextureSet = {
        map,
        normalMap: normalMap ?? undefined,
        roughnessMap: roughnessMap ?? undefined,
        aoMap: aoMap ?? undefined,
      };
      this.sets.set(asset.id, set);
      return set;
    })();

    this.pending.set(asset.id, promise);
    return promise;
  }

  /**
   * 按贴图组 id 创建材质。
   * 返回材质由本管理器托管，dispose 时统一释放；调用方可直接复用同一实例。
   *
   * 注意：这里不设置 texture.repeat —— 平铺次数由调用方按物体尺寸改 UV
   * （见 applyBoxUV），因此同一份贴图可以被不同大小的盒体共用且密度一致。
   */
  createMaterial(id: string, opts: TextureOptions = {}): THREE.MeshStandardMaterial | null {
    const asset = findTextureAsset(id);
    if (!asset) return null;
    const set = this.sets.get(id);
    if (!set) return null;

    const mat = new THREE.MeshStandardMaterial({
      map: set.map,
      normalMap: set.normalMap,
      roughnessMap: set.roughnessMap,
      aoMap: set.aoMap,
      color: opts.tint ?? 0xffffff,
      roughness: opts.roughness ?? 1,
      metalness: opts.metalness ?? 0,
    });
    if (set.normalMap) mat.normalScale = new THREE.Vector2(0.7, 0.7);
    this.materials.add(mat);
    return mat;
  }

  /**
   * 取一张已加载的基础色贴图（用于需要单独控制 UV 的场景，如地面平面）。
   * 返回的是共享贴图，调用方不应改其 repeat（会波及其他使用者）。
   */
  getTexture(id: string): THREE.Texture | null {
    return this.sets.get(id)?.map ?? null;
  }

  /** 判断某组是否就绪（供调用方决定回退） */
  has(id: string): boolean {
    return this.sets.has(id);
  }

  // ---------------- 程序化墙面材质 ----------------

  private plasterTex: THREE.CanvasTexture | null = null;

  /**
   * 灰泥墙面材质：镇里所有民居/楼房的墙体共用。
   *
   * 旧墙体铺的是砌块贴图（线性均值 0.408），每栋楼再乘一个 tint ——
   * 贴图本身把颜色压暗、又把"砖缝"烙进每一面墙，结果整片基地的
   * 房子只能靠微弱的 tint 差互相区分，用户评价"房屋颜色很难看"。
   *
   * 灰泥的底图是**近白**的（sRGB ≈ 233）：亮度和色相几乎完全交给
   * 材质的 tint，贴图只负责极轻的大块抹灰斑驳。这样调色盘就是
   * levelLayout 里每栋楼写下的 wallTint 本身，加一栋房子不需要任何新贴图。
   * 覆土/抹灰本来就压掉了砖缝尺度，4 米一铺也看不出重复。
   */
  createPlasterMaterial(tint: number): THREE.MeshStandardMaterial {
    if (!this.plasterTex) {
      /**
       * 基数 233 ± 9：斑驳幅度刻意小于 4%。再大墙面在顺光下会出现
       * 肉眼可辨的"云斑"，近看像霉点；环境细节（applyEnvDetail）
       * 还会再叠一层世界坐标污渍，细颗粒交给它。
       */
      const tex = this.createNoiseTexture(256, { base: 233, amplitude: 9, scale: 5, octaves: 4 });
      /// 颜色贴图必须是 sRGB（createNoiseTexture 默认给线性，供粗糙度用）
      tex.colorSpace = THREE.SRGBColorSpace;
      this.plasterTex = tex;
    }
    const mat = new THREE.MeshStandardMaterial({
      map: this.plasterTex,
      color: tint,
      roughness: 0.92,
      metalness: 0,
    });
    this.materials.add(mat);
    return mat;
  }

  // ---------------- 程序化屋顶瓦片 ----------------

  private roofTex: THREE.CanvasTexture | null = null;

  /**
   * 屋面瓦材质：双坡/四坡/尖塔的坡面共用。
   *
   * 旧屋顶铺砌块贴图（线性均值 0.408），4 米一铺的"大砖墙"压在
   * 2~3 米宽的屋面上，观感就是"屋顶是一堵斜放的墙" ——
   * 用户评价"房屋的房顶太难看"，一半的锅在这张贴图上。
   *
   * 与灰泥同思路：底图**近白**（瓦面 238、叠缝暗线约 190），
   * 明度与色相全部交给 tint（= levelLayout 的 roofTint），
   * 贴图只负责瓦的结构：
   * - 每 4 米 8 排瓦垄（一排 0.5m），垄间一条暗压缝；
   * - 每排 8 片、奇数排错半片，竖缝错开才有"瓦"的拼铺感；
   * - 每片瓦自带 ±7 的明度抖动，避免整排一个色；
   * - 排底渐变压暗（上一排压住下一排的投影），
   *   这比画一条纯色缝更像瓦片叠置。
   *
   * 画布 256×256 且横竖都按整格分片，四边无缝平铺。
   */
  createRoofMaterial(tint: number): THREE.MeshStandardMaterial {
    if (!this.roofTex) {
      const size = 256;
      const rows = 8;   // 一行 = 0.5m（WALL_TILE=4m 时）
      const cols = 8;   // 一片 = 0.5m 宽 → 每排 8 片错缝
      const cw = size / cols;
      const ch = size / rows;

      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('2D context unavailable');

      ctx.fillStyle = 'rgb(232, 232, 232)';
      ctx.fillRect(0, 0, size, size);

      for (let r = 0; r < rows; r++) {
        const y0 = r * ch;
        /// 奇数排整体错半片 —— 竖缝不对齐，瓦的拼铺感就来自这里
        const offset = (r % 2) * (cw / 2);
        for (let c = 0; c < cols; c++) {
          const v = 238 + Math.round((Math.random() - 0.5) * 14);
          const x0 = c * cw + offset;

          /**
           * 单片瓦：上亮下暗的竖向渐变（排底被下一排叠住，
           * 光照不到，自然是一条压缝）。跨越右边界的那一片
           * 要回卷到左缘再画一次，否则平铺接缝会露出半片异色瓦。
           */
          const paint = (x: number) => {
            const g = ctx.createLinearGradient(0, y0, 0, y0 + ch);
            g.addColorStop(0, `rgb(${v + 5}, ${v + 5}, ${v + 5})`);
            g.addColorStop(0.8, `rgb(${v}, ${v}, ${v})`);
            g.addColorStop(1, `rgb(${v - 30}, ${v - 30}, ${v - 30})`);
            ctx.fillStyle = g;
            ctx.fillRect(x, y0, cw, ch);
            /// 竖缝：瓦片左缘一条细暗线
            ctx.fillStyle = 'rgba(110, 110, 110, 0.5)';
            ctx.fillRect(x, y0, 1.5, ch);
          };
          paint(x0);
          if (x0 + cw > size) paint(x0 - size);
        }
        /// 排缝：排与排之间再压一条明确暗线（渐变之外的第二重"叠置"提示）
        ctx.fillStyle = 'rgba(100, 100, 100, 0.55)';
        ctx.fillRect(0, y0, size, 1.5);
      }

      /// 细颗粒：1600 个半透明小点，近看有"陶瓦表面"的颗粒，远看不可见
      for (let i = 0; i < 1600; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        ctx.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
        ctx.fillRect(x, y, 1.5, 1.5);
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = this.anisotropy;
      this.textures.add(tex);
      this.roofTex = tex;
    }
    const mat = new THREE.MeshStandardMaterial({
      map: this.roofTex,
      color: tint,
      roughness: 0.95,
      metalness: 0,
    });
    this.materials.add(mat);
    return mat;
  }

  // ---------------- 程序化纹理 ----------------

  /**
   * 生成噪声纹理（灰阶，用于 roughness/凹凸混合）。
   * 采用 value noise + 多层叠加，比纯随机白噪声更像真实表面颗粒。
   */
  createNoiseTexture(
    size = 256,
    opts: { base?: number; amplitude?: number; scale?: number; octaves?: number } = {},
  ): THREE.CanvasTexture {
    const base = opts.base ?? 128;
    const amplitude = opts.amplitude ?? 40;
    const scale = opts.scale ?? 8;
    const octaves = opts.octaves ?? 4;

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');

    // 预生成各层随机网格，再双线性插值取样（value noise）
    const grids: number[][][] = [];
    for (let o = 0; o < octaves; o++) {
      const g = Math.max(2, scale * Math.pow(2, o));
      const grid: number[][] = [];
      for (let y = 0; y <= g; y++) {
        const row: number[] = [];
        for (let x = 0; x <= g; x++) row.push(Math.random());
        grid.push(row);
      }
      grids.push(grid);
    }

    const smooth = (t: number) => t * t * (3 - 2 * t);
    const sample = (grid: number[][], g: number, u: number, v: number) => {
      const fx = u * g;
      const fy = v * g;
      const x0 = Math.floor(fx) % g;
      const y0 = Math.floor(fy) % g;
      const x1 = (x0 + 1) % g;
      const y1 = (y0 + 1) % g;
      const tx = smooth(fx - Math.floor(fx));
      const ty = smooth(fy - Math.floor(fy));
      const a = grid[y0][x0] * (1 - tx) + grid[y0][x1] * tx;
      const b = grid[y1][x0] * (1 - tx) + grid[y1][x1] * tx;
      return a * (1 - ty) + b * ty;
    };

    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        let n = 0;
        let amp = 1;
        let total = 0;
        for (let o = 0; o < octaves; o++) {
          const g = Math.max(2, scale * Math.pow(2, o));
          n += sample(grids[o], g, u, v) * amp;
          total += amp;
          amp *= 0.5;
        }
        n = n / total;
        const value = Math.max(0, Math.min(255, base + (n - 0.5) * 2 * amplitude));
        const i = (y * size + x) * 4;
        img.data[i] = value;
        img.data[i + 1] = value;
        img.data[i + 2] = value;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.LinearSRGBColorSpace;
    tex.anisotropy = this.anisotropy;
    this.textures.add(tex);
    return tex;
  }

  /** 释放全部贴图与材质（会话销毁）。 */
  dispose(): void {
    for (const mat of this.materials) mat.dispose();
    for (const tex of this.textures) tex.dispose();
    this.materials.clear();
    this.textures.clear();
    this.sets.clear();
    this.pending.clear();
  }
}