/**
 * 多子步一致性验证（开发工具）。
 * 校验：60Hz（2 子步）与 160Hz（1 子步）走完同样距离，位移应一致。
 * 若后者偏短，说明多子步有累积损失。
 */
import { PhysicsWorld } from '../src/game/infrastructure/physics/PhysicsWorld';
import { PlayerMotor } from '../src/game/gameplay/player/PlayerMotor';
import { PlayerController } from '../src/game/gameplay/player/PlayerController';

async function runDist(hz: number, seconds: number) {
  const pw = await PhysicsWorld.create();
  const motor = new PlayerMotor(pw);
  const position = { x: 0, y: 0, z: 0 };
  const cam = {
    camera: { position },
    forward: { x: -1, z: 0 },
    applyLook() {},
    update() {},
    setPosition(x: number, y: number, z: number) { position.x = x; position.y = y; position.z = z; },
  };
  const input = {
    consumeLookDelta: () => ({ x: 0, y: 0 }),
    moveAxes: () => ({ x: 0, z: -1 }),
    jumpPressed: () => false,
    /// PlayerController 每帧会消费 E / 空格边沿事件（梯子吸附键），mock 必须提供
    consumeUse: () => false,
    consumeJumpEdge: () => false,
    sprintHeld: () => true,
  };
  const pc = new PlayerController(input as never, cam as never, motor);
  pc.reset();
  const body = (pw as unknown as { playerBody: { setTranslation(t: unknown, w: boolean): void } }).playerBody;
  /**
   * 起点 (34,44)：生活楼与哨塔以东的自由街道段，向 -X 冲刺 14m
   * 全程房区平地、无掩体。**旧起点 (30,30) 现在正落在哨塔(30,32)
   * 楼体里** —— 玩家一帧都没动，报"误差 -100%"，坏的是基线不是移动
   * 逻辑（同当年 stutter 基线长出树的教训）。
   */
  body.setTranslation({ x: 34, y: 0.87, z: 44 }, true);
  cam.setPosition(34, 1.87, 44);

  const dt = 1 / hz;
  // 落地
  for (let i = 0; i < Math.round(hz * 1.5); i++) pc.update(dt, i * dt * 1000);
  const startX = position.x;
  const frames = Math.round(hz * seconds);
  for (let i = 0; i < frames; i++) pc.update(dt, (i + hz * 2) * dt * 1000);
  const dist = Math.abs(position.x - startX);
  pw.dispose();
  return dist;
}

async function main() {
  const seconds = 2;
  const speed = 7.0;
  const expected = speed * seconds;
  console.log(`理论距离 ${expected.toFixed(3)} m（2 秒 × 7 m/s）\n`);
  for (const hz of [60, 75, 90, 120, 144, 160, 165, 240]) {
    const d = await runDist(hz, seconds);
    const err = ((d - expected) / expected) * 100;
    console.log(`${String(hz).padStart(3)}Hz  实际 ${d.toFixed(3)}m  误差 ${err >= 0 ? '+' : ''}${err.toFixed(2)}%  ${Math.abs(err) < 2 ? 'PASS' : 'FAIL'}`);
  }
}
main().catch(e => { console.error(e); process.exit(1); });
