/**
 * Background-noise removal for your voice (fans, traffic, room hum, phone hiss).
 *  - strong: RNNoise neural network (ffmpeg arnndn) + light FFT clean-up — speech stays, noise between words goes.
 *  - light:  FFT noise reduction only (gentler, for already-quiet rooms).
 * The RNNoise speech model (GregorR/rnnoise-models "somnolent-hogwash", not subject to copyright) is downloaded
 * once to backend/data/models.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

export type CleanLevel = 'off' | 'light' | 'strong';
export const CLEAN_LEVELS: CleanLevel[] = ['off', 'light', 'strong'];
/** 'auto' = measure the room first, then light or strong (see autoLevel) */
export type CleanChoice = CleanLevel | 'auto';

/**
 * Auto: how much cleaning a recording needs, from its background-noise level (dB, before cleaning).
 * Quiet room → light (removing "noise" that isn't there only eats the voice); noisy → strong.
 */
export function autoLevel(noiseDb: number | null): CleanLevel {
  // only a truly silent room (studio / closet) gets light; a normal room's fan / echo needs the neural cleaner
  // (Strong no longer has the gate that cut off the ends of words)
  if (noiseDb == null) return 'strong';
  return noiseDb > -55 ? 'strong' : 'light';
}
const MODEL_URL = 'https://raw.githubusercontent.com/GregorR/rnnoise-models/master/somnolent-hogwash-2018-09-01/sh.rnnn';
const MODEL = path.join(process.cwd(), 'data', 'models', 'sh.rnnn');

let loading: Promise<string | null> | null = null;
/** Path of the model as ffmpeg should see it (relative, forward slashes — a "C:" in a filter graph breaks parsing), or null. */
export function rnnModel(): Promise<string | null> {
  const rel = () => path.relative(process.cwd(), MODEL).split(path.sep).join('/');
  if (fs.existsSync(MODEL)) return Promise.resolve(rel());
  loading ??= (async () => {
    try {
      const r = await fetch(MODEL_URL, { signal: AbortSignal.timeout(30000) });
      const b = Buffer.from(await r.arrayBuffer());
      if (!r.ok || b.length < 50000) return null;
      fs.mkdirSync(path.dirname(MODEL), { recursive: true });
      fs.writeFileSync(MODEL, b);
      return rel();
    } catch { return null; } finally { loading = null; }
  })();
  return loading;
}

/** ffmpeg audio filters (comma-separated, ends without a comma) — '' when off. */
export function cleanFilter(level: CleanLevel, model: string | null): string {
  if (level === 'off') return '';
  // No gate and no stacked removers: those chop the ends of words and make the voice sound "underwater".
  // strong: the neural remover blended with a little of the original (keeps the voice natural) + a light FFT pass;
  // light: only a light FFT pass. Both then get the same gentle "voice polish": less boom, clearer, softer "s", even level.
  const polish = 'deesser=i=0.25,equalizer=f=200:t=q:w=1.2:g=-1.5,equalizer=f=3500:t=q:w=1.4:g=2,acompressor=threshold=0.1:ratio=2.5:attack=10:release=200:makeup=1.6';
  if (level === 'strong' && model) return `highpass=f=75,arnndn=m=${model}:mix=0.8,afftdn=nr=6:nf=-48:tn=1,${polish}`;
  if (level === 'strong') return `highpass=f=75,afftdn=nr=12:nf=-40:tn=1,${polish}`;
  return `highpass=f=70,afftdn=nr=6:nf=-50:tn=1,${polish}`;
}

/**
 * DeepFilterNet (open source, runs on this PC — github.com/Rikorose/DeepFilterNet v0.5.6, saved as
 * backend/data/models/deep-filter.exe): a modern voice cleaner, far more natural than RNNoise. Used when it is there;
 * otherwise the ffmpeg cleaner above is the backup.
 */
export const DEEP_FILTER = path.join(process.cwd(), 'data', 'models', process.platform === 'win32' ? 'deep-filter.exe' : 'deep-filter');
export const hasDeepFilter = () => fs.existsSync(DEEP_FILTER);
/** strong: removes nearly all noise (limit 40 dB); light: leaves a little room sound so it stays natural (18 dB) */
export function deepFilterArgs(level: CleanLevel, wav: string, outDir: string): string[] {
  return ['-D', '-a', level === 'strong' ? '40' : '18', '-o', outDir, wav];
}
/** after DeepFilterNet: less boom, clearer, softer "s", even level (no noise removal here — it's already clean) */
export const VOICE_POLISH = 'highpass=f=70,deesser=i=0.25,equalizer=f=200:t=q:w=1.2:g=-1.5,equalizer=f=3500:t=q:w=1.4:g=2,acompressor=threshold=0.1:ratio=2.5:attack=10:release=200:makeup=1.6';

export const pickLevel = (v: unknown, d: CleanLevel = 'strong'): CleanLevel => (CLEAN_LEVELS.includes(v as CleanLevel) ? (v as CleanLevel) : d);
