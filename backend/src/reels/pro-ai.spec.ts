import { editPrompt, readAsk, readSteps } from './pro-ai.util';

const ask = readAsk({ mode: 'first', wish: 'mass', title: 'Leo', total: 9, moods: ['Action / epic'], pieces: [{ id: 'p0', label: 'Slide', secs: 3, kind: 'picture' }, { id: 'm-a', label: 'Clip', secs: 6, kind: 'video', hasSound: true }], offers: [{ name: 'T', secs: 20 }] });
describe('the AI editor', () => {
  it('only keeps steps that fit the timeline', () => {
    const r = readSteps({ idea: 'x', steps: [
      { do: 'transition', on: 'p0', value: 'glitch', amount: 9, why: 'hit' }, { do: 'transition', on: 'm-a', value: 'glitch' }, { do: 'transition', on: 'p0', value: 'teleport' },
      { do: 'look', on: 'all', value: 'mass' }, { do: 'look', on: 'zz', value: 'mass' }, { do: 'speed', on: 'p0', value: 'hero' }, { do: 'speed', on: 'm-a', value: 'hero' },
      { do: 'text', at: 99, text: 'GO' }, { do: 'add', item: 5 }, { do: 'add', item: 0, start: 2, end: 500 }, { do: 'order', order: ['m-a'] }, { do: 'order', order: ['m-a', 'p0'] }, { do: 'rm' }, null,
    ] }, ask);
    expect(r.steps.map(s => s.do)).toEqual(['transition', 'look', 'speed', 'text', 'add', 'order']);
    expect(r.steps[0].amount).toBe(2); expect(r.steps[3].at).toBe(8.5); expect(r.steps[4].end).toBe(17);
  });
  it('tells the AI the wish, the pieces and the names', () => { const p = editPrompt(ask); for (const w of ['mass', 'id=m-a', 'whipleft', 'teal', 'Action / epic']) expect(p).toContain(w); });
  it('a slide with text only moves gently', () => { const r = readSteps({ steps: [{ do: 'move', on: 'p0', value: 'dutch', amount: 90 }, { do: 'move', on: 'm-a', value: 'dutch', amount: 90 }] }, ask); expect(r.steps.map(s => s.amount)).toEqual([30, 90]); });
  it('rubbish in = nothing out', () => { expect(readSteps('no', ask).steps).toEqual([]); expect(readAsk(null).pieces).toEqual([]); });
});
