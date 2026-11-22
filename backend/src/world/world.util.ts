/**
 * Pure helpers for the World Movies & Series database (TMDB + OMDb mapping, rating choice).
 * Rewritten from global-movie-intelligence with its accuracy bugs removed:
 *  - TMDB's rating is never stored or shown as "IMDb";
 *  - no invented "regional" scores;
 *  - no AI-written verdicts / praise / criticism.
 */

export type WorldKind = 'movie' | 'tv';

export interface WorldFacts {
  imdbId?: string | null;
  title: string;
  originalTitle?: string | null;
  year?: number | null;
  releaseDate?: string | null;
  language?: string | null;
  countries?: string | null;
  genres?: string | null;
  overview?: string | null;
  posterPath?: string | null;
  backdropPath?: string | null;
  runtime?: number | null;
  seasons?: number | null;
  episodes?: number | null;
  seriesType?: string | null;
  tvStatus?: string | null;
  people?: string | null;
  tmdbRating?: number | null;
  tmdbVotes?: number | null;
  popularity?: number | null;
  providersIn?: string | null;
}

/** TMDB / JustWatch provider names → the names used across this app. */
const PROVIDER_ALIASES: Array<[RegExp, string]> = [
  [/^netflix/i, 'Netflix'],
  [/^amazon prime video|^prime video/i, 'Prime Video'],
  [/hotstar|^jio ?cinema|^jiohotstar/i, 'JioHotstar'],
  [/^sony ?liv/i, 'SonyLIV'],
  [/^zee ?5/i, 'ZEE5'],
  [/^aha\b/i, 'Aha'],
  [/^sun ?nxt/i, 'Sun NXT'],
  [/^manorama ?max/i, 'ManoramaMAX'],
  [/^etv ?win/i, 'ETV Win'],
  // only the subscription is Apple TV+; plain "Apple TV" is the rent / buy store
  [/^apple tv(?:\+| plus)/i, 'Apple TV+'],
  [/^lionsgate ?play/i, 'Lionsgate Play'],
  [/^(amazon )?mx ?player/i, 'Amazon MX Player'],
  [/^hoichoi/i, 'Hoichoi'],
  [/^chaupal/i, 'Chaupal'],
  [/^simply south/i, 'Simply South'],
  [/^youtube/i, 'YouTube'],
];
const aliasOf = (name: string) => PROVIDER_ALIASES.find(([re]) => re.test(name.trim()))?.[1] || name.trim();
/** One name per service; a channel bought on top of Prime / Apple TV keeps saying so ("Lionsgate Play (Prime add-on)"). */
export const normalizeProvider = (name: string) => {
  const n = name.replace(/\s+/g, ' ').trim();
  if (/^Amazon Prime Video Free with Ads$/i.test(n)) return 'Prime Video (free with ads)';
  const ch = /^(.*?) (Amazon|Apple TV) Channel$/i.exec(n);
  return ch ? `${aliasOf(ch[1])} (${/amazon/i.test(ch[2]) ? 'Prime' : 'Apple TV'} add-on)` : aliasOf(n.replace(/ (basic|standard)? ?with ads$/i, ''));
};

export interface Provider {
  name: string;
  /** stream = subscription, free = free/with ads, rent, buy */
  type: 'stream' | 'free' | 'rent' | 'buy';
}

/** "Where to watch in India" from TMDB's watch/providers (JustWatch data). Streaming first, de-duplicated. */
export function indiaProviders(wp: any): Provider[] {
  const inr = wp?.results?.IN;
  if (!inr) return [];
  const out: Provider[] = [];
  const add = (list: any[] | undefined, type: Provider['type']) => {
    for (const p of list || []) {
      const name = normalizeProvider(String(p?.provider_name || ''));
      if (name && !out.some(o => o.name === name)) out.push({ name, type });
    }
  };
  add(inr.flatrate, 'stream');
  add(inr.free, 'free');
  add(inr.ads, 'free');
  add(inr.rent, 'rent');
  add(inr.buy, 'buy');
  return out;
}

const yearOf = (d?: string | null) => (d && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null);
const nz = <T>(v: T | undefined | null | '' | 0): T | null => (v === undefined || v === null || v === '' || v === 0 ? null : (v as T));

/** Maps a TMDB /movie/{id} or /tv/{id} response (with external_ids, watch/providers, credits) to our facts. */
export function mapTmdbDetails(kind: WorldKind, d: any): WorldFacts {
  const date = kind === 'movie' ? d.release_date : d.first_air_date;
  const countries: string[] = (d.origin_country?.length ? d.origin_country : (d.production_countries || []).map((c: any) => c.iso_3166_1)).filter(Boolean);
  const people =
    kind === 'movie'
      ? (d.credits?.crew || []).filter((c: any) => c.job === 'Director').map((c: any) => c.name).slice(0, 2)
      : (d.created_by || []).map((c: any) => c.name).slice(0, 3);
  const providers = indiaProviders(d['watch/providers']);
  return {
    imdbId: nz(kind === 'movie' ? d.imdb_id : d.external_ids?.imdb_id),
    title: (kind === 'movie' ? d.title : d.name) || d.original_title || d.original_name,
    originalTitle: nz(kind === 'movie' ? d.original_title : d.original_name),
    year: yearOf(date),
    releaseDate: nz(date),
    language: nz(d.original_language),
    countries: countries.length ? [...new Set(countries)].join(',') : null,
    genres: (d.genres || []).map((g: any) => g.name).join(',') || null,
    overview: nz(d.overview?.trim()),
    posterPath: nz(d.poster_path),
    backdropPath: nz(d.backdrop_path),
    runtime: kind === 'movie' ? nz(d.runtime) : nz(d.episode_run_time?.[0]),
    seasons: kind === 'tv' ? nz(d.number_of_seasons) : null,
    episodes: kind === 'tv' ? nz(d.number_of_episodes) : null,
    seriesType: kind === 'tv' ? nz(d.type) : null,
    tvStatus: kind === 'tv' ? nz(d.status) : null,
    people: people.length ? people.join(', ') : null,
    tmdbRating: typeof d.vote_average === 'number' && d.vote_count > 0 ? Math.round(d.vote_average * 10) / 10 : null,
    tmdbVotes: typeof d.vote_count === 'number' ? d.vote_count : null,
    popularity: typeof d.popularity === 'number' ? d.popularity : null,
    providersIn: JSON.stringify(providers),
  };
}

/** Maps one TMDB /discover or /search result (lighter: genre ids, no providers). */
export function mapTmdbListItem(kind: WorldKind, d: any, genreNames: Record<number, string>): WorldFacts {
  const date = kind === 'movie' ? d.release_date : d.first_air_date;
  return {
    title: (kind === 'movie' ? d.title : d.name) || d.original_title || d.original_name,
    originalTitle: nz(kind === 'movie' ? d.original_title : d.original_name),
    year: yearOf(date),
    releaseDate: nz(date),
    language: nz(d.original_language),
    countries: d.origin_country?.length ? d.origin_country.join(',') : null,
    genres: (d.genre_ids || []).map((id: number) => genreNames[id]).filter(Boolean).join(',') || null,
    overview: nz(d.overview?.trim()),
    posterPath: nz(d.poster_path),
    backdropPath: nz(d.backdrop_path),
    tmdbRating: typeof d.vote_average === 'number' && d.vote_count > 0 ? Math.round(d.vote_average * 10) / 10 : null,
    tmdbVotes: typeof d.vote_count === 'number' ? d.vote_count : null,
    popularity: typeof d.popularity === 'number' ? d.popularity : null,
  };
}

export interface OmdbRatings {
  imdbRating: number | null;
  imdbVotes: number | null;
  rtCritics: number | null;
}

/** OMDb response → ratings. "N/A" means unknown, never zero. */
export function parseOmdb(body: any): OmdbRatings | null {
  if (!body || body.Response !== 'True') return null;
  const rating = Number.parseFloat(body.imdbRating);
  const votes = Number.parseInt(String(body.imdbVotes || '').replace(/,/g, ''), 10);
  const rt = (body.Ratings || []).find((r: any) => r.Source === 'Rotten Tomatoes')?.Value;
  const rtNum = rt ? Number.parseInt(String(rt), 10) : NaN;
  return {
    imdbRating: Number.isFinite(rating) ? rating : null,
    imdbVotes: Number.isFinite(votes) ? votes : null,
    rtCritics: Number.isFinite(rtNum) ? rtNum : null,
  };
}

/** Minimum IMDb votes before the IMDb number is trusted for ranking (fewer → use TMDB if it has more votes). */
export const MIN_IMDB_VOTES = 50;

/** Which rating a title is shown and ranked by — always labelled with its source. */
export function chooseScore(t: { imdbRating?: number | null; imdbVotes?: number | null; tmdbRating?: number | null; tmdbVotes?: number | null }) {
  if (t.imdbRating != null && (t.imdbVotes ?? 0) >= MIN_IMDB_VOTES) return { score: t.imdbRating, scoreSource: 'IMDb', scoreVotes: t.imdbVotes ?? null };
  if (t.tmdbRating != null) return { score: t.tmdbRating, scoreSource: 'TMDB', scoreVotes: t.tmdbVotes ?? null };
  if (t.imdbRating != null) return { score: t.imdbRating, scoreSource: 'IMDb', scoreVotes: t.imdbVotes ?? null };
  return { score: null, scoreSource: null, scoreVotes: null };
}

/** TV entries that are not series in the "watch a show" sense. */
export const NON_SCRIPTED_TV = ['Reality', 'News', 'Talk Show', 'Documentary'];

/**
 * "Best rated" order. A plain average lets a 9.9 from 5 votes beat Mirzapur, so the score is pulled toward an
 * average (6.5) until it has enough votes: IMDb needs ~3,000, TMDB ~50 (TMDB has far fewer voters).
 * New releases (this year / last year) need far more — opening-week fan voting puts 5,000-vote films at 9.8–10,
 * above The Shawshank Redemption — so they need ~25,000 on IMDb (IMDb's own Top 250 bar) and ~500 on TMDB.
 */
export const RANK_VERSION = 2;
export function rankOf(score?: number | null, votes?: number | null, source?: string | null, year?: number | null, thisYear = new Date().getFullYear()): number | null {
  if (score == null) return null;
  const v = Math.max(0, votes ?? 0);
  const fresh = year != null && year >= thisYear - 1;
  const m = source === 'IMDb' ? (fresh ? 25000 : 3000) : fresh ? 500 : 50;
  const C = 6.5;
  return Math.round(((v / (v + m)) * score + (m / (v + m)) * C) * 1000) / 1000;
}

/** chooseScore + its ranking value, for writing to the database. */
export function scoreFields(t: Parameters<typeof chooseScore>[0] & { year?: number | null }) {
  const s = chooseScore(t);
  return { ...s, rank: rankOf(s.score, s.scoreVotes, s.scoreSource, t.year) };
}

// ───────────────────────── hidden gems ─────────────────────────

/** "Demon Slayer: Mt. Natagumo Arc" → "demon slayer" · "Toy Story 3" → "toy story" (titles that share it are one franchise). */
export function franchiseKey(title: string): string {
  const t = (title || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').trim();
  const head = t.split(/\s*(?::|\s[-–—]|\(|\bpart\b|\bchapter\b)/)[0];
  return head.replace(/\s+(\d+|ii|iii|iv|v|vi)$/, '').replace(/[^a-z0-9 ]+/g, '').replace(/\s+/g, ' ').trim();
}

/** Sequel-looking titles: "… 2", "… III", "… Part Two", "… Chapter 2". */
export const looksLikeSequel = (title: string) => /\s(\d|ii|iii|iv|vi?)$|\bpart (\d|two|three|four|ii|iii)\b|\bchapter (\d|two|three|ii|iii)\b/i.test((title || '').trim());

export const GEM_MIN_VOTES = 300; // fewer IMDb votes than this → rating not reliable yet
export const GEM_MAX_VOTES = 150000; // more than this → "everyone has seen it"

/**
 * Hidden-gem order: a high IMDb rating that's reliable (votes ≥ 300) but from a title that isn't famous
 * (≤ 150K votes, extra credit the fewer people know it) and isn't a franchise entry / sequel. null = not a gem.
 * 8.0 with 3K votes ≈ 7.5 · 8.0 with 20K ≈ 7.9 · 8.0 with 100K ≈ 7.6 (fame penalty) · 8.5 with 400 ≈ 6.9 (not enough votes yet).
 */
const INDIAN = new Set(['ta', 'te', 'ml', 'kn', 'hi', 'bn', 'mr', 'pa', 'gu', 'or', 'as', 'ur']);

export function gemScoreOf(
  t: { imdbRating: number | null; imdbVotes: number | null; franchise: boolean; language?: string | null; year?: number | null },
  thisYear = new Date().getFullYear(),
): number | null {
  const r = t.imdbRating;
  const v = t.imdbVotes || 0;
  if (r == null || t.franchise || v < GEM_MIN_VOTES || r < 6.8) return null;
  // the audience is in India: an Indian film with 15K+ IMDb votes is already well known here
  const indian = INDIAN.has(t.language || '');
  if (v > (indian ? 15000 : GEM_MAX_VOTES)) return null;
  // a 9.3+ from under 10K votes is usually fan-voting, not a gem
  if (r >= 9.3 && v < 10000) return null;
  // new releases' ratings haven't settled (opening-week fans) — trust them less
  const fresh = t.year != null && t.year >= thisYear - 1;
  const m = fresh ? 5000 : 1500;
  const bayes = (v * r + m * 6.5) / (v + m);
  const knownAt = indian ? 4000 : 25000;
  const fame = v > knownAt ? 0.6 * Math.log10(v / knownAt) : 0;
  return Math.round((bayes - fame) * 1000) / 1000;
}

/** Shorter award names for slides/captions. */
export const shortAward = (a: string) =>
  a.replace(/^Academy Award for /, 'Oscar: ').replace(/^Golden Globe Award for /, 'Golden Globe: ').replace(/^BAFTA Award for /, 'BAFTA: ').replace(/ Award for Best Animated Feature( Film)?$/, ' (animation)').replace(/^Annecy Cristal for a Feature Film$/, 'Annecy Cristal').trim();
