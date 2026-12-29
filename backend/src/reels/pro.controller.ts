import { BadRequestException, Body, Controller, Get, Post, Query, Res, ServiceUnavailableException, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { OttAiService } from '../ott/ott-ai.service';
import { listLuts, saveLut } from './lut.util';
import { MediaService } from './media.service';
import { cubeOf, gradeOf, readFx } from './pro-core';
import { matchGrade, pixels, runFfmpeg } from './colour.util';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { lutFile } from './lut.util';
import { editPrompt, readAsk, readSteps } from './pro-ai.util';
import { soundChain } from './pro-ffmpeg';
import { FaceService } from '../library/face.service';
import { smoothFollow } from '../library/face.util';
import { FilmTrailersService } from './film-trailers.service';
import { cleanVoice } from './my-voice.util';
import { toDisk } from './upload.util';
import { SPEAK_VOICES, geminiSpeak, windowsSpeak } from './speak.util';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const FFMPEG: string | null = (() => { try { return require('ffmpeg-static'); } catch { return null; } })();
const clean = (t: string) => t.replace(/^[^{]*```(?:json)?/i, '').replace(/```[\s\S]*$/, '').trim();

/** The editing tools that need the computer or the AI: colour tables, hearing a voice effect, captions from speech, the AI editor. */
@Controller('reel-pro')
export class ProController {
  constructor(private readonly media: MediaService, private readonly ai: OttAiService, private readonly faces: FaceService, private readonly trailers: FilmTrailersService) {}

  /**
   * POST /reel-pro/speak {text, voice, style} → a voice-over, saved with your own videos (a sound for the Sounds row).
   * Gemini's voices (free key, any language); without it Windows' own English voice; else a clear message.
   */
  @Post('speak')
  async speak(@Body() b: { text?: string; voice?: string; style?: string }) {
    const text = String(b?.text || '').replace(/\s+/g, ' ').trim().slice(0, 1500);
    if (!text) throw new BadRequestException('Type what the voice should say.');
    if (!FFMPEG) throw new ServiceUnavailableException('ffmpeg is missing.');
    const voice = SPEAK_VOICES[String(b?.voice)] || SPEAK_VOICES.warm;
    const style = String(b?.style || '').replace(/[^\p{L} ,'-]/gu, '').slice(0, 60);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cineai-speak-'));
    try {
      const wav = path.join(dir, 'voice.wav');
      const g = await geminiSpeak(text, voice.gemini, style);
      let input: string[];
      let by: string;
      if (g) { fs.writeFileSync(path.join(dir, 'voice.pcm'), g.pcm); input = ['-f', 's16le', '-ar', '24000', '-ac', '1', '-i', 'voice.pcm']; by = 'Gemini'; }
      else if (await windowsSpeak(text, wav)) { input = ['-i', 'voice.wav']; by = 'Windows'; }
      else throw new ServiceUnavailableException('No voice could be made (no free Gemini key, or it didn’t answer). Record your own voice under My videos → Record me.');
      const mp4 = path.join(dir, 'voice.mp4');
      // kept as a small video with your other videos, so it goes on the timeline like them
      await runFfmpeg(FFMPEG, ['-y', '-f', 'lavfi', '-i', 'color=black:s=64x64:r=5', ...input, '-shortest', '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-tune', 'stillimage', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', 'voice.mp4'], dir);
      if (!fs.existsSync(mp4) || !fs.statSync(mp4).size) throw new ServiceUnavailableException('The voice couldn’t be saved.');
      const s = await this.trailers.addMine({ path: mp4, originalname: 'voice.mp4', size: fs.statSync(mp4).size }, { name: `Voice-over: ${text.slice(0, 40)}${text.length > 40 ? '…' : ''}` });
      return { ref: `trl:${s.id}`, from: 'mine', kind: 'sound', name: s.name, group: 'My videos', secs: s.duration, hasAudio: true, by };
    } finally { fs.rm(dir, { recursive: true, force: true }, () => null); }
  }

  /** POST /reel-pro/my-voice (multipart: sound; name, whole) → your own recorded line, cleaned, saved with your videos (a sound for the Sounds row) */
  @Post('my-voice')
  @UseInterceptors(FileInterceptor('sound', { storage: toDisk, limits: { fileSize: 200 * 1024 * 1024 } }))
  async myVoice(@UploadedFile() f: Express.Multer.File | undefined, @Body() b: { name?: string; whole?: string }) {
    if (!f) throw new BadRequestException('The recording didn’t arrive. Try again.');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cineai-myvoice-'));
    try {
      if (!FFMPEG) throw new ServiceUnavailableException('ffmpeg is missing.');
      const v = await cleanVoice(FFMPEG, f.path, dir, b?.whole === '1').catch(() => { throw new BadRequestException('That recording couldn’t be read. Record it again.'); });
      if (!v) throw new BadRequestException('Nothing was heard. Speak closer to the microphone, or pick another one.');
      await runFfmpeg(FFMPEG, ['-y', '-f', 'lavfi', '-i', 'color=black:s=64x64:r=5', '-i', 'voice.wav', '-shortest', '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-tune', 'stillimage', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', 'voice.mp4'], dir);
      const mp4 = path.join(dir, 'voice.mp4');
      const s = await this.trailers.addMine({ path: mp4, originalname: 'voice.mp4', size: fs.statSync(mp4).size }, { name: `My voice: ${String(b?.name || 'recording').replace(/\s+/g, ' ').trim().slice(0, 60)}` });
      return { ref: `trl:${s.id}`, from: 'mine', kind: 'sound', name: s.name, group: 'My videos', secs: Math.min(s.duration, Math.round(v.secs * 100) / 100), hasAudio: true };
    } finally { fs.rm(f.path, { force: true }, () => null); fs.rm(dir, { recursive: true, force: true }, () => null); }
  }

  /** POST /reel-pro/follow {ref, start, end} → where the main face is along that part: points [seconds into it, 0–1 across]. */
  @Post('follow')
  async follow(@Body() b: { ref?: string; start?: number; end?: number }) {
    const m = await this.media.resolve(String(b?.ref || ''));
    if (!m || !FFMPEG) throw new BadRequestException('That video is gone.');
    const start = Math.max(0, Number(b?.start) || 0);
    const len = Math.min(120, Math.max(0.5, (Number(b?.end) || start + 10) - start));
    const raw = await this.faces.seen(FFMPEG, m.path, start, len);
    const xs = raw.flatMap(r => (r[1] === null ? [] : [r[1]])).sort((a, b) => a - b);
    // `face`: where it mostly is, only when there is one for at least half of the time
    return { points: smoothFollow(raw), face: xs.length >= raw.length / 2 && xs.length ? xs[Math.floor(xs.length / 2)] : null, wide: !!m.size && m.size.w > m.size.h, size: m.size || null };
  }

  /**
   * GET /reel-pro/scope?ref&t&kind=wave|vector&fx={json} → a colour check of that moment, as the finished Reel colours it:
   * the waveform (brightness from left to right) or the vectorscope (where the colours lie; skin sits on one line).
   */
  @Get('scope')
  async scope(@Query() q: Record<string, string>, @Res() res: Response) {
    const m = await this.media.resolve(String(q.ref || ''));
    if (!m || !FFMPEG) throw new BadRequestException('That video is gone.');
    let fx = null;
    try { fx = readFx(JSON.parse(q.fx || '{}')); } catch { /* none */ }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cineai-scope-'));
    try {
      const chain: string[] = ['scale=480:-2'];
      const g = gradeOf(fx);
      if (g) { fs.writeFileSync(path.join(dir, 'g.cube'), cubeOf(g)); chain.push('lut3d=file=g.cube'); }
      const own = fx?.lut ? lutFile(fx.lut) : null;
      if (own) { fs.copyFileSync(own, path.join(dir, 'l.cube')); chain.push('lut3d=file=l.cube'); }
      chain.push(q.kind === 'vector' ? 'format=yuv444p,vectorscope=mode=color3:graticule=green:flags=name+white,scale=320:320' : 'format=yuv444p,waveform=filter=lowpass:scale=ire:graticule=green:flags=numbers+dots:display=overlay:intensity=0.12,scale=480:240');
      const png = await pixels(FFMPEG, ['-ss', String(Math.max(0, Number(q.t) || 0)), '-i', m.path, '-frames:v', '1', '-vf', chain.join(','), '-f', 'image2', '-c:v', 'png', 'pipe:1'], dir);
      res.type('image/png').set('Cache-Control', 'private, max-age=60').send(png);
    } finally { fs.rm(dir, { recursive: true, force: true }, () => null); }
  }

  /** POST /reel-pro/match (multipart: file = a picture whose colours you like; ref, t = the moment to colour) → colour settings. */
  @Post('match')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }))
  async match(@UploadedFile() f: Express.Multer.File | undefined, @Body() b: { ref?: string; t?: string }) {
    if (!f || !FFMPEG) throw new BadRequestException('Choose a picture.');
    const m = await this.media.resolve(String(b?.ref || ''));
    if (!m) throw new BadRequestException('That video is gone.');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cineai-match-'));
    try {
      const pic = path.join(dir, 'ref');
      fs.writeFileSync(pic, f.buffer);
      const raw = (args: string[]) => pixels(FFMPEG!, [...args, '-frames:v', '1', '-vf', 'scale=96:96', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], dir);
      const want = await raw(['-i', pic]).catch(() => { throw new BadRequestException('That picture couldn’t be read.'); });
      const have = await raw(['-ss', String(Math.max(0, Number(b?.t) || 0)), '-i', m.path]);
      return { grade: matchGrade(have, want) };
    } finally { fs.rm(dir, { recursive: true, force: true }, () => null); }
  }

  /** POST /reel-pro/translate {language, lines: string[]} → the same lines in that language (subtitles: short, spoken style). */
  @Post('translate')
  async translate(@Body() b: { language?: string; lines?: unknown }) {
    const language = String(b?.language || '').replace(/[^\p{L} ()-]/gu, '').slice(0, 30);
    const lines = (Array.isArray(b?.lines) ? b.lines : []).slice(0, 200).map(x => String(x ?? '').slice(0, 200));
    if (!language || !lines.length) throw new BadRequestException('Say the language and the lines.');
    const read = (t: string) => { try { const v = JSON.parse(clean(t).replace(/^[^[{]*/, '')); const a = Array.isArray(v) ? v : (v as { lines?: unknown }).lines; return Array.isArray(a) && a.length === lines.length ? a.map(x => String(x ?? '').trim().slice(0, 240)) : null; } catch { return null; } };
    const prompt = `Translate these video subtitles into ${language}. Keep each line short and natural, the way people speak (not formal), same meaning, same order, one line out for each line in. Film names and people's names stay as they are. Answer ONLY with JSON: {"lines": [...]} with exactly ${lines.length} strings.\n\n${JSON.stringify(lines)}`;
    const r = await this.ai.generateParts([{ text: prompt }], { json: true, maxTokens: 4000, temperature: 0.3, timeoutMs: 60000, accept: t => !!read(t) });
    const out = read(r.text);
    if (!out) throw new ServiceUnavailableException('The translation didn’t come back right. Try again.');
    return { lines: out, model: r.model };
  }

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
    let more = {};
    try { more = JSON.parse(q.fx || '{}'); } catch { /* none */ }
    const fx = readFx({ ...more, voice: q.voice, pan: Number(q.pan) || 0 });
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
