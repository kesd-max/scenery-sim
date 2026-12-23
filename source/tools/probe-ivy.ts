/**
 * 爬山虎结构校验（纯逻辑，不需要浏览器）。
 *
 * IvyField 只依赖 LEVEL_BOXES 与 Three 的 CPU 侧对象
 * （几何 / 材质 / DataTexture 都不碰 WebGL），所以可以在 Node 里
 * 直接构造一次 —— 与 probe-groundcover 同一原则：**测产品代码本身**，
 * 不在探针里重写一遍生成逻辑。
 *
 * 截图负责"像不像爬山虎"，这里负责"结构上有没有崩"：
 * 墙面识别是否退化、叶数是否被上限截断、冬季是否真的收起、
 * 叶片有没有飘到离墙半米开外。
 */
import * as THREE from 'three';
import { LEVEL_BOXES } from '../src/game/infrastructure/data/levelLayout.ts';
import { IvyField } from '../src/game/runtime/vegetation/ivyField.ts';

let fail = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) fail++;
  console.log(`${ok ? '  ok  ' : '  FAIL'}  ${name}${detail ? `：${detail}` : ''}`);
};

console.log('=== 爬山虎结构校验 ===');

const ivy = new IvyField();
const { faces, vines, leaves } = ivy.stats;
console.log(`可爬外墙面 ${faces} · 藤 ${vines} 条 · 叶 ${leaves} 片`);

check('外墙盒识别不为空（≥ 100 面）', faces >= 100, `${faces} 面`);
/**
 * 藤的"量级"与"每条藤真的挂了叶"。
 *
 * 原来写的是 `vines ≥ faces × 1.2`，那个系数是拍脑袋：`faces` 是
 * **收集到的全部外墙面**，而生成端还要过两道闸（约 25% 的面按哈希
 * 留白、门垛/窗间墙这类 < 1.2m 的窄段不爬），所以"每面墙的藤数"
 * 根本不是常数。改成两条各自说得清的断言：
 * - 藤的绝对量级在（全场几百条，不是只爬了一栋楼）；
 * - **平均每条藤 ≥ 18 片叶** —— 一条只有两三片叶的藤就是 bug
 *   （步长算错、藤高被 clamp 成 0 之类），这条才抓得住真问题。
 */
check('藤条数量级 ≥ 250 条', vines >= 250, `${vines} 条`);
check('平均每条藤 ≥ 18 片叶', leaves / vines >= 18, `${(leaves / vines).toFixed(1)} 片/条`);
/**
 * 叶数下限证明"真的爬上了墙"，上限证明**没有撞到 LEAF_CAP** ——
 * 一旦顶到 20000，说明有某栋楼的墙面被重复铺满（几何会开始吃预算），
 * 那种情况必须改生成规则而不是把 cap 调大。
 */
check('叶量在 3000 ~ 19500 之间（未触顶）', leaves >= 3000 && leaves < 19500, `${leaves} 片`);

/* ---- 几何合法性 ---- */
const mesh = ivy.root.children[0] as THREE.Mesh | undefined;
check('生成了单个网格（一次 draw call）', !!mesh && ivy.root.children.length === 1);

const walls = LEVEL_BOXES.filter((b) => b.kind === 'building' && b.variant === 'wall');
const pos = mesh?.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
const col = mesh?.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
const nrm = mesh?.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;

let badFinite = 0;
let farFromWall = 0;
if (pos && col && nrm) {
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) badFinite++;
    if (
      !Number.isFinite(col.getX(i)) || !Number.isFinite(nrm.getX(i))
    ) {
      badFinite++;
    }
    /// 叶片必须贴着某面墙：离最近墙盒（外扩 0.6m）不能为空
    let near = false;
    for (const b of walls) {
      if (
        Math.abs(x - b.x) <= b.hx + 0.6 &&
        Math.abs(y - b.y) <= b.hy + 0.6 &&
        Math.abs(z - b.z) <= b.hz + 0.6
      ) {
        near = true;
        break;
      }
    }
    if (!near) farFromWall++;
  }
}
check('顶点/法线/颜色全为有限数', badFinite === 0, `${badFinite} 个坏值`);
/**
 * "贴墙"是爬山虎的定义本身。飘到半空的表现通常是
 * 面的平面坐标算错（把盒心当成面）或外偏量叠加错了轴。
 */
check('所有叶片都在墙盒外扩 0.6m 内', farFromWall === 0, `${farFromWall} 个顶点悬空`);

/* ---- 冬季收起 ---- */
ivy.setSeason([1, 1, 1], 1);
const summerVisible = ivy.root.visible;
ivy.setSeason([0.9, 0.95, 1.1], 0);
const winterVisible = ivy.root.visible;
check('夏季可见 / 冬季整片收起', summerVisible && !winterVisible, `夏 ${summerVisible} 冬 ${winterVisible}`);
const tintOk = (ivy as unknown as { material: THREE.MeshStandardMaterial }).material;
check('季节染色写进了材质', Math.abs(tintOk.color.b - 1.1) < 1e-6, `b=${tintOk.color.b.toFixed(2)}`);

ivy.dispose();
check('释放后根节点清空', ivy.root.children.length === 0);

console.log(`\n${fail === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${fail} 项)`}`);
process.exit(fail === 0 ? 0 : 1);
