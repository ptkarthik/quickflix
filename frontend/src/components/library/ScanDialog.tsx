'use client';
import React, { useState } from 'react';
import { Check, Copy, Smartphone, X } from 'lucide-react';
import { Overlay } from '@/components/ott/Overlay';
import { PhonePack } from '@/lib/library';

/** The QR code for files that are ready to pick up with the phone — nothing is downloaded on this computer. */
export function ScanDialog({ pack, onClose, note }: { pack: PhonePack; onClose: () => void; /** what's on the phone page */ note?: string }) {
  const [copied, setCopied] = useState(false);
  const link = pack.urls[0] || '';
  return (
    <Overlay onEscape={onClose}>
      <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
        <div role="dialog" aria-label="Scan with your phone" className="max-h-[92vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-200" onClick={e => e.stopPropagation()}>
          <div className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-pink-400" />
            <h3 className="font-semibold text-white">Scan with your phone</h3>
            <button onClick={onClose} aria-label="Close" className="ml-auto text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>
          </div>
          {pack.qr ? (
            <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
              <div className="shrink-0 rounded-lg bg-white p-2 [&>svg]:h-[180px] [&>svg]:w-[180px]" dangerouslySetInnerHTML={{ __html: pack.qr }} />
              <div className="space-y-1.5 text-xs text-slate-300">
                <p className="font-semibold text-emerald-300">{pack.count} file{pack.count === 1 ? '' : 's'} ready</p>
                <p>Point the phone camera at the code. The phone must be on the <b>same Wi-Fi</b> as this computer.</p>
                <p>{note || 'On the phone you can play each file, save one, or save them all.'}</p>
                <p className="text-slate-400">The link works for 24 hours.</p>
              </div>
            </div>
          ) : <p className="text-xs text-amber-300">This computer has no Wi-Fi or network address. Connect it to the same Wi-Fi as the phone and try again.</p>}
          {link && (
            <div className="flex items-center gap-2 rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs">
              <a href={link} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-mono text-indigo-300 hover:text-white">{link}</a>
              <button onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* blocked */ } }} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700">
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          )}
          <details className="text-xs text-slate-400">
            <summary className="cursor-pointer">Phone can’t open it?</summary>
            <p className="mt-1">Check the phone isn’t on mobile data or a guest Wi-Fi. The first time, Windows may ask about the firewall: allow <b>Node.js</b> on <b>private networks</b>.</p>
          </details>
        </div>
      </div>
    </Overlay>
  );
}
