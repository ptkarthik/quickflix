'use client';
import React, { useState } from 'react';
import { History, RotateCcw, Save, Trash2 } from 'lucide-react';

const KEY = 'reelVersions.v1';
/** versions kept per post, and posts kept */
const PER_POST = 15;
const POSTS = 30;
export interface Version<T> { at: number; label: string; d: T }
type Store = Record<string, { at: number; list: Array<Version<unknown>> }>;
const read = (): Store => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') as Store; } catch { return {}; } };
const write = (s: Store) => {
  const keep = Object.fromEntries(Object.entries(s).sort((a, b) => b[1].at - a[1].at).slice(0, POSTS));
  try { localStorage.setItem(KEY, JSON.stringify(keep)); } catch { /* full or private: only this time */ }
};

/** Earlier versions of one post's Reel edit, kept in this browser. */
export function useVersions<T>(key: string) {
  const [list, setList] = useState<Array<Version<T>>>(() => (read()[key]?.list as Array<Version<T>>) || []);
  const put = (next: Array<Version<T>>) => { const s = read(); if (next.length) s[key] = { at: Date.now(), list: next }; else delete s[key]; write(s); setList(next); };
  /** a new version on top; the same edit twice in a row is kept once */
  const save = (label: string, d: T) => {
    const same = list[0] && JSON.stringify(list[0].d) === JSON.stringify(d);
    put([{ at: Date.now(), label, d }, ...(same ? list.slice(1) : list)].slice(0, PER_POST));
  };
  const drop = (at: number) => put(list.filter(v => v.at !== at));
  return { list, save, drop };
}

const when = (t: number) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** The Versions button: save the edit as it is now, or go back to an earlier one (Undo brings you back). */
export function VersionsMenu<T>({ v, now, onRestore }: { v: ReturnType<typeof useVersions<T>>; now: () => T; onRestore: (d: T) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  return (
    <span className="relative">
      <button onClick={() => setOpen(o => !o)} aria-expanded={open} title="Save this edit as a version, or go back to an earlier one" className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 hover:text-white">
        <History className="h-4 w-4" /> Versions{v.list.length ? ` (${v.list.length})` : ''}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-80 rounded-xl border border-slate-700 bg-slate-950 p-2 text-xs shadow-2xl">
          <form onSubmit={e => { e.preventDefault(); v.save(name.trim() || 'Saved by me', now()); setName(''); }} className="flex gap-1.5">
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Name (optional)" aria-label="Version name" className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1" />
            <button className="flex items-center gap-1 rounded-md bg-pink-600 px-2 py-1 font-semibold text-white hover:bg-pink-500"><Save className="h-3.5 w-3.5" /> Save now</button>
          </form>
          <p className="mt-1.5 text-[10px] text-slate-500">Each time you press Create video a version is kept too. Going back keeps this edit: Undo brings it back.</p>
          <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto">
            {!v.list.length && <li className="text-slate-500">No versions yet.</li>}
            {v.list.map(x => (
              <li key={x.at} className="flex items-center gap-2 rounded-md border border-slate-800 px-2 py-1.5">
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-slate-200">{x.label}</span><span className="text-[10px] text-slate-500">{when(x.at)}</span></span>
                <button onClick={() => { onRestore(x.d); setOpen(false); }} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 font-semibold text-slate-200 hover:bg-slate-700"><RotateCcw className="h-3 w-3" /> Go back</button>
                <button onClick={() => v.drop(x.at)} aria-label={`Delete version ${x.label}`} title="Delete this version" className="text-slate-500 hover:text-rose-400"><Trash2 className="h-3.5 w-3.5" /></button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </span>
  );
}
