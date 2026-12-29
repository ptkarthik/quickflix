'use client';
/* eslint-disable @next/next/no-img-element */
import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Clapperboard, CornerDownRight, Trash2, Undo2 } from 'lucide-react';
import { posterUrl } from '@/lib/ott';
import { useBrowserBack } from '@/lib/useBrowserBack';
import { Overlay } from './Overlay';

export interface PickedMovie { id: string; title: string; poster: string | null; sub: string; warn?: string }
/** the most titles one post keeps */
export const MOST = 20;

/** Which movies are on a post: on the left what's on it (order, insert, remove), on the right every title to tick. */
export function MoviePicker({ heading, movies, word, onMove, onRemove, undo, onDone, onBack, doneLabel = 'Done', finder }: {
  heading: string; movies: PickedMovie[];
  /** "movies" / "titles" */
  word: string;
  onMove: (from: number, to: number) => void;
  onRemove: (id: string) => void;
  undo: (() => void) | null;
  onDone: () => void; doneLabel?: string;
  /** the browser's Back: closes the list and shows the post */
  onBack: () => void;
  /** the list to choose from; `at` = where the next one goes (null = at the end), `added` = it went in there */
  finder: (at: number | null, added: () => void) => React.ReactNode;
}) {
  useBrowserBack(onBack);
  /** the next movie goes in front of this one (null = at the end) */
  const [spot, setSpot] = useState<number | null>(null);
  const at = spot === null || spot >= movies.length ? null : spot;
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const icon = 'rounded p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white disabled:opacity-25';
  const gap = (i: number) => (
    <li key={`gap-${i}`}>
      <button onClick={() => setSpot(at === i ? null : i)} aria-pressed={at === i} title="The next movie you tick goes in here"
        className={`flex w-full items-center justify-center gap-1 rounded text-[11px] font-semibold ${at === i ? 'my-1 border-2 border-dashed border-pink-400 bg-pink-500/20 py-1.5 text-pink-100' : 'py-0.5 text-slate-500 hover:bg-slate-800 hover:text-white'}`}>
        <CornerDownRight className="h-3 w-3" /> {at === i ? 'The next one goes in here' : 'Insert here'}
      </button>
    </li>
  );
  return (
    <Overlay onEscape={onDone}>
      <div role="dialog" aria-modal="true" aria-label={`Movies in ${heading}`} className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-3 sm:p-6">
        <div className="flex h-full max-h-[860px] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-4 py-3">
            <Clapperboard className="h-5 w-5 text-pink-400" />
            <h3 className="min-w-0 truncate font-bold">{heading}</h3>
            <span className="text-xs text-slate-400">saved by itself</span>
            <button onClick={undo || undefined} disabled={!undo} className="ml-auto flex items-center gap-1 rounded-md bg-slate-800 px-3 py-1.5 text-xs font-semibold hover:bg-slate-700 disabled:opacity-40"><Undo2 className="h-3.5 w-3.5" /> Undo</button>
            <button onClick={onDone} className="flex items-center gap-1 rounded-md bg-pink-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-pink-500"><Check className="h-3.5 w-3.5" /> {doneLabel}</button>
          </div>
          <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-2 md:overflow-hidden">
            <section aria-label="In this post" className="border-b border-slate-800 p-4 md:min-h-0 md:overflow-y-auto md:border-b-0 md:border-r">
              <h4 className="mb-1 text-sm font-semibold">In this post · {movies.length}</h4>
              {movies.length > 8 && <p className="mb-1 text-xs text-amber-300">With the cover and the ending this is more than the 10 slides Instagram takes from the app in one go.</p>}
              {!movies.length && <p className="rounded-lg border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">No {word} yet. Tick some in the list.</p>}
              <ol>
                {movies.flatMap((m, i) => [gap(i), (
                  <li key={m.id} draggable onDragStart={e => { setDrag(i); e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => { setDrag(null); setOver(null); }}
                    onDragOver={e => { if (drag !== null) { e.preventDefault(); setOver(i); } }} onDrop={e => { e.preventDefault(); if (drag !== null && drag !== i) onMove(drag, i); setDrag(null); setOver(null); }}
                    className={`flex cursor-grab items-center gap-2 rounded-lg border p-1.5 ${drag === i ? 'opacity-40' : ''} ${over === i && drag !== i ? 'border-pink-400 bg-pink-500/15' : 'border-slate-800 bg-slate-950'}`}>
                    <b className="w-5 text-center text-sm text-slate-400">{i + 1}</b>
                    {m.poster ? <img src={posterUrl(m.poster, 'w342') || ''} alt="" draggable={false} className="h-14 w-10 shrink-0 rounded object-cover" /> : <span className="h-14 w-10 shrink-0 rounded bg-slate-800" />}
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{m.title}</span><span className="block truncate text-xs text-slate-400">{m.sub}</span>{m.warn && <span className="text-xs text-amber-300">{m.warn}</span>}</span>
                    <button onClick={() => onMove(i, i - 1)} disabled={i === 0} aria-label={`Move ${m.title} up`} className={icon}><ArrowUp className="h-4 w-4" /></button>
                    <button onClick={() => onMove(i, i + 1)} disabled={i === movies.length - 1} aria-label={`Move ${m.title} down`} className={icon}><ArrowDown className="h-4 w-4" /></button>
                    <button onClick={() => onRemove(m.id)} aria-label={`Remove ${m.title}`} className="flex items-center gap-1 rounded bg-rose-900/60 px-2 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-700"><Trash2 className="h-3.5 w-3.5" /> Remove</button>
                  </li>
                )])}
              </ol>
            </section>
            <section aria-label="Choose movies" className="flex flex-col p-4 md:min-h-0 md:overflow-y-auto">
              <h4 className="mb-2 text-sm font-semibold">Tick to add, untick to remove{at !== null ? <span className="font-normal text-pink-300"> · goes in before {movies[at].title}</span> : ''}</h4>
              {movies.length >= MOST && <p className="mb-2 text-xs text-amber-300">A post keeps {MOST} at most. Remove one to add another.</p>}
              {finder(at, () => { if (at !== null) setSpot(at + 1); })}
            </section>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
