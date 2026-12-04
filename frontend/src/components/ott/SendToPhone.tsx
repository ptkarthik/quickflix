'use client';
import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Loader2, Music2, Smartphone, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Overlay } from './Overlay';

interface Sent { urls: string[]; qr: string | null; expiresAt: string; count: number; kind: 'images' | 'video' }

/**
 * "Send to phone": the finished slides (or Reel) go to your phone over your Wi-Fi, so you post from the
 * Instagram app and add a song from Instagram's own music library there — no "post, then edit" afterwards.
 * (Instagram's posting API can't attach library music — only the app can.)
 */
export function SendToPhone({ render, caption, title, compact = false, disabledReason = null }: {
  /** the slides in order, or the Reel video */
  render: () => Promise<Blob[] | Blob>;
  caption: string;
  title: string;
  compact?: boolean;
  /** why it can't be sent yet (shown, button off) */
  disabledReason?: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [copied, setCopied] = useState(false);

  const send = async () => {
    setBusy(true);
    setErr(null);
    try {
      const out = await render();
      const blobs = Array.isArray(out) ? out : [out];
      if (!blobs.length) throw new Error('Nothing to send yet.');
      const fd = new FormData();
      blobs.forEach((b, i) => fd.append('files', b, b.type.startsWith('video/') ? 'reel.mp4' : `${String(i + 1).padStart(2, '0')}.jpg`));
      fd.append('caption', caption);
      fd.append('title', title);
      const res = await apiFetch('/handoff', { method: 'POST', body: fd }, 0);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as { message?: string }).message || `Failed (${res.status})`);
      setSent(body as Sent);
    } catch (e) {
      setErr(e instanceof Event || !(e as Error)?.message ? 'A picture couldn’t be loaded — pick another picture and try again.' : (e as Error).message === 'Failed to fetch' ? 'Backend not reachable.' : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const link = sent?.urls[0] || '';
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={send} disabled={busy || !!disabledReason} title="Post from the Instagram app on your phone — add a song from Instagram's music library there"
          className="flex items-center gap-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-fuchsia-800/60 disabled:opacity-50 px-4 py-2 text-sm font-semibold text-slate-100">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Smartphone className="w-4 h-4 text-fuchsia-300" />}
          {busy ? 'Preparing…' : 'Send to phone'} <span className="flex items-center gap-0.5 text-xs font-normal text-fuchsia-300"><Music2 className="w-3 h-3" /> add Instagram music</span>
        </button>
        {!compact && <span className="text-xs text-slate-500">Scan a QR code → post from the Instagram app with any song.</span>}
      </div>
      {err && <p className="text-xs text-amber-400">{err}</p>}

      {sent && (
        <Overlay onEscape={() => setSent(null)}>
          <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4" onClick={() => setSent(null)}>
            <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto overscroll-contain rounded-xl border border-slate-700 bg-slate-900 p-5 space-y-3" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-lg font-bold"><Smartphone className="w-5 h-5 text-fuchsia-300" /> Scan with your phone</h3>
                <button onClick={() => setSent(null)} className="p-1 text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
              </div>
              <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
                {sent.qr
                  ? <div className="shrink-0 rounded-lg bg-white p-2" style={{ width: 196, height: 196 }} dangerouslySetInnerHTML={{ __html: sent.qr.replace(/width="\d+"/, 'width="180"').replace(/height="\d+"/, 'height="180"') }} />
                  : <div className="text-sm text-amber-300">No Wi-Fi address found — connect this computer to Wi-Fi.</div>}
                <div className="min-w-0 space-y-1.5 text-xs text-slate-300">
                  <p className="text-emerald-300 font-semibold">{sent.kind === 'video' ? 'Your Reel is ready' : `${sent.count} slide${sent.count === 1 ? '' : 's'} ready`} — open the phone camera and scan.</p>
                  <ol className="list-decimal space-y-1 pl-4">
                    <li>On the page that opens: <b>Share to Instagram</b> (or <b>Save</b> {sent.kind === 'video' ? 'the Reel' : 'the pictures'}) and <b>Copy caption</b>.</li>
                    <li>In Instagram: <b>+</b> → {sent.kind === 'video' ? <b>Reel</b> : <>Post → pick the slides <b>in order</b></>} → 🎵 <b>Add music</b> (any song, film songs too).</li>
                    <li>Paste the caption → Share.</li>
                  </ol>
                  <p className="text-slate-500">Phone and computer must be on the <b>same Wi-Fi</b>. Link works for 24 hours.</p>
                </div>
              </div>
              <div className="flex items-center gap-2 rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs">
                <span className="min-w-0 flex-1 truncate font-mono text-slate-300">{link}</span>
                <button onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700">
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} {copied ? 'Copied' : 'Copy link'}
                </button>
                <a href={link} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700"><ExternalLink className="w-3 h-3" /> Open</a>
              </div>
              {sent.urls.length > 1 && <p className="text-[11px] text-slate-500">Other addresses for this computer: {sent.urls.slice(1).join(' · ')}</p>}
              <details className="text-[11px] text-slate-400">
                <summary className="cursor-pointer">Phone can’t open the link?</summary>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  <li>Check both are on the same Wi-Fi (not mobile data).</li>
                  <li>Windows may block it the first time: when asked, allow <b>Node.js</b> on <b>Private networks</b> — or in Windows Security → Firewall → “Allow an app”, tick Node.js (Private).</li>
                  <li>Copy the link and send it to yourself (WhatsApp / Telegram “Saved messages”) — it still only works on your Wi-Fi.</li>
                </ul>
              </details>
            </div>
          </div>
        </Overlay>
      )}
    </div>
  );
}
