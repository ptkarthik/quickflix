import { KENNEY_PACKS, SOUND_MOODS, SYNTH, funGraph, kenneyEntry, mapTime, notoEntry } from './fun.util';
import { cleanPlan, finalArgs } from './talk-reel.util';

describe('Reel fun library', () => {
  it('maps a moment in the recording onto the cut Reel', () => {
    const pieces = [{ start: 1, end: 4 }, { start: 6, end: 9 }];
    expect(mapTime(2, pieces)).toBe(1);
    expect(mapTime(7.5, pieces)).toBe(4.5);
    expect(mapTime(5, pieces)).toBe(3); // in a cut-out pause → start of the next piece
    expect(mapTime(0.2, pieces)).toBe(0);
    expect(mapTime(12, pieces)).toBeNull();
  });

  it('names Kenney files and skips footsteps / violent lines / previews', () => {
    const vo = KENNEY_PACKS.find(p => p.slug === 'voiceover-pack')!;
    expect(kenneyEntry(vo, 'Voiceover Pack/Audio/Female/game_over.ogg')).toMatchObject({ name: 'Game over (female)', kind: 'sound', tags: expect.arrayContaining(['fail']) });
    expect(kenneyEntry(vo, 'Audio/kill_him.ogg')).toBeNull();
    expect(kenneyEntry(KENNEY_PACKS[2], 'Audio/footstep_wood_001.ogg')).toBeNull();
    expect(kenneyEntry(vo, 'Preview.ogg')).toBeNull();
    expect(kenneyEntry(vo, 'License.txt')).toBeNull();
  });

  it('turns Noto emoji into stickers with moods, without skin-tone copies', () => {
    expect(notoEntry({ codepoint: '1f602', tags: [':joy:'], categories: ['Smileys and emotions'] })).toMatchObject({ id: 'e-1f602', name: 'Joy', tags: expect.arrayContaining(['laugh']) });
    expect(notoEntry({ codepoint: '1f44d_1f3fb', tags: [':thumbs-up:'] })).toBeNull();
  });

  it('every mood sound exists', () => {
    const ids = new Set(SYNTH.map(s => s.id));
    for (const list of Object.values(SOUND_MOODS)) for (const id of list) expect(ids.has(id)).toBe(true);
  });

  it('places stickers with a pop-in and mixes sounds at their moment', () => {
    const g = funGraph([
      { kind: 'sticker', file: 'e.webm', at: 2, dur: 1.5, x: 0.5, y: 0.3, size: 380, video: true },
      { kind: 'sound', file: 'b.mp3', at: 2.25, volume: 0.8 },
    ], 5, '[hv]', '[voice0]');
    expect(g.args).toEqual(['-c:v', 'libvpx-vp9', '-stream_loop', '-1', '-t', '1.50', '-i', 'e.webm', '-i', 'b.mp3']);
    const fc = g.filters.join(';');
    expect(fc).toContain('[5:v]format=rgba,setpts=PTS-STARTPTS+2.00/TB');
    expect(fc).toContain("enable='between(t,2.00,3.50)'");
    expect(fc).toContain('adelay=2250|2250');
    expect(fc).toContain('[voice0][fs1]amix=inputs=2');
    expect(g.next).toBe(7);
  });

  it('final pass: effects come after the hook, music after the effects', () => {
    const a = finalArgs({ pieces: ['a.mp4'], hook: 'h.png', hookSeconds: 3, music: 'm.mp3', musicStart: 0, musicVolume: 0.1, total: 8, outroSeconds: 0,
      fun: [{ kind: 'sound', file: 's.mp3', at: 1, volume: 1 }] }, 'o.mp4');
    const fc = a[a.indexOf('-filter_complex') + 1];
    expect(fc).toContain('[2:a]aresample'); // the sound effect
    expect(fc).toContain('[3:a]aresample'); // music
    expect(fc).toContain('[fxa]anull[voice]');
  });

  it('keeps the AI funny moments clean and spaced out', () => {
    const p = cleanPlan({ sentences: [{ start: 0, end: 5, text: 'hi' }], fun: [{ at: 3, mood: 'shock', text: 'WAIT WHAT' }, { at: 4, mood: 'laugh' }, { at: 9, mood: 'nonsense' }] }, 20, 0);
    expect(p.fun).toEqual([{ at: 3, mood: 'shock', text: 'WAIT WHAT', why: '', strength: 2 }, { at: 9, mood: 'laugh', text: '', why: '', strength: 2 }]);
  });
});

describe('GIPHY + film stills', () => {
  it('reads GIPHY search results and drops broken ones', () => {
    const { giphyHits } = jest.requireActual('./fun.util');
    expect(giphyHits({ data: [{ id: 'abc123XYZ', title: 'Tea laugh', images: { fixed_width_small: { url: 'https://media.giphy.com/x.gif' } } }, { id: '../x', images: {} }, null] }, 'gifs'))
      .toEqual([{ id: 'abc123XYZ', title: 'Tea laugh', preview: 'https://media.giphy.com/x.gif', kind: 'gifs' }]);
    expect(giphyHits(null, 'gifs')).toEqual([]);
  });

  it('spreads shots over different stills', () => {
    const { stillClips, stillsArgs } = jest.requireActual('./multi-trailer.util');
    expect(stillClips(10, 2.4, 3, 2.5)).toEqual([{ start: 0.05, end: 2.55 }, { start: 7.25, end: 9.75 }, { start: 14.45, end: 16.95 }]);
    expect(stillClips(2, 2.4, 5, 4)).toEqual([{ start: 0.05, end: 4.05 }, { start: 2.45, end: 4.8 }]);
    const a = stillsArgs(['a.jpg', 'b.jpg'], 2.4, 'o.mp4');
    expect(a.filter((x: string) => x === '-i')).toHaveLength(2);
    expect(a[a.indexOf('-filter_complex') + 1]).toContain('concat=n=2:v=1:a=0');
  });
});

describe('Sound pack splitter', () => {
  const { parseSilences, packPieces, readPackTags } = require('./fun.util');
  it('reads silencedetect output, including a silence still open at the end', () => {
    const log = '[silencedetect @ 0x1] silence_start: 0\n[silencedetect @ 0x1] silence_end: 0.5 | silence_duration: 0.5\nsilence_start: 2.1\nsilence_end: 3 | silence_duration: 0.9\nsilence_start: 4.4\n';
    expect(parseSilences(log, 5)).toEqual([[0, 0.5], [2.1, 3], [4.4, 5]]);
  });
  it('cuts the sounds between the gaps, drops blips, caps long ones', () => {
    const p = packPieces([[0, 0.5], [2.1, 3], [3.1, 3.4], [40, 41]], 41);
    expect(p[0]).toEqual({ start: 0.45, end: 2.15 });
    expect(p).toHaveLength(2); // the 0.1 s blip between 3 and 3.1 is dropped
    expect(p[1].end - p[1].start).toBeCloseTo(15);
  });
  it('maps the AI answer back to sound numbers and ignores junk', () => {
    const t = readPackTags({ sounds: [{ n: 2, name: 'Vadivelu ayyo', mood: 'laugh' }, { n: 9, name: 'x', mood: 'laugh' }, { n: 1, name: 'Hiss', mood: 'nope' }] }, 3);
    expect(t).toEqual([{ name: 'Hiss', mood: '' }, { name: 'Vadivelu ayyo', mood: 'laugh' }, { name: '', mood: '' }]);
  });
});

describe('Storage: drop anything + meme clips', () => {
  const { clipPieces, dropRoute, shiftForInserts, parseBlacks, parseScenes } = require('./fun.util');
  it('sorts each dropped file by what it is', () => {
    const p = (duration: number, hasAudio: boolean, hasVideo: boolean) => ({ duration, hasAudio, hasVideo });
    expect(dropRoute('.zip', null).route).toBe('zip');
    expect(dropRoute('.gif', null).route).toBe('sticker');
    expect(dropRoute('.mp3', p(3, true, false)).route).toBe('sound');
    expect(dropRoute('.mp3', p(300, true, false)).route).toBe('sound-pack');
    expect(dropRoute('.mp4', p(6, true, true)).route).toBe('clip');
    expect(dropRoute('.mp4', p(600, true, true)).route).toBe('clip-pack');
    expect(dropRoute('.mp4', p(5, false, true)).route).toBe('sticker');
    expect(dropRoute('.mp4', p(60, false, true)).route).toBe('reject');
    expect(dropRoute('.xyz', null).route).toBe('reject');
  });
  it('finds clips between sound gaps / black frames and splits long ones at hard cuts', () => {
    const log = '[blackdetect @ 1] black_start:9.9 black_end:10.4 black_duration:0.5\n[Parsed_showinfo_3 @ 2] n:  4 pts: 1 pts_time:31.2 duration';
    expect(parseBlacks(log)).toEqual([[9.9, 10.4]]);
    expect(parseScenes(log)).toEqual([31.2]);
    const c = clipPieces([[4, 4.5], [9.9, 10.4]], [31.2], 50, { max: 25 });
    expect(c.map((x: { start: number }) => Math.round(x.start))).toEqual([0, 4, 10, 31]);
    expect(c[2].end).toBeCloseTo(31.2);
  });
  it('moves effects after an inserted clip later and cuts one that would run into it', () => {
    const out = shiftForInserts([{ at: 1, dur: 3 }, { at: 5, dur: 1 }, { at: 9 }], [{ t: 3, dur: 4 }]);
    expect(out).toEqual([{ at: 1, dur: 2 }, { at: 9, dur: 1 }, { at: 13 }]);
  });
});
