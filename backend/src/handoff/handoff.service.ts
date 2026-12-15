import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as QRCode from 'qrcode';
import { writeZip } from '../reels/zip.util';

const DIR = path.join(process.cwd(), 'data', 'handoff');
const TTL_MS = 24 * 3600 * 1000;
const TOKEN = /^[A-Za-z0-9_-]{20,40}$/;
/** the app's rules-check lines (JSON array of strings) */
function readNotes(raw?: string): string[] {
  try {
    const a: unknown = JSON.parse(raw || '[]');
    return Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string').map(x => x.slice(0, 400)).slice(0, 20) : [];
  } catch {
    return [];
  }
}

export interface HandoffMeta {
  token: string;
  createdAt: string;
  expiresAt: string;
  kind: 'images' | 'video' | 'pack';
  title: string;
  caption: string;
  files: Array<{ name: string; type: string; size: number; label?: string; /** pack: the folder it belongs to (its source video / pack) */ folder?: string }>;
  /** where it will be posted (instagram-post / -reel / -story, youtube-short / -video) — the page's steps follow it */
  target?: string;
  /** the rules check's reminders (⚠️ / ⛔ lines from the app) */
  notes?: string[];
  /** YouTube: title and description, copied separately */
  ytTitle?: string;
  ytDescription?: string;
}

/**
 * "Send to phone": the finished slides (or Reel) wait here so your phone can pick them up over your Wi-Fi —
 * then you post from the Instagram app and add a song from Instagram's music library (which no API can do).
 * Files live under an unguessable link for 24 hours, then they're deleted.
 */
@Injectable()
export class HandoffService {
  private readonly logger = new Logger(HandoffService.name);

  constructor() {
    fs.mkdirSync(DIR, { recursive: true });
  }

  private cleanup() {
    for (const t of fs.readdirSync(DIR)) {
      try {
        const meta = JSON.parse(fs.readFileSync(path.join(DIR, t, 'meta.json'), 'utf8')) as HandoffMeta;
        if (Date.parse(meta.expiresAt) < Date.now()) fs.rmSync(path.join(DIR, t), { recursive: true, force: true });
      } catch {
        fs.rmSync(path.join(DIR, t), { recursive: true, force: true });
      }
    }
  }

  /** Addresses your phone can use on the same Wi-Fi (home / office networks first). */
  lanHosts(): string[] {
    const port = Number(process.env.PORT ?? 3000);
    const ips = Object.values(os.networkInterfaces()).flat()
      .filter((a): a is os.NetworkInterfaceInfo => !!a && a.family === 'IPv4' && !a.internal)
      .map(a => a.address)
      .filter(ip => !ip.startsWith('169.254.'));
    const rank = (ip: string) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
    const host = process.env.PUBLIC_BASE_URL?.replace(/\/$/, '');
    return [...(host ? [host] : []), ...ips.sort((a, b) => rank(a) - rank(b)).map(ip => `http://${ip}:${port}`)];
  }

  async create(files: Express.Multer.File[], body: { caption?: string; title?: string; target?: string; notes?: string; ytTitle?: string; ytDescription?: string }) {
    if (!files?.length) throw new BadRequestException('Nothing to send');
    this.cleanup();
    const video = files.find(f => f.mimetype.startsWith('video/'));
    const list = video ? [video] : files.filter(f => /^image\/(jpeg|png|webp)$/.test(f.mimetype)).slice(0, 20);
    if (!list.length) throw new BadRequestException('Send pictures (JPEG/PNG) or one MP4 video');
    const token = randomBytes(18).toString('base64url');
    const dir = path.join(DIR, token);
    fs.mkdirSync(dir, { recursive: true });
    const saved = list.map((f, i) => {
      const ext = video ? 'mp4' : f.mimetype === 'image/png' ? 'png' : f.mimetype === 'image/webp' ? 'webp' : 'jpg';
      const name = video ? `reel.${ext}` : `${String(i + 1).padStart(2, '0')}.${ext}`;
      fs.writeFileSync(path.join(dir, name), f.buffer);
      return { name, type: video ? 'video/mp4' : f.mimetype, size: f.size };
    });
    const now = Date.now();
    const meta: HandoffMeta = {
      token, createdAt: new Date(now).toISOString(), expiresAt: new Date(now + TTL_MS).toISOString(),
      // 5,000: a YouTube description is longer than an Instagram caption (the app checks each platform's own limit)
      kind: video ? 'video' : 'images', title: String(body.title || '').slice(0, 120), caption: String(body.caption || '').slice(0, 5000), files: saved,
      target: /^(instagram|youtube)-[a-z]+$/.test(String(body.target || '')) ? String(body.target) : undefined,
      notes: readNotes(body.notes),
      ytTitle: body.ytTitle !== undefined ? String(body.ytTitle).slice(0, 100) : undefined,
      ytDescription: body.ytDescription !== undefined ? String(body.ytDescription).slice(0, 5000) : undefined,
    };
    fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2));
    const urls = this.lanHosts().map(h => `${h}/handoff/${token}`);
    const qr = urls[0] ? await QRCode.toString(urls[0], { type: 'svg', margin: 1, width: 260, errorCorrectionLevel: 'M' }) : null;
    this.logger.log(`[Handoff] ${saved.length} file(s) ready for the phone (${meta.kind})`);
    return { token, urls, qr, expiresAt: meta.expiresAt, count: saved.length, kind: meta.kind };
  }

  /**
   * A pack of files already on this computer (e.g. the clips cut from one video) — to save / share on the phone one by
   * one or all at once. Files are copied, so deleting the link never touches your library.
   */
  async createPack(list: Array<{ src: string; name: string; type: string; label?: string; folder?: string }>, title: string) {
    if (!list.length) throw new BadRequestException('Nothing to send');
    if (list.length > 200) throw new BadRequestException('Too many files for one link (max 200) — send a smaller group.');
    this.cleanup();
    const token = randomBytes(18).toString('base64url');
    const dir = path.join(DIR, token);
    fs.mkdirSync(dir, { recursive: true });
    // one flat folder on disk: a name used in two folders gets " (2)"
    const used = new Set<string>();
    const saved = list.map(f => {
      let name = f.name;
      for (let k = 2; used.has(name.toLowerCase()); k++) name = f.name.replace(/(\.[^.]+)?$/, ` (${k})$1`);
      used.add(name.toLowerCase());
      fs.copyFileSync(f.src, path.join(dir, name));
      return { name, type: f.type, size: fs.statSync(f.src).size, label: f.label, folder: f.folder };
    });
    const now = Date.now();
    const meta: HandoffMeta = {
      token, createdAt: new Date(now).toISOString(), expiresAt: new Date(now + TTL_MS).toISOString(),
      kind: 'pack', title: title.slice(0, 120), caption: '', files: saved,
    };
    fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2));
    const urls = this.lanHosts().map(h => `${h}/handoff/${token}`);
    const qr = urls[0] ? await QRCode.toString(urls[0], { type: 'svg', margin: 1, width: 260, errorCorrectionLevel: 'M' }) : null;
    this.logger.log(`[Handoff] pack of ${saved.length} file(s) ready for the phone`);
    return { token, urls, qr, expiresAt: meta.expiresAt, count: saved.length, kind: meta.kind };
  }

  meta(token: string): HandoffMeta {
    if (!TOKEN.test(token)) throw new NotFoundException('Link not found');
    const p = path.join(DIR, token, 'meta.json');
    if (!fs.existsSync(p)) throw new NotFoundException('This link has expired or was deleted — send it again from the app.');
    const meta = JSON.parse(fs.readFileSync(p, 'utf8')) as HandoffMeta;
    if (Date.parse(meta.expiresAt) < Date.now()) throw new NotFoundException('This link has expired — send it again from the app.');
    return meta;
  }

  file(token: string, name: string) {
    const meta = this.meta(token);
    const f = meta.files.find(x => x.name === name);
    if (!f) throw new NotFoundException('File not found');
    return { path: path.join(DIR, token, f.name), type: f.type, size: f.size };
  }

  /** A pack as one ZIP with its folders (or one folder) — phones turn a ZIP back into folders in their Files app. */
  async zip(token: string, folder?: string) {
    const meta = this.meta(token);
    const files = meta.files.filter(f => !folder || (f.folder || '') === folder);
    if (!files.length) throw new NotFoundException('Nothing in that folder');
    const out = path.join(DIR, token, `.zip-${randomBytes(4).toString('hex')}`);
    await writeZip(out, files.map(f => ({ src: path.join(DIR, token, f.name), name: folder ? f.name : f.folder ? `${f.folder}/${f.name}` : f.name })));
    const base = (folder || meta.title || 'export').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'export';
    return { path: out, name: `${base}.zip` };
  }

  remove(token: string) {
    this.meta(token);
    fs.rmSync(path.join(DIR, token), { recursive: true, force: true });
    return { deleted: true };
  }
}
