/**
 * 轻量类型化事件总线（Core 层）。
 * 仅用于系统间发布"已发生的事实"；不要用总线替代所有直接调用（架构规范 §14）。
 * 订阅方必须保存 off 返回的取消函数，并在会话销毁时取消订阅。
 */

type Handler<T = unknown> = (payload: T) => void;

export class EventBus {
  private handlers = new Map<string, Set<Handler<never>>>();

  on<T>(event: string, handler: Handler<T>): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler as Handler<never>);
    return () => this.off(event, handler);
  }

  off<T>(event: string, handler: Handler<T>): void {
    this.handlers.get(event)?.delete(handler as Handler<never>);
  }

  emit<T>(event: string, payload?: T): void {
    const set = this.handlers.get(event);
    if (!set) return;
    // 复制一份，避免回调中增删订阅导致遍历异常
    for (const handler of [...set]) {
      (handler as Handler<T>)(payload as T);
    }
  }

  /** 会话销毁时清空全部订阅，防止重复进入场景后事件触发多次。 */
  clear(): void {
    this.handlers.clear();
  }
}
