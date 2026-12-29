import { newKey, textLayer, type Layer, type MediaItem } from './reelTimeline';
import type { ReelScript } from './reelScript';

/** Your own voice in the Reel: one recording per part of it (a cover, a film, the ending), and what you want to say there. */
export interface VoicePiece { pid?: string; key: string; label: string; at: number; secs: number; /** how long it can get, so what you say fits (0 = its length is fixed: a video) */ most: number; /** your title video: it has its own sound */ title?: boolean }
export interface VoicePart { id: string; label: string; film?: string; at: number; secs: number; pieces: VoicePiece[] }
export const WHOLE = 'whole';
const r2 = (v: number) => Math.round(v * 100) / 100;
/** you start a moment after the picture changed */
const LEAD = 0.15, TAIL = 0.5;

const words = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()} `;
const filmIn = (label: string, films: string[]) => [...films].sort((a, b) => b.length - a.length).find(f => words(f).trim() && words(label).includes(words(f)));

/** the parts to talk over: pieces of the same film that follow each other are one part */
export function partsOfReel(pieces: VoicePiece[], films: string[]): VoicePart[] {
  const out: VoicePart[] = [];
  for (const p of pieces) {
    if (!p.pid || p.title || p.secs < 0.3) continue;
    const film = filmIn(p.label, films), last = out[out.length - 1];
    const near = last && pieces.indexOf(last.pieces[last.pieces.length - 1]) === pieces.indexOf(p) - 1;
    if (last && near && film && last.film === film) { last.pieces.push(p); last.secs = r2(p.at + p.secs - last.at); } else out.push({ id: p.pid, label: film || p.label, film, at: p.at, secs: p.secs, pieces: [p] });
  }
  return out;
}

/** an AI voice on the timeline (from the plan or typed by you) */
export const isAiVoice = (l: Layer) => l.row === 'sound' && !l.mine && /^(Voice|Voice-over): /.test(l.name);
const over = (l: Layer, a: number, b: number) => Math.min(l.at + l.len, b) - Math.max(l.at, a) > 0.05;

/** what the AI voices say on each part now: a start for your own words (`full` = the whole sentences, a sound's name is cut short) */
export function aiLines(layers: Layer[], parts: VoicePart[], full: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of layers.filter(isAiVoice).sort((a, b) => a.at - b.at)) {
    const name = l.name.replace(/^(Voice|Voice-over): /, ''), cut = name.replace(/…$/, '').trim(), part = parts.find(p => l.at >= p.at - 0.1 && l.at < p.at + p.secs - 0.1);
    const text = full.find(f => f.replace(/\s+/g, ' ').trim().startsWith(cut)) || (cut.length < 38 ? cut : '');
    if (part && text) out[part.id] = [out[part.id], text.trim()].filter(Boolean).join(' ');
  }
  return out;
}

export function voiceLayer(x: MediaItem, part: VoicePart | null, first: { pid?: string; at: number } | undefined): Layer {
  const at = part ? r2(part.at + LEAD) : 0;
  const piece = part ? { id: part.id, at: part.at } : { id: first?.pid || '', at: first?.at || 0 };
  return { ...textLayer(at), id: `mine-${newKey()}`, row: 'sound', kind: 'sound', name: `My voice: ${part?.label || 'the whole Reel'}`, text: undefined, look: undefined, textSize: undefined,
    ref: x.ref, start: 0, dur: x.secs, len: x.secs, hasAudio: true, volume: 1, duck: true, mine: { part: part ? part.id : WHOLE, id: piece.id, was: piece.at, off: r2(at - piece.at) } };
}
/** your new take goes in: the take before it and an AI voice at the same place go out */
export function putVoice(layers: Layer[], take: Layer, part: VoicePart | null): Layer[] {
  const b = part ? part.at + part.secs : Infinity;
  return [...layers.filter(l => (l.mine ? !(part ? l.mine.part === part.id || l.mine.part === WHOLE : true) : !(isAiVoice(l) && (!part || over(l, part.at, b))))), take];
}

/** how much longer each picture of a part must be, so what you say fits */
export function growth(part: VoicePart, secs: number): { by: Record<string, number>; short: number } {
  let left = r2(LEAD + secs + TAIL - part.secs);
  const by: Record<string, number> = {}, can = part.pieces.filter(p => p.most > p.secs);
  can.forEach((p, i) => {
    if (left <= 0.02) return;
    const add = r2(Math.min(p.most - p.secs, left / (can.length - i)));
    if (add > 0) { by[p.pid!] = r2(p.secs + add); left = r2(left - add); }
  });
  return { by, short: Math.max(0, left > 0.02 ? left : 0) };
}

/** your recordings stay with the picture you recorded them for, wherever it goes. The same list when nothing moved. */
export function followPieces(layers: Layer[], pieces: Array<{ pid?: string; at: number }>): Layer[] {
  let moved = false;
  const next = layers.map(l => {
    const p = l.mine && pieces.find(q => q.pid === l.mine!.id);
    if (!l.mine || !p) return l;
    if (Math.abs(p.at - l.mine.was) > 0.005) { moved = true; return { ...l, at: Math.max(0, r2(p.at + l.mine.off)), mine: { ...l.mine, was: p.at } }; }
    const off = r2(l.at - p.at);
    if (Math.abs(off - l.mine.off) > 0.011) { moved = true; return { ...l, mine: { ...l.mine, off } }; }
    return l;
  });
  return moved ? next : layers;
}

/** seconds it takes to say this */
export const sayTime = (t: string) => { const n = t.trim().split(/\s+/).filter(Boolean).length; return n ? Math.max(1, Math.round(n / 2.4)) : 0; };

/** a written script on the parts of this Reel: each sentence at the film it is about */
export function linesFrom(s: ReelScript, parts: VoicePart[]): Record<string, string> {
  const films = [...new Set(parts.flatMap(p => (p.film ? [p.film] : [])))], out: Record<string, string[]> = {};
  const put = (id: string | undefined, t: string) => { if (id && t.trim()) (out[id] ||= []).push(t.trim()); };
  const partOf = (film: string) => parts.find(p => p.film === film)?.id;
  const cover = parts[0]?.film ? undefined : parts[0]?.id, end = [...parts].reverse().find(p => !p.film && p.id !== cover)?.id;
  put(cover || parts[0]?.id, s.hooks[0]?.line || '');
  let now: string | undefined;
  for (const b of s.beats) {
    const film = filmIn(b.say, films) || filmIn(b.text, films) || filmIn(b.show, films);
    if (film) now = partOf(film);
    if (now && b.say !== s.hooks[0]?.line) put(now, b.say);
  }
  put(end, s.cta);
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...new Set(v)].join(' ')]));
}
