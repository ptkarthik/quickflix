import { appendAfter, filmMentioned, missedSpeech, planFromPauses, planFromTranscript } from './backup-plan.util';
import { OttAiService } from '../ott/ott-ai.service';

describe('Smart edit without Gemini', () => {
  it('finds the film a sentence names (longest title wins)', () => {
    const films = ['Vikram (2022)', 'Vikram Vedha', 'Jailer'];
    expect(filmMentioned('Next, Vikram Vedha is a remake', films)).toBe(2);
    expect(filmMentioned('vikram was mass', films)).toBe(1);
    expect(filmMentioned('JAILER!! what a film', films)).toBe(3);
    expect(filmMentioned('nothing here', films)).toBeNull();
    expect(filmMentioned('Schindler oda kadhai', ["Schindler's List (1993)"])).toBe(1);
    expect(filmMentioned('this list is long', ["Schindler's List (1993)"])).toBeNull();
  });

  it('turns the backup speech-to-text into sentences, films and captions', () => {
    const p = planFromTranscript({
      language: 'tamil',
      segments: [
        { start: 0, end: 2, text: 'Hi friends, two films today.' },
        { start: 2.1, end: 5, text: 'First Jailer, Rajini sir is fire.' },
        { start: 5.2, end: 8, text: 'The interval is mass.' },
        { start: 8.3, end: 11, text: 'Then Vikram, Kamal sir rocks.' },
      ],
      words: [
        { start: 0, end: 0.4, word: 'Hi' }, { start: 0.4, end: 1, word: 'friends,' }, { start: 1.1, end: 1.4, word: 'two' },
        { start: 1.4, end: 1.7, word: 'films' }, { start: 2.6, end: 2.9, word: 'First' },
      ],
    }, ['Jailer', 'Vikram (2022)'], 11);
    expect(p.sentences.map(s => s.film)).toEqual([null, 1, 1, 2]); // stays on Jailer until Vikram is named
    expect(p.sentences.every(s => s.keep)).toBe(true);
    expect(p.captions.map(c => c.text)).toEqual(['Hi friends,', 'two films', 'First']);
    expect(p.hook).toBe('Hi friends, two films today.');
  });

  it('with no AI at all, cuts the talk at pauses into parts of a few seconds', () => {
    const p = planFromPauses([{ s: 3, e: 3.6 }, { s: 4.2, e: 4.9 }, { s: 9, e: 10 }], 14, 1);
    expect(p.sentences.length).toBeGreaterThanOrEqual(2);
    expect(p.sentences.every(s => s.end - s.start <= 8.3 && s.film === 1)).toBe(true);
    for (let i = 1; i < p.sentences.length; i++) expect(p.sentences[i].start).toBeGreaterThanOrEqual(p.sentences[i - 1].end);
    expect(p.captions).toEqual([]);
    expect(planFromPauses([], 5, 2).sentences[0].film).toBeNull();
  });

  it('notices when the AI stopped writing early, and fills in the rest', () => {
    const plan = planFromTranscript({ language: '', words: [], segments: [{ start: 0, end: 4, text: 'Schindler is a must watch' }, { start: 5, end: 13.5, text: 'he was rich' }] }, ["Schindler's List (1993)"], 48);
    // talk goes on to 48 s with a few pauses → ~30 s of talk was left out
    const lost = missedSpeech(plan, [{ s: 20, e: 21 }, { s: 30, e: 32 }, { s: 47, e: 48 }], 48);
    expect(lost).toBeCloseTo(30.5, 1);
    expect(missedSpeech(plan, [{ s: 13.5, e: 48 }], 48)).toBe(0); // just quiet at the end
    const rest = planFromPauses([{ s: 13.5, e: 14.5 }, { s: 20, e: 21 }, { s: 30, e: 32 }], 48, 0);
    const added = appendAfter(plan, rest, 13.5);
    expect(added).toBeGreaterThan(2);
    expect(plan.sentences[plan.sentences.length - 1].end).toBeGreaterThan(45);
    expect(plan.sentences.slice(2).every(s => s.film === 1 && s.start >= 13.5)).toBe(true); // same film carries on
  });

  describe('backup AI', () => {
    const env = { ...process.env };
    // these tests are about Gemini → Groq: the free fallbacks (whose keys may be in backend/.env) stay out of them
    beforeEach(() => { for (const k of ['OPENROUTER_API_KEY', 'NVIDIA_API_KEY', 'ZAI_API_KEY', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'SAMBANOVA_API_KEY', 'COHERE_API_KEY', 'MISTRAL_API_KEY']) delete process.env[k]; });
    afterEach(() => { process.env = { ...env }; });

    const svc = (handler: (url: string, init: any) => any) => {
      const s = new OttAiService({} as never);
      s.fetchImpl = (async (url: string, init: any = {}) => {
        const r = handler(String(url), init);
        return { ok: r.status === 200, status: r.status, json: async () => r.body } as Response;
      }) as typeof fetch;
      return s;
    };

    it('answers from the backup when every Gemini model fails', async () => {
      process.env.GEMINI_API_KEY = 'g';
      process.env.GROQ_API_KEY = 'q';
      const calls: string[] = [];
      const s = svc((url, init) => {
        calls.push(url.replace(/\?.*/, ''));
        if (url.includes('googleapis')) return { status: 503, body: { error: { message: 'overloaded' } } };
        if (url.endsWith('/models')) return { status: 200, body: { data: [{ id: 'qwen/qwen3.8-27b' }] } };
        expect(JSON.parse(init.body).messages[0].content).toBe('say hi in json');
        return { status: 200, body: { choices: [{ message: { content: '{"hi":1}' } }] } };
      });
      const r = await s.generate('say hi in json', { json: true });
      expect(r).toEqual({ text: '{"hi":1}', model: 'groq:qwen/qwen3.8-27b' });
      expect(calls.some(c => c.includes('googleapis'))).toBe(true);
    });

    it('works with only the backup key, and never sends sound to it', async () => {
      delete process.env.GEMINI_API_KEY;
      process.env.GROQ_API_KEY = 'q';
      const s = svc(url => (url.endsWith('/models') ? { status: 200, body: { data: [] } } : { status: 200, body: { choices: [{ message: { content: 'ok' } }] } }));
      expect((await s.generate('x')).text).toBe('ok');
      await expect(s.generateParts([{ text: 'x' }, { inline_data: { mime_type: 'audio/mp3', data: 'AA' } }])).rejects.toThrow();
    });

    it('explains how to switch AI on when there is no key at all', async () => {
      delete process.env.GEMINI_API_KEY;
      delete process.env.GROQ_API_KEY;
      await expect(svc(() => ({ status: 500, body: {} })).generate('x')).rejects.toThrow(/GEMINI_API_KEY.*GROQ_API_KEY/);
    });
  });
});
