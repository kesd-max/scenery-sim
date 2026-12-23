/**
 * 碰撞层集中定义（架构规范 §10：碰撞层必须集中管理，禁止各对象随意设掩码）。
 *
 * Rapier InteractionGroups 编码：高 16 位 = membership（我属于哪些层），
 * 低 16 位 = filter（我允许与哪些层交互）。两层测试都通过才会产生交互。
 */

export const Layers = {
  WORLD: 0b0000_0001,
  PLAYER: 0b0000_0010,
  ENEMY: 0b0000_0100,
  /** 预留：玩家射线（探针/工具查询用） */
  PLAYER_RAY: 0b0000_1000,
  /** 预留：敌人射线 */
  ENEMY_RAY: 0b0001_0000,
  INTERACTABLE: 0b0010_0000,
  TRIGGER: 0b0100_0000,
} as const;

export function interactionGroups(memberships: number, filter: number): number {
  return ((memberships & 0xffff) << 16) | (filter & 0xffff);
}

/** 静态环境：属于 WORLD，与所有层碰撞。 */
export const GROUPS_WORLD = interactionGroups(Layers.WORLD, 0xffff);

/** 玩家：属于 PLAYER，只与环境/敌人碰撞（阶段 2 只有环境）。 */
export const GROUPS_PLAYER = interactionGroups(
  Layers.PLAYER,
  Layers.WORLD | Layers.ENEMY,
);

/**
 * 玩家移动查询（角色控制器用）：
 * 命中环境，但不命中玩家自己的胶囊（filter 不含 PLAYER 位）。
 */
export const GROUPS_MOVEMENT_QUERY = interactionGroups(
  Layers.WORLD | Layers.ENEMY,
  Layers.WORLD | Layers.ENEMY,
);

/**
 * 世界射线查询层（探针 / 验收工具用）。
 *
 * 与移动查询的区别是**只打 WORLD**：射线从眼睛出发，
 * 不被玩家自己的胶囊挡住，也不命中交互体。
 */
export const GROUPS_PLAYER_RAY = interactionGroups(
  Layers.PLAYER_RAY,
  Layers.WORLD,
);
