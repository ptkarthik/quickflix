/**
 * Hook cover + ending card on any finished Reel ("Have you watched this one?" … "Don't miss it!").
 * Each card either lies OVER the Reel's first / last seconds (the Reel's sound keeps playing under it — nothing goes
 * silent) or is ADDED before / after it (the Reel gets longer; the added part is quiet). Cards fade into the Reel.
 */
import { FINAL } from './multi-trailer.util';
import { REEL, Size, fitOnBlur } from './shape.util';

export type BookendMode = 'over' | 'add';
export interface BookendCard { file: string; secs: number; mode: BookendMode }
export interface BookendPlan { cover?: BookendCard | null; end?: BookendCard | null; duration: number; hasAudio: boolean }

/** cross-fade between a card and the Reel */
export const FADE = 0.35;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Card lengths are kept sensible, and an "over" card never covers more than ~half the Reel. */
export function cleanCard(c: BookendCard | null | undefined, duration: number): BookendCard | null {
  if (!c) return null;
  let secs = Math.min(5, Math.max(1, Number(c.secs) || 2));
  if (c.mode === 'over') secs = Math.min(secs, Math.max(1, duration / 2 - 0.5));
  return { file: c.file, secs: r3(secs), mode: c.mode === 'add' ? 'add' : 'over' };
}

/** Length of the finished Reel and where its cover frame is (middle of the hook cover, else unchanged = null). */
export function bookendTiming(p: BookendPlan) {
  const cover = cleanCard(p.cover, p.duration);
  const end = cleanCard(p.end, p.duration);
  const lead = cover?.mode === 'add' ? cover.secs - FADE : 0;
  const tail = end?.mode === 'add' ? end.secs - FADE : 0;
  return { cover, end, lead: r3(lead), total: r3(lead + p.duration + tail), coverAt: cover ? r3(Math.min(cover.secs / 2, 1.2)) : null };
}

/** A still card as moving video: a slow push-in (pre-scaled ×2 so the zoom doesn't wobble). */
function cardChain(input: number, secs: number, label: string, size: Size = REEL): string {
  const frames = Math.round(secs * 30);
  // the card (1080×1920) in the video's shape: whole in a Reel; its middle on a blurred copy in shorter shapes
  return fitOnBlur(`[${input}:v]`, size, `,zoompan=z='1+0.045*on/${frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${size.w}x${size.h}:fps=30,`
    + `setsar=1,format=yuv420p,trim=duration=${secs},setpts=PTS-STARTPTS,settb=1/30[${label}]`, `k${label}`, 2);
}

export function bookendArgs(reel: string, plan: BookendPlan, out: string, size: Size = REEL): string[] {
  const { w, h } = size;
  const { cover, end, lead, total } = bookendTiming(plan);
  const d = plan.duration;
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-i', reel];
  const f: string[] = [`[0:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p,setpts=PTS-STARTPTS,settb=1/30[m]`];
  let n = 1;
  let cIn = -1;
  let eIn = -1;
  if (cover) { args.push('-i', cover.file); cIn = n++; f.push(cardChain(cIn, cover.secs, 'cv', size)); }
  if (end) { args.push('-i', end.file); eIn = n++; f.push(cardChain(eIn, end.secs, 'ev', size)); }

  // video
  let v = 'm';
  let len = d;
  if (cover?.mode === 'over') {
    f.push(`[cv]format=yuva420p,fade=t=out:st=${r3(cover.secs - FADE)}:d=${FADE}:alpha=1[cvo]`, `[${v}][cvo]overlay=eof_action=pass:format=auto,settb=1/30[m1]`);
    v = 'm1';
  }
  if (end?.mode === 'over') {
    const at = r3(d - end.secs);
    f.push(`[ev]format=yuva420p,fade=t=in:st=0:d=${FADE}:alpha=1,setpts=PTS+${at}/TB[evo]`, `[${v}][evo]overlay=eof_action=pass:format=auto,settb=1/30[m2]`);
    v = 'm2';
  }
  if (cover?.mode === 'add') {
    f.push(`[cv][${v}]xfade=transition=fade:duration=${FADE}:offset=${r3(cover.secs - FADE)}[m3]`);
    v = 'm3';
    len = r3(len + cover.secs - FADE);
  }
  if (end?.mode === 'add') {
    f.push(`[${v}][ev]xfade=transition=fade:duration=${FADE}:offset=${r3(len - FADE)}[m4]`);
    v = 'm4';
  }
  f.push(`[${v}]format=yuv420p[vout]`);

  // sound: the Reel's own, moved after an added cover; quiet under added cards
  if (plan.hasAudio) {
    const delay = Math.round(lead * 1000);
    f.push(`[0:a]aresample=48000,aformat=channel_layouts=stereo${delay ? `,adelay=${delay}|${delay}` : ''},apad[aout]`);
  } else {
    f.push(`anullsrc=r=48000:cl=stereo[aout]`);
  }
  args.push('-filter_complex', f.join(';'), '-map', '[vout]', '-map', '[aout]', '-t', String(total), ...FINAL, '-movflags', '+faststart', out);
  return args;
}
