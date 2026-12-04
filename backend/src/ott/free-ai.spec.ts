import { cleanAnswer, pickFreeModels, providerOrder } from './free-ai.providers';

describe('Free AI fallbacks', () => {
  it('uses only the providers whose keys are set, in the chosen order', () => {
    expect(providerOrder({}).map(p => p.id)).toEqual([]);
    expect(providerOrder({ OPENROUTER_API_KEY: 'x', NVIDIA_API_KEY: 'y', CLOUDFLARE_API_TOKEN: 't' }).map(p => p.id)).toEqual(['openrouter', 'nvidia']); // Cloudflare needs its account id too
    expect(providerOrder({ OPENROUTER_API_KEY: 'x', NVIDIA_API_KEY: 'y', AI_FALLBACK_ORDER: 'nvidia, openrouter' }).map(p => p.id)).toEqual(['nvidia', 'openrouter']);
  });
  it('cleans answers: no thinking blocks, just the JSON', () => {
    expect(cleanAnswer('<think>hmm</think>\nHere you go:\n```json\n{"a":1}\n```\nDone', true)).toBe('{"a":1}');
    expect(cleanAnswer('reasoning…</think>{"a":2}', true)).toBe('{"a":2}');
    expect(cleanAnswer('<think>x</think> Hello', false)).toBe('Hello');
  });
  it('picks free, long-context OpenRouter models — ours first', () => {
    const list = [
      { id: 'openai/gpt-oss-120b:free', context_length: 131072 },
      { id: 'tiny/model:free', context_length: 8192 },
      { id: 'paid/model', context_length: 200000, pricing: { prompt: '0.000001', completion: '0.000002' } },
      { id: 'deepseek/deepseek-r9:free', context_length: 163840 },
    ];
    expect(pickFreeModels(list, ['openai/gpt-oss-120b:free'])).toEqual(['openai/gpt-oss-120b:free', 'deepseek/deepseek-r9:free']);
  });
});
