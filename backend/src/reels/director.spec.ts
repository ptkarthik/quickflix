import { DESIGNED, instagramTakes, placeWhole, soundSize } from "../../../frontend/src/lib/slideSize";
import { buildStory, segPiece, shotAssets, storyLayers, type Asset, type Seg, type Story } from '../../../frontend/src/lib/director';
import { planOps, type EditOp } from '../../../frontend/src/lib/editOps';
import type { Piece, Visual } from '../../../frontend/src/lib/autoEdit';
import type { Layer, Tracks } from '../../../frontend/src/lib/reelTimeline';
import { honest, plainStory, readRedo, readStory, readStoryAsk, storyPrompt } from './director.util';
import { parseRef, pictureType } from './media.util';

const asset = (v: number, kind: 'picture' | 'shot' | 'slide' = 'picture', max = 15) => ({ v, kind, label: `m${v}`, what: '', max });
const ask = (more: Record<string, unknown> = {}) => readStoryAsk({ title: 'Kanaa', films: [{ title: 'Kanaa', facts: '2018. Drama.' }], points: ['Music is great', '4 out of 5'], secs: 12, texts: true, voice: true, sounds: true, moods: ['calm'], assets: [asset(1), asset(2, 'shot', 2.5), asset(3), asset(4)], ...more });
const seg = (v: number, more = {}) => ({ role: 'moment', v, secs: 3, move: 'pushin', join: 'fade', text: '', say: '', sound: '', why: '', ...more });

describe('the plan', () => {
  it('uses only what is there, once, and a shot no longer than it is', () => {
    const p = readStory({ segs: [seg(1), seg(2, { secs: 9 }), seg(2), seg(77), seg(3)] }, ask())!;
    expect(p.segs.map(s => s.v)).toEqual([1, 2, 3]);
    expect(p.segs[1].secs).toBeLessThanOrEqual(2.5);
    expect(p.segs[1].move).toBe('');
    expect(p.segs[0].move).not.toBe(p.segs[2].move);
    expect(p.segs.reduce((t, s) => t + s.secs, 0)).toBeCloseTo(12, 0);
  });
  it('never shows a number nobody gave, nor an opinion without points', () => {
    expect(honest('4/5', ask())).toBe(true);
    expect(honest('9/10', ask())).toBe(false);
    expect(readStory({ segs: [seg(1, { text: '9/10', role: 'rating' }), seg(3, { text: '4/5' })] }, ask())!.segs.map(s => s.text)).toEqual(['', '4/5']);
    const none = readStory({ segs: [seg(1, { text: 'Masterpiece', role: 'verdict' }), seg(3)] }, ask({ points: [] }))!;
    expect(none.segs[0]).toMatchObject({ role: 'moment', text: '' });
    expect(storyPrompt(ask({ points: [] }))).toContain('give no opinion at all');
  });
  it('a carousel keeps every slide in its order, and what comes between', () => {
    const a = ask({ carousel: true, assets: [asset(1, 'slide'), asset(2, 'slide'), asset(3, 'slide'), asset(4, 'shot', 3)] });
    const p = readStory({ segs: [seg(3), seg(1, { text: 'x' }), seg(4)] }, a)!;
    expect(p.segs.map(s => s.v)).toEqual([1, 4, 2, 3]);
    expect(p.segs[0].text).toBe('');
  });
  it('8 slides and 16 pictures in 30 s: slides can be read, pictures without words go', () => {
    const assets = [...Array.from({ length: 8 }, (_, i) => asset(i + 1, 'slide')), ...Array.from({ length: 16 }, (_, i) => asset(i + 9))];
    const a = ask({ secs: 30, carousel: true, assets });
    const p = readStory({ segs: assets.map(q => seg(q.v, { secs: 1.2, ...(q.v === 20 ? { text: 'Kanaa' } : {}) })) }, a)!;
    const slides = p.segs.filter(s => s.v <= 8), rest = p.segs.filter(s => s.v > 8);
    expect(slides.map(s => s.v)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(Math.min(...slides.slice(1).map(s => s.secs))).toBeGreaterThanOrEqual(2.5);
    expect(rest.length).toBeLessThanOrEqual(6);
    expect(rest.some(s => s.v === 20)).toBe(true);
    expect(p.segs.reduce((t, s) => t + s.secs, 0)).toBeLessThan(33);
    expect(p.segs.reduce((t, s) => t + s.secs, 0)).toBeGreaterThan(27);
  });
  it('one part again takes no picture another part has', () => {
    const a = ask({ redo: { k: 1, segs: [seg(1), seg(3)] } });
    expect(readRedo({ seg: seg(1) }, a)).toBeNull();
    expect(readRedo({ seg: seg(4) }, a)).toMatchObject({ v: 4 });
    expect(storyPrompt(a)).toContain('ONLY part 2');
  });
  it('few pictures for a long video come back, never right after themselves', () => {
    const a = ask({ secs: 24, assets: [asset(1), asset(2), asset(3)] });
    expect(readStory({ segs: [1, 1, 2, 3, 1, 2, 3, 1, 2].map(v => seg(v)) }, a)!.segs.map(s => s.v)).toEqual([1, 2, 3, 1, 2, 3, 1, 2]);
    const p = plainStory(a).segs.map(s => s.v);
    expect(p.length).toBeGreaterThan(5);
    expect(p.some((v, i) => v === p[i - 1])).toBe(false);
  });
  it('slides only zoom, with or without an AI: a sideways move would cut their words', () => {
    const a = ask({ carousel: true, assets: [1, 2, 3, 4].map(v => ({ ...asset(v), kind: 'slide' as const })) });
    for (const p of [readStory({ segs: [1, 2, 3, 4].map(v => ({ ...seg(v), move: 'panleft' })) }, a)!, plainStory(a)]) {
      expect(p.segs).toHaveLength(4);
      expect(p.segs.every(x => ['pushin', 'pullout', 'settle'].includes(x.move))).toBe(true);
      expect(p.segs.some((x, i) => x.move === p.segs[i - 1]?.move)).toBe(false);
    }
  });
  it('without an AI: pictures only stay pictures only, with your own words', () => {
    const p = plainStory(ask({ assets: [asset(1), asset(3), asset(4), asset(5)] }));
    expect(p.segs).toHaveLength(4);
    expect(p.segs.map(s => s.text)).toEqual(['Kanaa', 'Music is great', '4 out of 5', '']);
  });
});

const pic = (v: number): Asset => ({ ...asset(v), ref: `pic:${v}`, from: 'TMDB' });
const shot = (v: number): Asset => ({ ...asset(v, 'shot', 3), ref: 'trl:t', start: 10 * v, end: 10 * v + 3, dur: 100, from: 'x' });
const part = (id: string, v: number, more: Partial<Seg> = {}): Seg => ({ ...seg(v), id, ...more });
const tale = (segs: Seg[], assets: Asset[]): Story => ({ idea: '', tone: 'any', mood: '', look: '', by: 'x', segs, assets });
const EMPTY: Tracks = { media: [], layers: [] };
const quiet = { voice: false, music: false };
/** the pieces the app would show for a built timeline */
const shown = (tl: Tracks, order: string[], secs: Record<string, number>, slides: Piece[] = []): Piece[] => { let at = 0; return order.map(id => { const m = tl.media.find(q => `m-${q.key}` === id), old = slides.find(p => p.id === id); const n = secs[id] ?? (m ? m.end - m.start : old!.secs); const p: Piece = { id, at, secs: n, label: id, clip: m && !m.still ? m : undefined, kind: m?.still ? 'picture' : old?.kind, fx: tl.fx?.[id] }; at += n; return p; }); };

describe('from the plan to the timeline', () => {
  const st = tale([part('a', 1, { text: 'Hello' }), part('b', 2), part('c', 3)], [pic(1), shot(2), pic(3)]);
  const first = buildStory({ tl: EMPTY, pieces: [], story: st, sounds: quiet });
  const pieces = shown(first.tl, first.order, first.secs);
  it('pictures become pictures, shots become clips', () => {
    expect(first.order).toEqual(['m-plan-a', 'm-plan-b', 'm-plan-c']);
    expect(first.tl.media.map(m => !!m.still)).toEqual([true, false, true]);
    expect(first.tl.media[1]).toMatchObject({ start: 20, end: 23, volume: 1 });
    expect(first.tl.fx!['m-plan-a'].move).toBe('pushin');
  });
  it('one changed part changes only its own blocks', () => {
    const l = storyLayers({ layers: [], before: [], now: pieces, story: first.story, fresh: first.fresh, blips: new Map() });
    expect(l.map(x => x.text)).toEqual(['Hello']);
    const tl: Tracks = { ...first.tl, layers: l, fx: { ...first.tl.fx, 'm-plan-a': { look: 'mass' } } };
    const next = tale([st.segs[0], st.segs[1], part('c', 3, { secs: 5, text: 'New' })], st.assets);
    const b = buildStory({ tl, pieces, story: next, was: first.story, sounds: quiet });
    expect(b.fresh).toEqual(['c']);
    expect(b.tl.media.slice(0, 2)).toEqual(first.tl.media.slice(0, 2));
    expect(b.tl.fx!['m-plan-a']).toEqual({ look: 'mass' });
    const after = storyLayers({ layers: l, before: pieces, now: shown(b.tl, b.order, { ...first.secs, ...b.secs }), story: b.story, fresh: b.fresh, blips: new Map() });
    expect(after[0]).toEqual(l[0]);
    expect(after[1].text).toBe('New');
  });
  it('what you moved or took off by hand stays that way', () => {
    const mine = [pieces[2], pieces[0]];
    const next = tale([...st.segs, part('d', 1)], st.assets);
    const b = buildStory({ tl: { ...first.tl, media: first.tl.media.filter(m => m.key !== 'plan-b') }, pieces: mine, story: next, was: first.story, sounds: quiet });
    expect(b.order).toEqual(['m-plan-c', 'm-plan-d', 'm-plan-a']);
    expect(b.story.segs.map(s => s.id)).toEqual(['a', 'c', 'd']);
  });
  it('a completely new plan leaves your title video in front', () => {
    const title = { ...pieces[0], id: 'm-title' }, next = tale([part('x', 1), part('y', 3)], [pic(1), pic(3)]);
    expect(buildStory({ tl: first.tl, pieces: [title, ...pieces], story: next, was: first.story, sounds: quiet }).order).toEqual(['m-title', 'm-plan-x', 'm-plan-y']);
  });
  it('a trailer with black bars comes closer, one without does not', () => {
    const shot = (zoom: number): Asset => ({ v: 7, kind: 'shot', label: 'Shot', what: '', max: 3, ref: 'trl:x', start: 5, end: 8, dur: 90, zoom, from: 'Trailer you added' });
    const fx = (z: number) => buildStory({ tl: EMPTY, pieces: [], story: tale([part('a', 7, { secs: 3 })], [shot(z)]), sounds: quiet }).tl.fx?.['m-plan-a'];
    expect(fx(1.33)?.keys?.[0].s).toBe(1.33);
    expect(fx(1)?.keys).toBeUndefined();
  });
  it('slides keep their own block, one left out goes', () => {
    const slides: Piece[] = [0, 1].map(i => ({ id: `p${i}`, at: i * 3, secs: 3, label: `s${i}`, kind: 'slide' }));
    const as: Asset[] = [0, 1].map(i => ({ ...asset(i + 1, 'slide'), piece: `p${i}`, from: 'x' }));
    const b = buildStory({ tl: EMPTY, pieces: slides, story: tale([part('a', 2, { secs: 4 })], as), sounds: quiet });
    expect(b).toMatchObject({ order: ['p1'], gone: ['p0'], secs: { p1: 4 } });
    expect(b.tl.media).toEqual([]);
    expect(segPiece(part('a', 2), as[1])).toBe('p1');
  });
  it('a voice waits for the one before it', () => {
    const v = (of: string) => ({ ref: 'trl:v', secs: 4, of });
    const s = tale([part('a', 2, { say: 'one', voice: v('one') }), part('b', 1, { say: 'two', voice: v('two') })], [pic(1), shot(2)]);
    const b = buildStory({ tl: EMPTY, pieces: [], story: s, sounds: { voice: true, music: false } });
    const l = storyLayers({ layers: [], before: [], now: shown(b.tl, b.order, b.secs), story: b.story, fresh: b.fresh, blips: new Map() });
    expect(l[1].at).toBeGreaterThanOrEqual(l[0].at + 4);
    expect(b.tl.media[0].volume).toBe(0);
  });
  it('spoiler scenes and title cards are no material', () => {
    const sc = (start: number, more = {}) => ({ start, end: start + 2, what: 'x', mood: '', x: 0.5, card: false, spoiler: false, ...more });
    expect(shotAssets([{ title: 'F', ref: 'trl:t', secs: 60, zoom: 1, clips: [], scenes: [sc(1), sc(5, { spoiler: true }), sc(9, { card: true })] }], 1, true).map(a => a.start)).toEqual([1]);
  });
});

describe('the chat, when nobody talks', () => {
  const st = tale([part('a', 1), part('b', 2), part('c', 3)], [pic(1), shot(2), pic(3)]);
  const b = buildStory({ tl: EMPTY, pieces: [], story: st, sounds: quiet }), pieces = shown(b.tl, b.order, b.secs);
  const visuals: Visual[] = [{ v: 50, kind: 'picture', label: 'P', lay: { ref: 'pic:new', name: 'P', start: 0, end: 15, dur: 15, zoom: 1 } }];
  const op = (o: Partial<EditOp> & { do: EditOp['do'] }): EditOp => ({ lines: [], on: '', v: 0, after: 0, value: '', amount: 0, why: '', sure: 90, ...o });
  let n = 0;
  const run = (...ops: EditOp[]) => planOps({ tl: b.tl, pieces, said: [], visuals, ops, key: () => `k${++n}` });
  const make = { key: () => 'x', shot: () => null, subs: () => [], text: (text: string, at: number, len: number) => ({ id: 't', text, at, len, box: { x: 0, y: 0, w: 1, h: 0.1 }, kind: 'text', row: 'text' } as Layer) };
  it('another picture: only that block changes, and the plan knows it', () => {
    const p = run(op({ do: 'swap', on: 'm-plan-b', v: 50 }));
    expect(p.order).toEqual(b.order);
    expect(p.tl.media.find(m => m.key === 'plan-b')).toMatchObject({ ref: 'pic:new', still: true });
    expect(p.tl.media.find(m => m.key === 'plan-a')).toEqual(b.tl.media[0]);
    expect(p.tl.story!.assets.find(a => a.v === p.tl.story!.segs[1].v)!.ref).toBe('pic:new');
  });
  it('a hook at the start with its text', () => {
    const p = run(op({ do: 'add', v: 50, amount: 30, value: 'Wait for it' })), secs = { ...b.secs, ...p.secs };
    expect(p.order).toHaveLength(4);
    expect(p.order[0]).not.toBe('m-plan-a');
    expect(p.layers(shown(p.tl, p.order, secs), make)[0]).toMatchObject({ text: 'Wait for it', at: 0.25 });
  });
  it('the first seconds go, the rest stays', () => {
    const p = run(op({ do: 'erase', amount: 0, after: 50 }));
    expect(p.order).toEqual(['m-plan-b', 'm-plan-c']);
    expect(p.tl.media.find(m => m.key === 'plan-b')).toMatchObject({ start: 22, end: 23 });
    expect(run(op({ do: 'erase', amount: 0, after: 90 })).done).toBe(0);
  });
  it('fits a length: pictures and shots give, nothing else changes', () => {
    const p = run(op({ do: 'fit', amount: 6 }));
    expect(shown(p.tl, p.order, { ...b.secs, ...p.secs }).reduce((t, x) => t + x.secs, 0)).toBeCloseTo(6, 0);
    const hook = run(op({ do: 'add', v: 50, amount: 30 }), op({ do: 'fit', amount: 9 }));
    expect(hook.secs[hook.order[0]]).toBe(3);
    const text = make.text('x', 0.3, 2.6), t = planOps({ tl: { ...b.tl, layers: [text] }, pieces, said: [], visuals, ops: [op({ do: 'fit', amount: 6 })], key: () => 'q' });
    const n2 = shown(t.tl, t.order, { ...b.secs, ...t.secs }), l = t.layers(n2, make)[0];
    expect(l.at + l.len).toBeLessThanOrEqual(n2[0].secs);
    expect(run(op({ do: 'fit', amount: 2 })).notes[0]).toContain('too short');
  });
});

it('a picture is known by its bytes, and its name can’t leave the folder', () => {
  expect(pictureType(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(20)]))).toBe('jpg');
  expect(pictureType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
  expect(parseRef(`pic:${'a'.repeat(20)}.jpg`)).toEqual({ kind: 'pic', id: `${'a'.repeat(20)}.jpg` });
  expect(parseRef('pic:../../x.jpg')).toBeNull();
});

describe('sizes of a saved carousel', () => {
  it('keeps the whole slide in the middle and sound numbers', () => {
    expect(placeWhole(DESIGNED, { w: 1080, h: 1080 })).toEqual({ x: 108, y: 0, w: 864, h: 1080 });
    expect(soundSize({ w: 10, h: 99999 })).toEqual({ w: 320, h: 4096 });
    expect(soundSize(null)).toEqual(DESIGNED);
    expect([DESIGNED, { w: 1080, h: 1080 }, { w: 1080, h: 1920 }].map(instagramTakes)).toEqual([true, true, false]);
  });
});
