'use client';
import { ClickToScroll } from './ClickToScroll';
import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { LANGUAGES, OTT_CTAS, OttRelease, ottCtaOf, addDays, displayTitle, fmtDate, fmtRange, releasedCaption, todayIst, upcomingCaption, weekStart } from '@/lib/ott';
import { Stage, VERDICT_CHOICES, comingLine, sinceLine, verdictOf } from '@/lib/ottStage';
import type { CinemaRelease } from '@/lib/cinema';
import { OTT_DOMAIN } from '@/lib/postDomain';
import { SlideBrand } from './OttSlides';
import { SinglePostEditor } from './SinglePostEditor';
import { CarouselComposer, CustomSlide, newCustomSlide } from './CarouselComposer';
import { HeadingPicker } from './HeadingPicker';
import { ReadyPosts } from './ReadyPosts';
import { TitleFinder } from './TitleFinder';

type Mode = 'ready' | 'weekly' | 'picks' | 'single';
/** Each tab of the OTT desk makes its own kind of post. */
const MODE_LABEL: Record<Stage, Record<Mode, string>> = {
  upcoming: { ready: '⚡ Ready-made', single: 'One title', weekly: '📅 Coming this week', picks: '🔥 Most awaited' },
  released: { ready: '⚡ Ready-made', single: 'One title', weekly: '🆕 Just landed', picks: '🤔 Watch or skip' },
};
/** The cover each list starts with (you can change it). */
const COVER: Record<Stage, { kicker: string; heading: string; sub: (n: number) => string }> = {
  upcoming: { kicker: 'Most awaited', heading: 'Most Awaited on OTT', sub: n => `${n} title${n === 1 ? '' : 's'} worth the wait` },
  released: { kicker: 'My verdicts', heading: 'Watch or Skip?', sub: n => `${n} new on OTT — rated` },
};

/** localStorage-backed state. Builders only mount client-side (after data loads), so lazy reads are safe. */
export function usePersistentState<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    if (typeof window === 'undefined') return initial;
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = (next: T) => {
    setV(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {}
  };
  return [v, set] as const;
}

/** Handle, accent colour, extra hashtags (+ cover / end-slide switches for carousels). Shared by both desks. */
export function BrandSection({
  brand, setBrand, extraTags, setExtraTags, carousel, hideCover, setHideCover, includeOutro, setIncludeOutro,
}: {
  brand: SlideBrand; setBrand: (b: SlideBrand) => void; extraTags: string; setExtraTags: (s: string) => void;
  carousel: boolean; hideCover: boolean; setHideCover: (v: boolean) => void; includeOutro: boolean; setIncludeOutro: (v: boolean) => void;
}) {
  return (
    <section className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Brand</h3>
      <div className="flex gap-2">
        <input value={brand.handle} onChange={e => setBrand({ ...brand, handle: e.target.value })}
          className="flex-1 rounded-md bg-slate-950 border border-slate-700 px-3 py-2 text-sm" placeholder="@yourhandle" />
        <input type="color" value={brand.accent} onChange={e => setBrand({ ...brand, accent: e.target.value })}
          className="h-10 w-12 rounded-md bg-slate-950 border border-slate-700" title="Accent colour" />
      </div>
      <input value={extraTags} onChange={e => setExtraTags(e.target.value)}
        className="w-full rounded-md bg-slate-950 border border-slate-700 px-3 py-2 text-sm" placeholder="Your extra hashtags, e.g. #ChennaiMovieBuff" />
      {carousel && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-300">
          <label className="flex items-center gap-2"><input type="checkbox" checked={!hideCover} onChange={e => setHideCover(!e.target.checked)} /> Cover slide</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={includeOutro} onChange={e => setIncludeOutro(e.target.checked)} /> “Follow” end slide</label>
        </div>
      )}
    </section>
  );
}

export function ModeSwitch<M extends string>({ modes, labels, mode, onChange }: { modes: M[]; labels: Record<M, string>; mode: M; onChange: (m: M) => void }) {
  return (
    <div className="flex flex-wrap rounded-lg bg-slate-900 p-1 border border-slate-800 gap-0.5">
      {modes.map(m => (
        <button key={m} onClick={() => onChange(m)}
          className={`flex-1 py-2 px-2 text-sm font-semibold rounded-md whitespace-nowrap ${mode === m ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}>
          {labels[m]}
        </button>
      ))}
    </div>
  );
}

export function PostBuilder({ approved, all, cinema = [], stage, kind = 'both', initialSingleId, onChanged }: {
  /** the desk's Movies / Series / Both switch (approved is already filtered by it) */
  kind?: 'movie' | 'tv' | 'both';
  /** the titles this tab can post: still to come (upcoming) or already streaming (released) */
  approved: OttRelease[];
  all?: OttRelease[];
  /** Cinema desk films — to spot films going from cinemas to OTT */
  cinema?: CinemaRelease[];
  stage: Stage;
  initialSingleId?: string | null;
  onChanged?: (r: OttRelease) => void;
}) {
  const up = stage === 'upcoming';
  const [mode, setMode] = useState<Mode>(initialSingleId ? 'single' : 'ready');
  const [brand, setBrand] = usePersistentState<SlideBrand>('ott.brand', { handle: '@yourhandle', accent: '#FACC15' });
  const [extraTags, setExtraTags] = usePersistentState<string>('ott.extraTags', '');
  const [includeOutro, setIncludeOutro] = usePersistentState<boolean>('ott.outro', true);
  const [hideCover, setHideCover] = useState(false);
  const [cta, setCta] = usePersistentState<string>('ott.cta', 'auto');
  const [customSlides, setCustomSlides] = useState<CustomSlide[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const today = todayIst();

  // weekly: upcoming → this week and the weeks ahead; released → the last 7 days
  const [from, setFrom] = useState(() => (up ? weekStart(today) : addDays(today, -6)));
  const to = addDays(from, 6);
  const [langs, setLangs] = useState<string[]>([]);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());

  // picks (upcoming: most awaited · released: watch or skip)
  const cover0 = COVER[stage];
  const [heading, setHeading] = useState(cover0.heading);
  const [coverKicker, setCoverKicker] = useState(cover0.kicker);
  const [coverSub, setCoverSub] = useState<string | null>(null);
  const [pickIds, setPickIds] = useState<string[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  /** your verdict per title on this post (starts from your rating; never made up) */
  const [verdicts, setVerdicts] = useState<Record<string, string>>({});
  const verdictFor = (r: OttRelease) => (verdicts[r.id] ?? verdictOf(r.myRating)) || '';

  const weekItems = useMemo(
    () =>
      approved
        .filter(r => r.releaseDate && r.releaseDate.slice(0, 10) >= from && r.releaseDate.slice(0, 10) <= to)
        .filter(r => langs.length === 0 || (r.language && langs.includes(r.language)))
        .sort((a, b) => (up ? 1 : -1) * (a.releaseDate || '').localeCompare(b.releaseDate || '')),
    [approved, from, to, langs, up],
  );
  const weeklySelected = weekItems.filter(r => !excluded.has(r.id));
  const picks = pickIds.map(id => approved.find(r => r.id === id)).filter(Boolean) as OttRelease[];
  const items = mode === 'weekly' ? weeklySelected : picks;

  /** From the single-title editor: its finished post becomes a slide. */
  const addFromEditor = (blob: Blob, label: string) => {
    setCustomSlides(cs => [...cs, newCustomSlide(URL.createObjectURL(blob), label, true)]);
    setNotice(`Added “${label}” as a slide — open ${MODE_LABEL[stage].weekly} or ${MODE_LABEL[stage].picks} to place it.`);
    setTimeout(() => setNotice(null), 5000);
  };

  const togglePick = (id: string) => setPickIds(ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]));
  const movePick = (idx: number, dir: -1 | 1) =>
    setPickIds(ids => {
      const next = [...ids];
      const j = idx + dir;
      if (j < 0 || j >= next.length) return ids;
      [next[idx], next[j]] = [next[j], next[idx]];
      return next;
    });

  const modeSwitch = <ModeSwitch modes={['ready', 'single', 'weekly', 'picks'] as Mode[]} labels={MODE_LABEL[stage]} mode={mode} onChange={setMode} />;
  const brandSection = (
    <BrandSection brand={brand} setBrand={setBrand} extraTags={extraTags} setExtraTags={setExtraTags} carousel={mode !== 'single'}
      hideCover={hideCover} setHideCover={setHideCover} includeOutro={includeOutro} setIncludeOutro={setIncludeOutro} />
  );

  if (mode === 'ready') return <ReadyPosts desk="ott" stage={stage} ottKind={kind} ott={all || approved} cinema={cinema} onApprovedOtt={onChanged} brand={brand} extraTags={extraTags} controlsTop={<>{modeSwitch}{brandSection}</>} />;

  if (mode === 'single') {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(380px,560px)_1fr] gap-5 items-start">
          {modeSwitch}
          {brandSection}
        </div>
        {notice && <p className="text-xs text-emerald-300">{notice}</p>}
        <SinglePostEditor approved={approved} brand={brand} extraTags={extraTags} initialId={initialSingleId} onChanged={onChanged} onAddToCarousel={addFromEditor} />
      </div>
    );
  }

  const ctaSection = (
    <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <label className="block space-y-1">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Ending (caption &amp; last slide)</span>
        <select value={cta} onChange={e => setCta(e.target.value)} className="w-full rounded-md bg-slate-950 border border-slate-700 px-2 py-2 text-sm">
          {OTT_CTAS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </label>
    </section>
  );
  const weekLabel = up ? (from === weekStart(today) ? 'This week' : from === addDays(weekStart(today), 7) ? 'Next week' : 'Week') : from === addDays(today, -6) ? 'Last 7 days' : '7 days';
  const controls0 =
    mode === 'weekly' ? (
      <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">{weekLabel}</h3>
        <div className="flex items-center gap-2">
          <button onClick={() => setFrom(addDays(from, -7))} className="p-2 rounded-md bg-slate-800 hover:bg-slate-700"><ChevronLeft className="w-4 h-4" /></button>
          <div className="flex-1 text-center text-sm font-semibold">{fmtRange(from, to)}</div>
          <button onClick={() => setFrom(addDays(from, 7))} className="p-2 rounded-md bg-slate-800 hover:bg-slate-700"><ChevronRight className="w-4 h-4" /></button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {LANGUAGES.filter(l => approved.some(r => r.language === l.code)).map(l => (
            <button key={l.code}
              onClick={() => setLangs(langs.includes(l.code) ? langs.filter(x => x !== l.code) : [...langs, l.code])}
              className={`px-2.5 py-1 rounded-full text-xs font-medium ${langs.includes(l.code) ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'}`}>
              {l.label}
            </button>
          ))}
          {langs.length > 0 && <button onClick={() => setLangs([])} className="px-2 py-1 text-xs text-slate-500 hover:text-white">All languages</button>}
        </div>
        {weekItems.length === 0 ? (
          <p className="text-sm text-slate-500">{up ? 'No ✅ Confirmed / 🟢 Corroborated titles still to come in these dates.' : 'No ✅ Confirmed / 🟢 Corroborated titles came out in these dates.'} Use “Post” on a title you checked yourself, or move the dates.</p>
        ) : (
          <ClickToScroll maxH="max-h-80" count={weekItems.length} noun="titles"><ul className="space-y-1.5">
            {weekItems.map(r => (
              <li key={r.id}>
                <label className="flex items-center gap-2 text-sm cursor-pointer rounded-md px-2 py-1.5 hover:bg-slate-800">
                  <input type="checkbox" checked={!excluded.has(r.id)}
                    onChange={() => { const n = new Set(excluded); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); setExcluded(n); }} />
                  <span className="flex-1 truncate">{displayTitle(r)}</span>
                  <span className="text-xs text-slate-500 whitespace-nowrap">{r.platform || 'TBA'} • {up ? comingLine(r.releaseDate, today) : r.releaseDate ? fmtDate(r.releaseDate) : 'Streaming now'}</span>
                </label>
              </li>
            ))}
          </ul></ClickToScroll>
        )}
      </section>
    ) : (
      <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Heading</h3>
        <HeadingPicker
          value={{ kicker: coverKicker, heading, sub: coverSub ?? cover0.sub(picks.length) }}
          onChange={v => { setHeading(v.heading); setCoverKicker(v.kicker); setCoverSub(v.sub); }}
          ctx={{ n: picks.length || 3, kind: picks.length && picks.every(p => p.contentType === 'tv') ? 'tv' : picks.length && picks.every(p => p.contentType === 'movie') ? 'movie' : 'mixed', desk: 'ott', stage }}
          edited={heading !== cover0.heading || coverKicker !== cover0.kicker || coverSub !== null}
          onReset={() => { setHeading(cover0.heading); setCoverKicker(cover0.kicker); setCoverSub(null); }}
        />
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 pt-2">{up ? 'Titles you’re waiting for (in order)' : 'Your verdicts (in order)'}</h3>
        {picks.length === 0 && <p className="text-sm text-slate-500">Choose titles below.</p>}
        {!up && picks.length > 0 && <p className="text-[11px] text-slate-500">Each title’s verdict starts from your star rating. Pick one yourself, or leave it empty to show none — it’s never made up.</p>}
        <ol className="space-y-2">
          {picks.map((r, idx) => (
            <li key={r.id} className="rounded-md bg-slate-950 border border-slate-800 p-2 space-y-1.5">
              <div className="flex items-center gap-2 text-sm">
                <span className="font-bold text-indigo-400 w-5">{idx + 1}</span>
                <span className="flex-1 truncate">{displayTitle(r)}</span>
                <span className="text-[11px] text-slate-500 whitespace-nowrap">{up ? comingLine(r.releaseDate, today) : sinceLine(r.releaseDate, today, 'since')}</span>
                <button onClick={() => movePick(idx, -1)} className="p-1 text-slate-500 hover:text-white"><ArrowUp className="w-3.5 h-3.5" /></button>
                <button onClick={() => movePick(idx, 1)} className="p-1 text-slate-500 hover:text-white"><ArrowDown className="w-3.5 h-3.5" /></button>
                <button onClick={() => togglePick(r.id)} className="p-1 text-slate-500 hover:text-red-400"><X className="w-3.5 h-3.5" /></button>
              </div>
              {!up && (
                <select value={verdictFor(r)} onChange={e => setVerdicts({ ...verdicts, [r.id]: e.target.value })} className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs">
                  <option value="">No verdict on the slide</option>
                  {[verdictOf(r.myRating), ...VERDICT_CHOICES].filter((v, i, a) => v && a.indexOf(v) === i).map(v => <option key={v} value={v}>{v}{v === verdictOf(r.myRating) ? ` (from your ${r.myRating}★)` : ''}</option>)}
                </select>
              )}
              <input value={notes[r.id] || ''} onChange={e => setNotes({ ...notes, [r.id]: e.target.value })} maxLength={90}
                className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs" placeholder={up ? 'Why you’re waiting for it (optional, shown on the slide)' : 'Your one-line reason (optional, shown on the slide)'} />
            </li>
          ))}
        </ol>
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 pt-2">Find titles</h3>
        <TitleFinder desk="ott" templateId="picks" inPost={pickIds} onAdd={it => setPickIds(ids => (ids.includes(it.id) ? ids : [...ids, it.id]))} ott={approved} onlyApproved />
      </section>
    );
  const controls = <>{controls0}{ctaSection}</>;
  const weeklyCover = up
    ? { kicker: from === weekStart(today) ? 'Coming this week' : 'Coming to OTT', heading: 'New on OTT', subheading: fmtRange(from, to) }
    : { kicker: 'Just landed', heading: 'New on OTT', subheading: fmtRange(from, to) };
  const picksCover = { kicker: coverKicker, heading, subheading: coverSub ?? cover0.sub(items.length) };
  const cover = mode === 'weekly' ? weeklyCover : picksCover;

  return (
    <CarouselComposer
      domain={OTT_DOMAIN}
      items={items}
      pool={approved}
      brand={brand}
      controlsTop={<>{modeSwitch}{brandSection}</>}
      controls={controls}
      cover={cover}
      outroLine={cta !== 'auto' ? ottCtaOf(cta).outro : up ? 'Which one are you waiting for?' : mode === 'picks' ? 'Agree with my verdicts?' : 'Watched any? Rate them below!'}
      // each title says where it is: "Fri, 19 Dec · In 6 days" + platform (coming) · "Streaming since …" + your verdict (out)
      titleExtras={(r, rank) => ({
        rank: mode === 'picks' ? rank : undefined, note: notes[r.id] || undefined, keepPill: true,
        dateLine: up ? comingLine(r.releaseDate, today) : sinceLine(r.releaseDate, today) || undefined,
        verdict: up ? undefined : verdictFor(r as OttRelease) || undefined,
      })}
      includeOutro={includeOutro} setIncludeOutro={setIncludeOutro}
      hideCover={hideCover} setHideCover={setHideCover}
      customSlides={customSlides} setCustomSlides={setCustomSlides}
      captionTemplate={(ordered, ai) => up
        ? upcomingCaption(ordered, cover.heading, cover.subheading, notes, brand.handle, extraTags, today, ai, cta)
        : releasedCaption(ordered, cover.heading, notes, brand.handle, extraTags, today, ai, cta, mode === 'picks', Object.fromEntries(ordered.map(r => [r.id, verdictFor(r as OttRelease)])))}
      aiRequest={(ordered, tone, language) => OTT_DOMAIN.aiCaption({ kind: mode === 'picks' ? 'picks' : 'weekly', releaseIds: ordered.map(r => r.id), tone, language, heading: cover.heading })}
      captionKey={`${stage}-${mode}`}
      publishKind={mode === 'picks' ? 'picks' : 'weekly'}
      slug={`ott-${stage}-${mode}-${mode === 'weekly' ? from : today}`}
      onRemoveItem={id => (mode === 'weekly' ? setExcluded(ex => new Set(ex).add(id)) : setPickIds(ids => ids.filter(x => x !== id)))}
      emptyHint={up ? 'Pick titles on the left — only titles still to come are here.' : 'Pick titles on the left — only titles already streaming are here.'}
    />
  );
}
