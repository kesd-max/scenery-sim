/**
 * 地被植物浏览器验收。
 *
 * ## 为什么必须有这一步
 *
 * 纯逻辑探针只能证明"撒点合法、数量够"，**证明不了它被画出来了**。
 * 本项目已经有过一次教训：`setWeather` 六档全 PASS，
 * 但全项目无人调用 —— 玩家永远只有阴雨。功能完整 ≠ 功能生效。
 *
 * 地被的失效方式尤其隐蔽：
 * - ShaderMaterial 编译失败 → Three 静默回退默认材质，画面没有草但不报错
 * - `attribute color` 重复声明 → 同上
 * - uv.x 全 0 → 草画出来了但**一动不动**
 * - 忘了 scene.add → 什么都看不到，但所有 getter 都正常
 *
 * 所以这里逐层验：挂载 → 像素 → 运动 → 光照响应。
 *
 * ## 用法
 *   node tools/e2e-groundcover.mjs
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '../.workbuddy/shots');
const URL_BASE = process.env.FPS_URL || 'http://localhost:5173/';

/**
 * 找一台本机可用的 Chrome/Edge。
 *
 * 曾经这里写死 Edge + SwiftShader 软渲染：地被还是轻量 ShaderMaterial 时
 * 软渲染只跑 10~20Hz，勉强够用。地被升级成完整 PBR（真实光照 + 接收阴影）
 * 且树冠开始投深度后，软渲染掉到 ~5.5s/帧 —— 元素级截图等"两帧稳定"
 * 直接超时。与 e2e-shots / e2e-wind 对齐，改走 GPU 无头。
 */
const BROWSERS = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];
const findBrowser = () => {
  for (const b of BROWSERS) if (b && fs.existsSync(b)) return b;
  throw new Error('未找到 Chrome/Edge，可用 CHROME_PATH 环境变量指定');
};

let fail = 0;
const check = (name, ok, detail = '') => {
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? '：' + detail : ''}`);
};
const info = (name, v) => console.log(`  ---   ${name}：${v}`);

if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: findBrowser(),
  args: ['--enable-gpu', '--use-angle=default'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

/** 收集所有 console 报错 —— shader 编译失败只在这里露头 */
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

await page.goto(URL_BASE, { waitUntil: 'networkidle' });
/**
 * 等 `__fps` 出现即可 —— 它在 GameSession.mount() 的 finally 里挂上，
 * 那个时机晚于 sceneManager 构造，所以拿到 __fps 就说明场景已就绪。
 *
 * 不要写成 `window.__fps?.game?.sceneManager`：可选链在 scneneManager
 * 还没赋值时返回 undefined，waitForFunction 会一直等到超时，
 * 而真实原因（挂载失败）被这个笼统的超时信息盖住。
 */
await page.waitForFunction(() => !!window.__fps, null, { timeout: 30000 });
await page.waitForTimeout(800);

/**
 * 等"真的渲染过 N 帧"，而不是等固定毫秒。
 *
 * 无论 GPU 还是软渲染，切档/隐藏物体后要过几帧才落到画面上。
 * 早前用 `waitForTimeout(500)` 读 uniform 时偶发读到上一档的值，
 * 报"暴雨的太阳光弱于晴天 FAIL：晴 2.32 → 雨 2.32"——
 * 产品其实是对的，是取样抢在渲染之前（实测切档后 150ms 才写进 uniform）。
 *
 * 用 rAF 计数才可靠：它和渲染循环同一个节奏，数到就是渲染过。
 */
const waitFrames = async (n = 4) =>
  page.evaluate(
    (count) =>
      new Promise((resolve) => {
        let i = 0;
        const tick = () => {
          if (++i >= count) resolve(null);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    n,
  );

/** 隐藏主菜单蒙版：它会以 40% 暗度叠在画面上，让所有亮度断言失真 */
await page.evaluate(() => {
  for (const el of document.querySelectorAll('body > div, #root > div')) {
    const st = getComputedStyle(el);
    if (st.position === 'fixed' && st.zIndex !== 'auto') el.style.display = 'none';
  }
});

console.log('=== 地被植物验收 ===');

// ---------------- 1. 挂载与数量 ----------------
console.log('\n-- 1. 挂载与数量 --');
const mount = await page.evaluate(() => {
  const sm = window.__fps.game.sceneManager;
  return {
    attached: sm.groundCoverAttached,
    info: sm.groundCoverInfo,
  };
});
info('地被丛数', mount.info.plants);
info('draw call', mount.info.drawCalls);
for (const s of mount.info.slots) info(`  ${s.name}`, s.count);

check('地被根节点已挂进场景', mount.attached);
check('丛数 ≥ 8000（用户要求植被要多）', mount.info.plants >= 8000, `${mount.info.plants}`);
check('draw call ≤ 16（实例化才可能这么低）', mount.info.drawCalls <= 16, `${mount.info.drawCalls}`);
check('六类地被都在', mount.info.slots.length >= 6, `${mount.info.slots.length} 个变体组`);

// ---------------- 2. shader 编译无错 ----------------
console.log('\n-- 2. Shader 编译 --');
/**
 * 只要有 Shader Error 就是失败。
 *
 * 判据不能看"画面里有没有草" —— 编译失败时 Three 会回退到默认材质，
 * 草依然会画出来（一片纯色），看起来"有东西"但完全不对。
 * 只有 console 里的 `THREE.WebGLProgram: Shader Error` 是可靠信号。
 */
const shaderErr = errors.filter(
  (e) => /Shader Error|shader.*compil|ERROR: 0:/i.test(e),
);
check('无 shader 编译错误', shaderErr.length === 0,
  shaderErr.slice(0, 2).map((s) => s.slice(0, 160)).join(' | '));

// ---------------- 3. 像素：地被真的画出来了 ----------------
console.log('\n-- 3. 像素可见性 --');

/**
 * 机位选在出生点附近平视，这里草丛最密（路边 bias 让 6m 内 100% 接受）。
 * 先冻结时钟，保证 A/B 两张图只有"地被可见性"一个变量。
 *
 * 用 `setFreeCamera` 而不是直接改相机：
 * 相机是 private `activeCamera()` 挑出来的（freeCamera ?? 玩家相机 ?? 环绕相机），
 * 从外部拿到的那台不一定是正在渲染的那台 ——
 * 这是 syncSky 踩过的同源坑（两处各算一次必然漂移）。
 */
await page.evaluate(() => {
  window.__fps.freezeClock(12.5);
  window.__fps.setFreeCamera([0, 1.65, 26], [0, 1.4, 8]);
});

const shot = async (name) => {
  const p = path.join(OUT, name);
  await page.locator('canvas').screenshot({ path: p });
  return p;
};

/** 用 sharp 算两块图在近景区域的差异比例 */
const sharp = (await import('sharp')).default;
const diffStats = async (a, b, region) => {
  const ra = await sharp(a).extract(region).raw().toBuffer({ resolveWithObject: true });
  const rb = await sharp(b).extract(region).raw().toBuffer({ resolveWithObject: true });
  const da = ra.data;
  const db = rb.data;
  const ch = ra.info.channels;
  let diff = 0;
  let sumA = 0;
  let sumB = 0;
  const n = ra.info.width * ra.info.height;
  for (let i = 0; i < n; i++) {
    let d = 0;
    for (let c = 0; c < 3; c++) {
      const va = da[i * ch + c];
      const vb = db[i * ch + c];
      d += Math.abs(va - vb);
      sumA += va;
      sumB += vb;
    }
    if (d > 24) diff++;
  }
  return {
    ratio: diff / n,
    meanA: sumA / (n * 3),
    meanB: sumB / (n * 3),
  };
};

/**
 * 近景区域：画面下半部中间。
 * 平视时地面占下半屏，草长在 0~0.9m，正好落在这块。
 */
const NEAR = { left: 320, top: 400, width: 640, height: 280 };

await waitFrames(4);
const withCover = await shot('groundcover-with.png');

await page.evaluate(() => {
  window.__fps.game.sceneManager.scene.getObjectByName('groundcover').visible = false;
});
await waitFrames(4);
const withoutCover = await shot('groundcover-without.png');

await page.evaluate(() => {
  window.__fps.game.sceneManager.scene.getObjectByName('groundcover').visible = true;
});
await waitFrames(4);

const vis = await diffStats(withCover, withoutCover, NEAR);
info('近景像素差异比例', `${(vis.ratio * 100).toFixed(1)}%`);
info('有地被平均亮度', vis.meanA.toFixed(1));
info('无地被平均亮度', vis.meanB.toFixed(1));

/**
 * 阈值 3%：地被是半透明的、细碎的，铺满视野的差异不该低于这个数。
 * 参考值：树的可见性差分约 20~80% 的亮度变化，
 * 草细得多，但密度高，3% 像素明显变化是合理下限。
 */
check('地被在近景真实可见（≥3% 像素差异）', vis.ratio >= 0.03,
  `${(vis.ratio * 100).toFixed(1)}%`);
check('地被让画面变绿/变暗（有实际覆盖）', Math.abs(vis.meanA - vis.meanB) >= 1.5,
  `Δ亮度 ${(vis.meanA - vis.meanB).toFixed(2)}`);

// ---------------- 4. 风摆动 ----------------
console.log('\n-- 4. 风摆动 --');

/**
 * 冻结时钟时草必须**完全静止**（这是 freezeClock 的契约）。
 * 不静止说明 shader 没用 uTime 之外的变量，会导致所有截图差分带上草的噪声。
 */
const frozenA = await shot('groundcover-frozen-a.png');
await waitFrames(8);
const frozenB = await shot('groundcover-frozen-b.png');
const frozenDiff = await diffStats(frozenA, frozenB, NEAR);
info('冻结时两帧差异', `${(frozenDiff.ratio * 100).toFixed(2)}%`);
check('冻结时钟时地被静止（<0.5%）', frozenDiff.ratio < 0.005,
  `${(frozenDiff.ratio * 100).toFixed(2)}%`);

/**
 * 解冻后必须**动起来**。
 *
 * 这是"uv.x 读错通道"那个坑的专用探针：
 * 如果顶点着色器读 color.r（草是 0.02~0.3 的颜色值，t² 后≈0），
 * 草会画出来、颜色也对、但一动不动 —— 零报错。
 * 只有比对"两个不同时间点"才能发现。
 */
await page.evaluate(() => {
  window.__fps.game.freezeClock(null);
});
const t1 = await shot('groundcover-wind-a.png');
await waitFrames(10);
const t2 = await shot('groundcover-wind-b.png');
const windDiff = await diffStats(t1, t2, NEAR);
info('解冻后两帧差异', `${(windDiff.ratio * 100).toFixed(2)}%`);
check('解冻后地被在摆动（≥1% 像素变化）', windDiff.ratio >= 0.01,
  `${(windDiff.ratio * 100).toFixed(2)}%`);

// ---------------- 5. 天气光照响应 ----------------
console.log('\n-- 5. 天气光照响应 --');

/**
 * 地被是自定义 shader，**不接 Three 的光照管线**。
 * 如果忘了把天气参数写进 uniform，草会在暴雨里依然鲜亮 ——
 * 这是自定义材质最常见的遗漏（自写光照 = 自己负责同步）。
 *
 * ## 两段验证，缺一不可
 *
 * 1. **直接读 uniform**：证明数据真的传进去了，不受画面其他因素干扰
 * 2. **比像素亮度**：证明 uniform 真的影响了最终画面
 *    （曾经出现过"uniform 写对了但没用上"的情况：varying 传了却忘了乘）
 *
 * 原先这里用 `stormBreak`（雨后神光）当暗档 —— 那是个错误选择：
 * 它的 sunIntensity 是 4.4，比晴天 4.2 还亮，于是"暴雨更亮"的
 * 荒谬结论反而通过了 `Math.abs(...) >= 3` 的断言。
 * 现在改用 `downpour`（2.2），并断言**方向**而不是绝对值。
 */
await page.evaluate(() => {
  window.__fps.game.freezeClock(12.5);
});

/**
 * 读地被材质的天气通道快照 + 合成环境。
 *
 * 地被已改为标准 PBR 材质：光照（太阳/半球光/阴影）由 Three 统一提供，
 * 材质里只剩植被自身的 uniform（透光太阳色 `uSunColorK`、太阳方向）。
 * "天气只缩放天光不改色相"这类环境不变量依旧成立，只是观测点
 * 从地被私有 uniform 回升到唯一合成源 `sceneManager.envInfo`。
 *
 * 同时断言**所有变体共享一份材质**：天气只有一个数据通道，
 * 若哪天有人按变体拆材质，这里立刻暴露数据可能分裂。
 */
const readUniforms = async () =>
  page.evaluate(() => {
    const sm = window.__fps.game.sceneManager;
    const root = sm.scene.getObjectByName('groundcover');
    let first = null;
    let variants = 0;
    let oneMaterial = true;
    root.traverse((o) => {
      if (!o.isInstancedMesh) return;
      variants++;
      if (first === null) first = o.material;
      else if (o.material !== first) oneMaterial = false;
    });
    const u = first?.userData.plantUniforms ?? null;
    const env = sm.envInfo;
    return {
      variants,
      oneMaterial,
      sunK: u ? [u.uSunColorK.value.x, u.uSunColorK.value.y, u.uSunColorK.value.z] : [0, 0, 0],
      sunDirW: u
        ? [u.uSunDirW.value.x, u.uSunDirW.value.y, u.uSunDirW.value.z]
        : [0, 0, 0],
      env,
    };
  });

const setWeather = async (k) => {
  /**
   * 先校验 key 合法，再落档。
   *
   * ## 为什么要在这里挡一道
   *
   * `Game.setWeather` 对未知 key 只 `console.warn` 然后返回 ——
   * 静默、不报错、不改档。于是脚本后面所有断言都在**上一档**的状态下跑，
   * 产出一堆莫名其妙的 FAIL（本会话就因此误判"晴天地被不比暴雨亮"，
   * 实际是 `'day'` 这个时间 key 被当天气传进来了）。
   *
   * 校验放测试侧而不是产品侧：产品的宽容是有意的
   * （关卡脚本里 forward-compat 的 key 不该让游戏崩），
   * 但**验收脚本必须严格**，否则假 FAIL 会盖掉真问题。
   */
  const valid = await page.evaluate(() => Object.keys(window.__fps.weatherPresets ?? {}));
  if (valid.length && !valid.includes(k)) {
    throw new Error(
      `setWeather('${k}') 不是合法天气档。合法值：${valid.join(' / ')}` +
        (await page.evaluate((key) => !!window.__fps.timePresets?.[key], k)
          ? `\n  '${k}' 是**时间**档，应改用 setTimeOfDay。`
          : ''),
    );
  }
  await page.evaluate((key) => {
    window.__fps.game.setAutoWeather(false);
    window.__fps.game.setWeather(key, true);
  }, k);
  await waitFrames(5);
  await page.waitForTimeout(120);
};

const bightnessOf = async (weatherKey) => {
  await setWeather(weatherKey);
  const p = await shot(`groundcover-w-${weatherKey}.png`);
  const st = await sharp(p).extract(NEAR).stats();
  return st.channels.slice(0, 3).reduce((s, c) => s + c.mean, 0) / 3;
};

await setWeather('clear');
const uDay = await readUniforms();
await setWeather('downpour');
const uRain = await readUniforms();

info('晴天 透光太阳色 uSunColorK', uDay.sunK.map((v) => v.toFixed(3)).join(', '));
info('暴雨 透光太阳色 uSunColorK', uRain.sunK.map((v) => v.toFixed(3)).join(', '));
info('晴天 envInfo.hemiSky', uDay.env.hemiSky.map((v) => v.toFixed(3)).join(', '));
info('暴雨 envInfo.hemiSky', uRain.env.hemiSky.map((v) => v.toFixed(3)).join(', '));

const sum = (a) => a[0] + a[1] + a[2];
check('所有变体共享同一份材质（天气只有一条数据通道）',
  uDay.oneMaterial && uDay.variants >= 2,
  `${uDay.variants} 个变体`);
check('暴雨的太阳透光弱于晴天（uniform 层面）',
  sum(uRain.sunK) < sum(uDay.sunK),
  `晴 ${sum(uDay.sunK).toFixed(2)} → 雨 ${sum(uRain.sunK).toFixed(2)}`);

/**
 * ## 环境光的判据必须跟着拆分一起改
 *
 * 旧断言：「暴雨的环境光弱于晴天」—— 这在**合并表**时代成立，
 * 那时 `hemiSky` 写在天气预设里，阴雨天直接给一个更暗的值。
 *
 * 我先按"拆分后天气完全不该碰环境光"改成了 `===`，结果 FAIL：
 * 晴天 0.361 vs 暴雨 0.434。查下来发现**产品是对的**，
 * 是我的新判据把设计意图否掉了 ——
 *
 *   `ambientBoost` 是天气里一个**有物理依据**的字段：
 *   厚云把直射光散射成无方向的天光，所以阴天的环境光**反而更高**。
 *   这正是"阴天没有影子但整体不暗"的真实成因。
 *   实测比值 0.434 / 0.361 = 1.202，精确等于 downpour 的 ambientBoost 1.2。
 *
 * 所以真正该守的不变量不是"数值不变"，而是**"色相来自时间，量级才允许天气缩放"**：
 *  - 环境光的 r:g:b 比例由时间决定（天光是什么颜色）
 *  - 天气只能整体缩放它（散射增强），不能把它染成另一个色相
 *
 * 若哪天有人给天气塞一套自己的 hemiSky 颜色，下面的色相比对立刻会红。
 */
const hue = (c) => c.map((v) => v / (c[0] + c[1] + c[2]));
const hueDay = hue(uDay.env.hemiSky);
const hueRain = hue(uRain.env.hemiSky);
const hueErr = Math.max(...hueDay.map((v, i) => Math.abs(v - hueRain[i])));
check('环境光的色相只由时间决定（天气不许改天光颜色）',
  hueErr < 0.01,
  `晴 ${hueDay.map((v) => v.toFixed(3)).join(',')} vs 雨 ${hueRain.map((v) => v.toFixed(3)).join(',')} · 偏差 ${hueErr.toFixed(4)}`);

/**
 * 天气对环境光的唯一影响通道是 `ambientBoost`（厚云散射增强）。
 * 断言"量级差 = ambientBoost"比断言"谁大谁小"更精确：
 * 它同时锁住了方向和系数，两个都错才会 FAIL。
 */
const boostRatio = sum(uRain.env.hemiSky) / sum(uDay.env.hemiSky);
check('天气只按 ambientBoost 缩放环境光（厚云把直射光转成天光）',
  Math.abs(boostRatio - 1.2) < 0.02,
  `比值 ${boostRatio.toFixed(3)}，downpour.ambientBoost = 1.2`);

/**
 * 直射光才是天气压暗画面的主通道：暴雨只剩晴天的 35%，
 * 而环境光还涨了 20% —— 两者方向相反，正是真实阴雨的观感。
 * 用 颜色×强度 的总辐照度（比单独看强度更接近旧 uSunColor 的语义）。
 */
const irradiance = (e) => sum(e.sunColor) * e.sunIntensity;
check('直射光被天气大幅压低（这是画面变暗的主通道）',
  irradiance(uRain.env) / irradiance(uDay.env) < 0.4,
  `晴 ${irradiance(uDay.env).toFixed(2)} → 雨 ${irradiance(uRain.env).toFixed(2)}（${(irradiance(uRain.env) / irradiance(uDay.env) * 100).toFixed(0)}%）`);

/**
 * ## 「太阳方向随天气更新」这条断言必须**反转**
 *
 * 这是本次重构最直接的一条：用户原话是"雨这些天气应该和时间分开"。
 * 如果切天气时太阳方向还跟着变，说明拆分没做到 ——
 * 那么"黄昏 + 暴雨"就仍然是换了个档而不是真正的组合。
 *
 * 旧断言写的是 `!==`（要求变），现在是 `===`（要求不变）。
 * 这种"断言方向被产品迭代翻转"的情况必须显式写注释，
 * 否则下一个人看到会以为哪里写反了又改回去。
 */
check('太阳方向不随天气改变（这是"天气与时间分离"的直接证据）',
  uDay.sunDirW.every((v, i) => Math.abs(v - uRain.sunDirW[i]) < 1e-6),
  `${uDay.sunDirW.map((v) => v.toFixed(2)).join(',')} → ${uRain.sunDirW.map((v) => v.toFixed(2)).join(',')}`);

/**
 * 晴天要用 `clear` —— `day` 拆分后是**时间** key，不是天气 key。
 *
 * `setWeather('day', true)` 遇到未知 key 只会 `console.warn` 然后返回，
 * **不报错也不改档**。于是两次 `bightnessOf` 都落在同一档上，
 * 亮度完全相同（61.2 vs 61.2），报「晴天地被比暴雨亮」FAIL ——
 * 看起来像光照坏了，实际是测试参数写错。
 *
 * 这是本项目反复踩的同一类坑：**未知 key 静默失败**。
 * 现在 `settings.ts` 的校验已绑定真实 key 集合，旧存档里的
 * `'day'`/`'dusk'` 会被回退；但直接调 `setWeather` 仍会静默放过，
 * 所以验收脚本里的 key 必须自己写对。
 */
const bright = await bightnessOf('clear');
const rainLum = await bightnessOf('downpour');
info('晴天近景亮度', bright.toFixed(1));
info('暴雨近景亮度', rainLum.toFixed(1));
/**
 * 断"方向"不断绝对值：晴天必须比暴雨亮。
 *
 * 注意暴雨档 exposure 是 1.15（刻意补光，否则雨幕压死画面），
 * 所以两者亮度差不会很大 —— 但方向必须是"晴天更亮"。
 */
check('晴天地被比暴雨亮（画面层面）', bright > rainLum,
  `晴 ${bright.toFixed(1)} vs 雨 ${rainLum.toFixed(1)}`);

// ---------------- 6. 性能 ----------------
console.log('\n-- 6. 渲染成本 --');
const perf = await page.evaluate(async () => {
  const g = window.__fps.game;
  g.setWeather('clear', true);
  const sm = g.sceneManager;
  /// 统计地被的顶点总量：这是"能上量"的真实成本
  let verts = 0;
  let insts = 0;
  const root = sm.scene.getObjectByName('groundcover');
  root.traverse((o) => {
    if (o.isInstancedMesh) {
      verts += o.geometry.getAttribute('position').count * o.count;
      insts += o.count;
    }
  });
  return { verts, insts };
});
info('地被她总量', `${perf.insts} 丛`);
info('实例化后顶点总量', `${(perf.verts / 1000).toFixed(0)}k`);
/**
 * 顶点预算：**210m 场地时代重新标定**。
 *
 * 旧上限 3000k 写于小场地时期（几千丛）。场地扩到 210m 后
 * 丛数涨到 6.8 万，实测 5636k（≈82 顶点/丛）—— 这是"植被要多"
 * 的直接代价，不是几何失控（82/丛对草簇/花簇是正常复杂度）。
 * 桌面 GPU 实测 74fps（无头 GPU），预算按 < 6500k 给 15% 余量：
 * 真正要防的是**单丛顶点数暴涨**或丛数再翻倍，那会先撞这条线。
 */
check('顶点总量 < 6500k（桌面 GPU 实测 5.6M 约 74fps）',
  perf.verts < 6_500_000, `${(perf.verts / 1000).toFixed(0)}k`);

// ---------------- 收尾 ----------------
const realErrors = errors.filter(
  (e) => !/favicon|net::ERR_|AudioContext|Download the React/i.test(e),
);
console.log('\n-- 7. 控制台无异常 --');
check('无未预期的运行时报错', realErrors.length === 0,
  realErrors.slice(0, 3).map((s) => s.slice(0, 140)).join(' | '));

await browser.close();
console.log(`\n截图输出：${OUT}`);
console.log(`地被验收：${fail === 0 ? '全部通过' : `${fail} 项失败`}`);
process.exit(fail === 0 ? 0 : 1);