import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res, UploadedFile, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FileFieldsInterceptor, FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { sendFile } from '../handoff/send-file';
import { FilmTrailersService } from './film-trailers.service';
import { MediaService } from './media.service';
import { BIG_UPLOAD, dropUploads, toDisk } from './upload.util';

/** The tray next to every Reel's timeline: saved trailers, your videos, the Library, recent cuts, the phone. */
@Controller('reel-media')
export class MediaController {
  constructor(private readonly media: MediaService, private readonly trailers: FilmTrailersService) {}

  /** GET /reel-media?from=trailer|mine|library|cut|phone&kind=video|gif|sound&q=&film=&limit= */
  @Get()
  list(@Query() q: Record<string, string>) { return this.media.list(q); }

  @Get('file')
  async file(@Query('ref') ref: string, @Req() req: Request, @Res() res: Response) { const f = await this.media.file(ref); sendFile(req, res, f.path, f.type); }

  /** GET /reel-media/wave?ref=&start=&end=&n= — how loud it is along the way (0–1), for the timeline's sound waves. */
  @Get('wave')
  wave(@Query() q: Record<string, string>) { return this.media.wave(q.ref || '', Number(q.start) || 0, Number(q.end) || 0, Number(q.n) || 100); }

  @Get('thumb')
  async thumb(@Query('ref') ref: string, @Query('t') t: string, @Req() req: Request, @Res() res: Response) { sendFile(req, res, await this.media.thumb(ref, Number(t)), 'image/jpeg'); }

  /** POST /reel-media/use {ref} → the item as the timeline keeps it (cuts and phone files are copied, they'd expire). */
  @Post('use')
  use(@Body() b: { ref?: unknown }) { return this.media.use(b?.ref); }

  /** POST /reel-media/mine (multipart: video; name, film): your own video, kept as it is. */
  @Post('mine')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'video', maxCount: 1 }], { storage: toDisk, limits: { fileSize: BIG_UPLOAD } }))
  async mine(@UploadedFiles() files: { video?: Express.Multer.File[] }, @Body('name') name?: string, @Body('film') film?: string) {
    const f = files?.video?.[0];
    if (!f) throw new BadRequestException('Choose a video.');
    try { return await this.media.addMine(f, name, film); } catch (e) { dropUploads(files); throw e; }
  }

  /** POST /reel-media/picture (multipart: picture; name, credit) → {ref: "pic:…"}: a picture the timeline can keep */
  @Post('picture')
  @UseInterceptors(FileInterceptor('picture', { limits: { fileSize: 25 * 1024 * 1024 } }))
  picture(@UploadedFile() f?: Express.Multer.File, @Body('name') name?: string, @Body('credit') credit?: string) {
    if (!f?.buffer) throw new BadRequestException('Choose a picture.');
    return this.media.addPicture(f.buffer, name, credit);
  }

  /** GET /reel-media/free?title=&year= : trailers of that film with an open licence. */
  @Get('free')
  free(@Query('title') title: string, @Query('year') year?: string) { return this.media.free(title || '', year); }

  @Post('free')
  addFree(@Body() b: { title?: unknown; year?: unknown; id?: unknown }) { return this.media.addFree(b || {}); }

  /** PATCH /reel-media/saved/:id {clips?, film?, name?} */
  @Patch('saved/:id')
  update(@Param('id') id: string, @Body() b: { clips?: unknown; film?: unknown; name?: unknown }) { return this.trailers.update(id, b || {}); }

  @Delete('saved/:id')
  remove(@Param('id') id: string) { return this.trailers.remove(id); }
}
