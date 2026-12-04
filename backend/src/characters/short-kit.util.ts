/**
 * YouTube Shorts from your posts — the pure parts: every sentence of the post (caption + slide text) is checked
 * against the facts the post was built from, and the YouTube title + description are written from the post itself
 * (summary, sources & credits, where to watch, hashtags, follow line). Nothing new is added: a number or date that
 * isn't in the facts is flagged "check", the summary may only use what the post already says.
 */
import { numbersIn } from './intel.util';
import { sentences } from './characters.util';

export interface ShortFact { text: string; source: string; url?: string | null }
export interface ShortFilm { title?: string | null; year?: string | null; director?: string | null; actor?: string | null; character?: string | null }
export interface ShortInput {
  kind: string;
  caption: string;
  slideTexts: string[];
  /** what the post is built on: verified release data, research items, headlines, Wikidata… */
  facts: ShortFact[];
  /** only when it's verified (a confirmed platform / date) */
  whereToWatch?: string | null;
  film?: ShortFilm | null;
  handle: string;
  hashtags?: string[];
}
export interface SentenceCheck { text: string; verdict: 'backed' | 'opinion' | 'check'; source?: string | null; why?: string }
export interface ShortKit { title: string; description: string; checks: SentenceCheck[]; ai: boolean; model?: string }

const known = (i: ShortInput) => [i.film?.title, i.film?.year, i.film?.director, i.film?.actor, i.film?.character, i.handle, i.whereToWatch].filter(Boolean).join(' ');
const factText = (i: ShortInput) => i.facts.map(f => f.text).join(' \n ');
const str = (x: unknown, n: number) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, n) : '');

/** The post's statements: caption lines and slide text, as sentences — not hashtags, follows, calls to comment or source lines. */
export function postSentences(caption: string, slideTexts: string[]): string[] {
  const lines = [...(caption || '').split('\n'), ...slideTexts.flatMap(t => (t || '').split('\n'))]
    .map(l => l.replace(/^[\s•\-–*]+/, '').trim())
    .filter(l => l && !/^#/.test(l) && !/^(follow|comment|tag|share|save|swipe|sources?:|credit|via|link in bio|⚠️?\s*spoilers?)/i.test(l.replace(/^\P{L}+/u, '')));
  const out: string[] = [];
  for (const l of lines) for (const s of sentences(l.length > 8 ? l : `${l}.`)) {
    const t = s.replace(/\s*#[\p{L}\p{N}_]+/gu, '').trim();
    if (t.replace(/[^\p{L}\p{N}]/gu, '').length >= 12 && !out.some(o => o.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out.slice(0, 30);
}

const hasFigure = (s: string) => /\d/.test(s);
/** No AI: a sentence with a number / date the facts don't have → check; with figures that are there → backed; the rest → opinion / wording. */
export function plainChecks(list: string[], i: ShortInput): SentenceCheck[] {
  const facts = `${factText(i)} ${known(i)}`;
  return list.map(text => {
    if (!numbersIn(text, facts)) return { text, verdict: 'check', why: 'a number or date that isn’t in the sources' };
    if (hasFigure(text)) {
      const f = i.facts.find(x => numbersIn(text.replace(/\D+/g, ' '), `${x.text} ${known(i)}`) && /\d/.test(x.text));
      return { text, verdict: 'backed', source: f?.source || null };
    }
    return { text, verdict: 'opinion', why: 'no figures — read it once yourself' };
  });
}

export function SHORT_PROMPT(i: ShortInput, list: string[]): string {
  return [
    `You check a film post before it goes to YouTube as a Short, and write its YouTube title and summary. Post kind: ${i.kind}.${i.film?.title ? ` Film: ${i.film.title}${i.film.year ? ` (${i.film.year})` : ''}.` : ''}`,
    'For each numbered SENTENCE of the post, say whether the numbered FACTS support it: "supported" (a fact states it — give the fact number), "opinion" (a view, a question, a feeling — nothing to verify), or "unsupported" (it states something specific that no fact says). Be strict: names, dates, numbers, platforms, rankings and quotes must be in a fact.',
    'Then write: title (a YouTube Shorts title under 80 characters, from the post — no #Shorts, no new facts) and summary (2–3 sentences saying what the Short shows, only from the post\'s own sentences — no new facts, names or numbers).',
    'Reply as JSON only: {"checks":[{"n":1,"verdict":"supported","fact":2}],"title":"","summary":""}',
    '',
    'FACTS:',
    ...i.facts.map((f, k) => `[${k + 1}] ${f.text} (${f.source})`),
    i.whereToWatch ? `[W] Where to watch (verified): ${i.whereToWatch}` : '',
    '',
    'SENTENCES:',
    ...list.map((s, k) => `${k + 1}. ${s}`),
  ].filter(l => l !== undefined).join('\n').slice(0, 30000);
}

/** The AI's verdicts, double-checked: "supported" needs a real fact and that fact's numbers; a figure not in the facts is always "check". */
export function readShort(j: unknown, list: string[], i: ShortInput): { checks: SentenceCheck[]; title: string; summary: string } | null {
  const o = (j || {}) as { checks?: unknown; title?: unknown; summary?: unknown };
  if (!Array.isArray(o.checks)) return null;
  const facts = `${factText(i)} ${known(i)}`;
  const byN = new Map<number, { verdict?: unknown; fact?: unknown }>();
  for (const c of o.checks as Array<{ n?: unknown; verdict?: unknown; fact?: unknown }>) byN.set(Number(c?.n), c);
  const checks = list.map((text, k): SentenceCheck => {
    const c = byN.get(k + 1);
    const f = i.facts[Number(c?.fact) - 1];
    if (!numbersIn(text, facts)) return { text, verdict: 'check', why: 'a number or date that isn’t in the sources' };
    if (c?.verdict === 'supported' && f && numbersIn(text, `${f.text} ${known(i)}`)) return { text, verdict: 'backed', source: f.source };
    if (c?.verdict === 'supported' && !f && i.whereToWatch && numbersIn(text, `${i.whereToWatch} ${known(i)}`)) return { text, verdict: 'backed', source: 'verified where-to-watch' };
    if (c?.verdict === 'opinion') return { text, verdict: 'opinion' };
    return { text, verdict: 'check', why: c?.verdict === 'unsupported' ? 'no source says this' : 'couldn’t be matched to a source' };
  });
  const own = `${list.join(' ')} ${facts}`;
  const title = str(o.title, 90);
  const summary = str(o.summary, 500);
  return { checks, title: title && numbersIn(title, own) ? title : '', summary: summary && numbersIn(summary, own) ? summary : '' };
}

const tag = (s: string) => `#${s.normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '')}`;
/** The YouTube description: summary · sources & credits · where to watch · hashtags & follow line. */
export function shortDescription(i: ShortInput, summary: string): string {
  const sources = [...new Map(i.facts.filter(f => f.source).map(f => [f.source, f])).values()];
  const film = i.film?.title ? `${i.film.title}${i.film.year ? ` (${i.film.year})` : ''}${i.film.director ? ` · Directed by ${i.film.director}` : ''}${i.film.actor ? ` · ${i.film.actor}${i.film.character ? ` as ${i.film.character}` : ''}` : ''}` : '';
  const tags = [...new Set(['#Shorts', ...(i.hashtags || []), ...(i.film?.title ? [tag(i.film.title)] : []), ...(i.film?.actor ? [tag(i.film.actor)] : []), '#TamilCinema'])].slice(0, 8);
  return [
    summary,
    '',
    sources.length ? 'Sources & credits:' : '',
    ...sources.slice(0, 10).map(f => `• ${f.source}${f.url ? ` — ${f.url}` : ''}`),
    film,
    'Stills and clips belong to their owners; used for commentary.',
    '',
    i.whereToWatch ? `Where to watch: ${i.whereToWatch}` : '',
    '',
    `Follow ${i.handle} on Instagram for more.`,
    tags.join(' '),
  ].filter((l, k, a) => !(l === '' && (k === 0 || a[k - 1] === ''))).join('\n').trim().slice(0, 4900);
}

/** "Title #Shorts", within YouTube's 100 characters. */
export const shortTitle = (t: string) => `${t.replace(/\s*#shorts\b/gi, '').trim().slice(0, 90)} #Shorts`;
