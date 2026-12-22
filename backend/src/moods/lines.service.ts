import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { OttAiService } from '../ott/ott-ai.service';
import { HookFilm, readHookFilms } from '../reels/hooks.util';
import { FilmLines, LINES_PROMPT, LinesFilm, commentsOf, plainLines, readLines } from './lines.util';
import { MoodsService } from './moods.service';

const FILE = path.join(process.cwd(), 'data', 'moods', 'lines.json');
interface Saved extends FilmLines { at: number; ai: boolean; critics: number; viewers: number; /** what was read, to show beside the lines */ comments: Array<{ who: string; critic: boolean; text: string }> }
const keyOf = (f: HookFilm) => (f.tmdbId ? `${f.tmdbKind || 'movie'}:${f.tmdbId}` : `${f.title.toLowerCase()}|${f.year || ''}`);
const PER_ASK = 5;

/** Each film's "why watch", "who it's for" … from its critics' comments; kept, so a film is written only once. */
@Injectable()
export class LinesService {
  private readonly logger = new Logger(LinesService.name);
  private saved = new Map<string, Saved>();

  constructor(private readonly moods: MoodsService, private readonly ai: OttAiService) {
    try { this.saved = new Map(Object.entries(JSON.parse(fs.readFileSync(FILE, 'utf8')) as Record<string, Saved>)); } catch { /* first time */ }
  }
  private keep() {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(Object.fromEntries(this.saved)));
    fs.renameSync(`${FILE}.tmp`, FILE);
  }

  /** one at a time: the same film asked twice at once is written once */
  private last: Promise<unknown> = Promise.resolve();
  lines(body: { films?: unknown; saved?: boolean; again?: boolean }) {
    const run = this.last.then(() => this.make(body));
    this.last = run.catch(() => null);
    return run;
  }

  /** `saved`: only what's there already (no reading, no AI); `again`: write new lines */
  private async make(body: { films?: unknown; saved?: boolean; again?: boolean }) {
    const films = readHookFilms(body?.films);
    if (!films.length) throw new BadRequestException('Which films?');
    const answer = (message?: string) => ({ films: films.map(f => { const s = this.saved.get(keyOf(f)); return s?.why.length ? { ...s, at: undefined } : null; }), ...(message ? { message } : {}) });
    if (body?.saved) return answer();
    // written without AI: tried again after an hour
    const todo = films.filter(f => { const s = this.saved.get(keyOf(f)); return body?.again || !s || (!s.ai && Date.now() - s.at > 3600000); });
    if (!todo.length) return answer();
    const ask = todo.map(f => ({ title: f.title, year: Number(f.year) || null, kind: f.tmdbKind || 'movie', tmdbId: f.tmdbId, language: f.language || null }));
    const [home, abroad] = await Promise.all([this.moods.voicesOf(ask), this.moods.abroad(ask).catch(() => ask.map(() => []))]);
    // critics from everywhere first (English ones, then other languages), then viewers
    const voices = home.map((v, i) => [...v.filter(x => x.critic).slice(0, 9), ...abroad[i], ...v.filter(x => x.critic).slice(9), ...v.filter(x => !x.critic)]);
    const read: Array<LinesFilm & { key: string }> = todo.map((f, i) => ({ key: keyOf(f), title: f.title, year: f.year, genres: f.genres, overview: f.overview || undefined, voices: voices[i], ...(body?.again ? { before: this.linesOf(keyOf(f)) } : {}) })).filter(f => f.overview || commentsOf(f.voices).length > 0);
    const used = films.filter(f => !todo.includes(f)).flatMap(f => this.linesOf(keyOf(f)));
    let failed = 0;
    const same: string[] = [];
    for (let i = 0; i < read.length; i += PER_ASK) {
      const part = read.slice(i, i + PER_ASK);
      const { ok, got } = await this.write(part, used);
      const rest = part.filter((_, k) => !got[k]);
      const plain = plainLines(rest, used);
      part.forEach((f, k) => {
        const l = got[k] || plain[rest.indexOf(f)];
        if (!ok) failed++;
        // lines the AI wrote earlier are better than the plain ones
        if (!got[k] && this.saved.get(f.key)?.ai) { if (ok) same.push(f.title); return; }
        const c = commentsOf(f.voices);
        this.saved.set(f.key, { why: [], audience: [], feel: [], highlights: [], ...(l || {}), at: Date.now(), ai: !!got[k], critics: c.filter(v => v.critic).length, viewers: c.filter(v => !v.critic).length, comments: c.slice(0, 12).map(v => ({ who: v.who, critic: v.critic, text: v.text.length > 180 ? `${v.text.slice(0, 179).replace(/\s+\S*$/, '')}…` : v.text })) });
        if (l) used.push(...l.why, ...l.audience);
      });
    }
    // nothing written about it: not looked up again for an hour
    for (const f of todo) if (!this.saved.has(keyOf(f))) this.saved.set(keyOf(f), { why: [], audience: [], feel: [], highlights: [], at: Date.now(), ai: false, critics: 0, viewers: 0, comments: [] });
    this.keep();
    return answer(failed ? 'The AI is busy, so some lines are the app’s own, still from what critics praise. Try again later for sharper ones.' : same.length ? `Nothing new to say this time about ${same.join(', ')}, so the lines stay. Press again to retry.` : undefined);
  }
  private linesOf = (k: string) => { const s = this.saved.get(k); return s ? [...s.why, ...s.audience] : []; };

  private async write(films: LinesFilm[], used: string[]): Promise<{ ok: boolean; got: Array<FilmLines | null> }> {
    const parse = (t: string) => readLines(JSON.parse(t.replace(/^```(?:json)?\s*|\s*```$/g, '')), films, used);
    try {
      const { text, model } = await this.ai.generateParts([{ text: LINES_PROMPT(films, used) }], {
        json: true, maxTokens: 800 + films.length * 900, temperature: 0.8, timeoutMs: 60000,
        accept: t => { try { return parse(t).filter(Boolean).length * 2 >= films.length; } catch { return false; } },
      });
      this.logger.log(`[Lines] ${films.map(f => f.title).join(', ')}: written by ${model}`);
      return { ok: true, got: parse(text) };
    } catch (e) {
      this.logger.warn(`[Lines] AI unavailable (${(e as Error).message}): the app's own lines are used`);
      return { ok: false, got: films.map(() => null) };
    }
  }
}
