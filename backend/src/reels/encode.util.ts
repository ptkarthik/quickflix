/**
 * How a video is written. The render steps describe a 1080p, 30 fps video made on the processor (so they stay simple
 * and testable); here they're turned into 60 fps when you ask for it, and into what's fastest on this computer
 * (the NVIDIA card's encoder when it has one). Videos stay 1080p: what Instagram and YouTube Shorts show.
 */
import { spawn, spawnSync } from 'node:child_process';
import * as os from 'node:os';
import type { Size } from './shape.util';

export const fpsOf = (v: unknown): 30 | 60 => (Number(v) === 60 ? 60 : 30);
/** how much more work than a 1080p Reel at 30 fps (time limits, bitrate) */
export const effort = (s: Size, fps: number) => Math.max(1, (s.w * s.h) / (1080 * 1920)) * (fps / 30);
/** pieces made at the same time (each uses several processor threads) */
export const sideBySide = () => Math.max(1, Math.min(4, Math.floor(os.cpus().length / 4)));

/** The same command for 60 fps. */
export function atRate(args: string[], fps: number): string[] {
  if (fps === 30) return args;
  return args.map((a, i) => {
    if (a === '30' && (args[i - 1] === '-r' || args[i - 1] === '-framerate')) return String(fps);
    if (!/[=:/]30\b/.test(a)) return a;
    return a
      // a move counted in pictures takes twice as many
      .replace(/zoompan=[^;[]*/g, z => z.replace(/\bon\/(\d+)/g, (_, n) => `on/${(Number(n) * fps) / 30}`).replace(/:d=(\d+):s=/, (_, n) => `:d=${Number(n) > 1 ? (Number(n) * fps) / 30 : n}:s=`))
      .replace(/\bfps=30\b/g, `fps=${fps}`).replace(/:r=30\b/g, `:r=${fps}`).replace(/\bN\/30\//g, `N/${fps}/`).replace(/settb=1\/30\b/g, `settb=1/${fps}`);
  });
}

/** The finished video's bitrate ceiling, for smoother (60 fps) videos. */
export function forSize(args: string[], s: Size, fps: number): string[] {
  const k = effort(s, fps);
  if (k <= 1) return args;
  return args.flatMap((a, i) => {
    const before = args[i - 1];
    if ((before === '-maxrate' || before === '-bufsize') && /^\d+M$/.test(a)) return [`${Math.min(before === '-bufsize' ? 160 : 80, Math.round(parseInt(a, 10) * Math.pow(k, 0.75)))}M`];
    if (before === '-level') return ['5.2'];
    return [a];
  });
}

/** libx264 → the NVIDIA encoder, at a matching quality. Commands it can't do are left alone. */
export function onNvidia(args: string[]): string[] {
  const at = args.findIndex((a, i) => a === 'libx264' && args[i - 1] === '-c:v');
  if (at < 0) return args;
  const crfAt = args.indexOf('-crf');
  const crf = crfAt < 0 ? 20 : Number(args[crfAt + 1]);
  // pieces in between: as quick as it goes, nearly lossless; the finished video: careful
  const draft = crf <= 12;
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (i === at) { out.push('h264_nvenc', '-preset', draft ? 'p1' : 'p5', '-tune', 'hq', '-rc', 'vbr', '-cq', String(draft ? 14 : crf + 4), '-b:v', '0', ...(draft ? [] : ['-spatial-aq', '1', '-temporal-aq', '1'])); continue; }
    if (i > at && ['-preset', '-crf', '-level', '-tune', '-threads'].includes(args[i])) { i++; continue; }
    out.push(args[i]);
  }
  return out;
}

let nvidia: boolean | null = null;
/** Is there an NVIDIA encoder that really works here? (Tried once, with a tiny video.) REEL_GPU=off turns it off. */
export function hasNvidia(ffmpeg: string): boolean {
  if (nvidia !== null) return nvidia;
  if (process.env.REEL_GPU === 'off') return (nvidia = false);
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=black:s=256x256:d=0.2', '-c:v', 'h264_nvenc', '-f', 'null', '-'], { windowsHide: true, timeout: 15000 });
  return (nvidia = r.status === 0);
}

/** Commands running for one Reel, so it can be stopped. */
export class Stop {
  stopped = false;
  private readonly running = new Set<() => void>();
  add(kill: () => void) { this.running.add(kill); if (this.stopped) kill(); return () => { this.running.delete(kill); }; }
  stop() { this.stopped = true; this.running.forEach(k => k()); }
}

/** What a Reel is made as: its size, its frame rate, and how to stop it. */
export interface Make { size?: Size; fps?: number; stop?: Stop }
/** The command as it will run: on the graphics card first (when there is one), then as written. */
export function versions(ffmpeg: string, args: string[], ms: number, o: Make = {}) {
  const fps = o.fps || 30;
  const plain = atRate(o.size ? forSize(args, o.size, fps) : args, fps);
  const quick = hasNvidia(ffmpeg) ? onNvidia(plain) : plain;
  return { list: quick === plain ? [plain] : [quick, plain], limit: ms * (o.size ? effort(o.size, fps) : 1) };
}
/** Try each version; give up on a stop or a time-out (the processor would take even longer). */
export async function firstThatWorks<T>(list: string[][], stop: Stop | undefined, run: (args: string[]) => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await run(list[i]); } catch (e) {
      if (i === list.length - 1 || stop?.stopped || /took too long|timeout/i.test((e as Error).message)) throw e;
    }
  }
}

/** Runs one command on the graphics card when that works, else (or when the card refuses) on the processor. */
export async function encode(ffmpeg: string, args: string[], ms: number, o: { cwd?: string } & Make = {}): Promise<void> {
  const { list, limit } = versions(ffmpeg, args, ms, o);
  const go = (a: string[]) => new Promise<void>((ok, no) => {
    if (o.stop?.stopped) { no(new Error('STOPPED')); return; }
    const p = spawn(ffmpeg, a, { windowsHide: true, cwd: o.cwd });
    let err = '';
    const done = o.stop?.add(() => p.kill('SIGKILL'));
    p.stderr.on('data', d => { err = (err + d).slice(-4000); });
    const timer = setTimeout(() => { err = 'timeout'; p.kill('SIGKILL'); }, limit);
    p.on('error', e => { clearTimeout(timer); done?.(); no(e); });
    p.on('close', code => { clearTimeout(timer); done?.(); if (code === 0) ok(); else no(new Error(o.stop?.stopped ? 'STOPPED' : err || String(code))); });
  });
  return firstThatWorks(list, o.stop, go);
}

/** `work` for every item, a few at a time; the results in order. The first failure ends it. */
export async function inParallel<T, R>(items: T[], at: number, work: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  let failed = false;
  await Promise.all(Array.from({ length: Math.min(at, items.length) }, async () => {
    while (next < items.length && !failed) { const i = next++; try { out[i] = await work(items[i], i); } catch (e) { failed = true; throw e; } }
  }));
  return out;
}
