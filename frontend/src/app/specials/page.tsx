'use client';
/* eslint-disable @next/next/no-img-element -- TMDB thumbnails */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, ImagePlus, Loader2, PartyPopper, RefreshCw, Search, Wand2 } from 'lucide-react';
import { posterUrl } from '@/lib/ott';
import { langName } from '@/lib/world';
import { MoodSection, SECTION_INFO, openMoodPost } from '@/lib/moods';
import { SPECIAL_TYPES, Special, SpecialCatalogue, SpecialsData, specialPost, specialsApi } from '@/lib/specials';
import { readyApi } from '@/lib/readyPosts';
import { BrandSection, usePersistentState } from '@/components/ott/PostBuilder';
import type { SlideBrand } from '@/components/ott/OttSlides';
import { ReadyEditor, type ReadyRow } from '@/components/ott/ReadyPosts';

const SECTIONS = Object.keys(SECTION_INFO) as MoodSection[];
const NONE = new Map();
const HELP: Record<MoodSection, string> = {
  world: 'Seasons, directors, critics’ lists and themes from every country.',
  ott: 'The same kind of ideas, but every title is streaming in India now.',
  cinema: 'Earlier work of the people behind the films that are in cinemas now or open within 10 days.',
  characters: 'One actor in many roles, and characters of one kind.',
  trends: 'Directors and actors named in today’s film headlines.',
  onthisday: 'Birthdays, remembrance days and films with a round anniversary.',
};
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const shift = (d: string, n: number) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);

function SpecialCard({ s, busy, focus, onPost, onHide }: { s: Special; busy: boolean; focus: boolean; onPost: () => void; onHide: () => void }) {
  const [open, setOpen] = useState(focus);
  return (
    <section className={`min-w-0 rounded-xl border bg-slate-900/60 p-4 ${focus ? 'border-amber-500' : 'border-slate-800'}`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-xs text-amber-300">{s.emoji} {s.kicker}{s.usedOn ? ` · shown ${day(s.usedOn)}` : ''}</div>
          <h2 className="text-lg font-bold leading-snug text-white">{s.heading}</h2>
          <p className="text-xs text-slate-400">{s.sub}</p>
        </div>
        <button onClick={onPost} disabled={busy} className="flex shrink-0 items-center gap-1.5 rounded-md bg-violet-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />} Make post
        </button>
      </div>
      {s.because && <p className="mt-2 text-xs text-slate-300">{s.because} {s.urls.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-0.5 text-slate-400 underline hover:text-white">{i ? 'News' : 'Source'} <ExternalLink className="h-3 w-3" /></a>)}</p>}
      <div className="mt-3 flex gap-1.5 overflow-hidden">
        {s.titles.map(t => <img key={t.id} src={posterUrl(t.posterPath, 'w342') || ''} alt={t.title} title={`${t.title} (${t.year})`} loading="lazy" className="h-24 w-16 shrink-0 rounded object-cover" />)}
      </div>
      <div className="mt-2 flex gap-4 text-xs text-slate-400">
        <button onClick={() => setOpen(v => !v)} aria-expanded={open} className="underline hover:text-white">{open ? 'Hide the titles' : `Show the ${s.titles.length} titles and why`}</button>
        <button onClick={onHide} title="Never show this person or subject again" className="ml-auto underline hover:text-white">Never show this</button>
      </div>
      {open && (
        <ol className="mt-1">
          {s.titles.map((t, i) => (
            <li key={t.id} className="flex gap-2 border-t border-slate-800 py-1.5 text-sm first:border-t-0">
              <span className="w-5 shrink-0 text-center font-bold text-amber-300">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-white">{t.title}</span> <span className="text-xs text-slate-500">{[t.year, langName(t.language), t.stream[0]].filter(Boolean).join(' · ')}</span>
                <span className="block text-[11px] text-slate-400">{t.label}{t.critics ? '' : ' (no critics’ score yet)'}{t.lists.length ? ` · ${t.lists.join(', ')}` : ''}</span>
              </span>
              <span title="Half audience, half critics" className="shrink-0 self-center rounded bg-slate-800 px-1.5 py-0.5 text-xs font-bold text-white">{t.score}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Specials: what is worth posting today — a season, a tribute, a birthday, a director, what critics agree on. Every idea at most once a year. */
export default function SpecialsPage() {
  const [section, setSection] = useState<MoodSection | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [date, setDate] = useState<string | undefined>(undefined);
  const [data, setData] = useState<SpecialsData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<ReadyRow | null>(null);
  const [brand, setBrand] = usePersistentState<SlideBrand>('ott.brand', { handle: '@yourhandle', accent: '#FACC15' });
  const [extraTags, setExtraTags] = usePersistentState<string>('specials.extraTags', '');
  // the stock of ideas
  const [stock, setStock] = useState(false);
  const [type, setType] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [cat, setCat] = useState<SpecialCatalogue | null>(null);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search); const s = p.get('section') as MoodSection | null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- once, from the link that opened the page
    setFocus(p.get('open'));
    setSection(s && SECTIONS.includes(s) ? s : 'world');
  }, []);

  const load = useCallback(async () => {
    if (!section) return null;
    try { const d = await specialsApi.list(section, date); setData(d); setErr(null); return d; }
    catch (e) { setErr((e as Error).message === 'Failed to fetch' ? 'Backend is not reachable. Start it (start.bat) and retry.' : (e as Error).message); return null; }
  }, [section, date]);
  useEffect(() => {
    let live = true; let timer: ReturnType<typeof setTimeout>;
    const tick = async () => { const d = await load(); if (live && d && (d.status.running || !d.ready)) timer = setTimeout(tick, 12000); };
    tick();
    return () => { live = false; clearTimeout(timer); };
  }, [load]);
  useEffect(() => {
    if (!stock) return;
    let stop = false;
    const t = setTimeout(() => { specialsApi.catalogue({ type, search, page }).then(c => { if (!stop) setCat(c); }, e => { if (!stop) setErr((e as Error).message); }); }, 300);
    return () => { stop = true; clearTimeout(t); };
  }, [stock, type, search, page]);

  const makePost = async (s: Special) => {
    setBusy(s.id); setErr(null);
    try { const row = await openMoodPost(specialPost(s), 'world'); if (row) setEditing(row); else setErr('The post could not be made. Try again.'); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  const more = async () => {
    if (!section) return;
    setBusy('more');
    try { const before = data?.specials.length || 0; const d = await specialsApi.more(section); setData(d); setErr(d.specials.length > before ? null : 'No further idea fits this section today. Look in “All ideas” below.'); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  const hide = async (s: Special) => {
    if (!section || !confirm(`Never show this person or subject again?\n\n“${s.heading}”`)) return;
    try { const d = await specialsApi.hide(section, s.id); setData(d); setCat(c => (c ? { ...c, ideas: c.ideas.filter(x => x.id !== s.id) } : c)); } catch (e) { setErr((e as Error).message); }
  };
  const days = useMemo(() => (data ? [-3, -2, -1, 0].map(n => shift(data.today, n)) : []), [data]);

  if (editing) {
    return (
      <div className="p-6">
        <ReadyEditor key={editing.id} desk="world" post={editing} ott={NONE} cinema={NONE} allOtt={[]} allCinema={[]} brand={brand} extraTags={extraTags}
          controlsTop={<BrandSection brand={brand} setBrand={setBrand} extraTags={extraTags} setExtraTags={setExtraTags} carousel={false} hideCover={false} setHideCover={() => undefined} includeOutro setIncludeOutro={() => undefined} />}
          onBack={() => setEditing(null)} onSaved={setEditing}
          onDelete={async () => { if (!confirm(`Delete “${editing.heading}”?`)) return; await readyApi.update(editing.id, { status: 'DISMISSED' }); setEditing(null); }}
          onApprovedOtt={() => undefined} onApprovedCinema={() => undefined} />
      </div>
    );
  }
  const st = data?.status; const today = data && data.date === data.today;
  return (
    <div className="max-w-7xl space-y-4 p-6">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white"><PartyPopper className="h-6 w-6 text-amber-400" /> Specials</h1>
          <p className="text-sm text-slate-400">New every day: seasons, tributes, birthdays, directors and what critics worldwide agree on. The score is half audience (IMDb), half critics (Rotten Tomatoes, Metacritic).{data && data.ideas > 0 ? ` ${data.ideas.toLocaleString('en-IN')} different ideas in stock, ${data.used.toLocaleString('en-IN')} used so far. A used one rests for at least a year.` : ''}</p>
        </div>
        <button onClick={() => specialsApi.refresh().then(load, e => setErr((e as Error).message))} disabled={!!st?.running} className="flex items-center gap-1.5 rounded-md bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-700 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${st?.running ? 'animate-spin' : ''}`} /> Check the news now</button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {SECTIONS.map(s => <button key={s} onClick={() => { if (s === section) return; setSection(s); setData(null); setFocus(null); }} aria-pressed={section === s} className={`rounded-lg px-3 py-1.5 text-sm ${section === s ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{SECTION_INFO[s].label}</button>)}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {days.map(d => <button key={d} onClick={() => setDate(d === data?.today ? undefined : d)} aria-pressed={data?.date === d} className={`rounded-full px-3 py-1 text-sm ${data?.date === d ? 'bg-amber-500 font-semibold text-black' : 'bg-slate-800 text-slate-300 hover:text-white'}`}>{day(d)}{d === data?.today ? ' (today)' : ''}</button>)}
        {data?.seasons.map(s => <span key={s.id} className="rounded-full border border-amber-800 px-2.5 py-1 text-xs text-amber-200">{s.emoji} {s.name} until {day(s.until)}</span>)}
      </div>
      {section && <p className="text-xs text-slate-500">{HELP[section]}</p>}
      {st?.running && st.step && <p className="flex items-center gap-2 text-xs text-amber-200"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {st.step}{st.total > 1 ? `: ${st.done.toLocaleString('en-IN')} of ${st.total.toLocaleString('en-IN')}` : '…'}</p>}
      {st && st.waiting.length > 0 && today && <p className="text-xs text-slate-400">Not confirmed yet, so no tribute: {st.waiting.map(w => `${w.name} (${w.why})`).join(', ')}.</p>}
      {(err || st?.error) && <p className="text-sm text-amber-400">{err || st?.error}</p>}
      {!data && !err ? <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
        : data && !data.specials.length ? <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-300">{!today ? 'Nothing was made for this day.' : !data.ready ? 'The first specials appear once enough credits have been read. This happens only once and continues by itself.' : section === 'trends' ? 'No director or actor with enough good films is in two or more headlines right now.' : section === 'cinema' ? 'Nobody behind the current cinema films has enough good earlier films.' : 'Nothing special for this section today.'}</p>
          : data && <div className="grid items-start gap-4 xl:grid-cols-2">{data.specials.map(s => <SpecialCard key={s.id} s={s} busy={busy === s.id} focus={focus === s.id} onPost={() => makePost(s)} onHide={() => hide(s)} />)}</div>}
      {today && data.ready && <button onClick={more} disabled={busy === 'more'} className="flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-sm font-semibold text-black hover:bg-amber-400 disabled:opacity-50">{busy === 'more' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} 4 more for today</button>}

      <div className="border-t border-slate-800 pt-4">
        <button onClick={() => setStock(v => !v)} aria-expanded={stock} className="text-sm font-semibold text-slate-200 underline hover:text-white">{stock ? 'Hide all ideas' : `All ideas${data?.ideas ? ` (${data.ideas.toLocaleString('en-IN')})` : ''}`}</button>
        {stock && (
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm"><Search className="h-4 w-4 text-slate-500" /><input value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} placeholder="A director, actor, theme, country…" aria-label="Search ideas" className="w-64 bg-transparent outline-none" /></label>
              <select value={type} onChange={e => { setType(e.target.value); setPage(0); }} aria-label="Kind of idea" className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm">
                <option value="">All kinds</option>
                {Object.entries(cat?.types || {}).sort((a, b) => b[1] - a[1]).map(([t, n]) => <option key={t} value={t}>{SPECIAL_TYPES[t] || t} ({n})</option>)}
              </select>
              {cat && <span className="text-xs text-slate-400">{cat.matching.toLocaleString('en-IN')} ideas</span>}
            </div>
            {!cat ? <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p> : <div className="grid items-start gap-4 xl:grid-cols-2">{cat.ideas.map(s => <SpecialCard key={s.id} s={s} busy={busy === s.id} focus={false} onPost={() => makePost(s)} onHide={() => hide(s)} />)}</div>}
            {cat && cat.matching > 24 && (
              <div className="flex items-center gap-2 text-sm">
                <button onClick={() => setPage(p => p - 1)} disabled={!page} className="rounded bg-slate-800 px-3 py-1 disabled:opacity-40">Back</button>
                <span className="text-slate-400">{page + 1} of {Math.ceil(cat.matching / 24)}</span>
                <button onClick={() => setPage(p => p + 1)} disabled={(page + 1) * 24 >= cat.matching} className="rounded bg-slate-800 px-3 py-1 disabled:opacity-40">Next</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
