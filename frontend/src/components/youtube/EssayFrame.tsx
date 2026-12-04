'use client';
/* eslint-disable @next/next/no-img-element -- export-safe <img> via same-origin proxy */
import React from 'react';
import { proxied } from '@/lib/ott';
import { imgUrl } from '@/lib/characters';
import type { Frame } from '@/lib/youtube';

export const FW = 1920;
export const FH = 1080;
const ANTON = 'var(--font-anton), Impact, sans-serif';
const BODY = 'var(--font-sans), "Segoe UI", system-ui, sans-serif';

function Pic({ src, style, filter }: { src: string | null; style?: React.CSSProperties; filter?: string }) {
  const u = imgUrl(src, 'w1280');
  if (!u) return <div style={{ width: '100%', height: '100%', background: 'linear-gradient(135deg,#1e1b2e,#0b0b10)', ...style }} />;
  return <img src={proxied(u)!} alt="" crossOrigin="anonymous" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 30%', filter, ...style }} />;
}
const fit = (t: string, big: number, mid: number, small: number) => (t.length > 120 ? small : t.length > 60 ? mid : big);

/** One frame of the YouTube video essay, 1920×1080 — scale it outside for previews. */
export const EssayFrame = React.forwardRef<HTMLDivElement, { f: Frame; film: string; handle: string; accent: string }>(
  function EssayFrame({ f, film, handle, accent }, ref) {
    const box: React.CSSProperties = { width: FW, height: FH, position: 'relative', overflow: 'hidden', background: '#08080b', fontFamily: BODY };
    const footer = (
      <div style={{ position: 'absolute', left: 64, right: 64, bottom: 40, display: 'flex', justifyContent: 'space-between', fontSize: 26, fontWeight: 700, color: 'rgba(255,255,255,0.75)' }}>
        <span style={{ color: accent }}>{handle}</span><span>{f.credit || film}</span>
      </div>
    );
    if (f.kind === 'title') {
      return (
        <div ref={ref} style={box}>
          <div style={{ position: 'absolute', inset: 0 }}><Pic src={f.image} filter="brightness(0.55) contrast(1.1)" /></div>
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.55) 55%, rgba(0,0,0,0.15) 100%)' }} />
          <div style={{ position: 'absolute', left: 110, top: 0, bottom: 0, width: 1150, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 28 }}>
            <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: 10, color: accent }}>A CHARACTER DEEP DIVE</div>
            <div style={{ fontFamily: ANTON, fontSize: fit(f.heading, 130, 104, 84), lineHeight: 1.02, color: '#fff', textTransform: 'uppercase' }}>{f.heading}</div>
            <div style={{ width: 160, height: 8, background: accent }} />
          </div>
          {footer}
        </div>
      );
    }
    if (f.kind === 'chapter') {
      return (
        <div ref={ref} style={box}>
          <div style={{ position: 'absolute', inset: 0 }}><Pic src={f.image} filter="blur(6px) brightness(0.35)" style={{ transform: 'scale(1.06)' }} /></div>
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, textAlign: 'center' }}>
            <div style={{ fontSize: 36, fontWeight: 800, letterSpacing: 14, color: accent }}>CHAPTER</div>
            <div style={{ fontFamily: ANTON, fontSize: 260, lineHeight: 0.9, color: accent }}>{String(f.chapter).padStart(2, '0')}</div>
            <div style={{ fontFamily: ANTON, fontSize: fit(f.heading, 110, 88, 70), color: '#fff', textTransform: 'uppercase', maxWidth: 1600, lineHeight: 1.05 }}>{f.heading}</div>
          </div>
          {footer}
        </div>
      );
    }
    if (f.kind === 'point') {
      return (
        <div ref={ref} style={box}>
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 1080 }}><Pic src={f.image} /></div>
          <div style={{ position: 'absolute', left: 780, top: 0, bottom: 0, width: 300, background: 'linear-gradient(90deg, transparent, #08080b)' }} />
          <div style={{ position: 'absolute', left: 1080, top: 0, bottom: 0, right: 0, background: '#08080b' }} />
          <div style={{ position: 'absolute', left: 1000, right: 80, top: 0, bottom: 120, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 26 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <span style={{ fontSize: 26, fontWeight: 800, letterSpacing: 6, color: accent }}>{String(f.chapter).padStart(2, '0')} · {f.chapterTitle.toUpperCase()}</span>
            </div>
            <div style={{ fontFamily: ANTON, fontSize: fit(f.heading, 96, 78, 62), lineHeight: 1.05, color: '#fff' }}>{f.heading}</div>
            {f.basis && <span style={{ alignSelf: 'flex-start', fontSize: 24, fontWeight: 800, letterSpacing: 4, padding: '6px 16px', borderRadius: 8, color: f.basis === 'fact' ? '#000' : '#fff', background: f.basis === 'fact' ? accent : 'rgba(255,255,255,0.14)' }}>{f.basis === 'fact' ? 'FACT' : 'ANALYSIS'}</span>}
          </div>
          {footer}
        </div>
      );
    }
    // hook / question / outro: one big line over the picture
    const label = f.kind === 'question' ? 'YOUR TAKE — COMMENT BELOW' : f.kind === 'outro' ? 'SUBSCRIBE FOR MORE DEEP DIVES' : '';
    return (
      <div ref={ref} style={box}>
        <div style={{ position: 'absolute', inset: 0 }}><Pic src={f.image} filter="brightness(0.4)" /></div>
        <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0.25), rgba(0,0,0,0.85) 75%)' }} />
        <div style={{ position: 'absolute', left: 160, right: 160, top: 0, bottom: 100, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 34, textAlign: 'center' }}>
          {label && <div style={{ fontSize: 32, fontWeight: 800, letterSpacing: 8, color: accent }}>{label}</div>}
          <div style={{ fontSize: fit(f.heading, 72, 58, 46), fontWeight: 800, lineHeight: 1.25, color: '#fff' }}>{f.heading}</div>
          {f.kind === 'outro' && <div style={{ fontSize: 40, fontWeight: 800, color: '#000', background: accent, padding: '14px 40px', borderRadius: 999 }}>{handle}</div>}
        </div>
        {footer}
      </div>
    );
  },
);

/** The YouTube thumbnail, 1280×720: the character big, 2–4 huge words. */
export const Thumbnail = React.forwardRef<HTMLDivElement, { image: string | null; text: string; film: string; accent: string }>(
  function Thumbnail({ image, text, film, accent }, ref) {
    return (
      <div ref={ref} style={{ width: 1280, height: 720, position: 'relative', overflow: 'hidden', background: '#000', fontFamily: BODY }}>
        <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 820 }}><Pic src={image} filter="contrast(1.15) saturate(1.15)" /></div>
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, #000 0%, rgba(0,0,0,0.85) 38%, rgba(0,0,0,0) 70%)' }} />
        <div style={{ position: 'absolute', left: 56, top: 0, bottom: 0, width: 700, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 18 }}>
          <div style={{ fontFamily: ANTON, fontSize: text.length > 22 ? 104 : 132, lineHeight: 0.95, color: '#fff', textTransform: 'uppercase', textShadow: '0 6px 24px rgba(0,0,0,0.7)' }}>{text}</div>
          <div style={{ alignSelf: 'flex-start', fontSize: 34, fontWeight: 900, color: '#000', background: accent, padding: '6px 18px', borderRadius: 6, textTransform: 'uppercase' }}>{film}</div>
        </div>
      </div>
    );
  },
);
