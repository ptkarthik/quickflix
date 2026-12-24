import { pulseAt, pulsePoints, readFx } from './pro-core';
import { layerArgs, onlyWhile, pictureExt, readLayers, seqFrames, type ReadyLayer } from './layers.util';

describe('film-title effects (many pictures in one file)', () => {
  const at = { kind: 'image', pic: 0, at: 1, len: 2, box: { x: 0, y: 0.4, w: 1, h: 0.2 }, fit: 'contain' };
  it('reads the list, and leaves out one that makes no sense', () => {
    expect(readLayers([{ ...at, seq: [[10, 1], [20, 3]], under: true }])[0]).toMatchObject({ seq: [[10, 1], [20, 3]], under: true });
    for (const seq of [[], [[0, 1]], [[10, 0]], [[1.5, 1]], 'x', [[10, 99999]]]) expect(readLayers([{ ...at, seq }])[0].seq).toBeUndefined();
  });
  it('says which picture each frame shows', () => {
    expect(seqFrames([[10, 1], [20, 2]], 30)).toEqual([[0, 10], [10, 30], [10, 30]]);
    expect(seqFrames([[10, 1], [20, 2]], 31)).toBeNull();
    expect(seqFrames([[30, 9]], 30)).toBeNull();
  });
  it('blurs only while the blur shows', () => {
    expect(onlyWhile('[u8]gblur=sigma=28.2[q9]', 22.2, 4.5)).toBe("[u8]gblur=sigma=28.2:enable='between(t,22.15,26.75)'[q9]");
    for (const x of ["[a]gblur=sigma=3,hue=s=0[b]", "[a]geq=lum='1'[b]", '[a]null[b]', '[a][c]blend=all_mode=screen[b]']) expect(onlyWhile(x, 1, 2)).toBe(x);
  });
  it('knows the kind of picture', () => {
    expect([pictureExt(Buffer.from('RIFFxxxxWEBP')), pictureExt(Buffer.from([0xff, 0xd8])), pictureExt(Buffer.from([0x89, 0x50]))]).toEqual(['webp', 'jpg', 'png']);
  });
  it('is read frame by frame; light goes under the look of the whole Reel, a text over it', () => {
    const l = (under?: boolean) => ({ ...readLayers([{ ...at, seq: [[10, 1], [20, 3]], under }])[0], file: 'a/%05d.webp', hasAudio: false }) as ReadyLayer;
    const run = (x: ReadyLayer) => layerArgs('r.mp4', [x], { w: 1080, h: 1920 }, 10, 'o.mp4', { files: { uid: ((n = 0) => () => `u${n++}`)(), cube: () => [] } as never, master: { look: 'noir' } as never });
    const a = run(l());
    expect(a.slice(a.indexOf('-framerate'), a.indexOf('a/%05d.webp') + 1)).toEqual(['-framerate', '30', '-t', '2.2', '-i', 'a/%05d.webp']);
    const graph = (x: string[]) => x[x.indexOf('-filter_complex') + 1];
    expect(graph(a).indexOf('[mst]')).toBeLessThan(graph(a).indexOf('overlay='));
    const b = graph(run(l(true)));
    expect(b.indexOf('[mst]')).toBeGreaterThan(b.indexOf('overlay='));
  });
  it('pushes the picture on the beats, the same in the preview and the made Reel, under the texts', () => {
    const beats = [1, 1.2, 3];
    const pts = pulsePoints(beats);
    expect(pts.every((p, i) => !i || p[0] > pts[i - 1][0])).toBe(true);
    for (const b of beats) expect(pulseAt(beats, b)).toBeCloseTo(1.07, 3);
    for (const [t, s] of pts) expect(pulseAt(beats, t + 1e-6)).toBeCloseTo(s, 2);
    for (const t of [0, 0.9, 2, 4]) expect(pulseAt(beats, t)).toBe(1);
    expect(readFx({ pulse: [3, 'x', 1] })).toEqual({ pulse: [1, 3] });
    const l = { ...readLayers([{ ...at, seq: [[10, 1], [20, 3]] }])[0], file: 'a/%05d.webp', hasAudio: false } as ReadyLayer;
    const a = layerArgs('r.mp4', [l], { w: 1080, h: 1920 }, 10, 'o.mp4', { files: { uid: () => 'u', cube: () => [] } as never, master: { pulse: beats } });
    const g = a[a.indexOf('-filter_complex') + 1];
    expect(g.indexOf('[mpl]')).toBeGreaterThan(0);
    expect(g.indexOf('[mpl]')).toBeLessThan(g.indexOf('overlay='));
    expect(g).not.toContain('[mst]');
  });
});
