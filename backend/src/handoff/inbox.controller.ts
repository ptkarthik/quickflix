import { BadRequestException, Controller, Delete, Get, Header, Logger, NotFoundException, Param, Post, Req, Res, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as QRCode from 'qrcode';
import { diskStorage } from 'multer';
import { HandoffService } from './handoff.service';
import { inboxPage } from './inbox.page';

const DIR = path.join(process.cwd(), 'data', 'phone-inbox');
const TOKEN_FILE = path.join(DIR, 'token.json');
const KEEP_MS = 48 * 3600 * 1000;
const MAX = 4 * 1024 * 1024 * 1024;
const EXT = ['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.3gp'];

/** One permanent, unguessable link for your phone (bookmark it / add to home screen) — stays the same across restarts. */
function inboxToken(): string {
  fs.mkdirSync(DIR, { recursive: true });
  try { const t = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8')).token; if (/^[A-Za-z0-9_-]{20,40}$/.test(t)) return t; } catch { /* make one */ }
  const token = randomBytes(18).toString('base64url');
  fs.writeFileSync(TOKEN_FILE, JSON.stringify({ token }));
  return token;
}

const storage = diskStorage({
  destination: (_req, _file, cb) => { fs.mkdirSync(DIR, { recursive: true }); cb(null, DIR); },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    cb(null, `v-${Date.now()}-${randomBytes(3).toString('hex')}${EXT.includes(ext) ? ext : '.mp4'}`);
  },
});

/**
 * "From my phone": your phone opens one page on your Wi-Fi (scan the QR once), records or picks a video, and it lands
 * here — the editor on the laptop sees it within seconds. Nothing leaves your network; videos are deleted after 48 h.
 */
@Controller('phone-inbox')
export class InboxController {
  private readonly logger = new Logger(InboxController.name);
  constructor(private readonly handoff: HandoffService) {}

  private check(token: string) {
    if (token !== inboxToken()) throw new NotFoundException('Link not found — scan the QR code in the app again.');
  }

  private list() {
    fs.mkdirSync(DIR, { recursive: true });
    const now = Date.now();
    return fs.readdirSync(DIR)
      .filter(n => /^v-\d+-[0-9a-f]+\.\w+$/.test(n))
      .map(n => ({ name: n, at: Number(n.split('-')[1]), size: fs.statSync(path.join(DIR, n)).size }))
      .filter(f => { if (now - f.at > KEEP_MS) { fs.rm(path.join(DIR, f.name), { force: true }, () => null); return false; } return true; })
      .sort((a, b) => b.at - a.at);
  }

  /** GET /phone-inbox — for the laptop: the phone link + QR code + what has arrived. */
  @Get()
  async info() {
    const token = inboxToken();
    const urls = this.handoff.lanHosts().map(h => `${h}/phone-inbox/${token}/`);
    const qr = urls[0] ? await QRCode.toString(urls[0], { type: 'svg', margin: 1, width: 220, errorCorrectionLevel: 'M' }) : null;
    return { urls, qr, files: this.list() };
  }

  /** GET /phone-inbox/file/:name — the laptop fetches an arrived video (Range supported). */
  @Get('file/:name')
  file(@Param('name') name: string, @Req() req: Request, @Res() res: Response) {
    const f = this.list().find(x => x.name === name);
    if (!f) { res.status(404).json({ message: 'That video is gone (kept 48 hours).' }); return; }
    const p = path.join(DIR, f.name);
    const type = f.name.endsWith('.webm') ? 'video/webm' : f.name.endsWith('.mov') ? 'video/quicktime' : 'video/mp4';
    const m = /bytes=(\d*)-(\d*)/.exec(String(req.headers.range || ''));
    if (m) {
      const start = m[1] ? Number(m[1]) : 0;
      const end = m[2] ? Math.min(Number(m[2]), f.size - 1) : f.size - 1;
      res.status(206).set({ 'Content-Range': `bytes ${start}-${end}/${f.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1), 'Content-Type': type });
      fs.createReadStream(p, { start, end }).pipe(res);
    } else {
      res.set({ 'Content-Length': String(f.size), 'Content-Type': type, 'Accept-Ranges': 'bytes' });
      fs.createReadStream(p).pipe(res);
    }
  }

  @Delete('file/:name')
  remove(@Param('name') name: string) {
    const f = this.list().find(x => x.name === name);
    if (f) fs.rmSync(path.join(DIR, f.name), { force: true });
    return { deleted: !!f };
  }

  /** The phone page. */
  @Get(':token')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  page(@Param('token') token: string, @Res() res: Response) {
    if (token !== inboxToken()) return res.status(404).send('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font:16px system-ui;background:#0b0b10;color:#eee;padding:24px">Link not found — scan the QR code in the app again.</body>');
    if (!res.req.originalUrl.split('?')[0].endsWith('/')) return res.redirect(301, `${token}/`);
    return res.send(inboxPage());
  }

  /** POST /phone-inbox/:token/upload (multipart, field "video") — from the phone page; streamed to disk, up to 4 GB. */
  @Post(':token/upload')
  @UseInterceptors(FilesInterceptor('video', 5, { storage, limits: { fileSize: MAX } }))
  upload(@Param('token') token: string, @UploadedFiles() files: Express.Multer.File[]) {
    try { this.check(token); } catch (e) { for (const f of files || []) fs.rm(f.path, { force: true }, () => null); throw e; }
    if (!files?.length) throw new BadRequestException('No video received.');
    this.logger.log(`[Phone] ${files.length} video(s) arrived from the phone (${files.map(f => `${(f.size / 1e6).toFixed(0)} MB`).join(', ')})`);
    return { ok: true, count: files.length };
  }
}
