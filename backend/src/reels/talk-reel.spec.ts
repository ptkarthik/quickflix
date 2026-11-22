import { buildPieces, cleanPlan, finalArgs, parseLooseJson, parseSilences, pieceArgs, snapToPauses, toSeconds } from './talk-reel.util';

describe('smart-edit Reels', () => {
  it('reads pauses from ffmpeg silencedetect', () => {
    const err = '[silencedetect @ 0x1] silence_start: 1.2\n[silencedetect @ 0x1] silence_end: 2.05 | silence_duration: 0.85\nsilence_start: 9.5\n';
    expect(parseSilences(err, 10)).toEqual([{ s: 1.2, e: 2.05 }, { s: 9.5, e: 10 }]);
  });

  it('accepts mm:ss times', () => {
    expect(toSeconds('1:05.5')).toBe(65.5);
    expect(toSeconds(3.25)).toBe(3.25);
    expect(toSeconds('x')).toBe(0);
  });

  it('cleans the AI plan: sorted, clamped, no overlaps, valid film index', () => {
    const p = cleanPlan({
      hook: 'Watch these tonight',
      sentences: [
        { start: 5, end: 9, text: 'second', keep: true, film: 2 },
        { start: 0, end: 5.5, text: 'first', keep: 'false', why: 'retake', film: 7 },
        { start: 9, end: 30, text: 'past the end', film: null },
        { start: 3, end: 3.05, text: 'too short' },
      ],
      captions: [{ start: 0, end: 2, text: 'hello there' }, { start: 1.5, end: 3, text: 'friends' }],
    }, 20, 3);
    expect(p.sentences.map(s => s.text)).toEqual(['first', 'second', 'past the end']);
    expect(p.sentences[0]).toMatchObject({ keep: false, why: 'retake', film: null });
    expect(p.sentences[1]).toMatchObject({ start: 5.5, film: 2 });
    expect(p.sentences[2].end).toBe(20);
    expect(p.captions[0].end).toBe(1.5);
  });

  it('snaps cuts onto real pauses', () => {
    const s = snapToPauses([{ start: 2.3, end: 6.1, text: 'a', keep: true, why: 'ok', film: null }], [{ s: 1.5, e: 2.0 }, { s: 6.4, e: 7.2 }]);
    expect(s[0].start).toBe(1.9);
    expect(s[0].end).toBe(6.55);
  });

  it('tightens long pauses inside a sentence into jump cuts', () => {
    const pieces = buildPieces([{ start: 0, end: 10, broll: 'none' }], [{ s: 3, e: 5 }, { s: 7, e: 7.3 }], true);
    expect(pieces).toEqual([{ seg: 0, start: 0, end: 3.15, first: true }, { seg: 0, start: 4.88, end: 10, first: false }]);
    expect(buildPieces([{ start: 0, end: 10, broll: 'none' }], [{ s: 3, e: 5 }], false)).toHaveLength(1);
  });

  it('builds a cutaway piece with captions and the speaker in a corner', () => {
    const a = pieceArgs({
      talk: 't.mp4', piece: { seg: 0, start: 2, end: 5, first: true }, index: 0, broll: 'slide', slideFile: 's.jpg', trailerVolume: 0.1,
      transition: 'flash', captions: [{ file: 'c0.png', start: 1, end: 2.5, h: 260 }, { file: 'c1.png', start: 6, end: 7, h: 260 }], mirror: false,
    }, 'o.mp4');
    const fc = a[a.indexOf('-filter_complex') + 1];
    expect(a.filter(x => x === '-i')).toHaveLength(3); // talk + slide + one caption (the other is outside this piece)
    expect(fc).toContain('overlay=x=672:y=170');
    expect(fc).toContain("enable='between(t,0,0.5)'");
    expect(fc).toContain('color=white');
  });

  it('joins pieces with an end slide, hook and music', () => {
    const a = finalArgs({ pieces: ['a.mp4', 'b.mp4'], outro: 'o.jpg', outroSeconds: 2.5, hook: 'h.png', hookSeconds: 3, music: 'm.mp3', musicStart: 0, musicVolume: 0.1, total: 12 }, 'out.mp4');
    const fc = a[a.indexOf('-filter_complex') + 1];
    expect(fc).toContain('concat=n=3:v=1:a=1');
    expect(fc).toContain("[3:v]overlay=0:0:enable='lt(t,3)'");
    expect(fc).toContain('[4:a]');
    expect(fc).toContain('loudnorm');
  });

  it('reads AI JSON that is fenced, wrapped in text or cut off', () => {
    expect(parseLooseJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseLooseJson('Here you go: {"a":[1,2]} hope it helps')).toEqual({ a: [1, 2] });
    const cut = '{"hook":"x","sentences":[{"start":0,"end":2,"text":"hi, \\"you\\""},{"start":2,"end":4,"text":"second"}],"captions":[{"start":0,"end":1,"text":"hi"},{"start":1,"en';
    expect(parseLooseJson(cut)).toEqual({ hook: 'x', sentences: [{ start: 0, end: 2, text: 'hi, "you"' }, { start: 2, end: 4, text: 'second' }], captions: [{ start: 0, end: 1, text: 'hi' }] });
    expect(parseLooseJson('no json here')).toBeNull();
  });
});

describe('reviewer split screen', () => {
  const base = { talk: 't.mp4', piece: { seg: 0, start: 2, end: 5, first: false }, index: 0, trailerVolume: 0.1, transition: 'cut' as const, captions: [], mirror: false };

  it('stacks the film on top of you with an accent bar and the film title on it', () => {
    const a = pieceArgs({ ...base, broll: 'trailer', trailerFile: 'tr.mp4', trailerAt: 30, layout: 'split', accent: '#FF0055', label: { file: 'l.png', h: 110 } }, 'o.mp4');
    const fc = a[a.indexOf('-filter_complex') + 1];
    expect(fc).toContain('[film][you]vstack=inputs=2');
    expect(fc).toContain('drawbox=x=0:y=955:w=1080:h=10:color=0xFF0055');
    expect(fc).toContain('crop=1080:960:(iw-ow)/2:(ih-oh)*0.35'); // your half keeps your face in frame
    expect(fc).toContain('overlay=x=(W-w)/2:y=905');
  });

  it('can put you on top, change the split and use the whole screen for the film', () => {
    const swapped = pieceArgs({ ...base, broll: 'slide', slideFile: 's.jpg', layout: 'split', filmOnTop: false, ratio: 0.6 }, 'o.mp4');
    expect(swapped[swapped.indexOf('-filter_complex') + 1]).toContain('[you][film]vstack');
    const full = pieceArgs({ ...base, broll: 'slide', slideFile: 's.jpg', layout: 'full' }, 'o.mp4');
    expect(full[full.indexOf('-filter_complex') + 1]).not.toContain('[pip]');
  });

  it('adds a progress bar and lets music dip under the voice', () => {
    const a = finalArgs({ pieces: ['a.mp4'], outroSeconds: 0, hookSeconds: 3, music: 'm.mp3', musicStart: 0, musicVolume: 0.2, total: 10, progress: '#00FF00' }, 'o.mp4');
    const fc = a[a.indexOf('-filter_complex') + 1];
    expect(fc).toContain("color=c=0x00FF00:s=1080x12");
    expect(fc).toContain("x='-w+w*t/10.00'");
    expect(fc).toContain('sidechaincompress');
  });
});

describe('captions stay off your face', () => {
  const cap = [{ file: 'c.png', start: 2, end: 4, h: 260 }];
  const base = { talk: 't.mp4', piece: { seg: 0, start: 2, end: 5, first: false }, index: 0, trailerVolume: 0.1, transition: 'cut' as const, captions: cap, mirror: false };
  const fc = (a: string[]) => a[a.indexOf('-filter_complex') + 1];

  it('lower third when you are full screen; the old on-film position only when asked for', () => {
    expect(fc(pieceArgs({ ...base, broll: 'slide', slideFile: 's.jpg', layout: 'split', capPos: 'film', label: { file: 'l.png', h: 110 } }, 'o.mp4'))).toContain('overlay=0:675:'); // the older "on the film" position is still selectable
    expect(fc(pieceArgs({ ...base, broll: 'none', capPos: 'auto' }, 'o.mp4'))).toContain('overlay=0:1290:');
    expect(fc(pieceArgs({ ...base, broll: 'slide', slideFile: 's.jpg', layout: 'split', filmOnTop: false, capPos: 'auto' }, 'o.mp4'))).toContain('overlay=0:1290:'); // the film is the lower half
    expect(fc(pieceArgs({ ...base, broll: 'none', capPos: 'low' }, 'o.mp4'))).toContain('overlay=0:1400:');
  });
});

describe('the app finds repeated lines itself', () => {
  const { markRepeats, gifMoments, noiseFloor, splitGeometry } = jest.requireActual('./talk-reel.util');
  const s = (start: number, text: string) => ({ start, end: start + 2, text, keep: true, why: 'ok', film: null });

  it('drops false starts, repeats, filler and "sorry, once more" — keeps the last take', () => {
    const out = markRepeats([
      s(0, 'Intha padam romba nalla irukku'),
      s(3, 'Intha padam romba nalla irukkum, neenga paakanum'), // said again, longer → the first is a retake
      s(6, 'The first one is Wolf'),
      s(9, 'Sorry, once more'),
      s(11, 'The first one is Wolfwalkers, a hand drawn film'),
      s(14, 'Umm hmm'),
      s(16, 'Climax vera level'),
      s(40, 'Something completely different here'),
    ]);
    expect(out.map((x: { keep: boolean }) => x.keep)).toEqual([false, true, false, false, true, false, true, true]);
    expect(out[2].why).toBe('false start');
    expect(out[5].why).toBe('filler');
  });

  it('leaves different sentences alone', () => {
    const out = markRepeats([s(0, 'The first film is about a wolf girl'), s(3, 'The second film is about growing up in Iran')]);
    expect(out.every((x: { keep: boolean }) => x.keep)).toBe(true);
  });

  it('picks the strongest moments for GIFs, spaced out', () => {
    const f = (at: number, strength: number) => ({ at, strength, mood: 'laugh', text: '', why: '' });
    expect(gifMoments([f(2, 1), f(5, 3), f(7, 3), f(20, 2), f(40, 1)], 3)).toEqual([1, 3, 4]);
  });

  it('reads the noise floor and lays out the caption band', () => {
    expect(noiseFloor('x Noise floor dB: -50.66\n')).toBe(-51);
    expect(noiseFloor('Noise floor dB: -inf')).toBe(-120);
    expect(splitGeometry(0.5, 230, true)).toEqual({ filmH: 846, youH: 844, filmY: 0, youY: 1076, bandY: 846, band: 230 });
  });

  it('captions go into the band between the film and you', () => {
    const a = pieceArgs({ talk: 't.mp4', piece: { seg: 0, start: 2, end: 5, first: false }, index: 0, trailerVolume: 0.1, transition: 'cut', mirror: false,
      captions: [{ file: 'c.png', start: 2, end: 4, h: 260 }], broll: 'slide', slideFile: 's.jpg', layout: 'split', capPos: 'auto', band: 230 }, 'o.mp4');
    const fc = a[a.indexOf('-filter_complex') + 1];
    expect(fc).toContain('[film][bd][you]vstack=inputs=3');
    expect(fc).toContain('overlay=0:831:'); // 846 + (230 − 260) / 2
  });
});
