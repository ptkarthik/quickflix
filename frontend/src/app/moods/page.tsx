'use client';
/* eslint-disable @next/next/no-img-element -- TMDB thumbnails */
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Drama, ExternalLink, Film, ImagePlus, Loader2, Sparkles, Tv } from 'lucide-react';
import { OttRelease, ottApi, posterUrl } from '@/lib/ott';
import { CinemaRelease, cinemaApi } from '@/lib/cinema';
import { langName } from '@/lib/world';
import { WORLD_LANGS, readyApi } from '@/lib/readyPosts';
import { MoodData, MoodList, MoodSection, MoodTitle, SECTION_INFO, WEEK, moodPost, moodsApi, openMoodPost } from '@/lib/moods';
import { SpecialsStrip } from '@/components/specials/SpecialsStrip';
import { BrandSection, usePersistentState } from '@/components/ott/PostBuilder';
import type { SlideBrand } from '@/components/ott/OttSlides';
import { ReadyEditor, type ReadyRow } from '@/components/ott/ReadyPosts';

const SECTIONS = Object.keys(SECTION_INFO) as MoodSection[];

function TitleRow({ t, n }: { t: MoodTitle; n: number }) {
  const ratings = [t.imdb != null && `IMDb ${t.imdb.toFixed(1)}`, t.rt != null && `🍅 ${t.rt}%`, t.meta != null && `Metacritic ${t.meta}`].filter(Boolean).join(' · ');
  return (
    <li className="flex gap-3 border-t border-slate-800 py-3 first:border-t-0">
      <span className="w-5 shrink-0 pt-1 text-center font-bold text-violet-300">{n}</span>
      {t.posterPath ? <img src={posterUrl(t.posterPath, 'w342') || ''} alt="" loading="lazy" className="h-24 w-16 shrink-0 rounded object-cover" /> : <span className="h-24 w-16 shrink-0 rounded bg-slate-800" />}
      <div className="min-w-0 space-y-1">
        <div className="font-semibold text-white">{t.title} <span className="text-xs font-normal text-slate-500">{[t.year, langName(t.language), t.platform].filter(Boolean).join(' · ')}</span></div>
        <p className="text-sm text-slate-300">{t.story}</p>
        <p className="text-sm font-medium text-violet-200">{t.why}</p>
        {t.inNews && <p className="text-xs text-rose-300">In the news: {t.inNews}</p>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
          {ratings && <span>{ratings}</span>}
          {t.critics.length > 0 && <span>Reviews: {t.critics.slice(0, 3).join(', ')}{t.critics.length > 3 ? ` +${t.critics.length - 3}` : ''}</span>}
          {t.url && <a href={t.url} target="_blank" rel="noreferrer" className="flex items-center gap-0.5 hover:text-white">Read them <ExternalLink className="h-3 w-3" /></a>}
          <Link href={`/characters?kind=${t.kind}&id=${t.tmdbId}`} className="flex items-center gap-0.5 hover:text-white"><Drama className="h-3 w-3" /> Characters</Link>
        </div>
      </div>
    </li>
  );
}

function MoodCard({ m, busy, focus, onPost }: { m: MoodList; busy: boolean; focus: boolean; onPost: () => void }) {
  const [all, setAll] = useState(false);
  const titles = all ? m.titles : m.titles.slice(0, 5);
  return (
    <section id={`mood-${m.id}`} className={`rounded-xl border bg-slate-900/60 p-4 ${focus ? 'border-violet-500' : 'border-slate-800'}`}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-xs text-violet-300">{m.emoji} {m.kicker}</div>
          <h2 className="text-lg font-bold text-white">{m.heading.replace('{n} ', '')}</h2>
          <p className="text-xs text-slate-500">Reviewers’ words: {m.words.join(', ')}</p>
        </div>
        <button onClick={onPost} disabled={busy} className="flex items-center gap-1.5 rounded-md bg-violet-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />} Make post
        </button>
      </div>
      <ol className="mt-2">{titles.map((t, i) => <TitleRow key={t.id} t={t} n={i + 1} />)}</ol>
      {m.titles.length > 5 && <button onClick={() => setAll(v => !v)} className="text-xs text-slate-400 underline hover:text-white">{all ? 'Show fewer' : `Show ${m.titles.length - 5} more`}</button>}
    </section>
  );
}

/** Moods: a watchlist for every weekday, per section, backed by what reviewers agree on — each one a ready-made post. */
export default function MoodsPage() {
  const [section, setSection] = useState<MoodSection | null>(null);
  const [day, setDay] = useState<number | null>(null);
  const [kindPick, setKindPick] = useState<'movie' | 'tv' | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [language, setLanguage] = useState('');
  const [data, setData] = useState<MoodData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<ReadyRow | null>(null);
  const [ott, setOtt] = useState<OttRelease[]>([]);
  const [cinema, setCinema] = useState<CinemaRelease[]>([]);
  const [brand, setBrand] = usePersistentState<SlideBrand>('ott.brand', { handle: '@yourhandle', accent: '#FACC15' });
  const [extraTags, setExtraTags] = usePersistentState<string>('moods.extraTags', '');

  // opened from a section's strip: ?section=cinema&mood=friday-fright, or ?section=world&kind=tv
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const s = p.get('section') as MoodSection | null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- once, from the link that opened the page
    setFocus(p.get('mood'));
    const k = p.get('kind'); if (k === 'movie' || k === 'tv') setKindPick(k);
    setSection(s && SECTIONS.includes(s) ? s : 'world');
  }, []);

  const load = useCallback(async () => {
    if (!section) return null;
    try { const d = await moodsApi.list(section, { language }); setData(d); setErr(null); return d; } catch (e) { setErr((e as Error).message === 'Failed to fetch' ? 'Backend is not reachable. Start it (start.bat) and retry.' : (e as Error).message); return null; }
  }, [section, language]);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    // while reviews are still being read, the lists keep filling up
    const tick = async () => { const d = await load(); if (live && d?.status.running) timer = setTimeout(tick, 15000); };
    tick();
    return () => { live = false; clearTimeout(timer); };
  }, [load]);

  const shownDay = day ?? data?.moods.find(m => m.id === focus)?.day ?? data?.day ?? 1;
  // a mood opened from a section's strip decides films or series, until you press the switch
  const kind = section === 'cinema' ? 'movie' : kindPick ?? data?.moods.find(m => m.id === focus)?.kind ?? 'movie';
  // only moods that have titles are shown
  const filled = useMemo(() => (data?.moods || []).filter(m => m.titles.length && m.kind === kind), [data, kind]);
  const moods = filled.filter(m => m.day === shownDay);
  const otherDays = WEEK.filter(w => filled.some(m => m.day === w.day));
  const titlesOf = (k: 'movie' | 'tv') => new Set((data?.moods || []).filter(m => m.kind === k).flatMap(m => m.titles.map(t => t.id))).size;
  const desk = SECTION_INFO[section || 'world'].desk;

  const makePost = async (m: MoodList) => {
    if (!data || !section) return;
    setBusy(m.id);
    setErr(null);
    try {
      if (desk === 'ott' && !ott.length) setOtt(await ottApi.list({}));
      if (desk === 'cinema') { if (!cinema.length) setCinema(await cinemaApi.list()); if (!ott.length) setOtt(await ottApi.list({})); }
      const row = await openMoodPost(moodPost(m, section, data.week, data.today, language), desk);
      if (row) setEditing(row); else setErr('The post could not be made — try again.');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const ottById = useMemo(() => new Map(ott.map(r => [r.id, r])), [ott]);
  const cinemaById = useMemo(() => new Map(cinema.map(r => [r.id, r])), [cinema]);
  if (editing) {
    return (
      <div className="p-6">
        <ReadyEditor key={editing.id} desk={desk} post={editing} ott={ottById} cinema={cinemaById} allOtt={ott} allCinema={cinema} brand={brand} extraTags={extraTags}
          controlsTop={<BrandSection brand={brand} setBrand={setBrand} extraTags={extraTags} setExtraTags={setExtraTags} carousel={false} hideCover={false} setHideCover={() => undefined} includeOutro setIncludeOutro={() => undefined} />}
          onBack={() => setEditing(null)} onSaved={setEditing}
          onDelete={async () => { if (!confirm(`Delete “${editing.heading}”?`)) return; await readyApi.update(editing.id, { status: 'DISMISSED' }); setEditing(null); }}
          onApprovedOtt={r => setOtt(xs => xs.map(x => (x.id === r.id ? r : x)))} onApprovedCinema={r => setCinema(xs => xs.map(x => (x.id === r.id ? r : x)))} />
      </div>
    );
  }

  const st = data?.status;
  return (
    <div className="max-w-7xl space-y-4 p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-white"><Sparkles className="h-6 w-6 text-violet-400" /> Moods</h1>
        <p className="text-sm text-slate-400">What to watch on each day of the week. A title gets in only when its ratings are good and several reviewers describe it the same way.</p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {SECTIONS.map(s => <button key={s} onClick={() => { if (s === section) return; setSection(s); setData(null); setFocus(null); }} className={`rounded-lg px-3 py-1.5 text-sm ${section === s ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{SECTION_INFO[s].label}</button>)}
      </div>
      {section && <SpecialsStrip key={section} section={section} />}
      {section && section !== 'cinema' && (
        <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5" role="group" aria-label="Films or series">
          {([['movie', 'Films', Film], ['tv', 'Series', Tv]] as const).map(([k, label, Icon]) => (
            <button key={k} onClick={() => setKindPick(k)} aria-pressed={kind === k} className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-sm ${kind === k ? 'bg-violet-600 font-semibold text-white' : 'text-slate-300 hover:text-white'}`}>
              <Icon className="h-4 w-4" /> {label}{data ? <span className="text-xs opacity-70">{titlesOf(k)}</span> : null}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {WEEK.map(w => (
          <button key={w.day} onClick={() => { setDay(w.day); setFocus(null); }} className={`rounded-full px-3 py-1 text-sm ${shownDay === w.day ? 'bg-violet-500 font-semibold text-white' : 'bg-slate-800 text-slate-300 hover:text-white'} ${data && !otherDays.includes(w) ? 'opacity-50' : ''}`}>
            {w.label}{data?.day === w.day ? ' (today)' : ''}
          </button>
        ))}
        <select value={language} onChange={e => setLanguage(e.target.value)} aria-label="Language" className="ml-auto rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm">
          <option value="">All languages</option>
          {WORLD_LANGS.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
        </select>
      </div>
      {section && <p className="text-xs text-slate-500">{SECTION_INFO[section].help}</p>}
      {st?.running && st.total > 0 && <p className="flex items-center gap-2 text-xs text-violet-200"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading reviews: {st.done} of {st.total} titles. Lists fill up as it goes.</p>}
      {err && <p className="text-sm text-amber-400">{err}</p>}
      {!data && !err ? <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
        : data && !moods.length ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-300">
            <p>No {kind === 'tv' ? 'series' : 'film'} here has enough reviewers saying the same thing for {WEEK.find(w => w.day === shownDay)?.label} yet{st?.running ? ' — reviews are still being read' : ''}.</p>
            {otherDays.length > 0 && <p className="mt-2 flex flex-wrap items-center gap-1.5">Days with a list: {otherDays.map(w => <button key={w.day} onClick={() => { setDay(w.day); setFocus(null); }} className="rounded-full bg-violet-600 px-2.5 py-0.5 text-xs font-semibold text-white hover:bg-violet-500">{w.label}</button>)}</p>}
          </div>
        ) : <div className="grid items-start gap-4 xl:grid-cols-3">{moods.map(m => <MoodCard key={`${section}${m.id}`} m={m} busy={busy === m.id} focus={focus === m.id} onPost={() => makePost(m)} />)}</div>}
    </div>
  );
}
