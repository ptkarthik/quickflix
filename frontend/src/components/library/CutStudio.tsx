'use client';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clapperboard, Combine, Download, FolderPlus, Loader2, Pause, Play, Scissors, Smartphone, Trash2, Upload, UserSearch, X } from 'lucide-react';
import { uploadLabel, uploadWithProgress } from '@/lib/upload';
import { CutMethod, CutPerson, CutResult, CutView, OutKind, OutShape, PhonePack, call, clock, cutUrl, downloadPost, downloadUrl, errorText, fileSize } from '@/lib/library';
import { PersonalCover } from '@/components/covers/PersonalCover';
import { type PersonalCtx, videoFrames } from '@/lib/personalCover';
import { ScanDialog } from './ScanDialog';

const METHODS: Array<{ id: CutMethod; label: string; hint: string; needs?: 'video' | 'audio' }> = [
  { id: 'smart', label: 'Automatic', hint: 'Separates clips at quiet gaps and black frames. Good for compilations.' },
  { id: 'scenes', label: 'Scene changes', hint: 'A new piece each time the picture changes.', needs: 'video' },
  { id: 'silence', label: 'Silent gaps', hint: 'Keeps the sounds and removes the silence between them.', needs: 'audio' },
  { id: 'best', label: 'Best moments', hint: 'Picks the loudest, busiest moments.' },
  { id: 'people', label: 'By person', hint: 'Finds the faces and cuts the moments each person is in.', needs: 'video' },
  { id: 'every', label: 'Fixed length', hint: 'One piece every few seconds.' },
  { id: 'parts', label: 'Equal parts', hint: 'Splits the file into the number of parts you choose.' },
];
const SENSE = ['Fewest cuts', 'Fewer', 'Normal', 'More', 'Most cuts'];
const SHAPES: Array<[OutShape, string]> = [['original', 'Keep shape'], ['vertical-fit', 'Vertical, whole picture'], ['vertical-fill', 'Vertical, fill screen'], ['square', 'Square']];

interface P { id: number; start: number; end: number; name: string; on: boolean; /** whose moment (cut by person) */ group?: string; who?: string[] }
interface Options { method: CutMethod; sensitivity: number; min: number; max: number; every: number; parts: number; count: number; length: number; people: string[]; who: 'each' | 'together' | 'alone'; gap: number; shot: boolean }
const START: Options = { method: 'smart', sensitivity: 3, min: 1, max: 0, every: 15, parts: 5, count: 5, length: 8, people: [], who: 'each', gap: 1, shot: false };
let nextPiece = 1;

/** what you chose for a file, so a reload doesn't undo it */
interface Saved { id: string; o: Options; kind: OutKind; shape: OutShape; level: boolean; join: boolean; joinPeople: boolean }
const SAVED = 'library.cut.options';
const readSaved = (id: string): Saved | null => { try { const s = JSON.parse(localStorage.getItem(SAVED) || 'null') as Saved | null; return s?.id === id ? s : null; } catch { return null; } };

const field = 'rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100';
const soft = 'flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1.5 hover:bg-slate-700 disabled:opacity-40';

/** Cut one long video or sound into pieces: choose how, check and adjust them, then scan, keep or download. */
/** What to do with finished videos on a Reel's timeline (refs as the timeline knows them). */
export interface ToReel { label: string; run: (refs: string[]) => Promise<void> }

export function CutStudio({ id, onId, onKept, onPhone, reel }: { id: string | null; onId: (id: string | null) => void; onKept: () => void; onPhone: () => void; reel?: ToReel }) {
  const [view, setView] = useState<CutView | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const poll = useCallback(async (cid: string) => {
    const v = await call<CutView>(`/library/cut/${cid}`);
    setView(v);
    return v;
  }, []);

  // follow the file while the computer reads or cuts it
  const busy = !view || view.state === 'preparing' || view.state === 'cutting' || view.faces?.state === 'running';
  useEffect(() => {
    if (!id || !busy) return;
    let stop = false;
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try { const v = await call<CutView>(`/library/cut/${id}`); if (!stop) setView(v); } catch (e) { if (!stop) { setErr(errorText(e)); onId(null); } return; }
      if (!stop) t = setTimeout(tick, 700);
    };
    t = setTimeout(tick, 0);
    return () => { stop = true; clearTimeout(t); };
  }, [id, busy, onId]);

  const upload = async (f?: File) => {
    if (!f) return;
    setErr(null);
    setUploading('Uploading…');
    try {
      const fd = new FormData();
      fd.append('file', f, f.name);
      const r = await uploadWithProgress('/library/cut', fd, (p, l, t) => setUploading(uploadLabel(p, l, t)));
      const b = (await r.json().catch(() => ({}))) as CutView & { message?: string };
      if (!r.ok) throw new Error(b.message || `Failed (${r.status})`);
      setView(b);
      onId(b.id);
    } catch (e) { setErr(errorText(e)); } finally { setUploading(null); }
  };
  const close = () => { if (id && view && !busy) void call(`/library/cut/${id}`, { method: 'DELETE' }).catch(() => null); setView(null); setErr(null); onId(null); };

  if (!id) {
    return (
      <div className="space-y-3">
        <label onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); void upload(e.dataTransfer.files[0]); }}
          className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-14 text-center ${drag ? 'border-sky-400 bg-sky-950/30' : 'border-slate-700 bg-slate-900/50 hover:border-slate-500'}`}>
          {uploading ? <Loader2 className="h-8 w-8 animate-spin text-sky-300" /> : <Upload className="h-8 w-8 text-slate-400" />}
          <span className="text-base font-semibold text-white">{uploading || 'Choose a video or sound to cut'}</span>
          <span className="text-sm text-slate-400">Drop it here or click. MP4, MOV, MKV, WebM, MP3, M4A, WAV and more, up to 4 GB.</span>
          <input type="file" accept="video/*,audio/*,.mkv,.ogg,.opus,.flac" className="hidden" disabled={!!uploading} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void upload(f); }} />
        </label>
        <button onClick={onPhone} className={`${soft} text-sm`}><Smartphone className="h-4 w-4 text-pink-400" /> Take it from my phone</button>
        {err && <p className="text-sm text-amber-400">{err}</p>}
      </div>
    );
  }
  if (!view || view.id !== id || view.state === 'preparing') {
    return <Working text={view?.step || 'Reading the file…'} progress={view?.progress || 0} note="Cutting options appear as soon as it has been read. A long video can take a minute or two." />;
  }
  if (view.state === 'error') {
    return <div className="space-y-3 rounded-xl border border-amber-800/60 bg-amber-950/20 p-5 text-sm text-amber-200"><p>{view.error}</p><button onClick={close} className={soft}>Choose another file</button></div>;
  }
  return <Editor key={view.id} view={view} setView={setView} refresh={() => poll(view.id)} onClose={close} onKept={onKept} reel={reel} />;
}

function Working({ text, progress, note }: { text: string; progress: number; note?: string }) {
  return (
    <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-sm text-slate-200" role="status">
      <div className="flex items-center gap-2 font-semibold"><Loader2 className="h-4 w-4 animate-spin text-sky-300" /> {text}</div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-sky-500 transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
      {note && <p className="text-xs text-slate-400">{note}</p>}
    </div>
  );
}

function Editor({ view, setView, refresh, onClose, onKept, reel }: { view: CutView; setView: (v: CutView) => void; refresh: () => Promise<CutView>; onClose: () => void; onKept: () => void; reel?: ToReel }) {
  const [saved] = useState(() => readSaved(view.id));
  const [o, setO] = useState<Options>(() => saved?.o || ({ ...START, method: view.hasAudio || !view.hasVideo ? 'smart' : 'scenes', min: view.hasVideo ? 1 : 0.2 }));
  const [pieces, setPieces] = useState<P[]>([]);
  const [edited, setEdited] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [kind, setKind] = useState<OutKind>(saved?.kind || (view.hasVideo ? 'video' : 'sound'));
  const [shape, setShape] = useState<OutShape>(saved?.shape || 'original');
  const [level, setLevel] = useState(saved?.level ?? true);
  const [joinPieces, setJoinPieces] = useState(saved?.join ?? false);
  // by person: one video each is the normal way
  const [joinPeople, setJoinPeople] = useState(saved?.joinPeople ?? true);
  const byPerson = o.method === 'people';
  const join = (byPerson ? joinPeople : joinPieces) && kind !== 'gif';
  useEffect(() => { try { localStorage.setItem(SAVED, JSON.stringify({ id: view.id, o, kind, shape, level, join: joinPieces, joinPeople } satisfies Saved)); } catch { /* private window */ } }, [view.id, o, kind, shape, level, joinPieces, joinPeople]);
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const media = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  /** stop here when one piece is being played */
  const stopAt = useRef<number | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const d = view.duration;

  const facesReady = view.faces?.state === 'ready';
  // a new name or a merge changes whose pieces these are
  const peopleKey = view.faces?.people.map(p => `${p.id}${p.name}${p.secs}`).join('|') || '';
  const noPeople = o.method === 'people' && (!facesReady || !o.people.length);
  // new settings → new pieces (nothing is made until "Cut")
  useEffect(() => {
    let stop = false;
    if (noPeople) { const t = setTimeout(() => { setPieces([]); setEdited(false); }, 0); return () => clearTimeout(t); }
    const t = setTimeout(async () => {
      setPlanning(true);
      try {
        const r = await call<{ pieces: Array<{ start: number; end: number; group?: string; who?: string[] }> }>(`/library/cut/${view.id}/plan`, { body: o });
        if (!stop) { setPieces(r.pieces.map(p => ({ ...p, id: nextPiece++, name: '', on: true }))); setEdited(false); setErr(null); }
      } catch (e) { if (!stop) setErr(errorText(e)); } finally { if (!stop) setPlanning(false); }
    }, 200);
    return () => { stop = true; clearTimeout(t); };
  }, [o, view.id, noPeople, peopleKey]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const m = media.current;
      if (m) { setNow(m.currentTime); if (stopAt.current !== null && m.currentTime >= stopAt.current) { m.pause(); stopAt.current = null; } }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const seek = (t: number) => { const m = media.current; if (!m) return; m.currentTime = Math.min(d, Math.max(0, t)); setNow(m.currentTime); };
  const playFrom = (s: number, e: number | null) => { seek(s); stopAt.current = e; void media.current?.play().catch(() => null); };
  const edit = (f: (l: P[]) => P[]) => { setPieces(f); setEdited(true); };
  const change = (pid: number, patch: Partial<P>) => edit(l => l.map(p => (p.id === pid ? { ...p, ...patch } : p)));
  const splitNow = () => edit(l => {
    const i = l.findIndex(p => now > p.start + 0.1 && now < p.end - 0.1);
    if (i < 0) return l;
    const p = l[i];
    const t = Math.round(now * 1000) / 1000;
    return [...l.slice(0, i), { ...p, end: t }, { ...p, id: nextPiece++, start: t, name: '' }, ...l.slice(i + 1)];
  });
  const canSplit = pieces.some(p => now > p.start + 0.1 && now < p.end - 0.1);
  const merge = (i: number) => edit(l => (l[i + 1] ? [...l.slice(0, i), { ...l[i], end: Math.max(l[i].end, l[i + 1].end) }, ...l.slice(i + 2)] : l));
  const addHere = () => edit(l => [...l, { id: nextPiece++, start: Math.round(now * 10) / 10, end: Math.min(d, Math.round(now * 10) / 10 + 5), name: '', on: true }].sort((a, b) => a.start - b.start));

  const on = pieces.filter(p => p.on);
  const order = JSON.stringify({ pieces: on.map(p => ({ start: p.start, end: p.end, name: p.name || undefined, group: p.group, who: p.who })), options: { kind, shape, level, join } });
  /** the last order sent — the same one isn't sent twice */
  const sent = useRef('');
  // by person, joined: ticking someone makes their video, no button needed (pieces changed by hand wait for the button)
  const auto = byPerson && join && !edited;
  useEffect(() => {
    if (!auto || planning || noPeople || !on.length || sent.current === order) return;
    const t = setTimeout(async () => {
      sent.current = order;
      setErr(null);
      try { setView(await call<CutView>(`/library/cut/${view.id}/render`, { body: JSON.parse(order) })); } catch (e) { setErr(errorText(e)); }
    }, 500);
    return () => clearTimeout(t);
  }, [auto, planning, noPeople, on.length, order, view.id, setView]);
  const cut = async () => {
    setErr(null);
    media.current?.pause();
    try {
      sent.current = order;
      await call(`/library/cut/${view.id}/render`, { body: JSON.parse(order) });
      await refresh();
      document.getElementById('cut-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { setErr(errorText(e)); }
  };

  const slider = (label: string, key: keyof Options, min: number, max: number, step: number, show: (n: number) => string) => (
    <label className="block space-y-1">
      <span className="flex justify-between text-slate-300"><span>{label}</span><b className="text-white">{show(Number(o[key]))}</b></span>
      <input type="range" min={min} max={max} step={step} value={Number(o[key])} onChange={e => setO(v => ({ ...v, [key]: Number(e.target.value) }))} className="w-full accent-sky-500" />
    </label>
  );
  const secs = (n: number) => `${n} s`;
  const bySignal = o.method === 'smart' || o.method === 'scenes' || o.method === 'silence';

  const piecesBox = (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <h3 className="text-sm font-semibold text-white">{pieces.length} piece{pieces.length === 1 ? '' : 's'}</h3>
          {planning && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
          {on.length !== pieces.length && <span className="text-slate-400">{on.length} ticked</span>}
          <button onClick={() => setPieces(l => l.map(p => ({ ...p, on: true })))} className="text-slate-300 underline-offset-2 hover:underline">Tick all</button>
          <button onClick={() => setPieces(l => l.map(p => ({ ...p, on: false })))} className="text-slate-300 underline-offset-2 hover:underline">Untick all</button>
        </div>
        {!planning && pieces.length === 1 && bySignal && <p className="text-xs text-amber-300">No place to cut was found with these settings. Try “More” cuts, or another way to cut.</p>}
        {!planning && !noPeople && !pieces.length && <p className="text-xs text-amber-300">No pieces. Lower the shortest length, or choose another way to cut.</p>}
        <div className="grid max-h-[46vh] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
          {pieces.map((p, i) => (
            <div key={p.id} className={`flex gap-2 rounded-lg border p-2 text-xs ${p.on ? 'border-slate-700 bg-slate-900' : 'border-slate-800 bg-slate-950 opacity-60'}`}>
              {view.hasVideo && (
                <button onClick={() => playFrom(p.start, p.end)} aria-label={`Play piece ${i + 1}`} className="group relative h-16 w-24 shrink-0 overflow-hidden rounded bg-black">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={cutUrl(view.id, `frame?t=${(p.start + Math.min(1, (p.end - p.start) / 2)).toFixed(1)}`)} alt="" loading="lazy" className="h-full w-full object-contain" />
                  <Play className="absolute inset-0 m-auto h-5 w-5 text-white opacity-80 drop-shadow" />
                </button>
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <input type="checkbox" checked={p.on} onChange={() => setPieces(l => l.map(x => (x.id === p.id ? { ...x, on: !x.on } : x)))} aria-label={`Use piece ${i + 1}`} />
                  <b>{i + 1}</b>
                  {!view.hasVideo && <button onClick={() => playFrom(p.start, p.end)} aria-label={`Play piece ${i + 1}`} className="text-slate-300 hover:text-white"><Play className="h-3.5 w-3.5" /></button>}
                  <input value={p.name} onChange={e => change(p.id, { name: e.target.value })} placeholder={p.group || 'Name (optional)'} aria-label={`Name of piece ${i + 1}`} className={`${field} min-w-0 flex-1 py-0.5`} />
                  <button onClick={() => merge(i)} disabled={i === pieces.length - 1} aria-label="Join with the next piece" title="Join with the next piece" className="text-slate-400 hover:text-white disabled:opacity-30"><Combine className="h-3.5 w-3.5" /></button>
                  <button onClick={() => edit(l => l.filter(x => x.id !== p.id))} aria-label={`Remove piece ${i + 1}`} className="text-slate-400 hover:text-white"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
                <div className="flex flex-wrap items-center gap-1 text-slate-400">
                  <Time value={p.start} min={0} max={p.end - 0.1} label={`Start of piece ${i + 1}`} onChange={v => { change(p.id, { start: v }); seek(v); }} />
                  <span>to</span>
                  <Time value={p.end} min={p.start + 0.1} max={d} label={`End of piece ${i + 1}`} onChange={v => { change(p.id, { end: v }); seek(v); }} />
                  <span className="ml-auto tabular-nums">{(p.end - p.start).toFixed(1)} s</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
  );
  const saveBox = (
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs">
        <span className="font-semibold text-white">Save as</span>
        <div className="flex gap-1">
          {([['video', 'Video'], ['gif', 'GIF'], ['sound', 'Sound only']] as Array<[OutKind, string]>).map(([k, l]) => (
            <button key={k} aria-pressed={kind === k} disabled={(k !== 'sound' && !view.hasVideo) || (k === 'sound' && !view.hasAudio)} onClick={() => setKind(k)}
              className={`rounded-md px-3 py-1.5 font-semibold disabled:opacity-40 ${kind === k ? 'bg-sky-600 text-white' : 'bg-slate-800 hover:bg-slate-700'}`}>{l}</button>
          ))}
        </div>
        {kind !== 'sound' && <label className="flex items-center gap-1.5">Shape <select value={shape} onChange={e => setShape(e.target.value as OutShape)} className={field}>{SHAPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
        {kind !== 'gif' && (on.length > 1 || byPerson) && <label className="flex items-center gap-1.5">Files <select value={join ? 'join' : 'apart'} onChange={e => (byPerson ? setJoinPeople : setJoinPieces)(e.target.value === 'join')} className={field}><option value="apart">One file per piece</option><option value="join">{byPerson ? 'Join into one file per person' : 'Join into one file'}</option></select></label>}
        {kind !== 'gif' && <label className="flex items-center gap-1.5"><input type="checkbox" checked={level} onChange={e => setLevel(e.target.checked)} /> Even out the loudness</label>}
        {kind === 'gif' && on.some(p => p.end - p.start > 10) && <span className="text-amber-300">GIFs stop after 10 seconds.</span>}
        {auto ? <span className="ml-auto text-slate-400">Tick a person and their video is made by itself.</span> : <button onClick={cut} disabled={!on.length || view.state === 'cutting' || planning} className="ml-auto flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50">
          {view.state === 'cutting' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Scissors className="h-4 w-4" />} {join && on.length > 1 ? `Join ${on.length} pieces` : `Cut ${on.length} piece${on.length === 1 ? '' : 's'}`}
        </button>}
      </div>
  );

  return (
    <div className="space-y-4 text-sm text-slate-200">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="min-w-0 truncate text-base font-semibold text-white" title={view.name}>{view.name}</h2>
        <span className="text-xs text-slate-400">{clock(d, false)}{view.hasVideo ? ` · ${view.width}×${view.height}` : ' · sound'}{!view.hasAudio ? ' · no sound' : ''}</span>
        <button onClick={onClose} disabled={view.state === 'cutting'} className={`${soft} ml-auto text-xs`}><X className="h-3.5 w-3.5" /> Another file</button>
      </div>
      {view.credit && <p className="rounded-md border border-sky-900 bg-sky-950/30 px-3 py-2 text-xs text-sky-200">Credit this in your caption: {view.credit}</p>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-2">
          {view.hasVideo
            ? <video ref={media} src={cutUrl(view.id, 'preview')} playsInline preload="auto" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onClick={() => (playing ? media.current?.pause() : media.current?.play())} className="max-h-[42vh] w-full cursor-pointer rounded-lg bg-black object-contain" />
            : <audio ref={media} src={cutUrl(view.id, 'preview')} preload="auto" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />}
          <div ref={bar} role="slider" aria-label="Position in the file" aria-valuemin={0} aria-valuemax={Math.round(d)} aria-valuenow={Math.round(now)} aria-valuetext={clock(now)} tabIndex={0}
            onKeyDown={e => { const s = e.shiftKey ? 5 : 0.5; if (e.key === 'ArrowRight') { e.preventDefault(); seek(now + s); } else if (e.key === 'ArrowLeft') { e.preventDefault(); seek(now - s); } }}
            onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); stopAt.current = null; const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * d); }}
            onPointerMove={e => { if (e.buttons !== 1) return; const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * d); }}
            className="relative h-20 cursor-pointer touch-none select-none overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
            <Wave wave={view.wave} />
            {pieces.map((p, i) => (
              <div key={p.id} className={`pointer-events-none absolute inset-y-0 border-x ${p.on ? (i % 2 ? 'border-sky-300/80 bg-sky-500/25' : 'border-violet-300/80 bg-violet-500/25') : 'border-slate-600 bg-slate-950/70'}`} style={{ left: `${(p.start / d) * 100}%`, width: `${((p.end - p.start) / d) * 100}%` }}>
                {(p.end - p.start) / d > 0.03 && <span className="absolute left-1 top-0.5 text-[11px] font-semibold text-white">{i + 1}</span>}
              </div>
            ))}
            <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white" style={{ left: `${(now / d) * 100}%` }} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button onClick={() => { stopAt.current = null; if (playing) media.current?.pause(); else void media.current?.play().catch(() => null); }} className={soft}>{playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} {playing ? 'Pause' : 'Play'}</button>
            <span className="font-mono tabular-nums text-slate-300">{clock(now)} / {clock(d)}</span>
            <button onClick={splitNow} disabled={!canSplit} className={soft} title="Cut the piece at the white line in two"><Scissors className="h-3.5 w-3.5" /> Split here</button>
            <button onClick={addHere} disabled={now >= d - 0.2} className={soft} title="A new 5-second piece from the white line">+ New piece here</button>
          </div>
        </div>

        <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <h3 className="text-sm font-semibold text-white">How to cut</h3>
          <div className="grid grid-cols-2 gap-1.5">
            {METHODS.map(m => {
              const off = (m.needs === 'video' && !view.hasVideo) || (m.needs === 'audio' && !view.hasAudio);
              return <button key={m.id} disabled={off} aria-pressed={o.method === m.id} onClick={() => setO(v => ({ ...v, method: m.id }))} title={m.hint}
                className={`rounded-md px-2 py-2 text-left font-semibold disabled:opacity-40 ${o.method === m.id ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'}`}>{m.label}</button>;
            })}
          </div>
          <p className="text-slate-400">{METHODS.find(m => m.id === o.method)?.hint}</p>
          {bySignal && <>
            {slider('How many cuts', 'sensitivity', 1, 5, 1, n => SENSE[n - 1])}
            {slider('Shortest piece', 'min', 0.2, 20, 0.2, secs)}
            {slider('Longest piece', 'max', 0, 90, 1, n => (n ? `${n} s` : 'no limit'))}
          </>}
          {o.method === 'best' && <>{slider('How many', 'count', 1, 20, 1, String)}{slider('Length of each', 'length', 1, 60, 1, secs)}</>}
          {o.method === 'every' && slider('Length of each', 'every', 1, 120, 1, secs)}
          {o.method === 'parts' && slider('How many parts', 'parts', 2, 50, 1, String)}
          {o.method === 'people' && facesReady && view.faces!.people.length > 0 && <>
            {o.people.length > 1 && (
              <label className="block space-y-1"><span className="text-slate-300">Which moments</span>
                <select value={o.who} onChange={e => setO(v => ({ ...v, who: e.target.value as Options['who'] }))} className={`${field} w-full`}>
                  <option value="each">Each person’s own moments</option>
                  <option value="together">Only when they are together</option>
                  <option value="alone">Only when each is alone</option>
                </select>
              </label>
            )}
            {o.people.length === 1 && <label className="flex items-center gap-1.5"><input type="checkbox" checked={o.who === 'alone'} onChange={e => setO(v => ({ ...v, who: e.target.checked ? 'alone' : 'each' }))} /> Only when nobody else is there</label>}
            <label className="flex items-center gap-1.5" title="Keeps the shot from its first to its last frame, also while the face is turned away"><input type="checkbox" checked={o.shot} onChange={e => setO(v => ({ ...v, shot: e.target.checked }))} /> Take the whole shot</label>
            {slider('Keep going if the face is gone for', 'gap', 0, 10, 0.5, secs)}
            {slider('Shortest piece', 'min', 0.2, 20, 0.2, secs)}
          </>}
          {edited && <p className="text-amber-300">You changed the pieces by hand. Moving a setting here starts over.</p>}
        </div>
      </div>

      {o.method === 'people' && <People view={view} setView={setView} picked={o.people} onPick={people => setO(v => ({ ...v, people, who: people.length < 2 && v.who === 'together' ? 'each' : v.who }))} />}

      {!byPerson && piecesBox}
      {saveBox}
      {err && <p className="text-amber-400">{err}</p>}

      <div id="cut-results" className="scroll-mt-4 space-y-3">
        {view.state === 'cutting' && <Working text={view.step} progress={view.progress} />}
        {view.state === 'ready' && view.step && <p className="text-xs text-amber-300">{view.step}</p>}
        {auto && facesReady && !planning && !noPeople && !on.length && <p className="text-xs text-amber-300">No moments with these settings. Lower the shortest length, or choose other moments.</p>}
        {(view.state === 'ready' || join) && view.results.length > 0 && !(auto && facesReady && noPeople) && <Results view={view} refresh={refresh} onKept={onKept} reel={reel} />}
      </div>

      {byPerson && pieces.length > 0 && (
        <details className="rounded-lg border border-slate-800 p-3">
          <summary className="cursor-pointer text-xs font-semibold text-slate-300">Adjust the {pieces.length} moment{pieces.length === 1 ? '' : 's'} by hand</summary>
          <div className="mt-3">{piecesBox}</div>
        </details>
      )}
    </div>
  );
}

/** Who is in the video: look for them, pick, name and merge. */
function People({ view, setView, picked, onPick }: { view: CutView; setView: (v: CutView) => void; picked: string[]; onPick: (ids: string[]) => void }) {
  const [err, setErr] = useState<string | null>(null);
  const f = view.faces;
  const find = async () => { setErr(null); onPick([]); try { setView(await call<CutView>(`/library/cut/${view.id}/people`, { method: 'POST' })); } catch (e) { setErr(errorText(e)); } };
  const edit = async (body: unknown) => { setErr(null); try { setView(await call<CutView>(`/library/cut/${view.id}/people`, { method: 'PATCH', body })); } catch (e) { setErr(errorText(e)); } };
  const merge = async () => {
    const list = f!.people.filter(p => picked.includes(p.id));
    const keep = list.find(p => !/^Person \d+$/.test(p.name)) || list[0];
    await edit({ merge: picked });
    onPick([keep.id]);
  };
  if (f?.state === 'running') return <Working text={f.step} progress={f.progress} note="This happens on your computer. No picture is sent anywhere." />;
  if (f?.state !== 'ready') {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <button onClick={find} className="flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-500"><UserSearch className="h-4 w-4" /> Find the people</button>
        <span className="text-xs text-slate-400">Looks through the video for faces and groups them. It runs on your computer; no picture is sent anywhere.</span>
        {(err || f?.error) && <p className="w-full text-xs text-amber-400">{err || f?.error}</p>}
      </div>
    );
  }
  const toggle = (id: string) => onPick(picked.includes(id) ? picked.filter(x => x !== id) : [...picked, id]);
  return (
    <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <h3 className="text-sm font-semibold text-white">{f.people.length ? `${f.people.length} ${f.people.length === 1 ? 'person' : 'people'} found` : 'No clear faces found'}</h3>
        <span className="text-slate-400">{f.people.length ? 'Tick a face to get that person’s video. Click a name to change it.' : 'Faces that are tiny, hidden or drawn can’t be recognised.'}</span>
        {picked.length > 1 && <button onClick={merge} className="rounded-md bg-slate-800 px-2.5 py-1 font-semibold hover:bg-slate-700" title="The same person was found twice? Put them together.">These {picked.length} are the same person</button>}
        {picked.length > 0 && <button onClick={() => onPick([])} className="text-slate-300 underline-offset-2 hover:underline">Clear</button>}
        <button onClick={find} className="ml-auto text-slate-400 underline-offset-2 hover:underline">Look again</button>
      </div>
      {err && <p className="text-xs text-amber-400">{err}</p>}
      <div className="flex max-h-72 flex-wrap gap-2 overflow-y-auto">
        {f.people.map(p => <PersonCard key={p.id} p={p} src={cutUrl(view.id, `face/${p.id}?s=${p.secs}`)} on={picked.includes(p.id)} onToggle={() => toggle(p.id)} onName={name => edit({ rename: { id: p.id, name } })} />)}
      </div>
    </div>
  );
}

function PersonCard({ p, src, on, onToggle, onName }: { p: CutPerson; src: string; on: boolean; onToggle: () => void; onName: (n: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  const done = () => { if (text !== null && text.trim() && text.trim() !== p.name) onName(text.trim()); setText(null); };
  return (
    <div className={`w-28 rounded-lg border p-1.5 text-xs ${on ? 'border-sky-400 bg-sky-950/50' : 'border-slate-800 bg-slate-950/60'}`}>
      <button onClick={onToggle} aria-pressed={on} aria-label={`Pick ${p.name}`} className="relative block w-full overflow-hidden rounded-md bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" className="aspect-square w-full object-cover" />
        {on && <span className="absolute right-1 top-1 rounded-full bg-sky-500 p-0.5 text-white"><Check className="h-3.5 w-3.5" /></span>}
      </button>
      <input value={text ?? p.name} onChange={e => setText(e.target.value)} onFocus={e => e.target.select()} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setText(null); }} maxLength={40} aria-label={`Name of ${p.name}`}
        className="mt-1 w-full truncate rounded border border-transparent bg-transparent px-1 py-0.5 text-center font-semibold text-white hover:border-slate-700 focus:border-slate-600 focus:bg-slate-950" />
      <div className="text-center text-slate-400">{clock(p.secs, p.secs < 60)} · {p.moments}×</div>
    </div>
  );
}

/** A time you can type ("75.4" or "1:15.4") or step with the arrows; applied on Enter / leaving the box. */
function Time({ value, min, max, label, onChange }: { value: number; min: number; max: number; label: string; onChange: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const put = (v: number) => onChange(Math.round(Math.min(max, Math.max(min, v)) * 1000) / 1000);
  const done = () => {
    if (text === null) return;
    const p = text.split(':').map(Number);
    if (text.trim() && p.every(Number.isFinite)) put(p.reduce((a, x) => a * 60 + x, 0));
    setText(null);
  };
  return <input value={text ?? clock(value)} aria-label={label} title="Type a time, or use the up and down arrows" onChange={e => setText(e.target.value)} onBlur={done}
    onKeyDown={e => { if (e.key === 'Enter') done(); if (e.key === 'ArrowUp') { e.preventDefault(); put(value + 0.1); } if (e.key === 'ArrowDown') { e.preventDefault(); put(value - 0.1); } }}
    className="w-16 rounded border border-slate-700 bg-slate-950 px-1 py-0.5 text-center font-mono tabular-nums text-slate-100" />;
}

const Wave = React.memo(function Wave({ wave }: { wave: number[] }) {
  const path = useMemo(() => {
    if (!wave.length) return '';
    const top = Math.max(-30, ...wave);
    return wave.map((db, i) => { const h = Math.max(0.5, Math.min(1, (db - top + 45) / 45) * 46); return `M${i + 0.5} ${50 - h}V${50 + h}`; }).join('');
  }, [wave]);
  return <svg viewBox={`0 0 ${Math.max(1, wave.length)} 100`} preserveAspectRatio="none" aria-hidden className="absolute inset-0 h-full w-full"><path d={path} stroke="#64748b" strokeWidth="0.8" /></svg>;
});

function Results({ view, refresh, onKept, reel }: { view: CutView; refresh: () => Promise<CutView>; onKept: () => void; reel?: ToReel }) {
  // new files start ticked
  const [off, setOff] = useState<Set<string>>(() => new Set());
  const keyOf = (r: CutResult) => r.faces?.join() || r.name;
  const picked = (r: CutResult) => !off.has(keyOf(r));
  const toggle = (r: CutResult) => setOff(s => { const n = new Set(s); if (!n.delete(keyOf(r))) n.add(keyOf(r)); return n; });
  const [pack, setPack] = useState<PhonePack | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const names = view.results.filter(picked).map(r => r.name);
  const clips = view.results.filter(r => picked(r) && r.kind === 'video').map(r => `cut:${view.id}/${r.name}`);
  const act = async (what: string, f: () => Promise<void>) => { setBusy(what); setNote(null); try { await f(); } catch (e) { setNote({ ok: false, text: errorText(e) }); } finally { setBusy(null); } };
  const phone = (list: string[]) => act('phone', async () => setPack(await call<PhonePack>(`/library/cut/${view.id}/phone`, { body: { names: list } })));
  const keep = () => act('keep', async () => {
    const r = await call<{ added: number; group?: string }>(`/library/cut/${view.id}/keep`, { body: { names } });
    await refresh();
    onKept();
    setNote({ ok: true, text: r.added ? `${r.added} added to your library, in the group “${r.group}”.` : 'These are already in your library.' });
  });
  const zip = () => act('zip', () => downloadPost(`/library/cut/${view.id}/zip`, { names }, 'pieces.zip'));
  const icon = (k: string, I: typeof Download) => (busy === k ? <Loader2 className="h-4 w-4 animate-spin" /> : <I className="h-4 w-4" />);
  const total = view.results.reduce((a, r) => a + r.size, 0);
  /** your own cover picture for these pieces: the faces and a frame of each ticked video */
  const shots = view.results.filter(r => picked(r) && r.kind === 'video').slice(0, 5);
  const ownCover: PersonalCtx = {
    key: `cut:${view.id}`, section: 'library', title: 'Best moments', titles: [...new Set(shots.map(r => r.group || '').filter(Boolean))], images: [],
    grab: async () => (await Promise.all(shots.map(r => videoFrames(cutUrl(view.id, `out/${encodeURIComponent(r.name)}`), [0.4])))).flat(),
  };
  return (
    <div className="space-y-3 rounded-xl border border-emerald-800/60 bg-emerald-950/20 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-white">{view.results.length} file{view.results.length === 1 ? '' : 's'} ready</h3>
        <span className="text-xs text-slate-400">{fileSize(total)} · {names.length} ticked</span>
        <button onClick={() => setOff(names.length === view.results.length ? new Set(view.results.map(keyOf)) : new Set())} className="text-xs text-slate-300 underline-offset-2 hover:underline">{names.length === view.results.length ? 'Untick all' : 'Tick all'}</button>
        <div className="ml-auto flex flex-wrap gap-2 text-sm font-semibold">
          {reel && clips.length > 0 && <button onClick={() => act('reel', () => reel.run(clips))} disabled={!!busy} className="flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-white hover:bg-sky-500 disabled:opacity-50">{icon('reel', Clapperboard)} {reel.label}</button>}
          <button onClick={() => phone(names)} disabled={!names.length || !!busy} className="flex items-center gap-1.5 rounded-lg bg-pink-600 px-3 py-2 text-white hover:bg-pink-500 disabled:opacity-50">{icon('phone', Smartphone)} Scan to phone</button>
          <button onClick={keep} disabled={!names.length || !!busy} className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-white hover:bg-emerald-600 disabled:opacity-50">{icon('keep', FolderPlus)} Add to library</button>
          <button onClick={zip} disabled={!names.length || !!busy} className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 hover:bg-slate-700 disabled:opacity-50">{icon('zip', Download)} Download</button>
        </div>
      </div>
      {shots.length > 0 && <PersonalCover ctx={ownCover} compact />}
      {note && <p role="status" className={`text-sm ${note.ok ? 'text-emerald-300' : 'text-amber-300'}`}>{note.text}</p>}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {view.results.map(r => {
          const src = cutUrl(view.id, `out/${encodeURIComponent(r.name)}?v=${r.sig || r.size}`);
          const on = picked(r);
          return (
            <div key={keyOf(r) + r.name} className={`space-y-1.5 rounded-lg border p-2 text-xs ${on ? 'border-emerald-500/80 bg-slate-950/70' : 'border-slate-800 bg-slate-950/50'}`}>
              <button onClick={() => toggle(r)} role="checkbox" aria-checked={on} aria-label={`Select ${r.label}`} className="flex w-full items-center gap-2 rounded-md text-left">
                {r.faces && <span className="flex shrink-0 -space-x-4">{r.faces.slice(0, 3).map(f => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={f} src={cutUrl(view.id, `face/${f}`)} alt="" className={`h-14 w-14 rounded-full border-2 object-cover ${on ? 'border-emerald-400' : 'border-slate-700'}`} />
                ))}</span>}
                <span className={`min-w-0 flex-1 truncate ${r.faces ? 'text-sm font-semibold text-white' : ''}`} title={r.label}>{r.sig && r.group ? r.group : r.label}</span>
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${on ? 'border-emerald-400 bg-emerald-500 text-white' : 'border-slate-500'}`}>{on && <Check className="h-4 w-4" />}</span>
              </button>
              {r.kind === 'video' ? <video src={src} controls playsInline preload="metadata" className="aspect-video w-full rounded bg-black object-contain" />
                // eslint-disable-next-line @next/next/no-img-element
                : r.kind === 'gif' ? <img src={src} alt={r.label} loading="lazy" className="aspect-video w-full rounded bg-black object-contain" />
                  : <audio src={src} controls preload="none" className="h-9 w-full" />}
              <div className="flex items-center gap-2 text-slate-400">
                <span>{r.secs.toFixed(1)} s · {fileSize(r.size)}</span>
                {r.saved && <span className="text-emerald-300">In library ✓</span>}
                <button onClick={() => phone([r.name])} disabled={!!busy} aria-label={`Scan ${r.label} to phone`} title="Scan to phone" className="ml-auto text-pink-300 hover:text-white"><Smartphone className="h-4 w-4" /></button>
                <button onClick={() => downloadUrl(`/library/cut/${view.id}/out/${encodeURIComponent(r.name)}?dl=1`)} aria-label={`Download ${r.label}`} title="Download" className="hover:text-white"><Download className="h-4 w-4" /></button>
              </div>
            </div>
          );
        })}
      </div>
      {pack && <ScanDialog pack={pack} onClose={() => setPack(null)} />}
    </div>
  );
}
