import { apiFetch } from './api';
import { AiCaptionCopy, displayTitle, ottCtaOf, splitTags, todayIst, weekStart } from './ott';
import { ctaOf } from './cinemaCaptions';
import { worldCtaOf } from './world';
import type { PostItem } from './postDomain';
import { Desk, MAX_TITLES, ReadyInput, langLabel, readyApi, themeFor } from './readyPosts';

/**
 * Weekday moods: "Monday blues", "Friday fright night"… A title is in a mood only when its ratings agree and several
 * different reviewers describe it in that mood's words (backend/src/moods). The post shows the story and what reviewers
 * commonly say — critics' names only in small print.
 */
export type MoodSection = 'world' | 'ott' | 'cinema' | 'characters' | 'trends' | 'onthisday';
export interface MoodTitle {
  id: string; tmdbId: number; kind: string; title: string; year: number | null; language: string | null; genres: string | null; posterPath: string | null; status: string;
  story: string; why: string; words: string[]; reviewers: number; critics: string[]; url: string | null;
  imdb: number | null; rt: number | null; meta: number | null; tmdb: number | null; releaseDate: string | null; platform: string | null; inNews: string | null;
}
export interface MoodList { id: string; day: number; dayName: string; emoji: string; kicker: string; heading: string; sub: string; kind: 'movie' | 'tv'; words: string[]; titles: MoodTitle[] }
export interface MoodStatus { running: boolean; done: number; total: number; finishedAt: string | null; error: string | null; titlesRead: number }
export interface MoodData { section: MoodSection; today: string; week: string; day: number; moods: MoodList[]; status: MoodStatus }
export type MoodAbout = Record<string, { story: string; why: string; critics: string[]; /** top lists: the sticker it earned, two short lines ("MUST|WATCH") */ sticker?: string }>;

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { message?: string })?.message || `Request failed (${res.status})`);
  return body as T;
}
export const moodsApi = {
  list: (section: MoodSection, o: { language?: string; day?: number } = {}) => {
    const q = new URLSearchParams({ section, ...(o.language ? { language: o.language } : {}), ...(o.day !== undefined ? { day: String(o.day) } : {}) });
    return apiFetch(`/moods?${q}`).then(r => json<MoodData>(r));
  },
  about: (desk: Desk, mood: string, ids: string[]) =>
    apiFetch('/moods/about', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ desk, mood, ids }) }).then(r => json<MoodAbout>(r)),
};

/** Monday first, the way a week is planned */
export const WEEK: Array<{ day: number; label: string }> = [1, 2, 3, 4, 5, 6, 0].map(day => ({ day, label: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][day] }));
export const SECTION_INFO: Record<MoodSection, { label: string; help: string; desk: Desk }> = {
  world: { label: '🌍 World movies & series', help: 'The best-agreed titles from every country. A fresh mix every week.', desk: 'world' },
  ott: { label: '📺 New on OTT', help: 'Verified titles that reached OTT in India in the last 4 months and already have reviews.', desk: 'ott' },
  cinema: { label: '🎟 In cinemas', help: 'Films from the last 2 months, not streaming yet, that already have reviews.', desk: 'cinema' },
  characters: { label: '🎭 Characters', help: 'Picked by what reviewers praise about the people in them: heroes, villains, duos, performances. Press “Characters” on a title to make a character post from that mood.', desk: 'world' },
  trends: { label: '🔥 Trending', help: 'Titles named in today’s film headlines come first, then the most looked-up ones right now.', desk: 'world' },
  onthisday: { label: '📅 On this day', help: 'Titles first released within 3 days of today’s date, in an earlier year.', desk: 'world' },
};

export const moodIdOf = (templateId: string) => templateId.match(/^mood-([a-z-]+)/)?.[1] || null;
const THEME: Record<number, string[]> = { 1: ['Warm & desi', 'Festive'], 2: ['Cinematic', 'Cool'], 3: ['Neon', 'Cool'], 4: ['Vintage', 'Black & white'], 5: ['Black & white', 'Cinematic'], 6: ['Festive', 'Neon'], 0: ['Warm & desi', 'Vintage'] };

/** one mood list as a ready-made post (cover, one slide per title, end slide) */
export function moodPost(m: MoodList, section: MoodSection, week: string, today = todayIst(), language = ''): ReadyInput {
  const desk = SECTION_INFO[section].desk;
  const titles = m.titles.slice(0, MAX_TITLES);
  const own = section === 'trends' || section === 'onthisday'; // these change daily
  const templateId = `mood-${m.id}${desk === 'world' && section !== 'world' && section !== 'characters' ? `~${section}` : ''}${language ? `@${language}` : ''}`;
  const periodKey = own ? today : week;
  // "1 Wonderful Fantasy Movies" reads wrong — a short list drops the number
  const heading = titles.length >= 3 ? m.heading.replace('{n}', String(titles.length)) : m.heading.replace('{n} ', '');
  return {
    templateId, periodKey, group: language ? `🗣 ${langLabel(language)}` : `${m.dayName} mood`, emoji: m.emoji,
    kicker: language ? `${m.kicker} · ${langLabel(language)}` : m.kicker, heading, subheading: m.sub,
    style: desk === 'ott' ? 'picks' : desk === 'cinema' ? 'cinema-now' : 'world',
    itemIds: titles.map(t => t.id), preview: titles.map(t => ({ id: t.id, title: t.title, poster: t.posterPath })),
    themeBase: themeFor(`${desk}:${templateId}:${periodKey}`, THEME[m.day]), cta: desk === 'cinema' ? 'watch' : 'save', numbered: true,
    // OTT / Cinema lists only hold verified titles; World ones wait for your OK
    status: desk !== 'world' || titles.every(t => t.status === 'APPROVED') ? 'READY' : 'NEEDS_OK',
  };
}

/** every mood of the week for a desk's Ready-made tab, today's first */
export async function buildMoods(desk: Desk, langs: string[] = [], today = todayIst()): Promise<ReadyInput[]> {
  const out: ReadyInput[] = [];
  for (const language of ['', ...langs]) {
    const d = await moodsApi.list(desk, { language }).catch(() => null);
    if (!d) continue;
    const order = [...d.moods].sort((a, b) => ((a.day - d.day + 7) % 7) - ((b.day - d.day + 7) % 7));
    out.push(...order.filter(m => m.titles.length >= (desk === 'world' ? 3 : 2)).map(m => moodPost(m, desk, d.week, today, language)));
  }
  return out;
}

/** Save one mood as a ready-made post and return its row (your edited / posted copy is never overwritten). */
export async function openMoodPost(p: ReadyInput, desk: Desk) {
  const find = async (id: string) => (await readyApi.list(desk)).posts.find(r => r.templateId === id && r.periodKey === p.periodKey) || null;
  await readyApi.sync(desk, { today: todayIst(), posts: [p] });
  const row = await find(p.templateId);
  if (row) return row;
  // you deleted this list earlier — asking for it again makes a new copy
  const [base, lang] = p.templateId.split('@');
  const again = `${base}~again${Date.now().toString(36)}${lang ? `@${lang}` : ''}`;
  await readyApi.sync(desk, { today: todayIst(), posts: [{ ...p, templateId: again }] });
  return find(again);
}
export const moodWeek = () => weekStart(todayIst());

const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/[\s,;:.–—-]+\S*$/, '')}…`);
const DESK_TAG: Record<Desk, string> = { ott: '#OTTIndia', cinema: '#NowInCinemas', world: '#MovieRecommendation' };

/**
 * Your one-line reasons only. Posts saved earlier can still hold the app's own line ("5 reviewers found it haunting"):
 * that one is left out, on the slide and in the caption.
 */
export const ownNotes = (notes?: Record<string, string> | null): Record<string, string> =>
  Object.fromEntries(Object.entries(notes || {}).filter(([, v]) => !/^(\d+ reviewers|Reviewers) (found it|praised) /.test(v)));

/** the caption of a mood post: each title with its story and your reason. Where a pick came from is never said */
export function moodCaption(desk: Desk, items: PostItem[], o: {
  kicker: string; heading: string; sub: string; notes: Record<string, string>; about: MoodAbout; story: boolean; numbered: boolean; cta: string; handle: string; extraTags: string; ai?: AiCaptionCopy | null;
  /** a daily special: its own closing line and tags */
  special?: 'special' | 'tribute' | 'top';
}) {
  // Instagram takes 2,200 characters and the where-to-watch list is added below — the more titles, the shorter each story
  const room = Math.max(62, Math.min(170, Math.floor(600 / Math.max(1, items.length))));
  const lines = items.flatMap((r, i) => {
    const a = o.about[r.id];
    // one score, the same as on the slide; never what critics or other sites gave
    const rating = r.world?.imdbRating ? `IMDb ${r.world.imdbRating.toFixed(1)}` : '';
    const why = (o.notes[r.id] || '').trim();
    return [
      `${o.numbered ? `${i + 1}.` : '🎬'} ${displayTitle(r)}${r.world?.year ? ` (${r.world.year})` : ''}${rating ? ` — ⭐ ${rating}` : ''}`,
      ...(o.story && a?.story ? [`📖 ${clip(a.story, room)}`] : []),
      ...(why ? [`💬 ${why}`] : []),
      '',
    ];
  });
  const end = o.special === 'tribute' ? '' : desk === 'ott' ? ottCtaOf(o.cta).list : desk === 'cinema' ? ctaOf(o.cta).line : worldCtaOf(o.cta).list;
  return [
    ...(o.ai?.hook ? [o.ai.hook, ''] : []),
    o.heading, ...(o.sub ? [o.sub] : []), '',
    ...lines,
    ...(o.ai?.closing || end ? [o.ai?.closing || end] : []),
    ...(o.handle ? ['', o.special === 'tribute' ? `Which one stays with you? — ${o.handle}` : `Follow ${o.handle} for ${o.special === 'top' ? 'a new Top list every day' : o.special ? 'a new special every day' : 'a watchlist for every mood'}`] : []),
    '', [...new Set([DESK_TAG[desk], ...(o.special === 'tribute' ? ['#InMemoriam', '#Cinema'] : o.special ? ['#WhatToWatch', '#FilmLovers'] : ['#WhatToWatch', '#MovieMood']), ...splitTags(o.extraTags)])].slice(0, 5).join(' '),
  ].join('\n').trim();
}
