import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseBingNews } from '../extras/critics.util';
import { isList, pageLines } from './toplists.util';

const DIR = path.join(process.cwd(), 'data', 'toplists');
export const readJson = <T>(name: string, fallback: T): T => { try { return JSON.parse(fs.readFileSync(path.join(DIR, name), 'utf8')) as T; } catch { return fallback; } };
export const writeJson = (name: string, data: unknown) => { fs.mkdirSync(DIR, { recursive: true }); const f = path.join(DIR, name); fs.writeFileSync(`${f}.tmp`, JSON.stringify(data)); fs.renameSync(`${f}.tmp`, f); };
const DAY = 86400000;
/** YouTube gives 10,000 free points a day and one search costs 100: the rest of the app needs some too */
const YT_PER_DAY = 30;
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36', 'Accept-Language': 'en-IN,en;q=0.9' };

/** one list somebody made: a channel's video with what its viewers name below it, a paper's article, a Reddit thread */
export interface ListSource { type: 'youtube' | 'news' | 'reddit'; name: string; title: string; url: string; text: string }
export interface Buzz { at: number; sources: ListSource[]; /** a source that didn't answer: asked again tomorrow */ failed: string[] }

/** Lists other people made about a subject ("Tamil crime movies"): regional and worldwide YouTube channels, newspapers and film sites, Reddit when connected. */
@Injectable()
export class TopSourcesService {
  private readonly logger = new Logger(TopSourcesService.name);
  private all: Record<string, Buzz> = readJson<Record<string, Buzz>>('lists.json', {});
  private running = new Map<string, Promise<Buzz>>();

  /** which kinds of sources answer at all (shown on the page) */
  connected() { return { youtube: !!process.env.YT_API_KEY?.trim(), news: true, reddit: !!(process.env.REDDIT_CLIENT_ID?.trim() && process.env.REDDIT_CLIENT_SECRET?.trim()) }; }
  get(subject: string): Buzz | null { return this.all[subject] || null; }
  /** everything read so far, whatever it was searched for */
  everything(): ListSource[] { return Object.values(this.all).flatMap(b => b.sources); }
  fresh(subject: string) { const b = this.all[subject]; return !!b && Date.now() - b.at < (b.failed.length ? 1 : 28) * DAY; }

  read(subject: string): Promise<Buzz> {
    if (this.fresh(subject)) return Promise.resolve(this.all[subject]);
    let p = this.running.get(subject);
    if (!p) { p = this.fetchAll(subject).finally(() => this.running.delete(subject)); this.running.set(subject, p); }
    return p;
  }
  private async fetchAll(subject: string): Promise<Buzz> {
    const on = this.connected(); const failed: string[] = [];
    const part = async (name: string, go: () => Promise<ListSource[]>) => { try { return await go(); } catch (e) { failed.push(name); this.logger.warn(`[Top lists] ${name}: ${(e as Error).message}`); return []; } };
    const got = await Promise.all([on.youtube ? part('YouTube', () => this.youtube(subject)) : [], part('News', () => this.news(subject)), on.reddit ? part('Reddit', () => this.reddit(`best ${subject}`, p => isList(p.title))) : []]);
    // one voice per channel or paper
    const sources = got.flat().filter((s, i, xs) => xs.findIndex(x => x.type === s.type && x.name === s.name) === i);
    const old = this.all[subject];
    // an outage never wipes what we have
    const kept = (old?.sources || []).filter(s => failed.some(f => f.toLowerCase() === s.type) && old.at > Date.now() - 30 * DAY);
    this.all[subject] = { at: Date.now(), sources: [...sources, ...kept], failed };
    for (const [k, b] of Object.entries(this.all)) if (Date.now() - b.at > 30 * DAY) delete this.all[k];
    writeJson('lists.json', this.all);
    this.logger.log(`[Top lists] "${subject}": ${sources.length} lists found${failed.length ? `, no answer from ${failed.join(', ')}` : ''}`);
    return this.all[subject];
  }

  private async json(url: string, init: RequestInit = {}) {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) throw new Error(`answered ${r.status}`);
    return j;
  }
  private async youtube(subject: string): Promise<ListSource[]> {
    const key = process.env.YT_API_KEY!.trim(); const today = new Date().toISOString().slice(0, 10);
    const ids = new Set<string>();
    for (const q of [`best ${subject}`, `top 10 ${subject} must watch`]) {
      const n = readJson<{ day: string; n: number }>('youtube.json', { day: '', n: 0 }); const used = n.day === today ? n.n : 0;
      if (used >= YT_PER_DAY) { if (!ids.size) throw new Error('today’s free searches are used up'); break; }
      writeJson('youtube.json', { day: today, n: used + 1 });
      const j = await this.json(`https://www.googleapis.com/youtube/v3/search?${new URLSearchParams({ part: 'snippet', type: 'video', maxResults: '40', q, key })}`);
      for (const i of j.items || []) if (i.id?.videoId) ids.add(i.id.videoId);
    }
    const out: ListSource[] = []; const list = [...ids];
    for (let i = 0; i < list.length; i += 50) {
      const j = await this.json(`https://www.googleapis.com/youtube/v3/videos?${new URLSearchParams({ part: 'snippet', id: list.slice(i, i + 50).join(','), key })}`);
      for (const v of j.items || []) if (isList(v.snippet.title) && !out.some(x => x.name === v.snippet.channelTitle.trim())) out.push({ type: 'youtube', name: v.snippet.channelTitle.trim(), title: v.snippet.title, url: `https://www.youtube.com/watch?v=${v.id}`, text: String(v.snippet.description || '').slice(0, 5000) });
    }
    // channels mostly say the names in the video; the viewers write theirs below it (one point per video; only the words are kept, no names)
    for (let i = 0; i < out.length; i += 8) await Promise.all(out.slice(i, i + 8).map(async v => {
      const c = await this.json(`https://www.googleapis.com/youtube/v3/commentThreads?${new URLSearchParams({ part: 'snippet', videoId: v.url.split('v=')[1], maxResults: '100', order: 'relevance', textFormat: 'plainText', key })}`).catch(() => null);
      v.text = [v.text, ...((c?.items || []) as Array<{ snippet: { topLevelComment: { snippet: { textDisplay: string } } } }>).map(x => x.snippet.topLevelComment.snippet.textDisplay)].join('\n').slice(0, 20000);
    }));
    return out;
  }
  private async news(subject: string): Promise<ListSource[]> {
    const found = new Map<string, { headline: string; url: string; outlet: string }>(); let answered = 0;
    await Promise.all([`best ${subject}`, `top ${subject} to add to your watchlist`, `best ${subject.replace(/\bcrime (movies|web series)/, 'crime thriller $1').replace('movies', 'films')} to watch`].map(async q => {
      const r = await fetch(`https://www.bing.com/news/search?format=rss&count=30&q=${encodeURIComponent(q)}`, { headers: UA, signal: AbortSignal.timeout(15000) }).catch(() => null);
      if (!r?.ok) return; answered++;
      for (const n of parseBingNews(await r.text())) if (isList(n.headline)) found.set(n.url, n);
    }));
    if (!answered) throw new Error('no answer');
    const pages = [...found.values()].filter(n => !/(^|\.)(msn|youtube|facebook|instagram|x|twitter)\.com$/i.test(hostOf(n.url))).slice(0, 14); const out: ListSource[] = [];
    for (let i = 0; i < pages.length; i += 5) out.push(...(await Promise.all(pages.slice(i, i + 5).map(async n => {
      const r = await fetch(n.url, { headers: UA, signal: AbortSignal.timeout(12000) }).catch(() => null);
      if (!r?.ok || !/html/.test(r.headers.get('content-type') || '')) return [];
      const html = await r.text().catch(() => ''); if (html.length > 3_000_000) return [];
      return [{ type: 'news' as const, name: n.outlet || hostOf(n.url).replace(/^www\./, ''), title: n.headline, url: n.url, text: pageLines(html) }];
    }))).flat());
    return out;
  }
  /** Reddit answers only registered apps: works once REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET are in backend/.env */
  async reddit(q: string, fits: (p: { title: string }) => boolean): Promise<ListSource[]> {
    const agent = { 'User-Agent': 'windows:cineai-studio:1.0' };
    const t = await this.json('https://www.reddit.com/api/v1/access_token', { method: 'POST', headers: { ...agent, Authorization: `Basic ${Buffer.from(`${process.env.REDDIT_CLIENT_ID!.trim()}:${process.env.REDDIT_CLIENT_SECRET!.trim()}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' });
    if (!t.access_token) throw new Error('did not accept the key');
    const headers = { ...agent, Authorization: `Bearer ${t.access_token}` };
    const j = await this.json(`https://oauth.reddit.com/search?${new URLSearchParams({ q, type: 'link', sort: 'relevance', limit: '25', raw_json: '1' })}`, { headers });
    const posts = ((j.data?.children || []) as Array<{ data: { id: string; title: string; selftext: string; subreddit: string; permalink: string; num_comments: number; over_18: boolean } }>).map(c => c.data).filter(p => !p.over_18 && fits(p)).slice(0, 8);
    return Promise.all(posts.map(async p => {
      const c = p.num_comments ? await this.json(`https://oauth.reddit.com/comments/${p.id}?limit=60&depth=1&sort=top&raw_json=1`, { headers }).catch(() => null) : null;
      const said = ((c?.[1]?.data?.children || []) as Array<{ data: { body?: string } }>).map(x => x.data.body || '');
      return { type: 'reddit' as const, name: `r/${p.subreddit}`, title: p.title, url: `https://www.reddit.com${p.permalink}`, text: [p.selftext, ...said].join('\n').slice(0, 20000) };
    }));
  }
}
const hostOf = (u: string) => { try { return new URL(u).hostname; } catch { return ''; } };
