'use client';
/* eslint-disable @next/next/no-img-element -- TMDB thumbnails */
import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, SlidersHorizontal, Trophy } from 'lucide-react';
import { posterUrl } from '@/lib/ott';
import type { MoodSection } from '@/lib/moods';
import { TopToday, filterLink, topApi } from '@/lib/topLists';

/** A section's slim row for lists made from your filters: another list from each of them every day. */
export function TopStrip({ section, className = '' }: { section: MoodSection; className?: string }) {
  const [data, setData] = useState<TopToday | null>(null);
  const [open, setOpen] = useState(true);
  useEffect(() => {
    let stop = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- once, remembered in this browser
    try { setOpen(localStorage.getItem('top.strip') !== 'off'); } catch { /* open */ }
    topApi.today(section).then(d => { if (!stop) setData(d); }, () => null);
    return () => { stop = true; };
  }, [section]);
  if (!data) return null;
  const toggle = () => { const v = !open; setOpen(v); try { localStorage.setItem('top.strip', v ? 'on' : 'off'); } catch { /* this visit */ } };
  return (
    <section className={`rounded-xl border border-emerald-900/50 bg-emerald-950/15 px-3 py-2 ${className}`}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Trophy className="h-4 w-4 text-emerald-300" />
        <span className="font-semibold text-emerald-100">Top lists from {data.own ? 'your filters' : 'filters'}</span>
        <Link href={filterLink(section)} className="flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500"><SlidersHorizontal className="h-3.5 w-3.5" /> Choose filters</Link>
        {data.saved.slice(0, 6).map(s => <Link key={s.id} href={filterLink(section, s)} className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs text-slate-200 hover:bg-slate-700">{s.name}</Link>)}
        <button onClick={toggle} title={open ? 'Hide' : 'Show'} aria-label={open ? 'Hide top lists' : 'Show top lists'} className="ml-auto text-slate-400 hover:text-white">{open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</button>
      </div>
      {open && data.lists.length > 0 && (
        <div className="mt-2 grid gap-2 md:grid-cols-3">
          {data.lists.map(({ saved, post }) => (
            <Link key={post.id} href={filterLink(section, { ...saved, size: post.size })} className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 p-2 hover:border-emerald-500">
              <span className="flex shrink-0 -space-x-4">{post.titles.slice(0, 3).map(t => t.posterPath ? <img key={t.id} src={posterUrl(t.posterPath, 'w342') || ''} alt="" loading="lazy" className="h-14 w-10 rounded border border-slate-900 object-cover" /> : null)}</span>
              <span className="min-w-0">
                <span className="block truncate text-[11px] text-emerald-300">{post.emoji} {saved.name}</span>
                <span className="line-clamp-2 text-sm font-semibold leading-tight text-white">{post.heading}</span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
