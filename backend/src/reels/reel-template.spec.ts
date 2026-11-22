import { readTemplate, rhythmFor, shotsFrom, youtubeId } from './reel-template.util';
import { pickClips } from './auto-cut.util';

const meta = { id: '-0gjY77UtYQ', url: 'https://www.youtube.com/shorts/-0gjY77UtYQ', title: 'It’s Not About Money', channel: 'X', views: 22973858, film: 'The Dark Knight', model: 'gemini-3.5-flash', seconds: 61 };

describe('Reel templates from viral Shorts', () => {
  it('reads YouTube links', () => {
    expect(youtubeId('https://www.youtube.com/shorts/-0gjY77UtYQ')).toBe('-0gjY77UtYQ');
    expect(youtubeId('https://youtu.be/dQw4w9WgXcQ?t=3')).toBe('dQw4w9WgXcQ');
    expect(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=x')).toBe('dQw4w9WgXcQ');
    expect(youtubeId('https://www.instagram.com/reel/abc123/')).toBeNull();
  });

  it('turns cut times into shot lengths (merging near-duplicates)', () => {
    expect(shotsFrom([0, 3.2, 3.3, 5.6, 8.1], 10)).toEqual({ cuts: [0, 3.2, 5.6, 8.1], shots: [3.2, 2.4, 2.5, 1.9] });
    expect(shotsFrom([5, 2, 99, -1], 8)).toEqual({ cuts: [0, 2, 5], shots: [2, 3, 3] });
  });

  it('reads what the AI saw, checking every field', () => {
    const t = readTemplate({
      format: 'Clip-Edit', duration: 61, cuts: [0, 3.2, 5.6, 8.1, 10.5, 18.8],
      beats: [{ from: 0, to: 21, name: 'setup', what: 'Joker meets Lau' }, { from: 40, to: 61, name: 'payoff', what: 'the monologue' }, { from: 5, to: 2, name: 'x', what: 'bad' }],
      hook: { text: 'Not so crazy as you look', pattern: 'iconic line over a close-up' },
      captions: { font: 'POPPINS', weight: 'bold', case: 'title', color: '#fff', highlight: 'yellow', outline: true, position: 'bottom', size: 'huge', wordsPerCaption: 7 },
      texts: [{ at: 1, text: 'Not so crazy as you look.' }, { at: 99, text: 'late' }],
      fun: [{ at: 14.5, kind: 'sound', what: 'vine boom', mood: 'shock', search: 'vine boom' }, { at: 20, kind: 'dance', what: 'x', mood: 'joy' }],
      music: { kind: 'score', name: 'Why So Serious?', energy: 'high', drops: [40] },
      why: ['iconic scene'], tips: ['open on the line'],
    }, meta)!;
    expect(t.format).toBe('clip-edit');
    expect(t.shots).toEqual([3.2, 2.4, 2.5, 2.4, 8.3, 42.2]);
    expect(t.beats.map(b => b.name)).toEqual(['setup', 'payoff']);
    expect(t.captions).toMatchObject({ font: 'poppins', color: '#FFFFFF', highlight: null, outline: true, size: 'medium', wordsPerCaption: 7, case: 'title' });
    expect(t.texts[1].at).toBe(61);
    expect(t.fun).toEqual([
      { at: 14.5, kind: 'sound', what: 'vine boom', mood: 'shock', search: 'vine boom' },
      { at: 20, kind: 'sound', what: 'x', mood: '', search: '' },
    ]);
    expect(t.music).toMatchObject({ kind: 'score', name: 'Why So Serious?', drops: [40] });
  });

  it('refuses an answer that shows it never watched the video', () => {
    expect(readTemplate({ duration: 30, pace: 'fast' }, meta)).toBeNull();
    expect(readTemplate('nonsense', { ...meta, seconds: null })).toBeNull();
  });

  it('fits the rhythm to your Reel length', () => {
    const shots = [1, 1, 2, 2, 4];
    expect(rhythmFor({ shots, duration: 10 })).toEqual(shots);
    const twice = rhythmFor({ shots, duration: 10 }, 20);
    expect(twice).toEqual([2, 2, 4, 4, 8]);
    const half = rhythmFor({ shots: [0.5, 0.5, 6], duration: 7 }, 3.5);
    expect(half[0]).toBe(0.4); // never shorter than 0.4 s
    expect(rhythmFor({ shots: [5], duration: 5 })).toEqual([]);
    expect(rhythmFor({ shots: Array(80).fill(0.5), duration: 40 }).length).toBe(40);
  });

  it('cuts a trailer to the template’s rhythm — one clip per shot length, in order, never overlapping', () => {
    const cuts = Array.from({ length: 60 }, (_, i) => +(2 + i * 2.1).toFixed(2));
    const loudness = Array.from({ length: 280 }, (_, i) => ({ t: i * 0.5, db: -30 + 10 * Math.sin(i / 7) }));
    const lengths = [0.8, 0.8, 1.2, 2.5, 3, 0.6, 4];
    const clips = pickClips({ cuts, black: [], loudness }, 140, { count: 6, length: 2, style: 'action', skipStart: 4, skipEnd: 6, lengths });
    expect(clips.length).toBe(lengths.length);
    clips.forEach((c, i) => {
      expect(c.end - c.start).toBeCloseTo(lengths[i], 1);
      if (i) expect(c.start).toBeGreaterThanOrEqual(clips[i - 1].end);
      expect(c.start).toBeGreaterThanOrEqual(4);
      expect(c.end).toBeLessThanOrEqual(134);
    });
  });
});

import { planReel, plainScript, readScript, ReelTemplate } from './reel-template.util';
import { trailerReelArgs } from './trailer-reel.util';

describe('A Reel for your film, made from a template', () => {
  const t = readTemplate({
    format: 'talking-review', duration: 60, cuts: [0, 3, 10, 20, 30, 45],
    beats: [{ from: 0, to: 3, name: 'hook', what: 'title card' }, { from: 3, to: 30, name: 'setup', what: 'compare' }, { from: 30, to: 50, name: 'build', what: 'more' }, { from: 50, to: 60, name: 'payoff', what: 'end' }],
    captions: { font: 'poppins', wordsPerCaption: 4 }, texts: [{ at: 1, text: 'x' }],
    fun: [{ at: 20, kind: 'sound', what: 'vine boom', mood: 'shock', search: 'vine boom' }, { at: 40, kind: 'zoom', what: 'zoom in' }, { at: 55, kind: 'gif', what: 'Vadivelu laugh', mood: 'laugh', search: 'vadivelu' }],
  }, { ...meta, seconds: 60 }) as ReelTemplate;

  it('reads the script, dropping beats that don’t exist', () => {
    const s = readScript({ hook: 'Kara vs Asuran? #tamil', beats: [{ beat: 1, lines: ['Dhanush mass', 'Heist drama'] }, { beat: 9, lines: ['x'] }] }, t)!;
    expect(s.hook).toBe('Kara vs Asuran?');
    expect(s.beats).toEqual([{ beat: 1, lines: ['Dhanush mass', 'Heist drama'], say: [] }]);
    expect(readScript({}, t)).toBeNull();
  });

  it('places captions, GIFs, sounds and zooms on a Reel of another length', () => {
    const p = planReel(t, { hook: 'Hook line', beats: [{ beat: 1, lines: ['A', 'B'] }, { beat: 3, lines: ['Watch it!'] }] }, 30);
    expect(p.captions[0]).toEqual({ start: 0, end: 2, text: 'Hook line' });
    expect(p.captions.find(c => c.text === 'A')).toEqual({ start: 1.5, end: 5.5, text: 'A' });
    expect(p.captions.find(c => c.text === 'B')!.start).toBe(8.3);
    expect(p.captions.find(c => c.text === 'Watch it!')).toEqual({ start: 25, end: 29, text: 'Watch it!' });
    expect(p.fun.map(f => [f.kind, f.at])).toEqual([['sound', 10], ['gif', 27.5]]);
    expect(p.zooms).toEqual([20]);
  });

  it('writes plain captions from the film’s facts without AI', () => {
    const s = plainScript(t, { title: 'Kara', year: '2026', genres: ['Crime'], tagline: 'Staying dangerous is the only way', overview: 'A thief returns to crime. A cop closes in.', cast: ['Dhanush'] });
    expect(s.hook).toBe('Kara (2026) — Crime');
    expect(s.beats.map(b => b.lines[0])).toEqual(['Staying dangerous is the only way', 'A thief returns to', 'Kara — watch it!']);
  });

  it('renders captions, GIF panels, sounds and zooms over the trailer shots', () => {
    const args = trailerReelArgs('t.mp4', {
      clips: [{ start: 1, end: 3 }, { start: 5, end: 8 }], framing: 'fill', audio: 'trailer', hasTrailerAudio: true, trailerVolume: 1, fadeOut: 0.5,
      captions: [{ path: 'c0.png', start: 0, end: 2 }], zooms: [3],
      fun: [{ kind: 'sound', file: 'boom.mp3', at: 1, volume: 1 }, { kind: 'panel', file: 'g.webm', at: 2, dur: 1.5, x: 60, y: 600, w: 960, h: 720, video: true }],
    }, 'out.mp4');
    const fc = args[args.indexOf('-filter_complex') + 1];
    expect(args.filter(a => a === '-i')).toHaveLength(5); // 2 clips + caption + sound + GIF
    expect(fc).toContain("enable='between(t,0.00,2.00)'");
    expect(fc).toContain('between(t,3.00,3.50)');
    expect(fc).toContain('adelay=1000|1000');
    expect(fc).toContain("enable='between(t,2.00,3.50)'");
    expect(fc).toMatch(/\[clipv\]\[clipa2\]|\[clipv\]null\[vout\]/);
  });
});
describe('A Reel from a template — readable captions', () => {
  it('keeps each caption up ≥ 1.5 s, dropping extra lines in a short beat', () => {
    const t = readTemplate({ duration: 60, cuts: [0, 10, 30], beats: [{ from: 0, to: 54, name: 'setup', what: 'a' }, { from: 54, to: 60, name: 'payoff', what: 'b' }] }, { ...meta, seconds: 60 }) as ReelTemplate;
    const p = planReel(t, { hook: '', beats: [{ beat: 1, lines: ['one', 'two', 'three'] }] }, 30);
    expect(p.captions.map(c => c.text)).toEqual(['one']); // the beat is 2.8 s on a 30 s Reel: room for one readable line
    p.captions.forEach(c => expect(c.end - c.start).toBeGreaterThanOrEqual(1.5));
  });
});
