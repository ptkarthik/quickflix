import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res, UploadedFile, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FileFieldsInterceptor, FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { HandoffService } from '../handoff/handoff.service';
import { inboxFile } from '../handoff/inbox.store';
import { sendFile } from '../handoff/send-file';
import { FunService } from '../reels/fun.service';
import { MediaService } from '../reels/media.service';
import { BIG_UPLOAD, Upload, dropUploads, toDisk } from '../reels/upload.util';
import { exportFolder, writeZip } from '../reels/zip.util';
import { CutService } from './cut.service';
import { CutoutService } from './cutout.service';
import { FinderService } from './finder.service';

/** Files that arrived from the phone, copied so the inbox keeps its own for 48 hours. */
function fromInbox(name: string): Upload {
  const f = inboxFile(name);
  const tmp = path.join(os.tmpdir(), `cineai-up-${crypto.randomBytes(8).toString('hex')}${path.extname(f.path)}`);
  fs.copyFileSync(f.path, tmp);
  return { path: tmp, originalname: f.label };
}

/** The Library's own tools: cut a long file into pieces, and find free-to-use sounds, GIFs and videos. */
@Controller('library')
export class LibraryController {
  constructor(private readonly cuts: CutService, private readonly finder: FinderService, private readonly handoff: HandoffService, private readonly fun: FunService, private readonly cutouts: CutoutService, private readonly media: MediaService) {}

  /** POST /library/cutout (multipart: photo) → the mask of the person in it, as a PNG. */
  @Post('cutout')
  @UseInterceptors(FileInterceptor('photo', { limits: { fileSize: 20 * 1024 * 1024 } }))
  async cutout(@UploadedFile() f: Express.Multer.File | undefined, @Res() res: Response) { const b = await this.cutouts.mask(f?.buffer); res.type('image/png').send(b); }

  /* ── cut a file ── */

  /** POST /library/cut — file (multipart), or {item} from the library, {phone} from the phone inbox, {found} from the finder, {ref} from the Reel's tray. */
  @Post('cut')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'file', maxCount: 1 }], { storage: toDisk, limits: { fileSize: BIG_UPLOAD } }))
  async cut(@UploadedFiles() files: { file?: Express.Multer.File[] } | undefined, @Body() body: { item?: string; phone?: string; found?: string; ref?: string }) {
    const f = files?.file?.[0];
    try {
      if (f) return this.cuts.create(f);
      if (body?.phone) return this.cuts.create(fromInbox(String(body.phone)));
      if (body?.found) return await this.finder.toCutter(body.found);
      if (body?.ref) { const x = await this.media.forCutter(body.ref); return this.cuts.create(x.file, x.about); }
      if (body?.item) {
        const r = await this.fun.forRender(String(body.item));
        if (!r || r.item.kind === 'sticker') throw new BadRequestException('Only videos and sounds can be cut.');
        const tmp = path.join(os.tmpdir(), `cineai-up-${crypto.randomBytes(8).toString('hex')}${path.extname(r.path)}`);
        fs.copyFileSync(r.path, tmp);
        return this.cuts.create({ path: tmp, originalname: `${r.item.name}${path.extname(r.path)}` }, { license: r.item.license, credit: r.item.credit, free: r.item.source !== 'mine' });
      }
      throw new BadRequestException('Choose a video or sound file.');
    } catch (e) { dropUploads(files); throw e; }
  }

  /** GET /library/cut/:id — how far it is, the waveform and the finished pieces. */
  @Get('cut/:id')
  cutView(@Param('id') id: string) { return this.cuts.view(id); }

  @Delete('cut/:id')
  cutRemove(@Param('id') id: string) { return this.cuts.remove(id); }

  /** POST /library/cut/:id/plan {method, sensitivity, min, max, every, parts, count, length} or {method: 'people', people: [ids], who: each|together|alone, gap, shot, min} → {pieces}. Instant: nothing is made yet. */
  @Post('cut/:id/plan')
  cutPlan(@Param('id') id: string, @Body() body: unknown) { return this.cuts.plan(id, body); }

  /** POST /library/cut/:id/people — look for the people in the video (in the background; GET /library/cut/:id shows them). */
  @Post('cut/:id/people')
  cutPeople(@Param('id') id: string) { return this.cuts.findPeople(id); }

  /** PATCH /library/cut/:id/people {rename: {id, name}} or {merge: [ids]} */
  @Patch('cut/:id/people')
  cutPeopleEdit(@Param('id') id: string, @Body() body: { rename?: { id?: unknown; name?: unknown }; merge?: unknown }) { return this.cuts.editPeople(id, body || {}); }

  @Get('cut/:id/face/:person')
  async cutFace(@Param('id') id: string, @Param('person') person: string, @Req() req: Request, @Res() res: Response) { sendFile(req, res, await this.cuts.faceImage(id, person), 'image/jpeg'); }

  /** POST /library/cut/:id/render {pieces:[{start,end,name?}], options:{kind: video|sound|gif, shape, level, join}} */
  @Post('cut/:id/render')
  cutRender(@Param('id') id: string, @Body() body: { pieces?: unknown; options?: unknown }) { return this.cuts.render(id, body || {}); }

  @Get('cut/:id/preview')
  cutPreview(@Param('id') id: string, @Req() req: Request, @Res() res: Response) { const p = this.cuts.preview(id); sendFile(req, res, p.path, p.type); }

  @Get('cut/:id/frame')
  async cutFrame(@Param('id') id: string, @Query('t') t: string, @Req() req: Request, @Res() res: Response) { sendFile(req, res, await this.cuts.frame(id, Number(t)), 'image/jpeg'); }

  /** GET /library/cut/:id/out/:name[?dl=1] — one finished piece. */
  @Get('cut/:id/out/:name')
  cutOut(@Param('id') id: string, @Param('name') name: string, @Query('dl') dl: string | undefined, @Req() req: Request, @Res() res: Response) {
    const r = this.cuts.result(id, name);
    sendFile(req, res, r.path, r.type, dl ? { name: r.name } : {});
  }

  /** POST /library/cut/:id/keep {names?, group?, ai?} — pieces → the library. */
  @Post('cut/:id/keep')
  cutKeep(@Param('id') id: string, @Body() body: { names?: unknown; group?: unknown; ai?: unknown }) { return this.cuts.keep(id, body || {}); }

  /** POST /library/cut/:id/phone {names?} — pieces → a QR code. */
  @Post('cut/:id/phone')
  cutPhone(@Param('id') id: string, @Body() body: { names?: unknown }) { const x = this.cuts.files(id, body?.names); return this.handoff.createPack(x.files, x.title); }

  @Post('cut/:id/zip')
  async cutZip(@Param('id') id: string, @Body() body: { names?: unknown }, @Req() req: Request, @Res() res: Response) {
    const x = this.cuts.files(id, body?.names);
    const out = path.join(os.tmpdir(), `cineai-zip-${crypto.randomBytes(6).toString('hex')}.zip`);
    await writeZip(out, x.files.map(f => ({ src: f.src, name: f.path })));
    sendFile(req, res, out, 'application/zip', { name: `${exportFolder(x.title)}.zip`, after: () => fs.rm(out, { force: true }, () => undefined) });
  }

  /* ── from the phone ── */

  /** POST /library/from-phone {names} — files that arrived from the phone → sorted into the library like any added file. */
  @Post('from-phone')
  fromPhone(@Body() body: { names?: unknown }) {
    const names = (Array.isArray(body?.names) ? body.names : []).filter((x): x is string => typeof x === 'string').slice(0, 50);
    if (!names.length) throw new BadRequestException('Pick a file first.');
    return this.fun.drop(names.map(fromInbox));
  }

  /* ── free media finder ── */

  /** GET /library/free — what has been found so far, the topics and the sites. */
  @Get('free')
  freeStatus() { return this.finder.status(); }

  /** GET /library/free/list?kind=sound|gif|video&topic=&q=&use=free|credit|all&source=&indian=1&short=1&offset=&limit= */
  @Get('free/list')
  freeList(@Query() q: Record<string, string>) { return this.finder.list(q); }

  /** POST /library/free/collect — go through all topics at all sites (in the background, politely). */
  @Post('free/collect')
  freeCollect() { return this.finder.collect(); }

  /** POST /library/free/search {kind, q, page?} — ask the sites now. */
  @Post('free/search')
  freeSearch(@Body() body: { kind?: unknown; q?: unknown; page?: unknown }) { return this.finder.search(body || {}); }

  /** POST /library/free/get {keys, to: library|phone|zip, as?: gif|sound, mood?} → a job to follow. */
  @Post('free/get')
  freeGet(@Body() body: { keys?: unknown; to?: unknown; as?: unknown; mood?: unknown }) { return this.finder.get(body || {}); }

  @Get('free/job/:id')
  freeJob(@Param('id') id: string) { return this.finder.jobView(id); }

  @Get('free/job/:id/zip')
  freeZip(@Param('id') id: string, @Req() req: Request, @Res() res: Response) { const z = this.finder.jobZip(id); sendFile(req, res, z.path, 'application/zip', { name: z.name }); }
}
