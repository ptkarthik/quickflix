import { apiFetch } from './api';
import type { MoodAbout, MoodSection } from './moods';
import type { Desk, ReadyInput } from './readyPosts';
import { KEEP_PERIOD, themeFor } from './readyPosts';

/** Top 5 / 7 / 10 ready-mades from the filters you choose (backend/src/toplists): ranked from ratings, critics, channels and polls. */
export const TOP_SIZES = [5, 7, 10] as const;
export interface TopFilter { kind: 'movie' | 'tv'; languages: string[]; genres: string[]; platform: string; country: string; yearFrom: number | null; yearTo: number | null }
export const NO_FILTER: TopFilter = { kind: 'movie', languages: [], genres: [], platform: '', country: '', yearFrom: null, yearTo: null };
export interface SavedFilter { id: string; section: MoodSection; name: string; filter: TopFilter; size: number }
export interface TopTitle { id: string; title: string; year: number | null; language: string | null; posterPath: string | null; status: string; score: number; critics: boolean; parts: string[]; listed: string[]; stream: string[]; sticker: string }
export interface TopPost { id: string; desk: Desk; angle: string; angleName: string; emoji: string; kicker: string; heading: string; sub: string; size: number; look: string[]; titles: TopTitle[] }
export interface TopData {
  section: MoodSection; filter: TopFilter; size: number; what: string; matching: number; unrated: number; possible: number; sizes: number[]; posts: TopPost[]; reading: { step: string; done: number; total: number } | null;
  sources: { youtube: boolean; news: boolean; reddit: boolean }; lists: Array<{ type: string; name: string; title: string; url: string; count: number }>; read: { reviews: number; outlets: number; rt: number; meta: number };
}
interface Facet { value: string; n: number }
export interface TopOptions { total: number; languages: Facet[]; genres: Facet[]; countries: Facet[]; platforms: Facet[] }
export interface TopToday { own: boolean; saved: SavedFilter[]; lists: Array<{ saved: SavedFilter; post: TopPost }> }

const read = async <T,>(res: Response): Promise<T> => {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { message?: string })?.message || `Request failed (${res.status})`);
  return body as T;
};
const post = <T,>(path: string, body: unknown) => apiFetch(`/toplists/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => read<T>(r));
export const topApi = {
  options: (section: MoodSection, kind: string) => apiFetch(`/toplists/options?${new URLSearchParams({ section, kind })}`).then(r => read<TopOptions>(r)),
  today: (section: MoodSection) => apiFetch(`/toplists/today?${new URLSearchParams({ section })}`).then(r => read<TopToday>(r)),
  make: (b: { section: MoodSection; filter: TopFilter; size: number; round: number }) => post<TopData>('make', b),
  made: (ids: string[]) => post<{ ok: boolean }>('made', { ids }),
  filterOf: (id: string) => apiFetch(`/toplists/filter?${new URLSearchParams({ id })}`).then(r => read<{ filter: TopFilter | null }>(r)).then(r => r.filter),
  filters: () => apiFetch('/toplists/filters').then(r => read<SavedFilter[]>(r)),
  save: (b: { section: MoodSection; name: string; filter: TopFilter; size: number }) => post<SavedFilter[]>('filters', b),
  forget: (id: string) => post<SavedFilter[]>('filters/remove', { id }),
  about: (ids: string[], desk: Desk) => post<MoodAbout>('about', { ids, cinema: desk === 'cinema' }),
};

export const topIdOf = (templateId: string) => templateId.match(/^top-(.+)$/)?.[1] || null;
/** films or series? (from its id; null = not a top list) */
export const topKindOf = (templateId: string): 'movie' | 'tv' | null => { const m = templateId.match(/^top-[a-z]+(_tv)?-/); return m ? (m[1] ? 'tv' : 'movie') : null; };
/** where the "add titles" window starts: '' = any; several languages or genres with commas */
export interface FindStart { kind: 'movie' | 'tv'; language: string; genre: string; yearFrom: string; yearTo: string; country: string; provider: string }
export const startOf = (f: TopFilter): FindStart => ({ kind: f.kind, language: f.languages.join(','), genre: f.genres.join(','), yearFrom: f.yearFrom ? String(f.yearFrom) : '', yearTo: f.yearTo ? String(f.yearTo) : '', country: f.country, provider: f.platform });
/** for lists made before their filters were remembered: what nearly all of its titles share (one language, one year) */
export function startFrom(titles: Array<{ language: string | null; year: number | null; kind: string }>): FindStart {
  const most = (xs: string[]) => { const n = new Map<string, number>(); xs.forEach(x => n.set(x, (n.get(x) || 0) + 1)); const [v, c] = [...n].sort((a, b) => b[1] - a[1])[0] || ['', 0]; return c >= Math.max(3, titles.length * 0.7) ? v : ''; };
  const year = most(titles.map(t => String(t.year || '')));
  return { kind: most(titles.map(t => t.kind)) === 'tv' ? 'tv' : 'movie', language: most(titles.map(t => t.language || '')), genre: '', yearFrom: year, yearTo: year, country: '', provider: '' };
}
/** a filter as a link: /top-lists?section=ott&f=… */
export const filterLink = (section: MoodSection, s?: Pick<SavedFilter, 'filter' | 'size'>) => `/top-lists?${new URLSearchParams({ section, ...(s ? { f: JSON.stringify(s.filter), n: String(s.size) } : {}) })}`;

/** a list as a ready-made post. It stays until you delete it (no weekly clean-up). */
export function topPost(p: TopPost): ReadyInput {
  const templateId = `top-${p.id}`;
  return {
    templateId, periodKey: KEEP_PERIOD, group: 'My filters', emoji: p.emoji, kicker: p.kicker, heading: p.heading, subheading: p.sub, style: p.desk === 'cinema' ? 'cinema-picks' : 'world',
    itemIds: p.titles.map(t => t.id), preview: p.titles.map(t => ({ id: t.id, title: t.title, poster: t.posterPath })), themeBase: themeFor(templateId, p.look), cta: p.desk === 'cinema' ? 'watch' : 'save', numbered: true,
    status: p.desk === 'cinema' || p.titles.every(t => t.status === 'APPROVED') ? 'READY' : 'NEEDS_OK',
  };
}
