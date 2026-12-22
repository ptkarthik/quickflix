import { keepFile } from '../reels/keep-file.util';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { HandoffService } from '../handoff/handoff.service';
import { FunService, ReadyFile } from '../reels/fun.service';
import { ExportFile, exportFolder, exportName, writeZip } from '../reels/zip.util';
import { CutService, probeMedia, runFfmpeg } from './cut.service';
import { pieceArgs } from './cut.util';
import {
  FIND_KINDS, FindKind, Found, SOURCES, SourceId, TOPICS, Topic, allowedUrl, commonsHits, commonsQuery, creditLine, freesoundFound, openverseHits, pexelsHits, pixabayHits, sameFile, usableTitle,
} from './finder.util';

const DIR = path.join(process.cwd(), 'data', 'library');
const INDEX = path.join(DIR, 'found.json');
/** raise it when the filters change: the list is then collected afresh */
const INDEX_VERSION = 3;
const CACHE = path.join(DIR, 'found-files');
const REFRESH_MS = 30 * 24 * 3600 * 1000;
const CACHE_MS = 3 * 24 * 3600 * 1000;
const MAX_BYTES = 300 * 1024 * 1024;
/** longer videos go through "Cut it" first */
const WHOLE_MAX = 180;
const UA = 'CineAI-Library/1.0 (personal media library)';
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/** "stop asking this source until …" (its limit is used up, or the key is wrong) */
class SourceRest extends Error { constructor(message: string, readonly until: number) { super(message); } }

type GetAs = 'same' | 'gif' | 'sound';
export interface GetJob { id: string; to: 'library' | 'phone' | 'zip'; state: 'running' | 'done' | 'error'; step: string; done: number; total: number; failed: string[]; error?: string; result?: Record<string, unknown>; zip?: string; zipName?: string; at: number }

/**
 * The free media finder: reads the official APIs of sites with reusable media into one list on this computer
 * (data/library/found.json), so you browse everything at once and the sites' limits are respected.
 */
@Injectable()
export class FinderService {
  private readonly logger = new Logger(FinderService.name);
  private items = new Map<string, Found>();
  /** "source|kind|words" → when it was last asked */
  private asked: Record<string, number> = {};
  private rest: Partial<Record<SourceId, { until: number; why: string }>> = {};
  private collecting = { running: false, done: 0, total: 0, step: '', added: 0 };
  private jobs = new Map<string, GetJob>();
  private token: { value: string; until: number } | null = null;
  /** one question at a time per source, with a pause in between */
  private lanes: Partial<Record<SourceId, Promise<unknown>>> = {};

  constructor(private readonly fun: FunService, private readonly handoff: HandoffService, private readonly cuts: CutService) {
    fs.mkdirSync(CACHE, { recursive: true });
    try {
      const j = JSON.parse(fs.readFileSync(INDEX, 'utf8')) as { v?: number; items?: Found[]; asked?: Record<string, number> };
      if (j.v !== INDEX_VERSION) throw new Error('older list');
      for (const x of j.items || []) if (allowedUrl(x.source, x.url) && usableTitle(x.title)) this.items.set(x.key, x);
      this.asked = j.asked || {};
    } catch { /* first run, or an older list */ }
    for (const f of fs.readdirSync(CACHE)) { const p = path.join(CACHE, f); try { if (Date.now() - fs.statSync(p).mtimeMs > CACHE_MS) fs.rmSync(p, { force: true }); } catch { /* in use */ } }
  }

  private save() {
    fs.writeFileSync(`${INDEX}.part`, JSON.stringify({ v: INDEX_VERSION, items: [...this.items.values()], asked: this.asked }));
    fs.renameSync(`${INDEX}.part`, INDEX);
  }

  private ready(s: SourceId) { return s === 'openverse' || SOURCES[s].env.every(k => !!process.env[k]); }

  /* ───────────── asking the sites ───────────── */

  private async json(url: string, source: SourceId, headers: Record<string, string> = {}): Promise<unknown> {
    for (let k = 0; ; k++) {
      const r = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(30000) }).catch(e => { if (k >= 2) throw e; return null; });
      if (!r) { await wait(2000); continue; }
      if (r.status === 401 || r.status === 403 || (r.status === 400 && source === 'pixabay')) throw new SourceRest(`${SOURCES[source].name} refused the key — check it in backend/.env`, Date.now() + 3600_000);
      if (r.status === 429) {
        const after = Number(r.headers.get('retry-after')) || 20;
        if (after > 90 || k >= 3) throw new SourceRest(`${SOURCES[source].name}: the free limit is used up for now`, Date.now() + Math.min(after, 86400) * 1000);
        await wait((after + 1) * 1000);
        continue;
      }
      if (!r.ok) { if (r.status >= 500 && k < 2) { await wait(3000); continue; } throw new Error(`${SOURCES[source].name} answered ${r.status}`); }
      const b = (await r.json()) as { error?: { code?: string } };
      // Commons says "search is busy" with a normal 200 answer
      if (source === 'commons' && b?.error) { if (k < 4) { await wait(5000); continue; } throw new Error('Wikimedia Commons search is busy — try again in a minute'); }
      return b;
    }
  }

  /** Openverse with your own free key: a token that lasts some hours. */
  private async openverseAuth(): Promise<Record<string, string>> {
    const id = process.env.OPENVERSE_CLIENT_ID, secret = process.env.OPENVERSE_CLIENT_SECRET;
    if (!id || !secret) return {};
    if (!this.token || this.token.until < Date.now()) {
      const r = await fetch('https://api.openverse.org/v1/auth_tokens/token/', { method: 'POST', headers: { 'User-Agent': UA }, body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }), signal: AbortSignal.timeout(20000) });
      const b = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
      if (!r.ok || !b.access_token) throw new SourceRest('Openverse refused the key — check it in backend/.env', Date.now() + 3600_000);
      this.token = { value: b.access_token, until: Date.now() + Math.max(60, (b.expires_in || 3600) - 120) * 1000 };
    }
    return { Authorization: `Bearer ${this.token.value}` };
  }

  private async query(source: SourceId, kind: FindKind, words: string, page: number): Promise<Found[]> {
    const q = encodeURIComponent(words);
    switch (source) {
      case 'commons':
        return commonsHits(await this.json(`https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=50&gsroffset=${(page - 1) * 50}&gsrsearch=${encodeURIComponent(commonsQuery(kind, words))}&prop=videoinfo&viprop=url|size|mime|extmetadata|derivatives&viurlwidth=320`, source), kind);
      case 'openverse':
        return openverseHits(await this.json(`https://api.openverse.org/v1/audio/?q=${q}&license=cc0,pdm,by,by-sa&page_size=20&page=${page}`, source, await this.openverseAuth()));
      case 'freesound':
        return freesoundFound(await this.json(`https://freesound.org/apiv2/search/text/?query=${q}&filter=${encodeURIComponent('license:("Creative Commons 0" OR "Attribution") duration:[0.2 TO 120]')}&fields=id,name,previews,duration,username,license,tags,url&page_size=50&page=${page}&token=${process.env.FREESOUND_API_KEY}`, source));
      case 'pexels':
        return pexelsHits(await this.json(`https://api.pexels.com/videos/search?query=${q}&per_page=40&page=${page}`, source, { Authorization: process.env.PEXELS_API_KEY || '' }), kind);
      case 'pixabay':
        return pixabayHits(await this.json(`https://pixabay.com/api/videos/?key=${process.env.PIXABAY_API_KEY}&q=${q}&per_page=50&safesearch=true&page=${page}`, source), kind);
    }
  }

  /** Waits for its turn at that site, asks, and puts what it finds on the list. Returns how many were new. */
  private ask(source: SourceId, kind: FindKind, words: string, topic: string | null, page = 1): Promise<number> {
    const run = async () => {
      const r = this.rest[source];
      if (r && r.until > Date.now()) throw new SourceRest(r.why, r.until);
      try {
        const hits = await this.query(source, kind, words, page);
        this.asked[`${source}|${kind}|${words}|${page}`] = Date.now();
        const tag = topic || `q:${words.toLowerCase()}`;
        const files = new Map([...this.items.values()].map(x => [sameFile(x.url), x.key]));
        let added = 0;
        for (const h of hits) {
          const twin = files.get(sameFile(h.url));
          const old = this.items.get(h.key) || (twin ? this.items.get(twin) : undefined);
          if (old) { if (!old.topics.includes(tag)) old.topics.push(tag); continue; }
          this.items.set(h.key, { ...h, topics: [tag] });
          files.set(sameFile(h.url), h.key);
          added++;
        }
        return added;
      } catch (e) {
        if (e instanceof SourceRest) this.rest[source] = { until: e.until, why: e.message };
        throw e;
      } finally { await wait(source === 'commons' ? 1500 : 800); }
    };
    const turn = (this.lanes[source] || Promise.resolve()).then(run, run);
    this.lanes[source] = turn.catch(() => null);
    return turn;
  }

  /* ───────────── collecting ───────────── */

  private plan(): Array<{ source: SourceId; topic: Topic; words: string }> {
    const out: Array<{ source: SourceId; topic: Topic; words: string }> = [];
    const depth = Math.max(...TOPICS.map(t => Math.max(t.commons.length, t.words.length)));
    // first the best search of every topic, then the second… so the list is useful within a minute
    for (let i = 0; i < depth; i++) for (const topic of TOPICS) {
      if (topic.commons[i]) out.push({ source: 'commons', topic, words: topic.commons[i] });
      if (topic.words[i]) for (const s of ['openverse', 'freesound', 'pexels', 'pixabay'] as SourceId[]) {
        if (SOURCES[s].kinds.includes(topic.kind) && this.ready(s)) out.push({ source: s, topic, words: topic.words[i] });
      }
    }
    return out.filter(x => !(Date.now() - (this.asked[`${x.source}|${x.topic.kind}|${x.words}|1`] || 0) < REFRESH_MS));
  }

  /** Goes through every topic at every site that's switched on (only what hasn't been asked in the last 30 days). */
  collect() {
    if (this.collecting.running) return this.status();
    const todo = this.plan();
    this.collecting = { running: todo.length > 0, done: 0, total: todo.length, step: 'Starting…', added: 0 };
    const lanes = [...new Set(todo.map(x => x.source))].map(async source => {
      for (const x of todo.filter(t => t.source === source)) {
        this.collecting.step = `${SOURCES[source].name}: ${x.topic.label}`;
        try { this.collecting.added += await this.ask(source, x.topic.kind, x.words, x.topic.id); this.save(); }
        catch (e) { if (!(e instanceof SourceRest)) this.logger.warn(`[Finder] ${source} "${x.words}": ${(e as Error).message}`); }
        this.collecting.done++;
      }
    });
    void Promise.all(lanes).finally(() => { this.collecting.running = false; this.collecting.step = ''; this.save(); this.logger.log(`[Finder] ${this.collecting.added} new file(s), ${this.items.size} in the list`); });
    return this.status();
  }

  status() {
    const all = [...this.items.values()];
    return {
      collecting: this.collecting, left: this.collecting.running ? 0 : this.plan().length, total: all.length,
      counts: Object.fromEntries(FIND_KINDS.map(k => [k, all.filter(x => x.kind === k).length])) as Record<FindKind, number>,
      topics: TOPICS.map(t => ({ id: t.id, kind: t.kind, label: t.label, indian: t.indian, count: all.filter(x => x.kind === t.kind && x.topics.includes(t.id)).length })),
      sources: (Object.keys(SOURCES) as SourceId[]).map(id => {
        const r = this.rest[id];
        return { id, name: SOURCES[id].name, kinds: SOURCES[id].kinds, about: SOURCES[id].about, env: SOURCES[id].env, signup: SOURCES[id].signup, on: this.ready(id), resting: r && r.until > Date.now() ? { until: r.until, why: r.why } : null, count: all.filter(x => x.source === id).length };
      }),
    };
  }

  private static kind(v: unknown): FindKind { return FIND_KINDS.includes(v as FindKind) ? (v as FindKind) : 'sound'; }

  list(q: { kind?: string; topic?: string; q?: string; use?: string; source?: string; indian?: string; short?: string; offset?: string; limit?: string }) {
    const kind = FinderService.kind(q.kind);
    const words = (q.q || '').toLowerCase().split(/\s+/).filter(Boolean);
    const phrase = `q:${words.join(' ')}`;
    const uses = q.use === 'free' ? ['free'] : q.use === 'all' ? ['free', 'credit', 'share'] : ['free', 'credit'];
    const short = { sound: 15, gif: 5, video: 60 }[kind];
    const all = [...this.items.values()].filter(x => x.kind === kind && uses.includes(x.use)
      && (!q.topic || x.topics.includes(q.topic)) && (!q.source || x.source === q.source) && (q.indian !== '1' || x.indian) && (q.short !== '1' || x.secs <= short)
      && (!words.length || x.topics.includes(phrase) || words.every(w => `${x.title} ${x.creator}`.toLowerCase().includes(w))));
    // Indian and short first, then no-credit-needed; a 5-minute song comes after a 3-second laugh
    const rank = (x: Found) => (x.indian ? 0 : 3) + (x.use === 'free' ? 0 : 1) + (x.secs <= short ? 0 : x.secs <= short * 4 ? 2 : 5);
    const order = all.map((x, i) => ({ x, i, r: rank(x) })).sort((a, b) => a.r - b.r || a.i - b.i).map(e => e.x);
    const offset = Math.max(0, Number(q.offset) || 0);
    const limit = Math.min(200, Math.max(1, Number(q.limit) || 60));
    const have = new Set(this.fun.catalog().items.map(x => x.id));
    return { total: order.length, items: order.slice(offset, offset + limit).map(x => ({ ...x, credit: creditLine(x), have: have.has(FinderService.libId(x.key)), whole: x.kind !== 'video' || x.secs <= WHOLE_MAX })) };
  }

  /** A live search at every site that has this kind of file; what it finds joins the list. */
  async search(body: { kind?: unknown; q?: unknown; page?: unknown }) {
    const kind = FinderService.kind(body.kind);
    const words = String(body.q || '').replace(/[|:"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!words) throw new BadRequestException('Type what you are looking for.');
    const page = Math.min(10, Math.max(1, Math.round(Number(body.page)) || 1));
    const notes: string[] = [];
    let added = 0;
    await Promise.all((Object.keys(SOURCES) as SourceId[]).filter(s => SOURCES[s].kinds.includes(kind) && this.ready(s)).map(async s => {
      if (Date.now() - (this.asked[`${s}|${kind}|${words}|${page}`] || 0) < REFRESH_MS) return;
      try { added += await this.ask(s, kind, words, null, page); } catch (e) { notes.push((e as Error).message); }
    }));
    this.save();
    return { added, page, notes };
  }

  /* ───────────── getting files ───────────── */

  private static libId(key: string, as: GetAs = 'same') { return `w-${crypto.createHash('sha1').update(as === 'same' ? key : `${key}|${as}`).digest('hex').slice(0, 14)}`; }

  private hit(key: unknown): Found {
    const x = this.items.get(String(key));
    if (!x) throw new NotFoundException('That file is no longer on the list.');
    return x;
  }

  /** The original file, downloaded once and kept for 3 days. */
  private async download(x: Found): Promise<string> {
    const ext = (path.extname(new URL(x.url).pathname).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin').slice(0, 8);
    const out = path.join(CACHE, `${FinderService.libId(x.key)}${ext}`);
    if (fs.existsSync(out)) return out;
    for (let k = 0; ; k++) {
      const r = await fetch(x.url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(300000) }).catch(e => { if (k >= 2) throw e; return null; });
      if (r?.ok && r.body) {
        if (!allowedUrl(x.source, r.url)) throw new Error('moved to another site');
        const tmp = `${out}.${crypto.randomBytes(3).toString('hex')}.part`;
        const fd = fs.openSync(tmp, 'w');
        let size = 0;
        try {
          for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) { size += chunk.length; if (size > MAX_BYTES) throw new Error('too big (over 300 MB)'); fs.writeSync(fd, chunk); }
        } catch (e) { fs.closeSync(fd); fs.rmSync(tmp, { force: true }); throw e; }
        fs.closeSync(fd);
        keepFile(tmp, out);
        return out;
      }
      if (k >= 5 || (r && r.status !== 429 && r.status < 500)) throw new Error(`${SOURCES[x.source].name} answered ${r?.status ?? 'nothing'}`);
      await wait(Math.min(60, Math.max(4 * (k + 1), Number(r?.headers.get('retry-after')) || 0)) * 1000);
    }
  }

  /** Downloaded and turned into a file any phone opens: MP3, GIF or MP4. */
  private async prepared(x: Found, as: GetAs): Promise<{ path: string; kind: ReadyFile['kind']; ext: string; type: string; secs: number }> {
    const want = as === 'gif' ? 'gif' : as === 'sound' ? 'sound' : x.kind;
    const ext = want === 'sound' ? 'mp3' : want === 'gif' ? 'gif' : 'mp4';
    const type = want === 'sound' ? 'audio/mpeg' : want === 'gif' ? 'image/gif' : 'video/mp4';
    const kind: ReadyFile['kind'] = want === 'sound' ? 'sound' : want === 'gif' ? 'sticker' : 'clip';
    if (want === 'video' && x.secs > WHOLE_MAX) throw new Error('long video — use “Cut it”');
    const src = await this.download(x);
    if (src.endsWith('.gif') && want === 'gif') return { path: src, kind, ext, type, secs: x.secs };
    const out = path.join(CACHE, `${FinderService.libId(x.key)}.${want}.ready.${ext}`);
    const p = await probeMedia(src);
    if (want === 'sound' ? !p.hasAudio : !p.hasVideo) throw new Error(want === 'sound' ? 'no sound in it' : 'no picture in it');
    const secs = want === 'gif' ? Math.min(6, p.duration || x.secs) : p.duration || x.secs;
    if (!fs.existsSync(out)) {
      const tmp = out.replace(`.${ext}`, `.${crypto.randomBytes(3).toString('hex')}.part.${ext}`);
      await runFfmpeg(pieceArgs(src, { start: 0, end: secs }, tmp, { kind: want, shape: 'original', level: want !== 'sound' }, p.hasAudio), { timeoutMs: 600000 });
      keepFile(tmp, out);
    }
    return { path: out, kind, ext, type, secs };
  }

  /** Bulk: picked files → your library, your phone (QR) or one ZIP. Runs in the background. */
  get(body: { keys?: unknown; to?: unknown; as?: unknown; mood?: unknown }) {
    const keys = [...new Set((Array.isArray(body.keys) ? body.keys : []).filter((k): k is string => typeof k === 'string'))].slice(0, 200);
    if (!keys.length) throw new BadRequestException('Pick something first.');
    const hits = keys.map(k => this.hit(k));
    const to: GetJob['to'] = body.to === 'phone' || body.to === 'zip' ? body.to : 'library';
    const as: GetAs = body.as === 'gif' || body.as === 'sound' ? body.as : 'same';
    for (const [id, j] of this.jobs) if (Date.now() - j.at > 6 * 3600_000) { if (j.zip) fs.rmSync(j.zip, { force: true }); this.jobs.delete(id); }
    const job: GetJob = { id: crypto.randomBytes(8).toString('hex'), to, state: 'running', step: 'Starting…', done: 0, total: hits.length, failed: [], at: Date.now() };
    this.jobs.set(job.id, job);
    this.run(job, hits, as, typeof body.mood === 'string' ? body.mood : '').then(() => { job.state = 'done'; }, e => { job.state = 'error'; job.error = (e as Error).message; });
    return this.jobView(job.id);
  }

  private async run(job: GetJob, hits: Found[], as: GetAs, mood: string) {
    const files: ExportFile[] = [];
    const ready: ReadyFile[] = [];
    const credits: string[] = [];
    const labels = new Map(TOPICS.map(t => [t.id, t.label]));
    const counter = new Map<string, number>();
    for (const x of hits) {
      job.step = `Getting “${x.title}”`;
      try {
        const f = await this.prepared(x, as);
        const credit = creditLine(x);
        if (credit) credits.push(credit);
        const group = labels.get(x.topics.find(t => labels.has(t)) || '') || 'Free finds';
        if (job.to === 'library') ready.push({ src: f.path, kind: f.kind, name: x.title, cat: `Free: ${group}`, license: `${x.license} — ${x.creator}, ${SOURCES[x.source].name}${x.page ? ` — ${x.page}` : ''}`.slice(0, 300), credit: credit || undefined, source: 'free', secs: f.secs, mood, tags: [...(x.indian ? ['indian'] : []), ...group.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 3)], id: FinderService.libId(x.key, as) });
        else {
          const folder = exportFolder(group);
          const n = (counter.get(folder) || 0) + 1;
          counter.set(folder, n);
          const name = exportName(n, x.title, f.ext);
          files.push({ src: f.path, folder, name, path: `${folder}/${name}`, type: f.type, label: x.title });
        }
      } catch (e) { job.failed.push(`${x.title}: ${(e as Error).message}`); this.logger.warn(`[Finder] ${x.key}: ${(e as Error).message}`); }
      job.done++;
    }
    if (!files.length && !ready.length) throw new Error(`Nothing could be fetched. ${job.failed[0] || ''}`.trim());
    if (job.to === 'library') {
      job.step = 'Putting them in your library…';
      const added = await this.fun.addReady(ready);
      if (!added.length) throw new Error('The files arrived but couldn’t be added to the library.');
      job.result = { added: added.length };
      if (!mood) void this.fun.sortItems(added, 'free media', false).catch(() => null);
    } else {
      // the credits travel with the files
      if (credits.length) {
        const txt = path.join(CACHE, `${job.id}.credits.txt`);
        fs.writeFileSync(txt, `Add these lines to your caption when you use the file:\r\n\r\n${credits.join('\r\n')}\r\n`);
        files.push({ src: txt, folder: 'Credits', name: 'Credits for your caption.txt', path: 'Credits for your caption.txt', type: 'text/plain; charset=utf-8', label: 'Credits for your caption' });
      }
      if (job.to === 'phone') job.result = await this.handoff.createPack(files, 'Free media');
      else {
        job.zip = path.join(CACHE, `${job.id}.zip`);
        job.zipName = 'Free media.zip';
        await writeZip(job.zip, files.map(f => ({ src: f.src, name: f.path })));
        job.result = { count: files.length };
      }
    }
    job.step = '';
  }

  jobView(id: string) {
    const j = this.jobs.get(id);
    if (!j) throw new NotFoundException('That job is gone — start it again.');
    const { zip: _zip, ...rest } = j;
    return rest;
  }

  jobZip(id: string) {
    const j = this.jobs.get(id);
    if (!j?.zip || !fs.existsSync(j.zip)) throw new NotFoundException('That ZIP is gone — start it again.');
    return { path: j.zip, name: j.zipName || 'Free media.zip' };
  }

  /** A long free video / sound → the cutter; its licence and credit stay with every piece. */
  async toCutter(key: unknown) {
    const x = this.hit(key);
    const src = await this.download(x).catch(e => { throw new BadRequestException(`Couldn’t get that file: ${(e as Error).message}`); });
    const tmp = path.join(CACHE, `cut-${crypto.randomBytes(6).toString('hex')}${path.extname(src)}`);
    fs.copyFileSync(src, tmp);
    return this.cuts.create({ path: tmp, originalname: `${x.title}${path.extname(src)}` }, { free: true, license: `${x.license} — ${x.creator}, ${SOURCES[x.source].name}${x.page ? ` — ${x.page}` : ''}`.slice(0, 300), credit: creditLine(x) || undefined });
  }
}
