import { Raw, TopTitle, anglesOf, cleanFilter, countLists, filterKey, isList, listsOf, pageLines, scoreOf, stickerOf, subOf, titlesIn, whatOf, yearsOf } from './toplists.util';

const raw = (x: Partial<Raw> = {}): Raw => ({ imdb: 8, imdbVotes: 20000, tmdb: 7.5, tmdbVotes: 200, rt: null, meta: null, press: [], listed: [], language: 'ta', ...x });
const title = (n: number, x: Partial<TopTitle> = {}): TopTitle => ({ id: `t${n}`, key: `movie:${n}`, kind: 'movie', title: `Film ${n}`, year: 1990 + n, language: 'ta', genres: ['Crime', 'Drama'], runtime: 130, seasons: null, posterPath: '/x.jpg', status: 'APPROVED', overview: '', raw: raw(), stream: [], awards: [], directors: [], cast: [], themes: [], score: 90 - n, critics: true, parts: [], sources: 2, ...x });
const crime = cleanFilter({ languages: ['ta'], genres: ['Crime'] });

describe('one score from every source', () => {
  it('does not let a few votes win', () => {
    expect(scoreOf(raw({ imdb: 8.4, imdbVotes: 50000 }))!.score).toBeGreaterThan(scoreOf(raw({ imdb: 9.6, imdbVotes: 60 }))!.score);
  });
  it('counts critics and lists, and says what it used', () => {
    const plain = scoreOf(raw())!;
    const s = scoreOf(raw({ rt: 95, press: [{ who: 'The Hindu', of5: 4 }, { who: 'TOI', of5: 4 }], listed: [{ type: 'youtube', name: 'A' }, { type: 'youtube', name: 'A' }, { type: 'news', name: 'B' }] }))!;
    expect(s.score).toBeGreaterThan(plain.score);
    expect(s.parts).toEqual(['IMDb 8.0', 'Rotten Tomatoes 95%', 'Critics 4.0/5 (2)', 'TMDB 7.5', 'named on 2 lists']);
    expect(plain.critics).toBe(false); expect(s.critics).toBe(true);
  });
  it('bad reviews pull a popular film down', () => { expect(scoreOf(raw({ rt: 30, press: [{ who: 'A', of5: 2 }, { who: 'B', of5: 2 }] }))!.score).toBeLessThan(scoreOf(raw())!.score); });
  it('a newer film that only IMDb rates highly waits for a second source', () => {
    const pushed = raw({ imdb: 9.7, imdbVotes: 5000, tmdb: null, tmdbVotes: 0, year: 2026 });
    expect(scoreOf(pushed)).toBeNull(); expect(scoreOf({ ...pushed, year: 1972 })).not.toBeNull();
    expect(scoreOf({ ...pushed, press: [{ who: 'A', of5: 3 }, { who: 'B', of5: 3.5 }] })).not.toBeNull(); expect(scoreOf({ ...pushed, imdbVotes: 60000 })).not.toBeNull();
  });
  it('judges nothing by one small rating', () => { expect(scoreOf(raw({ imdbVotes: 300, tmdb: null }))).toBeNull(); expect(scoreOf(raw({ imdb: null, tmdb: null }))).toBeNull(); });
});

describe('which titles a list names', () => {
  const films = [{ key: 'v', title: 'Vikram', year: 2022, votes: 90000 }, { key: 'v86', title: 'Vikram', year: 1986, votes: 900 }, { key: 'vv', title: 'Vikram Vedha', year: 2017, votes: 50000 }, { key: 'e', title: 'Eleven', year: 2025, votes: 3000 }, { key: 'ak', title: 'Aaranya Kaandam', year: 2011, votes: 6000 }];
  it('longer names first', () => { expect(titlesIn('3. Vikram Vedha', films)).toEqual(['vv']); });
  it('one-word names only where a list names them', () => {
    expect(titlesIn('Actor Vikram gives eleven reasons to love these wonderful stories about crime and punishment in the city', films)).toEqual([]);
    expect(titlesIn('1️⃣ Vikram\n00:42 Eleven\n• Aaranya Kaandam - Prime', films).sort()).toEqual(['ak', 'e', 'v']);
  });
  it('the year decides between two films of one name, and a wrong year is another film', () => {
    expect(titlesIn('Vikram (1986)', films)).toEqual(['v86']);
    expect(titlesIn('Eleven (1999)', films)).toEqual([]);
  });
  it('hashtags and links are not a list', () => { expect(titlesIn('#Vikram #Eleven https://x.com/eleven', films)).toEqual([]); });
  it('knows a list from a review or a trailer', () => {
    expect(isList('Top 10 Tamil Investigation Thriller Movies')).toBe(true);
    expect(isList("'Aaranya Kaandam' to 'Eleven': Top Tamil crime thrillers to add to your watchlist")).toBe(true);
    expect(isList('Maargan review: a gripping thriller')).toBe(false);
  });
  it('reads a page without its scripts', () => { expect(pageLines('<script>Vikram</script><h2>1. Eleven</h2><p>Good &amp; tense</p>').trim()).toBe('1. Eleven \n Good & tense'.replace(' \n ', '\n').trim()); });
});

describe('lists from a filter', () => {
  const pool = Array.from({ length: 30 }, (_, i) => title(i + 1, { directors: i < 6 ? ['Mani Ratnam'] : [], themes: i % 3 ? [] : ['gangster'], runtime: i % 2 ? 110 : 170 }));
  const angles = anglesOf(pool, crime, 2026);
  it('says the filter in words', () => {
    expect(whatOf(crime).all).toBe('Tamil Crime Films'); expect(whatOf(cleanFilter({ kind: 'tv', languages: ['ko'], genres: ['Mystery'] })).all).toBe('Korean Mystery Series');
    expect(subOf(cleanFilter({ platform: 'Netflix', yearFrom: 2015, yearTo: 2020 }))).toBe('on Netflix');
  });
  it('puts the chosen years into the headings', () => {
    const y = (yearFrom: number | null, yearTo: number | null) => yearsOf(cleanFilter({ yearFrom, yearTo }));
    expect([y(2024, 2024), y(2015, 2018), y(2018, 2015), y(2010, 2019), y(2020, null), y(null, 1989), y(null, null)]).toEqual([' of 2024', ' From 2015 to 2018', ' From 2015 to 2018', ' of the 2010s', ' Since 2020', ' Before 1990', '']);
    const f = cleanFilter({ languages: ['ta'], yearFrom: 2024, yearTo: 2024 });
    const a = anglesOf(pool, f, 2026, '', 62, yearsOf(f));
    expect(a[0].what).toBe('Tamil Films of 2024'); expect(a.some(x => /^(d\d|new|classics)/.test(x.id))).toBe(false);
  });
  it('makes angles only from facts, each with at least 5 titles', () => {
    expect(angles.map(a => a.id)).toEqual(expect.arrayContaining(['best', 'short', 'long', 'bymaniratnam', 'tgangsters', 'd1990']));
    expect(angles.every(a => a.titles.length >= 5)).toBe(true);
    expect(angles.find(a => a.id === 'short')!.titles.every(t => t.runtime! < 120)).toBe(true);
  });
  it('films in cinemas are named so, and never "of all time"', () => {
    const now = anglesOf(pool, cleanFilter({}), 2026, 'In cinemas now', 55, ' in Cinemas Now');
    expect(now[0].what).toBe('Films in Cinemas Now'); expect(now.flatMap(a => a.own || []).some(h => /All Time/.test(h))).toBe(false);
  });
  it('one filter gives very many different posts', () => { expect(countLists(angles)).toBeGreaterThan(300); });
  it('never fills up a list, never repeats a used one, never two with the same titles', () => {
    const o = { key: 'k', size: 7, seed: '2026-12-29', round: 0, used: new Set<string>(), sub: '' };
    const a = listsOf(angles, o); expect(a.every(l => l.titles.length === 7 && l.heading.length <= 72 && !/\{/.test(l.heading))).toBe(true);
    const sets = a.map(l => l.titles.map(t => t.id).sort().join()); expect(new Set(sets).size).toBe(sets.length);
    const b = listsOf(angles, { ...o, used: new Set(a.map(l => l.id)) }); expect(b.some(l => a.some(x => x.id === l.id))).toBe(false);
    expect(listsOf(angles, { ...o, size: 10 }).every(l => l.titles.length === 10)).toBe(true);
  });
  it('the same filter in another order is the same filter', () => { expect(filterKey('ott', cleanFilter({ languages: ['ta', 'ml'], genres: ['Crime', 'Action'] }))).toBe(filterKey('ott', cleanFilter({ languages: ['ml', 'ta'], genres: ['Action', 'Crime'] }))); });
  it('stickers say what is true', () => {
    expect(stickerOf(title(1), 1)).toBe('NO. 1|PICK'); expect(['TRULY|BRILLIANT', 'PURE|CINEMA', 'TOP|NOTCH', 'SIMPLY|SUPERB', 'A CLASS|APART']).toContain(stickerOf(title(2, { raw: raw({ rt: 96 }) }), 2));
    expect(stickerOf(title(3, { score: 75, raw: raw({ imdb: 7.9, imdbVotes: 2000 }) }), 3)).toBe('HIDDEN|GEM'); expect(['MUST|WATCH', 'WORTH|IT', 'WATCH|THIS']).toContain(stickerOf(title(4, { raw: raw({ imdb: 7 }) }), 4));
  });
});
