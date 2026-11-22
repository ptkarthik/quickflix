import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { ShortVideo, SortBy, instagramLinks, rank, toVideo } from './inspiration.util';

const YT = 'https://www.googleapis.com/youtube/v3';
const DIR = path.join(process.cwd(), 'data', 'inspiration');
// a search costs 100 of the 10,000 free daily quota units — the same search is answered from disk for a day
const FRESH_HOURS = 24;

@Injectable()
export class InspirationService {
  private readonly logger = new Logger(InspirationService.name);

  private async yt(p: string, params: Record<string, string>) {
    const key = process.env.YT_API_KEY?.trim();
    if (!key) throw new ServiceUnavailableException('NO_KEY');
    const res = await fetch(`${YT}/${p}?${new URLSearchParams({ ...params, key })}`, { signal: AbortSignal.timeout(20000) });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const reason = j?.error?.errors?.[0]?.reason || '';
      throw new ServiceUnavailableException(reason === 'quotaExceeded' ? 'Today’s free YouTube quota is used up — it resets at midnight Pacific time. Saved searches still open.' : `YouTube: ${j?.error?.message || res.status}`);
    }
    return j;
  }

  async shorts(q: string, opts: { sort?: string; within?: string; shortsOnly?: string; refresh?: string }) {
    const query = (q || '').trim().slice(0, 120);
    if (!query) throw new BadRequestException('Search for a film first');
    const sort: SortBy = opts.sort === 'perDay' || opts.sort === 'recent' ? opts.sort : 'views';
    const within = ['month', 'year', 'any'].includes(opts.within || '') ? opts.within! : 'any';
    const shortsOnly = opts.shortsOnly !== 'false';
    const key = crypto.createHash('sha1').update(JSON.stringify([query.toLowerCase(), within, shortsOnly])).digest('hex').slice(0, 16);
    const file = path.join(DIR, `yt-${key}.json`);
    let videos: ShortVideo[] | null = null;
    let fetchedAt = '';
    try {
      const c = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!opts.refresh && Date.now() - Date.parse(c.fetchedAt) < FRESH_HOURS * 3600_000) { videos = c.videos; fetchedAt = c.fetchedAt; }
    } catch { /* not saved yet */ }

    if (!videos) {
      const after = within === 'month' ? new Date(Date.now() - 31 * 86400_000) : within === 'year' ? new Date(Date.now() - 366 * 86400_000) : null;
      const s = await this.yt('search', {
        part: 'id', type: 'video', maxResults: '40', order: 'viewCount', safeSearch: 'moderate',
        q: shortsOnly ? `${query} #shorts` : query,
        ...(shortsOnly ? { videoDuration: 'short' } : {}),
        ...(after ? { publishedAfter: after.toISOString() } : {}),
      });
      const ids = ((s.items || []) as any[]).map(i => i.id?.videoId).filter(Boolean);
      if (ids.length) {
        const v = await this.yt('videos', { part: 'snippet,statistics,contentDetails', id: ids.join(','), maxResults: '50' });
        videos = ((v.items || []) as any[]).map(x => toVideo(x)).filter((x): x is ShortVideo => !!x).filter(x => !shortsOnly || x.short);
      } else videos = [];
      fetchedAt = new Date().toISOString();
      try { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(file, JSON.stringify({ fetchedAt, query, videos })); } catch (e) { this.logger.warn(`[Inspiration] cache: ${(e as Error).message}`); }
    }
    return { query, fetchedAt, videos: rank(videos, sort) };
  }

  links(title: string, extra: string) {
    return instagramLinks((title || '').slice(0, 120), (extra || '').split(',').map(x => x.trim()).filter(Boolean).slice(0, 4));
  }
}
