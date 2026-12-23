import { gameSession } from '../../app/game-session';
import { useGameSnapshot } from '../hooks/useGameSnapshot';

interface Props {
  /** 打开设置界面（由 App 路由） */
  onOpenSettings: () => void;
  /** 打开内置音乐播放器 */
  onOpenMusic: () => void;
}

/**
 * 暂停界面（简洁版）：继续 / 设置 / 返回主菜单，
 * 外加一行操作提示。Pointer Lock 被浏览器拒绝时给出重试提示。
 */
export default function PauseMenu({ onOpenSettings, onOpenMusic }: Props) {
  const snap = useGameSnapshot(150);
  return (
    <div className="pause">
      <div className="pause__panel">
        <div className="pause__title">已暂停</div>
        {snap.lockDenied && (
          <p className="pause__notice">
            浏览器暂时拒绝了鼠标锁定，请点击「继续」重试。
          </p>
        )}
        <div className="pause__actions">
          <button className="mil-btn" onClick={() => gameSession.dispatch('Resume')}>
            继续
          </button>
          <button className="mil-btn" onClick={onOpenSettings}>
            设置
          </button>
          <button className="mil-btn" onClick={onOpenMusic}>
            音乐播放器
          </button>
          <button className="mil-btn" onClick={() => gameSession.dispatch('ReturnToMenu')}>
            返回主菜单
          </button>
        </div>
        <p className="pause__hint">
          WASD 移动 · Shift 冲刺 · C 蹲下 · E 交互/坐椅 · P 照相 · V 视角 · Esc 继续
        </p>
      </div>
    </div>
  );
}
