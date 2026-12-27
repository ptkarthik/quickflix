'use client';
import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Play, Scissors, Smartphone, Trash2, X } from 'lucide-react';
import { Overlay } from '@/components/ott/Overlay';
import { PhoneLive } from './PhoneLive';
import { API_BASE } from '@/lib/api';
import { call, errorText, fileSize } from '@/lib/library';

interface InboxFile { name: string; label: string; at: number; size: number; video: boolean }
interface Facts { width: number; height: number; fps: number; secs: number }
const factsText = (f: Facts) => { const n = Math.min(f.width, f.height), s = Math.round(f.secs); return [n >= 2100 ? '4K' : n >= 1400 ? '2K' : n >= 1050 ? 'Full HD' : n ? `${n}p` : '', n ? `${f.width} × ${f.height}` : '', f.fps ? `${Math.round(f.fps)} frames a second` : '', s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : ''].filter(Boolean).join(' · '); };
interface Inbox { urls: string[]; qr: string | null; files: InboxFile[] }

const CUTTABLE = /\.(mp4|mov|m4v|webm|mkv|3gp|avi|mp3|m4a|aac|wav|ogg|opus|flac)$/i;

/** Bring files from the phone: scan once, send anything (videos, sounds, GIFs, pictures, ZIPs), then add it to the library or cut it. */
export function PhoneImport({ onClose, onAdded, onCut, use }: { onClose: () => void; onAdded: () => void; onCut: (name: string) => void; /** opened from the Reel window: put a video straight on the timeline */ use?: { label: string; run: (name: string) => Promise<void> } }) {
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  /** a phone shows its camera here */
  const [live, setLive] = useState(false);
  const liveNow = useRef(false);
  /** the video playing here */
  const [watch, setWatch] = useState<string | null>(null);
  const [facts, setFacts] = useState<Record<string, Facts>>({});
  useEffect(() => {
    if (!watch) return;
    let gone = false;
    call<Facts>(`/phone-inbox/about/${encodeURIComponent(watch)}`).then(f => { if (!gone) setFacts(v => ({ ...v, [watch]: f })); }, () => null);
    return () => { gone = true; };
  }, [watch]);

  useEffect(() => {
    let stop = false;
    let had: Set<string> | null = null;
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try { const b = await call<Inbox>('/phone-inbox?all=1'); if (!stop) { setInbox(b); setErr(null); const fresh = had && b.files.find(f => f.video && !had!.has(f.name)); had = new Set(b.files.map(f => f.name)); /* just recorded with the live view: play it right away */ if (fresh && liveNow.current) setWatch(fresh.name); } } catch (e) { if (!stop) setErr(errorText(e)); }
      if (!stop) t = setTimeout(tick, liveNow.current ? 1200 : 2500);
    };
    void tick();
    return () => { stop = true; clearTimeout(t); };
  }, []);

  const add = async (names: string[]) => {
    setBusy(true);
    setErr(null);
    try { await call('/library/from-phone', { body: { names } }); setAdded(v => [...v, ...names]); onAdded(); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };
  const put = async (name: string) => { if (!use) return; setBusy(true); setErr(null); try { await use.run(name); } catch (e) { setErr(errorText(e)); setBusy(false); } };
  const remove = async (name: string) => {
    await call(`/phone-inbox/file/${encodeURIComponent(name)}`, { method: 'DELETE' }).catch(() => null);
    setWatch(w => (w === name ? null : w));
    setInbox(i => (i ? { ...i, files: i.files.filter(f => f.name !== name) } : i));
  };
  const fresh = (inbox?.files || []).filter(f => !added.includes(f.name));

  const playing = inbox?.files.find(f => f.name === watch) || null;
  const about = watch ? facts[watch] : undefined;

  return (
    <Overlay onEscape={onClose}>
      <div className={`fixed inset-0 ${use ? 'z-[96]' : 'z-[80]'} flex items-center justify-center bg-black/70 p-4`} onClick={live || playing ? undefined : onClose}>
        <div role="dialog" aria-label="Import from my phone" className="max-h-[96vh] w-full max-w-xl space-y-3 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-200" onClick={e => e.stopPropagation()}>
          <div className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-pink-400" />
            <h3 className="font-semibold text-white">Import from my phone</h3>
            <button onClick={onClose} aria-label="Close" className="ml-auto text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>
          </div>
          {playing && (
            <div role="group" aria-label="Your recording" className="space-y-2">
              <video key={playing.name} src={`${API_BASE}/phone-inbox/file/${encodeURIComponent(playing.name)}`} controls autoPlay playsInline className="h-[56vh] w-full rounded-lg bg-black object-contain" />
              <p className="text-center text-xs text-slate-300">{playing.label}{about ? ` · ${factsText(about)}` : ''}</p>
              {about && about.fps > 0 && about.fps < 18 && <p className="text-center text-xs text-amber-300">This one isn’t smooth. More light helps, or pick a lower quality.</p>}
              <div className="flex justify-center gap-2">
                {use && <button disabled={busy} onClick={() => put(playing.name)} className="rounded-lg bg-pink-600 px-4 py-2 font-semibold text-white hover:bg-pink-500 disabled:opacity-50">{use.label}</button>}
                <button onClick={() => setWatch(null)} className="rounded-lg bg-slate-800 px-4 py-2 font-semibold text-white hover:bg-slate-700">{live ? 'Back to the live camera' : 'Close the video'}</button>
              </div>
            </div>
          )}
          <PhoneLive away={!!playing} onLive={on => { liveNow.current = on; setLive(on); }} />
          <div className={`${live || playing ? 'hidden' : 'flex'} flex-col items-center gap-4 sm:flex-row sm:items-start`}>
            <div className="flex h-[180px] w-[180px] shrink-0 items-center justify-center rounded-lg bg-white p-2 text-center text-xs text-slate-600 [&>div>svg]:h-[164px] [&>div>svg]:w-[164px]">
              {inbox?.qr ? <div dangerouslySetInnerHTML={{ __html: inbox.qr }} /> : inbox ? 'Connect this computer to Wi-Fi first.' : <Loader2 className="h-5 w-5 animate-spin" />}
            </div>
            <ol className="list-decimal space-y-1.5 pl-4 text-xs text-slate-300">
              <li>Put the phone on the same Wi-Fi as this computer.</li>
              <li>Scan the code with the phone camera.</li>
              <li>To see yourself on this screen while you record, tap <b>Record, seen on the computer</b>. You can start and stop from here too.</li>
              <li>Or send videos, sounds, GIFs, pictures or ZIP files.</li>
              <li>They show up below. Add them to the library, or cut them first.</li>
            </ol>
          </div>
          {err && <p className="text-xs text-amber-400">{err}</p>}
          {!inbox?.files.length ? (
            <p className="flex items-center gap-2 text-xs text-slate-400"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Waiting for files from the phone…</p>
          ) : (
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center gap-2">
                <b className="text-slate-300">Arrived (kept 48 hours)</b>
                {fresh.length > 1 && <button disabled={busy} onClick={() => add(fresh.map(f => f.name))} className="ml-auto rounded-md bg-emerald-700 px-2.5 py-1 font-semibold text-white hover:bg-emerald-600 disabled:opacity-50">Add all {fresh.length} to library</button>}
              </div>
              {inbox.files.map(f => (
                <div key={f.name} className="flex items-center gap-2 rounded-md border border-slate-800 bg-slate-950/60 px-2 py-1.5">
                  <span className="min-w-0 flex-1 truncate" title={f.label}>{f.label}</span>
                  <span className="shrink-0 text-slate-500">{fileSize(f.size)}</span>
                  {f.video && <button onClick={() => setWatch(f.name)} aria-label={`Play ${f.label}`} aria-pressed={watch === f.name} className={`flex items-center gap-1 rounded px-2 py-1 font-semibold text-white ${watch === f.name ? 'bg-sky-600' : 'bg-slate-800 hover:bg-slate-700'}`}><Play className="h-3 w-3" /> Play</button>}
                  {use && f.video && <button disabled={busy} onClick={() => put(f.name)} className="rounded bg-pink-600 px-2 py-1 font-semibold text-white hover:bg-pink-500 disabled:opacity-50">{use.label}</button>}
                  {CUTTABLE.test(f.name) && <button onClick={() => onCut(f.name)} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 hover:bg-slate-700"><Scissors className="h-3 w-3" /> Cut</button>}
                  {added.includes(f.name) ? <span className="px-2 text-emerald-300">Added ✓</span>
                    : <button disabled={busy} onClick={() => add([f.name])} className="rounded bg-emerald-700 px-2 py-1 font-semibold text-white hover:bg-emerald-600 disabled:opacity-50">Add</button>}
                  <button onClick={() => remove(f.name)} aria-label={`Delete ${f.label}`} className="text-slate-500 hover:text-white"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Overlay>
  );
}
