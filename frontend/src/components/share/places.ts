'use client';
import { useSyncExternalStore } from 'react';

/** Where a finished video goes. One video serves both: you choose when you export, and it's remembered. */
export type Places = 'both' | 'instagram' | 'youtube';
export const PLACES: Array<{ id: Places; name: string }> = [{ id: 'instagram', name: 'Instagram' }, { id: 'youtube', name: 'YouTube' }, { id: 'both', name: 'Both' }];
const KEY = 'reelPlaces.v1';
const read = (): Places => { try { const v = now ?? localStorage.getItem(KEY); return v === 'instagram' || v === 'youtube' ? v : 'both'; } catch { return 'both'; } };
/** the choice made in this window (kept even when the browser stores nothing) */
let now: Places | null = null;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const setPlaces = (p: Places) => { now = p; try { localStorage.setItem(KEY, p); } catch { /* this time only */ } subs.forEach(f => f()); };
/** every picker on the page shows the same choice */
export const usePlaces = () => {
  const places = useSyncExternalStore(subscribe, read, () => 'both' as const);
  return { places, setPlaces, ig: places !== 'youtube', yt: places !== 'instagram' };
};
