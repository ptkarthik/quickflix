import { FADE, bookendArgs, bookendTiming, cleanCard } from './bookend.util';
import { HOOK_PROMPT, STORY_PROMPT, readHookFilms, readHooks, readStory } from './hooks.util';

describe('bookend (hook cover + ending card)', () => {
  it('cards over the Reel keep its length; added cards lengthen it (minus the cross-fade)', () => {
    expect(bookendTiming({ cover: { file: 'c', secs: 2, mode: 'over' }, end: { file: 'e', secs: 2.5, mode: 'over' }, duration: 20, hasAudio: true }).total).toBe(20);
    const t = bookendTiming({ cover: { file: 'c', secs: 2, mode: 'add' }, end: { file: 'e', secs: 2.5, mode: 'add' }, duration: 20, hasAudio: true });
    expect(t.total).toBeCloseTo(20 + 2 - FADE + 2.5 - FADE, 3);
    expect(t.lead).toBeCloseTo(2 - FADE, 3);
  });

  it('the Instagram cover frame sits on the hook cover; none without a cover', () => {
    expect(bookendTiming({ cover: { file: 'c', secs: 2, mode: 'over' }, duration: 10, hasAudio: true }).coverAt).toBe(1);
    expect(bookendTiming({ cover: { file: 'c', secs: 4, mode: 'add' }, duration: 10, hasAudio: true }).coverAt).toBe(1.2);
    expect(bookendTiming({ end: { file: 'e', secs: 2, mode: 'over' }, duration: 10, hasAudio: true }).coverAt).toBeNull();
  });

  it('an "over" card never hides more than about half of a short Reel', () => {
    expect(cleanCard({ file: 'c', secs: 5, mode: 'over' }, 4)!.secs).toBe(1.5);
    expect(cleanCard({ file: 'c', secs: 99, mode: 'add' }, 4)!.secs).toBe(5);
  });

  it('sound moves after an added cover; a silent Reel gets a quiet track', () => {
    const a = bookendArgs('r.mp4', { cover: { file: 'c.jpg', secs: 2, mode: 'add' }, duration: 10, hasAudio: true }, 'o.mp4').join(' ');
    expect(a).toContain('adelay=1650|1650');
    const b = bookendArgs('r.mp4', { end: { file: 'e.jpg', secs: 2, mode: 'over' }, duration: 10, hasAudio: false }, 'o.mp4').join(' ');
    expect(b).toContain('anullsrc');
    expect(b).not.toContain('[0:a]');
  });
});

describe('hook lines', () => {
  it('reads films and keeps only titled ones', () => {
    expect(readHookFilms([{ title: 'Vikram', genres: 'Action' }, { title: '' }, null])).toEqual([{ title: 'Vikram', year: '', genres: 'Action', tagline: '', overview: '', platform: '' }]);
  });
  it('reads the AI answer, dropping hashtags', () => {
    const r = readHooks({ hooks: [{ text: 'Indha padam paathingala? #mustwatch', sub: 'Mass action' }, 'Plain line', { text: '' }], endings: ["Don't miss it!", ''] });
    expect(r.hooks).toEqual([{ text: 'Indha padam paathingala?', sub: 'Mass action' }, { text: 'Plain line', sub: '' }]);
    expect(r.endings).toEqual(["Don't miss it!"]);
  });
  it('the prompt carries the tagline (how the makers sell the film)', () => {
    expect(HOOK_PROMPT([{ title: 'Amélie', tagline: 'She’ll change your life.' }])).toContain('Official tagline: She’ll change your life.');
  });
});

describe('story slides', () => {
  it('reads the AI answer per film, trimming lists and hashtags', () => {
    const r = readStory({ films: [{ story: 'A cop hunts a masked gang.', highlights: ['Mass BGM #anirudh', '', 'Interval block', 'Climax', 'Extra'], why: 'Pure cinema.', audience: 'Action fans', feel: ['🔥 Mass', '😱 Shock'] }, { story: 'x' }] }, 1);
    expect(r).toHaveLength(1);
    expect(r[0].highlights).toEqual(['Mass BGM', 'Interval block', 'Climax', 'Extra']);
    expect(r[0].feel).toEqual(['🔥 Mass', '😱 Shock']);
  });
  it('a broken answer gives empty slides, not a crash', () => {
    expect(readStory('nonsense', 2)).toEqual([]);
    expect(readStory({ films: [null] }, 2)).toEqual([{ story: '', highlights: [], why: '', audience: '', feel: [] }]);
  });
  it('the prompt lists every film with its facts', () => {
    const p = STORY_PROMPT([{ title: 'Vikram', year: '2022', genres: 'Action' }, { title: 'Amélie', tagline: 'She’ll change your life.' }]);
    expect(p).toContain('1. "Vikram" (2022) — Action');
    expect(p).toContain('Official tagline: She’ll change your life.');
  });
});
