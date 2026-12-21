import { bandMatrix, bandPixel, cubeOf, readFx } from './pro-core';
import { matchGrade } from './colour.util';

describe('colour studio', () => {
  it('changes one colour and leaves the others', () => {
    const b = { green: { s: -100 } };
    const g = bandPixel(b, [0.2, 0.8, 0.2]);
    expect(Math.max(...g) - Math.min(...g)).toBeLessThan(0.05);
    expect(bandPixel(b, [0.8, 0.2, 0.2])).toEqual([0.8, 0.2, 0.2]);
    expect(bandPixel(b, [0.5, 0.5, 0.5])).toEqual([0.5, 0.5, 0.5]);
    const turned = bandPixel({ red: { h: 100 } }, [0.9, 0.1, 0.1]);
    expect(turned[1]).toBeGreaterThan(0.3);
  });
  it('reads it safely, puts it in the colour table and the preview matrix', () => {
    const fx = readFx({ grade: { bands: { red: { h: 40, s: 500 }, nope: { h: 3 } } } })!;
    expect(fx.grade).toEqual({ bands: { red: { h: 40, s: 100 } } });
    expect(cubeOf(fx.grade!, 5)).not.toBe(cubeOf({}, 5));
    expect(bandMatrix(fx.grade!.bands)).toHaveLength(12);
    expect(bandMatrix(undefined)).toBeNull();
  });
  it('matches a warm bright picture with warmer, brighter settings', () => {
    const px = (r: number, g: number, b: number) => Buffer.from(Array.from({ length: 300 }, (_, i) => [r, g, b][i % 3]));
    const g = matchGrade(px(60, 60, 70), px(200, 140, 80));
    expect(g.exposure).toBeGreaterThan(0);
    expect(g.temp).toBeGreaterThan(0);
    expect(g.saturation).toBeGreaterThan(0);
  });
});

import { execFileSync } from 'node:child_process';
import { soundChain, changesSound } from './pro-ffmpeg';
describe('sound studio', () => {
  it('reads it and makes a chain ffmpeg runs', () => {
    const fx = readFx({ eq: [6, 0, -40], comp: 50, reverb: 30, pitch: 3.3 })!;
    expect(fx).toMatchObject({ eq: [6, 0, -12], comp: 50, reverb: 30, pitch: 3.5 });
    expect(changesSound(fx)).toBe(true);
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const FF: string = require('ffmpeg-static');
    execFileSync(FF, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=f=440:d=1', '-af', `anull${soundChain(fx, 1)}`, '-f', 'null', '-']);
  });
});

import { maskGraph } from './pro-ffmpeg';
describe('motion and masks', () => {
  it('draws your own mask and steadies a shaky video', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const FF: string = require('ffmpeg-static');
    const fx = readFx({ shape: 'drawn', draw: [[0.1, 0.1], [0.9, 0.2], [0.5, 0.9], [2, 'x']], effects: [{ id: 'steady', k: 60 }] })!;
    expect(fx.draw).toEqual([[0.1, 0.1], [0.9, 0.2], [0.5, 0.9]]);
    const m = maskGraph('drawn', '[m]', 64, 64, 1, fx.draw)!;
    expect(m).toContain('0.9*H');
    execFileSync(FF, ['-hide_banner', '-loglevel', 'error', '-filter_complex', m.replace('[m]', ''), '-frames:v', '1', '-f', 'null', '-']);
  });
});
