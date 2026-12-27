import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { KNOWN_PLATFORMS, LANGUAGE_LABELS } from './ott-text.util';
import { FREE_PROVIDERS, FreeProvider, cleanAnswer, pickFreeModels, pickPreferred, providerOrder, providerReady } from './free-ai.providers';

/**
 * Optional AI text (free Gemini key). Used only when you click an AI button. AI writes the *creative* parts
 * (hook, blurb, teasers, closing question); every fact on a post (title, platform, date, language, your rating
 * and review) is filled in by the app from verified data — never by the AI.
 */

// Fast first; slower "thinking" models as fallback. Override with OTT_AI_MODEL=model1,model2 in backend/.env.
/** The backup AI (free key from console.groq.com) — used only when Gemini fails or has no key. Override with GROQ_TEXT_MODEL / GROQ_VISION_MODEL / GROQ_SPEECH_MODEL. */
const GROQ = 'https://api.groq.com/openai/v1';
const GROQ_DEFAULTS = {
  // checked 2026-11-17: Qwen answers text and pictures with clean JSON; gpt-oss is text only
  text: ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b'],
  vision: ['qwen/qwen3.8-27b'],
  speech: ['whisper-large-v3', 'whisper-large-v3-turbo'],
};
type GenOpts = {
  json?: boolean; maxTokens?: number; temperature?: number; prefer?: string[]; timeoutMs?: number;
  /** reject an answer (e.g. JSON that can't be read) → the next model is tried */
  accept?: (text: string) => boolean;
  /** Gemini: no other models than `prefer` */
  only?: boolean;
};
const mimeOf = (p: Record<string, unknown>) => String(((p.inline_data || p.inlineData) as { mime_type?: string; mimeType?: string } | undefined)?.mime_type || ((p.inline_data || p.inlineData) as { mimeType?: string } | undefined)?.mimeType || '');
/** sound / video the backup AI can't take — inline audio or video, or a video by link (fileData: a YouTube URL Gemini watches) */
const isAudio = (p: Record<string, unknown>) => /^(audio|video)\//.test(mimeOf(p)) || !!(p.fileData || p.file_data);
const isImage = (p: Record<string, unknown>) => /^image\//.test(mimeOf(p));

const DEFAULT_MODELS = ['gemini-3.1-flash-lite-preview', 'gemini-flash-lite-latest', 'gemini-3.5-flash', 'gemini-3-flash-preview'];

export const CAPTION_LANGUAGES: Record<string, string> = {
  en: 'English',
  tanglish: 'Tanglish (Tamil written in English letters, casual, the way Chennai Instagram writes)',
  ta: 'Tamil (Tamil script)',
  hi: 'Hindi (Devanagari)',
  te: 'Telugu (Telugu script)',
  ml: 'Malayalam (Malayalam script)',
  kn: 'Kannada (Kannada script)',
};
export const CAPTION_TONES: Record<string, string> = {
  hype: 'hype and punchy, high energy, like a movie-update page',
  friendly: 'warm and friendly, like recommending to a friend',
  informative: 'clear and informative, minimal slang',
  witty: 'witty and playful, light humour',
};

export interface CaptionCopyInput {
  /** OTT: single | weekly | picks. Cinema: single | weekly | month | now | postponed | picks. */
  kind: 'single' | 'weekly' | 'picks' | 'month' | 'now' | 'postponed';
  /** Which desk the titles come from (default OTT). */
  domain?: 'ott' | 'cinema' | 'world';
  releaseIds: string[];
  tone?: string;
  language?: string;
  rating?: number | null;
  review?: string;
  heading?: string;
}

export interface CaptionCopy {
  hook: string;
  blurb: string;
  teasers: Record<string, string>;
  closing: string;
  model: string;
  dropped: number;
}

/** The facts the AI is allowed to see, the same for OTT titles and cinema films. */
interface FactRow {
  id: string;
  title: string;
  contentType: string;
  seasonNumber: number | null;
  language: string | null;
  overview: string | null;
  platform: string | null;
}

/** In cinema posts, theatre words are true; streaming platforms never are. */
export const THEATRE = '__theatre__';

const CINEMA_CONTEXT: Record<string, string> = {
  single: 'This is a post about ONE film releasing in (or now playing in) theatres in India.',
  weekly: "This is a carousel of this week's new films in theatres in India.",
  month: "This is a carousel of this month's big theatrical releases in India.",
  now: 'This is a carousel of films now playing in theatres in India.',
  postponed: 'This is an update post: the release of these films in theatres has been moved to a new date. Keep it neutral and factual in mood, no speculation about reasons.',
  picks: 'This is a carousel of recommended films to watch in theatres.',
};

const WORLD_CONTEXT: Record<string, string> = {
  single: 'This is a recommendation post about ONE movie or series (it may be from any country and any year).',
  picks: 'This is a carousel recommending several movies/series (from any country and any year), ranked.',
};

const MONTHS = /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)\b/i;
const DATE_LIKE = /\b\d{1,2}(st|nd|rd|th)?\s*(\/|-|\.)\s*\d{1,2}\b|\b\d{1,2}(st|nd|rd|th)\b|\b(today|tomorrow|tonight|this (friday|saturday|sunday|week(end)?)|next week)\b/i;

/**
 * Drop an AI line that states a fact we didn't give it: a platform other than the verified one, or a date/day.
 * (Dates and platforms on posts must come from verified data only.)
 */
export function safeAiLine(text: unknown, allowedPlatforms: string[], max = 220): string {
  if (typeof text !== 'string') return '';
  let t = text.replace(/#[\p{L}\p{N}_]+/gu, '').replace(/\s+/g, ' ').trim().replace(/^["“']|["”']$/g, '');
  if (!t) return '';
  const allowed = allowedPlatforms.map(p => p.toLowerCase());
  const platformAlias: Array<[RegExp, string]> = [
    ...KNOWN_PLATFORMS.map(p => [new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*')}\\b`, 'i'), p.toLowerCase()] as [RegExp, string]),
    [/\b(amazon\s*prime|prime)\b/i, 'prime video'],
    [/\b(hotstar|disney\+?\s*hotstar|jiocinema)\b/i, 'jiohotstar'],
    [/\btheat(er|re)s?\b|\bcinemas?\b|\bbig screen\b/i, '__theatre__'],
  ];
  for (const [re, name] of platformAlias) if (re.test(t) && !allowed.includes(name)) return '';
  if (MONTHS.test(t) || DATE_LIKE.test(t)) return '';
  if (t.length > max) t = t.slice(0, max).replace(/\s+\S*$/, '') + '…';
  return t;
}

@Injectable()
export class OttAiService {
  private readonly logger = new Logger(OttAiService.name);
  fetchImpl: typeof fetch = (...a) => fetch(...a);

  constructor(private readonly prisma: PrismaService) {}

  private models(): string[] {
    const env = process.env.OTT_AI_MODEL?.split(',').map(s => s.trim()).filter(Boolean) || [];
    return [...new Set([...env, ...DEFAULT_MODELS])];
  }

  /** Calls Gemini, falling back across models when one is overloaded/unavailable. */
  async generate(prompt: string, opts: { json?: boolean; maxTokens?: number; temperature?: number } = {}): Promise<{ text: string; model: string }> {
    return this.generateParts([{ text: prompt }], opts);
  }

  /**
   * Same as generate, with any Gemini "parts" — e.g. a recording as inline audio next to the instructions.
   * `prefer` puts stronger models first (audio transcription with timings needs more than the lite models).
   */
  async generateParts(parts: Array<Record<string, unknown>>, opts: GenOpts = {}): Promise<{ text: string; model: string }> {
    const gemini = !!process.env.GEMINI_API_KEY;
    const groq = !!process.env.GROQ_API_KEY;
    const more = providerOrder();
    if (!gemini && !groq && !more.length) throw new ServiceUnavailableException('AI is off: add a free GEMINI_API_KEY (aistudio.google.com) — and/or a free GROQ_API_KEY (console.groq.com) as the backup — to backend/.env and restart.');
    let first: unknown = null;
    if (gemini) {
      try { return await this.geminiParts(parts, opts); } catch (e) { first = e; }
    }
    // more free AIs (OpenRouter, NVIDIA, Z.ai, Cloudflare, SambaNova, Cohere, Mistral) — text only, each when its key is set
    if (more.length && !parts.some(p => isAudio(p) || isImage(p))) {
      try {
        const r = await this.freeParts(more, parts.map(p => String(p.text ?? '')).join('\n'), opts);
        this.logger.warn(`[AI] ${gemini ? 'Gemini failed' : 'no Gemini key'} → answered by ${r.model}`);
        return r;
      } catch (e) {
        this.logger.warn(`[AI] the free fallbacks didn’t answer: ${(e as Error).message}`);
        first = first || e;
      }
    }
    // backup: Groq (a different free AI) — text and pictures; not sound (the smart edit has its own backup for that)
    if (groq && !parts.some(p => isAudio(p))) {
      try {
        const r = await this.groqParts(parts, opts);
        this.logger.warn(`[AI] ${gemini ? 'Gemini failed' : 'no Gemini key'} → answered by the backup (${r.model})`);
        return r;
      } catch (e) {
        this.logger.warn(`[AI] backup failed too: ${(e as Error).message}`);
        first = first || e;
      }
    }
    throw first instanceof Error ? first : new ServiceUnavailableException('AI is busy or unavailable right now — try again in a minute.');
  }

  /** One AI only, the one you ticked: 'gemini' (`prefer` = its models, and no others), 'groq', or a free provider's id. */
  async askOne(id: string, parts: Array<Record<string, unknown>>, opts: GenOpts = {}): Promise<{ text: string; model: string }> {
    if (id === 'gemini') return this.geminiParts(parts, { ...opts, only: true });
    if (id === 'groq') return this.groqParts(parts, opts);
    const p = FREE_PROVIDERS.find(x => x.id === id);
    if (!p || !providerReady(p)) throw new ServiceUnavailableException('no key yet');
    // text only: the pictures (and their labels) stay out
    return this.freeParts([p], String(parts[0]?.text ?? ''), opts);
  }

  /** Is a backup AI set up (for messages in the app)? */
  backupReady() {
    return !!process.env.GROQ_API_KEY || providerOrder().length > 0;
  }

  /** Which AIs are set up — Gemini, the free fallbacks in order, Groq last (for Settings). */
  providers() {
    const cooling = (id: string) => (this.cooldown.get(id) || 0) > Date.now();
    return [
      { id: 'gemini', name: 'Google Gemini', ready: !!process.env.GEMINI_API_KEY, env: ['GEMINI_API_KEY'], signup: 'https://aistudio.google.com/apikey', note: 'main AI — text, pictures and sound', resting: false },
      ...FREE_PROVIDERS.map(p => ({ id: p.id, name: p.name, ready: providerReady(p), env: p.env, signup: p.signup, note: p.note, resting: cooling(p.id) })),
      { id: 'groq', name: 'Groq', ready: !!process.env.GROQ_API_KEY, env: ['GROQ_API_KEY'], signup: 'https://console.groq.com/keys', note: 'last backup — small per-minute limit; also pictures and speech', resting: false },
    ];
  }

  /** a provider that said "too many requests" / "no access" rests for a while (so every call doesn't wait on it) */
  private cooldown = new Map<string, number>();
  private freeModels = new Map<string, { at: number; ids: string[] }>();
  private async modelsOf(p: FreeProvider, key: string): Promise<string[]> {
    if (!p.discover && !p.prefer) return p.models;
    const c = this.freeModels.get(p.id);
    if (c && Date.now() - c.at < 6 * 3600_000) return c.ids;
    try {
      const r = await this.fetchImpl(`${p.base(process.env)}/models`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10000) });
      const j: any = r.ok ? await r.json() : null;
      const data = (j?.data || []) as Array<{ id: string; context_length?: number; pricing?: { prompt?: string; completion?: string } }>;
      const ids = p.prefer ? pickPreferred(data.map(m => m.id), p.prefer, p.models) : pickFreeModels(data, p.models);
      this.freeModels.set(p.id, { at: Date.now(), ids: ids.length ? ids : p.models });
    } catch { this.freeModels.set(p.id, { at: Date.now() - 5 * 3600_000, ids: p.models }); }
    return this.freeModels.get(p.id)!.ids;
  }

  /** The free fallbacks, in order: each provider's models in turn until one gives an answer that's accepted. */
  private async freeParts(list: FreeProvider[], prompt: string, opts: GenOpts): Promise<{ text: string; model: string }> {
    const errors: string[] = [];
    for (const p of list) {
      if ((this.cooldown.get(p.id) || 0) > Date.now()) { errors.push(`${p.id}: resting`); continue; }
      if (prompt.length > p.maxChars) { errors.push(`${p.id}: prompt too long`); continue; }
      const key = process.env[p.env[p.env.length - 1]]!;
      for (const model of await this.modelsOf(p, key)) {
        try {
          const res = await this.fetchImpl(`${p.base(process.env)}/chat/completions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, ...(p.id === 'openrouter' ? { 'X-Title': 'CineAI Studio' } : {}) },
            body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], temperature: opts.temperature ?? 0.8, max_tokens: Math.min(opts.maxTokens ?? 1200, p.maxOut), ...p.extra?.(model) }),
            signal: AbortSignal.timeout(opts.timeoutMs ?? 90000),
          });
          const body: any = await res.json().catch(() => ({}));
          if (!res.ok) {
            const msg = String(body?.error?.message || body?.message || body?.errors?.[0]?.message || `HTTP ${res.status}`).slice(0, 90);
            errors.push(`${p.id}/${model}: ${msg}`);
            // out of free requests → rest 20 min; bad key / no access → rest 6 h; the model is gone → try the next
            if (res.status === 429 || res.status === 402) { this.cooldown.set(p.id, Date.now() + 20 * 60_000); break; }
            if (res.status === 401 || res.status === 403) { this.cooldown.set(p.id, Date.now() + 6 * 3600_000); break; }
            continue;
          }
          const text = cleanAnswer(String(body?.choices?.[0]?.message?.content || ''), !!opts.json);
          if (text && (!opts.accept || opts.accept(text))) return { text, model: `${p.id}:${model}` };
          errors.push(`${p.id}/${model}: ${text ? 'unreadable answer' : 'empty reply'}`);
        } catch (err: any) {
          errors.push(`${p.id}/${model}: ${err.name === 'TimeoutError' ? 'timed out' : err.message}`);
        }
      }
    }
    throw new ServiceUnavailableException(`The free AIs didn’t answer (${errors.slice(0, 3).join(' | ') || 'none set up'})`);
  }

  /** Gemini, trying its models in turn. */
  private async geminiParts(parts: Array<Record<string, unknown>>, opts: GenOpts): Promise<{ text: string; model: string }> {
    const key = process.env.GEMINI_API_KEY!;
    const errors: string[] = [];
    const models = opts.only && opts.prefer?.length ? opts.prefer : opts.prefer?.length ? [...new Set([...opts.prefer, ...this.models()])] : this.models();
    for (const model of models) {
      try {
        const res = await this.fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              temperature: opts.temperature ?? 0.8,
              maxOutputTokens: opts.maxTokens ?? 1200,
              ...(opts.json ? { responseMimeType: 'application/json' } : {}),
            },
          }),
          signal: AbortSignal.timeout(opts.timeoutMs ?? (/lite/.test(model) ? 25000 : 50000)),
        });
        const body: any = await res.json().catch(() => ({}));
        if (!res.ok) {
          errors.push(`${model}: ${body?.error?.message?.slice(0, 80) || `HTTP ${res.status}`}`);
          if ([400, 401, 403].includes(res.status) && !/model/i.test(body?.error?.message || '')) break; // key problem — other models won't help
          continue;
        }
        // thinking models may return their reasoning as separate "thought" parts — only the answer counts
        const text: string = (body?.candidates?.[0]?.content?.parts || []).filter((p: any) => !p.thought).map((p: any) => p.text || '').join('').trim();
        const finish = body?.candidates?.[0]?.finishReason || '?';
        if (text && (!opts.accept || opts.accept(text))) return { text, model };
        if (text) this.logger.warn(`[AI] ${model}: answer not usable (finish ${finish}, ${text.length} chars) …${text.slice(-160).replace(/\s+/g, ' ')}`);
        errors.push(`${model}: ${text ? `unreadable answer (${finish})` : `empty reply (${finish})`}`);
      } catch (err: any) {
        errors.push(`${model}: ${err.name === 'TimeoutError' ? 'timed out' : err.message}`);
      }
    }
    this.logger.warn(`[AI] all models failed: ${errors.join(' | ')}`);
    throw new ServiceUnavailableException(`AI is busy or unavailable right now — try again in a minute. (${errors[0] || 'no model answered'})`);
  }

  /** Groq models that exist right now (asked once an hour; the defaults when the list can't be read). */
  private groqList: { at: number; ids: string[] } | null = null;
  private async groqModels(kind: 'text' | 'vision' | 'speech'): Promise<string[]> {
    const env = process.env[`GROQ_${kind.toUpperCase()}_MODEL`]?.split(',').map(s => s.trim()).filter(Boolean) || [];
    const wanted = [...new Set([...env, ...GROQ_DEFAULTS[kind]])];
    if (!this.groqList || Date.now() - this.groqList.at > 3600_000) {
      try {
        const r = await this.fetchImpl(`${GROQ}/models`, { headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` }, signal: AbortSignal.timeout(10000) });
        const j: any = r.ok ? await r.json() : null;
        this.groqList = { at: Date.now(), ids: ((j?.data || []) as Array<{ id?: string; active?: boolean }>).filter(m => m.id && m.active !== false).map(m => m.id!) };
      } catch { this.groqList = { at: Date.now() - 3000_000, ids: [] }; }
    }
    const have = this.groqList.ids;
    if (!have.length) return wanted;
    const ok = wanted.filter(m => have.includes(m));
    // none of ours exists any more → anything of that kind they offer
    if (ok.length) return ok;
    const guess = have.filter(m => kind === 'speech' ? /whisper/i.test(m) : kind === 'vision' ? /qwen|llama-4|vision|scout|maverick/i.test(m) : !/whisper|guard|tts|orpheus|safeguard|embed/i.test(m));
    return guess.length ? guess : wanted;
  }

  /** The backup AI (Groq, OpenAI-style): text, and up to 5 pictures. */
  private async groqParts(parts: Array<Record<string, unknown>>, opts: GenOpts): Promise<{ text: string; model: string }> {
    const images = parts.filter(p => isImage(p));
    if (images.length > 5) throw new Error('the backup AI takes at most 5 pictures at a time');
    const content = parts.map(p => {
      const d = (p.inline_data || p.inlineData) as { mime_type?: string; mimeType?: string; data?: string } | undefined;
      if (d) return { type: 'image_url', image_url: { url: `data:${d.mime_type || d.mimeType};base64,${d.data}` } };
      return { type: 'text', text: String(p.text ?? '') };
    });
    const errors: string[] = [];
    for (const model of await this.groqModels(images.length ? 'vision' : 'text')) {
      try {
        const res = await this.fetchImpl(`${GROQ}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
          body: JSON.stringify({
            model,
            messages: [{ role: 'user', content: images.length ? content : content.map(c => c.text).join('\n') }],
            temperature: opts.temperature ?? 0.8,
            max_tokens: Math.min(opts.maxTokens ?? 1200, 8000),
            ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
          }),
          signal: AbortSignal.timeout(opts.timeoutMs ?? 60000),
        });
        const body: any = await res.json().catch(() => ({}));
        if (!res.ok) {
          errors.push(`${model}: ${body?.error?.message?.slice(0, 80) || `HTTP ${res.status}`}`);
          if (res.status === 401) break;
          continue;
        }
        const text = String(body?.choices?.[0]?.message?.content || '').trim();
        if (text && (!opts.accept || opts.accept(text))) return { text, model: `groq:${model}` };
        errors.push(`${model}: ${text ? 'unreadable answer' : 'empty reply'}`);
      } catch (err: any) {
        errors.push(`${model}: ${err.name === 'TimeoutError' ? 'timed out' : err.message}`);
      }
    }
    throw new ServiceUnavailableException(`The backup AI didn’t answer (${errors[0] || 'no model'})`);
  }

  /**
   * Speech → text with word times (Groq's free Whisper). The smart edit's backup when Gemini can't listen.
   * Returns null when no backup key is set.
   */
  async transcribe(file: Buffer, name: string, hint?: { language: string; prompt: string }): Promise<{ model: string; language: string; segments: Array<{ start: number; end: number; text: string }>; words: Array<{ start: number; end: number; word: string }> } | null> {
    if (!process.env.GROQ_API_KEY) return null;
    const errors: string[] = [];
    for (const model of await this.groqModels('speech')) {
      try {
        const fd = new FormData();
        fd.append('file', new Blob([new Uint8Array(file)], { type: 'audio/mpeg' }), name);
        fd.append('model', model);
        fd.append('response_format', 'verbose_json');
        fd.append('timestamp_granularities[]', 'word');
        fd.append('timestamp_granularities[]', 'segment');
        fd.append('temperature', '0');
        if (hint) { fd.append('language', hint.language); fd.append('prompt', hint.prompt); }
        const res = await this.fetchImpl(`${GROQ}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` }, body: fd, signal: AbortSignal.timeout(180000) });
        const j: any = await res.json().catch(() => ({}));
        if (!res.ok) { errors.push(`${model}: ${j?.error?.message?.slice(0, 80) || `HTTP ${res.status}`}`); if (res.status === 401) break; continue; }
        const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
        return {
          model: `groq:${model}`,
          language: String(j.language || ''),
          segments: ((j.segments || []) as any[]).map(s => ({ start: num(s.start), end: num(s.end), text: String(s.text || '').trim() })).filter(s => s.text),
          words: ((j.words || []) as any[]).map(w => ({ start: num(w.start), end: num(w.end), word: String(w.word || '').trim() })).filter(w => w.word),
        };
      } catch (err: any) {
        errors.push(`${model}: ${err.name === 'TimeoutError' ? 'timed out' : err.message}`);
      }
    }
    this.logger.warn(`[AI] backup speech-to-text failed: ${errors.join(' | ')}`);
    return null;
  }

  private async factRows(ids: string[], domain: 'ott' | 'cinema' | 'world'): Promise<FactRow[]> {
    if (domain === 'world') {
      const titles = await this.prisma.worldTitle.findMany({ where: { id: { in: ids } } });
      return titles.map(t => ({ id: t.id, title: t.year ? `${t.title} (${t.year})` : t.title, contentType: t.kind, seasonNumber: null, language: t.language, overview: t.overview, platform: null }));
    }
    if (domain !== 'cinema') return this.prisma.ottRelease.findMany({ where: { id: { in: ids } } });
    const films = await this.prisma.cinemaRelease.findMany({ where: { id: { in: ids } } });
    return films.map(f => ({ id: f.id, title: f.title, contentType: 'movie', seasonNumber: null, language: f.language, overview: f.overview, platform: null }));
  }

  async captionCopy(input: CaptionCopyInput): Promise<CaptionCopy> {
    const ids = (Array.isArray(input.releaseIds) ? input.releaseIds : []).filter((x): x is string => typeof x === 'string' && !!x).slice(0, 20);
    if (!ids.length) throw new BadRequestException('Choose at least one title');
    const cinema = input.domain === 'cinema';
    const world = input.domain === 'world';
    const rows = await this.factRows(ids, input.domain || 'ott');
    const releases = ids.map(id => rows.find(r => r.id === id)).filter(Boolean) as FactRow[];
    if (!releases.length) throw new BadRequestException('Titles not found');

    const lang = CAPTION_LANGUAGES[input.language || 'en'] || CAPTION_LANGUAGES.en;
    const tone = CAPTION_TONES[input.tone || 'hype'] || CAPTION_TONES.hype;
    const facts = releases
      .map((r, i) =>
        [
          `[${i + 1}] ${r.title}${r.contentType === 'tv' ? ` (series${r.seasonNumber ? ` season ${r.seasonNumber}` : ''})` : ' (movie)'}`,
          r.language ? `language: ${LANGUAGE_LABELS[r.language] || r.language}` : '',
          `official synopsis: ${r.overview?.trim() || '(none — do not describe the plot)'}`,
        ]
          .filter(Boolean)
          .join(' | '),
      )
      .join('\n');
    const single = input.kind === 'single';
    const reviewer =
      single && (input.rating != null || input.review?.trim())
        ? `\nThe creator's own verdict (match its mood, never contradict it, do not repeat the number): ${input.rating != null ? `${input.rating}/5. ` : ''}${input.review?.trim() || ''}`
        : '';

    const prompt =
      `You write Instagram captions for an Indian movie/OTT page. Write in ${lang}. Tone: ${tone}.\n` +
      `${world ? `${WORLD_CONTEXT[input.kind] || WORLD_CONTEXT.picks}${input.heading ? ` The post is titled "${input.heading}".` : ''}` : cinema ? `${CINEMA_CONTEXT[input.kind] || CINEMA_CONTEXT.weekly}${input.heading ? ` The post is titled "${input.heading}".` : ''}` : single ? 'This is a post about ONE title.' : input.kind === 'picks' ? `This is a carousel of recommended titles${input.heading ? ` titled "${input.heading}"` : ''}.` : 'This is a carousel of this week\'s OTT releases.'}\n\n` +
      `TITLES:\n${facts}${reviewer}\n\n` +
      `STRICT RULES:\n` +
      `- EVERY line (hook, blurb, each teaser, closing) must be written in ${lang} — translate the synopsis ideas, never copy English sentences.\n` +
      `- Use ONLY the synopsis text above for story details. Never invent cast, crew, plot twists, box office, awards, ratings or quotes.\n` +
      (cinema
        ? `- NEVER mention any streaming/OTT platform, release date, month, day of the week, or "today/tomorrow" — the app adds those facts itself. You MAY say theatres / big screen.\n`
        : `- NEVER mention any streaming platform, theatre, release date, day of the week, or "today/tomorrow" — the app adds those facts itself.\n`) +
      `- No hashtags. At most one emoji per line.\n` +
      `- If a title has no synopsis, its teaser must be about the mood only (e.g. "Perfect weekend family watch") or an empty string.\n\n` +
      `Return JSON only:\n` +
      `{"hook": "attention-grabbing first line, max 90 characters",` +
      (single ? ` "blurb": "2 short sentences about the title from the synopsis${reviewer ? ', in the mood of the creator\'s verdict' : ''}, max 260 characters",` : ` "teasers": {"1": "one-line teaser for title [1], max 80 characters", "2": "…"},`) +
      ` "closing": "one engaging question to the audience, max 90 characters"}`;

    const { text, model } = await this.generate(prompt, { json: true, maxTokens: 1500 });
    let parsed: any;
    try {
      parsed = JSON.parse(text.replace(/^```(json)?\s*|\s*```$/g, ''));
    } catch {
      throw new ServiceUnavailableException('AI returned an unreadable answer — try again.');
    }

    // World posts: the app adds "where to watch" itself, so the AI may not name any platform.
    const allPlatforms = cinema ? [THEATRE] : world ? [] : (releases.map(r => r.platform).filter(Boolean) as string[]);
    let dropped = 0;
    const keep = (t: unknown, platforms: string[], max?: number) => {
      const s = safeAiLine(t, platforms, max);
      if (!s && typeof t === 'string' && t.trim()) dropped++;
      return s;
    };
    const teasers: Record<string, string> = {};
    if (!single) {
      releases.forEach((r, i) => {
        const s = keep(parsed?.teasers?.[String(i + 1)], cinema ? [THEATRE] : world ? [] : r.platform ? [r.platform] : [], 100);
        if (s) teasers[r.id] = s;
      });
    }
    const out: CaptionCopy = {
      hook: keep(parsed?.hook, allPlatforms, 110),
      blurb: single ? keep(parsed?.blurb, allPlatforms, 320) : '',
      teasers,
      closing: keep(parsed?.closing, allPlatforms, 110),
      model,
      dropped,
    };
    if (!out.hook && !out.blurb && !out.closing && !Object.keys(teasers).length) throw new ServiceUnavailableException('AI text didn’t pass the accuracy check — try again.');
    return out;
  }

  /** Optional AI draft of your review text (never the rating). */
  async draftReview(id: string, input: { rating?: number | null; notes?: string; tone?: string }, domain: 'ott' | 'cinema' | 'world' = 'ott') {
    const [r] = await this.factRows([id], domain);
    if (!r) throw new BadRequestException(domain === 'cinema' ? 'Film not found' : 'OTT release not found');
    const facts = [
      `Title: ${r.title}${r.contentType === 'tv' ? ' (series)' : ' (movie)'}`,
      r.language ? `Language: ${LANGUAGE_LABELS[r.language] || r.language}` : '',
      r.overview ? `Official synopsis: ${r.overview}` : '',
      input.rating != null ? `The reviewer's own rating: ${input.rating}/5` : '',
      input.notes?.trim() ? `The reviewer's own notes (use these as the opinion): ${input.notes.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const prompt =
      `Write a short Instagram movie-review blurb (max 280 characters, 2-3 sentences, ${input.tone || 'friendly and punchy'}) for an Indian audience.\n` +
      `Rules: use ONLY the facts below. Do not invent cast, plot twists, box office, awards or quotes. Do not mention streaming platforms or dates.${domain === 'cinema' ? ' This film is in theatres.' : ''} ` +
      `Match the opinion to the reviewer's rating and notes. Do not write the rating number. No hashtags.\n\n${facts}`;
    const { text, model } = await this.generate(prompt, { maxTokens: 600, temperature: 0.7 });
    return { text: text.replace(/^["“]|["”]$/g, '').trim().slice(0, 400), model };
  }
}
