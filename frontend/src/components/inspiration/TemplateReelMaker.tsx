'use client';
import { PersonalCover } from '@/components/covers/PersonalCover';
import { type PersonalCtx, videoFrames } from '@/lib/personalCover';
import { ReelFormats } from '@/components/share/ReelFormats';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toPng } from '@/lib/snapshot';
import { Clapperboard, Download, Film, Loader2, Mic, Sparkles, Trash2, Upload, User, Volume2, Wand2, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { CaptionStyle, LayoutSeg, ReelTemplate, captionCss, templatesApi } from '@/lib/reelTemplates';
import { ReelBookends, type BookendControl } from '@/components/ott/ReelBookends';
import { ReelMaker } from '@/components/ott/ReelMaker';
import { addFilmTrailer } from '@/components/ott/FilmTrailersReel';
import { call } from '@/lib/library';
import { PLACES, clipFrom, layerFrom, textLayer, type Layer, type MediaClip, type MediaItem, type Tracks } from '@/lib/reelTimeline';
import { uploadWithProgress } from '@/lib/upload';
import { usePersistentState } from '@/components/ott/PostBuilder';
import type { SlideBrand } from '@/components/ott/OttSlides';

type Lang = 'mix' | 'en' | 'ta';
interface Plan {
  ai: boolean; model?: string; message?: string; seconds: number; lengths: number[]; hook: string;
  film: { title: string; year?: string; director?: string | null; cast?: string[] };
  captions: Array<{ start: number; end: number; text: string }>;
  zooms: number[];
  fun: Array<{ at: number; kind: string; what: string; id: string | null; name: string | null }>;
  talk: Array<{ from: number; to: number; beat: string; what: string; say: string[] }>;
  layout: LayoutSeg[];
}
/** where your face goes: like the template, or your own choice */
const FACE_CHOICES: Array<{ id: string; label: string; v: { mode?: LayoutSeg['mode']; face?: LayoutSeg['face']; round?: boolean } | null }> = [
  { id: 'tpl', label: 'Like the template', v: null },
  { id: 'full', label: 'Full screen (only you)', v: { mode: 'full' } },
  { id: 'split-bottom', label: 'Split — you at the bottom', v: { mode: 'split', face: 'bottom' } },
  { id: 'split-top', label: 'Split — you on top', v: { mode: 'split', face: 'top' } },
  { id: 'pip-br', label: 'Small window — bottom right', v: { mode: 'pip', face: 'bottom-right' } },
  { id: 'pip-bl', label: 'Small window — bottom left', v: { mode: 'pip', face: 'bottom-left' } },
  { id: 'pip-tr', label: 'Small window — top right', v: { mode: 'pip', face: 'top-right' } },
];
const MODE_COLOR: Record<LayoutSeg['mode'], string> = { full: '#F43F5E', split: '#8B5CF6', pip: '#0EA5E9', film: '#475569' };
const modeLabel = (s: LayoutSeg) => (s.mode === 'full' ? 'you, full screen' : s.mode === 'film' ? 'film only' : s.mode === 'split' ? `split — you ${s.face.startsWith('top') ? 'on top' : 'at the bottom'}` : `small ${s.round ? 'round ' : ''}window — ${s.face.replace('-', ' ')}`);

/** One caption drawn like the template (1080×1920, transparent) — rendered to a PNG for the video. */
function CaptionFrame({ style, text }: { style: CaptionStyle; text: string }) {
  const pos = style.position === 'top' ? { justifyContent: 'flex-start', paddingTop: 250 } : style.position === 'middle' ? { justifyContent: 'center' } : { justifyContent: 'flex-end', paddingBottom: 380 };
  return (
    <div style={{ width: 1080, height: 1920, display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '0 80px', background: 'transparent', ...pos }}>
      <div style={{ ...captionCss(style), maxWidth: 920, wordBreak: 'break-word' }}>{text}</div>
    </div>
  );
}

/** When your face is where, across the Reel. */
export function LayoutStrip({ layout, seconds }: { layout: LayoutSeg[]; seconds: number }) {
  if (!layout.length || !seconds) return null;
  return (
    <div className="space-y-1">
      <div className="flex h-5 w-full overflow-hidden rounded">
        {layout.map((s, i) => (
          <div key={i} title={`${s.from.toFixed(1)}–${s.to.toFixed(1)} s · ${modeLabel(s)}`} className="flex items-center justify-center border-r border-black/60 text-[9px] font-semibold text-white/90"
            style={{ width: `${((s.to - s.from) / seconds) * 100}%`, background: MODE_COLOR[s.mode] }}>
            {(s.to - s.from) / seconds > 0.12 ? modeLabel(s) : ''}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Make a Reel for YOUR film with a template: captions written for your film in the template's structure and style,
 * your talking video placed where the creator's face was (or where you choose), your trailer cut to its rhythm,
 * its GIF / sound moments from your Fun library — one MP4.
 */
export function TemplateReelMaker({ t, film }: { t: ReelTemplate; film?: { title: string; year?: string | null } }) {
  const [title, setTitle] = useState(film?.title || '');
  const [year, setYear] = useState(film?.year || '');
  const [lang, setLang] = useState<Lang>('mix');
  const [seconds, setSeconds] = useState(Math.min(90, Math.round(t.duration)));
  const [file, setFile] = useState<File | null>(null);
  const [talk, setTalk] = useState<{ file: File; secs: number } | null>(null);
  const [face, setFace] = useState('tpl');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  /** the finished Reel; `cover` / `end` = it has the hook cover / the ending (both are needed before posting) */
  const [video, setVideo] = useState<{ url: string; secs: string; cover: boolean; end: boolean } | null>(null);
  const [brand] = usePersistentState<SlideBrand>('ott.brand', { handle: '@yourhandle', accent: '#FACC15' });
  const bookends = useRef<BookendControl | null>(null);
  const [drawing, setDrawing] = useState<string | null>(null);
  const drawRef = useRef<HTMLDivElement>(null);
  useEffect(() => () => { if (video) URL.revokeObjectURL(video.url); }, [video]);
  const name = useMemo(() => `${(plan?.film.title || title).replace(/[^\w]+/g, '-').toLowerCase()}-reel.mp4`, [plan, title]);
  /** with your video, the Reel is as long as your video (max 3 min) */
  const reelSecs = talk ? Math.min(180, Math.round(talk.secs * 10) / 10) : seconds;
  const faceChoice = FACE_CHOICES.find(c => c.id === face)?.v || null;
  const shownLayout: LayoutSeg[] = useMemo(() => {
    const base = plan?.layout?.length ? plan.layout : [];
    const k = plan ? reelSecs / plan.seconds : 1;
    const scaled = base.map(s => ({ ...s, from: s.from * k, to: s.to * k }));
    return faceChoice ? scaled.map(s => ({ ...s, ...(faceChoice.mode ? { mode: faceChoice.mode } : {}), ...(faceChoice.face ? { face: faceChoice.face } : {}) })) : scaled;
  }, [plan, reelSecs, faceChoice]);

  const pickTalk = (f: File | null) => {
    setVideo(null);
    if (!f) { setTalk(null); return; }
    const url = URL.createObjectURL(f);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => { setTalk({ file: f, secs: v.duration || 0 }); URL.revokeObjectURL(url); };
    v.onerror = () => { setErr('That video can’t be read in the browser — try an MP4.'); URL.revokeObjectURL(url); };
    v.src = url;
  };

  const write = async () => {
    if (!title.trim()) { setErr('Type the film’s name first.'); return; }
    setBusy('Writing captions & what to say for your film, picking GIFs / sounds…');
    setErr(null);
    try {
      const r = await apiFetch(`/reels/templates/${t.id}/reel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ film: { title: title.trim(), year: year || undefined }, lang, seconds: reelSecs }) }, 0);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || `Failed (${r.status})`);
      setPlan(j);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };

  /** the plan stretched / squeezed to the Reel's real length (your video can differ from what was planned) */
  const fitted = async (p: Plan, secs: number): Promise<Plan> => {
    if (Math.abs(p.seconds - secs) < 0.5) return p;
    const k = secs / p.seconds;
    const s = (n: number) => Math.round(n * k * 10) / 10;
    const { lengths } = await templatesApi.rhythm(t.id, secs);
    return { ...p, seconds: secs, lengths, captions: p.captions.map(c => ({ ...c, start: s(c.start), end: s(c.end) })), fun: p.fun.map(f => ({ ...f, at: s(f.at) })), zooms: p.zooms.map(s), talk: p.talk.map(b => ({ ...b, from: s(b.from), to: s(b.to) })) };
  };

  /** each caption → a transparent PNG in the template's style */
  const drawCaptions = async (caps: Plan['captions']): Promise<Blob[]> => {
    const out: Blob[] = [];
    for (const c of caps) {
      setDrawing(c.text);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (!drawRef.current) throw new Error('Couldn’t draw the captions');
      const url = await toPng(drawRef.current, { width: 1080, height: 1920, pixelRatio: 1, backgroundColor: 'transparent' });
      out.push(await (await fetch(url)).blob());
    }
    setDrawing(null);
    return out;
  };

  const cutTrailer = async (lengths: number[]) => {
    const fd = new FormData();
    fd.append('video', file!, file!.name);
    fd.append('options', JSON.stringify({ lengths, style: t.shots.length / t.duration > 0.5 ? 'action' : 'balanced' }));
    const ar = await apiFetch('/reels/trailer/auto', { method: 'POST', body: fd }, 0);
    const aj = await ar.json().catch(() => ({}));
    if (!ar.ok) throw new Error(aj.message || `Cutting failed (${ar.status})`);
    const clips: Array<{ start: number; end: number }> = aj.clips || [];
    if (!clips.length) throw new Error('Couldn’t find moments in that trailer — try another file.');
    return clips;
  };

  /** the Reel window with everything from the template already on its timeline */
  const [studio, setStudio] = useState<Tracks | null>(null);
  const openTimeline = async () => {
    if (!plan || (!file && !talk)) return;
    setErr(null);
    try {
      const p = await fitted(plan, reelSecs);
      if (p !== plan) setPlan(p);
      let media: MediaClip[] = [];
      const layers: Layer[] = [];
      if (file) {
        setBusy('Cutting the trailer to the template’s rhythm…');
        const parts = await cutTrailer(p.lengths);
        const saved = await addFilmTrailer({ file, film: p.film.title || title }, { count: 6, length: 2.5, style: 'balanced' });
        const item: MediaItem = { ref: `trl:${saved.id}`, from: 'trailer', kind: 'video', name: p.film.title || title, group: '', secs: saved.duration, hasAudio: !!saved.hasAudio };
        media = parts.map(c => ({ ...clipFrom(item, c), size: 'fill', duck: false, volume: talk ? 0.4 : 1 }));
      }
      const limit = media.length ? media.reduce((a, m) => a + m.end - m.start, 0) : reelSecs;
      if (talk) {
        setBusy('Adding your video…');
        const fd = new FormData();
        fd.append('video', talk.file, talk.file.name);
        const r = await uploadWithProgress('/reel-media/mine', fd);
        const me = (await r.json().catch(() => ({}))) as MediaItem & { message?: string };
        if (!r.ok) throw new Error(me.message || `Failed (${r.status})`);
        if (!media.length) media = [clipFrom(me, { start: 0, end: Math.min(me.secs, reelSecs) })];
        else {
          // your face where the template (or you) put it, part by part; your voice all the way through
          const end = Math.min(me.secs, limit);
          for (const s of shownLayout.length ? shownLayout : [{ from: 0, to: end, mode: 'pip', face: 'top-right', round: true } as LayoutSeg]) {
            const to = Math.min(s.to, end);
            if (to - s.from < 0.2) continue;
            const l = layerFrom(me, s.from, { start: s.from, end: to });
            const place = s.mode === 'full' ? PLACES[0] : s.mode === 'split' ? PLACES[s.face === 'top' ? 2 : 1] : PLACES[s.round ? 3 : 4];
            const box = s.mode !== 'pip' ? place.box : { ...place.box, x: s.face.endsWith('left') ? 0.05 : place.box.x, y: s.face.startsWith('bottom') ? 0.6 : place.box.y };
            layers.push(s.mode === 'film' ? { ...l, row: 'sound', kind: 'sound' } : { ...l, box, round: !!place.round });
          }
        }
      }
      for (const c of p.captions) if (c.start < limit) layers.push({ ...textLayer(c.start, c.text), len: Math.round((Math.min(c.end, limit) - c.start) * 100) / 100, textSize: 72 });
      setBusy('Adding the GIFs and sounds…');
      for (const f of p.fun) if (f.id && f.at < limit) {
        const x = await call<MediaItem>('/reel-media/use', { body: { ref: `lib:${f.id}` } }).catch(() => null);
        if (x) { const l = layerFrom(x, f.at); layers.push({ ...l, len: Math.min(l.len, x.kind === 'gif' ? 1.8 : 4, limit - f.at) }); }
      }
      setStudio({ media, layers: layers.filter(l => l.len >= 0.2) });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };

  const make = async () => {
    if (!plan || (!file && !talk)) return;
    setErr(null);
    setVideo(null);
    try {
      const p = await fitted(plan, reelSecs);
      if (p !== plan) setPlan(p);
      let clips: Array<{ start: number; end: number }> = [];
      if (file) { setBusy('Cutting the trailer to the template’s rhythm…'); clips = await cutTrailer(p.lengths); }
      const shots = clips.reduce((a, c) => a + (c.end - c.start), 0);
      const limit = talk ? reelSecs : shots;
      const keep = p.captions.filter(c => c.start < limit);
      setBusy(`Drawing ${keep.length} captions in the template’s style…`);
      const caps = await drawCaptions(keep);
      const fun = p.fun.filter(f => f.id && f.at < limit).map(f => ({ id: f.id, at: f.at, kind: f.kind, dur: 1.8 }));
      const zooms = p.zooms.filter(z => z < limit);
      const capTimes = keep.map(c => ({ start: c.start, end: Math.min(c.end, limit) }));
      const rd = new FormData();
      let url: string;
      if (talk) {
        setBusy('Making the video — your face + trailer + captions + GIFs + sounds…');
        rd.append('talk', talk.file, talk.file.name);
        if (file && clips.length) rd.append('trailer', file, file.name);
        caps.forEach((b, i) => rd.append('captions', b, `cap${i}.png`));
        rd.append('options', JSON.stringify({ seconds: reelSecs, clips, captions: capTimes, fun, zooms, trailerVolume: 0.15, layout: faceChoice || {} }));
        url = `/reels/templates/${t.id}/render`;
      } else {
        setBusy('Making the video (captions, GIFs, sounds, zooms)…');
        rd.append('video', file!, file!.name);
        caps.forEach((b, i) => rd.append('captions', b, `cap${i}.png`));
        rd.append('options', JSON.stringify({ clips, framing: 'fill', audio: 'trailer', trailerVolume: 1, fadeOut: 0.8, captions: capTimes, fun, zooms }));
        url = '/reels/trailer';
      }
      const vr = await apiFetch(url, { method: 'POST', body: rd }, 0);
      if (!vr.ok) { const j = await vr.json().catch(() => ({})); throw new Error(j.message || `Video failed (${vr.status})`); }
      let blob = await vr.blob();
      let secs = vr.headers.get('X-Reel-Seconds') || limit.toFixed(1);
      // the hook cover + "don't miss it" ending (🎬 Cover & ending) — on every Reel before it's posted
      setBusy('Adding the cover & ending…');
      let cards = null;
      try { cards = await bookends.current?.build(); } catch (e) { setErr(`The cover couldn’t be drawn (${(e as Error).message}).`); }
      if (cards && (cards.cover || cards.end)) {
        const fd = new FormData();
        fd.append('reel', blob, 'reel.mp4');
        if (cards.cover) fd.append('cover', cards.cover, 'cover.jpg');
        if (cards.end) fd.append('end', cards.end, 'end.jpg');
        fd.append('options', JSON.stringify({ ...cards.options, shape: '9:16' }));
        const br = await apiFetch('/reels/bookend', { method: 'POST', body: fd }, 0);
        if (!br.ok) throw new Error((await br.json().catch(() => ({}))).message || `Adding the cover failed (${br.status})`);
        blob = await br.blob();
        secs = br.headers.get('X-Reel-Seconds') || secs;
      }
      setVideo({ url: URL.createObjectURL(blob), secs, cover: !!cards?.cover, end: !!cards?.end });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
      setDrawing(null);
    }
  };

  const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs';
  const setCap = (i: number, text: string) => setPlan(p => (p ? { ...p, captions: p.captions.map((c, j) => (j === i ? { ...c, text } : c)) } : p));
  const fileBtn = (label: React.ReactNode, f: File | null, on: (f: File | null) => void, tip: string) => (
    <span className="flex items-center gap-1">
      <label className="flex cursor-pointer items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 hover:bg-slate-700" title={tip}>
        {label} {f && <span className="max-w-32 truncate text-slate-300">· {f.name}</span>}
        <input type="file" accept="video/*" className="hidden" onChange={e => on(e.target.files?.[0] || null)} />
      </label>
      {f && <button onClick={() => on(null)} className="text-slate-500 hover:text-white" title="Remove"><X className="h-3.5 w-3.5" /></button>}
    </span>
  );

  /** your own separate cover picture, with moments of the finished Reel */
  const ownCover: PersonalCtx | null = video ? {
    key: `template:${t.id}:${title}`, section: 'world', title: plan?.film.title || title, titles: [plan?.film.title || title], images: [], grab: () => videoFrames(video.url),
  } : null;

  return (
    <div className="space-y-3 rounded-lg border border-pink-800/60 bg-pink-950/20 p-3">
      <div className="flex items-center gap-2 text-sm font-semibold text-pink-200"><Clapperboard className="h-4 w-4" /> Create my Reel with this template</div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <input value={title} onChange={e => { setTitle(e.target.value); setPlan(null); }} placeholder="Film name (e.g. Kara)" className={`${sel} w-44`} />
        <input value={year || ''} onChange={e => { setYear(e.target.value.replace(/\D/g, '').slice(0, 4)); setPlan(null); }} placeholder="Year" className={`${sel} w-16`} />
        <select value={lang} onChange={e => { setLang(e.target.value as Lang); setPlan(null); }} className={sel} title="Language of the captions and talking points">
          <option value="mix">Tanglish</option><option value="ta">தமிழ்</option><option value="en">English</option>
        </select>
        {talk ? <span className="text-slate-400">Length: your video ({reelSecs.toFixed(0)} s)</span> : (
          <select value={seconds} onChange={e => { setSeconds(Number(e.target.value)); setPlan(null); }} className={sel} title="Reel length">
            {[...new Set([Math.min(90, Math.round(t.duration)), 15, 20, 30, 45, 60, 90])].sort((a, b) => a - b).map(s => <option key={s} value={s}>{s} s{s === Math.min(90, Math.round(t.duration)) ? ' (like the original)' : ''}</option>)}
          </select>
        )}
        <button onClick={write} disabled={!!busy || !title.trim()} className="ml-auto flex items-center gap-1 rounded-md bg-violet-600 px-3 py-1.5 font-semibold text-white hover:bg-violet-700 disabled:opacity-50">
          {busy && !plan ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />} {plan ? 'Write again' : '1 · Write my Reel'}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {fileBtn(<><User className="h-3.5 w-3.5" /> My talking video</>, talk?.file || null, pickTalk, 'Your video talking about the film (phone selfie is fine) — your face goes where the template’s creator was')}
        {fileBtn(<><Upload className="h-3.5 w-3.5" /> Trailer file</>, file, f => { setFile(f); setVideo(null); }, 'The film’s official trailer (press kit / producer’s link) — cut to the template’s rhythm')}
        {talk && (
          <select value={face} onChange={e => setFace(e.target.value)} className={sel} title="Where your face goes">
            {FACE_CHOICES.map(c => <option key={c.id} value={c.id}>Face: {c.label}</option>)}
          </select>
        )}
        <span className="text-[11px] text-slate-500">{talk ? (file ? 'your face + the trailer, laid out like the template' : 'no trailer: your face fills the Reel') : file ? 'trailer only (add your talking video to be in it)' : 'add your talking video, the trailer, or both'}</span>
      </div>
      {err && <p className="text-xs text-amber-400">{err}</p>}
      {busy && <p className="flex items-center gap-2 text-xs text-slate-300"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {busy}</p>}

      {plan && (
        <div className="space-y-3">
          <div className="text-[11px] text-slate-400">
            {plan.ai ? <><Sparkles className="mr-0.5 inline h-3 w-3 text-violet-300" />Written by AI ({plan.model})</> : 'Written from the film’s facts (no AI)'} for <b className="text-slate-200">{plan.film.title}{plan.film.year ? ` (${plan.film.year})` : ''}</b>
            {plan.film.director ? ` · ${plan.film.director}` : ''}{plan.film.cast?.length ? ` · ${plan.film.cast.join(', ')}` : ''} · {plan.lengths.length} shots · {plan.seconds} s
          </div>
          {plan.message && <p className="text-[11px] text-amber-400">{plan.message}</p>}

          {talk && shownLayout.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-slate-300">Where your face goes ({face === 'tpl' ? 'like the template' : 'your choice'})</div>
              <LayoutStrip layout={shownLayout} seconds={reelSecs} />
            </div>
          )}

          {plan.talk.some(b => b.say.length) && (
            <details open={!talk} className="rounded-md border border-slate-800 bg-slate-950/50 p-2">
              <summary className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-300"><Mic className="h-3.5 w-3.5 text-rose-400" /> Record this — what to say, beat by beat ({plan.seconds} s)</summary>
              <ul className="mt-1.5 space-y-1.5">
                {plan.talk.map((b, i) => (
                  <li key={i} className="text-[12px]">
                    <span className="mr-2 tabular-nums text-slate-500">{b.from.toFixed(0)}–{b.to.toFixed(0)} s</span>
                    <span className="mr-2 font-semibold uppercase text-rose-300">{b.beat}</span>
                    {b.say.map((s, j) => <span key={j} className="mr-2 text-slate-200">• {s}</span>)}
                  </li>
                ))}
              </ul>
              {!talk && <p className="mt-1 text-[10px] text-slate-500">Record yourself saying this (any length up to 3 min), then add it as “My talking video” — the Reel follows your video’s length.</p>}
            </details>
          )}

          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-slate-300">On-screen captions — edit any line</div>
            <ul className="space-y-1">
              {plan.captions.map((c, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="w-20 shrink-0 text-[11px] tabular-nums text-slate-500">{c.start.toFixed(1)}–{c.end.toFixed(1)} s</span>
                  <input value={c.text} onChange={e => setCap(i, e.target.value)} className={`${sel} flex-1`} />
                  <button onClick={() => setPlan(p => (p ? { ...p, captions: p.captions.filter((_, j) => j !== i) } : p))} className="text-slate-500 hover:text-red-400" title="Remove this caption"><Trash2 className="h-3.5 w-3.5" /></button>
                </li>
              ))}
            </ul>
          </div>
          {(plan.fun.length > 0 || plan.zooms.length > 0) && (
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {plan.fun.map((f, i) => (
                <span key={i} className={`flex items-center gap-1 rounded px-1.5 py-0.5 ${f.id ? 'bg-amber-900/50 text-amber-100' : 'bg-slate-800 text-slate-500 line-through'}`} title={f.id ? `${f.what} → ${f.name}` : `Nothing found for “${f.what}” — add one in your Fun library`}>
                  {f.kind === 'sound' ? <Volume2 className="h-3 w-3" /> : <Film className="h-3 w-3" />} {f.at.toFixed(1)} s · {f.name || f.what}
                  {f.id && <button onClick={() => setPlan(p => (p ? { ...p, fun: p.fun.filter((_, j) => j !== i) } : p))} className="ml-0.5 text-amber-300/70 hover:text-white"><X className="h-3 w-3" /></button>}
                </span>
              ))}
              {plan.zooms.map((z, i) => <span key={`z${i}`} className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">🔍 zoom {z.toFixed(1)} s</span>)}
            </div>
          )}
          <ReelBookends films={[{ title: plan.film.title || title, year: plan.film.year || year || undefined }]} handle={brand.handle} accent={brand.accent} controlRef={bookends} />
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={openTimeline} disabled={!!busy || (!file && !talk)} title={file || talk ? '' : 'Add your talking video or the trailer first'}
              className="flex items-center gap-1.5 rounded-md bg-pink-600 px-4 py-2 text-sm font-semibold text-white hover:bg-pink-500 disabled:opacity-50">
              {busy && plan ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clapperboard className="h-4 w-4" />} 2 · Open on the timeline{file || talk ? '' : ' (add your video / the trailer)'}
            </button>
            {(file || talk) && <button onClick={make} disabled={!!busy} title="Without the timeline: captions in the template’s own style, with its zooms" className="text-xs text-slate-300 underline underline-offset-2 hover:text-white disabled:opacity-50">or make it in one go, in the template’s caption style</button>}
          </div>
          {studio && <ReelMaker initial={studio} renderImages={async () => []} caption={plan.film.title || title} slug={name.replace(/-reel\.mp4$/, '')} slideCount={0} slideLabels={[plan.film.title || title]} films={[{ title: plan.film.title || title, year: plan.film.year || year || undefined }]} title={plan.film.title || title} kind="template" handle={brand.handle} accent={brand.accent} onClose={() => setStudio(null)} />}
        </div>
      )}

      {video && ownCover && (
        <div className="flex flex-wrap items-start gap-3">
          <video src={video.url} controls playsInline className="h-[480px] rounded-lg bg-black" />
          <div className="space-y-2 text-xs">
            <p className="text-emerald-300">Your Reel is ready — {video.secs} s, 1080×1920.</p>
            <div className="w-72 space-y-2"><PersonalCover ctx={ownCover} mode="reel" /><ReelFormats cover={ownCover} key={video.url} video={async () => (await fetch(video.url)).blob()} title={plan?.film.title || title} caption={plan?.film.title || title} ytTitle={`${plan?.film.title || title} #Shorts`} /></div>
            <a href={video.url} download={name} className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 px-3 py-1.5 font-semibold text-slate-200 hover:bg-slate-700"><Download className="h-3.5 w-3.5" /> Only this video, as made</a>
            {!(video.cover && video.end) && (
              <p className="max-w-72 rounded-md border border-amber-800/60 bg-amber-950/30 p-2 text-[11px] text-amber-200">
                Tip: this Reel has no {!video.cover && !video.end ? 'hook cover or ending' : !video.cover ? 'hook cover' : '“Don’t miss it” ending'}, and they help a Reel do better. Tick it in 🎬 Cover &amp; ending above, then make the video again.
              </p>
            )}
            <p className="max-w-64 text-[11px] text-slate-400">Post it from your phone (add a song from Instagram’s music library there if you like), or change captions / face position above and make it again.</p>
          </div>
        </div>
      )}

      {/* the caption being drawn (off screen) */}
      {drawing != null && plan && (
        <div style={{ position: 'fixed', left: -12000, top: 0 }} aria-hidden>
          <div ref={drawRef}><CaptionFrame style={t.captions} text={drawing} /></div>
        </div>
      )}
    </div>
  );
}
