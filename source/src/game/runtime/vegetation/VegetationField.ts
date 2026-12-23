/**
 * 植被场景（实例化树木）。
 *
 * ## 为什么全部走 InstancedMesh
 *
 * 上千棵树，每棵的树冠有上百张 card（每张 4 顶点）。
 * 逐棵建 Mesh 就是数千次 draw call，
 * 在 160Hz 固定步长的 FPS 里是纯浪费。
 *
 * 按「物种 × 变体」分组实例化后：3 松 + 3 阔 + 3 桦 + 3 竹 + 3 柳 = 18 组 draw call，
 * 与树的数量无关。这是能上到 100+ 棵树而不掉帧的关键。
 *
 * ## 树干与树冠为什么是两个材质
 *
 * - 树冠需要 billboard 展开、alpha 裁剪、cel 三档配色
 * - 树干是普通锥形管道，直接用顶点色 + 标准 PBR 就对了
 *
 * 硬塞进一个材质要靠 attribute 区分（`length(aCardOff.xy) > 0`），
 * 但 card 几何的 position 是"卡中心"、树干是真实顶点位置，
 * 两套语义混在一起，任何一处疏忽都会表现为
 * "树皮被当成叶片裁掉"或"树冠不展开叠在原点"。
 * 多一次 draw call 换代码可读性，值得。
 */

import * as THREE from 'three';
import { TREES, type TreeDef, type TreeSpecies } from '../../infrastructure/data/levelLayout';
import type { SeasonAccent } from '../../infrastructure/data/seasonPresets';
import { buildPine, buildBroadleaf, buildBirch, buildBamboo, buildWillow, createLeafAtlas } from './treeGeometry';
import {
  applyFoliageShader,
  createFoliageDepthMaterial,
  FOLIAGE_PALETTES,
  type FoliageSeasonState,
  type FoliageSunState,
  type FoliageWindState,
} from './foliageShader';
import { applyTrunkWind } from './treeWind';

/** 一个「物种 × 变体」对应的实例化网格对。 */
interface TreeVariantSlot {
  species: TreeSpecies;
  variant: 0 | 1 | 2;
  /** 该变体下的所有树实例 */
  instances: TreeDef[];
  trunkMesh: THREE.InstancedMesh | null;
  cardMesh: THREE.InstancedMesh | null;
}

/** 全部树种（顺序决定构建顺序；slot 按物种×变体分组） */
const ALL_SPECIES: readonly TreeSpecies[] = ['pine', 'broadleaf', 'birch', 'bamboo', 'willow'];

export class VegetationField {
  /** 挂到 scene 的根节点 */
  readonly root = new THREE.Group();
  private readonly slots: TreeVariantSlot[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];

  /**
   * 季节通道（每个物种一份）。
   *
   * 必须在建材质**之前**存在：`applyFoliageShader` 会把它当作
   * uniforms 的初始值，于是"进游戏之前就在设置里切到冬天"也能生效
   * （那时材质还没编译，往 userData 写值会落空）。
   */
  private readonly leafSeason: Record<TreeSpecies, FoliageSeasonState> = {
    pine: {
      tint: new THREE.Vector3(1, 1, 1),
      keep: 1,
      accentColor: new THREE.Vector3(),
      accentStart: 1,
      accentAmount: 0,
    },
    broadleaf: {
      tint: new THREE.Vector3(1, 1, 1),
      keep: 1,
      accentColor: new THREE.Vector3(),
      accentStart: 1,
      accentAmount: 0,
    },
    birch: {
      tint: new THREE.Vector3(1, 1, 1),
      keep: 1,
      accentColor: new THREE.Vector3(),
      accentStart: 1,
      accentAmount: 0,
    },
    bamboo: {
      tint: new THREE.Vector3(1, 1, 1),
      keep: 1,
      accentColor: new THREE.Vector3(),
      accentStart: 1,
      accentAmount: 0,
    },
    willow: {
      tint: new THREE.Vector3(1, 1, 1),
      keep: 1,
      accentColor: new THREE.Vector3(),
      accentStart: 1,
      accentAmount: 0,
    },
  };
  /** 材质引用：`setSeason` 要改编译后的 `uLeafKeep` */
  private readonly leafMats: Partial<Record<TreeSpecies, THREE.MeshStandardMaterial>> = {};
  /**
   * 树皮材质（树干）。留着是为了**每帧写风的 uniform**。
   *
   * 树干也参与风的弯曲（见 treeWind.ts）：只让树冠动、树干不动的话，
   * 大风下树叶会整块飘离树干。树干不进这个列表，风就只作用在叶子上。
   */
  private readonly barkMats: Partial<Record<TreeSpecies, THREE.MeshStandardMaterial>> = {};

  /**
   * 风的共享状态（两套树冠材质引用同一份 dir）。
   *
   * `strength` 是**米**：树冠满幅时的水平位移。换算见 `setWind`。
   */
  private readonly wind: FoliageWindState = {
    dir: new THREE.Vector2(0.94, 0.34).normalize(),
    strength: 0,
    time: 0,
  };

  /**
   * 太阳状态（树冠透光的输入）。
   *
   * 初始值与地被视为同一默认值（东偏北斜阳）：进游戏第一帧
   * `updateWeather` 就会用真实天气覆盖，这里的值只保证
   * "天气系统尚未跑过一次"时材质也有合法初值。
   */
  private readonly sun: FoliageSunState = {
    dir: new THREE.Vector3(0.36, 0.72, 0.49).normalize(),
    colorK: new THREE.Vector3(0.4, 0.36, 0.28),
  };

  /** 树冠深度材质（阴影 pass 用），与颜色材质同物种一份 */
  private readonly depthMats: Partial<Record<TreeSpecies, THREE.MeshDepthMaterial>> = {};

  constructor(private readonly shadowMapSizeHint = 2048) {
    this.root.name = 'vegetation';
    this.build();
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  private build(): void {
    // 1. 按「物种 × 变体」分组
    for (const species of ALL_SPECIES) {
      for (const variant of [0, 1, 2] as const) {
        const instances = TREES.filter((t) => t.species === species && t.variant === variant);
        this.slots.push({ species, variant, instances, trunkMesh: null, cardMesh: null });
      }
    }

    /**
     * 叶图集：每个物种一张，2×2 四种 bough 变体。
     *
     * 图集是**运行时用 CPU 光栅化绘制的 DataTexture**，
     * 构建产物里没有这张图（不占下载体积），
     * 也不依赖任何外部美术资源 —— 符合"贴图可以不用"的要求。
     */
    const atlases: Record<TreeSpecies, THREE.DataTexture> = {
      pine: this.track(createLeafAtlas('pine')),
      broadleaf: this.track(createLeafAtlas('broadleaf')),
      birch: this.track(createLeafAtlas('birch')),
      bamboo: this.track(createLeafAtlas('bamboo')),
      willow: this.track(createLeafAtlas('willow')),
    };

    // 2. 共享几何（每个变体只建一次）
    const trunkGeos: Record<string, THREE.BufferGeometry> = {};
    const cardGeos: Record<string, THREE.BufferGeometry> = {};
    for (const s of this.slots) {
      if (s.instances.length === 0) continue;
      const key = `${s.species}-${s.variant}`;
      const built = s.species === 'pine'
        ? buildPine(s.variant)
        : s.species === 'birch'
          ? buildBirch(s.variant)
          : s.species === 'bamboo'
            ? buildBamboo(s.variant)
            : s.species === 'willow'
              ? buildWillow(s.variant)
              : buildBroadleaf(s.variant);
      trunkGeos[key] = this.track(built.trunk);
      cardGeos[key] = this.track(built.cards);
    }

    // 3. 材质（每个物种一套，变体间共享）
    /**
     * 树皮：用顶点色，不挂贴图。
     *
     * `vertexColors: true` 让几何自带的 color 属性生效 ——
     * 树干几何在 CurvedTube 里已经把 bark 色写进每个顶点。
     * roughness 0.92：树皮是粗糙的，给低了会像塑料管。
     */
    const barkMats: Record<TreeSpecies, THREE.MeshStandardMaterial> = {
      pine: this.track(new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.92, metalness: 0,
      })),
      broadleaf: this.track(new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.9, metalness: 0,
      })),
      birch: this.track(new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.88, metalness: 0,
      })),
      /**
       * 竹竿：粗糙度 0.55 —— 竹表皮带一层蜡质硅化层，
       * 是这几种植物里唯一"发亮"的茎。给成树皮的 0.9 会立刻
       * 变成"枯枝丛"；给到 0.3 又像塑料管。
       */
      bamboo: this.track(new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.55, metalness: 0,
      })),
      /// 柳树皮：灰褐、纹理粗糙（比阔叶略亮一档，柳皮偏灰）
      willow: this.track(new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.88, metalness: 0,
      })),
    };

    /**
     * 树干与树冠共用同一套风（treeWind.ts）。
     *
     * 挂载点必须在建 InstancedMesh **之前**：onBeforeCompile 在首次渲染
     * 编译时才会被调用，先挂后渲染没有任何时序问题，但如果在网格建好、
     * 已经渲染过之后再挂，就得额外 dispose 程序缓存。
     */
    for (const species of ALL_SPECIES) {
      applyTrunkWind(barkMats[species], this.wind);
      this.barkMats[species] = barkMats[species];
    }

    const leafMats: Record<TreeSpecies, THREE.MeshStandardMaterial> = {
      pine: this.track(new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0 })),
      broadleaf: this.track(new THREE.MeshStandardMaterial({ roughness: 0.84, metalness: 0 })),
      birch: this.track(new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0 })),
      bamboo: this.track(new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0 })),
      willow: this.track(new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 })),
    };
    applyFoliageShader(
      leafMats.pine, atlases.pine, FOLIAGE_PALETTES.pine, 'pine',
      this.leafSeason.pine, this.wind, this.sun,
    );
    applyFoliageShader(
      leafMats.broadleaf, atlases.broadleaf, FOLIAGE_PALETTES.broadleaf, 'broadleaf',
      this.leafSeason.broadleaf, this.wind, this.sun,
    );
    applyFoliageShader(
      leafMats.birch, atlases.birch, FOLIAGE_PALETTES.birch, 'birch',
      this.leafSeason.birch, this.wind, this.sun,
    );
    applyFoliageShader(
      leafMats.bamboo, atlases.bamboo, FOLIAGE_PALETTES.bamboo, 'bamboo',
      this.leafSeason.bamboo, this.wind, this.sun,
    );
    applyFoliageShader(
      leafMats.willow, atlases.willow, FOLIAGE_PALETTES.willow, 'willow',
      this.leafSeason.willow, this.wind, this.sun,
    );
    this.leafMats.pine = leafMats.pine;
    this.leafMats.broadleaf = leafMats.broadleaf;
    this.leafMats.birch = leafMats.birch;
    this.leafMats.bamboo = leafMats.bamboo;
    this.leafMats.willow = leafMats.willow;

    /**
     * 树冠深度材质：让树冠真正投出带叶隙的影子。
     *
     * 深度 pass 不认识我们的 billboard 展开，直接用默认深度材质
     * 会把每张 card 退化成零面积点 —— 树冠完全无影（这正是
     * "树像贴纸浮在草地上"的元凶之一）。这里给每个物种配一份
     * 复刻了展开 + 风弯 + 叶形 alpha 掩码的 MeshDepthMaterial，
     * 影子边缘因此带叶片空隙，而不是一块整齐的圆斑。
     */
    for (const species of ALL_SPECIES) {
      this.depthMats[species] = this.track(
        createFoliageDepthMaterial(atlases[species], species, this.wind),
      );
    }

    // 4. 建实例化网格
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    for (const s of this.slots) {
      if (s.instances.length === 0) continue;
      const key = `${s.species}-${s.variant}`;
      const count = s.instances.length;

      const trunkMesh = new THREE.InstancedMesh(trunkGeos[key], barkMats[s.species], count);
      const cardMesh = new THREE.InstancedMesh(cardGeos[key], leafMats[s.species], count);

      trunkMesh.name = `tree-trunk-${key}`;
      cardMesh.name = `tree-crown-${key}`;

      /**
       * 每棵树的叶色偏移（用户："树叶的颜色能多种吗"）。
       *
       * 做成 **per-instance attribute** 而不是多套材质：
       * 多套材质会把 draw call 从 6 组翻成 12 组，而且换色要重建材质；
       * 一个 float 属性只占 count×4 字节，片元里查一次色阶表就行。
       * 属性挂在**该变体独有的** card 几何上（每个 variant 一份几何），
       * 所以不同变体之间不会互相覆盖。
       */
      const tints = new Float32Array(count);
      for (let i = 0; i < count; i++) tints[i] = s.instances[i].foliageTint;
      cardGeos[key].setAttribute('aFoliageTint', new THREE.InstancedBufferAttribute(tints, 1));

      /**
       * 花树编码（0 普通 / 1 蓝花楹 / 2 海棠）。整冠花色由片元在
       * 季节 accent 之后叠绝对色，这里只负责把"这棵是什么花树"
       * 传到 GPU —— 与 aFoliageTint 同一份实例流，同生同灭，
       * 不额外拆批次。
       */
      const blossoms = new Float32Array(count);
      for (let i = 0; i < count; i++) blossoms[i] = s.instances[i].blossom ?? 0;
      cardGeos[key].setAttribute('aBlossom', new THREE.InstancedBufferAttribute(blossoms, 1));

      for (let i = 0; i < count; i++) {
        const t = s.instances[i];
        /// y 用地形快照（山坡上的树要长在坡上，见 TreeDef.y）
        pos.set(t.x, t.y, t.z);
        q.setFromAxisAngle(up, t.rotY);
        /**
         * 千年古树用非均匀缩放（水平放大、垂直压低）；
         * 普通树没有 scaleXZ/scaleY，退回 uniform scale。
         */
        scl.set(t.scaleXZ ?? t.scale, t.scaleY ?? t.scale, t.scaleXZ ?? t.scale);
        m.compose(pos, q, scl);
        trunkMesh.setMatrixAt(i, m);
        cardMesh.setMatrixAt(i, m);
      }
      trunkMesh.instanceMatrix.needsUpdate = true;
      cardMesh.instanceMatrix.needsUpdate = true;

      /**
       * 阴影：树干与树冠都投射。
       *
       * 树冠的 card 几何 4 顶点位置相同（展开靠 shader），
       * 所以 castShadow 必须配 `customDepthMaterial`
       * （见上方 depthMats）：默认深度材质不认识展开逻辑，
       * 每张卡在阴影贴图里退化成零面积点，白跑一遍深度 pass。
       */
      trunkMesh.castShadow = true;
      trunkMesh.receiveShadow = true;
      cardMesh.castShadow = true;
      cardMesh.receiveShadow = true;
      cardMesh.customDepthMaterial = this.depthMats[s.species];

      /**
       * 视锥剔除：保留，但把包围球放大。
       *
       * InstancedMesh 的剔除用的是几何的 boundingSphere × 实例变换，
       * 而 card 几何的 position 全是"卡中心"（真实散布在树冠体积内），
       * 但顶点着色器会把它们展开成 ±0.5×size 的四边形 ——
       * 几何本身不知道这件事，所以 computeBoundingSphere 算出的球偏小，
       * 树冠会在屏幕边缘被误剔除（表现为"转头时树冠一闪一闪消失"）。
       *
       * 用 applyMatrix4 缩放，而不是 sphere.scale ——
       * Three 的 Sphere 没有 scale 方法，只有 applyMatrix4。
       */
      const bs = cardGeos[key].boundingSphere;
      if (bs) {
        bs.applyMatrix4(new THREE.Matrix4().makeScale(1.35, 1.35, 1.35));
      }

      this.root.add(trunkMesh);
      this.root.add(cardMesh);
      s.trunkMesh = trunkMesh;
      s.cardMesh = cardMesh;
    }

    void this.shadowMapSizeHint;
  }

  /** 树木实例总数（诊断用）。 */
  get treeCount(): number {
    return TREES.length;
  }

  /** 实际 draw call 数（诊断用）。 */
  get drawCalls(): number {
    let n = 0;
    for (const s of this.slots) {
      if (s.trunkMesh) n++;
      if (s.cardMesh) n++;
    }
    return n;
  }

  /**
   * 季节：树冠色相 + 落叶比例。
   *
   * 只改 uniform，不重建几何、不重新编译 —— 切季是即时的。
   * 落叶靠片元 `discard` 整卡剔除（见 foliageShader），
   * 所以 draw call 不变，代价只落在那部分被丢掉的片元上。
   *
   * `tint` 是**乘在每棵树的叶色阶之上**的倍率：每棵树自己的
   * `aFoliageTint` 决定它是冷深绿还是秋黄，季节决定整体往哪边偏
   * （春偏黄绿、夏压红提绿、冬偏冷）。两层叠加才不会"一换季所有树一个色"。
   */
  setSeason(
    tint: [number, number, number],
    keep: Record<TreeSpecies, number>,
    accent?: SeasonAccent,
  ): void {
    for (const species of ALL_SPECIES) {
      const st = this.leafSeason[species];
      st.tint.set(tint[0], tint[1], tint[2]);
      st.keep = Math.min(1, Math.max(0, keep[species]));

      /**
       * 强调树只作用于阔叶。
       *
       * 松树的 `foliageTint` 上限是 0.5（见 levelLayout），阈值给在 0.7 以上
       * 时它本来就不会被选中；白桦的 tint 上限到 0.88，**会**越过阈值 ——
       * 所以这里必须显式限定物种，而不是靠阈值兜底，
       * 否则春天会出现"开粉花的白桦"这种明显错误的画面。
       */
      if (species === 'broadleaf' && accent?.color) {
        st.accentColor.set(accent.color[0], accent.color[1], accent.color[2]);
        st.accentStart = accent.start;
        st.accentAmount = accent.strength;
      } else {
        st.accentAmount = 0;
        st.accentStart = 1;
      }

      /**
       * 编译后的 uniform 要跟着改（数字不是引用）。
       *
       * 材质可能还没编译（进游戏前就切了季节），此时 userData 里没有
       * uniforms —— 跳过即可：`leafSeason` 已经是最新值，
       * 首次编译时 `applyFoliageShader` 会用它初始化。
       */
      const u = this.leafMats[species]?.userData.foliageUniforms as
        | { uLeafKeep?: { value: number }; uAccentStart?: { value: number }; uAccentAmount?: { value: number } }
        | undefined;
      if (u?.uLeafKeep) u.uLeafKeep.value = st.keep;
      if (u?.uAccentStart) u.uAccentStart.value = st.accentStart;
      if (u?.uAccentAmount) u.uAccentAmount.value = st.accentAmount;
    }
  }

  /**
   * 风力（0.2~2.2 倍率，来自玩家设置）。
   *
   * ## 为什么是指数而不是线性
   *
   * 玩家感觉"风不明显"的根因不是幅度小，而是**线性映射下最大档只比标准档
   * 大一倍**：0.2 → 1.0 已经是 5 倍差，1.0 → 2.2 只多 1.2 倍，
   * 于是"拉到最大"几乎看不出变化（用户原话：哪怕拉到最大值也不明显）。
   * 用 scale^1.8 之后最大档是标准档的 4 倍、最小档的 19 倍，
   * 滑块末端才有"明显在刮风"的观感。
   *
   * 基准 0.075m 对应标准风：6m 高的树冠顶端位移约 0.2m（约 2°），
   * 属于"有风但不夸张"。最大档 0.30m × 2.8 ≈ 0.85m（约 8°），
   * 加上两个正弦分量的包络，观感是明显的强风。
   *
   * 上限压在 0.85m 是刻意的：树干是刚性的（另一套材质，不参与位移），
   * 树冠相对树干位移超过 1m 就会看出"树冠脱离了树干"。
   */
  setWind(scale: number, dirX: number, dirZ: number): void {
    const s = Math.min(2.2, Math.max(0.2, scale));
    this.wind.dir.set(dirX, dirZ);
    const len = this.wind.dir.length();
    if (len > 1e-6) this.wind.dir.multiplyScalar(1 / len);
    this.wind.strength = 0.075 * Math.pow(s, 1.8);
    this.writeWindUniforms();
  }

  /**
   * 推进摆动时间（每帧，用**视觉时钟**）。
   *
   * 必须用 `elapsedSeconds` 而不是 `performance.now()`：
   * `__fps.freezeClock()` 之后树也要停住，否则验收截图差分里
   * 满屏树冠都在动，"开/关某个效果"的对比全被噪声吃掉。
   */
  updateWind(seconds: number): void {
    this.wind.time = seconds;
    this.writeWindUniforms();
  }

  /**
   * 太阳状态（每帧，来自天气系统）：树冠透光的输入。
   *
   * `dir` 用**指向太阳的方向**（= -光照方向），与 `uSunDirW` 的语义
   * 在 shader 侧 `dot(cardView, -normalize(uSunDirW))` 对得上。
   * `colorK` 是调过系数的太阳色：透光亮度不能等于直射亮度，
   * 否则逆光时整棵树像发光体 —— 系数与地被透光同一套公式，
   * 保证"草地接光"和"树叶接光"观感一致。
   */
  setSun(dir: readonly [number, number, number], color: readonly [number, number, number], intensity: number): void {
    this.sun.dir.set(dir[0], dir[1], dir[2]);
    if (this.sun.dir.lengthSq() > 1e-8) this.sun.dir.normalize();
    const k = Math.min(0.7, Math.max(0.18, intensity * 0.15));
    this.sun.colorK.set(color[0] * k, color[1] * k, color[2] * k);
  }

  /**
   * 把数字型风参数写进两套材质的 uniform。
   *
   * `dir` 是共享 Vector2，不需要写；`strength`/`time` 是数字，
   * 在编译前写入会落空（材质还没 uniforms），所以**每帧都写一遍** ——
   * 这样"进游戏前就拖滑块"和"进游戏后再拖"走同一条路，不会有死角。
   */
  private writeWindUniforms(): void {
    type WindUniforms = {
      uWindStrength?: { value: number };
      uWindTime?: { value: number };
    };
    for (const species of ALL_SPECIES) {
      /// 三套材质（树冠颜色 / 树干 / 树冠深度）写的必须是**同一批数字**；
      /// 深度材质若掉帧不同步，影子会随生长动画和树冠脱节。
      const list: (WindUniforms | undefined)[] = [
        this.leafMats[species]?.userData.foliageUniforms as WindUniforms | undefined,
        this.barkMats[species]?.userData.treeWindUniforms as WindUniforms | undefined,
        this.depthMats[species]?.userData.foliageDepthUniforms as WindUniforms | undefined,
      ];
      for (const u of list) {
        if (!u) continue;
        if (u.uWindStrength) u.uWindStrength.value = this.wind.strength;
        if (u.uWindTime) u.uWindTime.value = this.wind.time;
      }
    }
  }

  /**
   * 树冠 / 树干两套材质实际拿到的风参数（验收用）。
   *
   * 这两组数字**必须相等**：它们描述的是同一阵风。曾经树冠有风、
   * 树干没有，结果大树一吹树叶就整块飘离树干（用户实拍发现）。
   * 一条结构性断言比"看起来对"可靠：以后谁改了其中一边的写入路径，
   * 这个 getter 立刻暴露 `trunkStrength === null` 或数值不等。
   */
  get windCoherence(): {
    crownStrength: number | null;
    trunkStrength: number | null;
    crownTime: number | null;
    trunkTime: number | null;
    trunkPatched: boolean;
  } {
    type U = { uWindStrength?: { value: number }; uWindTime?: { value: number } };
    const crown = this.leafMats.broadleaf?.userData.foliageUniforms as U | undefined;
    const trunk = this.barkMats.broadleaf?.userData.treeWindUniforms as U | undefined;
    return {
      crownStrength: crown?.uWindStrength?.value ?? null,
      trunkStrength: trunk?.uWindStrength?.value ?? null,
      crownTime: crown?.uWindTime?.value ?? null,
      trunkTime: trunk?.uWindTime?.value ?? null,
      trunkPatched: trunk !== undefined,
    };
  }

  /** 当前风通道（诊断/验收用）。 */
  get windInfo(): { dir: [number, number]; strength: number; time: number } {
    return {
      dir: [this.wind.dir.x, this.wind.dir.y],
      strength: this.wind.strength,
      time: this.wind.time,
    };
  }

  /** 当前季节通道（诊断/验收用）。 */
  get seasonState(): {
    tint: [number, number, number];
    keep: Record<TreeSpecies, number>;
    accent: { color: [number, number, number] | null; start: number; amount: number };
  } {
    const t = this.leafSeason.broadleaf.tint;
    const a = this.leafSeason.broadleaf;
    return {
      tint: [t.x, t.y, t.z],
      keep: {
        pine: this.leafSeason.pine.keep,
        broadleaf: this.leafSeason.broadleaf.keep,
        birch: this.leafSeason.birch.keep,
        bamboo: this.leafSeason.bamboo.keep,
        willow: this.leafSeason.willow.keep,
      },
      accent: {
        color:
          a.accentAmount > 0 ? [a.accentColor.x, a.accentColor.y, a.accentColor.z] : null,
        start: a.accentStart,
        amount: a.accentAmount,
      },
    };
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.root.clear();
  }
}