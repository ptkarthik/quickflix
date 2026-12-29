import { BadRequestException, Body, Controller, ForbiddenException, HttpCode, Delete, Get, Header, Logger, NotFoundException, Param, Post, Query, Req, Res, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as QRCode from 'qrcode';
import { diskStorage } from 'multer';
import { HandoffService } from './handoff.service';
import { fixName } from '../reels/zip.util';
import { inboxPage } from './inbox.page';
import { cameraPage } from './camera.page';
import { CameraServer } from './camera.server';
import { videoFacts, type VideoFacts } from './video-facts';
import { isHosted, publicUrl } from '../auth/hosted';
import { LiveMeet, isOwnScreen, type FromPhone, type FromScreen } from './live.store';
import { INBOX_DIR as DIR, OTHER_EXT, VIDEO_EXT, inboxDelete, inboxList } from './inbox.store';

const TOKEN_FILE = path.join(DIR, 'token.json');
const MAX = 4 * 1024 * 1024 * 1024;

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
    const id = `${Date.now()}-${randomBytes(3).toString('hex')}`;
    if (VIDEO_EXT.includes(ext) || file.mimetype?.startsWith('video/')) return cb(null, `v-${id}${VIDEO_EXT.includes(ext) ? ext : '.mp4'}`);
    if (OTHER_EXT.includes(ext)) return cb(null, `a-${id}${ext}`);
    cb(new BadRequestException('That kind of file can’t be used here — send a video, sound, GIF, picture or ZIP.'), '');
  },
});

/**
 * "From my phone": your phone opens one page on your Wi-Fi (scan the QR once), records or picks a video, and it lands
 * here — the editor on the laptop sees it within seconds. Nothing leaves your network; videos are deleted after 48 h.
 */
@Controller('phone-inbox')
export class InboxController {
  private readonly logger = new Logger(InboxController.name);
  private readonly live = new LiveMeet();
  constructor(private readonly handoff: HandoffService, private readonly camera: CameraServer) {}

  private check(token: string) {
    if (token !== inboxToken()) throw new NotFoundException('Link not found — scan the QR code in the app again.');
  }

  /** GET /phone-inbox — for the laptop: the phone link + QR code + what has arrived. */
  @Get()
  async info(@Query('all') all?: string) {
    const token = inboxToken();
    const urls = this.handoff.lanHosts().map(h => `${h}/phone-inbox/${token}/`);
    const qr = urls[0] ? await QRCode.toString(urls[0], { type: 'svg', margin: 1, width: 220, errorCorrectionLevel: 'M' }) : null;
    return { urls, qr, files: inboxList().filter(f => f.video || all === '1') };
  }

  /** GET /phone-inbox/file/:name — the laptop fetches an arrived video (Range supported). */
  @Get('file/:name')
  file(@Param('name') name: string, @Req() req: Request, @Res() res: Response) {
    const f = inboxList().find(x => x.name === name);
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

  /** GET /phone-inbox/about/:name — size, smoothness and length of an arrived video. */
  private readonly known = new Map<string, VideoFacts>();
  @Get('about/:name')
  async about(@Param('name') name: string): Promise<VideoFacts> {
    const f = inboxList().find(x => x.name === name && x.video);
    if (!f) throw new NotFoundException('That video is gone (kept 48 hours).');
    let a = this.known.get(name);
    if (!a) { a = await videoFacts(path.join(DIR, f.name)); this.known.set(name, a); }
    return a;
  }

  @Delete('file/:name')
  remove(@Param('name') name: string) {
    const f = inboxList().find(x => x.name === name);
    if (f) inboxDelete(f.name);
    return { deleted: !!f };
  }

  /** POST /phone-inbox/live — the app on this computer: is a phone camera on? (swaps the live picture's offer and answer) */
  @Post('live')
  @HttpCode(200)
  watch(@Req() req: Request, @Body() b: FromScreen) {
    // on a server the login has been checked already; there only the app's own pages count
    const own = isHosted() ? !req.headers.origin || req.headers.origin === publicUrl() : isOwnScreen(req.socket.remoteAddress, req.headers.origin);
    if (!own) throw new ForbiddenException('Only the app on this computer can watch.');
    if (typeof b?.viewer !== 'string') throw new BadRequestException('viewer missing');
    return this.live.fromScreen(b);
  }

  /** POST /phone-inbox/:token/live — the phone's camera page. */
  @Post(':token/live')
  @HttpCode(200)
  show(@Param('token') token: string, @Body() b: FromPhone) {
    this.check(token);
    if (typeof b?.phone !== 'string') throw new BadRequestException('phone missing');
    return this.live.fromPhone(b);
  }

  /** The recorder whose picture also shows on the computer. */
  @Get(':token/camera')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  cameraOnPhone(@Param('token') token: string) { this.check(token); return cameraPage(); }

  /** The phone page. */
  @Get(':token')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  page(@Param('token') token: string, @Res() res: Response) {
    if (token !== inboxToken()) return res.status(404).send('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font:16px system-ui;background:#0b0b10;color:#eee;padding:24px">Link not found — scan the QR code in the app again.</body>');
    if (!res.req.originalUrl.split('?')[0].endsWith('/')) return res.redirect(301, `${token}/`);
    return res.send(inboxPage(isHosted() ? 443 : this.camera.port));
  }

  /** POST /phone-inbox/:token/upload (multipart, field "video") — from the phone page; streamed to disk, up to 4 GB. */
  @Post(':token/upload')
  @UseInterceptors(FilesInterceptor('video', 30, { storage, limits: { fileSize: MAX } }))
  upload(@Param('token') token: string, @UploadedFiles() files: Express.Multer.File[]) {
    try { this.check(token); } catch (e) { for (const f of files || []) fs.rm(f.path, { force: true }, () => null); throw e; }
    if (!files?.length) throw new BadRequestException('No file received.');
    for (const f of files) fs.writeFileSync(`${f.path}.label`, (fixName(f.originalname || '') || f.filename).slice(0, 120));
    this.logger.log(`[Phone] ${files.length} file(s) arrived from the phone (${files.map(f => `${(f.size / 1e6).toFixed(0)} MB`).join(', ')})`);
    return { ok: true, count: files.length };
  }
}
