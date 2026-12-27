import { sameWords, tight, hearingHint, matchPrompt, readPairs, talkRoom, brighten, editorPrompt, linesOf, plainPlan, readEditorAsk, readEditorPlan, saidAgain, voiced, wordless, EDITOR_JOINS, EDITOR_LOOKS } from './editor.util';
import { EDITOR_MODELS, EditorModelsService, chosen, newest } from './editor-models.service';

const STEP = 0.02;
const voice = (parts: Array<[number, number]>, len: number) => Array.from({ length: Math.round(len / STEP) }, (_, i) => parts.some(([a, b]) => i * STEP >= a && i * STEP < b));
const ask = (over: Record<string, unknown> = {}) => readEditorAsk({ title: 'OTT', total: 60, hasTitle: true, moods: ['Mass'], films: [{ title: 'Kanaa' }, { title: 'Hi' }], visuals: [{ v: 1, kind: 'story', label: 'Kanaa', what: 'A girl plays cricket' }, { v: 2, kind: 'shot', label: 'Kanaa' }], lines: [1, 2, 3, 4].map(n => ({ n, text: `line number ${n} here`, secs: 3, pause: 1 })), ...over });

describe('one-click editor', () => {
  it('splits what is said at the pauses and never clips a word', () => {
    const l = linesOf('a', [{ word: 'Vanakkam', start: 1, end: 1.6 }, { word: 'OTT', start: 3, end: 3.4 }, { word: 'la', start: 3.5, end: 3.7 }], voice([[0.9, 1.75], [2.95, 3.8]], 6), STEP, 0, 6);
    expect(l.map(x => x.text)).toEqual(['Vanakkam', 'OTT la']);
    expect(l[0].start).toBeLessThan(0.92); expect(l[0].end).toBeGreaterThan(1.75); expect(l[0].end).toBeLessThan(2.2);
    expect(l[1].start).toBeLessThan(2.96); expect(l[1].end).toBeLessThan(4.1);
  });
  it('keeps voice the ear missed', () => {
    const l = linesOf('a', [{ word: 'one', start: 0, end: 1 }, { word: 'two', start: 4, end: 5 }], voice([[0, 5]], 5), STEP, 0, 5);
    expect(l[0].end).toBe(l[1].start); // nothing is lost between them
  });
  it('finds the voice without any words', () => {
    expect(wordless('a', voice([[1, 2], [4, 6]], 8), STEP, 0, 8).map(l => [Math.round(l.start), Math.round(l.end), l.text])).toEqual([[1, 2, ''], [4, 6, '']]);
    expect(voiced([-60, -60, -60, -20, -20, -20])).toEqual([false, false, false, true, true, true]);
    expect(voiced([-30, -31, -30])).toEqual([true, true, true]);
  });
  it('makes a hazy picture clear, never darker in the middle; a good one stays nearly as it is', () => {
    const hazy = Array.from({ length: 600 }, (_, i): [number, number, number] => { const v = 0.28 + (i / 600) * 0.45; return [v + 0.03, v, v - 0.03]; });
    const r = brighten(hazy);
    expect(r.after.mid).toBeGreaterThanOrEqual(r.before.mid - 0.02);
    expect(r.after.dark).toBeLessThan(r.before.dark - 0.08);
    expect(r.after.bright).toBeGreaterThan(r.before.bright);
    const dim = brighten(hazy.map(p => p.map(v => v * 0.45) as [number, number, number]));
    expect(dim.after.mid).toBeGreaterThan(dim.before.mid + 0.12);
  });
  it('the face gets brighter even when the room behind is bright already', () => {
    const room = Array.from({ length: 500 }, (_, i): [number, number, number] => { const v = 0.4 + (i / 500) * 0.5; return [v, v * 0.97, v * 0.9]; });
    const skin = Array.from({ length: 80 }, (_, i): [number, number, number] => { const v = 0.22 + (i / 80) * 0.12; return [v * 1.25, v, v * 0.8]; });
    const { face } = brighten([...room, ...skin], skin);
    expect(face![1]).toBeGreaterThan(face![0] + 0.04);
  });
  it('takes only what makes sense from the AI', () => {
    const a = ask();
    const p = readEditorPlan({ idea: 'ok', cut: [{ n: 2, why: 'again' }, { n: 99, why: '' }], titleAfter: 2, hook: 'Hey', texts: [{ n: 2, text: 'gone' }, { n: 3, text: 'New' }], zooms: [{ n: 1, how: 'x' }], subs: [{ n: 2, text: 'Line number two here' }, { n: 1, text: 'Line number one here' }], look: 'horror', lookAmt: 900, joins: ['whipleft', 'nope'], mood: 'Sad' }, a)!;
    expect(p.cut).toEqual([{ n: 2, why: 'again', sure: 70 }]);
    expect(p.titleAfter).toBe(1); // the line before the one that's gone
    expect(p.texts).toEqual([{ n: 3, text: 'New' }]);
    expect(p.subs).toEqual([{ n: 2, text: 'Line number two here' }, { n: 1, text: 'Line number one here' }]); // kept for a line you take back
    expect([p.look, p.lookAmt, p.joins, p.mood]).toEqual(['', 45, ['whipleft'], '']);
  });
  it('never cuts most of the talk on the AI’s word, unless you asked for it', () => {
    const cut = [1, 2, 3].map(n => ({ n, why: 'x' }));
    expect(readEditorPlan({ idea: 'i', cut }, ask())!.cut).toEqual([]);
    expect(readEditorPlan({ idea: 'i', cut }, ask({ wish: 'only the end' }))!.cut).toHaveLength(3);
    expect(readEditorPlan({}, ask())).toBeNull();
    expect(readEditorPlan('x', ask())).toBeNull();
  });
  it('edits by rule without an AI', () => {
    expect(saidAgain('indha week OTT la', 'indha week OTT la neraya movies')).toBe(true);
    expect(saidAgain('share pannunga ellarum', 'like pannunga ellarum ok')).toBe(false);
    const p = plainPlan(ask({ lines: [{ n: 1, text: 'indha week OTT la', secs: 2 }, { n: 2, text: 'indha week OTT la neraya movies', secs: 3 }] }));
    expect(p.cut.map(c => c.n)).toEqual([1]);
    expect(p.titleAfter).toBe(2);
  });
  it('asks with every line, and offers only looks and transitions that exist', () => {
    expect(editorPrompt(ask())).toContain('[4] (3.0 s) line number 4 here');
    expect(EDITOR_LOOKS.length).toBeGreaterThan(5); expect(EDITOR_JOINS.length).toBeGreaterThan(8);
  });
  it('the models: ticked ones in order, the newest version first, the next one when one fails', async () => {
    expect(newest(['grok-4.7', 'grok-4.10', 'grok-4.7-fast', 'grok-3'], /^grok-\d+(\.\d+)?$/)[0]).toBe('grok-4.10');
    expect(chosen(['groq', 'claude-opus']).map(m => m.id)).toEqual(['claude-opus', 'groq']);
    expect(new Set(EDITOR_MODELS.map(m => m.id)).size).toBe(EDITOR_MODELS.length);
    const env = process.env;
    process.env = { ...env, GEMINI_API_KEY: 'x', GROQ_API_KEY: 'x' };
    delete process.env.ANTHROPIC_API_KEY; delete process.env.OPENROUTER_API_KEY;
    try {
      const askOne = jest.fn((id: string) => (id === 'gemini' ? Promise.reject(new Error('quota')) : Promise.resolve({ text: '{"a":1}', model: 'q' })));
      const s = new EditorModelsService({ askOne } as never);
      const r = await s.ask(['claude-opus', 'gemini-flash', 'groq'], 'p', [], {}, t => t.includes('a'));
      expect([r.name, r.tried]).toEqual(['Groq (Qwen)', ['Claude Opus 5.6: no key yet', 'Gemini Flash: quota']]);
      await expect(s.ask(['claude-opus'], 'p', [], {}, () => true)).rejects.toThrow('no key yet');
    } finally { process.env = env; }
  });
});

it('tells the ear it is Tamil with English, and which films are named (each once)', () => {
  const h = hearingHint(['Irandu Vaanam', ' Irandu  Vaanam ', '', 'Leo']);
  expect(h.language).toBe('en');
  expect(h.prompt).toContain('padam Irandu Vaanam, Leo.');
  expect(hearingHint([]).prompt).toContain('pora padam. Nethu');
  expect(hearingHint(Array(20).fill(0).map((_, i) => `${i}`.repeat(80))).prompt.length).toBeLessThan(520);
});
it('says how many seconds of talk fit in 90 s, and lets a long talk lose more than half', () => {
  const lines = Array.from({ length: 20 }, (_, i) => ({ n: i + 1, text: `line number ${i + 1} here`, secs: 10, pause: 0 }));
  const a = readEditorAsk({ title: 'x', total: 216, lines, pieces: [{ label: 'me', kind: 'talking video', secs: 200 }, { label: 't', kind: 'title video', secs: 7 }, { label: 'p', kind: 'picture', secs: 7 }] });
  expect(talkRoom(a)).toEqual({ now: 200, room: 76 });
  expect(editorPrompt(a)).toContain('cut lines of at least 124 s together');
  const cut = lines.slice(2, 15).map(l => ({ n: l.n, why: 'x' }));
  const p = readEditorPlan({ idea: 'i', cut, spare: [3, 1, 18, 99, 18] }, a)!;
  expect(p.cut).toHaveLength(13); expect(p.spare).toEqual([1, 18]);
});
it('which picture fits which sentence: title cards out, and not simply handed out in order', () => {
  const a = ask();
  expect(matchPrompt(a)).toContain('v1: story slide (text) · Kanaa · "A girl plays cricket"');
  expect(readPairs({ pairs: [{ v: 1, n: 3, fit: 9, why: 'plot' }, { v: 9, n: 1, fit: 9 }, { v: 2, n: 2, fit: 7, why: '' }], sees: [{ v: 2, what: 'TITLE CARD credits', x: 0.3 }] }, a)).toEqual({ pairs: [{ v: 1, n: 3, fit: 9, why: 'plot' }], skip: [2], spots: [{ v: 2, x: 0.3 }], sees: expect.any(Array) });
  expect(readPairs({ idea: 'x' }, a)).toBeNull();
  const many = ask({ lines: [1, 2, 3, 4, 5, 6, 7].map(n => ({ n, text: 'x', secs: 3, pause: 0 })), visuals: [1, 2, 3, 4, 5, 6].map(v => ({ v, kind: 'shot', label: 'K' })) });
  const inOrder = [1, 2, 3, 4, 5, 6].map(v => ({ v, n: v + 1, fit: 8, why: '' }));
  expect(readPairs({ pairs: inOrder }, many)).toBeNull();
  expect(readPairs({ pairs: inOrder.map(p => ({ ...p, n: 8 - p.n })) }, many)!.pairs).toHaveLength(6);
});
it('English letters were asked for: a subtitle with Tamil letters in it is not used', () => {
  const a = { ...ask(), letters: 'tanglish' as const, subtitles: true };
  const p = readEditorPlan({ idea: 'x', cut: [], subs: [{ n: 1, text: 'Iru வேறு characters' }, { n: 3, text: 'Line number 3 inga' }] }, a)!;
  expect(p.subs).toEqual([{ n: 3, text: 'Line number 3 inga' }]);
});

it('a line you marked is never cut, nor offered to go', () => {
  const a = { ...ask(), must: [2] };
  const p = readEditorPlan({ idea: 'x', cut: [{ n: 2, why: 'long', sure: 99 }], spare: [2, 3] }, a)!;
  expect(p.cut).toEqual([]); expect(p.spare).toEqual([3]);
});

it('a word stretched over a pause is only as long as the voice in it', () => {
  // voice 0–1, silence 1–2.4, voice again
  const voice = Array.from({ length: 60 }, (_, i) => i < 20 || i >= 48);
  expect(tight([{ word: 'Mamitha', start: 0.5, end: 2.6 }, { word: 'Baiju', start: 2.6, end: 3 }], voice, 0.05, 0).map(w => [Math.round(w.start * 100) / 100, w.end])).toEqual([[2.4, 2.6], [2.6, 3]]);
  // the voice comes back a blink after the word's time: it still belongs to what follows
  expect(tight([{ word: 'Nita', start: 0.5, end: 2.35 }], voice, 0.05, 0)[0].start).toBeCloseTo(2.3);
  expect(tight([{ word: 'karu', start: 0.4, end: 2.2 }], voice, 0.05, 0)).toEqual([{ word: 'karu', start: 0.4, end: 1 }]);
});

it('a subtitle is what was said, not what the thoughts say', () => {
  const mine = 'Mamitha Baiju is the heart of the film. The love story feels real and fresh.';
  expect(sameWords('Nita, Amitha Baiju, unna ya life sipeen.', 'Mamitha Baiju thaan heart of the film.', mine)).toBe(false);
  expect(sameWords('Nita, Amitha Baiju, unna ya life sipeen.', 'Mamitha Baiju, unnodaya life super.', mine)).toBe(true);
  for (const [a, b] of [['Na, indha review ku romba late unga.', 'Naan indha review ku romba late.'], ['Illa ninda, but aada ur perfectana takingla, adhey samayathla, yelarukku purira madhi, cleara, simpla suledhaga.', 'Aana oru perfect taking la, ellarukku purira madhi cleara, simpla solirukanga.'], ['Mathapadi na yedhi mei review saanai virmla, ithla unna magic, fantasy rukku.', 'Mathapadi na edhirpaarkala, ithula oru magic, fantasy irukku.'], ['Adu hi na urthukara, na atha challenge panna matta.', 'Adhu en thappu illa, na atha challenge panna matten.']]) expect(sameWords(a, b, mine)).toBe(true);
});
