import { BadRequestException, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CriticsService } from '../extras/critics.service';
import { MoodsService } from '../moods/moods.service';
import { peopleLove, shortStory } from '../moods/moods.util';
import { SpecialSourcesService } from '../specials/sources.service';
import { TopSourcesService, readJson, writeJson } from './sources.service';
import { Angle, INDIAN, Raw, SIZES, SavedFilter, TOP_SECTIONS, TopFilter, TopList, TopSection, TopTitle, anglesOf, cleanFilter, countLists, filterKey, listsOf, finder, scoreOf, stickerOf, subOf, whatOf, yearsOf } from './toplists.util';

const istToday = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
/** newspapers' reviews are read for the best ones of a filter, this many */
const READ_TOP = 24;
const DAY = 86400000;
/** ready filters for sections where you saved none yet */
const STARTERS: Array<[string, Partial<TopFilter>]> = [['Tamil crime', { languages: ['ta'], genres: ['Crime'] }], ['Malayalam thrillers', { languages: ['ml'], genres: ['Thriller'] }], ['Hindi comedy', { languages: ['hi'], genres: ['Comedy'] }], ['Telugu action', { languages: ['te'], genres: ['Action'] }], ['Korean thrillers', { languages: ['ko'], genres: ['Thriller'] }], ['World horror', { genres: ['Horror'] }]];

const FIELDS = { id: true, kind: true, tmdbId: true, imdbId: true, title: true, year: true, language: true, countries: true, genres: true, runtime: true, seasons: true, overview: true, posterPath: true, status: true, imdbRating: true, imdbVotes: true, tmdbRating: true, tmdbVotes: true, rtCritics: true, metascore: true, popularity: true, providersIn: true, imdbType: true, awards: true } as const;
type Row = { id: string; kind: string; tmdbId: number; imdbId: string | null; title: string; year: number | null; language: string | null; genres: string | null; overview: string | null; posterPath: string | null; seasons: number | null; status: string; imdbRating: number | null; imdbVotes: number | null; tmdbRating: number | null; tmdbVotes: number | null; rtCritics: number | null; metascore: number | null; popularity: number | null; countries?: string | null; runtime?: number | null; providersIn?: string | null; imdbType?: string | null; awards?: string | null; platform?: string | null };
export interface Reading { step: string; done: number; total: number }

type Ref = Pick<TopTitle, 'id' | 'key' | 'kind' | 'title' | 'year' | 'language'>;

/** Ready-made Top 5 / 7 / 10 posts from the filters you choose, ranked from every source we can read, for every section. */
@Injectable()
export class TopListsService implements OnModuleDestroy {
  private readonly logger = new Logger(TopListsService.name);
  private reading = new Map<string, Reading>();
  private rows = new Map<string, { at: number; rows: Row[] }>();
  private facets = new Map<string, { at: number; data: unknown }>();
  private stopped = false;
  constructor(private readonly prisma: PrismaService, private readonly critics: CriticsService, private readonly moods: MoodsService, private readonly facts: SpecialSourcesService, private readonly src: TopSourcesService) {}
  onModuleDestroy() { this.stopped = true; }

  private section(s: unknown): TopSection { if (!(TOP_SECTIONS as readonly unknown[]).includes(s)) throw new BadRequestException(`section must be one of ${TOP_SECTIONS.join(', ')}`); return s as TopSection; }

  // ───────────────────────── which titles fit ─────────────────────────
  private async fitting(section: TopSection, f: TopFilter, whole = true): Promise<Row[]> {
    const k = `${filterKey(section, f)}${whole ? '' : '+'}`; const hit = this.rows.get(k);
    if (hit && Date.now() - hit.at < 5 * 60000) return hit.rows;
    const has = (r: Row) => { const g = (r.genres || '').split(',').map(x => x.trim()); return f.genres.every(x => g.includes(x)); };
    let rows: Row[];
    if (section === 'cinema') {
      rows = ((await this.moods.deskItems('cinema')) as Row[]).filter(r => has(r) && (!f.languages.length || f.languages.includes(r.language || '')));
    } else {
      rows = ((await this.prisma.worldTitle.findMany({
        where: {
          kind: f.kind, status: { not: 'REJECTED' }, posterPath: { not: null }, ...(f.languages.length ? { language: { in: f.languages } } : {}), ...(f.yearFrom || f.yearTo ? { year: { ...(f.yearFrom ? { gte: f.yearFrom } : {}), ...(f.yearTo ? { lte: f.yearTo } : {}) } } : {}),
          ...(f.country ? { countries: { contains: f.country } } : {}), AND: [...f.genres.map(g => ({ genres: { contains: g } })), ...(section === 'ott' || f.platform ? [{ providersIn: { contains: f.platform || '"name"' } }] : []), ...(section === 'onthisday' ? [{ releaseDate: { contains: `-${istToday().slice(5, 7)}-` } }] : [])],
          OR: [{ imdbVotes: { gte: 1000 }, imdbRating: { gte: 6 } }, { language: { in: [...INDIAN] }, imdbVotes: { gte: 100 }, imdbRating: { gte: 6 } }],
        }, select: FIELDS,
      })) as Row[]).filter(r => has(r) && !(r.kind === 'movie' && r.imdbType && !/^(movie|tvMovie)$/.test(r.imdbType)));
      if (section === 'ott' || f.platform) rows = rows.filter(r => { const s = streams(r); return f.platform ? s.includes(f.platform) : s.length > 0; });
      if (section === 'trends' && whole) rows = rows.sort((a, b) => (b.popularity || 0) - (a.popularity || 0)).slice(0, 80);
      // characters: only where at least two reviewers praise the acting or the people in it
      if (section === 'characters') rows = rows.filter(r => this.moods.heard(`${r.kind}:${r.tmdbId}`).filter(v => /\b(performance|performs|acting|portray\w*|character(?!istic)\w*|chemistry)\b/i.test(v.text)).length >= 2);
    }
    if (this.rows.size > 60) this.rows.clear();
    this.rows.set(k, { at: Date.now(), rows });
    return rows;
  }
  /** what the lists on the internet are searched for: "Tamil crime movies" (each language on its own) */
  private subjects(f: TopFilter): string[] {
    const langs = f.languages.length ? f.languages.slice(0, 3) : [''];
    return langs.map(l => [whatOf({ ...f, languages: l ? [l] : [] }).lead.toLowerCase().trim(), f.kind === 'tv' ? 'web series' : 'movies'].filter(Boolean).join(' '));
  }
  private async titles(section: TopSection, f: TopFilter): Promise<{ titles: TopTitle[]; unrated: number; /** liked by some, not by most: left out */ fine: number; unread: Ref[]; lists: Array<{ type: string; name: string; title: string; url: string; count: number }> }> {
    const rows = await this.fitting(section, f);
    const named = rows.map(r => ({ key: r.id, title: r.title, year: r.year, votes: r.imdbVotes || 0 }));
    const find = finder(named);
    const listed = new Map<string, Raw['listed']>(); const lists: Array<{ type: string; name: string; title: string; url: string; count: number }> = [];
    const put = (id: string, x: Raw['listed'][number]) => { const a = listed.get(id) || []; if (!a.some(y => y.type === x.type && y.name === x.name)) listed.set(id, [...a, x]); };
    for (const s of this.subjects(f)) for (const x of this.src.get(s)?.sources || []) {
      const ids = find(x.text);
      if (ids.length < 3) continue; // fewer isn't a list of these
      lists.push({ type: x.type, name: x.name, title: x.title, url: x.url, count: ids.length });
      ids.forEach(id => put(id, { type: x.type, name: x.name }));
    }
    const byImdb = new Map(rows.filter(r => r.imdbId).map(r => [r.imdbId!, r.id]));
    for (const [n, ids] of Object.entries(this.facts.lists.lists)) for (const i of ids) if (byImdb.has(i)) put(byImdb.get(i)!, { type: 'poll', name: n });
    const won = new Map<string, string[]>();
    for (const [n, ids] of Object.entries(this.facts.lists.awards)) for (const i of ids) if (byImdb.has(i)) won.set(byImdb.get(i)!, [...(won.get(byImdb.get(i)!) || []), n]);
    const known = this.critics.known();
    let unrated = 0, fine = 0; const titles: TopTitle[] = []; const unread: Array<Ref & { popularity: number }> = [];
    for (const r of rows) {
      const raw: Raw = { imdb: r.imdbRating, imdbVotes: r.imdbVotes || 0, tmdb: r.tmdbRating, tmdbVotes: r.tmdbVotes || 0, rt: r.rtCritics, meta: r.metascore, press: this.press(section, r, known), listed: listed.get(r.id) || [], language: r.language, year: r.year };
      // the app recommends only what people really like: a series that is just "fine" (or a film below that) stays out; cinema films are too new for it
      if (section !== 'cinema' && !peopleLove({ kind: r.kind, language: r.language, imdb: r.imdbRating })) { fine++; continue; }
      const s = scoreOf(raw);
      if (!s) { unrated++; unread.push({ id: r.id, key: `${r.kind}:${r.tmdbId}`, kind: r.kind as 'movie' | 'tv', title: r.title, year: r.year, language: r.language, popularity: r.popularity || 0 }); continue; }
      const x = this.facts.facts[`${r.kind}:${r.tmdbId}`];
      titles.push({
        ...s, id: r.id, key: `${r.kind}:${r.tmdbId}`, kind: r.kind as 'movie' | 'tv', title: r.title, year: r.year, language: r.language, genres: (r.genres || '').split(',').map(g => g.trim()).filter(Boolean), runtime: r.runtime ?? null, seasons: r.seasons, posterPath: r.posterPath, status: r.status, overview: r.overview || '', raw,
        stream: streams(r), awards: won.get(r.id) || (r.awards || '').split('|').map(a => a.trim()).filter(Boolean), directors: (x?.d || []).map(p => p[1]), cast: (x?.a || []).slice(0, 4).map(p => p[1]), themes: x?.k || [],
      });
    }
    return { titles: titles.sort((a, b) => b.score - a.score), unrated, fine, unread: unread.sort((a, b) => b.popularity - a.popularity), lists: lists.sort((a, b) => b.count - a.count) };
  }
  private ref = (section: TopSection, r: { id: string; kind: string; tmdbId: number }): [string, string] => (section === 'cinema' ? ['cinema', r.id] : ['lines', `${r.kind}-${r.tmdbId}`]);
  /** newspapers' and film sites' ratings already read */
  private press(section: TopSection, r: Row, known: Set<string>): Raw['press'] {
    const at = this.ref(section, r); if (!known.has(at.join('-'))) return [];
    const f = this.critics.read(...at);
    return (f?.reviews || []).filter(x => x.of5 != null && x.of5 >= 0 && x.of5 <= 5).map(x => ({ who: x.outlet, of5: x.of5! }));
  }

  // ───────────────────────── reading the sources (in the background) ─────────────────────────
  private gather(section: TopSection, f: TopFilter, top: Ref[]) {
    const k = filterKey(section, f);
    if (this.reading.has(k)) return;
    const subjects = section === 'cinema' ? [] : this.subjects(f).filter(s => !this.src.fresh(s));
    const old = (t: Ref) => { const c = this.critics.read(...this.ref(section, { id: t.id, kind: t.kind, tmdbId: Number(t.key.split(':')[1]) })); return !c || Date.now() - Date.parse(c.fetchedAt) > (c.blocked ? 1 : 45) * DAY; };
    const reviews = top.filter((t, i) => (section === 'cinema' ? i < 60 : i < READ_TOP) && old(t));
    if (!subjects.length && !reviews.length) return;
    const p: Reading = { step: 'Reading channels’ and newspapers’ lists', done: 0, total: subjects.length }; this.reading.set(k, p);
    (async () => {
      for (const s of subjects) { await this.src.read(s); p.done++; }
      Object.assign(p, { step: 'Reading newspapers’ reviews', done: 0, total: reviews.length });
      for (let i = 0; i < reviews.length && !this.stopped; i += 3) {
        await Promise.all(reviews.slice(i, i + 3).map(t => this.critics.get(...this.ref(section, { id: t.id, kind: t.kind, tmdbId: Number(t.key.split(':')[1]) }), { title: t.title, year: t.year, kind: t.kind, language: t.language, wikiTitle: null }, true).catch(() => null)));
        p.done = Math.min(i + 3, reviews.length);
      }
    })().catch((e: Error) => this.logger.warn(`[Top lists] ${e.message}`)).finally(() => this.reading.delete(k));
  }

  // ───────────────────────── the lists ─────────────────────────
  private angles(section: TopSection, f: TopFilter, titles: TopTitle[]): Angle[] {
    const why = section === 'onthisday' ? `Released in ${new Date().toLocaleDateString('en-GB', { month: 'long', timeZone: 'Asia/Kolkata' })}` : section === 'trends' ? 'Most looked-up right now' : section === 'cinema' ? 'In cinemas now' : section === 'characters' ? 'Praised for the people in them' : '';
    return anglesOf(titles, f, Number(istToday().slice(0, 4)), why, section === 'cinema' ? 55 : 62, section === 'cinema' ? ' in Cinemas Now' : yearsOf(f)); // (new films: few votes yet, so their scores sit nearer the middle)
  }
  /** starts the id of a post; "_tv" tells the World page's tabs that it is about series */
  /** the start of every list's id; the filters behind it are remembered, so a post made from it can offer more of the same */
  private key(section: TopSection, f: TopFilter) {
    const key = `${section}${f.kind === 'tv' ? '_tv' : ''}-${filterKey(section, f)}`;
    this.byKey ||= readJson<Record<string, TopFilter>>('by-key.json', {});
    if (!this.byKey[key]) { this.byKey = Object.fromEntries([...Object.entries(this.byKey).slice(-3000), [key, f]]); writeJson('by-key.json', this.byKey); }
    return key;
  }
  private byKey: Record<string, TopFilter> | null = null;
  /** the filters a list was made from (null: made before they were remembered) */
  filterOf(id: string): { filter: TopFilter | null } {
    this.byKey ||= readJson<Record<string, TopFilter>>('by-key.json', {});
    const key = id.match(/^([a-z]+(?:_tv)?-[a-z0-9]+)(?:-|$)/)?.[1] || '';
    return { filter: Object.hasOwn(this.byKey, key) ? this.byKey[key] : null };
  }
  private used() { return new Set(readJson<string[]>('made.json', [])); }
  private out(l: TopList, section: TopSection) {
    return { ...l, desk: section === 'cinema' ? 'cinema' : 'world', titles: l.titles.map((t, i) => ({ id: t.id, title: t.title, year: t.year, language: t.language, posterPath: t.posterPath, status: t.status, score: Math.round(t.score), critics: t.critics, parts: t.parts, listed: t.raw.listed.map(x => x.name).slice(0, 8), stream: t.stream.slice(0, 3), sticker: stickerOf(t, i + 1) })) };
  }
  async make(b: { section?: unknown; filter?: Partial<TopFilter>; size?: unknown; round?: unknown }) {
    const section = this.section(b.section); const f = cleanFilter(b.filter); const size = SIZES.find(s => s === Number(b.size)) || 7; const round = Math.max(0, Math.min(500, Math.floor(Number(b.round) || 0)));
    const { titles, unrated, fine, unread, lists } = await this.titles(section, f);
    // films in cinemas are judged by reviews first: also read those of the ones without a rating
    this.gather(section, f, section === 'cinema' ? [...titles.slice(0, 12), ...unread] : titles);
    const angles = this.angles(section, f, titles); const key = this.key(section, f);
    return {
      section, filter: f, size, what: whatOf(f).all + yearsOf(f), matching: titles.length, unrated, fine, possible: countLists(angles), reading: this.reading.get(filterKey(section, f)) || null, sources: this.src.connected(), lists: lists.slice(0, 40),
      read: { reviews: titles.filter(t => t.raw.press.length).length, outlets: new Set(titles.flatMap(t => t.raw.press.map(p => p.who))).size, rt: titles.filter(t => t.raw.rt != null).length, meta: titles.filter(t => t.raw.meta != null).length },
      sizes: SIZES.filter(s => angles.some(a => a.titles.length >= s)),
      posts: listsOf(angles, { key, size, seed: istToday(), round, used: this.used(), sub: subOf(f) }).map(l => this.out(l, section)),
    };
  }
  /** a slim row for a section's page: one list from each saved filter, another one every day */
  async today(sectionIn: unknown) {
    const section = this.section(sectionIn); const mine = this.saved().filter(s => s.section === section);
    const from = mine.length ? mine.slice(0, 6) : section === 'cinema' ? [{ id: 's', section, name: 'All films in cinemas', filter: cleanFilter({}), size: 7 }] : STARTERS.map(([name, f], i) => ({ id: `s${i}`, section, name, filter: cleanFilter(f), size: 7 }));
    const day = Math.floor(Date.parse(istToday()) / DAY); const out: Array<{ saved: SavedFilter; post: ReturnType<TopListsService['out']> }> = [];
    for (const s of from) {
      const { titles } = await this.titles(section, s.filter);
      const size = SIZES.filter(n => n <= s.size && titles.length >= n).pop(); if (!size) continue;
      const all: TopList[] = listsOf(this.angles(section, s.filter, titles), { key: this.key(section, s.filter), size, seed: istToday(), round: 0, used: this.used(), sub: subOf(s.filter) });
      // one filter alone fills the row with three of its lists
      for (let i = 0; i < Math.min(from.length === 1 ? 3 : 1, all.length); i++) out.push({ saved: s, post: this.out(all[(day + i) % all.length], section) });
      if (out.length >= 3) break;
    }
    return { section, own: mine.length > 0, saved: mine, lists: out };
  }
  /** the languages, genres, countries and platforms that have titles, most first */
  async options(sectionIn: unknown, kindIn: unknown) {
    const section = this.section(sectionIn); const kind = kindIn === 'tv' && section !== 'cinema' ? 'tv' : 'movie'; const k = `${section}|${kind}`; const hit = this.facets.get(k);
    if (hit && Date.now() - hit.at < 10 * 60000) return hit.data;
    const rows = await this.fitting(section, cleanFilter({ kind }), false); // the choices: from all titles, not only the most looked-up
    const count = (of: (r: Row) => string[]) => { const m = new Map<string, number>(); for (const r of rows) for (const v of of(r)) m.set(v, (m.get(v) || 0) + 1); return [...m].filter(([, n]) => n >= (section === 'cinema' ? 1 : SIZES[0])).sort((a, b) => b[1] - a[1]).map(([value, n]) => ({ value, n })); };
    const cut = (x: string | null | undefined) => (x || '').split(',').map(v => v.trim()).filter(Boolean);
    const data = { section, kind, total: rows.length, languages: count(r => (r.language ? [r.language] : [])), genres: count(r => cut(r.genres).filter(g => g !== 'TV Movie')), countries: count(r => cut(r.countries)).slice(0, 60), platforms: count(streams).slice(0, 30) };
    this.facets.set(k, { at: Date.now(), data });
    return data;
  }
  /** story, ratings and sticker for the titles on a post */
  async about(ids: string[], cinema: boolean) {
    const list = ids.slice(0, 30);
    const rows: Row[] = cinema ? ((await this.moods.deskItems('cinema')) as Row[]).filter(r => list.includes(r.id)) : ((await this.prisma.worldTitle.findMany({ where: { id: { in: list } }, select: FIELDS })) as Row[]);
    const listed = new Map<string, Raw['listed']>(); const named = rows.map(r => ({ key: r.id, title: r.title, year: r.year, votes: r.imdbVotes || 0 }));
    const find = finder(named);
    for (const s of cinema ? [] : this.src.everything()) { const on = find(s.text); if (on.length >= 2) on.forEach(id => listed.set(id, [...(listed.get(id) || []), { type: s.type, name: s.name }])); }
    const known = this.critics.known();
    return Object.fromEntries(rows.map(r => {
      const raw: Raw = { imdb: r.imdbRating, imdbVotes: r.imdbVotes || 0, tmdb: r.tmdbRating, tmdbVotes: r.tmdbVotes || 0, rt: r.rtCritics, meta: r.metascore, press: this.press(cinema ? 'cinema' : 'world', r, known), listed: [...(listed.get(r.id) || []), ...Object.entries(this.facts.lists.lists).filter(([, x]) => r.imdbId && x.includes(r.imdbId)).map(([name]) => ({ type: 'poll' as const, name }))], language: r.language };
      const s = scoreOf(raw);
      const t = { ...(s || { score: 0, critics: false, parts: [], sources: 0 }), raw, awards: (r.awards || '').split('|').filter(Boolean), language: r.language, title: r.title } as unknown as TopTitle;
      return [r.id, { story: shortStory(r.overview), why: s ? s.parts.filter(p => !/^named on/.test(p)).join(' + ') : '', critics: raw.press.map(p => p.who).slice(0, 4), sticker: stickerOf(t, 2) }];
    }));
  }

  // ───────────────────────── your filters, and what was made ─────────────────────────
  saved(): SavedFilter[] { return readJson<SavedFilter[]>('filters.json', []); }
  save(b: { section?: unknown; name?: unknown; filter?: Partial<TopFilter>; size?: unknown }) {
    const section = this.section(b.section); const filter = cleanFilter(b.filter); const id = `${section}-${filterKey(section, filter)}`;
    const name = String(b.name || '').trim().slice(0, 50) || [whatOf(filter).all + yearsOf(filter), subOf(filter)].filter(Boolean).join(' ');
    writeJson('filters.json', [{ id, section, name, filter, size: SIZES.find(s => s === Number(b.size)) || 7 }, ...this.saved().filter(s => s.id !== id)].slice(0, 200));
    return this.saved();
  }
  forget(id: string) { writeJson('filters.json', this.saved().filter(s => s.id !== id)); return this.saved(); }
  /** these became posts: they don't come again */
  made(ids: string[]) { writeJson('made.json', [...new Set([...readJson<string[]>('made.json', []), ...ids.map(String).filter(i => /^[\w\p{L}\p{M}-]{5,120}$/u.test(i))])].slice(-20000)); return { ok: true }; }
}
function streams(r: Row): string[] {
  try { return [...new Set((JSON.parse(r.providersIn || '[]') as Array<{ name: string; type: string }>).filter(p => p.type === 'stream' || p.type === 'free').map(p => p.name))]; } catch { return []; }
}
