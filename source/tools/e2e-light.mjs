/**
 * 光照 A/B 探针（开发工具）：在真实页面里逐项开关光照要素，量地面亮度。
 *
 * 目的：地面偏暗时，靠猜"是贴图暗 / 是光照弱 / 是阴影 acne"容易来回改很多次。
 * 这里把三项分别关掉再截图量化，直接定位到根因。
 *
 * 用法：node tools/e2e-light.mjs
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

/** 采样画面下半部分（纯地面区）的平均 RGB */
async function sampleGround(page) {
  const buf = await page.screenshot();
  const sharp = (await import('sharp')).default;
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = Math.floor(info.height * 0.78); y < info.height - 4; y += 3) {
    for (let x = Math.floor(info.width * 0.36); x < info.width * 0.64; x += 3) {
      const i = (y * info.width + x) * info.channels;
      r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
    }
  }
  return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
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

  // 固定机位：低角度俯视一片空旷草地（避开建筑与路面）
  await page.evaluate(() => {
    window.__fps.setFreeCamera([-14, 1.7, 28], [-14, 1.3, 6]);
  });
  await page.waitForTimeout(300);

  const cases = [];
  const record = async (label) => {
    await page.waitForTimeout(250);
    const rgb = await sampleGround(page);
    cases.push({ label, rgb });
    console.log(`  ${label.padEnd(34)} rgb(${rgb.join(', ')})`);
  };

  // ---- 基线 ----
  await record('基线');

  // ---- 关阴影 ----
  await page.evaluate(() => {
    const g = window.__fps.game;
    g.sceneManager.scene.traverse((o) => {
      if (o.isDirectionalLight) o.castShadow = false;
    });
  });
  await record('关阴影');
  await page.evaluate(() => {
    const g = window.__fps.game;
    g.sceneManager.scene.traverse((o) => {
      if (o.isDirectionalLight && o.intensity > 3) o.castShadow = true;
    });
  });

  // ---- 只太阳（关半球光）----
  await page.evaluate(() => {
    window.__fps.game.sceneManager.scene.traverse((o) => {
      if (o.isHemisphereLight) o.intensity = 0;
    });
  });
  await record('只太阳（半球光=0）');

  // ---- 只半球光（关太阳）----
  await page.evaluate(() => {
    const s = window.__fps.game.sceneManager.scene;
    s.traverse((o) => {
      if (o.isHemisphereLight) o.intensity = 1.7;
      if (o.isDirectionalLight && o.intensity > 3) o.intensity = 0;
    });
  });
  await record('只半球光（太阳=0）');

  // ---- 恢复后把太阳强度翻倍（看是否线性响应）----
  await page.evaluate(() => {
    const s = window.__fps.game.sceneManager.scene;
    s.traverse((o) => {
      if (o.isDirectionalLight && o.intensity < 0.01) o.intensity = 4.2;
    });
  });
  await record('恢复');

  // ---- 检查贴图均值（材质实际反照率）----
  const matInfo = await page.evaluate(() => {
    const g = window.__fps.game;
    let out = null;
    g.sceneManager.scene.traverse((o) => {
      if (o.isMesh && o.geometry?.type === 'PlaneGeometry' && o.receiveShadow && !out) {
        const m = o.material;
        out = {
          hasMap: Boolean(m.map),
          color: m.color?.getHexString?.(),
          roughness: m.roughness,
          metalness: m.metalness,
          envMapIntensity: m.envMapIntensity,
          toneMapped: m.toneMapped,
        };
      }
    });
    return out;
  });
  console.log('\n地面材质:', JSON.stringify(matInfo));

  const exp = await page.evaluate(() => window.__fps.game.sceneManager.scene.environment !== null);
  console.log('scene.environment 是否设置:', exp);

  await page.screenshot({ path: path.join(OUT, 'light-probe.png') });
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});