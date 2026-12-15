import { Body, Controller, Delete, Get, Header, Param, Post, Query, Res, StreamableFile, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import * as fs from 'node:fs';
import { HandoffService } from './handoff.service';
import { handoffPage } from './handoff.page';

/** "Send to phone": pick up a finished post on your phone, post it from the Instagram app with Instagram's music. */
@Controller('handoff')
export class HandoffController {
  constructor(private readonly handoff: HandoffService) {}

  /** POST /handoff (multipart): files = the slides (JPEGs, in order) or one MP4; caption; title. */
  @Post()
  @UseInterceptors(FilesInterceptor('files', 20, { limits: { fileSize: 300 * 1024 * 1024 } }))
  create(@UploadedFiles() files: Express.Multer.File[], @Body() body: { caption?: string; title?: string; target?: string; notes?: string; ytTitle?: string; ytDescription?: string }) {
    return this.handoff.create(files, body);
  }

  /** The phone page (open the link / scan the QR code). */
  @Get(':token')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  page(@Param('token') token: string, @Res() res: Response) {
    // relative file links ("f/01.jpg") need the trailing slash
    if (!res.req.originalUrl.split('?')[0].endsWith('/')) return res.redirect(301, `${token}/`);
    try {
      return res.send(handoffPage(this.handoff.meta(token)));
    } catch (e) {
      return res.status(404).send(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font:16px system-ui;background:#0b0b10;color:#eee;padding:24px">${(e as Error).message}</body>`);
    }
  }

  /** The pack as one ZIP that keeps its folders (?folder= for just one folder). */
  @Get(':token/zip')
  async zip(@Param('token') token: string, @Query('folder') folder: string | undefined, @Res() res: Response) {
    const z = await this.handoff.zip(token, folder || undefined);
    res.set({ 'Content-Type': 'application/zip', 'Content-Length': String(fs.statSync(z.path).size), 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename="${z.name.replace(/[^\x20-\x7e]|"/g, '_')}"; filename*=UTF-8''${encodeURIComponent(z.name)}` });
    const stream = fs.createReadStream(z.path);
    stream.on('close', () => fs.rm(z.path, { force: true }, () => undefined));
    stream.pipe(res);
  }

  @Get(':token/f/:name')
  file(@Param('token') token: string, @Param('name') name: string, @Query('dl') dl: string | undefined, @Res({ passthrough: true }) res: Response) {
    const f = this.handoff.file(token, name);
    res.set({ 'Content-Type': f.type, 'Content-Length': String(f.size), 'Cache-Control': 'private, max-age=3600', ...(dl ? { 'Content-Disposition': `attachment; filename="${name}"` } : {}) });
    return new StreamableFile(fs.createReadStream(f.path));
  }

  @Delete(':token')
  remove(@Param('token') token: string) {
    return this.handoff.remove(token);
  }
}
