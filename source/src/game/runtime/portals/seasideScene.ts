import * as THREE from 'three';
import type { InputManager } from '../InputManager';
import type { CameraController } from '../CameraController';
import { createPortalGate, SEASIDE_PORTAL_PALETTE, type PortalGate } from './portalGate';
import { SeasideVegetation } from './seasideVegetation';
import { createSeasideTextures, type SeasideTextures } from './seasideTextures';
import { buildFlowerCluster, toBufferGeometry } from '../vegetation/plantGeometry';

/**
 * 第二场景：海边黄昏小径（「穿过门之后」的那一头）。
 *
 * 参考：抖音图文「珑 · 去爱那些让你感到平静和幸福的人和事」——
 * 黄昏的像素风海边下坡路：左手是护栏、海面与对岸灯火，右手是石墙、
 * 铁艺栏杆、探出墙头的三角梅和红瓦白墙的小楼，路灯是暖橙色的。
 *
 * 设计取舍：
 * - **独立 THREE.Scene**，不碰原场景的 levelLayout / Rapier 世界。
 *   原场景是 210×210 的村子，这里是 80m 长的下坡路，两套坐标系没有关系；
 *   硬塞进同一份碰撞数据只会把两边都弄脏。
 * - 这里不做跳跃/攀爬/开门，只有「第一人称走 + 看」。移动被限制在路面走廊内
 *   （左右 ±2.5m、前后 z∈[-55,22]），所以不需要碰撞体。
 * - 画面与主场景共用同一渲染器，按玩家设置的像素比上限渲染（不再强制低清像素化）；
 *   几何本身是低面数、平涂色块。
 *
 * 本轮整体翻新（2026-12-23）：
 * - 外海加了一座带旋转光束的灯塔、盘旋的海鸥和天际新月（用户不要船）；
 * - 左侧斜坡的行道树往坡下挪，打开从主路看海与灯塔的视线；
 * - 原来摆在车道里的两张长椅撤掉，坡底观景台改为左右各一张；
 * - 回程时空门同步换成 MC 风格黑曜石方块门（见 portalGate）。
 *
 * 坐标：道路沿 -Z 下坡，z=+22 是坡顶（入口），z=-58 到海平面。
 * 左手边是 -X（海），右手边是 +X（石墙、房子、花）。
 */

import {
  SEASIDE_ROAD_HALF,
  SEA_Y,
  SEASIDE_ENTRY_Z as ENTRY_Z,
  SEASIDE_GATEWAY_Z,
  SEASIDE_GATEWAY_HALF,
  seasideCenterX,
  seasideRoadY,
} from './seasideTerrain';
import {
  LOOP_MAIN_TOP_Z,
  LOOP_MAIN_BOTTOM_Z,
  HAIRPIN_R,
  LOOP_LANE_HALF,
  KNOLL_R,
  BOTTOM_CENTER,
  TOP_CENTER,
  LOOKOUT,
  hairpinPoint,
  arcHalfWidth,
  sectionYAt,
  upperLaneX,
  upperLaneY,
  topArcY,
  bottomArcY,
  knollPolarY,
  constrainSeasideLoop,
  loopPointAt,
  seasideGatePosition,
} from './seasideLoop';

export { SEASIDE_ROAD_HALF, seasideCenterX, seasideRoadY } from './seasideTerrain';
export { seasideGatePosition } from './seasideLoop';


/**
 * 小工具：把一串点连成带状网格（左右两列顶点）。
 *
 * `uScale` / `vScale` 把 UV 乘到带状体上：u 横向 0..1、v 沿路累计米数。
 * 传入缩放后贴图沿路按米重复（路面每 ~3m 一块、泥土每 ~2.5m 一块），
 * 不依赖共享纹理自身的 repeat（改那个会波及所有使用该贴图的材质）。
 */
function buildRibbon(
  samples: Array<{ lx: number; ly: number; lz: number; rx: number; ry: number; rz: number }>,
  uScale = 1,
  vScale = 1,
): THREE.BufferGeometry {
  const n = samples.length;
  const pos = new Float32Array(n * 2 * 3);
  const uv = new Float32Array(n * 2 * 2);
  const idx: number[] = [];
  let dist = 0;
  for (let i = 0; i < n; i++) {
    const s = samples[i];
    pos.set([s.lx, s.ly, s.lz, s.rx, s.ry, s.rz], i * 6);
    if (i < n - 1) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    uv.set([0, dist * vScale, uScale, dist * vScale], i * 4);
    if (i > 0) {
      const p = samples[i - 1];
      const dmx = (p.lx + p.rx) / 2 - (s.lx + s.rx) / 2;
      const dmy = (p.ly + p.ry) / 2 - (s.ly + s.ry) / 2;
      const dmz = (p.lz + p.rz) / 2 - (s.lz + s.rz) / 2;
      dist += Math.hypot(dmx, dmy, dmz);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** 径向渐变圆斑贴图（灯光光池 / 光晕）。 */
function radialTexture(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,255,255,0.35)'): THREE.Texture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.4, mid);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * 简易确定性随机（不让每次进场景花的位置都变——构图要可复现）。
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

interface HouseOpts {
  w: number;
  h: number;
  d: number;
  wall: number;
  roof: number;
  /** 暖光窗的数量/位置由 seed 决定 */
  seed: number;
  balcony?: boolean;
  chimney?: boolean;
  /** 木百叶（配色随房子变：墨绿 / 棕） */
  shutters?: boolean;
  shutterColor?: number;
  /** 一层窗上的条纹遮阳篷 */
  awning?: boolean;
  /** 门前的木格栅花架 */
  pergola?: boolean;
}

export class SeasideScene {
  readonly scene = new THREE.Scene();
  /** 返回门的视觉体（PortalSystem 也读同一坐标做触发） */
  readonly gate: PortalGate;

  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly textures: THREE.Texture[] = [];

  private x = 0;
  private z = ENTRY_Z;
  /** 当前脚下地面高度（由回路投影得出） */
  private groundY = seasideRoadY(ENTRY_Z);
  private bobPhase = 0;
  private bobAmp = 0;

  /** 植被：村庄同款树 / 灌木 / 三角梅 / 草 / 花（独立模块，见 seasideVegetation.ts） */
  private readonly veg: SeasideVegetation;
  private readonly petals: THREE.InstancedMesh;
  private readonly petalSeed: Array<{ x: number; z: number; y: number; vy: number; sway: number; rot: number; speed: number }> = [];
  /** 灯塔旋转光束（灯室高度处的父节点） */
  private lighthouseBeam: THREE.Group | null = null;
  /** 灯塔灯室材质（呼吸闪烁） */
  private lighthouseLampMat: THREE.MeshBasicMaterial | null = null;
  /** 灯塔光晕材质（呼吸闪烁） */
  private lighthouseGlowMat: THREE.SpriteMaterial | null = null;
  /** 海鸥：绕固定海面圆心盘旋 */
  private readonly gulls: Array<{ sprite: THREE.Sprite; cx: number; cz: number; radius: number; speed: number; phase: number; height: number }> = [];
  private readonly seaMat: THREE.ShaderMaterial;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly lampGlowMats: THREE.SpriteMaterial[] = [];
  private readonly lampLights: THREE.PointLight[] = [];
  private readonly glowTex: THREE.Texture;
  /** 程序化贴图（灰泥 / 瓦楞 / 毛石 / 沥青 / 泥土 / 木纹 / 遮阳篷） */
  private readonly stx: SeasideTextures;

  constructor(private readonly camera: CameraController) {
    const scene = this.scene;
    scene.background = new THREE.Color(0x0b1424);
    scene.fog = new THREE.Fog(0x24304a, 60, 320);

    this.glowTex = radialTexture();
    this.textures.push(this.glowTex);
    this.stx = createSeasideTextures();
    this.textures.push(...this.stx.all);

    // ---------- 天空 ----------
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, -0.05, 1.0);
          // 线性空间的黄昏：天顶深靛蓝 → 中段蓝紫 → 地平线珊瑚粉
          vec3 top = vec3(0.015, 0.030, 0.085);
          vec3 mid = vec3(0.055, 0.095, 0.200);
          vec3 hor = vec3(0.560, 0.230, 0.150);
          vec3 col = mix(hor, mid, smoothstep(0.0, 0.14, h));
          col = mix(col, top, smoothstep(0.10, 0.62, h));
          // 西边（-X）那一侧的地平线余晖更亮：太阳刚落到海那边
          float west = clamp(-d.x * 0.5 + 0.5, 0.0, 1.0);
          float band = pow(1.0 - clamp(abs(h) * 1.02, 0.0, 1.0), 9.0);
          col += vec3(0.62, 0.22, 0.10) * band * (0.35 + 0.65 * west);
          // 地平线上方一条薄薄的粉紫云带
          float cloud = sin(d.x * 9.0 + d.z * 4.0 + uTime * 0.01) * 0.5 + 0.5;
          col += vec3(0.28, 0.10, 0.10) * smoothstep(0.03, 0.10, h) * (1.0 - smoothstep(0.10, 0.22, h)) * cloud * 0.55;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 16), this.skyMat);
    scene.add(sky);
    this.disposables.push(sky.geometry, this.skyMat);

    // ---------- 星星 ----------
    {
      const rnd = mulberry32(0x51a7);
      const count = 520;
      const arr = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const az = rnd() * Math.PI * 2;
        const el = Math.asin(0.08 + rnd() * 0.9);
        const r = 480;
        arr[i * 3] = Math.cos(el) * Math.cos(az) * r;
        arr[i * 3 + 1] = Math.sin(el) * r;
        arr[i * 3 + 2] = Math.cos(el) * Math.sin(az) * r;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const mat = new THREE.PointsMaterial({
        color: 0xcfe0ff,
        size: 1.5,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        fog: false,
      });
      scene.add(new THREE.Points(geo, mat));
      this.disposables.push(geo, mat);
    }

    // ---------- 光照 ----------
    const hemi = new THREE.HemisphereLight(0x6d84c4, 0x35261a, 1.15);
    scene.add(hemi);
    const sunset = new THREE.DirectionalLight(0xffa070, 1.35);
    sunset.position.set(-70, 22, -50);
    sunset.castShadow = true;
    sunset.shadow.mapSize.set(1024, 1024);
    sunset.shadow.camera.left = -45;
    sunset.shadow.camera.right = 45;
    sunset.shadow.camera.top = 45;
    sunset.shadow.camera.bottom = -45;
    sunset.shadow.camera.near = 1;
    sunset.shadow.camera.far = 220;
    sunset.shadow.bias = -0.0006;
    scene.add(sunset);
    scene.add(sunset.target);
    sunset.target.position.set(0, 0, -10);
    const ambient = new THREE.AmbientLight(0x2d3d66, 0.55);
    scene.add(ambient);

    // ---------- 海面 ----------
    /**
     * 海面着色器：多向波法线 + 菲涅尔天空反射 + 落日光带 + 浪尖白沫 + 近岸潮线。
     *
     * 之前的版本只有两条横向 sin 亮带，看上去像"蓝色条纹地板"：
     * 没有透视（远处的浪和脚边一样粗）、没有反射、没有岸线。
     * 现在全部从世界坐标算：
     * - 法线：4 组不同方向/频率/速度的波 + 域扭曲，高频细波随距离淡出（抗闪烁）；
     * - 反射：按菲涅尔混合"天空反射色"（地平线暖橙粉 → 天顶深蓝），
     *   再用反射向量与落日方向做高次幂点积 → 落日在海面上的碎金反光带；
     * - 白沫：波峰超过阈值处出现短促的浪花（按世界坐标打散，不是整条直线）；
     * - 岸线：与左侧斜坡底边同一公式（2.2*sin((z-20)*0.035) - 46），
     *   贴岸处泛青、并有两道向岸推进又退去的白沫带。
     *
     * 坐标说明：海平面在 SEA_Y，外海在 -X / -Z 方向；岸线在 x ≈ -46 附近。
     */
this.seaMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vW;

        // 与片元一致的波场（高度+梯度）：偏平缓的长涌浪，避免碎成密集条纹
        vec3 waveField(vec2 p, float t, float fine) {
          vec3 r = vec3(0.0);
          vec2 d; float k, ph; float a, warp;
          // 主涌浪
          d = normalize(vec2(0.92, 0.40)); k = 0.14; a = 0.60;
          ph = dot(p, d) * k - t * 0.78;
          r.x += a * sin(ph); r.yz += a * k * d * cos(ph);
          // 斜交长涌
          d = normalize(vec2(0.34, -0.94)); k = 0.23; a = 0.32;
          ph = dot(p, d) * k - t * 0.62 + 2.1;
          r.x += a * sin(ph); r.yz += a * k * d * cos(ph);
          // 域扭曲风浪
          d = normalize(vec2(1.0, 0.52)); k = 0.55; a = 0.11 * (0.22 + 0.78 * fine);
          warp = sin(dot(p, vec2(-0.30, 0.42)) * 0.72 + t * 0.24) * 1.35;
          ph = dot(p, d) * k - t * 1.12 + warp;
          r.x += a * sin(ph); r.yz += a * k * d * cos(ph);
          // 中频起伏
          d = normalize(vec2(0.22, 1.0)); k = 1.25; a = 0.045 * fine;
          warp = sin(dot(p, vec2(0.55, 0.21)) * 1.05 - t * 0.42) * 1.2;
          ph = dot(p, d) * k - t * 1.72 + warp;
          r.x += a * sin(ph); r.yz += a * k * d * cos(ph);
          return r;
        }

        float islandDist(vec2 p) {
          vec2 b = vec2(max(abs(p.x - 8.0) - 26.0, 0.0), max(abs(p.y + 14.0) - 42.0, 0.0));
          float d = length(b);
          d = min(d, length(p - vec2(13.0, 20.0)) - 27.0);
          d = min(d, length(p - vec2(11.7, -52.0)) - 23.0);
          return max(d, 0.0);
        }

        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          float dIsl = islandDist(w.xz);
          // 靠岸处把起伏收掉，避免波面插进沙滩/礁石
          float atten = smoothstep(9.0, 24.0, dIsl);
          vec3 wf = waveField(w.xz, uTime, 1.0);
          w.y += wf.x * atten;
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vW;

        vec3 waveField(vec2 p, float t, float fine) {
          vec3 r = vec3(0.0);
          vec2 d; float k, ph; float a, warp;
          d = normalize(vec2(0.92, 0.40)); k = 0.14; a = 0.60;
          ph = dot(p, d) * k - t * 0.78;
          r.x += a * sin(ph); r.yz += a * k * d * cos(ph);
          d = normalize(vec2(0.34, -0.94)); k = 0.23; a = 0.32;
          ph = dot(p, d) * k - t * 0.62 + 2.1;
          r.x += a * sin(ph); r.yz += a * k * d * cos(ph);
          d = normalize(vec2(1.0, 0.52)); k = 0.55; a = 0.11 * (0.22 + 0.78 * fine);
          warp = sin(dot(p, vec2(-0.30, 0.42)) * 0.72 + t * 0.24) * 1.35;
          ph = dot(p, d) * k - t * 1.12 + warp;
          r.x += a * sin(ph); r.yz += a * k * d * cos(ph);
          d = normalize(vec2(0.22, 1.0)); k = 1.25; a = 0.045 * fine;
          warp = sin(dot(p, vec2(0.55, 0.21)) * 1.05 - t * 0.42) * 1.2;
          ph = dot(p, d) * k - t * 1.72 + warp;
          r.x += a * sin(ph); r.yz += a * k * d * cos(ph);
          return r;
        }

        float islandDist(vec2 p) {
          vec2 b = vec2(max(abs(p.x - 8.0) - 26.0, 0.0), max(abs(p.y + 14.0) - 42.0, 0.0));
          float d = length(b);
          d = min(d, length(p - vec2(13.0, 20.0)) - 27.0);
          d = min(d, length(p - vec2(11.7, -52.0)) - 23.0);
          return max(d, 0.0);
        }

        void main() {
          float t = uTime;
          vec2 p = vW.xz;
          float dist = length(cameraPosition - vW);
          // 近处保留细碎反光，远处收成平缓的大涌浪
          float fineFade = 1.0 - smoothstep(45.0, 300.0, dist);

          // ---- 波场：高度 h 与水平梯度 grad ----
          vec3 wf = waveField(p, t, fineFade);
          float h = wf.x;
          vec2 grad = wf.yz;
          // 很轻的细波扰动法线，提供水面的流动细光，不要压过大涌浪的形体
          {
            vec2 d1 = normalize(vec2(0.74, 0.67));
            float ph1 = dot(p, d1) * 3.6 - t * 3.1 + sin(dot(p, vec2(-0.9, 0.7)) * 1.1 + t * 0.8) * 0.8;
            grad += d1 * 3.6 * 0.010 * fineFade * cos(ph1);
            vec2 d2 = normalize(vec2(-0.42, 0.91));
            float ph2 = dot(p, d2) * 5.4 - t * 4.2 + sin(dot(p, vec2(0.8, 1.1)) * 0.95 - t * 0.65) * 0.9;
            grad += d2 * 5.4 * 0.007 * fineFade * cos(ph2);
          }

          float nStr = 0.64 + 0.42 * fineFade;
          vec3 N = normalize(vec3(-grad.x * nStr, 1.0, -grad.y * nStr));
          vec3 V = normalize(cameraPosition - vW);
          float nv = clamp(dot(N, V), 0.0, 1.0);

          // ---- 环岛岸线距离（米）：岛外为正，岸边为 0 ----
          float dIsl = islandDist(p);
          float shoreDist = max(dIsl - 9.0, 0.0);
          float theta = atan(p.y + 13.0, p.x + 1.0);
          float shallow = 1.0 - smoothstep(6.0, 58.0, shoreDist);
          float veryShallow = 1.0 - smoothstep(0.0, 12.0, shoreDist);

          // ---- 海水本体色：外海沉稳靛蓝 → 中段蓝青 → 近岸柔和的青绿 ----
          vec3 deepC = vec3(0.0035, 0.017, 0.055);
          vec3 midC  = vec3(0.012, 0.052, 0.125);
          vec3 shalC = vec3(0.024, 0.102, 0.116);
          vec3 body = mix(deepC, midC, 0.28 + 0.52 * (1.0 - smoothstep(40.0, 320.0, shoreDist)));
          body = mix(body, shalC, shallow * (0.30 + 0.24 * veryShallow));
          // 波谷略暗、迎光波峰略亮
          body *= 0.88 + 0.20 * clamp(h * 0.42 + 0.5, 0.0, 1.0);

          // ---- 天空反射色（按反射仰角：地平线暖橙粉 → 高空深蓝紫）----
          vec3 R = reflect(-V, N);
          float ry = clamp(R.y, 0.0, 1.0);
          vec3 skyRef = mix(vec3(0.62, 0.29, 0.19), vec3(0.30, 0.15, 0.26), smoothstep(0.0, 0.13, ry));
          skyRef = mix(skyRef, vec3(0.075, 0.085, 0.20), smoothstep(0.11, 0.42, ry));
          skyRef = mix(skyRef, vec3(0.012, 0.028, 0.075), smoothstep(0.40, 0.88, ry));

          // 菲涅尔：掠射角强反射；贴岸俯视处压一档，让青绿本体色透出来
          float nearShoreCut = mix(0.55, 1.0, 1.0 - smoothstep(0.0, 24.0, shoreDist));
          float fres = (0.04 + 0.96 * pow(1.0 - nv, 5.0)) * 0.92 * nearShoreCut;
          vec3 col = mix(body, skyRef, clamp(fres, 0.0, 1.0));

          // 浪峰透光：迎光面泛一点青绿
          float crestLit = smoothstep(0.18, 0.72, h) * (0.3 + 0.7 * fineFade);
          col += vec3(0.045, 0.135, 0.115) * crestLit * 0.22;

          // ---- 落日反光：一条暖金色的碎光带，随时间粼粼闪动 ----
          vec3 sunDir = normalize(vec3(-0.82, 0.17, -0.52));
          float sd = max(dot(R, sunDir), 0.0);
          float sp1 = sin(p.x * 3.3 + p.y * 2.7 + t * 2.1) * sin(p.y * 2.2 - p.x * 1.3 - t * 1.6);
          float sp2 = sin(p.x * 6.7 - t * 2.6) * sin(p.y * 5.9 + t * 2.0);
          float sparkle = clamp(0.55 + 0.30 * sp1 + 0.15 * sp2, 0.0, 1.0);
          col += vec3(1.0, 0.66, 0.34) * pow(sd, 190.0) * 3.4 * mix(0.5, 1.0, fineFade) * sparkle;
          col += vec3(0.95, 0.47, 0.23) * pow(sd, 28.0) * 0.30 * sparkle;
          col += vec3(1.0, 0.76, 0.50) * pow(sd, 5.0) * 0.075;

          // ---- 浪尖白沫：只在较高波峰上零星拉丝，保持海面干净 ----
          float crest = smoothstep(0.56, 1.08, h);
          float streak = 0.25 + 0.75 * smoothstep(0.2, 0.9,
            sin(p.x * 0.36 + p.y * 1.45 + sin(p.y * 0.45 + t * 0.5) * 1.6) * 0.5 + 0.5);
          float caps = crest * streak * (0.25 + 0.75 * fineFade);
          col += vec3(0.62, 0.68, 0.73) * caps * 0.30;

          // ---- 环岛岸线：贴岸细白洗刷 + 两道向岸推进的柔和碎浪带 ----
          float angN = sin(theta * 9.0 + t * 0.28) * 0.5 + sin(theta * 19.0 - 1.1) * 0.5;
          float wash = 0.55 + 0.45 * sin(t * 1.15 + theta * 8.0 + sin(theta * 3.5) * 1.8);
          float edgeFoam = (1.0 - smoothstep(0.0, 1.9 + 0.8 * wash, shoreDist)) * (0.55 + 0.45 * wash);
          float bandA = smoothstep(0.78, 0.985, sin(shoreDist * 0.82 + t * 1.05 + angN * 1.5 + sin(theta * 4.5) * 0.6));
          float bandB = smoothstep(0.84, 0.995, sin(shoreDist * 0.58 + t * 0.82 + 2.3 + angN * 1.0));
          float washMask = 1.0 - smoothstep(2.0, 34.0, shoreDist);
          float breakers = (bandA * 0.46 + bandB * 0.32) * washMask;
          float porous = 0.4 + 0.6 * smoothstep(0.3, 0.82, sin(p.x * 1.55 + p.y * 1.95 + t * 0.9) * 0.5 + 0.5);
          float shoreFoam = clamp(edgeFoam * 0.95 + breakers * porous, 0.0, 0.9);
          col = mix(col, vec3(0.74, 0.80, 0.84), shoreFoam * 0.76);

          // ---- 远处海面融入黄昏雾气 ----
          float haze = smoothstep(220.0, 1300.0, dist);
          col = mix(col, vec3(0.36, 0.17, 0.15), haze * 0.62);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600, 260, 260), this.seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(18, SEA_Y, -22);
    sea.frustumCulled = false;
    scene.add(sea);
    this.disposables.push(sea.geometry, this.seaMat);

    // ---------- 对岸远山 + 渔村灯火 ----------
    this.buildFarCoast();
    // ---------- 天际新月 + 海上灯塔 + 海鸥 ----------
    this.buildMoon();
    this.buildLighthouse();
    this.buildGulls();

    // ---------- 路面、路缘、井盖/排水箅（路面与路缘是绕回路整圈连续的） ----------
    this.buildRoad();
    this.buildLoopRoad();

    // ---------- 连续地面（把主路坡地、台地、两处发卡弯土丘做成同一张网格，无接缝无漏底） ----------
    this.buildGround();

    // ---------- 回路：两处发卡弯 + 上层花园小径的护墙/矮墙、坡底观景台 ----------
    this.buildLoopPaths();
    this.buildLookout();

    // ---------- 右侧石墙 + 铁栏 ----------
    this.buildWallAndFence();

    // ---------- 三处院门：石阶 + 门柱 + 灯 + 通往各栋房门的石板路 ----------
    this.buildGateways();

    // ---------- 左侧护栏 ----------
    this.buildGuardrail();

    // ---------- 房子 ----------
    this.buildHouses();

    // ---------- 树 / 灌木 / 三角梅 / 草 / 野花（村庄同款植被管线） ----------
    this.veg = new SeasideVegetation();
    this.scene.add(this.veg.root);

    // ---------- 路灯 ----------
    this.buildLamps();

    // ---------- 电线 ----------

    // ---------- 小品：长椅 / 陶盆花 ----------
    this.buildProps();

    // ---------- 飘落的花瓣 ----------
    {
      const count = 120;
      const geo = new THREE.PlaneGeometry(0.14, 0.075);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe2506a,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
      });
      this.petals = new THREE.InstancedMesh(geo, mat, count);
      this.petals.frustumCulled = false;
      const rnd = mulberry32(0xb0a1);
      for (let i = 0; i < count; i++) {
        this.petalSeed.push({
          x: (rnd() - 0.5) * 16,
          z: 19 - rnd() * 69,
          y: 0.5 + rnd() * 8,
          vy: 0.25 + rnd() * 0.45,
          sway: 0.4 + rnd() * 0.8,
          rot: rnd() * Math.PI * 2,
          speed: 0.4 + rnd() * 1.2,
        });
      }
      scene.add(this.petals);
      this.disposables.push(geo, mat);
    }

    // ---------- 回程门（暖金粉）：立在坡底海角观景台中央 ----------
    const gatePos = seasideGatePosition();
    this.gate = createPortalGate(SEASIDE_PORTAL_PALETTE, {
      baseY: gatePos.y,
      radius: 1.7,
    });
    this.gate.group.position.x = gatePos.x;
    this.gate.group.position.z = gatePos.z;
    this.scene.add(this.gate.group);

    this.resetPose();
  }

  /** 进入场景：把相机放回坡顶入口，朝 -Z 望向大海。 */
  resetPose(): void {
    this.z = ENTRY_Z;
    this.x = seasideCenterX(ENTRY_Z) + 0.55;
    const fixed = constrainSeasideLoop(this.x, this.z);
    this.x = fixed.x;
    this.z = fixed.z;
    this.groundY = fixed.y;
    this.bobPhase = 0;
    this.bobAmp = 0;
    this.camera.yaw = 0.02;
    this.camera.pitch = -0.07;
    this.applyCamera();
  }

  private applyCamera(): void {
    this.camera.update(0);
    const eyeY = this.groundY + 1.65 + Math.sin(this.bobPhase) * this.bobAmp;
    this.camera.setPosition(this.x, eyeY, this.z);
  }

  /** 第一人称走 + 看。由 Game.update 在 Playing 且当前是海边场景时调用。 */
  update(dt: number, elapsedSeconds: number, input: InputManager): void {
    const step = Math.min(Math.max(dt, 0), 0.05);

    const look = input.consumeLookDelta();
    if (look.x !== 0 || look.y !== 0) this.camera.applyLook(look.x, look.y);

    const axes = input.moveAxes();
    let mvx = 0;
    let mvz = 0;
    if (axes.x !== 0 || axes.z !== 0) {
      const fwd = this.camera.forward;
      const rx = -fwd.z;
      const rz = fwd.x;
      mvx = fwd.x * -axes.z + rx * axes.x;
      mvz = fwd.z * -axes.z + rz * axes.x;
      const len = Math.hypot(mvx, mvz);
      if (len > 1) {
        mvx /= len;
        mvz /= len;
      }
    }
    const moving = mvx !== 0 || mvz !== 0;
    const speed = input.sprintHeld() ? 5.2 : 3.1;
    if (moving) {
      const candX = this.x + mvx * speed * step;
      const candZ = this.z + mvz * speed * step;
      // 走廊约束：贴着回路（主路 + 两处发卡弯 + 上层小径）走，外带坡底观景台圆盘，
      // 不让人掉进海里/穿进石墙/离开路面。
      const c = constrainSeasideLoop(candX, candZ);
      this.x = c.x;
      this.z = c.z;
      this.groundY = c.y;
      this.bobPhase += step * (input.sprintHeld() ? 11 : 8);
      this.bobAmp = THREE.MathUtils.lerp(this.bobAmp, 0.035, 0.12);
    } else {
      this.bobAmp = THREE.MathUtils.lerp(this.bobAmp, 0, 0.15);
    }

    this.applyCamera();

    // ---------- 动画 ----------
    this.skyMat.uniforms.uTime.value = elapsedSeconds;
    this.seaMat.uniforms.uTime.value = elapsedSeconds;
    this.gate.update(elapsedSeconds);
    this.veg.update(elapsedSeconds);

    // 灯塔光束缓慢旋转，灯室与光晕同步呼吸
    if (this.lighthouseBeam) this.lighthouseBeam.rotation.y = elapsedSeconds * 0.32;
    if (this.lighthouseLampMat) {
      const lamp = 0.75 + 0.25 * Math.sin(elapsedSeconds * 1.6);
      this.lighthouseLampMat.color.setRGB(1.0 * lamp, 0.74 * lamp, 0.38 * lamp);
    }
    if (this.lighthouseGlowMat) {
      this.lighthouseGlowMat.opacity = 0.5 + 0.12 * Math.sin(elapsedSeconds * 1.6);
    }

    // 海鸥：绕海面圆心盘旋 + 翅膀上下扇动（用纵向缩放模拟）
    for (const g of this.gulls) {
      const a = elapsedSeconds * g.speed + g.phase;
      g.sprite.position.set(
        g.cx + Math.cos(a) * g.radius,
        g.height + Math.sin(elapsedSeconds * 0.6 + g.phase) * 1.4,
        g.cz + Math.sin(a) * g.radius,
      );
      const flap = 0.35 + 0.65 * Math.abs(Math.sin(elapsedSeconds * 4.4 + g.phase * 3));
      g.sprite.scale.set(2.6, 1.5 * flap, 1);
    }

    // 路灯呼吸 + 轻微闪烁
    for (let i = 0; i < this.lampLights.length; i++) {
      const flick = 0.92 + 0.08 * Math.sin(elapsedSeconds * (3.1 + i * 0.7) + i * 1.9);
      this.lampLights[i].intensity = this.lampLights[i].userData.base * flick;
    }
    for (let i = 0; i < this.lampGlowMats.length; i++) {
      const flick = 0.92 + 0.08 * Math.sin(elapsedSeconds * (3.1 + i * 0.7) + i * 1.9);
      this.lampGlowMats[i].opacity = 0.62 * flick;
    }

    // 花瓣：以相机附近区域循环下落 + 横向摇摆
    const dummy = new THREE.Object3D();
    for (let i = 0; i < this.petalSeed.length; i++) {
      const p = this.petalSeed[i];
      // y 沿高度循环，可落在路面上方
      const span = 9.5;
      const t = (elapsedSeconds * p.vy + p.rot) % span;
      const py = seasideRoadY(p.z) + span - t;
      const px = seasideCenterX(p.z) + p.x + Math.sin(elapsedSeconds * p.speed + p.sway * 5) * 0.9;
      dummy.position.set(px, Math.max(py, seasideRoadY(p.z) + 0.04), p.z);
      dummy.rotation.set(elapsedSeconds * p.speed + p.rot, p.rot, Math.sin(elapsedSeconds * 2 + p.rot) * 0.8);
      dummy.updateMatrix();
      this.petals.setMatrixAt(i, dummy.matrix);
    }
    this.petals.instanceMatrix.needsUpdate = true;
  }

  /** 供调试/截图：直接摆个机位（主路下坡段；参数含义不变）。 */
  debugSetPose(z: number, offsetX: number, yaw: number, pitch: number): void {
    const zz = THREE.MathUtils.clamp(z, LOOP_MAIN_BOTTOM_Z + 0.5, LOOP_MAIN_TOP_Z - 0.5);
    const resolved = constrainSeasideLoop(seasideCenterX(zz) + offsetX, zz);
    this.x = resolved.x;
    this.z = resolved.z;
    this.groundY = resolved.y;
    this.camera.yaw = yaw;
    this.camera.pitch = pitch;
    this.bobAmp = 0;
    this.applyCamera();
  }

  /** 供调试/截图：沿回路线走 s 米（0 = 坡顶主路起点），横向偏移 off，朝向默认顺行进方向。 */
  debugSetLoopPose(s: number, off: number, yaw?: number, pitch = -0.05): void {
    const p = loopPointAt(s, off);
    const fixed = constrainSeasideLoop(p.x, p.z);
    this.x = fixed.x;
    this.z = fixed.z;
    this.groundY = fixed.y;
    this.camera.yaw = yaw ?? p.yaw;
    this.camera.pitch = pitch;
    this.bobAmp = 0;
    this.applyCamera();
  }

  get pose(): { x: number; y: number; z: number; yaw: number; pitch: number } {
    return {
      x: this.x,
      y: this.groundY + 1.65,
      z: this.z,
      yaw: this.camera.yaw,
      pitch: this.camera.pitch,
    };
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    for (const t of this.textures) t.dispose();
    this.gate.dispose();
    this.veg.dispose();
    this.scene.clear();
  }

  // =====================================================================
  // 场景搭建
  // =====================================================================

  private buildRoad(): void {
    // 路面、路缘、坡地/台地已改由 buildLoopRoad()（整圈连续路面）与 buildGround()（整张地面网格）生成，
    // 这里只留路面上的井盖、排水箅与中央虚线。
    // 路中央的淡黄色分隔虚线
    {
      const geo = new THREE.BoxGeometry(0.16, 0.02, 1.9);
      const mat = new THREE.MeshStandardMaterial({ color: 0xd6b47a, roughness: 0.9 });
      const count = 20;
      const inst = new THREE.InstancedMesh(geo, mat, count);
      const d = new THREE.Object3D();
      for (let i = 0; i < count; i++) {
        const z = 18 - i * 3.6;
        d.position.set(seasideCenterX(z) - 0.9, seasideRoadY(z) + 0.04, z);
        d.rotation.y = Math.atan2(seasideCenterX(z - 0.5) - seasideCenterX(z + 0.5), -1);
        d.updateMatrix();
        inst.setMatrixAt(i, d.matrix);
      }
      this.scene.add(inst);
      this.disposables.push(geo, mat);
    }

    // 路面上的铸铁井盖 ×2 + 路缘排水箅 ×4（有管线就有井盖，顺带打破大片同色路面）
    {
      const lidMat = new THREE.MeshStandardMaterial({ color: 0x3a3530, roughness: 0.62, metalness: 0.5 });
      const rimGeo = new THREE.CircleGeometry(0.46, 20);
      const innerGeo = new THREE.CircleGeometry(0.4, 16);
      const holeMat = new THREE.MeshStandardMaterial({ color: 0x1a1714, roughness: 0.9 });
      this.disposables.push(lidMat, holeMat, rimGeo, innerGeo);
      for (const [z, off] of [[7.5, -1.3], [-22.5, 1.1]] as Array<[number, number]>) {
        const slope = seasideRoadY(z + 0.5) - seasideRoadY(z - 0.5);
        const x = seasideCenterX(z) + off;
        const y = seasideRoadY(z) + 0.05;
        const rim = new THREE.Mesh(rimGeo, lidMat);
        rim.rotation.x = -Math.PI / 2 - Math.atan(slope);
        rim.position.set(x, y, z);
        rim.receiveShadow = true;
        const inner = new THREE.Mesh(innerGeo, holeMat);
        inner.rotation.copy(rim.rotation);
        inner.position.set(x, y + 0.008, z);
        this.scene.add(rim, inner);
        // 盖面上的十字筋
        for (const rz of [0, Math.PI / 2]) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.02, 0.06), lidMat);
          bar.position.set(x, y + 0.015, z);
          bar.rotation.set(-Math.atan(slope), rz, 0);
          this.scene.add(bar);
        }
      }
      // 排水箅：贴着右路缘的小铁栅
      const grateGeo = new THREE.BoxGeometry(0.34, 0.03, 0.62);
      const grateSlatGeo = new THREE.BoxGeometry(0.3, 0.035, 0.045);
      for (const z of [12, -3, -20, -42]) {
        const slope = seasideRoadY(z + 0.5) - seasideRoadY(z - 0.5);
        const x = seasideCenterX(z) + SEASIDE_ROAD_HALF - 0.36;
        const y = seasideRoadY(z) + 0.035;
        const g = new THREE.Mesh(grateGeo, lidMat);
        g.position.set(x, y, z);
        g.rotation.x = -Math.atan(slope);
        this.scene.add(g);
        for (let k = 0; k < 4; k++) {
          const sl = new THREE.Mesh(grateSlatGeo, holeMat);
          sl.position.set(x, y + 0.008, z - 0.21 + k * 0.14);
          sl.rotation.x = -Math.atan(slope);
          this.scene.add(sl);
        }
      }
    }
  }

  /**
   * 整圈连续路面：主路下坡 → 坡底发卡弯 → 上层花园小径 → 坡顶发卡弯 → 回到主路，
   * 用同一张 ribbon 一气呵成，宽度在弯道接入主路处平滑收窄/放宽，
   * 这样主路和弯道之间不会再有宽窄错位的裸土楔形缝。
   */
  private buildLoopRoad(): void {
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0xb19b80,
      map: this.stx.asphalt,
      roughness: 0.82,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0xd8b17a,
      map: this.stx.stucco,
      roughness: 0.8,
      side: THREE.DoubleSide,
    });
    this.disposables.push(roadMat, curbMat);

    interface Row {
      x: number;
      y: number;
      z: number;
      /** 行进方向右侧法线 */
      nx: number;
      nz: number;
      hw: number;
    }
    const rows: Row[] = [];
    // 1) 主路下坡 z=+20 → −51（最后 1m 由坡底发卡弯 a=π 的点接上）
    for (let z = LOOP_MAIN_TOP_Z; z > LOOP_MAIN_BOTTOM_Z + 1e-6; z -= 1) {
      rows.push({ x: seasideCenterX(z), y: seasideRoadY(z) + 0.02, z, nx: 1, nz: 0, hw: SEASIDE_ROAD_HALF });
    }
    // 2) 坡底发卡弯 a: π → 0（行进方向）
    const ARC_STEPS = 64;
    for (let k = 0; k <= ARC_STEPS; k++) {
      const a = Math.PI * (1 - k / ARC_STEPS);
      const p = hairpinPoint('bottom', a, HAIRPIN_R);
      rows.push({
        x: p.x,
        y: p.y + 0.02,
        z: p.z,
        nx: -Math.cos(a),
        nz: Math.sin(a),
        hw: arcHalfWidth('bottom', a),
      });
    }
    // 3) 上层花园小径 z=−51 → +19（行进方向 +Z，右侧法线 −X）
    for (let z = LOOP_MAIN_BOTTOM_Z + 1; z < LOOP_MAIN_TOP_Z - 1e-6; z += 1) {
      rows.push({ x: upperLaneX(z), y: upperLaneY(z) + 0.02, z, nx: -1, nz: 0, hw: LOOP_LANE_HALF });
    }
    // 4) 坡顶发卡弯 a: 0 → π（终点回到主路起点，闭合）
    for (let k = 0; k <= ARC_STEPS; k++) {
      const a = (Math.PI * k) / ARC_STEPS;
      const p = hairpinPoint('top', a, HAIRPIN_R);
      rows.push({
        x: p.x,
        y: p.y + 0.02,
        z: p.z,
        nx: -Math.cos(a),
        nz: -Math.sin(a),
        hw: arcHalfWidth('top', a),
      });
    }

    const makeStrip = (
      offA: (hw: number) => number,
      offB: (hw: number) => number,
      yOff: number,
      mat: THREE.Material,
      uScale: number,
      vScale: number,
    ): void => {
      const n = rows.length;
      const pos = new Float32Array(n * 2 * 3);
      const uv = new Float32Array(n * 2 * 2);
      const idx: number[] = [];
      let dist = 0;
      for (let i = 0; i < n; i++) {
        const r = rows[i];
        const oa = offA(r.hw);
        const ob = offB(r.hw);
        const ax = r.x + r.nx * oa;
        const az = r.z + r.nz * oa;
        const bx = r.x + r.nx * ob;
        const bz = r.z + r.nz * ob;
        pos.set([ax, r.y + yOff, az, bx, r.y + yOff, bz], i * 6);
        if (i > 0) {
          const p = rows[i - 1];
          dist += Math.hypot(r.x - p.x, r.z - p.z);
        }
        uv.set([0, dist * vScale, uScale, dist * vScale], i * 4);
        if (i < n - 1) {
          const a = i * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = true;
      this.scene.add(m);
    };

    // 路面
    makeStrip((hw) => -hw, (hw) => hw, 0, roadMat, 2.2, 0.3);
    // 两侧路缘石（连续到整圈）
    makeStrip((hw) => -(hw + 0.15), (hw) => -(hw - 0.28), 0.065, curbMat, 1, 1.4);
    makeStrip((hw) => hw - 0.28, (hw) => hw + 0.15, 0.065, curbMat, 1, 1.4);
  }

  /**
   * 一整张连续地面网格：覆盖整个场景（x∈[-56,84], z∈[-132,84]），高度函数分段拼接：
   * - z∈[-52,20]：与主路断面一致（左坡→路面带→右台地）；
   * - z>20：坡顶半圆土丘，外肩过渡到 z=20 的断面（左侧落海、右侧接台地）；
   * - z<−52：坡底海角，朝南外肩落入海面、靠右台地一侧保持台地高度。
   * 因为是一张网格，不会再有坡地/土丘/弯道之间的裂缝和漏底。
   */
  private buildGround(): void {
    const X0 = -56;
    const X1 = 100;
    const Z0 = -132;
    const Z1 = 84;
    const STEP = 1;
    const nx = Math.round((X1 - X0) / STEP) + 1;
    const nz = Math.round((Z1 - Z0) / STEP) + 1;

    // 整块场地是一座四面环海的小岛：把回路、房屋、顶层花园和坡底观景台全部包进「核心陆地」
    // （圆角主台地 + 坡顶/坡底两个圆形山丘），核心内保持原高度不变，外圈用 16m 宽的岸坡
    // 逐渐滑到海面以下。这样墙外、花园外不会突然露海，植被也全部落在实地上。
    const islandDist = (x: number, z: number): number => {
      // 主台地圆角矩形：覆盖主路、上层小径、房屋与花园（x∈[-18,34], z∈[-56,28]）
      const bx = Math.max(Math.abs(x - 8) - 26, 0);
      const bz = Math.max(Math.abs(z + 14) - 42, 0);
      let d = Math.hypot(bx, bz);
      // 坡顶半圆花园（覆盖 r≤27 的草坡与树圈）
      const dt = Math.hypot(x - TOP_CENTER.x, z - TOP_CENTER.z) - 27;
      if (dt < d) d = dt;
      // 坡底海角与观景台
      const db = Math.hypot(x - BOTTOM_CENTER.x, z - BOTTOM_CENTER.z) - 23;
      if (db < d) d = db;
      return Math.max(d, 0);
    };
    const baseGroundAt = (x: number, z: number): number => {
      if (z > LOOP_MAIN_TOP_Z) {
        const dx = x - TOP_CENTER.x;
        const dz = z - TOP_CENTER.z;
        const r = Math.hypot(dx, dz);
        if (r <= KNOLL_R) return knollPolarY('top', r, Math.atan2(dz, dx));
        return sectionYAt(x, LOOP_MAIN_TOP_Z);
      }
      if (z < LOOP_MAIN_BOTTOM_Z) {
        const dx = x - BOTTOM_CENTER.x;
        const dz = BOTTOM_CENTER.z - z;
        const r = Math.hypot(dx, dz);
        // 不截断 r：外肩在 rOut+7.5 之后已过渡到目标高度，继续向外保持（南侧沉入海面、东侧接台地）
        return knollPolarY('bottom', r, Math.atan2(dz, dx));
      }
      return sectionYAt(x, z);
    };
    const groundAt = (x: number, z: number): number => {
      const h = baseGroundAt(x, z);
      const d = islandDist(x, z);
      const land = 1 - THREE.MathUtils.smoothstep(d, 0, 16);
      return THREE.MathUtils.lerp(SEA_Y - 3.4, h, land);
    };

    const pos = new Float32Array(nx * nz * 3);
    const col = new Float32Array(nx * nz * 3);
    const uv = new Float32Array(nx * nz * 2);
    const cGrass = new THREE.Color(0x566b3d);
    const cMeadow = new THREE.Color(0x647a48);
    const cSlope = new THREE.Color(0x4c5f38);
    const cSoil = new THREE.Color(0x52473a);
    const cShore = new THREE.Color(0x7a6a50);
    const tmp = new THREE.Color();
    const hash = (x: number, z: number): number => {
      const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
      return v - Math.floor(v);
    };
    const lowFreq = (x: number, z: number): number =>
      0.5 + 0.25 * Math.sin(x * 0.23 + z * 0.11) + 0.25 * Math.sin(x * 0.07 - z * 0.19 + 1.3);

    for (let iz = 0; iz < nz; iz++) {
      const z = Z0 + iz * STEP;
      const zc = THREE.MathUtils.clamp(z, LOOP_MAIN_BOTTOM_Z, LOOP_MAIN_TOP_Z);
      const cx = seasideCenterX(zc);
      for (let ix = 0; ix < nx; ix++) {
        const x = X0 + ix * STEP;
        const y = groundAt(x, z);
        const i = iz * nx + ix;
        pos.set([x, y, z], i * 3);
        uv.set([x / 3.2, z / 3.2], i * 2);
        // 顶点色：路面带（含两处发卡弯路基）土石色、左侧海坡偏暗、右侧台地与花园偏暖绿；
        // 叠一点低频明暗与高频噪点，避免大面积平涂。
        let inRoadBand = false;
        let inGarden = false;
        if (z > LOOP_MAIN_TOP_Z) {
          const a = Math.atan2(z - TOP_CENTER.z, x - TOP_CENTER.x);
          const r = Math.hypot(x - TOP_CENTER.x, z - TOP_CENTER.z);
          const hw = arcHalfWidth('top', a);
          inRoadBand = r > HAIRPIN_R - hw - 0.25 && r < HAIRPIN_R + hw + 0.5;
          inGarden = r <= HAIRPIN_R - hw - 0.25;
        } else if (z < LOOP_MAIN_BOTTOM_Z) {
          const a = Math.atan2(BOTTOM_CENTER.z - z, x - BOTTOM_CENTER.x);
          const r = Math.hypot(x - BOTTOM_CENTER.x, BOTTOM_CENTER.z - z);
          const hw = arcHalfWidth('bottom', a);
          inRoadBand = r > HAIRPIN_R - hw - 0.25 && r < HAIRPIN_R + hw + 0.5;
          inGarden = r <= HAIRPIN_R - hw - 0.25;
        } else if (x > cx - 3.9 && x < cx + 4.1) {
          inRoadBand = true;
        }
        if (inRoadBand) {
          tmp.copy(cSoil);
        } else if (inGarden) {
          tmp.copy(cMeadow);
        } else if (x < cx - 3.9 && z >= LOOP_MAIN_BOTTOM_Z && z <= LOOP_MAIN_TOP_Z) {
          tmp.copy(cSlope);
        } else {
          tmp.copy(cGrass);
        }
        // 近岸沙滩/礁石过渡带
        const d = islandDist(x, z);
        if (d > 1 || y < SEA_Y + 0.65) {
          const shoreK = Math.max(
            THREE.MathUtils.smoothstep(d, 2, 13),
            1 - THREE.MathUtils.smoothstep(y, SEA_Y - 0.3, SEA_Y + 0.65),
          );
          tmp.lerp(cShore, THREE.MathUtils.clamp(shoreK, 0, 1));
        }
        const n = 0.86 + 0.2 * lowFreq(x, z) + 0.08 * (hash(x, z) - 0.5);
        col.set([tmp.r * n, tmp.g * n, tmp.b * n], i * 3);
      }
    }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let p = 0;
    for (let iz = 0; iz < nz - 1; iz++) {
      for (let ix = 0; ix < nx - 1; ix++) {
        const a = iz * nx + ix;
        const b = a + 1;
        const c = a + nx;
        const d = c + 1;
        idx[p++] = a;
        idx[p++] = c;
        idx[p++] = b;
        idx[p++] = b;
        idx[p++] = c;
        idx[p++] = d;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.stx.grass,
      vertexColors: true,
      roughness: 1,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.disposables.push(geo, mat);
  }

  /**
   * 回路的道路部分：两处发卡弯 + 上层花园小径的路面、路缘、弯心石坎、外侧矮墙。
   * 主路下坡段仍在 buildRoad() 里；这里补的是新加的另一半圈。
   */
  private buildLoopPaths(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xb4a189,
      map: this.stx.stone,
      roughness: 0.95,
    });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xd9c9ae, roughness: 0.72 });
    this.disposables.push(stoneMat, capMat);

    const laneW = LOOP_LANE_HALF;
    // 把一批「同几何」的盒体合成一个 InstancedMesh（地形上这几百段墙/压顶如果逐个 Mesh，
    // draw call 会吃掉不少帧率）
    const placed = (geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], shadow = true): void => {
      if (mats.length === 0) return;
      const inst = new THREE.InstancedMesh(geo, mat, mats.length);
      mats.forEach((m, i) => inst.setMatrixAt(i, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = shadow;
      inst.receiveShadow = true;
      this.scene.add(inst);
      this.disposables.push(geo);
    };
    const mat4 = (x: number, y: number, z: number, yaw: number, pitch = 0): THREE.Matrix4 => {
      const o = new THREE.Object3D();
      o.position.set(x, y, z);
      o.rotation.order = 'YXZ';
      o.rotation.set(pitch, yaw, 0);
      o.updateMatrix();
      return o.matrix.clone();
    };

    // 连续截面条带扫掠：沿采样路径生成一整条墙体/压顶，弯道与坡道上都是连续曲面，
    // 不会出现一块块方盒拼接造成的压顶错台、端头岔开。
    const ribbonStoneMat = new THREE.MeshStandardMaterial({
      color: 0xb4a189,
      map: this.stx.stone,
      roughness: 0.95,
      side: THREE.DoubleSide,
    });
    const ribbonCapMat = new THREE.MeshStandardMaterial({
      color: 0xd9c9ae,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    this.disposables.push(ribbonStoneMat, ribbonCapMat);
    const sweepWall = (
      pts: Array<{ x: number; y: number; z: number }>,
      half: number,
      yBot: number,
      yTop: number,
      mat: THREE.Material,
    ): void => {
      if (pts.length < 2) return;
      const rings: number[][] = [];
      const ringNormals: number[][] = [];
      let cum = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        let tx = next.x - prev.x;
        let tz = next.z - prev.z;
        const tl = Math.hypot(tx, tz) || 1;
        tx /= tl;
        tz /= tl;
        const nx = -tz;
        const nz = tx;
        if (i > 0) cum += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
        ringNormals.push([nx, nz]);
        rings.push([
          p.x - nx * half, p.y + yBot, p.z - nz * half,
          p.x + nx * half, p.y + yBot, p.z + nz * half,
          p.x + nx * half, p.y + yTop, p.z + nz * half,
          p.x - nx * half, p.y + yTop, p.z - nz * half,
        ]);
      }
      const pos: number[] = [];
      const uv: number[] = [];
      const nrm: number[] = [];
      const idx: number[] = [];
      const pushQuad = (
        a: number[], b: number[], c: number[], d: number[],
        uva: number[], uvb: number[], uvc: number[], uvd: number[],
        n: number[],
      ): void => {
        const base = pos.length / 3;
        pos.push(...a, ...b, ...c, ...d);
        uv.push(...uva, ...uvb, ...uvc, ...uvd);
        nrm.push(...n, ...n, ...n, ...n);
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      };
      const P = (r: number[], k: number): number[] => [r[k * 3], r[k * 3 + 1], r[k * 3 + 2]];
      let run = 0;
      for (let i = 0; i < rings.length - 1; i++) {
        const A = rings[i];
        const B = rings[i + 1];
        run = i * 0.75;
        const ua = run * 0.5;
        const ub = (run + 0.75) * 0.5;
        const v0 = yBot * 0.85;
        const v1 = yTop * 0.85;
        const nA = ringNormals[i];
        const nB = ringNormals[i + 1];
        for (let k = 0; k < 2; k++) {
          const k2 = (k + 2) % 4;
          const sgn = k === 0 ? -1 : 1;
          const n: number[] = [sgn * (nA[0] + nB[0]) / 2, 0, sgn * (nA[1] + nB[1]) / 2];
          const nl = Math.hypot(n[0], n[2]) || 1;
          n[0] /= nl; n[2] /= nl;
          pushQuad(P(A, k), P(B, k), P(B, k2), P(A, k2), [ua, v0], [ub, v0], [ub, v1], [ua, v1], n);
        }
        pushQuad(P(A, 3), P(B, 3), P(B, 2), P(A, 2), [ua, 0], [ub, 0], [ub, half * 1.2], [ua, half * 1.2], [0, 1, 0]);
        pushQuad(P(A, 0), P(A, 1), P(B, 1), P(B, 0), [ua, 0], [ua, half * 1.2], [ub, half * 1.2], [ub, 0], [0, -1, 0]);
      }
      for (const [R, isFirst] of [[rings[0], true], [rings[rings.length - 1], false]] as Array<[number[], boolean]>) {
        const order = [P(R, 0), P(R, 1), P(R, 2), P(R, 3)];
        if (!isFirst) order.reverse();
        pushQuad(order[0], order[1], order[2], order[3], [0, 0], [half * 2, 0], [half * 2, 1], [0, 1], [0, 0, isFirst ? 1 : -1]);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.disposables.push(geo);
    };

    // ---- 上层小径：外侧矮石墙（-X 侧，俯瞰屋顶与海）+ 内侧花坛矮墙（+X 侧）----
    // 沿小径全程连续扫掠（含坡度和缓弯），墙身与压顶各自是一整条，不会在 3m 分段处错台岔开。
    {
      const outerPts: Array<{ x: number; y: number; z: number }> = [];
      const bedPts: Array<{ x: number; y: number; z: number }> = [];
      for (let z = LOOP_MAIN_TOP_Z; z >= LOOP_MAIN_BOTTOM_Z - 1e-6; z -= 1) {
        const y = upperLaneY(z);
        const lx = upperLaneX(z);
        outerPts.push({ x: lx - laneW - 0.36, y, z });
        bedPts.push({ x: lx + laneW + 0.36, y, z });
      }
      sweepWall(outerPts, 0.17, -0.04, 0.74, ribbonStoneMat);
      sweepWall(outerPts, 0.23, 0.735, 0.83, ribbonCapMat);
      sweepWall(bedPts, 0.13, -0.02, 0.42, ribbonStoneMat);
      sweepWall(bedPts, 0.18, 0.405, 0.48, ribbonCapMat);
    }

    // 外侧矮墙的壁柱（每 9m，含两端转角）+ 柱帽球饰
    const pillarM: THREE.Matrix4[] = [];
    const pillarCapM: THREE.Matrix4[] = [];
    const pillarKnobM: THREE.Matrix4[] = [];
    for (let z = LOOP_MAIN_TOP_Z; z >= LOOP_MAIN_BOTTOM_Z - 1e-6; z -= 9) {
      const x = upperLaneX(z) - laneW - 0.36;
      const y = upperLaneY(z);
      pillarM.push(mat4(x, y + 0.42, z, 0));
      pillarCapM.push(mat4(x, y + 0.94, z, 0));
      pillarKnobM.push(mat4(x, y + 1.05, z, 0));
    }
    // 上层小径内侧花坛墙的两端柱（收住墙头，避免端面裸露）
    for (let z = LOOP_MAIN_TOP_Z; z >= LOOP_MAIN_BOTTOM_Z - 1e-6; z -= (LOOP_MAIN_TOP_Z - LOOP_MAIN_BOTTOM_Z)) {
      const x = upperLaneX(z) + laneW + 0.36;
      const y = upperLaneY(z);
      pillarM.push(mat4(x, y + 0.36, z, 0));
      pillarCapM.push(mat4(x, y + 0.78, z, 0));
      pillarKnobM.push(mat4(x, y + 0.9, z, 0));
    }
    placed(new THREE.BoxGeometry(0.5, 0.96, 0.5), stoneMat, pillarM);
    placed(new THREE.BoxGeometry(0.62, 0.1, 0.62), capMat, pillarCapM);
    placed(new THREE.SphereGeometry(0.1, 8, 6), capMat, pillarKnobM);

    // ---- 两个发卡弯的内/外护墙：同样用连续扫掠，沿弧线高度顺滑过渡 ----
    for (const which of ['top', 'bottom'] as const) {
      const side = which === 'top' ? 1 : -1;
      const arcY = which === 'top' ? topArcY : bottomArcY;
      const cx = which === 'top' ? TOP_CENTER.x : BOTTOM_CENTER.x;
      const cz = which === 'top' ? TOP_CENTER.z : BOTTOM_CENTER.z;
      for (const sgn of [-1, 1] as const) {
        const runs: Array<[number, number]> = [];
        if (which === 'bottom' && sgn === 1) {
          // 外圈正对观景台处留开口
          runs.push([0.025, Math.PI / 2 - 0.145]);
          runs.push([Math.PI / 2 + 0.145, Math.PI - 0.025]);
        } else {
          runs.push([0.025, Math.PI - 0.025]);
        }
        for (const [a0, a1] of runs) {
          const pts: Array<{ x: number; y: number; z: number }> = [];
          const nStep = Math.max(8, Math.ceil(((a1 - a0) / Math.PI) * 84));
          for (let k = 0; k <= nStep; k++) {
            const a = a0 + ((a1 - a0) * k) / nStep;
            const r = HAIRPIN_R + sgn * (arcHalfWidth(which, a) + 0.36);
            pts.push({ x: cx + Math.cos(a) * r, y: arcY(a), z: cz + side * Math.sin(a) * r });
          }
          sweepWall(pts, 0.17, -0.04, 0.74, ribbonStoneMat);
          sweepWall(pts, 0.23, 0.735, 0.83, ribbonCapMat);
        }
      }
    }
  }

  /**
   * 坡底海角观景台：圆形石台挑出在发卡弯最南端外侧，三面环海。
   * 回程时空门（暖金粉）立在台中央；台缘矮石墙在朝路一侧留开口，配两盏小灯与一张面海长椅。
   */
  private buildLookout(): void {
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xa89a86, map: this.stx.stone, roughness: 0.95 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xd9c9ae, roughness: 0.72 });
    const deckMat = new THREE.MeshStandardMaterial({ color: 0xcdbb9e, map: this.stx.stucco, roughness: 0.9, side: THREE.DoubleSide });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x24262b, roughness: 0.5, metalness: 0.55 });
    const warmMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc070).multiplyScalar(2.4) });
    this.disposables.push(stoneMat, capMat, deckMat, ironMat, warmMat);

    const { x, y, z, radius } = LOOKOUT;

    // 台面
    const deck = new THREE.Mesh(new THREE.CircleGeometry(radius, 30), deckMat);
    deck.rotation.x = -Math.PI / 2;
    deck.position.set(x, y, z);
    deck.receiveShadow = true;
    this.scene.add(deck);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.06, 0.1, 6, 30), capMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(x, y + 0.01, z);
    this.scene.add(rim);

    // 入口石砌前庭：沿发卡弯路面坡度铺一圈扇形石铺地，从路缘一路盖到观景台圆台和两侧
    // 草坡之间，把台面周围的路基、草坡三角缝统一收成干净的石铺前庭（比路面低 5cm，不抢路面）
    {
      const r0 = HAIRPIN_R + arcHalfWidth('bottom', Math.PI / 2) - 0.25;
      const r1 = 20.6;
      const HALF_A = 0.55;
      const NR = 5;
      const NA = 22;
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= NR; i++) {
        const rr = r0 + ((r1 - r0) * i) / NR;
        for (let j = 0; j <= NA; j++) {
          const a = Math.PI / 2 - HALF_A + ((HALF_A * 2) * j) / NA;
          const px = BOTTOM_CENTER.x + Math.cos(a) * rr;
          const pz = BOTTOM_CENTER.z - Math.sin(a) * rr;
          pos.push(px, bottomArcY(a) - 0.012, pz);
          uv.push(px / 2.5, pz / 2.5);
        }
      }
      for (let i = 0; i < NR; i++) {
        for (let j = 0; j < NA; j++) {
          const a0 = i * (NA + 1) + j;
          const a1 = a0 + 1;
          const b0 = a0 + NA + 1;
          const b1 = b0 + 1;
          idx.push(a0, a1, b0, a1, b1, b0);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const apron = new THREE.Mesh(geo, deckMat);
      apron.receiveShadow = true;
      this.scene.add(apron);
      this.disposables.push(geo);
    }

    // 石砌台基：一直落到海面以下，悬挑感来自向外收分的圆台
    const base = new THREE.Mesh(new THREE.CylinderGeometry(radius + 0.08, radius + 0.85, 8.5, 22), stoneMat);
    base.position.set(x, y - 0.12 - 4.25, z);
    base.castShadow = true;
    base.receiveShadow = true;
    this.scene.add(base);

    // 台缘矮石墙（朝 +Z 面向来路处留开口），整圈合成两个 InstancedMesh
    const wallR = radius - 0.16;
    const openingHalf = LOOKOUT.openingHalf;
    const steps = Math.ceil((Math.PI * 2) / 0.115);
    const ringWallM: THREE.Matrix4[] = [];
    const ringCapM: THREE.Matrix4[] = [];
    const o = new THREE.Object3D();
    for (let i = 0; i < steps; i++) {
      const th = -Math.PI + ((i + 0.5) / steps) * Math.PI * 2;
      if (Math.abs(th) < openingHalf) continue;
      const px = x + Math.sin(th) * wallR;
      const pz = z + Math.cos(th) * wallR;
      const tx = Math.cos(th);
      const tz = -Math.sin(th);
      const yaw = Math.atan2(tx, tz);
      o.rotation.set(0, yaw, 0);
      o.position.set(px, y + 0.38, pz);
      o.updateMatrix();
      ringWallM.push(o.matrix.clone());
      o.position.set(px, y + 0.8, pz);
      o.updateMatrix();
      ringCapM.push(o.matrix.clone());
    }
    const ringWallGeo = new THREE.BoxGeometry(0.32, 0.76, 1.05);
    const ringCapGeo = new THREE.BoxGeometry(0.44, 0.09, 1.09);
    const ringWallInst = new THREE.InstancedMesh(ringWallGeo, stoneMat, ringWallM.length);
    ringWallM.forEach((m, i) => ringWallInst.setMatrixAt(i, m));
    ringWallInst.castShadow = true;
    ringWallInst.receiveShadow = true;
    const ringCapInst = new THREE.InstancedMesh(ringCapGeo, capMat, ringCapM.length);
    ringCapM.forEach((m, i) => ringCapInst.setMatrixAt(i, m));
    ringCapInst.castShadow = true;
    this.scene.add(ringWallInst, ringCapInst);
    this.disposables.push(ringWallGeo, ringCapGeo);
    // 开口两侧门柱 + 柱顶暖灯
    for (const sgn of [-1, 1]) {
      const th = sgn * (openingHalf + 0.04);
      const px = x + Math.sin(th) * wallR;
      const pz = z + Math.cos(th) * wallR;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.5, 0.56), stoneMat);
      pillar.position.set(px, y + 0.72, pz);
      pillar.castShadow = true;
      this.scene.add(pillar);
      const pcap = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.1, 0.68), capMat);
      pcap.position.set(px, y + 1.5, pz);
      this.scene.add(pcap);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), capMat);
      knob.position.set(px, y + 1.62, pz);
      this.scene.add(knob);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.16), warmMat);
      lamp.position.set(px, y + 1.76, pz);
      this.scene.add(lamp);
      const lcap = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.11, 6), ironMat);
      lcap.position.set(px, y + 1.93, pz);
      this.scene.add(lcap);
      const sm = new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xffb35c,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(sm);
      sp.scale.setScalar(2.0);
      sp.position.set(px, y + 1.78, pz);
      this.disposables.push(sm);
      this.scene.add(sp);
    }

    // 小灯柱 ×2（不占点光源名额，只给暖光灯球 + 光晕）
    for (const th of [-1.05, 1.05]) {
      const px = x + Math.sin(th) * (radius - 0.72);
      const pz = z + Math.cos(th) * (radius - 0.72);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.0, 8), ironMat);
      post.position.set(px, y + 0.5, pz);
      post.castShadow = true;
      this.scene.add(post);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), warmMat);
      bulb.position.set(px, y + 1.06, pz);
      this.scene.add(bulb);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.1, 8), ironMat);
      cone.position.set(px, y + 1.2, pz);
      this.scene.add(cone);
      const sm = new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xffb35c,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(sm);
      sp.scale.setScalar(1.7);
      sp.position.set(px, y + 1.06, pz);
      this.disposables.push(sm);
      this.scene.add(sp);
    }

    // 面海长椅（左右各一张，不挡门与通道）
    this.spawnBench(x + 2.75, y, z - 0.15, Math.PI);
    this.spawnBench(x - 2.75, y, z - 0.15, Math.PI);
  }

  private buildWallAndFence(): void {
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb4a189, map: this.stx.stone, roughness: 0.95 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xd0bda1, map: this.stx.stone, roughness: 0.9 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xd9c9ae, roughness: 0.72 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe8dcc6, roughness: 0.55, metalness: 0.25 });
    const potMat = new THREE.MeshStandardMaterial({ color: 0xb55f3e, roughness: 0.82 });
    const potFlowerMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      side: THREE.DoubleSide,
    });
    this.disposables.push(stoneMat, pillarMat, capMat, whiteMat, potMat, potFlowerMat);

    // 墙背连续挡条：每段盒体随弯道各转各的角度，相邻两段之间会在墙脚
    // 张开小楔形缝（近看能透到海面的青色）。用一条贴着内侧的连续竖带封底。
    // 院门处要断开——挡条若连过去，门洞会被一块石板堵死。
    {
      const backMat = new THREE.MeshStandardMaterial({
        color: 0x9a8873,
        map: this.stx.stone,
        roughness: 1,
        side: THREE.DoubleSide,
      });
      const gaps = SEASIDE_GATEWAY_Z.slice().sort((a, b) => b - a); // 从坡顶到坡底：4.5, -16.5, -37.5
      const runs: Array<[number, number]> = [];
      let top = LOOP_MAIN_TOP_Z;
      for (const gz of gaps) {
        runs.push([top, gz + SEASIDE_GATEWAY_HALF]);
        top = gz - SEASIDE_GATEWAY_HALF;
      }
      runs.push([top, LOOP_MAIN_BOTTOM_Z]);
      for (const [hi, lo] of runs) {
        const back: Array<{ lx: number; ly: number; lz: number; rx: number; ry: number; rz: number }> = [];
        const zs: number[] = [];
        for (let z = hi; z > lo; z -= 2) zs.push(z);
        zs.push(lo);
        for (const z of zs) {
          const c = seasideCenterX(z);
          const y = seasideRoadY(z);
          const x = c + SEASIDE_ROAD_HALF + 0.05;
          back.push({ lx: x, ly: y - 0.3, lz: z, rx: x, ry: y + 1.3, rz: z });
        }
        this.scene.add(new THREE.Mesh(buildRibbon(back, 0.9, 0.36), backMat));
      }
      this.disposables.push(backMat);
    }

    const inGateway = (z: number, margin = 0) =>
      SEASIDE_GATEWAY_Z.some((gz) => Math.abs(z - gz) < SEASIDE_GATEWAY_HALF - margin);

    // 墙身与压顶：沿整条路挤出连续截面条带，不再用一块块方盒拼，
    // 这样在弯道和坡道上压顶石、墙面都是一整条顺滑的线，不会在段与段之间错台、岔开。
    {
      const stripBodyMat = new THREE.MeshStandardMaterial({
        color: 0xb4a189,
        map: this.stx.stone,
        roughness: 0.95,
        side: THREE.DoubleSide,
      });
      const stripCapMat = new THREE.MeshStandardMaterial({
        color: 0xd9c9ae,
        roughness: 0.72,
        side: THREE.DoubleSide,
      });
      this.disposables.push(stripBodyMat, stripCapMat);

      const buildStrip = (zHi: number, zLo: number, half: number, yBot: number, yTop: number, mat: THREE.Material): void => {
        const steps = Math.max(2, Math.ceil((zHi - zLo) / 0.75));
        const rings: number[][] = [];
        for (let i = 0; i <= steps; i++) {
          const z = THREE.MathUtils.lerp(zHi, zLo, i / steps);
          const x = seasideCenterX(z) + SEASIDE_ROAD_HALF + 0.36;
          const y = seasideRoadY(z);
          // 环顺序：左下、右下、右上、左上（xz 平面内逆时针）
          rings.push([x - half, y + yBot, z, x + half, y + yBot, z, x + half, y + yTop, z, x - half, y + yTop, z]);
        }
        const pos: number[] = [];
        const uv: number[] = [];
        const nrm: number[] = [];
        const idx: number[] = [];
        const pushQuad = (
          a: number[], b: number[], c: number[], d: number[],
          uva: number[], uvb: number[], uvc: number[], uvd: number[],
          n: number[],
        ): void => {
          const base = pos.length / 3;
          pos.push(...a, ...b, ...c, ...d);
          uv.push(...uva, ...uvb, ...uvc, ...uvd);
          nrm.push(...n, ...n, ...n, ...n);
          idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        };
        for (let i = 0; i < steps; i++) {
          const A = rings[i];
          const B = rings[i + 1];
          const p = (r: number[], k: number): number[] => [r[k * 3], r[k * 3 + 1], r[k * 3 + 2]];
          const za = A[2];
          const zb = B[2];
          // 左右侧面（解析法线：同一侧所有分段共用平顺朝外的法线，避免逐段折面产生竖向明暗条纹）
          // 环序为 [左底, 右底, 右顶, 左顶]：左面是 0→3，右面是 1→2，不能用对角点 0→2/1→3（会把墙面扭成斜面）
          const sides: Array<[number, number, number]> = [[0, 3, -1], [1, 2, 1]];
          for (const [ka, kb, nx] of sides) {
            const a = p(A, ka);
            const b = p(A, kb);
            const c = p(B, kb);
            const d = p(B, ka);
            const uva = [za * 0.5, a[1] * 0.85];
            const uvb = [za * 0.5, b[1] * 0.85];
            const uvc = [zb * 0.5, c[1] * 0.85];
            const uvd = [zb * 0.5, d[1] * 0.85];
            // 缠绕方向与法线保持一致（否则双面材质会按背面翻转法线，整面墙背光发黑）
            if (nx < 0) pushQuad(a, b, c, d, uva, uvb, uvc, uvd, [nx, 0, 0]);
            else pushQuad(a, d, c, b, uva, uvd, uvc, uvb, [nx, 0, 0]);
          }
          // 顶面
          {
            const ax = p(A, 3)[0];
            const bx = p(A, 2)[0];
            pushQuad(p(A, 3), p(B, 3), p(B, 2), p(A, 2), [za * 0.5, ax * 1.1], [zb * 0.5, ax * 1.1], [zb * 0.5, bx * 1.1], [za * 0.5, bx * 1.1], [0, 1, 0]);
          }
          // 底面（防止从低处仰视露空）
          pushQuad(p(A, 0), p(A, 1), p(B, 1), p(B, 0), [za * 0.5, 0], [za * 0.5, 0.8], [zb * 0.5, 0.8], [zb * 0.5, 0], [0, -1, 0]);
        }
        // 两端封口
        for (const [R, isFirst] of [[rings[0], true], [rings[rings.length - 1], false]] as Array<[number[], boolean]>) {
          const p = (k: number): number[] => [R[k * 3], R[k * 3 + 1], R[k * 3 + 2]];
          const order = isFirst ? [p(0), p(1), p(2), p(3)] : [p(3), p(2), p(1), p(0)];
          pushQuad(order[0], order[1], order[2], order[3], [0, 0], [0.8, 0], [0.8, 1], [0, 1], [0, 0, isFirst ? 1 : -1]);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
        geo.setIndex(idx);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
        this.disposables.push(geo);
      };

      const gaps = SEASIDE_GATEWAY_Z.slice().sort((a, b) => b - a);
      const runs: Array<[number, number]> = [];
      let top = LOOP_MAIN_TOP_Z;
      for (const gz of gaps) {
        runs.push([top, gz + SEASIDE_GATEWAY_HALF]);
        top = gz - SEASIDE_GATEWAY_HALF;
      }
      runs.push([top, LOOP_MAIN_BOTTOM_Z]);
      for (const [hi, lo] of runs) {
        buildStrip(hi, lo, 0.42, -0.32, 1.17, stripBodyMat);
        buildStrip(hi, lo, 0.49, 1.12, 1.25, stripCapMat);
      }
    }

    // 墙柱（每 6m）+ 柱脚 + 柱顶帽 + 柱顶球饰；院门两侧的位置让给更高的门柱
    const pillars: Array<{ x: number; y: number; z: number; ground: number }> = [];
    for (let z = 24; z >= LOOP_MAIN_BOTTOM_Z; z -= 6) {
      if (z > LOOP_MAIN_TOP_Z || z < LOOP_MAIN_BOTTOM_Z) continue;
      if (SEASIDE_GATEWAY_Z.some((gz) => Math.abs(z - gz) < 1.9)) continue;
      const c = seasideCenterX(z);
      const ground = seasideRoadY(z);
      pillars.push({ x: c + SEASIDE_ROAD_HALF + 0.42, y: ground + 0.85, z, ground });
    }
    {
      const geo = new THREE.BoxGeometry(0.72, 1.7, 0.72);
      const inst = new THREE.InstancedMesh(geo, pillarMat, pillars.length);
      const capGeo = new THREE.BoxGeometry(0.88, 0.12, 0.88);
      const capInst = new THREE.InstancedMesh(capGeo, capMat, pillars.length);
      const cap2Geo = new THREE.BoxGeometry(0.74, 0.1, 0.74);
      const cap2Inst = new THREE.InstancedMesh(cap2Geo, capMat, pillars.length);
      const baseGeo = new THREE.BoxGeometry(0.86, 0.24, 0.86);
      const baseInst = new THREE.InstancedMesh(baseGeo, capMat, pillars.length);
      const knobGeo = new THREE.SphereGeometry(0.11, 8, 6);
      const knobInst = new THREE.InstancedMesh(knobGeo, capMat, pillars.length);
      const d = new THREE.Object3D();
      pillars.forEach((p, i) => {
        d.position.set(p.x, p.y, p.z);
        d.rotation.set(0, 0, 0);
        d.updateMatrix();
        inst.setMatrixAt(i, d.matrix);
        d.position.set(p.x, p.y + 0.9, p.z);
        d.updateMatrix();
        capInst.setMatrixAt(i, d.matrix);
        d.position.set(p.x, p.y + 1.0, p.z);
        d.updateMatrix();
        cap2Inst.setMatrixAt(i, d.matrix);
        d.position.set(p.x, p.ground + 0.1, p.z);
        d.updateMatrix();
        baseInst.setMatrixAt(i, d.matrix);
        d.position.set(p.x, p.y + 1.14, p.z);
        d.updateMatrix();
        knobInst.setMatrixAt(i, d.matrix);
      });
      inst.castShadow = true;
      this.scene.add(inst, capInst, cap2Inst, baseInst, knobInst);
      this.disposables.push(geo, capGeo, cap2Geo, baseGeo, knobGeo);
    }

    // 柱头点缀：间隔着放陶盆花（复用村庄野花几何）与壁灯（暖光小方块 + 光晕）
    {
      const palettes: [number, number, number][][] = [
        [[0.58, 0.32, 0.86], [0.72, 0.4, 0.8], [0.46, 0.3, 0.88]],
        [[0.88, 0.72, 0.24], [0.92, 0.8, 0.3], [0.84, 0.64, 0.2]],
        [[0.86, 0.24, 0.32], [0.92, 0.4, 0.38], [0.8, 0.2, 0.28]],
      ];
      const flowerGeos = palettes.map((p) => toBufferGeometry(buildFlowerCluster(p)));
      this.disposables.push(...flowerGeos);
      const potGeo = new THREE.CylinderGeometry(0.2, 0.13, 0.28, 10);
      const potRimGeo = new THREE.CylinderGeometry(0.22, 0.21, 0.06, 10);
      const lampBodyMat = new THREE.MeshStandardMaterial({ color: 0x1e1a16, roughness: 0.6, metalness: 0.3 });
      const lampWarmMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc070).multiplyScalar(2.2) });
      this.disposables.push(potGeo, potRimGeo, lampBodyMat, lampWarmMat);
      const rnd = mulberry32(0x90a7);
      pillars.forEach((p, i) => {
        const topY = p.y + 1.14;
        if (i % 2 === 0) {
          // 柱顶陶盆 + 花
          const pot = new THREE.Mesh(potGeo, potMat);
          pot.position.set(p.x, topY + 0.18, p.z);
          pot.castShadow = true;
          const rim = new THREE.Mesh(potRimGeo, potMat);
          rim.position.set(p.x, topY + 0.31, p.z);
          const flower = new THREE.Mesh(flowerGeos[i % flowerGeos.length], potFlowerMat);
          flower.scale.setScalar(0.34 + rnd() * 0.05);
          flower.position.set(p.x, topY + 0.3, p.z);
          flower.rotation.y = rnd() * Math.PI * 2;
          this.scene.add(pot, rim, flower);
        } else {
          // 柱顶小壁灯：深色灯座 + 暖光罩 + 光晕
          const base = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.16), lampBodyMat);
          base.position.set(p.x, topY + 0.05, p.z);
          const glowCube = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.24, 0.17), lampWarmMat);
          glowCube.position.set(p.x, topY + 0.24, p.z);
          const cap = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.12, 6), lampBodyMat);
          cap.position.set(p.x, topY + 0.42, p.z);
          const sm = new THREE.SpriteMaterial({
            map: this.glowTex,
            color: 0xffb35c,
            transparent: true,
            opacity: 0.5,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const sp = new THREE.Sprite(sm);
          sp.scale.setScalar(1.9);
          sp.position.set(p.x, topY + 0.26, p.z);
          this.disposables.push(sm);
          this.scene.add(base, glowCube, cap, sp);
        }
      });
    }

    // 铁艺栏杆：柱间 5 根竖条 + 一根上横杆（InstancedMesh，避免 200 次 draw call）
    {
      const bars: THREE.Matrix4[] = [];
      const rails: THREE.Matrix4[] = [];
      const d = new THREE.Object3D();
      for (let z = 24; z > LOOP_MAIN_BOTTOM_Z + 1e-6; z -= 3) {
        if (z - 1.5 > LOOP_MAIN_TOP_Z - 2.1) continue;
        if (inGateway(z - 1.5, 0.01)) continue; // 院门段敞开，不装铁栏
        const c = seasideCenterX(z - 1.5);
        const y = seasideRoadY(z - 1.5) + 1.22;
        const dz = seasideCenterX(z - 2.5) - seasideCenterX(z - 0.5);
        const yaw = Math.atan2(dz, 2);
        for (let k = 0; k < 5; k++) {
          const zz = z - 0.25 - k * 0.62;
          d.position.set(seasideCenterX(zz) + SEASIDE_ROAD_HALF + 0.42, seasideRoadY(zz) + 1.62, zz);
          d.rotation.set(0, yaw, 0);
          d.updateMatrix();
          bars.push(d.matrix.clone());
        }
        d.position.set(c + SEASIDE_ROAD_HALF + 0.42, y + 0.5, z - 1.5);
        d.rotation.order = 'YXZ';
        const railPitch = -Math.atan((seasideRoadY(z - 0.5) - seasideRoadY(z - 2.5)) / 2);
        d.rotation.set(railPitch, yaw, 0);
        d.updateMatrix();
        rails.push(d.matrix.clone());
      }
      const barGeo = new THREE.BoxGeometry(0.05, 0.78, 0.05);
      const barInst = new THREE.InstancedMesh(barGeo, whiteMat, bars.length);
      bars.forEach((m, i) => barInst.setMatrixAt(i, m));
      const railGeo = new THREE.BoxGeometry(0.06, 0.06, 3.05);
      const railInst = new THREE.InstancedMesh(railGeo, whiteMat, rails.length);
      rails.forEach((m, i) => railInst.setMatrixAt(i, m));
      this.scene.add(barInst, railInst);
      this.disposables.push(barGeo, railGeo);
    }
  }

  /**
   * 院门 × 3：石墙/铁栏在每栋房子入户门正对的那一段开口，
   * 从路缘砌石阶上到台地，两侧矮护墙 + 门柱（柱顶灯）+ 信箱，
   * 再沿台地铺一条石板路接到房子的石台阶。
   *
   * 之前这一段只有连续的墙和铁栏，门却开在墙后面——"房子进不去"。
   * 有了这三处开口，路面 → 台阶 → 院门 → 石板路 → 户门 才是一条走得通的动线。
   */
  private buildGateways(): void {
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb4a189, map: this.stx.stone, roughness: 0.95 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xd0bda1, map: this.stx.stone, roughness: 0.9 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xd9c9ae, roughness: 0.72 });
    const pavingMat = new THREE.MeshStandardMaterial({ color: 0xcdbb9e, map: this.stx.stucco, roughness: 0.93 });
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0x7d6a55, map: this.stx.stone, roughness: 0.95 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x23252a, roughness: 0.5, metalness: 0.55 });
    const lampWarmMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc070).multiplyScalar(2.2) });
    const mailMat = new THREE.MeshStandardMaterial({ color: 0x35564a, roughness: 0.6, metalness: 0.3 });
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xb23a2c, roughness: 0.6 });
    this.disposables.push(stoneMat, pillarMat, capMat, pavingMat, edgeMat, ironMat, lampWarmMat, mailMat, flagMat);

    // 三栋房子的占地（与 buildHouses 保持一致：z = 3 - i*21，宽 9.5/7.2/7.2，深 6.2/5.0/5.0）
    const houses = [
      { z: 3, w: 9.5, d: 6.2 },
      { z: -18, w: 7.2, d: 5.0 },
      { z: -39, w: 7.2, d: 5.0 },
    ];

    const add = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, ry = 0, rx = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, 0);
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
      return m;
    };

    SEASIDE_GATEWAY_Z.forEach((gz, gi) => {
      const c = seasideCenterX(gz);
      const roadY = seasideRoadY(gz);
      const terraceY = roadY + 1.15;
      const wallX = c + SEASIDE_ROAD_HALF + 0.42; // 墙柱线
      const stairW = 2.0; // 台阶宽（沿 z）
      const x0 = c + SEASIDE_ROAD_HALF - 0.5; // 第一级从路缘内侧起
      const steps = 6;
      const rise = 1.15 / steps;
      const tread = 0.34;

      // ---- 石阶：每级一个落地盒体，逐级升高到台地 ----
      for (let s = 0; s < steps; s++) {
        const top = (s + 1) * rise;
        add(tread + 0.05, top, stairW, stoneMat, x0 + s * tread + tread / 2, roadY + top / 2, gz);
      }
      // 台阶顶的平台（和台地表面齐平）
      add(0.55, 0.5, stairW, stoneMat, x0 + steps * tread + 0.27, terraceY - 0.25, gz);

      // ---- 两侧矮护墙 + 压顶 ----
      for (const s of [-1, 1]) {
        const cz = gz + s * (stairW / 2 + 0.12);
        add(steps * tread + 1.0, 1.34, 0.24, stoneMat, x0 + (steps * tread + 0.55) / 2 - 0.05, roadY + 0.67, cz);
        add(steps * tread + 1.08, 0.09, 0.32, capMat, x0 + (steps * tread + 0.55) / 2 - 0.05, roadY + 1.38, cz);
      }

      // ---- 门柱（两根，比墙柱高一截）+ 柱顶灯 ----
      for (const s of [-1, 1]) {
        const pz = gz + s * 1.3;
        add(0.56, 2.3, 0.56, pillarMat, wallX, roadY + 0.95, pz);
        add(0.7, 0.22, 0.7, capMat, wallX, roadY + 0.1, pz);
        add(0.72, 0.12, 0.72, capMat, wallX, roadY + 2.12, pz);
        add(0.62, 0.08, 0.62, capMat, wallX, roadY + 2.22, pz);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), capMat);
        knob.position.set(wallX, roadY + 2.36, pz);
        this.scene.add(knob);
        // 柱顶暖光灯（与墙柱灯同款，稍大一号）
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.18), ironMat);
        base.position.set(wallX, roadY + 2.44, pz);
        const glowCube = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.26, 0.19), lampWarmMat);
        glowCube.position.set(wallX, roadY + 2.64, pz);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.13, 6), ironMat);
        cap.position.set(wallX, roadY + 2.83, pz);
        const sm = new THREE.SpriteMaterial({
          map: this.glowTex,
          color: 0xffb35c,
          transparent: true,
          opacity: 0.52,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const sp = new THREE.Sprite(sm);
        sp.scale.setScalar(2.1);
        sp.position.set(wallX, roadY + 2.66, pz);
        this.disposables.push(sm);
        this.scene.add(base, glowCube, cap, sp);
      }

      // ---- 信箱：挂在靠坡顶那根门柱朝路的一面 ----
      {
        const mz = gz + 1.3;
        const mx = wallX - 0.5;
        add(0.2, 0.32, 0.38, mailMat, mx, roadY + 1.15, mz);
        add(0.04, 0.15, 0.05, flagMat, mx - 0.12, roadY + 1.23, mz + 0.12);
        // 投信口
        add(0.02, 0.035, 0.26, ironMat, mx - 0.105, roadY + 1.23, mz);
      }

      // ---- 石板路：台阶顶 → 房子门口石台阶 ----
      {
        const h = houses[gi];
        const houseX = seasideCenterX(h.z) + 11.5 + gi * 1.2;
        const doorZ = h.z + h.w * 0.22; // 房子转了 -90°：局部 x → 世界 z
        const pathStart = x0 + steps * tread + 0.5;
        const pathEnd = houseX - h.d / 2 - 0.85; // 门廊石阶外沿
        const len = Math.max(0.5, pathEnd - pathStart);
        const cx = (pathStart + pathEnd) / 2;
        // 路宽 1.9m、中心略偏向房门，确保台阶口和门阶都落在路面内
        const pz = (gz + doorZ) / 2;
        const py = terraceY + 0.03;
        add(len, 0.08, 1.9, pavingMat, cx, py, pz);
        // 两侧收边石条
        for (const s of [-1, 1]) {
          add(len, 0.1, 0.12, edgeMat, cx, py + 0.01, pz + s * 0.98);
        }
        // 石板分缝：几道横向暗缝
        const joints = Math.floor(len / 1.1);
        for (let j = 1; j <= joints; j++) {
          add(0.04, 0.015, 1.88, edgeMat, pathStart + (len * j) / (joints + 1), py + 0.045, pz);
        }
      }
    });
  }

  private buildGuardrail(): void {
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.45, metalness: 0.65 });
    this.disposables.push(metalMat);

    // 两道横梁：沿路缘的带状体
    const makeRail = (height: number, thick: number) => {
      const pts: Array<{ lx: number; ly: number; lz: number; rx: number; ry: number; rz: number }> = [];
      for (let z = LOOP_MAIN_TOP_Z; z >= LOOP_MAIN_BOTTOM_Z - 1e-6; z -= 2) {
        const c = seasideCenterX(z) - SEASIDE_ROAD_HALF - 0.28;
        const y = seasideRoadY(z) + height;
        pts.push({ lx: c, ly: y + thick, lz: z, rx: c + 0.09, ry: y, rz: z });
      }
      const m = new THREE.Mesh(buildRibbon(pts), metalMat);
      m.castShadow = true;
      this.scene.add(m);
    };
    makeRail(0.68, 0.16);
    makeRail(0.42, 0.05);

    // 立柱
    const posts: number[] = [];
    for (let z = LOOP_MAIN_TOP_Z; z >= LOOP_MAIN_BOTTOM_Z - 1e-6; z -= 2.6) posts.push(z);
    const geo = new THREE.BoxGeometry(0.09, 0.82, 0.09);
    const inst = new THREE.InstancedMesh(geo, metalMat, posts.length);
    const d = new THREE.Object3D();
    posts.forEach((z, i) => {
      d.position.set(seasideCenterX(z) - SEASIDE_ROAD_HALF - 0.3, seasideRoadY(z) + 0.41, z);
      d.updateMatrix();
      inst.setMatrixAt(i, d.matrix);
    });
    inst.castShadow = true;
    this.scene.add(inst);
    this.disposables.push(geo);
  }

  private buildHouses(): void {
    const rnd = mulberry32(0x4a11);
    const wallColors = [0xe2cfa6, 0xdcc7a0, 0xd2b98f];
    const roofColors = [0xa8452a, 0x9a3f26, 0xb05030];

    for (let i = 0; i < 3; i++) {
      const z = 3 - i * 21;
      const x = seasideCenterX(z) + 11.5 + i * 1.2;
      const baseY = seasideRoadY(z) + 1.15;
      const house = this.buildHouse({
        w: i === 0 ? 9.5 : 7.2,
        h: i === 0 ? 6.4 : 4.2,
        d: i === 0 ? 6.2 : 5.0,
        wall: wallColors[i],
        roof: roofColors[i],
        seed: 0x100 + i * 7,
        balcony: i === 0,
        chimney: i === 0 || i === 1,
        shutters: i !== 2,
        shutterColor: i === 0 ? 0x3c6254 : 0x7a5536,
        awning: i === 1,
        pergola: i === 2,
      }, rnd);
      house.position.set(x, baseY, z);
      house.rotation.y = -Math.PI / 2; // 正立面朝 -X（对着路）
      this.scene.add(house);
    }
  }

  private buildHouse(o: HouseOpts, rnd: () => number): THREE.Group {
    const g = new THREE.Group();

    // ---------- 材质 ----------
    const wallMat = new THREE.MeshStandardMaterial({ color: o.wall, map: this.stx.stucco, roughness: 0.92 });
    const roofMat = new THREE.MeshStandardMaterial({ color: o.roof, map: this.stx.roofTile, roughness: 0.86 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xf2ead8, roughness: 0.7 });
    const stoneBaseMat = new THREE.MeshStandardMaterial({ color: 0xa89a86, map: this.stx.stone, roughness: 0.95 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x231b14, roughness: 0.9 });
    const warmMat = new THREE.MeshStandardMaterial({
      color: 0x4a3218,
      emissive: 0xffb055,
      emissiveIntensity: 1.9,
      roughness: 0.6,
    });
    const curtainMat = new THREE.MeshStandardMaterial({
      color: 0x8a6238,
      emissive: 0xffc27a,
      emissiveIntensity: 0.55,
      roughness: 0.9,
    });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a34, map: this.stx.wood, roughness: 0.82 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x5a3a22, map: this.stx.wood, roughness: 0.85 });
    const shutterMat = new THREE.MeshStandardMaterial({
      color: o.shutterColor ?? 0x3c6254,
      map: this.stx.wood,
      roughness: 0.85,
    });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x23252a, roughness: 0.5, metalness: 0.55 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd8b25a, roughness: 0.35, metalness: 0.85 });
    const planterGreenMat = new THREE.MeshStandardMaterial({ color: 0x4f7a3a, roughness: 0.9 });
    const terracottaMat = new THREE.MeshStandardMaterial({ color: 0xb4583a, roughness: 0.85 });
    const flowersMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      side: THREE.DoubleSide,
    });
    const awningTexMat = new THREE.MeshStandardMaterial({ map: this.stx.awning, roughness: 0.8, side: THREE.DoubleSide });
    this.disposables.push(
      wallMat, roofMat, trimMat, stoneBaseMat, darkMat, warmMat, curtainMat, woodMat, darkWoodMat,
      shutterMat, metalMat, brassMat, planterGreenMat, terracottaMat, flowersMat, awningTexMat,
    );

    /** 往 group（或子 group）里塞一个盒体并顺手开投影。 */
    const box = (
      parent: THREE.Object3D,
      w: number,
      h: number,
      d: number,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      rx = 0,
      ry = 0,
      rz = 0,
      shadow = true,
    ): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = shadow;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    // ---------- 1) 石砌墙裙（plinth）+ 墙体 ----------
    box(g, o.w + 0.26, 0.55, o.d + 0.26, stoneBaseMat, 0, 0.275, 0);
    const body = box(g, o.w, o.h - 0.5, o.d, wallMat, 0, 0.5 + (o.h - 0.5) / 2, 0);
    body.receiveShadow = true;

    const floors = o.h > 5 ? 2 : 1;
    const floorLine = o.h * 0.52;

    // 楼层腰线（两层楼才有）
    if (floors === 2) {
      box(g, o.w + 0.14, 0.14, o.d + 0.14, trimMat, 0, floorLine, 0);
    }

    // 转角壁柱（四角白色竖条，压住灰泥墙的边缘）
    for (const sx of [1, -1]) {
      for (const sz of [1, -1]) {
        box(g, 0.3, o.h, 0.3, trimMat, sx * (o.w / 2 - 0.02), o.h / 2, sz * (o.d / 2 - 0.02));
      }
    }

    // ---------- 2) 檐口线脚 + 四坡瓦顶 ----------
    box(g, o.w + 0.36, 0.16, o.d + 0.36, trimMat, 0, o.h - 0.02, 0);
    box(g, o.w + 0.56, 0.09, o.d + 0.56, trimMat, 0, o.h + 0.09, 0);

    const roofH = o.h * 0.34;
    const eave = 0.58;
    const roofGeo = new THREE.ConeGeometry(1, 1, 4);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.scale((o.w / 2 + eave) * Math.SQRT2, roofH, (o.d / 2 + eave) * Math.SQRT2);
    {
      // 瓦垄贴图在锥面上被拉宽：UV 乘一下让凹槽密一点
      const ua = roofGeo.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < ua.count; i++) ua.setXY(i, ua.getX(i) * 3, ua.getY(i) * 2);
      ua.needsUpdate = true;
      roofGeo.computeVertexNormals();
    }
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = o.h + roofH / 2 - 0.02;
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);
    // 屋脊宝顶
    {
      const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.42, 8), terracottaMat);
      finial.position.y = o.h + roofH + 0.16;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), terracottaMat);
      ball.position.y = o.h + roofH + 0.42;
      g.add(finial, ball);
    }

    // ---------- 3) 窗（工厂：局部 +Z 朝外，摆在立面上时平移到墙面） ----------
    const makeWindow = (w: number, h: number, lit: boolean, shutters: boolean, planter: boolean): THREE.Group => {
      const wg = new THREE.Group();
      // 外框 + 玻璃
      box(wg, w + 0.22, h + 0.22, 0.14, trimMat, 0, 0, 0.02);
      box(wg, w, h, 0.06, lit ? warmMat : darkMat, 0, 0, 0.1, 0, 0, 0, false);
      // 十字窗棂
      box(wg, 0.055, h, 0.05, trimMat, 0, 0, 0.135, 0, 0, 0, false);
      box(wg, w, 0.055, 0.05, trimMat, 0, h * 0.14, 0.135, 0, 0, 0, false);
      // 窗台石
      box(wg, w + 0.36, 0.1, 0.28, trimMat, 0, -h / 2 - 0.17, 0.12);
      // 亮窗的下半截帘子（暖色层次：上面亮玻璃、下面柔光帘）
      if (lit) {
        box(wg, w - 0.08, h * 0.34, 0.02, curtainMat, 0, -h / 2 + h * 0.17, 0.116, 0, 0, 0, false);
      }
      if (shutters) {
        for (const s of [-1, 1]) {
          box(wg, 0.4, h + 0.06, 0.07, shutterMat, s * (w / 2 + 0.34), 0, 0.04);
          for (const ly of [-h * 0.28, 0, h * 0.28]) {
            box(wg, 0.3, 0.035, 0.02, darkWoodMat, s * (w / 2 + 0.34), ly, 0.085, 0, 0, 0, false);
          }
        }
      }
      if (planter) {
        // 窗台花箱：木槽 + 绿色植物团
        box(wg, w + 0.12, 0.16, 0.24, darkWoodMat, 0, -h / 2 - 0.3, 0.2);
        box(wg, w - 0.02, 0.14, 0.2, planterGreenMat, 0, -h / 2 - 0.19, 0.2, 0, 0, 0, false);
      }
      return wg;
    };

    const frontZ = o.d / 2;
    const cols = Math.max(2, Math.round(o.w / 3.2));
    const doorX = o.w * 0.22;
    const winW = 0.96;
    const winH = 1.25;

    // 背面（-Z 山墙）：上层花园小径就从房子背后经过，补一排窗，别让背面是一堵空墙
    for (let f = 0; f < floors; f++) {
      const cy = floors === 1 ? 1.62 : f === 0 ? 1.5 : floorLine + 1.45;
      const bcols = Math.max(2, Math.round(o.w / 3.6));
      for (let c = 0; c < bcols; c++) {
        const bcx = -o.w / 2 + (o.w / (bcols + 1)) * (c + 1);
        const lit = rnd() > 0.55;
        const win = makeWindow(0.9, 1.2, lit, !!o.shutters, false);
        win.rotation.y = Math.PI;
        win.position.set(bcx, cy, -frontZ);
        g.add(win);
      }
    }

    // 正立面窗阵
    for (let f = 0; f < floors; f++) {
      const cy = floors === 1 ? 1.62 : f === 0 ? 1.5 : floorLine + 1.45;
      for (let c = 0; c < cols; c++) {
        const cx = -o.w / 2 + (o.w / (cols + 1)) * (c + 1);
        if (f === 0 && Math.abs(cx - doorX) < 1.35) continue; // 给门让位
        if (f === 1 && o.balcony && c === Math.floor(cols / 2)) continue; // 阳台后面的落地窗单独做
        const lit = rnd() > 0.42;
        const win = makeWindow(winW, winH, lit, !!o.shutters, f === 0 && rnd() > 0.35);
        win.position.set(cx, cy, frontZ);
        g.add(win);
      }
    }
    // 阳台后的落地玻璃门（暖光）
    if (o.balcony) {
      const cx = -o.w / 2 + (o.w / (cols + 1)) * (Math.floor(cols / 2) + 1);
      const cy = floorLine + 1.32;
      box(g, 1.5, 2.25, 0.14, trimMat, cx, cy, frontZ + 0.02);
      box(g, 1.2, 2.0, 0.06, warmMat, cx, cy, frontZ + 0.1, 0, 0, 0, false);
      box(g, 0.06, 2.0, 0.05, trimMat, cx, cy, frontZ + 0.135, 0, 0, 0, false);
      box(g, 1.2, 0.06, 0.05, trimMat, cx, cy + 0.25, frontZ + 0.135, 0, 0, 0, false);
      box(g, 1.12, 0.62, 0.02, curtainMat, cx, cy - 0.62, frontZ + 0.118, 0, 0, 0, false);
    }

    // 两侧山墙窗（±X 局部轴），窗组转 90° 朝外
    for (const side of [1, -1]) {
      for (let f = 0; f < floors; f++) {
        const cy = floors === 1 ? 1.62 : f === 0 ? 1.5 : floorLine + 1.45;
        for (const u of [-0.22, 0.22]) {
          const lit = rnd() > 0.5;
          const win = makeWindow(0.9, 1.2, lit, false, false);
          win.rotation.y = side * Math.PI / 2;
          win.position.set(side * (o.w / 2), cy, u * o.d);
          g.add(win);
        }
      }
    }

    // ---------- 4) 拱顶木门 + 石门套 + 扇形亮子 + 台阶 + 门灯 ----------
    {
      const doorBaseY = 0.55; // 墙裙顶面
      const dg = new THREE.Group();
      dg.position.set(doorX, doorBaseY, frontZ);
      g.add(dg);
      // 石门套
      box(dg, 1.5, 2.42, 0.16, stoneBaseMat, 0, 1.21, 0.02);
      // 石拱圈
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.74, 18, 1, 0, Math.PI), stoneBaseMat);
      ring.position.set(0, 1.94, 0.106);
      dg.add(ring);
      // 木门扇（矩形）+ 半圆拱顶
      box(dg, 1.0, 1.94, 0.1, woodMat, 0, 0.97, 0.14);
      const archDoor = new THREE.Mesh(new THREE.CircleGeometry(0.5, 18, 0, Math.PI), woodMat);
      archDoor.position.set(0, 1.94, 0.192);
      dg.add(archDoor);
      // 扇形亮子（暖光）+ 中间竖棂
      const fan = new THREE.Mesh(new THREE.CircleGeometry(0.34, 14, 0, Math.PI), warmMat);
      fan.position.set(0, 1.94, 0.2);
      dg.add(fan);
      box(dg, 0.05, 0.34, 0.03, trimMat, 0, 2.1, 0.21, 0, 0, 0, false);
      // 门把手 + 门钉横条
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), brassMat);
      knob.position.set(0.36, 1.02, 0.2);
      dg.add(knob);
      box(dg, 0.82, 0.05, 0.03, metalMat, 0, 1.55, 0.195, 0, 0, 0, false);
      box(dg, 0.82, 0.05, 0.03, metalMat, 0, 0.42, 0.195, 0, 0, 0, false);

      // 门灯（壁挂）：伸出的铁艺支臂 + 玻璃灯笼 + 光晕
      box(dg, 0.05, 0.05, 0.36, metalMat, -0.95, 2.18, 0.14);
      box(dg, 0.2, 0.05, 0.2, metalMat, -0.95, 2.06, 0.32);
      box(dg, 0.15, 0.24, 0.15, darkMat, -0.95, 1.92, 0.32);
      box(dg, 0.1, 0.18, 0.1, warmMat, -0.95, 1.92, 0.33, 0, 0, 0, false);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.11, 4), metalMat);
      cap.position.set(-0.95, 2.07, 0.32);
      cap.rotation.y = Math.PI / 4;
      dg.add(cap);
      const sm = new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xffb35c,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(sm);
      sp.scale.setScalar(1.7);
      sp.position.set(-0.95, 1.92, 0.4);
      dg.add(sp);
      this.disposables.push(sm);

      // 石台阶（从墙裙顶落到地面，两级）
      box(g, 1.55, 0.36, 0.62, stoneBaseMat, doorX, 0.3, frontZ + 0.42);
      box(g, 1.85, 0.16, 0.95, stoneBaseMat, doorX, 0.08, frontZ + 0.56);
    }

    // ---------- 5) 阳台（两层小楼）----------
    if (o.balcony) {
      const by = floorLine;
      const slabD = 1.55;
      const slabZ = frontZ + slabD / 2;
      box(g, o.w * 0.86, 0.18, slabD, trimMat, 0, by, slabZ);
      // 挑板下的两个托架
      for (const bx of [-o.w * 0.3, 0, o.w * 0.3]) {
        box(g, 0.16, 0.34, 0.5, trimMat, bx, by - 0.24, frontZ + 0.22);
      }
      // 阳台底座线脚
      box(g, o.w * 0.88, 0.1, 0.1, trimMat, 0, by - 0.08, frontZ + slabD);

      // 宝瓶栏杆：扶手 + 12 根车削小柱 + 两端望柱
      const railZ = frontZ + slabD - 0.08;
      const railTop = by + 1.02;
      box(g, o.w * 0.84, 0.09, 0.14, trimMat, 0, railTop, railZ);
      box(g, o.w * 0.84, 0.06, 0.1, trimMat, 0, by + 0.14, railZ, 0, 0, 0, false);
      const balCount = 13;
      for (let i = 0; i < balCount; i++) {
        const bx = -o.w * 0.4 + (o.w * 0.8 * i) / (balCount - 1);
        const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 0.82, 6), trimMat);
        bal.position.set(bx, by + 0.55, railZ);
        g.add(bal);
        if (i > 0 && i < balCount - 1) {
          const belly = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 5), trimMat);
          belly.position.set(bx, by + 0.5, railZ);
          belly.scale.set(1, 1.5, 1);
          g.add(belly);
        }
      }
      // 两侧短栏杆
      for (const s of [-1, 1]) {
        box(g, 0.12, 0.09, slabD - 0.1, trimMat, s * o.w * 0.42, railTop, slabZ);
        for (let k = 0; k < 3; k++) {
          const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.82, 6), trimMat);
          bal.position.set(s * o.w * 0.42, by + 0.55, frontZ + 0.3 + k * 0.42);
          g.add(bal);
        }
      }

      // 支撑阳台顶棚的两根白柱（带柱础/柱头）
      for (const s of [-1, 1]) {
        const cxp = s * o.w * 0.39;
        const colZ = frontZ + slabD - 0.16;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.125, 2.5, 10), trimMat);
        col.position.set(cxp, by + 1.25, colZ);
        col.castShadow = true;
        g.add(col);
        box(g, 0.34, 0.14, 0.34, trimMat, cxp, by + 0.16, colZ);
        box(g, 0.34, 0.14, 0.34, trimMat, cxp, by + 2.44, colZ);
      }

      // 阳台顶棚：小瓦檐（带厚度与檐口白边）
      const canopy = box(g, o.w * 0.88, 0.14, slabD + 0.3, roofMat, 0, by + 2.62, slabZ + 0.08, 0.14, 0, 0);
      canopy.receiveShadow = true;
      box(g, o.w * 0.9, 0.08, 0.14, trimMat, 0, by + 2.54, frontZ + slabD + 0.22);
      // 顶棚下的木横梁
      for (const bx of [-o.w * 0.24, 0, o.w * 0.24]) {
        box(g, 0.12, 0.14, slabD + 0.1, darkWoodMat, bx, by + 2.48, slabZ + 0.06);
      }
    }

    // ---------- 6) 条纹遮阳篷（一层某扇窗上方）----------
    if (o.awning) {
      const acols = cols;
      const ax = -o.w / 2 + (o.w / (acols + 1)) * 1;
      const ay = 1.62;
      const aw = 2.15;
      const awn = box(g, aw, 0.05, 1.3, awningTexMat, ax, ay + 0.98, frontZ + 0.5, 0.46, 0, 0);
      awn.castShadow = true;
      box(g, aw, 0.22, 0.05, awningTexMat, ax, ay + 0.68, frontZ + 1.08);
      for (const s of [-1, 1]) {
        box(g, 0.04, 0.04, 1.45, metalMat, ax + s * (aw / 2 - 0.06), ay + 0.72, frontZ + 0.52, 0.62, 0, 0);
      }
    }

    // ---------- 7) 木格栅花架（门侧/门前）----------
    if (o.pergola) {
      const px = doorX - 1.75;
      const pz = frontZ + 0.9;
      for (const s of [-1, 1]) {
        box(g, 0.13, 2.35, 0.13, darkWoodMat, px + s * 0.95, 1.17, pz);
      }
      box(g, 2.3, 0.12, 0.12, darkWoodMat, px, 2.38, pz);
      box(g, 0.12, 0.12, 1.05, darkWoodMat, px - 0.95, 2.38, frontZ + 0.45);
      box(g, 0.12, 0.12, 1.05, darkWoodMat, px + 0.95, 2.38, frontZ + 0.45);
      for (let i = 0; i < 5; i++) {
        const rx = px - 0.9 + i * 0.45;
        box(g, 0.08, 0.09, 1.25, darkWoodMat, rx, 2.5, frontZ + 0.5, 0.06, 0, 0);
      }
      // 攀上花架的两团花（紫 / 粉）
      const fgeo = toBufferGeometry(buildFlowerCluster([[0.74, 0.3, 0.62], [0.86, 0.42, 0.64], [0.58, 0.28, 0.72]]));
      this.disposables.push(fgeo);
      const f1 = new THREE.Mesh(fgeo, flowersMat);
      f1.scale.setScalar(0.62);
      f1.position.set(px - 0.8, 2.5, pz + 0.1);
      const f2 = new THREE.Mesh(fgeo, flowersMat);
      f2.scale.setScalar(0.5);
      f2.rotation.y = 2.1;
      f2.position.set(px + 0.7, 2.55, pz);
      g.add(f1, f2);
    }

    // ---------- 8) 烟囱：墙身 + 压顶 + 两只陶土烟囱帽 ----------
    if (o.chimney) {
      const cy = o.h + roofH * 0.56;
      box(g, 0.62, 1.7, 0.62, wallMat, o.w * 0.26, cy, -o.d * 0.12);
      box(g, 0.82, 0.12, 0.82, trimMat, o.w * 0.26, cy + 0.9, -o.d * 0.12);
      for (const s of [-1, 1]) {
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.36, 8), terracottaMat);
        pot.position.set(o.w * 0.26 + s * 0.16, cy + 1.14, -o.d * 0.12);
        pot.castShadow = true;
        g.add(pot);
      }
    }

    return g;
  }

  /** 一盏弯臂路灯：铸铁座 + 收分灯杆 + 弧臂 + 锥形灯罩 + 玻璃灯球 + 光晕 + 光池。 */
  private spawnLamp(
    px: number,
    pz: number,
    groundY: number,
    armDir: 1 | -1,
    lampH: number,
    poolSlope: number,
    poleMat: THREE.Material,
    bulbMat: THREE.Material,
    poolGeo: THREE.BufferGeometry,
    poolMat: THREE.Material,
    withLight: boolean,
  ): void {
    const headX = px + armDir * 1.25; // 灯头伸向路中间
    // 灯头高度 = 弯臂弧线的水平端（比杆顶低一个弧半径），水平短臂才能接上
    const headY = groundY + lampH - 0.62;

    // 铸铁灯座：底盘 + 收分柱脚
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.27, 1.1, 10), poleMat);
    pedestal.position.set(px, groundY + 0.1, pz); // 下探 0.45m：灯杆站在路缘/斜坡上，底座不能悬空
    pedestal.castShadow = true;
    this.scene.add(pedestal);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.12, 10), poleMat);
    collar.position.set(px, groundY + 0.6, pz);
    this.scene.add(collar);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.095, lampH - 0.6, 8), poleMat);
    pole.position.set(px, groundY + 0.6 + (lampH - 0.6) / 2, pz);
    pole.castShadow = true;
    this.scene.add(pole);

    // 灯杆上端的装饰环
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.09, 10), poleMat);
    ring.position.set(px, groundY + lampH - 0.05, pz);
    this.scene.add(ring);

    // 弯臂：四分之一圆弧从杆顶弯向路面 + 水平短臂接灯头
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.042, 6, 12, Math.PI * 0.5), poleMat);
    arc.position.set(px, groundY + lampH - 0.62, pz);
    arc.rotation.y = armDir === 1 ? 0 : Math.PI;
    arc.castShadow = true;
    this.scene.add(arc);
    const armLen = Math.max(0.2, Math.abs(headX - (px + armDir * 0.62)));
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, armLen, 6), poleMat);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(px + armDir * (0.62 + armLen / 2), headY, pz);
    this.scene.add(arm);

    // 灯头：深色锥形灯罩 + 玻璃灯球 + 小尖顶
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.24, 10), poleMat);
    shade.position.set(headX, headY + 0.2, pz);
    this.scene.add(shade);
    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.16, 6), poleMat);
    finial.position.set(headX, headY + 0.4, pz);
    this.scene.add(finial);

    // 灯头
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), bulbMat);
    head.scale.set(1.3, 0.8, 1);
    head.position.set(headX, headY, pz);
    this.scene.add(head);

    // 光晕
    const glowMat = new THREE.SpriteMaterial({
      map: this.glowTex,
      color: 0xffb35c,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glow = new THREE.Sprite(glowMat);
    glow.scale.setScalar(4.6);
    glow.position.set(headX, headY, pz);
    this.scene.add(glow);
    this.lampGlowMats.push(glowMat);

    if (withLight) {
      // 真实点光源（只给主路 + 上层小径的几盏，够了）
      const light = new THREE.PointLight(0xffa552, 1, 24, 2);
      light.position.set(headX, headY - 0.15, pz);
      light.userData.base = 42;
      light.intensity = 42;
      this.scene.add(light);
      this.lampLights.push(light);
    }

    // 路面上的暖光池（比点光源更可控的"灯下亮一圈"）：
    // 圆片要顺着坡度倾斜，否则下坡一侧会被路面切出一条直边
    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.rotation.x = -Math.PI / 2 - Math.atan(poolSlope);
    pool.position.set(headX, groundY + 0.09, pz);
    this.scene.add(pool);
  }

  private buildLamps(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b3a3c, roughness: 0.6, metalness: 0.5 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc477).multiplyScalar(3.2) });
    this.disposables.push(poleMat, bulbMat);

    // 左侧一列（与参考图一致：近处一根最高最亮），右边墙边再补一盏
    const defs = [
      { z: 8, side: -1 },
      { z: -8, side: -1 },
      { z: -24, side: -1 },
      { z: -40, side: -1 },
      { z: -6, side: 1 },
    ];

    const poolGeo = new THREE.CircleGeometry(5.2, 28);
    const poolTex = radialTexture('rgba(255,200,130,0.95)', 'rgba(255,170,90,0.35)');
    this.textures.push(poolTex);
    const poolMat = new THREE.MeshBasicMaterial({
      map: poolTex,
      color: 0xffb060,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(poolGeo, poolMat);

    const lampH = 5.6;
    for (const def of defs) {
      const z = def.z;
      const cx = seasideCenterX(z);
      const groundY = seasideRoadY(z);
      const px = cx + def.side * (SEASIDE_ROAD_HALF - 0.18); // 灯杆立在路缘石上（紧贴护栏/石墙内侧），不再插在坡下或墙里
      const armDir = (def.side === -1 ? 1 : -1) as 1 | -1;
      const slope = seasideRoadY(z + 0.5) - seasideRoadY(z - 0.5);
      this.spawnLamp(px, z, groundY, armDir, lampH, slope, poleMat, bulbMat, poolGeo, poolMat, true);
    }

    // 上层花园小径的三盏路灯：灯杆立在路缘内侧（外缘矮墙旁），灯头指向路中心（+X）
    for (const z of [12, -10, -32]) {
      const px = upperLaneX(z) - (LOOP_LANE_HALF - 0.2); // 外缘（-X 侧）矮墙旁
      const groundY = upperLaneY(z) + 0.02;
      const slope = upperLaneY(z + 0.5) - upperLaneY(z - 0.5);
      this.spawnLamp(px, z, groundY, 1, 4.9, slope, poleMat, bulbMat, poolGeo, poolMat, true);
    }
  }

  /** 铸铁木条长椅：局部 +Z 为座面朝向。 */
  private spawnBench(x: number, y: number, z: number, rotY: number): void {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a34, map: this.stx.wood, roughness: 0.82 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x24262b, roughness: 0.5, metalness: 0.55 });
    this.disposables.push(woodMat, ironMat);
    const bench = new THREE.Group();
    bench.position.set(x, y, z);
    bench.rotation.y = rotY;
    const add = (w: number, h: number, d: number, m: THREE.Material, px: number, py: number, pz: number, rx = 0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(px, py, pz);
      mesh.rotation.x = rx;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      bench.add(mesh);
    };
    // 铸铁腿 + 扶手
    for (const s of [-1, 1]) {
      add(0.08, 0.48, 0.56, ironMat, s * 0.82, 0.24, 0);
      add(0.08, 0.56, 0.08, ironMat, s * 0.82, 0.72, -0.3, -0.14);
      add(0.08, 0.05, 0.56, ironMat, s * 0.82, 0.62, 0);
    }
    // 座面板条 3 根 + 靠背板条 2 根
    for (let i = 0; i < 3; i++) add(1.8, 0.055, 0.14, woodMat, 0, 0.5, -0.18 + i * 0.18);
    add(1.8, 0.16, 0.055, woodMat, 0, 0.78, -0.315, -0.14);
    add(1.8, 0.16, 0.055, woodMat, 0, 0.98, -0.345, -0.14);
    this.scene.add(bench);
  }

  /**
   * 沿路的小品：台阶旁的长椅与墙脚/台地边的陶盆花。
   * 位置都贴着墙外侧（x = 路中心 + 3.4 左右）或台地边，不挡行走走廊（±2.55m）。
   */
  private buildProps(): void {
    const potMat = new THREE.MeshStandardMaterial({ color: 0xb4583a, roughness: 0.85 });
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x3a2c1e, roughness: 1 });
    const flowerMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: THREE.DoubleSide });
    this.disposables.push(potMat, soilMat, flowerMat);

    // 长椅：放在第一栋与第二栋之间的院墙前石台上（避开三处院门的台阶口），朝路（-X）
    {
      const z = 9.2;
      const x = seasideCenterX(z) + SEASIDE_ROAD_HALF + 1.35;
      const y = seasideRoadY(z) + 1.15;
      this.spawnBench(x, y, z, -Math.PI / 2); // 局部 +Z（座面朝向）→ 世界 -X（对着路）
    }
    // 上层花园小径原先的两张长椅摆在车道里，行走到那里会从椅子里穿过去；
    // 已全部移到坡底观景台（左右各一张），这里不再生成。

    // 陶盆花：两盆放在第一栋房子台阶旁、一盆放在坡底墙根
    const palettes: [number, number, number][][] = [
      [[0.86, 0.24, 0.32], [0.92, 0.42, 0.4], [0.8, 0.2, 0.28]],
      [[0.88, 0.72, 0.24], [0.92, 0.8, 0.3], [0.84, 0.64, 0.2]],
      [[0.6, 0.36, 0.86], [0.74, 0.44, 0.82], [0.5, 0.32, 0.88]],
    ];
    const fgeos = palettes.map((p) => toBufferGeometry(buildFlowerCluster(p)));
    this.disposables.push(...fgeos);
    const potGeo = new THREE.CylinderGeometry(0.3, 0.2, 0.46, 12);
    const rimGeo = new THREE.TorusGeometry(0.3, 0.045, 6, 14);
    const soilGeo = new THREE.CircleGeometry(0.27, 12);
    const defs = [
      { z: 1.0, off: 4.35, y: seasideRoadY(1.0) + 1.15, s: 0.62 },
      { z: -2.2, off: 4.35, y: seasideRoadY(-2.2) + 1.15, s: 0.55 },
      { z: -34.0, off: 4.3, y: seasideRoadY(-34.0) + 1.15, s: 0.58 },
      { z: -39.5, off: 4.3, y: seasideRoadY(-39.5) + 1.15, s: 0.5 },
    ];
    defs.forEach((d, i) => {
      const x = seasideCenterX(d.z) + d.off;
      const pot = new THREE.Mesh(potGeo, potMat);
      pot.position.set(x, d.y + 0.23, d.z);
      pot.castShadow = true;
      pot.receiveShadow = true;
      const rim = new THREE.Mesh(rimGeo, potMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(x, d.y + 0.45, d.z);
      const soil = new THREE.Mesh(soilGeo, soilMat);
      soil.rotation.x = -Math.PI / 2;
      soil.position.set(x, d.y + 0.44, d.z);
      const flower = new THREE.Mesh(fgeos[i % fgeos.length], flowerMat);
      flower.scale.setScalar(d.s);
      flower.position.set(x, d.y + 0.42, d.z);
      flower.rotation.y = i * 1.7 + 0.4;
      this.scene.add(pot, rim, soil, flower);
    });
  }

  /**
   * 天际新月：用 Canvas 画一个 64px 的像素月牙（圆盘挖掉一个偏心的圆），
   * 再用默认的径向光晕垫一层柔光。位置在左前方天空，从主路和坡底都能看到。
   */
  private buildMoon(): void {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#fff2c4';
    ctx.beginPath();
    ctx.arc(32, 32, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(43, 23, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    this.textures.push(tex);

    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: 0xfff0c8,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      fog: false,
    });
    const moon = new THREE.Sprite(mat);
    moon.position.set(-155, 118, -250);
    moon.scale.set(30, 30, 1);
    this.scene.add(moon);
    this.disposables.push(mat);

    const haloMat = new THREE.SpriteMaterial({
      map: this.glowTex,
      color: 0xffd9a8,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(-155, 118, -251);
    halo.scale.set(95, 95, 1);
    this.scene.add(halo);
    this.disposables.push(haloMat);
  }

  /**
   * 海上灯塔：给海面一个明确的视觉地标。
   *
   * 位置选在 (-105, -195)：既在主岛外的海面上，又在主路、上层小径和坡底
   * 观景台三个方向的视野里；比第一版再往海里推远约 90m，远景更有纵深。
   * 外形是白色锥形塔 + 两道红环 + 发光灯室，
   * 顶部还有一束缓慢旋转的暖色光束。
   */
  private buildLighthouse(): void {
    const X = -105;
    const Z = -195;
    const baseY = SEA_Y + 3.15;

    const rockMat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 1, fog: false });
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x273b2c, roughness: 1, fog: false });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe9e1d4, roughness: 0.85, fog: false });
    const redMat = new THREE.MeshStandardMaterial({ color: 0x9b3a33, roughness: 0.85, fog: false });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x22262d,
      roughness: 0.6,
      metalness: 0.35,
      fog: false,
    });
    this.disposables.push(rockMat, grassMat, whiteMat, redMat, darkMat);

    // 礁石小岛 + 碎岩
    const rock = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 12.5, 5.4, 14, 2), rockMat);
    rock.position.set(X, SEA_Y - 0.15, Z);
    this.scene.add(rock);
    this.disposables.push(rock.geometry);
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rnd = mulberry32(0x11f);
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(rockGeo, rockMat);
      const a = rnd() * Math.PI * 2;
      const r = 8 + rnd() * 4;
      m.position.set(X + Math.cos(a) * r, SEA_Y - 0.5 + rnd() * 1.4, Z + Math.sin(a) * r);
      m.scale.set(1.2 + rnd() * 1.5, 0.8 + rnd(), 1.1 + rnd() * 1.4);
      m.rotation.set(rnd(), rnd() * 6, rnd());
      this.scene.add(m);
    }
    this.disposables.push(rockGeo);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.6, 0.6, 14), grassMat);
    cap.position.set(X, SEA_Y + 2.85, Z);
    this.scene.add(cap);
    this.disposables.push(cap.geometry);

    // 塔身
    const towerH = 13;
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 2.4, towerH, 12), whiteMat);
    tower.position.set(X, baseY + towerH / 2, Z);
    tower.castShadow = true;
    tower.receiveShadow = true;
    this.scene.add(tower);
    this.disposables.push(tower.geometry);

    // 两道红环（半径按塔身锥度插值）
    for (const cy of [3.6, 8.4]) {
      const rr = 2.4 + (1.55 - 2.4) * (cy / towerH) + 0.03;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(rr - 0.05, rr, 1.25, 12, 1, true), redMat);
      band.position.set(X, baseY + cy, Z);
      this.scene.add(band);
      this.disposables.push(band.geometry);
    }

    // 平台 + 灯室 + 顶盖
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, 0.32, 12), darkMat);
    gallery.position.set(X, baseY + towerH + 0.16, Z);
    this.scene.add(gallery);
    this.disposables.push(gallery.geometry);

    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffb95e, fog: false, toneMapped: false });
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 1.75, 10), lampMat);
    lamp.position.set(X, baseY + towerH + 1.2, Z);
    this.scene.add(lamp);
    this.lighthouseLampMat = lampMat;
    this.disposables.push(lamp.geometry, lampMat);

    /// 灯室竖框：6 根黑柱围住发光灯室
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.9, 0.16), darkMat);
      post.position.set(X + Math.cos(a) * 1.36, baseY + towerH + 1.2, Z + Math.sin(a) * 1.36);
      this.scene.add(post);
      this.disposables.push(post.geometry);
    }

    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.95, 1.6, 12), redMat);
    roof.position.set(X, baseY + towerH + 2.9, Z);
    roof.castShadow = true;
    this.scene.add(roof);
    this.disposables.push(roof.geometry);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), darkMat);
    finial.position.set(X, baseY + towerH + 3.85, Z);
    this.scene.add(finial);
    this.disposables.push(finial.geometry);

    // 旋转光束：两束反向的圆锥，顶点对齐灯室
    const lampY = baseY + towerH + 1.2;
    const beamGroup = new THREE.Group();
    beamGroup.position.set(X, lampY, Z);
    this.scene.add(beamGroup);
    this.lighthouseBeam = beamGroup;
    /**
     * 光束用自定义片元按锥体长度做透明渐变：灯室处最亮，远端渐隐，
     * 不再出现"一根硬边白三角"。几何的局部 +Y 是锥尖（灯室），
     * -Y 是远端，所以用 position.y 换算渐变。
     */
    const beamMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xffd18a) } },
      vertexShader: /* glsl */ `
        varying float vBeamT;
        void main() {
          vBeamT = clamp((position.y + 31.0) / 62.0, 0.0, 1.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vBeamT;
        void main() {
          float fade = pow(vBeamT, 1.5);
          gl_FragColor = vec4(uColor * fade, fade * 0.12);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const beamGeo = new THREE.ConeGeometry(5.5, 62, 14, 1, true);
    const beamA = new THREE.Mesh(beamGeo, beamMat);
    beamA.rotation.z = Math.PI / 2;
    beamA.position.x = 31;
    beamGroup.add(beamA);
    const beamB = new THREE.Mesh(beamGeo, beamMat);
    beamB.rotation.z = -Math.PI / 2;
    beamB.position.x = -31;
    beamGroup.add(beamB);
    this.disposables.push(beamGeo, beamMat);

    // 灯室光晕与点光
    const glowMat = new THREE.SpriteMaterial({
      map: this.glowTex,
      color: 0xffc27a,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(X, lampY, Z);
    glow.scale.set(18, 18, 1);
    this.scene.add(glow);
    this.lighthouseGlowMat = glowMat;
    this.disposables.push(glowMat);
    const light = new THREE.PointLight(0xffb45c, 24, 55, 2);
    light.position.set(X, lampY, Z);
    this.scene.add(light);
  }

  /** 海鸥：一张 32×16 的像素 V 形剪影贴图，多个 Sprite 绕海面盘旋。 */
  private buildGulls(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 16;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 32, 16);
    ctx.fillStyle = '#f2ead8';
    /// 两侧翅膀各一列 3×2 的像素块，中间略高，像一个 "V"
    for (const [x, y] of [
      [2, 7], [5, 6], [8, 5], [11, 4], [14, 5], [17, 5], [20, 4], [23, 5], [26, 6], [29, 7],
    ]) {
      ctx.fillRect(x, y, 3, 2);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    this.textures.push(tex);

    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: 0xf2ead8,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      fog: false,
    });
    const defs = [
      { cx: -42, cz: -66, r: 15, speed: 0.19, phase: 0.2, height: 24 },
      { cx: -75, cz: -86, r: 20, speed: 0.14, phase: 2.0, height: 30 },
      { cx: -32, cz: -96, r: 17, speed: 0.16, phase: 3.4, height: 27 },
      { cx: -58, cz: -40, r: 22, speed: 0.12, phase: 5.1, height: 32 },
      { cx: -88, cz: -110, r: 16, speed: 0.17, phase: 4.3, height: 36 },
      { cx: -20, cz: -72, r: 14, speed: 0.21, phase: 1.2, height: 22 },
    ];
    for (const d of defs) {
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(d.cx + Math.cos(d.phase) * d.r, d.height, d.cz + Math.sin(d.phase) * d.r);
      sprite.scale.set(2.6, 1.5, 1);
      sprite.material.rotation = 0;
      this.scene.add(sprite);
      this.gulls.push({
        sprite,
        cx: d.cx,
        cz: d.cz,
        radius: d.r,
        speed: d.speed,
        phase: d.phase,
        height: d.height,
      });
    }
    this.disposables.push(mat);
  }

  private buildFarCoast(): void {
    // 对岸的低山剪影（暗蓝黑），沿海平面拉了 300m 宽
    const pts = new THREE.Shape();
    const ridge: Array<[number, number]> = [
      [-420, 0], [-400, 5], [-370, 9], [-340, 7], [-310, 12], [-280, 10], [-250, 15],
      [-220, 11], [-190, 8], [-160, 10], [-130, 6], [-100, 7], [-70, 4], [-40, 5], [-10, 2], [10, 0],
    ];
    pts.moveTo(ridge[0][0], -3);
    for (const [x, h] of ridge) pts.lineTo(x, SEA_Y + h);
    pts.lineTo(10, -3);
    pts.closePath();
    const geo = new THREE.ShapeGeometry(pts);
    const mat = new THREE.MeshBasicMaterial({ color: 0x0c1a2a, fog: false });
    const hill = new THREE.Mesh(geo, mat);
    hill.position.set(-10, 0, -240);
    this.scene.add(hill);
    this.disposables.push(geo, mat);

    // 对岸的渔村灯火：山脚一线暖色小点
    const rnd = mulberry32(0x0f1e);
    const count = 70;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const x = -395 + rnd() * 350;
      pos[i * 3] = x + -10;
      pos[i * 3 + 1] = SEA_Y + 0.4 + rnd() * 1.6 + (rnd() > 0.7 ? rnd() * 2.5 : 0);
      pos[i * 3 + 2] = -239 + rnd() * 2;
      const warm = rnd();
      col[i * 3] = 1.0;
      col[i * 3 + 1] = 0.62 + warm * 0.2;
      col[i * 3 + 2] = 0.32 + rnd() * 0.2;
    }
    const pgeo = new THREE.BufferGeometry();
    pgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    pgeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pmat = new THREE.PointsMaterial({
      size: 2.2,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      fog: false,
    });
    this.scene.add(new THREE.Points(pgeo, pmat));
    this.disposables.push(pgeo, pmat);
  }
}
