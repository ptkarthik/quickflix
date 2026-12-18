'use client';
import React, { useState } from 'react';
import { CheckSquare, Download, Loader2, Smartphone } from 'lucide-react';
import { PhonePack, call, downloadPost, downloadUrl, errorText } from '@/lib/library';
import { ScanDialog } from '@/components/library/ScanDialog';

/**
 * Export what you ticked in the Library (videos, sounds, GIFs — any mix): a QR code for the phone, or a download.
 * The ZIP can be added to a library again with every name, group and mood intact.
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
  const [pack, setPack] = useState<PhonePack | null>(null);
  const withSounds = hasClips && sounds;
  const body = { ids, sounds: withSounds, title: title.trim() || undefined };
  const act = async (what: 'zip' | 'phone', f: () => Promise<void>) => { setBusy(what); setErr(null); try { await f(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); } };
  const download = () => (ids.length === 1 && !withSounds ? downloadUrl(`/reels/fun/export/file/${encodeURIComponent(ids[0])}`) : void act('zip', () => downloadPost('/reels/fun/export.zip', body, 'library-export.zip')));
  const phone = () => act('phone', async () => setPack(await call<PhonePack>('/reels/fun/export/phone', { body })));

  return (
    <div className="mx-3 mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/40 px-2.5 py-2">
      <span className={ids.length ? 'font-semibold text-white' : 'text-slate-400'}>{ids.length ? `${ids.length} picked` : 'Tick items to export them together'}</span>
      {shown > 0 && !allShownPicked && <button onClick={onSelectShown} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 hover:bg-slate-700"><CheckSquare className="h-3 w-3" /> Tick all shown ({shown})</button>}
      {ids.length > 0 && (
        <>
          <button onClick={onClear} className="rounded bg-slate-800 px-2 py-1 hover:bg-slate-700">Clear</button>
          {hasClips && <label className="flex items-center gap-1 text-slate-300" title="Also each video's punchline sound as an MP3"><input type="checkbox" checked={sounds} onChange={e => setSounds(e.target.checked)} /> Add the videos’ sounds (MP3)</label>}
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Name (optional)" aria-label="Name of the export" className="w-36 rounded-md border border-slate-700 bg-slate-950 px-2 py-1" />
          <span className="ml-auto flex gap-1.5">
            <button onClick={phone} disabled={!!busy || ids.length > 200} title={ids.length > 200 ? 'At most 200 files at a time for the phone' : undefined} className="flex items-center gap-1 rounded-md bg-pink-600 px-2.5 py-1.5 font-semibold text-white hover:bg-pink-500 disabled:opacity-50">{busy === 'phone' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Smartphone className="h-3.5 w-3.5" />} Scan to phone</button>
            <button onClick={download} disabled={!!busy} className="flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1.5 font-semibold text-white hover:bg-slate-700 disabled:opacity-50">{busy === 'zip' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Download{ids.length > 1 ? ' ZIP' : ''}</button>
          </span>
        </>
      )}
      {err && <p className="w-full text-amber-300">{err}</p>}
      {pack && <ScanDialog pack={pack} onClose={() => setPack(null)} />}
    </div>
  );
}
