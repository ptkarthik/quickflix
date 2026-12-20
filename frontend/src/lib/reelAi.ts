import { EFFECT_LIST, ENTERS, LOOKS, MOVES, RAMPS, VOICES, transitionDef } from './pro-core';

/* Small steps on the timeline, from the AI or from a ready-made style (backend: reels/pro-ai.util.ts). You tick which ones happen. */

export interface EditStep {
  do: 'transition' | 'look' | 'effect' | 'speed' | 'move' | 'text' | 'voice' | 'trim' | 'order' | 'remove' | 'add' | 'music';
  /** the piece (its id), or 'all' */
  on?: string; value?: string; amount?: number; whoosh?: boolean;
  text?: string; at?: number; len?: number; order?: string[];
  item?: number; start?: number; end?: number; why: string;
}
export interface AiPiece { id: string; label: string; secs: number; kind: 'video' | 'picture' | 'shot'; hasSound?: boolean; now?: string }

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
