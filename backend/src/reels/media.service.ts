import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { spawn } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { inboxFile, inboxList } from '../handoff/inbox.store';
import { commonsHits } from '../library/finder.util';
import { FilmTrailersService, MediaFile } from './film-trailers.service';
import { FunService } from './fun.service';
import { FreeTrailer, MediaItem, filmFromFile, licenceFromUrl, openLicence, parseRef, pictureType, sameFilm } from './media.util';
import { probeFromStderr } from './trailer-reel.util';
import type { Upload } from './upload.util';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const FFMPEG: string | null = (() => { try { return require('ffmpeg-static'); } catch { return null; } })();
const CUTS = path.join(process.cwd(), 'data', 'library', 'cuts');
/** pictures put on a timeline: kept, so an edit still has them tomorrow */
const PICTURES = path.join(process.cwd(), 'data', 'library', 'pictures');
const THUMBS = path.join(process.cwd(), 'data', 'library', 'thumbs');
/** trailers you save in this folder are added by themselves */
const WATCHED = process.env.CINEAI_TRAILERS_DIR || path.join(os.homedir(), 'Videos', 'CineAI Trailers');
const VIDEO = /\.(mp4|mov|m4v|webm|mkv)$/i;
const TYPES: Record<string, string> = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.flac': 'audio/flac', '.gif': 'image/gif', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const UA = { 'User-Agent': 'CineAIStudio/1.0 (desktop app)' };
const BEST = { count: 6, length: 2.5, style: 'balanced' as const };

interface CutMeta { id: string; name: string; createdAt: number; credit?: string; license?: string; a: { hasAudio: boolean }; results: Array<{ name: string; label: string; kind: 'video' | 'sound' | 'gif'; secs: number; size: number; group?: string; faces?: string[] }> }
interface Located { path: string; watch: string; name: string; credit?: string; license?: string; trailer?: NonNullable<ReturnType<FilmTrailersService['get']>> }

/** One list of everything that can go on a Reel's timeline (saved trailers, your videos, the Library, recent cuts, the phone) and the file behind each. */
@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);
  private readonly probes = new Map<string, ReturnType<typeof probeFromStderr>>();
  private importing: string | null = null;
  /** files in the watched folder that couldn't be read (not tried again until they change) */
  private readonly bad = new Map<string, string>();

  constructor(private readonly trailers: FilmTrailersService, private readonly fun: FunService) {}

  /* ───────────── the list ───────────── */

  list(q: { from?: string; kind?: string; q?: string; film?: string; limit?: string }) {
    const words = (q.q || '').toLowerCase().split(/\s+/).filter(Boolean);
    const fits = (x: MediaItem) => (!q.kind || x.kind === q.kind || (q.kind === 'gif' && x.kind === 'image')) && words.every(w => `${x.name} ${x.group} ${x.film || ''}`.toLowerCase().includes(w));
    const all: Record<string, () => MediaItem[]> = {
      trailer: () => this.saved('trailer').sort((a, b) => Number(sameFilm(b.film, q.film)) - Number(sameFilm(a.film, q.film))),
      mine: () => this.saved('mine'),
      library: () => this.library(),
      cut: () => this.cuts(),
      phone: () => inboxList().flatMap((f): MediaItem[] => (f.video ? [{ ref: `phone:${f.name}`, from: 'phone', kind: 'video', name: f.label, group: 'From the phone', secs: 0, hasAudio: true }] : [])),
    };
    if (!q.from || q.from === 'trailer') void this.watch();
    const items = (q.from && all[q.from] ? all[q.from]() : Object.values(all).flatMap(f => f())).filter(fits);
    const limit = Math.min(400, Math.max(1, Number(q.limit) || 120));
    return { items: items.slice(0, limit), total: items.length, folder: WATCHED, importing: this.importing };
  }

  private saved(keep: 'trailer' | 'mine'): MediaItem[] {
    return this.trailers.saved().filter(s => s.keep === keep).map(s => ({ ref: `trl:${s.id}`, from: keep, kind: 'video', name: s.name, group: s.film || (keep === 'mine' ? 'My videos' : 'Trailers'), secs: s.duration, hasAudio: s.hasAudio, film: s.film, clips: s.clips, bars: s.bars && s.size ? { ...s.bars, srcW: s.size.w, srcH: s.size.h } : null, credit: s.credit, license: s.license }));
  }

  private library(): MediaItem[] {
    // your own first, then what you found, then the built-in ones
    const rank = (s: string) => (s === 'mine' ? 0 : s === 'free' || s === 'giphy' ? 1 : 2);
    return this.fun.catalog().items.filter(x => x.ready).sort((a, b) => rank(a.source) - rank(b.source)).map(x => ({
      ref: `lib:${x.id}`, from: 'library', kind: x.kind === 'clip' ? 'video' : x.kind === 'sound' ? 'sound' : 'gif', name: x.name, group: x.cat, secs: x.secs || 0, hasAudio: x.kind !== 'sticker', credit: x.credit, license: x.license,
    }));
  }

  private cutMeta(id: string): CutMeta | null {
    try { return JSON.parse(fs.readFileSync(path.join(CUTS, id, 'meta.json'), 'utf8')) as CutMeta; } catch { return null; }
  }

  /** What "Cut a file" made in the last 48 hours, also by person, with their faces. */
  private cuts(): MediaItem[] {
    if (!fs.existsSync(CUTS)) return [];
    return fs.readdirSync(CUTS).map(id => this.cutMeta(id)).filter((m): m is CutMeta => !!m?.results).sort((a, b) => b.createdAt - a.createdAt)
      .flatMap(m => m.results.filter(r => fs.existsSync(path.join(CUTS, m.id, 'out', r.name))).map((r): MediaItem => ({ ref: `cut:${m.id}/${r.name}`, from: 'cut', kind: r.kind, name: r.label, group: m.name, secs: r.secs, hasAudio: m.a.hasAudio && r.kind !== 'gif', credit: m.credit, license: m.license, faces: r.faces })));
  }

  /* ───────────── the files ───────────── */

  private async locate(raw: unknown): Promise<Located | null> {
    const r = parseRef(raw);
    if (!r) return null;
    if (r.kind === 'trl') { const s = this.trailers.get(r.id); return s ? { path: s.file, watch: this.trailers.watch(r.id)!, name: s.name, credit: s.credit, license: s.license, trailer: s } : null; }
    if (r.kind === 'lib') { const f = await this.fun.forRender(r.id); return f ? { path: f.path, watch: f.path, name: f.item.name, credit: f.item.credit, license: f.item.license } : null; }
    if (r.kind === 'pic') {
      const p = path.join(PICTURES, r.id);
      if (!fs.existsSync(p)) return null;
      let about: { name?: string; credit?: string } = {};
      try { about = JSON.parse(fs.readFileSync(`${p}.json`, 'utf8')); } catch { /* no name */ }
      return { path: p, watch: p, name: about.name || 'Picture', credit: about.credit };
    }
    if (r.kind === 'phone') { try { const f = inboxFile(r.id); return { path: f.path, watch: f.path, name: f.label }; } catch { return null; } }
    const m = this.cutMeta(r.id);
    if (!('file' in r)) return null;
    const { file } = r;
    const hit = m?.results?.find(x => x.name === file);
    const p = hit && path.join(CUTS, r.id, 'out', hit.name);
    return m && hit && p && fs.existsSync(p) ? { path: p, watch: p, name: hit.label, credit: m.credit, license: m.license } : null;
  }

  private async probe(file: string) {
    const st = fs.statSync(file);
    const key = `${file}|${st.size}|${st.mtimeMs}`;
    const known = this.probes.get(key);
    if (known) return known;
    // "-i" without an output always ends in an error — the description is in the log
    const log = await this.run(['-hide_banner', '-i', file], 30000).catch((e: Error) => e.message);
    const p = probeFromStderr(log);
    if (this.probes.size > 500) this.probes.clear();
    this.probes.set(key, p);
    return p;
  }

  /** For the renderer. */
  readonly resolve = async (ref: string): Promise<MediaFile | null> => {
    const f = await this.locate(ref);
    if (!f) return null;
    if (f.trailer) return { path: f.path, name: f.name, duration: f.trailer.duration, hasAudio: f.trailer.hasAudio, size: f.trailer.size, bars: f.trailer.bars, credit: f.credit };
    const p = await this.probe(f.path);
    // a still picture / endless GIF has no length of its own
    return { path: f.path, name: f.name, duration: p.duration || 3600, hasAudio: p.hasAudio, size: p.size, credit: f.credit };
  };

  /** A copy of it for "Cut a file". */
  async forCutter(ref: unknown) {
    const f = await this.locate(ref);
    if (!f) throw new NotFoundException('That file is gone.');
    return { file: this.tmpCopy(f.path, `${f.name.replace(VIDEO, '')}${path.extname(f.path)}`), about: { license: f.license, credit: f.credit } };
  }

  async file(ref: string) {
    const f = await this.locate(ref);
    if (!f) throw new NotFoundException('That file is gone.');
    return { path: f.watch, type: TYPES[path.extname(f.watch).toLowerCase()] || 'application/octet-stream' };
  }

  /** A small picture of the moment `t`, made once. */
  async thumb(ref: string, t: number) {
    const f = await this.locate(ref);
    if (!f) throw new NotFoundException('That file is gone.');
    const st = fs.statSync(f.path);
    const at = Math.max(0, Math.min(36000, Number.isFinite(t) ? t : 0));
    fs.mkdirSync(THUMBS, { recursive: true });
    const out = path.join(THUMBS, `${crypto.createHash('sha1').update(`${f.path}|${st.size}|${st.mtimeMs}|${at.toFixed(1)}`).digest('hex')}.jpg`);
    if (!fs.existsSync(out)) {
      const tmp = out.replace('.jpg', `.${crypto.randomBytes(3).toString('hex')}.part.jpg`);
      const still = /\.(jpe?g|png|webp)$/i.test(f.path); // seeking in a picture gives nothing
      const make = (from: number) => this.run(['-hide_banner', '-loglevel', 'error', '-y', ...(still ? [] : ['-ss', from.toFixed(2)]), '-i', f.path, '-frames:v', '1', '-vf', 'scale=240:-2', '-q:v', '5', tmp], 30000).catch(() => '');
      await make(at);
      if (!fs.existsSync(tmp) && at > 0) await make(0); // past its end
      if (!fs.existsSync(tmp)) throw new NotFoundException('No picture in that file.');
      fs.renameSync(tmp, out);
    }
    return out;
  }

  /** A part of its sound as a small MP3 (`chain` = sound filters, starting with a comma). */
  async sound(ref: string, start: number, len: number, chain: string): Promise<Buffer> {
    const f = await this.locate(ref);
    if (!f) throw new NotFoundException('That file is gone.');
    const tmp = path.join(os.tmpdir(), `cineai-snd-${crypto.randomBytes(6).toString('hex')}.mp3`);
    try {
      await this.run(['-hide_banner', '-loglevel', 'error', '-y', '-ss', start.toFixed(2), '-t', len.toFixed(2), '-i', f.path, '-vn', '-af', `aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo${chain}`, '-b:a', '96k', tmp], 60000)
        .catch(() => { throw new BadRequestException('There is no sound in that part.'); });
      return fs.readFileSync(tmp);
    } finally { fs.rm(tmp, { force: true }, () => null); }
  }

  private readonly waves = new Map<string, number[]>();
  /**
   * How loud a piece of a file is, in `n` steps from 0 to 1 (the timeline draws it as a sound wave).
   * `ref` is anything the timeline points at, or `track:<id>` for a library music track.
   */
  async wave(ref: string, start: number, end: number, n: number): Promise<number[]> {
    const file = ref.startsWith('track:') ? await this.trailers.trackFile(ref.slice(6)) : (await this.resolve(ref))?.path;
    if (!file || !FFMPEG) throw new NotFoundException('That sound is gone.');
    const from = Math.max(0, Math.round(start * 10) / 10);
    const len = Math.max(0.1, Math.min(180, Math.round((end - start) * 10) / 10));
    const steps = Math.max(8, Math.min(1200, Math.round(n)));
    const key = `${file}|${from}|${len}|${steps}`;
    const known = this.waves.get(key);
    if (known) return known;
    const pcm = await new Promise<Buffer>((ok, no) => {
      const p = spawn(FFMPEG!, ['-hide_banner', '-loglevel', 'error', '-ss', String(from), '-t', String(len), '-i', file, '-vn', '-ac', '1', '-ar', '4000', '-f', 's16le', 'pipe:1'], { windowsHide: true });
      const out: Buffer[] = [];
      p.stdout.on('data', d => out.push(d));
      const timer = setTimeout(() => p.kill('SIGKILL'), 30000);
      p.on('error', e => { clearTimeout(timer); no(e); });
      p.on('close', () => { clearTimeout(timer); ok(Buffer.concat(out)); });
    });
    const samples = Math.floor(pcm.length / 2);
    const per = (len * 4000) / steps;
    const peaks = Array.from({ length: steps }, (_, i) => {
      let m = 0;
      for (let k = Math.floor(i * per); k < Math.min(samples, Math.floor((i + 1) * per)); k++) m = Math.max(m, Math.abs(pcm.readInt16LE(k * 2)));
      return Math.round((m / 32768) * 100) / 100;
    });
    if (this.waves.size > 400) this.waves.delete(this.waves.keys().next().value!);
    this.waves.set(key, peaks);
    return peaks;
  }

  private run(args: string[], ms: number) {
    return new Promise<string>((resolve, reject) => {
      if (!FFMPEG) { reject(new Error('ffmpeg is not installed')); return; }
      const p = spawn(FFMPEG, args, { windowsHide: true });
      let log = '';
      p.stderr.on('data', d => (log += String(d)));
      const timer = setTimeout(() => p.kill('SIGKILL'), ms);
      p.on('error', e => { clearTimeout(timer); reject(e); });
      p.on('close', c => { clearTimeout(timer); if (c === 0) resolve(log); else reject(new Error(log)); });
    });
  }

  /* ───────────── putting something on the timeline ───────────── */

  private tmpCopy(from: string, name: string): Upload {
    const tmp = path.join(os.tmpdir(), `cineai-up-${crypto.randomBytes(8).toString('hex')}${path.extname(from)}`);
    fs.copyFileSync(from, tmp);
    return { path: tmp, originalname: name };
  }

  /** Cuts and phone files disappear after 48 hours (and a new cut replaces the old one): the timeline gets its own copy. The rest is used as it is. */
  async use(ref: unknown): Promise<MediaItem> {
    const r = parseRef(ref);
    const f = await this.locate(ref);
    if (!r || !f) throw new NotFoundException('That file is gone — pick another.');
    const p = await this.probe(f.path);
    if ((r.kind === 'cut' || r.kind === 'phone') && p.hasVideo && VIDEO.test(f.path)) {
      const st = fs.statSync(f.path);
      const s = await this.trailers.addMine(this.tmpCopy(f.path, path.basename(f.path)), { name: f.name, origin: `${String(ref)}|${st.size}|${Math.round(st.mtimeMs)}`, credit: f.credit, license: f.license });
      return { ref: `trl:${s.id}`, from: 'mine', kind: 'video', name: s.name, group: 'My videos', secs: s.duration, hasAudio: s.hasAudio, credit: s.credit, license: s.license };
    }
    const ext = path.extname(f.path).toLowerCase();
    const still = ['.jpg', '.jpeg', '.webp'].includes(ext) || (ext === '.png' && r.kind !== 'lib');
    const gif = ext === '.gif' || (r.kind === 'lib' && (ext === '.webm' || ext === '.png'));
    const kind = still ? 'image' : gif ? 'gif' : p.hasVideo && VIDEO.test(f.path) ? 'video' : 'sound';
    return { ref: String(ref), from: r.kind === 'lib' ? 'library' : r.kind === 'trl' ? (f.trailer?.keep || 'trailer') : r.kind === 'pic' ? 'mine' : r.kind, kind, name: f.name, group: '', secs: still ? 0 : p.duration || 0, hasAudio: p.hasAudio, credit: f.credit, license: f.license, clips: f.trailer?.clips, film: f.trailer?.film };
  }

  /** A picture for the timeline, kept once (the same picture has the same name). */
  addPicture(b: Buffer, name?: string, credit?: string) {
    const type = pictureType(b);
    if (!type) throw new BadRequestException('That isn’t a JPG, PNG or WebP picture.');
    const id = `${crypto.createHash('sha1').update(b).digest('hex').slice(0, 20)}.${type}`, p = path.join(PICTURES, id);
    fs.mkdirSync(PICTURES, { recursive: true });
    if (!fs.existsSync(p)) fs.writeFileSync(p, b);
    const about = { name: String(name || 'Picture').slice(0, 100), credit: credit ? String(credit).slice(0, 200) : undefined };
    fs.writeFileSync(`${p}.json`, JSON.stringify(about));
    return { ref: `pic:${id}`, ...about };
  }

  async addMine(file: Upload, name?: string, film?: string): Promise<MediaItem> {
    const s = await this.trailers.addMine(file, { name, film });
    return { ref: `trl:${s.id}`, from: 'mine', kind: 'video', name: s.name, group: s.film || 'My videos', secs: s.duration, hasAudio: s.hasAudio, film: s.film };
  }

  /* ───────────── the watched folder ───────────── */

  /** New trailers in the folder → added and cut, one after another, in the background. */
  private async watch() {
    if (this.importing) return;
    try { fs.mkdirSync(WATCHED, { recursive: true }); } catch { return; }
    const have = new Set(this.trailers.saved().map(s => s.origin));
    const fresh = fs.readdirSync(WATCHED).flatMap(name => {
      if (!VIDEO.test(name)) return [];
      try {
        const st = fs.statSync(path.join(WATCHED, name));
        const origin = `folder:${name}|${st.size}`;
        // (a file changed seconds ago may still be downloading)
        return st.isFile() && Date.now() - st.mtimeMs > 5000 && !have.has(origin) && this.bad.get(name) !== origin ? [{ name, origin }] : [];
      } catch { return []; }
    });
    if (!fresh.length) return;
    try {
      for (const { name, origin } of fresh) {
        this.importing = `Adding “${name}” from your trailers folder…`;
        try { await this.trailers.add({ file: this.tmpCopy(path.join(WATCHED, name), name), film: filmFromFile(name), origin }, BEST); } catch (e) { this.bad.set(name, origin); this.logger.warn(`[Media] ${name}: ${(e as Error).message}`); }
      }
    } finally { this.importing = null; }
  }

  /* ───────────── free-to-use trailers ───────────── */

  /** Trailers of that film with an open licence: Wikimedia Commons and the Internet Archive (mostly older films). */
  async free(title: string, year?: string): Promise<{ items: FreeTrailer[]; failed: string[] }> {
    const name = title.replace(/\s*\(\d{4}\)\s*$/, '').replace(/["\\]/g, ' ').trim().slice(0, 100);
    if (!name) throw new BadRequestException('Which film?');
    const get = async (u: string) => { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(String(r.status)); return (await r.json()) as Record<string, unknown>; };
    const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const about = (t: string) => ` ${plain(t)} `.includes(` ${plain(name)} `) && /trailer|teaser/i.test(t);
    const failed: string[] = [];
    const commons = get(`https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=20&gsrsearch=${encodeURIComponent(`"${name}" trailer filetype:video`)}&prop=videoinfo&viprop=url|size|mime|extmetadata|derivatives&viurlwidth=320`)
      .then(b => commonsHits(b, 'video').filter(h => about(h.title) && h.secs <= 600).map((h): FreeTrailer => ({ id: h.key, site: 'Wikimedia Commons', title: h.title, license: h.license, credit: `“${h.title}”${h.creator ? ` by ${h.creator}` : ''}, ${h.license}, via Wikimedia Commons`, page: h.page, url: h.url, secs: h.secs })))
      .catch((): FreeTrailer[] => { failed.push('Wikimedia Commons'); return []; });
    const when = /^\d{4}$/.test(year || '') ? ` AND (year:${year} OR NOT year:[* TO *])` : '';
    const archive = get(`https://archive.org/advancedsearch.php?q=${encodeURIComponent(`title:("${name}") AND title:(trailer) AND mediatype:(movies) AND licenseurl:[* TO *]${when}`)}&fl[]=identifier&fl[]=title&fl[]=licenseurl&rows=15&output=json`)
      .then(b => ((b.response as { docs?: Array<Record<string, unknown>> } | undefined)?.docs || []).flatMap((d): FreeTrailer[] => {
        const license = licenceFromUrl(String(d.licenseurl || ''));
        const t = String(d.title || '').slice(0, 120);
        const id = String(d.identifier || '');
        return openLicence(license) && about(t) && /^[\w.-]+$/.test(id) ? [{ id: `archive-${id}`, site: 'Internet Archive', title: t, license, credit: `“${t}”, ${license}, via Internet Archive`, page: `https://archive.org/details/${id}` }] : [];
      }))
      .catch((): FreeTrailer[] => { failed.push('Internet Archive'); return []; });
    return { items: (await Promise.all([commons, archive])).flat(), failed };
  }

  async addFree(b: { title?: unknown; year?: unknown; id?: unknown }) {
    const title = typeof b.title === 'string' ? b.title : '';
    // looked up again here, so only something on that list can be downloaded
    const hit = (await this.free(title, typeof b.year === 'string' ? b.year : '')).items.find(x => x.id === b.id);
    if (!hit) throw new NotFoundException('That trailer isn’t available any more.');
    let url = hit.url;
    if (!url) {
      const id = hit.id.slice('archive-'.length);
      const r = await fetch(`https://archive.org/metadata/${id}/files`, { headers: UA, signal: AbortSignal.timeout(20000) });
      const files = ((await r.json()) as { result?: Array<{ name?: string; size?: string }> }).result || [];
      const mp4 = files.filter(f => /\.mp4$/i.test(f.name || '') && Number(f.size) < 600e6).sort((x, y) => Number(y.size) - Number(x.size))[0];
      if (!mp4) throw new BadRequestException('There’s no MP4 of that trailer.');
      url = `https://archive.org/download/${id}/${encodeURIComponent(mp4.name!)}`;
    }
    return this.trailers.add({ url, film: title, credit: hit.credit, license: hit.license }, BEST);
  }
}
