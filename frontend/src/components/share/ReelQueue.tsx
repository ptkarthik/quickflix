'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, Clapperboard, Download, Loader2, RotateCcw, Trash2, X, XCircle } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Overlay } from '@/components/ott/Overlay';
import { VideoShareKit, type VideoShape } from './VideoShareKit';

/** fired when a Reel was added to the queue (the list looks again at once) */
export const QUEUE_CHANGED = 'cineai:reel-queue';
interface Job { id: string; title: string; caption: string; shape: string; created: number; state: 'waiting' | 'making' | 'done' | 'failed' | 'stopped'; error?: string; seconds?: number; mb?: number; credit?: string | null; step?: string }

const handleNow = () => { try { return (JSON.parse(localStorage.getItem('ott.brand') || '{}') as { handle?: string }).handle || '@yourhandle'; } catch { return '@yourhandle'; } };

/**
 * "Reels" at the bottom left of every page: the Reels you queued, made one after another in the background.
 * A finished one opens with the same sharing panel as the Reel maker (QR code to the phone, Instagram, YouTube).
 */
export function ReelQueue() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [open, setOpen] = useState(false);
  const [show, setShow] = useState<{ job: Job; blob: Blob; url: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => apiFetch('/reel-queue').then(r => (r.ok ? r.json() : [])).then((j: Job[]) => setJobs(j), () => null), []);
  const busy = jobs.some(j => j.state === 'waiting' || j.state === 'making');
  useEffect(() => {
    void load();
    const again = () => { void load(); setOpen(true); };
    window.addEventListener(QUEUE_CHANGED, again);
    const t = setInterval(() => { void load(); }, busy ? 2500 : 20000);
    return () => { clearInterval(t); window.removeEventListener(QUEUE_CHANGED, again); };
  }, [load, busy]);
  useEffect(() => () => { if (show) URL.revokeObjectURL(show.url); }, [show]);

  const act = async (j: Job, how: 'retry' | 'remove') => {
    if (how === 'remove' && (j.state === 'making' || j.state === 'done') && !window.confirm(j.state === 'making' ? `Stop making “${j.title}” and take it out?` : `Delete “${j.title}”? Download it first if you want to keep it.`)) return;
    await apiFetch(`/reel-queue/${j.id}${how === 'retry' ? '/retry' : ''}`, { method: how === 'retry' ? 'POST' : 'DELETE' }).catch(() => null);
    void load();
  };
  const openJob = async (j: Job) => {
    setErr(null);
    try {
      const r = await apiFetch(`/reel-queue/${j.id}/file`, {}, 0);
      if (!r.ok) throw new Error(`Failed (${r.status})`);
      const blob = await r.blob();
      setShow({ job: j, blob, url: URL.createObjectURL(blob) });
    } catch (e) { setErr((e as Error).message); }
  };

  if (!jobs.length) return null;
  const making = jobs.filter(j => j.state === 'making' || j.state === 'waiting').length;
  const ready = jobs.filter(j => j.state === 'done').length;
  return (
    <>
      <div className="fixed bottom-3 left-3 z-[60] w-80 text-xs">
        {open && (
          <div className="mb-2 max-h-[60vh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-950 p-2 shadow-2xl">
            <div className="mb-1.5 flex items-center gap-2 px-1"><b className="text-slate-200">Reel queue</b><span className="text-[10px] text-slate-500">made one after another, kept for a week</span>
              <button onClick={() => setOpen(false)} aria-label="Close the queue" className="ml-auto text-slate-400 hover:text-white"><ChevronDown className="h-4 w-4" /></button></div>
            {err && <p role="alert" className="mb-1.5 rounded bg-amber-950/50 px-2 py-1 text-amber-200">{err}</p>}
            <ul className="space-y-1">
              {jobs.map(j => (
                <li key={j.id} className="flex items-center gap-2 rounded-md border border-slate-800 px-2 py-1.5">
                  {j.state === 'done' ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> : j.state === 'making' ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-pink-400" /> : j.state === 'waiting' ? <Clapperboard className="h-4 w-4 shrink-0 text-slate-500" /> : <XCircle className="h-4 w-4 shrink-0 text-rose-400" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-slate-200" title={j.title}>{j.title}</span>
                    <span className={`block truncate text-[10px] ${j.state === 'failed' ? 'text-rose-300' : 'text-slate-500'}`} title={j.error}>
                      {j.state === 'done' ? `${j.seconds?.toFixed(0)} s · ${j.mb} MB · ${j.shape}` : j.state === 'making' ? j.step || 'Making…' : j.state === 'waiting' ? 'Waiting its turn' : j.state === 'stopped' ? 'Stopped' : j.error || 'Failed'}
                    </span>
                  </span>
                  {j.state === 'done' && <button onClick={() => void openJob(j)} className="rounded bg-pink-600 px-2 py-0.5 font-semibold text-white hover:bg-pink-500">Open</button>}
                  {(j.state === 'failed' || j.state === 'stopped') && <button onClick={() => void act(j, 'retry')} aria-label={`Try “${j.title}” again`} title="Try again" className="text-slate-400 hover:text-white"><RotateCcw className="h-3.5 w-3.5" /></button>}
                  <button onClick={() => void act(j, 'remove')} aria-label={`${j.state === 'making' ? 'Stop' : 'Delete'} “${j.title}”`} title={j.state === 'making' ? 'Stop and take it out' : 'Delete'} className="text-slate-500 hover:text-rose-400"><Trash2 className="h-3.5 w-3.5" /></button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <button onClick={() => setOpen(o => !o)} aria-expanded={open} className="flex items-center gap-2 rounded-full border border-pink-700 bg-slate-900 px-3 py-1.5 font-semibold text-slate-100 shadow-xl hover:bg-slate-800">
          {making ? <Loader2 className="h-4 w-4 animate-spin text-pink-400" /> : <Clapperboard className="h-4 w-4 text-pink-400" />}
          Reels{making ? ` · ${making} making` : ''}{ready ? ` · ${ready} ready` : ''}
        </button>
      </div>
      {show && (
        <Overlay onEscape={() => setShow(null)}>
          <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-4" onClick={() => setShow(null)}>
            <div role="dialog" aria-label={show.job.title} onClick={e => e.stopPropagation()} className="grid max-h-[94vh] w-full max-w-5xl gap-4 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-4 md:grid-cols-[minmax(0,320px)_1fr]">
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2"><b className="truncate">{show.job.title}</b><button onClick={() => setShow(null)} aria-label="Close" className="ml-auto text-slate-400 hover:text-white"><X className="h-5 w-5" /></button></div>
                <video src={show.url} controls playsInline className="max-h-[70vh] w-full rounded-lg bg-black" />
                <a href={show.url} download={`${show.job.title.replace(/[^\w]+/g, '-').toLowerCase()}-reel.mp4`} className="flex items-center justify-center gap-2 rounded-lg bg-slate-800 px-3 py-2 font-semibold text-slate-200 hover:bg-slate-700"><Download className="h-4 w-4" /> Download ({show.job.mb} MB)</a>
              </div>
              <VideoShareKit video={show.blob} shape={(show.job.shape as VideoShape) || '9:16'} caption={show.job.caption} title={show.job.title} handle={handleNow()} uses={{ musicCredit: show.job.credit && !/Animated emoji/.test(show.job.credit) ? show.job.credit : undefined }} />
            </div>
          </div>
        </Overlay>
      )}
    </>
  );
}

