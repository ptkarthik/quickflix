/**
 * What lies over the Reel's main track: your video in a corner or half the screen, GIFs, pictures, texts and extra sounds,
 * each at its own time. Added in one pass over the joined Reel. While a "talking" layer plays, everything else gets quieter.
 */
import { FINAL } from './multi-trailer.util';
import { Fx, pulsePoints, readFx } from './pro-core';
import { FxFiles, blendOf, changesPicture, curveExpr, lookGraph, maskGraph, poseGraph, soundChain, zoomBy } from './pro-ffmpeg';
import type { Size } from './shape.util';

/** adjust = no picture of its own: its colour, effects and movement go over everything below it for a while */
export type LayerKind = 'video' | 'gif' | 'image' | 'sound' | 'adjust';
/** Where it sits: fractions of the frame (0–1). */
export interface Box { x: number; y: number; w: number; h: number }
export interface LayerSpec {
  kind: LayerKind;
  /** a file you have (see media.service), or `pic`: the number of an uploaded picture (texts) */
  ref?: string;
  pic?: number;
  /** when it starts on the timeline (seconds, before transitions) and how long it stays */
  at: number;
  len: number;
  /** where in its own file it starts */
  start: number;
  volume: number;
  box: Box;
  fit: 'cover' | 'contain';
  /** which part of a wide picture is seen when it fills: 0 = its left, 0.5 = the middle, 1 = its right */
  pan?: number;
  /** how much closer inside its box, 1–3 */
  near?: number;
  round: boolean;
  mirror: boolean;
  /** lower everything else while it plays */
  duck: boolean;
  /** colour, effects, movement, cut-out, sound */
  fx?: Fx | null;
  /** part of a longer block (a text whose words come one by one): seconds already played, and its whole length */
  from?: number; whole?: number;
  /** a film-title effect: `pic` holds many pictures, one after the other. The bytes of each, and for how many frames (30 a second) it shows */
  seq?: Array<[number, number]>;
  /** a `pic` that lies with the pictures (light behind a sticker), not over everything like a text */
  under?: boolean;
}
export interface ReadyLayer extends LayerSpec { file: string; hasAudio: boolean }

const num = (v: unknown, lo: number, hi: number, d: number) => { const n = typeof v === 'number' ? v : Number.NaN; return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
export const MAX_LAYERS = 1500;
/** the loudest moment stays below the limit, also between two samples: phones and Instagram turn those into crackle */
const LOUDEST = 'aresample=192000,alimiter=limit=0.8:level=0:attack=2:release=60,aresample=48000';
/** so many go on in one pass; more would be too long a command and too much memory */
export const IN_ONE_PASS = 90;
/** Many layers in several passes. The look of the whole Reel goes on once: under the first text, else in the last pass. */
export function passes<T extends { pic?: number; under?: boolean }>(order: T[], most = IN_ONE_PASS): Array<{ layers: T[]; master: boolean }> {
  const out: T[][] = [];
  for (let i = 0; i < order.length || !i; i += most) out.push(order.slice(i, i + most));
  const text = out.findIndex(l => l.some(x => x.pic !== undefined && !x.under));
  return out.map((layers, i) => ({ layers, master: i === (text < 0 ? out.length - 1 : text) }));
}

export function readLayers(raw: unknown): LayerSpec[] {
  return (Array.isArray(raw) ? raw : []).slice(0, MAX_LAYERS).flatMap((x: Record<string, unknown>): LayerSpec[] => {
    const kind = x?.kind as LayerKind;
    if (!['video', 'gif', 'image', 'sound', 'adjust'].includes(kind)) return [];
    const ref = typeof x.ref === 'string' ? x.ref : undefined;
    const pic = Number.isInteger(x.pic) && (x.pic as number) >= 0 ? (x.pic as number) : undefined;
    const len = num(x.len, 0, 600, 0);
    if ((!ref && pic === undefined && kind !== 'adjust') || len < 0.01) return [];
    const b = (x.box || {}) as Record<string, unknown>;
    const w = num(b.w, 0.02, 1, 1);
    const h = num(b.h, 0.01, 1, 1);
    return [{
      kind, ref, pic, at: num(x.at, 0, 600, 0), len, start: num(x.start, 0, 36000, 0), volume: num(x.volume, 0, 2, 1),
      box: { w, h, x: num(b.x, 0, 1 - w, 0), y: num(b.y, 0, 1 - h, 0) },
      fit: x.fit === 'contain' ? 'contain' : 'cover', ...(typeof x.pan === 'number' ? { pan: num(x.pan, 0, 1, 0.5) } : {}), ...(typeof x.near === 'number' && x.near > 1 ? { near: num(x.near, 1, 3, 1) } : {}), round: x.round === true, mirror: x.mirror === true, duck: x.duck === true, fx: readFx(x.fx), from: num(x.from, 0, 600, 0) || undefined, whole: num(x.whole, 0, 600, 0) || undefined, seq: readSeq(x.seq), under: x.under === true || undefined,
    }];
  });
}

function readSeq(raw: unknown): LayerSpec['seq'] {
  if (!Array.isArray(raw) || !raw.length || raw.length > 4000) return undefined;
  const ok = raw.every(x => Array.isArray(x) && x.length === 2 && Number.isInteger(x[0]) && x[0] > 0 && Number.isInteger(x[1]) && x[1] > 0);
  return ok && raw.reduce((n, x) => n + x[1], 0) <= 18000 ? (raw as Array<[number, number]>) : undefined;
}
/** what an uploaded picture is, by its first bytes */
export const pictureExt = (b: Buffer) => (b.subarray(0, 4).toString('latin1') === 'RIFF' ? 'webp' : b[0] === 0xff ? 'jpg' : 'png');
/** Many pictures in one file → which picture (from, to: bytes) each frame shows. One picture only, or not what it says: null. */
export function seqFrames(seq: LayerSpec['seq'], bytes: number): Array<[number, number]> | null {
  if (!seq || seq.length < 2 || seq.reduce((n, x) => n + x[0], 0) !== bytes) return null;
  let at = 0;
  return seq.flatMap(([size, times]) => { const one: [number, number] = [at, at += size]; return Array.from({ length: times }, () => one); });
}

/**
 * A time on the timeline (pieces end to end) → the same moment in the finished Reel, where transitions overlap
 * neighbouring pieces. `joins[i]` = seconds shared by piece i and i+1.
 */
export function toReelTime(t: number, lens: number[], joins: number[]): number {
  let plan = 0;
  let shift = 0;
  for (let i = 0; i < lens.length; i++) {
    if (t < plan + lens[i] || i === lens.length - 1) break;
    plan += lens[i];
    shift += joins[i] || 0;
  }
  return r3(Math.max(0, t - shift));
}

/** The layers as they'll be played: inside the Reel, never past its end. `total` = seconds of the finished Reel. */
export function placeLayers(list: ReadyLayer[], lens: number[], joins: number[], total: number): ReadyLayer[] {
  return list.flatMap(l => {
    const at = toReelTime(l.at, lens, joins);
    const len = r3(Math.min(l.len, total - at));
    return len >= 0.01 ? [{ ...l, at, len }] : [];
  });
}

/** A slow filter (blur, colours) works only while its effect shows, not on the whole Reel. Filters that can't be switched stay as they are. */
export const onlyWhile = (f: string, at: number, len: number) => f.replace(/^((?:\[\w+\])(?:gblur|lut3d|boxblur|unsharp|hue|eq|colorbalance)=[^,;'"\[\]]*)(\[\w+\])$/, (_, a: string, b: string) => `${a}:enable='between(t,${r3(Math.max(0, at - 0.05))},${r3(at + len + 0.05)})'${b}`);

/**
 * One pass: the Reel + what lies on it, in order (the last one on top), + the look of the whole Reel under the texts.
 * Sounds are mixed and kept from clipping.
 */
export function layerArgs(base: string, layers: ReadyLayer[], size: Size, total: number, out: string, o: { files: FxFiles; /** the whole Reel */ master?: Fx | null; /** more passes follow: nearly lossless */ draft?: boolean }): string[] {
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-i', base];
  const f: string[] = [];
  const { files, master } = o;
  let v = '[0:v]';
  let done = false;
  const masterLook = () => {
    if (done) return;
    done = true;
    // a small push on the beats of the music (texts on top stay still)
    if (master?.pulse?.length) { f.push(`${v}${zoomBy(curveExpr([[0, 1], ...pulsePoints(master.pulse).filter(p => p[0] > 0), [total + 1, 1]]), size.w, size.h)}[mpl]`); v = '[mpl]'; }
    if (changesPicture(master && { ...master, pulse: undefined })) { f.push(...lookGraph(master, v, '[mst]', files, size)); v = '[mst]'; }
  };
  const duck = layers.filter(l => l.duck && l.hasAudio && l.volume > 0).map(l => `volume=0.3:enable='between(t,${l.at},${r3(l.at + l.len)})'`);
  f.push(`[0:a]aresample=48000,aformat=channel_layouts=stereo${duck.length ? `,${duck.join(',')}` : ''}[a0]`);
  const sounds = ['[a0]'];
  let n = 0;
  layers.forEach((l, i) => {
    if (l.kind === 'adjust') {
      const at = { w: size.w, h: size.h, cx: size.w / 2, cy: size.h / 2, at: l.at, len: l.len, size };
      f.push(`${v}split[k${i}][j${i}]`, ...lookGraph(l.fx, `[j${i}]`, `[q${i}]`, files, size).map(x => onlyWhile(x, l.at, l.len)), ...poseGraph(l.fx, `[q${i}]`, `[k${i}]`, `[o${i}]`, files, at));
      v = `[o${i}]`;
      return;
    }
    n++;
    const len = String(l.len);
    /** read a little longer than it shows (a single picture would get lost); it's only shown and heard while it lasts */
    const read = String(r3(l.len + 0.2));
    const alphaWebm = l.kind === 'gif' && l.file.endsWith('.webm');
    if (l.seq) args.push('-framerate', '30', '-t', read, '-i', l.file);
    else if (l.kind === 'image' || (l.kind === 'gif' && l.file.endsWith('.png'))) args.push('-loop', '1', '-framerate', '30', '-t', read, '-i', l.file);
    else if (l.kind === 'gif') args.push(...(alphaWebm ? ['-c:v', 'libvpx-vp9'] : []), '-stream_loop', '-1', '-t', read, '-i', l.file);
    else args.push('-ss', String(r3(l.start)), '-t', read, '-i', l.file);
    if (l.kind !== 'sound') {
      if (l.pic !== undefined && !l.under) masterLook(); // texts stay clean: the Reel's look goes under them
      const fx = l.fx;
      const w = even(l.box.w * size.w);
      const h = l.round ? w : even(l.box.h * size.h);
      const shape = l.round ? 'circle' : fx?.shape;
      const bd = fx?.border && !fx.chroma && l.kind === 'video' ? Math.min(Math.round((fx.border * size.w) / 1080), Math.round(w / 4), Math.round(h / 4)) : 0;
      const iw = even(w - 2 * bd);
      const ih = even(h - 2 * bd);
      const own = l.kind !== 'video'; // has see-through parts of its own
      const fit = l.fit === 'contain' && !l.round ? `scale=${iw}:${ih}:force_original_aspect_ratio=decrease:force_divisible_by=2,format=rgba,pad=${iw}:${ih}:(ow-iw)/2:(oh-ih)/2:color=black@0` : `scale=${even(iw * (l.near || 1))}:${even(ih * (l.near || 1))}:force_original_aspect_ratio=increase,crop=${iw}:${ih}${l.pan === undefined ? '' : `:(iw-ow)*${r3(l.pan)}:(ih-oh)/2`}`;
      f.push(`[${n}:v]fps=30,${l.mirror ? 'hflip,' : ''}${fit},setsar=1[i${n}]`);
      // the picture itself (colour, effects) and, apart from it, what is see-through
      const alphas: string[] = [];
      let pic = `[i${n}]`;
      const step = (filter: string, to: string) => { f.push(`${pic}${filter}${to}`); pic = to; };
      if (own || fx?.chroma) {
        f.push(`${pic}split[c${n}][t${n}]`);
        pic = `[c${n}]`;
        f.push(`[t${n}]${fx?.chroma ? `format=yuva444p,chromakey=${fx.chroma.replace('#', '0x')}:${((fx.chromaSim ?? 16) / 100).toFixed(2)}:${((fx.chromaSoft ?? 8) / 100).toFixed(2)},` : 'format=rgba,'}alphaextract[x${n}]`);
        alphas.push(`[x${n}]`);
      }
      if (fx?.chroma) {
        const [r, g, b] = [1, 3, 5].map(k => parseInt(fx.chroma!.slice(k, k + 2), 16));
        if (Math.max(g, b) > r) step(`format=rgba,despill=type=${g >= b ? 'green' : 'blue'}:mix=0.5:expand=0`, `[d${n}]`);
      }
      if (changesPicture(fx)) { f.push(...lookGraph(fx, pic, `[g${n}]`, files, { w: iw, h: ih })); pic = `[g${n}]`; }
      const mask = maskGraph(shape, `[m${n}]`, iw, ih, l.len, fx?.draw);
      if (mask) { f.push(mask); alphas.push(`[m${n}]`); }
      if (alphas.length === 2) { f.push(`${alphas[0]}format=gray[xg${n}]`, `${alphas[1]}format=gray[mg${n}]`, `[xg${n}][mg${n}]blend=all_mode=multiply:shortest=1[w${n}]`); alphas.splice(0, 2, `[w${n}]`); }
      if (alphas.length) { step('format=gbrp', `[y${n}]`); f.push(`${pic}${alphas[0]}alphamerge[z${n}]`); pic = `[z${n}]`; }
      if (bd) {
        f.push(`color=${(fx!.borderColor || '#ffffff').replace('#', '0x')}:s=${w}x${h}:r=30:d=${len},format=gbrp[e${n}]`, `[e${n}]${pic}overlay=${bd}:${bd}:shortest=1:format=gbrp[h${n}]`);
        pic = `[h${n}]`;
        const outer = maskGraph(shape, `[r${n}]`, w, h, l.len, fx?.draw);
        if (outer) { f.push(outer); step('format=gbrp', `[hh${n}]`); f.push(`${pic}[r${n}]alphamerge[uu${n}]`); pic = `[uu${n}]`; }
      }
      step(`setpts=PTS-STARTPTS+${l.at}/TB`, `[l${n}]`);
      const place = { w, h, cx: l.box.x * size.w + w / 2, cy: l.box.y * size.h + h / 2, at: l.at, len: l.len, size, from: l.from, whole: l.whole };
      const mix = blendOf(fx?.blend);
      if (mix) {
        // blended: first on a plain colour that changes nothing, then mixed with the picture below
        f.push(`color=${mix.none}:s=${size.w}x${size.h}:r=30:d=${r3(total)},format=gbrp[n${n}]`, ...poseGraph(fx, pic, `[n${n}]`, `[f${n}]`, files, place));
        f.push(`${v}format=gbrp[vb${n}]`, `[f${n}]format=gbrp[fb${n}]`);
        f.push(`[vb${n}][fb${n}]blend=all_mode=${mix.id}:enable='gte(t,${l.at})*lt(t,${r3(l.at + l.len)})'[o${i}]`);
      } else f.push(...poseGraph(fx, pic, v, `[o${i}]`, files, place));
      v = `[o${i}]`;
    }
    if (l.hasAudio && l.volume > 0 && (l.kind === 'video' || l.kind === 'sound')) {
      const ms = Math.round(l.at * 1000);
      f.push(`[${n}:a:0]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS,atrim=0:${len},volume=${l.volume.toFixed(2)}${soundChain(l.fx, l.len)}${l.fx?.part?.[0] ? '' : ',afade=t=in:d=0.03'}${l.fx?.part?.[1] ? '' : `,afade=t=out:st=${Math.max(0, l.len - 0.08).toFixed(2)}:d=0.08`},adelay=${ms}|${ms}[s${n}]`);
      sounds.push(`[s${n}]`);
    }
  });
  masterLook();
  if (master?.progress) {
    const bh = even(size.h * 0.007);
    f.push(`color=${master.progress.replace('#', '0x')}:s=${size.w}x${bh}:r=30:d=${r3(total)}[pb]`, `${v}[pb]overlay=x='-W+W*t/${r3(total)}':y=H-${bh}:eval=frame[pv]`);
    v = '[pv]';
  }
  f.push(`${v}format=yuv420p[vout]`);
  // several sounds at once must not clip
  f.push(sounds.length > 1 ? `${sounds.join('')}amix=inputs=${sounds.length}:duration=first:normalize=0${soundChain(master, total)},${LOUDEST}[aout]` : `[a0]anull${soundChain(master, total)},${LOUDEST}[aout]`);
  args.push('-filter_complex', f.join(';'), '-map', '[vout]', '-map', '[aout]', '-t', String(r3(total)), ...(o.draft ? FINAL.map((a, i) => (FINAL[i - 1] === '-crf' ? '12' : FINAL[i - 1] === '-maxrate' ? '60M' : FINAL[i - 1] === '-bufsize' ? '120M' : a)) : FINAL), '-movflags', '+faststart', out);
  return args;
}
