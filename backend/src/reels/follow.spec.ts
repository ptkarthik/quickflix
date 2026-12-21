import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { smoothFollow } from '../library/face.util';
import { followX, segArgs } from './multi-trailer.util';
import { readSteps } from './pro-ai.util';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const FF: string = require('ffmpeg-static');

describe('following a face', () => {
  it('fills gaps, evens out shakes and keeps a cut as a jump', () => {
    const p = smoothFollow([[0, null], [0.25, 0.4], [0.5, 0.42], [0.75, 0.38], [1, 0.41], [1.25, 0.9], [1.5, 0.9], [1.75, 0.9], [2, 0.9]]);
    expect(p[0][1]).toBeCloseTo(0.4, 1);
    expect(p[p.length - 1][1]).toBeGreaterThan(0.8);
    expect(smoothFollow([[0, null]])).toEqual([[0, 0.4 * 0 + 0.5]]);
  });
  it('makes a crop ffmpeg accepts, following the path', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'follow-'));
    const src = path.join(dir, 'wide.mp4');
    execFileSync(FF, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=2', '-f', 'lavfi', '-i', 'sine=d=2', '-shortest', src]);
    const out = path.join(dir, 'tall.mp4');
    const a = segArgs({ kind: 'clip', file: src, start: 0, len: 2, hasAudio: true, film: -1, size: 'fill', follow: [[0, 0.1], [1, 0.9], [2, 0.9]] }, 'fill', 1, out, { size: { w: 180, h: 320 } });
    expect(a.join(' ')).toContain("crop=180:320:x='max(0");
    execFileSync(FF, a);
    expect(fs.statSync(out).size).toBeGreaterThan(1000);
    expect(followX([[0, 0.5]])).toBe('max(0\\,min(iw-ow\\,(0.500*iw-ow/2)))');
    fs.rmSync(dir, { recursive: true, force: true });
  });
  it('lets the AI ask for whole-Reel jobs, each once', () => {
    const ask = { mode: 'enhance' as const, wish: '', title: '', total: 30, pieces: [{ id: 'p0', label: 'a', secs: 3, kind: 'picture' }], texts: [], offers: [], moods: [] };
    const r = readSteps({ steps: [{ do: 'length', amount: 60 }, { do: 'subtitles', value: 'Tamil' }, { do: 'beats' }, { do: 'beats' }, { do: 'fillers' }, { do: 'reframe' }, { do: 'length', amount: 500 }] }, ask);
    expect(r.steps.map(s => s.do)).toEqual(['length', 'subtitles', 'beats', 'fillers', 'reframe']);
    expect(r.steps[0].amount).toBe(60);
    expect(r.steps[1].value).toBe('Tamil');
  });
});
