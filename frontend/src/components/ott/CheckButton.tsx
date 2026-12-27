'use client';
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, CircleAlert, CircleX, Clock3, ExternalLink, Loader2, RefreshCw, SearchCheck, Square, X } from 'lucide-react';
import { CheckDesk, CheckItem, Checked, Verdict, answerLabel, isStale, runAll, runCheck, stopAll, useCheck, useChecks } from '@/lib/titleCheck';

const LOOK: Record<Verdict, { label: string; cls: string; box: string; icon: React.ComponentType<{ className?: string }> }> = {
  OUT: { label: 'Confirmed: out', cls: 'bg-emerald-600 text-white hover:bg-emerald-500', box: 'border-emerald-700 bg-emerald-950/40 text-emerald-200', icon: CheckCircle2 },
  COMING: { label: 'Officially coming', cls: 'bg-emerald-600 text-white hover:bg-emerald-500', box: 'border-emerald-700 bg-emerald-950/40 text-emerald-200', icon: Clock3 },
  UNSURE: { label: 'Not confirmed', cls: 'bg-amber-500 text-black hover:bg-amber-400', box: 'border-amber-600 bg-amber-950/40 text-amber-200', icon: CircleAlert },
  WRONG: { label: 'Problem found', cls: 'bg-red-600 text-white hover:bg-red-500', box: 'border-red-700 bg-red-950/40 text-red-200', icon: CircleX },
};
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

/** "Check" on a film's card: looks everywhere live, then shows the answer in its place. Click the answer for the proof. */
export function CheckButton({ desk, id, title, checkedByYou, onSure, onDate, brief, className = '' }: {
  desk: CheckDesk; id: string; title: string;
  /** already marked "Checked by you" */
  checkedByYou?: boolean;
  /** you looked yourself and it's right */
  onSure?: () => Promise<void> | void;
  /** put the date the platform's own page gives on the card */
  onDate?: { now: string | null; set: (date: string) => Promise<void> | void };
  /** the answer already shows on the poster (CheckBadge): the button only opens the proof */
  brief?: boolean;
  className?: string;
}) {
  const { result, busy, error } = useCheck(desk, id);
  const [open, setOpen] = useState(false);
  const old = result && isStale(result);
  const look = result && LOOK[result.verdict];
  const Icon = busy ? Loader2 : old ? RefreshCw : look?.icon || SearchCheck;
  const click = () => { if (busy) return; if (!result || old) { runCheck(desk, id); return; } setOpen(true); };
  return (
    <>
      <button onClick={click} aria-busy={busy}
        title={busy ? 'Looking at the platform, India listings, news and comments…' : old ? `Checked ${when(result.checkedAt)} — check again before you post` : result ? `${result.headline} — click for the proof` : 'Is it really out? Look everywhere now'}
        className={`flex w-full items-center justify-center gap-1 rounded py-1 text-[11px] font-semibold ${busy || !look || old ? 'bg-slate-800 text-slate-200 hover:bg-slate-700' : look.cls} ${className}`}>
        <Icon className={`h-3 w-3 shrink-0 ${busy ? 'animate-spin' : ''}`} />
        <span className="truncate">{busy ? 'Checking…' : old ? 'Check again' : (result && brief ? 'See proof' : result && answerLabel(result)) || 'Check'}</span>
      </button>
      {error && <p className="text-[10px] leading-tight text-red-400">{error}</p>}
      {open && result && <CheckPanel {...{ desk, id, title, result, busy, error, checkedByYou, onSure, onDate }} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The badge on the poster: how sure the date is; once checked, the check's own answer. */
export function CheckBadge({ desk, id, children }: { desk: CheckDesk; id: string; children: React.ReactNode }) {
  const { result } = useCheck(desk, id);
  if (!result || isStale(result)) return <>{children}</>;
  const { cls, icon: Icon } = LOOK[result.verdict];
  return <span className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${cls}`}><Icon className="h-3 w-3" /> {answerLabel(result)}</span>;
}

/** One button for the whole desk: checks every title now showing, the ones closest to today first. */
export function CheckAll({ desk, checks, items }: { desk: CheckDesk; checks: ReturnType<typeof useChecks>; items: Array<{ id: string; date: string | null }> }) {
  const a = checks.all;
  const near = (d: string | null) => (d ? Math.abs(Date.parse(d) - Date.now()) : Infinity);
  const click = () => {
    // answers from the last half hour stand, unless that is all of them
    const fresh = (id: string) => { const c = checks.done[id]; return !!c && Date.now() - Date.parse(c.checkedAt) < 30 * 60_000; };
    const todo = items.filter(i => !fresh(i.id));
    runAll(desk, (todo.length ? todo : items).sort((x, y) => near(x.date) - near(y.date)).map(i => i.id));
  };
  if (a?.on) return (
    <button onClick={() => stopAll(desk)} title="Stop — answers found so far stay" className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold hover:bg-emerald-700">
      <Loader2 className="h-4 w-4 animate-spin" /> Checking {a.n} of {a.total} <Square className="h-3 w-3 fill-current" /> Stop
    </button>
  );
  return (
    <button onClick={click} disabled={!items.length} title="Is it really out? Looks everywhere live for every title showing now" className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">
      <SearchCheck className="h-4 w-4" /> Check all ({items.length})
    </button>
  );
}

/** The answers in numbers; click one to see only those titles. */
export function CheckSummary({ checks, ids }: { checks: ReturnType<typeof useChecks>; ids: string[] }) {
  const n = { OUT: 0, COMING: 0, UNSURE: 0, WRONG: 0, NONE: 0 };
  for (const id of ids) n[checks.of(id)]++;
  const a = checks.all;
  const failed = a && !a.on && (a.failed > 0 || a.stopped);
  if (n.NONE === ids.length && !checks.pick && !failed) return null;
  const chip = (on: boolean) => `flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${on ? 'ring-2 ring-white' : ''}`;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2" aria-live="polite">
      <span className="text-xs text-slate-400">Checked:</span>
      {(Object.keys(LOOK) as Verdict[]).map(k => {
        const { icon: Icon, label, cls } = LOOK[k];
        return <button key={k} aria-pressed={checks.pick === k} onClick={() => checks.setPick(checks.pick === k ? null : k)} className={`${chip(checks.pick === k)} ${cls}`}><Icon className="h-3.5 w-3.5" /> {label} ({n[k]})</button>;
      })}
      <button aria-pressed={checks.pick === 'NONE'} onClick={() => checks.setPick(checks.pick === 'NONE' ? null : 'NONE')} className={`${chip(checks.pick === 'NONE')} bg-slate-800 text-slate-300 hover:bg-slate-700`}>Not checked ({n.NONE})</button>
      {checks.pick && <button onClick={() => checks.setPick(null)} className="text-xs text-slate-400 underline hover:text-white">Show all</button>}
      {failed && <span className="text-xs text-amber-400">{a.stopped || ''} {a.failed > 0 && `${a.failed} could not be checked. Press Check all again for those.`}</span>}
    </div>
  );
}

function List({ head, items }: { head: string; items: CheckItem[] }) {
  if (!items.length) return null;
  return (
    <div className="space-y-1">
      <h4 className="text-xs font-semibold text-slate-300">{head}</h4>
      {items.map((i, n) => (
        <a key={n} href={i.url || undefined} target="_blank" rel="noreferrer" className="block text-xs text-slate-400 hover:text-white">
          <span className="text-slate-500">{i.source} · {when(i.at)}</span> {i.text}
        </a>
      ))}
    </div>
  );
}

function CheckPanel({ desk, id, title, result: r, busy, error, checkedByYou, onSure, onDate, onClose }: {
  desk: CheckDesk; id: string; title: string; result: Checked; busy: boolean; error?: string; checkedByYou?: boolean;
  onSure?: () => Promise<void> | void; onDate?: { now: string | null; set: (date: string) => Promise<void> | void }; onClose: () => void;
}) {
  const look = LOOK[r.verdict];
  const Icon = look.icon;
  const newDate = onDate && r.date && r.date !== onDate.now ? r.date : null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Check: ${title}`} className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/75 p-4 sm:p-8" onClick={onClose} onKeyDown={e => e.key === 'Escape' && onClose()}>
      <div className="w-full max-w-xl space-y-4 rounded-xl border border-slate-700 bg-slate-950 p-5 text-slate-200" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg font-bold">{title}</h3>
          <button autoFocus onClick={onClose} aria-label="Close" className="rounded bg-slate-800 p-1.5 hover:bg-slate-700"><X className="h-4 w-4" /></button>
        </div>
        <div className={`rounded-lg border p-3 ${look.box}`}>
          <p className="flex items-center gap-2 font-bold"><Icon className="h-5 w-5 shrink-0" /> {r.headline}</p>
          <p className="mt-1 text-sm opacity-90">{r.why}</p>
        </div>
        <div className="space-y-1.5">
          <h4 className="text-xs font-semibold text-slate-300">What I found</h4>
          {r.findings.map((f, n) => (
            <p key={n} className="flex gap-2 text-sm text-slate-300">
              <span aria-hidden className={f.ok ? 'text-emerald-400' : f.ok === false ? 'text-red-400' : 'text-slate-500'}>{f.ok ? '✓' : f.ok === false ? '✕' : '–'}</span>
              <span className="min-w-0 break-words">{f.text} {f.url && <a href={f.url} target="_blank" rel="noreferrer" className="whitespace-nowrap text-sky-400 hover:underline">open</a>}</span>
            </p>
          ))}
        </div>
        <List head="Reviews" items={r.reviews} />
        <List head="Latest comments" items={r.people} />
        <div className="space-y-1.5">
          <h4 className="text-xs font-semibold text-slate-300">Look yourself</h4>
          <div className="flex flex-wrap gap-1.5">
            {r.links.map(l => <a key={l.label + l.url} href={l.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-1 text-xs hover:bg-slate-700">{l.label} <ExternalLink className="h-3 w-3" /></a>)}
          </div>
        </div>
        {error && <p className="text-xs text-red-400">{error}</p>}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
          <button onClick={() => runCheck(desk, id)} disabled={busy} className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold hover:bg-indigo-500 disabled:opacity-60">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} {busy ? 'Checking…' : 'Check again'}
          </button>
          {newDate && <button onClick={() => onDate!.set(newDate)} className="rounded-md bg-slate-800 px-3 py-1.5 text-xs font-semibold hover:bg-slate-700">Set the date to {new Date(`${newDate}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}</button>}
          {onSure && (r.verdict === 'UNSURE' || r.verdict === 'WRONG') && (checkedByYou
            ? <span className="text-xs text-emerald-400">✔ Checked by you</span>
            : <button onClick={() => onSure()} className="rounded-md bg-slate-800 px-3 py-1.5 text-xs font-semibold hover:bg-slate-700">I looked myself, it’s right</button>)}
          <span className="ml-auto text-xs text-slate-500">Checked {when(r.checkedAt)}</span>
        </div>
      </div>
    </div>, document.body);
}
