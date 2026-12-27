import { BadRequestException, HttpException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { spawn } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { AutoStyle, TrailerAnalysis, analysisArgs, parseAnalysis, pickClips } from './auto-cut.util';
import { sizeOf } from './shape.util';
import { Bars, isClarity, parseBars } from './multi-trailer.util';
import { Fx, playLen, readFx, transitionDef } from './pro-core';
import { FxFiles, changesPicture, changesSound, changesTime, pieceArgs, readJoin, timeSteps } from './pro-ffmpeg';
import { lutFile } from './lut.util';
import { CardMotion, Join, JoinStyle, Seg, finaleJoins, freezeArgs, isJoinStyle, joinArgs, multiSeconds, planJoins, segArgs, soundBeds, stillClips, stillsArgs } from './multi-trailer.util';
import { ReelsService } from './reels.service';
import { OttAiService } from '../ott/ott-ai.service';
import { parseBingImages } from '../ott/ott-media.service';
import { CHECK_PROMPT, FilmInfo, MATCH_PROMPT, aboutFilm, dedupeHashes, dhash, pictureNeeds, publicImageUrl, readChecks, readPicks, webQueries } from './stills.util';
import { EFFECTS, Effect, clamp, effectFilter } from './reels.util';
import { probeFromStderr } from './trailer-reel.util';
import { HOOK_PROMPT, STORY_PROMPT, readHookCtx, readHookFilms, readHooks, readStory } from './hooks.util';
import { CAPTION_LANGUAGES, CAPTION_PROMPT, mergeCaption, readLines, splitCaption } from './caption.util';
import { Upload, placeUpload } from './upload.util';
import { layerArgs, passes, pictureExt, placeLayers, readLayers, seqFrames, type ReadyLayer } from './layers.util';
import { filmFromFile } from './media.util';
import { Make, Stop, firstThatWorks, fpsOf, inParallel, sideBySide, versions } from './encode.util';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const FFMPEG: string | null = (() => { try { return require('ffmpeg-static'); } catch { return null; } })();
const KEEP_MS = 6 * 3600_000;
/** a face path for a clip ([file seconds, 0–1]) → seconds into the clip */
const readFollow = (v: unknown, start: number): Array<[number, number]> | undefined => {
  const p = (Array.isArray(v) ? v : []).slice(0, 400).filter((x): x is [number, number] => Array.isArray(x) && Number.isFinite(x[0]) && Number.isFinite(x[1])).map(([t, x]): [number, number] => [Math.max(0, t - start), Math.min(1, Math.max(0, x))]);
  return p.length ? p : undefined;
};
/** a Reel up to 90 s; a wide video (YouTube) up to 5 minutes */
const mostSeconds = (s: { w: number; h: number }) => (s.w > s.h ? 300 : 90);
/** trailers you add and your own videos stay here until you remove them (never in git) */
const SAVED = path.join(process.cwd(), 'data', 'library', 'trailers');
/** pieces copied for one Reel (from a cut, from the phone) are cleared after this long */
const COPY_MS = 30 * 24 * 3600_000;
/** a file the timeline points at */
export interface MediaFile { path: string; name: string; duration: number; hasAudio: boolean; size?: { w: number; h: number }; bars?: Bars | null; credit?: string }
export type ResolveMedia = (ref: string) => Promise<MediaFile | null>;
const VIDEO_EXT = ['.mp4', '.mov', '.m4v', '.webm', '.mkv'];

interface Stored { id: string; dir: string; file: string; name: string; duration: number; hasAudio: boolean; analysis: TrailerAnalysis; created: number; /** made from film stills: how many, seconds each */ stills?: { n: number; len: number }; /** the film's checked pictures (for matching to your talk) */ pool?: PoolPic[]; film?: string; /** the picture inside its black bars (letterbox), if it has them */ bars?: Bars | null; /** its size (pixels) */ size?: { w: number; h: number };
  /** saved: 'trailer' of a film, 'mine' = your own video (or a piece copied from a cut / the phone) */ keep?: 'trailer' | 'mine'; /** the shots picked from it */ clips?: Array<{ start: number; end: number }>; /** where a copy came from (added twice = the same one) */ origin?: string; credit?: string; license?: string; /** a copy browsers can play */ preview?: string }
interface PoolPic { file: string; desc: string; mood: string; web: boolean }
const WEB_UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', 'Accept-Language': 'en-IN,en;q=0.9' };
const STILL_SECONDS = 2.4;
export interface CutOptions { count: number; length: number; style: AutoStyle; /** also look for pictures on the web (checked by the AI); default on */ web?: boolean }

/**
 * Trailers you give for the films of a post (one per film — your file or a Drive / Dropbox / press-kit link; never
 * YouTube). Each is read once (shot changes, loudness, black frames) so its best shots can be picked instantly, and kept
 * for a few hours so the "trailer of each film" Reel and the smart edit can both use it.
 */
@Injectable()
export class FilmTrailersService {
  private readonly logger = new Logger(FilmTrailersService.name);
  private store = new Map<string, Stored>();
  private busy = 0;
  /** the Reel being made waits for this one before it */
  private turn: Promise<void> = Promise.resolve();
  private readonly waiting = new Set<Stop>();
  private now: { step: string; done: number; total: number } | null = null;

  constructor(private readonly reels: ReelsService, private readonly ai: OttAiService) {
    fs.mkdirSync(SAVED, { recursive: true });
    for (const id of fs.readdirSync(SAVED)) {
      const dir = path.join(SAVED, id);
      try {
        const m = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')) as Stored;
        const s = { ...m, id, dir, file: path.join(dir, path.basename(m.file)) };
        if (fs.existsSync(s.file)) this.store.set(id, s);
      } catch { if (/^[a-f0-9]{20}$/.test(id)) fs.rmSync(dir, { recursive: true, force: true }); /* half-added when the app stopped */ }
    }
  }

  private save(s: Stored) { if (s.keep) fs.writeFileSync(path.join(s.dir, 'meta.json'), JSON.stringify({ ...s, dir: undefined, file: path.basename(s.file) })); }

  /** Everything saved, newest first. */
  saved() { this.sweep(); return [...this.store.values()].filter(s => s.keep).sort((a, b) => b.created - a.created); }

  /** Your shots, its film or its name. */
  update(id: string, b: { clips?: unknown; film?: unknown; name?: unknown }) {
    const s = this.store.get(id);
    if (!s) throw new NotFoundException('TRAILER_GONE');
    if (Array.isArray(b.clips)) s.clips = (b.clips as Array<{ start?: unknown; end?: unknown }>).slice(0, 40).map(c => ({ start: clamp(c?.start, 0, s.duration, 0), end: clamp(c?.end, 0, s.duration, 0) })).filter(c => c.end - c.start >= 0.2);
    if (typeof b.film === 'string') s.film = b.film.trim().slice(0, 120) || undefined;
    if (typeof b.name === 'string' && b.name.trim()) s.name = b.name.trim().slice(0, 120);
    this.save(s);
    return this.summary(s);
  }

  remove(id: string) {
    const s = this.store.get(id);
    if (!s?.keep) throw new NotFoundException('That video isn’t saved here any more.');
    this.store.delete(id);
    fs.rmSync(s.dir, { recursive: true, force: true });
    return { deleted: true };
  }

  private summary(s: Stored) {
    return { id: s.id, name: s.name, film: s.film, keep: s.keep, duration: s.duration, hasAudio: s.hasAudio, clips: s.clips || [], bars: s.bars && s.size ? { ...s.bars, srcW: s.size.w, srcH: s.size.h } : null, credit: s.credit, license: s.license };
  }

  /** Your own video for the timeline (webcam, phone, this computer, a finished cut): kept as it is, not cut. */
  async addMine(file: Upload, o: { name?: string; film?: string; origin?: string; credit?: string; license?: string } = {}) {
    if (!FFMPEG) throw new ServiceUnavailableException('ffmpeg is not installed (npm i ffmpeg-static in backend).');
    const before = o.origin ? [...this.store.values()].find(s => s.origin === o.origin) : undefined;
    if (before) { before.created = Date.now(); this.save(before); if (file.path) fs.rm(file.path, { force: true }, () => null); return this.summary(before); }
    const id = crypto.randomBytes(10).toString('hex');
    const dir = path.join(SAVED, id);
    fs.mkdirSync(dir, { recursive: true });
    try {
      const ext = path.extname(file.originalname || '').toLowerCase() || path.extname(file.path || '').toLowerCase();
      let dest = path.join(dir, `video${VIDEO_EXT.includes(ext) ? ext : '.mp4'}`);
      placeUpload(file, dest);
      let info = await this.probe(dest);
      if (!info.hasVideo) throw new BadRequestException('That isn’t a video ffmpeg can read — try an MP4.');
      if (!info.duration) {
        // a browser recording carries no length: written once more, properly
        const fixed = path.join(dir, 'recorded.mp4');
        await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-fflags', '+genpts', '-i', dest, '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', fixed], 900000, 'Reading the recording');
        fs.rmSync(dest, { force: true });
        dest = fixed;
        info = await this.probe(dest);
      }
      if (!info.duration) throw new BadRequestException('That video’s length couldn’t be read.');
      const s: Stored = { id, dir, file: dest, name: (o.name || file.originalname || 'My video').replace(/\.(mp4|mov|m4v|webm|mkv)$/i, '').slice(0, 120), film: o.film, duration: info.duration, hasAudio: info.hasAudio, analysis: { cuts: [], black: [], loudness: [] }, created: Date.now(), keep: 'mine', clips: [{ start: 0, end: info.duration }], size: info.size, origin: o.origin, credit: o.credit, license: o.license };
      await this.playable(s);
      this.store.set(id, s);
      this.save(s);
      return this.summary(s);
    } catch (e) { fs.rm(dir, { recursive: true, force: true }, () => null); throw e; }
  }

  /** Browsers can't play MKV / AVI: those get a small copy to look at (the Reel is still made from the original). */
  private async playable(s: Stored) {
    if (['.mp4', '.mov', '.m4v', '.webm'].includes(path.extname(s.file).toLowerCase())) return;
    await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', s.file, '-map', '0:v:0', '-map', '0:a:0?', '-vf', "scale='min(854,iw)':-2,format=yuv420p", '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '27', '-c:a', 'aac', '-ac', '2', '-movflags', '+faststart', path.join(s.dir, 'preview.mp4')], Math.max(300000, s.duration * 4000), 'Making a copy to watch');
    s.preview = 'preview.mp4';
  }

  /** What the browser plays. */
  watch(id: string) { const s = this.get(id); return s ? (s.preview ? path.join(s.dir, s.preview) : s.file) : null; }

  private sweep() {
    const now = Date.now();
    for (const [k, s] of this.store) if (now - s.created > (s.keep === 'trailer' ? Infinity : s.keep ? (s.origin && !s.origin.startsWith('clean:') ? COPY_MS : Infinity) : KEEP_MS)) { fs.rm(s.dir, { recursive: true, force: true }, () => null); this.store.delete(k); }
  }

  /** `cwd` = the work folder: colour tables are found there, and a very long filter goes into a file (Windows allows 32 000 letters) */
  /** `make`: the Reel's size, frame rate and stop button — the command then runs on the graphics card when it can */
  private async ffmpeg(list: string[], timeoutMs: number, what: string, cwd?: string, make?: Make) {
    if (!make) return this.ffmpegOnce(list, timeoutMs, what, cwd);
    const v = versions(FFMPEG!, list, timeoutMs, make);
    return firstThatWorks(v.list, make.stop, a => this.ffmpegOnce(a, v.limit, what, cwd, make.stop));
  }

  private ffmpegOnce(list: string[], timeoutMs: number, what: string, cwd?: string, stop?: Stop) {
    const args = [...list];
    const at = args.indexOf('-filter_complex');
    if (cwd && at >= 0 && args[at + 1].length > 4000) {
      const name = `graph-${Math.random().toString(36).slice(2, 9)}.txt`;
      fs.writeFileSync(path.join(cwd, name), args[at + 1]);
      args.splice(at, 2, '-filter_complex_script', name);
    }
    return new Promise<string>((resolve, reject) => {
      if (stop?.stopped) { reject(new ServiceUnavailableException('Stopped.')); return; }
      const p = spawn(FFMPEG!, args, { windowsHide: true, cwd });
      const off = stop?.add(() => p.kill('SIGKILL'));
      p.on('close', () => off?.());
      const err: string[] = [];
      p.stderr.on('data', d => err.push(d.toString()));
      const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new ServiceUnavailableException(`${what} took too long.`)); }, timeoutMs);
      p.on('error', e => { clearTimeout(timer); reject(e); });
      p.on('close', code => {
        clearTimeout(timer);
        const out = err.join('');
        if (code === 0) return resolve(out);
        if (stop?.stopped) return reject(new ServiceUnavailableException('Stopped.'));
        this.logger.warn(`[Trailers] ffmpeg failed (${what}): ${out.slice(-700)}`);
        const lines = out.split(/\r?\n/).filter(Boolean);
        const why = [...lines].reverse().find(l => !/^(Error while |Conversion failed|Error (re)?initializing filters|Failed to inject frame)/i.test(l.trim()) && /(do not match|invalid|error|failed|not found|unable|cannot|too big|no such)/i.test(l)) || lines.pop() || String(code);
        reject(new ServiceUnavailableException(`${what} failed: ${why.replace(/^\[[^\]]+\]\s*/, '')}`));
      });
    });
  }

  /** Black bars (letterbox): ffmpeg looks at ~20 s from the middle of the trailer. Never fails the upload. */
  private async findBars(file: string, duration: number, size?: { w: number; h: number }): Promise<Bars | null> {
    if (!size) return null;
    try {
      const from = Math.max(0, duration * 0.25);
      const err = await this.ffmpeg(['-hide_banner', '-ss', from.toFixed(1), '-t', Math.min(20, Math.max(4, duration * 0.5)).toFixed(1), '-i', file, '-vf', 'fps=2,cropdetect=limit=24:round=2:reset=0', '-an', '-f', 'null', '-'], 60000, 'Looking for black bars');
      return parseBars(err, size);
    } catch { return null; }
  }

  private probe(file: string) {
    return new Promise<ReturnType<typeof probeFromStderr>>(resolve => {
      const p = spawn(FFMPEG!, ['-hide_banner', '-i', file], { windowsHide: true });
      let err = '';
      p.stderr.on('data', d => (err += d.toString()));
      p.on('close', () => resolve(probeFromStderr(err)));
      p.on('error', () => resolve({ duration: null, hasAudio: false, hasVideo: false }));
    });
  }

  private cut(s: Stored, o: CutOptions) {
    if (s.stills) return stillClips(s.stills.n, s.stills.len, o.count, o.length);
    return pickClips(s.analysis, s.duration, { count: o.count, length: o.length, style: o.style, skipStart: Math.min(4, s.duration * 0.05), skipEnd: Math.min(6, s.duration * 0.08) });
  }

  static cutOptions(raw: Record<string, unknown> | undefined): CutOptions {
    const o = raw || {};
    return {
      count: clamp(o.count, 1, 10, 3),
      length: clamp(o.length, 1, 10, 2.5),
      style: (['action', 'story'].includes(o.style as string) ? o.style : 'balanced') as AutoStyle,
      web: o.web !== false && o.web !== 'false',
    };
  }

  /** Add a trailer (file upload or link) → read it → its best shots. */
  async add(input: { file?: Upload; url?: string; /** the film it belongs to (else read from the file's name) */ film?: string; origin?: string; credit?: string; license?: string }, opts: CutOptions) {
    if (!FFMPEG) throw new ServiceUnavailableException('ffmpeg is not installed (npm i ffmpeg-static in backend).');
    this.sweep();
    const id = crypto.randomBytes(10).toString('hex');
    const dir = path.join(SAVED, id);
    fs.mkdirSync(dir, { recursive: true });
    try {
      let file: string;
      let name: string;
      if (input.file) {
        const ext = path.extname(input.file.originalname || '').toLowerCase();
        file = path.join(dir, `trailer${VIDEO_EXT.includes(ext) ? ext : '.mp4'}`);
        placeUpload(input.file, file);
        name = input.file.originalname || 'trailer.mp4';
      } else if (input.url) {
        const got = await this.reels.fetchLink(input.url); // refuses YouTube / social / private addresses
        file = path.join(dir, `trailer${path.extname(got.path) || '.mp4'}`);
        fs.copyFileSync(got.path, file);
        got.cleanup();
        name = got.name;
      } else throw new BadRequestException('Choose a trailer file or paste a link.');
      // the same file added again (another post, another day): the saved one is used
      const size = fs.statSync(file).size;
      const twin = [...this.store.values()].find(t => t.keep === 'trailer' && t.name === name && fs.existsSync(t.file) && fs.statSync(t.file).size === size);
      if (twin) {
        fs.rm(dir, { recursive: true, force: true }, () => null);
        if (input.film?.trim()) twin.film = input.film.trim().slice(0, 120);
        twin.clips = this.cut(twin, opts);
        this.save(twin);
        return this.summary(twin);
      }
      const info = await this.probe(file);
      if (!info.hasVideo || !info.duration) throw new BadRequestException('That isn’t a video ffmpeg can read — try an MP4.');
      if (info.duration > 20 * 60) throw new BadRequestException('That’s longer than 20 minutes — use the trailer, not the film.');
      this.busy++;
      let stderr: string;
      try { stderr = await this.ffmpeg(analysisArgs(file, info.hasAudio), Math.max(120000, info.duration * 3000), 'Reading the trailer'); } finally { this.busy--; }
      const s: Stored = { id, dir, file, name, film: input.film?.trim().slice(0, 120) || filmFromFile(name), duration: info.duration, hasAudio: info.hasAudio, analysis: parseAnalysis(stderr), created: Date.now(), keep: 'trailer', origin: input.origin, credit: input.credit, license: input.license };
      s.bars = await this.findBars(file, info.duration, info.size);
      s.size = info.size;
      await this.playable(s);
      const clips = this.cut(s, opts);
      s.clips = clips;
      this.store.set(s.id, s);
      this.save(s);
      this.logger.log(`[Trailers] ${name}: ${info.duration.toFixed(0)} s, ${s.analysis.cuts.length} shot changes → ${clips.length} shots`);
      return { id: s.id, name, duration: info.duration, hasAudio: info.hasAudio, clips, bars: s.bars && info.size ? { ...s.bars, srcW: info.size.w, srcH: info.size.h } : null };
    } catch (e) {
      fs.rm(dir, { recursive: true, force: true }, () => null);
      throw e;
    }
  }

  /**
   * No trailer file? Official stills of the film (TMDB backdrops) become a moving clip — slow zooms / pans, cuts between
   * them — that is then used exactly like a trailer (split screen, shots per film, smart-edit cutaways).
   */
  async addStills(q: { title?: unknown; year?: unknown }, opts: CutOptions) {
    if (!FFMPEG) throw new ServiceUnavailableException('ffmpeg is not installed (npm i ffmpeg-static in backend).');
    const key = process.env.TMDB_API_KEY;
    if (!key) throw new ServiceUnavailableException('TMDB_API_KEY is missing in backend/.env');
    const raw = String(q.title || '').trim();
    if (!raw) throw new BadRequestException('Which film?');
    const year = /\((\d{4})\)\s*$/.exec(raw)?.[1] || (/^\d{4}$/.test(String(q.year || '')) ? String(q.year) : '');
    const title = raw.replace(/\s*\(\d{4}\)\s*$/, '').replace(/\s*[-–:]\s*Season\s+\d+.*$/i, '').trim();
    this.sweep();
    // the connection to TMDB drops now and then (ECONNRESET) — try up to 3 times
    const again = async (url: string, ms: number) => {
      for (let k = 0; ; k++) {
        try { return await fetch(url, { signal: AbortSignal.timeout(ms) }); } catch (e) {
          if (k >= 2) throw new ServiceUnavailableException('TMDB couldn’t be reached — check the internet connection and try again.');
          await new Promise(res => setTimeout(res, 700 * (k + 1)));
        }
      }
    };
    const get = async (u: string) => {
      const r = await again(`https://api.themoviedb.org/3/${u}${u.includes('?') ? '&' : '?'}api_key=${key}`, 15000);
      if (!r.ok) throw new ServiceUnavailableException(`TMDB answered ${r.status}`);
      return r.json() as Promise<any>;
    };
    // the film (or series) with that name — with the year first when we know it
    const tries: Array<[string, string]> = year ? [['movie', year], ['tv', year], ['movie', ''], ['tv', '']] : [['movie', ''], ['tv', '']];
    let hit: { kind: string; id: number; name: string } | null = null;
    for (const [kind, y] of tries) {
      const found = await get(`search/${kind}?query=${encodeURIComponent(title)}${y ? `&${kind === 'tv' ? 'first_air_date_year' : 'year'}=${y}` : ''}`);
      const r = found.results?.[0];
      if (r?.id) { hit = { kind, id: r.id, name: r.title || r.name || title }; break; }
    }
    if (!hit) throw new NotFoundException(`TMDB doesn’t know “${title}”.`);
    const [imgs, credits, details] = await Promise.all([
      get(`${hit.kind}/${hit.id}/images?include_image_language=null,en,ta,te,hi,ml,kn`),
      get(`${hit.kind}/${hit.id}/${hit.kind === 'tv' ? 'aggregate_credits' : 'credits'}`).catch(() => null),
      get(`${hit.kind}/${hit.id}`).catch(() => null),
    ]);
    const film: FilmInfo = {
      title: hit.name,
      year: String(details?.release_date || details?.first_air_date || '').slice(0, 4) || year || undefined,
      cast: ((credits?.cast || []) as Array<{ name?: string }>).slice(0, 6).map(c => c.name || '').filter(Boolean),
      overview: String(details?.overview || '').slice(0, 300) || undefined,
    };
    const backdrops = ((imgs.backdrops || []) as Array<{ file_path?: string; width?: number; aspect_ratio?: number; vote_average?: number; iso_639_1?: string | null }>)
      .filter(b => b.file_path && (b.width || 0) >= 1000 && (b.aspect_ratio || 0) > 1.5)
      // text-free stills first, then the best rated
      .sort((a, b) => Number(!!a.iso_639_1) - Number(!!b.iso_639_1) || (b.vote_average || 0) - (a.vote_average || 0))
      .slice(0, 24);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fst-'));
    try {
      // 1. candidates: the film's official stills, then pictures from the web (checked below — the web mixes up films)
      const cands: Array<{ url: string; web: boolean }> = backdrops.map(b => ({ url: `https://image.tmdb.org/t/p/w1280${b.file_path}`, web: false }));
      const useWeb = opts.web !== false;
      if (useWeb) {
        for (const w of await this.webPictures(film).catch(() => [])) {
          if (cands.length >= backdrops.length + 20) break;
          if (publicImageUrl(w) && !cands.some(c => c.url === w)) cands.push({ url: w, web: true });
        }
      }
      // 2. download + normalise (≤1280 wide JPEG + a small copy for the AI) + fingerprint, a few at a time
      const got: Array<{ file: string; small: string; web: boolean; hash: bigint }> = [];
      const one = async (c: { url: string; web: boolean }, i: number) => {
        const buf = await this.fetchPicture(c.url, c.web ? 12000 : 30000);
        if (!buf) return;
        const raw = path.join(dir, `raw${i}`);
        fs.writeFileSync(raw, buf);
        const file = path.join(dir, `pic${String(i).padStart(2, '0')}.jpg`);
        const small = path.join(dir, `pic${String(i).padStart(2, '0')}.s.jpg`);
        const r = await this.run(['-hide_banner', '-y', '-i', raw, '-frames:v', '1', '-vf', "scale='min(1280,iw)':-2", '-q:v', '3', file,
          '-frames:v', '1', '-vf', 'scale=384:-2', '-q:v', '6', small,
          '-frames:v', '1', '-vf', 'scale=9:8,format=gray', '-f', 'rawvideo', 'pipe:1'], 30000).catch(() => null);
        fs.rmSync(raw, { force: true });
        const dim = r && /Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(r.err);
        const w = dim ? Number(dim[1]) : 0, h = dim ? Number(dim[2]) : 1;
        // film stills are wide pictures; skip posters, small thumbnails and odd crops from the web
        if (!r || !dim || !fs.existsSync(file) || r.out.length < 72 || (c.web && (w < 640 || w / h < 1.3 || w / h > 2.6))) {
          fs.rmSync(file, { force: true });
          fs.rmSync(small, { force: true });
          return;
        }
        got[i] = { file, small, web: c.web, hash: dhash(r.out) };
      };
      for (let k = 0; k < cands.length; k += 6) await Promise.all(cands.slice(k, k + 6).map((c, j) => one(c, k + j)));
      let pics = got.filter(Boolean);
      // 3. no look-alikes (same still uploaded again, with text, re-cropped …) — official ones come first so they win
      pics = dedupeHashes(pics.map(p => p.hash)).map(k => pics[k]);
      // 4. the AI: is each web picture really from THIS film? + what each picture shows (so it can be matched to your words)
      const official = pics.filter(p => !p.web).length;
      let pool: PoolPic[] = pics.filter(p => !p.web).map(p => ({ file: p.file, desc: '', mood: '', web: false }));
      if (process.env.GEMINI_API_KEY && pics.length) {
        try {
          const parts: Array<Record<string, unknown>> = [{ text: CHECK_PROMPT(film, official, pics.length) }];
          pics.forEach((p, k) => parts.push({ text: `Picture ${k + 1}:` }, { inline_data: { mime_type: 'image/jpeg', data: fs.readFileSync(p.small).toString('base64') } }));
          const { text } = await this.ai.generateParts(parts, {
            json: true, maxTokens: 8000, temperature: 0.1, prefer: ['gemini-3.6-flash', 'gemini-3.7-flash', 'gemini-3.5-flash'], timeoutMs: 120000,
            accept: t => { try { return readChecks(JSON.parse(t.replace(/^```(?:json)?\s*|\s*```$/g, '')), pics.length).some(x => x.desc); } catch { return false; } },
          });
          const checks = readChecks(JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')), pics.length);
          // why pictures were dropped (shows in the log — helps when a film ends up with few pictures)
          const why = { notFilm: 0, text: 0, repeat: 0 };
          pics.forEach((p, k) => { const c = checks[k]; if (c.same >= 0) why.repeat++; else if (p.web && !c.ok) why.notFilm++; else if (c.text) why.text++; });
          this.logger.log(`[Trailers] picture check for “${hit.name}”: dropped ${why.notFilm} not this film (web), ${why.text} with big text / logos, ${why.repeat} repeats`);
          // a repeat of an earlier picture the AI spotted (cropped / recoloured / in a collage) is dropped too
          const keep = pics.map((p, k) => ({ p, c: checks[k] })).filter(({ p, c }) => c.same < 0 && (p.web ? c.ok && !c.text : !c.text));
          // never fewer official stills than before because of the AI being strict about text
          const enough = keep.filter(x => !x.p.web).length >= Math.min(2, official) ? keep : pics.map((p, k) => ({ p, c: checks[k] })).filter(x => !x.p.web && x.c.same < 0);
          pool = enough.map(({ p, c }) => ({ file: p.file, desc: c.desc, mood: c.mood, web: p.web }));
        } catch (e) {
          // no AI answer → official stills only (web pictures are never used unchecked)
          this.logger.warn(`[Trailers] picture check failed for “${hit.name}”: ${(e as Error).message}`);
        }
      }
      // only the kept pictures stay on disk
      for (const p of got.filter(Boolean)) {
        fs.rmSync(p.small, { force: true });
        if (!pool.some(q => q.file === p.file)) fs.rmSync(p.file, { force: true });
      }
      if (pool.length < 2) throw new NotFoundException(`No usable pictures found for “${hit.name}” — add a trailer file or use its slide.`);
      // a first version (up to 12 different pictures) — the smart edit makes its own one matched to what you say
      const first = pool.slice(0, 12);
      const file = path.join(dir, 'stills.mp4');
      this.busy++;
      try { await this.ffmpeg(stillsArgs(first.map(p => p.file), STILL_SECONDS, file), 240000, 'Making the film visuals'); } finally { this.busy--; }
      const duration = first.length * STILL_SECONDS;
      const web = pool.filter(p => p.web).length;
      const s: Stored = {
        id: crypto.randomBytes(10).toString('hex'), dir, file, name: `${hit.name} — ${pool.length} pictures`, duration, hasAudio: false,
        analysis: { cuts: [], black: [], loudness: [] }, created: Date.now(), stills: { n: first.length, len: STILL_SECONDS }, pool, film: hit.name,
      };
      this.store.set(s.id, s);
      this.logger.log(`[Trailers] pictures for “${hit.name}” (${hit.kind} ${hit.id}): ${cands.length} found → ${pics.length} different → ${pool.length} kept (${web} from the web)`);
      return { id: s.id, name: s.name, duration, hasAudio: false, clips: this.cut(s, opts), stills: true, pictures: pool.length, web };
    } catch (e) {
      fs.rm(dir, { recursive: true, force: true }, () => null);
      throw e;
    }
  }

  /**
   * The smart edit: each sentence you say about this film gets its own pictures from the film's pool, chosen by the AI to
   * fit what you say — no picture twice while there are unused ones. Returns a new clip + where each sentence starts in it.
   */
  async matchStills(id: string, body: { sentences?: unknown; tone?: unknown }) {
    const s = this.store.get(id);
    if (!s?.pool?.length || !fs.existsSync(s.dir)) throw new NotFoundException('TRAILER_GONE');
    const pool = s.pool;
    const sents = (Array.isArray(body?.sentences) ? body.sentences : []).slice(0, 40)
      .map((x: Record<string, unknown>) => ({ text: String(x?.text || '').slice(0, 300), secs: clamp(x?.secs, 0.3, 60, 3) }));
    if (!sents.length) throw new BadRequestException('No sentences about this film.');
    const need = pictureNeeds(sents.map(x => x.secs), pool.length);
    let picks = readPicks(null, need, pool.length);
    let matched = false;
    if (process.env.GEMINI_API_KEY && pool.some(p => p.desc)) {
      try {
        const { text } = await this.ai.generateParts([{ text: MATCH_PROMPT(s.film || s.name, pool, sents.map((x, i) => ({ text: x.text, need: need[i] })), typeof body.tone === 'string' ? body.tone.slice(0, 40) : undefined) }], {
          json: true, maxTokens: 3000, temperature: 0.2, prefer: ['gemini-3.6-flash', 'gemini-3.5-flash'], timeoutMs: 60000,
          accept: t => { try { JSON.parse(t.replace(/^```(?:json)?\s*|\s*```$/g, '')); return true; } catch { return false; } },
        });
        picks = readPicks(JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')), need, pool.length);
        matched = true;
      } catch (e) {
        this.logger.warn(`[Trailers] matching pictures failed: ${(e as Error).message} — using them in order`);
      }
    }
    // each sentence's pictures share its time; the last one has a little spare so a slightly longer cut never runs short
    const files: string[] = [];
    const lens: number[] = [];
    const at: number[] = [];
    let t = 0;
    picks.forEach((g, i) => {
      at.push(Math.round((t + 0.04) * 100) / 100);
      const per = sents[i].secs / Math.max(1, g.length);
      g.forEach((k, j) => { const l = per + (j === g.length - 1 ? 0.6 : 0); files.push(pool[k].file); lens.push(l); t += l; });
    });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fsm-'));
    try {
      const file = path.join(dir, 'matched.mp4');
      this.busy++;
      try { await this.ffmpeg(stillsArgs(files, lens, file), 300000, 'Making the film pictures'); } finally { this.busy--; }
      const m: Stored = {
        id: crypto.randomBytes(10).toString('hex'), dir, file, name: `${s.film || s.name} — matched to your talk`, duration: t, hasAudio: false,
        analysis: { cuts: [], black: [], loudness: [] }, created: Date.now(), stills: { n: files.length, len: t / files.length },
        // same pictures behind it, so making the Reel again (other sentences) can match again
        pool, film: s.film,
      };
      this.store.set(m.id, m);
      this.logger.log(`[Trailers] ${m.name}: ${sents.length} sentences, ${files.length} pictures (${new Set(files).size} different)${matched ? '' : ' — not AI-matched'}`);
      return { id: m.id, name: m.name, duration: t, at, matched, pictures: picks.map(g => g.map(k => pool[k].desc || 'still')) };
    } catch (e) {
      fs.rm(dir, { recursive: true, force: true }, () => null);
      throw e;
    }
  }

  /** Picture addresses from a web image search (Bing — the same search as the Web tab of the photo picker). */
  private async webPictures(film: FilmInfo): Promise<string[]> {
    // the search engine ignores symbols ("[REC]" → "REC 2007" → other 2007 films), so: the title in quotes + the lead
    // actor, and a second search for stills; then only results whose page is about this film (its title in the page name)
    const q = webQueries(film);
    const out: string[] = [];
    for (const query of q) {
      const res = await fetch(`https://www.bing.com/images/search?q=${encodeURIComponent(query)}&qft=+filterui:aspect-wide+filterui:imagesize-large&form=IRFLTR&first=1`, { headers: WEB_UA, signal: AbortSignal.timeout(15000) }).catch(() => null);
      if (!res?.ok) continue;
      for (const i of parseBingImages(await res.text(), 40)) if (aboutFilm(i.label || '', film.title) && !out.includes(i.url)) out.push(i.url);
    }
    return out;
  }

  /** One picture (≤ 8 MB, must really be an image). */
  private async fetchPicture(url: string, ms: number): Promise<Buffer | null> {
    try {
      const r = await fetch(url, { headers: WEB_UA, signal: AbortSignal.timeout(ms), redirect: 'follow' });
      if (!r.ok || !/^image\//i.test(r.headers.get('content-type') || '') || !publicImageUrl(r.url || url)) return null;
      const b = Buffer.from(await r.arrayBuffer());
      return b.length > 2000 && b.length < 8 * 1024 * 1024 ? b : null;
    } catch {
      return null;
    }
  }

  /** ffmpeg with stdout kept (for the fingerprints). */
  private run(args: string[], timeoutMs: number) {
    return new Promise<{ out: Buffer; err: string }>((resolve, reject) => {
      const p = spawn(FFMPEG!, args, { windowsHide: true });
      const out: Buffer[] = [];
      let err = '';
      p.stdout.on('data', d => out.push(d));
      p.stderr.on('data', d => (err += d.toString()));
      const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('timeout')); }, timeoutMs);
      p.on('error', e => { clearTimeout(timer); reject(e); });
      p.on('close', code => { clearTimeout(timer); if (code === 0) resolve({ out: Buffer.concat(out), err }); else reject(new Error(err.split(/\r?\n/).filter(Boolean).pop() || String(code))); });
    });
  }

  /** Genre, tagline and a short synopsis of each film (TMDB) — so the editing AI knows what kind of film it is. */
  /** Facts for each title ("Leo (2023)"), or for an exact TMDB film ({ title, tmdbId, tmdbKind }); a language picks between same-name films. */
  async facts(titles: Array<string | { title: string; tmdbId?: number; tmdbKind?: 'movie' | 'tv'; language?: string }>): Promise<Array<{ title: string; year?: string; genres: string[]; tagline?: string; overview?: string }>> {
    const key = process.env.TMDB_API_KEY;
    if (!key) return [];
    const get = async (u: string) => {
      for (let k = 0; ; k++) {
        try {
          const r = await fetch(`https://api.themoviedb.org/3/${u}${u.includes('?') ? '&' : '?'}api_key=${key}`, { signal: AbortSignal.timeout(12000) });
          return r.ok ? ((await r.json()) as any) : null;
        } catch { if (k >= 1) return null; }
      }
    };
    const out: Array<{ title: string; year?: string; genres: string[]; tagline?: string; overview?: string }> = [];
    for (const item of titles.slice(0, 8)) {
      const raw = typeof item === 'string' ? item : item.title;
      const ref = typeof item === 'string' ? null : item;
      const year = /\((\d{4})\)\s*$/.exec(raw)?.[1];
      const title = raw.replace(/\s*\(\d{4}\)\s*$/, '').trim();
      let d: any = ref?.tmdbId ? await get(`${ref.tmdbKind === 'tv' ? 'tv' : 'movie'}/${ref.tmdbId}`) : null;
      for (const kind of d ? [] : ['movie', 'tv']) {
        const found = await get(`search/${kind}?query=${encodeURIComponent(title)}${year ? `&${kind === 'tv' ? 'first_air_date_year' : 'year'}=${year}` : ''}`);
        const hits: any[] = found?.results || [];
        // same-name films: prefer the one in the post's language (Vijay's Leo is Tamil, the animated Leo is English)
        const id = (ref?.language && hits.find(h => h.original_language === ref.language)?.id) || hits[0]?.id;
        if (id) { d = await get(`${kind}/${id}`); if (d) break; }
      }
      if (d) out.push({ title: d.title || d.name || title, year: String(d.release_date || d.first_air_date || '').slice(0, 4) || undefined, genres: (d.genres || []).map((g: any) => g.name).filter(Boolean), tagline: d.tagline || undefined, overview: String(d.overview || '').slice(0, 260) || undefined });
      else out.push({ title, genres: [] });
    }
    return out;
  }

  /**
   * Cover hooks + ending lines for a Reel. Each film's genre and official tagline (how its makers sell it) come from
   * TMDB when the post doesn't have them. `ai: false` → only those facts (the app writes its own lines from them);
   * when the AI is down the facts still come back, with `hooks: []`.
   */
  /** The films of a Reel, with genre / official tagline / story filled in from TMDB when missing (same film only). */
  private async filmFacts(body: Record<string, unknown>) {
    const films = readHookFilms(body?.films);
    if (!films.length) throw new BadRequestException('Which film is the Reel about?');
    const missing = films.filter(f => !f.genres || !f.tagline || !f.overview);
    if (missing.length) {
      const found = await this.facts(missing.map(f => ({ title: f.year ? `${f.title} (${f.year})` : f.title, tmdbId: f.tmdbId, tmdbKind: f.tmdbKind, language: f.language }))).catch(() => []);
      // only the same film: TMDB's first search hit can be another film (a typo, a garbled accent) — its tagline must not go on the cover
      const norm = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
      missing.forEach((f, i) => {
        const x = found[i];
        if (!x || !norm(x.title) || norm(x.title) !== norm(f.title)) return;
        if (!f.genres && x.genres.length) f.genres = x.genres.join(', ');
        if (!f.tagline && x.tagline) f.tagline = x.tagline;
        if (!f.overview && x.overview) f.overview = x.overview;
        if (!f.year && x.year) f.year = x.year;
      });
    }
    return films;
  }

  /**
   * Story slides for a Reel (plot, highlights, why watch, who it's for, what you'll feel). `ai: false` → only the
   * films' facts (the app writes its own slides from them); when the AI is down the facts still come back, `story: []`.
   */
  async story(body: Record<string, unknown>) {
    const films = await this.filmFacts(body);
    if (body?.ai === false) return { films, story: [], ai: false };
    const clean = (t: string) => t.replace(/^```(?:json)?\s*|\s*```$/g, '');
    try {
      const { text, model } = await this.ai.generateParts([{ text: STORY_PROMPT(films) }], {
        json: true, maxTokens: 600 + films.length * 450, temperature: 0.8, timeoutMs: 45000,
        accept: t => { try { return readStory(JSON.parse(clean(t)), films.length).some(f => f.story || f.why); } catch { return false; } },
      });
      return { films, story: readStory(JSON.parse(clean(text)), films.length), ai: true, model };
    } catch (e) {
      this.logger.warn(`[Reels] story slides: AI unavailable (${(e as Error).message}) — the app's own slides are used`);
      return { films, story: [], ai: false, message: 'AI is busy right now — showing the app’s own slides.' };
    }
  }

  /**
   * The Reel's caption in another language / tone: only its word lines are rewritten (facts and hashtags stay as they
   * are). AI busy → the caption comes back unchanged with a message (the app's own phrases still work, no AI).
   */
  async caption(body: Record<string, unknown>) {
    const caption = typeof body?.caption === 'string' ? body.caption.slice(0, 4000) : '';
    const language = typeof body?.language === 'string' && body.language in CAPTION_LANGUAGES ? body.language : 'en';
    const tone = typeof body?.tone === 'string' ? body.tone.slice(0, 20) : 'friendly';
    const films = (Array.isArray(body?.films) ? body.films : []).filter((x): x is string => typeof x === 'string').slice(0, 10).map(x => x.slice(0, 120));
    const parts = splitCaption(caption);
    const words = parts.filter(p => p.kind === 'words').map(p => p.text.trim());
    if (!words.length) return { caption, ai: false, message: 'This caption has only facts and hashtags — nothing to rewrite.' };
    const clean = (t: string) => t.replace(/^```(?:json)?\s*|\s*```$/g, '');
    try {
      const { text, model } = await this.ai.generateParts([{ text: CAPTION_PROMPT(words, language, tone, films) }], {
        json: true, maxTokens: 400 + words.length * 120, temperature: 0.7, timeoutMs: 40000,
        accept: t => { try { return !!readLines(JSON.parse(clean(t)), words.length); } catch { return false; } },
      });
      const lines = readLines(JSON.parse(clean(text)), words.length);
      if (!lines) throw new Error('the AI changed the number of lines');
      return { caption: mergeCaption(parts, lines), ai: true, model, kept: parts.filter(p => p.kind === 'fact').length };
    } catch (e) {
      this.logger.warn(`[Reels] caption: AI unavailable (${(e as Error).message})`);
      return { caption, ai: false, message: 'AI is busy right now — the caption is unchanged. Try again, or use the app’s own phrases.' };
    }
  }

  async hooks(body: Record<string, unknown>) {
    const films = await this.filmFacts(body);
    if (body?.ai === false) return { films, hooks: [], endings: [], ai: false };
    try {
      const { text, model } = await this.ai.generateParts([{ text: HOOK_PROMPT(films, readHookCtx(body?.context)) }], {
        json: true, maxTokens: 1500, temperature: 0.9, timeoutMs: 40000,
        accept: t => { try { return readHooks(JSON.parse(t.replace(/^```(?:json)?\s*|\s*```$/g, ''))).hooks.length > 0; } catch { return false; } },
      });
      return { films, ...readHooks(JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''))), ai: true, model };
    } catch (e) {
      this.logger.warn(`[Reels] hook lines: AI unavailable (${(e as Error).message}) — the app's own lines are used`);
      return { films, hooks: [], endings: [], ai: false, message: 'AI is busy right now — showing the app’s own lines.' };
    }
  }

  /** Pick the shots again with other settings (instant — the trailer was already read). */
  recut(id: string, opts: CutOptions) {
    const s = this.store.get(id);
    if (!s) throw new NotFoundException('TRAILER_GONE');
    s.clips = this.cut(s, opts);
    this.save(s);
    return { id, clips: s.clips };
  }

  /** For the smart edit / previews. */
  get(id: string) {
    const s = this.store.get(id);
    return s && fs.existsSync(s.file) ? s : null;
  }

  /** The Reel: per film (in order) an optional title card (its slide) + its shots, joined with the chosen transitions. */
  async render(input: { cards: Buffer[]; outro?: Buffer | null; options: Record<string, unknown>; /** your music file */ audio?: { buffer: Buffer; name: string } | null; /** title & handle over the shots (PNG) */ overlay?: Buffer | null; /** pictures of texts laid over the Reel */ pics?: Buffer[]; /** finds the files the timeline points at */ media?: ResolveMedia; /** a stop button of its own (the render queue) */ stop?: Stop }): Promise<{ mp4: Buffer; seconds: number; credit: string | null; coverAt: number | null; plainCuts?: boolean }> {
    if (!FFMPEG) throw new ServiceUnavailableException('ffmpeg is not installed.');
    // one Reel at a time (they use the whole computer): the next waits its turn
    const turn = this.turn;
    let free!: () => void;
    this.turn = new Promise<void>(ok => (free = ok));
    const stop = input.stop || new Stop();
    this.waiting.add(stop);
    try {
      await turn;
      if (stop.stopped) throw new ServiceUnavailableException('Stopped.');
      return await this.renderNow(input, stop);
    } catch (e) {
      if (e instanceof HttpException) throw e;
      this.logger.error(`Reel failed: ${(e as Error).stack || e}`);
      const code = (e as NodeJS.ErrnoException).code;
      throw new ServiceUnavailableException(code === 'ENOSPC' ? 'This computer’s disk is full: free some space, then try again. Your timeline is safe.'
        : ['EPERM', 'EBUSY', 'EACCES'].includes(code || '') ? 'Windows was holding on to a file the Reel needs. Try again in a moment; your timeline is safe.'
        : `The video couldn’t be finished: ${(e as Error).message.slice(0, 200)}. Your timeline is safe.`);
    } finally { this.waiting.delete(stop); free(); }
  }

  /** a music library track's file (for its sound wave) */
  trackFile(id: string) { return this.reels.trackFile(id); }

  /** Stop every Reel being made or waiting (the Reel maker's Stop button). */
  stopAll() { const n = this.waiting.size; this.waiting.forEach(s => s.stop()); return { stopped: n }; }
  /** what's being made right now, for the Reel maker's progress line */
  progress() { return this.now; }

  /** An uploaded picture on disk; a film-title effect as numbered pictures, one per frame (the same one again = a link, no copy). */
  private layerPicture(l: ReadyLayer, b: Buffer, dir: string, name: string) {
    const frames = seqFrames(l.seq, b.length);
    if (!frames) {
      const one = l.seq ? b.subarray(0, l.seq[0][0]) : b;
      l.seq = undefined;
      l.file = path.join(dir, `${name}.${pictureExt(one)}`);
      fs.writeFileSync(l.file, one);
      return;
    }
    const ext = pictureExt(b), own = path.join(dir, name);
    fs.mkdirSync(own);
    const file = (i: number) => path.join(own, `${String(i).padStart(5, '0')}.${ext}`);
    // the last one stays a little longer, so nothing ends a frame early
    [...frames, ...Array(8).fill(frames[frames.length - 1]) as typeof frames].forEach((f, i, all) => {
      const same = i && all[i - 1] === f;
      if (same) { try { fs.linkSync(file(i - 1), file(i)); return; } catch { /* no links on this disk: written again */ } }
      fs.writeFileSync(file(i), b.subarray(f[0], f[1]));
    });
    l.file = path.join(own, `%05d.${ext}`);
  }
  private async renderNow(input: Parameters<FilmTrailersService['render']>[0], stop: Stop): Promise<{ mp4: Buffer; seconds: number; credit: string | null; coverAt: number | null; plainCuts?: boolean }> {
    const o = input.options || {};
    // a style preset (smooth / punchy / …) or any of the slide Reel's transitions (fade, slideleft, mixed, none…)
    const style: JoinStyle = isJoinStyle(o.transition) ? o.transition : isJoinStyle(o.style) ? o.style : 'smooth';
    const effect = EFFECTS.includes(o.effect as Effect) ? effectFilter(o.effect as Effect) : null;
    const motionOn = o.motion !== false;
    const motionStyle = ['in', 'out', 'pan', 'alt'].includes(o.motionStyle as string) ? (o.motionStyle as string) : 'in';
    const cardMotion = (n: number): CardMotion => (!motionOn ? 'none' : motionStyle === 'alt' ? (n % 2 ? 'out' : 'in') : (motionStyle as CardMotion));
    const framing = o.framing === 'fill' ? 'fill' : 'fit';
    /** the video's shape (9:16 Reel unless you chose another) */
    const size = sizeOf(o.shape);
    const make: Make = { size, fps: fpsOf(o.fps), stop };
    const cardSeconds = clamp(o.cardSeconds, 1, 15, 1.6);
    const audio = ['trailer', 'music', 'mix', 'none'].includes(o.audio as string) ? (o.audio as string) : 'trailer';
    const trailerVolume = audio === 'music' || audio === 'none' ? 0 : clamp(o.trailerVolume, 0, 1.5, audio === 'mix' ? 0.5 : 0.8);
    const films = (Array.isArray(o.films) ? o.films : []).slice(0, 12) as Array<Record<string, unknown>>;
    const segs: Array<Seg & { buf?: Buffer; /** a video you placed yourself: its own volume, whatever the trailers do */ own?: number; /** the music gets quieter under it */ duck?: boolean; /** no music at all under it (it has its own) */ hush?: boolean; /** its colour, effects, speed, movement and sound */ fx?: Fx | null; /** what the timeline put after it */ after?: Join; end?: number }> = [];
    const credits = new Set<string>();
    const find = async (ref: unknown) => {
      const m = typeof ref === 'string' && input.media ? await input.media(ref) : null;
      if (!m) throw new BadRequestException('A video on the timeline is gone (deleted, or its cut expired) — remove it or add it again.');
      if (m.credit) credits.add(m.credit);
      return m;
    }; // cards carry their picture until it's written to disk
    /** a film's shots — all of them, or only some (by index: one film's shots spread between several slides) */
    const shotsOf = (f: Record<string, unknown>, fi: number, only?: number[]) => {
      const s = typeof f?.trailerId === 'string' ? this.store.get(f.trailerId) : undefined;
      const clips = (Array.isArray(f?.clips) ? f.clips : []) as Array<{ start?: unknown; end?: unknown; size?: unknown; speed?: unknown; cutIn?: unknown; freeze?: unknown }>;
      if (!s) return;
      for (const [k, c] of clips.slice(0, 12).entries()) {
        if (only && !only.includes(k)) continue;
        const start = clamp(c?.start, 0, s.duration, 0);
        const end = clamp(c?.end, 0, s.duration, 0);
        // a shot can have its own size ('fill', or a zoom: 'fit' = 1, '1.6' …)
        const own = c?.size === 'fill' ? 'fill' : c?.size === 'fit' ? 1 : Number(c?.size) >= 1 ? clamp(c?.size, 1, 3, 1) : undefined;
        if (end - start < 0.4) continue;
        // the finale: slow motion, a hard cut in (build-up), a freeze frame after it
        const speed = Number(c?.speed) > 0 && Number(c?.speed) < 1 ? clamp(c?.speed, 0.5, 1, 1) : undefined;
        segs.push({ kind: 'clip', file: s.file, start, len: Math.min(10, end - start), hasAudio: s.hasAudio, film: fi, size: own, speed, cutIn: c?.cutIn === true, bars: s.bars, stills: !!s.stills, src: s.size });
        if (c?.freeze === true) segs.push({ kind: 'card', file: '', len: 1.4, film: fi, freezeOf: segs.length - 1 });
      }
    };
    // "sequence": the post's slides in your order, each film's shots where you want them (post slides + trailers,
    // or slides only); without it: each film's slide (optional) + its shots, as before
    const sequence = (Array.isArray(o.sequence) ? o.sequence : []).slice(0, 300) as Array<Record<string, unknown>>;
    if (sequence.length) {
      for (const x of sequence) {
        const before = segs.length;
        const fx = readFx(x?.fx);
        if (Number.isInteger(x?.card) && input.cards[x.card as number]) segs.push({ kind: 'card', file: '', len: clamp(x.secs, 0.01, 15, cardSeconds), film: -1, buf: input.cards[x.card as number], finale: x.finale === true });
        else if (typeof x?.media === 'string') {
          const m = await find(x.media);
          // even one picture of a video is a piece; at its very end it starts a little earlier, so there is a picture to show
          const till = clamp(x.end, 0, m.duration, m.duration);
          const from = clamp(x.start, 0, m.duration, 0);
          if (till - from < 0.01) continue;
          const start = Math.min(from, Math.max(0, m.duration - 0.1));
          const end = start + till - from;
          const own = x.size === 'fill' ? 'fill' : clamp(x.size, 1, 3, 1);
          segs.push({ kind: 'clip', file: m.path, start, len: playLen(start, end, fx), end, hasAudio: m.hasAudio && !fx?.still, film: -10 - segs.length, size: own, bars: m.bars, src: m.size, own: clamp(x.volume, 0, 2, 1), duck: x.duck === true && m.hasAudio && x.volume !== 0, hush: x.hush === true && m.hasAudio && x.volume !== 0, follow: own === 'fill' && !changesTime(fx) ? readFollow(x.follow, start) : undefined });
        } else if (Number.isInteger(x?.film) && films[x.film as number]) {
          const only = Array.isArray(x.shots) ? (x.shots as unknown[]).filter((k): k is number => Number.isInteger(k)) : undefined;
          shotsOf(films[x.film as number], x.film as number, only);
        }
        // its look, and the transition after it (a shot's own freeze frame is cut to directly)
        for (let k = before; k < segs.length; k++) { segs[k].fx = fx; if (x?.join) segs[k].after = k === segs.length - 1 ? readJoin(x.join, t => !!transitionDef(t)) : { type: 'cut', d: 0 }; }
      }
    } else {
      films.forEach((f, fi) => {
        const card = Number.isInteger(f?.card) ? input.cards[f.card as number] : undefined;
        if (card) segs.push({ kind: 'card', file: '', len: cardSeconds, film: fi, buf: card });
        shotsOf(f, fi);
      });
    }
    const slidesOnly = sequence.length > 0 && sequence.every(x => !Number.isInteger(x?.film) && typeof x?.media !== 'string');
    if (slidesOnly && !segs.length) throw new BadRequestException('Choose at least one slide.');
    if (!slidesOnly && !segs.some(s => s.kind === 'clip')) {
      if (films.some(f => typeof f?.trailerId === 'string' && !this.store.has(f.trailerId as string))) throw new BadRequestException('TRAILER_GONE');
      throw new BadRequestException('Add at least one trailer with shots.');
    }
    // the halves of a split piece last whole pictures (rounded down a hair), or everything after them comes one picture late
    for (const s of segs) if (s.fx?.part) s.len = Math.floor((Math.max(1, Math.round(s.len * make.fps!)) / make.fps!) * 1000 + 1e-6) / 1000;
    if (input.outro) segs.push({ kind: 'card', file: '', len: 2.5, film: films.length, buf: input.outro });
    const joins = finaleJoins(segs, planJoins(segs, style, o.cleanCuts !== false)).map((j, i): Join => segs[i].after || j);
    const master = readFx(o.master);
    const seconds = multiSeconds(segs.map(s => s.len), joins);
    if (seconds > mostSeconds(size)) throw new BadRequestException(size.w > size.h ? `That’s ${Math.round(seconds)} s: a wide video can be up to 5 minutes here. Use fewer or shorter pieces.` : `That’s ${Math.round(seconds)} s: a Reel can be up to 90 s. Use fewer or shorter shots, or pick Wide 16:9, which can be 5 minutes.`);

    // what lies on top (your video, GIFs, texts, sounds): files looked up now, so a missing one is said before the work starts
    const layers: ReadyLayer[] = [];
    for (const l of readLayers(o.layers)) {
      if (l.pic !== undefined) { if (input.pics?.[l.pic]) layers.push({ ...l, file: '', hasAudio: false }); continue; }
      if (l.kind === 'adjust') { layers.push({ ...l, file: '', hasAudio: false }); continue; }
      const m = await find(l.ref);
      layers.push({ ...l, file: m.path, hasAudio: m.hasAudio });
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ftrr-'));
    this.busy++;
    try {
      const fxFiles = new FxFiles(dir, lutFile);
      let overlay: string | null = null;
      if (input.overlay?.length) { overlay = path.join(dir, 'overlay.png'); fs.writeFileSync(overlay, input.overlay); }
      let cardNo = 0;
      const motionOf = segs.map(s => (s.kind === 'card' && s.freezeOf === undefined ? cardMotion(s.fx?.part?.[0] && cardNo ? cardNo - 1 : cardNo++) : undefined)); // the halves of a split picture move alike
      const files: string[] = [];
      let done = 0;
      const step = (what: string) => { this.now = { step: what, done, total: segs.length + 2 }; };
      step('Making the pieces');
      // slides between shots keep the trailer's sound going (unless you turned it off)
      const beds = o.carrySound === false ? segs.map(() => null) : soundBeds(segs.map(s => (s.own === undefined ? s : { ...s, hasAudio: false }))); // your own video never talks on under the next slide
      // every piece is its own job: several at a time (freeze frames need the shot before them, so they come after)
      const piece = async (i: number) => {
        const s = segs[i];
        const out = path.join(dir, `s${String(i).padStart(3, '0')}.mp4`);
        if (s.kind === 'card' && s.freezeOf !== undefined && files[s.freezeOf]) {
          // the finale's freeze frame: the last frame of the shot before it (already framed), pushed in, with a hit
          const frame = path.join(dir, `freeze${i}.jpg`);
          await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-sseof', '-0.1', '-i', files[s.freezeOf], '-frames:v', '1', '-q:v', '2', '-update', '1', frame], 60000, 'Freeze frame', undefined, { stop });
          await this.ffmpeg(freezeArgs(frame, s.len, size, out, audio === 'none' ? 0 : 0.7), 120000, 'Freeze frame', undefined, make);
          files[i] = out;
          return;
        }
        if (s.kind === 'card') { s.file = path.join(dir, `card${i}.jpg`); fs.writeFileSync(s.file, s.buf!); }
        const own = s.kind === 'clip' ? s.size : undefined;
        if (s.kind === 'clip' && s.own !== undefined && s.fx && changesTime(s.fx)) {
          // faster, slower, backwards or frozen: that part of the file made first, then used like any clip
          const end = s.end ?? s.start + s.len;
          const tiny = end - s.start < 0.2 && !s.fx.still && !s.fx.ramp; // read a little more than it shows
          const t = timeSteps(s.file, tiny && s.fx.reverse ? Math.max(0, end - 0.2) : s.start, tiny && !s.fx.reverse ? s.start + 0.2 : end, s.hasAudio, s.fx, dir, `t${i}`);
          for (const a of t.steps) await this.ffmpeg(a, 600000, `Speed of clip ${i + 1}`, dir, make);
          Object.assign(s, { file: t.file, start: 0, hasAudio: t.hasAudio });
        }
        await this.ffmpeg(segArgs(s, own === 'fill' ? 'fill' : own ? 'fit' : framing, s.own ?? trailerVolume, out, { overlay: s.own === undefined ? overlay : null, motion: motionOf[i], part: s.fx?.part, bed: beds[i], size, zoom: typeof own === 'number' ? own : clamp(o.shotZoom, 1, 3, 1), trimBars: o.trimBars !== false, subs: s.own !== undefined ? 0 : clamp(o.subs, 0, 0.3, 0), clarity: isClarity(o.clarity) ? o.clarity : 'off' }), 180000, s.kind === 'card' ? `Title card ${i + 1}` : `Shot ${i + 1}`);
        if (s.fx && (changesPicture(s.fx) || changesSound(s.fx))) {
          const styled = path.join(dir, `x${String(i).padStart(3, '0')}.mp4`);
          await this.ffmpeg(pieceArgs(out, s.len, s.fx, fxFiles, size, styled), Math.max(240000, s.len * 60000), `The look of piece ${i + 1}`, dir, make);
          files[i] = styled;
        } else files[i] = out;
        done++;
        step(`Made ${done} of ${segs.length} pieces`);
      };
      const later = segs.map((s, i) => i).filter(i => segs[i].kind === 'card' && segs[i].freezeOf !== undefined);
      await inParallel(segs.map((_, i) => i).filter(i => !later.includes(i)), sideBySide(), piece);
      for (const i of later) await piece(i);
      let music: { path: string; start: number; volume: number; fadeOut: number; duck?: Array<[number, number, number?]> } | null = null;
      let credit: string | null = null;
      const musicLook = { start: clamp(o.audioStart, 0, 600, 0), volume: clamp(o.musicVolume, 0, 1.5, audio === 'mix' ? 0.25 : 0.6), fadeOut: clamp(o.fadeOut, 0, 5, 1.5) };
      if ((audio === 'music' || audio === 'mix') && input.audio?.buffer.length) {
        // your own music file
        const ext = path.extname(input.audio.name || '').toLowerCase();
        const file = path.join(dir, `music${/^\.(mp3|m4a|aac|wav|ogg|flac|opus)$/.test(ext) ? ext : '.mp3'}`);
        fs.writeFileSync(file, input.audio.buffer);
        music = { path: file, ...musicLook };
      } else if ((audio === 'music' || audio === 'mix') && typeof o.trackId === 'string' && o.trackId) {
        music = { path: await this.reels.trackFile(o.trackId), ...musicLook };
        credit = this.reels.tracks().find(t => t.id === o.trackId)?.credit || null;
      }
      const out = path.join(dir, 'trailers-reel.mp4');
      let joinsUsed = joins;
      let reelSeconds = seconds;
      if (music) {
        let t = 0;
        music.duck = segs.flatMap((s, i): Array<[number, number, number?]> => { const at = t; t = Math.round((t + s.len - (joins[i]?.d || 0)) * 1000) / 1000; const to = Math.round((at + s.len) * 1000) / 1000; return s.hush ? [[at, to, 0]] : s.duck ? [[at, to]] : []; });
      }
      step('Joining the pieces');
      try {
        await this.ffmpeg(joinArgs(files, segs.map(s => s.len), joins, music, out, { effect, fadeOut: musicLook.fadeOut, size, draft: layers.length > 0 || !!master }), Math.max(240000, seconds * 12000), 'Joining the shots', dir, make);
      } catch (e) {
        // the transitions couldn't be joined: the same Reel with plain cuts rather than no Reel
        this.logger.warn(`[Trailers] joining with transitions failed — trying plain cuts: ${(e as Error).message}`);
        joinsUsed = joins.map(() => ({ type: 'cut', d: 0 }));
        reelSeconds = multiSeconds(segs.map(s => s.len), joinsUsed);
        await this.ffmpeg(joinArgs(files, segs.map(s => s.len), joinsUsed, music, out, { effect, fadeOut: musicLook.fadeOut, size, draft: layers.length > 0 || !!master }), Math.max(240000, seconds * 12000), 'Joining the shots', dir, make);
      }
      let final = out;
      const placed = placeLayers(layers, segs.map(s => s.len), joinsUsed.map((j, i) => (o.timebase === 'reel' ? (joins[i].d ? j.d - joins[i].d : 0) : j.d)), reelSeconds);
      if (placed.length || master) {
        placed.forEach((l, i) => { if (l.pic !== undefined) this.layerPicture(l, input.pics![l.pic], dir, `layer${i}`); });
        for (const [i, l] of placed.entries()) {
          if (l.kind !== 'video' && l.kind !== 'sound') continue;
          if (!l.fx || !changesTime(l.fx)) continue;
          const isSound = l.kind === 'sound';
          // a layer lasts `len` in the Reel: as much of its file as that takes at its speed
          const src = l.fx.still ? 0.2 : l.len / (playLen(0, 1, l.fx) || 1);
          if (isSound) { l.fx = { ...l.fx, speed: undefined, ramp: undefined, reverse: undefined, still: undefined }; continue; }
          const t = timeSteps(l.file, l.start, l.start + src, l.hasAudio, l.fx.still ? { ...l.fx, still: l.len } : l.fx, dir, `lt${i}`);
          for (const a of t.steps) await this.ffmpeg(a, 600000, `Speed of “on top” ${i + 1}`, dir, make);
          Object.assign(l, { file: t.file, start: 0, hasAudio: t.hasAudio });
        }
        step('Adding what lies on top');
        final = path.join(dir, 'with-layers.mp4');
        // texts last (over the Reel's look), everything else in your order
        const order = [...placed.filter(l => l.pic === undefined || l.under), ...placed.filter(l => l.pic !== undefined && !l.under)];
        const list = passes(order);
        let from = out;
        for (const [i, p] of list.entries()) {
          const to = i === list.length - 1 ? final : path.join(dir, `pass${i}.mp4`);
          if (list.length > 1) step(`Adding what lies on top (${i + 1} of ${list.length})`);
          // the bar along the edge runs over everything: with the last pass
          const look = p.master && master ? (list.length > 1 && i < list.length - 1 ? { ...master, progress: undefined } : master) : i === list.length - 1 && master?.progress ? { progress: master.progress } : null;
          await this.ffmpeg(layerArgs(from, p.layers, size, reelSeconds, to, { files: fxFiles, master: look, draft: i < list.length - 1 }), Math.max(300000, reelSeconds * 30000), 'Adding what lies on top', dir, make);
          if (from !== out) fs.rmSync(from, { force: true });
          from = to;
        }
      }
      const mp4 = fs.readFileSync(final);
      if (credits.size) credit = [...new Set([credit, ...credits])].filter(Boolean).join('\n');
      this.logger.log(`[Trailers] Reel: ${films.length} film(s), ${segs.filter(s => s.kind === 'clip').length} shots, ${style}, ${seconds.toFixed(1)} s, ${(mp4.length / 1e6).toFixed(1)} MB`);
      // the Reel's cover on Instagram: the middle of the first slide (the post's cover) when the Reel starts with one
      const coverAt = segs[0]?.kind === 'card' ? Math.round((segs[0].len / 2) * 100) / 100 : null;
      return { mp4, seconds: reelSeconds, credit, coverAt, plainCuts: joinsUsed !== joins };
    } finally {
      this.busy--;
      this.now = null;
      fs.rm(dir, { recursive: true, force: true }, () => null);
    }
  }
}
