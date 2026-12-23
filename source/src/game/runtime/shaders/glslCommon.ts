/**
 * 着色器片段：程序化噪声（GLSL 工具库）。
 *
 * 全部是纯函数、无 uniform 依赖，可安全地在任何片元/顶点着色器里拼接。
 *
 * 为什么自己写而不用纹理：
 * - 云层、雾气、地面脏迹这类"大尺度低频细节"，用 1024² 纹理平铺会在远处
 *   暴露重复周期；程序化噪声没有平铺边界，且不占显存、不增加下载体积。
 * - 参考实现在 docs 里叫 `pvNoise2 / pvFbm2`，我们把同样的结构整理成
 *   可复用的 GLSL 字符串，避免每个 shader 各抄一份（抄多份必然漂移）。
 *
 * 命名统一加 `fps` 前缀，防止与 Three.js 内置 chunk（如 `rand`, `noise`）撞名。
 */

/** 哈希 + value noise + fbm 的基础三件套。 */
export const NOISE_GLSL = /* glsl */ `
// 2D → 1D 哈希。常数取自经典 GLSL 哈希（避开 sin 精度问题，纯乘加）。
float fpsHash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// 平滑插值的 value noise（比 gradient noise 便宜，云/雾这种软结构够用）
float fpsNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = fpsHash21(i);
  float b = fpsHash21(i + vec2(1.0, 0.0));
  float c = fpsHash21(i + vec2(0.0, 1.0));
  float d = fpsHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

/**
 * 5 层 fbm，每层旋转 37° 再放大 2.03 倍。
 * 旋转是必须的：只做 2 倍放大会让各八度的网格对齐，出现明显的十字状条纹
 * （俗称"格子云"）。旋转后各八度方向不同，纹理才自然。
 */
float fpsFbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    v += a * fpsNoise2(p);
    p = m * p * 2.03;
    a *= 0.5;
  }
  return v;
}

/** 低层数 fbm：只需要柔和大结构时用（省一半 ALU）。 */
float fpsFbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * fpsNoise2(p);
    p = m * p * 2.07;
    a *= 0.5;
  }
  return v;
}
`;

/**
 * 屏幕空间抖动（dithering）。
 *
 * 天空这种"大面积平滑渐变"在 8bit 输出下必然出现色阶（banding）：
 * 相邻两级灰差 1/255，人眼对大面积平色极敏感，能看到一圈圈同心带。
 * 加 ±0.5LSB 的高频噪声把台阶打散成人眼不可辨的颗粒，代价几乎为零。
 *
 * 用 interleaved gradient noise（IGN）而不是白噪声：IGN 在空间上是
 * 均匀分布的低差异序列，用同样的幅度能打散更多台阶，且不带明显噪点感。
 */
export const DITHER_GLSL = /* glsl */ `
float fpsIgn(vec2 pixel) {
  return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
}
`;

/**
 * 天空辐亮度 → 最终像素。
 *
 * 三个必须做对的地方（都是踩过的坑）：
 *
 * 1. **不要在这里做 tone mapping**。天空走完 ACES 后 p95 会被压到 195 附近
 *    （实测本项目旧天空 p99 只有 207），高光彻底没有层次。天空本身是
 *    "无限远的光源"，正确做法是把超过 1.0 的线性值交给渲染器的 tone mapping
 *    统一处理，而不是在 shader 里预先压扁。
 * 2. **必须显式做 sRGB 编码**。ShaderMaterial 不会自动转换输出色彩空间，
 *    直接把线性的 0.35 当 sRGB 输出，画面会整体偏暗发灰（本项目早期就中过这一枪）。
 * 3. 抖动放在编码**之后**：抖动的是量化后的 8bit 台阶，编码前抖动没有意义。
 */
export const SKY_OUTPUT_GLSL = /* glsl */ `
vec3 fpsEncodeSky(vec3 linearColor) {
  // 线性 → sRGB（精确分段函数，不用 pow(1/2.2) 近似：暗部会偏亮）
  vec3 c = clamp(linearColor, 0.0, 1.0);
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}
`;