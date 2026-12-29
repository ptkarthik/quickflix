import { BadRequestException, Body, Controller, Get, Param, Post, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import * as os from 'node:os';
import * as path from 'node:path';
import { encode, hasNvidia } from './encode.util';
import { toDisk } from './upload.util';
import { qualityArgs, readQuality, readSaveAs, saveArgs, soundArgs, tenths } from './quality.util';
import { CHAT_SCHEMA, REVIEW_SCHEMA, chatPrompt, plainReview, readChat, readChatAsk, readReview, readReviewAsk, reviewPrompt } from './review.util';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import { OttAiService } from '../ott/ott-ai.service';
import { parseLooseJson } from './talk-reel.util';
import { pixels } from './colour.util';
import { rnnModel } from './voice-clean';
import { MediaService } from './media.service';
import { EditorModelsService, type EditorAnswer, type EditorPicture } from './editor-models.service';
import { EDITOR_SCHEMA, MATCH_SCHEMA, matchPrompt, readPairs, brighten, editorPrompt, hearingHint, linesOf, pixelsOf, plainPlan, readEditorAsk, readEditorPlan, voiced, wordless, type Line, type Word } from './editor.util';
import type { Grade } from './pro-core';
import { CleanVideoService } from './clean-video.service';
import { REDO_SCHEMA, STORY_SCHEMA, plainStory, readRedo, readStory, readStoryAsk, storyPrompt } from './director.util';
import { FaceService } from '../library/face.service';
import { COMPARE_SCHEMA, SCENES_SCHEMA, comparePrompt, readCompareAsk, readCompared, readScenes, scenesOf, scenesPrompt, type Cut, type Scene } from './scenes.util';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const FFMPEG: string | null = (() => { try { return require('ffmpeg-static'); } catch { return null; } })();
/** one step of the loudness, in seconds */
const STEP = 0.02;
const RATE = 8000;

interface Clip { id: string; ref: string; start: number; end: number; sound: boolean }
interface Understood { lines: Line[]; grade: Grade; dull: { before: unknown; after: unknown; face?: [number, number] } | null; heard: boolean }

/** The one-click editor: it hears and looks at your clips, then a ticked AI plans the edit. The browser puts it on the timeline. */
@Controller('reel-editor')
export class EditorController {
  constructor(private readonly media: MediaService, private readonly ai: OttAiService, private readonly models: EditorModelsService, private readonly faces: FaceService, private readonly cleaner: CleanVideoService) {}

  /** POST /reel-editor/clean {ref, zoom, blur, grain, voice} → a job; the cleaned copy is a new video of yours, as long as the old one */
  @Post('clean')
  clean(@Body() b: Record<string, unknown>) { return this.cleaner.start(String(b?.ref || ''), { zoom: b?.zoom === true, blur: b?.blur === true, grain: b?.grain === true, voice: b?.voice === true }); }
  @Get('clean/:id')
  cleaning(@Param('id') id: string) { return this.cleaner.status(id); }

  @Get('models')
  list() { return this.models.list(); }

  /** what was heard and seen in a clip, so a second edit starts at once */
  private readonly known = new Map<string, Understood>();

  /** POST /reel-editor/understand {clips: [{id, ref, start, end, sound}], names: films that will be named} → what is said (line by line) and the colour fix, per clip */
  @Post('understand')
  async understand(@Body() b: { clips?: unknown; names?: unknown }) {
    const names = (Array.isArray(b?.names) ? b.names : []).filter((n): n is string => typeof n === 'string').slice(0, 20).map(n => n.slice(0, 80));
    const clips = (Array.isArray(b?.clips) ? b.clips as Array<Record<string, unknown>> : []).slice(0, 30).map((c): Clip => ({ id: String(c?.id || '').slice(0, 60), ref: String(c?.ref || ''), start: Math.max(0, Number(c?.start) || 0), end: Number(c?.end) || 0, sound: c?.sound === true })).filter(c => c.id && c.ref && c.end - c.start > 0.3);
    if (!clips.length) throw new BadRequestException('No video on the timeline.');
    const out: Array<Understood & { id: string }> = [];
    // two at a time: the computer stays usable
    for (let i = 0; i < clips.length; i += 2) out.push(...await Promise.all(clips.slice(i, i + 2).map(async c => ({ id: c.id, ...(await this.one(c, names)) }))));
    let n = 1;
    return { clips: out.map(c => ({ ...c, lines: c.lines.map(l => ({ ...l, clip: c.id, n: n++ })) })) };
  }

  private async one(c: Clip, names: string[]): Promise<Understood> {
    const f = await this.media.resolve(c.ref);
    if (!f || !FFMPEG) throw new BadRequestException('One of the videos is gone from this computer.');
    const key = [c.ref, fs.statSync(f.path).mtimeMs, c.start, c.end, c.sound, ...names].join('|');
    const was = this.known.get(key);
    if (was) return was;
    const [colour, said] = await Promise.all([this.colour(f.path, c), c.sound && f.hasAudio ? this.said(f.path, c, names) : { lines: [], heard: true }]);
    const res = { ...said, ...colour };
    // a try without speech-to-text isn't kept: the next one may work
    if (res.heard) { if (this.known.size > 60) this.known.delete(this.known.keys().next().value!); this.known.set(key, res); }
    return res;
  }

  /** the middle of the picture (where the person is) at five moments → colour settings */
  private async colour(file: string, c: Clip): Promise<Pick<Understood, 'grade' | 'dull'>> {
    const len = c.end - c.start;
    const shots = await Promise.all([0.1, 0.3, 0.5, 0.7, 0.9].map(k => pixels(FFMPEG!, ['-ss', (c.start + len * k).toFixed(2), '-i', file, '-frames:v', '1', '-vf', 'crop=iw*0.7:ih*0.8,scale=24:32', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], process.cwd()).catch(() => Buffer.alloc(0))));
    const px = pixelsOf(Buffer.concat(shots));
    if (px.length < 200) return { grade: {}, dull: null };
    const face: Array<[number, number, number]> = [];
    for (const k of [0.2, 0.5, 0.8]) face.push(...await this.faces.skin(FFMPEG!, file, c.start + len * k).catch(() => []));
    const { grade, ...dull } = brighten(px, face);
    return { grade, dull };
  }

  private async said(file: string, c: Clip, names: string[]): Promise<Pick<Understood, 'lines' | 'heard'>> {
    const len = Math.min(600, c.end - c.start);
    // without the room and the street: more words are understood, and a pause with a horn in it is a pause
    const voice = await this.cleaner.heard(file, c.start, len);
    const [level, t] = await Promise.all([
      voice ? this.level(voice, 0, len) : this.level(file, c.start, len),
      (voice ? Promise.resolve(voice) : this.media.sound(c.ref, c.start, len, '')).then(mp3 => this.ai.transcribe(mp3, 'clip.mp3', hearingHint(names))).catch(() => null),
    ]);
    if (!t) return { lines: level.length ? wordless(c.id, voiced(level), STEP, c.start, c.end) : [], heard: false };
    const words: Word[] = (t.words.length ? t.words : t.segments.flatMap(s => { const w = s.text.split(/\s+/).filter(Boolean); const d = (s.end - s.start) / Math.max(1, w.length); return w.map((word, i) => ({ word, start: s.start + i * d, end: s.start + (i + 1) * d })); }))
      .map(w => ({ word: w.word, start: c.start + w.start, end: Math.min(c.end, c.start + w.end) }));
    return { lines: linesOf(c.id, words, voiced(level), STEP, c.start, c.end), heard: true };
  }

  /** how loud the voice is (dB), step by step, with the room's noise taken out first */
  private async level(file: string | Buffer, start: number, len: number): Promise<number[]> {
    const model = await rnnModel().catch(() => null);
    const raw = await new Promise<Buffer>((ok, no) => {
      const p = spawn(FFMPEG!, ['-hide_banner', '-loglevel', 'error', ...(typeof file === 'string' ? ['-ss', String(start), '-t', String(len), '-i', file] : ['-i', 'pipe:0']), '-vn', '-af', `highpass=f=90,${model ? `arnndn=m=${model}:mix=1,` : ''}afftdn=nr=14:nf=-38:tn=1`, '-ac', '1', '-ar', String(RATE), '-f', 's16le', 'pipe:1'], { windowsHide: true });
      if (typeof file !== 'string') { p.stdin.on('error', () => null); p.stdin.end(file); }
      const out: Buffer[] = [];
      const timer = setTimeout(() => p.kill('SIGKILL'), 60000);
      p.stdout.on('data', d => out.push(d));
      p.on('error', e => { clearTimeout(timer); no(e); });
      p.on('close', () => { clearTimeout(timer); ok(Buffer.concat(out)); });
    }).catch(() => Buffer.alloc(0));
    const per = STEP * RATE;
    return Array.from({ length: Math.floor(raw.length / 2 / per) }, (_, i) => {
      let s = 0;
      for (let k = 0; k < per; k++) s += (raw.readInt16LE((i * per + k) * 2) / 32768) ** 2;
      return Math.max(-80, 10 * Math.log10(s / per + 1e-9));
    });
  }

  /** POST /reel-editor/plan {models, lines, pieces, films, visuals, look: [{ref, t, at}] …} → the edit, planned by the first ticked AI that answers */
  @Post('plan')
  async plan(@Body() b: Record<string, unknown>) {
    const ask = readEditorAsk(b);
    if (!ask.lines.length && !ask.pieces.length) throw new BadRequestException('Put something on the timeline first.');
    const ids = (Array.isArray(b?.models) ? b.models : []).map(String).slice(0, 20);
    const pictures = await this.pictures(b?.look);
    const read = (t: string) => readEditorPlan(parseLooseJson(t), ask);
    let r: EditorAnswer;
    try { r = await this.models.ask(ids, editorPrompt(ask), pictures, EDITOR_SCHEMA, t => !!read(t)); }
    // no AI answers: the edit is made by rule, and it says so
    catch (e) { return { plan: plainPlan(ask), by: '', model: '', dollars: 0, tried: e instanceof Error ? e.message.split(' · ') : [] }; }
    return { plan: read(r.text), by: r.name, model: r.model, dollars: r.dollars, tried: r.tried };
  }

  /** POST /reel-editor/story {models, title, films, points, assets, secs, … redo?} → a video without you on camera, planned part by part (redo = only that part again) */
  @Post('story')
  async story(@Body() b: Record<string, unknown>) {
    const ask = readStoryAsk(b);
    if (!ask.assets.length) throw new BadRequestException('Tick at least one picture, slide or trailer shot.');
    const look = await this.pictures(b?.look, 24);
    if (ask.redo) {
      const read = (t: string) => readRedo(parseLooseJson(t), ask);
      const r = await this.models.ask(this.ids(b), storyPrompt(ask), look, REDO_SCHEMA, t => !!read(t));
      return { seg: read(r.text), by: r.name, dollars: r.dollars, tried: r.tried };
    }
    const read = (t: string) => readStory(parseLooseJson(t), ask);
    try {
      const r = await this.models.ask(this.ids(b), storyPrompt(ask), look, STORY_SCHEMA, t => !!read(t));
      return { plan: read(r.text), by: r.name, dollars: r.dollars, tried: r.tried };
    } catch (e) { return { plan: plainStory(ask), by: '', dollars: 0, tried: e instanceof Error ? e.message.split(' · ') : [] }; }
  }

  /** POST /reel-editor/match {models, title, films, lines, visuals, look} → which picture fits which sentence, and why */
  @Post('match')
  async match(@Body() b: Record<string, unknown>) {
    const ask = readEditorAsk(b);
    if (!ask.lines.length || !ask.visuals.length) return { pairs: [], skip: [], spots: [], sees: [], by: '', dollars: 0 };
    const ids = (Array.isArray(b?.models) ? b.models : []).map(String).slice(0, 20);
    const read = (t: string) => readPairs(parseLooseJson(t), ask);
    try {
      const r = await this.models.ask(ids, matchPrompt(ask), await this.pictures(b?.look), MATCH_SCHEMA, t => !!read(t));
      return { ...read(r.text)!, by: r.name, dollars: r.dollars };
    } catch { return { pairs: [], skip: [], spots: [], sees: [], by: '', dollars: 0 }; } // the app places them by rule then
  }

  /** POST /reel-editor/scenes {ref: "trl:…", film, models} → every scene of the trailer and what is in it. Looked at once, then kept beside the trailer. */
  @Post('scenes')
  async scenes(@Body() b: Record<string, unknown>) {
    const ref = String(b?.ref || ''), f = await this.media.resolve(ref);
    if (!f || !ref.startsWith('trl:')) throw new BadRequestException('That trailer is gone. Add it again.');
    let run = this.studying.get(f.path);
    if (!run) { run = this.study(ref, f.path, String(b?.film || '').slice(0, 120), this.ids(b)).finally(() => this.studying.delete(f.path)); this.studying.set(f.path, run); }
    return run;
  }
  private readonly studying = new Map<string, Promise<{ scenes: Scene[]; by: string; tried: string[] }>>();
  private async study(ref: string, file: string, film: string, ids: string[]): Promise<{ scenes: Scene[]; by: string; tried: string[] }> {
    const dir = path.dirname(file), kept = path.join(dir, 'scenes.v1.json');
    try { return { ...JSON.parse(fs.readFileSync(kept, 'utf8')), tried: [] }; } catch { /* the first time */ }
    let meta: { duration?: number; analysis?: { cuts?: number[]; black?: Array<[number, number]> } } = {};
    try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')); } catch { /* by the clock then */ }
    const cuts = scenesOf(meta.duration || 0, meta.analysis?.cuts || [], meta.analysis?.black || []);
    if (!cuts.length) return { scenes: [], by: '', tried: ['The trailer’s length couldn’t be read'] };
    // up to 30 pictures a question: more gets sloppy answers
    const parts: Cut[][] = [], size = Math.ceil(cuts.length / Math.ceil(cuts.length / 30));
    for (let i = 0; i < cuts.length; i += size) parts.push(cuts.slice(i, i + size));
    const tried: string[] = [];
    const done = await Promise.all(parts.map(async part => {
      const read = (t: string) => readScenes(parseLooseJson(t), part);
      try {
        const pictures = await this.pictures(part.map((c, i) => ({ ref, t: c.start + (c.end - c.start) * 0.45, at: `Scene ${i + 1}` })), 30);
        const r = await this.models.ask(ids, scenesPrompt(film, part.length), pictures, SCENES_SCHEMA, t => !!read(t));
        return { scenes: read(r.text)!, by: r.name };
      } catch (e) { tried.push(...(e instanceof Error ? e.message.split(' · ') : [])); return { scenes: part.map((c): Scene => ({ ...c, what: '', mood: '', x: 0.5, card: false, spoiler: false })), by: '' }; }
    }));
    const out = { scenes: done.flatMap(d => d.scenes), by: done.find(d => d.by)?.by || '' };
    // half a look isn't kept: next time it is looked at again
    if (done.every(d => d.by)) fs.writeFileSync(kept, JSON.stringify(out));
    return { ...out, tried };
  }

  /** POST /reel-editor/compare {title, lines, thoughts, critics, models} → what you and the critics both say, see differently, and what you left out */
  @Post('compare')
  async compare(@Body() b: Record<string, unknown>) {
    const ask = readCompareAsk(b);
    if (!ask.critics.length) throw new BadRequestException('No online reviews of this film were found yet.');
    const read = (t: string) => readCompared(parseLooseJson(t), ask);
    try {
      const r = await this.models.ask(this.ids(b), comparePrompt(ask), [], COMPARE_SCHEMA, t => !!read(t));
      return { ...read(r.text)!, by: r.name };
    } catch { return { agree: [], differ: [], missed: [], gist: '', by: '' }; } // no AI answers: the app shows the reviews themselves
  }

  /** POST /reel-editor/review {models, thoughts, lines, films, how} → your thoughts matched to what you said, and what is missing */
  @Post('review')
  async review(@Body() b: Record<string, unknown>) {
    const ask = readReviewAsk(b);
    if (!ask.lines.length) throw new BadRequestException('Nobody talks on this timeline yet. Add your recording first.');
    const read = (t: string) => readReview(parseLooseJson(t), ask);
    try {
      const r = await this.models.ask(this.ids(b), reviewPrompt(ask), [], REVIEW_SCHEMA, t => !!read(t));
      return { ...read(r.text)!, by: r.name, dollars: r.dollars, tried: r.tried };
    } catch (e) { return { ...plainReview(ask), by: '', dollars: 0, tried: e instanceof Error ? e.message.split(' · ') : [] }; }
  }

  /** POST /reel-editor/chat {models, say, lines, blocks, …} → what to change, step by step; the browser asks you, then does it */
  @Post('chat')
  async chat(@Body() b: Record<string, unknown>) {
    const ask = readChatAsk(b);
    if (!ask.say) throw new BadRequestException('Write what should change.');
    const read = (t: string) => readChat(parseLooseJson(t), ask);
    const r = await this.models.ask(this.ids(b), chatPrompt(ask), [], CHAT_SCHEMA, t => !!read(t));
    return { ...read(r.text)!, by: r.name, dollars: r.dollars };
  }
  private ids(b: Record<string, unknown>) { return (Array.isArray(b?.models) ? b.models : []).map(String).slice(0, 20); }

  /** POST /reel-editor/note (multipart: sound) → a spoken thought as text */
  @Post('note')
  @UseInterceptors(FileInterceptor('sound', { storage: toDisk, limits: { fileSize: 60 * 1024 * 1024 } }))
  async note(@UploadedFile() f: Express.Multer.File | undefined, @Body('names') names: string) {
    if (!f || !FFMPEG) throw new BadRequestException('The recording didn’t arrive. Try again.');
    const mp3 = `${f.path}.mp3`;
    try {
      await encode(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-i', f.path, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '64k', mp3], 60000);
      const t = await this.ai.transcribe(fs.readFileSync(mp3), 'note.mp3', hearingHint(String(names || '').split('|').filter(Boolean).slice(0, 10))).catch(() => null);
      if (!t) throw new BadRequestException('Speech couldn’t be read just now. Type the thought instead.');
      return { text: t.segments.map(s => s.text).join(' ').trim() };
    } finally { for (const p of [f.path, mp3]) fs.rm(p, { force: true }, () => null); }
  }

  /** POST /reel-editor/quality (multipart: video) → black parts, silence, loudness of the finished video */
  @Post('quality')
  @UseInterceptors(FileInterceptor('video', { storage: toDisk, limits: { fileSize: 3e9 } }))
  async quality(@UploadedFile() f: Express.Multer.File | undefined, @Body('total') total: string) {
    if (!f || !FFMPEG) throw new BadRequestException('The video didn’t arrive. Try again.');
    try {
      const [log, pcm] = await Promise.all([this.out(qualityArgs(f.path), 'err'), this.out(soundArgs(f.path), 'out')]);
      return readQuality(log.toString('utf8'), tenths(pcm), Number(total) || 0);
    } finally { fs.rm(f.path, { force: true }, () => null); }
  }

  /** POST /reel-editor/save-as (multipart: video; options = JSON) → the finished video in another format, or only its sound */
  @Post('save-as')
  @UseInterceptors(FileInterceptor('video', { storage: toDisk, limits: { fileSize: 3e9 } }))
  async saveAs(@UploadedFile() f: Express.Multer.File | undefined, @Body('options') options: string, @Res({ passthrough: true }) res: Response) {
    if (!f || !FFMPEG) throw new BadRequestException('The video didn’t arrive. Try again.');
    let raw: unknown = {};
    try { raw = JSON.parse(options || '{}'); } catch { /* the usual settings */ }
    const o = readSaveAs(raw), ext = o.kind === 'video' ? 'mp4' : o.kind;
    const to = path.join(os.tmpdir(), `${path.basename(f.path)}-as.${ext}`);
    try {
      const list = saveArgs(f.path, o, to, o.kind === 'video' && hasNvidia(FFMPEG));
      for (const [i, args] of list.entries()) try { await this.out(args, 'err', 1_800_000); break; } catch (e) { if (i === list.length - 1) throw e; }
      const made = fs.createReadStream(to);
      made.on('close', () => fs.rm(to, { force: true }, () => null));
      res.set({ 'Content-Type': { mp4: 'video/mp4', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav' }[ext], 'Content-Length': String(fs.statSync(to).size) });
      return new StreamableFile(made);
    } catch (e) { fs.rm(to, { force: true }, () => null); throw new BadRequestException(`It couldn’t be saved that way: ${(e instanceof Error ? e.message : String(e)).slice(-200)}`); }
    finally { fs.rm(f.path, { force: true }, () => null); }
  }
  /** what a command writes; it fails when the command fails */
  private out(args: string[], from: 'out' | 'err', ms = 600_000): Promise<Buffer> {
    return new Promise((ok, no) => {
      const p = spawn(FFMPEG!, args, { windowsHide: true });
      const out: Buffer[] = [], err: Buffer[] = [];
      const timer = setTimeout(() => p.kill('SIGKILL'), ms);
      p.stdout.on('data', (d: Buffer) => out.push(d)); p.stderr.on('data', (d: Buffer) => err.push(d));
      p.on('error', e => { clearTimeout(timer); no(e); });
      p.on('close', code => { clearTimeout(timer); if (code === 0) ok(Buffer.concat(from === 'out' ? out : err)); else no(new Error(Buffer.concat(err).toString('utf8').slice(-300) || 'It took too long')); });
    });
  }

  /** a few small pictures of the timeline, so the AI sees what's there; four at a time: the computer stays usable */
  private async pictures(raw: unknown, most = 18): Promise<EditorPicture[]> {
    const looks = (Array.isArray(raw) ? raw as Array<Record<string, unknown>> : []).slice(0, most);
    const out: EditorPicture[] = [];
    const shoot = async (l: Record<string, unknown>): Promise<EditorPicture | null> => { try { return { at: `Picture ${String(l.at || '').slice(0, 80)}`, jpg: fs.readFileSync(await this.media.thumb(String(l.ref || ''), Number(l.t) || 0)).toString('base64') }; } catch { return null; } };
    for (let i = 0; i < looks.length; i += 4) out.push(...(await Promise.all(looks.slice(i, i + 4).map(shoot))).filter((p): p is EditorPicture => !!p));
    return out;
  }
}
