import { pipBox, voiceoverArgs } from './voiceover.util';

const base = { split: 3, intro: true, hasCam: true, pip: { shape: 'circle' as const, pos: 'tr' as const, size: 380 }, mirror: true, voiceVolume: 1, bgVolume: 0.5, reelSeconds: 12.6, reelHasAudio: true };
const fc = (a: string[]) => a[a.indexOf('-filter_complex') + 1];

describe('voice-over + webcam', () => {
  it('keeps the webcam clear of Instagram’s top bar and caption area', () => {
    expect(pipBox({ shape: 'circle', pos: 'tr', size: 380 })).toEqual({ w: 380, h: 380, x: 1080 - 48 - 380, y: 170 });
    expect(pipBox({ shape: 'box', pos: 'bl', size: 300 })).toEqual({ w: 300, h: 400, x: 48, y: 1920 - 330 - 400 });
    expect(pipBox({ shape: 'circle', pos: 'bc', size: 9999 }).w).toBe(560);
  });

  it('intro + circle webcam + voice over ducked music', () => {
    const a = voiceoverArgs('r.mp4', 'rec.webm', base, 'o.mp4');
    const f = fc(a);
    expect(f).toContain('[recA]atrim=start=3.000'); // the voice for the Reel starts when the Reel started
    expect(f).toContain('sidechaincompress'); // music dips under the voice
    expect(f).toContain("a='if(lte(hypot(X-190,Y-190),188),255,0)'"); // round webcam
    expect(f).toContain('overlay=652:170');
    expect(f).toContain('[camB]trim=0:3.000'); // the first 3 s = talk-to-camera intro
    expect(f).toContain('concat=n=2:v=1:a=1');
    expect(f).toContain('hflip');
    expect(a[a.indexOf('-t') + 1]).toBe('15.600');
  });

  it('voice only, no intro, Reel without sound', () => {
    const f = fc(voiceoverArgs('r.mp4', 'rec.webm', { ...base, intro: false, hasCam: false, pip: null, reelHasAudio: false, mirror: false }, 'o.mp4'));
    expect(f).not.toContain('[1:v]');
    expect(f).not.toContain('sidechaincompress');
    expect(f).not.toContain('concat');
    expect(f).toContain('[mainV]null[vout]');
  });
});

describe('voice-over on other video shapes', () => {
  const { pipBox: box } = jest.requireActual('./voiceover.util') as typeof import('./voiceover.util');
  const { probeFromStderr } = jest.requireActual('./trailer-reel.util') as typeof import('./trailer-reel.util');
  it('the webcam bubble is placed in a wide video too', () => {
    const b = box({ shape: 'circle', pos: 'br', size: 380 }, { w: 1920, h: 1080 });
    expect(b.w).toBe(380);
    expect(b.x + b.w).toBeLessThanOrEqual(1920);
    expect(b.y + b.h).toBeLessThanOrEqual(1080);
    expect(box({ shape: 'circle', pos: 'tr', size: 380 })).toEqual({ w: 380, h: 380, x: 1080 - 48 - 380, y: 170 });
  });
  it('reads the video size', () => {
    expect(probeFromStderr('Duration: 00:00:10.00\n  Stream #0:0(und): Video: h264 (High), yuv420p(tv, bt709), 1920x1080 [SAR 1:1 DAR 16:9], 30 fps').size).toEqual({ w: 1920, h: 1080 });
  });
});
