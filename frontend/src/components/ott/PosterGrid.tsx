'use client';
/* eslint-disable @next/next/no-img-element -- TMDB posters */
import React, { useEffect, useState } from 'react';
import { EyeOff, Film, ImagePlus, LayoutGrid, LayoutList, Rows3, Undo2, X } from 'lucide-react';
import { TRUST_STYLE, Trust, posterUrl } from '@/lib/ott';
import { TileLabels, useIndiaOtt } from './OttPill';
import { useOttScopeCtx } from './OttFilters';
import { CheckBadge, CheckButton } from './CheckButton';

/** One film in the grid (OTT or cinema — each desk maps its own rows to this). */
export interface GridItem {
  id: string;
  title: string;
  poster: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  trust: Trust;
  /** e.g. "12 Dec · Netflix · Tamil" */
  line: string;
  /** your rating out of 5 */
  rating?: number | null;
  /** a warning on the poster (e.g. "Date changed") */
  flag?: string | null;
  /** the platform the news named (shown as "Reported" until JustWatch India lists it) */
  reported?: string | null;
  /** the date on the card, YYYY-MM-DD */
  date?: string | null;
}

export type DeskView = 'grid' | 'list' | 'cards';
/** The desk's view (grid / list / cards), remembered per desk. */
export function useDeskView(key: string, allowed: DeskView[], dflt: DeskView = 'grid'): [DeskView, (v: DeskView) => void] {
  const [v, setV] = useState<DeskView>(dflt);
  useEffect(() => {
    // read after the first paint: the page is rendered on the server too (no saved view there)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- once, from the browser's saved choice
    try { const s = localStorage.getItem(key) as DeskView | null; if (s && allowed.includes(s)) setV(s); } catch { /* default */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once
  }, [key]);
  return [v, (n: DeskView) => { setV(n); try { localStorage.setItem(key, n); } catch { /* only now */ } }];
}

const VIEW_LABEL: Record<DeskView, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  grid: { label: 'Grid', icon: LayoutGrid }, list: { label: 'List', icon: LayoutList }, cards: { label: 'Cards', icon: Rows3 },
};
export function ViewToggle({ view, setView, options }: { view: DeskView; setView: (v: DeskView) => void; options: DeskView[] }) {
  return (
    <div className="flex rounded-md border border-slate-700 overflow-hidden text-xs">
      {options.map(o => {
        const I = VIEW_LABEL[o].icon;
        return (
          <button key={o} onClick={() => setView(o)} className={`flex items-center gap-1 px-2.5 py-1 ${view === o ? 'bg-slate-200 text-slate-900' : 'text-slate-400 hover:text-white'}`}>
            <I className="w-3.5 h-3.5" /> {VIEW_LABEL[o].label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Posters in a grid (like World Movies & Series): trust badge, post / hide right on the tile; click the poster for
 * everything about the film (its evidence, editing) — `detail` renders the desk's own full card.
 */
export function PosterGrid({ items, onStatus, onPost, detail, selected, onToggleSelect, ottDomain, onSetDate }: {
  items: GridItem[];
  /** show the verified India OTT label on every tile (where-to-watch for this desk) */
  ottDomain?: 'ott' | 'cinema';
  onStatus: (id: string, status: 'APPROVED' | 'REJECTED' | 'PENDING') => Promise<void> | void;
  onPost?: (id: string) => void;
  /** put another release date on the card (from the Check button's answer) */
  onSetDate?: (id: string, date: string) => Promise<void> | void;
  /** the desk's full card for one film (opens over the grid) */
  detail: (id: string, close: () => void) => React.ReactNode;
  selected?: Set<string>;
  onToggleSelect?: (id: string) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  // the page's labels when it has a scope (loaded once for the page); otherwise this grid loads its own
  const scope = useOttScopeCtx();
  const own = useIndiaOtt(ottDomain || 'ott', ottDomain && !scope ? items.map(t => t.id) : []);
  const ott = scope ? scope.map : own.map;
  const refreshOtt = scope ? scope.refresh : own.refresh;
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (id: string, s: 'APPROVED' | 'REJECTED' | 'PENDING') => {
    setBusy(id);
    try { await onStatus(id, s); } finally { setBusy(null); }
  };
  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8 gap-4">
        {items.map(t => {
          const tr = TRUST_STYLE[t.trust];
          const sel = selected?.has(t.id);
          return (
            <div key={t.id} className={`group rounded-lg overflow-hidden border bg-slate-900 ${sel ? 'border-indigo-400 ring-1 ring-indigo-400' : t.status === 'APPROVED' ? 'border-emerald-700/50' : 'border-slate-800'}`}>
              <div className="relative w-full aspect-[2/3] bg-slate-800">
                <button onClick={() => setOpen(t.id)} className="absolute inset-0 block" title="Open — evidence, edit, more">
                  {t.poster
                    ? <img src={posterUrl(t.poster, 'w342') || ''} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
                    : <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center text-slate-500"><Film className="h-8 w-8" /><span className="text-xs">{t.title}</span></span>}
                </button>
                <span className="pointer-events-none absolute top-1.5 left-1.5 flex flex-col items-start gap-1">
                  {(() => {
                    const trust = <span className="rounded bg-black/85" title={tr.hint}><span className={`block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${tr.cls}`}>{tr.icon} {tr.label}</span></span>;
                    return ottDomain ? <CheckBadge desk={ottDomain} id={t.id}>{trust}</CheckBadge> : trust;
                  })()}
                  {t.status === 'APPROVED' && <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white" title="You checked this yourself">✔ Checked by you</span>}
                  {t.status === 'REJECTED' && <span className="rounded bg-slate-700 px-1.5 py-0.5 text-[10px] text-slate-200">Hidden</span>}
                  {t.flag && <span className="rounded bg-amber-500/90 px-1.5 py-0.5 text-[10px] font-semibold text-black">{t.flag}</span>}
                </span>
                {onToggleSelect && t.status === 'PENDING' && (
                  <label className={`absolute top-1.5 right-1.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded bg-black/70 ${sel ? '' : 'opacity-0 group-hover:opacity-100'}`} title="Select (approve / reject several at once)">
                    <input type="checkbox" checked={!!sel} onChange={() => onToggleSelect(t.id)} />
                  </label>
                )}
                {t.rating != null && <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-bold text-yellow-300">★ {t.rating}/5</span>}
              </div>
              <div className="p-2 space-y-1">
                <div className="truncate text-sm font-medium" title={t.title}>{t.title}</div>
                <div className="truncate text-[11px] text-slate-500" title={t.line}>{t.line}</div>
                {ottDomain && <TileLabels domain={ottDomain} id={t.id} entry={ott[t.id]} reported={t.reported} onRefresh={refreshOtt} />}
                {ottDomain && t.status !== 'REJECTED' && (
                  <CheckButton brief desk={ottDomain} id={t.id} title={t.title} checkedByYou={t.status === 'APPROVED'} onSure={() => onStatus(t.id, 'APPROVED')}
                    onDate={onSetDate && { now: t.date ?? null, set: d => onSetDate(t.id, d) }} />
                )}
                <div className="flex gap-1">
                  {t.status === 'REJECTED' ? (
                    <button disabled={busy === t.id} onClick={() => run(t.id, 'PENDING')} className="flex-1 flex items-center justify-center gap-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-50 py-1 text-[11px]"><Undo2 className="w-3 h-3" /> Show again</button>
                  ) : (
                    <>
                      {onPost ? <button onClick={() => onPost(t.id)} className="flex-1 flex items-center justify-center gap-1 rounded bg-indigo-600/90 hover:bg-indigo-600 py-1 text-[11px] font-semibold"><ImagePlus className="w-3 h-3" /> Post</button> : <span className="flex-1" />}
                      <button disabled={busy === t.id} onClick={() => run(t.id, 'REJECTED')} title="Hide — wrong or not interested" className="rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-50 px-2 py-1"><EyeOff className="w-3 h-3" /></button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {open && items.some(t => t.id === open) && (
        <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/70 p-6" onClick={() => setOpen(null)}>
          <div className="w-full max-w-4xl space-y-2" onClick={e => e.stopPropagation()}>
            <div className="flex justify-end"><button onClick={() => setOpen(null)} className="flex items-center gap-1 rounded-md bg-slate-800 px-3 py-1.5 text-xs hover:bg-slate-700"><X className="h-3.5 w-3.5" /> Close</button></div>
            {detail(open, () => setOpen(null))}
          </div>
        </div>
      )}
    </>
  );
}
