/**
 * 天气轮换器校验（纯逻辑）。
 *
 * 直接 import 产品代码里的 StageCycler —— 不为测试重写一遍计时逻辑。
 * 所有断言都基于"模拟若干帧后状态应该是什么"，而不是读内部字段猜测。
 */
import {
  StageCycler,
  WEATHER_CYCLE,
  WEATHER_CYCLE_TOTAL,
} from '../src/game/runtime/weather/weatherCycler.ts';
import { WEATHER_PRESETS, DEFAULT_WEATHER } from '../src/game/infrastructure/data/weatherPresets.ts';

let fail = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? '：' + detail : ''}`);
};

console.log('=== 天气轮换器校验 ===');
console.log(`轮换表 ${WEATHER_CYCLE.length} 档，一圈 ${WEATHER_CYCLE_TOTAL}s`);
console.log(
  WEATHER_CYCLE.map((s) => `${s.key}(${s.dwell}s)`).join(' → '),
);

// 1. 每一档都必须是真实存在的预设（防止改名后轮换表指向空的槽）
const unknown = WEATHER_CYCLE.filter((s) => !WEATHER_PRESETS[s.key]);
check('轮换表所有档位都存在于 WEATHER_PRESETS', unknown.length === 0, unknown.map((s) => s.key).join(' '));

// 2. 默认档必须在轮换表里，否则一进游戏就先"跳"一下
check(
  '默认档在轮换表内',
  WEATHER_CYCLE.some((s) => s.key === DEFAULT_WEATHER),
  DEFAULT_WEATHER,
);

// 3. 轮换表覆盖全部预设（每一档都应该有机会出现，不能白做）
const missing = Object.keys(WEATHER_PRESETS).filter((k) => !WEATHER_CYCLE.some((s) => s.key === k));
check('轮换表覆盖全部预设', missing.length === 0, missing.join(' '));

// 4. 相邻两档不能重复（连切两次同一档 = 白切，还会重置过渡进度）
const dupAdj = WEATHER_CYCLE.filter((s, i) => {
  const prev = WEATHER_CYCLE[(i - 1 + WEATHER_CYCLE.length) % WEATHER_CYCLE.length];
  return prev.key === s.key;
});
check('相邻档位不重复（含首尾循环）', dupAdj.length === 0, dupAdj.map((s) => s.key).join(' '));

// 5. dwell 必须为正，否则会一帧内死循环切换
check('dwell 全为正数', WEATHER_CYCLE.every((s) => s.dwell > 0));

// 6. 起始档正确
const c0 = new StageCycler(WEATHER_CYCLE, 'drizzle');
check('指定起始档', c0.currentKey === 'drizzle', c0.currentKey);

// 7. 未知起始档不崩，退回第一档
const cUnknown = new StageCycler(WEATHER_CYCLE, 'no_such_weather');
check('未知起始档退回第一档', cUnknown.currentKey === WEATHER_CYCLE[0].key, cUnknown.currentKey);

// 8. 未到 dwell 不切换
const c1 = new StageCycler(WEATHER_CYCLE, 'overcast');
let switched = null;
for (let i = 0; i < 100; i++) switched = switched ?? c1.tick(0.1); // 累计 10s < 50s
check('未到停留时长不切换', switched === null);
check('未到时长时 remaining 递减', Math.abs(c1.remaining - (WEATHER_CYCLE[0].dwell - 10)) < 1e-6, c1.remaining.toFixed(2));

// 9. 到点切换到下一档，且只切一次
const c2 = new StageCycler(WEATHER_CYCLE, 'overcast');
let first = null;
let n = 0;
for (let i = 0; i < 600; i++) {
  // 60s @0.1
  const r = c2.tick(0.1);
  if (r) {
    n++;
    first = first ?? r;
  }
}
check('到点切换到下一档', first === 'downpour', String(first));
check('60s 内只切换一次', n === 1, String(n));

// 10. 帧率无关性：同样的总时长，不同 dt 切到同一档、同一时刻
const simulate = (dt: number, seconds: number) => {
  const c = new StageCycler(WEATHER_CYCLE, 'overcast');
  const total = Math.round(seconds / dt);
  for (let i = 0; i < total; i++) c.tick(dt);
  return { key: c.currentKey, switches: c.switchCount, elapsed: WEATHER_CYCLE_TOTAL - c.remaining };
};
const r30 = simulate(1 / 30, 200);
const r60 = simulate(1 / 60, 200);
const r144 = simulate(1 / 144, 200);
check(
  '帧率无关：30/60/144Hz 200s 后档位一致',
  r30.key === r60.key && r60.key === r144.key,
  `${r30.key} / ${r60.key} / ${r144.key}`,
);
check(
  '帧率无关：切换次数一致',
  r30.switches === r60.switches && r60.switches === r144.switches,
  `${r30.switches} / ${r60.switches} / ${r144.switches}`,
);

// 11. 一圈后回到原点：切换序列必须严格等于轮换表依次循环（含末档回绕首档）
const cFull = new StageCycler(WEATHER_CYCLE, 'overcast');
let keys = [];
for (let i = 0; i < Math.ceil((WEATHER_CYCLE_TOTAL + 1) / 0.05); i++) {
  const r = cFull.tick(0.05);
  if (r) keys.push(r);
}
/**
 * 模拟 WEATHER_CYCLE_TOTAL + 1 秒，会完整走完一圈并跨回起始档，
 * 所以切换次数 = 档位数（不是档位数 - 1）：
 *   overcast→downpour→stormBreak→drizzle→clear→overcast  = 5 次
 * 期望序列 = 轮换表从第 1 档开始各取一次，末尾追加起始档。
 */
const expectSeq = [...WEATHER_CYCLE.slice(1).map((s) => s.key), WEATHER_CYCLE[0].key];
check(
  '一圈切换序列严格等于轮换表循环',
  keys.length === expectSeq.length && keys.every((k, i) => k === expectSeq[i]),
  keys.join(' → '),
);

// 12. 巨大 dt（切后台很久回来）：单帧只发一次切换，且余数被清零
const cJump = new StageCycler(WEATHER_CYCLE, 'overcast');
const jumpKey = cJump.tick(WEATHER_CYCLE_TOTAL * 3);
check('巨大 dt 单帧只切换到下一档', jumpKey === 'downpour', String(jumpKey));
check(
  '巨大 dt 后余数清零（remaining = 整档，不会立刻再切）',
  Math.abs(cJump.remaining - cJump.dwell) < 1e-9,
  `${cJump.remaining}/${cJump.dwell}`,
);

// 13. dt = 0 / 负数 / NaN 不推进（暂停时调用不应推进天气）
const cPause = new StageCycler(WEATHER_CYCLE, 'overcast');
const before = cPause.remaining;
cPause.tick(0);
cPause.tick(-5);
cPause.tick(NaN);
check('dt<=0 或 NaN 不推进计时', Math.abs(cPause.remaining - before) < 1e-9, cPause.remaining.toFixed(2));

// 14. reset 归零计时
const cReset = new StageCycler(WEATHER_CYCLE, 'overcast');
for (let i = 0; i < 100; i++) cReset.tick(0.1);
cReset.reset();
check('reset 后 remaining 回到整档', Math.abs(cReset.remaining - cReset.dwell) < 1e-9, cReset.remaining.toString());

// 15. nextKey 与循环一致
const cNext = new StageCycler(WEATHER_CYCLE, WEATHER_CYCLE[WEATHER_CYCLE.length - 1].key);
check('末档的下一档回绕到首档', cNext.nextKey === WEATHER_CYCLE[0].key, cNext.nextKey);

console.log('');
console.log(fail === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${fail} 项)`);
process.exit(fail === 0 ? 0 : 1);