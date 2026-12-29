import type { Fx, Join } from './pro-core';
import type { Layer, MediaClip, Tracks } from './reelTimeline';
import { PLANNED } from './director';
import { carry, plain, type Line, type Piece, type Visual } from './autoEdit';

/**
 * The chat's changes on the timeline as it is now, also when you moved things by hand: lines of your talk are cut, brought back or
 * moved, pictures come and go. Pure, so it can be tested (backend/src/reels/edit-ops.spec.ts). Your files are never touched: only
 * which part of them is shown, and when.
 */
export type OpDo = 'cut' | 'keep' | 'move' | 'show' | 'face' | 'text' | 'untext' | 'volume' | 'transition' | 'look' | 'camera' | 'length' | 'remove' | 'place' | 'music' | 'swap' | 'add' | 'title' | 'erase' | 'fit';
export interface EditOp { do: OpDo; lines: number[]; on: string; v: number; after: number; value: string; amount: number; why: string; sure: number }
/** A line of the talk; `refs` = the recording and its cleaned copies (the same seconds in each) */
export interface Said extends Line { refs: string[] }

/** blocks the editor made: a trailer shot over you, and your voice under a slide */
export const SHOWN = 'shown-', VOICE = 'voice-';
const r2 = (n: number) => Math.round(n * 100) / 100;
const near = 0.12;

export interface Plan { tl: Tracks; order: string[]; secs: Record<string, number>; gone: string[]; notes: string[]; done: number;
  /** the music's new loudness (1 = as it is), a mood to put on */ musicVolume?: number; mood?: string;
  /** once the pieces have their new times: everything on top */ layers: (now: Piece[], made: Made) => Layer[] }
export interface Made { shot: (v: Visual, at: number, len: number) => Layer | null; text: (t: string, at: number, len: number) => Layer; subs: (l: Said, at: (t: number) => number | null) => Layer[]; key: () => string }

/** the slide your voice runs under */
const underOf = (pieces: Piece[], layers: Layer[]) => new Map(layers.filter(l => l.id.startsWith(VOICE)).flatMap(l => { const p = pieces.find(q => !q.clip && Math.abs(q.at - l.at) < 0.15); return p ? [[p.id, l] as const] : []; }));
/** where a moment of a recording is in the video now, also under a slide; null = it isn't in it */
export function momentAt(pieces: Piece[], layers: Layer[], refs: string[], t: number): number | null {
  for (const p of pieces) if (p.clip && !p.clip.title && plain(p.fx) && refs.includes(p.clip.ref) && t >= p.clip.start - 0.02 && t < p.clip.end + 0.02) return r2(p.at + Math.max(0, t - p.clip.start));
  for (const l of layers) if (l.id.startsWith(VOICE) && !l.off && l.ref && refs.includes(l.ref) && t >= l.start - 0.02 && t < l.start + l.len + 0.02) return r2(l.at + Math.max(0, t - l.start));
  return null;
}
/** from–to of a line in the video now; null = cut out (its middle is gone) */
export function lineSpan(s: Said, pieces: Piece[], layers: Layer[]): [number, number] | null {
  const mid = momentAt(pieces, layers, s.refs, (s.start + s.end) / 2);
  if (mid === null) return null;
  const half = (s.end - s.start) / 2;
  return [momentAt(pieces, layers, s.refs, s.start + 0.05) ?? r2(mid - half), momentAt(pieces, layers, s.refs, s.end - 0.05) ?? r2(mid + half)];
}
/** a moment of the video → which recording's second is heard there */
export function heardAt(pieces: Piece[], layers: Layer[], t: number): { ref: string; t: number } | null {
  const p = [...pieces].reverse().find(q => t >= q.at - 0.001 && t < q.at + q.secs);
  if (p?.clip && !p.clip.title && plain(p.fx)) return { ref: p.clip.ref, t: p.clip.start + t - p.at };
  const l = layers.find(q => q.id.startsWith(VOICE) && t >= q.at - 0.001 && t < q.at + q.len);
  return l?.ref ? { ref: l.ref, t: l.start + t - l.at } : null;
}

export function planOps(x: { tl: Tracks; pieces: Piece[]; said: Said[]; visuals: Visual[]; ops: EditOp[]; key: () => string; /** lines you marked */ must?: number[] }): Plan {
  const old = x.pieces, oldLayers = x.tl.layers;
  let pieces: Piece[] = old.map(p => ({ ...p, clip: p.clip && { ...p.clip } }));
  const fx: Record<string, Fx> = { ...x.tl.fx }, joins: Record<string, Join> = { ...x.tl.joins };
  let master = x.tl.master;
  const under = underOf(old, oldLayers);
  const secs: Record<string, number> = {}, gone: string[] = [], notes: string[] = [];
  const drop = new Set<string>();
  const changed = new Map<string, Partial<Layer>>();
  /** texts by block, pictures that are new, and what is cut from the video by time */
  const heads: Array<{ on: string; text: string; into: number; big: boolean }> = [], stills: MediaClip[] = [], erased: Array<[number, number]> = [];
  /** just added with a length you gave */
  const asked = new Set<string>();
  let story = x.tl.story;
  const adds: Array<{ n: number; v?: Visual; text?: string; sub?: boolean }> = [];
  let musicVolume: number | undefined, mood: string | undefined;
  const line = new Map(x.said.map(s => [s.n, s]));
  const quote = (n: number) => { const t = line.get(n)?.text || ''; return `“${t.slice(0, 50)}${t.length > 50 ? '…' : ''}”`; };
  const mine = (p: Piece, s: Said) => !!p.clip && !p.clip.title && plain(p.fx) && s.refs.includes(p.clip.ref);
  /** your voice under this slide says this line */
  const says = (id: string, s: Said) => { const l = under.get(id), m = (s.start + s.end) / 2; return !!l?.ref && s.refs.includes(l.ref) && m >= l.start && m <= l.start + l.len; };
  const isIn = (s: Said) => { const m = (s.start + s.end) / 2; return pieces.some(p => (mine(p, s) && m >= p.clip!.start && m < p.clip!.end) || says(p.id, s)); };
  const still = (f?: Fx) => { const n = { ...f }; delete n.move; delete n.moveAmt; delete n.keys; delete n.part; return n; };
  const bare = (id: string) => { delete fx[id]; delete joins[id]; };

  /** a clip in two at a moment of its file; the transition stays with the second half */
  const splitAt = (s: Said, t: number) => {
    const i = pieces.findIndex(p => mine(p, s) && t > p.clip!.start + near && t < p.clip!.end - near);
    if (i < 0) return;
    const p = pieces[i], c = p.clip!, k = x.key(), id = `m-${k}`;
    pieces.splice(i, 1, { ...p, clip: { ...c, end: r2(t) }, secs: r2(t - c.start) }, { ...p, id, clip: { ...c, key: k, start: r2(t) }, secs: r2(c.end - t) });
    if (fx[p.id]) fx[id] = still(fx[p.id]);
    if (joins[p.id]) joins[id] = joins[p.id];
    joins[p.id] = { type: 'cut', d: 0 };
  };
  const takeOut = (s: Said) => {
    splitAt(s, s.start); splitAt(s, s.end);
    pieces = pieces.flatMap(p => {
      if (!mine(p, s)) return [p];
      const c = p.clip!, a = Math.max(c.start, s.start), b = Math.min(c.end, s.end);
      if (b - a <= 0.02) return [p];
      // what is left of it at an edge is a breath, not a word
      if (c.end - c.start - (b - a) <= 2 * near) { bare(p.id); return []; }
      const n = c.start < s.start - 0.02 ? { ...c, end: r2(s.start) } : { ...c, start: r2(s.end) };
      return [{ ...p, clip: n, secs: r2(n.end - n.start) }];
    });
    for (const p of [...pieces]) {
      const l = under.get(p.id);
      if (!l?.ref || !s.refs.includes(l.ref)) continue;
      const a = Math.max(l.start, s.start), b = Math.min(l.start + l.len, s.end);
      if (b - a <= 0.05) continue;
      const before = a - l.start, after = l.start + l.len - b;
      if (Math.max(before, after) < 0.8) { under.delete(p.id); pieces = pieces.filter(q => q !== p); gone.push(p.id); bare(p.id); continue; }
      const n = before >= after ? { ...l, len: r2(before) } : { ...l, start: r2(b), len: r2(after) };
      under.set(p.id, n); secs[p.id] = n.len; p.secs = n.len;
    }
  };
  /** the pieces that are this line, cut free */
  const isolate = (s: Said) => { splitAt(s, s.start); splitAt(s, s.end); const m = (p: Piece) => (p.clip!.start + p.clip!.end) / 2; return pieces.filter(p => (mine(p, s) && m(p) > s.start && m(p) < s.end) || says(p.id, s)); };
  const bringBack = (s: Said) => {
    const from = (p: Piece) => (mine(p, s) ? { a: p.clip!.start, b: p.clip!.end } : (() => { const l = under.get(p.id); return l?.ref && s.refs.includes(l.ref) ? { a: l.start, b: l.start + l.len } : null; })());
    const all = pieces.flatMap((p, i) => { const f = from(p); return f ? [{ p, i, ...f }] : []; });
    if (!all.length) { notes.push(`${quote(s.n)} couldn’t come back: that recording isn’t on the timeline any more`); return false; }
    const prev = all.filter(q => q.b <= s.start + 0.15).sort((p, q) => q.b - p.b)[0];
    const next = prev ? null : [...all].sort((p, q) => p.a - q.a)[0];
    const model = [prev, next, ...all].find(q => q && q.p.clip) || null;
    // said right after: the clip before it just goes on
    if (prev?.p.clip && s.start - prev.b < 0.3) { prev.p.clip.end = r2(s.end); prev.p.secs = r2(s.end - prev.p.clip.start); return true; }
    const l = under.get((prev || next)!.p.id);
    const base: MediaClip | null = model?.p.clip ? { ...model.p.clip } : l?.ref ? { key: '', ref: l.ref, name: l.name, start: 0, end: 0, dur: l.dur, hasAudio: true, volume: l.volume, size: 'fill', duck: true } : null;
    if (!base) return false;
    const k = x.key(), id = `m-${k}`;
    const p: Piece = { id, at: 0, secs: r2(s.end - s.start), label: base.name, clip: { ...base, key: k, start: r2(s.start), end: r2(s.end) } };
    if (model) { const f = still(fx[model.p.id]); if (Object.keys(f).length) fx[id] = f; }
    pieces.splice(prev ? prev.i + 1 : next!.i, 0, p);
    if (prev && joins[prev.p.id]) { joins[id] = joins[prev.p.id]; }
    if (prev) joins[prev.p.id] = { type: 'cut', d: 0 }; else joins[id] = { type: 'cut', d: 0 };
    return true;
  };

  const talks = (p: Piece) => (!!p.clip && x.said.some(s => mine(p, s))) || under.has(p.id);
  /** a picture or shot as a piece of its own */
  const pieceOf = (v: Visual, k: string, len: number): Piece => {
    const l = v.lay!, id = `m-${k}`, base = { key: k, ref: l.ref, name: v.label.slice(0, 80), size: 'fill', duck: false };
    if (v.kind === 'picture') { stills.push({ ...base, start: 0, end: len, dur: 600, hasAudio: false, volume: 0, still: true, focus: l.pan }); secs[id] = len; return { id, at: 0, secs: len, label: base.name, kind: 'picture' }; }
    const n = r2(Math.min(len, l.dur - l.start)), other = pieces.find(p => p.clip && !p.clip.title && !talks(p))?.clip;
    return { id, at: 0, secs: n, label: base.name, clip: { ...base, start: l.start, end: r2(l.start + n), dur: l.dur, hasAudio: true, volume: x.said.length ? 0 : other ? other.volume : 0.35 } };
  };
  const one = (o: EditOp): boolean => {
    const ls = o.lines.flatMap(n => line.get(n) || []);
    switch (o.do) {
      case 'cut': {
        const free = ls.filter(s => { if (!x.must?.includes(s.n)) return true; notes.push(`Kept ${quote(s.n)}: you marked it as must stay`); return false; }).filter(isIn);
        if (free.length && x.said.filter(isIn).length === free.length) { notes.push('Not all of your talking can go'); return false; }
        free.forEach(takeOut); free.forEach(s => { for (let i = adds.length - 1; i >= 0; i--) if (adds[i].n === s.n) adds.splice(i, 1); });
        return free.length > 0;
      }
      case 'keep': { const back = ls.filter(s => !isIn(s)).sort((a, b) => a.start - b.start).filter(bringBack); back.forEach(s => adds.push({ n: s.n, sub: true })); return back.length > 0; }
      case 'move': {
        const go = ls.filter(isIn).flatMap(isolate);
        const set = new Set(go.map(p => p.id));
        const a = line.get(o.after);
        let to = -1;
        if (a) { const end = isolate(a).filter(p => !set.has(p.id)).pop(); if (!end) return false; pieces = pieces.filter(p => !set.has(p.id)); to = pieces.findIndex(p => p.id === end.id) + 1; }
        else { pieces = pieces.filter(p => !set.has(p.id)); to = pieces.findIndex(p => (p.clip && !p.clip.title && x.said.some(s => mine(p, s))) || under.has(p.id)); if (to < 0) to = 0; }
        if (!go.length) return false;
        pieces.splice(to, 0, ...go);
        go.forEach(p => { if (p.clip) joins[p.id] = { type: 'cut', d: 0 }; });
        return true;
      }
      case 'show': {
        const s = ls[0], v = x.visuals.find(q => q.v === o.v);
        if (!s || !v?.lay || !isIn(s)) return false;
        if (pieces.some(p => says(p.id, s))) { notes.push(`${quote(s.n)}: a slide is shown there already`); return false; }
        cover([s]); adds.push({ n: s.n, v });
        return true;
      }
      case 'face': {
        let n = cover(ls);
        for (const s of ls) for (const p of pieces.filter(q => says(q.id, s))) {
          // the slide goes, you are seen saying it
          const l = under.get(p.id)!, k = x.key(), id = `m-${k}`, model = pieces.find(q => mine(q, s));
          const c: MediaClip = { ...(model?.clip || { name: l.name, hasAudio: true, volume: l.volume, size: 'fill', duck: true, dur: l.dur }), key: k, ref: l.ref!, start: l.start, end: r2(l.start + l.len) } as MediaClip;
          pieces.splice(pieces.indexOf(p), 1, { id, at: 0, secs: l.len, label: c.name, clip: c });
          const f = model ? still(fx[model.id]) : l.fx?.voice ? { voice: l.fx.voice } : {};
          if (Object.keys(f).length) fx[id] = f;
          joins[id] = { type: 'cut', d: 0 };
          under.delete(p.id); gone.push(p.id); bare(p.id); adds.push({ n: s.n, sub: true }); n++;
        }
        return n > 0;
      }
      case 'text': if (!ls[0] || !isIn(ls[0]) || !o.value) return false; adds.push({ n: ls[0].n, text: o.value }); return true;
      case 'untext': if (!oldLayers.some(l => l.id === o.on && l.kind === 'text')) return false; drop.add(o.on); return true;
      case 'volume': {
        const v = o.amount / 100;
        if (o.on === 'music') { musicVolume = v; return true; }
        if (o.on !== 'voice') { if (!oldLayers.some(l => l.id === o.on)) return false; changed.set(o.on, { ...changed.get(o.on), volume: v }); return true; }
        let n = 0;
        pieces.forEach(p => { if (p.clip && x.said.some(s => mine(p, s))) { p.clip.volume = v; n++; } });
        under.forEach((l, id) => { under.set(id, { ...l, volume: v }); n++; });
        return n > 0;
      }
      case 'music': mood = o.value; return true;
      case 'swap': {
        const i = pieces.findIndex(p => p.id === o.on), p = pieces[i], v = x.visuals.find(q => q.v === o.v);
        if (!p || !v?.lay || p.clip?.title) return false;
        if (talks(p)) { notes.push(`${p.label}: you talk there, so nothing took its place`); return false; }
        // a part of the plan stays that part, with another picture
        const seg = p.id.startsWith(`m-${PLANNED}`) ? story?.segs.find(s => p.id === `m-${PLANNED}${s.id}`) : undefined;
        const n = pieceOf(v, seg ? p.id.slice(2) : x.key(), p.secs);
        pieces[i] = n;
        if (seg && story) {
          const num = Math.max(0, ...story.assets.map(a => a.v)) + 1, l = v.lay, pic = v.kind === 'picture';
          const a = story.assets.find(q => q.ref === l.ref && (pic || q.start === l.start)) || { v: num, kind: pic ? 'picture' as const : 'shot' as const, label: v.label, what: v.what || '', max: pic ? 15 : r2(l.end - l.start), ref: l.ref, start: l.start, end: l.end, dur: l.dur, from: 'Picked in the chat' };
          story = { ...story, assets: story.assets.includes(a as never) ? story.assets : [...story.assets, a], segs: story.segs.map(s => (s === seg ? { ...s, v: a.v } : s)) };
        }
        if (n.id !== p.id) { const f = { ...fx[p.id] }; delete f.keys; if (Object.keys(f).length) fx[n.id] = f; if (joins[p.id]) joins[n.id] = joins[p.id]; if (!p.clip) gone.push(p.id); bare(p.id); }
        return true;
      }
      case 'add': {
        const v = x.visuals.find(q => q.v === o.v), to = o.on ? pieces.findIndex(p => p.id === o.on) + 1 : 0;
        if (!v?.lay || (o.on && !to)) return false;
        const n = pieceOf(v, x.key(), (o.amount || 30) / 10);
        pieces.splice(to, 0, n); asked.add(n.id);
        if (v.kind === 'picture') fx[n.id] = { move: 'pushin', moveAmt: 45 };
        if (o.value) heads.push({ on: n.id, text: o.value, into: 0.15, big: !to });
        return true;
      }
      case 'title': if (!o.value || !pieces.some(p => p.id === o.on)) return false; heads.push({ on: o.on, text: o.value, into: o.amount / 10, big: /\d|★/.test(o.value) }); return true;
      case 'erase': {
        const a = o.amount / 10, b = o.after / 10, end = old.reduce((t, p) => Math.max(t, p.at + p.secs), 0);
        if (b - a < 0.1 || (a < 0.2 && b > end - 0.5)) { notes.push('Not the whole video can go'); return false; }
        let n = 0;
        pieces = pieces.flatMap((p): Piece[] => {
          const was = old.find(q => q.id === p.id), from = was ? Math.max(a, was.at) : 0, to = was ? Math.min(b, was.at + was.secs) : 0;
          if (!was || to - from < 0.05) return [p];
          const before = r2(from - was.at), after = r2(was.at + was.secs - to);
          if (Math.max(before, after) < 0.35) { n++; if (!p.clip) gone.push(p.id); under.delete(p.id); bare(p.id); return []; }
          if (under.has(p.id)) { notes.push(`${p.label}: your voice runs under it, so it stayed whole`); return [p]; }
          if (p.clip && !plain(p.fx)) { notes.push(`${p.label}: it doesn’t play at its own speed, so it stayed whole`); return [p]; }
          n++;
          if (!p.clip) { const len = r2(before + after); secs[p.id] = len; return [{ ...p, secs: len }]; }
          const c = p.clip, head = before >= 0.35 ? { ...p, clip: { ...c, end: r2(c.start + before) }, secs: before } : null;
          if (after < 0.35) return [head!];
          const k = head ? x.key() : c.key, id = `m-${k}`;
          if (head) { if (fx[p.id]) fx[id] = still(fx[p.id]); if (joins[p.id]) joins[id] = joins[p.id]; joins[p.id] = { type: 'cut', d: 0 }; }
          const tail: Piece = { ...p, id, clip: { ...c, key: k, start: r2(c.end - after) }, secs: after };
          return head ? [head, tail] : [tail];
        });
        if (n) erased.push([a, b]);
        return n > 0;
      }
      case 'fit': {
        const end = old.reduce((t, p) => Math.max(t, p.at + p.secs), 0), /** what the transitions overlap, less the cover that stands before the pieces */ lost = old.reduce((t, p) => t + p.secs, 0) - end;
        const free = pieces.filter(p => !p.clip?.title && !talks(p) && plain(p.fx) && !asked.has(p.id)), fixed = pieces.reduce((t, p) => t + (free.includes(p) ? 0 : p.secs), 0);
        const want = o.amount + lost - fixed;
        if (!free.length || want < free.length * 0.8) { notes.push(`${o.amount} seconds is too short for what is on the timeline: take something out first`); return false; }
        // pictures give and take; a shot can only play what its file has
        for (let i = 0; i < 6; i++) {
          const have = free.reduce((t, p) => t + p.secs, 0), k = want / have;
          if (Math.abs(k - 1) < 0.01) break;
          for (const p of free) p.secs = r2(Math.max(0.8, Math.min(p.clip ? Math.min(8, p.clip.dur - p.clip.start) : 15, p.secs * k)));
        }
        for (const p of free) { if (p.clip) p.clip.end = r2(p.clip.start + p.secs); else secs[p.id] = p.secs; }
        const got = free.reduce((t, p) => t + p.secs, 0);
        if (Math.abs(got - want) > 1.5) notes.push(`It comes to about ${(got + fixed - lost).toFixed(0)} s: there isn’t enough to show for exactly ${o.amount} s`);
        return true;
      }
      case 'transition': if (!pieces.some(p => p.id === o.on)) return false; joins[o.on] = o.value === 'cut' ? { type: 'cut', d: 0 } : { type: o.value, d: o.amount / 10 }; return true;
      case 'look': {
        const f = { look: o.value, lookAmt: o.amount };
        if (o.on === 'all') { master = { ...master, ...f }; return true; }
        if (!pieces.some(p => p.id === o.on)) return false;
        fx[o.on] = { ...fx[o.on], ...f }; return true;
      }
      case 'camera': if (!pieces.some(p => p.id === o.on)) return false; { const f = { ...fx[o.on] }; delete f.keys; if (o.value === 'none') { delete f.move; delete f.moveAmt; } else { f.move = o.value; f.moveAmt = o.amount; } fx[o.on] = f; } return true;
      case 'length': { const p = pieces.find(q => q.id === o.on); if (!p || p.clip?.title || (p.clip && talks(p))) return false; if (p.clip) { p.clip.end = r2(Math.min(p.clip.dur, p.clip.start + o.amount / 10)); p.secs = r2(p.clip.end - p.clip.start); return true; } if (under.has(p.id)) { notes.push(`${p.label}: it stays as long as your voice under it`); return false; } secs[p.id] = o.amount / 10; return true; }
      case 'remove': {
        const p = pieces.find(q => q.id === o.on);
        if (!p) return false;
        const l = under.get(p.id), s = l && x.said.find(q => says(p.id, q));
        // your words under a slide stay: you are seen instead
        if (s) return one({ ...o, do: 'face', lines: [s.n] });
        pieces = pieces.filter(q => q !== p); if (!p.clip) gone.push(p.id); bare(p.id);
        return true;
      }
      case 'place': { const p = pieces.find(q => q.id === o.on); if (!p || under.has(p.id)) return false; const rest = pieces.filter(q => q !== p); const to = o.value ? rest.findIndex(q => q.id === o.value) + 1 : 0; if (o.value && !to) return false; rest.splice(to, 0, p); pieces = rest; return true; }
    }
    return false;
  };
  /** what lies over you during these lines goes */
  const cover = (ls: Said[]) => {
    let n = 0;
    for (const s of ls) {
      const at = lineSpan(s, old, oldLayers);
      for (let i = adds.length - 1; i >= 0; i--) if (adds[i].n === s.n && adds[i].v) { adds.splice(i, 1); n++; }
      if (at) for (const l of oldLayers) if (l.row === 'over' && !l.off && !drop.has(l.id) && l.box.w * l.box.h > 0.5 && Math.min(at[1], l.at + l.len) - Math.max(at[0], l.at) > 0.2) { drop.add(l.id); n++; }
    }
    return n;
  };

  // times are those of the video as it is now, so what goes by time goes first
  const done = [...x.ops.filter(o => o.do === 'erase'), ...x.ops.filter(o => o.do !== 'erase')].filter(one).length;
  const keys = new Set(pieces.flatMap(p => (p.clip ? [p.clip.key] : [])));
  const was = new Set(old.flatMap(p => (p.clip ? [p.clip.key] : [])));
  const media = [...x.tl.media.filter(m => !was.has(m.key) && !stills.some(s => s.key === m.key)), ...stills, ...pieces.flatMap(p => (p.clip ? [p.clip] : []))].filter(m => !was.has(m.key) || keys.has(m.key) || stills.includes(m));
  const tl: Tracks = { ...x.tl, media: media.filter((m, i) => media.findIndex(q => q.key === m.key) === i), fx, joins, master, ...(story ? { story } : {}) };
  const layers = (now: Piece[], make: Made): Layer[] => {
    const voices = [...under].flatMap(([id, l]) => { const p = now.find(q => q.id === id); return p ? [{ ...l, at: p.at }] : []; });
    const left = oldLayers.filter(l => {
      if (l.id.startsWith(VOICE) || drop.has(l.id)) return false;
      if (erased.some(([a, b]) => l.len < b - a + 3 && l.at >= a - 0.05 && l.at + Math.min(l.len, 1) / 2 < b)) return false;
      // words and shots on a sentence that went, go with it
      if (l.auto || !(l.id.startsWith(SHOWN) || l.id.startsWith('feel-') || l.id.startsWith('blip-') || l.kind === 'text')) return true;
      const h = heardAt(old, oldLayers, l.at + l.len / 2);
      return !h || momentAt(now, voices, x.said.find(s => s.refs.includes(h.ref))?.refs || [h.ref], h.t) !== null;
    }).map(l => ({ ...l, ...changed.get(l.id) }));
    // on your talk a block follows the moment that is said, else the block it was on
    const own = left.map(l => {
      const h = l.auto ? null : heardAt(old, oldLayers, l.at);
      const at = h && momentAt(now, voices, x.said.find(s => s.refs.includes(h.ref))?.refs || [h.ref], h.t);
      return at === null ? carry([l], old, now)[0] : Math.abs(at - l.at) < 0.005 ? l : { ...l, at };
    });
    // a text that ended with its block still does when the block got shorter
    const inBlock = own.map(l => {
      const o = left.find(q => q.id === l.id)!, was = l.kind === 'text' && !l.auto ? old.find(p => o.at >= p.at - 0.01 && o.at + o.len <= p.at + p.secs + 0.05) : undefined;
      const p = was && now.find(q => q.id === was.id), room = p ? r2(p.at + p.secs - l.at - 0.1) : 0;
      return p && p.secs < was!.secs - 0.02 && l.len > room && room > 0.4 ? { ...l, len: room } : l;
    });
    const made: Layer[] = adds.flatMap(a => {
      const s = line.get(a.n)!, at = lineSpan(s, now, voices);
      if (!at) return [];
      if (a.sub) return make.subs(s, t => momentAt(now, voices, s.refs, t));
      const len = r2(at[1] - at[0]);
      if (a.text) return [make.text(a.text, r2(at[0] + 0.1), r2(Math.min(2.8, Math.max(1.2, len - 0.1))))];
      const l = a.v && make.shot(a.v, r2(at[0] + 0.15), r2(Math.min(4, Math.max(0.7, len - 0.2), a.v.lay!.end - a.v.lay!.start)));
      return l ? [l] : [];
    });
    const titled = heads.flatMap(h => { const p = now.find(q => q.id === h.on); if (!p || p.secs < 0.6) return []; const into = Math.min(h.into, Math.max(0, p.secs - 1)); const t = make.text(h.text, r2(p.at + into + 0.1), r2(Math.max(0.6, Math.min(3, p.secs - into - 0.2)))); return [h.big ? { ...t, cine: 'slam', textSize: 104, box: { ...t.box, y: 0.36, h: Math.max(t.box.h, 0.16) } } : t]; });
    return [...inBlock, ...voices, ...made, ...titled];
  };
  return { tl, order: pieces.map(p => p.id), secs, gone, notes: [...new Set(notes)], done, musicVolume, mood, layers };
}

/** What is in a trailer shot, as an AI saw it once: kept in this browser. */
const SCENES = 'reelScenes.v1', sceneKey = (l: { ref: string; start: number }) => `${l.ref}@${l.start.toFixed(1)}`;
const allScenes = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(SCENES) || '{}') as Record<string, string>; } catch { return {}; } };
export const sceneOf = (l?: { ref: string; start: number }) => (l ? allScenes()[sceneKey(l)] || '' : '');
export const keepScenes = (visuals: Visual[], sees: Array<{ v: number; what: string }>) => { try { localStorage.setItem(SCENES, JSON.stringify(Object.fromEntries([...Object.entries(allScenes()), ...sees.flatMap(s => { const l = visuals.find(v => v.v === s.v)?.lay; return l && s.what ? [[sceneKey(l), s.what]] : []; })].slice(-600)))); } catch { /* private window */ } };

/** An operation in plain words. */
export function opText(o: EditOp, said: Said[], pieces: Piece[], tops: Layer[], visuals: Visual[]): string {
  const q = (n?: number) => { const t = said.find(s => s.n === n)?.text || ''; return `“${t.slice(0, 70)}${t.length > 70 ? '…' : ''}”`; };
  const many = o.lines.length > 1 ? `${o.lines.length} sentences, from ${q(o.lines[0])}` : q(o.lines[0]);
  const on = o.on === 'all' ? 'the whole video' : pieces.find(p => p.id === o.on)?.label || tops.find(l => l.id === o.on)?.name || o.on;
  switch (o.do) {
    case 'cut': return `Cut ${many}`;
    case 'keep': return `Bring back ${many}`;
    case 'move': return `Move ${many} ${o.after ? `after ${q(o.after)}` : 'to the start'}`;
    case 'show': return `Show ${visuals.find(v => v.v === o.v)?.label || 'a shot'} while you say ${q(o.lines[0])}`;
    case 'face': return `Your face during ${many}`;
    case 'text': return `Text “${o.value}” at ${q(o.lines[0])}`;
    case 'untext': return `Take away the text “${on}”`;
    case 'volume': return `${o.on === 'music' ? 'Music' : o.on === 'voice' ? 'Your voice' : on} at ${o.amount} %`;
    case 'music': return `Music: ${o.value}`;
    case 'transition': return `${o.value === 'cut' ? 'Plain cut' : o.value} after ${on}`;
    case 'look': return `${o.value} colour on ${on}`;
    case 'camera': return o.value === 'none' ? `No camera move on ${on}` : `Camera: ${o.value} on ${on}`;
    case 'length': return `${on} for ${(o.amount / 10).toFixed(1)} s`;
    case 'remove': return `Take out ${on}`;
    case 'swap': return `${visuals.find(v => v.v === o.v)?.label || 'Another picture'} instead of ${on}`;
    case 'add': return `Add ${visuals.find(v => v.v === o.v)?.label || 'a picture'} for ${((o.amount || 30) / 10).toFixed(1)} s ${o.on ? `after ${on}` : 'at the start'}${o.value ? `, with the text “${o.value}”` : ''}`;
    case 'title': return `Text “${o.value}” on ${on}`;
    case 'erase': return `Cut from ${(o.amount / 10).toFixed(1)} s to ${(o.after / 10).toFixed(1)} s`;
    case 'fit': return `Fit the video to ${o.amount} s`;
    case 'place': return `Move ${on} ${o.value ? `after ${pieces.find(p => p.id === o.value)?.label || ''}` : 'to the start'}`;
  }
}
