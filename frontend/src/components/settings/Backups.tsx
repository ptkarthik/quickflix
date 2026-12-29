'use client';
import { useEffect, useState } from 'react';
import { Archive, Download, RefreshCw } from 'lucide-react';
import { API_BASE, apiFetch } from '@/lib/api';

interface State { copies: Array<{ name: string; at: number; size: number }>; busy: boolean; problem: string | null }
const said = async (r: Response) => ((await r.json().catch(() => null)) as { message?: string } | null)?.message;

/** Settings → Backups: a copy of the posts is made every day by itself; everything of your own can be downloaded. */
export function Backups() {
  const [s, setS] = useState<State | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const load = async () => {
    try { const r = await apiFetch('/backup'); if (!r.ok) throw new Error(); setS(await r.json()); } catch { setErr('The backups can’t be read right now.'); }
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- read the list once
  useEffect(() => { load(); }, []);
  const make = async () => {
    setMaking(true); setErr(null);
    try { const r = await fetch(`${API_BASE}/backup`, { method: 'POST' }); if (!r.ok) setErr((await said(r)) || 'The backup couldn’t be made.'); } catch { setErr('The app can’t be reached.'); }
    await load();
    setMaking(false);
  };
  return (
    <section className="space-y-6">
      <div>
        <h2 className="mb-1 text-xl font-bold">Backups</h2>
        <p className="text-sm text-slate-400">While the app is on, it saves a copy of your posts, approvals and film lists every day. It keeps the last 7 days and one a week for 4 weeks before that.</p>
      </div>
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-6">
        <h3 className="mb-1 font-bold">Everything of mine</h3>
        <p className="mb-4 text-sm text-slate-400">One ZIP with your posts, own sounds, library cuts, signature title and characters. Keep it somewhere other than this computer. On another computer, close the app and unpack it into the backend folder. Trailers you added yourself, unfinished Reel drafts and your keys are not in it.</p>
        <a href={`${API_BASE}/backup/all.zip`} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"><Download className="h-4 w-4" /> Download my backup</a>
        <p className="mt-2 text-xs text-slate-500">It takes up to a minute before the download starts.</p>
      </div>
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-6">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h3 className="font-bold">Daily copies of the posts</h3>
          <button onClick={make} disabled={making} className="inline-flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold hover:bg-slate-700 disabled:opacity-60"><RefreshCw className={`h-4 w-4 ${making ? 'animate-spin' : ''}`} /> {making ? 'Making a copy…' : 'Make one now'}</button>
        </div>
        {(err || s?.problem) && <p role="alert" className="mb-3 text-sm text-rose-300">{err || `The last copy wasn’t made: ${s?.problem}`}</p>}
        {s && !s.copies.length && <p className="text-sm text-slate-400">None yet. The first one is made a few minutes after the app starts.</p>}
        <ul className="divide-y divide-slate-800">
          {s?.copies.map(c => (
            <li key={c.name} className="flex items-center justify-between gap-4 py-2 text-sm">
              <span className="flex items-center gap-2"><Archive className="h-4 w-4 text-slate-500" /> {new Date(c.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
              <span className="flex items-center gap-4 text-slate-400">{(c.size / 1e6).toFixed(0)} MB <a className="text-indigo-300 hover:underline" href={`${API_BASE}/backup/file/${c.name}`}>Download</a></span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
