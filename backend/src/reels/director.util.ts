/**
 * The director: a video made from pictures, trailer shots and slides, without the creator on camera. It plans; the timeline is built from the plan
 * by the app (frontend: lib/director.ts). Prompts, reading the answers, and a plan by simple rules for when no AI answers.
 */
import { BLIPS, EDITOR_JOINS, EDITOR_LOOKS, TONES } from './editor.util';
import { MOVES } from './pro-core';

const str = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const rows = (v: unknown, n: number) => (Array.isArray(v) ? v : []).slice(0, n).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');
const obj = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const S = { type: 'string' }, N = { type: 'integer' }, X = { type: 'number' };
const r1 = (n: number) => Math.round(n * 10) / 10;

export const STORY_MOVES = ['pushin', 'pullout', 'panleft', 'panright', 'panup', 'pandown', 'diagonal', 'settle'].filter(id => MOVES.some(m => m.id === id));
/** a slide has words up to its edges: it only zooms slowly, a sideways move would push them out */
const SLIDE_MOVES = ['pushin', 'pullout', 'settle'].filter(m => STORY_MOVES.includes(m));
export const ROLES = ['hook', 'intro', 'story', 'cast', 'craft', 'music', 'highlight', 'strength', 'weakness', 'verdict', 'rating', 'recommend', 'cta', 'moment'] as const;
export type AssetKind = 'picture' | 'shot' | 'slide';
export interface StoryAsset { v: number; kind: AssetKind; label: string; what: string; /** a shot can't be longer than this */ max: number }
export interface StorySeg { role: string; v: number; secs: number; move: string; /** how it goes over to the next */ join: string; text: string; /** what the AI voice says */ say: string; sound: string; why: string }
export interface StoryPlan { idea: string; tone: string; mood: string; look: string; segs: StorySeg[] }
export interface StoryAsk {
  title: string; films: Array<{ title: string; facts: string }>; points: string[]; wish: string; style: string; secs: number; wide: boolean;
  assets: StoryAsset[]; texts: boolean; voice: boolean; sounds: boolean; /** every slide is shown, in its order */ carousel: boolean; noSpoilers: boolean; letters: string; moods: string[];
  /** only this one again; the rest stays as it is */ redo: { k: number; segs: StorySeg[] } | null;
}
const readSeg = (s: Record<string, unknown>): StorySeg => ({
  role: (ROLES as readonly string[]).includes(String(s.role)) ? String(s.role) : 'moment', v: Math.round(num(typeof s.v === 'string' ? Number(s.v.replace(/^v/, '')) : s.v, 0, 999, 0)), secs: r1(num(s.secs, 0.8, 15, 3)),
  move: STORY_MOVES.includes(String(s.move)) ? String(s.move) : '', join: s.join === 'cut' || EDITOR_JOINS.includes(String(s.join)) ? String(s.join) : 'fade',
  text: str(s.text, 60), say: str(s.say, 260), sound: (BLIPS as readonly string[]).includes(String(s.sound)) ? String(s.sound) : '', why: str(s.why, 140),
});
export function readStoryAsk(raw: unknown): StoryAsk {
  const x = (raw || {}) as Record<string, unknown>, redo = x.redo as Record<string, unknown> | undefined;
  const segs = rows(redo?.segs, 60).map(readSeg), k = Math.round(num(redo?.k, -1, 99, -1));
  return {
    title: str(x.title, 120), films: rows(x.films, 12).map(f => ({ title: str(f.title, 100), facts: str(f.facts, 700) })).filter(f => f.title),
    points: (Array.isArray(x.points) ? x.points : []).map(p => str(p, 400)).filter(Boolean).slice(0, 40), wish: str(x.wish, 600), style: str(x.style, 40), secs: num(x.secs, 5, 300, 30), wide: x.wide === true,
    assets: rows(x.assets, 160).map(a => ({ v: Math.round(num(a.v, 0, 999, 0)), kind: (['picture', 'shot', 'slide'].includes(String(a.kind)) ? a.kind : 'picture') as AssetKind, label: str(a.label, 90), what: str(a.what, 220), max: num(a.max, 0.5, 600, 15) })).filter(a => a.v),
    texts: x.texts === true, voice: x.voice === true, sounds: x.sounds === true, carousel: x.carousel === true, noSpoilers: x.noSpoilers !== false, letters: x.letters === 'native' || x.letters === 'english' ? x.letters : 'tanglish',
    moods: (Array.isArray(x.moods) ? x.moods : []).map(m => str(m, 40)).filter(Boolean).slice(0, 12),
    redo: segs[k] ? { k, segs } : null,
  };
}

const WORDS: Record<string, string> = { tanglish: 'the language of the creator’s points; Tamil in English letters (Tanglish). With no points: simple English', native: 'the language of the creator’s points, in its own letters. With no points: simple English', english: 'simple English' };
/** how often one picture may come: few pictures for a long video come back with another crop and move, never right after themselves */
export const timesEach = (a: StoryAsk) => (a.carousel ? 1 : Math.min(3, Math.max(1, Math.ceil(a.secs / 3.8 / Math.max(1, a.assets.length)))));
export function storyPrompt(a: StoryAsk): string {
  const list = a.assets.map(q => `v${q.v} (${q.kind}${q.kind === 'shot' ? `, at most ${q.max.toFixed(1)} s` : ''}): ${q.label}${q.what ? ` · ${q.what}` : ''}`).join('\n');
  const rule = `RULES THAT COUNT MOST:
- Never invent. An opinion, a rating, a verdict, a strength or a weakness may only come from THE CREATOR'S POINTS. ${a.points.length ? '' : 'There are no points, so give no opinion at all: introduce the film with its facts. No role "verdict", "rating", "strength", "weakness" or "recommend".'} Names, dates and numbers only from the facts or the points.
- Use only the materials listed. A picture must fit what its part says; leave a material out when it doesn't.${a.noSpoilers ? '\n- No spoilers: nothing that gives away a twist, a death or the ending.' : ''}`;
  const fields = `- role: one of ${ROLES.join(', ')}.
- v: the number of the material that is seen.
- secs: how long, by what it needs: 1.5 to 2.5 for a quick beat, 3 to 5 for something to read or feel. Not all alike. A shot never longer than its limit.
- move (pictures and slides): one of ${STORY_MOVES.join(', ')}; "" for a shot; a slide only ${SLIDE_MOVES.join(', ')}. Not the same twice in a row.
- join: how it goes over to the NEXT part: "cut" or one of ${EDITOR_JOINS.join(', ')}. Mostly "cut" and "fade"; a strong one only where the subject changes.
- text: ${a.texts ? 'at most 6 words on screen, or "". On a slide always "": it has its own words. Not on every part' : '""'}.
- say: ${a.voice ? `what the voice says during this part, about 2.3 words a second of it, natural to hear; together one flowing narration. "" only for a pure moment` : '""'}.
- sound: ${a.sounds ? `one soft sound where something changes, or "": ${BLIPS.join(', ')}` : '""'}.
- why: up to 14 plain words for the creator on why this, here.
Texts and voice in ${WORDS[a.letters]}.`;
  const head = `Video: ${a.title}. Shape: ${a.wide ? 'wide, for YouTube' : 'upright, for a phone'}. Style: ${a.style || 'whatever suits the film'}.
${a.wish ? `THE CREATOR ASKS (most important): "${a.wish}"` : ''}

FACTS:
${a.films.map(f => `- ${f.title}: ${f.facts || 'nothing known'}`).join('\n') || '(none)'}

THE CREATOR'S POINTS:
${a.points.map(p => `- ${p}`).join('\n') || '(none)'}

MATERIALS:
${list}

${rule}
`;
  if (a.redo) {
    const { k, segs } = a.redo;
    return `You are the director of a short film video. The plan below stays; the creator wants ONLY part ${k + 1} to be different.

${head}
THE PLAN:
${segs.map((s, i) => `${i + 1}${i === k ? ' <- THIS ONE' : ''}. ${s.role}, v${s.v}, ${s.secs} s${s.text ? `, text "${s.text}"` : ''}${s.say ? `, voice "${s.say}"` : ''}`).join('\n')}

Give one new part ${k + 1} that fits between its neighbours. ${a.wish ? '' : 'Take another material than now if a good one is free.'} Not a material another part uses, unless none is left.
${fields}
Answer ONLY with JSON: {"seg":{"role":"","v":1,"secs":3,"move":"","join":"","text":"","say":"","sound":"","why":""}}`;
  }
  return `You are the director and editor of a short film video for an Indian film creator. The creator is NOT on camera. Work out what this video is about, what people should feel and remember, and what to leave out; then plan it part by part. Don't follow a fixed template: the materials and the points decide.

${head}
LENGTH: ${a.secs.toFixed(0)} s together (add up the seconds; within 10 %).${a.carousel ? '' : ` That is about ${Math.max(2, Math.min(Math.round(a.secs / 3.3), a.assets.length * timesEach(a)))} parts.`}
${a.carousel ? 'This is a carousel becoming a video. EVERY slide is seen once, in the order listed. A slide with more to read stays longer, never under 2.5 s where the length allows it; the cover is quick. ' + (besides(a) ? `At most ${besides(a)} other materials come between the slides, where they belong to the slide before; leave the rest out.` : 'There is no time for other materials: leave them out.') : `Start with the strongest thing. ${timesEach(a) > 1 ? `There are few materials, so a picture may come ${timesEach(a)} times with another move, never twice in a row; no part longer than 4.5 s. Each shot once.` : 'Each picture and each shot at most once.'} Mix pictures and shots when both are listed.`}

Every part:
${fields}
Also:
- idea: one or two plain sentences: the story this video tells.
- tone: the feeling of the texts, one of ${TONES.join(', ')}.
- mood: the music, one of: ${a.moods.join(' | ') || 'none'}.
- look: one colour look for the whole video or "": ${EDITOR_LOOKS.join(', ')}.

Answer ONLY with JSON: {"idea":"","tone":"","mood":"","look":"","segs":[{"role":"hook","v":1,"secs":3,"move":"","join":"","text":"","say":"","sound":"","why":""}]}`;
}
const SEG = obj({ role: { type: 'string', enum: [...ROLES] }, v: N, secs: X, move: S, join: S, text: S, say: S, sound: S, why: S });
export const STORY_SCHEMA = obj({ idea: S, tone: S, mood: S, look: S, segs: { type: 'array', items: SEG } }) as Record<string, unknown>;
export const REDO_SCHEMA = obj({ seg: SEG }) as Record<string, unknown>;

const OPINION = ['verdict', 'rating', 'strength', 'weakness', 'recommend'];
/** every number that is shown or said has to stand in the facts, the points or the wish */
export function honest(t: string, a: StoryAsk): boolean {
  const known = [a.title, a.wish, ...a.points, ...a.films.flatMap(f => [f.title, f.facts])].join(' ');
  const has = new Set((known.match(/\d+(?:\.\d+)?/g) || []).map(Number));
  return (t.match(/\d+(?:\.\d+)?/g) || []).every(n => has.has(Number(n)));
}
/** One part, made possible: a material that is there, a length it has, a move for a still, true words. null = can't be used. */
function sound(s: StorySeg, a: StoryAsk): StorySeg | null {
  const q = a.assets.find(x => x.v === s.v);
  if (!q || (!a.points.length && OPINION.includes(s.role) && !a.wish)) return q ? { ...s, role: 'moment', text: '', say: '' } : null;
  return {
    ...s, secs: r1(q.kind === 'shot' ? Math.min(q.max, s.secs, 6) : Math.min(s.secs, 8)), move: q.kind === 'shot' ? '' : q.kind === 'slide' && !SLIDE_MOVES.includes(s.move) ? 'pushin' : s.move || 'pushin',
    text: a.texts && q.kind !== 'slide' && honest(s.text, a) ? s.text : '', say: a.voice && honest(s.say, a) ? s.say : '', sound: a.sounds ? s.sound : '',
  };
}
/** No move twice in a row, and no strong transition twice in a row. */
export function varied(segs: StorySeg[], a: StoryAsk): StorySeg[] {
  const kind = (s: StorySeg) => a.assets.find(q => q.v === s.v)?.kind;
  let last = '', was = '';
  return segs.map(s => {
    let { move, join } = s;
    if (kind(s) !== 'shot') { const can = kind(s) === 'slide' ? SLIDE_MOVES : STORY_MOVES; if (move === last || !can.includes(move)) move = can[(can.indexOf(last) + 1) % can.length]; last = move; }
    if (join === was && join !== 'cut' && join !== 'fade') join = 'cut';
    was = join;
    return { ...s, move, join };
  });
}
/** How long a material has to stay at least: a slide is read, its cover is only seen. A long carousel in a short video shares what there is. */
const least = (v: number, a: StoryAsk): number => {
  const slides = a.assets.filter(q => q.kind === 'slide'), k = slides.findIndex(q => q.v === v);
  if (k < 0) return 1.2;
  return k === 0 && slides.length > 1 ? 1.2 : Math.min(2.5, Math.max(1, (a.secs - 1.2) / slides.length));
};
/** how many pictures and shots there is time for beside the slides */
export const besides = (a: StoryAsk): number => Math.max(0, Math.floor((a.secs - (a.carousel ? a.assets.filter(q => q.kind === 'slide').reduce((t, q) => t + least(q.v, a), 0) : 0)) / 1.8));
/** More pictures than there is time for: the ones without words go first, spread over the video. The slides of a carousel stay. */
export function roomFor(segs: StorySeg[], a: StoryAsk): StorySeg[] {
  const extra = segs.filter(s => !a.carousel || a.assets.find(q => q.v === s.v)?.kind !== 'slide'), most = Math.max(a.carousel ? 0 : 2, besides(a));
  if (extra.length <= most) return segs;
  const spread = <T>(l: T[], n: number) => (n >= l.length ? l : Array.from({ length: n }, (_, i) => l[Math.floor(((i + 0.5) * l.length) / n)]));
  const said = extra.filter(s => s.text || s.say), kept = said.length >= most ? spread(said, most) : [...said, ...spread(extra.filter(s => !said.includes(s)), most - said.length)];
  return segs.filter(s => !extra.includes(s) || kept.includes(s));
}
/** The seconds asked for: stills give and take, shots only get shorter. */
export function toLength(segs: StorySeg[], a: StoryAsk): StorySeg[] {
  let out = segs;
  for (let i = 0; i < 6; i++) {
    const now = out.reduce((t, s) => t + s.secs, 0), k = a.secs / now;
    if (Math.abs(k - 1) < 0.06) break;
    out = out.map(s => { const q = a.assets.find(x => x.v === s.v)!; const need = Math.max(q.kind === 'shot' ? 1 : least(q.v, a), s.say.split(/\s+/).filter(Boolean).length / 3); return { ...s, secs: r1(Math.min(q.kind === 'shot' ? Math.min(6, q.max) : 9, Math.max(need, s.secs * k))) }; });
  }
  return out;
}
export function readStory(raw: unknown, a: StoryAsk): StoryPlan | null {
  const x = raw as Record<string, unknown> | null;
  if (!x || typeof x !== 'object' || !Array.isArray(x.segs)) return null;
  const used = new Map<number, number>(), most = timesEach(a);
  let before = 0;
  let segs = rows(x.segs, 60).map(readSeg).flatMap(s => { const n = used.get(s.v) || 0; if (s.v === before || n >= (a.assets.find(q => q.v === s.v)?.kind === 'picture' ? most : 1)) return []; const t = sound(s, a); if (t) { used.set(s.v, n + 1); before = s.v; } return t ? [t] : []; });
  if (a.carousel) {
    // all slides, in their order; what else was planned stays behind the slide it followed
    const slides = a.assets.filter(q => q.kind === 'slide'), after = new Map<number, StorySeg[]>();
    let at = 0;
    for (const s of segs) if (slides.some(q => q.v === s.v)) at = s.v; else after.set(at, [...(after.get(at) || []), s]);
    segs = [...(after.get(0) || []), ...slides.flatMap(q => [segs.find(s => s.v === q.v) || ruled(q, 'moment', 3, 0), ...(after.get(q.v) || [])])];
  }
  if (segs.length < Math.min(2, a.assets.length)) return null;
  return {
    idea: str(x.idea, 300), tone: (TONES as readonly string[]).includes(String(x.tone)) ? String(x.tone) : 'any', mood: a.moods.includes(String(x.mood)) ? String(x.mood) : '', look: EDITOR_LOOKS.includes(String(x.look)) ? String(x.look) : '',
    segs: varied(toLength(roomFor(segs, a), a), a),
  };
}
export function readRedo(raw: unknown, a: StoryAsk): StorySeg | null {
  const s = (raw as { seg?: Record<string, unknown> } | null)?.seg;
  if (!s || typeof s !== 'object' || !a.redo) return null;
  const { k, segs } = a.redo, one = sound(readSeg(s), a);
  // it takes nobody else's picture, while there is a free one
  const free = a.assets.some(q => !segs.some((o, i) => i !== k && o.v === q.v));
  if (!one || (free ? segs.some((o, i) => i !== k && o.v === one.v) : [segs[k - 1]?.v, segs[k + 1]?.v].includes(one.v))) return null;
  const list = segs.map((o, i) => (i === k ? one : o));
  if (one.move && one.move === list[k - 1]?.move) one.move = (a.assets.find(q => q.v === one.v)?.kind === 'slide' ? SLIDE_MOVES : STORY_MOVES).find(m => m !== list[k - 1]?.move && m !== list[k + 1]?.move) || one.move;
  return one;
}

const ruled = (q: StoryAsset, role: string, secs: number, i: number): StorySeg => ({ role, v: q.v, secs: r1(q.kind === 'shot' ? Math.min(q.max, secs, 3) : secs), move: q.kind === 'shot' ? '' : STORY_MOVES[i % STORY_MOVES.length], join: i % 3 === 2 ? 'zoomblur' : i % 2 ? 'cut' : 'fade', text: '', say: '', sound: '', why: '' });
/** No AI answers: pictures and shots take turns, the creator's own points are the texts. Nothing is made up. */
export function plainStory(a: StoryAsk): StoryPlan {
  const slides = a.assets.filter(q => q.kind === 'slide'), pics = a.assets.filter(q => q.kind === 'picture'), shots = a.assets.filter(q => q.kind === 'shot');
  const room = Math.max(3, Math.round(a.secs / 2.8));
  const step = <T,>(l: T[], n: number) => (l.length <= n ? l : Array.from({ length: n }, (_, i) => l[Math.floor((i * l.length) / n)]));
  const p = step(pics, shots.length ? Math.ceil(room / 2) : room), s = step(shots, Math.max(0, room - p.length)), mix: StoryAsset[] = [];
  for (let i = 0; i < Math.max(p.length, s.length); i++) mix.push(...[p[i], s[i]].filter((q): q is StoryAsset => !!q));
  const again = mix.length > 1 ? Array.from({ length: timesEach(a) }, (_, i) => mix.filter(q => !i || q.kind === 'picture')).flat().filter((q, i, l) => q !== l[i - 1]) : mix;
  const list = a.carousel && slides.length ? slides : again.length ? again.slice(0, Math.max(room, mix.length)) : slides;
  const segs = list.map((q, i) => ruled(q, i === 0 ? 'hook' : 'moment', 3, i));
  if (a.texts) {
    const short = a.points.flatMap(t => t.split(/[.!?\n]+/)).map(t => t.trim()).filter(t => t && t.split(/\s+/).length <= 7).slice(0, 8), free = segs.filter(x => a.assets.find(q => q.v === x.v)?.kind !== 'slide');
    if (free[0]) free[0].text = a.films.length === 1 ? a.films[0].title.slice(0, 60) : '';
    short.forEach((t, i) => { const at = free[1 + Math.floor((i * (free.length - 1)) / short.length)]; if (at && !at.text) at.text = t.slice(0, 60); });
  }
  return { idea: '', tone: 'any', mood: '', look: '', segs: varied(toLength(segs, a), a) };
}
