import { useSyncExternalStore } from 'react';
import { musicPlayer } from '../../app/musicPlayer';

/**
 * 主人公前方的双栏歌词：左侧当前句，右侧下一句。
 * 做成两张悬浮的卡通对话泡泡：持续轻轻漂浮，换句时弹一下。
 */
export default function LyricOverlay() {
  const music = useSyncExternalStore(musicPlayer.subscribe, musicPlayer.getSnapshot);
  const current = music.tracks[music.index]?.lyrics[music.lyricIndex]?.text ?? '';
  const next = music.tracks[music.index]?.lyrics[music.lyricIndex + 1]?.text ?? '';
  if (!music.playing || !current) return null;

  return (
    <div className="lyric-overlay" aria-live="polite" aria-label="同步歌词">
      <div className="lyric-overlay__stage">
        <span className="lyric-overlay__note lyric-overlay__note--a" aria-hidden="true">♪</span>
        <span className="lyric-overlay__note lyric-overlay__note--b" aria-hidden="true">♫</span>
        <div className="lyric-overlay__bubble lyric-overlay__bubble--current">
          <span className="lyric-overlay__label">此刻</span>
          <p key={`current-${music.lyricIndex}`}>{current}</p>
          <i className="lyric-overlay__tail" aria-hidden="true" />
        </div>
        <div className="lyric-overlay__bubble lyric-overlay__bubble--next">
          <span className="lyric-overlay__label">下一句</span>
          <p key={`next-${music.lyricIndex}`} className={next ? '' : 'is-empty'}>{next || '…'}</p>
          <i className="lyric-overlay__tail" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
