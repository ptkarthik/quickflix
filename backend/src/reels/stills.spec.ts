import { aboutFilm, dedupeHashes, webQueries, dhash, hamming, pictureNeeds, publicImageUrl, readChecks, readPicks } from './stills.util';

describe('Film pictures for the smart edit', () => {
  it('fingerprints pictures and drops look-alikes, keeping the first', () => {
    const grad = Buffer.from(Array.from({ length: 72 }, (_, i) => (i % 9) * 20));
    const grad2 = Buffer.from(Array.from({ length: 72 }, (_, i) => (i % 9) * 20 + 3));
    const other = Buffer.from(Array.from({ length: 72 }, (_, i) => 200 - (i % 9) * 20));
    const [a, b, c] = [dhash(grad), dhash(grad2), dhash(other)];
    expect(hamming(a, b)).toBe(0);
    expect(hamming(a, c)).toBeGreaterThan(30);
    expect(dedupeHashes([a, b, c, a])).toEqual([0, 2]);
  });

  it('searches the web for the right film (symbols out, lead actor in) and keeps only pages about it', () => {
    expect(webQueries({ title: '[REC]', year: '2007', cast: ['Manuela Velasco'] })).toEqual(['"REC" 2007 Manuela Velasco scene', '"REC" 2007 movie stills']);
    expect(aboutFilm("outlawvern.com — [REC] (2007) | VERN'S REVIEWS", '[REC]')).toBe(true);
    expect(aboutFilm('alamy.com — MANUELA VELASCO, REC, 2007 Stock Photo', '[REC]')).toBe(false); // watermarked stock preview
    expect(aboutFilm('filmaffinity.com — Image gallery for [•REC]', '[REC]')).toBe(true);
    expect(aboutFilm('wallpaperaccess.com — Zodiac 2007 Wallpapers', '[REC]')).toBe(false);
    expect(aboutFilm('example.com — Records of 2007', '[REC]')).toBe(false);
    expect(aboutFilm('imdb.com — Kaithi (2019)', 'Kaithi')).toBe(true);
  });

  it('never downloads from local / private addresses', () => {
    expect(publicImageUrl('https://images.example.com/a.jpg')).toBe(true);
    for (const u of ['http://localhost/a.jpg', 'http://127.0.0.1/a', 'http://192.168.1.4/x', 'http://10.0.0.1/x', 'http://172.20.1.1/x', 'file:///c:/x.jpg', 'nonsense'])
      expect(publicImageUrl(u)).toBe(false);
  });

  it('reads the picture check (wrong film, text, repeats)', () => {
    const c = readChecks({ pictures: [
      { n: 1, ok: true, text: false, desc: 'hero with gun', mood: 'Action', same: 0 },
      { n: 2, ok: false, text: false, desc: 'award show photo', same: 0 },
      { n: 3, ok: true, text: true, desc: 'poster', same: 1 },
      { n: 4, ok: true, desc: 'x', same: 9 },
    ] }, 4);
    expect(c[0]).toEqual({ ok: true, text: false, desc: 'hero with gun', mood: 'action', same: -1 });
    expect(c[1].ok).toBe(false);
    expect(c[2].same).toBe(0);
    expect(c[3].same).toBe(-1); // "same as a later picture" is ignored
  });

  it('asks about one picture per ~2.6 s, fewer when the pool is small', () => {
    expect(pictureNeeds([6, 5, 2], 30)).toEqual([2, 2, 1]);
    const small = pictureNeeds([10, 10, 2], 5);
    expect(small.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(5);
    expect(small.every(n => n >= 1)).toBe(true);
  });

  it('every sentence gets different pictures; bad AI picks are fixed', () => {
    const p = readPicks({ picks: [[3, 3, 1], [3, 99, 2], []] }, [2, 2, 1], 6);
    expect(p).toEqual([[2, 0], [1, 3], [4]]);
    expect(new Set(p.flat()).size).toBe(p.flat().length);
    // no AI answer → in order, still no repeats
    expect(readPicks(null, [1, 1, 1], 5)).toEqual([[0], [1], [2]]);
  });

  it('when there are more sentences than pictures, reuses the one shown longest ago (never back to back)', () => {
    const p = readPicks(null, [1, 1, 1, 1], 2);
    expect(p).toEqual([[0], [1], [0], [1]]);
    p.forEach((g, i) => { if (i) expect(g[0]).not.toBe(p[i - 1][0]); });
  });
});
