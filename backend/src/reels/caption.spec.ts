import { mergeCaption, readLines, splitCaption } from './caption.util';

const cap = [
  '🎬 The Vourdalak (2023)',
  '⭐ IMDb 6.4',
  '📺 Not streaming in India right now',
  '🗣 French • Fantasy, Horror • 1h 31m',
  '🎥 Director: Adrien Beau',
  '',
  'Have you watched it? Tell us below 👇',
  'Follow @naan_ungal_karthik for more',
  '#TheVourdalak #HorrorMovies #FrenchCinema',
].join('\n');

describe('Reel caption rewrite — facts never touched', () => {
  it('sorts lines into facts, words, hashtags', () => {
    expect(splitCaption(cap).map(l => l.kind)).toEqual(['fact', 'fact', 'words', 'fact', 'fact', 'blank', 'words', 'fact', 'tags']);
  });
  it('puts the rewritten words back, everything else as it was', () => {
    const parts = splitCaption(cap);
    const out = mergeCaption(parts, ['📺 India-la ippo stream aagala', 'Paathuteengala? Keezha sollunga 👇']).split('\n');
    expect(out[0]).toBe('🎬 The Vourdalak (2023)');
    expect(out[2]).toBe('📺 India-la ippo stream aagala');
    expect(out[4]).toBe('🎥 Director: Adrien Beau');
    expect(out[6]).toBe('Paathuteengala? Keezha sollunga 👇');
    expect(out[8]).toBe('#TheVourdalak #HorrorMovies #FrenchCinema');
  });
  it('refuses an answer with the wrong number of lines; strips hashtags the AI added', () => {
    expect(readLines({ lines: ['a'] }, 2)).toBeNull();
    expect(readLines({ lines: ['Semma padam #Horror', 'b'] }, 2)).toEqual(['Semma padam', 'b']);
  });
});

describe('numbers in sentences', () => {
  it('a sentence with a number is rewritten — but only when the number survives', () => {
    const parts = splitCaption('🎬 Film (2023)\nA gothic tale that feels like a lost 70s classic.');
    expect(parts[1].kind).toBe('words');
    expect(mergeCaption(parts, ['Oru 70s classic maadhiri irukku'])).toContain('Oru 70s classic');
    expect(mergeCaption(parts, ['Oru pazhaya classic maadhiri irukku'])).toContain('A gothic tale');
  });
});
