import { filmFromFile, licenceFromUrl, openLicence, parseRef, sameFilm } from './media.util';

describe('things for the timeline', () => {
  it('only opens names the app made', () => {
    expect(parseRef('lib:c-12ab')).toEqual({ kind: 'lib', id: 'c-12ab' });
    expect(parseRef('cut:0123456789abcdef/01 - Yash - all moments.mp4')).toEqual({ kind: 'cut', id: '0123456789abcdef', file: '01 - Yash - all moments.mp4' });
    for (const bad of ['cut:0123456789abcdef/../meta.json', 'cut:0123456789abcdef/..\\meta.json', 'cut:0123456789abcdef/..', 'trl:../../x', 'phone:../a.mp4', 'lib:a/b', 'C:/x.mp4', '', null, 5]) expect(parseRef(bad)).toBeNull();
  });

  it('reads the film out of a file name', () => {
    expect(filmFromFile('KGF_Chapter-2 Official Trailer (Tamil) | Yash 1080p.mp4')).toBe('KGF Chapter 2');
    expect(filmFromFile('Leo - Official Trailer.mp4')).toBe('Leo');
    expect(filmFromFile('trailer.mp4')).toBe('trailer');
  });

  it('matches a saved trailer to its film', () => {
    expect(sameFilm('KGF Chapter 2', 'K.G.F: Chapter 2 (2022)')).toBe(true);
    expect(sameFilm('Leo', 'Leonardo')).toBe(false);
    expect(sameFilm('', 'Leo')).toBe(false);
  });

  it('only takes licences that allow cutting and posting', () => {
    expect(openLicence('CC BY-SA 4.0')).toBe(true);
    expect(openLicence('Public domain')).toBe(true);
    expect(openLicence(licenceFromUrl('https://creativecommons.org/licenses/by-nc-nd/4.0/'))).toBe(false);
    expect(openLicence('CC BY-NC 4.0')).toBe(false);
    expect(openLicence('')).toBe(false);
  });
});
