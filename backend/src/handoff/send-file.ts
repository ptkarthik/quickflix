import type { Request, Response } from 'express';
import * as fs from 'node:fs';

/** "Save as" header that survives Tamil, emoji and quotes in the name (a plain header may only hold Latin letters). */
export const disposition = (name: string) => `attachment; filename="${name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`;

/** A file with Range support (players can seek; iPhones refuse to play a video without it). `after` runs once it's sent. */
export function sendFile(req: Request, res: Response, file: string, type: string, o: { name?: string; after?: () => void } = {}) {
  const size = fs.statSync(file).size;
  res.set({ 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600', ...(o.name ? { 'Content-Disposition': disposition(o.name), 'Access-Control-Expose-Headers': 'Content-Disposition' } : {}) });
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
  let start = 0;
  let end = size - 1;
  if (m && (m[1] || m[2])) {
    start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end) { res.status(416).set('Content-Range', `bytes */${size}`).end(); return; }
    res.status(206).set('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  res.set('Content-Length', String(Math.max(0, end - start + 1)));
  if (!size) { res.end(); o.after?.(); return; }
  const stream = fs.createReadStream(file, { start, end });
  stream.on('close', () => o.after?.());
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}
