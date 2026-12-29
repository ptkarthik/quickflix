import { oneEach } from '../ott/copies.util';
import { BadRequestException, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { CriticsService } from '../extras/critics.service';
import { TrendsService } from '../trends/trends.service';
import { abroadVoices } from './lines.util';
import { ALL_MOODS, Agreement, DAY_NAMES, INDIAN, Mood, Voice, agreementOf, criticVoices, fitsKind, moodsFor, peopleLove, ratingsAgree, shortStory, weekMix, whyLine } from './moods.util';

const DIR = path.join(process.cwd(), 'data', 'moods');
const FILE = path.join(DIR, 'voices.json');
// WIKIPEDIA_CONTACT is optional (backend/.env) — it gets a friendlier rate limit from Wikimedia
const UA = { 'User-Agent': `CineAIStudio/1.0 (${process.env.WIKIPEDIA_CONTACT || 'local film-post app'})` };
const DAY = 86400000;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const PER_MOOD = 110; // titles whose reviews are read per mood (best rated first)
const PER_MOOD_INDIAN = 60;
const MAX_PER_LIST = 12;
/** titles per round: one Wikidata + one Wikipedia request for all of them (Wikipedia limits how often we may ask) */
const BATCH = 40;
const WIKI_GAP = 6000;

export const SECTIONS = ['world', 'ott', 'cinema', 'characters', 'trends', 'onthisday'] as const;
export type Section = (typeof SECTIONS)[number];

/** what reviewers wrote about one title */
interface Entry { at: number; url: string | null; voices: Voice[]; /** something didn't answer — read again soon */ partial?: boolean; /** the news was searched for reviews too (new releases with few critics) */ news?: boolean }

const WORLD_FIELDS = {
  id: true, kind: true, tmdbId: true, imdbId: true, title: true, year: true, releaseDate: true, language: true, genres: true, overview: true, posterPath: true, seasons: true, status: true,
  imdbRating: true, imdbVotes: true, tmdbRating: true, tmdbVotes: true, rtCritics: true, metascore: true, rank: true, popularity: true,
} as const;
interface WorldRow {
  id: string; kind: string; tmdbId: number; imdbId: string | null; title: string; year: number | null; releaseDate: string | null; language: string | null; genres: string | null; overview: string | null;
  posterPath: string | null; seasons: number | null; status: string; imdbRating: number | null; imdbVotes: number | null; tmdbRating: number | null; tmdbVotes: number | null; rtCritics: number | null; metascore: number | null;
  rank: number | null; popularity: number | null;
}
/** a title on a section, whichever table it comes from */
type Item = WorldRow & { platform?: string | null; inNews?: string | null };

export interface MoodTitle {
  id: string; tmdbId: number; kind: string; title: string; year: number | null; language: string | null; genres: string | null; posterPath: string | null; status: string;
  story: string; why: string; words: string[]; reviewers: number; critics: string[]; url: string | null;
  imdb: number | null; rt: number | null; meta: number | null; tmdb: number | null; releaseDate: string | null; platform: string | null; inNews: string | null;
}

const istToday = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
const mondayOf = (d: string) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
const inLang = (w: { language: string | null }, lang?: string) => !lang || lang.split(',').includes(w.language || '');
const keyOf = (w: { kind: string; tmdbId: number }) => `${w.kind}:${w.tmdbId}`;

@Injectable()
export class MoodsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MoodsService.name);
  private voices = new Map<string, Entry>();
  private running: Promise<void> | null = null;
  private progress = { done: 0, total: 0, finishedAt: null as string | null, error: null as string | null };
  private timers: NodeJS.Timeout[] = [];
  private stopped = false;
  private wikiNext = 0;
  private pool: { at: number; rows: WorldRow[] } | null = null;

  constructor(private readonly prisma: PrismaService, private readonly critics: CriticsService, private readonly trends: TrendsService) {}

  onApplicationBootstrap() {
    try { this.voices = new Map(Object.entries(JSON.parse(fs.readFileSync(FILE, 'utf8')) as Record<string, Entry>)); } catch { /* first run */ }
    if (process.env.NODE_ENV === 'test') return;
    const tick = () => { this.build().catch(() => null); };
    this.timers.push(setTimeout(tick, 45000), setInterval(tick, 6 * 3600000));
  }
  onModuleDestroy() {
    this.stopped = true;
    this.timers.forEach(t => clearTimeout(t));
  }

  /** what was read about a title so far ("movie:123") */
  heard(key: string): Voice[] { return this.voices.get(key)?.voices || []; }

  status() {
    return { running: !!this.running, ...this.progress, titlesRead: this.voices.size };
  }

  // ───────────────────────── which titles ─────────────────────────

  /** well-rated World titles whose ratings agree across sources (cached for 10 minutes) */
  private async wellRated(): Promise<WorldRow[]> {
    if (this.pool && Date.now() - this.pool.at < 10 * 60000) return this.pool.rows;
    const rows = await this.prisma.worldTitle.findMany({
      where: { status: { not: 'REJECTED' }, posterPath: { not: null }, overview: { not: null }, imdbRating: { gte: 7 }, imdbVotes: { gte: 2000 }, OR: [{ imdbVotes: { gte: 15000 } }, { language: { in: [...INDIAN] } }] },
      select: WORLD_FIELDS, orderBy: { rank: 'desc' },
    });
    const good = rows.filter(w => peopleLove({ ...w, imdb: w.imdbRating }, true) && ratingsAgree(w, INDIAN.has(w.language || '')));
    this.pool = { at: Date.now(), rows: good };
    return good;
  }

  async deskItems(desk: 'ott' | 'cinema'): Promise<Item[]> {
    const today = istToday();
    const since = new Date(Date.parse(today) - (desk === 'ott' ? 120 : 60) * DAY).toISOString().slice(0, 10);
    const ok = { NOT: { status: 'REJECTED' }, tmdbId: { not: null }, releaseDate: { gte: since, lte: today }, OR: [{ status: 'APPROVED' }, { trust: { in: ['CONFIRMED', 'CORROBORATED'] } }] };
    const rows = desk === 'ott'
      ? oneEach(await this.prisma.ottRelease.findMany({ where: ok })).map(r => ({ ...r, kind: r.contentType === 'tv' ? 'tv' : 'movie' }))
      : (await this.prisma.cinemaRelease.findMany({ where: ok })).filter(r => !r.ottDate || r.ottDate > today).map(r => ({ ...r, kind: 'movie', platform: null }));
    const world = new Map((await this.prisma.worldTitle.findMany({ where: { tmdbId: { in: rows.map(r => r.tmdbId!) } }, select: WORLD_FIELDS })).map(w => [keyOf(w), w]));
    return rows.map(r => {
      const w = world.get(`${r.kind}:${r.tmdbId}`);
      return {
        ...(w || { imdbId: null, seasons: null, imdbRating: null, imdbVotes: null, tmdbRating: null, tmdbVotes: null, rtCritics: null, metascore: null, rank: null, popularity: null }),
        id: r.id, kind: r.kind, tmdbId: r.tmdbId!, title: r.title, year: w?.year ?? (Number((r.releaseDate || '').slice(0, 4)) || null), releaseDate: r.releaseDate, language: r.language,
        genres: r.genres || w?.genres || null, overview: r.overview || w?.overview || null, posterPath: r.posterPath, status: r.status, platform: r.platform,
      };
    });
  }

  /** released within 3 days of today's date, any year */
  private anniversary(rows: WorldRow[], today: string): WorldRow[] {
    const days = new Set([-3, -2, -1, 0, 1, 2, 3].map(d => new Date(Date.parse(today) + d * DAY).toISOString().slice(5, 10)));
    return rows.filter(w => w.releaseDate && days.has(w.releaseDate.slice(5, 10)) && w.releaseDate.slice(0, 4) < today.slice(0, 4));
  }

  // ───────────────────────── reading the reviews ─────────────────────────

  build(): Promise<void> {
    if (!this.running) {
      this.progress.error = null;
      this.running = this.read()
        .catch((e: Error) => { this.progress.error = e.message; this.logger.warn(`[Moods] ${e.message}`); })
        .finally(() => { this.running = null; this.progress.finishedAt = new Date().toISOString(); });
    }
    return this.running;
  }

  private async read() {
    const t0 = Date.now();
    const good = await this.wellRated();
    const want = new Map<string, { w: Item; desk?: 'ott' | 'cinema' }>();
    for (const desk of ['ott', 'cinema'] as const) for (const w of await this.deskItems(desk)) want.set(keyOf(w), { w, desk });
    // today's moods first, so the list you need now fills up first
    const day = new Date(`${istToday()}T00:00:00Z`).getUTCDay();
    for (const m of (['world', 'characters'] as const).flatMap(s => moodsFor(s)).sort((a, b) => ((a.day - day + 7) % 7) - ((b.day - day + 7) % 7))) {
      const fit = good.filter(w => fitsKind(m, w));
      for (const w of [...fit.filter(x => !INDIAN.has(x.language || '')).slice(0, PER_MOOD), ...fit.filter(x => INDIAN.has(x.language || '')).slice(0, PER_MOOD_INDIAN)]) if (!want.has(keyOf(w))) want.set(keyOf(w), { w });
    }
    for (let d = 0; d < 8; d++) for (const w of this.anniversary(good, new Date(Date.parse(istToday()) + d * DAY).toISOString().slice(0, 10))) if (!want.has(keyOf(w))) want.set(keyOf(w), { w });

    const stale = [...want.values()].filter(({ w, desk }) => {
      const e = this.voices.get(keyOf(w));
      // new releases gather reviews for weeks; old films' reviews hardly change
      return !e || Date.now() - e.at > (e.partial || (desk && !e.news && e.voices.filter(v => v.critic).length < 4) ? 0.2 : desk ? 4 : 90) * DAY;
    });
    this.progress = { done: 0, total: stale.length, finishedAt: null, error: null };
    let newsLeft = 80; // news searches for new releases, per run
    for (let i = 0; i < stale.length && !this.stopped; i += BATCH) {
      const chunk = stale.slice(i, i + BATCH);
      const ids = new Map<string, string>(); // title key → IMDb id
      const viewers = new Map<string, Voice[] | null>();
      for (let n = 0; n < chunk.length; n += 5) {
        await Promise.all(chunk.slice(n, n + 5).map(async ({ w }) => {
          const j = await this.tmdb(`/${w.kind}/${w.tmdbId}`, { append_to_response: 'reviews,external_ids' });
          const imdb = w.imdbId || j?.external_ids?.imdb_id;
          if (imdb) ids.set(keyOf(w), imdb);
          viewers.set(keyOf(w), j ? (j.reviews?.results || []).map((r: { author?: string; content?: string }, x: number) => ({ who: `viewer ${r.author || x}`, critic: false, text: String(r.content || '').slice(0, 1500) })) : null);
        }));
      }
      const articles = await this.articles([...ids.values()]);
      for (const { w, desk } of chunk) {
        const k = keyOf(w);
        const a = articles?.get(ids.get(k) || '');
        const voices: Voice[] = [...(a ? criticVoices(a.text, w.title) : []), ...(viewers.get(k) || [])];
        let news = false;
        if (desk && newsLeft > 0 && voices.filter(v => v.critic).length < 4) {
          newsLeft--;
          news = true;
          const c = await this.critics.get(desk, w.id, { title: w.title, year: w.year, kind: w.kind === 'tv' ? 'tv' : 'movie', language: w.language, wikiTitle: a?.title || null }, false).catch(() => null);
          for (const r of c?.reviews || []) {
            if (voices.some(v => v.who.toLowerCase() === r.outlet.toLowerCase()) || (r.of5 != null && r.of5 < 3)) continue;
            voices.push({ who: r.outlet, critic: true, text: [r.oneLiner, r.headline].filter(Boolean).join('. ') });
          }
        }
        const partial = !articles || viewers.get(k) === null;
        const old = this.voices.get(k);
        if (partial && old && old.voices.length >= voices.length) continue; // an outage never wipes what we have
        this.voices.set(k, { at: Date.now(), url: a?.title ? `https://en.wikipedia.org/wiki/${encodeURIComponent(a.title.replace(/ /g, '_'))}` : null, voices, ...(partial ? { partial: true } : {}), ...(news ? { news } : {}) });
      }
      this.progress.done = Math.min(i + BATCH, stale.length);
      this.save();
    }
    this.save();
    if (stale.length) this.logger.log(`[Moods] read reviews of ${this.progress.done} titles in ${Math.round((Date.now() - t0) / 1000)} s`);
  }

  /** what critics and viewers wrote about these films; the ones not read yet are read now */
  async voicesOf(films: Array<{ title: string; year: number | null; kind: string; tmdbId?: number; language: string | null }>): Promise<Voice[][]> {
    const plain = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');
    const found = await Promise.all(films.map(async f => {
      let id = f.tmdbId;
      if (!id) {
        // only the same film: same title, and the same year when we know it
        const j = await this.tmdb(`/search/${f.kind === 'tv' ? 'tv' : 'movie'}`, { query: f.title });
        const hits = ((j?.results || []) as Array<{ id: number; title?: string; name?: string; release_date?: string; first_air_date?: string }>).filter(r => plain(r.title || r.name || '') === plain(f.title) && (!f.year || Math.abs(Number((r.release_date || r.first_air_date || '').slice(0, 4)) - f.year) <= 1));
        if (hits.length === 1 || (hits.length && f.year)) id = hits[0].id;
      }
      if (!id) return null;
      const key = `${f.kind}:${id}`;
      const e = this.voices.get(key);
      if (e && !e.partial) return { f, id, key, done: true };
      const j = await this.tmdb(`/${f.kind}/${id}`, { append_to_response: 'reviews,external_ids' });
      const viewers: Voice[] | null = j ? (j.reviews?.results || []).map((r: { author?: string; content?: string }, x: number) => ({ who: `viewer ${r.author || x}`, critic: false, text: String(r.content || '').slice(0, 1500) })) : null;
      return { f, id, key, done: false, imdb: j?.external_ids?.imdb_id as string | undefined, viewers };
    }));
    const todo = found.filter(x => x && !x.done);
    if (todo.length) {
      const articles = await this.articles(todo.flatMap(x => (x!.imdb ? [x!.imdb] : [])));
      await Promise.all(todo.map(async x => {
        const { f, key, imdb, viewers } = x!;
        const a = articles?.get(imdb || '');
        const voices: Voice[] = [...(a ? criticVoices(a.text, f.title) : []), ...(viewers || [])];
        // newer films: critics in the news as well (old reviews aren't in there)
        if (voices.filter(v => v.critic).length < 6 && (f.year || 0) >= new Date().getFullYear() - 2) {
          const c = await this.critics.get('lines', key.replace(':', '-'), { title: f.title, year: f.year, kind: f.kind === 'tv' ? 'tv' : 'movie', language: f.language, wikiTitle: a?.title || null }, false).catch(() => null);
          for (const r of c?.reviews || []) if (!voices.some(v => v.who.toLowerCase() === r.outlet.toLowerCase())) voices.push({ who: r.outlet, critic: true, text: [r.oneLiner, r.headline].filter(Boolean).join('. ') });
        }
        const partial = !articles || !viewers;
        const old = this.voices.get(key);
        if (partial && old && old.voices.length >= voices.length) return;
        this.voices.set(key, { at: Date.now(), url: a?.title ? `https://en.wikipedia.org/wiki/${encodeURIComponent(a.title.replace(/ /g, '_'))}` : null, voices, ...(partial ? { partial: true } : {}) });
      }));
      this.save();
    }
    return found.map(x => (x && this.voices.get(x.key)?.voices) || []);
  }

  /** critics quoted in the film's articles in other languages: its own language, then French, German, Spanish and Italian */
  async abroad(films: Array<{ tmdbId?: number; kind: string; language: string | null }>): Promise<Voice[][]> {
    const imdb = await Promise.all(films.map(async f => (f.tmdbId ? ((await this.tmdb(`/${f.kind}/${f.tmdbId}`, { append_to_response: 'external_ids' })) as { external_ids?: { imdb_id?: string }; original_language?: string } | null) : null)));
    const ids = imdb.map(j => (/^tt\d+$/.test(j?.external_ids?.imdb_id || '') ? j!.external_ids!.imdb_id! : ''));
    const own = [...new Set(imdb.map((j, i) => films[i].language || j?.original_language || ''))].filter(l => /^[a-z]{2}$/.test(l) && !['en', 'fr', 'de', 'es', 'it'].includes(l)).slice(0, 4);
    const out: Voice[][] = films.map(() => []);
    if (!ids.some(Boolean)) return out;
    const langs = [...own, 'fr', 'de', 'es', 'it'];
    const q = `SELECT ?imdb ?lang ?name WHERE { VALUES ?imdb { ${ids.filter(Boolean).map(x => `"${x}"`).join(' ')} } VALUES (?lang ?site) { ${langs.map(l => `("${l}" <https://${l}.wikipedia.org/>)`).join(' ')} } ?f wdt:P345 ?imdb . ?a schema:about ?f ; schema:isPartOf ?site ; schema:name ?name . }`;
    const j = await this.json(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`, { ...UA, Accept: 'application/sparql-results+json' });
    const rows = ((j?.results?.bindings || []) as Array<Record<'imdb' | 'lang' | 'name', { value: string }>>).map(b => ({ imdb: b.imdb.value, lang: b.lang.value, name: b.name.value }));
    for (const lang of langs) {
      const mine = rows.filter(r => r.lang === lang);
      if (!mine.length) continue;
      const p = await this.json(`https://${lang}.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', format: 'json', formatversion: '2', titles: [...new Set(mine.map(r => r.name))].join('|') })}`);
      for (const pg of (p?.query?.pages || []) as Array<{ title: string; revisions?: Array<{ slots?: { main?: { content?: string } } }> }>) {
        const text = pg.revisions?.[0]?.slots?.main?.content;
        mine.filter(r => r.name === pg.title).forEach(r => { if (text) out[ids.indexOf(r.imdb)]?.push(...abroadVoices(text, lang)); });
      }
      await sleep(250);
    }
    return out;
  }

  private save() {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(Object.fromEntries(this.voices)));
    fs.renameSync(`${FILE}.tmp`, FILE);
  }

  /** JSON, or null when the site didn't answer after four tries ({} when it said "not found") */
  private async json(url: string, headers: Record<string, string> = UA): Promise<any> {
    for (let n = 0; n < 4; n++) {
      try {
        const r = await fetch(url, { headers, signal: AbortSignal.timeout(60000) });
        if (r.status === 404) return {};
        if (r.ok) return await r.json();
        if (r.status === 429) await sleep(Math.min((Number(r.headers.get('retry-after')) || 5) + 2, 60) * 1000);
      } catch { /* try again */ }
      await sleep(900 * (n + 1));
    }
    return null;
  }
  private tmdb(p: string, params: Record<string, string>) {
    const key = process.env.TMDB_API_KEY;
    return key ? this.json(`https://api.themoviedb.org/3${p}?${new URLSearchParams({ api_key: key, ...params })}`) : Promise.resolve(null);
  }

  /** IMDb ids → their English Wikipedia articles (matched exactly through Wikidata, never by name) */
  private async articles(imdbIds: string[]): Promise<Map<string, { title: string; text: string }> | null> {
    const out = new Map<string, { title: string; text: string }>();
    const ids = imdbIds.filter(x => /^tt\d+$/.test(x));
    if (!ids.length) return out;
    const q = `SELECT ?imdb ?name WHERE { VALUES ?imdb { ${ids.map(x => `"${x}"`).join(' ')} } ?f wdt:P345 ?imdb . ?a schema:about ?f ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?name . }`;
    const j = await this.json(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`, { ...UA, Accept: 'application/sparql-results+json' });
    if (!j) return null;
    const names = new Map<string, string>((j.results?.bindings || []).map((b: any) => [b.imdb.value, b.name.value]));
    if (!names.size) return out;
    const texts = new Map<string, string>();
    let cont: Record<string, string> = {};
    for (let n = 0; n < 8; n++) {
      await sleep(Math.max(0, this.wikiNext - Date.now()));
      this.wikiNext = Date.now() + WIKI_GAP;
      const p = await this.json(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', format: 'json', formatversion: '2', titles: [...new Set(names.values())].join('|'), ...cont })}`);
      if (!p) return null;
      for (const pg of p.query?.pages || []) { const c = pg.revisions?.[0]?.slots?.main?.content; if (c) texts.set(pg.title, c); }
      if (!p.continue) break;
      cont = p.continue;
    }
    for (const [imdb, title] of names) if (texts.has(title)) out.set(imdb, { title, text: texts.get(title)! });
    return out;
  }

  // ───────────────────────── the lists ─────────────────────────

  private title(w: Item, m: Mood, a: Agreement, e: Entry): MoodTitle {
    return {
      id: w.id, tmdbId: w.tmdbId, kind: w.kind, title: w.title, year: w.year, language: w.language, genres: w.genres, posterPath: w.posterPath, status: w.status,
      story: shortStory(w.overview), why: whyLine(e.voices, m, a, w.title), words: a.words, reviewers: a.reviewers, critics: a.critics.slice(0, 6), url: e.url,
      imdb: w.imdbRating, rt: w.rtCritics, meta: w.metascore, tmdb: w.tmdbRating, releaseDate: w.releaseDate, platform: w.platform ?? null, inNews: w.inNews ?? null,
    };
  }

  async list(sectionIn: string, o: { language?: string; day?: number } = {}) {
    if (!(SECTIONS as readonly string[]).includes(sectionIn)) throw new BadRequestException(`section must be one of ${SECTIONS.join(', ')}`);
    const section = sectionIn as Section;
    const today = istToday();
    const week = mondayOf(today);
    const desk = section === 'ott' || section === 'cinema' ? section : null;
    let items: Item[] = desk ? await this.deskItems(desk) : await this.wellRated();
    if (section === 'onthisday') items = this.anniversary(items, today);
    if (section === 'trends') items = await this.inTheNews(items);
    items = items.filter(w => inLang(w, o.language));

    const used = new Map<string, number>();
    const moods = moodsFor(section).map(m => {
      const found = items.filter(w => fitsKind(m, w)).map(w => {
        const e = this.voices.get(keyOf(w));
        if (!e) return null;
        const indian = INDIAN.has(w.language || '');
        // a new release must not be badly rated; World titles already passed "ratings agree"
        if (desk && (((w.imdbVotes || 0) >= 300 && (w.imdbRating ?? 10) < 6.2) || (w.rtCritics ?? 100) < 60)) return null;
        const a = agreementOf(e.voices, m, w.title, w.genres || '');
        // critics write about one character far less often than about the whole film — two who agree are enough there
        const need = desk || indian || section === 'characters' ? 2 : 3;
        if (a.reviewers < need || !a.words.length || (!a.critics.length && a.reviewers < need + 1)) return null;
        const t = this.title(w, m, a, e);
        return t.why && t.story ? { t, indian, strength: a.reviewers + a.words.length * 0.5, pop: w.popularity || 0 } : null;
      }).filter((x): x is NonNullable<typeof x> => !!x);
      // the strongest agreement first; a weekly shuffle among them keeps next week's list different
      const score = (x: (typeof found)[number]) => section === 'trends' ? (x.t.inNews ? 1e6 : 0) + x.pop
        : Math.min(x.strength, 9) + (desk ? 0 : weekMix(`${m.id}${x.t.id}`, week) * 6);
      found.sort((a, b) => score(b) - score(a));
      return { m, found };
    });
    // each title is used at most twice a week (shown where it is strongest), and never only one language
    const day = o.day;
    const out = moods.map(({ m, found }) => {
      const picked: typeof found = [];
      const max = desk || section === 'onthisday' ? 3 : 2;
      const take = (xs: typeof found, n: number) => { for (const x of xs) { if (picked.length >= n) break; if (picked.includes(x) || (used.get(x.t.id) || 0) >= max) continue; picked.push(x); } };
      if (!desk && !o.language) {
        // up to 3 Indian titles among the first 8 when reviewers back them
        take(found.filter(x => x.indian), 3);
        take(found.filter(x => !x.indian), 8);
      }
      take(found, MAX_PER_LIST);
      picked.forEach(x => used.set(x.t.id, (used.get(x.t.id) || 0) + 1));
      const top = picked.slice(0, 8).sort((a, b) => found.indexOf(a) - found.indexOf(b));
      return { id: m.id, day: m.day, dayName: DAY_NAMES[m.day], emoji: m.emoji, kicker: m.kicker, heading: m.heading, sub: m.sub, kind: m.kind, words: m.tone.map(([w]) => w), titles: [...top, ...picked.slice(8)].map(x => x.t) };
    }).filter(m => day === undefined || m.day === day);
    return { section, today, week, day: new Date(`${today}T00:00:00Z`).getUTCDay(), moods: out, status: this.status() };
  }

  /** titles named in today's film headlines go first; the rest follow by how looked-up they are now (TMDB popularity) */
  private async inTheNews(rows: WorldRow[]): Promise<Item[]> {
    const data = await this.trends.list({ scope: 'all' }).catch(() => null);
    const heads = (data?.stories || []).flatMap(s => s.headlines.map(h => h.text)).filter(h => /\b(film|movie|cinema|ott|box office|sequel|series|netflix|actor|actress|director|trailer|oscar)\b/i.test(h));
    return rows.map(w => {
      // one-word and short names ("It", "Drive") match everyday words — only clear names count
      const clear = w.title.length >= 8 && /\s/.test(w.title);
      const hit = clear ? heads.find(h => h.toLowerCase().includes(w.title.toLowerCase())) : undefined;
      return { ...w, inNews: hit || null };
    });
  }

  /** story, reason and critics for the titles on a mood post (also for ones you add yourself, when reviews back them) */
  async about(desk: string, moodId: string, ids: string[]) {
    const m = ALL_MOODS.find(x => x.id === moodId);
    const list = ids.slice(0, 30);
    const rows: Array<{ id: string; kind: string; tmdbId: number | null; title: string; overview: string | null; genres: string | null }> =
      desk === 'ott' ? (await this.prisma.ottRelease.findMany({ where: { id: { in: list } } })).map(r => ({ ...r, kind: r.contentType }))
        : desk === 'cinema' ? (await this.prisma.cinemaRelease.findMany({ where: { id: { in: list } } })).map(r => ({ ...r, kind: 'movie' }))
          : await this.prisma.worldTitle.findMany({ where: { id: { in: list } }, select: WORLD_FIELDS });
    return Object.fromEntries(rows.map(r => {
      const e = r.tmdbId ? this.voices.get(`${r.kind}:${r.tmdbId}`) : undefined;
      const a = e && m ? agreementOf(e.voices, m, r.title, r.genres || '') : null;
      return [r.id, { story: shortStory(r.overview), why: e && m && a ? whyLine(e.voices, m, a, r.title) : '', critics: (a?.critics || []).slice(0, 3) }];
    }));
  }
}
