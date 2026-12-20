import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { layerArgs, readLayers } from './layers.util';
import { BLENDS, ENTERS, Fx, LOOPS, SHAPES } from './pro-core';
import { FxFiles } from './pro-ffmpeg';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const F: string = require('ffmpeg-static');
/** average brightness (0–255) a white box gives on a black Reel, 1.2 s after it starts */
describe('what lies on top can be seen in the made Reel', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'seen-'));
  beforeAll(() => {
    execFileSync(F, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=black:s=180x320:r=30:d=3', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '3', '-c:v', 'libx264', '-c:a', 'aac', path.join(d, 'b.mp4')]);
    execFileSync(F, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=white:s=200x100', '-frames:v', '1', path.join(d, 'w.png')]);
  });
  afterAll(() => fs.rmSync(d, { recursive: true, force: true }));
  const seen = (fx: Fx, t = 1.2) => {
    const l = { ...readLayers([{ kind: 'image', pic: 0, at: 0.5, len: 2.2, box: { x: 0.2, y: 0.4, w: 0.6, h: 0.2 }, fit: 'contain', fx }])[0], file: path.join(d, 'w.png'), hasAudio: false };
    execFileSync(F, layerArgs(path.join(d, 'b.mp4'), [l], { w: 180, h: 320 } as never, 3, path.join(d, 'o.mp4'), { files: new FxFiles(d) }), { cwd: d, stdio: 'pipe' });
    const raw = execFileSync(F, ['-loglevel', 'error', '-ss', String(0.5 + t), '-i', path.join(d, 'o.mp4'), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
    return raw.reduce((a, v) => a + v, 0) / raw.length;
  };
  const whole = 25.8;
  it('every way of appearing, leaving and looping', () => {
    for (const e of ENTERS) { const v = seen({ enter: e.id, leave: 'fade' }); expect([e.id, v > whole - 3 && v < whole + 3]).toEqual([e.id, true]); }
    for (const e of LOOPS) { const v = seen({ loop: e.id }); expect([e.id, v > whole - 4 && v < whole + 8]).toEqual([e.id, true]); }
  }, 240000);
  it('see-through: half is half, and a fade is on its way in the middle', () => {
    expect(seen({ opacity: 0.5 })).toBeCloseTo(13, -0.5);
    const mid = seen({ enter: 'fade', enterLen: 1 }, 0.5);
    expect(mid).toBeGreaterThan(8); expect(mid).toBeLessThan(18);
  }, 60000);
  it('shapes keep their part of the picture', () => {
    for (const s of SHAPES) { const v = seen({ shape: s.id, enter: 'fade' }); expect([s.id, v > 6 && v < whole + 1]).toEqual([s.id, true]); }
  }, 120000);
  it('blending on black: the light ones show, the dark ones don’t, the rest stays black', () => {
    const light = new Set(['screen', 'addition', 'lighten', 'hardlight', 'difference']);
    for (const b of BLENDS) { const v = seen({ blend: b.id }); expect([b.id, light.has(b.id) ? v > 24 && v < 29 : v < 2]).toEqual([b.id, true]); }
  }, 120000);
});
