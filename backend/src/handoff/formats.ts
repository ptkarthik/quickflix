import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-require-imports
export const FFMPEG: string | null = (() => { try { return require('ffmpeg-static'); } catch { return null; } })();
const DIR = path.join(process.cwd(), 'data', 'handoff-formats');
const KEEP_MS = 24 * 3600 * 1000;

/** tall = Instagram Reel / Story and YouTube Short (the same file) · wide = a regular YouTube video · square / feed = Instagram feed (1:1, 4:5) */
export type Format = 'tall' | 'wide' | 'square' | 'feed';
export const SIZE: Record<Format, [number, number]> = { tall: [1080, 1920], wide: [1920, 1080], square: [1080, 1080], feed: [1080, 1350] };
export const FORMAT_NAME: Record<Format, string> = { tall: 'Instagram Reel + YouTube Short', wide: 'YouTube video 16x9', square: 'Instagram feed 1x1', feed: 'Instagram feed 4x5' };

/** Which files to make. "places" given = exactly the sizes asked for; else 9:16 is always there. */
export function wantedFormats(b: { places?: string; sizes?: string; wide?: string }): Format[] {
  if (b.sizes === undefined) return b.wide === '0' ? ['tall'] : ['tall', 'wide'];
  const asked = (Object.keys(SIZE) as Format[]).filter(f => String(b.sizes).split(',').includes(f));
  return b.places && asked.length ? asked : ['tall', ...asked.filter(f => f !== 'tall')];
}

/** Is a picture of this size already in that format? */
export const fits = (w: number, h: number, f: Format) => Math.abs(w / h - SIZE[f][0] / SIZE[f][1]) < 0.02;

/** The whole picture in the middle, the same picture blurred and darker around it — nothing is cut off. */
export function formatArgs(src: string, out: string, f: Format): string[] {
  const [w, h] = SIZE[f];
  // blurring a small copy looks the same and is many times faster
  const [sw, sh] = [Math.round(w / 16) * 2, Math.round(h / 16) * 2];
  return ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-filter_complex',
    `[0:v]split[a][b];[a]scale=${sw}:${sh}:force_original_aspect_ratio=increase,crop=${sw}:${sh},gblur=sigma=7,eq=brightness=-0.12,scale=${w}:${h}[bg];`
    + `[b]scale=${w}:${h}:force_original_aspect_ratio=decrease:force_divisible_by=2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p[v]`,
    '-map', '[v]', '-map', '0:a:0?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out];
}

function run(args: string[]): Promise<{ code: number | null; log: string }> {
  return new Promise(resolve => {
    const p = spawn(FFMPEG!, args, { windowsHide: true });
    let log = '';
    const timer = setTimeout(() => p.kill('SIGKILL'), 15 * 60000);
    p.stderr.on('data', (d: Buffer) => (log += d.toString()));
    p.on('error', e => { clearTimeout(timer); resolve({ code: -1, log: e.message }); });
    p.on('close', code => { clearTimeout(timer); resolve({ code, log }); });
  });
}

const making = new Map<string, Promise<string>>();

/** The video in the formats asked for. One that already fits is used untouched; made ones are kept a day, so asking again is instant. */
export async function inFormats(video: Buffer, want: Format[]): Promise<Array<{ format: Format; path: string; made: boolean }>> {
  if (!FFMPEG) throw new Error('ffmpeg is not installed (npm install in backend).');
  fs.mkdirSync(DIR, { recursive: true });
  for (const f of fs.readdirSync(DIR)) { const p = path.join(DIR, f); try { if (Date.now() - fs.statSync(p).mtimeMs > KEEP_MS) fs.rmSync(p, { force: true }); } catch { /* in use */ } }
  const id = createHash('sha1').update(video).digest('hex').slice(0, 20);
  const src = path.join(DIR, `${id}.mp4`);
  if (!fs.existsSync(src)) fs.writeFileSync(src, video);
  const size = /Video:.*?,\s*(\d{2,5})x(\d{2,5})/.exec((await run(['-hide_banner', '-i', src])).log);
  if (!size) { fs.rmSync(src, { force: true }); throw new Error('That video couldn’t be read.'); }
  return Promise.all(want.map(async format => {
    if (fits(+size[1], +size[2], format)) return { format, path: src, made: false };
    const out = path.join(DIR, `${id}-${format}.mp4`);
    if (fs.existsSync(out)) return { format, path: out, made: true };
    if (!making.has(out)) {
      making.set(out, (async () => {
        const tmp = out.replace('.mp4', `.${randomBytes(3).toString('hex')}.part.mp4`);
        const r = await run(formatArgs(src, tmp, format));
        if (r.code !== 0) { fs.rmSync(tmp, { force: true }); throw new Error(`The ${FORMAT_NAME[format]} version couldn’t be made: ${r.log.split(/\r?\n/).filter(Boolean).pop() || 'stopped'}`); }
        fs.renameSync(tmp, out);
        return out;
      })().finally(() => making.delete(out)));
    }
    return { format, path: await making.get(out)!, made: true };
  }));
}
