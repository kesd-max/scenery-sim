import { useEffect, useState } from 'react';
import { gameSession } from '../../app/game-session';
import type { HudSnapshot } from '../../game/core/types';

/**
 * 低频轮询只读快照（HUD / 调试角标用）。
 * 注意：这是 4Hz 量级的展示轮询，不是每帧 setState（架构规范 §16 反模式针对后者）。
 * 界面路由所需的 state 变化由 App 的 onStateChange 事件实时驱动。
 */
export function useGameSnapshot(intervalMs = 250): HudSnapshot {
  const [snap, setSnap] = useState<HudSnapshot>(() => gameSession.getSnapshot());
  useEffect(() => {
    const id = window.setInterval(() => setSnap(gameSession.getSnapshot()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return snap;
}
