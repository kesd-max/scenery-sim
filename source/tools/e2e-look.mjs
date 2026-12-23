/**
 * 观感验收（浏览器）：季节 / 黄昏 / 雨天湿地面。
 *
 * ## 为什么单独一个脚本
 *
 * `e2e-shots.mjs` 是"机位目录"（同一个默认环境下的若干视角），
 * 这里验的是**环境组合**：春樱花 / 夏浓绿 / 秋枫红 / 黄昏重色 / 雨天积水。
 * 每一组都要先改设置再 reload（季节与时间走设置持久化，
 * 因为 `window.__fps` 没有暴露 setSeason —— 那属于玩家设置，走 UI 更自然）。
 *
 * ## 判据
 *
 * 画面类的东西只能给人看，但**"有没有生效"是能测的**：
 * - 季节：`sceneManager.seasonInfo` 的树冠/强调/雪量必须是该季节的值；
 * - 湿地面：`wetnessInfo.applied` 在暴雨下必须 = 1、冬天必须 = 0
 *   （雪盖住地面就没有水面）。这一条防的是"着色器改了但没接线"。
 *
 * 用法：
 *   node tools/e2e-look.mjs              # 全部五组
 *   node tools/e2e-look.mjs spring       # 只拍春天
 */
import { chromium } from 'playwright-core';
import { freshLoad } from './e2e-util.mjs';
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
  throw new Error('未找到 Chrome/Edge，请设置 CHROME_PATH');
};

/** 机位：street 看林相与路，grazing 贴地看湿地面反光 */
const VIEWS = {
  street: { eye: [0, 2.1, 30], look: [0, 1.7, -8] },
  grazing: { eye: [0, 1.25, 24], look: [0, 0.45, 2] },
};

/** 一组观感：设置补丁 + 期望值 */
const LOOKS = {
  spring: {
    desc: '春：嫩绿 + 樱花树 + 野花',
    settings: { seasonKey: 'spring', leafStyle: 'sakura', weatherKey: 'clear', timeKey: 'day' },
    views: ['street'],
  },
  summer: {
    desc: '夏：深绿浓荫（颜色更杂）',
    settings: { seasonKey: 'summer', leafStyle: 'none', weatherKey: 'clear', timeKey: 'day' },
    views: ['street'],
  },
  autumn: {
    desc: '秋：金黄 + 红枫',
    settings: { seasonKey: 'autumn', leafStyle: 'autumn', weatherKey: 'clear', timeKey: 'day' },
    views: ['street'],
  },
  dusk: {
    desc: '黄昏：重色（更高饱和度 + 更浓橙）',
    settings: { seasonKey: 'autumn', leafStyle: 'autumn', weatherKey: 'clear', timeKey: 'dusk' },
    views: ['street', 'grazing'],
  },
  wet: {
    desc: '雨天：地面湿滑 + 积水反光',
    settings: { seasonKey: 'autumn', leafStyle: 'autumn', weatherKey: 'downpour', timeKey: 'day' },
    views: ['street', 'grazing'],
  },
  winter: {
    desc: '冬：雪盖地面 —— 同时验证"有雪就没有积水"',
    settings: { seasonKey: 'winter', leafStyle: 'snow', weatherKey: 'downpour', timeKey: 'day' },
    views: ['street'],
  },
};

let fail = 0;
const check = (name, ok, detail = '') => {
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? '：' + detail : ''}`);
};

async function hideUI(page) {
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const keep = new Set();
    let node = canvas;
    while (node && node !== document.body) {
      keep.add(node);
      node = node.parentElement;
    }
    const walk = (el) => {
      for (const child of el.children) {
        if (keep.has(child)) walk(child);
        else child.style.display = 'none';
      }
    };
    walk(document.body);
  });
}

async function main() {
  const only = process.argv[2];
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? findBrowser(),
    args: ['--enable-gpu', '--use-angle=default'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));

  await freshLoad(page, URL_BASE);

  const names = only ? [only] : Object.keys(LOOKS);
  for (const name of names) {
    const look = LOOKS[name];
    if (!look) {
      console.warn(`未知观感 ${name}`);
      continue;
    }
    /// 每次都用完整设置对象（缺字段会回退默认值，导致上一组的残留）
    await page.evaluate((settings) => {
      window.localStorage.setItem('scenery.settings.v1', JSON.stringify({
        autoWeather: false,
        autoTime: false,
        volume: 0.6,
        ...settings,
      }));
    }, look.settings);
    await page.reload({ waitUntil: 'networkidle' });

    await page.waitForFunction(() => Boolean(window.__fps?.game), { timeout: 30000 });
    await page.waitForFunction(() => window.__fps?.game?.textures?.has?.('wall_block'), { timeout: 30000 });
    await page.waitForFunction(() => Boolean(window.__fps?.game?.sceneManager?.scene?.environment), {
      timeout: 30000,
    });
    await page.waitForTimeout(700);
    await hideUI(page);

    /// 引擎状态（不是看像素猜）
    const state = await page.evaluate(() => {
      const sm = window.__fps.game.sceneManager;
      return {
        season: sm.seasonInfo,
        wet: sm.wetnessInfo,
        weather: sm.currentWeather.label,
        leafStyle: sm.leafField?.info?.style ?? null,
      };
    });

    for (const view of look.views) {
      await page.evaluate((v) => window.__fps.setFreeCamera(v.eye, v.look), VIEWS[view]);
      await page.waitForTimeout(420);
      const file = path.join(OUT, `shot-look-${name}-${view}.png`);
      await page.screenshot({ path: file });
      console.log(`  ${name}/${view}  -> ${path.relative(ROOT, file)}`);
    }

    /// 断言：季节通道与湿地通道真的到了引擎里
    const s = state.season;
    const tag = `[${name}]`;
    if (look.settings.seasonKey === 'spring') {
      check(`${tag} 树种强调 = 樱花（有颜色且红>绿）`, Boolean(s.accent?.color) && s.accent.color[0] > s.accent.color[1],
        JSON.stringify(s.accent));
      check(`${tag} 飘落物是樱花`, state.leafStyle === 'sakura', String(state.leafStyle));
    }
    if (look.settings.seasonKey === 'autumn') {
      check(`${tag} 树种强调 = 枫（红远高于绿）`, Boolean(s.accent?.color) && s.accent.color[0] > s.accent.color[1] * 3,
        JSON.stringify(s.accent));
    }
    if (look.settings.seasonKey === 'summer') {
      check(`${tag} 夏天没有强调树`, !s.accent?.color, JSON.stringify(s.accent));
    }
    if (name === 'wet') {
      check(`${tag} 湿润度已生效（applied = 1）`, Math.abs(state.wet.applied - 1) < 1e-6, JSON.stringify(state.wet));
    }
    if (name === 'winter') {
      /**
       * 雪盖住地面时**不能**有积水。
       *
       * 这是"冬天没有反光"的唯一判据：`applied = 天气湿 × (1 - 雪覆盖)`，
       * 暴雪季的 snowCover = 1 → applied 必然 0。若哪天有人给冬天
       * 单独写了 wetness 而忘了乘雪量，这里会立刻红。
       */
      check(`${tag} 雪盖地面 → 无积水（applied = 0）`, state.wet.applied === 0, JSON.stringify(state.wet));
    }
    if (name === 'dusk') {
      check(`${tag} 天气是晴（只看黄昏本身）`, state.weather.includes('晴'), state.weather);
    }
    console.log(`  ${name} 环境：${state.weather}  湿 ${state.wet.applied.toFixed(2)}`);
  }

  if (errors.length) {
    console.log(`\n控制台错误 ${errors.length} 条：`);
    for (const e of errors.slice(0, 8)) console.log(`  ${e}`);
  } else {
    console.log('\n控制台无错误');
  }

  console.log('');
  console.log(fail === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${fail} 项)`);
  await browser.close();
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
