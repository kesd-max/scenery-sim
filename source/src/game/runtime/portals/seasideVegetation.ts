import * as THREE from 'three';
import { createLeafAtlas, buildBroadleaf, buildBirch } from '../vegetation/treeGeometry';
import {
  applyFoliageShader,
  createFoliageDepthMaterial,
  FOLIAGE_PALETTES,
} from '../vegetation/foliageShader';
import { applyTrunkWind, type FoliageWindState } from '../vegetation/treeWind';
import type { FoliageSeasonState, FoliageSunState } from '../vegetation/foliageShader';
import {
  buildGrassTuft,
  buildFlowerCluster,
  buildLavender,
  buildMeadowFlower,
  toBufferGeometry,
  type PlantGeometry,
} from '../vegetation/plantGeometry';
import {
  SEASIDE_ROAD_HALF,
  SEASIDE_GATEWAY_Z,
  seasideCenterX,
  seasideRoadY,
  seasideLeftSlopeY,
  seasideTerraceY,
} from './seasideTerrain';
import {
  TOP_CENTER,
  BOTTOM_CENTER,
  LOOP_MAIN_BOTTOM_Z,
  LOOP_LANE_HALF,
  topKnollY,
  bottomKnollY,
} from './seasideLoop';

/**
 * 海边小径的植被（树 / 灌木 / 三角梅 / 草 / 野花 / 薰衣草 / 花海）。
 *
 * 直接复用村庄（原场景）的植被管线，保证两边观感一致：
 * - 树：treeGeometry 的阔叶 / 白桦（卡面 + 叶图集 + cel 三档配色 + 风）：
 *   与 VegetationField 同款 applyFoliageShader / createFoliageDepthMaterial / applyTrunkWind；
 * - 三角梅：阔叶小树 + `aBlossom = 2`（海棠玫瑰粉整冠花色），站在石墙台地上，
 *   花冠从墙头探向路面 —— 不再用低模球团拼；
 * - 灌木：阔叶树的小比例实例（0.10~0.17，约 1.2~1.8m 高）；
 * - 地被：plantGeometry 的草簇 / 花簇 / 薰衣草 / 轻量野花丛 + 实例化
 *   （风摆、根暗梢亮、逆光透光、距离淡出），配方来自 GroundCoverField。
 *
 * 所有撒点确定性伪随机：每次进场景构图一致，截图可回归。
 */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type TreeSpeciesKey = 'broadleaf' | 'birch';

interface TreePlacement {
  species: TreeSpeciesKey;
  variant: 0 | 1 | 2;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  /** 叶色冷暖偏移 0~1 */
  tint: number;
  /** 0 普通 / 2 玫瑰粉花冠（三角梅） */
  blossom?: 0 | 2;
}

/** 草的调色板（线性空间，与村庄 GroundCoverField 同款三档：翡翠 / 橄榄 / 枯黄）。 */
interface PlantPalette {
  root: [number, number, number];
  mid: [number, number, number];
  tip: [number, number, number];
}
const GRASS_PALETTES: PlantPalette[] = [
  { root: [0.018, 0.055, 0.028], mid: [0.055, 0.16, 0.062], tip: [0.12, 0.29, 0.10] },
  { root: [0.028, 0.062, 0.026], mid: [0.10, 0.20, 0.068], tip: [0.20, 0.32, 0.11] },
  { root: [0.048, 0.058, 0.024], mid: [0.16, 0.19, 0.06], tip: [0.34, 0.30, 0.11] },
];
const FLOWER_PALETTES: [number, number, number][][] = [
  // 紫罗兰
  [
    [0.58, 0.32, 0.86],
    [0.72, 0.40, 0.80],
    [0.46, 0.30, 0.88],
  ],
  // 白 / 淡青
  [
    [0.88, 0.90, 0.86],
    [0.82, 0.88, 0.90],
    [0.94, 0.92, 0.84],
  ],
  // 金黄
  [
    [0.88, 0.72, 0.24],
    [0.92, 0.80, 0.30],
    [0.84, 0.64, 0.20],
  ],
];

/** 花海用的 6 套颜色：花海由轻量野花丛铺满，颜色多了才像"花海"而不是一块花圃。 */
const MEADOW_PALETTES: [number, number, number][][] = [
  // 紫罗兰
  [
    [0.58, 0.32, 0.86],
    [0.72, 0.4, 0.8],
    [0.46, 0.3, 0.88],
  ],
  // 白 / 淡青
  [
    [0.9, 0.92, 0.88],
    [0.84, 0.9, 0.92],
    [0.96, 0.94, 0.86],
  ],
  // 金黄
  [
    [0.9, 0.74, 0.25],
    [0.94, 0.82, 0.32],
    [0.86, 0.66, 0.2],
  ],
  // 玫瑰粉
  [
    [0.92, 0.38, 0.5],
    [0.96, 0.56, 0.64],
    [0.84, 0.28, 0.42],
  ],
  // 橘红
  [
    [0.95, 0.52, 0.22],
    [0.98, 0.66, 0.3],
    [0.88, 0.4, 0.16],
  ],
  // 天蓝
  [
    [0.36, 0.56, 0.92],
    [0.5, 0.68, 0.96],
    [0.28, 0.44, 0.82],
  ],
];

/** 地被着色器（挂在 MeshStandardMaterial 上，与村庄同一套注入思路，去掉雪埋）。 */
const VEG_VERT_PARS = /* glsl */ `
uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindStrength;
varying float vPlantH;
varying float vPlantPhase;
varying float vPlantRand;
varying vec3 vPlantWorld;
`;
const VEG_VERT_MAIN = /* glsl */ `
float plantT = uv.x;
#ifdef USE_INSTANCING
  vec3 plantInst = instanceMatrix[3].xyz;
#else
  vec3 plantInst = vec3(0.0);
#endif
float plantRand = fract(sin(dot(plantInst.xz, vec2(12.9898, 78.233))) * 43758.5453);
float plantPhase = plantInst.x * 0.24 + plantInst.z * 0.21
                 + sin(plantInst.x * 0.07 + plantInst.z * 0.052) * 1.7
                 + uv.y * 6.2831853;
float gust = 0.72 + 0.28 * sin(uTime * 0.9 + plantPhase * 0.18);
float flutter = sin(uTime * 2.4 + plantPhase) * 0.72
              + sin(uTime * 5.3 + plantPhase * 2.3) * 0.28;
float bladeAmp = 0.8 + 0.4 * fract(uv.y * 7.31 + 0.17);
float wind = (flutter + 0.42) * gust * uWindStrength * plantT * plantT * bladeAmp;
transformed.x += uWindDir.x * wind;
transformed.z += uWindDir.y * wind;
vPlantH = plantT;
vPlantPhase = uv.y;
vPlantRand = plantRand;
vec4 plantWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  plantWorld = instanceMatrix * plantWorld;
#endif
vPlantWorld = (modelMatrix * plantWorld).xyz;
`;
const VEG_FRAG_PARS = /* glsl */ `
uniform vec3 uSunDirW;
uniform vec3 uSunColorK;
uniform vec3 uSeasonTint;
uniform float uFadeNear;
uniform float uFadeFar;
uniform float uSelfGlow;
uniform float uColorShift;
varying float vPlantH;
varying float vPlantPhase;
varying float vPlantRand;
varying vec3 vPlantWorld;
`;
const VEG_FRAG_ALBEDO = /* glsl */ `
{
  float micro = 0.92 + 0.16 * fract(vPlantPhase * 13.7 + vPlantRand * 31.7);
  diffuseColor.rgb *= micro;
  float patchA = sin(vPlantWorld.x * 0.16 + sin(vPlantWorld.z * 0.11) * 2.1);
  float patchB = sin(vPlantWorld.z * 0.13 + sin(vPlantWorld.x * 0.07) * 1.7);
  float patchMix = patchA * patchB * 0.5 + 0.5;
  diffuseColor.rgb *= mix(0.62, 1.0, 0.35 + 0.65 * vPlantH);
  vec3 hueCool = vec3(0.90, 1.04, 0.98);
  vec3 hueWarm = vec3(1.12, 1.02, 0.72);
  /// 草/叶用冷暖偏移做层次；花海材质调低 uColorShift，保住紫/粉/蓝的花色
  diffuseColor.rgb *= mix(vec3(1.0), mix(hueCool, hueWarm, vPlantRand), uColorShift);
  diffuseColor.rgb *= mix(
    vec3(1.0),
    mix(vec3(0.90, 0.98, 1.02), vec3(1.10, 1.02, 0.82), patchMix),
    uColorShift
  );
  diffuseColor.rgb *= uSeasonTint;
}
`;
const VEG_FRAG_GLOW = /* glsl */ `
{
  vec3 plantView = normalize(cameraPosition - vPlantWorld);
  float backlight = pow(clamp(dot(plantView, -normalize(uSunDirW)), 0.0, 1.0), 4.0);
  float thin = 0.30 + 0.70 * vPlantH;
  totalEmissiveRadiance += diffuseColor.rgb * uSunColorK * (backlight * thin);
  /// 花海 / 薰衣草专用：在黄昏的低角度太阳下补一点自发光，颜色才不会被阴影吃掉
  totalEmissiveRadiance += diffuseColor.rgb * uSelfGlow;
}
`;
const VEG_FRAG_OUTPUT = /* glsl */ `
{
  float plantFade = 1.0 - smoothstep(uFadeNear, uFadeFar, distance(vPlantWorld, cameraPosition));
  if (plantFade < 0.02) discard;
  gl_FragColor = vec4(outgoingLight, diffuseColor.a * plantFade);
}
`;

export class SeasideVegetation {
  readonly root = new THREE.Group();
  private readonly disposables: Array<{ dispose: () => void }> = [];

  // ---- 树冠共享状态（与村庄 VegetationField 同结构） ----
  private readonly wind: FoliageWindState = {
    dir: new THREE.Vector2(0.86, 0.5).normalize(),
    strength: 0.075,
    time: 0,
  };
  private readonly season: FoliageSeasonState = {
    tint: new THREE.Vector3(1, 1, 1),
    keep: 1,
    accentColor: new THREE.Vector3(),
    accentStart: 1,
    accentAmount: 0,
  };
  /** 黄昏斜阳：太阳在 -X 海那边，色温暖 */
  private readonly sun: FoliageSunState = {
    dir: new THREE.Vector3(-0.82, 0.26, -0.5).normalize(),
    colorK: new THREE.Vector3(0.42, 0.25, 0.15),
  };

  // ---- 地被共享 uniform ----
  private readonly uTime = { value: 0 };
  private readonly uWindDir = { value: new THREE.Vector2(0.86, 0.5).normalize() };
  private readonly uWindStrength = { value: 0.11 };
  private readonly uSeasonTint = { value: new THREE.Vector3(0.96, 0.95, 0.88) };
  private readonly uSunDirW = { value: new THREE.Vector3(-0.82, 0.26, -0.5).normalize() };
  private readonly uSunColorK = { value: new THREE.Vector3(0.4, 0.24, 0.14) };
  private readonly uFadeNear = { value: 46 };
  private readonly uFadeFar = { value: 64 };

  constructor() {
    this.root.name = 'seaside-vegetation';
    this.buildTrees();
    this.buildShrubsAndBougainvillea();
    this.buildGroundCover();
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  update(elapsedSeconds: number): void {
    // 海风：缓一点、带阵
    this.uTime.value = elapsedSeconds;
    this.wind.time = elapsedSeconds;
    this.wind.strength = 0.075 * (0.95 + 0.28 * Math.sin(elapsedSeconds * 0.42));
    const gust = 0.86 + 0.3 * Math.sin(elapsedSeconds * 0.5 + 0.6);
    this.uWindStrength.value = 0.11 * gust;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.root.clear();
  }

  // =====================================================================
  // 树（村庄同款：阔叶 / 白桦，按「物种 × 变体」实例化）
  // =====================================================================
  private buildTrees(): void {
    const list: TreePlacement[] = [];
    const right = (z: number, off: number, species: TreeSpeciesKey, variant: 0 | 1 | 2, scale: number, rotY: number, tint: number, blossom: 0 | 2 = 0) => {
      const x = seasideCenterX(z) + off;
      list.push({ species, variant, x, y: seasideTerraceY(x, z) - 0.08, z, scale, rotY, tint, blossom });
    };
    const left = (z: number, off: number, species: TreeSpeciesKey, variant: 0 | 1 | 2, scale: number, rotY: number, tint: number) => {
      const x = seasideCenterX(z) + off;
      list.push({ species, variant, x, y: seasideLeftSlopeY(x, z) - 0.1, z, scale, rotY, tint });
    };

    // 右侧台地：房子后方 / 间隙的大树（做剪影与层次）
    right(10.5, 17.5, 'broadleaf', 0, 0.66, 0.8, 0.42);
    right(-12.5, 15.8, 'broadleaf', 2, 0.56, 2.1, 0.62);
    right(-28.0, 12.0, 'birch', 1, 0.62, 1.3, 0.5);
    right(-33.5, 13.2, 'broadleaf', 1, 0.64, 4.0, 0.4);
    right(-46.0, 10.2, 'broadleaf', 0, 0.52, 3.1, 0.55);
    right(-51.0, 16.5, 'birch', 0, 0.58, 0.4, 0.5);
    // 左侧斜坡下方：树冠从护栏外探出来。
    // 原来贴着路缘（off≈-10）站，树冠把主路看海的视线挡得只剩缝；
    // 统一往坡下挪 8~9m，保留前景树影，同时把海面和对岸灯塔露出来。
    left(2.0, -19.0, 'broadleaf', 1, 0.52, 1.9, 0.45);
    left(-16.0, -19.5, 'broadleaf', 0, 0.58, 5.2, 0.55);
    left(-33.0, -18.5, 'birch', 2, 0.5, 2.6, 0.5);
    left(-44.0, -20.5, 'broadleaf', 2, 0.5, 0.9, 0.4);

    // 回路新增：上层花园小径两侧
    // - 内侧（+X 山坡花园）：几棵大树把树冠探到小径上方
    right(13.5, 31.2, 'broadleaf', 1, 0.62, 1.4, 0.5);
    right(-5.5, 32.4, 'birch', 0, 0.56, 2.8, 0.45);
    right(-25.5, 31.0, 'broadleaf', 0, 0.66, 4.2, 0.58);
    right(-44.5, 32.6, 'broadleaf', 2, 0.56, 0.6, 0.42);
    // - 外侧（矮墙下 / 房子后院的夹道）：把上层与主路之间填满绿意
    right(-8.0, 20.8, 'broadleaf', 2, 0.58, 2.2, 0.48);
    right(-29.5, 21.2, 'birch', 2, 0.54, 0.9, 0.5);
    right(-46.5, 20.6, 'broadleaf', 1, 0.52, 3.6, 0.45);

    // 房屋周围 / 房屋间隙的庭院树：补足屋前院后空缺的树冠层次
    right(-4.2, 16.6, 'broadleaf', 1, 0.62, 2.4, 0.5);
    right(-10.4, 10.8, 'birch', 2, 0.5, 1.1, 0.46);
    right(-26.6, 17.0, 'broadleaf', 0, 0.58, 3.3, 0.54);
    right(-33.2, 9.6, 'birch', 1, 0.48, 5.0, 0.48);
    right(13.6, 12.6, 'broadleaf', 2, 0.58, 1.8, 0.46);
    right(14.8, 20.2, 'birch', 0, 0.48, 2.6, 0.44);

    // 回路新增：两处弯心花园与土丘外肩
    {
      // 坡顶花园（TOP_CENTER 北侧半圆内）
      const topGarden: Array<[number, number, TreeSpeciesKey, 0 | 1 | 2, number, number, number]> = [
        [TOP_CENTER.x - 2.4, TOP_CENTER.z + 7.9, 'broadleaf', 0, 0.76, 0.8, 0.46],
        [TOP_CENTER.x + 5.6, TOP_CENTER.z + 5.2, 'birch', 1, 0.58, 2.0, 0.52],
        [TOP_CENTER.x - 7.2, TOP_CENTER.z + 4.6, 'broadleaf', 1, 0.5, 4.1, 0.4],
      ];
      for (const [x, z, species, variant, scale, rotY, tint] of topGarden) {
        const y = topKnollY(x, z);
        if (y !== null) list.push({ species, variant, x, y: y - 0.08, z, scale, rotY, tint });
      }
      // 坡顶土丘外肩（半圆北坡）的一圈树影
      for (const [a, r, kind, scale] of [
        [0.55, 21, 'broadleaf', 0.62],
        [1.05, 23, 'birch', 0.56],
        [1.55, 24, 'broadleaf', 0.68],
        [2.05, 22, 'broadleaf', 0.6],
        [2.6, 20, 'birch', 0.54],
      ] as Array<[number, number, TreeSpeciesKey, number]>) {
        const x = TOP_CENTER.x + r * Math.cos(a);
        const z = TOP_CENTER.z + r * Math.sin(a);
        const y = topKnollY(x, z);
        if (y !== null) list.push({ species: kind, variant: (Math.floor(a * 3) % 3) as 0 | 1 | 2, x, y: y - 0.08, z, scale, rotY: a * 2.3, tint: 0.46 });
      }
      // 坡底海角花园（BOTTOM_CENTER 南侧半圆内）
      const bottomGarden: Array<[number, number, TreeSpeciesKey, 0 | 1 | 2, number, number, number]> = [
        [BOTTOM_CENTER.x + 1.2, BOTTOM_CENTER.z - 4.8, 'broadleaf', 2, 0.62, 1.1, 0.48],
        [BOTTOM_CENTER.x - 4.6, BOTTOM_CENTER.z - 3.2, 'birch', 0, 0.46, 3.2, 0.5],
      ];
      for (const [x, z, species, variant, scale, rotY, tint] of bottomGarden) {
        const y = bottomKnollY(x, z);
        if (y !== null) list.push({ species, variant, x, y: y - 0.08, z, scale, rotY, tint });
      }
    }

    this.buildTreeGroup(list);
  }

  // =====================================================================
  // 灌木 + 三角梅（阔叶小树实例：灌木 0.10~0.17，三角梅用玫瑰粉花冠）
  // =====================================================================
  private buildShrubsAndBougainvillea(): void {
    const list: TreePlacement[] = [];
    const rnd = mulberry32(0x5eaf00d);
    const push = (z: number, off: number, scale: number, tint: number, blossom: 0 | 2 = 0, variant: 0 | 1 | 2 = 0) => {
      const x = seasideCenterX(z) + off;
      const y = off < 0 ? seasideLeftSlopeY(x, z) - 0.06 : seasideTerraceY(x, z) - 0.06;
      list.push({ species: 'broadleaf', variant, x, y, z, scale, rotY: rnd() * Math.PI * 2, tint, blossom });
    };

    // 三角梅：沿石墙台地种 5 丛，花冠从墙头探向路面（玫瑰粉整冠）
    push(-6.5, 5.0, 0.3, 0.5, 2, 2);
    push(-10.0, 5.6, 0.36, 0.42, 2, 0);
    push(-13.5, 5.2, 0.32, 0.55, 2, 2);
    push(-17.2, 6.2, 0.28, 0.5, 2, 1);
    push(-20.5, 5.4, 0.24, 0.46, 2, 0);
    push(-30.0, 5.4, 0.2, 0.4, 2, 2);
    // 「红杏出墙」：贴着石墙内侧再种一排花枝（避开三处院门），树冠越过压顶、垂到路侧上方，
    // 沿墙形成一段一段的玫粉花瀑，不再只是远远露个树顶。
    {
      const spills: Array<[number, number, number, number, 0 | 1 | 2]> = [
        // [z, off, scale, tint, variant]
        [18.4, 4.25, 0.24, 0.5, 2], [15.0, 4.05, 0.3, 0.46, 0], [11.6, 4.35, 0.26, 0.54, 1],
        [8.0, 4.1, 0.28, 0.48, 2],
        [1.4, 4.2, 0.26, 0.5, 1], [-2.0, 4.05, 0.3, 0.44, 2], [-5.6, 4.3, 0.27, 0.52, 0],
        [-9.0, 4.1, 0.3, 0.46, 1], [-12.6, 4.25, 0.25, 0.5, 2], [-14.6, 4.35, 0.22, 0.54, 0],
        [-19.2, 4.15, 0.28, 0.48, 2], [-22.8, 4.3, 0.25, 0.52, 1], [-26.4, 4.05, 0.3, 0.44, 0],
        [-30.0, 4.2, 0.26, 0.5, 2], [-33.4, 4.1, 0.28, 0.46, 1], [-35.6, 4.35, 0.22, 0.52, 0],
        [-40.2, 4.15, 0.27, 0.5, 2], [-43.6, 4.3, 0.24, 0.46, 0], [-47.0, 4.05, 0.3, 0.52, 1],
        [-50.0, 4.25, 0.24, 0.48, 2],
      ];
      for (const [z, off, sc, tint, variant] of spills) {
        const x = seasideCenterX(z) + off;
        list.push({
          species: 'broadleaf',
          variant,
          x,
          y: seasideTerraceY(x, z) - 0.16,
          z,
          scale: sc,
          rotY: rnd() * Math.PI * 2,
          tint,
          blossom: 2,
        });
      }
      // 墙外侧垂挂的小花簇：贴在前墙面上方，承接墙内花冠，做出「枝叶垂到墙外」的层次
      const drips: Array<[number, number, number, number]> = [
        [15.2, 3.18, 0.15, 0.42], [8.2, 3.22, 0.14, 0.46], [-2.2, 3.16, 0.16, 0.42],
        [-9.2, 3.2, 0.15, 0.44], [-22.9, 3.18, 0.15, 0.46], [-30.1, 3.22, 0.14, 0.42],
        [-43.8, 3.18, 0.15, 0.46],
      ];
      for (const [z, off, sc, tint] of drips) {
        const x = seasideCenterX(z) + off;
        const y = seasideRoadY(z) + 0.82;
        list.push({
          species: 'broadleaf',
          variant: (Math.floor(rnd() * 3)) as 0 | 1 | 2,
          x,
          y,
          z,
          scale: sc,
          rotY: rnd() * Math.PI * 2,
          tint,
          blossom: 2,
        });
      }
    }

    // 右侧墙头 / 屋前绿篱（普通绿叶）
    const rightZ = [16, 12.5, -1.5, -3.5, -24, -26, -27.5, -36, -41, -45, -48];
    for (const z of rightZ) {
      push(z + (rnd() - 0.5) * 1.2, 5.2 + rnd() * 2.2, 0.1 + rnd() * 0.06, 0.3 + rnd() * 0.5, 0, (Math.floor(rnd() * 3)) as 0 | 1 | 2);
    }
    // 左侧护栏外低灌木（贴着斜坡顶，不挡海面）
    for (let z = 18; z >= -50; z -= 3.6) {
      const zz = z + (rnd() - 0.5) * 1.6;
      push(zz, -(5.3 + rnd() * 2.4), 0.1 + rnd() * 0.055, 0.28 + rnd() * 0.5, 0, (Math.floor(rnd() * 3)) as 0 | 1 | 2);
    }

    // 回路新增：上层花园小径内侧花坛（矮墙后）的一串灌木/三角梅，外侧墙下的绿篱
    for (let z = 16; z >= -50; z -= 6.2) {
      const zz = z + (rnd() - 0.5) * 1.2;
      const blossom = rnd() < 0.28 ? 2 : 0;
      push(
        zz,
        26 + LOOP_LANE_HALF + 0.78 + rnd() * 0.9,
        0.07 + rnd() * 0.045,
        0.32 + rnd() * 0.45,
        blossom as 0 | 2,
        (Math.floor(rnd() * 3)) as 0 | 1 | 2,
      );
    }
    for (let z = 15; z >= -49; z -= 4.4) {
      const zz = z + (rnd() - 0.5) * 1.4;
      push(zz, 22.5 + rnd() * 0.8, 0.095 + rnd() * 0.05, 0.3 + rnd() * 0.4, 0, (Math.floor(rnd() * 3)) as 0 | 1 | 2);
    }

    // 房屋周边庭院：院墙与屋身之间、房前屋后与两栋房子之间的空地上补花灌木与绿篱，
    // 避开三条入户石板路（gz+0.55 附近）与台阶。
    const yardBush = (z: number, off: number, scale: number, tint: number, blossom: 0 | 2 = 0, variant: 0 | 1 | 2 = 0, force = false): void => {
      if (!force && off < 16 && SEASIDE_GATEWAY_Z.some((gz) => Math.abs(z - (gz + 0.55)) < 1.6)) return;
      push(z, off, scale, tint, blossom, variant);
    };
    const yardPlants: Array<[number, number, number, 0 | 2]> = [
      // 0 号屋（z≈3）前后与两侧墙角
      [-2.4, 8.8, 0.15, 2], [8.4, 9.4, 0.15, 0], [-1.6, 12.2, 0.18, 0], [8.0, 13.0, 0.17, 2],
      [1.2, 15.4, 0.16, 0], [5.6, 15.8, 0.15, 2],
      // 0 号与 1 号之间（z -13..-2）的小花圃
      [-3.2, 10.6, 0.16, 2], [-4.0, 14.0, 0.19, 0], [-6.4, 9.4, 0.14, 0], [-6.8, 12.6, 0.2, 2],
      [-8.6, 16.2, 0.17, 0], [-10.6, 10.2, 0.16, 2], [-11.4, 13.4, 0.19, 0], [-12.4, 9.0, 0.14, 0],
      [-12.8, 15.0, 0.18, 2], [-5.2, 18.2, 0.16, 0], [-9.2, 18.8, 0.15, 2],
      // 1 号屋（z≈-18）前后与两侧
      [-13.8, 10.0, 0.15, 0], [-22.2, 11.8, 0.16, 2], [-14.2, 14.8, 0.17, 0], [-21.8, 16.0, 0.18, 0],
      [-18.2, 18.8, 0.16, 2],
      // 1 号与 2 号之间（z -34..-23）的花圃
      [-23.4, 10.4, 0.16, 2], [-24.2, 13.8, 0.18, 0], [-26.0, 9.2, 0.14, 0], [-26.8, 12.2, 0.2, 2],
      [-28.6, 15.8, 0.17, 0], [-30.4, 10.6, 0.15, 0], [-31.4, 13.6, 0.2, 2], [-32.8, 9.4, 0.14, 0],
      [-33.2, 16.2, 0.17, 0], [-25.2, 17.6, 0.16, 0], [-29.8, 18.2, 0.16, 2],
      // 2 号屋（z≈-39）前后与两侧
      [-34.8, 11.2, 0.15, 0], [-43.0, 12.4, 0.16, 2], [-35.0, 15.6, 0.17, 0], [-42.8, 16.4, 0.16, 0],
      // 2 号屋下方到坡底（z -51..-44）
      [-44.2, 9.2, 0.16, 2], [-45.8, 12.4, 0.18, 0], [-46.6, 15.8, 0.17, 0], [-47.6, 10.2, 0.14, 2],
      [-48.8, 13.6, 0.18, 0], [-49.6, 17.2, 0.16, 2], [-45.0, 18.4, 0.15, 0],
      // 0 号屋上方到坡顶（z 9..19）
      [9.8, 9.2, 0.15, 0], [10.8, 12.2, 0.19, 2], [12.0, 15.6, 0.17, 0], [13.8, 8.8, 0.13, 0],
      [14.4, 13.2, 0.18, 2], [15.6, 17.2, 0.16, 0], [17.2, 10.4, 0.15, 0], [18.2, 14.0, 0.18, 2],
    ];
    for (const [z, off, sc, bl] of yardPlants) {
      yardBush(z, off, sc, 0.3 + rnd() * 0.42, bl, (Math.floor(rnd() * 3)) as 0 | 1 | 2);
    }
    // 上层小径外侧墙根到房子后墙之间（off 19..22）的一整条后院绿篱，填掉屋后大片空草地
    for (let z = 18; z >= -50; z -= 4.7) {
      const zz = z + (rnd() - 0.5) * 1.1;
      const blossom = rnd() < 0.24 ? 2 : 0;
      yardBush(
        zz,
        19.4 + rnd() * 2.5,
        0.1 + rnd() * 0.12,
        0.3 + rnd() * 0.42,
        blossom as 0 | 2,
        (Math.floor(rnd() * 3)) as 0 | 1 | 2,
        true,
      );
    }

    // 回路新增：两处弯心花园里的花灌木（贴着小土丘点缀）
    const knollBush = (
      which: 'top' | 'bottom',
      a: number,
      r: number,
      scale: number,
      tint: number,
      blossom: 0 | 2,
    ): void => {
      const c = which === 'top' ? TOP_CENTER : BOTTOM_CENTER;
      const side = which === 'top' ? 1 : -1;
      const x = c.x + r * Math.cos(a);
      const z = c.z + side * r * Math.sin(a);
      const y = (which === 'top' ? topKnollY(x, z) : bottomKnollY(x, z)) ?? 0;
      list.push({
        species: 'broadleaf',
        variant: (Math.floor(rnd() * 3)) as 0 | 1 | 2,
        x,
        y: y - 0.06,
        z,
        scale,
        rotY: rnd() * Math.PI * 2,
        tint,
        blossom,
      });
    };
    for (let i = 0; i < 10; i++) {
      const a = 0.3 + (i / 9) * (Math.PI - 0.6);
      const r = 5.6 + (i % 3) * 1.5;
      knollBush('top', a, r, 0.1 + rnd() * 0.06, 0.32 + rnd() * 0.4, rnd() < 0.25 ? 2 : 0);
      knollBush('bottom', a, r, 0.1 + rnd() * 0.055, 0.32 + rnd() * 0.4, rnd() < 0.3 ? 2 : 0);
    }

    this.buildTreeGroup(list);
  }

  /** 把一批树实例按「物种 × 变体」分组实例化（村庄 VegetationField 的简化版）。 */
  private buildTreeGroup(list: TreePlacement[]): void {
    const groups = new Map<string, TreePlacement[]>();
    for (const t of list) {
      const key = `${t.species}-${t.variant}`;
      const g = groups.get(key);
      if (g) g.push(t);
      else groups.set(key, [t]);
    }

    const atlases: Partial<Record<TreeSpeciesKey, THREE.DataTexture>> = {};
    const barkMats: Partial<Record<TreeSpeciesKey, THREE.MeshStandardMaterial>> = {};
    const leafMats: Partial<Record<TreeSpeciesKey, THREE.MeshStandardMaterial>> = {};
    const depthMats: Partial<Record<TreeSpeciesKey, THREE.MeshDepthMaterial>> = {};

    const ensureSpecies = (species: TreeSpeciesKey) => {
      if (atlases[species]) return;
      const atlas = this.track(createLeafAtlas(species));
      atlases[species] = atlas;
      const bark = this.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 }));
      applyTrunkWind(bark, this.wind);
      barkMats[species] = bark;
      const leaf = this.track(new THREE.MeshStandardMaterial({ roughness: 0.84, metalness: 0 }));
      applyFoliageShader(leaf, atlas, FOLIAGE_PALETTES[species], species, this.season, this.wind, this.sun);
      leafMats[species] = leaf;
      depthMats[species] = this.track(createFoliageDepthMaterial(atlas, species, this.wind));
    };

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    for (const [key, items] of groups) {
      const first = items[0];
      ensureSpecies(first.species);
      const built = first.species === 'birch' ? buildBirch(first.variant) : buildBroadleaf(first.variant);
      const trunkGeo = this.track(built.trunk);
      const cardGeo = this.track(built.cards);

      const count = items.length;
      const tints = new Float32Array(count);
      const blossoms = new Float32Array(count);
      items.forEach((t, i) => {
        tints[i] = t.tint;
        blossoms[i] = t.blossom ?? 0;
      });
      cardGeo.setAttribute('aFoliageTint', new THREE.InstancedBufferAttribute(tints, 1));
      cardGeo.setAttribute('aBlossom', new THREE.InstancedBufferAttribute(blossoms, 1));

      const trunk = new THREE.InstancedMesh(trunkGeo, barkMats[first.species]!, count);
      const cards = new THREE.InstancedMesh(cardGeo, leafMats[first.species]!, count);
      trunk.name = `seaside-trunk-${key}`;
      cards.name = `seaside-crown-${key}`;

      items.forEach((t, i) => {
        pos.set(t.x, t.y, t.z);
        q.setFromAxisAngle(up, t.rotY);
        scl.setScalar(t.scale);
        m.compose(pos, q, scl);
        trunk.setMatrixAt(i, m);
        cards.setMatrixAt(i, m);
      });
      trunk.instanceMatrix.needsUpdate = true;
      cards.instanceMatrix.needsUpdate = true;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      cards.castShadow = true;
      cards.customDepthMaterial = depthMats[first.species]!;
      this.root.add(trunk, cards);
    }
  }

  // =====================================================================
  // 地被：草 / 花 / 薰衣草 / 花海（实例化 + 村庄同款风摆着色）
  // =====================================================================
  private createGroundMaterial(selfGlow = 0, colorShift = 1): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: true,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.uTime;
      shader.uniforms.uWindDir = this.uWindDir;
      shader.uniforms.uWindStrength = this.uWindStrength;
      shader.uniforms.uSeasonTint = this.uSeasonTint;
      shader.uniforms.uSunDirW = this.uSunDirW;
      shader.uniforms.uSunColorK = this.uSunColorK;
      shader.uniforms.uFadeNear = this.uFadeNear;
      shader.uniforms.uFadeFar = this.uFadeFar;
      shader.uniforms.uSelfGlow = { value: selfGlow };
      shader.uniforms.uColorShift = { value: colorShift };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${VEG_VERT_PARS}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VEG_VERT_MAIN}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${VEG_FRAG_PARS}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${VEG_FRAG_ALBEDO}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${VEG_FRAG_GLOW}`)
        .replace('#include <opaque_fragment>', VEG_FRAG_OUTPUT);
    };
    mat.customProgramCacheKey = () => 'seaside-plant-standard';
    return mat;
  }

  private applyGrassPalette(geo: THREE.BufferGeometry, pal: PlantPalette): void {
    const colorAttr = geo.getAttribute('color') as THREE.BufferAttribute;
    const uvAttr = geo.getAttribute('uv') as THREE.BufferAttribute;
    const arr = colorAttr.array as Float32Array;
    for (let i = 0; i < colorAttr.count; i++) {
      const t = uvAttr.getX(i);
      let c: [number, number, number];
      if (t < 0.5) {
        const k = t / 0.5;
        c = [0, 1, 2].map((j) => pal.root[j] + (pal.mid[j] - pal.root[j]) * k) as [number, number, number];
      } else {
        const k = (t - 0.5) / 0.5;
        c = [0, 1, 2].map((j) => pal.mid[j] + (pal.tip[j] - pal.mid[j]) * k) as [number, number, number];
      }
      arr[i * 3] = c[0];
      arr[i * 3 + 1] = c[1];
      arr[i * 3 + 2] = c[2];
    }
    colorAttr.needsUpdate = true;
  }

  private buildGroundCover(): void {
    const mat = this.track(this.createGroundMaterial());
    /// 花用材质：在黄昏逆光里带一点自发光，避免花色被压成黑点
    const flowerMat = this.track(this.createGroundMaterial(0.22, 0.15));
    const rnd = mulberry32(0x6a55);

    interface Pt { x: number; y: number; z: number; rot: number; scale: number }
    /** 在左侧斜坡与右侧台地边缘撒 n 个点；edge=true 时只贴近护栏/墙根。 */
    const scatter = (n: number, minOff: number, maxOff: number, sMin: number, sMax: number, leftOnly = false, rightOnly = false): Pt[] => {
      const out: Pt[] = [];
      let guard = 0;
      while (out.length < n && guard++ < n * 12) {
        const z = LOOP_MAIN_BOTTOM_Z + 1 + rnd() * 70;
        const side = rightOnly ? 1 : leftOnly ? -1 : rnd() < 0.62 ? -1 : 1;
        const off = minOff + rnd() * (maxOff - minOff);
        // 右侧院门开口 / 石阶 / 通往房门的石板路上不长草（踩踏带）
        if (side > 0 && off < SEASIDE_ROAD_HALF + 5.6 && SEASIDE_GATEWAY_Z.some((gz) => Math.abs(z - gz) < 1.5)) {
          continue;
        }
        const x = seasideCenterX(z) + side * off;
        const y = side < 0 ? seasideLeftSlopeY(x, z) : seasideTerraceY(x, z);
        out.push({ x, y: y + 0.02, z, rot: rnd() * Math.PI * 2, scale: sMin + rnd() * (sMax - sMin) });
      }
      return out;
    };

    // 房屋周围 / 房前屋后庭院地被：把 off 8~22 的空草地铺上低草与野花
    const yardScatter = (n: number, minOff: number, maxOff: number, sMin: number, sMax: number): Pt[] => {
      const out: Pt[] = [];
      let guard = 0;
      while (out.length < n && guard++ < n * 14) {
        const z = LOOP_MAIN_BOTTOM_Z + 2 + rnd() * 67;
        const off = minOff + rnd() * (maxOff - minOff);
        if (off < 16 && SEASIDE_GATEWAY_Z.some((gz) => Math.abs(z - (gz + 0.55)) < 1.5)) continue;
        const x = seasideCenterX(z) + off;
        const y = seasideTerraceY(x, z);
        out.push({ x, y: y + 0.02, z, rot: rnd() * Math.PI * 2, scale: sMin + rnd() * (sMax - sMin) });
      }
      return out;
    };

    /**
     * 花海撒点：用户要求"空的地面都要弄上花，跟花海一样"。
     * 这里先给住宅/入户石板路做排除判据，再按 off 区间均匀撒点；
     * off<0 走左侧斜坡，off>0 走右侧台地，和草/树使用同一套高度函数。
     */
    const inHouse = (x: number, z: number): boolean => {
      const off = x - seasideCenterX(z);
      return (
        (Math.abs(z - 3) < 5.55 && Math.abs(off - 11.5) < 3.9) ||
        (Math.abs(z + 18) < 4.4 && Math.abs(off - 12.7) < 3.3) ||
        (Math.abs(z + 39) < 4.4 && Math.abs(off - 13.9) < 3.3)
      );
    };
    const onYardPath = (z: number, off: number): boolean =>
      off < 17 && SEASIDE_GATEWAY_Z.some((gz) => Math.abs(z - (gz + 0.55)) < 1.5);

    const flowerScatter = (
      n: number,
      offMin: number,
      offMax: number,
      sMin: number,
      sMax: number,
      accept?: (x: number, z: number, off: number) => boolean,
    ): Pt[] => {
      const out: Pt[] = [];
      let guard = 0;
      while (out.length < n && guard++ < n * 25) {
        const z = -51 + rnd() * 70;
        const off = offMin + rnd() * (offMax - offMin);
        const x = seasideCenterX(z) + off;
        if (accept && !accept(x, z, off)) continue;
        const y = off < 0 ? seasideLeftSlopeY(x, z) : seasideTerraceY(x, z);
        out.push({ x, y: y + 0.02, z, rot: rnd() * Math.PI * 2, scale: sMin + rnd() * (sMax - sMin) });
      }
      return out;
    };

    const addGrass = (name: string, pts: Pt[], tints: number) => {
      for (let tint = 0; tint < tints; tint++) {
        const mine = pts.filter((_, i) => i % tints === tint);
        if (mine.length === 0) continue;
        const geo = this.track(toBufferGeometry(buildGrassTuft(1)));
        this.applyGrassPalette(geo, GRASS_PALETTES[tint]);
        const mesh = new THREE.InstancedMesh(geo, mat, mine.length);
        mesh.name = `seaside-cover-${name}-${tint}`;
        this.fillInstances(mesh, mine);
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.root.add(mesh);
      }
    };

    // 低草：贴近路缘与护栏根、墙根
    addGrass('grass-low', [
      ...scatter(1500, SEASIDE_ROAD_HALF + 0.4, SEASIDE_ROAD_HALF + 6.2, 0.3, 0.52, true),
      ...scatter(820, SEASIDE_ROAD_HALF + 0.66, SEASIDE_ROAD_HALF + 3.8, 0.28, 0.5, false, true),
    ], 3);
    // 中草：斜坡中段 / 台地靠里
    addGrass('grass-mid', [
      ...scatter(1000, SEASIDE_ROAD_HALF + 1.5, SEASIDE_ROAD_HALF + 8.5, 0.55, 0.82, true),
      ...scatter(460, SEASIDE_ROAD_HALF + 0.8, SEASIDE_ROAD_HALF + 4.2, 0.52, 0.78, false, true),
    ], 3);
    // 高草：护栏外侧一丛丛探出来（参考图里护栏边就是长草）
    addGrass('grass-tall', [
      ...scatter(430, SEASIDE_ROAD_HALF + 0.55, SEASIDE_ROAD_HALF + 2.6, 0.78, 1.08, true),
      ...scatter(90, SEASIDE_ROAD_HALF + 0.66, SEASIDE_ROAD_HALF + 1.9, 0.74, 0.98, false, true),
    ], 3);

    // 花簇：三色系，护栏外侧与台地边缘
    for (let k = 0; k < 3; k++) {
      const pts = [
        ...scatter(16, SEASIDE_ROAD_HALF + 0.7, SEASIDE_ROAD_HALF + 4.4, 0.72, 1.02, true),
        ...scatter(12, SEASIDE_ROAD_HALF + 0.75, SEASIDE_ROAD_HALF + 3.2, 0.68, 0.95, false, true),
        ...yardScatter(12, 8.6, 19.6, 0.62, 0.92),
      ];
      const geo = this.track(toBufferGeometry(buildFlowerCluster(FLOWER_PALETTES[k])));
      const mesh = new THREE.InstancedMesh(geo, flowerMat, pts.length);
      mesh.name = `seaside-cover-flower-${k}`;
      this.fillInstances(mesh, pts);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);
    }

    // 薰衣草（替换掉原来的蕨类）：斜坡中段 / 台地角落 + 上层花园内侧
    {
      const pts = [
        ...scatter(60, SEASIDE_ROAD_HALF + 2.2, SEASIDE_ROAD_HALF + 7.5, 0.72, 1.0, true),
        ...scatter(30, SEASIDE_ROAD_HALF + 1.2, SEASIDE_ROAD_HALF + 3.6, 0.68, 0.95, false, true),
        ...flowerScatter(180, 29.3, 33.0, 0.78, 1.12),
      ];
      const geo = this.track(toBufferGeometry(buildLavender(1)));
      const mesh = new THREE.InstancedMesh(geo, flowerMat, pts.length);
      mesh.name = 'seaside-cover-lavender';
      this.fillInstances(mesh, pts);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);
    }

    // 回路新增：坡顶 / 坡底两个半圆土丘上的地被（弯心小花园 + 坡顶外肩）
    const knollPts = (
      which: 'top' | 'bottom',
      n: number,
      rMin: number,
      rMax: number,
      sMin: number,
      sMax: number,
    ): Pt[] => {
      const out: Pt[] = [];
      const c = which === 'top' ? TOP_CENTER : BOTTOM_CENTER;
      const side = which === 'top' ? 1 : -1;
      for (let i = 0; i < n; i++) {
        const a = 0.14 + rnd() * (Math.PI - 0.28);
        const r = rMin + rnd() * (rMax - rMin);
        const x = c.x + r * Math.cos(a);
        const z = c.z + side * r * Math.sin(a);
        const y = (which === 'top' ? topKnollY(x, z) : bottomKnollY(x, z)) ?? 0;
        out.push({ x, y: y + 0.02, z, rot: rnd() * Math.PI * 2, scale: sMin + rnd() * (sMax - sMin) });
      }
      return out;
    };
    addGrass('loop-top-garden', knollPts('top', 440, 1.5, 9.2, 0.32, 0.62), 3);
    addGrass('loop-bottom-garden', knollPts('bottom', 380, 1.5, 9.2, 0.32, 0.62), 3);
    addGrass('loop-top-shoulder', knollPts('top', 520, 16.5, 26, 0.34, 0.66), 3);

    // ===== 花海：把院墙外、屋后、上层花园内侧和左侧斜坡上的空地铺满野花 =====
    /**
     * 分区撒点：
     * - 右侧台地 4.8..22.8m（避开住宅、入户石板路与上层小径的墙）；
     * - 上层小径内侧花园 29.2..33m（陆地核心到 x=34 就结束，再往外是海）；
     * - 左侧护栏外的斜坡 -16..-4.8m（同样贴着陆地核心，往外是岸坡/海）；
     * - 坡顶 / 坡底两处弯心花园与坡顶外肩。
     * 每丛 5 朵花，约 270 顶点；2940 丛 ≈ 79 万顶点，比原来的蕨类多，
     * 但远小于把 high-detail 花簇复制几千份的代价。
     */
    const meadowPts: Pt[] = [
      ...flowerScatter(900, 4.8, 22.8, 0.8, 1.2, (x, z, off) => !inHouse(x, z) && !onYardPath(z, off)),
      ...flowerScatter(850, 29.2, 33.0, 0.85, 1.25),
      ...flowerScatter(650, -16, -4.8, 0.85, 1.25),
      ...knollPts('top', 220, 1.5, 9.2, 0.8, 1.15),
      ...knollPts('bottom', 220, 1.5, 9.2, 0.8, 1.15),
      ...knollPts('top', 100, 17, 25, 0.8, 1.15),
    ];
    const meadowCount = MEADOW_PALETTES.length;
    for (let k = 0; k < meadowCount; k++) {
      const mine = meadowPts.filter((_, i) => i % meadowCount === k);
      if (mine.length === 0) continue;
      const geo = this.track(toBufferGeometry(buildMeadowFlower(MEADOW_PALETTES[k], 1)));
      const mesh = new THREE.InstancedMesh(geo, flowerMat, mine.length);
      mesh.name = `seaside-meadow-${k}`;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.fillInstances(mesh, mine);
      this.root.add(mesh);
    }


    addGrass('yard-lawn', yardScatter(1150, 8.2, 21.8, 0.26, 0.6), 3);
    addGrass('yard-tall', yardScatter(260, 8.4, 21.4, 0.55, 0.86), 3);

    // 回路新增：上层花园小径内侧路缘草带
    {
      const pts: Pt[] = [];
      for (let i = 0; i < 380; i++) {
        const z = -50 + rnd() * 67;
        const off = 26 + LOOP_LANE_HALF + 0.5 + rnd() * 1.9;
        const x = seasideCenterX(z) + off;
        const y = seasideTerraceY(x, z);
        pts.push({ x, y: y + 0.02, z, rot: rnd() * Math.PI * 2, scale: 0.3 + rnd() * 0.22 });
      }
      addGrass('loop-lane-low', pts, 3);
    }

    // 回路新增：两处花园与坡顶外肩的野花
    for (let k = 0; k < 3; k++) {
      const pts = [
        ...knollPts('top', 9, 2, 9, 0.7, 0.95),
        ...knollPts('bottom', 9, 2, 9, 0.7, 0.95),
        ...knollPts('top', 6, 17.5, 25, 0.7, 0.95),
      ];
      const geo = this.track(toBufferGeometry(buildFlowerCluster(FLOWER_PALETTES[k])));
      const mesh = new THREE.InstancedMesh(geo, flowerMat, pts.length);
      mesh.name = `seaside-cover-loop-flower-${k}`;
      this.fillInstances(mesh, pts);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);
    }
  }

  private fillInstances(mesh: THREE.InstancedMesh, pts: Array<{ x: number; y: number; z: number; rot: number; scale: number }>): void {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    pts.forEach((p, i) => {
      pos.set(p.x, p.y, p.z);
      q.setFromAxisAngle(up, p.rot);
      scl.setScalar(p.scale);
      m.compose(pos, q, scl);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    const bs = mesh.geometry.boundingSphere;
    if (bs) bs.radius *= 1.6;
  }
}

/** 只是为了类型闭环：PlantGeometry 在本文件里被引用（buildGrassTuft 的返回类型）。 */
export type { PlantGeometry };
/** 露给场景/调试用：路宽常量转出，免得别处再 import 地形模块。 */
export { SEASIDE_ROAD_HALF };
/** 路高函数转出（草地贴地由 terrain 模块算，这里顺带导出方便调用方）。 */
export { seasideRoadY };
