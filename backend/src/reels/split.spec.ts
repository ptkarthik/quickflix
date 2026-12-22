import { Fx, poseAt, readFx, splitFx } from './pro-core';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { atRate } from './encode.util';
import { joinArgs, segArgs } from './multi-trailer.util';

const fx: Fx = {
  move: 'in', loop: 'float', enter: 'pop', leave: 'fade', look: 'teal', fadeIn: 1, fadeOut: 1,
  keys: [{ t: 0, x: 0, y: 0, s: 1, r: 0, o: 1 }, { t: 2.5, x: 0.3, y: 0.1, s: 1.6, r: 20, o: 0.8 }, { t: 6, x: 0, y: 0, s: 1, r: 0, o: 1, ease: 'linear' }],
};
const same = (a: Fx, t: number, len: number, whole: Fx, T: number, L: number) => {
  const p = poseAt(a, t, len), q = poseAt(whole, T, L);
  for (const k of ['x', 'y', 's', 'r', 'o'] as const) expect(p[k]).toBeCloseTo(q[k], 2);
};

describe('splitting a block', () => {
  it.each([0.033, 0.2, 2.5, 3.366, 6.9, 6.966])('moves exactly like the uncut one, cut at %s s', cut => {
    const [a, b] = splitFx(fx, cut, 7).map(x => readFx(x)!); // also after it was sent to the server
    for (let t = 0; t < 7; t += 1 / 30) (t < cut ? same(a, t, cut, fx, t, 7) : same(b, t - cut, 7 - cut, fx, t, 7));
  });
  it('still does after three cuts', () => {
    const [a, r] = splitFx(fx, 1, 7);
    const [b, s] = splitFx(r, 0.033, 6);
    const [c, d] = splitFx(s, 4, 5.967);
    for (let t = 0; t < 7; t += 1 / 30) (t < 1 ? same(a, t, 1, fx, t, 7) : t < 1.033 ? same(b, t - 1, 0.033, fx, t, 7) : t < 5.033 ? same(c, t - 1.033, 4, fx, t, 7) : same(d, t - 5.033, 1.967, fx, t, 7));
  });
  it('comes in once, goes out once, keeps its look', () => {
    const [a, b] = splitFx(fx, 3, 7);
    expect([a.enter, a.leave, b.enter, b.leave]).toEqual(['pop', undefined, undefined, 'fade']);
    expect([a.fadeOut, b.fadeIn, a.look, b.look]).toEqual([undefined, undefined, 'teal', 'teal']);
  });
  it.each([30, 60])('pieces of one picture are in the finished video, everything on its frame (%s fps)', fps => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ff: string = require('ffmpeg-static');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'split-'));
    const run = (a: string[]) => { const r = spawnSync(ff, a, { cwd: dir, windowsHide: true, maxBuffer: 1e8 }); expect(r.stderr.toString()).toBe(''); return r.stdout; };
    const size = { w: 108, h: 192 };
    try {
      const count = [10, 1, 2, 5, 1, 4];
      const lens = count.map(n => Math.floor((n / fps) * 1000 + 1e-6) / 1000);
      const files = lens.map((len, i) => {
        run(['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=0x${(i * 40).toString(16).padStart(2, '0').repeat(3)}:s=108x192`, '-frames:v', '1', path.join(dir, `${i}.png`)]);
        const f = path.join(dir, `${i}.mp4`);
        run(atRate(segArgs({ kind: 'card', file: path.join(dir, `${i}.png`), len, film: -1 }, 'fit', 0, f, { motion: 'none', size }), fps));
        return f;
      });
      run(atRate(joinArgs(files, lens, lens.slice(1).map(() => ({ type: 'cut', d: 0 })), null, path.join(dir, 'all.mp4'), { size, draft: true, fadeOut: 0 }), fps));
      const got = [...run(['-loglevel', 'error', '-i', path.join(dir, 'all.mp4'), '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'])].map(v => Math.round(v / 40)).join('');
      expect(got).toBe(count.map((n, i) => String(i).repeat(n)).join(''));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }, 60000);
  it('the slow move of a picture goes on, and its sound is not faded at the cut', () => {
    const g = (part?: [number, number]) => segArgs({ kind: 'card', file: 'a.jpg', len: 3, film: -1 }, 'fit', 1, 'o.mp4', { motion: 'in', part, bed: { file: 'b.mp4', start: 0 } }).join(' ');
    expect(g([4, 0])).toContain('0.05*(t+4)/7');
    expect(g([4, 0])).not.toContain('afade=t=in');
    expect(g([4, 0])).toContain('afade=t=out');
    expect(g()).toContain('0.05*t/3');
  });
});
