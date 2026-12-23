/**
 * 阴影探针（开发工具）：区分"近处地面变暗"到底是阴影还是贴图问题。
 *
 * 现象：同一片平地，近处 rgb(21,22,18)、远处 rgb(119,109,80)，
 * 差了 5 倍。平地法线一致，不可能有这么大的着色差异 —— 只可能是阴影异常。
 *
 * 用法：node tools/e2e-shadow.mjs
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, '.workbuddy', 'shots');
const URL_BASE = process.env.FPS_URL ?? 'http://localhost:5173/';

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];
const findBrowser = () => {
  for (const p of CHROME_CANDIDATES) if (fs.existsSync(p)) return p;
  throw new Error('未找到 Chrome/Edge');
};

/** 沿画面竖直中线从上到下采样，看亮度如何随距离变化 */
async function verticalProfile(page, file) {
  const sharp = (await import('sharp')).default;
  await page.evaluate(() => {
    const el = document.querySelector('.viewport__overlay');
    if (el) el.style.display = 'none';
  });
  const buf = await page.locator('canvas.viewport__canvas').screenshot();
  if (file) fs.writeFileSync(path.join(OUT, file), buf);
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  const rows = [];
  for (let y = Math.floor(info.height * 0.45); y < info.height; y += 12) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let x = Math.floor(info.width * 0.44); x < info.width * 0.56; x += 4) {
      const i = (y * info.width + x) * info.channels;
      r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
    }
    rows.push({ y, rgb: [Math.round(r / n), Math.round(g / n), Math.round(b / n)] });
  }
  return rows;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: findBrowser() });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(URL_BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__fps?.game), { timeout: 30000 });
  await page.waitForFunction(() => window.__fps?.game?.textures?.has?.('wall_block'), {
    timeout: 30000,
  });
  await page.waitForTimeout(500);

  // 干净机位：站在空旷草地中央，平视北方（视野里没有建筑）
  await page.evaluate(() => {
    window.__fps.setFreeCamera([-14, 1.7, 30], [-14, 1.55, -6]);
  });
  await page.waitForTimeout(300);

  const show = (label, rows) => {
    console.log(`\n${label}`);
    for (const r of rows) {
      const [rr, gg, bb] = r.rgb;
      const lum = Math.round(rr * 0.3 + gg * 0.6 + bb * 0.1);
      const bar = '#'.repeat(Math.min(50, Math.round(lum / 3)));
      console.log(`  y=${String(r.y).padStart(3)}  rgb(${String(rr).padStart(3)},${String(gg).padStart(3)},${String(bb).padStart(3)})  ${String(lum).padStart(3)} ${bar}`);
    }
  };

  const on = await verticalProfile(page, 'shadow-on.png');
  show('阴影开启（基线）', on);

  await page.evaluate(() => {
    window.__fps.game.renderer.renderer.shadowMap.enabled = false;
    window.__fps.game.sceneManager.scene.traverse((o) => {
      if (o.isMesh) o.material.needsUpdate = true;
    });
  });
  await page.waitForTimeout(400);
  const off = await verticalProfile(page, 'shadow-off.png');
  show('阴影关闭', off);

  // 逐行比较，找出差异最大的位置
  console.log('\n差异（关-开）:');
  const diffs = on.map((r, i) => {
    const d = off[i].rgb.map((v, k) => v - r.rgb[k]);
    return { y: r.y, d, sum: d[0] + d[1] + d[2] };
  });
  const worst = [...diffs].sort((a, b) => Math.abs(b.sum) - Math.abs(a.sum)).slice(0, 6);
  for (const w of worst) {
    console.log(`  y=${String(w.y).padStart(3)}  Δrgb(${w.d.join(', ')})  总和 ${w.sum}`);
  }

  // 读阴影相机参数，确认覆盖范围是否够
  const sh = await page.evaluate(() => {
    let out = null;
    window.__fps.game.sceneManager.scene.traverse((o) => {
      if (o.isDirectionalLight && o.castShadow) {
        const c = o.shadow.camera;
        out = {
          lightPos: [o.position.x, o.position.y, o.position.z],
          mapSize: o.shadow.mapSize.toArray(),
          near: c.near,
          far: c.far,
          left: c.left, right: c.right, top: c.top, bottom: c.bottom,
          bias: o.shadow.bias,
          normalBias: o.shadow.normalBias,
        };
      }
    });
    return out;
  });
  console.log('\n阴影相机:', JSON.stringify(sh, null, 2));

  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});