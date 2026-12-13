import { BadRequestException, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import {
  Credit, Event, Scope, WdPerson, indiaDatesQuery, industryOf, isMilestone, knownFor, parseDateParam, parseIndiaDates, parsePeople, peopleQuery, yearsSince,
} from './onthisday.util';
import { DayFacts, awardsQuery, careerOf, emptyFacts, filmInfoQuery, parseAwards, parseFilmInfo, personInfoQuery, shortBio } from './onthisday.facts';

const DIR = path.join(process.cwd(), 'data', 'onthisday');
const STALE_DAYS = 14;
const UA = 'CineAIStudio/1.0 (personal Instagram tool; contact via GitHub)';

export interface Person extends WdPerson {
  event: Event;
  profile: string | null;
  images: string[];
  knownFor: Credit[];
  industry: string | null;
  department: string | null;
  tmdbBirth: string | null;
  tmdbDeath: string | null;
}
interface DayCache { mmdd: string; fetchedAt: string; people: Person[]; errors: string[] }

/** Film people's birthdays / death anniversaries and film anniversaries for any date. Prepared in the background. */
@Injectable()
export class OnThisDayService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(OnThisDayService.name);
  private queue: string[] = [];
  private working: string | null = null;
  private timers: NodeJS.Timeout[] = [];

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    // Today + the next week, so you can plan ahead. Re-checked every 6 h (only stale days are refetched).
    const plan = () => {
      for (let i = 0; i < 8; i++) this.enqueue(parseDateParam(new Date(Date.now() + i * 86400000).toISOString().slice(0, 10)).mmdd);
    };
    this.timers.push(setTimeout(plan, 90000), setInterval(plan, 6 * 3600000));
  }
  onModuleDestroy() {
    this.timers.forEach(t => clearTimeout(t));
  }

  private file = (mmdd: string) => path.join(DIR, `${mmdd}.json`);
  private read(mmdd: string): DayCache | null {
    try {
      return JSON.parse(fs.readFileSync(this.file(mmdd), 'utf8'));
    } catch {
      return null;
    }
  }
  /** A day where Wikidata failed (down / network blip) is retried — after 30 min if empty, 2 h if partial — not kept for 14 days. */
  private fresh = (c: DayCache | null) => {
    if (!c) return false;
    const age = Date.now() - new Date(c.fetchedAt).getTime();
    if (c.errors?.length) return age < (c.people.length ? 2 * 3600000 : 30 * 60000); // part of it failed: try again soon
    return age < STALE_DAYS * 86400000;
  };

  private enqueue(mmdd: string, force = false, front = false) {
    if (!force && this.fresh(this.read(mmdd))) return;
    if (this.working === mmdd || this.queue.includes(mmdd)) return;
    if (front) this.queue.unshift(mmdd);
    else this.queue.push(mmdd);
    void this.pump();
  }
  private async pump() {
    if (this.working) return;
    while (this.queue.length) {
      this.working = this.queue.shift()!;
      try {
        await this.prepare(this.working);
      } catch (e) {
        this.logger.warn(`[OnThisDay] ${this.working} failed: ${(e as Error).message}`);
      }
      this.working = null;
    }
  }

  private async sparql(query: string, timeoutMs = 90000): Promise<any> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch('https://query.wikidata.org/sparql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json', 'User-Agent': UA },
        body: new URLSearchParams({ query }).toString(),
        signal: AbortSignal.timeout(timeoutMs),
      }).catch(e => ({ ok: false, status: 0, statusText: String(e?.message || e) }) as any);
      if (res.ok) return res.json();
      if (attempt === 0 && (res.status === 429 || res.status >= 500 || res.status === 0)) {
        await new Promise(r => setTimeout(r, 15000));
        continue;
      }
      throw new Error(`Wikidata ${res.status || ''} ${res.statusText || ''}`.trim());
    }
  }

  private async tmdb(pathQ: string): Promise<any> {
    const key = process.env.TMDB_API_KEY;
    if (!key) return null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await fetch(`https://api.themoviedb.org/3/${pathQ}${pathQ.includes('?') ? '&' : '?'}api_key=${key}`, { signal: AbortSignal.timeout(20000) }).catch(() => null);
      if (r?.ok) return r.json();
      if (r && r.status === 404) return null;
      await new Promise(res => setTimeout(res, 1500 * (attempt + 1)));
    }
    return null;
  }

  /** First sentences of an English Wikipedia article (free REST API). */
  private async wikiBio(articleUrl: string | null): Promise<DayFacts['bio']> {
    if (!articleUrl) return null;
    const title = decodeURIComponent(articleUrl.split('/wiki/')[1] || '');
    if (!title) return null;
    const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) }).catch(() => null);
    const j: any = r?.ok ? await r.json().catch(() => null) : null;
    const text = shortBio(j?.extract || '');
    return text ? { text, url: articleUrl } : null;
  }

  /**
   * GET /onthisday/facts — awards, nominations, career numbers, box office, cast, bio and pictures for one
   * person or film. Cached 14 days. Each part is optional: a failed source just leaves its part empty.
   */
  async facts(q: { type?: string; qid?: string; tmdbId?: string; imdbId?: string; kind?: string }): Promise<DayFacts> {
    const person = q.type === 'person';
    const tmdbId = Number(q.tmdbId) || null;
    const kind = q.kind === 'tv' ? 'tv' : 'movie';
    if (person ? !/^Q\d+$/.test(q.qid || '') : !tmdbId) throw new BadRequestException(person ? 'qid (Wikidata id) needed' : 'tmdbId needed');
    if (q.imdbId && !/^tt\d+$/.test(q.imdbId)) throw new BadRequestException('bad imdbId');
    const key = person ? `person-${q.qid}` : `${kind}-${tmdbId}`;
    const file = path.join(DIR, 'facts', `${key}.json`);
    try {
      const c = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Date.now() - new Date(c.fetchedAt).getTime() < STALE_DAYS * 86400000) return c.facts;
    } catch { /* not cached */ }

    const f = emptyFacts();
    const src = new Set<string>();
    const safe = async <T>(p: Promise<T>): Promise<T | null> => p.catch(e => { this.logger.warn(`[OnThisDay facts] ${key}: ${(e as Error).message}`); return null; });
    if (person) {
      const subj = `wd:${q.qid}`;
      const [won, nom, info, t, tagged] = await Promise.all([
        safe(this.sparql(awardsQuery(subj, 'P166'), 30000)),
        safe(this.sparql(awardsQuery(subj, 'P1411'), 30000)),
        safe(this.sparql(personInfoQuery(q.qid!), 30000)),
        tmdbId ? this.tmdb(`person/${tmdbId}?append_to_response=combined_credits,images`) : Promise.resolve(null),
        tmdbId ? this.tmdb(`person/${tmdbId}/tagged_images`) : Promise.resolve(null),
      ]);
      f.awards = parseAwards(won);
      f.nominations = parseAwards(nom);
      if (f.awards.length || f.nominations.length) src.add('Wikidata');
      const b = (info as any)?.results?.bindings?.[0];
      f.birthplace = b?.placeLabel?.value && !/^Q\d+$/.test(b.placeLabel.value) ? b.placeLabel.value : null;
      if (f.birthplace) src.add('Wikidata');
      f.bio = await safe(this.wikiBio(b?.article?.value || null));
      if (f.bio) src.add('Wikipedia');
      if (t) {
        const c = careerOf(t.combined_credits);
        f.credits = c.credits || null;
        f.debut = c.debut;
        src.add('TMDB');
        f.pictures.push(...(t.images?.profiles || []).slice(0, 10).map((i: any) => ({ path: i.file_path, label: t.name, kind: 'photo' as const })));
        // stills they're tagged in, then their best-known titles' stills
        f.pictures.push(...(tagged?.results || []).filter((i: any) => i.image_type === 'backdrop' || i.aspect_ratio > 1.3).slice(0, 12).map((i: any) => ({ path: i.file_path, label: i.media?.title || i.media?.name || t.name, kind: 'still' as const })));
        f.pictures.push(...knownFor(t.combined_credits, 10).flatMap(k => [k.backdrop ? { path: k.backdrop, label: k.title, kind: 'still' as const } : null, k.poster ? { path: k.poster, label: `${k.title} poster`, kind: 'poster' as const } : null]).filter(Boolean) as DayFacts['pictures']);
      }
    } else {
      const [t, info] = await Promise.all([
        this.tmdb(`${kind}/${tmdbId}?append_to_response=credits,images,external_ids&include_image_language=en,null,hi,ta,te,ml,kn`),
        q.imdbId ? safe(this.sparql(filmInfoQuery(q.imdbId), 30000)) : Promise.resolve(null),
      ]);
      const imdb = q.imdbId || t?.external_ids?.imdb_id || t?.imdb_id || null;
      const wd = parseFilmInfo(info ?? (imdb && imdb !== q.imdbId ? await safe(this.sparql(filmInfoQuery(imdb), 30000)) : null));
      if (wd.qid) {
        const [won, nom] = await Promise.all([safe(this.sparql(awardsQuery(`wd:${wd.qid}`, 'P166'), 30000)), safe(this.sparql(awardsQuery(`wd:${wd.qid}`, 'P1411'), 30000))]);
        f.awards = parseAwards(won);
        f.nominations = parseAwards(nom);
      }
      f.boxOffice = wd.boxOffice;
      f.budget = wd.budget;
      f.basedOn = wd.basedOn;
      if (wd.qid) src.add('Wikidata');
      f.bio = await safe(this.wikiBio(wd.article));
      if (f.bio) src.add('Wikipedia');
      if (t) {
        src.add('TMDB');
        f.tagline = t.tagline || null;
        f.runtime = t.runtime || t.episode_run_time?.[0] || null;
        f.cast = (t.credits?.cast || []).slice(0, 8).map((c: any) => ({ name: c.name, character: c.character || null, photo: c.profile_path || null }));
        const jobs = ['Director', 'Original Music Composer', 'Music', 'Director of Photography', 'Screenplay', 'Writer', 'Producer', 'Editor'];
        const crew = (t.credits?.crew || []).filter((c: any) => jobs.includes(c.job)).sort((a: any, b: any) => jobs.indexOf(a.job) - jobs.indexOf(b.job));
        const seen = new Set<string>();
        f.crew = crew.filter((c: any) => { const k = `${c.job}|${c.name}`; if (seen.has(k) || seen.size >= 6) return false; seen.add(k); return true; }).map((c: any) => ({ job: c.job === 'Original Music Composer' ? 'Music' : c.job === 'Director of Photography' ? 'Cinematography' : c.job, name: c.name }));
        if (!f.crew.length && t.created_by?.length) f.crew = t.created_by.slice(0, 2).map((c: any) => ({ job: 'Created by', name: c.name }));
        f.pictures.push(...(t.images?.backdrops || []).slice(0, 16).map((i: any) => ({ path: i.file_path, label: i.iso_639_1 ? 'Still (with title)' : 'Still', kind: 'still' as const })));
        f.pictures.push(...(t.images?.posters || []).slice(0, 6).map((i: any) => ({ path: i.file_path, label: 'Poster', kind: 'poster' as const })));
        f.pictures.push(...f.cast.filter(c => c.photo).slice(0, 6).map(c => ({ path: c.photo!, label: c.name, kind: 'photo' as const })));
      }
    }
    const seenPic = new Set<string>();
    f.pictures = f.pictures.filter(p => p.path && !seenPic.has(p.path) && !!seenPic.add(p.path));
    f.sources = [...src];
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ fetchedAt: new Date().toISOString(), facts: f }));
    return f;
  }

  private async enrich(p: WdPerson, event: Event): Promise<Person> {
    let id = p.tmdbId;
    if (!id && p.imdbId) id = (await this.tmdb(`find/${p.imdbId}?external_source=imdb_id`))?.person_results?.[0]?.id || null;
    const t = id ? await this.tmdb(`person/${id}?append_to_response=combined_credits,images`) : null;
    return {
      ...p,
      event,
      tmdbId: id,
      profile: t?.profile_path || null,
      images: (t?.images?.profiles || []).slice(0, 8).map((i: any) => i.file_path),
      knownFor: t ? knownFor(t.combined_credits) : [],
      industry: t ? industryOf(t.combined_credits) : null,
      department: t?.known_for_department || null,
      tmdbBirth: t?.birthday || null,
      tmdbDeath: t?.deathday || null,
    };
  }

  /** Fetch + cache one calendar day (about 2–3 min: four Wikidata queries, then TMDB for each person). */
  private async prepare(mmdd: string) {
    const [month, day] = mmdd.split('-').map(Number);
    const t0 = Date.now();
    const errors: string[] = [];
    const found: Array<{ p: WdPerson; event: Event }> = [];
    const jobs: Array<[Scope, Event]> = [['india', 'birth'], ['india', 'death'], ['world', 'birth'], ['world', 'death']];
    for (const [scope, event] of jobs) {
      try {
        const people = parsePeople(await this.sparql(peopleQuery(month, day, scope, event)), scope);
        for (const p of people) if (!found.some(f => f.p.wikidataId === p.wikidataId && f.event === event)) found.push({ p, event });
      } catch (e) {
        errors.push(`${scope} ${event === 'birth' ? 'birthdays' : 'remembering'}: ${(e as Error).message}`);
      }
    }
    // Keep it focused: best known first, capped per group.
    const keep = [
      ...found.filter(f => f.p.scope === 'india' && f.event === 'birth').slice(0, 40),
      ...found.filter(f => f.p.scope === 'india' && f.event === 'death').slice(0, 20),
      ...found.filter(f => f.p.scope === 'world' && f.event === 'birth').slice(0, 25),
      ...found.filter(f => f.p.scope === 'world' && f.event === 'death').slice(0, 15),
    ];
    const people: Person[] = [];
    for (let i = 0; i < keep.length; i += 3) {
      people.push(...(await Promise.all(keep.slice(i, i + 3).map(f => this.enrich(f.p, f.event)))));
    }
    fs.mkdirSync(DIR, { recursive: true });
    const cache: DayCache = { mmdd, fetchedAt: new Date().toISOString(), people, errors };
    // Don't overwrite a good day with a worse (partly failed) one — but do mark it as checked so it isn't retried in a loop.
    const old = this.read(mmdd);
    if (!old || !errors.length || people.length >= old.people.length) fs.writeFileSync(this.file(mmdd), JSON.stringify(cache));
    else fs.writeFileSync(this.file(mmdd), JSON.stringify({ ...old, fetchedAt: cache.fetchedAt, errors: old.errors?.length ? old.errors : errors }));
    this.logger.log(`[OnThisDay] ${mmdd}: ${people.length} people in ${Math.round((Date.now() - t0) / 1000)} s${errors.length ? ` (${errors.join('; ')})` : ''}`);
  }

  async get(dateParam?: string) {
    let d: ReturnType<typeof parseDateParam>;
    try {
      d = parseDateParam(dateParam);
    } catch {
      throw new BadRequestException('Date must be YYYY-MM-DD');
    }
    const cache = this.read(d.mmdd);
    if (!this.fresh(cache)) this.enqueue(d.mmdd, false, true);
    const people = (cache?.people || []).map(p => {
      const ref = p.event === 'birth' ? p.birth : p.death;
      const tmdbRef = p.event === 'birth' ? p.tmdbBirth : p.tmdbDeath;
      return {
        ...p,
        years: yearsSince(ref, d.year),
        age: p.event === 'birth' ? yearsSince(p.birth, d.year) : null, // turns N (or "would have turned")
        ageAtDeath: p.birth && p.death ? ageOn(p.birth, p.death) : null,
        sourcesAgree: tmdbRef == null ? null : tmdbRef === ref,
      };
    });
    return {
      date: d.iso,
      ready: !!cache,
      preparing: this.working === d.mmdd || this.queue.includes(d.mmdd),
      fetchedAt: cache?.fetchedAt || null,
      errors: cache?.errors || [],
      birthdays: people.filter(p => p.event === 'birth' && (p.years ?? 0) > 0),
      remembering: people.filter(p => p.event === 'death' && (p.years ?? 0) >= 0),
      films: await this.films(d),
    };
  }

  refresh(dateParam?: string) {
    const d = parseDateParam(dateParam);
    this.enqueue(d.mmdd, true, true);
    return { queued: d.mmdd };
  }

  /** Films / series first released on this day in earlier years (from the World table), best known first. */
  private async films(d: ReturnType<typeof parseDateParam>) {
    const rows = await this.prisma.worldTitle.findMany({
      where: { releaseDate: { endsWith: `-${d.mmdd}` }, year: { lt: d.year } },
      orderBy: [{ scoreVotes: { sort: 'desc', nulls: 'last' } }],
      take: 150,
      select: {
        id: true, kind: true, tmdbId: true, imdbId: true, title: true, year: true, releaseDate: true, language: true, genres: true, posterPath: true,
        backdropPath: true, score: true, scoreSource: true, scoreVotes: true, status: true, people: true, overview: true, imdbType: true,
      },
    });
    const list = rows.filter(r => r.kind === 'tv' || !r.imdbType || r.imdbType === 'movie').map(r => ({ ...r, years: yearsSince(r.releaseDate, d.year) }));
    // Cross-check release dates with Wikidata for the best known films — TMDB's date is sometimes a premiere or another
    // country's date, so the anniversary may really be another day (and India's date may differ).
    const top = list.filter(r => r.imdbId).slice(0, 60);
    let wd = new Map<string, { india: string | null; dates: string[] }>();
    if (top.length) {
      try {
        wd = parseIndiaDates(await this.sparql(indiaDatesQuery(top.map(r => r.imdbId!)), 30000));
      } catch {}
    }
    return list.map(r => {
      const w = r.imdbId ? wd.get(r.imdbId) : undefined;
      const indiaDate = w?.india || null;
      return {
        ...r,
        milestone: isMilestone(r.years),
        indiaDate,
        indiaDiffers: !!indiaDate && indiaDate !== r.releaseDate,
        // null = not checked; false = Wikidata lists release dates but none on this day
        dateConfirmed: w ? w.dates.includes(r.releaseDate || '') : null,
        otherDates: w && !w.dates.includes(r.releaseDate || '') ? w.dates.slice(0, 4) : [],
      };
    });
  }
}

function ageOn(birth: string, on: string) {
  let a = Number(on.slice(0, 4)) - Number(birth.slice(0, 4));
  if (on.slice(5) < birth.slice(5)) a--;
  return a;
}
