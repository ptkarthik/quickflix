import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { WorldService } from './world.service';
import { franchiseKey, gemScoreOf, looksLikeSequel, shortAward } from './world.util';

const STATE = path.join(process.cwd(), 'data', 'gems-state.json');
const UA = { 'User-Agent': 'CineAIStudio/1.0 (personal movie page tool; contact: local)', Accept: 'application/sparql-results+json' };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Languages scanned for animation worldwide (TMDB "original language"). */
export const ANIMATION_LANGS = [
  'en', 'ja', 'fr', 'zh', 'cn', 'ko', 'es', 'ru', 'it', 'de', 'pt', 'fa', 'tr', 'ar', 'he', 'pl', 'cs', 'sk', 'hu', 'ro', 'bg', 'sr', 'hr', 'sl', 'uk', 'et', 'lv', 'lt',
  'ka', 'hy', 'az', 'kk', 'nl', 'sv', 'no', 'da', 'fi', 'is', 'el', 'ca', 'eu', 'gl', 'hi', 'ta', 'te', 'ml', 'kn', 'bn', 'mr', 'id', 'ms', 'th', 'vi', 'tl',
];
/** Languages under-represented in the big lists — scanned for top-rated films of any genre. */
export const WORLD_GEM_LANGS = ['fa', 'tr', 'ar', 'he', 'ro', 'pl', 'cs', 'hu', 'ka', 'hy', 'kk', 'az', 'et', 'lt', 'lv', 'sr', 'hr', 'bs', 'mk', 'bg', 'el', 'is', 'id', 'th', 'vi', 'tl', 'bn', 'mr', 'ur', 'ne', 'si', 'kn', 'pa', 'gu'];

/** Wins that make a title "festival-awarded" (exact English labels on Wikidata). */
export const AWARD_LABELS = [
  'Annecy Cristal for a Feature Film', 'Annie Award for Best Animated Feature', 'Annie Award for Best Animated Feature — Independent',
  'Academy Award for Best Animated Feature', 'Golden Globe Award for Best Animated Feature Film', 'BAFTA Award for Best Animated Film',
  'European Film Award for Best Animated Feature Film', 'Asia Pacific Screen Award for Best Animated Feature Film', 'Japan Academy Prize for Animation of the Year',
  'Mainichi Film Award for Best Animation Film', 'Ōfuji Noburō Award', 'César Award for Best Animated Film', 'Goya Award for Best Animated Film',
  'Platino Award for Best Animated Film', 'Golden Rooster Award for Best Animation', 'Quirino Award for Best Ibero-American Animation Feature Film', 'Gaudí Award for Best Animated Feature Film',
  "Palme d'Or", 'Golden Bear', 'Golden Lion', 'Golden Leopard', 'Crystal Globe', 'Golden Shell', 'Silver Bear Grand Jury Prize', 'Jury Prize',
  'Asia Pacific Screen Award for Best Feature Film', 'Academy Award for Best International Feature Film', 'Golden Horse Award for Best Feature Film', 'Golden Alexander',
];

interface GemState { scanAt?: string; awardsAt?: string }
export interface GemStatus {
  running: boolean; step?: string; startedAt?: string; finishedAt?: string; error?: string;
  collectionsChecked?: number; awarded?: number; scored?: number; gems?: number; rtFilled?: number; scanAdded?: number;
  scanAt?: string; awardsAt?: string;
}

/**
 * The "intelligence" behind the hidden-gem lists — all free, official sources:
 *  - TMDB discover, language by language (animation from 50+ languages; top-rated films from under-covered ones);
 *  - TMDB collections → franchise entries / sequels aren't "gems";
 *  - Wikidata → festival & animation awards (Annecy, Annie, Oscars, Palme d'Or, Golden Bear…);
 *  - IMDb's own ratings file → the gem score; OMDb (your free key) → Rotten Tomatoes % for the best candidates.
 * Runs daily in the background (scan + awards weekly). Nothing is approved for you — new titles arrive as PENDING.
 */
@Injectable()
export class GemsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(GemsService.name);
  private kickoff?: NodeJS.Timeout;
  private timer?: NodeJS.Timeout;
  fetchImpl: typeof fetch = (...a) => fetch(...a);
  status: GemStatus = { running: false };

  constructor(
    private readonly prisma: PrismaService,
    private readonly world: WorldService,
  ) {}

  onApplicationBootstrap() {
    Object.assign(this.status, this.state());
    if (process.env.WORLD_GEMS === 'false') return;
    this.kickoff = setTimeout(() => this.run().catch(() => null), 4 * 60000);
    this.timer = setInterval(() => this.run().catch(() => null), 24 * 3600000);
  }
  onModuleDestroy() {
    clearTimeout(this.kickoff);
    clearInterval(this.timer);
  }

  private state(): GemState {
    try {
      return JSON.parse(fs.readFileSync(STATE, 'utf8'));
    } catch {
      return {};
    }
  }
  private save(patch: GemState) {
    const s = { ...this.state(), ...patch };
    fs.mkdirSync(path.dirname(STATE), { recursive: true });
    fs.writeFileSync(STATE, JSON.stringify(s, null, 2));
    Object.assign(this.status, patch);
  }
  private due(at: string | undefined, days: number) {
    return !at || Date.now() - Date.parse(at) > days * 86400000;
  }

  /** Start in the background (button / daily timer). */
  start(opts: { scan?: boolean; awards?: boolean } = {}) {
    if (this.status.running) return this.status;
    this.run(opts).catch(() => null);
    return this.status;
  }

  async run(opts: { scan?: boolean; awards?: boolean } = {}) {
    if (this.status.running) return this.status;
    const st = this.state();
    this.status = { ...this.status, running: true, error: undefined, startedAt: new Date().toISOString(), finishedAt: undefined };
    try {
      if (opts.scan || this.due(st.scanAt, 7)) {
        this.status.step = 'Searching TMDB worldwide (animation in 50+ languages, top films from under-covered languages)';
        this.status.scanAdded = await this.scanWorldwide();
        this.save({ scanAt: new Date().toISOString() });
        this.status.step = 'Filling details for new titles (IMDb id, where to watch)';
        await this.world.enrichBatch().catch(() => null);
      }
      if (opts.awards || this.due(st.awardsAt, 7)) {
        this.status.step = 'Festival & animation awards (Wikidata)';
        this.status.awarded = await this.syncAwards();
        this.save({ awardsAt: new Date().toISOString() });
      }
      this.status.step = 'Checking franchises (TMDB collections)';
      this.status.collectionsChecked = await this.checkCollections();
      this.status.step = 'Scoring hidden gems';
      const s = await this.score();
      this.status.scored = s.changed;
      this.status.gems = s.gems;
      this.status.step = 'Rotten Tomatoes for the best candidates (OMDb)';
      this.status.rtFilled = await this.fillRt();
      this.status.step = undefined;
      this.logger.log(`[Gems] ${this.status.gems} gems · ${this.status.collectionsChecked} franchise checks · ${this.status.rtFilled} RT filled${this.status.scanAdded ? ` · ${this.status.scanAdded} new titles` : ''}`);
    } catch (e: any) {
      this.status.error = e.message;
      this.logger.warn(`[Gems] ${e.message}`);
    } finally {
      this.status.running = false;
      this.status.finishedAt = new Date().toISOString();
    }
    return this.status;
  }

  /** TMDB discover per language → new titles saved as PENDING (uses the shared scan, so it waits if you're scanning). */
  async scanWorldwide(): Promise<number> {
    if (this.world.scan.active) return 0;
    const jobs: Array<{ language: string; genreId?: number; minVotes: number; sort: 'vote_count.desc' | 'vote_average.desc'; pages: number }> = [
      ...ANIMATION_LANGS.flatMap(language => [
        { language, genreId: 16, minVotes: 25, sort: 'vote_average.desc' as const, pages: 3 },
        { language, genreId: 16, minVotes: 10, sort: 'vote_count.desc' as const, pages: 2 },
      ]),
      ...WORLD_GEM_LANGS.map(language => ({ language, minVotes: 40, sort: 'vote_average.desc' as const, pages: 3 })),
    ];
    this.world.scan = { active: true, kind: 'movie', page: 0, pages: 0, seen: 0, added: 0, startedAt: new Date().toISOString(), mode: 'gems', langDone: 0, langTotal: jobs.length };
    try {
      for (const j of jobs) {
        this.world.scan.lang = j.language;
        await this.world.runScanPages({ kind: 'movie', ...j }).catch(() => null);
        this.world.scan.langDone = (this.world.scan.langDone || 0) + 1;
      }
      return this.world.scan.added;
    } finally {
      this.world.scan.active = false;
      this.world.scan.finishedAt = new Date().toISOString();
    }
  }

  /** Wikidata: which titles won the awards above (matched by IMDb id). One query, ~2 s. */
  async syncAwards(): Promise<number> {
    const vals = AWARD_LABELS.map(a => `"${a.replace(/"/g, '\\"')}"@en`).join(' ');
    const query = `SELECT ?imdb (GROUP_CONCAT(DISTINCT ?al; separator="|") AS ?awards) WHERE { VALUES ?al { ${vals} } ?award rdfs:label ?al . ?film wdt:P166 ?award ; wdt:P345 ?imdb . } GROUP BY ?imdb`;
    const res = await this.fetchImpl('https://query.wikidata.org/sparql?format=json', { method: 'POST', body: new URLSearchParams({ query }), headers: UA, signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`Wikidata awards: HTTP ${res.status}`);
    const body: any = await res.json();
    const won = new Map<string, string>();
    for (const b of body?.results?.bindings || []) {
      const id = String(b?.imdb?.value || '');
      if (/^tt\d+$/.test(id)) won.set(id, String(b.awards.value).split('|').map(shortAward).slice(0, 4).join('|'));
    }
    if (won.size < 100) throw new Error(`Wikidata awards: only ${won.size} rows — keeping the old list`);
    const rows = await this.prisma.worldTitle.findMany({ where: { imdbId: { not: null } }, select: { id: true, imdbId: true, awards: true } });
    const changes = rows.map(r => ({ id: r.id, next: won.get(r.imdbId!) ?? null, old: r.awards })).filter(r => r.next !== r.old);
    for (let i = 0; i < changes.length; i += 300) {
      await this.prisma.$transaction(changes.slice(i, i + 300).map(c => this.prisma.worldTitle.update({ where: { id: c.id }, data: { awards: c.next } })));
    }
    return rows.filter(r => won.has(r.imdbId!)).length;
  }

  /** TMDB collection ("franchise") for gem candidates not checked yet. "" = checked, standalone. */
  async checkCollections(limit = 25000): Promise<number> {
    const todo = await this.prisma.worldTitle.findMany({
      where: { kind: 'movie', collection: null, imdbRating: { gte: 6.8 }, imdbVotes: { gte: 300, lte: 150000 } },
      orderBy: { imdbRating: 'desc' },
      take: limit,
      select: { id: true, tmdbId: true },
    });
    let done = 0;
    const queue = [...todo];
    const worker = async () => {
      for (let t = queue.shift(); t; t = queue.shift()) {
        const d: any = await this.world.tmdb(`/movie/${t.tmdbId}`).catch(() => null);
        if (d) {
          await this.prisma.worldTitle.update({ where: { id: t.id }, data: { collection: String(d.belongs_to_collection?.name || '') } }).catch(() => null);
          done++;
        }
        await sleep(200);
      }
    };
    await Promise.all(Array.from({ length: 5 }, worker));
    return done;
  }

  /** gemScore for every title (franchise = TMDB collection, a sequel-looking name, or a name shared with another title). */
  async score(): Promise<{ changed: number; gems: number }> {
    const rows = await this.prisma.worldTitle.findMany({ select: { id: true, title: true, imdbRating: true, imdbVotes: true, collection: true, gemScore: true, language: true, year: true } });
    const keys = new Map<string, number>();
    for (const r of rows) {
      const k = franchiseKey(r.title);
      if (k.length >= 3) keys.set(k, (keys.get(k) || 0) + 1);
    }
    const changes: Array<{ id: string; gemScore: number | null }> = [];
    let gems = 0;
    for (const r of rows) {
      const k = franchiseKey(r.title);
      const franchise = !!r.collection || looksLikeSequel(r.title) || (k.length >= 3 && (keys.get(k) || 0) > 1);
      const g = gemScoreOf({ imdbRating: r.imdbRating, imdbVotes: r.imdbVotes, franchise, language: r.language, year: r.year });
      if (g != null) gems++;
      if (g !== r.gemScore) changes.push({ id: r.id, gemScore: g });
    }
    for (let i = 0; i < changes.length; i += 500) {
      await this.prisma.$transaction(changes.slice(i, i + 500).map(c => this.prisma.worldTitle.update({ where: { id: c.id }, data: { gemScore: c.gemScore } })));
    }
    return { changed: changes.length, gems };
  }

  /** Rotten Tomatoes % (OMDb) for the top gems & top-rated animation still missing it — within the background budget. */
  async fillRt(max = Number(process.env.GEMS_RT_DAILY || 300)): Promise<number> {
    if (!process.env.OMDB_API_KEY) return 0;
    const budget = Math.min(max, await this.world.omdbBudgetLeft());
    if (budget <= 0) return 0;
    const pick = (where: object, orderBy: object, take: number) =>
      this.prisma.worldTitle.findMany({ where: { omdbCheckedAt: null, imdbId: { not: null }, status: { not: 'REJECTED' }, ...where }, orderBy, take, select: { id: true } });
    const a = await pick({ gemScore: { not: null } }, { gemScore: 'desc' }, Math.ceil(budget * 0.6));
    const b = await pick({ genres: { contains: 'Animation' }, imdbVotes: { gte: 2000 } }, { imdbRating: 'desc' }, budget);
    const ids = [...new Set([...a, ...b].map(x => x.id))].slice(0, budget);
    let n = 0;
    for (const id of ids) {
      const r = await this.world.refreshOmdb(id).catch(() => 'error' as const);
      if (r === 'limit') break;
      if (r === 'ok') n++;
      await sleep(150);
    }
    return n;
  }
}
