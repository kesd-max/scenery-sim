/**
 * 上台阶失败定位（开发工具）。
 * 对比：贴地时 desiredY=0 vs 保留微小负值，autostep 是否还能工作。
 */
import RAPIER from '@dimforge/rapier3d-compat';

async function tryStep(label: string, groundedDy: number, autostepMinWidth: number) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -19.6, z: 0 });
  world.timestep = 1 / 120;
  const g = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -5, 0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(60, 5, 60).setFriction(0.9), g);
  // 台阶：顶面 y=0.3
  const sb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0.15, -2));
  world.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.15, 3), sb);

  const c = world.createCharacterController(0.02);
  c.setUp({ x: 0, y: 1, z: 0 });
  c.enableSnapToGround(0.3);
  c.setSlideEnabled(true);
  c.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
  c.setMinSlopeSlideAngle((35 * Math.PI) / 180);
  c.enableAutostep(0.45, autostepMinWidth, true);
  c.setCharacterMass(80);

  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.87, 2));
  const col = world.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.3), body);

  const dt = 1 / 160;
  let vy = 0, grounded = true;
  let prevZ = 2;
  let stuckFrame = -1;
  for (let i = 0; i < 220; i++) {
    if (grounded && vy <= 0) vy = 0; else { vy -= 19.6 * dt; if (vy < -50) vy = -50; }
    const desiredY = grounded && vy <= 0 ? groundedDy : vy * dt;
    c.computeColliderMovement(col, { x: 0, y: desiredY, z: -4.4 * dt });
    const m = c.computedMovement();
    grounded = c.computedGrounded();
    if (grounded && vy < 0) vy = 0;
    const p = body.translation();
    body.setNextKinematicTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z });
    world.step();
    const a = body.translation();
    const dz = Math.abs(a.z - prevZ);
    if (stuckFrame < 0 && dz < 1e-6 && i > 20) stuckFrame = i;
    prevZ = a.z;
  }
  const end = body.translation();
  console.log(`${label.padEnd(34)} 终点 z=${end.z.toFixed(3)} y=${end.y.toFixed(3)}  首次卡住帧=${stuckFrame}`);
  world.removeCharacterController(c);
  world.free();
}

async function main() {
  console.log('台阶顶面 y=0.3（角色站上去后胶囊中心应为 0.3+0.85=1.15）\n');
  await tryStep('贴地 dy=0（当前修复）', 0, 0.2);
  await tryStep('贴地 dy=-0.0005', -0.0005, 0.2);
  await tryStep('贴地 dy=-0.002', -0.002, 0.2);
  await tryStep('贴地 dy=0 + minWidth 0.1', 0, 0.1);
  await tryStep('贴地 dy=0 + minWidth 0.05', 0, 0.05);
  await tryStep('贴地 dy=-0.002 + minW 0.1', -0.002, 0.1);
}
main().catch(e => { console.error(e); process.exit(1); });
