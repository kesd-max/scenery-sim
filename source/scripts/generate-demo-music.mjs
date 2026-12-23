/**
 * 生成内置原创 Demo 音乐与 LRC 歌词（无外部版权素材）。
 * npm run music:demo
 * 48kHz? 不：22050Hz / 16bit / mono 足够氛围音乐，保持仓库体积小。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'public/assets/music');
mkdirSync(out, { recursive: true });
const rate = 22050;
const duration = 64;
const samples = rate * duration;
const wav = Buffer.alloc(44 + samples * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + samples * 2, 4); wav.write('WAVE', 8);
wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36);
wav.writeUInt32LE(samples * 2, 40);
const notes = [261.63, 329.63, 392.00, 523.25, 293.66, 349.23, 440.00, 587.33];
for (let i = 0; i < samples; i++) {
  const t = i / rate;
  const beat = 1.5;
  const step = Math.floor(t / beat);
  const f = notes[step % notes.length];
  const local = t % beat;
  const env = Math.min(1, local / 0.08) * Math.exp(-local * 1.7);
  const melody = Math.sin(2 * Math.PI * f * t) * 0.12 + Math.sin(2 * Math.PI * f * 2 * t) * 0.025;
  const pad = Math.sin(2 * Math.PI * 130.81 * t) * 0.025 + Math.sin(2 * Math.PI * 196 * t) * 0.02;
  const fade = Math.min(1, t / 2, (duration - t) / 2);
  const v = Math.max(-1, Math.min(1, (melody * env + pad) * fade));
  wav.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
}
writeFileSync(resolve(out, 'valley-dawn.wav'), wav);

const lines = [
  '[00:00.00]雾岭的清晨 · 内置原创 Demo',
  '[00:04.00]山雾轻轻越过树梢',
  '[00:08.00]风穿过安静的村庄',
  '[00:12.00]沿着小路慢慢走',
  '[00:16.00]把心事交给远方',
  '[00:22.00]云在天空写下一封信',
  '[00:26.00]落在泛着微光的湖心',
  '[00:30.00]如果时间也有声音',
  '[00:34.00]一定是此刻的风景',
  '[00:42.00]等一场雨停',
  '[00:46.00]等一束光照进来',
  '[00:50.00]等四季从身旁经过',
  '[00:54.00]等我把这一刻记住',
  '[01:00.00]愿你也能在这片风景里',
  '[01:04.00]找到属于自己的平静',
];
writeFileSync(resolve(out, 'valley-dawn.lrc'), lines.join('\n') + '\n');
console.log(`Demo: ${duration}s, ${(wav.length / 1024 / 1024).toFixed(2)}MB, lyrics: ${lines.length} lines`);
