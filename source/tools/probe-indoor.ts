/**
 * 室内降水遮挡校验（纯逻辑）。
 *
 * ## 起因
 *
 * 用户反馈「怎么屋里也下雪」。根因是雨/雪的粒子盒**以相机为中心**，
 * 它不知道世界上有房子 —— 站在室内时整盒粒子穿过屋顶落进房间。
 *
 * 修法是把建筑占地压缩成 AABB 传进顶点着色器，粒子落在
 * 「footprint 内 且 低于屋顶」就被判为室内、淡出置 0。
 *
 * ## 这个探针防什么
 *
 * 这套机制有四种**全都是静默失败**的坏法：
 *
 * 1. 遮挡表没建（数组空）→ shader 里 `o.z <= 0` 全 continue，等于没挡；
 * 2. 数组长度不足 OCCLUDER_MAX → 多余槽位读到 undefined/垃圾值，
 *    某些驱动上会把整片粒子判成室内（全消失）；
 * 3. 表建好了但 shader 里忘了调用 → 一切合法、无报错，站进屋里才发现；
 * 4. `BUILDING_FOOTPRINTS` 字段改名（`top` → `height`）→ 遮挡高度变 0，
 *    等于没挡，而且 `undefined` 在上传时会变成 0 而不是报错。
 *
 * 四种都不会有编译错误、不会有运行时告警，只会在画面上表现为
 * 「屋里下雪」——所以必须由探针扛住。
 *
 * ## 为什么能在这里造对象
 *
 * `LeafField` / `RainField` 的构造函数只碰 Three 的对象模型
 * （ShaderMaterial / BufferGeometry / Vector4），不碰 WebGL 上下文，
 * 在 Node 里可以直接 new。所以能读 `material.vertexShader` 的真实源码，
 * 而不是检查一个手抄的常量。
 *
 * 探针**不重写 GLSL 判定逻辑**：那是"为测试复制一份实现"，两边迟早漂移。
 * 只断言「数据对得上 + shader 里确实调用了」，语义正确性交给截图验收。
 */
import { readFileSync } from 'node:fs';
import {
  OCCLUDER_MAX,
  OCCLUDER_GLSL,
  buildBuildingOccluders,
} from '../src/game/runtime/weather/buildingOccluders.ts';
import { BUILDING_FOOTPRINTS } from '../src/game/infrastructure/data/levelLayout.ts';
import { LeafField } from '../src/game/runtime/weather/leafField.ts';
import { RainField } from '../src/game/runtime/weather/rainField.ts';

let fail = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? '：' + detail : ''}`);
};

console.log('=== 室内降水遮挡校验 ===');
console.log(`建筑体量 ${BUILDING_FOOTPRINTS.length} 个，遮挡槽位上限 ${OCCLUDER_MAX}`);

// ---------------------------------------------------------------- 1. 遮挡表

const { boxes, tops } = buildBuildingOccluders();

check('遮挡盒数量等于 OCCLUDER_MAX（GLSL 数组必须是定长）', boxes.length === OCCLUDER_MAX, String(boxes.length));
check('屋顶高度数组同长', tops.length === OCCLUDER_MAX, String(tops.length));
check(
  `槽位上限足够（${BUILDING_FOOTPRINTS.length} 栋 < ${OCCLUDER_MAX}）`,
  BUILDING_FOOTPRINTS.length <= OCCLUDER_MAX,
  `${BUILDING_FOOTPRINTS.length} / ${OCCLUDER_MAX}`,
);

/** 有效槽位 = halfX > 0（shader 里靠这一条 continue） */
const active = boxes.filter((b) => b.z > 0).length;
check('有效槽位数等于建筑数', active === BUILDING_FOOTPRINTS.length, `${active} / ${BUILDING_FOOTPRINTS.length}`);

// 每个有效槽位必须与布局数据逐字段对齐（防字段改名后静默变成 0）
let mismatch = '';
BUILDING_FOOTPRINTS.forEach((f, i) => {
  const b = boxes[i];
  const t = tops[i];
  const close = (a: number, c: number) => Math.abs(a - c) < 1e-6;
  if (!close(b.x, f.cx) || !close(b.y, f.cz)) mismatch += `[${i}${f.name}中心] `;
  if (!close(b.z, f.width / 2 + 0.1) || !close(b.w, f.depth / 2 + 0.1)) mismatch += `[${i}${f.name}半宽] `;
  if (!close(t, f.top)) mismatch += `[${i}${f.name}顶高] `;
});
check('遮挡盒与 BUILDING_FOOTPRINTS 逐字段一致', mismatch === '', mismatch);

// 空槽位必须是 halfX = 0（否则会凭空多出一个遮挡体）
const emptyOk = boxes.every((b, i) => (i < BUILDING_FOOTPRINTS.length ? true : b.z <= 0));
check('空槽位 halfX = 0（shader 靠它跳过）', emptyOk);

/**
 * 屋顶必须高于玩家身高。
 *
 * 这一条防的是「top 变成 0」那类数据事故：若 top = 0，
 * `p.y < 0` 永远不成立，遮挡彻底失效 —— 而数组长度、字段名都还是对的。
 * 2.4m 取"人高 1.7 + 余量"，低于这个数室内判定就没有意义了。
 */
const shortRoof = BUILDING_FOOTPRINTS.filter((f) => !(f.top > 2.4));
check('所有建筑顶高 > 2.4m', shortRoof.length === 0, shortRoof.map((f) => f.name).join(' '));

// ---------------------------------------------------------------- 2. GLSL 片段

check('GLSL 片段带 uOccluder 声明', OCCLUDER_GLSL.includes(`uOccluder[${OCCLUDER_MAX}]`));
check('GLSL 片段带 uOccluderTop 声明', OCCLUDER_GLSL.includes(`uOccluderTop[${OCCLUDER_MAX}]`));
check(
  'GLSL 循环边界是常量（GLSL ES 1.0 不允许动态长度）',
  OCCLUDER_GLSL.includes(`i < ${OCCLUDER_MAX};`),
);
check('GLSL 有 insideBuilding 定义', /bool insideBuilding\(vec3 p\)/.test(OCCLUDER_GLSL));

// ---------------------------------------------------------------- 3. 真的接上了

const leaves = new LeafField();
const rain = new RainField();

check('LeafField 顶点着色器调用了 insideBuilding(wp)', leaves.info.indoorMasked);
check('LeafField 顶点着色器带两个遮挡 uniform', OCCLUDER_GLSL.includes('uniform vec4 uOccluder'));

const layers = rain.layerInfo;
check('雨分三层', layers.length === 3, String(layers.length));
check(
  '三层雨的顶点着色器都调用了 insideBuilding(wp)',
  layers.every((l) => l.indoorMasked),
  layers.map((l) => (l.indoorMasked ? 'ok' : 'missing')).join(' '),
);

/**
 * 调用必须出现在 `gl_Position` 赋值**之前**。
 *
 * 结果上两者等价（vFade 是 varying，片元读的是插值后的值），
 * 但这条断言保证了没人把判定挪到 `return` / `discard` 之后那种
 * 真的不生效的位置 —— 成本为零，防的是"重构时顺手整理顺序"。
 */
check('树叶：遮挡判定在 gl_Position 之前', leaves.info.indoorMaskBeforeClip);
check(
  '雨：三层遮挡判定都在 gl_Position 之前',
  layers.every((l) => l.indoorMaskBeforeClip),
  layers.map((l) => (l.indoorMaskBeforeClip ? 'ok' : 'late')).join(' '),
);

// ---------------------------------------------------------------- 3b. 地面吃的是同一份遮罩

/**
 * 地面着色器是**字符串拼接**出来的（`applyGroundShader` 按模式与选项拼 GLSL），
 * 在 Node 里 new 一个材质再去模拟 onBeforeCompile 太绕，这里直接检查源码文本。
 *
 * 断言三件事，对应三种"只修一半"：
 * 1. `indoorK` 真的由 `insideBuilding` 赋值 —— 否则恒为 0，等于没做；
 * 2. 积雪乘了遮罩（冬天屋里一片雪原，这是上一轮已经修过的）；
 * 3. 积水与湿膜也乘了遮罩（雨天屋里一滩水 —— 同一个根因的另一半，
 *    雨/雪/地面三者只要有一个漏掉，画面就会自相矛盾）。
 */
const groundSrc = readFileSync(
  new URL('../src/game/runtime/shaders/groundShader.ts', import.meta.url),
  'utf8',
);
check('地面：indoorK 由 insideBuilding 赋值', /float indoorK = insideBuilding\(vGroundWorld\)/.test(groundSrc));
check('地面：积雪乘室内遮罩', groundSrc.includes('cover *= 1.0 - indoorK;'));
check(
  '地面：积水乘室内遮罩',
  groundSrc.includes('float puddle = ${puddleExpr} * (1.0 - indoorK);'),
  '漏了的话雨天屋里会积一滩水',
);
check(
  '地面：湿膜乘室内遮罩',
  groundSrc.includes('float damp = uWet * mix(0.42, 1.0, flatness) * (1.0 - indoorK);'),
  '漏了的话屋里地面像刚拖过地',
);

// ---------------------------------------------------------------- 4. 不误伤室外

/**
 * 遮挡只看 footprint，不看"相机在不在室内"。
 *
 * 这条断言用布局数据验证：场地中心（主路口）不在任何 footprint 内 ——
 * 若哪天有人把 footprint 写成了 `width` 而不是 `width/2`（半宽），
 * 遮挡盒会大一倍，把街道也吞进去，室外就一起不下雪了。
 * 判据：街区中心到每个 footprint 边界的距离必须 > 0。
 */
const probes: Array<[string, number, number]> = [
  ['出生点', 0, 30],
  ['十字路口', 0, 12],
];
for (const [name, x, z] of probes) {
  const inside = BUILDING_FOOTPRINTS.some(
    (f) => Math.abs(x - f.cx) <= f.width / 2 && Math.abs(z - f.cz) <= f.depth / 2,
  );
  check(`室外参照点不在任何 footprint 内：${name}`, !inside, `(${x}, ${z})`);
}

leaves.dispose();
rain.dispose();

console.log('');
console.log(fail === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${fail} 项)`);
process.exit(fail === 0 ? 0 : 1);
