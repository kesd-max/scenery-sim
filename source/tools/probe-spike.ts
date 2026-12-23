/**
 * 物理尖峰定位（开发工具）。
 * 找出 movePlayer 耗时 > 1ms 的帧，看它们是否周期性出现（GC）还是随机（调度）。
 */
import { PhysicsWorld } from '../src/game/infrastructure/physics/PhysicsWorld';
import { PlayerMotor } from '../src/game/gameplay/player/PlayerMotor';

async function main() {
  const pw = await PhysicsWorld.create();
  const motor = new PlayerMotor(pw);
  const dt = 1 / 160;
  const intent = { dirX: 0, dirZ: -1, wantJump: false, sprint: true };
  for (let i = 0; i < 500; i++) motor.update(dt, intent);

  const N = 5000;
  const times: number[] = [];
  for (let i = 0; i < N; i++) {
    const t0 = performance.now();
    motor.update(dt, intent);
    times.push(performance.now() - t0);
  }
  const spikes = times
    .map((t, i) => ({ i, t }))
    .filter((x) => x.t > 1)
    .sort((a, b) => b.t - a.t);
  console.log(`共 ${N} 帧，超过 1ms 的有 ${spikes.length} 帧（${((spikes.length / N) * 100).toFixed(2)}%）`);
  console.log('最慢 10 帧（帧号, 耗时ms）：');
  for (const s of spikes.slice(0, 10)) {
    console.log(`  第 ${s.i} 帧  ${s.t.toFixed(3)} ms`);
  }
  if (spikes.length > 1) {
    const gaps = [];
    for (let k = 1; k < Math.min(spikes.length, 30); k++) gaps.push(spikes[k - 1].i - spikes[k].i);
    console.log(`前若干尖峰间隔（帧）：${gaps.join(', ')}`);
    const avg = gaps.reduce((a, b) => a + b, 0) / (gaps.length || 1);
    console.log(`平均间隔 ${avg.toFixed(0)} 帧 ≈ ${(avg / 160).toFixed(2)} 秒（若稳定则疑似 GC/周期性调度）`);
  }
  pw.dispose();
}
main().catch(e => { console.error(e); process.exit(1); });
