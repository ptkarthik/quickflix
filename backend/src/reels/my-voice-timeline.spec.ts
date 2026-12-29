import { aiLines, followPieces, growth, linesFrom, partsOfReel, putVoice, voiceLayer, type VoicePiece } from '../../../frontend/src/lib/myVoice';
import type { Layer, MediaItem } from '../../../frontend/src/lib/reelTimeline';

const films = ['Sully', 'Gran Torino'];
const p = (pid: string, label: string, at: number, secs: number, most = 15): VoicePiece => ({ pid, key: pid, label, at, secs, most });
const reel = [p('i-cover', 'Hook cover', 0, 2.5, 5), p('p0', 'Gran Torino', 2.5, 3.4), p('s0', 'Story · Gran Torino', 5.9, 6), p('m-a', 'Gran Torino, still 2', 11.9, 4), p('p1', 'Sully', 15.9, 3), { ...p('m-t', 'My signature', 18.9, 2, 0), title: true }, p('m-b', 'Sully, still 2', 20.9, 4), p('i-end', 'Ending', 24.9, 4, 12)];
const rec = (secs: number) => ({ ref: 'trl:x', name: 'x', kind: 'sound', secs, hasAudio: true, from: 'mine' }) as unknown as MediaItem;

describe('my voice on the timeline', () => {
  const parts = partsOfReel(reel, films);
  it('makes one part per film, and leaves your title video alone', () => {
    expect(parts.map(x => [x.label, x.at, x.secs])).toEqual([['Hook cover', 0, 2.5], ['Gran Torino', 2.5, 13.4], ['Sully', 15.9, 3], ['Sully', 20.9, 4], ['Ending', 24.9, 4]]);
  });
  it('puts the take on its part, instead of the AI voice and the take before it', () => {
    const ai = { ...voiceLayer(rec(5), parts[1], reel[0]), id: 'ai', name: 'Voice: Gran Torino is', mine: undefined } as Layer;
    const far = { ...ai, id: 'far', at: 16.2, len: 2 }, first = voiceLayer(rec(6), parts[1], reel[0]);
    const one = putVoice([ai, far], first, parts[1]);
    expect(one.map(l => l.id)).toEqual(['far', first.id]);
    expect(first).toMatchObject({ row: 'sound', at: 2.65, len: 6, duck: true, volume: 1 });
    const again = voiceLayer(rec(7), parts[1], reel[0]);
    expect(putVoice(one, again, parts[1]).map(l => l.id)).toEqual(['far', again.id]);
    const whole = voiceLayer(rec(20), null, reel[0]);
    expect(putVoice([far, again], whole, null)).toEqual([whole]);
  });
  it('shows the AI voice’s own words as a start', () => {
    const say = 'Clint Eastwood plays a widower who guards his car and his street.';
    const ai = { ...voiceLayer(rec(5), parts[1], reel[0]), name: `Voice: ${say.slice(0, 40)}`, mine: undefined } as Layer;
    expect(aiLines([ai], parts, ['Something else.', say])).toEqual({ p0: say });
    expect(aiLines([ai], parts, [])).toEqual({});
  });
  it('makes the pictures longer when you need more time, up to their limit', () => {
    expect(growth(parts[1], 8)).toEqual({ by: {}, short: 0 });
    const g = growth(parts[1], 16), now = { p0: 3.4, s0: 6, 'm-a': 4 };
    expect(g.short).toBe(0);
    expect(Object.entries(g.by).reduce((a, [k, v]) => a + v - now[k as 'p0'], 0)).toBeCloseTo(3.25, 1);
    expect(growth(parts[0], 9).by['i-cover']).toBe(5);
    expect(growth(parts[0], 9).short).toBeGreaterThan(3);
  });
  it('keeps the voice with its picture when that one moves, and remembers where you dragged it', () => {
    const l = voiceLayer(rec(2), parts[2], reel[0]);
    expect(followPieces([l], reel)).toEqual([l]);
    const later = reel.map(x => ({ ...x, at: x.at + 3 }));
    const [m] = followPieces([l], later);
    expect(m.at).toBeCloseTo(l.at + 3, 2);
    const [d] = followPieces([{ ...m, at: m.at + 1 }], later);
    expect(d.at).toBeCloseTo(m.at + 1, 2);
    expect(followPieces([d], reel)[0].at).toBeCloseTo(l.at + 1, 2);
  });
  it('puts a written script on the films it is about', () => {
    const s = { hooks: [{ line: 'Clint!', how: '' }], beats: [{ at: '', say: 'First, Gran Torino.', show: '', text: '' }, { at: '', say: 'What an ending.', show: '', text: '' }, { at: '', say: 'Then the pilot.', show: 'Sully in the plane', text: '' }], cta: 'Which one?' } as never;
    expect(linesFrom(s, parts)).toEqual({ 'i-cover': 'Clint!', p0: 'First, Gran Torino. What an ending.', p1: 'Then the pilot.', 'i-end': 'Which one?' });
  });
});
