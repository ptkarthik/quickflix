'use client';
/* eslint-disable @next/next/no-img-element -- rasterised by html-to-image */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toJpeg } from '@/lib/snapshot';
import { Loader2, RotateCcw, Sparkles } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { posterUrl, proxied } from '@/lib/ott';
import { GenreMood, MOOD_LOOK, ReelFilm, genreMood, filmRef } from '@/lib/reelHooks';
import { PeekGrid, type Peek } from './Peek';
import { STORY_KINDS, StoryKind, StoryText, appStory, hasText, highlightIdeas, linesOf } from '@/lib/reelStory';
import { useFilmLines } from '@/lib/filmLines';

const W = 1080;
const H = 1920;
const img = (p?: string | null) => proxied(posterUrl(p, 'w780'));
const fit = (t: string, big: number) => (t.length <= 60 ? big : t.length <= 110 ? big * 0.86 : t.length <= 170 ? big * 0.74 : big * 0.64);

/** One story slide, 1080×1920 — the film's poster blurred behind, the genre's font and colour. Text stays in the middle 1080×1440. */
export function StorySlide({ film, kind, text, step, steps, accent, showTitle, hide = false }: {
  film: ReelFilm; kind: StoryKind; text: StoryText; step: number; steps: number; accent: string; showTitle: boolean;
  /** mystery Reel: no poster, no title (the film is revealed at the end) */
  hide?: boolean;
}) {
  const look = MOOD_LOOK[genreMood(film.genres)];
  const ac = look.label ? look.accent : accent;
  const k = STORY_KINDS.find(x => x.id === kind)!;
  const bg = img(film.poster);
  // a tight shadow: a wide soft one (20px) made every paragraph look out of focus
  const body: React.CSSProperties = { fontWeight: 700, lineHeight: 1.28, textShadow: '0 2px 6px rgba(0,0,0,0.85), 0 0 2px rgba(0,0,0,0.6)' };
  const lines = (v: string[]) => v.map(s => s.trim()).filter(Boolean).slice(0, 4);

  let content: React.ReactNode;
  if (kind === 'story') {
    content = (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 50 }}>
        {!hide && bg && <img src={bg} alt="" style={{ width: 300, height: 450, objectFit: 'cover', borderRadius: 22, border: '5px solid rgba(255,255,255,0.9)', boxShadow: '0 24px 60px rgba(0,0,0,0.7)' }} />}
        <div style={{ ...body, fontSize: text.story.length <= 110 ? 64 : text.story.length <= 170 ? 56 : 50 }}>{text.story}</div>
      </div>
    );
  } else if (kind === 'highlights' || kind === 'feel') {
    const items = lines(kind === 'feel' ? text.feel : text.highlights);
    content = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: kind === 'feel' ? 46 : 38, alignItems: kind === 'feel' ? 'center' : 'stretch' }}>
        {items.map((s, i) => kind === 'feel'
          ? <div key={i} style={{ fontFamily: look.font, fontSize: s.length > 16 ? 76 : 100, lineHeight: 1.05, color: i % 2 ? '#fff' : ac, textShadow: `0 6px 28px rgba(0,0,0,0.85), 0 0 40px ${look.glow}` }}>{s}</div>
          : (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 30, textAlign: 'left', background: 'rgba(0,0,0,0.45)', border: `3px solid ${ac}55`, borderRadius: 26, padding: '26px 34px' }}>
              <div style={{ flexShrink: 0, width: 84, height: 84, borderRadius: 999, background: ac, color: '#000', fontSize: 50, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</div>
              <div style={{ ...body, fontSize: s.length > 34 ? 46 : 56 }}>{s}</div>
            </div>
          ))}
      </div>
    );
  } else {
    const t = kind === 'why' ? text.why : text.audience;
    const rows = linesOf(t).slice(0, 4);
    // several lines picked: one under the other, each with its own mark
    content = rows.length > 1 ? (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 44 }}>
        {rows.map((s, i) => (
          <div key={i} style={{ display: 'flex', gap: 34, textAlign: 'left' }}>
            <div style={{ flexShrink: 0, width: 12, borderRadius: 6, background: ac }} />
            <div style={{ ...body, fontWeight: 800, fontSize: rows.length === 2 ? 68 : rows.length === 3 ? 60 : 54 }}>{s}</div>
          </div>
        ))}
      </div>
    ) : (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20 }}>
        {kind === 'why' && <div style={{ fontFamily: 'Georgia, serif', fontSize: 260, lineHeight: 0.6, height: 130, color: ac }}>“</div>}
        <div style={{ ...body, fontSize: fit(t, kind === 'why' ? 80 : 74), fontWeight: 800 }}>{t}</div>
        {kind === 'audience' && !hide && bg && <img src={bg} alt="" style={{ marginTop: 40, width: 260, height: 390, objectFit: 'cover', borderRadius: 18, border: `4px solid ${ac}`, transform: 'rotate(-3deg)' }} />}
      </div>
    );
  }

  return (
    <div style={{ width: W, height: H, position: 'relative', overflow: 'hidden', background: '#000', color: '#fff', fontFamily: 'var(--font-poppins), "Segoe UI", sans-serif' }}>
      {bg && <img src={bg} alt="" style={{ position: 'absolute', inset: -60, width: W + 120, height: H + 120, objectFit: 'cover', filter: 'blur(34px) brightness(0.32) saturate(1.25)' }} />}
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(circle at 50% 40%, ${look.glow}66 0%, rgba(0,0,0,0) 60%)` }} />
      <div style={{ position: 'absolute', left: 70, right: 70, top: 270, textAlign: 'center' }}>
        {showTitle && !hide && <div style={{ fontSize: 38, fontWeight: 800, opacity: 0.85, marginBottom: 12 }}>{film.title}</div>}
        <div style={{ fontFamily: look.font, textTransform: look.upper ? 'uppercase' : 'none', fontSize: 92, lineHeight: 1, color: ac, letterSpacing: look.upper ? 2 : 0, textShadow: `0 0 40px ${look.glow}` }}>{k.emoji} {k.title}</div>
        <div style={{ width: 160, height: 8, borderRadius: 6, background: ac, margin: '26px auto 0' }} />
      </div>
      <div style={{ position: 'absolute', left: 80, right: 80, top: showTitle ? 520 : 480, bottom: 330, display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'center' }}>{content}</div>
      {steps > 1 && (
        <div style={{ position: 'absolute', left: 0, right: 0, top: 1630, display: 'flex', justifyContent: 'center', gap: 14 }}>
          {Array.from({ length: steps }, (_, i) => <div key={i} style={{ width: i === step ? 54 : 18, height: 18, borderRadius: 9, background: i === step ? ac : 'rgba(255,255,255,0.35)' }} />)}
        </div>
      )}
    </div>
  );
}

interface Prefs { secs: number }
const DEFAULT: Prefs = { secs: 3.5 };
/** a kind's fixed number (its slide keeps its id when others come and go) */
export const kindNo = (k: StoryKind) => STORY_KINDS.findIndex(x => x.id === k);
const KEY = 'reelStory.v1';
/** your words per list of films (the last 30 lists), so they're still there next time */
const WORDS = 'reelWords.v1';
type Words = Record<string, Record<string, Partial<StoryText>>>;
const readWords = (): Words => { try { return JSON.parse(localStorage.getItem(WORDS) || '{}'); } catch { return {}; } };
const keepWords = (key: string, v: Words[string]) => {
  const { [key]: _old, ...rest } = readWords();
  void _old;
  const all = Object.entries(rest).slice(-29);
  if (Object.keys(v).length) all.push([key, v]);
  try { localStorage.setItem(WORDS, JSON.stringify(Object.fromEntries(all))); } catch { /* private window */ }
};
/** "fr critic 2" → "A critic, in French" */
const whoSaid = (who: string) => {
  const m = /^([a-z]{2}) critic \d+$/.exec(who);
  if (m) try { return `A critic, in ${new Intl.DisplayNames(['en'], { type: 'language' }).of(m[1])}`; } catch { return 'A critic'; }
  return who.replace(/^viewer /, 'Viewer ');
};

/** What the Reel maker gets: each film's slides (JPEGs, in order) and how long each shows. */
export interface StoryBuild { secs: number; films: Array<{ title: string; cards: Blob[]; js: number[] }> }
export interface StoryControl { build: () => Promise<StoryBuild> }
export interface StoryInfo {
  films: Array<{ title: string; cards: number; js: number[] }>;
  secs: number;
  /** what each film's slides say (for a preview) */
  slides?: Array<{ film: ReelFilm; text: StoryText; kinds: StoryKind[]; showTitle: boolean }>;
}

/**
 * "Story + trailers": slides about each film (plot, highlights, why watch, who it's for, what you'll feel) that play
 * between its trailer shots. Written by the app from the film's facts; "Write with AI" for sharper ones; all editable.
 */
export function StorySlides({ films: given, accent = '#facc15', controlRef, onInfo, mystery = false, on, page, item }: {
  /** the kinds in the Reel */
  on: StoryKind[];
  /** the kind that's open */
  page: StoryKind;
  /** film n's slide of that kind: is it in the Reel, put it in or out, edit it */
  item: (film: number, kind: StoryKind) => Pick<Peek, 'on' | 'onToggle' | 'onEdit'> & { node?: React.ReactNode };
  /** mystery cover: the slides hide the poster and title */
  mystery?: boolean;
  films: ReelFilm[];
  accent?: string;
  controlRef: React.RefObject<StoryControl | null>;
  /** how many slides each film has and how long each shows (for the Reel's timeline and length) */
  onInfo?: (i: StoryInfo) => void;
}) {
  const [prefs, setPrefsState] = useState<Prefs>(() => {
    try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return DEFAULT; }
  });
  const setPrefs = (p: Partial<Prefs>) => setPrefsState(s => {
    const n = { ...s, ...p };
    try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* private window */ }
    return n;
  });
  const many = given.length > 1;
  const kinds = STORY_KINDS.map(k => k.id).filter(k => on.includes(k));

  /** genre / tagline / plot from TMDB when the post doesn't have them */
  const [facts, setFacts] = useState<Record<string, Partial<ReelFilm>>>({});
  const films = useMemo(() => given.map(f => ({ ...f, ...Object.fromEntries(Object.entries(facts[f.title] || {}).filter(([k, v]) => v && !(f as unknown as Record<string, unknown>)[k])) })), [given, facts]);
  const key = given.map(f => f.title).join('|');
  useEffect(() => {
    if (!given.length || given.every(f => f.genres && f.overview)) return;
    let gone = false;
    apiFetch('/reels/story', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ films: given.map(f => ({ title: f.title, year: f.year, ...filmRef(f), genres: f.genres, tagline: f.tagline, overview: f.overview })), ai: false }) }, 0)
      .then(r => (r.ok ? r.json() : null))
      .then((j: { films?: ReelFilm[] } | null) => {
        if (gone || !j?.films) return;
        const m: Record<string, Partial<ReelFilm>> = {};
        j.films.forEach((f, i) => { if (given[i]) m[given[i].title] = { genres: f.genres || undefined, tagline: f.tagline || undefined, overview: f.overview || undefined, year: f.year || undefined }; });
        setFacts(m);
      }, () => null);
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- per film list
  }, [key]);

  /** your edits / the AI's text, over the app's own (per film title) */
  const [edits, setEditsState] = useState<Record<string, Partial<StoryText>>>(() => readWords()[key] || {});
  const setEdits = (fn: (e: Record<string, Partial<StoryText>>) => Record<string, Partial<StoryText>>) => setEditsState(e => {
    const n = fn(e);
    keepWords(key, n);
    return n;
  });
  /** what critics worldwide say about each film; read when a page that needs it is open or in the Reel */
  const critics = useFilmLines(films, page !== 'story' || on.some(k => k !== 'story'));
  const texts = useMemo(() => {
    const seen: Partial<Record<GenreMood, number>> = {};
    return films.map(f => {
      const c = critics.lines[f.title], m = genreMood(f.genres);
      // films nobody wrote about take turns with the genre's lines
      const n = c ? 0 : (seen[m] = (seen[m] ?? -1) + 1);
      return { ...appStory(f, n), ...(c?.why[0] ? { why: c.why[0] } : {}), ...(c?.audience[0] ? { audience: c.audience[0] } : {}), ...(c?.feel.length ? { feel: c.feel } : {}), ...(edits[f.title] || {}) };
    });
  }, [films, edits, critics.lines]);
  const edit = (title: string, p: Partial<StoryText>) => setEdits(e => ({ ...e, [title]: { ...(e[title] || {}), ...p } }));

  /** new lines from the reviews for this page; what you typed yourself stays */
  const askLines = async () => {
    setAiNote(null);
    const old = critics.lines;
    const got = await critics.again();
    if (!got || page === 'story' || page === 'highlights') return;
    setEdits(e => Object.fromEntries(Object.entries(e).map(([t, x]) => {
      const v = x[page], rows = Array.isArray(v) ? v : linesOf(v || '');
      if (v === undefined || !rows.every(r => old[t]?.[page].includes(r))) return [t, x];
      const { [page]: _gone, ...rest } = x;
      void _gone;
      return [t, rest];
    })));
  };
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const askAi = async () => {
    setAiBusy(true);
    setAiNote(null);
    try {
      const r = await apiFetch('/reels/story', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ films: films.map(f => ({ title: f.title, year: f.year, ...filmRef(f), genres: f.genres, tagline: f.tagline, overview: f.overview, platform: f.platform })) }) }, 0);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || `Failed (${r.status})`);
      const got = (j.story || []) as StoryText[];
      if (!got.length) { setAiNote(j.message || 'The AI had nothing this time — the app’s slides still work.'); return; }
      setEdits(e => {
        const n = { ...e };
        got.forEach((s, i) => {
          if (!films[i]) return;
          const p: Partial<StoryText> = {};
          if (s.story) p.story = s.story;
          n[films[i].title] = { ...(n[films[i].title] || {}), ...p };
        });
        return n;
      });
      setAiNote(`Written by the AI${j.model ? ` (${String(j.model).replace(/^groq:/, 'backup: ')})` : ''} — check the facts and edit anything below.`);
    } catch (e) {
      setAiNote(`${(e as Error).message === 'Failed to fetch' ? 'Backend not reachable' : (e as Error).message} — the app’s slides still work.`);
    } finally {
      setAiBusy(false);
    }
  };

  /** the slides of each film that have something to say */
  const plan = films.map((f, i) => ({ film: f, text: texts[i], kinds: kinds.filter(k => hasText(texts[i], k)) }));
  const sig = JSON.stringify(plan.map(x => [x.film.title, x.film.poster, x.film.genres, x.kinds, x.text]));
  useEffect(() => { onInfo?.({ films: plan.map(x => ({ title: x.film.title, cards: x.kinds.length, js: x.kinds.map(kindNo) })), secs: prefs.secs, slides: plan.map(x => ({ film: x.film, text: x.text, kinds: x.kinds, showTitle: many })) }); }, [sig, prefs.secs, onInfo]); // eslint-disable-line react-hooks/exhaustive-deps -- plan is rebuilt each render; sig says when it changed

  const nodes = useRef<Record<string, HTMLDivElement | null>>({});
  const latest = useRef({ plan, secs: prefs.secs });
  useEffect(() => { latest.current = { plan, secs: prefs.secs }; });
  useEffect(() => {
    controlRef.current = {
      build: async () => {
        const { plan: p, secs } = latest.current;
        const out: StoryBuild = { secs, films: [] };
        for (const [fi, x] of p.entries()) {
          const cards: Blob[] = [], js: number[] = [];
          for (const k of x.kinds) {
            const el = nodes.current[`${fi}:${k}`];
            if (!el) continue;
            const url = await toJpeg(el, { width: W, height: H, pixelRatio: 1, quality: 0.92, cacheBust: false });
            cards.push(await (await fetch(url)).blob());
            js.push(kindNo(k));
          }
          out.films.push({ title: x.film.title, cards, js });
        }
        return out;
      },
    };
    return () => { controlRef.current = null; };
  }, [controlRef]);

  const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs';
  const area = `${sel} w-full`;
  const what = STORY_KINDS.find(k => k.id === page)!;
  /** the critics' lines for film i, to tick (several fit on one slide) */
  const picks = (i: number, k: 'why' | 'audience') => {
    const name = films[i].title, has = linesOf(texts[i][k]);
    return (critics.lines[name]?.[k] || []).map(x => {
      const inIt = has.includes(x);
      return (
        <label key={x} className={`flex cursor-pointer items-start gap-1.5 rounded-md px-1.5 py-1 text-[11px] leading-snug ${inIt ? 'bg-indigo-900/60 text-white' : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'}`}>
          <input type="checkbox" className="mt-0.5" checked={inIt} disabled={!inIt && has.length >= 4} onChange={() => edit(name, { [k]: (inIt ? has.filter(y => y !== x) : [...has, x]).join('\n') })} />
          {x}
        </label>
      );
    });
  };
  /** what critics and viewers wrote about film i */
  const said = (i: number) => {
    const c = critics.lines[films[i].title];
    if (critics.busy && !c) return <p className="flex items-center gap-1 text-[11px] text-slate-500"><Loader2 className="h-3 w-3 animate-spin" /> Reading what critics say…</p>;
    if (!c) return <p className="text-[11px] text-slate-500">No useful reviews found for this film, so this is the app’s own line.</p>;
    if (!c.comments.length) return <p className="text-[11px] text-slate-500">No reviews found for this film, so these come from its story.</p>;
    return (
      <details className="text-[11px] text-slate-400">
        <summary className="cursor-pointer hover:text-slate-200">What critics say ({[c.critics && `${c.critics} critic${c.critics > 1 ? 's' : ''}`, c.viewers && `${c.viewers} viewer${c.viewers > 1 ? 's' : ''}`].filter(Boolean).join(', ')})</summary>
        <ul className="mt-1 max-h-48 space-y-1.5 overflow-y-auto pr-1">
          {c.comments.map((x, n) => <li key={n}><b className="text-slate-300">{whoSaid(x.who)}:</b> {x.text}</li>)}
        </ul>
      </details>
    );
  };
  /** the words of film i's slide */
  const words = (i: number) => {
    const t = texts[i], name = films[i].title;
    if (page === 'story') return <textarea aria-label={`${name}: the story`} value={t.story} onChange={e => edit(name, { story: e.target.value })} maxLength={260} rows={4} placeholder="The story in 1–2 sentences (no spoilers)" className={area} />;
    if (page === 'why') return <><textarea aria-label={`${name}: why watch it`} value={t.why} onChange={e => edit(name, { why: e.target.value })} maxLength={320} rows={3} placeholder="Why watch it (one per line, up to 4)" className={area} />{picks(i, 'why')}{said(i)}</>;
    if (page === 'audience') return <><textarea aria-label={`${name}: who it’s for`} value={t.audience} onChange={e => edit(name, { audience: e.target.value })} maxLength={320} rows={3} placeholder="Who it’s for (one per line, up to 4)" className={area} />{picks(i, 'audience')}{said(i)}</>;
    if (page === 'feel') return <><input aria-label={`${name}: what you’ll feel`} value={t.feel.join(' · ')} onChange={e => edit(name, { feel: e.target.value.split('·').map(x => x.trimStart()).slice(0, 4) })} placeholder="😱 Shock · 🔥 Goosebumps · 🥹 Feels" className={area} />{said(i)}</>;
    return (
      <>
        <textarea aria-label={`${name}: highlights`} value={t.highlights.join('\n')} onChange={e => edit(name, { highlights: e.target.value.split('\n').slice(0, 4) })} rows={4} placeholder="One per line, or tap an idea" className={area} />
        <div className="flex flex-wrap gap-1 text-[11px]">
          {[...(critics.lines[name]?.highlights || []), ...highlightIdeas(films[i])].filter((x, k, a) => a.indexOf(x) === k && !t.highlights.includes(x)).slice(0, 8).map(x => (
            <button key={x} disabled={t.highlights.filter(Boolean).length >= 4} onClick={() => edit(name, { highlights: [...t.highlights.filter(Boolean), x] })} className="rounded-full bg-slate-800 px-2 py-0.5 text-left text-slate-300 hover:bg-slate-700 disabled:opacity-30">+ {x}</button>
          ))}
        </div>
        {said(i)}
      </>
    );
  };
  if (!films.length) return null;
  return (
    <div className="space-y-3 text-xs text-slate-300">
      {/* full-size slides for the video (off screen) */}
      <div style={{ position: 'fixed', left: -40000, top: 0, pointerEvents: 'none' }} aria-hidden>
        {plan.map((x, fi) => x.kinds.map((k, j) => (
          <div key={`${fi}:${k}`} ref={el => { nodes.current[`${fi}:${k}`] = el; }}>
            <StorySlide film={x.film} kind={k} text={x.text} step={j} steps={x.kinds.length} accent={accent} showTitle={many} hide={mystery} />
          </div>
        )))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-slate-400">{what.emoji} One slide per film, right after its post slide. Click one to see it big.</span>
        <label className="flex items-center gap-1">Each
          <select value={prefs.secs} onChange={e => setPrefs({ secs: Number(e.target.value) })} className={sel}>{[2, 2.5, 3, 3.5, 4, 5, 6].map(n => <option key={n} value={n}>{n} s</option>)}</select>
        </label>
        <button onClick={page === 'story' ? askAi : askLines} disabled={aiBusy || critics.busy} title={page === 'story' ? undefined : 'Writes other lines from what critics and viewers say about each film'} className="flex items-center gap-1 rounded-md bg-violet-700 px-2.5 py-1 font-semibold text-white hover:bg-violet-600 disabled:opacity-50">
          {aiBusy || critics.busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />} {page === 'story' ? 'Write with AI' : critics.busy ? 'Reading the critics…' : 'New lines from critics'}
        </button>
        {Object.keys(edits).length > 0 && (
          <button onClick={() => { setEdits(() => ({})); setAiNote(null); }} title="Back to the app’s own words" className="flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 hover:bg-slate-700"><RotateCcw className="h-3 w-3" /> Reset</button>
        )}
      </div>
      {(aiNote || (page !== 'story' && critics.note)) && <p className="text-[11px] text-slate-400">{aiNote || critics.note}</p>}
      <PeekGrid items={films.map((f, i): Peek => {
        const x = item(i, page), full = hasText(texts[i], page);
        return { ...x, onToggle: full ? x.onToggle : undefined, id: `${i}-${page}`, label: f.title, node: x.node ?? <StorySlide film={f} kind={page} text={texts[i]} step={0} steps={1} accent={accent} showTitle={many} hide={mystery} />, below: words(i) };
      })} />
    </div>
  );
}
