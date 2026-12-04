/**
 * YouTube — the pure parts: a long-form video essay script built from the checked character research, the money
 * facts of a film (Wikipedia's infobox + box-office / rights sentences, TMDB), and the upload kit (titles,
 * description with chapter times, tags, thumbnail lines).
 *
 * Same rule as the research: nothing invented. Each point of the script is tied to a research item and may only use
 * numbers that item has; money figures are quoted from their source with a link.
 */
import { Insight, numbersIn } from './intel.util';
import { sentences } from './characters.util';

// ───────────────────────── the video essay ─────────────────────────

export interface EssayPoint {
  /** the research item it's built on (1-based), or null for your own line */
  item: number | null;
  /** what you say */
  narration: string;
  /** what the slide shows (short) */
  onScreen: string;
  credit: string | null;
  basis: 'fact' | 'analysis' | null;
}
export interface EssayChapter { title: string; points: EssayPoint[] }
export interface Essay {
  key: string;
  builtAt: string;
  lang: string;
  minutes: number;
  title: string;
  hook: string;
  chapters: EssayChapter[];
  question: string;
  outro: string;
  ai: boolean;
  model?: string;
  dropped: number;
  note: string;
}
export interface EssayWho { character: string; name: string; actor: string; film: string; year: string | null; director: string | null; handle: string }

const str = (x: unknown, n: number) => (typeof x === 'string' ? x.replace(/\s*#[\p{L}\p{N}_]+/gu, '').replace(/\s+/g, ' ').trim().slice(0, n) : '');
const credit = (i: Insight) => (i.sourceKind === 'audience' ? 'A viewer’s review (TMDB)' : i.basis === 'analysis' ? `Analysis · based on ${i.outlet}` : `Source: ${i.outlet}`);
/** what a line may mention besides its item: the names and the year */
const known = (w: EssayWho) => [w.character, w.name, w.actor, w.film, w.year || '', w.director || ''].join(' ');

export function ESSAY_PROMPT(w: EssayWho, items: Insight[], lang: string, minutes: number): string {
  const words = Math.round(minutes * 140);
  return [
    `Write a ${minutes}-minute YouTube video essay (about ${words} spoken words) on ${w.character} — "${w.name}" — (played by ${w.actor}) in ${w.film}${w.year ? ` (${w.year})` : ''}${w.director ? `, directed by ${w.director}` : ''}, for a film reviewer who narrates it over slides.`,
    `Language of the narration and on-screen text: ${lang}.`,
    'Build it ONLY from the numbered research items below (each already checked against a real article). Do not add facts, names, numbers, awards or quotes that are not in the item you cite. Analysis items are interpretations — say "you could read this as…", "critics saw…". Never retell the plot scene by scene.',
    'Structure: a hook (2–3 spoken sentences that make people stay — a question or a surprising angle, no new facts), then 4–6 chapters (each a clear idea, e.g. "Inside his mind", "What the camera tells us", "The man behind the myth"), each with 2–4 points; then a question for the comments and a short outro (subscribe / follow — no facts).',
    'Each point: item (the item number it uses), narration (2–4 natural spoken sentences, like talking to a friend who loves cinema; credit the outlet when it is a critic or interview: "As The Hindu put it…"), onScreen (the slide text, under 90 characters).',
    `Reply as JSON only: {"title":"a working title","hook":"","chapters":[{"title":"","points":[{"item":1,"narration":"","onScreen":""}]}],"question":"","outro":""}`,
    '',
    ...items.map((i, k) => `[${k + 1}] (${i.basis}${i.term ? `, ${i.term}` : ''}; ${i.sourceKind === 'audience' ? 'a viewer review' : i.outlet}) ${i.title} — ${i.text}\n    proof: "${i.quote}"`),
  ].join('\n').slice(0, 60000);
}

/** The AI's script → only the points that cite a real item and use only that item's numbers. */
export function readEssay(j: unknown, items: Insight[], w: EssayWho): Omit<Essay, 'key' | 'builtAt' | 'lang' | 'minutes' | 'ai' | 'model' | 'note'> | null {
  const o = (j || {}) as Record<string, unknown>;
  if (!Array.isArray(o.chapters)) return null;
  let dropped = 0;
  const names = known(w);
  const chapters: EssayChapter[] = [];
  const used = new Set<number>();
  for (const c of o.chapters as Array<Record<string, unknown>>) {
    const points: EssayPoint[] = [];
    for (const p of (Array.isArray(c?.points) ? c.points : []) as Array<Record<string, unknown>>) {
      const n = Number(p?.item);
      const it = items[n - 1];
      const narration = str(p?.narration, 900);
      const onScreen = str(p?.onScreen, 120) || it?.title || '';
      if (!it || !narration || used.has(n) || !numbersIn(`${narration} ${onScreen}`, `${it.text} ${it.quote} ${names}`)) { dropped++; continue; }
      used.add(n);
      points.push({ item: n, narration, onScreen, credit: credit(it), basis: it.basis });
    }
    if (points.length) chapters.push({ title: str(c?.title, 60) || 'Chapter', points });
  }
  if (!chapters.length) return null;
  // the hook, question and outro add no facts: only numbers from the names / year
  const free = (x: unknown, n: number, fallback: string) => { const t = str(x, n); return t && numbersIn(t, names) ? t : fallback; };
  return {
    title: free(o.title, 100, `${w.name}: the character nobody fully understood | ${w.film}`),
    hook: free(o.hook, 600, plainHook(w)),
    chapters,
    question: free(o.question, 200, `What do you think — who is ${w.name} really? Tell me in the comments.`),
    outro: free(o.outro, 400, plainOutro(w)),
    dropped,
  };
}

const plainHook = (w: EssayWho) => `Everyone remembers ${w.name} from ${w.film}. But most of us missed what the film was really saying through this character. Let's look closer.`;
const plainOutro = (w: EssayWho) => `That's ${w.name} like you may never have seen before. If you enjoyed this deep dive, subscribe and follow ${w.handle} for more.`;
const GROUP_TITLE: Record<string, string> = { dimensions: 'Reading the character', discoveries: 'What most people missed', audience: 'Over to you' };

/** No AI: the research items themselves, grouped into chapters by section (edit the words in the app). */
export function plainEssay(items: Insight[], w: EssayWho, label: (kind: string) => string): Omit<Essay, 'key' | 'builtAt' | 'lang' | 'minutes' | 'ai' | 'model' | 'note'> {
  const bySection = new Map<string, number[]>();
  items.forEach((i, k) => { if (i.group !== 'audience') bySection.set(i.kind, [...(bySection.get(i.kind) || []), k]); });
  const chapters: EssayChapter[] = [...bySection.entries()].slice(0, 7).map(([kind, ks]) => ({
    title: label(kind) || GROUP_TITLE[items[ks[0]].group],
    points: ks.slice(0, 3).map(k => ({ item: k + 1, narration: items[k].text, onScreen: items[k].title, credit: credit(items[k]), basis: items[k].basis })),
  }));
  const ask = items.find(i => i.kind === 'ask');
  return { title: `${w.name}: a deep dive | ${w.film}`, hook: plainHook(w), chapters, question: ask?.text || `Who is ${w.name} really? Tell me in the comments.`, outro: plainOutro(w), dropped: 0 };
}

/** Spoken seconds for a line (about 2.4 words a second, a little breathing room). */
export const speakSeconds = (t: string, min = 4, max = 45) => Math.max(min, Math.min(max, Math.round(((t || '').trim().split(/\s+/).filter(Boolean).length / 2.4 + 1.2) * 10) / 10));

/** "0:00 Intro\n0:42 Inside his mind…" — YouTube makes chapters from these (the first must be 0:00, each ≥ 10 s). */
export function chapterTimes(parts: Array<{ title: string; seconds: number }>): string {
  const fmt = (s: number) => { const m = Math.floor(s / 60); const r = Math.floor(s % 60); return `${m}:${String(r).padStart(2, '0')}`; };
  let t = 0;
  const out: string[] = [];
  for (const p of parts) {
    if (!out.length || p.seconds >= 10 || t === 0) out.push(`${fmt(t)} ${p.title}`);
    t += p.seconds;
  }
  return out.join('\n');
}

// ───────────────────────── the money ─────────────────────────

export interface MoneyFact {
  label: 'Budget' | 'Box office' | 'Collections' | 'Rights & deals' | 'Records' | 'TMDB';
  text: string;
  source: string;
  url: string;
}

/** Wikipedia infobox text → plain words: no references, templates unwrapped (₹ / US$), links as their text. */
export function cleanWikiValue(v: string): string {
  let t = (v || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*\/>/gi, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/\{\{\s*(?:efn|sfn|refn|citation needed|cn|r|nbsp|clarify|when|dubious|better source)[^{}]*\}\}/gi, '')
    .replace(/<br\s*\/?>/gi, '; ');
  // {{INR|125 crore}} / {{₹|125|crore}} / {{US$|10 million}} → ₹125 crore / US$10 million
  t = t.replace(/\{\{\s*(INR|₹|Indian Rupee|US\$|USD|\$)\s*\|([^{}]*)\}\}/gi, (_, cur: string, rest: string) => `${/inr|₹|rupee/i.test(cur) ? '₹' : 'US$'}${rest.split('|').filter(x => !/=/.test(x)).join(' ').trim()}`);
  // {{nowrap|x}} / {{small|x}} / {{plainlist|…}} → x
  for (let i = 0; i < 4; i++) t = t.replace(/\{\{\s*(?:nowrap|small|plainlist|ubl|unbulleted list|hlist|nobr|abbr|lang|tooltip)\s*\|([^{}]*)\}\}/gi, (_, x: string) => x.split('|').filter(y => !/=/.test(y)).join('; '));
  t = t.replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/^\s*\*\s*/gm, '').replace(/\s*\n\s*\*?\s*/g, '; ')
    .replace(/\s+/g, ' ').replace(/(;\s*)+/g, '; ').replace(/^[;\s]+|[;\s]+$/g, '');
  return t.trim();
}
/** budget / gross from the infobox wikitext */
export function infoboxMoney(wikitext: string): { budget: string | null; gross: string | null } {
  const field = (name: string) => {
    const m = (wikitext || '').match(new RegExp(`\\|\\s*${name}\\s*=([\\s\\S]*?)(?=\\n\\s*\\||\\n\\}\\})`, 'i'));
    const v = m ? cleanWikiValue(m[1]) : '';
    return v && /\d/.test(v) ? v.slice(0, 200) : null;
  };
  return { budget: field('budget'), gross: field('gross') };
}

/** money, not views: a currency, or crore / lakh, or million / billion next to a currency */
const MONEY_RE = /(₹|rs\.?\s?\d|inr|us\$|\$\s?\d|crores?|lakhs?)/i;
const MONEY = { test: (s: string) => MONEY_RE.test(s) && !/(views|likes|subscribers|followers|streams|impressions)/i.test(s.replace(/\(US\$[^)]*\)/g, '')) || (/(million|billion)/i.test(s) && /\$|₹|usd|dollar|rupee/i.test(s) && !/(views|likes)/i.test(s)) };
const RIGHTS = /\b(rights|satellite|streaming|digital|ott|acquired|sold|deal|distribut\w*|pre-release business|theatrical business)\b/i;
const RECORD = /\b(highest|record|fastest|biggest|first .* to|top-grossing|all-time|surpass\w*|crossed)\b/i;
/** sentences with money from the film's box-office / release / production sections, sorted into kinds */
export function moneySentences(text: string, section: 'boxoffice' | 'release' | 'production'): Array<{ label: MoneyFact['label']; text: string }> {
  return sentences(text).filter(s => MONEY.test(s) && s.length < 420).map(s => ({
    label: section === 'production' ? 'Budget' as const : RIGHTS.test(s) && section === 'release' ? 'Rights & deals' as const : RECORD.test(s) ? 'Records' as const : 'Collections' as const,
    text: s,
  })).slice(0, 14);
}

// ───────────────────────── the upload kit ─────────────────────────

export interface YoutubeKit { titles: string[]; description: string; tags: string[]; hashtags: string[]; thumbnails: string[]; pinned: string; ai: boolean; model?: string }

export function KIT_PROMPT(w: EssayWho, chapters: string[], ideas: string[], lang: string): string {
  return [
    `You are a YouTube strategist for a Tamil film channel. The video: a deep-dive essay on ${w.character} ("${w.name}", played by ${w.actor}) in ${w.film}${w.year ? ` (${w.year})` : ''}${w.director ? `, directed by ${w.director}` : ''}.`,
    `Chapters: ${chapters.join(' · ')}`,
    `Its strongest ideas: ${ideas.join(' · ')}`,
    `Write in ${lang} (titles may mix English with it, as Tamil YouTube does).`,
    'Give: titles (8 options, under 70 characters, curiosity without clickbait lies — no claims the video does not make), description (2 short paragraphs that make people watch; no timestamps, links or hashtags — the app adds those), tags (15–25 search phrases people type, film / actor / character / director / "explained" / "analysis"), hashtags (3–5), thumbnails (5 options of 2–4 BIG words for the thumbnail), pinned (a comment to pin: a question that starts a debate).',
    'Never state numbers, box-office figures, awards or facts that are not in the chapters or ideas above.',
    'Reply as JSON only: {"titles":[""],"description":"","tags":[""],"hashtags":[""],"thumbnails":[""],"pinned":""}',
  ].join('\n');
}

/** The AI's kit, cleaned and kept within YouTube's limits (tags ≤ 500 characters in all). */
export function readKit(j: unknown, w: EssayWho, allowed: string): Omit<YoutubeKit, 'ai' | 'model'> | null {
  const o = (j || {}) as Record<string, unknown>;
  const list = (x: unknown, n: number, len: number) => (Array.isArray(x) ? x.map(v => str(v, len)).filter(Boolean).slice(0, n) : []);
  // a title / line may only carry numbers the video has (the names, the year, the chapters / ideas)
  const ok = (t: string) => numbersIn(t, `${known(w)} ${allowed}`);
  const titles = list(o.titles, 10, 100).filter(ok);
  if (!titles.length) return null;
  let tags = list(o.tags, 30, 60).map(t => t.replace(/[<>,]/g, '')).filter(Boolean);
  while (tags.join(',').length > 480) tags = tags.slice(0, -1);
  return {
    titles,
    description: str(o.description, 1500) && ok(str(o.description, 1500)) ? String(o.description).trim().slice(0, 1500) : plainKit(w).description,
    tags: [...new Set(tags)],
    hashtags: list(o.hashtags, 5, 40).map(h => `#${h.replace(/^#/, '').replace(/\s+/g, '')}`),
    thumbnails: list(o.thumbnails, 6, 40).filter(ok),
    pinned: str(o.pinned, 300) || plainKit(w).pinned,
  };
}

const tagOf = (s: string) => s.normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
export function plainKit(w: EssayWho): Omit<YoutubeKit, 'ai' | 'model'> {
  return {
    titles: [`${w.name} Explained | ${w.film} Character Deep Dive`, `The ${w.name} nobody noticed | ${w.film}${w.year ? ` (${w.year})` : ''}`, `Why ${w.name} works — ${w.film} analysis`],
    description: `A deep dive into ${w.name} (${w.actor}) in ${w.film}${w.director ? ` by ${w.director}` : ''}: the psychology, the craft, the symbolism and what most viewers missed — built from reviews and interviews, credited on screen.`,
    tags: [w.film, w.name, w.character, w.actor, w.director || '', `${w.film} explained`, `${w.name} character analysis`, `${w.film} review`, 'tamil cinema analysis', 'character breakdown'].filter(Boolean),
    hashtags: [`#${tagOf(w.film)}`, `#${tagOf(w.name)}`, `#${tagOf(w.actor)}`, '#CharacterAnalysis'],
    thumbnails: [`WHO IS ${w.name.toUpperCase()}?`, 'YOU MISSED THIS', 'THE REAL STORY'],
    pinned: `Who is ${w.name} to you — hero, villain or something else? 👇`,
  };
}

/** The full description: yours + chapter times + sources + credits (what the app always adds). */
export function fullDescription(desc: string, times: string, outlets: string[], w: EssayWho, hashtags: string[]): string {
  return [
    desc.trim(),
    '',
    times ? `Chapters\n${times}` : '',
    '',
    outlets.length ? `Sources (credited on screen): ${[...new Set(outlets)].join(', ')}` : '',
    `Film: ${w.film}${w.year ? ` (${w.year})` : ''}${w.director ? ` · Director: ${w.director}` : ''} · ${w.actor} as ${w.character}`,
    'Stills and clips belong to their owners; used for commentary and review.',
    `Follow ${w.handle} on Instagram for daily character deep-dives.`,
    '',
    hashtags.join(' '),
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n').trim().slice(0, 4900);
}
