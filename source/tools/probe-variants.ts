/**
 * 控制器参数寻优（开发工具）。
 *
 * 背景：平地前进时出现周期性「水平位移归零」帧。已确认：
 *   - 碰撞法线误报已修（地面斜法线被当成墙）
 *   - 残余原因是贴地时仍施加重力位移，与 snapToGround 互相拉扯，
 *     角色在 y 上微弱振荡（movedY 在 -0.00077 / +0.0001 间跳），
 *     接触状态模糊 → 控制器周期性把水平位移吃成 0。
 *
 * 本工具遍历若干配置组合，用「零位移帧数」量化优劣，选出最优参数。
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { GROUPS_MOVEMENT_QUERY, GROUPS_PLAYER, GROUPS_WORLD } from '../src/game/infrastructure/physics/CollisionLayers';

interface Variant {
  name: string;
  offset: number;
  snap?: number;
  autostep: boolean;
  /** 贴地时是否仍施加"重力下沉"位移 */
  gravityWhenGrounded: boolean;
  /** 贴地时若不下沉，施加的微量下压（保持接触），0 = 完全不下压 */
  stickDown: number;
}

const VARIANTS: Variant[] = [
  { name: '当前实现（重力+snap0.3+autostep）', offset: 0.02, snap: 0.3, autostep: true, gravityWhenGrounded: true, stickDown: 0 },
  { name: '贴地不加重力', offset: 0.02, snap: 0.3, autostep: true, gravityWhenGrounded: false, stickDown: 0 },
  { name: '贴地微量下压 0.005', offset: 0.02, snap: 0.3, autostep: true, gravityWhenGrounded: false, stickDown: 0.005 },
  { name: '贴地微量下压 0.02', offset: 0.02, snap: 0.3, autostep: true, gravityWhenGrounded: false, stickDown: 0.02 },
  { name: '贴地不加重力+snap0.1', offset: 0.02, snap: 0.1, autostep: true, gravityWhenGrounded: false, stickDown: 0.005 },
  { name: '贴地不加重力+无autostep', offset: 0.02, snap: 0.3, autostep: false, gravityWhenGrounded: false, stickDown: 0.005 },
  { name: '贴地不加重力+offset0.01', offset: 0.01, snap: 0.3, autostep: true, gravityWhenGrounded: false, stickDown: 0.005 },
  { name: '贴地不加重力+snap0.05', offset: 0.02, snap: 0.05, autostep: true, gravityWhenGrounded: false, stickDown: 0.005 },
];

async function runVariant(v: Variant) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -19.6, z: 0 });
  world.timestep = 1 / 120;

  const c = world.createCharacterController(v.offset);
  c.setUp({ x: 0, y: 1, z: 0 });
  if (v.snap !== undefined) c.enableSnapToGround(v.snap);
  c.setSlideEnabled(true);
  c.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
  c.setMinSlopeSlideAngle((35 * Math.PI) / 180);
  if (v.autostep) c.enableAutostep(0.45, 0.2, true);
  c.setCharacterMass(80);

  const g = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -5, 0));
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(60, 5, 60).setCollisionGroups(GROUPS_WORLD).setFriction(0.9),
    g,
  );

  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(30, 0.87, 30),
  );
  const col = world.createCollider(
    RAPIER.ColliderDesc.capsule(0.55, 0.3).setCollisionGroups(GROUPS_PLAYER),
    body,
  );

  const dt = 1 / 160;
  const speed = 7.0;
  let vy = 0;
  let grounded = false;
  const moves: number[] = [];
  let zeros = 0;
  let yDriftMin = Infinity;
  let yDriftMax = -Infinity;

  // 稳定落地
  for (let i = 0; i < 120; i++) {
    vy -= 19.6 * dt;
    c.computeColliderMovement(col, { x: 0, y: vy * dt, z: 0 }, undefined, GROUPS_MOVEMENT_QUERY);
    const m = c.computedMovement();
    grounded = c.computedGrounded();
    if (grounded && vy < 0) vy = 0;
    const p = body.translation();
    body.setNextKinematicTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z });
    world.step();
  }
  const yStart = body.translation().y;

  // 正式测试
  let prevX = body.translation().x;
  for (let i = 0; i < 400; i++) {
    // 垂直：贴地时按 variant 决定是否下沉
    let dy: number;
    if (grounded && !v.gravityWhenGrounded) {
      dy = -v.stickDown;
      vy = 0;
    } else {
      vy -= 19.6 * dt;
      dy = vy * dt;
    }

    c.computeColliderMovement(
      col,
      { x: -speed * dt, y: dy, z: 0 },
      undefined,
      GROUPS_MOVEMENT_QUERY,
    );
    const m = c.computedMovement();
    grounded = c.computedGrounded();
    if (grounded && vy < 0) vy = 0;

    const p = body.translation();
    body.setNextKinematicTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z });
    world.step();
    const after = body.translation();

    const d = Math.abs(after.x - prevX);
    prevX = after.x;
    moves.push(d);
    if (d < 1e-9) zeros++;
    const yd = after.y - yStart;
    if (yd < yDriftMin) yDriftMin = yd;
    if (yd > yDriftMax) yDriftMax = yd;
  }

  world.removeCharacterController(c);
  world.free();

  const ideal = speed * dt;
  const mean = moves.reduce((a, b) => a + b, 0) / moves.length;
  const sd = Math.sqrt(moves.reduce((a, b) => a + (b - mean) ** 2, 0) / moves.length);
  return { zeros, mean, sd, ideal, yDriftMin, yDriftMax };
}

async function main() {
  console.log('配置                                   零帧  \u5747\u503c/\u7406\u60f3     sd        y漂移范围');
  for (const v of VARIANTS) {
    const r = await runVariant(v);
    const ratio = (r.mean / r.ideal) * 100;
    console.log(
      `${v.name.padEnd(38)} ${String(r.zeros).padStart(3)}   ` +
        `${r.mean.toFixed(6)}/${r.ideal.toFixed(6)} (${ratio.toFixed(1)}%)  ` +
        `sd=${r.sd.toFixed(6)}  y=[${r.yDriftMin.toFixed(5)}, ${r.yDriftMax.toFixed(5)}]`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});