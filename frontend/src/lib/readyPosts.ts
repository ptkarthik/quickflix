import { cleanTexts } from './noSource';
import { apiFetch } from './api';
import { OttRelease, addDays, isVerified, fmtDate, fmtRange, languageLabel, todayIst, weekStart } from './ott';
import { CinemaRelease, cinemaBucket } from './cinema';
import { recentDateChange } from './cinemaCaptions';
import { WorldTitle, worldApi } from './world';
import { listPresets, presetFilter } from './worldPresets';
import { THEME_LIBRARY } from './themeLibrary';

/**
 * Ready-made posts: every day the app builds carousels for each desk from its titles
 * (OTT: this week's releases by language / platform / genre…; Cinema: this week, now showing, this month…;
 * World: every ready-made list + fresh daily mixes). You open one, change anything, and post it — the
 * Instagram confirm step stays. OTT & Cinema use only titles you approved; World posts are marked
 * "Needs your OK" until you accept them (that approves their titles).
 */
export type Desk = 'ott' | 'cinema' | 'world';
export interface Preview { id: string; title: string; poster?: string | null; /** you added it by hand */ own?: boolean }
export interface Dropped { id: string; title: string; why: string; at: string }
export interface ReadyInput {
  templateId: string;
  periodKey: string;
  group: string;
  emoji?: string | null;
  kicker: string;
  heading: string;
  subheading: string;
  /** OTT: weekly | picks · Cinema: cinema-weekly | cinema-month | cinema-now | cinema-postponed | cinema-picks · World: world */
  style: string;
  itemIds: string[];
  preview: Preview[];
  notes?: Record<string, string> | null;
  themeBase?: string | null;
  cta?: string | null;
  numbered?: boolean;
  windowFrom?: string | null;
  windowTo?: string | null;
  status?: 'READY' | 'NEEDS_OK';
}
export interface ReadyPost extends ReadyInput {
  id: string;
  desk: Desk;
  status: 'READY' | 'NEEDS_OK';
  edited: boolean;
  dropped: Dropped[];
  notes: Record<string, string>;
  generatedOn: string;
  postedAt: string | null;
  permalink: string | null;
  createdAt: string;
  updatedAt: string;
}
export type ReadyStatus = ReadyPost['status'] | 'POSTED' | 'DISMISSED';

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { message?: string })?.message || `Request failed (${res.status})`);
  return body as T;
}
const send = (method: string, body: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const readyApi = {
  list: (desk: Desk) => apiFetch(`/ready/${desk}`).then(r => json<{ lastRefresh: string | null; posts: Array<Omit<ReadyPost, 'status'> & { status: ReadyStatus }> }>(r)).then(d => ({ ...d, posts: d.posts.map(cleanTexts) })),
  recentlyPosted: (desk: Desk) => apiFetch(`/ready/${desk}/recently-posted`).then(r => json<string[]>(r)),
  sync: (desk: Desk, body: { today: string; posts: ReadyInput[]; drops?: Array<{ id: string; itemIds: string[]; dropped: Dropped[] }>; keepPeriods?: string[] }) =>
    apiFetch(`/ready/${desk}/sync`, send('POST', body), 0).then(r => json<{ added: number; refreshed: number; kept: number; removed: number }>(r)),
  update: (id: string, patch: Partial<Omit<ReadyInput, 'status'>> & { status?: ReadyStatus; permalink?: string | null }) =>
    apiFetch(`/ready/post/${id}`, send('PATCH', patch), 0).then(r => json<ReadyPost & { status: ReadyStatus }>(r)).then(cleanTexts),
  reset: (id: string) => apiFetch(`/ready/post/${id}/reset`, { method: 'POST' }, 0).then(r => json<ReadyPost>(r)).then(cleanTexts),
};

// ───────────────────────── helpers ─────────────────────────

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Top 5 …" / "5 movies worth…" → the new number of titles (only that number changes; "2026" etc. stay). */
export function recountText(x: string, from: number, to: number): string {
  if (!x || from === to || from <= 0) return x;
  const out = x.replace(new RegExp(`(^|\\D)${from}(?=\\D|$)`), `$1${to}`);
  return out
    .replace(/\b1 (movies|titles|films|series|shows|picks)\b/i, (_, w: string) => `1 ${/series/i.test(w) ? w : w.slice(0, -1)}`)
    .replace(/\b(\d+) (movie|title|film|show|pick)\b(?!s)/i, (m0, n: string, w: string) => (n === '1' ? m0 : `${n} ${w}s`));
}
/** cover + 8 titles + end slide = 10, the most Instagram's posting API takes in one carousel */
export const MAX_TITLES = 8;
/** "Tamil", "Spanish"… (falls back to the browser's language names for codes the desk list doesn't have) */
export function langName(code: string) {
  const l = languageLabel(code);
  if (l && l.length > 3) return l;
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || l || code; } catch { return l || code; }
}

// ───────────────────────── language versions ─────────────────────────
/**
 * Every ready-made list can also be made in one language: "week-all@ta" is the Tamil version of "week-all"
 * (only Tamil titles), "list-crime@zh" the Chinese version of "Top Crime Movies". Pick the languages on the desk.
 */
/** ("-p2" = the second carousel of a list that has more titles than fit in one) */
export const baseTemplate = (id: string) => id.split('@')[0].replace(/-p\d+$/, '');
export const templateLang = (id: string): string | null => id.split('@')[1] || null;
/** World: languages you can ask for (TMDB codes; Chinese = Mandarin + Cantonese) */
export const WORLD_LANGS: Array<{ code: string; label: string }> = [
  { code: 'ta', label: 'Tamil' }, { code: 'ml', label: 'Malayalam' }, { code: 'te', label: 'Telugu' }, { code: 'hi', label: 'Hindi' }, { code: 'kn', label: 'Kannada' },
  { code: 'bn', label: 'Bengali' }, { code: 'mr', label: 'Marathi' }, { code: 'ko', label: 'Korean' }, { code: 'ja', label: 'Japanese' }, { code: 'zh,cn', label: 'Chinese' },
  { code: 'es', label: 'Spanish' }, { code: 'fr', label: 'French' }, { code: 'it', label: 'Italian' }, { code: 'de', label: 'German' }, { code: 'tr', label: 'Turkish' },
  { code: 'th', label: 'Thai' }, { code: 'pt', label: 'Portuguese' }, { code: 'ru', label: 'Russian' }, { code: 'fa', label: 'Persian' }, { code: 'id', label: 'Indonesian' },
  { code: 'da,sv,no,fi,is', label: 'Nordic' }, { code: 'en', label: 'English' },
];
/** the label of a language version's code ("zh,cn" → Chinese) */
export const langLabel = (code: string) => WORLD_LANGS.find(l => l.code === code)?.label || langName(code.split(',')[0]);
/** "OTT Releases" → "Tamil OTT Releases", "New Movies on OTT" → "New Tamil Movies on OTT", else "Watch or Skip? (Tamil)" */
function withLang(h: string, name: string): string {
  if (h.toLowerCase().includes(name.toLowerCase())) return h;
  if (/\{n\}/.test(h)) {
    // World: "Top {n} Crime Movies" → "Top {n} Tamil Crime Movies"; "{n} Underrated Thrillers" → "{n} Underrated Tamil Thrillers"
    return h.replace(/\{n\} ((?:Underrated|Highest-Rated|Award-Winning|Great|Epic|Mind-Bending|Feel-Good|Timeless|Best|More) )?/, (_m, adj = '') => `{n} ${adj}${name} `);
  }
  const m = h.match(/\b(OTT Releases|OTT Picks|Movies|Series|Titles|Films|Releases|Picks)\b/);
  return m ? h.replace(m[0], `${name} ${m[0]}`) : `${h} (${name})`;
}
/** the language version of the desk's posts: only titles in that language, a heading that says so, its own group */
export function inLanguage(posts: ReadyInput[], code: string): ReadyInput[] {
  const name = langLabel(code);
  // the desk's own per-language lists ("week-lang-ta") already are "this week" in that language
  return posts.filter(p => !/-lang-/.test(p.templateId) && baseTemplate(p.templateId) !== 'week-all').map(p => ({ ...p, templateId: `${p.templateId}@${code}`, group: `🗣 ${name}`, heading: withLang(p.heading, name) }));
}
/** OTT / Cinema: the language versions — each list built again from that language's titles only */
export function buildInLanguages<T extends { language: string | null; alsoIn?: string | null }>(all: T[], langs: string[], build: (items: T[]) => ReadyInput[]): ReadyInput[] {
  return langs.flatMap(l => inLanguage(build(all.filter(r => r.language === l || (r.alsoIn || '').split(',').includes(l))), l));
}
/** OTT / Cinema: the languages the desk has titles in, most first */
export function deskLanguages(all: Array<{ language: string | null; alsoIn?: string | null }>): Array<{ code: string; label: string; n: number }> {
  const n = new Map<string, number>();
  for (const r of all) for (const l of new Set([r.language, ...(r.alsoIn || '').split(',')].filter(Boolean) as string[])) n.set(l, (n.get(l) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([code, c]) => ({ code, label: langName(code), n: c }));
}

/** A different look per post (stable for the same post), from the theme library. */
export function themeFor(key: string, prefer?: string[]): string {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pool = prefer?.length ? THEME_LIBRARY.filter(t => prefer.includes(t.category)) : THEME_LIBRARY;
  const list = pool.length ? pool : THEME_LIBRARY;
  return list[h % list.length].id;
}
/** Genre → look family, so a horror list doesn't get a festive look. */
const MOOD: Array<[RegExp, string[]]> = [
  [/horror|thriller|crime|mystery|war/i, ['Black & white', 'Cool', 'Cinematic']],
  [/romance|date|family|feel|comedy/i, ['Warm & desi', 'Festive', 'Vintage']],
  [/sci|fantasy|anime|animation|mind/i, ['Neon', 'Cool']],
  [/classic|90s|history|2000s|golden/i, ['Vintage', 'Black & white']],
];
const moodOf = (s: string) => MOOD.find(([re]) => re.test(s))?.[1];
const fri = (week: string) => addDays(week, 4);
const posterOf = (p: string | null | undefined) => p || null;

const GENRES: Array<{ id: string; label: string; re: RegExp; emoji: string }> = [
  { id: 'thriller', label: 'Thrillers', re: /thriller|crime|mystery/i, emoji: '🔪' },
  { id: 'action', label: 'Action', re: /action/i, emoji: '💥' },
  { id: 'comedy', label: 'Comedies', re: /comedy/i, emoji: '😂' },
  { id: 'romance', label: 'Romance', re: /romance/i, emoji: '💖' },
  { id: 'horror', label: 'Horror', re: /horror/i, emoji: '👻' },
  { id: 'family', label: 'Family Watches', re: /family|animation/i, emoji: '👨‍👩‍👧' },
  { id: 'drama', label: 'Dramas', re: /drama/i, emoji: '🎭' },
];
const byDate = <T extends { releaseDate: string | null }>(a: T, b: T) => (a.releaseDate || '9999').localeCompare(b.releaseDate || '9999');
const inRange = (d: string | null, from: string, to: string) => !!d && d >= from && d <= to;

// ───────────────────────── OTT ─────────────────────────

/** Why an OTT title no longer fits a post (null = still fits). */
/** `own` = you added it by hand: its date may lie outside the post's days */
export function ottMisfit(r: OttRelease | undefined, p: Pick<ReadyInput, 'windowFrom' | 'windowTo'>, own = false): string | null {
  if (!r) return 'removed from the OTT desk';
  if (r.status === 'REJECTED') return 'hidden by you';
  if (own) return null;
  if (p.windowFrom && p.windowTo && !inRange(r.releaseDate, p.windowFrom, p.windowTo))
    return r.releaseDate ? `date moved to ${r.releaseDate}` : 'date no longer announced';
  return null;
}

/** Titles a ready-made post may use: ✅ Confirmed / 🟢 Corroborated, or ones you checked yourself (never hidden ones). */
export const usable = isVerified;
/** the platform's own channel announced exactly this date */
export const officialOtt = (r: OttRelease) => !!r.releaseDate && r.trust !== 'CONFLICT' && !!r.evidence?.some(e => e.sourceType === 'OFFICIAL_YOUTUBE' && e.claimedDate === r.releaseDate);
/**
 * OTT ready-mades use confirmed titles only: the platform announced the day itself, or it streams in India now, or you
 * checked it. The Check button's answer (`answer`) wins: a delay it found takes the title out, a proof puts it in.
 */
export function confirmedOtt(r: OttRelease, answer: 'OUT' | 'COMING' | 'UNSURE' | 'WRONG' | null = null, today = todayIst()): boolean {
  if (r.status === 'REJECTED') return false;
  if (r.status === 'APPROVED') return true;
  if (answer) return answer === 'OUT' || answer === 'COMING';
  return officialOtt(r) || ((!r.releaseDate || r.releaseDate <= today) && r.liveStatus === 'LIVE' && isVerified(r));
}

/**
 * Which tab of the OTT desk a ready-made post belongs to:
 *  upcoming → "get ready" lists (this week, next week, coming soon, from cinemas to OTT)
 *  released → "is it worth it?" lists (just landed, watch or skip, genre & language picks, my top-rated)
 */
export function ottTemplateStage(templateId: string): 'upcoming' | 'released' {
  return /^(week-|weekend$|day-|next-week|coming-soon$|from-cinemas$|platform-soon-)/.test(baseTemplate(templateId)) ? 'upcoming' : 'released';
}
/** Cinema: "book it?" (upcoming) vs "worth the ticket?" (now showing). */
export function cinemaTemplateStage(templateId: string): 'upcoming' | 'released' {
  return /^(week-|weekend$|month-|next-week$|postponed$|coming-soon$|clash-)/.test(baseTemplate(templateId)) ? 'upcoming' : 'released';
}
/**
 * Which tab a ready-made post belongs to. "This week" / "this weekend" posts move to the released tab once
 * their last day has come (on Sunday every film of the week is already out), or as soon as every title on them is out
 * (`dates` = the release dates of its titles).
 */
export function readyStage(desk: 'ott' | 'cinema', p: { templateId: string; heading?: string; windowTo?: string | null }, today = todayIst(), dates: Array<string | null | undefined> = []): 'upcoming' | 'released' {
  const s = desk === 'ott' ? ottTemplateStage(p.templateId) : cinemaTemplateStage(p.templateId);
  // the parts of one list ("… (1/3)") stay together on one tab
  if (s === 'upcoming' && !/\(\d+\/\d+\)$/.test(p.heading || '') && dates.length && dates.every(d => d && d.slice(0, 10) <= today)) return 'released';
  if (s === 'upcoming' && /^(week-|weekend$)/.test(baseTemplate(p.templateId)) && p.windowTo && p.windowTo <= today) return 'released';
  return s;
}
const normTitle = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');
/** OTT titles that played in cinemas first (same TMDB film, else same title + language) — never a guess on title alone across languages. */
function fromCinemas(rs: OttRelease[], cinema: CinemaRelease[]) {
  if (!cinema.length) return [];
  // the cinema date (not hidden by you) must come before the OTT date — a real "cinemas first, then streaming"
  const first = new Map<string, string>();
  for (const c of cinema) {
    if (c.status === 'REJECTED' || !c.releaseDate) continue;
    for (const k of [c.tmdbId ? `id:${c.tmdbId}` : '', `t:${normTitle(c.title)}|${c.language || ''}`]) if (k && (!first.has(k) || c.releaseDate < first.get(k)!)) first.set(k, c.releaseDate);
  }
  return rs.filter(r => {
    if (r.contentType !== 'movie' || !r.releaseDate) return false;
    const d = (r.tmdbId && first.get(`id:${r.tmdbId}`)) || first.get(`t:${normTitle(r.title)}|${r.language || ''}`);
    return !!d && d.slice(0, 10) < r.releaseDate.slice(0, 10);
  });
}

export function buildOtt(all: OttRelease[], today = todayIst(), cinema: CinemaRelease[] = [], ok: (r: OttRelease) => boolean = r => confirmedOtt(r, null, today)): ReadyInput[] {
  const approved = all.filter(ok);
  const week = weekStart(today);
  const end = addDays(week, 6);
  const out: ReadyInput[] = [];
  const add = (x: Omit<ReadyInput, 'preview' | 'itemIds' | 'periodKey'> & { items: OttRelease[]; periodKey?: string }, min = 2) => {
    const items = x.items.slice(0, MAX_TITLES);
    if (items.length < min) return;
    const { items: _drop, ...rest } = x;
    void _drop;
    out.push({ ...rest, periodKey: x.periodKey || week, itemIds: items.map(r => r.id), preview: items.map(r => ({ id: r.id, title: r.title, poster: posterOf(r.posterPath) })), themeBase: x.themeBase || themeFor(`ott:${x.templateId}:${week}`, moodOf(x.heading)), status: items.every(isVerified) ? 'READY' : 'NEEDS_OK' });
  };
  const thisWeek = approved.filter(r => inRange(r.releaseDate, week, end)).sort(byDate);
  const range = fmtRange(week, end);
  const wk = { style: 'weekly', windowFrom: week, windowTo: end, numbered: false };

  /** a list longer than one carousel becomes two, three… so no confirmed title is left out */
  const addAll = (x: Parameters<typeof add>[0], min = 2) => {
    const n = Math.ceil(x.items.length / MAX_TITLES);
    for (let i = 0; i < Math.max(n, 1); i++) {
      // even parts: 9 titles are 5 + 4, not 8 + 1
      const part = x.items.slice(Math.round((i * x.items.length) / Math.max(n, 1)), Math.round(((i + 1) * x.items.length) / Math.max(n, 1)));
      add({ ...x, templateId: i ? `${x.templateId}-p${i + 1}` : x.templateId, heading: n > 1 ? `${x.heading} (${i + 1}/${n})` : x.heading, items: part }, min);
    }
  };
  /** "Officially announced" only when the platforms announced every one of them */
  const said = (items: OttRelease[], other: string) => (items.length && items.every(officialOtt) ? 'Officially announced' : other);
  addAll({ templateId: 'week-all', group: 'This week', emoji: '🍿', kicker: 'This week on OTT', heading: 'OTT Releases', subheading: range, items: thisWeek, ...wk }, 1);
  const left = thisWeek.filter(r => r.releaseDate! > today);
  addAll({ templateId: 'week-left', group: 'This week', emoji: '⏳', kicker: said(left, 'Mark your calendar'), heading: 'Still to Come This Week', subheading: fmtRange(addDays(today, 1), end), items: left, ...wk, windowFrom: addDays(today, 1) });
  // one post per day still to come, this week and next
  for (let d = addDays(today, 1); d <= addDays(end, 7); d = addDays(d, 1)) {
    const items = approved.filter(r => r.releaseDate === d);
    if (d <= end && items.length === left.length) continue; // the same titles as "Still to Come This Week"
    addAll({ templateId: `day-${d}`, group: 'By day', emoji: '📅', kicker: said(items, d === addDays(today, 1) ? 'Tomorrow on OTT' : 'Mark your calendar'), heading: `${fmtDate(d, { weekday: 'long' })}’s OTT Releases`, subheading: fmtDate(d, { weekday: 'long', day: 'numeric', month: 'short' }), items, style: 'weekly', windowFrom: d, windowTo: d, numbered: false });
  }
  for (const g of GENRES) {
    add({ templateId: `week-genre-${g.id}`, group: 'This week', emoji: g.emoji, kicker: 'This week on OTT', heading: `${g.label} This Week`, subheading: range, items: thisWeek.filter(r => g.re.test(r.genres || '')), ...wk }, 3);
  }
  const langs = [...new Set(thisWeek.map(r => r.language).filter(Boolean))] as string[];
  for (const l of langs) {
    const items = thisWeek.filter(r => r.language === l);
    addAll({ templateId: `week-lang-${l}`, group: 'Languages', emoji: '🗣', kicker: 'This week on OTT', heading: `${langName(l)} OTT Releases`, subheading: range, items, ...wk });
  }
  const platforms = [...new Set(thisWeek.map(r => r.platform).filter(Boolean))] as string[];
  for (const pl of platforms) {
    const items = thisWeek.filter(r => r.platform === pl);
    addAll({ templateId: `week-platform-${pl.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, group: 'Platforms', emoji: '📺', kicker: 'This week', heading: `New on ${pl}`, subheading: range, items, ...wk });
  }
  // every platform, always: what's coming to it, and what's streaming on it now (one title is enough)
  // a platform with both also gets a movies-only and a series-only version ("~movie"), for the desk's Movies / Series view
  const onPlatform = [...new Set(approved.map(r => r.platform).filter(Boolean) as string[])].flatMap(pl => {
    const own = approved.filter(r => r.platform === pl && (r.releaseDate || r.liveStatus === 'LIVE'));
    const kinds = ['movie', 'tv'].filter(k => own.some(r => r.contentType === k));
    return ['', ...(kinds.length > 1 ? kinds : [])].map(kind => ({ pl, kind, own: kind ? own.filter(r => r.contentType === kind) : own }));
  });
  for (const { pl, kind, own } of onPlatform) {
    const id = pl.toLowerCase().replace(/[^a-z0-9]+/g, '-') + (kind ? `~${kind}` : '');
    const what = kind === 'movie' ? 'Movies ' : kind === 'tv' ? 'Series ' : '';
    const ahead = own.filter(r => inRange(r.releaseDate, addDays(today, 1), addDays(today, 45))).sort(byDate).slice(0, MAX_TITLES);
    if (ahead.length) {
      const a = ahead[0].releaseDate!, b = ahead[ahead.length - 1].releaseDate!;
      add({ templateId: `platform-soon-${id}`, group: 'Platforms', emoji: '⏳', kicker: said(ahead, 'Mark your calendar'), heading: `${what}Coming to ${pl}`, subheading: a === b ? fmtDate(a, { weekday: 'long', day: 'numeric', month: 'short' }) : fmtRange(a, b), items: ahead, style: 'weekly', windowFrom: addDays(today, 1), windowTo: addDays(today, 45), numbered: false }, 1);
    }
    const newest = own.filter(r => r.releaseDate && r.releaseDate <= today).sort((a, b) => -byDate(a, b));
    const month = newest.filter(r => r.releaseDate! >= addDays(today, -30));
    // a quiet platform: its latest titles, only ones listed as streaming in India right now
    // (then ones streaming now whose arrival day isn't known)
    const out30 = month.length ? month : [...newest.filter(r => r.liveStatus === 'LIVE' && r.releaseDate! >= addDays(today, -120)), ...own.filter(r => !r.releaseDate).sort((a, b) => (b.liveFirstSeenAt || '').localeCompare(a.liveFirstSeenAt || ''))];
    const outToday = month.filter(r => r.releaseDate === today).length;
    add({ templateId: `platform-now-${id}`, group: 'Platforms', emoji: '▶️', kicker: outToday ? 'Out today and more' : 'Streaming now', heading: what ? `${what}Streaming on ${pl}` : `Now Streaming on ${pl}`, subheading: month.length ? 'new in the last 30 days' : 'to watch now', items: out30, style: 'picks', numbered: false }, 1);
  }
  addAll({ templateId: 'week-movies', group: 'This week', emoji: '🎬', kicker: 'This week on OTT', heading: 'New Movies on OTT', subheading: range, items: thisWeek.filter(r => r.contentType === 'movie'), ...wk });
  addAll({ templateId: 'week-series', group: 'This week', emoji: '📺', kicker: 'This week on OTT', heading: 'New Series to Binge', subheading: range, items: thisWeek.filter(r => r.contentType === 'tv'), ...wk });
  addAll({ templateId: 'weekend', group: 'This week', emoji: '🛋', kicker: 'Weekend watchlist', heading: 'OTT Releases This Weekend', subheading: fmtRange(fri(week), end), items: approved.filter(r => inRange(r.releaseDate, fri(week), end)).sort(byDate), style: 'weekly', windowFrom: fri(week), windowTo: end, numbered: false });
  addAll({ templateId: 'today', periodKey: today, group: 'Today', emoji: '🔔', kicker: 'Streaming from today', heading: 'New on OTT Today', subheading: fmtDate(today, { weekday: 'long', day: 'numeric', month: 'short' }), items: approved.filter(r => r.releaseDate === today), style: 'weekly', windowFrom: today, windowTo: today, numbered: false }, 1);
  add({ templateId: 'week-dubbed', group: 'This week', emoji: '🎙', kicker: 'Dubbed & streaming', heading: 'Dubbed Releases This Week', subheading: range, items: thisWeek.filter(r => !!r.dubLanguage || !!r.dubs?.length), ...wk });
  add({ templateId: 'just-landed', group: 'Streaming now', emoji: '🆕', kicker: 'Just landed', heading: 'Just Landed on OTT', subheading: fmtRange(addDays(today, -7), addDays(today, -1)), items: approved.filter(r => inRange(r.releaseDate, addDays(today, -7), addDays(today, -1))).sort((a, b) => -byDate(a, b)), style: 'weekly', windowFrom: addDays(today, -7), windowTo: addDays(today, -1), numbered: false });
  const nextFrom = addDays(end, 1), nextTo = addDays(end, 7);
  const next = approved.filter(r => inRange(r.releaseDate, nextFrom, nextTo)).sort(byDate);
  const nw = { group: 'Next week', kicker: said(next, 'Coming next week'), subheading: fmtRange(nextFrom, nextTo), style: 'weekly', windowFrom: nextFrom, windowTo: nextTo, numbered: false };
  addAll({ templateId: 'next-week', emoji: '🗓', heading: 'Coming to OTT Next Week', items: next, ...nw });
  add({ templateId: 'next-week-movies', emoji: '🎬', heading: 'Movies Coming Next Week', items: next.filter(r => r.contentType === 'movie'), ...nw });
  add({ templateId: 'next-week-series', emoji: '📺', heading: 'Series Coming Next Week', items: next.filter(r => r.contentType === 'tv'), ...nw });
  for (const l of new Set(next.map(r => r.language).filter(Boolean) as string[])) add({ templateId: `next-week-lang-${l}`, emoji: '🗣', heading: `${langName(l)} OTT Releases Next Week`, items: next.filter(r => r.language === l), ...nw });
  for (const pl of new Set(next.map(r => r.platform).filter(Boolean) as string[])) add({ templateId: `next-week-platform-${pl.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, emoji: '📺', heading: `Next Week on ${pl}`, items: next.filter(r => r.platform === pl), ...nw });

  // ── upcoming: what's coming after this week, and films heading from cinemas to OTT ──
  // after next week (this week and next week have their own posts), up to ~6 weeks ahead
  const soonFrom = addDays(nextTo, 1), soonTo = addDays(today, 45);
  const soon = approved.filter(r => inRange(r.releaseDate, soonFrom, soonTo)).sort(byDate);
  addAll({ templateId: 'coming-soon', group: 'Coming up', emoji: '⏳', kicker: said(soon.slice(0, MAX_TITLES), 'Mark your calendar'), heading: 'Coming Soon to OTT', subheading: `from ${fmtDate(soonFrom, { day: 'numeric', month: 'short' })}`, items: soon, style: 'weekly', windowFrom: soonFrom, windowTo: soonTo, numbered: false }, 3);
  add({ templateId: 'from-cinemas', group: 'Coming up', emoji: '🎬', kicker: 'Missed it in theatres?', heading: 'From Cinemas to OTT', subheading: 'coming to streaming soon', items: fromCinemas(approved.filter(r => (r.releaseDate || '') > today), cinema).sort(byDate), style: 'weekly', numbered: false }, 1);

  // ── released: is it worth it? ──
  const lately = approved.filter(r => inRange(r.releaseDate, addDays(today, -30), today));
  add({ templateId: 'cinema-now-streaming', group: 'Streaming now', emoji: '🎬', kicker: 'Missed it in theatres?', heading: 'Now Streaming: Straight from Cinemas', subheading: 'watch them at home now', items: fromCinemas(lately, cinema).sort((a, b) => -byDate(a, b)), style: 'picks', numbered: false }, 1);
  // only titles you rated — the verdict on each slide is yours
  const verdicts = lately.filter(r => r.myRating != null).sort((a, b) => (b.myRating ?? 0) - (a.myRating ?? 0));
  add({ templateId: 'watch-or-skip', group: 'Watch or skip', emoji: '🤔', kicker: 'My verdicts', heading: 'Watch or Skip?', subheading: plural(Math.min(verdicts.length, MAX_TITLES), 'new title') + ' — rated', items: verdicts, style: 'picks', numbered: false }, 2);

  // genre picks from what's already streaming (last 45 days) — never titles still to come
  const streaming = approved.filter(r => inRange(r.releaseDate, addDays(today, -45), today));
  for (const g of GENRES) {
    const items = streaming.filter(r => g.re.test(r.genres || '')).sort((a, b) => (b.myRating ?? 0) - (a.myRating ?? 0) || -byDate(a, b));
    add({ templateId: `genre-${g.id}`, group: 'Genres', emoji: g.emoji, kicker: 'OTT picks', heading: `${g.label} to Stream Now`, subheading: plural(Math.min(items.length, MAX_TITLES), 'title') + ' worth your time', items, style: 'picks', numbered: true }, 3);
  }
  // per language, streaming now (top languages only)
  const langCount = new Map<string, number>();
  streaming.forEach(r => r.language && langCount.set(r.language, (langCount.get(r.language) || 0) + 1));
  for (const [l] of [...langCount].sort((a, b) => b[1] - a[1]).slice(0, 4)) {
    const items = streaming.filter(r => r.language === l).sort((a, b) => (b.myRating ?? 0) - (a.myRating ?? 0) || -byDate(a, b));
    add({ templateId: `now-lang-${l}`, group: 'Streaming now', emoji: '⭐', kicker: 'OTT picks', heading: `Best New ${langName(l)} Titles on OTT`, subheading: plural(Math.min(items.length, MAX_TITLES), 'title') + ' worth your time', items, style: 'picks', numbered: true }, 3);
  }
  const rated = approved.filter(r => (r.myRating ?? 0) >= 3.5).sort((a, b) => (b.myRating ?? 0) - (a.myRating ?? 0));
  add({ templateId: 'my-rated', group: 'My picks', emoji: '🏆', kicker: 'My verdicts', heading: 'My Top-Rated OTT Picks', subheading: plural(Math.min(rated.length, MAX_TITLES), 'title') + ' I loved', items: rated, style: 'picks', numbered: true }, 2);
  return out;
}

// ───────────────────────── Cinema ─────────────────────────

export function cinemaMisfit(r: CinemaRelease | undefined, p: Pick<ReadyInput, 'windowFrom' | 'windowTo' | 'style'>, today = todayIst(), own = false): string | null {
  if (!r) return 'removed from the Cinema desk';
  if (r.status === 'REJECTED') return 'hidden by you';
  if (own) return null;
  if (p.style === 'cinema-now' && cinemaBucket(r, today) !== 'now') return cinemaBucket(r, today) === 'ott' ? 'left cinemas (now on OTT)' : 'not in cinemas now';
  if (p.windowFrom && p.windowTo && !inRange(r.releaseDate, p.windowFrom, p.windowTo)) return r.releaseDate ? `date moved to ${r.releaseDate}` : 'date no longer announced';
  return null;
}

/** Where a cinema film goes next on OTT: its own OTT date, or the same film on the OTT desk (platform + date). */
export function ottNext(c: CinemaRelease, ott: OttRelease[] = []): { date: string | null; platform: string | null } | null {
  const o = ott.find(x => x.status !== 'REJECTED' && x.contentType === 'movie' && ((c.tmdbId && x.tmdbId === c.tmdbId) || (normTitle(x.title) === normTitle(c.title) && x.language === c.language)) && x.releaseDate && (!c.releaseDate || x.releaseDate > c.releaseDate));
  if (o) return { date: o.releaseDate, platform: o.platform };
  return c.ottDate ? { date: c.ottDate, platform: null } : null;
}

/** Cinema ready-mades: the makers announced the date, the check proved it is running, or you checked it. Two sites agreeing isn't enough. */
export function confirmedCinema(r: CinemaRelease, answer: 'OUT' | 'COMING' | 'UNSURE' | 'WRONG' | null = null): boolean {
  if (r.status === 'REJECTED') return false;
  if (r.status === 'APPROVED') return true;
  return answer ? answer === 'OUT' || answer === 'COMING' : r.trust === 'CONFIRMED';
}

/** `ott` = confirmed OTT titles only (their streaming dates are used) */
export function buildCinema(all: CinemaRelease[], today = todayIst(), ott: OttRelease[] = [], ok: (r: CinemaRelease) => boolean = r => confirmedCinema(r)): ReadyInput[] {
  const approved = all.filter(ok);
  const week = weekStart(today);
  const end = addDays(week, 6);
  const out: ReadyInput[] = [];
  const add = (x: Omit<ReadyInput, 'preview' | 'itemIds' | 'periodKey'> & { items: CinemaRelease[]; periodKey?: string }, min = 2) => {
    const items = x.items.slice(0, MAX_TITLES);
    if (items.length < min) return;
    const { items: _drop, ...rest } = x;
    void _drop;
    out.push({ ...rest, periodKey: x.periodKey || week, itemIds: items.map(r => r.id), preview: items.map(r => ({ id: r.id, title: r.title, poster: posterOf(r.posterPath) })), themeBase: x.themeBase || themeFor(`cinema:${x.templateId}:${week}`, moodOf(x.heading)), status: items.every(isVerified) ? 'READY' : 'NEEDS_OK' });
  };
  const range = fmtRange(week, end);
  const thisWeek = approved.filter(r => inRange(r.releaseDate, week, end)).sort(byDate);
  const wk = { style: 'cinema-weekly', windowFrom: week, windowTo: end, numbered: false, cta: 'book' };
  add({ templateId: 'week-all', group: 'This week', emoji: '🎟', kicker: 'This week in cinemas', heading: 'New in Cinemas', subheading: range, items: thisWeek, ...wk }, 1);
  for (const l of [...new Set(thisWeek.map(r => r.language).filter(Boolean))] as string[])
    add({ templateId: `week-lang-${l}`, group: 'Languages', emoji: '🗣', kicker: 'This week in cinemas', heading: `New ${langName(l)} Films in Cinemas`, subheading: range, items: thisWeek.filter(r => r.language === l), ...wk });
  add({ templateId: 'weekend', group: 'This week', emoji: '🍿', kicker: 'Weekend in cinemas', heading: 'Releasing This Weekend', subheading: fmtRange(fri(week), end), items: approved.filter(r => inRange(r.releaseDate, fri(week), end)).sort(byDate), style: 'cinema-weekly', windowFrom: fri(week), windowTo: end, numbered: false, cta: 'fdfs' });
  const now = approved.filter(r => cinemaBucket(r, today) === 'now').sort((a, b) => -byDate(a, b));
  add({ templateId: 'now', group: 'Now showing', emoji: '🎬', kicker: 'In theatres now', heading: 'Now Showing', subheading: plural(Math.min(now.length, MAX_TITLES), 'film') + ' playing near you', items: now, style: 'cinema-now', numbered: false, cta: 'watch' });
  for (const l of [...new Set(now.map(r => r.language).filter(Boolean))] as string[])
    add({ templateId: `now-lang-${l}`, group: 'Now showing', emoji: '🗣', kicker: 'In theatres now', heading: `${langName(l)} Films in Cinemas Now`, subheading: plural(Math.min(now.filter(r => r.language === l).length, MAX_TITLES), 'film') + ' playing near you', items: now.filter(r => r.language === l), style: 'cinema-now', numbered: false, cta: 'watch' });
  const month = today.slice(0, 7);
  const monthEnd = addDays(`${month}-28`, 4).slice(0, 7) === month ? addDays(`${month}-28`, 3) : `${month}-31`;
  const thisMonth = approved.filter(r => (r.releaseDate || '').startsWith(month) && (r.releaseDate || '') >= today).sort(byDate);
  add({ templateId: `month-${month}`, group: 'Coming up', emoji: '🗓', kicker: 'Coming to cinemas', heading: 'This Month in Cinemas', subheading: plural(Math.min(thisMonth.length, MAX_TITLES), 'film') + ' to watch in theatres', items: thisMonth, style: 'cinema-month', windowFrom: today, windowTo: monthEnd, numbered: false, cta: 'excited' });
  const nextFrom = addDays(end, 1), nextTo = addDays(end, 7);
  add({ templateId: 'next-week', group: 'Coming up', emoji: '⏭', kicker: 'Next week in cinemas', heading: 'Coming to Cinemas Next Week', subheading: fmtRange(nextFrom, nextTo), items: approved.filter(r => inRange(r.releaseDate, nextFrom, nextTo)).sort(byDate), style: 'cinema-weekly', windowFrom: nextFrom, windowTo: nextTo, numbered: false, cta: 'excited' });
  const moved = approved.filter(r => recentDateChange(r, today));
  add({ templateId: 'postponed', group: 'Date changes', emoji: '📢', kicker: 'Release date update', heading: 'Date Changes', subheading: plural(Math.min(moved.length, MAX_TITLES), 'film') + ' moved', items: moved, style: 'cinema-postponed', numbered: false, cta: 'excited' }, 1);
  // after next week, up to 2 months ahead (dates only — we have no "most awaited" data, so we don't claim it)
  const soon = approved.filter(r => inRange(r.releaseDate, addDays(nextTo, 1), addDays(today, 60))).sort(byDate);
  add({ templateId: 'coming-soon', group: 'Coming up', emoji: '⏳', kicker: 'Mark your calendar', heading: 'Coming Soon to Cinemas', subheading: `from ${fmtDate(addDays(nextTo, 1), { day: 'numeric', month: 'short' })}`, items: soon, style: 'cinema-month', numbered: false, cta: 'excited' }, 3);
  // box office clash: 2+ films in the same language on the same day (next 30 days)
  const byDay = new Map<string, CinemaRelease[]>();
  for (const r of approved.filter(x => inRange(x.releaseDate, addDays(today, 1), addDays(today, 30)) && x.language)) {
    const k = `${r.releaseDate!.slice(0, 10)}|${r.language}`;
    byDay.set(k, [...(byDay.get(k) || []), r]);
  }
  for (const [k, films] of [...byDay].filter(([, v]) => v.length >= 2).sort(([a], [b]) => a.localeCompare(b)).slice(0, 3)) {
    const [day, lang] = k.split('|');
    add({ templateId: `clash-${day}-${lang}`, group: 'Box office clash', emoji: '⚔️', kicker: 'Box office clash', heading: `${langName(lang)} Clash on ${fmtDate(day, { day: 'numeric', month: 'short' })}`, subheading: `${films.length} films, one release day`, items: films, style: 'cinema-clash', numbered: false, cta: 'excited', windowFrom: day, windowTo: day });
  }

  // ── now showing: worth the ticket? ──
  const rated = now.filter(r => r.myRating != null).sort((a, b) => (b.myRating ?? 0) - (a.myRating ?? 0));
  add({ templateId: 'worth-ticket', group: 'Worth the ticket?', emoji: '🤔', kicker: 'My verdicts', heading: 'Worth the Ticket?', subheading: plural(Math.min(rated.length, MAX_TITLES), 'film') + ' in cinemas — rated', items: rated, style: 'cinema-verdicts', numbered: false, cta: 'review' });
  // these have often left cinemas: what must be confirmed is the streaming date, by a confirmed OTT title
  const leaving = all.filter(r => { const n = r.status !== 'REJECTED' && isVerified(r) ? ottNext({ ...r, ottDate: null }, ott) : null; return !!n?.date && (r.releaseDate || '') <= today && n.date >= addDays(today, -3) && n.date <= addDays(today, 45); })
    .sort((a, b) => (ottNext(a, ott)?.date || '').localeCompare(ottNext(b, ott)?.date || ''));
  add({ templateId: 'leaving', group: 'Coming to OTT', emoji: '📺', kicker: 'Missed it in theatres?', heading: 'From Cinemas to OTT', subheading: 'streaming dates are here', items: leaving, style: 'cinema-leaving', numbered: false, cta: 'watch' }, 1);
  for (const g of GENRES) {
    const items = now.filter(r => g.re.test(r.genres || ''));
    add({ templateId: `genre-${g.id}`, group: 'Genres', emoji: g.emoji, kicker: 'Cinema picks', heading: `${g.label} in Cinemas Now`, subheading: plural(Math.min(items.length, MAX_TITLES), 'film') + ' playing now', items, style: 'cinema-now', numbered: false, cta: 'watch' }, 3);
  }
  return out;
}

// ───────────────────────── World ─────────────────────────

export const worldMisfit = (t: WorldTitle | undefined) => (!t ? 'no longer in the database' : t.status === 'REJECTED' ? 'you rejected it' : null);

const FRESH_LANGS: Array<[string, string]> = [['ko', 'Korean'], ['ja', 'Japanese'], ['es', 'Spanish'], ['fr', 'French'], ['ta', 'Tamil'], ['ml', 'Malayalam'], ['te', 'Telugu'], ['hi', 'Hindi'], ['it', 'Italian'], ['tr', 'Turkish']];
const FRESH_GENRES: Array<[string, string, string]> = [['Thriller|Crime', 'Thrillers', '🔪'], ['Romance', 'Romantic Movies', '💖'], ['Comedy', 'Comedies', '😂'], ['Action', 'Action Movies', '💥'], ['Horror', 'Horror Movies', '👻'], ['Drama', 'Dramas', '🎭'], ['Mystery', 'Mysteries', '🔍']];

/**
 * World: every ready-made list (kept for the week, refreshed daily) + ~10 fresh mixes a day (language × genre,
 * "more like this" second pages). Titles you posted in the last 30 days are skipped, and a title appears in at most
 * 3 of today's fresh posts so they don't all repeat.
 */
export async function buildWorld(today = todayIst(), recentlyPosted: string[] = [], fresh = 10, langs: string[] = []): Promise<ReadyInput[]> {
  const week = weekStart(today);
  const avoid = new Set(recentlyPosted);
  const presets = listPresets(Number(today.slice(0, 4)));
  type Job = { templateId: string; periodKey: string; group: string; emoji: string; kicker: string; heading: string; sub?: string; n: number; filter: Parameters<typeof worldApi.list>[0]; skip?: number };
  const jobs: Job[] = presets.map(p => ({
    templateId: `list-${p.id}`, periodKey: week, group: p.group, emoji: p.emoji,
    kicker: p.kicker || (p.kind === 'tv' ? 'Series picks' : 'Movie picks'), heading: p.heading, sub: p.sub, n: p.n, filter: presetFilter(p),
  }));
  // language versions: every list without a language of its own, again for each language you picked
  // (fewer votes needed — regional films have far fewer TMDB / IMDb votes than Hollywood)
  const cap = (v: string | undefined, max: number) => (v ? String(Math.min(Number(v) || 0, max)) : v);
  for (const l of langs) {
    const name = langLabel(l);
    for (const p of presets) {
      if (p.filter.language || p.filter.notLanguage || p.group === 'Animation worldwide') continue;
      const f = presetFilter(p);
      jobs.push({
        templateId: `list-${p.id}@${l}`, periodKey: week, group: `🗣 ${name}`, emoji: p.emoji,
        kicker: `${name} ${p.kind === 'tv' ? 'series' : 'cinema'}`, heading: withLang(p.heading, name), sub: p.sub, n: p.n,
        filter: { ...f, language: l, minVotes: cap(f.minVotes, 30), minImdbVotes: cap(f.minImdbVotes, 500) },
      });
    }
  }
  // fresh daily mixes, rotating by day
  const day = Math.floor(Date.parse(`${today}T00:00:00Z`) / 86400000);
  const combos = FRESH_LANGS.flatMap(([l, ln]) => FRESH_GENRES.map(([g, gl, e]) => ({ l, ln, g, gl, e })));
  for (let i = 0; i < Math.ceil(fresh * 0.7); i++) {
    const c = combos[(day * 7 + i * 11) % combos.length];
    jobs.push({ templateId: `fresh-${c.l}-${c.g.toLowerCase().replace(/[^a-z]+/g, '-')}`, periodKey: today, group: 'Fresh today', emoji: c.e, kicker: `${c.ln} cinema`, heading: `{n} ${c.ln} ${c.gl} You Should Watch`, n: 5, filter: { kind: 'movie', language: c.l, genre: c.g, minVotes: ['ta', 'ml', 'te', 'hi'].includes(c.l) ? '20' : '100', minRating: '6.5', sort: 'score' } });
  }
  for (let i = 0; i < Math.floor(fresh * 0.3); i++) {
    const p = presets[(day * 5 + i * 13) % presets.length];
    jobs.push({ templateId: `more-${p.id}`, periodKey: today, group: 'Fresh today', emoji: p.emoji, kicker: 'More picks', heading: /^Top \{n\}/.test(p.heading) ? p.heading.replace('Top {n}', '{n} More') : /^\{n\} More\b/.test(p.heading) ? `${p.heading} — Part 2` : /^\{n\}/.test(p.heading) ? p.heading.replace(/^\{n\}/, '{n} More') : `${p.heading} — Part 2`, n: p.n, filter: presetFilter(p), skip: p.n });
  }

  const usedToday = new Map<string, number>();
  const out: ReadyInput[] = [];
  const run = async (j: Job) => {
    const res = await worldApi.list({ ...j.filter, skip: j.skip || 0, take: j.n + 40 }).catch(() => null);
    if (!res) return;
    const fresh = j.periodKey === today;
    // mixed-language gem / world lists: at most 2 titles per language, so it isn't all anime or all English
    const spread = !j.filter.language && (!!j.filter.gems || !!j.filter.notLanguage || !!j.filter.awarded);
    const perLang = new Map<string, number>();
    const items = res.items
      .filter(t => t.status !== 'REJECTED' && !avoid.has(t.id) && (!fresh || (usedToday.get(t.id) || 0) < 3))
      .filter(t => {
        if (!spread) return true;
        const k = t.language || '?';
        perLang.set(k, (perLang.get(k) || 0) + 1);
        return (perLang.get(k) || 0) <= 2;
      })
      .slice(0, Math.min(j.n, MAX_TITLES));
    if (items.length < Math.min(3, j.n, MAX_TITLES)) return;
    if (fresh) items.forEach(t => usedToday.set(t.id, (usedToday.get(t.id) || 0) + 1));
    const kindWord = items.every(t => t.kind === 'tv') ? 'series' : items.length === 1 ? 'movie' : 'movies';
    out.push({
      templateId: j.templateId, periodKey: j.periodKey, group: j.group, emoji: j.emoji, kicker: j.kicker,
      heading: j.heading.replace('{n}', String(items.length)), subheading: j.sub ? j.sub.replace('{n}', String(items.length)) : `${items.length} ${kindWord} worth your time`,
      style: 'world', itemIds: items.map(t => t.id), preview: items.map(t => ({ id: t.id, title: t.title, poster: posterOf(t.posterPath) })),
      themeBase: themeFor(`world:${j.templateId}:${j.periodKey}`, moodOf(`${j.heading} ${j.group}`)), cta: 'watched', numbered: true,
      status: items.every(t => t.status === 'APPROVED') ? 'READY' : 'NEEDS_OK',
    });
  };
  // a few at a time — gentle on the backend
  for (let i = 0; i < jobs.length; i += 4) await Promise.all(jobs.slice(i, i + 4).map(run));
  return out;
}

/** posts from your own filters: they stay until you delete them */
export const KEEP_PERIOD = 'filters';
/** Periods still current (older untouched posts are cleared). */
export const keepPeriods = (desk: Desk, today = todayIst()) =>
  desk === 'world' ? [KEEP_PERIOD, weekStart(today), today, addDays(today, -1), addDays(today, -2)] : [KEEP_PERIOD, weekStart(today), today];

// ───────────────────────── what a post is "about" (for the title finder) ─────────────────────────

/** the order ready-mades show in: today and this week first, the parts of one list together */
const GROUP_ORDER = ['Today', 'This week', 'By day', 'Next week', 'Platforms', 'Languages', 'Coming up'];
export function readyOrder(a: { group: string; templateId: string }, b: { group: string; templateId: string }): number {
  const g = (x: string) => (GROUP_ORDER.indexOf(x) + 1 || 99);
  const first = (x: string) => (baseTemplate(x) === 'week-all' ? 0 : baseTemplate(x) === 'week-left' ? 1 : 2);
  const [x, y] = [baseTemplate(a.templateId), baseTemplate(b.templateId)];
  return g(a.group) - g(b.group) || first(a.templateId) - first(b.templateId) || (x === y ? a.templateId.localeCompare(b.templateId) : g(a.group) < 99 ? x.localeCompare(y) : 0);
}

/** The list preset behind a World ready-made post (for its rating source / awards), if any. */
export function worldPresetOf(templateId: string, today = todayIst()) {
  const m = baseTemplate(templateId).match(/^(?:list|more)-(.+)$/);
  return m ? listPresets(Number(today.slice(0, 4))).find(x => x.id === m[1]) || null : null;
}

export interface WorldScope { label: string; filter: Parameters<typeof worldApi.list>[0] }
/** World: the list's own filter (genre, language, years, provider…) so the finder shows only fitting titles. */
export function worldScope(templateId: string, today = todayIst()): WorldScope | null {
  const l = templateLang(templateId);
  const sc = worldScope0(baseTemplate(templateId), today);
  return sc && l ? { label: `${sc.label} · ${langLabel(l)}`, filter: { ...sc.filter, language: l } } : sc;
}
function worldScope0(templateId: string, today: string): WorldScope | null {
  const presets = listPresets(Number(today.slice(0, 4)));
  const m = templateId.match(/^(?:list|more)-(.+)$/);
  if (m) {
    const p = presets.find(x => x.id === m[1]);
    return p ? { label: `${p.emoji} ${p.label}`, filter: presetFilter(p) } : null;
  }
  // weekday moods: any well-rated title can be added (the mood itself comes from reviews, not from a filter)
  if (templateId.startsWith('mood-')) { const tv = templateId.startsWith('mood-sunday-binge'); return { label: tv ? '📺 Well-rated series' : '🎬 Well-rated films', filter: { kind: tv ? 'tv' : 'movie', minRating: '7', sort: 'score' } }; }
  const f = templateId.match(/^fresh-([a-z]{2})-(.+)$/);
  if (f) {
    const lang = FRESH_LANGS.find(([l]) => l === f[1]);
    const g = FRESH_GENRES.find(([gg]) => gg.toLowerCase().replace(/[^a-z]+/g, '-') === f[2]);
    if (lang && g) return { label: `${g[2]} ${lang[1]} ${g[1]}`, filter: { kind: 'movie', language: lang[0], genre: g[0], sort: 'score' } };
  }
  return null;
}

/** The platform a post is about ("platform-now-prime-video" → "prime-video"), if any. */
export const platformOf = (templateId: string) => baseTemplate(templateId).match(/^(?:week-platform|next-week-platform|platform-soon|platform-now)-([^~]+)/)?.[1] || null;
/** … and only its movies or its series, if so */
export const platformKind = (templateId: string) => baseTemplate(templateId).match(/^platform-(?:soon|now)-[^~]+~(movie|tv)$/)?.[1] || null;
/** What a post's titles are doing today, from their dates: still to come, out today, or all out. */
export function dateStatus(dates: Array<string | null | undefined>, today = todayIst(), word = 'streaming'): { text: string; tone: 'soon' | 'today' | 'out' } | null {
  const ds = dates.filter(Boolean).map(d => d!.slice(0, 10)).sort();
  if (!ds.length) return null;
  const now = ds.filter(d => d === today).length, next = ds.find(d => d > today), done = ds.filter(d => d <= today).length;
  if (now) return { text: ds.length === 1 ? '🔔 Out today' : `🔔 ${now} out today`, tone: 'today' };
  if (!next) return { text: ds.length === 1 ? `▶️ Now ${word}` : `▶️ All ${word}`, tone: 'out' };
  const when = next === addDays(today, 1) ? 'tomorrow' : fmtDate(next, { day: 'numeric', month: 'short' });
  return { text: done ? `${done} of ${ds.length} out · next ${when}` : ds.length === 1 ? `⏳ ${when === 'tomorrow' ? 'Tomorrow' : when}` : `⏳ First ${when}`, tone: 'soon' };
}

export interface DeskScope<T> { label: string; test: (r: T) => boolean }
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
/** OTT / Cinema: language, platform, type, genre or "in cinemas now" — whatever the post is built around. */
export function deskScope<T extends { language: string | null; genres: string | null; contentType?: string; platform?: string | null; dubLanguage?: string | null; dubs?: string[]; releaseDate: string | null }>(
  desk: 'ott' | 'cinema', templateId: string, today = todayIst(),
): DeskScope<T> | null {
  const l = templateLang(templateId);
  const sc = deskScope0<T>(desk, baseTemplate(templateId), today);
  if (!l) return sc;
  const inL = (r: T) => r.language === l || ((r as unknown as CinemaRelease).alsoIn || '').split(',').includes(l);
  return { label: sc ? `${sc.label} · ${langLabel(l)}` : `🗣 ${langLabel(l)}`, test: r => inL(r) && (!sc || sc.test(r)) };
}
function deskScope0<T extends { language: string | null; genres: string | null; contentType?: string; platform?: string | null; dubLanguage?: string | null; dubs?: string[]; releaseDate: string | null }>(
  desk: 'ott' | 'cinema', templateId: string, today: string,
): DeskScope<T> | null {
  let m = templateId.match(/^(?:week|now)-lang-(.+)$/);
  if (m) return { label: `🗣 ${langName(m[1])}`, test: r => r.language === m![1] || (desk === 'cinema' && ((r as unknown as CinemaRelease).alsoIn || '').split(',').includes(m![1])) };
  const [pf, pk] = [platformOf(templateId), platformKind(templateId)];
  if (pf) return { label: pk ? `📺 This platform’s ${pk === 'tv' ? 'series' : 'movies'}` : '📺 This platform', test: r => !!r.platform && slug(r.platform) === pf && (!pk || r.contentType === pk) };
  if (templateId === 'week-movies') return { label: '🎬 Movies', test: r => r.contentType === 'movie' };
  if (templateId === 'week-series') return { label: '📺 Series', test: r => r.contentType === 'tv' };
  if (templateId === 'week-dubbed') return { label: '🎙 Dubbed', test: r => !!r.dubLanguage || !!r.dubs?.length };
  m = templateId.match(/^genre-(.+)$/);
  const g = m && GENRES.find(x => x.id === m![1]);
  if (g) return { label: `${g.emoji} ${g.label}`, test: r => g.re.test(r.genres || '') };
  if (desk === 'cinema' && (templateId === 'now' || templateId.startsWith('now-'))) return { label: '🎬 In cinemas now', test: r => cinemaBucket(r as unknown as CinemaRelease, today) === 'now' };
  return null;
}

/** Labelled ratings for OTT / Cinema titles (from the World database, matched by TMDB id). */
export type ScoreMap = Record<string, { score: number | null; source: string | null; votes: number | null; rank: number | null }>;
export const fetchScores = (items: Array<{ tmdbId: number | null; contentType?: string }>) =>
  apiFetch('/world/scores', send('POST', { items: items.filter(i => i.tmdbId).slice(0, 500).map(i => ({ tmdbId: i.tmdbId, kind: i.contentType === 'tv' ? 'tv' : 'movie' })) })).then(r => json<ScoreMap>(r));
export const scoreKey = (r: { tmdbId: number | null; contentType?: string }) => `${r.contentType === 'tv' ? 'tv' : 'movie'}:${r.tmdbId}`;
