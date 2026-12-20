/**
 * The editing of a viral Reel in the timeline's own tools: which transitions, look, effects, camera moves and speeds, and when.
 * From the AI that watched it; or, without one, from its own pictures (cuts, flashes, colours), or from the words an older
 * template kept ("hard cut", "flash transition", "slow zoom on the face").
 */
import { EFFECT_LIST, ENTERS, LOOKS, MOVES, RAMPS, TRANSITION_LIST } from './pro-core';

/** at = seconds in that Reel */
export interface ReelEdit {
  by: 'ai' | 'plain';
  look: { id: string; amt: number } | null;
  effects: Array<{ id: string; k: number }>;
  joins: Array<{ at: number; type: string; d: number }>;
  moves: Array<{ at: number; id: string; k: number }>;
  speeds: Array<{ at: number; x?: number; ramp?: string }>;
  enter: string | null;
  leave: string | null;
  tricks: string[];
}

const named = (l: Array<{ id: string; label: string }>) => l.map(x => `${x.id} (${x.label})`).join(', ');
export const EDIT_PROMPT = () => `- "edit": the editing craft, so the same tools can be used again. Use ONLY these ids; leave out what is not really there (most Reels use hard cuts and few effects):
  {"look":{"id":<colour grade, or null if it looks untouched>,"amt":30-100},
   "effects":[{"id":<effect that stays on most of the Reel>,"k":10-80}] (max 3),
   "joins":[{"at":<s>,"type":<transition>,"d":<seconds it takes>}] (every transition that is NOT a hard cut),
   "moves":[{"at":<s>,"id":<zoom or camera move added in the edit>,"k":20-100}],
   "speeds":[{"at":<s>,"x":<0.25-4, e.g. 0.5 = slow motion>} or {"at":<s>,"ramp":<speed ramp>}],
   "enter":<how texts come in, or null>,"leave":<how texts go out, or null>,
   "tricks":[up to 5 clever editing ideas in it, one short sentence each, e.g. "the music stops for half a second before the punchline"]}
  colour grades: ${named(LOOKS)}
  effects: ${named(EFFECT_LIST)}
  transitions: ${named(TRANSITION_LIST)}
  camera moves: ${named(MOVES)}
  speed ramps: ${named(RAMPS)}
  text movement: ${named(ENTERS)}`;

type Raw = Record<string, unknown>;
const rows = (v: unknown, n: number) => (Array.isArray(v) ? (v as Raw[]).slice(0, n).filter(x => x && typeof x === 'object') : []);
const num = (v: unknown, lo: number, hi: number, d: number) => { const n = typeof v === 'number' ? v : Number.NaN; return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const r1 = (n: number) => Math.round(n * 10) / 10;
const one = (l: Array<{ id: string }>, v: unknown): string | null => { const s = String(v ?? '').toLowerCase().replace(/\s*\(.*$/, '').trim(); return l.some(x => x.id === s) ? s : null; };

/** What the AI wrote, every id and number checked. null = it said nothing about the editing. */
export function readEdit(raw: unknown, duration: number): ReelEdit | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Raw;
  const at = (v: unknown) => r1(num(v, 0, duration, 0));
  const look = one(LOOKS, (o.look as Raw | null)?.id ?? o.look);
  return {
    by: 'ai',
    look: look ? { id: look, amt: Math.round(num((o.look as Raw)?.amt, 20, 100, 70)) } : null,
    effects: rows(o.effects, 6).flatMap(x => { const id = one(EFFECT_LIST, x.id); return id ? [{ id, k: Math.round(num(x.k, 5, 100, 40)) }] : []; }).slice(0, 3),
    joins: rows(o.joins, 60).flatMap(x => { const type = one(TRANSITION_LIST, x.type); return type ? [{ at: at(x.at), type, d: Math.round(num(x.d, 0.15, 1.5, 0.4) * 100) / 100 }] : []; }).sort((a, b) => a.at - b.at),
    moves: rows(o.moves, 40).flatMap(x => { const id = one(MOVES, x.id); return id ? [{ at: at(x.at), id, k: Math.round(num(x.k, 10, 100, 50)) }] : []; }).sort((a, b) => a.at - b.at),
    speeds: rows(o.speeds, 12).flatMap((x): ReelEdit['speeds'] => { const ramp = one(RAMPS, x.ramp); if (ramp) return [{ at: at(x.at), ramp }]; const n = num(x.x, 0.2, 5, 1); return Math.abs(n - 1) > 0.05 ? [{ at: at(x.at), x: Math.round(n * 100) / 100 }] : []; }),
    enter: one(ENTERS, o.enter), leave: one(ENTERS, o.leave),
    tricks: (Array.isArray(o.tricks) ? o.tricks : []).map(t => (typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, 200) : '')).filter(Boolean).slice(0, 5),
  };
}

const WORDS: Array<[RegExp, string]> = [
  [/whip/i, 'whipleft'], [/glitch/i, 'glitch'], [/flash|lightning|strobe/i, 'flash'], [/light leak|leak/i, 'leak'], [/film burn|burn/i, 'burn'], [/spin|rotat/i, 'spin'], [/zoom/i, 'zoomblur'], [/blur/i, 'blurfade'],
  [/(dip|fade) (to|through) black|black ?out/i, 'fadeblack'], [/(dip|fade) (to|through) white/i, 'fadewhite'], [/dissolve/i, 'dissolve'], [/cross ?fade|fade/i, 'fade'], [/wipe/i, 'wipeleft'], [/slide|push|swipe/i, 'slideleft'], [/vhs|static/i, 'vhs'],
];
/** An older template's editing, from its own words. */
export function plainEdit(t: { duration: number; transitions: string[]; fun: Array<{ at: number; kind: string; what: string }>; captions: { animation: string } }): ReelEdit {
  const joins: ReelEdit['joins'] = [];
  const flashes = t.fun.filter(f => f.kind === 'flash');
  for (const f of flashes) joins.push({ at: f.at, type: 'flash', d: 0.3 });
  const other = [...new Set(t.transitions.map(x => WORDS.find(([re]) => re.test(x))?.[1]).filter((x): x is string => !!x))].filter(x => !(x === 'flash' && flashes.length));
  other.forEach((type, i) => joins.push({ at: r1((t.duration * (i + 1)) / (other.length + 1)), type, d: 0.4 }));
  return {
    by: 'plain', look: null, effects: [], joins: joins.sort((a, b) => a.at - b.at),
    moves: t.fun.filter(f => f.kind === 'zoom' || f.kind === 'shake').map(f => ({ at: f.at, id: f.kind === 'shake' ? 'quake' : /slow/i.test(f.what) ? 'pushin' : 'punch', k: 60 })),
    speeds: /slow[- ]?mo/i.test(t.fun.map(f => f.what).join(' ')) ? [{ at: t.fun.find(f => /slow[- ]?mo/i.test(f.what))!.at, x: 0.5 }] : [],
    enter: ({ pop: 'pop', slide: 'rise' } as Record<string, string>)[t.captions.animation] || null, leave: null, tricks: [],
  };
}

/** Average colours of a few small frames (rgb24) → the look that comes nearest, or null when it looks untouched. */
export function lookOfFrames(buf: Buffer): ReelEdit['look'] {
  const n = Math.floor(buf.length / 3);
  if (n < 50) return null;
  let sat = 0, light = 0, light2 = 0, warm = 0, green = 0, darkBlue = 0, dark = 0;
  for (let i = 0; i < n; i++) {
    const r = buf[i * 3] / 255, g = buf[i * 3 + 1] / 255, b = buf[i * 3 + 2] / 255;
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sat += hi > 0.04 ? (hi - lo) / hi : 0;
    light += l; light2 += l * l;
    warm += r - b; green += g - (r + b) / 2;
    if (l < 0.3) { dark++; darkBlue += b - r; }
  }
  const s = sat / n, l = light / n, c = Math.sqrt(Math.max(0, light2 / n - l * l)), w = warm / n, gr = green / n, shadow = dark ? darkBlue / dark : 0;
  if (s < 0.08) return { id: c > 0.26 ? 'noir' : 'bw', amt: 100 };
  if (gr > 0.06) return { id: 'matrix', amt: 45 };
  if (w > 0.12 && shadow > 0.02) return { id: 'teal', amt: 75 };
  if (w > 0.14) return { id: 'golden', amt: 65 };
  if (w < -0.07) return { id: l < 0.3 ? 'noirblue' : 'ice', amt: 60 };
  if (s < 0.22) return { id: 'bleach', amt: 55 };
  if (s > 0.55) return { id: 'vivid', amt: 55 };
  return null;
}

/** Cuts, black moments and loudness measured in a video → its editing as far as that shows. */
export function measuredEdit(m: { cuts: number[]; black: Array<[number, number]> }, look: ReelEdit['look'], duration: number): ReelEdit {
  return {
    by: 'plain', look, effects: [], moves: [], speeds: [], enter: null, leave: null, tricks: [],
    joins: m.black.filter(([a, b]) => a > 0.5 && b < duration - 0.5 && b - a < 1.5).map(([a, b]) => ({ at: r1(a), type: 'fadeblack', d: Math.round(Math.max(0.3, Math.min(1, b - a + 0.2)) * 100) / 100 })),
  };
}
