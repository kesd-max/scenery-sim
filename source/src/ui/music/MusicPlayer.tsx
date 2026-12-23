import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { formatClock, musicPlayer } from '../../app/musicPlayer';
import { useGameSnapshot } from '../hooks/useGameSnapshot';

interface Props {
  open: boolean;
  onClose: () => void;
}

/**
 * 内置音乐播放器：独立覆盖层，主菜单/暂停菜单共用。
 * 只在打开时订阅快照；关闭后播放继续，但不会每帧驱动 React。
 */
export default function MusicPlayer(props: Props) {
  if (!props.open) return null;
  return <MusicPlayerPanel onClose={props.onClose} />;
}

function MusicPlayerPanel({ onClose }: Pick<Props, 'onClose'>) {
  const snap = useSyncExternalStore(musicPlayer.subscribe, musicPlayer.getSnapshot);
  const hud = useGameSnapshot(150);
  const audioInput = useRef<HTMLInputElement>(null);
  const lyricInput = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');
  const track = snap.tracks[snap.index];
  const lyricRefs = useRef<Array<HTMLParagraphElement | null>>([]);

  useEffect(() => {
    if (snap.lyricIndex >= 0) {
      lyricRefs.current[snap.lyricIndex]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [snap.lyricIndex]);

  const onAudio = async (files: FileList | null) => {
    if (!files) return;
    const first = await musicPlayer.importAudio(files);
    if (first >= 0) musicPlayer.select(first, true);
    setNotice(`已导入 ${files.length} 首本地音乐`);
  };

  const onLrc = async (file: File | undefined) => {
    if (!file) return;
    await musicPlayer.importLyrics(file);
    setNotice(musicPlayer.getSnapshot().error ?? `已载入歌词：${file.name}`);
  };

  return (
    <div className="music-player" role="dialog" aria-modal="true" aria-label="音乐播放器">
      <div className="music-player__panel">
        <header className="music-player__header">
          <div>
            <div className="music-player__kicker">SCENERY · AUDIO TERMINAL</div>
            <h2 className="music-player__title">音乐播放器</h2>
          </div>
          <button className="music-player__close" onClick={onClose}>关闭 ESC</button>
        </header>

        <div className="music-player__body">
          <section className="music-player__stage" aria-label="正在播放">
            <div className={`music-player__disc${snap.playing ? ' is-playing' : ''}`}>
              <span>SCENERY</span>
            </div>
            <div className="music-player__now">
              <div className="music-player__label">NOW PLAYING</div>
              <h3>{track?.title ?? '暂无音乐'}</h3>
              <p>{track?.artist}</p>
              <div className="music-player__status">
                {snap.playing ? '正在播放' : '已暂停'} · 游戏 {hud.state.toLowerCase()}
              </div>
            </div>

            <div className="music-player__lyrics" aria-live="polite">
              {track?.lyrics.length ? track.lyrics.map((line, i) => (
                <p
                  key={`${line.time}-${i}`}
                  ref={(el) => { lyricRefs.current[i] = el; }}
                  className={i === snap.lyricIndex ? 'is-active' : i < snap.lyricIndex ? 'is-past' : ''}
                  onClick={() => musicPlayer.seek(line.time)}
                >
                  {line.text}
                </p>
              )) : (
                <div className="music-player__empty-lyrics">
                  暂无同步歌词<br />
                  <button onClick={() => lyricInput.current?.click()}>导入 .lrc 歌词</button>
                </div>
              )}
            </div>
          </section>

          <aside className="music-player__side">
            <div className="music-player__playlist-head">
              <span>播放列表 · {snap.tracks.length}</span>
              <button onClick={() => audioInput.current?.click()}>+ 导入音频</button>
            </div>
            <div className="music-player__playlist">
              {snap.tracks.map((item, i) => (
                <div key={item.id} className={`music-player__track${i === snap.index ? ' is-active' : ''}`}>
                  <button className="music-player__track-main" onClick={() => musicPlayer.select(i, true)}>
                    <span>{String(i + 1).padStart(2, '0')}</span>
                    <div><strong>{item.title}</strong><small>{item.artist}</small></div>
                  </button>
                  {i > 0 && <button className="music-player__remove" title="移出列表" onClick={() => musicPlayer.remove(i)}>×</button>}
                </div>
              ))}
            </div>
            <div className="music-player__imports">
              <button onClick={() => audioInput.current?.click()}>选择本地音频</button>
              <button onClick={() => lyricInput.current?.click()}>为当前歌曲导入歌词</button>
              <small>文件仅在本机播放，不会上传；MP3 / WAV / OGG / M4A / LRC</small>
            </div>
            {notice && <div className="music-player__notice">{notice}</div>}
          </aside>
        </div>

        <footer className="music-player__controls">
          <div className="music-player__time">{formatClock(snap.currentTime)}</div>
          <input
            className="music-player__seek"
            aria-label="播放进度"
            type="range"
            min={0}
            max={snap.duration || 100}
            step={0.1}
            value={snap.currentTime}
            onChange={(e) => musicPlayer.seek(Number(e.target.value))}
          />
          <div className="music-player__time">{formatClock(snap.duration)}</div>
          <button className="music-player__play" onClick={() => musicPlayer.toggle()}>
            {snap.playing ? '暂停' : '播放'}
          </button>
          <button className={snap.loop ? 'is-on' : ''} onClick={() => musicPlayer.setLoop(!snap.loop)}>单曲循环</button>
          <label className="music-player__volume">
            <span>音量</span>
            <input
              aria-label="音乐音量"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={snap.volume}
              onChange={(e) => musicPlayer.setVolume(Number(e.target.value))}
            />
          </label>
          {snap.error && <div className="music-player__error">{snap.error}</div>}
        </footer>
      </div>

      <input ref={audioInput} hidden type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac" multiple onChange={(e) => { void onAudio(e.target.files); e.target.value = ''; }} />
      <input ref={lyricInput} hidden type="file" accept=".lrc,.txt,text/plain" onChange={(e) => { void onLrc(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
