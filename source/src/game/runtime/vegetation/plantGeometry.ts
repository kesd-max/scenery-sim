/**
 * 草与花的几何生成（程序化，零外部资源）。
 *
 * ## 移植来源
 *
 * 参考项目 `Hillpasstrail-main/src/blades_flowers.js`：
 * - `buildGrassTuftGeo`（第 10~51 行）：6 片带弯曲的草叶，3 层渐窄
 * - `buildFlowerClusterGeo`（第 54~100 行）：9 片基生叶 + 9 朵不规则花瓣
 * - `buildFernGeo`（第 103~156 行）：11 条羽状复叶，每条 6 对侧小叶
 *
 * 这三个函数的**几何构造方式**照搬，包括那些看起来很奇怪但很有效的细节：
 *
 * 1. **草叶用 3 层宽度递减 + 二次方弯曲**（`bend = lean * t²`）。
 *    二次方是关键：线性弯曲会让草看起来像被风吹弯的塑料片，
 *    二次方才是"根部直立、梢部大幅下垂"的真实弧度。
 * 2. **顶点色里塞 t（归一化的高度）**。片元用它做"根部暗、梢部亮"的渐变，
 *    比贴图便宜，而且没有 UV 接缝。
 * 3. **花用不规则半径**（`r * (0.85 + 0.25 * sin(i * 2.3))`）。
 *    等半径的圆瓣一眼就是程序生成；扰一下立刻像真花。
 * 4. **每朵花带独立的倾斜量**（tiltX/tiltZ）。整簇花同一朝向会显得很假。
 *
 * ## 为什么全部改写成"单丛几何 + 实例化"
 *
 * 参考项目是把整条赛道旁的草一次性烘成几个巨大网格
 * （`copySlice` 那段在做分段上传）。那套做法适合"路径固定、段与段独立"的赛车。
 *
 * 我们只有 72×72 的场地，但要**密度高得多**（用户明确要求植被要多）。
 * 如果照搬合并网格，几万丛草的顶点会全部常驻显存，
 * 而且改一丛位置就要重传整个缓冲。
 *
 * 所以这里每个函数只生成**一丛**（约 40~120 顶点），
 * 然后由 VegetationField 用 InstancedMesh 撒几千次 ——
 * draw call 与丛数无关（每个变体 1 次），这是"能上量"的前提。
 */

import * as THREE from 'three';

/**
 * 顶点色 + uv 通道约定。
 *
 * - `uv.x` = 归一化高度（0 = 根、1 = 梢），风摆权重与根暗梢亮都读它。
 * - `uv.y` = **逐叶相位种子**（0~1，同一片叶/同一朵花的所有顶点同值）。
 *   风要的是"每片叶子甩自己的"，相位共用一份会让整丛像一块布在抖。
 *   选 uv.y 而不是再加一个 attribute：uv.y 本来就闲置，
 *   加属性要多一份缓冲、多一处上传，收益为零。
 *
 * 为什么不把高度直接放顶点色的 r 通道：草的调色板要在**生成后重写**
 * 顶点色（同一份几何服务三种配色），一重写就把 r 覆盖了，高度信息
 * 就丢了。搬到 uv 上互不干扰。
 */
export interface PlantGeometry {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  indices: Uint16Array;
  uvs: Float32Array;
}

/**
 * 把 position/normal/color 数组打包成 BufferGeometry。
 *
 * 用 Uint16 索引：单丛顶点数 < 65536，足够且省一半带宽。
 *
 * ## uv.x（归一化高度）从 `pos.y` 推导，不从 `col.r` 拿
 *
 * 参考项目把 t 塞在顶点色 r 通道里，只对草成立 ——
 * 草丛的 col.r 恰好是高度，但**花的 col.r 是花瓣的红分量**。
 * 照搬会让花的风摆动完全错乱：红花瓣狂摇、白花瓣不动。
 *
 * 也不做成"由调用方显式传一份 heights 数组"：
 * 三个 build 函数各有 40~430 个顶点，手写三份高度数组
 * 必然有一处漏 push 或顺序错位，而错位后**风摆动依然有输出**，
 * 只是摇错顶点 —— 零报错、只能靠肉眼发现。
 *
 * 从 `pos.y` 除以该丛的最大高度得到，几何上必然正确，
 * 且"根部不动、梢部摆动"这个语义天然成立。
 */
function pack(
  pos: number[],
  nrm: number[],
  col: number[],
  idx: number[],
  phases?: number[],
): PlantGeometry {
  const count = col.length / 3;
  if (phases && phases.length !== count) {
    /**
     * 相位数组与顶点数错位是**构建期错误**，必须当场炸掉。
     *
     * 容忍它会得到"部分叶片相位为 0"的静默错误：画面照样渲染，
     * 只是那几片叶子与邻叶同步摆 —— 零报错、只能靠肉眼发现。
     */
    throw new Error(`plantGeometry: phases 长度 ${phases.length} ≠ 顶点数 ${count}`);
  }
  const uvs = new Float32Array(count * 2);
  /// 先扫一遍最大高度做归一化基准；全零（退化几何）时 inv=0 保证不出 NaN
  let maxY = 0;
  for (let i = 0; i < count; i++) {
    const y = pos[i * 3 + 1];
    if (y > maxY) maxY = y;
  }
  const inv = maxY > 1e-5 ? 1 / maxY : 0;
  for (let i = 0; i < count; i++) {
    const t = pos[i * 3 + 1] * inv;
    uvs[i * 2] = t < 0 ? 0 : t > 1 ? 1 : t;
    uvs[i * 2 + 1] = phases ? phases[i] : 0;
    /**
     * 高度**只**写进 uv.x，绝不动 color.r。
     *
     * 这里曾经有一行 `col[i*3+0] = t`（"让 color.r 也是高度，供
     * applyGrassPalette 当基准"）。它的副作用是：**所有不走调色板
     * 重写的组，红通道都被高度顶掉了** ——
     * 灌木的顶点色 (0.075, 0.185, 0.062) 变成了 (t, 0.185, 0.062)，
     * 于是整片灌木渲染成红褐色。秋天看起来像"红叶"混过去了，
     * 冬天下雪后一丛丛红褐色戳在雪地里，才暴露出来。
     *
     * 风摆动与草丛渐变都读 uv.x（见 PLANT_VERT 与 applyGrassPalette），
     * 因此这一步完全不必要。花的花瓣色也终于不会被啃掉红通道。
     */
  }
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(nrm),
    colors: new Float32Array(col),
    indices: new Uint16Array(idx),
    uvs,
  };
}

/**
 * 草丛：9 片弯曲草叶。
 *
 * 每片叶子是 3 层四边形条带 + 1 个尖端三角（7 顶点）。
 *
 * ## 为什么是 9 片而不是参考项目的 6 片
 *
 * 6 片叶、每片宽 7cm、高 1m 的一丛，投影是 6 条 7cm 宽的细带。
 * 实测在 72×72 场地上（约 0.85 丛/m²）远看会碎成噪点 ——
 * 覆盖率数字够，但视觉上"草没长出来"。
 * 加到 9 片并加宽叶子，单丛的视觉密度提高约 1.8 倍。
 * 代价是 42 → 63 顶点/丛，2600 丛 = 164k 顶点，仍然很小。
 *
 * ## heightScale 的语义
 *
 * **几何本身的高度倍率**，不是"最终高度"。
 * 实例的 `scale` 会再乘一次 —— 两个缩放相乘很容易算出
 * 双重缩放的错误结果（曾经 0.46 × 0.43 = 0.20m，草几乎贴地）。
 * 现在规范：**几何一律用 heightScale=1.0（原型约 1.06m）**，
 * 最终高度完全由实例 scale 决定，这样 `scale` 的数值就是米数，可读可验。
 */
export function buildGrassTuft(heightScale = 1): PlantGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const phases: number[] = [];
  let base = 0;

  /**
   * 9 片叶子的偏移/朝向/倾斜/宽度/高度。
   *
   * 前 6 片照搬参考项目的排布（它调得很均匀），
   * 后 3 片补在空隙处并略微外扩，让整丛更饱满。
   * 叶片宽度从 0.058~0.07 提到 0.085~0.115 ——
   * 窄叶在远距离只剩亚像素，是"草地看起来秃"的直接原因。
   */
  const blades = [
    { ox: 0.0, oz: 0.0, ang: 0.0, lean: 0.2, w: 0.105, h: 1.06 },
    { ox: 0.11, oz: 0.06, ang: 1.05, lean: 0.3, w: 0.098, h: 0.98 },
    { ox: -0.1, oz: 0.09, ang: 2.1, lean: 0.34, w: 0.1, h: 1.0 },
    { ox: 0.09, oz: -0.11, ang: 3.14, lean: 0.28, w: 0.094, h: 0.92 },
    { ox: -0.12, oz: -0.07, ang: 4.19, lean: 0.36, w: 0.094, h: 0.94 },
    { ox: 0.13, oz: -0.02, ang: 5.24, lean: 0.34, w: 0.088, h: 0.84 },
    /// 补充的 3 片：填在原有朝向之间，略矮，制造内层厚度
    { ox: 0.04, oz: 0.12, ang: 0.62, lean: 0.44, w: 0.115, h: 0.72 },
    { ox: -0.05, oz: -0.13, ang: 3.72, lean: 0.4, w: 0.108, h: 0.7 },
    { ox: 0.15, oz: 0.07, ang: 1.62, lean: 0.48, w: 0.102, h: 0.66 },
  ];

  for (let bi = 0; bi < blades.length; bi++) {
    const b = blades[bi];
    /// 每片叶一个独立相位（片序 / 总片数，均匀铺满 0~1）
    const phase = bi / blades.length;
    const ca = Math.cos(b.ang);
    const sa = Math.sin(b.ang);
    /// 侧向（沿叶宽方向）与正向（沿叶长方向）
    const sx = ca;
    const sz = sa;
    const fx = -sa;
    const fz = ca;

    /// 3 层：根部最宽、梢部收窄到 44%
    const tiers = [
      { t: 0.0, hw: b.w },
      { t: 0.36, hw: b.w * 0.82 },
      { t: 0.72, hw: b.w * 0.44 },
    ];

    for (const tr of tiers) {
      /**
       * 弯曲量用 t² 而不是 t。
       *
       * 线性弯曲 = 整片叶子斜着立起来（像被压弯的塑料）；
       * t² 才是"根部直立、越往上越弯"的真实草叶弧度。
       * 这是整段代码里最值得记住的一个细节。
       */
      const bend = b.lean * tr.t * tr.t;
      const cy = tr.t * b.h * heightScale;
      const cx = b.ox + fx * bend;
      const cz = b.oz + fz * bend;
      /// 左右两个顶点：法线朝上为主，略微朝侧，避免整片叶子同一法线显得平
      pos.push(cx - sx * tr.hw, cy, cz - sz * tr.hw);
      nrm.push(-sx * 0.35 + fx * 0.3, 0.88, -sz * 0.35 + fz * 0.3);
      col.push(tr.t, 0, 0);
      pos.push(cx + sx * tr.hw, cy, cz + sz * tr.hw);
      nrm.push(sx * 0.35 + fx * 0.3, 0.88, sz * 0.35 + fz * 0.3);
      col.push(tr.t, 0, 0);
      phases.push(phase, phase);
    }
    /// 尖端（t=1），让叶子有尖而不是平头
    const tipBend = b.lean;
    pos.push(b.ox + fx * tipBend, b.h * heightScale, b.oz + fz * tipBend);
    nrm.push(fx * 0.4, 0.92, fz * 0.4);
    col.push(1.0, 0, 0);
    phases.push(phase);

    idx.push(base + 0, base + 1, base + 2, base + 1, base + 3, base + 2);
    idx.push(base + 2, base + 3, base + 4, base + 3, base + 5, base + 4);
    idx.push(base + 4, base + 5, base + 6);
    base += 7;
  }

  return pack(pos, nrm, col, idx, phases);
}

/**
 * 花簇：9 片基生叶 + 9 朵不规则花瓣。
 *
 * 参数化了两件事，用来生成不同花色/高度的变体：
 * - `bloomColors`：9 朵花的颜色（线性 rgb）。参考项目用的是高山野花的
 *   紫/粉/白/蓝/黄混色，一片花丛里有 4~5 种颜色才像真的野花带。
 * - `scale`：整簇缩放。
 */
export function buildFlowerCluster(
  bloomColors: [number, number, number][],
  scale = 1,
): PlantGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const phases: number[] = [];
  let base = 0;

  /** 一片叶子：三角形，根部深绿、梢部稍亮 */
  const addLeafBlade = (ox: number, oz: number, ang: number, len: number, h: number, phase: number) => {
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const sx = -sa * 0.045;
    const sz = ca * 0.045;
    const sb = base;
    pos.push(
      ox - sx, 0.0, oz - sz,
      ox + sx, 0.0, oz + sz,
      ox + ca * len * scale, h * scale, oz + sa * len * scale,
    );
    nrm.push(
      ca * 0.3, 0.92, sa * 0.3,
      ca * 0.3, 0.92, sa * 0.3,
      ca * 0.4, 0.88, sa * 0.4,
    );
    col.push(
      0.04, 0.13, 0.04,
      0.04, 0.13, 0.04,
      0.08, 0.22, 0.07,
    );
    phases.push(phase, phase, phase);
    idx.push(sb, sb + 1, sb + 2);
    base += 3;
  };

  /** 确定性散列：同一丛花每次构建都得到相同的小倾斜/相位 */
  const h01 = (n: number) => {
    const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return v - Math.floor(v);
  };

  /**
   * 一朵花：外层 6 片 + 内层 5 片弯曲花瓣 + 花心 + 花茎。
   *
   * ## 为什么不再是"5 段扇形圆盘"
   *
   * 旧版整朵花只有一个平面（中心 + 一圈扇形），远处看还行，
   * 近看就是一块有颜色的多边形。真实的花是**多层薄片**：
   * 外层花瓣外翻下垂、内层花瓣向上收拢，每片有自己的朝向。
   * 这里给每片花瓣单独的法线（左右两半外倾）+ 花瓣级倾斜，
   * 光从一个方向来时，11 片花瓣的明暗各不相同，轮廓也互相叠压。
   *
   * ## 顶点预算
   *
   * 每片花瓣 3 个长度站位 × 3 个横顶点 = 9 顶点；一朵花 11 片 +
   * 花心 7 + 花茎 8 = 114 顶点，比旧的 7 顶点翻了十几倍，但整丛
   * 从 90 → 1053 顶点。按 60m 剔除半径实测（`e2e-groundcover` 机位）
   * 同时提交约 1600 丛花，增量约 1.54M 顶点，仍在 6500k 预算内。
   *
   * ## 双面
   *
   * 三角形正反各一份、法线共用：共享材质是 DoubleSide，如果只写
   * 一份，背向相机的花瓣法线会被翻到朝下，整片变黑（草叶已踩过）。
   * 正反两份让薄片两面受光一致。
   */
  const addBloom = (
    ox: number,
    oy: number,
    oz: number,
    r: number,
    tiltX: number,
    tiltZ: number,
    c: [number, number, number],
    phase: number,
  ) => {
    const cx = ox * scale;
    const cy = oy * scale;
    const cz = oz * scale;
    const R = r * scale;

    /// 花轴：整朵花的整体倾斜（tiltX/tiltZ）+ 向上
    let ux = tiltX * 0.9;
    let uy = 1;
    let uz = tiltZ * 0.9;
    const ul = Math.hypot(ux, uy, uz);
    ux /= ul; uy /= ul; uz /= ul;

    const pushV = (
      x: number, y: number, z: number,
      nx: number, ny: number, nz: number,
      rr: number, gg: number, bb: number,
      p: number,
    ) => {
      pos.push(x, y, z);
      nrm.push(nx, ny, nz);
      col.push(rr, gg, bb);
      phases.push(p);
    };

    /**
     * 花茎：两片交叉薄板，从花丛根部斜插到花托。
     *
     * 旧版没有花茎，花是"浮"在基生叶上的；加茎之后近看才有
     * "花从草里长出来"的连接感。宽度 9mm，远看是一条深绿细线。
     */
    {
      const sx = cx * 0.3;
      const sz = cz * 0.3;
      const ex = cx;
      const ey = Math.max(0.05, cy - R * 0.08);
      const ez = cz;
      let dx = ex - sx;
      const dy = ey;
      let dz = ez - sz;
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl; dz /= dl;
      let p1x = -dz;
      let p1z = dx;
      const p1l = Math.hypot(p1x, p1z);
      if (p1l < 1e-4) { p1x = 1; p1z = 0; } else { p1x /= p1l; p1z /= p1l; }
      /// 第二根垂线 = 茎轴 × 第一根垂线
      const dnx = dx;
      const dny = dy / dl;
      const dnz = dz;
      const p2xn = dny * p1z;
      const p2yn = dnz * p1x - dnx * p1z;
      const p2zn = -dny * p1x;
      const w = 0.009 * scale;
      for (const [ppx, ppy, ppz] of [[p1x, 0, p1z], [p2xn, p2yn, p2zn]]) {
        const v0 = pos.length / 3;
        pushV(sx - ppx * w, 0 - ppy * w, sz - ppz * w, ppx, ppy, ppz, 0.045, 0.11, 0.04, phase);
        pushV(sx + ppx * w, 0 + ppy * w, sz + ppz * w, ppx, ppy, ppz, 0.045, 0.11, 0.04, phase);
        pushV(ex + ppx * w, ey + ppy * w, ez + ppz * w, ppx, ppy, ppz, 0.06, 0.14, 0.05, phase);
        pushV(ex - ppx * w, ey - ppy * w, ez - ppz * w, ppx, ppy, ppz, 0.06, 0.14, 0.05, phase);
        idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
      }
    }

    /**
     * 一片花瓣。
     *
     * - `curve` < 0：梢部下垂（外层）；> 0：向上收拢（内层）
     * - `outTilt`：花瓣法线向外倾的角度量，越大侧面越暗，立体感越强
     * - 每片花瓣带独立的相位，风里各摇各的，不会整朵花一块翻
     */
    const addPetal = (
      a: number,
      rb: number,
      rt: number,
      hw: number,
      layerLift: number,
      curve: number,
      colorK: number,
      whiteK: number,
      petalPhase: number,
      outTilt: number,
    ) => {
      const lx = Math.cos(a);
      const lz = Math.sin(a);
      const wx = -lz;
      const wz = lx;

      /// 花瓣法线 = 花轴向外倾
      let nx = ux + lx * outTilt;
      let ny = uy;
      let nz = uz + lz * outTilt;
      const nl = Math.hypot(nx, ny, nz);
      nx /= nl; ny /= nl; nz /= nl;

      const v0 = pos.length / 3;
      const rows = [
        { t: 0.12, wf: 0.62, upMix: 0.0 },
        /// 中段最宽，梢部收圆 —— 三排顶点让花瓣沿长度也有弧度
        { t: 0.55, wf: 1.0, upMix: 0.2 },
        { t: 1.0, wf: 0.30, upMix: 0.4 },
      ];
      for (const row of rows) {
        const radial = rb + (rt - rb) * row.t;
        const lift = layerLift + R * (0.02 * row.t + curve * row.t * row.t);
        const bx = cx + lx * radial + ux * lift;
        const by = cy + uy * lift;
        const bz = cz + lz * radial + uz * lift;
        const half = hw * row.wf;
        const edge = R * 0.14 * row.t;
        const k = (0.72 + 0.36 * row.t) * colorK;
        const wMix = whiteK * row.t;
        const cr = c[0] * k * (1 - wMix) + 0.92 * wMix;
        const cg = c[1] * k * (1 - wMix) + 0.92 * wMix;
        const cb = c[2] * k * (1 - wMix) + 0.88 * wMix;

        const upx = ux * (edge + row.upMix * R * 0.05);
        const upy = uy * (edge + row.upMix * R * 0.05);
        const upz = uz * (edge + row.upMix * R * 0.05);
        const mid = R * 0.03 * row.t;

        let lnx = nx * 0.8 - wx * 0.58 + lx * 0.22;
        let lny = ny * 0.8;
        let lnz = nz * 0.8 - wz * 0.58 + lz * 0.22;
        let ll = Math.hypot(lnx, lny, lnz);
        lnx /= ll; lny /= ll; lnz /= ll;
        let cnx = nx * 0.95 + lx * 0.25;
        let cny = ny * 0.95;
        let cnz = nz * 0.95 + lz * 0.25;
        let cl = Math.hypot(cnx, cny, cnz);
        cnx /= cl; cny /= cl; cnz /= cl;
        let rnx = nx * 0.8 + wx * 0.58 + lx * 0.22;
        let rny = ny * 0.8;
        let rnz = nz * 0.8 + wz * 0.58 + lz * 0.22;
        const rl = Math.hypot(rnx, rny, rnz);
        rnx /= rl; rny /= rl; rnz /= rl;

        pushV(bx - wx * half + upx, by + upy, bz - wz * half + upz,
          lnx, lny, lnz, cr, cg, cb, petalPhase);
        pushV(bx + ux * mid, by + uy * mid, bz + uz * mid,
          cnx, cny, cnz, cr, cg, cb, petalPhase);
        pushV(bx + wx * half + upx, by + upy, bz + wz * half + upz,
          rnx, rny, rnz, cr, cg, cb, petalPhase);
      }

      /// 正反两份同法线三角形：两段 × 两条带
      idx.push(v0, v0 + 1, v0 + 3, v0 + 1, v0 + 4, v0 + 3);
      idx.push(v0 + 1, v0 + 2, v0 + 4, v0 + 2, v0 + 5, v0 + 4);
      idx.push(v0 + 3, v0 + 4, v0 + 6, v0 + 4, v0 + 7, v0 + 6);
      idx.push(v0 + 4, v0 + 5, v0 + 7, v0 + 5, v0 + 8, v0 + 7);
      idx.push(v0, v0 + 3, v0 + 1, v0 + 1, v0 + 3, v0 + 4);
      idx.push(v0 + 1, v0 + 4, v0 + 2, v0 + 2, v0 + 4, v0 + 5);
      idx.push(v0 + 3, v0 + 6, v0 + 4, v0 + 4, v0 + 6, v0 + 7);
      idx.push(v0 + 4, v0 + 7, v0 + 5, v0 + 5, v0 + 7, v0 + 8);
    };

    /// 外层 6 片：大、外翻下垂
    for (let i = 0; i < 6; i++) {
      const j1 = h01(phase * 17.3 + i * 7.7);
      const j2 = h01(phase * 31.7 + i * 3.1);
      addPetal(
        (i / 6) * Math.PI * 2 + (j1 - 0.5) * 0.45,
        R * 0.26, R, R * 0.34, 0,
        -0.16 - j2 * 0.10, 0.96 + j1 * 0.10, 0,
        (phase + i * 0.137) % 1,
        0.30 + j1 * 0.32,
      );
    }
    /// 内层 5 片：小、抬高、向上收拢、略偏白
    for (let i = 0; i < 5; i++) {
      const j1 = h01(phase * 23.9 + i * 5.3);
      const j2 = h01(phase * 41.1 + i * 9.7);
      addPetal(
        (i / 5) * Math.PI * 2 + 0.55 + (j1 - 0.5) * 0.5,
        R * 0.08, R * 0.60, R * 0.24, R * 0.30,
        0.26 + j2 * 0.10, 1.06 + j1 * 0.08, 0.18,
        (phase + 0.31 + i * 0.19) % 1,
        0.10 + j1 * 0.22,
      );
    }

    /// 花心：小圆盘，比花瓣暗，形成中心阴影
    {
      const cIdx = pos.length / 3;
      const hx = cx + ux * R * 0.28;
      const hy = cy + uy * R * 0.28 + R * 0.03;
      const hz = cz + uz * R * 0.28;
      pushV(hx, hy, hz, ux, uy, uz, c[0] * 0.62, c[1] * 0.56, c[2] * 0.50, phase);
      for (let i = 0; i <= 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        pushV(
          hx + Math.cos(a) * R * 0.20,
          hy + R * 0.01,
          hz + Math.sin(a) * R * 0.20,
          ux, uy, uz,
          c[0] * 0.80, c[1] * 0.72, c[2] * 0.62,
          phase,
        );
      }
      for (let i = 0; i < 5; i++) {
        idx.push(cIdx, cIdx + 1 + i, cIdx + 2 + i);
        idx.push(cIdx, cIdx + 2 + i, cIdx + 1 + i);
      }
    }

    base = pos.length / 3;
  };

  /// 9 片基生叶，绕中心均分
  /**
   * 叶片长度 0.42~0.52、高度 0.3~0.42 —— 比参考项目（0.32/0.18）大约 1.3 倍。
   *
   * 原因：我们场地 72m、玩家在 1.65m 眼高看地面，
   * 参考项目（赛车游戏）的相机贴地 0.3m、花就在眼前。
   * 同样的绝对尺寸在我们的视角下几乎是看不见的 ——
   * 实测原尺寸的花簇只有 0.34m 高，画面里完全不可辨。
   */
  for (let li = 0; li < 9; li++) {
    const a = (li / 9) * Math.PI * 2 + 0.3;
    addLeafBlade(
      Math.cos(a) * 0.08,
      Math.sin(a) * 0.08,
      a,
      0.42 + (li % 2) * 0.13,
      0.3 + (li % 3) * 0.08,
      li / 9,
    );
  }

  /**
   * 9 朵花：花茎高度 0.38~0.56m，花冠半径 0.11~0.16m。
   *
   * 从参考项目的 (0.18~0.28, 0.072~0.092) 整体放大：
   * 花茎 ×2、花冠 ×1.7。花是"加花"这个诉求的主体，
   * 太小等于没加 —— 1.65m 眼高下，0.09m 的花冠只有约 3 像素。
   */
  const blooms: [number, number, number, number, number, number][] = [
    [0.0, 0.56, 0.0, 0.155, 0.35, 0.2],
    [0.26, 0.44, 0.2, 0.138, -0.4, 0.3],
    [-0.29, 0.48, 0.17, 0.142, 0.3, -0.35],
    [0.2, 0.38, -0.26, 0.143, -0.25, -0.4],
    [-0.23, 0.4, -0.23, 0.124, 0.42, 0.15],
    [0.37, 0.36, -0.06, 0.128, -0.35, 0.25],
    [-0.36, 0.38, 0.04, 0.131, 0.22, -0.38],
    [0.07, 0.46, 0.32, 0.121, -0.18, 0.42],
    [-0.12, 0.52, -0.12, 0.124, 0.28, 0.28],
  ];
  for (let i = 0; i < blooms.length; i++) {
    const b = blooms[i];
    /// 颜色按索引取模，允许传入少于 9 种颜色（一片花丛不必 9 种颜色）
    addBloom(
      b[0], b[1], b[2], b[3], b[4], b[5],
      bloomColors[i % bloomColors.length],
      i / blooms.length,
    );
  }

  return pack(pos, nrm, col, idx, phases);
}

/**
 * 蕨类：11 条羽状复叶，每条 6 对侧小叶 + 1 个尖端。
 *
 * 参考项目称之为 "AAA High-Detail 3D Pinnate Alpine Forest Fern Rosette"，
 * 确实比"贴片蕨"好很多：侧小叶是独立三角，从任何角度看都有厚度感。
 * 代价是顶点多（11 × 6 × 2 × 3 + 11 × 3 ≈ 429 顶点/丛），所以蕨的实例数要少。
 *
 * ## 尺寸放大 1.35 倍
 *
 * 参考项目的相机贴地 0.3m，蕨就在眼前；我们玩家眼高 1.65m。
 * 原尺寸（叶展 0.68~1.0m、高 0.38~0.5m）在 1.65m 视角下
 * 只有约 0.4m 高，比草丛还矮 —— 蕨应该是唯一"比草高、有骨架感"的地被。
 * 放大后叶展 0.92~1.35m、高 0.51~0.68m，才能真正撑起墙角与背阴处。
 */
export function buildFern(scale = 1.35): PlantGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const phases: number[] = [];
  let base = 0;
  const fronds = 11;

  /**
   * 中央茎：从地面（y=0）长到羽叶簇的基部。
   *
   * 这是修"蕨悬空"的关键。羽叶的 t0 从 0.12 起跳，第一对小叶的
   * 基部在 y ≈ sin(0.12·π·0.78)·maxH ≈ 0.15m 处，且水平方向从
   * d0 = 0.12·len 起才开始 —— 于是旧几何在原点（地面）上方空出
   * 一个"没有茎、没有基座"的空洞，整簇羽叶像悬浮在半空。
   * 补一根从 y=0 长到 0.2m 的锥形短茎，把羽叶接到地面。
   *
   * 茎用 6 片竖立的三角形围成一圈（六棱锥），深绿带一点褐，
   * 呼应真实蕨类地下茎（根状茎）露出地面的那一小截。
   */
  {
    const stemR = 0.06 * scale;
    const stemH = 0.2 * scale;
    const segs = 6;
    /// 基部一圈颜色（偏褐的老茎）与顶部一圈颜色（偏绿的新茎）
    const cBase: [number, number, number] = [0.05, 0.09, 0.035];
    const cTop: [number, number, number] = [0.09, 0.2, 0.07];
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2;
      const a1 = ((s + 1) / segs) * Math.PI * 2;
      const x0 = Math.cos(a0) * stemR;
      const z0 = Math.sin(a0) * stemR;
      const x1 = Math.cos(a1) * stemR;
      const z1 = Math.sin(a1) * stemR;
      const b = base;
      /// 三角形：底边两点（y=0）+ 顶点（y=stemH，收拢到接近中心）
      pos.push(x0, 0, z0, x1, 0, z1, 0, stemH, 0);
      /// 法线朝外（沿该片侧面的径向中点方向）
      const nmx = Math.cos((a0 + a1) * 0.5);
      const nmz = Math.sin((a0 + a1) * 0.5);
      nrm.push(nmx * 0.7, 0.4, nmz * 0.7, nmx * 0.7, 0.4, nmz * 0.7, nmx * 0.55, 0.75, nmz * 0.55);
      col.push(
        cBase[0], cBase[1], cBase[2],
        cBase[0], cBase[1], cBase[2],
        cTop[0], cTop[1], cTop[2],
      );
      /// 中央茎钉在地里，不参与逐叶颤动
      phases.push(0, 0, 0);
      idx.push(b, b + 1, b + 2);
      base += 3;
    }
  }

  for (let f = 0; f < fronds; f++) {
    /// 整条羽叶一个相位（叶轴是一条连续结构，不能逐小叶拆相位）
    const phase = f / fronds;
    const ang = (f / fronds) * Math.PI * 2 + (f % 3) * 0.16;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const fx = ca;
    const fz = sa;
    const sx = -sa;
    const sz = ca;
    const len = (0.68 + (f % 3) * 0.16) * scale;
    const maxH = (0.38 + (f % 2) * 0.12) * scale;

    const pairs = 6;
    for (let p = 0; p < pairs; p++) {
      const t0 = 0.12 + (p / pairs) * 0.78;
      const t1 = Math.min(0.98, t0 + 0.14);
      /// 包络：中间最宽、两端收窄（羽状复叶的真实形状）
      const env = Math.sin(t0 * Math.PI) * 0.85 + 0.15;
      const leafW = (0.19 + (f % 2) * 0.04) * env * scale;
      const y0 = Math.sin(t0 * Math.PI * 0.78) * maxH;
      const y1 = Math.sin(t1 * Math.PI * 0.78) * maxH;
      const yTip = Math.max(0.02, (y0 + y1) * 0.5 - leafW * 0.18);
      const d0 = t0 * len;
      const d1 = t1 * len;
      const dMid = (t0 + 0.09) * len;
      /// 越靠近叶尖越亮（嫩叶）
      const cStem = [0.035 + t0 * 0.06, 0.125 + t0 * 0.14, 0.035 + t0 * 0.04];
      const cTip = [0.075 + t0 * 0.11, 0.215 + t0 * 0.17, 0.05 + t0 * 0.05];

      /// 左右两片小叶
      for (const sgn of [-1, 1]) {
        const b = base;
        pos.push(
          fx * d0, y0, fz * d0,
          fx * d1, y1, fz * d1,
          fx * dMid + sx * sgn * leafW, yTip, fz * dMid + sz * sgn * leafW,
        );
        const nx = fx * 0.22 + sx * sgn * 0.25;
        const ny = 0.92;
        const nz = fz * 0.22 + sz * sgn * 0.25;
        nrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
        col.push(
          cStem[0], cStem[1], cStem[2],
          cStem[0], cStem[1], cStem[2],
          cTip[0], cTip[1], cTip[2],
        );
        phases.push(phase, phase, phase);
        idx.push(b, b + 1, b + 2);
        base += 3;
      }
    }

    /// 叶尖
    const bTip = base;
    const dA = len * 0.86;
    const yA = Math.sin(0.86 * Math.PI * 0.78) * maxH;
    const yE = Math.sin(1.0 * Math.PI * 0.78) * maxH * 0.85;
    pos.push(
      fx * dA - sx * 0.045, yA, fz * dA - sz * 0.045,
      fx * dA + sx * 0.045, yA, fz * dA + sz * 0.045,
      fx * len, yE, fz * len,
    );
    nrm.push(
      fx * 0.35, 0.9, fz * 0.35,
      fx * 0.35, 0.9, fz * 0.35,
      fx * 0.45, 0.85, fz * 0.45,
    );
    col.push(0.11, 0.26, 0.07, 0.11, 0.26, 0.07, 0.16, 0.34, 0.1);
    phases.push(phase, phase, phase);
    idx.push(bTip, bTip + 1, bTip + 2);
    base += 3;
  }

  return pack(pos, nrm, col, idx, phases);
}

/**
 * 花海用的轻量野花丛（5 朵五瓣小花 + 细茎 + 基生叶）。
 *
 * 和 buildFlowerCluster 的区别是**顶点预算**：那套一丛约 1053 个顶点，
 * 适合花境/花坛等少量点缀；花海要撒几千丛，所以这里每朵花只用 5 片
 * 分开的四边形花瓣 + 一个小花心，加一根细茎，单丛约 270 个顶点。远看是成片的
 * 色块，近看仍是能辨认的花形，并且保留 uv.x 高度供风摆/根暗梢亮使用。
 */
export function buildMeadowFlower(
  bloomColors: [number, number, number][],
  scale = 1,
): PlantGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const phases: number[] = [];
  let base = 0;

  const h01 = (n: number) => {
    const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return v - Math.floor(v);
  };

  const addTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    ca: [number, number, number],
    cb: [number, number, number],
    cc: [number, number, number],
    nx: number,
    ny: number,
    nz: number,
    phase: number,
  ) => {
    const b0 = base;
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    nrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    col.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
    phases.push(phase, phase, phase);
    idx.push(b0, b0 + 1, b0 + 2);
    base += 3;
  };

  const gBase: [number, number, number] = [0.035, 0.12, 0.04];
  const gTop: [number, number, number] = [0.08, 0.22, 0.07];

  /** 一根细花茎：一块竖立的窄四边形，两面共材质。 */
  const addStem = (ox: number, oz: number, h: number, dx: number, dz: number, phase: number) => {
    const dl = Math.hypot(dx, dz) || 1;
    const px = (-dz / dl) * 0.016 * scale;
    const pz = (dx / dl) * 0.016 * scale;
    const tx = ox + dx;
    const tz = oz + dz;
    addTri(
      [ox + px, 0, oz + pz],
      [ox - px, 0, oz - pz],
      [tx - px * 0.6, h, tz - pz * 0.6],
      gBase, gBase, gTop, 0, 0.75, 0, phase,
    );
    addTri(
      [ox + px, 0, oz + pz],
      [tx - px * 0.6, h, tz - pz * 0.6],
      [tx + px * 0.6, h, tz + pz * 0.6],
      gBase, gTop, gTop, 0, 0.75, 0, phase,
    );
  };

  // 基生叶：5 片低矮的绿色三角叶，把花丛“种”在地上
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + h01(i + 3) * 0.8;
    const len = (0.16 + h01(i + 7) * 0.1) * scale;
    const w = 0.035 * scale;
    const px = -Math.sin(a) * w;
    const pz = Math.cos(a) * w;
    addTri(
      [px, 0.015, pz],
      [-px, 0.015, -pz],
      [Math.cos(a) * len, 0.04 * scale, Math.sin(a) * len],
      gBase, gBase, gTop, 0, 0.9, 0, i / 5,
    );
  }

  const flowers = 5;
  for (let j = 0; j < flowers; j++) {
    const a = (j / flowers) * Math.PI * 2 + h01(j * 3 + 11) * 0.9;
    const spread = (0.07 + h01(j + 5) * 0.19) * scale;
    const bx = Math.cos(a) * spread;
    const bz = Math.sin(a) * spread;
    const h = (0.48 + h01(j + 17) * 0.28) * scale;
    const leanX = (h01(j + 23) - 0.5) * 0.16 * scale;
    const leanZ = (h01(j + 29) - 0.5) * 0.16 * scale;
    const tx = bx + leanX;
    const tz = bz + leanZ;
    const phase = (j / flowers + h01(j + 31) * 0.35) % 1;
    addStem(bx, bz, h, leanX, leanZ, phase);

    const c = bloomColors[j % bloomColors.length];
    const shade = 0.88 + h01(j + 37) * 0.22;
    const petal: [number, number, number] = [c[0] * shade, c[1] * shade, c[2] * shade];
    /// 花心用偏暖的黄 / 米色：紫花、白花、蓝花都需要一个亮花心
    const center: [number, number, number] = [0.95, 0.78, 0.3];
    const r = (0.1 + h01(j + 41) * 0.05) * scale;
    const rot = h01(j + 43) * Math.PI * 2;
    const cy = h + 0.012;
    const petals = 5;
    const halfArc = 0.4;
    /// 5 片分开的花瓣：每片是从花心附近向外扩宽的四边形，外缘上翘
    for (let k = 0; k < petals; k++) {
      const a = rot + (k / petals) * Math.PI * 2;
      const c0 = Math.cos(a - halfArc);
      const s0 = Math.sin(a - halfArc);
      const c1 = Math.cos(a + halfArc);
      const s1 = Math.sin(a + halfArc);
      const rIn = r * 0.24;
      const yIn = cy + 0.022;
      const yOut = cy + 0.055 + (k % 2) * 0.008;
      const pIn0: [number, number, number] = [tx + c0 * rIn, yIn, tz + s0 * rIn];
      const pIn1: [number, number, number] = [tx + c1 * rIn, yIn, tz + s1 * rIn];
      const pOut0: [number, number, number] = [tx + c0 * r, yOut, tz + s0 * r];
      const pOut1: [number, number, number] = [tx + c1 * r, yOut, tz + s1 * r];
      addTri(pIn0, pIn1, pOut1, petal, petal, petal, 0, 1, 0, phase);
      addTri(pIn0, pOut1, pOut0, petal, petal, petal, 0, 1, 0, phase);
    }
    /// 花心：一圈偏黄/米色的小扇面
    const cr = r * 0.3;
    for (let k = 0; k < 5; k++) {
      const a0 = rot + (k / 5) * Math.PI * 2;
      const a1 = rot + ((k + 1) / 5) * Math.PI * 2;
      addTri(
        [tx, cy + 0.035, tz],
        [tx + Math.cos(a0) * cr, cy + 0.04, tz + Math.sin(a0) * cr],
        [tx + Math.cos(a1) * cr, cy + 0.04, tz + Math.sin(a1) * cr],
        center, center, center, 0, 1, 0, phase,
      );
    }
  }

  return pack(pos, nrm, col, idx, phases);
}

/**
 * 薰衣草：一丛 7 根直立花穗，顶上两片交叉的紫色花穗。
 *
 * 用来替换海边原来成片的蕨类；薰衣草更窄、更高，紫花穗在黄昏逆光下
 * 有一条亮边，且与西式海边小屋/石墙的风格更搭。
 */
export function buildLavender(scale = 1): PlantGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const phases: number[] = [];
  let base = 0;

  const h01 = (n: number) => {
    const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return v - Math.floor(v);
  };

  const addTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    ca: [number, number, number],
    cb: [number, number, number],
    cc: [number, number, number],
    nx: number,
    ny: number,
    nz: number,
    phase: number,
  ) => {
    const b0 = base;
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    nrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    col.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
    phases.push(phase, phase, phase);
    idx.push(b0, b0 + 1, b0 + 2);
    base += 3;
  };

  const gBase: [number, number, number] = [0.035, 0.12, 0.045];
  const gTop: [number, number, number] = [0.09, 0.22, 0.08];
  const pDark: [number, number, number] = [0.4, 0.22, 0.66];
  const pMid: [number, number, number] = [0.6, 0.36, 0.88];
  const pLight: [number, number, number] = [0.82, 0.52, 1.0];

  /// 基生叶
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + h01(i + 4) * 0.7;
    const len = (0.12 + h01(i + 9) * 0.08) * scale;
    const w = 0.024 * scale;
    const px = -Math.sin(a) * w;
    const pz = Math.cos(a) * w;
    addTri(
      [px, 0.01, pz],
      [-px, 0.01, -pz],
      [Math.cos(a) * len, 0.035 * scale, Math.sin(a) * len],
      gBase, gBase, gTop, 0, 0.9, 0, i / 6,
    );
  }

  const stems = 7;
  for (let s = 0; s < stems; s++) {
    const a = (s / stems) * Math.PI * 2 + h01(s + 5) * 0.6;
    const bx = Math.cos(a) * (0.04 + h01(s + 8) * 0.15) * scale;
    const bz = Math.sin(a) * (0.04 + h01(s + 12) * 0.15) * scale;
    const h = (0.52 + h01(s + 15) * 0.26) * scale;
    const tx = bx + (h01(s + 18) - 0.5) * 0.1 * scale;
    const tz = bz + (h01(s + 21) - 0.5) * 0.1 * scale;
    const phase = (s / stems + h01(s + 25) * 0.3) % 1;

    /// 茎
    const dx = tx - bx;
    const dz = tz - bz;
    const dl = Math.hypot(dx, dz) || 1;
    const px = (-dz / dl) * 0.014 * scale;
    const pz = (dx / dl) * 0.014 * scale;
    addTri(
      [bx + px, 0, bz + pz],
      [bx - px, 0, bz - pz],
      [tx - px * 0.55, h, tz - pz * 0.55],
      gBase, gBase, gTop, 0, 0.8, 0, phase,
    );
    addTri(
      [bx + px, 0, bz + pz],
      [tx - px * 0.55, h, tz - pz * 0.55],
      [tx + px * 0.55, h, tz + pz * 0.55],
      gBase, gTop, gTop, 0, 0.8, 0, phase,
    );

    /// 花穗：从茎高 62% 处开始，两片交叉的紫色窄四边形
    const y0 = h * 0.62;
    const y1 = h * 1.07;
    const sw = 0.032 * scale;
    const midY = (y0 + y1) * 0.5;
    for (const [ux, uz] of [[1, 0], [0, 1]] as Array<[number, number]>) {
      const ax = ux * sw;
      const az = uz * sw;
      const bx2 = tx + (ux * sw) * 0.4;
      const bz2 = tz + (uz * sw) * 0.4;
      const sx = tx - (ux * sw) * 0.4;
      const sz = tz - (uz * sw) * 0.4;
      addTri(
        [tx - ax, y0, tz - az],
        [tx + ax, y0, tz + az],
        [bx2 + (ux * 0.01), y1, bz2 + (uz * 0.01)],
        pDark, pDark, pLight, ux * 0.4, 0.92, uz * 0.4, phase,
      );
      addTri(
        [tx - ax, y0, tz - az],
        [bx2 + (ux * 0.01), y1, bz2 + (uz * 0.01)],
        [sx, y1, sz],
        pDark, pLight, pMid, ux * 0.4, 0.92, uz * 0.4, phase,
      );
    }
    /// 穗顶一个小尖
    addTri(
      [tx, midY, tz],
      [tx + 0.018 * scale, y1, tz],
      [tx, y1 + 0.04 * scale, tz],
      pMid, pLight, pLight, 0, 1, 0, phase,
    );
  }

  /// 保证 UV.x 的归一化基准包含整个花穗（pack 会自动除以最大高度）
  return pack(pos, nrm, col, idx, phases);
}

export function toBufferGeometry(g: PlantGeometry): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(g.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(g.normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(g.colors, 3));
  /**
   * uv 必须挂上：顶点着色器用它读归一化高度。
   * 漏了这一句，风摆动会静默失效（uv 全 0 ⇒ t=0 ⇒ t²=0 ⇒ 不动）。
   */
  geo.setAttribute('uv', new THREE.BufferAttribute(g.uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(g.indices, 1));
  geo.computeBoundingSphere();
  return geo;
}
