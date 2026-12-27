import type { PlanEdits } from './reelPlan';
import type { Tracks } from './reelTimeline';

/** What a Reel's edit was made on: the film on each slide ('' = cover, ending, your own) and the films of the stories. */
export interface DraftSlides { labels: string[]; films: string[] }
interface Kept { tl: Tracks; edits: PlanEdits; skip: number[]; trailers: Record<string, { clips?: unknown[] }>; slides?: DraftSlides }

/** each slide by what it shows, so it's found again at another place */
const names = (labels: string[]) => {
  const count = new Map<string, number>();
  let last = '', since = 0;
  return labels.map((l, i) => {
    if (l) { const n = (count.get(l) || 0) + 1; count.set(l, n); last = `${l}|${n}`; since = 0; return last; }
    if (i === 0) return '*first';
    if (i === labels.length - 1) return '*last';
    return `${last}+${++since}`;
  });
};
const places = (was: string[], now: string[]) => was.map(x => now.indexOf(x));

/** An edit made before films were added to the post, taken out or moved: its cuts, looks and times go back to the same films. */
export function fitDraft<D extends Kept>(d: D, now: DraftSlides): D {
  const was = d.slides;
  if (!was || JSON.stringify(was) === JSON.stringify(now)) return d;
  const shot = (s: DraftSlides) => [...new Set(s.labels.filter(Boolean))].filter(l => d.trailers?.[l]?.clips?.length);
  const at: Record<string, number[]> = { p: places(names(was.labels), names(now.labels)), s: places(was.films, now.films), f: places(shot(was), shot(now)) };
  /** '' = its film isn't on the post any more */
  const id = (x: string) => x.replace(/^(fz-)?([psf])(\d+)(?=$|[^\d])/, (_, fz: string | undefined, k: string, n: string) => { const to = at[k][Number(n)] ?? -1; return to < 0 ? '!' : `${fz || ''}${k}${to}`; }).replace(/^!.*$/, '');
  const list = (v: string[]) => v.map(id).filter(Boolean);
  const keys = <T,>(r: Record<string, T> | undefined) => r && Object.fromEntries(Object.entries(r).flatMap(([k, v]) => (id(k) ? [[id(k), v]] : []))) as Record<string, T>;
  const { edits: e, tl } = d;
  return {
    ...d, slides: now,
    skip: d.skip.map(i => at.p[i] ?? -1).filter(i => i >= 0),
    edits: { ...e, order: e.order && list(e.order), removed: list(e.removed), secs: keys(e.secs)!, ...(e.last ? { last: list(e.last) } : {}), ...(e.alone ? { alone: list(e.alone) } : {}), ...(e.cuts ? { cuts: e.cuts.map(c => ({ id: id(c.id), of: id(c.of) })).filter(c => c.id && c.of) } : {}) },
    tl: { ...tl, ...(tl.fx ? { fx: keys(tl.fx) } : {}), ...(tl.joins ? { joins: keys(tl.joins) } : {}), ...(tl.art ? { art: keys(tl.art) } : {}), ...(tl.fits ? { fits: keys(tl.fits) } : {}) },
  };
}
