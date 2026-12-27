import { readQuality, readSaveAs, saveArgs, tenths } from './quality.util';
const LOG = `[blackdetect @ 1] black_start:0 black_end:0.2 black_duration:0.2\n[blackdetect @ 1] black_start:12.4 black_end:12.9 black_duration:0.5\nSummary:\n  Integrated loudness:\n    I:         -23.4 LUFS\n  True peak:\n    Peak:        0.3 dBFS`;
describe('the finished video', () => {
  it('finds black, silence, a jump in loudness, clipping and a quiet mix', () => {
    const level = [...Array(20).fill(-80), ...Array(60).fill(-20), ...Array(15).fill(-85), ...Array(60).fill(-20), ...Array(60).fill(-34)];
    const r = readQuality(LOG, level, 21);
    expect([r.loudness, r.peak]).toEqual([-23.4, 0.3]);
    expect(r.faults.map(f => f.kind).sort()).toEqual(['black', 'clip', 'jump', 'quiet', 'silent']);
    expect(r.faults.find(f => f.kind === 'silent')).toMatchObject({ at: 8, len: 1.5 });
    expect(Math.abs(r.faults.find(f => f.kind === 'jump')!.at - 15.5)).toBeLessThan(1);
  });
  it('a clean one has no faults', () => { expect(readQuality('Summary:\n I: -14.0 LUFS\n Peak: -1.5 dBFS', Array(200).fill(-18), 20).faults).toEqual([]); });
  it('measures', () => { const b = Buffer.alloc(3200); for (let i = 800; i < 1600; i++) b.writeInt16LE(16384, i * 2); const l = tenths(b); expect(l[0]).toBeLessThan(-80); expect(Math.round(l[1])).toBe(-6); });
});
describe('save as', () => {
  it('only known values', () => { expect(readSaveAs({ codec: 'x; rm', fps: 31, w: 1081, h: 99999, mbit: 900, kind: 'exe' })).toEqual({ kind: 'video', codec: 'h264', fps: 0, w: 1082, h: 3840, mbit: 80 }); });
  it('sound only, H.265, the card first', () => {
    expect(saveArgs('a.mp4', readSaveAs({ kind: 'wav' }), 'o.wav', true)).toEqual([expect.arrayContaining(['-vn', 'pcm_s16le'])]);
    const l = saveArgs('a.mp4', readSaveAs({ codec: 'h265', fps: 24, w: 1080, h: 1080, mbit: 8 }), 'o.mp4', true);
    expect(l.map(a => a[a.indexOf('-c:v') + 1])).toEqual(['hevc_nvenc', 'libx265']);
    expect(l[1].join(' ')).toContain('fps=24'); expect(l[1]).toContain('8M'); expect(l[1]).toContain('hvc1');
  });
});
