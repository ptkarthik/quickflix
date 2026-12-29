/**
 * "My review": your thoughts, matched to what you really said, and the chat that edits the timeline.
 * The prompts, and reading the answers: nothing an AI says is used before it is checked here against your own words and footage.
 */
import { EDITOR_JOINS, EDITOR_LOOKS, saidAgain } from './editor.util';
import { MOVES } from './pro-core';

const str = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const whole = (v: unknown) => Math.round(num(v, 0, 9999, 0));
const rows = (v: unknown, n: number) => (Array.isArray(v) ? v : []).slice(0, n).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');
const nums = (v: unknown, n: number) => [...new Set((Array.isArray(v) ? v : typeof v === 'number' ? [v] : []).slice(0, n).map(whole))].filter(Boolean);
const obj = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const arr = (items: unknown) => ({ type: 'array', items });
const S = { type: 'string' }, N = { type: 'integer' }, B = { type: 'boolean' };
const oneOf = (list: readonly string[]) => ({ type: 'string', enum: list });

/** the parts of a film review */
export const SECTIONS = ['intro', 'story', 'first half', 'interval', 'second half', 'acting', 'direction', 'screenplay', 'camera', 'music', 'technical', 'good', 'bad', 'verdict', 'other'] as const;
export type Section = (typeof SECTIONS)[number];
const sectionOf = (v: unknown): Section => ((SECTIONS as readonly string[]).includes(String(v)) ? (v as Section) : 'other');

export interface Thought { id: number; text: string; section: string; /** never cut what says this */ must: boolean }
export interface SaidLine { n: number; text: string; secs: number }
export interface ReviewAsk { title: string; films: string[]; thoughts: Thought[]; lines: SaidLine[]; how: string }

export function readReviewAsk(raw: unknown): ReviewAsk {
  const x = (raw || {}) as Record<string, unknown>;
  return {
    title: str(x.title, 120), how: str(x.how, 600),
    films: (Array.isArray(x.films) ? x.films : []).map(f => str(f, 100)).filter(Boolean).slice(0, 20),
    thoughts: rows(x.thoughts, 60).map(t => ({ id: whole(t.id), text: str(t.text, 600), section: str(t.section, 20), must: t.must === true })).filter(t => t.id && t.text),
    lines: rows(x.lines, 400).map(l => ({ n: whole(l.n), text: str(l.text, 400), secs: num(l.secs, 0, 300, 0) })).filter(l => l.n && l.text),
  };
}

export type LineKind = 'keep' | 'repeat' | 'mistake' | 'unfinished' | 'off topic';
const KINDS: LineKind[] = ['keep', 'repeat', 'mistake', 'unfinished', 'off topic'];
export interface Review {
  /** what the review says in one sentence, from your own words */ message: string;
  lines: Array<{ n: number; section: Section; kind: LineKind; /** gives away a twist or the ending */ spoiler: boolean; /** makes no sense without this line before it */ with: number }>;
  points: Array<{ id: number; section: Section; side: 'good' | 'bad' | 'neutral'; /** the lines that say it */ lines: number[]; /** 0–100 */ sure: number; why: string; /** what to do about it */ tip: string; missing: boolean }>;
  /** the line that would open the video best, 0 = none */ hook: number;
  /** another order of your thoughts, only when it tells better */ order: number[]; orderWhy: string;
}

export function reviewPrompt(a: ReviewAsk): string {
  return `You prepare the edit of a film review. The creator gave their own THOUGHTS (what the video must say) and recorded themselves; WHAT IS SAID comes from speech recognition, often Tamil or Hindi in English letters mixed with English, words can be wrong: work out what is meant.

Film: ${a.films.join(', ') || a.title}
${a.how ? `How the creator wants it edited: "${a.how}"` : ''}

THOUGHTS:
${a.thoughts.map(t => `T${t.id}${t.must ? ' (must stay)' : ''}${t.section ? ` [${t.section}]` : ''}: ${t.text}`).join('\n') || '(none)'}

WHAT IS SAID, in order:
${a.lines.map(l => `[${l.n}] (${l.secs.toFixed(1)} s) ${l.text}`).join('\n') || '(nothing)'}

Give:
- message: the review in one plain sentence. Use only opinions that are in the thoughts or in what is said.
- lines: EVERY line: section (one of: ${SECTIONS.join(', ')}); kind: keep, repeat (said again better in another line), mistake (a slip or false start), unfinished (breaks off), off topic; spoiler: true only when it gives away a twist, a death or the ending; with: the number of an earlier line it makes no sense without (an answer to a question, "but…", "because…"), else 0.
- points: EVERY thought: section, side (good, bad or neutral about the film), lines: the numbers of the lines that really say it (empty when nobody says it), sure 0 to 100, why: up to 15 plain words (no line numbers), tip: one short piece of editing advice such as "show the actress here" or, when nobody says it, what to record in one sentence.
  Do not stretch: a line about the story does not say a thought about the music. An empty list is a good answer.
- hook: the number of the line that would make people stay if it came first, 0 when the start is fine. Never a spoiler, never the rating.
- order: all thought numbers in the order that tells the review best. Keep the creator's order unless a change clearly helps. orderWhy: why, or "" when unchanged.

Never add an opinion, a rating, a scene or a fact that is not in the text above.
Answer ONLY with JSON: {"message":"","lines":[{"n":1,"section":"intro","kind":"keep","spoiler":false,"with":0}],"points":[{"id":1,"section":"acting","side":"good","lines":[4],"sure":80,"why":"","tip":""}],"hook":0,"order":[1],"orderWhy":""}`;
}
export const REVIEW_SCHEMA = obj({
  message: S, lines: arr(obj({ n: N, section: oneOf(SECTIONS), kind: oneOf(KINDS), spoiler: B, with: N })),
  points: arr(obj({ id: N, section: oneOf(SECTIONS), side: oneOf(['good', 'bad', 'neutral']), lines: arr(N), sure: N, why: S, tip: S })), hook: N, order: arr(N), orderWhy: S,
}) as Record<string, unknown>;

/** sure of it from here on; below, the thought counts as not said */
export const SURE = 45;
/** null = not an answer. Every thought and every line is in the result, also those the AI left out. */
export function readReview(raw: unknown, a: ReviewAsk): Review | null {
  const x = raw as Record<string, unknown> | null;
  if (!x || typeof x !== 'object' || (!Array.isArray(x.points) && !Array.isArray(x.lines))) return null;
  const has = new Set(a.lines.map(l => l.n));
  const seen = new Map(rows(x.lines, 500).map(l => [whole(l.n), l]));
  const said = new Map(rows(x.points, 80).map(p => [whole(p.id), p]));
  if (a.thoughts.length && !a.thoughts.some(t => said.has(t.id))) return null;
  const lines = a.lines.map(l => {
    const q = seen.get(l.n) || {}, w = whole(q.with);
    return { n: l.n, section: sectionOf(q.section), kind: KINDS.includes(q.kind as LineKind) ? (q.kind as LineKind) : 'keep' as const, spoiler: q.spoiler === true, with: has.has(w) && w < l.n ? w : 0 };
  });
  const points = a.thoughts.map(t => {
    const p = said.get(t.id) || {};
    const sure = Math.round(num(p.sure, 0, 100, 0)), of = nums(p.lines, 40).filter(n => has.has(n)).sort((q, r) => q - r);
    const missing = !of.length || sure < SURE;
    return { id: t.id, section: t.section && sectionOf(t.section) !== 'other' ? sectionOf(t.section) : sectionOf(p.section), side: (['good', 'bad'].includes(String(p.side)) ? p.side : 'neutral') as 'good', lines: missing ? [] : of, sure: missing ? 0 : sure, why: str(p.why, 140), tip: str(p.tip, 180), missing };
  });
  const ids = a.thoughts.map(t => t.id);
  const order = nums(x.order, 80).filter(i => ids.includes(i));
  const full = order.length === ids.length ? order : ids;
  const hook = whole(x.hook), h = lines.find(l => l.n === hook);
  return { message: str(x.message, 300), lines, points, hook: h && !h.spoiler && h.kind === 'keep' && h.section !== 'verdict' ? hook : 0, order: full, orderWhy: full.join() === ids.join() ? '' : str(x.orderWhy, 200) };
}

const LITTLE = new Set('the and for are was were with that this film movie padam very really have has had not but you your from they their romba oru indha antha'.split(' '));
const words = (t: string) => new Set(t.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 2 && !LITTLE.has(w)));
/** Without an AI: a thought belongs to the lines that share its words. Another language isn't understood, and it says so. */
export function plainReview(a: ReviewAsk): Review {
  const own = a.lines.map(l => ({ n: l.n, w: words(l.text) }));
  return {
    message: '', hook: 0, order: a.thoughts.map(t => t.id), orderWhy: '',
    lines: a.lines.map((l, i) => ({ n: l.n, section: 'other', kind: a.lines[i + 1] && saidAgain(l.text, a.lines[i + 1].text) ? 'repeat' : 'keep', spoiler: false, with: 0 })),
    points: a.thoughts.map(t => {
      const w = words(t.text);
      const hits = own.map(l => ({ n: l.n, k: [...w].filter(q => l.w.has(q)).length })).filter(h => h.k >= Math.min(2, w.size) && h.k > 0).sort((p, q) => q.k - p.k).slice(0, 3);
      const missing = !hits.length;
      return { id: t.id, section: sectionOf(t.section), side: 'neutral' as const, lines: hits.map(h => h.n).sort((p, q) => p - q), sure: missing ? 0 : Math.min(90, Math.round((hits[0].k / w.size) * 100)), why: missing ? 'No line uses the same words (matched without an AI)' : 'The same words are said here', tip: '', missing };
    }),
  };
}

/* ───────────── the chat that edits the timeline ───────────── */

export interface ChatAsk {
  say: string; title: string; total: number; limit: number;
  history: Array<{ who: 'you' | 'editor'; text: string }>;
  /** everything that is said; at = seconds in the video now, -1 = cut out */ lines: Array<{ n: number; text: string; secs: number; at: number; section: string; must: boolean; /** what is seen over it */ over: string }>;
  blocks: Array<{ id: string; kind: string; label: string; at: number; secs: number; now: string }>;
  tops: Array<{ id: string; kind: string; label: string; at: number; secs: number; volume: number }>;
  visuals: Array<{ v: number; label: string; what: string }>;
  music: { name: string; volume: number } | null; moods: string[];
  thoughts: Thought[]; how: string;
}
export type ChatDo = 'cut' | 'keep' | 'move' | 'show' | 'face' | 'text' | 'untext' | 'volume' | 'transition' | 'look' | 'camera' | 'length' | 'remove' | 'place' | 'music' | 'swap' | 'add' | 'title' | 'erase' | 'fit';
export interface ChatOp {
  do: ChatDo;
  /** lines of the talk */ lines: number[];
  /** a block (its id), or 'all' */ on: string;
  /** visual to show */ v: number;
  /** a line or block it goes after ('' / 0 = the start) */ after: number;
  value: string; amount: number; why: string; /** 0–100 */ sure: number;
}
export interface ChatAnswer { say: string; ops: ChatOp[] }
const DOES: ChatDo[] = ['cut', 'keep', 'move', 'show', 'face', 'text', 'untext', 'volume', 'transition', 'look', 'camera', 'length', 'remove', 'place', 'music', 'swap', 'add', 'title', 'erase', 'fit'];
export const CHAT_MOVES = ['pushin', 'pullout', 'punch', 'panleft', 'panright', 'none'].filter(m => m === 'none' || MOVES.some(x => x.id === m));

export function readChatAsk(raw: unknown): ChatAsk {
  const x = (raw || {}) as Record<string, unknown>;
  const m = x.music as Record<string, unknown> | null;
  return {
    say: str(x.say, 600), title: str(x.title, 120), total: num(x.total, 0, 3600, 0), limit: num(x.limit, 10, 3600, 90), how: str(x.how, 600),
    history: rows(x.history, 12).map(h => ({ who: h.who === 'editor' ? 'editor' as const : 'you' as const, text: str(h.text, 400) })).filter(h => h.text),
    lines: rows(x.lines, 400).map(l => ({ n: whole(l.n), text: str(l.text, 300), secs: num(l.secs, 0, 300, 0), at: num(l.at, -1, 3600, -1), section: str(l.section, 20), must: l.must === true, over: str(l.over, 60) })).filter(l => l.n && l.text),
    blocks: rows(x.blocks, 200).map(b => ({ id: str(b.id, 60), kind: str(b.kind, 20), label: str(b.label, 80), at: num(b.at, 0, 3600, 0), secs: num(b.secs, 0, 3600, 0), now: str(b.now, 80) })).filter(b => b.id),
    tops: rows(x.tops, 80).map(b => ({ id: str(b.id, 60), kind: str(b.kind, 20), label: str(b.label, 80), at: num(b.at, 0, 3600, 0), secs: num(b.secs, 0, 3600, 0), volume: num(b.volume, 0, 2, 1) })).filter(b => b.id),
    visuals: rows(x.visuals, 90).map(v => ({ v: whole(v.v), label: str(v.label, 90), what: str(v.what, 160) })).filter(v => v.v),
    music: m && typeof m === 'object' ? { name: str(m.name, 80), volume: num(m.volume, 0, 2, 1) } : null,
    moods: (Array.isArray(x.moods) ? x.moods : []).map(q => str(q, 40)).filter(Boolean).slice(0, 12),
    thoughts: rows(x.thoughts, 60).map(t => ({ id: whole(t.id), text: str(t.text, 300), section: str(t.section, 20), must: t.must === true })).filter(t => t.text),
  };
}

export function chatPrompt(a: ChatAsk): string {
  const talk = a.lines.filter(l => l.at >= 0).sort((p, q) => p.at - q.at), gone = a.lines.filter(l => l.at < 0);
  return `You are the editor sitting next to a film reviewer. Their video is on a timeline; they tell you in their own words (English, Tamil, Tanglish or Hindi) what to change. You answer with a short sentence and a list of small operations. The app checks and does them, the creator approves each one first.

Video: ${a.title} · ${a.total.toFixed(0)} s now, at most ${a.limit} s
${a.how ? `Standing instructions: "${a.how}"` : ''}
${a.thoughts.length ? `What the review must say: ${a.thoughts.map(t => `${t.must ? '(must) ' : ''}${t.text}`).join(' | ')}` : ''}

WHAT IS SAID NOW, in playing order:
${talk.map(l => `[${l.n}] ${l.at.toFixed(1)} s, ${l.secs.toFixed(1)} s long${l.section ? `, ${l.section}` : ''}${l.must ? ', MUST STAY' : ''}${l.over ? `, seen: ${l.over}` : ', seen: the creator'} · ${l.text}`).join('\n') || '(nobody talks)'}
${gone.length ? `\nCUT OUT EARLIER (can come back with "keep"):\n${gone.map(l => `[${l.n}] (${l.secs.toFixed(1)} s) ${l.text}`).join('\n')}` : ''}

BLOCKS OF THE MAIN TRACK:
${a.blocks.map(b => `${b.id} | ${b.at.toFixed(1)} s, ${b.secs.toFixed(1)} s | ${b.kind} | ${b.label}${b.now ? ` | ${b.now}` : ''}`).join('\n')}
${a.tops.length ? `\nON TOP (texts, pictures, sounds):\n${a.tops.map(b => `${b.id} | ${b.at.toFixed(1)} s, ${b.secs.toFixed(1)} s | ${b.kind} | ${b.label}${b.kind === 'sound' || b.kind === 'video' ? ` | volume ${Math.round(b.volume * 100)} %` : ''}`).join('\n')}` : ''}
${a.visuals.length ? `\nPICTURES AND TRAILER SHOTS you may show:\n${a.visuals.map(v => `v${v.v}: ${v.label}${v.what ? ` · ${v.what}` : ''}`).join('\n')}` : ''}
Music: ${a.music ? `${a.music.name}, volume ${Math.round(a.music.volume * 100)} %` : 'none'}

OPERATIONS (fields not named are "" or 0 or []):
- cut {lines}: takes these lines out. Never one that MUST STAY.
- keep {lines}: brings cut lines back where they were said.
- move {lines, after}: these lines go right after line number "after" (0 = the start of the talk). Only when the meaning stays the same, and keep lines together that belong together.
- show {lines: [one], v}: that picture is seen while the line is said, the voice goes on. Also for a line you bring back with "keep" (keep first). Pick by what is really in the picture. When no picture shows what they want, take the closest and say so.
- face {lines}: nothing covers the creator during these lines.
- text {lines: [one], value}: a short text on screen (max 6 words, only words that are said or in the thoughts).
- untext {on}: takes that text away.
- volume {on: "music", "voice", or an id from ON TOP, amount}: loudness in percent (100 = as recorded).
- music {value}: a mood, one of: ${a.moods.join(' | ') || 'none'}. Only when they ask for music.
- transition {on: block id, value}: how that block goes over to the next, one of: cut, ${EDITOR_JOINS.join(', ')}. amount = tenths of a second, 3 to 10.
- look {on: block id or "all", value, amount}: colour, one of: ${EDITOR_LOOKS.join(', ')}; amount 10 to 60.
- camera {on: block id, value, amount}: one of: ${CHAT_MOVES.join(', ')}; amount 10 to 60.
- length {on: block id of a picture or shot, amount}: tenths of a second it is shown.
- remove {on: block id}: a picture or clip that isn't the talk.
- swap {on: block id, v}: another picture or shot in the place of that block (not the talk), same length. For "more pictures, fewer trailer shots" swap or remove the shots.
- add {v, on: id of the block it goes after ("" = the very start), amount: tenths of a second, value: short text on it or ""}: a picture or shot of its own. A hook before the introduction is add with on "".
- title {on: block id, value, amount: tenths of a second into the block}: a text on that block, also when nobody talks. A rating only if the creator gave one.
- erase {amount: from, after: to}: cuts that time out of the video, in tenths of a second. "The first 5 seconds" is amount 0, after 50.
- fit {amount: seconds}: the pictures and shots get longer or shorter until the video has this length. Also for more or less pace. The talk isn't touched.
- place {on: block id, value: id of the block it goes after, "" = first}: moves a picture or clip.

Rules: do only what was asked. "Reduce the introduction to 20 seconds" means: add up the seconds of the introduction lines and cut the least needed until it fits. Never write words, opinions or ratings the creator did not say. When the wish can't be done with these operations or it isn't clear, give no operations and say so, or ask, in "say".
why: up to 12 plain words for the creator, without line numbers or ids. sure: 0 to 100.
say: one or two short sentences in simple English, no ids. It is a proposal: "I would …", never "I have done …", and name only what is in ops.

${a.lines.length ? '' : 'Nobody talks in this video: use only operations that need no line. '}They say now${a.history.length ? ` (before: ${a.history.map(h => `${h.who === 'you' ? 'creator' : 'you'}: "${h.text}"`).join('; ')})` : ''}: "${a.say}"

Answer ONLY with JSON: {"say":"","ops":[{"do":"cut","lines":[3],"on":"","v":0,"after":0,"value":"","amount":0,"why":"","sure":80}]}`;
}
export const CHAT_SCHEMA = obj({ say: S, ops: arr(obj({ do: oneOf(DOES), lines: arr(N), on: S, v: N, after: N, value: S, amount: N, why: S, sure: N })) }) as Record<string, unknown>;

/** Only what can really be done on this timeline survives; what couldn't is told. null = not an answer. */
export function readChat(raw: unknown, a: ChatAsk): (ChatAnswer & { refused: string[] }) | null {
  const x = raw as Record<string, unknown> | null;
  if (!x || typeof x !== 'object' || (!str(x.say, 10) && !Array.isArray(x.ops))) return null;
  const line = new Map(a.lines.map(l => [l.n, l])), block = new Map(a.blocks.map(b => [b.id, b])), top = new Map(a.tops.map(b => [b.id, b]));
  const refused: string[] = [], ops: ChatOp[] = [];
  /** one step after the other: a line that is brought back can get a picture in the next step */
  const isIn = new Set(a.lines.filter(l => l.at >= 0).map(l => l.n));
  const NAMES: Record<ChatDo, string> = { cut: 'cutting a sentence', keep: 'bringing a sentence back', move: 'moving a sentence', show: 'showing a picture', face: 'showing your face', text: 'a text', untext: 'taking a text away', volume: 'a loudness', transition: 'a transition', look: 'a colour', camera: 'a camera move', length: 'the length of a picture', remove: 'taking something out', place: 'moving a picture', music: 'music', swap: 'another picture', add: 'adding a picture', title: 'a text', erase: 'cutting a part', fit: 'the length of the video' };
  for (const r of rows(x.ops, 60)) {
    const o: ChatOp = { do: r.do as ChatDo, lines: nums(r.lines, 200).filter(n => line.has(n)), on: str(r.on, 60), v: Math.round(num(typeof r.v === 'string' ? Number(r.v.replace(/^v/, '')) : r.v, 0, 99, 0)), after: whole(r.after), value: str(r.value, 80), amount: num(r.amount, 0, 1000, 0), why: str(r.why, 120), sure: Math.round(num(r.sure, 0, 100, 60)) };
    if (!DOES.includes(o.do)) continue;
    const talk = (now: boolean) => { o.lines = o.lines.filter(n => isIn.has(n) === now); return o.lines.length > 0; };
    let ok = false;
    switch (o.do) {
      case 'cut': {
        const kept = o.lines.filter(n => line.get(n)!.must);
        if (kept.length) refused.push(`Kept “${line.get(kept[0])!.text.slice(0, 60)}”: you marked it as must stay`);
        o.lines = o.lines.filter(n => !kept.includes(n));
        ok = talk(true) && o.lines.length < isIn.size; if (ok) o.lines.forEach(n => isIn.delete(n)); if (!ok && (kept.length || !o.lines.length)) continue; break;
      }
      case 'keep': ok = talk(false); o.lines.forEach(n => isIn.add(n)); if (!ok) continue; break;
      case 'move': ok = talk(true) && !o.lines.includes(o.after) && (o.after === 0 || isIn.has(o.after)); break;
      case 'show': o.lines = o.lines.slice(0, 1); ok = talk(true) && a.visuals.some(v => v.v === o.v); break;
      case 'face': ok = talk(true); break;
      case 'text': o.lines = o.lines.slice(0, 1); o.value = o.value.slice(0, 50); ok = talk(true) && !!o.value; break;
      case 'untext': ok = top.get(o.on)?.kind === 'text'; break;
      case 'volume': o.amount = Math.min(150, o.amount); ok = (o.on === 'music' && !!a.music) || o.on === 'voice' || ['sound', 'video'].includes(top.get(o.on)?.kind || ''); if (o.on === 'music' && !a.music) refused.push('There is no music on this video'); break;
      case 'music': ok = a.moods.includes(o.value); break;
      case 'transition': o.amount = Math.min(10, Math.max(3, o.amount || 4)); ok = block.has(o.on) && (o.value === 'cut' || EDITOR_JOINS.includes(o.value)); break;
      case 'look': o.amount = Math.min(60, Math.max(10, o.amount || 30)); ok = (o.on === 'all' || block.has(o.on)) && EDITOR_LOOKS.includes(o.value); break;
      case 'camera': o.amount = Math.min(60, Math.max(10, o.amount || 30)); ok = block.has(o.on) && CHAT_MOVES.includes(o.value); break;
      case 'length': o.amount = Math.min(150, Math.max(8, o.amount)); ok = !!block.get(o.on) && !['talk', 'title'].includes(block.get(o.on)!.kind); break;
      case 'remove': ok = !!block.get(o.on) && block.get(o.on)!.kind !== 'talk'; break;
      case 'swap': ok = !!block.get(o.on) && !['talk', 'title'].includes(block.get(o.on)!.kind) && a.visuals.some(v => v.v === o.v); break;
      case 'add': o.amount = Math.min(100, Math.max(10, o.amount || 30)); o.value = o.value.slice(0, 50); ok = a.visuals.some(v => v.v === o.v) && (o.on === '' || block.has(o.on)); break;
      case 'title': o.value = o.value.slice(0, 50); o.amount = Math.min(o.amount, (block.get(o.on)?.secs || 0) * 10); ok = block.has(o.on) && !!o.value; break;
      case 'erase': ok = o.after - o.amount >= 1 && o.amount < a.total * 10 && o.after - o.amount < a.total * 10 - 5; break;
      case 'fit': ok = o.amount >= 5 && o.amount <= a.limit; break;
      case 'place': ok = !!block.get(o.on) && block.get(o.on)!.kind !== 'talk' && (o.value === '' || (block.has(o.value) && o.value !== o.on)); break;
    }
    if (ok) ops.push(o); else if (!(o.do === 'volume' && o.on === 'music')) refused.push(`Not possible here, so it is left out: ${NAMES[o.do]}${o.why ? ` (${o.why})` : ''}`);
  }
  return { say: str(x.say, 400), ops, refused: [...new Set(refused)] };
}
