'use client';
import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Heart, Shuffle, Sparkles, Sticker, X } from 'lucide-react';
import { CH, CW, CoverArt, CoverContent, CoverDomain, DOMAINS, coversOf } from '@/covers';

const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* only now */ } };

/** what the picker hands back: the cover, and optionally a new headline / stickers */
export interface CoverChoice { spec: string | null; headline?: string; stickers?: string[] }

/**
 * The cover library of one functionality (~100 covers, its own motifs and looks), with its hook headlines,
 * fact-checked stickers and save / share prompts. Filters, shuffle and favourites.
 */
export function CoverPicker({ domain, content, current, onPick, onClose }: {
  domain: CoverDomain;
  /** the post's own content — the thumbnails show your real headline and pictures */
  content: CoverContent;
  current: string | null;
  onPick: (c: CoverChoice) => void;
  onClose: () => void;
}) {
  const d = DOMAINS[domain];
  const all = useMemo(() => coversOf(domain), [domain]);
  const [motif, setMotif] = useState<string>('all');
  const [favOnly, setFavOnly] = useState(false);
  const [favs, setFavs] = useState<string[]>(() => read(`covers.fav.${domain}`, []));
  const [page, setPage] = useState(0);
  const [headline, setHeadline] = useState(content.headline);
  const [stickers, setStickers] = useState<string[]>(content.stickers || []);
  const [copied, setCopied] = useState<string | null>(null);
  const c: CoverContent = { ...content, headline, stickers };
  const list = all.filter(s => (motif === 'all' || s.motif === motif) && (!favOnly || favs.includes(s.id)));
  const PER = 24;
  const shown = list.slice(page * PER, page * PER + PER);
  const toggleFav = (id: string) => { const n = favs.includes(id) ? favs.filter(x => x !== id) : [...favs, id]; setFavs(n); write(`covers.fav.${domain}`, n); };
  const hooks = d.hooks(content);
  const available = d.stickers(content);
  const T = 168 / CW;
  const choose = (spec: string | null) => { onPick({ spec, headline, stickers }); onClose(); };
  // "Surprise me": a different cover each press (a stepping index — no randomness during render)
  const [spin, setSpin] = useState(() => (favs.length * 7 + 13) % 97);
  const surprise = () => { const r = list[(spin * 37 + 11) % Math.max(1, list.length)]; setSpin(x => x + 1); if (r) choose(r.id); };

  // drawn on <body>: a scaled / clipped parent (the carousel strip, a sticky panel) can't cut it off
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900" onClick={e => e.stopPropagation()}>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 p-3">
          <span className="text-lg font-bold text-white">Covers — {d.label}</span>
          <span className="text-xs text-slate-400">{all.length} covers made for this section only</span>
          <button onClick={surprise} className="ml-auto flex items-center gap-1 rounded-md bg-gradient-to-r from-fuchsia-600 to-indigo-600 px-3 py-1.5 text-sm text-white"><Shuffle className="h-4 w-4" /> Surprise me</button>
          <button onClick={() => choose(null)} className="rounded-md bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-700">Use the classic cover</button>
          <button onClick={onClose} className="rounded p-1 text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
        </div>
        <div className="grid min-h-0 flex-1 gap-0 md:grid-cols-[300px_minmax(0,1fr)]">
          {/* hooks, stickers, prompts */}
          <aside className="space-y-4 overflow-y-auto border-r border-slate-800 p-3 text-xs">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-slate-200"><Sparkles className="h-3.5 w-3.5 text-amber-300" /> Hook headline</div>
              <input value={headline} onChange={e => setHeadline(e.target.value.slice(0, 80))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm" />
              <p className="text-[10px] text-slate-500">{headline.trim().split(/\s+/).length} words — 8 or fewer reads best at thumbnail size. Don’t give the answer away.</p>
              <div className="space-y-1">{hooks.map(h => <button key={h} onClick={() => setHeadline(h)} className={`block w-full rounded px-2 py-1 text-left ${headline === h ? 'bg-amber-900/40 text-amber-100' : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'}`}>{h}</button>)}</div>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-slate-200"><Sticker className="h-3.5 w-3.5 text-pink-300" /> Stickers <span className="font-normal text-slate-500">(only facts this post has)</span></div>
              <div className="flex flex-wrap gap-1">{available.map(s => <button key={s} onClick={() => setStickers(v => (v.includes(s) ? v.filter(x => x !== s) : [...v, s].slice(-3)))} className={`rounded-full px-2 py-0.5 ${stickers.includes(s) ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-300'}`}>{s}</button>)}</div>
              {!available.length && <p className="text-slate-500">None — this post has no fact a sticker could show.</p>}
            </div>
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-200">Save & share prompts <span className="font-normal text-slate-500">(end slide / caption)</span></div>
              {d.ctas.map(t => <button key={t} onClick={async () => { try { await navigator.clipboard.writeText(t); setCopied(t); setTimeout(() => setCopied(null), 1200); } catch { /* blocked */ } }} className="flex w-full items-center gap-1.5 rounded bg-slate-800/60 px-2 py-1 text-left text-slate-300 hover:bg-slate-800">{copied === t ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {t}</button>)}
            </div>
          </aside>
          {/* the covers */}
          <section className="flex min-h-0 flex-col">
            <div className="flex flex-wrap items-center gap-1 border-b border-slate-800 p-2 text-xs">
              <button onClick={() => { setMotif('all'); setPage(0); }} className={`rounded-full px-2.5 py-1 ${motif === 'all' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'}`}>All</button>
              {d.motifs.map(m => <button key={m.id} onClick={() => { setMotif(m.id); setPage(0); }} className={`rounded-full px-2.5 py-1 ${motif === m.id ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'}`}>{m.name}</button>)}
              <button onClick={() => { setFavOnly(f => !f); setPage(0); }} className={`ml-auto flex items-center gap-1 rounded-full px-2.5 py-1 ${favOnly ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-300'}`}><Heart className="h-3 w-3" /> Favourites {favs.length}</button>
            </div>
            <div className="grid flex-1 content-start justify-center gap-3 overflow-y-auto overflow-x-hidden p-3" style={{ gridTemplateColumns: `repeat(auto-fill, ${CW * T}px)` }}>
              {shown.map(s => (
                <div key={s.id} className="group relative">
                  <button onClick={() => choose(s.id)} title={s.name} className={`block overflow-hidden rounded-lg ${current === s.id ? 'ring-4 ring-indigo-500' : 'ring-1 ring-slate-700 hover:ring-slate-400'}`} style={{ width: CW * T, height: CH * T }}>
                    <div style={{ transform: `scale(${T})`, transformOrigin: 'top left', width: CW, height: CH, pointerEvents: 'none' }}><CoverArt spec={s} domain={d} c={c} /></div>
                  </button>
                  <button onClick={() => toggleFav(s.id)} className={`absolute right-1.5 top-1.5 rounded-full bg-black/70 p-1 ${favs.includes(s.id) ? 'text-rose-400' : 'text-white/70 opacity-0 group-hover:opacity-100'}`}><Heart className="h-3.5 w-3.5" fill={favs.includes(s.id) ? 'currentColor' : 'none'} /></button>
                  <div className="mt-1 truncate text-[10px] text-slate-400">{s.name}</div>
                </div>
              ))}
              {!shown.length && <p className="col-span-full text-sm text-slate-500">No covers here{favOnly ? ' — tap ♥ on a cover to keep it in Favourites' : ''}.</p>}
            </div>
            <div className="flex items-center gap-2 border-t border-slate-800 p-2 text-xs text-slate-400">
              <button disabled={page === 0} onClick={() => setPage(p => p - 1)} className="rounded bg-slate-800 px-2 py-1 disabled:opacity-40">‹ Prev</button>
              <span>{list.length ? `${page * PER + 1}–${Math.min(list.length, page * PER + PER)} of ${list.length}` : '0'}</span>
              <button disabled={(page + 1) * PER >= list.length} onClick={() => setPage(p => p + 1)} className="rounded bg-slate-800 px-2 py-1 disabled:opacity-40">Next ›</button>
            </div>
          </section>
        </div>
      </div>
    </div>,
    document.body,
  );
}
