import { SHAPES, safeCrop, sizeOf } from './shape.util';
import { ffmpegArgs } from './reels.util';
import { bookendArgs } from './bookend.util';
import { segArgs } from './multi-trailer.util';

const fc = (a: string[]) => a[a.indexOf('-filter_complex') + 1];

describe('video shapes', () => {
  it('knows the shapes; anything else is the 9:16 Reel', () => {
    expect(sizeOf('16:9')).toEqual({ w: 1920, h: 1080 });
    expect(sizeOf('4:5')).toEqual({ w: 1080, h: 1350 });
    expect(sizeOf('weird')).toEqual(SHAPES['9:16']);
    expect(sizeOf(undefined)).toEqual({ w: 1080, h: 1920 });
  });
  it('tall cards keep their middle only in shorter shapes', () => {
    expect(safeCrop(SHAPES['9:16'])).toBe('');
    expect(safeCrop(SHAPES['1:1'])).toContain('crop=iw');
  });
  it('the slides engine makes the chosen shape', () => {
    const a = ffmpegArgs(['a.jpg'], { durations: [3], transition: 'fade', motion: true, size: SHAPES['16:9'] }, 'o.mp4');
    expect(fc(a)).toContain('s=1920x1080');
    expect(fc(a)).toContain('crop=iw');
  });
  it('the mix engine: cards and shots in the shape, shots bigger with zoom', () => {
    const card = fc(segArgs({ kind: 'card', file: 'c.jpg', len: 3, film: -1 }, 'fit', 0.8, 'o.mp4', { size: SHAPES['1:1'] }));
    expect(card).toContain('crop=1080:1080');
    const shot = fc(segArgs({ kind: 'clip', file: 't.mp4', start: 1, len: 3, hasAudio: true, film: 0 }, 'fit', 0.8, 'o.mp4', { size: SHAPES['4:5'], zoom: 1.6 }));
    expect(shot).toContain('scale=1728:2160');
    expect(shot).toContain("crop='min(iw,1080)':'min(ih,1350)'");
    expect(shot).toContain('crop=270:338');
  });
  it('the cover / ending in the shape', () => {
    const a = fc(bookendArgs('r.mp4', { cover: { file: 'c.jpg', secs: 2, mode: 'add' }, duration: 10, hasAudio: true }, 'o.mp4', SHAPES['16:9']));
    expect(a).toContain('pad=1920:1080');
    expect(a).toContain('s=1920x1080');
  });
});
