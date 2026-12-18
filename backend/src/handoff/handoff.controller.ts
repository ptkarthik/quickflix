import { Body, Controller, Delete, Get, Header, Param, Post, Query, Req, Res, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import * as fs from 'node:fs';
import { HandoffService } from './handoff.service';
import { handoffPage } from './handoff.page';
import { sendFile } from './send-file';

const COVERS = { name: 'covers', maxCount: 4 };
interface Uploads { files?: Express.Multer.File[]; video?: Express.Multer.File[]; covers?: Express.Multer.File[] }

/** "Send to phone": pick up a finished post on your phone, post it from the Instagram app with Instagram's music. */
@Controller('handoff')
export class HandoffController {
  constructor(private readonly handoff: HandoffService) {}

  /** POST /handoff (multipart): files = the slides (JPEGs, in order) or one MP4; covers = separate cover pictures; caption; title. Covers alone are fine too. */
  @Post()
  @UseInterceptors(FileFieldsInterceptor([{ name: 'files', maxCount: 20 }, COVERS], { limits: { fileSize: 300 * 1024 * 1024 } }))
  create(@UploadedFiles() up: Uploads | undefined, @Body() body: { caption?: string; title?: string; target?: string; notes?: string; ytTitle?: string; ytDescription?: string }) {
    return this.handoff.create(up?.files || [], body, up?.covers);
  }

  /** POST /handoff/formats (multipart): video = one finished Reel; title, caption, ytTitle, ytDescription, notes, wide ('0' = only 9:16); covers = separate cover pictures. */
  @Post('formats')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'video', maxCount: 1 }, COVERS], { limits: { fileSize: 300 * 1024 * 1024 } }))
  formats(@UploadedFiles() up: Uploads | undefined, @Body() body: Record<string, string>) { return this.handoff.formats(up?.video?.[0], body || {}, up?.covers); }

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
  file(@Param('token') token: string, @Param('name') name: string, @Query('dl') dl: string | undefined, @Req() req: Request, @Res() res: Response) {
    const f = this.handoff.file(token, name);
    sendFile(req, res, f.path, f.type, dl ? { name } : {});
  }

  @Delete(':token')
  remove(@Param('token') token: string) {
    return this.handoff.remove(token);
  }
}
