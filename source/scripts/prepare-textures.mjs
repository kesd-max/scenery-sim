/**
 * 贴图预处理脚本（开发工具，不打包进游戏）。
 *
 * 依据风险文档 §6「贴图 / 高分辨率贴图占用显存和下载带宽 → 压缩纹理、合理分辨率」：
 * - 4K PBR 贴图 → 1K（FPS 视距下 1K 足够，体积降约 94%）
 * - EXR 法线 sharp 读不了 → 改用 disp 高度图经 Sobel 生成法线（物理上更正确）
 * - ARM 打包图 → 拆出 roughness（G 通道）与 AO（R 通道）
 * - 统一输出 WebP 到 public/assets/textures/pbr/<材质名>/
 *
 * 运行：node scripts/prepare-textures.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_ROOT = path.join(ROOT, 'public', 'assets', 'textures', 'pbr');

/** 源材质目录候选（用户分批放进"游戏模型"下） */
const SOURCE_DIRS = ['1', '2'].map((d) => path.join(ROOT, '游戏模型', d));

/** 输出尺寸 */
const SIZE = 1024;
/** AO / 粗糙度是低频灰度图，512 足够；下载体积约为 1K 的四分之一 */
const AUX_SIZE = 512;

/** 法线强度 */
const NORMAL_STRENGTH = 2.2;

/**
 * 漫反射线性增益（按材质单独设定）。
 *
 * 源素材是"扫描级"贴图，线性反照率偏低：
 *   grass_ground 0.122、ribbed_block_wall 0.180
 * 若原样入游戏，砌块墙渲染出来比程序化纯色暗 30%（实测 39.9 vs 58.1），
 * 且 tint 上限 1.0 补不回来（墙体需要 1.12 倍、混凝土需要 1.44 倍）。
 *
 * 处理方式：在线性空间放大到 ~0.32 反照率（保留细节、不截断高光），
 * 再由材质的 tint 往下压出各 variant 的目标色。
 *
 * 阶段 3.5（白天化）重新标定：
 * 场景基调从夜间改为白天后，地面需要更亮，而 grass 贴图原始线性均值只有
 * 0.158/0.119/0.049，乘上接近白色的 tint 也只能到 0.145 —— 亮度缺口在贴图侧。
 *
 * ⚠️ 关键换算（这里踩过坑）：sharp 的 .linear(gain) 作用在 **sRGB 编码值**上，
 * 而 sRGB→线性是约 2.4 次幂，所以线性空间的实际放大倍率是 gain^2.4，
 * 不是 gain。第一版直接给 1.8，线性均值从 0.158 冲到 0.569（3.6 倍），
 * 并有 0.4% 像素截断到 255，草地对比度被压平。
 *
 * 目标：线性均值 0.158 → 约 0.245（约 ×1.55），对应 gain = 1.55^(1/2.4) ≈ 1.20。
 * 乘上 tint f6f3e8 后有效反照率约 0.225，是阳光下草地的合理区间。
 */
const DIFFUSE_GAIN = {
  grass_ground: 1.2,
  ribbed_block_wall: 1.35,
};

/** 源材质名 → 输出目录名（简短且语义清晰，供代码按 id 引用） */
const SHORT_NAMES = {
  grass_ground: 'grass',
  ribbed_block_wall: 'block',
};

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

/** 从灰度高度图生成切线空间法线贴图（Sobel 梯度） */
async function heightToNormal(heightPath, outPath) {
  const { data, info } = await sharp(heightPath)
    .resize(SIZE, SIZE, { kernel: 'lanczos3' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const out = Buffer.alloc(w * h * 3);

  const at = (x, y) => {
    const cx = Math.min(w - 1, Math.max(0, x));
    const cy = Math.min(h - 1, Math.max(0, y));
    return data[cy * w + cx] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Sobel 梯度
      const tl = at(x - 1, y - 1), t = at(x, y - 1), tr = at(x + 1, y - 1);
      const l = at(x - 1, y), r = at(x + 1, y);
      const bl = at(x - 1, y + 1), b = at(x, y + 1), br = at(x + 1, y + 1);

      const dx =
        (tr + 2 * r + br - (tl + 2 * l + bl)) * 0.25 * NORMAL_STRENGTH;
      const dy =
        (bl + 2 * b + br - (tl + 2 * t + tr)) * 0.25 * NORMAL_STRENGTH;

      // 法线 = normalize(-dx, -dy, 1)
      let nx = -dx;
      let ny = -dy;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      const nzn = nz / len;

      const i = (y * w + x) * 3;
      out[i] = Math.round((nx * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((nzn * 0.5 + 0.5) * 255);
    }
  }

  // 法线用 WebP(q90)：比 JPEG 4:4:4 更小，三通道都保得住。
  await sharp(out, { raw: { width: w, height: h, channels: 3 } })
    .webp({ quality: 90, effort: 6 })
    .toFile(outPath);
}

/** 从 ARM 贴图抽取指定通道（0=R 1=G 2=B）输出灰度图 */
async function extractChannel(srcPath, channel, outPath, size = SIZE) {
  const { data, info } = await sharp(srcPath)
    .resize(size, size, { kernel: 'lanczos3' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const n = info.width * info.height;
  const ch = info.channels;
  const out = Buffer.alloc(n);

  for (let i = 0; i < n; i++) {
    out[i] = data[i * ch + channel] ?? 255;
  }

  await sharp(out, { raw: { width: info.width, height: info.height, channels: 1 } })
    .webp({ quality: 82, effort: 6 })
    .toFile(outPath);
}

/** 处理一个材质组：<name>_diff/_arm/_disp/_ao_<res>.jpg|png */
async function processMaterial(dir, name, outName = name) {
  const files = fs.readdirSync(dir);
  const pick = (suffix) =>
    files.find((f) => f.startsWith(name) && f.includes(suffix));

  const diff = pick('_diff_');
  const arm = pick('_arm_');
  const disp = pick('_disp_');
  const ao = pick('_ao_');

  if (!diff) {
    console.log(`  跳过 ${name}：无 diff 贴图`);
    return null;
  }

  const outDir = path.join(OUT_ROOT, outName);
  ensureDir(outDir);

  // 1. 漫反射 → 1K JPEG（按材质线性增益提亮到可用反照率区间）
  const gain = DIFFUSE_GAIN[name] ?? 1;
  const diffOut = path.join(outDir, 'diffuse.webp');
  await sharp(path.join(dir, diff))
    .resize(SIZE, SIZE, { kernel: 'lanczos3' })
    // linear() 在 sRGB 数值上做线性乘算：先乘再被后续 sRGB 编码，
    // 效果等价于提亮反照率，同时保留相对明暗关系（不做逐点截断重映射）
    .linear(gain, 0)
    .webp({ quality: 82, effort: 6 })
    .toFile(diffOut);

  const result = {
    name,
    dir: outDir,
    files: ['diffuse.webp'],
  };

  // 2. 法线：优先用 disp 高度图生成（EXR 法线无法读取）
  if (disp) {
    const normalOut = path.join(outDir, 'normal.webp');
    await heightToNormal(path.join(dir, disp), normalOut);
    result.files.push('normal.webp');
  }

  // 3. roughness：ARM 的 G 通道
  if (arm) {
    const roughOut = path.join(outDir, 'roughness.webp');
    await extractChannel(path.join(dir, arm), 1, roughOut, AUX_SIZE);
    result.files.push('roughness.webp');
  }

  // 4. AO：优先独立 ao，其次 ARM 的 R 通道
  if (ao) {
    const aoOut = path.join(outDir, 'ao.webp');
    await sharp(path.join(dir, ao))
      .resize(AUX_SIZE, AUX_SIZE, { kernel: 'lanczos3' })
      .greyscale()
      .webp({ quality: 82, effort: 6 })
      .toFile(aoOut);
    result.files.push('ao.webp');
  } else if (arm) {
    const aoOut = path.join(outDir, 'ao.webp');
    await extractChannel(path.join(dir, arm), 0, aoOut, AUX_SIZE);
    result.files.push('ao.webp');
  }

  return result;
}

async function main() {
  ensureDir(OUT_ROOT);
  const results = [];
  /** 按输出目录名去重：两个源目录含同一材质时只处理一次 */
  const seen = new Set();

  for (const dir of SOURCE_DIRS) {
    if (!fs.existsSync(dir)) continue;
    const files = fs.readdirSync(dir);
    // 识别材质名前缀：xxx_diff_1k.jpg → xxx
    const names = new Set();
    for (const f of files) {
      const m = f.match(/^(.+?)_(diff|arm|disp|nor|rough|ao)_\d+k\./);
      if (m) names.add(m[1]);
    }
    console.log(`\n[${path.basename(dir)}] 发现材质: ${[...names].join(', ') || '(无)'}`);

    for (const name of names) {
      const outName = SHORT_NAMES[name] ?? name;
      if (seen.has(outName)) {
        console.log(`  跳过 ${name}（${outName} 已由前一目录产出）`);
        continue;
      }
      seen.add(outName);
      console.log(`  处理 ${name} ...`);
      const r = await processMaterial(dir, name, outName);
      if (r) {
        results.push(r);
        console.log(`    → ${path.relative(ROOT, r.dir)}  [${r.files.join(', ')}]`);
      }
    }
  }

  // 体积统计
  let total = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else total += fs.statSync(p).size;
    }
  };
  walk(OUT_ROOT);

  console.log(`\n完成：${results.length} 组材质，输出总体积 ${(total / 1024 / 1024).toFixed(2)} MB`);
  console.log(`输出目录：${path.relative(ROOT, OUT_ROOT)}`);

  // 写清单供代码引用
  const manifestPath = path.join(OUT_ROOT, 'index.json');
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      results.map((r) => ({
        name: r.name,
        base: `assets/textures/pbr/${path.basename(r.dir)}/`,
        hasNormal: r.files.includes('normal.webp'),
        hasRoughness: r.files.includes('roughness.webp'),
        hasAO: r.files.includes('ao.webp'),
      })),
      null,
      2,
    ),
  );
  console.log(`清单：${path.relative(ROOT, manifestPath)}`);
}

main().catch((e) => {
  console.error('失败:', e);
  process.exit(1);
});
