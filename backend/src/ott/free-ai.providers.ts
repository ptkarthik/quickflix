/**
 * More free AIs behind Gemini — official APIs with a free tier and no card (checked Nov 2026; these change often).
 * All speak the OpenAI "chat completions" format. Each is used only when its key is in backend/.env, in this order
 * (override with AI_FALLBACK_ORDER=openrouter,nvidia,…). Text only — pictures and sound stay with Gemini / Groq.
 *
 * Not here on purpose: ChatGPT (OpenAI) and Claude (Anthropic) have no free API; GitHub Models closed in Jul 2026;
 * Cerebras's free tier became a card trial in Oct 2026.
 */
export interface FreeProvider {
  id: string;
  name: string;
  /** where to get the free key */
  signup: string;
  /** the .env names it needs */
  env: string[];
  base: (env: NodeJS.ProcessEnv) => string;
  /** models to try, best first (filtered by the provider's /models list when it has one) */
  models: string[];
  /** read the provider's model list and pick free, long-context ones (OpenRouter) */
  discover?: boolean;
  /** read the provider's model list and keep the chat models matching these, best first (NVIDIA's line-up changes monthly) */
  prefer?: RegExp[];
  /** extra request settings for one model */
  extra?: (model: string) => Record<string, unknown>;
  /** the longest prompt it takes (characters) — longer prompts skip it */
  maxChars: number;
  /** the most it writes back */
  maxOut: number;
  note: string;
}

export const FREE_PROVIDERS: FreeProvider[] = [
  {
    id: 'openrouter', name: 'OpenRouter (free models)', signup: 'https://openrouter.ai/keys', env: ['OPENROUTER_API_KEY'],
    base: () => 'https://openrouter.ai/api/v1', discover: true, maxChars: 240_000, maxOut: 12000,
    models: ['nvidia/nemotron-3-ultra-550b-a55b:free', 'google/gemma-4-31b-it:free', 'baidu/ernie-5.5-flash-preview:free', 'openai/gpt-oss-120b:free', 'deepseek/deepseek-chat-v3.1:free'],
    note: '50 requests a day free (1,000 after a one-time $10 top-up); many models behind one key',
  },
  {
    id: 'nvidia', name: 'NVIDIA NIM', signup: 'https://build.nvidia.com', env: ['NVIDIA_API_KEY'],
    base: () => 'https://integrate.api.nvidia.com/v1', maxChars: 300_000, maxOut: 8192,
    // seen on build.nvidia.com in Nov 2026: Kimi K3.1 Pro (1M context), Mistral Large 4, MiniMax M3.1 Flash — all free endpoints
    // Nemotron Super first: 2 s on 27 Dec 2026 without its thinking (over 25 s with it), while Kimi and MiniMax didn't answer in 40 s
    extra: m => (/nemotron.*super/.test(m) ? { chat_template_kwargs: { enable_thinking: false } } : {}),
    prefer: [/nemotron.*super/, /kimi-k3/, /mistral-large-4|mistral-large/, /deepseek-v3|deepseek-r/, /minimax-m3/, /qwen3/, /gpt-oss-120b/, /llama-3\.3-70b|llama-4/, /nemotron.*ultra/],
    models: ['nvidia/nemotron-3.5-super-vl-120b-a12b', 'moonshotai/kimi-k3.1-pro', 'mistralai/mistral-large-4', 'minimaxai/minimax-m3.1-flash', 'deepseek-ai/deepseek-v3.1', 'openai/gpt-oss-120b', 'meta/llama-3.3-70b-instruct'],
    note: 'free prototype endpoints (limits shown in their console)',
  },
  {
    id: 'zai', name: 'Z.ai (GLM)', signup: 'https://z.ai/manage-apikey/apikey-list', env: ['ZAI_API_KEY'],
    base: () => 'https://api.z.ai/api/paas/v4', maxChars: 400_000, maxOut: 8192,
    models: ['glm-4.7-flash', 'glm-4.5-flash'],
    note: 'GLM Flash is free; long context; one request at a time',
  },
  {
    id: 'cloudflare', name: 'Cloudflare Workers AI', signup: 'https://dash.cloudflare.com/profile/api-tokens', env: ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN'],
    base: e => `https://api.cloudflare.com/client/v4/accounts/${e.CLOUDFLARE_ACCOUNT_ID}/ai/v1`, maxChars: 200_000, maxOut: 8192,
    models: ['@cf/openai/gpt-oss-120b', '@cf/meta/llama-3.3-70b-instruct-fp8-fast'],
    note: '10,000 "neurons" a day free (a few research runs); API token with "Workers AI" permission',
  },
  {
    id: 'sambanova', name: 'SambaNova Cloud', signup: 'https://cloud.sambanova.ai/apis', env: ['SAMBANOVA_API_KEY'],
    base: () => 'https://api.sambanova.ai/v1', maxChars: 200_000, maxOut: 8192,
    models: ['DeepSeek-V3.1', 'gpt-oss-120b', 'Meta-Llama-3.3-70B-Instruct'],
    note: '20 requests a day free',
  },
  {
    id: 'cohere', name: 'Cohere (trial key)', signup: 'https://dashboard.cohere.com/api-keys', env: ['COHERE_API_KEY'],
    base: () => 'https://api.cohere.ai/compatibility/v1', maxChars: 400_000, maxOut: 8000,
    models: ['command-a-03-2025'],
    note: '1,000 calls a month; trial keys are for non-commercial use',
  },
  {
    id: 'mistral', name: 'Mistral', signup: 'https://console.mistral.ai/api-keys', env: ['MISTRAL_API_KEY'],
    base: () => 'https://api.mistral.ai/v1', maxChars: 400_000, maxOut: 8192,
    models: ['mistral-small-latest', 'mistral-medium-latest'],
    note: 'free access was reduced in Nov 2026 — works only if your account still has API access',
  },
];

/** NVIDIA-style lists: the chat models matching `prefer`, best first (not embedders, rerankers, parsers, guards…) */
export function pickPreferred(ids: string[], prefer: RegExp[], fallback: string[]): string[] {
  const chat = ids.filter(id => !/embed|rerank|parse|pii|guard|safety|retriever|reward|vision-only|clip|ocr|asr|tts|speech|whisper|image-gen|flux|sdxl|stable-diffusion/i.test(id));
  const ranked = chat.map(id => ({ id, r: prefer.findIndex(re => re.test(id)) })).filter(x => x.r >= 0).sort((a, b) => a.r - b.r).map(x => x.id);
  return ranked.length ? [...new Set(ranked)].slice(0, 4) : fallback;
}

export const providerReady = (p: FreeProvider, env = process.env) => p.env.every(k => !!env[k]);

/** The providers to try, in order (AI_FALLBACK_ORDER can reorder or limit them). */
export function providerOrder(env = process.env): FreeProvider[] {
  const order = (env.AI_FALLBACK_ORDER || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const list = order.length ? order.map(id => FREE_PROVIDERS.find(p => p.id === id)).filter((p): p is FreeProvider => !!p) : FREE_PROVIDERS;
  return list.filter(p => providerReady(p, env));
}

/** An answer, cleaned: no "thinking" blocks; for JSON, just the JSON object (some models wrap it in prose or fences). */
export function cleanAnswer(text: string, json: boolean): string {
  let t = (text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s\S]*?<\/think>/i, '').trim();
  if (json) {
    t = t.replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) t = t.slice(a, b + 1);
  }
  return t;
}

/** OpenRouter: the free models with a long context, best families first. */
export function pickFreeModels(list: Array<{ id: string; context_length?: number; pricing?: { prompt?: string; completion?: string } }>, wanted: string[]): string[] {
  // small models (a few billion parameters, "nano" / "mini" / "lightning") can't do research-grade answers
  const small = /(?:^|[-_/])(?:\d(?:\.\d)?b|1\db|nano|mini|tiny|lightning|lfm)(?:[-_:]|$)/i;
  const free = list.filter(m => (m.id.endsWith(':free') || (m.pricing?.prompt === '0' && m.pricing?.completion === '0')) && (m.context_length || 0) >= 60_000 && !small.test(m.id));
  const ids = free.map(m => m.id);
  // the big, strong families first (checked Nov 2026: OpenRouter's free list changes every few weeks)
  const fam = [/gpt-oss-120b/, /deepseek/, /nemotron-3-ultra|nemotron.*super/, /qwen3-235|qwen3\.[5-9]|qwen3-max/, /glm-[45]/, /ernie-5/, /gemma-4-31b|gemma-4/, /llama-3\.3-70b|llama-4/, /kimi|mistral/];
  const rank = (id: string) => { const i = wanted.indexOf(id); if (i >= 0) return i; const f = fam.findIndex(r => r.test(id)); return 100 + (f < 0 ? 50 : f); };
  return [...new Set([...wanted.filter(w => ids.includes(w)), ...ids])].sort((a, b) => rank(a) - rank(b)).slice(0, 4);
}
