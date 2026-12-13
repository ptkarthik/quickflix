'use client';
import React, { useEffect, useRef, useState } from 'react';
import { Bookmark, ChevronLeft, ChevronRight, Copy, EyeOff, GripVertical, Heart, MessageCircle, MoreHorizontal, Plus, Send, Trash2, Undo2 } from 'lucide-react';
import type { PostTheme } from '@/lib/themes';
import { CHAR_KIND_LABEL, CharDesign, CharSlide, CharSlideKind, slideLabel } from '@/lib/characters';
import { CharSlideView, SLIDE_H, SLIDE_W, type SlideExtras } from './CharSlideView';

/** the phone's width — Instagram shows a 4:5 carousel full width */
const PHONE_W = 360;
const SCALE = PHONE_W / SLIDE_W;
const THUMB = 92;
const TS = THUMB / SLIDE_W;

/**
 * The carousel as Instagram will show it (header, 4:5 slides you swipe, the dots, the caption) — and under it the
 * slides in order: drag to reorder, duplicate, delete, add a new one or bring a removed one back. Clicking a slide
 * opens it in the editor.
 */
export function InstagramCarousel({ slides, current, onSelect, design, theme, extras, handle, caption, nodeRef, onRemove, onDuplicate, onAdd, onAddKind, onRestore, onMove }: {
  slides: CharSlide[];
  /** the slide open in the editor */
  current: CharSlide | undefined;
  onSelect: (s: CharSlide) => void;
  design: CharDesign;
  theme: PostTheme;
  extras: (s: CharSlide) => SlideExtras | null;
  handle: string;
  caption: string;
  /** full-size slide nodes (the JPEGs are made from these) */
  nodeRef: (id: string, el: HTMLDivElement | null) => void;
  onRemove: (s: CharSlide) => void;
  onDuplicate: (s: CharSlide) => void;
  /** a new text slide after this one */
  onAdd: (after: CharSlide | undefined) => void;
  /** add a hook / poll / verdict / signature slide after this one */
  onAddKind?: (kind: CharSlideKind, after: CharSlide | undefined) => void;
  onRestore: (s: CharSlide) => void;
  /** put `from` where `to` is */
  onMove: (from: CharSlide, to: CharSlide) => void;
}) {
  const on = slides.filter(s => s.on);
  const hidden = slides.filter(s => !s.on);
  const idx = Math.max(0, on.findIndex(s => s.id === current?.id));
  const shown = current && current.on ? current : on[idx];
  const [more, setMore] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const go = (d: -1 | 1) => { const n = on[idx + d]; if (n) onSelect(n); };

  // keep the open slide in view in the strip
  useEffect(() => {
    strip.current?.querySelector<HTMLElement>(`[data-slide="${current?.id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [current?.id]);

  const name = handle.replace(/^@/, '') || 'yourhandle';
  const capText = caption.trim();
  const firstBreak = capText.indexOf('\n');
  const short = capText.length > 110 || firstBreak > -1 ? capText.slice(0, Math.min(110, firstBreak > -1 ? firstBreak : 110)) : capText;

  return (
    <div className="space-y-3" style={{ width: PHONE_W + 24 }}>
      {/* ── the phone ── */}
      <div className="rounded-[34px] border border-slate-700 bg-black p-3 shadow-2xl shadow-black/60" onKeyDown={e => { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); }} tabIndex={0}>
        <div className="overflow-hidden rounded-[24px] bg-black text-white" style={{ width: PHONE_W }}>
          {/* status bar + post header */}
          <div className="flex items-center justify-between px-4 pt-2 text-[11px] font-semibold text-white/80"><span>9:41</span><span className="h-4 w-20 rounded-full bg-slate-900" /><span>5G ▮▮▮</span></div>
          <div className="flex items-center gap-2.5 px-3 py-2.5">
            <span className="rounded-full p-[2px]" style={{ background: 'linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7)' }}>
              <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-black text-[13px] font-bold uppercase" style={{ background: theme.accent, color: '#000' }}>{name[0]}</span>
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[13px] font-semibold">{name}</div>
              <div className="truncate text-[11px] text-white/60">Character spotlight</div>
            </div>
            <MoreHorizontal className="h-5 w-5 text-white/80" />
          </div>

          {/* the slide */}
          <div className="group relative bg-neutral-900" style={{ width: PHONE_W, height: SLIDE_H * SCALE }}>
            {shown && extras(shown) ? (
              <div style={{ transform: `scale(${SCALE})`, transformOrigin: 'top left', width: SLIDE_W, height: SLIDE_H }}>
                <CharSlideView slide={shown} design={design} theme={theme} x={extras(shown)!} />
              </div>
            ) : <div className="flex h-full items-center justify-center text-sm text-white/50">No slides — add one below</div>}
            {on.length > 1 && <span className="absolute right-3 top-3 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold">{idx + 1}/{on.length}</span>}
            {idx > 0 && <button onClick={() => go(-1)} aria-label="Previous slide" className="absolute left-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-black opacity-0 shadow transition group-hover:opacity-100"><ChevronLeft className="h-4 w-4" /></button>}
            {idx < on.length - 1 && <button onClick={() => go(1)} aria-label="Next slide" className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-black opacity-0 shadow transition group-hover:opacity-100"><ChevronRight className="h-4 w-4" /></button>}
            {current && !current.on && <div className="absolute inset-x-0 bottom-0 bg-amber-500/90 px-3 py-1.5 text-center text-[11px] font-semibold text-black">“{slideLabel(current)}” is removed — it isn’t in the post</div>}
          </div>

          {/* actions + dots */}
          <div className="relative flex items-center px-3 pt-2.5">
            <div className="flex items-center gap-3.5"><Heart className="h-6 w-6" /><MessageCircle className="h-6 w-6 -scale-x-100" /><Send className="h-6 w-6" /></div>
            <div className="absolute left-1/2 flex -translate-x-1/2 gap-1">
              {on.slice(0, 20).map((s, i) => <button key={s.id} onClick={() => onSelect(s)} aria-label={`Slide ${i + 1}`} className={`h-1.5 w-1.5 rounded-full ${i === idx ? 'bg-sky-500' : 'bg-white/35'}`} />)}
            </div>
            <Bookmark className="ml-auto h-6 w-6" />
          </div>
          {/* caption, as the feed shows it */}
          <div className="px-3 pb-4 pt-2 text-[13px] leading-snug">
            <div className="whitespace-pre-line break-words"><span className="font-semibold">{name}</span>{' '}{more ? capText : short}{!more && short !== capText && <button onClick={() => setMore(true)} className="text-white/50">… more</button>}</div>
            {more && <button onClick={() => setMore(false)} className="mt-1 text-white/50">less</button>}
            <div className="mt-1.5 text-[11px] uppercase tracking-wide text-white/40">Preview · not posted</div>
          </div>
        </div>
      </div>

      {/* ── the slides in order ── */}
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-xs">
        <div className="mb-2 flex items-center gap-2">
          <span className="font-semibold text-slate-200">Slides in the post</span>
          <span className={on.length > 20 ? 'text-rose-300' : on.length >= 10 ? 'text-emerald-300' : 'text-amber-300'}>{on.length}/20</span>
          <span className="ml-auto text-[10px] text-slate-500">drag to reorder · click to edit</span>
        </div>
        {on.length > 10 && <p className="mb-2 rounded bg-amber-950/50 px-2 py-1 text-[10px] text-amber-300">Over 10: “Post to Instagram” can post only 10 (Instagram’s API limit). Use “Send to phone” to post all {on.length} from the Instagram app, or remove {on.length - 10}.</p>}
        <div ref={strip} className="flex gap-2 overflow-x-auto pb-2">
          {on.map((s, i) => {
            const x = extras(s);
            const sel = current?.id === s.id;
            return x ? (
              <div key={s.id} data-slide={s.id} draggable
                onDragStart={e => { setDrag(s.id); e.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={e => { e.preventDefault(); setOver(s.id); }}
                onDragLeave={() => setOver(o => (o === s.id ? null : o))}
                onDrop={e => { e.preventDefault(); const f = slides.find(y => y.id === drag); if (f && f.id !== s.id) onMove(f, s); setDrag(null); setOver(null); }}
                onDragEnd={() => { setDrag(null); setOver(null); }}
                className={`group relative shrink-0 cursor-grab ${drag === s.id ? 'opacity-40' : ''}`} style={{ width: THUMB }}>
                <button onClick={() => onSelect(s)} title={slideLabel(s)} className={`block overflow-hidden rounded-md ${sel ? 'ring-2 ring-sky-400' : over === s.id ? 'ring-2 ring-emerald-400' : 'ring-1 ring-slate-700 hover:ring-slate-500'}`} style={{ width: THUMB, height: SLIDE_H * TS }}>
                  <div style={{ transform: `scale(${TS})`, transformOrigin: 'top left', width: SLIDE_W, height: SLIDE_H, pointerEvents: 'none' }}>
                    <CharSlideView ref={el => nodeRef(s.id, el)} slide={s} design={design} theme={theme} x={x} />
                  </div>
                </button>
                <span className="pointer-events-none absolute left-1 top-1 rounded bg-black/75 px-1 text-[10px] font-bold text-white">{i + 1}</span>
                <GripVertical className="pointer-events-none absolute right-0.5 top-1 h-3.5 w-3.5 text-white/70 opacity-0 group-hover:opacity-100" />
                <div className="absolute inset-x-1 bottom-1 flex justify-end gap-1 opacity-0 transition group-hover:opacity-100">
                  <button onClick={() => onDuplicate(s)} title="Duplicate" className="rounded bg-black/80 p-1 text-white hover:bg-sky-600"><Copy className="h-3 w-3" /></button>
                  <button onClick={() => onRemove(s)} title={s.id.startsWith('custom-') ? 'Delete' : 'Remove from the post (you can bring it back)'} className="rounded bg-black/80 p-1 text-white hover:bg-rose-600">{s.id.startsWith('custom-') ? <Trash2 className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}</button>
                </div>
                <div className="mt-1 truncate text-center text-[10px] text-slate-400">{slideLabel(s)}</div>
              </div>
            ) : null;
          })}
          {/* add */}
          <div className="relative shrink-0" style={{ width: THUMB }}>
            <button onClick={() => setMenu(m => !m)} disabled={on.length >= 20} title={on.length >= 20 ? 'Instagram takes 20 at most' : 'Add a slide'} className="flex w-full flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-slate-600 text-slate-400 hover:border-sky-400 hover:text-sky-300 disabled:opacity-40" style={{ height: SLIDE_H * TS }}>
              <Plus className="h-5 w-5" /> <span className="text-[10px]">Add slide</span>
            </button>
          </div>
        </div>
        {menu && (
          <div className="mt-1 space-y-1 rounded-lg border border-slate-700 bg-slate-950 p-2">
            <button onClick={() => { onAdd(current); setMenu(false); }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-slate-200 hover:bg-slate-800"><Plus className="h-3.5 w-3.5" /> New text slide <span className="text-slate-500">(after the open slide)</span></button>
            {onAddKind && (
              <div className="flex flex-wrap gap-1 px-2 py-1">
                {(Object.keys(CHAR_KIND_LABEL) as CharSlideKind[]).map(k => (
                  <button key={k} onClick={() => { onAddKind(k, current); setMenu(false); }} className="rounded-md bg-indigo-700/50 hover:bg-indigo-600 px-2 py-1 text-[11px] text-white">+ {CHAR_KIND_LABEL[k]}</button>
                ))}
              </div>
            )}
            {hidden.length > 0 && <div className="px-2 pt-1 text-[10px] uppercase tracking-wide text-slate-500">Bring back</div>}
            {hidden.map(s => (
              <button key={s.id} onClick={() => { onRestore(s); setMenu(false); }} className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-slate-300 hover:bg-slate-800">
                <Undo2 className="h-3.5 w-3.5" /> {slideLabel(s)} {!s.heading && !s.body && !['critics', 'verdict'].includes(s.id) && <span className="text-amber-400/80">(empty — write it after)</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
