'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { OnText, TEXT_POS, TEXT_W, TextChip } from './talkText';

/** One kept part of your recording, as it will be in the Reel. */
export interface PreviewPiece {
  start: number;
  end: number;
  broll: 'none' | 'slide' | 'trailer';
  /** the slide shown (object URL) */
  slideUrl?: string;
  /** the film's trailer / pictures clip, and where in it this part starts */
  trailerUrl?: string;
  trailerAt?: number;
  layout: 'split' | 'pip' | 'full';
  /** film title on the divider */
  label?: string;
}
export interface PreviewMoment { at: number; dur: number; text: string; showText: boolean; stickerUrl?: string; gifUrl?: string; sound: boolean; clip: boolean }

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Live preview of the smart edit, before the Reel is made: your video plays only the parts you kept (cut parts are
 * skipped), with the film's picture / trailer where you talk about it, the hook, captions, reactions and the end slide —
 * so every tick and change shows here straight away. The made Reel is the exact version; this is a close look.
 */
export function TalkPreview({ videoUrl, pieces, captions, capCss, hook, moments, filmOnTop, ratio, mirror, accent, progress, endSlideUrl, analysed, seek, onTime, look, vignette, lookFilm, texts = [] }: {
  videoUrl: string | null;
  pieces: PreviewPiece[];
  captions: Array<{ start: number; end: number; text: string }>;
  capCss: React.CSSProperties;
  hook: string;
  moments: PreviewMoment[];
  filmOnTop: boolean;
  ratio: number;
  mirror: boolean;
  accent: string;
  progress: boolean;
  endSlideUrl?: string;
  analysed: boolean;
  /** jump here (recording time) — n changes on every request */
  seek?: { t: number; n: number };
  /** where the preview is (recording time), for the timeline's playhead */
  onTime?: (t: number) => void;
  /** CSS filter for the Colour panel (your video) */
  look?: string;
  vignette?: boolean;
  /** the colour also on the film pictures */
  lookFilm?: boolean;
  texts?: OnText[];
}) {
  const me = useRef<HTMLVideoElement>(null);
  const film = useRef<HTMLVideoElement>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  // the timeline asked to jump
  useEffect(() => {
    const v = me.current;
    if (!seek || !v) return;
    v.currentTime = seek.t;
    const t = setTimeout(() => { setT(seek.t); setEnded(false); }, 0);
    return () => clearTimeout(t);
  }, [seek]);
  const lastSent = useRef(-1);
  useEffect(() => {
    if (onTime && Math.abs(t - lastSent.current) > 0.04) { lastSent.current = t; onTime(t); }
  }, [t, onTime]);
  const total = useMemo(() => pieces.reduce((a, p) => a + (p.end - p.start), 0), [pieces]);
  const idx = pieces.findIndex(p => t >= p.start - 0.05 && t < p.end);
  const piece = idx >= 0 ? pieces[idx] : null;
  /** time in the finished Reel (cut parts removed) */
  const editT = idx >= 0 ? pieces.slice(0, idx).reduce((a, p) => a + (p.end - p.start), 0) + (t - piece!.start) : 0;

  /** jump over the parts you cut; stop after the last kept part */
  const follow = (v: HTMLVideoElement) => {
    const now = v.currentTime;
    if (analysed && pieces.length && !v.paused) {
      const inside = pieces.some(p => now >= p.start - 0.05 && now < p.end);
      if (!inside) {
        const next = pieces.find(p => p.start > now - 0.05);
        if (next) v.currentTime = next.start;
        else { v.pause(); setPlaying(false); setEnded(true); }
      }
    }
    setT(v.currentTime);
  };
  // smooth overlays while playing
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      if (me.current) follow(me.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follow reads the latest pieces each frame
  }, [playing, analysed, pieces]);

  // the film's clip follows your talk
  const filmSrc = piece?.broll === 'trailer' ? piece.trailerUrl : undefined;
  useEffect(() => {
    const f = film.current;
    if (!f || !filmSrc || !piece) return;
    f.currentTime = (piece.trailerAt || 0) + Math.max(0, t - piece.start);
    if (playing) f.play().catch(() => null); else f.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the part changes or play / pause
  }, [idx, filmSrc, playing]);

  const toggle = () => {
    const v = me.current;
    if (!v) return;
    if (playing) { v.pause(); setPlaying(false); return; }
    if (ended || (analysed && pieces.length && !pieces.some(p => v.currentTime >= p.start - 0.05 && v.currentTime < p.end))) v.currentTime = pieces[0]?.start ?? 0;
    setEnded(false);
    v.play().then(() => setPlaying(true)).catch(() => null);
  };
  const restart = () => {
    const v = me.current;
    if (!v) return;
    v.currentTime = pieces[0]?.start ?? 0;
    setT(v.currentTime);
    setEnded(false);
  };

  if (!videoUrl) {
    return (
      <div style={{ aspectRatio: '9 / 16' }} className="flex w-full flex-col items-center justify-center gap-3 rounded-lg border border-slate-800 bg-black p-6 text-center">
        <div className="w-24 overflow-hidden rounded-md border border-slate-700" style={{ aspectRatio: '9 / 16' }}>
          <div className="flex h-1/2 items-center justify-center bg-slate-800 text-[9px] text-slate-400">🎬 film</div>
          <div className="flex h-1/2 items-center justify-center bg-slate-700 text-[9px] text-slate-300">🙂 you</div>
        </div>
        <p className="text-xs text-slate-500">Preview — choose your video. Then this shows your edit as you change it: what’s cut, the film’s pictures while you talk, the hook, captions and reactions.</p>
      </div>
    );
  }

  const cut = !!piece && piece.broll !== 'none' && (piece.slideUrl || piece.trailerUrl);
  const layout = cut ? piece!.layout : 'none';
  const filmH = `${Math.round(ratio * 100)}%`;
  // where your video sits
  const meStyle: React.CSSProperties =
    layout === 'split' ? { position: 'absolute', left: 0, right: 0, height: `${100 - Math.round(ratio * 100)}%`, [filmOnTop ? 'bottom' : 'top']: 0, width: '100%', objectFit: 'cover' }
    : layout === 'pip' ? { position: 'absolute', right: '4%', bottom: '14%', width: '34%', aspectRatio: '9 / 16', objectFit: 'cover', borderRadius: 10, border: `2px solid ${accent}`, zIndex: 3 }
    : layout === 'full' ? { position: 'absolute', width: 1, height: 1, opacity: 0 }
    : { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' };
  const filmBox: React.CSSProperties = layout === 'split' ? { position: 'absolute', left: 0, right: 0, height: filmH, [filmOnTop ? 'top' : 'bottom']: 0 } : { position: 'absolute', inset: 0 };
  const cap = captions.find(c => t >= c.start && t < c.end);
  const capTop = layout === 'split' ? (filmOnTop ? `calc(${filmH} - 7cqw)` : `calc(${100 - Math.round(ratio * 100)}% - 7cqw)`) : '68%';
  const live = moments.filter(m => t >= m.at && t < m.at + m.dur);
  const showHook = !!hook.trim() && analysed && editT < 3 && !ended;

  return (
    <div className="space-y-1.5">
      <div style={{ aspectRatio: '9 / 16', containerType: 'inline-size' }} className="relative w-full overflow-hidden rounded-lg border border-slate-800 bg-black">
        <video ref={me} src={videoUrl} playsInline style={{ ...meStyle, transform: mirror ? 'scaleX(-1)' : undefined, filter: look || undefined }}
          onLoadedMetadata={e => { if (analysed && pieces[0]) e.currentTarget.currentTime = pieces[0].start; }}
          onSeeked={e => setT(e.currentTarget.currentTime)} onTimeUpdate={e => follow(e.currentTarget)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setEnded(true); }} />
        {cut && (
          <div style={{ ...filmBox, filter: lookFilm ? look || undefined : undefined }} className="overflow-hidden bg-black">
            {piece!.broll === 'trailer' && piece!.trailerUrl
              ? <video ref={film} src={piece!.trailerUrl} muted playsInline className="h-full w-full object-cover" />
              // eslint-disable-next-line @next/next/no-img-element
              : <img src={piece!.slideUrl} alt="" className="h-full w-full object-contain" style={{ background: '#111' }} />}
          </div>
        )}
        {cut && piece!.label && layout === 'split' && (
          <div className="absolute left-0 right-0 z-[2] flex justify-center" style={{ top: filmOnTop ? `calc(${filmH} - 4cqw)` : `calc(${100 - Math.round(ratio * 100)}% - 4cqw)` }}>
            <span style={{ background: accent, fontSize: '3.6cqw' }} className="rounded-full px-[3cqw] py-[0.6cqw] font-black uppercase text-black">🎬 {piece!.label}</span>
          </div>
        )}
        {vignette && <div className="pointer-events-none absolute inset-0 z-[1]" style={{ background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(0,0,0,0.55) 100%)' }} />}
        {!ended && texts.filter(x => t >= x.at && t < x.at + x.dur && x.text.trim()).map(x => (
          <div key={x.key} className="pointer-events-none absolute left-1/2 z-[5] flex -translate-x-1/2 -translate-y-1/2 justify-center" style={{ top: `${(TEXT_POS.find(p => p.id === x.pos)?.y ?? 0.44) * 100}%`, width: `${(TEXT_W / 1080) * 100}%` }}>
            <TextChip t={x} accent={accent} u={px => `${(px / 10.8).toFixed(2)}cqw`} />
          </div>
        ))}
        {showHook && (
          <div className="absolute inset-x-0 top-0 z-[4] px-[6cqw] pb-[10cqw] pt-[12cqw] text-center" style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0.8), rgba(0,0,0,0))' }}>
            <div style={{ fontSize: hook.length > 30 ? '6.4cqw' : '8.4cqw' }} className="font-black uppercase leading-none text-white">{hook}</div>
          </div>
        )}
        {cap && !ended && (
          <div className="absolute inset-x-0 z-[4] flex justify-center px-[6cqw]" style={{ top: capTop }}>
            <span style={{ ...capCss, fontSize: cap.text.length > 28 ? '5.2cqw' : '6.2cqw', padding: capCss.padding ? '1.2cqw 2.6cqw' : undefined, borderRadius: capCss.borderRadius ? '1.6cqw' : undefined, WebkitTextStroke: capCss.WebkitTextStroke ? '0.3cqw #000' : undefined }}
              className="text-center font-black leading-tight">{cap.text}</span>
          </div>
        )}
        {live.map((m, i) => (
          <div key={`${m.at}-${i}`} className="absolute z-[5] flex flex-col items-center gap-[1cqw]" style={{ top: m.gifUrl ? '18%' : '10%', [i % 2 ? 'right' : 'left']: '6%' }}>
            {m.clip ? <span className="rounded bg-black/80 px-[2cqw] py-[1cqw] text-[3.4cqw] text-white">📼 meme clip plays here</span>
              // eslint-disable-next-line @next/next/no-img-element
              : m.gifUrl ? <img src={m.gifUrl} alt="" className="w-[46cqw] rounded-md" />
              // eslint-disable-next-line @next/next/no-img-element
              : m.stickerUrl ? <img src={m.stickerUrl} alt="" className="w-[24cqw]" /> : null}
            {m.showText && m.text.trim() && !m.gifUrl && !m.clip && (
              <span style={{ fontSize: '5cqw', boxShadow: '1cqw 1cqw 0 #000' }} className="rotate-[-4deg] whitespace-nowrap rounded-[2cqw] border-[0.8cqw] border-black bg-white px-[2.6cqw] font-black uppercase text-black">{m.text}</span>
            )}
            {m.sound && <span className="rounded-full bg-black/70 px-[1.6cqw] text-[3cqw] text-white">🔊</span>}
          </div>
        ))}
        {ended && endSlideUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={endSlideUrl} alt="" className="absolute inset-0 z-[6] h-full w-full bg-black object-contain" />
        )}
        {progress && analysed && total > 0 && (
          <div className="absolute inset-x-0 bottom-0 z-[6] h-[0.9cqw] bg-white/20"><div style={{ width: `${Math.min(100, (editT / total) * 100)}%`, background: accent }} className="h-full" /></div>
        )}
        {!playing && (
          <button onClick={toggle} className="absolute inset-0 z-[7] flex items-center justify-center bg-black/20 hover:bg-black/30" aria-label="Play the preview">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-black"><Play className="ml-1 h-7 w-7" /></span>
          </button>
        )}
      </div>
      <div className="flex items-center gap-2 text-[11px] text-slate-400">
        <button onClick={toggle} className="flex items-center gap-1 rounded-md bg-pink-600 px-2 py-1 font-semibold text-white hover:bg-pink-700">
          {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />} {playing ? 'Pause' : 'Preview'}
        </button>
        <button onClick={restart} title="Back to the start" className="rounded-md bg-slate-800 p-1 hover:bg-slate-700"><RotateCcw className="h-3 w-3" /></button>
        {analysed ? <span>{fmt(editT)} / {fmt(total)} of the edit · cut parts are skipped</span> : <span>Your recording as it is — press Analyse to see the edit</span>}
      </div>
    </div>
  );
}
