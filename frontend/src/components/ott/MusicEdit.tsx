'use client';
import React, { useState } from 'react';
import { Loader2, Music, Scissors } from 'lucide-react';

export type Pace = 'near' | 'fast' | 'slow';
export interface MusicEditWish { pace: Pace; /** texts and stickers land on a beat too */ extras: boolean; /** the picture gives a small push on the hard beats */ pulse: boolean }
/** a track tried on this edit: how many of its cuts land on a beat */
export interface TrackFit { id: string; title: string; on: number; of: number; start: number }

const card = 'space-y-2 rounded-md border border-slate-800 bg-slate-950/40 p-3';
const pill = (on: boolean) => `rounded-md px-2.5 py-1 ${on ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`;
const go = 'flex items-center gap-1.5 rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-500 disabled:opacity-50';
const quiet = 'flex items-center gap-1.5 rounded-md bg-slate-800 px-3 py-1.5 font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50';

/** Two ways to make music and pictures one: the edit follows the music, or the music follows the edit. */
export function MusicEdit({ why, busy, note, fits, trackId, onEdit, onMusic, onTracks, onPick, onPulseOff }: {
  /** why it can't be used now */
  why: string | null;
  busy: 'edit' | 'music' | 'tracks' | null;
  note: string | null;
  fits: TrackFit[];
  trackId: string;
  onEdit: (w: MusicEditWish) => void;
  onMusic: () => void;
  /** every free track of this mood (not with a file of your own) */
  onTracks: (() => void) | null;
  onPick: (f: TrackFit) => void;
  /** the pulse is on: takes it off */
  onPulseOff: (() => void) | null;
}) {
  const [wish, setWish] = useState<MusicEditWish>({ pace: 'near', extras: true, pulse: true });
  const off = !!why || !!busy;
  const spin = (k: typeof busy, icon: React.ReactNode) => (busy === k ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : icon);
  return (
    <section aria-label="Music and edit together" className="space-y-2">
      <div className="font-semibold text-slate-200">Music and edit together</div>
      <div className="grid gap-2 lg:grid-cols-2">
        <div className={card}>
          <div className="font-semibold text-slate-200">Edit follows the music</div>
          <p className="text-slate-400">The music stays. Your cuts move onto its beats.</p>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Pace">
            {([['near', 'About my lengths'], ['fast', 'Faster cuts'], ['slow', 'Slower cuts']] as const).map(([k, l]) => <button key={k} aria-pressed={wish.pace === k} onClick={() => setWish(w => ({ ...w, pace: k }))} className={pill(wish.pace === k)}>{l}</button>)}
          </div>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={wish.extras} onChange={e => setWish(w => ({ ...w, extras: e.target.checked }))} /> Texts and stickers hit on a beat</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={wish.pulse} onChange={e => setWish(w => ({ ...w, pulse: e.target.checked }))} /> The picture pulses on the hard beats</label>
          <div className="flex flex-wrap gap-1.5">
            <button disabled={off} onClick={() => onEdit(wish)} className={go}>{spin('edit', <Scissors className="h-3.5 w-3.5" />)} Fit the edit to the music</button>
            {onPulseOff && <button onClick={onPulseOff} className={quiet}>Pulse off</button>}
          </div>
        </div>
        <div className={card}>
          <div className="font-semibold text-slate-200">Music follows the edit</div>
          <p className="text-slate-400">Your edit stays. The part of the music is found whose beats fall on your cuts, texts and stickers.</p>
          <div className="flex flex-wrap gap-1.5">
            <button disabled={off} onClick={onMusic} className={go}>{spin('music', <Music className="h-3.5 w-3.5" />)} Fit this music to the edit</button>
            {onTracks && <button disabled={off} onClick={onTracks} className={quiet}>{spin('tracks', null)} Try every track of this mood</button>}
          </div>
          {fits.length > 0 && (
            <div className="flex flex-col gap-1" role="group" aria-label="Tracks that fit, best first">
              {fits.slice(0, 6).map(f => <button key={f.id} aria-pressed={f.id === trackId} disabled={!!busy} onClick={() => onPick(f)} className={`${pill(f.id === trackId)} flex justify-between gap-3 text-left`}><span className="truncate">{f.title}</span><span className="shrink-0 tabular-nums">{f.on} of {f.of} on a beat</span></button>)}
            </div>
          )}
        </div>
      </div>
      <p role="status" className="min-h-4 text-slate-300">{why || note}</p>
    </section>
  );
}
