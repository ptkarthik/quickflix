'use client';
/* eslint-disable @next/next/no-img-element -- TMDB thumbnails */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Clapperboard, Copy, Download, ExternalLink, ImagePlus, Loader2, Plus, RefreshCw, Sparkles, Upload } from 'lucide-react';
import { toJpeg } from 'html-to-image';
import { THEME_PRESETS, presetById } from '@/lib/themes';
import { apiFetch } from '@/lib/api';
import { ViralReelsButton } from '@/components/inspiration/ViralReels';
import { THEME_CATEGORIES, THEME_LIBRARY, rememberTheme, surpriseTheme } from '@/lib/themeLibrary';
import { usePersistentState } from '@/components/ott/PostBuilder';
import type { SlideBrand } from '@/components/ott/OttSlides';
import { InstagramPublish } from '@/components/ott/InstagramPublish';
import { FacebookPhotoPublish } from '@/components/ott/SocialPublish';
import { ReelMaker, musicMoodFor } from '@/components/ott/ReelMaker';
import {
  CHAR_DESIGNS, CharDesign, CharSlide, CharacterProfile, CharacterWriteup, CriticNote, SLIDE_LABEL, buildSlides, charCaption, charactersApi, imgUrl,
} from '@/lib/characters';
import { CharSlideView, SLIDE_H, SLIDE_W, type SlideExtras } from './CharSlideView';

const BIG = 0.42;
const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs';
const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* only now */ } };

/** One character → editable carousel slides (+ Reel, + posting). Every line is yours to change. */
export function CharacterStudio({ kind, id, personId, character }: { kind: 'movie' | 'tv'; id: number; personId: number; character: string }) {
  const [brand] = usePersistentState<SlideBrand>('ott.brand', { handle: '@yourhandle', accent: '#FACC15' });
  const handle = brand.handle;
  const [profile, setProfile] = useState<CharacterProfile | null>(null);
  const [busy, setBusy] = useState<string | null>('Gathering sources…');
  const [err, setErr] = useState<string | null>(null);
  const [slides, setSlides] = useState<CharSlide[]>([]);
  const [w, setW] = useState<CharacterWriteup | null>(null);
  const [knownLine, setKnownLine] = useState('');
  const [picks, setPicks] = useState<number[]>([]);
  const [mine, setMine] = useState<CriticNote[]>([]);
  const [design, setDesignState] = useState<CharDesign>(() => read('charStudio.design', 'noir'));
  const [themeId, setThemeId] = useState<string>(() => read('charStudio.theme', 'noir'));
  const theme = presetById(themeId) || THEME_PRESETS[0];
  const [spoiler, setSpoiler] = useState(true);
  const [cur, setCur] = useState(0);
  const [caption, setCaption] = useState('');
  const [copied, setCopied] = useState(false);
  const [reel, setReel] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [checked, setChecked] = useState(false);
  const refs = useRef<Record<string, HTMLDivElement | null>>({});
  const setDesign = (d: CharDesign) => { setDesignState(d); write('charStudio.design', d); };

  const apply = useCallback((p: CharacterProfile, keepLook: boolean) => {
    setProfile(p);
    setW(p.writeup);
    setKnownLine(p.actor.knownFor.length ? `Also known for: ${p.actor.knownFor.slice(0, 3).map(k => `${k.title}${k.year ? ` (${k.year})` : ''}`).join(' · ')}` : '');
    setPicks(p.critics.map((_, i) => i).slice(0, 2));
    setCaption(charCaption(p, handle));
    setSlides(prev => {
      const fresh = buildSlides(p, handle);
      if (!keepLook || !prev.length) return fresh;
      // a rewrite keeps your pictures, positions and which slides are on
      return fresh.map(s => { const o = prev.find(x => x.id === s.id); return o ? { ...s, on: o.on, image: o.image, posY: o.posY } : s; });
    });
    setChecked(read(`charStudio.checked.${p.key}`, false));
  }, [handle]);

  const load = useCallback(async (opts: { refresh?: boolean; rewrite?: boolean; ai?: boolean } = {}, msg = 'Gathering sources…') => {
    setBusy(msg);
    setErr(null);
    try {
      apply(await charactersApi.profile({ kind, id, personId, character, ...opts }), !!(opts.rewrite || opts.refresh));
    } catch (e) {
      setErr((e as Error).message === 'Failed to fetch' ? 'Backend not reachable.' : (e as Error).message);
    } finally {
      setBusy(null);
    }
  }, [kind, id, personId, character, apply]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- load this character's profile once it's picked
  useEffect(() => { load(); }, [load]);

  const allCritics = useMemo(() => [...(profile?.critics || []), ...mine], [profile, mine]);
  const quotes = picks.map(i => allCritics[i]).filter(Boolean).slice(0, 3);
  const onSlides = slides.filter(s => s.on);
  const extras = (s: CharSlide): SlideExtras | null => profile && w ? ({
    profile, quotes, praised: w.praised, criticised: w.criticised, knownLine, handle, spoiler, n: onSlides.indexOf(s) + 1, total: onSlides.length,
  }) : null;
  const slide = slides[cur];
  const setSlide = (patch: Partial<CharSlide>) => setSlides(v => v.map((s, i) => (i === cur ? { ...s, ...patch } : s)));
  const move = (d: -1 | 1) => setSlides(v => {
    const j = cur + d;
    if (j < 0 || j >= v.length) return v;
    const n = [...v];
    [n[cur], n[j]] = [n[j], n[cur]];
    setCur(j);
    return n;
  });

  const pictures = useMemo(() => profile ? [
    ...(profile.images.character || []).map(s => ({ ref: s, label: `${profile.character} (Wikipedia)` })),
    ...profile.images.stills.map(s => ({ ref: s, label: 'Still' })),
    ...profile.actor.photos.map(s => ({ ref: s, label: profile.actor.name })),
    ...profile.images.posters.map(s => ({ ref: s, label: 'Poster' })),
  ] : [], [profile]);
  const [ownPics, setOwnPics] = useState<string[]>([]);
  /** web pictures you searched for (stills of the character) — check each before using it */
  const [webPics, setWebPics] = useState<Array<{ ref: string; thumb: string; label: string }>>([]);
  const [webQ, setWebQ] = useState<string | null>(null);
  const [webMsg, setWebMsg] = useState<string | null>(null);
  const findPictures = async (q: string) => {
    setWebMsg('Searching…');
    try {
      const r = await apiFetch(`/characters/pictures?q=${encodeURIComponent(q)}`, undefined, 0);
      const j = await r.json().catch(() => ({}));
      const imgs = ((j.images || []) as Array<{ url: string; thumb: string; label?: string }>).slice(0, 30).map(i => ({ ref: i.url, thumb: i.thumb || i.url, label: i.label || 'Web' }));
      setWebPics(imgs);
      setWebMsg(imgs.length ? `${imgs.length} found — check each one shows ${profile?.character} before using it.` : j.error || 'Nothing found — try other words.');
    } catch {
      setWebMsg('Backend not reachable.');
    }
  };
  const upload = (f: File | undefined) => {
    if (!f) return;
    const u = URL.createObjectURL(f);
    setOwnPics(v => [u, ...v]);
    setSlide({ image: u });
  };

  const renderAll = async (): Promise<Blob[]> => {
    const out: Blob[] = [];
    for (const s of onSlides) {
      const node = refs.current[s.id];
      if (!node) throw new Error('Preview not ready');
      const opts = { width: SLIDE_W, height: SLIDE_H, pixelRatio: 1, includeQueryParams: true, quality: 0.95 };
      await toJpeg(node, opts).catch(() => null); // first pass loads fonts & pictures
      out.push(await (await fetch(await toJpeg(node, opts))).blob());
    }
    return out;
  };
  const slug = profile ? `${profile.character}-${profile.film.title}`.replace(/[^\w]+/g, '-').toLowerCase() : 'character';
  const download = async () => {
    setExporting(true);
    setErr(null);
    try {
      const blobs = await renderAll();
      blobs.forEach((b, i) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(b);
        a.download = `${slug}-${String(i + 1).padStart(2, '0')}.jpg`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      });
    } catch (e) {
      setErr((e as Error).message || 'A picture couldn’t be loaded — pick another one.');
    } finally {
      setExporting(false);
    }
  };

  const [add, setAdd] = useState({ text: '', who: '', url: '' });
  const addQuote = () => {
    if (!add.text.trim() || !/^https?:\/\//.test(add.url.trim())) return;
    let host = 'source';
    try { host = new URL(add.url.trim()).hostname.replace(/^www\./, ''); } catch { /* keep */ }
    const n: CriticNote = { text: add.text.trim().slice(0, 600), quote: null, who: add.who.trim() || null, source: host, url: add.url.trim(), about: 'character', mine: true };
    setMine(v => [...v, n]);
    setPicks(v => [...v, allCritics.length].slice(-3));
    setSlides(v => v.map(s => (s.id === 'critics' ? { ...s, on: true } : s)));
    setAdd({ text: '', who: '', url: '' });
  };
  const toggleCheck = (v: boolean) => { setChecked(v); if (profile) write(`charStudio.checked.${profile.key}`, v); };

  if (!profile || !w) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-300">
        {busy ? <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> {busy}</span> : <span className="text-amber-300">{err || 'Nothing found.'}</span>}
        {err && <button onClick={() => load()} className="ml-3 rounded-md bg-slate-800 px-2 py-1 text-xs hover:bg-slate-700">Try again</button>}
      </div>
    );
  }

  const src = profile.sources;
  const putLine = (t: string) => setSlide({ body: t });
  const sourceList = (title: string, items: string[], href?: string) => items.length ? (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{title}{href && <a href={href} target="_blank" rel="noreferrer" className="text-slate-500 hover:text-white"><ExternalLink className="h-3 w-3" /></a>}</div>
      {items.map((t, i) => (
        <div key={i} className="group flex gap-2 rounded bg-slate-950/60 p-1.5 text-[11px] text-slate-300">
          <span className="flex-1">{t}</span>
          <button onClick={() => putLine(t)} title={`Put this sentence on the “${SLIDE_LABEL[slide.id]}” slide`} className="shrink-0 self-start rounded bg-slate-800 px-1.5 py-0.5 text-[10px] opacity-0 group-hover:opacity-100 hover:bg-indigo-600">Use →</button>
        </div>
      ))}
    </div>
  ) : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3 text-xs">
        {profile.actor.photo && <img src={imgUrl(profile.actor.photo, 'h632') || ''} alt="" className="h-12 w-9 rounded object-cover" />}
        <div className="min-w-0">
          <div className="text-sm font-semibold text-white">{profile.character} <span className="font-normal text-slate-400">· {profile.actor.name}</span></div>
          <div className="text-slate-500">
            {profile.film.title}{profile.film.year ? ` (${profile.film.year})` : ''} · write-up: {w.ai ? `AI${w.model ? ` (${w.model.replace(/^groq:/, 'backup: ')})` : ''}, from the sources below` : 'source sentences (no AI)'}
          </div>
        </div>
        <div className="ml-auto flex flex-wrap gap-1.5">
          <ViralReelsButton title={profile.film.title} year={profile.film.year} extra={[profile.character]} className="flex items-center gap-1 rounded-md bg-gradient-to-r from-orange-600 to-pink-600 px-2.5 py-1.5 font-semibold text-white hover:opacity-90" />
          <button disabled={!!busy} onClick={() => load({ rewrite: true }, 'Writing…')} title="Gemini (Groq backup) writes the slides from the sources below only — it never adds facts or quotes" className="flex items-center gap-1 rounded-md bg-violet-600 px-2.5 py-1.5 font-semibold text-white hover:bg-violet-700 disabled:opacity-50"><Sparkles className="h-3.5 w-3.5" /> Write with AI</button>
          <button disabled={!!busy} onClick={() => load({ rewrite: true, ai: false }, 'Arranging…')} title="Use the source sentences as they are (no AI)" className="rounded-md bg-slate-800 px-2.5 py-1.5 hover:bg-slate-700 disabled:opacity-50">Source sentences (no AI)</button>
          <button disabled={!!busy} onClick={() => load({ refresh: true }, 'Fetching sources again…')} title="Fetch TMDB & Wikipedia again" className="flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1.5 hover:bg-slate-700 disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5" /> Fetch again</button>
        </div>
        {busy && <span className="flex w-full items-center gap-1.5 text-slate-400"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {busy}</span>}
        {src.wikiBusy && <p className="w-full text-amber-300">Wikipedia was busy (too many requests) — some sources may be missing. Try “Fetch again” in a minute.</p>}
        {err && <p className="w-full text-amber-300">{err}</p>}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto]">
        <div className="space-y-3 min-w-0">
          {/* look */}
          <section className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3 text-xs text-slate-300">
            <span className="font-semibold text-slate-200">Design</span>
            {CHAR_DESIGNS.map(d => (
              <button key={d.id} onClick={() => setDesign(d.id)} title={d.hint} className={`rounded-md px-2.5 py-1 ${design === d.id ? 'bg-indigo-600 text-white' : 'bg-slate-800 hover:bg-slate-700'}`}>{d.label}</button>
            ))}
            <select value={themeId} onChange={e => { setThemeId(e.target.value); rememberTheme(e.target.value); write('charStudio.theme', e.target.value); }} className={sel} title="Colours & fonts (Spotlight) / accent colour (Noir)">
              <optgroup label="Classic">{THEME_PRESETS.map(t => <option key={t.id} value={t.id}>{t.emoji} {t.name}</option>)}</optgroup>
              {THEME_CATEGORIES.map(c => <optgroup key={c} label={c}>{THEME_LIBRARY.filter(t => t.category === c).map(t => <option key={t.id} value={t.id}>{t.emoji} {t.name}</option>)}</optgroup>)}
            </select>
            <button onClick={() => { const t = surpriseTheme(); setThemeId(t.id); rememberTheme(t.id); }} className="rounded-md bg-gradient-to-r from-fuchsia-600 to-indigo-600 px-2 py-1 text-white">🎲</button>
            <label className="ml-auto flex items-center gap-1.5"><input type="checkbox" checked={spoiler} onChange={e => setSpoiler(e.target.checked)} /> Spoiler mark on the cover</label>
          </section>

          {/* slide list + editor */}
          <section className="rounded-xl border border-slate-800 bg-slate-900 p-3 space-y-2 text-xs text-slate-300">
            <div className="flex flex-wrap gap-1">
              {slides.map((s, i) => (
                <button key={s.id} onClick={() => setCur(i)} className={`flex items-center gap-1 rounded-md border px-2 py-1 ${i === cur ? 'border-indigo-400 bg-indigo-600/20 text-white' : 'border-slate-700'} ${s.on ? '' : 'opacity-50 line-through'}`}>
                  {SLIDE_LABEL[s.id]}
                </button>
              ))}
            </div>
            {slide && (
              <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/50 p-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 font-semibold text-slate-200"><input type="checkbox" checked={slide.on} onChange={e => setSlide({ on: e.target.checked })} /> {SLIDE_LABEL[slide.id]}</label>
                  <span className="ml-auto flex gap-1">
                    <button onClick={() => move(-1)} disabled={cur === 0} className="rounded bg-slate-800 p-1 hover:bg-slate-700 disabled:opacity-30" title="Earlier"><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button onClick={() => move(1)} disabled={cur === slides.length - 1} className="rounded bg-slate-800 p-1 hover:bg-slate-700 disabled:opacity-30" title="Later"><ArrowDown className="h-3.5 w-3.5" /></button>
                  </span>
                </div>
                <label className="flex items-center gap-2"><span className="w-16 text-slate-500">Top line</span><input value={slide.kicker} onChange={e => setSlide({ kicker: e.target.value })} className={`${sel} flex-1`} /></label>
                <label className="flex items-center gap-2"><span className="w-16 text-slate-500">Heading</span><input value={slide.heading} onChange={e => setSlide({ heading: e.target.value })} className={`${sel} flex-1`} /></label>
                {slide.id === 'critics' ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-slate-400">Pick up to 3 — exact sentences from the source, shown with its name. The app never makes up a quote.</p>
                    {allCritics.length === 0 && <p className="text-[11px] text-amber-300">No critics’ lines about this character were found on Wikipedia. Add one you found (with its link) below, or leave this slide off.</p>}
                    {allCritics.map((c, i) => (
                      <label key={i} className="flex gap-2 rounded bg-slate-900 p-1.5 text-[11px]">
                        <input type="checkbox" checked={picks.includes(i)} onChange={e => setPicks(v => (e.target.checked ? [...v, i].slice(-3) : v.filter(x => x !== i)))} />
                        <span className="flex-1">{c.text} <span className="text-slate-500">— {c.who ? `${c.who} · ` : ''}<a href={c.url} target="_blank" rel="noreferrer" className="underline hover:text-white">{c.source}</a>{c.about === 'performance' ? ' · about the performance' : ''}</span></span>
                      </label>
                    ))}
                    <div className="grid gap-1 rounded border border-slate-800 p-1.5 sm:grid-cols-[1fr_150px_200px_auto]">
                      <input value={add.text} onChange={e => setAdd(a => ({ ...a, text: e.target.value }))} placeholder="A critic’s exact line you found" className={sel} />
                      <input value={add.who} onChange={e => setAdd(a => ({ ...a, who: e.target.value }))} placeholder="Who (critic / outlet)" className={sel} />
                      <input value={add.url} onChange={e => setAdd(a => ({ ...a, url: e.target.value }))} placeholder="Link to the review (needed)" className={sel} />
                      <button onClick={addQuote} disabled={!add.text.trim() || !/^https?:\/\//.test(add.url.trim())} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 hover:bg-slate-700 disabled:opacity-40"><Plus className="h-3 w-3" /> Add</button>
                    </div>
                  </div>
                ) : slide.id === 'verdict' ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {(['praised', 'criticised'] as const).map(k => (
                      <label key={k} className="space-y-1">
                        <span className="text-slate-500 capitalize">{k} (one per line)</span>
                        <textarea rows={4} value={w[k].join('\n')} onChange={e => setW(x => x && ({ ...x, [k]: e.target.value.split('\n').map(t => t.trim()).filter(Boolean).slice(0, 4) }))} className={`${sel} w-full`} />
                      </label>
                    ))}
                    <p className="sm:col-span-2 text-[11px] text-slate-500">{allCritics.length ? 'Summaries of the critics’ lines above — keep them true to those lines.' : 'No critics’ lines found, so nothing was summarised — write your own only from reviews you read.'}</p>
                  </div>
                ) : (
                  <label className="flex items-start gap-2"><span className="w-16 pt-1 text-slate-500">Text</span><textarea rows={3} value={slide.body} onChange={e => setSlide({ body: e.target.value })} className={`${sel} flex-1`} /></label>
                )}
                {slide.id === 'actor' && <label className="flex items-center gap-2"><span className="w-16 text-slate-500">Known for</span><input value={knownLine} onChange={e => setKnownLine(e.target.value)} className={`${sel} flex-1`} /></label>}
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Picture</span>
                    <label className="flex cursor-pointer items-center gap-1 rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700" title="Your own screenshot of the scene"><Upload className="h-3 w-3" /> Your picture<input type="file" accept="image/*" className="hidden" onChange={e => upload(e.target.files?.[0])} /></label>
                    <button onClick={() => setSlide({ image: null })} className="rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700">None</button>
                    <label className="ml-auto flex items-center gap-1.5">Position <input type="range" min={0} max={100} value={slide.posY} onChange={e => setSlide({ posY: +e.target.value })} /></label>
                  </div>
                  <div className="flex gap-1 overflow-x-auto pb-1">
                    {[...ownPics.map(r => ({ ref: r, thumb: r, label: 'Yours' })), ...webPics, ...pictures.map(p => ({ ...p, thumb: p.ref.startsWith('/') ? `https://image.tmdb.org/t/p/w185${p.ref}` : p.ref }))].map(p => (
                      <button key={p.ref} onClick={() => setSlide({ image: p.ref })} title={p.label} className={`shrink-0 overflow-hidden rounded border-2 ${slide.image === p.ref ? 'border-indigo-500' : 'border-transparent'}`}>
                        <img src={p.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-14 w-auto object-cover" />
                      </button>
                    ))}
                  </div>
                  <form onSubmit={e => { e.preventDefault(); findPictures(webQ ?? `${profile.character} ${profile.film.title} ${profile.film.year || ''}`.trim()); }} className="flex items-center gap-1">
                    <input value={webQ ?? `${profile.character} ${profile.film.title} ${profile.film.year || ''}`.trim()} onChange={e => setWebQ(e.target.value)} className={`${sel} flex-1`} title="Search the web for stills of the character" />
                    <button className="rounded bg-slate-800 px-2 py-1 hover:bg-slate-700">Find pictures</button>
                  </form>
                  <p className="text-[10px] text-slate-500">{webMsg || 'TMDB stills are of the whole film (often the lead) — “Find pictures” searches the web for the character, or add your own screenshot.'}</p>
                </div>
              </div>
            )}
          </section>

          {/* sources */}
          <details className="rounded-xl border border-slate-800 bg-slate-900 p-3 text-xs" open>
            <summary className="cursor-pointer font-semibold text-slate-200">Sources — what the write-up is built from <span className="font-normal text-slate-500">(hover a sentence → “Use →” puts it on the selected slide)</span></summary>
            <div className="mt-2 space-y-3">
              <div className="flex flex-wrap gap-2 text-[11px]">
                <a className="flex items-center gap-1 text-indigo-300 hover:text-white" href={`https://www.themoviedb.org/${profile.film.kind}/${profile.film.id}`} target="_blank" rel="noreferrer">TMDB <ExternalLink className="h-3 w-3" /></a>
                {src.filmArticle && <a className="flex items-center gap-1 text-indigo-300 hover:text-white" href={src.filmArticle.url} target="_blank" rel="noreferrer">Wikipedia: {src.filmArticle.title} <ExternalLink className="h-3 w-3" /></a>}
                {src.characterArticle && <a className="flex items-center gap-1 text-indigo-300 hover:text-white" href={src.characterArticle.url} target="_blank" rel="noreferrer">Wikipedia: {src.characterArticle.title} <ExternalLink className="h-3 w-3" /></a>}
                {!src.filmArticle && !src.characterArticle && <span className="text-amber-300">No Wikipedia article found — the write-up uses TMDB’s summary only. Add details by hand.</span>}
              </div>
              {src.characterArticle && sourceList("About the character", src.characterArticle.text ? [src.characterArticle.text] : [], src.characterArticle.url)}
              {sourceList("Plot — where the character appears", src.plot, src.filmArticle?.url)}
              {sourceList("Legacy & pop culture", src.legacy || [])}
              {sourceList("Casting & production", src.casting)}
              {profile.actor.bio && sourceList(`About ${profile.actor.name} (TMDB)`, [profile.actor.bio])}
            </div>
          </details>

          {/* caption + output */}
          <section className="rounded-xl border border-slate-800 bg-slate-900 p-3 space-y-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-200">Caption</span>
              <button onClick={() => setCaption(charCaption(profile, handle, w))} className="text-indigo-300 hover:text-white">Rebuild from the slides</button>
              <button onClick={() => { navigator.clipboard.writeText(caption); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="ml-auto flex items-center gap-1 text-slate-300 hover:text-white">{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy</button>
            </div>
            <textarea value={caption} onChange={e => setCaption(e.target.value)} rows={8} className={`${sel} w-full font-mono text-[11px]`} />
            <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={checked} onChange={e => toggleCheck(e.target.checked)} /> I’ve read the slides against the sources (story, names, quotes)</label>
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={download} disabled={exporting || !onSlides.length} className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-2 text-white hover:bg-indigo-700 disabled:opacity-50">{exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download {onSlides.length} JPEGs</button>
              <button onClick={() => setReel(true)} disabled={!checked || !onSlides.length} title={checked ? '' : 'Tick the check above first'} className="flex items-center gap-1.5 rounded-md bg-pink-600 px-3 py-2 text-white hover:bg-pink-700 disabled:opacity-40"><Clapperboard className="h-4 w-4" /> Make Reel</button>
              <InstagramPublish renderImages={renderAll} caption={caption} kind="character" releaseId={profile.key} disabledReason={checked ? null : 'Tick “I’ve read the slides against the sources” first.'} />
              <FacebookPhotoPublish renderImages={renderAll} caption={caption} kind="character" releaseId={profile.key} disabledReason={checked ? null : 'Tick “I’ve read the slides against the sources” first.'} />
            </div>
          </section>
        </div>

        {/* previews */}
        <div className="space-y-3 xl:sticky xl:top-4 self-start">
          {slide && extras(slide) && (
            <div style={{ width: SLIDE_W * BIG, height: SLIDE_H * BIG }} className="overflow-hidden rounded-lg ring-1 ring-slate-700">
              <div style={{ transform: `scale(${BIG})`, transformOrigin: 'top left', width: SLIDE_W, height: SLIDE_H, opacity: slide.on ? 1 : 0.35 }}>
                <CharSlideView slide={slide} design={design} theme={theme} x={extras(slide)!} />
              </div>
            </div>
          )}
          <div className="grid grid-cols-3 gap-2" style={{ width: SLIDE_W * BIG }}>
            {onSlides.map(s => {
              const x = extras(s);
              const t = (SLIDE_W * BIG - 16) / 3 / SLIDE_W;
              return x ? (
                <button key={s.id} onClick={() => setCur(slides.indexOf(s))} className={`overflow-hidden rounded ${slides[cur]?.id === s.id ? 'ring-2 ring-indigo-400' : 'ring-1 ring-slate-800'}`} style={{ width: SLIDE_W * t, height: SLIDE_H * t }}>
                  <div style={{ transform: `scale(${t})`, transformOrigin: 'top left', width: SLIDE_W, height: SLIDE_H, pointerEvents: 'none' }}>
                    <CharSlideView ref={el => { refs.current[s.id] = el; }} slide={s} design={design} theme={theme} x={x} />
                  </div>
                </button>
              ) : null;
            })}
          </div>
          <p className="text-[11px] text-slate-500" style={{ width: SLIDE_W * BIG }}><ImagePlus className="mr-1 inline h-3 w-3" />{onSlides.length} slides (Instagram allows up to 20). Click one to edit it.</p>
        </div>
      </div>

      {reel && (
        <ReelMaker renderImages={renderAll} caption={caption} slideCount={onSlides.length} slug={slug} title={`${profile.character} — ${profile.film.title}`} handle={handle} accent={theme.accent}
          kind="character-reel" releaseId={profile.key} mood={musicMoodFor(profile.film.genres.join(','))}
          trailerTitles={[{ tmdbId: profile.film.id, kind: profile.film.kind, title: profile.film.title, year: profile.film.year, language: profile.film.language }]}
          slideLabels={onSlides.map(s => (s.id === 'cover' ? profile.film.title : ''))}
          films={[{ title: profile.film.title, year: profile.film.year || undefined, genres: profile.film.genres.join(', '), overview: profile.film.overview, poster: profile.film.poster, kind: 'world', tmdbId: profile.film.id, tmdbKind: profile.film.kind === 'tv' ? 'tv' : 'movie', language: profile.film.language }]}
          onClose={() => setReel(false)} />
      )}
    </div>
  );
}

