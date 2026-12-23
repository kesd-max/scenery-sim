/**
 * 诊断工具运行器（开发工具，不打包进游戏）。
 *
 * ── 无需浏览器的纯逻辑工具（快，改代码后随手跑）──
 *   node tools/run.mjs layout     # 布局校验：建筑/掩体不压路、出生通道通畅、多门、路面分段
 *   node tools/run.mjs regress    # 运动回归（跳跃/撞墙/贴墙/站定）
 *   node tools/run.mjs stutter    # 各帧率平滑度
 *   node tools/run.mjs substep    # 各帧率移动距离一致性
 *   node tools/run.mjs step       # 上台阶专项
 *   node tools/run.mjs perf       # 物理每帧耗时
 *   node tools/run.mjs corridor   # 出生通道通畅性
 *   node tools/run.mjs variants   # 控制器参数寻优
 *   node tools/run.mjs spike      # 耗时尖峰分布
 *   node tools/run.mjs fast       # 以上全部（不含浏览器工具）
 *
 * ── 需要浏览器的验收工具（看画面 / 听不到的音频）──
 *   node tools/e2e-shots.mjs      # 各机位截图
 *   node tools/e2e-flicker.mjs    # 闪烁检测（连拍比对逐像素极差）
 *   node tools/e2e-pipeline.mjs   # 渲染管线逐层剥离（地面偏暗时用）
 *   node tools/e2e-shadow.mjs     # 阴影开关对比
 *   node tools/e2e-bias.mjs       # 阴影偏移扫描
 *   node tools/e2e-lumimap.mjs    # 画面转 ASCII 亮度图
 *   node tools/e2e-light.mjs      # 光照要素 A/B
 *   node tools/e2e-walk.mjs       # 真实行走卡顿验收
 *
 * 这些脚本用 esbuild 即时打包到内存外的临时文件再执行，
 * 不参与 vite 构建，也不会被打包进游戏。
 */
import { execSync, execFileSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const TOOLS = {
  stutter: 'stutter-lab.ts',
  regress: 'probe-regress2.ts',
  step: 'probe-step.ts',
  substep: 'probe-substep.ts',
  perf: 'probe-perf.ts',
  variants: 'probe-variants.ts',
  corridor: 'probe-corridor.ts',
  spike: 'probe-spike.ts',
  layout: 'probe-layout.ts',
  climb: 'probe-climb.ts',
  windows: 'probe-windows.ts',
  doors: 'probe-doors.ts',
  trees: 'probe-trees.ts',
  weather: 'probe-weather-cycle.ts',
  time: 'probe-time.ts',
  environment: 'probe-environment.ts',
  settings: 'probe-settings.ts',
  seasons: 'probe-seasons.ts',
  indoor: 'probe-indoor.ts',
  groundcover: 'probe-groundcover.ts',
  ivy: 'probe-ivy.ts',
  football: 'probe-football.ts',
};

function runOne(key) {
  const file = TOOLS[key];
  if (!file) {
    console.error(`未知工具 "${key}"，可选：${Object.keys(TOOLS).join(' / ')}`);
    return false;
  }
  const src = path.join(__dirname, file);
  if (!fs.existsSync(src)) {
    console.error(`找不到 ${src}`);
    return false;
  }
  const out = path.join(__dirname, `.tmp-${key}.mjs`);
  console.log(`\n${'='.repeat(64)}\n  ${key}  (${file})\n${'='.repeat(64)}`);
  try {
    // Windows 上不能直接 spawn npx.cmd（EINVAL），统一走 shell
    const esbuildCmd =
      `npx esbuild "${src}" --bundle --platform=node --format=esm ` +
      // Node 探针不带 Vite 的 wasm 加载器，把浏览器用的独立 wasm 版本别名到
      // compat 版（内嵌 wasm，可先 init() 再用），保证同一份 PhysicsWorld 代码
      // 在浏览器和 Node 探针里都能运行。
      `--alias:@dimforge/rapier3d=@dimforge/rapier3d-compat ` +
      `--outfile="${out}" --log-level=error`;
    execSync(esbuildCmd, { stdio: 'inherit', cwd: ROOT, shell: true });
    execFileSync(process.execPath, [out], { stdio: 'inherit', cwd: ROOT });
    return true;
  } catch (err) {
    console.error(`运行 ${key} 失败:`, err.message);
    return false;
  } finally {
    if (fs.existsSync(out)) fs.unlinkSync(out);
  }
}

const arg = process.argv[2] || 'fast';
const keys =
  arg === 'all' || arg === 'fast'
    ? Object.keys(TOOLS)
    : [arg];
let ok = true;
for (const k of keys) {
  if (!runOne(k)) ok = false;
}
console.log(ok ? '\n全部完成。' : '\n存在失败项。');
process.exit(ok ? 0 : 1);
