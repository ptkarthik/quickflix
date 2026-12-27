import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { spawn } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { InferenceSession, Tensor } from 'onnxruntime-node';
import { CHIP, FRAME, Face, smoothFollow, FaceFollower, Person, Track, faceChip, groupPeople, namePeople, quality, readFaces, unit } from './face.util';

const MODELS = path.join(process.cwd(), 'data', 'models');
/** OpenCV's own models (github.com/opencv/opencv_zoo): YuNet finds faces (MIT), SFace tells people apart (Apache 2.0). */
const ZOO = 'https://github.com/opencv/opencv_zoo/raw/main/models';
const FINDER = { file: 'face_detection_yunet_2023mar.onnx', url: `${ZOO}/face_detection_yunet/face_detection_yunet_2023mar.onnx`, sha: '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4' };
const MATCHER = { file: 'face_recognition_sface_2021dec.onnx', url: `${ZOO}/face_recognition_sface/face_recognition_sface_2021dec.onnx`, sha: '0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79' };

interface Engine { finder: InferenceSession; matcher: InferenceSession; tensor: (d: Float32Array, dims: number[]) => Tensor }
export interface FaceScan { tracks: Track[]; people: Person[] }

/** Finds who is in a video. Everything happens on this computer: no frame and no face leaves it. */
@Injectable()
export class FaceService {
  private readonly logger = new Logger(FaceService.name);
  private engine: Promise<Engine> | null = null;

  private async model(m: typeof FINDER): Promise<string> {
    const out = path.join(MODELS, m.file);
    if (fs.existsSync(out)) return out;
    fs.mkdirSync(MODELS, { recursive: true });
    const r = await fetch(m.url, { signal: AbortSignal.timeout(300000) }).catch(() => null);
    if (!r?.ok) throw new ServiceUnavailableException('The face finder (39 MB, once) couldn’t be downloaded — check the internet connection and try again.');
    const b = Buffer.from(await r.arrayBuffer());
    if (crypto.createHash('sha256').update(b).digest('hex') !== m.sha) throw new ServiceUnavailableException('The downloaded face finder isn’t the expected file, so it wasn’t used. Try again later.');
    const tmp = `${out}.${crypto.randomBytes(3).toString('hex')}.part`;
    fs.writeFileSync(tmp, b);
    fs.renameSync(tmp, out);
    return out;
  }

  private load(): Promise<Engine> {
    this.engine ??= (async () => {
      const [a, b] = [await this.model(FINDER), await this.model(MATCHER)];
      const ort = await import('onnxruntime-node').catch(() => { throw new ServiceUnavailableException('The face finder isn’t installed — run “npm install” in the backend folder.'); });
      const opt = { graphOptimizationLevel: 'all' as const, intraOpNumThreads: 6, logSeverityLevel: 3 as const };
      return { finder: await ort.InferenceSession.create(a, opt), matcher: await ort.InferenceSession.create(b, opt), tensor: (d: Float32Array, dims: number[]) => new ort.Tensor('float32', d, dims) };
    })();
    this.engine.catch(() => { this.engine = null; });
    return this.engine;
  }

  /**
   * Looks at the video a few times a second. `cuts` = picture changes (a face isn't followed across them).
   * onStep gets 0–1.
   */
  async scan(ffmpeg: string, file: string, duration: number, cuts: number[], onStep: (done: number, what: string) => void): Promise<FaceScan> {
    onStep(0, fs.existsSync(path.join(MODELS, MATCHER.file)) ? 'Looking for faces…' : 'Getting the face finder (39 MB, only the first time)…');
    const e = await this.load();
    // five looks a second; fewer for very long videos so a film still finishes in a few minutes
    const fps = Math.max(1, Math.min(5, 12000 / duration));
    const follow = new FaceFollower(1 / fps, [...cuts].sort((a, b) => a - b));
    const size = FRAME * FRAME * 3;
    const p = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', file, '-map', '0:v:0', '-an', '-vf', `fps=${fps}:round=up,scale=${FRAME}:${FRAME}:force_original_aspect_ratio=decrease,pad=${FRAME}:${FRAME}:0:0`, '-pix_fmt', 'bgr24', '-f', 'rawvideo', 'pipe:1'], { windowsHide: true });
    let err = '';
    p.stderr.on('data', d => (err += d.toString()));
    const closed = new Promise<number | null>(r => { p.on('close', r); p.on('error', () => r(-1)); });
    const frame = Buffer.alloc(size);
    let have = 0;
    let n = 0;
    try {
      // reading waits for each frame to be looked at, so a long film never piles up in memory
      for await (const chunk of p.stdout as AsyncIterable<Buffer>) {
        let at = 0;
        while (at < chunk.length) {
          const take = Math.min(size - have, chunk.length - at);
          chunk.copy(frame, have, at, at + take);
          have += take;
          at += take;
          if (have < size) break;
          have = 0;
          const t = n++ / fps;
          follow.add(t, await this.look(e, frame));
          if (n % 5 === 0) onStep(Math.min(0.99, t / duration), 'Looking for faces…');
        }
      }
    } finally { p.kill(); }
    const code = await closed;
    if (!n) throw new Error(err.split(/\r?\n/).filter(Boolean).pop() || `The video couldn’t be read (${code}).`);
    onStep(0.99, 'Working out who is who…');
    const tracks = follow.finish();
    const people = namePeople(tracks, groupPeople(tracks), duration);
    this.logger.log(`[Faces] ${n} frames, ${tracks.length} faces followed, ${people.length} people`);
    return { tracks, people };
  }

  /** All faces at twelve moments of a video, as fractions of the picture. */
  async spots(ffmpeg: string, file: string, secs: number, size: { w: number; h: number }): Promise<Array<Array<{ x: number; y: number; w: number; h: number }>>> {
    const e = await this.load();
    const k = FRAME / Math.max(size.w, size.h), fw = size.w * k, fh = size.h * k;
    const shot = async (t: number) => {
      const p = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-ss', t.toFixed(2), '-i', file, '-frames:v', '1', '-vf', `scale=${FRAME}:${FRAME}:force_original_aspect_ratio=decrease,pad=${FRAME}:${FRAME}:0:0`, '-pix_fmt', 'bgr24', '-f', 'rawvideo', 'pipe:1'], { windowsHide: true });
      const out: Buffer[] = [];
      p.stdout.on('data', (d: Buffer) => out.push(d));
      await new Promise(r => { p.on('close', r); p.on('error', r); });
      return Buffer.concat(out);
    };
    const times = Array.from({ length: 12 }, (_, i) => ((i + 0.5) * secs) / 12);
    const list: Array<Array<{ x: number; y: number; w: number; h: number }>> = [];
    for (let i = 0; i < times.length; i += 4) for (const b of await Promise.all(times.slice(i, i + 4).map(shot))) if (b.length >= FRAME * FRAME * 3) list.push((await this.look(e, b)).map(({ face: f }) => ({ x: f.x / fw, y: f.y / fh, w: f.w / fw, h: f.h / fh })));
    return list;
  }

  /** The skin of the biggest face at one moment (0–1 colours), or nothing. Only when the face finder is already on this computer. */
  async skin(ffmpeg: string, file: string, t: number): Promise<Array<[number, number, number]>> {
    if (![FINDER, MATCHER].every(m => fs.existsSync(path.join(MODELS, m.file)))) return [];
    const e = await this.load();
    const p = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-ss', t.toFixed(2), '-i', file, '-frames:v', '1', '-vf', `scale=${FRAME}:${FRAME}:force_original_aspect_ratio=decrease,pad=${FRAME}:${FRAME}:0:0`, '-pix_fmt', 'bgr24', '-f', 'rawvideo', 'pipe:1'], { windowsHide: true });
    const out: Buffer[] = [];
    p.stdout.on('data', (d: Buffer) => out.push(d));
    await new Promise(r => { p.on('close', r); p.on('error', r); });
    const frame = Buffer.concat(out);
    if (frame.length < FRAME * FRAME * 3) return [];
    const face = (await this.look(e, frame)).map(x => x.face).sort((a, b) => b.w * b.h - a.w * a.h)[0];
    if (!face) return [];
    const px: Array<[number, number, number]> = [];
    // forehead to mouth, without hair and background
    for (let a = 0.25; a <= 0.75; a += 0.05) for (let b = 0.25; b <= 0.65; b += 0.05) {
      const x = Math.round(face.x + face.w * a), y = Math.round(face.y + face.h * b);
      if (x < 0 || y < 0 || x >= FRAME || y >= FRAME) continue;
      const i = (y * FRAME + x) * 3;
      px.push([frame[i + 2] / 255, frame[i + 1] / 255, frame[i] / 255]);
    }
    return px;
  }

  /**
   * Where the main face is in a part of a video, a few times a second: [seconds into the part, middle of the face as a
   * fraction of the picture's width]. Used to make a wide video portrait while keeping the person in the frame.
   * No face for a while: the last place is kept. Smoothed, so the frame glides instead of jumping.
   */
  async follow(ffmpeg: string, file: string, start: number, len: number): Promise<Array<[number, number]>> { return smoothFollow(await this.seen(ffmpeg, file, start, len)); }
  /** the same, as it was seen: null where there is no face */
  async seen(ffmpeg: string, file: string, start: number, len: number): Promise<Array<[number, number | null]>> {
    const e = await this.load();
    const fps = 4;
    const size = FRAME * FRAME * 3;
    const p = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-ss', String(start), '-t', String(len), '-i', file, '-map', '0:v:0', '-an', '-vf', `fps=${fps},scale=${FRAME}:${FRAME}:force_original_aspect_ratio=decrease,pad=${FRAME}:${FRAME}:0:0`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { windowsHide: true });
    // the picture's own width inside the padded square (wide videos fill the width)
    let w = FRAME;
    const probe = spawn(ffmpeg, ['-hide_banner', '-i', file], { windowsHide: true });
    let info = '';
    probe.stderr.on('data', d => (info += d));
    await new Promise(r => probe.on('close', r));
    const m = /, (\d{2,5})x(\d{2,5})[, ]/.exec(info);
    if (m) w = Number(m[1]) >= Number(m[2]) ? FRAME : Math.round((FRAME * Number(m[1])) / Number(m[2]));
    const raw: Array<[number, number | null]> = [];
    const frame = Buffer.alloc(size);
    let have = 0;
    let n = 0;
    let last: number | null = null;
    try {
      for await (const chunk of p.stdout as AsyncIterable<Buffer>) {
        let at = 0;
        while (at < chunk.length) {
          const take = Math.min(size - have, chunk.length - at);
          chunk.copy(frame, have, at, at + take);
          have += take;
          at += take;
          if (have < size) break;
          have = 0;
          const faces = (await this.look(e, frame)).map(x => x.face);
          // the biggest face, or the one nearest where we were (a cut to another face moves the frame at once)
          const big = faces.sort((a, b) => b.w * b.h - a.w * a.h)[0];
          const near: Face | undefined = last === null ? big : faces.filter(f => f.w * f.h > (big?.w ?? 0) * (big?.h ?? 0) * 0.5).sort((a, b) => Math.abs((a.x + a.w / 2) / w - last!) - Math.abs((b.x + b.w / 2) / w - last!))[0];
          const cx: number | null = near ? Math.min(1, Math.max(0, (near.x + near.w / 2) / w)) : null;
          raw.push([n++ / fps, cx]);
          if (cx !== null) last = cx;
        }
      }
    } finally { p.kill(); }
    return raw;
  }

  private async look(e: Engine, frame: Uint8Array): Promise<Array<{ face: Face; vec: number[] }>> {
    const px = FRAME * FRAME;
    const x = new Float32Array(3 * px);
    for (let i = 0, k = 0; i < px; i++, k += 3) { x[i] = frame[k]; x[px + i] = frame[k + 1]; x[2 * px + i] = frame[k + 2]; }
    const r = await e.finder.run({ [e.finder.inputNames[0]]: e.tensor(x, [1, 3, FRAME, FRAME]) });
    const faces = readFaces(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.data as Float32Array]))).sort((a, b) => quality(b) - quality(a)).slice(0, 8);
    const out: Array<{ face: Face; vec: number[] }> = [];
    for (const face of faces) {
      const v = await e.matcher.run({ [e.matcher.inputNames[0]]: e.tensor(faceChip(frame, face.marks), [1, 3, CHIP, CHIP]) });
      out.push({ face, vec: unit(v[e.matcher.outputNames[0]].data as Float32Array) });
    }
    return out;
  }
}
