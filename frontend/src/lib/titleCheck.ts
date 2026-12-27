import { useEffect, useState, useSyncExternalStore } from 'react';
import { apiFetch } from './api';
import { fmtDate, todayIst } from './ott';

/** The "Check" button: is it really out? Looked up live on every click; the last answer stays on the card. */
export type CheckDesk = 'ott' | 'cinema';
export type Verdict = 'OUT' | 'COMING' | 'UNSURE' | 'WRONG';
export interface CheckItem { source: string; text: string; url: string | null; at: string }
export interface Checked {
  verdict: Verdict; headline: string; why: string; date: string | null; checkedAt: string;
  findings: Array<{ ok: boolean | null; text: string; url?: string | null }>;
  links: Array<{ label: string; url: string }>;
  reviews: CheckItem[]; people: CheckItem[];
}

/** "Check all": how far it is; kept here so it goes on while you change tabs */
export interface AllRun { total: number; n: number; failed: number; on: boolean; stopped?: string }
interface State { done: Record<string, Checked>; busy: Record<string, true>; error: Record<string, string>; all?: AllRun }
const empty: State = { done: {}, busy: {}, error: {} };
const state: Record<CheckDesk, State> = { ott: empty, cinema: empty };
const loaded: Partial<Record<CheckDesk, true>> = {};
const subs = new Set<() => void>();
const set = (d: CheckDesk, next: Partial<State>) => { state[d] = { ...state[d], ...next }; subs.forEach(f => f()); };
const without = <T,>(o: Record<string, T>, k: string) => { const n = { ...o }; delete n[k]; return n; };

async function json<T>(res: Response): Promise<T> {
  const b = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((b as { message?: string })?.message || `Request failed (${res.status})`);
  return b as T;
}

export async function runCheck(d: CheckDesk, id: string) {
  if (state[d].busy[id]) return;
  set(d, { busy: { ...state[d].busy, [id]: true }, error: without(state[d].error, id) });
  try {
    const r = await apiFetch(`/check/${d}/${id}`, { method: 'POST' }, 0).then(x => json<Checked>(x));
    set(d, { done: { ...state[d].done, [id]: r } });
  } catch (e) {
    set(d, { error: { ...state[d].error, [id]: (e as Error).message === 'Failed to fetch' ? 'The app’s backend is not reachable. Start it and try again.' : (e as Error).message } });
  } finally { set(d, { busy: without(state[d].busy, id) }); }
}

/** Check many titles, a few at a time; every answer lands on its card at once. */
export async function runAll(d: CheckDesk, ids: string[]) {
  if (state[d].all?.on || !ids.length) return;
  const queue = [...ids];
  set(d, { all: { total: ids.length, n: 0, failed: 0, on: true } });
  let inRow = 0; // failures one after another: the backend is gone, no use going on
  const worker = async () => {
    while (queue.length && state[d].all?.on) {
      const id = queue.shift()!;
      await runCheck(d, id);
      const bad = !!state[d].error[id];
      inRow = bad ? inRow + 1 : 0;
      const a = state[d].all!;
      const dead = inRow >= 4;
      set(d, { all: { ...a, n: a.n + 1, failed: a.failed + (bad ? 1 : 0), on: a.on && !dead, stopped: dead ? state[d].error[id] : a.stopped } });
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  set(d, { all: { ...state[d].all!, on: false } });
}
export const stopAll = (d: CheckDesk) => { const a = state[d].all; if (a?.on) set(d, { all: { ...a, on: false, stopped: 'Stopped.' } }); };

const loading: Partial<Record<CheckDesk, Promise<void>>> = {};
/** the answers given so far (read once) */
export function loadChecks(d: CheckDesk): Promise<void> {
  return (loading[d] ||= apiFetch(`/check/${d}`).then(r => json<Record<string, Checked>>(r)).then(all => { loaded[d] = true; set(d, { done: { ...all, ...state[d].done } }); }, () => { delete loading[d]; }));
}
/** the answer that still counts for a title, if any */
export const answerOf = (d: CheckDesk, id: string): Verdict | null => { const c = state[d].done[id]; return c && !isStale(c) ? c.verdict : null; };
export const checksLoaded = (d: CheckDesk) => !!loaded[d];

/** what the answer says in a few words: "Official: tomorrow" */
export function answerLabel(c: Checked, today = todayIst()): string {
  if (c.verdict === 'OUT') return 'Confirmed: out';
  if (c.verdict === 'UNSURE') return 'Not confirmed';
  if (c.verdict === 'WRONG') return 'Problem found';
  const n = c.date ? Math.round((Date.parse(c.date) - Date.parse(today)) / 86400000) : null;
  return `Official: ${n === null ? 'coming' : n === 0 ? 'today' : n === 1 ? 'tomorrow' : fmtDate(c.date!, { day: 'numeric', month: 'short' })}`;
}

function useDesk(d: CheckDesk): State {
  useEffect(() => { loadChecks(d); }, [d]);
  return useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => state[d], () => empty);
}

export type CheckPick = Verdict | 'NONE' | null;
/** the desk's answers: how many of each, and which titles to show for a picked answer */
export function useChecks(d: CheckDesk) {
  const s = useDesk(d);
  const [pick, setPick] = useState<CheckPick>(null);
  const of = (id: string): Verdict | 'NONE' => { const c = s.done[id]; return c && !isStale(c) ? c.verdict : 'NONE'; };
  return { all: s.all, done: s.done, of, pick, setPick, match: (id: string) => !pick || of(id) === pick };
}

export function useCheck(d: CheckDesk, id: string) {
  const s = useDesk(d);
  return { result: s.done[id] as Checked | undefined, busy: !!s.busy[id], error: s.error[id] as string | undefined };
}

/** An answer is good for the day it was given, at most 12 hours: after that things may have changed. */
export function isStale(c: Checked, today = todayIst()): boolean {
  const at = new Date(c.checkedAt);
  return Date.now() - at.getTime() > 12 * 3600_000 || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(at) !== today;
}

/** "Post" on a title whose fresh check wasn't good: ask first. Your own "I looked myself" counts as a yes. */
export function okToPost(d: CheckDesk, id: string, checkedByYou: boolean): boolean {
  const c = state[d].done[id];
  if (!c || isStale(c) || checkedByYou || c.verdict === 'OUT' || c.verdict === 'COMING') return true;
  return confirm(`${c.headline}.\n${c.why}\n\nMake the post anyway?`);
}
