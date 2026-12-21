import { luminance, type ReelTemplate } from './reelTemplates';
import type { TextStyle, WordMode } from './reelTimeline';
import { EFFECT_LIST, ENTERS, LOOKS, MOVES, RAMPS, VOICES, transitionDef } from './pro-core';

/* Small steps on the timeline, from the AI or from a ready-made style (backend: reels/pro-ai.util.ts). You tick which ones happen. */

export interface EditStep {
  do: 'transition' | 'look' | 'effect' | 'speed' | 'move' | 'text' | 'voice' | 'trim' | 'order' | 'remove' | 'add' | 'music' | 'chop' | 'textstyle' | 'over' | Job;
  /** the piece (its id), or 'all' */
  on?: string; value?: string; amount?: number; whoosh?: boolean;
  text?: string; at?: number; len?: number; order?: string[];
  item?: number; start?: number; end?: number; why: string;
  /** chop: the lengths of the quick shots */
  lens?: number[];
  /** the design of a text */
  style?: TextStyle; words?: WordMode; leave?: string; y?: number; size?: number;
  /** suggested, but not ticked */
  off?: boolean;
}
export interface AiPiece { id: string; label: string; secs: number; kind: 'video' | 'picture' | 'shot'; hasSound?: boolean; now?: string; /** where it starts */ at?: number; /** covers and titles: they keep their place and length */ fixed?: boolean }

/** whole-Reel jobs the app does itself (the AI may ask for them, or you press them) */
export type Job = 'length' | 'subtitles' | 'beats' | 'fillers' | 'reframe' | 'texts';
export const JOBS: Job[] = ['length', 'subtitles', 'beats', 'fillers', 'reframe', 'texts'];
export const isJob = (s: EditStep) => (JOBS as string[]).includes(s.do);
/** spoken fillers (English and the common Indian ones) */
export const FILLER = /^(u+m+|u+h+m*|a+h+|e+r+m*|h+m+|m+h*m+|uh-huh|aa+|haan+|ahem)$/i;
/** the parts of a clip to keep when these words are left out (file seconds) */
export function withoutFillers(start: number, end: number, words: Array<{ word: string; start: number; end: number }>): Array<[number, number]> | null {
  const cut = words.filter(w => FILLER.test(w.word.replace(/[^\p{L}-]/gu, ''))).map(w => [Math.max(start, w.start - 0.04), Math.min(end, w.end + 0.04)] as [number, number]).filter(([a, b]) => b > a);
  if (!cut.length) return null;
  const keep: Array<[number, number]> = [];
  let at = start;
  for (const [a, b] of cut.sort((x, y) => x[0] - y[0])) { if (a - at >= 0.15) keep.push([at, a]); at = Math.max(at, b); }
  if (end - at >= 0.15) keep.push([at, end]);
  return keep.length ? keep : null;
}
const LANG_CODES: Record<string, string> = { en: 'english', ta: 'tamil', hi: 'hindi', te: 'telugu', ml: 'malayalam', kn: 'kannada', bn: 'bengali', mr: 'marathi' };
/** the speech-to-text's language (a code or a name) is the one asked for */
export const sameLanguage = (heard: string | undefined, want: string) => { const h = (heard || '').toLowerCase(); return !!h && (LANG_CODES[h] || h) === want.toLowerCase(); };

const named = (l: Array<{ id: string; label: string }>, id?: string) => l.find(x => x.id === id)?.label || id || '';
/** A step in plain words. */
export function stepText(s: EditStep, name: (id?: string) => string, offer: (i?: number) => string): string {
  const on = s.on === 'all' ? 'the whole Reel' : name(s.on);
  switch (s.do) {
    case 'transition': return s.value === 'cut' ? `Plain cut after ${on}` : `${transitionDef(s.value)?.label} after ${on}${s.whoosh ? ', with a swish' : ''}`;
    case 'look': return `${named(LOOKS, s.value)} look on ${on}`;
    case 'effect': return `${named(EFFECT_LIST, s.value)} on ${on}`;
    case 'speed': return s.value ? `${named(RAMPS, s.value)} speed ramp on ${on}` : `${on} at ${s.amount}× speed`;
    case 'move': return `${named(MOVES, s.value)} on ${on}`;
    case 'voice': return `${named(VOICES, s.value)} sound on ${on}`;
    case 'text': return `“${s.text}” at ${s.at!.toFixed(1)} s (${named(ENTERS, s.value)})`;
    case 'trim': return `${on} for ${s.amount} s`;
    case 'remove': return `Leave out ${on}`;
    case 'order': return 'A new order of the pieces';
    case 'add': return `Add ${offer(s.item)}, ${s.start!.toFixed(1)} to ${s.end!.toFixed(1)} s`;
    case 'music': return `Music: ${s.value}`;
    case 'chop': return `Cut ${on} into ${s.lens!.length} quick shots from all over the video`;
    case 'textstyle': return 'Its text design on your texts';
    case 'over': return `${offer(s.item)} at ${s.at!.toFixed(1)} s`;
    case 'length': return `Make the whole Reel about ${s.amount} s`;
    case 'subtitles': return `Subtitles from what is said, in ${s.value || 'English'}`;
    case 'beats': return 'Cuts on the beats of the music';
    case 'fillers': return 'Take out “um”, “ah” and the like';
    case 'reframe': return 'Wide videos fill the tall frame, following the face';
    case 'texts': return `Every text in ${s.value || 'English'}`;
  }
}

interface Style { id: string; label: string; look: string; amt: number; effects: Array<[string, number]>; joins: string[]; d: number; whoosh?: boolean; moves: string[]; moveAmt: number; ramp?: string; slow?: number; music: string }
/** One-click styles: no AI needed. */
export const STYLES: Style[] = [
  { id: 'mass', label: 'Mass', look: 'mass', amt: 85, effects: [['vignette', 35]], joins: ['flash', 'whipleft', 'zoomblur', 'glitch'], d: 0.3, whoosh: true, moves: ['punch', 'crash', 'pushin'], moveAmt: 70, ramp: 'hero', music: 'Action / epic' },
  { id: 'emotional', label: 'Emotional', look: 'golden', amt: 60, effects: [['glow', 25]], joins: ['fade', 'dissolve', 'glow'], d: 0.7, moves: ['pushin', 'pullout'], moveAmt: 40, slow: 0.7, music: 'Calm / emotional' },
  { id: 'thriller', label: 'Thriller', look: 'thriller', amt: 85, effects: [['vignette', 55], ['grain', 25]], joins: ['fadeblack', 'blink', 'static'], d: 0.45, moves: ['pushin', 'dutch', 'hand'], moveAmt: 50, music: 'Thriller / mystery' },
  { id: 'comedy', label: 'Comedy', look: 'punch', amt: 60, effects: [], joins: ['squeezeh', 'slideleft', 'circleopen', 'spin'], d: 0.35, whoosh: true, moves: ['punch', 'settle'], moveAmt: 50, music: 'Fun / comedy' },
  { id: 'romance', label: 'Romance', look: 'romance', amt: 85, effects: [['dream', 25]], joins: ['glow', 'leak', 'fade'], d: 0.7, moves: ['pushin', 'panleft', 'pullout'], moveAmt: 40, slow: 0.7, music: 'Calm / emotional' },
  { id: 'clean', label: 'Clean', look: 'punch', amt: 30, effects: [], joins: ['fade'], d: 0.3, moves: ['pushin'], moveAmt: 30, music: '' },
  { id: 'retro', label: 'Retro', look: 'vintage', amt: 85, effects: [['grain', 45], ['flicker', 15]], joins: ['vhs', 'burn', 'fade'], d: 0.45, moves: ['hand', 'pushin'], moveAmt: 50, music: 'Electronic / retro' },
  { id: 'hype', label: 'Hype', look: 'cyber', amt: 60, effects: [['rgb', 15]], joins: ['whipleft', 'whipup', 'rgb', 'zoomblur', 'spin'], d: 0.25, whoosh: true, moves: ['beat', 'punch', 'crash'], moveAmt: 80, ramp: 'montage', music: 'Electronic / retro' },
];
export function styleSteps(id: string, pieces: AiPiece[], moods: string[]): EditStep[] {
  const s = STYLES.find(x => x.id === id);
  if (!s) return [];
  const longest = pieces.filter(p => p.kind !== 'picture').sort((a, b) => b.secs - a.secs)[0];
  return [
    { do: 'look', on: 'all', value: s.look, amount: s.amt, why: 'one colour for the whole Reel' },
    ...s.effects.map(([value, amount]): EditStep => ({ do: 'effect', on: 'all', value, amount, why: 'gives it its feel' })),
    ...pieces.slice(0, -1).map((p, i): EditStep => ({ do: 'transition', on: p.id, value: s.joins[i % s.joins.length], amount: s.d, whoosh: !!s.whoosh && i % 2 === 0, why: '' })),
    ...pieces.filter(p => p.kind === 'picture').map((p, i): EditStep => ({ do: 'move', on: p.id, value: s.moves[i % s.moves.length], amount: Math.min(30, s.moveAmt), why: 'a still picture that moves, gently: it carries text' })),
    ...(longest && (s.ramp || s.slow) ? [{ do: 'speed' as const, on: longest.id, ...(s.ramp ? { value: s.ramp } : { amount: s.slow }), why: 'the longest shot gets a moment' }] : []),
    ...(moods.includes(s.music) ? [{ do: 'music' as const, value: s.music, why: 'fits the mood' }] : []),
  ];
}
/** A first cut without AI: the best moments of each video, taking turns. */
export function quickCut(offers: Array<{ secs: number; best?: Array<{ start: number; end: number }> }>, want = 6): EditStep[] {
  const parts = offers.map((o, item) => ({ item, list: (o.best?.length ? o.best : o.secs > 1 ? [{ start: Math.min(o.secs * 0.1, 5), end: Math.min(o.secs, Math.min(o.secs * 0.1, 5) + 3) }] : []).slice() }));
  const out: EditStep[] = [];
  for (let k = 0; out.length < want && parts.some(p => p.list[k]); k++) for (const p of parts) { const b = p.list[k]; if (b && out.length < want) out.push({ do: 'add', item: p.item, start: b.start, end: Math.min(b.end, b.start + 4), why: 'a strong moment' }); }
  return out;
}

/* ───────────── the editing of a Reel you like, on yours ───────────── */

export type TakePart = 'rhythm' | 'joins' | 'look' | 'effects' | 'moves' | 'speed' | 'text' | 'music';
export const TAKE: Array<{ id: TakePart; label: string }> = [
  { id: 'rhythm', label: 'Cut rhythm' }, { id: 'joins', label: 'Transitions' }, { id: 'look', label: 'Colour look' }, { id: 'effects', label: 'Effects' },
  { id: 'moves', label: 'Camera moves' }, { id: 'speed', label: 'Slow and fast parts' }, { id: 'text', label: 'Text design' }, { id: 'music', label: 'Music mood' },
];
const r1 = (n: number) => Math.round(n * 10) / 10;
/** Its on-screen text as a design for yours. */
export function textDesign(t: ReelTemplate): Pick<EditStep, 'style' | 'words' | 'size' | 'y' | 'value' | 'leave'> {
  const c = t.captions;
  const light = luminance(c.color) > 0.45;
  return {
    style: { font: ({ slab: 'alfaslab', stencil: 'blackops', geist: 'poppins' } as Record<string, string>)[c.font] || c.font, color: c.color, bg: c.box ? (light ? '#111111' : '#ffffff') : '', strokeW: c.outline ? 12 : 0, stroke: '#000000', caps: c.case === 'upper', hi: c.highlight || undefined },
    words: c.animation === 'typewriter' ? 'type' : c.animation === 'word-by-word' ? (c.highlight ? 'karaoke' : 'words') : undefined,
    size: { small: 60, medium: 84, large: 116 }[c.size], y: { top: 0.1, middle: 0.4, bottom: 0.66 }[c.position],
    value: t.edit?.enter || ({ pop: 'pop', slide: 'rise' } as Record<string, string>)[c.animation], leave: t.edit?.leave || undefined,
  };
}
/** Everything that Reel does, worked out for your pieces (no AI needed here: the Reel was read once and saved). */
export function reelSteps(t: ReelTemplate, pieces: AiPiece[], o: { total: number; moods: string[]; texts: number }, take: Set<TakePart>): EditStep[] {
  const e = t.edit;
  if (!pieces.length || !e) return [];
  const out: EditStep[] = [];
  const total = Math.max(0.1, o.total);
  const at: number[] = [];
  pieces.forEach((p, i) => at.push(p.at ?? (i ? at[i - 1] + pieces[i - 1].secs : 0)));
  /** your piece at the same point of the Reel */
  const pieceAt = (s: number) => { const x = Math.max(0, Math.min(0.999, s / t.duration)) * total; let k = 0; at.forEach((a, i) => { if (a <= x) k = i; }); return k; };
  const when = (s: number) => `as at ${s.toFixed(1)} s there`;
  if (take.has('look') && e.look) out.push({ do: 'look', on: 'all', value: e.look.id, amount: e.look.amt, why: 'its colours' });
  if (take.has('effects')) e.effects.forEach(x => out.push({ do: 'effect', on: 'all', value: x.id, amount: x.k, why: 'on the whole picture, as there' }));
  if (take.has('joins') && pieces.length > 1) {
    const n = pieces.length - 1;
    const put: Array<(typeof e.joins)[number] | null> = Array(n).fill(null);
    // mostly transitions there: everywhere here, in their order. Else the same number, at the same points
    if (e.joins.length && e.joins.length >= Math.max(1, t.cuts.length - 1) * 0.5) put.forEach((_, i) => { put[i] = e.joins[i % e.joins.length]; });
    else for (const j of e.joins) {
      const want = Math.min(n - 1, Math.max(0, pieceAt(j.at) - 1));
      const free = put.map((x, i) => (x ? -1 : i)).filter(i => i >= 0).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0];
      if (free !== undefined) put[free] = j;
    }
    put.forEach((j, i) => out.push(j ? { do: 'transition', on: pieces[i].id, value: j.type, amount: j.d, whoosh: /^(whip|zoom|spin)/.test(j.type), why: when(j.at) } : { do: 'transition', on: pieces[i].id, value: 'cut', why: 'it cuts hard here' }));
  }
  if (take.has('moves')) {
    const used = new Set<number>();
    for (const m of e.moves) { const k = pieceAt(m.at); if (used.has(k)) continue; used.add(k); out.push({ do: 'move', on: pieces[k].id, value: m.id, amount: pieces[k].kind === 'picture' ? Math.min(30, m.k) : m.k, why: when(m.at) }); }
  }
  const mean = t.shots.length ? t.shots.reduce((a, b) => a + b, 0) / t.shots.length : 0;
  const sped = new Set<string>();
  if (take.has('speed')) {
    const videos = pieces.map((p, k) => ({ p, k })).filter(x => x.p.kind !== 'picture');
    for (const s of e.speeds) {
      const want = pieceAt(s.at);
      const near = videos.filter(v => !sped.has(v.p.id)).sort((a, b) => Math.abs(a.k - want) - Math.abs(b.k - want))[0];
      if (!near) break;
      sped.add(near.p.id);
      out.push({ do: 'speed', on: near.p.id, ...(s.ramp ? { value: s.ramp } : { amount: s.x }), why: when(s.at) });
    }
  }
  const chops: EditStep[] = [];
  if (take.has('rhythm') && t.shots.length > 1) {
    const free = pieces.filter(p => !p.fixed);
    const room = free.reduce((a, p) => a + p.secs, 0);
    // its shots shared out over your pieces, so a quick part stays quick
    const edge = (i: number) => Math.floor((i * t.shots.length) / free.length);
    const share = free.map((_, i) => t.shots.slice(edge(i), Math.max(edge(i) + 1, edge(i + 1))).reduce((a, b) => a + b, 0));
    const sum = share.reduce((a, b) => a + b, 0) || 1;
    let shot = 0;
    free.forEach((p, i) => {
      if (sped.has(p.id)) return;
      if (p.kind !== 'picture' && p.secs > mean * 2.2) {
        const lens: number[] = [];
        let left = p.secs;
        while (left > 0.05) { const want = Math.max(0.5, t.shots[shot++ % t.shots.length]); const len = left - want < 0.6 || lens.length === 7 ? left : want; lens.push(r1(len)); left -= len; }
        if (lens.length > 1) { chops.push({ do: 'chop', on: p.id, lens, off: !!p.hasSound, why: `it cuts every ${mean.toFixed(1)} s${p.hasSound ? '. Tick this only if nobody is talking in it' : ''}` }); return; }
      }
      // pictures carry text: long enough to read
      const pic = p.kind === 'picture';
      const want = r1(Math.max(pic ? 2 : 0.6, Math.min(pic ? 6 : 15, (share[i] / sum) * room)));
      if (Math.abs(want - p.secs) >= 0.3) out.push({ do: 'trim', on: p.id, amount: want, why: 'its rhythm' });
    });
  }
  if (take.has('text') && o.texts) out.push({ do: 'textstyle', ...textDesign(t), why: t.captions.look });
  if (take.has('music')) { const mood = { high: 'Action / epic', medium: 'Fun / comedy', low: 'Calm / emotional' }[t.music.energy]; if (t.music.kind !== 'none' && o.moods.includes(mood)) out.push({ do: 'music', value: mood, why: `${t.music.energy} energy there` }); }
  // a chopped piece becomes several: last
  return [...out, ...chops];
}
