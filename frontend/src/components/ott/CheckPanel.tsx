'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { CircleAlert, CircleCheck, Download, Loader2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { clock as mmss, errorText, fileSize } from '@/lib/library';
import { audit, type Issue } from '@/lib/reelAudit';
import type { EditorHost } from './useAutoEdit';
import type { ReviewDesk } from './useReview';

const grey = 'rounded-md bg-slate-800 px-2.5 py-1 font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-50';
export const useIssues = (h: EditorHost, r: ReviewDesk): Issue[] => {
  const { tl, pieces, total, limit, size, music } = h, { said, must, lost } = r;
  return useMemo(() => audit({ tl, pieces, total, limit, size, said, must, lost, music: music?.volume ?? null }), [tl, pieces, total, limit, size, said, must, lost, music]);
};

/** Everything a careful editor would look at once more, before the video is made. */
export function CheckPanel({ issues, r, onSeek }: { issues: Issue[]; r: ReviewDesk; onSeek: (t: number) => void }) {
  const [ok, setOk] = useState<string[]>([]);
  const list = issues.filter(i => !ok.includes(`${i.id}|${i.text}`)), fixes = list.filter(i => i.fix);
  return (
    <section className="space-y-3">
      <div><h4 className="text-sm font-bold text-white">Check before export</h4>
        <p className="text-slate-300">Cut-off words, sound over your voice, subtitles, files, colours, repeats and length. You decide about each one.</p></div>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => void r.find()} disabled={!!r.busy} className="flex items-center gap-1.5 rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-500 disabled:opacity-60">{r.busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{r.busy || 'Check everything'}</button>
        {fixes.length > 1 && <button onClick={() => void r.fix(fixes)} className={grey}>Fix all {fixes.length}</button>}
      </div>
      {!r.said.length && <p className="text-slate-400">Your words weren’t read yet: “Check everything” also looks for cut-off words.</p>}
      {r.err && <p role="alert" className="text-amber-200">{r.err}</p>}
      {!list.length ? <p className="flex items-center gap-2 text-emerald-300"><CircleCheck className="h-4 w-4" /> Nothing to fix on the timeline.</p> : (
        <ul className="divide-y divide-slate-800 rounded-md border border-slate-800">
          {list.map(i => (
            <li key={i.id} className="flex flex-wrap items-center gap-2 px-2.5 py-2">
              <CircleAlert className={`h-4 w-4 shrink-0 ${i.level === 'stop' ? 'text-rose-400' : i.level === 'fix' ? 'text-amber-300' : 'text-slate-400'}`} />
              <span className="min-w-40 flex-1 text-slate-100">{i.text}</span>
              <button onClick={() => onSeek(i.at)} className={grey}>{mmss(i.at, false)}</button>
              {i.fix && <button onClick={() => void r.fix([i])} className="rounded-md bg-pink-600 px-2.5 py-1 font-semibold text-white hover:bg-pink-500">{i.fix.label}</button>}
              <button onClick={() => setOk(v => [...v, `${i.id}|${i.text}`])} className={grey}>It’s fine</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface Quality { loudness: number | null; peak: number | null; faults: Array<{ kind: string; at: number; text: string }> }
const SIZES = [{ id: '', label: 'As it is' }, { id: '1080x1920', label: '1080 × 1920' }, { id: '1080x1350', label: '1080 × 1350' }, { id: '1080x1080', label: '1080 × 1080' }, { id: '1920x1080', label: '1920 × 1080' }, { id: '3840x2160', label: '3840 × 2160' }, { id: 'own', label: 'My own' }];
/** The finished file: measured once, and saved in another format when you need one. */
export function FinishedFile({ video, seconds, name, titles }: { video: Blob; seconds: number; name: string; /** from–to of your title animation: its black flashes are meant */ titles: Array<[number, number]> }) {
  const [q, setQ] = useState<Quality | string | null>(null);
  const [o, setO] = useState({ kind: 'video', codec: 'h264', fps: 0, size: '', w: 1080, h: 1920, mbit: 0 });
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null), [made, setMade] = useState<{ url: string; name: string; size: number } | null>(null);
  useEffect(() => {
    let off = false;
    const fd = new FormData(); fd.append('video', video, 'video.mp4'); fd.append('total', String(seconds));
    apiFetch('/reel-editor/quality', { method: 'POST', body: fd }, 0).then(async r => { const j = await r.json(); if (!off) setQ(r.ok ? j : j.message || 'It couldn’t be checked'); }).catch(e => { if (!off) setQ(errorText(e)); });
    return () => { off = true; };
  }, [video, seconds]);
  useEffect(() => () => { if (made) URL.revokeObjectURL(made.url); }, [made]);
  const faults = q && typeof q !== 'string' ? q.faults.filter(f => !(f.kind === 'black' && titles.some(([a, b]) => f.at >= a - 0.3 && f.at <= b + 0.3))) : [];
  const save = async () => {
    setBusy(true); setErr(null); setMade(null);
    try {
      const [w, h] = o.size === 'own' ? [o.w, o.h] : o.size.split('x').map(Number);
      const fd = new FormData(); fd.append('video', video, 'video.mp4'); fd.append('options', JSON.stringify({ kind: o.kind, codec: o.codec, fps: o.fps, w: w || 0, h: h || 0, mbit: o.mbit }));
      const r = await apiFetch('/reel-editor/save-as', { method: 'POST', body: fd }, 0);
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || 'It couldn’t be saved that way');
      const b = await r.blob();
      setMade({ url: URL.createObjectURL(b), size: b.size, name: `${name.replace(/\.\w+$/, '')}${o.kind === 'video' ? ` ${[o.size === 'own' ? `${w}x${h}` : o.size, o.codec, o.fps && `${o.fps}fps`].filter(Boolean).join(' ')}.mp4` : `.${o.kind}`}` });
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };
  const pick = (label: string, v: string | number, on: (v: string) => void, list: Array<[string | number, string]>) => <label className="flex items-center gap-1.5">{label}<select value={v} onChange={e => { on(e.target.value); setMade(null); }} className="rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-slate-100">{list.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select></label>;
  const num = (label: string, v: number, on: (n: number) => void) => <input type="number" min={240} max={3840} step={2} value={v} aria-label={label} onChange={e => on(Number(e.target.value))} className="w-20 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-slate-100" />;
  return (
    <section className="space-y-3 rounded-lg border border-slate-700 p-3 text-xs text-slate-300">
      <div role="status"><h4 className="font-semibold text-slate-100">The finished video</h4>
        {q === null ? <p className="flex items-center gap-2"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Looking for black parts, silence and loudness</p> : typeof q === 'string' ? <p className="text-amber-200">{q}</p>
          : <>{faults.length ? <ul className="mt-1 space-y-1">{faults.map((f, i) => <li key={i} className="flex gap-2 text-amber-200"><span className="tabular-nums">{mmss(f.at, false)}</span>{f.text}</li>)}</ul> : <p className="flex items-center gap-1.5 text-emerald-300"><CircleCheck className="h-3.5 w-3.5" /> No black parts, no holes in the sound, no sudden jumps.</p>}
            {q.loudness !== null && <p className="text-slate-400">Loudness {q.loudness.toFixed(1)} LUFS, loudest moment {q.peak?.toFixed(1)} dB.</p>}</>}</div>
      <details><summary className="cursor-pointer font-semibold text-slate-100 hover:text-white">Save in another format</summary>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {pick('Save', o.kind, v => setO({ ...o, kind: v }), [['video', 'Video (MP4)'], ['mp3', 'Only the sound (MP3)'], ['m4a', 'Only the sound (M4A)'], ['wav', 'Only the sound (WAV)']])}
          {o.kind === 'video' && <>
            {pick('Size', o.size, v => setO({ ...o, size: v }), SIZES.map(s => [s.id, s.label]))}
            {o.size === 'own' && <span className="flex items-center gap-1">{num('Width', o.w, w => setO({ ...o, w }))} × {num('Height', o.h, h => setO({ ...o, h }))}</span>}
            {pick('Frames a second', o.fps, v => setO({ ...o, fps: Number(v) }), [[0, 'As it is'], ...[24, 25, 30, 50, 60].map((f): [number, string] => [f, String(f)])])}
            {pick('Format', o.codec, v => setO({ ...o, codec: v }), [['h264', 'H.264 (plays everywhere)'], ['h265', 'H.265 (smaller file)']])}
            {pick('Quality', o.mbit, v => setO({ ...o, mbit: Number(v) }), [[0, 'Best for its size'], ...[4, 8, 12, 20, 40].map((m): [number, string] => [m, `${m} Mbit/s`])])}</>}
          <button onClick={() => void save()} disabled={busy} className="flex items-center gap-1.5 rounded-md bg-slate-800 px-3 py-1.5 font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-60">{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{busy ? 'Making it' : 'Make it'}</button>
          {made && <a href={made.url} download={made.name} className="flex items-center gap-1.5 rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-500"><Download className="h-3.5 w-3.5" /> Download ({fileSize(made.size)})</a>}
        </div>
        {o.kind === 'video' && o.size && <p className="mt-1.5 text-slate-400">The whole picture stays: another shape gets black bars. For a different shape without bars, change the shape above the timeline and export again.</p>}
        {err && <p role="alert" className="mt-1.5 text-amber-200">{err}</p>}
      </details>
    </section>
  );
}
