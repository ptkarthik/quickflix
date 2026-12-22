import { keepFile } from './keep-file.util';
import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { spawn } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { unzipSync } from 'fflate';
import { OttAiService } from '../ott/ott-ai.service';
import { Upload, placeUpload } from './upload.util';
import { ExportFile, PACK_MANIFEST, PackEntry, exportFolder, exportName, fixName, readManifest, writeZip } from './zip.util';
import {
  FunItem, isOwn, GiphyHit, KENNEY_PACKS, MOOD_IDS, Mood, NOTO_API, NotoIcon, SOUND_MOODS, STICKER_MOODS, SYNTH,
  FREESOUND_QUERIES, GIF_QUERIES, PACK_PROMPT, TAG_PROMPT, clipPieces, clipStoreArgs, dropRoute, packPieces, parseBlacks, parseScenes, parseSilences, readPackTags, freesoundHits, giphyHits, kenneyEntry, matchingHits, notoEntry, notoGifUrl, stickerArgs, synthArgs,
} from './fun.util';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const FFMPEG: string | null = (() => { try { return require('ffmpeg-static'); } catch { return null; } })();
const DIR = path.join(process.cwd(), 'data', 'fun');
const SOUNDS = path.join(DIR, 'sounds');
const STICKERS = path.join(DIR, 'stickers');
const CLIPS = path.join(DIR, 'clips');
/** files dropped into the storage wait here for their turn */
const INBOX = path.join(DIR, 'inbox');
const DROP_EXT = ['.mp3', '.ogg', '.wav', '.m4a', '.aac', '.opus', '.flac', '.gif', '.png', '.jpg', '.jpeg', '.webp', '.webm', '.mp4', '.mov', '.mkv', '.avi', '.3gp', '.zip'];
export interface DropJob { id: string; name: string; state: 'waiting' | 'running' | 'done' | 'error'; step: string; done: number; total: number; added: number; error?: string }
const CATALOG = path.join(DIR, 'catalog.json');
const SOUND_EXT = ['.mp3', '.ogg', '.wav', '.m4a', '.aac', '.opus', '.flac'];
const STICKER_EXT = ['.gif', '.png', '.jpg', '.jpeg', '.webp', '.webm', '.mp4', '.mov'];

/** A finished file (cut, or found in the free media finder) to put in the library as it is. */
export interface ReadyFile { src: string; kind: 'clip' | 'sound' | 'sticker'; name: string; cat: string; license: string; source?: FunItem['source']; credit?: string; secs?: number; mood?: string; tags?: string[]; id?: string }

export interface FunStatus { state: 'idle' | 'running' | 'done' | 'error'; step: string; done: number; total: number; error?: string }

/**
 * The Reel "fun library" on this computer (backend/data/fun — not in git):
 * our own synthesised comedy sounds, Kenney's CC0 sound packs, Google's animated emoji (CC BY 4.0) and your own uploads.
 * Downloaded once (Download library), then everything works offline.
 */
@Injectable()
export class FunService {
  private readonly logger = new Logger(FunService.name);
  private items: FunItem[] | null = null;
  private status: FunStatus = { state: 'idle', step: '', done: 0, total: 0 };
  /** the storage: files dropped in, sorted one after another */
  private jobs: DropJob[] = [];
  private queue: Array<{ job: DropJob; src: string }> = [];
  private draining = false;
  private fetching = new Map<string, Promise<void>>();

  constructor(private readonly ai: OttAiService) {}

  /** New built-in sounds (added in an update) are made on start, without pressing "Download library" again. */
  onModuleInit() {
    if (!FFMPEG) return;
    // every meme clip of yours also gives a short sound (its punchline) — made once, in the background
    setTimeout(() => { this.clipSoundsAll().catch(e => this.logger.warn(`[Fun] clip sounds: ${(e as Error).message}`)); }, 5000);
    const have = new Set(this.load().map(x => x.id));
    if (!have.size || SYNTH.every(d => have.has(d.id) && fs.existsSync(path.join(SOUNDS, `${d.id}.mp3`)))) return;
    void (async () => {
      fs.mkdirSync(SOUNDS, { recursive: true });
      const added: FunItem[] = [];
      for (const d of SYNTH) {
        const file = `sounds/${d.id}.mp3`;
        const out = path.join(DIR, file);
        try {
          if (!fs.existsSync(out)) {
            const raw = path.join(SOUNDS, `${d.id}.raw.mp3`);
            await this.ffmpeg(synthArgs(d, raw));
            await this.levelSound(raw, out);
            fs.rmSync(raw, { force: true });
          }
          if (!have.has(d.id)) added.push({ id: d.id, kind: 'sound', name: d.name, cat: d.cat || 'Comedy classics', tags: d.tags, file, source: 'synth', license: 'Made in CineAI Studio — free to use' });
        } catch (e) { this.logger.warn(`[Fun] sound ${d.id}: ${(e as Error).message}`); }
      }
      if (added.length) { this.upsert(added); this.logger.log(`[Fun] ${added.length} new built-in sound(s) added`); }
    })();
  }

  private load(): FunItem[] {
    if (this.items) return this.items;
    try { this.items = JSON.parse(fs.readFileSync(CATALOG, 'utf8')) as FunItem[]; } catch { this.items = []; }
    // names saved before upload names were read as UTF-8 ("ðŸ”¥ 15+ Trending" → "🔥 15+ Trending") — repaired once
    let fixed = 0;
    for (const x of this.items) { const c = fixName(x.cat), n = fixName(x.name); if (c !== x.cat || n !== x.name) { x.cat = c; x.name = n; fixed++; } }
    if (fixed) { this.save(); this.logger.log(`[Fun] repaired ${fixed} garbled name(s)`); }
    return this.items;
  }

  private save() {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(`${CATALOG}.part`, JSON.stringify(this.items || []));
    fs.renameSync(`${CATALOG}.part`, CATALOG);
  }

  private upsert(list: FunItem[]) {
    const all = this.load();
    const byId = new Map(all.map(x => [x.id, x]));
    for (const x of list) byId.set(x.id, x);
    this.items = [...byId.values()];
    this.save();
  }

  private ffmpeg(args: string[], timeoutMs = 60000) {
    return new Promise<string>((resolve, reject) => {
      const p = spawn(FFMPEG!, args, { windowsHide: true });
      let err = '';
      p.stderr.on('data', d => (err += d.toString()));
      const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('ffmpeg timed out')); }, timeoutMs);
      p.on('error', e => { clearTimeout(timer); reject(e); });
      p.on('close', code => { clearTimeout(timer); if (code === 0) resolve(err); else reject(new Error(err.split(/\r?\n/).filter(Boolean).pop() || `ffmpeg ${code}`)); });
    });
  }

  /** Bring a sound's loudest peak to -3 dB so every effect is about as loud as the others. */
  private async levelSound(src: string, out: string) {
    const st = await this.ffmpeg(['-hide_banner', '-nostats', '-i', src, '-af', 'volumedetect', '-f', 'null', '-']);
    const max = Number(/max_volume:\s*(-?[\d.]+)/.exec(st)?.[1] ?? 0);
    const gain = Math.max(-20, Math.min(30, -3 - max));
    await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-af', `volume=${gain.toFixed(1)}dB,aresample=48000`, '-ac', '2', '-b:a', '160k', out]);
  }

  /* ───────────── catalog for the editor ───────────── */

  catalog() {
    const items = this.load().map(x => ({ ...x, ready: fs.existsSync(path.join(DIR, x.file)) }));
    return {
      status: this.status,
      counts: { sounds: items.filter(x => x.kind === 'sound').length, stickers: items.filter(x => x.kind === 'sticker').length, clips: items.filter(x => x.kind === 'clip').length },
      items,
      // your own uploads / GIPHY picks tagged with a mood come first, so the AI uses them before the built-in ones
      moods: MOOD_IDS.map(m => {
        // your uploads first, then the real recorded Indian sounds (Freesound), then the built-in ones
        const rank = (x: FunItem) => (isOwn(x) ? 0 : 1);
        const mine = items.filter(x => (isOwn(x) || x.source === 'freesound') && x.tags.includes(m)).sort((a, b) => rank(a) - rank(b));
        return {
          id: m,
          stickers: [...mine.filter(x => x.kind === 'sticker').map(x => x.id), ...(STICKER_MOODS[m] || []).map(cp => `e-${cp}`)],
          sounds: [...mine.filter(x => x.kind === 'sound').map(x => x.id), ...(SOUND_MOODS[m] || [])],
        };
      }),
      giphy: !!process.env.GIPHY_API_KEY,
      freesound: !!process.env.FREESOUND_API_KEY,
      freesoundCount: items.filter(x => x.source === 'freesound').length,
    };
  }

  getStatus() { return this.status; }

  /**
   * Library items to export, numbered in the order given: "01 - Name.mp4" (+ "01 - Name (sound).mp3", a clip's sound,
   * when asked). Pick by ids (anything you ticked: clips, sounds, GIFs, stickers) or by group (in the order they were cut).
   */
  private listExport(sel: { ids?: string[]; group?: string }, withSounds: boolean): Array<ExportFile & { item: FunItem }> {
    const all = this.load();
    const byId = new Map(all.map(x => [x.id, x]));
    const list = (sel.ids?.length
      ? [...new Set(sel.ids)].map(id => byId.get(id)).filter((x): x is FunItem => !!x)
      : all.filter(x => isOwn(x) && (x.kind === 'clip' || x.kind === 'sound') && (sel.group === '*' ? x.kind === 'clip' : x.cat === sel.group)).sort((a, b) => a.id.localeCompare(b.id)))
      .filter(x => fs.existsSync(path.join(DIR, x.file)) || x.source === 'noto')
      .slice(0, 1000);
    // one folder per source — the video / pack it was cut from ("15+ Trending Sound Effects"), "My uploads", "Stickers"…
    // a clip's sound goes in the clip's folder
    const folderOf = (x: FunItem): string => {
      if (x.kind === 'sound' && x.id.endsWith('-snd')) { const c = byId.get(x.id.slice(0, -4)); if (c) return folderOf(c); }
      const cat = fixName(x.cat || '').replace(/^(Clips|Pack|Sounds|GIFs):\s*/i, '').trim();
      return exportFolder(cat || (x.kind === 'clip' ? 'My clips' : x.kind === 'sound' ? 'My sounds' : 'Stickers'));
    };
    const groups = new Map<string, FunItem[]>();
    for (const x of list) groups.set(folderOf(x), [...(groups.get(folderOf(x)) || []), x]);
    const TYPE: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', png: 'image/png', gif: 'image/gif', jpg: 'image/jpeg', webp: 'image/webp' };
    const out: Array<ExportFile & { item: FunItem }> = [];
    for (const [folder, items] of groups) {
      // numbered inside each folder, in the order you picked them
      const width = Math.max(2, String(items.length).length);
      items.forEach((x, i) => {
        const ext = path.extname(x.file).slice(1).toLowerCase() || 'bin';
        const name = exportName(i + 1, fixName(x.name), ext, width);
        out.push({ src: path.join(DIR, x.file), folder, name, path: `${folder}/${name}`, type: TYPE[ext] || 'application/octet-stream', label: fixName(x.name), item: x });
        const snd = x.kind === 'clip' && withSounds ? byId.get(FunService.clipSoundId(x.id)) : null;
        if (snd && fs.existsSync(path.join(DIR, snd.file))) {
          const sn = exportName(i + 1, `${fixName(x.name)} (sound)`, 'mp3', width);
          out.push({ src: path.join(DIR, snd.file), folder, name: sn, path: `${folder}/${sn}`, type: 'audio/mpeg', label: `${fixName(x.name)} — sound`, item: snd });
        }
      });
    }
    return out;
  }

  /**
   * The same list as files every phone can open: animated stickers become real GIFs (the library keeps them as WebM),
   * OGG / WAV sounds become MP3. Converted copies are kept, so the next export is instant.
   */
  async exportFiles(sel: { ids?: string[]; group?: string }, withSounds: boolean): Promise<Array<ExportFile & { item: FunItem }>> {
    const list = this.listExport(sel, withSounds);
    const dir = path.join(DIR, 'phone');
    fs.mkdirSync(dir, { recursive: true });
    const swap = (f: ExportFile, ext: string, type: string, src: string) => { f.name = f.name.replace(/\.[^.]+$/, `.${ext}`); f.path = `${f.folder}/${f.name}`; f.type = type; f.src = src; };
    const ok: boolean[] = [];
    let next = 0;
    const worker = async () => {
      while (next < list.length) {
        const i = next++;
        const f = list[i];
        try {
          if (!fs.existsSync(f.src)) await this.file(f.item.id); // an animated emoji that isn't on this computer yet
          const ext = path.extname(f.src).toLowerCase();
          if (ext === '.webm' && FFMPEG) {
            const out = path.join(dir, `${f.item.id}.gif`);
            if (!fs.existsSync(out)) await this.convert(out, o => ['-c:v', 'libvpx-vp9', '-i', f.src, '-an', '-filter_complex',
              '[0:v]fps=15,split[a][b];[a]palettegen=reserve_transparent=1[p];[b][p]paletteuse=alpha_threshold=128[v]', '-map', '[v]', '-loop', '0', o]);
            swap(f, 'gif', 'image/gif', out);
          } else if ((ext === '.ogg' || ext === '.wav') && FFMPEG) {
            const out = path.join(dir, `${f.item.id}.mp3`);
            if (!fs.existsSync(out)) await this.convert(out, o => ['-i', f.src, '-vn', '-ac', '2', '-ar', '48000', '-b:a', '192k', o]);
            swap(f, 'mp3', 'audio/mpeg', out);
          }
          ok[i] = true;
        } catch (e) { this.logger.warn(`[Fun] export ${f.item.id}: ${(e as Error).message}`); }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    return list.filter((_, i) => ok[i]);
  }

  /** Written next to its final name first, so a half-made file is never taken for a finished one. */
  private async convert(out: string, args: (tmp: string) => string[]) {
    const tmp = out.replace(/(\.[^.]+)$/, `.${crypto.randomBytes(3).toString('hex')}.part$1`);
    try {
      await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', ...args(tmp)], 120000);
      keepFile(tmp, out);
    } finally { fs.rmSync(tmp, { force: true }); }
  }

  /** The export as one ZIP (a temporary file — delete it after sending). */
  async exportZip(sel: { ids?: string[]; group?: string }, withSounds: boolean, title?: string): Promise<{ path: string; name: string; count: number }> {
    const files = await this.exportFiles(sel, withSounds);
    if (!files.length) throw new NotFoundException('Nothing to export — pick some items first.');
    fs.mkdirSync(path.join(DIR, 'tmp'), { recursive: true });
    const out = path.join(DIR, 'tmp', `export-${crypto.randomBytes(4).toString('hex')}.zip`);
    // names, groups, moods and licences travel along: add this ZIP to a library (here or on another computer) and everything is as it was
    const manifest = `${out}.json`;
    const entries: PackEntry[] = files.map(f => ({ path: f.path, id: f.item.id, kind: f.item.kind, name: f.item.name, cat: f.item.cat, tags: f.item.tags, license: f.item.license, source: f.item.source, credit: f.item.credit, secs: f.item.secs }));
    fs.writeFileSync(manifest, JSON.stringify({ app: 'cineai-library', version: 1, items: entries }, null, 1));
    try { await writeZip(out, [...files.map(f => ({ src: f.src, name: f.path })), { src: manifest, name: PACK_MANIFEST }]); } finally { fs.rmSync(manifest, { force: true }); }
    const base = (title || (sel.group === '*' ? 'My clips' : sel.group?.replace(/^(Clips|Pack): /, '')) || 'library-export').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'library-export';
    return { path: out, name: `${base}.zip`, count: files.length };
  }

  /** A library file on disk (a sticker that isn't downloaded yet is fetched now). */
  async file(id: string, thumb = false): Promise<{ path: string; type: string }> {
    const it = this.load().find(x => x.id === id);
    if (!it) throw new NotFoundException('Not in the library');
    let file = path.join(DIR, it.file);
    if (it.kind === 'sticker' && !fs.existsSync(file) && it.source === 'noto') await this.fetchSticker(it.id.slice(2));
    if (thumb && (it.kind === 'sticker' || it.kind === 'clip')) {
      const t = file.replace(/\.(webm|png|mp4)$/, '.thumb.png');
      if (fs.existsSync(t)) file = t;
    }
    if (!fs.existsSync(file)) throw new NotFoundException('File missing — press Download library again.');
    const ext = path.extname(file).toLowerCase();
    const type = ext === '.mp4' ? 'video/mp4' : ext === '.webm' ? 'video/webm' : ext === '.png' ? 'image/png' : ext === '.ogg' ? 'audio/ogg' : ext === '.wav' ? 'audio/wav' : 'audio/mpeg';
    return { path: file, type };
  }

  /** For the renderer: file + whether it's a moving sticker. */
  async forRender(id: string) {
    const it = this.load().find(x => x.id === id);
    if (!it) return null;
    const f = await this.file(id).catch(() => null);
    return f ? { item: it, path: f.path, video: f.path.endsWith('.webm') } : null;
  }

  /* ───────────── download everything (background) ───────────── */

  start() {
    if (!FFMPEG) throw new ServiceUnavailableException('ffmpeg is not installed (npm i ffmpeg-static in backend).');
    if (this.status.state === 'running') return this.status;
    this.status = { state: 'running', step: 'Starting…', done: 0, total: 0 };
    this.downloadAll().then(
      () => { this.status = { ...this.status, state: 'done', step: 'Library ready' }; },
      e => { this.logger.warn(`[Fun] library download failed: ${(e as Error).message}`); this.status = { ...this.status, state: 'error', error: (e as Error).message }; },
    );
    return this.status;
  }

  private async downloadAll() {
    fs.mkdirSync(SOUNDS, { recursive: true });
    fs.mkdirSync(STICKERS, { recursive: true });

    // 1. our own comedy sounds
    this.status = { ...this.status, step: 'Making the comedy sounds', done: 0, total: SYNTH.length };
    const synth: FunItem[] = [];
    for (const d of SYNTH) {
      const file = `sounds/${d.id}.mp3`;
      const out = path.join(DIR, file);
      if (!fs.existsSync(out)) {
        const raw = path.join(SOUNDS, `${d.id}.raw.mp3`);
        await this.ffmpeg(synthArgs(d, raw));
        await this.levelSound(raw, out);
        fs.rmSync(raw, { force: true });
      }
      synth.push({ id: d.id, kind: 'sound', name: d.name, cat: d.cat || 'Comedy classics', tags: d.tags, file, source: 'synth', license: 'Made in CineAI Studio — free to use' });
      this.status.done++;
    }
    this.upsert(synth);

    // 2. Kenney CC0 sound packs (official download link, one zip per pack)
    this.status = { ...this.status, step: 'Downloading Kenney sound packs (CC0)', done: 0, total: KENNEY_PACKS.length };
    for (const pack of KENNEY_PACKS) {
      const have = this.load().some(x => x.id.startsWith(`k-${pack.slug}-`));
      if (!have) {
        try {
          const zip = await this.kenneyZip(pack.slug);
          const files = unzipSync(new Uint8Array(zip));
          const list: FunItem[] = [];
          for (const [name, data] of Object.entries(files)) {
            const e = kenneyEntry(pack, name);
            if (!e || !data.length) continue;
            const file = `sounds/${e.id}${path.extname(name).toLowerCase()}`;
            fs.writeFileSync(path.join(DIR, file), data);
            list.push({ ...e, file });
          }
          this.upsert(list);
          this.logger.log(`[Fun] Kenney ${pack.slug}: ${list.length} sounds`);
        } catch (e) {
          this.logger.warn(`[Fun] Kenney ${pack.slug} skipped: ${(e as Error).message}`);
        }
        await new Promise(r => setTimeout(r, 800)); // be gentle with their site
      }
      this.status.done++;
    }

    // 3. Google Noto animated emoji (CC BY 4.0)
    this.status = { ...this.status, step: 'Listing animated emoji', done: 0, total: 0 };
    const res = await fetch(NOTO_API, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`Emoji list: HTTP ${res.status}`);
    const icons = ((await res.json()) as { icons?: NotoIcon[] }).icons || [];
    const entries = icons.map(notoEntry).filter((x): x is Omit<FunItem, 'file'> => !!x).map(x => ({ ...x, file: `stickers/${x.id}.webm` }));
    this.upsert(entries);
    // mood stickers first, then by popularity (the API's order)
    const moodIds = new Set(Object.values(STICKER_MOODS).flat());
    const order = [...entries].sort((a, b) => Number(moodIds.has(b.id.slice(2))) - Number(moodIds.has(a.id.slice(2))));
    this.status = { ...this.status, step: 'Downloading animated emoji', done: 0, total: order.length };
    let next = 0;
    const gone = new Set<string>();
    const worker = async () => {
      while (next < order.length) {
        const it = order[next++];
        try { await this.fetchSticker(it.id.slice(2)); } catch (e) {
          if (/HTTP 404/.test((e as Error).message)) gone.add(it.id); // Google has no animation for this one
          else this.logger.warn(`[Fun] emoji ${it.id}: ${(e as Error).message}`);
        }
        this.status.done++;
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (gone.size) { this.items = this.load().filter(x => !gone.has(x.id)); this.save(); }
    this.logger.log(`[Fun] library ready: ${this.catalog().counts.sounds} sounds, ${this.catalog().counts.stickers} stickers`);
  }

  private async kenneyZip(slug: string): Promise<ArrayBuffer> {
    const id = Buffer.from(`assets/${slug}`).toString('hex');
    for (let k = 0; k < 4; k++) {
      await fetch(`https://kenney.nl/assets/${slug}`, { signal: AbortSignal.timeout(30000) }).catch(() => null);
      const r = await fetch(`https://kenney.nl/download-link/${id}`, { headers: { referer: `https://kenney.nl/assets/${slug}` }, signal: AbortSignal.timeout(30000) });
      const url = ((await r.json().catch(() => ({}))) as { url?: string }).url;
      if (url) {
        const z = await fetch(url, { signal: AbortSignal.timeout(120000) });
        if (!z.ok) throw new Error(`HTTP ${z.status}`);
        return z.arrayBuffer();
      }
      await new Promise(res => setTimeout(res, 3000));
    }
    throw new Error('no download link');
  }

  /** One animated emoji: 512 px GIF from Google → 360 px WebM with transparency + a small PNG. */
  private fetchSticker(cp: string): Promise<void> {
    const webm = path.join(STICKERS, `e-${cp}.webm`);
    if (fs.existsSync(webm)) return Promise.resolve();
    const running = this.fetching.get(cp);
    if (running) return running;
    const job = (async () => {
      fs.mkdirSync(STICKERS, { recursive: true });
      const r = await fetch(notoGifUrl(cp), { signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const gif = path.join(STICKERS, `e-${cp}.gif`);
      fs.writeFileSync(gif, Buffer.from(await r.arrayBuffer()));
      try {
        await this.ffmpeg(stickerArgs(gif, `${webm}.part.webm`, path.join(STICKERS, `e-${cp}.thumb.png`)), 90000);
        keepFile(`${webm}.part.webm`, webm);
      } finally {
        fs.rmSync(gif, { force: true });
      }
    })().finally(() => this.fetching.delete(cp));
    this.fetching.set(cp, job);
    return job;
  }

  /* ───────────── your own sounds / stickers ───────────── */

  async addMine(file: { buffer: Buffer; originalname?: string }, name?: string, extra: { mood?: string; source?: 'mine' | 'giphy'; cat?: string; license?: string; /** fixed id (GIPHY items keep GIPHY's id) */ id?: string; width?: number } = {}) {
    if (!FFMPEG) throw new ServiceUnavailableException('ffmpeg is not installed.');
    const ext = path.extname(file.originalname || '').toLowerCase();
    const isSound = SOUND_EXT.includes(ext);
    if (!isSound && !STICKER_EXT.includes(ext)) throw new BadRequestException('Use a sound (MP3, WAV, OGG, M4A) or a sticker (GIF, PNG, WebP, WebM, MP4).');
    const id = extra.id || `m-${crypto.randomBytes(5).toString('hex')}`;
    const tmp = path.join(DIR, `${id}.${crypto.randomBytes(3).toString('hex')}.upload${ext}`);
    fs.mkdirSync(SOUNDS, { recursive: true });
    fs.mkdirSync(STICKERS, { recursive: true });
    fs.writeFileSync(tmp, file.buffer);
    const title = (name || path.basename(fixName(file.originalname || '') || 'My file', ext)).slice(0, 60);
    try {
      let rel: string;
      if (isSound) {
        rel = `sounds/${id}.mp3`;
        // keep it short: a sound effect, not a song
        const cut = path.join(DIR, `${id}.cut.mp3`);
        await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', tmp, '-t', '15', '-vn', cut]);
        await this.levelSound(cut, path.join(DIR, rel));
        fs.rmSync(cut, { force: true });
      } else if (['.png', '.jpg', '.jpeg'].includes(ext)) {
        rel = `stickers/${id}.png`;
        await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', tmp, '-vf', 'scale=360:-2', '-frames:v', '1', path.join(DIR, rel)]);
        await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', tmp, '-vf', 'scale=128:-2', '-frames:v', '1', path.join(STICKERS, `${id}.thumb.png`)]);
      } else {
        rel = `stickers/${id}.webm`;
        const a = stickerArgs(tmp, path.join(DIR, rel), path.join(STICKERS, `${id}.thumb.png`), extra.width || 480);
        a.splice(a.indexOf('-i'), 0, '-t', '6'); // stickers are short
        await this.ffmpeg(a, 120000).catch(async () => {
          // still image / first frame only (e.g. a static WebP)
          await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', tmp, '-vf', 'scale=360:-2', '-frames:v', '1', path.join(STICKERS, `${id}.png`)]);
          rel = `stickers/${id}.png`;
          fs.copyFileSync(path.join(DIR, rel), path.join(STICKERS, `${id}.thumb.png`));
        });
      }
      const mood = (MOOD_IDS as readonly string[]).includes(extra.mood || '') ? [extra.mood as Mood] : [];
      const it: FunItem = { id, kind: isSound ? 'sound' : 'sticker', name: title, cat: extra.cat || 'My uploads', tags: ['mine', ...mood], file: rel, source: extra.source || 'mine', license: extra.license || 'Your own file — make sure you have the rights' };
      // no mood chosen → the AI listens to it (or looks at it) and sorts it: your upload is then used by itself at fitting moments
      if (!mood.length && !extra.source) {
        const tag = await this.autoTag(isSound ? path.join(DIR, rel) : path.join(STICKERS, `${id}.thumb.png`), isSound ? 'sound' : 'picture', file.originalname || title).catch(() => null);
        if (tag?.mood) it.tags.push(tag.mood);
        if (tag?.name && !name) it.name = tag.name;
      }
      this.upsert([it]);
      return { ...it, ready: true };
    } catch (e) {
      throw new BadRequestException(`That file couldn’t be read: ${(e as Error).message}`);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }

  /* ───────────── finished files: cuts and free finds ───────────── */

  /** Puts finished files in the library as they are (nothing is cut or shortened). Returns the new items. */
  async addReady(files: ReadyFile[], onEach?: (done: number) => void): Promise<FunItem[]> {
    if (!FFMPEG) throw new ServiceUnavailableException('ffmpeg is not installed.');
    for (const d of [SOUNDS, STICKERS, CLIPS]) fs.mkdirSync(d, { recursive: true });
    const added: FunItem[] = [];
    const stamp = crypto.randomBytes(3).toString('hex');
    for (const [i, f] of files.entries()) {
      const id = f.id && /^[\w-]{3,90}$/.test(f.id) ? f.id : `${f.kind === 'clip' ? 'c' : 'm'}-${stamp}${String(i + 1).padStart(3, '0')}`;
      const moods = [...new Set([f.mood || '', ...(f.tags || [])])].filter(t => (MOOD_IDS as readonly string[]).includes(t)).slice(0, 1);
      const it: FunItem = {
        id, kind: f.kind, name: (f.name || 'My file').slice(0, 60), cat: f.cat.slice(0, 80) || 'My uploads',
        tags: [...new Set(['mine', ...(f.kind === 'clip' ? ['clip'] : []), ...(f.tags || []).filter(t => !(MOOD_IDS as readonly string[]).includes(t)).map(t => String(t).slice(0, 40)).slice(0, 20), ...moods])],
        file: '', source: f.source || 'mine', license: f.license, credit: f.credit || undefined, secs: f.secs ? +f.secs.toFixed(2) : undefined,
      };
      try {
        if (f.kind === 'clip') {
          it.file = `clips/${id}.mp4`;
          fs.copyFileSync(f.src, path.join(DIR, it.file));
          const at = Math.max(0, (f.secs || 1) / 2);
          await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-ss', at.toFixed(2), '-i', f.src, '-frames:v', '1', '-vf', 'scale=256:-2', path.join(CLIPS, `${id}.thumb.png`)]);
        } else if (f.kind === 'sound') {
          it.file = `sounds/${id}.mp3`;
          await this.levelSound(f.src, path.join(DIR, it.file));
        } else {
          const still = /\.(png|jpe?g)$/i.test(f.src);
          it.file = `stickers/${id}.${still ? 'png' : 'webm'}`;
          const out = path.join(DIR, it.file);
          if (still) await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', f.src, '-vf', "scale='min(640,iw)':-2", '-frames:v', '1', out]);
          else await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', f.src, '-t', '30', '-vf', "fps=24,scale='trunc(min(640,iw)/2)*2':-2:flags=lanczos,format=yuva420p",
            '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '34', '-deadline', 'good', '-cpu-used', '4', '-an', out], 240000);
          await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', f.src, '-vf', 'scale=128:-2', '-frames:v', '1', path.join(STICKERS, `${id}.thumb.png`)]);
        }
      } catch (e) { this.logger.warn(`[Fun] add "${f.name}": ${(e as Error).message}`); onEach?.(i + 1); continue; }
      this.upsert([it]);
      added.push(it);
      onEach?.(i + 1);
    }
    for (const it of added) if (it.kind === 'clip') await this.clipSound(it).catch(() => null);
    return added;
  }

  /** In the background: the AI listens to / looks at new items and gives each a mood (and a name when it only has a number). Without AI nothing changes. */
  async sortItems(items: FunItem[], fileName: string, rename: boolean) {
    if (!process.env.GEMINI_API_KEY || !items.length) return;
    const work = fs.mkdtempSync(path.join(DIR, 'work-'));
    const keepMood = (x: FunItem) => x.tags.some(t => (MOOD_IDS as readonly string[]).includes(t));
    const apply = (id: string, t: { name: string; mood: Mood | '' } | null | undefined) => {
      const it = this.load().find(x => x.id === id);
      if (!it || !t) return;
      if (rename && t.name) it.name = t.name;
      if (t.mood && !keepMood(it)) it.tags.push(t.mood);
      const snd = it.kind === 'clip' ? this.load().find(x => x.id === FunService.clipSoundId(it.id)) : undefined;
      if (snd) { snd.name = it.name; snd.tags = [...it.tags.filter(x => x !== 'clip'), 'fromclip']; }
    };
    try {
      for (const it of items.filter(x => x.kind === 'sticker').slice(0, 30)) apply(it.id, await this.autoTag(path.join(STICKERS, `${it.id}.thumb.png`), 'picture', fileName).catch(() => null));
      const heard = items.filter(x => x.kind !== 'sticker');
      for (let b = 0; b < heard.length; b += 15) {
        const batch: Array<{ id: string; file: string; secs: number }> = [];
        for (const [j, it] of heard.slice(b, b + 15).entries()) {
          const small = path.join(work, `${b + j}.mp3`);
          try {
            await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', path.join(DIR, it.file), '-vn', '-t', '20', '-ac', '1', '-ar', '16000', '-b:a', '32k', small]);
            const secs = (await this.probe(small)).duration;
            if (secs) batch.push({ id: it.id, file: small, secs });
          } catch { /* no sound in it */ }
        }
        if (!batch.length) continue;
        const tags = await this.tagPack(batch, fileName).catch(e => { this.logger.warn(`[Fun] sorting: ${(e as Error).message.slice(0, 100)}`); return null; });
        batch.forEach((x, j) => apply(x.id, tags?.[j]));
      }
      this.save();
    } finally { fs.rmSync(work, { recursive: true, force: true }); }
  }

  /** A ZIP exported from this library: everything comes back with its name, group, mood and licence. */
  private async importPack(job: DropJob, entries: Record<string, Uint8Array>, list: PackEntry[]) {
    const work = fs.mkdtempSync(path.join(DIR, 'work-'));
    try {
      const have = new Map(this.load().map(x => [x.id, x]));
      const clips = new Set(list.filter(x => x.kind === 'clip').map(x => x.id));
      const ready: ReadyFile[] = [];
      let known = 0;
      for (const [i, x] of list.entries()) {
        const data = entries[x.path];
        if (!data?.length || (x.id.endsWith('-snd') && clips.has(x.id.slice(0, -4)))) continue; // a clip makes its own sound again
        const old = have.get(x.id);
        if (old && fs.existsSync(path.join(DIR, old.file))) { known++; continue; }
        const src = path.join(work, `${i}${path.extname(x.path).toLowerCase().replace(/[^.a-z0-9]/g, '')}`);
        fs.writeFileSync(src, data);
        ready.push({ src, kind: x.kind, name: x.name, cat: x.cat, license: x.license, source: x.source === 'giphy' || x.source === 'free' ? x.source : 'mine', credit: x.credit, secs: x.secs, tags: x.tags, id: x.id });
      }
      job.total = ready.length;
      job.step = 'Putting everything back…';
      job.added = (await this.addReady(ready, n => { job.done = n; })).length;
      job.step = `${job.added} item(s) added with their names and moods${known ? ` · ${known} already in your library` : ''}`;
    } finally { fs.rmSync(work, { recursive: true, force: true }); }
  }

  /* ───────────── storage: drop any file, the app sorts it ───────────── */

  dropStatus() {
    return { busy: this.jobs.some(j => j.state === 'running' || j.state === 'waiting'), jobs: this.jobs.slice(-40) };
  }

  /**
   * Drop anything — sounds, sound packs, GIFs, pictures, meme videos, compilations, ZIPs. Each file waits its turn; the app
   * looks at what it is and stores it the right way (one sound / many sounds / a GIF / one clip / many clips).
   */
  drop(files: Upload[]) {
    if (!FFMPEG) throw new ServiceUnavailableException('ffmpeg is not installed.');
    fs.mkdirSync(INBOX, { recursive: true });
    for (const f of files) {
      const ext = path.extname(f.originalname || '').toLowerCase().slice(0, 8) || '.bin';
      const src = path.join(INBOX, `${crypto.randomBytes(6).toString('hex')}${ext}`);
      try { placeUpload(f, src); } catch { continue; }
      this.enqueue(src, fixName(f.originalname || '') || `file${ext}`);
    }
    void this.drain();
    return this.dropStatus();
  }

  private enqueue(src: string, name: string) {
    const job: DropJob = { id: crypto.randomBytes(4).toString('hex'), name: name.slice(0, 80), state: 'waiting', step: 'Waiting…', done: 0, total: 0, added: 0 };
    this.jobs.push(job);
    if (this.jobs.length > 200) this.jobs.splice(0, this.jobs.length - 200);
    this.queue.push({ job, src });
  }

  private async drain() {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.queue.length) {
        const { job, src } = this.queue.shift()!;
        job.state = 'running';
        job.step = 'Looking at the file…';
        try { await this.processDrop(job, src); job.state = 'done'; }
        catch (e) { job.state = 'error'; job.error = (e as Error).message; this.logger.warn(`[Fun] drop "${job.name}": ${job.error}`); }
        finally { fs.rmSync(src, { force: true }); }
      }
    } finally { this.draining = false; }
  }

  private async processDrop(job: DropJob, src: string) {
    const ext = path.extname(job.name).toLowerCase();
    const base = path.basename(job.name, ext).replace(/[_-]+/g, ' ').trim().slice(0, 40) || 'My file';
    const probe = ext === '.zip' || ['.gif', '.png', '.jpg', '.jpeg', '.webp'].includes(ext) ? null : await this.probe(src);
    const { route, why } = dropRoute(ext, probe);
    if (route === 'reject') throw new Error(`This file ${why}.`);
    if (route === 'zip') {
      const entries = unzipSync(new Uint8Array(fs.readFileSync(src)));
      const pack = readManifest(entries[PACK_MANIFEST]);
      if (pack) return this.importPack(job, entries, pack);
      let n = 0;
      for (const [name, data] of Object.entries(entries)) {
        const e = path.extname(name).toLowerCase();
        if (!data.length || name.endsWith('/') || /(^|\/)(__MACOSX|\.)/.test(name) || !DROP_EXT.includes(e)) continue;
        const out = path.join(INBOX, `${crypto.randomBytes(6).toString('hex')}${e}`);
        fs.writeFileSync(out, data);
        this.enqueue(out, path.basename(name));
        n++;
      }
      job.step = n ? `Unpacked ${n} file(s) — each one is sorted below` : 'Nothing usable inside the ZIP';
      return;
    }
    if (route === 'sticker' || route === 'sound') {
      const it = await this.addMine({ buffer: fs.readFileSync(src), originalname: job.name });
      job.added = 1;
      const mood = MOOD_IDS.find(m => it.tags.includes(m));
      job.step = `Added as ${it.kind === 'sound' ? 'a sound' : 'a GIF / sticker'}: “${it.name}”${mood ? ` · ${mood}` : ''}`;
      return;
    }
    if (route === 'sound-pack') return this.packSounds(job, src, base);
    return this.packClips(job, src, base, probe!.duration!, route === 'clip');
  }

  private async probe(file: string) {
    const st = await new Promise<string>(resolve => {
      const p = spawn(FFMPEG!, ['-hide_banner', '-i', file], { windowsHide: true });
      let e = '';
      p.stderr.on('data', d => (e += d.toString()));
      p.on('close', () => resolve(e));
      p.on('error', () => resolve(''));
    });
    // an MP3's cover picture is not a video
    const video = st.split(/\r?\n/).some(l => /Stream #\S+.*Video:/.test(l) && !/attached pic|\(attached|mjpeg|png,/.test(l));
    const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(st);
    return { duration: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : null, hasAudio: /Stream #\S+.*Audio:/.test(st), hasVideo: video };
  }

  /** One file with many sounds in a row: cut at the silent gaps, level each, the AI names + sorts them in batches. */
  private async packSounds(job: DropJob, src: string, base: string) {
    const work = fs.mkdtempSync(path.join(DIR, 'work-'));
    try {
      job.step = 'Finding the sounds…';
      let duration = 0;
      // quiet gaps between the sounds: a strict threshold first, then looser ones (packs with a little hiss between sounds)
      let pieces: Array<{ start: number; end: number }> = [];
      for (const [noise, d] of [['-45dB', 0.35], ['-38dB', 0.3], ['-30dB', 0.25]] as const) {
        const log = await this.ffmpeg(['-hide_banner', '-nostats', '-i', src, '-vn', '-af', `silencedetect=noise=${noise}:d=${d}`, '-f', 'null', '-'], 600000);
        const dm = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(log);
        duration = duration || (dm ? +dm[1] * 3600 + +dm[2] * 60 + +dm[3] : 0);
        if (!duration) throw new Error('That file has no sound in it.');
        pieces = packPieces(parseSilences(log, duration), duration);
        if (pieces.length >= 2) break;
      }
      if (pieces.length < 2) throw new Error('No gaps found between the sounds — the file needs a short silence between each sound.');
      job.total = pieces.length;
      const stamp = crypto.randomBytes(3).toString('hex');
      const BATCH = 15;
      for (let b = 0; b < pieces.length; b += BATCH) {
        job.step = `Cutting sounds ${b + 1}–${Math.min(pieces.length, b + BATCH)} of ${pieces.length}…`;
        const batch: Array<{ it: FunItem; small: string; secs: number }> = [];
        for (const [j, p] of pieces.slice(b, b + BATCH).entries()) {
          const k = b + j + 1;
          const id = `m-${stamp}${String(k).padStart(3, '0')}`;
          const rel = `sounds/${id}.mp3`;
          const raw = path.join(work, `${k}.raw.mp3`);
          const small = path.join(work, `${k}.ai.mp3`);
          const len = Math.max(0.1, p.end - p.start);
          try {
            await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-ss', p.start.toFixed(3), '-t', len.toFixed(3), '-i', src, '-vn',
              '-af', `afade=t=in:d=0.01,afade=t=out:st=${Math.max(0, len - 0.04).toFixed(3)}:d=0.04`, raw]);
            await this.levelSound(raw, path.join(DIR, rel));
            await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', raw, '-ac', '1', '-ar', '16000', '-b:a', '32k', small]);
          } catch (e) { this.logger.warn(`[Fun] pack sound ${k}: ${(e as Error).message}`); job.done++; continue; }
          batch.push({ secs: len, it: { id, kind: 'sound', name: `${base} #${k}`, cat: `Pack: ${base}`, tags: ['mine', 'pack'], file: rel, source: 'mine', license: 'Your own file — make sure you have the rights' }, small });
          job.done++;
        }
        if (!batch.length) continue;
        // the AI listens to the whole batch in one go (one request per 15 sounds keeps the free quota happy)
        job.step = `Listening and sorting sounds ${b + 1}–${b + batch.length} of ${pieces.length}…`;
        const tags = await this.tagPack(batch.map(x => ({ file: x.small, secs: x.secs })), job.name).catch(e => { this.logger.warn(`[Fun] pack tagging: ${(e as Error).message.slice(0, 100)}`); return null; });
        this.applyTags(batch.map(x => x.it), tags);
        this.upsert(batch.map(x => x.it));
        for (const x of batch) await this.clipSound(x.it).catch(() => null);
        job.added += batch.length;
      }
      const sorted = this.load().filter(x => x.id.startsWith(`m-${stamp}`) && x.tags.some(t => (MOOD_IDS as readonly string[]).includes(t))).length;
      this.logger.log(`[Fun] pack "${base}": ${job.added} sounds, ${sorted} sorted by mood`);
      job.step = `${job.added} sounds → “Pack: ${base}” · ${sorted} sorted by mood`;
    } finally { fs.rmSync(work, { recursive: true, force: true }); }
  }

  /**
   * Meme video clips WITH their sound. A compilation is cut where the sound goes quiet or the picture goes black between
   * clips (long stretches are split at hard cuts); one short video is kept whole. The AI hears + sees each batch to name and sort it.
   */
  private async packClips(job: DropJob, src: string, base: string, duration: number, single: boolean) {
    const work = fs.mkdtempSync(path.join(DIR, 'work-'));
    fs.mkdirSync(CLIPS, { recursive: true });
    try {
      let pieces: Array<{ start: number; end: number }> = [{ start: 0, end: duration }];
      if (!single) {
        job.step = 'Finding where each clip starts and ends (sound gaps, black frames, cuts)…';
        const log = await this.ffmpeg(['-hide_banner', '-nostats', '-i', src,
          '-vf', "scale=160:-2,blackdetect=d=0.08:pix_th=0.12,select='gt(scene,0.35)',showinfo", '-af', 'silencedetect=noise=-40dB:d=0.3', '-f', 'null', '-'], 1800000);
        const gaps = [...parseSilences(log, duration), ...parseBlacks(log)];
        pieces = clipPieces(gaps, parseScenes(log), duration);
        if (!pieces.length) throw new Error('Couldn’t find any clips in that video.');
      }
      const hasAudio = (await this.probe(src)).hasAudio;
      job.total = pieces.length;
      const stamp = crypto.randomBytes(3).toString('hex');
      const BATCH = 15;
      for (let b = 0; b < pieces.length; b += BATCH) {
        job.step = `Cutting clips ${b + 1}–${Math.min(pieces.length, b + BATCH)} of ${pieces.length}…`;
        const batch: Array<{ it: FunItem; small: string; secs: number; frame: string }> = [];
        for (const [j, p] of pieces.slice(b, b + BATCH).entries()) {
          const k = b + j + 1;
          const id = `c-${stamp}${String(k).padStart(3, '0')}`;
          const rel = `clips/${id}.mp4`;
          const out = path.join(DIR, rel);
          const len = Math.max(0.3, p.end - p.start);
          const small = path.join(work, `${k}.ai.mp3`);
          const frame = path.join(work, `f${String(j + 1).padStart(3, '0')}.jpg`);
          try {
            await this.ffmpeg(clipStoreArgs(src, p.start, len, out, hasAudio), 300000);
            await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-ss', (len / 2).toFixed(2), '-i', out, '-frames:v', '1', '-vf', 'scale=256:-2', path.join(CLIPS, `${id}.thumb.png`)]);
            await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-ss', (len / 2).toFixed(2), '-i', out, '-frames:v', '1', '-vf', 'scale=256:256:force_original_aspect_ratio=decrease,pad=256:256:(ow-iw)/2:(oh-ih)/2', frame]);
            await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', out, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '32k', small]);
          } catch (e) { this.logger.warn(`[Fun] clip ${k}: ${(e as Error).message}`); fs.rmSync(out, { force: true }); job.done++; continue; }
          batch.push({ secs: len, frame, small, it: { id, kind: 'clip', name: single ? base : `${base} #${k}`, cat: single ? 'My clips' : `Clips: ${base}`, tags: ['mine', 'clip'], file: rel, source: 'mine', license: 'Your own file — make sure you have the rights', secs: +len.toFixed(2) } });
          job.done++;
        }
        if (!batch.length) continue;
        job.step = `Watching and sorting clips ${b + 1}–${b + batch.length} of ${pieces.length}…`;
        // one contact sheet with a frame of each clip (5 per row) — the AI sees them all at once
        const sheet = path.join(work, `sheet${b}.jpg`);
        const rows = Math.ceil(batch.length / 5);
        // frames are numbered by their place in the batch, so a failed clip leaves no hole: renumber the survivors
        batch.forEach((x, j) => { const want = path.join(work, `g${String(j + 1).padStart(3, '0')}.jpg`); fs.renameSync(x.frame, want); x.frame = want; });
        await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-framerate', '1', '-i', path.join(work, 'g%03d.jpg'), '-vf', `tile=5x${rows}:padding=4:color=white`, '-frames:v', '1', sheet]).catch(() => null);
        const tags = await this.tagPack(batch.map(x => ({ file: x.small, secs: x.secs })), job.name, fs.existsSync(sheet) ? sheet : undefined)
          .catch(e => { this.logger.warn(`[Fun] clip tagging: ${(e as Error).message.slice(0, 100)}`); return null; });
        batch.forEach(x => fs.rmSync(x.frame, { force: true }));
        this.applyTags(batch.map(x => x.it), tags);
        this.upsert(batch.map(x => x.it));
        job.added += batch.length;
      }
      const sorted = this.load().filter(x => x.id.startsWith(`c-${stamp}`) && x.tags.some(t => (MOOD_IDS as readonly string[]).includes(t))).length;
      this.logger.log(`[Fun] clips "${base}": ${job.added} clip(s), ${sorted} sorted by mood`);
      job.step = single ? `Added as a meme clip: “${this.load().find(x => x.id.startsWith(`c-${stamp}`))?.name || base}”${sorted ? '' : ' (choose its mood yourself)'}` : `${job.added} clips → “Clips: ${base}” · ${sorted} sorted by mood`;
    } finally { fs.rmSync(work, { recursive: true, force: true }); }
  }

  private applyTags(items: FunItem[], tags: Array<{ name: string; mood: Mood | '' }> | null) {
    items.forEach((it, j) => {
      const t = tags?.[j];
      if (t?.name) it.name = t.name;
      if (t?.mood) it.tags.push(t.mood);
    });
  }

  /** Id of the sound made from a clip. */
  static clipSoundId(clipId: string) { return `${clipId}-snd`; }

  /**
   * A meme clip's sound as its own short sound effect: the loudest ~4 s of the clip (its punchline — "faah", a dialogue,
   * a laugh), levelled like every other sound. Same name and mood as the clip; follows the clip when you change or delete it.
   */
  private async clipSound(clip: FunItem): Promise<FunItem | null> {
    const src = path.join(DIR, clip.file);
    const id = FunService.clipSoundId(clip.id);
    const rel = `sounds/${id}.mp3`;
    const out = path.join(DIR, rel);
    if (!fs.existsSync(src)) return null;
    if (!fs.existsSync(out)) {
      const secs = clip.secs || 4;
      let start = 0;
      let len = Math.min(secs, 5);
      if (secs > 5) {
        // where is it loudest? (momentary loudness every 0.1 s)
        const log = await this.ffmpeg(['-hide_banner', '-nostats', '-i', src, '-vn', '-af', 'ebur128=metadata=1,ametadata=print:key=lavfi.r128.M', '-f', 'null', '-'], 60000).catch(() => '');
        let best = -Infinity;
        let at = 0;
        for (const m of log.matchAll(/pts_time:([\d.]+)[\s\S]*?lavfi\.r128\.M=(-?[\d.]+)/g)) { const l = Number(m[2]); if (l > best) { best = l; at = Number(m[1]); } }
        len = 4;
        start = Math.max(0, Math.min(secs - len, at - 1.5));
      }
      const raw = path.join(SOUNDS, `${id}.raw.mp3`);
      fs.mkdirSync(SOUNDS, { recursive: true });
      try {
        await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-ss', start.toFixed(2), '-t', len.toFixed(2), '-i', src, '-vn',
          '-af', `afade=t=in:d=0.03,afade=t=out:st=${Math.max(0, len - 0.35).toFixed(2)}:d=0.35`, '-ac', '2', '-b:a', '160k', raw]);
        await this.levelSound(raw, out);
      } catch { fs.rmSync(raw, { force: true }); return null; }
      fs.rmSync(raw, { force: true });
    }
    const it: FunItem = {
      id, kind: 'sound', name: clip.name, cat: 'Sounds from my clips', tags: [...clip.tags.filter(t => t !== 'clip'), 'fromclip'],
      file: rel, source: clip.source, license: clip.license, credit: clip.credit, secs: undefined,
    };
    this.upsert([it]);
    return it;
  }

  /** Makes the sounds of clips that don't have one yet (on start — e.g. for clips added before this existed). */
  private clipSoundsBusy = false;
  async clipSoundsAll() {
    if (this.clipSoundsBusy) return;
    this.clipSoundsBusy = true;
    try {
      const have = new Set(this.load().map(x => x.id));
      const todo = this.load().filter(x => x.kind === 'clip' && !have.has(FunService.clipSoundId(x.id)));
      if (!todo.length) return;
      let made = 0;
      for (const c of todo) if (await this.clipSound(c).catch(() => null)) made++;
      this.logger.log(`[Fun] ${made} sound(s) made from your meme clips`);
    } finally { this.clipSoundsBusy = false; }
  }

  /** One of YOUR sounds for this mood (uploads, packs, sounds from your clips) — null when you have none for it. */
  soundFor(mood: Mood, used: Set<string>): string | null {
    const all = this.load().filter(x => x.kind === 'sound' && (x.source === 'mine' || x.source === 'free') && x.tags.includes(mood) && fs.existsSync(path.join(DIR, x.file)));
    if (!all.length) return null;
    const fresh = all.filter(x => !used.has(x.id));
    const list = fresh.length ? fresh : all;
    const it = list[Math.floor(Math.random() * list.length)];
    used.add(it.id);
    return it.id;
  }

  /** A meme clip for a moment with this mood (your clips only; null when none fits). */
  clipFor(mood: Mood, used: Set<string>): string | null {
    const list = this.load().filter(x => x.kind === 'clip' && x.tags.includes(mood) && !used.has(x.id) && fs.existsSync(path.join(DIR, x.file)));
    if (!list.length) return null;
    const it = list[Math.floor(Math.random() * list.length)];
    used.add(it.id);
    return it.id;
  }

  private async tagPack(files: Array<{ file: string; secs: number }>, fileName: string, sheet?: string) {
    if (!process.env.GEMINI_API_KEY) return null;
    // the batch goes to the AI as ONE audio track, each sound followed by 1.5 s of silence, with a time list —
    // separate clips in one request get mixed up, one track with timestamps doesn't
    const GAP = 1.5;
    const joined = path.join(path.dirname(files[0].file), `batch-${crypto.randomBytes(3).toString('hex')}.mp3`);
    const fc = files.map((_, i) => `[${i}:a]aformat=sample_rates=16000:channel_layouts=mono,apad=pad_dur=${GAP}[a${i}]`).join(';') + ';' + files.map((_, i) => `[a${i}]`).join('') + `concat=n=${files.length}:v=0:a=1[out]`;
    await this.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', ...files.flatMap(f => ['-i', f.file]), '-filter_complex', fc, '-map', '[out]', '-ac', '1', '-b:a', '32k', joined], 120000);
    let t = 0;
    const times = files.map((f, i) => { const line = `${sheet ? 'Clip' : 'Sound'} ${i + 1}: ${t.toFixed(1)}–${(t + f.secs).toFixed(1)} s`; t += f.secs + GAP; return line; });
    const parts: any[] = [
      { text: `${PACK_PROMPT(files.length, fileName, sheet ? 'clip' : 'sound')}\nThe audio below has all ${files.length} ${sheet ? 'clips' : 'sounds'} one after another, each followed by ${GAP} s of silence. Where each one is:\n${times.join('\n')}\nName each one by what you actually hear${sheet ? ' and see' : ''} in its time range.` },
      { inline_data: { mime_type: 'audio/mp3', data: fs.readFileSync(joined).toString('base64') } },
      ...(sheet ? [{ text: `The grid of frames (clip 1 top-left, 5 per row):` }, { inline_data: { mime_type: 'image/jpeg', data: fs.readFileSync(sheet).toString('base64') } }] : []),
    ];
    fs.rmSync(joined, { force: true });
    const { text } = await this.ai.generateParts(parts, {
      json: true, maxTokens: 6000, temperature: 0.2, prefer: ['gemini-3.6-flash', 'gemini-3.7-flash', 'gemini-3.5-flash'], timeoutMs: 90000,
      accept: t => { try { return readPackTags(JSON.parse(t.replace(/^```(?:json)?\s*|\s*```$/g, '')), files.length).some(x => x.name); } catch { return false; } },
    });
    return readPackTags(JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')), files.length);
  }

  /** Ask the AI which mood an uploaded sound / GIF is for (and for a proper name). */
  private async autoTag(file: string, kind: 'sound' | 'picture', fileName: string): Promise<{ name: string; mood: Mood | '' } | null> {
    if (!process.env.GEMINI_API_KEY || !fs.existsSync(file)) return null;
    const data = fs.readFileSync(file);
    if (data.length > 4 * 1024 * 1024) return null;
    const { text } = await this.ai.generateParts(
      [{ text: TAG_PROMPT(kind, fileName) }, { inline_data: { mime_type: kind === 'sound' ? 'audio/mp3' : 'image/png', data: data.toString('base64') } }],
      { json: true, maxTokens: 2000, temperature: 0.2, prefer: ['gemini-3.6-flash', 'gemini-3.5-flash'], timeoutMs: 30000 },
    );
    const j = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')) as { name?: unknown; mood?: unknown };
    const mood = (MOOD_IDS as readonly string[]).includes(String(j.mood)) ? (j.mood as Mood) : '';
    return { name: typeof j.name === 'string' ? j.name.trim().slice(0, 60) : '', mood };
  }

  /**
   * Real recorded Indian instruments and crowd reactions from Freesound — public-domain (CC0) sounds only, found through
   * Freesound's own API with your free key. Runs in the background; each sound is levelled like the others.
   */
  startFreesound() {
    const key = process.env.FREESOUND_API_KEY;
    if (!key) throw new ServiceUnavailableException('FREESOUND_KEY_MISSING');
    if (!FFMPEG) throw new ServiceUnavailableException('ffmpeg is not installed.');
    if (this.status.state === 'running') return this.status;
    this.status = { state: 'running', step: 'Getting Indian instrument & crowd sounds (Freesound, CC0)', done: 0, total: FREESOUND_QUERIES.length };
    (async () => {
      fs.mkdirSync(SOUNDS, { recursive: true });
      let added = 0;
      for (const [query, moods, group] of FREESOUND_QUERIES) {
        try {
          const u = `https://freesound.org/apiv2/search/text/?query=${encodeURIComponent(query)}&filter=${encodeURIComponent('license:"Creative Commons 0" duration:[0.25 TO 9]')}&fields=id,name,previews,duration,username&page_size=8&sort=downloads_desc&token=${key}`;
          const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
          if (r.status === 401 || r.status === 403) throw new Error('Freesound refused the key — check FREESOUND_API_KEY in backend/.env');
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const list: FunItem[] = [];
          for (const h of freesoundHits(await r.json()).slice(0, 6)) {
            const id = `fs-${h.id}`;
            const rel = `sounds/${id}.mp3`;
            if (!fs.existsSync(path.join(DIR, rel))) {
              const f = await fetch(h.mp3, { signal: AbortSignal.timeout(30000) });
              if (!f.ok) continue;
              const raw = path.join(SOUNDS, `${id}.raw.mp3`);
              fs.writeFileSync(raw, Buffer.from(await f.arrayBuffer()));
              try { await this.levelSound(raw, path.join(DIR, rel)); } catch { continue; } finally { fs.rmSync(raw, { force: true }); }
            }
            list.push({ id, kind: 'sound', name: h.name || query, cat: `${group} (Freesound)`, tags: [...query.split(' '), 'indian', ...moods], file: rel, source: 'freesound', license: `CC0 — Freesound, by ${h.username}` });
          }
          if (list.length) { this.upsert(list); added += list.length; }
        } catch (e) {
          this.logger.warn(`[Fun] Freesound "${query}": ${(e as Error).message}`);
          if (/refused the key/.test((e as Error).message)) { this.status = { ...this.status, state: 'error', error: (e as Error).message }; return; }
        }
        this.status.done++;
        await new Promise(res => setTimeout(res, 400));
      }
      this.logger.log(`[Fun] Freesound: ${added} sound(s) in the library`);
      this.status = { ...this.status, state: 'done', step: `${added} Indian instrument & crowd sounds ready` };
    })().catch(e => { this.status = { ...this.status, state: 'error', error: (e as Error).message }; });
    return this.status;
  }

  /** Rename one of your items / choose the mood the AI uses it for ('' = none). */
  updateMine(id: string, patch: { mood?: unknown; name?: unknown }) {
    const it = this.load().find(x => x.id === id);
    if (!it || !isOwn(it)) throw new NotFoundException('Only your own items can be changed.');
    if (typeof patch.name === 'string' && patch.name.trim()) it.name = patch.name.trim().slice(0, 60);
    if (typeof patch.mood === 'string') {
      it.tags = it.tags.filter(t => !(MOOD_IDS as readonly string[]).includes(t));
      if ((MOOD_IDS as readonly string[]).includes(patch.mood)) it.tags.push(patch.mood);
    }
    // a clip's sound follows the clip
    const snd = it.kind === 'clip' ? this.load().find(x => x.id === FunService.clipSoundId(it.id)) : undefined;
    if (snd) { snd.name = it.name; snd.tags = [...it.tags.filter(t => t !== 'clip'), 'fromclip']; }
    this.save();
    return { ...it, ready: true };
  }

  /* ───────────── GIPHY: search reaction GIFs with your own free key, add the one you pick ───────────── */

  private giphyKey() {
    const key = process.env.GIPHY_API_KEY;
    if (!key) throw new ServiceUnavailableException('GIPHY_KEY_MISSING');
    return key;
  }

  /** GIPHY searches are remembered for a day (the free key allows about 100 searches an hour). */
  private giphyCache = new Map<string, { at: number; hits: GiphyHit[] }>();

  async giphySearch(q: string, kind: 'gifs' | 'stickers'): Promise<GiphyHit[]> {
    const key = this.giphyKey();
    const query = q.trim().slice(0, 50);
    const ck = `${kind}|${query.toLowerCase()}`;
    const cached = this.giphyCache.get(ck);
    if (cached && Date.now() - cached.at < (query ? 24 : 1) * 3600_000) return cached.hits;
    const u = query
      ? `https://api.giphy.com/v1/${kind}/search?api_key=${key}&q=${encodeURIComponent(query)}&limit=36&rating=pg-13`
      : `https://api.giphy.com/v1/${kind}/trending?api_key=${key}&limit=36&rating=pg-13`;
    const r = await fetch(u, { signal: AbortSignal.timeout(15000) });
    if (r.status === 401 || r.status === 403) throw new ServiceUnavailableException('GIPHY refused the key — check GIPHY_API_KEY in backend/.env.');
    if (r.status === 429) throw new ServiceUnavailableException('GIPHY’s free limit for this hour is used up — try again later.');
    if (!r.ok) throw new ServiceUnavailableException(`GIPHY answered ${r.status}`);
    const hits = giphyHits(await r.json(), kind);
    this.giphyCache.set(ck, { at: Date.now(), hits });
    return hits;
  }

  /** The GIF you (or the app) picked → in your library: a short clip, transparent when it's a GIPHY sticker. */
  async giphyAdd(id: string, mood?: string, hit?: GiphyHit, auto = false) {
    const key = this.giphyKey();
    if (!/^[A-Za-z0-9]{6,40}$/.test(id)) throw new BadRequestException('Unknown GIF');
    const have = this.load().find(x => x.id === `g-${id}`);
    if (have && fs.existsSync(path.join(DIR, have.file))) return { ...have, ready: true };
    let url = hit?.file || '';
    let title = hit?.title || '';
    if (!url) {
      const r = await fetch(`https://api.giphy.com/v1/gifs/${id}?api_key=${key}`, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new ServiceUnavailableException(`GIPHY answered ${r.status}`);
      const d = ((await r.json()) as { data?: any }).data;
      // stickers keep their transparency (GIF); normal GIFs come as a small MP4
      url = d?.is_sticker ? d?.images?.original?.url : d?.images?.original?.mp4 || d?.images?.original?.url;
      title = String(d?.title || '');
    }
    if (!url || !/^https:\/\/[a-z0-9.-]*giphy\.com\//i.test(url)) throw new ServiceUnavailableException('That GIF has no downloadable file.');
    const f = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!f.ok) throw new ServiceUnavailableException(`GIPHY answered ${f.status}`);
    const buf = Buffer.from(await f.arrayBuffer());
    if (buf.length > 40 * 1024 * 1024) throw new BadRequestException('That GIF is too big.');
    // saved under GIPHY's own id from the start (no renaming afterwards — Windows can lock a file that is being shown)
    return this.addMine({ buffer: buf, originalname: /\.mp4(\?|$)/.test(url) ? 'g.mp4' : 'g.gif' }, title.slice(0, 60) || 'GIF', {
      mood, source: 'giphy', cat: auto ? 'GIPHY — picked by the app' : 'GIPHY picks', license: 'Via GIPHY — reaction GIFs may show film / TV footage', id: `g-${id}`, width: 640,
    });
  }

  /**
   * A reaction GIF for a moment, chosen by the app: your own GIFs tagged with that mood first, then GIPHY —
   * the AI's phrase for the moment (e.g. "vadivelu shocked"), then Indian reactions for the mood. `used` keeps
   * one Reel from showing the same GIF twice. Returns the library id, or null when nothing was found.
   */
  async gifFor(mood: Mood, phrase: string | undefined, used: Set<string>, n: number, toneQueries?: string[]): Promise<string | null> {
    const mine = this.load().filter(x => x.kind === 'sticker' && isOwn(x) && x.tags.includes(mood) && !used.has(x.id) && x.file.endsWith('.webm'));
    if (mine.length) { const it = mine[n % mine.length]; used.add(it.id); return it.id; }
    if (!process.env.GIPHY_API_KEY) return null;
    // the Reel's tone decides the searches (an emotional film gets moved / respectful reactions, not comedy)
    const queries = [...(phrase ? [phrase] : []), ...(toneQueries?.length ? toneQueries : GIF_QUERIES[mood] || [])];
    for (const [qi, q] of queries.entries()) {
      let hits: GiphyHit[];
      try { hits = await this.giphySearch(q, 'gifs'); } catch (e) { this.logger.warn(`[Fun] GIPHY "${q}": ${(e as Error).message}`); return null; }
      // the first results are the most used ones; rotate a little so every Reel isn't the same
      // only GIFs whose title really matches what was asked (GIPHY returns loosely related ones too)
      const pool = matchingHits(q, hits).slice(0, 8).filter(h => !used.has(`g-${h.id}`));
      if (!pool.length) continue;
      for (const h of [pool[(n + qi) % pool.length], pool[0]]) {
        try {
          const it = await this.giphyAdd(h.id, undefined, h, true);
          if (await this.usable(it.id, 'video')) { used.add(it.id); return it.id; }
        } catch (e) { this.logger.warn(`[Fun] GIF ${h.id}: ${(e as Error).message}`); }
      }
    }
    return null;
  }

  /** Does this library file really contain a picture / a sound? (one broken file must not break a whole Reel) */
  private checked = new Map<string, { video: boolean; audio: boolean }>();
  async usable(id: string, need: 'video' | 'audio'): Promise<boolean> {
    const f = await this.file(id).catch(() => null);
    if (!f) return false;
    let c = this.checked.get(f.path);
    if (!c) {
      const st = await new Promise<string>(resolve => {
        const p = spawn(FFMPEG!, ['-hide_banner', '-i', f.path], { windowsHide: true });
        let e = '';
        p.stderr.on('data', d => (e += d.toString()));
        p.on('close', () => resolve(e));
        p.on('error', () => resolve(''));
      });
      c = { video: /Stream #\S+.*Video:/.test(st), audio: /Stream #\S+.*Audio:/.test(st) };
      this.checked.set(f.path, c);
    }
    return c[need];
  }

  removeMine(id: string) {
    const it = this.load().find(x => x.id === id);
    if (!it || !isOwn(it)) throw new NotFoundException('Only your own uploads can be removed.');
    for (const ext of ['gif', 'mp3']) fs.rmSync(path.join(DIR, 'phone', `${id}.${ext}`), { force: true });
    fs.rmSync(path.join(DIR, it.file), { force: true });
    fs.rmSync(path.join(DIR, it.file.replace(/\.(webm|png|mp4)$/, '.thumb.png')), { force: true });
    const snd = it.kind === 'clip' ? this.load().find(x => x.id === FunService.clipSoundId(id)) : undefined;
    if (snd) fs.rmSync(path.join(DIR, snd.file), { force: true });
    this.items = this.load().filter(x => x.id !== id && x.id !== snd?.id);
    this.save();
    return { ok: true };
  }
}
