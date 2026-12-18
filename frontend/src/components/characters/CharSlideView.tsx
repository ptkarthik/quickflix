'use client';
/* eslint-disable @next/next/no-img-element -- export-safe <img> via same-origin proxy */
import React from 'react';
import { proxied } from '@/lib/ott';
import { PostTheme, frameBackground, textureLayers, titleStyle } from '@/lib/themes';
import { CharDesign, CharSlide, CharacterProfile, CriticNote, imgUrl } from '@/lib/characters';
import { LayoutSlide, SwipeCue } from './SlideLayouts';
import { CoverArt, DOMAINS, type CoverContent, type CoverSpec } from '@/covers';
import { SignatureCard, useSignature } from '../ott/ReelSignature';
import { OutroSlide } from '../ott/OttSlides';
import { resolveBackdrop } from '../ott/SlideDesigns';

export const SLIDE_W = 1080;
export const SLIDE_H = 1350;

export interface SlideExtras {
  profile: CharacterProfile;
  /** the critics' notes shown on the critics slide (exact sentences, with their source) */
  quotes: CriticNote[];
  praised: string[];
  criticised: string[];
  /** "Also known for …" on the actor slide */
  knownLine: string;
  handle: string;
  spoiler: boolean;
  /** "Swipe →" on the cover (carousels; never on a Reel) */
  swipe?: boolean;
  /** a cover from the Characters cover library, in place of the design's own cover */
  coverLib?: { spec: CoverSpec; c: CoverContent } | null;
  /** position among the slides that are on, and how many */
  n: number;
  total: number;
}

const fit = (t: string, big: number, mid: number, small: number) => (t.length > 620 ? small * 0.85 : t.length > 260 ? small : t.length > 160 ? mid : big);
const headSize = (t: string, base: number) => (t.length > 40 ? base * 0.62 : t.length > 24 ? base * 0.78 : base);

/** a text-first slide (a list of traits / facts) gets bigger type, as much as the space allows */
const listSize = (t: string, big: number) => (t.length > 800 ? big * 0.72 : t.length > 600 ? big * 0.82 : t.length > 420 ? big * 0.92 : big);

/** The slide's text — one paragraph per line, with room between the points of a list. */
function Body({ text, list, style }: { text: string; list: boolean; style: React.CSSProperties }) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  return (
    <div style={{ ...style, display: 'flex', flexDirection: 'column', gap: list && lines.length > 1 ? 26 : 10 }}>
      {lines.map((l, i) => <div key={i}>{l}</div>)}
    </div>
  );
}

const TYPE ='var(--font-typewriter), "Courier New", monospace';
const ANTON = 'var(--font-anton), Impact, sans-serif';

function Pic({ src, posY, filter, style, tall }: { src: string | null; posY: number; filter?: string; style?: React.CSSProperties; tall?: boolean }) {
  const u = imgUrl(src, tall ? 'h632' : 'w1280');
  if (!u) return null;
  return <img src={proxied(u)!} alt="" crossOrigin="anonymous" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `50% ${posY}%`, filter, ...style }} />;
}

function Quotes({ quotes, color, accent, font, size = 34 }: { quotes: CriticNote[]; color: string; accent: string; font: string; size?: number }) {
  const s = quotes.length > 2 ? size * 0.8 : size;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 34 }}>
      {quotes.map((q, i) => (
        <div key={i} style={{ borderLeft: `6px solid ${accent}`, paddingLeft: 26 }}>
          <div style={{ fontFamily: font, fontSize: q.text.length > 220 ? s * 0.82 : s, lineHeight: 1.35, color }}>“{q.text.replace(/^["“]|["”]$/g, '')}”</div>
          <div style={{ fontFamily: font, fontSize: 24, marginTop: 10, color: accent, fontWeight: 700 }}>— {q.who ? `${q.who} · ` : ''}{q.source}</div>
        </div>
      ))}
    </div>
  );
}

function Verdict({ praised, criticised, color, accent, font }: { praised: string[]; criticised: string[]; color: string; accent: string; font: string }) {
  const col = (title: string, items: string[], mark: string) => (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ fontFamily: font, fontSize: 34, fontWeight: 800, color: accent, letterSpacing: 2 }}>{title}</div>
      {items.length ? items.map((t, i) => <div key={i} style={{ fontFamily: font, fontSize: 32, lineHeight: 1.3, color }}>{mark} {t}</div>) : <div style={{ fontFamily: font, fontSize: 28, color, opacity: 0.6 }}>—</div>}
    </div>
  );
  return <div style={{ display: 'flex', gap: 48 }}>{col('PRAISED', praised, '＋')}{col('CRITICISED', criticised, '－')}</div>;
}

/** One slide of the character carousel, at full size (1080×1350) — scale it outside for previews. */
export const CharSlideView = React.forwardRef<HTMLDivElement, { slide: CharSlide; design: CharDesign; theme: PostTheme; x: SlideExtras }>(
  function CharSlideView({ slide, design, theme, x }, ref) {
    if (slide.kind) return <CharSpecialSlide ref={ref} slide={slide} design={design} theme={theme} x={x} />;
    // the ending in one of the desks' ending designs: your question as the main line, your follow line as the second
    if (slide.id === 'end' && slide.outro) {
      return (
        <div ref={ref}>
          <OutroSlide design={slide.outro} backdrop={slide.outroBg || resolveBackdrop('auto', `${x.profile.character}|${slide.outro}`, 'outro')}
            line={slide.heading} sub={slide.body} brand={{ handle: x.handle, accent: theme.accent }} theme={theme} />
        </div>
      );
    }
    // a template other than the design's own layout (not for the critics / verdict / actor slides)
    if (slide.layout && slide.layout !== 'standard' && !['critics', 'verdict', 'actor'].includes(slide.id)) return <LayoutSlide ref={ref} slide={slide} design={design} theme={theme} x={x} />;
    if (slide.id === 'cover' && x.coverLib) return <CoverArt ref={ref} spec={x.coverLib.spec} domain={DOMAINS.character} c={{ ...x.coverLib.c, swipe: !!x.swipe }} />;
    const { profile: p } = x;

    const isActor = slide.id === 'actor';
    const body = slide.body;
    const rich = slide.id === 'critics' ? <Quotes quotes={x.quotes} color={design === 'dossier' ? '#2b2118' : design === 'noir' ? '#eee' : theme.text} accent={design === 'dossier' ? '#b3261e' : theme.accent} font={design === 'dossier' ? TYPE : theme.bodyFont} />
      : slide.id === 'verdict' ? <Verdict praised={x.praised} criticised={x.criticised} color={design === 'dossier' ? '#2b2118' : design === 'noir' ? '#eee' : theme.text} accent={design === 'dossier' ? '#b3261e' : theme.accent} font={design === 'dossier' ? TYPE : theme.bodyFont} />
        : null;
    /** text-first layout: the critics / verdict slides, or a long text (a list of facts or traits) */
    const full = !!rich || (slide.id !== 'cover' && !isActor && body.length > 300);
    const known = isActor && x.knownLine;
    // no "05 / 16" counters on the slides — Instagram shows its own, and they'd go stale when slides move
    const chapter = slide.kicker.match(/\d{1,2}/)?.[0]?.padStart(2, '0');

    if (design === 'noir') {
      const ink = '#f2f2f2';
      return (
        <div ref={ref} style={{ width: SLIDE_W, height: SLIDE_H, position: 'relative', overflow: 'hidden', background: '#0a0a0a' }}>
          <div style={{ position: 'absolute', inset: 0 }}><Pic src={slide.image} posY={slide.posY} tall={isActor} filter="grayscale(1) contrast(1.15) brightness(0.9)" /></div>
          <div style={{ position: 'absolute', inset: 0, background: slide.id === 'cover' ? 'linear-gradient(180deg, rgba(0,0,0,0.15) 0%, rgba(0,0,0,0.25) 45%, rgba(0,0,0,0.94) 78%)' : full ? 'rgba(0,0,0,0.84)' : 'linear-gradient(180deg, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0.55) 40%, rgba(0,0,0,0.95) 72%)' }} />
          {slide.id !== 'cover' && chapter && <div style={{ position: 'absolute', top: 40, left: 56, fontFamily: ANTON, fontSize: 200, lineHeight: 1, color: theme.accent, opacity: 0.92 }}>{chapter}</div>}
          {slide.id === 'cover' && x.spoiler && <div style={{ position: 'absolute', top: 56, left: 56, fontFamily: theme.bodyFont, fontSize: 26, fontWeight: 800, letterSpacing: 4, color: '#000', background: theme.accent, padding: '8px 18px' }}>⚠ SPOILERS</div>}
          <div style={{ position: 'absolute', left: 56, right: 72, bottom: slide.id === 'cover' && x.swipe ? 190 : 120, top: full ? 290 : undefined, display: 'flex', flexDirection: 'column', gap: 22, justifyContent: full ? 'flex-start' : 'flex-end' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <span style={{ width: 70, height: 6, background: theme.accent }} />
              <span style={{ fontFamily: theme.bodyFont, fontSize: 28, fontWeight: 800, letterSpacing: 7, color: theme.accent }}>{slide.kicker}</span>
            </div>
            {slide.heading && <div style={{ fontFamily: ANTON, textTransform: 'uppercase', fontSize: headSize(slide.heading, slide.id === 'cover' ? 150 : 96), lineHeight: 0.95, color: ink, letterSpacing: 1 }}>{slide.heading}</div>}
            {rich}
            {!rich && body && <Body text={body} list={full} style={{ fontFamily: theme.bodyFont, fontSize: full ? listSize(body, 40) : fit(body, 42, 36, 31), lineHeight: 1.35, color: '#d9d9d9', maxWidth: 960 }} />}
            {known && <div style={{ fontFamily: theme.bodyFont, fontSize: 28, color: theme.accent, lineHeight: 1.35 }}>{x.knownLine}</div>}
          </div>
          {slide.id === 'cover' && x.swipe && <SwipeCue design="noir" accent={theme.accent} />}
          <div style={{ position: 'absolute', left: 56, right: 56, bottom: 44, display: 'flex', justifyContent: 'space-between', fontFamily: theme.bodyFont, fontSize: 26, fontWeight: 700, color: '#bbb' }}>
            <span>{x.handle}</span><span>{slide.credit || p.film.title.toUpperCase()}</span>
          </div>
        </div>
      );
    }

    if (design === 'dossier') {
      const ink = '#2b2118';
      const red = '#b3261e';
      const photoTall = isActor;
      return (
        <div ref={ref} style={{ width: SLIDE_W, height: SLIDE_H, position: 'relative', overflow: 'hidden', background: '#e9dfc7', backgroundImage: 'repeating-linear-gradient(0deg, transparent 0 47px, rgba(60,40,20,0.08) 47px 48px), radial-gradient(ellipse at 30% 20%, rgba(255,255,255,0.35), transparent 60%), radial-gradient(ellipse at 80% 90%, rgba(120,80,30,0.18), transparent 55%)' }}>
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 92, background: '#cdbf9e', borderBottom: `3px solid ${ink}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 56px', fontFamily: TYPE, fontSize: 28, color: ink }}>
            <span>CASE FILE · {p.film.title.toUpperCase()}{p.film.year ? ` (${p.film.year})` : ''}</span>
          </div>
          {!full && (
            <div style={{ position: 'absolute', top: 150, left: photoTall ? 300 : 110, width: photoTall ? 480 : 860, height: photoTall ? 600 : 560, background: '#fff', padding: 18, paddingBottom: 60, boxShadow: '0 18px 40px rgba(40,25,10,0.35)', transform: `rotate(${slide.id === 'cover' ? -2.5 : x.n % 2 ? 1.6 : -1.4}deg)` }}>
              <div style={{ width: '100%', height: '100%', overflow: 'hidden', background: '#ddd' }}><Pic src={slide.image} posY={slide.posY} tall={isActor} filter="sepia(0.35) contrast(1.05)" /></div>
              <div style={{ position: 'absolute', top: -26, left: 70, width: 46, height: 110, border: '7px solid #8d8d8d', borderRadius: 24 }} />
              <div style={{ position: 'absolute', bottom: 12, left: 20, fontFamily: TYPE, fontSize: 24, color: ink }}>{isActor ? p.actor.name : p.character}</div>
            </div>
          )}
          {slide.id === 'cover' && <div style={{ position: 'absolute', top: 560, right: 70, transform: 'rotate(-14deg)', border: `8px solid ${red}`, color: red, fontFamily: TYPE, fontSize: 64, padding: '4px 26px', opacity: 0.85, letterSpacing: 6 }}>{x.spoiler ? 'SPOILERS' : 'CLASSIFIED'}</div>}
          {slide.id === 'end' && <div style={{ position: 'absolute', top: 600, right: 80, transform: 'rotate(-10deg)', border: `8px solid ${red}`, color: red, fontFamily: TYPE, fontSize: 58, padding: '4px 24px', opacity: 0.85 }}>CASE CLOSED</div>}
          <div style={{ position: 'absolute', left: 80, right: 80, top: full ? 150 : photoTall ? 800 : 770, bottom: slide.id === 'cover' && x.swipe ? 180 : 110, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ fontFamily: TYPE, fontSize: 30, color: red, letterSpacing: 3 }}>{slide.kicker}</div>
            {slide.heading && <div style={{ fontFamily: TYPE, fontSize: headSize(slide.heading, slide.id === 'cover' ? 96 : 66), lineHeight: 1.05, color: ink }}>{slide.heading}</div>}
            {rich}
            {!rich && body && <Body text={body} list={full} style={{ fontFamily: TYPE, fontSize: full ? listSize(body, 36) : fit(body, 36, 31, 27), lineHeight: 1.4, color: ink }} />}
            {known && <div style={{ fontFamily: TYPE, fontSize: 25, color: red, lineHeight: 1.35 }}>{x.knownLine}</div>}
          </div>
          {slide.id === 'cover' && x.swipe && <SwipeCue design="dossier" accent={theme.accent} />}
          <div style={{ position: 'absolute', left: 80, right: 80, bottom: 40, fontFamily: TYPE, fontSize: 26, color: ink, display: 'flex', justifyContent: 'space-between' }}>
            <span>{x.handle}</span><span>{slide.credit ? slide.credit.toUpperCase() : `SUBJECT: ${p.character.toUpperCase()}`}</span>
          </div>
        </div>
      );
    }

    // spotlight (theme colours and fonts)
    const cover = slide.id === 'cover';
    return (
      <div ref={ref} style={{ width: SLIDE_W, height: SLIDE_H, position: 'relative', overflow: 'hidden', background: frameBackground(theme) }}>
        {full ? (
          <div style={{ position: 'absolute', inset: 0, opacity: 0.22 }}><Pic src={slide.image} posY={slide.posY} filter={theme.imageFilter} /></div>
        ) : isActor ? (
          <div style={{ position: 'absolute', top: 110, left: 290, width: 500, height: 620, borderRadius: 28, overflow: 'hidden', border: `6px solid ${theme.accent}` }}><Pic src={slide.image} posY={slide.posY} tall /></div>
        ) : (
          <>
            <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: cover ? SLIDE_H : 820, overflow: 'hidden' }}><Pic src={slide.image} posY={slide.posY} filter={theme.imageFilter} /></div>
            <div style={{ position: 'absolute', left: 0, right: 0, top: 560, height: cover ? 790 : 262, background: `linear-gradient(180deg, transparent, ${cover ? theme.bg[1] : theme.bg[0]})` }} />
          </>
        )}
        {cover && x.spoiler && <div style={{ position: 'absolute', top: 56, left: 56, fontFamily: theme.bodyFont, fontSize: 26, fontWeight: 800, letterSpacing: 4, color: theme.bg[0], background: theme.accent, padding: '8px 18px', borderRadius: 8 }}>⚠ SPOILERS</div>}
        <div style={{ position: 'absolute', left: 64, right: 64, top: full ? 120 : isActor ? 770 : cover ? undefined : 830, bottom: cover ? (x.swipe ? 200 : 130) : 110, display: 'flex', flexDirection: 'column', gap: 18, alignItems: cover || isActor ? 'center' : 'flex-start', textAlign: cover || isActor ? 'center' : 'left', justifyContent: cover ? 'flex-end' : 'flex-start' }}>
          <div style={{ fontFamily: theme.bodyFont, fontSize: 30, fontWeight: 800, letterSpacing: 7, color: theme.accent }}>{slide.kicker}</div>
          {slide.heading && <div style={{ ...titleStyle(theme, headSize(slide.heading, cover ? 128 : 76)), maxWidth: 952 }}>{slide.heading}</div>}
          {rich}
          {!rich && body && <Body text={body} list={full} style={{ fontFamily: theme.bodyFont, fontSize: full ? listSize(body, 40) : fit(body, 40, 34, 30), lineHeight: 1.35, color: theme.text, opacity: 0.92, maxWidth: 952 }} />}
          {known && <div style={{ fontFamily: theme.bodyFont, fontSize: 27, color: theme.accent, lineHeight: 1.35 }}>{x.knownLine}</div>}
        </div>
        {textureLayers(theme).map((s, i) => <div key={i} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...s }} />)}
        {cover && x.swipe && <SwipeCue design="spotlight" accent={theme.accent} />}
        <div style={{ position: 'absolute', left: 56, right: 56, bottom: 40, display: 'flex', justifyContent: 'space-between', fontFamily: theme.bodyFont, fontSize: 26, fontWeight: 700, color: theme.text, opacity: 0.85 }}>
          <span style={{ color: theme.accent }}>{x.handle}</span><span>{slide.credit || p.film.title}</span>
        </div>
      </div>
    );
  },
);

function CharSignature({ accent, handle }: { accent: string; handle: string }) {
  const [sig] = useSignature();
  return <SignatureCard sig={sig} handle={handle} accent={accent} />;
}

/**
 * The Reel maker's kinds as character slides: a hook / question opener, a comment poll (numbered answers),
 * your verdict (big) and your signature card. Follows the design: Noir = black & white, Dossier = paper, Spotlight = theme.
 */
const CharSpecialSlide = React.forwardRef<HTMLDivElement, { slide: CharSlide; design: CharDesign; theme: PostTheme; x: SlideExtras }>(
  function CharSpecialSlide({ slide, design, theme, x }, ref) {
    if (slide.kind === 'signature') return <div ref={ref}><CharSignature accent={theme.accent} handle={x.handle} /></div>;
    const paper = design === 'dossier';
    const ink = paper ? '#2b2118' : '#fff';
    const accent = paper ? '#b3261e' : theme.accent;
    const font = paper ? TYPE : theme.bodyFont;
    const headFont = design === 'noir' ? ANTON : paper ? TYPE : undefined;
    const lines = slide.body.split('\n').map(l => l.trim()).filter(Boolean);
    const hide = slide.kind === 'hook' && slide.mystery;
    const u = imgUrl(slide.image, 'w1280');
    const head: React.CSSProperties = headFont
      ? { fontFamily: headFont, fontSize: headSize(slide.heading, 110), lineHeight: 1.02, color: ink, textTransform: design === 'noir' ? 'uppercase' : undefined }
      : { ...titleStyle(theme, headSize(slide.heading, 104)), lineHeight: 1.05 };
    return (
      <div ref={ref} style={{ width: SLIDE_W, height: SLIDE_H, position: 'relative', overflow: 'hidden', background: paper ? '#e9dfc7' : design === 'noir' ? '#0a0a0a' : frameBackground(theme), color: ink }}>
        {u && !paper && (
          <img src={proxied(u)!} alt="" crossOrigin="anonymous" style={{ position: 'absolute', inset: hide ? -160 : -60, width: SLIDE_W + (hide ? 320 : 120), height: SLIDE_H + (hide ? 320 : 120), objectFit: 'cover', objectPosition: `50% ${slide.posY}%`,
            filter: `${design === 'noir' ? 'grayscale(1) ' : ''}blur(${hide ? 70 : slide.kind === 'hook' ? 6 : 30}px) brightness(${hide ? 0.3 : slide.kind === 'hook' ? 0.42 : 0.3})` }} />
        )}
        {!paper && textureLayers(theme).map((st, i) => <div key={i} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...st }} />)}
        <div style={{ position: 'absolute', left: 72, right: 72, top: 110, bottom: 130, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 36 }}>
          {slide.kicker && <div style={{ fontFamily: font, fontSize: 30, fontWeight: 800, letterSpacing: 6, color: accent }}>{slide.kicker}</div>}
          {slide.heading && <div style={{ ...head, maxWidth: 936 }}>{slide.heading}</div>}
          {slide.kind === 'hook' && lines.length > 0 && <div style={{ fontFamily: font, fontSize: 40, fontWeight: 800, padding: '14px 38px', borderRadius: 999, background: accent, color: paper ? '#fff' : '#111' }}>{lines.join(' ')}</div>}
          {slide.kind === 'rating' && lines.length > 0 && <div style={{ fontFamily: font, fontSize: 96, fontWeight: 800, letterSpacing: 8, color: accent }}>{lines.join(' ')}</div>}
          {slide.kind === 'poll' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24, width: '100%' }}>
              {lines.map((l, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 26, fontFamily: font, fontSize: 46, fontWeight: 700, padding: '20px 34px', borderRadius: 28, border: `4px solid ${accent}`, background: paper ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.3)', textAlign: 'left', color: ink }}>
                  <span style={{ flexShrink: 0, width: 72, height: 72, borderRadius: '50%', background: accent, color: paper ? '#fff' : '#111', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900 }}>{i + 1}</span>
                  <span>{l}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div style={{ position: 'absolute', left: 64, right: 64, bottom: 44, display: 'flex', justifyContent: 'space-between', fontFamily: font, fontSize: 26, fontWeight: 700, color: ink, opacity: 0.85 }}>
          <span style={{ color: accent }}>{x.handle}</span><span>{hide ? '' : x.profile.film.title}</span>
        </div>
      </div>
    );
  },
);
