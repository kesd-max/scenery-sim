/**
 * 时间管理（Core 层）。
 * 所有玩法更新必须基于 deltaTime，禁止"每帧固定移动量"（架构规范 §5）。
 */

export class GameTime {
  /** 上一帧时间戳（ms，performance.now 基准） */
  private lastMs: number | null = null;
  /** 本帧 delta（秒），已钳制 */
  delta = 0;
  /** 累计模拟时间（秒），暂停时不增长 */
  elapsed = 0;
  /** 平滑帧率（Hz） */
  fps = 0;
  /** 本帧时间戳（ms） */
  nowMs = 0;
  /** 最近 1 秒窗口内最差帧间隔（ms）——帧尖峰诊断 */
  worstFrameMs = 0;
  private worstWindowStart = 0;

  /**
   * 单帧 delta 上限（秒）。
   * 切回标签页 / 断点后帧间隔可能突增，钳制避免角色瞬移（架构规范 §5 步骤1）。
   */
  private static readonly MAX_DELTA = 0.1;

  advance(nowMs: number): void {
    if (this.lastMs === null) {
      this.lastMs = nowMs;
      this.delta = 0;
      return;
    }
    const raw = (nowMs - this.lastMs) / 1000;
    this.lastMs = nowMs;
    this.nowMs = nowMs;
    this.delta = Math.min(Math.max(raw, 0), GameTime.MAX_DELTA);
    this.elapsed += this.delta;
    if (raw > 0) {
      // 指数平滑，避免读数抖动
      this.fps = this.fps === 0 ? 1 / raw : this.fps * 0.95 + (1 / raw) * 0.05;
      // 帧间隔尖峰探针：每秒窗口内的最差帧（ms），用于区分"性能掉帧"与"运动不平滑"
      const rawMs = raw * 1000;
      if (nowMs - this.worstWindowStart > 1000) {
        this.worstWindowStart = nowMs;
        this.worstFrameMs = rawMs;
      } else if (rawMs > this.worstFrameMs) {
        this.worstFrameMs = rawMs;
      }
    }
  }

  /** 重新获得焦点或恢复时重置基准，吞掉大间隔。 */
  reset(): void {
    this.lastMs = null;
    this.delta = 0;
  }
}
