/**
 * "Trailer of each film" Reels: for a post about several films, the best shots of each film's trailer (picked
 * automatically) are joined with transitions — optionally each film's own slide as a title card before its shots —
 * ready for your voice-over. Built in two steps so memory stays low with many trailers:
 *  1. every segment (a clip or a card) → identical intermediate MP4 (1080×1920, 30 fps, AAC 48 kHz stereo)
 *  2. one pass joins them with xfade / acrossfade (or hard cuts) + optional music.
 * This is the "mix" engine of the one Reel maker: any pictures (post slides, story slides, your pictures, the
 * signature card) and any trailer shots, in any order.
 */
import { transitionDef } from './pro-core';
import { transitionLook, whooshGraph } from './pro-ffmpeg';
import { TRANSITIONS, Transition, transitionAt } from './reels.util';
import { REEL, Size, fitOnBlur } from './shape.util';

const even = (n: number) => Math.round(n / 2) * 2;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

export type MultiStyle = 'smooth' | 'punchy' | 'cinematic' | 'dynamic' | 'cuts';
export const MULTI_STYLES: MultiStyle[] = ['smooth', 'punchy', 'cinematic', 'dynamic', 'cuts'];

/** A transition between two segments: an ffmpeg xfade name + seconds (0 = hard cut). */
export interface Join { type: string; d: number; whoosh?: boolean }
const DYNAMIC = ['slideleft', 'zoomin', 'circleopen', 'wipeleft', 'smoothleft', 'radial'];

/** `film` = the next segment starts a new film (or its card); otherwise it's another shot of the same film. */
export function joinFor(style: MultiStyle, film: boolean, n: number): Join {
  switch (style) {
    case 'smooth': return film ? { type: 'fade', d: 0.5 } : { type: 'fade', d: 0.3 };
    case 'punchy': return film ? { type: 'fadewhite', d: 0.25 } : { type: 'cut', d: 0 };
    case 'cinematic': return film ? { type: 'fadeblack', d: 0.7 } : { type: 'fadeblack', d: 0.4 };
    case 'dynamic': return film ? { type: 'fadeblack', d: 0.45 } : { type: DYNAMIC[n % DYNAMIC.length], d: 0.3 };
    default: return { type: 'cut', d: 0 };
  }
}

export interface ClipSeg { kind: 'clip'; file: string; start: number; len: number; hasAudio: boolean; film: number; /** this shot's own size: 'fill', or a zoom (1 = whole shot) — else the Reel's setting */ size?: 'fill' | number;
  /** the finale: slow motion (0.5–1 = speed; the shot still lasts `len`), a hard cut into it (build-up cuts) */
  speed?: number; cutIn?: boolean;
  /** the trailer's black bars (letterbox) — the picture inside them; made from film stills (nothing to clean) */
  bars?: Bars | null; stills?: boolean;
  /** the trailer's size (pixels) */
  src?: { w: number; h: number };
  /** full screen following a face: [seconds into the clip, 0–1 across the picture] */
  follow?: Array<[number, number]> }

/* ───────────── cleaning up trailer shots: black bars, burned-in subtitles, clarity ───────────── */

/** The picture inside a trailer's black bars (ffmpeg cropdetect). */
export interface Bars { w: number; h: number; x: number; y: number }
export type Clarity = 'off' | 'natural' | 'strong';
export const isClarity = (v: unknown): v is Clarity => v === 'off' || v === 'natural' || v === 'strong';

/** The bars ffmpeg found (its last, steadiest guess) — only when they're real bars (≥ 5% of the frame), else null. */
export function parseBars(stderr: string, src?: { w: number; h: number }): Bars | null {
  const all = [...stderr.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
  const m = all[all.length - 1];
  if (!m || !src) return null;
  const [w, h, x, y] = m.slice(1, 5).map(Number);
  if (w < src.w * 0.5 || h < src.h * 0.5) return null; // a dark scene, not bars
  if (w > src.w * 0.95 && h > src.h * 0.95) return null;
  return { w, h, x, y };
}

/** Before framing: trim the bars, cut off the bottom strip (burned-in subtitles), clean the noise (clarity). */
export function cleanPre(s: { bars?: Bars | null; stills?: boolean }, o: { trimBars?: boolean; subs?: number; clarity?: Clarity }): string[] {
  const f: string[] = [];
  if (!s.stills && o.trimBars !== false && s.bars) f.push(`crop=${s.bars.w}:${s.bars.h}:${s.bars.x}:${s.bars.y}`);
  const sub = Math.max(0, Math.min(0.3, o.subs || 0));
  if (!s.stills && sub > 0) f.push(`crop=iw:'trunc(ih*${(1 - sub).toFixed(3)}/2)*2':0:0`);
  if (o.clarity === 'natural') f.push('hqdn3d=1.5:1.5:4:4');
  if (o.clarity === 'strong') f.push('hqdn3d=2.5:2.5:6:6', 'deband');
  return f;
}
/** The picture left after the clean-up cut (pixels of the trailer), or null when nothing is cut. */
export function cutSize(s: { bars?: Bars | null; stills?: boolean; src?: { w: number; h: number } }, o: { trimBars?: boolean; subs?: number }): { w: number; h: number } | null {
  if (!s.src || s.stills) return null;
  const b = o.trimBars !== false && s.bars ? s.bars : null;
  const w = b ? b.w : s.src.w;
  const sub = Math.max(0, Math.min(0.3, o.subs || 0));
  const h = Math.round((b ? b.h : s.src.h) * (1 - sub));
  return w < s.src.w || h < s.src.h ? { w, h } : null;
}

/** After framing: sharpen at the Reel's size, a touch more contrast / colour. */
export function clarityPost(c?: Clarity): string {
  if (c === 'natural') return 'cas=0.45,eq=contrast=1.04:saturation=1.08,';
  if (c === 'strong') return 'cas=0.8,unsharp=5:5:0.35:3:3:0,eq=contrast=1.07:saturation=1.12:gamma=0.98,';
  return '';
}
export interface CardSeg {
  kind: 'card'; file: string; len: number; film: number;
  /** the finale: the last frame of segment `freezeOf` frozen, pushed in, with a flash and a deep hit */
  freezeOf?: number;
  /** the finale: the film's title on black, faded in from black */
  finale?: boolean;
}
export type Seg = ClipSeg | CardSeg;

const NORM = 'fps=30,format=yuv420p,setsar=1,settb=AVTB';
/** pieces in between: near-lossless (only the final join loses anything) */
const ENC = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-r', '30', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2'];
/** the finished Reel: high quality for Instagram (same as the smart edit) */
export const FINAL = ['-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-maxrate', '16M', '-bufsize', '32M', '-profile:v', 'high', '-level', '4.2', '-r', '30', '-pix_fmt', 'yuv420p',
  '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2'];

/** How a picture (card) moves: push in (default), pull out, slow pan, or still. */
export type CardMotion = 'in' | 'out' | 'pan' | 'none';
export interface SegExtra {
  /** transparent 1080×1920 PNG laid over trailer shots (title & handle on top) */
  overlay?: string | null;
  motion?: CardMotion;
  /** half of a split piece: seconds of the whole piece before and after it — the slow move goes on, the sound isn't faded at the cut */
  part?: [number, number];
  /** a picture's sound: the trailer carrying on under it (from `start` in `file`) */
  bed?: SoundBed | null;
  /** the video's shape (default the 9:16 Reel) */
  size?: Size;
  /** trailer shots in "fit": 1 = the whole shot, more = bigger (cropped to the frame) */
  zoom?: number;
  /** trailer shots: trim black bars (default yes), cut off the bottom strip (0–0.3 of the height, burned-in subtitles), clarity */
  trimBars?: boolean;
  subs?: number;
  clarity?: Clarity;
}

export interface SoundBed { file: string; start: number }
/** pictures play this much quieter than the shots (the sound carries on underneath) */
export const BED_VOLUME = 0.75;

/**
 * The sound under each picture, so slides between shots aren't silent: the trailer carries on from where the shot
 * before ended (pictures in a row continue one after another); pictures before the first shot get the seconds
 * leading into it. Shots without sound (film stills) stop it — until the next shot with sound.
 */
export function soundBeds(segs: Array<{ kind: Seg['kind']; file: string; len: number; start?: number; hasAudio?: boolean; speed?: number; freezeOf?: number }>): Array<SoundBed | null> {
  const out: Array<SoundBed | null> = segs.map(() => null);
  let cur: SoundBed | null = null;
  let seenSound = false;
  segs.forEach((s, i) => {
    if (s.kind === 'clip') {
      cur = s.hasAudio ? { file: s.file, start: (s.start || 0) + s.len * (s.speed || 1) } : null;
      seenSound ||= !!s.hasAudio;
    } else if (cur) {
      // a freeze frame has its own sound (the hit); the trailer carries on after it
      if (s.freezeOf === undefined) out[i] = { ...cur };
      cur.start += s.len;
    }
  });
  // the pictures before the first shot with sound: the moments leading into it
  const first = segs.findIndex(s => s.kind === 'clip' && s.hasAudio);
  if (first > 0 && seenSound) {
    const lead = segs.slice(0, first);
    if (lead.every(s => s.kind === 'card')) {
      const total = lead.reduce((a, s) => a + s.len, 0);
      let t = Math.max(0, (segs[first].start || 0) - total);
      lead.forEach((s, i) => { out[i] = { file: segs[first].file, start: t }; t += s.len; });
    }
  }
  return out;
}

function cardMove(m: CardMotion, len: string, { w: W, h: H }: Size = REEL, part?: [number, number]): string {
  const p = part ? `(t+${part[0]})/${r3(Number(len) + part[0] + part[1])}` : `t/${len}`;
  const even = (n: number) => Math.round(n / 2) * 2;
  // the crop is told where the middle is for every picture (it only looks at the size once, so it drifted to a corner)
  const zoom = (k: string) => { const side = (n: number) => `trunc(${n}*${k}/2)*2`; return `scale=w='${side(W)}':h='${side(H)}':eval=frame,crop=${W}:${H}:x='(${side(W)}-${W})/2':y='(${side(H)}-${H})/2',`; };
  switch (m) {
    case 'out': return zoom(`(1.05-0.05*${p})`);
    case 'pan': return `scale=${even(W * 1.08)}:-2,crop=${W}:${H}:x='(iw-ow)*${p}':y='(ih-oh)/2',`;
    case 'none': return '';
    default: return zoom(`(1+0.05*${p})`);
  }
}

/**
 * The crop's left edge (ffmpeg expression of t) that keeps a face in a tall frame: the face's place goes from point to
 * point in straight lines, and the frame never leaves the picture.
 */
export function followX(points: Array<[number, number]>): string {
  const p = points.slice(0, 240);
  const at = (x: number) => `(${x.toFixed(3)}*iw-ow/2)`;
  let e = at(p[p.length - 1][1]);
  for (let i = p.length - 2; i >= 0; i--) {
    const [t0, x0] = p[i];
    const [t1, x1] = p[i + 1];
    const d = Math.max(0.01, t1 - t0);
    e = `if(lt(t\\,${t1.toFixed(2)})\\,(${x0.toFixed(3)}+(${(x1 - x0).toFixed(3)})*(t-${t0.toFixed(2)})/${d.toFixed(2)})*iw-ow/2\\,${e})`;
  }
  return `max(0\\,min(iw-ow\\,${p.length > 1 ? e : at(p[0][1])}))`;
}

/** Step 1: one segment → intermediate MP4. Trailer clips: blurred-background "fit" or cropped "fill"; cards: the slide with a slow move. */
export function segArgs(s: Seg, framing: 'fit' | 'fill', trailerVolume: number, out: string, extra: SegExtra = {}): string[] {
  const size = extra.size || REEL;
  const { w: W, h: H } = size;
  const zoom = Math.max(1, Math.min(3, extra.zoom || 1));
  const len = r3(s.len).toString();
  const [before, after] = extra.part || [0, 0];
  /** sound faded in and out against clicks, but not where a piece was split */
  const fades = (i: number, o: number) => `${before ? '' : `,afade=t=in:d=${i}`}${after ? '' : `,afade=t=out:st=${Math.max(0, s.len - o).toFixed(2)}:d=${o}`}`;
  const f: string[] = [];
  const args = ['-hide_banner', '-loglevel', 'error', '-y'];
  if (s.kind === 'clip') {
    // slow motion: less of the trailer, stretched to the shot's length (sound slowed too)
    const sp = s.speed && s.speed < 1 ? Math.max(0.5, s.speed) : 1;
    args.push('-threads', '2', '-ss', r3(s.start).toString(), '-t', r3(Math.max(0.25, s.len * sp)).toString(), '-i', s.file); // a very short one reads on a little, so there is always a picture
    const ov = extra.overlay;
    if (ov) args.push('-i', ov);
    const v = ov ? '[v0]' : '[v]';
    const pre = [...cleanPre(s, extra), ...(sp < 1 ? [`setpts=(PTS-STARTPTS)/${sp}`] : s.len < 0.25 ? ['setpts=PTS-STARTPTS'] : [])];
    const src = pre.length ? '[sv]' : '[0:v]';
    const post = clarityPost(extra.clarity);
    // a sharper scaler for the trailer picture (it's usually made bigger)
    const sf = ':flags=lanczos';
    // full screen after black bars / the subtitle strip were cut off: as big as full screen always was (the whole
    // trailer frame covering the Reel) — not zoomed further into what's left (that went soft); the cut-off parts show
    // the blurred background
    const cut = framing === 'fill' && s.src ? cutSize(s, extra) : null;
    if (framing === 'fill' && !cut) f.push(`${src}scale=${W}:${H}:force_original_aspect_ratio=increase${sf},crop=${W}:${H}${s.follow?.length && sp === 1 ? `:x='${followX(s.follow)}':y='(ih-oh)/2'` : ''},${post}${NORM}${v}`);
    else {
      f.push(`${src}split=2[b][g]`);
      f.push(`[b]scale=${even(W / 4)}:${even(H / 4)}:force_original_aspect_ratio=increase,crop=${even(W / 4)}:${even(H / 4)},gblur=sigma=10,eq=brightness=-0.25,scale=${W}:${H}[bb]`);
      // the shot whole (zoom 1), or bigger — cropped to the frame
      const sc = cut ? Math.max(W / s.src!.w, H / s.src!.h) : 0;
      const big = cut ? `scale=${even(cut.w * sc)}:${even(cut.h * sc)}${sf},crop='min(iw,${W})':'min(ih,${H})'`
        : zoom > 1 ? `scale=${even(W * zoom)}:${even(H * zoom)}:force_original_aspect_ratio=decrease:force_divisible_by=2${sf},crop='min(iw,${W})':'min(ih,${H})'`
          : `scale=${W}:${H}:force_original_aspect_ratio=decrease:force_divisible_by=2${sf}`;
      f.push(`[g]${big}[gg]`, `[bb][gg]overlay=(W-w)/2:(H-h)/2,${post}${NORM}${v}`);
    }
    // the title layer is drawn 1080×1920: in another shape it's fitted in the middle
    if (ov) f.push(`[1:v]format=rgba,scale=${W}:${H}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black@0[ov]`, `[v0][ov]overlay=0:0:format=auto,${NORM}[v]`);
    if (pre.length) f.unshift(`[0:v]${pre.join(',')}[sv]`);
    if (s.hasAudio) f.push(`[0:a]${sp < 1 ? `atempo=${sp},` : ''}aresample=48000,aformat=channel_layouts=stereo,volume=${trailerVolume.toFixed(2)},apad,atrim=0:${len}${fades(0.04, 0.06)}[a]`);
    else f.push(`anullsrc=r=48000:cl=stereo,atrim=0:${len}[a]`);
  } else {
    // read a little longer than it shows: a single picture would get lost in the filters (the end is cut exactly by -t below)
    args.push('-loop', '1', '-framerate', '30', '-t', r3(s.len + 0.2).toString(), '-i', s.file);
    const bed = trailerVolume > 0 ? extra.bed : null;
    if (bed) args.push('-ss', r3(bed.start).toString(), '-t', len, '-i', bed.file);
    f.push(fitOnBlur('[0:v]', size, `,${cardMove(extra.motion || 'in', len, size, extra.part)}${NORM}[v]`, 's'));
    if (bed) f.push(`[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=${(trailerVolume * BED_VOLUME).toFixed(2)},apad,atrim=0:${len}${fades(0.12, 0.12)}[a]`);
    else f.push(`anullsrc=r=48000:cl=stereo,atrim=0:${len}[a]`);
  }
  args.push('-filter_complex', f.join(';'), '-map', '[v]', '-map', '[a]', '-t', len, ...ENC, out);
  return args;
}

/** Seconds of the finished Reel (transitions overlap neighbouring segments). */
export function multiSeconds(lens: number[], joins: Join[]): number {
  return r3(lens.reduce((a, l) => a + l, 0) - joins.reduce((a, j) => a + j.d, 0));
}

/** A style preset, or one of the slide Reel's transitions (the same list everywhere in the Reel maker). */
export type JoinStyle = MultiStyle | Transition;
export const isJoinStyle = (s: unknown): s is JoinStyle => MULTI_STYLES.includes(s as MultiStyle) || TRANSITIONS.includes(s as Transition);

/** The transitions between segments (joins[i] sits between seg i and i+1), never longer than 40 % of either neighbour. */
/**
 * The finale's joins: hard cuts into the build-up shots and into the freeze frame (impact), a slow fade through black
 * into the title card. Everything else as planned.
 */
export function finaleJoins(segs: Seg[], joins: Join[]): Join[] {
  return joins.map((j, i) => {
    const next = segs[i + 1];
    if ((next.kind === 'clip' && next.cutIn) || (next.kind === 'card' && next.freezeOf !== undefined)) return { type: 'cut', d: 0 };
    if (next.kind === 'card' && next.finale) return { type: 'fadeblack', d: r3(Math.min(0.8, segs[i].len * 0.4, next.len * 0.4)) };
    return j;
  });
}

/** A deep cinematic hit (generated — no sound files): a falling sub tone + a short burst of noise. */
export const BOOM = `aevalsrc=exprs='0.85*sin(2*PI*t*(34+80*exp(-7*t)))*exp(-2.4*t)+0.3*(random(0)*2-1)*exp(-16*t)':s=48000`;

/** The freeze frame: the shot's last frame, pushed in quickly, a white flash, a deep hit. */
export function freezeArgs(frame: string, len: number, size: Size, out: string, hit: number): string[] {
  const L = r3(len).toString();
  const frames = Math.round(len * 30);
  const f = [
    `[0:v]scale=${size.w * 2}:${size.h * 2},zoompan=z='1+0.16*(1-pow(1-on/${frames},3))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${size.w}x${size.h}:fps=30,`
      + `eq=contrast=1.12:saturation=0.85,fade=t=in:st=0:d=0.22:color=white,${NORM}[v]`,
    hit > 0 ? `[1:a]pan=stereo|c0=c0|c1=c0,volume=${hit.toFixed(2)},atrim=0:${L},afade=t=out:st=${Math.max(0, len - 0.3).toFixed(2)}:d=0.3[a]` : `anullsrc=r=48000:cl=stereo,atrim=0:${L}[a]`,
  ];
  return ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-framerate', '30', '-t', L, '-i', frame, ...(hit > 0 ? ['-f', 'lavfi', '-t', L, '-i', BOOM] : []),
    '-filter_complex', f.join(';'), '-map', '[v]', '-map', '[a]', '-t', L, ...ENC, out];
}

/** `cleanCuts`: two of your own clips next to each other are simply cut (a split stays invisible, nothing is lost to a fade). */
export function planJoins(segs: Array<Seg & { own?: number }>, style: JoinStyle, cleanCuts = true): Join[] {
  const mine = (s: Seg & { own?: number }) => s.kind === 'clip' && s.own !== undefined;
  const joins: Join[] = [];
  for (let i = 0; i + 1 < segs.length; i++) {
    if (cleanCuts && mine(segs[i]) && mine(segs[i + 1])) { joins.push({ type: 'cut', d: 0 }); continue; }
    const big = segs[i + 1].film !== segs[i].film || segs[i + 1].kind === 'card' || segs[i].kind === 'card';
    const j: Join = MULTI_STYLES.includes(style as MultiStyle)
      ? joinFor(style as MultiStyle, big, i)
      : style === 'none' ? { type: 'cut', d: 0 } : { type: transitionAt(style as Transition, i), d: big ? 0.5 : 0.35 };
    const cap = Math.min(segs[i].len, segs[i + 1].len) * 0.4;
    joins.push(j.d > cap ? { ...j, d: r3(cap) } : j);
  }
  return joins;
}

/** Step 2: join the intermediate files; optional quiet music under everything; 1.5 s fade-out at the end. */
export function joinArgs(files: string[], lens: number[], joins: Join[], music: { path: string; start: number; volume: number; fadeOut?: number; /** quieter between these seconds (you're talking): from, to, how loud (0.3) */ duck?: Array<[number, number, number?]> } | null, out: string, look: { effect?: string | null; /** something still goes over it: a quick, nearly lossless copy */ draft?: boolean; /** fade at the end when there's no music */ fadeOut?: number; /** the video's size: every piece is made exactly this (and the same pixels / colours / sound) before joining */ size?: Size } = {}): string[] {
  const z = look.size || REEL;
  const args = ['-hide_banner', '-loglevel', 'error', '-y'];
  // Each piece is opened by the join itself, when its turn comes. As normal inputs they are all read at once and wait in
  // memory: a Reel of 20 and more pieces needed over 10 GB, and failed.
  // (The last picture is held a moment and cut to length: a piece of a single picture would get lost otherwise.)
  const src = files.map(p => `'${p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "'\\\\\\''")}'`);
  // one clock for every input: xfade refuses inputs whose timebase differs (e.g. after a hard-cut concat)
  // every piece made identical (size, pixel shape, colour range, frame rate, sound format) — one odd piece (a frozen
  // frame from a JPEG, a trailer with unusual sound) must never break the joins
  const f: string[] = files.map((_, i) => `movie=${src[i]}:dec_threads=2,tpad=stop=3:stop_mode=clone,scale=${z.w}:${z.h}:out_range=tv,setsar=1,fps=30,format=yuv420p,settb=AVTB,setpts=PTS-STARTPTS,trim=duration=${r3(lens[i])}[s${i}]`);
  // the sound exactly as long as the picture: its file is a little longer (whole blocks), and that would push the next piece back
  files.forEach((_, i) => f.push(`amovie=${src[i]}:dec_threads=1,aresample=48000,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,asetpts=PTS-STARTPTS,apad,atrim=0:${r3(lens[i])}[n${i}]`));
  let v = '[s0]';
  let a = '[n0]';
  let acc = lens[0];
  const swish: string[] = [];
  for (let i = 1; i < files.length; i++) {
    const j = joins[i - 1];
    if (j.d > 0) {
      const pro = transitionLook(j.type, r3(acc - j.d), j.d);
      f.push(`${v}[s${i}]xfade=transition=${transitionDef(j.type)?.base || j.type}:duration=${j.d}:offset=${r3(acc - j.d)}${pro ? `,${pro},format=yuv420p,settb=AVTB` : ''}[v${i}]`);
      f.push(`${a}[n${i}]acrossfade=d=${j.d}[a${i}]`);
      acc += lens[i] - j.d;
    } else {
      f.push(`${v}${a}[s${i}][n${i}]concat=n=2:v=1:a=1[cv${i}][a${i}]`, `[cv${i}]settb=AVTB[v${i}]`);
      acc += lens[i];
    }
    if (j.whoosh) { swish.push(`[w${i}]`); f.push(whooshGraph(j.d, r3(acc - lens[i]), `[w${i}]`)); }
    v = `[v${i}]`;
    a = `[a${i}]`;
  }
  if (swish.length) { f.push(`${a}${swish.join('')}amix=inputs=${swish.length + 1}:duration=first:normalize=0[sw]`); a = '[sw]'; }
  const total = r3(acc);
  const fd = Math.min(5, Math.max(0, music?.fadeOut ?? look.fadeOut ?? 1.5));
  const fade = fd > 0 ? `afade=t=out:st=${Math.max(0, total - fd).toFixed(2)}:d=${fd}` : 'anull';
  f.push(`${v}${look.effect ? `${look.effect},` : ''}format=yuv420p[vout]`);
  if (music) {
    args.push('-stream_loop', '-1', '-ss', String(music.start), '-i', music.path);
    f.push(`[0:a]aresample=48000,aformat=channel_layouts=stereo,volume=${music.volume.toFixed(2)}${(music.duck || []).map(([x, y, v = 0.3]) => `,volume=${v}:enable='between(t,${x},${y})'`).join('')},atrim=0:${total}[mu]`);
    f.push(`${a}[mu]amix=inputs=2:duration=first:normalize=0,${fade}[aout]`);
  } else f.push(`${a}${fade}[aout]`);
  args.push('-filter_complex', f.join(';'), '-map', '[vout]', '-map', '[aout]', '-t', String(total), ...(look.draft ? ENC : FINAL), '-movflags', '+faststart', out);
  return args;
}

/* ───────────── film stills → moving shots (when there's no trailer file) ───────────── */

export const STILL_W = 1280;
export const STILL_H = 720;

/**
 * Official stills of a film → one silent 16:9 clip: every still is shown `len` seconds with its own slow move
 * (push in, drift right, pull out, drift left), hard cuts between them. Used exactly like a trailer afterwards.
 */
export function stillsArgs(images: string[], lens: number | number[], out: string): string[] {
  const args = ['-hide_banner', '-loglevel', 'error', '-y'];
  /** seconds on screen for picture i (one length for all, or one per picture) */
  const L = (i: number) => Math.round((Array.isArray(lens) ? lens[i] ?? lens[lens.length - 1] ?? 2.4 : lens) * 1000) / 1000;
  images.forEach((f, i) => args.push('-loop', '1', '-framerate', '30', '-t', String(L(i)), '-i', f));
  const bw = Math.round((STILL_W * 1.1) / 2) * 2;
  const bh = Math.round((STILL_H * 1.1) / 2) * 2;
  const f = images.map((_, i) => {
    const len = L(i);
    const big = `[${i}:v]scale=${bw}:${bh}:force_original_aspect_ratio=increase,crop=${bw}:${bh}`;
    const move = [
      `scale=w='trunc(${bw}*(1+0.1*t/${len})/2)*2':h=-2:eval=frame,crop=${STILL_W}:${STILL_H}`,
      `crop=${STILL_W}:${STILL_H}:x='(iw-ow)*t/${len}':y='(ih-oh)/2'`,
      `scale=w='trunc(${bw}*(1.1-0.1*t/${len})/2)*2':h=-2:eval=frame,crop=${STILL_W}:${STILL_H}`,
      `crop=${STILL_W}:${STILL_H}:x='(iw-ow)*(1-t/${len})':y='(ih-oh)/2'`,
    ][i % 4];
    return `${big},${move},fps=30,format=yuv420p,setsar=1[k${i}]`;
  });
  f.push(`${images.map((_, i) => `[k${i}]`).join('')}concat=n=${images.length}:v=1:a=0[v]`);
  args.push('-filter_complex', f.join(';'), '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-r', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out);
  return args;
}

/** Shots from a stills clip: `count` different stills spread over the clip, each `length` seconds (may run into the next still). */
export function stillClips(n: number, len: number, count: number, length: number): Array<{ start: number; end: number }> {
  const total = n * len;
  const k = Math.min(count, n);
  return Array.from({ length: k }, (_, i) => {
    const start = Math.round((Math.floor((i * n) / k) * len + 0.05) * 100) / 100;
    return { start, end: Math.round(Math.min(total, start + length) * 100) / 100 };
  });
}
