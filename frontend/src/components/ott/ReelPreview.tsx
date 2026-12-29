'use client';
/* eslint-disable @next/next/no-img-element -- previews of local pictures */
import { room } from '@/lib/reelTimeline';
import React, { useEffect, useRef, useState } from 'react';

/** One piece of the Reel as it will play: a picture (any 1080×1920 node) or a trailer shot (a part of a video). */
export interface PreviewFrame {
  key: string;
  /** a piece you can move / remove / time (not the cover or the ending) */
  id?: string;
  secs: number;
  label: string;
  /** which design it is (a slide that can be opened into its parts) */
  ak?: string;
  /** a 1080×1920 node (pictures, story slides, cover, ending) */
  node?: React.ReactNode;
  /** a picture of yours: drawn in the video's own shape, never cut to a tall one first */
  pic?: { src: string; focus?: number; whole?: boolean };
  /** its small picture on the timeline (videos) */
  thumb?: string;
  /** its id among the joined pieces (also the ones you can't move) */
  pid?: string;
  /** a video you put there yourself (its key) / a film's shot: which one */
  mediaKey?: string;
  shot?: { film: string; k: number };
  /** a trailer shot */
  video?: { src: string; /** full screen following a face: [file seconds, 0–1 across] */ follow?: Array<[number, number]>; /** 0–2 */ volume?: number; start: number; end: number; fill: boolean; zoom?: number; /** for its own size */ sizeKey?: string; /** its own size ('' = the Reel's) */ size?: string; /** slow motion */ rate?: number; /** a frozen frame (never plays) */ still?: boolean;
    /** cleaned up: what is cut off each side (fractions of the trailer: black bars, the subtitle strip), clarity */
    crop?: { t: number; b: number; l: number; r: number }; clarity?: string };
}

const W = 1080;
const H = 1920;

/**
 * A post slide / your picture as the Reel shows it. A tall one fills the screen; a shorter one lies on a blurred copy of
 * itself. `fill`: covers the screen (its sides are cut). `middle`: only the middle 1080×1350 of a tall slide.
 */
export function FitPicture({ src, fill = false, middle = false }: { src: string; fill?: boolean; middle?: boolean }) {
  return (
    <div style={{ width: W, height: H, position: 'relative', overflow: 'hidden', background: '#000' }}>
      <img src={src} alt="" style={{ position: 'absolute', inset: -40, width: W + 80, height: H + 80, objectFit: 'cover', filter: 'blur(30px) brightness(0.8)' }} />
      {fill ? <img src={src} alt="" style={{ position: 'absolute', inset: 0, width: W, height: H, objectFit: 'cover' }} />
        : <img src={src} alt="" style={{ position: 'absolute', left: 0, top: '50%', width: W, maxWidth: 'none', transform: 'translateY(-50%)', clipPath: middle ? `inset(${(H - 1350) / 2}px 0)` : undefined }} />}
    </div>
  );
}
/** A picture in the video's shape: covering it, or whole on a blurred copy of itself. */
export function StillPicture({ pic }: { pic: NonNullable<PreviewFrame['pic']> }) {
  const at = `${(pic.focus ?? 0.5) * 100}% 35%`;
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', background: '#000' }}>
      {pic.whole && <img src={pic.src} alt="" draggable={false} style={{ position: 'absolute', inset: '-4%', width: '108%', height: '108%', maxWidth: 'none', objectFit: 'cover', filter: 'blur(12px) brightness(0.8)' }} />}
      <img src={pic.src} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: pic.whole ? 'contain' : 'cover', objectPosition: pic.whole ? undefined : at }} />
    </div>
  );
}
/** A 1080×1350 node (the signature card) centred the same way. */
export function FitNode({ children }: { children: React.ReactNode }) {
  return <div style={{ width: W, height: H, background: '#000', display: 'flex', alignItems: 'center', overflow: 'hidden' }}>{children}</div>;
}

/** The video's shape (pixels). */
export interface FrameSize { w: number; h: number }
export const REEL: FrameSize = { w: W, h: H };
const isTall = (z: FrameSize) => z.h / z.w > 1.7;

/**
 * A 1080×1920 piece in the video's shape, as the Reel engines make it: whole in a 9:16 Reel; in a shorter shape its
 * middle 1080×1440 (where the text is), centred.
 */
export function Scaled({ width, children, size = REEL }: { width: number; children: React.ReactNode; size?: FrameSize }) {
  const fh = (width * size.h) / size.w;
  const ch = isTall(size) ? H : 1440;
  const s = Math.min(width / W, fh / ch);
  return (
    <div style={{ width, height: fh, overflow: 'hidden', position: 'relative', background: '#000' }}>
      <div style={{ position: 'absolute', left: (width - W * s) / 2, top: (fh - ch * s) / 2, width: W * s, height: ch * s, overflow: 'hidden' }}>
        <div style={{ width: W, height: H, transform: `scale(${s}) translateY(${-(H - ch) / 2}px)`, transformOrigin: 'top left', pointerEvents: 'none' }}>{children}</div>
      </div>
    </div>
  );
}

/** Where a shot's player must be: `pos` seconds into its file; a new `n` = jump there now. */
export interface ShotSync { pos: () => number; n: number; /** the speed changes as it plays, or it runs backwards (then it's shown picture by picture) */ speed?: () => number; back?: boolean }

/** A shot as the made Reel shows it (whole on a blurred copy, bigger, or full screen; bars and subtitles cut off). */
export function Shot({ v, width, playing, sync, size = REEL, blurred }: { v: NonNullable<PreviewFrame['video']>; width: number; playing?: boolean; sync?: ShotSync; size?: FrameSize; /** a blurred copy behind (as in the made Reel) */ blurred?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const bg = useRef<HTMLVideoElement>(null);
  const zoom = v.zoom || 1;
  const n = sync?.n ?? 0;
  useEffect(() => {
    const off: Array<() => void> = [];
    for (const el of [ref.current, bg.current]) {
      if (!el) continue;
      const go = () => {
        el.currentTime = Math.max(0, sync ? sync.pos() : v.start);
        el.playbackRate = v.rate || 1;
        if (el === ref.current) el.volume = room.quiet ? 0 : Math.min(1, v.volume ?? 1);
        if (playing && !v.still && !sync?.back) el.play().catch(() => null); else el.pause();
      };
      if (el.readyState >= 1) go(); else { el.addEventListener('loadedmetadata', go, { once: true }); off.push(() => el.removeEventListener('loadedmetadata', go)); }
    }
    return () => off.forEach(f => f());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `n` says when to jump; sync.pos is read at that moment
  }, [v.src, v.start, v.rate, v.still, v.volume, playing, n]);
  useEffect(() => {
    if (!playing || !sync || (!sync.speed && !sync.back)) return;
    const id = setInterval(() => { for (const el of [ref.current, bg.current]) { if (!el) continue; if (sync.back) el.currentTime = Math.max(0, sync.pos()); else el.playbackRate = Math.min(16, Math.max(0.0625, sync.speed!())); } }, 80);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the functions read the clock themselves
  }, [playing, n, sync?.back, !!sync?.speed]);
  // full screen following a face: the visible part slides along with it
  useEffect(() => {
    const el = ref.current;
    const p = v.fill ? v.follow : undefined;
    if (!el || !p?.length) { if (el) el.style.objectPosition = ''; return; }
    const place = () => {
      const t = el.currentTime;
      let x = p[p.length - 1][1];
      for (let i = 0; i < p.length - 1; i++) if (t < p[i + 1][0]) { const k = Math.max(0, Math.min(1, (t - p[i][0]) / Math.max(0.01, p[i + 1][0] - p[i][0]))); x = p[i][1] + (p[i + 1][1] - p[i][1]) * k; break; }
      // object-position: 0% = left edge shown … 100% = right edge; keep the face in the middle where it can be
      const vw = el.videoWidth, vh = el.videoHeight;
      if (!vw || !vh) return;
      const shown = (size.w / size.h) * vh / vw;
      const left = Math.max(0, Math.min(1 - shown, x - shown / 2));
      el.style.objectPosition = `${shown >= 1 ? 50 : (left / (1 - shown)) * 100}% 50%`;
    };
    const id = setInterval(place, 50);
    el.addEventListener('seeked', place);
    place();
    return () => { clearInterval(id); el.removeEventListener('seeked', place); };
  }, [v.fill, v.follow, width, size.w, size.h]);
  const h = (size.h * width) / size.w;
  // the trailer's own shape (once its size is known) — needed to show the cleaned-up picture: black bars trimmed, the
  // subtitle strip cut off (as the made Reel does)
  const [ar, setAr] = useState<number | null>(null);
  const c = v.crop || { t: 0, b: 0, l: 0, r: 0 };
  const cropped = c.t + c.b + c.l + c.r > 0.001;
  // (the sharpening itself happens when the Reel is made, at full size — the small preview only shows the colour)
  const look = v.clarity === 'strong' ? 'contrast(1.07) saturate(1.12)' : v.clarity === 'natural' ? 'contrast(1.04) saturate(1.08)' : undefined;
  if (ar && (cropped || look)) {
    const vis = (ar * (1 - c.l - c.r)) / (1 - c.t - c.b);
    /** the visible picture's box in the frame: whole (fit, × zoom) or covering it (fill) */
    const box = (cover: boolean) => {
      const wide = vis > width / h;
      let bw = cover ? (wide ? h * vis : width) : wide ? width : h * vis;
      let bh = bw / vis;
      if (!cover) { bw *= zoom; bh *= zoom; }
      const vw = bw / (1 - c.l - c.r);
      const vh = bh / (1 - c.t - c.b);
      return { position: 'absolute' as const, left: (width - bw) / 2 - c.l * vw, top: (h - bh) / 2 - c.t * vh, width: vw, height: vh, objectFit: 'fill' as const, maxWidth: 'none', clipPath: `inset(${c.t * 100}% ${c.r * 100}% ${c.b * 100}% ${c.l * 100}%)` };
    };
    /** full screen: as big as the whole trailer frame covering the Reel (not zoomed further into what's left after the cut) */
    const full = () => {
      const sc = Math.max(width / ar, h);
      const vw = ar * sc;
      const vh = sc;
      const bw = vw * (1 - c.l - c.r);
      const bh = vh * (1 - c.t - c.b);
      return { position: 'absolute' as const, left: (width - bw) / 2 - c.l * vw, top: (h - bh) / 2 - c.t * vh, width: vw, height: vh, objectFit: 'fill' as const, maxWidth: 'none', clipPath: `inset(${c.t * 100}% ${c.r * 100}% ${c.b * 100}% ${c.l * 100}%)` };
    };
    return (
      <div style={{ position: 'relative', width, height: h, overflow: 'hidden', background: '#000' }}>
        {blurred && <video ref={bg} src={`${v.src}#t=${v.start}`} muted playsInline preload="metadata" style={{ ...box(true), filter: 'blur(14px) brightness(0.7)' }} />}
        <video ref={ref} src={`${v.src}#t=${v.start}`} muted={!playing || v.volume === 0} playsInline preload="metadata"
          onTimeUpdate={e => { if (!v.still && e.currentTarget.currentTime >= v.end) { e.currentTarget.pause(); bg.current?.pause(); } }}
          style={{ ...(v.fill ? full() : box(false)), filter: look }} />
      </div>
    );
  }
  const meta = (e: React.SyntheticEvent<HTMLVideoElement>) => { const el = e.currentTarget; if (el.videoWidth && el.videoHeight) setAr(el.videoWidth / el.videoHeight); };
  if (blurred && !v.fill) return (
    <div style={{ position: 'relative', width, height: h, overflow: 'hidden', background: '#000' }}>
      <video ref={bg} src={`${v.src}#t=${v.start}`} muted playsInline preload="metadata"
        style={{ position: 'absolute', left: -20, top: -20, width: width + 40, height: h + 40, objectFit: 'cover', filter: 'blur(14px) brightness(0.7)' }} />
      <video ref={ref} src={`${v.src}#t=${v.start}`} muted={!playing || v.volume === 0} playsInline preload="metadata" onLoadedMetadata={meta}
        onTimeUpdate={e => { if (!v.still && e.currentTarget.currentTime >= v.end) { e.currentTarget.pause(); bg.current?.pause(); } }}
        style={{ position: 'relative', width, height: h, objectFit: 'contain', display: 'block', transform: zoom > 1 ? `scale(${zoom})` : undefined }} />
    </div>
  );
  return (
    <video ref={ref} src={`${v.src}#t=${v.start}`} muted={!playing || v.volume === 0} playsInline preload="metadata" onLoadedMetadata={meta}
      onTimeUpdate={e => { if (!v.still && e.currentTarget.currentTime >= v.end) { e.currentTarget.pause(); } }}
      style={{ width, height: h, objectFit: v.fill ? 'cover' : 'contain', background: '#000', display: 'block', transform: !v.fill && zoom > 1 ? `scale(${zoom})` : undefined }} />
  );
}
