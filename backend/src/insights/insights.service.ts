import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CriticsService } from '../extras/critics.service';
import { parseBingNews } from '../extras/critics.util';
import { aboutTitle } from '../extras/talking-points.service';
import { MoodsService } from '../moods/moods.service';
import { Voice, levelOf } from '../moods/moods.util';
import { OttAiService } from '../ott/ott-ai.service';
import { PrismaService } from '../prisma/prisma.service';
import { TopSourcesService } from '../toplists/sources.service';
import { INSIGHT_PROMPT, Insight, InsightFilm, PARTS, articleText, balanced, isWhole, judging, merged, plainInsight, readInsight, usefulComment } from './insights.util';

const DIR = path.join(process.cwd(), 'data', 'insights');
const DAY = 86400000;
/** YouTube gives 10,000 free points a day and a search costs 100: shared with the top lists and the Reel ideas */
const YT_PER_DAY = 30;
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36', 'Accept-Language': 'en-IN,en;q=0.9' };

export interface SavedInsight extends Insight {
  at: number; ai: boolean; title: string; /** how well people took it (from its ratings) */ level: 'loved' | 'liked' | 'mixed' | null;
  /** how much was read (shown in the app, never on a slide) */ critics: number; viewers: number;
  /** these sources gave nothing, or didn't answer */ missing: string[]; late?: boolean;
}
export interface InsightAsk { title?: unknown; year?: unknown; kind?: unknown; tmdbId?: unknown; language?: unknown; genres?: unknown; overview?: unknown; again?: unknown; saved?: unknown }
interface Ref { title: string; year: number | null; kind: 'movie' | 'tv'; tmdbId?: number; language: string | null; genres: string; overview: string }
/** one slow source never holds up the others */
const SOURCE_MS = 30000;
/** all AIs together; after that the best answer so far, or the app's own lines */
const AI_MS = 80000;
const inTime = <T>(p: Promise<T>, ms: number): Promise<T> => { let t: NodeJS.Timeout; return Promise.race([p, new Promise<never>((_, no) => { t = setTimeout(() => no(new Error('no answer in time')), ms); })]).finally(() => clearTimeout(t)); };
const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

/** Reads critics and viewers about one film or series and says what they think, for its slides. Kept per title. */
@Injectable()
export class InsightsService {
  private readonly logger = new Logger(InsightsService.name);
  private running = new Map<string, Promise<SavedInsight | null>>();
  /** two titles at a time: the sources and the free AIs limit how often they may be asked */
  private slots = 2; private queue: Array<() => void> = [];

  constructor(private readonly moods: MoodsService, private readonly critics: CriticsService, private readonly ai: OttAiService, private readonly prisma: PrismaService, private readonly top: TopSourcesService) {}

  /** optional keys that bring more reviews in (all free) */
  sources() {
    const has = (k: string) => !!process.env[k]?.trim();
    return { youtube: has('YT_API_KEY'), guardian: has('GUARDIAN_API_KEY'), trakt: has('TRAKT_CLIENT_ID'), reddit: has('REDDIT_CLIENT_ID') && has('REDDIT_CLIENT_SECRET') };
  }
  private refOf(b: InsightAsk): Ref {
    const title = str(b?.title, 160); const id = Number(b?.tmdbId);
    if (!title) throw new BadRequestException('Which title?');
    return { title, year: Number(b.year) || null, kind: b.kind === 'tv' ? 'tv' : 'movie', ...(Number.isInteger(id) && id > 0 ? { tmdbId: id } : {}), language: str(b.language, 8) || null, genres: str(b.genres, 160), overview: str(b.overview, 900) };
  }
  private keyOf = (r: Ref) => (r.tmdbId ? `${r.kind}-${r.tmdbId}` : `${r.kind}-${r.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 60)}-${r.year || ''}`);
  private read(key: string): SavedInsight | null { try { return JSON.parse(fs.readFileSync(path.join(DIR, `${key}.json`), 'utf8')) as SavedInsight; } catch { return null; } }
  private write(key: string, s: SavedInsight) { fs.mkdirSync(DIR, { recursive: true }); const f = path.join(DIR, `${key}.json`); fs.writeFileSync(`${f}.tmp`, JSON.stringify(s)); fs.renameSync(`${f}.tmp`, f); }

  /** `saved`: only what is there; `again`: read again and add new lines */
  async get(b: InsightAsk): Promise<{ insight: SavedInsight | null; message?: string }> {
    const r = this.refOf(b); const key = this.keyOf(r); const old = this.read(key);
    if (b.saved) return { insight: old };
    // new titles gather reviews for weeks; without AI it's tried again after an hour
    const young = !!r.year && r.year >= new Date().getFullYear() - 1;
    if (old && !b.again && Date.now() - old.at < (!old.ai ? 1 / 24 : old.late ? 1 : old.critics + old.viewers < 12 && young ? 2 : young ? 10 : 90) * DAY) return { insight: old };
    let p = this.running.get(key);
    if (!p) { p = this.slot(() => this.build(r, key, old)).finally(() => this.running.delete(key)); this.running.set(key, p); }
    const insight = await p;
    return { insight, ...(!insight ? { message: 'Too few reviews of this title were found to say what people think.' } : !insight.ai ? { message: 'The AI is busy, so these are the app’s own lines, counted from the reviews. Press “Read again” later for sharper ones.' } : {}) };
  }
  private async slot<T>(go: () => Promise<T>): Promise<T> {
    if (this.slots > 0) this.slots--; else await new Promise<void>(r => this.queue.push(r));
    try { return await go(); } finally { const next = this.queue.shift(); if (next) next(); else this.slots++; }
  }

  private async build(r: Ref, key: string, old: SavedInsight | null): Promise<SavedInsight | null> {
    const t0 = Date.now(); const missing: string[] = []; const on = this.sources();
    const row = r.tmdbId ? await this.prisma.worldTitle.findUnique({ where: { kind_tmdbId: { kind: r.kind, tmdbId: r.tmdbId } }, select: { overview: true, genres: true, imdbRating: true, imdbVotes: true, language: true } }).catch(() => null) : null;
    const j = r.tmdbId ? await this.json(`https://api.themoviedb.org/3/${r.kind}/${r.tmdbId}?${new URLSearchParams({ api_key: process.env.TMDB_API_KEY || '', append_to_response: r.kind === 'tv' ? 'aggregate_credits' : 'credits' })}`).catch(() => null) : null;
    const cast = ((j?.aggregate_credits || j?.credits)?.cast || []).slice(0, 8) as Array<{ name: string; character?: string; roles?: Array<{ character: string }> }>;
    const film: InsightFilm = {
      title: r.title, year: r.year, kind: r.kind, genres: r.genres || row?.genres || '', overview: r.overview || row?.overview || '',
      people: cast.map(c => [c.name, (c.character || c.roles?.[0]?.character || '').split(' / ')[0]].filter(Boolean).join(' as ')),
      makers: (r.kind === 'tv' ? (j?.created_by || []) : (j?.credits?.crew || []).filter((c: { job: string }) => c.job === 'Director')).slice(0, 3).map((c: { name: string }) => c.name),
    };
    const names = [...cast.slice(0, 4).map(c => c.name), ...film.makers];
    const part = async (name: string, go: () => Promise<Voice[]>, ms = SOURCE_MS) => { try { const v = await inTime(go(), ms); if (!v.length) missing.push(name); return v; } catch (e) { missing.push(name); if (ms === SOURCE_MS) late = true; this.logger.warn(`[Insights] ${name}: ${(e as Error).message}`); return []; } };
    const ask = { title: r.title, year: r.year, kind: r.kind, tmdbId: r.tmdbId, language: r.language || row?.language || null };
    let late = false; // (a main source that didn't answer: read again tomorrow)
    const got = await Promise.all([
      part('Wikipedia and TMDB', async () => (await this.moods.voicesOf([ask]))[0] || []),
      part('Reviews in other languages', async () => (await this.moods.abroad([ask]))[0] || [], 15000),
      part('Newspapers and film sites', () => this.papers(ask, key)),
      on.youtube ? part('YouTube', () => this.youtube(r, names)) : [],
      on.guardian ? part('The Guardian', () => this.guardian(r)) : [],
      on.trakt && r.tmdbId ? part('Trakt', () => this.trakt(r)) : [],
      on.reddit ? part('Reddit', () => this.reddit(r)) : [],
    ]);
    const seen = new Set<string>();
    // the full review of a paper is worth more than its headline: longest text per outlet
    const voices = got.flat().sort((a, b) => Number(b.critic) - Number(a.critic) || b.text.length - a.text.length).filter(v => { const k = v.critic ? v.who.toLowerCase().replace(/^the\s+/, '') : v.text.slice(0, 60).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
    const read = balanced(voices);
    if (read.length < 3) { this.logger.log(`[Insights] "${r.title}": only ${read.length} comments found`); return old; }
    const made = await this.say(film, read, old && old.ai ? PARTS.flatMap(p => old[p]) : []);
    const plain = made ? null : plainInsight(film, read);
    if (!made && (old?.ai || !plain)) return old; // lines the AI wrote earlier are better than the plain ones
    const s: SavedInsight = { ...merged((made || plain)!, old?.ai ? old : null), at: Date.now(), ai: !!made, title: r.title, level: levelOf(r.kind, ask.language, row?.imdbRating ?? null, row?.imdbVotes ?? 0), critics: voices.filter(v => v.critic).length, viewers: voices.filter(v => !v.critic).length, missing, ...(late ? { late } : {}) };
    this.write(key, s);
    this.logger.log(`[Insights] "${r.title}": ${s.critics} critics, ${s.viewers} viewers read in ${Math.round((Date.now() - t0) / 1000)} s${made ? '' : ' (without AI)'}`);
    return s;
  }
  private async say(f: InsightFilm, voices: Voice[], before: string[]): Promise<Insight | null> {
    const parse = (t: string) => readInsight(JSON.parse(t.replace(/^```(?:json)?\s*|\s*```$/g, '')), voices, f, before);
    // an answer with parts missing is only used when no AI does better
    const t0 = Date.now(); let best: Insight | null = null; const size = (i: Insight) => PARTS.reduce((n, p) => n + Math.min(i[p].length, 3), 0);
    const accept = (t: string) => { try { const i = parse(t); if (i && (!best || size(i) > size(best))) best = i; return !!i && (!!before.length || isWhole(i) || size(i) >= 13 || Date.now() - t0 > 25000); } catch { return false; } };
    try {
      const { text, model } = await inTime(this.ai.generateParts([{ text: INSIGHT_PROMPT(f, voices, before) }], { json: true, maxTokens: 14000, temperature: 0.7, timeoutMs: 40000, prefer: ['gemini-3.5-flash', 'gemini-3-flash-preview'], accept }), AI_MS);
      this.logger.log(`[Insights] "${f.title}": written by ${model}`);
      return parse(text);
    } catch (e) {
      if (best) return best; this.logger.warn(`[Insights] AI unavailable (${(e as Error).message.slice(0, 160)})`); return null; }
  }

  // ───────────────────────── the sources ─────────────────────────
  private async json(url: string, headers: Record<string, string> = {}): Promise<any> {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`answered ${res.status}`);
    return res.json();
  }
  private async page(url: string): Promise<string> {
    const res = await fetch(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(12000) }).catch(() => null);
    if (!res?.ok || !/html/.test(res.headers.get('content-type') || '')) return '';
    const html = await res.text().catch(() => '');
    return html.length > 3_000_000 ? '' : html;
  }
  /** the reviews themselves, not only their headlines */
  private async papers(t: { title: string; year: number | null; kind: 'movie' | 'tv'; language: string | null }, key: string): Promise<Voice[]> {
    const c = await this.critics.get('lines', key, { title: t.title, year: t.year, kind: t.kind, language: t.language, wikiTitle: null }, false).catch(() => null);
    const list = (c?.reviews || []).map(r => ({ who: r.outlet, url: r.url, short: [r.oneLiner, r.headline].filter(Boolean).join('. ') }));
    // older titles: what the news search still has about them
    if (list.length < 5) {
      const res = await fetch(`https://www.bing.com/news/search?format=rss&count=30&q=${encodeURIComponent(`"${t.title}" ${t.year || ''} ${t.kind === 'tv' ? 'series' : 'film'} review`)}`, { headers: UA, signal: AbortSignal.timeout(12000) }).catch(() => null);
      for (const n of res?.ok ? parseBingNews(await res.text()) : []) if (/\breview|revisit|years later|why .* (?:works|holds)/i.test(n.headline) && aboutTitle(n.headline, t.title, t.year, []) && !list.some(x => x.who === n.outlet)) list.push({ who: n.outlet, url: n.url, short: n.headline });
    }
    const out: Voice[] = [];
    for (let i = 0; i < Math.min(list.length, 12); i += 6) out.push(...await Promise.all(list.slice(i, i + 6).map(async x => {
      const body = x.url && !/wikipedia\.org|(^|\.)(msn|youtube|facebook|instagram|x|twitter)\.com/i.test(new URL(x.url).hostname) ? judging(articleText(await this.page(x.url))) : '';
      return { who: x.who, critic: true, text: body.length > x.short.length ? body : x.short };
    })));
    return out.filter(v => v.text.length > 25);
  }
  /** what viewers write below review videos (only the words are kept, no names) */
  private async youtube(r: Ref, names: string[]): Promise<Voice[]> {
    const key = process.env.YT_API_KEY!.trim(); const today = new Date().toISOString().slice(0, 10); const file = path.join(DIR, '_youtube.json');
    let n = 0; try { const u = JSON.parse(fs.readFileSync(file, 'utf8')) as { day: string; n: number }; if (u.day === today) n = u.n; } catch { /* first today */ }
    if (n >= YT_PER_DAY) throw new Error('today’s free searches are used up');
    fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(file, JSON.stringify({ day: today, n: n + 1 }));
    const j = await this.json(`https://www.googleapis.com/youtube/v3/search?${new URLSearchParams({ part: 'snippet', type: 'video', maxResults: '25', q: `${r.title} ${r.year || ''} ${r.kind === 'tv' ? 'series' : 'movie'} review`, key })}`);
    const vids = ((j.items || []) as Array<{ id: { videoId?: string }; snippet: { title: string } }>).filter(v => v.id?.videoId && /review|verdict|reaction|explained|worth|public talk|opinion|விமர்சனம்/i.test(v.snippet.title) && aboutTitle(v.snippet.title, r.title, r.year, names)).slice(0, 6);
    const got = await Promise.all(vids.map(v => this.json(`https://www.googleapis.com/youtube/v3/commentThreads?${new URLSearchParams({ part: 'snippet', videoId: v.id.videoId!, maxResults: '100', order: 'relevance', textFormat: 'plainText', key })}`).catch(() => null)));
    // the same number from each video, so one channel's fans don't decide
    const each = got.map(c => ((c?.items || []) as Array<{ snippet: { topLevelComment: { snippet: { textDisplay: string } } } }>).map(x => x.snippet.topLevelComment.snippet.textDisplay.replace(/\s+/g, ' ')).filter(usefulComment).slice(0, 14));
    return Array.from({ length: 14 }, (_, i) => each.flatMap(e => e[i] || [])).flat().map(text => ({ who: 'viewer', critic: false, text }));
  }
  private async guardian(r: Ref): Promise<Voice[]> {
    const j = await this.json(`https://content.guardianapis.com/search?${new URLSearchParams({ q: `"${r.title}"`, tag: 'tone/reviews', section: r.kind === 'tv' ? 'tv-and-radio' : 'film', 'show-fields': 'bodyText', 'page-size': '10', 'api-key': process.env.GUARDIAN_API_KEY!.trim() })}`);
    return ((j.response?.results || []) as Array<{ webTitle: string; fields?: { bodyText?: string } }>).filter(x => aboutTitle(x.webTitle, r.title, r.year, [])).slice(0, 2).map((x, i) => ({ who: `The Guardian${i ? ` ${i + 1}` : ''}`, critic: true, text: judging(x.fields?.bodyText || '') })).filter(v => v.text);
  }
  private async trakt(r: Ref): Promise<Voice[]> {
    const h = { 'Content-Type': 'application/json', 'trakt-api-version': '2', 'trakt-api-key': process.env.TRAKT_CLIENT_ID!.trim() }; const what = r.kind === 'tv' ? 'show' : 'movie';
    const slug = ((await this.json(`https://api.trakt.tv/search/tmdb/${r.tmdbId}?type=${what}`, h)) as Array<Record<string, { ids?: { slug?: string } }>>)[0]?.[what]?.ids?.slug;
    if (!slug) return [];
    const j = (await this.json(`https://api.trakt.tv/${what}s/${slug}/comments/likes?limit=60`, h)) as Array<{ comment: string; spoiler: boolean }>;
    return j.filter(c => !c.spoiler && usefulComment(c.comment.slice(0, 900))).slice(0, 25).map(c => ({ who: 'viewer', critic: false, text: c.comment.slice(0, 900) }));
  }
  private async reddit(r: Ref): Promise<Voice[]> {
    const posts = await this.top.reddit(`"${r.title}" ${r.kind === 'tv' ? 'series' : 'movie'} review OR discussion`, p => aboutTitle(p.title, r.title, r.year, []));
    return posts.flatMap(p => p.text.split('\n')).filter(usefulComment).slice(0, 40).map(text => ({ who: 'viewer', critic: false, text }));
  }
}
