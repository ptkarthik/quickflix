import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { InferenceSession } from 'onnxruntime-node';
import { probeMedia, runFfmpeg } from './cut.service';

/** MODNet portrait matting (Apache 2.0): which part of a photo is the person, hair included. */
const FILE = path.join(process.cwd(), 'data', 'models', 'modnet.onnx');
const URL_ = 'https://huggingface.co/Xenova/modnet/resolve/fa2fa546052fba4c08921230a26cc69a333fca12/onnx/model.onnx';
const SHA = '07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9';

/** The size the model sees: short side about 512, both sides a multiple of 32, never huge. */
export function modelSize(w: number, h: number): [number, number] {
  const k = 512 / Math.min(w, h);
  const side = (n: number) => Math.min(1024, Math.max(32, Math.round((n * k) / 32) * 32));
  return [side(w), side(h)];
}

/** Your photo without its background. Runs on this computer; the photo isn't sent anywhere or kept. */
@Injectable()
export class CutoutService {
  private model: Promise<InferenceSession> | null = null;

  private load() {
    this.model ??= (async () => {
      if (!fs.existsSync(FILE)) {
        const r = await fetch(URL_, { signal: AbortSignal.timeout(300000) }).catch(() => null);
        if (!r?.ok) throw new ServiceUnavailableException('The background remover (26 MB, once) couldn’t be downloaded. Check the internet connection and try again.');
        const b = Buffer.from(await r.arrayBuffer());
        if (crypto.createHash('sha256').update(b).digest('hex') !== SHA) throw new ServiceUnavailableException('The downloaded background remover isn’t the expected file, so it wasn’t used.');
        fs.mkdirSync(path.dirname(FILE), { recursive: true });
        fs.writeFileSync(`${FILE}.part`, b);
        fs.renameSync(`${FILE}.part`, FILE);
      }
      const ort = await import('onnxruntime-node').catch(() => { throw new ServiceUnavailableException('Run “npm install” in the backend folder first.'); });
      return ort.InferenceSession.create(FILE, { logSeverityLevel: 3 });
    })();
    this.model.catch(() => { this.model = null; });
    return this.model;
  }

  private fast: Promise<InferenceSession> | null = null;
  /** For a video, frame by frame (rgb in, grey mask out). On the graphics chip where there is one: about five times faster. */
  async stream(w: number, h: number): Promise<(rgb: Buffer) => Promise<Buffer>> {
    const slow = await this.load();
    const ort = await import('onnxruntime-node');
    const n = w * h, x = new Float32Array(3 * n);
    const run = async (s: InferenceSession) => (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, h, w]) }))[s.outputNames[0]].data as Float32Array;
    let s = slow;
    if (process.platform === 'win32') {
      this.fast ??= ort.InferenceSession.create(FILE, { executionProviders: ['dml'], logSeverityLevel: 3 });
      try { const f = await this.fast; await run(f); s = f; } catch { this.fast = null; }
    }
    return async rgb => {
      for (let i = 0, k = 0; i < n; i++, k += 3) { x[i] = rgb[k] / 127.5 - 1; x[n + i] = rgb[k + 1] / 127.5 - 1; x[2 * n + i] = rgb[k + 2] / 127.5 - 1; }
      const out = await run(s);
      const g = Buffer.allocUnsafe(n);
      for (let i = 0; i < n; i++) g[i] = Math.max(0, Math.min(255, Math.round(out[i] * 255)));
      return g;
    };
  }

  /** A photo → its mask as a PNG of the same size (white = you, black = background). */
  async mask(photo: Buffer | undefined): Promise<Buffer> {
    if (!photo?.length) throw new BadRequestException('Choose a photo first.');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cineai-cutout-'));
    try {
      const src = path.join(dir, 'photo');
      fs.writeFileSync(src, photo);
      const { width, height } = await probeMedia(src);
      if (!width || !height) throw new BadRequestException('That photo couldn’t be read. Use a JPG or PNG.');
      const [w, h] = modelSize(width, height);
      const parts: Buffer[] = [];
      await runFfmpeg(['-hide_banner', '-loglevel', 'error', '-i', src, '-frames:v', '1', '-vf', `scale=${w}:${h}`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], { onOut: b => parts.push(b) });
      const px = Buffer.concat(parts);
      if (px.length < w * h * 3) throw new BadRequestException('That photo couldn’t be read. Use a JPG or PNG.');
      const x = new Float32Array(3 * w * h);
      for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) x[c * w * h + i] = px[i * 3 + c] / 127.5 - 1;
      const s = await this.load();
      const ort = await import('onnxruntime-node');
      const out = (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, h, w]) }))[s.outputNames[0]].data as Float32Array;
      const gray = path.join(dir, 'mask.gray');
      fs.writeFileSync(gray, Buffer.from(Uint8Array.from(out, v => Math.round(Math.min(1, Math.max(0, v)) * 255))));
      const png = path.join(dir, 'mask.png');
      await runFfmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${w}x${h}`, '-i', gray, '-vf', `scale=${width}:${height}:flags=bicubic`, '-frames:v', '1', png]);
      return fs.readFileSync(png);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
}
