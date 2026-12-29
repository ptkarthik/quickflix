'use client';
/* eslint-disable @next/next/no-img-element -- TMDB thumbnails */
import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, PartyPopper } from 'lucide-react';
import { posterUrl } from '@/lib/ott';
import type { MoodSection } from '@/lib/moods';
import { SpecialsData, forRow, specialsApi } from '@/lib/specials';

/** Today's specials for one section (a slim bar on every desk), only films or series when the page shows one of them: click one to open it and make the post. */
export function SpecialsStrip({ section, kind, className = '' }: { section: MoodSection; kind?: 'movie' | 'tv'; className?: string }) {
  const [data, setData] = useState<SpecialsData | null>(null);
  const [open, setOpen] = useState(true);
  useEffect(() => {
    let stop = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- once, remembered in this browser
    try { setOpen(localStorage.getItem('special.strip') !== 'off'); } catch { /* open */ }
    specialsApi.list(section).then(d => { if (!stop) setData(d); }, () => null);
    return () => { stop = true; };
  }, [section]);
  const shown = forRow(data?.specials || [], kind);
  if (!data || (data.ready && !shown.length)) return null;
  const toggle = () => { const v = !open; setOpen(v); try { localStorage.setItem('special.strip', v ? 'on' : 'off'); } catch { /* this visit */ } };
  const st = data.status;
  return (
    <section className={`rounded-xl border border-amber-900/50 bg-amber-950/15 px-3 py-2 ${className}`}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <PartyPopper className="h-4 w-4 text-amber-300" />
        <span className="font-semibold text-amber-100">Today’s specials</span>
        {data.seasons.map(s => <span key={s.id} className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200">{s.emoji} {s.name}</span>)}
        <Link href={`/specials?section=${section}`} className="text-xs text-amber-300 underline hover:text-white">See all</Link>
        <button onClick={toggle} title={open ? 'Hide' : 'Show'} aria-label={open ? 'Hide specials' : 'Show specials'} className="ml-auto text-slate-400 hover:text-white">{open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</button>
      </div>
      {open && (shown.length ? (
        <div className="mt-2 grid gap-2 md:grid-cols-3">
          {shown.map(s => (
            <Link key={s.id} href={`/specials?section=${section}&open=${encodeURIComponent(s.id)}`} className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 p-2 hover:border-amber-500">
              <span className="flex shrink-0 -space-x-4">
                {s.titles.slice(0, 3).map(t => t.posterPath ? <img key={t.id} src={posterUrl(t.posterPath, 'w342') || ''} alt="" loading="lazy" className="h-14 w-10 rounded border border-slate-900 object-cover" /> : null)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[11px] text-amber-300">{s.emoji} {s.kicker}</span>
                <span className="line-clamp-2 text-sm font-semibold leading-tight text-white">{s.heading}</span>
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="mt-1 text-xs text-slate-400">{st.running ? `${st.step}… ${st.total ? `${st.done} of ${st.total}` : ''} (only the first time; it continues by itself)` : 'Being prepared. They appear here by themselves.'}</p>
      ))}
    </section>
  );
}
