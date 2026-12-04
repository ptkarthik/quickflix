'use client';
/* eslint-disable @next/next/no-img-element -- export-safe <img> (pictures come in already proxied) */
/**
 * The cover engine — shared by every functionality, knows nothing about any of them.
 *  · a cover = a COMPOSITION (where the picture, headline and badge go) × a MOTIF (the functionality's own props:
 *    a ticket, an episode grid, a case file…) × a LOOK (colours, fonts, texture from the theme library)
 *  · each functionality (src/covers/domains/*) brings its motifs, looks, hook lines and stickers; the catalog
 *    combines them into ~100 covers that belong to that functionality only.
 */
import React from 'react';
import { PostTheme, frameBackground, presetById, textureLayers, titleStyle } from '@/lib/themes';

export const CW = 1080;
export const CH = 1350;

export type CoverDomain = 'ott-movie' | 'ott-series' | 'cinema' | 'world-movie' | 'world-series' | 'character' | 'news' | 'onthisday';

/** what a cover says — only facts the post already has (the engine never invents any) */
export interface CoverContent {
  kicker?: string;
  headline: string;
  /** the film / series / person the post is about (for hook lines) */
  title?: string | null;
  sub?: string;
  /** displayable picture URLs (already proxied), the main one first */
  images: string[];
  count?: number;
  platform?: string | null;
  /** e.g. "Fri 5 Dec" */
  date?: string | null;
  /** day number / month for calendar-style motifs */
  day?: string | null;
  month?: string | null;
  season?: number | null;
  episodes?: number | null;
  language?: string | null;
  rating?: string | null;
  /** a person / character name */
  name?: string | null;
  role?: string | null;
  outlet?: string | null;
  years?: number | null;
  handle: string;
  swipe?: boolean;
  /** sticker texts the user switched on (from the functionality's sticker list) */
  stickers?: string[];
}

/** the look of a cover: a theme, flattened for drawing */
export interface Look { t: PostTheme; bg0: string; bg1: string; accent: string; text: string; body: string; title: (size: number) => React.CSSProperties }
export const lookOf = (t: PostTheme): Look => ({ t, bg0: t.bg[0], bg1: t.bg[1], accent: t.accent, text: t.text, body: t.bodyFont, title: size => titleStyle(t, size) });
/** the first of these theme ids that exist (library ids look like "lib:noir:stencil") */
export const looksFrom = (ids: string[], n = 5): PostTheme[] => ids.map(id => presetById(id)).filter((t): t is PostTheme => !!t).slice(0, n);

/** a functionality's prop: what it adds to a cover */
export interface Motif {
  id: string;
  name: string;
  /** decorates the main picture (a TV bezel, a polaroid, a mugshot board…) */
  wrap?: (img: React.ReactNode, c: CoverContent, L: Look) => React.ReactNode;
  /** a corner badge / stamp */
  badge?: (c: CoverContent, L: Look) => React.ReactNode;
  /** behind everything (a pattern, a big glyph) */
  backdrop?: (c: CoverContent, L: Look) => React.ReactNode;
  /** a strip across the cover (a ticker, a film strip, an episode row) */
  band?: (c: CoverContent, L: Look) => React.ReactNode;
}

export interface CoverSpec { id: string; domain: CoverDomain; name: string; composition: string; motif: string; look: string }

// ───────────────────────── small pieces ─────────────────────────

export const abs = (s: React.CSSProperties): React.CSSProperties => ({ position: 'absolute', ...s });
export function Pic({ src, style, filter }: { src?: string; style?: React.CSSProperties; filter?: string }) {
  if (!src) return <div style={{ width: '100%', height: '100%', background: 'linear-gradient(135deg,#2a2a33,#0c0c10)', ...style }} />;
  return <img src={src} alt="" crossOrigin="anonymous" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 30%', filter, ...style }} />;
}
const headSize = (t: string, base: number) => (t.length > 46 ? base * 0.58 : t.length > 32 ? base * 0.7 : t.length > 20 ? base * 0.85 : base);
export function Headline({ c, L, base = 118, style }: { c: CoverContent; L: Look; base?: number; style?: React.CSSProperties }) {
  return <div style={{ ...L.title(headSize(c.headline, base)), lineHeight: 1.02, ...style }}>{c.headline}</div>;
}
export function Kicker({ c, L, style }: { c: CoverContent; L: Look; style?: React.CSSProperties }) {
  return c.kicker ? <div style={{ fontFamily: L.body, fontSize: 28, fontWeight: 800, letterSpacing: 7, color: L.accent, textTransform: 'uppercase', ...style }}>{c.kicker}</div> : null;
}
export function Sub({ c, L, style }: { c: CoverContent; L: Look; style?: React.CSSProperties }) {
  return c.sub ? <div style={{ fontFamily: L.body, fontSize: c.sub.length > 60 ? 30 : 36, fontWeight: 600, color: L.text, opacity: 0.88, lineHeight: 1.3, ...style }}>{c.sub}</div> : null;
}
export function Swipe({ c, L, style }: { c: CoverContent; L: Look; style?: React.CSSProperties }) {
  if (!c.swipe) return null;
  return <div style={{ display: 'inline-flex', alignItems: 'center', gap: 12, fontFamily: L.body, fontSize: 28, fontWeight: 900, letterSpacing: 4, color: '#000', background: L.accent, padding: '12px 22px 12px 28px', borderRadius: 999, ...style }}>SWIPE <span style={{ fontSize: 34 }}>›››</span></div>;
}
/** the stickers the user switched on — a stack in the top-right corner */
function Stickers({ c, L, top = 44 }: { c: CoverContent; L: Look; top?: number }) {
  if (!c.stickers?.length) return null;
  return (
    <div style={abs({ top, right: 44, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 12, zIndex: 5 })}>
      {c.stickers.slice(0, 3).map((s, i) => (
        <span key={s} style={{ fontFamily: L.body, fontSize: 26, fontWeight: 900, letterSpacing: 3, padding: '10px 18px', borderRadius: 10, transform: `rotate(${i % 2 ? 3 : -3}deg)`, background: i === 0 ? L.accent : '#fff', color: '#000', boxShadow: '0 8px 24px rgba(0,0,0,0.45)' }}>{s}</span>
      ))}
    </div>
  );
}
function Footer({ c, L, light }: { c: CoverContent; L: Look; light?: boolean }) {
  return <div style={abs({ left: 56, right: 56, bottom: 36, display: 'flex', justifyContent: 'space-between', fontFamily: L.body, fontSize: 25, fontWeight: 800, color: light ? '#fff' : L.text, opacity: 0.85, zIndex: 4 })}><span style={{ color: L.accent }}>{c.handle}</span></div>;
}

// ───────────────────────── compositions (shared by every functionality) ─────────────────────────

type Draw = (c: CoverContent, L: Look, m: Motif) => React.ReactNode;
const img = (c: CoverContent, L: Look, m: Motif, i = 0, filter?: string) => {
  const p = <Pic src={c.images[i % Math.max(1, c.images.length)]} filter={filter ?? L.t.imageFilter} />;
  return m.wrap ? m.wrap(p, c, L) : p;
};
const textCol = (c: CoverContent, L: Look, base = 112, align: 'left' | 'center' = 'left') => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 18, alignItems: align === 'center' ? 'center' : 'flex-start', textAlign: align }}>
    <Kicker c={c} L={L} /><Headline c={c} L={L} base={base} /><Sub c={c} L={L} /><Swipe c={c} L={L} />
  </div>
);

export const COMPOSITIONS: Array<{ id: string; name: string; draw: Draw }> = [
  { id: 'hero', name: 'Full picture', draw: (c, L, m) => (<>
    <div style={abs({ inset: 0 })}>{img(c, L, m)}</div>
    <div style={abs({ inset: 0, background: `linear-gradient(180deg, rgba(0,0,0,0.05) 22%, ${L.bg1}d9 52%, ${L.bg1}f7 68%)` })} />
    <div style={abs({ left: 60, right: 60, bottom: 110 })}>{textCol(c, L, 124)}</div>
  </>) },
  { id: 'split', name: 'Split', draw: (c, L, m) => (<>
    <div style={abs({ left: 0, top: 0, bottom: 0, width: 600, overflow: 'hidden' })}>{img(c, L, m)}</div>
    <div style={abs({ left: 600, top: 0, bottom: 0, width: 10, background: L.accent })} />
    <div style={abs({ left: 650, right: 50, top: 0, bottom: 120, display: 'flex', alignItems: 'center' })}>{textCol(c, L, 84)}</div>
  </>) },
  { id: 'collage', name: 'Collage', draw: (c, L, m) => (<>
    <div style={abs({ left: 0, right: 0, top: 0, height: 760, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 })}>
      {[0, 1, 2].map(i => <div key={i} style={{ overflow: 'hidden', position: 'relative' }}>{i === 1 ? img(c, L, m, 0) : <Pic src={c.images[(i === 0 ? 1 : 2) % Math.max(1, c.images.length)]} filter={L.t.imageFilter} />}</div>)}
    </div>
    <div style={abs({ left: 0, right: 0, top: 560, height: 220, background: `linear-gradient(180deg, transparent, ${L.bg1})` })} />
    <div style={abs({ left: 60, right: 60, top: 800 })}>{textCol(c, L, 104)}</div>
  </>) },
  { id: 'tilt', name: 'Tilted card', draw: (c, L, m) => (<>
    <div style={abs({ left: 150, top: 110, width: 780, height: 700, transform: 'rotate(-4deg)', border: '14px solid #fff', boxShadow: '0 30px 70px rgba(0,0,0,0.55)', overflow: 'hidden', background: '#fff' })}>{img(c, L, m)}</div>
    <div style={abs({ left: 60, right: 60, top: 870 })}>{textCol(c, L, 104, 'center')}</div>
  </>) },
  { id: 'circle', name: 'Spotlight circle', draw: (c, L, m) => (<>
    <div style={abs({ left: 190, top: 90, width: 700, height: 700, borderRadius: 999, overflow: 'hidden', border: `12px solid ${L.accent}`, boxShadow: `0 0 90px ${L.accent}66` })}>{img(c, L, m)}</div>
    <div style={abs({ left: 60, right: 60, top: 850 })}>{textCol(c, L, 104, 'center')}</div>
  </>) },
  { id: 'type', name: 'Big type', draw: (c, L, m) => (<>
    <div style={abs({ right: 60, top: 70, width: 330, height: 430, overflow: 'hidden', borderRadius: 20, transform: 'rotate(3deg)' })}>{img(c, L, m)}</div>
    <div style={abs({ left: 60, right: 60, bottom: 130 })}><div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}><Kicker c={c} L={L} /><Headline c={c} L={L} base={160} /><Sub c={c} L={L} /><Swipe c={c} L={L} /></div></div>
  </>) },
  { id: 'magazine', name: 'Magazine', draw: (c, L, m) => (<>
    <div style={abs({ inset: 0 })}>{img(c, L, m)}</div>
    <div style={abs({ inset: 0, background: 'linear-gradient(180deg, rgba(0,0,0,0.6) 0%, rgba(0,0,0,0) 28%, rgba(0,0,0,0.15) 42%, rgba(0,0,0,0.88) 62%, rgba(0,0,0,0.95) 100%)' })} />
    {/* the masthead: the whole kicker, sized to fit one line; below a motif's top band when there is one */}
    {c.kicker && (() => { const mast = c.kicker!; return <div style={abs({ left: 50, right: 50, top: m.band || m.badge ? 260 : 50, ...L.title(Math.min(140, Math.floor(1300 / Math.max(6, mast.length)))), color: '#fff', textAlign: 'center', letterSpacing: 4, whiteSpace: 'nowrap', overflow: 'hidden' })}>{mast}</div>; })()}
    <div style={abs({ left: 60, right: 60, bottom: 110 })}><div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}><Headline c={c} L={L} base={108} style={{ color: '#fff' }} /><Sub c={c} L={L} style={{ color: '#eee' }} /><Swipe c={c} L={L} /></div></div>
  </>) },
  { id: 'inset', name: 'Inset frame', draw: (c, L, m) => (<>
    <div style={abs({ inset: 0, background: L.accent })} />
    <div style={abs({ left: 60, right: 60, top: 60, height: 820, overflow: 'hidden', background: '#000' })}>{img(c, L, m)}</div>
    <div style={abs({ left: 60, right: 60, top: 910, color: '#000' })}><div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}><Headline c={c} L={L} base={100} style={{ color: '#0b0b0b' }} />{c.sub && <div style={{ fontFamily: L.body, fontSize: 32, fontWeight: 700, color: '#111' }}>{c.sub}</div>}</div></div>
  </>) },
  { id: 'diagonal', name: 'Diagonal', draw: (c, L, m) => (<>
    <div style={abs({ inset: 0, clipPath: 'polygon(0 0, 100% 0, 100% 52%, 0 74%)', overflow: 'hidden' })}>{img(c, L, m)}</div>
    <div style={abs({ left: 0, right: 0, top: 0, bottom: 0, clipPath: 'polygon(0 74%, 100% 52%, 100% 54%, 0 76%)', background: L.accent })} />
    <div style={abs({ left: 60, right: 60, bottom: 120 })}>{textCol(c, L, 110)}</div>
  </>) },
  { id: 'grid', name: 'Grid', draw: (c, L, m) => (<>
    <div style={abs({ inset: 0, display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr', gap: 6 })}>
      {[0, 1, 2, 3].map(i => <div key={i} style={{ overflow: 'hidden', position: 'relative' }}>{i === 0 ? img(c, L, m, 0) : <Pic src={c.images[i % Math.max(1, c.images.length)]} filter={L.t.imageFilter} />}</div>)}
    </div>
    <div style={abs({ left: 0, right: 0, top: 470, height: 420, background: `${L.bg1}ee`, display: 'flex', alignItems: 'center', padding: '0 60px' })}>{textCol(c, L, 100)}</div>
  </>) },
];

// ───────────────────────── the cover ─────────────────────────

export interface Domain {
  id: CoverDomain;
  label: string;
  motifs: Motif[];
  looks: PostTheme[];
  /** ready-to-use headlines from the post's own data */
  hooks: (c: CoverContent) => string[];
  /** stickers this post can carry — each only when its fact is in the content */
  stickers: (c: CoverContent) => string[];
  /** last-slide / caption prompts that earn saves & shares */
  ctas: string[];
}

/** One cover, 1080×1350. */
export const CoverArt = React.forwardRef<HTMLDivElement, { spec: CoverSpec; domain: Domain; c: CoverContent }>(function CoverArt({ spec, domain, c }, ref) {
  const comp = COMPOSITIONS.find(x => x.id === spec.composition) || COMPOSITIONS[0];
  const m = domain.motifs.find(x => x.id === spec.motif) || domain.motifs[0];
  const t = domain.looks.find(x => x.id === spec.look) || domain.looks[0];
  const L = lookOf(t);
  return (
    <div ref={ref} style={{ width: CW, height: CH, position: 'relative', overflow: 'hidden', background: frameBackground(t), color: L.text }}>
      {m.backdrop && m.backdrop(c, L)}
      {comp.draw(c, L, m)}
      {m.band && m.band(c, L)}
      {m.badge && <div style={abs({ top: 44, left: 44, zIndex: 5 })}>{m.badge(c, L)}</div>}
      <Stickers c={c} L={L} top={m.band ? 250 : 44} />
      {textureLayers(t).map((s, i) => <div key={i} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...s }} />)}
      <Footer c={c} L={L} light={['hero', 'magazine'].includes(comp.id)} />
    </div>
  );
});

/**
 * ~100 covers for a functionality: every composition × motif × look, interleaved so neighbours differ
 * (no two in a row share a composition, a motif or a look where it can be helped).
 */
export function catalog(d: Domain, max = 100): CoverSpec[] {
  const all: CoverSpec[] = [];
  const C = COMPOSITIONS.length, M = d.motifs.length, K = Math.max(1, d.looks.length);
  const seen = new Set<string>();
  for (let i = 0; all.length < max && i < C * M * K * 3; i++) {
    const comp = COMPOSITIONS[i % C], motif = d.motifs[(i + Math.floor(i / C)) % M], look = d.looks[(i + Math.floor(i / C) + Math.floor(i / (C * M))) % K] || d.looks[0];
    const key = `${comp.id}.${motif.id}.${look.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    all.push({ id: `${d.id}:${key}`, domain: d.id, name: `${motif.name} · ${comp.name} · ${look.name.split(' · ')[0]}`, composition: comp.id, motif: motif.id, look: look.id });
  }
  // a second pass over the remaining combinations if the interleave left gaps
  for (const comp of COMPOSITIONS) for (const motif of d.motifs) for (const look of d.looks) {
    if (all.length >= max) break;
    const key = `${comp.id}.${motif.id}.${look.id}`;
    if (!seen.has(key)) { seen.add(key); all.push({ id: `${d.id}:${key}`, domain: d.id, name: `${motif.name} · ${comp.name} · ${look.name.split(' · ')[0]}`, composition: comp.id, motif: motif.id, look: look.id }); }
  }
  return all.slice(0, max);
}
