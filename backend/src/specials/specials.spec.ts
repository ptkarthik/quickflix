import { Film, Idea, Used, blend, choose, distinct, easter, listLinks, makeIdeas, moon, outletsSaying, parseDeaths, sameList, seasonIdeas, seasonsOn, withCount } from './specials.util';

const film = (n: number, o: Partial<Film> = {}): Film => ({ id: `f${n}`, key: `movie:${n}`, kind: 'movie', tmdbId: n, imdbId: `tt${n}`, title: `Film ${n}`, year: 2000, releaseDate: '2000-05-05', language: 'en', countries: ['US'], genres: 'Drama', runtime: 110, seasons: null, overview: 'x', posterPath: '/p', status: 'APPROVED', votes: 90000, popularity: 1, ratings: { imdb: 8, rt: 90, meta: null, tmdb: 8 }, score: 85, critics: true, label: '', awards: [], lists: [], stream: [], facts: { d: [], a: [], m: [], c: [], w: [], s: [], k: [] }, ...o });
const facts = (o: Partial<NonNullable<Film['facts']>>) => ({ d: [], a: [], m: [], c: [], w: [], s: [], k: [], ...o });
const idea = (id: string, films: string[], o: Partial<Idea> = {}): Idea => ({ id, type: 'theme', subject: id, kind: 'movie', emoji: '', kicker: '', heading: id, sub: '', films, look: [], ...o });

describe('one score from audience and critics', () => {
  it('averages IMDb with Rotten Tomatoes, and with Metacritic when there is one', () => {
    expect(blend({ imdb: 8, rt: 90, meta: null, tmdb: 7 })).toMatchObject({ score: 85, critics: true, label: 'IMDb 8.0 + Rotten Tomatoes 90%' });
    expect(blend({ imdb: 8, rt: 90, meta: 70, tmdb: 7 })!.score).toBe(80);
  });
  it('says so when no critic score exists, and never trusts a single rating', () => {
    expect(blend({ imdb: 8, rt: null, meta: null, tmdb: 8 })).toMatchObject({ score: 78, critics: false, label: 'IMDb 8.0 + TMDB 8.0' });
    expect(blend({ imdb: 9.9, rt: null, meta: null, tmdb: null })).toBeNull();
  });
});

describe('ideas', () => {
  it('makes a director special from the credits, best films first', () => {
    const list = [1, 2, 3, 4].map(n => film(n, { score: 70 + n, facts: facts({ d: [[7, 'Agnès Varda']] }) }));
    const i = makeIdeas(list, 2026).find(x => x.type === 'director')!;
    expect(i).toMatchObject({ id: 'director-agnes-varda-7', subject: 'p7' });
    expect(i.films).toEqual(['f4', 'f3', 'f2', 'f1']);
    expect(i.heading).toContain('Agnès Varda');
  });
  it('never offers two ideas with nearly the same films', () => {
    const a = ['1', '2', '3', '4', '5'];
    expect(distinct([idea('a', a), idea('b', ['1', '2', '3', '8', '9']), idea('c', ['1', '2', '7', '8', '9'])]).map(i => i.id)).toEqual(['a', 'c']);
    expect(sameList(a, ['1', '2', '3', '4', '9'])).toBe(0.8);
  });
  it('never says who the praise came from', () => {
    const on = (l: string) => makeIdeas([1, 2, 3, 4, 5].map(n => film(n, { lists: [l] })), 2026).find(i => i.type === 'list')!;
    expect(on('America’s National Film Registry').heading).not.toMatch(/critic/i);
    expect(on('Sight and Sound’s critics’ poll 2022').heading).not.toMatch(/critic|poll|Sight/i);
    expect(on('Sight and Sound’s critics’ poll 2022').sub).not.toMatch(/critic|poll|Sight/i);
  });
  it('puts the films that are most about a subject first', () => {
    const list = [1, 2, 3, 4, 5].map(n => film(n, { facts: facts({ k: n === 5 ? ['heist', 'bank robbery'] : ['heist'] }) }));
    expect(makeIdeas(list, 2026).find(i => i.id === 'theme-heist')!.films[0]).toBe('f5');
  });
  it('drops the number from the heading of a short list', () => {
    expect(withCount('{n} Great Films', 6)).toBe('6 Great Films');
    expect(withCount('{n} Great Films', 2)).toBe('Great Films');
  });
});

describe('the day’s choice', () => {
  const ideas = Array.from({ length: 60 }, (_, n) => idea(`i${n}`, [0, 1, 2, 3, 4].map(k => `${n}-${k}`), { type: (['theme', 'director', 'actor', 'list'] as const)[n % 4] }));
  it('goes through all ideas without repeating one, and is the same for the same day', () => {
    const used: Used[] = [];
    for (let d = 0; d < 10; d++) {
      const date = `2027-01-${String(d + 1).padStart(2, '0')}`; const got = choose(ideas, used, date, date, 6);
      expect(got).toHaveLength(6);
      expect(choose(ideas, used, date, date, 6)).toEqual(got);
      used.push(...got.map(i => ({ id: i.id, subject: i.subject, films: i.films, on: date, section: 'world' })));
    }
    expect(new Set(used.map(u => u.id)).size).toBe(60);
  });
  it('lets a used idea come back after a year, not before', () => {
    const used: Used[] = [{ id: 'y', subject: 'p7', films: ['1', '2', '3'], on: '2027-01-01', section: 'world' }]; const it1 = [idea('y', ['1', '2', '3'], { subject: 'p7' })];
    expect(choose(it1, used, '2027-12-20', 's', 1)).toHaveLength(0);
    expect(choose(it1, used, '2028-01-05', 's', 1)).toHaveLength(1);
  });
  it('lets a subject rest for 60 days', () => {
    const used: Used[] = [{ id: 'x', subject: 'p7', films: [], on: '2027-01-01', section: 'world' }]; const again = [idea('y', ['1', '2', '3'], { subject: 'p7' })];
    expect(choose(again, used, '2027-02-01', 's', 1)).toHaveLength(0);
    expect(choose(again, used, '2027-03-15', 's', 1)).toHaveLength(1);
  });
});

describe('seasons', () => {
  const on = (d: string) => seasonsOn(d).map(s => s.id);
  it('knows what season it is, over the turn of the year too', () => {
    expect(on('2026-12-24')).toContain('christmas');
    expect(on('2026-12-29')).toEqual(expect.arrayContaining(['new-year', 'winter']));
    expect(on('2027-01-02')).toContain('new-year');
    expect(on('2026-12-29')).not.toContain('christmas');
    expect(on('2027-01-14')).toContain('pongal');
  });
  it('finds the moving feasts', () => {
    expect(easter(2027)).toBe('2027-03-28');
    expect(easter(2028)).toBe('2028-04-16');
    const near = (a: string | null, b: string) => expect(Math.abs(Date.parse(a!) - Date.parse(b))).toBeLessThanOrEqual(86400000);
    near(moon(0, '2027-10-16', '2027-11-14'), '2027-10-29'); // Deepavali 2027
    near(moon(0, '2028-10-16', '2028-11-14'), '2028-10-17');
    near(moon(0.5, '2027-02-27', '2027-03-28'), '2027-03-22'); // Holi 2027
    expect(on('2027-10-27')).toContain('deepavali');
  });
  it('fills a season only with films that belong to it', () => {
    const xmas = [1, 2, 3, 4, 5].map(n => film(n, { facts: facts({ k: ['christmas'] }) }));
    const got = seasonIdeas('2026-12-20', [...xmas, film(9)]).find(i => i.id === 'season-christmas-best-2026')!;
    expect(got.films).toHaveLength(5);
    expect(got.films).not.toContain('f9');
  });
});

describe('tributes', () => {
  const PAGE = "==December==\n===23===\n*[[Some Politician]], 80, French politician.<ref>x</ref>\n===22===\n*[[Clint Eastwood]], 96, American actor (''[[Unforgiven]]'') and film director, Oscar winner.<ref>x</ref>\n*[[Jane Doe (actress)|Jane Doe]], 71, British actress.";
  it('reads who died and when, film people only', () => {
    expect(parseDeaths(PAGE, 2026)).toEqual([expect.objectContaining({ name: 'Clint Eastwood', age: 96, on: '2026-12-22' }), expect.objectContaining({ name: 'Jane Doe', on: '2026-12-22' })]);
  });
  const item = (t: string, s: string) => `<item><title>${t} - ${s}</title><source url="x">${s}</source></item>`;
  it('counts trusted outlets only, and never a hoax or a rumour', () => {
    expect(outletsSaying([item('Clint Eastwood dies aged 96', 'BBC'), item('Clint Eastwood dead', 'gossip.biz'), item('Clint Eastwood death hoax', 'CNN'), item('Clint Eastwood wins prize', 'Variety')].join(''), 'Clint Eastwood')).toEqual(['BBC']);
  });
});

it('reads the films out of a critics’ list article, not its references', () => {
  const t = "Intro by [[Roger Ebert]].\n{|\n|-\n| 1 || ''[[Vertigo (film)|Vertigo]]'' || [[Alfred Hitchcock]]\n|}\nAlso ''[[Tokyo Story]]''.\n== References ==\n* ''[[Some Book]]''";
  expect(listLinks(t)).toEqual(expect.arrayContaining(['Vertigo (film)', 'Tokyo Story']));
  expect(listLinks(t)).not.toContain('Some Book');
  expect(listLinks(t)).not.toContain('Roger Ebert');
});
