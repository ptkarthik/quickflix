import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res, StreamableFile, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import * as fs from 'node:fs';
import { ReelsService } from './reels.service';
import { TalkService } from './talk.service';
import { FunService } from './fun.service';
import { FilmTrailersService } from './film-trailers.service';
import { MediaService } from './media.service';
import { sendFile } from '../handoff/send-file';
import { HandoffService } from '../handoff/handoff.service';
import { BIG_UPLOAD, dropUploads, readUpload, toDisk } from './upload.util';
import type { FunRender } from './fun.util';

@Controller('reels')
export class ReelsController {
  constructor(private readonly reels: ReelsService, private readonly talk: TalkService, private readonly fun: FunService, private readonly filmTrailers: FilmTrailersService, private readonly handoff: HandoffService, private readonly media: MediaService) {}

  /**
   * POST /reels/film-trailers (multipart): video = a film's trailer file, OR url = a Drive / Dropbox / press-kit link;
   * options = JSON {count, length, style}. Reads it once and returns {id, name, duration, clips} (its best shots).
   */
  @Post('film-trailers')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'video', maxCount: 1 }], { storage: toDisk, limits: { fileSize: BIG_UPLOAD } }))
  filmTrailerAdd(@UploadedFiles() files: { video?: Express.Multer.File[] }, @Body('url') url: string, @Body('options') options: string) {
    let o: Record<string, unknown> = {};
    try { o = JSON.parse(options || '{}'); } catch {}
    return this.filmTrailers.add({ file: files?.video?.[0], url: url || undefined, film: typeof o.film === 'string' ? o.film : undefined }, FilmTrailersService.cutOptions(o)).catch(e => { dropUploads(files); throw e; });
  }

  /** POST /reels/film-trailers/stills {title, year?, count, length} — no trailer file: official TMDB stills become a moving clip. */
  @Post('film-trailers/stills')
  filmStills(@Body() body: Record<string, unknown>) {
    return this.filmTrailers.addStills(body, FilmTrailersService.cutOptions(body));
  }

  /** POST /reels/film-trailers/:id/match {sentences:[{text, secs}], tone?} — the film's pictures matched to what you say, no repeats. */
  @Post('film-trailers/:id/match')
  filmStillsMatch(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.filmTrailers.matchStills(id, body);
  }

  @Post('film-trailers/:id/recut')
  filmTrailerRecut(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.filmTrailers.recut(id, FilmTrailersService.cutOptions(body));
  }

  /** GET /reels/film-trailers/:id/file — the stored trailer, with Range support so the preview player can seek. */
  @Get('film-trailers/:id/file')
  filmTrailerFile(@Param('id') id: string, @Req() req: Request, @Res() res: Response) {
    const s = this.filmTrailers.get(id);
    if (!s) { res.status(404).json({ message: 'TRAILER_GONE' }); return; }
    const f = this.filmTrailers.watch(id)!; // a copy browsers can play, when the original isn't
    sendFile(req, res, f, f.endsWith('.webm') ? 'video/webm' : f.endsWith('.mov') ? 'video/quicktime' : 'video/mp4');
  }

  /** GET /reels/film-trailers/progress — what the Reel being made is doing now (null: nothing). */
  @Get('film-trailers/progress')
  renderProgress() { return { now: this.filmTrailers.progress() }; }

  /** POST /reels/film-trailers/stop — stop the Reel being made (and any waiting). */
  @Post('film-trailers/stop')
  renderStop() { return this.filmTrailers.stopAll(); }

  /** POST /reels/film-trailers/render (multipart): cards[] (the post's slides), outro (JPEG); options = JSON {films:[{trailerId, clips, card}], style, …}. */
  @Post('film-trailers/render')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'cards', maxCount: 40 }, { name: 'outro', maxCount: 1 }, { name: 'audio', maxCount: 1 }, { name: 'overlay', maxCount: 1 }, { name: 'pics', maxCount: 1500 }], { limits: { fileSize: 30 * 1024 * 1024 } }))
  async filmTrailerRender(@UploadedFiles() files: Record<string, Express.Multer.File[] | undefined>, @Body('options') options: string, @Res({ passthrough: true }) res: Response) {
    let o: Record<string, unknown> = {};
    try { o = JSON.parse(options || '{}'); } catch {}
    const a = files?.audio?.[0];
    const r = await this.filmTrailers.render({ cards: (files?.cards || []).map(f => f.buffer), outro: files?.outro?.[0]?.buffer || null, options: o, audio: a ? { buffer: a.buffer, name: a.originalname } : null, overlay: files?.overlay?.[0]?.buffer || null, pics: (files?.pics || []).map(f => f.buffer), media: this.media.resolve });
    res.set({
      'Content-Type': 'video/mp4', 'Content-Disposition': 'attachment; filename="trailers-reel.mp4"',
      'X-Reel-Seconds': r.seconds.toFixed(1), 'X-Reel-Credit': r.credit ? encodeURIComponent(r.credit) : '',
      'X-Reel-Cover': r.coverAt != null ? String(r.coverAt) : '', 'X-Reel-Plain-Cuts': r.plainCuts ? '1' : '',
      'Access-Control-Expose-Headers': 'X-Reel-Seconds, X-Reel-Credit, X-Reel-Cover, X-Reel-Plain-Cuts',
    });
    return new StreamableFile(r.mp4);
  }

  /** GET /reels/fun — the sound-effect + sticker library (and its download progress). */
  @Get('fun')
  funCatalog() { return this.fun.catalog(); }

  /** POST /reels/fun/download — download / build the whole library in the background (once). */
  @Post('fun/download')
  funDownload() { return this.fun.start(); }

  @Get('fun/status')
  funStatus() { return this.fun.getStatus(); }

  /** GET /reels/fun/file/:id[?thumb=1] — play / show one item. */
  @Get('fun/file/:id')
  async funFile(@Param('id') id: string, @Query('thumb') thumb: string, @Res({ passthrough: true }) res: Response) {
    const f = await this.fun.file(id, thumb === '1');
    res.set({ 'Content-Type': f.type, 'Cache-Control': 'public, max-age=86400' });
    return new StreamableFile(fs.createReadStream(f.path));
  }

  /** POST /reels/fun/mine (multipart file) — add your own sound or sticker. */
  @Post('fun/mine')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'file', maxCount: 1 }], { limits: { fileSize: 40 * 1024 * 1024 } }))
  funMine(@UploadedFiles() files: { file?: Express.Multer.File[] }, @Body('name') name: string, @Body('mood') mood: string) {
    const f = files?.file?.[0];
    if (!f) throw new BadRequestException('Choose a file.');
    return this.fun.addMine(f, name, { mood });
  }

  /** POST /reels/fun/drop (multipart files) — the storage: drop any sounds, sound packs, GIFs, pictures, meme videos, compilations or ZIPs; the app sorts each one. */
  @Post('fun/drop')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'file', maxCount: 50 }], { storage: toDisk, limits: { fileSize: 2 * 1024 * 1024 * 1024 } }))
  funDrop(@UploadedFiles() files: { file?: Express.Multer.File[] }) {
    if (!files?.file?.length) throw new BadRequestException('Choose a file.');
    return this.fun.drop(files.file);
  }

  /** GET /reels/fun/drop/status — what the storage is doing with your files. */
  @Get('fun/drop/status')
  funDropStatus() { return this.fun.dropStatus(); }

  /** POST /reels/fun/freesound — get real recorded Indian instrument + crowd sounds (CC0) with your free Freesound key. */
  @Post('fun/freesound')
  funFreesound() { return this.fun.startFreesound(); }

  /** PATCH /reels/fun/mine/:id {mood?, name?} — which mood the AI uses your item for. */
  @Patch('fun/mine/:id')
  funUpdate(@Param('id') id: string, @Body() body: { mood?: unknown; name?: unknown }) { return this.fun.updateMine(id, body || {}); }

  /** GET /reels/fun/giphy?q=&kind=gifs|stickers — search GIPHY (needs your free GIPHY_API_KEY in backend/.env); empty q = trending. */
  @Get('fun/giphy')
  funGiphy(@Query('q') q: string, @Query('kind') kind: string) { return this.fun.giphySearch(q || '', kind === 'stickers' ? 'stickers' : 'gifs'); }

  /** POST /reels/fun/giphy {id, mood?} — add the GIF you picked to your library. */
  @Post('fun/giphy')
  funGiphyAdd(@Body() body: { id?: string; mood?: string }) { return this.fun.giphyAdd(String(body?.id || ''), body?.mood); }

  /** what to export: the items you ticked (ids, in that order) or a group; + each clip's sound as MP3 when asked */
  private exportSel(body: { ids?: unknown; group?: unknown; sounds?: unknown; title?: unknown }) {
    const ids = Array.isArray(body?.ids) ? body.ids.filter((x): x is string => typeof x === 'string').slice(0, 1000) : [];
    const group = typeof body?.group === 'string' ? body.group : '';
    if (!ids.length && !group) throw new BadRequestException('Pick some items to export first.');
    const title = typeof body?.title === 'string' ? body.title.slice(0, 80) : '';
    return { sel: { ids, group }, sounds: body?.sounds === true, title };
  }

  /** POST /reels/fun/export.zip {ids? | group?, sounds?, title?} — the picked library items, numbered and named, as one ZIP. */
  @Post('fun/export.zip')
  async funExportZip(@Body() body: { ids?: unknown; group?: unknown; sounds?: unknown; title?: unknown }, @Res() res: Response) {
    const x = this.exportSel(body);
    const z = await this.fun.exportZip(x.sel, x.sounds, x.title);
    res.set({ 'Content-Type': 'application/zip', 'Content-Length': String(fs.statSync(z.path).size), 'X-Export-Count': String(z.count), 'Access-Control-Expose-Headers': 'X-Export-Count, Content-Disposition', 'Content-Disposition': `attachment; filename="${z.name.replace(/[^\x20-\x7e]|"/g, '_')}"; filename*=UTF-8''${encodeURIComponent(z.name)}` });
    const stream = fs.createReadStream(z.path);
    stream.on('close', () => fs.rm(z.path, { force: true }, () => undefined));
    stream.pipe(res);
  }

  /** POST /reels/fun/export/phone {ids? | group?, sounds?, title?} — the same files as a link + QR for your phone (same Wi-Fi, 24 h). */
  @Post('fun/export/phone')
  async funExportPhone(@Body() body: { ids?: unknown; group?: unknown; sounds?: unknown; title?: unknown }) {
    const x = this.exportSel(body);
    const files = await this.fun.exportFiles(x.sel, x.sounds);
    if (!files.length) throw new BadRequestException('Nothing to export — pick some items first.');
    return this.handoff.createPack(files, x.title || (x.sel.group === '*' ? 'My clips' : x.sel.group) || 'From my library');
  }

  /** GET /reels/fun/export/file/:id — one item as a file every phone and app opens (GIF, MP3, MP4). */
  @Get('fun/export/file/:id')
  async funExportFile(@Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const [f] = await this.fun.exportFiles({ ids: [id] }, false);
    if (!f) throw new BadRequestException('That item’s file is missing.');
    const name = f.name.replace(/^\d+ - /, '');
    res.set({ 'Content-Type': f.type, 'Content-Length': String(fs.statSync(f.src).size), 'Content-Disposition': `attachment; filename="${name.replace(/[^\x20-\x7e]|"/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}` });
    return new StreamableFile(fs.createReadStream(f.src));
  }

  @Delete('fun/mine/:id')
  funRemove(@Param('id') id: string) { return this.fun.removeMine(id); }

  /** POST /reels/talk/analyze (multipart): video = your talking video; options = JSON {films: string[], script: latin|native}. */
  @Post('talk/analyze')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'video', maxCount: 1 }], { storage: toDisk, limits: { fileSize: BIG_UPLOAD } }))
  async talkAnalyze(@UploadedFiles() files: { video?: Express.Multer.File[] }, @Body('options') options: string) {
    const video = files?.video?.[0];
    if (!video) throw new BadRequestException('Choose your video first.');
    let opts = {};
    try { opts = JSON.parse(options || '{}'); } catch {}
    return this.talk.analyze(video, opts).catch(e => { dropUploads(files); throw e; });
  }

  /** POST /reels/talk/texts {sentences, films, script} — on-screen text callouts for the timeline (AI, else film title cards). */
  @Post('talk/texts')
  talkTexts(@Body() body: { sentences?: unknown; films?: unknown; script?: unknown }) { return this.talk.texts(body); }

  /** POST /reels/talk/retone {token, tone} — change the Reel's tone: reactions, sounds and GIFs are picked again to fit it. */
  @Post('talk/retone')
  talkRetone(@Body() body: { token?: string; tone?: string }) { return this.talk.retone(String(body?.token || ''), body?.tone); }

  /** POST /reels/talk/clean-preview {token, clean, at} → 8 s MP3 of your voice with that cleaning level (to compare by ear). */
  @Post('talk/clean-preview')
  async talkCleanPreview(@Body() body: { token?: string; clean?: string; at?: number }, @Res({ passthrough: true }) res: Response) {
    const mp3 = await this.talk.cleanPreview(String(body?.token || ''), body?.clean, body?.at);
    res.set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' });
    return new StreamableFile(mp3);
  }

  /**
   * POST /reels/talk/render (multipart): slides[] (the post's slides, for cutaways), trailer (optional file), captions[] (PNG per caption,
   * same order as options.captions), hook (PNG), outro (JPEG), video (only if the server lost the upload); options = JSON. Returns the MP4.
   */
  @Post('talk/render')
  @UseInterceptors(FileFieldsInterceptor([
    { name: 'video', maxCount: 1 }, { name: 'slides', maxCount: 20 }, { name: 'trailer', maxCount: 1 },
    { name: 'captions', maxCount: 300 }, { name: 'hook', maxCount: 1 }, { name: 'outro', maxCount: 1 }, { name: 'pops', maxCount: 30 }, { name: 'labels', maxCount: 20 },
  ], { storage: toDisk, limits: { fileSize: BIG_UPLOAD, files: 400 } }))
  async talkRender(
    @UploadedFiles() files: Record<string, Express.Multer.File[] | undefined>,
    @Body('options') options: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    let opts: Record<string, unknown> = {};
    try { opts = JSON.parse(options || '{}'); } catch {}
    const small = (k: string) => (files?.[k] || []).map(readUpload);
    const r = await this.talk.render({
      video: files?.video?.[0], slides: small('slides'), trailer: files?.trailer?.[0] || null, labels: small('labels'),
      captions: small('captions'), hook: small('hook')[0] || null, outro: small('outro')[0] || null, pops: small('pops'), options: opts,
    }).catch(e => { dropUploads(files); throw e; });
    res.set({
      'Content-Type': 'video/mp4',
      'Content-Disposition': 'attachment; filename="talk-reel.mp4"',
      'X-Reel-Seconds': r.seconds.toFixed(1),
      'X-Reel-Credit': r.credit ? encodeURIComponent(r.credit) : '',
      'Access-Control-Expose-Headers': 'X-Reel-Seconds, X-Reel-Credit',
    });
    return new StreamableFile(r.mp4);
  }

  /** Free music library (Kevin MacLeod, CC BY 4.0). */
  @Get('tracks')
  tracks() {
    return this.reels.tracks();
  }

  /** Play a library track in the browser (downloads & caches it the first time). */
  @Get('tracks/:id/audio')
  async audio(@Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const file = await this.reels.trackFile(id);
    res.set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=86400' });
    return new StreamableFile(fs.createReadStream(file));
  }

  /** GET /reels/trailers?tmdbId=&kind=movie|tv&title=&year=&language= → official trailers (YouTube keys) to watch + mark. */
  @Get('trailers')
  trailers(@Query() q: { tmdbId?: string; kind?: string; title?: string; year?: string; language?: string }) {
    return this.reels.trailers(q);
  }

  /** POST /reels/bookend (multipart): reel (MP4), cover / end (JPEG cards); options = JSON {coverSecs, coverMode: over|add, endSecs, endMode}. */
  @Post('bookend')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'reel', maxCount: 1 }, { name: 'cover', maxCount: 1 }, { name: 'end', maxCount: 1 }], { limits: { fileSize: 900 * 1024 * 1024 } }))
  async bookend(@UploadedFiles() files: Record<string, Express.Multer.File[] | undefined>, @Body('options') options: string, @Res({ passthrough: true }) res: Response) {
    let o: Record<string, unknown> = {};
    try { o = JSON.parse(options || '{}'); } catch {}
    const reel = files?.reel?.[0];
    if (!reel) throw new BadRequestException('Send the Reel.');
    const r = await this.reels.bookend({ reel, cover: files?.cover?.[0] || null, end: files?.end?.[0] || null, options: o });
    res.set({
      'Content-Type': 'video/mp4', 'Content-Disposition': 'attachment; filename="reel.mp4"',
      'X-Reel-Seconds': r.seconds.toFixed(1), 'X-Reel-Cover': r.coverAt != null ? String(r.coverAt) : '',
      'Access-Control-Expose-Headers': 'X-Reel-Seconds, X-Reel-Cover',
    });
    return new StreamableFile(r.mp4);
  }

  /** POST /reels/story {films:[{title, year, genres, tagline, overview, platform}], ai?} — story slides (plot, highlights, why watch, who it's for, feel). */
  /** POST /reels/caption {caption, language, tone, films?} — the caption's words rewritten (facts and hashtags kept as they are). */
  @Post('caption')
  caption(@Body() body: Record<string, unknown>) {
    return this.filmTrailers.caption(body);
  }

  @Post('story')
  story(@Body() body: Record<string, unknown>) {
    return this.filmTrailers.story(body);
  }

  /** POST /reels/hooks {films:[{title, year, genres, tagline, overview, platform}], lang?} — AI hook lines for the cover (the app has its own lines without AI). */
  @Post('hooks')
  hooks(@Body() body: Record<string, unknown>) {
    return this.filmTrailers.hooks(body);
  }

  /** POST /reels/voiceover (multipart): reel = the Reel MP4, rec = your recording (WebM); options = JSON {split, intro, pip, shape, pos, size, mirror, voiceVolume, bgVolume}. */
  @Post('voiceover')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'reel', maxCount: 1 }, { name: 'rec', maxCount: 1 }], { limits: { fileSize: 300 * 1024 * 1024 } }))
  async voiceover(
    @UploadedFiles() files: { reel?: Express.Multer.File[]; rec?: Express.Multer.File[] },
    @Body('options') options: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    let opts = {};
    try {
      opts = JSON.parse(options || '{}');
    } catch {}
    const reel = files?.reel?.[0];
    const rec = files?.rec?.[0];
    if (!reel || !rec) throw new BadRequestException('Send the Reel and your recording.');
    const r = await this.reels.renderVoiceover({ reel, rec, options: opts });
    res.set({ 'Content-Type': 'video/mp4', 'Content-Disposition': 'attachment; filename="reel-voice.mp4"', 'X-Reel-Seconds': r.seconds.toFixed(1), 'Access-Control-Expose-Headers': 'X-Reel-Seconds' });
    return new StreamableFile(r.mp4);
  }

  /** POST /reels/fetch {url}: download a trailer from a pasted link (not YouTube / social) and send the file to the browser. */
  @Post('fetch')
  async fetchLink(@Body('url') url: string, @Res({ passthrough: true }) res: Response) {
    const f = await this.reels.fetchLink(url);
    res.set({
      'Content-Type': 'video/mp4',
      'Content-Length': String(f.size),
      'X-File-Name': encodeURIComponent(f.name),
      'Access-Control-Expose-Headers': 'X-File-Name, Content-Length',
    });
    const stream = fs.createReadStream(f.path);
    stream.on('close', f.cleanup);
    return new StreamableFile(stream);
  }

  /** POST /reels/trailer/auto (multipart): video = trailer file; options = JSON {count, length, style: action|balanced|story}. Returns suggested clips. */
  @Post('trailer/auto')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'video', maxCount: 1 }], { limits: { fileSize: 600 * 1024 * 1024 } }))
  async trailerAuto(@UploadedFiles() files: { video?: Express.Multer.File[] }, @Body('options') options: string) {
    let opts = {};
    try {
      opts = JSON.parse(options || '{}');
    } catch {}
    const video = files?.video?.[0];
    if (!video) throw new BadRequestException('Choose the trailer video file.');
    return this.reels.autoClips({ video, options: opts });
  }

  /**
   * POST /reels/trailer (multipart): video = the trailer file, optional overlay (transparent 1080×1920 PNG), intro / outro
   * pictures, audio = your music; options = JSON {clips:[{start,end}], framing, audio: trailer|music|mix|none, trackId, …}.
   */
  @Post('trailer')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'video', maxCount: 1 }, { name: 'overlay', maxCount: 1 }, { name: 'intro', maxCount: 1 }, { name: 'outro', maxCount: 1 }, { name: 'signature', maxCount: 1 }, { name: 'audio', maxCount: 1 }, { name: 'captions', maxCount: 30 }], { limits: { fileSize: 600 * 1024 * 1024 } }))
  async trailer(
    @UploadedFiles() files: { video?: Express.Multer.File[]; overlay?: Express.Multer.File[]; intro?: Express.Multer.File[]; outro?: Express.Multer.File[]; signature?: Express.Multer.File[]; audio?: Express.Multer.File[]; captions?: Express.Multer.File[] },
    @Body('options') options: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    let opts: Record<string, unknown> = {};
    try {
      opts = JSON.parse(options || '{}');
    } catch {}
    const video = files?.video?.[0];
    if (!video) throw new BadRequestException('Choose the trailer video file.');
    // GIFs / sounds from your Fun library at moments: options.fun = [{id, at, kind: sound|gif, dur?}]
    const fun: FunRender[] = [];
    const funCredits = new Set<string>();
    for (const x of (Array.isArray(opts.fun) ? opts.fun : []).slice(0, 30) as Array<{ id?: unknown; at?: unknown; kind?: unknown; dur?: unknown }>) {
      const r = await this.fun.forRender(String(x?.id || '')).catch(() => null);
      const at = Number(x?.at);
      if (!r || !Number.isFinite(at) || at < 0) continue;
      if (r.item.credit) funCredits.add(r.item.credit);
      if (r.item.kind === 'sound') fun.push({ kind: 'sound', file: r.path, at, volume: 1 });
      else if (r.video || /\.(png|gif|webp)$/i.test(r.path)) {
        const dur = Math.min(4, Math.max(0.8, Number(x?.dur) || 1.8));
        // a reaction GIF as its own panel in the middle of the frame (captions sit at the top / bottom)
        fun.push({ kind: 'panel', file: r.path, at, dur, x: 60, y: 600, w: 960, h: 720, video: r.video });
        if (await this.fun.usable(r.item.id, 'audio')) fun.push({ kind: 'sound', file: r.path, at, volume: 0.9 });
      }
    }
    const r = await this.reels.renderTrailer({ video, overlay: files.overlay?.[0]?.buffer, intro: files.intro?.[0]?.buffer, outro: files.outro?.[0]?.buffer, signature: files.signature?.[0]?.buffer, audio: files.audio?.[0] || null, captions: (files.captions || []).map(f => f.buffer), fun, options: opts });
    res.set({
      'Content-Type': 'video/mp4',
      'Content-Disposition': 'attachment; filename="trailer-reel.mp4"',
      'X-Reel-Seconds': r.seconds.toFixed(1),
      'X-Reel-Credit': encodeURIComponent([r.credit, ...funCredits].filter(Boolean).join(' · ')),
      'Access-Control-Expose-Headers': 'X-Reel-Seconds, X-Reel-Credit',
    });
    return new StreamableFile(r.mp4);
  }

  /**
   * POST /reels/render (multipart): slides[] = JPEG/PNG images in order, optional audio = your music file,
   * options = JSON {seconds, durations[], transition, motion, trackId, audioStart, volume, fadeOut}. Returns the MP4.
   */
  @Post('render')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'slides', maxCount: 80 }, { name: 'audio', maxCount: 1 }], { limits: { fileSize: 25 * 1024 * 1024 } }))
  async render(
    @UploadedFiles() files: { slides?: Express.Multer.File[]; audio?: Express.Multer.File[] },
    @Body('options') options: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    let opts = {};
    try {
      opts = JSON.parse(options || '{}');
    } catch {}
    const r = await this.reels.render({ slides: (files?.slides || []).map(f => f.buffer), options: opts, audio: files?.audio?.[0] || null });
    res.set({
      'Content-Type': 'video/mp4',
      'Content-Disposition': 'attachment; filename="reel.mp4"',
      'X-Reel-Seconds': r.seconds.toFixed(1),
      'X-Reel-Credit': r.credit ? encodeURIComponent(r.credit) : '',
      'Access-Control-Expose-Headers': 'X-Reel-Seconds, X-Reel-Credit',
    });
    return new StreamableFile(r.mp4);
  }
}
