import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { OttAiService } from '../ott/ott-ai.service';
import { OnThisDayService } from '../onthisday/onthisday.service';
import { ReelScript, ScriptAsk, plainScript, readScript, scriptPrompt } from './script.util';

const clean = (t: string) => t.replace(/^[^{]*```(?:json)?/i, '').replace(/```[\s\S]*$/, '').trim();

@Injectable()
export class ScriptService {
  private readonly logger = new Logger(ScriptService.name);
  private readonly kept = new Map<string, ReelScript>();
  constructor(private readonly ai: OttAiService, private readonly day: OnThisDayService) {}

  /** cast with characters, director, music, box office, awards, a Wikipedia line — for films given by TMDB id */
  async enrich(a: ScriptAsk, ids: Array<{ tmdbId?: number; kind?: string } | undefined>): Promise<ScriptAsk> {
    const films = await Promise.all(a.films.map(async (f, i) => {
      const id = ids[i];
      if (!id?.tmdbId) return f;
      try {
        const x = await this.day.facts({ type: 'film', tmdbId: String(id.tmdbId), kind: id.kind });
        const crew = (job: string) => x.crew.find(c => c.job === job)?.name || null;
        return {
          ...f, director: f.director || crew('Director'), music: f.music || crew('Music'), tagline: f.tagline || x.tagline,
          boxOffice: f.boxOffice || x.boxOffice, awards: f.awards?.length ? f.awards : x.awards.slice(0, 3).map(w => `${w.name}${w.year ? ` (${w.year})` : ''}`),
          cast: f.cast?.length ? f.cast : x.cast.slice(0, 6).map(c => ({ name: c.name, character: c.character })),
          trivia: f.trivia || x.bio?.text || null,
        };
      } catch { return f; }
    }));
    return { ...a, films };
  }

  async write(a: ScriptAsk, fresh = false): Promise<ReelScript> {
    const key = createHash('sha1').update(JSON.stringify(a)).digest('hex');
    if (!fresh && this.kept.has(key)) return this.kept.get(key)!;
    const read = (t: string, by: string) => { try { return readScript(JSON.parse(clean(t)), a, by); } catch { return null; } };
    let out: ReelScript | null = null;
    try {
      const r = await this.ai.generateParts([{ text: scriptPrompt(a) }], { json: true, maxTokens: 6000, temperature: fresh ? 1 : 0.9, timeoutMs: 120000, prefer: ['gemini-3.5-flash', 'gemini-3-flash-preview'], accept: t => !!read(t, '') });
      out = read(r.text, r.model);
    } catch (e) { this.logger.warn(`[Script] AI: ${(e as Error).message}`); }
    out ??= plainScript(a);
    if (this.kept.size > 200) this.kept.delete(this.kept.keys().next().value!);
    this.kept.set(key, out);
    return out;
  }
}
