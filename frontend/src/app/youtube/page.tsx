'use client';
/* eslint-disable @next/next/no-img-element -- TMDB thumbnails */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { toJpeg } from '@/lib/snapshot';
import { Check, Clapperboard, Copy, Download, ExternalLink, FileText, IndianRupee, Loader2, Plus, RefreshCw, Search, Sparkles, SquarePlay, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { CastMember, CharKind, CharSearchHit, FilmInfo, charactersApi, imgUrl } from '@/lib/characters';
import { Essay, Money, YoutubeKit, essayFrames, fmtTime, frameChapters, scriptText, youtubeApi } from '@/lib/youtube';
import { usePersistentState } from '@/components/ott/PostBuilder';
import type { SlideBrand } from '@/components/ott/OttSlides';
import { SendToPhone } from '@/components/ott/SendToPhone';
import { PersonalCover } from '@/components/covers/PersonalCover';
import type { PersonalCtx } from '@/lib/personalCover';
import { ReelFormats } from '@/components/share/ReelFormats';
import { EssayFrame, FH, FW, Thumbnail } from '@/components/youtube/EssayFrame';

const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs';
const LANGS: Array<[string, string]> = [['en', 'English'], ['tanglish', 'Tanglish'], ['ta', 'Tamil']];
type Tab = 'essay' | 'money' | 'kit' | 'shorts';

/**
 * YouTube studio: for any film (and one of its characters) — a long-form 16:9 video essay from the checked research,
 * the film's money facts, the upload kit (titles, description with chapter times, tags, thumbnail) and Shorts.
 */
export default function YoutubePage() {
  const [brand] = usePersistentState<SlideBrand>('ott.brand', { handle: '@yourhandle', accent: '#FACC15' });
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<CharSearchHit[]>([]);
  const [film, setFilm] = useState<FilmInfo | null>(null);
  const [cast, setCast] = useState<CastMember[]>([]);
  const [stills, setStills] = useState<string[]>([]);
  const [who, setWho] = useState<CastMember | null>(null);
  const [tab, setTab] = useState<Tab>('essay');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const openFilm = useCallback(async (kind: CharKind, id: number, personId?: number) => {
    setErr(null); setBusy('Loading the film…'); setHits([]);
    try {
      const r = await charactersApi.cast(kind, id);
      setFilm(r.film); setCast(r.cast); setStills(r.images.stills);
      setWho(personId ? r.cast.find(c => c.personId === personId) || null : null);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  }, []);
  // ?kind=movie&id=…&personId=… (the "YouTube" button on the Characters page)
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const id = Number(p.get('id'));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- open the film from the link once
    if (id) openFilm(p.get('kind') === 'tv' ? 'tv' : 'movie', id, Number(p.get('personId')) || undefined);
  }, [openFilm]);
  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    setBusy('Searching…');
    try { setHits(await charactersApi.search(q)); } catch (x) { setErr((x as Error).message); } finally { setBusy(null); }
  };

  return (
    <div className="p-6 space-y-4 max-w-[1500px]">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white"><SquarePlay className="h-7 w-7 text-red-500" /> YouTube studio</h1>
          <p className="text-sm text-slate-400">For any film: a long-form video essay from the checked character research, the film’s money facts, the upload kit — and Shorts from your posts.</p>
        </div>
        <form onSubmit={search} className="ml-auto flex items-center gap-1.5">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search a film or series" className="w-72 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
          <button className="flex items-center gap-1 rounded-md bg-indigo-600 px-3 py-2 text-sm text-white hover:bg-indigo-700"><Search className="h-4 w-4" /> Search</button>
        </form>
      </div>
      {busy && <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> {busy}</p>}
      {err && <p className="text-sm text-amber-300">{err}</p>}
      {hits.length > 0 && (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8">
          {hits.map(h => (
            <button key={`${h.kind}-${h.id}`} onClick={() => openFilm(h.kind, h.id)} className="overflow-hidden rounded-lg border border-slate-800 bg-slate-900 text-left hover:border-indigo-500">
              {h.poster ? <img src={imgUrl(h.poster, 'w780') || ''} alt="" className="aspect-[2/3] w-full object-cover" /> : <div className="aspect-[2/3] bg-slate-800" />}
              <div className="p-1.5 text-[11px] text-slate-200">{h.title} <span className="text-slate-500">{h.year}</span></div>
            </button>
          ))}
        </div>
      )}
      {!film && !hits.length && !busy && <p className="text-sm text-slate-500">Search a film, or press “YouTube” on a character in the Characters page.</p>}

      {film && (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 p-3">
            {film.poster && <img src={imgUrl(film.poster, 'w780') || ''} alt="" className="h-16 w-11 rounded object-cover" />}
            <div>
              <div className="font-semibold text-white">{film.title} <span className="font-normal text-slate-400">{film.year}</span></div>
              <div className="text-xs text-slate-500">{film.director ? `Directed by ${film.director}` : ''}</div>
            </div>
            <label className="ml-auto flex items-center gap-2 text-xs text-slate-300">Character
              <select value={who?.personId ?? ''} onChange={e => setWho(cast.find(c => c.personId === Number(e.target.value)) || null)} className={sel}>
                <option value="">— pick one (for the video essay & kit) —</option>
                {cast.slice(0, 30).map(c => <option key={c.personId} value={c.personId}>{c.character} · {c.actor}</option>)}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {([['essay', 'Video essay', Clapperboard], ['money', 'Box office & money', IndianRupee], ['kit', 'Upload kit', FileText], ['shorts', 'Shorts', SquarePlay]] as const).map(([k, l, I]) => (
              <button key={k} onClick={() => setTab(k)} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm ${tab === k ? 'bg-red-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}><I className="h-4 w-4" /> {l}</button>
            ))}
          </div>
          <Workspace key={`${film.kind}-${film.id}-${who?.personId ?? 0}`} film={film} who={who} stills={stills} tab={tab} brand={brand} />
        </>
      )}
    </div>
  );
}

function Workspace({ film, who, stills, tab, brand }: { film: FilmInfo; who: CastMember | null; stills: string[]; tab: Tab; brand: SlideBrand }) {
  const handle = brand.handle;
  const accent = brand.accent || '#FACC15';
  const name = who ? (who.character.match(/['‘’"“]([^'‘’"“”]{2,24})['’"”]/)?.[1] || who.character) : '';
  const base = who ? { kind: film.kind, id: film.id, personId: who.personId, character: who.character } : null;
  const [lang, setLang] = usePersistentState('yt.lang', 'en');
  const [minutes, setMinutes] = usePersistentState('yt.minutes', 8);
  const [essay, setEssay] = useState<Essay | null>(null);
  const [money, setMoney] = useState<Money | null>(null);
  const [kit, setKit] = useState<YoutubeKit | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [video, setVideo] = useState<{ blob: Blob; url: string } | null>(null);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [thumbText, setThumbText] = useState('');
  const [thumbPic, setThumbPic] = useState<string | null>(null);
  const nodes = useRef<Record<string, HTMLDivElement | null>>({});
  const thumbRef = useRef<HTMLDivElement | null>(null);
  const copy = async (k: string, t: string) => { try { await navigator.clipboard.writeText(t); setCopied(k); setTimeout(() => setCopied(null), 1500); } catch { /* blocked */ } };

  // pictures: the character's checked photos first, then the film's stills
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- no character: the film's stills
    if (!base) { setPhotos(stills); return; }
    let live = true;
    charactersApi.photos(base).then(r => { if (live) setPhotos([...r.photos.filter(p => p.inFilm).sort((a, b) => Number(a.label.includes('with others')) - Number(b.label.includes('with others'))).map(p => p.ref), ...stills]); }, () => live && setPhotos(stills));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [film.id, who?.personId]);

  const frames = useMemo(() => (essay ? essayFrames(essay, { name, film: film.title, year: film.year, actor: who?.actor || '', handle }, photos) : []), [essay, photos, name, film, who, handle]);
  /** your own separate cover picture */
  const ownCover: PersonalCtx = { key: `yt:${film.kind}:${film.id}:${who?.personId || ''}`, section: 'youtube', title: thumbText || title || name, kicker: film.title, titles: [name], images: photos.slice(0, 24) };
  const total = frames.reduce((n, f) => n + f.seconds, 0);
  const chapters = useMemo(() => frameChapters(frames), [frames]);

  const run = async <T,>(msg: string, fn: () => Promise<T>) => { setBusy(msg); setErr(null); try { return await fn(); } catch (e) { setErr((e as Error).message === 'Failed to fetch' ? 'The app isn’t running. Open start.bat, wait until it says it’s running, then try again.' : (e as Error).message); return null; } finally { setBusy(null); } };
  const writeEssay = (refresh = false) => base && run('Writing the script from the checked research… (1–2 minutes the first time)', async () => { setEssay(await youtubeApi.essay({ ...base, lang, minutes, handle, refresh })); setVideo(null); });
  const loadMoney = () => run('Reading Wikipedia & TMDB for the money…', async () => setMoney(await youtubeApi.money(film.kind, film.id)));
  const makeKit = () => base && run('Writing titles, description and tags…', async () => {
    const k = await youtubeApi.kit({ ...base, lang, handle, chapters });
    setKit(k); setTitle(k.titles[0] || ''); setDesc(k.fullDescription); setThumbText(k.thumbnails[0] || ''); setThumbPic(t => t || photos[0] || null);
  });
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the money tab loads itself
  useEffect(() => { if (tab === 'money' && !money) loadMoney(); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  // editing the script
  const edit = (fn: (e: Essay) => void) => setEssay(e => { if (!e) return e; const n: Essay = JSON.parse(JSON.stringify(e)); fn(n); return n; });
  const addMoneyChapter = (facts: Money['facts']) => edit(e => {
    e.chapters.push({ title: 'The money', points: facts.slice(0, 6).map(f => ({ item: null, narration: f.text, onScreen: f.text.length > 88 ? `${f.text.slice(0, 85).replace(/\s+\S*$/, '')}…` : f.text, credit: `Source: ${f.source}`, basis: 'fact' })) });
  });

  const makeVideo = () => run(`Making the video (${fmtTime(total)} long — this takes a few minutes)…`, async () => {
    const blobs: Blob[] = [];
    for (const f of frames) {
      const node = nodes.current[f.key];
      if (!node) throw new Error('Preview not ready');
      const o = { width: FW, height: FH, pixelRatio: 1, includeQueryParams: true, quality: 0.92 };
      await toJpeg(node, o).catch(() => null); // the first pass loads fonts & pictures
      blobs.push(await (await fetch(await toJpeg(node, o))).blob());
    }
    const fd = new FormData();
    blobs.forEach((b, i) => fd.append('slides', b, `frame-${String(i + 1).padStart(2, '0')}.jpg`));
    fd.append('options', JSON.stringify({ shape: '16:9', long: true, durations: frames.map(f => f.seconds), transition: 'fade', motion: true }));
    const res = await apiFetch('/reels/render', { method: 'POST', body: fd }, 0);
    if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { message?: string }).message || `Failed (${res.status})`);
    const blob = await res.blob();
    setVideo({ blob, url: URL.createObjectURL(blob) });
  });
  const thumbJpeg = async () => {
    if (!thumbRef.current) throw new Error('Thumbnail not ready');
    const o = { width: 1280, height: 720, pixelRatio: 1, includeQueryParams: true, quality: 0.92 };
    await toJpeg(thumbRef.current, o).catch(() => null); // the first pass loads fonts & the picture
    return toJpeg(thumbRef.current, o);
  };
  /** the essay as a YouTube Short / Instagram Reel: 9:16, the hook + the strongest point of each chapter + the question, ≤ ~60 s */
  const [shortVid, setShortVid] = useState<{ blob: Blob; url: string; secs: number } | null>(null);
  const shortFrames = useMemo(() => {
    const pick = [frames.find(f => f.kind === 'hook'), ...[...new Set(frames.filter(f => f.kind === 'point').map(f => f.chapter))].map(c => frames.find(f => f.kind === 'point' && f.chapter === c)), frames.find(f => f.kind === 'question')].filter(Boolean) as typeof frames;
    const out: typeof frames = [];
    let t = 0;
    for (const f of pick) { const sec = Math.min(f.seconds, 12); if (t + sec > 60 && f.kind !== 'question') continue; out.push({ ...f, seconds: sec }); t += sec; }
    return out;
  }, [frames]);
  const makeShort = () => run('Making the Short (9:16)…', async () => {
    const blobs: Blob[] = [];
    for (const f of shortFrames) {
      const node = nodes.current[f.key];
      if (!node) throw new Error('Preview not ready');
      const o = { width: FW, height: FH, pixelRatio: 1, includeQueryParams: true, quality: 0.92 };
      await toJpeg(node, o).catch(() => null);
      blobs.push(await (await fetch(await toJpeg(node, o))).blob());
    }
    const fd = new FormData();
    blobs.forEach((b, i) => fd.append('slides', b, `short-${String(i + 1).padStart(2, '0')}.jpg`));
    fd.append('options', JSON.stringify({ shape: '9:16', long: true, durations: shortFrames.map(f => f.seconds), transition: 'fade', motion: true }));
    const res = await apiFetch('/reels/render', { method: 'POST', body: fd }, 0);
    if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { message?: string }).message || `Failed (${res.status})`);
    const blob = await res.blob();
    setShortVid({ blob, url: URL.createObjectURL(blob), secs: shortFrames.reduce((n, f) => n + f.seconds, 0) });
  });
  const shortTitle = `${(title || essay?.title || name).replace(/\s*#shorts\b/gi, '').slice(0, 88)} #Shorts`;
  const shortDesc = [essay?.hook || '', '', `Full deep dive on the channel. Follow ${handle} on Instagram.`, '', '#Shorts', `#${film.title.replace(/[^\p{L}\p{N}]/gu, '')}`].join('\n');
  const downloadThumb = () => run('Making the thumbnail…', async () => {
    const a = document.createElement('a');
    a.href = await thumbJpeg();
    a.download = `${film.title}-${name}-thumbnail.jpg`.replace(/[^\w.-]+/g, '-');
    a.click();
  });
  const slug = `${film.title}-${name || 'film'}`.replace(/[^\w]+/g, '-').toLowerCase();

  const status = (
    <>
      {busy && <p className="flex items-center gap-2 text-sm text-slate-300"><Loader2 className="h-4 w-4 animate-spin text-red-400" /> {busy}</p>}
      {err && <p className="text-sm text-amber-300">{err}</p>}
    </>
  );
  const needWho = !who && <p className="rounded-lg border border-amber-800/60 bg-amber-950/30 p-3 text-sm text-amber-200">Pick a character above — the video essay is built from that character’s research (open them once on the Characters page if the research isn’t done yet).</p>;

  if (tab === 'shorts') return <Shorts film={film} who={who} />;

  if (tab === 'money') return (
    <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-4 text-sm">
      {status}
      {money && <p className={money.facts.length ? 'text-emerald-300' : 'text-amber-300'}>{money.note}</p>}
      {money && (['Budget', 'Box office', 'Collections', 'Records', 'Rights & deals', 'TMDB'] as const).map(l => {
        const fs = money.facts.filter(f => f.label === l);
        return fs.length ? (
          <div key={l} className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">{l}</div>
            {fs.map((f, i) => (
              <div key={i} className="flex gap-2 rounded bg-slate-950/60 p-2 text-slate-200">
                <span className="flex-1">{f.text}</span>
                <a href={f.url} target="_blank" rel="noreferrer" className="flex shrink-0 items-center gap-0.5 text-xs text-indigo-300 hover:text-white">{f.source} <ExternalLink className="h-3 w-3" /></a>
              </div>
            ))}
          </div>
        ) : null;
      })}
      {money && money.facts.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
          <button disabled={!essay} onClick={() => addMoneyChapter(money.facts.filter(f => f.label !== 'TMDB'))} className="flex items-center gap-1 rounded-md bg-red-600 px-3 py-1.5 text-white hover:bg-red-700 disabled:opacity-40"><Plus className="h-4 w-4" /> Add “The money” chapter to the video</button>
          {!essay && <span className="text-xs text-slate-500">Write the video essay first (Video essay tab).</span>}
          <button onClick={() => copy('money', money.facts.map(f => `• ${f.text} (${f.source})`).join('\n'))} className="flex items-center gap-1 rounded-md bg-slate-800 px-3 py-1.5 hover:bg-slate-700">{copied === 'money' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} Copy all with sources</button>
          <span className="text-xs text-slate-500">Figures differ between outlets — say “reportedly” and name the source.</span>
        </div>
      )}
    </section>
  );

  if (tab === 'kit') return (
    <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-4 text-sm">
      {needWho}
      {status}
      <div className="flex flex-wrap items-center gap-2">
        <button disabled={!who || !!busy} onClick={makeKit} className="flex items-center gap-1 rounded-md bg-red-600 px-3 py-1.5 text-white hover:bg-red-700 disabled:opacity-40"><Sparkles className="h-4 w-4" /> {kit ? 'Write again' : 'Write the upload kit'}</button>
        <span className="text-xs text-slate-500">{essay ? `Chapter times come from your video (${fmtTime(total)}).` : 'Tip: write the video essay first — the description then gets its chapter times.'}</span>
      </div>
      {kit && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="space-y-1">
              <div className="text-xs font-semibold uppercase text-slate-400">Titles — pick one</div>
              {kit.titles.map(t => <label key={t} className="flex items-center gap-2 rounded bg-slate-950/60 p-1.5"><input type="radio" checked={title === t} onChange={() => setTitle(t)} /> <span className="flex-1">{t}</span><span className="text-[10px] text-slate-500">{t.length}</span></label>)}
              <input value={title} onChange={e => setTitle(e.target.value.slice(0, 100))} className={`${sel} w-full`} />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-400">Description <button onClick={() => copy('desc', desc)} className="ml-auto flex items-center gap-1 normal-case text-slate-300 hover:text-white">{copied === 'desc' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy</button></div>
              <textarea value={desc} onChange={e => setDesc(e.target.value)} rows={14} className={`${sel} w-full font-mono text-[11px]`} />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-400">Tags ({kit.tags.join(',').length}/500) <button onClick={() => copy('tags', kit.tags.join(', '))} className="ml-auto flex items-center gap-1 normal-case text-slate-300 hover:text-white">{copied === 'tags' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy</button></div>
              <div className="flex flex-wrap gap-1">{kit.tags.map(t => <span key={t} className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px]">{t}</span>)}</div>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-400">Pinned comment <button onClick={() => copy('pin', kit.pinned)} className="ml-auto flex items-center gap-1 normal-case text-slate-300 hover:text-white">{copied === 'pin' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy</button></div>
              <p className="rounded bg-slate-950/60 p-2">{kit.pinned}</p>
            </div>
          </div>
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase text-slate-400">Thumbnail (1280×720)</div>
            <div className="flex flex-wrap gap-1">{kit.thumbnails.map(t => <button key={t} onClick={() => setThumbText(t)} className={`rounded px-2 py-1 text-xs ${thumbText === t ? 'bg-red-600 text-white' : 'bg-slate-800 hover:bg-slate-700'}`}>{t}</button>)}</div>
            <input value={thumbText} onChange={e => setThumbText(e.target.value.slice(0, 40))} className={`${sel} w-full`} placeholder="2–4 big words" />
            <div className="overflow-hidden rounded-lg ring-1 ring-slate-700" style={{ width: 1280 * 0.5, height: 720 * 0.5 }}>
              <div style={{ transform: 'scale(0.5)', transformOrigin: 'top left', width: 1280, height: 720 }}><Thumbnail ref={thumbRef} image={thumbPic} text={thumbText} film={film.title} accent={accent} /></div>
            </div>
            <div className="flex gap-1 overflow-x-auto pb-1">{photos.slice(0, 24).map(p => <button key={p} onClick={() => setThumbPic(p)} className={`shrink-0 overflow-hidden rounded border-2 ${thumbPic === p ? 'border-red-500' : 'border-transparent'}`}><img src={p.startsWith('/') ? `https://image.tmdb.org/t/p/w185${p}` : p} alt="" referrerPolicy="no-referrer" className="h-12 w-auto" /></button>)}</div>
            <div className="flex flex-wrap items-start gap-2">
              <button onClick={downloadThumb} className="flex items-center gap-1 rounded-md bg-slate-800 px-3 py-1.5 hover:bg-slate-700"><Download className="h-4 w-4" /> Download thumbnail</button>
              <SendToPhone render={async () => [await (await fetch(await thumbJpeg())).blob()]} caption={title} title={`${name} thumbnail`} compact target="image" />
            </div>
            <p className="text-[11px] text-slate-500">Custom thumbnails need a verified YouTube channel (YouTube Studio → Settings → Channel → Feature eligibility).</p>
          </div>
        </div>
      )}
    </section>
  );

  // the video essay
  return (
    <section className="space-y-3 text-sm">
      {needWho}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3">
        <label className="flex items-center gap-1.5 text-xs text-slate-300">Language <select value={lang} onChange={e => setLang(e.target.value)} className={sel}>{LANGS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="flex items-center gap-1.5 text-xs text-slate-300">Length <select value={minutes} onChange={e => setMinutes(Number(e.target.value))} className={sel}>{[5, 8, 12].map(m => <option key={m} value={m}>about {m} min</option>)}</select></label>
        <button disabled={!who || !!busy} onClick={() => writeEssay(!!essay)} className="flex items-center gap-1 rounded-md bg-red-600 px-3 py-1.5 text-white hover:bg-red-700 disabled:opacity-40">{essay ? <RefreshCw className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />} {essay ? 'Write again' : 'Write the script'}</button>
        {essay && <span className={`text-xs ${essay.ai ? 'text-emerald-300' : 'text-amber-300'}`}>{essay.note}{essay.model ? ` · ${essay.model}` : ''}</span>}
        {essay && <span className="ml-auto text-xs text-slate-400">{frames.length} frames · about {fmtTime(total)}</span>}
      </div>
      {status}
      {essay && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
          {/* the script */}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-3">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-white">Script</span>
              <span className="text-[11px] text-slate-500">every point is tied to a checked research item — edit freely; numbers must stay as the source says</span>
              <button onClick={() => copy('script', scriptText(essay))} className="ml-auto flex items-center gap-1 text-xs text-slate-300 hover:text-white">{copied === 'script' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy script</button>
            </div>
            <label className="block space-y-1"><span className="text-xs text-slate-400">Title</span><input value={essay.title} onChange={e => edit(x => { x.title = e.target.value; })} className={`${sel} w-full`} /></label>
            <label className="block space-y-1"><span className="text-xs text-slate-400">Hook (first 15 seconds)</span><textarea rows={3} value={essay.hook} onChange={e => edit(x => { x.hook = e.target.value; })} className={`${sel} w-full`} /></label>
            {essay.chapters.map((c, ci) => (
              <div key={ci} className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/50 p-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-red-400">CHAPTER {ci + 1}</span>
                  <input value={c.title} onChange={e => edit(x => { x.chapters[ci].title = e.target.value; })} className={`${sel} flex-1 font-semibold`} />
                  <button onClick={() => edit(x => { x.chapters.splice(ci, 1); })} title="Remove the chapter" className="rounded p-1 text-slate-500 hover:bg-rose-900/50 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
                {c.points.map((p, pi) => (
                  <div key={pi} className="space-y-1 border-l-2 border-slate-700 pl-2">
                    <div className="flex items-center gap-2">
                      <input value={p.onScreen} onChange={e => edit(x => { x.chapters[ci].points[pi].onScreen = e.target.value.slice(0, 120); })} className={`${sel} flex-1`} title="On the slide" />
                      {p.basis && <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${p.basis === 'fact' ? 'bg-emerald-900/50 text-emerald-300' : 'bg-fuchsia-900/40 text-fuchsia-200'}`}>{p.basis === 'fact' ? 'Fact' : 'Analysis'}</span>}
                      <button onClick={() => edit(x => { x.chapters[ci].points.splice(pi, 1); })} title="Remove" className="rounded p-1 text-slate-500 hover:bg-rose-900/50 hover:text-rose-300"><Trash2 className="h-3 w-3" /></button>
                    </div>
                    <textarea rows={3} value={p.narration} onChange={e => edit(x => { x.chapters[ci].points[pi].narration = e.target.value; })} className={`${sel} w-full`} title="What you say" />
                    {p.credit && <div className="text-[10px] text-slate-500">{p.credit}</div>}
                  </div>
                ))}
              </div>
            ))}
            <label className="block space-y-1"><span className="text-xs text-slate-400">Question for the comments</span><textarea rows={2} value={essay.question} onChange={e => edit(x => { x.question = e.target.value; })} className={`${sel} w-full`} /></label>
            <label className="block space-y-1"><span className="text-xs text-slate-400">Outro</span><textarea rows={2} value={essay.outro} onChange={e => edit(x => { x.outro = e.target.value; })} className={`${sel} w-full`} /></label>
          </div>

          {/* the frames + the video */}
          <div className="space-y-3 xl:sticky xl:top-4 self-start">
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-3 space-y-2">
              <div className="flex items-center gap-2 text-xs"><span className="font-semibold text-white">Frames</span><span className="text-slate-500">timed to the narration</span></div>
              <div className="grid max-h-[460px] grid-cols-2 gap-1.5 overflow-y-auto pr-1">
                {frames.map(f => (
                  <div key={f.key} className="space-y-0.5">
                    <div className="overflow-hidden rounded ring-1 ring-slate-800" style={{ width: 196, height: 110 }}>
                      <div style={{ transform: `scale(${196 / FW})`, transformOrigin: 'top left', width: FW, height: FH }}><EssayFrame f={f} film={film.title} handle={handle} accent={accent} /></div>
                    </div>
                    <div className="truncate text-[10px] text-slate-500">{fmtTime(frames.slice(0, frames.indexOf(f)).reduce((n, x) => n + x.seconds, 0))} · {f.seconds}s · {f.kind}</div>
                  </div>
                ))}
              </div>
              <button disabled={!!busy || !frames.length} onClick={makeVideo} className="flex w-full items-center justify-center gap-2 rounded-md bg-red-600 px-3 py-2 font-semibold text-white hover:bg-red-700 disabled:opacity-40"><Clapperboard className="h-4 w-4" /> Make the 16:9 video ({fmtTime(total)})</button>
              <p className="text-[11px] text-slate-500">Silent slides timed to your script — record your voice over it (below), or in any editor. Chapters: {chapters.map(c => c.title).join(' · ')}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-3 space-y-2">
              <div className="flex items-center gap-2 text-xs"><span className="font-semibold text-white">Short version</span><span className="text-slate-500">9:16 — YouTube Short + Instagram Reel · {shortFrames.length} frames · {fmtTime(shortFrames.reduce((n, f) => n + f.seconds, 0))}</span></div>
              <button disabled={!!busy || !shortFrames.length} onClick={makeShort} className="flex w-full items-center justify-center gap-2 rounded-md bg-slate-800 px-3 py-2 font-semibold text-white hover:bg-slate-700 disabled:opacity-40"><Clapperboard className="h-4 w-4" /> Make the Short (9:16)</button>
              {shortVid && (
                <div className="space-y-2">
                  <video src={shortVid.url} controls className="mx-auto h-72 rounded" />
                  <PersonalCover ctx={ownCover} mode="reel" />
                  <ReelFormats cover={ownCover} key={shortVid.url} video={shortVid.blob} title={name} caption={`${shortTitle}\n\n${shortDesc}`} ytTitle={shortTitle} ytDescription={shortDesc} />
                  <a href={shortVid.url} download={`${slug}-short.mp4`} className="flex items-center justify-center gap-1 rounded-md bg-slate-800 px-3 py-1.5 text-xs hover:bg-slate-700"><Download className="h-4 w-4" /> Download the Short ({(shortVid.blob.size / 1e6).toFixed(1)} MB)</a>
                  <SendToPhone cover={ownCover} render={async () => shortVid.blob} caption={`${shortTitle}\n\n${shortDesc}`} title={`${name} — Short`} compact target="youtube-short" ytTitle={shortTitle} ytDescription={shortDesc} />
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => copy('st', shortTitle)} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] hover:bg-slate-700">{copied === 'st' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} Copy Short title</button>
                    <button onClick={() => copy('sd', shortDesc)} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] hover:bg-slate-700">{copied === 'sd' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} Copy Short description</button>
                  </div>
                </div>
              )}
            </div>
            {video && (
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-3 space-y-2">
                <div className="text-xs font-semibold text-white">YouTube video (16:9)</div>
                <video src={video.url} controls className="w-full rounded" />
                <a href={video.url} download={`${slug}-youtube.mp4`} className="flex items-center justify-center gap-1 rounded-md bg-slate-800 px-3 py-1.5 text-xs hover:bg-slate-700"><Download className="h-4 w-4" /> Download the MP4 ({(video.blob.size / 1e6).toFixed(1)} MB)</a>
                {/* the video (with the title + description to copy) straight to your phone over Wi-Fi — full quality */}
                {!shortVid && <PersonalCover ctx={ownCover} mode="reel" />}
                <SendToPhone cover={ownCover} render={async () => video.blob} caption={[title || essay.title, '', desc || essay.hook].join('\n')} title={title || essay.title} compact target="youtube-video" ytTitle={title || essay.title} ytDescription={desc || essay.hook} />
                <div className="flex flex-wrap gap-1.5">
                  <button onClick={() => copy('vt', title || essay.title)} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] hover:bg-slate-700">{copied === 'vt' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} Copy title</button>
                  <button onClick={() => copy('vd', desc || essay.hook)} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] hover:bg-slate-700">{copied === 'vd' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} Copy description</button>
                </div>
                <p className="text-[11px] text-slate-500">You upload it yourself (YouTube app or studio.youtube.com). Write the upload kit (tab above) for the title, the description with chapter times, tags and the thumbnail.</p>
              </div>
            )}
          </div>
        </div>
      )}
      {/* full-size frames for the export (off screen) */}
      <div aria-hidden style={{ position: 'fixed', left: -40000, top: 0, pointerEvents: 'none' }}>
        {frames.map(f => <EssayFrame key={f.key} ref={el => { nodes.current[f.key] = el; }} f={f} film={film.title} handle={handle} accent={accent} />)}
      </div>
    </section>
  );
}

/** Shorts & everything else: every feature makes Instagram, YouTube Short and YouTube video versions — you post them yourself. */
function Shorts({ film }: { film: FilmInfo; who: CastMember | null }) {
  return (
    <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-4 text-sm text-slate-300">
      <p className="font-semibold text-white">The app never uploads anything — it prepares every format, you post it yourself.</p>
      <ul className="ml-5 list-disc space-y-1 text-slate-300">
        <li><b>Instagram post / carousel</b> — every post maker: <b>Send to phone</b> (slides + caption).</li>
        <li><b>Instagram Reel + YouTube Short</b> — <b>Make Reel</b> in 9:16: the panel under the video gives the Reel caption and the YouTube Short title &amp; description (accuracy-checked), each with Send to phone.</li>
        <li><b>YouTube video (16:9)</b> — the same <b>Make Reel</b> → “Also make it as 16:9”, or the long <b>Video essay</b> here (with its own Short version).</li>
      </ul>
      <Link href={`/characters?kind=${film.kind}&id=${film.id}`} className="inline-flex items-center gap-1 rounded-md bg-red-600 px-3 py-1.5 text-white hover:bg-red-700"><Clapperboard className="h-4 w-4" /> Open {film.title} on the Characters page</Link>
    </section>
  );
}
