import { apiFetch } from '@/lib/api';

/** Character Spotlight — a film's characters, one character's sources & write-up, and the slides made from it. */

export type CharKind = 'movie' | 'tv';
export interface CharSearchHit { kind: CharKind; id: number; title: string; year: string | null; poster: string | null; language: string | null; overview: string }
export interface CastMember { personId: number; actor: string; character: string; photo: string | null; order: number; episodes?: number }
export interface FilmInfo { kind: CharKind; id: number; title: string; year: string | null; director: string | null; overview: string | null; poster: string | null; backdrop: string | null; language: string | null; genres: string[] }
export interface CriticNote { text: string; quote: string | null; who: string | null; source: string; url: string; about: 'character' | 'performance'; mine?: boolean }
export interface CharacterWriteup {
  intro: string;
  arc: { introduction: string; turningPoint: string; ending: string };
  impact: string;
  actorNote: string;
  praised: string[];
  criticised: string[];
  question: string;
  ai: boolean;
  model?: string;
}
export interface CharacterProfile {
  key: string;
  builtAt: string;
  film: FilmInfo;
  character: string;
  actor: { id: number; name: string; photo: string | null; bio: string | null; knownFor: Array<{ title: string; year: string | null; character: string | null }>; photos: string[] };
  sources: {
    filmArticle: { title: string; url: string } | null;
    wikiBusy?: boolean;
    characterArticle: { title: string; url: string; text: string } | null;
    plot: string[];
    casting: string[];
    legacy: string[];
  };
  critics: CriticNote[];
  writeup: CharacterWriteup;
  images: { stills: string[]; posters: string[]; character?: string[] };
}

async function json<T>(r: Response): Promise<T> {
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { message?: string }).message || `Failed (${r.status})`);
  return j as T;
}
export const charactersApi = {
  search: async (q: string) => json<CharSearchHit[]>(await apiFetch(`/characters/search?q=${encodeURIComponent(q)}`)),
  cast: async (kind: CharKind, id: number) => json<{ film: FilmInfo; cast: CastMember[]; images: { stills: string[]; posters: string[] } }>(await apiFetch(`/characters/${kind}/${id}`)),
  profile: async (body: { kind: CharKind; id: number; personId: number; character: string; refresh?: boolean; rewrite?: boolean; ai?: boolean }) =>
    json<CharacterProfile>(await apiFetch('/characters/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 0)),
  /** today's ready-made spotlights (or another day's) */
  daily: async (date?: string) => json<DailySet>(await apiFetch(`/characters/daily${date ? `?date=${date}` : ''}`)),
  dailyBuild: async (force = false) => json<DailySet>(await apiFetch(`/characters/daily/build${force ? '?force=true' : ''}`, { method: 'POST' }, 0)),
  dailyDecide: async (date: string, i: number, decision: 'accepted' | 'skipped' | null) =>
    json<DailySet>(await apiFetch(`/characters/daily/${date}/${i}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision }) })),
  dailySwap: async (date: string, i: number) => json<DailySet>(await apiFetch(`/characters/daily/${date}/${i}/swap`, { method: 'POST' }, 0)),
};

export interface DailyPick {
  slot: 'new' | 'legend-india' | 'legend-world' | 'series' | 'on-this-day'; label: string; reason: string;
  kind: CharKind; tmdbId: number; title: string; year: number | null; language: string | null; poster: string | null;
  personId: number | null; character: string | null; actor: string | null; photo: string | null; intro?: string;
  status: 'queued' | 'building' | 'ready' | 'failed'; error?: string; decision: 'accepted' | 'skipped' | null;
}
export interface DailySet { date: string; madeAt: string; picks: DailyPick[]; building: boolean }

/** Link to the Characters desk with a film already picked (the "Characters" button on every desk). */
export const charactersHref = (kind: string | null | undefined, tmdbId: number | null | undefined, title?: string) =>
  tmdbId ? `/characters?kind=${kind === 'tv' ? 'tv' : 'movie'}&id=${tmdbId}${title ? `&title=${encodeURIComponent(title)}` : ''}` : `/characters${title ? `?q=${encodeURIComponent(title)}` : ''}`;

// ───────────────────────── slides ─────────────────────────

export type SlideId = 'cover' | 'intro' | 'arc1' | 'arc2' | 'arc3' | 'impact' | 'critics' | 'verdict' | 'actor' | 'end';
export type CharDesign = 'spotlight' | 'noir' | 'dossier';
export const CHAR_DESIGNS: Array<{ id: CharDesign; label: string; hint: string }> = [
  { id: 'spotlight', label: 'Spotlight', hint: 'Big still on top, your theme’s colours and fonts' },
  { id: 'noir', label: 'Noir', hint: 'Full-bleed black & white, one accent colour, big chapter numbers' },
  { id: 'dossier', label: 'Dossier', hint: 'A case file: typewriter text, clipped photo, stamps' },
];
export interface CharSlide {
  id: SlideId;
  on: boolean;
  kicker: string;
  heading: string;
  body: string;
  /** a TMDB path (/abc.jpg), a full URL, or a blob: URL of your own picture */
  image: string | null;
  /** picture position (0 top – 100 bottom) */
  posY: number;
}
export const SLIDE_LABEL: Record<SlideId, string> = {
  cover: 'Cover', intro: 'Who they are', arc1: 'Arc · Introduction', arc2: 'Arc · Turning point', arc3: 'Arc · The end',
  impact: 'Impact on the film', critics: 'What critics said', verdict: 'Praised vs criticised', actor: 'The actor behind the role', end: 'Question / follow',
};

const pick = <T,>(a: T[], i: number) => a[i % Math.max(1, a.length)] ?? null;

/** The slides, filled from the profile (every text is yours to edit). */
export function buildSlides(p: CharacterProfile, handle: string): CharSlide[] {
  const w = p.writeup;
  const st = p.images.stills;
  /** the character's own pictures (Wikipedia article) — the cover and the intro when there are any */
  const ch = p.images.character || [];
  const yr = p.film.year ? ` (${p.film.year})` : '';
  const hasCritics = p.critics.length > 0;
  const hasVerdict = w.praised.length + w.criticised.length > 0;
  const s = (id: SlideId, kicker: string, heading: string, body: string, image: string | null, on = true, posY = 35): CharSlide => ({ id, on: on && !!(heading || body), kicker, heading, body, image, posY });
  return [
    s('cover', 'CHARACTER SPOTLIGHT', p.character, `${p.film.title}${yr} · played by ${p.actor.name}`, ch[0] || pick(st, 0) || p.film.poster, true, 30),
    s('intro', 'WHO THEY ARE', p.character, w.intro, ch[1] || pick(st, 1), true),
    s('arc1', 'THE ARC · 01', 'The introduction', w.arc.introduction, pick(st, 2), !!w.arc.introduction),
    s('arc2', 'THE ARC · 02', 'The turning point', w.arc.turningPoint, pick(st, 3), !!w.arc.turningPoint),
    s('arc3', 'THE ARC · 03', 'The end', w.arc.ending, pick(st, 4), !!w.arc.ending),
    s('impact', 'IMPACT', 'Why the story needs them', w.impact, pick(st, 5), !!w.impact),
    s('critics', 'WHAT CRITICS SAID', 'The verdict on ' + p.character.split(' ')[0], '', pick(st, 6), hasCritics),
    s('verdict', 'PRAISED vs CRITICISED', 'The good & the bad', '', pick(st, 7), hasVerdict),
    s('actor', 'THE ACTOR BEHIND THE ROLE', p.actor.name, w.actorNote, p.actor.photo, true, 20),
    s('end', 'YOUR TAKE', w.question || `What’s your favourite ${p.character} moment?`, `Follow ${handle} for more character deep-dives`, pick(st, 8) || p.film.backdrop, true),
  ].map(x => (x.id === 'critics' || x.id === 'verdict' ? { ...x, on: x.id === 'critics' ? hasCritics : hasVerdict } : x));
}

/** A picture reference → a displayable URL (TMDB paths get the right size). */
export const imgUrl = (ref: string | null, size: 'w780' | 'w1280' | 'h632' | 'original' = 'w1280') =>
  !ref ? null : ref.startsWith('/') ? `https://image.tmdb.org/t/p/${size}${ref}` : ref;

const tag = (s: string) => s.normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');

export function charCaption(p: CharacterProfile, handle: string, w: CharacterWriteup = p.writeup): string {
  const yr = p.film.year ? ` (${p.film.year})` : '';
  const tags = ['CharacterSpotlight', tag(p.film.title), tag(p.character), tag(p.actor.name), 'CinemaLovers'].filter(Boolean).map(t => `#${t}`);
  return [
    `🎭 Character Spotlight: ${p.character} — ${p.film.title}${yr}`,
    `Played by ${p.actor.name}${p.film.director ? ` · ${p.film.kind === 'tv' ? 'Created by' : 'Directed by'} ${p.film.director}` : ''}`,
    '',
    w.intro,
    '',
    'Swipe → the arc, the impact, what critics said & the actor behind the role.',
    '⚠️ Spoilers ahead.',
    '',
    w.question || `What's your favourite ${p.character} moment? 👇`,
    '',
    `Sources: ${['TMDB', p.sources.filmArticle || p.sources.characterArticle ? 'Wikipedia' : ''].filter(Boolean).join(', ')}`,
    `Follow ${handle} for more character deep-dives`,
    '',
    tags.join(' '),
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
}
