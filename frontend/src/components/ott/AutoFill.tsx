'use client';
/* eslint-disable @next/next/no-img-element -- the library's own small pictures */
import React, { useCallback, useRef, useState } from 'react';
import { Clapperboard, Loader2, Music, PenLine, Plus, Shuffle, Sparkles, Trash2, Type, Volume2, Wand2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { FUN_IDS, creditLines, type AutoKind, type AutoOption, type FilmData } from '@/lib/autoFill';
import type { FilmLines } from '@/lib/filmLines';
import { call } from '@/lib/library';
import { onThisDayApi } from '@/lib/onthisday';
import { filmRef, type ReelFilm } from '@/lib/reelHooks';
import { itemThumb, mediaUrl, type MediaItem } from '@/lib/reelTimeline';

export type AutoSection = 'text' | 'name' | 'credits' | 'fun' | 'music' | 'cover' | 'sig';
export interface AutoGot { data: Record<string, FilmData>; library: Map<string, MediaItem> }

/** What auto-fill needs: each film's cast and awards, what critics say about it, and the free emoji and sounds. Looked up once. */
export function useAutoData(films: ReelFilm[]) {
  const [got, setGot] = useState<AutoGot>({ data: {}, library: new Map() });
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const now = useRef(got);
  const running = useRef<{ key: string; facts: Promise<AutoGot>; all: Promise<AutoGot> } | null>(null);
  const key = films.map(f => `${f.title}|${f.year || ''}|${f.tmdbId || ''}`).join('·');
  const add = (p: Record<string, FilmData>, library?: Map<string, MediaItem>) => {
    const data = { ...now.current.data };
    for (const [t, d] of Object.entries(p)) data[t] = { ...data[t], ...d };
    now.current = { data, library: library || now.current.library };
    setGot(now.current);
    return now.current;
  };
  /** `facts` is ready quickly; `all` also has the critics' lines (the first time for a film that can take a minute) */
  const load = useCallback((list: ReelFilm[]) => {
    if (running.current?.key === key) return running.current;
    let missed = false;
    const facts = (async () => {
      setBusy('Looking up the cast and directors…');
      setNote(null);
      const [lib, ...f] = await Promise.all([
        now.current.library.size ? now.current.library : readLibrary(),
        ...list.map(x => (x.tmdbId ? onThisDayApi.facts({ type: 'film', kind: x.tmdbKind || 'movie', tmdbId: x.tmdbId }).catch(() => { missed = true; return undefined; }) : undefined)),
      ]);
      return add(Object.fromEntries(list.map((x, i) => [x.title, f[i] ? { facts: f[i] } : {}])), lib);
    })();
    const all = facts.then(async g => {
      setBusy('Reading what critics say about each film…');
      try {
        const r = await apiFetch('/moods/lines', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ films: list.map(x => ({ title: x.title, year: x.year, ...filmRef(x), genres: x.genres, overview: x.overview })) }) }, 0);
        if (!r.ok) throw new Error();
        const j = await r.json() as { films?: Array<FilmLines | null> };
        return add(Object.fromEntries(list.map((x, i) => [x.title, j.films?.[i] ? { lines: j.films[i]! } : {}])));
      } catch { missed = true; return g; }
    }).finally(() => {
      setBusy(null);
      // tried again on the next click
      if (missed) { running.current = null; setNote('Some film facts couldn’t be looked up just now, so there are fewer choices. Click Fill again to retry.'); }
    });
    running.current = { key, facts, all };
    return running.current;
  }, [key]);
  return { got, busy, note, load };
}
async function readLibrary(): Promise<Map<string, MediaItem>> {
  const list = await Promise.all(FUN_IDS.map(id => call<MediaItem>('/reel-media/use', { body: { ref: `lib:${id}` } }).catch(() => null)));
  return new Map(list.filter((x): x is MediaItem => !!x).map(x => [x.ref, x]));
}

const SECTIONS: Array<{ id: AutoSection; name: string; Icon: React.ElementType; kinds: AutoKind[]; hint: string }> = [
  { id: 'text', name: 'Text', Icon: Type, kinds: ['text'], hint: 'A line about each film, from what its critics say. It sits where the slide has room.' },
  { id: 'name', name: 'Name captions', Icon: Type, kinds: ['name'], hint: 'The actors and the director, on a golden plate on their film.' },
  { id: 'credits', name: 'Rolling credits', Icon: Type, kinds: [], hint: 'Every film with its director and actors, rolling over the ending. The ending stays a little longer for it.' },
  { id: 'fun', name: 'GIFs & sounds', Icon: Sparkles, kinds: ['gif', 'sound'], hint: 'An animated emoji and a sound that suit each film.' },
  { id: 'music', name: 'Music', Icon: Music, kinds: [], hint: 'One free track under the whole video, picked for these films.' },
  { id: 'cover', name: 'Cover & ending', Icon: Clapperboard, kinds: [], hint: 'The hook at the start and the last card.' },
  { id: 'sig', name: 'My signature', Icon: PenLine, kinds: [], hint: 'Your name card.' },
];

/** A checkbox that can also be half on. */
function Tick({ all, some, onChange, label, className = '' }: { all: boolean; some?: boolean; onChange: (on: boolean) => void; label: React.ReactNode; className?: string }) {
  return (
    <label className={`flex cursor-pointer items-center gap-2 ${className}`}>
      <input type="checkbox" checked={all} ref={e => { if (e) e.indeterminate = !all && !!some; }} onChange={e => onChange(e.target.checked)} className="accent-pink-500" /> {label}
    </label>
  );
}

export interface AutoFillProps {
  page: AutoSection | 'all'; onPage: (p: AutoSection | 'all') => void;
  films: ReelFilm[]; data: Record<string, FilmData>; options: AutoOption[]; busy: string | null; note: string | null;
  /** the texts of what's on the timeline, by option id */
  on: Map<string, string>;
  onFill: (s: AutoSection[]) => void; onMix: (s: AutoSection[]) => void; onClear: (s: AutoSection[]) => void;
  onToggle: (list: AutoOption[], on: boolean) => void;
  onWords: (id: string, text: string) => void; onStart: () => void; onEdit: (id: string) => void;
  onOwn: (s: AutoSection) => void;
  credits: { on: boolean; films: Set<string>; secs: number; toggle: (films: ReelFilm[], on: boolean) => void; edit: () => void };
  music: { on: boolean; id: string; list: Array<{ id: string; title: string; mood: string }>; pick: (id: string | null) => void; src: (id: string) => string };
  ends: Array<{ id: string; label: string; on: boolean; set: (on: boolean) => void }>;
  sig: { on: boolean; label: string; set: (on: boolean) => void };
}

/** One click fills the extras for every film; then each thing can be ticked, unticked or changed. */
export function AutoFill(p: AutoFillProps) {
  const { page, onPage, films, options, on } = p;
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const hear = (key: string, src: string) => {
    audio.current?.pause();
    if (playing === key) { setPlaying(null); return; }
    const a = new Audio(src);
    a.volume = 0.7;
    a.onended = () => setPlaying(null);
    audio.current = a;
    a.play().then(() => setPlaying(key), () => setPlaying(null));
  };
  React.useEffect(() => () => audio.current?.pause(), []);
  const sections = SECTIONS.filter(s => (films.length || !['text', 'name', 'credits', 'fun'].includes(s.id)) && (s.id !== 'cover' || p.ends.length));
  const shown = page === 'all' ? sections : sections.filter(s => s.id === page);
  const ids = shown.map(s => s.id);
  const has = (id: AutoSection) => (id === 'credits' ? p.credits.on : id === 'music' ? p.music.on : id === 'cover' ? p.ends.some(e => e.on) : id === 'sig' ? p.sig.on : options.some(o => SECTIONS.find(s => s.id === id)!.kinds.includes(o.kind) && on.has(o.id)));
  const pill = (a: boolean) => `rounded-md px-2.5 py-1.5 font-semibold ${a ? 'bg-slate-200 text-slate-900' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`;
  const quiet = 'flex items-center gap-1.5 rounded-md bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40';
  const name = shown.length === 1 ? shown[0].name : '';

  const chip = (o: AutoOption) => {
    const ticked = on.has(o.id);
    return (
      <div key={o.id} data-auto={o.id} className={`flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 ${ticked ? 'border-pink-600/70 bg-pink-950/30 text-white' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}>
        <label className="flex min-w-0 cursor-pointer items-center gap-1.5">
          <input type="checkbox" checked={ticked} onChange={e => p.onToggle([o], e.target.checked)} className="shrink-0 accent-pink-500" />
          {o.kind === 'gif' && o.item && <img src={itemThumb(o.item)} alt="" className="h-6 w-6 shrink-0" />}
          <span className="min-w-0">{o.label}</span>
        </label>
        {o.kind === 'sound' && o.item && <button onClick={() => hear(o.id, mediaUrl(o.item!.ref))} aria-label={`Listen: ${o.label}`} aria-pressed={playing === o.id} className={`rounded p-0.5 ${playing === o.id ? 'text-pink-400' : 'text-slate-400 hover:text-white'}`}><Volume2 className="h-3.5 w-3.5" /></button>}
        {ticked && <button onClick={() => p.onEdit(o.id)} aria-label={`Change: ${o.label}`} title="Change its look, size, place and time" className="rounded p-0.5 text-slate-400 hover:text-white"><PenLine className="h-3.5 w-3.5" /></button>}
      </div>
    );
  };

  const perFilm = (kinds: AutoKind[]) => films.map(f => {
    const mine = options.filter(o => o.film === f.title && kinds.includes(o.kind));
    const ticked = mine.filter(o => on.has(o.id));
    const firsts = kinds.flatMap(k => mine.find(o => o.kind === k) || []);
    return (
      <div key={f.title} data-auto-film={f.title} className="space-y-1.5 border-t border-slate-800 py-2 first:border-t-0">
        <Tick all={ticked.length > 0 && kinds.every(k => !mine.some(o => o.kind === k) || ticked.some(o => o.kind === k))} some={ticked.length > 0} onChange={v => p.onToggle(v ? firsts.filter(o => !ticked.some(t => t.kind === o.kind)) : ticked, v)} label={<span className="font-semibold text-white">{f.title}</span>} />
        {mine.length ? <div className="flex flex-wrap gap-1.5 pl-6">{mine.map(chip)}</div> : <p className="pl-6 text-slate-400">{p.busy || (kinds[0] === 'name' ? 'No cast is known for this film.' : 'Click Fill to see the choices.')}</p>}
        {ticked.filter(o => o.text !== undefined).map(o => (
          <textarea key={o.id} aria-label={`Words for ${f.title}`} rows={o.kind === 'name' ? 2 : 1} value={on.get(o.id)} onFocus={p.onStart} onChange={e => p.onWords(o.id, e.target.value)} className="ml-6 block w-[calc(100%-1.5rem)] resize-y rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5" />
        ))}
      </div>
    );
  });

  const body = (id: AutoSection, kinds: AutoKind[]) => {
    if (kinds.length) return perFilm(kinds);
    if (id === 'credits') return (
      <div className="space-y-1.5 py-1">
        {films.map(f => <Tick key={f.title} all={p.credits.films.has(f.title)} onChange={v => p.credits.toggle([f], v)} label={<span><span className="font-semibold text-white">{f.title}</span> <span className="text-slate-400">{creditLines(f, p.data[f.title], false).slice(1).join(' · ')}</span></span>} />)}
        {p.credits.on && <p className="flex flex-wrap items-center gap-2 text-slate-400">They roll for {p.credits.secs} s over the ending. <button onClick={p.credits.edit} className={quiet}><PenLine className="h-3.5 w-3.5" /> Change the words and look</button></p>}
      </div>
    );
    if (id === 'music') return (
      <div role="radiogroup" aria-label="Music" className="flex flex-wrap gap-1.5 py-1">
        {[{ id: '', title: 'No music', mood: '' }, ...p.music.list].map(t => {
          const sel = t.id ? p.music.on && p.music.id === t.id : !p.music.on;
          return (
            <div key={t.id || 'none'} className={`flex items-center gap-1.5 rounded-md border px-2 py-1 ${sel ? 'border-pink-600/70 bg-pink-950/30 text-white' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}>
              <label className="flex cursor-pointer items-center gap-1.5"><input type="radio" name="auto-music" checked={sel} onChange={() => p.music.pick(t.id || null)} className="accent-pink-500" /> {t.title}{t.mood && <span className="text-slate-400">{t.mood}</span>}</label>
              {t.id && <button onClick={() => hear(`m-${t.id}`, p.music.src(t.id))} aria-label={`Listen: ${t.title}`} aria-pressed={playing === `m-${t.id}`} className={`rounded p-0.5 ${playing === `m-${t.id}` ? 'text-pink-400' : 'text-slate-400 hover:text-white'}`}><Volume2 className="h-3.5 w-3.5" /></button>}
            </div>
          );
        })}
      </div>
    );
    if (id === 'cover') return <div className="flex flex-wrap gap-4 py-1">{p.ends.map(e => <Tick key={e.id} all={e.on} onChange={e.set} label={e.label} />)}</div>;
    return <div className="py-1"><Tick all={p.sig.on} onChange={p.sig.set} label={p.sig.label} /></div>;
  };
  const OWN: Record<AutoSection, string> = { text: 'My own text', name: 'My own name caption', credits: 'My own credits', fun: 'Pick from the library', music: 'All music', cover: 'Covers and endings', sig: 'Change my signature' };

  return (
    <div className="space-y-3">
      <div className="sticky top-0 z-10 -mx-1 space-y-2 bg-slate-900 px-1 pb-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button onClick={() => p.onFill(ids)} disabled={!!p.busy} className="flex items-center gap-1.5 rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-500 disabled:opacity-60">{p.busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />} {name ? `Fill: ${name}` : 'Fill all extras'}</button>
          <button onClick={() => p.onMix(ids)} disabled={!!p.busy || !ids.some(has)} title="Other words, names, emoji and sounds in place of the ones that are on" className={quiet}><Shuffle className="h-3.5 w-3.5" /> Mix again</button>
          <button onClick={() => p.onClear(ids)} disabled={!ids.some(has)} className={quiet}><Trash2 className="h-3.5 w-3.5" /> Untick all</button>
          {(p.busy || p.note) && <span role="status" className={p.busy ? 'text-slate-300' : 'text-amber-300'}>{p.busy || p.note}</span>}
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Which extras">
          <button aria-pressed={page === 'all'} onClick={() => onPage('all')} className={pill(page === 'all')}>All</button>
          {sections.map(s => <button key={s.id} aria-pressed={page === s.id} onClick={() => onPage(s.id)} className={pill(page === s.id)}>{s.name}{has(s.id) ? ' ✓' : ''}</button>)}
        </div>
      </div>
      {shown.map(({ id, name: title, Icon, kinds, hint }) => (
        <section key={id} data-auto-section={id} className="rounded-lg border border-slate-700 bg-slate-950/40 p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Icon className="h-4 w-4 text-slate-400" />
            <Tick label={<span className="font-semibold text-white">{title}</span>}
              all={kinds.length ? films.every(f => options.some(o => o.film === f.title && kinds.includes(o.kind) && on.has(o.id))) : id === 'credits' ? films.every(f => p.credits.films.has(f.title)) : id === 'cover' ? p.ends.every(e => e.on) : has(id)}
              some={has(id)} onChange={v => (v ? p.onFill([id]) : p.onClear([id]))} />
            <span className="min-w-0 flex-1 text-slate-400">{hint}</span>
            <button onClick={() => p.onOwn(id)} className={quiet}><Plus className="h-3.5 w-3.5" /> {OWN[id]}</button>
          </div>
          <div className="mt-1">{body(id, kinds)}</div>
        </section>
      ))}
    </div>
  );
}
