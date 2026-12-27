import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import * as cheerio from 'cheerio';
import { PrismaService } from '../prisma/prisma.service';
import { OttService } from '../ott/ott.service';
import { OFFICIAL_CHANNELS, OfficialYoutubeCollector, videoMatchesTitle, videoSegments } from '../ott/official-youtube.collector';
import { detectDate, makeDedupeKey, normalizePlatform } from '../ott/ott-text.util';
import { Facts, Item, Listing, Page, Result, about, istDay, judge, listingsOf, readPage } from './check.util';

const BROWSER = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', Accept: 'text/html,application/xml,application/json', 'Accept-Language': 'en-IN,en;q=0.9' };
const HOSTS: Array<[RegExp, string]> = [[/^https:\/\/(?:www\.)?netflix\.com\//, 'Netflix'], [/^https:\/\/(?:www\.|app\.)?primevideo\.com\//, 'Prime Video'], [/^https:\/\/(?:www\.)?aha\.video\//, 'Aha']];
/** The platform's own TV network also announces its films. Only searched for a known title: these channels post serials all day. */
const SISTERS = [{ id: 'UCbrfwFuwMVRtxUTtEYJUKKg', handle: 'Zee Keralam', platform: 'ZEE5' }];
/** raise it when the rules change: answers given by older rules then no longer count */
const RULES = 3;
export type Checked = Result & { rules?: number; checkedAt: string; links: Array<{ label: string; url: string }>; reviews: Item[]; people: Item[] };

/** One click = everything read live, nothing from the app's stored copies except what the card says. */
@Injectable()
export class CheckService {
  private readonly logger = new Logger(CheckService.name);
  private readonly running = new Map<string, Promise<Checked>>();
  /** a channel's newest videos, shared by the titles checked together */
  private readonly channel = new Map<string, { at: number; list: Promise<any> }>();
  /** titles whose announcement was searched for lately (a search costs a lot of the free daily YouTube allowance) */
  private readonly searched = new Map<string, number>();
  constructor(private readonly prisma: PrismaService, private readonly ott: OttService, private readonly videos: OfficialYoutubeCollector) {}

  async all(domain: string): Promise<Record<string, Checked>> {
    const rows = await this.prisma.titleCheck.findMany({ where: { domain: this.domain(domain) } });
    return Object.fromEntries(rows.map(r => [r.refId, JSON.parse(r.result) as Checked] as const).filter(([, c]) => c.rules === RULES));
  }

  run(domainIn: string, id: string): Promise<Checked> {
    const domain = this.domain(domainIn);
    const key = `${domain}:${id}`;
    const now = this.running.get(key);
    if (now) return now;
    const p = this.check(domain, id).finally(() => this.running.delete(key));
    this.running.set(key, p);
    return p;
  }

  /** The platform's (cinema: the makers') own word for the card's date, or null. */
  private official(row: any): string | null {
    if (!row.releaseDate || row.trust === 'CONFLICT') return null;
    const said = row.evidence.filter((x: any) => x.sourceType === 'OFFICIAL_YOUTUBE' && x.claimedDate).sort((a: any, b: any) => +new Date(b.observedAt) - +new Date(a.observedAt));
    const e = said.find((x: any) => x.claimedDate === row.releaseDate);
    return e ? `Announced by ${e.sourceName}, its own channel: ${new Date(`${row.releaseDate}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}.` : null;
  }

  private domain(d: string): 'ott' | 'cinema' {
    if (d !== 'ott' && d !== 'cinema') throw new BadRequestException('Only OTT and Cinema titles can be checked');
    return d;
  }

  private async check(domain: 'ott' | 'cinema', id: string): Promise<Checked> {
    let row: any = domain === 'ott'
      ? await this.prisma.ottRelease.findUnique({ where: { id }, include: { evidence: true } })
      : await this.prisma.cinemaRelease.findUnique({ where: { id }, include: { evidence: true } });
    if (!row) throw new NotFoundException('Title not found');
    const now = new Date().toISOString();
    const today = istDay(now);
    const title: string = row.title;
    const kind = domain === 'ott' && row.contentType === 'tv' ? 'tv' : 'movie';
    const platform: string | null = domain === 'ott' ? row.platform : null;

    const people = await this.people(row.tmdbId, kind);
    const hints = [...people, ...(platform ? [platform] : []), ...(domain === 'ott' ? ['OTT'] : ['box office'])];
    const mine = (i: Item) => about(i.text, plain, hints);
    const plain = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/"/g, ''); // news writes Mahakali, not Mahakāli
    const q = `"${plain}"`;
    const [listings, about1, about2, reviewNews, official] = await Promise.all([
      this.listings(title, row.tmdbId, kind, row.seasonNumber),
      this.news(`${q} ${domain === 'ott' ? `(OTT OR streaming${platform ? ` OR "${platform}"` : ''})` : '(release OR "box office" OR theatres OR cinemas)'} when:10d`),
      this.news(`${q} (postponed OR delayed OR "new date" OR "release date" OR deferred) when:14d`),
      this.news(`${q} review when:30d`),
      domain === 'ott' && platform ? this.officialVideos(platform, title, row.releaseDate && !this.official(row) && Math.abs(Date.parse(row.releaseDate) - Date.parse(today)) <= 14 * 86400000) : Promise.resolve([] as Array<Item & { description: string; id: string }>),
    ]);
    // the platform's announcement goes on the card as proof (it may also bring the date itself)
    if (official.length && !this.official(row)) {
      const said = official.map(v => this.videos.parse({ platform: platform!, handle: v.source.match(/\((.+)\)$/)?.[1] || platform! }, v.text, v.description, v.url!, new Date(v.at)))
        .filter(v => v.isReleaseAnnouncement && v.claimedDate);
      if (said.length) { await this.ott.addOfficial(id, said); row = await this.prisma.ottRelease.findUnique({ where: { id }, include: { evidence: true } }); }
    }
    const news = about1 && about2 ? this.unique([...about1, ...about2]).filter(mine) : null;

    // the platform's own page: from the listing, else the link in its own video's description
    const urls = new Map<string, string>();
    for (const l of listings || []) if (l.url && l.how !== 'cinema') urls.set(l.platform, l.url);
    for (const v of official) for (const u of v.description.match(/https:\/\/www\.netflix\.com\/(?:\w+\/)?title\/\d+/g) || []) if (!urls.has('Netflix')) urls.set('Netflix', u);
    const pages = domain === 'ott' ? (await Promise.all([...urls].map(([p, u]) => this.page(p, u, title)))).filter((p): p is Page => !!p) : [];

    const ids = [...official.map(v => v.id), ...row.evidence.filter((e: any) => e.sourceType === 'OFFICIAL_YOUTUBE').map((e: any) => (e.sourceUrl || '').match(/(?:v=|shorts\/)([\w-]{11})/)?.[1])].filter(Boolean) as string[];
    const comments = (await Promise.all([...new Set(ids)].slice(0, 3).map(v => this.comments(v)))).flat().sort((a, b) => b.at.localeCompare(a.at));

    const saidAt = official.filter(v => row.releaseDate && detectDate(`${v.text} ${v.description.split('\n').slice(0, 3).join(' ')}`, new Date(v.at)) === row.releaseDate).map(v => v.at).sort().pop() || null;
    const facts: Facts = {
      domain, title: plain, today, now, platform, date: row.releaseDate || null, laterSeason: (row.seasonNumber ?? 1) > 1 || (kind === 'tv' && /\b(?:season|s) ?0?[2-9]\b/i.test(title)),
      dub: domain === 'ott' ? row.dubLanguage || null : null, listings, pages, dateBacked: this.official(row), saidAt, agreed: row.trust === 'CORROBORATED' ? row.trustReason : null, news, official, comments,
    };
    const res = judge(facts);
    const enc = encodeURIComponent;
    const checked: Checked = {
      ...res, rules: RULES, checkedAt: now,
      reviews: this.unique(reviewNews || []).filter(i => mine(i) && /review|verdict|rating/i.test(i.text)).slice(0, 5),
      people: comments.filter(c => c.text.length > 12).slice(0, 5),
      links: [
        ...[...urls].map(([p, u]) => ({ label: `Open on ${p}`, url: u })),
        ...(listings || []).filter(l => l.how === 'cinema' && l.url).slice(0, 2).map(l => ({ label: l.platform, url: l.url! })),
        { label: 'Google', url: `https://www.google.com/search?q=${enc(`${title} ${domain === 'ott' ? `${platform || 'OTT'} streaming` : 'movie release today'}`)}` },
        { label: 'News', url: `https://news.google.com/search?q=${enc(q)}&hl=en-IN&gl=IN&ceid=IN:en` },
        { label: 'YouTube reviews', url: `https://www.youtube.com/results?search_query=${enc(`${title} review`)}&sp=CAI%253D` },
        { label: 'X (Twitter)', url: `https://x.com/search?q=${enc(q)}&f=live` },
        { label: 'Reddit', url: `https://www.reddit.com/search/?q=${enc(q)}&sort=new` },
      ],
    };
    const result = JSON.stringify(checked);
    await this.prisma.titleCheck.upsert({ where: { domain_refId: { domain, refId: id } }, create: { domain, refId: id, result }, update: { result } });
    this.logger.log(`[Check] ${title}: ${res.verdict}`);
    return checked;
  }

  // ───────── live sources (each one fails quietly to "couldn't be read") ─────────

  private async text(url: string, init: RequestInit = {}, tries = 3): Promise<string | null> {
    for (let n = 0; n < tries; n++) {
      try {
        const r = await fetch(url, { ...init, headers: { ...BROWSER, ...(init.headers as Record<string, string>) }, signal: AbortSignal.timeout(12000) });
        if (r.ok) return await r.text();
        if (r.status < 500 && r.status !== 429) return null;
      } catch { /* once more */ }
      await new Promise(r => setTimeout(r, 500 * (n + 1)));
    }
    return null;
  }
  private async json(url: string, init: RequestInit = {}): Promise<any> {
    const t = await this.text(url, init);
    try { return t ? JSON.parse(t) : null; } catch { return null; }
  }

  private async people(tmdbId: number | null, kind: string): Promise<string[]> {
    if (!tmdbId || !process.env.TMDB_API_KEY) return [];
    const c = await this.json(`https://api.themoviedb.org/3/${kind}/${tmdbId}/credits?api_key=${process.env.TMDB_API_KEY}`);
    return [...(c?.cast || []).slice(0, 4).map((x: any) => x.name), ...(c?.crew || []).filter((x: any) => x.job === 'Director').map((x: any) => x.name)];
  }

  /** What JustWatch lists for India at this moment (the same data TMDB copies later). */
  private async listings(title: string, tmdbId: number | null, kind: string, season?: number | null): Promise<Listing[] | null> {
    const offer = 'offers(country:IN,platform:WEB){monetizationType standardWebURL dateCreated audioLanguages package{clearName}}';
    const query = `query($q:String!){popularTitles(country:IN,first:8,filter:{searchQuery:$q}){edges{node{objectType content(country:IN,language:"en"){title originalReleaseYear externalIds{tmdbId}} ${offer} ... on Show{seasons{content(country:IN,language:"en"){seasonNumber} ${offer}}}}}}}`;
    const j = await this.json('https://apis.justwatch.com/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables: { q: title } }) });
    const edges = j?.data?.popularTitles?.edges;
    if (!Array.isArray(edges)) return null;
    const nodes = edges.map((e: any) => e.node).filter((n: any) => (n.objectType === 'SHOW') === (kind === 'tv'));
    const year = new Date().getFullYear();
    const n = tmdbId
      ? nodes.find((x: any) => String(x.content?.externalIds?.tmdbId) === String(tmdbId))
      : nodes.find((x: any) => makeDedupeKey(x.content?.title || '') === makeDedupeKey(title) && x.content?.originalReleaseYear >= year - 1);
    if (!n) return [];
    if (season && season > 1) return listingsOf((n.seasons || []).find((s: any) => s.content?.seasonNumber === season)?.offers || []);
    return listingsOf(n.offers || []);
  }

  private async news(q: string): Promise<Item[] | null> {
    const xml = await this.text(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-IN&gl=IN&ceid=IN:en`);
    if (xml === null) return null;
    const $ = cheerio.load(xml, { xmlMode: true });
    return $('item').toArray().slice(0, 40).map(el => {
      const source = $(el).find('source').first().text().trim() || 'News';
      const t = $(el).find('title').first().text().trim();
      const at = new Date($(el).find('pubDate').first().text());
      return { source, text: t.endsWith(` - ${source}`) ? t.slice(0, -(source.length + 3)) : t, url: $(el).find('link').first().text().trim() || null, at: isNaN(at.getTime()) ? new Date(0).toISOString() : at.toISOString() };
    });
  }

  /** The platform's own newest videos about this title. */
  private async officialVideos(platform: string, title: string, search: boolean): Promise<Array<Item & { description: string; id: string }>> {
    const key = process.env.YT_API_KEY?.trim();
    if (!key) return [];
    const lists = await Promise.all(OFFICIAL_CHANNELS.filter(c => c.platform === platform).slice(0, 6).map(async c => {
      let hit = this.channel.get(c.id);
      if (!hit || Date.now() - hit.at > 5 * 60_000) {
        hit = { at: Date.now(), list: this.json(`https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=UU${c.id.slice(2)}&key=${key}`) };
        this.channel.set(c.id, hit);
      }
      const j = await hit.list;
      if (!j) this.channel.delete(c.id);
      return (j?.items || []).map((i: any) => i.snippet).filter((s: any) => s && videoMatchesTitle(videoSegments(s.title, new Date(s.publishedAt)), title))
        .map((s: any) => ({ source: `${platform} (${c.handle})`, text: s.title, url: `https://www.youtube.com/watch?v=${s.resourceId?.videoId}`, at: s.publishedAt, description: s.description || '', id: s.resourceId?.videoId }));
    }));
    const found = lists.flat();
    if (found.length || !search || Date.now() - (this.searched.get(`${platform}|${title}`) || 0) < 12 * 3600_000) return found;
    // older than the channel's newest 50 videos: look for it, and keep only videos of the platform's own channels
    this.searched.set(`${platform}|${title}`, Date.now());
    const own = new Map([...OFFICIAL_CHANNELS, ...SISTERS].filter(c => c.platform === platform).map(c => [c.id, c.handle]));
    if (!own.size) return [];
    const j = await this.json(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=25&regionCode=IN&q=${encodeURIComponent(`${title} ${platform}`)}&key=${key}`);
    const ids = (j?.items || []).filter((i: any) => own.has(i.snippet?.channelId)).map((i: any) => i.id?.videoId).filter(Boolean);
    if (!ids.length) return [];
    const full = await this.json(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${ids.join(',')}&key=${key}`);
    return (full?.items || []).filter((v: any) => videoMatchesTitle(videoSegments(v.snippet.title, new Date(v.snippet.publishedAt)), title))
      .map((v: any) => ({ source: `${platform} (${own.get(v.snippet.channelId)})`, text: v.snippet.title, url: `https://www.youtube.com/watch?v=${v.id}`, at: v.snippet.publishedAt, description: v.snippet.description || '', id: v.id }));
  }

  private async comments(videoId: string): Promise<Item[]> {
    const key = process.env.YT_API_KEY?.trim();
    if (!key) return [];
    const j = await this.json(`https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&order=time&maxResults=60&textFormat=plainText&videoId=${videoId}&key=${key}`);
    return (j?.items || []).map((x: any) => x.snippet?.topLevelComment?.snippet).filter(Boolean)
      .map((c: any) => ({ source: 'YouTube comment', text: String(c.textDisplay).replace(/\s+/g, ' ').slice(0, 200), url: `https://www.youtube.com/watch?v=${videoId}`, at: c.publishedAt }));
  }

  private async page(platform: string, url: string, title: string): Promise<Page | null> {
    // only the platforms' own sites are opened
    if (HOSTS.find(([re]) => re.test(url))?.[1] !== normalizePlatform(platform)) return null;
    const u = platform === 'Netflix' ? url.replace(/netflix\.com\/(?:\w+\/)?title/, 'netflix.com/in/title') : url;
    const html = await this.text(u, {}, 2);
    if (!html) return { platform, url: u, playable: null, from: null, says: `${platform}'s page could not be opened just now` };
    // the page must be this title's own (a video can link another one)
    const name = platform === 'Netflix' ? html.match(/"@type":"(?:Movie|TVSeries)"[^{}]*?"name":"([^"]+)"/)?.[1] : undefined;
    if (name) { const [a, b] = [makeDedupeKey(name), makeDedupeKey(title)]; if (!a.includes(b) && !b.includes(a)) return null; }
    return readPage(platform, u, html);
  }

  private unique(items: Item[]): Item[] {
    const seen = new Set<string>();
    return items.filter(i => { const k = `${i.source}|${i.text}`; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => b.at.localeCompare(a.at));
  }
}
