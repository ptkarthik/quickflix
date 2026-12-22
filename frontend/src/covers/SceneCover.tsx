'use client';
/* eslint-disable @next/next/no-img-element -- rasterised by html-to-image */
import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Dices, ImagePlus, Images, RotateCcw, Shuffle, X } from 'lucide-react';
import { smallPicture } from '@/lib/slideArt';
import { SCENES, SCENE_THEMES, themeById, type Ink, type Scene } from './scenes';

/** Your changes to a theme cover. Nothing set = as the post and the design make it. */
export interface SceneEdit {
  /** the scene (else the app picks one for the post's theme) */
  id?: string;
  kicker?: string; head?: string; sub?: string;
  /** accent, letters, background (dark and light) */
  a?: string; k?: string; b?: string; c?: string;
  font?: string; /** % */ size?: number; /** words up / down */ y?: number; align?: 'left' | 'center' | 'right';
  /** the drawing: size in %, hidden */
  art?: number; noArt?: boolean; noHandle?: boolean;
  /** your own picture instead of the drawing (data address) */
  photo?: string;
}
export const sceneEdited = (e?: SceneEdit | null) => !!e && Object.entries(e).some(([k, v]) => k !== 'id' && v !== undefined);

const W = 1080, H = 1920, CUT = 285;
const css = (font: string) => `var(--font-${font}), var(--font-tamil), "Nirmala UI", "Segoe UI", sans-serif`;
const isDark = (c: string) => { const n = parseInt(c.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 140; };

/** The words, as big as their box allows (measured: any font, any language). */
function Words({ box, kicker, head, sub, ink, accent, font, upper, align, size, plain }: { box: [number, number, number, number]; kicker: string; head: string; sub: string; ink: string; accent: string; font: string; upper: boolean; align: 'left' | 'center' | 'right'; size: number; plain: boolean }) {
  const ref = useRef<HTMLDivElement>(null), big = useRef<HTMLDivElement>(null);
  const [x, y, w, h] = box;
  useLayoutEffect(() => {
    const el = ref.current, t = big.current;
    if (!el || !t) return;
    const measure = () => {
      // in a hidden panel nothing has a size: measure a copy on the page instead
      const hidden = !el.offsetWidth;
      const box = hidden ? el.cloneNode(true) as HTMLDivElement : el;
      if (hidden) { box.style.cssText += ';position:fixed;left:-20000px;top:0;visibility:hidden'; document.body.append(box); }
      const line = hidden ? box.querySelector<HTMLElement>('[data-big]')! : t;
      let lo = 30, hi = 230;
      while (hi - lo > 2) {
        const mid = Math.floor((lo + hi) / 2);
        line.style.fontSize = `${mid}px`;
        if (box.offsetHeight <= h && line.scrollWidth <= w) lo = mid; else hi = mid;
      }
      if (hidden) box.remove();
      t.style.fontSize = `${Math.round((lo * size) / 100)}px`;
    };
    measure();
    document.fonts?.addEventListener?.('loadingdone', measure);
    return () => document.fonts?.removeEventListener?.('loadingdone', measure);
  });
  const shadow = plain ? 'none' : isDark(ink) ? '0 2px 18px rgba(255,255,255,0.45)' : '0 5px 26px rgba(0,0,0,0.55)';
  const tamil = /[\u0B80-\u0BFF]/.test(head);
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <div ref={ref} style={{ width: w, display: 'flex', flexDirection: 'column', gap: 20, alignItems: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center', textAlign: align }}>
        {kicker && <div style={{ background: accent, color: isDark(accent) ? '#ffffff' : '#111111', fontFamily: css('poppins'), fontWeight: 800, fontSize: 32, letterSpacing: 1.5, padding: '10px 26px', borderRadius: 999, maxWidth: w }}>{kicker}</div>}
        <div ref={big} data-big="" style={{ width: w, fontFamily: css(font), fontWeight: ['poppins', 'archivo', 'playfair', 'cinzel', 'tamil'].includes(font) ? 800 : 400, color: ink, lineHeight: tamil ? 1.3 : font === 'typewriter' ? 1.12 : 1.04, textTransform: upper ? 'uppercase' : 'none', textShadow: shadow, overflowWrap: 'normal' }}>{head}</div>
        {sub && <div style={{ width: w, fontFamily: css('poppins'), fontWeight: 600, fontSize: sub.length > 60 ? 34 : 40, lineHeight: 1.3, color: ink, textShadow: shadow }}>{sub}</div>}
      </div>
    </div>
  );
}

/** A theme cover: 1080×1920 for a Reel (`tall`), or its middle 1080×1350 for a slide. */
export function SceneCover({ scene, edit, kicker = '', head, sub = '', handle = '', hint = '', tall }: { scene: Scene; edit?: SceneEdit | null; kicker?: string; head: string; sub?: string; handle?: string; /** "Swipe →" (carousel) */ hint?: string; tall: boolean }) {
  const e = edit || {};
  const t = themeById(scene.theme)!;
  const p: Ink = { a: e.a || t.ink.a, k: e.k || t.ink.k, b: e.b || t.ink.b, c: e.c || t.ink.c };
  const full = scene.at === 'full';
  const art: [number, number, number, number] = full ? [0, 0, W, H] : scene.at === 'top' ? [90, 335, 900, 660] : [90, 860, 900, 660];
  const z = scene.z && !e.photo ? scene.z : scene.at === 'bottom' && !e.photo ? [80, 325, 920, 490] as const : [80, 1030, 920, 500] as const;
  const box: [number, number, number, number] = [z[0], z[1] + (e.y || 0), z[2], z[3]];
  const words = { kicker: e.kicker ?? kicker, head: e.head ?? head, sub: e.sub ?? sub };
  const k = (e.art ?? 100) / 100;
  const show = !e.noHandle && handle && handle !== '@yourhandle' ? handle : '';
  const pill: React.CSSProperties = { background: 'rgba(0,0,0,0.42)', color: '#ffffff', fontFamily: css('poppins'), fontWeight: 700, fontSize: 28, padding: '8px 24px', borderRadius: 999 };
  return (
    <div data-tall={tall ? '' : undefined} style={{ width: W, height: tall ? H : H - CUT * 2, position: 'relative', overflow: 'hidden', background: p.b }}>
      <div style={{ position: 'absolute', left: 0, top: tall ? 0 : -CUT, width: W, height: H, background: `radial-gradient(circle at 50% 38%, ${p.c} 0%, ${p.b} 78%)` }}>
        {e.photo ? (
          <>
            <img src={e.photo} alt="" style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, objectFit: 'cover' }} />
            <div style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, background: `linear-gradient(180deg, rgba(0,0,0,0) 35%, ${p.b} 78%)` }} />
          </>
        ) : !e.noArt && (
          <svg viewBox={`0 0 ${art[2]} ${art[3]}`} width={art[2]} height={art[3]} style={{ position: 'absolute', left: art[0], top: art[1], width: art[2], height: art[3], overflow: 'visible', transform: k !== 1 ? `scale(${k})` : undefined }}>{scene.draw(p)}</svg>
        )}
        <Words box={box} {...words} ink={e.k || (!e.photo && scene.ink) || p.k} accent={p.a} font={e.font || t.font} upper={t.upper && !e.font} align={e.align || scene.al || 'center'} size={e.size ?? 100} plain={!!scene.ink && !e.photo} />
        {(show || hint) && (
          <div style={{ position: 'absolute', left: 60, top: 1562, width: 960, display: 'flex', justifyContent: hint && show ? 'space-between' : 'center' }}>
            {show && <div style={pill}>{show}</div>}
            {hint && <div style={{ ...pill, background: p.a, color: isDark(p.a) ? '#ffffff' : '#111111' }}>{hint}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

const FONT_NAMES: Array<[string, string]> = [['poppins', 'Poppins'], ['anton', 'Anton'], ['bebas', 'Bebas'], ['oswald', 'Oswald'], ['teko', 'Teko'], ['archivo', 'Archivo'], ['righteous', 'Righteous'], ['alfaslab', 'Alfa Slab'], ['bungee', 'Bungee'], ['blackops', 'Black Ops'], ['orbitron', 'Orbitron'], ['playfair', 'Playfair'], ['abril', 'Abril'], ['cinzel', 'Cinzel'], ['pacifico', 'Pacifico'], ['marker', 'Marker'], ['typewriter', 'Typewriter'], ['creepster', 'Creepster'], ['tamil', 'Tamil']];
const field = 'w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100 placeholder:text-slate-500';
const btn = 'flex items-center gap-1.5 rounded-md bg-slate-800 px-2.5 py-1.5 text-slate-100 hover:bg-slate-700';
const plainText = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** does a line give a film away? */
export const namesFilm = (line: string | undefined | null, titles: string[]) => !!line && titles.some(t => { const n = plainText(t); return n.length > 1 && ` ${plainText(line)} `.includes(` ${n} `); });

/** Everything on the cover: its design, words, colours, letters, drawing. */
export function SceneEditor({ scene, edit, words, titles = [], onChange, onPick, onStart }: {
  scene: Scene; edit: SceneEdit;
  /** the post's own words (shown where you wrote none) */
  words: { kicker: string; head: string; sub: string };
  /** the films inside: a line naming one gets a warning */
  titles?: string[];
  onChange: (e: SceneEdit) => void;
  onPick: () => void;
  /** a change begins (for Undo) */
  onStart?: () => void;
}) {
  const [err, setErr] = useState('');
  const t = themeById(scene.theme)!;
  const put = (p: Partial<SceneEdit>) => { const n = { ...edit, ...p }; (Object.keys(n) as Array<keyof SceneEdit>).forEach(k => n[k] === undefined && delete n[k]); onChange(n); };
  const click = (p: Partial<SceneEdit>) => { onStart?.(); put(p); };
  const others = SCENES.filter(s => s.theme === scene.theme);
  const line = (label: string, key: 'kicker' | 'head' | 'sub', max: number) => (
    <label className="block"><span className="mb-0.5 flex justify-between text-slate-400">{label}{edit[key] !== undefined && <button type="button" onClick={() => click({ [key]: undefined })} className="underline hover:text-white">as it was</button>}</span>
      <input value={edit[key] ?? words[key]} maxLength={max} onFocus={onStart} onChange={e => put({ [key]: e.target.value })} className={field} /></label>
  );
  const colour = (label: string, key: 'a' | 'k' | 'b' | 'c') => <label className="flex items-center gap-1.5"><input type="color" value={edit[key] || (key === 'k' && scene.ink) || t.ink[key]} onFocus={onStart} onChange={e => put({ [key]: e.target.value })} className="h-7 w-8 rounded border border-slate-700 bg-slate-950" />{label}</label>;
  const slide = (label: string, key: 'size' | 'art' | 'y', now: number, min: number, max: number, zero: number, unit: string) => (
    <label className="flex items-center gap-2"><span className="w-24 shrink-0">{label}</span><input type="range" min={min} max={max} value={now} onPointerDown={onStart} onChange={e => put({ [key]: Number(e.target.value) === zero ? undefined : Number(e.target.value) })} className="min-w-0 flex-1 accent-pink-500" /><span className="w-12 text-right tabular-nums text-slate-400">{now}{unit}</span></label>
  );
  const photo = async (f?: File) => { if (!f) return; setErr(''); try { const src = await smallPicture(f, 1400); click({ photo: src }); } catch (x) { setErr((x as Error).message); } };
  const tells = [edit.kicker ?? words.kicker, edit.head ?? words.head, edit.sub ?? words.sub].some(l => namesFilm(l, titles));
  return (
    <div className="space-y-3 text-xs text-slate-200">
      <div className="flex flex-wrap items-center gap-1.5">
        <button onClick={onPick} className="flex items-center gap-1.5 rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-500"><Images className="h-3.5 w-3.5" /> All 100 covers</button>
        <button onClick={() => click({ id: others[(others.indexOf(scene) + 1) % others.length].id })} className={btn}><Shuffle className="h-3.5 w-3.5" /> Next {t.name} cover</button>
        <button onClick={() => click({ id: SCENES[Math.floor(Math.random() * SCENES.length)].id })} title="Any theme" aria-label="A random cover" className={btn}><Dices className="h-3.5 w-3.5" /></button>
        {(sceneEdited(edit) || edit.id) && <button onClick={() => { onStart?.(); onChange({}); }} className={btn}><RotateCcw className="h-3.5 w-3.5" /> Start again</button>}
        <span className="text-slate-400">{t.name}: {scene.name}</span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">{line('Headline', 'head', 90)}{line('Small line above', 'kicker', 50)}{line('Line below', 'sub', 110)}
        <label className="block"><span className="mb-0.5 block text-slate-400">Letters</span><select value={edit.font || ''} onChange={e => click({ font: e.target.value || undefined })} className={field}><option value="">The theme’s letters</option>{FONT_NAMES.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label></div>
      {tells && <p role="status" className="text-amber-300">These words name one of the films, so the cover gives it away.</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">{colour('Accent', 'a')}{colour('Letters', 'k')}{colour('Background', 'c')}{colour('Edges', 'b')}
        <span className="flex gap-1">{(['left', 'center', 'right'] as const).map(a => <button key={a} onClick={() => click({ align: a })} aria-pressed={(edit.align || scene.al || 'center') === a} className={`rounded px-2 py-1 ${(edit.align || scene.al || 'center') === a ? 'bg-pink-600 text-white' : 'bg-slate-800'}`}>{a === 'center' ? 'Middle' : a === 'left' ? 'Left' : 'Right'}</button>)}</span></div>
      <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">{slide('Letter size', 'size', edit.size ?? 100, 40, 160, 100, '%')}{slide('Words up/down', 'y', edit.y ?? 0, -500, 500, 0, '')}{!edit.photo && slide('Drawing size', 'art', edit.art ?? 100, 30, 200, 100, '%')}</div>
      <div className="flex flex-wrap items-center gap-3">
        {!edit.photo && <label className="flex items-center gap-1.5"><input type="checkbox" checked={!edit.noArt} onChange={e => click({ noArt: e.target.checked ? undefined : true })} /> Drawing</label>}
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={!edit.noHandle} onChange={e => click({ noHandle: e.target.checked ? undefined : true })} /> My handle</label>
        <label className={`${btn} cursor-pointer`}><ImagePlus className="h-3.5 w-3.5" /> {edit.photo ? 'Another picture' : 'My own picture'}<input type="file" accept="image/*" className="hidden" onChange={e => { void photo(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {edit.photo && <button onClick={() => click({ photo: undefined })} className={btn}>Back to the drawing</button>}
        {err && <span role="alert" className="text-amber-300">{err}</span>}
      </div>
    </div>
  );
}

/** All 100 covers with this post's words; `theme` (the post's own) opens first. */
export function SceneGallery({ theme, current, render, more = [], onPick, onClose }: {
  theme: string; current: string | null;
  render: (id: string) => React.ReactNode;
  /** other designs offered here (word-only covers) */
  more?: Array<{ id: string; name: string }>;
  onPick: (id: string) => void; onClose: () => void;
}) {
  const [on, setOn] = useState<string>(theme);
  const S = 0.17;
  const list = on === 'more' ? more : SCENES.filter(s => on === 'all' || s.theme === on);
  const chip = (id: string, name: string) => <button key={id} onClick={() => setOn(id)} aria-pressed={on === id} className={`rounded-full px-3 py-1 ${on === id ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'}`}>{name}</button>;
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/80 p-4" onClick={onClose} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div role="dialog" aria-label="Covers" className="flex max-h-[92vh] w-full max-w-6xl flex-col rounded-xl border border-slate-700 bg-slate-900 text-xs text-slate-200" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-3"><h3 className="text-base font-semibold text-white">{SCENES.length} covers</h3><span className="text-slate-400">None of them shows a film.</span><button autoFocus onClick={onClose} aria-label="Close" className="ml-auto p-1 text-slate-400 hover:text-white"><X className="h-5 w-5" /></button></div>
        <div className="flex flex-wrap gap-1.5 border-b border-slate-800 px-4 py-2.5">{chip('all', 'All')}{[...SCENE_THEMES].sort((a, b) => Number(b.id === theme) - Number(a.id === theme)).map(t => chip(t.id, t.name))}{more.length > 0 && chip('more', 'Only words')}</div>
        <div className="grid flex-1 content-start gap-3 overflow-y-auto p-4" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${W * S}px, 1fr))` }}>
          {list.map(d => (
            <button key={d.id} onClick={() => { onPick(d.id); onClose(); }} aria-pressed={current === d.id} className={`rounded-lg p-1 text-left ${current === d.id ? 'bg-slate-800 ring-2 ring-pink-500' : 'hover:bg-slate-800'}`} style={{ contentVisibility: 'auto', containIntrinsicSize: `${W * S}px ${1350 * S + 26}px` }}>
              <div style={{ width: W * S, height: 1350 * S, overflow: 'hidden', borderRadius: 6 }}><div style={{ width: W, height: 1350, transform: `scale(${S})`, transformOrigin: 'top left', pointerEvents: 'none' }}>{render(d.id)}</div></div>
              <div className="mt-1 truncate">{d.name}</div>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
