/**
 * The one-click editor, the part that can be checked without an AI or a video:
 * speech → lines, where a pause may be cut, the colour fix for a dull picture, the prompt, and reading the AI's plan.
 */
import { LOOKS, TRANSITION_LIST, gradePixel, stagesOf, type Grade } from './pro-core';

export interface Word { word: string; start: number; end: number }
export interface Line { /** its number in the whole Reel */ n: number; clip: string; start: number; end: number; text: string; words: Word[] }

const r2 = (v: number) => Math.round(v * 100) / 100;
/** a silence this long between two words is a pause (seconds) */
export const PAUSE = 0.45;

/** Loudness in small steps (seconds each) → where a voice is. The line lies between this room's quiet and this voice's loud. */
export function voiced(level: number[]): boolean[] {
  const s = [...level].sort((a, b) => a - b);
  const at = (q: number) => s[Math.min(s.length - 1, Math.floor(s.length * q))] ?? 0;
  const lo = at(0.1), hi = at(0.9);
  const line = hi - lo < 6 ? -Infinity : lo + (hi - lo) * 0.35; // no clear difference: everything counts as voice
  return level.map(v => v > line);
}

/** how alike two words sound, by their letter pairs (0–1) */
function alike(a: string, b: string): number {
  if (a === b) return 1;
  const pairs = (t: string) => Array.from({ length: t.length - 1 }, (_, i) => t.slice(i, i + 2)), p = pairs(a), q = pairs(b);
  if (!p.length || !q.length) return 0;
  let k = 0; for (const x of p) { const i = q.indexOf(x); if (i >= 0) { q.splice(i, 1); k++; } }
  return (2 * k) / (p.length + b.length - 1);
}
/** A corrected subtitle is still what was said: most of its words sound like the ones that were heard, and none is only in your written thoughts. */
export function sameWords(heard: string, sub: string, thoughts = ''): boolean {
  const words = (t: string): string[] => t.toLowerCase().match(/[a-z0-9]+/g) || []; const said = words(heard), list = words(sub), mine = new Set(words(thoughts).filter(w => w.length > 3));
  // one word may have been heard as two
  const near = [...said, ...said.slice(1).map((w, i) => said[i] + w)];
  const ok = (w: string) => near.some(s => s === w || alike(s, w) >= 0.4);
  if (list.some(w => mine.has(w) && !ok(w))) return false;
  const all = list.reduce((n, w) => n + w.length, 0);
  return !all || list.filter(ok).reduce((n, w) => n + w.length, 0) >= all * 0.5;
}

/** Speech recognition stretches a word over a pause or a noise beside it: a long word is only as long as the voice in it. */
export function tight(words: Word[], voice: boolean[], step: number, from: number): Word[] {
  if (!voice.some(Boolean)) return words;
  const hole = Math.round(0.3 / step), at = (t: number) => Math.floor((t - from) / step);
  const near = Math.round(0.15 / step);
  return words.map(w => {
    if (w.end - w.start < 0.9) return w;
    const a = Math.max(0, at(w.start)), b = Math.min(voice.length, at(w.end));
    let first = -1, last = -1;
    for (let i = a, q = 0; i < b; i++) { q = voice[i] ? 0 : q + 1; if (q >= hole) { if (first < 0) first = i - q + 1; last = i; } }
    if (first < 0) return w;
    // it runs on into the next word: it is said after the pause; else before it
    let s = last + 1;
    while (s < b + near && !voice[s]) s++;
    if (last < b - 1 || s < b + near) return { ...w, start: Math.min(w.end - 0.05, from + s * step) };
    return first > a ? { ...w, end: from + first * step } : w;
  });
}

/**
 * Words (seconds in the file) → lines, split at the pauses. The edges are moved to where the voice really stops and starts,
 * with a breath of room, so no word is clipped. A "pause" that is full of voice (words the ear missed) isn't a pause.
 */
export function linesOf(clip: string, words: Word[], voice: boolean[], step: number, from: number, to: number, first = 1): Line[] {
  words = tight(words, voice, step, from);
  const list = words.filter(w => w.word.trim() && w.end > w.start).sort((a, b) => a.start - b.start);
  if (!list.length) return [];
  const on = (t: number) => voice[Math.round((t - from) / step)] ?? false;
  /** the voice may go on a little after the word's time */
  const stop = (t: number, max: number) => { let e = t; while (e < max && (on(e) || on(e + step))) e += step; return Math.min(max, e); };
  const begin = (t: number, min: number) => { let s = t; while (s > min && (on(s) || on(s - step))) s -= step; return Math.max(min, s); };
  /** a word from where its voice starts to where it stops: the ear is often a quarter of a second off */
  const edges = (w: Word): Word => {
    let a = w.start, b = w.end;
    while (a < b - 0.1 && !on(a)) a += step;
    while (b > a + 0.1 && !on(b - step)) b -= step;
    return a < b - 0.1 && b - a >= 0.1 ? { ...w, start: Math.max(w.start, a), end: Math.min(w.end, b) } : w;
  };
  const groups: Word[][] = [[list[0]]];
  for (const w of list.slice(1)) {
    const g = groups[groups.length - 1];
    const gap = w.start - g[g.length - 1].end;
    if (gap >= PAUSE || (/[.!?।]$/.test(g[g.length - 1].word) && g.length >= 4)) groups.push([w]); else g.push(w);
  }
  const out: Line[] = groups.map((g, i) => {
    const prev = i ? groups[i - 1][groups[i - 1].length - 1].end : from;
    const next = groups[i + 1]?.[0].start ?? to;
    const a = g[0].start, b = g[g.length - 1].end;
    // look for the real edge at most 0.4 s into the pause, and never past its middle
    const start = begin(a, Math.max(prev + (a - prev) / 2, a - 0.4)) - 0.08;
    const end = stop(b, Math.min(b + (next - b) / 2, b + 0.4)) + 0.12;
    return { n: 0, clip, start: Math.max(from, i ? prev : from, start), end: Math.min(to, i < groups.length - 1 ? next : to, end), text: g.map(w => w.word).join(' '), words: g.map(edges) };
  });
  // voice in a "pause" that no word was written for: it stays, with the line before it
  for (let i = 0; i < out.length; i++) {
    const s = out[i].end, e = out[i + 1]?.start ?? to;
    if (e - s < 0.7) continue;
    const loud = (a: number, b: number) => { let n = 0, k = 0; for (let t = a; t < b; t += step) { k++; if (on(t)) n++; } return k ? n / k : 0; };
    if (loud(s, e) > 0.6) out[i].end = e;
  }
  return out.filter(l => l.end - l.start > 0.1).map((l, i) => ({ ...l, n: first + i, start: r2(l.start), end: r2(l.end) }));
}

/**
 * Tamil mixed with English comes out as made-up Tamil words when the ear has to guess the language. Told to write English
 * letters, with a few words of how people really talk and the names that will be said, it hears nearly all of it.
 * (English and Hindi speech stay what they are.)
 */
export function hearingHint(names: string[]): { language: string; prompt: string } {
  const said = [...new Set(names.map(n => n.replace(/\s+/g, ' ').trim()).filter(Boolean))].join(', ').slice(0, 240);
  return { language: 'en', prompt: `Vanakkam nanbargale, naan ungal Karthik. Innaikku namma paaka pora padam${said ? ` ${said}` : ''}. Nethu dhaan indha padatha paathen, romba pudichirundhuchu. Yen na, story semma, acting semma. Kandippa poi paarunga, miss pannidaadheenga.` };
}

/** Nobody could write the words down (no internet, no free speech-to-text left): where a voice is, as lines without words. */
export function wordless(clip: string, voice: boolean[], step: number, from: number, to: number): Line[] {
  const runs: Word[] = [];
  voice.forEach((v, i) => {
    if (!v) return;
    const t = from + i * step, last = runs[runs.length - 1];
    if (last && t - last.end < PAUSE) last.end = t + step; else runs.push({ word: '·', start: t, end: t + step });
  });
  return linesOf(clip, runs.filter(r => r.end - r.start > 0.25), voice, step, from, to).map(l => ({ ...l, text: '', words: [] }));
}

/* ───────────── the picture ───────────── */

export interface Seen { /** 0–1 */ dark: number; mid: number; bright: number; colour: number }
/** How a picture looks to the eye: its blacks, its middle, its whites and how strong the colours are (rgb, 3 bytes a pixel). */
export function seen(px: Array<[number, number, number]>): Seen {
  const y = px.map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b).sort((a, b) => a - b);
  const at = (q: number) => y[Math.min(y.length - 1, Math.floor(y.length * q))] ?? 0;
  const c = px.reduce((a, p) => a + Math.max(...p) - Math.min(...p), 0) / Math.max(1, px.length);
  return { dark: at(0.05), mid: at(0.5), bright: at(0.95), colour: c };
}
export const pixelsOf = (buf: Uint8Array): Array<[number, number, number]> => Array.from({ length: Math.floor(buf.length / 3) }, (_, i) => [buf[i * 3] / 255, buf[i * 3 + 1] / 255, buf[i * 3 + 2] / 255]);

/** what a well-lit talking video looks like */
const GOOD = { dark: 0.06, bright: 0.95 };
const LIMITS: Array<[keyof Grade & ('exposure' | 'contrast' | 'blacks' | 'shadows' | 'highlights' | 'saturation'), number, number]> = [['exposure', -12, 45], ['contrast', 0, 40], ['blacks', -60, 10], ['shadows', -20, 35], ['highlights', -30, 25], ['saturation', 0, 30]];
/**
 * Colour settings that bring a dull picture to life: true blacks, a bright middle, colours with some strength.
 * Never darker in the middle than it was, unless it was washed out white. With a face in it, the face comes first: a bit
 * brighter than it was, also when the room behind is bright already.
 * Tried out with the same sums that colour the finished Reel; kept gentle (skin stays skin).
 */
export function brighten(px: Array<[number, number, number]>, face: Array<[number, number, number]> = []): { grade: Grade; before: Seen; after: Seen; face?: [number, number] } {
  const few = px.length > 700 ? px.filter((_, i) => i % Math.ceil(px.length / 700) === 0) : px;
  const before = seen(few);
  const mid = Math.max(0.5, Math.min(0.58, before.mid + 0.02));
  const wantColour = Math.min(Math.max(before.colour, 0.02) * 1.25, Math.max(before.colour, 0.3));
  const skin = face.length >= 20 ? face.filter((_, i) => i % Math.ceil(face.length / 200) === 0) : [];
  const faceAt = (g: Grade) => { const s = stagesOf(g); return seen(skin.map(p => gradePixel(s, p))).mid; };
  const was = skin.length ? seen(skin).mid : 0;
  const wantFace = Math.max(was, Math.min(0.52, Math.max(was + 0.07, 0.4)));
  const as = (g: Grade) => { const s = stagesOf(g); return seen(few.map(p => gradePixel(s, p))); };
  const cost = (g: Grade) => {
    const s = as(g);
    const pull = LIMITS.reduce((a, [k, lo, hi]) => a + ((g[k] || 0) / Math.max(-lo, hi)) ** 2, 0);
    if (skin.length) return 14 * (faceAt(g) - wantFace) ** 2 + 1.5 * (s.dark - GOOD.dark) ** 2 + 0.8 * (s.mid - mid) ** 2 + 1.2 * (s.bright - GOOD.bright) ** 2 + 2 * (s.colour - wantColour) ** 2 + pull * 0.0012;
    return 2 * (s.dark - GOOD.dark) ** 2 + 5 * (s.mid - mid) ** 2 + 1.2 * (s.bright - GOOD.bright) ** 2 + 2 * (s.colour - wantColour) ** 2 + pull * 0.0012;
  };
  let best: Grade = {};
  let low = cost(best);
  for (const by of [16, 8, 4, 2]) for (let round = 0; round < 3; round++) for (const [k, lo, hi] of LIMITS) for (const d of [by, -by]) {
    const v = Math.min(hi, Math.max(lo, (best[k] || 0) + d));
    const g = { ...best, [k]: v };
    const c = cost(g);
    if (c < low - 1e-7) { best = g; low = c; }
  }
  for (const [k] of LIMITS) if (Math.abs(best[k] || 0) < 3) delete best[k];
  return { grade: best, before, after: as(best), ...(skin.length ? { face: [was, faceAt(best)] as [number, number] } : {}) };
}

/* ───────────── what the AI gets, and what it may answer ───────────── */

export interface EditorAsk {
  wish: string; title: string; total: number;
  /** the letters of the texts and subtitles */ letters: 'tanglish' | 'native' | 'english';
  lines: Array<{ n: number; text: string; secs: number; pause: number }>;
  pieces: Array<{ n: number; label: string; kind: string; secs: number }>;
  films: Array<{ title: string; genres?: string }>;
  /** what can be seen while the creator talks */ visuals: Array<{ v: number; kind: string; label: string; what: string; /** described before: no picture is sent */ seen?: boolean; /** cut by the creator */ mine?: boolean }>;
  moods: string[];
  hasTitle: boolean; subtitles: boolean;
  /** the longest it may be */ limit: number;
  /** lines the creator marked: never cut */ must: number[];
  /** the creator's own thoughts and the lines that say them */ points: Array<{ text: string; section: string; lines: number[] }>;
  /** nothing that gives the film away */ noSpoilers: boolean;
  /** what you and the critics both say (only to know what matters) */ shared: string[];
}
/** stickers and short sounds the AI can ask for; the app has a free one for each */
export const FEELS = ['laugh', 'love', 'wow', 'sad', 'cry', 'fire', 'clap', 'scared', 'think', 'star', 'power', 'party', 'ticket', 'bad'] as const;
export const BLIPS = ['whoosh', 'impact', 'riser', 'ding', 'shutter', 'heartbeat', 'sparkle', 'drop'] as const;
/** the feeling of the texts: letters and effects are chosen by it */
export const TONES = ['horror', 'thriller', 'action', 'comedy', 'romance', 'scifi', 'drama', 'true', 'any'] as const;
export interface EditorPlan {
  stickers?: Array<{ n: number; feel: string }>;
  sounds?: Array<{ n: number; kind: string }>;
  tone?: string;
  idea: string;
  /** lines to leave out; sure = 0–100 */ cut: Array<{ n: number; why: string; sure?: number }>;
  /** lines that go next, least needed first, when it's still longer than 90 s */ spare: number[];
  /** the title video comes after this line (0 = it stays where it is) */ titleAfter: number;
  hook: string;
  texts: Array<{ n: number; text: string }>;
  zooms: Array<{ n: number; how: 'punch' | 'slow' }>;
  subs: Array<{ n: number; text: string }>;
  look: string; lookAmt: number;
  joins: string[];
  mood: string;
}

const str = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const rows = (v: unknown, n: number) => (Array.isArray(v) ? v : []).slice(0, n).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');

export function readEditorAsk(raw: unknown): EditorAsk {
  const x = (raw || {}) as Record<string, unknown>;
  return {
    wish: str(x.wish, 500), title: str(x.title, 120), total: num(x.total, 0, 900, 0),
    letters: x.letters === 'native' || x.letters === 'english' ? x.letters : 'tanglish',
    lines: rows(x.lines, 400).map(l => ({ n: Math.round(num(l.n, 1, 999, 0)), text: str(l.text, 400), secs: num(l.secs, 0, 300, 0), pause: num(l.pause, 0, 300, 0) })).filter(l => l.n && l.text),
    pieces: rows(x.pieces, 60).map((p, i) => ({ n: i + 1, label: str(p.label, 80), kind: str(p.kind, 20), secs: num(p.secs, 0, 600, 0) })),
    films: rows(x.films, 20).map(f => ({ title: str(f.title, 100), ...(str(f.genres, 80) ? { genres: str(f.genres, 80) } : {}) })).filter(f => f.title),
    visuals: rows(x.visuals, 160).map(q => ({ ...(q.seen === true ? { seen: true } : {}), ...(q.mine === true ? { mine: true } : {}), v: Math.round(num(q.v, 1, 400, 0)), kind: str(q.kind, 12), label: str(q.label, 90), what: str(q.what, 260) })).filter(q => q.v && q.kind),
    moods: (Array.isArray(x.moods) ? x.moods : []).map(m => str(m, 40)).filter(Boolean).slice(0, 12),
    hasTitle: x.hasTitle === true, subtitles: x.subtitles !== false,
    limit: num(x.limit, 10, 900, 90), noSpoilers: x.noSpoilers === true, shared: (Array.isArray(x.shared) ? x.shared : []).map(t => str(t, 200)).filter(Boolean).slice(0, 8),
    must: (Array.isArray(x.must) ? x.must : []).filter((n): n is number => Number.isInteger(n)).slice(0, 400),
    points: rows(x.points, 60).map(p => ({ text: str(p.text, 300), section: str(p.section, 20), lines: (Array.isArray(p.lines) ? p.lines : []).filter((n): n is number => Number.isInteger(n)).slice(0, 40) })).filter(p => p.text),
  };
}

/** the looks that suit a face; strong ones (horror, green code …) only spoil skin */
export const EDITOR_LOOKS = ['teal', 'mass', 'golden', 'fresh', 'summer', 'festive', 'kodak', 'fuji', 'romance', 'thriller'].filter(id => LOOKS.some(l => l.id === id));
export const EDITOR_JOINS = ['fade', 'flash', 'whipleft', 'whipright', 'whipup', 'zoomblur', 'zoomin', 'spin', 'glow', 'leak', 'glitch', 'rgb', 'slideup', 'smoothleft', 'circleopen', 'fadeblack'].filter(id => TRANSITION_LIST.some(t => t.id === id));

const LETTERS = {
  tanglish: 'in the language that is spoken, but written in English letters the way people chat (Tamil → Tanglish: "Indha week OTT la enna release?")',
  native: 'in the language and letters that are spoken (Tamil in Tamil letters; English words may stay English)',
  english: 'in simple English (translate what is said)',
};
/** how many seconds of talking fit in the video (90 s for a Reel), next to the title, the slides (shown at most 3 s then) and the cover */
export function talkRoom(a: EditorAsk): { now: number; room: number } {
  const now = a.lines.reduce((s, l) => s + l.secs, 0);
  const talk = a.pieces.filter(p => p.kind === 'talking video').reduce((s, p) => s + p.secs, 0);
  // slides the creator talks over take no time of their own; one stays for the end
  const pics = a.pieces.filter(p => p.kind === 'picture').map(p => p.secs);
  const slides = pics.reduce((s, p, i) => s + (a.visuals.length && i ? p : Math.max(0, p - 3)), 0);
  return { now, room: Math.max(10, a.limit - 2 - Math.max(0, a.total - talk - slides)) };
}
const talkSecs = (a: EditorAsk) => Math.min(a.limit, a.lines.reduce((s, l) => s + l.secs, 0));
const mostTexts = (a: EditorAsk) => Math.max(3, Math.min(24, Math.round(talkSecs(a) / 8)));
const mostStickers = (a: EditorAsk) => Math.max(2, Math.min(10, Math.round(talkSecs(a) / 16)));
export function editorPrompt(a: EditorAsk): string {
  const { now, room } = talkRoom(a);
  return `You are a senior editor of Indian film Reels. A creator recorded a talking video and put a Reel on the timeline; they have no time to edit. Edit it like a human professional would: understand what is being said, keep the meaning, make it tight.

Post: ${a.title || 'a film post'}
${a.wish ? `The creator asks (most important): "${a.wish}"` : ''}
${a.points.length ? `The creator's own thoughts, and the lines that say them:\n${a.points.map(p => `- ${p.text}${p.lines.length ? ` (lines ${p.lines.join(', ')})` : ' (not said)'}`).join('\n')}\nThe edit must bring these across. Never add an opinion that isn't there.` : ''}
${a.must.length ? `NEVER cut these lines, the creator marked them: ${a.must.join(', ')}` : ''}
${a.noSpoilers ? 'NO SPOILERS: cut a line that gives away a twist, a death or the ending, with the reason "spoiler".' : ''}

MAIN TRACK, in order (${a.total.toFixed(0)} s):
${a.pieces.map(p => `${p.n}. ${p.kind}: ${p.label} (${p.secs.toFixed(1)} s)`).join('\n') || '(empty)'}

WHAT IS SAID, line by line. It comes from speech recognition, so words can be wrong: read it for the meaning. Pauses between lines are cut by the app already.
${a.lines.map(l => `[${l.n}] (${l.secs.toFixed(1)} s) ${l.text}`).join('\n') || '(nobody talks)'}

${a.films.length ? `Films of this post: ${a.films.map((f, i) => `${i + 1}. ${f.title}${f.genres ? ` (${f.genres})` : ''}`).join('; ')}` : ''}
${a.shared.length ? `The creator says these things and critics agree, so they matter: ${a.shared.join('; ')}. Keep those lines. Never put a critic's words on screen as the creator's.` : ''}


${a.lines.length && now > room ? `TOO LONG: this video may be ${a.limit} s at most. The lines above are ${now.toFixed(0)} s together and only ${room.toFixed(0)} s of them fit: cut lines of at least ${Math.ceil(now - room)} s together. Add up the seconds of the lines you cut. Cut what adds least, and keep it a complete, logical review.` : ''}

Decide:
- cut: lines to leave out, sure (0 to 100: how sure you are that it is better without) and a short reason: a false start, a line said again (keep the better take), rambling, a filler line, something off-topic. Keep the greeting, the promise of the video, every fact, the call to action once, and the line that leads into the next part. When unsure, KEEP the line. Often nothing needs cutting.
- spare: the numbers of 6 to 10 more lines that could go if it must be shorter still, the least needed first. Not the greeting, the film’s name, the rating or the call to action.
- titleAfter: ${a.hasTitle ? 'the creator has an animated title video with their name. Give the number of the line it should follow: the line where they say their name, or the first strong line (within the first 12 seconds). 0 = leave it where it is.' : '0'}
- hook: the text on screen in the first 3 seconds, at most 6 words, that makes people stay. It must be true to what is said.
- texts: short key texts (max 5 words each), at the lines where they are said: about one for every 8 seconds, at most ${mostTexts(a)}. The strongest opinion, a name, the rating, the promise: words a viewer remembers, not a copy of the subtitle. No text that repeats the hook. Never invent dates, ratings, names or numbers.
- tone: the feeling of the texts, from the film AND how the creator feels about it: one of ${TONES.join(', ')}.
- stickers: at most ${mostStickers(a)} lines with a strong feeling, each with ONE feel: ${FEELS.join(', ')}. Only where a person would really react; none on a sad or serious moment unless it is "sad" or "cry". [] is fine.
- sounds: at most ${mostStickers(a) + 2} short soft sounds, each at the START of a line where something changes: ${BLIPS.join(', ')}. whoosh for a new subject, impact for a strong word, riser before a reveal, ding for the rating. [] is fine.
- zooms: lines that deserve a push of the camera ("punch" for a strong word, "slow" for a feeling). At most a third of the lines.
- subs: ${a.subtitles ? 'the subtitle of EVERY line, also of the ones you cut (the creator may take a cut back), with recognition mistakes corrected from the context. Only what is really said in that line: never a word from the thoughts above that is not in the line' : 'an empty list'}.
- look: one colour look for the talking parts that suits the mood, lookAmt 15 to 45 (skin must stay natural).
- joins: 2 to 4 transitions that take turns between the slides and at the title.
- mood: the music.
- idea: one plain sentence, in simple English, telling the creator what you did and why. Name only things that are in your answer.${a.lines.length ? '' : ' Nobody talks in this Reel: leave hook, texts, zooms, stickers, sounds and subs empty and don’t mention them, only the transitions, the movement and the music.'}

Texts, hook and subs are written ${LETTERS[a.letters]}.
looks: ${EDITOR_LOOKS.join(', ')}
transitions: ${EDITOR_JOINS.join(', ')}
moods: ${a.moods.join(' | ') || 'none'}

Answer ONLY with JSON: {"idea":"","cut":[{"n":1,"why":"","sure":80}],"spare":[2],"titleAfter":0,"hook":"","texts":[{"n":1,"text":""}],"zooms":[{"n":1,"how":"punch"}],"subs":[{"n":1,"text":""}],"look":"","lookAmt":30,"joins":[""],"mood":"","tone":"","stickers":[{"n":1,"feel":""}],"sounds":[{"n":1,"kind":""}]}`;
}
const obj = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const arr = (items: unknown) => ({ type: 'array', items });
const S = { type: 'string' }, N = { type: 'integer' };
/** the same answer as a JSON schema (Claude keeps to it exactly) */
export const EDITOR_SCHEMA = obj({
  idea: S, cut: arr(obj({ n: N, why: S, sure: N })), spare: arr(N), titleAfter: N, hook: S, texts: arr(obj({ n: N, text: S })), zooms: arr(obj({ n: N, how: { type: 'string', enum: ['punch', 'slow'] } })),
  subs: arr(obj({ n: N, text: S })), look: S, lookAmt: N, joins: arr(S), mood: S, tone: { type: 'string', enum: [...TONES] },
  stickers: arr(obj({ n: N, feel: { type: 'string', enum: [...FEELS] } })), sounds: arr(obj({ n: N, kind: { type: 'string', enum: [...BLIPS] } })),
}) as Record<string, unknown>;

/** Only what makes sense for this Reel survives. Never more than half of the talking is cut on the AI's word, unless 90 s asks for it. */
export function readEditorPlan(raw: unknown, a: EditorAsk): EditorPlan | null {
  if (!raw || typeof raw !== 'object') return null;
  const x = raw as Record<string, unknown>;
  const line = new Map(a.lines.map(l => [l.n, l]));
  const once = <T extends { n: number }>(l: T[]) => l.filter((v, i) => line.has(v.n) && l.findIndex(w => w.n === v.n) === i);
  const n = (v: unknown) => (typeof v === 'number' ? Math.round(v) : 0);
  const must = new Set(a.must);
  let cut = once(rows(x.cut, 400).map(c => ({ n: n(c.n), why: str(c.why, 90) || 'not needed', sure: Math.round(num(c.sure, 0, 100, 70)) }))).filter(c => !must.has(c.n));
  const all = a.lines.reduce((s, l) => s + l.secs, 0);
  // a long talk has to lose more to fit in a Reel
  const { now, room } = talkRoom(a);
  const most = Math.max(0.5, now > room ? 1 - room / now + 0.15 : 0);
  if (cut.length && cut.reduce((s, c) => s + line.get(c.n)!.secs, 0) > all * most && !a.wish) cut = [];
  if (cut.length >= a.lines.length) cut = [];
  const kept = (v: { n: number }) => !cut.some(c => c.n === v.n);
  // the title can't come after a line that's gone: after the last kept one before it
  let after = n(x.titleAfter);
  if (!a.hasTitle || !line.has(after)) after = 0;
  while (after && cut.some(c => c.n === after)) after = a.lines.filter(l => l.n < after).pop()?.n || 0;
  const plan: EditorPlan = {
    idea: str(x.idea, 260), cut, spare: [...new Set((Array.isArray(x.spare) ? x.spare : []).map(n))].filter(s => line.has(s) && s !== after && !must.has(s) && kept({ n: s })).slice(0, 12), titleAfter: after, hook: str(x.hook, 60),
    texts: once(rows(x.texts, 40).map(t => ({ n: n(t.n), text: str(t.text, 50) }))).filter(t => t.text && kept(t)).slice(0, mostTexts(a)),
    tone: (TONES as readonly string[]).includes(String(x.tone)) ? String(x.tone) : '',
    stickers: once(rows(x.stickers, 30).map(t => ({ n: n(t.n), feel: String(t.feel) }))).filter(t => (FEELS as readonly string[]).includes(t.feel) && kept(t)).slice(0, mostStickers(a)),
    sounds: once(rows(x.sounds, 30).map(t => ({ n: n(t.n), kind: String(t.kind) }))).filter(t => (BLIPS as readonly string[]).includes(t.kind) && kept(t)).slice(0, mostStickers(a) + 2),
    zooms: once(rows(x.zooms, 60).map(z => ({ n: n(z.n), how: z.how === 'slow' ? 'slow' as const : 'punch' as const }))).filter(kept).slice(0, Math.max(1, Math.ceil(a.lines.length / 3))),
    subs: a.subtitles ? once(rows(x.subs, 400).map(s => ({ n: n(s.n), text: str(s.text, 400) }))).filter(s => s.text && (a.letters === 'native' || !/[\u0900-\u0DFF]/.test(s.text)) && (a.letters !== 'tanglish' || sameWords(a.lines.find(l => l.n === s.n)?.text || '', s.text, a.points.map(p => p.text).join(' ')))) : [], // asked for English letters: a line with others in it stays as it was heard
    look: EDITOR_LOOKS.includes(String(x.look)) ? String(x.look) : '', lookAmt: num(x.lookAmt, 10, 45, 30),
    joins: [...new Set((Array.isArray(x.joins) ? x.joins : []).map(String).filter(j => EDITOR_JOINS.includes(j)))].slice(0, 4),
    mood: a.moods.includes(String(x.mood)) ? String(x.mood) : '',
  };
  return plan.idea || plan.hook || plan.subs.length || plan.look ? plan : null;
}

/* ───────────── which picture goes with which sentence ───────────── */

export interface Pair { v: number; n: number; /** how well it fits, 0–10 */ fit: number; why: string }
const KINDS: Record<string, string> = { slide: 'slide of the post', story: 'story slide (text)', picture: 'picture', shot: 'trailer shot', video: 'video clip' };
export function matchPrompt(a: EditorAsk): string {
  return `You are the editor of a film Reel. The creator talks; while they talk you cut to pictures that show what they are talking about, like the best film reviewers do. Your only job now: decide which picture belongs to which sentence.

Film(s): ${a.films.map(f => f.title).join(', ') || a.title}

SENTENCES, in order (from speech recognition, often Tamil or Hindi in English letters mixed with English, words can be wrong: work out what is meant):
${a.lines.map(l => `[${l.n}] ${l.text}`).join('\n')}

PICTURES (${a.visuals.some(q => !q.seen && q.kind !== 'story') ? 'some come as images with this message, each named by its v number; the others are described' : 'described in words'}):
${a.visuals.map(q => `v${q.v}: ${q.mine ? 'the creator’s own cut, ' : ''}${KINDS[q.kind] || q.kind} · ${q.label}${q.what ? ` · "${q.what}"` : ''}`).join('\n')}

Work in this order:
1. "sees": only for the v that come as an image (else an empty list), what is really in its picture, in 4 to 10 words: who (man, woman, both), doing what, where, the feeling. ${a.noSpoilers ? 'If it plainly gives away a death, a killer or how the film ends, write "SPOILER" first. ' : ''}If big words, a title, credits, a review quote or a logo are on it, or it is black, write "TITLE CARD" first. And "x": where the main person or thing is across the picture, from 0 (left edge) to 1 (right edge).
2. "means": for every sentence, what it is about in simple English, 3 to 10 words.
3. "pairs": for every sentence the pictures that fit it best (up to 3, best first), and for every slide, story and own cut of the creator its two best sentences, with fit 0 to 10 and "why": up to 12 plain words for the creator (no v numbers, no sentence numbers), like "Mamitha Baiju on screen as you say her name".
   10 = it shows exactly what is said (the actress when her name is said, two people when two characters are described, the story slide when the plot is told, the poster when the film is named). 6 = the same feeling or subject. 0 to 4 = no real connection: leave those out. A trailer shot that has nothing to do with the sentence is worse than the creator's face, so be strict and give no pair at all to a sentence that nothing fits.
   A greeting, a rating and a call to action ("go and watch it") belong to the creator's face: fit 0. A TITLE CARD: fit 0.
   Pictures are NOT in the order of the sentences. Do not hand them out one after another.

Answer ONLY with JSON: {"sees":[{"v":1,"what":"","x":0.5}],"means":[{"n":1,"what":""}],"pairs":[{"v":1,"n":4,"fit":8,"why":""}]}`;
}
export const MATCH_SCHEMA = obj({
  sees: arr(obj({ v: N, what: S, x: N })), means: arr(obj({ n: N, what: S })), pairs: arr(obj({ v: N, n: N, fit: N, why: S })),
}) as Record<string, unknown>;
/** null = not an answer. Given out one after another (1→1, 2→2 …) without a look = not an answer either. */
export function readPairs(raw: unknown, a: EditorAsk): { pairs: Pair[]; /** shots with words on them: not used */ skip: number[]; /** where to look in a wide picture, 0–1 across */ spots: Array<{ v: number; x: number }>; /** what is in each picture */ sees: Array<{ v: number; what: string }> } | null {
  const x = raw as Record<string, unknown> | null;
  if (!x || typeof x !== 'object' || !Array.isArray(x.pairs)) return null;
  const shots = new Set(a.visuals.filter(v => v.kind === 'shot').map(v => v.v));
  const sees = rows(x.sees, 160).map(s => ({ v: Number(s.v), what: str(s.what, 120), x: num(s.x, 0, 1, 0.5) }));
  const skip = sees.filter(s => shots.has(s.v) && (/title card/i.test(s.what) || (a.noSpoilers && /^spoiler/i.test(s.what)))).map(s => s.v);
  const list = rows(x.pairs, 600).map(p => ({ v: Math.round(num(p.v, 0, 400, 0)), n: Math.round(num(p.n, 0, 999, 0)), fit: num(p.fit, 0, 10, 0), why: str(p.why, 140) }))
    .filter(p => a.visuals.some(q => q.v === p.v) && a.lines.some(l => l.n === p.n) && !skip.includes(p.v));
  const best = [...new Map([...list].sort((p, q) => p.fit - q.fit).map(p => [p.v, p])).values()].sort((p, q) => p.v - q.v);
  if (best.length >= 6 && best.every((p, i) => !i || p.n > best[i - 1].n)) return null;
  return { pairs: list, skip, spots: sees.map(s => ({ v: s.v, x: s.x })), sees: sees.map(s => ({ v: s.v, what: s.what })) };
}

/** Said again right after: the first words are the same, so the earlier one was a false start. */
export function saidAgain(a: string, b: string): boolean {
  const w = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean);
  const x = w(a), y = w(b);
  if (x.length < 3 || y.length < x.length * 0.7) return false;
  const same = x.filter((t, i) => y[i] === t || y[i - 1] === t || y[i + 1] === t).length;
  return same / x.length >= 0.7;
}
/** The edit by rule, when no ticked AI answers: false starts out, the title after the greeting, words as they were heard. */
export function plainPlan(a: EditorAsk): EditorPlan {
  const cut = a.lines.flatMap((l, i) => (a.lines[i + 1] && !a.must.includes(l.n) && saidAgain(l.text, a.lines[i + 1].text) ? [{ n: l.n, why: 'said again right after' }] : []));
  const kept = a.lines.filter(l => !cut.some(c => c.n === l.n));
  return {
    idea: '', cut, spare: [], titleAfter: a.hasTitle && kept[0] && kept[0].secs < 12 ? kept[0].n : 0, hook: '', texts: [],
    zooms: kept.filter((_, i) => i % 4 === 2).map(l => ({ n: l.n, how: 'slow' as const })),
    subs: [], look: 'fresh', lookAmt: 25, joins: ['whipleft', 'zoomblur', 'fade'].filter(j => EDITOR_JOINS.includes(j)), mood: '',
  };
}
