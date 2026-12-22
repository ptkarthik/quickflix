import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import ffmpegPath from 'ffmpeg-static';
import { layerArgs, readLayers, ReadyLayer } from './layers.util';
import { readCube } from './lut.util';
import { joinArgs } from './multi-trailer.util';
import { BLENDS, CUT, EFFECT_LIST, ENTERS, Fx, LOOKS, LOOPS, MOVES, RAMPS, SHAPES, TRANSITION_LIST, VOICES, cubeOf, gradeOf, gradePixel, joinsOf, playLen, poseAt, readFx, sourceAt, stagesOf } from './pro-core';
import { FxFiles, curveExpr, pieceArgs, timeSteps } from './pro-ffmpeg';

const FF = ffmpegPath as unknown as string;
const size = { w: 108, h: 192 };
jest.setTimeout(400000);

describe('the editing tools: maths', () => {
  it('is the same file for the preview and the video', () => {
    const front = path.join(__dirname, '../../../frontend/src/lib/pro-core.ts');
    const norm = (f: string) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
    expect(norm(front)).toBe(norm(path.join(__dirname, 'pro-core.ts')));
  });
  it('has no name twice', () => {
    for (const l of [TRANSITION_LIST, LOOKS, EFFECT_LIST, ENTERS, LOOPS, MOVES, RAMPS, SHAPES, BLENDS, VOICES]) expect(new Set(l.map(x => x.id)).size).toBe(l.length);
  });
  it('no grade = no change; black & white = equal colours', () => {
    const s = stagesOf({});
    gradePixel(s, [0.2, 0.5, 0.8]).forEach((v, i) => expect(v).toBeCloseTo([0.2, 0.5, 0.8][i], 3));
    const g = gradePixel(stagesOf(gradeOf({ look: 'bw' })!), [0.2, 0.5, 0.8]);
    expect(Math.max(...g) - Math.min(...g)).toBeLessThan(0.01);
    expect(gradeOf({ look: 'teal', lookAmt: 0 })).toBeNull();
  });
  it('speed: lengths and places in the source', () => {
    expect(playLen(0, 4, { speed: 2 })).toBeCloseTo(2);
    expect(sourceAt(2, 6, { speed: 2 }, 1).pos).toBeCloseTo(4);
    expect(sourceAt(2, 6, { reverse: true }, 1).pos).toBeCloseTo(5);
    for (const r of RAMPS) expect(sourceAt(0, 5, { ramp: r.id }, playLen(0, 5, { ramp: r.id })).pos).toBeCloseTo(5, 2);
  });
  it('transitions: yours first, capped by short pieces, clean cuts between your clips', () => {
    const p = [{ id: 'a', len: 3, card: true }, { id: 'b', len: 1, own: true }, { id: 'c', len: 3, own: true }];
    const j = joinsOf(p, 'fade', { b: { type: 'whipleft', d: 2 } });
    expect(j[0]).toMatchObject({ type: 'fade', d: 0.45 });
    expect(j[1]).toMatchObject({ type: 'whipleft', d: 0.45 });
    expect(joinsOf(p, 'fade')[1].d).toBe(0);
  });
  it('outside values are checked', () => {
    expect(readFx({ look: 'nope', speed: 99, effects: [{ id: 'rm -rf' }, { id: 'vhs', k: 500 }], chroma: 'red', voice: 'x' })).toEqual({ speed: 10, effects: [{ id: 'vhs', k: 100 }] });
    expect(readFx({})).toBeNull();
  });
  it('movement: keyframes pass through their points, everything ends where it should', () => {
    const fx: Fx = { keys: [{ t: 0, x: 0, y: 0, s: 1, r: 0, o: 1 }, { t: 2, x: 0.5, y: 0, s: 2, r: 90, o: 0.5 }] };
    expect(poseAt(fx, 2, 4)).toMatchObject({ x: 0.5, s: 2, r: 90, o: 0.5 });
    for (const e of ENTERS) { const p = poseAt({ enter: e.id, enterLen: 0.5 }, 0.5, 2); expect(p.s).toBeCloseTo(1, 1); expect(p.o).toBeCloseTo(1, 1); }
  });
  it('a curve becomes a short expression', () => {
    expect(curveExpr([[0, 1], [1, 1], [2, 1]])).toBe('1');
    expect(curveExpr(Array.from({ length: 50 }, (_, i) => [i, i * 2] as [number, number])).match(/if/g)!.length).toBeLessThan(5);
  });
  it('a .cube gives its nearest matrix', () => {
    const m = readCube('TITLE "x"\n' + cubeOf({}, 5))!;
    expect(m.matrix[0]).toBeCloseTo(1, 2); expect(m.matrix[1]).toBeCloseTo(0, 2);
    expect(readCube('LUT_1D_SIZE 4\n0 0 0')).toBeNull();
  });
});

/** PRO_ALL=1: every single one (about 3 minutes); otherwise a few of each kind */
const some = <X,>(l: X[]) => (process.env.PRO_ALL ? l : l.filter((_, i) => i % 9 === 0 || i === l.length - 1));
const real = FF && fs.existsSync(FF) ? describe : describe.skip;
real('the editing tools: every one of them in the real ffmpeg', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pro-'));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  const at = (f: string) => path.join(dir, f);
  const run = (args: string[]) => { const r = spawnSync(FF, args, { cwd: dir, windowsHide: true, encoding: 'utf8', maxBuffer: 1e8 }); return r.status === 0 ? '' : (r.stderr || String(r.error)).slice(-400); };
  const frames = (f: string) => Number([...(spawnSync(FF, ['-hide_banner', '-i', f, '-map', '0:v', '-f', 'null', '-'], { encoding: 'utf8', windowsHide: true }).stderr || '').matchAll(/frame=\s*(\d+)/g)].pop()?.[1] || 0);
  beforeAll(() => {
    const make = (src: string, f: string) => expect(run(['-y', '-f', 'lavfi', '-i', `${src}=s=${size.w}x${size.h}:r=30:d=2`, '-f', 'lavfi', '-i', 'sine=f=300:d=2:r=48000', '-ac', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', at(f)])).toBe('');
    make('testsrc2', 'a.mp4'); make('smptebars', 'b.mp4');
    expect(run(['-y', '-f', 'lavfi', '-i', 'color=red@0.5:s=60x30,format=rgba', '-frames:v', '1', at('t.png')])).toBe('');
  });
  const files = new FxFiles(dir);

  it('transitions', () => {
    const bad = some(TRANSITION_LIST).map(t => [t.id, run(joinArgs([at('a.mp4'), at('b.mp4')], [2, 2], [{ type: t.id, d: 0.4, whoosh: true }], null, at('j.mp4'), { size }))]).filter(x => x[1]);
    expect(bad).toEqual([]);
    expect(Math.abs(frames(at('j.mp4')) - 108)).toBeLessThanOrEqual(1);
  });
  it('looks, effects, camera moves and voices', () => {
    const list: Array<[string, Fx]> = [...LOOKS.map((l): [string, Fx] => [l.id, { look: l.id }]), ...EFFECT_LIST.flatMap((e): Array<[string, Fx]> => [[e.id, { effects: [{ id: e.id, k: e.k }] }], [`${e.id} min`, { effects: [{ id: e.id, k: 1 }] }]]), ...MOVES.map((m): [string, Fx] => [m.id, { move: m.id }]), ...VOICES.map((v): [string, Fx] => [v.id, { voice: v.id }]),
      ['all', { look: 'teal', effects: [{ id: 'vhs', k: 50 }, { id: 'glow', k: 50 }, { id: 'mirror', k: 100 }], move: 'quake', flipH: true, opacity: 0.8, rotate: 10, fadeIn: 0.5, fadeOut: 0.5, pan: -0.5 }]];
    const bad = some(list).map(([n, fx]) => [n, run(pieceArgs(at('a.mp4'), 2, fx, files, size, at('p.mp4')))]).filter(x => x[1]);
    expect(bad).toEqual([]);
    expect(Math.abs(frames(at('p.mp4')) - 60)).toBeLessThanOrEqual(1);
  });
  it('speed, ramps, backwards, freeze: the right length', () => {
    const list: Fx[] = [{ speed: 2 }, { speed: 0.3 }, { speed: 0.5, smooth: 'blend' }, { speed: 0.5, smooth: 'flow' }, { reverse: true }, { reverse: true, speed: 4 }, { still: 1.5 }, ...RAMPS.map(r => ({ ramp: r.id }))];
    list.forEach((fx, i) => {
      const t = timeSteps(at('a.mp4'), 0, 2, true, fx, dir, `s${i}`);
      for (const s of t.steps) expect(run(s)).toBe('');
      expect([JSON.stringify(fx), Math.abs(frames(t.file) - t.len * 30) <= 2]).toEqual([JSON.stringify(fx), true]);
    });
  });
  it('on top: shapes, blends, animations, green screen, borders, adjustments, texts, the whole Reel’s look', () => {
    const box = { x: 0.2, y: 0.2, w: 0.5, h: 0.3 };
    const layer = (kind: string, fx: Fx, extra = {}): ReadyLayer => ({ ...readLayers([{ kind, ref: 'x', at: 0.3, len: 1.2, box, fx, volume: 1, ...extra }])[0], file: at(kind === 'image' ? 't.png' : 'b.mp4'), hasAudio: kind === 'video' });
    const list: Array<[string, ReadyLayer[]]> = [
      ...SHAPES.map((s): [string, ReadyLayer[]] => [s.id, [layer('video', { shape: s.id, border: 20 })]]),
      ...BLENDS.map((s): [string, ReadyLayer[]] => [s.id, [layer('video', { blend: s.id, opacity: 0.7 })]]),
      ...ENTERS.map((s): [string, ReadyLayer[]] => [s.id, [layer('image', { enter: s.id, leave: s.id }, { fit: 'contain' })]]),
      ...LOOPS.map((s): [string, ReadyLayer[]] => [s.id, [layer('image', { loop: s.id }, { fit: 'contain' })]]),
      ['chroma', [layer('video', { chroma: '#00ff00', shape: 'star', look: 'teal' })]],
      ['adjust', [layer('adjust', { look: 'noir', effects: [{ id: 'glitch', k: 60 }], move: 'punch', enter: 'fade' })]],
      ['round', [layer('video', {}, { round: true, mirror: true, duck: true })]],
      ['text', [layer('video', {}), { ...layer('image', { enter: 'pop' }, { fit: 'contain' }), pic: 0 }]],
    ];
    const bad = some(list).map(([n, l]) => [n, run(layerArgs(at('a.mp4'), l, size, 2, at('l.mp4'), { files, master: { look: 'gold', effects: [{ id: 'grain', k: 20 }], progress: '#ff0055', fadeOut: 0.5 } }))]).filter(x => x[1]);
    expect(bad).toEqual([]);
    expect(Math.abs(frames(at('l.mp4')) - 60)).toBeLessThanOrEqual(1);
  });
  it('the colour table in the video is the colour in the preview', () => {
    const g = gradeOf({ look: 'teal' })!;
    fs.writeFileSync(at('c.cube'), cubeOf(g));
    const c: [number, number, number] = [0.8, 0.5, 0.25];
    const r = spawnSync(FF, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=0xcc8040:s=16x16,format=gbrp', '-vf', 'lut3d=file=c.cube,format=rgb24', '-frames:v', '1', '-f', 'rawvideo', '-'], { cwd: dir, windowsHide: true });
    gradePixel(stagesOf(g), c).forEach((v, i) => expect(Math.abs(r.stdout[i] / 255 - v)).toBeLessThan(0.015));
  });
  it('joins 24 pieces with fades at the exact length, also from a folder with an odd name', () => {
    const odd = at("it's, a [test]"); fs.mkdirSync(odd, { recursive: true });
    const one = path.join(odd, 'a.mp4'); fs.copyFileSync(at('a.mp4'), one);
    const n = 24;
    expect(run(joinArgs(Array(n).fill(one), Array(n).fill(2), Array(n - 1).fill({ type: 'fade', d: 0.5 }), null, at('many.mp4'), { size }))).toBe('');
    expect(Math.abs(frames(at('many.mp4')) - (n * 2 - (n - 1) * 0.5) * 30)).toBeLessThanOrEqual(1);
  }, 60000);
  it('a cut needs nothing', () => { expect(run(joinArgs([at('a.mp4'), at('b.mp4')], [2, 2], [CUT], null, at('j.mp4'), { size }))).toBe(''); });
});
