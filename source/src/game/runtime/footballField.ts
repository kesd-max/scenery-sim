/**
 * 足球场（草皮 + 标线 + 角旗）。
 *
 * 用户："我圈住的地方弄个足球场，面积不够往外扩，不要有房屋"。
 * 场地的**位置、尺寸、球门、清场判据**都在 levelLayout 里
 * （FOOTBALL_PITCH / insidePitch / buildPitchBoxes），这里只负责画出来 ——
 * 与道路、建筑同一原则：几何与碰撞只有一套坐标。
 *
 * ## 为什么标线画在贴图上，而不是画成一堆细长 mesh
 *
 * 白线如果用 mesh 条拼，一个球场要 20 多个物件、每个都要调
 * 共面偏移，而且斜视角下必然与草皮打架（z-fighting 或浮空）。
 * 用一张 Canvas 程序化贴图（本项目零外部贴图，见 treeGeometry 文件头）
 * 一次画完：割草条纹、边线、中圈、禁区、弧、角球弧全在同一个平面上，
 * 天然共面、天然透视正确，运行时只多一张纹理。
 *
 * ## 割草条纹是这块场地"像真的"的关键
 *
 * 真实球场永远是一条深一条浅的：压辊把草压倒的方向不同，受光就不同。
 * 纯色的绿方块看着像一块塑胶垫子，加上 8 道明暗带才像**维护过的草坪**。
 * 顺带这也回答了"为什么这块地和旁边的草不一样" —— 因为有人割过。
 */

import * as THREE from 'three';
import { FOOTBALL_PITCH } from '../infrastructure/data/levelLayout';

/** 贴图分辨率：25 px/米（105m 长 → 2625px，68m 宽 → 1700px）。 */
const PX_PER_M = 25;

/**
 * FIFA 11 人制标线尺寸（米）。
 *
 * 之前场地已经从 60×42 扩到标准 105×68，但贴图仍按 7/8 人制画：
 * 中圈 6m、禁区深 12m、点球点 8m、禁区弧 6m —— 比例全错。
 * 这里统一改成标准值，和球门尺寸（7.32×2.44）配套。
 */
const CENTER_CIRCLE_R = 9.15;
const PENALTY_AREA_DEPTH = 16.5;
const GOAL_AREA_DEPTH = 5.5;
const PENALTY_SPOT = 11;
const PENALTY_ARC_R = 9.15;

/** 画一张球场贴图（含割草条纹与全部标线）。 */
function createPitchTexture(): THREE.CanvasTexture {
  const p = FOOTBALL_PITCH;
  const W = Math.round(p.length * PX_PER_M);
  const H = Math.round(p.width * PX_PER_M);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;

  /// 1. 草皮底色 + 割草条纹
  const m = (v: number) => v * PX_PER_M;
  const stripes = 8;
  for (let i = 0; i < stripes; i++) {
    /// 两条绿交替（深浅差控制在 12% 左右：再大就像斑马线了）
    g.fillStyle = i % 2 === 0 ? '#3d7a3f' : '#458a48';
    g.fillRect((i * W) / stripes, 0, W / stripes + 1, H);
  }

  /**
   * 2. 细噪点：让草皮在近看时不是两块纯色。
   *
   * 用确定论的同余随机（与星点贴图同一手法）—— 基线截图要能跨机器复现，
   * Math.random 会让每次刷新的草斑都不一样。
   */
  let seed = 0x50c7a71e;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const dots = Math.round((W * H) / 900);
  for (let i = 0; i < dots; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const dark = rnd() > 0.5;
    g.fillStyle = dark ? 'rgba(28,62,30,0.20)' : 'rgba(126,178,110,0.16)';
    g.fillRect(x, y, 2 + rnd() * 3, 2 + rnd() * 3);
  }

  /// 3. 白线
  g.strokeStyle = 'rgba(238,242,238,0.92)';
  g.lineWidth = Math.max(2, m(0.12));
  g.lineCap = 'butt';

  /**
   * 边线内缩 0.6m：mesh 的边界就是"草皮边界"，
   * 白线如果正好压在 mesh 边上，斜视角下会被裁掉一半。
   */
  const inset = m(p.lineInset);
  const x0 = inset;
  const x1 = W - inset;
  const z0 = inset;
  const z1 = H - inset;
  g.strokeRect(x0, z0, x1 - x0, z1 - z0);

  /// 中线与中圈
  const cx = W / 2;
  const cz = H / 2;
  g.beginPath();
  g.moveTo(cx, z0);
  g.lineTo(cx, z1);
  g.stroke();
  g.beginPath();
  g.arc(cx, cz, m(CENTER_CIRCLE_R), 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = 'rgba(238,242,238,0.92)';
  g.beginPath();
  g.arc(cx, cz, m(0.25), 0, Math.PI * 2);
  g.fill();

  /** 两端禁区 / 球门区：标准 11 人制（禁区 16.5m 深、40.32m 宽；球门区 5.5m 深、18.32m 宽） */
  for (const side of [-1, 1]) {
    const goalX = side < 0 ? x0 : x1;
    const dirIn = -side;

    const boxD = m(PENALTY_AREA_DEPTH);
    const boxHalf = m(p.goalW / 2 + PENALTY_AREA_DEPTH);
    g.strokeRect(
      dirIn > 0 ? goalX : goalX - boxD,
      cz - boxHalf,
      boxD,
      boxHalf * 2,
    );

    const gaD = m(GOAL_AREA_DEPTH);
    const gaHalf = m(p.goalW / 2 + GOAL_AREA_DEPTH);
    g.strokeRect(
      dirIn > 0 ? goalX : goalX - gaD,
      cz - gaHalf,
      gaD,
      gaHalf * 2,
    );

    /// 罚球点
    const spotX = goalX + dirIn * m(PENALTY_SPOT);
    g.beginPath();
    g.arc(spotX, cz, m(0.22), 0, Math.PI * 2);
    g.fill();

    /**
     * 禁区弧（D 形）：以罚球点为圆心画 9.15m 弧，只保留禁区外的部分。
     * 禁区线到罚球点的距离是 16.5-11=5.5m，所以起止半角
     * = cos⁻¹(5.5 / 9.15) ≈ 53.0°。
     *
     * 两个球门都必须按角度增大的方向画（canvas 的 false）：
     * 右侧球门如果用逆时针，会画到球门背后去（原来就是这个问题）。
     */
    const arcAng = Math.acos((PENALTY_AREA_DEPTH - PENALTY_SPOT) / PENALTY_ARC_R);
    const a0 = dirIn > 0 ? -arcAng : Math.PI - arcAng;
    const a1 = dirIn > 0 ? arcAng : Math.PI + arcAng;
    g.beginPath();
    g.arc(spotX, cz, m(PENALTY_ARC_R), a0, a1, false);
    g.stroke();
  }

  /// 角球弧
  for (const [ax, az, a0] of [
    [x0, z0, 0], [x1, z0, Math.PI / 2], [x1, z1, Math.PI], [x0, z1, -Math.PI / 2],
  ] as Array<[number, number, number]>) {
    g.beginPath();
    g.arc(ax, az, m(1), a0, a0 + Math.PI / 2);
    g.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  /// 这是**颜色**贴图，必须让渲染器按 sRGB 解码（与星点那张数据贴图相反）
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * 足球场场景对象。
 *
 * 一个草皮网格 + 四面角旗，共 5 个物件。球门是盒体（有碰撞），
 * 不在这里 —— 见 levelLayout 的 buildPitchBoxes。
 */
export class FootballField {
  readonly root = new THREE.Group();
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor() {
    this.root.name = 'football-field';
    const p = FOOTBALL_PITCH;

    /**
     * 草皮。
     *
     * y 抬 0.02m：台地把这里压到 y=0，草皮与地形共面会闪 z-fighting；
     * 0.02m 在 FPS 的近远裁剪比下足够错开，又不会让人看出"浮着一块板"。
     */
    const tex = this.track(createPitchTexture());
    const geo = this.track(new THREE.PlaneGeometry(p.length, p.width));
    const mat = this.track(
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0 }),
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'pitch-turf';
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(p.cx, 0.02, p.cz);
    mesh.receiveShadow = true;
    this.root.add(mesh);

    /**
     * 角旗。
     *
     * 旗杆用细圆柱（0.03m 半径、1.3m 高），旗面一小片橙色 quad ——
     * 橙色是刻意选的：草皮与天空都是绿/蓝，角标需要跳出同色系才看得见。
     */
    const poleGeo = this.track(new THREE.CylinderGeometry(0.03, 0.04, 1.3, 6));
    const poleMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0xe8e8e2, roughness: 0.7, metalness: 0 }),
    );
    const flagGeo = this.track(new THREE.PlaneGeometry(0.34, 0.24));
    const flagMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xe8762a,
        roughness: 0.8,
        metalness: 0,
        side: THREE.DoubleSide,
      }),
    );

    /// 角旗插在画出来的边线交点上（白线内缩 lineInset）
    const hx = p.length / 2 - p.lineInset;
    const hz = p.width / 2 - p.lineInset;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const fx = p.cx + sx * hx;
      const fz = p.cz + sz * hz;
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(fx, 0.65, fz);
      pole.castShadow = true;
      this.root.add(pole);
      const flag = new THREE.Mesh(flagGeo, flagMat);
      flag.position.set(fx + sx * 0.18, 1.15, fz);
      flag.rotation.y = sx > 0 ? 0 : Math.PI;
      this.root.add(flag);
    }
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.root.clear();
  }
}
