'use client';
/* eslint-disable @next/next/no-img-element -- local pictures */
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, PenLine, X } from 'lucide-react';

/** One picture, slide or clip of the Reel, to look at before (or after) it's in there. */
export interface Peek {
  id: string;
  label: string;
  /** a 1080×1920 slide, or a picture's address; neither = only its words */
  node?: React.ReactNode;
  img?: string;
  /** in the Reel now */
  on: boolean;
  onToggle?: () => void;
  onEdit?: () => void;
  /** its words, under the picture */
  below?: React.ReactNode;
}

export function PeekPic({ p, w }: { p: Peek; w: number }) {
  const h = (w * 1920) / 1080;
  return (
    <div style={{ width: w, height: h }} className="relative shrink-0 overflow-hidden rounded-md bg-black">
      {p.node ? <div style={{ width: 1080, height: 1920, transform: `scale(${w / 1080})`, transformOrigin: 'top left', pointerEvents: 'none' }}>{p.node}</div>
        : p.img ? <img src={p.img} alt="" className="h-full w-full object-contain" />
          : <span className="flex h-full items-center justify-center p-2 text-center text-[11px] text-slate-300">{p.label}</span>}
    </div>
  );
}

/** Pointing at a card: what's inside it. */
export function PeekHover({ items, at, note }: { items: Peek[]; at: DOMRect; note: string }) {
  const max = 6, w = 92;
  const list = items.slice(0, max);
  const width = Math.max(200, list.length * (w + 8) + 16);
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, at.left));
  const high = 236;
  const top = at.bottom + 8 + high < window.innerHeight ? at.bottom + 8 : Math.max(8, at.top - 8 - high);
  return createPortal(
    <div role="tooltip" style={{ position: 'fixed', left, top, width, zIndex: 2000 }} className="pointer-events-none rounded-lg border border-slate-600 bg-slate-900 p-2 text-[11px] text-slate-200 shadow-2xl">
      <div className="flex gap-2">{list.map(p => <div key={p.id} style={{ width: w }}><PeekPic p={p} w={w} /><div className="mt-1 truncate">{p.label}</div></div>)}</div>
      <div className="mt-1.5 text-slate-400">{items.length > max ? `and ${items.length - max} more. ` : ''}{note}</div>
    </div>, document.body);
}

/** Everything of one kind: each with its picture, in or out on its own; click one to see it big. */
export function PeekGrid({ items, empty }: { items: Peek[]; empty?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const k = items.findIndex(p => p.id === open);
  if (!items.length) return empty ? <p className="text-slate-400">{empty}</p> : null;
  return (
    <>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
        {items.map(p => (
          <div key={p.id} data-peek={p.id} className={`flex flex-col items-center gap-1.5 rounded-lg border p-2 ${p.on ? 'border-pink-600/70 bg-pink-950/20' : 'border-slate-700 bg-slate-950/40'}`}>
            <button onClick={() => setOpen(p.id)} title="See it big" aria-label={`See ${p.label}`} className={`rounded-md hover:ring-2 hover:ring-pink-500 ${p.on ? '' : 'opacity-50 hover:opacity-100'}`}><PeekPic p={p} w={126} /></button>
            <div className="w-full truncate text-center text-slate-200" title={p.label}>{p.label}</div>
            {p.onToggle && <label className="flex cursor-pointer items-center gap-1.5 text-[11px]"><input type="checkbox" checked={p.on} onChange={p.onToggle} className="accent-pink-500" /> In the Reel</label>}
            {p.below}
          </div>
        ))}
      </div>
      {k >= 0 && <PeekBig items={items} k={k} onGo={i => setOpen(items[i].id)} onClose={() => setOpen(null)} />}
    </>
  );
}

function PeekBig({ items, k, onGo, onClose }: { items: Peek[]; k: number; onGo: (i: number) => void; onClose: () => void }) {
  const p = items[k];
  const go = (d: number) => onGo((k + d + items.length) % items.length);
  // its own keys, before the Reel maker's shortcuts get them
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose(); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); return; }
      e.stopImmediatePropagation();
      e.preventDefault();
    };
    window.addEventListener('keydown', f, true);
    return () => window.removeEventListener('keydown', f, true);
  });
  const w = Math.min(420, ((window.innerHeight - 130) * 1080) / 1920, window.innerWidth - 140);
  const arrow = 'rounded-full bg-slate-800 p-2 text-white hover:bg-slate-700';
  return createPortal(
    <div role="dialog" aria-modal aria-label={p.label} onClick={e => { e.stopPropagation(); onClose(); }} style={{ zIndex: 2001 }} className="fixed inset-0 flex items-center justify-center bg-black/80 text-xs text-slate-200">
      <div onClick={e => e.stopPropagation()} className="flex flex-col items-center gap-3">
        <div className="flex w-full items-center gap-3"><span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{p.label}</span><span className="tabular-nums text-slate-400">{k + 1} of {items.length}</span><button autoFocus onClick={onClose} aria-label="Close" className="rounded-md bg-slate-800 p-1.5 hover:bg-slate-700"><X className="h-4 w-4" /></button></div>
        <div className="flex items-center gap-3">
          <button onClick={() => go(-1)} aria-label="Previous" className={arrow}><ChevronLeft className="h-5 w-5" /></button>
          <PeekPic p={p} w={w} />
          <button onClick={() => go(1)} aria-label="Next" className={arrow}><ChevronRight className="h-5 w-5" /></button>
        </div>
        <div className="flex h-8 items-center gap-4">
          {p.onToggle && <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={p.on} onChange={p.onToggle} className="accent-pink-500" /> In the Reel</label>}
          {p.on && p.onEdit && <button onClick={() => { onClose(); p.onEdit!(); }} className="flex items-center gap-1.5 rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-500"><PenLine className="h-3.5 w-3.5" /> Edit it</button>}
        </div>
      </div>
    </div>, document.body);
}
