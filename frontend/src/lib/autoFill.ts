/**
 * Auto-fill for the "Extras" of a Reel: texts, name captions, rolling credits, emoji and sounds made from the films
 * on the timeline. No AI is needed here: the words come from what critics worldwide say about each film (kept by the
 * app), its facts (cast, director, awards) and its genre. Each piece stays with its film: when the film's slide moves
 * or gets longer, the piece goes along, until you move it yourself.
 */
import type { DayFacts } from './onthisday';
import type { FilmLines } from './filmLines';
import { genreMood, type GenreMood, type ReelFilm } from './reelHooks';
import { adjustLayer, layerFrom, newKey, textLayer, type Layer, type MediaItem, type Tracks } from './reelTimeline';

export type AutoKind = 'text' | 'name' | 'gif' | 'sound';
/** One thing that can be put on for a film. */
export interface AutoOption { id: string; kind: AutoKind; film: string; label: string; /** the words, or the library item */ text?: string; item?: MediaItem }
export interface FilmData { lines?: FilmLines; facts?: DayFacts }
/** Where a film is on the timeline (seconds, without the transitions). */
export interface Spot { film: string; pid: string; at: number; len: number; kind: 'post' | 'story' | 'shot' }
/** Words that are already on a slide (parts of the 9:16 picture). */
export interface Taken { x: number; y: number; w: number; h: number }

export const CREDITS = 'credits', DIM = 'credits-dim';
/** the ending stays this much longer than the credits rolling over it */
export const AFTER_CREDITS = 1.5;
const r2 = (n: number) => Math.round(n * 100) / 100;

/* ───────────── what each film can get ───────────── */

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const uniq = (a: string[]) => [...new Map(a.map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean).map(s => [s.toLowerCase(), s])).values()];

/** Short lines about this film only, best mix first. `n` = which film of the Reel it is, so neighbours start with different kinds. */
export function textLines(f: ReelFilm, d: FilmData | undefined, n = 0): string[] {
  const l = d?.lines;
  const points = (l?.highlights || []).slice(0, 4), why = (l?.why || []).slice(0, 3), feel = l?.feel?.length ? [l.feel.slice(0, 3).join('  ')] : [];
  const kinds = [[why, points, feel], [feel, why, points], [why, feel, points]][n % 3];
  const mixed: string[] = [];
  for (let i = 0; i < 4; i++) for (const k of kinds) if (k[i]) mixed.push(k[i]);
  const tagline = f.tagline || d?.facts?.tagline;
  const award = d?.facts?.awards?.find(a => /academy award|oscar|national film award|palme|golden globe|bafta|filmfare/i.test(a.name));
  const facts = [tagline && tagline.length <= 80 ? tagline : '', award ? `🏆 ${award.name}` : '', [f.genres?.split(',').slice(0, 2).map(s => s.trim()).join(' · '), f.year].filter(Boolean).join(' · ')];
  return uniq([...mixed, ...facts.filter((x): x is string => !!x)]).slice(0, 9);
}

/** "NAME\nas Character" for the main cast, the director and the composer. */
export function nameLines(d: FilmData | undefined): string[] {
  const x = d?.facts;
  if (!x) return [];
  const cast = x.cast.slice(0, 4).map(c => `${c.name}\n${c.character ? `as ${c.character.split('/')[0].replace(/\s*\((voice|uncredited)[^)]*\)/gi, '').trim()}` : 'Lead cast'}`);
  const job = (re: RegExp, as: string) => { const c = x.crew.find(k => re.test(k.job)); return c ? [`${c.name}\n${as}`] : []; };
  return uniq2([...cast, ...job(/^(director|creat)/i, 'Director'), ...job(/music|composer/i, 'Music')]);
}
const uniq2 = (a: string[]) => [...new Set(a)];

/** Emoji and sounds for each kind of film: free ones made for the app or by Google, so nothing in them can get a video taken down. */
const FUN: Record<GenreMood, { gif: string[]; sound: string[] }> = {
  horror: { gif: ['e-1f47b', 'e-1f631', 'e-1f480'], sound: ['syn-riser', 'syn-heartbeat', 'syn-dun-dun'] },
  thriller: { gif: ['e-1f9d0', 'e-1f92f', 'e-1f914', 'e-1f633'], sound: ['syn-dun-dun', 'syn-riser', 'syn-heartbeat', 'syn-impact'] },
  action: { gif: ['e-1f525', 'e-1f4a5', 'e-26a1', 'e-1f60e'], sound: ['syn-impact', 'syn-in-dhol', 'syn-braam', 'syn-thump'] },
  comedy: { gif: ['e-1f602', 'e-1f923', 'e-1f606'], sound: ['syn-rimshot', 'syn-in-tabla-roll', 'syn-boing'] },
  romance: { gif: ['e-1f60d', 'e-1f970', 'e-2764_fe0f'], sound: ['syn-in-veena', 'syn-sparkle', 'syn-soft-piano'] },
  scifi: { gif: ['e-1f92f', 'e-1f929', 'e-26a1'], sound: ['syn-reverse-swell', 'syn-sub-drop', 'syn-braam'] },
  drama: { gif: ['e-1f972', 'e-1f62d', 'e-1f44f'], sound: ['syn-soft-swell', 'syn-soft-piano', 'syn-in-veena-sad'] },
  true: { gif: ['e-1f62e', 'e-1f44f', 'e-1f914'], sound: ['syn-impact', 'syn-soft-swell', 'syn-shutter'] },
  any: { gif: ['e-1f929', 'e-1f44f', 'e-1f525'], sound: ['syn-whoosh', 'syn-ding', 'syn-tada'] },
};
/** the library items auto-fill may use */
export const FUN_IDS = [...new Set(Object.values(FUN).flatMap(x => [...x.gif, ...x.sound]))];

const turn = <T,>(a: T[], n: number) => (a.length ? [...a.slice(n % a.length), ...a.slice(0, n % a.length)] : a);
/** Everything each film can get, the one that's put on first in front. */
export function optionsFor(films: ReelFilm[], data: Record<string, FilmData>, library: Map<string, MediaItem>): AutoOption[] {
  const seen: Partial<Record<GenreMood, number>> = {};
  return films.flatMap((f, i) => {
    const m = genreMood(f.genres), n = (seen[m] = (seen[m] ?? -1) + 1);
    const words = (kind: AutoKind, list: string[]) => list.map((text): AutoOption => ({ id: `${kind}|${f.title}|${text}`, kind, film: f.title, label: text.replace('\n', ' · '), text }));
    const things = (kind: 'gif' | 'sound') => turn(FUN[m][kind], n).flatMap((k): AutoOption[] => { const item = library.get(`lib:${k}`); return item ? [{ id: `${kind}|${f.title}|${k}`, kind, film: f.title, label: cap(item.name), item }] : []; });
    return [...words('text', textLines(f, data[f.title], i)), ...words('name', nameLines(data[f.title])), ...things('gif'), ...things('sound')];
  });
}

/* ───────────── how they look and where they sit ───────────── */

/** film-title effects (lib/cine) that suit each kind of film */
export const TITLES: Record<GenreMood, [string, string]> = {
  horror: ['dark', 'glitch'], thriller: ['glitch', 'focus'], action: ['slam', 'cards'], comedy: ['comic', 'neon'], romance: ['soft', 'sweep'],
  scifi: ['holo', 'neon'], drama: ['focus', 'sweep'], true: ['cards', 'focus'], any: ['sweep', 'slam'],
};

/** The first height (from `from` to `to`) where a box of that size covers no words of the slide. */
export function freeAt(taken: Taken[], box: { x: number; w: number; h: number }, from: number, to: number): number | null {
  const step = from <= to ? 0.01 : -0.01;
  for (let y = from; step > 0 ? y <= to : y >= to; y += step) {
    if (!taken.some(t => t.x < box.x + box.w && t.x + t.w > box.x && t.y < y + box.h + 0.012 && t.y + t.h > y - 0.012)) return r2(y);
  }
  return null;
}
/** How busy each part of a slide's picture is (letters and faces are busy, sky is calm): a grid over the 9:16 picture. */
export interface Busy { w: number; h: number; v: Float32Array }
export async function readBusy(url: string): Promise<Busy | null> {
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = 90, h = 160, c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    const high = Math.min(1, (img.naturalHeight / img.naturalWidth) * (9 / 16));
    g.drawImage(img, 0, ((1 - high) / 2) * h, w, high * h);
    const p = g.getImageData(0, 0, w, h).data, at = (x: number, y: number) => { const i = (y * w + x) * 4; return p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11; };
    const v = new Float32Array(w * h);
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) v[y * w + x] = Math.abs(at(x, y) - at(x + 1, y)) + Math.abs(at(x, y) - at(x, y + 1));
    return { w, h, v };
  } catch { return null; }
}
/** sharp edges (letters in the picture) count far more than soft detail */
const busyIn = (b: Busy, box: Taken) => {
  let sum = 0, n = 0;
  for (let y = Math.floor(box.y * b.h); y < Math.min(b.h, (box.y + box.h) * b.h); y++) for (let x = Math.floor(box.x * b.w); x < Math.min(b.w, (box.x + box.w) * b.w); x++) { const e = b.v[y * b.w + x]; sum += e > 55 ? e + 150 : e; n++; }
  return n ? sum / n : 0;
};
/** The calmest height that covers no words; without a picture to read, the first one. */
function calmAt(taken: Taken[], box: { x: number; w: number; h: number }, from: number, to: number, busy?: Busy | null): number | null {
  if (!busy) return freeAt(taken, box, from, to);
  let best: number | null = null, least = Infinity;
  for (let y = from; y <= to; y += 0.01) {
    if (freeAt(taken, box, y, y) === null) continue;
    // nearly as calm: the higher one
    const n = busyIn(busy, { ...box, y }) + (y - from) * 6;
    if (n < least) { least = n; best = r2(y); }
  }
  return best;
}
/** Instagram and YouTube put their own things above and below these heights. */
const TOP = 0.09, BOTTOM = 0.79;

/** The thing itself, sitting where the film's slide has room. Its time comes from `arrange`. */
export function makeLayer(o: AutoOption, film: ReelFilm, taken: Taken[], busy?: Busy | null): Layer {
  const auto = { id: o.id, at: 0, len: 1 };
  const words = o.text || '';
  if (o.kind === 'text') {
    // two effects per kind of film, so neighbours of one genre don't look alike
    const cine = TITLES[genreMood(film.genres)][[...film.title].reduce((n, c) => n + c.charCodeAt(0), 0) % 2];
    const size = words.length > 44 ? 48 : words.length > 24 ? 60 : 78;
    const h = Math.min(0.24, (Math.ceil((words.length * size * 0.72) / 900) * size * 1.76 + 40) / 1920);
    const box = { x: 0.06, w: 0.88, h: r2(h) };
    return { ...textLayer(0, words), len: 1, look: 'plain', textSize: size, cine, box: { ...box, y: calmAt(taken, box, TOP, Math.min(0.55, BOTTOM - h), busy) ?? freeAt(taken, box, TOP, BOTTOM - h) ?? calmAt([], box, TOP, 0.55, busy) ?? TOP }, auto };
  }
  if (o.kind === 'name') {
    const box = { x: 0.05, w: 0.7, h: 0.1 };
    // just above the film's title, else wherever there's room
    return { ...textLayer(0, words), len: 1, look: 'plain', textSize: 50, cine: 'plate', box: { ...box, y: freeAt(taken, box, 0.64, 0.3) ?? 0.66 }, auto };
  }
  const l = { ...layerFrom(o.item!, 0), len: 1 };
  if (o.kind === 'sound') return { ...l, volume: 0.6, auto };
  const box = { x: 0.7, w: 0.2, h: 0.1125 };
  return { ...l, box: { ...box, y: freeAt(taken, box, 0.3, 0.6) ?? freeAt(taken, box, TOP, BOTTOM - box.h) ?? 0.32 }, cine: 'burst', fx: { enter: 'slam', leave: 'fade', loop: 'float' }, auto };
}

/** A draft from before the film-title effects: what auto-fill put on (and you left as it was) gets them, once. */
export function withTitles(tl: Tracks): Tracks {
  if (tl.cined) return tl;
  const by: Record<string, string> = { creepster: 'dark', oswald: 'glitch', anton: 'slam', bungee: 'comic', playfair: 'soft', russo: 'holo' };
  return { ...tl, cined: true, layers: tl.layers.map(l => {
    if (!l.auto || l.cine || l.kind === 'sound' || l.kind === 'adjust') return l;
    if (l.auto.id === CREDITS) return { ...l, cine: 'roll', style: undefined };
    if (l.kind !== 'text') return l.fx?.enter === 'pop' ? { ...l, cine: 'burst', fx: { ...l.fx, enter: 'slam' } } : l;
    const plain = { ...l, look: 'plain' as const, style: undefined, words: undefined, fx: { ...l.fx, enter: undefined, leave: undefined } };
    return { ...plain, cine: l.auto.id.startsWith('name|') ? 'plate' : by[l.style?.font || ''] || 'sweep' };
  }) };
}

/* ───────────── when they're on ───────────── */

/** Still where auto-fill put it? What you moved or trimmed yourself is left alone. */
const untouched = (l: Layer) => !!l.auto && l.at === l.auto.at && l.len === l.auto.len;

/**
 * Every auto-filled piece at its film's time. Several of a kind on one film take turns. A film that's no longer on the
 * timeline has its pieces hidden, and back when the film is back.
 */
export function arrange(layers: Layer[], spots: Spot[], end: { at: number; len: number }, onBeat?: (l: Layer, at: number, until: number) => number): Layer[] {
  if (!layers.some(l => l.auto)) return layers;
  let changed = false;
  const put = (l: Layer, at: number, len: number, more: Partial<Layer> = {}): Layer => {
    at = r2(at); len = r2(Math.max(0.1, len));
    const back = l.auto!.away ? { off: undefined, auto: { ...l.auto!, away: undefined, at, len } } : { auto: { ...l.auto!, at, len } };
    if (!l.auto!.away && l.at === at && l.len === len) return l;
    changed = true;
    return { ...l, ...more, at, len, ...back };
  };
  const next = layers.map(l => {
    if (!l.auto || !untouched(l)) return l;
    const { id } = l.auto;
    if (id === CREDITS || id === DIM) {
      const len = Math.min(end.len, l.auto.need || end.len);
      return put(l, end.at, len, id === CREDITS ? { fx: roll(len) } : {});
    }
    const [kind, film] = id.split('|');
    const own = spots.filter(s => s.film === film);
    const spot = own.find(s => s.kind === 'post') || own[0];
    if (!spot) {
      if (l.off) return l;
      changed = true;
      return { ...l, off: true, auto: { ...l.auto, away: true } };
    }
    const mates = layers.filter(x => x.auto && untouched(x) && x.auto.id.startsWith(`${kind}|${film}|`));
    const part = spot.len / mates.length, k = mates.indexOf(l);
    if (kind === 'sound') { const at = spot.at + part * k, to = onBeat?.(l, at, at + part) ?? at; return put(l, to, Math.min(l.dur || part, at + part - to)); }
    // names come in just after the text
    const wait = kind === 'text' || part < 1 ? 0 : 0.35;
    const at = spot.at + part * k + (k ? 0 : wait), to = onBeat?.(l, at, spot.at + part * (k + 1)) ?? at;
    return put(l, to, spot.at + part * (k + 1) - to);
  });
  return changed ? next : layers;
}

/* ───────────── rolling credits ───────────── */

const roll = (len: number): Layer['fx'] => ({ keys: [{ t: 0, x: 0, y: 1, s: 1, r: 0, o: 1, ease: 'linear' }, { t: len, x: 0, y: -1, s: 1, r: 0, o: 1, ease: 'linear' }] });
/** One film's lines. */
export function creditLines(f: ReelFilm, d: FilmData | undefined, short: boolean): string[] {
  const x = d?.facts, by = x?.crew.find(c => /^(director|creat)/i.test(c.job))?.name;
  return [`${f.title}${f.year ? ` (${f.year})` : ''}`, by ? `Directed by ${by}` : '', !short && x?.cast.length ? x.cast.slice(0, 2).map(c => c.name).join('  ·  ') : ''].filter(Boolean);
}
/** The credits, and the darker, softer picture under them. */
export function makeCredits(blocks: string[][], handle: string): Layer[] {
  const text = [...blocks.map(b => b.join('\n')), `Made by ${handle || 'me'}`, 'Thanks for watching'].join('\n\n');
  const rows = text.split('\n').length;
  const widest = Math.max(...text.split('\n').map(x => x.length));
  const need = r2(Math.min(9, Math.max(4.5, 2.5 + blocks.length * 0.9)));
  const base = { at: 0, len: 1 };
  return [
    { ...adjustLayer(0, 1), id: newKey(), name: 'Darker under the credits', fx: { grade: { exposure: -90, saturation: -40 }, effects: [{ id: 'blur', k: 80 }] }, auto: { ...base, id: DIM, need } },
    { ...textLayer(0, text), len: 1, name: 'Rolling credits', look: 'plain', textSize: Math.min(50, Math.floor(1800 / (rows * 1.3)), Math.floor(880 / (widest * 0.6))), box: { x: 0.08, y: 0, w: 0.84, h: 1 }, cine: 'roll', fx: roll(1), auto: { ...base, id: CREDITS, need } },
  ];
}
/** Is this film in the credits (also after you changed other lines)? */
export const inCredits = (l: Layer | undefined, f: ReelFilm) => !!l?.text?.split('\n').some(x => x.trim() === creditLines(f, undefined, true)[0]);
/** Seconds the ending has to stay for the credits to roll over it. */
export const endHold = (layers: Layer[]) => { const c = layers.find(l => l.auto?.id === CREDITS && !l.off); return c?.auto?.need ? c.auto.need + AFTER_CREDITS : 0; };
