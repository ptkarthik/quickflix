import { BadRequestException, Body, Controller, Get, Post, Query, Res, ServiceUnavailableException, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { OttAiService } from '../ott/ott-ai.service';
import { listLuts, saveLut } from './lut.util';
import { MediaService } from './media.service';
import { readFx } from './pro-core';
import { editPrompt, readAsk, readSteps } from './pro-ai.util';
import { soundChain } from './pro-ffmpeg';

const clean = (t: string) => t.replace(/^[^{]*```(?:json)?/i, '').replace(/```[\s\S]*$/, '').trim();

/** The editing tools that need the computer or the AI: colour tables, hearing a voice effect, captions from speech, the AI editor. */
@Controller('reel-pro')
export class ProController {
  constructor(private readonly media: MediaService, private readonly ai: OttAiService) {}

  @Get('luts')
  luts() { return listLuts(); }

  /** POST /reel-pro/luts (multipart: file = a .cube) */
  @Post('luts')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 30 * 1024 * 1024 } }))
  addLut(@UploadedFile() f?: Express.Multer.File) {
    const l = f ? saveLut(f.buffer, f.originalname) : null;
    if (!l) throw new BadRequestException('That isn’t a 3D colour table (.cube).');
    return l;
  }

  /** GET /reel-pro/listen?ref=&start=&len=&voice=&pan= : a few seconds as they'll sound in the Reel (MP3). */
  @Get('listen')
  async listen(@Query() q: Record<string, string>, @Res() res: Response) {
    const len = Math.min(12, Math.max(0.5, Number(q.len) || 6));
    const fx = readFx({ voice: q.voice, pan: Number(q.pan) || 0 });
    const mp3 = await this.media.sound(q.ref, Math.max(0, Number(q.start) || 0), len, soundChain(fx, len));
    res.type('audio/mpeg').set('Cache-Control', 'private, max-age=600').send(mp3);
  }

  /** POST /reel-pro/words {ref, start, end} → what is said in that part, word by word with times (free speech-to-text). */
  @Post('words')
  async words(@Body() b: { ref?: string; start?: number; end?: number }) {
    const start = Math.max(0, Number(b?.start) || 0);
    const len = Math.min(180, Math.max(0.5, (Number(b?.end) || start + 60) - start));
    const t = await this.ai.transcribe(await this.media.sound(String(b?.ref || ''), start, len, ''), 'clip.mp3');
    if (!t) throw new ServiceUnavailableException('Speech-to-text isn’t available right now (no free key, or it didn’t answer). Paste the words yourself: they’re timed for you.');
    const words = t.words.length ? t.words : t.segments.flatMap(s => { const w = s.text.split(/\s+/).filter(Boolean); const d = (s.end - s.start) / Math.max(1, w.length); return w.map((word, i) => ({ word, start: s.start + i * d, end: s.start + (i + 1) * d })); });
    return { language: t.language, words: words.map(w => ({ word: w.word, start: Math.round((start + w.start) * 100) / 100, end: Math.round((start + w.end) * 100) / 100 })) };
  }

  /** POST /reel-pro/edit {mode, wish, title, total, pieces, texts, offers, moods} → small steps to tick (see pro-ai.util). */
  @Post('edit')
  async edit(@Body() b: unknown) {
    const ask = readAsk(b);
    if (!ask.pieces.length && !ask.offers.length) throw new BadRequestException('Put something on the timeline first.');
    const read = (t: string) => { try { return readSteps(JSON.parse(clean(t)), ask); } catch { return null; } };
    const r = await this.ai.generateParts([{ text: editPrompt(ask) }], { json: true, maxTokens: 3500, temperature: 0.7, timeoutMs: 60000, accept: t => !!read(t)?.steps.length });
    const out = read(r.text);
    if (!out?.steps.length) throw new ServiceUnavailableException('The AI had no usable idea. Try again, or use a ready-made style.');
    return { ...out, model: r.model };
  }
}
