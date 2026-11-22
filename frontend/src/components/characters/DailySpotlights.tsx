'use client';
/* eslint-disable @next/next/no-img-element -- TMDB pictures */
import React, { useCallback, useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Loader2, RefreshCw, Repeat, Sparkles, User, X } from 'lucide-react';
import { DailyPick, DailySet, charactersApi } from '@/lib/characters';

const SLOT_STYLE: Record<DailyPick['slot'], string> = {
  new: 'bg-emerald-600', 'legend-india': 'bg-amber-600', 'legend-world': 'bg-indigo-600', series: 'bg-sky-600', 'on-this-day': 'bg-rose-600',
};
const shift = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const nice = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * Today's ready-made Character Spotlights — no searching: lead characters of this week's new releases, an Indian
 * and a world legend, a legendary series and a film released on this date. Open one to edit / post it; Accept or
 * Skip is your call (nothing is posted by itself).
 */
export function DailySpotlights({ onOpen }: { onOpen: (p: DailyPick) => void }) {
  const [set, setSet] = useState<DailySet | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | 'all' | null>(null);
  const today = set && !date ? set.date : null;

  const load = useCallback(async (d?: string | null) => {
    try { setSet(await charactersApi.daily(d || undefined)); setErr(null); } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the day's set
    load(date);
  }, [date, load]);
  // while spotlights are being built, check every few seconds
  useEffect(() => {
    if (!set || !set.picks.some(p => p.status === 'queued' || p.status === 'building')) return;
    const t = setInterval(() => load(date), 6000);
    return () => clearInterval(t);
  }, [set, date, load]);

  const decide = async (i: number, d: 'accepted' | 'skipped' | null) => { if (set) setSet(await charactersApi.dailyDecide(set.date, i, d)); };
  const swap = async (i: number) => { if (!set) return; setBusy(i); try { setSet(await charactersApi.dailySwap(set.date, i)); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); } };
  const build = async (force = false) => {
    if (force && !window.confirm('Pick a fresh set of titles for today? (Your Accept / Skip choices for today are cleared.)')) return;
    setBusy('all');
    try { setSet(await charactersApi.dailyBuild(force)); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };

  const ready = set?.picks.filter(p => p.status === 'ready').length || 0;
  const isToday = !date;

  return (
    <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles className="h-4 w-4 text-amber-300" />
        <h2 className="text-sm font-semibold text-white">{isToday ? 'Today’s ready-made spotlights' : 'Spotlights'} {set && <span className="font-normal text-slate-400">· {nice(set.date)}</span>}</h2>
        <span className="text-[11px] text-slate-500">new releases · legends · a series · on this day — made every morning; open one to edit &amp; post</span>
        <span className="ml-auto flex items-center gap-1 text-xs">
          <button onClick={() => set && setDate(shift(set.date, -1))} className="rounded bg-slate-800 p-1 hover:bg-slate-700" title="Day before"><ChevronLeft className="h-3.5 w-3.5" /></button>
          {!isToday && <button onClick={() => setDate(null)} className="rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700">Today</button>}
          {date && today !== date && set && <button onClick={() => setDate(shift(set.date, 1))} className="rounded bg-slate-800 p-1 hover:bg-slate-700" title="Next day"><ChevronRight className="h-3.5 w-3.5" /></button>}
          {isToday && (
            <button onClick={() => build(!!set?.picks.length)} disabled={busy === 'all'} title={set?.picks.length ? 'Pick a fresh set of titles for today' : 'Make today’s set now'} className="ml-1 flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700 disabled:opacity-50">
              {busy === 'all' ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />} {set?.picks.length ? 'New set' : 'Make today’s set'}
            </button>
          )}
        </span>
      </div>
      {err && <p className="text-xs text-amber-400">{err}</p>}
      {set && !set.picks.length && <p className="text-xs text-slate-500">{isToday ? 'Today’s set is made a few minutes after the app starts (then every morning) — or click “Make today’s set”.' : 'No spotlights were made that day.'}</p>}
      {set && set.picks.length > 0 && (
        <>
          <p className="text-[11px] text-slate-500">{ready}/{set.picks.length} ready{set.picks.some(p => p.status === 'building' || p.status === 'queued') ? ' — the rest are being written (about a minute each)…' : ''}</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-7">
            {set.picks.map((p, i) => {
              const pic = p.photo ? `https://image.tmdb.org/t/p/w342${p.photo}` : p.poster ? `https://image.tmdb.org/t/p/w342${p.poster}` : null;
              return (
                <div key={`${p.tmdbId}-${i}`} className={`flex flex-col overflow-hidden rounded-lg border bg-slate-950 ${p.decision === 'accepted' ? 'border-emerald-600' : p.decision === 'skipped' ? 'border-slate-800 opacity-50' : 'border-slate-800'}`}>
                  <button onClick={() => p.status === 'ready' && onOpen(p)} disabled={p.status !== 'ready'} className="group relative block aspect-[3/4] bg-slate-800 text-left disabled:cursor-default" title={p.status === 'ready' ? 'Open — edit the slides, make the Reel, post' : p.status}>
                    {pic ? <img src={pic} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover group-hover:opacity-90" /> : <User className="absolute inset-0 m-auto h-8 w-8 text-slate-600" />}
                    <span className={`absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold text-white ${SLOT_STYLE[p.slot]}`}>{p.label}</span>
                    {p.status !== 'ready' && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/60 text-xs text-slate-200">
                        {p.status === 'failed' ? <span className="px-2 text-center text-amber-300">Couldn’t build: {p.error}</span> : <><Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> {p.status === 'building' ? 'Writing…' : 'Waiting…'}</>}
                      </span>
                    )}
                    {p.decision === 'accepted' && <span className="absolute right-1.5 top-1.5 rounded-full bg-emerald-600 p-0.5"><Check className="h-3 w-3 text-white" /></span>}
                  </button>
                  <div className="flex flex-1 flex-col gap-0.5 p-2">
                    <div className="truncate text-sm font-semibold text-white" title={p.character || ''}>{p.character || '…'}</div>
                    <div className="truncate text-[11px] text-slate-400" title={`${p.title}${p.year ? ` (${p.year})` : ''}`}>{p.actor ? `${p.actor} · ` : ''}{p.title}{p.year ? ` (${p.year})` : ''}</div>
                    <div className="truncate text-[10px] text-slate-500" title={p.reason}>{p.reason}</div>
                    {p.intro && <p className="line-clamp-2 text-[11px] text-slate-300" title={p.intro}>{p.intro}</p>}
                    <div className="mt-auto flex items-center gap-1 pt-1.5 text-[11px]">
                      {p.status === 'ready' && <button onClick={() => onOpen(p)} className="flex-1 rounded bg-indigo-600 px-1.5 py-1 font-semibold text-white hover:bg-indigo-700">Open</button>}
                      {p.status === 'ready' && (p.decision === 'accepted'
                        ? <button onClick={() => decide(i, null)} className="rounded bg-emerald-700 px-1.5 py-1 text-white" title="Accepted — click to undo">✓</button>
                        : <button onClick={() => decide(i, 'accepted')} className="rounded bg-emerald-700/70 px-1.5 py-1 text-white hover:bg-emerald-600" title="Accept this spotlight">Accept</button>)}
                      {p.decision === 'skipped'
                        ? <button onClick={() => decide(i, null)} className="rounded bg-slate-700 px-1.5 py-1" title="Skipped — click to undo">Undo</button>
                        : <button onClick={() => decide(i, 'skipped')} className="rounded bg-slate-800 px-1.5 py-1 hover:bg-slate-700" title="Skip"><X className="h-3 w-3" /></button>}
                      {(p.status === 'ready' || p.status === 'failed') && isToday && (
                        <button onClick={() => swap(i)} disabled={busy === i} className="rounded bg-slate-800 px-1.5 py-1 hover:bg-slate-700 disabled:opacity-50" title="Another main character from this title">
                          {busy === i ? <Loader2 className="h-3 w-3 animate-spin" /> : <Repeat className="h-3 w-3" />}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
