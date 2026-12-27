import { heardAt, lineSpan, planOps, type EditOp, type Said } from '../../../frontend/src/lib/editOps';
import type { Piece, Visual } from '../../../frontend/src/lib/autoEdit';

const S = (n: number, start: number, end: number, text = `line ${n}`): Said => ({ n, clip: 'x', start, end, text, words: [], refs: ['trl:a', 'trl:clean'] });
const SAID = [S(1, 0, 3), S(2, 4, 8), S(3, 8, 12), S(4, 14, 18), S(5, 18, 21)];
const clip = (key: string, start: number, end: number) => ({ key, ref: 'trl:clean', name: 'me', start, end, dur: 30, hasAudio: true, volume: 1, size: 'fill', duck: true });
const P = (id: string, at: number, secs: number, c?: ReturnType<typeof clip>): Piece => ({ id, at, secs, label: id, clip: c, kind: c ? undefined : 'story' });
// you (1) · you (2, 3) · a story while your voice says line 4 · you (5) · the last slide
const pieces = [P('m-a', 0, 3, clip('a', 0, 3)), P('m-b', 3, 8, clip('b', 4, 12)), P('s0-0', 11, 4), P('m-c', 15, 3, clip('c', 18, 21)), P('p1', 18, 3)];
const L = (id: string, o: Record<string, unknown>) => ({ id, row: 'over', kind: 'video', name: id, at: 0, len: 1, start: 0, dur: 30, hasAudio: true, volume: 0, box: { x: 0, y: 0, w: 1, h: 1 }, round: false, mirror: false, duck: false, ...o }) as never;
const layers = [L('voice-1', { row: 'sound', kind: 'sound', ref: 'trl:clean', at: 11, start: 14, len: 4, volume: 1 }), L('shown-1', { ref: 'trl:film', at: 7.2, len: 3 }), L('t2', { row: 'text', kind: 'text', text: 'two', at: 3.5, len: 2 }), L('t3', { row: 'text', kind: 'text', text: 'three', at: 8, len: 2 })];
const visuals: Visual[] = [{ v: 1, kind: 'shot', label: 'Film', lay: { ref: 'trl:film', name: 'Film', start: 5, end: 9, dur: 90, zoom: 1 } }];
const op = (o: Partial<EditOp> & { do: EditOp['do'] }): EditOp => ({ lines: [], on: '', v: 0, after: 0, value: '', amount: 0, why: '', sure: 80, ...o });
const run = (ops: EditOp[], must: number[] = []) => {
  let k = 0;
  const p = planOps({ tl: { media: pieces.flatMap(q => (q.clip ? [q.clip] : [])), layers, joins: { 'm-c': { type: 'fade', d: 0.3 } }, fx: { 'm-b': { look: 'fresh', move: 'punch' } } } as never, pieces, said: SAID, visuals, ops, must, key: () => `n${k++}` });
  let at = 0;
  const now = p.order.map(id => { const c = p.tl.media.find(m => `m-${m.key}` === id); const secs = c ? c.end - c.start : p.secs[id] ?? pieces.find(q => q.id === id)!.secs; const q: Piece = { id, at, secs, label: id, clip: c, fx: p.tl.fx?.[id] }; at += secs; return q; });
  const top = p.layers(now, { key: () => 'z', shot: (v, a, len) => L('shown-new', { at: a, len, name: v.label }), text: (t, a, len) => L('new-text', { row: 'text', kind: 'text', text: t, at: a, len }), subs: (l, f) => [L(`sub-${l.n}`, { row: 'text', kind: 'text', at: f(l.start) ?? -1, len: 1 })] });
  return { ...p, now, top, clips: p.tl.media.map(m => [m.start, m.end]), ids: top.map(l => l.id).sort() };
};

describe('the chat on the timeline', () => {
  it('knows where a line is, also under a slide', () => {
    expect(SAID.map(s => lineSpan(s, pieces, layers)?.[0])).toEqual([0.05, 3.05, 7.05, 11.05, 15.05]);
    expect(heardAt(pieces, layers, 12)).toEqual({ ref: 'trl:clean', t: 15 });
  });
  it('cuts half of a clip: its text and its shot go along, the rest moves up', () => {
    const r = run([op({ do: 'cut', lines: [3] })]);
    expect(r.clips).toEqual([[0, 3], [4, 8], [18, 21]]);
    expect(r.ids).toEqual(['t2', 'voice-1']);
    expect(r.top.find(l => l.id === 'voice-1')!.at).toBe(7);
  });
  it('cuts a line that is under a slide: the slide goes too', () => {
    const r = run([op({ do: 'cut', lines: [4] })]);
    expect(r.order).toEqual(['m-a', 'm-b', 'm-c', 'p1']); expect(r.gone).toEqual(['s0-0']); expect(r.ids).not.toContain('voice-1');
  });
  it('a marked line stays, and never everything goes', () => {
    const r = run([op({ do: 'cut', lines: [2] })], [2]);
    expect(r.done).toBe(0); expect(r.notes[0]).toContain('must stay');
    expect(run([op({ do: 'cut', lines: [1, 2, 3, 4, 5] })]).order).toHaveLength(5);
  });
  it('brings a line back where it was said, with its subtitle', () => {
    const r = run([op({ do: 'cut', lines: [2] }), op({ do: 'keep', lines: [2] })]);
    expect(r.clips.sort((a, b) => a[0] - b[0])).toEqual([[0, 3], [4, 8], [8, 12], [18, 21]]);
    expect(r.now.filter(p => p.clip).map(p => p.clip!.start)).toEqual([0, 4, 8, 18]);
    expect(r.top.find(l => l.id === 'sub-2')!.at).toBe(3);
  });
  it('moves a sentence; what lies on it follows', () => {
    const r = run([op({ do: 'move', lines: [3], after: 0 })]);
    expect(r.now.filter(p => p.clip).map(p => p.clip!.start)).toEqual([8, 0, 4, 18]);
    expect(r.top.find(l => l.id === 't3')!.at).toBe(1); expect(r.top.find(l => l.id === 't2')!.at).toBe(7.5);
  });
  it('moves a sentence that is under a slide, slide and voice together', () => {
    const r = run([op({ do: 'move', lines: [4], after: 1 })]);
    expect(r.order).toEqual(['m-a', 's0-0', 'm-b', 'm-c', 'p1']); expect(r.top.find(l => l.id === 'voice-1')!.at).toBe(3);
  });
  it('your face: the shot over you goes, a slide becomes you', () => {
    const r = run([op({ do: 'face', lines: [3, 4] })]);
    expect(r.ids).not.toContain('shown-1'); expect(r.ids).not.toContain('voice-1'); expect(r.gone).toEqual(['s0-0']);
    expect(r.now.map(p => p.clip?.start)).toEqual([0, 4, 14, 18, undefined]);
  });
  it('shows another shot instead of the one that is there; not over a slide', () => {
    expect(run([op({ do: 'show', lines: [3], v: 1 })]).ids).toEqual(['shown-new', 't2', 't3', 'voice-1']);
    expect(run([op({ do: 'show', lines: [4], v: 1 })]).notes[0]).toContain('already');
  });
  it('texts, loudness, transitions, looks, order', () => {
    const r = run([op({ do: 'text', lines: [2], value: 'Wow' }), op({ do: 'untext', on: 't2' }), op({ do: 'volume', on: 'music', amount: 40 }), op({ do: 'volume', on: 'voice', amount: 120 }), op({ do: 'transition', on: 'm-b', value: 'fade', amount: 4 }), op({ do: 'look', on: 'all', value: 'teal', amount: 20 }), op({ do: 'place', on: 'p1', value: 'm-a' }), op({ do: 'length', on: 'p1', amount: 25 })]);
    expect(r.done).toBe(8); expect(r.ids).toContain('new-text'); expect(r.ids).not.toContain('t2');
    expect(r.musicVolume).toBe(0.4); expect(r.tl.media.every(m => m.volume === 1.2)).toBe(true); expect(r.top.find(l => l.id === 'voice-1')!.volume).toBe(1.2);
    expect(r.tl.joins!['m-b']).toEqual({ type: 'fade', d: 0.4 }); expect(r.tl.master).toEqual({ look: 'teal', lookAmt: 20 }); expect(r.order[1]).toBe('p1'); expect(r.secs.p1).toBe(2.5);
  });
  it('taking out a slide you talk over keeps your words', () => { const r = run([op({ do: 'remove', on: 's0-0' })]); expect(r.now[2].clip).toMatchObject({ start: 14, end: 18 }); });
});
