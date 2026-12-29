'use client';
import { MoodStrip } from '@/components/moods/MoodStrip';
import { SpecialsStrip } from '@/components/specials/SpecialsStrip';
import { TopStrip } from '@/components/toplists/TopStrip';
import React, { useEffect, useState } from 'react';
import { CalendarClock, Clapperboard, Film, ImagePlus, Layers, Library, Loader2, MonitorPlay, Plus, RefreshCw, Tv } from 'lucide-react';
import { useBack } from '@/components/layout/BackBar';
import { CinemaRelease, cinemaApi } from '@/lib/cinema';
import { STAGE_COPY } from '@/lib/ottStage';
import { OttRelease, RECENT_DAYS, TRUST_STYLE, Trust, addDays, confirmUnverified, displayTitle, fmtDate, fmtRange, isRecentlyOnOtt, isVerified, isVisible, languageLabel, ottApi, todayIst, weekStart } from '@/lib/ott';
import { CheckAll, CheckSummary } from '@/components/ott/CheckButton';
import { okToPost, useChecks } from '@/lib/titleCheck';
import { PosterGrid, ViewToggle, useDeskView, type GridItem } from '@/components/ott/PosterGrid';
import { ManualAddForm, ReleaseCard } from '@/components/ott/ReleaseCard';
import { PostBuilder } from '@/components/ott/PostBuilder';
import { OttFilterBar, OttScopeProvider, useOttScope } from '@/components/ott/OttFilters';

type Tab = 'upcoming' | 'recent' | 'all';
/** Inside "Upcoming" and "Recently on OTT": the titles, or the posts made for that tab. */
type Section = 'titles' | 'posts';
/** Trust filter: one level, "verified" (✅ + 🟢 + checked by you) or everything. */
type TrustPick = Trust | 'ALL' | 'VERIFIED' | 'CHECKED';
/** Movies only, series only, or both (shown in two sections) — the whole desk follows it, posts included. */
export type OttKind = 'movie' | 'tv' | 'both';
const KIND_KEY = 'ottDesk.kind';

const byDateAsc = (a: OttRelease, b: OttRelease) => (a.releaseDate || '9999').localeCompare(b.releaseDate || '9999');

/** Groups date-sorted releases by IST week (Mon–Sun); undated ones go last under 'tba'. */
function groupByWeek(items: OttRelease[]): Array<[string, OttRelease[]]> {
  const groups = new Map<string, OttRelease[]>();
  for (const r of items) {
    const key = r.releaseDate ? weekStart(r.releaseDate) : 'tba';
    groups.set(key, [...(groups.get(key) || []), r]);
  }
  return Array.from(groups.entries()).sort(([a], [b]) => (a === 'tba' ? 1 : b === 'tba' ? -1 : a.localeCompare(b)));
}

function weekLabel(week: string, today: string): string {
  if (week === 'tba') return 'Date to be announced';
  const thisWeek = weekStart(today);
  const prefix = week === thisWeek ? 'This week' : week === addDays(thisWeek, 7) ? 'Next week' : week === addDays(thisWeek, -7) ? 'Last week' : 'Week of';
  return `${prefix} • ${fmtRange(week, addDays(week, 6))}`;
}

export default function OttDeskPage() {
  const [tab, setTab] = useState<Tab>('upcoming');
  const [rows, setRows] = useState<OttRelease[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [collectMsg, setCollectMsg] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [adding, setAdding] = useState(false);
  const [trustPick, setTrustPick] = useState<TrustPick>('VERIFIED');
  /** grid (posters, like World) / cards — remembered */
  const [view, setView] = useDeskView('ottDesk.view', ['grid', 'cards']);
  const [postTarget, setPostTarget] = useState<string | null>(null);
  const [section, setSection] = useState<Section>('titles');
  const [kind, setKindState] = useState<OttKind>('both');
  useEffect(() => {
    // read after the first paint (the page is rendered on the server too)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- once, from the browser's saved choice
    try { const s = localStorage.getItem(KIND_KEY); if (s === 'movie' || s === 'tv' || s === 'both') setKindState(s); } catch { /* default */ }
  }, []);
  const setKind = (k: OttKind) => { setKindState(k); setPostTarget(null); try { localStorage.setItem(KIND_KEY, k); } catch { /* only now */ } };
  const kindOk = (r: OttRelease) => kind === 'both' || r.contentType === kind;
  /** Cinema desk films — the OTT posts spot films going from cinemas to streaming */
  const [cinema, setCinema] = useState<CinemaRelease[]>([]);
  useEffect(() => { cinemaApi.list().then(setCinema, () => null); }, []);

  const fetchRows = () =>
    ottApi.list({}).then(
      data => {
        setRows(data);
        setError(null);
      },
      (e: Error) => setError(e.message === 'Failed to fetch' ? 'Backend is not reachable. Start it and retry.' : e.message),
    ).finally(() => setLoading(false));

  const load = () => {
    setLoading(true);
    return fetchRows();
  };

  /** the date moves on while the page is open, and titles collected meanwhile come in when you're back on it */
  const [today, setToday] = useState(todayIst);
  useEffect(() => {
    fetchRows();
    let at = Date.now();
    const look = () => {
      setToday(todayIst());
      if (document.visibilityState === 'visible' && Date.now() - at > 10 * 60000) { at = Date.now(); fetchRows(); }
    };
    const t = setInterval(look, 60000);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', look); };
  }, []);

  const replace = (r: OttRelease) => setRows(rs => rs.map(x => (x.id === r.id ? r : x)));
  const removeRow = (id: string) => setRows(rs => rs.filter(x => x.id !== id));

  /** Post: verified titles go straight to the editor; others ask "have you checked it?" once, then count as checked. */
  const makePost = async (id: string) => {
    const r = rows.find(x => x.id === id);
    if (!r || !okToPost('ott', id, r.status === 'APPROVED')) return;
    if (!isVerified(r)) {
      if (!confirmUnverified(r)) return;
      replace(await ottApi.update(id, { status: 'APPROVED' }));
    }
    // a series while "Movies" is on (or the other way round): switch so its post editor has it
    if (kind !== 'both' && r.contentType !== kind) { setKindState(r.contentType); try { localStorage.setItem(KIND_KEY, r.contentType); } catch { /* only now */ } }
    setPostTarget(id);
    // a title still to come goes to Upcoming's posts, one already out to Recently on OTT's
    setTab(isUpcoming(r) ? 'upcoming' : 'recent');
    setSection('posts');
  };

  // one India-OTT label load + filter for the whole desk
  const scope = useOttScope('ott', rows.filter(r => isVisible(r) || showHidden).map(r => r.id));
  const visibleAny = rows.filter(isVisible);
  const visibleAll = visibleAny.filter(kindOk);
  const hidden = rows.filter(r => !isVisible(r) && kindOk(r));
  const isUpcoming = (r: OttRelease) => !isRecentlyOnOtt(r, today) && ((!r.releaseDate && r.liveStatus !== 'LIVE') || (r.releaseDate || '') > today || (r.releaseDate === today && r.liveStatus !== 'LIVE'));
  /** out today: on both tabs — first on Upcoming, and on Recently on OTT */
  const outToday = (r: OttRelease) => r.releaseDate?.slice(0, 10) === today;
  const inTab = (r: OttRelease) => (tab === 'upcoming' ? isUpcoming(r) || outToday(r) : tab === 'recent' ? isRecentlyOnOtt(r, today) : true);
  const tabBase = visibleAll.filter(inTab);
  const trustOk = (r: OttRelease, t: TrustPick = trustPick) =>
    t === 'ALL' ? true : t === 'VERIFIED' ? isVerified(r) : t === 'CHECKED' ? r.status === 'APPROVED' : r.trust === t;
  const checks = useChecks('ott');
  const filtered = tabBase.filter(r => scope.match(r.id, displayTitle(r)) && trustOk(r));
  const shown = filtered.filter(r => checks.match(r.id));
  const upcoming = shown.filter(r => isUpcoming(r) || outToday(r)).sort(byDateAsc);
  const recent = shown.filter(r => isRecentlyOnOtt(r, today)).sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || ''));
  const everything = [...shown].sort((a, b) => (b.releaseDate || '0000').localeCompare(a.releaseDate || '0000'));
  const list = tab === 'upcoming' ? upcoming : tab === 'recent' ? recent : everything;
  const postPool = visibleAll.filter(isVerified);
  const stage = tab === 'upcoming' ? 'upcoming' : 'released';
  /** what this tab's posts can use: titles still to come / titles already out (any date, not only the last few weeks) */
  const stagePool = postPool.filter(r => (stage === 'upcoming' ? isUpcoming(r) : !isUpcoming(r)));
  const showPosts = tab !== 'all' && section === 'posts';
  useBack(showPosts, () => { setSection('titles'); setPostTarget(null); });

  const toGrid = (r: OttRelease): GridItem => ({
    id: r.id, title: displayTitle(r), poster: r.posterPath, status: r.status as GridItem['status'], trust: r.trust, rating: r.myRating, date: r.releaseDate,
    line: [r.releaseDate ? fmtDate(r.releaseDate, { day: 'numeric', month: 'short', year: 'numeric' }) : r.liveStatus === 'LIVE' ? 'Streaming now' : 'Date TBA', r.platform ? null : 'Platform TBA', languageLabel(r.language), r.dubs?.length ? `also in ${r.dubs.map(l => languageLabel(l)).join(', ')}` : null].filter(Boolean).join(' · '),
    // the news platform: "Coming … · Netflix" for an upcoming date, "Reported: …" once the date has passed (until JustWatch India lists it)
    reported: r.platform ? (r.releaseDate && r.releaseDate.slice(0, 10) > todayIst() ? `⏳ ${r.platform} · ${fmtDate(r.releaseDate, { day: 'numeric', month: 'short' })}` : outToday(r) ? `🔔 ${r.platform} · today` : `Reported: ${r.platform}`) : null,
  });
  const gridStatus = async (id: string, status: 'APPROVED' | 'REJECTED' | 'PENDING') => { replace(await ottApi.update(id, { status })); };
  const setDate = async (id: string, releaseDate: string) => { replace(await ottApi.update(id, { releaseDate })); };
  const card = (r: OttRelease) => <ReleaseCard key={r.id + r.updatedAt} release={r} onChanged={replace} onRemoved={removeRow} onMakePost={() => makePost(r.id)} />;
  const grid = (items: OttRelease[]) => (
    <PosterGrid ottDomain="ott" items={items.map(toGrid)} onStatus={gridStatus} onPost={makePost} onSetDate={setDate}
      detail={id => { const r = rows.find(x => x.id === id); return r ? card(r) : null; }} />
  );
  const renderItems = (items: OttRelease[]) => (view === 'grid' ? grid(items) : <div className="space-y-3">{items.map(card)}</div>);
  /** the titles of this tab: by week (Upcoming) or one list */
  const renderTab = (items: OttRelease[]) => (tab === 'upcoming'
    ? [...(items.some(outToday) ? [['today', items.filter(outToday)] as [string, OttRelease[]]] : []), ...groupByWeek(items.filter(r => !outToday(r)))].map(([week, xs]) => (
        <section key={week} className="space-y-3">
          <h2 className={`text-sm font-bold uppercase tracking-wider ${week === 'today' ? 'text-pink-300' : 'text-slate-400'}`}>{week === 'today' ? `🔔 Out today • ${fmtDate(today, { weekday: 'short', day: 'numeric', month: 'short' })}` : weekLabel(week, today)} <span className="text-slate-600">({xs.length})</span></h2>
          {renderItems(xs)}
        </section>
      ))
    : items.length > 0 && renderItems(items));
  /** "Both": movies and series in two clear sections */
  const KindHead = ({ k, n }: { k: 'movie' | 'tv'; n: number }) => {
    const I = k === 'movie' ? Film : Tv;
    return (
      <h2 className={`flex items-center gap-2 border-b pb-2 text-lg font-bold ${k === 'movie' ? 'border-amber-800/60 text-amber-200' : 'border-sky-800/60 text-sky-200'}`}>
        <I className="h-5 w-5" /> {k === 'movie' ? 'Movies' : 'Series'} <span className="text-sm font-normal text-slate-500">({n})</span>
        <button onClick={() => setKind(k)} className="ml-auto text-xs font-normal text-slate-400 underline hover:text-white">{k === 'movie' ? 'Movies' : 'Series'} only</button>
      </h2>
    );
  };

  const collect = async () => {
    setCollecting(true);
    setCollectMsg(null);
    try {
      const s = await ottApi.collect();
      const t = s.trust || {};
      setCollectMsg(
        `Checked ${s.official.videos} official videos, ${s.tmdb.claims} TMDB India releases, ${s.news.headlinesSeen} news headlines; ` +
          `verified ${s.live.live}/${s.live.checked} titles live in India. ${s.created} new titles, ${s.evidenceAdded} new evidence. ` +
          `Now: ✅ ${t.CONFIRMED || 0} · 🟢 ${t.CORROBORATED || 0} · 🟡 ${t.REPORTED || 0} · 🔴 ${t.CONFLICT || 0}` +
          (s.movedBackToReview ? ` · ⚠ ${s.movedBackToReview} title(s) you had checked changed (new date/platform or a conflict) — their “✔ Checked by you” mark was removed.` : '.'),
      );
      await load();
    } catch (e) {
      setCollectMsg(`Collect failed: ${(e as Error).message}`);
    } finally {
      setCollecting(false);
    }
  };

  const tabs: Array<{ key: Tab; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }> = [
    { key: 'upcoming', label: 'Upcoming on OTT', icon: CalendarClock, count: visibleAll.filter(r => isUpcoming(r) || outToday(r)).length },
    { key: 'recent', label: 'Recently on OTT', icon: MonitorPlay, count: visibleAll.filter(r => isRecentlyOnOtt(r, today)).length },
    { key: 'all', label: 'All titles', icon: Library, count: visibleAll.length },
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

  return (
    <div className="flex flex-col h-full">
      <header className="p-6 pb-0 border-b border-slate-800 bg-[#0a0a0c] sticky top-0 z-10">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="text-3xl font-bold text-white">OTT Desk</h1>
            <p className="text-sm text-slate-400">
              Everything collected shows up here with how sure we are: ✅ Confirmed · 🟢 Corroborated · 🟡 Reported (one source) · 🔴 Conflict. Hide anything wrong with the eye button.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <CheckAll desk="ott" checks={checks} items={shown.map(r => ({ id: r.id, date: r.releaseDate }))} />
            <button onClick={collect} disabled={collecting} className="flex items-center gap-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-60 px-4 py-2 text-sm font-semibold">
              {collecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              {collecting ? 'Collecting & verifying… (~1 min)' : 'Collect & re-verify'}
            </button>
          </div>
        </div>
        <CheckSummary checks={checks} ids={filtered.map(r => r.id)} />
        {collectMsg && <div className="mb-3 text-xs text-slate-300 bg-slate-900 border border-slate-800 rounded-md px-3 py-2">{collectMsg}</div>}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-700 bg-slate-900 p-1 text-sm">
            {([['movie', 'Movies', Film], ['tv', 'Series', Tv], ['both', 'Both', Layers]] as const).map(([k, label, I]) => (
              <button key={k} onClick={() => setKind(k)}
                className={`flex items-center gap-1.5 rounded-md px-4 py-1.5 font-semibold ${kind === k ? (k === 'movie' ? 'bg-amber-500 text-black' : k === 'tv' ? 'bg-sky-500 text-black' : 'bg-slate-200 text-slate-900') : 'text-slate-400 hover:text-white'}`}>
                <I className="h-4 w-4" /> {label}
                <span className="text-[10px] opacity-70">{k === 'both' ? visibleAny.length : visibleAny.filter(r => r.contentType === k).length}</span>
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-500">{kind === 'both' ? 'Movies and series in separate sections — posts can mix both.' : kind === 'movie' ? 'Only movies — titles, posts and ready-mades.' : 'Only series — titles, posts and ready-mades.'}</span>
        </div>
        <nav className="flex gap-1 overflow-x-auto">
          {tabs.map(t => {
            const Icon = t.icon;
            return (
              <button key={t.key} onClick={() => { setTab(t.key); setPostTarget(null); }}
                className={`flex items-center gap-2 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 ${tab === t.key ? 'border-indigo-500 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'}`}>
                <Icon className="w-4 h-4" /> {t.label}
                {t.count !== undefined && t.count > 0 && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-800 text-slate-400">{t.count}</span>}
              </button>
            );
          })}
        </nav>
      </header>

      <OttScopeProvider scope={scope}>
      <div className="flex-1 overflow-y-auto p-6">
        {!loading && !error && !showPosts && <><TopStrip section="ott" className="mb-4" /><SpecialsStrip section="ott" className="mb-4" /><MoodStrip section="ott" className="mb-4" /></>}
        {!loading && !error && tab !== 'all' && (
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-1 text-sm">
              <button onClick={() => { setSection('titles'); setPostTarget(null); }} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold ${section === 'titles' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}>
                <Clapperboard className="w-4 h-4" /> Titles
              </button>
              <button onClick={() => setSection('posts')} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold ${section === 'posts' ? 'bg-pink-600 text-white' : 'text-slate-400 hover:text-white'}`}>
                <ImagePlus className="w-4 h-4" /> {STAGE_COPY[stage].panel}
              </button>
            </div>
            <p className="text-xs text-slate-400">{section === 'posts' ? STAGE_COPY[stage].panelHelp : `Press “Post” on any title for a post made for ${stage === 'upcoming' ? 'a title still to come' : 'a title already streaming'}.`}</p>
          </div>
        )}
        {!loading && !error && !showPosts && (
          <div className="mb-4 space-y-3">
            <OttFilterBar scope={scope} total={tabBase.length}
              items={list.map(r => ({ id: r.id, title: displayTitle(r), when: r.releaseDate ? fmtDate(r.releaseDate, { day: 'numeric', month: 'short' }) : null, reported: toGrid(r).reported }))} />
            <div className="flex flex-wrap items-center gap-2">
              {trustChips.map(([k, label]) => (
                <button key={k} onClick={() => setTrustPick(k)}
                  className={`rounded-full px-3 py-1 text-xs font-medium border ${trustPick === k ? 'bg-indigo-600 border-indigo-500 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`}>
                  {label} ({tabBase.filter(r => trustOk(r, k)).length})
                </button>
              ))}
              <span className="ml-auto"><ViewToggle view={view === 'list' ? 'grid' : view} setView={setView} options={['grid', 'cards']} /></span>
            </div>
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
          <PostBuilder key={`${stage}-${kind}-${postTarget || 'none'}`} stage={stage} kind={kind} approved={stagePool} all={rows} cinema={cinema} initialSingleId={postTarget} onChanged={replace} />
        ) : (
          <div className={`space-y-6 ${view === 'grid' ? '' : 'max-w-5xl'}`}>
            {tab === 'upcoming' && (adding
              ? <div className="space-y-1"><ManualAddForm onCreated={r => setRows(rs => [r, ...rs.filter(x => x.id !== r.id)])} /><button onClick={() => setAdding(false)} className="text-xs text-slate-500 hover:text-slate-300">Close</button></div>
              : <button onClick={() => setAdding(true)} className="flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs"><Plus className="w-3.5 h-3.5" /> Add a release you saw announced</button>)}
            {tab === 'recent' && (
              <p className="text-sm text-slate-400">
                Titles that arrived on OTT in the last {RECENT_DAYS} days. “Streaming in India” means it is listed as streaming in India right now; “Catalogue title” means an older film newly added (say “new to Netflix”, not “new release”).
              </p>
            )}
            {list.length === 0 && <div className="rounded-xl border border-dashed border-slate-700 p-12 text-center text-slate-500">Nothing here. Click “Collect & re-verify”, or change the filters.</div>}
            {kind === 'both'
              ? (['movie', 'tv'] as const).map(k => {
                  const xs = list.filter(r => r.contentType === k);
                  return xs.length > 0 && (
                    <div key={k} className="space-y-4">
                      <KindHead k={k} n={xs.length} />
                      {renderTab(xs)}
                    </div>
                  );
                })
              : renderTab(list)}
            {hidden.length > 0 && (
              <div className="pt-4">
                <button onClick={() => setShowHidden(!showHidden)} className="text-xs text-slate-500 hover:text-slate-300">{showHidden ? 'Close' : 'Show'} {hidden.length} hidden</button>
                {showHidden && <div className="mt-3">{renderItems(hidden)}</div>}
              </div>
            )}
          </div>
        )}
      </div>
      </OttScopeProvider>
    </div>
  );
}
