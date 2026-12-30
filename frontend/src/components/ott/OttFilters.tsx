'use client';
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { ClipboardCopy, Search, X } from 'lucide-react';
import { GridWhere, NO_FILTER, OttFilter, filterActive, matchesOtt, ottListText, platformTally } from '@/lib/where';
import { useIndiaOtt } from './OttPill';

type Domain = 'ott' | 'cinema' | 'world';

export interface OttScope {
  domain: Domain;
  map: Record<string, GridWhere>;
  refresh: (id: string) => void;
  filter: OttFilter;
  setFilter: (f: OttFilter) => void;
  /** does this title pass the filter? */
  match: (id: string, title: string) => boolean;
}

/**
 * One India-OTT label load + one filter for a whole desk page — the grids, lists and the filter bar all read it
 * (so the labels are asked for once, and every view filters the same way).
 */
export function useOttScope(domain: Domain, ids: string[]): OttScope {
  const { map, refresh } = useIndiaOtt(domain, ids);
  const [filter, setFilter] = useState<OttFilter>(NO_FILTER);
  const match = useCallback((id: string, title: string) => matchesOtt(title, map[id], filter), [map, filter]);
  return useMemo(() => ({ domain, map, refresh, filter, setFilter, match }), [domain, map, refresh, filter, match]);
}

const Ctx = createContext<OttScope | null>(null);
export const OttScopeProvider = ({ scope, children }: { scope: OttScope; children: React.ReactNode }) => <Ctx.Provider value={scope}>{children}</Ctx.Provider>;
/** the page's scope, if the page has one (PosterGrid then uses its labels instead of loading its own) */
export const useOttScopeCtx = () => useContext(Ctx);

const chip = (on: boolean) => `rounded-full border px-2.5 py-0.5 text-[11px] ${on ? 'border-emerald-400 bg-emerald-600 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`;

/**
 * Filter bar over a desk's tiles: search, "streaming in India" / free / not on OTT / still checking, one platform,
 * Tamil, and "Copy list" (a where-to-watch list of what's on screen, for a caption or story).
 */
export function OttFilterBar({ scope, items, total, search }: {
  scope: OttScope;
  /** the tiles on screen now (after the filter) — for the platform chips and the copied list */
  items: Array<{ id: string; title: string; when?: string | null; reported?: string | null }>;
  /** how many before the filter */
  total: number;
  /** the page holds only part of the titles: the box then searches all of them, not just the tiles on screen */
  search?: { value: string; onChange: (q: string) => void; placeholder: string };
}) {
  const { filter: f, setFilter, map } = scope;
  const [copied, setCopied] = useState(false);
  const set = (p: Partial<OttFilter>) => setFilter({ ...f, ...p });
  // platforms of the tiles before the platform choice (so you can switch between them)
  const tally = useMemo(() => platformTally(items.map(i => i.id), map).slice(0, 8), [items, map]);
  const platforms = f.platform && !tally.some(([p]) => p === f.platform) ? [[f.platform, 0] as [string, number], ...tally] : tally;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(ottListText(items.slice(0, 30), map));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { window.alert('Could not copy — the browser blocked the clipboard.'); }
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/50 px-2.5 py-2">
      <label className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5">
        <Search className="h-3.5 w-3.5 text-slate-500" />
        <input value={search ? search.value : f.q} onChange={e => (search ? search.onChange(e.target.value) : set({ q: e.target.value }))} placeholder={search?.placeholder || 'Find a title'} className={`${search ? 'w-56' : 'w-36'} bg-transparent text-xs outline-none`} />
      </label>
      <span className="ml-1 text-[11px] text-slate-500">🇮🇳</span>
      {([['all', 'All'], ['stream', 'Streaming'], ['free', 'Free'], ['none', 'Not on OTT'], ['pending', 'Checking']] as const).map(([k, l]) => (
        <button key={k} type="button" onClick={() => set({ where: k })} className={chip(f.where === k)}>{l}</button>
      ))}
      {platforms.length > 0 && <span className="ml-1 text-[11px] text-slate-500">on</span>}
      {platforms.map(([p, n]) => (
        <button key={p} type="button" onClick={() => set({ platform: f.platform === p ? '' : p })} className={chip(f.platform === p)} title={`Listed on ${p} in India`}>{p}{n ? ` ${n}` : ''}</button>
      ))}
      <span className="ml-1 text-[11px] text-slate-500">தமிழ்</span>
      {([['all', 'Any language'], ['any', 'Tamil available'], ['dub', 'Tamil dub']] as const).map(([k, l]) => (
        <button key={k} type="button" onClick={() => set({ tamil: k })} className={f.tamil === k ? 'rounded-full border border-orange-400 bg-orange-600 px-2.5 py-0.5 text-[11px] text-white' : chip(false)}>{l}</button>
      ))}
      <span className="ml-auto flex items-center gap-2 text-[11px] text-slate-500">
        {(filterActive(f) || !!search?.value) && <>{items.length} of {total}<button type="button" onClick={() => { setFilter(NO_FILTER); search?.onChange(''); }} className="flex items-center gap-0.5 text-slate-400 hover:text-white"><X className="h-3 w-3" /> Clear</button></>}
        <button type="button" onClick={copy} disabled={!items.length} title="Copy a where-to-watch list of the titles on screen (first 30) — for a caption or story"
          className="flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-slate-200 hover:bg-slate-700 disabled:opacity-40">
          <ClipboardCopy className="h-3.5 w-3.5" /> {copied ? 'Copied ✓' : 'Copy list'}
        </button>
      </span>
    </div>
  );
}
