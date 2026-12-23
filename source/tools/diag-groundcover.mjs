/**
 * 地被画面诊断（像素统计，替代看图）。
 *
 * ViewImage 在当前会话不可用，所以用 sharp 把画面转成
 * ASCII 亮度图 + 色相直方图，从数值上判断"草长什么样"。
 *
 * 要回答三个问题：
 * 1. 草是**细碎纹理**还是**均匀色块**？（均匀色块 = 密度不够或几何退化）
 * 2. 草是**绿色**吗？花色有没有出现？（紫/白/金）
 * 3. 近处与远处有没有**密度差**？（全平面一致 = 没有透视，很假）
 */
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '../.workbuddy/shots');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

const browser = await chromium.launch({
  executablePath: EDGE,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForFunction(() => !!window.__fps, null, { timeout: 30000 });
await page.waitForTimeout(800);

/// 隐藏 UI（保留 canvas 祖先链）
await page.evaluate(() => {
  const canvas = document.querySelector('canvas');
  const keep = new Set();
  let node = canvas;
  while (node && node !== document.body) {
    keep.add(node);
    node = node.parentElement;
  }
  const walk = (el) => {
    for (const c of el.children) {
      if (keep.has(c)) walk(c);
      else c.style.display = 'none';
    }
  };
  walk(document.body);
});

// 平视机位，看得到近景草与远景
await page.evaluate(() => {
  window.__fps.freezeClock(12.5);
  window.__fps.setFreeCamera([2, 1.68, 24], [0, 1.45, 0]);
});
await page.waitForTimeout(600);

const file = path.join(OUT, 'diag-cover-view.png');
await page.locator('canvas').screenshot({ path: file });

/**
 * 机位二：俯视近景。
 *
 * 平视时草被压扁在画面下半部几条像素里，看不出形态。
 * 从 2.2m 高、俯角约 45° 看，单丛草的轮廓才展开。
 */
await page.evaluate(() => {
  window.__fps.setFreeCamera([1, 2.6, 20], [1, 0, 15]);
});
await page.waitForTimeout(500);
const fileDown = path.join(OUT, 'diag-cover-down.png');
await page.locator('canvas').screenshot({ path: fileDown });

await browser.close();

// ---------------- 分析 ----------------
const ASCII = ' .:-=+*#%@';

const analyze = async (p, label) => {
  const img = sharp(p);
  const { width, height } = await img.metadata();
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const ch = info.channels;

  const px = (x, y) => {
    const i = (y * info.width + x) * ch;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

  console.log(`\n=== ${label} (${info.width}×${info.height}) ===`);

  /// 1. ASCII 亮度图（只画下半屏，地面在这里）
  console.log('\n[亮度图 · 下半屏]');
  const rows = 22;
  const cols = 64;
  const y0 = Math.floor(info.height * 0.5);
  const cellH = (info.height - y0) / rows;
  const cellW = info.width / cols;
  for (let ry = 0; ry < rows; ry++) {
    let line = '';
    for (let rx = 0; rx < cols; rx++) {
      let s = 0;
      let n = 0;
      for (let yy = 0; yy < cellH; yy += 2) {
        for (let xx = 0; xx < cellW; xx += 2) {
          const x = Math.min(info.width - 1, Math.floor(rx * cellW + xx));
          const y = Math.min(info.height - 1, Math.floor(y0 + ry * cellH + yy));
          const [r, g, b] = px(x, y);
          s += lum(r, g, b);
          n++;
        }
      }
      const v = s / n / 255;
      line += ASCII[Math.min(ASCII.length - 1, Math.floor(v * ASCII.length))];
    }
    console.log(`  ${line}`);
  }

  /// 2. 下半屏的"细碎程度"：相邻像素亮度差的方差
  /**
   * 草叶是细碎的高频纹理；如果地被没生效，
   * 这块应该是地面着色器的大块渐变（差很小）。
   */
  let gradSum = 0;
  let gradCount = 0;
  for (let y = y0 + 4; y < info.height - 4; y += 2) {
    for (let x = 4; x < info.width - 4; x += 2) {
      const a = px(x, y);
      const b = px(x + 3, y);
      gradSum += Math.abs(lum(...a) - lum(...b));
      gradCount++;
    }
  }
  console.log(`\n[纹理细碎度] 相邻像素亮度差均值 = ${(gradSum / gradCount).toFixed(2)}`);

  /// 3. 色相分类：绿 / 紫 / 白 / 金 / 其他
  const buckets = { 绿: 0, 紫粉: 0, 白亮: 0, 金黄: 0, 灰暗: 0 };
  for (let y = y0; y < info.height; y += 2) {
    for (let x = 0; x < info.width; x += 2) {
      const [r, g, b] = px(x, y);
      const L = lum(r, g, b);
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const sat = mx === 0 ? 0 : (mx - mn) / mx;
      if (L < 18) buckets.灰暗++;
      else if (sat < 0.14 && L > 110) buckets.白亮++;
      else if (g >= r && g >= b && sat > 0.12) buckets.绿++;
      else if (r > g && b > g && sat > 0.12) buckets.紫粉++;
      else if (r > b + 12 && g > b + 8 && r > g) buckets.金黄++;
      else buckets.灰暗++;
    }
  }
  const total = Object.values(buckets).reduce((a, b) => a + b, 0);
  console.log('[下半屏色相分布]');
  for (const [k, v] of Object.entries(buckets)) {
    const pct = (v / total) * 100;
    const bar = '█'.repeat(Math.round(pct / 2));
    console.log(`  ${k.padEnd(4)} ${pct.toFixed(1).padStart(5)}%  ${bar}`);
  }
};

await analyze(file, '平视 · 出生点朝基地');
await analyze(fileDown, '俯视 · 近景草丛');