'use client';
/* eslint-disable @next/next/no-img-element -- rasterised by html-to-image */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toJpeg } from '@/lib/snapshot';
import { ChevronDown, ChevronUp, Loader2, Sparkles, Upload, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { postLines, preLines } from '@/lib/reelIntros';
import { posterUrl, proxied } from '@/lib/ott';
import { COVER_TEMPLATES, TEMPLATE_GROUPS, TPL_PAYOFF, TemplateCover, TemplateEditor, TplEdit, templateOf, tplFits } from './CoverTemplates';
import { SceneCover, SceneEditor, SceneGallery, namesFilm, type SceneEdit } from '@/covers/SceneCover';
import { SCENES, sceneById, sceneFor, themeFor, type Scene } from '@/covers/scenes';
import { ReelCtx, ctxFromFilms, mysteryFits } from '@/lib/reelContext';
import { Hook, MOOD_LOOK, Payoff, ReelFilm, Tease as TeaseIdea, defaultVerdict, endingIdeas, genreMood, hookIdeas, mysteryHooks, subLine, teaseIdeas, whereLine, filmRef } from '@/lib/reelHooks';

/** a built-in design, or one of the 50+ cover templates ("tpl-quiz-1" …) */
export type CoverStyle = 'question' | 'bold' | 'split' | 'frame' | 'ticket' | 'neon' | 'magazine' | 'polaroid' | 'mystery' | `tpl-${string}` | `sc:${string}`;
/** a theme cover (drawn, never a film's poster) */
export const sceneOf = (s: string) => (s.startsWith('sc:') ? sceneById(s.slice(3)) : null);
/** built-in designs that put the film's poster or name on the cover */
const SHOWS_FILM: CoverStyle[] = ['question', 'bold', 'split', 'frame', 'ticket', 'neon', 'magazine', 'polaroid'];
/** films stay a secret on every cover; only a person, a character or a news story is named (that's what the post is about) */
export const keepsSecret = (c: ReelCtx) => c.desk !== 'trend' && c.desk !== 'character' && !c.person;
/** covers that hide the film (its name is revealed at the end) */
const isMysteryStyle = (s: CoverStyle) => s === 'mystery' || !!templateOf(s)?.mystery;
export type EndStyle = 'dontmiss' | 'watchlist';
type Mode = 'over' | 'add';

interface Prefs {
  coverOn: boolean; coverStyle: CoverStyle; coverSecs: number; coverMode: Mode;
  endOn: boolean; endStyle: EndStyle; endSecs: number; endMode: Mode; follow: string;
  /** a tag on the cover that promises something at the end ("My rating at the end ⭐") — '' = the best one for this Reel */
  tease: boolean; teaseText: string;
  /** more cover designs: one more version of the Reel with each (compare, pick the best) */
  versions: CoverStyle[];
  /** a slide before the cover (a question) and after it (the promise) — '' text = the genre's first line */
  preOn: boolean; postOn: boolean; preText: string; postText: string; preStyle: IntroStyle; postStyle: IntroStyle; introSecs: number;
  /** their own lengths, set on the timeline (else both take introSecs) */
  preSecs?: number; postSecs?: number;
  /** your changes to each cover template (words, shown parts, theme, size) */
  tplEdits?: Record<string, TplEdit>;
  /** the cover design for list posts (Top 5 …) — kept apart from the one for single films */
  coverStyleList?: CoverStyle;
  /** your changes to this post's theme cover */
  scene?: SceneEdit;
}
const DEFAULT: Prefs = { coverOn: true, coverStyle: 'question', coverSecs: 2, coverMode: 'over', endOn: true, endStyle: 'dontmiss', endSecs: 2.5, endMode: 'over', follow: 'Follow for more 🎬', tease: true, teaseText: '', versions: [], preOn: false, postOn: false, preText: '', postText: '', preStyle: 'punch', postStyle: 'progress', introSecs: 2.2 };
/** the old fixed tags promised nothing — they now mean "pick the best one" */
const OLD_TEASES = ['Watch till the end 👀', 'Kadaisi varaikkum paarunga 👀', 'Don’t skip — wait for it 👀'];
const KEY = 'reelBookends.v1';
/** a length set on the timeline shows in the list too */
const withOwn = (list: number[], v: number) => (list.includes(v) ? list : [...list, v].sort((a, b) => a - b));
/** the words you pick or write belong to ONE post (a line for an action film must not land on a list of five) */
const WORDS_KEY = 'reelBookends.words.v1:';
type Words = Partial<Pick<Prefs, 'preText' | 'postText' | 'teaseText' | 'scene'>> & { tplWords?: Record<string, TplEdit>; /** the theme cover picked for this post ('' = a design from your list) */ cover?: string; hook?: Hook | null };
const WORD_PARTS = ['kicker', 'head', 'foot', 'center', 'clues'] as const;
/** a template edit split in two: its words (this post) and its look (theme, size, hidden parts — every post) */
const splitEdit = (e: TplEdit) => {
  const words: TplEdit = {};
  const look: TplEdit = {};
  for (const [k, v] of Object.entries(e) as Array<[keyof TplEdit, unknown]>) {
    if ((WORD_PARTS as readonly string[]).includes(k)) Object.assign(words, { [k]: v });
    else Object.assign(look, { [k]: v });
  }
  return { words, look };
};
/** Built-in cover designs that fit this Reel: the cinema ticket only for cinema, the mystery only where a guess makes sense. */
const styleFits = (s: CoverStyle, ctx: ReelCtx, films: ReelFilm[]) => {
  if (s.startsWith('sc:')) return !!sceneOf(s);
  if (keepsSecret(ctx) && SHOWS_FILM.includes(s)) return false;
  if (s === 'ticket') return ctx.desk === 'cinema' && ctx.angle !== 'leaving';
  if (s === 'mystery') return mysteryFits(ctx);
  const t = templateOf(s);
  if (t?.layout === 'blurframe' && keepsSecret(ctx)) return false; // it is the film's poster, blurred
  return t ? tplFits(t, ctx, films) : true;
};

/** What the Reel maker gets back: the cards as JPEGs + how to place them (null = both off). */
export interface BookendCards {
  cover: Blob | null; end: Blob | null; options: { coverSecs: number; coverMode: Mode; endSecs: number; endMode: Mode };
  /** the design's name, and the other versions (another cover design each — its own ending when it promises something else) */
  label?: string;
  versions?: Array<{ label: string; cover: Blob | null; end: Blob | null }>;
}
export interface BookendControl {
  build: () => Promise<BookendCards | null>;
  /** the slides before / after the cover (with the cover between them) — they go into the Reel itself; null = none */
  buildIntro?: () => Promise<IntroCards | null>;
  /** the cover / ending as set now, and a change to them (from the timeline) */
  state?: () => CardEdit;
  put?: (p: CardEdit) => void;
}
export type CardEdit = Partial<Pick<Prefs, 'coverOn' | 'endOn' | 'preOn' | 'postOn' | 'coverSecs' | 'endSecs' | 'preSecs' | 'postSecs' | 'coverMode' | 'endMode' | 'preText' | 'postText' | 'coverStyle' | 'scene' | 'teaseText'>> & { /** the cover editor's changes (its design and words too) */ sceneEdit?: SceneEdit; hook?: Hook | null; endText?: string | null };
export interface IntroCards { pre: Blob | null; cover: Blob | null; post: Blob | null; end?: Blob | null; secs: number; coverSecs: number }

/* ───────────── pre-cover / post-cover slides ───────────── */
export type IntroStyle = 'punch' | 'chat' | 'poster' | 'progress';
const INTRO_STYLES: Array<{ id: IntroStyle; label: string }> = [
  { id: 'punch', label: 'Big words' }, { id: 'chat', label: 'Chat message' }, { id: 'poster', label: 'On the poster' }, { id: 'progress', label: 'The reveal is coming' },
];
export interface IntroProps { kind: 'pre' | 'post'; style: IntroStyle; text: string; films: ReelFilm[]; bg: string | null; accent: string; handle: string; /** mystery Reel: never show the film */ hide?: boolean }

/** A slide before the cover (a question) or after it (the promise), 1080×1920 — text in the middle 1080×1440. */
export function IntroCard({ kind, style, text, films, bg, accent, handle, hide }: IntroProps) {
  const look = MOOD_LOOK[genreMood(films.length === 1 ? films[0].genres : '')];
  const ac = films.length === 1 && look.label ? look.accent : accent;
  const base: React.CSSProperties = { width: W, height: H, position: 'relative', overflow: 'hidden', background: '#000', color: '#fff', fontFamily: 'var(--font-poppins), "Segoe UI", sans-serif' };
  const big: React.CSSProperties = { fontFamily: look.font, textTransform: look.upper ? 'uppercase' : 'none', lineHeight: 1.06, letterSpacing: look.upper ? 1 : 0, wordBreak: 'break-word' };
  const kicker = kind === 'pre' ? 'BE HONEST…' : 'STAY TILL THE END';
  const back = bg && <img src={bg} alt="" style={{ position: 'absolute', inset: hide ? -140 : -60, width: W + (hide ? 280 : 120), height: H + (hide ? 280 : 120), objectFit: 'cover', filter: hide ? 'blur(60px) brightness(0.3)' : 'blur(26px) brightness(0.35) saturate(1.2)' }} />;
  const hdl = handle && <div style={{ position: 'absolute', left: 0, right: 0, top: 1600, textAlign: 'center', fontSize: 34, fontWeight: 800, opacity: 0.75 }}>{handle}</div>;

  if (style === 'chat') {
    const me = (handle || '@me').replace(/^@/, '');
    return (
      <div style={{ ...base, background: '#0b0d12' }}>
        {back}
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(8,10,16,0.55)' }} />
        <div style={{ position: 'absolute', left: 70, right: 70, top: 300, height: 1240, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 26 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            <div style={{ width: 96, height: 96, borderRadius: 48, background: ac, color: '#000', fontSize: 50, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{me[0]?.toUpperCase()}</div>
            <div style={{ fontSize: 38, fontWeight: 800 }}>{me}<div style={{ fontSize: 28, fontWeight: 500, opacity: 0.6 }}>{kind === 'pre' ? 'just now' : 'typing…'}</div></div>
          </div>
          <div style={{ alignSelf: kind === 'pre' ? 'flex-start' : 'flex-end', maxWidth: 860, background: kind === 'pre' ? '#f1f5f9' : ac, color: '#0b0d12', borderRadius: kind === 'pre' ? '12px 46px 46px 46px' : '46px 12px 46px 46px', padding: '40px 46px', fontSize: Math.max(52, Math.min(84, 2900 / Math.max(18, text.length))), fontWeight: 800, lineHeight: 1.2, boxShadow: '0 20px 50px rgba(0,0,0,0.5)' }}>{text}</div>
          <div style={{ alignSelf: kind === 'pre' ? 'flex-start' : 'flex-end', display: 'flex', gap: 12, padding: '18px 30px', borderRadius: 40, background: 'rgba(255,255,255,0.12)' }}>
            {[0, 1, 2].map(i => <div key={i} style={{ width: 20, height: 20, borderRadius: 10, background: '#fff', opacity: 0.4 + i * 0.25 }} />)}
          </div>
        </div>
      </div>
    );
  }
  if (style === 'poster') {
    return (
      <div style={base}>
        {back}
        <div style={{ position: 'absolute', left: 80, right: 80, top: '50%', transform: 'translateY(-50%)', padding: '60px 50px', border: `6px solid ${ac}`, borderRadius: 30, background: 'rgba(0,0,0,0.55)', textAlign: 'center', boxShadow: `0 0 70px ${look.glow}` }}>
          <div style={{ fontSize: 32, letterSpacing: 10, fontWeight: 800, color: ac, marginBottom: 22 }}>{kicker}</div>
          <div style={{ ...big, fontSize: sizeFor(text, 120, 820) }}>{text}</div>
        </div>
        {hdl}
      </div>
    );
  }
  if (style === 'progress') {
    return (
      <div style={{ ...base, background: `radial-gradient(circle at 50% 40%, ${look.glow} 0%, #050505 65%)` }}>
        <div style={{ position: 'absolute', left: 80, right: 80, top: 300, height: 980, display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'center' }}>
          <div style={{ fontSize: 32, letterSpacing: 10, fontWeight: 800, color: ac, marginBottom: 30 }}>{kind === 'pre' ? 'QUESTION' : 'THE REVEAL IS COMING'}</div>
          <div style={{ ...big, fontSize: sizeFor(text, 130, 900), textShadow: `0 0 40px ${look.glow}` }}>{text}</div>
        </div>
        <div style={{ position: 'absolute', left: 110, right: 110, top: 1330 }}>
          <div style={{ height: 14, borderRadius: 7, background: 'rgba(255,255,255,0.18)', position: 'relative' }}>
            <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: kind === 'pre' ? '12%' : '28%', borderRadius: 7, background: ac }} />
            <div style={{ position: 'absolute', right: -10, top: -23, width: 60, height: 60, borderRadius: 30, background: '#fff', color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30, fontWeight: 900 }}>?</div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 26, fontSize: 28, fontWeight: 700, opacity: 0.7 }}><span>now</span><span>the reveal ▶</span></div>
        </div>
        {hdl}
      </div>
    );
  }
  // punch: big words on the genre's colours
  return (
    <div style={{ ...base, background: `linear-gradient(160deg, #050505 0%, ${look.glow} 55%, #050505 100%)` }}>
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 30%, rgba(0,0,0,0.7) 100%)' }} />
      <div style={{ position: 'absolute', left: 70, right: 70, top: 300, height: 1240, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
        <div style={{ display: 'inline-block', fontSize: 34, letterSpacing: 8, fontWeight: 900, color: '#000', background: ac, padding: '10px 28px', borderRadius: 10, marginBottom: 40 }}>{kicker}</div>
        <div style={{ ...big, fontSize: sizeFor(text, 150, 920), textShadow: '0 8px 30px rgba(0,0,0,0.8)' }}>{text}</div>
        <div style={{ width: 220, height: 10, borderRadius: 5, background: ac, margin: '44px auto 0' }} />
      </div>
      {hdl}
    </div>
  );
}

const COVER_STYLES: Array<{ id: CoverStyle; label: string }> = [
  { id: 'question', label: 'Question' }, { id: 'bold', label: 'Bold poster' }, { id: 'split', label: 'Split' }, { id: 'frame', label: 'Cinematic' },
  { id: 'ticket', label: '🎟 Cinema ticket — “admit one”' }, { id: 'neon', label: '💡 Neon sign' },
  { id: 'magazine', label: '📰 Magazine cover' }, { id: 'polaroid', label: '📸 Polaroids' },
  { id: 'mystery', label: '🕵 Mystery — hides the film; its name is revealed at the end' },
];
const END_STYLES: Array<{ id: EndStyle; label: string }> = [{ id: 'dontmiss', label: 'Don’t miss it' }, { id: 'watchlist', label: 'Watchlist' }];

const W = 1080;
const H = 1920;
const img = (p?: string | null) => proxied(posterUrl(p, 'w780'));
/** Font size for a line: smaller for long lines, and small enough that its longest word fits the card's width (wide fonts too). */
const sizeFor = (t: string, big: number, width = 940) => {
  const byLength = t.length <= 16 ? big : t.length <= 26 ? big * 0.82 : t.length <= 40 ? big * 0.66 : big * 0.54;
  const longest = Math.max(1, ...t.split(/\s+/).map(w => [...w].length));
  return Math.min(byLength, width / (longest * 0.72));
};

interface CardProps { films: ReelFilm[]; hook: Hook; bg: string | null; accent: string; handle: string; /** "Watch till the end 👀" tag at the top */ tease?: string; /** your edits of a cover template */ tplEdit?: TplEdit | null; /** your edits of a theme cover */ scene?: SceneEdit; /** never a film's poster or name */ secret?: boolean }

function Tease({ text, color }: { text?: string; color: string }) {
  if (!text) return null;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 150, display: 'flex', justifyContent: 'center', zIndex: 5 }}>
      <div style={{ background: color, color: '#000', fontWeight: 900, fontSize: 42, padding: '12px 38px', borderRadius: 999, boxShadow: '0 10px 30px rgba(0,0,0,0.6)', letterSpacing: 0.5 }}>{text}</div>
    </div>
  );
}

/** Posters of several films, fanned out (or one big poster). */
function Posters({ films, w, rotate = true }: { films: ReelFilm[]; w: number; rotate?: boolean }) {
  const list = films.filter(f => f.poster).slice(0, 4);
  if (!list.length) return null;
  if (list.length === 1) {
    return <img src={img(list[0].poster) || ''} alt="" style={{ width: w, height: w * 1.5, objectFit: 'cover', borderRadius: 28, boxShadow: '0 30px 80px rgba(0,0,0,0.75)', transform: rotate ? 'rotate(-2.5deg)' : undefined, border: '6px solid rgba(255,255,255,0.9)' }} />;
  }
  const pw = w * 0.62;
  return (
    <div style={{ position: 'relative', width: w * 1.5, height: pw * 1.5 + 40 }}>
      {list.map((f, i) => {
        const k = i - (list.length - 1) / 2;
        return <img key={i} src={img(f.poster) || ''} alt="" style={{ position: 'absolute', left: `calc(50% - ${pw / 2}px + ${k * pw * 0.55}px)`, top: Math.abs(k) * 22, width: pw, height: pw * 1.5, objectFit: 'cover', borderRadius: 22, transform: `rotate(${k * 6}deg)`, boxShadow: '0 24px 60px rgba(0,0,0,0.7)', border: '5px solid #fff', zIndex: 10 - Math.abs(Math.round(k)) }} />;
      })}
    </div>
  );
}

function Chips({ films, color }: { films: ReelFilm[]; color: string }) {
  const g = (films[0]?.genres || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 3);
  if (films.length > 1 || !g.length) return null;
  return (
    <div style={{ display: 'flex', gap: 14, justifyContent: 'center', flexWrap: 'wrap' }}>
      {g.map(x => <span key={x} style={{ border: `3px solid ${color}`, color, borderRadius: 999, padding: '6px 26px', fontSize: 34, fontWeight: 800 }}>{x}</span>)}
    </div>
  );
}

/** The hook cover, 1080×1920. Text stays inside the middle 1080×1440 (what Instagram shows in the profile grid). */
export function HookCover(p: CardProps & { style: CoverStyle }) {
  // a cover template has its own words and theme (its own top line — no extra tag)
  const scene = sceneOf(p.style);
  if (scene) return <SceneCover scene={scene} edit={p.scene} kicker={p.tease} head={p.hook.text} sub={p.hook.sub} handle={p.handle} tall />;
  const tpl = templateOf(p.style);
  if (tpl) return <TemplateCover tpl={tpl} films={p.films} bg={p.bg} handle={p.handle} edit={p.tplEdit} secret={p.secret} />;
  const look = MOOD_LOOK[genreMood(p.films.length === 1 ? p.films[0].genres : '')];
  return <div style={{ position: 'relative', width: W, height: H }}><CoverBody {...p} /><Tease text={p.tease} color={p.films.length === 1 && look.label ? look.accent : p.accent} /></div>;
}

function CoverBody({ style, films, hook, bg, accent, handle }: CardProps & { style: CoverStyle }) {
  const look = MOOD_LOOK[genreMood(films.length === 1 ? films[0].genres : '')];
  const ac = films.length === 1 && look.label ? look.accent : accent;
  const title = films.length === 1 ? films[0].title : '';
  const hookStyle: React.CSSProperties = { fontFamily: look.font, textTransform: look.upper ? 'uppercase' : 'none', lineHeight: 1.04, letterSpacing: look.upper ? 1 : 0, wordBreak: 'break-word' };
  const base: React.CSSProperties = { width: W, height: H, position: 'relative', overflow: 'hidden', background: '#000', color: '#fff', fontFamily: 'var(--font-poppins), "Segoe UI", sans-serif' };
  const blurBg = bg && <img src={bg} alt="" style={{ position: 'absolute', inset: -60, width: W + 120, height: H + 120, objectFit: 'cover', filter: 'blur(30px) brightness(0.42) saturate(1.2)' }} />;
  const fullBg = bg && <img src={bg} alt="" style={{ position: 'absolute', inset: 0, width: W, height: H, objectFit: 'cover' }} />;
  const sub = hook.sub && <div style={{ fontSize: 40, fontWeight: 600, fontStyle: 'italic', opacity: 0.9, lineHeight: 1.25 }}>{hook.sub}</div>;
  const hdl = handle && <div style={{ fontSize: 34, fontWeight: 800, opacity: 0.85, marginTop: 10 }}>{handle}</div>;

  if (style === 'mystery') {
    // the film stays hidden: no title, no clear poster (blurred past reading — even a title painted on the poster) — only clues
    const clues = films.length === 1
      ? [MOOD_LOOK[genreMood(films[0].genres)].label || films[0].genres?.split(',')[0]?.trim(), films[0].year, films[0].kind === 'cinema' ? 'In cinemas' : films[0].platform ? 'Streaming now' : ''].filter(Boolean) as string[]
      : [`${films.length} films`];
    // your second line — but never one that gives the name away
    const lt = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    const names = films.some(f => lt(f.title) && lt(hook.sub || '').includes(lt(f.title)));
    const sub2 = hook.sub && !names && hook.sub !== clues.join(' · ') ? hook.sub : '';
    return (
      <div style={base}>
        {bg && <img src={bg} alt="" style={{ position: 'absolute', inset: -120, width: W + 240, height: H + 240, objectFit: 'cover', filter: 'blur(48px) brightness(0.32) saturate(1.3)' }} />}
        <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(circle at 50% 52%, ${look.glow}aa 0%, rgba(0,0,0,0) 55%)` }} />
        <div style={{ position: 'absolute', left: 60, right: 60, top: 280, textAlign: 'center' }}>
          <div style={{ ...hookStyle, fontSize: sizeFor(hook.text, 116), textShadow: `0 6px 26px rgba(0,0,0,0.85), 0 0 40px ${look.glow}` }}>{hook.text}</div>
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 560, textAlign: 'center', fontFamily: look.font, fontSize: 560, lineHeight: 1, color: ac, textShadow: `0 0 80px ${ac}, 0 0 160px ${look.glow}` }}>?</div>
        <div style={{ position: 'absolute', left: 70, right: 70, top: 1250, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22, textAlign: 'center' }}>
          {clues.length > 0 && (
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
              <span style={{ fontSize: 30, fontWeight: 800, letterSpacing: 4, opacity: 0.7, alignSelf: 'center' }}>CLUES</span>
              {clues.map(c => <span key={c} style={{ border: `3px solid ${ac}`, color: ac, borderRadius: 999, padding: '6px 26px', fontSize: 34, fontWeight: 800 }}>{c}</span>)}
            </div>
          )}
          {sub2 && <div style={{ fontSize: 40, fontWeight: 600, fontStyle: 'italic', opacity: 0.9, lineHeight: 1.25 }}>“{sub2.replace(/^[“"]|[”"]$/g, '')}”</div>}
          {hdl}
        </div>
      </div>
    );
  }

  if (style === 'bold') {
    return (
      <div style={base}>
        {fullBg}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0) 22%, rgba(0,0,0,0) 40%, rgba(0,0,0,0.88) 66%, #000 100%)' }} />
        {(look.label || films[0]?.year) && films.length === 1 && (
          <div style={{ position: 'absolute', left: 70, top: 300, background: ac, color: '#000', fontWeight: 900, fontSize: 36, padding: '8px 24px', borderRadius: 10, letterSpacing: 2, textTransform: 'uppercase' }}>{[look.label, films[0].year].filter(Boolean).join(' · ')}</div>
        )}
        <div style={{ position: 'absolute', left: 70, right: 70, top: 980, display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div style={{ ...hookStyle, fontSize: sizeFor(hook.text, 150), color: ac, textShadow: `0 6px 30px rgba(0,0,0,0.9), 0 0 50px ${look.glow}` }}>{hook.text}</div>
          {title && <div style={{ fontSize: 66, fontWeight: 900, lineHeight: 1.05 }}>{title}</div>}
          {sub}
          {hdl}
        </div>
      </div>
    );
  }
  if (style === 'split') {
    return (
      <div style={base}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: W, height: 1100, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {films.length > 1 ? <>{blurBg}<div style={{ position: 'relative', marginTop: 120 }}><Posters films={films} w={520} /></div></> : fullBg}
        </div>
        <div style={{ position: 'absolute', left: 0, top: 1100, width: W, height: 16, background: ac }} />
        <div style={{ position: 'absolute', left: 70, right: 70, top: 1160, display: 'flex', flexDirection: 'column', gap: 18, textAlign: 'center' }}>
          <div style={{ ...hookStyle, fontSize: sizeFor(hook.text, 118) }}>{hook.text}</div>
          {title && <div style={{ fontSize: 50, fontWeight: 800, color: ac }}>{title}</div>}
          {hook.sub && <div style={{ fontSize: 36, fontWeight: 600, opacity: 0.8, fontStyle: 'italic' }}>{hook.sub}</div>}
          {hdl}
        </div>
      </div>
    );
  }
  if (style === 'frame') {
    return (
      <div style={{ ...base, background: '#050505' }}>
        <div style={{ position: 'absolute', left: 70, right: 70, top: 270, textAlign: 'center' }}>
          <div style={{ fontSize: 30, letterSpacing: 10, color: ac, fontWeight: 800, marginBottom: 14 }}>{films.length > 1 ? 'WATCHLIST' : 'MUST WATCH'}</div>
          <div style={{ ...hookStyle, fontSize: sizeFor(hook.text, 104) }}>{hook.text}</div>
        </div>
        <div style={{ position: 'absolute', left: 90, top: 640, width: 900, height: 760, overflow: 'hidden', borderRadius: 18, border: `4px solid ${ac}`, boxShadow: `0 0 70px ${look.glow}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {films.length > 1 ? <>{blurBg}<div style={{ position: 'relative' }}><Posters films={films} w={380} /></div></> : bg && <img src={bg} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
        </div>
        <div style={{ position: 'absolute', left: 70, right: 70, top: 1430, textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {title && <div style={{ fontFamily: look.font, fontSize: 64, color: ac, lineHeight: 1.05 }}>{title}</div>}
          {hook.sub && <div style={{ fontSize: 34, opacity: 0.8, fontStyle: 'italic' }}>{hook.sub}</div>}
        </div>
      </div>
    );
  }
  const f0 = films[0];
  const poster = img(films.find(f => f.poster)?.poster) || bg;
  const facts = films.length === 1 ? [look.label || f0?.genres?.split(',')[0]?.trim(), f0?.year, f0?.rating ? `★ ${f0.rating}/5` : ''].filter(Boolean) as Array<string | number> : [`${films.length} films`];

  if (style === 'ticket') {
    // a cinema ticket: "ADMIT ONE", the hook as the show, a tear-off stub with a barcode
    const paper = '#f6efe1';
    const ink = '#1a1410';
    const hole = (side: 'left' | 'right', top: number) => <div style={{ position: 'absolute', [side]: -38, top, width: 76, height: 76, borderRadius: 38, background: '#0a0a0a' }} />;
    return (
      <div style={base}>
        {blurBg}
        <div style={{ position: 'absolute', left: 90, top: 300, width: 900, height: 1320, transform: 'rotate(-3deg)', filter: 'drop-shadow(0 40px 60px rgba(0,0,0,0.8))' }}>
          <div style={{ position: 'absolute', inset: 0, background: paper, borderRadius: 34, overflow: 'hidden', color: ink }}>
            <div style={{ background: ac, color: '#000', textAlign: 'center', fontWeight: 900, fontSize: 46, letterSpacing: 18, padding: '22px 0' }}>ADMIT ONE</div>
            <div style={{ display: 'flex', gap: 34, padding: '40px 50px 0' }}>
              {poster && <img src={poster} alt="" style={{ width: 300, height: 450, objectFit: 'cover', borderRadius: 16, border: `5px solid ${ink}` }} />}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
                <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: 5, opacity: 0.6 }}>NOW SHOWING</div>
                <div style={{ fontFamily: look.font, fontSize: sizeFor(title || hook.text, 84, 460), lineHeight: 1.02, textTransform: look.upper ? 'uppercase' : 'none', wordBreak: 'break-word' }}>{title || hook.text}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 6 }}>
                  {facts.map(x => <span key={String(x)} style={{ border: `3px solid ${ink}`, borderRadius: 10, padding: '4px 14px', fontSize: 28, fontWeight: 800 }}>{x}</span>)}
                </div>
              </div>
            </div>
            <div style={{ padding: '40px 56px 0', textAlign: 'center' }}>
              {title && <div style={{ ...hookStyle, fontSize: sizeFor(hook.text, 92, 790), color: ink }}>{hook.text}</div>}
              {hook.sub && <div style={{ fontSize: 34, fontStyle: 'italic', opacity: 0.75, marginTop: 14 }}>{hook.sub}</div>}
            </div>
            <div style={{ position: 'absolute', left: 40, right: 40, top: 1010, borderTop: `6px dashed ${ink}55` }} />
            <div style={{ position: 'absolute', left: 56, right: 56, top: 1060, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.5 }}>SCREEN 1 · ROW A<br /><span style={{ opacity: 0.6 }}>{handle || 'SEAT: YOURS'}</span></div>
              <div style={{ display: 'flex', gap: 5, height: 150, alignItems: 'stretch' }}>{Array.from({ length: 26 }, (_, i) => <div key={i} style={{ width: [4, 9, 3, 6, 12][i % 5], background: ink }} />)}</div>
            </div>
          </div>
          {hole('left', 975)}{hole('right', 975)}
        </div>
      </div>
    );
  }

  if (style === 'neon') {
    // a neon sign on a dark wall: the hook glows, the title buzzes in a second colour
    const glow = (c: string) => `0 0 8px #fff, 0 0 22px ${c}, 0 0 48px ${c}, 0 0 90px ${c}, 0 0 140px ${c}`;
    const second = '#ff3df2';
    return (
      <div style={{ ...base, background: '#07060c' }}>
        <div style={{ position: 'absolute', inset: 0, opacity: 0.22, backgroundImage: 'linear-gradient(#1c1a26 2px, transparent 2px), linear-gradient(90deg, #1c1a26 2px, transparent 2px)', backgroundSize: '120px 60px, 120px 60px', backgroundPosition: '0 0, 60px 30px' }} />
        <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(circle at 50% 42%, ${ac}33 0%, rgba(0,0,0,0) 60%)` }} />
        <div style={{ position: 'absolute', left: 60, right: 60, top: 300, textAlign: 'center' }}>
          <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: 14, color: '#fff', textShadow: glow(second), marginBottom: 26 }}>● OPEN TONIGHT ●</div>
          <div style={{ ...hookStyle, fontSize: sizeFor(hook.text, 130), color: '#fff', textShadow: glow(ac) }}>{hook.text}</div>
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 800, display: 'flex', justifyContent: 'center' }}>
          <div style={{ padding: 14, borderRadius: 28, border: `6px solid ${second}`, boxShadow: `0 0 30px ${second}, inset 0 0 30px ${second}` }}>
            {films.length > 1 ? <Posters films={films} w={360} rotate={false} /> : poster && <img src={poster} alt="" style={{ width: 380, height: 570, objectFit: 'cover', borderRadius: 16, display: 'block' }} />}
          </div>
        </div>
        <div style={{ position: 'absolute', left: 70, right: 70, top: 1470, textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {title && <div style={{ fontFamily: look.font, fontSize: sizeFor(title, 84), color: 'transparent', WebkitTextStroke: `3px ${second}`, textShadow: `0 0 26px ${second}`, lineHeight: 1.05 }}>{title}</div>}
          {hook.sub && <div style={{ fontSize: 34, fontStyle: 'italic', opacity: 0.85 }}>{hook.sub}</div>}
        </div>
      </div>
    );
  }

  if (style === 'magazine') {
    // a film magazine cover: masthead, the poster as the cover photo, headlines down the side, a rating sticker
    return (
      <div style={base}>
        {poster && <img src={poster} alt="" style={{ position: 'absolute', inset: 0, width: W, height: H, objectFit: 'cover' }} />}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(0,0,0,0.25) 0%, rgba(0,0,0,0) 30%, rgba(0,0,0,0.15) 55%, rgba(0,0,0,0.85) 82%, #000 100%)' }} />
        <div style={{ position: 'absolute', left: 50, right: 50, top: 250, display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <div style={{ fontFamily: 'Georgia, "Times New Roman", serif', fontWeight: 900, fontSize: 230, lineHeight: 0.8, letterSpacing: -8, color: ac, textShadow: '0 8px 30px rgba(0,0,0,0.6)' }}>CINE</div>
          <div style={{ textAlign: 'right', fontSize: 28, fontWeight: 800, lineHeight: 1.3, textShadow: '0 2px 10px #000' }}>SPECIAL ISSUE<br /><span style={{ opacity: 0.8 }}>{handle || 'MUST WATCH'}</span></div>
        </div>
        <div style={{ position: 'absolute', left: 50, top: 500, width: 330, display: 'flex', flexDirection: 'column', gap: 26 }}>
          {facts.map(x => <div key={String(x)} style={{ fontSize: 38, fontWeight: 900, lineHeight: 1.05, textShadow: '0 3px 14px #000', borderLeft: `8px solid ${ac}`, paddingLeft: 16 }}>{x}</div>)}
        </div>
        {f0?.rating && films.length === 1 ? (
          <div style={{ position: 'absolute', right: 60, top: 560, width: 230, height: 230, borderRadius: 115, background: ac, color: '#000', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', transform: 'rotate(12deg)', boxShadow: '0 16px 40px rgba(0,0,0,0.6)' }}>
            <div style={{ fontSize: 30, fontWeight: 900 }}>MY RATING</div><div style={{ fontSize: 86, fontWeight: 900, lineHeight: 1 }}>{f0.rating}</div><div style={{ fontSize: 30, fontWeight: 900 }}>OUT OF 5</div>
          </div>
        ) : null}
        <div style={{ position: 'absolute', left: 60, right: 60, top: 1180, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ ...hookStyle, fontSize: sizeFor(hook.text, 128), textShadow: '0 6px 30px rgba(0,0,0,0.9)' }}>{hook.text}</div>
          {title && <div style={{ display: 'inline-block', alignSelf: 'flex-start', background: ac, color: '#000', fontSize: 52, fontWeight: 900, padding: '6px 22px' }}>{title}</div>}
          {hook.sub && <div style={{ fontSize: 36, fontStyle: 'italic', opacity: 0.9 }}>{hook.sub}</div>}
        </div>
      </div>
    );
  }

  if (style === 'polaroid') {
    // instant photos pinned on a board: the poster(s) as polaroids, the hook on a strip of tape
    const pics = (films.length > 1 ? films.filter(f => f.poster).slice(0, 3).map(f => img(f.poster) || '') : [poster, bg, poster]).filter(Boolean) as string[];
    const spots = [{ x: 80, y: 650, r: -9 }, { x: 560, y: 600, r: 7 }, { x: 320, y: 820, r: -2 }];
    const caps = films.length > 1 ? films.map(f => f.title) : [title, f0?.year ? String(f0.year) : '', look.label || ''];
    return (
      <div style={{ ...base, background: '#2a2018' }}>
        {blurBg}
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(40,28,18,0.35)' }} />
        <div style={{ position: 'absolute', left: 90, right: 90, top: 290, transform: 'rotate(-2deg)', background: 'rgba(255,240,170,0.92)', color: '#1a1206', textAlign: 'center', padding: '28px 30px', boxShadow: '0 14px 30px rgba(0,0,0,0.45)' }}>
          <div style={{ ...hookStyle, fontSize: sizeFor(hook.text, 100, 840) }}>{hook.text}</div>
        </div>
        {pics.slice(0, 3).map((src, i) => (
          <div key={i} style={{ position: 'absolute', left: spots[i].x, top: spots[i].y, width: 440, padding: '22px 22px 0', background: '#fbfaf6', transform: `rotate(${spots[i].r}deg)`, boxShadow: '0 24px 50px rgba(0,0,0,0.6)', zIndex: i === 2 ? 3 : 1 }}>
            <img src={src} alt="" style={{ width: 396, height: 470, objectFit: 'cover', display: 'block', filter: i === 1 ? 'saturate(0.8) contrast(1.05)' : undefined }} />
            <div style={{ height: 110, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#222', fontFamily: '"Segoe Print", "Comic Sans MS", cursive', fontSize: sizeFor(caps[i] || '', 46, 380), fontWeight: 700 }}>{caps[i] || ''}</div>
          </div>
        ))}
        <div style={{ position: 'absolute', left: 70, right: 70, top: 1500, textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 10, zIndex: 4 }}>
          {hook.sub && <div style={{ fontSize: 38, fontStyle: 'italic', textShadow: '0 3px 12px #000' }}>{hook.sub}</div>}
          {hdl}
        </div>
      </div>
    );
  }

  // question (default): blurred backdrop, the poster(s) in the middle, the question on top
  return (
    <div style={base}>
      {blurBg}
      <div style={{ position: 'absolute', left: 60, right: 60, top: 280, textAlign: 'center' }}>
        <div style={{ ...hookStyle, fontSize: sizeFor(hook.text, 120), textShadow: `0 6px 26px rgba(0,0,0,0.85), 0 0 40px ${look.glow}` }}>{hook.text}</div>
        <div style={{ width: 200, height: 10, borderRadius: 6, background: ac, margin: '26px auto 0' }} />
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: films.length > 1 ? 720 : 640, display: 'flex', justifyContent: 'center' }}>
        {films.some(f => f.poster) ? <Posters films={films} w={films.length > 1 ? 470 : 480} /> : bg && <img src={bg} alt="" style={{ width: 860, height: 640, objectFit: 'cover', borderRadius: 24, border: '6px solid #fff' }} />}
      </div>
      <div style={{ position: 'absolute', left: 70, right: 70, top: films.length > 1 ? 1480 : 1400, textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {title && <div style={{ fontFamily: look.font, fontSize: sizeFor(title, 84), color: ac, lineHeight: 1.05, textShadow: '0 4px 18px rgba(0,0,0,0.8)' }}>{title}</div>}
        {hook.sub && <div style={{ fontSize: films.length > 1 ? 44 : 36, fontWeight: films.length > 1 ? 800 : 400, fontStyle: films.length > 1 ? 'normal' : 'italic', color: films.length > 1 ? ac : undefined, opacity: 0.92 }}>{hook.sub}</div>}
        <Chips films={films} color={ac} />
      </div>
    </div>
  );
}

/** What the cover's tag promised, revealed on the ending. */
export interface EndPayoff { kind: Payoff; rating?: number | null; verdict?: string; top?: string; /** mystery cover: the film(s) revealed */ titles?: string[] }

/** The payoff, big: your rating / your verdict / the top pick. */
function Reveal({ p, color, glow, font }: { p?: EndPayoff; color: string; glow: string; font: string }) {
  if (!p) return null;
  const label = (t: string) => <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: 6, opacity: 0.85, textTransform: 'uppercase' }}>{t}</div>;
  const box: React.CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '26px 56px', borderRadius: 32, background: 'rgba(0,0,0,0.55)', border: `4px solid ${color}`, boxShadow: `0 0 60px ${glow}` };
  if (p.kind === 'rating' && p.rating) {
    const full = Math.floor(p.rating);
    const half = p.rating - full >= 0.5;
    return (
      <div style={box}>
        {label('My rating')}
        <div style={{ fontFamily: font, fontSize: 170, lineHeight: 1, color }}>{p.rating}<span style={{ fontSize: 80, color: '#fff' }}>/5</span></div>
        <div style={{ fontSize: 64, letterSpacing: 6 }}>{'★'.repeat(full)}{half ? '½' : ''}<span style={{ opacity: 0.3 }}>{'★'.repeat(Math.max(0, 5 - full - (half ? 1 : 0)))}</span></div>
      </div>
    );
  }
  if (p.kind === 'verdict' && p.verdict) {
    return <div style={box}>{label('My verdict')}<div style={{ fontFamily: font, fontSize: sizeFor(p.verdict, 110, 860), lineHeight: 1.05, color }}>{p.verdict}</div></div>;
  }
  if (p.kind === 'film' && p.titles?.length) {
    const one = p.titles.length === 1;
    return (
      <div style={box}>
        {label(one ? 'It’s…' : 'They are…')}
        {p.titles.slice(0, 5).map(t => <div key={t} style={{ fontFamily: font, fontSize: sizeFor(t, one ? 120 : 64, 860), lineHeight: 1.05, color }}>{t}</div>)}
      </div>
    );
  }
  if (p.kind === 'top' && p.top) {
    return <div style={box}>{label('🏆 Top pick')}<div style={{ fontFamily: font, fontSize: sizeFor(p.top, 110, 860), lineHeight: 1.05, color }}>{p.top}</div></div>;
  }
  return null;
}

/** The ending card, 1080×1920: what the cover promised (rating / verdict / top pick / where), "Don't miss it!", your handle. */
export function EndCard({ style, films, text, bg, accent, handle, follow, payoff }: { style: EndStyle; films: ReelFilm[]; text: string; bg: string | null; accent: string; handle: string; follow: string; payoff?: EndPayoff }) {
  const look = MOOD_LOOK[genreMood(films.length === 1 ? films[0].genres : '')];
  const ac = films.length === 1 && look.label ? look.accent : accent;
  const wheres = films.map(f => ({ t: f.title, w: whereLine(f) })).filter(x => x.w);
  const reveal = payoff && ['rating', 'verdict', 'top', 'film'].includes(payoff.kind);
  const bigWhere = payoff?.kind === 'where';
  const base: React.CSSProperties = { width: W, height: H, position: 'relative', overflow: 'hidden', background: '#000', color: '#fff', fontFamily: 'var(--font-poppins), "Segoe UI", sans-serif', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: reveal ? 30 : 40, textAlign: 'center', padding: '0 70px' };
  const where = wheres.length > 0 && (
    films.length === 1
      ? <div style={{ background: ac, color: '#000', fontWeight: 900, fontSize: bigWhere ? 60 : 44, padding: bigWhere ? '20px 50px' : '14px 40px', borderRadius: 999, boxShadow: bigWhere ? `0 0 60px ${look.glow}` : undefined }}>{bigWhere && '▶ '}{wheres[0].w}</div>
      : <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: bigWhere ? 44 : 36, fontWeight: 700 }}>{wheres.slice(0, 5).map(x => <div key={x.t}><span style={{ color: ac }}>{x.t}</span> — {x.w.replace(/^Now streaming on /, '')}</div>)}</div>
  );
  const revealNode = reveal ? <Reveal p={payoff} color={ac} glow={look.glow} font={look.font} /> : null;
  const big = <div style={{ fontFamily: look.font, textTransform: look.upper ? 'uppercase' : 'none', fontSize: sizeFor(text, 140), lineHeight: 1.04, color: style === 'dontmiss' ? ac : '#fff', textShadow: `0 6px 30px rgba(0,0,0,0.8), 0 0 50px ${look.glow}` }}>{text}</div>;
  const me = (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
      {handle && <div style={{ fontSize: 46, fontWeight: 900, padding: '14px 44px', borderRadius: 999, background: style === 'dontmiss' ? '#fff' : ac, color: '#000' }}>{handle}</div>}
      {follow && <div style={{ fontSize: 40, fontWeight: 800, opacity: 0.92 }}>{follow}</div>}
      <div style={{ fontSize: 32, fontWeight: 700, opacity: 0.75 }}>❤ Like · 💬 Comment · 🔁 Share · 📌 Save</div>
    </div>
  );
  if (style === 'watchlist') {
    return (
      <div style={{ ...base, background: `radial-gradient(circle at 50% 35%, ${look.glow} 0%, #0b0b0f 55%, #000 100%)` }}>
        {films.length === 1 && films[0].poster ? <Posters films={films} w={reveal ? 300 : 400} rotate={false} /> : <Posters films={films} w={reveal ? 300 : 380} />}
        {revealNode}
        {big}
        {films.length === 1 && <div style={{ fontSize: 54, fontWeight: 900, color: ac }}>{films[0].title}</div>}
        {where}
        {me}
      </div>
    );
  }
  return (
    <div style={base}>
      {bg && <img src={bg} alt="" style={{ position: 'absolute', inset: -60, width: W + 120, height: H + 120, objectFit: 'cover', filter: 'blur(30px) brightness(0.38)' }} />}
      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: reveal ? 30 : 40 }}>
        {revealNode}
        {big}
        <Posters films={films} w={reveal ? 280 : films.length > 1 ? 360 : 400} />
        {where}
        {me}
      </div>
    </div>
  );
}

/**
 * "Cover & ending" for any Reel: pick a hook cover (several designs, lines from the film's genre / tagline / where it's
 * out, or more ideas from the AI) and a "Don't miss it!" ending. The Reel maker asks `control.build()` for the cards
 * after making a Reel and puts them on it.
 */
/** What the cover and ending look like right now — the Reel maker's storyboard preview draws them. */
export interface BookendLook {
  cover: (React.ComponentProps<typeof HookCover>) | null; coverSecs: number; coverMode: Mode;
  end: (React.ComponentProps<typeof EndCard>) | null; endSecs: number; endMode: Mode;
  /** the theme cover's editor (when that's the design), and the post's theme */
  sceneUi?: { scene: Scene; edit: SceneEdit; words: { kicker: string; head: string; sub: string }; titles: string[] };
  coverTheme: string;
  /** the mystery cover hides the film — the rest of the Reel should too */
  mystery: boolean;
  /** slides before / after the cover: then the cover goes into the Reel itself (pre, cover, post, then the Reel) */
  intro: { pre: IntroProps | null; post: IntroProps | null; secs: number; preSecs?: number; postSecs?: number } | null;
}

export function ReelBookends({ films: given, out, handle, accent = '#facc15', controlRef, firstSlide, onLook, storyOn = false, ctx: ctxIn, shown = true, coverInReel = false, endInReel = false }: {
  /** the cover is a block of the Reel itself (it stands in for the post's cover slide), not laid on afterwards */
  coverInReel?: boolean; endInReel?: boolean;
  /** on screen now (the designs are only drawn then) */
  shown?: boolean;
  films: ReelFilm[];
  /** titles left out of the Reel: not counted or named (your words and design stay the post's) */
  out?: string[];
  /** where the Reel comes from (OTT / cinema / world / character / on this day) — covers and lines fit it */
  ctx?: ReelCtx;
  handle: string;
  accent?: string;
  /** story slides are in the Reel (a tag can promise "why you should watch it") */
  storyOn?: boolean;
  controlRef: React.RefObject<BookendControl | null>;
  /** the cover / ending as they look now (for a preview) */
  onLook?: (l: BookendLook) => void;
  /** the post's first slide (for "background: the post's cover") */
  firstSlide?: () => Promise<Blob | null>;
}) {
  const ctx = useMemo(() => ctxIn ?? ctxFromFilms(given), [ctxIn, given]);
  /** your design choices — remembered for every Reel (never the words: they are per post, below) */
  const [stored, setStored] = useState<Prefs>(() => {
    try {
      const p: Prefs = { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
      // words used to be remembered for every Reel — they now belong to one post
      return { ...p, preText: '', postText: '', teaseText: '', tplEdits: Object.fromEntries(Object.entries(p.tplEdits || {}).map(([k, e]) => [k, splitEdit(e).look])) };
    } catch { return DEFAULT; }
  });
  const listPost = given.length > 1;
  const wordsKey = `${WORDS_KEY}${ctx.desk}|${given.map(f => f.title).join('|')}`;
  const [words, setWords] = useState<Words>((): Words => {
    try { return JSON.parse(localStorage.getItem(wordsKey) || '{}') as Words; } catch { return {} as Words; }
  });
  const setPrefs = (p: Partial<Prefs>) => {
    const { preText, postText, teaseText, tplEdits, coverStyle: cs, scene, ...rest } = p;
    const ownCover = !!cs?.startsWith('sc:');
    const design: Partial<Prefs> = cs === undefined || ownCover ? rest : listPost ? { ...rest, coverStyleList: cs } : { ...rest, coverStyle: cs };
    const w: Partial<Words> = {};
    if (cs !== undefined) w.cover = ownCover ? cs : '';
    if ('scene' in p) w.scene = scene;
    if (preText !== undefined) w.preText = preText;
    if (postText !== undefined) w.postText = postText;
    if (teaseText !== undefined) w.teaseText = teaseText;
    let looks: Record<string, TplEdit> | undefined;
    if (tplEdits) {
      looks = {};
      const tw: Record<string, TplEdit> = {};
      for (const [k, e] of Object.entries(tplEdits)) { const sp = splitEdit(e); looks[k] = sp.look; if (Object.keys(sp.words).length) tw[k] = sp.words; }
      w.tplWords = tw;
    }
    if (Object.keys(w).length) setWords(o => { const n = { ...o, ...w }; try { localStorage.setItem(wordsKey, JSON.stringify(n)); } catch { /* this time only */ } return n; });
    if (Object.keys(design).length || looks) setStored(o => { const n = { ...o, ...design, ...(looks ? { tplEdits: looks } : {}) }; try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* this time only */ } return n; });
  };
  // the design you used last — unless it doesn't fit this Reel (a "guess the film" cover on a birthday, a ticket on OTT)
  const want = listPost ? stored.coverStyleList || 'question' : stored.coverStyle;
  const secret = keepsSecret(ctx);
  const titles = given.map(f => f.title);
  const coverTheme = themeFor({ heading: ctx.heading, genres: given.map(f => f.genres), desk: ctx.desk });
  // a theme cover unless you chose another design: the same post always gets the same one (not the one of its first slide)
  const autoScene: CoverStyle = `sc:${sceneFor(coverTheme, `${ctx.heading || ''}|${titles.join('|')}`, 1)}`;
  const coverStyle: CoverStyle = words.cover && sceneOf(words.cover) ? words.cover as CoverStyle : styleFits(want, ctx, given) && !(SHOWS_FILM.includes(want) && words.cover === undefined) ? want : autoScene;
  const tplEdits = useMemo(() => {
    const out: Record<string, TplEdit> = { ...(stored.tplEdits || {}) };
    for (const [k, e] of Object.entries(words.tplWords || {})) out[k] = { ...(out[k] || {}), ...e };
    return out;
  }, [stored.tplEdits, words.tplWords]);
  const prefs: Prefs = {
    ...stored, coverStyle, preText: words.preText || '', postText: words.postText || '', teaseText: OLD_TEASES.includes(words.teaseText || '') ? '' : words.teaseText || '', tplEdits, scene: words.scene,
    versions: stored.versions.filter(v => styleFits(v, ctx, given)),
  };
  const [open, setOpen] = useState(true);
  const [tplGroup, setTplGroup] = useState<string>(TEMPLATE_GROUPS[0]);
  /** facts filled in from TMDB (genre / official tagline) when the post doesn't have them */
  const [facts, setFacts] = useState<Record<string, Partial<ReelFilm>>>({});
  const films = useMemo(() => given.filter(f => !out?.includes(f.title)).map(f => ({ ...f, ...Object.fromEntries(Object.entries(facts[f.title] || {}).filter(([k, v]) => v && !(f as unknown as Record<string, unknown>)[k])) })), [given, facts, out]);
  const [aiHooks, setAiHooks] = useState<Hook[]>([]);
  const [aiEnds, setAiEnds] = useState<string[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const mystery = isMysteryStyle(prefs.coverStyle);
  const coverTpl = prefs.coverOn ? templateOf(prefs.coverStyle) : null;
  // the mystery cover has its own lines (they never name the film)
  const safe = (h: Hook): Hook => (secret && namesFilm(h.sub, titles) ? { ...h, sub: '' } : h);
  const ideas = (mystery ? mysteryHooks(films, ctx) : [...hookIdeas(films, ctx), ...aiHooks]).filter(h => !secret || !namesFilm(h.text, titles)).map(safe);
  const ends = [...endingIdeas(films, ctx), ...aiEnds];
  const hook = words.hook ?? null;
  const setHook = (h: Hook | null) => setWords(o => { const n = { ...o, hook: h }; try { localStorage.setItem(wordsKey, JSON.stringify(n)); } catch { /* this time only */ } return n; });
  const [endText, setEndText] = useState<string | null>(null);
  const cur: Hook = hook ?? ideas[0] ?? { text: ctx.desk === 'trend' ? 'Here’s what happened 👇' : 'Have you watched this one?', sub: '', src: 'app' };
  const curEnd = endText ?? ends[0] ?? 'Don’t miss it!';
  // the tag on the cover = a promise; the ending shows what it promised (rating / verdict / top pick / where / the film's name)
  const [verdictText, setVerdict] = useState<string | null>(null);
  const verdict = verdictText ?? defaultVerdict(films);
  const teases = teaseIdeas(films, { verdict, story: storyOn, mystery, reel: ctx });
  const tease: TeaseIdea | null = !prefs.tease ? null
    : teases.find(t => t.text === prefs.teaseText) ?? (prefs.teaseText ? { text: prefs.teaseText, payoff: 'none', why: 'your own words — make sure the Reel delivers what it promises' } : teases[0] ?? null);
  // a cover template promises its own ending (the film / my rating / my verdict / where) — the ending keeps it
  const tplPay = coverTpl ? TPL_PAYOFF[coverTpl.layout] : null;
  const payKind: Payoff = mystery ? 'film' : tplPay === 'rating' ? (films.length === 1 && films[0].rating != null ? 'rating' : 'verdict') : tplPay ?? tease?.payoff ?? 'none';
  const payoff = { kind: payKind, rating: films.length === 1 ? films[0].rating : null, verdict: verdict.trim(), top: films[films.length - 1]?.title, titles: films.map(f => f.title) };
  const promised = !!tease && tease.payoff !== 'none' && tease.payoff !== 'story';
  const [bgKind, setBgKind] = useState<'poster' | 'slide' | 'mine'>('poster');
  const [slideUrl, setSlideUrl] = useState<string | null>(null);
  const [mine, setMine] = useState<string | null>(null);
  const posterBg = img(films.find(f => f.poster)?.poster);
  const bg = bgKind === 'mine' && mine ? mine : bgKind === 'slide' && slideUrl ? slideUrl : posterBg || slideUrl || mine;

  // genre + official tagline from TMDB (no AI) — once per film list
  const key = given.map(f => f.title).join('|');
  useEffect(() => {
    // a news Reel's "film" is the headline — nothing to look up
    if (!given.length || ctx.desk === 'trend' || given.every(f => f.genres && f.tagline)) return;
    let gone = false;
    apiFetch('/reels/hooks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ films: given.map(f => ({ title: f.title, year: f.year, ...filmRef(f), genres: f.genres, tagline: f.tagline })), ai: false }) }, 0)
      .then(r => (r.ok ? r.json() : null))
      .then((j: { films?: ReelFilm[] } | null) => {
        if (gone || !j?.films) return;
        const m: Record<string, Partial<ReelFilm>> = {};
        j.films.forEach((f, i) => { if (given[i]) m[given[i].title] = { genres: f.genres || undefined, tagline: f.tagline || undefined, overview: f.overview || undefined, year: f.year || undefined }; });
        setFacts(m);
      }, () => null);
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- per film list
  }, [key]);

  const askAi = async () => {
    setAiBusy(true);
    setAiNote(null);
    try {
      const r = await apiFetch('/reels/hooks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ films: films.map(f => ({ title: f.title, year: f.year, ...filmRef(f), genres: f.genres, tagline: f.tagline, overview: f.overview, platform: f.platform })), context: ctx }) }, 0);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || `Failed (${r.status})`);
      const hs = (j.hooks || []) as Array<{ text: string; sub: string }>;
      if (!hs.length) setAiNote(j.message || 'The AI had no ideas this time — the lines above still work.');
      setAiHooks(hs.map(h => ({ text: h.text, sub: h.sub || subLine(films[0]), src: 'ai' as const })));
      setAiEnds(j.endings || []);
      if (hs.length) setAiNote(`${hs.length} new lines from the AI${j.model ? ` (${String(j.model).replace(/^groq:/, 'backup: ')})` : ''}.`);
    } catch (e) {
      setAiNote(`${(e as Error).message === 'Failed to fetch' ? 'Backend not reachable' : (e as Error).message} — the lines above still work.`);
    } finally {
      setAiBusy(false);
    }
  };

  const useSlide = async () => {
    setBgKind('slide');
    if (slideUrl || !firstSlide) return;
    const b = await firstSlide().catch(() => null);
    if (b) setSlideUrl(URL.createObjectURL(b));
  };
  const onMine = (f?: File) => {
    if (!f) return;
    if (mine) URL.revokeObjectURL(mine);
    setMine(URL.createObjectURL(f));
    setBgKind('mine');
  };

  const coverRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const shot = async (el: HTMLDivElement | null) => {
    if (!el) return null;
    const url = await toJpeg(el, { width: W, height: H, pixelRatio: 1, quality: 0.93, cacheBust: false });
    return (await fetch(url)).blob();
  };
  // the slides before / after the cover: the genre's lines (its own first), the promise first after the cover
  const introMood = genreMood(films.length === 1 ? films[0].genres : '');
  const pres = preLines(introMood, ctx);
  const posts = postLines(introMood, mystery ? 'film' : tease?.payoff, ctx);
  const introOn = prefs.preOn || prefs.postOn;
  /** behind a cover: your picture, or the post's own cover (a list's; a single film's slide is the film) */
  const coverBg = !secret ? bg : bgKind === 'mine' && mine ? mine : bgKind === 'slide' && films.length > 1 ? slideUrl : null;
  const preProps: IntroProps | null = prefs.preOn ? { kind: 'pre', style: prefs.preStyle, text: prefs.preText || pres[0], films, bg: coverBg, accent, handle, hide: mystery || secret } : null;
  const postProps: IntroProps | null = prefs.postOn ? { kind: 'post', style: prefs.postStyle, text: prefs.postText || posts[0], films, bg: coverBg, accent, handle, hide: mystery || secret } : null;
  const preRef = useRef<HTMLDivElement>(null);
  const postRef = useRef<HTMLDivElement>(null);
  const versions = !introOn && prefs.coverOn ? prefs.versions.filter(v => v !== prefs.coverStyle && (COVER_STYLES.some(c => c.id === v) || !!templateOf(v) || !!sceneOf(v))).slice(0, 3) : [];
  const nameOf = (s: CoverStyle) => (COVER_STYLES.find(c => c.id === s)?.label || templateOf(s)?.name || sceneOf(s)?.name || s).split(' — ')[0];
  const versionRefs = useRef<Record<string, { cover: HTMLDivElement | null; end: HTMLDivElement | null }>>({});
  /** the theme cover as its editor shows it: its words are the hook's, its design is the cover's */
  const sceneNow = sceneOf(prefs.coverStyle);
  const first: Hook = ideas[0] ?? cur;
  const sceneEdit: SceneEdit = { ...(prefs.scene || {}), ...(hook && hook.text !== first.text ? { head: hook.text } : {}), ...(hook && hook.sub !== first.sub ? { sub: hook.sub } : {}) };
  const putScene = ({ id, head, sub, ...look }: SceneEdit) => {
    setHook(head === undefined && sub === undefined ? null : { text: head ?? first.text, sub: sub ?? first.sub, src: 'app' });
    setPrefs({ scene: look, ...(id ? { coverStyle: `sc:${id}` as CoverStyle } : {}) });
  };
  const put = ({ sceneEdit: se, hook: h, endText: e, ...p }: CardEdit) => { if (se) putScene(se); if (h !== undefined) setHook(h); if (e !== undefined) setEndText(e); if (Object.keys(p).length) setPrefs(p); };
  const latest = useRef({ prefs, shot, versions, nameOf, introOn, coverInReel, endInReel, hook, endText, put });
  useEffect(() => { latest.current = { prefs, shot, versions, nameOf, introOn, coverInReel, endInReel, hook, endText, put }; });
  useEffect(() => {
    controlRef.current = {
      state: () => {
        const { prefs: p, hook: h, endText: e } = latest.current;
        return { coverOn: p.coverOn, endOn: p.endOn, preOn: p.preOn, postOn: p.postOn, coverSecs: p.coverSecs, endSecs: p.endSecs, preSecs: p.preSecs, postSecs: p.postSecs, coverMode: p.coverMode, endMode: p.endMode, preText: p.preText, postText: p.postText, teaseText: p.teaseText, coverStyle: p.coverStyle, scene: p.scene, hook: h, endText: e };
      },
      put: p => latest.current.put(p),
      build: async () => {
        const { prefs: p, shot: s, versions: vs, nameOf: nm, introOn, coverInReel: own, endInReel: ownEnd } = latest.current;
        const io = introOn || own;
        if (!p.coverOn && !p.endOn) return null;
        // with slides around it, the cover is already in the Reel — only the ending is added here
        const [cover, end] = [p.coverOn && !io ? await s(coverRef.current) : null, p.endOn && !ownEnd ? await s(endRef.current) : null];
        if (!cover && !end && !vs.length) return null;
        const more: NonNullable<BookendCards['versions']> = [];
        for (const v of vs) {
          const r = versionRefs.current[v];
          if (!r?.cover) continue;
          more.push({ label: nm(v), cover: await s(r.cover), end: p.endOn ? await s(r.end) : null });
        }
        return { cover, end, label: p.coverOn ? nm(p.coverStyle) : 'Ending only', versions: more, options: { coverSecs: p.coverSecs, coverMode: own ? 'over' : p.coverMode, endSecs: p.endSecs, endMode: ownEnd ? 'over' : p.endMode } };
      },
      buildIntro: async () => {
        const { prefs: p, shot: s, introOn: io, coverInReel: own, endInReel: ownEnd } = latest.current;
        if (!io && !(own && p.coverOn) && !(ownEnd && p.endOn)) return null;
        return {
          pre: p.preOn ? await s(preRef.current) : null,
          cover: p.coverOn ? await s(coverRef.current) : null,
          post: p.postOn ? await s(postRef.current) : null,
          end: p.endOn && ownEnd ? await s(endRef.current) : null,
          secs: p.introSecs, coverSecs: p.coverSecs,
        };
      },
    };
    return () => { controlRef.current = null; };
  }, [controlRef]);

  const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs';
  const S = 0.13;
  const thumb = (node: React.ReactNode, on: boolean, pick: () => void, label: string) => (
    <button key={label} onClick={pick} title={label} className={`shrink-0 overflow-hidden rounded-md border-2 ${on ? 'border-pink-500' : 'border-slate-700 hover:border-slate-500'}`} style={{ width: W * S + 4, height: H * S + 4 }}>
      <div style={{ width: W, height: H, transform: `scale(${S})`, transformOrigin: 'top left', pointerEvents: 'none' }}>{node}</div>
    </button>
  );
  const props = { films, hook: cur, bg: coverBg, accent, handle, tease: tease?.text || '', tplEdit: prefs.tplEdits?.[prefs.coverStyle] || null, scene: prefs.scene, secret };
  const sceneWords = { kicker: tease?.text || '', head: first.text, sub: first.sub };
  const endProps = { films, text: curEnd, bg, accent, handle, follow: prefs.follow, payoff };
  /** another design's cover / ending: the same lines — except a mystery version (or a normal one next to a mystery Reel) gets lines that fit it */
  const variant = (s: CoverStyle) => {
    const m = isMysteryStyle(s);
    const tplEdit = prefs.tplEdits?.[s] || null;
    if (m === mystery) return { props: { ...props, tplEdit }, endProps };
    const h = safe((m ? mysteryHooks(films, ctx) : hookIdeas(films, ctx)).filter(x => !secret || !namesFilm(x.text, titles))[0] ?? cur);
    const t = prefs.tease ? teaseIdeas(films, { verdict, story: storyOn, mystery: m, reel: ctx })[0] ?? null : null;
    return { props: { ...props, hook: h, tease: t?.text || '', tplEdit }, endProps: { ...endProps, payoff: { ...payoff, kind: (m ? 'film' : t?.payoff ?? 'none') as Payoff } } };
  };
  // tell the Reel maker what the cover / ending look like (for its storyboard preview) — only when something changed
  const lookKey = JSON.stringify({ prefs, cur, curEnd, bg, t: films.map(f => [f.title, f.genres, f.poster, f.rating]), handle, accent, tease, payoff, pre: preProps?.text, post: postProps?.text });
  const sceneUi = sceneNow ? { scene: sceneNow, edit: sceneEdit, words: sceneWords, titles: secret ? titles : [] } : undefined;
  const lookRef = useRef({ props, endProps, prefs, preProps, postProps, sceneUi, coverTheme });
  useEffect(() => { lookRef.current = { props, endProps, prefs, preProps, postProps, sceneUi, coverTheme }; });
  useEffect(() => {
    if (!onLook) return;
    const { props: p, endProps: e, prefs: pr, preProps: a, postProps: b, sceneUi: ui, coverTheme: th } = lookRef.current;
    onLook({
      sceneUi: ui, coverTheme: th,
      cover: pr.coverOn ? { ...p, style: pr.coverStyle } : null, coverSecs: pr.coverSecs, coverMode: pr.coverMode,
      end: pr.endOn ? { ...e, style: pr.endStyle } : null, endSecs: pr.endSecs, endMode: pr.endMode,
      mystery: pr.coverOn && isMysteryStyle(pr.coverStyle),
      intro: a || b ? { pre: a, post: b, secs: pr.introSecs, preSecs: pr.preSecs, postSecs: pr.postSecs } : null,
    });
  }, [lookKey, onLook]);
  /** the cover templates that fit this Reel (a list, a film still to come, a cinema release…) */
  const fitTemplates = useMemo(() => COVER_TEMPLATES.filter(t => tplFits(t, ctx, given)), [ctx, given]);
  const groups = TEMPLATE_GROUPS.filter(g => fitTemplates.some(t => t.group === g));
  const group = groups.includes(tplGroup) ? tplGroup : groups[0] || '';
  const [allCovers, setAllCovers] = useState(false);
  /** shown in the row: this theme's covers, the one you use, and the other designs that fit */
  const row: Array<{ id: CoverStyle; label: string }> = [...SCENES.filter(s => s.theme === coverTheme || s === sceneNow).map(s => ({ id: `sc:${s.id}` as CoverStyle, label: s.name })), ...COVER_STYLES.filter(s => styleFits(s.id, ctx, given))];
  const pickStyle = (id: CoverStyle) => {
    // the mystery cover has its own lines: a line naming the film must not stay on it
    if (isMysteryStyle(id) !== mystery) setHook(null);
    setPrefs({ coverStyle: id });
  };

  return (
    <section className="space-y-2 rounded-lg border border-amber-900/60 bg-amber-950/10 p-2.5 text-xs text-slate-300">
      {/* full-size copies for the video (off screen) */}
      <div style={{ position: 'fixed', left: -40000, top: 0, pointerEvents: 'none' }} aria-hidden>
        <div ref={coverRef}><HookCover style={prefs.coverStyle} {...props} /></div>
        <div ref={endRef}><EndCard style={prefs.endStyle} {...endProps} /></div>
        {preProps && <div ref={preRef}><IntroCard {...preProps} /></div>}
        {postProps && <div ref={postRef}><IntroCard {...postProps} /></div>}
        {versions.map(s => {
          const v = variant(s);
          return (
            <React.Fragment key={s}>
              <div ref={el => { versionRefs.current[s] = { ...(versionRefs.current[s] || { end: null }), cover: el }; }}><HookCover style={s} {...v.props} /></div>
              <div ref={el => { versionRefs.current[s] = { ...(versionRefs.current[s] || { cover: null }), end: el }; }}><EndCard style={prefs.endStyle} {...v.endProps} /></div>
            </React.Fragment>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="font-semibold text-slate-100">🎬 Cover &amp; ending</span>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={prefs.coverOn} onChange={e => setPrefs({ coverOn: e.target.checked })} /> Hook cover</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={prefs.endOn} onChange={e => setPrefs({ endOn: e.target.checked })} /> “Don’t miss it” ending</label>
        {!open && (prefs.coverOn || prefs.endOn) && <span className="truncate text-slate-500">“{prefs.coverOn ? cur.text : curEnd}”</span>}
        <button onClick={() => setOpen(v => !v)} className="ml-auto flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-slate-200 hover:bg-slate-700">
          {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />} {open ? 'Done' : 'Choose'}
        </button>
      </div>

      {open && shown && (
        <div className="space-y-3">
          {prefs.coverOn && (
            <div id="reel-part-cover" className="space-y-2">
              <div className="text-[11px] text-slate-400">The first thing people see — and the Reel’s cover on Instagram. Pick a design and a line{versions.length ? '' : ' — “+ version” on other designs makes one Reel per cover to compare'}:</div>
              {versions.length > 0 && <div className="text-[11px] text-emerald-300">{versions.length + 1} versions: {[prefs.coverStyle, ...versions].map(nameOf).join(' · ')} — the Reel is made once, then each cover is put on it (a few seconds each). Compare them under the video.</div>}
              <div className="flex gap-2 overflow-x-auto pb-1">
                {row.map(s => {
                  const v = variant(s.id);
                  const extra = prefs.versions.includes(s.id) && s.id !== prefs.coverStyle;
                  const full = !extra && versions.length >= 3;
                  return (
                    <div key={s.id} className="relative shrink-0">
                      {thumb(<HookCover style={s.id} {...v.props} />, prefs.coverStyle === s.id, () => pickStyle(s.id), s.label)}
                      {s.id !== prefs.coverStyle && (
                        <button onClick={() => setPrefs({ versions: extra ? prefs.versions.filter(x => x !== s.id) : [...prefs.versions, s.id] })} disabled={full}
                          title={extra ? 'Remove this version' : full ? 'Up to 4 versions' : 'Also make a version of the Reel with this cover'}
                          className={`absolute bottom-1 left-1 right-1 rounded px-1 py-0.5 text-[10px] font-semibold ${extra ? 'bg-emerald-600 text-white' : 'bg-black/75 text-slate-200 hover:bg-black'} disabled:opacity-40`}>
                          {extra ? '✓ version' : '+ version'}
                        </button>
                      )}
                      {s.id === prefs.coverStyle && <span className="absolute bottom-1 left-1 right-1 rounded bg-pink-600 px-1 py-0.5 text-center text-[10px] font-semibold text-white">main</span>}
                    </div>
                  );
                })}
              </div>
              {sceneNow ? <div className="rounded-md border border-slate-700 bg-slate-950/50 p-2.5"><SceneEditor scene={sceneNow} edit={sceneEdit} words={sceneWords} titles={secret ? titles : []} onChange={putScene} onPick={() => setAllCovers(true)} /></div>
                : <button onClick={() => setAllCovers(true)} className="rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-500">All 100 covers</button>}
              {allCovers && <SceneGallery theme={coverTheme} current={sceneNow?.id || null} render={id => <div style={{ marginTop: -285 }}><HookCover style={`sc:${id}`} {...variant(`sc:${id}`).props} /></div>} onPick={id => pickStyle(`sc:${id}`)} onClose={() => setAllCovers(false)} />}
              {/* 50+ ready-made covers: layouts × wordings × themes — only the ones whose words fit this post */}
              <div className={`space-y-1.5 rounded-md border border-fuchsia-900/50 bg-fuchsia-950/10 p-2 ${fitTemplates.length ? '' : 'hidden'}`}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-fuchsia-200">🎨 {fitTemplates.length} cover templates for this post</span>
                  {groups.map(g => (
                    <button key={g} onClick={() => setTplGroup(g)} className={`rounded-full px-2 py-0.5 text-[11px] ${group === g ? 'bg-fuchsia-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
                      {g} ({fitTemplates.filter(t => t.group === g).length})
                    </button>
                  ))}
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {fitTemplates.filter(t => t.group === group).map(t => {
                    const v = variant(t.id);
                    const extra = prefs.versions.includes(t.id) && t.id !== prefs.coverStyle;
                    const full = !extra && versions.length >= 3;
                    return (
                      <div key={t.id} className="relative shrink-0">
                        {thumb(<HookCover style={t.id} {...v.props} />, prefs.coverStyle === t.id, () => pickStyle(t.id), `${t.name}${t.mystery ? ' — hides the film; revealed at the end' : ''}`)}
                        {t.id !== prefs.coverStyle && (
                          <button onClick={() => setPrefs({ versions: extra ? prefs.versions.filter(x => x !== t.id) : [...prefs.versions, t.id] })} disabled={full}
                            title={extra ? 'Remove this version' : full ? 'Up to 4 versions' : 'Also make a version of the Reel with this cover'}
                            className={`absolute bottom-1 left-1 right-1 rounded px-1 py-0.5 text-[10px] font-semibold ${extra ? 'bg-emerald-600 text-white' : 'bg-black/75 text-slate-200 hover:bg-black'} disabled:opacity-40`}>
                            {extra ? '✓ version' : '+ version'}
                          </button>
                        )}
                        {t.id === prefs.coverStyle && <span className="absolute bottom-1 left-1 right-1 rounded bg-pink-600 px-1 py-0.5 text-center text-[10px] font-semibold text-white">main</span>}
                      </div>
                    );
                  })}
                </div>
                {coverTpl && <TemplateEditor tpl={coverTpl} films={films} edit={prefs.tplEdits?.[coverTpl.id]} onChange={ed => { const all = { ...(prefs.tplEdits || {}) }; if (ed) all[coverTpl.id] = ed; else delete all[coverTpl.id]; setPrefs({ tplEdits: all }); }} />}
                {coverTpl && <div className="text-[11px] text-fuchsia-200">Using “{coverTpl.name}” — its own words{coverTpl.mystery ? '; the film stays hidden and the ending reveals it' : TPL_PAYOFF[coverTpl.layout] ? `; the ending shows ${TPL_PAYOFF[coverTpl.layout] === 'rating' ? 'your rating' : TPL_PAYOFF[coverTpl.layout] === 'verdict' ? 'your verdict' : 'where to watch'}` : ''}.</div>}
              </div>
              {!coverTpl && <div className="flex flex-wrap gap-1">
                {ideas.map((h, i) => (
                  <button key={`${h.src}${i}`} onClick={() => setHook(h)} className={`rounded-full px-2.5 py-1 text-[11px] ${cur.text === h.text ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'}`}>
                    {h.src === 'ai' && '✨ '}{h.text}
                  </button>
                ))}
                {!mystery && <button onClick={askAi} disabled={aiBusy} className="flex items-center gap-1 rounded-full bg-violet-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-violet-600 disabled:opacity-50">
                  {aiBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />} More ideas (AI)
                </button>}
              </div>}
              {mystery && !coverTpl && <p className="text-[11px] text-slate-400">🕵 The cover hides the film — no title, no clear poster, just clues. Its name is revealed on the ending. Keep the middle a secret too (see the note under “What’s in your Reel”).</p>}
              {aiNote && <p className="text-[11px] text-slate-500">{aiNote}</p>}
              <div className="space-y-1 rounded-md border border-slate-800 bg-slate-950/50 p-2">
                <div className="flex flex-wrap items-center gap-1">
                  <label className="flex items-center gap-1.5" title="A promise on the cover — the ending shows what it promised"><input type="checkbox" checked={prefs.tease} onChange={e => setPrefs({ tease: e.target.checked })} /> Why wait till the end? (tag on top)</label>
                  {prefs.tease && teases.map(t => (
                    <button key={t.text} onClick={() => setPrefs({ teaseText: t.text })} title={`At the end: ${t.why}`}
                      className={`rounded-full px-2.5 py-1 text-[11px] ${tease?.text === t.text ? 'bg-amber-500 text-black' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'}`}>{t.text}</button>
                  ))}
                  {prefs.tease && <input value={tease?.text || ''} onChange={e => setPrefs({ teaseText: e.target.value })} maxLength={40} placeholder="your own promise" className={`${sel} w-48`} />}
                  {prefs.tease && prefs.teaseText && <button onClick={() => setPrefs({ teaseText: '' })} className="text-[11px] text-slate-500 hover:text-white" title="Let the app pick the best promise for this Reel">auto</button>}
                </div>
                {tease && <p className={`text-[11px] ${tease.payoff === 'none' && prefs.teaseText ? 'text-amber-300' : 'text-emerald-300'}`}>{tease.payoff === 'none' && prefs.teaseText ? '⚠ ' : '✓ Pays off: '}{tease.why}.</p>}
                {tease && promised && !prefs.endOn && <p className="text-[11px] text-amber-300">⚠ Turn on the ending below — that’s where the payoff is shown.</p>}
                {prefs.tease && !teases.some(t => t.payoff !== 'none') && (
                  <p className="text-[11px] text-slate-400">Nothing to promise yet — give it a reason to watch till the end: add <b>your rating</b> to the post, write <b>your verdict</b> (ending, below), tick <b>Story slides</b>, or use the <b>🕵 Mystery</b> cover.</p>
                )}
              </div>
              <div className={sceneNow ? 'hidden' : 'grid gap-1.5 sm:grid-cols-2'}>
                <input value={cur.text} onChange={e => setHook({ ...cur, text: e.target.value })} maxLength={70} placeholder="Hook line" className={sel} />
                <input value={cur.sub} onChange={e => setHook({ ...cur, sub: e.target.value })} maxLength={100} placeholder="Second line (tagline / highlight)" className={sel} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!sceneNow && <span>Background</span>}
                {posterBg && !sceneNow && !secret && <button onClick={() => setBgKind('poster')} className={`rounded px-2 py-0.5 ${bgKind === 'poster' ? 'bg-indigo-600 text-white' : 'bg-slate-800'}`}>Film poster</button>}
                {firstSlide && !sceneNow && (!secret || films.length > 1) && <button onClick={useSlide} className={`rounded px-2 py-0.5 ${bgKind === 'slide' ? 'bg-indigo-600 text-white' : 'bg-slate-800'}`}>The post’s cover</button>}
                <label className={`${sceneNow ? 'hidden' : 'flex'} cursor-pointer items-center gap-1 rounded px-2 py-0.5 ${bgKind === 'mine' ? 'bg-indigo-600 text-white' : 'bg-slate-800'}`}>
                  <Upload className="h-3 w-3" /> {mine ? 'My picture' : 'My picture…'}
                  <input type="file" accept="image/*" className="hidden" onChange={e => onMine(e.target.files?.[0])} />
                </label>
                {mine && <button onClick={() => { URL.revokeObjectURL(mine); setMine(null); setBgKind('poster'); }} title="Remove my picture" className="text-slate-500 hover:text-red-400"><X className="h-3 w-3" /></button>}
                <label className="flex items-center gap-1">Show
                  <select value={prefs.coverSecs} onChange={e => setPrefs({ coverSecs: Number(e.target.value) })} className={sel}>{withOwn([1.5, 2, 2.5, 3], prefs.coverSecs).map(s => <option key={s} value={s}>{s} s</option>)}</select>
                </label>
                {!coverInReel && <select value={prefs.coverMode} onChange={e => setPrefs({ coverMode: e.target.value as Mode })} className={sel}>
                  <option value="over">over the Reel’s start (sound keeps playing)</option>
                  <option value="add">before the Reel (adds time, quiet)</option>
                </select>}
              </div>
            </div>
          )}

          <div id="reel-part-intro" className="space-y-2 border-t border-slate-800 pt-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="font-semibold text-slate-200">Before &amp; after the cover</span>
              <label className="flex items-center gap-1.5" title="A question before the cover — picks at what the viewer is missing"><input type="checkbox" checked={prefs.preOn} onChange={e => setPrefs({ preOn: e.target.checked })} /> Pre-cover</label>
              <label className="flex items-center gap-1.5" title="A promise after the cover — why they should stay till the end"><input type="checkbox" checked={prefs.postOn} onChange={e => setPrefs({ postOn: e.target.checked })} /> Post-cover</label>
              {introOn && (
                <label className="flex items-center gap-1.5">each
                  <select value={prefs.introSecs} onChange={e => setPrefs({ introSecs: Number(e.target.value), preSecs: undefined, postSecs: undefined })} className={sel}>{withOwn([1.6, 2, 2.2, 2.6, 3, 3.5], prefs.introSecs).map(x => <option key={x} value={x}>{x} s</option>)}</select>
                </label>
              )}
            </div>
            {introOn && <div className="text-[11px] text-slate-400">The Reel starts: {[prefs.preOn && 'pre-cover', prefs.coverOn && 'cover', prefs.postOn && 'post-cover'].filter(Boolean).join(' → ')} → your Reel. {MOOD_LOOK[introMood].label || 'General'} lines: {pres.length} before, {posts.length} after.{prefs.versions.length > 0 && prefs.coverOn ? ' (Cover versions are off while these are on — the cover is part of the Reel then.)' : ''}</div>}
            {([['pre', prefs.preOn, pres, prefs.preText, prefs.preStyle, preProps], ['post', prefs.postOn, posts, prefs.postText, prefs.postStyle, postProps]] as const).map(([k, on, lines, text, st, pp]) => on && pp && (
              <div key={k} className="space-y-1.5 rounded-md border border-slate-800 bg-slate-950/50 p-2">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-200">{k === 'pre' ? 'Pre-cover — the question' : 'Post-cover — the promise'}</span>
                  <button onClick={() => setPrefs(k === 'pre' ? { preText: lines[Math.floor(Math.random() * lines.length)] } : { postText: lines[Math.floor(Math.random() * lines.length)] })} className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700" title="Pick a line at random">🎲 Another</button>
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {INTRO_STYLES.map(s => thumb(<IntroCard {...pp} style={s.id} />, st === s.id, () => setPrefs(k === 'pre' ? { preStyle: s.id } : { postStyle: s.id }), `${k}-${s.label}`))}
                </div>
                <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto pr-1">
                  {lines.map(l => (
                    <button key={l} onClick={() => setPrefs(k === 'pre' ? { preText: l } : { postText: l })}
                      className={`rounded-full px-2.5 py-1 text-[11px] ${(text || lines[0]) === l ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'}`}>{l}</button>
                  ))}
                </div>
                <input value={text} onChange={e => setPrefs(k === 'pre' ? { preText: e.target.value } : { postText: e.target.value })} maxLength={90} placeholder={`Or write your own (${lines[0]})`} className={`${sel} w-full`} />
              </div>
            ))}
          </div>

          {prefs.endOn && (
            <div id="reel-part-end" className="space-y-2 border-t border-slate-800 pt-2">
              <div className="text-[11px] text-slate-400">The last thing people see — what the cover promised, where to watch it and your handle:</div>
              {films.length === 1 && (
                <label className="flex items-center gap-2">My verdict
                  <input value={verdict} onChange={e => setVerdict(e.target.value)} maxLength={40} placeholder="e.g. Must watch 🔥 / Worth a watch 👍 / Skip it" className={`${sel} w-64`} />
                  <span className="text-[11px] text-slate-500">{payKind === 'verdict' ? 'shown big on the ending' : 'lets the cover promise “My verdict at the end 👇”'}</span>
                </label>
              )}
              <div className="flex gap-2 overflow-x-auto pb-1">
                {END_STYLES.map(s => thumb(<EndCard style={s.id} {...endProps} />, prefs.endStyle === s.id, () => setPrefs({ endStyle: s.id }), s.label))}
              </div>
              <div className="flex flex-wrap gap-1">
                {ends.map((t, i) => (
                  <button key={`${t}${i}`} onClick={() => setEndText(t)} className={`rounded-full px-2.5 py-1 text-[11px] ${curEnd === t ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'}`}>{i >= endingIdeas(films).length && '✨ '}{t}</button>
                ))}
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2">
                <input value={curEnd} onChange={e => setEndText(e.target.value)} maxLength={50} placeholder="Don’t miss it!" className={sel} />
                <input value={prefs.follow} onChange={e => setPrefs({ follow: e.target.value })} maxLength={40} placeholder="Follow for more 🎬" className={sel} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1">Show
                  <select value={prefs.endSecs} onChange={e => setPrefs({ endSecs: Number(e.target.value) })} className={sel}>{withOwn([2, 2.5, 3, 4], prefs.endSecs).map(s => <option key={s} value={s}>{s} s</option>)}</select>
                </label>
                {!endInReel && <select value={prefs.endMode} onChange={e => setPrefs({ endMode: e.target.value as Mode })} className={sel}>
                  <option value="over">over the Reel’s last seconds (sound keeps playing)</option>
                  <option value="add">after the Reel (adds time, quiet)</option>
                </select>}
                {!films.some(f => whereLine(f)) && <span className="text-[11px] text-slate-500">No platform / date for this title — the ending shows your handle only.</span>}
              </div>
            </div>
          )}
          <p className="text-[11px] text-slate-500">Added to every Reel you make here (post, trailer, trailer of each film, smart edit). Your choices of design, length and placement are remembered.</p>
        </div>
      )}
    </section>
  );
}
