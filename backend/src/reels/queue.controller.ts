import { Body, Controller, Delete, Get, Param, Post, Req, Res, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { sendFile } from '../handoff/send-file';
import { QueueService } from './queue.service';

const json = (s: unknown) => { try { const v = JSON.parse(String(s || '{}')); return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}; } catch { return {}; } };

/** The render queue: Reels made in the background, one after another. */
@Controller('reel-queue')
export class QueueController {
  constructor(private readonly queue: QueueService) {}

  /** POST /reel-queue (multipart): what /reels/film-trailers/render takes, plus cover, end, bookend (JSON), title, caption. */
  @Post()
  @UseInterceptors(FileFieldsInterceptor([{ name: 'cards', maxCount: 40 }, { name: 'audio', maxCount: 1 }, { name: 'overlay', maxCount: 1 }, { name: 'pics', maxCount: 1500 }, { name: 'cover', maxCount: 1 }, { name: 'end', maxCount: 1 }], { limits: { fileSize: 30 * 1024 * 1024 } }))
  add(@UploadedFiles() f: Record<string, Express.Multer.File[] | undefined>, @Body() b: Record<string, string>) {
    const a = f?.audio?.[0];
    return this.queue.add({
      title: b.title, caption: b.caption, options: json(b.options), bookend: json(b.bookend),
      cards: (f?.cards || []).map(x => x.buffer), pics: (f?.pics || []).map(x => x.buffer), audio: a ? { buffer: a.buffer, name: a.originalname } : null,
      overlay: f?.overlay?.[0]?.buffer || null, cover: f?.cover?.[0]?.buffer || null, end: f?.end?.[0]?.buffer || null,
    });
  }

  @Get()
  list() { return this.queue.list(); }

  @Get(':id/file')
  file(@Param('id') id: string, @Req() req: Request, @Res() res: Response) { sendFile(req, res, this.queue.file(id), 'video/mp4'); }

  @Post(':id/retry')
  retry(@Param('id') id: string) { return this.queue.retry(id); }

  @Delete(':id')
  remove(@Param('id') id: string) { return this.queue.remove(id); }
}
