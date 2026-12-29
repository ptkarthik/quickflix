import { apiFetch } from './api';
import { cleanTexts } from './noSource';
import { todayIst } from './ott';
import type { MoodAbout, MoodSection } from './moods';
import { MAX_TITLES, ReadyInput, themeFor } from './readyPosts';

/**
 * Daily specials (backend/src/specials): seasons, tributes, birthdays, directors, critics' choices. Chosen once a day for every
 * section; an idea that was used rests for at least a year.
 */
export interface SpecialTitle { id: string; tmdbId: number; kind: string; title: string; year: number | null; language: string | null; posterPath: string | null; status: string; score: number; critics: boolean; label: string; lists: string[]; stream: string[] }
export interface Special { id: string; type: string; kind: 'movie' | 'tv'; emoji: string; kicker: string; heading: string; sub: string; look: string[]; because: string | null; urls: string[]; titles: SpecialTitle[]; usedOn?: string | null }
export interface SpecialStatus { running: boolean; step: string; done: number; total: number; error: string | null; facts: number; lists: number; awards: number; listsMissing: string[]; waiting: Array<{ name: string; on: string; why: string }> }
export interface SpecialsData { section: MoodSection; date: string; today: string; ready: boolean; specials: Special[]; seasons: Array<{ id: string; name: string; emoji: string; until: string }>; ideas: number; used: number; status: SpecialStatus }
export interface SpecialCatalogue { total: number; matching: number; types: Record<string, number>; page: number; ideas: Special[] }

const read = async <T,>(res: Response): Promise<T> => {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { message?: string })?.message || `Request failed (${res.status})`);
  return body as T;
};
const clean = (d: SpecialsData): SpecialsData => ({ ...d, specials: d.specials.map(cleanTexts) });
const post = (path: string, body: unknown = {}) => apiFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
export const specialsApi = {
  list: (section: MoodSection, date?: string) => apiFetch(`/specials?${new URLSearchParams({ section, ...(date ? { date } : {}) })}`).then(r => read<SpecialsData>(r)).then(clean),
  more: (section: MoodSection) => post('/specials/more', { section }).then(r => read<SpecialsData>(r)).then(clean),
  hide: (section: MoodSection, id: string) => post('/specials/hide', { section, id }).then(r => read<SpecialsData>(r)).then(clean),
  refresh: () => post('/specials/refresh').then(r => read<SpecialStatus>(r)),
  catalogue: (q: { type?: string; search?: string; kind?: string; page?: number }) => apiFetch(`/specials/catalogue?${new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]))}`).then(r => read<SpecialCatalogue>(r)),
  about: (ids: string[]) => post('/specials/about', { ids }).then(r => read<MoodAbout>(r)),
};

/** what kind of special it is, in the words of the page */
export const SPECIAL_TYPES: Record<string, string> = {
  tribute: 'Tributes', season: 'Seasons', birthday: 'Birthdays', remembering: 'Remembered', news: 'In the news', before: 'Before the cinema', anniversary: 'Anniversaries', director: 'Directors', gems: 'Directors’ hidden gems', actor: 'Actors', faces: 'Many faces', duo: 'Actor + director',
  composer: 'Composers', camera: 'Cinematographers', writer: 'Writers', studio: 'Studios', theme: 'Themes', award: 'Award winners', list: 'Critics’ lists', agreed: 'Everyone agrees', split: 'Critics vs audience', hidden: 'Hidden gems', country: 'Countries', language: 'Languages', decade: 'Decades', year: 'Years', short: 'Short', long: 'Long',
};

/** the few specials in a page's row: one tribute at most, then as many different kinds as there are */
export function forRow(all: Special[], kind?: 'movie' | 'tv', n = 3): Special[] {
  const mine = kind ? all.filter(s => s.kind === kind) : all;
  const tribute = mine.filter(s => s.type === 'tribute').slice(0, 1); const rest = mine.filter(s => s.type !== 'tribute');
  const first = rest.filter((s, i) => rest.findIndex(x => x.type === s.type) === i);
  return [...tribute, ...first, ...rest.filter(s => !first.includes(s))].slice(0, n);
}

export const specialIdOf = (templateId: string) => templateId.match(/^special-(.+)$/)?.[1] || null;
export const isTribute = (templateId: string) => /^special-(ott-|faces-|char-)?(tribute|remembering)-/.test(templateId);

/** a special as a ready-made post: cover, one slide per title, end slide */
export function specialPost(s: Special, today = todayIst()): ReadyInput {
  const titles = s.titles.slice(0, MAX_TITLES);
  const templateId = `special-${s.id}`;
  return {
    templateId, periodKey: today, group: 'Specials', emoji: s.emoji, kicker: s.kicker, heading: s.heading, subheading: s.sub, style: 'world',
    itemIds: titles.map(t => t.id), preview: titles.map(t => ({ id: t.id, title: t.title, poster: t.posterPath })), themeBase: themeFor(templateId, s.look), cta: 'save', numbered: !isTribute(templateId),
    status: titles.every(t => t.status === 'APPROVED') ? 'READY' : 'NEEDS_OK',
  };
}
