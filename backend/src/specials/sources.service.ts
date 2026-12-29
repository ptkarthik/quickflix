import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Death, Facts, listLinks, outletsSaying, parseDeaths } from './specials.util';

const DIR = path.join(process.cwd(), 'data', 'specials');
const UA = { 'User-Agent': 'CineAIStudio/1.0 (local film-post app)' };
const DAY = 86400000;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
export const readJson = <T>(name: string, fallback: T): T => { try { return JSON.parse(fs.readFileSync(path.join(DIR, name), 'utf8')) as T; } catch { return fallback; } };
export const writeJson = (name: string, data: unknown) => {
  const f = path.join(DIR, name); fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(`${f}.tmp`, JSON.stringify(data)); fs.renameSync(`${f}.tmp`, f);
};

/** critics' polls and lists from around the world, read from their Wikipedia articles: [article, the name on the post] */
const LISTS: Array<[string, string]> = [
  ['The Sight and Sound Greatest Films of All Time 2022', 'Sight and Sound’s critics’ poll 2022'], ['The Sight & Sound Greatest Films of All Time 2012', 'Sight and Sound’s critics’ poll 2012'],
  ["BBC's 100 Greatest Films of the 21st Century", 'the BBC’s critics’ poll of this century'], ['List of films voted the best', 'polls of the best films around the world'], ["Cahiers du Cinéma's Annual Top 10 Lists", 'the yearly lists of Cahiers du Cinéma (France)'],
  ['Kinema Junpo', 'Kinema Junpo’s critics (Japan)'], ['1001 Movies You Must See Before You Die', '1001 Movies You Must See Before You Die'], ['BFI Top 100 British films', 'the British Film Institute’s 100'],
  ["AFI's 100 Years...100 Movies", 'the American Film Institute’s 100'], ["AFI's 100 Years...100 Laughs", 'the American Film Institute’s funniest'], ["AFI's 100 Years...100 Thrills", 'the American Film Institute’s most thrilling'], ["AFI's 100 Years...100 Passions", 'the American Film Institute’s love stories'],
  ['National Film Registry', 'America’s National Film Registry'], ["Vatican's list of films", 'the Vatican’s film list'], ['List of films with a 100% rating on Rotten Tomatoes', 'the films with 100% on Rotten Tomatoes'],
];
const AWARDS = ["Palme d'Or", 'Golden Lion', 'Golden Bear', 'Grand Prix (Cannes Film Festival)', 'Academy Award for Best Picture', 'Academy Award for Best International Feature Film', 'BAFTA Award for Best Film', 'New York Film Critics Circle Award for Best Film', 'Los Angeles Film Critics Association Award for Best Film',
  'National Society of Film Critics Award for Best Film', 'National Board of Review Award for Best Film', "Critics' Choice Movie Award for Best Picture", "London Film Critics' Circle Award for Film of the Year", 'César Award for Best Film', 'Goya Award for Best Film', 'Blue Dragon Film Award for Best Film', 'Japan Academy Film Prize for Picture of the Year',
  'National Film Award for Best Feature Film', 'Filmfare Critics Award for Best Film', 'Kerala State Film Award for Best Film', 'Primetime Emmy Award for Outstanding Drama Series', 'Primetime Emmy Award for Outstanding Limited or Anthology Series', 'European Film Award for Best Film', 'Independent Spirit Award for Best Film', 'AACTA Award for Best Film', 'Ariel Award for Best Picture', 'David di Donatello for Best Film', 'Golden Rooster Award for Best Picture', 'Hong Kong Film Award for Best Film', 'Golden Horse Award for Best Narrative Feature', 'Grand Bell Award for Best Film', 'Filmfare Award for Best Film', 'Filmfare Award for Best Film – Tamil', 'Filmfare Award for Best Film – Telugu', 'Filmfare Award for Best Film – Malayalam', 'Filmfare Award for Best Film – Kannada', 'Tamil Nadu State Film Award for Best Film', 'Nandi Award for Best Feature Film', 'Primetime Emmy Award for Outstanding Comedy Series', 'Peabody Awards', 'TCA Award for Program of the Year'];

export interface Lists { at: number; lists: Record<string, string[]>; awards: Record<string, string[]>; failed: string[] }
export interface Tribute extends Death { personId: number; outlets: string[]; urls: string[]; confirmed: boolean; why: string }

/** Everything the specials read from outside: credits and keywords (TMDB), critics' lists and awards (Wikipedia, Wikidata), deaths (Wikipedia + news). */
@Injectable()
export class SpecialSourcesService {
  private readonly logger = new Logger(SpecialSourcesService.name);
  facts: Record<string, Facts> = readJson<Record<string, Facts>>('facts.json', {});
  lists: Lists = readJson<Lists>('lists.json', { at: 0, lists: {}, awards: {}, failed: [] });
  tributes: { at: number; people: Tribute[]; error?: string } = readJson('tributes.json', { at: 0, people: [] as Tribute[] });
  progress = { step: '', done: 0, total: 0 };
  stopped = false;

  private async json(url: string, init: RequestInit = {}, ms = 30000): Promise<any> {
    for (let n = 0; n < 3; n++) {
      try {
        const r = await fetch(url, { ...init, headers: { ...UA, ...(init.headers || {}) }, signal: AbortSignal.timeout(ms) });
        if (r.status === 404) return {};
        if (r.ok) return await r.json();
        if (r.status === 429) await sleep(Math.min((Number(r.headers.get('retry-after')) || 4) + 1, 30) * 1000);
      } catch { /* try again */ }
      await sleep(800 * (n + 1));
    }
    return null;
  }
  tmdb(p: string, params: Record<string, string> = {}) {
    const key = process.env.TMDB_API_KEY;
    return key ? this.json(`https://api.themoviedb.org/3${p}?${new URLSearchParams({ api_key: key, ...params })}`) : Promise.resolve(null);
  }
  /** Wikidata questions: the fast public mirror first, Wikidata's own (often slow) service when it doesn't answer */
  private async sparql(query: string) {
    const body = new URLSearchParams({ query: `PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX schema: <http://schema.org/> ${query}` }).toString();
    const init = { method: 'POST', headers: { Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' }, body };
    return (await this.json('https://qlever.dev/api/wikidata', init)) || this.json('https://query.wikidata.org/sparql?format=json', init, 60000);
  }
  /** one Wikipedia page as wikitext; never more than one request in six seconds, and as long a break as Wikipedia asks for */
  private wikiNext = 0;
  private async wikitext(page: string): Promise<string | null> {
    for (let n = 0; n < 3 && !this.stopped; n++) {
      const at = Math.max(Date.now(), this.wikiNext); this.wikiNext = at + 6000;
      await sleep(at - Date.now());
      const r = await fetch(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'parse', page, prop: 'wikitext', redirects: '1', format: 'json', formatversion: '2' })}`, { headers: UA, signal: AbortSignal.timeout(40000) }).catch(() => null);
      if (r?.ok) { const j = await r.json().catch(() => null) as { parse?: { wikitext?: string } } | null; return j?.parse?.wikitext || null; }
      if (r?.status === 429) this.wikiNext = Date.now() + Math.min(Number(r.headers.get('retry-after')) || 60, 300) * 1000;
    }
    return null;
  }

  /** credits + keywords of titles not read yet — one request each, eight at a time; what was read stays */
  async readFacts(keys: string[]): Promise<number> {
    const todo = keys.filter(k => !this.facts[k]);
    if (!todo.length || !process.env.TMDB_API_KEY) return 0;
    this.progress = { step: 'Reading who made each film', done: 0, total: todo.length };
    let at = 0, read = 0;
    const people = (xs: any[], n: number) => (xs || []).slice(0, n).map((x: any) => [x.id, x.name] as [number, string]);
    const uniq = (xs: Array<[number, string]>) => [...new Map(xs.map(x => [x[0], x])).values()];
    await Promise.all(Array.from({ length: 8 }, async () => {
      while (at < todo.length && !this.stopped) {
        const k = todo[at++]; const [kind, id] = k.split(':');
        const j = await this.tmdb(`/${kind}/${id}`, { append_to_response: 'credits,keywords' });
        this.progress.done++;
        if (!j) continue;
        const crew: any[] = j.credits?.crew || []; const job = (re: RegExp) => crew.filter(c => re.test(c.job));
        this.facts[k] = {
          d: uniq(kind === 'tv' ? people(j.created_by, 4) : people(job(/^Director$/), 4)), a: people([...(j.credits?.cast || [])].sort((a: any, b: any) => a.order - b.order), 8),
          m: uniq(people(job(/^(Original Music Composer|Music)$/), 3)), c: uniq(people(job(/^Director of Photography$/), 2)), w: uniq(people(job(/^(Writer|Screenplay)$/), 4)),
          s: [...(j.production_companies || []), ...(j.networks || [])].map((x: any) => String(x.name)).slice(0, 8), k: (j.keywords?.keywords || j.keywords?.results || []).map((x: any) => String(x.name).toLowerCase()).slice(0, 40),
        };
        if (++read % 500 === 0) writeJson('facts.json', this.facts);
      }
    }));
    if (read) writeJson('facts.json', this.facts);
    this.logger.log(`[Specials] credits and keywords of ${read} titles read`);
    return read;
  }

  /** critics' lists and awards → IMDb ids (matched through Wikidata, never by title alone); once a month */
  async readLists(force = false): Promise<void> {
    if (!force && Date.now() - this.lists.at < (this.lists.failed.length ? 1 : 30) * DAY) return;
    const next: Lists = { at: Date.now(), lists: { ...this.lists.lists }, awards: { ...this.lists.awards }, failed: [] };
    for (const [article, name] of LISTS) {
      if (this.stopped) return;
      const ids = await this.listIds(article);
      if (ids?.length) next.lists[name] = ids; else next.failed.push(name);
    }
    const q = `SELECT ?name ?i WHERE { VALUES ?name { ${AWARDS.map(x => `"${x}"@en`).join(' ')} } ?art schema:name ?name ; schema:isPartOf <https://en.wikipedia.org/> ; schema:about ?a . ?f wdt:P166 ?a ; wdt:P345 ?i . FILTER(STRSTARTS(?i,"tt")) }`;
    const j = await this.sparql(q);
    const found: Record<string, Set<string>> = {};
    for (const b of j?.results?.bindings || []) (found[b.name.value] ||= new Set()).add(b.i.value);
    if (Object.keys(found).length) for (const [k, v] of Object.entries(found)) next.awards[k] = [...v]; else next.failed.push('awards');
    this.lists = next;
    writeJson('lists.json', next);
    this.logger.log(`[Specials] ${Object.keys(next.lists).length} critics’ lists, ${Object.keys(next.awards).length} awards${next.failed.length ? ` · not read: ${next.failed.join(', ')}` : ''}`);
  }
  private async listIds(article: string): Promise<string[] | null> {
    const text = await this.wikitext(article);
    if (!text) return null;
    const names = listLinks(text).filter(t => !/["\\\n]/.test(t)); const out: string[] = [];
    for (let i = 0; i < names.length; i += 200) {
      const j = await this.sparql(`SELECT ?i WHERE { VALUES ?name { ${names.slice(i, i + 200).map(x => `"${x}"@en`).join(' ')} } ?a schema:name ?name ; schema:isPartOf <https://en.wikipedia.org/> ; schema:about ?f . ?f wdt:P345 ?i . FILTER(STRSTARTS(?i,"tt")) }`);
      if (!j) return null;
      out.push(...(j.results?.bindings || []).map((b: any) => b.i.value));
    }
    return [...new Set(out)];
  }

  /**
   * Film people who died in the last 12 days. A tribute is only made when it is certain: Wikipedia lists the death, the person is the
   * same one as in our credits (age checked against TMDB), and at least two trusted news outlets report it.
   */
  async readTributes(personOf: (name: string) => number[], today: string): Promise<void> {
    if (Date.now() - this.tributes.at < 2 * 3600000) return;
    const months = [...new Set([today, new Date(Date.parse(today) - 12 * DAY).toISOString().slice(0, 10)].map(d => d.slice(0, 7)))];
    const deaths: Death[] = []; let answered = 0;
    for (const m of months) {
      const year = Number(m.slice(0, 4)); const name = new Date(`${m}-01T00:00:00Z`).toLocaleString('en', { month: 'long', timeZone: 'UTC' });
      const text = await this.wikitext(`Deaths in ${name} ${year}`);
      if (text) { answered++; deaths.push(...parseDeaths(text, year, name)); }
    }
    if (!answered) { this.tributes = { ...this.tributes, error: 'Wikipedia didn’t answer' }; return; }
    const recent = deaths.filter(d => d.on <= today && Date.parse(today) - Date.parse(d.on) <= 12 * DAY);
    const people: Tribute[] = [];
    for (const d of recent) {
      const old = this.tributes.people.find(p => p.name === d.name && p.on === d.on && p.confirmed);
      if (old) { people.push(old); continue; }
      const ids = personOf(d.name);
      if (!ids.length) continue;
      for (const id of ids.slice(0, 3)) {
        const p = await this.tmdb(`/person/${id}`);
        const age = p?.birthday ? Math.floor((Date.parse(d.on) - Date.parse(p.birthday)) / (365.2425 * DAY)) : null;
        if (!p || (p.deathday && Math.abs(Date.parse(p.deathday) - Date.parse(d.on)) > 3 * DAY) || age == null || (d.age != null && Math.abs(age - d.age) > 1)) continue;
        const q = encodeURIComponent(`"${d.name}" (dies OR died OR death OR obituary) when:14d`);
        const rss = await fetch(`https://news.google.com/rss/search?q=${q}&hl=en-IN&gl=IN&ceid=IN:en`, { headers: UA, signal: AbortSignal.timeout(20000) }).then(r => (r.ok ? r.text() : ''), () => '');
        const outlets = outletsSaying(rss, d.name);
        const confirmed = outlets.length >= 2;
        people.push({ ...d, personId: id, outlets: outlets.slice(0, 6), confirmed, urls: [`https://en.wikipedia.org/wiki/${encodeURIComponent(d.name.replace(/ /g, '_'))}`, `https://news.google.com/search?q=${q}`], why: confirmed ? `Wikipedia and ${outlets.slice(0, 3).join(', ')}` : 'waiting for a second news outlet' });
        break;
      }
    }
    this.tributes = { at: Date.now(), people };
    writeJson('tributes.json', this.tributes);
  }
}
