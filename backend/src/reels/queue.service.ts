import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { FilmTrailersService } from './film-trailers.service';
import { MediaService } from './media.service';
import { ReelsService } from './reels.service';
import { Stop } from './encode.util';

/** queued Reels and their files live here (never in git) */
const DIR = path.join(process.cwd(), 'data', 'reel-queue');
/** finished ones are cleared after a week */
const KEEP_MS = 7 * 24 * 3600_000;

export type JobState = 'waiting' | 'making' | 'done' | 'failed' | 'stopped';
export interface Job {
  id: string; title: string; caption: string; shape: string; created: number; state: JobState;
  error?: string; seconds?: number; mb?: number; credit?: string | null; coverAt?: number | null;
  /** how many of each file it was sent with */
  files: { cards: number; pics: number; audio?: string; overlay: boolean; cover: boolean; end: boolean };
  options: Record<string, unknown>; bookend: Record<string, unknown>;
}
export interface QueueFiles { cards: Buffer[]; pics: Buffer[]; audio?: { buffer: Buffer; name: string } | null; overlay?: Buffer | null; cover?: Buffer | null; end?: Buffer | null }

/**
 * The render queue: Reels made one after another in the background, so you can go on to the next post. Each job keeps
 * everything it needs on disk (pictures, settings, cover), so it is still there after a restart.
 */
@Injectable()
export class QueueService implements OnModuleInit {
  private readonly logger = new Logger(QueueService.name);
  private running = false;
  private current: { id: string; stop: Stop } | null = null;

  constructor(private readonly trailers: FilmTrailersService, private readonly reels: ReelsService, private readonly media: MediaService) {}

  onModuleInit() {
    fs.mkdirSync(DIR, { recursive: true });
    // made when the backend stopped: made again; old finished ones go
    for (const j of this.all()) {
      if (j.state === 'making') this.save({ ...j, state: 'waiting' });
      else if (j.state !== 'waiting' && Date.now() - j.created > KEEP_MS) fs.rmSync(this.dir(j.id), { recursive: true, force: true });
    }
    void this.next();
  }

  private dir(id: string) { if (!/^[a-z0-9]{12}$/.test(id)) throw new NotFoundException('No such Reel.'); return path.join(DIR, id); }
  private save(j: Job) { fs.writeFileSync(path.join(this.dir(j.id), 'job.json'), JSON.stringify(j)); }
  private read(id: string): Job | null { try { return JSON.parse(fs.readFileSync(path.join(this.dir(id), 'job.json'), 'utf8')) as Job; } catch { return null; } }
  private all(): Job[] {
    let ids: string[] = [];
    try { ids = fs.readdirSync(DIR); } catch { /* none yet */ }
    return ids.flatMap(id => { try { const j = this.read(id); return j ? [j] : []; } catch { return []; } }).sort((a, b) => b.created - a.created);
  }

  add(input: { title?: string; caption?: string; options: Record<string, unknown>; bookend: Record<string, unknown> } & QueueFiles): Job {
    if (!input.cards.length && !Array.isArray(input.options.sequence)) throw new BadRequestException('Nothing to make.');
    if (this.all().filter(j => j.state === 'waiting').length >= 20) throw new BadRequestException('20 Reels are already waiting — let some finish first.');
    const id = crypto.randomBytes(6).toString('hex');
    const dir = path.join(DIR, id);
    fs.mkdirSync(dir, { recursive: true });
    input.cards.forEach((b, i) => fs.writeFileSync(path.join(dir, `card${i}.jpg`), b));
    input.pics.forEach((b, i) => fs.writeFileSync(path.join(dir, `pic${i}.png`), b));
    const audio = input.audio ? `music${path.extname(input.audio.name || '').toLowerCase().replace(/[^.a-z0-9]/g, '') || '.mp3'}` : undefined;
    if (input.audio && audio) fs.writeFileSync(path.join(dir, audio), input.audio.buffer);
    if (input.overlay) fs.writeFileSync(path.join(dir, 'overlay.png'), input.overlay);
    if (input.cover) fs.writeFileSync(path.join(dir, 'cover.jpg'), input.cover);
    if (input.end) fs.writeFileSync(path.join(dir, 'end.jpg'), input.end);
    const job: Job = {
      id, title: (input.title || 'Reel').slice(0, 120), caption: (input.caption || '').slice(0, 5000), shape: typeof input.options.shape === 'string' ? input.options.shape : '9:16', created: Date.now(), state: 'waiting',
      files: { cards: input.cards.length, pics: input.pics.length, audio, overlay: !!input.overlay, cover: !!input.cover, end: !!input.end },
      options: input.options, bookend: input.bookend,
    };
    this.save(job);
    void this.next();
    return job;
  }

  list() {
    const now = this.trailers.progress();
    return this.all().map(j => ({ ...j, options: undefined, bookend: undefined, files: undefined, step: j.id === this.current?.id ? now?.step || 'Starting' : undefined }));
  }
  get(id: string) { const j = this.read(id); if (!j) throw new NotFoundException('No such Reel.'); return j; }
  file(id: string) {
    const j = this.get(id);
    const f = path.join(this.dir(id), 'reel.mp4');
    if (j.state !== 'done' || !fs.existsSync(f)) throw new NotFoundException('This Reel isn’t ready.');
    return f;
  }
  /** stop it (when it's being made) and take it out of the queue */
  remove(id: string) {
    if (this.current?.id === id) this.current.stop.stop();
    fs.rmSync(this.dir(id), { recursive: true, force: true });
    return { removed: id };
  }
  /** a failed or stopped one, once more */
  retry(id: string) {
    const j = this.get(id);
    if (j.state === 'making' || j.state === 'waiting') return j;
    this.save({ ...j, state: 'waiting', error: undefined });
    void this.next();
    return this.get(id);
  }

  /** one at a time, oldest first */
  private async next() {
    if (this.running) return;
    this.running = true;
    try {
      for (;;) {
        const j = this.all().filter(x => x.state === 'waiting').sort((a, b) => a.created - b.created)[0];
        if (!j) return;
        await this.make(j);
      }
    } finally { this.running = false; }
  }

  private async make(j: Job) {
    const dir = this.dir(j.id);
    const stop = new Stop();
    this.current = { id: j.id, stop };
    this.save({ ...j, state: 'making' });
    const read = (n: string) => fs.readFileSync(path.join(dir, n));
    try {
      const r = await this.trailers.render({
        cards: Array.from({ length: j.files.cards }, (_, i) => read(`card${i}.jpg`)),
        pics: Array.from({ length: j.files.pics }, (_, i) => read(`pic${i}.png`)),
        audio: j.files.audio ? { buffer: read(j.files.audio), name: j.files.audio } : null,
        overlay: j.files.overlay ? read('overlay.png') : null,
        options: j.options, media: this.media.resolve, stop,
      });
      let mp4 = r.mp4;
      let seconds = r.seconds;
      let coverAt = r.coverAt;
      if ((j.files.cover || j.files.end) && !stop.stopped) {
        const b = await this.reels.bookend({ reel: { buffer: mp4 }, cover: j.files.cover ? { buffer: read('cover.jpg') } : null, end: j.files.end ? { buffer: read('end.jpg') } : null, options: { ...j.bookend, shape: j.options.shape, fps: j.options.fps } });
        mp4 = b.mp4; seconds = b.seconds; coverAt = b.coverAt ?? coverAt;
      }
      if (!fs.existsSync(dir)) return; // removed while it was made
      fs.writeFileSync(path.join(dir, 'reel.mp4'), mp4);
      this.save({ ...this.get(j.id), state: 'done', seconds, coverAt, credit: r.credit, mb: Math.round((mp4.length / 1e6) * 10) / 10 });
      this.logger.log(`[Queue] made “${j.title}” (${seconds.toFixed(1)} s)`);
    } catch (e) {
      if (!fs.existsSync(dir)) return;
      const msg = (e as Error).message || 'Failed';
      this.save({ ...this.get(j.id), state: stop.stopped || /^Stopped/.test(msg) ? 'stopped' : 'failed', error: msg === 'TRAILER_GONE' ? 'A trailer was added before the backend restarted. Open the post, make the Reel again.' : msg });
      this.logger.warn(`[Queue] “${j.title}” failed: ${msg}`);
    } finally { this.current = null; }
  }
}
