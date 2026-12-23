'use client';
import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Circle, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { ShortContext, ShortKit, shortKitApi } from '@/lib/youtube';

const PIC: Record<string, { label: string; ok: boolean }> = {
  verified: { label: 'the character — face-checked', ok: true },
  film: { label: 'TMDB — the title’s own still / poster (or the person’s photo)', ok: true },
  yours: { label: 'your own picture', ok: true },
  web: { label: 'from the web — check it shows the right film / person', ok: false },
  none: { label: 'no picture', ok: true },
};

/**
 * Before a post goes to YouTube as a Short: each sentence checked against the facts it was built on, each picture's
 * origin — warnings only (you can still upload) — and the YouTube title + description, ready to edit.
 */
export function ShortKitPanel({ ctx, caption, handle, onChange, format = 'short' }: {
  ctx: ShortContext;
  /** short: a YouTube Short (9:16, "#Shorts"); video: a regular YouTube video (16:9) */
  format?: 'short' | 'video';
  caption: string;
  handle: string;
  onChange: (t: { title: string; description: string }) => void;
}) {
  const [kit, setKit] = useState<ShortKit | null>(null);
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [open, setOpen] = useState(false);
  const run = async () => {
    setBusy(true); setErr(null);
    try {
      const k = await shortKitApi({ ...ctx, caption, handle });
      // a regular YouTube video: no #Shorts in the title or the tags
      const t = format === 'video' ? k.title.replace(/\s*#shorts/gi, '').trim() : k.title;
      const d = format === 'video' ? k.description.replace(/#Shorts\s*/g, '').trim() : k.description;
      setKit(k); setTitle(t); setDesc(d); onChange({ title: t, description: d });
    } catch (e) { setErr((e as Error).message === 'Failed to fetch' ? 'The app isn’t running. Open start.bat, wait until it says it’s running, then try again.' : (e as Error).message); } finally { setBusy(false); }
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- check the post once when the Short is ready
  useEffect(() => { run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const checks = kit?.checks || [];
  const doubt = checks.filter(c => c.verdict === 'check');
  const pics = ctx.pictures || [];
  const badPics = pics.filter(p => !PIC[p.status]?.ok);
  const set = (t: string, d: string) => { setTitle(t); setDesc(d); onChange({ title: t, description: d }); };

  return (
    <div className="space-y-2 rounded-lg border border-red-900/60 bg-red-950/10 p-2.5 text-xs">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-red-300" />
        <span className="font-semibold text-white">{format === 'video' ? 'YouTube video' : 'YouTube Short'} — accuracy check</span>
        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
        <button onClick={run} disabled={busy} title="Check again" className="ml-auto rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-40"><RefreshCw className="h-3.5 w-3.5" /></button>
      </div>
      {err && <p className="text-amber-300">{err}</p>}
      {kit && (
        <>
          <button onClick={() => setOpen(o => !o)} className={`flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded px-2 py-1.5 text-left ${doubt.length || badPics.length ? 'bg-amber-950/40 text-amber-200' : 'bg-emerald-950/40 text-emerald-200'}`}>
            {doubt.length || badPics.length ? <AlertTriangle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            <span>{checks.filter(c => c.verdict === 'backed').length} backed by a source</span>
            <span>{checks.filter(c => c.verdict === 'opinion').length} opinion / wording</span>
            <span className={doubt.length ? 'font-semibold' : ''}>{doubt.length} to check</span>
            {pics.length > 0 && <span className={badPics.length ? 'font-semibold' : ''}>pictures: {pics.length - badPics.length}/{pics.length} from known sources</span>}
            <span className="ml-auto text-[10px] opacity-70">{open ? 'hide' : 'details'}</span>
          </button>
          {(open || doubt.length > 0 || badPics.length > 0) && (
            <ul className="max-h-56 space-y-1 overflow-y-auto">
              {(open ? checks : doubt).map((c, i) => (
                <li key={i} className="flex gap-1.5">
                  {c.verdict === 'backed' ? <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" /> : c.verdict === 'check' ? <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" /> : <Circle className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />}
                  <span className={c.verdict === 'check' ? 'text-amber-100' : 'text-slate-300'}>{c.text} <span className="text-slate-500">{c.verdict === 'backed' ? `— ${c.source}` : c.why ? `— ${c.why}` : ''}</span></span>
                </li>
              ))}
              {(open ? pics : badPics).map(p => (
                <li key={`p${p.slide}`} className="flex gap-1.5">
                  {PIC[p.status]?.ok ? <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" /> : <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" />}
                  <span className={PIC[p.status]?.ok ? 'text-slate-300' : 'text-amber-100'}>Slide {p.slide}: {PIC[p.status]?.label}{p.note ? ` (${p.note})` : ''}</span>
                </li>
              ))}
            </ul>
          )}
          {(doubt.length > 0 || badPics.length > 0) && <p className="text-[10px] text-amber-300/80">Fix these in the post, or check them yourself — you can still upload.</p>}
          <label className="block space-y-0.5"><span className="text-slate-400">YouTube title</span><input value={title} onChange={e => set(e.target.value.slice(0, 100), desc)} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1" /></label>
          <label className="block space-y-0.5"><span className="text-slate-400">YouTube description <span className="text-slate-600">(summary · sources & credits · where to watch · hashtags)</span></span><textarea value={desc} onChange={e => set(title, e.target.value.slice(0, 4900))} rows={7} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px]" /></label>
          {!kit.ai && <p className="text-[10px] text-slate-500">AI busy — checked the figures only; the summary is the caption’s first lines.</p>}
        </>
      )}
    </div>
  );
}
