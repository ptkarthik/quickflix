import { firstThatWorks, versions } from './encode.util';
import { BadRequestException, GoneException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { spawn } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { OttAiService } from '../ott/ott-ai.service';
import { ReelsService } from './reels.service';
import { FunService } from './fun.service';
import { FilmTrailersService } from './film-trailers.service';
import { FunRender, mapTime, shiftForInserts } from './fun.util';
import { DIRECTOR_PROMPT, FilmFacts, Tone, applyTone, isTone, readDirector } from './tone.util';
import { clamp } from './reels.util';
import { probeFromStderr } from './trailer-reel.util';
import { CleanLevel, DEEP_FILTER, VOICE_POLISH, autoLevel, cleanFilter, deepFilterArgs, hasDeepFilter, pickLevel, rnnModel } from './voice-clean';
import { Upload, placeUpload } from './upload.util';
import {
  BrollKind, CAP_POSITIONS, CapPos, Silence, TalkFun, TALK_LAYOUTS, TALK_PROMPT, TALK_TRANSITIONS, TalkLayout, TalkPlan, TalkSegment, TalkTransition,
  CAPTION_BAND, analyseArgs, pauseFilter, buildPieces, cleanPlan, clipPieceArgs, finalArgs, joinList, joinListArgs, outroArgs, gifMoments, markRepeats, noiseFloor, parseLooseJson, parseSilences, splitGeometry, pieceArgs, piecesSeconds, snapToPauses,
  TalkWant, WANT_ALL, readWant, wantNote, wantsFun, gradeFilter, readGrade,
} from './talk-reel.util';
import { FUN_FROM_TEXT, appendAfter, missedSpeech, planFromPauses, planFromTranscript } from './backup-plan.util';
import { MOOD_IDS } from './fun.util';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const FFMPEG: string | null = (() => { try { return require('ffmpeg-static'); } catch { return null; } })();
const MAX_SECONDS = 180; // Instagram Reels can be 3 minutes
const SESSION_MS = 3 * 3600_000;
const VIDEO_EXT = ['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.3gp'];

/** thrown to skip every AI step ("Edit by hand") */
class ManualEdit extends Error {}

interface Session { dir: string; video: string; duration: number; silences: Silence[]; created: number; /** HDR phone video → converted to normal colours */ hdr?: boolean; /** what the director pass needs again when you change the tone */ ctx?: { plan: TalkPlan; raw: TalkFun[]; facts: FilmFacts[]; script: 'latin' | 'native'; gifs: number; clips?: number; want?: TalkWant } }


/** "Smart edit": your own talking video → transcript + plan (Gemini) → cut, cutaways, captions → Reel. */
@Injectable()
export class TalkService {
  private readonly logger = new Logger(TalkService.name);
  private sessions = new Map<string, Session>();
  private busy = 0;

  constructor(private readonly ai: OttAiService, private readonly reels: ReelsService, private readonly fun: FunService, private readonly filmTrailers: FilmTrailersService) {}

  private sweep() {
    const now = Date.now();
    for (const [k, s] of this.sessions) {
      if (now - s.created > SESSION_MS) { fs.rm(s.dir, { recursive: true, force: true }, () => null); this.sessions.delete(k); }
    }
  }

  private save(dir: string, file: Upload) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const p = path.join(dir, `talk${VIDEO_EXT.includes(ext) ? ext : '.mp4'}`);
    placeUpload(file, p); // a big phone video is moved, not copied
    return p;
  }

  /** on the graphics card when it can */
  private async ffmpeg(args: string[], timeoutMs: number, what: string) {
    const v = versions(FFMPEG!, args, timeoutMs);
    return firstThatWorks(v.list, undefined, a => this.ffmpegOnce(a, v.limit, what));
  }

  private ffmpegOnce(args: string[], timeoutMs: number, what: string) {
    return new Promise<string>((resolve, reject) => {
      const p = spawn(FFMPEG!, args, { windowsHide: true });
      let err = '';
      p.stderr.on('data', d => (err += d.toString()));
      const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new ServiceUnavailableException(`${what} took too long.`)); }, timeoutMs);
      p.on('error', e => { clearTimeout(timer); reject(e); });
      p.on('close', code => {
        clearTimeout(timer);
        if (code === 0) return resolve(err);
        this.logger.warn(`[Talk] ffmpeg failed (${what}): ${err.slice(-900)}`);
        reject(new ServiceUnavailableException(`${what} failed: ${err.split(/\r?\n/).filter(Boolean).pop() || code}`));
      });
    });
  }

  private async probe(file: string) {
    return new Promise<ReturnType<typeof probeFromStderr>>(resolve => {
      const p = spawn(FFMPEG!, ['-hide_banner', '-i', file], { windowsHide: true });
      let err = '';
      p.stderr.on('data', d => (err += d.toString()));
      p.on('close', () => resolve(probeFromStderr(err)));
      p.on('error', () => resolve({ duration: null, hasAudio: false, hasVideo: false }));
    });
  }

  /** Upload → pauses (ffmpeg) + transcript & plan (Gemini). Keeps the video for a few hours so Render doesn't re-upload it. */
  /**
   * The director pass: a second AI call (text only) that knows each film's genre + synopsis, reads the whole talk,
   * decides the Reel's tone and where reactions go — then the tone rules (code) keep only what fits, and GIFs are picked.
   */
  private async direct(plan: TalkPlan, raw: TalkFun[], facts: FilmFacts[], script: 'latin' | 'native', duration: number, gifs: number, force?: Tone, clips = 2, want: TalkWant = WANT_ALL) {
    let tone: Tone | null = force || null;
    let why = force ? 'chosen by you' : '';
    // every reaction part turned off → no moments at all, and the director AI isn't asked for any
    const ask = wantsFun(want);
    let moments = ask ? raw : [];
    let by = 'rules';
    if (!want.gifs) gifs = 0;
    if (!want.clips) clips = 0;
    if (ask) try {
      const { text, model } = await this.ai.generateParts([{ text: DIRECTOR_PROMPT({ films: facts, sentences: plan.sentences, language: plan.language, script, forceTone: force, note: wantNote(want) }) }], {
        json: true, maxTokens: 12000, temperature: 0.3, prefer: ['gemini-3.6-flash', 'gemini-3.7-flash', 'gemini-3.5-flash', 'gemini-3-flash-preview'], timeoutMs: 60000,
        accept: t => !!readDirector(parseLooseJson(t), duration),
      });
      const d = readDirector(parseLooseJson(text), duration)!;
      tone = force || d.tone;
      if (!force) why = d.why;
      if (d.moments.length) moments = d.moments;
      by = model;
    } catch (e) {
      this.logger.warn(`[Talk] director pass failed (${(e as Error).message.slice(0, 80)}) — using the tone rules only`);
    }
    if (!tone) {
      // no AI answer: judge by the film genres, else by what the first pass felt
      const g = facts.flatMap(f => f.genres).join(' ').toLowerCase();
      const count = (ms: string[]) => raw.filter(f => ms.includes(f.mood)).length;
      tone = /horror/.test(g) ? 'horror' : /thriller|mystery/.test(g) ? 'thriller' : /comedy/.test(g) && !/drama/.test(g) ? 'comedy' : /romance/.test(g) ? 'romantic'
        : /drama|history|war|crime|documentary/.test(g) ? 'serious' : count(['laugh', 'cringe', 'fail']) > raw.length / 2 ? 'comedy' : count(['hype', 'win']) > raw.length / 2 ? 'mass' : 'serious';
      why = g ? `from the film's genre (${facts.flatMap(f => f.genres).slice(0, 3).join(', ')})` : 'best guess';
    }
    const fun = applyTone(moments, tone);
    // YOUR sounds first (uploads, packs, sounds from your meme clips) for every moment that gets a sound —
    // the tone's built-in sound only when you have none for that mood
    const usedSounds = new Set<string>();
    for (const f of fun) {
      if (!want.sounds) { f.sound = ''; continue; } // sound effects turned off
      if (f.sound === '' && (f.strength || 1) < 2) continue; // the tone keeps this one quiet
      const own = this.fun.soundFor(f.mood, usedSounds);
      if (own) f.sound = own;
    }
    let picked = 0;
    if (gifs > 0 && fun.length) {
      const used = new Set<string>();
      for (const [n, i] of gifMoments(fun, gifs).entries()) {
        const id = await this.fun.gifFor(fun[i].mood, fun[i].gifQuery, used, n, fun[i].gifQueries).catch(() => null);
        if (id) { fun[i].gif = id; picked++; }
      }
    }
    // your meme clips (with their own sound) are cut in after the strongest moments — they make the Reel longer, so only a few
    let clipCount = 0;
    if (clips > 0 && fun.length) {
      const used = new Set<string>();
      const order = fun.map((f, i) => i).sort((a, b) => (fun[b].strength || 1) - (fun[a].strength || 1) || fun[a].at - fun[b].at);
      for (const i of order) {
        if (clipCount >= clips || (fun[i].strength || 1) < 2) break;
        if (fun.some(f => f.clip && Math.abs(f.at - fun[i].at) < 12)) continue; // spread out
        const id = this.fun.clipFor(fun[i].mood, used);
        if (id) { fun[i].clip = id; delete fun[i].gif; clipCount++; }
      }
    }
    return { fun, tone, why, by, gifs: picked, clips: clipCount };
  }

  /**
   * On-screen texts for the editor's "✨ Auto texts": short callouts of what you SAY (a film's name, a number, a strong
   * line) at the second you say it. AI first; without one, a title card where you first talk about each film.
   */
  async texts(body: { sentences?: unknown; films?: unknown; script?: unknown }) {
    const sentences = (Array.isArray(body?.sentences) ? body.sentences : []).slice(0, 200)
      .map((x: Record<string, unknown>) => ({ start: clamp(x?.start, 0, 36000, 0), end: clamp(x?.end, 0, 36000, 0), text: String(x?.text ?? '').slice(0, 300), film: Number.isInteger(x?.film) ? (x.film as number) : null }))
      .filter(x => x.end > x.start && x.text.trim());
    const films = (Array.isArray(body?.films) ? body.films : []).map(f => String(f).slice(0, 80)).slice(0, 20);
    const latin = body?.script !== 'native';
    const titleCards = () => {
      const seen = new Set<number>();
      return sentences.filter(x => x.film && films[x.film - 1] && !seen.has(x.film) && seen.add(x.film)).map(x => ({ at: x.start, dur: 2.2, text: `🎬 ${films[x.film! - 1]}` }));
    };
    if (!sentences.length) return { texts: [], by: 'none' };
    try {
      const { text, model } = await this.ai.generate(`A creator talks to camera for an Instagram Reel about films. What they say ([start–end seconds] text):
${sentences.map(x => `[${x.start.toFixed(1)}–${x.end.toFixed(1)}] ${x.text}`).join('\n')}
${films.length ? `Films: ${films.join(', ')}` : ''}

Pick 3 to 8 moments for a short ON-SCREEN TEXT callout (like a video editor adds): a film's name when it is first mentioned, a number / rating / year / box-office figure, a strong opinion line. Use ONLY what the creator actually says — never add facts.${latin ? ' Write Tamil words in English letters (Tanglish).' : ''}
Return ONLY JSON: {"texts": [{"at": 12.3, "dur": 2.0, "text": "max 5 words"}]}. "at" = when it is said. At least 3 s apart.`, { json: true, maxTokens: 2000, temperature: 0.3 });
      const j = parseLooseJson(text) as { texts?: Array<Record<string, unknown>> } | null;
      const end = sentences[sentences.length - 1].end;
      const out = (Array.isArray(j?.texts) ? j.texts : [])
        .map(x => ({ at: clamp(x?.at, 0, end, 0), dur: clamp(x?.dur, 1, 4, 2), text: String(x?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) }))
        .filter(x => x.text).slice(0, 10);
      if (out.length) return { texts: out, by: model };
    } catch { /* no AI right now → title cards */ }
    return { texts: titleCards(), by: 'no AI — film title cards' };
  }

  /** Change the tone of an analysed video (re-runs only the director pass — a few seconds). */
  async retone(token: string, tone: unknown) {
    const s = this.sessions.get(token);
    if (!s?.ctx) throw new GoneException('SESSION_GONE');
    const d = await this.direct(s.ctx.plan, s.ctx.raw, s.ctx.facts, s.ctx.script, s.duration, s.ctx.gifs, isTone(tone) ? tone : undefined, s.ctx.clips, s.ctx.want);
    this.logger.log(`[Talk] tone → ${d.tone} (${d.by}): ${d.fun.length} moments, ${d.gifs} GIFs`);
    return { fun: d.fun, tone: d.tone, toneWhy: d.why };
  }

  async analyze(video: Upload, opts: { films?: unknown; script?: unknown; clean?: unknown; fun?: unknown; gifs?: unknown; tone?: unknown; clips?: unknown; want?: unknown; manual?: unknown }) {
    if (!FFMPEG) throw new ServiceUnavailableException('ffmpeg is not installed (npm i ffmpeg-static in backend).');
    this.sweep();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talk-'));
    try {
      const file = this.save(dir, video);
      const info = await this.probe(file);
      if (!info.hasVideo || !info.duration) throw new BadRequestException('That file isn’t a video ffmpeg can read — try the MP4 / MOV straight from your phone.');
      if (!info.hasAudio) throw new BadRequestException('This video has no sound — the smart edit follows what you say.');
      if (info.duration > 1200) throw new BadRequestException('Keep the recording under 20 minutes (the Reel itself can be up to 3 minutes).');
      const mp3 = path.join(dir, 'voice.mp3');
      // Auto (default): measure the room first — a quiet recording only gets a light clean
      const measure = async () => noiseFloor(await this.ffmpeg(['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'astats=measure_perchannel=none:measure_overall=Noise_floor+RMS_level', '-f', 'null', '-'], 120000, 'Measuring the noise').catch(() => ''));
      const roomNoise = opts.clean === 'off' ? null : await measure();
      const cleanUsed: CleanLevel = opts.clean === 'auto' || opts.clean == null ? autoLevel(roomNoise) : pickLevel(opts.clean);
      // DeepFilterNet cleans the whole voice once (kept for the Reel); without it, the ffmpeg cleaner runs per piece
      const voice = await this.cleanVoice(dir, file, cleanUsed);
      const clean = voice ? '' : cleanFilter(cleanUsed, await rnnModel());
      const stderr = await this.ffmpeg(analyseArgs(voice || file, mp3, clean, await rnnModel()), Math.max(120000, info.duration * 3000), 'Reading the sound');
      const silences = parseSilences(stderr, info.duration);
      // how much background noise before / after cleaning (shown in the editor)
      let noise: { before: number; after: number } | null = null;
      const after = noiseFloor(stderr);
      if (after != null) {
        const before = clean || voice ? roomNoise : after;
        if (before != null) noise = { before, after };
      }
      const films = (Array.isArray(opts.films) ? opts.films : []).map(f => String(f).slice(0, 80)).slice(0, 20);
      const script = opts.script === 'native' ? 'native' : 'latin';
      /** what you ticked (captions, hook, stickers, sounds, GIFs, meme clips) — the AI is told to leave out the rest */
      const want = opts.manual === true ? readWant({ captions: false, hook: false, reactions: false, sounds: false, gifs: false, clips: false }) : readWant(opts.want);
      let plan: TalkPlan;
      let model: string;
      /** which way the plan was made: Gemini listened / the backup speech-to-text / no AI (cut at pauses) */
      let backup: 'none' | 'speech' | 'pauses' = 'none';
      try {
        // "Edit by hand": no AI at all — your recording cut at its pauses, you arrange everything on the timeline
        if (opts.manual === true) throw new ManualEdit();
        if (!process.env.GEMINI_API_KEY) throw new ServiceUnavailableException('no Gemini key');
        const g = await this.ai.generateParts(
          [{ text: TALK_PROMPT(films, script, want) }, { inline_data: { mime_type: 'audio/mp3', data: fs.readFileSync(mp3).toString('base64') } }],
          {
            json: true, maxTokens: 60000, temperature: 0.2, prefer: ['gemini-3.5-flash', 'gemini-3-flash-preview'], timeoutMs: 180000,
            // an answer without any sentences (or not JSON at all) → try the next model
            accept: t => { const j = parseLooseJson(t) as { sentences?: unknown[] } | null; return !!j && Array.isArray(j.sentences) && j.sentences.length > 0; },
          },
        );
        const raw = parseLooseJson(g.text);
        if (!raw) throw new ServiceUnavailableException('The AI answer couldn’t be read');
        plan = cleanPlan(raw, info.duration, films.length);
        model = g.model;
        if (!plan.sentences.length) throw new ServiceUnavailableException('no sentences in the AI answer');
        // the AI sometimes stops writing early (only the first part of the talk) — fill in what it left out
        const lost = missedSpeech(plan, silences, info.duration);
        if (lost > 3) {
          const fill = await this.backupPlan(mp3, films, script, info.duration, silences, plan.sentences[plan.sentences.length - 1].end, want);
          const added = appendAfter(plan, fill.plan, plan.sentences[plan.sentences.length - 1].end);
          this.logger.warn(`[Talk] ${model} left out ~${lost.toFixed(0)} s of talk at the end → ${added} sentence(s) added by ${fill.model}`);
          if (added) model = `${model} + ${fill.model}`;
        }
      } catch (e) {
        if (e instanceof ManualEdit) {
          plan = planFromPauses(silences, info.duration, films.length);
          model = 'by hand — cut at your pauses';
          backup = 'pauses';
        } else {
        // Gemini can't listen right now → the backups, so the smart edit keeps working
        this.logger.warn(`[Talk] Gemini couldn’t make the plan (${(e as Error).message}) — using the backup`);
        const b = await this.backupPlan(mp3, films, script, info.duration, silences, undefined, want);
        ({ plan, model, backup } = b);
        if (!plan.sentences.length) throw new BadRequestException('No speech was found in this video.');
        }
      }
      const aiDrops = plan.sentences.filter(s => !s.keep).length;
      // the app's own check for repeated lines / false starts — catches what the AI let through
      plan.sentences = markRepeats(snapToPauses(plan.sentences, silences));
      const drops = plan.sentences.filter(s => !s.keep).length;
      // whatever the AI still wrote for a part you turned off is left out
      if (!want.captions) plan.captions = [];
      if (!want.hook) plan.hook = '';
      // the director: tone of the Reel (from the films' genres + what you say) → reactions that fit it → GIFs
      const wantGifs = clamp(opts.gifs, 0, 12, 5);
      const facts = await this.filmTrailers.facts(films).catch(() => []);
      const rawFun = plan.fun;
      const wantClips = clamp(opts.clips, 0, 6, 2);
      const d = await this.direct(plan, rawFun, facts, script, info.duration, wantGifs, isTone(opts.tone) ? opts.tone : undefined, wantClips, want);
      plan.fun = d.fun;
      plan.tone = d.tone;
      plan.toneWhy = d.why;
      const gifs = d.gifs;
      const token = crypto.randomBytes(12).toString('hex');
      this.sessions.set(token, { dir, video: file, duration: info.duration, silences, created: Date.now(), hdr: !!info.hdr, ctx: { plan: { ...plan, fun: [] }, raw: rawFun, facts, script, gifs: wantGifs, clips: wantClips, want } });
      this.logger.log(`[Talk] analysed ${info.duration.toFixed(1)} s with ${model}: ${plan.sentences.length} sentences (${drops} to drop — ${aiDrops} by the AI, ${drops - aiDrops} by the app), ${plan.captions.length} captions, tone ${plan.tone} (${d.by}), ${plan.fun.length} moments (${gifs} GIFs, ${d.clips} clips), ${silences.length} pauses, noise ${noise ? `${noise.before} → ${noise.after} dB` : '?'}`);
      return { token, duration: info.duration, model, backup, cleanUsed, hdr: !!info.hdr, plan, silences, noise, drops: { ai: aiDrops, app: drops - aiDrops } };
    } catch (e) {
      fs.rm(dir, { recursive: true, force: true }, () => null);
      throw e;
    }
  }

  /**
   * The smart edit without Gemini: the backup speech-to-text (words + times, then the app finds films, captions and
   * retakes itself; a text AI adds reactions if one answers) — or, with no AI at all, parts cut at your pauses.
   */
  private async backupPlan(mp3: string, films: string[], script: 'latin' | 'native', duration: number, silences: ReturnType<typeof parseSilences>, fillFrom?: number, want: TalkWant = WANT_ALL): Promise<{ plan: TalkPlan; model: string; backup: 'speech' | 'pauses' }> {
    const tr = await this.ai.transcribe(fs.readFileSync(mp3), 'voice.mp3').catch(() => null);
    if (tr && tr.segments.length) {
      const plan = planFromTranscript(tr, films, duration);
      if (fillFrom != null) return { plan, model: tr.model, backup: 'speech' };
      // nothing to ask the text AI for (no reactions, no hook wanted) → skip it
      if (!wantsFun(want) && !want.hook) return { plan, model: `${tr.model} (backup)`, backup: 'speech' };
      try {
        const { text } = await this.ai.generate(FUN_FROM_TEXT(plan, films, script, MOOD_IDS, wantNote(want)), { json: true, maxTokens: 4000, temperature: 0.4 });
        const j = parseLooseJson(text) as { hook?: unknown; fun?: unknown } | null;
        plan.fun = cleanPlan({ sentences: [], captions: [], fun: j?.fun }, duration, films.length).fun;
        if (typeof j?.hook === 'string' && j.hook.trim()) plan.hook = j.hook.trim().slice(0, 60);
      } catch { /* no text AI either — no reactions, you can add them by hand */ }
      return { plan, model: `${tr.model} (backup)`, backup: 'speech' };
    }
    return { plan: planFromPauses(silences, duration, films.length), model: 'no AI — cut at your pauses', backup: 'pauses' };
  }

  /** Re-attach a video when the session is gone (backend restarted) — the browser sends it again. */
  private async session(token: string, video?: Upload): Promise<Session> {
    const s = this.sessions.get(token);
    if (s && fs.existsSync(s.video)) return s;
    if (!video) throw new GoneException('SESSION_GONE');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talk-'));
    const file = this.save(dir, video);
    const info = await this.probe(file);
    if (!info.hasVideo || !info.duration || !info.hasAudio) throw new BadRequestException('That video couldn’t be read.');
    const stderr = await this.ffmpeg(['-hide_banner', '-nostats', '-i', file, '-vn', '-af', pauseFilter(await rnnModel()), '-f', 'null', '-'], Math.max(120000, info.duration * 2000), 'Reading the sound');
    const ns: Session = { dir, video: file, duration: info.duration, silences: parseSilences(stderr, info.duration), created: Date.now(), hdr: !!info.hdr };
    this.sessions.set(token, ns);
    return ns;
  }

  /**
   * Your whole voice cleaned by DeepFilterNet (+ voice polish), made once per level and kept with the session.
   * null when it's off, DeepFilterNet isn't installed, or it fails (then the ffmpeg cleaner is used).
   */
  private async cleanVoice(dir: string, video: string, level: CleanLevel): Promise<string | null> {
    if (level === 'off' || !hasDeepFilter()) return null;
    const out = path.join(dir, `voice-${level}.wav`);
    if (fs.existsSync(out)) return out;
    const src = path.join(dir, 'voice-src.wav');
    const tmp = path.join(dir, `dfn-${level}`);
    try {
      if (!fs.existsSync(src)) await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', video, '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', src], 180000, 'Reading your voice');
      fs.mkdirSync(tmp, { recursive: true });
      await new Promise<void>((resolve, reject) => {
        const p = spawn(DEEP_FILTER, deepFilterArgs(level, src, tmp), { windowsHide: true });
        let err = '';
        p.stderr.on('data', d => (err += d.toString()));
        const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('timed out')); }, 600000);
        p.on('error', e => { clearTimeout(timer); reject(e); });
        p.on('close', code => { clearTimeout(timer); if (code === 0) resolve(); else reject(new Error(err.split(/\r?\n/).filter(Boolean).pop() || `exit ${code}`)); });
      });
      const cleaned = path.join(tmp, path.basename(src));
      if (!fs.existsSync(cleaned)) throw new Error('no output');
      await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', cleaned, '-af', VOICE_POLISH, '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', out], 180000, 'Polishing your voice');
      return out;
    } catch (e) {
      this.logger.warn(`[Talk] DeepFilterNet failed (${(e as Error).message}) — using the ffmpeg cleaner`);
      return null;
    } finally {
      fs.rm(tmp, { recursive: true, force: true }, () => null);
    }
  }

  /** 8 seconds of your voice, original or cleaned — to hear what "Clean my voice" does. */
  async cleanPreview(token: string, level: unknown, at: unknown): Promise<Buffer> {
    const s = this.sessions.get(token);
    if (!s || !fs.existsSync(s.video)) throw new GoneException('SESSION_GONE');
    const lvl = pickLevel(level, 'off');
    const voice = await this.cleanVoice(s.dir, s.video, lvl);
    const clean = voice ? '' : cleanFilter(lvl, await rnnModel());
    const out = path.join(s.dir, `preview-${crypto.randomBytes(4).toString('hex')}.mp3`);
    try {
      await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(clamp(at, 0, Math.max(0, s.duration - 2), 0)), '-t', '8', '-i', voice || s.video, '-vn',
        '-af', `${clean ? `${clean},` : ''}loudnorm=I=-16:TP=-1.5:LRA=11`, '-ac', '2', '-b:a', '160k', out], 60000, 'Preparing the preview');
      return fs.readFileSync(out);
    } finally {
      fs.rm(out, { force: true }, () => null);
    }
  }

  async render(input: {
    video?: Upload;
    slides: Buffer[];
    trailer?: Upload | null;
    /** film-title PNGs for the split-screen divider, referenced by segments[].label */
    labels?: Buffer[];
    captions: Buffer[];
    hook?: Buffer | null;
    outro?: Buffer | null;
    /** text-pop PNGs (reaction words), referenced by index from options.fun */
    pops?: Buffer[];
    options: Record<string, unknown>;
  }): Promise<{ mp4: Buffer; seconds: number; credit: string | null }> {
    if (!FFMPEG) throw new ServiceUnavailableException('ffmpeg is not installed (npm i ffmpeg-static in backend).');
    if (this.busy >= 1) throw new ServiceUnavailableException('A smart-edit Reel is already being made — try again in a moment.');
    const o = input.options || {};
    const s = await this.session(String(o.token || ''), input.video);
    const segments: TalkSegment[] = (Array.isArray(o.segments) ? o.segments : [])
      .map((x: Record<string, unknown>) => ({
        start: clamp(x?.start, 0, s.duration, 0),
        end: clamp(x?.end, 0, s.duration, 0),
        broll: (['none', 'slide', 'trailer'].includes(x?.broll as string) ? x.broll : 'none') as BrollKind,
        slide: Number.isInteger(x?.slide) ? (x.slide as number) : undefined,
        trailerAt: x?.trailerAt == null ? undefined : clamp(x.trailerAt, 0, 36000, 0),
        trailerId: typeof x?.trailerId === 'string' ? x.trailerId : undefined,
        layout: TALK_LAYOUTS.includes(x?.layout as TalkLayout) ? (x.layout as TalkLayout) : undefined,
        label: Number.isInteger(x?.label) ? (x.label as number) : undefined,
      }))
      .filter(x => x.end > x.start + 0.2)
      .sort((a, b) => a.start - b.start);
    if (!segments.length) throw new BadRequestException('Keep at least one sentence.');
    const tighten = o.tighten !== false;
    const pieces = buildPieces(segments, s.silences, tighten);
    const outroSeconds = input.outro ? 2.5 : 0;
    let total = piecesSeconds(pieces) + outroSeconds;
    if (total > MAX_SECONDS) throw new BadRequestException(`That’s ${Math.round(total)} s — Reels posted from here can be up to ${MAX_SECONDS} s. Untick some sentences.`);
    const transition: TalkTransition = TALK_TRANSITIONS.includes(o.transition as TalkTransition) ? (o.transition as TalkTransition) : 'zoom';
    const capTimes = (Array.isArray(o.captions) ? o.captions : []) as Array<{ start?: unknown; end?: unknown }>;
    const capH = clamp(o.capH, 80, 600, 260);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talkr-'));
    this.busy++;
    try {
      const slideFiles = input.slides.map((b, i) => { const p = path.join(dir, `slide${i}.jpg`); fs.writeFileSync(p, b); return p; });
      let trailerFile: string | undefined;
      let trailerHasAudio = false;
      if (input.trailer) {
        const ext = path.extname(input.trailer.originalname || '').toLowerCase();
        trailerFile = path.join(dir, `trailer${VIDEO_EXT.includes(ext) ? ext : '.mp4'}`);
        placeUpload(input.trailer, trailerFile);
        const ti = await this.probe(trailerFile);
        if (!ti.hasVideo) throw new BadRequestException('The trailer file couldn’t be read.');
        trailerHasAudio = ti.hasAudio;
      }
      const caps = input.captions.map((b, i) => {
        const file = path.join(dir, `cap${i}.png`);
        fs.writeFileSync(file, b);
        return { file, start: clamp(capTimes[i]?.start, 0, s.duration, 0), end: clamp(capTimes[i]?.end, 0, s.duration, 0), h: capH };
      }).filter(c => c.end > c.start);
      const mirror = o.mirror === true || o.mirror === 'true';
      /** the Colour panel: brightness, contrast, filters… on your video (and the film pictures when asked) */
      const grade = gradeFilter(readGrade(o.grade));
      const gradeFilm = o.gradeFilms === true;
      const level = pickLevel(o.clean);
      const voiceFile = await this.cleanVoice(s.dir, s.video, level) || undefined;
      const clean = voiceFile ? '' : cleanFilter(level, await rnnModel());
      // layout of the cutaways (each sentence can override it) + split-screen look
      const layout: TalkLayout = TALK_LAYOUTS.includes(o.layout as TalkLayout) ? (o.layout as TalkLayout) : 'pip';
      const accent = typeof o.accent === 'string' && /^#[0-9a-f]{6}$/i.test(o.accent) ? o.accent : '#FACC15';
      const look = {
        filmOnTop: o.filmOnTop !== false, ratio: clamp(o.ratio, 0.4, 0.6, 0.5), face: clamp(o.face, 0, 1, 0.35), accent,
        capPos: (CAP_POSITIONS.includes(o.capPos as CapPos) ? o.capPos : 'auto') as CapPos,
      };
      // captions in their own band between the film and you (split screen) — they cover neither picture
      const band = caps.length && look.capPos === 'auto' ? CAPTION_BAND : 0;
      const labelH = clamp(o.labelH, 40, 300, 110);
      const labelFiles = (input.labels || []).map((b, i) => { const p = path.join(dir, `label${i}.png`); fs.writeFileSync(p, b); return p; });
      const files: string[] = [];
      for (let i = 0; i < pieces.length; i++) {
        const pc = pieces[i];
        const seg = segments[pc.seg];
        const ft = seg.broll === 'trailer' && seg.trailerId ? this.filmTrailers.get(seg.trailerId) : null;
        const out = path.join(dir, `p${String(i).padStart(3, '0')}.mp4`);
        // a trailer cutaway continues through the segment's pieces
        const segOffset = pieces.filter((q, j) => j < i && q.seg === pc.seg).reduce((a, q) => a + (q.end - q.start), 0);
        await this.ffmpeg(pieceArgs({
          talk: s.video, hdr: s.hdr, piece: pc, index: i, broll: seg.broll,
          slideFile: seg.broll === 'slide' && seg.slide != null ? slideFiles[seg.slide] : undefined,
          // the film's own trailer when you added one per film, else the single trailer file
          trailerFile: seg.broll === 'trailer' ? (ft ? ft.file : trailerFile) : undefined,
          trailerAt: (seg.trailerAt ?? 0) + segOffset, trailerHasAudio: ft ? ft.hasAudio : trailerHasAudio,
          trailerVolume: clamp(o.trailerVolume, 0, 1, 0.12), transition, captions: caps, mirror, clean, voiceFile,
          layout: seg.layout ?? layout, ...look, band, grade, gradeFilm,
          label: seg.label != null && labelFiles[seg.label] ? { file: labelFiles[seg.label], h: labelH } : undefined,
        }, out), 180000, `Cutting piece ${i + 1}`);
        files.push(out);
      }
      let hook: string | undefined;
      if (input.hook) { hook = path.join(dir, 'hook.png'); fs.writeFileSync(hook, input.hook); }
      let outro: string | undefined;
      if (input.outro) { outro = path.join(dir, 'outro.jpg'); fs.writeFileSync(outro, input.outro); }
      let music: string | undefined;
      let credit: string | null = null;
      if (typeof o.trackId === 'string' && o.trackId) {
        music = await this.reels.trackFile(o.trackId);
        credit = this.reels.tracks().find(t => t.id === o.trackId)?.credit || null;
      }
      // funny moments: times in your recording → times in the cut Reel
      const fun: FunRender[] = [];
      const credits = new Set<string>();
      const effects = (Array.isArray(o.fun) ? o.fun : []).slice(0, 60) as Array<Record<string, unknown>>;
      let skipped = 0;
      /** meme clips cut in after a piece: [piece index, clip file, length] */
      const inserts: Array<{ pi: number; file: string; secs: number }> = [];
      // where each piece sits in the finished Reel (for GIF inserts that take over the film half)
      const outAt: number[] = [];
      pieces.reduce((acc, p, i) => { outAt[i] = acc; return acc + (p.end - p.start); }, 0);
      const geo = splitGeometry(look.ratio, band, look.filmOnTop);
      for (const [i, x] of effects.entries()) {
        if (x?.type === 'clip' && typeof x?.id === 'string') {
          // a meme clip with its own sound: cut in full screen right after the sentence it reacts to (you pause, it plays)
          const t = clamp(x?.at, 0, s.duration, 0);
          const pi = pieces.findIndex(p => t <= p.end);
          const r = await this.fun.forRender(x.id);
          if (pi < 0 || !r || r.item.kind !== 'clip' || !(await this.fun.usable(x.id, 'video'))) { skipped++; continue; }
          if (inserts.some(q => q.pi === pi)) continue; // one clip per gap
          inserts.push({ pi, file: r.path, secs: Math.min(12, r.item.secs || 4) });
          if (r.item.credit) credits.add(r.item.credit);
          continue;
        }
        if (x?.type === 'gif' && typeof x?.id === 'string') {
          // a reaction GIF as its own picture: the film half while a film is on screen (split), else a quick full-screen insert
          const t = clamp(x?.at, 0, s.duration, 0);
          let pi = pieces.findIndex(p => t <= p.end);
          if (pi < 0) continue;
          const r = await this.fun.forRender(x.id);
          if (!r || r.item.kind !== 'sticker' || !(await this.fun.usable(x.id, 'video'))) { skipped++; continue; }
          if (r.item.source === 'giphy') credits.add('GIFs via GIPHY');
          if (r.item.credit) credits.add(r.item.credit);
          const pc = pieces[pi];
          const seg = segments[pc.seg];
          const len = pc.end - pc.start;
          let at = outAt[pi] + Math.max(0, t - pc.start);
          let dur = clamp(x?.dur, 0.8, 4, 1.8);
          const inSplit = seg.broll !== 'none' && (seg.layout ?? layout) === 'split';
          const half = x?.mode !== 'full' && inSplit && len >= 1;
          if (half) {
            // stays inside this piece, so it never hangs over a different layout
            dur = Math.min(dur, len);
            at = Math.min(at, outAt[pi] + len - dur);
            fun.push({ kind: 'panel', file: r.path, at, dur, x: 0, y: geo.filmY, w: 1080, h: geo.filmH, video: r.video });
          } else {
            dur = Math.min(dur, Math.max(0.8, total - outroSeconds - at));
            if (at > total - outroSeconds - 0.8) continue;
            fun.push({ kind: 'panel', file: r.path, at, dur, x: 0, y: 0, w: 1080, h: 1920, video: r.video });
          }
          pi = -1;
          continue;
        }
        const at = mapTime(clamp(x?.at, 0, s.duration, 0), pieces);
        if (at == null || at > total - outroSeconds - 0.2) continue;
        // never runs over onto the end slide
        const dur = Math.min(clamp(x?.dur, 0.5, 6, 1.8), Math.max(0.5, total - outroSeconds - at));
        let place = { x: clamp(x?.x, 0.1, 0.9, 0.5), y: clamp(x?.y, 0.08, 0.92, 0.3), size: clamp(x?.size, 120, 900, 380) };
        // "auto" placement keeps reactions off your face: emoji in a top corner, the reaction word at chest height;
        // while a film is on screen (split) the emoji sits in the film's corner and the word is left out
        const role = x?.role === 'emoji' || x?.role === 'word' ? x.role : null;
        if (role) {
          const t = clamp(x?.at, 0, s.duration, 0);
          const pc = pieces.find(p => t <= p.end);
          const seg = pc ? segments[pc.seg] : undefined;
          const inSplit = !!seg && seg.broll !== 'none' && (seg.layout ?? layout) === 'split';
          if (role === 'word' && inSplit) continue;
          place = role === 'emoji'
            ? { x: x?.side === 'right' ? 0.82 : 0.18, y: inSplit ? (geo.filmY + 170) / 1920 : 0.17, size: 280 }
            : { x: 0.5, y: 0.62, size: 600 };
        }
        if (x?.type === 'pop' && Number.isInteger(x?.pop) && (input.pops?.[x.pop as number]?.length || 0) > 200) {
          const file = path.join(dir, `pop${i}.png`);
          fs.writeFileSync(file, input.pops![x.pop as number]);
          fun.push({ kind: 'sticker', file, at, dur, ...place, video: false });
        } else if ((x?.type === 'sticker' || x?.type === 'sound') && typeof x?.id === 'string') {
          const r = await this.fun.forRender(x.id);
          if (!r || r.item.kind !== x.type) continue;
          // one broken file must not break the whole Reel
          if (!(await this.fun.usable(x.id, x.type === 'sound' ? 'audio' : 'video'))) { skipped++; continue; }
          if (r.item.source === 'noto') credits.add('Animated emoji by Google (Noto, CC BY 4.0)');
          if (r.item.credit) credits.add(r.item.credit);
          if (x.type === 'sticker') fun.push({ kind: 'sticker', file: r.path, at, dur, ...place, video: r.video });
          else fun.push({ kind: 'sound', file: r.path, at, volume: clamp(x?.volume, 0, 2, 0.8) });
        }
      }

      // meme clips become pieces of their own between yours; everything after them moves later
      if (inserts.length) {
        inserts.sort((a, b) => a.pi - b.pi);
        const shifted: Array<{ t: number; dur: number }> = [];
        for (const [k, q] of [...inserts].reverse().entries()) {
          const cp = path.join(dir, `clip${k}.mp4`);
          await this.ffmpeg(clipPieceArgs(q.file, q.secs, cp), 120000, 'Cutting in a meme clip');
          files.splice(q.pi + 1, 0, cp);
          shifted.push({ t: outAt[q.pi] + (pieces[q.pi].end - pieces[q.pi].start), dur: q.secs });
        }
        fun.splice(0, fun.length, ...shiftForInserts(fun, shifted));
        total += inserts.reduce((a, q) => a + q.secs, 0);
        if (total > MAX_SECONDS) throw new BadRequestException(`With the meme clips that’s ${Math.round(total)} s — Reels posted from here can be up to ${MAX_SECONDS} s. Remove a clip or untick some sentences.`);
      }

      // pieces (+ the end slide as one more piece) are stitched by plain copying, then effects go on that one file
      if (outro) {
        const op = path.join(dir, 'outro.mp4');
        await this.ffmpeg(outroArgs(outro, outroSeconds, op), 120000, 'Making the end slide');
        files.push(op);
      }
      const joined = path.join(dir, 'joined.mp4');
      const list = path.join(dir, 'pieces.txt');
      fs.writeFileSync(list, joinList(files));
      await this.ffmpeg(joinListArgs(list, joined), 180000, 'Stitching the pieces');
      const out = path.join(dir, 'talk-reel.mp4');
      await this.ffmpeg(finalArgs({
        pieces: [joined], outroSeconds: 0, hook, hookSeconds: clamp(o.hookSeconds, 1, 8, 3), music,
        musicStart: clamp(o.audioStart, 0, 600, 0), musicVolume: clamp(o.musicVolume, 0, 0.6, 0.12), total, fun,
        progress: o.progress === true ? accent : undefined, duck: o.duck !== false, quality: o.quality === 'max' ? 'max' : 'high',
      }, out), Math.max(240000, total * (o.quality === 'max' ? 14000 : 8000)), 'Joining the Reel');
      const mp4 = fs.readFileSync(out);
      this.logger.log(`[Talk] smart edit: ${segments.length} sentence(s) → ${pieces.length} piece(s), ${segments.filter(x => x.broll !== 'none').length} cutaway(s), ${caps.length} captions, ${fun.length} effect(s), ${inserts.length} meme clip(s)${skipped ? ` (${skipped} unreadable skipped)` : ''}, ${total.toFixed(1)} s, ${(mp4.length / 1e6).toFixed(1)} MB`);
      return { mp4, seconds: total, credit: [credit, ...credits].filter(Boolean).join(' · ') || null };
    } finally {
      this.busy--;
      fs.rm(dir, { recursive: true, force: true }, () => null);
    }
  }
}
