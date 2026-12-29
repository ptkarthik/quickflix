'use client';
/* eslint-disable @next/next/no-img-element -- TMDB thumbnails */
import { MoodStrip } from '@/components/moods/MoodStrip';
import { SpecialsStrip } from '@/components/specials/SpecialsStrip';
import { TopStrip } from '@/components/toplists/TopStrip';
import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, Drama, Film, Loader2, Search, User } from 'lucide-react';
import { useBack } from '@/components/layout/BackBar';
import { CastMember, CharKind, CharSearchHit, FilmInfo, charactersApi, imgUrl } from '@/lib/characters';
import { langName } from '@/lib/world';
import { CharacterStudio } from '@/components/characters/CharacterStudio';
import { ViralReelsButton } from '@/components/inspiration/ViralReels';
import { DailySpotlights } from '@/components/characters/DailySpotlights';
import type { DailyPick } from '@/lib/characters';
import { RecentCharacters, rememberRecent, type RecentEntry } from '@/components/characters/RecentCharacters';

type Picked = { personId: number; character: string };

/** Characters: any film or series → its characters → a Character Spotlight carousel / Reel. */
export default function CharactersPage() {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<CharSearchHit[] | null>(null);
  const [film, setFilm] = useState<{ film: FilmInfo; cast: CastMember[] } | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async <T,>(f: () => Promise<T>): Promise<T | null> => {
    setBusy(true);
    setErr(null);
    try { return await f(); } catch (e) { setErr((e as Error).message === 'Failed to fetch' ? 'The app isn’t running. Open start.bat, wait until it says it’s running, then try again.' : (e as Error).message); return null; } finally { setBusy(false); }
  };
  const search = useCallback(async (text: string) => {
    if (!text.trim()) return;
    const r = await run(() => charactersApi.search(text));
    if (r) { setHits(r); setFilm(null); setPicked(null); }
  }, []);
  const open = useCallback(async (kind: CharKind, id: number) => {
    const r = await run(() => charactersApi.cast(kind, id));
    if (r) { setFilm({ film: r.film, cast: r.cast }); setPicked(null); setFilter(''); rememberRecent({ kind: r.film.kind, id: r.film.id, title: r.film.title, year: r.film.year, poster: r.film.poster }); }
  }, []);
  /** a film or character from "Recently opened" */
  const openRecent = useCallback(async (e: RecentEntry) => {
    const r = await run(() => charactersApi.cast(e.kind, e.id));
    if (!r) return;
    setFilm({ film: r.film, cast: r.cast }); setFilter('');
    setPicked(e.personId && e.character ? { personId: e.personId, character: e.character } : null);
  }, []);
  const pick = (c: CastMember) => {
    setPicked({ personId: c.personId, character: c.character });
    if (film) rememberRecent({ kind: film.film.kind, id: film.film.id, title: film.film.title, year: film.film.year, poster: c.photo || film.film.poster, personId: c.personId, character: c.character, actor: c.actor });
  };

  useBack(!!film || !!hits, () => { setPicked(null); setFilm(null); setHits(null); });

  // opened from a desk ("Characters" button): ?kind=movie&id=238  or  ?q=title
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const id = Number(p.get('id'));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- once, from the link that opened the page
    if (id) open(p.get('kind') === 'tv' ? 'tv' : 'movie', id);
    else if (p.get('q')) { const t = p.get('q')!; setQ(t); search(t); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, from the link
  }, []);

  /** a ready-made spotlight → straight into its Character Studio */
  const openDaily = useCallback(async (p: DailyPick) => {
    if (!p.personId || !p.character) return;
    const r = await run(() => charactersApi.cast(p.kind, p.tmdbId));
    if (r) { setFilm({ film: r.film, cast: r.cast }); setPicked({ personId: p.personId, character: p.character }); setFilter(''); window.scrollTo({ top: 0 }); }
  }, []);

  const cast = film?.cast.filter(c => !filter || `${c.character} ${c.actor}`.toLowerCase().includes(filter.toLowerCase())) || [];

  return (
    <div className="space-y-4 p-6 text-slate-200">
      <div className="flex flex-wrap items-center gap-3">
        <Drama className="h-6 w-6 text-indigo-400" />
        <div>
          <h1 className="text-xl font-semibold text-white">Characters</h1>
          <p className="text-xs text-slate-400">Pick any film or series, then a character: a 10+ slide deck on their full arc (5 beats) and their supremacy — why they rule, their power moments, traits, allies &amp; rivals and real facts — as a carousel or Reel.</p>
        </div>
        <form onSubmit={e => { e.preventDefault(); search(q); }} className="ml-auto flex items-center gap-1.5">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search a film or series (e.g. The Godfather)" className="w-80 rounded-md border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm" />
          <button className="flex items-center gap-1 rounded-md bg-indigo-600 px-3 py-1.5 text-sm text-white hover:bg-indigo-700"><Search className="h-4 w-4" /> Search</button>
        </form>
      </div>
      {busy && <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>}
      {err && <p className="text-sm text-amber-300">{err}</p>}

      {!film && <><TopStrip section="characters" /><SpecialsStrip section="characters" /><MoodStrip section="characters" /></>}
      {!film && <RecentCharacters onOpen={openRecent} />}
      {!film && <DailySpotlights onOpen={openDaily} />}

      {!film && hits && (
        hits.length ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8">
            {hits.map(h => (
              <button key={`${h.kind}${h.id}`} onClick={() => open(h.kind, h.id)} className="overflow-hidden rounded-lg border border-slate-800 bg-slate-900 text-left hover:border-indigo-500">
                <div className="relative aspect-[2/3] bg-slate-800">
                  {h.poster ? <img src={imgUrl(h.poster, 'w780')?.replace('/w780/', '/w342/') || ''} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" /> : <Film className="absolute inset-0 m-auto h-8 w-8 text-slate-600" />}
                  <span className="absolute left-1.5 top-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[10px]">{h.kind === 'tv' ? 'Series' : 'Movie'}</span>
                </div>
                <div className="p-2">
                  <div className="truncate text-sm font-medium">{h.title}</div>
                  <div className="text-[11px] text-slate-500">{[h.year, langName(h.language)].filter(Boolean).join(' · ')}</div>
                </div>
              </button>
            ))}
          </div>
        ) : <p className="text-sm text-slate-400">Nothing found on TMDB.</p>
      )}
      {!film && !hits && !busy && <p className="text-sm text-slate-500">Search above, or use the “Characters” button on any film in the OTT, Cinema or World desk.</p>}

      {film && !picked && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            {hits && <button onClick={() => setFilm(null)} className="flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-xs hover:bg-slate-700"><ChevronLeft className="h-3.5 w-3.5" /> Results</button>}
            <h2 className="text-lg font-semibold text-white">{film.film.title}{film.film.year ? ` (${film.film.year})` : ''}</h2>
            <span className="text-xs text-slate-400">{[film.film.director && `${film.film.kind === 'tv' ? 'Created by' : 'Directed by'} ${film.film.director}`, film.film.genres.join(', ')].filter(Boolean).join(' · ')}</span>
            <span className="ml-auto"><ViralReelsButton title={film.film.title} year={film.film.year} /></span>
            <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Find a character or actor" className=" w-60 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs" />
          </div>
          <p className="text-xs text-slate-500">Pick a character ({film.cast.length}).</p>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 2xl:grid-cols-10">
            {cast.map(c => (
              <button key={`${c.personId}-${c.character}`} onClick={() => pick(c)} className="overflow-hidden rounded-lg border border-slate-800 bg-slate-900 text-left hover:border-indigo-500">
                <div className="relative aspect-[2/3] bg-slate-800">
                  {c.photo ? <img src={`https://image.tmdb.org/t/p/w185${c.photo}`} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" /> : <User className="absolute inset-0 m-auto h-8 w-8 text-slate-600" />}
                </div>
                <div className="p-1.5">
                  <div className="truncate text-xs font-semibold text-white" title={c.character}>{c.character}</div>
                  <div className="truncate text-[10px] text-slate-500" title={c.actor}>{c.actor}{c.episodes ? ` · ${c.episodes} ep` : ''}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {film && picked && (
        <div className="space-y-3">
          <button onClick={() => setPicked(null)} className="flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-xs hover:bg-slate-700"><ChevronLeft className="h-3.5 w-3.5" /> All characters of {film.film.title}</button>
          <CharacterStudio key={`${film.film.kind}${film.film.id}-${picked.personId}-${picked.character}`} kind={film.film.kind} id={film.film.id} personId={picked.personId} character={picked.character} />
        </div>
      )}
    </div>
  );
}
