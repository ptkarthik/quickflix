import { ShortInput, plainChecks, postSentences, readShort, shortDescription, shortTitle } from './short-kit.util';

const input: ShortInput = {
  kind: 'release', caption: '', slideTexts: [], handle: '@me',
  facts: [{ text: 'Platform: Netflix (India), streaming from 5 December 2026', source: 'Netflix India (official)', url: 'https://netflix.com/x' }, { text: 'Language: Tamil', source: 'TMDB' }],
  whereToWatch: 'Netflix — from 5 Dec 2026', film: { title: 'Maharaja', year: '2024', director: 'Nithilan Saminathan' },
};

describe('YouTube Shorts from posts — the check', () => {
  it('takes the statements of a post, not hashtags, follows or source lines', () => {
    const s = postSentences('Maharaja streams on Netflix from 5 December. A must-watch thriller!\n#Maharaja #Netflix\nFollow @me for more\nSources: TMDB', ['WHERE TO WATCH']);
    expect(s).toEqual(['Maharaja streams on Netflix from 5 December.', 'A must-watch thriller!', 'WHERE TO WATCH']);
  });
  it('flags a figure the sources don’t have, even when the AI says "supported"', () => {
    const list = ['Maharaja streams on Netflix from 5 December.', 'It collected 100 crore in 3 days.', 'A must-watch thriller!', 'It is the best film of the year.'];
    const r = readShort({ checks: [{ n: 1, verdict: 'supported', fact: 1 }, { n: 2, verdict: 'supported', fact: 1 }, { n: 3, verdict: 'opinion' }, { n: 4, verdict: 'unsupported' }], title: 'Maharaja on Netflix', summary: 'Where to watch Maharaja.' }, list, input)!;
    expect(r.checks.map(c => c.verdict)).toEqual(['backed', 'check', 'opinion', 'check']);
    expect(r.checks[0].source).toBe('Netflix India (official)');
    expect(r.title).toBe('Maharaja on Netflix');
  });
  it('no AI: figures decide', () => {
    expect(plainChecks(['Streaming from 5 December 2026.', 'Out on 9 January.', 'Loved it.'], input).map(c => c.verdict)).toEqual(['backed', 'check', 'opinion']);
  });
  it('writes the description: summary, sources & credits, where to watch, hashtags, follow', () => {
    const d = shortDescription({ ...input, hashtags: ['#OTTRelease'] }, 'Where to watch Maharaja this week.');
    expect(d.split('\n')[0]).toBe('Where to watch Maharaja this week.');
    expect(d).toContain('Sources & credits:\n• Netflix India (official) — https://netflix.com/x\n• TMDB');
    expect(d).toContain('Maharaja (2024) · Directed by Nithilan Saminathan');
    expect(d).toContain('Where to watch: Netflix — from 5 Dec 2026');
    expect(d).toContain('Follow @me on Instagram');
    expect(d).toMatch(/#Shorts #OTTRelease #Maharaja/);
    expect(shortTitle('Maharaja on Netflix #shorts')).toBe('Maharaja on Netflix #Shorts');
  });
});
