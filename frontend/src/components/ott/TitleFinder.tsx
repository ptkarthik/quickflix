'use client';
/* eslint-disable @next/next/no-img-element */
import React, { useEffect, useMemo, useState } from 'react';
import { Check, Filter, Loader2, Plus, Search, X } from 'lucide-react';
import { OttRelease, addDays, fmtRange, languageLabel, posterUrl, todayIst } from '@/lib/ott';
import { CinemaRelease } from '@/lib/cinema';
import { RatingBy, WorldFacets, WorldTitle, awardLabel, langName as worldLangName, ratingLabel, worldApi } from '@/lib/world';
import { PostItem, cinemaPostItem, worldPostItem } from '@/lib/postDomain';
import type { FindStart } from '@/lib/topLists';
import { Desk, ScoreMap, deskScope, fetchScores, scoreKey, usable, worldScope } from '@/lib/readyPosts';

const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-slate-200';
const PAGE = 24;

/**
 * Find titles for a post: starts inside what the post is about (its genre / language / list), best-rated first,
 * with search + filters (language, genre, years, rating, sort…). Untick "Only …" to search everything on the desk.
 */
export function TitleFinder({ desk, templateId, windowFrom, windowTo, inPost, onAdd, ott = [], cinema = [], onlyApproved = false, onRemove, wide = false, ready, sure, start }: {
  /** World: the filters the post was made from (they may arrive a moment later) */
  start?: FindStart;
  desk: Desk;
  templateId: string;
  windowFrom?: string | null;
  windowTo?: string | null;
  inPost: string[];
  onAdd: (it: PostItem) => void;
  ott?: OttRelease[];
  cinema?: CinemaRelease[];
  /** the classic builders post approved titles only */
  onlyApproved?: boolean;
  /** a title that's on the post can be unticked here */
  onRemove?: (id: string) => void;
  /** starts with every title, not only the ones the post is about */
  wide?: boolean;
  /** the titles in your ready-made posts: the list starts with those */
  ready?: Set<string>;
  /** is it confirmed? (others are marked) */
  sure?: (id: string) => boolean;
}) {
  return desk === 'world'
    ? <WorldFinder key={start ? 'own' : 'any'} start={start} templateId={templateId} inPost={inPost} onAdd={onAdd} onRemove={onRemove} />
    : <DeskFinder desk={desk} templateId={templateId} windowFrom={windowFrom} windowTo={windowTo} inPost={inPost} onAdd={onAdd} rows={desk === 'ott' ? ott : (cinema as unknown as OttRelease[])} onlyApproved={onlyApproved} onRemove={onRemove} wide={wide} ready={ready} sure={sure} />;
}

function Row({ poster, title, sub, score, warn, added, onAdd, onRemove }: { onRemove?: () => void; poster: string | null; title: string; sub: string; score?: string; warn?: string; added: boolean; onAdd: () => void }) {
  return (
    <li className={`flex items-center gap-2 rounded-md px-1.5 py-1 ${added ? 'bg-indigo-600/15' : 'hover:bg-slate-800/70'}`}>
      {poster ? <img src={posterUrl(poster, 'w342') || ''} alt="" className="h-12 w-8 shrink-0 rounded object-cover" /> : <span className="h-12 w-8 shrink-0 rounded bg-slate-800" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-slate-100">{title}</span>
        <span className="block truncate text-[10px] text-slate-500">{sub}</span>
      </span>
      {score && <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">{score.startsWith('🍅') ? score : `⭐ ${score}`}</span>}
      {warn && <span className="shrink-0 rounded bg-amber-500/20 px-1 text-[9px] text-amber-300">{warn}</span>}
      <button onClick={added && onRemove ? onRemove : onAdd} disabled={added && !onRemove} aria-pressed={added} aria-label={`${added ? (onRemove ? 'Remove' : 'On the post') : 'Add'}: ${title}`} title={added ? (onRemove ? 'On the post: click to remove it' : 'Already on the post') : 'Add to the post'}
        className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold ${added ? 'text-emerald-300' : 'bg-indigo-600 text-white hover:bg-indigo-500'}`}>
        {added ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
      </button>
    </li>
  );
}

// ───────────────────────── World: the whole database, server-side ─────────────────────────

function WorldFinder({ templateId, inPost, onAdd, onRemove, start }: { onRemove?: (id: string) => void; start?: FindStart; templateId: string; inPost: string[]; onAdd: (it: PostItem) => void }) {
  const scope = useMemo(() => worldScope(templateId), [templateId]);
  const baseKind = scope?.filter.kind || 'movie';
  const [onlyScope, setOnlyScope] = useState(!!scope);
  const [kind, setKind] = useState<'movie' | 'tv'>((start?.kind || baseKind) === 'tv' ? 'tv' : 'movie');
  /** the post has filters of its own (language, year…): the list starts with them */
  const own = !!start && !!(start.language || start.genre || start.yearFrom || start.yearTo || start.country || start.provider);
  const [country, setCountry] = useState(start?.country || '');
  const [provider, setProvider] = useState(start?.provider || '');
  const [q, setQ] = useState('');
  const [lang, setLang] = useState(start?.language || '');
  const [genre, setGenre] = useState(start?.genre || '');
  const [yearFrom, setYearFrom] = useState(start?.yearFrom || '');
  const [yearTo, setYearTo] = useState(start?.yearTo || '');
  const [minRating, setMinRating] = useState('');
  /** '' = the list's own minimum (or 200 when searching everything) */
  const [minVotes, setMinVotes] = useState('');
  /** '' = the list's own order (gem / IMDb / RT / best rated) */
  const [sort, setSort] = useState('');
  const [notApproved, setNotApproved] = useState(true);
  const [gems, setGems] = useState(false);
  /** '' | imdb | rt — one rating source only */
  const [ratedBy, setRatedBy] = useState('');
  const [awarded, setAwarded] = useState(false);
  /** how well known: '' any · 'rare' ≤20K IMDb votes · 'lesser' ≤100K */
  const [fame, setFame] = useState('');
  const [facets, setFacets] = useState<WorldFacets | null>(null);
  /** `outside`: nothing inside the filters has that name, so these come from all titles */
  const [res, setRes] = useState<{ total: number; items: WorldTitle[]; outside?: boolean } | null>(null);
  const [take, setTake] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const k = onlyScope && scope ? (scope.filter.kind as 'movie' | 'tv') || 'movie' : kind;

  useEffect(() => { worldApi.facets(k).then(setFacets, () => null); }, [k]);

  /** one language, year or country has too few votes for a floor (the order already puts well-voted ones first) */
  const narrow = !!(lang || yearFrom || country);
  const filter = useMemo(() => {
    const base = onlyScope && scope ? { ...scope.filter } : { kind: k };
    const f: Record<string, string | undefined> = { ...(base as Record<string, string | undefined>), kind: k };
    f.sort = sort || f.sort || 'score';
    if (gems) { f.gems = 'true'; if (!sort) f.sort = 'gem'; }
    if (ratedBy) { f.ratedBy = ratedBy; if (!sort) f.sort = ratedBy; }
    if (awarded) f.awarded = 'true';
    if (fame === 'rare') f.maxImdbVotes = '20000';
    if (fame === 'lesser') f.maxImdbVotes = '100000';
    if (q.trim()) f.q = q.trim();
    if (lang) f.language = lang;
    // your genre narrows the list's genre (both must match)
    if (genre) f.genre = f.genre ? `${f.genre},${genre}` : genre;
    if (country) f.country = country;
    if (provider) f.provider = provider;
    if (yearFrom) f.yearFrom = yearFrom;
    if (yearTo) f.yearTo = yearTo;
    if (minRating) f.minRating = minRating;
    if (!notApproved) f.status = 'APPROVED';
    // a 10.0 from five people shouldn't top "Top rated": a vote floor unless you're looking a title up by name
    if (minVotes) f.minVotes = minVotes === 'any' ? undefined : minVotes;
    else if (!(onlyScope && scope)) f.minVotes = q.trim() || narrow ? undefined : '200';
    return f;
  }, [onlyScope, scope, k, sort, q, lang, genre, yearFrom, yearTo, minRating, minVotes, notApproved, gems, ratedBy, awarded, fame, country, provider, narrow]);
  const fKey = JSON.stringify(filter);

  useEffect(() => {
    let stop = false;
    const t = setTimeout(() => {
      setBusy(true);
      worldApi.list({ ...JSON.parse(fKey), skip: 0, take }).then(async r => {
        const f = JSON.parse(fKey) as Record<string, string>;
        if (r.total || !f.q) return r;
        const all = await worldApi.list({ kind: f.kind, q: f.q, sort: 'score', skip: 0, take } as Parameters<typeof worldApi.list>[0]);
        return all.total ? { ...all, outside: true } : r;
      }).then(r => { if (!stop) setRes(r); }, () => null).finally(() => { if (!stop) setBusy(false); });
    }, 300);
    return () => { stop = true; clearTimeout(t); };
  }, [fKey, take]);

  const clear = (s?: FindStart) => { setQ(''); setLang(s?.language || ''); setGenre(s?.genre || ''); setYearFrom(s?.yearFrom || ''); setYearTo(s?.yearTo || ''); setCountry(s?.country || ''); setProvider(s?.provider || ''); if (s) setKind(s.kind); setMinRating(''); setMinVotes(''); setSort(''); setGems(false); setRatedBy(''); setAwarded(false); setFame(''); setTake(PAGE); };
  const isOwn = own && lang === start.language && genre === start.genre && yearFrom === start.yearFrom && yearTo === start.yearTo && country === start.country && provider === start.provider && k === start.kind;
  const langNames = (v: string) => v.split(',').map(x => worldLangName(x)).join(' + ');
  const years = Array.from({ length: 2027 - 1920 }, (_, i) => String(2026 - i));
  return (
    <div className="space-y-2">
      <Header scopeLabel={scope?.label} onlyScope={onlyScope} setOnlyScope={v => { setOnlyScope(v); setTake(PAGE); }} total={res?.total} busy={busy} />
      {own && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button onClick={() => clear(start)} aria-pressed={isOwn} className={`rounded-md px-3 py-1.5 font-semibold ${isOwn ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
            Like this post: {[start.language && langNames(start.language), start.genre.replace(/,/g, ' + '), start.kind === 'tv' ? 'series' : 'films', start.yearFrom && start.yearFrom === start.yearTo ? start.yearFrom : start.yearFrom || start.yearTo ? `${start.yearFrom || '…'}–${start.yearTo || 'now'}` : '', start.country, start.provider].filter(Boolean).join(' · ')}
          </button>
          <button onClick={() => { clear(); setOnlyScope(false); }} aria-pressed={!lang && !genre && !yearFrom && !yearTo && !country && !provider} className={`rounded-md px-3 py-1.5 font-semibold ${!lang && !genre && !yearFrom && !yearTo && !country && !provider ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>All titles</button>
        </div>
      )}
      <SearchBox q={q} setQ={v => { setQ(v); setTake(PAGE); }} placeholder="Search any title…" />
      <div className="flex flex-wrap items-center gap-1.5">
        <Filter className="w-3.5 h-3.5 text-slate-500" />
        {!(onlyScope && scope) && (
          <select value={kind} onChange={e => setKind(e.target.value as 'movie' | 'tv')} className={sel}><option value="movie">Movies</option><option value="tv">Series</option></select>
        )}
        <select value={lang} onChange={e => setLang(e.target.value)} className={sel} title="Language">
          <option value="">{onlyScope && scope?.filter.language ? 'List’s language' : 'Any language'}</option>
          {lang && !(facets?.languages || []).slice(0, 80).some(l => l.value === lang) && <option value={lang}>{langNames(lang)}</option>}
          {(facets?.languages || []).slice(0, 80).map(l => <option key={l.value} value={l.value}>{worldLangName(l.value)} ({l.n})</option>)}
        </select>
        <select value={genre} onChange={e => setGenre(e.target.value)} className={sel} title="Genre">
          <option value="">{onlyScope && scope?.filter.genre ? 'List’s genre' : 'Any genre'}</option>
          {genre && !(facets?.genres || []).some(g => g.value === genre) && <option value={genre}>{genre.replace(/,/g, ' + ')}</option>}
          {(facets?.genres || []).map(g => <option key={g.value} value={g.value}>{g.value}</option>)}
        </select>
        <select value={yearFrom} onChange={e => setYearFrom(e.target.value)} className={sel} title="From year"><option value="">From year</option>{years.map(y => <option key={y} value={y}>{y}</option>)}</select>
        <select value={yearTo} onChange={e => setYearTo(e.target.value)} className={sel} title="To year"><option value="">To year</option>{years.map(y => <option key={y} value={y}>{y}</option>)}</select>
        <select value={minRating} onChange={e => setMinRating(e.target.value)} className={sel} title="Minimum rating"><option value="">Any rating</option>{['6', '6.5', '7', '7.5', '8', '8.5'].map(x => <option key={x} value={x}>⭐ {x}+</option>)}</select>
        <select value={minVotes} onChange={e => setMinVotes(e.target.value)} className={sel} title="Minimum votes">
          <option value="">{onlyScope && scope ? 'List’s vote minimum' : q.trim() || narrow ? 'Any votes' : 'Votes: 200+'}</option><option value="any">Any votes</option><option value="50">50+ votes</option><option value="1000">1,000+ votes</option><option value="10000">10,000+ votes</option><option value="100000">100,000+ votes</option>
        </select>
        <select value={sort} onChange={e => setSort(e.target.value)} className={sel} title="Order">
          <option value="">{onlyScope && scope ? 'List’s order' : 'Top rated'}</option><option value="score">Top rated (weighted)</option><option value="gem">💎 Gem score</option><option value="imdb">IMDb rating</option><option value="rt">Rotten Tomatoes %</option>
          <option value="votes">Most voted</option><option value="popular">Trending</option><option value="year">Newest year</option><option value="title">A → Z</option>
        </select>
        <select value={ratedBy} onChange={e => setRatedBy(e.target.value)} className={sel} title="Rating source">
          <option value="">Any rating source</option><option value="imdb">IMDb only</option><option value="rt">Rotten Tomatoes only</option>
        </select>
        <select value={fame} onChange={e => setFame(e.target.value)} className={sel} title="How well known (IMDb votes)">
          <option value="">Famous or not</option><option value="lesser">Lesser known (≤100K votes)</option><option value="rare">Rarely seen (≤20K votes)</option>
        </select>
        <label className="flex items-center gap-1 text-[11px] text-slate-300" title="High IMDb rating, not famous, not a franchise entry or sequel"><input type="checkbox" checked={gems} onChange={e => setGems(e.target.checked)} /> 💎 Hidden gems only</label>
        <label className="flex items-center gap-1 text-[11px] text-slate-300" title="Won a festival or animation award (Wikidata)"><input type="checkbox" checked={awarded} onChange={e => setAwarded(e.target.checked)} /> 🏆 Award winners</label>
        <label className="flex items-center gap-1 text-[11px] text-slate-400"><input type="checkbox" checked={notApproved} onChange={e => setNotApproved(e.target.checked)} /> include not-yet-approved</label>
        {country && <button onClick={() => setCountry('')} title="Any country" className="flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200">Country: {country} <X className="h-3 w-3" /></button>}
        {provider && <button onClick={() => setProvider('')} title="Any platform" className="flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200">On {provider} <X className="h-3 w-3" /></button>}
        <button onClick={() => clear(start)} className="text-[11px] text-slate-500 hover:text-white">Reset</button>
      </div>
      {res?.outside && <p className="text-xs text-amber-300">Nothing called “{q.trim()}” with these filters. Found in all titles:</p>}
      <ul className="max-h-[420px] space-y-0.5 overflow-y-auto overscroll-contain pr-1">
        {res?.items.map(t => (
          <Row key={t.id} poster={t.posterPath} title={`${t.title}${t.year ? ` (${t.year})` : ''}`}
            sub={[worldLangName(t.language || ''), (t.genres || '').split(',').slice(0, 3).join(', ')].filter(Boolean).join(' · ')}
            score={ratingLabel(t, (ratedBy || filter.ratedBy || 'auto') as RatingBy) || undefined} warn={t.status !== 'APPROVED' ? 'not approved' : (t.awards ? awardLabel(t) : undefined)}
            added={inPost.includes(t.id)} onAdd={() => onAdd(worldPostItem(t))} onRemove={onRemove && (() => onRemove(t.id))} />
        ))}
        {res && res.items.length === 0 && <li className="px-2 py-3 text-xs text-slate-500">Nothing matches — loosen a filter{onlyScope && scope ? ` or untick “Only ${scope.label}”` : ''}.</li>}
      </ul>
      {res && res.items.length < res.total && (
        <button onClick={() => setTake(t => t + PAGE)} disabled={busy} className="w-full rounded-md bg-slate-800 py-1.5 text-xs hover:bg-slate-700 disabled:opacity-50">Show more ({res.total - res.items.length} left)</button>
      )}
    </div>
  );
}

// ───────────────────────── OTT / Cinema: the desk's titles, in the browser ─────────────────────────

type When = 'post' | 'any' | 'now' | 'soon';
function DeskFinder({ desk, templateId, windowFrom, windowTo, inPost, onAdd, rows, onRemove, wide, ready, sure }: {
  onRemove?: (id: string) => void; wide?: boolean; ready?: Set<string>; sure?: (id: string) => boolean;
  desk: 'ott' | 'cinema'; templateId: string; windowFrom?: string | null; windowTo?: string | null; inPost: string[]; onAdd: (it: PostItem) => void; rows: OttRelease[]; onlyApproved?: boolean;
}) {
  const today = todayIst();
  const scope = useMemo(() => deskScope<OttRelease>(desk, templateId, today), [desk, templateId, today]);
  const [onlyScope, setOnlyScope] = useState(!!scope && (!wide || !!(windowFrom && windowTo)));
  /** the picker's list: confirmed titles of the post's own days · of all ready-mades · everything on the desk */
  const [from, setFrom] = useState<'days' | 'ready' | 'all'>(!wide ? 'all' : windowFrom && windowTo ? 'days' : ready?.size ? 'ready' : 'all');
  const [q, setQ] = useState('');
  const [lang, setLang] = useState('');
  const [genre, setGenre] = useState('');
  const [platform, setPlatform] = useState('');
  const [type, setType] = useState('');
  const [when, setWhen] = useState<When>(windowFrom && windowTo ? 'post' : 'any');
  const [approvedOnly, setApprovedOnly] = useState(false);
  const [sort, setSort] = useState<'rated' | 'newest' | 'soonest' | 'title'>('rated');
  const [take, setTake] = useState(PAGE);
  const [scores, setScores] = useState<ScoreMap>({});

  // ✅ Confirmed / 🟢 Corroborated / checked by you — never hidden ones (there is no review step any more)
  const pool = useMemo(() => rows.filter(r => (wide ? r.status !== 'REJECTED' : usable(r))), [rows, wide]);
  useEffect(() => { fetchScores(pool).then(setScores, () => null); }, [pool]);

  const langs = useMemo(() => [...new Set(pool.map(r => r.language).filter(Boolean))] as string[], [pool]);
  const genres = useMemo(() => [...new Set(pool.flatMap(r => (r.genres || '').split(',').map(g => g.trim()).filter(Boolean)))].sort(), [pool]);
  const platforms = useMemo(() => [...new Set(pool.map(r => r.platform).filter(Boolean))].sort() as string[], [pool]);

  const rate = (r: OttRelease) => scores[scoreKey(r)];
  const list = useMemo(() => {
    const f = q.trim().toLowerCase();
    const out = pool.filter(r =>
      (!onlyScope || !scope || scope.test(r)) &&
      (from === 'all' || inPost.includes(r.id) || ((from === 'days' || !ready || ready.has(r.id)) && (!sure || sure(r.id)))) &&
      (!f || r.title.toLowerCase().includes(f)) &&
      (!lang || r.language === lang) &&
      (!genre || (r.genres || '').includes(genre)) &&
      (!platform || r.platform === platform) &&
      (!type || r.contentType === type) &&
      (!approvedOnly || r.status === 'APPROVED') &&
      (when === 'any' ? true
        : when === 'post' ? !!r.releaseDate && !!windowFrom && !!windowTo && r.releaseDate >= windowFrom && r.releaseDate <= windowTo
          : when === 'now' ? !!r.releaseDate && r.releaseDate <= today && r.releaseDate >= addDays(today, -90)
            : !!r.releaseDate && r.releaseDate > today));
    const s = (r: OttRelease) => rate(r)?.rank ?? (rate(r)?.score != null ? rate(r)!.score! / 2 : -1);
    return out.sort((a, b) =>
      sort === 'rated' ? (b.myRating ?? -1) - (a.myRating ?? -1) || s(b) - s(a) || (b.releaseDate || '').localeCompare(a.releaseDate || '')
        : sort === 'newest' ? (b.releaseDate || '').localeCompare(a.releaseDate || '')
          : sort === 'soonest' ? (a.releaseDate || '9999').localeCompare(b.releaseDate || '9999')
            : a.title.localeCompare(b.title));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool, onlyScope, scope, from, ready, sure, inPost, q, lang, genre, platform, type, approvedOnly, when, sort, scores, windowFrom, windowTo, today]);

  const reset = () => { setQ(''); setLang(''); setGenre(''); setPlatform(''); setType(''); setApprovedOnly(false); setWhen(windowFrom && windowTo && (!wide || from === 'days') ? 'post' : 'any'); setSort('rated'); setTake(PAGE); };
  const date = (d: string | null, live?: string) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short', year: '2-digit' }) : live === 'LIVE' ? 'Streaming now' : 'Date TBA');
  return (
    <div className="space-y-2">
      {wide && (
        <div className="flex flex-wrap gap-1" role="group" aria-label="Where to choose from">
          {([['days', windowFrom && windowTo ? `${fmtRange(windowFrom, windowTo)} · confirmed` : ''], ['ready', ready?.size ? 'All my ready-mades' : ''], ['all', desk === 'ott' ? 'All OTT titles' : 'All films']] as const).filter(x => x[1]).map(([v, l]) => (
            <button key={v} onClick={() => { setFrom(v); setWhen(v === 'days' ? 'post' : 'any'); setOnlyScope(v === 'days' && !!scope); setTake(PAGE); }} aria-pressed={from === v} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${from === v ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{l}</button>
          ))}
        </div>
      )}
      <Header scopeLabel={scope?.label} onlyScope={onlyScope} setOnlyScope={v => { setOnlyScope(v); setTake(PAGE); }} total={list.length} busy={false} />
      <SearchBox q={q} setQ={v => { setQ(v); setTake(PAGE); }} placeholder={desk === 'ott' ? 'Search OTT titles…' : 'Search films…'} />
      <div className="flex flex-wrap items-center gap-1.5">
        <Filter className="w-3.5 h-3.5 text-slate-500" />
        <select value={when} onChange={e => setWhen(e.target.value as When)} className={sel} title="When">
          {windowFrom && windowTo && <option value="post">This post’s dates</option>}
          <option value="any">Any date</option>
          <option value="now">{desk === 'ott' ? 'Streaming now (90 days)' : 'Released (90 days)'}</option>
          <option value="soon">Coming up</option>
        </select>
        <select value={lang} onChange={e => setLang(e.target.value)} className={sel} title="Language"><option value="">Any language</option>{langs.map(l => <option key={l} value={l}>{languageLabel(l) || l}</option>)}</select>
        <select value={genre} onChange={e => setGenre(e.target.value)} className={sel} title="Genre"><option value="">Any genre</option>{genres.map(g => <option key={g} value={g}>{g}</option>)}</select>
        {desk === 'ott' && <select value={platform} onChange={e => setPlatform(e.target.value)} className={sel} title="Platform"><option value="">Any platform</option>{platforms.map(p => <option key={p} value={p}>{p}</option>)}</select>}
        {desk === 'ott' && <select value={type} onChange={e => setType(e.target.value)} className={sel} title="Type"><option value="">Movies & series</option><option value="movie">Movies</option><option value="tv">Series</option></select>}
        <select value={sort} onChange={e => setSort(e.target.value as typeof sort)} className={sel} title="Order">
          <option value="rated">Top rated</option><option value="newest">Newest</option><option value="soonest">Soonest</option><option value="title">A → Z</option>
        </select>
        <label className="flex items-center gap-1 text-[11px] text-slate-400"><input type="checkbox" checked={approvedOnly} onChange={e => setApprovedOnly(e.target.checked)} /> checked by me only</label>
        <button onClick={reset} className="text-[11px] text-slate-500 hover:text-white">Reset</button>
      </div>
      <ul className="max-h-[420px] space-y-0.5 overflow-y-auto overscroll-contain pr-1">
        {list.slice(0, take).map(r => {
          const sc = rate(r);
          return (
            <Row key={r.id} poster={r.posterPath} title={r.title}
              sub={[languageLabel(r.language), desk === 'ott' ? r.platform || 'Platform TBA' : '', date(r.releaseDate, 'liveStatus' in r ? (r.liveStatus as string) : undefined), (r.genres || '').split(',').slice(0, 2).join(', ')].filter(Boolean).join(' · ')}
              score={r.myRating != null ? `Mine ${r.myRating}/5` : sc?.score != null && sc.source ? `${sc.source} ${sc.score.toFixed(1)}` : undefined}
              warn={r.trust === 'CONFLICT' ? 'conflict' : sure && !sure(r.id) ? 'not confirmed' : undefined}
              added={inPost.includes(r.id)} onAdd={() => onAdd(desk === 'ott' ? (r as PostItem) : cinemaPostItem(r as unknown as CinemaRelease))} onRemove={onRemove && (() => onRemove(r.id))} />
          );
        })}
        {list.length === 0 && <li className="px-2 py-3 text-xs text-slate-500">Nothing matches — loosen a filter{wide && from !== 'all' ? `, or press “${desk === 'ott' ? 'All OTT titles' : 'All films'}”` : ''}{onlyScope && scope ? ` or untick “Only ${scope.label}”` : ''}.</li>}
      </ul>
      {list.length > take && <button onClick={() => setTake(t => t + PAGE)} className="w-full rounded-md bg-slate-800 py-1.5 text-xs hover:bg-slate-700">Show more ({list.length - take} left)</button>}
    </div>
  );
}

function Header({ scopeLabel, onlyScope, setOnlyScope, total, busy }: { scopeLabel?: string; onlyScope: boolean; setOnlyScope: (v: boolean) => void; total?: number; busy: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {scopeLabel && (
        <label className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 ${onlyScope ? 'bg-amber-500/20 text-amber-200' : 'bg-slate-800 text-slate-400'}`}>
          <input type="checkbox" checked={onlyScope} onChange={e => setOnlyScope(e.target.checked)} /> Only {scopeLabel}
        </label>
      )}
      <span className="text-slate-500">{busy ? <Loader2 className="inline w-3.5 h-3.5 animate-spin" /> : total != null ? `${total.toLocaleString('en-IN')} match${total === 1 ? '' : 'es'}` : ''}</span>
    </div>
  );
}

function SearchBox({ q, setQ, placeholder }: { q: string; setQ: (v: string) => void; placeholder: string }) {
  return (
    <div className="flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-950 px-2">
      <Search className="w-3.5 h-3.5 text-slate-500" />
      <input value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} className="w-full bg-transparent py-1.5 text-sm outline-none" />
      {q && <button onClick={() => setQ('')} className="text-slate-500 hover:text-white"><X className="w-3.5 h-3.5" /></button>}
    </div>
  );
}
