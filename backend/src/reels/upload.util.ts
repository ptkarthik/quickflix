/**
 * Big uploads (phone videos, trailers — up to 4 GB) go straight to a temp file on disk instead of memory.
 * Small ones (slides, caption PNGs) are read back into a Buffer and the temp file removed.
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { diskStorage } from 'multer';

export const BIG_UPLOAD = 4 * 1024 * 1024 * 1024;

export const toDisk = diskStorage({
  destination: (_req, _file, cb) => cb(null, os.tmpdir()),
  filename: (_req, file, cb) => cb(null, `cineai-up-${crypto.randomBytes(8).toString('hex')}${path.extname(file.originalname || '').slice(0, 8).toLowerCase()}`),
});

/** An uploaded file: in memory (buffer) or on disk (path). */
export type Upload = { buffer?: Buffer; path?: string; originalname?: string; size?: number };

/** Put an upload at `dest` (moved when it's on disk — no copy of a 2 GB file). */
export function placeUpload(f: Upload, dest: string) {
  if (f.path) {
    try { fs.renameSync(f.path, dest); } catch { fs.copyFileSync(f.path, dest); fs.rmSync(f.path, { force: true }); }
  } else if (f.buffer) fs.writeFileSync(dest, f.buffer);
  else throw new Error('Empty upload');
}

/** Small upload → Buffer (temp file removed). */
export function readUpload(f: Upload): Buffer {
  if (f.buffer) return f.buffer;
  if (!f.path) return Buffer.alloc(0);
  const b = fs.readFileSync(f.path);
  fs.rm(f.path, { force: true }, () => null);
  return b;
}

/** Remove whatever temp files a request left behind (after errors). */
export function dropUploads(files: Record<string, Upload[] | undefined> | undefined) {
  for (const list of Object.values(files || {})) for (const f of list || []) if (f.path) fs.rm(f.path, { force: true }, () => null);
}
