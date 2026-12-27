import { readCompareAsk, readCompared, readScenes, scenesOf, scenesPrompt } from './scenes.util';

it('scenes: from cut to cut, without black, long takes in parts, blinks left out', () => {
  const s = scenesOf(30, [5, 5.4, 8, 20], [[8, 9]]);
  expect(s[0]).toEqual({ start: 0.06, end: 2.49 });
  expect(s.some(q => q.start < 5.4 && q.end > 5)).toBe(false);
  expect(s.some(q => q.start < 9 && q.end > 8)).toBe(false);
  expect(s.every(q => q.end - q.start >= 0.7 && q.end - q.start <= 4.5)).toBe(true);
  expect(scenesOf(30, [])).toHaveLength(10);
  const many = scenesOf(400, Array.from({ length: 300 }, (_, i) => i * 1.3 + 1), [], 50);
  expect(many).toHaveLength(50);
  expect(many.every((q, i) => !i || q.start > many[i - 1].start)).toBe(true);
});
it('scenes: an answer that skips most of them is no answer', () => {
  const cuts = scenesOf(12, [3, 6, 9]);
  expect(scenesPrompt('X', cuts.length)).toContain('4 pictures');
  expect(readScenes({ scenes: [{ s: 1, what: 'a man' }] }, cuts)).toBeNull();
  const r = readScenes({ scenes: [{ s: 1, what: 'a man runs', x: 80 }, { s: 2, what: 'TITLE', card: true }, { s: 9, what: 'none' }] }, cuts)!;
  expect(r.map(q => [q.what, q.x, q.card])).toEqual([['a man runs', 0.8, false], ['TITLE', 0.5, true], ['', 0.5, false], ['', 0.5, false]]);
});
it('comparing: a point you share needs a line of yours that says it', () => {
  const a = readCompareAsk({ title: 'X', lines: [{ n: 1, text: 'acting super' }], critics: [{ by: 'A', text: 'Fine acting', rating: '3/5' }, { by: 'B', text: '' }] });
  expect(a.critics).toHaveLength(1);
  const r = readCompared({ agree: [{ topic: 'acting', lines: [1], they: 'good' }, { topic: 'music', lines: [7], they: 'good' }], missed: [{ topic: 'pace', they: 'slow', ask: 'Slow?' }], gist: 'fine' }, a)!;
  expect(r.agree.map(p => p.topic)).toEqual(['acting']);
  expect(r.missed).toHaveLength(1);
  expect(readCompared({ hi: 1 }, a)).toBeNull();
});
