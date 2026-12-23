/**
 * 建筑遮挡表（粒子"室内不落"共用件）。
 *
 * ## 为什么需要它
 *
 * 雨与飘落物（雪/叶/花瓣）都是**以相机为中心**的环绕盒：盒子跟着相机走，
 * 完全不知道世界上有房子。于是站在室内时：
 *
 * - 雪片从天花板里往下飘（用户原话：「怎么屋里也下雪」）
 * - 雨丝从天花板里往下落
 *
 * 这个问题**只能在顶点着色器里修**：每片粒子的世界坐标只有 shader 算得出来，
 * CPU 端拿不到（也不可能逐片回读）。把建筑占地压缩成轴对齐盒传进去，
 * 粒子若落在「footprint 内 且 低于屋顶」就判为室内，直接把淡出值置 0。
 *
 * 视觉上等价于「雪落到屋顶就停了」：从窗口/门口往外看仍有雨雪
 * （室外部分完全不受影响），只有建筑体积内部被挖空。
 *
 * ## 为什么是一个模块而不是各写一份
 *
 * 雨和雪是两套着色器，但遮挡语义必须**完全一致** ——
 * 如果哪天只有雪不进室内、雨还进，用户会看到"下雨不漏、下雪不漏但雨漏"，
 * 这比两个都漏更费解。数据源（`BUILDING_FOOTPRINTS`）与 GLSL 片段
 * 都收在这里，两边 include 同一段，就不会漂移。
 */

import * as THREE from 'three';
import { BUILDING_FOOTPRINTS } from '../../infrastructure/data/levelLayout';

/**
 * 参与遮挡的建筑上限。
 *
 * GLSL ES 1.0 的循环边界必须是编译期常量，所以不能用动态长度数组。
 * 当前关卡 9 个体量（楼房 #1~#6 + 教堂中殿/侧廊/钟楼），留 7 个余量。
 * 超出的建筑**不参与遮挡** —— 宁可漏挡几栋，也不要动态数组
 * （动态长度会让着色器在三家驱动上表现不一致）。
 */
export const OCCLUDER_MAX = 16;

/**
 * 遮挡盒尺寸（米）：footprint 外扩，防止屋檐边缘漏粒子。
 *
 * 0.5m 而不是 0.1m：雪片是 0.1~0.15m 的四边形，且经过玻璃窗时
 * 深度写入被关闭，贴墙 0.1m 内的雪会被看成"落在窗框里"。外扩半米
 * 把窗沿一带也挖空，室内看出去只剩真正在室外的雪。
 */
const FOOTPRINT_MARGIN = 0.5;

/**
 * 生成 uniform 数组。
 *
 * 两个数组的**长度必须都等于 OCCLUDER_MAX**：Three 不会自动补齐
 * uniform 数组（`vec4[16]` 传 9 个元素时，索引 9~15 是 undefined →
 * 上传时被当作 0，`insideBuilding` 里的 `o.z <= 0.0` 刚好能兜住，
 * 但 `uOccluderTop` 若短了会读到垃圾值）。这里统一补满。
 */
export function buildBuildingOccluders(): {
  boxes: THREE.Vector4[];
  tops: number[];
} {
  const boxes: THREE.Vector4[] = [];
  const tops: number[] = [];
  for (let i = 0; i < OCCLUDER_MAX; i++) {
    const f = BUILDING_FOOTPRINTS[i];
    if (f) {
      boxes.push(
        new THREE.Vector4(
          f.cx,
          f.cz,
          f.width / 2 + FOOTPRINT_MARGIN,
          f.depth / 2 + FOOTPRINT_MARGIN,
        ),
      );
      tops.push(f.top);
    } else {
      /// 空槽位：halfX = 0，shader 里直接 continue
      boxes.push(new THREE.Vector4(0, 0, 0, 0));
      tops.push(0);
    }
  }
  return { boxes, tops };
}

/**
 * 顶点着色器片段：uniform 声明 + `insideBuilding()`。
 *
 * 用法：拼进着色器源码（`${OCCLUDER_GLSL}`），并在 uniforms 里提供
 * `uOccluder` / `uOccluderTop`。
 *
 * 注意：`vec4` 的语义是 `(cx, cz, halfX, halfZ)` —— 世界坐标 xz 平面上的
 * 矩形，不是 `(x, y, halfW, halfH)`。`y` 单独走 `uOccluderTop`，
 * 因为屋顶高度是**绝对高度**而不是半高（建筑都坐在地基 y=0 上）。
 */
export const OCCLUDER_GLSL = /* glsl */ `
uniform vec4 uOccluder[${OCCLUDER_MAX}];
uniform float uOccluderTop[${OCCLUDER_MAX}];

/** 是否落在某个建筑的室内体积里（footprint 内 且 低于屋顶）。 */
bool insideBuilding(vec3 p) {
  for (int i = 0; i < ${OCCLUDER_MAX}; i++) {
    vec4 o = uOccluder[i];
    if (o.z <= 0.0) continue;
    if (abs(p.x - o.x) < o.z && abs(p.z - o.y) < o.w && p.y < uOccluderTop[i]) {
      return true;
    }
  }
  return false;
}
`;
