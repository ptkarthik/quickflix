'use client';
import React from 'react';
import { PLACES, usePlaces } from './places';

/** Instagram, YouTube or both: what the next export is for */
export function PlacePicker({ disabled }: { disabled?: boolean }) {
  const { places, setPlaces } = usePlaces();
  return (
    <span role="group" aria-label="Export for" className="flex h-7 overflow-hidden rounded-md border border-slate-700">
      {PLACES.map(p => (
        <button key={p.id} type="button" onClick={() => setPlaces(p.id)} disabled={disabled} aria-pressed={places === p.id}
          className={`px-2 font-semibold disabled:opacity-40 ${places === p.id ? 'bg-slate-200 text-slate-900' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'}`}>{p.name}</button>
      ))}
    </span>
  );
}
