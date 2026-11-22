import { LENGTHS, buildFacts, cleanRole, creditsFrom, joinQuotes, matchFact, numbersIn, unsupportedName, plainPoints, pointsText, readLang, readLength, readPoints, sectionPlan, unsupportedNumber } from './talking-points.util';

describe('Reel talking points — fact checks', () => {
  const facts = buildFacts({
    title: 'The Godfather', kind: 'movie', credits: null, tmdbUrl: null, overview: null, critics: [], ratings: { imdb: '9.2/10', awards: 'Won 3 Oscars. 31 wins & 31 nominations total' },
    wiki: { url: 'https://en.wikipedia.org/wiki/The_Godfather', sections: { production: ['Bart offered Puzo a $12,500 option for the work.', 'Paramount found a sixty-page manuscript.'], reception: ['It became the highest-grossing film of 1972.'], boxoffice: ['It became the highest-grossing film of 1972.'] } },
  });

  it('reads the numbers a line states', () => {
    expect(numbersIn('Puzo got a $12,500 option')).toEqual(['12500']);
    expect(numbersIn('Won three Oscars and 9.2 on IMDb')).toEqual(expect.arrayContaining(['3', '9.2']));
    expect(numbersIn('a sixty-page manuscript')).toEqual(['60']);
    expect(numbersIn('Spend 25 seconds on this')).toEqual([]);
  });

  it('drops a pointer whose number no source gives, keeps framing numbers', () => {
    expect(unsupportedNumber('Won 11 Oscars', facts)).toBe(true);
    expect(unsupportedNumber('Won five Oscars', facts)).toBe(true);
    expect(unsupportedNumber('Won three Oscars', facts)).toBe(false);
    expect(unsupportedNumber('Paramount paid only 12,500 dollars', facts)).toBe(false);
    expect(unsupportedNumber('The #1 gangster film — 3 reasons why', facts)).toBe(false);
    expect(unsupportedNumber('Released in 1972', facts, ['1972'])).toBe(false);
    expect(unsupportedNumber('Made 900 crore worldwide', facts)).toBe(true);
  });

  it('finds the source of a pointer the AI forgot to cite', () => {
    expect(matchFact('Paramount paid only $12,500 for the rights', facts)?.source.label).toBe('Wikipedia');
    expect(matchFact('Pure cinema, a must-watch', facts)).toBeNull();
  });

  it('drops names no source mentions, keeps names from the sources', () => {
    expect(unsupportedName('Created by Arunraja Kamaraj of Nenjuku Needhi fame', facts, 'Label')).toBe(true);
    expect(unsupportedName('Paramount bought Puzo’s book cheaply', facts, 'The Godfather')).toBe(false);
    expect(unsupportedName('Watching The Godfather on Netflix tonight', facts, 'The Godfather')).toBe(false);
    expect(unsupportedName('Directed like a Christopher Nolan film', facts, 'The Godfather')).toBe(true);
  });

  it('for a new film without reviews: no claims about critics, and the reception part asks for your own take', () => {
    const fresh = buildFacts({ title: 'Kaaviya Kaadhal', kind: 'movie', credits: null, tmdbUrl: 'https://www.themoviedb.org/movie/1', overview: 'A quirky romance.', wiki: null, critics: [], ratings: {} });
    const r = readPoints({
      hooks: ['Have you seen it?', 'Critics are calling it the best romance', 'POV: date night sorted', 'One for the romantics', 'If you liked Asuran, watch this', 'இது semma padam'],
      sections: [
        { id: 'premise', points: [{ text: 'A quirky romance', facts: ['F1'] }] },
        { id: 'story', points: ['Simple, sweet writing'] },
        { id: 'performances', points: ['The lead pair’s chemistry'] },
        { id: 'characters', points: ['The best friend'] },
        { id: 'craft', points: ['The songs'] },
        { id: 'reception', points: [{ text: 'Critics praising the balanced tone', facts: ['F1'] }, 'Audiences find it relatable', 'Crowds are loving the chemistry', 'Why is everyone suddenly talking about it?'], say: 'First day crowd reaction semma positive' },
        { id: 'verdict', points: ['Weekend watch'] },
      ],
    }, fresh, 180, [], 'Kaaviya Kaadhal')!;
    expect(r.hooks.map(h => h.text)).toEqual(['Have you seen it?', 'POV: date night sorted', 'One for the romantics']);
    const rec = r.sections.find(s => s.id === 'reception')!;
    expect(rec.points[0].text).toMatch(/^Your take/);
    expect(rec.say).toBeUndefined();
  });

  it('puts a critic’s quote back together when it spans sentences', () => {
    expect(joinQuotes(['He wrote, "Kara doesn\'t reinvent anything.', 'It\'s skillful execution".', 'Next sentence.'])).toEqual([
      'He wrote, "Kara doesn\'t reinvent anything. It\'s skillful execution".', 'Next sentence.',
    ]);
  });

  it('lists a sentence once even when two sections have it', () => {
    expect(facts.filter(f => f.text.includes('highest-grossing')).length).toBe(1);
  });
});

const godfather = {
  title: 'The Godfather', overview: 'Spanning the years 1945 to 1955, a chronicle of the fictional Italian-American Corleone crime family.', tagline: 'An offer you can’t refuse.',
  runtime: 175, genres: [{ name: 'Drama' }, { name: 'Crime' }],
  keywords: { keywords: [{ name: 'mafia' }, { name: 'patriarch' }] },
  credits: {
    cast: [
      { name: 'Marlon Brando', character: 'Don Vito Corleone' },
      { name: 'Al Pacino', character: 'Michael Corleone' },
      { name: 'Someone', character: 'Himself' },
    ],
    crew: [
      { name: 'Francis Ford Coppola', job: 'Director' }, { name: 'Francis Ford Coppola', job: 'Screenplay' }, { name: 'Mario Puzo', job: 'Screenplay' },
      { name: 'Nino Rota', job: 'Original Music Composer' }, { name: 'Gordon Willis', job: 'Director of Photography' },
    ],
  },
};

describe('Reel talking points', () => {
  it('splits every Reel length into parts that add up to it', () => {
    for (const len of LENGTHS) expect(sectionPlan(len).reduce((s, p) => s + p.seconds, 0)).toBe(len);
    expect(sectionPlan(180).map(s => s.id)).toEqual(['hook', 'premise', 'story', 'performances', 'characters', 'craft', 'trivia', 'reception', 'verdict', 'cta']);
    expect(sectionPlan(60).map(s => s.id)).not.toContain('trivia');
  });

  it('reads length and language safely', () => {
    expect(readLength('90')).toBe(90);
    expect(readLength(45)).toBe(180);
    expect(readLang('en')).toBe('en');
    expect(readLang('xx')).toBe('mix');
    expect(cleanRole('Narrator (voice) / Old Man')).toBe('Narrator');
  });

  it('reads TMDB credits (movie and series)', () => {
    const c = creditsFrom(godfather, 'movie');
    expect(c.directors).toEqual(['Francis Ford Coppola']);
    expect(c.writers).toEqual(['Francis Ford Coppola', 'Mario Puzo']);
    expect(c.music).toEqual(['Nino Rota']);
    expect(c.cast).toEqual([{ actor: 'Marlon Brando', character: 'Don Vito Corleone' }, { actor: 'Al Pacino', character: 'Michael Corleone' }]);
    const tv = creditsFrom({
      created_by: [{ name: 'Vince Gilligan' }], number_of_seasons: 5, number_of_episodes: 62, episode_run_time: [47], networks: [{ name: 'AMC' }],
      aggregate_credits: { cast: [{ name: 'Bryan Cranston', roles: [{ character: 'Walter White', episode_count: 62 }] }], crew: [{ name: 'Dave Porter', jobs: [{ job: 'Original Music Composer' }] }] },
    }, 'tv');
    expect(tv.directors).toEqual(['Vince Gilligan']);
    expect(tv.cast[0]).toEqual({ actor: 'Bryan Cranston', character: 'Walter White' });
    expect(tv.music).toEqual(['Dave Porter']);
    expect(tv.seasons).toBe(5);
  });

  const facts = buildFacts({
    title: 'The Godfather', kind: 'movie', credits: creditsFrom(godfather, 'movie'), tmdbUrl: 'https://www.themoviedb.org/movie/238', overview: null,
    wiki: { url: 'https://en.wikipedia.org/wiki/The_Godfather', sections: { production: ['Paramount wanted a cheaper film.'], legacy: ['It is regarded as one of the greatest films ever made.'] } },
    critics: [{ outlet: 'Chicago Sun-Times', critic: 'Roger Ebert', line: 'A film of greatness', rating: '4/4', url: 'https://example.org/r' }],
    ratings: { imdb: '9.2/10', awards: 'Won 3 Oscars' },
  });

  it('numbers the facts and keeps each source', () => {
    expect(facts[0]).toMatchObject({ id: 'F1', topic: 'premise', source: { label: 'TMDB' } });
    expect(facts.find(f => f.text === 'Music by Nino Rota')?.topic).toBe('music');
    expect(facts.find(f => f.topic === 'legacy')?.source.url).toBe('https://en.wikipedia.org/wiki/The_Godfather#Legacy');
    expect(facts.find(f => f.topic === 'reception')?.text).toContain('Roger Ebert (Chicago Sun-Times)');
    expect(facts.find(f => f.topic === 'awards')?.text).toBe('Won 3 Oscars');
  });

  it('keeps AI pointers with real fact ids and drops ones citing facts it was never given', () => {
    const music = facts.find(f => f.text === 'Music by Nino Rota')!;
    const raw = {
      hooks: [{ text: 'Why is this still the #1 gangster film?', style: 'question' }, { text: 'Every gangster film copies this one', style: 'bold claim' }, { text: 'Unpopular opinion: it’s slow — and that’s why it works', style: 'unpopular opinion' }],
      sections: [
        { id: 'premise', points: [{ text: 'A family business — and the son who never wanted it', facts: [] }], say: 'Oru family, oru business… #mafia' },
        { id: 'story', points: [{ text: 'Screenplay = a template for many films since' }, { text: 'Won 11 Oscars', facts: ['F99'] }] },
        { id: 'performances', points: [{ text: 'Brando’s quiet menace', facts: ['F5'] }] },
        { id: 'characters', points: ['Michael’s transformation'] },
        { id: 'craft', points: [{ text: 'Rota’s theme — instantly recognisable', facts: [music.id] }] },
        { id: 'verdict', points: ['Must watch for anyone who loves cinema'] },
      ],
    };
    const r = readPoints(raw, facts, 180)!;
    expect(r.hooks).toHaveLength(3);
    expect(r.hooks[0].text).toBe('Why is this still the #1 gangster film?');
    const story = r.sections.find(s => s.id === 'story')!;
    expect(story.points.map(p => p.text)).toEqual(['Screenplay = a template for many films since']); // the invented "11 Oscars" is gone
    expect(r.sections.find(s => s.id === 'craft')!.points[0].source?.label).toBe('TMDB');
    expect(r.sections.find(s => s.id === 'premise')!.say).toBe('Oru family, oru business…');
    expect(r.sections.map(s => s.id)).toEqual(sectionPlan(180).map(s => s.id)); // every part, in order, even empty ones
  });

  it('refuses an AI answer that is mostly empty', () => {
    expect(readPoints({ hooks: [{ text: 'Watch it' }], sections: [] }, facts, 180)).toBeNull();
    expect(readPoints('nonsense', facts, 90)).toBeNull();
  });

  it('builds true pointers without AI, for every part', () => {
    const p = plainPoints({ title: 'The Godfather', year: 1972, kind: 'movie', length: 180, credits: creditsFrom(godfather, 'movie'), facts });
    expect(p.hooks.length).toBeGreaterThanOrEqual(5);
    expect(p.hooks.some(h => h.text.includes('Marlon Brando as Don Vito Corleone'))).toBe(true);
    for (const s of p.sections) expect(s.points.length).toBeGreaterThan(0);
    expect(p.sections.find(s => s.id === 'performances')!.points[0]).toMatchObject({ text: 'Marlon Brando plays Don Vito Corleone', source: { label: 'TMDB' } });
    expect(p.sections.find(s => s.id === 'trivia')!.points[0].text).toBe('Paramount wanted a cheaper film.');
    const short = plainPoints({ title: 'X', year: null, kind: 'tv', length: 60, credits: null, facts: [] });
    expect(short.sections.map(s => s.id)).toEqual(sectionPlan(60).map(s => s.id));
  });

  it('exports as plain text for notes / teleprompter', () => {
    const p = plainPoints({ title: 'The Godfather', year: 1972, kind: 'movie', length: 90, credits: creditsFrom(godfather, 'movie'), facts });
    const txt = pointsText({ ...p, title: 'The Godfather', year: 1972, kind: 'movie', length: 90, lang: 'mix', builtAt: '', ai: false, reelRefs: [], facts: [], sources: [{ label: 'TMDB', url: 'https://www.themoviedb.org/movie/238' }], notes: [] });
    expect(txt).toContain('The Godfather (1972) — Reel talking points (~90 s)');
    expect(txt).toContain('PERFORMANCES — ~16s');
    expect(txt).toContain('- TMDB: https://www.themoviedb.org/movie/238');
  });
});

describe('Reel talking points — Tamil', () => {
  const facts = buildFacts({ title: 'Kara', kind: 'movie', credits: null, tmdbUrl: null, overview: 'A thief returns to crime.', wiki: null, critics: [], ratings: {} });
  const raw = (line: string) => ({
    hooks: ['இந்த படம் பார்த்தீங்களா?', 'POV: weekend sorted', 'Kara — must watch', line],
    sections: ['premise', 'story', 'performances', 'characters', 'craft', 'verdict'].map(id => ({ id, points: [line] })),
  });
  it('keeps Tamil script only when Tamil was asked for', () => {
    expect(readLang('ta')).toBe('ta');
    expect(readPoints(raw('கதை சுவாரஸ்யமா இருக்கு'), facts, 180, [], 'Kara', 'ta')!.sections.find(s => s.id === 'premise')!.points[0].text).toBe('கதை சுவாரஸ்யமா இருக்கு');
    expect(readPoints(raw('கதை சுவாரஸ்யமா இருக்கு'), facts, 180, [], 'Kara', 'mix')).toBeNull();
  });
  it('drops Tamil claims about critics / collections when no source has them', () => {
    const r = readPoints({ ...raw('கதை சுவாரஸ்யமா இருக்கு'), sections: [...raw('கதை சுவாரஸ்யமா இருக்கு').sections, { id: 'reception', points: ['விமர்சகர்கள் பாராட்டினர்', 'வசூல் சாதனை'] }] }, facts, 180, [], 'Kara', 'ta')!;
    expect(r.sections.find(s => s.id === 'reception')!.points[0].text).toMatch(/^Your take/);
  });
});

import { aboutTitle } from './talking-points.service';
describe('Reel talking points — which Shorts are about the title', () => {
  const people = ['Dhanush', 'Mamitha Baiju', 'Vignesh Raja'];
  it('needs the name as whole words, plus context for a short common name', () => {
    expect(aboutTitle('aaj ham dono ne achha kaam kara.. #shorts', 'Kara', 2026, people)).toBe(false);
    expect(aboutTitle('Karamazov brothers explained', 'Kara', 2026, people)).toBe(false);
    expect(aboutTitle('Kara Dhanush mass scene 🔥', 'Kara', 2026, people)).toBe(true);
    expect(aboutTitle('Kara movie review in 60 seconds', 'Kara', null, people)).toBe(true);
    expect(aboutTitle('"It\'s Not About Money" | The Dark Knight #shorts', 'The Dark Knight', 2008, [])).toBe(true);
    expect(aboutTitle('Dark Knight rises edit', 'The Dark Knight', 2008, [])).toBe(false);
  });
});
describe('Reel talking points — Shorts: the year alone is not enough', () => {
  it('drops same-name videos from other countries', () => {
    expect(aboutTitle('Kara paraya ortak olmak istedi! || The Get Out (2026)', 'Kara', 2026, ['Dhanush'])).toBe(false);
    expect(aboutTitle('Itishree Kara #funny #2026 #sambalpuri', 'Kara', 2026, ['Dhanush'])).toBe(false);
  });
});
