/**
 * 内置音乐播放器（与游戏音频完全独立）。
 *
 * 不用 AudioManager：那个类的总增益会被 Paused 态强制静音，
 * 而玩家在暂停菜单里听音乐恰恰是最常见的场景。播放器使用独立
 * HTMLAudioElement + 自己的音量，不改变脚步/环境音的行为。
 */
export interface LyricLine {
  time: number;
  text: string;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  src: string;
  lyrics: LyricLine[];
  /** 本地导入的文件使用 ObjectURL，离开页面/释放时需要主动 revoke。 */
  objectUrl?: boolean;
}

export interface PlayerSnapshot {
  tracks: Track[];
  index: number;
  playing: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  loop: boolean;
  error: string | null;
  lyricIndex: number;
  currentLine: string;
}

const DEMO_TRACK: Track = {
  id: 'demo-valley',
  title: '雾岭的清晨',
  artist: 'Scenery · 内置原创 Demo',
  src: 'assets/music/valley-dawn.wav',
  lyrics: [],
};

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds)) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function activeLyricIndex(lyrics: LyricLine[], time: number): number {
  let lo = 0;
  let hi = lyrics.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lyrics[mid].time <= time) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

export class MusicPlayerService {
  private readonly audio = new Audio();
  private tracks: Track[] = [DEMO_TRACK];
  private index = 0;
  private volume = 0.65;
  private loop = false;
  private error: string | null = null;
  private lyricIndex = -1;
  private readonly listeners = new Set<() => void>();
  private snapshot: PlayerSnapshot;

  constructor() {
    this.audio.preload = 'metadata';
    this.audio.volume = this.volume;
    this.audio.addEventListener('timeupdate', this.onTime);
    this.audio.addEventListener('loadedmetadata', this.onMeta);
    this.audio.addEventListener('play', this.emit);
    this.audio.addEventListener('pause', this.emit);
    this.audio.addEventListener('ended', this.onEnded);
    this.audio.addEventListener('error', this.onError);
    this.snapshot = this.buildSnapshot();
    void this.loadLyrics('assets/music/valley-dawn.lrc');
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): PlayerSnapshot => this.snapshot;

  private buildSnapshot(): PlayerSnapshot {
    const current = this.tracks[this.index];
    return {
      tracks: this.tracks,
      index: this.index,
      playing: !this.audio.paused,
      currentTime: this.audio.currentTime || 0,
      duration: this.audio.duration || 0,
      volume: this.volume,
      loop: this.loop,
      error: this.error,
      lyricIndex: this.lyricIndex,
      currentLine: current?.lyrics[this.lyricIndex]?.text ?? '',
    };
  }

  private emit = (): void => {
    this.snapshot = this.buildSnapshot();
    for (const fn of this.listeners) fn();
  };

  private onTime = (): void => {
    const lyrics = this.tracks[this.index]?.lyrics ?? [];
    const next = activeLyricIndex(lyrics, this.audio.currentTime);
    if (next !== this.lyricIndex) this.lyricIndex = next;
    this.emit();
  };

  private onMeta = (): void => this.emit();

  private onEnded = (): void => {
    if (this.loop) {
      this.audio.currentTime = 0;
      void this.play();
    } else if (this.index + 1 < this.tracks.length) {
      this.select(this.index + 1, true);
    } else {
      this.audio.currentTime = 0;
      this.lyricIndex = -1;
      this.emit();
    }
  };

  private onError = (): void => {
    if (!this.audio.getAttribute('src')) return;
    this.error = '音频加载失败，请换一个文件重试。';
    this.emit();
  };

  /** 初次调用由用户点击触发，满足浏览器自动播放策略。 */
  async play(): Promise<void> {
    this.error = null;
    if (!this.audio.getAttribute('src')) this.audio.src = this.tracks[this.index].src;
    try {
      await this.audio.play();
    } catch {
      this.error = '暂时无法播放，请再点击一次播放按钮。';
    }
    this.emit();
  }

  pause(): void {
    this.audio.pause();
    this.emit();
  }

  toggle(): void {
    if (this.audio.paused) void this.play();
    else this.pause();
  }

  select(index: number, autoplay = false): void {
    if (index < 0 || index >= this.tracks.length) return;
    this.audio.pause();
    this.index = index;
    this.lyricIndex = -1;
    this.error = null;
    const track = this.tracks[index];
    this.audio.src = track.src;
    this.audio.load();
    if (autoplay) void this.play();
    this.emit();
  }

  seek(seconds: number): void {
    if (!Number.isFinite(this.audio.duration)) return;
    this.audio.currentTime = Math.max(0, Math.min(this.audio.duration, seconds));
    this.onTime();
  }

  setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    this.audio.volume = this.volume;
    this.emit();
  }

  setLoop(loop: boolean): void {
    this.loop = loop;
    this.emit();
  }

  /** 导入本地音频；不复制到 public，也不上传，仅在当前页面会话里播放。 */
  async importAudio(files: FileList | File[]): Promise<number> {
    const list = Array.from(files).filter((f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(f.name));
    if (list.length === 0) {
      this.error = '没有找到可播放的音频文件。';
      this.emit();
      return 0;
    }
    const start = this.tracks.length;
    for (const file of list) {
      const src = URL.createObjectURL(file);
      this.tracks.push({
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: file.name.replace(/\.[^.]+$/, ''),
        artist: '本地音乐',
        src,
        lyrics: [],
        objectUrl: true,
      });
    }
    this.error = null;
    this.emit();
    return start;
  }

  /**
   * 解析 LRC：支持 [mm:ss.xx]、[mm:ss]、[offset:+/-ms] 与多个时间标签。
   * 纯文本歌词也能用：解析为单行，显示在歌词区而不报错。
   */
  async importLyrics(file: File): Promise<void> {
    const text = (await file.text()).replace(/^\uFEFF/, '');
    const lyrics = parseLrc(text);
    const track = this.tracks[this.index];
    if (!track) return;
    this.tracks = this.tracks.map((t, i) => (i === this.index ? { ...t, lyrics } : t));
    this.lyricIndex = activeLyricIndex(lyrics, this.audio.currentTime);
    this.error = lyrics.length ? null : '歌词文件里没有识别到带时间的歌词行。';
    this.emit();
  }

  private async loadLyrics(url: string): Promise<void> {
    try {
      const res = await fetch(url);
      if (!res.ok) return;
      const lyrics = parseLrc(await res.text());
      this.tracks = this.tracks.map((t, i) => (i === this.index ? { ...t, lyrics } : t));
      this.emit();
    } catch {
      /* 内置歌词缺失不影响音频播放。 */
    }
  }

  remove(index: number): void {
    if (index <= 0 || index >= this.tracks.length) return; // 内置 Demo 不可删除
    const track = this.tracks[index];
    if (index === this.index) {
      this.audio.pause();
      this.index = 0;
      this.audio.src = this.tracks[0].src;
      this.audio.load();
    } else if (index < this.index) {
      this.index -= 1;
    }
    this.tracks = this.tracks.filter((_, i) => i !== index);
    this.lyricIndex = -1;
    this.emit();
    if (track.objectUrl) URL.revokeObjectURL(track.src);
  }

  dispose(): void {
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    for (const track of this.tracks) {
      if (track.objectUrl) URL.revokeObjectURL(track.src);
    }
    this.listeners.clear();
  }
}

/** 独立导出以便单元/逻辑探针直接验证。 */
export function parseLrc(text: string): LyricLine[] {
  const lines: LyricLine[] = [];
  let offset = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const off = line.match(/^\[offset:([+-]?\d+)\]\s*$/i);
    if (off) {
      offset = Number(off[1]) / 1000;
      continue;
    }
    const tags = [...line.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
    const content = line.replace(/\[[^\]]*\]/g, '').trim();
    if (tags.length === 0 || !content) continue;
    for (const tag of tags) {
      const sec = Number(tag[2].replace(':', '.'));
      lines.push({ time: Math.max(0, Number(tag[1]) * 60 + sec - offset), text: content });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

export const musicPlayer = new MusicPlayerService();
export { formatClock };
