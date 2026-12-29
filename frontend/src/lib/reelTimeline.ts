import type { Art } from '@/lib/slideArt';
import type { StoryKind } from '@/lib/reelStory';
import { useSyncExternalStore } from 'react';
import { API_BASE } from './api';
import { playLen, sourceAt, speedParts, type Fx, type Join } from './pro-core';
import type { PlanItem } from './reelPlan';
import type { Story } from './director';

/* ───────────── what can go on a timeline (backend: reels/media.util.ts) ───────────── */

export type MediaFrom = 'trailer' | 'mine' | 'library' | 'cut' | 'phone';
export type MediaKind = 'video' | 'gif' | 'image' | 'sound';
export interface MediaItem {
  ref: string; from: MediaFrom; kind: MediaKind; name: string; group: string; secs: number; hasAudio: boolean;
  film?: string; clips?: Array<{ start: number; end: number }>; credit?: string; license?: string; faces?: string[];
  bars?: { x: number; y: number; w: number; h: number; srcW: number; srcH: number } | null;
}
export interface MediaList { items: MediaItem[]; total: number; folder: string; importing: string | null }
/** the file a preview video plays, as the timeline points at it (for its sound wave) */
export const refOfSrc = (src: string): string | null => {
  const m = /[?&]ref=([^&]+)/.exec(src) || null;
  if (m) return decodeURIComponent(m[1]);
  const t = /\/reels\/film-trailers\/([^/]+)\/file/.exec(src);
  return t ? `trl:${t[1]}` : null;
};
export const mediaUrl = (ref: string) => `${API_BASE}/reel-media/file?ref=${encodeURIComponent(ref)}`;
export const thumbUrl = (ref: string, t = 0) => `${API_BASE}/reel-media/thumb?ref=${encodeURIComponent(ref)}&t=${t.toFixed(1)}`;
/** A library GIF has its own small picture (see-through parts kept). */
export const itemThumb = (x: { ref: string; kind: MediaKind; secs: number }) => (x.kind === 'gif' && x.ref.startsWith('lib:') ? `${API_BASE}/reels/fun/file/${x.ref.slice(4)}?thumb=1` : thumbUrl(x.ref, Math.min(1, x.secs / 2)));

/* ───────────── the timeline ───────────── */

/** A video you placed on the main track. */
export interface MediaClip { /** your title video, and where it goes */ title?: 'afterCover' | 'end'; key: string; ref: string; name: string; start: number; end: number; /** the whole file */ dur: number; hasAudio: boolean; volume: number; /** 'fill' or a zoom, as for trailer shots */ size: string; /** music gets quieter while it plays */ duck: boolean; /** made by the smart edit: what's already in it */ talk?: { credit: string; trailer: boolean };
  /** full screen following a face: [seconds in the file, 0–1 across the picture] */ follow?: Array<[number, number]>;
  /** a picture, not a video: it has no time of its own (its length is the block's) */ still?: boolean; /** which part of a wide picture is seen, 0–1 */ focus?: number }
export interface Box { x: number; y: number; w: number; h: number }
export type TextLook = 'box' | 'plain' | 'outline';
/** Your own design of a text (what isn't set comes from its look). */
export interface TextStyle { font?: string; color?: string; /** '' = no box */ bg?: string; stroke?: string; strokeW?: number; glow?: string; align?: 'left' | 'center' | 'right'; caps?: boolean; italic?: boolean; spacing?: number; /** a second colour: the letters fade into it */ to?: string; /** the word being said */ hi?: string }
/** How the words come: all at once, letter by letter, word by word, or the spoken word lit up */
export type WordMode = 'type' | 'words' | 'karaoke';
/** Something over the main track, at its own time. */
export interface Layer {
  /** a picture that fills its box (its edges are cut) */ fill?: boolean; id: string; row: 'over' | 'text' | 'sound' | 'fx'; /** adjust = looks and effects over everything below, for a while */ kind: MediaKind | 'text' | 'adjust'; name: string; at: number; len: number;
  ref?: string; /** where in its own file it starts; the whole file (0 = no length: pictures, texts, GIFs) */ start: number; dur: number;
  hasAudio: boolean; volume: number; box: Box; round: boolean; mirror: boolean; duck: boolean; /** hidden or muted, but still there */ off?: boolean;
  text?: string; look?: TextLook; textSize?: number; style?: TextStyle; words?: WordMode; /** when each word is said (seconds into the text) */ timing?: number[];
  fx?: Fx;
  /** how much closer inside its own box (1 = as it is): a trailer's black bars stay out of it */ near?: number;
  /** a wide video that fills the screen: which part is seen, 0 = its left, 1 = its right (none = the middle) */ pan?: number;
  /** a film-title effect (lib/cine): how a text is drawn letter by letter, or what bursts behind a sticker */
  cine?: string;
  /** put there by auto-fill: for which film and what; where it was put (moved by you = it stays where you left it); away = its film isn't on the timeline now */
  auto?: { id: string; at: number; len: number; need?: number; away?: boolean };
  /** your own recorded voice: for which part, and the piece it stays with (where that piece was, and how far into it you start) */
  mine?: { part: string; id: string; was: number; off: number };
}
export interface Tracks { /** what was done to this edit, newest last: goes along with Undo */ log?: Array<{ at: number; by: string; text: string; ops: string[] }>;
  media: MediaClip[]; layers: Layer[];
  /** what you want to say on each part (My voice), by the part's id */
  say?: Record<string, string>;
  /** looks, effects, speed … of the pieces on the main track (by their id) */
  fx?: Record<string, Fx>;
  /** your transitions, by the id of the piece before them */
  joins?: Record<string, Join>;
  /** what you changed inside a slide (its words, pictures, boxes), by the piece's id */
  art?: Record<string, Art>;
  /** a slide or picture that shouldn't fill the screen: 'whole' on a blurred copy, by the piece's id */
  fits?: Record<string, 'fill' | 'whole'>;
  /** which kinds of story slides are in it (none = only the story) */
  kinds?: StoryKind[];
  /** over the whole Reel */
  master?: Fx;
  /** auto-filled pieces of an older draft already got the film-title effects (once: what you pick afterwards stays) */
  cined?: boolean;
  /** the edit follows the music: filled texts and stickers hit on a beat; the picture pushes on the hard beats */
  beat?: { extras?: boolean; pulse?: boolean };
  /** no light sweeping over the cover, the ending and the signature */
  noLight?: boolean;
  /** your title video was put in (taken out by you = it stays out) */
  titled?: boolean;
  /** the plan a video without you on camera was built from (lib/director) */
  story?: Story | null;
  /** markers you put on the timeline (seconds) */
  marks?: number[];
  /** rows you locked (can't be changed by a click or a drag) or turned off (hidden / silent, also in the made Reel) */
  rows?: { lock?: RowName[]; off?: RowName[] };
}
export type RowName = 'main' | 'fx' | 'over' | 'text' | 'sound' | 'music';
export const NO_TRACKS: Tracks = { media: [], layers: [], cined: true };

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
/** the shortest a block can be: about one picture of the video */
export const MIN_LEN = 0.033;
let made = 0;
export const newKey = () => `${Date.now().toString(36)}${(made++).toString(36)}`;

/** Where your video can sit (fractions of the frame). */
export const PLACES: Array<{ id: string; label: string; box: Box; round?: boolean }> = [
  { id: 'full', label: 'Full screen', box: { x: 0, y: 0, w: 1, h: 1 } },
  { id: 'bottom', label: 'Bottom half', box: { x: 0, y: 0.5, w: 1, h: 0.5 } },
  { id: 'top', label: 'Top half', box: { x: 0, y: 0, w: 1, h: 0.5 } },
  { id: 'circle', label: 'Circle', box: { x: 0.62, y: 0.09, w: 0.33, h: 0.19 }, round: true },
  { id: 'corner', label: 'Corner box', box: { x: 0.6, y: 0.09, w: 0.35, h: 0.26 } },
];
/** A round picture is as high as it is wide, in pixels. */
export const boxOf = (l: Pick<Layer, 'box' | 'round'>, size: { w: number; h: number }): Box => (l.round ? { ...l.box, h: (l.box.w * size.w) / size.h } : l.box);

export const clipFrom = (x: MediaItem, part?: { start: number; end: number }): MediaClip => ({
  key: newKey(), ref: x.ref, name: x.name, start: part?.start ?? 0, end: part?.end ?? x.secs, dur: x.secs, hasAudio: x.hasAudio, volume: 1, size: 'fill', duck: true,
});
export const stillFrom = (x: { ref: string; name: string }, secs = 3): MediaClip => ({ key: newKey(), ref: x.ref, name: x.name, start: 0, end: secs, dur: 600, hasAudio: false, volume: 0, size: 'fill', duck: false, still: true });
export function layerFrom(x: MediaItem, at: number, part?: { start: number; end: number }): Layer {
  const sound = x.kind === 'sound';
  const place = x.kind === 'video' ? PLACES[4] : { box: { x: 0.3, y: 0.12, w: 0.4, h: 0.225 }, round: false };
  const timed = x.kind === 'video' || sound;
  return {
    id: newKey(), row: sound ? 'sound' : 'over', kind: x.kind, name: x.name, ref: x.ref, at: r2(at), len: r2(part ? part.end - part.start : timed ? x.secs || 2 : 2.5), start: part?.start ?? 0, dur: timed ? x.secs : 0,
    hasAudio: x.hasAudio && x.kind !== 'gif', volume: 1, box: place.box, round: !!place.round, mirror: false, duck: x.kind === 'video' && x.from === 'mine',
    // it slams in with light and sparks behind it
    ...(sound ? {} : { cine: 'burst', fx: { enter: 'slam', leave: 'fade' } }),
  };
}
/** Looks and effects over everything below, from `at` on. */
export const adjustLayer = (at: number, len = 2): Layer => ({ id: newKey(), row: 'fx', kind: 'adjust', name: 'Adjustment', at: r2(at), len, start: 0, dur: 0, hasAudio: false, volume: 1, box: { x: 0, y: 0, w: 1, h: 1 }, round: false, mirror: false, duck: false, fx: { look: 'teal' } });
export const textLayer = (at: number, text = 'Your text'): Layer => ({ id: newKey(), row: 'text', kind: 'text', name: text, text, look: 'box', textSize: 84, at: r2(at), len: 2.5, start: 0, dur: 0, hasAudio: false, volume: 1, box: { x: 0, y: 0.62, w: 1, h: 0.2 }, round: false, mirror: false, duck: false });

/** Your videos join the planned pieces: before the closing slides when you haven't put them anywhere yet. */
export const clipLen = (m: MediaClip, fx?: Fx) => Math.round(playLen(m.start, m.end, fx) * 1000) / 1000;
export function withMedia(items: PlanItem[], media: MediaClip[], fx: Record<string, Fx> = {}, titleAt = 0): PlanItem[] {
  if (!media.length) return items;
  const piece = (m: MediaClip): PlanItem => ({ pic: { kind: 'media', key: m.key }, secs: clipLen(m, fx[`m-${m.key}`]) });
  const own = media.filter(m => !m.title).map(piece);
  const list = !own.length ? items : items.length > 1 ? [...items.slice(0, -1), ...own, items[items.length - 1]] : [...items, ...own];
  // your title video: at the front (the hook cover goes before it), or after the first slide when that one is the cover
  const first = media.filter(m => m.title === 'afterCover').map(piece), last = media.filter(m => m.title === 'end').map(piece);
  const k = Math.min(titleAt, list.length);
  return [...list.slice(0, k), ...first, ...list.slice(k), ...last];
}

/** Seconds in the Reel for one second of the file, at its speed. */
export const unitOf = (fx?: Fx) => playLen(0, 1, fx?.still ? undefined : fx) || 1;
/** The moment of its file a layer shows `t` seconds after it starts, and the speed there. */
export const layerSource = (l: Layer, t: number) => sourceAt(l.start, l.start + l.len / unitOf(l.fx), l.fx, t);
/** A moment of the file → seconds into the piece. */
export function playAt(start: number, end: number, fx: Fx | undefined, pos: number): number {
  const p = speedParts(start, end, fx).find(x => pos < x.to) || speedParts(start, end, fx).pop()!;
  return p.at + (Math.max(p.from, Math.min(p.to, pos)) - p.from) / p.speed;
}
/** A drag on a block's edge or middle. `dx` in seconds. Files can't play before their start or after their end. */
export function dragLayer(l: Layer, how: 'move' | 'l' | 'r', dx: number): Layer {
  if (how === 'move') return { ...l, at: r2(Math.max(0, l.at + dx)) };
  if (how === 'r') return { ...l, len: r3(Math.max(MIN_LEN, Math.min(l.dur && !l.fx?.still ? (l.dur - l.start) * unitOf(l.fx) : 60, l.len + dx))) };
  const u = unitOf(l.fx);
  const d = Math.max(-l.at, l.dur ? -l.start * u : -60, Math.min(l.len - MIN_LEN, dx));
  return { ...l, at: r3(l.at + d), len: r3(l.len - d), start: l.dur ? r3(l.start + d / u) : 0 };
}
export function dragPart(c: { start: number; end: number }, how: 'l' | 'r', dx: number, dur: number, min = MIN_LEN): { start: number; end: number } {
  return how === 'l' ? { start: r2(Math.max(0, Math.min(c.end - min, c.start + dx))), end: c.end } : { start: c.start, end: r2(Math.min(dur, Math.max(c.start + min, c.end + dx))) };
}

/** What the renderer gets. `lead` = seconds of a cover that's added in front afterwards. Texts carry the number of their picture. */
/** One state of a text whose words come one after another: from–to in seconds, how much is shown, which word is lit. */
export interface TextState { from: number; to: number; shown: number; lit: number }
/** `shown` counts letters for 'type', words otherwise. One state for a plain text. */
export function textStates(l: Layer): TextState[] {
  // half of a split text: its words go on where the other half stopped
  const [before, after] = l.fx?.part || [0, 0];
  if (l.words && (before || after)) {
    const all = textStates({ ...l, len: before + l.len + after, fx: undefined }).map(s => ({ ...s, from: Math.max(0, r3(s.from - before)), to: Math.min(l.len, r3(s.to - before)) }));
    const mine = all.filter(s => s.to - s.from > 0.005);
    if (mine.length) return mine;
  }
  const words = (l.text || '').split(/\s+/).filter(Boolean);
  if (!l.words || words.length < 1) return [{ from: 0, to: l.len, shown: Infinity, lit: -1 }];
  if (l.words === 'type') {
    const n = [...(l.text || '')].length;
    const steps = Math.min(24, n);
    const span = Math.min(l.len * 0.6, n * 0.06);
    return Array.from({ length: steps }, (_, i) => ({ from: (i / steps) * span, to: i === steps - 1 ? l.len : ((i + 1) / steps) * span, shown: Math.ceil(((i + 1) / steps) * n), lit: -1 }));
  }
  const starts = words.map((_, i) => (l.timing?.length === words.length ? l.timing[i] : (i / words.length) * l.len * (l.words === 'words' ? 0.6 : 1)));
  return words.slice(0, 24).map((_, i, a) => ({ from: i ? Math.min(l.len, starts[i]) : 0, to: i === a.length - 1 ? l.len : Math.min(l.len, starts[i + 1]), shown: l.words === 'words' ? (i === a.length - 1 ? Infinity : i + 1) : Infinity, lit: l.words === 'karaoke' ? i : -1 })).filter(x => x.to - x.from > 0.03);
}
/** The picture(s) of a text: their numbers and where they go. */
export interface TextPics { pics: number[]; box: Box; /** a film-title effect: all its pictures in one file (bytes, and for how many frames each shows) */ seq?: Array<[number, number]>; /** it lies with the pictures, under the texts */ under?: boolean }
export function layersForRender(layers: Layer[], lead: number, size: { w: number; h: number }, picOf: (id: string) => TextPics | undefined) {
  return layers.filter(l => !l.off).flatMap((l): Array<Record<string, unknown>> => {
    const cut = Math.max(0, lead - l.at); // began under the cover
    if (l.len - cut < 0.01) return [];
    const base = { at: r3(Math.max(0, l.at - lead)), len: r3(l.len - cut), start: r3(l.start + (l.dur ? cut / unitOf(l.fx) : 0)), volume: l.volume, duck: l.duck && l.volume > 0, fx: l.fx };
    if (l.kind === 'adjust') return [{ ...base, kind: 'adjust' }];
    if (l.kind === 'text') {
      const p = picOf(l.id);
      if (!p) return [];
      if (l.cine) return p.pics.length ? [{ ...base, kind: 'image', pic: p.pics[0], box: p.box, fit: 'contain', seq: p.seq, under: p.under, from: cut || undefined, whole: l.len }] : [];
      return textStates(l).flatMap((s, i) => {
        const at = l.at + s.from - lead;
        const len = s.to - s.from + Math.min(0, at);
        return p.pics[i] === undefined || len < 0.01 ? [] : [{ ...base, kind: 'image', pic: p.pics[i], box: p.box, fit: 'contain', at: Math.max(0, at), len, from: s.from - Math.min(0, at), whole: l.len }];
      });
    }
    return [{ ...base, kind: l.kind, ref: l.ref, box: boxOf(l, size), round: l.round, mirror: l.mirror, pan: l.pan, near: l.near, fit: l.kind === 'video' || l.fill ? 'cover' : 'contain' }];
  });
}

/** Same film, names written a little differently. */
export function sameFilm(a?: string, b?: string): boolean {
  const n = (t = '') => t.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\(\d{4}\)/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
  const x = n(a), y = n(b);
  return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 5 && (x.startsWith(y) || y.startsWith(x))));
}

/* ───────────── the clock: where the white line is ───────────── */

/** Kept outside React's state: it moves 60 times a second and only the line and the picture follow it. */
/** the preview makes no sound while your voice is recorded */
export const room = { quiet: false };

export class Clock {
  t = 0;
  playing = false;
  /** goes up whenever the players must jump to `t` */
  n = 0;
  total = 0;
  /** this part again and again */
  private loop: [number, number] | null = null;
  private raf = 0;
  private last = 0;
  private readonly subs = new Set<() => void>();
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  private tell() { this.subs.forEach(f => f()); }
  seek = (t: number) => { this.t = Math.max(0, Math.min(this.total || 0, t)); this.n++; this.tell(); };
  setTotal(v: number) { this.total = v; if (this.t > v) this.seek(v); }
  play = () => {
    if (this.playing || !this.total) return;
    if (this.t >= this.total - 0.05) this.t = 0;
    this.playing = true; this.n++; this.last = performance.now();
    const step = (now: number) => {
      if (!this.playing) return;
      this.t += (now - this.last) / 1000;
      this.last = now;
      if (this.loop && this.t >= this.loop[1]) { this.t = this.loop[0]; this.n++; }
      if (this.t >= this.total) { this.t = this.total; this.pause(); return; }
      this.tell();
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
    this.tell();
  };
  pause = () => { if (!this.playing) return; this.playing = false; cancelAnimationFrame(this.raf); this.n++; this.tell(); };
  /** never the same jump number as another clock, so players always follow the one that's shown */
  playLoop = (from: number, to: number) => { this.pause(); this.n += 1e6; this.total = to + 1; this.loop = [from, Math.max(from + 0.3, to)]; this.seek(from); this.play(); };
  toggle = () => (this.playing ? this.pause() : this.play());
}
/** Follow the clock; redraws only when what `pick` gives back changes (a number, text or true / false). */
export function useClock<T extends number | string | boolean>(c: Clock, pick: (c: Clock) => T): T {
  return useSyncExternalStore(c.subscribe, () => pick(c), () => pick(c));
}

/* ───────────── your last edit of this post ───────────── */

const DRAFTS = 'reelDrafts.v1';
export function readDraft<T>(key: string): T | null {
  try { return ((JSON.parse(localStorage.getItem(DRAFTS) || '{}') as Record<string, { d: T }>)[key]?.d) ?? null; } catch { return null; }
}
export function keepDraft(key: string, d: unknown | null) {
  try {
    const all = JSON.parse(localStorage.getItem(DRAFTS) || '{}') as Record<string, { at: number; d: unknown }>;
    if (d === null) delete all[key]; else all[key] = { at: Date.now(), d };
    // the 15 newest; fewer when they don't fit (pictures you put in take room)
    const list = Object.entries(all).sort((a, b) => b[1].at - a[1].at);
    for (const n of [15, 5, 1]) try { localStorage.setItem(DRAFTS, JSON.stringify(Object.fromEntries(list.slice(0, n)))); break; } catch { /* try with fewer */ }
  } catch { /* private window: only this time */ }
}
