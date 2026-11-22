import { layoutOf, readLayout } from './reel-template.util';
import { panelSpot, templateReelArgs, usableLayout } from './template-reel.util';

describe('Templates — where your face goes', () => {
  it('reads the layout the AI saw: sorted, gap-free, covering the whole video', () => {
    const l = readLayout([
      { from: 12, to: 40, mode: 'split', face: 'bottom' },
      { from: 0.5, to: 3, mode: 'full-face', face: 'none' },
      { from: 3, to: 12, mode: 'pip', face: 'top-left', faceShape: 'circle' },
      { from: 40, to: 30, mode: 'film' },
    ], 60);
    expect(l).toEqual([
      { from: 0, to: 3, mode: 'full', face: 'bottom', round: false },
      { from: 3, to: 12, mode: 'pip', face: 'top-left', round: true },
      { from: 12, to: 60, mode: 'split', face: 'bottom', round: false },
    ]);
    expect(readLayout('x', 10)).toEqual([]);
  });

  it('has a sensible layout for older templates, and your override wins', () => {
    expect(layoutOf({ format: 'talking-review', duration: 60, beats: [], layout: [] }).map(s => s.mode)).toEqual(['full', 'split']);
    expect(layoutOf({ format: 'clip-edit', duration: 60, beats: [] }).map(s => s.mode)).toEqual(['film']);
    expect(layoutOf({ format: 'talking-review', duration: 60, beats: [] }, { face: 'top' }).every(s => s.face === 'top')).toBe(true);
    expect(layoutOf({ format: 'clip-edit', duration: 60, beats: [] }, { mode: 'pip', face: 'bottom-left' })).toEqual([{ from: 0, to: 60, mode: 'pip', face: 'bottom-left', round: false }]);
  });

  it('puts GIFs over the film half, never over your face', () => {
    const l = [{ from: 0, to: 10, mode: 'split' as const, face: 'bottom' as const, round: false }, { from: 10, to: 20, mode: 'split' as const, face: 'top' as const, round: false }];
    expect(panelSpot(l, 5).y + panelSpot(l, 5).h).toBeLessThanOrEqual(960);
    expect(panelSpot(l, 15).y).toBeGreaterThanOrEqual(960);
  });

  it('without a trailer, every part shows your face', () => {
    expect(usableLayout([{ from: 0, to: 5, mode: 'split', face: 'top', round: false }, { from: 5, to: 9, mode: 'film', face: 'bottom', round: false }], 8, false))
      .toEqual([{ from: 0, to: 5, mode: 'full', face: 'top', round: false }, { from: 5, to: 8, mode: 'full', face: 'bottom', round: false }]);
  });

  it('builds one video: you + the trailer per layout, captions, GIFs, sounds, zooms', () => {
    const args = templateReelArgs({
      talk: 'me.mp4', talkHasAudio: true, talkStart: 2, seconds: 20, trailer: 't.mp4', trailerHasAudio: true,
      clips: [{ start: 5, end: 7 }, { start: 10, end: 13 }], trailerVolume: 0.15,
      layout: [{ from: 0, to: 3, mode: 'full', face: 'bottom', round: false }, { from: 3, to: 12, mode: 'split', face: 'bottom', round: false }, { from: 12, to: 20, mode: 'pip', face: 'top-right', round: true }],
      captions: [{ path: 'c.png', start: 0, end: 3 }], zooms: [4],
      fun: [{ kind: 'sound', file: 'boom.mp3', at: 6, volume: 1 }],
    }, 'out.mp4');
    const fc = args[args.indexOf('-filter_complex') + 1];
    expect(args.slice(0, 12)).toEqual(expect.arrayContaining(['-ss', '2.000', '-t', '20.000', '-i', 'me.mp4']));
    expect(args.filter(a => a === '-i')).toHaveLength(5); // you, 2 shots, caption, sound
    expect(fc).toContain("[tf]overlay=x=0:y=0:enable='between(t,0.00,3.00)'"); // full face for the hook
    expect(fc).toContain("[ft]overlay=x=0:y=0:enable='between(t,3.00,12.00)'"); // film on top …
    expect(fc).toContain("[tb]overlay=x=0:y=960:enable='between(t,3.00,12.00)'"); // … you at the bottom
    expect(fc).toContain("[ff]overlay=x=0:y=0:enable='between(t,12.00,20.00)'"); // film full under the window
    expect(fc).toMatch(/\[tp0\]overlay=x=620:y=220:enable='between\(t,12.00,20.00\)'/); // round window, top right
    expect(fc).toContain('hypot(');
    expect(fc).toContain('volume=0.15');
    expect(fc).toContain('adelay=6000|6000');
  });
});
