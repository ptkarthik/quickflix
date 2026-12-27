import { audit, type AuditIn } from '../../../frontend/src/lib/reelAudit';
import { approved, decisions } from '../../../frontend/src/lib/edl';
import { ALL_WANTS, type EditorPlan } from '../../../frontend/src/lib/autoEdit';
import { NO_SHEET, addThoughts, keepTogether, lineKey, mustLines, orderMoves, split, type Review } from '../../../frontend/src/lib/review';

const c = (key: string, start: number, end: number, o = {}) => ({ key, ref: 'trl:a', name: 'me', start, end, dur: 60, hasAudio: true, volume: 1, size: 'fill', duck: true, ...o });
const w = (word: string, start: number, end: number) => ({ word, start, end });
const said = [{ n: 1, clip: 'a', start: 0, end: 4, text: 'hello there friends', words: [w('hello', 0, 1), w('there', 1, 2), w('friends', 3, 4)], refs: ['trl:a'] }, { n: 2, clip: 'a', start: 10, end: 14, text: 'the climax', words: [w('climax', 10, 14)], refs: ['trl:a'] }];
const L = (id: string, o = {}) => ({ id, row: 'text', kind: 'text', name: id, text: id, at: 0, len: 1, start: 0, dur: 0, hasAudio: false, volume: 1, box: { x: 0, y: 0, w: 1, h: 0.2 }, round: false, mirror: false, duck: false, ...o });
const base = (o: Partial<AuditIn> = {}, layers: unknown[] = [], ends = 4): AuditIn => {
  const a = c('a', 0, ends), p = [{ id: 'm-a', at: 0, secs: ends, label: 'me', clip: a }, { id: 'p1', at: ends, secs: 3, label: 'Slide' }];
  return { tl: { media: [a], layers } as never, pieces: p as never, total: 7, limit: 90, size: { w: 1080, h: 1920 }, said, must: [], lost: [], music: null, ...o };
};
const ids = (x: AuditIn) => audit(x).map(i => i.id);
describe('the check before export', () => {
  it('a clean timeline has nothing to fix', () => { expect(ids(base())).toEqual([]); });
  it('too long, a lost file, a marked sentence that is gone', () => { expect(ids(base({ total: 99, lost: ['trl:a'], must: [1, 2] }))).toEqual(['lost-0', 'must-2', 'long']); });
  it('a word cut in half, and the fix lets it finish', () => {
    const x = base({}, [], 3.5), i = audit(x)[0];
    expect(i.text).toContain('friends'); expect(i.fix!.run(x.tl).media[0].end).toBe(4.06);
  });
  it('the first bit of a sentence that was cut is trimmed, not finished', () => {
    const next = { n: 2, clip: 'a', start: 4, end: 7, text: 'Anna next', words: [w('Anna', 4, 4.6), w('next', 5, 7)], refs: ['trl:a'] };
    const x = base({ said: [said[0], next] }, [], 4.3), i = audit(x)[0];
    expect(i.fix!.label).toBe('Cut it off'); expect(i.fix!.run(x.tl).media[0].end).toBe(3.98);
  });
  it('subtitles that overlap, a sound over the voice, a block past the end', () => {
    const x = base({}, [L('s1', { words: 'karaoke', at: 0, len: 2 }), L('s2', { words: 'karaoke', at: 1, len: 1 }), L('x', { row: 'sound', kind: 'sound', ref: 'trl:x', hasAudio: true, at: 1, len: 20 })]);
    const l = audit(x);
    expect(l.map(i => i.id).sort()).toEqual(['loud', 'past', 'subs-over']);
    const t = l.reduce((q, i) => i.fix!.run(q), x.tl);
    expect(audit({ ...x, tl: t })).toEqual([]);
  });
});

const plan: EditorPlan = { idea: '', cut: [{ n: 1, why: 'again', sure: 80 }, { n: 2, why: 'long', sure: 60 }], titleAfter: 0, hook: 'Hey', texts: [], zooms: [], show: [{ n: 1, v: 1 }, { n: 2, v: 2 }], subs: [], look: '', lookAmt: 30, joins: [], mood: '' };
describe('the list of decisions', () => {
  const x = { plan: { ...plan, cut: [plan.cut[0]] }, want: ALL_WANTS, heard: [{ id: 'a', lines: said, grade: {}, heard: true }], visuals: [{ v: 1, kind: 'shot' as const, label: 'F' }, { v: 2, kind: 'shot' as const, label: 'F', lay: { ref: 'trl:f', name: 'F', start: 3, end: 5, dur: 9, zoom: 1 } }], pairs: [{ v: 2, n: 2, fit: 8, why: 'fits' }], names: new Map([['a', 'My video']]), cleaned: [], hasTitle: false, must: [] };
  it('says what, from which file, why and how sure; no picture on a line that goes', () => {
    const d = decisions(x);
    expect(d.filter(q => q.type === 'CUT')).toEqual([expect.objectContaining({ id: 'cut-1', source: 'My video', from: 0, to: 4, why: 'again', sure: 80 })]);
    expect(d.filter(q => q.type === 'OVERLAY')).toEqual([expect.objectContaining({ id: 'show-2', from: 3, to: 5, why: 'fits', sure: 80 })]);
  });
  it('a marked line can’t be in it; what you reject is out of the plan', () => {
    expect(decisions({ ...x, must: [1] }).some(d => d.type === 'CUT')).toBe(false);
    const a = approved(plan, ALL_WANTS, new Set(['cut-1', 'show-2', 'hook', 'subs', 'clean']));
    expect([a.plan.cut.map(q => q.n), a.plan.show.map(q => q.v), a.plan.hook, a.want.subs, a.clean]).toEqual([[2], [1], '', false, false]);
  });
});
describe('thoughts', () => {
  const r = { lines: [{ n: 1, with: 0 }, { n: 2, with: 1 }], points: [{ id: 1, lines: [5, 6] }, { id: 2, lines: [2] }, { id: 3, lines: [] }], order: [2, 1, 3] } as unknown as Review;
  it('a list or a script becomes one thought each, word for word', () => {
    expect(split('- Camera is great\n2. Music is weak')).toEqual(['Camera is great', 'Music is weak']);
    expect(split('The first half is slow. I give it 3.5 out of 5! Go and watch it.')).toEqual(['The first half is slow.', 'I give it 3.5 out of 5!', 'Go and watch it.']);
  });
  it('marked thoughts and sentences protect their lines', () => {
    const s = addThoughts(NO_SHEET, ['a', 'b']); s.thoughts[1].must = true; s.keep = [lineKey({ start: 10.1 })];
    expect(mustLines(s, r, [{ ...said[0], n: 1 }, { ...said[1], n: 9 }])).toEqual([2, 9]);
  });
  it('a line that another one needs is not cut alone', () => { expect(keepTogether([{ n: 1 }], r)).toEqual([]); expect(keepTogether([{ n: 1 }, { n: 2 }], r)).toHaveLength(2); });
  it('another order as moves', () => { expect(orderMoves(r)).toEqual([{ lines: [5, 6], after: 2 }]); });
});
