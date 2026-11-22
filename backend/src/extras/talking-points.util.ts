/**
 * Reel talking points: what to say about a title in a talking Reel (up to 3 minutes) — hooks, then timed sections
 * of pointers (not a word-for-word script). Facts come only from real sources (TMDB credits, Wikipedia, critics,
 * ratings); the AI turns them into angles and pointers, and every fact-based pointer keeps its source.
 */

export type PointsLength = 60 | 90 | 180;
/** English, English + Tanglish, or Tamil script */
export type PointsLang = 'en' | 'mix' | 'ta';
export const LENGTHS: PointsLength[] = [60, 90, 180];

export interface Source { label: string; url: string | null }
/** One fact the pointers may use, e.g. { id: 'F3', text: 'Music by Anirudh Ravichander', source } */
export interface Fact { id: string; topic: FactTopic; text: string; source: Source }
export type FactTopic = 'premise' | 'crew' | 'cast' | 'production' | 'music' | 'reception' | 'legacy' | 'awards' | 'ratings' | 'themes' | 'boxoffice';

export interface Point { text: string; source?: Source | null }
export interface PointsSection { id: SectionId; title: string; seconds: number; points: Point[]; /** a sample line in your words (optional) */ say?: string }
export interface Hook { text: string; style: string }
export interface ReelRef { title: string; channel: string; views: number; url: string }

export interface TalkingPoints {
  title: string;
  year: number | null;
  kind: 'movie' | 'tv';
  length: PointsLength;
  lang: PointsLang;
  builtAt: string;
  ai: boolean;
  model?: string;
  message?: string;
  hooks: Hook[];
  sections: PointsSection[];
  /** popular Shorts about this title (YouTube) — real hooks other creators used, for reference */
  reelRefs: ReelRef[];
  /** everything found about the title, with sources — more to talk about than the pointers hold */
  facts: Array<{ topic: FactTopic; text: string; source: Source }>;
  sources: Source[];
  notes: string[];
}

export type SectionId = 'hook' | 'premise' | 'story' | 'performances' | 'characters' | 'craft' | 'trivia' | 'reception' | 'verdict' | 'cta';

/** The order and share of the Reel each part gets (seconds at 3 minutes). Shorter Reels drop the lighter parts. */
const PLAN: Array<{ id: SectionId; title: string; s180: number; s90: number; s60: number }> = [
  { id: 'hook', title: 'Hook (first 3 seconds)', s180: 5, s90: 4, s60: 3 },
  { id: 'premise', title: 'Set-up — what it’s about (no spoilers)', s180: 15, s90: 10, s60: 8 },
  { id: 'story', title: 'Story & screenplay', s180: 25, s90: 14, s60: 10 },
  { id: 'performances', title: 'Performances', s180: 30, s90: 16, s60: 12 },
  { id: 'characters', title: 'Characters to talk about', s180: 25, s90: 12, s60: 0 },
  { id: 'craft', title: 'Direction, music & visuals', s180: 25, s90: 12, s60: 8 },
  { id: 'trivia', title: 'Behind the scenes', s180: 20, s90: 0, s60: 0 },
  { id: 'reception', title: 'What critics & audiences said / legacy', s180: 20, s90: 12, s60: 9 },
  { id: 'verdict', title: 'Verdict & who should watch', s180: 10, s90: 8, s60: 7 },
  { id: 'cta', title: 'Closing / call to action', s180: 5, s90: 2, s60: 3 },
];
export function sectionPlan(length: PointsLength) {
  const k = length === 60 ? 's60' : length === 90 ? 's90' : 's180';
  return PLAN.filter(p => p[k] > 0).map(p => ({ id: p.id, title: p.title, seconds: p[k] }));
}
/** About 2.3 spoken words a second (a relaxed review pace). */
export const wordsFor = (seconds: number) => Math.round(seconds * 2.3);

export const isLength = (v: unknown): v is PointsLength => LENGTHS.includes(Number(v) as PointsLength);
export const readLength = (v: unknown): PointsLength => (isLength(v) ? (Number(v) as PointsLength) : 180);
export const readLang = (v: unknown): PointsLang => (v === 'en' || v === 'ta' ? v : 'mix');

// ───────────────────────── facts ─────────────────────────

export interface Credits {
  directors: string[]; writers: string[]; music: string[]; dop: string[]; editors: string[]; producers: string[];
  cast: Array<{ actor: string; character: string }>;
  runtime: number | null; seasons: number | null; episodes: number | null; network: string | null;
  genres: string[]; keywords: string[]; tagline: string | null; overview: string | null;
}

/** TMDB movie / tv details (with credits or aggregate_credits and keywords) → the credits we talk about. */
export function creditsFrom(j: any, kind: 'movie' | 'tv'): Credits {
  const crew: any[] = (kind === 'tv' ? j?.aggregate_credits?.crew?.flatMap((c: any) => (c.jobs || []).map((x: any) => ({ ...c, job: x.job }))) : j?.credits?.crew) || [];
  const who = (re: RegExp, n = 3) => [...new Set(crew.filter(c => re.test(c.job || '')).map(c => String(c.name)))].slice(0, n);
  const castRaw: any[] = (kind === 'tv' ? j?.aggregate_credits?.cast : j?.credits?.cast) || [];
  const cast = castRaw
    .map(c => ({ actor: String(c.name || ''), character: cleanRole(kind === 'tv' ? ((c.roles || []) as any[]).sort((a, b) => b.episode_count - a.episode_count)[0]?.character : c.character) }))
    .filter(c => c.actor && c.character && !/^(self|himself|herself|narrator|voice)$/i.test(c.character))
    .slice(0, 8);
  const kw: any[] = j?.keywords?.keywords || j?.keywords?.results || [];
  return {
    directors: kind === 'tv' ? ((j?.created_by || []) as any[]).map(c => String(c.name)).slice(0, 3).concat(who(/^Director$/, 2)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 3) : who(/^Director$/),
    writers: who(/^(Screenplay|Writer|Story|Novel|Author|Teleplay)$/),
    music: who(/^(Original Music Composer|Music|Music Director|Composer)$/, 2),
    dop: who(/^Director of Photography$/, 2),
    editors: who(/^Editor$/, 2),
    producers: who(/^Producer$/, 3),
    cast,
    runtime: Number(j?.runtime) || (Array.isArray(j?.episode_run_time) && Number(j.episode_run_time[0])) || null,
    seasons: Number(j?.number_of_seasons) || null,
    episodes: Number(j?.number_of_episodes) || null,
    network: j?.networks?.[0]?.name || null,
    genres: ((j?.genres || []) as any[]).map(g => String(g.name)).filter(Boolean),
    keywords: kw.map(k => String(k.name)).filter(Boolean).slice(0, 12),
    tagline: (j?.tagline || '').trim() || null,
    overview: (j?.overview || '').trim() || null,
  };
}

/** "Don Vito Corleone / Narrator (voice)" → "Don Vito Corleone" */
export function cleanRole(s: unknown): string {
  return String(s || '').split(/\s*\/\s*/)[0].replace(/\s*\((?:voice|uncredited|archive footage)\)\s*/gi, '').trim();
}

const list = (a: string[]) => (a.length <= 1 ? a[0] || '' : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

/** The facts the pointers are built from, each with its source, numbered F1, F2 … */
export function buildFacts(input: {
  title: string; kind: 'movie' | 'tv'; credits: Credits | null; tmdbUrl: string | null;
  wiki: { url: string; sections: Partial<Record<'production' | 'music' | 'reception' | 'legacy' | 'awards' | 'themes' | 'boxoffice', string[]>> } | null;
  critics: Array<{ outlet: string; critic: string | null; line: string; rating: string | null; url: string | null }>;
  ratings: { imdb?: string | null; rt?: string | null; metacritic?: string | null; awards?: string | null };
  overview: string | null;
}): Fact[] {
  const out: Array<Omit<Fact, 'id'>> = [];
  const tmdb: Source = { label: 'TMDB', url: input.tmdbUrl };
  const c = input.credits;
  const overview = (c?.overview || input.overview || '').trim();
  if (overview) out.push({ topic: 'premise', text: overview.slice(0, 600), source: tmdb });
  if (c?.tagline) out.push({ topic: 'premise', text: `Official tagline: “${c.tagline}”`, source: tmdb });
  if (c) {
    if (c.directors.length) out.push({ topic: 'crew', text: `${input.kind === 'tv' ? 'Created / directed by' : 'Directed by'} ${list(c.directors)}`, source: tmdb });
    if (c.writers.length) out.push({ topic: 'crew', text: `Written by ${list(c.writers)}`, source: tmdb });
    if (c.music.length) out.push({ topic: 'music', text: `Music by ${list(c.music)}`, source: tmdb });
    if (c.dop.length) out.push({ topic: 'crew', text: `Cinematography by ${list(c.dop)}`, source: tmdb });
    if (c.editors.length) out.push({ topic: 'crew', text: `Edited by ${list(c.editors)}`, source: tmdb });
    for (const p of c.cast.slice(0, 6)) out.push({ topic: 'cast', text: `${p.actor} plays ${p.character}`, source: tmdb });
    const bits = [c.genres.join(' / '), c.runtime ? `${c.runtime} min${input.kind === 'tv' ? ' an episode' : ''}` : '', c.seasons ? `${c.seasons} season${c.seasons > 1 ? 's' : ''}${c.episodes ? `, ${c.episodes} episodes` : ''}` : '', c.network ? `on ${c.network}` : ''].filter(Boolean);
    if (bits.length) out.push({ topic: 'themes', text: bits.join(' · '), source: tmdb });
    if (c.keywords.length) out.push({ topic: 'themes', text: `Tagged on TMDB: ${c.keywords.slice(0, 8).join(', ')}`, source: tmdb });
  }
  const r = input.ratings;
  const scores = [r.imdb && `IMDb ${r.imdb}`, r.rt && `Rotten Tomatoes ${r.rt}`, r.metacritic && `Metacritic ${r.metacritic}`].filter(Boolean);
  if (scores.length) out.push({ topic: 'ratings', text: scores.join(' · '), source: { label: 'IMDb / OMDb', url: null } });
  if (r.awards && !/^n\/?a$/i.test(r.awards)) out.push({ topic: 'awards', text: r.awards, source: { label: 'OMDb (awards)', url: null } });
  if (input.wiki) {
    const w: Source = { label: 'Wikipedia', url: input.wiki.url };
    const caps: Record<string, number> = { production: 5, music: 2, reception: 4, legacy: 4, awards: 2, themes: 3, boxoffice: 1 };
    for (const [topic, lines] of Object.entries(input.wiki.sections)) {
      for (const s of (lines || []).slice(0, caps[topic] || 2)) out.push({ topic: topic as FactTopic, text: s.slice(0, 400), source: { ...w, url: `${input.wiki.url}#${WIKI_ANCHOR[topic] || ''}`.replace(/#$/, '') } });
    }
  }
  for (const k of input.critics.slice(0, 6)) {
    out.push({ topic: 'reception', text: `${k.critic ? `${k.critic} (${k.outlet})` : k.outlet}: “${k.line.slice(0, 260)}”${k.rating ? ` — ${k.rating}` : ''}`, source: { label: k.outlet, url: k.url } });
  }
  // the same sentence can sit under two headings ("Reception" and "Box office")
  const seen = new Set<string>();
  return out.filter(f => { const k = f.text.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).map((f, i) => ({ id: `F${i + 1}`, ...f }));
}
const WIKI_ANCHOR: Record<string, string> = { production: 'Production', music: 'Music', reception: 'Reception', legacy: 'Legacy', awards: 'Accolades', themes: 'Themes', boxoffice: 'Box_office' };

/** A critic's quote split across sentences ("…pretend to. It's skillful…") is put back together. */
export function joinQuotes(list: string[]): string[] {
  const out: string[] = [];
  let open = '';
  for (const s of list) {
    const cur = open ? `${open} ${s}` : s;
    const quotes = (cur.match(/["“”]/g) || []).length;
    if (quotes % 2 === 1 && cur.length < 600) { open = cur; continue; }
    out.push(cur);
    open = '';
  }
  if (open) out.push(open);
  return out;
}

/** Wikipedia headings → the topics we keep (the plot section is left out: spoilers). */
export const WIKI_TOPICS: Array<{ topic: 'production' | 'music' | 'reception' | 'legacy' | 'awards' | 'themes' | 'boxoffice'; re: RegExp }> = [
  { topic: 'production', re: /^(production|development|pre-?production|casting|filming|principal photography|writing|origins?|background|making)$/i },
  { topic: 'music', re: /^(music|soundtrack|score|songs)$/i },
  { topic: 'reception', re: /^(reception|critical (?:reception|response)|reviews?|response)$/i },
  { topic: 'legacy', re: /^(legacy|influence|cultural (?:impact|influence)|impact|in popular culture|remakes?)$/i },
  { topic: 'awards', re: /^(accolades|awards(?: and nominations)?|awards and honours|honours)$/i },
  { topic: 'themes', re: /^(themes?|analysis|style|themes and (?:analysis|style)|interpretations?)$/i },
  { topic: 'boxoffice', re: /^(box office|commercial (?:performance|response))$/i },
];

// ───────────────────────── AI ─────────────────────────

export function POINTS_PROMPT(p: { title: string; year: number | null; kind: 'movie' | 'tv'; language: string | null; length: PointsLength; lang: PointsLang; facts: Fact[]; refs: ReelRef[] }) {
  const plan = sectionPlan(p.length);
  return `You prepare talking points for a Tamil film reviewer's Instagram Reel. The reviewer records a video talking about one ${p.kind === 'tv' ? 'series' : 'film'} for about ${p.length} seconds. They do NOT read a script — they glance at short pointers and talk in their own words, so every pointer is a quick idea to talk about, not a sentence to recite.

Title: ${p.title}${p.year ? ` (${p.year})` : ''}${p.language ? ` — original language: ${p.language}` : ''}

FACTS you may use (each has an id):
${p.facts.map(f => `[${f.id}] (${f.topic}) ${f.text}`).join('\n')}
${p.refs.length ? `\nTitles of popular Shorts other creators made about it (learn what grabs attention — do NOT copy them):\n${p.refs.slice(0, 8).map(r => `- ${r.title}`).join('\n')}\n` : ''}
Write:
1. "hooks": 8 different opening lines (first 3 seconds, 4-12 words each) that stop the scroll. Use different styles — one each of: question, bold claim, "unpopular opinion", relatable POV, curiosity gap, comparison ("If you liked X…" — ONLY a film named in the facts; if none is named, write a second question instead), fact-shock (only a fact from the list), emotional. Give each its "style".
2. "sections": for each part below, 2-5 pointers. A pointer is 4-16 words — an angle or highlight they can expand on, like "Screenplay = textbook — copied by many films since", "Slow drama, yet you never feel bored". Talk about what makes the title special: story, screenplay, characters and their arcs, performances, direction, music, visuals, themes, legacy. Opinions and angles are welcome; FACTS (names, numbers, awards, box office, quotes, who did what) must come from the list. EVERY pointer that uses a fact MUST list its id(s) in "facts" (e.g. "facts":["F7"]) — pointers with a name or number and no fact id are checked and may be removed. Never invent a fact; never add a number or a name (person, film, award) that isn't in the facts. What critics, audiences or the box office said must cite a reception / ratings / awards / box office fact — if the list has none (a new film), the "reception" part is prompts for the reviewer's own reaction (e.g. "Your take: did the second half hold up?", "How the first-day crowd reacted"), never claims about what others said. No spoilers beyond the first act; for a twist, say "don't spoil the twist" style pointers. ${p.lang === 'ta' ? 'Write the pointers in simple spoken Tamil, in Tamil script (தமிழ்); keep names of people and films as they appear in the facts.' : 'Write only in English letters (no Tamil script).'}
   Also give "say": one sample line for that part in the reviewer's voice (casual, ${p.lang === 'ta' ? 'spoken Tamil in Tamil script, the way a Tamil YouTuber talks — English film words are fine' : p.lang === 'mix' ? 'English with a little Tanglish — Tamil words in English letters, e.g. "padam semma", "climax vera level"' : 'simple spoken English'}), max 25 words.
   Parts (id — title — seconds):
${plan.map(s => `   - ${s.id} — ${s.title} — ${s.seconds}s (~${wordsFor(s.seconds)} spoken words)`).join('\n')}
   For "hook" give the 3 strongest hook ideas as pointers. For "cta" give closing lines (follow / comment your favourite scene / share with a friend).
${p.lang === 'ta' ? 'Hooks: spoken Tamil in Tamil script.' : p.lang === 'mix' ? 'Hooks: mix English and Tanglish.' : 'Hooks: English.'} No hashtags. At most one emoji per hook, none in pointers.

Answer JSON only:
{"hooks":[{"text":"...","style":"question"}],"sections":[{"id":"premise","points":[{"text":"...","facts":["F1"]}],"say":"..."}]}`;
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** hashtags out ("#mafia"), rankings kept ("#1") */
const noTags = (s: string) => s.replace(/#[\p{L}_][\p{L}\p{N}_]*/gu, '').replace(/\s+/g, ' ').trim();

const WORD_NUM: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15', twenty: '20', sixty: '60', hundred: '100' };
/** The numbers a line states: "$12,500" → 12500, "9.2", "three Oscars" → 3, "sixty-page" → 60 (not "3 seconds", which is about the Reel). */
export function numbersIn(s: string): string[] {
  const t = s.replace(/\b(\d+)\s*(?:-|to)?\s*(?:seconds?|secs?|s)\b/gi, ' ');
  const digits = [...t.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map(m => m[0].replace(/,/g, '').replace(/\.0+$/, '')).filter(n => n.length);
  const words = [...t.toLowerCase().matchAll(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|twenty|sixty|hundred)(?=[\s-]+(?:oscars?|academy|awards?|golden|national|nominations?|wins?|baftas?|filmfare|page|million|crore|lakh|years?|days?|months?|films?|sequels?|seasons?|episodes?|times))/g)].map(m => WORD_NUM[m[1]]);
  return [...new Set([...digits, ...words])];
}
/** Names a line mentions (capitalised words, not the first word of a sentence-like line). */
const namesIn = (s: string) => [...s.matchAll(/(?<!^)(?<![.!?]\s)\b[A-Z][\p{L}'’-]{2,}/gu)].map(m => m[0].replace(/['’]s$/, '').toLowerCase());

/** The fact a pointer most likely came from — its numbers and names appear in it. */
export function matchFact(text: string, facts: Fact[]): Fact | null {
  const nums = numbersIn(text);
  const names = namesIn(text);
  let best: { f: Fact; score: number } | null = null;
  for (const f of facts) {
    const fn = new Set(numbersIn(f.text));
    const ft = f.text.toLowerCase();
    const numHits = nums.filter(n => fn.has(n)).length;
    const nameHits = names.filter(n => ft.includes(n)).length;
    const score = numHits * 3 + nameHits;
    if ((numHits > 0 || nameHits >= 2) && (!best || score > best.score)) best = { f, score };
  }
  return best?.f || null;
}
/** A number no source gives (an award count, a budget …) means the AI made it up. Years in the title's own facts are fine. */
export function unsupportedNumber(text: string, facts: Fact[], allowed: string[] = []): boolean {
  const known = new Set([...facts.flatMap(f => numbersIn(f.text)), ...allowed]);
  // small numbers are framing ("#1", "3 reasons", "2 hours") — unless they count awards or money ("3 Oscars", "5 crore")
  const counted = new Set([...text.toLowerCase().matchAll(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:oscars?|academy|awards?|golden|national|nominations?|baftas?|filmfare|million|crore|lakh)/g)].map(m => WORD_NUM[m[1]] || m[1]));
  return numbersIn(text).some(n => !known.has(n) && (Number(n) > 10 || counted.has(n)));
}

/** Words that are capitalised in a line without being names of people or films. */
const COMMON = new Set('tamil hindi telugu malayalam kannada english indian india pov ott netflix prime video amazon disney hotstar jiohotstar zee5 sonyliv aha sun nxt apple youtube imdb tmdb oscar oscars golden globe globes national award awards filmfare unpopular opinion did you know must watch the this that its it what why how who when if your my our we they he she one part chapter season episode series film movie cinema theatre theater fdfs first day show box office mafia don don’t dont pan'.split(' '));

/**
 * A two-word name ("Nenjuku Needhi", "Christopher Nolan") that no source mentions — the AI added it from memory.
 * Sentence-first words are skipped ("Watching Dhanush …" checks only "Dhanush …").
 */
export function unsupportedName(text: string, facts: Fact[], title: string): boolean {
  const known = new Set(`${facts.map(f => f.text).join(' ')} ${title}`.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const words = text.split(/\s+/);
  const cap = (w: string) => /^["“‘(]?[A-Z][\p{L}'’.-]+/u.test(w);
  const bare = (w: string) => w.replace(/^["“‘(]+|["”’),.!?:;]+$/g, '').replace(/['’]s$/, '').toLowerCase();
  for (let i = 1; i < words.length - 1; i++) {
    if (/[.!?:]["”’]?$/.test(words[i - 1])) continue; // a new sentence starts here
    if (!cap(words[i]) || !cap(words[i + 1]) || /[,.!?:;]$/.test(words[i])) continue;
    for (const w of [bare(words[i]), bare(words[i + 1])]) {
      if (w.length >= 3 && !known.has(w) && !COMMON.has(w)) return true;
    }
  }
  return false;
}

/** Claims about how the title was received — they need a reception / ratings / awards / box office source. */
const CLAIM = /\b(critic\w*|review(?:s|ers?|ed)|prais\w*|acclaim\w*|applau\w*|audience\w*|box[- ]office|blockbuster|super[- ]?hit|flop|gross\w*|collection\w*|record[- ]breaking|broke (?:every |many )?records?|award\w*|oscars?|crowds?\s+(?:is|are|was|were|lov\w*|cheer\w*|went)|reactions?\s+(?:is\s+|was\s+)?(?:semma\s+|super\s+|very\s+)?(?:positive|negative|mixed|great|amazing)|everyone\s+(?:is\s+|are\s+)?(?:\w+\s+)?(?:talking|calling|loving|raving|praising))\b/i;
const RECEPTION: FactTopic[] = ['reception', 'legacy', 'ratings', 'awards', 'boxoffice'];
/** The same claims in Tamil: critics, praise, box-office collection, award, record, blockbuster / hit, fans celebrating */
const CLAIM_TA = /விமர்சக|பாராட்ட|வசூல்|விருது|சாதனை|ப்ளாக்பஸ்டர்|பிளாக்பஸ்டர்|சூப்பர் ஹிட்|ரசிகர்கள்\s*(?:கொண்டாட|பாராட்ட)/;
const claims = (t: string) => CLAIM.test(t) || CLAIM_TA.test(t);
const INDIC = /[ऀ-෿]/; // Tamil and other Indian scripts — the lines are in English letters

/** For a new title with no reviews yet: what to say about the reception part — your own reaction. */
export const OWN_TAKE: Point[] = [
  { text: 'Your take: what worked, what didn’t' },
  { text: 'How the first-day crowd / your friends reacted' },
  { text: 'Your rating out of 5 — and the one-line reason' },
];

/**
 * The AI's answer → hooks and sections. A pointer citing a fact keeps that fact's source; one citing an id that
 * doesn't exist, or stating a number / name / reception claim no source gives, is dropped (it may be invented).
 * Returns null when there's too little to use.
 */
export function readPoints(raw: unknown, facts: Fact[], length: PointsLength, allowedNumbers: string[] = [], title = '', lang: PointsLang = 'mix'): { hooks: Hook[]; sections: PointsSection[] } | null {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const byId = new Map(facts.map(f => [f.id, f]));
  const hasReception = facts.some(f => RECEPTION.includes(f.topic));
  /** a line that may be shown: no Indian script, no unsourced number or name, no reception claim without any reception fact */
  // Tamil script is wanted for "ta"; otherwise it means the AI drifted out of English letters
  const safe = (t: string) => (lang === 'ta' || !INDIC.test(t)) && !unsupportedNumber(t, facts, allowedNumbers) && !unsupportedName(t, facts, title) && (hasReception || !claims(t));
  const hooks: Hook[] = (Array.isArray(o.hooks) ? o.hooks : [])
    .map((h: any) => (typeof h === 'string' ? { text: h, style: '' } : { text: str(h?.text, 120), style: str(h?.style, 30) }))
    .map((h: Hook) => ({ text: noTags(h.text), style: h.style.toLowerCase() }))
    .filter((h: Hook) => {
      if (h.text.length < 4 || !safe(h.text)) return false;
      // "If you liked Asuran…" — only a film the sources name
      const liked = h.text.match(/\bif you (?:liked|loved|enjoyed)\s+(.+?)(?:[,?!.…]|\s+(?:then|you|watch|this|—|-)\b|$)/i)?.[1];
      return !liked || facts.some(f => f.text.toLowerCase().includes(liked.toLowerCase().replace(/^the\s+/, '')));
    })
    .slice(0, 10);
  const given = new Map<string, any>((Array.isArray(o.sections) ? o.sections : []).filter((s: any) => s && typeof s.id === 'string').map((s: any) => [s.id, s]));
  const sections: PointsSection[] = sectionPlan(length).map(plan => {
    const s = given.get(plan.id) || {};
    const points: Point[] = [];
    for (const p of Array.isArray(s.points) ? s.points : []) {
      const text = noTags(str(typeof p === 'string' ? p : p?.text, 200));
      if (text.length < 3) continue;
      const ids: string[] = (Array.isArray(p?.facts) ? p.facts : typeof p?.facts === 'string' ? [p.facts] : []).map((x: unknown) => String(x).trim().toUpperCase());
      if (ids.some(id => !byId.has(id))) continue; // cites a fact we never gave it
      if (!safe(text)) continue;
      // the cited fact — or, when the AI forgot to cite, the fact whose names / numbers the pointer uses
      const cited = ids.map(id => byId.get(id)!).filter(Boolean);
      const f = cited[0] || matchFact(text, facts);
      // "critics loved it" must rest on a review / rating / award / box office fact, not on the synopsis
      if (claims(text) && !(cited.length ? cited : f ? [f] : []).some(x => RECEPTION.includes(x.topic))) continue;
      points.push({ text, source: f ? f.source : null });
    }
    const say = noTags(str(s.say, 220));
    const kept = points.slice(0, 6);
    return { ...plan, points: plan.id === 'reception' && !kept.length ? OWN_TAKE : kept, ...(say && safe(say) ? { say } : {}) };
  });
  const filled = sections.filter(s => s.points.length && s.points !== OWN_TAKE).length;
  if (hooks.length < 3 || filled < Math.ceil(sections.length / 2)) return null;
  // Tamil asked for, Tanglish came back (lite models do that) → not accepted; the next model is tried
  if (lang === 'ta') {
    const lines = [...hooks.map(h => h.text), ...sections.flatMap(s => (s.points === OWN_TAKE ? [] : s.points.map(p => p.text)))];
    if (lines.filter(l => INDIC.test(l)).length < lines.length / 2) return null;
  }
  return { hooks, sections };
}

// ───────────────────────── without AI ─────────────────────────

const fact = (facts: Fact[], topic: FactTopic | FactTopic[], n: number) => facts.filter(f => (Array.isArray(topic) ? topic : [topic]).includes(f.topic)).slice(0, n);
const asPoint = (f: Fact): Point => ({ text: f.text, source: f.source });

/** Pointers straight from the facts (when the AI is off or busy) — plain, but every one is true. */
export function plainPoints(p: { title: string; year: number | null; kind: 'movie' | 'tv'; length: PointsLength; credits: Credits | null; facts: Fact[] }): { hooks: Hook[]; sections: PointsSection[] } {
  const c = p.credits;
  const what = p.kind === 'tv' ? 'series' : 'film';
  const lead = c?.cast[0];
  const genre = (c?.genres[0] || '').toLowerCase();
  const director = c?.directors[0];
  const hooks: Hook[] = [
    { text: `Have you watched ${p.title} yet?`, style: 'question' },
    lead && { text: `${lead.actor} as ${lead.character} — that's the reason to watch`, style: 'bold claim' },
    { text: `${p.title} — idha miss panna koodadhu!`, style: 'emotional' },
    director && (p.year && new Date().getFullYear() - p.year >= 5
      ? { text: `${director} made this in ${p.year} — and it still hits hard`, style: 'curiosity gap' }
      : { text: `What ${director} pulled off here — let's talk`, style: 'curiosity gap' }),
    genre && { text: `One of the best ${genre} ${what}s you can watch right now?`, style: 'question' },
    { text: `Unpopular opinion: ${p.title} deserves way more love`, style: 'unpopular opinion' },
    { text: `POV: you just finished ${p.title} and can't stop thinking`, style: 'relatable POV' },
  ].filter((h): h is Hook => !!h);
  const by: Record<SectionId, Point[]> = {
    hook: hooks.slice(0, 3).map(h => ({ text: h.text })),
    premise: fact(p.facts, 'premise', 2).map(asPoint),
    story: [
      ...fact(p.facts, 'crew', 5).filter(f => /^Written by/.test(f.text)).map(asPoint), // the director is in "Direction, music & visuals"
      ...fact(p.facts, 'themes', 2).map(asPoint),
      { text: 'How the screenplay builds up — pace, twists, the slow burn' },
    ],
    performances: [...fact(p.facts, 'cast', 4).map(asPoint), { text: 'The performance that stayed with you most — and why' }],
    characters: [...(c?.cast.slice(0, 4).map(x => ({ text: `${x.character} — what makes this character memorable?` })) || []), { text: 'Which character would you be?' }],
    craft: [...fact(p.facts, ['music', 'crew'], 4).filter(f => !/Written by/.test(f.text)).map(asPoint), { text: 'One scene where the direction / music / visuals stood out' }],
    trivia: fact(p.facts, ['production', 'boxoffice'], 4).map(asPoint),
    reception: p.facts.some(f => RECEPTION.includes(f.topic)) ? [...fact(p.facts, ['ratings', 'awards'], 2), ...fact(p.facts, ['reception', 'legacy'], 4)].map(asPoint) : OWN_TAKE,
    verdict: [{ text: `Who should watch: fans of ${c?.genres.slice(0, 2).join(' & ').toLowerCase() || 'good cinema'}` }, { text: 'Your rating out of 5 and the one-line reason' }, { text: 'Theatre / OTT / weekend watch — where to see it' }],
    cta: [{ text: 'Comment your favourite scene' }, { text: 'Share with the friend who has to watch this' }, { text: 'Follow for more reviews like this' }],
  };
  return { hooks, sections: sectionPlan(p.length).map(s => ({ ...s, points: by[s.id].slice(0, 6) })) };
}

/** As plain text — to copy into notes or a teleprompter app. */
export function pointsText(t: TalkingPoints): string {
  const lines = [`${t.title}${t.year ? ` (${t.year})` : ''} — Reel talking points (~${t.length === 180 ? '3 min' : `${t.length} s`})`, '', 'HOOKS'];
  t.hooks.forEach((h, i) => lines.push(`${i + 1}. ${h.text}`));
  for (const s of t.sections) {
    lines.push('', `${s.title.toUpperCase()} — ~${s.seconds}s`);
    s.points.forEach(p => lines.push(`• ${p.text}`));
    if (s.say) lines.push(`  Say: “${s.say}”`);
  }
  if (t.sources.length) lines.push('', 'SOURCES', ...t.sources.map(s => `- ${s.label}${s.url ? `: ${s.url}` : ''}`));
  return lines.join('\n');
}
