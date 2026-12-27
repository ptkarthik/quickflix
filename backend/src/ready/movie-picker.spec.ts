// the desk's web calls aren't needed here
jest.mock('@/lib/api', () => ({ apiFetch: jest.fn() }), { virtual: true });
import { followTitles, movedTo } from '../../../frontend/src/lib/postOrder';
import { fitDraft } from '../../../frontend/src/lib/reelDraft';
import { cinemaMisfit, ottMisfit } from '../../../frontend/src/lib/readyPosts';

const owner = (k: string) => (k.startsWith('c:s-') ? k.slice(4) : undefined);

describe('choosing the movies of a ready-made post', () => {
  const was = ['cover', 't:a', 'c:s-a', 't:b', 'c:s-b', 'c:mine', 'outro'];
  it('puts a new movie where it stands in the list', () => {
    expect(followTitles(was, ['a', 'x', 'b'], owner)).toEqual(['cover', 't:a', 'c:s-a', 't:x', 't:b', 'c:s-b', 'c:mine', 'outro']);
  });
  it('takes a movie out with its slides and keeps your own slide', () => {
    expect(followTitles(was, ['a'], owner)).toEqual(['cover', 't:a', 'c:s-a', 'c:mine', 'outro']);
  });
  it('moves a movie together with its slides', () => {
    expect(followTitles(was, ['b', 'a'], owner)).toEqual(['cover', 't:b', 'c:s-b', 'c:mine', 't:a', 'c:s-a', 'outro']);
    expect(movedTo(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
  });
  it('keeps a movie you added though its date is outside the post, but not a hidden one', () => {
    const r = { status: 'PENDING', releaseDate: '2027-02-01' } as never, p = { windowFrom: '2026-12-21', windowTo: '2026-12-27', style: 'cinema-weekly' };
    expect(ottMisfit(r, p)).toContain('date moved');
    expect(ottMisfit(r, p, true)).toBeNull();
    expect(cinemaMisfit(r, p, '2026-12-24', true)).toBeNull();
    expect(ottMisfit({ status: 'REJECTED' } as never, p, true)).toBe('hidden by you');
  });
});

describe('the Reel edit after the movies changed', () => {
  const slides = (...f: string[]) => ({ labels: ['', ...f.flatMap(x => [x, '']), ''], films: f });
  const draft = (over = {}) => ({
    slides: slides('A', 'B'), skip: [3], trailers: {},
    edits: { removed: [], secs: { p1: 4, 's1-0': 6, p5: 2 }, order: ['p0', 'p1', 's0-0', 'p3', 's1-0', 'p5'] },
    tl: { media: [], layers: [], fx: { p3: { look: 'x' } }, joins: { 's0-0': { type: 'fade', d: 1 } } }, ...over,
  }) as never as Parameters<typeof fitDraft>[0];
  it('follows the films when one is inserted between them', () => {
    const d = fitDraft(draft(), slides('A', 'N', 'B'));
    expect(d.skip).toEqual([5]);
    expect(d.edits.secs).toEqual({ p1: 4, 's2-0': 6, p7: 2 });
    expect(d.edits.order).toEqual(['p0', 'p1', 's0-0', 'p5', 's2-0', 'p7']);
    expect(Object.keys(d.tl.fx!)).toEqual(['p5']);
  });
  it('drops only what belonged to a film taken out', () => {
    const d = fitDraft(draft(), slides('B'));
    expect(d.edits.secs).toEqual({ 's0-0': 6, p3: 2 });
    expect(d.edits.order).toEqual(['p0', 'p1', 's0-0', 'p3']);
    expect(d.tl.joins).toEqual({});
  });
  it('leaves an edit alone when the films are the same', () => { const d = draft(); expect(fitDraft(d, slides('A', 'B'))).toBe(d); });
});
