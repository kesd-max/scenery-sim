/**
 * 阴影偏移扫描（开发工具）：找到让平地亮度"平"的 bias / normalBias 组合。
 *
 * 判据：一片朝上的平地，被单一平行光照亮，画面里沿深度方向的亮度应当基本恒定。
 * 若出现成片明暗带，就是阴影自遮挡（acne）。
 *
 * 用两个指标：
 *  - 标准差：平地亮度的波动，越小越干净
 *  - 均值：不能为了消 acne 把正常投影也抹掉（均值不该接近"关阴影"的值）
 *
 * 用法：node tools/e2e-bias.mjs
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

/** 采样画面下半部的草地（避开路面：左半侧） */
async function sampleGrass(page) {
  const sharp = (await import('sharp')).default;
  await page.evaluate(() => {
    const el = document.querySelector('.viewport__overlay');
    if (el) el.style.display = 'none';
  });
  const buf = await page.locator('canvas.viewport__canvas').screenshot();
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  const lums = [];
  for (let y = Math.floor(info.height * 0.62); y < info.height - 4; y += 6) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let x = Math.floor(info.width * 0.06); x < info.width * 0.30; x += 6) {
      const i = (y * info.width + x) * info.channels;
      r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
    }
    lums.push(r / n * 0.3 + g / n * 0.6 + b / n * 0.1);
  }
  const mean = lums.reduce((s, v) => s + v, 0) / lums.length;
  const sd = Math.sqrt(lums.reduce((s, v) => s + (v - mean) ** 2, 0) / lums.length);
  return { mean, sd, min: Math.min(...lums), max: Math.max(...lums) };
}

async function main() {
  const browser = await chromium.launch({ executablePath: findBrowser() });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(URL_BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__fps?.game), { timeout: 30000 });
  await page.waitForFunction(() => window.__fps?.game?.textures?.has?.('wall_block'), {
    timeout: 30000,
  });
  await page.waitForTimeout(500);

  // 机位：空旷西北角，视野内只有草地，没有建筑遮挡
  await page.evaluate(() => {
    window.__fps.setFreeCamera([-30, 2.2, 16], [-18, 1.2, -4]);
  });
  await page.waitForTimeout(300);

  const setBias = async (bias, normalBias) => {
    await page.evaluate(({ bias, normalBias }) => {
      const r = window.__fps.game.renderer.renderer;
      const s = window.__fps.game.sceneManager.scene;
      s.traverse((o) => {
        if (o.isDirectionalLight && o.castShadow) {
          o.shadow.bias = bias;
          o.shadow.normalBias = normalBias;
          // 直接改 bias 后必须让阴影贴图重绘一次。
          // 只设 shadow.map = null 没用（Three 内部仍持有 old map 的引用关系），
          // 正确做法是 dispose 后置 null 再 needsUpdate，让 WebGLShadowMap 重建。
          if (o.shadow.map) {
            o.shadow.map.dispose();
            o.shadow.map = null;
          }
          o.shadow.needsUpdate = true;
        }
      });
      // 强制重绘阴影贴图：关一帧再开，或改 shadowMap.needsUpdate
      r.shadowMap.needsUpdate = true;
    }, { bias, normalBias });
    // 至少渲染 3 帧，保证阴影贴图重建完成
    await page.waitForTimeout(320);
    return sampleGrass(page);
  };

  // 参考值：完全关阴影
  await page.evaluate(() => {
    window.__fps.game.renderer.renderer.shadowMap.enabled = false;
    window.__fps.game.sceneManager.scene.traverse((o) => {
      if (o.isMesh) o.material.needsUpdate = true;
    });
  });
  await page.waitForTimeout(350);
  const noShadow = await sampleGrass(page);
  console.log(
    `参考·关阴影         mean ${noShadow.mean.toFixed(1)}  sd ${noShadow.sd.toFixed(1)}  ` +
    `[${noShadow.min.toFixed(0)}..${noShadow.max.toFixed(0)}]`,
  );
  await page.evaluate(() => {
    window.__fps.game.renderer.renderer.shadowMap.enabled = true;
    window.__fps.game.sceneManager.scene.traverse((o) => {
      if (o.isMesh) o.material.needsUpdate = true;
    });
  });
  await page.waitForTimeout(350);

  console.log('\nbias      normalBias   mean    sd    min..max   评价');
  const results = [];
  for (const bias of [-0.0005, -0.001, -0.002, -0.004, -0.008]) {
    for (const nb of [0.02, 0.05, 0.1, 0.2, 0.4]) {
      const r = await setBias(bias, nb);
      // 好结果：sd 小（无 acne 带）且 mean 接近关阴影值（说明没把光整体吃掉）
      const quality = r.sd + Math.abs(r.mean - noShadow.mean) * 0.8;
      results.push({ bias, nb, ...r, quality });
      console.log(
        `${String(bias).padEnd(9)} ${String(nb).padEnd(11)}  ` +
        `${r.mean.toFixed(1).padStart(6)} ${r.sd.toFixed(1).padStart(5)}  ` +
        `[${r.min.toFixed(0)}..${r.max.toFixed(0)}]`.padEnd(12) +
        ` score ${quality.toFixed(1)}`,
      );
    }
  }

  results.sort((a, b) => a.quality - b.quality);
  const best = results[0];
  console.log(
    `\n最佳: bias=${best.bias}  normalBias=${best.nb}  ` +
    `mean ${best.mean.toFixed(1)} (关阴影 ${noShadow.mean.toFixed(1)})  sd ${best.sd.toFixed(1)}`,
  );

  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});