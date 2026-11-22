/** Viral short videos about a film, for inspiration — reading YouTube's official API answers. */

export interface ShortVideo {
  id: string;
  title: string;
  channel: string;
  channelId: string;
  publishedAt: string;
  thumb: string;
  seconds: number;
  views: number;
  likes: number | null;
  comments: number | null;
  /** views per day since it was posted — how fast it spread */
  perDay: number;
  /** a Shorts-length video (3 minutes or less) */
  short: boolean;
}

/** "PT1M5S" → 65 */
export function isoSeconds(d: string): number {
  const m = (d || '').match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return 0;
  return Number(m[1] || 0) * 86400 + Number(m[2] || 0) * 3600 + Number(m[3] || 0) * 60 + Number(m[4] || 0);
}

const num = (x: unknown) => (x == null || x === '' ? null : Number(x));

export function toVideo(v: any, now = Date.now()): ShortVideo | null {
  if (!v?.id || !v.snippet) return null;
  const seconds = isoSeconds(v.contentDetails?.duration);
  const views = Number(v.statistics?.viewCount || 0);
  const days = Math.max(1, (now - Date.parse(v.snippet.publishedAt)) / 86400_000);
  const t = v.snippet.thumbnails || {};
  return {
    id: v.id,
    title: decode(v.snippet.title || ''),
    channel: v.snippet.channelTitle || '',
    channelId: v.snippet.channelId || '',
    publishedAt: v.snippet.publishedAt,
    thumb: (t.maxres || t.high || t.medium || t.default || {}).url || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
    seconds, views,
    likes: num(v.statistics?.likeCount),
    comments: num(v.statistics?.commentCount),
    perDay: Math.round(views / days),
    short: seconds > 0 && seconds <= 180,
  };
}

const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

export type SortBy = 'views' | 'perDay' | 'recent';
export function rank(list: ShortVideo[], by: SortBy): ShortVideo[] {
  const k = by === 'perDay' ? (v: ShortVideo) => v.perDay : by === 'recent' ? (v: ShortVideo) => Date.parse(v.publishedAt) : (v: ShortVideo) => v.views;
  return [...list].sort((a, b) => k(b) - k(a));
}

/** Instagram has no public search for other people's Reels; these open Instagram (signed in, in your browser). */
export function instagramLinks(title: string, extra: string[] = []) {
  const tag = (s: string) => s.normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
  const tags = [...new Set([title, ...extra].map(tag).filter(t => t.length > 2))];
  return {
    tags: tags.map(t => ({ tag: `#${t}`, url: `https://www.instagram.com/explore/tags/${encodeURIComponent(t)}/` })),
    search: `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent([title, ...extra].join(' '))}`,
  };
}

/** A pasted Instagram link → its embed (reel / post), or null. */
export function instagramEmbed(url: string): { code: string; kind: 'reel' | 'p'; embed: string; url: string } | null {
  const m = (url || '').trim().match(/^https?:\/\/(?:www\.)?instagram\.com\/(?:[\w.]+\/)?(reels?|p|tv)\/([\w-]{5,40})/i);
  if (!m) return null;
  const kind = /^p$/i.test(m[1]) ? 'p' : 'reel';
  return { code: m[2], kind, embed: `https://www.instagram.com/${kind}/${m[2]}/embed/`, url: `https://www.instagram.com/${kind}/${m[2]}/` };
}
