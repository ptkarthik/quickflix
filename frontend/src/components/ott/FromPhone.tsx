'use client';
import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Smartphone, Trash2, X } from 'lucide-react';
import { API_BASE, apiFetch } from '@/lib/api';

interface InboxFile { name: string; at: number; size: number }
interface Inbox { urls: string[]; qr: string | null; files: InboxFile[] }

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

/**
 * "From my phone": scan the QR code once with your phone (same Wi-Fi) → record or pick a video there → it arrives here.
 * A video that arrives while this panel is open is loaded into the editor automatically.
 */
export function FromPhone({ onVideo, disabled }: { onVideo: (f: File) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  /** videos that were already there when the panel opened (not auto-loaded) */
  const seen = useRef<Set<string> | null>(null);

  const bringIn = async (f: InboxFile) => {
    setErr(null);
    setLoading(`Bringing in ${(f.size / 1e6).toFixed(0)} MB from the phone inbox…`);
    try {
      const r = await fetch(`${API_BASE}/phone-inbox/file/${encodeURIComponent(f.name)}`);
      if (!r.ok) throw new Error('That video is gone (kept 48 hours).');
      const blob = await r.blob();
      onVideo(new File([blob], `phone-${new Date(f.at).toISOString().slice(0, 16).replace(/[:T]/g, '-')}${f.name.slice(f.name.lastIndexOf('.'))}`, { type: blob.type || 'video/mp4' }));
      setOpen(false);
    } catch (e) {
      setErr((e as Error).message === 'Failed to fetch' ? 'The app isn’t running. Open start.bat, wait until it says it’s running, then try again.' : (e as Error).message);
    } finally {
      setLoading(null);
    }
  };

  useEffect(() => {
    if (!open) { seen.current = null; return; }
    let stop = false;
    const tick = async () => {
      try {
        const r = await apiFetch('/phone-inbox', undefined, 0);
        if (!r.ok || stop) return;
        const b = (await r.json()) as Inbox;
        setInbox(b);
        if (!seen.current) seen.current = new Set(b.files.map(f => f.name));
        else {
          const fresh = b.files.find(f => !seen.current!.has(f.name));
          if (fresh) { seen.current.add(fresh.name); void bringIn(fresh); }
        }
      } catch { if (!stop) setErr('The app isn’t running. Open start.bat, wait until it says it’s running, then try again.'); }
    };
    void tick();
    const t = setInterval(tick, 3000);
    return () => { stop = true; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- polls while open
  }, [open]);

  const remove = async (name: string) => {
    await apiFetch(`/phone-inbox/file/${encodeURIComponent(name)}`, { method: 'DELETE' }, 0).catch(() => null);
    setInbox(i => (i ? { ...i, files: i.files.filter(f => f.name !== name) } : i));
  };

  return (
    <>
      <button onClick={() => setOpen(true)} disabled={disabled} className="flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-50 px-3 py-1.5 font-semibold text-slate-100">
        <Smartphone className="w-3.5 h-3.5" /> From my phone
      </button>
      {open && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4" onClick={() => setOpen(false)}>
          <div className="w-full max-w-xl rounded-xl border border-slate-700 bg-slate-900 p-4 text-xs text-slate-200 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h4 className="flex items-center gap-2 text-sm font-bold"><Smartphone className="w-4 h-4 text-pink-400" /> Video from my phone</h4>
              <button onClick={() => setOpen(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex gap-4">
              <div className="shrink-0 rounded-lg bg-white p-2" style={{ width: 176, height: 176 }}>
                {inbox?.qr ? <div className="[&>svg]:h-40 [&>svg]:w-40" dangerouslySetInnerHTML={{ __html: inbox.qr }} /> : <div className="flex h-40 w-40 items-center justify-center text-slate-500"><Loader2 className="w-5 h-5 animate-spin" /></div>}
              </div>
              <ol className="list-decimal space-y-1.5 pl-4 text-slate-300">
                <li>Phone and laptop on the <b>same Wi-Fi</b>.</li>
                <li>Scan this code with the phone camera (once — then add the page to your home screen).</li>
                <li>Tap <b>Record a video</b> (opens the phone camera) or <b>Choose from gallery</b>.</li>
                <li>It uploads over Wi-Fi and <b>loads here by itself</b> while this window is open.</li>
                {inbox?.urls[0] && <li className="list-none break-all text-[10px] text-slate-500">or type: {inbox.urls[0]}</li>}
              </ol>
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-slate-400"><Loader2 className="w-3.5 h-3.5 animate-spin" /> {loading || 'Waiting for a video from the phone…'}</p>
            {err && <p className="mt-1 text-amber-400">{err}</p>}
            {!!inbox?.files.length && (
              <div className="mt-3 space-y-1">
                <div className="font-semibold text-slate-300">Already arrived (kept 48 hours)</div>
                {inbox.files.slice(0, 8).map(f => (
                  <div key={f.name} className="flex items-center gap-2 rounded-md border border-slate-800 bg-slate-950/60 px-2 py-1">
                    <span className="flex-1">{(f.size / 1e6).toFixed(0)} MB · {ago(f.at)}</span>
                    <button onClick={() => remove(f.name)} className="text-slate-500 hover:text-white" title="Delete from the laptop"><Trash2 className="w-3.5 h-3.5" /></button>
                    <button onClick={() => bringIn(f)} disabled={!!loading} className="rounded bg-pink-600 px-2 py-0.5 font-semibold text-white hover:bg-pink-700 disabled:opacity-50">Use this</button>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-3 text-[10px] text-slate-500">If the phone can’t open the page: allow “Node.js” through Windows Firewall on private networks (Windows asks the first time), and check both devices are on the same Wi-Fi (not guest / mobile data).</p>
          </div>
        </div>
      )}
    </>
  );
}
