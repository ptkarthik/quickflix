'use client';
/* eslint-disable @next/next/no-img-element -- rasterised by html-to-image */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toJpeg } from '@/lib/snapshot';
import { Loader2, RotateCcw, Sparkles } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { posterUrl, proxied } from '@/lib/ott';
import { MOOD_LOOK, ReelFilm, genreMood, filmRef } from '@/lib/reelHooks';
import { STORY_KINDS, StoryKind, StoryText, appStory, hasText, highlightIdeas } from '@/lib/reelStory';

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
    content = (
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

interface Prefs { one: StoryKind[]; many: StoryKind[]; secs: number }
const DEFAULT: Prefs = { one: ['story', 'highlights', 'why', 'audience', 'feel'], many: ['story', 'why'], secs: 3.5 };
const KEY = 'reelStory.v1';

/** What the Reel maker gets: each film's slides (JPEGs, in order) and how long each shows. */
export interface StoryBuild { secs: number; films: Array<{ title: string; cards: Blob[] }> }
export interface StoryControl { build: () => Promise<StoryBuild> }
export interface StoryInfo {
  films: Array<{ title: string; cards: number }>;
  secs: number;
  /** what each film's slides say (for a preview) */
  slides?: Array<{ film: ReelFilm; text: StoryText; kinds: StoryKind[]; showTitle: boolean }>;
}

/**
 * "Story + trailers": slides about each film (plot, highlights, why watch, who it's for, what you'll feel) that play
 * between its trailer shots. Written by the app from the film's facts; "Write with AI" for sharper ones; all editable.
 */
export function StorySlides({ films: given, accent = '#facc15', controlRef, onInfo, mystery = false }: {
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
  const kinds = STORY_KINDS.map(k => k.id).filter(k => (many ? prefs.many : prefs.one).includes(k));
  const toggle = (k: StoryKind) => {
    const cur = many ? prefs.many : prefs.one;
    const next = cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k];
    setPrefs(many ? { many: next } : { one: next });
  };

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
  const [edits, setEdits] = useState<Record<string, Partial<StoryText>>>({});
  const texts = useMemo(() => films.map(f => ({ ...appStory(f), ...(edits[f.title] || {}) })), [films, edits]);
  const edit = (title: string, p: Partial<StoryText>) => setEdits(e => ({ ...e, [title]: { ...(e[title] || {}), ...p } }));
  const [cur, setCur] = useState(0);
  const at = Math.min(cur, Math.max(0, films.length - 1));

  /** the AI's highlight lines per film — offered as ideas, never put on the slide for you */
  const [aiHighlights, setAiHighlights] = useState<Record<string, string[]>>({});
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
          if (s.why) p.why = s.why;
          if (s.audience) p.audience = s.audience;
          if (s.feel?.length) p.feel = s.feel;
          n[films[i].title] = { ...(n[films[i].title] || {}), ...p };
        });
        return n;
      });
      setAiHighlights(h => { const n = { ...h }; got.forEach((s, i) => { if (films[i] && s.highlights?.length) n[films[i].title] = s.highlights; }); return n; });
      setAiNote(`Written by the AI${j.model ? ` (${String(j.model).replace(/^groq:/, 'backup: ')})` : ''} — check the facts and edit anything below.`);
    } catch (e) {
      setAiNote(`${(e as Error).message === 'Failed to fetch' ? 'Backend not reachable' : (e as Error).message} — the app’s slides still work.`);
    } finally {
      setAiBusy(false);
    }
  };

  /** the slides of each film that have something to say */
  const plan = films.map((f, i) => ({ film: f, text: texts[i], kinds: kinds.filter(k => hasText(texts[i], k)) }));
  const total = plan.reduce((a, p) => a + p.kinds.length, 0);
  const sig = JSON.stringify(plan.map(x => [x.film.title, x.film.poster, x.film.genres, x.kinds, x.text]));
  useEffect(() => { onInfo?.({ films: plan.map(x => ({ title: x.film.title, cards: x.kinds.length })), secs: prefs.secs, slides: plan.map(x => ({ film: x.film, text: x.text, kinds: x.kinds, showTitle: many })) }); }, [sig, prefs.secs, onInfo]); // eslint-disable-line react-hooks/exhaustive-deps -- plan is rebuilt each render; sig says when it changed

  const nodes = useRef<Record<string, HTMLDivElement | null>>({});
  const latest = useRef({ plan, secs: prefs.secs });
  useEffect(() => { latest.current = { plan, secs: prefs.secs }; });
  useEffect(() => {
    controlRef.current = {
      build: async () => {
        const { plan: p, secs } = latest.current;
        const out: StoryBuild = { secs, films: [] };
        for (const [fi, x] of p.entries()) {
          const cards: Blob[] = [];
          for (const k of x.kinds) {
            const el = nodes.current[`${fi}:${k}`];
            if (!el) continue;
            const url = await toJpeg(el, { width: W, height: H, pixelRatio: 1, quality: 0.92, cacheBust: false });
            cards.push(await (await fetch(url)).blob());
          }
          out.films.push({ title: x.film.title, cards });
        }
        return out;
      },
    };
    return () => { controlRef.current = null; };
  }, [controlRef]);

  const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs';
  const S = 0.12;
  const p = plan[at];
  const t = texts[at];
  if (!films.length) return null;
  return (
    <div className="space-y-2 rounded-lg border border-emerald-900/60 bg-emerald-950/10 p-2.5 text-xs text-slate-300">
      {/* full-size slides for the video (off screen) */}
      <div style={{ position: 'fixed', left: -40000, top: 0, pointerEvents: 'none' }} aria-hidden>
        {plan.map((x, fi) => x.kinds.map((k, j) => (
          <div key={`${fi}:${k}`} ref={el => { nodes.current[`${fi}:${k}`] = el; }}>
            <StorySlide film={x.film} kind={k} text={x.text} step={j} steps={x.kinds.length} accent={accent} showTitle={many} hide={mystery} />
          </div>
        )))}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="font-semibold text-slate-100">📖 Story slides</span>
        <span className="text-[11px] text-slate-400">about each film — they play after its post slide, with its trailer shots in between.</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {STORY_KINDS.map(k => (
          <button key={k.id} onClick={() => toggle(k.id)}
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${kinds.includes(k.id) ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-400 line-through hover:bg-slate-700'}`}>{k.emoji} {k.label}</button>
        ))}
        <label className="ml-1 flex items-center gap-1">each
          <select value={prefs.secs} onChange={e => setPrefs({ secs: Number(e.target.value) })} className={sel}>{[2, 2.5, 3, 3.5, 4, 5, 6].map(n => <option key={n} value={n}>{n} s</option>)}</select>
        </label>
        <button onClick={askAi} disabled={aiBusy} className="flex items-center gap-1 rounded-full bg-violet-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-violet-600 disabled:opacity-50">
          {aiBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />} Write with AI
        </button>
        {Object.keys(edits).length > 0 && (
          <button onClick={() => { setEdits({}); setAiNote(null); }} title="Back to the app’s own slides" className="flex items-center gap-1 rounded-full bg-slate-800 px-2 py-1 text-[11px] hover:bg-slate-700"><RotateCcw className="h-3 w-3" /> Reset</button>
        )}
        <span className="text-[11px] text-slate-500">{total} slide(s) · ≈ {(total * prefs.secs).toFixed(0)} s</span>
      </div>
      {aiNote && <p className="text-[11px] text-slate-500">{aiNote}</p>}

      {many && (
        <div className="flex flex-wrap gap-1">
          {films.map((f, i) => (
            <button key={f.title + i} onClick={() => setCur(i)} className={`rounded px-2 py-0.5 text-[11px] ${i === at ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{f.title}</button>
          ))}
        </div>
      )}

      {p && (
        <div className="flex min-w-0 flex-col gap-2 lg:flex-row">
          <div className="flex min-w-0 gap-1.5 overflow-x-auto pb-1 lg:max-w-[60%]">
            {p.kinds.map((k, j) => (
              <div key={k} className="shrink-0 overflow-hidden rounded-md border border-slate-700" style={{ width: W * S + 2, height: H * S + 2 }}>
                <div style={{ width: W, height: H, transform: `scale(${S})`, transformOrigin: 'top left', pointerEvents: 'none' }}>
                  <StorySlide film={p.film} kind={k} text={p.text} step={j} steps={p.kinds.length} accent={accent} showTitle={many} hide={mystery} />
                </div>
              </div>
            ))}
            {!p.kinds.length && <span className="text-[11px] text-slate-500">No slides for this film — turn one on above.</span>}
          </div>
          <div className="grid flex-1 gap-1.5">
            {kinds.includes('story') && <textarea value={t.story} onChange={e => edit(p.film.title, { story: e.target.value })} maxLength={260} rows={2} placeholder="The story in 1–2 sentences (no spoilers)" className={sel} />}
            {kinds.includes('highlights') && (
              <div className="space-y-1">
                <textarea value={t.highlights.join('\n')} onChange={e => edit(p.film.title, { highlights: e.target.value.split('\n').slice(0, 4) })} rows={3} placeholder="Your highlights — one per line (tap ideas below). Left out of the Reel until you add one." className={sel} />
                <div className="flex flex-wrap gap-1 text-[11px]">
                  {[...(aiHighlights[p.film.title] || []), ...highlightIdeas(p.film)].filter((x, k, a) => a.indexOf(x) === k && !t.highlights.includes(x)).slice(0, 10).map(x => (
                    <button key={x} disabled={t.highlights.filter(Boolean).length >= 4} onClick={() => edit(p.film.title, { highlights: [...t.highlights.filter(Boolean), x] })} className="rounded-full bg-slate-800 px-2 py-0.5 text-slate-300 hover:bg-slate-700 disabled:opacity-30">+ {x}</button>
                  ))}
                </div>
              </div>
            )}
            {kinds.includes('why') && <input value={t.why} onChange={e => edit(p.film.title, { why: e.target.value })} maxLength={160} placeholder="Why watch it" className={sel} />}
            {kinds.includes('audience') && <input value={t.audience} onChange={e => edit(p.film.title, { audience: e.target.value })} maxLength={120} placeholder="Who it’s for" className={sel} />}
            {kinds.includes('feel') && <input value={t.feel.join(' · ')} onChange={e => edit(p.film.title, { feel: e.target.value.split('·').map(s => s.trimStart()).slice(0, 4) })} placeholder="😱 Shock · 🔥 Goosebumps · 🥹 Feels" className={sel} />}
          </div>
        </div>
      )}
    </div>
  );
}
