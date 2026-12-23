import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LEVEL_BOXES, WINDOWS, type BoxDef } from '../../infrastructure/data/levelLayout';
import type { TextureManager } from '../../infrastructure/assets/TextureManager';
import { applyEnvDetail } from '../shaders/envDetail';
import type { TrackFn } from './skySystem';

/**
 * 关卡建筑分区（LevelKit）：材质套组 + 盒体合批 + 窗玻璃 + PBR 贴图注入。
 *
 * 从 SceneManager.ts 拆出来的独立分区。所有几何都来自
 * `levelLayout.LEVEL_BOXES / WINDOWS` —— 与物理层同源，不另立位置表。
 */

export type BoxMaterialKey =
  | 'wall' | 'roof' | 'doorFrame' | 'windowSill' | 'concrete' | 'ladder'
  | 'trim' | 'lamp' | 'default';

/** 单张贴图覆盖的世界尺寸（米）。1K 贴图铺 4 米 = 256px/m，FPS 视距下足够。 */
const WALL_TILE = 4;

/**
 * 需要按米数平铺 UV 的盒体变体。
 *
 * 只有会换成墙面贴图的四种：墙体 / 屋顶 / 混凝土 / 默认。
 * doorFrame / windowSill / ladder 保留纯色金属材质，不需要平铺。
 */
const BOX_TILED_KEYS = new Set<BoxMaterialKey>(['wall', 'roof', 'concrete', 'default']);

/**
 * 合并后的静态盒体组（同材质 + 同投影设置）。
 *
 * ## 为什么不再是"一个盒体一个 Mesh"
 *
 * 实测（1280×720，本机）：652 个盒体贡献 **1044 / 1089** 个 draw call（96%），
 * 却只占 **1.25 万 / 310 万** 三角面（0.4%）。盒体的成本几乎全在"提交次数"上，
 * 几何本身可以忽略 —— 正好是合批最划算的形状。
 *
 * 合批之后：draw call 1089 → 45，帧时间 8.6 → 8.1ms；真正的意义是**规模**：
 * 地图复制一倍，draw call 不再按盒体数量线性增长。
 *
 * ## 为什么用 mergeGeometries 而不是 InstancedMesh
 *
 * 墙体贴图是**逐盒 UV 平铺**的（`tileBoxUV`：按实际米数算重复次数，
 * 保证 16m 墙和 4m 墙的砖块一样大）。InstancedMesh 共享一份几何，
 * 平铺次数无法逐实例不同，除非再加 instanced attribute 并在着色器里乘 UV
 * —— 而墙体材质上还串了环境细节、屋顶积雪两个 onBeforeCompile 补丁。
 * 合并几何是"把 652 份 UV 原样烘进一份顶点缓冲"，零着色器改动、像素级一致。
 */
interface BoxGroup {
  key: BoxMaterialKey;
  /** 该桶的盒体色调（undefined = 跟随 variant 默认色，见 applyTextures） */
  tint?: number;
  mesh: THREE.Mesh;
  /** 该组合并了多少个盒体（诊断用） */
  boxes: number;
}

export class LevelKit {
  /** 合并后的盒体组（按 材质 × 色调 × 是否投影 分桶） */
  private boxGroups: BoxGroup[] = [];
  /** 带 tint 的盒体回退材质（键为 variant|tintHex），贴图未就绪时也先呈现正确配色 */
  private readonly tintFallbacks = new Map<string, THREE.MeshStandardMaterial>();

  /**
   * 门头壁灯材质（黄昏由 EnvironmentSystem 点亮）。
   * 照明靠自发光，不建真实光源 —— 几十盏 PointLight 的代价远超收益。
   */
  lampMat: THREE.MeshStandardMaterial | null = null;
  /** 窗玻璃材质（黄昏屋内暖光，同上）。 */
  glassMat: THREE.MeshStandardMaterial | null = null;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly track: TrackFn,
    /** 给屋顶/瓦片材质补季节积雪（由 EnvironmentSystem 提供，共享同一份 uniform） */
    private readonly patchRoofSnow: (material: THREE.MeshStandardMaterial) => void,
  ) {}

  /** 建材质套组 + 盒体合批（对应原 buildLevel）。 */
  build(): void {
    const mats = this.buildMaterialSet();
    this.lampMat = mats.lamp;

    /**
     * 盒体合批。
     *
     * 分桶键是 **材质 × 色调 × 是否投影**：
     *  - 投影不同的盒子不能合，因为 castShadow 是 Mesh 级开关；
     *  - 色调不同不能共用 material.color，因此也要分开。
     */
    const buckets = new Map<
      string,
      { key: BoxMaterialKey; tint?: number; mat: THREE.Material; castShadow: boolean; boxes: BoxDef[] }
    >();
    for (const box of LEVEL_BOXES) {
      const key: BoxMaterialKey = box.variant ?? 'default';
      const tint = box.tint;
      const mat = tint === undefined ? (mats[key] ?? mats.default) : this.tintFallback(key, tint);
      const castShadow = box.shadow !== false;
      const id = key + '|' + (tint === undefined ? 'd' : tint.toString(16)) + '|' + (castShadow ? '1' : '0');
      let bucket = buckets.get(id);
      if (!bucket) {
        bucket = { key, tint, mat, castShadow, boxes: [] };
        buckets.set(id, bucket);
      }
      bucket.boxes.push(box);
    }

    for (const bucket of buckets.values()) {
      const geos: THREE.BufferGeometry[] = [];
      for (const box of bucket.boxes) {
        const w = box.hx * 2, h = box.hy * 2, d = box.hz * 2;
        const geo = new THREE.BoxGeometry(w, h, d);
        /// 位置烘进几何：合批后 Mesh 只有一个，不能再用 position 区分盒子
        geo.translate(box.x, box.y, box.z);
        /**
         * UV 平铺**在这里**做，而不是等贴图加载完再逐盒改。
         * 合批之后已经拿不到单个盒子的几何，而平铺系数只取决于尺寸，
         * 与贴图是否存在无关 —— 提前烘进去，`applyTextures` 就只剩换材质。
         */
        if (BOX_TILED_KEYS.has(bucket.key)) {
          tileBoxUV(geo.getAttribute('uv') as THREE.BufferAttribute, w, h, d, WALL_TILE);
        }
        geos.push(geo);
      }

      const merged = mergeGeometries(geos, false);
      /// 源几何已经并进 merged，立刻释放（它们从未上过 GPU，dispose 只是显式声明）
      for (const g of geos) g.dispose();
      if (!merged) continue; // 属性集不一致时 mergeGeometries 返回 null，宁可少画也不崩

      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(this.track(merged), bucket.mat);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = true;
      mesh.name = 'boxes-' + bucket.key + (bucket.castShadow ? '' : '-noshadow');
      this.scene.add(mesh);
      this.boxGroups.push({ key: bucket.key, tint: bucket.tint, mesh, boxes: bucket.boxes.length });
    }
    // 场地边界立柱与围墙：已按用户要求移除（"不要用墙围着了"）。
    // 围合感由森林环带承担。
  }

  private buildMaterialSet(): Record<BoxMaterialKey, THREE.MeshStandardMaterial> {
    /// 屋顶：深色沥青，与墙体拉开层次（并挂上季节积雪）
    const roofMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x565b58, roughness: 0.95 }),
    );
    this.patchRoofSnow(roofMat);

    return {
      // 墙体：水泥灰，略暖
      wall: this.track(
        new THREE.MeshStandardMaterial({ color: 0x8c8578, roughness: 0.88, metalness: 0.03 }),
      ),
      roof: roofMat,
      // 门框：金属感，提示出入口位置
      doorFrame: this.track(
        new THREE.MeshStandardMaterial({ color: 0x5f6668, roughness: 0.6, metalness: 0.4 }),
      ),
      // 窗台：暗色玻璃感
      windowSill: this.track(
        new THREE.MeshStandardMaterial({
          color: 0x2a3a42, roughness: 0.25, metalness: 0.5,
        }),
      ),
      // 梯子：黄漆金属（"这里可以上楼"的唯一视觉提示，必须跳出墙体灰）
      ladder: this.track(
        new THREE.MeshStandardMaterial({ color: 0xb98a2e, roughness: 0.5, metalness: 0.6 }),
      ),
      // 混凝土路障
      concrete: this.track(
        new THREE.MeshStandardMaterial({ color: 0x9a968c, roughness: 0.95 }),
      ),
      /**
       * 白色线脚（窗套/门套/檐口/腰线/阳台栏杆/封檐板）。
       * 走**不贴图**的纯色材质：灰泥噪点底图会把细 5cm 的窗棂糊成毛边。
       */
      trim: this.track(
        new THREE.MeshStandardMaterial({ color: 0xf4f0e5, roughness: 0.55, metalness: 0.02 }),
      ),
      /** 门头壁灯：深青铜灯体 + 暖色自发光（黄昏由 EnvironmentSystem 点亮） */
      lamp: this.track(
        new THREE.MeshStandardMaterial({
          color: 0x3a332a,
          roughness: 0.5,
          metalness: 0.3,
          emissive: 0xffb868,
          emissiveIntensity: 0,
        }),
      ),
      default: this.track(
        new THREE.MeshStandardMaterial({ color: 0x7a766c, roughness: 0.9 }),
      ),
    };
  }

  /**
   * 带 tint 的盒体在没有贴图时的回退材质。
   *
   * 语义与 `applyTextures` 的最终材质一致（墙=灰泥观感色、屋顶=瓦色），
   * 只是没有贴图/法线/环境细节 —— 保证"贴图还在下载的那几秒"里
   * 每栋房子已经穿对颜色，不会全基地闪一身灰。
   */
  private tintFallback(key: BoxMaterialKey, tint: number): THREE.MeshStandardMaterial {
    const cacheKey = key + '|' + tint.toString(16);
    const cached = this.tintFallbacks.get(cacheKey);
    if (cached) return cached;
    const mat = this.track(
      new THREE.MeshStandardMaterial({
        color: tint,
        roughness: key === 'wall' || key === 'default' ? 0.9 : 0.95,
        metalness: 0.02,
      }),
    );
    if (key === 'roof') this.patchRoofSnow(mat);
    this.tintFallbacks.set(cacheKey, mat);
    return mat;
  }

  /**
   * 窗玻璃：贴在每个窗洞中面上的**纯视觉**薄片。
   *
   * 玻璃必须**没有碰撞**（玩家能从窗口翻出去是这栋楼的乐趣），
   * 也必须不进入 `LEVEL_BOXES` —— 否则 probe-windows 的
   * "洞内无实体 + 视线无遮挡" 会立刻判 FAIL，静态碰撞也会把窗焊死。
   * 所以这里直接从 `WINDOWS` 注册表取洞心，合并成**一张**透明网格，
   * draw call +1，物理层完全无感。
   *
   * 姿态：PlaneGeometry 默认朝 +Z，按洞的朝外法线转 yaw
   * （east +90° / west −90° / south 0 / north 180°）。双面渲染。
   */
  buildWindows(): void {
    if (WINDOWS.length === 0) return;
    const parts: THREE.BufferGeometry[] = [];
    const euler = new THREE.Euler();
    const quat = new THREE.Quaternion();
    for (const win of WINDOWS) {
      const g = new THREE.PlaneGeometry(win.w, win.h);
      const yaw = win.nx === 1 ? Math.PI / 2
        : win.nx === -1 ? -Math.PI / 2
        : win.nz === 1 ? 0
        : Math.PI;
      euler.set(0, yaw, 0);
      quat.setFromEuler(euler);
      g.applyQuaternion(quat);
      g.translate(win.x, win.y, win.z);
      parts.push(g);
    }
    const merged = mergeGeometries(parts, false);
    for (const g of parts) g.dispose();
    if (!merged) return;

    /**
     * 参数取"肉眼可辨但几乎不挡"：
     * - opacity 0.20：玻璃存在感来自高光与边缘，不靠压暗背景；
     * - roughness 0.06 / metalness 0：清玻，环境反射由 IBL 提供；
     * - depthWrite false：透射时后面的草/室内暗面不会被玻璃提前裁掉；
     * - emissive 暖橙、初始 0：黄昏由 writeEnvironment 点亮，模拟"屋里开灯"。
     */
    const material = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xbfd8e2,
        roughness: 0.06,
        metalness: 0,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        side: THREE.DoubleSide,
        envMapIntensity: 1.3,
        emissive: 0xffb060,
        emissiveIntensity: 0,
      }),
    );
    this.glassMat = material;
    const mesh = new THREE.Mesh(this.track(merged), material);
    mesh.name = 'window-glass';
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    this.scene.add(mesh);
  }

  /**
   * 贴图就绪后整体替换材质（原 SceneManager.applyTextures）。
   *
   * 地面 / 路面不在这里注入贴图（全程序化）；墙体/默认 → 每 tint 一份灰泥材质；
   * 屋顶 → 每 tint 一份瓦片材质（先挂屋顶积雪再挂 envDetail，见 patchRoofSnow）；
   * 混凝土 → 灰泥底图 + 水泥灰 tint；门框/窗台/梯子保留纯色金属材质。
   *
   * UV 已在 build() 里烘好（合批后拿不到单盒几何），这里只换材质。
   */
  applyTextures(tm: TextureManager): void {
    const plasterCache = new Map<number, THREE.MeshStandardMaterial>();
    const plaster = (tint: number) => {
      let m = plasterCache.get(tint);
      if (!m) {
        m = tm.createPlasterMaterial(tint);
        applyEnvDetail(m, { kind: 'concrete' });
        plasterCache.set(tint, m);
      }
      return m;
    };

    const roofCache = new Map<number, THREE.MeshStandardMaterial>();
    const roof = (tint: number) => {
      let m = roofCache.get(tint);
      if (!m) {
        m = tm.createRoofMaterial(tint);
        this.patchRoofSnow(m);
        applyEnvDetail(m, { kind: 'concrete' });
        roofCache.set(tint, m);
      }
      return m;
    };

    const concreteMat = tm.createPlasterMaterial(0x9a968c);
    applyEnvDetail(concreteMat, { kind: 'concrete' });

    for (const g of this.boxGroups) {
      let mat: THREE.MeshStandardMaterial | null = null;
      if (g.key === 'wall' || g.key === 'default') mat = plaster(g.tint ?? 0xeae4d4);
      else if (g.key === 'roof') mat = roof(g.tint ?? 0x565b58);
      else if (g.key === 'concrete') mat = concreteMat;
      if (!mat) continue; // doorFrame / windowSill / ladder 保留纯色金属材质
      g.mesh.material = mat;
    }
  }

  /** 释放盒体分组引用（几何/材质由 SceneManager 的 disposables 统一释放）。 */
  dispose(): void {
    this.boxGroups.length = 0;
  }
}

/**
 * 按世界尺寸重排 BoxGeometry 的 UV。
 *
 * BoxGeometry 顶点顺序为 [+X, -X, +Y, -Y, +Z, -Z]，每面 4 个顶点：
 *   侧面（±X）：u 沿 z，v 沿 y
 *   顶底（±Y）：u 沿 x，v 沿 z
 *   前后（±Z）：u 沿 x，v 沿 y
 *
 * 关键点：重复次数用「实际米数 / tileSize」的小数值，**不取整也不设下限 1**。
 * 取整会让 16 米墙铺 4 次、4 米墙铺 1 次（密度一致），但 0.4 米厚的墙端面
 * 若强行铺满 1 次就等于 2560px/m，砖块被压成细线。小数重复配合 RepeatWrapping
 * 可让任意尺寸表面的 texel 密度严格一致（本次统一为 1024/tileSize px/m）。
 */
function tileBoxUV(
  uv: THREE.BufferAttribute,
  width: number,
  height: number,
  depth: number,
  tileSize: number,
): void {
  const t = (len: number) => Math.max(len / tileSize, 0.05);
  const su = [t(depth), t(depth), t(width), t(width), t(width), t(width)];
  const sv = [t(height), t(height), t(depth), t(depth), t(height), t(height)];

  for (let face = 0; face < 6; face++) {
    const base = face * 4;
    for (let k = 0; k < 4; k++) {
      const i = base + k;
      uv.setXY(i, uv.getX(i) * su[face], uv.getY(i) * sv[face]);
    }
  }
  uv.needsUpdate = true;
}