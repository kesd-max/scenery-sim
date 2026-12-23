/**
 * 树冠着色（程序化，零美术资源）。
 *
 * ## 移植来源
 *
 * 改装自参考项目 「trees_foliage.js」 的 leaf 程序（1750~1802 行）：
 * - 4 段 cel 分层（阴影 / 中间调 / 受光 / 轮廓光）
 * - 内部 AO（`vInnerAO`，来自几何的 `aCardOff.z`）
 * - 每卡色相微扰、叶图集 R 通道做叶内明暗
 *
 * ## 与参考项目的关键差异
 *
 * 参考项目是 WebGL2 裸管线，手写 PBR + 手写阴影采样。
 * 我们挂在 Three.js 的 MeshStandardMaterial 上，**保留**：
 * 真实 shadowMap、真实 scene.environment（IBL）、真实雾。
 *
 * 这是刻意取舍：手写光照与近景 PBR 的色差极难对齐
 * （远景地形那次自写光照与标准材质差 114 个色阶），
 * 而树是"要被阳光照亮的东西"，必须与建筑/地面用同一套光。
 *
 * ## billboard 的三个坑（全部实测踩过）
 *
 * 1. **不能在 `begin_vertex` 里改 `transformed`**。
 *    用 InstancedMesh 时，实例矩阵是在 `project_vertex` 里
 *    `instanceMatrix * mvPosition` 才乘进去的，
 *    而 object 空间里的"上"也不一定是世界上的。
 *    在 `transformed` 阶段算世界坐标会得到"没乘实例矩阵"的位置 ——
 *    所有树的树冠会叠在原点。
 *    正确做法是在 `project_vertex` 里、**实例矩阵之后**展开。
 *
 * 2. **阴影通道会退化成零面积**。card 几何里 4 个顶点位置完全相同
 *    （展开靠 shader），而 shadow pass 用的是另一套 depth 材质，
 *    它不知道我们的展开逻辑 → 阴影贴图里每张卡都是一个点。
 *    修法见 `createFoliageDepthMaterial`：给树冠配一份**复刻展开逻辑**
 *    的自定义深度材质（顺带复刻风弯与叶形 alpha 掩码，影子带叶隙）。
 *    树冠投影是植被"落地"的关键 —— 没有树冠影，草地永远整片同亮，
 *    树像贴纸一样浮在地面上。
 *
 * 3. **屏幕对齐 vs Y 轴锁定**。纯屏幕对齐（视图空间 XY 展开）会让卡
 *    跟着俯仰转。对树叶这种小卡完全没问题 —— 这是业界标准做法，
 *    而且比 Y 轴锁定便宜得多（不用 inverse 矩阵）。
 *    真正的问题是"卡特别大"时才会看出翻倒，我们的卡最大约 1.5m，
 *    FPS 视距下不可察。
 */

import * as THREE from 'three';
import { TREE_WIND_GLSL, type FoliageWindState } from './treeWind';

/**
 * 树的台风状态定义在 treeWind.ts（树干与树冠共用），这里转出去，
 * 免得调用方为了一个类型再引一个文件。
 */
export type { FoliageWindState } from './treeWind';

/** 松针与阔叶用同一份着色器，靠 uniform 换配色。 */
export interface FoliagePalette {
  /** 阴影色（树冠深处） */
  shadow: THREE.Vector3;
  /** 中间调（主体颜色） */
  mid: THREE.Vector3;
  /** 受光色（顶部/外缘） */
  lit: THREE.Vector3;
}

/**
 * 树冠的太阳状态（透光项用，与 FoliageWindState 同一套"共享对象"思路）。
 *
 * `dir` 是世界空间太阳方向（单位向量），`colorK` 是"太阳色 × 强度 ×
 * 经验系数" —— 树冠是标准材质，直射光由 Three 的光照管线负责，
 * 这个状态只喂了**透光**这一件事：逆光时叶片透出的光。
 */
export interface FoliageSunState {
  dir: THREE.Vector3;
  colorK: THREE.Vector3;
}

/**
 * 季节对树冠的两个通道。
 *
 * 做成一个**共享可变对象**而不是往 material 上塞值：
 * 材质是 onBeforeCompile 时才创建 uniforms 的（首次渲染前不存在），
 * 若玩家在编译之前就切季节，写 material.userData 会落空。
 * 这个对象在材质创建前就存在，`applyFoliageShader` 把它作为 uniform
 * 的初始值，`setSeason` 又直接改它 —— 两条路径都不会漏。
 *
 * - `tint`：色相倍率（乘在每棵树的叶色阶之上）
 * - `keep`：保留的树冠卡片比例，冬天阔叶树落叶靠**整卡剔除**
 */
export interface FoliageSeasonState {
  tint: THREE.Vector3;
  keep: number;
  /**
   * 强调树（樱花 / 枫）的受光色 + 阈值 + 强度。
   *
   * `color` 是**绝对反照率**而不是倍率：樱花粉没法从"深绿 × 某个系数"
   * 得到（绿色通道的主导地位乘不掉），必须直接给一个色。
   */
  accentColor: THREE.Vector3;
  accentStart: number;
  accentAmount: number;
}

/**
 * 树冠风状态（与 `FoliageSeasonState` 同一套"共享对象"思路）。
 *
 * ## 为什么树冠现在会动（以前是"实例化静态几何，不动"）
 *
 * 树冠的每张卡在顶点着色器里按 `aCardOff` 展开成 billboard，
 * 卡的**中心**来自 `transformed`（经 instanceMatrix 变换），
 * 所以只要在 `begin_vertex` 里按高度加权地推一下 `transformed`，
 * 整丛树冠就会跟着弯。曾经的判断"实例化几何做不了风"是错的：
 * 不需要骨骼，只需要一个按高度加权的位移场。
 *
 * ## 位移场与树干**共用**（见 treeWind.ts）
 *
 * 一开始只给树冠加位移，结果大风下树叶整块飘离树干（用户实测发现）。
 * 现在树冠与树皮都调同一个 `fpsTreeBend`，接口结构上不可能脱节。
 */

/**
 * 秋季冷绿配色（线性空间反照率）。
 *
 * 从参考截图反推：那片林地实测 `rgb(105,133,125)` 是青绿、低饱和、偏暗。
 *
 * 关键：这是**反照率**不是最终像素，它还要乘阳光。
 * 阳光本身是暖的（染色比 r:g:b ≈ 1.09:1:0.79），
 * 所以反照率必须反向偏蓝绿，最终像素才落在青绿上。
 *
 * 三档比例关系（参考项目同款）：shadow ≈ lit × 0.25，mid ≈ lit × 0.60。
 * 这个"三档差约 4 倍"是 cel 分层有立体感的关键；
 * 差距给小了（0.7 倍）就变成一团平色饼。
 */
export const FOLIAGE_PALETTES: Record<'pine' | 'broadleaf' | 'birch' | 'bamboo' | 'willow', FoliagePalette> = {
  pine: {
    shadow: new THREE.Vector3(0.0135, 0.0330, 0.0270),
    mid: new THREE.Vector3(0.0300, 0.0705, 0.0525),
    lit: new THREE.Vector3(0.0530, 0.1180, 0.0850),
  },
  broadleaf: {
    // 阔叶偏黄一点（秋季将落），但仍在青绿族里，不是金黄
    shadow: new THREE.Vector3(0.0180, 0.0330, 0.0180),
    mid: new THREE.Vector3(0.0400, 0.0750, 0.0345),
    lit: new THREE.Vector3(0.0720, 0.1250, 0.0520),
  },
  birch: {
    // 白桦：亮黄绿（比阔叶浅、比阔叶黄）。三档比例仍是 lit×0.25/×0.60，
    // 立体感与另外两种一致，只是整体提亮——绿叶薄、逆光透亮是白桦的标志
    shadow: new THREE.Vector3(0.0165, 0.0300, 0.0120),
    mid: new THREE.Vector3(0.0420, 0.0760, 0.0300),
    lit: new THREE.Vector3(0.0820, 0.1280, 0.0470),
  },
  bamboo: {
    /**
     * 竹：比白桦再亮一档、更黄的"嫩竹绿"。
     *
     * 竹林的观感来自**透光**：正午站在竹丛下，叶片是被太阳穿透的
     * 黄绿色，而不是阔叶那种沉绿。lit 给到 0.098/0.150/0.043
     * 是"阳光下的竹叶"，shadow 仍保持绿主导（竹林下部不是黑的，
     * 是层层叶影的暗绿）。三档比例与其余物种一致，
     * 否则 cel 立体感会跟旁边的树脱节。
     */
    shadow: new THREE.Vector3(0.0180, 0.0340, 0.0120),
    mid: new THREE.Vector3(0.0480, 0.0850, 0.0260),
    lit: new THREE.Vector3(0.0980, 0.1500, 0.0430),
  },
  willow: {
    /**
     * 垂柳：偏黄的嫩柳绿，比竹再绿一档（竹偏黄、柳偏"青绿里带黄"）。
     *
     * 柳帘是一层层的薄叶，逆光下整条帘子会透亮 —— 三档整体比竹
     * 再亮一档（lit 0.105/0.165/0.055），否则垂下来的帘子会沉进
     * 树冠阴影里，远看只剩一团黑绿，完全读不出"柳"。
     * 三档比例仍是 lit×0.25 / ×0.60，cel 立体感与旁边树种一致。
     */
    shadow: new THREE.Vector3(0.0190, 0.0370, 0.0140),
    mid: new THREE.Vector3(0.0500, 0.0920, 0.0320),
    lit: new THREE.Vector3(0.1050, 0.1650, 0.0550),
  },
};

/**
 * 给树冠材质打补丁。
 *
 * 注入三处：
 * 1. `project_vertex` —— 展开 card（必须在实例矩阵之后，见文件头坑 1）
 * 2. `color_fragment` —— 整段替换反照率：cel 三档 × 内部 AO × 叶内明暗
 * 3. `alphatest_fragment` —— 用叶图集 G 通道做 alpha 裁剪
 *
 * 不用 `#include <map_fragment>` 读叶图集的原因：
 * 我们要 G 通道当掩码，而 Three 的 map 走 RGB×A，
 * 语义对不上，会得到"叶片全透明"或"全不透明"。
 */
export function applyFoliageShader(
  material: THREE.MeshStandardMaterial,
  atlas: THREE.Texture,
  palette: FoliagePalette,
  tag: string,
  season: FoliageSeasonState,
  /**
   * 风：树冠摆动。
   *
   * 传**共享状态对象**而不是三个数字：`dir` 是同一个 Vector2，
   * 直接当 uniform 的 value 用（改对象即改 uniform）；
   * `strength` / `time` 是数字，靠 `material.userData.foliageUniforms`
   * 在每帧由 `VegetationField.updateWind` 写回。
   *
   * 之所以必须共享：松树与阔叶是两套材质、两套 uniform 表，
   * 各拿一份副本就一定会漂移（改了一边忘了另一边 →
   * "松树不动、阔叶在摇"这种极难查的不一致）。
   */
  wind: FoliageWindState,
  /**
   * 太阳：透光项（逆光发亮）。与 wind 一样传共享对象 ——
   * 两套物种材质引用同一份 dir/colorK，不可能出现
   * "松树透光色温跟阔叶不一样"这种漂移。
   */
  sun: FoliageSunState,
): void {
  material.map = atlas;
  material.transparent = false;
  // card 会被随机旋转，背面也要能看到
  material.side = THREE.DoubleSide;
  // 真正的判据在注入代码里；这里非零只是让 Three 保留 alpha 分支
  material.alphaTest = 0.01;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLeafAtlas = { value: atlas };
    shader.uniforms.uColShadow = { value: palette.shadow };
    shader.uniforms.uColMid = { value: palette.mid };
    shader.uniforms.uColLit = { value: palette.lit };
    /// 季节通道：tint 与 state 共享同一个 Vector3（改 state 即改 uniform）
    shader.uniforms.uSeasonTint = { value: season.tint };
    shader.uniforms.uLeafKeep = { value: season.keep };
    /// 强调树（樱花 / 枫）：受光色 / 阈值 / 强度
    shader.uniforms.uAccentColor = { value: season.accentColor };
    shader.uniforms.uAccentStart = { value: season.accentStart };
    shader.uniforms.uAccentAmount = { value: season.accentAmount };
    /// 风：dir 直接引用共享 Vector2（改对象即改 uniform）
    shader.uniforms.uWindDir = { value: wind.dir };
    shader.uniforms.uWindStrength = { value: wind.strength };
    shader.uniforms.uWindTime = { value: wind.time };
    /// 太阳（透光）：同样引用共享对象
    shader.uniforms.uSunDirW = { value: sun.dir };
    shader.uniforms.uSunColorK = { value: sun.colorK };
    /**
     * 把编译后的 uniforms 挂到材质上，供 `setSeason` 改 `uLeafKeep`
     * （数字不是引用，必须走 uniform 对象）。
     */
    material.userData.foliageUniforms = shader.uniforms;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        attribute vec3 aCardOff;
        /**
         * 每棵树的叶色偏移 0~1（由 TreeDef.foliageTint 生成）。
         * 缺省几何没有这个属性时 WebGL 给 0 —— 即"冷深绿"，
         * 不会出现全黑或 NaN。
         */
        attribute float aFoliageTint;
        /**
         * 蓝花楹标记（0/1，来自 TreeDef.blossom）。
         * 与 aFoliageTint 同一条实例流，不参与色阶查表 ——
         * 只用来看"这棵树要不要整冠铺花色"。
         */
        attribute float aBlossom;
        /** 风：方向 / 位移 / 时间的 uniform 与弯曲函数（与树干共用一份） */
        ${TREE_WIND_GLSL}
        varying vec3 vCardNrm;
        varying float vInnerAO;
        varying float vTint;
        varying float vBlossom;
        /** 卡片中心的世界坐标（透光的方向判定用） */
        varying vec3 vCardWorld;
        /**
         * 每张卡一个稳定的随机数（0~1），供季节做"整卡剔除"。
         *
         * 种子必须掺入**实例的世界位置**：只用 aCardOff.xy 的话，
         * 同一变体的所有树会算出同一组随机数 → 每棵树掉的是同一批位置的
         * 卡片，远看像所有树共用一张"冬天剪影"。
         */
        varying float vCardRand;`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        // 法线转到世界空间，供片元做"朝上程度"判定
        vCardNrm = normalize(mat3(modelMatrix) * objectNormal);
        vInnerAO = aCardOff.z;
        vTint = aFoliageTint;
        vBlossom = aBlossom;
        #ifdef USE_INSTANCING
          vec3 vInstPos = instanceMatrix[3].xyz;
        #else
          vec3 vInstPos = vec3(0.0);
        #endif
        vCardRand = fract(sin(dot(aCardOff.xy + vInstPos.xz, vec2(12.9898, 78.233))) * 43758.5453);

        /**
         * 风：树冠跟着树干一起弯。
         *
         * 位移场在 treeWind.ts，树干材质调的是**同一个函数**——
         * 两边各写一份会出现"树冠平移、树干不动"，也就是用户看到的
         * "树叶整体离开树干"。这里只负责把实例位置传进去做相位。
         *
         * 再加一层**逐卡颤动**：弯曲是整棵树级别的低频动作，
         * 叶片之间还需要各自的小幅高频抖动（阵风扫过时叶面翻动的观感）。
         * 幅度乘 uWindStrength，无风时必须完全静止 ——
         * 设置里拖到最小却还在动，就是假生效。
         */
        transformed = fpsTreeBend(transformed, vec2(vInstPos.x, vInstPos.z));
        float cardFlutter = uWindStrength * vCardRand;
        transformed += vec3(
          sin(uWindTime * 3.7 + aCardOff.x * 3.1 + aCardOff.y * 2.3),
          sin(uWindTime * 5.1 + aCardOff.y * 2.7 + aCardOff.x * 1.3) * 0.5,
          cos(uWindTime * 3.3 + aCardOff.x * 2.3 + aCardOff.y * 2.9)
        ) * (0.22 * cardFlutter);

        /**
         * 卡片中心的世界坐标（透光的方向判定用）。
         * 必须在实例矩阵之后取 —— 与"坑 1"同一个原因。
         */
        vec4 cardWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cardWorld = instanceMatrix * cardWorld;
        #endif
        vCardWorld = (modelMatrix * cardWorld).xyz;`,
      )
      /**
       * 展开 card。这是整个树冠渲染的核心一行改动。
       *
       * Three 原版：
       *   vec4 mvPosition = vec4(transformed, 1.0);
       *   #ifdef USE_INSTANCING
       *     mvPosition = instanceMatrix * mvPosition;
       *   #endif
       *   mvPosition = modelViewMatrix * mvPosition;
       *   gl_Position = projectionMatrix * mvPosition;
       *
       * 我们在 viewMatrix 之后、projectionMatrix 之前加上 aCardOff，
       * 于是偏移量在**视图空间**里生效 —— 也就是屏幕对齐的 billboard。
       *
       * 视图空间 XY 的 1 单位 = 世界 1 单位（视图矩阵是刚体变换，不缩放），
       * 所以 aCardOff 的米数可以直接用，不需要按距离补偿。
       */
      .replace(
        '#include <project_vertex>',
        /* glsl */ `vec4 mvPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        mvPosition.xy += aCardOff.xy;
        gl_Position = projectionMatrix * mvPosition;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform sampler2D uLeafAtlas;
        uniform vec3 uColShadow;
        uniform vec3 uColMid;
        uniform vec3 uColLit;
        uniform vec3 uSeasonTint;
        uniform float uLeafKeep;
        uniform vec3 uAccentColor;
        uniform float uAccentStart;
        uniform float uAccentAmount;
        uniform vec3 uSunDirW;
        uniform vec3 uSunColorK;
        varying vec3 vCardNrm;
        varying float vInnerAO;
        varying float vTint;
        varying float vBlossom;
        varying vec3 vCardWorld;
        varying float vCardRand;`,
      )
      /**
       * 反照率整段替换。
       *
       * 这段在 `map_fragment` 之后，`diffuseColor` 已是 color × map。
       * 我们整段覆盖 —— 要的是自己算的 cel 配色，不是贴图 × tint。
       */
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          /**
           * 季节落叶：**整卡剔除**。
           *
           * 冬天阔叶树只剩 30% 的卡片 —— 视觉上是"叶子掉光了，剩下枝干
           * 和几片残叶"，而不是"所有叶子变小"（后者看起来像树生病了）。
           * 松树常绿，keep = 0.9，只掉少量老针。
           *
           * discard 放在采样之前：被剔掉的卡片不应该付出贴图采样成本，
           * 而树冠的 overdraw 恰恰是这类场景最贵的一项。
           */
          if (vCardRand > uLeafKeep) discard;

          vec4 leafTex = texture2D(uLeafAtlas, vMapUv);

          /**
           * 假 NdotL：只用卡的朝上程度。
           *
           * 不能用真正的光照方向算 —— billboard 的法线是人为给的，
           * 与真实光角无关，用真实光照会让整片树冠随太阳角度整体跳变。
           * cel shading 要的恰恰是"明暗关系稳定"。
           */
          float upness = clamp(vCardNrm.y * 0.5 + 0.5, 0.0, 1.0);
          float shade = clamp((upness * 0.62 + 0.22) * vInnerAO, 0.0, 1.0);

          // 叶图集 R 通道：同一张卡内的叶片明暗差（避免整张卡一个色）
          float leafMicro = 0.80 + 0.36 * leafTex.r;

          // 三档插值：先 shadow→mid，再 mid→lit
          float tMid = smoothstep(0.20, 0.38, shade);
          float tLit = smoothstep(0.56, 0.72, shade);

          vec3 col = mix(uColShadow, uColMid, tMid);
          col = mix(col, uColLit, tLit);

          /**
           * 每棵树的叶色偏移（用户："树叶的颜色能多种吗"）。
           *
           * 五档色阶：冷青绿 → 深绿 → 基准 → 黄绿 → 橙金。乘在反照率上，
           * 所以明暗关系（cel 三档）完全不受影响 —— 只是换个色相。
           *
           * 为什么是"乘一个 tint"而不是"换一套 palette"：
           * palette 换掉会把 shadow/mid/lit 三档的比例也改掉，
           * 树与树之间会出现"有的树像塑料、有的树像实物"；
           * 乘 tint 保证所有树的明暗结构一致，只有色相不同。
           *
           * 五档而不是四档（用户："春夏秋的植被颜色多一点"）：
           * 四档时相邻两棵树最多差 20% 色相，远看仍像同一片林；
           * 五档把两端拉开（冷青到橙金跨了 40%），林相才有"几棵树不同"
           * 的层次。再往上加档收益很小 —— 除非改变每棵树的构图，
           * 否则颜色差异会被距离与雾吃掉。
           */
          vec3 tintA = vec3(0.70, 0.98, 0.96); // 冷青绿（背阴/松林感）
          vec3 tintB = vec3(0.86, 1.02, 0.86); // 深绿
          vec3 tintC = vec3(1.00, 1.00, 1.00); // 基准（原配色）
          vec3 tintD = vec3(1.18, 1.06, 0.62); // 黄绿（开始转色）
          vec3 tintE = vec3(1.40, 0.90, 0.40); // 橙金（将落）
          vec3 tint;
          if (vTint < 0.22) tint = mix(tintA, tintB, vTint / 0.22);
          else if (vTint < 0.48) tint = mix(tintB, tintC, (vTint - 0.22) / 0.26);
          else if (vTint < 0.72) tint = mix(tintC, tintD, (vTint - 0.48) / 0.24);
          else tint = mix(tintD, tintE, (vTint - 0.72) / 0.28);

          diffuseColor.rgb = col * leafMicro * tint * uSeasonTint;

          /**
           * ---- 强调树：春天樱花 / 秋天红枫（用户："春天有樱花树，秋天有枫树"）----
           *
           * ## 为什么是"重着色"而不是"再乘一个 tint"
           *
           * 樱花粉的绿通道必须**低于**红通道，而基础配色是绿主导的
           * （lit 只有 0.072/0.125/0.052）—— 乘法只能把某一通道压下去，
           * 压不出"红比绿高两倍"。所以直接给一个绝对色，
           * 再按 cel 的相对亮度（k）铺出三档明暗：
           *
           *   k = 0.30（阴影） / 0.62（中间调） / 1.00（受光）
           *
           * 这个比例与 palette 的 shadow≈lit×0.25 / mid≈lit×0.60 对齐，
           * 于是强调树的立体感和旁边的普通树完全一致，
           * 不会出现"樱花树像一块平色贴纸"。
           *
           * 阈值判定用 vTint（每棵树的固定偏移），所以同一棵树
           * 在整个季节里都是樱花 / 枫，不会随视角闪烁。
           */
          float kShade = mix(0.30, 0.62, tMid);
          kShade = mix(kShade, 1.00, tLit);
          float accentW = smoothstep(uAccentStart, uAccentStart + 0.08, vTint) * uAccentAmount;
          vec3 accented = uAccentColor * kShade * leafMicro;
          diffuseColor.rgb = mix(diffuseColor.rgb, accented, accentW);

          /**
           * ---- 花树：整冠叠绝对色（1 = 蓝花楹紫，2 = 海棠粉）----
           *
           * 紫色与粉色都不可能从绿色树冠"乘"出来（缺蓝光通道），
           * 所以和樱花/枫同一手法：在色阶/季节之后叠**绝对色**，
           * 只乘 cel 明暗 kShade 与叶图集的微观明暗 leafMicro
           * （保住叶片质感）。排在 accent 之后：春樱秋枫先改色，
           * 花色最后覆盖整冠，花树在四季里都不被季节强调色串掉。
           *
           * ## 为什么用"编码值"而不是再加一个 attribute
           *
           * aBlossom 从 0/1 标记扩成 0/1/2 的花种编码：同一份实例流、
           * 同一个 varying、多一次比较，零额外带宽。再加一条 attribute
           * 要为每棵树多传一个 float，还要改深度材质那套顶点声明 ——
           * 花种是**离散枚举**，本来就不需要连续通道。
           *
           * 蓝花楹线性反照率取偏蓝的紫罗兰（sRGB 约 #8261cc）；
           * 海棠取偏暖的玫瑰粉（sRGB 约 #b8455f）—— 真实海棠是
           * "深粉红花梗 + 浅粉白花冠"，远景里读到的是前者压着后者，
           * 给太浅的白粉会在暖光下直接过曝成一团白雾。
           */
          float jacW = smoothstep(0.50, 0.90, vBlossom) * (1.0 - smoothstep(1.50, 1.90, vBlossom));
          float appleW = smoothstep(1.50, 1.90, vBlossom);
          vec3 jacCol = vec3(0.22, 0.12, 0.60) * kShade * leafMicro;
          vec3 appleCol = vec3(0.58, 0.17, 0.28) * kShade * leafMicro;
          diffuseColor.rgb = mix(diffuseColor.rgb, jacCol, jacW);
          diffuseColor.rgb = mix(diffuseColor.rgb, appleCol, appleW);

          /**
           * 每张卡的小亮度差（0.90~1.10）。
           *
           * cel 三档 + 叶图集明暗管的是"一张卡内部"，而树冠由
           * 170+ 张卡组成 —— 如果每张卡的平均亮度完全一样，
           * 近看树冠像一块平滑的色饼。三维噪声太贵，逐卡随机最划算。
           */
          diffuseColor.rgb *= 0.90 + 0.20 * vCardRand;
        }`,
      )
      /**
       * 逆光透光（注入 emissivemap_fragment 之后）。
       *
       * 太阳在树冠背后时叶片本应透光发亮（阔叶尤其明显，
       * 这是森林画面里最抓眼的自然现象之一）。
       *
       * 近似模型：视线越接近"正对太阳"（即相机朝太阳看、
       * 太阳在叶片背面），说明正在逆光看叶 —— 用对齐度做前向散射；
       * 越靠树冠上缘的卡越薄越亮（vCardNrm.y）。透出来的光乘叶片
       * 自身颜色 diffuseColor，所以深绿透出的仍是深绿光，
       * 樱花树透出的是粉光 —— 颜色语义自动成立。
       *
       * 注意注释里不能出现反引号（会截断模板字符串，check-glsl 会抓）。
       */
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        {
          vec3 cardView = normalize(cameraPosition - vCardWorld);
          float backlit = pow(clamp(dot(cardView, -normalize(uSunDirW)), 0.0, 1.0), 3.0);
          float thin = 0.35 + 0.65 * clamp(vCardNrm.y * 0.5 + 0.5, 0.0, 1.0);
          totalEmissiveRadiance += diffuseColor.rgb * uSunColorK * (backlit * thin);
        }`,
      )
      /**
       * alpha 裁剪：用 G 通道。
       *
       * 裁在 `alphatest_fragment` 这一处，而不是自己写 discard ——
       * Three 已经把 `USE_ALPHATEST` 的宏分支与 `alphaTest` uniform
       * 都准备好了，直接改 `diffuseColor.a` 就能复用它。
       *
       * 阈值随距离放宽：远处叶片只占几个像素，硬裁剪会逐帧闪烁。
       */
      .replace(
        '#include <alphatest_fragment>',
        /* glsl */ `{
          float camDist = length(vViewPosition);
          float cut = mix(0.42, 0.20, smoothstep(28.0, 150.0, camDist));
          float mask = texture2D(uLeafAtlas, vMapUv).g;
          if (mask < cut) discard;
          diffuseColor.a = 1.0;
        }`,
      );
  };

  /**
   * 独立的 program cache key。
   *
   * 两个物种用不同 palette，若 key 相同，Three 会共用同一份编译产物
   * → 后编译的覆盖先编译的 → 松树和阔叶变成同一个颜色，
   * 且控制台毫无提示（这个坑在 envDetail 上踩过一次）。
   */
  material.customProgramCacheKey = () => `foliage-${tag}`;
  material.needsUpdate = true;
}

/**
 * 树冠的阴影深度材质（让树冠真正投影）。
 *
 * ## 为什么需要单独一份
 *
 * 树冠的 card 在几何里是"4 个顶点位置完全相同"的占位，
 * 展开动作发生在**颜色材质**的顶点着色器里。shadow pass 用
 * 渲染器自带的 depth 材质，它不认识展开逻辑 → 每张卡退化成
 * 阴影贴图里的一个点，树冠投不出影子。
 *
 * 这份材质把颜色材质的三个关键行为复刻过来：
 * 1. **billboard 展开**（同样的 project_vertex 替换）
 * 2. **风弯**（同一个 fpsTreeBend，否则风一吹影子不跟树）
 * 3. **叶形 alpha 掩码**（alphaMap 采样 G 通道 + alphaTest），
 *    于是影子带叶隙而不是一块实心椭圆
 *
 * 不做逐卡颤动的复刻：深度 pass 里几厘米的相位差在阴影上
 * 看不出来，复刻只会多一处要同步维护的代码。
 *
 * ## 为什么 alphaTest 固定 0.35 不随距离变
 *
 * 颜色材质的阈值随距离放宽是为了防远处闪烁（屏幕空间问题）。
 * 阴影贴图是光空间，texel 固定 6.36cm，不存在同样的闪烁；
 * 固定阈值反而让近处与远处的影子疏密一致。
 */
export function createFoliageDepthMaterial(
  atlas: THREE.Texture,
  tag: string,
  wind: FoliageWindState,
): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side: THREE.DoubleSide,
  });
  /// alphaMap 默认采样 G 通道 —— 与颜色通道的叶形判据同一张图、同一个通道
  mat.alphaMap = atlas;
  mat.alphaTest = 0.35;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindDir = { value: wind.dir };
    shader.uniforms.uWindStrength = { value: wind.strength };
    shader.uniforms.uWindTime = { value: wind.time };
    /// 与颜色材质一样挂到 userData，供 VegetationField 每帧写风
    mat.userData.foliageDepthUniforms = shader.uniforms;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        attribute vec3 aCardOff;
        ${TREE_WIND_GLSL}`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 vInstPosD = instanceMatrix[3].xyz;
        #else
          vec3 vInstPosD = vec3(0.0);
        #endif
        transformed = fpsTreeBend(transformed, vec2(vInstPosD.x, vInstPosD.z));`,
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `vec4 mvPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        mvPosition.xy += aCardOff.xy;
        gl_Position = projectionMatrix * mvPosition;`,
      );
  };

  mat.customProgramCacheKey = () => `foliage-depth-${tag}`;
  return mat;
}