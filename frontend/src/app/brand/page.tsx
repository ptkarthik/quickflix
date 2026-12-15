'use client';
import React, { useState, useSyncExternalStore } from 'react';
import { Palette, RotateCcw } from 'lucide-react';
import { usePersistentState } from '@/components/ott/PostBuilder';
import type { SlideBrand } from '@/components/ott/OttSlides';

/** the Reel ending's "follow" line lives with the Reel settings (reelBookends.v1) */
const REEL_KEY = 'reelBookends.v1';
const FOLLOW0 = 'Follow for more 🎬';
const readFollow = () => {
  try { return (JSON.parse(localStorage.getItem(REEL_KEY) || '{}') as { follow?: string }).follow ?? FOLLOW0; } catch { return FOLLOW0; }
};
const SWATCHES = ['#FACC15', '#F97316', '#EF4444', '#E11D74', '#A855F7', '#6366F1', '#0EA5E9', '#10B981', '#FFFFFF'];
const FOLLOW_IDEAS = [FOLLOW0, 'Follow for daily OTT updates 🍿', 'Follow for more movie picks 🎬', 'Follow for cinema news 🎟', 'Innum padam venuma? Follow pannunga 🎬'];

/**
 * Brand Kit: your handle and colour, used by every desk (OTT, Cinema, World, Characters, Trending, On this day,
 * Watch Free, YouTube) — and the line your Reels end with. Change it here once instead of in each desk.
 */
const noop = () => () => {};
export default function BrandPage() {
  // the saved brand lives in this browser — draw after hydration so the server's HTML matches
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  return mounted ? <BrandKit /> : null;
}

function BrandKit() {
  const [brand, setBrand] = usePersistentState<SlideBrand>('ott.brand', { handle: '@yourhandle', accent: '#FACC15' });
  const [follow, setFollowState] = useState<string>(readFollow);
  const setFollow = (v: string) => {
    setFollowState(v);
    try { localStorage.setItem(REEL_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(REEL_KEY) || '{}'), follow: v })); } catch { /* this tab only */ }
  };
  const handle = brand.handle.trim();
  const bad = handle && !/^@[A-Za-z0-9._]{1,30}$/.test(handle);
  const field = 'w-full rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-sm';

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6 text-slate-200">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-white"><Palette className="w-6 h-6 text-indigo-400" /> Brand Kit</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-400">Your handle and colour go on every post, carousel, Reel and Story the app makes — OTT, Cinema, World, Characters, Trending, On this day, Watch Free and YouTube. Change them here once; each desk’s own “Brand” box changes the same settings.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-[1fr_300px]">
        <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <label className="block space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Instagram handle</span>
            <input value={brand.handle} onChange={e => setBrand({ ...brand, handle: e.target.value.startsWith('@') || !e.target.value ? e.target.value : `@${e.target.value}` })} placeholder="@yourhandle" className={field} maxLength={31} />
            {bad && <span className="text-[11px] text-amber-400">An Instagram handle is @ plus letters, numbers, dots or underscores (up to 30).</span>}
            {handle === '@yourhandle' && <span className="text-[11px] text-amber-400">Still the placeholder — put your own handle here.</span>}
          </label>
          <div className="space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Accent colour</span>
            <div className="flex flex-wrap items-center gap-2">
              {SWATCHES.map(c => (
                <button key={c} onClick={() => setBrand({ ...brand, accent: c })} title={c} style={{ background: c }}
                  className={`h-8 w-8 rounded-full border-2 ${brand.accent.toLowerCase() === c.toLowerCase() ? 'border-white' : 'border-slate-700'}`} />
              ))}
              <input type="color" value={brand.accent} onChange={e => setBrand({ ...brand, accent: e.target.value })} className="h-8 w-10 cursor-pointer rounded bg-transparent" title="Any colour" />
              <span className="font-mono text-xs text-slate-400">{brand.accent}</span>
            </div>
            <p className="text-[11px] text-slate-500">Used for the brand look, pills and highlights. Library themes keep their own colours unless you turn that off in a desk.</p>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Reel ending line</span>
            <input value={follow} onChange={e => setFollow(e.target.value)} maxLength={60} className={field} placeholder={FOLLOW0} />
            <div className="flex flex-wrap gap-1.5">
              {FOLLOW_IDEAS.map(f => (
                <button key={f} onClick={() => setFollow(f)} className={`rounded-full px-2.5 py-1 text-[11px] ${follow === f ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{f}</button>
              ))}
              <button onClick={() => setFollow(FOLLOW0)} className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-slate-500 hover:text-white"><RotateCcw className="h-3 w-3" /> Reset</button>
            </div>
            <span className="text-[11px] text-slate-500">Shown under your handle on every Reel’s ending (empty = no line).</span>
          </label>
        </section>
        <section className="space-y-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Preview</span>
          <div className="relative flex aspect-[9/16] flex-col items-center justify-end overflow-hidden rounded-xl border border-slate-800 bg-gradient-to-b from-slate-800 to-black p-5 text-center">
            <div className="absolute left-4 top-4 rounded-full px-3 py-1 text-[11px] font-black text-black" style={{ background: brand.accent }}>NOW STREAMING</div>
            <div className="mb-auto mt-20 text-2xl font-black uppercase tracking-wide text-white">Your post</div>
            <div className="text-lg font-black" style={{ color: brand.accent }}>Don’t miss it!</div>
            {follow && <div className="mt-1 text-sm font-bold text-white/90">{follow}</div>}
            <div className="mt-1 text-sm font-bold text-white/80">{handle || '@yourhandle'}</div>
          </div>
        </section>
      </div>
    </div>
  );
}
