import { spawn } from 'node:child_process';
import type { Grade } from './pro-core';

/** ffmpeg's output (a picture, raw pixels) as bytes. */
export function pixels(ffmpeg: string, args: string[], cwd: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', ...args], { cwd, windowsHide: true });
    const out: Buffer[] = [];
    let err = '';
    const timer = setTimeout(() => p.kill(), 30000);
    p.stdout.on('data', d => out.push(d));
    p.stderr.on('data', d => (err += d));
    p.on('error', reject);
    p.on('close', c => { clearTimeout(timer); const b = Buffer.concat(out); if (c === 0 && b.length) resolve(b); else reject(new Error(err.split(/\r?\n/).filter(Boolean).pop() || `ffmpeg ${c}`)); });
  });
}

interface Stats { l: number; sd: number; warm: number; green: number; chroma: number }
function stats(px: Buffer): Stats {
  const n = Math.floor(px.length / 3);
  let l = 0, l2 = 0, warm = 0, green = 0, chroma = 0;
  for (let i = 0; i < n; i++) {
    const r = px[i * 3] / 255, g = px[i * 3 + 1] / 255, b = px[i * 3 + 2] / 255;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    l += y; l2 += y * y;
    warm += r - b; green += g - (r + b) / 2;
    chroma += Math.max(r, g, b) - Math.min(r, g, b);
  }
  l /= n;
  return { l, sd: Math.sqrt(Math.max(0, l2 / n - l * l)), warm: warm / n, green: green / n, chroma: chroma / n };
}
const clamp = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v)));
/**
 * Colour settings that bring a frame towards a picture you like: brightness, contrast, warmth, tint and strength of
 * colour, from the averages of both. Kept gentle: a starting point you then change.
 */
export function matchGrade(have: Buffer, want: Buffer): Grade {
  const a = stats(have), b = stats(want);
  const g: Grade = {
    exposure: clamp((Math.log2(Math.max(0.02, b.l) / Math.max(0.02, a.l)) / 1.5) * 100, -60, 60),
    contrast: clamp((b.sd / Math.max(0.01, a.sd) - 1) * 100, -60, 60),
    temp: clamp(((b.warm - a.warm) / 0.56) * 100 * 1.4, -70, 70),
    tint: clamp((-(b.green - a.green) / 0.18) * 100 * 0.8, -60, 60),
    saturation: clamp((b.chroma / Math.max(0.01, a.chroma) - 1) * 80, -80, 80),
  };
  for (const k of Object.keys(g) as Array<keyof Grade>) if (!g[k]) delete g[k];
  return g;
}

/** ffmpeg writing a file (in cwd); fails with its last line. */
export function runFfmpeg(ffmpeg: string, args: string[], cwd: string, /** another program, without ffmpeg's own options */ plain = false): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', ...args].slice(plain ? 3 : 0), { cwd, windowsHide: true });
    let err = '';
    const timer = setTimeout(() => p.kill(), 120000);
    p.stderr.on('data', d => (err += d));
    p.on('error', reject);
    p.on('close', c => { clearTimeout(timer); if (c === 0) resolve(); else reject(new Error(err.split(/\r?\n/).filter(Boolean).pop() || `ffmpeg ${c}`)); });
  });
}
