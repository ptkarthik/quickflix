import { cleanCharacter, criticNotes, mentions, nameKeys, plainWriteup, readProfile, sectionText, sentences, splitSections, whoSaid } from './characters.util';

describe('Character Spotlight helpers', () => {
  it('cleans TMDB character strings', () => {
    expect(cleanCharacter('Michael Corleone (uncredited)')).toBe('Michael Corleone');
    expect(cleanCharacter('Luca Brasi / Narrator')).toBe('Luca Brasi');
  });

  it('uses only names no other character shares', () => {
    const cast = ['Don Vito Corleone', 'Michael Corleone', 'Luca Brasi', 'Sonny Corleone'];
    expect(nameKeys('Luca Brasi', cast)).toEqual(['Luca Brasi', 'Luca', 'Brasi']);
    const k = nameKeys('Michael Corleone', cast);
    expect(k).toContain('Michael');
    expect(k).not.toContain('Corleone');
    expect(nameKeys('Don Vito Corleone', cast)).toContain('Vito Corleone');
  });

  it('splits sentences without breaking on Mr. / decimals', () => {
    expect(sentences('Mr. Smith arrives. He pays 2.5 million dollars! Then leaves.')).toEqual(['Mr. Smith arrives.', 'He pays 2.5 million dollars!', 'Then leaves.']);
  });

  it('reads Wikipedia sections and their sub-sections', () => {
    const secs = splitSections('Lead text.\n== Plot ==\nBrasi meets Sollozzo.\n== Reception ==\nIntro.\n=== Critical response ===\nCritics loved Brasi.\n== Legacy ==\nX.');
    expect(sectionText(secs, /^plot$/i)).toBe('Brasi meets Sollozzo.');
    expect(sectionText(secs, /^reception$/i)).toBe('Intro.\nCritics loved Brasi.');
  });

  it('finds whole-word mentions only', () => {
    const t = 'Luca Brasi is strangled by Bruno Tattaglia. Brasilia is a city. Brasi was loyal.';
    expect(mentions(t, ['Luca Brasi', 'Brasi'])).toEqual(['Luca Brasi is strangled by Bruno Tattaglia.', 'Brasi was loyal.']);
  });

  it('keeps critics\' exact sentences with who said it and the link; skips box office', () => {
    const text = 'The film grossed $250 million with Brasi on the poster. Roger Ebert wrote that Brasi was "the most frightening man in the film." Lenny Montana was praised for his nervous rehearsal scene.';
    const n = criticNotes(text, ['Brasi'], ['Lenny Montana'], 'Wikipedia — The Godfather', 'https://en.wikipedia.org/wiki/The_Godfather#Reception');
    expect(n).toHaveLength(2);
    expect(n[0].quote).toBe('the most frightening man in the film.');
    expect(n[0].who).toBe('Roger Ebert');
    expect(n[0].about).toBe('character');
    expect(n[1].about).toBe('performance');
    expect(n[1].url).toContain('#Reception');
  });

  it('names the critic in "… wrote X of The Times"', () => {
    expect(whoSaid('"A brute," wrote Vincent Canby of The New York Times.')).toBe('Vincent Canby of The New York Times');
  });

  it('reads "The Village Voice\'s Andrew Sarris believed" and ignores "felt Puzo"', () => {
    expect(whoSaid("The Village Voice's Andrew Sarris believed Brando was great, but felt Puzo and Coppola had erred.")).toBe('Andrew Sarris of The Village Voice');
    expect(whoSaid('Some felt Puzo and Coppola had made Michael too cold.')).toBeNull();
  });

  it('drops the AI\'s critic summary when there were no critics\' notes (it would be made up)', () => {
    const w = readProfile({ intro: 'A hitman.', arc: {}, praised: [{ text: 'menace', note: 1 }], criticised: [{ text: 'short', note: 1 }] }, 0);
    expect(w?.praised).toEqual([]);
    expect(w?.criticised).toEqual([]);
    expect(readProfile({ foo: 1 }, 2)).toBeNull();
    // a point must name a real note
    expect(readProfile({ intro: 'x', praised: [{ text: 'ok', note: 2 }, { text: 'made up', note: 7 }, 'no note'] }, 2)?.praised).toEqual(['ok']);
  });

  it('no-AI write-up uses the source sentences', () => {
    const w = plainWriteup({ film: { title: 'The Godfather', year: '1972', kind: 'movie', director: null, overview: null }, character: 'Luca Brasi', actor: 'Lenny Montana', plot: ['A', 'B', 'C'], characterArticle: null, casting: ['Montana was a wrestler.'], actorBio: null, critics: [] });
    expect(w.arc).toEqual({ introduction: 'A', rise: 'B', turningPoint: 'C', peak: '', ending: '' });
    expect(w.actorNote).toBe('Montana was a wrestler.');
    expect(w.facts).toEqual([]); // too short to be a fact
    expect(w.ai).toBe(false);
  });

  it('no-AI: five beats spread over a long plot, power moves from the other sentences', () => {
    const plot = ['Rocky arrives.', 'Rocky works for the gang.', 'Rocky kills Garuda.', 'Rocky rules the mines.', 'Rocky meets Reena.', 'Rocky defeats Adheera.', 'Rocky storms Parliament.', 'Rocky leaves.', 'Rocky sinks.'];
    const w = plainWriteup({ film: { title: 'KGF', year: '2022', kind: 'movie', director: null, overview: null }, character: 'Rocky', actor: 'Yash', plot, characterArticle: null, casting: [], trivia: ['It grossed ₹1,200 crore worldwide in its full theatrical run.'], actorBio: null, critics: [] });
    expect(w.arc).toEqual({ introduction: 'Rocky arrives.', rise: 'Rocky kills Garuda.', turningPoint: 'Rocky meets Reena.', peak: 'Rocky storms Parliament.', ending: 'Rocky sinks.' });
    expect(w.powerMoves.map(m => m.text)).toEqual(['Rocky rules the mines.', 'Rocky defeats Adheera.']);
    expect(w.facts).toEqual(['It grossed ₹1,200 crore worldwide in its full theatrical run.']);
    expect(sentences('The cast includes Yash, Vasishta N. Simha and A. R. Rahman. Filming began.')).toEqual(['The cast includes Yash, Vasishta N. Simha and A. R. Rahman.', 'Filming began.']);
  });

  it('reads the AI arc, power moves, traits and facts', () => {
    const w = readProfile({ intro: 'x', arc: { introduction: 'a', rise: 'b', turningPoint: 'c', peak: 'd', ending: 'e' }, supremacy: 's', powerMoves: [{ title: 'T', text: 'm' }, { title: 'empty' }], traits: ['Fearless — x', 3], facts: ['f'] }, 0);
    expect(w?.arc).toEqual({ introduction: 'a', rise: 'b', turningPoint: 'c', peak: 'd', ending: 'e' });
    expect(w?.powerMoves).toEqual([{ title: 'T', text: 'm' }]);
    expect(w?.traits).toEqual(['Fearless — x']);
    expect(w?.facts).toEqual(['f']);
    expect(w?.supremacy).toBe('s');
  });
});

import { filmArticleTitle } from './characters.service';
describe('Character Spotlight — the film article', () => {
  it('matches titles that differ only in punctuation', () => {
    expect(filmArticleTitle('K.G.F: Chapter 2', ['KGF: Chapter 2', 'KGF: Chapter 1'])).toBe('KGF: Chapter 2');
    expect(filmArticleTitle('The Godfather', ['The Godfather Part II', 'The Godfather (film)'])).toBe('The Godfather (film)');
    expect(filmArticleTitle('Vikram', ['Vikram (actor)', 'Vikram (2022 film)'])).toBe('Vikram (2022 film)');
  });
});

import { mentionsInContext } from './characters.util';
import { isCharacterArticle } from './characters.service';
describe('Character Spotlight — who did what', () => {
  const plot = 'Meanwhile, a body is found. A rising television star gets into a conflict with his girlfriend and beats her unconscious. To protect his reputation, he hires Eeswaran, who makes it seem as a murder committed by the perfume killer. Meanwhile, Inba advertises for a house help. Eeswaran arrives at Inba\'s home.';
  it('keeps the sentence that says who "he" is', () => {
    const m = mentionsInContext(plot, ['Eeswaran']);
    expect(m[0]).toBe('A rising television star gets into a conflict with his girlfriend and beats her unconscious. To protect his reputation, he hires Eeswaran, who makes it seem as a murder committed by the perfume killer.');
    expect(m[1]).toBe('Eeswaran arrives at Inba\'s home.');
  });
  it('rejects a film that shares the character’s name, accepts real character articles', () => {
    const scene = { title: 'Scene', year: '2026', director: 'Jithu Madhavan' };
    expect(isCharacterArticle('Eeswaran is a 2021 Indian Tamil-language action drama film directed by Suseenthiran. The film has many scenes.', scene)).toBe(false);
    expect(isCharacterArticle('Eeswaran is a fictional serial killer in the 2026 film Scene.', scene)).toBe(true);
    expect(isCharacterArticle('Eeswaran is a fictional character. He appears in many scenes of a 2021 film.', scene)).toBe(false); // "scenes" is not the film "Scene"
    expect(isCharacterArticle("Luca Brasi is a fictional character in Mario Puzo's 1969 novel The Godfather, as well as its 1972 film adaptation.", { title: 'The Godfather', year: '1972', director: 'Francis Ford Coppola' })).toBe(true);
  });
});
