/**
 * The cover library: which functionality gets which covers. Each catalog belongs to one functionality only —
 * series never get movie covers, characters never get release covers, and so on.
 */
import { CoverDomain, CoverSpec, Domain, catalog } from './engine';
import { OTT_MOVIE, OTT_SERIES } from './domains/streaming';
import { CINEMA, WORLD_MOVIE, WORLD_SERIES } from './domains/theatre-world';
import { CHARACTER, NEWS, ON_THIS_DAY } from './domains/people-news';

export * from './engine';

export const DOMAINS: Record<CoverDomain, Domain> = {
  'ott-movie': OTT_MOVIE, 'ott-series': OTT_SERIES, cinema: CINEMA, 'world-movie': WORLD_MOVIE, 'world-series': WORLD_SERIES,
  character: CHARACTER, news: NEWS, onthisday: ON_THIS_DAY,
};

const cache = new Map<CoverDomain, CoverSpec[]>();
/** the ~100 covers of a functionality (built once) */
export function coversOf(d: CoverDomain): CoverSpec[] {
  if (!cache.has(d)) cache.set(d, catalog(DOMAINS[d], 100));
  return cache.get(d)!;
}
export const specById = (d: CoverDomain, id: string | null | undefined) => (id ? coversOf(d).find(s => s.id === id) || null : null);

/** a desk post → its cover functionality: series posts (every title a series) get series covers */
export function deskDomain(kind: 'ott' | 'cinema' | 'world', contentTypes: Array<string | null | undefined>): CoverDomain {
  const series = contentTypes.length > 0 && contentTypes.every(t => t === 'tv');
  if (kind === 'cinema') return 'cinema';
  if (kind === 'world') return series ? 'world-series' : 'world-movie';
  return series ? 'ott-series' : 'ott-movie';
}

/** "Fri 5 Dec 2026" pieces for calendar-style covers */
export function dateParts(iso: string | null | undefined): { date: string | null; day: string | null; month: string | null } {
  if (!iso) return { date: null, day: null, month: null };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: null, day: null, month: null };
  return {
    date: d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }),
    day: String(d.getDate()),
    month: d.toLocaleDateString('en-IN', { month: 'short' }),
  };
}
