import type { Fx, Grade, Join } from './pro-core';
import type { Layer, MediaClip, Tracks } from './reelTimeline';

/**
 * “Edit it for me”: from what was heard and what the AI planned to a changed timeline. No screen, no network: only sums,
 * so it can be tested (backend/src/reels/auto-edit.spec.ts). Everything it makes is a normal block you can change.
 */
export interface Word { word: string; start: number; end: number }
export interface Line { n: number; clip: string; start: number; end: number; text: string; words: Word[] }
export interface HeardClip { id: string; lines: Line[]; grade: Grade; heard: boolean }
export interface EditorPlan {
  idea: string; cut: Array<{ n: number; why: string; sure?: number }>; /** lines that go next when it's still too long */ spare?: number[]; titleAfter: number; hook: string;
  texts: Array<{ n: number; text: string }>; zooms: Array<{ n: number; how: 'punch' | 'slow' }>; /** visual v (see Visual) is seen while line n is said */ show: Array<{ n: number; v: number }>;
  subs: Array<{ n: number; text: string }>; look: string; lookAmt: number; joins: string[]; mood: string;
  /** a reaction, a soft sound where something changes, and the feeling of the texts (see lib/feel) */ stickers?: Array<{ n: number; feel: string }>; sounds?: Array<{ n: number; kind: string }>; tone?: string;
}
/** what it may do (each can be unticked) */
export interface Wants { cut: boolean; colour: boolean; moves: boolean; joins: boolean; title: boolean; subs: boolean; texts: boolean; stickers: boolean; sounds: boolean; show: boolean; voice: boolean; /** closer to you, people behind you out of focus */ zoom: boolean; grain: boolean; /** nothing else is heard while you talk */ quiet: boolean; /** only when you tick it */ addMusic: boolean }
export const WANTS: Array<{ id: keyof Wants; label: string }> = [
  { id: 'cut', label: 'Cut pauses and what isn’t needed' }, { id: 'colour', label: 'Brighten my video' }, { id: 'moves', label: 'Zooms and movement' }, { id: 'joins', label: 'Transitions' },
  { id: 'title', label: 'Place my title animation' }, { id: 'subs', label: 'Subtitles' }, { id: 'texts', label: 'Hook and key words on screen, in the film’s mood' }, { id: 'stickers', label: 'Stickers where you react strongly' }, { id: 'sounds', label: 'Soft sound effects where something changes' }, { id: 'show', label: 'Stories, pictures and trailer shots where I talk about them' },
  { id: 'zoom', label: 'Zoom in on me and blur who’s behind me' }, { id: 'grain', label: 'Remove grain' }, { id: 'voice', label: 'Remove background sounds from my voice' }, { id: 'quiet', label: 'Only my voice while I talk (film and music sounds off)' }, { id: 'addMusic', label: 'Add music, if there is none' },
];
export const ALL_WANTS: Wants = { cut: true, colour: true, moves: true, joins: true, title: true, subs: true, texts: true, stickers: true, sounds: true, show: true, voice: true, zoom: true, grain: true, quiet: true, addMusic: false };

/** a piece of the main track as it stands */
export interface Piece { id: string; at: number; secs: number; label: string; clip?: MediaClip; fx?: Fx; /** what it is, when it isn't a clip of yours */ kind?: 'slide' | 'story' | 'picture' | 'shot' | 'other'; /** what a story slide says */ what?: string }
/** the best moments of a film's trailer; zoom = how much closer, so its black bars are off the screen */
export interface FilmShots { title: string; ref: string; secs: number; zoom: number; clips: Array<{ start: number; end: number }>; /** you cut these yourself */ mine?: boolean; /** the whole trailer, studied scene by scene */ scenes?: Scene[] }
export interface Scene { start: number; end: number; /** what is seen */ what: string; mood: string; /** where the main person is, 0–1 across */ x: number; card: boolean; spoiler: boolean }
/** Something to look at while you talk. card = a slide of the main track (your voice goes on under it), lay = it lies over you */
export interface Visual { v: number; kind: 'slide' | 'story' | 'picture' | 'shot' | 'video'; label: string; what?: string; card?: string; lay?: { ref: string; name: string; start: number; end: number; dur: number; zoom: number; /** which part of a wide picture is seen, 0–1 */ pan?: number }; /** a clip on the main track that goes over you instead */ piece?: string; /** a picture of the "on top" row */ layer?: string; /** described already: `what` says what is in it */ seen?: boolean; /** your own cut: it should be used */ mine?: boolean; /** where to look, 0–1 across */ x?: number }

const r2 = (n: number) => Math.round(n * 100) / 100;
/** plays at its own speed, forwards: only then a second of the file is a second of the Reel */
export const plain = (fx?: Fx) => !fx?.speed && !fx?.ramp && !fx?.reverse && !fx?.still;
const bare = (n: string) => n.toLowerCase().replace(/\.\w{2,4}$/, '').trim();
/** the same video, also when it came in twice (from the phone and as a file) */
export const sameVideo = (a: { ref?: string; name: string; dur: number }, b: { ref?: string; name: string; dur: number }) => !!a.ref && (a.ref === b.ref || (bare(a.name).length > 5 && bare(a.name) === bare(b.name) && (!a.dur || !b.dur || Math.abs(a.dur - b.dur) < 0.6)));
/** your talking video lies on top of itself: a second voice and a picture of the same picture */
export const doubles = (layers: Layer[], pieces: Piece[]) => layers.filter(l => l.kind === 'video' && !l.off && pieces.some(p => p.clip && !p.clip.title && sameVideo(l, p.clip) && Math.min(l.at + l.len, p.at + p.secs) - Math.max(l.at, p.at) > Math.min(l.len, p.secs) * 0.5));

interface Seg { clip: MediaClip; lines: number[]; /** this slide is seen instead of you, while you're heard */ card?: string }
/** One talking clip → the parts that stay. Lines that follow each other without a pause stay one part. */
export function segments(c: MediaClip, lines: Line[], gone: Set<number>, cut: boolean, titleAfter: number, key: () => string, clean: (l: Line) => Array<[number, number]>): Seg[] {
  const part = (start: number, end: number, ns: number[]): Seg => ({ clip: { ...c, key: key(), start: r2(Math.max(c.start, start)), end: r2(Math.min(c.end, end)) }, lines: ns });
  if (!lines.length) return [{ clip: c, lines: [] }];
  if (!cut) {
    const t = lines.find(l => l.n === titleAfter);
    if (!t || c.end - t.end < 0.5) return [{ clip: c, lines: lines.map(l => l.n) }];
    return [part(c.start, t.end, lines.filter(l => l.n <= t.n).map(l => l.n)), part(t.end, c.end, lines.filter(l => l.n > t.n).map(l => l.n))];
  }
  const out: Seg[] = [];
  let before = 0;
  for (const l of lines) {
    if (gone.has(l.n)) { before = 0; continue; }
    clean(l).forEach(([s, e], i) => {
      const last = out[out.length - 1];
      if (last && !i && before === l.n - 1 && before !== titleAfter && s - last.clip.end < 0.3) { last.clip.end = r2(Math.min(c.end, e)); last.lines.push(l.n); }
      else if (e - s >= 0.12) out.push(part(s, e, [l.n]));
    });
    before = l.n;
  }
  return out.length ? out : [{ clip: c, lines: lines.map(l => l.n) }];
}

/** The slides you talk over: the part becomes you · the slide (you're heard) · you again. A slide stays as long as it's read. */
function withCards(s: Seg, lines: Line[], cards: Array<{ n: number; id: string; story: boolean }>, key: () => string): Seg[] {
  const out: Seg[] = [];
  let from = s.clip.start;
  const cut = (a: number, b: number, card?: string) => { out.push({ clip: { ...s.clip, key: key(), start: r2(a), end: r2(b) }, lines: card ? [] : s.lines.filter(n => { const l = lines.find(q => q.n === n)!; return l.end > a + 0.05 && l.start < b - 0.05; }), card }); };
  for (const n of s.lines) {
    const c = cards.find(q => q.n === n), l = lines.find(q => q.n === n);
    if (!c || !l) continue;
    let a = Math.max(from, l.start), b = Math.min(s.clip.end, a + (c.story ? 5 : 3.5));
    if (a - from < 0.9) a = from; // no flash of you between two pictures
    if (s.clip.end - b < 1.2) b = s.clip.end;
    if (b - a < 1.2) continue;
    if (a > from) cut(from, a);
    cut(a, b, c.id);
    from = b;
  }
  if (!out.length) return [s];
  if (s.clip.end - from > 0.05) cut(from, s.clip.end);
  return out;
}

export interface EditIn {
  /** what can be seen while you talk */ visuals?: Visual[];
  tl: Tracks; pieces: Piece[]; heard: HeardClip[]; plan: EditorPlan; want: Wants;
  /** cuts you took back */ back: number[];
  /** lines that always stay */ must?: number[];
  /** the longest the Reel may be (seconds): slides are shown shorter to fit */ limit?: number;
  key: () => string;
  /** the parts of a line without “um” and “ah” */ clean: (l: Line) => Array<[number, number]>;
}
export interface EditOut { /** slides that you talk over: the part of your video that is heard there */ under: Record<string, MediaClip>; tl: Tracks; order: string[]; doubled: Layer[]; /** seconds taken out of the talking */ saved: number; brightened: number; joined: number; moved: number; titleAt: number; /** how long the main track is now */ total: number; /** slides that are shown shorter now: their seconds */ secs: Record<string, number> }

/** The main track: cuts, colour, zooms, voice, transitions, the title's place. What you set yourself stays. */
export function editTimeline(x: EditIn): EditOut {
  const { tl, plan, want } = x;
  const gone = new Set(want.cut ? plan.cut.map(c => c.n).filter(n => !x.back.includes(n)) : []);
  const doubled = want.cut ? doubles(tl.layers, x.pieces) : [];
  const title = x.pieces.find(p => p.clip?.title);
  const titleAfter = want.title && title ? plan.titleAfter : 0;
  const fx: Record<string, Fx> = { ...tl.fx }, joins: Record<string, Join> = { ...tl.joins };
  const media = tl.media.filter(m => !x.pieces.some(p => p.clip?.key === m.key && x.heard.some(h => h.id === p.id)));
  let order: string[] = [];
  let saved = 0, brightened = 0, moved = 0, joined = 0, titleAt = -1;
  const talking = new Set<string>();
  const under: Record<string, MediaClip> = {};
  const cards = want.show ? plan.show.flatMap(s => { const c = x.visuals?.find(q => q.v === s.v)?.card; return c && !gone.has(s.n) && x.pieces.some(p => p.id === c) ? [{ n: s.n, id: c, story: x.visuals!.find(q => q.v === s.v)!.kind === 'story' }] : []; }) : [];
  const slow = new Set(plan.zooms.filter(z => z.how === 'slow').map(z => z.n)), punch = new Set(plan.zooms.filter(z => z.how === 'punch').map(z => z.n));
  const still = (f?: Fx) => !f?.move && !f?.keys?.length;
  let k = 0;
  for (const p of x.pieces) {
    const h = x.heard.find(y => y.id === p.id);
    if (!p.clip || !h) {
      order.push(p.id);
      // slides and pictures: a slow breath, so nothing stands still
      if (want.moves && !p.clip && still(fx[p.id]) && p.secs > 1.2) { fx[p.id] = { ...fx[p.id], move: moved++ % 2 ? 'pullout' : 'pushin', moveAmt: 22 }; }
      continue;
    }
    const was = fx[p.id];
    const parts: Seg[] = plain(was) ? segments(p.clip, h.lines, gone, want.cut, titleAfter, x.key, x.clean).flatMap(s => withCards(s, h.lines, cards.filter(c => !under[c.id]), x.key)) : [{ clip: p.clip, lines: [] }];
    for (const s of parts) if (s.card) under[s.card] = s.clip;
    saved += p.clip.end - p.clip.start - parts.reduce((a, s) => a + s.clip.end - s.clip.start, 0);
    const after = joins[p.id];
    delete fx[p.id]; delete joins[p.id];
    const talks = h.lines.length > 0;
    if (want.colour && !was?.grade && Object.keys(h.grade).length) brightened++;
    parts.forEach((s, i) => {
      if (s.card) {
        order.push(`@${s.card}`);
        if (i < parts.length - 1) joins[s.card] = { type: 'cut', d: 0 }; else delete joins[s.card];
        if (want.moves && still(fx[s.card])) fx[s.card] = { ...fx[s.card], move: 'pushin', moveAmt: 18 };
        return;
      }
      const id = `m-${s.clip.key}`;
      media.push(s.clip);
      order.push(id);
      if (talks) talking.add(id);
      const f: Fx = { ...was };
      if (parts.length > 1) delete f.part;
      if (want.colour && !was?.grade && Object.keys(h.grade).length) f.grade = h.grade;
      if (want.colour && plan.look && !was?.look && !was?.lut && talks) { f.look = plan.look; f.lookAmt = plan.lookAmt; }
      if (want.voice && talks && !was?.voice && p.clip!.hasAudio && p.clip!.volume > 0) f.voice = 'studio';
      if (want.moves && still(was) && talks) {
        // a strong word pushes in; a feeling or a long part comes slowly closer; every other cut is a little nearer, so it looks meant
        if (s.lines.some(n => punch.has(n))) { f.move = 'punch'; f.moveAmt = 42; }
        else if (s.lines.some(n => slow.has(n)) || s.clip.end - s.clip.start > 7) { f.move = 'pushin'; f.moveAmt = 40; }
        else if (k % 2) f.keys = [{ t: 0, x: 0, y: 0, s: 1.1, r: 0, o: 1 }];
        k++;
      }
      if (Object.keys(f).length) fx[id] = f;
      if (i < parts.length - 1) joins[id] = { type: 'cut', d: 0 }; else if (after) joins[id] = after;
    });
    // the title comes where the AI heard its place
    const at = titleAfter ? parts.map(s => s.lines.includes(titleAfter)).lastIndexOf(true) : -1;
    if (at >= 0) titleAt = order.length - parts.length + at + 1;
  }
  // a slide you talk over is only there, not at its old place too
  const placeOf = (id: string) => (id[0] === '@' ? id.slice(1) : under[id] ? '' : id);
  if (titleAt > 0) titleAt = order.slice(0, titleAt).filter(placeOf).length;
  order = order.map(placeOf).filter(Boolean);
  if (title && titleAt > 0) {
    const from = order.indexOf(title.id);
    if (from >= 0) { order = order.filter(id => id !== title.id); if (from < titleAt) titleAt--; }
    order.splice(titleAt, 0, title.id);
  }
  if (want.joins && plan.joins.length) {
    let j = 0;
    order.slice(0, -1).forEach((id, i) => {
      const next = order[i + 1];
      if (joins[id] || under[id] || under[next] || (talking.has(id) && talking.has(next)) || id === title?.id || next === title?.id) return;
      joins[id] = { type: plan.joins[j % plan.joins.length], d: 0.35, ...(j % 2 ? {} : { whoosh: true }) };
      j++; joined++;
    });
  }
  // too long for a Reel: the slides (never you) are shown shorter, each at least 1.6 s
  const secs: Record<string, number> = {};
  const len = new Map(x.pieces.map(p => [p.id, p.secs]));
  for (const m of media) if (!len.has(`m-${m.key}`)) len.set(`m-${m.key}`, m.end - m.start);
  for (const [id, c] of Object.entries(under)) { secs[id] = r2(c.end - c.start); len.set(id, secs[id]); }
  const all = order.reduce((a, id, i) => a + (len.get(id) || 0) - (i < order.length - 1 ? joins[id]?.d || 0 : 0), 0);
  const over = x.limit ? all - x.limit : 0;
  if (over > 0) {
    const slides = x.pieces.filter(p => !p.clip && !under[p.id] && p.secs > 1.6);
    const room = slides.reduce((a, p) => a + p.secs - 1.6, 0);
    for (const p of slides) secs[p.id] = Math.floor((p.secs - (p.secs - 1.6) * Math.min(1, over / room)) * 20) / 20;
  }
  const total = all - Object.entries(secs).reduce((a, [id, s]) => a + (len.get(id) || 0) - s, 0);
  return { under, total, secs, tl: { ...tl, media, fx, joins, layers: tl.layers.filter(l => !doubled.includes(l)) }, order, doubled, saved, brightened, joined, moved: moved + k, titleAt };
}

/** Still longer than a Reel may be: the lines the AI could do without go too, one by one, only as many as needed. */
export function fitPlan(x: EditIn): EditorPlan {
  let plan = x.plan;
  if (!x.limit || !x.want.cut) return plan;
  let k = 0;
  const over = () => editTimeline({ ...x, plan, key: () => `try${k++}` }).total - x.limit!;
  const drop = (n: number) => { plan = { ...plan, cut: [...plan.cut, { n, why: `So it fits in ${Math.round(x.limit! / 10) * 10} seconds`, sure: 60 }].sort((a, b) => a.n - b.n) }; };
  for (const n of plan.spare || []) {
    if (over() <= 0) break;
    if (n !== plan.titleAfter && !x.must?.includes(n) && !plan.cut.some(c => c.n === n)) drop(n);
  }
  // still too long and no more advice (no AI answered): the shortest line that does it, one after another, from the middle (not the opening, the ending or a line with a key text)
  const lines = x.heard.flatMap(h => h.lines);
  for (let o = over(); o > 0; o = over()) {
    const can = lines.slice(3, -4).filter(l => l.n !== plan.titleAfter && !x.must?.includes(l.n) && !plan.cut.some(c => c.n === l.n) && !plan.texts.some(t => t.n === l.n)).sort((a, b) => (a.end - a.start) - (b.end - b.start));
    if (!can.length) break;
    drop((can.find(l => l.end - l.start >= o) || can[can.length - 1]).n);
  }
  return plan;
}

/* ───────────── you first: everything else goes around what you say ───────────── */

/** Your talking video lies small over the slides: that's the one a person would build the Reel on. */
export function leadLayer(layers: Layer[], pieces: Piece[], trailers: string[]): Layer | null {
  if (pieces.some(p => p.clip && !p.clip.title && p.clip.hasAudio && p.clip.volume > 0 && !trailers.includes(p.clip.ref) && p.secs >= 8)) return null;
  return layers.filter(l => l.kind === 'video' && l.row === 'over' && !l.off && !l.auto && l.hasAudio && l.volume > 0 && !!l.ref && !trailers.includes(l.ref) && l.len >= 8 && plain(l.fx)).sort((a, b) => b.len - a.len)[0] || null;
}
/** It becomes the first piece of the main track. Where only the end of the Reel stopped it, it plays to its own end. */
export function bringForward(tl: Tracks, pieces: Piece[], l: Layer, key: string): { tl: Tracks; pieces: Piece[]; order: string[] } {
  const total = pieces.reduce((a, p) => Math.max(a, p.at + p.secs), 0);
  const stopped = l.at + l.len >= total - 0.5 && l.dur > 0;
  const clip: MediaClip = { key, ref: l.ref!, name: l.name, start: l.start, end: r2(stopped ? l.dur : Math.min(l.dur || Infinity, l.start + l.len)), dur: l.dur || l.start + l.len, hasAudio: true, volume: l.volume, size: 'fill', duck: true };
  const secs = r2(clip.end - clip.start), id = `m-${key}`;
  const grade = l.fx?.grade || l.fx?.voice ? { [id]: { ...(l.fx.grade ? { grade: l.fx.grade } : {}), ...(l.fx.voice ? { voice: l.fx.voice } : {}) } as Fx } : {};
  const now = [{ id, at: 0, secs, label: l.name, clip, fx: grade[id] }, ...pieces.map(p => ({ ...p, at: r2(p.at + secs) }))];
  return { tl: { ...tl, media: [...tl.media, clip], fx: { ...tl.fx, ...grade }, layers: carry(tl.layers.filter(q => q.id !== l.id), pieces, now) }, pieces: now, order: now.map(p => p.id) };
}

/** What a trailer offers: your own cuts first, then every scene that was studied (no title cards), else the best moments. */
export function shotsOf(f: FilmShots, most: number, noSpoilers = false): Array<Omit<Visual, 'v'>> {
  const long = (c: { start: number; end: number }) => c.end - c.start >= 0.7;
  const at = (c: { start: number; end: number }) => { const m = (c.start + c.end) / 2; return f.scenes?.find(s => m >= s.start - 0.1 && m <= s.end + 0.1); };
  const about = (s?: Scene) => (s?.what ? { what: [s.what, s.mood].filter(Boolean).join(', '), seen: true, x: s.x } : {});
  const one = (c: { start: number; end: number }, more: Partial<Visual>): Omit<Visual, 'v'> => ({ kind: 'shot', label: f.title, lay: { ref: f.ref, name: `${f.title} (trailer)`, start: c.start, end: c.end, dur: f.secs, zoom: f.zoom }, ...more });
  const mine = f.mine ? f.clips.filter(long).map(c => one(c, { ...about(at(c)), mine: true })) : [];
  const seen = (f.scenes || []).filter(s => s.what && !s.card && !(noSpoilers && s.spoiler) && long(s) && !mine.some(m => m.lay!.start < s.end && m.lay!.end > s.start));
  if (!seen.length) return (f.mine ? mine : f.clips.filter(long).map(c => one(c, {}))).slice(0, most);
  const room = Math.max(0, most - mine.length), k = Math.min(1, room / seen.length);
  // too many: evenly over the trailer, not only its beginning
  return [...mine.slice(0, most), ...seen.filter((_, i) => Math.floor((i + 1) * k + 1e-9) > Math.floor(i * k + 1e-9)).map(s => one(s, about(s)))];
}
/** Everything that can be seen while you talk. One slide stays for the end: the ending needs something to stand on. */
export function visualsOf(pieces: Piece[], heard: HeardClip[], layers: Layer[], films: FilmShots[], most = 14, noSpoilers = false): Visual[] {
  const talks = (p: Piece) => !!heard.find(h => h.id === p.id)?.lines.length;
  const cards = pieces.filter(p => !p.clip && (p.kind === 'slide' || p.kind === 'story' || p.kind === 'picture'));
  const last = [...cards].reverse().find(p => p.kind === 'slide') || cards[cards.length - 1];
  const out: Array<Omit<Visual, 'v'>> = [
    ...cards.filter(p => p !== last || p.kind === 'story').map(p => ({ kind: p.kind as 'slide', label: p.label, what: p.what, card: p.id })),
    ...pieces.filter(p => p.clip && !p.clip.title && !talks(p) && plain(p.fx)).map(p => ({ kind: 'video' as const, label: p.label, piece: p.id, lay: { ref: p.clip!.ref, name: p.clip!.name, start: p.clip!.start, end: p.clip!.end, dur: p.clip!.dur, zoom: 1 } })),
    ...layers.filter(l => l.row === 'over' && l.kind === 'image' && !l.auto && !l.off && !l.cine).map(l => ({ kind: 'picture' as const, label: l.name, layer: l.id })),
    ...films.flatMap(f => shotsOf(f, Math.max(2, Math.floor((f.scenes?.length ? 120 : most) / films.length)), noSpoilers)),
  ];
  return out.map((x, i) => ({ ...x, v: i + 1 }));
}

/** the middle of what matters (0–1 across a wide picture) → which part of it a tall frame shows */
export function panTo(x: number, size: { w: number; h: number }, frame = 9 / 16): number | undefined {
  const shown = frame / (size.w / size.h);
  if (!(shown < 0.98)) return undefined;
  return r2(Math.min(1, Math.max(0, (x - shown / 2) / (1 - shown))));
}
/** the AI's opinion: picture v fits line n */
export interface Pair { v: number; n: number; fit: number; why: string }
const plainWords = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 2);
/** What the AI placed stays. What it forgot goes to a line that names it, else evenly over the free lines: never over the greeting, the title line or the last words. */
export function arrange(plan: EditorPlan, lines: Line[], visuals: Visual[], pairs: Pair[] = [], /** the part of the lines shots may cover */ share = 0.5): EditorPlan {
  const cut = new Set(plan.cut.map(c => c.n));
  const kept = lines.filter(l => !cut.has(l.n));
  const ok = kept.filter((l, i) => i > 0 && i < kept.length - 2 && l.n !== plan.titleAfter && l.end - l.start >= 1.3);
  const show: EditorPlan['show'] = [];
  // after your title you come back first: a story there would hide your face for too long
  const afterTitle = kept[kept.findIndex(l => l.n === plan.titleAfter) + 1]?.n;
  const fits = (v: number, n: number) => !(plan.titleAfter && n === afterTitle && visuals.find(q => q.v === v)?.kind === 'story');
  // a shot you cut yourself is wanted, like a slide
  const free1 = (v?: Visual) => v?.kind === 'shot' && !v.mine;
  const isShot = (v: number) => free1(visuals.find(q => q.v === v));
  // you should be seen too: shots fill at most about half of the lines
  const most = Math.max(share < 0.3 ? 1 : 2, Math.ceil(ok.length * share));
  // the best match first; a shot needs a real connection, a slide or story only a line of its own
  for (const p of [...pairs].sort((a, b) => b.fit - a.fit)) {
    if (p.fit < (isShot(p.v) ? 6 : 3) || !ok.some(l => l.n === p.n) || !visuals.some(v => v.v === p.v) || !fits(p.v, p.n) || show.some(s => s.n === p.n || s.v === p.v)) continue;
    if (isShot(p.v) && show.filter(s => isShot(s.v)).length >= most) continue;
    show.push({ n: p.n, v: p.v });
  }
  const free = () => ok.filter(l => !show.some(s => s.n === l.n));
  const put = (list: Visual[], most: number) => {
    const rest = list.filter(v => !show.some(s => s.v === v.v));
    const left: Visual[] = [];
    for (const v of rest) {
      const w = plainWords(v.label.replace(/^(slide \d+|story|[^·]*) · /i, ''));
      const l = v.kind === 'shot' || !w.length ? undefined : free().find(q => { if (!fits(v.v, q.n)) return false; const said = plainWords(q.text); return w.every(x => said.includes(x)); });
      if (l) show.push({ n: l.n, v: v.v }); else left.push(v);
    }
    const some = left.slice(0, Math.max(0, most)), f = free().filter(l => l.n !== afterTitle || !plan.titleAfter);
    const k = Math.min(some.length, f.length);
    for (let i = 0; i < k; i++) show.push({ n: f[Math.floor(((i + 0.5) * f.length) / k)].n, v: some[i].v });
  };
  put(visuals.filter(v => !free1(v)), Math.max(1, Math.ceil(ok.length * 0.6) - show.length));
  const shots = visuals.filter(free1);
  if (shots.length && !show.some(s => shots.some(v => v.v === s.v))) {
    // the whole trailer was studied and nothing in it fits: two shots at most, better your face than something unrelated
    if (shots.some(v => v.seen)) put([...new Set([shots[Math.floor(shots.length / 3)], shots[Math.floor((shots.length * 2) / 3)]])], Math.min(2, Math.floor(ok.length * 0.5) - show.length));
    else put(shots, Math.floor(ok.length * 0.5) - show.length);
  }
  return { ...plan, show: show.sort((a, b) => a.n - b.n) };
}
/** Everything that isn't you is silent while you talk. */
export function hushed(layers: Layer[], talk: Array<[number, number]>, mine: (l: Layer) => boolean): { layers: Layer[]; n: number } {
  let n = 0;
  return { layers: layers.map(l => { if (l.off || !l.hasAudio || l.volume <= 0 || mine(l) || !talk.some(([a, b]) => l.at < b - 0.05 && l.at + l.len > a + 0.05)) return l; n++; return { ...l, volume: 0 }; }), n };
}

/* ───────────── what lies on top, on the new times ───────────── */

/** Where a moment of a file is in the Reel now. A moment that was cut out = the next one that's still there. */
export function reelTime(pieces: Piece[], same: (c: MediaClip) => boolean, t: number): number | null {
  const list = pieces.filter(p => p.clip && plain(p.fx) && same(p.clip)).sort((a, b) => a.clip!.start - b.clip!.start);
  const p = list.find(q => t < q.clip!.end);
  if (p) return r2(p.at + Math.max(0, t - p.clip!.start));
  const last = list[list.length - 1];
  return last ? r2(last.at + last.secs) : null;
}
/** Your own texts, stickers and sounds go along with what they were on. Auto-filled ones find their film by themselves. */
export function carry(layers: Layer[], old: Piece[], now: Piece[]): Layer[] {
  const end = now.reduce((a, p) => Math.max(a, p.at + p.secs), 0);
  return layers.map(l => {
    if (l.auto) return l;
    const p = [...old].reverse().find(q => l.at >= q.at - 0.001);
    if (!p) return l;
    const still = now.find(q => q.id === p.id);
    const at = still ? still.at + (l.at - p.at) : p.clip && plain(p.fx) ? reelTime(now, c => c.ref === p.clip!.ref && !c.title, p.clip.start + (l.at - p.at)) : null;
    return at === null || Math.abs(at - l.at) < 0.005 ? l : { ...l, at: r2(Math.max(0, Math.min(at, Math.max(0, end - 0.3)))) };
  });
}

/** How long a subtitle stays: a block shows 0.01 s early, so it ends a touch before the next one and two never lie on top of each other. */
export const subLen = (at: number, end: number, next = Infinity) => Math.max(0.05, Math.floor(Math.min(next - at - 0.02, Math.max(0.3, end - at)) * 100 + 1e-6) / 100);
/** The words of a subtitle with their times in the file. A corrected line gets the times of the words it replaces. */
export function timedWords(l: Line, text?: string): Word[] {
  const said = l.words;
  const want = (text || '').split(/\s+/).filter(Boolean);
  if (!want.length) return said;
  if (want.length === said.length) return said.map((w, i) => ({ ...w, word: want[i] }));
  if (!said.length) return want.map((word, i) => ({ word, start: l.start + ((l.end - l.start) * i) / want.length, end: l.start + ((l.end - l.start) * (i + 1)) / want.length }));
  const at = (q: number) => { const p = Math.min(said.length - 1e-6, q * said.length); const w = said[Math.floor(p)]; return w.start + (p % 1) * (w.end - w.start); };
  return want.map((word, i) => ({ word, start: at(i / want.length), end: i === want.length - 1 ? said[said.length - 1].end : at((i + 1) / want.length) }));
}
export interface OnTop { /** what is said, line by line: words with their times in the Reel */ words: Word[][]; hook: { at: number; len: number; text: string } | null; texts: Array<{ at: number; len: number; text: string }>; show: Array<{ at: number; len: number; v: number }>; stickers: Array<{ at: number; len: number; feel: string }>; sounds: Array<{ at: number; kind: string }> }
export function onTop(x: { visuals?: Visual[]; /** which studied shot fits which line */ pairs?: Pair[]; /** slides you talk over */ under?: Record<string, MediaClip>; now: Piece[]; heard: HeardClip[]; refOf: (clip: string) => string; plan: EditorPlan; want: Wants; back: number[] }): OnTop {
  const { plan, want } = x;
  const gone = new Set(want.cut ? plan.cut.map(c => c.n).filter(n => !x.back.includes(n)) : []);
  const lines = x.heard.flatMap(h => h.lines).filter(l => !gone.has(l.n));
  const now = x.now.map(p => (x.under?.[p.id] ? { ...p, clip: x.under[p.id], fx: undefined } : p));
  /** a slide with its own words is on the screen */
  const onCard = (t: number) => x.now.some(p => !!x.under?.[p.id] && t >= p.at - 0.05 && t < p.at + p.secs - 0.05);
  const place = (l: Line, t: number) => reelTime(now, c => c.ref === x.refOf(l.clip) && !c.title, t);
  const out: OnTop = { words: [], hook: null, texts: [], show: [], stickers: [], sounds: [] };
  if (want.subs) for (const l of lines) {
    if (!l.text) continue;
    const said: Word[] = [];
    for (const w of timedWords(l, plan.subs.find(s => s.n === l.n)?.text)) {
      const a = place(l, w.start), b = place(l, Math.max(w.start + 0.05, w.end - 0.01));
      if (a !== null && b !== null && !onCard(a)) said.push({ word: w.word, start: a, end: Math.max(a + 0.08, b) });
    }
    if (said.length) out.words.push(said);
  }
  const first = lines[0], at0 = first ? place(first, first.start) : null;
  // the hook only where the Reel starts with you: a cover has its own
  if (want.texts && plan.hook && at0 !== null && at0 < 1.5) {
    const p = x.now.find(q => at0 >= q.at - 0.01 && at0 < q.at + q.secs);
    out.hook = { at: r2(at0 + 0.15), len: r2(Math.max(1.6, Math.min(3, (p ? p.at + p.secs : 3) - at0 - 0.25))), text: plan.hook };
  }
  let free = out.hook ? out.hook.at + out.hook.len + 0.3 : 0;
  if (want.texts) for (const t of [...plan.texts].sort((a, b) => a.n - b.n)) {
    const l = lines.find(q => q.n === t.n);
    const a = l && place(l, l.start), b = l && place(l, l.end - 0.05);
    if (l && a != null && b != null) {
      const at = Math.max(a + 0.1, free);
      if (b - at < 1.1 || onCard(at) || onCard(at + 1)) continue;
      const len = Math.min(2.6, b - at);
      out.texts.push({ at: r2(at), len: r2(len), text: t.text });
      free = at + len + 0.3;
    }
  }
  if (want.show) {
    let busy = 0;
    const planned = new Set(plan.show.map(q => q.v));
    /** shots nobody asked for: a long line gets a second one instead of one that stands still */
    const spare = (x.visuals || []).filter(v => v.kind === 'shot' && !v.mine && !planned.has(v.v));
    const fits = (v: Visual, n: number) => !v.seen || !!x.pairs?.some(p => p.v === v.v && p.n === n && p.fit >= 6);
    for (const s of [...plan.show].sort((a, b) => a.n - b.n)) {
      const l = lines.find(q => q.n === s.n), v = x.visuals?.find(q => q.v === s.v);
      if (!l || !v || v.card) continue;
      const a = place(l, l.start), b = place(l, l.end - 0.05);
      if (a == null || b == null || b - a < 1.2) continue;
      let at = Math.max(a + 0.25, busy);
      const end = Math.min(b, at + 4);
      for (let w: Visual | undefined = v; w && end - at >= 0.7; ) {
        const len = Math.min(end - at, w.lay ? w.lay.end - w.lay.start : 3);
        if (len < 0.5 || onCard(at) || onCard(at + len - 0.1)) break;
        out.show.push({ at: r2(at), len: r2(len), v: w.v });
        at += len;
        if (w.kind !== 'shot') break;
        const k = spare.findIndex(q => q.lay!.ref === w!.lay!.ref && fits(q, s.n));
        w = k < 0 ? undefined : spare.splice(k, 1)[0];
      }
      if (out.show.length) { const q = out.show[out.show.length - 1]; busy = q.at + q.len + 0.6; }
    }
  }
  const starts = (n: number) => { const l = lines.find(q => q.n === n), a = l && place(l, l.start), b = l && place(l, l.end - 0.05); return a == null || b == null ? null : [a, b] as const; };
  // a sticker comes while the sentence is said, never two at a time and never on a slide with words
  let until = 0;
  if (want.stickers) for (const s of [...(plan.stickers || [])].sort((a, b) => a.n - b.n)) {
    const t = starts(s.n);
    if (!t) continue;
    const at = Math.max(t[0] + 0.3, until), len = Math.min(2.2, t[1] - at);
    if (len < 0.8 || onCard(at) || onCard(at + len)) continue;
    out.stickers.push({ at: r2(at), len: r2(len), feel: s.feel });
    until = at + len + 1;
  }
  if (want.sounds) for (const s of [...(plan.sounds || [])].sort((a, b) => a.n - b.n)) {
    const t = starts(s.n);
    if (t && !out.sounds.some(q => Math.abs(q.at - t[0]) < 1.5)) out.sounds.push({ at: r2(Math.max(0, t[0] - 0.12)), kind: s.kind });
  }
  return out;
}
