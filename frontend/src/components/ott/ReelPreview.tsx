'use client';
/* eslint-disable @next/next/no-img-element -- previews of local pictures */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RefreshCw, RotateCcw, SkipBack, Trash2, X } from 'lucide-react';

/** One piece of the Reel as it will play: a picture (any 1080×1920 node) or a trailer shot (a part of a video). */
export interface PreviewFrame {
  key: string;
  /** a piece you can move / remove / time (not the cover or the ending) */
  id?: string;
  secs: number;
  label: string;
  /** a 1080×1920 node (pictures, story slides, cover, ending) */
  node?: React.ReactNode;
  /** a trailer shot */
  video?: { src: string; start: number; end: number; fill: boolean; zoom?: number; /** for its own size */ sizeKey?: string; /** its own size ('' = the Reel's) */ size?: string; /** slow motion */ rate?: number; /** a frozen frame (never plays) */ still?: boolean;
    /** cleaned up: what is cut off each side (fractions of the trailer: black bars, the subtitle strip), clarity */
    crop?: { t: number; b: number; l: number; r: number }; clarity?: string };
}

const W = 1080;
const H = 1920;

/** Changing the Reel's order from the preview. */
export interface PreviewEdit {
  /** put piece id at place `to` among the pieces you can move */
  move: (id: string, to: number) => void;
  remove: (id: string) => void;
  secs: (id: string, secs: number) => void;
  reset: () => void;
  /** how many changes you've made (0 = the planned order) */
  changed: number;
  /** a trailer shot's own size ('' = the same as every shot) */
  shotSize?: (key: string, size: string) => void;
  shotSizes?: Array<{ id: string; short: string; label: string }>;
  shotDefault?: string;
}

/** A 1080×1350 picture (a post slide / your picture) as the Reel shows it: centred on a blurred copy of itself. */
export function FitPicture({ src }: { src: string }) {
  return (
    <div style={{ width: W, height: H, position: 'relative', overflow: 'hidden', background: '#000' }}>
      <img src={src} alt="" style={{ position: 'absolute', inset: -40, width: W + 80, height: H + 80, objectFit: 'cover', filter: 'blur(30px) brightness(0.8)' }} />
      <img src={src} alt="" style={{ position: 'absolute', left: 0, top: '50%', width: W, transform: 'translateY(-50%)' }} />
    </div>
  );
}
/** A 1080×1350 node (the signature card) centred the same way. */
export function FitNode({ children }: { children: React.ReactNode }) {
  return <div style={{ width: W, height: H, background: '#000', display: 'flex', alignItems: 'center', overflow: 'hidden' }}>{children}</div>;
}

/** The video's shape (pixels). */
export interface FrameSize { w: number; h: number }
const REEL: FrameSize = { w: W, h: H };
const isTall = (z: FrameSize) => z.h / z.w > 1.7;

/**
 * A 1080×1920 piece in the video's shape, as the Reel engines make it: whole in a 9:16 Reel; in a shorter shape its
 * middle 1080×1440 (where the text is), centred.
 */
function Scaled({ width, children, size = REEL }: { width: number; children: React.ReactNode; size?: FrameSize }) {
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

/** A shot: the trailer from its start (a still frame in thumbnails; playing in the player). */
function Shot({ v, width, playing, onEnd, size = REEL, blurred }: { v: NonNullable<PreviewFrame['video']>; width: number; playing?: boolean; onEnd?: () => void; size?: FrameSize; /** a blurred copy behind (as in the made Reel) */ blurred?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const bg = useRef<HTMLVideoElement>(null);
  const zoom = v.zoom || 1;
  useEffect(() => {
    for (const el of [ref.current, bg.current]) {
      if (!el) continue;
      const go = () => { el.currentTime = v.start; el.playbackRate = v.rate || 1; if (playing && !v.still) el.play().catch(() => null); };
      if (el.readyState >= 1) go(); else el.addEventListener('loadedmetadata', go, { once: true });
      if (!playing) el.pause();
    }
  }, [v.src, v.start, v.rate, v.still, playing]);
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
        <video ref={ref} src={`${v.src}#t=${v.start}`} muted={!playing} playsInline preload="metadata"
          onTimeUpdate={e => { if (!v.still && e.currentTarget.currentTime >= v.end) { e.currentTarget.pause(); bg.current?.pause(); onEnd?.(); } }}
          style={{ ...(v.fill ? full() : box(false)), filter: look }} />
      </div>
    );
  }
  const meta = (e: React.SyntheticEvent<HTMLVideoElement>) => { const el = e.currentTarget; if (el.videoWidth && el.videoHeight) setAr(el.videoWidth / el.videoHeight); };
  if (blurred && !v.fill) return (
    <div style={{ position: 'relative', width, height: h, overflow: 'hidden', background: '#000' }}>
      <video ref={bg} src={`${v.src}#t=${v.start}`} muted playsInline preload="metadata"
        style={{ position: 'absolute', left: -20, top: -20, width: width + 40, height: h + 40, objectFit: 'cover', filter: 'blur(14px) brightness(0.7)' }} />
      <video ref={ref} src={`${v.src}#t=${v.start}`} muted={!playing} playsInline preload="metadata" onLoadedMetadata={meta}
        onTimeUpdate={e => { if (!v.still && e.currentTarget.currentTime >= v.end) { e.currentTarget.pause(); bg.current?.pause(); onEnd?.(); } }}
        style={{ position: 'relative', width, height: h, objectFit: 'contain', display: 'block', transform: zoom > 1 ? `scale(${zoom})` : undefined }} />
    </div>
  );
  return (
    <video ref={ref} src={`${v.src}#t=${v.start}`} muted={!playing} playsInline preload="metadata" onLoadedMetadata={meta}
      onTimeUpdate={e => { if (!v.still && e.currentTarget.currentTime >= v.end) { e.currentTarget.pause(); onEnd?.(); } }}
      style={{ width, height: h, objectFit: v.fill ? 'cover' : 'contain', background: '#000', display: 'block', transform: !v.fill && zoom > 1 ? `scale(${zoom})` : undefined }} />
  );
}

/**
 * The Reel before it's made: every piece in order (cover, slides, story slides, trailer shots, signature, ending) with
 * their lengths — click one to see it, ▶ to play them one after another (shots play with their sound).
 */
export function ReelPreview({ frames, onRefresh, refreshing, edit, size = REEL }: { frames: PreviewFrame[]; onRefresh?: () => void; refreshing?: boolean; edit?: PreviewEdit; size?: FrameSize }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(260);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const i = Math.min(at, Math.max(0, frames.length - 1));
  const f = frames[i];
  const next = () => { if (i + 1 < frames.length) setAt(i + 1); else setPlaying(false); };
  // pictures stay on screen for their seconds; shots move on when the shot ends (or after its seconds, as a fallback)
  useEffect(() => {
    if (!playing || !f) return;
    const t = setTimeout(next, (f.video && !f.video.still ? f.secs + 1.5 : f.secs) * 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- per frame
  }, [playing, i, f?.key]);
  const total = frames.reduce((a, x) => a + x.secs, 0);
  const before = frames.slice(0, i).reduce((a, x) => a + x.secs, 0);
  const T = size.w > size.h ? 82 : 46;
  // the pieces you can move, in order
  const movable = frames.filter(x => x.id);
  const place = (x?: PreviewFrame) => (x?.id ? movable.findIndex(m => m.id === x.id) : -1);
  const me = place(f);
  const [drag, setDrag] = useState<string | null>(null);
  const moveTo = (id: string, to: number) => {
    if (!edit) return;
    edit.move(id, to);
    // keep the moved piece selected
    const first = frames.findIndex(x => x.id);
    setAt(first + to);
    setPlaying(false);
  };
  const removeIt = (id: string) => { edit?.remove(id); setPlaying(false); };

  return (
    <div className="space-y-2">
      <div ref={box} style={{ aspectRatio: `${size.w} / ${size.h}` }} className="w-full overflow-hidden rounded-lg border border-slate-800 bg-black">
        {!f ? <div className="flex h-full items-center justify-center px-6 text-center text-xs text-slate-600">Tick what goes in — the Reel’s pieces show here as you choose them</div>
          : f.video ? <div style={{ overflow: 'hidden' }}><Shot key={f.key} v={f.video} width={w} playing={playing} onEnd={playing ? next : undefined} size={size} blurred /></div>
          : <Scaled width={w} size={size}>{f.node}</Scaled>}
      </div>
      <div className="flex items-center gap-1.5 text-xs">
        <button onClick={() => { if (!playing && i >= frames.length - 1) setAt(0); setPlaying(p => !p); }} disabled={!frames.length}
          className="flex items-center gap-1 rounded-md bg-pink-600 px-2.5 py-1 font-semibold text-white hover:bg-pink-700 disabled:opacity-40">
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} {playing ? 'Pause' : 'Preview'}
        </button>
        <button onClick={() => { setAt(0); setPlaying(false); }} title="Back to the start" className="rounded-md bg-slate-800 p-1 text-slate-300 hover:bg-slate-700"><SkipBack className="h-3.5 w-3.5" /></button>
        <span className="min-w-0 flex-1 truncate text-[11px] text-slate-400">{f ? `${i + 1}/${frames.length} · ${f.label} · ${before.toFixed(0)}–${(before + f.secs).toFixed(0)} s of ~${total.toFixed(0)}` : ''}</span>
        {onRefresh && <button onClick={onRefresh} disabled={refreshing} title="Draw the post’s slides again (after you changed the post)" className="rounded-md bg-slate-800 p-1 text-slate-300 hover:bg-slate-700 disabled:opacity-40"><RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /></button>}
      </div>
      {edit && f?.id && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-slate-800 bg-slate-950/60 px-2 py-1 text-[11px] text-slate-300">
          <span className="text-slate-500">This piece:</span>
          <button onClick={() => moveTo(f.id!, me - 1)} disabled={me <= 0} title="Play it earlier" className="rounded bg-slate-800 p-0.5 hover:bg-slate-700 disabled:opacity-30"><ChevronLeft className="h-3.5 w-3.5" /></button>
          <button onClick={() => moveTo(f.id!, me + 1)} disabled={me >= movable.length - 1} title="Play it later" className="rounded bg-slate-800 p-0.5 hover:bg-slate-700 disabled:opacity-30"><ChevronRight className="h-3.5 w-3.5" /></button>
          {!f.video && (
            <label className="flex items-center gap-1" title="Seconds on screen">
              <input type="number" min={1} max={15} step={0.5} value={Number(f.secs.toFixed(1))} onChange={e => { const v = Number(e.target.value); if (v > 0) edit.secs(f.id!, v); }}
                className="w-12 rounded border border-slate-700 bg-slate-950 px-1 py-0.5 text-[11px]" /> s
            </label>
          )}
          {f.video?.sizeKey && edit.shotSize && edit.shotSizes && (
            <label className="flex items-center gap-1" title="This shot's size in the frame">
              Size
              <select value={f.video.size || ''} onChange={e => edit.shotSize!(f.video!.sizeKey!, e.target.value)} className="rounded border border-slate-700 bg-slate-950 px-1 py-0.5 text-[11px]">
                <option value="">Same as all ({edit.shotDefault})</option>
                {edit.shotSizes.map(x => <option key={x.id} value={x.id}>{x.short}</option>)}
              </select>
            </label>
          )}
          <button onClick={() => removeIt(f.id!)} title="Leave it out of the Reel" className="flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-red-300 hover:bg-red-950"><Trash2 className="h-3 w-3" /> Remove</button>
          {edit.changed > 0 && <button onClick={() => { edit.reset(); setPlaying(false); }} title="Back to the planned order, with everything in" className="ml-auto flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 hover:bg-slate-700"><RotateCcw className="h-3 w-3" /> Undo my changes</button>}
        </div>
      )}
      <div className="flex flex-wrap gap-1">
        {frames.map((x, k) => (
          <div key={x.key} draggable={!!(edit && x.id)}
            onDragStart={e => { if (!x.id) return; setDrag(x.id); e.dataTransfer.effectAllowed = 'move'; }}
            onDragEnd={() => setDrag(null)}
            onDragOver={e => { if (drag && x.id && drag !== x.id) e.preventDefault(); }}
            onDrop={e => { e.preventDefault(); if (drag && x.id) moveTo(drag, place(x)); setDrag(null); }}
            className={`group relative overflow-hidden rounded border-2 ${k === i ? 'border-pink-500' : 'border-slate-800 hover:border-slate-600'} ${drag === x.id ? 'opacity-40' : ''} ${edit && x.id ? 'cursor-grab' : ''}`}>
            <button onClick={() => { setAt(k); setPlaying(false); }} title={`${x.label} · ${x.secs.toFixed(1)} s${edit && x.id ? ' — drag to move' : ''}`} className="block">
              {x.video ? <div style={{ overflow: 'hidden' }}><Shot v={x.video} width={T} size={size} /></div> : <Scaled width={T} size={size}>{x.node}</Scaled>}
              <span className="absolute bottom-0 left-0 right-0 bg-black/70 text-center text-[9px] leading-tight text-slate-200">{x.video ? '🎬 ' : ''}{x.secs.toFixed(1)}s</span>
            </button>
            {edit && x.id && (
              <button onClick={() => removeIt(x.id!)} title="Remove" className="absolute right-0 top-0 hidden rounded-bl bg-black/80 p-0.5 text-red-300 hover:text-red-200 group-hover:block"><X className="h-3 w-3" /></button>
            )}
          </div>
        ))}
      </div>
      <p className="text-[10px] text-slate-500">{edit ? 'Drag pieces to change the order, ✕ to remove, pick one to change its seconds. ' : ''}A quick preview — transitions, movement, effect and music are added when the Reel is made.</p>
    </div>
  );
}
