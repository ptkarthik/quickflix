import { MOODS, agreementOf, criticVoices, fitsKind, ratingsAgree, shortStory, toneIn, whyLine, weekMix } from './moods.util';

const mood = (id: string) => MOODS.find(m => m.id === id)!;
const WIKI = `Intro.
== Plot ==
A scary house.
== Reception ==
=== Box office ===
It grossed $80 million, said ''Variety''.
=== Critical response ===
The website's consensus reads: "A haunting and terrifying film."<ref>x</ref>
A. O. Scott of ''[[The New York Times]]'' called it "truly chilling". He added that it was also funny. Peter Bradshaw of ''[[The Guardian]]'' wrote that the film is never frightening. It was compared to ''Psycho''.
Jane Doe, writing for ''Empire'', praised its haunting mood.
== Sequel ==
''Variety'' reported a terrifying sequel.
`;

describe('moods', () => {
  it('has three moods for every weekday with unique ids', () => {
    for (let d = 0; d < 7; d++) expect(MOODS.filter(m => m.day === d)).toHaveLength(3);
    expect(new Set(MOODS.map(m => m.id)).size).toBe(MOODS.length);
  });

  it('files each sentence under the outlet that said it, only from the critics section', () => {
    const v = criticVoices(WIKI, 'The House');
    expect(v.map(x => x.who).sort()).toEqual(['Empire', 'Rotten Tomatoes consensus', 'The Guardian', 'The New York Times']);
    expect(v.find(x => x.who === 'The New York Times')!.text).toContain('He added');
    expect(v.some(x => /sequel|grossed/.test(x.text))).toBe(false);
  });

  it('counts reviewers who agree, and not the one who says "never frightening"', () => {
    const v = criticVoices(WIKI, 'The House');
    const m = mood('friday-fright');
    const a = agreementOf(v, m, 'The House');
    expect(a.reviewers).toBe(3);
    expect(a.critics.sort()).toEqual(['Empire', 'The New York Times']);
    expect(a.words[0]).toBe('haunting');
    expect(whyLine(v, m, a, 'The House')).toBe('Reviewers found it haunting');
  });

  it('needs the mood’s own word, not just a nearby compliment', () => {
    const v = [1, 2, 3].map(n => ({ who: `Paper ${n}`, critic: true, text: 'A complex, intelligent film' }));
    expect(agreementOf(v, mood('wednesday-mind'), 'X').reviewers).toBe(0);
    expect(agreementOf([...v, { who: 'Yahoo', critic: true, text: 'cerebral' }], mood('wednesday-mind'), 'X').reviewers).toBe(0);
    expect(agreementOf([...v, { who: 'Yahoo', critic: true, text: 'cerebral' }, { who: 'viewer 1', critic: false, text: 'mind-blowing' }], mood('wednesday-mind'), 'X')).toMatchObject({ reviewers: 5, critics: ['Paper 1', 'Paper 2', 'Paper 3'] });
  });

  it('ignores negated words and words in the film’s own title', () => {
    const m = mood('friday-fright');
    expect(toneIn('It is not very scary at all', m, 'X')).toEqual([]);
    expect(toneIn('The Haunting is dull', m, 'The Haunting')).toEqual([]);
    expect(toneIn('A genuinely scary film', m, 'X')).toEqual(['terrifying']);
  });

  it('needs two ratings that agree', () => {
    const s = { imdbRating: 8, imdbVotes: 50000, tmdbRating: 7.5, tmdbVotes: 900, rtCritics: null, metascore: null };
    expect(ratingsAgree(s, false)).toBe(true);
    expect(ratingsAgree({ ...s, rtCritics: 40 }, false)).toBe(false);
    expect(ratingsAgree({ ...s, tmdbRating: null }, false)).toBe(false);
  });

  it('keeps moods to their kind of film', () => {
    expect(fitsKind(mood('monday-blues'), { kind: 'movie', genres: 'Comedy,Horror', year: 2000 })).toBe(false);
    expect(fitsKind(mood('thursday-classic'), { kind: 'movie', genres: 'Drama', year: 2010 })).toBe(false);
    expect(fitsKind(mood('sunday-binge'), { kind: 'tv', genres: 'Drama', year: 2019, seasons: 1 })).toBe(true);
  });

  it('shortens the story at a sentence and mixes lists by week', () => {
    expect(shortStory(`${'A man walks into a very quiet old town. '.repeat(3)}${'x'.repeat(200)}`).endsWith('town.')).toBe(true);
    expect(shortStory(`Batman raises the stakes with the help of Lt. Jim Gordon and Harvey Dent. ${'x'.repeat(200)}`)).toBe('Batman raises the stakes with the help of Lt. Jim Gordon and Harvey Dent.');
    expect(weekMix('a', '2026-12-14')).toBe(weekMix('a', '2026-12-14'));
    expect(weekMix('a', '2026-12-14')).not.toBe(weekMix('a', '2026-12-21'));
  });
});
