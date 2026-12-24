import { Copyable, copiesOf, misspelt, oneEach } from './copies.util';

const row = (id: string, title: string, x: Partial<Copyable> = {}): Copyable => ({ id, title, contentType: 'movie', seasonNumber: null, tmdbId: null, dubLanguage: null, platform: null, releaseDate: null, status: 'PENDING', origin: 'NEWS', userLocked: false, myRating: null, myReview: null, ...x });
const zee = { tmdbId: 1, platform: 'ZEE5', releaseDate: '2026-12-25' };
const shown = (...r: Copyable[]) => oneEach(r).map(x => x.id);

describe('one film, one card', () => {
  it('shows dubs on the same day and platform with the film', () => {
    const out = oneEach([row('ta', 'Vrushakarma', { ...zee, dubLanguage: 'ta' }), row('o', 'Vrushakarma', zee), row('hi', 'Vrushakarma', { ...zee, dubLanguage: 'hi' })]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: 'o', dubs: ['ta', 'hi'] });
  });
  it('keeps a dub with its own platform or day, and one of yours', () => {
    expect(shown(row('o', 'A Film', zee), row('p', 'A Film', { ...zee, dubLanguage: 'hi', platform: 'Netflix' }), row('d', 'A Film', { ...zee, dubLanguage: 'ta', releaseDate: '2027-01-02' }), row('m', 'A Film', { ...zee, dubLanguage: 'te', myRating: 4 }))).toEqual(['o', 'p', 'd', 'm']);
  });
  it('one card also when only dubs are known', () => {
    expect(shown(row('a', 'A Film', { ...zee, dubLanguage: 'hi' }), row('b', 'A Film', { ...zee, dubLanguage: 'ta' }))).toEqual(['a']);
  });
  it('drops headline leftovers and misspellings of a known film', () => {
    const o = row('o', 'Vrushakarma', zee), b = row('b', 'Bouma', { tmdbId: 2, platform: 'Netflix' });
    expect(shown(o, b, row('1', 'Vrushakarma Sets Christmas', { platform: 'ZEE5' }), row('2', 'Surprise: Vrushakarma'), row('3', 'Vrushkarma', { platform: 'ZEE5' }), row('4', 'Malayalam Horror Thriller Bouma Makes', { platform: 'Netflix' }))).toEqual(['o', 'b']);
  });
  it('keeps other films, sequels, seasons and news the film has not got yet', () => {
    const jailer = row('j', 'Jailer', { tmdbId: 3 });
    expect(shown(jailer, row('j2', 'Jailer 2'), row('j3', 'Jailer 2 Sets'), row('r', 'Jailer Returns'), row('p', 'Jailer Gets', { platform: 'Netflix' }))).toEqual(['j', 'j2', 'r', 'p']);
    expect(shown(row('a', 'Show', { tmdbId: 4, contentType: 'tv' }), row('b', 'Show', { tmdbId: 4, contentType: 'tv', seasonNumber: 2, dubLanguage: 'ta' }))).toEqual(['a', 'b']);
    expect(misspelt('ramayanapart1', 'ramayanapart2')).toBe(false);
    expect(misspelt('vishaka', 'vishakha')).toBe(false);
  });
  it('does not put a shown row under a hidden film', () => {
    expect(copiesOf([row('o', 'Vrushakarma', { ...zee, status: 'REJECTED' }), row('ta', 'Vrushakarma', { ...zee, dubLanguage: 'ta' })]).size).toBe(0);
  });
});
