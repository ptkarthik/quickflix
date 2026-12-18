/**
 * Cutting one long video / sound into pieces — where to cut, worked out from signals ffmpeg measured once
 * (shot changes, black frames, loudness). No AI, so it works offline and every slider answers at once.
 */

export interface CutAnalysis {
  duration: number;
  hasVideo: boolean;
  hasAudio: boolean;
  /** picture changes: time + how big the change is (0–1) */
  scenes: Array<{ t: number; s: number }>;
  blacks: Array<[number, number]>;
  /** loudness in dB, one value every `step` seconds */
  levels: number[];
  step: number;
}

export const CUT_METHODS = ['scenes', 'silence', 'smart', 'best', 'every', 'parts'] as const;
export type CutMethod = (typeof CUT_METHODS)[number];
export interface CutOptions {
  method: CutMethod;
  /** 1 = only the clearest cuts … 5 = every little one */
  sensitivity: number;
  /** shortest / longest piece in seconds (max 0 = no limit) */
  min: number;
  max: number;
  /** every: seconds per piece · parts: how many · best: how many and how long */
  every: number;
  parts: number;
  count: number;
  length: number;
}
export interface Piece { start: number; end: number }
export const MAX_PIECES = 200;
/** joined into one file per person there can be many more */
export const MAX_JOINED = 1000;

const num = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return v !== null && v !== '' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
export function readCutOptions(raw: unknown): CutOptions {
  const o = (raw || {}) as Record<string, unknown>;
  const method = (CUT_METHODS as readonly unknown[]).includes(o.method) ? (o.method as CutMethod) : 'smart';
  const min = num(o.min, 0.1, 600, method === 'silence' ? 0.2 : 1);
  const max = num(o.max, 0, 3600, 0);
  return {
    method, min, max: max > 0 ? Math.max(max, min) : 0,
    sensitivity: Math.round(num(o.sensitivity, 1, 5, 3)),
    every: num(o.every, 0.5, 3600, 15), parts: Math.round(num(o.parts, 2, MAX_PIECES, 5)),
    count: Math.round(num(o.count, 1, 50, 5)), length: num(o.length, 1, 180, 8),
  };
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const SCENE_AT = [0.5, 0.38, 0.28, 0.18, 0.1];
/** how far below the loud parts counts as "quiet", and how long it has to stay quiet */
const QUIET_DB = [42, 34, 27, 20, 14];
const QUIET_FOR = [0.7, 0.45, 0.3, 0.2, 0.12];

const percentile = (list: number[], p: number) => {
  if (!list.length) return -90;
  const s = [...list].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};

/** Quiet stretches, judged against how loud THIS file is (a whispery phone recording and a loud meme both work). */
export function quietGaps(a: Pick<CutAnalysis, 'levels' | 'step' | 'duration'>, sensitivity: number): Array<[number, number]> {
  if (!a.levels.length) return [];
  const limit = percentile(a.levels, 0.95) - QUIET_DB[sensitivity - 1];
  const out: Array<[number, number]> = [];
  let open = -1;
  for (let i = 0; i <= a.levels.length; i++) {
    const quiet = i < a.levels.length && (a.levels[i] <= limit || a.levels[i] <= -80);
    if (quiet) { if (open < 0) open = i; continue; }
    if (open >= 0) {
      const s = open * a.step;
      const e = Math.min(a.duration, i * a.step);
      if (e - s >= QUIET_FOR[sensitivity - 1] - 1e-6) out.push([r3(s), r3(e)]);
      open = -1;
    }
  }
  return out;
}

/** What is left between the gaps. */
function between(gaps: Array<[number, number]>, duration: number, pad: number): Piece[] {
  const out: Piece[] = [];
  let cur = 0;
  for (const [s, e] of [...gaps].sort((x, y) => x[0] - y[0])) {
    if (s > cur) out.push({ start: cur, end: s });
    cur = Math.max(cur, e);
  }
  if (duration > cur) out.push({ start: cur, end: duration });
  return out.map(p => ({ start: Math.max(0, p.start - pad), end: Math.min(duration, p.end + pad) }));
}

/** Pieces that touch and are too short are joined with a neighbour; a short one standing alone is left out. */
function joinShort(list: Piece[], min: number): Piece[] {
  const out: Piece[] = [];
  for (const p of list) {
    const last = out[out.length - 1];
    const touches = last && Math.abs(last.end - p.start) < 0.01;
    if (touches && (last.end - last.start < min || p.end - p.start < min)) last.end = p.end;
    else out.push({ ...p });
  }
  return out.filter(p => p.end - p.start >= min - 0.01);
}

/** Too-long pieces are split at a picture change, else at the quietest moment, else exactly at `max`. */
function splitLong(list: Piece[], a: CutAnalysis, min: number, max: number): Piece[] {
  if (!max) return list;
  const out: Piece[] = [];
  for (const p of list) {
    let cur = p.start;
    while (p.end - cur > max + 0.05) {
      const lo = cur + Math.max(min, max * 0.5);
      const hi = Math.min(cur + max, p.end - min);
      let cut = cur + max;
      if (hi > lo) {
        const shots = a.scenes.filter(x => x.t >= lo && x.t <= hi && x.s >= 0.18);
        if (shots.length) cut = shots.reduce((b, x) => (x.s > b.s ? x : b)).t;
        else if (a.levels.length) {
          let best = Infinity;
          for (let i = Math.ceil(lo / a.step); i * a.step <= hi && i < a.levels.length; i++) {
            if (a.levels[i] < best) { best = a.levels[i]; cut = Math.min(hi, (i + 0.5) * a.step); }
          }
        } else cut = hi;
      }
      out.push({ start: cur, end: cut });
      cur = cut;
    }
    if (p.end - cur > 0.05) out.push({ start: cur, end: p.end });
  }
  return out;
}

/** The loudest, busiest moments — spread out, never overlapping, in the order they happen. */
function bestMoments(a: CutAnalysis, count: number, length: number): Piece[] {
  const len = Math.min(length, a.duration);
  const step = Math.max(0.25, len / 8);
  const score = (s: number) => {
    const lv = a.levels.slice(Math.floor(s / a.step), Math.ceil((s + len) / a.step));
    const avg = lv.length ? lv.reduce((x, y) => x + Math.max(-70, y), 0) / lv.length : -70;
    const peak = lv.length ? lv.reduce((x, y) => Math.max(x, y), -90) : -90;
    const shots = a.scenes.filter(x => x.s >= 0.28 && x.t > s && x.t < s + len).length;
    const dark = a.blacks.reduce((x, [b, e]) => x + Math.max(0, Math.min(e, s + len) - Math.max(b, s)), 0);
    return avg + peak * 0.5 + Math.min(6, (shots / len) * 8) - dark * 20;
  };
  const cands: Array<{ s: number; v: number }> = [];
  for (let s = 0; s + len <= a.duration + 0.01; s += step) cands.push({ s, v: score(s) });
  cands.sort((x, y) => y.v - x.v);
  const picked: number[] = [];
  for (const c of cands) {
    if (picked.length >= count) break;
    if (picked.every(p => Math.abs(p - c.s) >= len - 1e-6)) picked.push(c.s);
  }
  return picked.sort((x, y) => x - y).map(s => ({ start: s, end: Math.min(a.duration, s + len) }));
}

export function planCuts(a: CutAnalysis, o: CutOptions): Piece[] {
  const d = a.duration;
  if (!(d > 0)) return [];
  const shots = () => a.scenes.filter(x => x.s >= SCENE_AT[o.sensitivity - 1] && x.t > 0.05 && x.t < d - 0.05).map(x => x.t);
  const contiguous = (times: number[]) => {
    const t = [0, ...[...new Set(times)].sort((x, y) => x - y), d];
    return t.slice(1).map((e, i) => ({ start: t[i], end: e }));
  };
  let out: Piece[] = [];
  switch (o.method) {
    case 'scenes': out = splitLong(joinShort(contiguous(shots()), o.min), a, o.min, o.max); break;
    case 'silence': out = splitLong(joinShort(between(quietGaps(a, o.sensitivity), d, 0.04), o.min), a, o.min, o.max); break;
    case 'smart': {
      // separate clips in a compilation: quiet gaps and black frames; nothing found → shot changes
      const parts = between([...quietGaps(a, o.sensitivity), ...a.blacks], d, 0.04);
      out = splitLong(joinShort(parts.length > 1 ? parts : contiguous(shots()), o.min), a, o.min, o.max);
      break;
    }
    case 'every': for (let s = 0; s < d - 0.05; s += o.every) out.push({ start: s, end: Math.min(d, s + o.every) }); break;
    case 'parts': out = Array.from({ length: o.parts }, (_, i) => ({ start: (d * i) / o.parts, end: (d * (i + 1)) / o.parts })); break;
    case 'best': out = bestMoments(a, o.count, o.length); break;
  }
  return out.slice(0, MAX_PIECES).map(p => ({ start: r3(p.start), end: r3(p.end) })).filter(p => p.end - p.start >= 0.05);
}

/* ───────────── what ffmpeg says ───────────── */

/** `metadata=print` after a scene select → time + score of every picture change. */
export function parseSceneScores(log: string): Array<{ t: number; s: number }> {
  return [...log.matchAll(/pts_time:\s*([\d.]+)[^\n]*\n[^\n]*lavfi\.scene_score=([\d.]+)/g)]
    .map(m => ({ t: r3(Number(m[1])), s: Number(m[2]) }))
    .filter(x => Number.isFinite(x.t) && Number.isFinite(x.s));
}

/** 16-bit mono samples → loudness (dB) of each block; used for silences and the waveform. */
export class LevelMeter {
  readonly levels: number[] = [];
  private sum = 0;
  private n = 0;
  private rest: Buffer = Buffer.alloc(0);
  constructor(private readonly block: number) {}
  push(chunk: Buffer) {
    const b = this.rest.length ? Buffer.concat([this.rest, chunk]) : chunk;
    const even = b.length - (b.length % 2);
    for (let i = 0; i < even; i += 2) {
      const v = b.readInt16LE(i);
      this.sum += v * v;
      if (++this.n === this.block) this.flush();
    }
    this.rest = Buffer.from(b.subarray(even));
  }
  private flush() {
    const rms = Math.sqrt(this.sum / this.n) / 32768;
    this.levels.push(Math.round(Math.max(-90, 20 * Math.log10(rms || 1e-9)) * 10) / 10);
    this.sum = 0;
    this.n = 0;
  }
  end() { if (this.n) this.flush(); return this.levels; }
}

/* ───────────── making the files ───────────── */

export type OutKind = 'video' | 'sound' | 'gif';
export type OutShape = 'original' | 'vertical-fit' | 'vertical-fill' | 'square';
export interface RenderOptions { kind: OutKind; shape: OutShape; level: boolean; /** all pieces (of one person) in one file */ join?: boolean }
export function readRenderOptions(raw: unknown, hasVideo: boolean, hasAudio: boolean): RenderOptions {
  const o = (raw || {}) as Record<string, unknown>;
  let kind: OutKind = o.kind === 'sound' || o.kind === 'gif' ? o.kind : 'video';
  if (!hasVideo) kind = 'sound';
  else if (!hasAudio && kind === 'sound') kind = 'video';
  const shape: OutShape = o.shape === 'vertical-fit' || o.shape === 'vertical-fill' || o.shape === 'square' ? o.shape : 'original';
  return { kind, shape, level: o.level !== false, join: o.join === true && kind !== 'gif' };
}

/** GIFs stay short: phones and WhatsApp choke on long ones. */
export const GIF_MAX = 10;

function shapeFilter(shape: OutShape, input: string, out: string, maxSide: number): string {
  if (shape === 'vertical-fit') {
    return `${input}split[sa][sb];[sa]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=24:2,eq=brightness=-0.15[bg];`
      + `[sb]scale=1080:1920:force_original_aspect_ratio=decrease:force_divisible_by=2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1${out}`;
  }
  if (shape === 'vertical-fill') return `${input}scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1${out}`;
  if (shape === 'square') return `${input}scale=1080:1080:force_original_aspect_ratio=increase,crop=1080:1080,setsar=1${out}`;
  return `${input}scale='min(${maxSide},iw)':'min(${maxSide},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1${out}`;
}

/**
 * One piece → a file any phone plays: MP4 (H.264 + AAC), MP3 or a looping GIF.
 * `part` = it will be joined with others: sound stays uncompressed (no tiny gaps at the joins) and is levelled once at the end.
 */
export function pieceArgs(src: string, p: Piece, out: string, o: RenderOptions, hasAudio: boolean, part = false): string[] {
  const len = Math.max(0.05, p.end - p.start);
  const t = (o.kind === 'gif' ? Math.min(GIF_MAX, len) : len).toFixed(3);
  const input = ['-hide_banner', '-loglevel', 'error', '-y', '-ss', p.start.toFixed(3), '-t', t, '-i', src];
  // loudnorm needs a few seconds to judge the level — very short sounds are left as they are
  const audio = `${o.level && !part && len >= 3 ? 'loudnorm=I=-15:TP=-1.5:LRA=11,' : ''}aresample=48000,afade=t=in:d=0.01,afade=t=out:st=${Math.max(0, len - 0.04).toFixed(3)}:d=0.04`;
  if (o.kind === 'sound') return [...input, '-vn', '-af', audio, '-ac', '2', ...(part ? ['-c:a', 'pcm_s16le'] : ['-b:a', '192k']), out];
  if (o.kind === 'gif') {
    const size = o.shape === 'original' ? "scale='min(480,iw)':-2:flags=lanczos" : 'scale=405:-2:flags=lanczos';
    return [...input, '-an', '-filter_complex',
      `${shapeFilter(o.shape, '[0:v]', '[v0]', 1280)};[v0]fps=12,${size},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4[v]`,
      '-map', '[v]', '-loop', '0', out];
  }
  return [...input, ...(hasAudio ? [] : ['-f', 'lavfi', '-t', t, '-i', 'anullsrc=r=48000:cl=stereo']),
    '-filter_complex', `${shapeFilter(o.shape, '[0:v]', '[v0]', 1920)};[v0]format=yuv420p[v]`,
    '-map', '[v]', '-map', hasAudio ? '0:a:0' : '1:a:0', ...(hasAudio ? ['-af', audio] : []),
    '-t', t, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-fpsmax', '60',
    ...(part ? ['-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', out] : ['-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', out])];
}

/** The parts, back to back, as one file. `list` = a text file naming them in order. */
export function joinArgs(list: string, out: string, o: RenderOptions): string[] {
  const sound = [...(o.level ? ['-af', 'loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000'] : []), '-ar', '48000', '-ac', '2', '-b:a', '192k'];
  return ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list,
    ...(o.kind === 'sound' ? ['-vn', ...sound] : ['-map', '0:v:0', '-map', '0:a:0', '-c:v', 'copy', '-c:a', 'aac', ...sound, '-movflags', '+faststart']), out];
}

/** The pieces the person ended up with (moved, renamed, removed on screen) — checked again here. */
export function readPieces(raw: unknown, duration: number, max = MAX_PIECES): Array<Piece & { name?: string; group?: string; who?: string[] }> {
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : undefined);
  return (Array.isArray(raw) ? raw : [])
    .map((x: any) => ({
      start: r3(num(x?.start, 0, duration, -1)), end: r3(num(x?.end, 0, duration, -1)),
      name: text(x?.name), group: text(x?.group),
      who: Array.isArray(x?.who) ? (x.who as unknown[]).filter((w): w is string => typeof w === 'string' && /^p\d{1,3}$/.test(w)).slice(0, 40) : undefined,
    }))
    .filter(p => p.start >= 0 && p.end - p.start >= 0.05)
    .slice(0, max);
}
