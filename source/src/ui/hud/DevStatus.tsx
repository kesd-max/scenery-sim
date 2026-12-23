import { useEffect, useState } from 'react';
import { useGameSnapshot } from '../hooks/useGameSnapshot';

/**
 * 开发状态角标（默认隐藏，F3 切换）。
 *
 * 帧率 / 最差帧 / 最小位移属于调试信息，不再常驻 HUD；
 * 需要看性能时按 F3，右下角出现，再按一次收起。
 * 仍然独立低频轮询，不把高频数据带进主渲染路径。
 */
export default function DevStatus() {
  const [open, setOpen] = useState(false);
  const snap = useGameSnapshot(500);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'F3') return;
      e.preventDefault();
      setOpen((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!open) return null;

  const locked = snap.state === 'Playing' ? (snap.pointerLocked ? 'LOCK' : 'UNLOCK') : '--';
  return (
    <div className="dev-status" data-testid="dev-status">
      <span className="dev-status__key">RUNTIME</span>
      <span>{snap.state.toUpperCase()}</span>
      <span>{locked}</span>
      <span className="dev-status__fps">
        {snap.fps > 0 ? `${snap.fps} HZ` : '-- HZ'}
      </span>
      <span className={snap.worstFrameMs > 25 ? 'dev-status__worst dev-status__worst--bad' : 'dev-status__worst'}>
        WORST {snap.worstFrameMs > 0 ? `${snap.worstFrameMs} MS` : '--'}
      </span>
      {snap.state === 'Playing' && (
        <span className="dev-status__worst">
          MINMOVE {snap.minFrameMove === Infinity ? '--' : snap.minFrameMove.toFixed(4)} M
        </span>
      )}
    </div>
  );
}
