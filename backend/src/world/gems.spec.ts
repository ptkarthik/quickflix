import { franchiseKey, gemScoreOf, looksLikeSequel, shortAward } from './world.util';

describe('hidden gems', () => {
  it('groups franchise titles by their main name', () => {
    expect(franchiseKey('Demon Slayer: Kimetsu no Yaiba Mt. Natagumo Arc')).toBe('demon slayer');
    expect(franchiseKey('Demon Slayer')).toBe('demon slayer');
    expect(franchiseKey('Toy Story 3')).toBe('toy story');
    expect(franchiseKey('Bleach: Thousand-Year Blood War - The Calamity')).toBe('bleach');
    expect(franchiseKey('Solo Leveling -ReAwakening-')).toBe('solo leveling');
  });
  it('spots sequel-looking names', () => {
    expect(looksLikeSequel('Kung Fu Panda 4')).toBe(true);
    expect(looksLikeSequel('Dune: Part Two')).toBe(true);
    expect(looksLikeSequel('Wolfwalkers')).toBe(false);
  });
  it('favours well-rated titles few people know; famous / franchise / unreliable titles are not gems', () => {
    const known = gemScoreOf({ imdbRating: 8, imdbVotes: 20000, franchise: false })!;
    const fewer = gemScoreOf({ imdbRating: 8, imdbVotes: 3000, franchise: false })!;
    const famous = gemScoreOf({ imdbRating: 8, imdbVotes: 100000, franchise: false })!;
    expect(known).toBeGreaterThan(famous);
    expect(fewer).toBeGreaterThan(7.3);
    expect(gemScoreOf({ imdbRating: 8.4, imdbVotes: 800000, franchise: false })).toBeNull(); // The Incredibles-level fame
    expect(gemScoreOf({ imdbRating: 8.7, imdbVotes: 19000, franchise: true })).toBeNull();
    expect(gemScoreOf({ imdbRating: 9.5, imdbVotes: 120, franchise: false })).toBeNull();
    expect(gemScoreOf({ imdbRating: 6.2, imdbVotes: 5000, franchise: false })).toBeNull();
    expect(gemScoreOf({ imdbRating: 10, imdbVotes: 2126, franchise: false })).toBeNull(); // fan-voting
    expect(gemScoreOf({ imdbRating: 8.6, imdbVotes: 28437, franchise: false, language: 'ta' })).toBeNull(); // Nayakan: known in India
    const fresh = gemScoreOf({ imdbRating: 8.6, imdbVotes: 27667, franchise: false, year: 2026 }, 2026)!;
    const settled = gemScoreOf({ imdbRating: 8.6, imdbVotes: 27667, franchise: false, year: 2015 }, 2026)!;
    expect(fresh).toBeLessThan(settled);
  });
  it('shortens award names', () => {
    expect(shortAward('Academy Award for Best Animated Feature')).toBe('Oscar: Best Animated Feature');
    expect(shortAward('Annecy Cristal for a Feature Film')).toBe('Annecy Cristal');
  });
});
