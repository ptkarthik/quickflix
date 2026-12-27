import { plainReview, readChat, readChatAsk, readReview, readReviewAsk, reviewPrompt, chatPrompt } from './review.util';

const ask = () => readReviewAsk({ title: 'Irandu Vaanam', films: ['Irandu Vaanam'], how: 'keep it calm', thoughts: [{ id: 1, text: 'The camera work is beautiful', must: true }, { id: 2, text: 'The music is weak', section: 'music' }], lines: [{ n: 1, text: 'Vanakkam', secs: 1 }, { n: 2, text: 'camera work beautiful ah irukku', secs: 3 }, { n: 3, text: 'climax la hero dies', secs: 2 }] });
describe('my review', () => {
  it('every thought and line is in the answer; a weak match counts as not said', () => {
    const r = readReview({ message: 'x', lines: [{ n: 3, section: 'story', kind: 'keep', spoiler: true, with: 9 }], points: [{ id: 1, section: 'camera', side: 'good', lines: [2, 77], sure: 90, why: 'said' }, { id: 2, section: 'music', side: 'bad', lines: [1], sure: 20, tip: 'Record one line' }], hook: 3, order: [2, 1], orderWhy: 'stronger' }, ask())!;
    expect(r.points[0]).toMatchObject({ lines: [2], sure: 90, missing: false });
    expect(r.points[1]).toMatchObject({ lines: [], sure: 0, missing: true, tip: 'Record one line' });
    expect(r.lines.map(l => [l.n, l.kind, l.spoiler, l.with])).toEqual([[1, 'keep', false, 0], [2, 'keep', false, 0], [3, 'keep', true, 0]]);
    expect(r.hook).toBe(0); // a spoiler never opens the video
    expect(r.order).toEqual([2, 1]);
  });
  it('no thought answered = not an answer; an order that loses a thought is not used', () => {
    expect(readReview({ points: [], lines: [] }, ask())).toBeNull();
    expect(readReview({ points: [{ id: 1, lines: [2], sure: 80 }], order: [2], orderWhy: 'x' }, ask())!).toMatchObject({ order: [1, 2], orderWhy: '' });
  });
  it('without an AI the same words are found', () => {
    const r = plainReview(ask());
    expect(r.points.map(p => [p.lines, p.missing])).toEqual([[[2], false], [[], true]]);
  });
  it('the thoughts are in the prompt as they were written', () => { expect(reviewPrompt(ask())).toContain('T1 (must stay): The camera work is beautiful'); });
});

const chat = () => readChatAsk({ say: 'shorter intro', title: 'x', total: 60, limit: 90, moods: ['Calm / emotional'], music: null, lines: [{ n: 1, text: 'hello', secs: 3, at: 2 }, { n: 2, text: 'the climax is great', secs: 4, at: 5, must: true }, { n: 3, text: 'cut one', secs: 2, at: -1 }], blocks: [{ id: 'm-a', kind: 'talk', label: 'me', at: 2, secs: 7 }, { id: 'p1', kind: 'slide', label: 'Slide 2', at: 9, secs: 3 }], tops: [{ id: 't1', kind: 'text', label: 'WOW', at: 3, secs: 2 }], visuals: [{ v: 1, label: 'Trailer shot' }] });
describe('the chat', () => {
  it('does only what this timeline can do, and never cuts what must stay', () => {
    const r = readChat({ say: 'Done', ops: [{ do: 'cut', lines: [1, 2] }, { do: 'keep', lines: [2, 3] }, { do: 'show', lines: [2], v: 'v1' }, { do: 'show', lines: [2], v: 7 }, { do: 'volume', on: 'music', amount: 30 }, { do: 'remove', on: 'm-a' }, { do: 'transition', on: 'p1', value: 'fade' }, { do: 'look', on: 'all', value: 'nonsense' }, { do: 'untext', on: 't1' }, { do: 'move', lines: [2], after: 2 }, { do: 'explode' }] }, chat())!;
    expect(r.ops.map(o => [o.do, o.lines, o.on, o.v])).toEqual([['cut', [1], '', 0], ['keep', [3], '', 0], ['show', [2], '', 1], ['transition', [], 'p1', 0], ['untext', [], 't1', 0]]);
    expect(r.refused.join(' ')).toMatch(/must stay.*showing a picture.*no music.*taking something out.*a colour.*moving a sentence/);
  });
  it('a line that comes back can get a picture in the same answer', () => {
    const r = readChat({ say: 'I would', ops: [{ do: 'keep', lines: [3] }, { do: 'show', lines: [3], v: 1 }] }, chat())!;
    expect(r.ops.map(o => o.do)).toEqual(['keep', 'show']); expect(r.refused).toEqual([]);
  });
  it('never empties the talk', () => { const a = chat(); a.lines[1].must = false; expect(readChat({ say: 'ok', ops: [{ do: 'cut', lines: [1, 2] }] }, a)!.ops).toEqual([]); });
  it('says what is cut and what must stay', () => { const p = chatPrompt(chat()); expect(p).toContain('MUST STAY'); expect(p).toContain('CUT OUT EARLIER'); });
});
