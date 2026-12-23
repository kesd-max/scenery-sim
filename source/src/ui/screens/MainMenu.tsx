import { gameSession } from '../../app/game-session';

interface Props {
  /** 3D 场景是否已就绪；未就绪时菜单先显示，按钮禁用并提示载入中 */
  ready: boolean;
  /** 打开设置界面（由 App 路由，不在此处直接挂载） */
  onOpenSettings: () => void;
  /** 打开内置音乐播放器 */
  onOpenMusic: () => void;
}

/**
 * 主菜单（简洁版）。
 *
 * 只保留标题、动作入口和一行操作提示：
 * 版本号、场景说明、页脚坐标这类"补充信息"全部去掉，
 * 让背景场景本身承担氛围。
 */
export default function MainMenu({ ready, onOpenSettings, onOpenMusic }: Props) {
  return (
    <div className={`main-menu${ready ? '' : ' main-menu--booting'}`}>
      <header className="main-menu__header">
        <div>
          <div className="main-menu__codename">SCENERY · LIVE WEATHER</div>
          <h1 className="main-menu__title">风景模拟器</h1>
          <div className="main-menu__subtitle">实时风景 · 第一人称漫游</div>
        </div>
      </header>

      <nav className="main-menu__nav">
        <button className="mil-btn" disabled={!ready} onClick={() => gameSession.start()}>
          自由模式
        </button>
        <button className="mil-btn" disabled={!ready} onClick={onOpenSettings}>
          设 置
        </button>
        <button className="mil-btn" disabled={!ready} onClick={onOpenMusic}>
          音乐播放器
        </button>
        {!ready && <p className="main-menu__loading">正在准备场景，稍候即可开始…</p>}
        <p className="main-menu__hint">
          WASD 移动 · Shift 冲刺 · Space 跳跃 · C 蹲下 · E 交互/坐椅 · P 照相 · V 视角 · Esc 暂停
        </p>
      </nav>
    </div>
  );
}
