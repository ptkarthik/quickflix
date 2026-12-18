import { CHIP, FRAME, Face, FaceFollower, Person, Track, alignment, faceChip, groupPeople, joinSpans, namePeople, peoplePieces, readFaces, readPeopleOptions, unit } from './face.util';
import { joinArgs, pieceArgs, readPieces, readRenderOptions } from './cut.util';

const MARKS = [38.2946, 51.6963, 73.5318, 51.5014, 56.0252, 71.7366, 41.5493, 92.3655, 70.7299, 92.2041];
const face = (x: number, over: Partial<Face> = {}): Face => ({ x, y: 100, w: 112, h: 112, score: 0.95, marks: MARKS.map((m, i) => m + (i % 2 ? 100 : x)), ...over });
/** three people, each along their own axis, with a little noise */
const look = (who: number, noise = 0.1) => unit([0, 1, 2].map(i => (i === who ? 1 : noise)));
const track = (start: number, end: number, who: number, q = 0.8): Track => ({ start, end, vec: look(who), w: 3, best: { t: start, q, box: [0, 0, 50, 50] } });

describe('finding faces', () => {
  it('reads a face from the finder’s grid and drops doubles and weak ones', () => {
    const out: Record<string, Float32Array> = {};
    for (const s of [8, 16, 32]) { const n = (FRAME / s) ** 2; out[`cls_${s}`] = new Float32Array(n); out[`obj_${s}`] = new Float32Array(n); out[`bbox_${s}`] = new Float32Array(n * 4); out[`kps_${s}`] = new Float32Array(n * 10); }
    const put = (cell: number, p: number) => { out.cls_16[cell] = p; out.obj_16[cell] = p; out.bbox_16.set([0.5, 0.5, Math.log(5), Math.log(6)], cell * 4); };
    put(40 * 10 + 5, 0.95);
    put(40 * 10 + 6, 0.9); // the same face, one cell further
    put(40 * 30 + 30, 0.4); // not sure
    const f = readFaces(out);
    expect(f).toHaveLength(1);
    expect([f[0].w, f[0].h, f[0].x, f[0].y].map(n => Math.round(n * 100) / 100)).toEqual([80, 96, 5.5 * 16 - 40, 10.5 * 16 - 48]);
  });
  it('lines a face up with the matcher’s template, whatever its size and tilt', () => {
    const turn = 0.4;
    const moved = MARKS.map((_, i) => { const k = i - (i % 2); const [x, y] = [MARKS[k], MARKS[k + 1]]; return (i % 2 ? Math.sin(turn) * x + Math.cos(turn) * y : Math.cos(turn) * x - Math.sin(turn) * y) * 2 + 150; });
    const m = alignment(moved);
    for (let k = 0; k < 10; k += 2) {
      expect(m.a * moved[k] - m.b * moved[k + 1] + m.tx).toBeCloseTo(MARKS[k], 3);
      expect(m.b * moved[k] + m.a * moved[k + 1] + m.ty).toBeCloseTo(MARKS[k + 1], 3);
    }
  });
  it('cuts the face out with red first', () => {
    const frame = new Uint8Array(FRAME * FRAME * 3);
    for (let i = 0; i < frame.length; i += 3) { frame[i] = 10; frame[i + 1] = 20; frame[i + 2] = 30; }
    const c = faceChip(frame, MARKS.map(m => m + 200));
    const mid = 56 * CHIP + 56;
    expect([c[mid], c[CHIP * CHIP + mid], c[2 * CHIP * CHIP + mid]].map(Math.round)).toEqual([30, 20, 10]);
  });
});

describe('following and grouping', () => {
  it('follows one face through a shot, survives a short miss, and stops at a cut', () => {
    const f = new FaceFollower(0.2, [2]);
    for (let i = 0; i < 20; i++) { const t = i * 0.2; f.add(t, i === 4 ? [] : [{ face: face(100 + i), vec: look(0) }]); }
    const t = f.finish();
    expect(t.map(x => [x.start, x.end])).toEqual([[0, 2], [2, 4]]);
  });
  it('keeps two people side by side apart', () => {
    const f = new FaceFollower(0.2, []);
    for (let i = 0; i < 10; i++) f.add(i * 0.2, [{ face: face(50), vec: look(0) }, { face: face(400), vec: look(1) }]);
    expect(f.finish()).toHaveLength(2);
  });
  it('finds the same person again in later shots', () => {
    const groups = groupPeople([track(0, 2, 0), track(2, 4, 1), track(4, 6, 0), track(6, 8, 2), track(8, 9, 1)]);
    expect(groups.map(g => [...g].sort()).sort()).toEqual([[0, 2], [1, 4], [3]]);
  });
  it('never calls two faces in the same picture one person, and lets unclear faces join but not decide', () => {
    expect(groupPeople([track(0, 2, 0), track(1, 3, 0)])).toHaveLength(2);
    expect(groupPeople([track(0, 2, 0), track(4, 5, 0, 0.1)])).toEqual([[0, 1]]);
    expect(groupPeople([track(0, 2, 0), track(4, 5, 1, 0.1)])).toEqual([[0]]);
  });
  it('lists the most seen person first and leaves out a blink', () => {
    const t = [track(0, 2, 0), track(2, 9, 1), track(9, 9.2, 2)];
    expect(namePeople(t, [[0], [1], [2]], 60).map(p => [p.name, p.secs])).toEqual([['Person 1', 7], ['Person 2', 2]]);
  });
});

describe('a person → pieces', () => {
  // A 0–4 and 10–14, B 2–6 and 10–12; shots change at 8 and 16
  const tracks = [track(0, 4, 0), track(10, 14, 0), track(2, 6, 1), track(10, 12, 1)];
  const people = [{ id: 'a', name: 'Asha', tracks: [0, 1] }, { id: 'b', name: 'Bala', tracks: [2, 3] }].map(p => ({ ...p, secs: 1, best: tracks[0].best }) as Person);
  const cut = (picked: string[], o: object) => peoplePieces(tracks, people, picked, readPeopleOptions({ gap: 0, min: 0.5, ...o }), [8, 16], 20).map(p => [p.group, p.start, p.end]);
  it('gives each person their own moments, with a little air', () => {
    expect(cut(['a'], {})).toEqual([['Asha', 0, 4.25], ['Asha', 9.75, 14.25]]);
    expect(cut(['a', 'b'], {}).map(x => x[0])).toEqual(['Asha', 'Asha', 'Bala', 'Bala']);
  });
  it('can take the whole shot', () => expect(cut(['a'], { shot: true })).toEqual([['Asha', 0, 8], ['Asha', 8, 16]]));
  it('can take only moments together, or alone', () => {
    expect(cut(['a', 'b'], { who: 'together' })).toEqual([['Asha + Bala', 1.75, 4.25], ['Asha + Bala', 9.75, 12.25]]);
    expect(cut(['a'], { who: 'alone' })).toEqual([['Asha', 0, 2.25], ['Asha', 11.75, 14.25]]);
  });
  it('never runs into the next shot', () => {
    const t = [track(5, 7.9, 0)];
    const p = [{ id: 'a', name: 'A', tracks: [0], secs: 3, best: t[0].best }];
    expect(peoplePieces(t, p, ['a'], readPeopleOptions({}), [8], 20)[0].end).toBe(8);
  });
  it('asks for nothing when nobody is picked', () => expect(cut([], {})).toEqual([]));
  it('joins spans', () => expect(joinSpans([{ start: 3, end: 5 }, { start: 0, end: 2 }, { start: 4, end: 6 }], 1)).toEqual([{ start: 0, end: 6 }]));
});

describe('joining pieces into one file', () => {
  it('keeps sound uncompressed until the end and never joins GIFs', () => {
    const o = readRenderOptions({ kind: 'video', join: true }, true, true);
    expect(o.join).toBe(true);
    expect(readRenderOptions({ kind: 'gif', join: true }, true, true).join).toBe(false);
    const part = pieceArgs('a', { start: 0, end: 5 }, 'o.mkv', o, true, true);
    expect(part).toContain('pcm_s16le');
    expect(part.join(' ')).not.toContain('loudnorm');
    expect(joinArgs('l.txt', 'o.mp4', o).join(' ')).toContain('-c:v copy');
  });
  it('keeps the people of each piece, and nothing that isn’t a person id', () => {
    const t = [track(0, 4, 0)];
    const p = [{ id: 'p1', name: 'A', tracks: [0], secs: 4, best: t[0].best }];
    expect(peoplePieces(t, p, ['p1'], readPeopleOptions({}), [], 20)[0].who).toEqual(['p1']);
    expect(readPieces([{ start: 0, end: 1, who: ['p1', '../x', 5] }], 5)[0].who).toEqual(['p1']);
  });
  it('remembers whose piece it is', () => expect(readPieces([{ start: 0, end: 1, group: ' Asha ' }], 5)[0].group).toBe('Asha'));
});
