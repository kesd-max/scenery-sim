/**
 * 卡顿终测台（开发工具，不打包进游戏）。
 *
 * 关键教训：测试路径必须无遮挡。levelLayout 里 barrier(0, 18, 90) 正好挡在
 * 出生点(0,30)向 -Z 的正前方，早期诊断因此误判为"零位移帧=卡顿"，
 * 实际是玩家撞墙停住了。
 *
 * 本工具在空旷的东南角（x≈30..34 之间来回）测试，确保全程无碰撞体，
 * 再叠加障碍物场景做对照。
 *
 * 运行：
 *   npx esbuild tools/stutter-lab.ts --bundle --platform=node --format=esm \
 *     --outfile=tools/.stutter-lab.mjs && node tools/.stutter-lab.mjs
 */
import { PhysicsWorld } from '../src/game/infrastructure/physics/PhysicsWorld';
import { PlayerMotor } from '../src/game/gameplay/player/PlayerMotor';
import { PlayerController } from '../src/game/gameplay/player/PlayerController';

function makeCam(forward: { x: number; z: number }) {
  const position = { x: 0, y: 0, z: 0 };
  return {
    camera: { position },
    forward,
    applyLook() {},
    update() {},
    setPosition(x: number, y: number, z: number) {
      position.x = x;
      position.y = y;
      position.z = z;
    },
  };
}

function makeInput(dir: { x: number; z: number }, sprint: boolean) {
  return {
    consumeLookDelta: () => ({ x: 0, y: 0 }),
    moveAxes: () => ({ x: 0, z: -1 }),
    jumpPressed: () => false,
    /// PlayerController 每帧会消费 E / 空格边沿事件（梯子吸附键），mock 必须提供
    consumeUse: () => false,
    consumeJumpEdge: () => false,
    sprintHeld: () => sprint,
  };
}

interface Res {
  moves: number[];
  mean: number;
  sd: number;
  zeros: number;
  maxDev: number;
}

/**
 * 在指定起点/朝向上跑 frames 帧，返回逐帧水平位移统计。
 * 位移用「相对期望路径的偏离」度量：只要每帧位移恒等于 speed*dt 就算平滑。
 */
async function runCase(
  name: string,
  spawn: { x: number; z: number },
  forward: { x: number; z: number },
  deltas: number[],
  frames: number,
  sprint: boolean,
): Promise<Res> {
  const pw = await PhysicsWorld.create();
  const motor = new PlayerMotor(pw);
  const cam = makeCam(forward);
  const input = makeInput(forward, sprint);
  const pc = new PlayerController(input as never, cam as never, motor);
  pc.reset();
  pw.resetPlayer();
  // 直接改刚体位置到空旷起点
  const body = (pw as unknown as { playerBody: { setTranslation(t: { x: number; y: number; z: number }, w: boolean): void } }).playerBody;
  body.setTranslation({ x: spawn.x, y: 0.85, z: spawn.z }, true);
  cam.setPosition(spawn.x, 1.85, spawn.z);

  // 落地稳定（用名义 dt）
  const warm = 1 / 160;
  let now = 0;
  for (let i = 0; i < 240; i++) {
    now += warm * 1000;
    pc.update(warm, now);
  }

  const speed = sprint ? 7.0 : 4.4;
  const moves: number[] = [];
  let prevX = cam.camera.position.x;
  let prevZ = cam.camera.position.z;
  let zeros = 0;
  let maxDev = 0;

  for (let i = 0; i < frames; i++) {
    const dt = deltas[i % deltas.length];
    now += dt * 1000;
    pc.update(dt, now);
    const x = cam.camera.position.x;
    const z = cam.camera.position.z;
    const d = Math.hypot(x - prevX, z - prevZ);
    moves.push(d);
    if (d < 1e-6) zeros++;
    const dev = Math.abs(d - speed * dt);
    if (dev > maxDev) maxDev = dev;
    prevX = x;
    prevZ = z;
  }

  pw.dispose();

  const mean = moves.reduce((a, b) => a + b, 0) / moves.length;
  const sd = Math.sqrt(moves.reduce((a, b) => a + (b - mean) ** 2, 0) / moves.length);
  return { moves, mean, sd, zeros, maxDev };
}

function report(name: string, r: Res, speed: number, dt: number) {
  const ideal = speed * dt;
  console.log(`\n=== ${name} ===`);
  console.log(`理想每帧位移 ${ideal.toFixed(6)} m`);
  console.log(`实测 均值 ${r.mean.toFixed(6)}  sd ${r.sd.toFixed(6)}`);
  console.log(`零位移帧 ${r.zeros}  最大单帧偏差 ${r.maxDev.toFixed(6)} m (${((r.maxDev / ideal) * 100).toFixed(1)}%)`);
  const verdict =
    r.zeros === 0 && r.maxDev < ideal * 0.05
      ? 'PASS 平滑'
      : r.zeros > 0
        ? 'FAIL 存在冻结帧'
        : 'FAIL 位移波动过大';
  console.log(`判定: ${verdict}`);
}

async function main() {
  const base160 = 1 / 160;

  /**
   * 空旷路径：(0,30) 向 -Z（北）走 30m。
   *
   * 曾用 (30,30) 向 -X —— 那时场地没树，确实空旷。加了植被之后，
   * 那条路上 3.4m 处就有棵阔叶树（横向偏 0.65m，树冠半径 1.54m），
   * 冲刺时撞树 → 位移波动 24%，测试报"位移波动过大"，
   * 但真正坏的是**测试基线**，不是移动逻辑。
   *
   * 选 (0,30) 向北的理由：这是出生通道，levelLayout 里有硬约束
   * `|x| < 6 && z ∈ (6,33)` 不许长树，30m 全程树冠净空 6.05m。
   * 它是全场地最可靠的空旷走廊，且不会随撒点种子变化而失效。
   * （verify-empty-path.mjs 可复查：改布局后跑一次，确认净空仍 > 2.5m）
   */
  const empty = { x: 0, z: 30 };
  const fwdNorth = { x: 0, z: -1 };

  // A: 理想 160Hz 空旷
  const a = await runCase('A', empty, fwdNorth, [base160], 300, true);
  report('A 空旷 160Hz 恒定 delta（冲刺）', a, 7.0, base160);

  // B: 真实抖动 ±1ms
  let seed = 12345;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const jitter = Array.from({ length: 60 }, () => base160 + (rand() - 0.5) * 0.002);
  const jitterMean = jitter.reduce((x, y) => x + y, 0) / jitter.length;
  const b = await runCase('B', empty, fwdNorth, jitter, 300, true);
  report(`B 空旷 160Hz 抖动 ±1ms（均值 dt=${jitterMean.toFixed(6)}）`, b, 7.0, jitterMean);

  // C: 144Hz
  const c = await runCase('C', empty, fwdNorth, [1 / 144], 300, true);
  report('C 空旷 144Hz', c, 7.0, 1 / 144);

  // D: 60Hz
  const d = await runCase('D', empty, fwdNorth, [1 / 60], 300, true);
  report('D 空旷 60Hz', d, 7.0, 1 / 60);

  // E: 步行速度
  const e = await runCase('E', empty, fwdNorth, [base160], 300, false);
  report('E 空旷 160Hz 步行', e, 4.4, base160);
}

main().catch((err) => {
  console.error('诊断失败:', err);
  process.exit(1);
});