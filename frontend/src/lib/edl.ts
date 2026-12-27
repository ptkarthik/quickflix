import type { HeardClip, EditorPlan, Line, Pair, Visual, Wants } from './autoEdit';

/**
 * The edit as a list of decisions: what is done, with which part of which file, where, why and how sure the AI is.
 * You approve or reject each one; the timeline is built from the approved ones only.
 */
export type OpType = 'CUT' | 'OVERLAY' | 'ADD_TITLE' | 'ADD_SUBTITLE' | 'ADD_STICKER' | 'ADD_SOUND' | 'ADD_EFFECT' | 'TRANSITION' | 'COLOR_CORRECTION' | 'AUDIO_MIX' | 'MOVE';
export interface Decision {
  /** what `off` holds when you reject it */ id: string; type: OpType;
  /** V1 you · V2 trailer shots and pictures · V4 texts · A1 your voice · all */ track: 'V1' | 'V2' | 'V4' | 'A1' | 'V1 + A1' | 'all';
  text: string; /** the file, and the part of it (seconds) */ source?: string; from?: number; to?: number; /** the line it belongs to */ line?: number;
  why: string; /** 0–100; none = a fixed step, not a judgement */ sure?: number;
  /** a picture for the list */ ref?: string; t?: number;
}
export interface EdlIn { plan: EditorPlan; want: Wants; heard: HeardClip[]; visuals: Visual[]; pairs: Pair[]; names: Map<string, string>; cleaned: string[]; hasTitle: boolean; must: number[] }

const said = (l?: Line, plan?: EditorPlan) => { const t = plan?.subs.find(s => s.n === l?.n)?.text || l?.text || ''; return `“${t.length > 90 ? `${t.slice(0, 90)}…` : t}”`; };
export function decisions(x: EdlIn): Decision[] {
  const { plan, want } = x;
  const lines = x.heard.flatMap(h => h.lines), line = new Map(lines.map(l => [l.n, l]));
  const src = (l?: Line) => (l ? { source: x.names.get(l.clip) || 'Your video', from: l.start, to: l.end, line: l.n } : {});
  const out: Decision[] = [];
  if (want.cut) for (const c of [...plan.cut].sort((a, b) => a.n - b.n)) { const l = line.get(c.n); if (l) out.push({ id: `cut-${c.n}`, type: 'CUT', track: 'V1 + A1', text: `Cut ${said(l, plan)}`, ...src(l), why: c.why, sure: c.sure }); }
  if (want.show) for (const s of [...plan.show].sort((a, b) => a.n - b.n)) {
    const v = x.visuals.find(q => q.v === s.v), l = line.get(s.n), p = x.pairs.find(q => q.v === s.v && q.n === s.n);
    if (v && l) out.push({ id: `show-${s.v}`, type: 'OVERLAY', track: 'V2', text: `${v.kind === 'shot' ? `Trailer shot of ${v.label}` : v.label} over ${said(l, plan)}`, line: l.n, source: v.lay?.name || v.label, from: v.lay?.start, to: v.lay?.end, why: p?.why || 'Fills a stretch with nothing to look at', sure: p ? Math.round(p.fit * 10) : 30, ref: v.lay?.ref, t: v.lay ? (v.lay.start + v.lay.end) / 2 : undefined });
  }
  if (want.title && x.hasTitle && plan.titleAfter) out.push({ id: 'title', type: 'MOVE', track: 'V1', text: `Your title animation after ${said(line.get(plan.titleAfter), plan)}`, line: plan.titleAfter, why: 'It follows your greeting' });
  if (want.texts) {
    if (plan.hook) out.push({ id: 'hook', type: 'ADD_TITLE', track: 'V4', text: `“${plan.hook}” in the first seconds`, why: 'Makes people stay' });
    for (const t of plan.texts) out.push({ id: `text-${t.n}`, type: 'ADD_TITLE', track: 'V4', text: `“${t.text}” on screen`, line: t.n, why: `You say it here: ${said(line.get(t.n), plan)}` });
  }
  if (want.stickers) for (const t of plan.stickers || []) if (line.has(t.n)) out.push({ id: `stick-${t.n}`, type: 'ADD_STICKER', track: 'V4', text: `Sticker: ${t.feel}`, line: t.n, why: `Your reaction here: ${said(line.get(t.n), plan)}` });
  if (want.sounds) for (const t of plan.sounds || []) if (line.has(t.n)) out.push({ id: `blip-${t.n}`, type: 'ADD_SOUND', track: 'all', text: `Soft sound: ${t.kind}`, line: t.n, why: `Something changes here: ${said(line.get(t.n), plan)}` });
  if (want.subs && lines.length) out.push({ id: 'subs', type: 'ADD_SUBTITLE', track: 'V4', text: 'Subtitles for everything you say', why: 'Most people watch without sound' });
  if (want.moves && lines.length) out.push({ id: 'moves', type: 'ADD_EFFECT', track: 'V1', text: `Zooms and slow camera moves${plan.zooms.length ? `, stronger on ${plan.zooms.length} sentences` : ''}`, why: 'Hides the cuts and keeps it alive' });
  if (want.joins && plan.joins.length) out.push({ id: 'joins', type: 'TRANSITION', track: 'V1', text: `Transitions between slides: ${plan.joins.join(', ')}`, why: 'Your talk itself keeps hard cuts' });
  if (want.colour && x.heard.some(h => Object.keys(h.grade).length)) out.push({ id: 'colour', type: 'COLOR_CORRECTION', track: 'V1', text: `Exposure, white balance and skin set from your picture${plan.look ? `, ${plan.look} look at ${plan.lookAmt} %` : ''}`, why: 'Measured on your face, never darker' });
  if (x.cleaned.length) out.push({ id: 'clean', type: 'AUDIO_MIX', track: 'V1 + A1', text: `Cleaned copy of your recording: ${x.cleaned.join(', ').toLowerCase()}`, why: 'Your recording itself is not changed' });
  if (want.quiet && lines.length) out.push({ id: 'quiet', type: 'AUDIO_MIX', track: 'all', text: 'Film and music sounds off while you talk', why: 'Your voice leads' });
  return check(out, x);
}
/** Never a decision that can't be done: a part that ends before it starts, two pictures on one line, a cut of a marked line, a picture on a line that goes. */
export function check(list: Decision[], x: Pick<EdlIn, 'must'>): Decision[] {
  const cut = new Set(list.filter(d => d.type === 'CUT').map(d => d.line)), seen = new Set<number>();
  return list.filter(d => {
    if (d.from !== undefined && d.to !== undefined && !(d.to > d.from && d.from >= 0)) return false;
    if (d.type === 'CUT') return !x.must.includes(d.line!);
    if (d.type === 'OVERLAY') { if (cut.has(d.line) || seen.has(d.line!)) return false; seen.add(d.line!); }
    return true;
  });
}
/** The plan with what you rejected taken out. */
export function approved(plan: EditorPlan, want: Wants, off: Set<string>): { plan: EditorPlan; want: Wants; clean: boolean } {
  const no = (id: string) => off.has(id);
  return {
    clean: !no('clean'),
    plan: { ...plan, cut: plan.cut.filter(c => !no(`cut-${c.n}`)), show: plan.show.filter(s => !no(`show-${s.v}`)), hook: no('hook') ? '' : plan.hook, texts: plan.texts.filter(t => !no(`text-${t.n}`)), stickers: plan.stickers?.filter(t => !no(`stick-${t.n}`)), sounds: plan.sounds?.filter(t => !no(`blip-${t.n}`)), titleAfter: no('title') ? 0 : plan.titleAfter },
    want: { ...want, subs: want.subs && !no('subs'), moves: want.moves && !no('moves'), joins: want.joins && !no('joins'), colour: want.colour && !no('colour'), quiet: want.quiet && !no('quiet') },
  };
}
