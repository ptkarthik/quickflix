import type { Over, Placed } from '@/components/ott/ReelStage';
import type { ProTab } from '@/components/ott/ReelPro';
import { BLENDS, EFFECT_LIST, ENTERS, LOOKS, LOOPS, MOVES, RAMPS, SHAPES, VOICES, playLen, type Fx, type Join } from './pro-core';
import { textLayer, type Layer, type TextStyle, type WordMode } from './reelTimeline';

/* ───────────── one tool from the Edit panel: hover = see it, click = use it, drag = put it on the timeline ───────────── */

export interface TextDesign { style: TextStyle; look: 'box' | 'plain'; words?: WordMode; enter?: string; /** a film-title effect (lib/cine) */ cine?: string }
export interface Tool {
  name: string;
  /** a transition */
  join?: Join;
  /** a look, effect, move, speed … */
  fx?: Partial<Fx>;
  /** a text design */
  text?: TextDesign;
  /** a whole style: these transitions, taking turns, everywhere */
  all?: { joins: string[]; d: number };
}
/** where it can land */
export type ToolKind = 'join' | 'text' | 'top' | 'sound' | 'speed' | 'fx';
export const TOOL = 'application/x-cineai-tool-';
const has = (fx: Partial<Fx> | undefined, ...k: Array<keyof Fx>) => !!fx && k.some(x => x in fx);
export const kindOf = (t: Tool): ToolKind => (t.join ? 'join' : t.text ? 'text' : has(t.fx, 'enter', 'leave', 'loop', 'shape', 'blend') ? 'top' : has(t.fx, 'voice') ? 'sound' : has(t.fx, 'speed', 'ramp', 'reverse') ? 'speed' : 'fx');
/** The tool on top of what's there (one more effect joins the others). */
export function withTool(fx: Fx | undefined, p: Partial<Fx>): Fx {
  const list = p.effects ? [...(fx?.effects || []).filter(e => !p.effects!.some(x => x.id === e.id)), ...p.effects].slice(-6) : undefined;
  return { ...fx, ...p, ...(list ? { effects: list } : {}) };
}

/* ───────────── everything on a block, as blocks of its own ───────────── */

export interface FxPart {
  key: string; label: string;
  /** where it's changed */
  tab: ProTab;
  /** what takes it off again */
  clear: Partial<Fx>;
  /** what it is, when it can also stand alone over any part of the Reel */
  free?: Partial<Fx>;
  /** only at the start / the end of the block: how long */
  side?: 'enter' | 'leave'; secs?: number;
}
const label = (l: Array<{ id: string; label: string }>, id?: string) => l.find(x => x.id === id)?.label || id || '';
export function partsOf(fx?: Fx | null): FxPart[] {
  if (!fx) return [];
  const out: FxPart[] = [];
  if (fx.look) out.push({ key: 'look', label: label(LOOKS, fx.look), tab: 'looks', clear: { look: undefined, lookAmt: undefined }, free: { look: fx.look, lookAmt: fx.lookAmt } });
  if (fx.lut) out.push({ key: 'lut', label: 'My LUT', tab: 'looks', clear: { lut: undefined }, free: { lut: fx.lut } });
  if (fx.grade) out.push({ key: 'grade', label: 'Colour', tab: 'colour', clear: { grade: undefined }, free: { grade: fx.grade } });
  for (const e of fx.effects || []) out.push({ key: `e-${e.id}`, label: label(EFFECT_LIST, e.id), tab: 'effects', clear: { effects: fx.effects!.filter(x => x.id !== e.id) }, free: { effects: [e] } });
  if (fx.move) out.push({ key: 'move', label: label(MOVES, fx.move), tab: 'animate', clear: { move: undefined, moveAmt: undefined }, free: { move: fx.move, moveAmt: fx.moveAmt } });
  if (fx.keys?.length) out.push({ key: 'keys', label: fx.keys.length > 1 ? `${fx.keys.length} keyframes` : 'Place', tab: fx.keys.length > 1 ? 'animate' : 'place', clear: { keys: undefined } });
  if (fx.enter) out.push({ key: 'enter', label: `In: ${label(ENTERS, fx.enter)}`, tab: 'animate', clear: { enter: undefined, enterLen: undefined }, side: 'enter', secs: fx.enterLen ?? 0.45 });
  if (fx.leave) out.push({ key: 'leave', label: `Out: ${label(ENTERS, fx.leave)}`, tab: 'animate', clear: { leave: undefined, leaveLen: undefined }, side: 'leave', secs: fx.leaveLen ?? 0.35 });
  if (fx.loop) out.push({ key: 'loop', label: label(LOOPS, fx.loop), tab: 'animate', clear: { loop: undefined } });
  if (fx.rotate) out.push({ key: 'rotate', label: `Turned ${fx.rotate}°`, tab: 'animate', clear: { rotate: undefined } });
  if (fx.ramp) out.push({ key: 'ramp', label: label(RAMPS, fx.ramp), tab: 'speed', clear: { ramp: undefined } });
  else if (fx.speed) out.push({ key: 'speed', label: `${fx.speed}× speed`, tab: 'speed', clear: { speed: undefined } });
  if (fx.reverse) out.push({ key: 'reverse', label: 'Backwards', tab: 'speed', clear: { reverse: undefined } });
  if (fx.still) out.push({ key: 'still', label: 'Frozen', tab: 'speed', clear: { still: undefined } });
  if (fx.flipH || fx.flipV) out.push({ key: 'flip', label: 'Flipped', tab: 'speed', clear: { flipH: undefined, flipV: undefined } });
  if (fx.blend) out.push({ key: 'blend', label: label(BLENDS, fx.blend).replace(/ \(.*/, ''), tab: 'cutout', clear: { blend: undefined } });
  if (fx.shape) out.push({ key: 'shape', label: label(SHAPES, fx.shape), tab: 'cutout', clear: { shape: undefined } });
  if (fx.chroma) out.push({ key: 'chroma', label: 'Green screen', tab: 'cutout', clear: { chroma: undefined, chromaSim: undefined, chromaSoft: undefined } });
  if (fx.opacity !== undefined) out.push({ key: 'opacity', label: `${Math.round(fx.opacity * 100)}% visible`, tab: 'cutout', clear: { opacity: undefined } });
  if (fx.voice) out.push({ key: 'voice', label: label(VOICES, fx.voice), tab: 'sound', clear: { voice: undefined } });
  if (fx.fadeIn || fx.fadeOut) out.push({ key: 'fades', label: 'Sound fades', tab: 'sound', clear: { fadeIn: undefined, fadeOut: undefined } });
  if (fx.progress) out.push({ key: 'progress', label: 'Progress bar', tab: 'text', clear: { progress: undefined } });
  return out;
}
/** An effect block is called what it does. */
export const adjustName = (l: Pick<Layer, 'fx'>) => partsOf(l.fx).map(p => p.label).join(' + ') || 'Adjustment';

/* ───────────── trying a tool in the preview ───────────── */

export interface Scene { frames: Placed[]; overs: Over[]; layers: Layer[]; master?: Fx; /** played over and over */ from: number; to: number }
/** The Reel as it would be with this tool, and the part that shows it. `on` = the selected block (null = the whole Reel), `after` = the piece before the transition. */
export function tryTool(tool: Tool, s: { frames: Placed[]; overs: Over[]; layers: Layer[]; master?: Fx; total: number }, on: string | null, after: string | undefined, t: number): Scene | null {
  const quiet = (frames: Placed[]) => frames.map(f => (f.video ? { ...f, video: { ...f.video, volume: 0 } } : f));
  const layers = s.layers.filter(l => l.kind !== 'sound').map(l => ({ ...l, volume: 0 }));
  const base = { frames: quiet(s.frames), overs: s.overs, layers, master: s.master };
  const move = (frames: Placed[], k: number, by: number) => frames.map((f, i) => (i > k ? { ...f, at: f.at + by } : f));

  if (tool.all) {
    let frames = base.frames;
    let first = -1, last = 0;
    s.frames.slice(0, -1).forEach((f, k) => {
      if (!f.pid || !s.frames[k + 1].pid) return;
      const d = Math.min(tool.all!.d, f.secs * 0.45, s.frames[k + 1].secs * 0.45);
      frames = move(frames.map((x, i) => (i === k ? { ...x, join: { type: tool.all!.joins[k % tool.all!.joins.length], d } } : x)), k, (f.join?.d || 0) - d);
      if (first < 0) first = k;
      if (k <= first + 2) last = k + 1;
    });
    const from = first < 0 ? 0 : Math.max(0, frames[first + 1].at - 0.8);
    return { ...base, overs: [], frames, master: withTool(s.master, tool.fx || {}), from, to: first < 0 ? Math.min(s.total, 3) : Math.min(frames[last].at + 1.2, from + 8) };
  }
  if (tool.join) {
    const k = s.frames.findIndex(f => f.pid && f.pid === after);
    const a = s.frames[k], b = s.frames[k + 1];
    if (!a || !b) return null;
    const d = Math.min(tool.join.d, a.secs * 0.45, b.secs * 0.45);
    const at = b.at + (a.join?.d || 0) - d;
    return { ...base, overs: [], frames: move(base.frames.map((f, i) => (i === k ? { ...f, join: { ...tool.join!, d } } : f)), k, at - b.at), from: Math.max(a.at, at - 0.6), to: at + d + Math.min(0.7, b.secs - d) };
  }
  if (tool.text) {
    const { style, look, words, enter, cine } = tool.text;
    const l = layers.find(x => x.id === on && x.kind === 'text');
    if (!l) { const n: Layer = { ...textLayer(t), id: 'try', style, look, words, cine, len: 3, fx: enter ? { enter } : undefined }; return { ...base, overs: [], layers: [...layers, n], from: t, to: Math.min(s.total, t + n.len) }; }
    const as = { ...l, style, look, words, cine, timing: words === 'type' ? undefined : l.timing, fx: { ...l.fx, enter } };
    return { ...base, overs: [], layers: layers.map(x => (x === l ? as : x)), from: l.at, to: l.at + Math.min(l.len, 3) };
  }
  const p = tool.fx || {};
  if (p.voice) return null;
  /** the part of a block that shows this tool */
  const part = (at: number, len: number): { from: number; to: number } => {
    if (p.leave) return { from: Math.max(at, at + len - 1.5), to: at + len };
    if (p.enter) return { from: at, to: at + Math.min(len, 1.7) };
    if (p.move || p.speed || p.ramp || p.reverse) return { from: at, to: at + Math.min(len, 6) };
    const from = t > at && t < at + len - 0.8 ? t : at;
    return { from, to: Math.min(at + len, from + 2.5) };
  };
  const l = layers.find(x => x.id === on);
  if (l) return { ...base, overs: [], layers: layers.map(x => (x === l ? { ...l, fx: withTool(l.fx, p) } : x)), ...part(l.at, l.len) };
  const o = s.overs.find(x => x.sel === on);
  if (o) return { ...base, overs: s.overs.map(x => (x === o ? { ...o, fx: withTool(o.fx, p) } : x)), ...part(o.at, o.secs) };
  const k = on ? s.frames.findIndex(f => f.sel === on && f.pid === (f.id || f.pid)) : -1;
  if (k >= 0) {
    const f = base.frames[k];
    const fx = withTool(f.fx, p);
    const secs = f.video && (p.speed || p.ramp || p.reverse) ? playLen(f.video.start, f.video.end, fx) : f.secs;
    const d = f.join?.d || 0, came = s.frames[k - 1]?.join?.d || 0;
    // without the neighbours' transitions over it
    const r = part(f.at + came, Math.max(0.3, secs - d - came));
    return { ...base, overs: [], frames: move(base.frames.map((x, i) => (i === k ? { ...f, fx, secs } : x)), k, secs - f.secs), ...r };
  }
  return { ...base, master: withTool(s.master, p), ...part(0, s.total) };
}
