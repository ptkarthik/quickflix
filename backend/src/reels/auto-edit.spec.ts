import { ALL_WANTS, arrange, bringForward, carry, doubles, editTimeline, fitPlan, hushed, leadLayer, onTop, panTo, subLen, visualsOf, reelTime, timedWords, type EditorPlan, type HeardClip, type Line, type Piece } from '../../../frontend/src/lib/autoEdit';

const clip = (key: string, start: number, end: number, more = {}) => ({ key, ref: 'trl:talk', name: 'VID20261224', start, end, dur: 60, hasAudio: true, volume: 1, size: 'fill', duck: true, ...more });
const line = (n: number, start: number, end: number, text: string): Line => { const w = text.split(' '); const d = (end - start) / w.length; return { n, clip: 'm-a', start, end, text, words: w.map((word, i) => ({ word, start: start + i * d, end: start + (i + 1) * d })) }; };
const LINES = [line(1, 0, 3, 'vanakkam naan karthik'), line(2, 5, 9, 'OTT la niraya movies'), line(3, 12, 13, 'okay ngala'), line(4, 13.1, 20, 'paathu enjoy pannunga ellarum'), line(5, 22, 24, 'list pinnadi varum')];
const heard: HeardClip[] = [{ id: 'm-a', lines: LINES, grade: { contrast: 20 }, heard: true }];
const plan: EditorPlan = { idea: '', cut: [{ n: 3, why: 'filler' }], titleAfter: 1, hook: 'New on OTT', texts: [{ n: 2, text: 'Big week' }, { n: 5, text: 'Full list' }], zooms: [{ n: 2, how: 'punch' }], show: [{ n: 4, v: 1 }], subs: [{ n: 2, text: 'OTT la romba niraya movies' }], look: 'fresh', lookAmt: 30, joins: ['whipleft', 'fade'], mood: 'Mass' };
const pieces: Piece[] = [
  { id: 'm-a', at: 0, secs: 30, label: 'talk', clip: clip('a', 0, 30) }, { id: 'm-mytitle', at: 30, secs: 7, label: 'title', clip: clip('mytitle', 0, 7, { ref: 'trl:t', name: 'My title', title: 'afterCover' }) },
  { id: 'p1', at: 37, secs: 2, label: 'Slide 2' }, { id: 'p2', at: 39, secs: 2, label: 'Slide 3' },
];
const layer = (o: Record<string, unknown>) => ({ id: 'l', row: 'text', kind: 'text', name: 'x', at: 0, len: 2, start: 0, dur: 0, hasAudio: false, volume: 1, box: { x: 0, y: 0, w: 1, h: 1 }, round: false, mirror: false, duck: false, ...o }) as never;
const run = (over: Record<string, unknown> = {}, tlOver = {}) => {
  let i = 0;
  return editTimeline({ tl: { media: pieces.flatMap(p => (p.clip ? [p.clip] : [])), layers: [], ...tlOver } as never, pieces, heard, plan, want: ALL_WANTS, back: [], key: () => `k${i++}`, clean: l => [[l.start, l.end]], ...over });
};
/** the new pieces one after another, as the Reel maker places them */
const laid = (r: ReturnType<typeof run>): Piece[] => { let at = 0; return r.order.map(id => { const c = r.tl.media.find(m => `m-${m.key}` === id); const secs = c ? c.end - c.start : 2; const p = { id, at, secs, label: '', clip: c, fx: r.tl.fx?.[id] }; at += secs; return p; }); };

describe('edit it for me: the timeline', () => {
  it('cuts pauses and lines, puts the title after the greeting', () => {
    const r = run();
    expect(r.order).toEqual(['m-k0', 'm-mytitle', 'm-k1', 'm-k2', 'm-k3', 'p1', 'p2']);
    expect(r.tl.media.filter(m => m.ref === 'trl:talk').map(m => [m.start, m.end])).toEqual([[0, 3], [5, 9], [13.1, 20], [22, 24]]);
    expect(Math.round(r.saved * 10) / 10).toBe(30 - 15.9);
  });
  it('a cut you took back returns, joined to the line right after it', () => {
    expect(run({ back: [3] }).tl.media.filter(m => m.ref === 'trl:talk').map(m => [m.start, m.end])).toEqual([[0, 3], [5, 9], [12, 20], [22, 24]]);
  });
  it('brightens, cleans the voice, moves, and joins; hard cuts inside the talk', () => {
    const r = run();
    const fx = r.tl.fx!, j = r.tl.joins!;
    expect(fx['m-k1']).toMatchObject({ grade: { contrast: 20 }, look: 'fresh', voice: 'studio', move: 'punch' });
    expect(fx['m-mytitle']).toBeUndefined(); // your title stays as it is
    expect(j['m-k1'].type).toBe('cut');
    expect(j['m-k0'].type).toBe('cut'); // into the title
    expect(j['m-k3']).toEqual({ type: 'whipleft', d: 0.35, whoosh: true });
    expect(j.p1.type).toBe('fade');
    expect(fx.p1.move).toBe('pushin'); expect(fx.p2.move).toBe('pullout');
  });
  it('keeps what you set yourself', () => {
    const r = run({}, { fx: { 'm-a': { look: 'noir', grade: { exposure: 5 }, voice: 'deep', move: 'hand' }, p1: { move: 'panup' } }, joins: { p1: { type: 'spin', d: 0.5 }, 'm-a': { type: 'glow', d: 0.4 } } });
    expect(r.tl.fx!['m-k1']).toMatchObject({ look: 'noir', grade: { exposure: 5 }, voice: 'deep', move: 'hand' });
    expect(r.tl.fx!.p1.move).toBe('panup');
    expect([r.tl.joins!.p1.type, r.tl.joins!['m-k3'].type]).toEqual(['spin', 'glow']);
  });
  it('does only what is ticked', () => {
    const r = run({ want: { ...ALL_WANTS, cut: false, colour: false, moves: false, joins: false, title: false, voice: false } });
    expect(r.order).toEqual(['m-a', 'm-mytitle', 'p1', 'p2']);
    expect([r.tl.fx, r.tl.joins]).toEqual([{}, {}]);
    // the title alone: the talk is split once, nothing is lost
    expect(run({ want: { ...ALL_WANTS, cut: false } }).tl.media.filter(m => m.ref === 'trl:talk').map(m => [m.start, m.end])).toEqual([[0, 3], [3, 30]]);
  });
  it('a clip at another speed is not cut', () => {
    const r = run({}, { fx: { 'm-a': { speed: 2 } } });
    expect(r.order).toContain('m-a');
  });
  it('takes out the same video lying on top of itself', () => {
    const top = layer({ id: 'd', row: 'over', kind: 'video', ref: 'phone:v-1.mp4', name: 'VID20261224.mp4', len: 30, dur: 60 }), other = layer({ id: 'o', row: 'over', kind: 'video', ref: 'trl:x', name: 'Trailer', len: 3, dur: 90 });
    expect(doubles([top, other], pieces).map(l => l.id)).toEqual(['d']);
    expect(run({}, { layers: [top, other] }).tl.layers.map(l => l.id)).toEqual(['o']);
  });
});
describe('edit it for me: what lies on top', () => {
  const now = laid(run());
  it('finds a moment of the video in the new Reel', () => {
    expect(reelTime(now, c => c.ref === 'trl:talk', 6)).toBe(11); // 3 s talk + 7 s title + 1 s
    expect(reelTime(now, c => c.ref === 'trl:talk', 10)).toBe(14); // cut out: the next kept moment
  });
  it('your own text goes along with its moment and its slide', () => {
    expect(carry([layer({ at: 6 }), layer({ at: 37.5 }), layer({ at: 6, auto: { id: 'x' } })], pieces, now).map(l => l.at)).toEqual([11, now.find(p => p.id === 'p1')!.at + 0.5, 6]);
  });
  it('corrected words get the times of what was said', () => {
    const w = timedWords(LINES[1], 'OTT la romba niraya movies');
    expect(w).toHaveLength(5);
    expect(w[0].start).toBe(5); expect(w[4].end).toBe(9);
    expect(w.every((x, i) => !i || x.start >= w[i - 1].start)).toBe(true);
  });
  it('hook, key words, subtitles and trailer shots land on their lines', () => {
    const visuals = [{ v: 1, kind: 'shot' as const, label: 'Kanaa', lay: { ref: 'trl:k', name: 'Kanaa', start: 5, end: 9, dur: 90, zoom: 1 } }];
    const t = onTop({ visuals, now, heard, refOf: () => 'trl:talk', plan, want: ALL_WANTS, back: [] });
    expect(t.hook).toMatchObject({ at: 0.15, text: 'New on OTT' });
    expect(t.texts.map(x => x.text)).toEqual(['Big week', 'Full list']);
    expect(t.texts[0].at).toBeCloseTo(10.1);
    expect(t.show).toEqual([{ at: 14.25, len: 4, v: 1 }]);
    expect(t.words).toHaveLength(4); // one per line, never mixed
    const all = t.words.flat();
    expect(all.map(w => w.word).join(' ')).toBe('vanakkam naan karthik OTT la romba niraya movies paathu enjoy pannunga ellarum list pinnadi varum');
    expect(all.every((w, i) => w.end > w.start && (!i || w.start >= all[i - 1].start))).toBe(true);
    // nothing of the talk's words lies over the title (3–10 s)
    expect(all.some(w => w.start > 3.05 && w.start < 9.95)).toBe(false);
  });
});
it('two subtitles never show at the same moment, also not for one frame', () => {
  for (const [at, end, next] of [[81.153, 82.44, 82.0933], [10, 10.1, 10.2], [5, 7, 6.999]]) expect(at + subLen(at, end, next)).toBeLessThanOrEqual(next - 0.0199);
  expect(subLen(1, 2.35)).toBe(1.35);
  expect(subLen(1, 1.1)).toBe(0.3);
});
describe('edit it for me: you first, everything else where you talk about it', () => {
  const slides: Piece[] = [{ id: 'p0', at: 0, secs: 7, label: 'Slide 1 · Kanaa', kind: 'slide' }, { id: 's0-0', at: 7, secs: 4, label: 'Story · Kanaa', kind: 'story', what: 'A girl plays cricket' }, { id: 't0-0', at: 11, secs: 2, label: 'Kanaa · shot 1', kind: 'shot' }];
  const corner = (o = {}) => layer({ id: 'me', row: 'over', kind: 'video', name: 'Phone', ref: 'trl:talk', at: 0, len: 13, start: 0, dur: 30, hasAudio: true, ...o });
  const many = Array.from({ length: 10 }, (_, i) => line(i + 1, i * 3, i * 3 + 2.8, `one two three ${i}`));
  const films = [{ title: 'Kanaa', ref: 'trl:k', secs: 90, zoom: 1.3, clips: [{ start: 5, end: 6.4 }, { start: 20, end: 22 }, { start: 30, end: 30.4 }] }];
  it('your video from the corner becomes the main one, to its own end', () => {
    expect(leadLayer([corner()], slides, [])).toBeTruthy();
    expect(leadLayer([corner()], pieces, [])).toBeNull(); // you talk on the main track already
    expect(leadLayer([corner()], slides, ['trl:talk'])).toBeNull(); // a trailer isn't you
    expect(leadLayer([corner({ volume: 0 })], slides, [])).toBeNull();
    const r = bringForward({ media: [], layers: [corner()] } as never, slides, corner(), 'z');
    expect(r.order).toEqual(['m-z', 'p0', 's0-0', 't0-0']);
    expect(r.tl.media[0]).toMatchObject({ start: 0, end: 30, volume: 1, size: 'fill' });
    expect(r.tl.layers).toHaveLength(0);
    // ended by you before the Reel's end: that stays
    expect(bringForward({ media: [], layers: [] } as never, slides, corner({ len: 9 }), 'z').tl.media[0].end).toBe(9);
  });
  const at0: Piece[] = [{ id: 'm-z', at: 0, secs: 30, label: 'me', clip: clip('z', 0, 30) }, ...slides];
  const ears: HeardClip[] = [{ id: 'm-z', lines: many, grade: {}, heard: true }];
  const plain: EditorPlan = { ...plan, cut: [], texts: [], zooms: [], show: [], subs: [], titleAfter: 0 };
  it('knows what can be shown: one slide stays for the end, tiny shots are left out', () => {
    const v = visualsOf(at0, ears, [], films);
    expect(v.map(x => [x.v, x.kind])).toEqual([[1, 'story'], [2, 'shot'], [3, 'shot']]);
    expect(v[0].what).toBe('A girl plays cricket');
  });
  it('what the AI forgot is placed, never on the greeting or the last words', () => {
    const v = visualsOf(at0, ears, [], films);
    const p = arrange(plain, many, v, [{ n: 1, v: 2, fit: 10, why: '' }, { n: 5, v: 3, fit: 9, why: '' }, { n: 5, v: 1, fit: 8, why: '' }, { n: 6, v: 2, fit: 4, why: '' }]);
    expect(p.show).toHaveLength(2); // the shot without a real match stays out
    expect(p.show).toContainEqual({ n: 5, v: 3 });
    expect(p.show.every(s => s.n > 1 && s.n < 9)).toBe(true);
    expect(arrange(plain, many.map(l => (l.n === 6 ? { ...l, text: 'andha Kanaa padam' } : l)), v).show).toContainEqual({ n: 6, v: 1 });
  });
  it('a story is seen while you go on talking: same length, voice without a gap, no subtitle over it', () => {
    const visuals = visualsOf(at0, ears, [], films);
    let i = 0;
    const p = { ...plain, show: [{ n: 4, v: 1 }, { n: 7, v: 2 }] };
    const r = editTimeline({ visuals, tl: { media: [at0[0].clip], layers: [] } as never, pieces: at0, heard: ears, plan: p, want: ALL_WANTS, back: [], key: () => `k${i++}`, clean: l => [[l.start, l.end]] });
    const c = r.under['s0-0'];
    expect(c).toMatchObject({ start: 9 });
    const at = r.order.indexOf('s0-0');
    expect(r.order.filter(id => id === 's0-0')).toHaveLength(1);
    const before = r.tl.media.find(m => `m-${m.key}` === r.order[at - 1])!, after = r.tl.media.find(m => `m-${m.key}` === r.order[at + 1])!;
    expect(before.end).toBe(c.start); expect(after.start).toBe(c.end);
    expect(r.secs['s0-0']).toBeCloseTo(c.end - c.start, 2);
    let t = 0;
    const now = r.order.map((id): Piece => { const m = r.tl.media.find(q => `m-${q.key}` === id); const secs = m ? m.end - m.start : r.secs[id] ?? 2; const q = { id, at: t, secs, label: '', clip: m }; t += secs; return q; });
    const top = onTop({ visuals, under: r.under, now, heard: ears, refOf: () => 'trl:talk', plan: p, want: ALL_WANTS, back: [] });
    const card = now.find(q => q.id === 's0-0')!;
    expect(top.words.flat().some(w => w.start >= card.at && w.start < card.at + card.secs - 0.05)).toBe(false);
    // the shot, then the film's second one: a long line isn't one frozen picture
    expect(top.show.map(s => s.v)).toEqual([2, 3]);
    expect(top.show[1].at).toBeCloseTo(top.show[0].at + top.show[0].len);
  });
  it('after your title you come back first, not a story', () => {
    const v = visualsOf(at0, ears, [], films);
    const p = arrange({ ...plain, titleAfter: 1 }, many, v, [{ n: 2, v: 1, fit: 10, why: '' }, { n: 6, v: 1, fit: 7, why: '' }]);
    expect(p.show).toContainEqual({ n: 6, v: 1 });
  });
  it('a tall frame shows the person in a wide shot, never past its edge', () => {
    const wide = { w: 1920, h: 1080 };
    expect(panTo(0.5, wide)).toBeCloseTo(0.5);
    expect(panTo(0.05, wide)).toBe(0);
    expect(panTo(0.98, wide)).toBe(1);
    expect(panTo(0.7, wide)).toBeGreaterThan(0.7);
    expect(panTo(0.2, { w: 1080, h: 1920 })).toBeUndefined();
  });
  it('nothing else is heard while you talk', () => {
    const l = [layer({ id: 'a', row: 'sound', kind: 'sound', at: 2, len: 1, hasAudio: true }), layer({ id: 'b', row: 'sound', kind: 'sound', at: 12, len: 1, hasAudio: true }), layer({ id: 'voice-1', row: 'sound', kind: 'sound', at: 3, len: 1, hasAudio: true })];
    const r = hushed(l, [[0, 10]], x => x.id.startsWith('voice-'));
    expect(r.layers.map(x => x.volume)).toEqual([0, 1, 1]);
    expect(r.n).toBe(1);
  });
});
describe('edit it for me: 90 seconds', () => {
  it('shows slides shorter when it is too long, never under 1.6 s, and never cuts you', () => {
    const r = run({ limit: 26, pieces: pieces.map(p => (p.clip ? p : { ...p, secs: 4 })) });
    expect(r.secs.p1).toBeLessThan(4); expect(r.secs.p1).toBeGreaterThanOrEqual(1.55);
    expect(r.tl.media.filter(m => m.ref === 'trl:talk')).toHaveLength(4);
    expect(run({ limit: 90 }).secs).toEqual({});
  });
  it('still too long: the lines that can go go one by one, only as many as needed, never the title line', () => {
    const total = run().total;
    let i = 0;
    const fit = (limit: number, spare: number[]) => { const p = fitPlan({ tl: { media: pieces.flatMap(q => (q.clip ? [q.clip] : [])), layers: [] } as never, pieces, heard, plan: { ...plan, spare }, want: ALL_WANTS, back: [], limit, key: () => `f${i++}`, clean: l => [[l.start, l.end]] }); return p.cut.map(c => c.n); };
    expect(fit(total + 1, [5, 2])).toEqual([3]);
    expect(fit(total - 1.9, [1, 5, 2])).toEqual([3, 5]);
    // no advice left: the shortest middle line that is long enough, never the opening, the ending or a key text
    const many = Array.from({ length: 12 }, (_, j) => line(j + 1, j * 2.5, j * 2.5 + (j === 6 ? 1 : 2), 'one two three four'));
    const q = fitPlan({ tl: { media: [pieces[0].clip], layers: [] } as never, pieces: [pieces[0]], heard: [{ ...heard[0], lines: many }], plan: { ...plan, cut: [], texts: [{ n: 5, text: 'x' }] }, want: ALL_WANTS, back: [], limit: 22.5, key: () => `g${i++}`, clean: l => [[l.start, l.end]] });
    expect(q.cut.map(c => c.n)).toEqual([7]);
    // no AI answered and it is far too long: it still ends inside the limit, with its opening and ending
    const far = { tl: { media: [pieces[0].clip], layers: [] } as never, pieces: [pieces[0]], heard: [{ ...heard[0], lines: many }], want: ALL_WANTS, back: [], limit: 15, key: () => `h${i++}`, clean: (l: { start: number; end: number }) => [[l.start, l.end]] as Array<[number, number]> };
    const short = fitPlan({ ...far, plan: { ...plan, cut: [], texts: [] } });
    expect(editTimeline({ ...far, plan: short }).total).toBeLessThanOrEqual(15);
    expect(short.cut.some(c => c.n <= 3 || c.n >= 9)).toBe(false);
    expect(run({ limit: total - 1.9, plan: { ...plan, cut: [{ n: 3, why: '' }, { n: 5, why: '' }] } }).total).toBeLessThanOrEqual(total - 1.9);
  });
});
