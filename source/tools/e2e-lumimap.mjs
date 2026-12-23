/**
 * 地面亮度图（开发工具）：把画面转成 ASCII 亮度图，直接"看"暗带形状。
 *
 * 判据：
 *  - 条纹/格子状 → 阴影自遮挡（shadow acne）
 *  - 方块/条块状，且边缘与建筑轮廓对得上 → 真实的建筑投影，属正常
 *  - 沿视线方向渐变 → 贴图 mip / 各向异性问题
 *
 * 用法：node tools/e2e-lumimap.mjs [open|close|white]
 *   open  = 正常阴影
 *   close = 关阴影
 *   white = 关阴影 + 纯白材质（排除贴图干扰）
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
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

async function lumimap(page, cols = 96, rows = 40) {
  const sharp = (await import('sharp')).default;
  await page.evaluate(() => {
    const el = document.querySelector('.viewport__overlay');
    if (el) el.style.display = 'none';
  });
  const buf = await page.locator('canvas.viewport__canvas').screenshot();
  const { data, info } = await sharp(buf)
    .resize(cols, rows, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const chars = ' .:-=+*#%@';
  let out = '';
  const vals = [];
  for (let y = 0; y < info.height; y++) {
    let line = '';
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * info.channels;
      const l = data[i] * 0.3 + data[i + 1] * 0.6 + data[i + 2] * 0.1;
      vals.push(l);
      line += chars[Math.min(9, Math.floor((l / 255) * 10))];
    }
    out += line + '\n';
  }
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length);
  return { out, mean, sd, min: Math.min(...vals), max: Math.max(...vals) };
}

async function main() {
  const mode = process.argv[2] ?? 'open';
  const browser = await chromium.launch({ executablePath: findBrowser() });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(URL_BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__fps?.game), { timeout: 30000 });
  await page.waitForFunction(() => window.__fps?.game?.textures?.has?.('wall_block'), {
    timeout: 30000,
  });
  await page.waitForTimeout(500);

  // 机位：场地正中偏南，向前下方俯视一大片空旷草地
  await page.evaluate(() => {
    window.__fps.setFreeCamera([-8, 6, 34], [-10, 0, 12]);
  });

  if (mode === 'close' || mode === 'white') {
    await page.evaluate(() => {
      window.__fps.game.renderer.renderer.shadowMap.enabled = false;
      window.__fps.game.sceneManager.scene.traverse((o) => {
        if (o.isMesh) o.material.needsUpdate = true;
      });
    });
  }
  if (mode === 'white') {
    await page.evaluate(() => {
      const THREE = window.__THREE;
      window.__fps.game.sceneManager.scene.traverse((o) => {
        if (o.isMesh && o.geometry?.type === 'PlaneGeometry') {
          o.material = new THREE.MeshStandardMaterial({
            color: 0xffffff, roughness: 1, metalness: 0,
          });
        }
      });
    });
  }
  await page.waitForTimeout(500);

  const r = await lumimap(page);
  console.log(`\n模式: ${mode}   mean ${r.mean.toFixed(1)}  sd ${r.sd.toFixed(1)}  [${r.min.toFixed(0)}..${r.max.toFixed(0)}]\n`);
  console.log(r.out);

  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});