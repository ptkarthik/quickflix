'use client';
/* eslint-disable @next/next/no-img-element -- slides are rasterised by html-to-image; next/image would break export */
import React, { CSSProperties, ReactNode, useLayoutEffect, useRef } from 'react';
import { PostTheme, titleStyle } from '@/lib/themes';

/**
 * Cover & end-slide designs. Every design works with any theme (colours / fonts come from the theme),
 * any heading length and any number of titles.
 *  - hidden  — the cover never shows the films (curiosity: people swipe to find out)
 *  - tease   — the films are there but blurred / cropped / locked, so nobody can tell which
 *  - show    — the films are on the cover (best for Reels)
 */
export type CoverReveal = 'hidden' | 'tease' | 'show';

export const BACKDROPS = [
  { id: 'glow', name: 'Glow' },
  { id: 'rays', name: 'Rays' },
  { id: 'grid', name: 'Grid' },
  { id: 'stripes', name: 'Stripes' },
  { id: 'dots', name: 'Dots' },
] as const;
export type BackdropId = (typeof BACKDROPS)[number]['id'];

export function Backdrop({ id, t }: { id: string; t: PostTheme }) {
  const a = t.accent;
  const s: CSSProperties =
    id === 'rays' ? { background: `repeating-conic-gradient(from 0deg at 50% 36%, ${a}17 0deg 6deg, transparent 6deg 18deg)` }
    : id === 'grid' ? { backgroundImage: `linear-gradient(${a}22 2px, transparent 2px), linear-gradient(90deg, ${a}22 2px, transparent 2px)`, backgroundSize: '90px 90px' }
    : id === 'stripes' ? { background: `repeating-linear-gradient(135deg, ${a}14 0 28px, transparent 28px 70px)` }
    : id === 'dots' ? { backgroundImage: `radial-gradient(${a}40 3px, transparent 3.5px)`, backgroundSize: '44px 44px' }
    : { background: `radial-gradient(circle at 50% 30%, ${a}38, transparent 62%)` };
  return <div style={{ position: 'absolute', inset: 0, ...s }} />;
}

// ───────────── shared bits ─────────────

export interface CoverArgs {
  kicker: string;
  heading: string;
  subheading: string;
  /** poster URLs of the titles inside (may be empty) */
  posters: string[];
  total: number;
  handle: string;
  t: PostTheme;
  /** carousel: "Swipe for all N →"; Reels: off */
  swipe: boolean;
}
export interface OutroArgs {
  line: string;
  /** a second, varied line (from the ending wording bank) */
  sub: string;
  handle: string;
  t: PostTheme;
}

const fit = (text: string, base: number, chars: number) => Math.round(base * Math.min(1, Math.sqrt(chars / Math.max(1, text.length))));
const abs = (s: CSSProperties): CSSProperties => ({ position: 'absolute', ...s });

/**
 * One line that always fits: the drawn text is measured and made smaller until it is `max` px wide at most. Counting letters
 * (fit) isn't enough for a handle — it has no spaces to break at, and some theme fonts are twice as wide as others.
 */
function OneLine({ max, size, style, children }: { max: number; size: number; style?: CSSProperties; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      let s = size;
      el.style.fontSize = `${s}px`;
      // letter spacing doesn't shrink with the font, so it can take a few rounds
      for (let k = 0; k < 6 && el.offsetWidth > max; k++) { s = Math.max(8, Math.floor(s * Math.min(0.98, max / el.offsetWidth))); el.style.fontSize = `${s}px`; }
    };
    measure();
    // the theme's font may arrive after the first drawing
    document.fonts?.addEventListener?.('loadingdone', measure);
    return () => document.fonts?.removeEventListener?.('loadingdone', measure);
  });
  return <span ref={ref} style={{ ...style, display: 'inline-block', whiteSpace: 'nowrap', fontSize: size }}>{children}</span>;
}
const INK = 'rgba(255,255,255,0.86)';
const SOFT = 'rgba(255,255,255,0.6)';
const plainText: CSSProperties = { textShadow: 'none', WebkitTextStroke: 0 };
const num = (a: CoverArgs) => (a.total > 0 ? String(a.total) : '?');
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);

function Kick({ a, style }: { a: CoverArgs; style?: CSSProperties }) {
  if (!a.kicker) return null;
  return <div style={{ display: 'inline-block', background: a.t.accent, color: '#000', fontWeight: 900, fontSize: 30, padding: '9px 20px', borderRadius: 8, letterSpacing: 2, textTransform: 'uppercase', fontFamily: a.t.bodyFont, ...style }}>{a.kicker}</div>;
}
function Head({ a, base = 120, chars = 24, upper = true, style }: { a: CoverArgs; base?: number; chars?: number; upper?: boolean; style?: CSSProperties }) {
  return <div style={{ ...titleStyle(a.t, fit(a.heading, base, chars)), lineHeight: 0.98, ...(upper ? { textTransform: 'uppercase' } : {}), ...style }}>{a.heading}</div>;
}
function Sub({ a, size = 42, style }: { a: CoverArgs; size?: number; style?: CSSProperties }) {
  if (!a.subheading) return null;
  return <div style={{ fontSize: fit(a.subheading, size, 40), fontWeight: 600, color: INK, fontFamily: a.t.bodyFont, lineHeight: 1.2, ...style }}>{a.subheading}</div>;
}
function Swipe({ a, style, text }: { a: CoverArgs; style?: CSSProperties; text?: string }) {
  if (!a.swipe) return null;
  return <div style={{ fontSize: 30, fontWeight: 700, color: a.t.accent, fontFamily: a.t.bodyFont, ...style }}>{text || `Swipe for all ${a.total} →`}</div>;
}
/** Kicker + heading + sub + swipe, stacked. */
function Block({ a, base = 112, gap = 24, align = 'left', style }: { a: CoverArgs; base?: number; gap?: number; align?: 'left' | 'center'; style?: CSSProperties }) {
  return (
    <div style={{ textAlign: align, display: 'flex', flexDirection: 'column', alignItems: align === 'center' ? 'center' : 'flex-start', gap, ...style }}>
      <Kick a={a} />
      <Head a={a} base={base} />
      <Sub a={a} />
      <Swipe a={a} />
    </div>
  );
}
function Img({ src, blur = 0, style }: { src?: string; blur?: number; style?: CSSProperties }) {
  if (!src) return <div style={{ background: 'linear-gradient(135deg,#333,#111)', ...style }} />;
  return <img src={src} alt="" style={{ objectFit: 'cover', filter: blur ? `blur(${blur}px) saturate(1.2)` : undefined, ...style }} />;
}
const pick = (a: CoverArgs, i: number) => (a.posters.length ? a.posters[i % a.posters.length] : undefined);
const fade = (t: PostTheme, from = 40, to = 78) => `linear-gradient(180deg, ${t.bg[1]}00 ${from}%, ${t.bg[1]} ${to}%)`;

// ───────────── covers ─────────────

export interface CoverDesign { id: string; name: string; reveal: CoverReveal; render: (a: CoverArgs) => ReactNode }

export const COVER_DESIGNS: CoverDesign[] = [
  // ── hidden: no films on the cover ──
  {
    id: 'number', name: 'Giant number', reveal: 'hidden',
    render: a => (<>
      <div style={abs({ top: 40, left: 40, ...titleStyle(a.t, 600), ...plainText, lineHeight: 1, color: 'transparent', WebkitTextStroke: `6px ${a.t.accent}` })}>{num(a)}</div>
      <Block a={a} style={abs({ left: 64, right: 64, bottom: 150 })} />
    </>),
  },
  {
    id: 'question', name: 'Question mark', reveal: 'hidden',
    render: a => (<>
      <div style={abs({ top: 10, right: 60, ...titleStyle(a.t, 720), ...plainText, color: a.t.accent, opacity: 0.9, transform: 'rotate(10deg)', lineHeight: 1 })}>?</div>
      <div style={abs({ left: 64, right: 64, bottom: 150, display: 'flex', flexDirection: 'column', gap: 22 })}>
        <Kick a={a} />
        <Head a={a} base={112} />
        <Sub a={a} />
        <div style={{ fontSize: 34, fontWeight: 700, color: SOFT, fontFamily: a.t.bodyFont }}>How many have you seen?</div>
        <Swipe a={a} />
      </div>
    </>),
  },
  {
    id: 'ticket', name: 'Admit one', reveal: 'hidden',
    render: a => (<>
      <div style={abs({ left: 70, right: 70, top: 250, height: 640, background: a.t.accent, borderRadius: 28, color: '#000', display: 'flex' })}>
        <div style={abs({ left: -40, top: 280, width: 80, height: 80, borderRadius: 99, background: a.t.bg[1] })} />
        <div style={abs({ right: -40, top: 280, width: 80, height: 80, borderRadius: 99, background: a.t.bg[1] })} />
        <div style={{ flex: 1, padding: '60px 50px', display: 'flex', flexDirection: 'column', gap: 24, justifyContent: 'center' }}>
          <div style={{ fontSize: 30, fontWeight: 900, letterSpacing: 8, fontFamily: a.t.bodyFont }}>ADMIT ONE · {a.kicker || 'MOVIE NIGHT'}</div>
          <Head a={a} base={96} chars={20} style={{ ...plainText, color: '#000' }} />
          {a.subheading && <div style={{ fontSize: fit(a.subheading, 38, 34), fontWeight: 700, fontFamily: a.t.bodyFont }}>{a.subheading}</div>}
        </div>
        <div style={{ width: 170, borderLeft: '6px dashed rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ transform: 'rotate(-90deg)', whiteSpace: 'nowrap', fontSize: 44, fontWeight: 900, fontFamily: a.t.bodyFont }}>No. 00{num(a)}</div>
        </div>
      </div>
      <Swipe a={a} style={abs({ left: 0, right: 0, top: 950, textAlign: 'center' })} />
    </>),
  },
  {
    id: 'clapper', name: 'Clapperboard', reveal: 'hidden',
    render: a => (<>
      <div style={abs({ left: 90, right: 90, top: 150, height: 110, transform: 'rotate(-7deg)', transformOrigin: 'left bottom', borderRadius: 10, background: 'repeating-linear-gradient(120deg, #111 0 70px, #f4f4f4 70px 140px)', border: '6px solid #f4f4f4' })} />
      <div style={abs({ left: 90, right: 90, top: 270, height: 780, background: '#121212', border: '6px solid #f4f4f4', borderRadius: 14, padding: 50, display: 'flex', flexDirection: 'column', gap: 26 })}>
        <div style={{ fontSize: 28, letterSpacing: 6, color: SOFT, fontFamily: a.t.bodyFont }}>PRODUCTION</div>
        <Head a={a} base={100} chars={22} style={{ color: '#fff' }} />
        <Sub a={a} size={38} />
        <div style={{ marginTop: 'auto', display: 'flex', borderTop: '4px solid #f4f4f4', fontFamily: a.t.bodyFont }}>
          {[['SCENE', num(a)], ['TAKE', '1'], ['BY', a.handle]].map(([k, v], i) => (
            <div key={k} style={{ flex: i === 2 ? 2 : 1, padding: '18px 12px 0', borderLeft: i ? '4px solid #f4f4f4' : 'none' }}>
              <div style={{ fontSize: 22, letterSpacing: 4, color: SOFT }}>{k}</div>
              <div style={{ fontSize: i === 2 ? 34 : 64, fontWeight: 900, color: a.t.accent, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{v}</div>
            </div>
          ))}
        </div>
      </div>
      <Swipe a={a} style={abs({ left: 0, right: 0, top: 1100, textAlign: 'center' })} />
    </>),
  },
  {
    id: 'marquee', name: 'Cinema marquee', reveal: 'hidden',
    render: a => (<>
      <div style={abs({ left: 70, right: 70, top: 200, height: 760, border: `16px dotted ${a.t.accent}`, borderRadius: 30, boxShadow: `0 0 60px ${a.t.accent}66, inset 0 0 60px ${a.t.accent}44`, background: 'rgba(0,0,0,0.45)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 30, padding: 60, textAlign: 'center' })}>
        <div style={{ fontSize: 40, fontWeight: 900, letterSpacing: 12, color: a.t.accent, fontFamily: a.t.bodyFont }}>NOW SHOWING</div>
        <Head a={a} base={104} chars={20} />
        <Sub a={a} size={38} />
      </div>
      <Swipe a={a} style={abs({ left: 0, right: 0, top: 1030, textAlign: 'center' })} />
    </>),
  },
  {
    id: 'classified', name: 'Classified', reveal: 'hidden',
    render: a => {
      const n = Math.min(Math.max(a.total, 3), 6);
      return (<>
        <div style={abs({ top: 90, right: 70, padding: '10px 30px', border: `8px solid ${a.t.accent}`, color: a.t.accent, fontSize: 92, fontWeight: 900, letterSpacing: 6, transform: 'rotate(-10deg)', fontFamily: a.t.bodyFont, opacity: 0.92 })}>CLASSIFIED</div>
        <div style={abs({ left: 64, right: 64, top: 300, display: 'flex', flexDirection: 'column', gap: 22 })}>
          <Kick a={a} />
          <Head a={a} base={96} />
          <Sub a={a} size={36} />
        </div>
        <div style={abs({ left: 64, right: 64, bottom: 140, display: 'flex', flexDirection: 'column', gap: 18 })}>
          {Array.from({ length: n }).map((_, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
              <div style={{ width: 54, fontSize: 36, fontWeight: 900, color: a.t.accent, fontFamily: a.t.bodyFont }}>{i + 1}.</div>
              <div style={{ height: 38, width: `${[78, 62, 88, 54, 70, 82][i]}%`, background: '#050505', border: '2px solid rgba(255,255,255,0.15)' }} />
            </div>
          ))}
          <Swipe a={a} text={`Swipe to declassify all ${a.total} →`} style={{ marginTop: 8 }} />
        </div>
      </>);
    },
  },
  {
    id: 'leader', name: 'Film countdown', reveal: 'hidden',
    render: a => (<>
      <div style={abs({ left: 240, top: 110, width: 600, height: 600, borderRadius: 999, border: '8px solid rgba(255,255,255,0.5)' })} />
      <div style={abs({ left: 290, top: 160, width: 500, height: 500, borderRadius: 999, border: `5px solid ${a.t.accent}`, background: `conic-gradient(${a.t.accent}55 0 110deg, transparent 110deg)` })} />
      <div style={abs({ left: 120, right: 120, top: 408, height: 4, background: 'rgba(255,255,255,0.45)' })} />
      <div style={abs({ left: 538, top: 60, bottom: 590, width: 4, background: 'rgba(255,255,255,0.45)' })} />
      <div style={abs({ left: 240, top: 110, width: 600, height: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', ...titleStyle(a.t, 330), ...plainText, color: '#fff' })}>{num(a)}</div>
      <Block a={a} base={96} align="center" gap={20} style={abs({ left: 64, right: 64, top: 760 })} />
    </>),
  },
  {
    id: 'magazine', name: 'Magazine', reveal: 'hidden',
    render: a => (<>
      <div style={abs({ left: 50, right: 50, top: 50 })}><OneLine max={980} size={fit(a.handle.replace(/^@/, ''), 190, 9) * (a.t.titleScale || 1)} style={{ ...titleStyle(a.t, fit(a.handle.replace(/^@/, ''), 190, 9)), ...plainText, color: a.t.accent, textTransform: 'uppercase', lineHeight: 1 }}>{a.handle.replace(/^@/, '')}</OneLine></div>
      <div style={abs({ left: 56, right: 56, top: 270, display: 'flex', justifyContent: 'space-between', fontSize: 26, letterSpacing: 4, color: SOFT, borderTop: '3px solid rgba(255,255,255,0.4)', paddingTop: 12, fontFamily: a.t.bodyFont })}>
        <span>ISSUE NO. {num(a)}</span><span>{(a.kicker || 'SPECIAL EDITION').toUpperCase()}</span>
      </div>
      <div style={abs({ right: 56, top: 380, width: 330, display: 'flex', flexDirection: 'column', gap: 28, textAlign: 'right', fontFamily: a.t.bodyFont })}>
        <div style={{ fontSize: 30, fontWeight: 800, color: a.t.accent }}>INSIDE</div>
        <div style={{ fontSize: 30, fontWeight: 600, color: INK }}>{a.total || 'The'} picks you can stream tonight</div>
        <div style={{ fontSize: 30, fontWeight: 600, color: INK }}>Ratings, where to watch & more</div>
      </div>
      <div style={abs({ left: 56, right: 56, bottom: 150, display: 'flex', flexDirection: 'column', gap: 22 })}>
        <Head a={a} base={120} />
        <Sub a={a} />
        <Swipe a={a} />
      </div>
    </>),
  },
  {
    id: 'minimal', name: 'Minimal', reveal: 'hidden',
    render: a => (
      <div style={abs({ left: 90, right: 90, top: 0, bottom: 120, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 34, textAlign: 'center' })}>
        <div style={{ fontSize: 28, letterSpacing: 14, color: a.t.accent, fontWeight: 700, textTransform: 'uppercase', fontFamily: a.t.bodyFont }}>{a.kicker}</div>
        <div style={{ width: 120, height: 4, background: a.t.accent }} />
        <Head a={a} base={110} upper={false} />
        <div style={{ width: 120, height: 4, background: a.t.accent }} />
        <Sub a={a} size={38} />
        <Swipe a={a} />
      </div>
    ),
  },
  {
    id: 'split', name: 'Split panel', reveal: 'hidden',
    render: a => (<>
      <div style={abs({ left: 0, top: 0, bottom: 0, width: 380, background: a.t.accent })} />
      <div style={abs({ left: 0, top: 80, width: 380, textAlign: 'center', ...titleStyle(a.t, 300), ...plainText, color: '#000', lineHeight: 1 })}>{num(a)}</div>
      <div style={abs({ left: 190, top: 900, transform: 'translate(-50%,-50%) rotate(-90deg)', whiteSpace: 'nowrap', fontSize: 64, fontWeight: 900, letterSpacing: 10, color: '#000', fontFamily: a.t.bodyFont })}>{a.total === 1 ? 'PICK' : 'PICKS'}</div>
      <div style={abs({ left: 440, right: 60, top: 0, bottom: 120, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 26 })}>
        <Kick a={a} />
        <Head a={a} base={92} chars={16} />
        <Sub a={a} size={36} />
        <Swipe a={a} />
      </div>
    </>),
  },
  {
    id: 'stacked', name: 'Stacked words', reveal: 'hidden',
    render: a => {
      // one word per line; long headings pair words up so nothing is cut off
      const all = words(a.heading);
      const per = Math.ceil(all.length / 6);
      const w = Array.from({ length: Math.ceil(all.length / per) }, (_, i) => all.slice(i * per, i * per + per).join(' '));
      const longest = Math.max(...w.map(x => x.length), 1);
      const size = Math.min(180, Math.round(1500 / (longest + 1)), Math.round(780 / w.length));
      return (<>
        <div style={abs({ left: 64, right: 40, top: 70, display: 'flex', flexDirection: 'column', gap: 4 })}>
          <Kick a={a} style={{ alignSelf: 'flex-start', marginBottom: 20 }} />
          {w.map((x, i) => (
            <div key={i} style={{ ...titleStyle(a.t, size), ...plainText, lineHeight: 1, textTransform: 'uppercase', ...(i % 2 ? { color: 'transparent', WebkitTextStroke: `4px ${a.t.accent}` } : {}) }}>{x}</div>
          ))}
        </div>
        <div style={abs({ left: 64, right: 64, bottom: 140, display: 'flex', flexDirection: 'column', gap: 16 })}>
          <Sub a={a} size={38} />
          <Swipe a={a} />
        </div>
      </>);
    },
  },
  {
    id: 'vhs', name: 'VHS tape', reveal: 'hidden',
    render: a => (<>
      <div style={abs({ inset: 0, background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.25) 0 3px, transparent 3px 7px)' })} />
      <div style={abs({ left: 60, top: 60, fontSize: 52, fontWeight: 900, color: a.t.accent, fontFamily: 'monospace', textShadow: `0 0 12px ${a.t.accent}` })}>PLAY ▶</div>
      <div style={abs({ right: 60, top: 70, fontSize: 40, color: '#fff', fontFamily: 'monospace' })}>SP 00:0{num(a)}:00</div>
      <div style={abs({ left: 80, right: 80, top: 300, height: 600, background: '#151515', borderRadius: 26, padding: 34, boxShadow: '0 30px 60px rgba(0,0,0,0.5)' })}>
        <div style={{ height: '100%', background: '#f3efe6', borderRadius: 10, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <div style={{ height: 26, background: `linear-gradient(90deg, ${a.t.accent} 0 33%, #e94b3c 33% 66%, #2b6cb0 66%)` }} />
          <div style={{ flex: 1, padding: '34px 40px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 20, color: '#111' }}>
            <div style={{ fontSize: 26, letterSpacing: 6, fontFamily: 'monospace' }}>{(a.kicker || 'TAPE 01').toUpperCase()}</div>
            <Head a={a} base={88} chars={20} style={{ ...plainText, color: '#111' }} />
            {a.subheading && <div style={{ fontSize: fit(a.subheading, 34, 34), fontFamily: 'monospace' }}>{a.subheading}</div>}
          </div>
        </div>
      </div>
      <Swipe a={a} style={abs({ left: 0, right: 0, top: 960, textAlign: 'center', fontFamily: 'monospace' })} />
    </>),
  },
  {
    id: 'neon', name: 'Neon sign', reveal: 'hidden',
    render: a => (
      <div style={abs({ left: 80, right: 80, top: 160, bottom: 200, borderRadius: 40, border: `6px solid ${a.t.accent}`, boxShadow: `0 0 24px ${a.t.accent}, 0 0 80px ${a.t.accent}88, inset 0 0 40px ${a.t.accent}66`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 34, padding: 60, textAlign: 'center' })}>
        <div style={{ fontSize: 34, letterSpacing: 10, color: a.t.accent, textShadow: `0 0 16px ${a.t.accent}`, fontFamily: a.t.bodyFont }}>{(a.kicker || 'OPEN TONIGHT').toUpperCase()}</div>
        <Head a={a} base={104} chars={20} style={{ color: '#fff', textShadow: `0 0 6px #fff, 0 0 24px ${a.t.accent}, 0 0 60px ${a.t.accent}` }} />
        <Sub a={a} size={36} />
        <Swipe a={a} />
      </div>
    ),
  },
  {
    id: 'newspaper', name: 'Newspaper', reveal: 'hidden',
    render: a => (
      <div style={abs({ inset: 0, background: '#efe8d8', color: '#141414', padding: '60px 64px', display: 'flex', flexDirection: 'column', gap: 22, fontFamily: 'Georgia, "Times New Roman", serif' })}>
        <div style={{ textAlign: 'center', fontSize: fit(`The ${a.handle} Times`, 84, 18), fontWeight: 900, borderBottom: '6px double #141414', paddingBottom: 12 }}>The {a.handle.replace(/^@/, '')} Times</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 24, borderBottom: '2px solid #141414', paddingBottom: 8 }}><span>EXTRA! EXTRA!</span><span>{(a.kicker || 'SPECIAL EDITION').toUpperCase()}</span></div>
        <div style={{ fontSize: fit(a.heading, 118, 22), fontWeight: 900, lineHeight: 1, textTransform: 'uppercase' }}>{a.heading}</div>
        {a.subheading && <div style={{ fontSize: fit(a.subheading, 40, 40), fontStyle: 'italic' }}>{a.subheading}</div>}
        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 26, marginTop: 10 }}>
          {[0, 1, 2].map(c => (
            <div key={c} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {Array.from({ length: 9 }).map((_, i) => <div key={i} style={{ height: 12, width: `${70 + ((i * 7 + c * 13) % 30)}%`, background: '#141414', opacity: 0.18 }} />)}
            </div>
          ))}
        </div>
        {a.swipe && <div style={{ fontSize: 30, fontWeight: 700, textAlign: 'right', marginBottom: 60 }}>Continued on the next {a.total} pages →</div>}
      </div>
    ),
  },
  {
    id: 'quote', name: 'Big quote', reveal: 'hidden',
    render: a => (<>
      <div style={abs({ left: 40, top: -60, ...titleStyle(a.t, 560), ...plainText, color: a.t.accent, opacity: 0.85, lineHeight: 1, fontFamily: 'Georgia, serif' })}>“</div>
      <div style={abs({ left: 80, right: 80, top: 360, display: 'flex', flexDirection: 'column', gap: 30 })}>
        <Head a={a} base={104} upper={false} style={{ fontStyle: 'italic' }} />
        <Sub a={a} />
        <div style={{ fontSize: 34, fontWeight: 700, color: a.t.accent, fontFamily: a.t.bodyFont }}>— {a.handle}</div>
        <Swipe a={a} />
      </div>
    </>),
  },
  {
    id: 'podium', name: 'Podium', reveal: 'hidden',
    render: a => (<>
      <Block a={a} base={96} align="center" gap={18} style={abs({ left: 64, right: 64, top: 90 })} />
      <div style={abs({ left: 120, right: 120, bottom: 140, height: 470, display: 'flex', alignItems: 'flex-end', gap: 18 })}>
        {[['2', 300], ['1', 420], ['3', 220]].map(([n, h]) => (
          <div key={n} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
            <div style={{ fontSize: 90, fontWeight: 900, color: '#fff', fontFamily: a.t.bodyFont }}>?</div>
            <div style={{ width: '100%', height: h as number, background: n === '1' ? a.t.accent : `${a.t.accent}88`, borderRadius: '14px 14px 0 0', display: 'flex', justifyContent: 'center', paddingTop: 20, fontSize: 96, fontWeight: 900, color: '#000', fontFamily: a.t.bodyFont }}>{n}</div>
          </div>
        ))}
      </div>
    </>),
  },
  {
    id: 'checklist', name: 'Watchlist', reveal: 'hidden',
    render: a => {
      const n = Math.min(Math.max(a.total, 3), 7);
      return (<>
        <div style={abs({ left: 64, right: 64, top: 80, display: 'flex', flexDirection: 'column', gap: 20 })}>
          <Kick a={a} />
          <Head a={a} base={96} />
          <Sub a={a} size={36} />
        </div>
        <div style={abs({ left: 64, right: 64, bottom: 140, padding: 40, borderRadius: 24, background: 'rgba(255,255,255,0.07)', border: '2px solid rgba(255,255,255,0.15)', display: 'flex', flexDirection: 'column', gap: 22 })}>
          <div style={{ fontSize: 30, fontWeight: 900, letterSpacing: 6, color: a.t.accent, fontFamily: a.t.bodyFont }}>MY WATCHLIST</div>
          {Array.from({ length: n }).map((_, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
              <div style={{ width: 38, height: 38, borderRadius: 8, border: `4px solid ${a.t.accent}` }} />
              <div style={{ height: 22, width: `${[64, 48, 72, 56, 40, 66, 52][i]}%`, borderRadius: 99, background: 'rgba(255,255,255,0.22)', filter: 'blur(2px)' }} />
            </div>
          ))}
          <Swipe a={a} text="Swipe to fill it in →" />
        </div>
      </>);
    },
  },
  {
    id: 'boarding', name: 'Boarding pass', reveal: 'hidden',
    render: a => (<>
      <div style={abs({ left: 60, right: 60, top: 220, height: 760, background: '#f5f5f2', color: '#111', borderRadius: 30, overflow: 'hidden', display: 'flex', flexDirection: 'column', fontFamily: a.t.bodyFont })}>
        <div style={{ background: a.t.accent, padding: '24px 40px', display: 'flex', justifyContent: 'space-between', fontSize: 30, fontWeight: 900, letterSpacing: 4 }}><span>BOARDING PASS</span><span>✈</span></div>
        <div style={{ padding: '30px 40px', display: 'flex', justifyContent: 'space-between' }}>
          {[['FROM', 'YOUR COUCH'], ['TO', 'MOVIE NIGHT']].map(([k, v]) => (
            <div key={k}><div style={{ fontSize: 22, letterSpacing: 4, color: '#666' }}>{k}</div><div style={{ fontSize: 46, fontWeight: 900 }}>{v}</div></div>
          ))}
        </div>
        <div style={{ padding: '0 40px', flex: 1, display: 'flex', flexDirection: 'column', gap: 18, borderTop: '4px dashed #bbb', paddingTop: 30 }}>
          <Head a={a} base={84} chars={22} style={{ ...plainText, color: '#111' }} />
          {a.subheading && <div style={{ fontSize: fit(a.subheading, 34, 36), fontWeight: 600, color: '#333' }}>{a.subheading}</div>}
        </div>
        <div style={{ padding: '24px 40px', display: 'flex', justifyContent: 'space-between', fontSize: 26, fontWeight: 800 }}>
          <span>PASSENGER {a.handle}</span><span>STOPS {num(a)}</span>
        </div>
      </div>
      <Swipe a={a} text="Swipe to board →" style={abs({ left: 0, right: 0, top: 1040, textAlign: 'center' })} />
    </>),
  },
  {
    id: 'emoji-row', name: 'Popcorn row', reveal: 'hidden',
    render: a => (<>
      <div style={abs({ left: 0, right: 0, top: 120, textAlign: 'center', fontSize: 150, letterSpacing: 20 })}>🍿🎬🎞️</div>
      <Block a={a} base={110} align="center" gap={24} style={abs({ left: 70, right: 70, top: 420 })} />
    </>),
  },
  {
    id: 'outline-frame', name: 'Framed title', reveal: 'hidden',
    render: a => (<>
      <div style={abs({ left: 50, right: 50, top: 50, bottom: 130, border: `5px solid ${a.t.accent}` })} />
      <div style={abs({ left: 74, right: 74, top: 74, bottom: 154, border: '2px solid rgba(255,255,255,0.3)' })} />
      <div style={abs({ left: 120, right: 120, top: 0, bottom: 130, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center', gap: 30 })}>
        <div style={{ fontSize: 30, letterSpacing: 10, color: a.t.accent, fontFamily: a.t.bodyFont }}>— {(a.kicker || 'A LIST').toUpperCase()} —</div>
        <Head a={a} base={110} chars={20} />
        <Sub a={a} size={36} />
        <Swipe a={a} />
      </div>
    </>),
  },

  // ── tease: the films are there but nobody can tell which ──
  {
    id: 'polaroids', name: 'Mystery polaroids', reveal: 'tease',
    render: a => (<>
      {[0, 1, 2].map(i => (
        <div key={i} style={abs({ left: 70 + i * 290, top: 110 + (i % 2) * 60, width: 360, height: 430, background: '#f7f7f2', padding: '18px 18px 70px', transform: `rotate(${[-8, 5, -3][i]}deg)`, boxShadow: '0 20px 40px rgba(0,0,0,0.5)' })}>
          <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
            <Img src={pick(a, i)} blur={26} style={{ position: 'absolute', inset: -40, width: 'calc(100% + 80px)', height: 'calc(100% + 80px)' }} />
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 170, fontWeight: 900, color: '#fff', textShadow: '0 6px 20px rgba(0,0,0,0.6)' }}>?</div>
          </div>
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 14, textAlign: 'center', fontSize: 34, fontWeight: 800, color: '#222', fontFamily: 'Georgia, serif' }}>#{i + 1}</div>
        </div>
      ))}
      <Block a={a} base={100} style={abs({ left: 64, right: 64, bottom: 150 })} />
    </>),
  },
  {
    id: 'blur-strips', name: 'Blurred strips', reveal: 'tease',
    render: a => {
      const n = Math.min(Math.max(a.posters.length, 3), 6);
      return (<>
        <div style={abs({ left: 0, right: 0, top: 0, height: 820, display: 'flex' })}>
          {Array.from({ length: n }).map((_, i) => (
            <div key={i} style={{ flex: 1, position: 'relative', overflow: 'hidden', borderRight: `4px solid ${a.t.bg[1]}` }}>
              <Img src={pick(a, i)} blur={22} style={{ position: 'absolute', inset: -40, width: 'calc(100% + 80px)', height: 'calc(100% + 80px)' }} />
            </div>
          ))}
        </div>
        <div style={abs({ inset: 0, background: fade(a.t, 30, 64) })} />
        <Block a={a} style={abs({ left: 64, right: 64, bottom: 150 })} />
      </>);
    },
  },
  {
    id: 'keyhole', name: 'Keyhole', reveal: 'tease',
    render: a => (<>
      <div style={abs({ left: 340, top: 90, width: 400, height: 640, filter: `drop-shadow(0 0 30px ${a.t.accent})` })}>
        <div style={{ position: 'absolute', left: 50, top: 0, width: 300, height: 300, borderRadius: 999, overflow: 'hidden' }}>
          <Img src={pick(a, 0)} blur={14} style={{ width: 400, height: 640, marginLeft: -50 }} />
        </div>
        <div style={{ position: 'absolute', inset: 0, clipPath: 'polygon(38% 40%, 62% 40%, 76% 100%, 24% 100%)', overflow: 'hidden' }}>
          <Img src={pick(a, 0)} blur={14} style={{ width: 400, height: 640 }} />
        </div>
      </div>
      <Block a={a} base={100} align="center" gap={20} style={abs({ left: 64, right: 64, top: 780 })} />
    </>),
  },
  {
    id: 'filmstrip', name: 'Film strip', reveal: 'tease',
    render: a => (<>
      <div style={abs({ left: -60, right: -60, top: 170, height: 440, background: '#0b0b0b', transform: 'rotate(-6deg)', padding: '56px 20px', display: 'flex', gap: 22 })}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 14, height: 26, backgroundImage: 'linear-gradient(90deg, #eee 0 26px, transparent 26px)', backgroundSize: '56px 26px' }} />
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 14, height: 26, backgroundImage: 'linear-gradient(90deg, #eee 0 26px, transparent 26px)', backgroundSize: '56px 26px' }} />
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} style={{ flex: 1, position: 'relative', overflow: 'hidden', borderRadius: 6 }}>
            <Img src={pick(a, i)} blur={20} style={{ position: 'absolute', inset: -30, width: 'calc(100% + 60px)', height: 'calc(100% + 60px)' }} />
          </div>
        ))}
      </div>
      <Block a={a} style={abs({ left: 64, right: 64, bottom: 150 })} />
    </>),
  },
  {
    id: 'locked', name: 'Locked grid', reveal: 'tease',
    render: a => (<>
      <div style={abs({ left: 50, right: 50, top: 60, height: 700, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(2, 1fr)', gap: 16 })}>
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} style={{ position: 'relative', overflow: 'hidden', borderRadius: 18 }}>
            <Img src={pick(a, i)} blur={18} style={{ position: 'absolute', inset: -30, width: 'calc(100% + 60px)', height: 'calc(100% + 60px)' }} />
            <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <div style={{ fontSize: 80 }}>🔒</div>
              <div style={{ fontSize: 40, fontWeight: 900, color: '#fff', fontFamily: a.t.bodyFont }}>#{i + 1}</div>
            </div>
          </div>
        ))}
      </div>
      <Block a={a} base={96} style={abs({ left: 64, right: 64, bottom: 150 })} />
    </>),
  },
  {
    id: 'spotlight', name: 'Spotlight', reveal: 'tease',
    render: a => (<>
      <Img src={pick(a, 0)} blur={10} style={{ position: 'absolute', left: -200, top: -300, width: 1480, height: 1900, transform: 'scale(1.5)' }} />
      <div style={abs({ inset: 0, background: `radial-gradient(circle at 50% 32%, transparent 0 160px, ${a.t.bg[1]}ee 430px)` })} />
      <Block a={a} align="center" style={abs({ left: 64, right: 64, bottom: 150 })} />
    </>),
  },
  {
    id: 'duotone', name: 'Duotone blur', reveal: 'tease',
    render: a => (<>
      <Img src={pick(a, 0)} blur={16} style={{ position: 'absolute', inset: -60, width: 1200, height: 1470, filter: 'grayscale(1) contrast(1.3) blur(16px)' }} />
      <div style={abs({ inset: 0, background: a.t.accent, mixBlendMode: 'multiply', opacity: 0.85 })} />
      <div style={abs({ inset: 0, background: fade(a.t, 35, 82) })} />
      <Block a={a} style={abs({ left: 64, right: 64, bottom: 150 })} />
    </>),
  },
  {
    id: 'scratch', name: 'Scratch card', reveal: 'tease',
    render: a => (<>
      <Block a={a} base={92} gap={18} style={abs({ left: 64, right: 64, top: 70 })} />
      <div style={abs({ left: 60, right: 60, bottom: 140, height: 640, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(2, 1fr)', gap: 18 })}>
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} style={{ position: 'relative', overflow: 'hidden', borderRadius: 18, background: 'linear-gradient(135deg, #d9d9d9, #8f8f8f 50%, #e6e6e6)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {i === 0 && (
              <div style={{ position: 'absolute', inset: 0, clipPath: 'polygon(0 0, 70% 0, 52% 22%, 66% 40%, 30% 62%, 22% 100%, 0 100%)' }}>
                <Img src={pick(a, 0)} blur={12} style={{ width: '100%', height: '100%' }} />
              </div>
            )}
            <div style={{ position: 'relative', fontSize: 34, fontWeight: 900, color: '#333', fontFamily: a.t.bodyFont }}>{i === 0 ? '' : `#${i + 1}`}</div>
          </div>
        ))}
      </div>
    </>),
  },
  {
    id: 'tv', name: 'Old TV', reveal: 'tease',
    render: a => (<>
      <div style={abs({ left: 110, right: 110, top: 110, height: 640, background: '#2a2016', borderRadius: 50, padding: 40, display: 'flex', gap: 30, boxShadow: '0 30px 60px rgba(0,0,0,0.5)' })}>
        <div style={{ flex: 1, position: 'relative', overflow: 'hidden', borderRadius: 60, background: '#000' }}>
          <Img src={pick(a, 0)} blur={18} style={{ position: 'absolute', inset: -40, width: 'calc(100% + 80px)', height: 'calc(100% + 80px)', opacity: 0.85 }} />
          <div style={{ position: 'absolute', inset: 0, background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.35) 0 3px, transparent 3px 6px)' }} />
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 54, fontWeight: 900, color: '#fff', fontFamily: 'monospace', textShadow: '0 0 12px #000' }}>UP NEXT…</div>
        </div>
        <div style={{ width: 110, display: 'flex', flexDirection: 'column', gap: 30, alignItems: 'center', paddingTop: 40 }}>
          {[0, 1].map(i => <div key={i} style={{ width: 80, height: 80, borderRadius: 99, background: '#b9a27a', border: '6px solid #1a130c' }} />)}
          {Array.from({ length: 6 }).map((_, i) => <div key={i} style={{ width: 90, height: 6, background: '#1a130c' }} />)}
        </div>
      </div>
      <Block a={a} base={100} style={abs({ left: 64, right: 64, bottom: 150 })} />
    </>),
  },
  {
    id: 'envelope', name: 'Sealed envelope', reveal: 'tease',
    render: a => (<>
      {[0, 1, 2].map(i => (
        <div key={i} style={abs({ left: 220 + i * 150, top: 120 + (i % 2) * 30, width: 300, height: 420, overflow: 'hidden', borderRadius: 12, transform: `rotate(${[-9, 2, 10][i]}deg)` })}>
          <Img src={pick(a, i)} blur={20} style={{ width: '100%', height: '100%' }} />
        </div>
      ))}
      <div style={abs({ left: 120, right: 120, top: 380, height: 420, background: '#e9dfc9', borderRadius: 16, boxShadow: '0 30px 60px rgba(0,0,0,0.5)' })}>
        <div style={{ position: 'absolute', inset: 0, background: '#ddd0b3', clipPath: 'polygon(0 0, 50% 55%, 100% 0)' }} />
        <div style={{ position: 'absolute', left: '50%', top: '55%', width: 110, height: 110, marginLeft: -55, marginTop: -55, borderRadius: 99, background: a.t.accent, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 60, fontWeight: 900, color: '#000', fontFamily: a.t.bodyFont }}>{num(a)}</div>
      </div>
      <Block a={a} base={96} align="center" gap={18} style={abs({ left: 64, right: 64, top: 860 })} />
    </>),
  },
  {
    id: 'frosted', name: 'Frosted glass', reveal: 'tease',
    render: a => (<>
      <div style={abs({ inset: 0, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridAutoRows: 675, transform: 'rotate(-8deg) scale(1.25)' })}>
        {Array.from({ length: 9 }).map((_, i) => <Img key={i} src={pick(a, i)} blur={28} style={{ width: '100%', height: '100%' }} />)}
      </div>
      <div style={abs({ left: 70, right: 70, top: 260, bottom: 220, background: 'rgba(10,10,14,0.55)', border: '2px solid rgba(255,255,255,0.35)', borderRadius: 40, boxShadow: '0 30px 80px rgba(0,0,0,0.4)' })} />
      <Block a={a} align="center" style={abs({ left: 110, right: 110, top: 0, bottom: 120, justifyContent: 'center' })} />
    </>),
  },

  // ── show: the films are on the cover (good for Reels) ──
  {
    id: 'classic', name: 'Poster collage', reveal: 'show',
    render: a => (<>
      <div style={abs({ inset: 0, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridAutoRows: 675, transform: 'rotate(-8deg) scale(1.25)', opacity: 0.55 })}>
        {a.posters.length > 0 ? Array.from({ length: 9 }).map((_, i) => <img key={i} src={a.posters[i % a.posters.length]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', filter: a.t.imageFilter }} />) : null}
      </div>
      <div style={abs({ inset: 0, background: `linear-gradient(180deg, ${a.t.bg[1]}59 0%, ${a.t.bg[1]}bf 45%, ${a.t.bg[1]} 78%)` })} />
      <div style={abs({ left: 64, right: 64, bottom: 180 })}>
        <Kick a={a} style={{ fontSize: 34, padding: '10px 22px', borderRadius: 10 }} />
        <div style={{ ...titleStyle(a.t, 128), lineHeight: 0.95, marginTop: 28, textTransform: 'uppercase' }}>{a.heading}</div>
        <div style={{ fontSize: 46, fontWeight: 600, marginTop: 28, color: 'rgba(255,255,255,0.85)' }}>{a.subheading}</div>
        <Swipe a={a} style={{ fontSize: 32, fontWeight: 600, marginTop: 36 }} />
      </div>
    </>),
  },
  {
    id: 'hero', name: 'Full poster', reveal: 'show',
    render: a => (<>
      <Img src={pick(a, 0)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', filter: a.t.imageFilter }} />
      <div style={abs({ inset: 0, background: fade(a.t, 35, 80) })} />
      <Block a={a} style={abs({ left: 64, right: 64, bottom: 150 })} />
    </>),
  },
  {
    id: 'fan', name: 'Fanned posters', reveal: 'show',
    render: a => {
      const n = Math.min(Math.max(a.posters.length, 1), 5);
      return (<>
        {Array.from({ length: n }).map((_, i) => {
          const mid = (n - 1) / 2;
          return (
            <div key={i} style={abs({ left: 540 - 150 + (i - mid) * 120, top: 120 + Math.abs(i - mid) * 30, width: 300, height: 450, transform: `rotate(${(i - mid) * 9}deg)`, transformOrigin: '50% 120%', borderRadius: 16, overflow: 'hidden', boxShadow: '0 20px 40px rgba(0,0,0,0.55)', border: '4px solid rgba(255,255,255,0.9)' })}>
              <Img src={pick(a, i)} style={{ width: '100%', height: '100%' }} />
            </div>
          );
        })}
        <Block a={a} base={100} align="center" gap={20} style={abs({ left: 64, right: 64, top: 690 })} />
      </>);
    },
  },
  {
    id: 'row', name: 'Poster row', reveal: 'show',
    render: a => (<>
      <div style={abs({ left: 40, right: 40, top: 110, height: 470, display: 'flex', gap: 18 })}>
        {Array.from({ length: Math.min(Math.max(a.posters.length, 1), 4) }).map((_, i) => (
          <div key={i} style={{ flex: 1, borderRadius: 18, overflow: 'hidden', boxShadow: '0 16px 30px rgba(0,0,0,0.5)' }}><Img src={pick(a, i)} style={{ width: '100%', height: '100%' }} /></div>
        ))}
      </div>
      <Block a={a} base={104} style={abs({ left: 64, right: 64, top: 650 })} />
    </>),
  },
  {
    id: 'stack', name: 'Card stack', reveal: 'show',
    render: a => (<>
      {[2, 1, 0].map(i => (
        <div key={i} style={abs({ right: 70 + i * 60, top: 110 + i * 50, width: 420, height: 620, borderRadius: 22, overflow: 'hidden', transform: `rotate(${i * -5}deg)`, boxShadow: '0 24px 50px rgba(0,0,0,0.55)', opacity: 1 - i * 0.18 })}>
          <Img src={pick(a, i)} style={{ width: '100%', height: '100%' }} />
        </div>
      ))}
      <Block a={a} base={100} style={abs({ left: 64, right: 64, bottom: 150 })} />
    </>),
  },
];

// ───────────── endings ─────────────

export interface OutroDesign { id: string; name: string; render: (o: OutroArgs) => ReactNode }

const center = (s: CSSProperties = {}): CSSProperties => ({ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '0 80px', gap: 40, ...s });
const OLine = ({ o, base = 88, style }: { o: OutroArgs; base?: number; style?: CSSProperties }) => <div style={{ ...titleStyle(o.t, fit(o.line, base, 26)), lineHeight: 1.05, ...style }}>{o.line}</div>;
const OSub = ({ o, style }: { o: OutroArgs; style?: CSSProperties }) => (o.sub ? <div style={{ fontSize: 38, fontWeight: 600, color: INK, fontFamily: o.t.bodyFont, ...style }}>{o.sub}</div> : null);
const OHandle = ({ o, size = 56, max = 920, style }: { o: OutroArgs; size?: number; max?: number; style?: CSSProperties }) => <div style={style}><OneLine max={max} size={fit(o.handle, size, 18)} style={{ fontWeight: 900, color: o.t.accent, fontFamily: style?.fontFamily || o.t.titleFont }}>Follow {o.handle}</OneLine></div>;

function Icon({ d, size = 110, color }: { d: string; size?: number; color: string }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
}
const ICONS = {
  heart: 'M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.7 1.1 5 3 1.3-1.9 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z',
  bubble: 'M20.5 12a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.1-4.2A8.5 8.5 0 1 1 20.5 12z',
  send: 'M21.5 3 10.2 14.3M21.5 3l-7 18-4.3-6.7L3.5 10z',
  save: 'M6 3.5h12v17l-6-4.5-6 4.5z',
};

export const OUTRO_DESIGNS: OutroDesign[] = [
  {
    id: 'classic', name: 'Like · Comment · Save',
    render: o => (
      <div style={center({ gap: 0, background: `radial-gradient(circle at 50% 35%, ${o.t.accent}40, transparent 65%)` })}>
        <OLine o={o} base={92} />
        <div style={{ marginTop: 48, display: 'flex', gap: 28, fontSize: 40, fontWeight: 700 }}><span>❤️ Like</span><span>💬 Comment</span><span>📌 Save</span></div>
        <OHandle o={o} style={{ marginTop: 70 }} />
      </div>
    ),
  },
  {
    id: 'big-handle', name: 'Big handle',
    render: o => (
      <div style={center()}>
        <OLine o={o} base={70} />
        <div style={{ fontSize: 40, letterSpacing: 16, color: SOFT, fontFamily: o.t.bodyFont }}>FOLLOW</div>
        <OneLine max={920} size={fit(o.handle, 150, 12) * (o.t.titleScale || 1)} style={{ ...titleStyle(o.t, fit(o.handle, 150, 12)), color: o.t.accent, lineHeight: 1 }}>{o.handle}</OneLine>
        <OSub o={o} />
      </div>
    ),
  },
  {
    id: 'bookmark', name: 'Save it',
    render: o => (
      <div style={center()}>
        <svg width={260} height={320} viewBox="0 0 26 32"><path d="M2 2h22v28l-11-8-11 8z" fill={o.t.accent} /></svg>
        <OLine o={o} base={84} />
        <OSub o={o} />
        <OHandle o={o} size={48} />
      </div>
    ),
  },
  {
    id: 'speech', name: 'Speech bubble',
    render: o => (<>
      <div style={abs({ left: 90, right: 90, top: 200, padding: '70px 60px', background: o.t.accent, borderRadius: 50, color: '#000', textAlign: 'center' })}>
        <OLine o={o} base={84} style={{ ...plainText, color: '#000' }} />
        <div style={{ position: 'absolute', left: 160, bottom: -70, width: 0, height: 0, borderLeft: '40px solid transparent', borderRight: '60px solid transparent', borderTop: `80px solid ${o.t.accent}` }} />
      </div>
      <div style={abs({ left: 80, right: 80, bottom: 200, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 30, textAlign: 'center' })}>
        <div style={{ fontSize: 46, fontWeight: 800, fontFamily: o.t.bodyFont }}>Tell me in the comments 👇</div>
        <OHandle o={o} />
      </div>
    </>),
  },
  {
    id: 'todo', name: 'Before you go',
    render: o => (
      <div style={center({ alignItems: 'stretch', textAlign: 'left', padding: '0 110px' })}>
        <OLine o={o} base={78} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 30, fontFamily: o.t.bodyFont }}>
          {['Save this for later', 'Send it to your movie buddy', `Follow ${o.handle}`].map((x, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 28, fontSize: fit(x, 48, 24), fontWeight: 700 }}>
              <div style={{ width: 60, height: 60, borderRadius: 12, border: `5px solid ${o.t.accent}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 44, color: o.t.accent, flexShrink: 0 }}>✓</div><OneLine max={770} size={fit(x, 48, 24)}>{x}</OneLine>
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    id: 'credits', name: 'End credits',
    render: o => (
      <div style={center({ gap: 30 })}>
        <div style={{ ...titleStyle(o.t, 170), lineHeight: 1 }}>THE END</div>
        <div style={{ fontSize: 34, color: SOFT, fontStyle: 'italic', fontFamily: o.t.bodyFont }}>…or is it?</div>
        <div style={{ width: 200, height: 3, background: o.t.accent }} />
        <OLine o={o} base={56} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 32, fontFamily: o.t.bodyFont, color: INK }}>
          <div><OneLine max={920} size={32}>Picked by <b style={{ color: o.t.accent }}>{o.handle}</b></OneLine></div>
          <div>Next list — coming soon</div>
        </div>
      </div>
    ),
  },
  {
    id: 'stub', name: 'Ticket stub',
    render: o => (<>
      <div style={abs({ left: 90, right: 90, top: 300, height: 520, background: o.t.accent, borderRadius: 30, color: '#000', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 26, padding: 50, textAlign: 'center' })}>
        <div style={abs({ left: -40, top: 220, width: 80, height: 80, borderRadius: 99, background: o.t.bg[1] })} />
        <div style={abs({ right: -40, top: 220, width: 80, height: 80, borderRadius: 99, background: o.t.bg[1] })} />
        <div style={{ fontSize: 30, letterSpacing: 10, fontWeight: 900, fontFamily: o.t.bodyFont }}>ADMIT ONE MORE</div>
        <OLine o={o} base={76} style={{ ...plainText, color: '#000' }} />
        <OneLine max={780} size={42} style={{ fontWeight: 900, fontFamily: o.t.bodyFont }}>{o.handle}</OneLine>
      </div>
      <OSub o={o} style={abs({ left: 80, right: 80, top: 900, textAlign: 'center' })} />
    </>),
  },
  {
    id: 'icons', name: 'Action icons',
    render: o => (
      <div style={center({ gap: 60 })}>
        <OLine o={o} base={86} />
        <div style={{ display: 'flex', gap: 50 }}>
          {(['heart', 'bubble', 'send', 'save'] as const).map(k => <Icon key={k} d={ICONS[k]} color={o.t.accent} />)}
        </div>
        <div style={{ padding: '22px 70px', borderRadius: 18, background: o.t.accent, color: '#000', fontWeight: 900, fontFamily: o.t.bodyFont }}><OneLine max={780} size={48}>Follow {o.handle}</OneLine></div>
      </div>
    ),
  },
  {
    id: 'side', name: 'Side panel',
    render: o => (<>
      <div style={abs({ left: 0, top: 0, bottom: 0, width: 300, background: o.t.accent })} />
      <div style={abs({ left: 150, top: 675, transform: 'translate(-50%,-50%) rotate(-90deg)', whiteSpace: 'nowrap', fontSize: 92, fontWeight: 900, color: '#000', letterSpacing: 10, fontFamily: o.t.bodyFont })}>MORE LISTS</div>
      <div style={abs({ left: 370, right: 70, top: 0, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 40 })}>
        <OLine o={o} base={80} />
        <OSub o={o} />
        <OHandle o={o} size={52} max={640} />
      </div>
    </>),
  },
  {
    id: 'neon', name: 'Neon goodbye',
    render: o => (
      <div style={center()}>
        <div style={{ padding: '40px 60px', border: `6px solid ${o.t.accent}`, borderRadius: 30, boxShadow: `0 0 24px ${o.t.accent}, 0 0 70px ${o.t.accent}88, inset 0 0 30px ${o.t.accent}55` }}>
          <div style={{ ...titleStyle(o.t, 96), color: '#fff', textShadow: `0 0 6px #fff, 0 0 24px ${o.t.accent}, 0 0 60px ${o.t.accent}` }}>See you next time</div>
        </div>
        <OLine o={o} base={60} />
        <OHandle o={o} />
      </div>
    ),
  },
  {
    id: 'vhs', name: 'VHS stop',
    render: o => (<>
      <div style={abs({ inset: 0, background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.25) 0 3px, transparent 3px 7px)' })} />
      <div style={abs({ left: 60, top: 60, fontSize: 56, fontWeight: 900, color: '#fff', fontFamily: 'monospace' })}>■ STOP</div>
      <div style={abs({ right: 60, top: 70, fontSize: 40, color: o.t.accent, fontFamily: 'monospace' })}>⏏ not yet…</div>
      <div style={center({ fontFamily: 'monospace' })}>
        <OLine o={o} base={84} />
        <OSub o={o} style={{ fontFamily: 'monospace' }} />
        <OHandle o={o} style={{ fontFamily: 'monospace' }} />
      </div>
    </>),
  },
  {
    id: 'minimal', name: 'Minimal',
    render: o => (
      <div style={center({ gap: 44 })}>
        <OLine o={o} base={80} style={{ textTransform: 'none' }} />
        <div style={{ width: 140, height: 4, background: o.t.accent }} />
        <OneLine max={920} size={40} style={{ fontWeight: 600, letterSpacing: 4, color: INK, fontFamily: o.t.bodyFont }}>{o.handle}</OneLine>
      </div>
    ),
  },
  {
    id: 'stamp', name: 'Approved stamp',
    render: o => (
      <div style={center({ gap: 60 })}>
        <div style={{ padding: '24px 50px', border: `10px solid ${o.t.accent}`, borderRadius: 16, color: o.t.accent, transform: 'rotate(-8deg)', textAlign: 'center', fontFamily: o.t.bodyFont }}>
          <div style={{ fontSize: 120, fontWeight: 900, letterSpacing: 8, lineHeight: 1 }}>APPROVED</div>
          <OneLine max={720} size={36} style={{ fontWeight: 800, letterSpacing: 4 }}>BY {o.handle.toUpperCase()}</OneLine>
        </div>
        <OLine o={o} base={76} />
        <OSub o={o} />
      </div>
    ),
  },
  {
    id: 'tag', name: 'Tag a friend',
    render: o => (
      <div style={center({ gap: 34 })}>
        <div style={{ ...titleStyle(o.t, 300), ...plainText, color: 'transparent', WebkitTextStroke: `6px ${o.t.accent}`, lineHeight: 1 }}>TAG</div>
        <div style={{ fontSize: 50, fontWeight: 800, fontFamily: o.t.bodyFont }}>the friend you&apos;d watch these with</div>
        <OLine o={o} base={56} style={{ color: INK }} />
        <OHandle o={o} />
      </div>
    ),
  },
  {
    id: 'leader', name: 'Next reel',
    render: o => (<>
      <div style={abs({ left: 290, top: 140, width: 500, height: 500, borderRadius: 999, border: '8px solid rgba(255,255,255,0.45)', background: `conic-gradient(${o.t.accent}55 0 250deg, transparent 250deg)`, display: 'flex', alignItems: 'center', justifyContent: 'center', ...titleStyle(o.t, 120), ...plainText, color: '#fff' })}>NEXT</div>
      <div style={abs({ left: 80, right: 80, top: 720, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 34, textAlign: 'center' })}>
        <OLine o={o} base={76} />
        <OHandle o={o} />
      </div>
    </>),
  },
  {
    id: 'marquee', name: 'Marquee',
    render: o => (
      <div style={center()}>
        <div style={{ padding: '50px 60px', border: `14px dotted ${o.t.accent}`, borderRadius: 26, boxShadow: `0 0 50px ${o.t.accent}66`, display: 'flex', flexDirection: 'column', gap: 24, alignItems: 'center' }}>
          <div style={{ fontSize: 38, letterSpacing: 12, fontWeight: 900, color: o.t.accent, fontFamily: o.t.bodyFont }}>NOW FOLLOWING</div>
          <OneLine max={760} size={fit(o.handle, 110, 12) * (o.t.titleScale || 1)} style={titleStyle(o.t, fit(o.handle, 110, 12))}>{o.handle}</OneLine>
        </div>
        <OLine o={o} base={70} />
        <OSub o={o} />
      </div>
    ),
  },
  {
    id: 'paper', name: 'Newspaper',
    render: o => (
      <div style={center({ background: '#efe8d8', color: '#141414', fontFamily: 'Georgia, "Times New Roman", serif', gap: 34 })}>
        <div style={{ fontSize: 40, letterSpacing: 8, borderBottom: '4px double #141414', paddingBottom: 10 }}>LATE EDITION</div>
        <div style={{ fontSize: 140, fontWeight: 900, lineHeight: 1 }}>THAT&apos;S A WRAP</div>
        <div style={{ fontSize: fit(o.line, 56, 30), fontStyle: 'italic' }}>{o.line}</div>
        <OneLine max={920} size={44} style={{ fontWeight: 800 }}>Follow {o.handle}</OneLine>
      </div>
    ),
  },
  {
    id: 'polaroid', name: 'Polaroid',
    render: o => (<>
      <div style={abs({ left: 260, top: 130, width: 560, height: 640, background: '#f7f7f2', padding: '26px 26px 120px', transform: 'rotate(-4deg)', boxShadow: '0 30px 60px rgba(0,0,0,0.5)' })}>
        <div style={{ width: '100%', height: '100%', background: `linear-gradient(135deg, ${o.t.accent}, ${o.t.bg[0]})`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 220 }}>🍿</div>
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 34, textAlign: 'center', fontWeight: 700, color: '#222', fontFamily: 'Georgia, serif' }}><OneLine max={500} size={fit(o.handle, 50, 16)}>{o.handle}</OneLine></div>
      </div>
      <div style={abs({ left: 80, right: 80, top: 850, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 26, textAlign: 'center' })}>
        <OLine o={o} base={72} />
        <OSub o={o} />
      </div>
    </>),
  },
  {
    id: 'notify', name: 'Notification',
    render: o => (
      <div style={center({ gap: 56 })}>
        <OLine o={o} base={80} />
        <div style={{ width: 860, display: 'flex', alignItems: 'center', gap: 28, padding: '30px 34px', borderRadius: 34, background: 'rgba(255,255,255,0.12)', border: '2px solid rgba(255,255,255,0.2)', textAlign: 'left', fontFamily: o.t.bodyFont }}>
          <div style={{ width: 100, height: 100, borderRadius: 24, background: o.t.accent, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 56 }}>🔔</div>
          <div style={{ flex: 1 }}>
            <OneLine max={650} size={36} style={{ fontWeight: 800 }}>{o.handle}</OneLine>
            <div style={{ fontSize: 30, color: INK }}>posted a new list · now</div>
          </div>
        </div>
        <div style={{ fontSize: 40, fontWeight: 700, color: o.t.accent, fontFamily: o.t.bodyFont }}>Turn on post notifications</div>
      </div>
    ),
  },
  {
    id: 'popcorn', name: 'Popcorn bucket',
    render: o => (
      <div style={center({ gap: 40 })}>
        <svg width={300} height={340} viewBox="0 0 30 34">
          <circle cx="8" cy="8" r="5" fill="#fff6dc" /><circle cx="15" cy="5" r="5.5" fill="#fff1c9" /><circle cx="22" cy="8" r="5" fill="#fff6dc" /><circle cx="12" cy="10" r="4" fill="#ffe9a8" /><circle cx="19" cy="10" r="4" fill="#ffe9a8" />
          <path d="M3 12h24l-3 21H6z" fill="#fff" />
          <path d="M7.5 12l1.5 21h3L11 12zM15 12v21h3l.5-21zM22.5 12 21 33h2.5L26 12z" fill={o.t.accent} />
        </svg>
        <OLine o={o} base={84} />
        <OHandle o={o} />
      </div>
    ),
  },
  {
    id: 'quote', name: 'Quote',
    render: o => (
      <div style={center({ alignItems: 'flex-start', textAlign: 'left', padding: '0 110px', gap: 30 })}>
        <div style={{ ...titleStyle(o.t, 300), ...plainText, color: o.t.accent, lineHeight: 0.6, fontFamily: 'Georgia, serif' }}>“</div>
        <OLine o={o} base={86} style={{ fontStyle: 'italic', textTransform: 'none' }} />
        <OneLine max={860} size={44} style={{ fontWeight: 800, color: o.t.accent, fontFamily: o.t.bodyFont }}>— {o.handle}</OneLine>
        <OSub o={o} />
      </div>
    ),
  },
  {
    id: 'tape', name: 'To be continued',
    render: o => (<>
      <div style={abs({ left: -80, right: -80, top: 260, padding: '26px 0', background: o.t.accent, color: '#000', transform: 'rotate(-7deg)', textAlign: 'center', fontSize: 88, fontWeight: 900, letterSpacing: 6, fontFamily: o.t.bodyFont, boxShadow: '0 16px 30px rgba(0,0,0,0.4)' })}>TO BE CONTINUED…</div>
      <div style={abs({ left: 80, right: 80, top: 560, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 40, textAlign: 'center' })}>
        <OLine o={o} base={80} />
        <OSub o={o} />
        <OHandle o={o} />
      </div>
    </>),
  },
];

/** the end designs that show a second line (the others show only the main line + handle) */
export const OUTRO_SHOWS_SUB = new Set(['big-handle', 'bookmark', 'stub', 'side', 'vhs', 'stamp', 'marquee', 'polaroid', 'quote', 'tape']);

/** Second lines for endings — varied so no two posts end the same way. */
export const OUTRO_SUBS = [
  'Save it for movie night 🍿', 'Send this to your movie buddy', 'Which one are you starting with?', 'Seen any of these? Tell me 👇',
  'Your weekend is sorted', 'Bookmark it before you forget', 'Share it with the group chat', 'More lists like this every week',
  'Rate them in the comments', 'Tag someone who needs this list', 'Drop a 🍿 if you found a new one', 'Your watchlist just got better',
  'Which one did I miss?', 'Comment your favourite', 'Pick one and press play tonight', 'New picks drop every week',
  'Agree? Disagree? Comment 👇', 'Save now, thank me later', 'Perfect for a rainy evening', 'One more for your list?',
  'Swipe back to pick your first', 'Send it to the friend who always asks "what to watch?"', 'Got a better pick? Drop it below', 'Turn on notifications for the next list',
  'Watched them all? Respect 🫡', 'Which one surprised you?', 'Movie night, solved', 'Follow for lists you won’t find elsewhere',
  'Hidden gems, every week', 'Share it — someone needs this tonight', 'Who are you watching these with?', 'Tell me your #1 below',
  'Save it. Watch it. Thank me later', 'Pass it on 🎬', 'Rate my list out of 10', 'Your next obsession is in here',
  'Which one should I review next?', 'Double-tap if you’ve seen one', 'Popcorn ready? 🍿', 'See you at the next list',
];

// ───────────── picking ─────────────

export function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export const coverDesign = (id: string | undefined) => COVER_DESIGNS.find(d => d.id === id) || COVER_DESIGNS.find(d => d.id === 'classic')!;
export const outroDesign = (id: string | undefined) => OUTRO_DESIGNS.find(d => d.id === id) || OUTRO_DESIGNS[0];

/** 'auto' → a design picked from this post's seed: carousels never reveal the films; Reels can show them. */
export function resolveCover(choice: string, seed: string, reel: boolean): string {
  if (choice !== 'auto') return choice;
  const pool = COVER_DESIGNS.filter(d => (reel ? d.reveal === 'show' : d.reveal !== 'show'));
  return pool[hashSeed(seed) % pool.length].id;
}
export const resolveOutro = (choice: string, seed: string) => (choice !== 'auto' ? choice : OUTRO_DESIGNS[hashSeed(`${seed}#end`) % OUTRO_DESIGNS.length].id);
export const resolveBackdrop = (choice: string, seed: string, part: string) => (choice !== 'auto' ? choice : BACKDROPS[hashSeed(`${seed}#${part}`) % BACKDROPS.length].id);
export const outroSubFor = (seed: string) => OUTRO_SUBS[hashSeed(`${seed}#sub`) % OUTRO_SUBS.length];

export const REVEAL_LABEL: Record<CoverReveal, string> = {
  hidden: 'Mystery — no films on the cover',
  tease: 'Teaser — films blurred / locked',
  show: 'Showcase — films on the cover (Reels)',
};

/** Style choice for a post's cover and end slide ('auto' = varies per post). */
export interface SlideDesignChoice { cover: string; coverBg: string; outro: string; outroBg: string; outroSub: string }
export const DEFAULT_DESIGN: SlideDesignChoice = { cover: 'auto', coverBg: 'auto', outro: 'auto', outroBg: 'auto', outroSub: 'auto' };

/** A random different design (the 🎲 button). */
export function shuffleCover(current: string, reveal?: CoverReveal): string {
  const pool = COVER_DESIGNS.filter(d => d.id !== current && (!reveal || d.reveal === reveal));
  return pool[Math.floor(Math.random() * pool.length)].id;
}
export function shuffleOutro(current: string): string {
  const pool = OUTRO_DESIGNS.filter(d => d.id !== current);
  return pool[Math.floor(Math.random() * pool.length)].id;
}
export const randomOf = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
