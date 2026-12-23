/**
 * 远景地形背景（场地外的"世界边界"）。
 *
 * ## 为什么需要
 *
 * 关卡是 72×72 的方盒（ARENA_SIZE），地面平面一片 72×72 就到头了。
 * 从 52m 高空俯视时，画面顶部约 26% 直接对着**场地外的虚空**：
 * 地面在 z=-36 结束，之后什么都没有，只能看到穹顶下半球那层常数地平线色。
 * 从地面视角站在场地北边缘往前看，同样能看穿这层虚空。
 *
 * 这不是 shader bug（把 background 染成品红验证过：颜色完全不变，
 * 说明画的确实是穹顶），是尺度问题：72m 的板浮在半径 320m 的天空球里。
 *
 * ## 关键决策：用 MeshStandardMaterial，不自己写光照
 *
 * 第一版自己写了套简易光照（`sky + ndl*0.85`），结果与近景差了 114 的色差 ——
 * 因为近景走的是完整 PBR + PMREM 烘焙的天空 IBL + 阴影，
 * 而远景只有直射项，两者物理模型不同，怎么调都对不上。
 *
 * 所以这里改为：**几何用普通 BufferGeometry，高度在 CPU 端烘进去**，
 * 材质用 MeshStandardMaterial。光照、IBL、雾、tone mapping 全部走 Three.js
 * 标准管线，与近景天然一致，不需要任何手工配方。
 *
 * 代价是高度场在构建时算一次（200×200 ≈ 4 万个顶点，耗时约 10ms，可接受），
 * 换来的是"永远不会再有色差"。
 *
 * ## 高度场设计
 *
 * 1. **近处（< 场地半宽）压平**：不能出现比围墙高的山，否则基地像建在坑里，
 *    也会顶穿 72×72 的关卡地面。
 * 2. **中景（90–300m）缓升**：低缓丘陵，让远景有体量感。
 * 3. **远景（> 300m）接山脊**：ridged fbm（`1 - |2n-1|`）抬到 60~100m，
 *    形成地平线上的山脊剪影，填住天空与地面之间那条原本是"虚空"的带子。
 *
 * 每格 4.5m（200 段覆盖 1800m）：远景被雾糊住，这个精度足够；
 * 再细分只会白白增加顶点数，因为雾在 190m 之后就完全饱和了。
 */

import * as THREE from 'three';
import { applyEnvDetail } from './envDetail';

export interface BackdropOptions {
  /** 半径（米）。必须 >= 相机 far，否则会看到圆盘边缘 */
  radius: number;
  /** 边长方向分段数（总顶点数 = (segments+1)²） */
  segments: number;
  /** 这个半径内保持绝对平坦，不与关卡地面打架 */
  flatRadius: number;
}

export interface BackdropHandle {
  mesh: THREE.Mesh;
  dispose(): void;
}

/**
 * 2D 值噪声（CPU 版）。与 GLSL 里的 fpsNoise2 同构，
 * 只是这里在构建时算一次，不需要 GPU 版本。
 */
function hash21(x: number, y: number): number {
  // 手工实现的 32 位整数哈希（GLSL 那个 fract 版本在双精度下会退化）
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return ((h >>> 0) % 100000) / 100000;
}

function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  // 平滑插值（3t²-2t³），避免格点处出现棱线
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash21(ix, iy);
  const b = hash21(ix + 1, iy);
  const c = hash21(ix, iy + 1);
  const d = hash21(ix + 1, iy + 1);
  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
}

function fbm2(x: number, y: number, octaves: number): number {
  let v = 0;
  let a = 0.5;
  // 每层旋转 37°（cos≈0.8, sin≈0.6）再放大 2.03 倍。
  // 不旋转会让各八度网格对齐，出现十字状条纹（俗称"格子云"）。
  const cos = 0.8;
  const sin = 0.6;
  let px = x;
  let py = y;
  for (let i = 0; i < octaves; i++) {
    v += a * noise2(px, py);
    const nx = (px * cos - py * sin) * 2.03;
    const ny = (px * sin + py * cos) * 2.03;
    px = nx;
    py = ny;
    a *= 0.5;
  }
  return v;
}

/** 平滑阶跃，与 GLSL smoothstep 同义。 */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * 地形高度（世界 xz → y）。
 *
 * 三层包络乘起来，保证：
 * - r < flatRadius：完全为 0（否则会顶穿关卡地面）
 * - flatRadius..(flatRadius+45)：平滑过渡，不留台阶
 * - 远端：能长到 maxHeight
 */
function terrainHeight(px: number, pz: number, flatRadius: number, maxHeight: number): number {
  const r = Math.hypot(px, pz);

  /**
   * 近场压制 + 生长区间。
   *
   * 这三个数被两个互相冲突的需求夹在中间，是算出来的不是试出来的：
   *
   * **需求 A（俯视机位，eye 52m / 俯角 20~36°）**：
   *   画面顶部那几行视线在 70~144m 处落地。如果地形在 144m 处还是 0 高度，
   *   视线就穿过去了，直接打到 1500m 的天穹 —— 结果是一大片 fogColor 纯色，
   *   实测行内极差只有 4~9，看起来就是"平涂"。
   *   所以地形必须在 **100m 内就抬起来**，才能把视线接住。
   *
   * **需求 B（地面机位，eye 2m）**：站在场地边缘往外看，
   *   80m 外的地形如果高到 3m，仰角 2.1°，会在地平线上顶出一道白墙。
   *   所以 80m 内必须贴近 0。
   *
   * 折中：`flatRadius + 20`（即 58m）起、`flatRadius + 120`（158m）放开。
   * 60~100m 是缓慢抬升，100m 处约 8m 高 —— 从地面看仰角 4.5°，
   * 已经是一道明确的近岗（可接受，真实开阔地也有起伏），
   * 从空中看则刚好接住俯视视线。
   */
  const openness = smoothstep(flatRadius + 20, flatRadius + 120, r);

  // 中景起伏。
  //
  // 频率是这里最关键的一个数。原用 0.0045（周期 222m），在 1800m 直径上
  // 只跑 8 个周期 —— 横向变化极慢，从 52m 高空俯视时整个画面顶部
  // 是"一条缓慢倾斜的坡"，行内极差只有 5~9，观感就是平涂。
  //
  // 改成两级叠加：
  // - 0.0085（周期约 118m）：100~300m 的中景丘陵，这是给俯视视野提供
  //   横向结构的主力。俯视图顶部覆盖 100~150m 距离，正好能看到 1~2 个完整丘。
  // - 0.026（周期约 38m）：细碎起伏，避免丘陵表面像塑料一样光滑。
  //
  // 幅度：主丘 22m（相对 58m 山高是"丘陵"而非"山"），细碎 3m。
  const rollA = fbm2(px * 0.0085, pz * 0.0085, 4);
  const rollB = fbm2(px * 0.026, pz * 0.026, 2);
  const roll = (rollA - 0.5) * 44 + (rollB - 0.5) * 7;

  // 远景山脊：ridged fbm。|2n-1| 取绝对值再翻转，把平滑噪声折成尖脊
  let ridge = 0;
  {
    let a = 0.5;
    let f = 0.0022;
    let qx = px;
    let qz = pz;
    const cos = 0.8;
    const sin = 0.6;
    for (let i = 0; i < 4; i++) {
      const n = noise2(qx * f, qz * f);
      ridge += a * (1 - Math.abs(n * 2 - 1));
      const nx = (qx * cos - qz * sin) * 2.11;
      const nz = (qx * sin + qz * cos) * 2.11;
      qx = nx;
      qz = nz;
      a *= 0.52;
    }
  }
  // 山脊只在外围生长：160m 起渐入、380m 饱和。
  // 必须落在雾还半透明的区间，否则全程雾化后只剩一条纯色带。
  const ridgeEnv = smoothstep(0.18, 0.42, r / 900);

  // roll 已经在上面对齐到 0 附近并带幅度，这里直接加，不再乘系数。
  // 但 roll 是 ±22m 的双极性量，乘 openness 后在过渡区会掉到 0 以下 ——
  // 地面出现凹坑，从场地边缘看会看到"自己的地平线以下还有地"，
  // 那种画面非常怪。所以外圈抬一个缓坡基线，保证整体单调起来。
  const base = openness * 9.0;
  return base + openness * (roll + ridge * ridgeEnv * maxHeight);
}

export function buildBackdrop(options: BackdropOptions): BackdropHandle {
  const { radius, segments, flatRadius } = options;

  // 标准 PlaneGeometry，旋转到 XZ 平面后逐顶点位移。
  // 用 PlaneGeometry 而不是自己拼 buffer：它的 uv/法线/index 都是现成的，
  // 位移后重新 computeVertexNormals() 即可得到正确的光照法线。
  const geometry = new THREE.PlaneGeometry(radius * 2, radius * 2, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = terrainHeight(x, z, flatRadius, 58);
    // flatRadius 以内与关卡地面完全同高（y=0）。
    // 这里给一个极小的负偏移（-2cm）只用于压制共面深度竞争，
    // 不能给大：给 6cm 时从 52m 高空俯视会在 36m 处露出 1~2px 的台阶缝。
    pos.setY(i, h - (h < 0.001 ? 0.02 : 0));
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();

  /**
   * 顶点色：场外地形读作**连片林冠**。
   *
   * 用户"外围不再孤岛"：旧版远景是一整块苍白的灰绿色板，从场边望出去
   * 像基地浮在灰色荒原上的孤岛。场地四周本来就是密林环带（TREES 的
   * 森林延伸到场地边界），场外地形在概念上应该接着是树冠，而不是裸地。
   *
   * 做法：
   * - 近场刷成斑驳深绿 ≈ 树冠的俯视色，抖动用两层 fbm（22m 斑块 + 6m 细碎），
   *   色相也轻微摆动 —— 真实林冠的斑驳来自树种与林窗，不只是明度；
   * - 随半径在 170→430m 淡到远山灰绿（fogFar=190，更远处本来就被雾吃掉，
   *   过渡色只为无雾高空验收图 map/overview 服务）；
   * - 山脊高处（y>22m）轻微向岩灰偏，让远景山有"石头"而不是绿色面团。
   */
  const colors = new Float32Array(pos.count * 3);
  const cCanopy = new THREE.Color(0x37462f);
  const cHill = new THREE.Color(0x6d7663);
  const cRock = new THREE.Color(0x7d8279);
  const cTmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = pos.getY(i);
    const r = Math.hypot(x, z);

    const mottle = fbm2(x * 0.045 + 11.3, z * 0.045 - 7.7, 3);
    const fine = fbm2(x * 0.16 + 3.1, z * 0.16 + 5.9, 2);

    cTmp.copy(cCanopy);
    cTmp.offsetHSL(
      (mottle - 0.5) * 0.04,
      (mottle - 0.5) * 0.08,
      (mottle - 0.5) * 0.08 + (fine - 0.5) * 0.04,
    );
    cTmp.lerp(cHill, smoothstep(170, 430, r));
    const rockK = smoothstep(22, 50, y) * 0.4;
    if (rockK > 0) cTmp.lerp(cRock, rockK);

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();

  /**
   * 材质：标准 PBR，与近景地面同一套光照/IBL/雾。
   *
   * **必须有程序化细节，不能是纯色。**
   *
   * 踩过的坑：第一版用纯色 MeshStandardMaterial，从 52m 俯视时
   * 顶部 200 行的行内极差从 9 掉到 1 —— 完全均质的横带。
   * 原因很直接：900m 的地形只有 200 段几何，顶点间距 9m，
   * 宏观起伏在远处被压到几像素，又没有任何颜色变化，出来就是一块色板。
   *
   * 但也不能用贴图：4K 贴图铺 900m，单张 texel 就是 22cm，
   * 在远处等于没用；而且为了它多下载几 MB 不值得。
   *
   * 正解是 `onBeforeCompile` 注入程序化色斑：复用 glslCommon 的 fbm，
   * 按世界坐标采样，得到米级到十米级的多尺度色差。
   * 这既让远景有了"地表该有的斑驳"，又不增加任何下载体积。
   */
  const material = new THREE.MeshStandardMaterial({
    /**
     * 本体色交给顶点色（color 必须纯白，否则会乘暗林冠色）。
     *
     * 历史沿革：0x6b7256 → 0xb8bbae → 0xa4a793 都是在"一张纯色板"里
     * 找折中，而用户的诉求是**场外与场内是同一片森林** —— 纯色板
     * 无论取哪个值都只能是孤岛。现在近场顶点色 ≈ 树冠深绿，
     * 与环带林缘自然衔接，明暗交给光照（太阳直射 + IBL）拉开。
     */
    color: 0xffffff,
    vertexColors: true,
    roughness: 1,
    metalness: 0,
  });

  /**
   * 程序化色斑。
   *
   * 早期这里是手写的一段 `onBeforeCompile`（三级 fbm + 高度调色）。
   * 现在统一改走 `applyEnvDetail(kind='backdrop')`：同一套噪声库、
   * 同一套距离淡出逻辑、同一处注入点。分散实现迟早会漂移 ——
   * 改了一处忘了另一处，画面就会出现"远景和近景的颗粒感不是一个世界"。
   *
   * 远景的细节幅度压得很低（albedoGain 0.05）：它本来就在雾里，
   * 给足对比反而会显得近，把 900m 的距离感抹掉。
   */
  applyEnvDetail(material, { kind: 'backdrop', strength: 2.0 });

  const mesh = new THREE.Mesh(geometry, material);
  // 略低于关卡地面，避免与 72×72 地面共面打架（那里高度同为 0）
  mesh.position.y = -0.06;
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  mesh.frustumCulled = false;

  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}