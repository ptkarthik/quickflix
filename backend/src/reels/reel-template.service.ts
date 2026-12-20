import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { spawn } from 'node:child_process';
import * as crypto from 'node:crypto';
import { analysisArgs, parseAnalysis } from './auto-cut.util';
import { MediaService } from './media.service';
import { lookOfFrames, measuredEdit, plainEdit } from './reel-edit.util';
import { OttAiService } from '../ott/ott-ai.service';
import { FunService } from './fun.service';
import { FunRender, Mood } from './fun.util';
import { probeFromStderr } from './trailer-reel.util';
import { panelSpot, templateReelArgs } from './template-reel.util';
import { FilmBrief, ReelTemplate, SCRIPT_PROMPT, ScriptLang, TEMPLATE_PROMPT, planReel, plainScript, readScript, readTemplate, rhythmFor, youtubeId, layoutOf, shotsFrom, FACE_SPOTS, LAYOUT_MODES, FaceSpot, LayoutMode } from './reel-template.util';

const DIR = path.join(process.cwd(), 'data', 'reel-templates');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const FFMPEG: string | null = (() => { try { return require('ffmpeg-static'); } catch { return null; } })();
const clean = (t: string) => t.replace(/^```(?:json)?\s*|\s*```$/g, '');
/** words that say nothing about WHICH meme it is ("sleeping man meme" must not match "old man shocked meme") */
const FILLER = new Set('the and man men woman guy girl boy meme memes gif gifs sound sounds effect reaction reactions clip video funny face with from that this'.split(' '));
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && !FILLER.has(w)));

/** Older templates: their editing worked out from what was written down then. */
const withEdit = (t: ReelTemplate): ReelTemplate => ({ ...t, edit: t.edit || plainEdit(t) });

/** Templates learnt from viral Shorts (saved in backend/data/reel-templates, one file per Short). */
@Injectable()
export class ReelTemplateService {
  private readonly logger = new Logger(ReelTemplateService.name);
  private inFlight = new Map<string, Promise<ReelTemplate>>();

  constructor(private readonly ai: OttAiService, private readonly fun: FunService, private readonly media: MediaService) {}

  private file = (id: string) => path.join(DIR, `${id.replace(/[^\w-]/g, '')}.json`);

  list(): ReelTemplate[] {
    let names: string[] = [];
    try { names = fs.readdirSync(DIR).filter(n => n.endsWith('.json')); } catch { return []; }
    return names.map(n => { try { return withEdit(JSON.parse(fs.readFileSync(path.join(DIR, n), 'utf8')) as ReelTemplate); } catch { return null; } })
      .filter((t): t is ReelTemplate => !!t)
      .sort((a, b) => Date.parse(b.madeAt) - Date.parse(a.madeAt));
  }

  get(id: string): ReelTemplate {
    try { return withEdit(JSON.parse(fs.readFileSync(this.file(id), 'utf8')) as ReelTemplate); } catch { throw new NotFoundException('That template isn’t saved'); }
  }

  remove(id: string) {
    fs.rmSync(this.file(id), { force: true });
    return { ok: true };
  }

  /** The template's shot lengths for a Reel of `seconds` (or its own length). */
  rhythm(id: string, seconds?: number | null) {
    const t = this.get(id);
    return { id, lengths: rhythmFor(t, seconds), from: t.shots.length, duration: t.duration };
  }

  /**
   * Watch a Short and save its template. Gemini only (it watches the video from its link); the backup AI can't
   * see video, so without Gemini this fails clearly instead of guessing. ~1–3 minutes; saved, so once per Short.
   */
  make(body: { url?: unknown; title?: unknown; channel?: unknown; views?: unknown; seconds?: unknown; film?: unknown }, force = false): Promise<ReelTemplate> {
    const id = youtubeId(String(body?.url || ''));
    if (!id) throw new BadRequestException('Templates can be made from YouTube links (Shorts or videos). The AI can’t open Instagram links.');
    if (!process.env.GEMINI_API_KEY) throw new ServiceUnavailableException('Making a template needs Gemini (it watches the Short). Add GEMINI_API_KEY to backend/.env.');
    if (!force && fs.existsSync(this.file(id))) return Promise.resolve(this.get(id));
    if (!this.inFlight.has(id)) {
      const s = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
      const url = `https://www.youtube.com/watch?v=${id}`;
      // watching again keeps what was known about the Short (title, channel, views, film) unless new values are given
      let prev: ReelTemplate | null = null;
      try { prev = this.get(id); } catch { /* new */ }
      const n = (v: unknown) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
      const meta = {
        id, url: `https://www.youtube.com/shorts/${id}`, title: s(body.title, 200) || prev?.title || 'YouTube Short', channel: s(body.channel, 100) || prev?.channel || null,
        views: n(body.views) ?? prev?.views ?? null, film: s(body.film, 120) || prev?.film || null,
        seconds: n(body.seconds) ?? prev?.duration ?? null,
      };
      const t0 = Date.now();
      const p = this.ai.generateParts([{ fileData: { fileUri: url } }, { text: TEMPLATE_PROMPT() }], {
        json: true, maxTokens: 14000, temperature: 0.2, timeoutMs: 300000,
        prefer: ['gemini-3.5-flash', 'gemini-3-flash-preview', 'gemini-3.7-flash', 'gemini-3.6-flash'],
        accept: x => { try { return !!readTemplate(JSON.parse(clean(x)), { ...meta, model: '' }); } catch { return false; } },
      }).then(({ text, model }) => {
        if (!/gemini/i.test(model)) throw new ServiceUnavailableException('Only Gemini can watch the Short — try again in a minute.');
        const t = readTemplate(JSON.parse(clean(text)), { ...meta, model })!;
        fs.mkdirSync(DIR, { recursive: true });
        fs.writeFileSync(this.file(id), JSON.stringify(t, null, 1));
        this.logger.log(`[Templates] ${id}: ${t.format}, ${t.shots.length} shots, ${t.texts.length} texts, ${t.fun.length} fun moments in ${((Date.now() - t0) / 1000).toFixed(0)} s (${model})`);
        return t;
      }).catch(e => {
        this.logger.warn(`[Templates] ${id}: ${(e as Error).message}`);
        if (e instanceof ServiceUnavailableException || e instanceof BadRequestException) throw e;
        throw new ServiceUnavailableException(/private|unavailable|not found|permission/i.test((e as Error).message)
          ? 'Gemini couldn’t open that video (private, age-restricted or removed?). Try another Short.'
          : 'Gemini is busy or couldn’t watch the Short right now — try again in a minute.');
      }).finally(() => this.inFlight.delete(id));
      this.inFlight.set(id, p);
    }
    return this.inFlight.get(id)!;
  }

  /**
   * A Reel you have as a video (an Instagram one saved on your phone, say). Its cuts, black moments and colours are measured
   * here, always; when Gemini can watch a small copy of it, it adds the rest (texts, effects, moves, why it works).
   */
  async fromFile(body: { ref?: unknown; title?: unknown }): Promise<ReelTemplate & { note?: string }> {
    const ref = String(body?.ref || '');
    const f = await this.media.resolve(ref);
    if (!f) throw new NotFoundException('That video is gone. Pick another.');
    if (f.duration > 600) throw new BadRequestException('That video is longer than 10 minutes. Pick a Reel or a short clip.');
    const kept = (await this.media.use(ref)).ref; // phone files expire: the saved style keeps a copy for its picture
    const id = `file-${crypto.createHash('sha1').update(kept).digest('hex').slice(0, 12)}`;
    const title = (typeof body?.title === 'string' && body.title.trim().slice(0, 120)) || f.name;
    const m = parseAnalysis((await this.ff(analysisArgs(f.path, f.hasAudio))).err);
    const { cuts, shots } = shotsFrom(m.cuts, f.duration);
    const frames = await this.ff(['-hide_banner', '-loglevel', 'error', '-i', f.path, '-vf', `fps=${(14 / Math.max(1, f.duration)).toFixed(4)},scale=32:32`, '-frames:v', '14', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
    const edit = measuredEdit(m, lookOfFrames(frames.out), f.duration);
    const loud = m.loudness.map(x => x.db).sort((a, b) => a - b);
    const mean = f.duration / Math.max(1, shots.length);
    const plain: ReelTemplate = {
      id, url: '', ref: kept, title, channel: null, views: null, film: null, madeAt: new Date().toISOString(), model: '', format: 'other', duration: Math.round(f.duration * 10) / 10, cuts, shots, beats: [],
      hook: { text: '', pattern: '' }, texts: [], fun: [], transitions: edit.joins.length ? ['dip to black', 'hard cut'] : ['hard cut'],
      captions: { font: 'poppins', look: '', weight: 'bold', case: 'sentence', color: '#FFFFFF', highlight: null, outline: true, box: false, position: 'bottom', size: 'medium', wordsPerCaption: 5, animation: 'none' },
      music: { kind: loud.length && loud[Math.floor(loud.length / 2)] > -45 ? 'score' : 'none', name: null, energy: mean < 1.6 ? 'high' : mean < 3.2 ? 'medium' : 'low', drops: [] },
      pace: `A cut every ${mean.toFixed(1)} seconds.`, why: [], tips: [], edit,
    };
    let t = plain;
    let note: string | undefined;
    const small = path.join(os.tmpdir(), `cineai-watch-${crypto.randomBytes(6).toString('hex')}.mp4`);
    try {
      if (!process.env.GEMINI_API_KEY) throw new Error('no Gemini key');
      await this.ff(['-hide_banner', '-loglevel', 'error', '-y', '-i', f.path, '-vf', 'scale=-2:480,fps=12', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '1', '-b:a', '48k', small]);
      if (fs.statSync(small).size > 14e6) throw new Error('too big to send');
      const meta = { id, url: '', title, channel: null, views: null, film: null, seconds: f.duration };
      const { text, model } = await this.ai.generateParts([{ inlineData: { mimeType: 'video/mp4', data: fs.readFileSync(small).toString('base64') } }, { text: TEMPLATE_PROMPT().replace('YouTube Short', 'Reel') }], {
        json: true, maxTokens: 14000, temperature: 0.2, timeoutMs: 300000, prefer: ['gemini-3.5-flash', 'gemini-3-flash-preview', 'gemini-3.7-flash', 'gemini-3.6-flash'],
        accept: x => { try { return !!readTemplate(JSON.parse(clean(x)), { ...meta, model: '' }); } catch { return false; } },
      });
      const seen = /gemini/i.test(model) ? readTemplate(JSON.parse(clean(text)), { ...meta, model }) : null;
      if (!seen) throw new Error('no Gemini answer');
      // what was measured is exact; the rest is what the AI saw
      t = { ...seen, ref: kept, duration: plain.duration, cuts: cuts.length > 1 ? cuts : seen.cuts, shots: cuts.length > 1 ? shots : seen.shots, edit: seen.edit || edit };
    } catch (e) {
      this.logger.warn(`[Templates] ${id}: measured only (${(e as Error).message.slice(0, 160)})`);
      note = 'The AI couldn’t watch this one now, so its cuts, rhythm, black moments and colours were measured. Read it again later for its effects and texts.';
    } finally { fs.rmSync(small, { force: true }); }
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(this.file(id), JSON.stringify(t, null, 1));
    return { ...t, ...(note ? { note } : {}) };
  }
  private ff(args: string[]) {
    return new Promise<{ out: Buffer; err: string }>((ok, no) => {
      if (!FFMPEG) { no(new ServiceUnavailableException('ffmpeg is not installed')); return; }
      const p = spawn(FFMPEG, args, { windowsHide: true });
      const out: Buffer[] = [];
      let err = '';
      p.stdout.on('data', (d: Buffer) => out.push(d));
      p.stderr.on('data', d => (err += String(d)));
      const timer = setTimeout(() => p.kill('SIGKILL'), 240000);
      p.on('error', e => { clearTimeout(timer); no(e); });
      p.on('close', c => { clearTimeout(timer); if (c === 0) ok({ out: Buffer.concat(out), err }); else no(new BadRequestException('That video couldn’t be read.')); });
    });
  }

  /** Title, year, genres, tagline, story, lead cast and director of YOUR film (TMDB) — what the captions may say. */
  private async brief(film: { title?: unknown; year?: unknown; tmdbId?: unknown; kind?: unknown; language?: unknown }): Promise<FilmBrief> {
    const title = typeof film?.title === 'string' ? film.title.trim().slice(0, 120) : '';
    if (!title) throw new BadRequestException('Which film is the Reel about?');
    const year = /^\d{4}$/.test(String(film.year || '')) ? String(film.year) : undefined;
    const key = process.env.TMDB_API_KEY;
    const base: FilmBrief = { title, year };
    if (!key) return base;
    const get = async (p: string) => { try { const r = await fetch(`https://api.themoviedb.org/3${p}${p.includes('?') ? '&' : '?'}api_key=${key}`, { signal: AbortSignal.timeout(12000) }); return r.ok ? ((await r.json()) as any) : null; } catch { return null; } };
    const kind = film.kind === 'tv' ? 'tv' : 'movie';
    let id = Number(film.tmdbId) || 0;
    if (!id) {
      const s = await get(`/search/${kind}?query=${encodeURIComponent(title)}${year ? `&${kind === 'tv' ? 'first_air_date_year' : 'year'}=${year}` : ''}`);
      const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
      const hits: any[] = (s?.results || []).filter((h: any) => norm(h.title || h.name || '') === norm(title));
      id = (typeof film.language === 'string' && hits.find(h => h.original_language === film.language)?.id) || hits[0]?.id || 0;
    }
    const d = id ? await get(`/${kind}/${id}?append_to_response=credits`) : null;
    if (!d) return base;
    return {
      title: d.title || d.name || title, year: year || String(d.release_date || d.first_air_date || '').slice(0, 4) || undefined,
      genres: (d.genres || []).map((g: any) => g.name), tagline: d.tagline || undefined, overview: String(d.overview || '').slice(0, 500) || undefined,
      cast: (d.credits?.cast || []).slice(0, 3).map((c: any) => c.name), director: (d.credits?.crew || []).find((c: any) => c.job === 'Director')?.name || (d.created_by || [])[0]?.name || null,
    };
  }

  /**
   * Everything for YOUR Reel made with this template: captions written for your film (beat by beat, in the template's
   * style; AI with a plain fallback), their times on a Reel of `seconds`, the shot rhythm, and for each meme / GIF /
   * sound moment one item from your Fun library (or GIPHY, added to your library) — ready to render.
   */
  async reelPlan(id: string, body: { film?: Record<string, unknown>; lang?: unknown; seconds?: unknown; ai?: unknown; fun?: unknown }) {
    const t = this.get(id);
    const film = await this.brief(body?.film || {});
    const lang: ScriptLang = body?.lang === 'en' || body?.lang === 'ta' ? body.lang : 'mix';
    const seconds = Math.min(180, Math.max(8, Number(body?.seconds) || t.duration));
    let script = plainScript(t, film);
    let ai = false;
    let model: string | undefined;
    let message: string | undefined;
    if (body?.ai !== false) {
      try {
        const r = await this.ai.generateParts([{ text: SCRIPT_PROMPT(t, film, lang) }], {
          json: true, maxTokens: lang === 'ta' ? 3000 : 1500, temperature: 0.8, timeoutMs: 45000,
          ...(lang === 'ta' ? { prefer: ['gemini-3.5-flash', 'gemini-3-flash-preview'] } : {}),
          accept: x => { try { return !!readScript(JSON.parse(clean(x)), t); } catch { return false; } },
        });
        script = readScript(JSON.parse(clean(r.text)), t)!;
        ai = true;
        model = r.model;
      } catch (e) {
        message = 'AI is busy — the captions come from the film’s own facts. You can edit every line.';
        this.logger.warn(`[Templates] script: ${(e as Error).message}`);
      }
    }
    const plan = planReel(t, script, seconds);
    // one real item per meme / GIF / sound moment
    const used = new Set<string>();
    const picks: Array<{ at: number; kind: string; what: string; id: string | null; name: string | null }> = [];
    if (body?.fun !== false) {
      const matches = await this.funMatches(id).catch(() => ({ moments: [] as Awaited<ReturnType<ReelTemplateService['funMatches']>>['moments'] }));
      for (const f of plan.fun) {
        const m = matches.moments.find(x => x.what === f.what && x.kind === f.kind);
        let pick: { id: string; name: string } | null = null;
        if (f.kind === 'sound') pick = m?.sounds.find(s => !used.has(s.id)) || null;
        else {
          // your own GIFs / stickers first — any that can be shown as a moving picture
          for (const c of m?.clips || []) {
            if (used.has(c.id)) continue;
            const r = await this.fun.forRender(c.id).catch(() => null);
            if (r?.video && (await this.fun.usable(c.id, 'video'))) { pick = c; break; }
          }
          if (!pick && m?.gifs.length) {
            for (const g of m.gifs.slice(0, 2)) {
              try { const it = await this.fun.giphyAdd(g.id, f.mood || undefined, undefined, true); if (await this.fun.usable(it.id, 'video')) { pick = { id: it.id, name: g.title || 'GIF' }; break; } } catch { /* next */ }
            }
          }
          if (!pick && f.mood) { const gid = await this.fun.gifFor(f.mood as Mood, f.search || f.what, used, picks.length).catch(() => null); if (gid) pick = { id: gid, name: f.what }; }
        }
        if (pick) used.add(pick.id);
        picks.push({ at: f.at, kind: f.kind === 'sound' ? 'sound' : 'gif', what: f.what, id: pick?.id || null, name: pick?.name || null });
      }
    }
    return {
      template: { id: t.id, title: t.title, captions: t.captions, format: t.format },
      film, lang, ai, model, message, seconds: plan.seconds,
      lengths: rhythmFor(t, seconds), hook: plan.hook, captions: plan.captions, zooms: plan.zooms, fun: picks, talk: plan.talk,
      layout: this.layoutOn(t, seconds, null),
    };
  }

  /** The template's layout (or your face-position choice) on a Reel of `seconds`. */
  layoutOn(t: ReelTemplate, seconds: number, override: { mode?: LayoutMode; face?: FaceSpot } | null) {
    const k = seconds / t.duration;
    const r1 = (n: number) => Math.round(n * 10) / 10;
    return layoutOf(t, override).map(s => ({ ...s, from: r1(s.from * k), to: r1(Math.min(seconds, s.to * k)) }));
  }

  private busy = 0;
  private probe(file: string) {
    return new Promise<ReturnType<typeof probeFromStderr>>(resolve => {
      const p = spawn(FFMPEG!, ['-hide_banner', '-i', file], { windowsHide: true });
      let e = '';
      p.stderr.on('data', d => (e += d.toString()));
      p.on('close', () => resolve(probeFromStderr(e)));
      p.on('error', () => resolve(probeFromStderr('')));
    });
  }
  private ffmpeg(args: string[], timeoutMs: number) {
    return new Promise<void>((resolve, reject) => {
      const p = spawn(FFMPEG!, args, { windowsHide: true });
      let e = '';
      p.stderr.on('data', d => { e = (e + d.toString()).slice(-4000); });
      const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new ServiceUnavailableException('Making the video took too long.')); }, timeoutMs);
      p.on('error', err => { clearTimeout(timer); reject(err); });
      p.on('close', code => { clearTimeout(timer); if (code === 0) resolve(); else { this.logger.warn(`[Templates] ffmpeg: ${e.slice(-600)}`); reject(new ServiceUnavailableException('ffmpeg couldn’t make the video — try another file.')); } });
    });
  }

  /**
   * Your Reel with your face: your talking video placed like the template's creator (full / split half / corner
   * window — or where you choose), the trailer shots at the template's rhythm in the film part, captions, GIFs,
   * sounds and zooms. Length = your video (from `talkStart`), at most `seconds` and 3 minutes.
   */
  async renderWithFace(id: string, input: { talk: { buffer: Buffer; originalname?: string }; trailer?: { buffer: Buffer; originalname?: string } | null; captions: Buffer[]; options: Record<string, unknown> }) {
    if (!FFMPEG) throw new ServiceUnavailableException('ffmpeg is not installed.');
    if (this.busy >= 1) throw new ServiceUnavailableException('A template Reel is already being made — try again in a moment.');
    const t = this.get(id);
    const o = input.options || {};
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tplreel-'));
    this.busy++;
    try {
      const ext = (n?: string) => (['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.3gp'].includes(path.extname(n || '').toLowerCase()) ? path.extname(n!).toLowerCase() : '.mp4');
      const talk = path.join(dir, `talk${ext(input.talk.originalname)}`);
      fs.writeFileSync(talk, input.talk.buffer);
      const ti = await this.probe(talk);
      if (!ti.hasVideo || !ti.duration) throw new BadRequestException('Your talking video can’t be read — try an MP4.');
      let trailer: string | null = null;
      let tri = { duration: null as number | null, hasAudio: false, hasVideo: false };
      if (input.trailer?.buffer?.length) {
        trailer = path.join(dir, `trailer${ext(input.trailer.originalname)}`);
        fs.writeFileSync(trailer, input.trailer.buffer);
        tri = await this.probe(trailer);
        if (!tri.hasVideo || !tri.duration) throw new BadRequestException('The trailer file can’t be read — try an MP4.');
      }
      const num = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
      const talkStart = num(o.talkStart, 0, Math.max(0, ti.duration - 3), 0);
      const seconds = Math.round(Math.min(180, ti.duration - talkStart, num(o.seconds, 3, 180, 180)) * 10) / 10;
      if (seconds < 3) throw new BadRequestException('Your talking video is too short (at least 3 s).');
      const clips = (Array.isArray(o.clips) ? o.clips : []).slice(0, 40).map((c: any) => ({ start: Number(c?.start), end: Number(c?.end) }))
        .filter(c => Number.isFinite(c.start) && Number.isFinite(c.end) && c.start >= 0 && c.end - c.start >= 0.3 && (!tri.duration || c.end <= tri.duration + 0.05));
      const ov = (o.layout && typeof o.layout === 'object' ? o.layout : {}) as Record<string, unknown>;
      const override = {
        ...((LAYOUT_MODES as readonly string[]).includes(String(ov.mode)) ? { mode: ov.mode as LayoutMode } : {}),
        ...((FACE_SPOTS as readonly string[]).includes(String(ov.face)) ? { face: ov.face as FaceSpot } : {}),
      };
      const layout = this.layoutOn(t, seconds, override);
      const capTimes = Array.isArray(o.captions) ? (o.captions as Array<{ start: unknown; end: unknown }>) : [];
      const captions = input.captions.slice(0, 30).map((b, i) => {
        const p = path.join(dir, `cap${i}.png`);
        fs.writeFileSync(p, b);
        const start = num(capTimes[i]?.start, 0, seconds, 0);
        return { path: p, start, end: num(capTimes[i]?.end, start, seconds, start) };
      }).filter(c => c.end - c.start >= 0.2);
      const fun: FunRender[] = [];
      for (const x of (Array.isArray(o.fun) ? o.fun : []).slice(0, 30) as Array<{ id?: unknown; at?: unknown; dur?: unknown }>) {
        const r = await this.fun.forRender(String(x?.id || '')).catch(() => null);
        const at = Number(x?.at);
        if (!r || !Number.isFinite(at) || at < 0 || at >= seconds) continue;
        if (r.item.kind === 'sound') fun.push({ kind: 'sound', file: r.path, at, volume: 1 });
        else if (r.video || /\.(png|gif|webp)$/i.test(r.path)) {
          fun.push({ kind: 'panel', file: r.path, at, dur: Math.min(4, Math.max(0.8, Number(x?.dur) || 1.8)), ...panelSpot(layout, at), video: r.video });
          if (await this.fun.usable(r.item.id, 'audio')) fun.push({ kind: 'sound', file: r.path, at, volume: 0.9 });
        }
      }
      const zooms = (Array.isArray(o.zooms) ? o.zooms : []).map(Number).filter(z => Number.isFinite(z) && z >= 0 && z < seconds);
      const out = path.join(dir, 'reel.mp4');
      await this.ffmpeg(templateReelArgs({
        talk, talkHasAudio: ti.hasAudio, talkStart, seconds, trailer: trailer && clips.length ? trailer : null, trailerHasAudio: tri.hasAudio, clips,
        trailerVolume: num(o.trailerVolume, 0, 1, 0.15), layout, captions, fun, zooms, fadeOut: 0.8,
      }, out), Math.max(240000, seconds * 12000));
      const mp4 = fs.readFileSync(out);
      this.logger.log(`[Templates] ${id}: Reel with your face — ${seconds} s, ${layout.map(s => `${s.mode}${s.mode === 'split' || s.mode === 'pip' ? `/${s.face}` : ''}`).join(' → ')}, ${clips.length} shots, ${captions.length} captions, ${fun.length} GIF/sound(s), ${(mp4.length / 1e6).toFixed(1)} MB`);
      return { mp4, seconds };
    } finally {
      this.busy--;
      fs.rm(dir, { recursive: true, force: true }, () => null);
    }
  }

  /**
   * Things like the template's meme / GIF / sound moments, from legal sources: your Fun library (your own sounds,
   * clips, GIFs) and GIPHY search. Effects (zoom, shake, flash, freeze) need nothing.
   */
  async funMatches(id: string) {
    const t = this.get(id);
    const items = this.fun.catalog().items.filter(x => x.ready);
    const giphy = !!process.env.GIPHY_API_KEY;
    const out: Array<{ at: number; kind: string; what: string; mood: string; effect?: boolean; sounds: Array<{ id: string; name: string; source: string }>; clips: Array<{ id: string; name: string }>; gifs: Array<{ id: string; title: string; preview: string; inLibrary: boolean }>; note?: string }> = [];
    for (const f of t.fun) {
      const want = words(`${f.what} ${f.search}`);
      const score = (x: { name: string; tags: string[] }) => [...words(`${x.name} ${x.tags.join(' ')}`)].filter(w => want.has(w)).length + (f.mood && x.tags.includes(f.mood) ? 0.5 : 0);
      const best = <T extends { name: string; tags: string[] }>(list: T[], n: number) => list.map(x => ({ x, s: score(x) })).filter(r => r.s > 0).sort((a, b) => b.s - a.s).slice(0, n).map(r => r.x);
      const row: (typeof out)[number] = { at: f.at, kind: f.kind, what: f.what, mood: f.mood, sounds: [], clips: [], gifs: [] };
      if (['zoom', 'shake', 'flash', 'freeze'].includes(f.kind)) { row.effect = true; out.push(row); continue; }
      if (f.kind === 'sound') {
        let sounds = best(items.filter(x => x.kind === 'sound'), 3);
        if (!sounds.length && f.mood) { const sid = this.fun.soundFor(f.mood as Mood, new Set()); const it = sid ? items.find(x => x.id === sid) : null; if (it) sounds = [it]; }
        row.sounds = sounds.map(x => ({ id: x.id, name: x.name, source: x.source }));
        if (!row.sounds.length) row.note = `No “${f.what}” in your Fun library yet — add your own sound file once (Library → Fun), or download free sounds (Freesound) there.`;
      } else {
        row.clips = best(items.filter(x => x.kind === 'clip' || (x.kind === 'sticker' && (x.source === 'mine' || x.source === 'giphy' || x.source === 'free'))), 3).map(x => ({ id: x.id, name: x.name }));
        if (giphy) {
          try {
            const hits = await this.fun.giphySearch(f.search || f.what, f.kind === 'sticker' ? 'stickers' : 'gifs');
            row.gifs = hits.slice(0, 4).map(h => ({ id: h.id, title: h.title, preview: h.preview, inLibrary: items.some(x => x.id === `g-${h.id}`) }));
          } catch (e) { row.note = (e as Error).message; }
        } else if (!row.clips.length) row.note = 'Add a free GIPHY_API_KEY to backend/.env to find GIFs for this moment.';
      }
      out.push(row);
    }
    return { id, moments: out };
  }
}
