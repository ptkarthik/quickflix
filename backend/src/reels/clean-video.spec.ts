import { blendFilter, frameMe, matteSize, outSize, pictureFilter } from './clean-video.util';

const K4 = { w: 2160, h: 3840 };
const me = { x: 0.58, y: 0.36, w: 0.24, h: 0.19 };
describe('clean my video', () => {
  it('zooms in on the biggest face; people at the side are out', () => {
    const child = { x: 0.24, y: 0.6, w: 0.06, h: 0.05 };
    const f = frameMe([[me], [child, me], [me], [me]], K4)!;
    expect(f.zoom).toBeGreaterThan(1.4);
    expect(f.x).toBeGreaterThan(child.x + child.w);
    expect(f.x + f.w).toBeLessThanOrEqual(1.0001);
    expect(f.x).toBeLessThan(me.x); expect(f.y).toBeLessThan(me.y - me.h * 0.4);
  });
  it('never closer than the recording has detail for, never your head cut', () => {
    expect(frameMe([[me], [me]], { w: 1080, h: 1920 })!.zoom).toBeLessThanOrEqual(1.25);
    const moved = { ...me, x: 0.02 };
    const f = frameMe([[me], [moved], [me]], K4);
    if (f) { expect(f.x).toBeLessThanOrEqual(0.02); expect(f.x + f.w).toBeGreaterThanOrEqual(me.x + me.w); }
    expect(frameMe([[], [], [], [me]], K4)).toBeNull();
  });
  it('sizes and filters', () => {
    const f = frameMe([[me], [me]], K4);
    expect(outSize(K4, f)).toEqual([1080, 1920]);
    expect(outSize({ w: 1920, h: 1080 }, null)).toEqual([1920, 1080]);
    expect(matteSize([1080, 1920])).toEqual([288, 512]);
    expect(pictureFilter(null, [1080, 1920], false)).not.toMatch(/crop|denoise/);
    expect(pictureFilter(f, [1080, 1920], true)).toMatch(/crop=.*hqdn3d/);
    expect(blendFilter([1080, 1920])).toContain('alphamerge');
  });
});
