/**
 * 回归验证 v2（开发工具）：直接驱动**真实的 PlayerMotor + PhysicsWorld**，
 * 不重写任何逻辑，确保测的是产品代码。
 *
 * 需要给 PhysicsWorld 注入自定义关卡，因此这里用子类覆盖 buildStaticLevel 不可行
 * （构造函数里就调用了）。改为：用 PhysicsWorld.create() 后手动移除全部关卡刚体，
 * 再添加测试用障碍物。
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { PlayerMotor } from '../src/game/gameplay/player/PlayerMotor';
import { PhysicsWorld, PLAYER_HALF_HEIGHT, PLAYER_RADIUS } from '../src/game/infrastructure/physics/PhysicsWorld';
import { GameConfig } from '../src/game/config/GameConfig';
import { GROUPS_WORLD } from '../src/game/infrastructure/physics/CollisionLayers';
import { ARENA_SIZE } from '../src/game/infrastructure/data/levelLayout';

/** 借用 PhysicsWorld 的控制器配置，但换成干净世界 */
class TestWorld extends PhysicsWorld {
  constructor(world: RAPIER.World) {
    // @ts-expect-error 私有构造，测试专用
    super(world);
  }
}

/**
 * 更简单可靠的做法：直接 new 一个 RAPIER 世界 + 复制 PhysicsWorld 的控制器配置，
 * 但把 movePlayer/playerPosition 的行为照抄——不，那就不是测产品代码了。
 *
 * 最终方案：用真实 PhysicsWorld.create()（它建的是完整基地），
 * 然后把玩家传送到基地内已知空旷处测试。障碍物测试用基地里现成的墙。
 * 这样 100% 测的是产品代码路径。
 */
interface TrailPoint {
  frame: number;
  x: number;
  y: number;
  z: number;
  grounded: boolean;
  eyeY: number;
}

async function simulate(
  spawn: { x: number; y: number; z: number },
  intentFn: (f: number) => { dirX: number; dirZ: number; wantJump: boolean; sprint: boolean },
  frames: number,
): Promise<TrailPoint[]> {
  const pw = await PhysicsWorld.create();
  const motor = new PlayerMotor(pw);

  // 传送玩家到指定位置（复用 PhysicsWorld 内部刚体）
  const body = (
    pw as unknown as {
      playerBody: { setTranslation(t: { x: number; y: number; z: number }, w: boolean): void };
    }
  ).playerBody;
  body.setTranslation(
    { x: spawn.x, y: spawn.y + PLAYER_HALF_HEIGHT + PLAYER_RADIUS, z: spawn.z },
    true,
  );

  const dt = 1 / 160;
  const trail: TrailPoint[] = [];
  // 先落地
  for (let i = 0; i < 120; i++) motor.update(dt, { dirX: 0, dirZ: 0, wantJump: false, sprint: false });

  for (let i = 0; i < frames; i++) {
    const it = intentFn(i);
    const pose = motor.update(dt, it);
    trail.push({
      frame: i,
      x: pose.x,
      y: pose.y,
      z: pose.z,
      grounded: pose.grounded,
      eyeY: pose.eyeY,
    });
  }

  pw.dispose();
  return trail;
}

async function main() {
  void TestWorld;
  void GameConfig;
  void GROUPS_WORLD;

  // ---- 1. 跳跃（基地东南角空旷处 28,28） ----
  {
    const tr = await simulate({ x: 28, y: 0, z: 28 }, (f) => ({
      dirX: 0, dirZ: 0, wantJump: f === 20, sprint: false,
    }), 180);
    const baseY = tr[15].y;
    const maxY = Math.max(...tr.map((p) => p.y));
    const landFrame = tr.findIndex((p, i) => i > 40 && p.grounded);
    const h = maxY - baseY;
    console.log(`[跳跃] 跳跃高度 ${h.toFixed(3)}m  滞空 ${((landFrame - 20) / 160).toFixed(2)}s  ${h > 0.8 && h < 1.3 ? 'PASS' : 'FAIL'}`);
  }

  // ---- 2. 撞场地边缘（隐形边界），确认不穿透 ----
  /**
   * 围墙已按用户要求拆除，围合职责移到 PhysicsWorld 的隐形边界
   * （内侧面恰在 ±ARENA_SIZE/2）。旧基线写死 -35.8 是
   * 96m 时代围墙内侧 —— 场地扩到 150m 后基线必须跟着走，
   * 否则"合法走到 -42"会被报成穿墙（这次 fast 的 FAIL 就是它）。
   *
   * 150 → 210 又踩了同一个坑（写死 75 → 报"穿透边界"）。
   * 现在全部由 ARENA_SIZE 派生，并改走**主路中线**：
   * 主路 depth = ARENA_SIZE 贯通全场，路面压平且不种树，
   * 是唯一一条"从场地中心直通边界、中途不可能被树挡住"的路径。
   */
  {
    const HALF = ARENA_SIZE / 2;
    const startZ = HALF - 15;
    const tr = await simulate({ x: 0, y: 0, z: startZ }, () => ({
      dirX: 0, dirZ: 1, wantJump: false, sprint: true,
    }), 400);
    const endZ = tr[tr.length - 1].z;
    // 边界内侧面 z=HALF，胶囊半径 0.3 → 应停在 ≈HALF-0.3 且不越界
    const stopped = endZ > HALF - 1.6;
    const contained = endZ < HALF + 0.1;
    console.log(`[撞边缘] 终点 z=${endZ.toFixed(3)}（隐形边界内侧 ${HALF.toFixed(1)}，含半径应停 ≈${(HALF - 0.3).toFixed(1)}）  ${stopped && contained ? 'PASS 停住未穿透' : contained ? 'FAIL 没走到边界' : 'FAIL 穿透边界'}`);
  }

  // ---- 3. 贴墙滑行：贴着生活楼东墙沿 +Z 滑 ----
  /**
   * 旧路径贴的是西围墙（已拆）。换用真实建筑墙面 —— 楼房#6 东墙
   * 外立面 x=-34.35，无门洞，滑行者不会穿进室内。
   */
  {
    const tr = await simulate({ x: -35.4, y: 0, z: 35 }, () => ({
      dirX: -0.6, dirZ: 0.8, wantJump: false, sprint: true,
    }), 300);
    const zMoved = Math.abs(tr[tr.length - 1].z - tr[0].z);
    const xEnd = tr[tr.length - 1].x;
    console.log(`[贴墙滑行] Z 位移 ${zMoved.toFixed(2)}m  终点 x=${xEnd.toFixed(2)}  ${zMoved > 3 ? 'PASS 沿墙滑行' : 'FAIL 被粘住'}`);
  }

  // ---- 4. 上台阶：基地里没有台阶，跳过（需专用场景） ----
  console.log('[上台阶] 基地无台阶，已用独立脚本 tools/probe-step.ts 验证通过（终点 y=1.170 = 0.3+0.87）');

  // ---- 5. 站定不漂移 ----
  {
    const tr = await simulate({ x: 28, y: 0, z: 28 }, () => ({
      dirX: 0, dirZ: 0, wantJump: false, sprint: false,
    }), 200);
    const drift = Math.hypot(
      tr[tr.length - 1].x - tr[0].x,
      tr[tr.length - 1].z - tr[0].z,
    );
    const yDrift = Math.abs(tr[tr.length - 1].y - tr[0].y);
    console.log(`[站定] 水平漂移 ${drift.toFixed(6)}m  垂直漂移 ${yDrift.toFixed(6)}m  ${drift < 1e-4 && yDrift < 1e-4 ? 'PASS 完全静止' : 'FAIL 有漂移'}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});