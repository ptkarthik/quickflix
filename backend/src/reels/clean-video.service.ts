import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { spawn } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { CutoutService } from '../library/cutout.service';
import { FaceService } from '../library/face.service';
import { runFfmpeg } from '../library/cut.service';
import { FilmTrailersService } from './film-trailers.service';
import { MediaService } from './media.service';
import { DEEP_FILTER, cleanFilter, deepFilterArgs, hasDeepFilter, rnnModel } from './voice-clean';
import { ONLY_VOICE, blendFilter, frameMe, matteSize, outSize, pictureFilter } from './clean-video.util';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const FFMPEG: string | null = (() => { try { return require('ffmpeg-static'); } catch { return null; } })();
export interface CleanWants { /** closer to you */ zoom: boolean; /** what's behind you out of focus */ blur: boolean; grain: boolean; voice: boolean }
export interface CleanJob { id: string; pct: number; step: string; done?: { ref: string; name: string; did: string[] }; error?: string }

/**
 * Your recording, cleaned: closer to you, everyone behind you out of focus, no grain, only your voice.
 * It is a new file as long as the old one, so every cut and word stays where it was. The recording itself is never changed.
 */
@Injectable()
export class CleanVideoService {
  private readonly logger = new Logger(CleanVideoService.name);
  private readonly jobs = new Map<string, CleanJob>();
  /** one at a time: it's heavy work */
  private queue: Promise<unknown> = Promise.resolve();
  private readonly running = new Map<string, string>();

  constructor(private readonly media: MediaService, private readonly trailers: FilmTrailersService, private readonly faces: FaceService, private readonly cutout: CutoutService) {}

  status(id: string): CleanJob {
    const j = this.jobs.get(id);
    if (!j) throw new BadRequestException('That clean-up is gone: the app was restarted. Start it again.');
    return j;
  }

  async start(ref: string, w: CleanWants): Promise<CleanJob> {
    const f = await this.media.resolve(ref);
    if (!f || !FFMPEG) throw new BadRequestException('That video is gone from this computer.');
    if (!w.zoom && !w.blur && !w.grain && !w.voice) throw new BadRequestException('Tick what should be cleaned.');
    const saved = this.trailers.saved().map(s => ({ ref: `trl:${s.id}`, origin: s.origin, name: s.name }));
    const own = saved.find(s => s.ref === ref);
    const origin = `clean:2|${ref}|${fs.statSync(f.path).size}|${[w.zoom, w.blur, w.grain, w.voice].map(Number).join('')}`;
    // cleaned before, or it is a cleaned one
    const before = own?.origin?.startsWith('clean:') ? own : saved.find(s => s.origin === origin);
    const id = crypto.randomBytes(6).toString('hex');
    if (before) { const j: CleanJob = { id, pct: 100, step: '', done: { ref: before.ref, name: before.name, did: [] } }; this.jobs.set(id, j); return j; }
    const now = this.running.get(origin);
    if (now && this.jobs.has(now)) return this.jobs.get(now)!;
    const j: CleanJob = { id, pct: 0, step: 'Waiting' };
    this.jobs.set(id, j); this.running.set(origin, id);
    if (this.jobs.size > 40) this.jobs.delete(this.jobs.keys().next().value!);
    const name = `${own?.name || 'My video'} (clean)`;
    this.queue = this.queue.then(() => this.make(j, f, w, name, origin)).catch(e => { j.error = e instanceof Error ? e.message : String(e); this.logger.warn(`[Clean] ${j.error}`); }).finally(() => this.running.delete(origin));
    return j;
  }

  private async make(j: CleanJob, f: { path: string; duration: number; hasAudio: boolean; size?: { w: number; h: number } | null }, w: CleanWants, name: string, origin: string) {
    if (!f.size || !f.duration) throw new BadRequestException('That video couldn’t be read.');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cineai-clean-'));
    const did: string[] = [];
    const began = Date.now();
    try {
      j.step = 'Finding you in the picture';
      const frame = w.zoom ? frameMe(await this.faces.spots(FFMPEG!, f.path, f.duration, f.size), f.size) : null;
      if (frame) did.push(`Zoomed in on you (${frame.zoom}×)`);
      const size = outSize(f.size, frame);
      j.pct = 4; j.step = 'Cleaning the picture and your voice';
      const mid = path.join(dir, 'mid.mp4'), matte = path.join(dir, 'matte.mp4'), out = path.join(dir, 'clean.mp4');
      // the sound at the same time as the picture
      const [voice] = await Promise.all([
        w.voice && f.hasAudio ? this.voice(f.path, dir) : null,
        this.picture(f.path, f.duration, pictureFilter(frame, size, w.grain), w.blur ? matteSize(size) : null, mid, matte, p => { j.pct = Math.round(4 + p * (w.blur ? 60 : 86)); }),
      ]);
      if (w.grain) did.push('Grain removed');
      if (voice) did.push('Only your voice: room and background sounds removed');
      j.step = 'Putting it together';
      const sound = voice ? ['-i', voice] : f.hasAudio ? ['-i', f.path] : [];
      const n = w.blur ? 2 : 1;
      const enc = w.blur ? ['-filter_complex', blendFilter(size), '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-g', '30', '-pix_fmt', 'yuv420p'] : ['-map', '0:v', '-c:v', 'copy'];
      const from = j.pct;
      await runFfmpeg(['-hide_banner', '-y', '-i', mid, ...(w.blur ? ['-i', matte] : []), ...sound, ...enc, ...(sound.length ? ['-map', `${n}:a:0`, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000'] : []), '-t', f.duration.toFixed(3), '-movflags', '+faststart', out],
        { timeoutMs: 30 * 60000, onErr: s => { const t = /time=(\d+):(\d+):([\d.]+)/.exec(s); if (t) j.pct = Math.min(99, Math.round(from + (99 - from) * Math.min(1, (Number(t[1]) * 3600 + Number(t[2]) * 60 + Number(t[3])) / f.duration))); } });
      if (w.blur) did.push('People and things behind you out of focus');
      const s = await this.trailers.addMine({ path: out, originalname: 'clean.mp4', size: fs.statSync(out).size }, { name, origin });
      j.done = { ref: `trl:${s.id}`, name: s.name, did }; j.pct = 100; j.step = '';
      this.logger.log(`[Clean] ${f.duration.toFixed(0)} s of video in ${Math.round((Date.now() - began) / 1000)} s: ${did.join(', ')}`);
    } finally { fs.rm(dir, { recursive: true, force: true }, () => null); }
  }

  /** The recording is read once: the cleaned picture goes to a file, a small copy goes to the cut-out, frame by frame. */
  private async picture(file: string, secs: number, vf: string, small: [number, number] | null, mid: string, matte: string, onPct: (p: number) => void) {
    const enc = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', small ? '12' : '19', '-g', '30', '-pix_fmt', 'yuv420p', '-an'];
    const onErr = (s: string) => { const t = /time=(\d+):(\d+):([\d.]+)/.exec(s); if (t) onPct(Math.min(1, (Number(t[1]) * 3600 + Number(t[2]) * 60 + Number(t[3])) / secs)); };
    if (!small) { await runFfmpeg(['-hide_banner', '-y', '-i', file, '-map', '0:v:0', '-vf', vf, ...enc, mid], { timeoutMs: 30 * 60000, onErr }); return; }
    const [w, h] = small;
    const cut = await this.cutout.stream(w, h);
    const src = spawn(FFMPEG!, ['-hide_banner', '-y', '-i', file, '-filter_complex', `[0:v:0]${vf},split[a][b];[b]scale=${w}:${h},format=rgb24[s]`, '-map', '[a]', ...enc, mid, '-map', '[s]', '-f', 'rawvideo', 'pipe:1'], { windowsHide: true });
    const dst = spawn(FFMPEG!, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${w}x${h}`, '-r', '30', '-i', 'pipe:0', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '8', '-pix_fmt', 'yuv420p', matte], { windowsHide: true });
    let log = '';
    src.stderr.on('data', (d: Buffer) => { const s = d.toString(); log = (log + s).slice(-2000); onErr(s); });
    dst.stderr.on('data', (d: Buffer) => { log = (log + d.toString()).slice(-2000); });
    dst.stdin.on('error', () => null);
    const ends = [src, dst].map(p => new Promise<number | null>(r => { p.on('close', r); p.on('error', () => r(-1)); }));
    try {
      const frame = Buffer.alloc(w * h * 3);
      let have = 0;
      for await (const chunk of src.stdout as AsyncIterable<Buffer>) {
        for (let at = 0; at < chunk.length;) {
          const take = Math.min(frame.length - have, chunk.length - at);
          chunk.copy(frame, have, at, at + take);
          have += take; at += take;
          if (have < frame.length) break;
          have = 0;
          if (!dst.stdin.write(await cut(frame))) await new Promise(r => { dst.stdin.once('drain', r); dst.once('close', r); });
        }
      }
      dst.stdin.end();
      const codes = await Promise.all(ends);
      if (codes.some(c => c !== 0)) throw new ServiceUnavailableException(log.split(/\r?\n/).filter(Boolean).pop() || 'The picture couldn’t be cleaned.');
    } finally { src.kill(); dst.kill(); }
  }

  /** The cleaned voice of a part as a small MP3, to be written down: far more words are understood without the room. null = as it is. */
  async heard(file: string, start: number, len: number): Promise<Buffer | null> {
    if (!hasDeepFilter()) return null;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cineai-heard-'));
    try {
      const wav = await this.voice(file, dir, ['-ss', String(start), '-t', String(len)]);
      const mp3 = path.join(dir, 'heard.mp3');
      await runFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', wav, '-ac', '1', '-ar', '16000', '-b:a', '64k', mp3]);
      return fs.readFileSync(mp3);
    } catch { return null; } finally { fs.rm(dir, { recursive: true, force: true }, () => null); }
  }

  private async voice(file: string, dir: string, part: string[] = []): Promise<string> {
    const src = path.join(dir, 'voice.wav'), out = path.join(dir, 'only.wav');
    await runFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', ...part, '-i', file, '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', src], { timeoutMs: 300000 });
    if (hasDeepFilter()) {
      const to = path.join(dir, 'dfn');
      fs.mkdirSync(to);
      const ok = await new Promise<boolean>(r => {
        const args = deepFilterArgs('strong', src, to).map((a, i, all) => (all[i - 1] === '-a' ? '100' : a));
        const p = spawn(DEEP_FILTER, args, { windowsHide: true, stdio: 'ignore' });
        const timer = setTimeout(() => p.kill('SIGKILL'), 15 * 60000);
        p.on('error', () => { clearTimeout(timer); r(false); });
        p.on('close', c => { clearTimeout(timer); r(c === 0); });
      });
      const clean = path.join(to, 'voice.wav');
      if (ok && fs.existsSync(clean)) { await runFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', clean, '-af', ONLY_VOICE, '-c:a', 'pcm_s16le', out], { timeoutMs: 300000 }); return out; }
    }
    await runFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-af', cleanFilter('strong', await rnnModel()), '-c:a', 'pcm_s16le', out], { timeoutMs: 600000 });
    return out;
  }
}
