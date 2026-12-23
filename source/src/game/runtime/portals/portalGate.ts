import * as THREE from 'three';

/**
 * 时空门（传送门）的视觉组件。
 *
 * 原场景与海边场景各放一扇 —— 外观共用同一套几何与着色器，
 * 只换调色板：原场景是冷紫（像 MC 下界传送门），
 * 海边是暖金粉（和黄昏的灯、花同一个色系）。
 *
 * ## 造型：从圆环换成 MC 方块门框
 *
 * 用户要求"时空门换个造型"。之前是一个发光圆环 + 漩涡面；
 * 现在改成 Minecraft 传送门的方块门框：深色黑曜石方块一圈，
 * 中间是像素块闪烁的传送门面。不再下载任何模型/贴图，
 * 门框贴图和传送门面都在这里程序化生成。
 *
 * 约定：门面朝 +Z（玩家从 +Z 方向走近）。返回门绕 Y 转 PI 即可。
 * 门框底部落在 y=0（由调用方给 baseY 抬到地面）。
 */

export interface PortalPalette {
  /** 门框能量色 / 光晕的主色（sRGB 十六进制） */
  frame: number;
  /** 传送门面的两端颜色（线性空间常见即可，材质直接写进 GLSL） */
  swirlA: [number, number, number];
  swirlB: [number, number, number];
}

export const ORIGIN_PORTAL_PALETTE: PortalPalette = {
  frame: 0x9b6bff,
  swirlA: [0.42, 0.12, 0.96],
  swirlB: [0.12, 0.5, 1.0],
};

export const SEASIDE_PORTAL_PALETTE: PortalPalette = {
  frame: 0xffc98a,
  swirlA: [1.0, 0.62, 0.32],
  swirlB: [1.0, 0.32, 0.52],
};

/** 生成一张径向渐变的光晕贴图（只生成一次，所有门共用）。 */
let glowTexture: THREE.Texture | null = null;
function getGlowTexture(): THREE.Texture {
  if (glowTexture) return glowTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.14)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  glowTexture = tex;
  return tex;
}

/**
 * 黑曜石方块贴图（16×16 像素）。
 *
 * 两张：color 是门框底色（深紫黑 + 少量亮斑），emissive 只保留亮斑，
 * 再由材质 emissive 颜色统一染色 —— 这样同一张纹理能同时服务
 * 原场景（紫）与海边（金粉），不用为每种配色重画。
 */
let frameColorTexture: THREE.CanvasTexture | null = null;
let frameEmissiveTexture: THREE.CanvasTexture | null = null;
function getFrameTextures(): { color: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  if (frameColorTexture && frameEmissiveTexture) {
    return { color: frameColorTexture, emissive: frameEmissiveTexture };
  }
  const size = 16;
  const colorCanvas = document.createElement('canvas');
  const emissiveCanvas = document.createElement('canvas');
  colorCanvas.width = colorCanvas.height = size;
  emissiveCanvas.width = emissiveCanvas.height = size;
  const c = colorCanvas.getContext('2d')!;
  const e = emissiveCanvas.getContext('2d')!;

  /// 确定论噪声：每次生成同一张图，截图基线不会变
  let seed = 0x9e3779b1;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  c.fillStyle = '#17111f';
  c.fillRect(0, 0, size, size);
  e.fillStyle = '#000000';
  e.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = rnd();
      if (n < 0.55) continue;
      /// 深紫 / 黑曜石碎块：亮度变化控制在很窄的范围
      c.fillStyle = n > 0.9 ? '#3d2e5a' : n > 0.72 ? '#2a2040' : '#21182f';
      c.fillRect(x, y, 1, 1);
    }
  }

  /// 亮斑：只有 4% 的像素会发光，避免门框变成一条灯带
  for (let i = 0; i < 12; i++) {
    const x = Math.floor(rnd() * size);
    const y = Math.floor(rnd() * size);
    c.fillStyle = '#b7a6ff';
    c.fillRect(x, y, 1, 1);
    e.fillStyle = '#ffffff';
    e.fillRect(x, y, 1, 1);
  }

  const make = (canvas: HTMLCanvasElement): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  frameColorTexture = make(colorCanvas);
  frameEmissiveTexture = make(emissiveCanvas);
  return { color: frameColorTexture, emissive: frameEmissiveTexture };
}

const swirlVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * 像素化传送门面。
 *
 * 画面按 12×18 个色块采样（每个色块 ~0.18m，与门框的方块同一尺度），
 * 每条螺旋/闪烁在色块级变化，放大后就是 MC 那种粗像素动画。
 */
const swirlFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  void main() {
    vec2 grid = vec2(12.0, 18.0);
    vec2 id = floor(vUv * grid);
    vec2 cell = (id + 0.5) / grid;
    vec2 p = cell - 0.5;

    /// 动画按 6fps 阶梯推进：保留 MC 的"帧动画"手感
    float t = floor(uTime * 6.0) / 6.0;

    float r = length(p * vec2(1.0, 0.72)) * 2.0;
    float a = atan(p.y, p.x);
    float swirl = sin(a * 3.0 + r * 7.0 - t * 2.2) * 0.5 + 0.5;
    float swirl2 = sin(a * 5.0 - r * 5.0 + t * 1.4) * 0.5 + 0.5;
    float n = hash(id + vec2(floor(t * 4.0), 0.0));
    float spark = step(0.94, hash(id + vec2(0.0, floor(t * 8.0))));
    float core = 1.0 - smoothstep(0.0, 1.1, r);

    vec3 col = mix(uColorA, uColorB, clamp(swirl * 0.65 + swirl2 * 0.35, 0.0, 1.0));
    col *= 0.5 + 0.55 * n + 0.5 * core;
    col += vec3(1.0) * spark * 1.3;

    gl_FragColor = vec4(col, 0.95);
  }
`;

export interface PortalGate {
  group: THREE.Group;
  /** 每帧调用：推进传送门面、光晕与粒子的动画。 */
  update(elapsedSeconds: number): void;
  dispose(): void;
}

/**
 * 在指定世界坐标建一扇门。
 *
 * @param palette 配色
 * @param options.baseY 门槛处地面高度（默认 0）
 * @param options.flip  返回门用：门面绕 Y 旋转 PI
 * @param options.radius 旧接口的门环半径；按比例缩放整扇门（默认 1.7）
 * @param options.groundGlow 是否在地面铺一层光斑
 */
export function createPortalGate(
  palette: PortalPalette,
  options: { baseY?: number; flip?: boolean; radius?: number; groundGlow?: boolean } = {},
): PortalGate {
  const { baseY = 0, flip = false, radius = 1.7, groundGlow = true } = options;
  const group = new THREE.Group();
  group.name = 'portal-gate';
  /// 整扇门以门槛为原点向上搭，方便调用方用 baseY 落到任意地面
  group.position.y = baseY;
  if (flip) group.rotation.y = Math.PI;
  const scale = radius / 1.7;
  if (scale !== 1) group.scale.setScalar(scale);

  const disposables: Array<{ dispose(): void }> = [];

  // ---------- 门框：34 个黑曜石方块（两列 + 上下横梁） ----------
  const BLOCK = 0.35;
  const INNER_COLS = 6;
  const INNER_ROWS = 9;
  const HALF_INNER_W = (INNER_COLS * BLOCK) / 2;
  const INNER_H = INNER_ROWS * BLOCK;
  const INNER_BOTTOM = BLOCK;
  const INNER_CY = INNER_BOTTOM + INNER_H / 2;

  const blocks: Array<{ x: number; y: number }> = [];
  /// 两侧立柱：11 块高（含上下角）
  for (let row = 0; row <= INNER_ROWS + 1; row++) {
    const y = BLOCK / 2 + row * BLOCK;
    blocks.push({ x: -HALF_INNER_W - BLOCK / 2, y });
    blocks.push({ x: HALF_INNER_W + BLOCK / 2, y });
  }
  /// 上下横梁：填中间 6 块，角块已经算在立柱里
  for (let col = 0; col < INNER_COLS; col++) {
    const x = -HALF_INNER_W + BLOCK / 2 + col * BLOCK;
    blocks.push({ x, y: BLOCK / 2 });
    blocks.push({ x, y: INNER_BOTTOM + INNER_H + BLOCK / 2 });
  }

  const frameTextures = getFrameTextures();
  const frameGeo = new THREE.BoxGeometry(BLOCK, BLOCK, BLOCK);
  const frameMat = new THREE.MeshStandardMaterial({
    map: frameTextures.color,
    emissiveMap: frameTextures.emissive,
    emissive: new THREE.Color(palette.frame),
    emissiveIntensity: 0.9,
    roughness: 0.82,
    metalness: 0.15,
  });
  const frame = new THREE.InstancedMesh(frameGeo, frameMat, blocks.length);
  frame.name = 'portal-frame';
  frame.castShadow = false;
  frame.receiveShadow = false;
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();
  blocks.forEach((b, i) => {
    matrix.makeTranslation(b.x, b.y, 0);
    frame.setMatrixAt(i, matrix);
    /// 每块的明暗略有差异，避免 34 块看起来像一张平面贴图
    const v = 0.78 + ((i * 37) % 23) / 23 * 0.22;
    tint.setRGB(v, v, v);
    frame.setColorAt(i, tint);
  });
  frame.instanceMatrix.needsUpdate = true;
  if (frame.instanceColor) frame.instanceColor.needsUpdate = true;
  group.add(frame);
  disposables.push(frameGeo, frameMat);

  // ---------- 传送门面：像素动画 ----------
  const swirlGeo = new THREE.PlaneGeometry(HALF_INNER_W * 2, INNER_H);
  const swirlMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Vector3(...palette.swirlA) },
      uColorB: { value: new THREE.Vector3(...palette.swirlB) },
    },
    vertexShader: swirlVertex,
    fragmentShader: swirlFragment,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const swirl = new THREE.Mesh(swirlGeo, swirlMat);
  swirl.name = 'portal-surface';
  /// 略退到门框后面一点，门有厚度、不是一张薄纸
  swirl.position.set(0, INNER_CY, 0.02);
  group.add(swirl);
  disposables.push(swirlGeo, swirlMat);

  // ---------- 门框后的柔光（吃泛光） ----------
  const haloMat = new THREE.SpriteMaterial({
    map: getGlowTexture(),
    color: palette.frame,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(0, INNER_CY, 0.08);
  halo.scale.set(5.2, 6.4, 1);
  group.add(halo);
  disposables.push(haloMat);

  // ---------- 门口的点光与地面光斑 ----------
  const light = new THREE.PointLight(palette.frame, 16, 16, 2);
  light.position.set(0, INNER_CY, 0.7);
  group.add(light);

  if (groundGlow) {
    const floorMat = new THREE.MeshBasicMaterial({
      map: getGlowTexture(),
      color: palette.frame,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const floorGeo = new THREE.PlaneGeometry(5.4, 5.4);
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.03, 0.35);
    group.add(floor);
    disposables.push(floorGeo, floorMat);
  }

  // ---------- 门边浮动的像素光点 ----------
  const particleCount = 36;
  const particleGeo = new THREE.BufferGeometry();
  const positions = new Float32Array(particleCount * 3);
  const seeds = new Float32Array(particleCount * 3);
  let pseed = 0x51f15e;
  const prnd = () => {
    pseed = (pseed * 1664525 + 1013904223) >>> 0;
    return pseed / 4294967296;
  };
  for (let i = 0; i < particleCount; i++) {
    seeds[i * 3] = (prnd() - 0.5) * 3.1; // x
    seeds[i * 3 + 1] = prnd(); // 相位
    seeds[i * 3 + 2] = 0.08 + prnd() * 0.55; // z
    positions[i * 3] = seeds[i * 3];
    positions[i * 3 + 1] = 0.2 + prnd() * 3.7;
    positions[i * 3 + 2] = seeds[i * 3 + 2];
  }
  particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const particleMat = new THREE.PointsMaterial({
    map: getGlowTexture(),
    color: palette.frame,
    size: 0.11,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const particles = new THREE.Points(particleGeo, particleMat);
  particles.frustumCulled = false;
  group.add(particles);
  disposables.push(particleGeo, particleMat);

  return {
    group,
    update(elapsedSeconds: number) {
      swirlMat.uniforms.uTime.value = elapsedSeconds;
      /// 能量呼吸：门框亮斑、柔光、点光同一条曲线，整扇门一起明暗
      const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 2.0);
      frameMat.emissiveIntensity = 0.72 + 0.34 * pulse;
      haloMat.opacity = 0.34 + 0.14 * pulse;
      light.intensity = 13 + 6 * pulse;

      const attr = particleGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < particleCount; i++) {
        const phase = seeds[i * 3 + 1];
        const t = (elapsedSeconds * 0.22 + phase) % 1;
        attr.setX(i, seeds[i * 3] + Math.sin(elapsedSeconds * 0.9 + phase * 23) * 0.1);
        attr.setY(i, 0.2 + t * 3.9);
        attr.setZ(i, seeds[i * 3 + 2]);
      }
      attr.needsUpdate = true;
    },
    dispose() {
      for (const d of disposables) d.dispose();
      /// glowTexture / 黑曜石纹理是模块级共享资源，由 disposePortalShared 统一释放
    },
  };
}

/** 释放共享贴图（整个 Game 销毁时调用）。 */
export function disposePortalShared(): void {
  glowTexture?.dispose();
  glowTexture = null;
  frameColorTexture?.dispose();
  frameColorTexture = null;
  frameEmissiveTexture?.dispose();
  frameEmissiveTexture = null;
}
