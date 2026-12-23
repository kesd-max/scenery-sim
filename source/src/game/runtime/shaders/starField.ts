/**
 * 夜空星点贴图（随机点星，Canvas 一次性生成）。
 *
 * ## 为什么不再是星轨
 *
 * 旧版画的是"长曝光环形星轨"：每颗星沿方位角拉成一条横线。
 * 用户可以接受星轨，但这次明确要求换成**随机的点光源**——
 * 每颗星是一个亮点，而不是一段弧。实现上仍然沿用同一套
 * 绕天极的极坐标贴图，只是把"画线"换成"点心"。
 *
 * ## 为什么还是贴图
 *
 * 几千颗星逐帧在片元里做哈希查找是纯浪费；生成一张贴图后
 * 运行时只多一次采样，0 逐帧成本。云层仍然天然遮星：
 * 星点在天空着色器里加到云之前，云量一大星点自然被盖掉。
 *
 * ## 坐标系（与 skyDome 的采样一致）
 *
 *   u = 绕天极的方位角 φ（0..1 ↔ -π..π，S 方向 RepeatWrapping）
 *   v = 离天极的角距 θ / THETA_MAX（v=0 在天极）
 *
 * 星点**按均匀立体角撒**（cosθ 均匀），而不是按贴图像素均匀撒 ——
 * 按像素撒会在天极附近堆成一团。为了在球面上看起来一样圆，
 * 贴图里的横向半径还要乘 sinθ：同样的角直径，越靠近极点
 * 对应的方位角越大，贴图上的横半径就越小。
 *
 * ## 没有 mipmap
 *
 * 原因与旧版一致：视线扫过天极时，φ 的屏幕导数奇异，
 * 自动 LOD 会选到最粗的 mip，整行被采成平均色（画面里一条假线）。
 * 关掉 mip 后 LOD 恒为 0，代价只有极轻微的亚像素闪烁。
 *
 * ## 确定论
 *
 * 固定种子 —— 星点位置每次启动都一样，night 机位的截图基线
 * 才能跨机器对比。
 */

import * as THREE from 'three';

/** 贴图覆盖的最大离极角（弧度）—— 132°，与旧版一致。 */
export const STAR_THETA_MAX = (132 * Math.PI) / 180;

/** 贴图宽度（方位向）。 */
const TEX_W = 4096;
/** 贴图高度（离极角向）。 */
const TEX_H = 1024;

/**
 * 固定种子 LCG（数值与 levelLayout 的随机流同一手法）。
 * 不用 Math.random：星点位置必须每次启动都一样。
 */
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * 预渲染一颗星的软辉光贴图。
 *
 * 白色核心 + 有色外晕：真实星点在照片里是"亮核 + 一圈很淡的色晕"，
 * 纯色圆点看起来像屏幕坏点。四种颜色各画一张 64×64 的小图，
 * 撒点时用 drawImage 缩放，比几千次 createRadialGradient 快得多。
 */
function starSprite(color: [number, number, number]): HTMLCanvasElement {
  const S = 64;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const g = canvas.getContext('2d')!;
  const r = Math.round(color[0] * 255);
  const gg = Math.round(color[1] * 255);
  const b = Math.round(color[2] * 255);

  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0.0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.12, `rgba(${r},${gg},${b},0.96)`);
  grad.addColorStop(0.36, `rgba(${r},${gg},${b},0.28)`);
  grad.addColorStop(1.0, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  return canvas;
}

export function createStarFieldTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TEX_W;
  canvas.height = TEX_H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, TEX_W, TEX_H);

  const rng = makeRng(0x57a2c0de);

  /** 恒星色温比例：蓝白主流 + 少量暖白/橙金/青 */
  const palette: [number, number, number][] = [
    [0.72, 0.80, 1.0],
    [1.0, 0.95, 0.88],
    [1.0, 0.58, 0.30],
    [0.45, 0.85, 1.0],
  ];
  const sprites = palette.map(starSprite);

  const pickColor = (): number => {
    const u = rng();
    if (u < 0.70) return 0;
    if (u < 0.88) return 1;
    if (u < 0.96) return 2;
    return 3;
  };

  const rowPerRad = TEX_H / STAR_THETA_MAX;
  const cosMax = Math.cos(STAR_THETA_MAX);

  /**
   * 在 (θ, φ) 处点一颗星。
   *
   * `size` 是贴图里的纵向直径（像素）；横向按 sinθ 压缩，
   * 保证球面上看到的角大小一致。u 方向画三份（-W/0/+W），
   * 跨越 φ=±π 接缝的星在 RepeatWrapping 下不会断。
   */
  const putStar = (
    theta: number,
    phi: number,
    size: number,
    alpha: number,
    sprite: HTMLCanvasElement,
  ) => {
    const x = (phi / (Math.PI * 2) + 0.5) * TEX_W;
    const y = theta * rowPerRad;
    const sx = Math.max(0.28, Math.sin(theta)) * size;
    const sy = size;
    ctx.globalAlpha = alpha;
    for (const wrap of [-TEX_W, 0, TEX_W]) {
      ctx.drawImage(sprite, x - sx / 2 + wrap, y - sy / 2, sx, sy);
    }
  };

  ctx.globalCompositeOperation = 'lighter';

  /**
   * 三档亮度。
   *
   * - 亮星 260 颗：有核有晕，是第一眼的"星"
   * - 中星 900 颗：构成主要星场
   * - 暗星 1900 颗：铺底，让天空不是纯黑
   *
   * 总数约 3000 颗。按完整可见天空约 10.5 sr 算，70° 视野里
   * 同屏约 350 颗 —— 比真实裸眼略密，但这是风格化夜空，
   * 旧版星轨同屏也有上百条。再多就会从"星点"变成"噪点"。
   */
  const spawn = (count: number, minSize: number, maxSize: number, minA: number, maxA: number) => {
    for (let i = 0; i < count; i++) {
      const u = rng();
      const theta = Math.acos(1 - u * (1 - cosMax));
      const phi = (rng() * 2 - 1) * Math.PI;
      const size = minSize + rng() * (maxSize - minSize);
      const a = minA + Math.pow(rng(), 1.8) * (maxA - minA);
      putStar(theta, phi, size, a, sprites[pickColor()]);
    }
  };

  spawn(260, 3.2, 6.5, 0.35, 1.0);
  spawn(900, 1.9, 3.4, 0.12, 0.42);
  spawn(1900, 1.1, 2.0, 0.04, 0.14);

  const tex = new THREE.CanvasTexture(canvas);
  /**
   * S 方向环绕：φ 在 ±π 处接缝，必须循环。
   * T 方向夹边：v 超出 [0,1] 只在贴图外，钳到边缘即可。
   */
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  /**
   * **不用 mipmap** —— 天极处 φ 的屏幕导数奇异，自动 LOD 会选到
   * 最粗的 mip，把整行采成平均色（画面里一条横贯的假线）。
   * 关掉后 LOD 恒为 0；星点是静态的，亚像素闪烁可以接受。
   */
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  /// 星点值是"叠加光强的线性倍数"，不能让渲染器再解码一次 sRGB
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}