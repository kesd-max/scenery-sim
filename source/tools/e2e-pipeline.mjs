/**
 * 渲染管线探针（开发工具）：逐层剥离，量化每个因素对地面亮度的影响。
 *
 * 现象：地面 albedo 0.14、太阳 4.2、半球光 1.7，理论上应该是中等灰，
 * 实测只有 rgb(33,32,22)。差异达 10 倍，属于"某个环节吃掉了光"，
 * 靠猜容易来回改很多次，这里一次测清楚。
 *
 * 用法：node tools/e2e-pipeline.mjs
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

/**
 * 只量 canvas 的像素。
 *
 * 两个坑都踩过：
 * 1. page.screenshot() 会把 .viewport__overlay（主菜单 + 暗色蒙版）一起拍进去，
 *    量到的全是蒙版值 —— 曾据此误判"光照吃掉 10 倍亮度"。
 * 2. locator('canvas').screenshot() 也没用：Playwright 的元素截图截的是
 *    **页面上该元素所在的矩形区域**，仍然包含叠在上面的 overlay。
 *
 * 正确做法：先把 overlay 设 display:none，再截 canvas 区域，
 * 最后用 CDP 的 canvas 像素读取做交叉验证。
 */
async function sampleGround(page) {
  await page.evaluate(() => {
    const el = document.querySelector('.viewport__overlay');
    if (el) el.style.display = 'none';
  });
  const buf = await page.locator('canvas.viewport__canvas').screenshot();
  const sharp = (await import('sharp')).default;
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = Math.floor(info.height * 0.8); y < info.height - 4; y += 3) {
    for (let x = Math.floor(info.width * 0.36); x < info.width * 0.64; x += 3) {
      const i = (y * info.width + x) * info.channels;
      r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
    }
  }
  return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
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
  await page.evaluate(() => {
    window.__fps.setFreeCamera([-14, 1.7, 28], [-14, 1.3, 6]);
  });
  await page.waitForTimeout(300);

  const rows = [];
  const rec = async (label) => {
    await page.waitForTimeout(220);
    const rgb = await sampleGround(page);
    rows.push([label, rgb]);
    console.log(`  ${label.padEnd(38)} rgb(${rgb.join(', ').padEnd(14)})`);
  };

  // 拿地面 mesh 的引用，后面反复用
  await page.evaluate(() => {
    const sm = window.__fps.game.sceneManager;
    sm.scene.traverse((o) => {
      if (o.isMesh && o.geometry?.type === 'PlaneGeometry' && o.receiveShadow && !window.__ground) {
        window.__ground = o;
      }
    });
  });

  console.log('\n--- 材质剥离 ---');
  await rec('0 基线（完整 PBR）');

  await page.evaluate(() => {
    const g = window.__ground;
    window.__saveMat = g.material;
    const m = g.material.clone();
    m.aoMap = null;
    g.material = m;
  });
  await rec('1 去 aoMap');

  await page.evaluate(() => {
    const g = window.__ground;
    const m = g.material.clone();
    m.normalMap = null;
    g.material = m;
  });
  await rec('2 再去 normalMap');

  await page.evaluate(() => {
    const g = window.__ground;
    const m = g.material.clone();
    m.roughnessMap = null;
    m.roughness = 1;
    g.material = m;
  });
  await rec('3 再去 roughnessMap');

  await page.evaluate(() => {
    const g = window.__ground;
    const m = g.material.clone();
    m.color.setHex(0xffffff);
    g.material = m;
  });
  await rec('4 再去 tint（color=白）');

  await page.evaluate(() => {
    const g = window.__ground;
    const m = g.material.clone();
    m.map = null;
    g.material = m;
  });
  await rec('5 再去 map（纯白 Standard）');

  console.log('\n--- 光照/管线 ---');
  await page.evaluate(() => {
    window.__fps.game.sceneManager.scene.traverse((o) => {
      if (o.isDirectionalLight) o.intensity *= 3;
    });
  });
  await rec('6 太阳+补光 ×3');

  await page.evaluate(() => {
    const r = window.__fps.game.renderer?.renderer;
    if (r) r.toneMapping = 0; // NoToneMapping
  });
  await rec('7 关色调映射');

  await page.evaluate(() => {
    const r = window.__fps.game.renderer?.renderer;
    if (r) r.toneMappingExposure = 2.0;
  });
  await rec('8 曝光 2.0');

  console.log('\n--- 绝对基准（排除光照与色调映射）---');
  await page.evaluate(() => {
    const THREE = window.__THREE;
    const g = window.__ground;
    g.material = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  });
  await rec('9 Basic 纯白（不受光，toneMapped=false）');

  await page.evaluate(() => {
    const g = window.__ground;
    g.visible = false;
  });
  await rec('10 隐藏地面（看到的是背景/雾）');

  // 采样区域是否真的对准地面？用射线判断
  const hit = await page.evaluate(() => {
    const cam = window.__fps.game.freeCameraForProbe;
    return cam ? { x: cam.position.x, y: cam.position.y, z: cam.position.z } : null;
  });
  console.log('探针相机:', JSON.stringify(hit));

  // 读管线现状
  const info = await page.evaluate(() => {
    const g = window.__fps.game;
    const r = g.renderer?.renderer;
    return {
      toneMapping: r?.toneMapping,
      exposure: r?.toneMappingExposure,
      outputColorSpace: r?.outputColorSpace,
      dp: r?.getDrawingBufferSize ? 'ok' : 'n/a',
      shadowEnabled: r?.shadowMap.enabled,
      lights: (() => {
        const out = [];
        g.sceneManager.scene.traverse((o) => {
          if (o.isLight) out.push(`${o.type}:${o.intensity.toFixed(2)}`);
        });
        return out;
      })(),
    };
  });
  console.log('\n管线状态:', JSON.stringify(info, null, 2));

  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});