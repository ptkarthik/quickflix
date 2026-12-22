import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from './api';
import { ReelFilm, filmRef } from './reelHooks';

/** Lines about one film from what its critics and viewers wrote (POST /moods/lines; written once per film, then kept). */
export interface FilmLines {
  why: string[]; audience: string[]; feel: string[]; highlights: string[];
  ai: boolean; critics: number; viewers: number;
  comments: Array<{ who: string; critic: boolean; text: string }>;
}

/** `want`: only then the reviews are read (and the AI asked) */
export function useFilmLines(films: ReelFilm[], want: boolean) {
  const [lines, setLines] = useState<Record<string, FilmLines>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const key = films.map(f => `${f.title}|${f.year || ''}`).join('·');
  const now = useRef(films);
  useEffect(() => { now.current = films; });
  const ask = useCallback(async (again: boolean) => {
    const list = now.current;
    setBusy(true);
    setNote(null);
    try {
      const r = await apiFetch('/moods/lines', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ films: list.map(f => ({ title: f.title, year: f.year, ...filmRef(f), genres: f.genres, overview: f.overview })), again }) }, 0);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || `Failed (${r.status})`);
      const got: Record<string, FilmLines> = {};
      ((j.films || []) as Array<FilmLines | null>).forEach((l, i) => { if (l && list[i]) got[list[i].title] = l; });
      setLines(got);
      setNote(j.message || null);
      return got;
    } catch (e) {
      setNote(`Couldn’t read the reviews (${(e as Error).message === 'Failed to fetch' ? 'the app’s server isn’t answering' : (e as Error).message}). The app’s own lines are shown.`);
      return null;
    } finally { setBusy(false); }
  }, []);
  const asked = useRef('');
  useEffect(() => {
    if (!want || !key || asked.current === key) return;
    asked.current = key;
    void Promise.resolve().then(() => ask(false));
  }, [want, key, ask]);
  return { lines, busy, note, again: () => ask(true) };
}
