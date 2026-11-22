'use client';
/* eslint-disable @next/next/no-img-element -- TMDB thumbnails */
import React, { useEffect, useState } from 'react';
import { History, X } from 'lucide-react';
import type { CharKind } from '@/lib/characters';

/** A film you opened, or a character you made a spotlight for — to jump back in. */
export interface RecentEntry { kind: CharKind; id: number; title: string; year: string | null; poster: string | null; personId?: number; character?: string; actor?: string; at: number }

const KEY = 'characters.recent.v1';
const EVENT = 'characters-recent';
const sameAs = (a: RecentEntry, b: RecentEntry) => a.kind === b.kind && a.id === b.id && a.personId === b.personId && a.character === b.character;

function read(): RecentEntry[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

/** Remember a film / character (newest first, 16 kept). */
export function rememberRecent(e: Omit<RecentEntry, 'at'>) {
  const entry = { ...e, at: Date.now() };
  const next = [entry, ...read().filter(x => !sameAs(x, entry))].slice(0, 16);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked — just not remembered */ }
  window.dispatchEvent(new Event(EVENT));
}

/** "Recently opened" — films and characters, one click back into them. Only in this browser. */
export function RecentCharacters({ onOpen }: { onOpen: (e: RecentEntry) => void }) {
  const [items, setItems] = useState<RecentEntry[]>([]);
  useEffect(() => {
    const load = () => setItems(read());
    // read after the first paint: the page is rendered on the server too (no saved list there)
    load();
    window.addEventListener(EVENT, load);
    return () => window.removeEventListener(EVENT, load);
  }, []);
  if (!items.length) return null;
  const remove = (e: RecentEntry) => {
    const next = read().filter(x => !sameAs(x, e));
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* keep */ }
    setItems(next);
  };
  return (
    <section className="space-y-1.5">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400"><History className="h-3.5 w-3.5" /> Recently opened</h3>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {items.map(e => (
          <div key={`${e.kind}${e.id}-${e.personId || ''}-${e.character || ''}`} className="group relative w-28 shrink-0">
            <button type="button" onClick={() => onOpen(e)} className="block w-full overflow-hidden rounded-lg border border-slate-800 bg-slate-900 text-left hover:border-indigo-500">
              <div className="relative aspect-[2/3] bg-slate-800">
                {e.poster && <img src={`https://image.tmdb.org/t/p/w185${e.poster}`} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />}
                {e.character && <span className="absolute bottom-1 left-1 right-1 truncate rounded bg-black/80 px-1 py-0.5 text-[10px] font-semibold text-orange-300">{e.character}</span>}
              </div>
              <div className="p-1.5">
                <div className="truncate text-[11px] font-medium text-white" title={e.title}>{e.title}</div>
                <div className="truncate text-[10px] text-slate-500">{e.character ? e.actor || 'Character' : [e.year, e.kind === 'tv' ? 'Series' : 'Movie'].filter(Boolean).join(' · ')}</div>
              </div>
            </button>
            <button type="button" onClick={() => remove(e)} title="Remove from recent" className="absolute right-1 top-1 hidden rounded bg-black/80 p-0.5 text-slate-300 hover:text-white group-hover:block"><X className="h-3 w-3" /></button>
          </div>
        ))}
      </div>
    </section>
  );
}
