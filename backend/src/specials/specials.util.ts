import { THEMES } from './themes.data';

/**
 * Specials: every day a few posts that are special today — a season, a tribute, a birthday, a director, a critics' choice.
 * An "idea" is an angle + a subject ("directed by" + "Agnès Varda") with the films that belong to it. Ideas are made from facts
 * (credits, TMDB keywords, awards, critics' lists), never from guesses, and an idea that was used does not come back.
 */
export const SPECIAL_SECTIONS = ['world', 'ott', 'cinema', 'characters', 'trends', 'onthisday'] as const;
export type SpecialSection = (typeof SPECIAL_SECTIONS)[number];
export const MAX_ON_POST = 8;
export const INDIAN_LANGS = new Set(['ta', 'te', 'ml', 'kn', 'hi', 'mr', 'bn', 'pa', 'gu', 'or', 'as', 'ur']);

// ───────────────────────── one score from audience and critics ─────────────────────────
export interface Ratings { imdb: number | null; rt: number | null; meta: number | null; tmdb: number | null }
export interface Blend { score: number; critics: boolean; label: string }
/**
 * Half audience (IMDb), half critics (Rotten Tomatoes; with Metacritic when we have it, their average).
 * Without any critics' score: IMDb and TMDB together, a little lower, and it says so.
 */
export function blend(r: Ratings): Blend | null {
  if (r.imdb == null) return null;
  const crit = [r.rt, r.meta].filter((x): x is number => x != null);
  const parts = [`IMDb ${r.imdb.toFixed(1)}`, ...(r.rt != null ? [`Rotten Tomatoes ${r.rt}%`] : []), ...(r.meta != null ? [`Metacritic ${r.meta}`] : [])];
  if (crit.length) {
    const c = crit.reduce((a, b) => a + b, 0) / crit.length;
    return { score: Math.round((r.imdb * 10 + c) / 2), critics: true, label: parts.join(' + ') };
  }
  if (r.tmdb == null || !r.tmdb) return null; // one single rating is not enough
  return { score: Math.round((r.imdb * 10 + r.tmdb * 10) / 2) - 2, critics: false, label: `${parts[0]} + TMDB ${r.tmdb.toFixed(1)}` };
}

// ───────────────────────── a film with its facts ─────────────────────────
export type Person = [id: number, name: string];
export interface Facts { /** directors / creators */ d: Person[]; /** first-billed cast */ a: Person[]; /** composer */ m: Person[]; /** camera */ c: Person[]; /** writers */ w: Person[]; /** studios */ s: string[]; /** keywords */ k: string[] }
export interface Film {
  id: string; key: string; kind: 'movie' | 'tv'; tmdbId: number; imdbId: string | null; title: string; year: number | null; releaseDate: string | null; language: string | null; countries: string[]; genres: string;
  runtime: number | null; seasons: number | null; overview: string; posterPath: string | null; status: string; votes: number; popularity: number; ratings: Ratings;
  score: number; critics: boolean; label: string; awards: string[]; lists: string[]; stream: string[]; facts: Facts | null;
}
export type IdeaType = 'tribute' | 'birthday' | 'remembering' | 'season' | 'news' | 'before' | 'anniversary'
  | 'director' | 'gems' | 'actor' | 'duo' | 'composer' | 'camera' | 'writer' | 'studio' | 'theme' | 'award' | 'list' | 'agreed' | 'country' | 'language' | 'decade' | 'year' | 'split' | 'hidden' | 'short' | 'long' | 'faces';
export interface Idea {
  id: string; type: IdeaType; /** whose or what it is about — rests for a while after it was used */ subject: string; kind: 'movie' | 'tv'; emoji: string; kicker: string; heading: string; sub: string;
  /** best first; up to 20 so that a section can filter (streaming in India) */ films: string[];
  /** the look: a family of themes in the app */ look: string[]; /** a line saying why it is here today, with its source */ because?: string; urls?: string[];
}

export const slug = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
export const hash = (s: string) => { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0)!; h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0; };
const pick = <T,>(xs: T[], key: string) => xs[hash(key) % xs.length];
const langName = (c: string) => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(c) || c; } catch { return c; } };
const regionName = (c: string) => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(c) || c; } catch { return c; } };
/** the best first: the blended score, a little for critics' lists, a touch for how many people know it */
/** (a perfect Rotten Tomatoes score alone often means a handful of reviews) */
export const worth = (f: Film) => f.score - ((f.ratings.rt || 0) >= 95 && f.ratings.meta == null ? 4 : 0) + Math.min(6, f.lists.length * 1.5) + Math.min(6, Math.log10(Math.max(10, f.votes)));
const byWorth = (a: Film, b: Film) => worth(b) - worth(a);

const WORDS: Record<string, (n: string, film: string) => string[]> = {
  director: (n, x) => [`{n} ${x} Directed by ${n}`, `The Essential ${n}`, `${n}: Where to Start`, `The Best of ${n}`, `A ${n} Marathon`],
  creator: n => [`{n} Series Created by ${n}`, `From the Mind of ${n}`, `The Best of ${n}`],
  gems: n => [`The ${n} Films Few People Know`, `Beyond the Hits: ${n}`, `${n}, Off the Beaten Path`],
  actor: (n, x) => [`{n} Unmissable ${n} ${x}`, `${n} at Their Best`, `{n} Times ${n} Ruled the Screen`, `The Best of ${n}`, `Why We Love ${n}`],
  composer: n => [`Scored by ${n}`, `{n} Films You Can Hear: ${n}`, `The Music of ${n}`],
  camera: n => [`Shot by ${n}`, `Through the Lens of ${n}`, `{n} Beautiful Films Shot by ${n}`],
  writer: n => [`Written by ${n}`, `{n} Films From the Pen of ${n}`, `${n}: The Words Behind the Films`],
  duo: n => [`${n}: A Perfect Team`, `{n} Films Made Together: ${n}`],
  faces: n => [`The Many Faces of ${n}`, `One Actor, {n} Lives: ${n}`],
  studio: (n, x) => [`The Best of ${n}`, `{n} ${x} That Made ${n} Great`],
};
const words = (t: string, n: string, kind: 'movie' | 'tv') => pick(WORDS[t](n, kind === 'tv' ? 'Series' : 'Films'), `${t}${n}`);
const STUDIOS = ['Studio Ghibli', 'Pixar', 'A24', 'Walt Disney Animation Studios', 'Working Title Films', 'Laika Entertainment', 'Aardman', 'DreamWorks Animation', 'Focus Features', 'Miramax', 'Searchlight Pictures', 'Fox Searchlight Pictures', 'Neon', 'Hammer Film Productions', 'Toho', 'Shaw Brothers', 'Cartoon Saloon', 'BBC', 'HBO', 'Channel 4', 'Madhouse', 'Kyoto Animation', 'MAPPA', 'Bones', 'ufotable', 'WIT STUDIO', 'Sunrise', 'Yash Raj Films', 'Dharma Productions', 'Excel Entertainment', 'Vinod Chopra Films', 'Aamir Khan Productions', 'Red Chillies Entertainment', 'Anwar Rasheed Entertainment', 'Raaj Kamal Films International', '2D Entertainment', 'AVM Productions', 'Vyjayanthi Movies', 'Bhavana Studios', 'Anurag Kashyap Films', 'Phantom Films', 'Blumhouse Productions', 'Annapurna Pictures', 'Plan B Entertainment', 'Bad Robot', 'Blueprint Pictures', 'Zentropa Entertainments', 'Les Films du Losange', 'Ealing Studios', 'Mosfilm', 'CJ Entertainment', 'Tippett Studio', 'Merchant Ivory Productions', 'Hombale Films', 'Potential Studios', 'Dream Warrior Pictures', 'Sun Pictures', 'Lyca Productions'];
const GENRES: Array<[string, string, RegExp, 'movie' | 'tv' | 'both']> = [
  ['action', 'Action', /action/i, 'both'], ['animation', 'Animated', /animation/i, 'both'], ['comedy', 'Comedy', /comedy/i, 'both'], ['crime', 'Crime', /crime/i, 'both'], ['documentary', 'Documentary', /documentary/i, 'both'], ['drama', 'Drama', /drama/i, 'both'],
  ['family', 'Family', /family/i, 'both'], ['fantasy', 'Fantasy', /fantasy/i, 'both'], ['history', 'Historical', /history/i, 'movie'], ['horror', 'Horror', /horror/i, 'movie'], ['music', 'Music', /\bmusic\b/i, 'movie'], ['mystery', 'Mystery', /mystery/i, 'both'],
  ['romance', 'Romantic', /romance/i, 'movie'], ['scifi', 'Sci-Fi', /science fiction|sci-fi/i, 'movie'], ['thriller', 'Thriller', /thriller/i, 'movie'], ['war', 'War', /\bwar\b/i, 'both'], ['western', 'Western', /western/i, 'movie'],
];
const plural = (g: string, kind: 'movie' | 'tv') => kind === 'tv' ? `${g} Series` : g === 'Thriller' ? 'Thrillers' : g === 'Documentary' ? 'Documentaries' : g === 'Comedy' ? 'Comedies' : g === 'Drama' ? 'Dramas' : g === 'Western' ? 'Westerns' : `${g} Films`;
const LOOK = { classic: ['Vintage', 'Black & white'], dark: ['Black & white', 'Cinematic', 'Cool'], warm: ['Warm & desi', 'Festive'], neon: ['Neon', 'Cool'], cinema: ['Cinematic'], fest: ['Festive', 'Warm & desi'], memory: ['Black & white'] };
const lookOf = (s: string) => /horror|thriller|crime|mystery|war|noir|killer|prison|ghost/i.test(s) ? LOOK.dark : /romance|family|music|comedy|love|wedding|food|friend/i.test(s) ? LOOK.warm : /sci|fantasy|anim|space|robot|cyber|hacker/i.test(s) ? LOOK.neon : LOOK.cinema;

/** films shared by two ideas, as a share of the smaller one's post */
export function sameList(a: string[], b: string[]): number {
  const x = new Set(a.slice(0, MAX_ON_POST)); const y = b.slice(0, MAX_ON_POST);
  return y.filter(i => x.has(i)).length / Math.max(1, Math.min(x.size, y.length));
}

/** Every idea the facts allow today. Two ideas never show (nearly) the same films: the later one is left out. */
export function makeIdeas(all: Film[], year: number): Idea[] {
  const out: Idea[] = [];
  const add = (i: Omit<Idea, 'films'>, films: Film[], min: number, order = byWorth) => {
    const list = [...new Map(films.map(f => [f.id, f])).values()].sort(order);
    if (list.length >= min) out.push({ ...i, films: list.slice(0, 20).map(f => f.id) });
  };
  for (const kind of ['movie', 'tv'] as const) {
    const X = kind === 'tv' ? 'Series' : 'Films';
    const sfx = kind === 'tv' ? '-tv' : '';
    const pool = all.filter(f => f.kind === kind);
    const good = pool.filter(f => f.score >= 70);
    const best = good.filter(f => f.score >= 75);
    const group = (get: (f: Film) => Person[], from: Film[]) => {
      const m = new Map<number, { name: string; films: Film[] }>();
      for (const f of from) for (const [id, name] of get(f)) { const g = m.get(id) || { name, films: [] }; if (!g.films.includes(f)) g.films.push(f); m.set(id, g); }
      return m;
    };
    // ── people ──
    const people = pool.filter(f => f.score >= 66 && !/documentary|talk|news|reality/i.test(f.genres));
    for (const [id, g] of group(f => f.facts?.d || [], people)) {
      const s = `p${id}`;
      add({ id: `director-${slug(g.name)}-${id}${sfx}`, type: 'director', subject: s, kind, emoji: '🎬', kicker: kind === 'tv' ? 'Creator special' : 'Director special', heading: words(kind === 'tv' ? 'creator' : 'director', g.name, kind), sub: 'handpicked, all worth your time', look: LOOK.cinema }, g.films, kind === 'tv' ? 3 : 4);
      if (kind === 'movie') add({ id: `gems-${slug(g.name)}-${id}`, type: 'gems', subject: s, kind, emoji: '💎', kicker: 'Director special', heading: words('gems', g.name, kind), sub: 'less seen, just as good', look: LOOK.classic }, g.films.filter(f => f.votes < 60000 && f.score >= 70), 4);
    }
    const actors = group(f => (f.facts?.a || []).slice(0, 5), people);
    for (const [id, g] of actors) {
      add({ id: `actor-${slug(g.name)}-${id}${sfx}`, type: 'actor', subject: `p${id}`, kind, emoji: '⭐', kicker: 'Star special', heading: words('actor', g.name, kind), sub: 'handpicked, all worth your time', look: LOOK.cinema }, g.films.filter(f => !/animation/i.test(f.genres)), 5);
    }
    if (kind === 'movie') {
      for (const [id, g] of group(f => f.facts?.m || [], people)) add({ id: `composer-${slug(g.name)}-${id}`, type: 'composer', subject: `p${id}`, kind, emoji: '🎼', kicker: 'Composer special', heading: words('composer', g.name, kind), sub: 'turn the sound up', look: LOOK.warm }, g.films, 5);
      for (const [id, g] of group(f => f.facts?.c || [], people)) add({ id: `camera-${slug(g.name)}-${id}`, type: 'camera', subject: `p${id}`, kind, emoji: '🎥', kicker: 'Cinematographer special', heading: words('camera', g.name, kind), sub: 'every frame a photograph', look: LOOK.cinema }, g.films, 5);
      for (const [id, g] of group(f => (f.facts?.w || []).filter(p => !f.facts!.d.some(d => d[0] === p[0])), people)) add({ id: `writer-${slug(g.name)}-${id}`, type: 'writer', subject: `p${id}`, kind, emoji: '✍️', kicker: 'Writer special', heading: words('writer', g.name, kind), sub: 'it starts on the page', look: LOOK.classic }, g.films, 4);
      const duos = new Map<string, { name: string; films: Film[] }>();
      for (const f of people) for (const d of f.facts?.d || []) for (const a of (f.facts?.a || []).slice(0, 4)) if (a[0] !== d[0]) { const k = `${d[0]}-${a[0]}`; const g = duos.get(k) || { name: `${a[1]} & ${d[1]}`, films: [] }; g.films.push(f); duos.set(k, g); }
      for (const [k, g] of duos) add({ id: `duo-${slug(g.name)}-${k}`, type: 'duo', subject: `duo${k}`, kind, emoji: '🤝', kicker: 'Actor + director', heading: words('duo', g.name, kind), sub: 'they bring out the best in each other', look: LOOK.cinema }, g.films, 4);
    }
    for (const s of STUDIOS) add({ id: `studio-${slug(s)}${sfx}`, type: 'studio', subject: `studio-${slug(s)}`, kind, emoji: '🏢', kicker: 'Studio special', heading: words('studio', s, kind), sub: 'one name, many favourites', look: LOOK.cinema }, good.filter(f => f.facts?.s.includes(s)), 5);

    // ── subjects ──
    for (const [id, emoji, heading, sub, keys] of THEMES) {
      const set = new Set(keys);
      const hits = (f: Film) => f.facts?.k.filter(k => set.has(k)).length || 0;
      const has = good.filter(f => hits(f));
      // most about it first: every further keyword that fits counts
      const about = (a: Film, b: Film) => worth(b) + Math.min(3, hits(b)) * 5 - worth(a) - Math.min(3, hits(a)) * 5;
      add({ id: `theme-${id}${sfx}`, type: 'theme', subject: `theme-${id}`, kind, emoji, kicker: kind === 'tv' ? 'Series of the day' : 'Theme of the day', heading: kind === 'tv' ? `${heading}: {n} Series` : heading, sub, look: lookOf(`${id} ${heading}`) }, has, 5, about);
      add({ id: `theme-${id}-india${sfx}`, type: 'theme', subject: `theme-${id}-india`, kind, emoji, kicker: `Indian ${X.toLowerCase()} on one theme`, heading: `${heading}: {n} Indian ${X}`, sub, look: LOOK.warm }, has.filter(f => INDIAN_LANGS.has(f.language || '')), 5, about);
      add({ id: `theme-${id}-world${sfx}`, type: 'theme', subject: `theme-${id}-world`, kind, emoji, kicker: 'Around the world, one theme', heading: `${heading}, Not in English`, sub: 'subtitles on', look: LOOK.classic }, has.filter(f => f.language !== 'en' && !INDIAN_LANGS.has(f.language || '')), 6, about);
      add({ id: `theme-${id}-old${sfx}`, type: 'theme', subject: `theme-${id}-old`, kind, emoji, kicker: 'The classics', heading: `${heading}: The Classics`, sub: 'before 1990, still great', look: LOOK.classic }, has.filter(f => (f.year || 9999) < 1990), 6, about);
    }

    // ── critics and festivals ──
    const awards = new Map<string, Film[]>(); const lists = new Map<string, Film[]>();
    for (const f of pool) { for (const a of f.awards) awards.set(a, [...(awards.get(a) || []), f]); for (const l of f.lists) lists.set(l, [...(lists.get(l) || []), f]); }
    for (const [src, m, label, emoji] of [['award', awards, 'Winners', '🏆'], ['list', lists, 'On the list', '📋']] as const) for (const [name, fs] of m) {
      const base = { type: src as IdeaType, subject: `${src}-${slug(name)}`, kind, emoji, look: LOOK.classic };
      const critics = src === 'list' && !NOT_CRITICS.test(name);
      const said = src === 'award' ? `Winners of the ${name}` : 'every one of them worth it';
      add({ ...base, id: `${src}-${slug(name)}${sfx}`, kicker: src === 'award' ? 'Award winners' : critics ? 'Highly acclaimed' : 'All-time greats', heading: src === 'award' ? `{n} Winners Still Worth Your Evening` : critics ? `{n} ${X} Worth Every Bit of the Praise` : `{n} ${X} Worth Keeping Forever`, sub: said }, fs, 5);
      for (let d = 1930; d <= year; d += 10) add({ ...base, id: `${src}-${slug(name)}-${d}s${sfx}`, kicker: `${label} · ${d}s`, heading: `{n} Great ${X} of the ${d}s`, sub: said }, fs.filter(f => f.year && f.year >= d && f.year < d + 10), 5);
      for (const [g, gname, re] of GENRES) add({ ...base, id: `${src}-${slug(name)}-${g}${sfx}`, kicker: src === 'award' ? 'Award winners' : critics ? 'Highly acclaimed' : 'All-time greats', heading: src === 'award' ? `{n} Award-Winning ${plural(gname, kind)}` : critics ? `{n} Acclaimed ${plural(gname, kind)}` : `{n} ${plural(gname, kind)} to See Once in Your Life`, sub: said, look: lookOf(gname) }, fs.filter(f => re.test(f.genres)), 6);
    }
    const twice = pool.filter(f => f.lists.length + f.awards.length >= 3);
    add({ id: `agreed-all${sfx}`, type: 'agreed', subject: 'agreed', kind, emoji: '🌍', kicker: 'Everyone agrees', heading: `{n} ${X} the Whole World Agrees On`, sub: 'loved all over the world', look: LOOK.classic }, twice, 6);
    for (let d = 1930; d <= year; d += 10) add({ id: `agreed-${d}s${sfx}`, type: 'agreed', subject: 'agreed', kind, emoji: '🌍', kicker: 'Everyone agrees', heading: `The ${d}s ${X} Everybody Names`, sub: 'loved all over the world', look: LOOK.classic }, twice.filter(f => f.year && f.year >= d && f.year < d + 10), 5);

    // ── genres, places, times ──
    for (const [g, gname, re, on] of GENRES) {
      if (on !== 'both' && on !== kind) continue;
      const here = good.filter(f => re.test(f.genres)); const P = plural(gname, kind); const look = lookOf(gname);
      const base = { kind, look };
      add({ ...base, id: `hidden-${g}${sfx}`, type: 'hidden', subject: `hidden-${g}`, emoji: '💎', kicker: 'Hidden gems', heading: `{n} ${P} Hardly Anyone Talks About`, sub: 'loved by those who saw them' }, best.filter(f => re.test(f.genres) && f.votes < 40000), 6);
      if (kind === 'movie') {
        add({ ...base, id: `short-${g}`, type: 'short', subject: `short-${g}`, emoji: '⏱️', kicker: 'Short on time?', heading: `{n} ${P} Under 90 Minutes`, sub: 'done before bedtime' }, here.filter(f => f.runtime && f.runtime >= 60 && f.runtime < 90), 6);
        add({ ...base, id: `long-${g}`, type: 'long', subject: `long-${g}`, emoji: '🍿', kicker: 'Clear your evening', heading: `{n} ${P} Worth Three Hours`, sub: 'you won’t check the clock' }, here.filter(f => f.runtime && f.runtime >= 165), 6);
      } else add({ ...base, id: `short-${g}-tv`, type: 'short', subject: `short-${g}`, emoji: '⏱️', kicker: 'One season', heading: `{n} One-Season ${P}`, sub: 'start tonight, finish this week' }, best.filter(f => re.test(f.genres) && f.seasons === 1), 6);
      for (let d = 1930; d <= year; d += 10) add({ ...base, id: `decade-${g}-${d}s${sfx}`, type: 'decade', subject: `decade-${d}`, emoji: '📼', kicker: `Back to the ${d}s`, heading: `{n} ${P} of the ${d}s`, sub: 'the ones that lasted', look: d < 1990 ? LOOK.classic : look }, here.filter(f => f.year && f.year >= d && f.year < d + 10), 6);
      const langs = new Map<string, Film[]>(); for (const f of here) if (f.language && f.language !== 'en') langs.set(f.language, [...(langs.get(f.language) || []), f]);
      for (const [l, fs] of langs) add({ ...base, id: `language-${l}-${g}${sfx}`, type: 'language', subject: `language-${l}`, emoji: '🗣️', kicker: `${langName(l)} cinema`, heading: `{n} ${langName(l)} ${P} to Know`, sub: 'handpicked, all worth your time', look: INDIAN_LANGS.has(l) ? LOOK.warm : look }, fs, 6);
    }
    const lang = new Map<string, Film[]>(); const land = new Map<string, Film[]>();
    for (const f of good) { if (f.language) lang.set(f.language, [...(lang.get(f.language) || []), f]); if (f.countries[0]) land.set(f.countries[0], [...(land.get(f.countries[0]) || []), f]); }
    for (const [c, fs] of land) if (c !== 'US') add({ id: `country-${c.toLowerCase()}${sfx}`, type: 'country', subject: `country-${c}`, kind, emoji: '🧭', kicker: 'A trip around the world', heading: `{n} ${X} From ${regionName(c)}`, sub: 'no visa needed', look: LOOK.cinema }, fs, 5);
    for (const [l, fs] of lang) if (l !== 'en') for (let d = 1950; d <= year; d += 10) add({ id: `language-${l}-${d}s${sfx}`, type: 'language', subject: `language-${l}`, kind, emoji: '🗣️', kicker: `${langName(l)} cinema`, heading: `{n} ${langName(l)} ${X} of the ${d}s`, sub: 'the ones that lasted', look: d < 1990 ? LOOK.classic : LOOK.warm }, fs.filter(f => f.year && f.year >= d && f.year < d + 10), 6);
    for (let y = 1939; y <= year; y++) add({ id: `year-${y}${sfx}`, type: 'year', subject: `year-${y}`, kind, emoji: '📅', kicker: y === year ? 'The year so far' : 'One great year', heading: y === year ? `{n} of the Best ${X} of ${y}` : `${y}: {n} ${X} to Remember`, sub: 'handpicked, all worth your time', look: y < 1990 ? LOOK.classic : LOOK.cinema }, best.filter(f => f.year === y), 6);
  }
  return distinct(out);
}
/** lists that critics didn't make: archives, institutes and public polls */
const NOT_CRITICS = /Registry|Vatican|polls of the best|1001 Movies|Institute/i;
const critOf = (f: Film) => { const c = [f.ratings.rt, f.ratings.meta].filter((x): x is number => x != null); return c.length ? c.reduce((a, b) => a + b, 0) / c.length : 0; };

/** leaves out an idea whose post would show 60% or more of the films of an earlier one */
export function distinct(ideas: Idea[]): Idea[] {
  const where = new Map<string, number[]>(); const out: Idea[] = [];
  for (const i of ideas) {
    const mine = i.films.slice(0, MAX_ON_POST); const hits = new Map<number, number>();
    for (const f of mine) for (const n of where.get(f) || []) hits.set(n, (hits.get(n) || 0) + 1);
    if ([...hits].some(([n, c]) => c / Math.min(mine.length, Math.min(MAX_ON_POST, out[n].films.length)) >= 0.6)) continue;
    for (const f of mine) where.set(f, [...(where.get(f) || []), out.length]);
    out.push(i);
  }
  return out;
}

// ───────────────────────── the day's choice ─────────────────────────
export interface Used { id: string; subject: string; films: string[]; on: string; section: string }
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
/**
 * n ideas nobody has seen yet: never one that was used in the last year, a subject rests 60 days, no post repeats another one's films (60% rule, last year),
 * one of each type before a second one, and films shown in the last 10 days count against an idea.
 */
export function choose(ideas: Idea[], used: Used[], date: string, seed: string, n: number, weight: (i: Idea) => number = () => 1): Idea[] {
  const ids = new Set(used.filter(u => Math.abs(daysBetween(u.on, date)) < 365).map(u => u.id));
  const resting = new Set(used.filter(u => Math.abs(daysBetween(u.on, date)) < 60).map(u => u.subject));
  const lately = new Set(used.filter(u => Math.abs(daysBetween(u.on, date)) < 10).flatMap(u => u.films.slice(0, MAX_ON_POST)));
  const year = used.filter(u => Math.abs(daysBetween(u.on, date)) < 365);
  const rows = ideas.filter(i => !ids.has(i.id) && !resting.has(i.subject)).map(i => {
    const seen = i.films.slice(0, MAX_ON_POST).filter(f => lately.has(f)).length / Math.min(MAX_ON_POST, i.films.length);
    return { i, s: (hash(`${seed}|${i.id}`) % 10000) / 10000 * weight(i) - seen };
  }).sort((a, b) => b.s - a.s);
  const out: Idea[] = [];
  for (let round = 0; round < 4 && out.length < n; round++) for (const { i } of rows) {
    if (out.length >= n) break;
    if (out.includes(i) || out.some(o => o.subject === i.subject || sameList(o.films, i.films) >= 0.4) || out.filter(o => o.type === i.type).length > round) continue;
    if (year.some(u => sameList(u.films, i.films) >= 0.6)) continue;
    out.push(i);
  }
  return out;
}

// ───────────────────────── seasons ─────────────────────────
export interface Season { id: string; name: string; emoji: string; look: string[]; parts: Array<{ id: string; heading: string; sub: string; fits: (f: Film) => boolean; min?: number }> }
const kw = (...ks: string[]) => { const s = new Set(ks); return (f: Film) => !!f.facts?.k.some(k => s.has(k)); };
const g = (re: RegExp) => (f: Film) => re.test(f.genres);
const and = (...fs: Array<(f: Film) => boolean>) => (f: Film) => fs.every(x => x(f));
const not = (x: (f: Film) => boolean) => (f: Film) => !x(f);
const movie = (f: Film) => f.kind === 'movie'; const tv = (f: Film) => f.kind === 'tv';
const indian = (f: Film) => INDIAN_LANGS.has(f.language || ''); const inLang = (l: string) => (f: Film) => f.language === l;
const awarded = (re: RegExp) => (f: Film) => f.awards.some(a => re.test(a));
const themeOf = (id: string) => kw(...(THEMES.find(t => t[0] === id)?.[4] || []));
const DAY = 86400000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
/** Easter Sunday (Gregorian) */
export function easter(y: number): string {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, k = Math.floor((b + 8) / 25), h = (19 * a + b - d - Math.floor((b - k + 1) / 3) + 15) % 30, i = Math.floor(c / 4), l = (32 + 2 * e + 2 * i - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
  return `${y}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
}
/** new moon (phase 0) or full moon (0.5) between two dates — mean phase, right to within a day: enough for a festival week */
export function moon(phase: 0 | 0.5, from: string, to: string): string | null {
  const P = 29.530588853, t0 = Date.parse('2000-01-06T18:14:00Z') + phase * P * DAY;
  const n = Math.ceil((Date.parse(from) - t0) / (P * DAY)); const t = t0 + n * P * DAY;
  return t < Date.parse(to) + DAY ? iso(t + 5.5 * 3600000) : null;
}
const nthSunday = (y: number, month: number, n: number) => { const first = new Date(Date.UTC(y, month - 1, 1)).getUTCDay(); return iso(Date.UTC(y, month - 1, 1 + ((7 - first) % 7) + (n - 1) * 7)); };
const before = (d: string | null, days: number, after = 0): [string, string] | null => d ? [iso(Date.parse(d) - days * DAY), iso(Date.parse(d) + after * DAY)] : null;

const holiday = kw('christmas', 'santa claus', 'christmas eve', 'christmas tree', 'christmas party');
const XMAS: Season = { id: 'christmas', name: 'Christmas', emoji: '🎄', look: LOOK.fest, parts: [
  { id: 'best', heading: '{n} Christmas Films That Are Really Good', sub: 'hot chocolate ready?', fits: and(movie, holiday) },
  { id: 'funny', heading: '{n} Funny Christmas Films', sub: 'for after dinner', fits: and(movie, holiday, g(/comedy/i)) },
  { id: 'family', heading: '{n} Christmas Films for Everyone on the Sofa', sub: 'from 5 to 95', fits: and(movie, holiday, g(/family|animation/i)) },
  { id: 'love', heading: '{n} Christmas Love Stories', sub: 'under the mistletoe', fits: and(movie, holiday, g(/romance/i)) },
  { id: 'dark', heading: '{n} Christmas Films for People Who Hate Christmas', sub: 'not so silent night', fits: and(movie, holiday, g(/thriller|horror|crime|action/i), not(g(/family/i))) },
  { id: 'classic', heading: '{n} Old Christmas Classics', sub: 'made before 1990', fits: f => movie(f) && holiday(f) && (f.year || 9999) < 1990 },
  { id: 'drama', heading: '{n} Quiet Christmas Dramas', sub: 'for the late evening', fits: and(movie, holiday, g(/drama/i), not(g(/comedy|family/i))) },
] };
const SEASONS: Array<{ season: Season; when: (y: number) => [string, string] | null }> = [
  { season: XMAS, when: y => [`${y}-12-08`, `${y}-12-26`] },
  { season: { id: 'new-year', name: 'New Year', emoji: '🎆', look: LOOK.neon, parts: [
    { id: 'eve', heading: '{n} Films With a New Year’s Eve to Remember', sub: 'ten, nine, eight…', fits: and(movie, kw("new year's eve", 'new year', "new year's day")) },
    { id: 'fresh', heading: '{n} Films About Starting Again', sub: 'new year, new you', fits: and(movie, kw('second chance', 'starting over', 'self-discovery', 'midlife crisis', 'new beginning', 'new life', 'fresh start')) },
    { id: 'party', heading: '{n} Films to Start the Party', sub: 'press play at nine', fits: and(movie, kw('party', 'nightclub', 'bachelor party', 'house party', 'bachelorette party', 'disco'), g(/comedy|music/i)) },
    { id: 'inspire', heading: '{n} Films to Keep Your Resolution', sub: 'they didn’t give up either', fits: and(movie, kw('underdog', 'perseverance', 'overcoming adversity', 'training', 'marathon', 'ambition'), g(/drama|music|animation/i), not(g(/crime|horror|thriller|war/i))) },
    { id: 'series', heading: '{n} Series to Start the Year With', sub: 'one season each', fits: f => tv(f) && f.seasons === 1 && f.score >= 80 },
  ] }, when: y => [`${y}-12-27`, `${y + 1}-01-04`] },
  { season: { id: 'winter', name: 'Winter', emoji: '❄️', look: ['Cool', 'Cinematic'], parts: [
    { id: 'snow', heading: '{n} Films to Watch Under a Blanket', sub: 'snow outside, tea inside', fits: and(movie, themeOf('snow')) },
    { id: 'cold', heading: '{n} Ice-Cold Thrillers', sub: 'you’ll feel the frost', fits: and(movie, themeOf('snow'), g(/thriller|crime|mystery|horror/i)) },
    { id: 'series', heading: '{n} Snowed-In Series', sub: 'nobody is going anywhere', fits: and(tv, themeOf('snow')) },
  ] }, when: y => [`${y}-12-20`, `${y + 1}-01-31`] },
  { season: { id: 'pongal', name: 'Pongal', emoji: '🌾', look: LOOK.warm, parts: [
    { id: 'tamil', heading: '{n} Tamil Films for the Pongal Holidays', sub: 'the whole house together', fits: and(movie, inLang('ta'), g(/family|comedy|action|drama/i)) },
    { id: 'village', heading: '{n} Indian Films With Their Feet in the Soil', sub: 'villages, fields and festivals', fits: and(movie, indian, themeOf('village')) },
    { id: 'sankranti', heading: '{n} Telugu Films for Sankranti', sub: 'big, loud, together', fits: and(movie, inLang('te'), g(/family|action|comedy/i)) },
  ] }, when: y => [`${y}-01-09`, `${y}-01-17`] },
  { season: { id: 'republic', name: 'Republic Day', emoji: '🇮🇳', look: LOOK.warm, parts: [
    { id: 'country', heading: '{n} Indian Films About Country and Courage', sub: 'stand tall', fits: and(movie, indian, kw('patriotism', 'indian army', 'india-pakistan', 'indian independence movement', 'war', 'freedom fighter', 'british raj', 'soldier', 'army', 'freedom')) },
    { id: 'justice', heading: '{n} Indian Films That Stand Up for the Constitution', sub: 'justice for everyone', fits: and(movie, indian, kw('courtroom', 'trial', 'caste', 'caste system', 'social justice', 'corruption', 'lawyer', 'injustice', 'human rights')) },
  ] }, when: y => [`${y}-01-19`, `${y}-01-26`] },
  { season: { id: 'valentine', name: 'Valentine’s', emoji: '💘', look: LOOK.warm, parts: [
    { id: 'best', heading: '{n} Love Stories Worth Falling For', sub: 'one blanket, two people', fits: f => movie(f) && g(/romance/i)(f) && f.critics },
    { id: 'indian', heading: '{n} Indian Love Stories', sub: 'songs included', fits: and(movie, indian, g(/romance/i)) },
    { id: 'tamil', heading: '{n} Tamil Love Stories', sub: 'kaadhal, always', fits: and(movie, inLang('ta'), g(/romance/i)) },
    { id: 'funny', heading: '{n} Romantic Comedies That Are Really Funny', sub: 'laugh your way to love', fits: and(movie, g(/romance/i), g(/comedy/i)) },
    { id: 'world', heading: '{n} Love Stories in Other Languages', sub: 'love needs no translation', fits: f => movie(f) && g(/romance/i)(f) && f.language !== 'en' && !indian(f) },
    { id: 'broken', heading: '{n} Films for the Broken-Hearted', sub: 'you’re not alone tonight', fits: and(movie, themeOf('unrequited')) },
    { id: 'old', heading: '{n} Golden-Age Romances', sub: 'before 1970', fits: f => movie(f) && g(/romance/i)(f) && (f.year || 9999) < 1970 },
  ] }, when: y => [`${y}-02-06`, `${y}-02-14`] },
  { season: { id: 'oscars', name: 'Oscar season', emoji: '🏆', look: LOOK.cinema, parts: [
    { id: 'picture', heading: '{n} Best Picture Winners That Earned It', sub: 'and the Oscar goes to…', fits: awarded(/Academy Award for Best Picture/i) },
    { id: 'foreign', heading: '{n} Oscar Winners Not in English', sub: 'subtitles on', fits: awarded(/International Feature/i) },
  ] }, when: y => [`${y}-02-18`, `${y}-03-15`] },
  { season: { id: 'women', name: 'Women’s Day', emoji: '👩', look: LOOK.cinema, parts: [
    { id: 'lead', heading: '{n} Films Led by Unstoppable Women', sub: 'don’t get in the way', fits: and(movie, themeOf('strong-women')) },
    { id: 'directors', heading: '{n} Great Films Directed by Women', sub: 'behind the camera', fits: and(movie, themeOf('women-directors')) },
    { id: 'indian', heading: '{n} Indian Films About Women Who Fight Back', sub: 'watch it with her', fits: and(movie, indian, kw(...(THEMES.find(t => t[0] === 'strong-women')![4]), ...(THEMES.find(t => t[0] === 'feminism')![4]))) },
    { id: 'rights', heading: '{n} Films About Women Who Changed the Rules', sub: 'nobody gave it to them', fits: and(movie, themeOf('feminism')) },
  ] }, when: y => [`${y}-03-01`, `${y}-03-08`] },
  { season: { id: 'holi', name: 'Holi', emoji: '🎨', look: LOOK.fest, parts: [
    { id: 'colour', heading: '{n} Hindi Films Full of Colour', sub: 'songs, friends, mischief', fits: and(movie, inLang('hi'), g(/music|comedy|romance/i)) },
    { id: 'friends', heading: '{n} Indian Friendship Films for Holi', sub: 'call the whole gang', fits: and(movie, indian, themeOf('friendship')) },
  ] }, when: y => before(moon(0.5, `${y}-02-27`, `${y}-03-28`), 5, 1) },
  { season: { id: 'easter', name: 'Easter', emoji: '🐣', look: LOOK.classic, parts: [{ id: 'faith', heading: '{n} Films About Faith and Hope', sub: 'quiet and strong', fits: and(movie, themeOf('faith')) }] }, when: y => before(easter(y), 7, 1) },
  { season: { id: 'tamil-new-year', name: 'Tamil New Year', emoji: '🪔', look: LOOK.warm, parts: [
    { id: 'modern', heading: '{n} Modern Tamil Films to Be Proud Of', sub: 'puthandu vazhthukal', fits: f => movie(f) && f.language === 'ta' && (f.year || 0) >= 2010 },
    { id: 'golden', heading: '{n} Tamil Classics to Show Your Children', sub: 'puthandu vazhthukal', fits: f => movie(f) && f.language === 'ta' && (f.year || 9999) < 2000 },
  ] }, when: y => [`${y}-04-08`, `${y}-04-14`] },
  { season: { id: 'earth', name: 'Earth Day', emoji: '🌍', look: ['Cool', 'Cinematic'], parts: [{ id: 'planet', heading: '{n} Films That Love Our Planet', sub: 'look after it', fits: themeOf('nature') }] }, when: y => [`${y}-04-17`, `${y}-04-22`] },
  { season: { id: 'labour', name: 'May Day', emoji: '🛠️', look: LOOK.classic, parts: [{ id: 'work', heading: '{n} Films About Working People', sub: 'an honest day', fits: and(movie, themeOf('working-class')) }] }, when: y => [`${y}-04-28`, `${y}-05-01`] },
  { season: { id: 'summer', name: 'Summer holidays', emoji: '🌞', look: LOOK.warm, parts: [
    { id: 'kids', heading: '{n} Films for the Summer Holidays', sub: 'no school tomorrow', fits: and(movie, g(/family|animation/i)) },
    { id: 'beach', heading: '{n} Films That Feel Like Summer', sub: 'it’s over too soon', fits: and(movie, themeOf('summer')) },
    { id: 'road', heading: '{n} Road Trips From Your Sofa', sub: 'the journey is the story', fits: and(movie, themeOf('road-trip')) },
    { id: 'adventure', heading: '{n} Adventures for Long Afternoons', sub: 'no leave needed', fits: and(movie, g(/adventure/i)) },
  ] }, when: y => [`${y}-04-20`, `${y}-06-05`] },
  { season: { id: 'mothers', name: 'Mother’s Day', emoji: '💐', look: LOOK.warm, parts: [{ id: 'mum', heading: '{n} Films About Mothers', sub: 'call her after', fits: and(movie, themeOf('mother')) }, { id: 'indian', heading: '{n} Indian Films About Amma', sub: 'call her after', fits: and(movie, indian, themeOf('mother')), min: 4 }] }, when: y => before(nthSunday(y, 5, 2), 6) },
  { season: { id: 'cannes', name: 'Cannes', emoji: '🌴', look: LOOK.cinema, parts: [
    { id: 'palme', heading: '{n} Palme d’Or Winners to Start With', sub: 'the best of Cannes', fits: awarded(/Palme d.Or/i) },
    { id: 'grand', heading: '{n} Films That Nearly Won Cannes', sub: 'Grand Prix winners', fits: awarded(/Grand Prix/i) },
  ] }, when: y => [`${y}-05-10`, `${y}-05-25`] },
  { season: { id: 'fathers', name: 'Father’s Day', emoji: '👔', look: LOOK.warm, parts: [{ id: 'sons', heading: '{n} Films About Fathers and Sons', sub: 'the things they never say', fits: and(movie, themeOf('father-son')) }, { id: 'daughters', heading: '{n} Films About Fathers and Daughters', sub: 'always on your side', fits: and(movie, themeOf('father-daughter')) }] }, when: y => before(nthSunday(y, 6, 3), 6) },
  { season: { id: 'monsoon', name: 'Monsoon', emoji: '🌧️', look: ['Cool', 'Cinematic'], parts: [
    { id: 'rain', heading: '{n} Films for a Rainy Evening', sub: 'tea in one hand', fits: and(movie, themeOf('rain')) },
    { id: 'indoor', heading: '{n} Films That Never Leave the Room', sub: 'neither will you', fits: and(movie, themeOf('single-location')) },
    { id: 'malayalam', heading: '{n} Malayalam Films for Monsoon Nights', sub: 'rain on the roof', fits: and(movie, inLang('ml'), g(/drama|thriller|mystery|crime/i)) },
  ] }, when: y => [`${y}-06-20`, `${y}-08-05`] },
  { season: { id: 'friendship', name: 'Friendship Day', emoji: '🤝', look: LOOK.fest, parts: [{ id: 'friends', heading: '{n} Films About Real Friendship', sub: 'tag them', fits: and(movie, themeOf('friendship')) }, { id: 'series', heading: '{n} Series With Friends You’ll Miss', sub: 'tag them', fits: and(tv, themeOf('friendship')) }] }, when: y => before(nthSunday(y, 8, 1), 5) },
  { season: { id: 'independence', name: 'Independence Day', emoji: '🇮🇳', look: LOOK.warm, parts: [
    { id: 'freedom', heading: '{n} Indian Films About Freedom', sub: 'lest we forget', fits: and(movie, indian, kw('indian independence movement', 'british raj', 'patriotism', 'freedom fighter', 'india partition', 'partition of india', 'indian army', 'freedom', 'india-pakistan', 'war')) },
    { id: 'champions', heading: '{n} Indian Films That Made Us Stand Up', sub: 'goosebumps, every time', fits: and(movie, indian, kw('sports', 'underdog', 'biography', 'based on true story', 'cricket', 'wrestling', 'hockey')) },
  ] }, when: y => [`${y}-08-08`, `${y}-08-15`] },
  { season: { id: 'venice', name: 'Venice festival', emoji: '🦁', look: LOOK.cinema, parts: [{ id: 'lion', heading: '{n} Golden Lion Winners Worth Finding', sub: 'the best of Venice', fits: awarded(/Golden Lion/i) }] }, when: y => [`${y}-08-28`, `${y}-09-09`] },
  { season: { id: 'teachers', name: 'Teachers’ Day', emoji: '🍎', look: LOOK.warm, parts: [{ id: 'teachers', heading: '{n} Teachers Who Changed Everything', sub: 'thank one today', fits: and(movie, themeOf('teacher')) }] }, when: y => [`${y}-08-31`, `${y}-09-05`] },
  { season: { id: 'halloween', name: 'Halloween', emoji: '🎃', look: LOOK.dark, parts: [
    { id: 'critics', heading: '{n} Horror Films That Are Real Cinema', sub: 'lights off', fits: f => movie(f) && g(/horror/i)(f) && f.critics },
    { id: 'indian', heading: '{n} Indian Films to Scare You', sub: 'don’t watch alone', fits: and(movie, indian, g(/horror/i)) },
    { id: 'world', heading: '{n} Scary Films From Around the World', sub: 'screams need no subtitles', fits: f => movie(f) && g(/horror/i)(f) && f.language !== 'en' && !indian(f) },
    { id: 'funny', heading: '{n} Horror Films You Can Laugh At', sub: 'scary, but silly', fits: and(movie, g(/horror/i), g(/comedy/i)) },
    { id: 'old', heading: '{n} Horror Classics That Still Work', sub: 'made before 1980', fits: f => movie(f) && g(/horror/i)(f) && (f.year || 9999) < 1980 },
    { id: 'house', heading: '{n} Haunted Houses to Visit Tonight', sub: 'wipe your feet', fits: and(movie, kw('haunted house', 'haunting', 'ghost')) },
  ] }, when: y => [`${y}-10-18`, `${y}-10-31`] },
  { season: { id: 'deepavali', name: 'Deepavali', emoji: '🪔', look: LOOK.fest, parts: [
    { id: 'tamil', heading: '{n} Tamil Entertainers for Deepavali', sub: 'after the crackers', fits: and(movie, inLang('ta'), g(/action|comedy|family/i)) },
    { id: 'hindi', heading: '{n} Hindi Films for a House Full of Family', sub: 'sweets on the table', fits: and(movie, inLang('hi'), g(/family|comedy|music/i)) },
    { id: 'south', heading: '{n} South Indian Blockbusters for the Holidays', sub: 'whistles allowed', fits: f => movie(f) && ['te', 'ml', 'kn'].includes(f.language || '') && /action|adventure|comedy/i.test(f.genres) },
  ] }, when: y => before(moon(0, `${y}-10-16`, `${y}-11-14`), 6, 2) },
  { season: { id: 'children', name: 'Children’s Day', emoji: '🧒', look: LOOK.fest, parts: [{ id: 'kids', heading: '{n} Films Every Child Should See', sub: 'and every grown-up', fits: and(movie, g(/family/i), themeOf('childhood')) }, { id: 'eyes', heading: '{n} Films That Remember Being a Child', sub: 'for grown-ups', fits: and(movie, not(g(/family/i)), themeOf('childhood')) }] }, when: y => [`${y}-11-08`, `${y}-11-14`] },
];
export function seasonsOn(date: string): Array<Season & { until: string }> {
  const y = Number(date.slice(0, 4));
  return SEASONS.flatMap(({ season, when }) => [y - 1, y].flatMap(yy => { const w = when(yy); return w && date >= w[0] && date <= w[1] ? [{ ...season, until: w[1] }] : []; }));
}
/** a season's ideas; the id carries the year, so next Christmas may have them again (with that year's films and scores) */
export function seasonIdeas(date: string, films: Film[]): Idea[] {
  return seasonsOn(date).flatMap(s => s.parts.flatMap(p => {
    const list = films.filter(f => f.score >= 64 && p.fits(f)).sort(byWorth);
    return list.length >= (p.min || 5) ? [{ id: `season-${s.id}-${p.id}-${s.until.slice(0, 4)}`, type: 'season' as const, subject: `season-${s.id}-${p.id}`, kind: list[0].kind, emoji: s.emoji, kicker: `${s.name} special`, heading: p.heading, sub: p.sub, films: list.slice(0, 20).map(f => f.id), look: s.look, because: `${s.name}: until ${s.until}` }] : [];
  }));
}

// ───────────────────────── people in the news ─────────────────────────
export interface Death { name: string; age: number | null; on: string; what: string }
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Wikipedia's "Deaths in <month> <year>": film people only, with the day they died */
export function parseDeaths(wikitext: string, year: number, monthName?: string): Death[] {
  const out: Death[] = []; let month = monthName ? MONTHS.indexOf(monthName) + 1 : 0; let day = 0;
  for (const line of wikitext.split('\n')) {
    const h = line.match(/^(={2,4})\s*(.+?)\s*\1/);
    if (h) { const mi = MONTHS.findIndex(m => h[2].startsWith(m)); if (mi >= 0) { month = mi + 1; day = 0; } else if (/^\d{1,2}$/.test(h[2])) day = Number(h[2]); continue; }
    const m = line.match(/^\*\s*\[\[([^\]|]+)(?:\|([^\]]+))?\]\],\s*(\d{1,3})?,?\s*(.*)$/);
    if (!m || !month || !day) continue;
    const what = m[4].replace(/<ref[\s\S]*$/, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/''+/g, '');
    if (!/\b(actor|actress|film|filmmaker|director|composer|cinematographer|screenwriter|playback singer|producer)\b/i.test(what)) continue;
    out.push({ name: (m[2] || m[1]).replace(/\s*\(.*\)$/, ''), age: m[3] ? Number(m[3]) : null, on: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`, what: what.slice(0, 160) });
  }
  return out;
}
const TRUSTED = /\b(BBC|Reuters|Associated Press|AP News|Guardian|New York Times|Washington Post|Los Angeles Times|Variety|Hollywood Reporter|Deadline|CNN|NPR|Al Jazeera|The Hindu|Indian Express|Times of India|Hindustan Times|NDTV|India Today|Financial Times|Wall Street Journal|WSJ|Time|Rolling Stone|Le Monde|Telegraph|Independent|IndieWire|Sky News|CBS News|NBC News|ABC News|Deccan Herald|The News Minute|News18|Mint|Entertainment Weekly|People)\b/i;
/** trusted outlets whose headline says that this person died */
export function outletsSaying(rss: string, name: string): string[] {
  const last = name.split(' ').pop()!.toLowerCase(); const un = (s: string) => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"');
  const out = new Set<string>();
  for (const item of rss.split('<item>').slice(1)) {
    const title = un(item.match(/<title>([\s\S]*?)<\/title>/)?.[1] || ''); const src = un(item.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || title.split(' - ').pop() || '').trim();
    if (title.toLowerCase().includes(last) && /\b(dies|died|dead|death|passes away|passed away|obituary|remembered|remembering|remembers|remember|appreciation|tributes?|\d{4}\s?[-–]\s?20\d\d)\b/i.test(title) && !/\b(hoax|fake|not dead|rumou?rs?|alive|denies)\b/i.test(title) && TRUSTED.test(src)) out.add(src);
  }
  return [...out];
}

/** film links inside a critics' list article: table rows, list items and italic titles — the page names, for an exact match by IMDb id */
export function listLinks(wikitext: string): string[] {
  const body = wikitext.replace(/<ref[^>]*\/>/g, '').replace(/<ref[\s\S]*?<\/ref>/g, '').split(/^==+\s*(?:See also|References|Notes|External links|Further reading)\s*==+/im)[0];
  const out = new Set<string>();
  for (const m of body.matchAll(/''+\s*(?:\{\{[^{}|]*\|)?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) out.add(m[1].trim());
  for (const line of body.split('\n')) if (/^\s*[|!*#]/.test(line)) for (const m of line.matchAll(/\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]/g)) out.add(m[1].trim());
  return [...out].filter(t => t && !/^(File|Image|Category|Template|Wikipedia|List of)\b/i.test(t) && !/^\d{4}( in film)?$/.test(t));
}
export const withCount = (heading: string, n: number) => n >= 3 ? heading.replace('{n}', String(n)) : heading.replace('{n} ', '');
