/**
 * 像素统计（开发工具）：把截图变成可比对的数字。
 *
 * 本会话里看不了图（ViewImage 不可用），所有视觉判断只能靠数值。
 * 这个脚本输出足以判断"画面是否变好/变坏"的几组指标：
 *
 *  - 亮度分位（p1/p5/p25/中位/p75/p95/p99）：判断整体明暗与过曝/死黑占比
 *  - 饱和度均值 + 高饱和占比：判断是否灰头土脸（线性值当 sRGB 直出会明显发灰）
 *  - 局部对比（相邻像素梯度的均值）：判断是否"糊成一片"，HDR 欠曝时梯度会塌
 *  - 色相直方图（12 桶）：判断色调倾向（天空蓝 vs 地面绿 vs 阳光暖黄）
 *  - 分区亮度（画面切 3×3 网格）：判断亮部是否只集中在某一角
 *
 * 用法：
 *   node tools/pixel-stats.mjs                      # 统计 .workbuddy/shots 下全部
 *   node tools/pixel-stats.mjs --dir .workbuddy/baseline
 *   node tools/pixel-stats.mjs --diff .workbuddy/baseline   # 与基线逐张对比
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const argv = process.argv.slice(2);
const dirArg = argv.indexOf('--dir');
const diffArg = argv.indexOf('--diff');
const DIR = path.resolve(ROOT, dirArg >= 0 ? argv[dirArg + 1] : '.workbuddy/shots');
const BASELINE = diffArg >= 0 ? path.resolve(ROOT, argv[diffArg + 1]) : null;

/** 缩到这个尺寸做统计：足够稳定，又不至于把噪点当结构。 */
const W = 320;
const H = 180;

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

async function stats(file) {
  const { data } = await sharp(file)
    .resize(W, H, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const n = W * H;
  const lum = new Float32Array(n);
  const sat = new Float32Array(n);
  const hue = new Float32Array(n);
  const cells = new Float32Array(9);
  const cellCount = new Float32Array(9);

  for (let i = 0; i < n; i++) {
    const r = data[i * 3] / 255;
    const g = data[i * 3 + 1] / 255;
    const b = data[i * 3 + 2] / 255;
    // Rec.709 亮度（感知权重）
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lum[i] = l * 255;

    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    sat[i] = mx > 1e-6 ? (mx - mn) / mx : 0;

    // 色相（0..1 表示 0..360°），灰像素记为 -1
    let h = -1;
    const d = mx - mn;
    if (d > 1e-6) {
      if (mx === r) h = ((g - b) / d) % 6;
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    hue[i] = h;

    const x = i % W;
    const y = Math.floor(i / W);
    const c = Math.floor((y / H) * 3) * 3 + Math.floor((x / W) * 3);
    cells[c] += lum[i];
    cellCount[c] += 1;
  }

  const lumSorted = Array.from(lum).sort((a, b) => a - b);
  const satSorted = Array.from(sat).sort((a, b) => a - b);

  // 局部对比：水平/垂直相邻像素亮度差绝对值均值
  let gradSum = 0;
  let gradCount = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W - 1; x++) {
      gradSum += Math.abs(lum[y * W + x + 1] - lum[y * W + x]);
      gradCount++;
    }
  }

  // 色相直方图：12 个 30° 区间，只统计有饱和度的像素
  const hueBins = new Array(12).fill(0);
  let hueCount = 0;
  for (let i = 0; i < n; i++) {
    if (hue[i] < 0 || sat[i] < 0.12) continue;
    hueBins[Math.floor(hue[i] / 30) % 12]++;
    hueCount++;
  }

  // 过曝 / 死黑
  let clippedHi = 0;
  let clippedLo = 0;
  for (let i = 0; i < n; i++) {
    if (lum[i] >= 250) clippedHi++;
    if (lum[i] <= 4) clippedLo++;
  }

  return {
    file,
    mean: lum.reduce((a, b) => a + b, 0) / n,
    p1: pct(lumSorted, 0.01),
    p5: pct(lumSorted, 0.05),
    p25: pct(lumSorted, 0.25),
    p50: pct(lumSorted, 0.5),
    p75: pct(lumSorted, 0.75),
    p95: pct(lumSorted, 0.95),
    p99: pct(lumSorted, 0.99),
    satMean: satSorted.reduce((a, b) => a + b, 0) / n,
    satP90: pct(satSorted, 0.9),
    grad: gradSum / gradCount,
    clipHi: (clippedHi / n) * 100,
    clipLo: (clippedLo / n) * 100,
    hue: hueBins.map((v) => (hueCount ? (v / hueCount) * 100 : 0)),
    cells: Array.from(cells, (v, i) => v / Math.max(1, cellCount[i])),
  };
}

const fmt = (v, d = 0) => v.toFixed(d);
const pad = (s, w) => String(s).padStart(w);

function line(s) {
  console.log(
    `${s.name.padEnd(18)} ` +
    `均值${pad(fmt(s.mean), 4)} ` +
    `p5${pad(fmt(s.p5), 4)} p25${pad(fmt(s.p25), 4)} 中位${pad(fmt(s.p50), 4)} ` +
    `p75${pad(fmt(s.p75), 4)} p95${pad(fmt(s.p95), 4)} ` +
    `| 饱和${fmt(s.satMean, 3)} 梯度${fmt(s.grad, 2)} ` +
    `| 高光溢出${fmt(s.clipHi, 2)}% 死黑${fmt(s.clipLo, 2)}%`,
  );
}

async function main() {
  if (!fs.existsSync(DIR)) {
    console.error(`目录不存在: ${DIR}`);
    process.exit(1);
  }
  const files = fs
    .readdirSync(DIR)
    .filter((f) => /\.(png|jpg|jpeg|webp)$/i.test(f))
    .sort();
  if (files.length === 0) {
    console.error(`目录里没有图片: ${DIR}`);
    process.exit(1);
  }

  console.log(`统计目录: ${path.relative(ROOT, DIR)}  (${files.length} 张, 缩放到 ${W}x${H})\n`);
  console.log('亮度分位 0-255；饱和是 HSV 的 S 均值；梯度是相邻像素亮度差均值（越大越"锐"）\n');

  const results = [];
  for (const f of files) {
    const s = await stats(path.join(DIR, f));
    s.name = f.replace(/^shot-|\.(png|jpe?g|webp)$/gi, '');
    results.push(s);
    line(s);
  }

  // 色相分布：判断色调倾向
  console.log('\n色相分布（%，仅统计 S>0.12 的像素，按 30° 分区）');
  console.log('文件              红0-30  橙30-60 黄60-90 黄绿   绿     青绿   青     天蓝   蓝     紫     品红   粉');
  for (const s of results) {
    console.log(
      s.name.padEnd(18) +
      s.hue.map((v) => pad(fmt(v, 1), 7)).join(''),
    );
  }

  // 分区亮度
  console.log('\n分区平均亮度（3×3 网格，左上 → 右下）');
  for (const s of results) {
    const rows = [];
    for (let r = 0; r < 3; r++) {
      rows.push(s.cells.slice(r * 3, r * 3 + 3).map((v) => pad(fmt(v), 4)).join(' '));
    }
    console.log(`${s.name.padEnd(18)} ${rows.join('  |  ')}`);
  }

  if (BASELINE && fs.existsSync(BASELINE)) {
    console.log(`\n${'='.repeat(78)}\n与基线对比: ${path.relative(ROOT, BASELINE)}\n${'='.repeat(78)}`);
    for (const s of results) {
      const bf = fs
        .readdirSync(BASELINE)
        .find((f) => f.replace(/^shot-|\.(png|jpe?g|webp)$/gi, '') === s.name);
      if (!bf) continue;
      const b = await stats(path.join(BASELINE, bf));
      const d = (a, c, dd = 0) => {
        const v = a - c;
        return `${v >= 0 ? '+' : ''}${v.toFixed(dd)}`;
      };
      console.log(
        `${s.name.padEnd(18)} 均值${d(s.mean, b.mean)} ` +
        `中位${d(s.p50, b.p50)} p95${d(s.p95, b.p95)} ` +
        `饱和${d(s.satMean, b.satMean, 3)} 梯度${d(s.grad, b.grad, 2)} ` +
        `溢出${d(s.clipHi, b.clipHi, 2)}% 死黑${d(s.clipLo, b.clipLo, 2)}%`,
      );
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});