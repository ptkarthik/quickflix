import * as fs from 'node:fs';
import * as path from 'node:path';
import { runFfmpeg } from './colour.util';
import { DEEP_FILTER, VOICE_POLISH, cleanFilter, deepFilterArgs, hasDeepFilter, rnnModel } from './voice-clean';

/** the silence before the first and after the last word (what lies between words stays); `keepStart` = it must stay in time with the Reel */
export function trimSilence(keepStart: boolean): string {
  const cut = 'silenceremove=start_periods=1:start_duration=0.05:start_threshold=-42dB:start_silence=0.12';
  return `${keepStart ? '' : `${cut},`}areverse,${cut},areverse`;
}
/** seconds of a 16-bit mono 48 kHz WAV */
export const wavSecs = (file: string) => (fs.existsSync(file) ? Math.max(0, fs.statSync(file).size - 78) / 96000 : 0);

/**
 * A line you recorded: the room's noise out, an even level, no silence around it. Gives back a WAV in `dir`,
 * or null when nothing was said. Your voice itself is never changed or made by an AI.
 */
export async function cleanVoice(ffmpeg: string, input: string, dir: string, keepStart = false): Promise<{ file: string; secs: number } | null> {
  const wav = (n: string) => path.join(dir, `${n}.wav`);
  const save = ['-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le'];
  await runFfmpeg(ffmpeg, ['-y', '-i', input, '-vn', ...save, wav('raw')], process.cwd());
  let from = wav('raw');
  let filter = '';
  if (hasDeepFilter()) {
    const out = path.join(dir, 'clean');
    fs.mkdirSync(out, { recursive: true });
    try { await runFfmpeg(DEEP_FILTER, deepFilterArgs('strong', from, out), process.cwd(), true); if (wavSecs(path.join(out, 'raw.wav')) > 0) { from = path.join(out, 'raw.wav'); filter = VOICE_POLISH; } } catch { /* ffmpeg's own cleaner below */ }
  }
  filter ||= cleanFilter('strong', await rnnModel());
  await runFfmpeg(ffmpeg, ['-y', '-i', from, '-af', `${filter},${trimSilence(keepStart)}`, ...save, wav('cut')], process.cwd());
  if (wavSecs(wav('cut')) < 0.3) return null;
  await runFfmpeg(ffmpeg, ['-y', '-i', wav('cut'), '-af', 'loudnorm=I=-15:TP=-1.5:LRA=11', ...save, wav('voice')], process.cwd());
  return { file: wav('voice'), secs: wavSecs(wav('voice')) };
}
