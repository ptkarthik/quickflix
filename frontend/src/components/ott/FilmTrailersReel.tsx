'use client';
import React, { useRef, useState } from 'react';
import { Link2, Loader2, Play, RefreshCw, Scissors, Upload, Wand2, X } from 'lucide-react';
import { API_BASE, apiFetch } from '@/lib/api';
import { uploadLabel, uploadWithProgress } from '@/lib/upload';
import { TrailerClipEditor, type Clip } from './TrailerClipEditor';
import type { TrailerTitle } from './YouTubeMarker';
import type { ImageResults } from '@/lib/postDomain';

/** where "Find pictures" searches: one entry per title of the post (TMDB / official trailers / web — same as the post's photo picker) */
export type PictureSource = { label: string; load: (q?: string) => Promise<ImageResults> };

/** A trailer you added for one film of the post (files and links stay saved; film pictures a few hours). */
export interface FilmTrailer { id: string; name: string; duration: number; clips: Clip[]; /** you cut these moments yourself: “Edit it for me” uses them first */ own?: boolean; src: TrailerSrc; /** the trailer has its own sound (film pictures don't) */ hasAudio?: boolean; /** its black bars (letterbox): the picture inside them, and the trailer's size */ bars?: { w: number; h: number; x: number; y: number; srcW: number; srcH: number } | null }
/** where a film's visuals come from: your trailer file, a link, or official stills of the film (fetched from TMDB by its title) */
export type TrailerSrc = { file?: File; url?: string; stills?: string; /** the film it's saved under */ film?: string };
export type FilmTrailers = Record<string, FilmTrailer>;
export type CutSettings = { count: number; length: number; style: string };

const PICK = [
  { id: 'balanced', label: 'Best moments' },
  { id: 'action', label: 'Action / fast cuts' },
  { id: 'story', label: 'Story / calmer shots' },
];
const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/** Upload (or fetch from a link) one film's trailer → its best shots. */
export async function addFilmTrailer(src: TrailerSrc, cut: CutSettings, onStatus?: (s: string) => void): Promise<FilmTrailer> {
  if (src.stills) {
    onStatus?.('Getting the film’s stills and making moving shots…');
    const r = await apiFetch('/reels/film-trailers/stills', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: src.stills, ...cut }) }, 0);
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((b as { message?: string }).message || `Failed (${r.status})`);
    return { ...(b as { id: string; name: string; duration: number; clips: Clip[] }), src };
  }
  const fd = new FormData();
  if (src.file) fd.append('video', src.file, src.file.name);
  if (src.url) fd.append('url', src.url);
  fd.append('options', JSON.stringify({ ...cut, film: src.film }));
  const r = await uploadWithProgress('/reels/film-trailers', fd, (f, l, t) => onStatus?.(f >= 1 ? 'Finding the best shots…' : uploadLabel(f, l, t)));
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((b as { message?: string }).message || `Failed (${r.status})`);
  const j = b as { id: string; name: string; duration: number; clips: Clip[] };
  return { ...j, src };
}

/**
 * Trailer shots for every film of the post: your trailer file, a Drive / Dropbox / press-kit link (never YouTube) or
 * the film's official stills as moving shots. The best shots are picked automatically — or pick the moments yourself
 * (✂, with the official trailer's YouTube player to find them).
 */
export function FilmShots({ films, value, onChange, cut, onCut, trailerTitles = [] }: {
  films: Array<{ label: string; slide: number }>;
  value: FilmTrailers;
  onChange: (v: FilmTrailers | ((v: FilmTrailers) => FilmTrailers)) => void;
  cut: CutSettings;
  onCut: (c: CutSettings) => void;
  /** titles whose official trailer can be watched (YouTube player) to mark moments */
  trailerTitles?: TrailerTitle[];
}) {
  const [links, setLinks] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState<Record<string, string>>({});
  const [rowErr, setRowErr] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ id: string; at: number; end: number } | null>(null);
  /** the film whose moments you're picking yourself */
  const [editing, setEditing] = useState<string | null>(null);
  /** a trailer file opened in the moment picker for a film whose shots came from stills / a link */
  const [opened, setOpened] = useState<File | null>(null);
  const player = useRef<HTMLVideoElement>(null);

  const load = async (label: string, src: TrailerSrc) => {
    setRowErr(e => ({ ...e, [label]: '' }));
    setLoading(l => ({ ...l, [label]: src.stills ? 'Getting the film’s stills…' : src.file ? `Uploading ${(src.file.size / 1e6).toFixed(0)} MB and finding the best shots…` : 'Downloading from the link and finding the best shots…' }));
    try {
      const t = await addFilmTrailer({ ...src, film: label }, cut, msg => setLoading(l => ({ ...l, [label]: msg })));
      onChange(v => ({ ...v, [label]: t }));
    } catch (e) {
      setRowErr(x => ({ ...x, [label]: (e as Error).message === 'Failed to fetch' ? 'The app isn’t running. Open start.bat, wait until it says it’s running, then try again.' : (e as Error).message }));
    } finally {
      setLoading(l => { const n = { ...l }; delete n[label]; return n; });
      setOpened(null);
    }
  };

  /** settings changed → pick the shots again for every trailer (instant: each was read once already) */
  const recutAll = async (o: CutSettings) => {
    onCut(o);
    for (const [label, t] of Object.entries(value)) {
      const r = await apiFetch(`/reels/film-trailers/${t.id}/recut`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) }, 0).catch(() => null);
      if (r?.ok) { const j = await r.json(); onChange(v => (v[label] ? { ...v, [label]: { ...v[label], clips: j.clips, own: undefined } } : v)); }
    }
  };
  const loaded = films.filter(f => value[f.label]?.clips.length);
  const playShot = (id: string, c: Clip) => {
    setPreview({ id, at: c.start, end: c.end });
    setTimeout(() => { const v = player.current; if (v) { v.currentTime = c.start; v.play().catch(() => null); } }, 50);
  };
  const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => { films.filter(f => !value[f.label] && !loading[f.label]).reduce((p, f) => p.then(() => load(f.label, { stills: f.label })), Promise.resolve()); }}
          disabled={films.every(f => value[f.label] || loading[f.label])}
          className="flex items-center gap-1.5 rounded-md bg-violet-600 px-3 py-1.5 font-semibold text-white hover:bg-violet-700 disabled:opacity-40">
          <Wand2 className="w-3.5 h-3.5" /> Auto visuals for every film
        </button>
        <span className="text-[11px] text-slate-400">no trailer needed — official stills (TMDB) become moving shots. Or per film: a trailer file, a Drive · Dropbox · press-kit link (YouTube links can’t be downloaded), or pick the moments yourself.</span>
      </div>
      <div className="space-y-1.5">
        {films.map((f, i) => {
          const t = value[f.label];
          const ownFile = opened || t?.src.file || null;
          return (
            <div key={f.label} className="rounded-md border border-slate-700 bg-slate-950/60 p-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-5 text-center font-bold text-slate-500">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-semibold text-slate-100">{f.label}</span>
                {t ? (
                  <>
                    <span className="truncate text-[11px] text-slate-400">{t.name} · {fmt(t.duration)}</span>
                    <button onClick={() => { setOpened(null); setEditing(e => (e === f.label ? null : f.label)); }} title="Pick the moments yourself"
                      className={`flex items-center gap-1 rounded px-2 py-0.5 text-[11px] ${editing === f.label ? 'bg-pink-600 text-white' : 'bg-slate-800 hover:bg-slate-700'}`}><Scissors className="w-3 h-3" /> Pick moments</button>
                    <button onClick={() => onChange(v => { const n = { ...v }; delete n[f.label]; return n; })} title="Remove this trailer" className="text-slate-500 hover:text-white"><X className="w-3.5 h-3.5" /></button>
                  </>
                ) : loading[f.label] ? (
                  <span className="flex items-center gap-1 text-[11px] text-slate-400"><Loader2 className="w-3.5 h-3.5 animate-spin" /> {loading[f.label]}</span>
                ) : (
                  <>
                    <button onClick={() => load(f.label, { stills: f.label })} title="No trailer needed: official stills of the film, turned into moving shots" className="flex items-center gap-1 rounded bg-violet-700 px-2 py-1 font-semibold text-white hover:bg-violet-600"><Wand2 className="w-3 h-3" /> Auto visuals</button>
                    <label className="flex cursor-pointer items-center gap-1 rounded bg-slate-800 px-2 py-1 hover:bg-slate-700">
                      <Upload className="w-3 h-3" /> Trailer file
                      <input type="file" accept="video/*" className="hidden" onChange={e => { const file = e.target.files?.[0]; if (file) load(f.label, { file }); e.target.value = ''; }} />
                    </label>
                    <input value={links[f.label] || ''} onChange={e => setLinks(l => ({ ...l, [f.label]: e.target.value }))} placeholder="or paste a Drive / Dropbox link" className={`${sel} w-52`} />
                    <button disabled={!links[f.label]?.trim()} onClick={() => load(f.label, { url: links[f.label].trim() })} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 hover:bg-slate-700 disabled:opacity-40"><Link2 className="w-3 h-3" /> Load</button>
                    <button onClick={() => { setOpened(null); setEditing(f.label); }} title="Open a trailer and pick the moments yourself" className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 hover:bg-slate-700"><Scissors className="w-3 h-3" /> Pick moments myself</button>
                  </>
                )}
              </div>
              {rowErr[f.label] && <p className="mt-1 text-[11px] text-amber-400">{rowErr[f.label]}</p>}
              {t && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1 pl-7">
                  {t.clips.map((c, k) => (
                    <span key={k} className="flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px]">
                      <button onClick={() => playShot(t.id, c)} className="text-slate-300 hover:text-white" title="Watch this shot"><Play className="w-3 h-3" /></button>
                      {fmt(c.start)}–{fmt(c.end)}
                      <button onClick={() => onChange(v => ({ ...v, [f.label]: { ...v[f.label], clips: v[f.label].clips.filter((_, j) => j !== k) } }))} className="text-slate-500 hover:text-white" title="Drop this shot">×</button>
                    </span>
                  ))}
                  {!t.clips.length && <span className="text-[10px] text-amber-300">no shots — press Re-pick or Pick moments</span>}
                </div>
              )}
              {editing === f.label && (
                <div className="mt-2 space-y-1 rounded-md border border-pink-900/60 bg-slate-900 p-2">
                  {t && !ownFile ? (
                    <p className="text-[11px] text-slate-400">
                      These shots come from {t.src.stills ? 'the film’s stills' : 'a link'} — drop shots above, or open the trailer file to pick exact moments:
                      <label className="ml-2 inline-flex cursor-pointer items-center gap-1 rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700">
                        <Upload className="w-3 h-3" /> Open trailer file
                        <input type="file" accept="video/*" className="hidden" onChange={e => { const file = e.target.files?.[0]; if (file) load(f.label, { file }); e.target.value = ''; }} />
                      </label>
                    </p>
                  ) : (
                    <>
                      <TrailerClipEditor file={ownFile}
                        onFile={file => { if (file) { setOpened(file); load(f.label, { file }); } }}
                        clips={t?.clips || []}
                        onClips={c => onChange(v => (v[f.label] ? { ...v, [f.label]: { ...v[f.label], clips: c, own: c.length > 0 || undefined } } : v))}
                        titles={trailerTitles.length ? trailerTitles : undefined} />
                      {!t && <p className="text-[11px] text-slate-500">{loading[f.label] ? 'Adding the trailer for this film…' : 'Open the trailer (file or link) — it’s added for this film; then mark its moments.'}</p>}
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {preview && (
        <div className="flex items-start gap-2">
          <video ref={player} src={`${API_BASE}/reels/film-trailers/${preview.id}/file`} controls playsInline className="max-h-48 rounded-md border border-slate-800 bg-black"
            onTimeUpdate={e => { if (e.currentTarget.currentTime >= preview.end) e.currentTarget.pause(); }} />
          <button onClick={() => setPreview(null)} className="text-slate-500 hover:text-white"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-1.5">Shots per film
          <select value={cut.count} onChange={e => recutAll({ ...cut, count: Number(e.target.value) })} className={sel}>{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => <option key={n} value={n}>{n}</option>)}</select>
        </label>
        <label className="flex items-center gap-1.5">each
          <select value={cut.length} onChange={e => recutAll({ ...cut, length: Number(e.target.value) })} className={sel}>{[1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10].map(n => <option key={n} value={n}>{n} s</option>)}</select>
        </label>
        <label className="flex items-center gap-1.5">Pick
          <select value={cut.style} onChange={e => recutAll({ ...cut, style: e.target.value })} className={sel}>{PICK.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
        </label>
        <button onClick={() => recutAll(cut)} disabled={!loaded.length} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 hover:bg-slate-700 disabled:opacity-40"><RefreshCw className="w-3 h-3" /> Re-pick shots</button>
        <span className="text-[11px] text-slate-500">{loaded.length}/{films.length} film(s) with shots · changing these re-picks every film’s shots</span>
      </div>
      <p className="text-[11px] text-amber-300/90">Trailers belong to the studio. Short clips used to promote the film are common, but Instagram / YouTube may still mute or claim a Reel. Credit the film and studio in the caption.</p>
    </div>
  );
}
