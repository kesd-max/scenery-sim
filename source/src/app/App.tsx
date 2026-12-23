import { useEffect, useRef, useState } from 'react';
import { gameSession } from './game-session';
import { GameState } from '../game/core/types';
import type { HudSnapshot } from '../game/core/types';
import MainMenu from '../ui/screens/MainMenu';
import Hud from '../ui/hud/Hud';
import LyricOverlay from '../ui/hud/LyricOverlay';
import PauseMenu from '../ui/screens/PauseMenu';
import SettingsScreen from '../ui/screens/SettingsScreen';
import DevStatus from '../ui/hud/DevStatus';
import MusicPlayer from '../ui/music/MusicPlayer';

/**
 * App（应用层根组件）。
 * - 持有全屏 canvas（Three.js 渲染目标），React 不触碰场景对象（架构规范 §2）。
 * - 订阅 GameSession 只读快照，按 GameState 路由界面。
 * - Playing 态下鼠标锁定丢失的暂停由 GameSession 内部处理，这里只管 Esc 命令。
 */
export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [snap, setSnap] = useState<HudSnapshot>(() => gameSession.getSnapshot());
  /**
   * 设置界面是否打开。
   *
   * 为什么放在 App 而不是游戏状态里：
   * 设置**不是游戏状态**（不影响模拟、不需要暂停模拟本身），
   * 它只是一个 UI 层覆盖。塞进 GameState 会让状态机多一个
   * "游戏中但显示设置"的分支，而那个分支的行为与 Playing 完全一样，
   * 纯粹是给状态机加噪音。
   */
  const [showSettings, setShowSettings] = useState(false);
  /** 内置音乐播放器覆盖层（游戏外也可打开，与游戏音频独立） */
  const [showMusic, setShowMusic] = useState(false);

  /**
   * 离开 Playing/Paused（返回主菜单、重开）时自动关掉设置。
   *
   * 否则会出现"已经回主菜单了，设置层还浮在上面"的错位。
   */
  useEffect(() => {
    if (snap.state !== GameState.Playing && snap.state !== GameState.Paused && snap.state !== GameState.Menu) {
      setShowSettings(false);
    }
  }, [snap.state]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    /**
     * 先订阅再 mount：mount 会同步发出 Loading 事件，晚订阅会漏掉它，
     * 页面在菜单就绪前就只剩一块空白画布。
     */
    const off = gameSession.onStateChange(() => setSnap(gameSession.getSnapshot()));
    void gameSession.mount(canvas, container);
    return () => {
      off();
      gameSession.destroy();
    };
  }, []);

  // Paused 态按 Esc 恢复（Playing 态的 Esc 由浏览器释放指针锁 → 会话自动转 Paused）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      /**
       * Esc 的两级行为：设置开着时先关设置，否则才恢复游戏。
       *
       * 这是必须的 —— 否则玩家在设置里按 Esc 想退出来，
       * 结果直接恢复游戏并锁住鼠标，人还在设置面板上。
       * 注意这里**阻止默认行为**：不让浏览器把 Esc 传给指针锁逻辑。
       */
      if (showSettings) {
        e.preventDefault();
        setShowSettings(false);
        return;
      }
      if (showMusic) {
        e.preventDefault();
        setShowMusic(false);
        return;
      }
      if (snap.state === GameState.Paused) {
        gameSession.dispatch('Resume');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [snap.state, showSettings, showMusic]);

  return (
    <div className="viewport" ref={containerRef}>
      <canvas ref={canvasRef} className="viewport__canvas" />
      <div className="viewport__overlay">
        {(snap.state === GameState.Menu ||
          snap.state === GameState.Loading ||
          snap.state === GameState.Boot) &&
          !showSettings &&
          !showMusic && (
          <MainMenu
            ready={snap.state === GameState.Menu}
            onOpenSettings={() => setShowSettings(true)}
            onOpenMusic={() => setShowMusic(true)}
          />
        )}
        {snap.state === GameState.Menu && showSettings && (
          <SettingsScreen onClose={() => setShowSettings(false)} />
        )}
        {(snap.state === GameState.Playing || snap.state === GameState.Paused) && (
          <Hud paused={snap.state === GameState.Paused} />
        )}
        {snap.state === GameState.Paused && !showSettings && !showMusic && (
          <PauseMenu onOpenSettings={() => setShowSettings(true)} onOpenMusic={() => setShowMusic(true)} />
        )}
        {snap.state === GameState.Paused && showSettings && !showMusic && (
          <SettingsScreen onClose={() => setShowSettings(false)} />
        )}
        {snap.state === GameState.Playing && !snap.photoMode && !showMusic && !showSettings && (
          <LyricOverlay />
        )}
        <MusicPlayer open={showMusic} onClose={() => setShowMusic(false)} />
        {/* 开发状态角标只在 dev 构建挂载；生产包不显示 F3/HZ/WORST 这类调试信息 */}
        {import.meta.env.DEV && <DevStatus />}
      </div>
    </div>
  );
}
