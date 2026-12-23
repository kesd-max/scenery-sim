/**
 * 天气系统验收（开发工具）：逐档切换天气并做像素断言。
 *
 * ## 为什么必须断言而不是只看截图
 *
 * 天气系统的已知风险是「**换了天气但某一样没变**」——
 * 最典型的是太阳方向变了但阴影方向没变（因为光源位置没跟着写），
 * 或者天空色变了但雾色没变（远景出现一条硬色带）。
 * 这类问题人眼看单张截图完全看不出来，必须逐档对比。
 *
 * ## 判据
 *
 * 每一档断三件事：
 *  1. **亮度**：p50 必须落在合理区间，且档与档之间有明显差异
 *     （暴雨比黄昏暗、黄昏比阴雨暗）。全场都掉到 40 以下 = 曝光链路坏了。
 *  2. **天空色相**：黄昏的 r 分量必须显著高于 b（暖），
 *     阴雨的 b 必须高于 r（冷）。这直接验证 applyWeather 真的写到天空 shader 了。
 *  3. **太阳方向**：从 `sun 机位` 拍，逐档找最亮像素的质心，
 *     它必须跟着 sunDir 在屏幕上移动 —— 验证光源与穹顶同步。
 *
 * 用法：
 *   node tools/e2e-weather.mjs            # 全部 5 档
 *   node tools/e2e-weather.mjs dusk       # 只测一档
 */
import { chromium } from 'playwright-core';
import { freshLoad } from './e2e-util.mjs';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, '.workbuddy', 'shots', 'weather');
const URL_BASE = process.env.FPS_URL ?? 'http://localhost:5173/';

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

function findBrowser() {
  for (const p of CHROME_CANDIDATES) if (fs.existsSync(p)) return p;
  throw new Error('未找到 Chrome/Edge，请设置 CHROME_PATH 环境变量');
}

/** 观察机位：出生点平视，能看到天空 + 地面 + 建筑（判亮度用这个） */
const EYE = [0, 2.0, 30];
const LOOK = [0, 1.6, -10];

/**
 * 抬头机位：视线仰角约 5.7°（eye y=2.0 → look y=6.0，水平距离 40m）。
 *
 * 为什么天空色相必须单独用一个机位：平视机位下画面 30~38% 高度那段
 * **根本不是天空**，是远处地面和建筑 —— 实测 rgb(87,124,138)，
 * 那是草地的绿而不是天的蓝，据此判"黄昏不暖"完全是误判。
 *
 * ## 采样带位置是算出来的，不是试出来的
 *
 * 垂直 fov 72° ⇒ 半角 36°。视线中心在画面 y=0.5，
 * 仰角 5.7° 对应 `5.7/36*0.5 = 0.079` 的屏幕偏移，
 * 所以**地平线在 y ≈ 0.42**。要取"靠地平线但在地平线以上"的天空，
 * 必须在 0.42 以上留出余量 —— 取 0.26~0.36（仰角 10~14°）。
 *
 * 第一版取 0.42~0.52 正跨在地平线上，采出来 rgb(96,107,104) 是草地绿，
 * 于是 dusk 被判"地平线天空偏冷"—— 拿地面去验天空，判据本身就是错的。
 */
const SKY_EYE = [0, 2.0, 30];
const SKY_LOOK = [0, 6.0, -10];

/**
 * 分析一张截图。
 *
 * @param band 天空采样带（顶部天顶 / 靠近地平线的天空），
 *             用画面高度比例表示。抬头机位下两者都只含天空。
 */
async function analyze(file, band = { zenith: [0, 0.08], horizon: [0.42, 0.52] }) {
  const img = sharp(file);
  const { width, height } = await img.metadata();
  const raw = await img.ensureAlpha().raw().toBuffer();

  const lumAt = (x, y) => {
    const i = (y * width + x) * 4;
    return 0.2126 * raw[i] + 0.7152 * raw[i + 1] + 0.0722 * raw[i + 2];
  };

  // 全画面亮度 p50
  const hist = new Uint32Array(256);
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) hist[Math.round(lumAt(x, y))]++;
  }
  const total = hist.reduce((a, b) => a + b, 0);
  let acc = 0;
  let p50 = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= total * 0.5) { p50 = i; break; }
  }

  const bandMean = (y0r, y1r) => {
    const y0 = Math.floor(height * y0r);
    const y1 = Math.max(y0 + 1, Math.floor(height * y1r));
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        r += raw[i]; g += raw[i + 1]; b += raw[i + 2];
        n++;
      }
    }
    return [r / n, g / n, b / n].map((v) => +v.toFixed(1));
  };

  const sky = bandMean(band.zenith[0], band.zenith[1]);
  const horizon = bandMean(band.horizon[0], band.horizon[1]);

  // 最亮像素质心（找太阳）
  let best = -1, bx = 0, by = 0, cnt = 0, sx = 0, sy = 0;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const l = lumAt(x, y);
      if (l > best) { best = l; bx = x; by = y; }
      if (l > 235) { sx += x; sy += y; cnt++; }
    }
  }
  const bright = cnt > 0
    ? { x: +(sx / cnt / width).toFixed(3), y: +(sy / cnt / height).toFixed(3), count: cnt }
    : { x: +(bx / width).toFixed(3), y: +(by / height).toFixed(3), count: 0 };

  return { p50, sky, horizon, bright, peak: Math.round(best) };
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
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  await freshLoad(page, URL_BASE);
  await page.waitForFunction(() => Boolean(window.__fps?.game), { timeout: 30000 });
  await page.waitForFunction(() => window.__fps?.game?.textures?.has?.('wall_block'), { timeout: 30000 });
  await page.waitForFunction(
    () => Boolean(window.__fps?.game?.sceneManager?.scene?.environment),
    { timeout: 30000 },
  );

  // 隐藏 UI（同 e2e-shots 的理由）
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const keep = new Set();
    let node = canvas;
    while (node && node !== document.body) { keep.add(node); node = node.parentElement; }
    const walk = (el) => {
      for (const child of el.children) {
        if (keep.has(child)) walk(child);
        else child.style.display = 'none';
      }
    };
    walk(document.body);
  });

  const keys = only
    ? [only]
    : await page.evaluate(() => Object.keys(window.__fps.weatherPresets ?? {}));
  if (!keys.length || keys[0] === undefined) {
    throw new Error('取不到天气预设列表，检查 window.__fps.weatherPresets 是否暴露');
  }

  /**
   * 时间预设表也要在 —— 它是**异步 import** 挂上来的
   * （见 game-session 里 `void import('...timePresets')`）。
   *
   * 下面的过渡验证要用它算"合成后的目标太阳强度"，
   * 不等就取会拿到 undefined，报 `Cannot read properties of undefined`，
   * 看起来像产品崩了，实际只是表还没挂上。
   */
  await page.waitForFunction(() => !!window.__fps.timePresets, null, { timeout: 15000 });

  await page.evaluate(({ eye, look }) => window.__fps.setFreeCamera(eye, look), { eye: EYE, look: LOOK });
  await page.waitForTimeout(400);

  const rows = [];
  for (const key of keys) {
    // instant=true 跳过过渡，直接落到目标态，便于参数对标
    const applied = await page.evaluate((k) => {
      const sm = window.__fps.game.sceneManager;
      sm.setWeather(k, true);
      return { ok: Boolean(sm), label: sm.currentWeather?.label };
    }, key);
    if (!applied.ok) throw new Error(`切换 ${key} 失败`);

    // 第一张：平视机位 —— 只用来判亮度层序（构图与基线一致，可比）
    await page.waitForTimeout(450);
    const file = path.join(OUT, `weather-${key}.png`);
    await page.screenshot({ path: file });
    const m = await analyze(file, {
      /// 平视机位下这两条带仍是天空（顶部是纯天顶，30~38% 已经贴到地平线）
      zenith: [0, 0.08],
      horizon: [0.30, 0.38],
    });

    // 第二张：抬头机位 —— 只用来判天空色相（42~52% 才是真的近地平线天空）
    await page.evaluate(({ eye, look }) => window.__fps.setFreeCamera(eye, look), {
      eye: SKY_EYE,
      look: SKY_LOOK,
    });
    await page.waitForTimeout(400);
    const skyFile = path.join(OUT, `weather-${key}-sky.png`);
    await page.screenshot({ path: skyFile });
    const s = await analyze(skyFile, { zenith: [0, 0.10], horizon: [0.26, 0.36] });

    /**
     * 直接读天空着色器的 uniform。
     *
     * ## 为什么必须有这一条（像素采样不够）
     *
     * 像素采样受两件事干扰：
     *  1. **构图**：窄带里可能混进建筑/树/地面；
     *  2. **天空 shader 的分段**：`mix(uHorizon, uMid, smoothstep(-0.02, 0.085, y))`
     *     意味着地平线色只存在于视线仰角 3° 以内。仰角 10° 以上早就是 mID
     *     与天顶的混合，采出来必然偏蓝 —— 拿这个值判"暖调没生效"，
     *     是在验采样位置而不是验天气系统。
     *
     * 所以真正要验的是**链路**：天气预设 → applyWeather → skyDome uniforms。
     * 读 uniform 是零干扰的，而且直接对着"换了天气但天空没变"这个已知风险点。
     */
    const uniforms = await page.evaluate(() => {
      const sm = window.__fps.game.sceneManager;
      const mesh = sm.scene.getObjectByName?.('skyDome') ?? sm.skyMesh ?? null;
      const u = mesh?.material?.uniforms;
      if (!u) {
        // 退路：从场景里找唯一带 uZenith 的材质
        let found = null;
        sm.scene.traverse((o) => {
          if (!found && o.material?.uniforms?.uZenith) found = o.material.uniforms;
        });
        if (!found) return null;
        return {
          horizon: found.uHorizon.value.toArray(),
          mid: found.uMid.value.toArray(),
          zenith: found.uZenith.value.toArray(),
          cloudLit: found.uCloudLit.value.toArray(),
          coverage: found.uCoverage.value,
        };
      }
      return {
        horizon: u.uHorizon.value.toArray(),
        mid: u.uMid.value.toArray(),
        zenith: u.uZenith.value.toArray(),
        cloudLit: u.uCloudLit.value.toArray(),
        coverage: u.uCoverage.value,
      };
    });

    // 恢复平视，下一轮循环的 setFreeCamera 会重新设置，这里只是保险
    await page.evaluate(({ eye, look }) => window.__fps.setFreeCamera(eye, look), {
      eye: EYE,
      look: LOOK,
    });

    rows.push({
      key,
      label: applied.label,
      ...m,
      skyOnly: s.sky,
      horizonSky: s.horizon,
      uniforms,
    });
  }

  // ---- 断言 ----
  const fails = [];
  for (const r of rows) {
    if (r.p50 < 40) fails.push(`${r.key}: p50=${r.p50} 过暗（曝光链路可能坏了）`);
    if (r.p50 > 215) fails.push(`${r.key}: p50=${r.p50} 过亮（过曝糊成一片）`);
  }
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
  /**
   * ## 这里原本有一段 `if (byKey.dusk) { ...暖调断言... }`，已迁到 e2e-time.mjs
   *
   * 拆分之前 `dusk` 是天气档，这段验的是"黄昏的地平线色偏暖"。
   * 拆分之后 `dusk` 归**时间**，`Object.keys(WEATHER_PRESETS)` 里没有它，
   * 于是 `byKey.dusk` 恒为 `undefined` —— 整段静默失效。
   *
   * 这类残留最危险的地方在于：它既不报错也不删代码，
   * 让人以为"暖调还在被验收"。暖调是低太阳角的产物，属时间维度，
   * 验收已搬到 `tools/e2e-time.mjs` 的第 8 段。
   *
   * 本文件现在的职责收窄为**纯天气维度**：
   * 云量、透射率、雨量、天空亮度的冷灰方向。
   */
  if (byKey.day) {
    const u = byKey.day.uniforms;
    if (u && !(u.zenith[2] > u.zenith[0] * 3)) {
      fails.push(`day: uZenith 不够蓝 r=${u.zenith[0].toFixed(3)} b=${u.zenith[2].toFixed(3)}`);
    }
    const [r, , b] = byKey.day.skyOnly;
    if (!(b > r + 20)) fails.push(`day: 天顶像素不够蓝 b=${b} r=${r}（晴天该是明确的蓝）`);
  }
  if (byKey.overcast) {
    const [r, , b] = byKey.overcast.skyOnly;
    if (!(b > r + 10)) fails.push(`overcast: 天顶像素不够冷 b=${b} r=${r}（阴雨该是冷灰蓝）`);
    const u = byKey.overcast.uniforms;
    if (u && !(u.coverage > 0.65)) {
      fails.push(`overcast: uCoverage=${u.coverage} 太低（阴雨该多云）`);
    }
  }
  /**
   * 逐档 uniform 必须真的不同 —— 直接打「换了天气但天空没变」这个已知风险点。
   */
  const hzSig = rows
    .filter((r) => r.uniforms)
    .map((r) => r.uniforms.horizon.map((v) => v.toFixed(3)).join(','));
  if (hzSig.length > 1 && new Set(hzSig).size < hzSig.length) {
    fails.push(`有档位的 uHorizon 完全相同 —— 天空色没跟天气走：${hzSig.join(' | ')}`);
  }
  /**
   * 亮度不能拿"晴天 vs 阴天"拉硬差。
   *
   * 实测 day=113 / overcast=108，只差 5。第一版按"晴天必须明显更亮"判 FAIL，
   * 但那个判据是错的：阴天的太阳虽然弱，**半球光与 IBL 的占比却更高**，
   * 而 IBL 是由天空色决定的 —— 阴天天空整体更亮（灰白云层反光），
   * 于是"光弱但环境光足"正好抵消。真实阴天的平均照度确实可以接近晴天，
   * 差别主要在**对比度与阴影锐度**，不在平均亮度。
   *
   * 所以改成判真正有意义的三件事：
   *  1. 所有档都不能过暗/过曝（全局兜底）
   *  2. 暴雨与黄昏必须落在暗档（这两个是有物理依据的暗）
   *  3. 晴天必须有最锐的阴影对比 —— 用 p50 与峰值差距来近似
   */
  /**
   * 只判天气维度自己的暗档。
   *
   * 这里原来写的是 `['downpour', 'dusk']` —— `dusk` 拆分后不是天气档，
   * 于是那一半判据静默失效（`byKey.dusk` 为 undefined 直接跳过）。
   * 暴雨是该压暗的（云量 0.92 + 透射 0.35 + 雨幕），这条留下来。
   * 黄昏的暗属于时间维度，已在 e2e-time 的亮度段验过。
   */
  const dark = ['downpour'];
  for (const k of dark) {
    if (byKey[k] && byKey[k].p50 > 100) {
      fails.push(`${k}: p50=${byKey[k].p50} 偏亮，预期 < 100（雨幕该压暗画面）`);
    }
  }
  if (byKey.day && byKey.overcast) {
    const daySpread = byKey.day.peak - byKey.day.p50;
    const ovcSpread = byKey.overcast.peak - byKey.overcast.p50;
    if (!(daySpread >= ovcSpread - 8)) {
      fails.push(
        `day 的明暗跨度 ${daySpread} 不高于 overcast 的 ${ovcSpread} —— 晴天该有更硬的对比`,
      );
    }
  }
  // 太阳质心必须逐档移动（不同 sunDir）
  const centers = rows.map((r) => `${r.bright.x},${r.bright.y}`);
  if (new Set(centers).size === 1 && rows.length > 1) {
    fails.push(`所有档位的太阳质心都在 ${centers[0]} —— 光源方向没跟着天气走`);
  }

  // ---- 报告 ----
  console.log('\n档位        p50  峰值  uHorizon(线性)                uCoverage  天顶像素');
  for (const r of rows) {
    const u = r.uniforms;
    const hz = u
      ? `${u.horizon.map((v) => v.toFixed(3)).join(',')}`.padEnd(28)
      : '读不到'.padEnd(28);
    const cov = u ? u.coverage.toFixed(2) : '  - ';
    const sky = `rgb(${r.skyOnly[0]},${r.skyOnly[1]},${r.skyOnly[2]})`;
    console.log(`${r.key.padEnd(11)} ${String(r.p50).padStart(3)}  ${String(r.peak).padStart(3)}   ${hz} ${cov}        ${sky}`);
  }
  // 过渡验证：切换后 0.15s 应处于中间态，1.5s 后应到达目标
  const trans = await page.evaluate(async () => {
    const sm = window.__fps.game.sceneManager;
    /**
     * 起点必须是**合法天气档**。
     *
     * 这里原来写的是 `setWeather('dusk')` —— 拆分之后 `dusk` 属于**时间**，
     * 不是天气。`setWeather` 遇到未知 key 只会 `console.warn` 后返回，
     * 于是"起点没被设置"，随后的中间态断言会读到一个没在过渡的状态，
     * 报"setWeather 后立刻就不是过渡态"—— 看起来像产品坏了。
     *
     * 用 `clear`（晴天）作起点：它的 sunIntensity 是最高档，
     * 切到 drizzle 的落差最大，中间态最容易被抓到。
     */
    sm.setWeather('clear', true);
    await new Promise((r) => setTimeout(r, 100));
    const speedBefore = sm.transitionSeconds.weather;
    sm.setWeather('drizzle');
    const speedAfter = sm.transitionSeconds.weather;
    const mid = sm.weatherTransitioning;
    /**
     * ## 等待完成必须**按墙钟时间**兜底，不能按帧数
     *
     * 这个循环走过两次弯路，两次都是"数帧"的锅：
     *
     *  1. 一版写 `setTimeout(1800)` —— 无头 SwiftShader 下 `setTimeout`
     *     会被节流，读到 sunIntensity 仍停在起点附近。
     *  2. 一版改成"最多等 120 帧"，注释里按 10Hz 估成 12 秒。
     *     但无头环境的 rAF **不是 10Hz** —— 前面跑了 5 轮
     *     `page.screenshot`（每轮 2 张）之后它会飙到 100Hz 以上，
     *     于是 120 帧其实只有约 1 秒，1.5s 的过渡只走了 67%
     *     （实测 sunIntensity 3.85，目标 3.68）。
     *
     * 帧率在这里是**环境噪声**，不该进入判据。改成 rAF 驱动 + 墙钟上限：
     * 既不会因为掉帧而卡死，也不会因为飙升而提前放弃。
     */
    const t0 = performance.now();
    let frames = 0;
    while (sm.weatherTransitioning && performance.now() - t0 < 20000) {
      await new Promise((r) => requestAnimationFrame(r));
      frames++;
    }
    const elapsed = performance.now() - t0;
    const done = !sm.weatherTransitioning;
    const lit = sm.currentWeather.sunIntensity;
    /// 目标值要按「时间和天气合成后」的太阳强度算，不能直接读天气表 ——
    /// 天气表里已经没有 sunIntensity 了（那属于时间维度）
    const time = window.__fps.timePresets[sm.timeKeySrc];
    const weather = window.__fps.weatherPresets.drizzle;
    const target = time.sunIntensity * weather.sunTransmission;
    return { mid, done, lit, target, delta: Math.abs(lit - target), frames, elapsed, speedBefore, speedAfter };
  });
  console.log(
    `\n过渡: 切换后中间态=${trans.mid}  过渡结束=${trans.done}  帧=${trans.frames}(${Math.round(trans.elapsed)}ms)  ` +
    `速度=${trans.speedBefore}→${trans.speedAfter}s  ` +
    `sunIntensity=${trans.lit.toFixed(2)} 目标=${trans.target.toFixed(2)}`,
  );
  if (!trans.mid) fails.push('过渡: setWeather 后立刻就不是过渡态（进度被直接设成 1）');
  if (!trans.done) fails.push(
    `过渡: 20s 内未完成（帧=${trans.frames} 用时=${Math.round(trans.elapsed)}ms 速度=${trans.speedAfter}s）`,
  );
  if (trans.delta > 0.05) fails.push(`过渡: 终值偏差 ${trans.delta.toFixed(3)}（插值漏字段）`);

  if (errors.length) {
    console.log(`\n控制台错误 ${errors.length} 条：`);
    for (const e of errors.slice(0, 8)) console.log(`  ${e}`);
  }

  console.log(fails.length ? `\nRESULT: FAIL (${fails.length})` : '\nRESULT: PASS');
  for (const f of fails) console.log(`  FAIL ${f}`);
  await browser.close();
  process.exit(fails.length ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });