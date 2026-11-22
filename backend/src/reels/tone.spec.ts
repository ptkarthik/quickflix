import { SYNTH } from './fun.util';
import { DIRECTOR_PROMPT, TONES, TONE_RULES, applyTone, readDirector } from './tone.util';

const f = (at: number, mood: string, strength = 2, gifQuery?: string, text = 'x') => ({ at, mood, strength, text, why: '', gifQuery }) as any;

describe('the director keeps reactions in the tone of the film', () => {
  it('an emotional film gets no comedy: laughs are dropped, comedy GIF searches refused, sounds are soft', () => {
    const out = applyTone([f(3, 'laugh', 3, 'vadivelu laugh'), f(12, 'love', 3, 'santhanam comedy'), f(25, 'sad', 2, 'indian emotional tears'), f(40, 'shock', 1)], 'emotional');
    expect(out.map(x => x.mood)).toEqual(['love', 'sad', 'hype']);
    expect(out[0].gifQuery).toBeUndefined(); // a comedian's GIF on a moving moment → refused
    expect(out[0].gifQueries).toEqual(expect.arrayContaining(['indian heart touching']));
    expect(out[1].gifQuery).toBe('indian emotional tears');
    expect(out[0].sound).toBe('syn-in-veena');
    expect(out[2].sound).toBe(''); // a light accent stays silent in a quiet tone
    expect(out[2].text).toBe(''); // the word was written for another mood
  });

  it('comedy and mass keep the fun, closer together', () => {
    const fun = [f(2, 'laugh', 2, 'vadivelu laugh'), f(7, 'cringe'), f(12, 'hype', 3)];
    expect(applyTone(fun, 'comedy')).toHaveLength(3);
    expect(applyTone(fun, 'comedy')[0].gifQuery).toBe('vadivelu laugh');
    expect(applyTone(fun, 'mass').map(x => x.mood)).toEqual(['laugh', 'hype']);
  });

  it('thins out reactions that are too close — the stronger one stays', () => {
    expect(applyTone([f(10, 'love', 1), f(14, 'love', 3), f(30, 'win', 2)], 'emotional').map(x => x.at)).toEqual([14, 30]);
  });

  it('every sound a tone uses exists', () => {
    const ids = new Set(SYNTH.map(s => s.id));
    for (const t of TONES) for (const list of Object.values(TONE_RULES[t].sounds)) for (const id of list || []) expect(ids.has(id)).toBe(true);
  });

  it('reads the director answer and tells it about the films', () => {
    const d = readDirector({ tone: 'serious', why: 'a classic', moments: [{ at: 5.2, mood: 'win', strength: 3, text: 'Classic!', gif: 'rajinikanth salute' }, { at: 'x', mood: 'win' }, { at: 9, mood: 'nope' }] }, 60);
    expect(d).toMatchObject({ tone: 'serious', moments: [{ at: 5.2, mood: 'win', strength: 3, gifQuery: 'rajinikanth salute' }] });
    expect(readDirector({ tone: 'silly' }, 60)).toBeNull();
    const p = DIRECTOR_PROMPT({ films: [{ title: 'The Godfather', year: '1972', genres: ['Drama', 'Crime'] }], sentences: [{ start: 1, end: 3, text: 'Classic padam', keep: true, why: 'ok', film: 1 }], language: 'Tamil', script: 'latin' });
    expect(p).toContain('The Godfather (1972) — Drama, Crime');
    expect(p).toContain('[1–3] Classic padam');
  });
});

describe('GIF search results must match what was asked', () => {
  const { matchingHits } = jest.requireActual('./fun.util');
  const h = (title: string) => ({ id: title, title, preview: '', kind: 'gifs' });
  it('keeps titles with the actor or the feeling, best first; drops unrelated ones', () => {
    const hits = [h('Happy Indian Cricket GIF'), h('Rajinikanth Style GIF'), h('Salute Respect GIF by Rajinikanth'), h('Episode 1 Video GIF by Hotstar')];
    expect(matchingHits('rajinikanth respect salute', hits).map((x: { title: string }) => x.title)).toEqual(['Salute Respect GIF by Rajinikanth', 'Rajinikanth Style GIF']);
    expect(matchingHits('indian standing ovation', hits)).toEqual([]);
  });
});
