/**
 * 物理调用开销测量（开发工具）。
 * 测量 160Hz 下每帧 movePlayer 的耗时，确认 world.step() 调用频率是否可接受。
 * 若单帧耗时 > 1ms，说明 world.step() 是 CPU 尖峰来源（用户"卡顿"的另一嫌疑）。
 */
import { PhysicsWorld } from '../src/game/infrastructure/physics/PhysicsWorld';
import { PlayerMotor } from '../src/game/gameplay/player/PlayerMotor';

async function main() {
  const pw = await PhysicsWorld.create();
  const motor = new PlayerMotor(pw);
  const dt = 1 / 160;
  const intent = { dirX: 0, dirZ: -1, wantJump: false, sprint: true };

  // 预热
  for (let i = 0; i < 500; i++) motor.update(dt, intent);

  const N = 3000;
  const times: number[] = [];
  for (let i = 0; i < N; i++) {
    const t0 = performance.now();
    motor.update(dt, intent);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const mean = times.reduce((a, b) => a + b, 0) / N;
  const p50 = times[Math.floor(N * 0.5)];
  const p95 = times[Math.floor(N * 0.95)];
  const p99 = times[Math.floor(N * 0.99)];
  const max = times[N - 1];
  console.log('=== 每帧 movePlayer 耗时（160Hz，含 world.step）===');
  console.log(`均值 ${mean.toFixed(4)} ms  p50 ${p50.toFixed(4)}  p95 ${p95.toFixed(4)}  p99 ${p99.toFixed(4)}  max ${max.toFixed(4)}`);
  console.log(`帧预算 6.25ms 下占用 ${((mean / 6.25) * 100).toFixed(2)}%`);
  pw.dispose();
}
main().catch(e => { console.error(e); process.exit(1); });
