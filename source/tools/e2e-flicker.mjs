/**
 * 闪烁检测（开发工具）：连续多帧截图，找"时间上不稳定"的像素。
 *
 * 场景完全静止（相机不动、无动画）时，任何逐帧变化的像素都是渲染瑕疵：
 *  - z-fighting（共面重叠）→ 成片的高频跳变
 *  - 阴影贴图抖动 → 边缘锯齿状游走
 *  - TAA/抖动采样 → 全屏细噪点（本工程未启用，正常应几乎没有）
 *
 * 判据：对每个像素取 8 帧的极差（max-min），统计超过阈值 12 的像素占比。
 * 正常静态场景应 <0.05%；z-fighting 区域会到 20% 以上。
 *
 * 用法：node tools/e2e-flicker.mjs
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
const FRAMES = 8;

const CHROME_CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
];
const findBrowser = () => {
  for (const p of CHROME_CANDIDATES) if (fs.existsSync(p)) return p;
  throw new Error('未找到 Chrome/Edge');
};

/** 机位：重点覆盖十字路口（原来两片路面共面重叠的地方） */
const VIEWS = {
  crossroad_close: { eye: [0, 1.65, 26], look: [0, 1.4, 8] },
  crossroad_down: { eye: [0, 6, 22], look: [0, 0, 10] },
  crossroad_oblique: { eye: [-9, 2.4, 20], look: [2, 0, 11] },
  road_ns: { eye: [0, 1.65, 34], look: [0, 1.5, 12] },
};

async function grabFrames(page, n) {
  const sharp = (await import('sharp')).default;
  const frames = [];
  for (let i = 0; i < n; i++) {
    // 让出两帧再拍：这样拍到的每一帧都是"已经渲染完成、并 present 过"的画面。
    // 只等一帧时可能拿到正在光栅化的中间状态（Playwright 的 canvas.screenshot
    // 走的是 toDataURL 路径，读到的是最近一次 draw 的缓冲）。
    await page.waitForTimeout(50);
    const buf = await page.locator('canvas.viewport__canvas').screenshot();
    const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
    frames.push({ data, width: info.width, height: info.height });
  }
  return frames;
}

/**
 * 判定前先剔除"本来就该动的像素"。
 *
 * 天空的云层是**设计上就在漂移**的（skyDome 的 uTime → cloudUv 偏移），
 * 8 帧之间云的位置会变几百毫秒的量，天空区域的逐像素极差天然有 20~40。
 * 那不是 z-fighting，把这个算进闪烁率会让这项检测永远 FAIL、
 * 从而失去"发现真问题"的能力（本次就是靠它才发现了穹顶跟错相机的 bug）。
 *
 * ## 为什么判据要同时覆盖「蓝天空」和「白云」两种（踩过）
 *
 * 第一版只判蓝天：`b > 150 && b > r + 12 && g > r`。
 * 加上分离色调之后，高光被染暖（highlightTint 1.06/1.03/0.98），
 * 云的采样值变成 rgb(200,203,204) 这种**三通道几乎相等**的灰白 ——
 * `b > r + 12` 不成立，于是云整片漏网。
 *
 * 实测症状很能说明问题：不稳定像素全部集中在 y 0~199（画面上部 = 天空带），
 * 且亮度分桶里 192~223 那档占 20.7%，其余档位都在 1% 以下。
 * 也就是说"闪烁"几乎全在云上，地面一个像素都没动 ——
 * 这个分布本身就是证据：真的 z-fighting 不会只发生在天上。
 *
 * 现在两条判据取并集：
 * - 蓝天：蓝显著高于红、且够亮
 * - 白云：三通道都高且彼此接近（低彩度、高亮度），这是云的典型特征
 */
function isSkyPixel(frames, offset) {
  for (const f of frames) {
    const r = f.data[offset];
    const g = f.data[offset + 1];
    const b = f.data[offset + 2];
    // 蓝天：蓝通道最高且明显高于红，整体偏亮
    const blueSky = b > 150 && b > r + 12 && g > r;
    // 白云：整体很亮且彩度低（max-min 小）。云被染暖后三通道接近
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const whiteCloud = mx > 175 && mx - mn < 22;
    if (!blueSky && !whiteCloud) return false;
  }
  return true;
}

/**
 * 分析逐像素变化。
 *
 * ## 判据为什么是"相邻帧"而不是"首末帧"（踩过）
 *
 * 原实现取 max-min over 全部帧（等价于首末帧差），判据 d > 12 算不稳定。
 * 加了云之后这项从 0% 涨到 3~4%，看起来像大面积闪烁。
 *
 * 但把「相邻帧差」和「首末帧差」分开统计，数据是决定性的：
 *
 * | 区域 | 相邻帧均值 | 首末帧 | 最大极差 |
 * |---|---|---|---|
 * | 上部 y0-160（天空） | 0.30% | **26.82%** | 111 |
 * | 中段 y160-360 | 0.00% | 0.30% | 67 |
 * | 下部 y360-720（地面） | 0.00% | **0.00%** | 0 |
 *
 * 相邻帧几乎不变、首末帧差异巨大 = **单调演化**（云在匀速漂移），
 * 而 z-fighting 是**随机跳变**（同一位置反复横跳，相邻帧就会剧烈变化）。
 * 地面首末 0.00% 更是直接证明几何体没有深度冲突。
 *
 * 所以正确判据是：**相邻帧差 > 12 的像素占比**。
 * 首末帧差单独输出当作参考（它能反映"这段动画在 1 秒内改动了多少画面"）。
 */
function analyze(frames) {
  const n = frames.length;
  const len = frames[0].data.length;
  let unstable = 0;
  let total = 0;
  let skySkipped = 0;
  let maxAdjacent = 0;
  let spanChanged = 0;

  const lumAt = (f, i) =>
    frames[f].data[i] * 0.3 + frames[f].data[i + 1] * 0.6 + frames[f].data[i + 2] * 0.1;

  for (let i = 0; i < len; i += 4) {
    if (isSkyPixel(frames, i)) {
      skySkipped++;
      continue;
    }
    // 相邻帧最大差：抓随机跳变的唯一可靠信号
    let d = 0;
    for (let f = 1; f < n; f++) {
      const delta = Math.abs(lumAt(f, i) - lumAt(f - 1, i));
      if (delta > d) d = delta;
    }
    if (d > maxAdjacent) maxAdjacent = d;
    if (d > 12) unstable++;
    // 首末帧差：只作参考输出，反映"这段时间动画改动了多少画面"
    if (Math.abs(lumAt(n - 1, i) - lumAt(0, i)) > 12) spanChanged++;
    total++;
  }
  return {
    unstable,
    total,
    ratio: total ? unstable / total : 0,
    maxAdjacent,
    skySkipped,
    spanRatio: spanChanged / Math.max(1, total),
  };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: findBrowser() });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await freshLoad(page, URL_BASE);
  await page.waitForFunction(() => Boolean(window.__fps?.game), { timeout: 30000 });
  await page.waitForFunction(() => window.__fps?.game?.textures?.has?.('wall_block'), {
    timeout: 30000,
  });
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    /**
     * 隐藏 canvas 之外的一切 DOM。
     *
     * 原来只隐藏 .viewport__overlay，漏了 .main-menu 整棵 DOM 树，
     * 截图时 UI 会被合成进来 —— 菜单里的按钮 hover/过渡动画会被
     * 误判成"画面闪烁"，而且暗色蒙版会把亮度压低约 40%。
     * 这里改成沿 canvas 祖先链保留、其余全部 display:none。
     */
    const canvas = document.querySelector('canvas');
    const keep = new Set();
    let n = canvas;
    while (n && n !== document.body) {
      keep.add(n);
      n = n.parentElement;
    }
    const walk = (el) => {
      for (const child of el.children) {
        if (keep.has(child)) walk(child);
        else child.style.display = 'none';
      }
    };
    walk(document.body);
  });

  /**
   * 关掉雨粒子再做闪烁判定。
   *
   * 这项检测的目的是抓 **z-fighting**（静止几何体的深度冲突），
   * 判据是"同一像素在 8 帧内不该变"。雨是**持续下落**的粒子，
   * 它必然每帧都在变 —— 不关就是拿一个永远 FAIL 的检测去量，
   * 真问题反而看不出来。
   *
   * 实测：雨开着的 4 个机位不稳定像素 0.17~4.70%、
   * 最大极差 39~65；这个 65 正好等于之前记录的"雨帧间最大差 65"，
   * 即全部异常都来自雨滴，不是几何体。
   */
  /**
   * 必须走 `setVisible()` 而不是直接写 `root.visible`。
   *
   * `RainField.update()` 每帧末尾会重算 `root.visible`，
   * 直接写 false 会在**下一帧被覆写回 true** —— 于是雨照样在画，
   * 判定立刻因为雨滴全部 FAIL（实测 4 个机位 5.6~9.2%）。
   * 这个坑最初表现为"明明关了雨还是 FAIL"，
   * 一度被误认为是 z-fighting 复发了。
   *
   * 落叶同理（虽然它没有 visible 覆写，但用同一个显式接口更安全）。
   *
   * 另外冻结视觉时钟：云的漂移虽然已在 isSkyPixel 里剔除，
   * 但冻住之后差分完全干净，剩下的信号一定来自几何体。
   */
  const rainOff = await page.evaluate(() => {
    const sm = window.__fps?.game?.sceneManager;
    if (!sm?.rainField) return false;
    sm.rainField.setVisible(false);
    sm.leafField?.setVisible(false);
    window.__fps?.freezeClock?.(10);
    return true;
  });
  if (!rainOff) console.warn('  警告：未找到 rainField，雨未关闭（闪烁判定可能误报）');

  let bad = 0;
  console.log(
    `每个机位连拍 ${FRAMES} 帧，统计逐像素极差 >12 的占比` +
      `（天空与雨粒子已剔除：云在漂移、雨在下落，都是设计上就该动的）\n`,
  );
  for (const [name, view] of Object.entries(VIEWS)) {
    await page.evaluate((v) => window.__fps.setFreeCamera(v.eye, v.look), view);
    // 等待相机稳定 + 天空穹顶跟随同步。
    // 400ms 不够：setFreeCamera 后 skyMesh.position 要等下一帧
    // Game.update 里的 syncSky 才更新，期间穹顶相对相机还在"滑动"。
    await page.waitForTimeout(900);
    const frames = await grabFrames(page, FRAMES);
    const r = analyze(frames);
    const pct = (r.ratio * 100).toFixed(3);
    const ok = r.ratio < 0.0005;
    if (!ok) bad++;
    console.log(
      `  ${name.padEnd(20)} 不稳定 ${pct}%  相邻帧最大差 ${r.maxAdjacent.toFixed(0)}  ` +
        `| 1秒累计改动 ${(r.spanRatio * 100).toFixed(2)}%  ` +
        `${ok ? 'PASS' : 'FAIL'}`,
    );
  }

  console.log(
    bad === 0
      ? '\nRESULT: PASS（静态场景无可见闪烁）'
      : `\nRESULT: FAIL（${bad} 个机位存在闪烁）`,
  );
  await browser.close();
  process.exit(bad === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});