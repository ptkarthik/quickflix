'use client';
/* eslint-disable @next/next/no-img-element */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Check, CheckCircle2, Clapperboard, Loader2, Pencil, RefreshCw, RotateCcw, ShieldCheck, Trash2, X, Zap } from 'lucide-react';
import { useBack } from '@/components/layout/BackBar';
import { AiCaptionCopy, OTT_CTAS, OttRelease, addDays, isVerified, ottApi, ottCtaOf, posterUrl, releasedCaption, todayIst, upcomingCaption, weekStart } from '@/lib/ott';
import { STAGE_COPY, Stage, comingLine, sinceLine, stageOf, verdictOf } from '@/lib/ottStage';
import { CinemaRelease, cinemaApi } from '@/lib/cinema';
import { CINEMA_CTAS, CinemaPostKind, cinemaDateLine, cinemaListCaption, ctaOf, recentDateChange, ticketVerdict } from '@/lib/cinemaCaptions';
import { WORLD_CTAS, WorldTitle, awardLabel, ratingLabel, worldApi, worldCtaOf, worldListCaption } from '@/lib/world';
import { CINEMA_DOMAIN, OTT_DOMAIN, PostItem, WORLD_DOMAIN, cinemaPostItem, worldPostItem } from '@/lib/postDomain';
import { DEFAULT_CHOICE, ThemeChoice } from '@/lib/themes';
import { WORLD_LANGS, baseTemplate, buildInLanguages, confirmedCinema, confirmedOtt, officialOtt, readyOrder, dateStatus, deskLanguages, platformKind, platformOf, langLabel, recountText } from '@/lib/readyPosts';
import { Desk, Dropped, ReadyInput, ReadyPost, ReadyStatus, buildCinema, buildOtt, buildWorld, cinemaMisfit, keepPeriods, ottMisfit, ottNext, readyApi, readyStage, worldScope, usable, worldMisfit, worldPresetOf } from '@/lib/readyPosts';
import { MoodAbout, buildMoods, moodCaption, moodIdOf, moodsApi, ownNotes } from '@/lib/moods';
import { isTribute, specialIdOf, specialsApi } from '@/lib/specials';
import { FindStart, startFrom, startOf, topApi, topIdOf, topKindOf } from '@/lib/topLists';
import { CornerSticker, STICKER_SHAPES, Sticker, StickerChoice, stickerShape } from './Sticker';
import { answerOf, checksLoaded, loadChecks, runAll, useChecks } from '@/lib/titleCheck';
import { useStored } from '@/lib/useStored';
import { SlideBrand } from './OttSlides';
import { CarouselComposer, CustomSlide, TitleSlideExtras } from './CarouselComposer';
import { ClickToScroll } from './ClickToScroll';
import { TitleFinder } from './TitleFinder';
import { MOST, MoviePicker } from './MoviePicker';
import { movedTo } from '@/lib/postOrder';

export type ReadyRow = Row;
type Row = Omit<ReadyPost, 'status'> & { status: ReadyStatus };
/** you put this title on the post yourself */
const ownPick = (p: Pick<Row, 'preview'>, id: string) => !!p.preview?.find(x => x.id === id)?.own;
const DOMAIN = { ott: OTT_DOMAIN, cinema: CINEMA_DOMAIN, world: WORLD_DOMAIN };
const DESK_WORD = { ott: 'OTT', cinema: 'Cinema', world: 'World' };

/**
 * "Ready-made" mode of a desk's post builder: posts the app makes every day from your titles.
 * Open one → everything in the normal carousel editor works (themes, slides, Reel, caption) → Post (with the usual confirm).
 */
export function ReadyPosts({ desk, ott = [], cinema = [], brand, extraTags, controlsTop, onAddedTitles, onApprovedOtt, onApprovedCinema, stage, worldKind, ottKind }: {
  desk: Desk;
  /** OTT desk: only posts made of movies / of series ('both' or unset = every post) */
  ottKind?: 'movie' | 'tv' | 'both';
  /** OTT desk: show only the posts for this tab (upcoming titles / titles already streaming) */
  stage?: Stage;
  /** World: only the movie or the series lists (mixed lists show in both) */
  worldKind?: 'movie' | 'tv';
  /** OTT desk: all its releases (approved + trusted ones waiting for review are used) */
  ott?: OttRelease[];
  /** Cinema desk: all its releases (same rule) */
  cinema?: CinemaRelease[];
  /** titles you approved with "Accept" — the desk updates its lists */
  onApprovedOtt?: (r: OttRelease) => void;
  onApprovedCinema?: (r: CinemaRelease) => void;
  brand: SlideBrand;
  extraTags: string;
  controlsTop: React.ReactNode;
  /** World: titles approved through "Accept" (so the desk's lists can update) */
  onAddedTitles?: (ids: string[]) => void;
}) {
  /** follows the clock: a page left open overnight moves on to the new day by itself */
  const [today, setToday] = useState(todayIst);
  useEffect(() => { const t = setInterval(() => setToday(todayIst()), 60000); return () => clearInterval(t); }, []);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [lastRefresh, setLastRefresh] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  /** opened with the card's Movies button: only to choose its movies */
  const [picking, setPicking] = useState(false);
  /** every title in the ready-mades of this desk */
  const inReady = useMemo(() => new Set((rows || []).filter(r => r.status === 'READY' || r.status === 'NEEDS_OK').flatMap(r => r.itemIds)), [rows]);
  const [view, setView] = useState<'todo' | 'posted'>('todo');
  const [group, setGroup] = useState<string>('All');
  /** only one platform's posts */
  const [plat, setPlat] = useState<string | null>(null);
  const autoRan = useRef(false);
  /** languages you want every ready-made list in too (Tamil, Malayalam, Chinese…) — remembered per desk */
  const langKey = `ready.langs.${desk}`;
  const [langs, setLangsState] = useState<string[]>(() => {
    try { return typeof window === 'undefined' ? [] : (JSON.parse(localStorage.getItem(langKey) || '[]') as string[]); } catch { return []; }
  });
  const [langOpen, setLangOpen] = useState(false);

  // the Check button's answers: a new one can put a title in the posts or take it out
  const answers = useChecks('ott').done;
  const okOtt = useCallback((r: OttRelease) => confirmedOtt(r, answerOf('ott', r.id), today), [today]);
  const cinemaAnswers = useChecks('cinema').done;
  const okCinema = useCallback((r: CinemaRelease) => confirmedCinema(r, answerOf('cinema', r.id)), []);
  const okSig = useMemo(() => (answers && cinemaAnswers && desk !== 'world' ? [...ott.map(r => (okOtt(r) ? 1 : 0)), '|', ...(desk === 'cinema' ? cinema.map(r => (okCinema(r) ? 1 : 0)) : [])].join('') : ''), [desk, ott, cinema, okOtt, okCinema, answers, cinemaAnswers]);
  const ottById = useMemo(() => new Map(ott.map(r => [r.id, r])), [ott]);
  const cinemaById = useMemo(() => new Map(cinema.map(r => [r.id, r])), [cinema]);

  const load = useCallback(async () => {
    const res = await readyApi.list(desk);
    setRows(res.posts);
    setLastRefresh(res.lastRefresh);
    return res;
  }, [desk]);

  /** what the posts are made from: today, and every title's date, platform and status. Changed = the posts are made again. */
  const sigKey = `ready.made.${desk}`;
  const sig = useMemo(() => {
    if (desk === 'world') return '';
    let h = 0;
    const src = [today, langs.join(), okSig, ...ott.map(r => [r.id, r.releaseDate, r.platform, r.status, r.trust, r.liveStatus, r.myRating].join()), ...cinema.map(r => [r.id, r.releaseDate, r.ottDate, r.status, r.trust, r.myRating].join())].sort().join('|');
    for (let i = 0; i < src.length; i++) h = (h * 31 + src.charCodeAt(i)) | 0;
    return `${today}:v5:${h}`;
  }, [desk, today, langs, ott, cinema, okSig]);
  /** may this title be on this ready-made? ("From Cinemas to OTT": its streaming title must be confirmed) */
  const titleOk = useCallback((templateId: string, id: string): boolean => {
    if (desk === 'world') return true;
    if (desk === 'ott') { const t = ottById.get(id); return !!t && okOtt(t); }
    const c = cinemaById.get(id);
    if (!c) return false;
    return baseTemplate(templateId) === 'leaving' ? !!ottNext({ ...c, ottDate: null }, ott.filter(okOtt)) : okCinema(c);
  }, [desk, ott, ottById, cinemaById, okOtt, okCinema]);
  /** the moods with only their confirmed titles (a mood needs two) */
  const confirmedOnly = useCallback((posts: ReadyInput[]) => (desk === 'world' ? posts : posts.flatMap(p => {
    const ids = p.itemIds.filter(id => titleOk(p.templateId, id));
    if (ids.length < 2) return [];
    return ids.length === p.itemIds.length ? [p] : [{ ...p, itemIds: ids, preview: p.preview.filter(x => ids.includes(x.id)), heading: recountText(p.heading, p.itemIds.length, ids.length), subheading: recountText(p.subheading, p.itemIds.length, ids.length) }];
  })), [desk, titleOk]);
  /** Today's refresh: build every post, keep your edits (dropping titles that stopped qualifying), clear old periods. */
  const refresh = useCallback(async (existing?: Row[], langsNow: string[] = langs) => {
    setBusy(desk === 'world' ? 'Filling the ready-made lists… (about a minute)' : 'Making today’s ready-made posts…');
    setMsg(null);
    try {
      const current = existing ?? (await readyApi.list(desk)).posts;
      let posts: ReadyInput[] = [];
      const drops: Array<{ id: string; itemIds: string[]; dropped: Dropped[] }> = [];
      const at = new Date().toISOString();
      const edited = current.filter(p => p.edited && p.status !== 'POSTED' && p.status !== 'DISMISSED');
      if (desk === 'ott') {
        // last-minute changes: this week's and next week's confirmed titles are looked up again before they go in a post
        await loadChecks('ott');
        const due = ott.filter(r => r.status === 'PENDING' && r.releaseDate && r.releaseDate >= addDays(today, -7) && r.releaseDate <= addDays(today, 14) && officialOtt(r) && !answerOf('ott', r.id));
        if (due.length) { setBusy(`Checking ${due.length} title${due.length === 1 ? '' : 's'} for last-minute changes…`); await runAll('ott', due.map(r => r.id)); }
        posts = [...buildOtt(ott, today, cinema, okOtt), ...buildInLanguages(ott, langsNow, items => buildOtt(items, today, cinema, okOtt))];
        for (const p of edited) {
          const bad = p.itemIds.map(id => ({ id, why: ottMisfit(ottById.get(id), p, ownPick(p, id)) })).filter(x => x.why);
          if (bad.length) drops.push({ id: p.id, itemIds: p.itemIds.filter(id => !bad.some(b => b.id === id)), dropped: bad.map(b => ({ id: b.id, title: ottById.get(b.id)?.title || p.preview?.find(x => x.id === b.id)?.title || 'A title', why: b.why!, at })) });
        }
      } else if (desk === 'cinema') {
        // what is running now, or comes in the next weeks, is looked up live: only proven films go in
        await Promise.all([loadChecks('cinema'), loadChecks('ott')]);
        const due = cinema.filter(r => r.status === 'PENDING' && isVerified(r) && r.releaseDate && r.releaseDate >= addDays(today, -35) && r.releaseDate <= addDays(today, 14) && !answerOf('cinema', r.id));
        if (due.length) { setBusy(`Checking ${due.length} film${due.length === 1 ? '' : 's'} live: only confirmed ones go in… (about a minute)`); await runAll('cinema', due.map(r => r.id)); }
        const sure = ott.filter(okOtt);
        posts = [...buildCinema(cinema, today, sure, okCinema), ...buildInLanguages(cinema, langsNow, items => buildCinema(items, today, sure, okCinema))];
        for (const p of edited) {
          const bad = p.itemIds.map(id => ({ id, why: cinemaMisfit(cinemaById.get(id), p, today, ownPick(p, id)) })).filter(x => x.why);
          if (bad.length) drops.push({ id: p.id, itemIds: p.itemIds.filter(id => !bad.some(b => b.id === id)), dropped: bad.map(b => ({ id: b.id, title: cinemaById.get(b.id)?.title || p.preview?.find(x => x.id === b.id)?.title || 'A film', why: b.why!, at })) });
        }
      } else {
        const recent = await readyApi.recentlyPosted('world').catch(() => []);
        posts = await buildWorld(today, recent, 10, langsNow);
        for (const p of edited) {
          const titles = await Promise.all(p.itemIds.map(id => worldApi.get(id).catch(() => undefined)));
          const bad = p.itemIds.map((id, i) => ({ id, why: worldMisfit(titles[i]) })).filter(x => x.why);
          if (bad.length) drops.push({ id: p.id, itemIds: p.itemIds.filter(id => !bad.some(b => b.id === id)), dropped: bad.map(b => ({ id: b.id, title: p.preview?.find(x => x.id === b.id)?.title || 'A title', why: b.why!, at })) });
        }
      }
      posts = [...confirmedOnly(await buildMoods(desk, langsNow, today)), ...posts];
      const res = await readyApi.sync(desk, { today, posts, drops, keepPeriods: keepPeriods(desk, today) });
      if (sig) try { localStorage.setItem(sigKey, sig); } catch { /* checked again next time */ }
      await load();
      const droppedN = drops.reduce((a, d) => a + d.dropped.length, 0);
      setMsg({ text: `Refreshed: ${res.added} new, ${res.refreshed} updated${res.kept ? `, ${res.kept} of yours kept as you left them` : ''}${droppedN ? `, ${droppedN} title${droppedN === 1 ? '' : 's'} dropped from your edited posts (see the card)` : ''}${res.removed ? `, ${res.removed} old removed` : ''}.` });
    } catch (e) {
      setMsg({ text: (e as Error).message, err: true });
    } finally {
      setBusy(null);
    }
  }, [desk, ott, cinema, ottById, cinemaById, today, load, langs, sig, sigKey, okOtt, okCinema, confirmedOnly]);

  // a date passed, or a title came, moved or was hidden → the posts follow by themselves (never while you have one open)
  const tried = useRef('');
  useEffect(() => {
    if (!sig || !rows || busy || openId || tried.current === sig || !(desk === 'ott' ? ott : cinema).length) return;
    const t = setTimeout(() => {
      tried.current = sig;
      let made: string | null = null;
      try { made = localStorage.getItem(sigKey); } catch { /* not known: make them */ }
      if (made !== sig || lastRefresh !== today) refresh();
    }, 1200);
    return () => clearTimeout(t);
  }, [sig, sigKey, rows, busy, openId, desk, ott, cinema, lastRefresh, today, refresh]);

  // first visit of the day → refresh automatically (once)
  useEffect(() => {
    let stop = false;
    readyApi.list(desk).then(res => {
      if (stop) return;
      setRows(res.posts);
      setLastRefresh(res.lastRefresh);
      if (autoRan.current) return;
      autoRan.current = true;
      // OTT and Cinema: the effect above does it
      if (res.lastRefresh !== today) { if (desk === 'world') refresh(res.posts); }
      // the weekday moods may have been read after today's refresh (or only one was made on the Moods page) — add the missing ones
      // (OTT and Cinema: only with the check's answers known, so an unconfirmed title never slips in)
      else buildMoods(desk, langs, today).then(async found => {
        await loadChecks(desk === 'cinema' ? 'cinema' : 'ott');
        const all = confirmedOnly(found);
        const have = new Set(res.posts.map(p => `${p.templateId}|${p.periodKey}`));
        const posts = all.filter(p => !have.has(`${p.templateId}|${p.periodKey}`));
        if (posts.length) { await readyApi.sync(desk, { today, posts }); if (!stop) await load(); }
      }).catch(() => null);
    }, e => setMsg({ text: (e as Error).message, err: true }));
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desk]);

  /** the languages this desk can make lists in: World any; OTT / Cinema the ones it has titles in */
  const langChoices = desk === 'world'
    ? WORLD_LANGS.map(l => ({ code: l.code, label: l.label, n: null as number | null }))
    : deskLanguages((desk === 'ott' ? ott : cinema).filter(r => usable(r as never)));
  const toggleLang = (code: string) => {
    const next = langs.includes(code) ? langs.filter(x => x !== code) : [...langs, code];
    setLangsState(next);
    try { localStorage.setItem(langKey, JSON.stringify(next)); } catch { /* this visit only */ }
    // build the new language's lists now (a removed language's untouched lists are cleared by the refresh)
    refresh(undefined, next);
    if (!langs.includes(code)) setGroup(`🗣 ${langLabel(code)}`);
  };
  const patchRow = (r: Row) => setRows(rs => rs?.map(x => (x.id === r.id ? r : x)) || null);
  const dismiss = async (r: Row) => {
    if (!confirm(`Delete “${r.heading}”?\n\nIt won't be made again for this ${r.periodKey === today ? 'day' : 'week'}.`)) return;
    await readyApi.update(r.id, { status: 'DISMISSED' });
    setRows(rs => rs?.filter(x => x.id !== r.id) || null);
    if (openId === r.id) setOpenId(null);
  };

  const open = rows?.find(r => r.id === openId) || null;
  if (open) {
    return (
      <ReadyEditor key={open.id} desk={desk} post={open} ott={ottById} cinema={cinemaById} allOtt={ott} allCinema={cinema} brand={brand} extraTags={extraTags} controlsTop={controlsTop}
        ready={inReady} sure={id => titleOk(open.templateId, id)} picking={picking} onPicked={() => { setPicking(false); setOpenId(null); }}
        onBack={() => setOpenId(null)} onSaved={patchRow} onDelete={() => dismiss(open)} onApproved={onAddedTitles}
        onApprovedOtt={onApprovedOtt} onApprovedCinema={onApprovedCinema} />
    );
  }

  // posts from an earlier week/day are only still here because you edited them — mark them and put them last
  const current = new Set(keepPeriods(desk, today));
  const isOld = (r: Row) => !current.has(r.periodKey);
  /** the release dates of a post's titles as they are now */
  const datesOf = (r: Row) => (desk === 'world' ? [] : r.itemIds.flatMap(id => { const t = desk === 'ott' ? ottById.get(id) : cinemaById.get(id); return t ? [t.releaseDate] : []; }));
  /** OTT "Movies" / "Series": a post fits when every title on it is that kind */
  const postKinds = (r: Row) => new Set(r.itemIds.map(id => ottById.get(id)?.contentType).filter(Boolean));
  // a movies-only version of a platform post shows in the Movies view only ("Both" has the post with everything on it)
  const hasOwnKind = (r: Row) => !!platformOf(r.templateId) && !r.edited && r.status !== 'POSTED' && (rows || []).some(x => x.templateId === `${baseTemplate(r.templateId)}~${ottKind}`);
  const kindFits = (r: Row) => desk !== 'ott' || (!ottKind || ottKind === 'both' ? !platformKind(r.templateId) || r.edited || r.status === 'POSTED' : platformKind(r.templateId) ? platformKind(r.templateId) === ottKind : !hasOwnKind(r) && [...postKinds(r)].every(k => k === ottKind));
  const mixedHidden = desk === 'ott' && ottKind && ottKind !== 'both'
    ? (rows || []).filter(r => (r.status === 'READY' || r.status === 'NEEDS_OK') && (!stage || readyStage(desk, r, today, datesOf(r)) === stage) && !kindFits(r) && postKinds(r).has(ottKind)).length
    : 0;
  /** titles of a post that aren't confirmed */
  const doubtful = (r: Row) => (desk === 'world' || r.status === 'POSTED' ? 0 : r.itemIds.filter(id => !titleOk(r.templateId, id)).length);
  /** an untouched post shows only when every title on it is confirmed; one you edited stays, and says how many aren't */
  const sure = (r: Row) => desk === 'world' || r.edited || (checksLoaded(desk) && doubtful(r) === 0);
  const inStage = (r: Row) => desk === 'world'
    ? !worldKind || (topKindOf(r.templateId) ?? worldScope(r.templateId, today)?.filter.kind ?? worldKind) === worldKind
    : (!stage || readyStage(desk, r, today, datesOf(r)) === stage) && kindFits(r);
  // the same list made on several days: show the newest, plus any older copy you already edited
  const newest = new Map<string, string>();
  for (const r of rows || []) if (r.status === 'READY' || r.status === 'NEEDS_OK') if ((newest.get(r.templateId) || '') < r.periodKey) newest.set(r.templateId, r.periodKey);
  const latestCopy = (r: Row) => r.edited || newest.get(r.templateId) === r.periodKey;
  const todo = (rows || []).filter(inStage).filter(r => (r.status === 'READY' || r.status === 'NEEDS_OK') && latestCopy(r) && sure(r)).sort((a, b) => Number(isOld(a)) - Number(isOld(b)) || (desk === 'ott' ? readyOrder(a, b) : 0));
  const posted = (rows || []).filter(inStage).filter(r => r.status === 'POSTED').sort((a, b) => (b.postedAt || '').localeCompare(a.postedAt || ''));
  const shown = view === 'posted' ? posted : todo;
  const groups = ['All', ...new Set(todo.map(r => r.group))];
  /** every platform with a post here, named as on the desk */
  const plats = [...new Map(todo.flatMap(r => { const p = platformOf(r.templateId); return p ? [[p, r] as const] : []; })).keys()]
    .map(id => ({ id, label: ott.find(o => o.platform && o.platform.toLowerCase().replace(/[^a-z0-9]+/g, '-') === id)?.platform || id, n: todo.filter(r => platformOf(r.templateId) === id).length }))
    .sort((a, b) => a.label.localeCompare(b.label));
  /** posts with titles from two or more platforms */
  const isMix = (r: Row) => new Set(r.itemIds.map(id => ottById.get(id)?.platform).filter(Boolean)).size > 1;
  const mixN = desk === 'ott' ? todo.filter(isMix).length : 0;
  const onPlat = plat === '*mix' ? (mixN ? plat : null) : plats.some(p => p.id === plat) ? plat : null;
  const list = view === 'posted' ? shown : onPlat ? shown.filter(r => (onPlat === '*mix' ? isMix(r) : platformOf(r.templateId) === onPlat)) : group === 'All' ? shown : shown.filter(r => r.group === group);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(380px,560px)_1fr] gap-5 items-start">
        <div className="space-y-4">{controlsTop}</div>
        <section className="space-y-2 rounded-xl border border-amber-800/50 bg-amber-950/10 p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-amber-200"><Zap className="w-4 h-4" /> {stage && desk !== 'world' ? `Ready-made — ${desk === 'cinema' ? (stage === 'upcoming' ? 'films coming to cinemas' : 'films in cinemas now') : STAGE_COPY[stage].panel.toLowerCase().replace(/^posts for /, '')}` : `Ready-made ${DESK_WORD[desk]} posts`}</h3>
          {stage && desk === 'ott' && <p className="text-xs text-amber-100/80">{STAGE_COPY[stage].panelHelp}</p>}
          <p className="text-xs text-slate-400">
            {stage && desk === 'cinema' ? (stage === 'upcoming'
              ? 'Only confirmed films: announced by the makers, proven to be running, or checked by you. Made every day: this week, this weekend, next week, this month, coming soon, box office clashes (same language, same day) and date changes. Each film shows its date and a countdown.'
              : 'Only confirmed films: proven to be running now (tickets and box office), or checked by you. Made every day: now showing (by language and genre), worth the ticket? (films you rated) and films heading from cinemas to OTT with their streaming dates.') + ' '
              : stage && desk === 'ott' ? (stage === 'upcoming'
              ? 'Only confirmed titles: announced by the platform itself, streaming now, or checked by you. Made every day: this week, day by day, this weekend and next week (mixed, by language, platform, movies / series), coming soon, what’s coming to every platform, and films heading from cinemas to OTT. Each title shows its date and a countdown.'
              : 'Made every day: just landed, out today, watch or skip (titles you rated), straight from cinemas, what’s streaming now on every platform, and picks by genre and language. Each title shows since when it’s streaming and your verdict.') + ' ' : null}
            {stage && desk !== 'world' ? null : desk === 'world'
              ? 'Every ready-made list filled with the best-rated titles, plus fresh mixes every day. Titles you posted in the last 30 days are skipped.'
              : `Made every day — this week’s releases by language, platform and genre, what’s ${desk === 'ott' ? 'streaming now' : 'in cinemas now'}, what’s coming. Uses ✅ Confirmed / 🟢 Corroborated titles and ones you checked yourself. A title you hide or that moves out of the week is dropped automatically.`}
            {desk === 'world' ? ' Posts with titles you haven’t approved say “Needs your OK”; Accept approves them.' : ''} Nothing is posted without your click.
            {' '}Open one to change anything; your edits are kept.
          </p>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button onClick={() => refresh()} disabled={!!busy} className="flex items-center gap-1.5 rounded-md bg-amber-600 hover:bg-amber-500 disabled:opacity-50 px-3 py-1.5 font-semibold text-black">
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />} Refresh now
            </button>
            <span className="text-slate-500">{busy || (lastRefresh ? `Last refreshed ${lastRefresh === today ? 'today' : lastRefresh}` : 'Not made yet')}</span>
          </div>
          {msg && <p className={`text-xs ${msg.err ? 'text-red-400' : 'text-emerald-300'}`}>{msg.text}</p>}
          {mixedHidden > 0 && <p className="text-xs text-slate-400">Showing {ottKind === 'movie' ? 'movie' : 'series'}-only posts. {mixedHidden} more mix movies and series — pick <b>Both</b> at the top to see them.</p>}
          <div className="space-y-1.5 border-t border-amber-900/40 pt-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-semibold text-amber-200">🗣 By language</span>
              <span className="text-slate-500">— every list again with only {desk === 'world' ? 'that language’s movies & series' : 'that language’s titles'}</span>
              <button onClick={() => setLangOpen(o => !o)} className="ml-auto rounded-md bg-slate-800 px-2 py-0.5 text-slate-300 hover:text-white">{langOpen ? 'Done' : langs.length ? 'Change' : 'Pick languages'}</button>
            </div>
            {langs.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {langs.map(l => (
                  <button key={l} onClick={() => { setGroup(`🗣 ${langLabel(l)}`); setPlat(null); }} className={`rounded-full px-2.5 py-1 text-xs ${group === `🗣 ${langLabel(l)}` ? 'bg-amber-500 font-semibold text-black' : 'bg-amber-900/40 text-amber-100 hover:bg-amber-800/60'}`}>
                    {langLabel(l)} · {todo.filter(r => r.group === `🗣 ${langLabel(l)}`).length}
                  </button>
                ))}
              </div>
            )}
            {langOpen && (
              <div className="flex flex-wrap gap-1.5 rounded-md bg-slate-950/60 p-2">
                {langChoices.length === 0 && <span className="text-xs text-slate-500">No titles with a language yet.</span>}
                {langChoices.map(l => (
                  <button key={l.code} onClick={() => toggleLang(l.code)} disabled={!!busy}
                    className={`rounded-full px-2.5 py-1 text-xs disabled:opacity-50 ${langs.includes(l.code) ? 'bg-amber-500 font-semibold text-black' : 'bg-slate-800 text-slate-300 hover:text-white'}`}>
                    {langs.includes(l.code) ? '✓ ' : ''}{l.label}{l.n != null ? ` (${l.n})` : ''}
                  </button>
                ))}
                {desk === 'world' && <p className="w-full text-[11px] text-slate-500">Lists with too few titles in a language are skipped — fill more from TMDB on the Movies tab (“Fill from TMDB”) to get more.</p>}
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex rounded-lg bg-slate-900 p-1 border border-slate-800 text-xs mr-2">
          <button onClick={() => setView('todo')} className={`rounded-md px-3 py-1.5 font-semibold ${view === 'todo' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}>To post ({todo.length})</button>
          <button onClick={() => setView('posted')} className={`rounded-md px-3 py-1.5 font-semibold ${view === 'posted' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}>Posted ({posted.length})</button>
        </div>
        {view === 'todo' && groups.map(g => (
          <button key={g} onClick={() => { setGroup(g); setPlat(null); }} className={`rounded-full px-2.5 py-1 text-xs ${group === g && !onPlat ? 'bg-amber-500 text-black font-semibold' : 'bg-slate-800 text-slate-300 hover:text-white'}`}>
            {g}{g !== 'All' ? ` · ${todo.filter(r => r.group === g).length}` : ''}
          </button>
        ))}
      </div>

      {view === 'todo' && plats.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Posts by platform">
          <span className="mr-1 text-xs font-semibold text-slate-300">📺 By platform</span>
          {([[null, 'All', todo.length], ['*mix', '🔀 Mixed platforms', mixN]] as const).filter(x => x[2] > 0).map(([id, label, n]) => (
            <button key={label} aria-pressed={onPlat === id} onClick={() => { setPlat(id); setGroup('All'); }} className={`rounded-full px-2.5 py-1 text-xs ${onPlat === id ? 'bg-sky-500 font-semibold text-black' : 'bg-slate-800 text-slate-300 hover:text-white'}`}>{label} · {n}</button>
          ))}
          {plats.map(p => (
            <button key={p.id} aria-pressed={onPlat === p.id} onClick={() => setPlat(onPlat === p.id ? null : p.id)} className={`rounded-full px-2.5 py-1 text-xs ${onPlat === p.id ? 'bg-sky-500 font-semibold text-black' : 'bg-slate-800 text-slate-300 hover:text-white'}`}>{p.label} · {p.n}</button>
          ))}
        </div>
      )}

      {rows === null ? (
        <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-amber-400" /></div>
      ) : list.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-700 p-8 text-center text-sm text-slate-500">
          {busy ? busy : view === 'posted' ? 'Nothing posted from here yet.' : desk === 'world' ? 'No ready-made posts yet — press Refresh now.' : `No ready-made posts — approve some ${desk === 'ott' ? 'OTT releases' : 'films'} for this week, then Refresh now.`}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
          {list.map(r => <ReadyCard key={r.id} r={r} doubtful={r.edited ? doubtful(r) : 0} when={view === 'todo' ? dateStatus(datesOf(r), today, desk === 'cinema' ? 'in cinemas' : 'streaming') : null} old={view === 'todo' && isOld(r)} onOpen={() => { setPicking(false); setOpenId(r.id); }} onMovies={() => { setPicking(true); setOpenId(r.id); }} onDelete={() => dismiss(r)} />)}
        </div>
      )}
    </div>
  );
}

function ReadyCard({ r, doubtful = 0, when, old, onOpen, onMovies, onDelete }: { r: Row; /** choose which movies are on it */ onMovies: () => void; /** what its titles are doing today */ when?: ReturnType<typeof dateStatus>; /** titles you kept that aren't confirmed */ doubtful?: number; old?: boolean; onOpen: () => void; onDelete: () => void }) {
  const pics = (r.preview || []).slice(0, 5);
  return (
    <div className={`group flex flex-col rounded-xl border bg-slate-900/70 p-3 ${old ? 'opacity-60 ' : ''}${r.status === 'NEEDS_OK' ? 'border-amber-700/60' : r.status === 'POSTED' ? 'border-emerald-800/60' : 'border-slate-800 hover:border-slate-600'}`}>
      <button onClick={onOpen} className="text-left space-y-2">
        <div className="flex h-24 gap-1 overflow-hidden rounded-md bg-slate-950">
          {pics.length === 0 && <div className="flex-1" />}
          {pics.map(p => (
            p.poster ? <img key={p.id} src={posterUrl(p.poster, 'w342') || ''} alt="" className="h-full w-16 shrink-0 object-cover" />
              : <div key={p.id} className="flex h-full w-16 shrink-0 items-center justify-center bg-slate-800 p-1 text-center text-[9px] text-slate-400">{p.title}</div>
          ))}
        </div>
        <div className="text-[10px] uppercase tracking-wider text-slate-500">{r.emoji} {r.group}</div>
        <div className="font-bold leading-tight text-slate-100">{r.heading}</div>
        <div className="line-clamp-2 text-[11px] text-slate-400">{(r.preview || []).map(p => p.title).join(' · ') || `${r.itemIds.length} titles`}</div>
      </button>
      <div className="mt-2 flex flex-wrap items-center gap-1 text-[10px]">
        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">{r.itemIds.length} title{r.itemIds.length === 1 ? '' : 's'}</span>
        {when && <span className={`rounded px-1.5 py-0.5 ${when.tone === 'today' ? 'bg-pink-500/20 text-pink-200' : when.tone === 'out' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-indigo-500/20 text-indigo-200'}`}>{when.text}</span>}
        {r.status === 'NEEDS_OK' && <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300">Needs your OK</span>}
        {r.status === 'POSTED' && <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-300">Posted {r.postedAt ? new Date(r.postedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''}</span>}
        {r.edited && <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-sky-300">Edited by you</span>}
        {doubtful > 0 && <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300" title="You edited this post, so nothing was taken out. Open it to see and remove them.">{doubtful} not confirmed</span>}
        {old && <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-red-300" title={`Made for ${r.windowFrom && r.windowTo ? `${r.windowFrom} – ${r.windowTo}` : `the week of ${r.periodKey}`} — kept only because you edited it. Its “this week” dates are out of date; delete it or check before posting.`}>Out of date · {r.windowFrom ? r.windowFrom.slice(5) : r.periodKey.slice(5)}</span>}
        {r.dropped.length > 0 && <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-red-300" title={r.dropped.map(d => `${d.title}: ${d.why}`).join('\n')}>{r.dropped.length} dropped</span>}
        <span className="ml-auto flex gap-1 opacity-70 group-hover:opacity-100">
          {r.permalink && <a href={r.permalink} target="_blank" rel="noreferrer" className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200 hover:bg-slate-700">View</a>}
          {r.status !== 'POSTED' && <button onClick={onMovies} title="Add, insert, remove or reorder its movies" className="flex items-center gap-1 rounded bg-pink-600 px-2 py-0.5 font-semibold text-white hover:bg-pink-500"><Clapperboard className="w-3 h-3" /> Movies</button>}
          <button onClick={onOpen} className="flex items-center gap-1 rounded bg-indigo-600 px-2 py-0.5 font-semibold text-white hover:bg-indigo-500"><Pencil className="w-3 h-3" /> Open</button>
          {r.status !== 'POSTED' && <button onClick={onDelete} title="Delete" className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-400 hover:text-red-400"><Trash2 className="w-3 h-3" /></button>}
        </span>
      </div>
    </div>
  );
}

// ───────────────────────── one ready-made post, in the carousel editor ─────────────────────────

const CAPTION_HEAD = /^(🍿 OTT Releases This Week.*|🎬 New in Cinemas This Week.*|🗓 .* in Cinemas|🍿 Now Playing in Cinemas|⚠️ Release Date Updates)$/m;

export function ReadyEditor({ desk, post, ott, cinema, allOtt, allCinema, brand, extraTags, controlsTop, onBack, onSaved, onDelete, onApproved, onApprovedOtt, onApprovedCinema, ready, sure, picking = false, onPicked }: {
  /** titles of all ready-mades (the movie picker starts with them) */ ready?: Set<string>;
  /** is a title confirmed? */ sure?: (id: string) => boolean;
  /** opened only to choose its movies: `onPicked` when done */ picking?: boolean; onPicked?: () => void;
  desk: Desk; post: Row; ott: Map<string, OttRelease>; cinema: Map<string, CinemaRelease>; allOtt: OttRelease[]; allCinema: CinemaRelease[];
  brand: SlideBrand; extraTags: string; controlsTop: React.ReactNode;
  onBack: () => void; onSaved: (r: Row) => void; onDelete: () => void; onApproved?: (ids: string[]) => void;
  onApprovedOtt?: (r: OttRelease) => void; onApprovedCinema?: (r: CinemaRelease) => void;
}) {
  useBack(true, onBack);
  /** approved here (before the desk's lists catch up) */
  const [okHere, setOkHere] = useState<Set<string>>(new Set());
  const today = todayIst();
  const domain = DOMAIN[desk];
  const [ids, setIds] = useState<string[]>(post.itemIds);
  const [kicker, setKicker] = useState(post.kicker);
  const [heading, setHeading] = useState(post.heading);
  const [sub, setSub] = useState(post.subheading);
  const [notes, setNotes] = useState<Record<string, string>>(() => ownNotes(post.notes));
  const [cta, setCta] = useState(post.cta || (desk === 'world' ? 'watched' : desk === 'cinema' ? 'book' : 'auto'));
  const [numbered, setNumbered] = useState(post.numbered ?? true);
  const [theme, setTheme] = useState<ThemeChoice>({ ...DEFAULT_CHOICE, base: post.themeBase || 'auto' });
  const [customSlides, setCustomSlides] = useState<CustomSlide[]>([]);
  const [hideCover, setHideCover] = useState(false);
  const [includeOutro, setIncludeOutro] = useState(true);
  const [status, setStatus] = useState<ReadyStatus>(post.status);
  const [save, setSave] = useState<'saved' | 'saving' | 'error' | null>(null);
  const [world, setWorld] = useState<Map<string, WorldTitle>>(new Map());
  const [picker, setPicker] = useState(picking);
  /** the list was opened from the video: Done goes back to it */
  const [backTo, setBackTo] = useState<(() => void) | null>(null);
  /** titles you added by hand */
  const [own, setOwn] = useState<Set<string>>(() => new Set((post.preview || []).filter(x => x.own).map(x => x.id)));
  /** the lists before your last changes (for Undo) */
  const [past, setPast] = useState<string[][]>([]);
  const [busy, setBusy] = useState(false);

  // World titles: load the post's titles
  const idKey = ids.join(',');
  useEffect(() => {
    if (desk !== 'world') return;
    const missing = idKey.split(',').filter(Boolean);
    let stop = false;
    Promise.all(missing.map(id => worldApi.get(id).catch(() => null))).then(list => {
      if (stop) return;
      setWorld(m => { const n = new Map(m); list.forEach(t => t && n.set(t.id, t)); return n; });
    });
    return () => { stop = true; };
  }, [desk, idKey]);

  const itemOf = (id: string): PostItem | null => {
    const ok = <T extends { status: string }>(x: T | undefined) => (x && okHere.has(id) ? { ...x, status: 'APPROVED' } : x);
    if (desk === 'ott') return (ok(ott.get(id)) as PostItem | undefined) || null;
    if (desk === 'cinema') { const c = ok(cinema.get(id)) as CinemaRelease | undefined; return c ? cinemaPostItem(c) : null; }
    return world.get(id) ? worldPostItem(world.get(id)!) : null;
  };
  const items = ids.map(itemOf).filter(Boolean) as PostItem[];
  const loading = desk === 'world' && items.length < ids.length && ids.some(id => !world.has(id));

  // ── weekday mood posts: the poster slide carries only your one-line reason, if you type one; the story is the next slide ──
  const special = specialIdOf(post.templateId);
  const top = topIdOf(post.templateId);
  const moodId = moodIdOf(post.templateId) || special || top;
  const [about, setAbout] = useState<MoodAbout>({});
  const [moodShow, setMoodShow] = useStored('mood.show', { story: true });
  useEffect(() => {
    if (!moodId || !idKey) return;
    let stop = false;
    (top ? topApi.about(idKey.split(','), desk) : special ? specialsApi.about(idKey.split(',')) : moodsApi.about(desk, moodId, idKey.split(','))).then(a => { if (!stop) setAbout(a); }, () => null);
    return () => { stop = true; };
  }, [desk, moodId, special, top, idKey]);
  // ── the filters this top list was made from: "add titles" starts with them (undefined = still asking) ──
  const [madeFrom, setMadeFrom] = useState<FindStart | null | undefined>(undefined);
  useEffect(() => {
    let stop = false;
    if (top) topApi.filterOf(top).then(f => { if (!stop) setMadeFrom(f ? startOf(f) : null); }, () => { if (!stop) setMadeFrom(null); });
    return () => { stop = true; };
  }, [top]);
  const findStart = (): FindStart | undefined => {
    if (desk !== 'world') return undefined;
    if (top && madeFrom) return madeFrom;
    const on = post.itemIds.map(id => world.get(id)).filter((t): t is NonNullable<typeof t> => !!t);
    if ((top && madeFrom === undefined) || on.length < post.itemIds.length) return undefined;
    const same = startFrom(on);
    // other lists have filters of their own (or none): only films or series
    return top ? same : { ...same, language: '', yearFrom: '', yearTo: '' };
  };
  // ── the special sticker of a top list: "TOP 7" on the cover, what each title earned on its slide ──
  const [stickerPick, setStickerPick] = useStored<StickerChoice>('top.sticker', 'auto');
  const shape = top ? stickerShape(stickerPick, top) : null;
  const stickerNode = (text?: string) => (shape && text ? <CornerSticker><Sticker text={text} shape={shape} /></CornerSticker> : undefined);
  /** the app's own line for a title: its award, on award lists. It stands in the box, so it can be changed or taken out */
  const autoNote = (id: string): string => {
    const w = desk === 'world' && worldPresetOf(post.templateId)?.awards ? world.get(id) : null;
    return w ? awardLabel(w) : '';
  };
  /** an emptied box stays empty; only a title never touched gets the app's line */
  const noteOf = (id: string): string => notes[id] ?? autoNote(id);
  const moodExtras = (id: string): TitleSlideExtras => {
    const a = about[id];
    if (!moodId || !a) return {};
    return { note: noteOf(id) || undefined };
  };

  // ── save your edits (debounced) ──
  const editKey = JSON.stringify({ ids, kicker, heading, sub, notes, cta, numbered, base: theme.base });
  // only a real change is saved — just opening a post must not mark it "edited by you" (React runs effects twice in development)
  const lastKey = useRef(editKey);
  /** a change that isn't saved yet: saved at once when you leave */
  const unsaved = useRef<(() => void) | null>(null);
  useEffect(() => () => { unsaved.current?.(); }, []);
  useEffect(() => {
    if (lastKey.current === editKey) return;
    lastKey.current = editKey;
    const send = () => {
      unsaved.current = null;
      setSave('saving');
      const preview = ids.map(id => { const it = itemOf(id); const old = post.preview?.find(x => x.id === id); return { id, title: it?.title || old?.title || '', poster: it?.posterPath ?? old?.poster ?? null, ...(own.has(id) ? { own: true } : {}) }; });
      readyApi.update(post.id, { itemIds: ids, preview, kicker, heading, subheading: sub, notes, cta, numbered, themeBase: theme.base })
        .then(r => { onSaved(r as Row); setSave('saved'); }, () => setSave('error'));
    };
    unsaved.current = send;
    const t = setTimeout(send, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editKey]);

  const move = (i: number, d: -1 | 1) => { if (i + d >= 0 && i + d < ids.length) change(movedTo(ids, i, i + d)); };
  /** "Top 3 …" / "3 movies worth…" follow the number of titles (only that number changes) */
  const recount = (from: number, to: number) => {
    if (from === to) return;
    setKicker(k => recountText(k, from, to));
    setHeading(h => recountText(h, from, to));
    setSub(x => recountText(x, from, to));
  };
  /** a new list of titles: counted again in the heading, and Undo knows the old one */
  const change = (next: string[], back = false) => {
    if (next.join() === ids.join()) return;
    setPast(p => (back ? p.slice(0, -1) : [...p.slice(-30), ids]));
    recount(ids.length, next.length);
    setIds(next);
  };
  const remove = (id: string) => change(ids.filter(x => x !== id));
  const addId = (it: PostItem, at: number | null = null) => {
    if (ids.includes(it.id) || ids.length >= MOST) return;
    if (it.world) setWorld(m => new Map(m).set(it.world!.id, it.world!));
    setOwn(o => new Set(o).add(it.id));
    const next = [...ids];
    next.splice(at ?? next.length, 0, it.id);
    change(next);
  };

  const unapproved: Array<{ id: string; title: string; year?: number | null }> = ids
    .map(id => (desk === 'world' ? world.get(id) : itemOf(id)))
    .filter((t): t is NonNullable<typeof t> => !!t && (desk === 'world' ? t.status !== 'APPROVED' : !isVerified(t as { status: string; trust: string })))
    .map(t => ({ id: t.id, title: t.title, year: 'year' in t ? (t.year as number | null) : null }));
  const accept = async () => {
    setBusy(true);
    try {
      if (unapproved.length) {
        const list = unapproved.map(t => t.id);
        if (desk === 'world') {
          await worldApi.bulkStatus({ ids: list, status: 'APPROVED' });
          setWorld(m => { const n = new Map(m); list.forEach(id => { const t = n.get(id); if (t) n.set(id, { ...t, status: 'APPROVED' }); }); return n; });
          onApproved?.(list);
        } else if (desk === 'ott') {
          await ottApi.bulkStatus(list, 'APPROVED');
          list.forEach(id => { const r = ott.get(id); if (r) onApprovedOtt?.({ ...r, status: 'APPROVED' }); });
        } else {
          await cinemaApi.bulkStatus(list, 'APPROVED');
          list.forEach(id => { const r = cinema.get(id); if (r) onApprovedCinema?.({ ...r, status: 'APPROVED' }); });
        }
        setOkHere(s => new Set([...s, ...list]));
      }
      const r = await readyApi.update(post.id, { status: 'READY' });
      setStatus('READY');
      onSaved(r as Row);
    } finally {
      setBusy(false);
    }
  };
  const resetToApp = async () => {
    if (!confirm('Forget your changes? The next refresh puts the app’s version back.')) return;
    const r = await readyApi.reset(post.id);
    onSaved(r as unknown as Row);
  };
  const markPosted = (permalink: string | null) => {
    readyApi.update(post.id, { status: 'POSTED', permalink }).then(r => { setStatus('POSTED'); onSaved(r as Row); }, () => null);
  };

  // ── per style: caption, slide extras, ending ──
  const style = post.style;
  const cinemaKind = (style.startsWith('cinema-') ? style.slice(7) : 'picks') as CinemaPostKind;
  const from = post.windowFrom || weekStart(today);
  const to = post.windowTo || addDays(weekStart(today), 6);
  const ctas: ReadonlyArray<{ id: string; label: string }> = desk === 'world' ? WORLD_CTAS : desk === 'cinema' ? CINEMA_CTAS : OTT_CTAS;
  const outroLine = desk === 'world' ? worldCtaOf(cta).outro : desk === 'cinema' ? ctaOf(cta).outro : cta !== 'auto' ? ottCtaOf(cta).outro : readyStage('ott', post, today, items.map(i => i.releaseDate)) === 'upcoming' ? 'Which one are you waiting for?' : 'Watched any? Rate them below!';
  const headLine = (c: string) => baseTemplate(post.templateId) === 'week-all' && style !== 'cinema-weekly' ? c : c.replace(CAPTION_HEAD, `${post.emoji || '🎬'} ${heading}${sub && style !== 'picks' && style !== 'cinema-picks' ? ` (${sub})` : ''}`);
  const ottStage: Stage = desk === 'world' ? 'released' : readyStage(desk, post, today, items.map(i => i.releaseDate));
  const ottOf = (r: PostItem) => (r.cinema ? ottNext(r.cinema, allOtt) : null);
  const caption = (ordered: PostItem[], ai: AiCaptionCopy | null) => {
    if (moodId) return moodCaption(desk, ordered, { kicker, heading, sub, notes, about, story: moodShow.story, numbered, cta, handle: brand.handle, extraTags, ai, ...(special ? { special: isTribute(post.templateId) ? 'tribute' as const : 'special' as const } : top ? { special: 'top' as const } : {}) });
    if (desk === 'ott') return ottStage === 'upcoming'
      ? upcomingCaption(ordered, heading, sub, notes, brand.handle, extraTags, today, ai, cta)
      : releasedCaption(ordered, heading, notes, brand.handle, extraTags, today, ai, cta, numbered);
    if (desk === 'cinema') return headLine(cinemaListCaption(cinemaKind, ordered, { from, to, month: (post.windowFrom || today).slice(0, 7), heading, notes, handle: brand.handle, extraTags, cta, today, ai, ottOf }));
    return worldListCaption(ordered.map(o => o.world!).filter(Boolean), { heading, notes, numbered, handle: brand.handle, extraTags, cta, ai, ratingBy: worldPresetOf(post.templateId)?.ratingBy, showAwards: !!worldPresetOf(post.templateId)?.awards });
  };
  const titleExtras = (r: PostItem, rank: number): TitleSlideExtras => {
    if (desk === 'world') {
      const pre = worldPresetOf(post.templateId);
      return { rank: numbered ? rank : undefined, note: noteOf(r.id) || undefined, ratingText: r.world ? ratingLabel(r.world, pre?.ratingBy) : undefined };
    }
    // each title says where it is: "Fri, 19 Dec · In 6 days" (coming) or "Streaming since …" + your verdict (out)
    if (desk === 'ott') {
      const out = stageOf(r, today) === 'released';
      return {
        rank: numbered ? rank : undefined, note: notes[r.id] || undefined, keepPill: true,
        dateLine: out ? sinceLine(r.releaseDate, today) || undefined : comingLine(r.releaseDate, today),
        verdict: out ? verdictOf(r.myRating) || undefined : undefined,
      };
    }
    const ch = cinemaKind === 'postponed' ? recentDateChange(r.cinema, today) : null;
    const day = (d?: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }) : '');
    // each film says where it is: "Fri, 19 Dec · In 6 days" (coming) · "Since Fri, 5 Dec" + your verdict (showing) · its OTT date (leaving)
    const out = stageOf(r, today) === 'released';
    const next = cinemaKind === 'leaving' ? ottOf(r) : null;
    return {
      rank: numbered ? rank : undefined, note: notes[r.id] || undefined,
      badge: ch ? (ch.later ? 'POSTPONED' : 'PREPONED') : next ? (next.date && next.date <= today ? 'NOW ON OTT' : 'COMING TO OTT') : out ? 'NOW SHOWING' : 'IN CINEMAS',
      dateLine: ch ? cinemaDateLine(r, today, cinemaKind).replace(/^In cinemas /, '')
        : next ? `${next.platform ? `${next.platform} · ` : ''}${next.date ? day(next.date) : 'Date TBA'}`
          : out ? (r.releaseDate ? `Since ${day(r.releaseDate)}` : 'Now in cinemas') : comingLine(r.releaseDate, today),
      prevDateLine: ch ? day(ch.from) : undefined,
      verdict: out && !next ? ticketVerdict(r.myRating) || undefined : undefined,
    };
  };
  const aiKind = desk === 'ott' ? (style === 'weekly' ? 'weekly' : 'picks') : desk === 'cinema' ? cinemaKind : 'picks';
  const publishKind = desk === 'ott' ? (style === 'weekly' ? 'weekly' : 'picks') : desk === 'cinema' ? `cinema-${cinemaKind}` : 'world-picks';

  const blocked = status === 'NEEDS_OK' ? 'This post has titles you haven’t approved yet — check them and press “Accept” in the panel on the left first.' : null;
  const sel = 'w-full rounded-md bg-slate-950 border border-slate-700 px-2 py-1.5 text-sm';

  const controls = (
    <>
      <section className="space-y-3 rounded-xl border border-amber-800/50 bg-slate-900/60 p-4">
        <div className="flex items-center gap-2">
          <button onClick={onBack} className="flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 px-2 py-1 text-xs"><ArrowLeft className="w-3.5 h-3.5" /> All ready-made</button>
          <span className="text-[11px] text-slate-500">{post.emoji} {post.group}</span>
          <span className="ml-auto text-[11px] text-slate-500">{save === 'saving' ? 'Saving…' : save === 'saved' ? '✓ Saved' : save === 'error' ? <span className="text-red-400">Not saved</span> : post.edited ? 'Edited by you' : 'Made by the app'}</span>
        </div>
        {status === 'NEEDS_OK' && (
          <div className="space-y-2 rounded-lg border border-amber-700/60 bg-amber-950/30 p-2.5 text-xs text-amber-100">
            <div className="flex items-center gap-2 font-semibold"><ShieldCheck className="w-4 h-4" /> Needs your OK</div>
            <p className="text-amber-200/80">{unapproved.length ? `${unapproved.length} title${unapproved.length === 1 ? '' : 's'} not approved yet: ${unapproved.map(t => `${t.title}${t.year ? ` (${t.year})` : ''}`).join(', ')}. Check them (remove or swap any), then Accept — that approves them and makes the post ready.` : 'Check the titles, then Accept.'}</p>
            <button onClick={accept} disabled={busy || loading} className="flex items-center gap-1.5 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 px-3 py-1.5 font-semibold text-black">
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Accept{unapproved.length ? ` & approve ${unapproved.length}` : ''}
            </button>
          </div>
        )}
        {status === 'POSTED' && <p className="flex items-center gap-1.5 text-xs text-emerald-300"><CheckCircle2 className="w-4 h-4" /> Posted{post.permalink ? <> · <a href={post.permalink} target="_blank" rel="noreferrer" className="underline">view</a></> : null}. You can post it again if you like.</p>}
        {post.dropped.length > 0 && (
          <div className="rounded-md border border-red-900/60 bg-red-950/20 p-2 text-[11px] text-red-200">
            <div className="font-semibold">Dropped automatically</div>
            {post.dropped.slice(-6).map((d, i) => <div key={i}>• {d.title} — {d.why}</div>)}
          </div>
        )}
        <div className="grid grid-cols-1 gap-2">
          <label className="text-[11px] text-slate-400">Small line on top<input value={kicker} onChange={e => setKicker(e.target.value)} maxLength={40} className={sel} /></label>
          <label className="text-[11px] text-slate-400">Heading<input value={heading} onChange={e => setHeading(e.target.value)} maxLength={70} className={sel} /></label>
          <label className="text-[11px] text-slate-400">Line under it<input value={sub} onChange={e => setSub(e.target.value)} maxLength={70} className={sel} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={numbered} onChange={e => setNumbered(e.target.checked)} /> Numbered (1, 2, 3…)</label>
          <label className="flex flex-1 items-center gap-1.5">Ending
            <select value={cta} onChange={e => setCta(e.target.value)} className="flex-1 rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs">
              {ctas.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
        </div>
        {moodId && (
          <div className="flex flex-wrap items-center gap-3 rounded-md bg-slate-950/60 px-2 py-1.5 text-xs text-slate-300">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={moodShow.story} onChange={e => setMoodShow({ ...moodShow, story: e.target.checked })} /> Story in the caption</label>
            {top && <label className="flex items-center gap-1.5">Sticker
              <select value={stickerPick} onChange={e => setStickerPick(e.target.value as StickerChoice)} className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs">
                <option value="auto">Different on each post</option>{STICKER_SHAPES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}<option value="off">None</option>
              </select>
            </label>}
          </div>
        )}
        <div className="flex flex-wrap gap-2 text-[11px]">
          {post.edited && <button onClick={resetToApp} className="flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 px-2 py-1 text-slate-300"><RotateCcw className="w-3 h-3" /> Back to the app’s version</button>}
          <button onClick={onDelete} className="flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 px-2 py-1 text-slate-300 hover:text-red-400"><Trash2 className="w-3 h-3" /> Delete this post</button>
        </div>
      </section>

      <section className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Titles on this post ({ids.length})</h3>
        <button onClick={() => setPicker(true)} className="flex w-full items-center justify-center gap-1.5 rounded-md bg-pink-600 px-3 py-2 text-sm font-semibold text-white hover:bg-pink-500"><Clapperboard className="h-4 w-4" /> Add, insert or remove movies</button>
        {loading && <div className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading titles…</div>}
        <ClickToScroll maxH="max-h-96" count={ids.length} noun="titles">
          <ol className="space-y-1.5">
            {ids.map((id, i) => {
              const it = itemOf(id);
              const w = world.get(id);
              const title = it?.title || post.preview?.find(x => x.id === id)?.title || 'Title';
              return (
                <li key={id} className="space-y-1 rounded-md border border-slate-800 bg-slate-950 p-1.5">
                  <div className="flex items-center gap-2 text-sm">
                    <span className="w-5 text-center font-bold text-indigo-400">{i + 1}</span>
                    {it?.posterPath ? <img src={posterUrl(it.posterPath, 'w342') || ''} alt="" className="h-9 w-6 rounded object-cover" /> : <span className="h-9 w-6 rounded bg-slate-800" />}
                    <span className="flex-1 truncate">{title}{w?.year ? <span className="text-slate-500"> ({w.year})</span> : null}</span>
                    {it && (desk === 'world' ? it.status !== 'APPROVED' : !isVerified(it as { status: string; trust: string })) && <span className="rounded bg-amber-500/20 px-1 text-[10px] text-amber-300">{desk === 'world' ? 'not approved' : 'not verified'}</span>}
                    {!it && !loading && <span className="rounded bg-red-500/20 px-1 text-[10px] text-red-300">unavailable</span>}
                    <button onClick={() => move(i, -1)} className="p-1 text-slate-500 hover:text-white"><ArrowUp className="w-3.5 h-3.5" /></button>
                    <button onClick={() => move(i, 1)} className="p-1 text-slate-500 hover:text-white"><ArrowDown className="w-3.5 h-3.5" /></button>
                    <button onClick={() => remove(id)} className="p-1 text-slate-500 hover:text-red-400"><X className="w-3.5 h-3.5" /></button>
                  </div>
                  <input value={noteOf(id)} onChange={e => setNotes({ ...notes, [id]: e.target.value })} maxLength={90}
                    className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs" placeholder="Your one-line reason (optional, shown on the slide)" />
                </li>
              );
            })}
          </ol>
        </ClickToScroll>
      </section>

    </>
  );

  const usedIds = new Set(ids);
  const pool: PostItem[] = desk === 'ott' ? (allOtt.filter(r => usable(r) && !usedIds.has(r.id)).slice(0, 40) as PostItem[])
    : desk === 'cinema' ? allCinema.filter(r => usable(r) && !usedIds.has(r.id)).slice(0, 40).map(cinemaPostItem) : [];

  const word = desk === 'ott' ? 'titles' : desk === 'cinema' ? 'films' : 'titles';
  const pickDialog = picker && (
    <MoviePicker heading={heading} word={word} onMove={(a, b) => change(movedTo(ids, a, b))} onRemove={remove} undo={past.length ? () => change(past[past.length - 1], true) : null}
      onBack={() => { setPicker(false); setBackTo(null); if (picking) onPicked?.(); }}
      doneLabel={backTo ? 'Done, back to the video' : 'Done'}
      onDone={() => { setPicker(false); setBackTo(null); backTo?.(); if (picking) onPicked?.(); }}
      movies={ids.map(id => {
        const it = itemOf(id), old = post.preview?.find(x => x.id === id);
        const day = it && desk !== 'world' && it.releaseDate ? new Date(`${it.releaseDate.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' }) : '';
        return { id, title: it?.title || old?.title || 'Title', poster: it?.posterPath ?? old?.poster ?? null, sub: [desk === 'ott' ? it?.platform : world.get(id)?.year, day].filter(Boolean).join(' · '), warn: !it ? (loading ? undefined : 'Not on the desk any more') : sure && !sure(id) ? 'Not confirmed' : undefined };
      })}
      finder={(at, added) => <TitleFinder start={findStart()} desk={desk} templateId={post.templateId} windowFrom={post.windowFrom} windowTo={post.windowTo} inPost={ids} onAdd={it => { if (ids.length < MOST) { addId(it, at); added(); } }} onRemove={remove} ott={allOtt} cinema={allCinema} wide ready={ready} sure={sure} />} />
  );

  return (
    <>
    {pickDialog}
    <CarouselComposer
      domain={domain}
      items={items}
      pool={[...items, ...pool]}
      brand={brand}
      controlsTop={controlsTop}
      controls={controls}
      cover={{ kicker, heading, subheading: sub }}
      outroLine={outroLine}
      titleExtras={(r, rank) => ({ ...titleExtras(r, rank), ...moodExtras(r.id), sticker: stickerNode(numbered && rank === 1 ? 'NO. 1|PICK' : about[r.id]?.sticker) })}
      coverSticker={shape ? n => (n > 1 ? stickerNode(`TOP|${n}`) : undefined) : undefined}
      includeOutro={includeOutro} setIncludeOutro={setIncludeOutro}
      hideCover={hideCover} setHideCover={setHideCover}
      customSlides={customSlides} setCustomSlides={setCustomSlides}
      captionTemplate={caption}
      aiRequest={(ordered, tone, language) => domain.aiCaption({ kind: aiKind, releaseIds: ordered.map(r => r.id), tone, language, heading })}
      captionKey={`${post.id}-${cta}-${numbered}`}
      publishKind={publishKind}
      slug={`ready-${desk}-${post.templateId}-${post.periodKey}`}
      onRemoveItem={remove}
      onTitleOrder={next => { if (next.length === ids.length) change(next); }}
      emptyHint="All titles were removed — add some on the left."
      theme={theme}
      onTheme={setTheme}
      onPosted={markPosted}
      addTitles={then => { setBackTo(() => then); setPicker(true); }}
      publishBlocked={blocked}
    />
    </>
  );
}
