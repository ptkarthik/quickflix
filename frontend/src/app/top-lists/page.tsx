'use client';
/* eslint-disable @next/next/no-img-element -- TMDB thumbnails */
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkPlus, Check, ExternalLink, ImagePlus, Loader2, Shuffle, Trophy, X } from 'lucide-react';
import { OttRelease, ottApi, posterUrl } from '@/lib/ott';
import { CinemaRelease, cinemaApi } from '@/lib/cinema';
import { langName } from '@/lib/world';
import { MoodSection, SECTION_INFO, openMoodPost } from '@/lib/moods';
import { NO_FILTER, SavedFilter, TOP_SIZES, TopData, TopFilter, TopOptions, TopPost, topApi, topPost } from '@/lib/topLists';
import { Desk, readyApi } from '@/lib/readyPosts';
import { todayIst } from '@/lib/ott';
import { BrandSection, usePersistentState } from '@/components/ott/PostBuilder';
import type { SlideBrand } from '@/components/ott/OttSlides';
import { ReadyEditor, type ReadyRow } from '@/components/ott/ReadyPosts';
import { Sticker, stickerShape } from '@/components/ott/Sticker';

const SECTIONS = Object.keys(SECTION_INFO) as MoodSection[];
const HELP: Record<MoodSection, string> = {
  world: 'Every title on the World desk.', ott: 'Only titles you can stream in India now.', cinema: 'Films in cinemas now. New films have few ratings yet, so these lists are short.',
  characters: 'Only titles where at least two reviewers praise the acting or the people in it.', trends: 'The 80 most looked-up titles that fit your filters right now.', onthisday: 'Titles first released in this month, in any year.',
};
const country = (c: string) => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(c) || c; } catch { return c; } };
const NOW = new Date().getFullYear();
const YEAR_LIST = Array.from({ length: NOW - 1929 }, (_, i) => NOW - i);
/** the newest years one by one, then longer spans; any other year or span is picked in the boxes beside them */
const YEARS: Array<[string, number | null, number | null]> = [['Any year', null, null], ...YEAR_LIST.slice(0, 5).map((y): [string, number, number] => [String(y), y, y]), ['2010s', 2010, 2019], ['2000s', 2000, 2009], ['90s', 1990, 1999], ['80s', 1980, 1989]];
const yearBox = 'rounded-full border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-300';
const chip = (on: boolean) => `rounded-full px-3 py-1 text-sm ${on ? 'bg-emerald-500 font-semibold text-black' : 'bg-slate-800 text-slate-300 hover:text-white'}`;

/** the most used values as buttons, the rest in a list */
function Choices({ label, all, on, first, name, onToggle }: { label: string; all: Array<{ value: string; n: number }>; on: string[]; first: number; name: (v: string) => string; onToggle: (v: string) => void }) {
  const shown = [...all.slice(0, first), ...all.slice(first).filter(x => on.includes(x.value))]; const rest = all.filter(x => !shown.includes(x));
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-20 shrink-0 text-xs text-slate-400">{label}</span>
      {shown.map(x => <button key={x.value} onClick={() => onToggle(x.value)} aria-pressed={on.includes(x.value)} title={`${x.n.toLocaleString('en-IN')} titles`} className={chip(on.includes(x.value))}>{name(x.value)}</button>)}
      {rest.length > 0 && <select value="" onChange={e => e.target.value && onToggle(e.target.value)} aria-label={`More: ${label}`} className="rounded-full border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-300"><option value="">More…</option>{rest.map(x => <option key={x.value} value={x.value}>{name(x.value)} ({x.n})</option>)}</select>}
    </div>
  );
}

function PostCard({ p, busy, onPost }: { p: TopPost; busy: boolean; onPost: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <div className="flex items-start gap-3">
        <div className="shrink-0"><Sticker text={`TOP|${p.size}`} shape={stickerShape('auto', p.id)!} size={58} /></div>
        <div className="min-w-0 flex-1">
          <div className="text-xs text-emerald-300">{p.emoji} {p.angleName}</div>
          <h2 className="text-lg font-bold leading-snug text-white">{p.heading}</h2>
          {p.sub && <p className="text-xs text-slate-400">{p.sub}</p>}
        </div>
        <button onClick={onPost} disabled={busy} className="flex shrink-0 items-center gap-1.5 rounded-md bg-violet-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />} Make post
        </button>
      </div>
      <div className="mt-3 flex gap-1.5 overflow-hidden">{p.titles.map(t => <img key={t.id} src={posterUrl(t.posterPath, 'w342') || ''} alt={t.title} title={`${t.title} (${t.year})`} loading="lazy" className="h-24 w-16 shrink-0 rounded object-cover" />)}</div>
      <button onClick={() => setOpen(v => !v)} aria-expanded={open} className="mt-2 text-xs text-slate-400 underline hover:text-white">{open ? 'Hide the titles' : `Show the ${p.titles.length} titles and why`}</button>
      {open && (
        <ol className="mt-1">
          {p.titles.map((t, i) => (
            <li key={t.id} className="flex gap-2 border-t border-slate-800 py-1.5 text-sm first:border-t-0">
              <span className="w-5 shrink-0 text-center font-bold text-emerald-300">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-white">{t.title}</span> <span className="text-xs text-slate-500">{[t.year, langName(t.language), t.stream[0]].filter(Boolean).join(' · ')}</span>
                <span className="block text-[11px] text-slate-400">{t.parts.join(' · ')}{t.critics ? '' : ' (no critics’ score yet)'}</span>
                {t.listed.length > 0 && <span className="block truncate text-[11px] text-slate-500">Named by: {t.listed.join(', ')}</span>}
              </span>
              <span title="All sources together, out of 100" className="shrink-0 self-center rounded bg-slate-800 px-1.5 py-0.5 text-xs font-bold text-white">{t.score}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Top lists: choose filters, get many ready-made Top 5 / 7 / 10 posts ranked from every source the app can read. */
export default function TopListsPage() {
  const [section, setSection] = useState<MoodSection | null>(null);
  const [f, setF] = useState<TopFilter>(NO_FILTER);
  const [size, setSize] = useState<number>(7);
  const [round, setRound] = useState(0);
  const [options, setOptions] = useState<TopOptions | null>(null);
  const [data, setData] = useState<TopData | null>(null);
  const [saved, setSaved] = useState<SavedFilter[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; desk: Desk } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ row: ReadyRow; desk: Desk } | null>(null);
  const [ott, setOtt] = useState<OttRelease[]>([]);
  const [cinema, setCinema] = useState<CinemaRelease[]>([]);
  const [brand, setBrand] = usePersistentState<SlideBrand>('ott.brand', { handle: '@yourhandle', accent: '#FACC15' });
  const [extraTags, setExtraTags] = usePersistentState<string>('toplists.extraTags', '');

  useEffect(() => {
    const p = new URLSearchParams(window.location.search); const s = p.get('section') as MoodSection | null; const n = Number(p.get('n'));
    let from: Partial<TopFilter> = {}; try { from = JSON.parse(p.get('f') || '{}') as Partial<TopFilter>; } catch { /* a broken link opens without filters */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- once, from the link that opened the page
    setF({ ...NO_FILTER, ...from }); if ((TOP_SIZES as readonly number[]).includes(n)) setSize(n);
    setSection(s && SECTIONS.includes(s) ? s : 'world');
    topApi.filters().then(setSaved, () => null);
  }, []);
  const change = (x: Partial<TopFilter>) => { setF(o => ({ ...o, ...x })); setRound(0); setNote(null); };
  const flip = (k: 'languages' | 'genres', v: string, most: number) => change({ [k]: f[k].includes(v) ? f[k].filter(x => x !== v) : [...f[k], v].slice(-most) });

  useEffect(() => {
    if (!section) return;
    let stop = false;
    topApi.options(section, f.kind).then(o => { if (!stop) setOptions(o); }, () => null);
    return () => { stop = true; };
  }, [section, f.kind]);

  const chosen = f.languages.length + f.genres.length > 0 || !!f.platform || !!f.country || !!f.yearFrom || !!f.yearTo || section === 'cinema' || section === 'trends' || section === 'onthisday';
  const turn = useRef(0);
  const load = useCallback(async () => {
    if (!section || !chosen) return null;
    const mine = ++turn.current;
    try { const d = await topApi.make({ section, filter: f, size, round }); if (mine !== turn.current) return null; setData(d); setErr(null); return d; }
    catch (e) { if (mine === turn.current) setErr((e as Error).message === 'Failed to fetch' ? 'Backend is not reachable. Start it (start.bat) and retry.' : (e as Error).message); return null; }
  }, [section, f, size, round, chosen]);
  useEffect(() => {
    let live = true; let timer: ReturnType<typeof setTimeout>;
    // while channels and reviews are still being read, the ranking gets better by itself
    const tick = async () => { const d = await load(); if (live && d?.reading) timer = setTimeout(tick, 6000); };
    timer = setTimeout(tick, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [load]);

  const mine = useMemo(() => saved.filter(s => s.section === section), [saved, section]);
  const same = (a: TopFilter, b: TopFilter) => JSON.stringify([a.kind, [...a.languages].sort(), [...a.genres].sort(), a.platform, a.country, a.yearFrom, a.yearTo]) === JSON.stringify([b.kind, [...b.languages].sort(), [...b.genres].sort(), b.platform, b.country, b.yearFrom, b.yearTo]);
  const isSaved = mine.find(s => same(s.filter, f));
  const act = async (id: string, go: () => Promise<void>) => { setBusy(id); setErr(null); try { await go(); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); } };
  const makePost = (p: TopPost) => act(p.id, async () => {
    if (p.desk === 'cinema' && !cinema.length) { const [c, o] = await Promise.all([cinemaApi.list(), ottApi.list({})]); setCinema(c); setOtt(o); }
    const row = await openMoodPost(topPost(p), p.desk);
    if (!row) { setErr('The post could not be made. Try again.'); return; }
    await topApi.made([p.id]).catch(() => null);
    setEditing({ row, desk: p.desk });
  });
  const keepAll = () => act('all', async () => {
    if (!data?.posts.length) return;
    const desk = data.posts[0].desk; const n = data.posts.length;
    await readyApi.sync(desk, { today: todayIst(), posts: data.posts.map(topPost) });
    await topApi.made(data.posts.map(p => p.id));
    setNote({ text: `${n} posts are saved under Ready-made posts, in the group “My filters”. Here are new ones.`, desk });
    setRound(r => r + 1);
  });

  const ottById = useMemo(() => new Map(ott.map(r => [r.id, r])), [ott]);
  const cinemaById = useMemo(() => new Map(cinema.map(r => [r.id, r])), [cinema]);
  if (editing) {
    const { row, desk } = editing; const back = () => { setEditing(null); load(); };
    return (
      <div className="p-6">
        <ReadyEditor key={row.id} desk={desk} post={row} ott={ottById} cinema={cinemaById} allOtt={ott} allCinema={cinema} brand={brand} extraTags={extraTags}
          controlsTop={<BrandSection brand={brand} setBrand={setBrand} extraTags={extraTags} setExtraTags={setExtraTags} carousel={false} hideCover={false} setHideCover={() => undefined} includeOutro setIncludeOutro={() => undefined} />}
          onBack={back} onSaved={r => setEditing({ row: r, desk })}
          onDelete={async () => { if (!confirm(`Delete “${row.heading}”?`)) return; await readyApi.update(row.id, { status: 'DISMISSED' }); back(); }}
          onApprovedOtt={r => setOtt(xs => xs.map(x => (x.id === r.id ? r : x)))} onApprovedCinema={r => setCinema(xs => xs.map(x => (x.id === r.id ? r : x)))} />
      </div>
    );
  }
  const shown = chosen ? data : null; const d = shown && shown.section === section && shown.size === size && same(shown.filter, f) ? shown : null; // never old results under new filters
  const names = (type: string) => d?.lists.filter(l => l.type === type) || [];
  return (
    <div className="max-w-7xl space-y-4 p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-white"><Trophy className="h-6 w-6 text-emerald-400" /> Top lists</h1>
        <p className="text-sm text-slate-400">Choose filters and get ready-made Top 5, 7 or 10 posts. The ranking joins IMDb, Rotten Tomatoes, Metacritic, newspapers’ reviews and the lists of film channels and their viewers.</p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {SECTIONS.map(s => <button key={s} onClick={() => { if (s === section) return; setSection(s); setData(null); setOptions(null); setRound(0); setNote(null); if (s === 'cinema') setF(o => ({ ...o, kind: 'movie', platform: '', country: '', yearFrom: null, yearTo: null })); }} aria-pressed={section === s} className={`rounded-lg px-3 py-1.5 text-sm ${section === s ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{s === 'ott' ? '📺 Streaming in India' : SECTION_INFO[s].label}</button>)}
      </div>
      {section && <p className="text-xs text-slate-500">{HELP[section]}</p>}

      {mine.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="w-20 shrink-0 text-xs text-slate-400">My filters</span>
          {mine.map(s => (
            <span key={s.id} className={`flex items-center rounded-full text-sm ${isSaved?.id === s.id ? 'bg-emerald-500 font-semibold text-black' : 'bg-slate-800 text-slate-200'}`}>
              <button onClick={() => { setF(s.filter); setSize(s.size); setRound(0); setNote(null); }} className="py-1 pl-3 pr-1">{s.name}</button>
              <button onClick={() => { if (confirm(`Forget the filter “${s.name}”? Posts made from it stay.`)) topApi.forget(s.id).then(setSaved, e => setErr((e as Error).message)); }} aria-label={`Forget ${s.name}`} className="py-1 pl-0.5 pr-2 opacity-60 hover:opacity-100"><X className="h-3.5 w-3.5" /></button>
            </span>
          ))}
        </div>
      )}
      <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        {section !== 'cinema' && <div className="flex flex-wrap items-center gap-1.5"><span className="w-20 shrink-0 text-xs text-slate-400">What</span>{(['movie', 'tv'] as const).map(k => <button key={k} onClick={() => { if (k !== f.kind) change({ kind: k, genres: [] }); }} aria-pressed={f.kind === k} className={chip(f.kind === k)}>{k === 'movie' ? 'Movies' : 'Series'}</button>)}</div>}
        {!options && <p className="flex items-center gap-2 text-xs text-slate-400"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading languages and genres…</p>}
        {options && <>
          <Choices label="Language" all={options.languages} on={f.languages} first={10} name={langName} onToggle={v => flip('languages', v, 6)} />
          <Choices label="Genre" all={options.genres} on={f.genres} first={14} name={v => v} onToggle={v => flip('genres', v, 3)} />
          {section !== 'cinema' && <Choices label="Streaming on" all={options.platforms} on={f.platform ? [f.platform] : []} first={6} name={v => v} onToggle={v => change({ platform: f.platform === v ? '' : v })} />}
          {section !== 'cinema' && <Choices label="Country" all={options.countries} on={f.country ? [f.country] : []} first={0} name={country} onToggle={v => change({ country: f.country === v ? '' : v })} />}
        </>}
        {section !== 'cinema' && <div className="flex flex-wrap items-center gap-1.5"><span className="w-20 shrink-0 text-xs text-slate-400">Year</span>{YEARS.map(([l, yearFrom, yearTo]) => { const on = f.yearFrom === yearFrom && f.yearTo === yearTo; return <button key={l} onClick={() => change({ yearFrom, yearTo })} aria-pressed={on} className={chip(on)}>{l}</button>; })}
          <select value={f.yearFrom && f.yearFrom === f.yearTo ? f.yearFrom : ''} onChange={e => { const y = Number(e.target.value) || null; change({ yearFrom: y, yearTo: y }); }} aria-label="One exact year" className={yearBox}><option value="">One year…</option>{YEAR_LIST.map(y => <option key={y} value={y}>{y}</option>)}</select>
          <span className="flex items-center gap-1.5 text-xs text-slate-400">or from
            <select value={f.yearFrom ?? ''} onChange={e => { const y = Number(e.target.value) || null; change({ yearFrom: y, yearTo: y && f.yearTo && f.yearTo < y ? y : f.yearTo }); }} aria-label="From year" className={yearBox}><option value="">any</option>{YEAR_LIST.map(y => <option key={y} value={y}>{y}</option>)}</select> to
            <select value={f.yearTo ?? ''} onChange={e => { const y = Number(e.target.value) || null; change({ yearTo: y, yearFrom: y && f.yearFrom && f.yearFrom > y ? y : f.yearFrom }); }} aria-label="To year" className={yearBox}><option value="">any</option>{YEAR_LIST.map(y => <option key={y} value={y}>{y}</option>)}</select>
          </span></div>}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="w-20 shrink-0 text-xs text-slate-400">How many</span>
          {TOP_SIZES.map(n => <button key={n} onClick={() => { setSize(n); setRound(0); }} aria-pressed={size === n} className={chip(size === n)}>Top {n}</button>)}
          {chosen && !isSaved && <button onClick={() => section && act('save', async () => { setSaved(await topApi.save({ section, name: '', filter: f, size })); })} disabled={busy === 'save'} className="ml-auto flex items-center gap-1.5 rounded-md bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-700"><BookmarkPlus className="h-4 w-4" /> Save this filter</button>}
        </div>
        {f.genres.length > 1 && <p className="text-xs text-slate-500">With more than one genre, a title must have all of them.</p>}
      </div>

      {err && <p className="text-sm text-amber-400">{err}</p>}
      {note && <p className="flex flex-wrap items-center gap-2 text-sm text-emerald-300"><Check className="h-4 w-4" /> {note.text} <Link href={note.desk === 'cinema' ? '/cinema' : '/world'} className="underline hover:text-white">Open the {note.desk === 'cinema' ? 'Cinema' : 'World'} page</Link></p>}
      {!chosen ? <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-300">Pick a language or a genre to start, for example Tamil and Crime.</p>
        : !d ? !err && <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> Ranking…</p> : <>
          <div className="space-y-1 text-sm text-slate-300">
            <p><b className="text-white">{d.what}</b>: {d.matching.toLocaleString('en-IN')} titles ranked, {d.possible.toLocaleString('en-IN')} different posts possible.{d.unrated ? ` ${d.unrated} more have too few ratings, or only one source, to judge them fairly.` : ''}</p>
            {d.reading && <p className="flex items-center gap-2 text-xs text-emerald-200"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {d.reading.step}{d.reading.total > 1 ? `: ${d.reading.done} of ${d.reading.total}` : '…'} The order can still change a little.</p>}
            <details className="text-xs text-slate-400">
              <summary className="cursor-pointer hover:text-white">Where the ranking comes from</summary>
              <ul className="mt-1 space-y-1 pl-4">
                <li>IMDb and TMDB for every title. Rotten Tomatoes for {d.read.rt}, Metacritic for {d.read.meta}.</li>
                <li>Newspapers’ and film sites’ ratings for {d.read.reviews} titles, from {d.read.outlets} outlets.</li>
                <li>YouTube: {!d.sources.youtube ? 'needs YT_API_KEY in backend/.env.' : names('youtube').length ? <>{names('youtube').length} channels and their viewers: {names('youtube').map((l, i) => <React.Fragment key={l.url}>{i ? ', ' : ''}<a href={l.url} target="_blank" rel="noreferrer" title={l.title} className="underline hover:text-white">{l.name}</a></React.Fragment>)}</> : 'no list of these titles found.'}</li>
                <li>Articles: {names('news').length ? names('news').map((l, i) => <React.Fragment key={l.url}>{i ? ', ' : ''}<a href={l.url} target="_blank" rel="noreferrer" title={l.title} className="inline-flex items-center gap-0.5 underline hover:text-white">{l.name} <ExternalLink className="h-3 w-3" /></a></React.Fragment>) : 'no list of these titles found.'}</li>
                <li>Reddit: {d.sources.reddit ? names('reddit').length ? names('reddit').map(l => l.name).join(', ') : 'no list of these titles found.' : 'not connected. It answers only registered apps: add REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET to backend/.env.'}</li>
              </ul>
            </details>
          </div>
          {d.posts.length ? <>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setRound(r => r + 1)} className="flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500"><Shuffle className="h-4 w-4" /> Other headings</button>
              <button onClick={keepAll} disabled={busy === 'all'} title={d.reading ? 'Reviews are still being read: the order can change a little until that is done' : undefined} className="flex items-center gap-1.5 rounded-md bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-700 disabled:opacity-50">{busy === 'all' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Put all {d.posts.length} in Ready-made posts</button>
            </div>
            <div className="grid items-start gap-4 xl:grid-cols-2">{d.posts.map(p => <PostCard key={p.id} p={p} busy={busy === p.id} onPost={() => makePost(p)} />)}</div>
          </> : <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-300">{d.sizes.length ? `Not enough titles for a Top ${size}. A Top ${Math.max(...d.sizes)} works.` : d.matching ? `Only ${d.matching} ${d.matching === 1 ? 'title has' : 'titles have'} enough ratings, and fewer than 5 of them are rated well enough for a list. ${d.reading ? 'More reviews are being read now.' : 'Take a filter away.'}` : 'No title fits these filters. Take one away.'}</p>}
        </>}
    </div>
  );
}
