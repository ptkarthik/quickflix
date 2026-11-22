/** Today's ready-made Character Spotlights: which titles to take characters from (pure, so it can be tested). */

export type DailySlot = 'new' | 'legend-india' | 'legend-world' | 'series' | 'on-this-day';
export const SLOT_LABEL: Record<DailySlot, string> = {
  new: 'New this week',
  'legend-india': 'Indian legend',
  'legend-world': 'World legend',
  series: 'Legend series',
  'on-this-day': 'On this day',
};
export const INDIAN = ['ta', 'te', 'ml', 'kn', 'hi', 'bn', 'mr'];

export interface Candidate {
  slot: DailySlot;
  kind: 'movie' | 'tv';
  tmdbId: number;
  title: string;
  year: number | null;
  language: string | null;
  poster: string | null;
  /** why it's in today's set, e.g. "New on Netflix · 21 Nov" or "Released 30 years ago today" */
  reason: string;
}

/** Days since 1 Jan 2020 — the rotation index (the same date always gives the same picks). */
export const dayIndex = (date: string) => Math.floor((Date.parse(`${date}T00:00:00Z`) - Date.parse('2020-01-01T00:00:00Z')) / 86400000);

/** Pick `n` from a ranked list, rotating with the day, skipping titles used recently. */
export function rotate<T extends { tmdbId: number }>(list: T[], date: string, n: number, recent: Set<number>, salt = 0): T[] {
  const fresh = list.filter(x => !recent.has(x.tmdbId));
  const pool = fresh.length >= n ? fresh : list;
  if (!pool.length) return [];
  const start = ((dayIndex(date) * 7 + salt * 13) % pool.length + pool.length) % pool.length;
  const out: T[] = [];
  for (let i = 0; i < pool.length && out.length < n; i++) {
    const x = pool[(start + i * 3) % pool.length];
    if (!out.some(o => o.tmdbId === x.tmdbId)) out.push(x);
  }
  return out;
}

/**
 * New releases worth a spotlight: released within the last `back` days or the next `ahead` days, Tamil first, then
 * the closest to today; one per film (a film's dubs are the same film).
 */
export function newReleases<T extends { tmdbId: number; releaseDate: string | null; language: string | null }>(rows: T[], date: string, opts: { back?: number; ahead?: number; n?: number } = {}): T[] {
  const back = opts.back ?? 14, ahead = opts.ahead ?? 3;
  const today = Date.parse(`${date}T00:00:00Z`);
  const near = rows
    .filter(r => r.releaseDate && /^\d{4}-\d{2}-\d{2}/.test(r.releaseDate))
    .map(r => ({ r, d: (Date.parse(`${r.releaseDate!.slice(0, 10)}T00:00:00Z`) - today) / 86400000 }))
    .filter(x => x.d >= -back && x.d <= ahead)
    .sort((a, b) => Number(b.r.language === 'ta') - Number(a.r.language === 'ta') || Math.abs(a.d) - Math.abs(b.d));
  const seen = new Set<number>();
  const out: T[] = [];
  for (const { r } of near) {
    if (seen.has(r.tmdbId)) continue;
    seen.add(r.tmdbId);
    out.push(r);
    if (out.length >= (opts.n ?? 3)) break;
  }
  return out;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const shortDate = (d: string) => `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]}`;
/** "Released 30 years ago today" */
export const anniversary = (releaseDate: string, date: string) => {
  const y = Number(date.slice(0, 4)) - Number(releaseDate.slice(0, 4));
  return y > 0 ? `Released ${y} year${y === 1 ? '' : 's'} ago today (${shortDate(releaseDate)} ${releaseDate.slice(0, 4)})` : 'Released today';
};

/** The day in India (the reviewer's day), YYYY-MM-DD. */
export const indiaDate = (now = new Date()) => new Date(now.getTime() + 5.5 * 3600000).toISOString().slice(0, 10);
