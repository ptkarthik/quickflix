import { readFileSync } from 'node:fs';
import { ALL_WANTS, arrange, onTop, shotsOf, visualsOf, type EditorPlan, type FilmShots, type HeardClip, type Line, type Piece, type Scene } from '../../../frontend/src/lib/autoEdit';
import { approved, decisions } from '../../../frontend/src/lib/edl';
import { BLIPS, FEELS } from './editor.util';

const scene = (i: number, more: Partial<Scene> = {}): Scene => ({ start: i * 3, end: i * 3 + 2.5, what: `scene ${i}`, mood: 'tense', x: 0.5, card: false, spoiler: false, ...more });
const film = (more: Partial<FilmShots> = {}): FilmShots => ({ title: 'X', ref: 'trl:x', secs: 120, zoom: 1, clips: [{ start: 3.2, end: 5 }], scenes: Array.from({ length: 30 }, (_, i) => scene(i)), ...more });
const line = (n: number): Line => ({ n, clip: 'm-a', start: n * 4, end: n * 4 + 3.8, text: `line ${n}`, words: [] });
const LINES = Array.from({ length: 12 }, (_, i) => line(i + 1));
const heard: HeardClip[] = [{ id: 'm-a', lines: LINES, grade: {}, heard: true }];
const plan: EditorPlan = { idea: 'x', cut: [], titleAfter: 0, hook: '', texts: [], zooms: [], show: [], subs: [], look: '', lookAmt: 30, joins: [], mood: '' };
const now: Piece[] = [{ id: 'm-a', at: 0, secs: 60, label: 'me', clip: { key: 'a', ref: 'trl:talk', name: 'me', start: 0, end: 60, dur: 60, hasAudio: true, volume: 1, size: 'fill', duck: true } }];

it('the whole trailer is offered, without title cards, and without spoilers when you want none', () => {
  const f = film({ scenes: [scene(0, { card: true }), scene(1), scene(2, { spoiler: true }), scene(3)] });
  expect(shotsOf(f, 50).map(s => s.lay!.start)).toEqual([3, 6, 9]);
  expect(shotsOf(f, 50, true).map(s => s.lay!.start)).toEqual([3, 9]);
  expect(shotsOf(f, 50)[0]).toMatchObject({ seen: true, what: 'scene 1, tense' });
  const some = shotsOf(film(), 10);
  expect(some).toHaveLength(10);
  expect(some[9].lay!.start).toBeGreaterThan(80);
  // nobody could look: the best moments, as before
  expect(shotsOf(film({ scenes: undefined }), 10).map(s => s.lay!.start)).toEqual([3.2]);
});
it('your own cuts come first and are used, also when they only half fit', () => {
  const v = visualsOf(now, heard, [], [film({ mine: true, clips: [{ start: 3.2, end: 5 }, { start: 30.2, end: 32 }] })]);
  expect(v.filter(x => x.mine).map(x => x.v)).toEqual([1, 2]);
  expect(v.filter(x => !x.mine).some(x => x.lay!.start === 3)).toBe(false);
  const show = arrange(plan, LINES, v, [{ v: 1, n: 5, fit: 4, why: '' }]).show;
  expect(show).toContainEqual({ n: 5, v: 1 });
  expect(show.some(s => s.v === 2)).toBe(true);
});
it('nothing in the trailer fits: two shots at most', () => {
  const v = visualsOf(now, heard, [], [film()]);
  expect(arrange(plan, LINES, v, []).show).toHaveLength(2);
  expect(arrange(plan, LINES, v, [{ v: 7, n: 4, fit: 9, why: '' }, { v: 8, n: 6, fit: 3, why: '' }]).show).toEqual([{ n: 4, v: 7 }]);
});
it('a long line gets a second shot only when that one fits it too', () => {
  const visuals = visualsOf(now, heard, [], [film()]);
  const show = (pairs: Array<{ v: number; n: number; fit: number; why: string }>) => onTop({ visuals, pairs, now, heard, refOf: () => 'trl:talk', plan: { ...plan, show: [{ n: 4, v: 7 }] }, want: ALL_WANTS, back: [] }).show.map(s => s.v);
  expect(show([{ v: 7, n: 4, fit: 9, why: '' }])).toEqual([7]);
  expect(show([{ v: 7, n: 4, fit: 9, why: '' }, { v: 20, n: 4, fit: 7, why: '' }, { v: 21, n: 5, fit: 9, why: '' }])).toEqual([7, 20]);
});
it('stickers and sounds land on their lines, go with a cut line, and can be refused', () => {
  const p: EditorPlan = { ...plan, cut: [{ n: 6, why: 'x' }], stickers: [{ n: 3, feel: 'laugh' }, { n: 6, feel: 'sad' }], sounds: [{ n: 5, kind: 'whoosh' }] };
  const t = onTop({ now, heard, refOf: () => 'trl:talk', plan: p, want: ALL_WANTS, back: [] });
  expect(t.stickers).toEqual([{ at: 12.3, len: 2.2, feel: 'laugh' }]);
  expect(t.sounds).toEqual([{ at: 19.88, kind: 'whoosh' }]);
  const list = decisions({ plan: p, want: ALL_WANTS, heard, visuals: [], pairs: [], names: new Map(), cleaned: [], hasTitle: false, must: [] }).map(d => d.id);
  expect(list).toEqual(expect.arrayContaining(['stick-3', 'blip-5']));
  const ok = approved(p, ALL_WANTS, new Set(['stick-3', 'blip-5'])).plan;
  expect([ok.stickers!.map(s => s.n), ok.sounds]).toEqual([[6], []]);
});
it('the app has a sticker and a sound for everything the AI may ask for', () => {
  const src = readFileSync('../frontend/src/lib/feel.ts', 'utf8');
  for (const k of [...FEELS, ...BLIPS]) expect(src).toContain(`${k}: '`);
});
