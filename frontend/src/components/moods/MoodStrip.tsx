'use client';
/* eslint-disable @next/next/no-img-element -- TMDB thumbnails */
import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { posterUrl } from '@/lib/ott';
import { MoodData, MoodSection, moodsApi } from '@/lib/moods';

/** Today's moods for one section (a slim bar on every desk), only films or series when the page shows one of them — click one to see its titles and make the post. */
export function MoodStrip({ section, kind, className = '' }: { section: MoodSection; kind?: 'movie' | 'tv'; className?: string }) {
  const [data, setData] = useState<MoodData | null>(null);
  const [open, setOpen] = useState(true);
  useEffect(() => {
    let stop = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- once, remembered in this browser
    try { setOpen(localStorage.getItem('mood.strip') !== 'off'); } catch { /* open */ }
    moodsApi.list(section).then(d => { if (!stop) setData(d); }, () => null);
    return () => { stop = true; };
  }, [section]);
  if (!data) return null;
  const moods = kind ? data.moods.filter(m => m.kind === kind) : data.moods;
  const today = moods.filter(m => m.day === data.day);
  const dayName = today[0]?.dayName || '';
  // nothing reviewed for today's moods here → the week's other moods that do have titles
  const full = (m: (typeof today)[number]) => m.titles.length > 0;
  const pool = today.some(full) ? today.filter(full) : moods.filter(full);
  // films and series side by side when there are both
  const series = kind ? [] : pool.filter(m => m.kind === 'tv').slice(0, Math.max(1, 3 - pool.filter(m => m.kind === 'movie').length));
  const shown = kind ? pool.slice(0, 3) : [...pool.filter(m => m.kind === 'movie').slice(0, 3 - series.length), ...series];
  const toggle = () => { const v = !open; setOpen(v); try { localStorage.setItem('mood.strip', v ? 'on' : 'off'); } catch { /* this visit */ } };
  return (
    <section className={`rounded-xl border border-violet-900/60 bg-violet-950/20 px-3 py-2 ${className}`}>
      <div className="flex items-center gap-2 text-sm">
        <Sparkles className="h-4 w-4 text-violet-300" />
        <span className="font-semibold text-violet-100">{today.some(full) || !shown.length ? `${dayName} mood` : 'Moods this week'}</span>
        <Link href={`/moods?section=${section}${kind ? `&kind=${kind}` : ''}`} className="text-xs text-violet-300 underline hover:text-white">All 7 days</Link>
        <button onClick={toggle} title={open ? 'Hide' : 'Show'} aria-label={open ? 'Hide moods' : 'Show moods'} className="ml-auto text-slate-400 hover:text-white">{open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</button>
      </div>
      {open && (shown.length ? (
        <div className="mt-2 grid gap-2 md:grid-cols-3">
          {shown.map(m => (
            <Link key={m.id} href={`/moods?section=${section}&mood=${m.id}`} className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 p-2 hover:border-violet-500">
              <span className="flex shrink-0 -space-x-4">
                {m.titles.slice(0, 3).map(t => t.posterPath ? <img key={t.id} src={posterUrl(t.posterPath, 'w342') || ''} alt="" loading="lazy" className="h-14 w-10 rounded border border-slate-900 object-cover" /> : null)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-white">{m.emoji} {m.heading.replace('{n} ', '')}</span>
                <span className="block truncate text-[11px] text-slate-400">{m.titles.slice(0, 3).map(t => t.title).join(' · ')}</span>
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="mt-1 text-xs text-slate-400">{data.status.running ? `Reading reviews… ${data.status.done} of ${data.status.total} titles done.` : 'No title here has enough matching reviews yet.'}</p>
      ))}
    </section>
  );
}
