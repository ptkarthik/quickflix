'use client';
import React, { useState } from 'react';
import { CheckSquare, Download, Loader2, Smartphone, X } from 'lucide-react';
import { API_BASE, apiFetch } from '@/lib/api';
import { Overlay } from './Overlay';

interface Sent { urls: string[]; qr: string | null; expiresAt: string; count: number }

/**
 * Export what you ticked in the Library (clips, sounds, GIFs, stickers — any mix): one ZIP of numbered, named files,
 * or a link + QR code so your phone saves / shares them (same Wi-Fi, 24 hours).
 */
export function ClipExport({ ids, hasClips, shown, allShownPicked, onSelectShown, onClear }: {
  /** picked item ids, in the order they'll be numbered */
  ids: string[];
  /** any clip picked (offers "+ their sounds") */
  hasClips: boolean;
  /** how many items the current tab / group / search shows */
  shown: number;
  allShownPicked: boolean;
  onSelectShown: () => void;
  onClear: () => void;
}) {
  const [sounds, setSounds] = useState(false);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState<'zip' | 'phone' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const body = () => JSON.stringify({ ids, sounds: hasClips && sounds, title: title.trim() || undefined });

  const zip = async () => {
    setBusy('zip');
    setErr(null);
    try {
      const r = await fetch(`${API_BASE}/reels/fun/export.zip`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body() });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { message?: string }).message || `Failed (${r.status})`);
      const name = decodeURIComponent((r.headers.get('Content-Disposition') || '').match(/filename\*=UTF-8''([^;]+)/)?.[1] || 'library-export.zip');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await r.blob());
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch (e) {
      setErr((e as Error).message === 'Failed to fetch' ? 'Backend not reachable.' : (e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const phone = async () => {
    setBusy('phone');
    setErr(null);
    try {
      const r = await apiFetch('/reels/fun/export/phone', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body() }, 0);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || `Failed (${r.status})`);
      setSent(j);
    } catch (e) {
      setErr((e as Error).message === 'Failed to fetch' ? 'Backend not reachable.' : (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-3 mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-indigo-800/60 bg-indigo-950/30 px-2.5 py-1.5">
      <span className="font-semibold text-slate-200">⬇️ Export</span>
      <span className={ids.length ? 'text-white' : 'text-slate-400'}>{ids.length ? `${ids.length} picked` : 'tick the items you want (any tab — mix clips, sounds, GIFs)'}</span>
      <span className="text-[10px] text-slate-500" title="Each item goes into a folder named after the video / pack it was cut from; numbering starts at 01 in every folder">📁 one folder per source video / pack</span>
      {shown > 0 && !allShownPicked && <button onClick={onSelectShown} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700" title="Tick everything this tab / group / search shows"><CheckSquare className="h-3 w-3" /> Select all shown ({shown})</button>}
      {ids.length > 0 && <button onClick={onClear} className="rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700">Clear</button>}
      {ids.length > 0 && (
        <>
          {hasClips && <label className="flex items-center gap-1 text-slate-300" title="Also each clip's punchline sound as an MP3"><input type="checkbox" checked={sounds} onChange={e => setSounds(e.target.checked)} /> + clips’ sounds (MP3)</label>}
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Name (optional)" className="w-36 rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5" title="Name of the ZIP / the phone page" />
          <span className="ml-auto flex gap-1.5">
            <button onClick={zip} disabled={!!busy} className="flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{busy === 'zip' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} ZIP</button>
            <button onClick={phone} disabled={!!busy} className="flex items-center gap-1 rounded-md bg-pink-600 px-2.5 py-1 font-semibold text-white hover:bg-pink-700 disabled:opacity-50">{busy === 'phone' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Smartphone className="h-3.5 w-3.5" />} To my phone</button>
          </span>
        </>
      )}
      {err && <p className="w-full text-amber-300">{err}</p>}
      {sent && (
        <Overlay onEscape={() => setSent(null)}>
          <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 p-4" onClick={() => setSent(null)}>
            <div className="w-full max-w-md space-y-3 rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-200" onClick={e => e.stopPropagation()}>
              <div className="flex items-center gap-2">
                <Smartphone className="h-5 w-5 text-pink-400" />
                <h3 className="font-semibold text-white">{sent.count} files ready for your phone</h3>
                <button onClick={() => setSent(null)} className="ml-auto text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>
              </div>
              <div className="flex gap-3">
                {sent.qr && <div className="shrink-0 rounded-lg bg-white p-2" style={{ width: 196, height: 196 }} dangerouslySetInnerHTML={{ __html: sent.qr.replace(/width="\d+"/, 'width="180"').replace(/height="\d+"/, 'height="180"') }} />}
                <div className="space-y-1.5 text-xs text-slate-300">
                  <p>Scan with the phone camera (phone on the <b>same Wi-Fi</b> as this computer).</p>
                  <p>On the phone: <b>Save all</b>, or play each one and Save / Share it.</p>
                  <p className="text-slate-500">The link works for 24 hours; then the copies are deleted. Your library keeps everything.</p>
                </div>
              </div>
              {sent.urls.map(u => <a key={u} href={u} target="_blank" rel="noreferrer" className="block truncate text-xs text-indigo-300 hover:text-white">{u}</a>)}
              {!sent.urls.length && <p className="text-xs text-amber-300">This computer has no Wi-Fi / network address — connect it to the same Wi-Fi as the phone and try again.</p>}
            </div>
          </div>
        </Overlay>
      )}
    </div>
  );
}
