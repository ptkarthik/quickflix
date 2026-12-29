'use client';
import { MoodStrip } from '@/components/moods/MoodStrip';
import { SpecialsStrip } from '@/components/specials/SpecialsStrip';
import { TopStrip } from '@/components/toplists/TopStrip';
import React, { useEffect, useState } from 'react';
import { CalendarClock, Clapperboard, Film, ImagePlus, Library, Loader2, Plus, RefreshCw } from 'lucide-react';
import { useBack } from '@/components/layout/BackBar';
import { LANGUAGES, OttRelease, TRUST_STYLE, Trust, addDays, ottApi, confirmUnverified, fmtDate, fmtRange, isVerified, isVisible, languageLabel, todayIst, weekStart } from '@/lib/ott';
import { CheckAll, CheckSummary } from '@/components/ott/CheckButton';
import { okToPost, useChecks } from '@/lib/titleCheck';
import { PosterGrid, ViewToggle, useDeskView, type GridItem } from '@/components/ott/PosterGrid';
import { CinemaRelease, NOW_IN_CINEMAS_DAYS, cinemaApi, cinemaBucket } from '@/lib/cinema';
import { CinemaRow } from '@/components/cinema/CinemaRow';
import { CinemaPostBuilder } from '@/components/cinema/CinemaPostBuilder';
import { OttFilterBar, OttScopeProvider, useOttScope } from '@/components/ott/OttFilters';

type Tab = 'upcoming' | 'now' | 'all';
/** Inside "Upcoming" and "Now in cinemas": the films, or the posts made for that tab. */
type Section = 'titles' | 'posts';
const PANEL = {
  upcoming: { label: 'Posts for films coming', help: 'Get people ready to book: release date with a countdown, box office clashes, date changes, why it’s worth the wait, and “first day first show?”.' },
  released: { label: 'Posts for films in cinemas', help: 'Help people decide if it’s worth the ticket: your verdict, ratings, family friendly or not, big screen or wait for OTT, and when it streams.' },
};
type TrustPick = Trust | 'ALL' | 'VERIFIED' | 'CHECKED';

const byDate = (a: CinemaRelease, b: CinemaRelease) => (a.releaseDate || '9999').localeCompare(b.releaseDate || '9999') || a.title.localeCompare(b.title);

function groupByWeek(items: CinemaRelease[]): Array<[string, CinemaRelease[]]> {
  const m = new Map<string, CinemaRelease[]>();
  for (const r of items) {
    const k = r.releaseDate ? weekStart(r.releaseDate) : 'tba';
    m.set(k, [...(m.get(k) || []), r]);
  }
  return [...m.entries()].sort(([a], [b]) => (a === 'tba' ? 1 : b === 'tba' ? -1 : a.localeCompare(b)));
}
function weekLabel(week: string, today: string) {
  if (week === 'tba') return 'Date to be announced';
  const tw = weekStart(today);
  const p = week === tw ? 'This week' : week === addDays(tw, 7) ? 'Next week' : week === addDays(tw, -7) ? 'Last week' : 'Week of';
  return `${p} • ${fmtRange(week, addDays(week, 6))}`;
}

function ManualAdd({ onCreated }: { onCreated: (r: CinemaRelease) => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: '', releaseDate: '', language: 'ta', sourceUrl: '' });
  const [msg, setMsg] = useState<string | null>(null);
  const field = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1.5 text-sm';
  if (!open) return <button onClick={() => setOpen(true)} className="flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs"><Plus className="w-3.5 h-3.5" /> Add a film manually</button>;
  return (
    <form className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 p-3"
      onSubmit={async e => {
        e.preventDefault();
        try {
          const r = await cinemaApi.create({ title: f.title, releaseDate: f.releaseDate || null, language: f.language, sourceUrl: f.sourceUrl || undefined });
          onCreated(r);
          setMsg(`Added “${r.title}” (${TRUST_STYLE[r.trust].label}). It gets more evidence on the next collect.`);
          setF({ ...f, title: '', releaseDate: '', sourceUrl: '' });
        } catch (err) {
          setMsg((err as Error).message);
        }
      }}>
      <input required value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="Film title" className={`${field} flex-1 min-w-[180px]`} />
      <input type="date" value={f.releaseDate} onChange={e => setF({ ...f, releaseDate: e.target.value })} className={field} />
      <select value={f.language} onChange={e => setF({ ...f, language: e.target.value })} className={field}>{LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}</select>
      <input value={f.sourceUrl} onChange={e => setF({ ...f, sourceUrl: e.target.value })} placeholder="Source link (optional)" className={`${field} flex-1 min-w-[160px]`} />
      <button className="rounded-md bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-xs font-semibold">Add</button>
      <button type="button" onClick={() => setOpen(false)} className="text-xs text-slate-400">Close</button>
      {msg && <p className="w-full text-xs text-slate-300">{msg}</p>}
    </form>
  );
}

export default function CinemaDeskPage() {
  const [tab, setTab] = useState<Tab>('upcoming');
  const [rows, setRows] = useState<CinemaRelease[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [trustPick, setTrustPick] = useState<TrustPick>('VERIFIED');
  const [langFilter, setLangFilter] = useState<string[]>([]);
  const [showHidden, setShowHidden] = useState(false);
  /** Film opened in the post editor from its row ("Post" button). */
  const [postTarget, setPostTarget] = useState<string | null>(null);
  /** grid (posters, like World) / list — remembered */
  const [view, setView] = useDeskView('cinemaDesk.view', ['grid', 'list']);
  const [section, setSection] = useState<Section>('titles');
  /** OTT desk titles — where a film streams next */
  const [ott, setOtt] = useState<OttRelease[]>([]);
  useEffect(() => { ottApi.list({}).then(setOtt, () => null); }, []);

  const fetchRows = () =>
    cinemaApi.list().then(
      d => { setRows(d); setError(null); },
      (e: Error) => setError(e.message === 'Failed to fetch' ? 'Backend is not reachable. Start it (start.bat) and retry.' : e.message),
    ).finally(() => setLoading(false));
  const load = () => { setLoading(true); return fetchRows(); };
  useEffect(() => { fetchRows(); }, []);

  const today = todayIst();
  const replace = (r: CinemaRelease) => setRows(rs => rs.map(x => (x.id === r.id ? r : x)));
  const removeRow = (id: string) => setRows(rs => rs.filter(x => x.id !== id));

  /** Post: verified films go straight to the editor; others ask "have you checked it?" once, then count as checked. */
  const makePost = async (id: string) => {
    const r = rows.find(x => x.id === id);
    if (!r || !okToPost('cinema', id, r.status === 'APPROVED')) return;
    if (!isVerified(r)) {
      if (!confirmUnverified(r)) return;
      replace(await cinemaApi.update(id, { status: 'APPROVED' }));
    }
    setPostTarget(id);
    // a film still to come goes to Upcoming's posts, one already out to Now in Cinemas'
    const b = cinemaBucket(r, today);
    setTab(b === 'upcoming' || b === 'tba' ? 'upcoming' : 'now');
    setSection('posts');
  };

  const langOk = (r: CinemaRelease) => !langFilter.length || (r.language && langFilter.includes(r.language)) || (r.alsoIn || '').split(',').some(l => langFilter.includes(l));
  // one India-OTT label load + filter for the whole desk (grid and list filter the same way)
  const scope = useOttScope('cinema', rows.filter(r => isVisible(r) || showHidden).map(r => r.id));
  const visibleAll = rows.filter(isVisible);
  const hidden = rows.filter(r => !isVisible(r));
  const isUpcoming = (r: CinemaRelease) => { const b = cinemaBucket(r, today); return b === 'upcoming' || b === 'tba'; };
  const isNow = (r: CinemaRelease) => cinemaBucket(r, today) === 'now';
  const inTab = (r: CinemaRelease) => (tab === 'upcoming' ? isUpcoming(r) : tab === 'now' ? isNow(r) : true);
  const tabBase = visibleAll.filter(inTab).filter(langOk);
  const trustOk = (r: CinemaRelease, t: TrustPick = trustPick) =>
    t === 'ALL' ? true : t === 'VERIFIED' ? isVerified(r) : t === 'CHECKED' ? r.status === 'APPROVED' : r.trust === t;
  const checks = useChecks('cinema');
  const filtered = tabBase.filter(r => scope.match(r.id, r.title) && trustOk(r));
  const shown = filtered.filter(r => checks.match(r.id));
  const list = tab === 'upcoming' ? [...shown].sort(byDate) : [...shown].sort((a, b) => -byDate(a, b));
  const postPool = visibleAll.filter(isVerified);
  const stage = tab === 'upcoming' ? 'upcoming' : 'released';
  /** this tab's posts: films still to come / films already out (now showing, older, and ones gone to OTT) */
  const stagePool = postPool.filter(r => (stage === 'upcoming' ? isUpcoming(r) : !isUpcoming(r)));
  const showPosts = tab !== 'all' && section === 'posts';
  useBack(showPosts, () => { setSection('titles'); setPostTarget(null); });
  const langsPresent = LANGUAGES.filter(l => rows.some(r => r.language === l.code));

  const collect = async () => {
    setCollecting(true);
    setMsg(null);
    try {
      const s = await cinemaApi.collect();
      const t = s.trust || {};
      setMsg(
        `Checked TMDB (${s.tmdb}), Wikipedia (${s.wikipedia}), ${s.youtube} official videos, ${s.news} news items. +${s.created} films, ${s.merged} duplicate(s) merged, ${s.evidenceAdded} new evidence, ${s.dateChanges} date change(s). ` +
          `Now: ✅ ${t.CONFIRMED || 0} · 🟢 ${t.CORROBORATED || 0} · 🟡 ${t.REPORTED || 0} · 🔴 ${t.CONFLICT || 0}` +
          (s.movedBackToReview ? ` · ⚠ ${s.movedBackToReview} film(s) you had checked changed date or got a conflict — their “✔ Checked by you” mark was removed.` : '.'),
      );
      await load();
    } catch (e) {
      setMsg(`Collect failed: ${(e as Error).message}`);
    } finally {
      setCollecting(false);
    }
  };

  const toGrid = (r: CinemaRelease): GridItem => ({
    id: r.id, title: r.title, poster: r.posterPath, status: r.status as GridItem['status'], trust: r.trust, rating: r.myRating,
    flag: r.previousDate && r.dateChangedAt ? 'Date changed' : null,
    line: [r.releaseDate ? fmtDate(r.releaseDate, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Date TBA', languageLabel(r.language), r.certificate].filter(Boolean).join(' · '),
  });
  const gridStatus = async (id: string, status: 'APPROVED' | 'REJECTED' | 'PENDING') => { replace(await cinemaApi.update(id, { status })); };
  const render = (items: CinemaRelease[]) => view === 'grid' ? (
    <PosterGrid ottDomain="cinema" items={items.map(toGrid)} onStatus={gridStatus} onPost={makePost}
      detail={id => { const r = rows.find(x => x.id === id); return r ? <div className="rounded-xl border border-slate-800 overflow-hidden bg-slate-950"><CinemaRow key={r.id + r.updatedAt} r={r} today={today} onChanged={replace} onRemoved={removeRow} onMakePost={() => makePost(r.id)} /></div> : null; }} />
  ) : (
    <div className="rounded-xl border border-slate-800 divide-y divide-slate-800 overflow-hidden">
      {items.map(r => <CinemaRow key={r.id + r.updatedAt} r={r} today={today} onChanged={replace} onRemoved={removeRow} onMakePost={() => makePost(r.id)} />)}
    </div>
  );
  const weekly = (items: CinemaRelease[], newestFirst = false) => {
    const groups = groupByWeek(items);
    return (newestFirst ? groups.reverse() : groups).map(([w, its]) => (
      <section key={w} className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">{weekLabel(w, today)} <span className="text-slate-600">({its.length})</span></h3>
        {render(its)}
      </section>
    ));
  };

  const tabs: Array<{ key: Tab; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }> = [
    { key: 'upcoming', label: 'Upcoming in Cinemas', icon: CalendarClock, count: visibleAll.filter(isUpcoming).length },
    { key: 'now', label: 'Now in Cinemas', icon: Clapperboard, count: visibleAll.filter(isNow).length },
    { key: 'all', label: 'All films', icon: Library, count: visibleAll.length },
  ];
  const trustChips: Array<[TrustPick, string]> = [
    ['ALL', 'All'],
    ['VERIFIED', '✅🟢 Verified only'],
    ['CONFIRMED', `${TRUST_STYLE.CONFIRMED.icon} Confirmed`],
    ['CORROBORATED', `${TRUST_STYLE.CORROBORATED.icon} Corroborated`],
    ['REPORTED', `${TRUST_STYLE.REPORTED.icon} Reported`],
    ['CONFLICT', `${TRUST_STYLE.CONFLICT.icon} Conflict`],
    ['CHECKED', '✔ Checked by you'],
  ];
  const chip = (active: boolean) => `rounded-full px-3 py-1 text-xs font-medium border ${active ? 'bg-indigo-600 border-indigo-500 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`;

  return (
    <div className="flex flex-col h-full">
      <header className="p-6 pb-0 border-b border-slate-800 bg-[#0a0a0c] sticky top-0 z-10">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="text-3xl font-bold text-white">Cinema Desk</h1>
            <p className="text-sm text-slate-400">India theatrical releases from TMDB, Wikipedia film lists, official production-house channels and news — each with how sure we are: ✅ Confirmed · 🟢 Corroborated · 🟡 Reported · 🔴 Conflict. Hide anything wrong.</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <CheckAll desk="cinema" checks={checks} items={shown.map(r => ({ id: r.id, date: r.releaseDate }))} />
            <button onClick={collect} disabled={collecting} className="flex items-center gap-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-60 px-4 py-2 text-sm font-semibold whitespace-nowrap">
              {collecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              {collecting ? 'Collecting & verifying… (~1–2 min)' : 'Collect & re-verify'}
            </button>
          </div>
        </div>
        <CheckSummary checks={checks} ids={filtered.map(r => r.id)} />
        {msg && <div className="mb-3 text-xs text-slate-300 bg-slate-900 border border-slate-800 rounded-md px-3 py-2">{msg}</div>}
        <nav className="flex gap-1 overflow-x-auto">
          {tabs.map(t => (
            <button key={t.key} onClick={() => { setTab(t.key); setPostTarget(null); }}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 ${tab === t.key ? 'border-indigo-500 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'}`}>
              <t.icon className="w-4 h-4" /> {t.label}
              {!!t.count && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-800 text-slate-400">{t.count}</span>}
            </button>
          ))}
        </nav>
      </header>

      <OttScopeProvider scope={scope}>
      <div className="flex-1 overflow-y-auto p-6">
        {!loading && !error && !showPosts && <><TopStrip section="cinema" className="mb-4" /><SpecialsStrip section="cinema" className="mb-4" /><MoodStrip section="cinema" className="mb-4" /></>}
        {!loading && !error && tab !== 'all' && (
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-1 text-sm">
              <button onClick={() => { setSection('titles'); setPostTarget(null); }} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold ${section === 'titles' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}>
                <Film className="w-4 h-4" /> Films
              </button>
              <button onClick={() => setSection('posts')} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold ${section === 'posts' ? 'bg-pink-600 text-white' : 'text-slate-400 hover:text-white'}`}>
                <ImagePlus className="w-4 h-4" /> {PANEL[stage].label}
              </button>
            </div>
            <p className="text-xs text-slate-400">{section === 'posts' ? PANEL[stage].help : `Press “Post” on any film for a post made for ${stage === 'upcoming' ? 'a film still to come' : 'a film already in cinemas'}.`}</p>
          </div>
        )}
        {!loading && !error && !showPosts && (
          <div className="mb-4">
            <OttFilterBar scope={scope} total={tabBase.length}
              items={list.map(r => ({ id: r.id, title: r.title, when: r.releaseDate ? fmtDate(r.releaseDate, { day: 'numeric', month: 'short' }) : null }))} />
          </div>
        )}
        {loading ? (
          <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-indigo-400" /></div>
        ) : error ? (
          <div className="max-w-md mx-auto text-center py-16 space-y-3">
            <p className="text-amber-400">{error}</p>
            <button onClick={load} className="rounded-md bg-indigo-600 px-4 py-2 text-sm">Retry</button>
          </div>
        ) : showPosts ? (
          <CinemaPostBuilder key={`${stage}-${postTarget || 'none'}`} stage={stage} approved={stagePool} all={rows} ott={ott} initialSingleId={postTarget} onChanged={replace} />
        ) : (
          <div className={`space-y-4 ${view === 'grid' ? '' : 'max-w-6xl'}`}>
            <div className="flex flex-wrap items-center gap-2">
              {trustChips.map(([k, label]) => (
                <button key={k} onClick={() => setTrustPick(k)} className={chip(trustPick === k)}>{label} ({tabBase.filter(r => trustOk(r, k)).length})</button>
              ))}
              <span className="ml-auto"><ViewToggle view={view} setView={setView} options={['grid', 'list']} /></span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {langsPresent.length > 0 && <span className="text-xs text-slate-500 mr-1">Language:</span>}
              {langsPresent.map(l => (
                <button key={l.code} onClick={() => setLangFilter(f => (f.includes(l.code) ? f.filter(x => x !== l.code) : [...f, l.code]))} className={chip(langFilter.includes(l.code))}>{l.label}</button>
              ))}
              {langFilter.length > 0 && <button onClick={() => setLangFilter([])} className="text-xs text-slate-500 hover:text-white ml-1">All</button>}
              <span className="ml-auto"><ManualAdd onCreated={r => setRows(rs => [r, ...rs])} /></span>
            </div>
            {tab === 'now' && <p className="text-xs text-slate-400">Films released in the last {NOW_IN_CINEMAS_DAYS} days that aren’t streaming yet. Films that reach OTT drop off automatically.</p>}
            {list.length === 0
              ? <div className="rounded-xl border border-dashed border-slate-700 p-12 text-center text-slate-500">Nothing here. Click “Collect & re-verify”, or change the filters.</div>
              : weekly(list, tab !== 'upcoming')}
            {hidden.length > 0 && (
              <div className="pt-2">
                <button onClick={() => setShowHidden(!showHidden)} className="text-xs text-slate-500 hover:text-slate-300">{showHidden ? 'Close' : 'Show'} {hidden.length} hidden</button>
                {showHidden && <div className="mt-2">{render(hidden)}</div>}
              </div>
            )}
          </div>
        )}
      </div>
      </OttScopeProvider>
    </div>
  );
}
