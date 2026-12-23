/**
 * 程序化树木几何（零外部资源）。
 *
 * ## 来源
 *
 * 移植自参考项目 「D:/Hillpasstrail-main/src/trees_foliage.js」 的两个核心函数：
 * - 「makeCurvedTube」：Catmull-Rom 样条 + Parallel Transport 的锥形管道
 * - 「buildPineVariant」 / 「buildBroadleafVariant」：按层/按簇摆 card 面片
 *
 * 以及 「src/textures.js」 的 「createFoliageAtlas2x2」 —— 用 Canvas2D
 * 在运行时画出叶片图集（G 通道存 alpha 掩码，R 通道存明暗细节）。
 *
 * ## 为什么这不算"用贴图"
 *
 * 用户要求"贴图可以不用"，指的是**不要加载美术资源文件**。
 * 这里的叶片图集是**运行时用 Canvas2D 程序化绘制**的：
 * - 不占下载体积（构建产物里没有这张图）
 * - 不依赖外部文件，改参数即可改叶形
 * - 本质是"把复杂叶形烘焙进一张数据纹理"，与噪声函数是同一种思路
 *
 * 树干、树枝完全不用纹理 —— 纯几何 + 顶点色。
 *
 * ## 为什么不逐棵树建 Mesh
 *
 * 上千棵树，每棵有几万个三角形。逐棵建 Mesh 就是数千次 draw call，
 * 在 160Hz 的固定步长下是纯浪费。全部走 InstancedMesh：
 * 每种树 × 每个变体 = 1 个实例化 draw call，总共 3 松 + 3 阔 + 3 桦 + 3 竹 + 3 柳 = 18 组。
 */

import * as THREE from 'three';

/** 叶图集分辨率。512 够用：一张卡在屏幕上通常只占 100~300 像素。 */
const ATLAS_SIZE = 512;
/** 2×2 图集，每格边长 */
const ATLAS_CELL = ATLAS_SIZE / 2;

/**
 * 确定性伪随机（参考项目的 mulberry32）。
 *
 * 用它而不是 Math.random 的原因：叶图集必须**每次启动都一样**。
 * 否则同一棵树在两次刷新之间叶形不同，截图回归就失去意义。
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 程序化叶片图集（2×2，四种 bough 变体）。
 *
 * ## 通道约定（照搬参考项目，因为着色器依赖它）
 *
 * - **G 通道 = alpha 掩码**（255 = 有叶，0 = 透明）。用 G 而不是 A，
 *   是因为 canvas 的 alpha 通道会被浏览器预乘处理，精度不可靠；
 *   把一个纯色通道当掩码用最稳。
 * - **R 通道 = 叶片明暗**（0~255），供着色器做「同一张卡内的叶色变化」，
 *   避免每片叶子都一个色。
 * - **B 通道固定 0**，留作将来扩展（如湿度、季节）。
 *
 * ## 为什么不用 A 通道
 *
 * 参考项目也是这么做的（`if (tex.g < cut) discard;`）。
 * 这是踩过坑的结论：canvas 导出到纹理时 A 通道会被预乘、
 * 在低 alpha 区域丢失细节，导致叶缘出现灰边。
 */
export function createLeafAtlas(
  kind: 'pine' | 'broadleaf' | 'birch' | 'bamboo' | 'ivy' | 'willow',
): THREE.DataTexture {
  const rng = mulberry32(
    kind === 'pine'
      ? 8811
      : kind === 'birch'
        ? 7733
        : kind === 'bamboo'
          ? 6644
          : kind === 'ivy'
            ? 5511
            : kind === 'willow'
              ? 4422
              : 9922,
  );
  const S = ATLAS_SIZE;

  // 用 RGBA 而不是 Canvas：避免 canvas 的 alpha 预乘，且不依赖 DOM
  const data = new Uint8Array(S * S * 4);
  // 全部初始化为透明（G=0）
  for (let i = 3; i < data.length; i += 4) data[i] = 255;

  /**
   * 绘制基元：把"一笔"写进 RGBA 缓冲。
   *
   * 用 CPU 光栅化而不是 Canvas2D —— 后者要 createElement('canvas')，
   * 在离屏渲染 / 无 DOM 环境（如单测）下会直接崩。
   * 这里的图形都很简单（椭圆、线段），CPU 画反而更可控。
   */
  const cell = (qx: number, qy: number) => ({
    ox: qx * ATLAS_CELL,
    oy: qy * ATLAS_CELL,
  });

  /** 椭圆填充：叶片本体 */
  const fillEllipse = (
    cx: number, cy: number, rx: number, ry: number, rot: number, lum: number,
  ) => {
    const ca = Math.cos(rot), sa = Math.sin(rot);
    const R = Math.ceil(Math.max(rx, ry)) + 1;
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        // 转到椭圆局部坐标
        const lx = dx * ca + dy * sa;
        const ly = -dx * sa + dy * ca;
        const d = (lx / rx) ** 2 + (ly / ry) ** 2;
        if (d > 1) continue;
        const px = Math.round(cx + dx);
        const py = Math.round(cy + dy);
        if (px < 0 || px >= S || py < 0 || py >= S) continue;
        const i = (py * S + px) * 4;
        // 边缘渐隐：让叶缘不是硬切，避免锯齿
        const edge = Math.min(1, (1 - d) * 5);
        const g = Math.round(255 * edge);
        if (g > data[i + 1]) {
          data[i] = lum;
          data[i + 1] = g;
          data[i + 2] = 0;
        }
      }
    }
  };

  /** 线段（细枝）：用圆形笔刷沿参数走 */
  const strokeLine = (
    x0: number, y0: number, x1: number, y1: number, w: number, lum: number,
  ) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(2, Math.ceil(len));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      // 二次贝塞尔让枝条有弧度（参考项目用 quadraticCurveTo）
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * 4;
      fillEllipse(cx, cy, w, w, 0, lum);
    }
  };

  for (let qy = 0; qy < 2; qy++) {
    for (let qx = 0; qx < 2; qx++) {
      const variant = qy * 2 + qx;
      const { ox, oy } = cell(qx, qy);
      const cx = ox + ATLAS_CELL * 0.5;
      const cy = oy + ATLAS_CELL * 0.5;

      if (kind === 'pine') {
        /**
         * 松针：从中心放射出去的"针扇"。
         *
         * 参考项目用 7 根主枝 + 26 簇针叶 + 36 根下垂针。这里简化为
         * "主枝 + 沿枝两侧成对的针"，但保留关键特征：
         * 针是**细长、成对、从枝轴两侧斜向伸出**的，
         * 这是针叶树的识别特征，画成圆片就变成阔叶了。
         */
        const nBoughs = 6 + variant;
        for (let b = 0; b < nBoughs; b++) {
          const ang = (b / nBoughs) * Math.PI * 2 + (rng() - 0.5) * 0.35 + variant * 0.4;
          const bLen = ATLAS_CELL * (0.30 + rng() * 0.16);
          const ex = cx + Math.cos(ang) * bLen;
          const ey = cy + Math.sin(ang) * bLen;

          // 主枝（深色，细）
          strokeLine(cx, cy, ex, ey, 2.2, 55);

          /**
           * 沿枝长成对伸出的针叶。
           *
           * 关键参数：
           * - 针长随离枝根的距离递减（t 从 0 到 1，长度 ×(1.15-0.5t)），
           *   这让枝条末端收尖，符合真实针叶枝的形态。
           * - 明暗 lum 随垂直位置变化：上方亮（受光）、下方暗。
           *   这个渐变由着色器再叠加一层，但图集里先给一半，
           *   否则完全不透明的部分会丢失体积感。
           */
          const nPairs = 9;
          for (let p = 0; p < nPairs; p++) {
            const t = 0.12 + (p / nPairs) * 0.88;
            const px = cx + Math.cos(ang) * bLen * t;
            const py = cy + Math.sin(ang) * bLen * t;
            // 枝轴的垂直方向
            const nx = -Math.sin(ang);
            const ny = Math.cos(ang);

            for (const sd of [-1, 1]) {
              const needleLen = ATLAS_CELL * (0.085 + rng() * 0.055) * (1.15 - t * 0.5);
              // 针叶向枝梢方向倾斜（不是纯垂直），这是针叶的"梳状"感
              const tilt = ang - sd * 0.42;
              const nxp = px + Math.cos(tilt) * needleLen * sd;
              const nyp = py + Math.sin(tilt) * needleLen * sd;
              void nx; void ny;
              // 明暗：靠上更亮
              const lum = Math.round(150 + (1 - (py - oy) / ATLAS_CELL) * 90 + (rng() - 0.5) * 30);
              fillEllipse(
                (px + nxp) / 2, (py + nyp) / 2,
                needleLen * 0.5, 2.4 + rng() * 1.6,
                tilt, Math.max(70, Math.min(250, lum)),
              );
            }
          }
        }
      } else if (kind === 'birch') {
        /**
         * 白桦：细枝 + 小圆叶。
         *
         * 与阔叶的区别全在两个比例：叶长只有阔叶的 ~55%（白桦叶
         * 实际也只有 3~6cm）、叶宽/叶长提到 0.55~0.7（更圆），
         * 枝条多半根、更细。于是同一张 512px 图集上，白桦卡是
         * "碎、透、亮"，阔叶卡是"整、厚、沉"—— 这是两者在
         * 十几米外还能分辨的主要原因（叶形本身早就看不清了）。
         * 明暗整体抬高：白桦叶薄，逆光透亮是它的标志观感。
         */
        const nTwigs = 6 + (variant % 3);
        for (let tw = 0; tw < nTwigs; tw++) {
          const ang = (tw / nTwigs) * Math.PI * 2 + (rng() - 0.5) * 0.5 + variant * 0.35;
          const len = ATLAS_CELL * (0.26 + rng() * 0.12);
          const ex = cx + Math.cos(ang) * len;
          const ey = cy + Math.sin(ang) * len;

          // 细枝：比阔叶细一档、略浅
          strokeLine(cx, cy, ex, ey, 1.8, 52);

          const nLeaves = 12 + (variant % 2) * 3;
          for (let li = 0; li < nLeaves; li++) {
            const t = 0.15 + (li / nLeaves) * 0.85;
            const px = cx + Math.cos(ang) * len * t;
            const py = cy + Math.sin(ang) * len * t;

            const side = li % 2 === 0 ? 1 : -1;
            const off = ATLAS_CELL * (0.03 + rng() * 0.045) * (1.1 - t * 0.3);
            const lx = px - Math.sin(ang) * off * side;
            const ly = py + Math.cos(ang) * off * side;

            const lLen = ATLAS_CELL * (0.03 + rng() * 0.022) * (1.05 - t * 0.2);
            const lWid = lLen * (0.55 + rng() * 0.15);
            const leafAng = ang + side * (0.4 + rng() * 0.5) + (rng() - 0.5) * 0.6;

            const lum = Math.round(140 + t * 100 + (rng() - 0.5) * 30);
            fillEllipse(lx, ly, lLen, lWid, leafAng, Math.max(95, Math.min(255, lum)));
          }
        }
      } else if (kind === 'bamboo') {
        /**
         * 竹：披针形长叶，沿细枝两两互生、整体下垂。
         *
         * 与其它三种叶的辨识差异全在**长宽比**：竹叶 10:1 以上
         * （松针虽细却是簇生，桦/阔叶的叶子是 1.5:1 的卵形）。
         *
         * 宽度这一档被近景截图打回过一次：第一版给 2.4~3.8px
         * （按真实竹叶 15:1 算的），结果 5m 外一张卡只有 150px，
         * 叶片不足一个像素宽 —— 整蓬叶在屏幕上变成"松针"，
         * 一眼看成像杉木。现在给 5~7px（约 10:1）：远看仍是细长叶，
         * 近看叶片本身能分辨，这才是"竹叶"的读法。
         */
        const nTwigs = 3 + (variant % 2);
        for (let tw = 0; tw < nTwigs; tw++) {
          /// 主枝近乎水平向两侧抽出（竹的小枝就是这个走向）
          const dirSign = tw % 2 === 0 ? 1 : -1;
          const ang = (rng() - 0.5) * 0.5 + variant * 0.35;
          const len = ATLAS_CELL * (0.32 + rng() * 0.12);
          const ex = cx + Math.cos(ang) * len * dirSign;
          const ey = cy + Math.sin(ang) * len;

          // 细枝：比阔叶的木质枝细一号
          strokeLine(cx, cy, ex, ey, 1.8, 58);

          const nLeaves = 9 + Math.floor(rng() * 3);
          for (let li = 0; li < nLeaves; li++) {
            const t = 0.16 + (li / nLeaves) * 0.84;
            const px = cx + Math.cos(ang) * len * dirSign * t;
            const py = cy + Math.sin(ang) * len * t;

            /// 互生：左右交替，叶柄略离枝
            const side = li % 2 === 0 ? 1 : -1;
            const off = ATLAS_CELL * (0.02 + rng() * 0.03) * (1.1 - t * 0.3);
            const lx = px - Math.sin(ang) * off * side * dirSign;
            const ly = py + Math.cos(ang) * off * side * dirSign;

            const lLen = ATLAS_CELL * (0.17 + rng() * 0.08) * (1.05 - t * 0.2);
            const lWid = 5.0 + rng() * 2.0; // 可见宽度（见上方被打回的推导）
            /// 下垂叶角：以水平为基准整体压低，交替左右斜垂
            const droop = 0.55 + rng() * 0.55;
            const leafAng =
              (dirSign > 0 ? 0 : Math.PI) +
              side * droop * 0.6 +
              (rng() - 0.5) * 0.4;

            const lum = Math.round(170 + (1 - t) * 55 + (rng() - 0.5) * 25);
            fillEllipse(
              lx + Math.cos(leafAng) * lLen * 0.45,
              ly + Math.sin(leafAng) * lLen * 0.45 + lLen * 0.18, // 叶尖坠得更低
              lLen * 0.5, lWid,
              leafAng, Math.max(110, Math.min(255, lum)),
            );
          }
        }
      } else if (kind === 'willow') {
        /**
         * 垂柳：整格是几根**从上垂到下**的柳条。
         *
         * 与其它叶图集最本质的差别是构图方向：别的图集都是围绕
         * 卡片中心向四周散开的 bough 团簇，柳条则是一条竖直的线 ——
         * 树冠几何会把同一格的卡沿竖直方向叠成 3~4m 长的柳帘
         * （见 buildWillow），这里只负责把"一根柳条"画好：
         * - 枝条细、略弯，从格子上缘垂到底；
         * - 叶是细长披针形，沿枝左右互生、斜向下垂（约 30°~55°），
         *   **叶尖永远朝下**，这是"柳"的识别特征；
         * - 明暗（R 通道）给得高：柳叶薄且透光，逆光时接近半透明的
         *   黄绿色，图集先把亮度给足，着色器的 cel 分档才不会压掉。
         */
        const nTwigs = 3 + (variant % 2);
        for (let tw = 0; tw < nTwigs; tw++) {
          const sx =
            cx + (tw - (nTwigs - 1) / 2) * ATLAS_CELL * 0.24 + (rng() - 0.5) * ATLAS_CELL * 0.04;
          const topY = oy + ATLAS_CELL * (0.05 + rng() * 0.08);
          const len = ATLAS_CELL * (0.80 + rng() * 0.12);
          const bend = (rng() - 0.5) * 0.2;

          /// 柳条中心线：轻微 S 弯，越往下摆幅越大
          const at = (t: number): [number, number] => [
            sx + Math.sin(t * 2.4 + bend * 7) * ATLAS_CELL * 0.055 * t,
            topY + len * t,
          ];

          /// 主条：一根细线，用圆形笔刷逐点描
          for (let s = 0; s <= 26; s++) {
            const [px, py] = at(s / 26);
            fillEllipse(px, py, 1.15, 1.15, 0, 58);
          }

          const nLeaves = 16 + Math.floor(rng() * 6);
          for (let li = 0; li < nLeaves; li++) {
            const t = 0.04 + (li / nLeaves) * 0.94;
            const [px, py] = at(t);
            const side = li % 2 === 0 ? 1 : -1;

            /// 叶片方向：以"向下"为基准，左右各斜 30°~55°
            const ang = Math.PI / 2 + side * (0.55 + rng() * 0.42);
            const lLen = ATLAS_CELL * (0.085 + rng() * 0.035) * (1.02 - t * 0.25);
            const lWid = 4.2 + rng() * 1.8;
            const lum = Math.round(185 + (1 - t) * 45 + (rng() - 0.5) * 22);

            fillEllipse(
              px + Math.cos(ang) * lLen * 0.5,
              py + Math.sin(ang) * lLen * 0.5 + lLen * 0.3,
              lLen * 0.5, lWid,
              ang, Math.max(130, Math.min(255, lum)),
            );
          }
        }
      } else if (kind === 'ivy') {
        /**
         * 爬山虎（地锦）：三~五裂的掌状叶 + 一段细茎。
         *
         * 与另外三种叶的根本区别是**裂片**：真实地锦叶是
         * "一个顶裂 + 两个侧裂"的三出形（嫩叶五裂），边缘还有
         * 粗锯齿。这里用三枚椭圆叶裂叠出轮廓（顶裂竖直、侧裂 ±52°），
         * 再用一次小椭圆收出叶基的凹缺 —— 三枚椭圆就够，
         * 因为爬山虎在画面上是"墙上一片手掌形的斑点"，
         * 锯齿在 3m 外不足一像素。
         *
         * 明暗（R 通道）给得比树冠高：叶片贴在墙上、几乎同向受光，
         * 亮暗差主要来自叶面本身的蜡质反光，不是树冠那种体积遮蔽。
         */
        const lobes = variant % 2 === 0 ? 3 : 5;
        const leafR = ATLAS_CELL * (0.30 + rng() * 0.05);
        const tilt = (rng() - 0.5) * 0.5;

        /// 细茎：从叶基向下伸出一截（贴墙生长的藤蔓感）
        strokeLine(
          cx, cy + leafR * 0.55,
          cx + Math.sin(tilt) * leafR * 0.9, cy + leafR * 1.35,
          1.6, 70,
        );

        const lobe = (ang: number, rMul: number, wMul: number, lum: number) => {
          const a = ang + tilt;
          const dx = Math.cos(a - Math.PI / 2);
          const dy = Math.sin(a - Math.PI / 2);
          fillEllipse(
            cx + dx * leafR * 0.42 * rMul,
            cy + dy * leafR * 0.42 * rMul,
            leafR * 0.62 * rMul, leafR * 0.30 * wMul,
            a - Math.PI / 2, lum,
          );
        };
        /// 顶裂（竖直向上，最大）
        lobe(0, 1.0, 1.0, 205);
        /// 两个侧裂
        lobe(-52 * Math.PI / 180, 0.86, 0.9, 185);
        lobe(52 * Math.PI / 180, 0.86, 0.9, 185);
        /// 五裂嫩叶：再加两枚小侧裂
        if (lobes === 5) {
          lobe(-88 * Math.PI / 180, 0.6, 0.7, 170);
          lobe(88 * Math.PI / 180, 0.6, 0.7, 170);
        }
        /// 叶基：一小块把三枚裂片缝起来（否则裂片之间是断开的）
        fillEllipse(cx, cy + leafR * 0.30, leafR * 0.30, leafR * 0.22, tilt, 165);
      } else {
        /**
         * 阔叶：几条主枝 + 挂在枝两侧的椭圆叶片。
         *
         * 参考项目的 `nLeaves = 16 + (variant%3)*2`、叶长 34~62px、
         * 叶宽 = 叶长 * 0.42~0.58（细长叶，不是圆叶）。
         * 这几个比例是"看起来像北方阔叶（桦/杨）而不是热带植物"的关键。
         */
        const nTwigs = 5 + (variant % 2);
        for (let tw = 0; tw < nTwigs; tw++) {
          const ang = (tw / nTwigs) * Math.PI * 2 + (rng() - 0.5) * 0.45 + variant * 0.5;
          const len = ATLAS_CELL * (0.28 + rng() * 0.14);
          const ex = cx + Math.cos(ang) * len;
          const ey = cy + Math.sin(ang) * len;

          // 木质细枝（比松树粗一点、更深）
          strokeLine(cx, cy, ex, ey, 2.8, 48);

          const nLeaves = 11 + (variant % 3) * 2;
          for (let li = 0; li < nLeaves; li++) {
            const t = 0.14 + (li / nLeaves) * 0.86;
            const px = cx + Math.cos(ang) * len * t;
            const py = cy + Math.sin(ang) * len * t;

            // 叶片挂在枝的两侧，离枝越远越小
            const side = li % 2 === 0 ? 1 : -1;
            const off = ATLAS_CELL * (0.035 + rng() * 0.055) * (1.1 - t * 0.35);
            const lx = px - Math.sin(ang) * off * side;
            const ly = py + Math.cos(ang) * off * side;

            const lLen = ATLAS_CELL * (0.055 + rng() * 0.038) * (1.05 - t * 0.25);
            const lWid = lLen * (0.42 + rng() * 0.16);
            // 叶朝向：大致沿枝方向，加随机扰动
            const leafAng = ang + side * (0.5 + rng() * 0.6) + (rng() - 0.5) * 0.5;

            // 明暗：外缘更亮（受光），内部更暗（自遮挡）
            const distNorm = t;
            const lum = Math.round(120 + distNorm * 110 + (rng() - 0.5) * 35);
            fillEllipse(lx, ly, lLen, lWid, leafAng, Math.max(85, Math.min(255, lum)));
          }
        }
      }
    }
  }

  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.needsUpdate = true;
  /**
   * 叶图集不能开 mipmap。
   *
   * 原因：alpha 掩码用的是 G 通道，而 mipmap 会把"有叶/无叶"平均成
   * 半透明灰 —— 远处叶片会变成糊成一团的灰点（参考项目也踩过）。
   * 我们的做法是 LinearFilter + 距离淡出，靠 LOD 而不是 mipmap 解决。
   */
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace; // 数据纹理，不是颜色
  return tex;
}

// ============================================================
// 几何体构建
// ============================================================

/** 累积型几何缓冲（最后一次性转 BufferGeometry）。 */
interface GeoBuf {
  pos: number[];
  nrm: number[];
  uv: number[];
  col: number[];
  idx: number[];
}

const newBuf = (): GeoBuf => ({ pos: [], nrm: [], uv: [], col: [], idx: [] });

/**
 * 锥形管道（树干/树枝）。
 *
 * 移植参考项目 `makeCurvedTube` 的核心：
 * 1. Catmull-Rom 样条插值控制点 → 平滑曲线
 * 2. **Parallel Transport** 传递横截面法线，而不是每点重算
 *    —— 后者会在曲线拐弯处让截面"翻转"，管子上出现扭曲的棱
 * 3. 根部 flare：t<0.18 时半径放大，树根看起来是扎进土里的
 *
 * @param pts   控制点 [x,y,z]，至少 2 个
 * @param r0    底半径
 * @param r1    顶半径
 * @param segs  横截面边数（6~8 够用，树干不用很圆）
 * @param bark  树皮颜色（线性空间）
 */
function makeCurvedTube(
  pts: Array<[number, number, number]>,
  r0: number,
  r1: number,
  segs: number,
  bark: [number, number, number],
): GeoBuf {
  const buf = newBuf();
  const nPts = pts.length;

  /** Catmull-Rom 求值（nPts=2 退化为线性，3 用二次贝塞尔） */
  const evalSpline = (t: number): [number, number, number] => {
    if (nPts === 2) {
      return [
        pts[0][0] + (pts[1][0] - pts[0][0]) * t,
        pts[0][1] + (pts[1][1] - pts[0][1]) * t,
        pts[0][2] + (pts[1][2] - pts[0][2]) * t,
      ];
    }
    const segF = t * (nPts - 1);
    const i0 = Math.min(nPts - 2, Math.floor(segF));
    const lt = segF - i0;
    const p0 = pts[Math.max(0, i0 - 1)];
    const p1 = pts[i0];
    const p2 = pts[Math.min(nPts - 1, i0 + 1)];
    const p3 = pts[Math.min(nPts - 1, i0 + 2)];
    const t2 = lt * lt, t3 = t2 * lt;
    const cr = (a: number, b: number, c: number, d: number) =>
      0.5 * (2 * b + (-a + c) * lt + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    return [
      cr(p0[0], p1[0], p2[0], p3[0]),
      cr(p0[1], p1[1], p2[1], p3[1]),
      cr(p0[2], p1[2], p2[2], p3[2]),
    ];
  };

  const steps = Math.max(6, (nPts - 1) * 5);
  const centers: Array<[number, number, number]> = [];
  for (let k = 0; k <= steps; k++) centers.push(evalSpline(k / steps));

  let prevN: [number, number, number] | null = null;

  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const c = centers[k];
    const cPrev = centers[Math.max(0, k - 1)];
    const cNext = centers[Math.min(steps, k + 1)];

    // 切线
    let tx = cNext[0] - cPrev[0], ty = cNext[1] - cPrev[1], tz = cNext[2] - cPrev[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;

    /**
     * Parallel transport：把上一圈的法线投影到当前截面上。
     *
     * 直接叉乘一个固定参考轴会在切线平行于该轴时退化（法线变零向量），
     * 而每帧重算又会让截面沿曲线扭转。投影上一个是唯一稳的做法。
     */
    let nx: number, ny: number, nz: number;
    if (!prevN) {
      const rx = Math.abs(ty) > 0.92 ? 1 : 0;
      const ry = Math.abs(ty) > 0.92 ? 0 : 1;
      nx = ty * 0 - tz * ry;
      ny = tz * rx - tx * 0;
      nz = tx * ry - ty * rx;
    } else {
      const dot = prevN[0] * tx + prevN[1] * ty + prevN[2] * tz;
      nx = prevN[0] - tx * dot;
      ny = prevN[1] - ty * dot;
      nz = prevN[2] - tz * dot;
    }
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    prevN = [nx, ny, nz];

    // 副法线
    const bx = ty * nz - tz * ny;
    const by = tz * nx - tx * nz;
    const bz = tx * ny - ty * nx;

    // 根部外扩
    const flare = t < 0.18 ? 1 + (0.18 - t) * 1.9 : 1;
    const r = (r0 + (r1 - r0) * t) * flare;

    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const dx = nx * ca + bx * sa;
      const dy = ny * ca + by * sa;
      const dz = nz * ca + bz * sa;
      buf.pos.push(c[0] + dx * r, c[1] + dy * r, c[2] + dz * r);
      buf.nrm.push(dx, dy, dz);
      buf.uv.push(i / segs, t * 3.5);
      buf.col.push(bark[0], bark[1], bark[2]);
    }
  }

  const stride = segs + 1;
  for (let k = 0; k < steps; k++) {
    for (let i = 0; i < segs; i++) {
      const a = k * stride + i, b = a + stride;
      buf.idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  return buf;
}

/**
 * 堆叠一棵树的所有树干/树枝几何。
 *
 * 每个树变体只建一次，之后由 InstancedMesh 复用 ——
 * 所以这里可以不计成本地堆细节（反正只跑一次）。
 */
function mergeTrees(parts: GeoBuf[]): GeoBuf {
  const out = newBuf();
  for (const p of parts) {
    const base = out.pos.length / 3;
    out.pos.push(...p.pos);
    out.nrm.push(...p.nrm);
    out.uv.push(...p.uv);
    out.col.push(...p.col);
    for (const i of p.idx) out.idx.push(i + base);
  }
  return out;
}

function toGeometry(buf: GeoBuf): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(buf.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(buf.col, 3));
  g.setIndex(buf.idx);
  g.computeBoundingSphere();
  return g;
}

/** 树冠 card 面片缓冲。 */
interface CardBuf {
  /** 每顶点：卡的锚点世界位置 */
  pos: number[];
  /** 每顶点：朝外的球面法线（用于受光） */
  nrm: number[];
  /** 每顶点：图集 UV */
  uv: number[];
  /** 每顶点：卡内偏移 (x, y) + 内部 AO (z) */
  off: number[];
  idx: number[];
}

const newCardBuf = (): CardBuf => ({ pos: [], nrm: [], uv: [], off: [], idx: [] });

const GOLDEN_ANGLE = 2.399963229728653;
const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * 往缓冲里推一张 card（4 顶点 2 三角形）。
 *
 * 顶点布局（参考项目一致）：
 * - position  = 卡中心（所有 4 顶点相同）→ 顶点着色器里再按 off 展开
 * - normal    = 朝外的球面方向（决定受光与背光）
 * - uv        = 图集 2×2 的某一格（quadId 决定，让同一棵树上有 4 种叶形）
 * - off.xy    = 卡内的 2D 偏移（已含随机旋转）
 * - off.z     = 内部 AO（0 = 树冠深处，1 = 外围受光）
 *
 * 为什么把展开放到着色器：这样一棵树的所有 card 可以共用
 * 一个极小的几何（每卡 4 顶点、位置全相同），顶点数省一个数量级。
 * 而且卡可以做成 billboard，永远朝向相机 —— 树叶就不需要真正的体积。
 */
function pushCard(
  buf: CardBuf,
  cx: number, cy: number, cz: number,
  nx: number, ny: number, nz: number,
  size: number, rot: number, quadId: number, innerAO: number,
): void {
  const base = buf.pos.length / 3;
  const cr = Math.cos(rot), sr = Math.sin(rot);
  const u0 = (quadId % 2) * 0.5;
  const v0 = Math.floor(quadId / 2) * 0.5;
  // 卡的四边形角点（略扁：树叶团簇不是正方形）
  const corners: Array<[number, number]> = [
    [-0.5, -0.42], [0.5, -0.42], [0.5, 0.42], [-0.5, 0.42],
  ];
  const uvs: Array<[number, number]> = [
    [u0, v0 + 0.5], [u0 + 0.5, v0 + 0.5], [u0 + 0.5, v0], [u0, v0],
  ];
  for (let k = 0; k < 4; k++) {
    buf.pos.push(cx, cy, cz);
    buf.nrm.push(nx, ny, nz);
    buf.uv.push(uvs[k][0], uvs[k][1]);
    // 旋转后的 2D 偏移
    buf.off.push(
      (corners[k][0] * cr - corners[k][1] * sr) * size,
      (corners[k][0] * sr + corners[k][1] * cr) * size,
      innerAO,
    );
  }
  buf.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/**
 * 构建一个松树变体。
 *
 * 结构与参考项目一致：11 层"轮状枝"（whorl）从下裙摆到尖塔顶。
 * 层数不能少：松树的识别特征就是"一层层的横枝"，
 * 只给 4~5 层会变成圣诞树糖锥。
 */
export function buildPine(variant: 0 | 1 | 2): { trunk: THREE.BufferGeometry; cards: THREE.BufferGeometry } {
  const hScale = variant === 0 ? 1.28 : variant === 1 ? 1.08 : 0.94;
  const wScale = variant === 0 ? 0.88 : variant === 1 ? 1.06 : 1.24;
  const leanX = variant === 0 ? 0.12 : variant === 1 ? -0.16 : 0.18;
  const leanZ = variant === 0 ? 0.08 : variant === 1 ? -0.1 : 0.06;
  const seedBase = variant * 29.7 + 3.1;

  /**
   * 树皮颜色（线性空间）。
   *
   * 参考项目给 [0.24, 0.18, 0.14] 是"深棕"。但本项目的光照更暖，
   * 直接照搬会偏红。压一点红、提一点绿，得到"灰褐"的针叶树皮，
   * 与冷青绿的草地更协调。
   */
  const bark: [number, number, number] = [0.115, 0.098, 0.082];

  const trunkParts: GeoBuf[] = [
    makeCurvedTube(
      [[0, -1.2, 0], [leanX * 0.6, 7.2 * hScale, leanZ * 0.5], [leanX * 0.25, 15.6 * hScale, -leanZ * 0.2]],
      0.36 * wScale, 0.035, 7, bark,
    ),
  ];

  const cards = newCardBuf();
  const tiers = 11;

  for (let t = 0; t < tiers; t++) {
    const u = t / (tiers - 1);
    /**
     * 轮枝起始高度 2.3m → 4.6m（用户："在树林里面走，明显感觉挡住视野了"）。
     *
     * 2.3m 意味着最低一层针叶就挂在人头上方 —— 走进松林两步，
     * 屏幕两侧全是枝叶。抬到 4.6m 后，人眼（1.7m）上方有一圈
     * 干净的"柱廊"空间，视线能穿过树干之间看到二三十米。
     * 顶部仍收在 ~16.2m，林冠天际线不变。
     */
    const ty = (4.6 + u * 11.6) * hScale;
    const tierJitter = 0.82 + hash(seedBase + t * 17.3) * 0.36;
    /// 冠幅同步收窄一点（3.45→3.05）：高而窄的塔形更透
    const tierRad = (Math.pow(1.0 - u, 1.08) * 3.05 + 0.24) * wScale * tierJitter;
    const nBoughs = Math.max(4, Math.round(9 - u * 5));
    const tx = leanX * (0.6 * (1 - Math.abs(u - 0.5) * 1.4));
    const tz = leanZ * (0.5 * (1 - u));

    for (let b = 0; b < nBoughs; b++) {
      const ang = (b / nBoughs) * Math.PI * 2 + t * GOLDEN_ANGLE + (hash(seedBase + t * 41 + b * 7) - 0.5) * 0.42;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const bLen = tierRad * (0.78 + hash(seedBase + t * 53 + b * 11) * 0.42);
      /**
       * 侧枝改为**向上斜伸**（用户："侧枝倾斜角度大一点"）。
       *
       * 原来是正 droop（下垂 0.55~0.93），下层的横枝像伞骨一样
       * 平伸甚至下探，人的视线高度正好被横枝挡住。现在取负值：
       * 枝尖比着生点高 0.5~0.9m（约 15°~25° 上扬），越往树顶
       * 上扬越少（0.2~0.4m）—— 这是冷杉/云杉的真实枝相，
       * 同时把 1.7m 眼高处的横向遮挡让了出来。
       */
      const droop = -(0.55 + hash(seedBase + t * 19 + b * 5) * 0.45) * (0.95 - u * 0.55);

      // 下部层给真实树枝几何（远处看不清就不给了，省三角形）
      if (t < 5 && b % 3 === 0) {
        trunkParts.push(
          makeCurvedTube(
            [
              [tx, ty, tz],
              [tx + ca * bLen * 0.52, ty - droop * 0.42, tz + sa * bLen * 0.52],
              [tx + ca * bLen * 0.92, ty - droop * 0.88, tz + sa * bLen * 0.92],
            ],
            0.095 * (1 - u * 0.6), 0.025, 4, bark,
          ),
        );
      }

      // 沿枝摆 1~3 张卡
      const steps = u > 0.75 ? 1 : u > 0.45 ? 2 : 3;
      for (let st = 0; st < steps; st++) {
        const sf = steps === 1 ? 0.65 : 0.36 + (st / (steps - 1)) * 0.66;
        const px = tx + ca * bLen * sf;
        const py = ty - droop * sf * sf + (hash(seedBase + t * 71 + b * 13 + st) - 0.45) * 0.28;
        const pz = tz + sa * bLen * sf;
        const cs = (1.38 + (1.0 - u) * 1.08) * (0.82 + hash(seedBase + t * 31 + b * 17 + st) * 0.38) * (st === steps - 1 ? 0.92 : 1.06);
        const rot = (hash(seedBase + t * 89 + b * 23 + st) - 0.5) * 1.15;
        const quadId = Math.floor(hash(seedBase + t * 61 + b * 29 + st * 5) * 4);
        // 法线朝外 + 向上，让针叶尖端受光、底部压暗
        const nnx = ca * 0.72, nny = 0.42 + u * 0.38 - (1 - sf) * 0.25, nnz = sa * 0.72;
        const nl = Math.hypot(nnx, nny, nnz) || 1;
        const innerAO = Math.max(0.28, Math.min(1.0, 0.34 + sf * 0.48 + u * 0.28));
        pushCard(cards, px, py, pz, nnx / nl, nny / nl, nnz / nl, cs, rot, quadId, innerAO);
      }
    }
  }

  // 树尖
  const tipY = 15.6 * hScale;
  pushCard(cards, leanX * 0.25, tipY, -leanZ * 0.2, 0, 1, 0, 1.15, 0, 0, 1.0);

  return {
    trunk: toGeometry(mergeTrees(trunkParts)),
    cards: cardsToGeometry(cards),
  };
}

/** 阔叶树：横向撑开的合轴分枝 + 6 团椭球冠。 */
export function buildBroadleaf(variant: 0 | 1 | 2): { trunk: THREE.BufferGeometry; cards: THREE.BufferGeometry } {
  const hM = variant === 0 ? 1.05 : variant === 1 ? 1.2 : 0.94;
  const spread = variant === 0 ? 1.04 : variant === 1 ? 0.9 : 1.22;
  const lean = (variant - 1) * 0.26;
  const seedBase = 10.0 + variant * 17.3;

  const bark: [number, number, number] = [0.098, 0.082, 0.070];

  /**
   * 五根主枝从树干分叉出去。
   *
   * 这个"主干 + 4~5 根斜生主枝"的形状是阔叶树的关键 ——
   * 松树是单轴直立（一轮轮横枝），阔叶是合轴分叉（几根主枝各撑一簇叶）。
   * 两者混用会让整片林子失去物种差异。
   */
  /**
   * 主干与五根主枝整体抬高、收陡（用户："侧枝倾斜角度大一点，高一点"）。
   *
   * 旧数据：分枝从 2.8~4.1m 起、横向伸到 1.5~1.85m、枝尖只抬到 5.8~6.8m
   * —— 平均枝角约 40°，而且**第一根分枝就在人头上方**，
   * 走进阔叶林等于走进一堵齐胸的叶墙。
   * 现在分枝从 4.4~5.7m 起、横向收到 1.18~1.42m、枝尖抬到 8.0~8.9m，
   * 枝角约 55°~60°：下部让出一条 4m 高的通透带，视线能穿过林下，
   * 树冠仍然撑得开（冠幅只收了 15%）。
   */
  const trunkParts: GeoBuf[] = [
    makeCurvedTube(
      [[0, -1.0, 0], [lean * 0.7, 3.6 * hM, 0.12], [lean * 0.4, 7.6 * hM, 0.05]],
      0.34, 0.13, 7, bark,
    ),
    makeCurvedTube([[lean * 0.5, 4.4 * hM, 0.08], [0.80 * spread, 6.0 * hM, 0.42], [1.42 * spread, 8.0 * hM, 0.74]], 0.12, 0.04, 5, bark),
    makeCurvedTube([[lean * 0.5, 4.8 * hM, 0.04], [-0.74 * spread, 6.4 * hM, -0.36], [-1.36 * spread, 8.3 * hM, -0.70]], 0.11, 0.04, 5, bark),
    makeCurvedTube([[lean * 0.4, 5.3 * hM, 0.06], [0.22, 6.9 * hM, -0.70 * spread], [0.42, 8.6 * hM, -1.24 * spread]], 0.1, 0.035, 5, bark),
    makeCurvedTube([[lean * 0.4, 5.7 * hM, 0.04], [-0.28, 7.2 * hM, 0.72 * spread], [-0.52, 8.9 * hM, 1.18 * spread]], 0.09, 0.035, 5, bark),
  ];

  /**
   * 6 团树冠（参考项目的 6-lobe 布局，本轮整体抬高 1.4m、横向往内收）。
   *
   * 每项：[中心 x, y, z, 半径 rx, ry, rz, card 数]。
   * card 数按团的大小分配（大团 40 张、小团 22 张），
   * 总数约 174 张/棵 —— 这是"看起来密实但不糊"的下限。
   *
   * y 与上面主枝的枝尖对齐（枝撑冠，冠不能浮在枝外）；
   * x/z 收窄到 1.5/1.42 以内，配合抬高的冠基，
   * 1.7m 眼高处只剩树干，不再有叶墙。
   */
  const clusters: Array<[number, number, number, number, number, number, number]> = [
    [lean * 0.3, 8.2 * hM, 0.0, 2.15 * spread, 1.58, 2.05 * spread, 40],
    [1.50 * spread, 7.2 * hM, 0.76, 1.70 * spread, 1.28, 1.66 * spread, 30],
    [-1.42 * spread, 7.4 * hM, -0.72, 1.72 * spread, 1.3, 1.66 * spread, 30],
    [0.38, 7.9 * hM, -1.24 * spread, 1.58 * spread, 1.2, 1.54 * spread, 26],
    [-0.48, 8.1 * hM, 1.18 * spread, 1.56 * spread, 1.18, 1.52 * spread, 26],
    [0.16 * (variant - 1), 9.5 * hM, -0.25, 1.46 * spread, 1.12, 1.42 * spread, 22],
  ];

  const cards = newCardBuf();
  const cardSizeBase = 1.58;

  clusters.forEach((cl, ci) => {
    const [cx, cy, cz, rx, ry, rz, nCards] = cl;
    for (let i = 0; i < nCards; i++) {
      /**
       * 用**黄金角螺旋**在椭球面上撒点（而不是随机）。
       *
       * 随机撒会有聚簇与空洞；黄金角（2.399963）能让点在球面上
       * 近似均匀，且不需要排序。参考项目也是这个做法。
       */
      const f = (i + 0.5) / nCards;
      const y = 1 - 2 * f;
      const rad = Math.sqrt(Math.max(0, 1 - y * y));
      const th = i * GOLDEN_ANGLE + ci * 1.3 + seedBase;
      const bx = Math.cos(th) * rad;
      const by = y;
      const bz = Math.sin(th) * rad;

      // 卡放在椭球壳上（0.72~1.06 倍半径），不全在最外表面
      const shellDist = 0.72 + hash(ci * 37 + i + seedBase) * 0.34;
      const px = cx + bx * rx * shellDist;
      const py = cy + by * ry * shellDist;
      const pz = cz + bz * rz * shellDist;

      const cs = (cardSizeBase + hash(ci * 13 + i + seedBase) * 0.48) * (0.74 + (1 - ci * 0.08) * 0.36);
      const rot = hash(ci * 53 + i + seedBase) * Math.PI * 2;
      const quadId = Math.floor(hash(ci * 71 + i * 11 + seedBase) * 4);

      // 法线：向外，y 分量压扁一点（树冠是"伞形"不是"球形"）
      const nnx = bx, nny = by * 0.85 + 0.15, nnz = bz;
      const nl = Math.hypot(nnx, nny, nnz) || 1;

      /**
       * 内部 AO：越靠外壳、越靠上越亮。
       *
       * 这个值直接决定树冠有没有体积感 ——
       * 全部给 1.0 会变成一团均匀的绿色平面饼。
       * 参考项目给 `max(0.25, (shellDist-0.52)*1.45 + (by*0.5+0.5)*0.35)`。
       */
      const innerAO = Math.max(0.25, Math.min(1.0, (shellDist - 0.52) * 1.45 + (by * 0.5 + 0.5) * 0.35));

      pushCard(cards, px, py, pz, nnx / nl, nny / nl, nnz / nl, cs, rot, quadId, innerAO);
    }
  });

  return {
    trunk: toGeometry(mergeTrees(trunkParts)),
    cards: cardsToGeometry(cards),
  };
}

/**
 * 构建一个白桦变体（第三树种，用户："植被的种类多一点"）。
 *
 * 形体三件事与阔叶拉开距离：
 * 1. **银白细干**：根径只有阔叶的 ~7 成，身高多 35% —— 白桦是
 *    "站在林子里的一根银线"，这个比例是它远景辨识度的来源；
 * 2. **上扬细枝**：阔叶是横向撑开的合轴分枝，白桦枝条斜向上，
 *    冠形更收拢；
 * 3. **窄而高的纺锤冠**：5 团小冠从 6m 拉到 11m，冠幅 ~1.8m，
 *    高度方向的信息量远大于横向。
 *
 * 冠幅故意压在 1.9 以内：treeBlocked 与探针都按"树冠半径 ≤
 * 1.9×scale"做净空判定，白桦比这个上限窄 ⇒ 替换阔叶之后
 * 所有净空结论原样成立。
 */
export function buildBirch(variant: 0 | 1 | 2): { trunk: THREE.BufferGeometry; cards: THREE.BufferGeometry } {
  const hM = variant === 0 ? 1.06 : variant === 1 ? 1.2 : 0.94;
  const spread = variant === 0 ? 0.96 : variant === 1 ? 0.84 : 1.08;
  const lean = (variant - 1) * 0.3;
  const seedBase = 40.0 + variant * 23.7;

  /**
   * 树皮（线性空间）：银白偏暖。
   *
   * 真实白桦是"灰白底 + 黑色横纹"。这里只给底色 —— FPS 距离下
   * 树皮上的横纹不足一像素，观感靠"银白 + 细"传达。
   * 0.46 线性 ≈ sRGB 0.71：正午不刺眼、阴天依然明显发白。
   */
  const bark: [number, number, number] = [0.46, 0.45, 0.41];

  const trunkParts: GeoBuf[] = [
    // 主干：直立、细长（白桦的主干几乎没有粗枝，这是它的标志）
    makeCurvedTube(
      [[0, -0.9, 0], [lean * 0.5, 4.8 * hM, 0.14], [lean * 0.2, 9.4 * hM, -0.05]],
      0.26, 0.03, 6, bark,
    ),
    // 四根斜上细枝（上扬角度明显，不横向铺开）
    makeCurvedTube([[lean * 0.4, 4.4 * hM, 0.1], [0.62 * spread, 6.2 * hM, 0.4], [1.15 * spread, 7.9 * hM, 0.62]], 0.075, 0.022, 4, bark),
    makeCurvedTube([[lean * 0.4, 5.0 * hM, 0.06], [-0.58 * spread, 6.8 * hM, -0.34], [-1.05 * spread, 8.4 * hM, -0.6]], 0.07, 0.022, 4, bark),
    makeCurvedTube([[lean * 0.3, 5.6 * hM, 0.05], [0.18, 7.2 * hM, -0.66 * spread], [0.38, 8.8 * hM, -1.1 * spread]], 0.065, 0.02, 4, bark),
    makeCurvedTube([[lean * 0.3, 6.1 * hM, 0.04], [-0.24, 7.6 * hM, 0.6 * spread], [-0.44, 9.1 * hM, 1.0 * spread]], 0.06, 0.02, 4, bark),
  ];

  /**
   * 冠层：5 团竖向拉长的小冠。
   *
   * 中心 + 半径 × 壳偏移上限（1.06）≈ 1.85（spread 最大时）
   * —— 卡着 1.9 的净空约定，不再往外铺。
   * card 数 ~88（阔叶 174 的一半）：网眼更大、透光更多，
   * 正是白桦"透亮"的观感来源。
   */
  const clusters: Array<[number, number, number, number, number, number, number]> = [
    [lean * 0.25, 8.6 * hM, 0.0, 1.38 * spread, 1.62, 1.34 * spread, 26],
    [0.88 * spread, 7.6 * hM, 0.5, 0.78 * spread, 1.3, 0.74 * spread, 18],
    [-0.82 * spread, 7.9 * hM, -0.44, 0.8 * spread, 1.34, 0.75 * spread, 18],
    [0.3, 7.6 * hM, -0.85 * spread, 0.8 * spread, 1.15, 0.76 * spread, 14],
    [-0.34, 9.9 * hM, 0.3, 0.92, 1.1, 0.88, 12],
  ];

  const cards = newCardBuf();
  const cardSizeBase = 1.32;

  clusters.forEach((cl, ci) => {
    const [cx, cy, cz, rx, ry, rz, nCards] = cl;
    for (let i = 0; i < nCards; i++) {
      const f = (i + 0.5) / nCards;
      const y = 1 - 2 * f;
      const rad = Math.sqrt(Math.max(0, 1 - y * y));
      const th = i * GOLDEN_ANGLE + ci * 1.3 + seedBase;
      const bx = Math.cos(th) * rad;
      const by = y;
      const bz = Math.sin(th) * rad;

      const shellDist = 0.72 + hash(ci * 37 + i + seedBase) * 0.34;
      const px = cx + bx * rx * shellDist;
      const py = cy + by * ry * shellDist;
      const pz = cz + bz * rz * shellDist;

      const cs = (cardSizeBase + hash(ci * 13 + i + seedBase) * 0.42) * (0.76 + (1 - ci * 0.08) * 0.34);
      const rot = hash(ci * 53 + i + seedBase) * Math.PI * 2;
      const quadId = Math.floor(hash(ci * 71 + i * 11 + seedBase) * 4);

      const nnx = bx, nny = by * 0.85 + 0.15, nnz = bz;
      const nl = Math.hypot(nnx, nny, nnz) || 1;

      const innerAO = Math.max(0.25, Math.min(1.0, (shellDist - 0.52) * 1.45 + (by * 0.5 + 0.5) * 0.35));

      pushCard(cards, px, py, pz, nnx / nl, nny / nl, nnz / nl, cs, rot, quadId, innerAO);
    }
  });

  return {
    trunk: toGeometry(mergeTrees(trunkParts)),
    cards: cardsToGeometry(cards),
  };
}

/**
 * 构建一丛竹子（竹林的最小布局单元，用户："你要加竹林"）。
 *
 * ## 为什么"一丛"是实例单元，而不是"一根竹竿"
 *
 * 竹子从来不成排单生 —— 它是**丛生**的：一个基点上 8~13 根竹竿
 * 挤在一起、各自微微外倾，上部的叶冠互相交叠成一蓬。
 * 若按单竿实例化，40 丛竹林要上千个实例、且每根竿的孤立外形
 * 一眼假；按"丛"建几何后，实例数 = 丛数（几十），
 * draw call 不变，形态天然正确。
 *
 * ## 形体的三个识别特征（与三种树拉开距离）
 *
 * 1. **无树干、无分叉**：所有竹竿从地面直出、近似平行（微倾），
 *    没有合轴分枝也没有轮状横枝 —— 竹的"直立中空"感全靠这个；
 * 2. **节环**：每 0.4~0.6m 一道半径凸起 ×1.34 的深色环。
 *    这是竹子最标志性的近景细节，成本极低（环多放一圈顶点）；
 * 3. **叶在竿的上半**：下半竿光杆、上半竿挂细长叶卡的"蓬"，
 *    正是参考图里竹林"下部通透、上部合拢成拱"的结构。
 *
 * 竹竿高度 6~9m（×实例 scale 后 7~11m）：比白桦略矮、比松低一档，
 * 站在丛里正好形成"竿墙"而不压迫。顶点色做下深上浅的
 * 竹青渐变（竹竿下半老绿、梢部黄绿）。
 */
export function buildBamboo(variant: 0 | 1 | 2): { trunk: THREE.BufferGeometry; cards: THREE.BufferGeometry } {
  const hM = variant === 0 ? 1.0 : variant === 1 ? 1.14 : 0.9;
  const rng = mulberry32(0xb00 + variant * 37);

  const culmParts: GeoBuf[] = [];
  const cards = newCardBuf();
  const nCulms = 9 + variant * 2;

  /** ===== 竹竿：环堆叠 =====
   *
   * 截面用固定的水平基（X/Z 轴），不做 parallel transport ——
   * 竹竿近似直立（全高倾斜 ≤ 13°），固定基不会出现扭棱，
   * 而省掉的样条求值让一次构建便宜一个数量级。
   */
  const segs = 5;
  for (let c = 0; c < nCulms; c++) {
    const ba = rng() * Math.PI * 2;
    const br = Math.sqrt(rng()) * 0.5;
    const bx = Math.cos(ba) * br;
    const bz = Math.sin(ba) * br;

    const height = (6.2 + rng() * 3.2) * hM;
    /// 外圈竿倾斜更大：丛心直立、丛缘外张，天然形成"丛"的轮廓
    const leanMag = (0.3 + (br / 0.5) * 1.1) * (0.5 + rng() * 0.8);
    const leanAng = ba + (rng() - 0.5) * 0.9;
    const leanX = Math.cos(leanAng) * leanMag;
    const leanZ = Math.sin(leanAng) * leanMag;
    const rBase = 0.042 + rng() * 0.02;
    const hueK = 0.82 + rng() * 0.32;

    const buf = newBuf();
    const nNodes = 13 + Math.floor(rng() * 4);
    const wigglePh = rng() * 6.28;

    const at = (t: number): [number, number, number] => [
      bx + leanX * Math.pow(t, 1.7) + Math.sin(t * 4.2 + wigglePh) * 0.05 * t,
      height * t,
      bz + leanZ * Math.pow(t, 1.7) + Math.cos(t * 3.6 + wigglePh) * 0.05 * t,
    ];
    const radiusAt = (t: number) => rBase * (1 - 0.7 * Math.pow(t, 0.9));

    /** 环规格表：[t, 半径倍率, 颜色]（节点处凸起 + 压暗） */
    const ringSpecs: Array<{ t: number; rk: number; col: [number, number, number] }> = [];
    const baseCol: [number, number, number] = [0.085 * hueK, 0.105 * hueK, 0.032 * hueK];
    const tipCol: [number, number, number] = [0.17 * hueK, 0.19 * hueK, 0.06 * hueK];
    const culmCol = (t: number): [number, number, number] => {
      const k = Math.min(1, Math.max(0, (t - 0.15) / 0.7));
      return [
        baseCol[0] + (tipCol[0] - baseCol[0]) * k,
        baseCol[1] + (tipCol[1] - baseCol[1]) * k,
        baseCol[2] + (tipCol[2] - baseCol[2]) * k,
      ];
    };
    const nodeCol = (t: number): [number, number, number] => {
      const cCol = culmCol(t);
      /// 节环压暗到 0.5 并偏一点土金 —— 真实竹节是枯黄的一圈
      return [cCol[0] * 0.5 + 0.012, cCol[1] * 0.5 + 0.010, cCol[2] * 0.5 + 0.004];
    };

    ringSpecs.push({ t: 0, rk: 1.14, col: culmCol(0) });
    for (let k = 1; k <= nNodes; k++) {
      const tk = k / (nNodes + 1);
      ringSpecs.push({ t: Math.max(0, tk - 0.011), rk: 1, col: culmCol(tk) });
      ringSpecs.push({ t: tk, rk: 1.34, col: nodeCol(tk) });
      ringSpecs.push({ t: Math.min(1, tk + 0.011), rk: 1, col: culmCol(tk) });
    }
    ringSpecs.push({ t: 1, rk: 0.92, col: culmCol(1) });

    for (const rs of ringSpecs) {
      const [cx, cy, cz] = at(rs.t);
      const r = Math.max(0.006, radiusAt(rs.t) * rs.rk);
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const sa = Math.sin(a), ca = Math.cos(a);
        buf.pos.push(cx + ca * r, cy, cz + sa * r);
        /// 法线略向上：竹竿圆柱面 + 微弱上倾，顶部受光更亮
        buf.nrm.push(ca, 0.1, sa);
        buf.uv.push(i / segs, rs.t * 4);
        buf.col.push(rs.col[0], rs.col[1], rs.col[2]);
      }
    }
    const stride = segs + 1;
    for (let k = 0; k < ringSpecs.length - 1; k++) {
      for (let i = 0; i < segs; i++) {
        const a = k * stride + i, b = a + stride;
        buf.idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    culmParts.push(buf);

    /** ===== 叶卡：只挂在上半竿 ===== */
    const nSprays = 7 + Math.floor(rng() * 3);
    for (let s = 0; s < nSprays; s++) {
      const t = 0.46 + (s / nSprays) * 0.5 + (rng() - 0.5) * 0.05;
      const [cx, cy, cz] = at(Math.min(1, t));
      const az = rng() * Math.PI * 2;
      const offR = 0.15 + rng() * 0.45;
      const px = cx + Math.cos(az) * offR;
      const py = cy + (rng() - 0.5) * 0.25;
      const pz = cz + Math.sin(az) * offR;

      const cs = (1.05 + rng() * 0.55) * (0.92 + hM * 0.12);
      const rot = rng() * Math.PI * 2;
      const quadId = Math.floor(rng() * 4);
      /// 法线朝外偏上（叶蓬的外缘受光），内圈压暗
      const nnx = Math.cos(az) * 0.55, nny = 0.62 + t * 0.25, nnz = Math.sin(az) * 0.55;
      const nl = Math.hypot(nnx, nny, nnz) || 1;
      const innerAO = Math.max(0.3, Math.min(1.0, 0.32 + t * 0.42 + offR * 0.5));
      pushCard(cards, px, py, pz, nnx / nl, nny / nl, nnz / nl, cs, rot, quadId, innerAO);
    }
    /// 竿梢的大蓬：竹梢顶着最密的一团叶
    const [tx, ty, tz] = at(1);
    pushCard(
      cards, tx, ty - 0.15, tz,
      0.35, 0.82, 0.35, 1.15 + rng() * 0.3, rng() * Math.PI * 2,
      Math.floor(rng() * 4), 1.0,
    );
  }

  return {
    trunk: toGeometry(mergeTrees(culmParts)),
    cards: cardsToGeometry(cards),
  };
}

/**
 * 构建一个垂柳变体（用户："树能做成柳树那种效果吗"）。
 *
 * 形体与其它乔木的区别全在**重力方向**：松是塔、阔叶是伞、白桦是纺锤，
 * 柳是"拱起来又垂下去"——
 * 1. **短粗主干**：4~4.6m 就分叉，树干常略向一侧倾（水边柳的姿态）；
 * 2. **弧形主枝**：6 根从干顶拱起，先上扬到 6~7m 再向外探；
 * 3. **柳帘**：沿冠缘垂下 20 条竖链，每条 3~5 张卡（约 2.5~4m 长）。
 *    卡是屏幕对齐的 billboard，链心在世界里竖直向下、卡内不旋转，
 *    于是图集里那根"竖着的柳条"在画面上始终是垂的 —— 这是柳帘
 *    能成立的关键，不需要为它专门写一套着色器。
 *
 * 叶色不属于这里：由实例的 foliageTint + willow 调色板决定，
 * 柳树取色阶偏黄绿的一段（见 levelLayout 的定植数据）。
 */
export function buildWillow(variant: 0 | 1 | 2): { trunk: THREE.BufferGeometry; cards: THREE.BufferGeometry } {
  const hM = variant === 0 ? 1.0 : variant === 1 ? 1.1 : 0.92;
  const spread = variant === 0 ? 1.0 : variant === 1 ? 1.14 : 0.9;
  const lean = (variant - 1) * 0.3;
  const seedBase = 50.0 + variant * 13.7;

  const bark: [number, number, number] = [0.10, 0.085, 0.072];

  /// 主干：粗短、略歪。分叉点低是柳的重要识别特征
  const trunkParts: GeoBuf[] = [
    makeCurvedTube(
      [[0, -1.0, 0], [lean * 0.5, 2.4 * hM, 0.06], [lean, 4.3 * hM, 0.02]],
      0.34, 0.17, 7, bark,
    ),
  ];

  /// 6 根弧形主枝：拱起后向外探，枝尖即柳帘的悬挂点
  const nLimbs = 6;
  for (let i = 0; i < nLimbs; i++) {
    const ang = (i / nLimbs) * Math.PI * 2 + variant * 0.5 + (hash(seedBase + i * 7.3) - 0.5) * 0.4;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const r = (2.0 + hash(seedBase + i * 3.1) * 0.8) * spread;
    const y0 = (3.9 + hash(seedBase + i * 5.7) * 0.8) * hM;
    const tipY = (6.0 + hash(seedBase + i * 9.9) * 0.9) * hM;
    trunkParts.push(
      makeCurvedTube(
        [
          [lean * 0.8, y0, 0.04],
          [ca * r * 0.5, y0 + (tipY - y0) * 0.95, sa * r * 0.5],
          [ca * r, tipY - 0.4, sa * r],
        ],
        0.105, 0.032, 5, bark,
      ),
    );
  }

  const cards = newCardBuf();

  /**
   * 顶部小冠：把拱起的枝顶铺满，别让柳帘看起来"挂在空气里"。
   * 体量刻意压小（半径 1.7m、18 张）—— 柳的识别轮廓是"小帽 + 大裙"，
   * 帽子给大了就变回一团阔叶球，柳帘反而被包在里面看不见。
   */
  const nTop = 18;
  for (let i = 0; i < nTop; i++) {
    const f = (i + 0.5) / nTop;
    const y = 1 - 2 * f;
    const rad = Math.sqrt(Math.max(0, 1 - y * y));
    const th = i * GOLDEN_ANGLE + seedBase;
    const px = Math.cos(th) * rad * 1.7 * spread + lean * 0.6;
    const py = 6.9 * hM + y * 0.62;
    const pz = Math.sin(th) * rad * 1.7 * spread;

    const cs = 1.3 + hash(seedBase + i * 11) * 0.3;
    const rot = hash(seedBase + i * 13) * Math.PI * 2;
    const quadId = Math.floor(hash(seedBase + i * 17) * 4);
    const nnx = Math.cos(th) * rad, nny = y * 0.5 + 0.72, nnz = Math.sin(th) * rad;
    const nl = Math.hypot(nnx, nny, nnz) || 1;
    pushCard(cards, px, py, pz, nnx / nl, nny / nl, nnz / nl, cs, rot, quadId, 0.85);
  }

  /**
   * 柳帘：24 条从冠缘垂下的竖链。
   *
   * 相邻卡在竖直方向交叠约一半（链步 ~0.72m、卡高 ~1.3m），
   * 叠出来的不是"一串圆片"而是一条连续的柳条 —— 图集里每格
   * 画的也是 3~4 根完整的竖柳条，叠两层后密度刚好。
   *
   * 帘尾压到 ~1.9m：柳条几乎垂到人的肩膀高度，这是"垂柳"最有
   * 辨识度的轮廓；靠近路边的一排因此会形成真正的"柳帘走廊"。
   *
   * innerAO 从帘顶 0.95 降到帘尾 0.45：树冠内部本该更暗，
   * 柳帘也是这样从上往下渐暗，末端才不会像一圈发光的黄边。
   */
  const nCurtains = 24;
  for (let i = 0; i < nCurtains; i++) {
    const ang = (i / nCurtains) * Math.PI * 2 + (hash(seedBase + i * 21.7) - 0.5) * 0.35;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const rr = (1.7 + hash(seedBase + i * 5.3) * 1.2) * spread;
    const topY = (7.1 + (hash(seedBase + i * 8.9) - 0.5) * 0.6) * hM;
    const botY = (1.9 + hash(seedBase + i * 4.1) * 0.8) * hM;
    const len = Math.max(2.0, topY - botY);
    const nSeg = Math.max(3, Math.round(len / 0.72));
    const sway = (hash(seedBase + i * 6.1) - 0.5) * 0.18;

    for (let k = 0; k < nSeg; k++) {
      const t = (k + 0.5) / nSeg;
      /// 柳条越往下越向外翻一点，并带一点横向摆动（不是一根垂直线）
      const out = rr * (1 + t * 0.12);
      const px = ca * out + Math.sin(ang * 3.1 + t * 2.0) * sway;
      const py = topY - len * t;
      const pz = sa * out + Math.cos(ang * 2.7 + t * 2.4) * sway;

      const cs = (1.55 + hash(seedBase + i * 31 + k * 7) * 0.35) * (0.92 + t * 0.12);
      /// 只给很小的屏幕旋转（±0.25 rad）：柳条本身必须是竖的
      const rot = (hash(seedBase + i * 37 + k * 11) - 0.5) * 0.5;
      const quadId = Math.floor(hash(seedBase + i * 41 + k * 13) * 4);

      /// 法线朝外偏上：帘子上部受光，下部进树冠阴影
      const nnx = ca * 0.8, nny = 0.34 - t * 0.26, nnz = sa * 0.8;
      const nl = Math.hypot(nnx, nny, nnz) || 1;
      const innerAO = Math.max(
        0.45,
        Math.min(1.0, 0.95 - t * 0.5 + hash(seedBase + i * 43 + k) * 0.08),
      );
      pushCard(cards, px, py, pz, nnx / nl, nny / nl, nnz / nl, cs, rot, quadId, innerAO);
    }
  }

  return {
    trunk: toGeometry(mergeTrees(trunkParts)),
    cards: cardsToGeometry(cards),
  };
}

/** card 缓冲转几何。属性名与着色器约定一致。 */
function cardsToGeometry(buf: CardBuf): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(buf.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uv, 2));
  g.setAttribute('aCardOff', new THREE.Float32BufferAttribute(buf.off, 3));
  g.setIndex(buf.idx);
  g.computeBoundingSphere();
  return g;
}