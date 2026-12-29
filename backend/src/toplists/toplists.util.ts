/**
 * Top lists from the filters you choose ("Tamil" + "Crime"): one honest score per title from every source we can read, then many
 * different lists (angles) and wordings from it. Every angle is a fact (year, length, director, theme, where it streams), never a guess.
 */
export const TOP_SECTIONS = ['world', 'ott', 'cinema', 'characters', 'trends', 'onthisday'] as const;
export type TopSection = (typeof TOP_SECTIONS)[number];
export const SIZES = [5, 7, 10] as const;
export const INDIAN = new Set(['ta', 'te', 'ml', 'kn', 'hi', 'mr', 'bn', 'pa', 'gu', 'or', 'as', 'ur']);

export interface TopFilter { kind: 'movie' | 'tv'; languages: string[]; genres: string[]; platform: string; country: string; yearFrom: number | null; yearTo: number | null }
export interface SavedFilter { id: string; section: TopSection; name: string; filter: TopFilter; size: number }

const words = (x: unknown, max: number) => (Array.isArray(x) ? [...new Set(x.map(v => String(v).trim()).filter(v => v && v.length <= 40))].slice(0, max) : []);
const yearOf = (x: unknown) => { const n = Number(x); return Number.isInteger(n) && n >= 1900 && n <= 2100 ? n : null; };
/** whatever the page sends → a clean filter */
export function cleanFilter(x: Partial<Record<keyof TopFilter, unknown>> | null | undefined): TopFilter {
  const f = x || {};
  return {
    kind: f.kind === 'tv' ? 'tv' : 'movie', languages: words(f.languages, 6).filter(l => /^[a-z]{2}$/.test(l)).sort(), genres: words(f.genres, 3).sort(),
    platform: typeof f.platform === 'string' ? f.platform.slice(0, 40) : '', country: typeof f.country === 'string' && /^[A-Z]{2}$/.test(f.country) ? f.country : '', ...years(yearOf(f.yearFrom), yearOf(f.yearTo)),
  };
}
/** "from 2020 to 2015" is meant the other way round */
const years = (a: number | null, b: number | null) => (a && b && a > b ? { yearFrom: b, yearTo: a } : { yearFrom: a, yearTo: b });
export const hash = (s: string) => { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0)!; h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0; };
export const filterKey = (section: string, f: TopFilter) => hash(JSON.stringify([section, f.kind, f.languages, f.genres, f.platform, f.country, f.yearFrom, f.yearTo])).toString(36);

const langName = (c: string) => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(c) || c; } catch { return c; } };
const regionName = (c: string) => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(c) || c; } catch { return c; } };
const GENRE_WORD: Record<string, string> = { 'Science Fiction': 'Sci-Fi', Romance: 'Romantic', History: 'Historical', Animation: 'Animated', 'Action & Adventure': 'Action', 'Sci-Fi & Fantasy': 'Sci-Fi & Fantasy', 'War & Politics': 'War' };
const genreWord = (g: string) => GENRE_WORD[g] || g;
/** "Romantic Crime", "Crime Thriller": the describing words first */
const ORDER = ['Romance', 'History', 'Animation', 'Family', 'Action', 'Action & Adventure', 'Adventure', 'War', 'War & Politics', 'Science Fiction', 'Sci-Fi & Fantasy', 'Fantasy', 'Horror', 'Crime', 'Mystery', 'Music', 'Comedy', 'Thriller', 'Drama', 'Documentary'];
const ordered = (gs: string[]) => [...gs].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
/** the filter in words: "Tamil Crime Films", "Korean Thriller Series" */
export function whatOf(f: TopFilter): { lead: string; noun: string; all: string } {
  const lang = f.languages.length ? f.languages.length > 2 ? (f.languages.every(l => INDIAN.has(l)) ? 'Indian' : '') : f.languages.map(langName).join(' & ') : '';
  const lead = [lang, ...ordered(f.genres).map(genreWord)].filter(Boolean).join(' ');
  const noun = f.kind === 'tv' ? 'Series' : 'Films';
  return { lead, noun, all: [lead, noun].filter(Boolean).join(' ') };
}
/** the years as they stand in a heading: " of 2024", " From 2015 to 2018", " Since 2020", " Before 1990" */
export function yearsOf(f: TopFilter): string {
  if (f.yearFrom && f.yearTo) return f.yearFrom === f.yearTo ? ` of ${f.yearFrom}` : f.yearFrom % 10 === 0 && f.yearTo === f.yearFrom + 9 ? ` of the ${f.yearFrom}s` : ` From ${f.yearFrom} to ${f.yearTo}`;
  return f.yearFrom ? ` Since ${f.yearFrom}` : f.yearTo ? ` Before ${f.yearTo + 1}` : '';
}
export function subOf(f: TopFilter): string {
  return [f.platform && `on ${f.platform}`, f.country && `from ${regionName(f.country)}`].filter(Boolean).join(' · ');
}

// ───────────────────────── one score from every source ─────────────────────────
export interface Raw { imdb: number | null; imdbVotes: number; tmdb: number | null; tmdbVotes: number; rt: number | null; meta: number | null; /** press critics' ratings out of 5, one per outlet */ press: Array<{ who: string; of5: number }>; /** who has it on a list */ listed: Array<{ type: 'youtube' | 'news' | 'reddit' | 'poll'; name: string }>; language: string | null; year?: number | null }
export interface Scored { score: number; critics: boolean; parts: string[]; sources: number }
const pull = (value: number, n: number, usual: number, need: number) => (value * n + usual * need) / (n + need);
/**
 * Audience (IMDb, TMDB), critics (Rotten Tomatoes, Metacritic, newspapers and film sites) and how many channels, papers and polls
 * list the title. A rating from few people is pulled towards the usual one, so 9.5 from 40 votes doesn't win.
 * null = not enough to judge it by: a single small rating, or a newer film that thousands rate highly on IMDb while nobody else has
 * seen it (no critic, no list, no TMDB votes) — such votes are often pushed.
 */
export function scoreOf(r: Raw): Scored | null {
  const indian = INDIAN.has(r.language || '');
  const got: Array<[value: number, weight: number]> = []; const parts: string[] = [];
  if (r.imdb && r.imdbVotes >= 50) { got.push([pull(r.imdb * 10, r.imdbVotes, 64, indian ? 1500 : 8000), 40]); parts.push(`IMDb ${r.imdb.toFixed(1)}`); }
  if (r.rt != null) { got.push([r.rt * 0.85 + 65 * 0.15, 20]); parts.push(`Rotten Tomatoes ${r.rt}%`); }
  if (r.meta != null) { got.push([Math.min(100, r.meta + 8), 15]); parts.push(`Metacritic ${r.meta}`); }
  if (r.press.length >= 2) {
    const avg = r.press.reduce((a, b) => a + b.of5, 0) / r.press.length;
    got.push([pull(avg * 20, r.press.length, 60, 2), 20]); parts.push(`Critics ${avg.toFixed(1)}/5 (${r.press.length})`);
  }
  if (r.tmdb && r.tmdbVotes >= 10) { got.push([pull(r.tmdb * 10, r.tmdbVotes, 64, indian ? 40 : 400), 10]); parts.push(`TMDB ${r.tmdb.toFixed(1)}`); }
  const critics = r.rt != null || r.meta != null || r.press.length >= 2;
  if (!got.length || (got.length === 1 && !(r.imdb && r.imdbVotes >= 1000) && r.press.length < 2)) return null;
  if (parts.length === 1 && r.imdbVotes && r.imdbVotes < 20000 && (r.year || 0) >= 2010 && !r.listed.length && !r.press.length) return null;
  const base = got.reduce((a, [v, w]) => a + v * w, 0) / got.reduce((a, [, w]) => a + w, 0);
  const lists = new Set(r.listed.map(l => `${l.type}:${l.name}`)).size;
  if (lists) parts.push(`named on ${lists} ${lists === 1 ? 'list' : 'lists'}`);
  return { score: Math.round((base + Math.min(8, 2.5 * Math.log2(1 + lists)) - (critics ? 0 : 2)) * 10) / 10, critics, parts, sources: got.length + (lists ? 1 : 0) };
}

// ───────────────────────── which titles a list names ─────────────────────────
interface Named { key: string; title: string; year: number | null; votes: number }
const plain = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, m => (/[\u0300-\u036f]/.test(m) ? '' : m)).toLowerCase().replace(/&/g, ' and ').replace(/['’‘`]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
/**
 * The titles named in a video description or an article. Longer names go first ("Vikram Vedha" is not "Vikram"); a one-word name counts
 * only where a list names it: at the start of its own short line, or with its year. A different year = a different film.
 */
export const titlesIn = (text: string, films: Named[]) => finder(films)(text);
/** the names are prepared once, then any number of texts can be searched */
export function finder(films: Named[]): (text: string) => string[] {
  const byName = new Map<string, Named[]>();
  for (const f of films) { const p = plain(f.title); if (p.length < 3) continue; const x = byName.get(p); if (x) x.push(f); else byName.set(p, [f]); }
  // only names whose first word stands in the line are compared (thousands of names, thousands of lines)
  const byFirst = new Map<string, string[]>();
  for (const n of byName.keys()) { const w = n.split(' ', 1)[0]; const x = byFirst.get(w); if (x) x.push(n); else byFirst.set(w, [n]); }
  return text => {
  const out = new Set<string>();
  for (const raw of text.split(/\r?\n/).slice(0, 1500)) {
    const line = raw.replace(/https?:\/\/\S+/g, ' ').replace(/#[^\s#]+/g, ' ');
    if (!line.trim()) continue;
    const years = [...line.matchAll(/\b(19[2-9]\d|20\d\d)\b/g)].map(m => Number(m[1]));
    let p = ` ${plain(line)} `;
    const start = plain(line.replace(/^[^\p{L}]*?(\d{1,2}:\d\d(:\d\d)?)/u, ' ').replace(/^[\s\d\p{P}\p{S}\p{Extended_Pictographic}\uFE0F\u20E3]+/u, ''));
    const short = line.trim().length <= 70;
    const near = [...new Set(p.trim().split(' '))].flatMap(w => byFirst.get(w) || []).sort((a, b) => b.length - a.length);
    if (!near.length) continue;
    for (const n of near) {
      if (!p.includes(` ${n} `)) continue;
      const mine = byName.get(n)!;
      const dated = years.length ? mine.filter(f => f.year && years.some(y => Math.abs(y - f.year!) <= 1)) : [];
      const single = !n.includes(' ');
      const named = !single || dated.length > 0 || (short && !EVERYDAY.has(n) && (start === n || start.startsWith(`${n} `)));
      // a year in a short line belongs to the film; in a long sentence it may be about something else
      const hit = !named ? null : dated.length ? dated : years.length && short ? null : mine;
      if (hit) out.add(hit.reduce((a, b) => (b.votes > a.votes ? b : a)).key);
      p = p.split(` ${n} `).join(' | ');
    }
  }
  return [...out];
  };
}
/** one-word names that are everyday words: they count only with their year */
const EVERYDAY = new Set('new action love family friends first last best good great super hero villain boss star time life police crime thriller mass vera level home money king master party diary run home war hit hot red black white it her him you us up one two three four five'.split(' '));
/** a headline or video title that promises a list, not one film's review */
export const isList = (t: string) => /\b(top|best|must[- ]watch|greatest|underrated|hidden gems?|worth watching|to watch|to stream|add to your watchlist|recommend\w*|suggest\w*|\d+ .{0,40}\b(movies|films|thrillers|series|shows|dramas|comedies))\b/i.test(t) && !/\b(review|trailer|teaser|song|full movie|explained|box office|release[ds]?( dates?)?|releases this week|when (and|&) where)\b/i.test(t);
/** a web page's readable lines */
export const pageLines = (html: string) => html.replace(/<(script|style|noscript|svg|nav|footer|header|aside)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<\/?(p|div|li|h\d|br|tr|section|article|ul|ol)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(0x10ffff, Number(n)))).replace(/&(?:rsquo|lsquo|apos);/g, "'").replace(/&amp;/g, '&').replace(/&\w+;/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').slice(0, 60000);

// ───────────────────────── a title, ready to be put on lists ─────────────────────────
export interface TopTitle extends Scored {
  id: string; key: string; kind: 'movie' | 'tv'; title: string; year: number | null; language: string | null; genres: string[]; runtime: number | null; seasons: number | null; posterPath: string | null; status: string; overview: string;
  raw: Raw; stream: string[]; awards: string[]; directors: string[]; cast: string[]; themes: string[];
}
/** the sticker a title earned (the first that is true), in two words. It never says who the praise came from: no critics, channels or audience */
export function stickerOf(t: TopTitle, rank: number): string {
  const say = (xs: string[]) => xs[[...(t.title || t.id || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % xs.length];
  const press = t.raw.press.length ? t.raw.press.reduce((a, b) => a + b.of5, 0) / t.raw.press.length : 0;
  if (rank === 1) return 'NO. 1|PICK';
  if (t.awards.length) return 'AWARD|WINNER';
  if ((t.raw.rt ?? 0) >= 90 || (t.raw.meta ?? 0) >= 80 || (t.raw.press.length >= 3 && press >= 3.7)) return say(BRILLIANT);
  if ((t.raw.imdb ?? 0) >= 8.2 && t.raw.imdbVotes >= 5000) return say(LOVED);
  if (isGem(t)) return 'HIDDEN|GEM';
  return say(GOOD);
}
/** several ways to say each, so a post doesn't repeat one sticker; a title always gets the same one */
const BRILLIANT = ['TRULY|BRILLIANT', 'PURE|CINEMA', 'TOP|NOTCH', 'SIMPLY|SUPERB', 'A CLASS|APART'], LOVED = ['DON’T|MISS IT', 'EASY TO|LOVE', 'SO|GOOD'], GOOD = ['MUST|WATCH', 'WORTH|IT', 'WATCH|THIS'];
const isGem = (t: TopTitle) => t.score >= 68 && t.raw.imdbVotes > 0 && t.raw.imdbVotes < (INDIAN.has(t.language || '') ? 8000 : 40000);

// ───────────────────────── angles ─────────────────────────
export interface Angle { id: string; name: string; emoji: string; kicker: string; /** what the list is of: "Tamil Crime Films From the 90s" */ what: string; look: string[]; /** its own wordings, before the general ones */ own?: string[]; titles: TopTitle[] }
const MOOD: Array<[RegExp, string[]]> = [[/horror|thriller|crime|mystery|war/i, ['Black & white', 'Cool', 'Cinematic', 'Neon']], [/romance|family|comedy|kids/i, ['Warm & desi', 'Festive', 'Vintage']], [/sci|fantasy|animation|adventure/i, ['Neon', 'Cool', 'Cinematic']], [/history|western|music|documentary/i, ['Vintage', 'Black & white', 'Cinematic']]];
const lookFor = (f: TopFilter) => MOOD.find(([re]) => f.genres.some(g => re.test(g)))?.[1] || ['Cinematic', 'Neon', 'Warm & desi', 'Vintage'];
/** TMDB keyword → [id, words after the noun] */
const THEMES: Array<[RegExp, string, string, string]> = [
  [/gangster|gang war|mafia|mobster|underworld|organized crime/, 'gangsters', 'About Gangsters', '🔫'], [/revenge|vigilante/, 'revenge', 'About Revenge', '🗡'], [/serial killer/, 'serialkiller', 'With a Serial Killer', '🔪'], [/investigat|detective|police procedural|murder mystery|whodunit/, 'cases', 'With a Case to Solve', '🔍'],
  [/heist|robbery|con artist|con man/, 'heist', 'About a Heist', '💰'], [/^police|cop\b|police officer|encounter specialist/, 'cops', 'About Cops', '🚨'], [/kidnap|abduct|hostage/, 'kidnap', 'With a Kidnapping', '⛓'], [/based on true story|based on real/, 'true', 'Based on True Stories', '📰'], [/based on novel|based on book/, 'novel', 'Based on Books', '📚'],
  [/dark comedy|black comedy/, 'dark', 'With Dark Humour', '🃏'], [/courtroom|lawyer|\btrial\b/, 'court', 'Set in Court', '⚖️'], [/corruption|politic/, 'power', 'About Power and Corruption', '🏛'], [/friendship|best friend/, 'friends', 'About Friendship', '🤝'], [/father|mother|parent|sibling|brother|sister|family relation/, 'family', 'About Family', '🏠'], [/coming of age|teenage|high school|college/, 'young', 'About Growing Up', '🎒'],
  [/ghost|haunt|supernatural|possession/, 'ghosts', 'With Ghosts', '👻'], [/time travel|time loop/, 'time', 'About Time Travel', '⏳'], [/twist|psychological thriller|split personality/, 'mind', 'That Play With Your Mind', '🌀'], [/survival/, 'survival', 'About Survival', '🧗'], [/love|wedding|marriage/, 'love', 'About Love', '❤️'], [/village|rural/, 'village', 'Set in Villages', '🌾'], [/sport|cricket|boxing|football/, 'sport', 'About Sport', '🏅'], [/prison|jail/, 'prison', 'Set in Prison', '🔒'], [/war|soldier|army/, 'war', 'About War', '🎖'],
];
const by = (score: (t: TopTitle) => number) => (a: TopTitle, b: TopTitle) => score(b) - score(a) || b.score - a.score;
/** every different list these titles give; only those with at least 5 titles */
export function anglesOf(pool: TopTitle[], f: TopFilter, thisYear: number, why = '', least = 62, place = ''): Angle[] {
  const { lead, noun } = whatOf(f); const all = `${whatOf(f).all}${place}`; const look = lookFor(f); const kicker = why || 'Worth your time';
  const best = [...pool].sort((a, b) => b.score - a.score); const out: Angle[] = [];
  const add = (id: string, name: string, emoji: string, what: string, titles: TopTitle[], own?: string[], line = kicker) => { if (titles.length >= SIZES[0]) out.push({ id, name, emoji, kicker: line, what, look, own, titles: titles.slice(0, 40) }); };
  const good = best.filter(t => t.score >= least);
  add('best', 'Best of all', '🏆', all, good, place ? [`What to Watch: {n} ${all}`] : [`Top {n} ${all} of All Time`, `The Only ${all} List You Need`]);
  add('critics', 'Critics’ choice', '🎓', `Acclaimed ${all}`, best.filter(t => t.critics && t.raw).map(t => ({ t, c: criticsOnly(t) })).filter(x => x.c >= 65).sort((a, b) => b.c - a.c || b.t.score - a.t.score).map(x => x.t), [`{n} ${all} That Earned Every Bit of the Praise`], 'Highly acclaimed');
  add('audience', 'Audience favourites', '🍿', `Best-Loved ${all}`, best.filter(t => (t.raw.imdb ?? 0) >= 7).sort(by(t => pull((t.raw.imdb || 0) * 10, t.raw.imdbVotes, 64, 1500))), [`{n} ${all} You’ll Love Too`], 'Easy to love');
  add('listed', 'Most talked about', '📣', `Most Talked-About ${all}`, best.filter(t => new Set(t.raw.listed.map(l => l.name)).size >= 2).sort(by(t => new Set(t.raw.listed.map(l => l.name)).size)), [`{n} ${all} People Keep Naming`], 'Everyone is naming these');
  add('gems', 'Hidden gems', '💎', `Hidden Gems: ${all}`, best.filter(isGem), [`{n} ${all} Too Few People Saw`, `{n} Underrated ${all}`]);
  // with years chosen the heading already says them
  const dated = !!(f.yearFrom || f.yearTo);
  if (!dated) add('new', 'The last three years', '🆕', `New ${all}`, good.filter(t => (t.year || 0) >= thisYear - 2), [`The Best New ${all} (${thisYear - 2}–${thisYear})`]);
  if (!dated) add('classics', 'Classics', '📼', `Classic ${all}`, good.filter(t => t.year && t.year < 2000), [`{n} ${all} From Before 2000`]);
  if (!dated) for (let d = 1950; d <= thisYear; d += 10) add(`d${d}`, `The ${d}s`, '🗓', `${all} of the ${d}s`, good.filter(t => t.year && t.year >= d && t.year < d + 10));
  if (f.kind === 'movie') {
    add('short', 'Under two hours', '⏱', `${all} Under 2 Hours`, good.filter(t => t.runtime && t.runtime >= 60 && t.runtime < 120));
    add('long', 'Long and worth it', '🍲', `Long ${all}`, good.filter(t => t.runtime && t.runtime >= 160));
  } else {
    add('one', 'One season', '🌙', `${all} With One Season`, good.filter(t => t.seasons === 1));
    add('binge', 'Long runs', '🛋', `${all} With Three Seasons or More`, good.filter(t => (t.seasons || 0) >= 3));
  }
  add('award', 'Award winners', '🥇', `Award-Winning ${all}`, best.filter(t => t.awards.length));
  const tally = (of: (t: TopTitle) => string[]) => { const m = new Map<string, TopTitle[]>(); for (const t of good) for (const k of new Set(of(t))) m.set(k, [...(m.get(k) || []), t]); return [...m].filter(([, x]) => x.length >= SIZES[0]).sort((a, b) => b[1].length - a[1].length); };
  const id = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  if (!f.platform) for (const [p, x] of tally(t => t.stream.filter(s => !/add-on|movies and tv/i.test(s))).slice(0, 6)) add(`on${id(p)}`, `On ${p}`, '📺', `${all} on ${p}`, x, [`{n} ${all} Waiting on ${p}`], 'Streaming in India');
  for (const [g, x] of tally(t => t.genres.filter(g => !f.genres.includes(g) && g !== 'Drama')).slice(0, 6)) add(`g${id(g)}`, `${genreWord(g)} too`, '🎭', whatOf({ ...f, genres: [...f.genres, g] }).all + place, x);
  for (const [d, x] of tally(t => t.directors).slice(0, 5)) add(`by${id(d)}`, d, '🎬', `${all} by ${d}`, x);
  for (const [a, x] of tally(t => t.cast).slice(0, 8)) add(`with${id(a)}`, a, '🌟', `${all} With ${a}`, x);
  for (const [re, k, w, emoji] of THEMES) if (!(k === 'war' && f.genres.includes('War')) && !(k === 'love' && f.genres.includes('Romance'))) add(`t${k}`, w, emoji, `${all} ${w}`, good.filter(t => t.themes.some(x => re.test(x))));
  if (f.languages.length !== 1) for (const [l, x] of tally(t => (t.language ? [t.language] : [])).slice(0, 8)) add(`l${l}`, langName(l), '🗣', `${[langName(l), ...f.genres.map(genreWord)].join(' ')} ${noun}${place}`, x);
  return out;
}
function criticsOnly(t: TopTitle): number {
  const xs = [t.raw.rt, t.raw.meta != null ? t.raw.meta + 8 : null, t.raw.press.length >= 2 ? pull(t.raw.press.reduce((a, b) => a + b.of5, 0) / t.raw.press.length * 20, t.raw.press.length, 60, 2) : null].filter((x): x is number => x != null);
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

/** how a list can be said; {n} = how many, {w} = what ("Tamil Crime Films Under 2 Hours") */
export const WORDINGS = [
  'Top {n} {w}', 'Top {n} {w}, Ranked', '{n} {w} You Can’t Skip', '{n} {w} for Tonight', '{n} {w} Worth Your Weekend', 'Start Here: {n} {w}', '{n} {w} to Watch Before You Scroll On', 'Your Watchlist: {n} {w}', '{n} {w} Everyone Should See Once', 'How Many Have You Seen? {n} {w}',
  '{n} {w}, No Fillers', 'Countdown: {n} {w}', '{n} {w} to Send to a Friend', 'The {n} {w} We’d Watch Again', 'Save This: {n} {w}', '{n} {w}: Which Is Your No. 1?', 'Rate These {n} {w}', '{n} {w}, One Long Weekend', 'Only {n}: {w}', '{n} {w}, Best First',
  'New Here? {n} {w} to Begin With', 'Tonight’s Shortlist: {n} {w}', 'Movie Night Sorted: {n} {w}', 'Tag a Friend: {n} {w}', 'Not Seen These? {n} {w}', '{n} {w}: Vote for Yours', '{w}: Our Best {n}', '{n} {w}, Zero Regrets', '{n} Nights, {n} {w}', '{n} {w} That Earned Their Score', 'Seen All {n}? {w}', 'Pick One Tonight: {n} {w}',
];
export interface TopList { id: string; angle: string; angleName: string; emoji: string; kicker: string; heading: string; sub: string; size: number; look: string[]; titles: TopTitle[] }
/** "… Films About Cops to Begin With" reads badly: a subject that ends in its own words takes only wordings that end with it */
const ends = (a: Angle, w: string) => /(Films|Series)$/.test(a.what) || /\{w\}($|[,:])/.test(w);
const wordingsOf = (a: Angle) => [...(a.own || []), ...WORDINGS.filter(w => ends(a, w)).map(w => w.replace(/\{w\}/g, a.what))].filter(h => h.length <= 72);
const FIRST = 60; // a list's id holds the number of its wording
/** how many different posts these angles make */
export const countLists = (angles: Angle[]) => angles.reduce((n, a) => n + wordingsOf(a).length * SIZES.filter(s => a.titles.length >= s).length, 0);
/**
 * One list per angle for this day and round, in a wording that was not used yet. An angle whose titles are nearly the same as a list
 * already chosen is left for a later round. `size` 7 with only 6 titles isn't made (never filled up with weak ones).
 */
export function listsOf(angles: Angle[], o: { key: string; size: number; seed: string; round: number; used: Set<string>; sub: string }): TopList[] {
  const out: TopList[] = [];
  for (const a of angles) {
    if (a.titles.length < o.size) continue;
    const titles = a.titles.slice(0, o.size); const same = (x: TopList) => x.titles.filter(t => titles.some(y => y.id === t.id)).length;
    if (out.some(x => same(x) === o.size)) continue;
    const ws = wordingsOf(a); const from = hash(`${o.seed}|${a.id}`) + o.round;
    for (let i = 0; i < ws.length; i++) {
      const w = (from + i) % ws.length; const id = `${o.key}-${a.id}-${o.size}-h${w % FIRST}`;
      if (o.used.has(id)) continue;
      out.push({ id, angle: a.id, angleName: a.name, emoji: a.emoji, kicker: a.kicker, heading: ws[w].replace(/\{n\}/g, String(o.size)), sub: o.sub, size: o.size, look: a.look, titles });
      break;
    }
  }
  return out;
}
