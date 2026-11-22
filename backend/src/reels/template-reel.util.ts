/**
 * A Reel made from a template with YOUR talking video: your face goes where the viral Short's creator was (full
 * screen, top / bottom half of a split, or a small corner window), the trailer shots — cut to the template's rhythm —
 * fill the film part, then zoom punch-ins, captions, GIFs and sound effects. Your voice leads; the trailer's sound
 * sits quietly under it.
 */
import { FPS, H, W } from './reels.util';
import { FunRender, funGraph } from './fun.util';
import type { FaceSpot, LayoutMode, LayoutSeg } from './reel-template.util';

const NORM_V = `fps=${FPS},format=yuv420p,setsar=1`;
const NORM_A = 'aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo';
const HALF = H / 2;
const PIP = { w: 360, h: 480, round: 420, margin: 40, top: 220, bottomGap: 430 };

export interface TemplateReelOptions {
  /** your talking video */
  talk: string;
  talkHasAudio: boolean;
  /** where in your video to start (s) */
  talkStart: number;
  seconds: number;
  /** the trailer, cut to the template's rhythm (may be empty: then only your face is used) */
  trailer: string | null;
  trailerHasAudio: boolean;
  clips: Array<{ start: number; end: number }>;
  /** how loud the trailer is under your voice (0–1) */
  trailerVolume: number;
  layout: LayoutSeg[];
  captions?: Array<{ path: string; start: number; end: number }>;
  fun?: FunRender[];
  zooms?: number[];
  fadeOut?: number;
}

const between = (segs: Array<{ from: number; to: number }>) => segs.map(s => `between(t,${s.from.toFixed(2)},${s.to.toFixed(2)})`).join('+') || '0';
const halfOf = (f: FaceSpot): 'top' | 'bottom' => (f.startsWith('top') ? 'top' : 'bottom');
const cornerOf = (f: FaceSpot): Exclude<FaceSpot, 'top' | 'bottom'> => (f === 'top' ? 'top-right' : f === 'bottom' ? 'bottom-right' : f);

/** Where a GIF panel goes at a moment: over the film part (never over your face). */
export function panelSpot(layout: LayoutSeg[], at: number): { x: number; y: number; w: number; h: number } {
  const seg = layout.find(s => at >= s.from && at < s.to) || layout[layout.length - 1];
  const w = 840, h = 560;
  const x = (W - w) / 2;
  if (seg?.mode === 'split') return { x, y: halfOf(seg.face) === 'top' ? HALF + (HALF - h) / 2 : (HALF - h) / 2, w, h };
  return { x, y: (H - h) / 2, w, h };
}

/** Only the layouts that can be made: without a trailer every part shows your face. */
export function usableLayout(layout: LayoutSeg[], seconds: number, hasFilm: boolean): LayoutSeg[] {
  const list = layout.length ? layout : [{ from: 0, to: seconds, mode: 'full' as LayoutMode, face: 'bottom' as FaceSpot, round: false }];
  return list
    .map(s => ({ ...s, from: Math.min(s.from, seconds), to: Math.min(s.to, seconds), mode: hasFilm ? s.mode : ('full' as LayoutMode) }))
    .map((s, i, a) => ({ ...s, to: i === a.length - 1 ? seconds : s.to }))
    .filter(s => s.to - s.from >= 0.1);
}

export function templateReelArgs(o: TemplateReelOptions, outPath: string): string[] {
  const S = o.seconds;
  const hasFilm = !!o.trailer && o.clips.length > 0;
  const layout = usableLayout(o.layout, S, hasFilm);
  const args = ['-y', '-hide_banner', '-loglevel', 'error'];
  args.push('-ss', o.talkStart.toFixed(3), '-t', S.toFixed(3), '-i', o.talk);
  if (hasFilm) for (const c of o.clips) args.push('-threads', '2', '-ss', c.start.toFixed(3), '-t', (c.end - c.start).toFixed(3), '-i', o.trailer!);
  let idx = 1 + (hasFilm ? o.clips.length : 0);
  const f: string[] = [];

  // what is shown where, and when
  const want = {
    talkFull: layout.filter(s => s.mode === 'full'),
    filmFull: layout.filter(s => s.mode === 'film' || s.mode === 'pip'),
    talkTop: layout.filter(s => s.mode === 'split' && halfOf(s.face) === 'top'),
    talkBottom: layout.filter(s => s.mode === 'split' && halfOf(s.face) === 'bottom'),
    pip: layout.filter(s => s.mode === 'pip'),
  };
  const filmTop = want.talkBottom; // split with you at the bottom → film on top
  const filmBottom = want.talkTop;

  // your video: full frame, half frame (a little above centre — faces sit high in selfie video), small window
  const talkUses: string[] = [];
  if (want.talkFull.length) talkUses.push('tf');
  if (want.talkTop.length) talkUses.push('tt');
  if (want.talkBottom.length) talkUses.push('tb');
  const corners = [...new Set(want.pip.map(s => `${cornerOf(s.face)}|${s.round ? 1 : 0}`))];
  corners.forEach((_, i) => talkUses.push(`tp${i}`));
  if (!talkUses.length) talkUses.push('tf'); // nothing uses your face (film only) — still needed for the sound
  f.push(`[0:v]setpts=PTS-STARTPTS,${NORM_V},tpad=stop_mode=clone:stop_duration=${S.toFixed(2)},trim=duration=${S.toFixed(3)},split=${talkUses.length}${talkUses.map(u => `[${u}0]`).join('')}`);
  for (const u of talkUses) {
    if (u === 'tf') f.push(`[tf0]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}[tf]`);
    else if (u === 'tt' || u === 'tb') f.push(`[${u}0]scale=${W}:${HALF}:force_original_aspect_ratio=increase,crop=${W}:${HALF}:(iw-${W})/2:(ih-${HALF})*0.35[${u}]`);
    else {
      const [corner, round] = corners[Number(u.slice(2))].split('|');
      const w = round === '1' ? PIP.round : PIP.w;
      const h = round === '1' ? PIP.round : PIP.h;
      const mask = round === '1' ? `,format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lte(hypot(X-${w / 2},Y-${h / 2}),${w / 2 - 2}),255,0)'` : '';
      f.push(`[${u}0]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}${mask}[${u}]`);
      void corner;
    }
  }

  // the trailer shots (template rhythm), held on the last frame if they end early
  const filmUses: string[] = [];
  if (hasFilm) {
    o.clips.forEach((c, i) => {
      const len = (c.end - c.start).toFixed(3);
      f.push(`[${i + 1}:v]trim=duration=${len},setpts=PTS-STARTPTS,scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},${NORM_V}[fc${i}]`);
      if (o.trailerHasAudio) f.push(`[${i + 1}:a]asetpts=PTS-STARTPTS,${NORM_A},apad,atrim=duration=${len}[fa${i}]`);
      else f.push(`anullsrc=r=44100:cl=stereo,atrim=0:${len},${NORM_A}[fa${i}]`);
    });
    f.push(`${o.clips.map((_, i) => `[fc${i}][fa${i}]`).join('')}concat=n=${o.clips.length}:v=1:a=1[film0][filma0]`);
    if (want.filmFull.length) filmUses.push('ff');
    if (filmTop.length) filmUses.push('ft');
    if (filmBottom.length) filmUses.push('fb');
    if (!filmUses.length) filmUses.push('ff');
    f.push(`[film0]tpad=stop_mode=clone:stop_duration=${S.toFixed(2)},trim=duration=${S.toFixed(3)},split=${filmUses.length}${filmUses.map(u => `[${u}0]`).join('')}`);
    for (const u of filmUses) {
      if (u === 'ff') f.push(`[ff0]null[ff]`);
      else f.push(`[${u}0]crop=${W}:${HALF}:0:(ih-${HALF})/2[${u}]`);
    }
  }

  // compose on black, each part only while its layout is on screen
  f.push(`color=c=black:s=${W}x${H}:r=${FPS}:d=${S.toFixed(3)},format=yuv420p[base]`);
  let v = '[base]';
  let k = 0;
  const put = (src: string, x: number | string, y: number | string, segs: Array<{ from: number; to: number }>) => {
    if (!segs.length) return;
    f.push(`${v}[${src}]overlay=x=${x}:y=${y}:enable='${between(segs)}':eof_action=pass[l${k}]`);
    v = `[l${k++}]`;
  };
  if (hasFilm) {
    if (filmUses.includes('ff')) put('ff', 0, 0, want.filmFull);
    if (filmUses.includes('ft')) put('ft', 0, 0, filmTop);
    if (filmUses.includes('fb')) put('fb', 0, HALF, filmBottom);
  }
  if (talkUses.includes('tf')) put('tf', 0, 0, want.talkFull);
  if (talkUses.includes('tt')) put('tt', 0, 0, want.talkTop);
  if (talkUses.includes('tb')) put('tb', 0, HALF, want.talkBottom);
  corners.forEach((key, i) => {
    const [corner, round] = key.split('|');
    const w = round === '1' ? PIP.round : PIP.w;
    const h = round === '1' ? PIP.round : PIP.h;
    const x = corner.endsWith('left') ? PIP.margin : W - w - PIP.margin;
    const y = corner.startsWith('top') ? PIP.top : H - h - PIP.bottomGap;
    put(`tp${i}`, x, y, want.pip.filter(s => `${cornerOf(s.face)}|${s.round ? 1 : 0}` === key));
  });
  // a thin line between the halves of a split
  if (want.talkTop.length || want.talkBottom.length) {
    f.push(`color=c=white@0.85:s=${W}x6:r=${FPS}:d=${S.toFixed(3)}[ln]`);
    put('ln', 0, HALF - 3, [...want.talkTop, ...want.talkBottom]);
  }

  // zoom punch-ins (whole frame)
  const zooms = (o.zooms || []).filter(z => z >= 0 && z < S).slice(0, 20);
  if (zooms.length) {
    const on = zooms.map(z => `between(t,${z.toFixed(2)},${(z + 0.5).toFixed(2)})`).join('+');
    f.push(`${v}scale=w='trunc(${W}*(1+0.2*min(1,${on}))/2)*2':h=-2:eval=frame,crop=${W}:${H}:'(iw-${W})/2':'(ih-${H})/2',${NORM_V}[zv]`);
    v = '[zv]';
  }
  // captions
  (o.captions || []).forEach((c, i) => {
    const ci = idx++;
    args.push('-i', c.path);
    f.push(`${v}[${ci}:v]overlay=0:0:enable='between(t,${c.start.toFixed(2)},${c.end.toFixed(2)})':format=auto[cp${i}]`);
    v = `[cp${i}]`;
  });

  // sound: your voice, the trailer quietly under it
  if (o.talkHasAudio) f.push(`[0:a]asetpts=PTS-STARTPTS,${NORM_A},apad,atrim=duration=${S.toFixed(3)}[voice]`);
  else f.push(`anullsrc=r=44100:cl=stereo,atrim=0:${S.toFixed(3)},${NORM_A}[voice]`);
  let a = '[voice]';
  if (hasFilm) {
    f.push(`[filma0]apad,atrim=duration=${S.toFixed(3)},volume=${Math.max(0, Math.min(1, o.trailerVolume)).toFixed(2)}[filma]`);
    f.push(`[voice][filma]amix=inputs=2:duration=first:normalize=0[mixa]`);
    a = '[mixa]';
  }
  // GIFs over the film part, sound effects over everything
  if (o.fun?.length) {
    const g = funGraph(o.fun, idx, v, a);
    args.push(...g.args);
    f.push(...g.filters);
    idx = g.next;
    v = g.video;
    a = g.audio;
  }
  const fade = Math.min(o.fadeOut ?? 0.8, S / 2);
  f.push(`${v}${NORM_V}[vout]`);
  f.push(`${a}${NORM_A},atrim=0:${S.toFixed(3)}${fade > 0 ? `,afade=t=out:st=${(S - fade).toFixed(3)}:d=${fade.toFixed(2)}` : ''}[aout]`);

  args.push('-filter_complex', f.join(';'), '-map', '[vout]', '-map', '[aout]');
  args.push('-c:v', 'libx264', '-threads', '4', '-preset', 'veryfast', '-crf', '20', '-maxrate', '8M', '-bufsize', '16M', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-profile:v', 'high', '-level', '4.1');
  args.push('-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2', '-t', S.toFixed(3), '-movflags', '+faststart', outPath);
  return args;
}
