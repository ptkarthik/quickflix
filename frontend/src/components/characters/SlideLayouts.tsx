'use client';
/* eslint-disable @next/next/no-img-element -- export-safe <img> via same-origin proxy */
import React from 'react';
import { proxied } from '@/lib/ott';
import { PostTheme, frameBackground, textureLayers, titleStyle } from '@/lib/themes';
import { CharDesign, CharSlide, imgUrl } from '@/lib/characters';
import type { SlideExtras } from './CharSlideView';

const W = 1080;
const H = 1350;
const TYPE = 'var(--font-typewriter), "Courier New", monospace';
const ANTON = 'var(--font-anton), Impact, sans-serif';

/** colours, type and picture treatment of a design — the templates follow the design you picked */
interface Look { bg: string; frame: string; ink: string; sub: string; accent: string; body: string; filter?: string; head: (size: number) => React.CSSProperties; paper: boolean }
function lookOf(design: CharDesign, theme: PostTheme): Look {
  if (design === 'noir') return {
    bg: '#0a0a0a', frame: '#0a0a0a', ink: '#f2f2f2', sub: '#cfcfcf', accent: theme.accent, body: theme.bodyFont, filter: 'grayscale(1) contrast(1.15) brightness(0.9)', paper: false,
    head: size => ({ fontFamily: ANTON, textTransform: 'uppercase', fontSize: size, lineHeight: 0.95, color: '#f2f2f2', letterSpacing: 1 }),
  };
  if (design === 'dossier') return {
    bg: '#e9dfc7', frame: '#e9dfc7', ink: '#2b2118', sub: '#3d3125', accent: '#b3261e', body: TYPE, filter: 'sepia(0.35) contrast(1.05)', paper: true,
    head: size => ({ fontFamily: TYPE, fontSize: size * 0.8, lineHeight: 1.05, color: '#2b2118' }),
  };
  return { bg: theme.bg[0], frame: frameBackground(theme), ink: theme.text, sub: theme.text, accent: theme.accent, body: theme.bodyFont, filter: theme.imageFilter, paper: false, head: size => titleStyle(theme, size) };
}

const headSize = (t: string, base: number) => (t.length > 40 ? base * 0.62 : t.length > 24 ? base * 0.78 : base);
const bodySize = (t: string, big: number) => (t.length > 600 ? big * 0.7 : t.length > 380 ? big * 0.8 : t.length > 220 ? big * 0.9 : big);

function Pic({ src, posY, filter, style }: { src: string | null | undefined; posY: number; filter?: string; style?: React.CSSProperties }) {
  const u = imgUrl(src || null, 'w1280');
  if (!u) return <div style={{ width: '100%', height: '100%', background: '#222', ...style }} />;
  return <img src={proxied(u)!} alt="" crossOrigin="anonymous" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `50% ${posY}%`, filter, ...style }} />;
}

function Kicker({ text, L, center }: { text: string; L: Look; center?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, justifyContent: center ? 'center' : 'flex-start' }}>
      <span style={{ width: 56, height: 6, background: L.accent }} />
      <span style={{ fontFamily: L.paper ? TYPE : L.body, fontSize: 27, fontWeight: 800, letterSpacing: L.paper ? 3 : 6, color: L.accent }}>{text}</span>
      {center && <span style={{ width: 56, height: 6, background: L.accent }} />}
    </div>
  );
}

/**
 * "Swipe →" on the cover of a carousel (not on a Reel — the Reel plays by itself), in the design's style.
 * Sits above the footer, bottom right.
 */
export function SwipeCue({ design, accent }: { design: CharDesign; accent: string }) {
  if (design === 'dossier') {
    return (
      <div style={{ position: 'absolute', right: 70, bottom: 104, transform: 'rotate(-4deg)', border: '5px solid #b3261e', color: '#b3261e', fontFamily: TYPE, fontSize: 34, padding: '6px 20px', letterSpacing: 4, background: 'rgba(233,223,199,0.85)' }}>
        SWIPE TO OPEN THE FILE →
      </div>
    );
  }
  return (
    <div style={{ position: 'absolute', right: 56, bottom: 100, display: 'flex', alignItems: 'center', gap: 14, background: accent, color: '#000', borderRadius: 999, padding: '14px 18px 14px 30px', fontFamily: design === 'noir' ? ANTON : 'inherit', boxShadow: '0 10px 30px rgba(0,0,0,0.45)' }}>
      <span style={{ fontSize: 30, fontWeight: 900, letterSpacing: 5 }}>SWIPE</span>
      <span style={{ display: 'flex', fontSize: 40, fontWeight: 900, lineHeight: 1 }}>
        <span style={{ opacity: 0.35 }}>›</span><span style={{ opacity: 0.65 }}>›</span><span>›</span>
      </span>
    </div>
  );
}

function Footer({ s, design, x, L, light }: { s: CharSlide; design: CharDesign; x: SlideExtras; L: Look; light?: boolean }) {
  const c = light ? 'rgba(255,255,255,0.85)' : L.ink;
  return (
    <>
    {s.id === 'cover' && x.swipe && <SwipeCue design={design} accent={L.accent} />}
    <div style={{ position: 'absolute', left: 56, right: 56, bottom: 40, display: 'flex', justifyContent: 'space-between', fontFamily: L.paper ? TYPE : L.body, fontSize: 25, fontWeight: 700, color: c, opacity: 0.9 }}>
      <span style={{ color: light ? '#fff' : L.accent }}>{x.handle}</span>
      <span>{s.credit || x.profile.film.title}</span>
    </div>
    </>
  );
}

const lines = (t: string) => t.split('\n').map(l => l.replace(/^\s*[•\-–]\s*/, '').trim()).filter(Boolean);

/** One slide drawn with its template (anything but 'standard', which the design itself draws). */
export const LayoutSlide = React.forwardRef<HTMLDivElement, { slide: CharSlide; design: CharDesign; theme: PostTheme; x: SlideExtras }>(
  function LayoutSlide({ slide: s, design, theme, x }, ref) {
    const L = lookOf(design, theme);
    const box: React.CSSProperties = { width: W, height: H, position: 'relative', overflow: 'hidden', background: L.frame };
    const tex = design === 'spotlight' ? textureLayers(theme).map((st, i) => <div key={i} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...st }} />) : null;
    const body = (size: number, extra?: React.CSSProperties) => s.body ? <div style={{ fontFamily: L.body, fontSize: bodySize(s.body, size), lineHeight: 1.38, color: L.sub, whiteSpace: 'pre-line', ...extra }}>{s.body}</div> : null;
    // "THE ARC · 01 / 05" → 01 (the first number); none → no big number
    const num = s.kicker.match(/\d{1,2}/)?.[0]?.padStart(2, '0') || '';
    /** room for "Swipe →" under the text on a carousel's cover */
    const lift = s.id === 'cover' && x.swipe ? 80 : 0;

    switch (s.layout) {
      case 'poster':
        return (
          <div ref={ref} style={box}>
            <div style={{ position: 'absolute', inset: 0 }}><Pic src={s.image} posY={s.posY} filter={L.filter} /></div>
            <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, rgba(0,0,0,0.05) 0%, rgba(0,0,0,0.1) 40%, ${L.paper ? 'rgba(233,223,199,0.97)' : 'rgba(0,0,0,0.93)'} 74%)` }} />
            <div style={{ position: 'absolute', left: 60, right: 60, bottom: lift + 120, display: 'flex', flexDirection: 'column', gap: 20 }}>
              <Kicker text={s.kicker} L={L} />
              {s.heading && <div style={{ ...L.head(headSize(s.heading, 150)), color: L.paper ? L.ink : '#fff' }}>{s.heading}</div>}
              {body(36, { color: L.paper ? L.ink : '#e6e6e6', maxWidth: 940 })}
            </div>
            {tex}<Footer s={s} design={design} x={x} L={L} light={!L.paper} />
          </div>
        );
      case 'split':
        return (
          <div ref={ref} style={{ ...box, display: 'flex' }}>
            <div style={{ width: 500, height: H, position: 'relative', flexShrink: 0 }}>
              <Pic src={s.image} posY={s.posY} filter={L.filter} />
              <div style={{ position: 'absolute', top: 0, right: 0, width: 10, height: H, background: L.accent }} />
            </div>
            <div style={{ flex: 1, padding: '0 54px 110px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 22 }}>
              <span style={{ fontFamily: L.paper ? TYPE : L.body, fontSize: 24, fontWeight: 800, letterSpacing: 5, color: L.accent }}>{s.kicker}</span>
              {s.heading && <div style={L.head(headSize(s.heading, 84))}>{s.heading}</div>}
              <span style={{ width: 80, height: 5, background: L.accent }} />
              {body(34)}
            </div>
            {tex}<Footer s={s} design={design} x={x} L={L} />
          </div>
        );
      case 'card':
        return (
          <div ref={ref} style={box}>
            <div style={{ position: 'absolute', inset: 0 }}><Pic src={s.image} posY={s.posY} filter={`${L.filter || ''} brightness(0.55)`} /></div>
            <div style={{ position: 'absolute', left: 90, right: 90, top: '50%', transform: 'translateY(-52%)', background: L.paper ? 'rgba(245,238,220,0.96)' : 'rgba(10,10,12,0.86)', border: `4px solid ${L.accent}`, borderRadius: L.paper ? 4 : 28, padding: '64px 60px', display: 'flex', flexDirection: 'column', gap: 22, alignItems: 'center', textAlign: 'center', boxShadow: '0 30px 80px rgba(0,0,0,0.5)' }}>
              {L.paper && <div style={{ position: 'absolute', top: -22, left: '42%', width: 150, height: 44, background: 'rgba(220,205,160,0.85)', transform: 'rotate(-3deg)' }} />}
              <span style={{ fontFamily: L.paper ? TYPE : L.body, fontSize: 25, fontWeight: 800, letterSpacing: 6, color: L.accent }}>{s.kicker}</span>
              {s.heading && <div style={{ ...L.head(headSize(s.heading, 88)), color: L.paper ? L.ink : '#fff' }}>{s.heading}</div>}
              {body(36, { color: L.paper ? L.ink : '#e6e6e6' })}
            </div>
            {tex}<Footer s={s} design={design} x={x} L={L} light={!L.paper} />
          </div>
        );
      case 'quote':
        return (
          <div ref={ref} style={box}>
            <div style={{ position: 'absolute', inset: 0, opacity: 0.28 }}><Pic src={s.image} posY={s.posY} filter={L.filter} /></div>
            <div style={{ position: 'absolute', inset: 0, background: L.paper ? 'rgba(233,223,199,0.55)' : 'linear-gradient(180deg, rgba(0,0,0,0.35), rgba(0,0,0,0.75))' }} />
            <div style={{ position: 'absolute', left: 80, right: 80, top: 110, bottom: 130, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 26 }}>
              <Kicker text={s.kicker} L={L} />
              <div style={{ fontFamily: 'Georgia, serif', fontSize: 260, lineHeight: 0.6, color: L.accent, height: 120 }}>“</div>
              {s.body && <div style={{ fontFamily: L.paper ? TYPE : L.body, fontSize: bodySize(s.body, 54), lineHeight: 1.28, fontWeight: 700, fontStyle: L.paper ? 'normal' : 'italic', color: L.paper ? L.ink : '#fff' }}>{s.body}</div>}
              {s.heading && <div style={{ fontFamily: L.paper ? TYPE : L.body, fontSize: 32, fontWeight: 800, letterSpacing: 3, color: L.accent, textTransform: 'uppercase' }}>— {s.heading}</div>}
            </div>
            {tex}<Footer s={s} design={design} x={x} L={L} light={!L.paper} />
          </div>
        );
      case 'chapter':
        return (
          <div ref={ref} style={box}>
            <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 760 }}><Pic src={s.image} posY={s.posY} filter={L.filter} /></div>
            <div style={{ position: 'absolute', left: 0, right: 0, top: 520, height: 240, background: `linear-gradient(180deg, transparent, ${L.bg})` }} />
            <div style={{ position: 'absolute', left: 0, right: 0, top: 760, bottom: 0, background: L.bg }} />
            <div style={{ position: 'absolute', left: 46, top: 560, fontFamily: ANTON, fontSize: 300, lineHeight: 1, color: L.accent, textShadow: '0 10px 40px rgba(0,0,0,0.45)' }}>{num}</div>
            <div style={{ position: 'absolute', left: 64, right: 64, top: 890, bottom: 110, display: 'flex', flexDirection: 'column', gap: 16 }}>
              <span style={{ fontFamily: L.paper ? TYPE : L.body, fontSize: 25, fontWeight: 800, letterSpacing: 6, color: L.accent }}>{s.kicker}</span>
              {s.heading && <div style={L.head(headSize(s.heading, 78))}>{s.heading}</div>}
              {body(33)}
            </div>
            {tex}<Footer s={s} design={design} x={x} L={L} />
          </div>
        );
      case 'turn': {
        const second = s.image2 || s.image;
        return (
          <div ref={ref} style={box}>
            <div style={{ position: 'absolute', left: 0, top: 0, width: W / 2 - 4, height: 700 }}><Pic src={s.image} posY={s.posY} filter={`${L.filter || ''} grayscale(0.85) brightness(0.8)`} /></div>
            <div style={{ position: 'absolute', right: 0, top: 0, width: W / 2 - 4, height: 700 }}><Pic src={second} posY={s.posY} filter={L.filter} /></div>
            <div style={{ position: 'absolute', left: W / 2 - 4, top: 0, width: 8, height: 700, background: L.accent }} />
            {(['BEFORE', 'AFTER'] as const).map((t, i) => (
              <span key={t} style={{ position: 'absolute', top: 40, [i ? 'right' : 'left']: 40, fontFamily: L.paper ? TYPE : L.body, fontSize: 24, fontWeight: 800, letterSpacing: 4, background: i ? L.accent : 'rgba(0,0,0,0.7)', color: i ? '#000' : '#fff', padding: '8px 16px', borderRadius: 6 }}>{t}</span>
            ))}
            <div style={{ position: 'absolute', left: W / 2 - 75, top: 625, width: 150, height: 150, borderRadius: 999, background: L.accent, color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 92, fontWeight: 900, boxShadow: '0 12px 40px rgba(0,0,0,0.5)', border: `8px solid ${L.bg}` }}>↻</div>
            <div style={{ position: 'absolute', left: 64, right: 64, top: 810, bottom: 110, display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center', textAlign: 'center' }}>
              <span style={{ fontFamily: L.paper ? TYPE : L.body, fontSize: 25, fontWeight: 800, letterSpacing: 6, color: L.accent }}>{s.kicker}</span>
              {s.heading && <div style={L.head(headSize(s.heading, 80))}>{s.heading}</div>}
              {body(33)}
            </div>
            {tex}<Footer s={s} design={design} x={x} L={L} />
          </div>
        );
      }
      case 'crown':
        return (
          <div ref={ref} style={box}>
            <div style={{ position: 'absolute', inset: 0 }}><Pic src={s.image} posY={s.posY} filter={L.filter} /></div>
            <div style={{ position: 'absolute', inset: 0, background: L.paper ? 'radial-gradient(ellipse at 50% 60%, rgba(233,223,199,0.75), rgba(233,223,199,0.97) 70%)' : 'radial-gradient(ellipse at 50% 35%, rgba(0,0,0,0.15), rgba(0,0,0,0.92) 72%)' }} />
            <div style={{ position: 'absolute', left: 70, right: 70, top: 620 - lift, bottom: lift + 120, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 20 }}>
              <div style={{ fontSize: 120, lineHeight: 1, color: L.accent, textShadow: `0 0 40px ${L.accent}66` }}>♛</div>
              <Kicker text={s.kicker} L={L} center />
              {s.heading && <div style={{ ...L.head(headSize(s.heading, 112)), color: L.paper ? L.ink : '#fff', letterSpacing: 2 }}>{s.heading}</div>}
              {body(35, { color: L.paper ? L.ink : '#e8e8e8', maxWidth: 900 })}
            </div>
            {tex}<Footer s={s} design={design} x={x} L={L} light={!L.paper} />
          </div>
        );
      case 'list': {
        const items = lines(s.body).slice(0, 6);
        const len = items.join(' ').length;
        const size = len > 520 ? 29 : len > 360 ? 32 : items.length <= 3 && len < 260 ? 42 : 36;
        return (
          <div ref={ref} style={box}>
            <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 330, opacity: 0.55 }}><Pic src={s.image} posY={s.posY} filter={L.filter} /></div>
            <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 330, background: `linear-gradient(180deg, transparent 20%, ${L.bg})` }} />
            <div style={{ position: 'absolute', left: 64, right: 64, top: 170, bottom: 110, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <span style={{ fontFamily: L.paper ? TYPE : L.body, fontSize: 25, fontWeight: 800, letterSpacing: 6, color: L.accent }}>{s.kicker}</span>
              {s.heading && <div style={L.head(headSize(s.heading, 84))}>{s.heading}</div>}
              <div style={{ display: 'flex', flexDirection: 'column', marginTop: 20 }}>
                {items.map((t, i) => (
                  <div key={i} style={{ display: 'flex', gap: 26, alignItems: 'flex-start', padding: '20px 0', borderTop: `2px solid ${L.paper ? 'rgba(43,33,24,0.2)' : 'rgba(255,255,255,0.12)'}` }}>
                    <span style={{ fontFamily: ANTON, fontSize: 56, lineHeight: 1, color: L.accent, minWidth: 74 }}>{String(i + 1).padStart(2, '0')}</span>
                    <span style={{ fontFamily: L.body, fontSize: size, lineHeight: 1.32, color: L.sub }}>{t}</span>
                  </div>
                ))}
              </div>
            </div>
            {tex}<Footer s={s} design={design} x={x} L={L} />
          </div>
        );
      }
      default:
        return null;
    }
  },
);
