import { GameTime } from './Time';

/**
 * 统一游戏主循环（Core 层）—— 全项目唯一 requestAnimationFrame 驱动（架构规范 §5 / §16）。
 *
 * 每帧固定顺序：读取时间 → 更新（玩法/相机等）→ 渲染。
 * 具体 update/render 回调由 GameSession 注入，避免多个模块各自建循环。
 */
export type UpdateFn = (time: GameTime) => void;
export type RenderFn = () => void;

export class GameLoop {
  private rafId: number | null = null;
  private running = false;
  readonly time = new GameTime();

  constructor(
    private readonly update: UpdateFn,
    private readonly render: RenderFn,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.time.reset();
    const tick = (now: number) => {
      if (!this.running) return;
      this.time.advance(now);
      try {
        this.update(this.time);
        this.render();
      } finally {
        this.rafId = requestAnimationFrame(tick);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  get isRunning(): boolean {
    return this.running;
  }
}
