import type { Fx, Join } from './pro-core';
import { textStyles } from './feel';
import { carry, type FilmShots, type Piece } from './autoEdit';
import { newKey, textLayer, type Layer, type MediaClip, type MediaItem, type Tracks } from './reelTimeline';

/**
 * A video without you on camera: from the approved plan to normal blocks. No screen, no network: only sums, so it can be tested
 * (backend/src/reels/director.spec.ts). The plan itself comes from backend: reels/director.util.ts.
 */
export type AssetKind = 'picture' | 'shot' | 'slide';
export interface Asset {
  v: number; kind: AssetKind; label: string; what: string; max: number;
  /** a kept picture or a trailer */ ref?: string; start?: number; end?: number; dur?: number; zoom?: number; /** which part of a wide one is seen, 0–1 */ pan?: number;
  /** a slide: its place on the main track */ piece?: string; /** where it comes from */ from: string;
}
export interface Seg { id: string; role: string; v: number; secs: number; move: string; join: string; text: string; say: string; sound: string; why: string; /** the voice made for `say` */ voice?: { ref: string; secs: number; of: string } }
export interface Story { idea: string; tone: string; mood: string; look: string; by: string; segs: Seg[]; assets: Asset[] }
export const ROLE_NAMES: Record<string, string> = { hook: 'Opening', intro: 'The film', story: 'Story', cast: 'Cast', craft: 'Craft', music: 'Music', highlight: 'Highlight', strength: 'What works', weakness: 'What doesn’t', verdict: 'Verdict', rating: 'Rating', recommend: 'Who it’s for', cta: 'Closing', moment: 'Moment' };

/** everything the plan put on the timeline starts with this, then the part's id */
export const PLANNED = 'plan-';
const r2 = (n: number) => Math.round(n * 100) / 100;
/** voice and picture of a part belong together: it lasts as long as what is said (a shot can't be longer than it is) */
export const segLen = (s: Seg, a?: Asset) => r2(Math.min(a?.kind === 'shot' ? a.max : 60, Math.max(s.secs, s.voice && s.voice.of === s.say ? s.voice.secs + 0.25 : 0)));
export const storySecs = (s: Story) => r2(s.segs.reduce((t, x) => t + segLen(x, s.assets.find(a => a.v === x.v)), 0));

/** The studied trailer (else its best moments) as materials, evenly over the film's trailers. */
export function shotAssets(films: FilmShots[], from: number, noSpoilers: boolean, most = 30): Asset[] {
  const each = Math.max(4, Math.floor(most / Math.max(1, films.length)));
  return films.flatMap(f => {
    const seen = (f.scenes || []).filter(s => s.what && !s.card && !(noSpoilers && s.spoiler) && s.end - s.start >= 0.8);
    const list = f.mine || !seen.length ? f.clips.filter(c => c.end - c.start >= 0.8).map(c => { const s = f.scenes?.find(q => (c.start + c.end) / 2 >= q.start && (c.start + c.end) / 2 <= q.end); return { ...c, what: s?.what || '', x: s?.x }; }) : seen.map(s => ({ start: s.start, end: s.end, what: [s.what, s.mood].filter(Boolean).join(', '), x: s.x }));
    const some = list.length <= each ? list : Array.from({ length: each }, (_, i) => list[Math.floor((i * list.length) / each)]);
    return some.map(c => ({ kind: 'shot' as const, label: `${f.title}, trailer at ${Math.floor(c.start / 60)}:${String(Math.floor(c.start % 60)).padStart(2, '0')}`, what: c.what, max: r2(c.end - c.start), ref: f.ref, start: c.start, end: c.end, dur: f.secs, zoom: f.zoom, pan: c.x, from: 'Trailer you added' }));
  }).map((a, i) => ({ ...a, v: from + i }));
}

export interface Sounds { voice: boolean; music: boolean }
/** the block of a part on the main track; a slide keeps its own */
export const segPiece = (s: Seg, a: Asset) => (a.kind === 'slide' ? a.piece! : `m-${PLANNED}${s.id}`);
function clipOf(s: Seg, a: Asset, snd: Sounds, /** the picture came this often before: another part of it is seen */ nth = 0): MediaClip {
  const key = `${PLANNED}${s.id}`, len = segLen(s, a);
  if (a.kind === 'picture') return { key, ref: a.ref!, name: a.label, start: 0, end: len, dur: 600, hasAudio: false, volume: 0, size: 'fill', duck: false, still: true, focus: a.pan ?? [undefined, 0.25, 0.75][nth % 3] };
  return { key, ref: a.ref!, name: a.label, start: a.start!, end: r2(a.start! + len), dur: a.dur || a.end!, hasAudio: true, volume: snd.voice ? 0 : snd.music ? 0.35 : 1, size: 'fill', duck: false, ...(a.pan !== undefined ? { follow: [[a.start!, a.pan]] as Array<[number, number]> } : {}) };
}
const same = (a: Seg, b: Seg) => JSON.stringify(a) === JSON.stringify(b);

export interface StoryBuild { tl: Tracks; order: string[]; secs: Record<string, number>; gone: string[]; /** parts whose blocks are new */ fresh: string[]; /** without the parts you took off the timeline */ story: Story }
/**
 * The main track of the plan. A part that is as it was in `was` keeps its block with everything you changed on it;
 * your title video and blocks that aren't the plan's stay where they are.
 */
export function buildStory(x: { tl: Tracks; pieces: Piece[]; story: Story; was?: Story | null; sounds: Sounds }): StoryBuild {
  const was = x.was, of = (st: Story, v: number) => st.assets.find(a => a.v === v)!;
  const ids = new Set(x.pieces.map(p => p.id));
  // a part you took off the timeline by hand, and left alone in the plan, stays away
  const lost = (s: Seg) => { const o = was?.segs.find(q => q.id === s.id); return !!o && same(o, s) && of(was!, o.v)?.ref === of(x.story, s.v)?.ref && !ids.has(segPiece(o, of(was!, o.v))); };
  const story: Story = { ...x.story, segs: x.story.segs.filter(s => !lost(s)) };
  const keep = (s: Seg) => { const o = was?.segs.find(q => q.id === s.id); return !!o && same(o, s) && ids.has(segPiece(s, of(story, s.v))) && of(was!, o.v)?.ref === of(story, s.v).ref; };
  const fresh = story.segs.filter(s => !keep(s)).map(s => s.id);
  const fx: Record<string, Fx> = { ...x.tl.fx }, joins: Record<string, Join> = { ...x.tl.joins }, secs: Record<string, number> = {};
  const old = new Map(x.tl.media.map(m => [m.key, m])), media = x.tl.media.filter(m => !m.key.startsWith(PLANNED));
  const mine = new Set<string>();
  for (const s of story.segs) {
    const a = of(story, s.v), id = segPiece(s, a);
    mine.add(id);
    if (a.kind !== 'slide') media.push(keep(s) ? old.get(`${PLANNED}${s.id}`)! : clipOf(s, a, x.sounds, story.segs.slice(0, story.segs.indexOf(s)).filter(q => q.v === s.v).length));
    if (keep(s)) continue;
    if (a.kind !== 'shot') secs[id] = segLen(s, a);
    const f: Fx = {};
    if (s.move && a.kind !== 'shot') { f.move = s.move; f.moveAmt = a.kind === 'slide' ? 22 : 45; }
    // closer, so the trailer's own black bars are off the screen (like any camera setting, yours to change)
    if (a.kind === 'shot' && (a.zoom || 1) > 1.01) f.keys = [{ t: 0, x: 0, y: 0, s: a.zoom!, r: 0, o: 1 }];
    if (story.look && a.kind !== 'slide') { f.look = story.look; f.lookAmt = 25; }
    if (Object.keys(f).length) fx[id] = f; else delete fx[id];
    joins[id] = s.join === 'cut' ? { type: 'cut', d: 0 } : { type: s.join, d: 0.4 };
  }
  // what the last plan put there and this one doesn't use
  const gone = x.pieces.filter(p => !mine.has(p.id) && (p.id.startsWith(`m-${PLANNED}`) || (!p.clip && story.assets.some(a => a.piece === p.id)))).map(p => p.id);
  for (const id of gone) { delete fx[id]; delete joins[id]; }
  const others = x.pieces.filter(p => !mine.has(p.id) && !gone.includes(p.id)), line = story.segs.map(s => segPiece(s, of(story, s.v)));
  // the parts are in the order they were planned in: then what you moved on the timeline stays where you put it
  const common = (st: Story, o: Story) => st.segs.filter(s => o.segs.some(q => q.id === s.id)).map(s => s.id).join();
  const mineFirst = !!was && !!common(was, story) && common(was, story) === common(story, was);
  let order = mineFirst ? x.pieces.filter(p => !gone.includes(p.id)).map(p => p.id) : [...line];
  // new parts go behind the one before them; blocks of yours stay behind the one they followed
  if (mineFirst) line.forEach((id, i) => { if (!order.includes(id)) { const s = story.segs[i], o = was!.segs.find(q => q.id === s.id), then = o && x.pieces.findIndex(p => p.id === segPiece(o, of(was!, o.v))); const at = then !== undefined && then >= 0 ? order.indexOf(x.pieces.slice(0, then).reverse().find(p => order.includes(p.id))?.id || '') : i ? order.indexOf(line[i - 1]) : -1; order.splice(at + 1, 0, id); } });
  else for (const p of others) {
    const i = x.pieces.indexOf(p), before = x.pieces.slice(0, i).reverse().find(q => order.includes(q.id));
    order.splice(before ? order.indexOf(before.id) + 1 : 0, 0, p.id);
  }
  order = [...new Set(order)];
  return { tl: { ...x.tl, media, fx, joins, story }, order, secs, gone: gone.filter(id => !id.startsWith('m-')), fresh, story };
}

const boxFor = (text: string, y: number, size: number) => ({ x: 0.06, y, w: 0.88, h: Math.min(0.3, (Math.ceil((text.length * size * 0.72) / 900) * size * 1.76 + 40) / 1920) });
/** Texts, voice and soft sounds of the new parts; everything else moves along with its block. */
export function storyLayers(x: { layers: Layer[]; before: Piece[]; now: Piece[]; story: Story; fresh: string[]; blips: Map<string, MediaItem> }): Layer[] {
  const { story, fresh } = x, live = new Set(story.segs.map(s => s.id));
  const seg = (l: Layer) => (l.id.startsWith(PLANNED) ? l.id.slice(PLANNED.length).split('.')[0] : null);
  const kept = x.layers.filter(l => { const s = seg(l); return s === null || (live.has(s) && !fresh.includes(s)); });
  const style = textStyles(story.tone);
  let spoken = 0;
  const made = story.segs.flatMap((s, i): Layer[] => {
    const p = x.now.find(q => q.id === segPiece(s, story.assets.find(a => a.v === s.v)!));
    if (!p) return [];
    const at = r2(p.at + (i ? 0.25 : 0.1)), id = (k: string) => `${PLANNED}${s.id}.${k}`;
    const voiceAt = Math.max(p.at + 0.05, spoken), voice = s.voice && s.voice.of === s.say ? s.voice : null;
    if (voice) spoken = r2(voiceAt + voice.secs + 0.08);
    if (!fresh.includes(s.id)) return [];
    const big = s.role === 'rating' || s.role === 'verdict' || s.role === 'hook', size = big ? 96 : 76, blip = x.blips.get(s.sound);
    return [
      ...(s.text && p.secs > 0.9 ? [{ ...textLayer(at, s.text), id: id('text'), len: r2(Math.max(0.8, Math.min(4, p.secs - 0.4))), look: 'plain' as const, textSize: size, cine: big ? style.hook : style.texts[i % 2], box: boxFor(s.text, s.role === 'rating' ? 0.4 : big ? 0.12 : 0.66, size) }] : []),
      ...(voice ? [{ ...textLayer(r2(voiceAt)), id: id('voice'), row: 'sound' as const, kind: 'sound' as const, name: `Voice: ${s.say.slice(0, 40)}`, text: undefined, look: undefined, textSize: undefined, ref: voice.ref, start: 0, dur: voice.secs, len: voice.secs, hasAudio: true, volume: 1, duck: true }] : []),
      ...(blip ? [{ ...textLayer(r2(p.at)), id: id('sound'), row: 'sound' as const, kind: 'sound' as const, name: blip.name, text: undefined, look: undefined, textSize: undefined, ref: blip.ref, start: 0, dur: blip.secs, len: r2(Math.min(blip.secs || 1.5, 2)), hasAudio: true, volume: 0.22 }] : []),
    ];
  });
  // a voice never talks over the one before: they all queue again
  const all = [...carry(kept, x.before, x.now), ...made];
  let free = 0;
  const starts = new Map<string, number>();
  for (const s of story.segs) {
    const l = all.find(q => q.id === `${PLANNED}${s.id}.voice`), p = x.now.find(q => q.id === segPiece(s, story.assets.find(a => a.v === s.v)!));
    if (!l || !p) continue;
    const t = fresh.length ? Math.max(l.at, free) : l.at;
    starts.set(l.id, r2(t)); free = t + l.len + 0.08;
  }
  return all.map(l => (starts.has(l.id) ? { ...l, at: starts.get(l.id)! } : l));
}

/** How each part is treated, in plain words (the plan as a table). */
export const MOVE_NAMES: Record<string, string> = { pushin: 'Slow zoom in', pullout: 'Slow zoom out', panleft: 'Pan left', panright: 'Pan right', panup: 'Pan up', pandown: 'Pan down', diagonal: 'Diagonal move', settle: 'Quick zoom out', '': 'No move' };
export const JOIN_NAMES: Record<string, string> = { cut: 'Plain cut', fade: 'Soft fade', fadeblack: 'Through black', flash: 'Flash', zoomblur: 'Zoom blur', zoomin: 'Zoom in', whipleft: 'Whip left', whipright: 'Whip right', slideup: 'Slide up', smoothleft: 'Slide left', glow: 'Glow', leak: 'Light leak', glitch: 'Glitch', circleopen: 'Circle' };
export const newSeg = (v: number, secs = 3): Seg => ({ id: newKey(), role: 'moment', v, secs, move: 'pushin', join: 'fade', text: '', say: '', sound: '', why: '' });
