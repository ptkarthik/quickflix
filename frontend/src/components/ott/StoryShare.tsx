'use client';
/* eslint-disable @next/next/no-img-element -- local blob previews */
import React, { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Smartphone, X } from 'lucide-react';
import { storyFrames } from '@/lib/storyFrame';
import { SendToPhone } from './SendToPhone';
import { OPEN_STORY } from '@/components/share/PlatformBar';

const TOPS = ['New post 👇 Tap to see', 'Swipe through on my feed 👉', 'Must watch 🔥', 'Full list on my page 📌', 'Out now 🍿'];

/** The brand handle and colour the post desks use (saved by the Brand box). */
function savedBrand(): { handle: string; accent: string } {
  try { return { handle: '@yourhandle', accent: '#e11d74', ...JSON.parse(localStorage.getItem('ott.brand') || '{}') }; } catch { return { handle: '@yourhandle', accent: '#e11d74' }; }
}

/**
 * "Also as a Story": the same post as Instagram Story pictures (1080×1920) — every slide, or just the first,
 * centred on a blurred copy with a line on top. Download or send to your phone, then post them as Stories in the app
 * (add a link / poll / music sticker there).
 */
export function StoryShare({ renderImages, title, sendBlocked }: { renderImages: () => Promise<Blob[]>; title: string; sendBlocked?: string | null }) {
  const [open, setOpen] = useState(false);
  const [which, setWhich] = useState<'first' | 'all'>('first');
  const [top, setTop] = useState(TOPS[0]);
  const [custom, setCustom] = useState('');
  const [handleOn, setHandleOn] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [frames, setFrames] = useState<Array<{ blob: Blob; url: string }>>([]);
  useEffect(() => () => frames.forEach(f => URL.revokeObjectURL(f.url)), [frames]);
  // "Story (9:16)" in the Instagram menu: open here when it's for the post this sits in
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (id && box.current?.closest(`#${id}`)) setOpen(true);
    };
    window.addEventListener(OPEN_STORY, on);
    return () => window.removeEventListener(OPEN_STORY, on);
  }, []);

  const make = async (): Promise<Blob[]> => {
    setBusy(true);
    setErr(null);
    try {
      const all = await renderImages();
      const pick = which === 'first' ? all.slice(0, 1) : all;
      const b = savedBrand();
      const out = await storyFrames(pick, { top: top === 'custom' ? custom : top, bottom: handleOn ? b.handle : '', accent: b.accent });
      setFrames(out.map(blob => ({ blob, url: URL.createObjectURL(blob) })));
      return out;
    } catch (e) {
      setErr((e as Error).message);
      return [];
    } finally {
      setBusy(false);
    }
  };
  const download = async () => {
    const list = frames.length ? frames.map(f => f.blob) : await make();
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'story';
    list.forEach((b, i) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `${slug}-story-${String(i + 1).padStart(2, '0')}.jpg`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    });
  };

  if (!open) {
    return (
      <div ref={box}><button onClick={() => setOpen(true)} className="flex items-center gap-1.5 rounded-md bg-gradient-to-r from-fuchsia-700/70 to-orange-600/70 hover:from-fuchsia-600 hover:to-orange-500 px-3 py-1.5 text-xs font-semibold text-white">
        <Smartphone className="w-3.5 h-3.5" /> Also as a Story (9:16)
      </button></div>
    );
  }
  const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs';
  return (
    <div ref={box} className="space-y-2 rounded-lg border border-fuchsia-900/60 bg-fuchsia-950/20 p-2.5 text-xs text-slate-300">
      <div className="flex items-center gap-2">
        <span className="font-semibold text-slate-100">Story version (1080×1920)</span>
        <button onClick={() => { setOpen(false); setFrames([]); }} className="ml-auto p-0.5 text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select value={which} onChange={e => { setWhich(e.target.value as 'first' | 'all'); setFrames([]); }} className={sel}>
          <option value="first">First slide only (teaser)</option>
          <option value="all">Every slide (one Story each)</option>
        </select>
        <select value={top} onChange={e => { setTop(e.target.value); setFrames([]); }} className={sel} title="Line above the picture">
          {TOPS.map(t => <option key={t} value={t}>{t}</option>)}
          <option value="custom">Your own line…</option>
          <option value="">No line</option>
        </select>
        {top === 'custom' && <input value={custom} onChange={e => { setCustom(e.target.value); setFrames([]); }} maxLength={40} placeholder="Line above the picture" className={`${sel} w-48`} />}
        <label className="flex items-center gap-1"><input type="checkbox" checked={handleOn} onChange={e => { setHandleOn(e.target.checked); setFrames([]); }} /> My handle below</label>
        <button onClick={() => void make()} disabled={busy} className="rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-50 px-2.5 py-1 text-slate-100">
          {busy ? <Loader2 className="inline w-3.5 h-3.5 animate-spin" /> : 'Preview'}
        </button>
        <button onClick={() => void download()} disabled={busy} className="flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-50 px-2.5 py-1 text-slate-100"><Download className="w-3.5 h-3.5" /> Download</button>
        <SendToPhone render={async () => (frames.length ? frames.map(f => f.blob) : await make())} caption="" title={`${title} — Story`} compact disabledReason={sendBlocked} target="instagram-story" />
      </div>
      {frames.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {frames.map((f, i) => <img key={i} src={f.url} alt="" className="h-48 rounded border border-slate-700" />)}
        </div>
      )}
      {err && <p className="text-amber-400">{err}</p>}
      <p className="text-[11px] text-slate-500">In the Instagram app: add it as a Story, then put a <b>link</b>, <b>poll</b>, <b>question</b> or <b>music</b> sticker on it — those stickers only exist in the app.</p>
    </div>
  );
}
