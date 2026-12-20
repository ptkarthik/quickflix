import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Query, Res, StreamableFile, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { ReelTemplateService } from './reel-template.service';

/** Reel templates learnt from viral Shorts: /reels/templates */
@Controller('reels/templates')
export class ReelTemplatesController {
  constructor(private readonly templates: ReelTemplateService) {}

  @Get()
  list() { return this.templates.list(); }

  /** POST /reels/templates {url, title?, channel?, views?, seconds?, film?} — Gemini watches the Short (~1–3 min); saved. ?force=true watches again. */
  @Post()
  make(@Body() body: Record<string, unknown>, @Query('force') force?: string) { return this.templates.make(body || {}, force === 'true'); }

  /** POST /reels/templates/file {ref, title?} — the editing of a Reel you have as a video (from the tray next to the timeline). */
  @Post('file')
  fromFile(@Body() body: Record<string, unknown>) { return this.templates.fromFile(body || {}); }

  @Get(':id')
  get(@Param('id') id: string) { return this.templates.get(id); }

  /** The template's shot lengths for a Reel of `seconds` (trailer auto-cut uses them). */
  @Get(':id/rhythm')
  rhythm(@Param('id') id: string, @Query('seconds') seconds?: string) { return this.templates.rhythm(id, seconds ? Number(seconds) : null); }

  /** Its meme / GIF / sound moments, matched to your Fun library and GIPHY. */
  @Get(':id/fun')
  fun(@Param('id') id: string) { return this.templates.funMatches(id); }

  /** POST /reels/templates/:id/reel {film:{title, year?, tmdbId?, kind?, language?}, lang: en|mix|ta, seconds?} — captions for your film + timings + GIFs / sounds, ready to render. */
  @Post(':id/reel')
  reel(@Param('id') id: string, @Body() body: Record<string, unknown>) { return this.templates.reelPlan(id, body || {}); }

  /**
   * POST /reels/templates/:id/render (multipart): talk = your talking video, trailer = the film's trailer (optional),
   * captions[] = caption PNGs; options = JSON {seconds, talkStart, clips, captions:[{start,end}], fun:[{id,at,dur}], zooms, layout:{mode?, face?}, trailerVolume}.
   */
  @Post(':id/render')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'talk', maxCount: 1 }, { name: 'trailer', maxCount: 1 }, { name: 'captions', maxCount: 30 }], { limits: { fileSize: 900 * 1024 * 1024 } }))
  async render(@Param('id') id: string, @UploadedFiles() files: { talk?: Express.Multer.File[]; trailer?: Express.Multer.File[]; captions?: Express.Multer.File[] }, @Body('options') options: string, @Res({ passthrough: true }) res: Response) {
    let opts: Record<string, unknown> = {};
    try { opts = JSON.parse(options || '{}'); } catch { /* defaults */ }
    const talk = files?.talk?.[0];
    if (!talk) throw new BadRequestException('Add your talking video.');
    const r = await this.templates.renderWithFace(id, { talk, trailer: files.trailer?.[0] || null, captions: (files.captions || []).map(f => f.buffer), options: opts });
    res.set({ 'Content-Type': 'video/mp4', 'Content-Disposition': 'attachment; filename="template-reel.mp4"', 'X-Reel-Seconds': r.seconds.toFixed(1), 'Access-Control-Expose-Headers': 'X-Reel-Seconds' });
    return new StreamableFile(r.mp4);
  }

  @Delete(':id')
  remove(@Param('id') id: string) { return this.templates.remove(id); }
}
