/**
 * 爬山虎（地锦 · 墙面攀援植被）。
 *
 * 用户原话："房屋太空了，外面加上爬山虎"。
 *
 * ## 为什么是"藤"而不是"一整张贴图"
 *
 * 墙面绿化最省的做法是给墙贴一张常春藤贴图，但那会把整面墙糊成
 * 一块均匀的绿 —— 真实爬山虎是**从根部长出来的若干条藤**，
 * 每条藤沿墙向上爬、左右微微摆，叶子只挂在藤上，
 * 于是墙面上是"一条条上窄下宽的绿痕 + 大片露出的墙色"。
 * 这个疏密结构才是它好看的原因，贴图做不出来（也不该做：
 * 本项目零外部贴图，见 treeGeometry 文件头）。
 *
 * ## 数据来源：只吃"落地的外墙盒"
 *
 * 建筑墙体本身就是 `LEVEL_BOXES` 里的 `kind:'building' + variant:'wall'`
 * 盒体（门洞窗洞已经拆成段，见 levelLayout 的墙段生成），所以：
 * - **门洞自动不会被爬满**：墙段在门口本来就断开；
 * - **二层不会凭空长藤**：只取底边贴地的盒（`y - hy < 0.6`），
 *   爬山虎不可能从六米高的墙面中间开始长；
 * - **内墙不爬**：面的外侧 0.6m 内还有别的墙盒 = 这面是夹在中间的
 *   （室内墙或两栋楼的贴面），看不见也不该有藤。
 *
 * ## 一个 Mesh、一次 draw call
 *
 * 所有藤叶合成一份几何（每片叶 4 顶点），顶点色存"绿~金~绛红"的
 * 秋意分布，alphaMap 用程序化地锦图集（G 通道掩码，见 treeGeometry）。
 * 不实例化：叶子的朝向/大小/颜色/UV 全在顶点里，实例化省不下什么，
 * 反而要为每片叶维护矩阵。总量按 LEAF_CAP 封顶（约 2 万片 = 8 万顶点）。
 *
 * ## 不投影、不随风
 *
 * 贴墙的小叶片投影在墙上是看不出的噪点，白白多一遍深度 pass；
 * 藤叶被墙挡着，风摆幅度也极小。真要做风，得连"贴墙不穿透"的
 * 约束一起写，收益不值。
 */

import * as THREE from 'three';
import { LEVEL_BOXES, type BoxDef } from '../../infrastructure/data/levelLayout';
import { createLeafAtlas } from './treeGeometry';

/** 无状态哈希（与 levelLayout / treeGeometry 同一手法） */
const h01 = (n: number) => {
  const v = Math.sin(n * 127.1) * 43758.5453;
  return v - Math.floor(v);
};

/** 叶片总量上限（片）。超了就停止添加，保证一次构建的开销有界。 */
const LEAF_CAP = 20000;

/** 一块可爬的外墙面（沿墙方向 u，竖直方向 y）。 */
interface WallFace {
  /** 0 = 墙薄轴是 X（面法线沿 ±X，u 沿 Z）；1 = 薄轴是 Z */
  axis: 0 | 1;
  /** 法线方向（+1 / -1） */
  sign: number;
  /** 面所在平面坐标（axis=0 时是 x，axis=1 时是 z） */
  plane: number;
  /** 沿墙的起止（世界坐标，u0 < u1） */
  u0: number;
  u1: number;
  /** 墙面底/顶 */
  y0: number;
  y1: number;
}

/** 收集所有可爬的外墙面。 */
function collectFaces(): WallFace[] {
  const walls = LEVEL_BOXES.filter(
    (b) => b.kind === 'building' && b.variant === 'wall',
  );
  const faces: WallFace[] = [];

  /**
   * "这面墙外侧 0.6m 里还有别的墙盒吗" —— 有就是夹在中间的面。
   * 用盒体 AABB 相交判，不引物理引擎：这是一次性的布局期计算。
   */
  const buried = (b: BoxDef, axis: 0 | 1, sign: number): boolean => {
    const px = axis === 0 ? b.x + sign * (b.hx + 0.3) : b.x;
    const pz = axis === 1 ? b.z + sign * (b.hz + 0.3) : b.z;
    const phx = axis === 0 ? 0.3 : b.hz - 0.02;
    const phz = axis === 1 ? 0.3 : b.hx - 0.02;
    const phy = b.hy - 0.02;
    for (const o of walls) {
      if (o === b) continue;
      if (
        Math.abs(px - o.x) < phx + o.hx &&
        Math.abs(b.y - o.y) < phy + o.hy &&
        Math.abs(pz - o.z) < phz + o.hz
      ) {
        return true;
      }
    }
    return false;
  };

  for (const b of walls) {
    /// 只爬落地的墙（四层楼的第三层墙面不该凭空长藤）
    if (b.y - b.hy > 0.6) continue;
    const axis: 0 | 1 = b.hx < b.hz ? 0 : 1;
    for (const sign of [-1, 1]) {
      if (buried(b, axis, sign)) continue;
      const thick = axis === 0 ? b.hx : b.hz;
      faces.push({
        axis,
        sign,
        plane: axis === 0 ? b.x + sign * thick : b.z + sign * thick,
        u0: axis === 0 ? b.z - b.hz : b.x - b.hx,
        u1: axis === 0 ? b.z + b.hz : b.x + b.hx,
        y0: b.y - b.hy,
        y1: b.y + b.hy,
      });
    }
  }
  return faces;
}

/**
 * 地锦的三种秋色（线性反照率）。
 *
 * 参考实拍：一面爬满的西山墙，下部还是深绿，中段转金黄，
 * 顶部与外缘先红 —— 红色集中在**受光最好的梢头**。
 * 所以配色按"藤的高度"加权往绛红偏，而不是逐叶均匀抽签。
 *
 * 亮度这一档被截图打回过一次：第一版绿给到 (0.022,0.062,0.016)
 * （按"深绿藤叶"直觉取的），结果在奶黄墙面上是一串串**近黑**的
 * 斑点，看着像墙上的霉斑而不是植物。藤叶是薄叶、贴墙受光，
 * 反照率要明显高于树冠内膛，绿给到 0.045/0.105/0.030 才是
 * "阳光下的爬山虎"。
 */
const IVY_GREEN: [number, number, number] = [0.045, 0.105, 0.030];
const IVY_GOLD: [number, number, number] = [0.210, 0.140, 0.026];
const IVY_RED: [number, number, number] = [0.200, 0.030, 0.038];

/** 累积几何缓冲。 */
interface Buf {
  pos: number[];
  nrm: number[];
  uv: number[];
  col: number[];
  idx: number[];
}

/**
 * 挂一片叶（一张贴墙的四边形）。
 *
 * 与树冠 card 的区别：**不 billboard**。爬山虎是贴在墙上的，
 * 卡面必须与墙面平行（外偏 off 厘米避免 z-fighting），
 * 否则一转镜头叶子就变成"竖在墙前的一片片纸"。
 */
function pushLeaf(
  buf: Buf,
  face: WallFace,
  uc: number,
  yc: number,
  size: number,
  rot: number,
  off: number,
  cell: number,
  color: [number, number, number],
): void {
  const base = buf.pos.length / 3;
  const cr = Math.cos(rot), sr = Math.sin(rot);
  const hs = size * 0.5;
  /// 叶形略长于宽（掌状叶的长轴沿裂片方向）
  const corners: Array<[number, number]> = [
    [-hs * 0.86, -hs], [hs * 0.86, -hs], [hs * 0.86, hs], [-hs * 0.86, hs],
  ];
  /// 2×2 图集里的一格，内缩 1.5% 防邻格渗色
  const qx = (cell % 2) * 0.5;
  const qy = Math.floor(cell / 2) * 0.5;
  const e = 0.0075;
  const uvs: Array<[number, number]> = [
    [qx + e, qy + e], [qx + 0.5 - e, qy + e], [qx + 0.5 - e, qy + 0.5 - e], [qx + e, qy + 0.5 - e],
  ];
  const nx = face.axis === 0 ? face.sign : 0;
  const nz = face.axis === 1 ? face.sign : 0;
  for (let k = 0; k < 4; k++) {
    const a = corners[k][0] * cr - corners[k][1] * sr;
    const b = corners[k][0] * sr + corners[k][1] * cr;
    if (face.axis === 0) {
      buf.pos.push(face.plane + face.sign * off, yc + b, uc + a);
    } else {
      buf.pos.push(uc + a, yc + b, face.plane + face.sign * off);
    }
    buf.nrm.push(nx, 0.06, nz);
    buf.uv.push(uvs[k][0], uvs[k][1]);
    buf.col.push(color[0], color[1], color[2]);
  }
  buf.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

export class IvyField {
  readonly root = new THREE.Group();
  private readonly material: THREE.MeshStandardMaterial;
  private readonly atlas: THREE.DataTexture;
  private mesh: THREE.Mesh | null = null;

  /** 诊断用 */
  readonly stats: { faces: number; vines: number; leaves: number };

  constructor() {
    this.root.name = 'ivy';
    this.atlas = createLeafAtlas('ivy');
    /**
     * 叶材质：顶点色 + alphaMap（G 通道掩码）。
     *
     * Three 的 alphaMap 只取绿色通道 —— 与 treeGeometry 的
     * "G 存形状、R 存明暗"约定天然对上，所以这张图集可以直接当
     * 裁剪掩码用。alphaTest 0.45：叶缘的渐隐带被切掉一半，
     * 得到"有齿缘但不糊"的轮廓（再低会连叶尖一起丢）。
     * roughness 0.55：地锦叶面有蜡质，正午会有细碎的高光；
     * 给成树冠的 0.84 会哑光得像绒布。
     */
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      alphaMap: this.atlas,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.55,
      metalness: 0,
    });

    const buf: Buf = { pos: [], nrm: [], uv: [], col: [], idx: [] };
    const faces = collectFaces();
    let vines = 0;
    let leaves = 0;

    faces.forEach((f, fi) => {
      const width = f.u1 - f.u0;
      const height = f.y1 - f.y0;
      /// 太窄的墙段（门垛、窗间墙）不爬：一两条藤挤在 0.6m 宽里是噪点
      if (width < 1.2 || height < 1.2) return;
      /**
       * 约四分之三的外墙爬藤。不是每面墙都要爬满 —— "空墙 + 几片绿痕"
       * 才是用户说的"房子太空"被治好的样子；全爬满反而变成绿盒子。
       */
      if (h01(fi * 7.13 + 1.7) > 0.75) return;

      /**
       * 每条墙面 2~4 条藤。藤数与步长是**一对跷跷板**：
       * 步长压到 0.12m 之后每条藤约 50 片叶，再留 5 条藤就会顶到
       * LEAF_CAP（2 万片）—— 顶cap的表现不是报错，而是**后面那几栋
       * 楼的藤凭空消失**（循环 break 掉了）。所以加密靠"藤内变密"，
       * 不靠"藤数变多"。
       */
      const nVines = 2 + Math.floor(h01(fi * 3.71 + 0.3) * Math.min(3, width / 2.0));
      for (let v = 0; v < nVines; v++) {
        if (leaves >= LEAF_CAP) break;
        vines++;
        const seed = fi * 131 + v * 7.7;
        const uStart = f.u0 + width * (0.08 + h01(seed + 1) * 0.84);
        /// 爬藤高度：矮墙爬满，高墙爬到 3~5m（地锦的真实能力上限）
        const climb = Math.min(height, 2.2 + h01(seed + 2) * 3.0);
        const sway = 0.10 + h01(seed + 3) * 0.22;
        const freq = 2.2 + h01(seed + 4) * 3.4;
        const phase = h01(seed + 5) * 6.283;
        const drift = (h01(seed + 6) - 0.5) * 0.5;
        /**
         * 步长 0.12m + 叶宽 0.15~0.28m：这两个数一起决定藤是
         * "一条链"还是"一道痕"。
         *
         * 前两版分别给 0.24 / 0.16m 步长，近景基线（shot-ivyWall）
         * 里藤仍是**一串隔得开开的彩色图钉** —— 因为叶片竖直方向
         * 只有 0.17m 上下，步长接近叶高，叶与叶之间必然露出墙。
         * 0.12m 让相邻叶**上下压边**，横向再抖 ±0.10m，
         * 一条藤就成了一条 0.4m 左右宽的绿痕。
         */
        const nSteps = Math.max(8, Math.round(climb / 0.12));

        for (let s = 0; s <= nSteps; s++) {
          if (leaves >= LEAF_CAP) break;
          const t = s / nSteps;
          const y = f.y0 + t * climb;
          const u = uStart
            + Math.sin(t * freq + phase) * sway * width * 0.5
            + drift * t * width * 0.25;
          if (u < f.u0 + 0.08 || u > f.u1 - 0.08) continue;

          /// 越靠藤顶叶越密（真实地锦的梢头是一簇），下部稀疏
          const perStep = t > 0.45 ? 2 : 1;
          for (let k = 0; k < perStep; k++) {
            const lk = seed + s * 3.3 + k * 17.7;
            const size = 0.15 + h01(lk) * 0.13;
            pushLeaf(
              buf, f,
              u + (h01(lk + 1.1) - 0.5) * 0.20,
              y + (h01(lk + 2.3) - 0.5) * 0.16,
              size,
              h01(lk + 3.7) * Math.PI * 2,
              /**
               * 外偏 0.09~0.16m。下限不是随手给的：墙根有一圈**勒脚**
               * （石质墙裙，外凸 7cm，见 levelLayout），叶面贴墙 5cm
               * 会整片埋进石头里 —— 墙脚那一段就"断藤"了。
               */
              0.09 + h01(lk + 4.9) * 0.07,
              Math.floor(h01(lk + 5.5) * 4),
              ivyColor(h01(lk + 6.1), t),
            );
            leaves++;
          }
        }
      }
    });

    if (buf.pos.length > 0) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(buf.nrm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(buf.col, 3));
      g.setIndex(buf.idx);
      g.computeBoundingSphere();
      this.mesh = new THREE.Mesh(g, this.material);
      this.mesh.name = 'ivy-walls';
      this.mesh.receiveShadow = true;
      this.root.add(this.mesh);
    }
    this.stats = { faces: faces.length, vines, leaves };
  }

  /**
   * 季节：整体染色 + 冬季落叶。
   *
   * 地锦是**落叶藤本**：冬天墙上只剩褐色细茎。这里不做"只剩茎"
   * （茎没有单独几何），而是整片隐藏 —— 比"冬天挂满绿叶"诚实，
   * 也不会让人以为藤被冻成了绿色。
   */
  setSeason(tint: readonly [number, number, number], keep: number): void {
    this.material.color.setRGB(tint[0], tint[1], tint[2]);
    this.root.visible = keep > 0.25;
  }

  dispose(): void {
    this.mesh?.geometry.dispose();
    this.material.dispose();
    this.atlas.dispose();
    this.root.clear();
  }
}

/** 藤叶配色：绿色主导，按"随机 + 藤顶偏红"混入金/绛。 */
function ivyColor(roll: number, t: number): [number, number, number] {
  const redW = Math.min(1, 0.10 + t * 0.55);
  const c =
    roll < 1 - redW
      ? IVY_GREEN
      : roll < 1 - redW * 0.45
        ? IVY_GOLD
        : IVY_RED;
  const k = 0.82 + h01(roll * 91.7) * 0.36;
  return [c[0] * k, c[1] * k, c[2] * k];
}
