import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { CharactersService } from './characters.service';
import { Candidate, DailySlot, INDIAN, SLOT_LABEL, anniversary, indiaDate, newReleases, rotate, shortDate } from './daily.util';

const DIR = path.join(process.cwd(), 'data', 'characters', 'daily');
const HISTORY_DAYS = 60;

export interface DailyPick extends Candidate {
  label: string;
  personId: number | null;
  character: string | null;
  actor: string | null;
  photo: string | null;
  status: 'queued' | 'building' | 'ready' | 'failed';
  error?: string;
  /** your call — never decided by the app */
  decision: 'accepted' | 'skipped' | null;
  intro?: string;
}
/** spares: the next titles for each slot, used when a title has no characters on TMDB yet */
export interface DailySet { date: string; madeAt: string; picks: DailyPick[]; spares?: Candidate[] }
/** not a character: documentary / talk-show credits */
export const NOT_CHARACTER = /\b(self|himself|herself|themselves|host|co-host|narrator|presenter|various|archive footage)\b/i;
const NOT_STORY = /documentary|reality|talk|news|stand-up|concert/i;

/**
 * Every day, ready-made Character Spotlights without searching: lead characters of this week's new OTT / cinema
 * releases, an Indian and a world legend, a legendary series and a film released on this date. Each is built in
 * the background (sources + write-up) and waits for you to Accept or Skip — nothing is posted by itself.
 */
@Injectable()
export class DailyCharactersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DailyCharactersService.name);
  private timers: NodeJS.Timeout[] = [];
  private building: Promise<void> | null = null;

  constructor(private readonly prisma: PrismaService, private readonly chars: CharactersService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    const run = () => { this.ensure(indiaDate()).catch(e => this.logger.warn(`[Daily characters] ${(e as Error).message}`)); };
    // a few minutes after start (other jobs first), then every 3 hours (a new day starts a new set)
    this.timers.push(setTimeout(run, 4 * 60000), setInterval(run, 3 * 3600000));
  }
  onModuleDestroy() { this.timers.forEach(t => clearTimeout(t)); }

  private file = (date: string) => path.join(DIR, `${date}.json`);
  private read(date: string): DailySet | null { try { return JSON.parse(fs.readFileSync(this.file(date), 'utf8')); } catch { return null; } }
  private write(s: DailySet) { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(this.file(s.date), JSON.stringify(s, null, 1)); }

  /** titles and characters used in the last 60 days (no repeats) */
  private recent(date: string) {
    const titles = new Set<number>();
    const chars = new Set<string>();
    const t0 = Date.parse(`${date}T00:00:00Z`);
    let names: string[] = [];
    try { names = fs.readdirSync(DIR); } catch { /* none yet */ }
    for (const n of names) {
      const d = n.replace(/\.json$/, '');
      if (d === date || !/^\d{4}-\d{2}-\d{2}$/.test(d) || t0 - Date.parse(`${d}T00:00:00Z`) > HISTORY_DAYS * 86400000) continue;
      for (const p of this.read(d)?.picks || []) { titles.add(p.tmdbId); if (p.personId) chars.add(`${p.tmdbId}-${p.personId}`); }
    }
    return { titles, chars };
  }

  get(dateIn?: string): DailySet & { building: boolean } {
    const date = dateIn && /^\d{4}-\d{2}-\d{2}$/.test(dateIn) ? dateIn : indiaDate();
    const s = this.read(date) || { date, madeAt: '', picks: [] };
    return { ...s, building: !!this.building };
  }

  /** the day's titles: new releases (OTT + cinema), legends, a series, an anniversary */
  private async candidates(date: string): Promise<{ picks: Candidate[]; spares: Candidate[] }> {
    const { titles } = this.recent(date);
    const out: Candidate[] = [];
    const spares: Candidate[] = [];
    // new this week — your desks' releases with a TMDB link (originals, not dubs)
    const ott = await this.prisma.ottRelease.findMany({ where: { tmdbId: { not: null }, dubLanguage: null, status: { not: 'REJECTED' } }, select: { tmdbId: true, title: true, releaseDate: true, language: true, contentType: true, platform: true, posterPath: true, originalYear: true }, orderBy: { releaseDate: 'desc' }, take: 400 });
    const cin = await this.prisma.cinemaRelease.findMany({ where: { tmdbId: { not: null }, status: { not: 'REJECTED' } }, select: { tmdbId: true, title: true, releaseDate: true, language: true, posterPath: true }, orderBy: { releaseDate: 'desc' }, take: 300 });
    const rows = [
      ...cin.map(r => ({ ...r, tmdbId: r.tmdbId!, kind: 'movie' as const, where: 'In cinemas' })),
      // only titles that are actually new (not a 2016 film newly on Netflix)
      ...ott.filter(r => !r.originalYear || r.originalYear >= Number(date.slice(0, 4)) - 1).map(r => ({ ...r, tmdbId: r.tmdbId!, kind: (r.contentType === 'tv' ? 'tv' : 'movie') as 'movie' | 'tv', where: `New on ${r.platform || 'OTT'}` })),
    ].filter(r => !titles.has(r.tmdbId));
    // 3 picks + up to 22 spares: small new films often have no cast on TMDB yet, so the next one steps in
    for (const [k, r] of newReleases(rows, date, { n: 25 }).entries()) {
      (k < 3 ? out : spares).push({ slot: 'new', kind: r.kind, tmdbId: r.tmdbId, title: r.title, year: Number(r.releaseDate!.slice(0, 4)) || null, language: r.language, poster: r.posterPath, reason: `${r.where} · ${shortDate(r.releaseDate!)}` });
    }
    // legends: the best-rated (rank) titles with plenty of votes
    const legends = await this.prisma.worldTitle.findMany({ where: { rank: { not: null }, imdbVotes: { gte: 20000 } }, select: { tmdbId: true, kind: true, title: true, year: true, language: true, posterPath: true, releaseDate: true, genres: true }, orderBy: { rank: 'desc' }, take: 900 });
    // stories only — a documentary or talk show has no characters to spotlight
    const story = legends.filter(x => !NOT_STORY.test(x.genres || ''));
    const L = (x: (typeof legends)[number], slot: DailySlot, reason: string): Candidate => ({ slot, kind: x.kind === 'tv' ? 'tv' : 'movie', tmdbId: x.tmdbId, title: x.title, year: x.year, language: x.language, poster: x.posterPath, reason });
    const movies = story.filter(x => x.kind !== 'tv');
    const used = new Set(out.map(c => c.tmdbId));
    const fresh = (l: typeof legends) => l.filter(x => !used.has(x.tmdbId));
    const [ind, ...indSpare] = rotate(fresh(movies.filter(x => INDIAN.includes(x.language || ''))).slice(0, 150), date, 3, titles, 1);
    indSpare.forEach(x => spares.push(L(x, 'legend-india', 'Indian legend — one of the best-rated films')));
    if (ind) { out.push(L(ind, 'legend-india', 'Indian legend — one of the best-rated films')); used.add(ind.tmdbId); }
    const [world, ...worldSpare] = rotate(fresh(movies.filter(x => !INDIAN.includes(x.language || ''))).slice(0, 200), date, 3, titles, 2);
    worldSpare.forEach(x => spares.push(L(x, 'legend-world', 'World legend — one of the best-rated films')));
    if (world) { out.push(L(world, 'legend-world', 'World legend — one of the best-rated films')); used.add(world.tmdbId); }
    const [series, ...seriesSpare] = rotate(fresh(story.filter(x => x.kind === 'tv')).slice(0, 120), date, 3, titles, 3);
    seriesSpare.forEach(x => spares.push(L(x, 'series', 'Legendary series')));
    if (series) { out.push(L(series, 'series', 'Legendary series')); used.add(series.tmdbId); }
    // on this day: a well-rated film released on this date in an earlier year
    const mmdd = date.slice(4); // "-11-21"
    const otd = movies.filter(x => x.releaseDate?.endsWith(mmdd) && x.releaseDate.slice(0, 4) < date.slice(0, 4) && !used.has(x.tmdbId) && !titles.has(x.tmdbId));
    if (otd[0]) out.push(L(otd[0], 'on-this-day', anniversary(otd[0].releaseDate!, date)));
    otd.slice(1, 3).forEach(x => spares.push(L(x, 'on-this-day', anniversary(x.releaseDate!, date))));
    return { picks: out, spares };
  }

  /** Make today's set (once) and build every spotlight that isn't ready yet. */
  async ensure(date = indiaDate(), force = false) {
    let set = this.read(date);
    if (!set || force) {
      const { picks: cands, spares } = await this.candidates(date);
      set = { date, madeAt: new Date().toISOString(), spares, picks: cands.map(c => ({ ...c, label: SLOT_LABEL[c.slot], personId: null, character: null, actor: null, photo: null, status: 'queued', decision: null })) };
      this.write(set);
      this.logger.log(`[Daily characters] ${date}: ${set.picks.map(p => `${p.label}: ${p.title}`).join(' · ')}`);
    }
    if (!this.building && set.picks.some(p => p.status === 'queued' || p.status === 'failed')) {
      this.building = this.buildAll(date).finally(() => { this.building = null; });
    }
    return this.get(date);
  }

  private async buildAll(date: string) {
    const { chars } = this.recent(date);
    for (let i = 0; ; i++) {
      const set = this.read(date);
      if (!set || i >= set.picks.length) return;
      const p = set.picks[i];
      if (p.status === 'ready') continue;
      const save = (patch: Partial<DailyPick>) => { const s = this.read(date)!; s.picks[i] = { ...s.picks[i], ...patch }; this.write(s); };
      save({ status: 'building', error: undefined });
      try {
        // the title's main character (not one used in the last 60 days)
        const { cast } = await this.chars.cast(p.kind, p.tmdbId);
        const real = cast.filter(x => x.character.length > 1 && !NOT_CHARACTER.test(x.character));
        const c = real.find(x => !chars.has(`${p.tmdbId}-${x.personId}`)) || real[0];
        if (!c) throw new Error('No characters listed on TMDB yet');
        const prof = await this.chars.profile({ kind: p.kind, id: p.tmdbId, personId: c.personId, character: c.character });
        save({ status: 'ready', personId: c.personId, character: c.character, actor: c.actor, photo: c.photo, intro: prof.writeup?.intro || undefined });
      } catch (e) {
        // no characters on TMDB yet → the next title for this slot takes its place
        const cur = this.read(date)!;
        const spare = (cur.spares || []).find(x => x.slot === p.slot && !cur.picks.some(q => q.tmdbId === x.tmdbId));
        if (/No characters/.test((e as Error).message) && spare) {
          this.logger.log(`[Daily characters] ${p.title}: no characters on TMDB yet → ${spare.title}`);
          cur.picks[i] = { ...spare, label: SLOT_LABEL[spare.slot], personId: null, character: null, actor: null, photo: null, status: 'queued', decision: null };
          cur.spares = (cur.spares || []).filter(x => x.tmdbId !== spare.tmdbId);
          this.write(cur);
          i--;
          continue;
        }
        save({ status: 'failed', error: (e as Error).message.slice(0, 200) });
        this.logger.warn(`[Daily characters] ${p.title}: ${(e as Error).message}`);
      }
      await new Promise(r => setTimeout(r, 4000)); // gentle on Wikipedia / the AI
    }
  }

  /** your Accept / Skip (only you decide) */
  decide(date: string, index: number, decision: unknown) {
    const s = this.read(date);
    if (!s?.picks[index]) throw new NotFoundException('No such spotlight');
    if (decision !== 'accepted' && decision !== 'skipped' && decision !== null) throw new BadRequestException('decision must be accepted, skipped or null');
    s.picks[index].decision = decision as DailyPick['decision'];
    this.write(s);
    return this.get(date);
  }

  /** Another character from the same title (the next main character), built now. */
  async swap(date: string, index: number) {
    const s = this.read(date);
    const p = s?.picks[index];
    if (!s || !p) throw new NotFoundException('No such spotlight');
    const { cast } = await this.chars.cast(p.kind, p.tmdbId);
    const at = cast.findIndex(x => x.personId === p.personId && x.character === p.character);
    const c = cast[(at + 1) % Math.max(1, Math.min(cast.length, 6))];
    if (!c || (c.personId === p.personId && c.character === p.character)) throw new BadRequestException('No other main character to swap to');
    s.picks[index] = { ...p, status: 'building', personId: c.personId, character: c.character, actor: c.actor, photo: c.photo, decision: null, intro: undefined };
    this.write(s);
    try {
      const prof = await this.chars.profile({ kind: p.kind, id: p.tmdbId, personId: c.personId, character: c.character });
      const n = this.read(date)!;
      n.picks[index] = { ...n.picks[index], status: 'ready', intro: prof.writeup?.intro || undefined };
      this.write(n);
    } catch (e) {
      const n = this.read(date)!;
      n.picks[index] = { ...n.picks[index], status: 'failed', error: (e as Error).message.slice(0, 200) };
      this.write(n);
    }
    return this.get(date);
  }
}
