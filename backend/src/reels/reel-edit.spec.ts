import { lookOfFrames, measuredEdit, plainEdit, readEdit } from './reel-edit.util';
import { TEMPLATE_PROMPT, readTemplate } from './reel-template.util';

const flat = (r: number, g: number, b: number) => Buffer.concat(Array.from({ length: 400 }, () => Buffer.from([r, g, b])));

describe('the editing of a viral Reel', () => {
  it('keeps only tools the timeline has, with sane numbers', () => {
    const e = readEdit({
      look: { id: 'Teal (Teal & orange)', amt: 400 }, effects: [{ id: 'grain', k: 25 }, { id: 'explode', k: 5 }],
      joins: [{ at: 9, type: 'whipleft', d: 9 }, { at: 2, type: 'glitch', d: 0.3 }, { at: 3, type: 'hard cut' }],
      moves: [{ at: 4, id: 'punch', k: 60 }, { at: 99, id: 'pushin' }], speeds: [{ at: 5, x: 0.5 }, { at: 6, x: 1 }, { at: 7, ramp: 'hero' }], enter: 'pop', leave: 'nothing', tricks: ['  a pause  before the punchline ', 5],
    }, 20)!;
    expect(e.look).toEqual({ id: 'teal', amt: 100 });
    expect(e.effects).toEqual([{ id: 'grain', k: 25 }]);
    expect(e.joins).toEqual([{ at: 2, type: 'glitch', d: 0.3 }, { at: 9, type: 'whipleft', d: 1.5 }]);
    expect(e.moves.map(m => [m.at, m.id])).toEqual([[4, 'punch'], [20, 'pushin']]);
    expect(e.speeds).toEqual([{ at: 5, x: 0.5 }, { at: 7, ramp: 'hero' }]);
    expect([e.enter, e.leave, e.tricks]).toEqual(['pop', null, ['a pause before the punchline']]);
    expect(readEdit(null, 10)).toBeNull();
  });

  it('works out an older template from its own words', () => {
    const e = plainEdit({ duration: 30, transitions: ['hard cut', 'flash transition', 'whip pan'], fun: [{ at: 4, kind: 'flash', what: 'lightning' }, { at: 8, kind: 'zoom', what: 'Slow zoom on the face' }, { at: 12, kind: 'zoom', what: 'fast zoom' }], captions: { animation: 'pop' } });
    expect(e.joins).toEqual([{ at: 4, type: 'flash', d: 0.3 }, { at: 15, type: 'whipleft', d: 0.4 }]);
    expect(e.moves.map(m => m.id)).toEqual(['pushin', 'punch']);
    expect(e.enter).toBe('pop');
  });

  it('reads colours and black moments from the pictures', () => {
    expect(lookOfFrames(flat(120, 120, 120))?.id).toBe('bw');
    expect(lookOfFrames(flat(200, 150, 110))?.id).toBe('golden');
    expect(lookOfFrames(flat(40, 60, 90))?.id).toBe('noirblue');
    expect(lookOfFrames(Buffer.alloc(3))).toBeNull();
    expect(measuredEdit({ cuts: [], black: [[0, 0.4], [5, 5.4], [8, 11]] }, null, 20).joins).toEqual([{ at: 5, type: 'fadeblack', d: 0.6 }]);
  });

  it('asks the AI for it and keeps it with the template', () => {
    expect(TEMPLATE_PROMPT()).toContain('whipleft (Whip left)');
    const t = readTemplate({ duration: 10, cuts: [0, 3, 6], edit: { look: { id: 'bw' }, joins: [{ at: 3, type: 'fade' }] } }, { id: 'x', url: '', title: 't', channel: null, views: null, film: null, model: 'gemini' })!;
    expect(t.edit).toMatchObject({ by: 'ai', look: { id: 'bw' }, joins: [{ at: 3, type: 'fade', d: 0.4 }] });
  });
});
