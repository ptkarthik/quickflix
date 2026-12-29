import { BadRequestException, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { OnThisDayService } from '../onthisday/onthisday.service';
import { TrendsService } from '../trends/trends.service';
import { peopleLove, shortStory } from '../moods/moods.util';
import { SpecialSourcesService, readJson, writeJson } from './sources.service';
import { Film, INDIAN_LANGS, Idea, MAX_ON_POST, SPECIAL_SECTIONS, SpecialSection, Used, blend, choose, makeIdeas, sameList, seasonIdeas, seasonsOn, slug, withCount, worth } from './specials.util';

const DAY = 86400000;
const PER_DAY = 6;
/** the World page has a Series tab: this many series specials there every day */
const SERIES_PER_DAY = 3;
const istToday = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
/** the day's specials as they were chosen: they stay the same all day (a tribute or new event is added on top) */
interface DayPlan { date: string; sections: Partial<Record<SpecialSection, Idea[]>> }

@Injectable()
export class SpecialsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(SpecialsService.name);
  private timers: NodeJS.Timeout[] = [];
  private running: Promise<void> | null = null;
  private error: string | null = null;
  private listsAt = 0;
  private cache: { at: number; facts: number; films: Map<string, Film>; ideas: Idea[]; people: Map<string, number[]> } | null = null;
  private loading: Promise<NonNullable<SpecialsService['cache']>> | null = null;
  private planning: Promise<unknown> = Promise.resolve();

  constructor(private readonly prisma: PrismaService, private readonly src: SpecialSourcesService, private readonly days: OnThisDayService, private readonly trends: TrendsService) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    const tick = () => { this.refresh().catch(() => null); };
    // shortly after the start (also when the computer was off in the morning), then every two hours: new day, new events
    this.timers.push(setTimeout(tick, 20000), setInterval(tick, 2 * 3600000));
    // a new day begins: have its specials ready before anybody opens a page
    this.timers.push(setInterval(() => { if (!this.done(readJson<DayPlan>(`days/${istToday()}.json`, { date: '', sections: {} }))) tick(); }, 10 * 60000));
  }
  onModuleDestroy() { this.src.stopped = true; this.timers.forEach(t => clearTimeout(t)); }

  // ───────────────────────── films and ideas ─────────────────────────
  private async pool() {
    const facts = Object.keys(this.src.facts).length;
    if (this.cache && Date.now() - this.cache.at < 6 * 3600000 && facts - this.cache.facts < 1500) return this.cache;
    this.loading ||= this.load(facts).finally(() => { this.loading = null; });
    return this.loading;
  }
  private async load(factCount: number) {
    const rows = await this.prisma.worldTitle.findMany({
      where: { status: { not: 'REJECTED' }, posterPath: { not: null }, overview: { not: null }, imdbRating: { gte: 6.5 }, OR: [{ imdbVotes: { gte: 10000 } }, { language: { in: [...INDIAN_LANGS] }, imdbVotes: { gte: 1000 } }] },
      select: { id: true, kind: true, tmdbId: true, imdbId: true, title: true, year: true, releaseDate: true, language: true, countries: true, genres: true, runtime: true, seasons: true, overview: true, posterPath: true, status: true, imdbVotes: true, imdbRating: true, rtCritics: true, metascore: true, tmdbRating: true, tmdbVotes: true, popularity: true, awards: true, providersIn: true, imdbType: true },
    });
    const listed = new Map<string, string[]>(); const won = new Map<string, string[]>();
    for (const [n, ids] of Object.entries(this.src.lists.lists)) for (const i of ids) listed.set(i, [...(listed.get(i) || []), n]);
    for (const [n, ids] of Object.entries(this.src.lists.awards)) for (const i of ids) won.set(i, [...(won.get(i) || []), n]);
    const films = new Map<string, Film>();
    for (const r of rows) {
      if (r.kind === 'movie' && r.imdbType && !/^(movie|tvMovie)$/.test(r.imdbType)) continue;
      // only what people like: series they love; films critics praise may sit a little lower with the audience
      if (r.kind === 'tv' ? !peopleLove({ kind: r.kind, language: r.language, imdb: r.imdbRating }) : (r.imdbRating || 0) < 7) continue;
      const ratings = { imdb: r.imdbRating, rt: r.rtCritics, meta: r.metascore, tmdb: (r.tmdbVotes || 0) >= (INDIAN_LANGS.has(r.language || '') ? 10 : 100) ? r.tmdbRating : null };
      const b = blend(ratings);
      if (!b) continue;
      let stream: string[] = [];
      try { stream = (JSON.parse(r.providersIn || '[]') as Array<{ name: string; type: string }>).filter(p => p.type === 'stream' || p.type === 'free').map(p => p.name); } catch { /* none */ }
      const key = `${r.kind}:${r.tmdbId}`;
      films.set(r.id, {
        id: r.id, key, kind: r.kind as 'movie' | 'tv', tmdbId: r.tmdbId, imdbId: r.imdbId, title: r.title, year: r.year, releaseDate: r.releaseDate, language: r.language, countries: (r.countries || '').split(',').map(x => x.trim()).filter(Boolean), genres: r.genres || '',
        runtime: r.runtime, seasons: r.seasons, overview: r.overview || '', posterPath: r.posterPath, status: r.status, votes: r.imdbVotes || 0, popularity: r.popularity || 0, ratings, ...b,
        awards: won.get(r.imdbId || '') || [], lists: listed.get(r.imdbId || '') || [], stream, facts: this.src.facts[key] || null,
      });
    }
    const list = [...films.values()];
    const people = new Map<string, number[]>();
    for (const f of list) for (const [id, name] of [...(f.facts?.d || []), ...(f.facts?.a || []), ...(f.facts?.m || []), ...(f.facts?.w || []), ...(f.facts?.c || [])]) { const k = slug(name); const x = people.get(k) || []; if (!x.includes(id)) people.set(k, [...x, id]); }
    this.cache = { at: Date.now(), facts: factCount, films, ideas: makeIdeas(list, Number(istToday().slice(0, 4))), people };
    this.logger.log(`[Specials] ${this.cache.ideas.length} different ideas from ${list.length} titles`);
    return this.cache;
  }

  // ───────────────────────── what is special today ─────────────────────────
  private filmsOf(films: Iterable<Film>, personId: number, part: 'd' | 'a' | 'any'): Film[] {
    const by = (f: Film) => !this.hidden().has(`p${personId}`) && ( (part !== 'a' && f.facts?.d.some(p => p[0] === personId)) || (part !== 'd' && f.facts?.a.slice(0, 5).some(p => p[0] === personId)) || (part === 'any' && [...(f.facts?.m || []), ...(f.facts?.w || []), ...(f.facts?.c || [])].some(p => p[0] === personId)));
    const all = [...films].filter(f => f.score >= 62 && by(f)).sort((a, b) => worth(b) - worth(a));
    // films only, unless this person mostly made series
    const cinema = all.filter(f => f.kind === 'movie');
    return cinema.length >= 3 ? cinema : all;
  }
  private person(films: Map<string, Film>, id: number, base: Pick<Idea, 'type' | 'emoji' | 'kicker' | 'look' | 'because' | 'urls'>, headings: { both: string; d: string; a: string }, subs: string, key: string, min = 4): Idea[] {
    const made = this.filmsOf(films.values(), id, 'd'); const acted = this.filmsOf(films.values(), id, 'a').filter(f => !made.includes(f) || made.length < min);
    const out: Idea[] = [];
    const put = (part: string, heading: string, fs: Film[]) => { if (fs.length >= min) out.push({ ...base, id: `${key}-${part}`, subject: `p${id}`, kind: fs[0].kind, heading, sub: subs, films: fs.slice(0, 20).map(f => f.id) }); };
    if (made.length >= min && acted.length >= min) { put('directed', headings.d, made); put('acted', headings.a, acted); } else put('all', headings.both, this.filmsOf(films.values(), id, 'any'));
    return out;
  }
  private async events(date: string, films: Map<string, Film>): Promise<{ tribute: Idea[]; season: Idea[]; birthday: Idea[]; anniversary: Idea[]; news: Idea[]; before: Idea[] }> {
    const list = [...films.values()]; const y = Number(date.slice(0, 4));
    const tribute = this.src.tributes.people.filter(p => p.confirmed && p.on <= date && Date.parse(date) - Date.parse(p.on) <= 12 * DAY).flatMap(p => {
      const born = p.age != null ? Number(p.on.slice(0, 4)) - p.age : null;
      return this.person(films, p.personId, { type: 'tribute', emoji: '🕊️', kicker: 'In memory', look: ['Black & white'], because: `Died on ${new Date(p.on).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}${p.age ? `, aged ${p.age}` : ''}. Confirmed by ${p.why}.`, urls: p.urls },
        { both: `Remembering ${p.name}`, d: `Directed by ${p.name}`, a: `${p.name} on Screen` }, born ? 'films to remember' : 'films to remember', `tribute-${slug(p.name)}-${p.personId}`, 3);
    });
    const birthday: Idea[] = []; const anniversary: Idea[] = [];
    const day = await this.days.get(date).catch(() => null);
    for (const p of [...(day?.birthdays || []), ...(day?.remembering || [])]) {
      if (!p.tmdbId || p.sourcesAgree === false || this.src.tributes.people.some(t => t.personId === p.tmdbId)) continue;
      const born = p.event === 'birth'; const alive = born && !p.death && !p.tmdbDeath;
      const line = born ? (alive ? `${p.name}’s birthday today${p.age ? ` (${p.age})` : ''}` : `${p.name} was born on this day in ${p.birth?.slice(0, 4)}`) : `${p.name} died on this day in ${p.death?.slice(0, 4)}`;
      birthday.push(...this.person(films, p.tmdbId, { type: born ? 'birthday' : 'remembering', emoji: born ? (alive ? '🎂' : '✨') : '🕯️', kicker: born ? (alive ? 'Birthday special' : 'Born on this day') : 'Remembered today', look: born ? ['Festive', 'Cinematic'] : ['Black & white', 'Vintage'], because: `${line} (Wikidata${p.sourcesAgree ? ' and TMDB agree' : ''})`, urls: p.wikipedia ? [p.wikipedia] : [] },
        { both: `The Best of ${p.name}`, d: `Directed by ${p.name}`, a: `{n} Films to Celebrate ${p.name}` }, 'handpicked, all worth your time', `${born ? 'birthday' : 'remembering'}-${slug(p.name)}-${p.tmdbId}-${y}`));
    }
    // round birthdays of whole film years: 25, 50, 75… years ago, films first shown in this month
    for (const n of [10, 20, 25, 30, 40, 50, 60, 70, 75]) {
      const fs = list.filter(f => f.kind === 'movie' && f.year === y - n && f.releaseDate?.slice(5, 7) === date.slice(5, 7) && f.score >= 66).sort((a, b) => worth(b) - worth(a));
      if (fs.length >= 4) anniversary.push({ id: `anniversary-${n}-${date.slice(0, 7)}`, type: 'anniversary', subject: `anniversary-${n}`, kind: 'movie', emoji: '🎉', kicker: `${n} years ago this month`, heading: `{n} Films Turning ${n}`, sub: 'they aged well', films: fs.slice(0, 20).map(f => f.id), look: n >= 40 ? ['Vintage', 'Black & white'] : ['Cinematic'], because: `First released in ${new Date(date).toLocaleString('en', { month: 'long', timeZone: 'UTC' })} ${y - n}` });
    }
    return { tribute, season: seasonIdeas(date, list), birthday: birthday.sort((a, b) => b.films.length - a.films.length), anniversary, news: await this.inNews(date, films), before: await this.beforeCinema(date, films) };
  }
  /** directors and actors named in today's film headlines (nothing sensitive), at least two headlines each */
  private async inNews(date: string, films: Map<string, Film>): Promise<Idea[]> {
    if (date !== istToday()) return [];
    const data = await this.trends.list({ scope: 'all' }).catch(() => null);
    const heads = (data?.stories || []).flatMap(s => s.headlines.map(h => h.text));
    const people = new Map<string, { id: number; name: string; n: number }>();
    for (const f of films.values()) for (const [id, name] of [...(f.facts?.d || []), ...(f.facts?.a || []).slice(0, 5)]) if (/\s/.test(name) && name.length >= 8) { const k = `${id}`; const x = people.get(k); if (x) x.n++; else people.set(k, { id, name, n: 1 }); }
    const text = heads.map(h => ` ${h.toLowerCase()} `);
    return [...people.values()].filter(p => p.n >= 4).flatMap(p => {
      const hits = heads.filter((_, i) => text[i].includes(p.name.toLowerCase()));
      return hits.length >= 2 ? this.person(films, p.id, { type: 'news', emoji: '🔥', kicker: 'In the news today', look: ['Cinematic', 'Neon'], because: `In today’s headlines: “${hits[0].slice(0, 110)}”` }, { both: `The Best of ${p.name}`, d: `Directed by ${p.name}`, a: `{n} ${p.name} Films to Catch Up On` }, 'handpicked, all worth your time', `news-${slug(p.name)}-${p.id}-${date.slice(0, 7)}`) : [];
    });
  }
  /** films in cinemas now (or within 10 days) → the earlier work of the people who made them */
  private async cinemaNow(date: string) {
    const at = (d: number) => new Date(Date.parse(date) + d * DAY).toISOString().slice(0, 10);
    return (await this.prisma.cinemaRelease.findMany({ where: { NOT: { status: 'REJECTED' }, tmdbId: { not: null }, releaseDate: { gte: at(-35), lte: at(10) }, OR: [{ status: 'APPROVED' }, { trust: { in: ['CONFIRMED', 'CORROBORATED'] } }] }, select: { title: true, tmdbId: true, releaseDate: true } }));
  }
  private async beforeCinema(date: string, films: Map<string, Film>): Promise<Idea[]> {
    const out: Idea[] = [];
    for (const c of await this.cinemaNow(date)) {
      const f = this.src.facts[`movie:${c.tmdbId}`];
      if (!f) continue;
      const soon = (c.releaseDate || '') > date;
      const base = { type: 'before' as const, emoji: '🍿', kicker: soon ? 'Before the new film' : 'New film in cinemas', look: ['Cinematic'], because: `“${c.title}” ${soon ? 'opens' : 'has been in cinemas since'} ${new Date(c.releaseDate!).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' })}` };
      const without = new Map([...films].filter(([, x]) => x.key !== `movie:${c.tmdbId}`));
      for (const [id, name] of f.d) out.push(...this.person(without, id, base, { both: `The Best of ${name}`, d: `Directed by ${name}`, a: `{n} ${name} Films to See First` }, 'catch up before you go', `before-${slug(name)}-${id}-${date.slice(0, 7)}`).slice(0, 1));
      for (const [id, name] of f.a.slice(0, 3)) { const fs = this.filmsOf(without.values(), id, 'a'); if (fs.length >= 4) out.push({ ...base, id: `before-${slug(name)}-${id}-${date.slice(0, 7)}-acted`, subject: `p${id}`, kind: 'movie', heading: `{n} ${name} Films to See First`, sub: 'catch up before you go', films: fs.slice(0, 20).map(x => x.id) }); }
      for (const [id, name] of f.m) { const fs = this.filmsOf(without.values(), id, 'any').filter(x => x.facts?.m.some(p => p[0] === id)); if (fs.length >= 4) out.push({ ...base, id: `before-${slug(name)}-${id}-${date.slice(0, 7)}-music`, subject: `p${id}`, kind: 'movie', emoji: '🎼', heading: `{n} Films Scored by ${name}`, sub: 'you’ll hear it in the new one', films: fs.slice(0, 20).map(x => x.id) }); }
    }
    return out;
  }

  /** the ideas a section may show, with only the films that fit there */
  private forSection(s: SpecialSection, ideas: Idea[], films: Map<string, Film>): Idea[] {
    if (s === 'ott') return ideas.flatMap(i => { const ids = i.films.filter(id => films.get(id)?.stream.length); return ids.length >= 5 ? [{ ...i, id: `ott-${i.id}`, films: ids, sub: i.type === 'list' || i.type === 'award' ? `${i.sub} · streaming in India` : 'all streaming in India now' }] : []; });
    if (s === 'characters') {
      return ideas.flatMap(i => i.type === 'actor' && i.films.length >= 6 ? [{ ...i, id: `faces-${i.id}`, type: 'faces' as const, emoji: '🎭', kicker: 'Character special', heading: `The Many Faces of ${this.nameOf(i, films)}`, sub: 'one actor, many lives' }]
        : /^theme-(antihero|strong-women|superhero|detective|gangster|con-artist|hitman|spy|identity|royalty|teacher|scientist|vampire|robots|rebel|serial-killer|samurai|lawyer|witch|mother|father-son|friendship|siblings)/.test(i.id) ? [{ ...i, id: `char-${i.id}`, kicker: 'Character special' }] : []);
    }
    return ideas;
  }
  private nameOf(i: Idea, films: Map<string, Film>): string {
    const id = Number(i.subject.slice(1));
    for (const f of i.films) for (const [pid, name] of films.get(f)?.facts?.a || []) if (pid === id) return name;
    return '';
  }

  // ───────────────────────── the day ─────────────────────────
  /** people and subjects you never want to see */
  private hidden(): Set<string> { return this.hiddenSet ||= new Set(readJson<string[]>('hidden.json', [])); }
  private hiddenSet: Set<string> | null = null;
  /** "Not this one": gone from today, and its person or subject never comes again */
  async hide(sectionIn: string, id: string) {
    const s = this.section(sectionIn); const date = istToday(); const file = `days/${date}.json`; const plan = readJson<DayPlan>(file, { date, sections: {} });
    const found = Object.values(plan.sections).flatMap(x => x || []).find(i => i.id === id) || (await this.pool()).ideas.find(i => i.id === id);
    if (!found) throw new BadRequestException('This special isn’t here any more');
    this.hidden().add(found.subject); writeJson('hidden.json', [...this.hidden()]);
    for (const k of Object.keys(plan.sections) as SpecialSection[]) plan.sections[k] = plan.sections[k]?.filter(i => i.subject !== found.subject);
    writeJson(file, plan);
    return this.list(s);
  }
  private used(): Used[] { return readJson<Used[]>('history.json', []); }
  private remember(section: string, date: string, ideas: Idea[]) {
    const h = this.used(); const have = new Set(h.map(u => u.id));
    writeJson('history.json', [...h, ...ideas.filter(i => !have.has(i.id)).map(i => ({ id: i.id, subject: i.subject, films: i.films.slice(0, MAX_ON_POST), on: date, section }))]);
  }
  /** chooses what is missing for this day; one at a time, so two pages opening together never choose twice */
  private plan(date: string, only?: SpecialSection, more = 0): Promise<DayPlan> {
    const run = async () => {
      const { films, ideas } = await this.pool();
      const file = `days/${date}.json`; const plan = readJson<DayPlan>(file, { date, sections: {} });
      const ev = await this.events(date, films);
      for (const s of only ? [only] : SPECIAL_SECTIONS) {
        const have = plan.sections[s] || []; const fresh: Idea[] = [];
        const all = () => [...have, ...fresh];
        const taken = Object.values(plan.sections).flatMap(x => x || []);
        const take = (xs: Idea[], n: number, again = false) => {
          const used = this.used().map(u => u.id);
          for (const i of xs) { if (n <= 0) break; if (this.hidden().has(i.subject) || all().some(x => x.id === i.id || x.subject === i.subject && x.type !== 'tribute' || sameList(x.films, i.films) >= 0.6) || (!again && (used.includes(i.id) || taken.some(t => t.id !== i.id && t.subject === i.subject)))) continue; fresh.push(i); n--; }
        };
        // a tribute is shown on every day it is news, on every section it fits
        if (s === 'world' || s === 'ott' || s === 'trends') take(this.forSection(s, ev.tribute, films), 4, true);
        if (!have.length || more) {
          const left = () => (more ? more : PER_DAY) - fresh.filter(i => i.type !== 'tribute').length;
          if (s === 'world' || s === 'ott' || s === 'characters') take(this.shuffle(this.forSection(s, ev.season, films), `${date}${s}`), Math.min(2, left()));
          if (s === 'onthisday') { take(ev.birthday, Math.min(4, left())); take(ev.anniversary, left()); }
          if (s === 'cinema') take(ev.before, left());
          if (s === 'trends') take(ev.news, left());
          if (s === 'world') take(ev.birthday, Math.min(1, left()));
          if (left() > 0 && s !== 'cinema' && s !== 'trends' && s !== 'onthisday') {
            const rest = this.forSection(s, ideas, films).filter(i => !this.hidden().has(i.subject) && !all().some(x => x.subject === i.subject));
            fresh.push(...choose(rest, [...this.used(), ...all().map(i => ({ id: i.id, subject: i.subject, films: i.films, on: date, section: s }))], date, `${date}|${s}|${have.length}`, left(), weightOf));
          }
        }
        const series = s === 'world' ? SERIES_PER_DAY - all().filter(i => i.kind === 'tv').length : 0;
        if (series > 0) {
          const tv = ideas.filter(i => i.kind === 'tv' && !this.hidden().has(i.subject) && !all().some(x => x.subject === i.subject));
          take(this.shuffle(ev.season.filter(i => i.kind === 'tv'), `${date}${s}tv`), all().some(i => i.kind === 'tv' && i.type === 'season') ? 0 : 1);
          const need = SERIES_PER_DAY - all().filter(i => i.kind === 'tv').length;
          fresh.push(...choose(tv, [...this.used(), ...all().map(i => ({ id: i.id, subject: i.subject, films: i.films, on: date, section: s }))], date, `${date}|${s}|tv`, need, weightOf));
        }
        if (fresh.length) { plan.sections[s] = fresh.some(i => i.type === 'tribute') ? [...fresh, ...have] : [...have, ...fresh]; this.remember(s, date, fresh); writeJson(file, plan); }
        else if (!plan.sections[s]) { plan.sections[s] = []; writeJson(file, plan); }
      }
      return plan;
    };
    const next = this.planning.then(run, run);
    this.planning = next.catch(() => null);
    return next;
  }
  private done(p: DayPlan) { return SPECIAL_SECTIONS.every(s => p.sections[s]); }
  /** another order every day, without what was already shown */
  private shuffle(xs: Idea[], seed: string) { const used = new Set(this.used().map(u => u.id)); return choose(xs.filter(i => !used.has(i.id)), [], '2000-01-01', seed, xs.length); }

  /** every two hours: news and tributes; once: facts and lists; then the day's choice */
  refresh(): Promise<void> {
    this.running ||= (async () => {
      this.error = null;
      const today = istToday();
      const lists = this.src.readLists();
      const { films } = await this.pool();
      const order = [...films.values()].sort((a, b) => worth(b) - worth(a));
      const cinema = (await this.cinemaNow(today)).map(c => `movie:${c.tmdbId}`);
      if (await this.src.readFacts([...cinema, ...order.map(f => f.key)])) this.cache = null;
      this.src.progress = { step: 'Reading critics’ lists', done: 0, total: 1 };
      await lists;
      if (this.src.lists.at !== this.listsAt) this.cache = null;
      this.listsAt = this.src.lists.at;
      const { people } = await this.pool();
      this.src.progress = { step: 'Checking today’s news', done: 0, total: 1 };
      await this.src.readTributes(name => people.get(slug(name)) || [], today);
      await this.plan(today);
    })().catch((e: Error) => { this.error = e.message; this.logger.warn(`[Specials] ${e.message}`); }).finally(() => { this.running = null; this.src.progress = { step: '', done: 0, total: 0 }; });
    return this.running;
  }

  private out(i: Idea, films: Map<string, Film>) {
    const fs = i.films.map(id => films.get(id)).filter((f): f is Film => !!f).slice(0, MAX_ON_POST);
    return {
      id: i.id, type: i.type, kind: i.kind, emoji: i.emoji, kicker: i.kicker, heading: withCount(i.heading, fs.length), sub: i.sub, look: i.look, because: i.because || null, urls: i.urls || [],
      titles: fs.map(f => ({ id: f.id, tmdbId: f.tmdbId, kind: f.kind, title: f.title, year: f.year, language: f.language, posterPath: f.posterPath, status: f.status, score: f.score, critics: f.critics, label: f.label, lists: [...f.awards, ...f.lists].slice(0, 4), stream: f.stream.slice(0, 3) })),
    };
  }
  status() {
    const facts = Object.keys(this.src.facts).length;
    return { running: !!this.running, ...this.src.progress, error: this.error, facts, lists: Object.keys(this.src.lists.lists).length, awards: Object.keys(this.src.lists.awards).length, listsMissing: this.src.lists.failed, waiting: this.src.tributes.people.filter(p => !p.confirmed).map(p => ({ name: p.name, on: p.on, why: p.why })) };
  }
  private section(s: string): SpecialSection { if (!(SPECIAL_SECTIONS as readonly string[]).includes(s)) throw new BadRequestException(`section must be one of ${SPECIAL_SECTIONS.join(', ')}`); return s as SpecialSection; }

  /** a day's specials of a section; a past day shows what it had, a coming day only its seasons */
  async list(sectionIn: string, dateIn?: string) {
    const section = this.section(sectionIn); const today = istToday(); const date = dateIn || today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestException('date must be YYYY-MM-DD');
    const { films, ideas } = await this.pool();
    const saved = readJson<DayPlan>(`days/${date}.json`, { date, sections: {} });
    const ready = Object.keys(this.src.facts).length >= 6000; // before that the choice would be poor, and it stays for the day
    // already chosen → straight from the saved plan; news and tributes are added by the two-hourly check
    const plan = date === today && ready && !saved.sections[section] ? await this.plan(date, section) : saved;
    const mine = plan.sections[section] || [];
    return { section, date, today, ready, specials: mine.map(i => this.out(i, films)).filter(x => x.titles.length >= 3), seasons: seasonsOn(date).map(s => ({ id: s.id, name: s.name, emoji: s.emoji, until: s.until })), ideas: ideas.length, used: this.used().length, status: this.status() };
  }
  async more(sectionIn: string) { const s = this.section(sectionIn); await this.plan(istToday(), s, 4); return this.list(s); }

  /** the whole stock: how many ideas of each type, and the unused ones to look through */
  async catalogue(q: { type?: string; search?: string; kind?: string; page?: string }) {
    const { films, ideas } = await this.pool(); const used = new Map(this.used().map(u => [u.id.replace(/^(ott|faces|char)-/, ''), u.on]));
    const all = [...seasonIdeas(istToday(), [...films.values()]), ...ideas].filter(i => !this.hidden().has(i.subject));
    const types: Record<string, number> = {}; for (const i of all) types[i.type] = (types[i.type] || 0) + 1;
    const s = (q.search || '').toLowerCase().trim();
    const rows = all.filter(i => (!q.type || i.type === q.type) && (!q.kind || i.kind === q.kind) && (!s || `${i.heading} ${i.kicker} ${i.sub}`.toLowerCase().includes(s)));
    const page = Math.max(0, Number(q.page) || 0);
    return { total: all.length, matching: rows.length, types, page, ideas: rows.slice(page * 24, page * 24 + 24).map(i => ({ ...this.out(i, films), usedOn: used.get(i.id) || null })) };
  }

  /** story and reason for the titles on a special's post */
  async about(ids: string[]) {
    const { films } = await this.pool();
    return Object.fromEntries(ids.slice(0, 30).map(id => { const f = films.get(id); return [id, { story: f ? shortStory(f.overview) : '', why: f ? `${f.label} = ${f.score}/100` : '', critics: f ? [...f.awards, ...f.lists].slice(0, 3) : [] }]; }));
  }
}
/** people, critics and subjects first; plain "genre of a decade" lists are the small change */
const weightOf = (i: Idea) => ({ director: 1.5, agreed: 1.5, list: 1.4, award: 1.3, theme: 1.3, duo: 1.25, gems: 1.2, actor: 1.2, composer: 1.2, camera: 1.1, writer: 1.1, studio: 1.2, split: 1.2, hidden: 1.1, country: 1.2 } as Record<string, number>)[i.type] ?? 0.85;
