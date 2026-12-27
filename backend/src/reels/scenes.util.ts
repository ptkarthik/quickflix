/**
 * The whole trailer, studied before anything is cut from it: every scene between two shot changes, and what is seen in it.
 * And your review next to what the critics wrote. Prompts, and reading the answers.
 */
const str = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const rows = (v: unknown, n: number) => (Array.isArray(v) ? v : []).slice(0, n).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');
const obj = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const arr = (items: unknown) => ({ type: 'array', items });
const S = { type: 'string' }, N = { type: 'integer' }, B = { type: 'boolean' };
const r2 = (n: number) => Math.round(n * 100) / 100;

export interface Cut { start: number; end: number }
export interface Scene extends Cut { /** what is seen, '' = nobody looked yet */ what: string; /** the feeling, one or two words */ mood: string; /** where the main person is across the picture, 0–1 */ x: number; /** words, a logo or credits on it */ card: boolean; /** gives the film away */ spoiler: boolean }

/** From one shot change to the next, without the black parts. A long take is offered in parts of up to 4 s; blinks under 0.7 s are left out. */
export function scenesOf(duration: number, cuts: number[], black: Array<[number, number]> = [], most = 90): Cut[] {
  const at = [0, ...cuts.filter(c => c > 0.2 && c < duration - 0.2).sort((a, b) => a - b), duration];
  let list: Cut[] = at.slice(1).map((end, i) => ({ start: at[i], end }));
  // nothing was found to cut at (a slow trailer, or an old file): a scene every 3 s
  if (list.length < 3 && duration > 12) list = Array.from({ length: Math.floor(duration / 3) }, (_, i) => ({ start: i * 3, end: Math.min(duration, i * 3 + 3) }));
  for (const [a, b] of black) list = list.flatMap(s => (b <= s.start || a >= s.end ? [s] : [{ start: s.start, end: Math.min(s.end, a) }, { start: Math.max(s.start, b), end: s.end }]));
  const out = list.flatMap(s => {
    // a hair inside, so no frame of its neighbours flashes up
    const a = s.start + 0.06, b = s.end - 0.08, n = Math.max(1, Math.ceil((b - a) / 4.5));
    return b - a < 0.7 ? [] : Array.from({ length: n }, (_, i) => ({ start: r2(a + ((b - a) * i) / n), end: r2(a + ((b - a) * (i + 1)) / n) }));
  });
  if (out.length <= most) return out;
  // too many to look at: the longest ones, still in order
  const keep = new Set([...out].sort((p, q) => q.end - q.start - (p.end - p.start)).slice(0, most));
  return out.filter(s => keep.has(s));
}

export function scenesPrompt(film: string, n: number): string {
  return `You are a film editor going through the trailer of "${film}" before cutting a review video. The ${n} pictures are one frame of each scene, in order, named "Scene 1" and so on.

For EVERY scene give:
- what: what is really in the picture, 5 to 14 words: who (man, woman, child, both, a crowd; young or old; what they wear), what they do, and where. Only what you see. Never guess a name.
- mood: the feeling in one or two words (tender, tense, funny, sad, grand, scary, warm …).
- x: where the main person or thing is across the picture, 0 (left edge) to 100 (right edge).
- card: true when big words, a title, a date, credits, a review quote or a logo are on it, or it is black or a blur.
- spoiler: true only when it plainly gives away a death, a killer or how the film ends.

Answer ONLY with JSON: {"scenes":[{"s":1,"what":"","mood":"","x":50,"card":false,"spoiler":false}]}`;
}
export const SCENES_SCHEMA = obj({ scenes: arr(obj({ s: N, what: S, mood: S, x: N, card: B, spoiler: B })) }) as Record<string, unknown>;
/** null = not an answer: at least half of the scenes have to be described. */
export function readScenes(raw: unknown, cuts: Cut[]): Scene[] | null {
  const x = raw as Record<string, unknown> | null;
  if (!x || typeof x !== 'object') return null;
  const by = new Map(rows(x.scenes, 200).map(s => [Math.round(num(s.s, 0, 999, 0)), s]));
  const out = cuts.map((c, i): Scene => { const s = by.get(i + 1) || {}; return { ...c, what: str(s.what, 140), mood: str(s.mood, 30), x: num(s.x, 0, 100, 50) / 100, card: s.card === true, spoiler: s.spoiler === true }; });
  return out.filter(s => s.what).length * 2 >= cuts.length ? out : null;
}

/* ───────────── your review next to the critics' ───────────── */

export interface CompareAsk { title: string; lines: Array<{ n: number; text: string }>; thoughts: string[]; critics: Array<{ by: string; text: string; rating: string }> }
export interface Compared {
  /** you say the same */ agree: Array<{ topic: string; lines: number[]; they: string }>;
  /** you see it differently */ differ: Array<{ topic: string; lines: number[]; you: string; they: string }>;
  /** they talk about it, you don't */ missed: Array<{ topic: string; they: string; ask: string }>;
  /** most of them, in one sentence */ gist: string;
}
export function readCompareAsk(raw: unknown): CompareAsk {
  const x = (raw || {}) as Record<string, unknown>;
  return {
    title: str(x.title, 120),
    lines: rows(x.lines, 400).map(l => ({ n: Math.round(num(l.n, 0, 999, 0)), text: str(l.text, 400) })).filter(l => l.n && l.text),
    thoughts: (Array.isArray(x.thoughts) ? x.thoughts : []).map(t => str(t, 400)).filter(Boolean).slice(0, 40),
    critics: rows(x.critics, 30).map(c => ({ by: str(c.by, 60), text: str(c.text, 400), rating: str(c.rating, 12) })).filter(c => c.text),
  };
}
export function comparePrompt(a: CompareAsk): string {
  return `A creator reviewed the film "${a.title}" on video. Compare what they say with what critics wrote online. The creator's opinion is theirs: never correct it.

THE CREATOR SAYS (speech recognition, often Tamil or Hindi in English letters, words can be wrong: work out what is meant):
${a.lines.map(l => `[${l.n}] ${l.text}`).join('\n') || '(nothing)'}
${a.thoughts.length ? `\nTHEIR NOTES:\n${a.thoughts.map(t => `- ${t}`).join('\n')}` : ''}

CRITICS:
${a.critics.map((c, i) => `${i + 1}. ${c.rating ? `(${c.rating}) ` : ''}${c.text}`).join('\n')}

Give, in simple English:
- agree: points both make. topic (1 to 3 words: acting, second half, music …), lines: the numbers of the creator's lines, they: what the critics say in your own words, up to 14 words.
- differ: the same point seen differently. you: what the creator says, they: what the critics say.
- missed: points at least one critic makes that the creator does not mention. ask: a short question the creator could answer on camera in their own words ("Did the second half feel slow to you?"). At most 5, the most useful first.
- gist: what most critics think, one sentence, up to 20 words.
Only what is really in the texts above. An empty list is a good answer. Never copy a critic's sentence.

Answer ONLY with JSON: {"agree":[{"topic":"","lines":[1],"they":""}],"differ":[{"topic":"","lines":[1],"you":"","they":""}],"missed":[{"topic":"","they":"","ask":""}],"gist":""}`;
}
export const COMPARE_SCHEMA = obj({
  agree: arr(obj({ topic: S, lines: arr(N), they: S })), differ: arr(obj({ topic: S, lines: arr(N), you: S, they: S })), missed: arr(obj({ topic: S, they: S, ask: S })), gist: S,
}) as Record<string, unknown>;
export function readCompared(raw: unknown, a: CompareAsk): Compared | null {
  const x = raw as Record<string, unknown> | null;
  if (!x || typeof x !== 'object' || !(Array.isArray(x.agree) || Array.isArray(x.missed))) return null;
  const has = new Set(a.lines.map(l => l.n));
  const of = (v: unknown) => (Array.isArray(v) ? v : []).map(Number).filter(n => has.has(n)).slice(0, 12);
  // saying the same, or something else, needs a line that says it
  return {
    agree: rows(x.agree, 12).map(p => ({ topic: str(p.topic, 40), lines: of(p.lines), they: str(p.they, 160) })).filter(p => p.topic && p.they && p.lines.length),
    differ: rows(x.differ, 8).map(p => ({ topic: str(p.topic, 40), lines: of(p.lines), you: str(p.you, 160), they: str(p.they, 160) })).filter(p => p.topic && p.they && p.lines.length),
    missed: rows(x.missed, 5).map(p => ({ topic: str(p.topic, 40), they: str(p.they, 160), ask: str(p.ask, 160) })).filter(p => p.topic && (p.they || p.ask)),
    gist: str(x.gist, 220),
  };
}
