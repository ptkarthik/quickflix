'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from './api';
import { langCode } from './reelHooks';
import type { PostItem } from './postDomain';

/** What people really think of one title, read from critics and viewers (POST /insights; kept per title). Slides never name a source. */
export interface Insight {
  strengths: string[]; weaknesses: string[]; lookfor: string[]; why: string[]; fit: string[]; skip: string[]; takeaway: string[]; feel: string[];
  /** "A slow-burn royal power game" */ tag: string;
  level: 'loved' | 'liked' | 'mixed' | null; ai: boolean; critics: number; viewers: number;
}
export interface InsightAnswer { insight: Insight | null; message?: string }

const cache = new Map<string, Promise<InsightAnswer>>();
/**
 * Reading takes up to a minute per title and a browser keeps only 6 connections open to the app: never more than two
 * for this, so searching, saving and pictures always get through. Nothing is read that nobody waits for any more.
 */
const AT_ONCE = 2;
interface Job { wanted: Array<() => boolean>; run: () => Promise<void>; drop: () => void }
const waiting: Job[] = []; const jobs = new Map<string, Job>(); let running = 0;
function next() {
  while (running < AT_ONCE && waiting.length) {
    const job = waiting.shift()!;
    if (!job.wanted.some(w => w())) { job.drop(); continue; }
    running++;
    void job.run().finally(() => { running--; next(); });
  }
}
const isTv = (r: PostItem) => (r.world ? r.world.kind === 'tv' : r.contentType === 'tv');
const refOf = (r: PostItem) => ({
  title: r.world?.title || r.title, year: r.originalYear ?? r.world?.year ?? (Number(r.releaseDate?.slice(0, 4)) || null), kind: isTv(r) ? 'tv' : 'movie',
  tmdbId: r.world?.tmdbId ?? r.tmdbId ?? null, language: langCode(r.world?.language || r.language), genres: r.world?.genres || r.genres || '', overview: r.world?.overview || r.overview || '',
});

/** `again`: read the sources again and add new lines to the ones we have · `wanted`: is somebody still waiting for it? · `first`: before the others in the queue */
export function insightOf(r: PostItem, { again = false, wanted = () => true, first = false }: { again?: boolean; wanted?: () => boolean; first?: boolean } = {}): Promise<InsightAnswer> {
  const ref = refOf(r); const key = `${ref.kind}:${ref.tmdbId || `${ref.title}|${ref.year}`}`;
  const had = cache.get(key);
  if (had && !again) {
    const job = jobs.get(key);
    if (job) { job.wanted.push(wanted); const at = waiting.indexOf(job); if (first && at > 0) { waiting.splice(at, 1); waiting.unshift(job); } }
    return had;
  }
  const ask = () => apiFetch('/insights', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...ref, again }) }, 0).then(async res => {
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.message || `Failed (${res.status})`);
    return j as InsightAnswer;
  });
  const p = new Promise<InsightAnswer>((yes, no) => {
    const job: Job = { wanted: [wanted], run: () => ask().then(yes, no), drop: () => no(new Error('not needed any more')) };
    jobs.set(key, job);
    if (first) waiting.unshift(job); else waiting.push(job);
  });
  cache.set(key, p);
  // failed, too little found or the AI was busy: the next try asks again
  const forget = () => { if (cache.get(key) === p) cache.delete(key); };
  const end = () => { jobs.delete(key); };
  p.then(a => { end(); if (!a.insight?.ai) forget(); }, () => { end(); forget(); });
  next();
  return p;
}

/** one title's insight; nothing is read until `want` */
export function useInsight(r: PostItem, want: boolean) {
  const [got, setGot] = useState<{ id: string; a: InsightAnswer } | null>(null);
  const [busy, setBusy] = useState(false);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const ask = useCallback(async (again: boolean) => {
    setBusy(true);
    let a: InsightAnswer;
    try { a = await insightOf(r, { again, first: true, wanted: () => here.current }); } catch (e) { a = { insight: null, message: `Couldn’t read the reviews (${(e as Error).message}).` }; }
    setGot(g => ({ id: r.id, a: a.insight ? a : { insight: g?.id === r.id ? g.a.insight : null, message: a.message } }));
    setBusy(false);
    return a;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the title, not the object
  }, [r.id]);
  useEffect(() => { if (want) void Promise.resolve().then(() => ask(false)); }, [want, ask]);
  const mine = got?.id === r.id ? got.a : null;
  return { insight: mine?.insight || null, message: mine?.message || null, busy, ask };
}
