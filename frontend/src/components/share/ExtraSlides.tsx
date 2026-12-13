'use client';
/* eslint-disable @next/next/no-img-element -- export-safe <img> via same-origin proxy / your own uploads */
import React, { useEffect, useRef } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Plus, X } from 'lucide-react';
import { toJpeg } from '@/lib/snapshot';
import { proxied } from '@/lib/ott';
import { PostTheme, frameBackground, textureLayers, titleStyle } from '@/lib/themes';

/**
 * The slides after a cover, for sections that make one picture today (Trending now, On this day):
 * what happened / why it matters / the story / known for / pictures / a question…
 * Facts can start filled in; anything that's your pick (highlights, your take) starts empty with ideas to
 * click. An empty slide is left out of the post — nothing is invented to fill it.
 */
export interface ExtraSlide {
  id: string;
  /** what the editor calls it */
  label: string;
  on: boolean;
  heading: string;
  body: string;
  bullets: string[];
  /** a photo slide: the picture fills the top */
  image?: string | null;
  /** your own upload (blob: url) — not proxied */
  local?: boolean;
  /** click-to-add lines for the bullets (never added for you) */
  ideas?: string[];
  /** what to write when it's empty */
  ask?: string;
  /** ideas for the body text */
  bodyIdeas?: string[];
}

let seq = 0;
export const slideOf = (s: Omit<ExtraSlide, 'id' | 'on' | 'bullets' | 'body'> & Partial<Pick<ExtraSlide, 'on' | 'bullets' | 'body'>>): ExtraSlide =>
  ({ id: `x${++seq}`, on: true, body: '', bullets: [], ...s });

export const slideFilled = (s: ExtraSlide) => s.on && (!!s.body.trim() || s.bullets.some(b => b.trim()) || !!s.image);
export const filledSlides = (ss: ExtraSlide[]) => ss.filter(slideFilled);

const W = 1080;
const H = 1350;
const withTamil = (font: string) => `${font}, var(--font-tamil), "Nirmala UI", sans-serif`;

/** One 1080×1350 slide in the post's theme. */
export function ExtraSlideView({ s, theme, handle, n, total, bw }: { s: ExtraSlide; theme: PostTheme; handle: string; n: number; total: number; bw?: boolean }) {
  const bullets = s.bullets.filter(b => b.trim());
  const img = s.image ? (s.local ? s.image : proxied(s.image)!) : null;
  const long = s.body.length > 260 || bullets.length > 4;
  return (
    <div style={{ width: W, height: H, position: 'relative', overflow: 'hidden', background: frameBackground(theme), color: theme.text, fontFamily: withTamil(theme.bodyFont) }}>
      {img && (
        <>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: bullets.length || s.body ? 760 : H, overflow: 'hidden' }}>
            <img src={img} alt="" crossOrigin={s.local ? undefined : 'anonymous'} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: bw ? 'grayscale(1) contrast(1.05)' : theme.imageFilter }} />
          </div>
          <div style={{ position: 'absolute', left: 0, right: 0, top: bullets.length || s.body ? 520 : 900, height: bullets.length || s.body ? 260 : 450, background: `linear-gradient(180deg, transparent, ${theme.bg[0]})` }} />
        </>
      )}
      {textureLayers(theme).map((st, i) => <div key={i} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...st }} />)}
      <div style={{ position: 'absolute', left: 80, right: 80, top: img ? (bullets.length || s.body ? 790 : 1010) : 140, bottom: 150, display: 'flex', flexDirection: 'column', justifyContent: img ? 'flex-start' : 'center', gap: 34 }}>
        {s.heading && <div style={{ alignSelf: 'flex-start', color: theme.accent, fontWeight: 900, fontSize: 40, letterSpacing: 5, fontFamily: withTamil(theme.bodyFont) }}>{s.heading}</div>}
        {s.body.trim() && <div style={{ ...titleStyle(theme, img ? 44 : long ? 46 : 60), textTransform: 'none', lineHeight: 1.25, whiteSpace: 'pre-line', fontFamily: withTamil(img ? theme.bodyFont : theme.titleFont), fontWeight: img ? 600 : undefined }}>{s.body}</div>}
        {bullets.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: img ? 14 : 22 }}>
            {bullets.map((b, i) => (
              <div key={i} style={{ display: 'flex', gap: 20, fontSize: img ? 34 : bullets.length > 5 ? 36 : 42, lineHeight: 1.3, fontWeight: 600 }}>
                <span style={{ color: theme.accent, fontWeight: 900 }}>▸</span><span>{b}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div style={{ position: 'absolute', left: 80, right: 80, bottom: 56, display: 'flex', justifyContent: 'space-between', fontSize: 28, fontWeight: 700 }}>
        <span style={{ color: theme.accent }}>{handle}</span>
        <span style={{ opacity: 0.7 }}>{n}/{total}</span>
      </div>
    </div>
  );
}

/**
 * Small previews of the filled slides, and `renderRef.current()` → their JPEGs (in order).
 * `first` is the slide number of the first one here (the cover is 1).
 */
export function ExtraSlidesPreview({ slides, theme, handle, bw, renderRef, first = 2, total }: {
  slides: ExtraSlide[]; theme: PostTheme; handle: string; bw?: boolean;
  renderRef: React.MutableRefObject<(() => Promise<Blob[]>) | null>; first?: number; total: number;
}) {
  const refs = useRef<Array<HTMLDivElement | null>>([]);
  const shown = filledSlides(slides);
  useEffect(() => {
    renderRef.current = async () => {
      const out: Blob[] = [];
      for (const el of refs.current.slice(0, shown.length)) {
        if (!el) continue;
        const o = { width: W, height: H, pixelRatio: 1, includeQueryParams: true, quality: 0.95 };
        await toJpeg(el, o).catch(() => null);
        out.push(await (await fetch(await toJpeg(el, o))).blob());
      }
      return out;
    };
  });
  const SC = 0.2;
  if (!shown.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {shown.map((s, i) => (
        <div key={s.id} title={s.label} style={{ width: W * SC, height: H * SC }} className="overflow-hidden rounded border border-slate-700">
          <div style={{ transform: `scale(${SC})`, transformOrigin: 'top left', width: W, height: H }}>
            <div ref={el => { refs.current[i] = el; }}><ExtraSlideView s={s} theme={theme} handle={handle} n={first + i} total={total} bw={bw} /></div>
          </div>
        </div>
      ))}
    </div>
  );
}

const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs';

/** The editor: tick a slide on/off, write it, click ideas in, reorder, add your own photos. */
export function ExtraSlidesEditor({ slides, onChange, pictures = [], photoHint }: {
  slides: ExtraSlide[]; onChange: (s: ExtraSlide[]) => void;
  /** pictures you can put on a photo slide (TMDB) */
  pictures?: Array<{ url: string; label?: string }>;
  photoHint?: string;
}) {
  const set = (id: string, p: Partial<ExtraSlide>) => onChange(slides.map(s => (s.id === id ? { ...s, ...p } : s)));
  const move = (i: number, d: number) => { const n = [...slides]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  const remove = (s: ExtraSlide) => { if (s.local && s.image) URL.revokeObjectURL(s.image); onChange(slides.filter(x => x.id !== s.id)); };
  return (
    <div className="space-y-2">
      {slides.map((s, i) => {
        const filled = slideFilled(s);
        const ideas = (s.ideas || []).filter(x => !s.bullets.includes(x));
        return (
          <div key={s.id} className={`rounded-lg border p-2 space-y-1.5 ${s.on ? 'border-slate-700 bg-slate-950/50' : 'border-slate-800 opacity-60'}`}>
            <div className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={s.on} onChange={e => set(s.id, { on: e.target.checked })} />
              <span className="font-semibold text-white">{s.label}</span>
              {s.on && !filled && <span className="text-amber-300/90">— {s.ask || 'empty, left out'}</span>}
              <span className="ml-auto flex items-center gap-0.5">
                <button onClick={() => move(i, -1)} className="p-0.5 text-slate-500 hover:text-white" title="Earlier"><ArrowUp className="w-3.5 h-3.5" /></button>
                <button onClick={() => move(i, 1)} className="p-0.5 text-slate-500 hover:text-white" title="Later"><ArrowDown className="w-3.5 h-3.5" /></button>
                <button onClick={() => remove(s)} className="p-0.5 text-slate-500 hover:text-red-400" title="Remove"><X className="w-3.5 h-3.5" /></button>
              </span>
            </div>
            {s.on && (
              <>
                <input value={s.heading} onChange={e => set(s.id, { heading: e.target.value })} maxLength={40} className={`${sel} w-full font-semibold`} placeholder="Heading" />
                {s.image && <img src={s.local ? s.image : proxied(s.image)!} alt="" className="h-20 w-auto rounded" />}
                <textarea value={s.body} onChange={e => set(s.id, { body: e.target.value })} rows={2} maxLength={420} className={`${sel} w-full text-sm`} placeholder={s.image ? 'Optional line under the picture' : 'Text (optional if you add points)'} />
                {!!s.bodyIdeas?.length && (
                  <div className="flex flex-wrap gap-1">{s.bodyIdeas.map(x => <button key={x} onClick={() => set(s.id, { body: x })} className="rounded bg-slate-800 hover:bg-slate-700 px-1.5 py-0.5 text-[11px] text-slate-300">+ {x.length > 60 ? `${x.slice(0, 60)}…` : x}</button>)}</div>
                )}
                {s.bullets.map((b, k) => (
                  <div key={k} className="flex items-center gap-1.5">
                    <span className="text-slate-500 text-xs">▸</span>
                    <input value={b} onChange={e => set(s.id, { bullets: s.bullets.map((x, j) => (j === k ? e.target.value : x)) })} maxLength={120} className={`${sel} flex-1`} />
                    <button onClick={() => set(s.id, { bullets: s.bullets.filter((_, j) => j !== k) })} className="p-0.5 text-slate-500 hover:text-red-400"><X className="w-3 h-3" /></button>
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-1">
                  {s.bullets.length < 6 && <button onClick={() => set(s.id, { bullets: [...s.bullets, ''] })} className="flex items-center gap-0.5 text-[11px] text-indigo-300 hover:text-white"><Plus className="w-3 h-3" /> point</button>}
                  {s.bullets.length < 6 && ideas.slice(0, 10).map(x => (
                    <button key={x} onClick={() => set(s.id, { bullets: [...s.bullets, x] })} className="rounded bg-slate-800 hover:bg-slate-700 px-1.5 py-0.5 text-[11px] text-slate-300" title={x}>+ {x.length > 48 ? `${x.slice(0, 48)}…` : x}</button>
                  ))}
                </div>
              </>
            )}
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button onClick={() => onChange([...slides, slideOf({ label: 'Your slide', heading: '', ask: 'write something' })])} className="flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 px-2 py-1 text-slate-200"><Plus className="w-3.5 h-3.5" /> Text slide</button>
        <label className="flex cursor-pointer items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 px-2 py-1 text-slate-200" title={photoHint || 'Your own photo'}>
          <ImagePlus className="w-3.5 h-3.5" /> Your photo slide
          <input type="file" accept="image/*" multiple className="hidden" onChange={e => {
            const fs = [...(e.target.files || [])];
            if (fs.length) onChange([...slides, ...fs.map(f => slideOf({ label: `Photo · ${f.name.slice(0, 24)}`, heading: '', image: URL.createObjectURL(f), local: true }))]);
            e.target.value = '';
          }} />
        </label>
        {pictures.length > 0 && (
          <select value="" onChange={e => { const p = pictures.find(x => x.url === e.target.value); if (p) onChange([...slides, slideOf({ label: `Picture${p.label ? ` · ${p.label}` : ''}`, heading: (p.label || '').toUpperCase(), image: p.url })]); }} className={sel}>
            <option value="">+ Picture slide…</option>
            {pictures.map((p, i) => <option key={p.url} value={p.url}>{p.label || `Picture ${i + 1}`}</option>)}
          </select>
        )}
      </div>
    </div>
  );
}
