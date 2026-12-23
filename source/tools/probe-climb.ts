/**
 * 攀爬端到端回归（开发工具）：node tools/run.mjs climb
 *
 * 直接驱动产品代码 PhysicsWorld + PlayerMotor，验证用户最新的
 * CS2 式梯子规则：
 *   "在梯子附近点击 jump 吸附，W 是上，s 是下，到目标层就是点击 jump，取消吸附"
 *
 * 断言：
 * 1. 走到洞口朝梯走 **不会**自动挂梯（无磁吸）；
 * 2. 空格吸附：零位移（水平、脚高都不许动）；
 * 3. W 上爬 → 到 topY 钳住等待（**不自动滑上板**）；
 * 4. 到目标层点空格 → 滑出站上板顶；
 * 5. S 下爬（W/S 是按键语义，与朝向无关）；
 * 6. 半梯点空格 → 就近板面落地（不丢在洞口掉下去）；
 * 7. 不在洞口范围吸附无效；攀爬中吸附返回 false（吸附/取消不互相翻转）。
 */
import { PhysicsWorld } from '../src/game/infrastructure/physics/PhysicsWorld';
import { PlayerMotor } from '../src/game/gameplay/player/PlayerMotor';
import { LADDERS } from '../src/game/infrastructure/data/levelLayout';

let failCount = 0;
function fail(m: string) { failCount++; console.log('  FAIL  ' + m); }
function ok(m: string) { console.log('  ok    ' + m); }

if (LADDERS.length === 0) {
  fail('LADDERS 为空 —— 没有一栋楼生成了梯子');
  process.exit(1);
}
ok(`梯子 ${LADDERS.length} 架（每栋多层楼每层间一架）`);

const physics = await PhysicsWorld.create();
const motor = new PlayerMotor(physics);

const DT = 1 / 120;
type Intent = { dirX: number; dirZ: number; wantJump: boolean; sprint: boolean; climbY?: number };
const NO: Intent = { dirX: 0, dirZ: 0, wantJump: false, sprint: false };

/** 把玩家直接放到 (x, feetY, z)。teleportPlayer 是公共落位口。 */
function place(x: number, feetY: number, z: number) {
  /// 必须先 reset：清掉上一架梯残留的 climbing/mounting 状态，
  /// 否则 climbStep 还挂在旧梯上，本架测试从第一帧就是脏的。
  motor.reset();
  physics.teleportPlayer(x, feetY + 0.85, z);
  /**
   * 落位后先跑两帧空意图：`wasGrounded` 是上一帧物理求解的产物，
   * 传送之后它还是旧值 —— 不刷新的话"刚落地就按键"会被判成空中。
   * 真实玩家也不可能在传送的同一次物理步内按键。
   */
  for (let i = 0; i < 2; i++) { motor.setIntent(NO); motor.update(DT, NO); }
}

/** 喂 n 秒固定意图（climbY 缺省 0 = 挂住不动）。 */
function feed(seconds: number, intent: Intent) {
  const frames = Math.max(1, Math.round(seconds / DT));
  for (let i = 0; i < frames; i++) {
    motor.setIntent(intent);
    motor.update(DT, intent);
  }
}

const UP: Intent = { dirX: 0, dirZ: 0, wantJump: false, sprint: false, climbY: 1 };
const DOWN: Intent = { dirX: 0, dirZ: 0, wantJump: false, sprint: false, climbY: -1 };

// ---- 1. 无磁吸：站进洞口朝梯走 3 秒，不能自动挂上 ----
{
  const L = LADDERS[0];
  place(L.x, L.bottomY + 0.02, L.z);
  feed(3, { dirX: -L.dirX, dirZ: -L.dirZ, wantJump: false, sprint: false });
  if (motor.isClimbing) fail(`${L.building}：朝梯走到洞口被自动挂上（磁吸没拆干净）`);
  else ok('走到洞口朝梯走 3 秒不会被挂上（磁吸已移除）');
  const pose0 = motor.update(DT, NO);
  if (Math.abs(pose0.y - L.bottomY) > 0.3) {
    fail(`${L.building}：站在洞口人却掉下去了（掉深 ${pose0.y.toFixed(2)}）`);
  }
}

// ---- 2. 空格吸附 = 零位移 ----
{
  const L = LADDERS[0];
  place(L.x + L.dirX * 1.0, L.bottomY + 0.02, L.z + L.dirZ * 1.0);
  const before = motor.update(DT, NO);
  const bx = before.x, by = before.y, bz = before.z;
  /**
   * 吸附必须是"原地挂上"：旧实现会把脚高钳到 bottomY/topY，
   * 跳着够梯子时就会看到一次瞬移 —— 那就是用户说的磁吸体感。
   */
  if (!motor.requestClimb()) fail(`${L.building}：站在洞口按空格没有吸附`);
  else if (!motor.isClimbing) fail(`${L.building}：requestClimb 返回 true 但没有攀爬态`);
  else {
    const after = motor.update(DT, NO);
    const d = Math.hypot(after.x - bx, after.z - bz);
    const dy = Math.abs(after.y - by);
    if (d > 0.001 || dy > 0.001) {
      fail(`${L.building}：吸附产生了位移（水平 ${d.toFixed(4)}m / 竖直 ${dy.toFixed(4)}m）—— 这就是磁吸`);
    } else ok(`吸附零位移（水平 ${d.toFixed(4)}m / 竖直 ${dy.toFixed(4)}m）`);
  }
  motor.reset();
}

// ---- 3/4. W 上爬 → 到目标层 → 空格取消吸附 → 站上板面 ----
let climbPass = 0;
for (const L of LADDERS) {
  const sameWell = LADDERS.filter(
    (M) => Math.abs(M.x - L.x) < 0.02 && Math.abs(M.z - L.z) < 0.02,
  );
  /** 上一层还有梯段吗？（有的话继续按 W 会一路爬上去，这是层间交接） */
  const hasAbove = sameWell.some((M) => Math.abs(M.bottomY - L.topY) < 0.02);
  place(L.x + L.dirX * 1.0, L.bottomY + 0.02, L.z + L.dirZ * 1.0);
  if (!motor.requestClimb()) {
    fail(`${L.building}：站在洞口按空格没有吸附`);
    continue;
  }
  /**
   * 爬到本段顶（topY）就该到目标层。顶层（上面没有梯段）必须**停住**
   * 等空格 —— 自动滑走的话玩家根本没机会"到目标层点击 jump 取消吸附"。
   */
  const seconds = (L.topY - L.bottomY) / 2.6 + 0.4;
  feed(seconds, UP);
  if (!motor.isClimbing) {
    fail(`${L.building}：到目标层后自动脱离了梯子（应该停住等空格）`);
    continue;
  }
  const topFeet = motor.update(DT, NO).y;
  if (topFeet < L.topY - 0.2) {
    fail(`${L.building}：按 W 爬到 ${topFeet.toFixed(2)}，没到目标层 ${L.topY.toFixed(2)}`);
    continue;
  }
  if (!hasAbove && topFeet > L.topY + 0.05) {
    fail(`${L.building}：顶上已无梯段，人却爬到 ${topFeet.toFixed(2)}（应钳在 ${L.topY.toFixed(2)}）`);
    continue;
  }
  if (!motor.releaseClimb()) {
    fail(`${L.building}：到目标层点空格没有取消吸附`);
    continue;
  }
  feed(2.5, NO); // 等滑出完成
  const pose = motor.update(DT, NO);
  if (motor.isClimbing) {
    fail(`${L.building}：取消吸附后仍在攀爬态`);
    continue;
  }
  /** 落点必须是这个竖井里的某一层板（就近层），且站得住。 */
  const plateErr = Math.min(
    ...sameWell.flatMap((M) => [Math.abs(pose.y - M.bottomY), Math.abs(pose.y - M.topY)]),
  );
  if (plateErr > 0.25) {
    fail(`${L.building}：离梯后脚在 ${pose.y.toFixed(2)}，不在任何板面（误差 ${plateErr.toFixed(2)}m）`);
    continue;
  }
  if (Math.hypot(pose.x - L.exitX, pose.z - L.exitZ) > 0.8) {
    fail(`${L.building}：落点 (${pose.x.toFixed(1)},${pose.z.toFixed(1)}) 不在出口 (${L.exitX.toFixed(1)},${L.exitZ.toFixed(1)})`);
    continue;
  }
  climbPass++;
}
ok(`${climbPass}/${LADDERS.length} 架梯：空格吸附 → W 爬到目标层 → 空格取消吸附 → 站上板面`);

// ---- 5. 从楼上按 S 必须能下到下一层（层间交接）----
{
  const lower = LADDERS.find((L) =>
    LADDERS.some((M) => Math.abs(M.x - L.x) < 0.02 && Math.abs(M.z - L.z) < 0.02 &&
      Math.abs(M.bottomY - L.topY) < 0.02),
  );
  if (!lower) fail('下爬测试：找不到任何两层以上的梯段');
  else {
    /** 站到上一层的层板上，吸附后按 S —— 旧实现会卡在层高（下不去）。 */
    place(lower.x + lower.dirX * 1.0, lower.topY + 0.02, lower.z + lower.dirZ * 1.0);
    if (!motor.requestClimb()) fail('下爬测试：站在二楼洞口没吸附上');
    else {
      const from = motor.update(DT, NO).y;
      feed(2.0, DOWN);
      const to = motor.update(DT, NO).y;
      if (from - to < 2.0) {
        fail(`按 S 只从 ${from.toFixed(2)}m 降到 ${to.toFixed(2)}m —— 卡在层高，没接到下一段梯`);
      } else ok(`按 S 从 ${from.toFixed(2)}m 降到 ${to.toFixed(2)}m（跨层交接正常）`);
    }
  }
  motor.reset();
}

// ---- 6. 半梯点空格：滑出站到就近板面 ----
{
  const L = LADDERS.find((l) => l.topY - l.bottomY > 3.5) ?? LADDERS[0];
  place(L.x + L.dirX * 1.0, L.bottomY + 0.02, L.z + L.dirZ * 1.0);
  if (!motor.requestClimb()) fail('半梯测试：没吸附上');
  else {
    feed(0.6, UP); // 爬 ~1.5m，停在 shaft 中段
    if (!motor.isClimbing) fail('半梯测试：第一阶段没爬上去');
    else {
      const midFeet = motor.update(DT, NO).y;
      if (!motor.releaseClimb()) fail('半梯点空格没有取消吸附');
      feed(3, NO);
      const pose = motor.update(DT, NO);
      const landed = Math.min(Math.abs(pose.y - L.bottomY), Math.abs(pose.y - L.topY));
      if (motor.isClimbing) fail(`${L.building}：半梯离梯后仍在攀爬态（没滑出）`);
      else if (landed > 0.4) {
        fail(`${L.building}：半梯离梯落点 ${pose.y.toFixed(2)} 不在任何板面（中段 ${midFeet.toFixed(2)}）`);
      } else ok(`半梯点空格：从 ${midFeet.toFixed(1)}m 滑出站到就近板面 ${pose.y.toFixed(2)}m`);
      // 落点水平必须在出口（实地板），不能留在洞口
      if (Math.hypot(pose.x - L.exitX, pose.z - L.exitZ) > 0.8) {
        fail(`${L.building}：半梯离梯后仍在洞口上方 (${pose.x.toFixed(1)},${pose.z.toFixed(1)})，会掉下去`);
      }
    }
  }
}

// ---- 7. 不在洞口吸附无效 / 攀爬中吸附不翻转 ----
{
  const L = LADDERS[0];
  place(L.x + L.hx + 2.5, L.bottomY + 0.02, L.z); // 洞外 2.5m
  if (motor.requestClimb()) fail('离洞口 2.5m 按空格也吸上了（判定区过大）');
  else ok('离洞口 2.5m 按空格无效果（不误触发）');

  place(L.x + L.dirX * 1.0, L.bottomY + 0.02, L.z + L.dirZ * 1.0);
  motor.requestClimb();
  if (motor.requestClimb()) {
    fail('已在梯上时"吸附"又返回 true —— 空格会一键先上后下');
  } else ok('攀爬中再按吸附返回 false（吸附/取消吸附是两个动作）');
}

// ---- 8. 从板上跳下来经过梯道不会被自动挂上 ----
{
  const L = LADDERS.find((l) => l.topY - l.bottomY > 3.5) ?? LADDERS[0];
  place(L.x + 0.3, L.topY + 0.6, L.z);
  const falling: Intent = { dirX: 0, dirZ: 0, wantJump: false, sprint: false };
  for (let i = 0; i < 30; i++) { motor.setIntent(falling); motor.update(DT, falling); }
  if (motor.isClimbing) fail('从板上掉下来经过梯道时被自动挂上（坠落磁吸还在）');
  else ok('从板上掉下来经过梯道不会被自动挂上');
}

console.log(failCount === 0 ? '\nCLIMB: PASS' : `\nCLIMB: FAIL (${failCount})`);
process.exit(failCount === 0 ? 0 : 1);
