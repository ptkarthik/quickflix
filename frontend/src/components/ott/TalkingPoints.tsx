'use client';
import React, { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, Download, ExternalLink, Loader2, Maximize2, Mic, RefreshCw, Sparkles, X, PlaySquare as Youtube } from 'lucide-react';
import { PointsLang, PointsLength, TalkingPoints as Points, extrasApi, talkingPointsText } from '@/lib/extras';
import { useStored } from '@/lib/useStored';

const LENGTHS: Array<{ v: PointsLength; label: string }> = [{ v: 60, label: '60 s' }, { v: 90, label: '90 s' }, { v: 180, label: '3 min' }];
const views = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n));

/**
 * What to say in your talking Reel about this title: hooks, then timed parts (story, performances, characters, craft,
 * legacy …) as short pointers — not a script. Facts come from TMDB, Wikipedia and critics, each linked to its source.
 */
export function TalkingPoints({ domain, id, title }: { domain: 'ott' | 'cinema' | 'world'; id: string; title: string }) {
  const [length, setLength] = useStored<PointsLength>('points.length', 180);
  const [lang, setLang] = useStored<PointsLang>('points.lang', 'mix');
  const [loaded, setLoaded] = useState<(Points & { for: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [big, setBig] = useState<number | null>(null);

  // another title or other settings: those points aren't shown (the server keeps them, so going back is instant)
  const forKey = `${domain}|${id}|${length}|${lang}`;
  const data: Points | null = loaded?.for === forKey ? loaded : null;

  const load = async (force = false) => {
    setBusy(true);
    setErr(null);
    try { setLoaded({ ...(await extrasApi.talkingPoints(domain, id, { length, lang }, force)), for: forKey }); setDone(new Set()); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const copy = async (text: string, key: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(c => (c === key ? null : c)), 1500); } catch { /* clipboard blocked */ }
  };
  const download = () => {
    if (!data) return;
    const url = URL.createObjectURL(new Blob([talkingPointsText(data)], { type: 'text/plain;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${title.replace(/[^\w]+/g, '-').toLowerCase()}-talking-points.txt` });
    a.click();
    URL.revokeObjectURL(url);
  };
  const toggle = (k: string) => setDone(d => { const n = new Set(d); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const total = data?.sections.reduce((s, x) => s + x.seconds, 0) || 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-400">Reel length</span>
        <div className="flex rounded-md border border-slate-700 overflow-hidden">
          {LENGTHS.map(l => (
            <button key={l.v} onClick={() => setLength(l.v)} className={`px-2.5 py-1 ${length === l.v ? 'bg-rose-600 text-white' : 'bg-slate-950 text-slate-300 hover:bg-slate-800'}`}>{l.label}</button>
          ))}
        </div>
        <span className="ml-2 text-slate-400">Language</span>
        <div className="flex rounded-md border border-slate-700 overflow-hidden">
          {([['mix', 'English + Tanglish'], ['en', 'English'], ['ta', 'தமிழ்']] as const).map(([v, label]) => (
            <button key={v} onClick={() => setLang(v)} className={`px-2.5 py-1 ${lang === v ? 'bg-rose-600 text-white' : 'bg-slate-950 text-slate-300 hover:bg-slate-800'}`}>{label}</button>
          ))}
        </div>
        <button onClick={() => load(!!data)} disabled={busy}
          className="ml-auto flex items-center gap-1.5 rounded-md bg-rose-600 hover:bg-rose-500 disabled:opacity-50 px-3 py-1.5 font-semibold text-white">
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : data ? <RefreshCw className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          {busy ? 'Reading sources & writing…' : data ? 'Write again' : 'Get talking points'}
        </button>
      </div>
      {!data && !busy && !err && (
        <p className="text-[11px] text-slate-500">
          For a Reel where you talk about this title: 8 hooks, then each part of the Reel (set-up, story & screenplay, performances, characters, direction & music, behind the scenes, what critics said, verdict, closing) as short pointers with how long to spend on it.
          Facts come from TMDB, Wikipedia and critics’ reviews — each one linked; the AI only writes the angles. Takes ~30 s the first time.
        </p>
      )}
      {busy && <p className="text-[11px] text-slate-500">Reading TMDB credits, Wikipedia, critics’ reviews{' '}and popular Shorts about it, then writing the pointers…</p>}
      {err && <p className="text-[11px] text-amber-400">{err}</p>}

      {data && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className={`rounded px-1.5 py-0.5 ${data.ai ? 'bg-violet-900/60 text-violet-200' : 'bg-slate-800 text-slate-300'}`}>
              {data.ai ? <><Sparkles className="inline w-3 h-3 mr-0.5" />AI pointers{data.model ? ` · ${data.model}` : ''}</> : 'Pointers from the facts (no AI)'}
            </span>
            <span className="text-slate-500">≈ {total >= 120 ? `${Math.round(total / 60 * 10) / 10} min` : `${total} s`} · {data.sections.reduce((s, x) => s + x.points.length, 0)} pointers</span>
            <div className="ml-auto flex gap-1.5">
              <button onClick={() => setBig(0)} className="flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 px-2 py-1"><Maximize2 className="w-3 h-3" /> Recording view</button>
              <button onClick={() => copy(talkingPointsText(data), 'all')} className="flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 px-2 py-1">{copied === 'all' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />} Copy all</button>
              <button onClick={download} className="flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 px-2 py-1"><Download className="w-3 h-3" /> .txt</button>
            </div>
          </div>
          {data.message && <p className="text-[11px] text-amber-400">{data.message}</p>}

          <div className="rounded-lg border border-rose-900/50 bg-rose-950/10 p-2.5">
            <div className="mb-1.5 text-[11px] font-semibold text-rose-300">Hooks — pick one for the first 3 seconds</div>
            <ol className="space-y-1">
              {data.hooks.map((h, i) => (
                <li key={i} className="group flex items-start gap-2 text-sm text-slate-100">
                  <span className="w-4 shrink-0 text-right text-[11px] text-slate-500 pt-0.5">{i + 1}</span>
                  <span className="flex-1">{h.text}{h.style && <span className="ml-1.5 rounded bg-slate-800 px-1 py-px text-[10px] text-slate-400 align-middle">{h.style}</span>}</span>
                  <button onClick={() => copy(h.text, `h${i}`)} title="Copy" className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-white">{copied === `h${i}` ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}</button>
                </li>
              ))}
            </ol>
          </div>

          <div className="space-y-2">
            {data.sections.map((s, si) => (
              <div key={s.id} className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-100">{s.title}</span>
                  <span className="rounded bg-slate-800 px-1.5 py-px text-[10px] tabular-nums text-slate-400">~{s.seconds}s</span>
                  <button onClick={() => setBig(si)} title="Show big while recording" className="ml-auto text-slate-500 hover:text-white"><Maximize2 className="w-3 h-3" /></button>
                </div>
                {s.points.length ? (
                  <ul className="mt-1.5 space-y-1">
                    {s.points.map((p, pi) => {
                      const k = `${s.id}:${pi}`;
                      return (
                        <li key={pi} className="flex items-start gap-2 text-[13px] leading-snug">
                          <input type="checkbox" checked={done.has(k)} onChange={() => toggle(k)} title="Tick it off once you’ve said it" className="mt-0.5 accent-rose-500" />
                          <span className={done.has(k) ? 'text-slate-500 line-through' : 'text-slate-200'}>
                            {p.text}
                            {p.source && (p.source.url
                              ? <a href={p.source.url} target="_blank" rel="noreferrer" className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] text-sky-400 hover:underline">{p.source.label}<ExternalLink className="w-2.5 h-2.5" /></a>
                              : <span className="ml-1.5 text-[10px] text-slate-500">{p.source.label}</span>)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : <p className="mt-1 text-[11px] text-slate-500">Nothing found for this part — talk about it your way, or skip it.</p>}
                {s.say && <p className="mt-1.5 border-l-2 border-rose-700 pl-2 text-[12px] italic text-slate-400">Say it like: “{s.say}”</p>}
              </div>
            ))}
          </div>

          {data.reelRefs.length > 0 && (
            <div className="rounded-lg border border-slate-800 p-2.5">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-300"><Youtube className="w-3.5 h-3.5 text-red-500" /> Popular Shorts about it — the hooks others used (for ideas, not to copy)</div>
              <ul className="space-y-1">
                {data.reelRefs.map(r => (
                  <li key={r.url} className="flex items-baseline gap-2 text-[12px]">
                    <span className="w-10 shrink-0 text-right tabular-nums text-slate-500">{views(r.views)}</span>
                    <a href={r.url} target="_blank" rel="noreferrer" className="flex-1 text-slate-200 hover:underline">{r.title}</a>
                    <span className="truncate max-w-32 text-[10px] text-slate-500">{r.channel}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.facts?.length > 0 && (
            <details className="rounded-lg border border-slate-800 p-2.5">
              <summary className="cursor-pointer text-[11px] font-semibold text-slate-300">All facts found ({data.facts.length}) — more to talk about, each from its source</summary>
              <ul className="mt-2 space-y-1">
                {data.facts.map((f, i) => (
                  <li key={i} className="flex items-start gap-2 text-[12px] leading-snug text-slate-300">
                    <span className="mt-px w-16 shrink-0 rounded bg-slate-800 px-1 text-center text-[10px] text-slate-400">{f.topic}</span>
                    <span>{f.text}{f.source.url
                      ? <a href={f.source.url} target="_blank" rel="noreferrer" className="ml-1.5 text-[10px] text-sky-400 hover:underline">{f.source.label}</a>
                      : <span className="ml-1.5 text-[10px] text-slate-500">{f.source.label}</span>}</span>
                    <button onClick={() => copy(f.text, `f${i}`)} title="Copy" className="ml-auto text-slate-500 hover:text-white">{copied === `f${i}` ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}</button>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {(data.notes.length > 0 || data.sources.length > 0) && (
            <div className="text-[10px] text-slate-500 space-y-0.5">
              {data.notes.map((n, i) => <p key={i}>• {n}</p>)}
              {data.sources.length > 0 && (
                <p>Sources: {data.sources.map((s, i) => (
                  <React.Fragment key={i}>{i > 0 && ' · '}{s.url ? <a href={s.url} target="_blank" rel="noreferrer" className="text-sky-500 hover:underline">{s.label}</a> : s.label}</React.Fragment>
                ))}</p>
              )}
              <p>Written {new Date(data.builtAt).toLocaleString()} — kept for 2 weeks; “Write again” for a fresh set.</p>
            </div>
          )}
        </>
      )}

      {data && big != null && <RecordingView data={data} at={big} setAt={setBig} done={done} toggle={toggle} />}
    </div>
  );
}

/** Full screen, big text, one part at a time — to glance at while you record (← → to move, Esc to close). */
function RecordingView({ data, at, setAt, done, toggle }: { data: Points; at: number; setAt: (n: number | null) => void; done: Set<string>; toggle: (k: string) => void }) {
  const s = data.sections[at];
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAt(null);
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); setAt(Math.min(data.sections.length - 1, at + 1)); }
      if (e.key === 'ArrowLeft') setAt(Math.max(0, at - 1));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [at, data.sections.length, setAt]);
  if (!s) return null;
  return (
    <div className="fixed inset-0 z-[130] flex flex-col bg-black/95 p-8 text-white">
      <div className="flex items-center gap-3 text-slate-400">
        <span className="text-sm tabular-nums">{at + 1}/{data.sections.length}</span>
        <div className="flex-1 h-1 rounded bg-slate-800"><div className="h-1 rounded bg-rose-500" style={{ width: `${((at + 1) / data.sections.length) * 100}%` }} /></div>
        <button onClick={() => setAt(null)} className="hover:text-white"><X className="w-6 h-6" /></button>
      </div>
      <div className="flex-1 overflow-y-auto py-8 max-w-4xl w-full mx-auto">
        <div className="text-rose-400 text-2xl font-bold">{s.title} <span className="text-slate-500 text-lg font-normal">~{s.seconds}s</span></div>
        {s.id === 'hook' && <ol className="mt-4 space-y-2 text-slate-400 text-xl">{data.hooks.slice(0, 4).map((h, i) => <li key={i}>• {h.text}</li>)}</ol>}
        <ul className="mt-6 space-y-5">
          {s.points.map((p, pi) => {
            const k = `${s.id}:${pi}`;
            return <li key={pi} onClick={() => toggle(k)} className={`cursor-pointer text-4xl leading-tight font-semibold ${done.has(k) ? 'text-slate-600 line-through' : ''}`}>{p.text}</li>;
          })}
        </ul>
        {s.say && <p className="mt-8 text-2xl italic text-slate-400">“{s.say}”</p>}
      </div>
      <div className="flex justify-between">
        <button onClick={() => setAt(Math.max(0, at - 1))} disabled={at === 0} className="flex items-center gap-1 rounded-lg bg-slate-800 px-5 py-3 text-lg disabled:opacity-30"><ChevronLeft className="w-5 h-5" /> Back</button>
        <span className="self-center text-sm text-slate-500">Tap a pointer to tick it off · ← → to move · Esc to close</span>
        <button onClick={() => setAt(Math.min(data.sections.length - 1, at + 1))} disabled={at >= data.sections.length - 1} className="flex items-center gap-1 rounded-lg bg-rose-600 px-5 py-3 text-lg disabled:opacity-30">Next <ChevronRight className="w-5 h-5" /></button>
      </div>
    </div>
  );
}
