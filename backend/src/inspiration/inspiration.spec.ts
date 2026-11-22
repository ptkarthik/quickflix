import { instagramEmbed, instagramLinks, isoSeconds, rank, toVideo } from './inspiration.util';

describe('Viral reels (inspiration)', () => {
  it('reads YouTube durations', () => {
    expect(isoSeconds('PT59S')).toBe(59);
    expect(isoSeconds('PT1M5S')).toBe(65);
    expect(isoSeconds('PT1H2M')).toBe(3720);
  });

  it('turns an API item into a card with views per day', () => {
    const now = Date.parse('2026-11-19T00:00:00Z');
    const v = toVideo({ id: 'abc', snippet: { title: 'Luca Brasi &amp; the fish', channelTitle: 'Film Edits', channelId: 'c', publishedAt: '2026-11-09T00:00:00Z', thumbnails: { high: { url: 'h.jpg' } } }, statistics: { viewCount: '1000000', likeCount: '5000' }, contentDetails: { duration: 'PT45S' } }, now)!;
    expect(v.title).toBe('Luca Brasi & the fish');
    expect(v.perDay).toBe(100000);
    expect(v.short).toBe(true);
    expect(v.comments).toBeNull();
  });

  it('ranks by views, by speed, by date', () => {
    const a = { id: 'a', views: 10, perDay: 5, publishedAt: '2020-01-01' } as any;
    const b = { id: 'b', views: 5, perDay: 50, publishedAt: '2026-01-01' } as any;
    expect(rank([b, a], 'views')[0].id).toBe('a');
    expect(rank([a, b], 'perDay')[0].id).toBe('b');
    expect(rank([a, b], 'recent')[0].id).toBe('b');
  });

  it('makes Instagram hashtag links', () => {
    const l = instagramLinks('The Godfather', ['Luca Brasi']);
    expect(l.tags.map(t => t.tag)).toEqual(['#thegodfather', '#lucabrasi']);
    expect(l.tags[0].url).toBe('https://www.instagram.com/explore/tags/thegodfather/');
  });

  it('turns a pasted reel link into its embed', () => {
    expect(instagramEmbed('https://www.instagram.com/reel/C7xYz12AbCd/?igsh=abc')).toEqual({ code: 'C7xYz12AbCd', kind: 'reel', embed: 'https://www.instagram.com/reel/C7xYz12AbCd/embed/', url: 'https://www.instagram.com/reel/C7xYz12AbCd/' });
    expect(instagramEmbed('https://instagram.com/someone/p/ABCDEF123/')?.kind).toBe('p');
    expect(instagramEmbed('https://youtube.com/shorts/x')).toBeNull();
  });
});
