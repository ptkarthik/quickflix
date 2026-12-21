'use client';
/* eslint-disable @next/next/no-img-element -- thumbnails from the backend */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Globe, Layers, Loader2, Play, Plus, Scissors, Search, Smartphone, Trash2, Upload, X } from 'lucide-react';
import { CutStudio } from '@/components/library/CutStudio';
import { PhoneImport } from '@/components/library/PhoneImport';
import { type CutView, call, clock as clockText, cutUrl, errorText } from '@/lib/library';
import { itemThumb, mediaUrl, sameFilm, thumbUrl, type Clock, type MediaFrom, type MediaItem, type MediaKind, type MediaList } from '@/lib/reelTimeline';
import { uploadLabel, uploadWithProgress } from '@/lib/upload';
import { DRAG, type Dropped } from './ReelTimeline';
import { RecordMe } from './RecordMe';

type Part = { start: number; end: number };
interface FreeTrailer { id: string; site: string; title: string; license: string; page: string; secs?: number }
const CUT_ID = 'library.cut'; // the same file is open in Library → Cut a file
const TABS: Array<[MediaFrom, string]> = [['trailer', 'Trailers'], ['cut', 'My cuts'], ['library', 'Library'], ['mine', 'My videos']];
const btn = 'flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1.5 font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40';

/**
 * Everything you can put on the timeline, next to it: trailers (saved once, in every section), what you cut (also by
 * person), your Library, your own videos, the phone, the webcam. Click + or drag it onto a row.
 */
export function MediaTray({ films, clock, onAdd, open }: {
  /** the shelf to start on */
  open?: MediaFrom;
  /** the post's films, for their trailers */
  films: string[];
  clock: Clock;
  /** main = on the main track at the white line; over = on top of it */
  onAdd: (item: MediaItem, where: 'main' | 'over', parts?: Part[]) => Promise<void> | void;
}) {
  const [tab, setTab] = useState<MediaFrom>(open || (films.length ? 'trailer' : 'cut'));
  const [kind, setKind] = useState<MediaKind>('video');
  const [q, setQ] = useState('');
  const [list, setList] = useState<MediaList | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [cutting, setCutting] = useState(false);
  const [cutId, setCutId] = useState<string | null>(() => { try { return localStorage.getItem(CUT_ID); } catch { return null; } });
  const [phone, setPhone] = useState(false);
  const [record, setRecord] = useState(false);
  const [film, setFilm] = useState(films[0] || '');

  const load = useCallback(async () => {
    try {
      const b = await call<MediaList>(`/reel-media?${new URLSearchParams({ from: tab, q, film, limit: '160', ...(tab === 'library' ? { kind } : {}) })}`);
      setList(b);
      setErr(null);
      return b;
    } catch (e) { setErr(errorText(e)); return null; }
  }, [tab, q, film, kind]);
  useEffect(() => {
    let stop = false;
    let t: ReturnType<typeof setTimeout>;
    // trailers from the watched folder arrive by themselves
    const tick = async () => { const b = await load(); if (!stop && tab === 'trailer') t = setTimeout(tick, b?.importing ? 2000 : 8000); };
    t = setTimeout(tick, q ? 250 : 0);
    return () => { stop = true; clearTimeout(t); };
  }, [load, tab, q]);

  const run = async (what: string, f: () => Promise<unknown>) => { setBusy(what); setErr(null); try { await f(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); } };
  const add = (item: MediaItem, where: 'main' | 'over', parts?: Part[]) => run(item.ref, async () => { await onAdd(item, where, parts); });
  const upload = (path: string, f: File, extra: Record<string, string>) => run('upload', async () => {
    const fd = new FormData();
    fd.append('video', f, f.name);
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const r = await uploadWithProgress(path, fd, (p, l, t) => setBusy(p >= 1 ? 'Finding the best shots…' : uploadLabel(p, l, t)));
    if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { message?: string }).message || `Failed (${r.status})`);
    await load();
  });
  const keepCut = useCallback((id: string | null) => { setCutId(id); try { if (id) localStorage.setItem(CUT_ID, id); else localStorage.removeItem(CUT_ID); } catch { /* private window */ } }, []);
  const cutIt = (body: { ref?: string; phone?: string }) => run('Opening it in the cutter…', async () => { const v = await call<CutView>('/library/cut', { body }); keepCut(v.id); setCutting(true); });

  const items = list?.items || [];
  const groups = [...new Set(items.map(i => i.group))];
  const working = busy && !items.some(i => i.ref === busy) ? (busy === 'upload' ? 'Uploading…' : busy) : list?.importing;

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <div role="tablist" className="flex overflow-hidden rounded-md border border-slate-700">
          {TABS.map(([id, l]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => { setTab(id); setList(null); }} className={`px-3 py-1.5 font-semibold ${tab === id ? 'bg-sky-600 text-white' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'}`}>{l}</button>)}
        </div>
        <label className="flex min-w-32 flex-1 items-center gap-1.5 rounded-md border border-slate-700 bg-slate-950 px-2"><Search className="h-3.5 w-3.5 text-slate-500" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search" aria-label="Search the clips" className="w-full bg-transparent py-1.5 outline-none" /></label>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {tab === 'trailer' && <>
          {films.length > 1 && <select value={film} onChange={e => setFilm(e.target.value)} aria-label="Film" className="max-w-40 rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5">{films.map(f => <option key={f}>{f}</option>)}</select>}
          <label className={`${btn} cursor-pointer`}><Upload className="h-3.5 w-3.5" /> Add trailer<input type="file" accept="video/*,.mkv" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload('/reels/film-trailers', f, { options: JSON.stringify({ count: 6, length: 2.5, film }) }); }} /></label>
          <LinkBox busy={!!busy} onAdd={url => run('Getting it from the link…', async () => {
            const fd = new FormData(); fd.append('url', url); fd.append('options', JSON.stringify({ count: 6, length: 2.5, film }));
            const r = await uploadWithProgress('/reels/film-trailers', fd);
            if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { message?: string }).message || `Failed (${r.status})`);
            await load();
          })} />
        </>}
        {tab === 'library' && (['video', 'gif', 'sound'] as const).map(k => <button key={k} aria-pressed={kind === k} onClick={() => { setKind(k); setList(null); }} className={`rounded-md px-2.5 py-1.5 font-semibold ${kind === k ? 'bg-slate-200 text-slate-900' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{k === 'video' ? 'Videos' : k === 'gif' ? 'GIFs' : 'Sounds'}</button>)}
        {tab === 'cut' && <button onClick={() => setCutting(true)} className={btn}><Scissors className="h-3.5 w-3.5" /> {cutId ? 'Continue cutting' : 'Cut a file'}</button>}
        {tab === 'mine' && <>
          <label className={`${btn} cursor-pointer`}><Upload className="h-3.5 w-3.5" /> Add video<input type="file" accept="video/*,.mkv" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload('/reel-media/mine', f, {}); }} /></label>
          <button onClick={() => setRecord(true)} className={btn}><Camera className="h-3.5 w-3.5 text-rose-400" /> Record me</button>
        </>}
        {(tab === 'mine' || tab === 'cut') && <button onClick={() => setPhone(true)} className={btn}><Smartphone className="h-3.5 w-3.5 text-pink-400" /> From phone</button>}
      </div>

      {record && <RecordMe clock={clock} onClose={() => setRecord(false)} onDone={async (item, at) => { setRecord(false); await load(); if (at !== null) { clock.seek(at); await onAdd(item, 'over'); } }} />}
      {working && <p role="status" className="flex items-center gap-1.5 text-sky-300"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {working}</p>}
      {err && <p className="text-amber-400">{err}</p>}
      {!list && !err && <p className="text-slate-500">Loading…</p>}

      {list && !items.length && (
        <p className="rounded-lg border border-dashed border-slate-700 p-4 text-slate-400">
          {q ? 'Nothing with that name.' : tab === 'trailer' ? <>No trailers saved yet. Add a file or a Drive / Dropbox link once, and it stays here for every section. Any trailer you save in <b className="text-slate-200">{list.folder}</b> is added by itself.</>
            : tab === 'cut' ? 'Nothing cut in the last 48 hours. Cut a file here, or in Library, and the pieces show up (also by person).'
              : tab === 'mine' ? 'Record yourself, or add a video from this computer or your phone.' : 'Nothing here yet.'}
        </p>
      )}

      {tab === 'trailer'
        ? items.map(x => <Trailer key={x.ref} x={x} mine={films.some(f => sameFilm(f, x.film))} busy={busy === x.ref} onAdd={(w, p) => add(x, w, p)} onCut={() => cutIt({ ref: x.ref })} reload={load} fail={setErr} />)
        : groups.map(g => (
          <section key={g} className="space-y-1.5">
            {groups.length > 1 && <h4 className="truncate font-semibold text-slate-400">{g}</h4>}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(128px,1fr))] gap-2">
              {items.filter(i => i.group === g).map(x => <Card key={x.ref} x={x} busy={busy === x.ref} onAdd={w => add(x, w)} onCut={x.kind === 'video' && x.from !== 'cut' ? () => cutIt({ ref: x.ref }) : undefined}
                onDelete={x.from === 'mine' ? () => { if (window.confirm(`Delete “${x.name}”? Reels you already made keep it.`)) void run(x.ref, async () => { await call(`/reel-media/saved/${x.ref.slice(4)}`, { method: 'DELETE' }); await load(); }); } : undefined} />)}
            </div>
          </section>
        ))}
      {list && list.total > items.length && <p className="text-slate-500">Showing {items.length} of {list.total}. Search to find the others.</p>}
      {tab === 'trailer' && film && <FreeTrailers key={film} film={film} onAdded={load} />}
      {tab === 'trailer' && !!items.length && <p className="text-slate-500">Trailers saved in {list?.folder} are added by themselves. Trailers belong to the studio: Instagram or YouTube can still mute or flag a Reel that uses one.</p>}

      {cutting && (
        <div role="dialog" aria-label="Cut a file" className="fixed inset-0 z-[95] flex flex-col bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-800 px-5 py-3 text-sm"><Scissors className="h-4 w-4 text-sky-400" /><b className="text-white">Cut a file</b><span className="text-slate-400">The pieces appear under My cuts.</span>
            <button onClick={() => { setCutting(false); setTab('cut'); void load(); }} className="ml-auto rounded-lg bg-pink-600 px-4 py-1.5 font-semibold text-white hover:bg-pink-500">Back to the timeline</button></div>
          <div className="min-h-0 flex-1 overflow-y-auto p-5"><div className="mx-auto max-w-6xl"><CutStudio id={cutId} onId={keepCut} onKept={() => undefined} onPhone={() => setPhone(true)}
            reel={{ label: 'Put on the timeline', run: async refs => { const got: MediaItem[] = []; for (const ref of refs) got.push(await call<MediaItem>('/reel-media/use', { body: { ref } })); setCutting(false); setTab('cut'); void load(); for (const x of got.reverse()) { await onAdd({ ...x, from: 'cut', ref: x.ref }, 'main'); await new Promise(r => setTimeout(r, 60)); } } }} /></div></div>
        </div>
      )}
      {phone && <div className="relative z-[96]"><PhoneImport onClose={() => { setPhone(false); void load(); }} onAdded={() => { void load(); }} onCut={name => { setPhone(false); void cutIt({ phone: name }); }}
        use={{ label: 'Use in this Reel', run: async name => { const item = await call<MediaItem>('/reel-media/use', { body: { ref: `phone:${name}` } }); setPhone(false); setTab('mine'); setList(null); await onAdd(item, 'over'); } }} /></div>}
    </div>
  );
}

function LinkBox({ busy, onAdd }: { busy: boolean; onAdd: (url: string) => void }) {
  const [url, setUrl] = useState('');
  return (
    <form onSubmit={e => { e.preventDefault(); if (url.trim()) { onAdd(url.trim()); setUrl(''); } }} className="flex min-w-44 flex-1 gap-1">
      <input value={url} onChange={e => setUrl(e.target.value)} placeholder="or a Drive / Dropbox / press link" aria-label="Link to a trailer file" className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5" />
      <button disabled={busy || !url.trim()} className={btn}>Get</button>
    </form>
  );
}

const dragIt = (e: React.DragEvent, d: Dropped) => { e.dataTransfer.setData(DRAG, JSON.stringify(d)); e.dataTransfer.effectAllowed = 'copy'; };

/** A small picture that plays when you click it. */
function Peek({ x, part, label }: { x: MediaItem; part?: Part; label?: string }) {
  const [on, setOn] = useState(false);
  const ref = useRef<HTMLVideoElement>(null);
  if (on && x.kind === 'sound') return <audio src={mediaUrl(x.ref)} autoPlay controls onEnded={() => setOn(false)} className="h-9 w-full" />;
  if (on && x.kind === 'video') return <video ref={ref} src={mediaUrl(x.ref)} autoPlay playsInline onClick={() => setOn(false)} onLoadedMetadata={e => { e.currentTarget.currentTime = part?.start || 0; }} onEnded={() => setOn(false)}
    onTimeUpdate={e => { if (part && e.currentTarget.currentTime >= part.end) setOn(false); }} className="aspect-video w-full cursor-pointer rounded bg-black object-contain" />;
  return (
    <button onClick={() => setOn(true)} aria-label={`Play ${label || x.name}`} className={`group relative block w-full overflow-hidden rounded bg-black ${x.kind === 'sound' ? 'h-9' : 'aspect-video'}`}>
      {x.kind !== 'sound' && <img src={part ? thumbUrl(x.ref, part.start + Math.min(0.5, (part.end - part.start) / 2)) : itemThumb(x)} alt="" loading="lazy" draggable={false} className="h-full w-full object-contain" />}
      {x.kind !== 'gif' && <Play className="absolute inset-0 m-auto h-5 w-5 text-white opacity-70 drop-shadow group-hover:opacity-100" />}
      <span className="absolute bottom-0 right-0 rounded-tl bg-black/75 px-1 text-[10px] text-white">{(part ? part.end - part.start : x.secs) > 0 ? `${(part ? part.end - part.start : x.secs).toFixed(1)} s` : ''}</span>
    </button>
  );
}

function Card({ x, busy, onAdd, onCut, onDelete }: { x: MediaItem; busy: boolean; onAdd: (w: 'main' | 'over') => void; onCut?: () => void; onDelete?: () => void }) {
  return (
    <div draggable onDragStart={e => dragIt(e, { item: x })} className="cursor-grab space-y-1 rounded-lg border border-slate-800 bg-slate-950/60 p-1.5 hover:border-slate-600">
      <Peek x={x} />
      <div className="flex items-center gap-1">
        {x.faces?.slice(0, 2).map(f => <img key={f} src={cutUrl(x.ref.slice(4, 20), `face/${f}`)} alt="" className="h-6 w-6 shrink-0 rounded-full object-cover" />)}
        <span className="min-w-0 flex-1 truncate text-[11px] text-slate-200" title={x.name}>{x.name.startsWith(x.group) && x.name.length > x.group.length ? `Piece ${x.name.slice(x.group.length).replace(/^[\s-]+/, '')}` : x.name.replace(/ - all moments$/, '')}</span>
        {onCut && <button onClick={onCut} aria-label={`Cut ${x.name}`} title="Cut it into pieces" className="text-slate-400 hover:text-white"><Scissors className="h-3.5 w-3.5" /></button>}
        {onDelete && <button onClick={onDelete} aria-label={`Delete ${x.name}`} title="Delete" className="text-slate-400 hover:text-white"><Trash2 className="h-3.5 w-3.5" /></button>}
      </div>
      <Put busy={busy} main={x.kind === 'video'} sound={x.kind === 'sound'} onAdd={onAdd} />
    </div>
  );
}
function Put({ busy, main, sound, onAdd }: { busy: boolean; main: boolean; sound?: boolean; onAdd: (w: 'main' | 'over') => void }) {
  const b = 'flex flex-1 items-center justify-center gap-1 rounded py-1 text-[11px] font-semibold text-white disabled:opacity-50';
  return (
    <div className="flex gap-1">
      {main && <button disabled={busy} onClick={() => onAdd('main')} title="On the main track, at the white line" className={`${b} bg-sky-700 hover:bg-sky-600`}>{busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />} Main</button>}
      <button disabled={busy} onClick={() => onAdd('over')} title={sound ? 'On the Sounds row, at the white line' : 'Over the main track, at the white line'} className={`${b} ${sound ? 'bg-teal-700 hover:bg-teal-600' : 'bg-fuchsia-800 hover:bg-fuchsia-700'}`}>{sound ? <Plus className="h-3 w-3" /> : <Layers className="h-3 w-3" />} {sound ? 'Add' : 'On top'}</button>
    </div>
  );
}

/** A saved trailer with its shots: tick the ones you want, or take them all. */
function Trailer({ x, mine, busy, onAdd, onCut, reload, fail }: { x: MediaItem; mine: boolean; busy: boolean; onAdd: (w: 'main' | 'over', parts: Part[]) => void; onCut: () => void; reload: () => Promise<unknown>; fail: (s: string) => void }) {
  const [off, setOff] = useState<Set<number>>(new Set());
  const [open, setOpen] = useState(mine);
  const clips = x.clips || [];
  const key = (c: Part) => Math.round(c.start * 10);
  const picked = clips.filter(c => !off.has(key(c)));
  const id = x.ref.slice(4);
  const recut = async (o: { count: number; length: number; style: string }) => { try { await call(`/reels/film-trailers/${id}/recut`, { body: o }); setOff(new Set()); await reload(); } catch (e) { fail(errorText(e)); } };
  const [o, setO] = useState({ count: Math.min(10, Math.max(1, clips.length || 6)), length: 2.5, style: 'balanced' });
  const set = (p: Partial<typeof o>) => { const n = { ...o, ...p }; setO(n); void recut(n); };
  const sel = 'rounded border border-slate-700 bg-slate-950 px-1 py-1';
  return (
    <section className={`space-y-2 rounded-lg border p-2 ${mine ? 'border-sky-700/80 bg-sky-950/20' : 'border-slate-800 bg-slate-950/40'}`}>
      <div className="flex items-center gap-2">
        <button onClick={() => setOpen(v => !v)} aria-expanded={open} className="min-w-0 flex-1 truncate text-left font-semibold text-white" title={x.name}>{x.film || x.name}<span className="ml-2 font-normal text-slate-400">{clockText(x.secs, false)} · {clips.length} shots{x.license ? ` · ${x.license}` : ''}</span></button>
        {open && <button disabled={busy || !picked.length} onClick={() => onAdd('main', picked)} className="flex items-center gap-1 rounded-md bg-sky-600 px-2.5 py-1 font-semibold text-white hover:bg-sky-500 disabled:opacity-40">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Add {picked.length} shot{picked.length === 1 ? '' : 's'}</button>}
        <button onClick={onCut} title="Cut it your way: by person, scene, length" className="flex items-center gap-1 text-slate-300 hover:text-white"><Scissors className="h-3.5 w-3.5" /> Cut</button>
        <button onClick={async () => { if (!window.confirm(`Delete the saved trailer of “${x.film || x.name}”?`)) return; try { await call(`/reel-media/saved/${id}`, { method: 'DELETE' }); await reload(); } catch (e) { fail(errorText(e)); } }} aria-label="Delete this trailer" title="Delete" className="text-slate-400 hover:text-white"><Trash2 className="h-3.5 w-3.5" /></button>
      </div>
      {open && <>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-1.5">
          {clips.map((c, k) => {
            const on = !off.has(key(c));
            return (
              <div key={`${c.start}-${c.end}`} draggable onDragStart={e => dragIt(e, { item: x, part: c })} className={`relative cursor-grab rounded border p-1 ${on ? 'border-sky-500' : 'border-slate-800 opacity-60'}`}>
                <Peek x={x} part={c} label={`shot ${k + 1}`} />
                <label className="mt-1 flex items-center gap-1 text-[10px] text-slate-300"><input type="checkbox" checked={on} onChange={() => setOff(s => { const n = new Set(s); if (!n.delete(key(c))) n.add(key(c)); return n; })} /> {clockText(c.start)}</label>
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
          <label>Shots <select value={o.count} onChange={e => set({ count: Number(e.target.value) })} className={sel}>{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => <option key={n}>{n}</option>)}</select></label>
          <label>Each <select value={o.length} onChange={e => set({ length: Number(e.target.value) })} className={sel}>{[1, 1.5, 2, 2.5, 3, 4, 5, 8].map(n => <option key={n} value={n}>{n} s</option>)}</select></label>
          <label>Pick <select value={o.style} onChange={e => set({ style: e.target.value })} className={sel}><option value="balanced">Best moments</option><option value="action">Action</option><option value="story">Calmer</option></select></label>
        </div>
      </>}
    </section>
  );
}

/** Trailers with an open licence, looked for when asked. */
function FreeTrailers({ film, onAdded }: { film: string; onAdded: () => Promise<unknown> }) {
  const [r, setR] = useState<{ items: FreeTrailer[]; failed: string[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const year = /\((\d{4})\)/.exec(film)?.[1] || '';
  const act = async (id: string, f: () => Promise<void>) => { setBusy(id); setErr(null); try { await f(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); } };
  return (
    <div className="space-y-1.5">
      <button disabled={!!busy} onClick={() => act('find', async () => setR(await call(`/reel-media/free?${new URLSearchParams({ title: film, year })}`)))} className={btn}>{busy === 'find' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />} Find a free-to-use trailer of {film}</button>
      {r && !r.items.length && <p className="text-slate-400">{r.failed.length ? `${r.failed.join(' and ')} didn’t answer. Try again in a minute.` : 'None found. Open-licence trailers are mostly of older films.'}</p>}
      {r?.items.map(t => (
        <div key={t.id} className="flex items-center gap-2 rounded-md border border-slate-800 px-2 py-1.5">
          <span className="min-w-0 flex-1 truncate" title={t.title}>{t.title} <span className="text-slate-500">· {t.license} · {t.site}</span></span>
          <a href={t.page} target="_blank" rel="noreferrer" className="text-sky-300 hover:underline">Check it</a>
          <button disabled={!!busy} onClick={() => act(t.id, async () => { await call('/reel-media/free', { body: { title: film, year, id: t.id } }); await onAdded(); })} className={btn}>{busy === t.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Save</button>
        </div>
      ))}
      {!!r?.items.length && <p className="text-slate-500">The licence is what the person who uploaded it says. Check the page before you post.</p>}
      {err && <p className="flex items-center gap-1 text-amber-400">{err}<button onClick={() => setErr(null)} aria-label="Hide"><X className="h-3 w-3" /></button></p>}
    </div>
  );
}
