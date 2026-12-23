/**
 * 地被 A/B 精确对照：同一机位、同一冻结时钟，只切地被可见性。
 *
 * 目的：定位"草看不见"的原因。
 *
 * 已知可疑点（按嫌疑排序）：
 * 1. **草太矮**：几何高度 ≈ 0.9 × heightScale，实例 scale 再乘一次，
 *    低草 0.46 × (0.3~0.52) = 0.14~0.24m —— 只有 12~24 厘米
 * 2. 实例矩阵没生效（但 count 对得上，可能性低）
 * 3. 视锥剔除把整个 InstancedMesh 剔掉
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

// 先报告几何/实例的真实尺寸（从产品代码读，不靠推测）
const facts = await page.evaluate(() => {
  const root = window.__fps.game.sceneManager.scene.getObjectByName('groundcover');
  const out = [];
  root.traverse((o) => {
    if (!o.isInstancedMesh) return;
    const g = o.geometry;
    g.computeBoundingBox();
    const bb = g.boundingBox;
    // 读几个实例的缩放
    const m = new window.__THREE.Matrix4();
    const scales = [];
    for (let i = 0; i < Math.min(5, o.count); i++) {
      o.getMatrixAt(i, m);
      const v = new window.__THREE.Vector3();
      v.setFromMatrixScale(m);
      scales.push(v.x);
    }
    out.push({
      name: o.name,
      count: o.count,
      geoHeight: bb.max.y - bb.min.y,
      geoWidthX: bb.max.x - bb.min.x,
      verts: g.getAttribute('position').count,
      instanceScale: scales,
      avgScale: scales.reduce((a, b) => a + b, 0) / scales.length,
      frustumCulled: o.frustumCulled,
      visible: o.visible,
      matTransparent: o.material.transparent,
      matDepthWrite: o.material.depthWrite,
    });
  });
  return out;
});

console.log('=== 地被几何/实例事实 ===');
for (const f of facts) {
  console.log(
    `${f.name.padEnd(22)} 丛数 ${String(f.count).padStart(5)}  ` +
    `几何高 ${f.geoHeight.toFixed(2)}m  ` +
    `实例缩放均值 ${f.avgScale.toFixed(2)}  ` +
    `→ 实际高 ${(f.geoHeight * f.avgScale).toFixed(2)}m  ` +
    `顶点 ${f.verts}`,
  );
}

// 俯视机位 A/B
const shots = {};
for (const [tag, visible] of [['on', true], ['off', false]]) {
  await page.evaluate((vis) => {
    const root = window.__fps.game.sceneManager.scene.getObjectByName('groundcover');
    root.visible = vis;
    window.__fps.freezeClock(12.5);
    window.__fps.setFreeCamera([1, 2.2, 19], [1, 0.15, 14]);
  }, visible);
  await page.waitForTimeout(600);
  const p = path.join(OUT, `ab-cover-${tag}.png`);
  await page.locator('canvas').screenshot({ path: p });
  shots[tag] = p;
}

await browser.close();

const analyze = async (p) => {
  const { data, info } = await sharp(p).raw().toBuffer({ resolveWithObject: true });
  const ch = info.channels;
  const px = (x, y) => {
    const i = (y * info.width + x) * ch;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const y0 = Math.floor(info.height * 0.42);
  let grad = 0;
  let n = 0;
  let mean = 0;
  for (let y = y0 + 4; y < info.height - 4; y += 2) {
    for (let x = 4; x < info.width - 4; x += 2) {
      grad += Math.abs(lum(...px(x, y)) - lum(...px(x + 3, y)));
      mean += lum(...px(x, y));
      n++;
    }
  }
  return { grad: grad / n, mean: mean / n };
};

const a = await analyze(shots.on);
const b = await analyze(shots.off);
console.log('\n=== 俯视 A/B ===');
console.log(`  地被开：细碎度 ${a.grad.toFixed(2)}  平均亮度 ${a.mean.toFixed(1)}`);
console.log(`  地被关：细碎度 ${b.grad.toFixed(2)}  平均亮度 ${b.mean.toFixed(1)}`);
console.log(`  差异   细碎度 ${(a.grad - b.grad).toFixed(2)}  亮度 ${(a.mean - b.mean).toFixed(1)}`);

// 逐像素差异比例
const ra = await sharp(shots.on).raw().toBuffer({ resolveWithObject: true });
const rb = await sharp(shots.off).raw().toBuffer({ resolveWithObject: true });
const d = ra.data;
const e = rb.data;
const chn = ra.info.channels;
let diff = 0;
let tot = 0;
const yStart = Math.floor(ra.info.height * 0.42);
for (let y = yStart; y < ra.info.height; y++) {
  for (let x = 0; x < ra.info.width; x++) {
    const i = (y * ra.info.width + x) * chn;
    const dd = Math.abs(d[i] - e[i]) + Math.abs(d[i + 1] - e[i + 1]) + Math.abs(d[i + 2] - e[i + 2]);
    if (dd > 20) diff++;
    tot++;
  }
}
console.log(`  逐像素差异 >20 的比例：${((diff / tot) * 100).toFixed(2)}%`);