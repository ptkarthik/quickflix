import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { OttAiService } from '../ott/ott-ai.service';
import { FREE_PROVIDERS, cleanAnswer } from '../ott/free-ai.providers';

/**
 * The AIs you can tick for the one-click editor. Claude through its official SDK; Grok and GPT through their own APIs
 * (or your OpenRouter credit); Gemini and the free ones through the keys the app already uses.
 * Models and prices checked 24 Dec 2026.
 */
export interface EditorModel {
  id: string; name: string; by: 'claude' | 'gemini' | 'openai' | 'free' | 'groq';
  env: string[]; signup: string; paid: boolean; note: string;
  /** the names it goes by, best first; a pattern is looked up in the provider's own list (newest version first) */
  models: string[]; find?: RegExp;
  base?: string;
  /** the same model through OpenRouter, when there's credit on it */
  via?: string;
  /** dollars per million tokens in / out */
  price?: [number, number];
}
export const EDITOR_MODELS: EditorModel[] = [
  { id: 'claude-opus', name: 'Claude Opus 5.6', by: 'claude', env: ['ANTHROPIC_API_KEY'], signup: 'https://platform.claude.com/settings/keys', paid: true, note: 'the most careful editor here', models: ['claude-opus-5-6'], price: [4, 20] },
  { id: 'claude-sonnet', name: 'Claude Sonnet 5.6', by: 'claude', env: ['ANTHROPIC_API_KEY'], signup: 'https://platform.claude.com/settings/keys', paid: true, note: 'half the price of Opus', models: ['claude-sonnet-5-6'], price: [2, 10] },
  { id: 'gemini-pro', name: 'Gemini Pro', by: 'gemini', env: ['GEMINI_API_KEY'], signup: 'https://aistudio.google.com/apikey', paid: true, note: 'needs billing switched on at Google: a free key is refused', models: ['gemini-3.1-pro-preview', 'gemini-pro-latest'], via: 'google/gemini-3.1-pro-preview', price: [2, 12] },
  { id: 'grok', name: 'Grok 4.7', by: 'openai', env: ['XAI_API_KEY'], signup: 'https://console.x.ai', paid: true, note: 'by xAI', models: ['grok-4.7'], find: /^grok-\d+(\.\d+)?$/, base: 'https://api.x.ai/v1', via: 'x-ai/grok-4.7', price: [2, 6] },
  { id: 'gpt', name: 'ChatGPT (GPT-6 Sol)', by: 'openai', env: ['OPENAI_API_KEY'], signup: 'https://platform.openai.com/api-keys', paid: true, note: 'by OpenAI', models: ['gpt-6.2-sol'], find: /^gpt-\d+(\.\d+)?-sol$/, base: 'https://api.openai.com/v1', via: 'openai/gpt-6.2-sol', price: [2, 10] },
  { id: 'gemini-flash', name: 'Gemini Flash', by: 'gemini', env: ['GEMINI_API_KEY'], signup: 'https://aistudio.google.com/apikey', paid: false, note: 'free every day, also sees the pictures', models: ['gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-flash-lite-latest'] },
  ...FREE_PROVIDERS.map((p): EditorModel => ({ id: p.id, name: p.name, by: 'free', env: p.env, signup: p.signup, paid: false, note: p.note, models: [] })),
  { id: 'groq', name: 'Groq (Qwen)', by: 'groq', env: ['GROQ_API_KEY'], signup: 'https://console.groq.com/keys', paid: false, note: 'very fast, small free limit', models: [] },
];

export interface EditorPicture { at: string; jpg: string }
export interface EditorAnswer { text: string; id: string; name: string; model: string; dollars: number | null; tried: string[] }
const has = (m: EditorModel) => m.env.every(k => !!process.env[k]);
/** gpt-6.10 is newer than gpt-6.9 */
export const newest = (ids: string[], find: RegExp) => ids.filter(i => find.test(i)).sort((a, b) => { const v = (s: string) => (/\d+(\.\d+)?/.exec(s)?.[0] || '0').split('.').map(Number); const x = v(a), y = v(b); return y[0] - x[0] || (y[1] || 0) - (x[1] || 0); });
/** the ticked ones in the order of the list; nothing ticked = every free one that's set up */
export const chosen = (ids: string[]) => (ids.length ? EDITOR_MODELS.filter(m => ids.includes(m.id)) : EDITOR_MODELS.filter(m => !m.paid && has(m)));

@Injectable()
export class EditorModelsService {
  private readonly logger = new Logger(EditorModelsService.name);
  fetchImpl: typeof fetch = (...a) => fetch(...a);
  constructor(private readonly ai: OttAiService) {}

  /** OpenRouter with money on it opens the paid models too (asked once an hour) */
  private credit: { at: number; ok: boolean } | null = null;
  private async hasCredit(): Promise<boolean> {
    if (!process.env.OPENROUTER_API_KEY) return false;
    if (this.credit && Date.now() - this.credit.at < 3600_000) return this.credit.ok;
    let ok = false;
    try { const j = await (await this.fetchImpl('https://openrouter.ai/api/v1/key', { headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` }, signal: AbortSignal.timeout(6000) })).json() as { data?: { is_free_tier?: boolean } }; ok = j.data?.is_free_tier === false; } catch { /* unknown = no */ }
    this.credit = { at: Date.now(), ok };
    return ok;
  }

  async list() {
    const credit = await this.hasCredit();
    return EDITOR_MODELS.map(m => ({ id: m.id, name: m.name, paid: m.paid, note: m.note, env: m.env, signup: m.signup, ready: has(m) || (!!m.via && credit), via: !has(m) && m.via && credit ? 'your OpenRouter credit' : '', price: m.price || null }));
  }

  /** The ticked AIs one after another until one gives a usable plan. */
  async ask(ids: string[], prompt: string, pictures: EditorPicture[], schema: Record<string, unknown>, accept: (t: string) => boolean): Promise<EditorAnswer> {
    const tried: string[] = [];
    const credit = await this.hasCredit();
    for (const m of chosen(ids)) {
      const via = !has(m) && !!m.via && credit;
      if (!has(m) && !via) { tried.push(`${m.name}: no key yet`); continue; }
      try {
        const r = via ? await this.chat(m, 'https://openrouter.ai/api/v1', process.env.OPENROUTER_API_KEY!, m.via!, prompt, pictures)
          : m.by === 'claude' ? await this.claude(m, prompt, pictures, schema)
          : m.by === 'openai' ? await this.chat(m, m.base!, process.env[m.env[0]]!, await this.nameOf(m), prompt, pictures)
          : { ...(await this.ai.askOne(m.by === 'free' ? m.id : m.by, [{ text: prompt }, ...pictures.flatMap(p => [{ text: p.at }, { inline_data: { mime_type: 'image/jpeg', data: p.jpg } }])], { json: true, maxTokens: 8000, temperature: 0.4, timeoutMs: 35000, prefer: m.models, accept })), dollars: 0 };
        const text = cleanAnswer(r.text, true);
        if (accept(text)) return { ...r, text, id: m.id, name: m.name, tried };
        tried.push(`${m.name}: its answer couldn’t be used`);
      } catch (e) {
        const why = this.why(e);
        this.logger.warn(`[editor] ${m.name}: ${why}`);
        tried.push(`${m.name}: ${why}`);
      }
    }
    throw new ServiceUnavailableException(tried.join(' · ') || 'No AI is ticked.');
  }

  private why(e: unknown): string {
    if (e instanceof Anthropic.AuthenticationError) return 'the key was refused';
    if (e instanceof Anthropic.RateLimitError) return 'too many requests just now';
    if (e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message)) return 'no credit left on that account';
    if (e instanceof Anthropic.APIConnectionTimeoutError) return 'took too long';
    return (e instanceof Error ? e.message : String(e)).replace(/key=[\w-]+/g, 'key=…').slice(0, 160);
  }

  /** Claude: its official SDK, pictures and an answer that keeps to the schema. */
  private async claude(m: EditorModel, prompt: string, pictures: EditorPicture[], schema: Record<string, unknown>) {
    const client = new Anthropic({ maxRetries: 1, timeout: 150_000 });
    const res = await client.beta.messages.stream({
      model: m.models[0], max_tokens: 32000,
      // if its safety check wrongly stops a harmless film video, another Claude finishes the same request
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content: [...pictures.flatMap(p => [{ type: 'text' as const, text: p.at }, { type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: p.jpg } }]), { type: 'text' as const, text: prompt }] }],
    }).finalMessage();
    if (res.stop_reason !== 'end_turn') throw new Error(res.stop_reason === 'refusal' ? 'it declined this one' : 'its answer broke off');
    const text = res.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('');
    return { text, model: res.model, dollars: this.cost(m, res.usage.input_tokens, res.usage.output_tokens) };
  }

  /** xAI, OpenAI, OpenRouter: the same "chat" format. */
  private async chat(m: EditorModel, base: string, key: string, model: string, prompt: string, pictures: EditorPicture[]) {
    const res = await this.fetchImpl(`${base}/chat/completions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(150_000),
      body: JSON.stringify({ model, response_format: { type: 'json_object' }, messages: [{ role: 'user', content: [...pictures.flatMap(p => [{ type: 'text', text: p.at }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${p.jpg}` } }]), { type: 'text', text: prompt }] }] }),
    });
    const j = await res.json().catch(() => ({})) as { error?: { message?: string } | string; choices?: Array<{ message?: { content?: string } }>; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    if (!res.ok) throw new Error(res.status === 401 ? 'the key was refused' : res.status === 402 ? 'no credit left on that account' : (typeof j.error === 'string' ? j.error : j.error?.message) || `HTTP ${res.status}`);
    return { text: j.choices?.[0]?.message?.content || '', model, dollars: this.cost(m, j.usage?.prompt_tokens || 0, j.usage?.completion_tokens || 0) };
  }
  private cost(m: EditorModel, tokensIn: number, tokensOut: number) { return m.price ? Math.round(((tokensIn * m.price[0] + tokensOut * m.price[1]) / 1e6) * 1e4) / 1e4 : null; }

  private names = new Map<string, string>();
  /** the newest of that family the account can use; the known name when the list can't be read */
  private async nameOf(m: EditorModel): Promise<string> {
    const known = this.names.get(m.id);
    if (known) return known;
    let name = m.models[0];
    try {
      const j = await (await this.fetchImpl(`${m.base}/models`, { headers: { Authorization: `Bearer ${process.env[m.env[0]]}` }, signal: AbortSignal.timeout(8000) })).json() as { data?: Array<{ id: string }> };
      name = newest((j.data || []).map(x => x.id), m.find!)[0] || name;
      this.names.set(m.id, name);
    } catch { /* the known name */ }
    return name;
  }
}
