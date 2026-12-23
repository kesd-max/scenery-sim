/**
 * 树的风：**树冠与树干共用同一个弯曲函数**。
 *
 * ## 为什么必须共用（用户："大风的时候有些树叶整体离开树干，很出戏"）
 *
 * 第一版只给树冠加了位移：树冠是一套实例化几何、树干是另一套材质，
 * 于是风一吹，树冠整块平移、树干钉在原地不动 —— 小树的树冠半径只有
 * 0.5m 左右，而最大档位移接近 0.6m，画面上就是**树叶飘在树干旁边**，
 * 中间露出一截光秃秃的树干。风力越大越明显，等于把"风"做成了 bug。
 *
 * 物理上树不是"树冠平移"：树干本身就会弯，越高弯得越多，树冠只是
 * 跟着树干的顶端走。所以正确的做法是**两套材质用同一个位移场**：
 * 位移只依赖顶点高度 y 和实例位置（相位），与"这是树皮还是叶子"无关。
 * 只要两者对同一个 (y, 实例) 算出同样的偏移，接口就永远对得上 ——
 * 这不是"调参调到看不出"，而是结构上不可能脱节。
 *
 * ## 弯曲函数本身
 *
 * - k = clamp((y - 1.2) / 3.2)² —— 越高越弯，1.2m 以下不动
 *   （根部必须钉死在地面，否则整棵树会在地里滑）。
 *   平方而不是线性：线性会让整棵树像一块板整体倾斜，根颈处出现折角。
 * - 两个正弦叠加（1.35 / 2.95）：单一正弦的摆动是节拍器，
 *   叠加后每次"回头"的幅度都不同。
 * - 相位由**实例世界位置**决定：否则全林同步摆，像有人在摇树林。
 * - +1.8 的恒定偏置：真实强风是"被压向下风向在那儿抖"，
 *   只给对称摆动会变成"抖腿"。
 *
 * 这个文件被 `foliageShader.ts`（树冠）与 `applyTrunkWind`（树干）共用，
 * 两处**不许各写一份**——各自写一份就会出现一边改了另一边没改的脱节，
 * 也就是这次这个 bug 的根源。
 */

import * as THREE from 'three';

/**
 * 树的风状态（树冠与树干共享同一个对象，改一处两边同步）。
 *
 * 为什么是一个可变对象而不是每次传参：uniform 需要在**编译前**就有值
 * （玩家可能在进游戏前就拖了滑块），共享对象能让 `setWind` 在材质
 * 还没编译时也写进一个"真实存在"的地方。
 */
export interface FoliageWindState {
  /** XZ 单位向量，与地被/雨/飘落物同一个风向 */
  dir: THREE.Vector2;
  /** 米：树冠满幅时相对树基的水平位移（0.075 × scale^1.8） */
  strength: number;
  /** 视觉时钟（freezeClock 时树也要停，否则截图差分被树污染） */
  time: number;
}

/**
 * 顶点着色器片段：uniform 声明 + `fpsTreeBend`。
 *
 * 注入点必须是 `#include <begin_vertex>` 之后、`project_vertex` 之前 ——
 * 那时 `transformed` 还是**树的局部空间**，位移会被 instanceMatrix 的
 * 缩放一起放大（大树摆得更多，这是对的：受风面积更大）。
 *
 * 注意：这里的注释不能用反引号，否则会提前结束模板字符串
 * （本项目已经踩过 8 次，`tools/check-glsl.mjs` 会抓）。
 */
export const TREE_WIND_GLSL = /* glsl */ `
uniform vec2 uWindDir;
uniform float uWindStrength;
uniform float uWindTime;

/**
 * 树在风里的弯曲偏移。
 *
 * p 是**树局部空间**的顶点（不是世界坐标）；instXZ 是该实例的世界 XZ，
 * 只用来做相位。返回偏移后的位置，调用方直接赋回 transformed。
 */
vec3 fpsTreeBend(vec3 p, vec2 instXZ) {
  if (uWindStrength <= 0.0005) return p;

  float kW = clamp((p.y - 1.2) / 3.2, 0.0, 1.0);
  kW *= kW;

  float phase = instXZ.x * 0.19 + instXZ.y * 0.23;
  float sway = sin(uWindTime * 1.35 + phase) * 0.62
             + sin(uWindTime * 2.95 + phase * 1.7) * 0.38;

  p.xz += uWindDir * ((sway + 1.8) * uWindStrength * kW);
  return p;
}
`;

/**
 * 给树干材质挂上同一套风。
 *
 * 树干是普通的 `MeshStandardMaterial`（顶点色、无贴图），
 * 只需要在 `begin_vertex` 后面调一次 `fpsTreeBend`。
 * 树皮材质是**树木专用**的（`VegetationField` 里为每个物种单独 new 一个），
 * 不会波及建筑或其它用树皮色的物体。
 *
 * `uniforms` 会被调用方每帧写值（`VegetationField.writeWindUniforms`），
 * 这里只负责把**同一批数字**接进去，不持有独立副本。
 */
export function applyTrunkWind(material: THREE.MeshStandardMaterial, wind: FoliageWindState): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindDir = { value: wind.dir };
    shader.uniforms.uWindStrength = { value: wind.strength };
    shader.uniforms.uWindTime = { value: wind.time };

    /// 与树冠同一个挂载点：每帧写 uniform 用的对象
    material.userData.treeWindUniforms = shader.uniforms;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${TREE_WIND_GLSL}`)
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 windInstXZ = instanceMatrix[3].xz;
        #else
          vec2 windInstXZ = vec2(0.0);
        #endif
        transformed = fpsTreeBend(transformed, windInstXZ);`,
      );
  };

  /**
   * 必须把补丁内容纳入 program cache key。
   *
   * Three 默认已经把 `onBeforeCompile.toString()` 计入 key，但这里显式
   * 给一个前缀是为了避免与其它同样挂了 onBeforeCompile 的材质撞 key
   * （本项目已有 envDetail / groundShader / foliage 三处，撞 key 的表现是
   * "地面材质用上了树的风"，非常难查）。
   */
  material.customProgramCacheKey = () => 'tree-bark-wind';
}
