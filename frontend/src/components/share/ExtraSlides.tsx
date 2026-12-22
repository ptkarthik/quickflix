'use client';
/* eslint-disable @next/next/no-img-element -- export-safe <img> via same-origin proxy / your own uploads */
import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Image as ImageIcon, ImagePlus, Plus, Search, X } from 'lucide-react';
import { toJpeg } from '@/lib/snapshot';
import { proxied } from '@/lib/ott';
import { PostTheme, frameBackground, textureLayers, titleStyle, readableStyle, isParagraph } from '@/lib/themes';

/**
 * The slides after a cover, for Trending now and On this day — the same kinds the movie carousels have:
 * a hook, facts, awards, a cast/pictures grid, photo slides, your take, a question and an end slide.
 * Facts can start filled in (with their source on the slide); anything that's your pick starts empty with
 * ideas to click. An empty slide is left out of the post — nothing is invented to fill it.
 */
export interface Pic { url: string; label?: string }
export interface ExtraSlide {
  id: string;
  /** what the editor calls it */
  label: string;
  on: boolean;
  heading: string;
  body: string;
  bullets: string[];
  /** a photo slide: the picture fills the slide (text, if any, below it) */
  image?: string | null;
  /** a picture behind the text, darkened */
  bg?: string | null;
  /** a grid of pictures with names (cast, stills, posters) */
  gallery?: Pic[];
  /** the hook: one big line in the middle */
  big?: boolean;
  /** small "Source: …" line for facts */
  source?: string;
  /** click-to-add lines for the bullets (never added for you) */
  ideas?: string[];
  /** what to write when it's empty */
  ask?: string;
  /** ideas for the body text */
  bodyIdeas?: string[];
}

let seq = 0;
export const slideOf = (s: Omit<ExtraSlide, 'id' | 'on' | 'bullets' | 'body'> & Partial<Pick<ExtraSlide, 'on' | 'bullets' | 'body'>>): ExtraSlide =>
  ({ id: `x${++seq}`, on: true, body: '', bullets: [], ...s, ideas: s.ideas?.filter(Boolean), bodyIdeas: s.bodyIdeas?.filter((x, i, a) => x && a.indexOf(x) === i) });

export const slideFilled = (s: ExtraSlide) => s.on && (!!s.body.trim() || s.bullets.some(b => b.trim()) || !!s.image || !!s.gallery?.length);
export const filledSlides = (ss: ExtraSlide[]) => ss.filter(slideFilled);
/** your own uploads / pasted pictures load as they are; web pictures go through the same-origin proxy */
const src = (u: string) => (/^(blob|data):/.test(u) ? u : proxied(u)!);

const W = 1080;
const H = 1350;
const withTamil = (font: string) => `${font}, var(--font-tamil), "Nirmala UI", sans-serif`;

/** One 1080×1350 slide in the post's theme. */
export function ExtraSlideView({ s, theme, handle, n, total, bw }: { s: ExtraSlide; theme: PostTheme; handle: string; n: number; total: number; bw?: boolean }) {
  const bullets = s.bullets.filter(b => b.trim());
  const filter = bw ? 'grayscale(1) contrast(1.05)' : theme.imageFilter;
  const hasText = !!s.body.trim() || bullets.length > 0;
  const long = s.body.length > 260 || bullets.length > 4;
  const gallery = (s.gallery || []).slice(0, 6);
  const cols = gallery.length <= 2 ? gallery.length : gallery.length === 4 ? 2 : 3;
  const img = s.image ? src(s.image) : null;
  const bg = !img && s.bg ? src(s.bg) : null;
  const footer = (
    <div style={{ position: 'absolute', left: 80, right: 80, bottom: 52, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', fontSize: 26, fontWeight: 700, gap: 20 }}>
      <span style={{ color: theme.accent }}>{handle}</span>
      {s.source && <span style={{ opacity: 0.6, fontWeight: 500, fontSize: 22, flex: 1, textAlign: 'center' }}>Source: {s.source}</span>}
      <span style={{ opacity: 0.7 }}>{n}/{total}</span>
    </div>
  );
  return (
    <div style={{ width: W, height: H, position: 'relative', overflow: 'hidden', background: frameBackground(theme), color: theme.text, fontFamily: withTamil(theme.bodyFont) }}>
      {bg && (
        <>
          <img src={bg} alt="" crossOrigin={/^(blob|data):/.test(s.bg!) ? undefined : 'anonymous'} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter }} />
          <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, ${theme.bg[0]}99 0%, ${theme.bg[0]}dd 45%, ${theme.bg[1] || theme.bg[0]}f2 100%)` }} />
        </>
      )}
      {img && (
        <>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: hasText ? 780 : H, overflow: 'hidden' }}>
            <img src={img} alt="" crossOrigin={/^(blob|data):/.test(s.image!) ? undefined : 'anonymous'} style={{ width: '100%', height: '100%', objectFit: 'cover', filter }} />
          </div>
          <div style={{ position: 'absolute', left: 0, right: 0, top: hasText ? 540 : 900, height: hasText ? 260 : 450, background: `linear-gradient(180deg, transparent, ${theme.bg[0]})` }} />
        </>
      )}
      {textureLayers(theme).map((st, i) => <div key={i} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...st }} />)}

      {s.big ? (
        <div style={{ position: 'absolute', left: 90, right: 90, top: 160, bottom: 180, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center', gap: 36 }}>
          {s.heading && <div style={{ color: theme.accent, fontWeight: 900, fontSize: 38, letterSpacing: 6 }}>{s.heading}</div>}
          {s.body.length > 90
            ? <div style={{ ...readableStyle(theme, s.body.length > 200 ? 46 : 54), whiteSpace: 'pre-line', fontFamily: withTamil(theme.bodyFont) }}>{s.body}</div>
            : <div style={{ ...titleStyle(theme, s.body.length > 70 ? 84 : s.body.length > 40 ? 100 : 120), lineHeight: 1.1, fontFamily: withTamil(theme.titleFont) }}>{s.body}</div>}
          {bullets.length > 0 && <div style={{ fontSize: 40, fontWeight: 600, opacity: 0.9 }}>{bullets.join('  •  ')}</div>}
        </div>
      ) : gallery.length ? (
        <div style={{ position: 'absolute', left: 64, right: 64, top: 90, bottom: 140, display: 'flex', flexDirection: 'column', gap: 28 }}>
          {s.heading && <div style={{ color: theme.accent, fontWeight: 900, fontSize: 42, letterSpacing: 5 }}>{s.heading}</div>}
          {s.body.trim() && <div style={{ fontSize: 36, fontWeight: 600, lineHeight: 1.25 }}>{s.body}</div>}
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 22, minHeight: 0 }}>
            {gallery.map((g, i) => (
              <div key={i} style={{ position: 'relative', borderRadius: 18, overflow: 'hidden', background: '#0006', minHeight: 0 }}>
                <img src={src(g.url)} alt="" crossOrigin={/^(blob|data):/.test(g.url) ? undefined : 'anonymous'} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 25%', filter }} />
                {g.label && (
                  <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '40px 16px 14px', background: 'linear-gradient(180deg, transparent, #000d)', color: '#fff', fontSize: cols === 3 ? 26 : 32, fontWeight: 700, lineHeight: 1.2 }}>{g.label}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div style={{ position: 'absolute', left: 80, right: 80, top: img ? (hasText ? 800 : 1010) : 140, bottom: 150, display: 'flex', flexDirection: 'column', justifyContent: img ? 'flex-start' : 'center', gap: 34 }}>
          {s.heading && <div style={{ alignSelf: 'flex-start', color: theme.accent, fontWeight: 900, fontSize: 42, letterSpacing: 5 }}>{s.heading}</div>}
          {s.body.trim() && (img || isParagraph(s.body)
            ? <div style={{ ...readableStyle(theme, img ? 44 : long ? 44 : 50), whiteSpace: 'pre-line', fontFamily: withTamil(theme.bodyFont) }}>{s.body}</div>
            : <div style={{ ...titleStyle(theme, 62), textTransform: 'none', lineHeight: 1.25, whiteSpace: 'pre-line', fontFamily: withTamil(theme.titleFont) }}>{s.body}</div>)}
          {bullets.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: img ? 14 : 24 }}>
              {bullets.map((b, i) => (
                <div key={i} style={{ display: 'flex', gap: 20, fontSize: img ? 34 : bullets.length > 5 ? 38 : 44, lineHeight: 1.28, fontWeight: 600 }}>
                  <span style={{ color: theme.accent, fontWeight: 900 }}>▸</span><span>{b}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {footer}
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
  const [open, setOpen] = useState<number | null>(null);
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
    <>
      <div className="flex flex-wrap gap-2">
        {shown.map((s, i) => (
          <button key={s.id} title={`${s.label} — click to see it bigger`} onClick={() => setOpen(i)} style={{ width: W * SC, height: H * SC }} className="overflow-hidden rounded border border-slate-700 hover:border-indigo-400 text-left">
            <div style={{ transform: `scale(${SC})`, transformOrigin: 'top left', width: W, height: H }}>
              <div ref={el => { refs.current[i] = el; }}><ExtraSlideView s={s} theme={theme} handle={handle} n={first + i} total={total} bw={bw} /></div>
            </div>
          </button>
        ))}
      </div>
      {open != null && shown[open] && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4" onClick={() => setOpen(null)}>
          <div style={{ width: W * 0.5, height: H * 0.5 }} className="overflow-hidden rounded-lg" onClick={e => e.stopPropagation()}>
            <div style={{ transform: 'scale(0.5)', transformOrigin: 'top left', width: W, height: H }}>
              <ExtraSlideView s={shown[open]} theme={theme} handle={handle} n={first + open} total={total} bw={bw} />
            </div>
          </div>
          <div className="absolute bottom-6 flex gap-2 text-sm">
            <button onClick={e => { e.stopPropagation(); setOpen(o => Math.max(0, (o ?? 0) - 1)); }} className="rounded bg-slate-800 px-3 py-1 text-white">← Prev</button>
            <button onClick={e => { e.stopPropagation(); setOpen(o => Math.min(shown.length - 1, (o ?? 0) + 1)); }} className="rounded bg-slate-800 px-3 py-1 text-white">Next →</button>
            <button onClick={() => setOpen(null)} className="rounded bg-slate-700 px-3 py-1 text-white">Close</button>
          </div>
        </div>
      )}
    </>
  );
}

const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs';

/** A strip of picture thumbnails to click. */
function PicStrip({ pictures, onPick, picked = [] }: { pictures: Pic[]; onPick: (p: Pic) => void; picked?: string[] }) {
  if (!pictures.length) return <p className="text-[11px] text-slate-500">No pictures yet — use “Find pictures” or upload your own.</p>;
  return (
    <div className="flex gap-1 overflow-x-auto pb-1">
      {pictures.map(p => (
        <button key={p.url} onClick={() => onPick(p)} title={p.label || ''} className={`relative shrink-0 rounded overflow-hidden border-2 ${picked.includes(p.url) ? 'border-indigo-500' : 'border-transparent hover:border-slate-500'}`}>
          <img src={src(p.url)} alt="" className="h-14 w-auto max-w-[110px] object-cover" />
        </button>
      ))}
    </div>
  );
}

/** The editor: tick a slide on/off, write it, click ideas in, pick its picture(s), reorder, add your own photos. */
export function ExtraSlidesEditor({ slides, onChange, pictures = [], photoHint, onFind }: {
  slides: ExtraSlide[]; onChange: (s: ExtraSlide[]) => void;
  /** pictures you can put on slides */
  pictures?: Pic[];
  photoHint?: string;
  /** opens the picture finder (web / TMDB) */
  onFind?: () => void;
}) {
  const [picFor, setPicFor] = useState<string | null>(null);
  const set = (id: string, p: Partial<ExtraSlide>) => onChange(slides.map(s => (s.id === id ? { ...s, ...p } : s)));
  const move = (i: number, d: number) => { const n = [...slides]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  const remove = (s: ExtraSlide) => onChange(slides.filter(x => x.id !== s.id));
  return (
    <div className="space-y-2">
      {slides.map((s, i) => {
        const filled = slideFilled(s);
        const ideas = (s.ideas || []).filter(x => !s.bullets.includes(x));
        const isGallery = !!s.gallery;
        const picOpen = picFor === s.id;
        return (
          <div key={s.id} className={`rounded-lg border p-2 space-y-1.5 ${s.on ? 'border-slate-700 bg-slate-950/50' : 'border-slate-800 opacity-60'}`}>
            <div className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={s.on} onChange={e => set(s.id, { on: e.target.checked })} />
              <span className="font-semibold text-white">{s.label}</span>
              {s.source && <span className="text-[10px] text-emerald-300/80">✓ {s.source}</span>}
              {s.on && !filled && <span className="text-amber-300/90">— {s.ask || 'empty, left out'}</span>}
              <span className="ml-auto flex items-center gap-0.5">
                {s.on && (
                  <button onClick={() => setPicFor(picOpen ? null : s.id)} className={`flex items-center gap-1 rounded px-1.5 py-0.5 ${picOpen ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`} title={isGallery ? 'Pictures in the grid' : s.image ? 'Change the photo' : 'Picture behind the text'}>
                    <ImageIcon className="w-3.5 h-3.5" />{isGallery ? ` ${s.gallery!.length}` : s.bg || s.image ? ' ✓' : ''}
                  </button>
                )}
                <button onClick={() => move(i, -1)} className="p-0.5 text-slate-500 hover:text-white" title="Earlier"><ArrowUp className="w-3.5 h-3.5" /></button>
                <button onClick={() => move(i, 1)} className="p-0.5 text-slate-500 hover:text-white" title="Later"><ArrowDown className="w-3.5 h-3.5" /></button>
                <button onClick={() => remove(s)} className="p-0.5 text-slate-500 hover:text-red-400" title="Remove"><X className="w-3.5 h-3.5" /></button>
              </span>
            </div>
            {s.on && (
              <>
                {picOpen && (
                  <div className="rounded-md border border-slate-700 bg-slate-900 p-1.5 space-y-1">
                    {isGallery ? (
                      <>
                        <div className="flex flex-wrap gap-1">
                          {s.gallery!.map((g, k) => (
                            <span key={g.url} className="relative">
                              <img src={src(g.url)} alt="" className="h-14 w-auto rounded" />
                              <input value={g.label || ''} onChange={e => set(s.id, { gallery: s.gallery!.map((x, j) => (j === k ? { ...x, label: e.target.value } : x)) })} className="absolute bottom-0 left-0 right-0 bg-black/70 text-[9px] text-white px-0.5" />
                              <button onClick={() => set(s.id, { gallery: s.gallery!.filter((_, j) => j !== k) })} className="absolute -top-1 -right-1 rounded-full bg-slate-800 p-0.5 text-slate-300 hover:text-red-400"><X className="w-2.5 h-2.5" /></button>
                            </span>
                          ))}
                        </div>
                        <p className="text-[10px] text-slate-500">Click to add (up to 6) — the name under each picture can be edited.</p>
                        <PicStrip pictures={pictures} picked={s.gallery!.map(g => g.url)} onPick={p => set(s.id, { gallery: s.gallery!.some(g => g.url === p.url) ? s.gallery!.filter(g => g.url !== p.url) : [...s.gallery!, p].slice(0, 6) })} />
                      </>
                    ) : (
                      <>
                        <div className="flex items-center gap-2 text-[10px] text-slate-400">
                          <span>{s.image ? 'The photo of this slide' : 'A picture behind the text (darkened)'}</span>
                          {(s.bg || s.image) && <button onClick={() => set(s.id, s.image ? { image: null } : { bg: null })} className="text-slate-300 underline hover:text-white">no picture</button>}
                        </div>
                        <PicStrip pictures={pictures} picked={[s.bg || '', s.image || '']} onPick={p => set(s.id, s.image ? { image: p.url } : { bg: p.url })} />
                      </>
                    )}
                  </div>
                )}
                <input value={s.heading} onChange={e => set(s.id, { heading: e.target.value })} maxLength={40} className={`${sel} w-full font-semibold`} placeholder="Heading" />
                {s.image && !picOpen && <img src={src(s.image)} alt="" className="h-20 w-auto rounded" />}
                <textarea value={s.body} onChange={e => set(s.id, { body: e.target.value })} rows={s.big ? 2 : 2} maxLength={420} className={`${sel} w-full text-sm`} placeholder={s.big ? 'The hook — one big line' : s.image ? 'Optional line under the picture' : isGallery ? 'Optional line above the pictures' : 'Text (optional if you add points)'} />
                {!!s.bodyIdeas?.length && (
                  <div className="flex flex-wrap gap-1">{s.bodyIdeas.filter(x => x !== s.body).map(x => <button key={x} onClick={() => set(s.id, { body: x })} className="rounded bg-slate-800 hover:bg-slate-700 px-1.5 py-0.5 text-[11px] text-slate-300 text-left" title={x}>+ {x.length > 70 ? `${x.slice(0, 70)}…` : x}</button>)}</div>
                )}
                {!isGallery && s.bullets.map((b, k) => (
                  <div key={k} className="flex items-center gap-1.5">
                    <span className="text-slate-500 text-xs">▸</span>
                    <input value={b} onChange={e => set(s.id, { bullets: s.bullets.map((x, j) => (j === k ? e.target.value : x)) })} maxLength={120} className={`${sel} flex-1`} />
                    <button onClick={() => set(s.id, { bullets: s.bullets.filter((_, j) => j !== k) })} className="p-0.5 text-slate-500 hover:text-red-400"><X className="w-3 h-3" /></button>
                  </div>
                ))}
                {!isGallery && !s.big && (
                  <div className="flex flex-wrap items-center gap-1">
                    {s.bullets.length < 6 && <button onClick={() => set(s.id, { bullets: [...s.bullets, ''] })} className="flex items-center gap-0.5 text-[11px] text-indigo-300 hover:text-white"><Plus className="w-3 h-3" /> point</button>}
                    {s.bullets.length < 6 && ideas.slice(0, 12).map(x => (
                      <button key={x} onClick={() => set(s.id, { bullets: [...s.bullets, x] })} className="rounded bg-slate-800 hover:bg-slate-700 px-1.5 py-0.5 text-[11px] text-slate-300" title={x}>+ {x.length > 52 ? `${x.slice(0, 52)}…` : x}</button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button onClick={() => onChange([...slides, slideOf({ label: 'Your slide', heading: '', ask: 'write something' })])} className="flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 px-2 py-1 text-slate-200"><Plus className="w-3.5 h-3.5" /> Text slide</button>
        <button onClick={() => onChange([...slides, slideOf({ label: 'Pictures grid', heading: 'IN PICTURES', gallery: [], ask: 'click the picture icon to add pictures' })])} className="flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 px-2 py-1 text-slate-200"><Plus className="w-3.5 h-3.5" /> Pictures grid</button>
        {pictures.length > 0 && (
          <select value="" onChange={e => { const p = pictures.find(x => x.url === e.target.value); if (p) onChange([...slides, slideOf({ label: `Photo${p.label ? ` · ${p.label}` : ''}`, heading: (p.label || '').toUpperCase().slice(0, 40), image: p.url })]); }} className={sel}>
            <option value="">+ Photo slide…</option>
            {pictures.map((p, i) => <option key={p.url} value={p.url}>{p.label || `Picture ${i + 1}`}</option>)}
          </select>
        )}
        {onFind && <button onClick={onFind} className="flex items-center gap-1 rounded-md bg-gradient-to-r from-sky-700 to-indigo-700 px-2 py-1 text-white"><Search className="w-3.5 h-3.5" /> Find pictures</button>}
        <label className="flex cursor-pointer items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 px-2 py-1 text-slate-200" title={photoHint || 'Your own photo'}>
          <ImagePlus className="w-3.5 h-3.5" /> Your photos
          <input type="file" accept="image/*" multiple className="hidden" onChange={e => {
            const fs = [...(e.target.files || [])];
            if (fs.length) onChange([...slides, ...fs.map(f => slideOf({ label: `Photo · ${f.name.slice(0, 24)}`, heading: '', image: URL.createObjectURL(f) }))]);
            e.target.value = '';
          }} />
        </label>
      </div>
    </div>
  );
}
