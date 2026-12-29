import { FxFiles } from './pro-ffmpeg';
import { passes, ReadyLayer, layerArgs, placeLayers, readLayers, toReelTime } from './layers.util';

const you = (o: Partial<ReadyLayer> = {}): ReadyLayer => ({ kind: 'video', file: 'me.mp4', hasAudio: true, at: 2, len: 3, start: 1, volume: 1, box: { x: 0.6, y: 0.1, w: 0.3, h: 0.2 }, fit: 'cover', round: false, mirror: false, duck: true, ...o });

describe('layers over the Reel', () => {
  it('keeps a layer on its piece when transitions overlap', () => {
    // three 4 s pieces, half a second shared each time: piece 3 starts at 8 on the timeline, at 7 in the Reel
    expect(toReelTime(0, [4, 4, 4], [0.5, 0.5])).toBe(0);
    expect(toReelTime(5, [4, 4, 4], [0.5, 0.5])).toBe(4.5);
    expect(toReelTime(8, [4, 4, 4], [0.5, 0.5])).toBe(7);
  });

  it('never runs past the end, and drops what starts after it', () => {
    expect(placeLayers([you({ at: 9, len: 5 })], [10], [], 10)[0].len).toBe(1);
    expect(placeLayers([you({ at: 12 })], [10], [], 10)).toEqual([]);
  });

  it('refuses rubbish and keeps boxes inside the frame', () => {
    expect(readLayers([{ kind: 'exe', ref: 'x', len: 2 }, { kind: 'video', len: 2 }, { kind: 'video', ref: 'lib:a', len: 0 }, null])).toEqual([]);
    const [l] = readLayers([{ kind: 'video', ref: 'lib:a', len: 2, at: -4, volume: 99, box: { x: 0.9, y: 2, w: 0.5, h: 0.5 } }]);
    expect(l).toMatchObject({ at: 0, volume: 2, box: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 } });
  });

  it('comes closer inside its own box, so black bars stay out', () => {
    const [l] = readLayers([{ kind: 'video', ref: 'trl:a', len: 2, near: 1.33, box: { x: 0, y: 0.5, w: 1, h: 0.5 } }, { kind: 'video', ref: 'trl:a', len: 2, near: 0.2, box: { x: 0, y: 0, w: 1, h: 1 } }]);
    expect(l.near).toBe(1.33);
    const args = layerArgs('r.mp4', [you({ box: { x: 0, y: 0.5, w: 1, h: 0.5 }, near: 1.5 })], { w: 1080, h: 1920 }, 10, 'o.mp4', { files: new FxFiles('.') }).join(' ');
    expect(args).toContain('scale=1620:1440:force_original_aspect_ratio=increase,crop=1080:960');
  });

  it('lowers the rest while you talk, only then', () => {
    const on = layerArgs('r.mp4', [you()], { w: 1080, h: 1920 }, 10, 'o.mp4', { files: new FxFiles('.') }).join(' ');
    expect(on).toContain("volume=0.3:enable='between(t,2,5)'");
    expect(on).toContain('adelay=2000|2000');
    expect(layerArgs('r.mp4', [you({ duck: false })], { w: 1080, h: 1920 }, 10, 'o.mp4', { files: new FxFiles('.') }).join(' ')).not.toContain('volume=0.3');
    // a muted or silent video must not pull the sound down or be mixed
    const quiet = layerArgs('r.mp4', [you({ hasAudio: false })], { w: 1080, h: 1920 }, 10, 'o.mp4', { files: new FxFiles('.') }).join(' ');
    expect(quiet).not.toContain('[1:a');
    expect(quiet).not.toContain('volume=0.3');
  });

  it('a sound has no picture, a see-through GIF keeps its see-through parts', () => {
    expect(layerArgs('r.mp4', [you({ kind: 'sound', duck: false })], { w: 1080, h: 1920 }, 10, 'o.mp4', { files: new FxFiles('.') }).join(' ')).not.toContain('overlay=');
    const g = layerArgs('r.mp4', [you({ kind: 'gif', file: 'g.webm', hasAudio: false })], { w: 1080, h: 1920 }, 10, 'o.mp4', { files: new FxFiles('.') });
    expect(g.slice(g.indexOf('libvpx-vp9') - 1, g.indexOf('libvpx-vp9') + 3)).toEqual(['-c:v', 'libvpx-vp9', '-stream_loop', '-1']);
  });
});
describe('many layers', () => {
  const l = (pic?: number) => ({ pic });
  it('go on in several passes; the look of the Reel once, under the first text', () => {
    expect(passes([l(), l(), l(1), l(2), l(3)], 2).map(p => [p.layers.length, p.master])).toEqual([[2, false], [2, true], [1, false]]);
    expect(passes([l(), l(), l()], 2).map(p => p.master)).toEqual([false, true]);
    expect(passes([], 2)).toEqual([{ layers: [], master: true }]);
  });
});
