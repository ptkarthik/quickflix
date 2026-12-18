import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { spawn } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { FunService, ReadyFile } from '../reels/fun.service';
import { Upload, placeUpload } from '../reels/upload.util';
import { ExportFile, exportFolder, exportName, fixName } from '../reels/zip.util';
import { CutAnalysis, LevelMeter, MAX_JOINED, MAX_PIECES, OutKind, joinArgs, parseSceneScores, pieceArgs, planCuts, readCutOptions, readPieces, readRenderOptions } from './cut.util';
import { FaceService } from './face.service';
import { FRAME, Person, Track, peoplePieces, readPeopleOptions, spansOf } from './face.util';

// eslint-disable-next-line @typescript-eslint/no-require-imports
export const FFMPEG: string | null = (() => { try { return require('ffmpeg-static'); } catch { return null; } })();
const DIR = path.join(process.cwd(), 'data', 'library', 'cuts');
const KEEP_MS = 48 * 3600 * 1000;
const ID = /^[a-f0-9]{16}$/;

/** Runs ffmpeg; onErr sees the log as it grows (progress), onOut the raw output. */
export function runFfmpeg(args: string[], o: { timeoutMs?: number; onErr?: (chunk: string) => void; onOut?: (b: Buffer) => void } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!FFMPEG) { reject(new ServiceUnavailableException('ffmpeg is not installed (npm install in backend).')); return; }
    const p = spawn(FFMPEG, args, { windowsHide: true });
    const log: string[] = [];
    p.stderr.on('data', (d: Buffer) => { const s = d.toString(); log.push(s); o.onErr?.(s); });
    p.stdout.on('data', (d: Buffer) => o.onOut?.(d));
    const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('That took too long and was stopped.')); }, o.timeoutMs ?? 120000);
    p.on('error', e => { clearTimeout(timer); reject(e); });
    p.on('close', code => {
      clearTimeout(timer);
      const all = log.join('');
      if (code === 0) resolve(all); else reject(new Error(all.split(/\r?\n/).filter(Boolean).pop() || `ffmpeg ${code}`));
    });
  });
}

export interface Probe { duration: number; hasVideo: boolean; hasAudio: boolean; width: number; height: number; vcodec: string; acodec: string; pix: string }
export async function probeMedia(file: string): Promise<Probe> {
  // "-i" without an output always ends in an error — the description we want is in the log
  const st = await new Promise<string>(resolve => {
    if (!FFMPEG) { resolve(''); return; }
    const p = spawn(FFMPEG, ['-hide_banner', '-i', file], { windowsHide: true });
    let e = '';
    p.stderr.on('data', d => (e += d.toString()));
    p.on('close', () => resolve(e));
    p.on('error', () => resolve(''));
  });
  const lines = st.split(/\r?\n/);
  const v = lines.find(l => /Stream #\S+.*Video:/.test(l) && !/attached pic/.test(l)) || '';
  const a = lines.find(l => /Stream #\S+.*Audio:/.test(l)) || '';
  const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(st);
  const size = /,\s*(\d{2,5})x(\d{2,5})/.exec(v);
  return {
    duration: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0, hasVideo: !!v, hasAudio: !!a, width: size ? +size[1] : 0, height: size ? +size[2] : 0,
    vcodec: /Video:\s*(\w+)/.exec(v)?.[1] || '', acodec: /Audio:\s*(\w+)/.exec(a)?.[1] || '', pix: /yuvj?\d+p\w*/.exec(v)?.[0] || '',
  };
}

export interface CutResult { name: string; label: string; type: string; kind: OutKind; secs: number; size: number; start: number; end: number; /** whose moments (cut by person) */ group?: string;
  /** pictures of the people in it (face(id, file)) */ faces?: string[];
  /** what a joined file was made from: asked for again, it isn't made again */ sig?: string;
  /** in the library under this id */ saved?: string }
interface Session {
  id: string;
  name: string;
  createdAt: number;
  state: 'preparing' | 'ready' | 'cutting' | 'error';
  step: string;
  /** 0–1 */
  progress: number;
  error?: string;
  src: string;
  preview: string;
  previewType: string;
  width: number;
  height: number;
  a: CutAnalysis;
  results: CutResult[];
  /** who is in the video — looked for when asked */
  faces?: { state: 'running' | 'ready' | 'error'; progress: number; step: string; error?: string; people: Person[]; tracks: Array<Omit<Track, 'vec'>> };
  /** where it came from, when it isn't your own file (licence + credit go along with every piece) */
  license?: string;
  credit?: string;
  free?: boolean;
}

const TYPES: Record<OutKind, [string, string]> = { video: ['mp4', 'video/mp4'], sound: ['mp3', 'audio/mpeg'], gif: ['gif', 'image/gif'] };

/** "Cut a file": one long video / sound → many pieces, cut the way you choose, to keep, scan to the phone or download. */
@Injectable()
export class CutService {
  private readonly logger = new Logger(CutService.name);
  private readonly live = new Map<string, Session>();
  /** joined videos being made now; a newer choice stops the older one */
  private readonly joins = new Map<string, { stopped: boolean; done: Promise<void> }>();
  private readonly turns = new Map<string, number>();

  constructor(private readonly fun: FunService, private readonly face: FaceService) {
    fs.mkdirSync(DIR, { recursive: true });
    this.cleanup();
  }

  private cleanup() {
    for (const id of fs.readdirSync(DIR)) {
      const dir = path.join(DIR, id);
      try {
        const s = this.live.get(id) || (JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')) as Session);
        if (Date.now() - s.createdAt > KEEP_MS && s.state !== 'cutting' && s.faces?.state !== 'running') { fs.rmSync(dir, { recursive: true, force: true }); this.live.delete(id); }
      } catch { if (!this.live.has(id)) fs.rmSync(dir, { recursive: true, force: true }); }
    }
  }

  private save(s: Session) { fs.writeFileSync(path.join(DIR, s.id, 'meta.json'), JSON.stringify(s)); }

  private get(id: string): Session {
    if (!ID.test(id)) throw new NotFoundException('Not found');
    let s = this.live.get(id);
    if (!s) {
      try { s = JSON.parse(fs.readFileSync(path.join(DIR, id, 'meta.json'), 'utf8')) as Session; } catch { throw new NotFoundException('This file is gone (kept 48 hours) — add it again.'); }
      // the app was restarted while it was working
      if (s.state === 'preparing') { s.state = 'error'; s.error = 'The app was restarted while reading this file — add it again.'; }
      if (s.state === 'cutting') { s.state = 'ready'; s.step = 'The app was restarted while cutting — press Cut again.'; }
      if (s.faces?.state === 'running') s.faces = undefined;
      this.live.set(id, s);
    }
    return s;
  }

  /** The file is stored and read in the background; ask view() how far it is. */
  create(file: Upload, about: { license?: string; credit?: string; free?: boolean } = {}) {
    if (!FFMPEG) throw new ServiceUnavailableException('ffmpeg is not installed (npm install in backend).');
    this.cleanup();
    const id = crypto.randomBytes(8).toString('hex');
    const dir = path.join(DIR, id);
    fs.mkdirSync(path.join(dir, 'out'), { recursive: true });
    const original = fixName(file.originalname || '') || 'My file';
    const ext = path.extname(original).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 8) || '.bin';
    const src = `src${ext}`;
    placeUpload(file, path.join(dir, src));
    const s: Session = {
      id, name: path.basename(original, path.extname(original)).replace(/[_]+/g, ' ').trim().slice(0, 60) || 'My file', createdAt: Date.now(), state: 'preparing', step: 'Reading the file…', progress: 0,
      src, preview: src, previewType: 'video/mp4', width: 0, height: 0,
      a: { duration: 0, hasVideo: false, hasAudio: false, scenes: [], blacks: [], levels: [], step: 0.05 }, results: [], ...about,
    };
    this.live.set(id, s);
    this.save(s);
    this.prepare(s).then(() => { s.state = 'ready'; s.step = ''; s.progress = 1; }, e => { s.state = 'error'; s.error = (e as Error).message; this.logger.warn(`[Cut] ${s.name}: ${s.error}`); })
      .finally(() => { if (this.live.has(id)) this.save(s); });
    return this.view(id);
  }

  private async prepare(s: Session) {
    const dir = path.join(DIR, s.id);
    const src = path.join(dir, s.src);
    const p = await probeMedia(src);
    if (!p.duration || (!p.hasVideo && !p.hasAudio)) throw new Error('That file couldn’t be read — use a video (MP4, MOV, WebM, MKV) or a sound (MP3, M4A, WAV, OGG).');
    s.width = p.width;
    s.height = p.height;
    s.a = { duration: p.duration, hasVideo: p.hasVideo, hasAudio: p.hasAudio, scenes: [], blacks: [], levels: [], step: 0.05 };
    s.step = p.hasVideo ? 'Looking for scene changes and quiet moments…' : 'Listening for quiet moments…';
    const limit = Math.max(300000, p.duration * 4000);
    const jobs: Array<Promise<unknown>> = [];
    // how far the slowest job is
    const at: number[] = [];
    const progress = (n: number) => { at[n] = 0; return (c: string) => { const m = [...c.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop(); if (m) { at[n] = Math.min(1, (+m[1] * 3600 + +m[2] * 60 + +m[3]) / p.duration); s.progress = Math.min(...at); } }; };

    if (p.hasVideo) {
      jobs.push(runFfmpeg(['-hide_banner', '-stats', '-i', src, '-an', '-vf', "scale=240:-2,blackdetect=d=0.08:pix_th=0.12,select='gt(scene,0.08)',metadata=print", '-f', 'null', '-'], { timeoutMs: limit, onErr: progress(0) })
        .then(log => {
          s.a.scenes = parseSceneScores(log);
          for (const m of log.matchAll(/black_start:\s*([\d.]+)\s+black_end:\s*([\d.]+)/g)) s.a.blacks.push([Number(m[1]), Number(m[2])]);
        }));
      // browsers play H.264 MP4s as they are; anything else (iPhone HEVC, MKV, old OGV) gets a small copy to watch here — the cuts are made from the original
      const playable = s.src.endsWith('.mp4') && p.vcodec === 'h264' && /^yuvj?420p$/.test(p.pix) && (!p.hasAudio || ['aac', 'mp3'].includes(p.acodec));
      if (!playable) {
        s.preview = 'preview.mp4';
        jobs.push(runFfmpeg(['-hide_banner', '-stats', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-vf', "scale='min(640,iw)':-2,format=yuv420p", '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-g', '30', '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart', path.join(dir, s.preview)], { timeoutMs: limit, onErr: progress(1) }));
      }
    } else {
      const direct = { mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav' }[s.src.slice(4)];
      s.previewType = direct || 'audio/mpeg';
      if (!direct) {
        s.preview = 'preview.mp3';
        jobs.push(runFfmpeg(['-hide_banner', '-stats', '-y', '-i', src, '-vn', '-ac', '2', '-b:a', '160k', path.join(dir, s.preview)], { timeoutMs: limit, onErr: progress(1) }));
      }
    }
    if (p.hasAudio) {
      const meter = new LevelMeter(400); // 8 kHz × 0.05 s
      jobs.push(runFfmpeg(['-hide_banner', '-stats', '-i', src, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1'], { timeoutMs: limit, onErr: progress(2), onOut: b => meter.push(b) })
        .then(() => { s.a.levels = meter.end(); }));
    }
    await Promise.all(jobs);
  }

  view(id: string) {
    const s = this.get(id);
    // about 1,200 bars are plenty for the timeline
    const step = Math.max(1, Math.ceil(s.a.levels.length / 1200));
    const wave: number[] = [];
    for (let i = 0; i < s.a.levels.length; i += step) wave.push(Math.round(Math.max(...s.a.levels.slice(i, i + step))));
    return {
      id, name: s.name, state: s.state, step: s.step, progress: s.progress, error: s.error, previewType: s.previewType, width: s.width, height: s.height,
      duration: s.a.duration, hasVideo: s.a.hasVideo, hasAudio: s.a.hasAudio, shots: s.a.scenes.filter(x => x.s >= 0.28).length, wave, results: s.results, credit: s.credit,
      faces: s.faces ? { state: s.faces.state, progress: s.faces.progress, step: s.faces.step, error: s.faces.error, people: s.faces.people.map(p => ({ id: p.id, name: p.name, secs: p.secs, moments: spansOf(s.faces!.tracks as Track[], p.tracks).length })) } : null,
    };
  }

  /* ───────────── who is in it ───────────── */

  /** Looks through the video for people (in the background; view() tells how far). */
  findPeople(id: string) {
    const s = this.get(id);
    if (s.state === 'preparing') throw new BadRequestException('Still reading the file — one moment.');
    if (!s.a.hasVideo) throw new BadRequestException('This file has no picture.');
    if (s.faces?.state === 'running') return this.view(id);
    if ([...this.live.values()].some(x => x.faces?.state === 'running')) throw new BadRequestException('Another video is being looked through — wait for it to finish.');
    const f: NonNullable<Session['faces']> = { state: 'running', progress: 0, step: 'Looking for faces…', people: [], tracks: [] };
    s.faces = f;
    this.face.scan(FFMPEG!, path.join(DIR, id, s.src), s.a.duration, this.shots(s), (n, what) => { f.progress = n; f.step = what; }).then(r => {
      f.people = r.people;
      f.tracks = r.tracks.map(({ vec: _vec, ...t }) => t); // the face measurements aren't kept
      f.state = 'ready';
      f.step = '';
    }, e => { f.state = 'error'; f.error = (e as Error).message; this.logger.warn(`[Cut] faces in "${s.name}": ${f.error}`); })
      .finally(() => { if (this.live.has(id)) this.save(s); });
    return this.view(id);
  }

  private shots(s: Session) { return s.a.scenes.filter(x => x.s >= 0.28).map(x => x.t); }

  private people(s: Session) {
    if (s.faces?.state !== 'ready') throw new BadRequestException('Find the people first.');
    return s.faces;
  }

  /** {rename: {id, name}} or {merge: [ids]} — the same person found twice becomes one. */
  editPeople(id: string, body: { rename?: { id?: unknown; name?: unknown }; merge?: unknown }) {
    const s = this.get(id);
    const f = this.people(s);
    if (body.rename) {
      const p = f.people.find(x => x.id === body.rename!.id);
      const name = typeof body.rename.name === 'string' ? body.rename.name.trim().slice(0, 40) : '';
      if (!p) throw new NotFoundException('That person isn’t in the list.');
      if (name) p.name = name;
    }
    if (Array.isArray(body.merge)) {
      const list = f.people.filter(p => (body.merge as unknown[]).includes(p.id));
      if (list.length < 2) throw new BadRequestException('Pick two or more to merge.');
      // keep the name you gave, if any
      const keep = list.find(p => !/^Person \d+$/.test(p.name)) || list[0];
      keep.tracks = [...new Set(list.flatMap(p => p.tracks))];
      keep.best = list.map(p => p.best).reduce((a, b) => (b.q > a.q ? b : a));
      keep.secs = Math.round(spansOf(f.tracks as Track[], keep.tracks).reduce((a, x) => a + x.end - x.start, 0) * 10) / 10;
      f.people = f.people.filter(p => p === keep || !list.includes(p)).sort((a, b) => b.secs - a.secs);
    }
    this.save(s);
    return this.view(id);
  }

  /** The person's clearest look, cut out of the video. */
  async faceImage(id: string, person: string) {
    const s = this.get(id);
    // a finished file keeps its faces, also after people were looked for again
    if (/^face-\d+--?\d+\.jpg$/.test(person)) {
      const kept = path.join(DIR, id, person);
      if (!fs.existsSync(kept)) throw new NotFoundException('Not found');
      return kept;
    }
    const p = this.people(s).people.find(x => x.id === person);
    if (!p) throw new NotFoundException('That person isn’t in the list.');
    const out = path.join(DIR, id, `face-${Math.round(p.best.t * 100)}-${Math.round(p.best.box[0])}.jpg`);
    if (!fs.existsSync(out)) {
      const K = 2; // twice the size the faces were looked for at
      const [x, y, w, h] = p.best.box.map(n => n * K);
      const side = Math.round(Math.min(FRAME * K, Math.max(w, h) * 1.5) / 2) * 2;
      const at = (c: number) => Math.round(Math.min(FRAME * K - side, Math.max(0, c - side / 2)));
      const tmp = out.replace('.jpg', `.${crypto.randomBytes(3).toString('hex')}.part.jpg`);
      await runFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-ss', p.best.t.toFixed(3), '-i', path.join(DIR, id, s.src), '-frames:v', '1',
        '-vf', `scale=${FRAME * K}:${FRAME * K}:force_original_aspect_ratio=decrease,pad=${FRAME * K}:${FRAME * K}:0:0,crop=${side}:${side}:${at(x + w / 2)}:${at(y + h / 2)},scale=160:160`, '-q:v', '4', tmp], { timeoutMs: 30000 });
      fs.renameSync(tmp, out);
    }
    return out;
  }

  plan(id: string, options: unknown) {
    const s = this.get(id);
    if (s.state === 'preparing') throw new BadRequestException('Still reading the file — one moment.');
    const raw = (options || {}) as { method?: unknown; people?: unknown };
    if (raw.method === 'people') {
      const f = this.people(s);
      const picked = Array.isArray(raw.people) ? raw.people.filter((x): x is string => typeof x === 'string') : [];
      const all = peoplePieces(f.tracks as Track[], f.people, picked, readPeopleOptions(raw), this.shots(s), s.a.duration);
      return { pieces: all.slice(0, MAX_JOINED), full: all.length > MAX_JOINED };
    }
    const o = readCutOptions(options);
    const pieces = planCuts(s.a, o);
    return { pieces, full: pieces.length >= MAX_PIECES };
  }

  preview(id: string) {
    const s = this.get(id);
    const p = path.join(DIR, id, s.preview);
    if (!fs.existsSync(p)) throw new NotFoundException('Not ready yet');
    return { path: p, type: s.previewType };
  }

  /** A small picture of the moment `t`, made once. */
  async frame(id: string, t: number) {
    const s = this.get(id);
    if (!s.a.hasVideo) throw new NotFoundException('No picture in this file');
    const at = Math.min(Math.max(0, Number.isFinite(t) ? t : 0), Math.max(0, s.a.duration - 0.1));
    const out = path.join(DIR, id, `f-${Math.round(at * 10)}.jpg`);
    if (!fs.existsSync(out)) {
      const tmp = out.replace('.jpg', `.${crypto.randomBytes(3).toString('hex')}.part.jpg`);
      await runFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-ss', at.toFixed(2), '-i', this.preview(id).path, '-frames:v', '1', '-vf', 'scale=240:-2', '-q:v', '5', tmp], { timeoutMs: 30000 });
      if (!fs.existsSync(tmp)) throw new NotFoundException('No picture there');
      fs.renameSync(tmp, out);
    }
    return out;
  }

  /** Makes the files (in the background). Pieces as shown on screen, in order. */
  async render(id: string, body: { pieces?: unknown; options?: unknown }) {
    const s = this.get(id);
    if (s.state === 'preparing') throw new BadRequestException('Still reading the file — one moment.');
    if (s.state === 'error') throw new BadRequestException(s.error || 'This file couldn’t be read.');
    const o = readRenderOptions(body.options, s.a.hasVideo, s.a.hasAudio);
    if (s.state === 'cutting' && !(o.join && this.joins.has(id))) throw new BadRequestException('Already cutting — wait for it to finish.');
    const pieces = readPieces(body.pieces, s.a.duration, o.join ? MAX_JOINED : MAX_PIECES);
    if (!pieces.length) throw new BadRequestException('Keep at least one piece.');
    if (o.join) return this.startJoin(s, pieces, o);
    const dir = path.join(DIR, id);
    fs.rmSync(path.join(dir, 'out'), { recursive: true, force: true });
    fs.mkdirSync(path.join(dir, 'out'), { recursive: true });
    const [ext, type] = TYPES[o.kind];
    const done: Array<CutResult | null> = pieces.map(() => null);
    const failed: string[] = [];
    Object.assign(s, { state: 'cutting', step: `Cutting ${pieces.length} piece${pieces.length === 1 ? '' : 's'}…`, progress: 0, results: [] });
    let next = 0;
    let finished = 0;
    const faces = await this.facesOf(s, pieces.map(p => p.who));
    // numbered within each person
    const seen = new Map<string, number>();
    const numbers = pieces.map(p => { const g = p.group || ''; const n = (seen.get(g) || 0) + 1; seen.set(g, n); return n; });
    const one = async (p: (typeof pieces)[number], i: number) => {
      const label = p.name || `${p.group || s.name} ${String(numbers[i]).padStart(2, '0')}`;
      const name = exportName(i + 1, label, ext, Math.max(2, String(pieces.length).length));
      const out = path.join(dir, 'out', name);
      try {
        await runFfmpeg(pieceArgs(path.join(dir, s.src), p, out, o, s.a.hasAudio), { timeoutMs: Math.max(180000, (p.end - p.start) * 8000) });
        done[i] = { name, label, type, kind: o.kind, secs: +(o.kind === 'gif' ? Math.min(10, p.end - p.start) : p.end - p.start).toFixed(2), size: fs.statSync(out).size, start: p.start, end: p.end, group: p.group, faces: faces[i] };
      } catch (e) { failed.push(`${i + 1}`); fs.rmSync(out, { force: true }); this.logger.warn(`[Cut] piece ${i + 1}: ${(e as Error).message}`); }
      finished++;
      s.progress = finished / pieces.length;
      s.results = done.filter((x): x is CutResult => !!x);
      s.step = `Cutting… ${finished} of ${pieces.length}`;
    };
    const worker = async () => { while (next < pieces.length) { const i = next++; await one(pieces[i], i); } };
    void Promise.all([worker(), worker(), worker()]).finally(() => {
      s.state = 'ready';
      s.step = failed.length ? `Piece ${failed.join(', ')} couldn’t be made.` : '';
      this.save(s);
      this.logger.log(`[Cut] "${s.name}": ${s.results.length} ${o.kind} piece(s)`);
    });
    return this.view(id);
  }

  /** Face picture files for each list of people (nothing when they are gone or it isn't cut by person). */
  private async facesOf(s: Session, lists: Array<string[] | undefined>): Promise<Array<string[] | undefined>> {
    const made = new Map<string, string | null>();
    if (s.faces?.state === 'ready') for (const id of new Set(lists.flatMap(l => l || []))) made.set(id, await this.faceImage(s.id, id).then(f => path.basename(f), () => null));
    return lists.map(l => { const f = (l || []).map(x => made.get(x)).filter((x): x is string => !!x); return f.length ? f : undefined; });
  }

  /** One file per person (or one for everything). A newer choice takes over from one still being made; what is already there is kept. */
  private async startJoin(s: Session, pieces: ReturnType<typeof readPieces>, o: ReturnType<typeof readRenderOptions>) {
    const turn = (this.turns.get(s.id) || 0) + 1;
    this.turns.set(s.id, turn);
    for (let j = this.joins.get(s.id); j; j = this.joins.get(s.id)) { j.stopped = true; await j.done; }
    if (this.turns.get(s.id) !== turn || !this.live.has(s.id)) return this.view(s.id);
    const job = { stopped: false, done: Promise.resolve() };
    this.joins.set(s.id, job);
    Object.assign(s, { state: 'cutting', step: 'Cutting…', progress: 0 });
    job.done = this.joined(s, pieces, o, job)
      .then(() => { s.step = ''; }, e => { s.step = `That couldn’t be joined: ${(e as Error).message}`; this.logger.warn(`[Cut] join: ${(e as Error).message}`); })
      .then(() => { this.joins.delete(s.id); s.state = 'ready'; this.save(s); });
    // nothing new to make: answer with the finished list at once
    await Promise.race([job.done, new Promise(r => setTimeout(r, 150))]);
    return this.view(s.id);
  }

  private async joined(s: Session, pieces: ReturnType<typeof readPieces>, o: ReturnType<typeof readRenderOptions>, job: { stopped: boolean }): Promise<void> {
    const dir = path.join(DIR, s.id);
    const outDir = path.join(dir, 'out');
    const [ext, type] = TYPES[o.kind];
    // two people may carry the same name, so they are told apart by id
    const groups = new Map<string, typeof pieces>();
    for (const p of pieces) { const k = p.who?.join('+') || p.group || ''; groups.set(k, [...(groups.get(k) || []), p]); }
    const faces = await this.facesOf(s, [...groups.values()].map(g => g[0].who));
    const want = [...groups.values()].map((list, i) => ({
      list, faces: faces[i], label: `${list[0].group || s.name} - all moments`.slice(0, 60),
      sig: crypto.createHash('sha1').update(JSON.stringify([o.kind, o.shape, o.level, list.map(p => [p.start, p.end])])).digest('hex').slice(0, 12),
      result: null as CutResult | null,
    }));
    for (const w of want) {
      const r = s.results.find(x => x.sig === w.sig && !want.some(y => y.result === x) && fs.existsSync(path.join(outDir, x.name)));
      if (r) w.result = r;
    }
    const show = () => { s.results = want.flatMap(w => (w.result ? [w.result] : [])); };
    show();
    fs.mkdirSync(outDir, { recursive: true });
    for (const f of fs.readdirSync(outDir)) if (!s.results.some(r => r.name === f)) fs.rmSync(path.join(outDir, f), { force: true });
    /** the lowest number no other file has */
    const fresh = (label: string) => { let n = 1; while (s.results.some(r => parseInt(r.name, 10) === n)) n++; return exportName(n, label, ext); };
    for (const w of want) if (w.result) {
      const r = w.result;
      r.faces = w.faces;
      r.group = w.list[0].group;
      if (r.label !== w.label) { // only the name changed
        const name = exportName(parseInt(r.name, 10) || 1, w.label, ext);
        try { fs.renameSync(path.join(outDir, r.name), path.join(outDir, name)); r.name = name; } catch { /* being played right now — the file keeps its old name */ }
        r.label = w.label;
      }
    }
    const todo = want.filter(w => !w.result);
    const all = todo.reduce((a, w) => a + w.list.length, 0);
    let done = 0;
    for (const [g, w] of todo.entries()) {
      const work = fs.mkdtempSync(path.join(dir, 'join-'));
      const say = (what: string) => { s.progress = done / (all + 1); s.step = `${what} ${w.list[0].group || s.name}${todo.length > 1 ? ` (${g + 1} of ${todo.length})` : ''}…`; };
      say('Making');
      try {
        const part = (i: number) => path.join(work, `${i}.${o.kind === 'sound' ? 'wav' : 'mkv'}`);
        let next = 0;
        const worker = async () => {
          while (next < w.list.length && !job.stopped) {
            const i = next++;
            await runFfmpeg(pieceArgs(path.join(dir, s.src), w.list[i], part(i), o, s.a.hasAudio, true), { timeoutMs: Math.max(180000, (w.list[i].end - w.list[i].start) * 8000) });
            done++;
            say('Making');
          }
        };
        // all three must be finished before the folder goes
        const bad = (await Promise.allSettled([worker(), worker(), worker()])).find((r): r is PromiseRejectedResult => r.status === 'rejected');
        if (job.stopped) return;
        if (bad) throw bad.reason;
        say('Joining');
        const list = path.join(work, 'list.txt');
        fs.writeFileSync(list, w.list.map((_, i) => `file '${path.basename(part(i))}'`).join('\n'));
        const name = fresh(w.label);
        const file = path.join(outDir, name);
        await runFfmpeg(joinArgs(list, file, o), { timeoutMs: 900000 });
        w.result = { name, label: w.label, type, kind: o.kind, secs: +w.list.reduce((a, p) => a + p.end - p.start, 0).toFixed(2), size: fs.statSync(file).size, start: w.list[0].start, end: w.list[w.list.length - 1].end, group: w.list[0].group, faces: w.faces, sig: w.sig };
        show();
      } finally { fs.rmSync(work, { recursive: true, force: true }); }
      if (job.stopped) return;
    }
    if (todo.length) this.logger.log(`[Cut] "${s.name}": ${all} piece(s) joined into ${todo.length} ${o.kind}(s), ${want.length - todo.length} kept`);
  }

  private chosen(s: Session, names: unknown): CutResult[] {
    const want = Array.isArray(names) ? new Set(names.filter((x): x is string => typeof x === 'string')) : null;
    const list = s.results.filter(r => !want || want.has(r.name));
    if (!list.length) throw new BadRequestException('Pick at least one piece.');
    return list;
  }

  result(id: string, name: string) {
    const r = this.get(id).results.find(x => x.name === name);
    if (!r) throw new NotFoundException('Not found');
    return { path: path.join(DIR, id, 'out', r.name), type: r.type, name: r.name };
  }

  files(id: string, names: unknown): { title: string; files: ExportFile[] } {
    const s = this.get(id);
    const folder = exportFolder(s.name);
    // cut by person: a folder for each
    const of = (r: CutResult) => (r.group ? exportFolder(`${s.name} - ${r.group}`) : folder);
    const files: ExportFile[] = this.chosen(s, names).map(r => ({ src: path.join(DIR, id, 'out', r.name), folder: of(r), name: r.name, path: `${of(r)}/${r.name}`, type: r.type, label: r.label }));
    if (s.credit) {
      // the licence asks for a credit — it travels with the pieces
      const txt = path.join(DIR, id, 'credit.txt');
      fs.writeFileSync(txt, `Add this line to your caption when you use these:\r\n\r\n${s.credit}\r\n`);
      files.push({ src: txt, folder, name: 'Credit for your caption.txt', path: `${folder}/Credit for your caption.txt`, type: 'text/plain; charset=utf-8', label: 'Credit for your caption' });
    }
    return { title: s.name, files };
  }

  /** Pieces → your library, under one group; the AI then names and sorts them when it's available. */
  async keep(id: string, body: { names?: unknown; group?: unknown; ai?: unknown }) {
    const s = this.get(id);
    const list = this.chosen(s, body.names).filter(r => !r.saved);
    if (!list.length) return { added: 0, already: true };
    const cat = (typeof body.group === 'string' && body.group.trim().slice(0, 60)) || `Cuts: ${s.name}`;
    const ready: ReadyFile[] = list.map(r => ({
      src: path.join(DIR, id, 'out', r.name), kind: r.kind === 'video' ? 'clip' : r.kind === 'sound' ? 'sound' : 'sticker', name: r.label, cat, secs: r.secs,
      license: s.license || 'Your own file — make sure you have the rights', credit: s.credit, source: s.free ? 'free' : 'mine', id: `${r.kind === 'video' ? 'c' : 'm'}-${id.slice(0, 8)}${crypto.randomBytes(3).toString('hex')}`,
    }));
    const added = await this.fun.addReady(ready);
    const got = new Set(added.map(x => x.id));
    list.forEach((r, i) => { if (got.has(ready[i].id!)) r.saved = ready[i].id; });
    this.save(s);
    if (body.ai !== false) {
      // only pieces still called "Name 01" get a new name; the ones you named keep it
      const auto = (n: string) => n.startsWith(`${s.name} `) && /\d+$/.test(n);
      const numbered = added.filter(x => auto(x.name));
      const named = added.filter(x => !auto(x.name));
      void this.fun.sortItems(numbered, s.name, true).then(() => this.fun.sortItems(named, s.name, false)).catch(e => this.logger.warn(`[Cut] sorting: ${(e as Error).message}`));
    }
    return { added: added.length, group: cat };
  }

  remove(id: string) {
    const s = this.get(id);
    if (s.state === 'cutting' || s.state === 'preparing' || s.faces?.state === 'running') throw new BadRequestException('Still working on this file — wait for it to finish.');
    fs.rmSync(path.join(DIR, id), { recursive: true, force: true });
    this.live.delete(id);
    return { deleted: true };
  }
}
