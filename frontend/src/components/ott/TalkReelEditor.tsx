'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toPng } from '@/lib/snapshot';
import { Loader2, Play, Plus, Smile, Sparkles, Trash2, Upload, Wand2, Zap } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { uploadLabel, uploadWithProgress } from '@/lib/upload';
import { FunCatalog, MOODS, Mood, PLACES, Place, funFileUrl, loadFun, pickForMood } from '@/lib/fun';
import { FunLibrary, FunLibraryStatus } from './FunLibrary';
import { FromPhone } from './FromPhone';
import type { Clip } from './TrailerClipEditor';
import { FilmTrailers, addFilmTrailer } from './FilmTrailersReel';

interface Sentence { start: number; end: number; text: string; keep: boolean; why: string; film: number | null }
interface Caption { start: number; end: number; text: string }
interface FunHint { at: number; mood: Mood; text: string; why: string; strength?: number; /** library id of the reaction GIF the app picked */ gif?: string; /** the sound the director chose ('' = none) */ sound?: string; /** one of your meme clips, cut in after this line */ clip?: string }
interface Plan { language: string; summary: string; hook: string; sentences: Sentence[]; captions: Caption[]; fun?: FunHint[]; /** the Reel's tone decided by the director pass */ tone?: string; toneWhy?: string }
/** A funny moment: an animated sticker and/or a sound effect and/or a reaction word, at a time in your recording. */
interface Moment { key: number; at: number; mood: Mood; sticker: string | null; sound: string | null; text: string; showText: boolean; place: Place; dur: number; why?: string; /** a reaction GIF shown as its own picture (film half / full screen) */ gif: string | null; gifMode: 'auto' | 'full' }
const TONES = [
  { id: 'emotional', label: '🥹 Emotional — moving, heartfelt' },
  { id: 'serious', label: '🎩 Serious — a respected classic' },
  { id: 'comedy', label: '😂 Comedy — jokes, roasting' },
  { id: 'mass', label: '🔥 Mass — hero, hype' },
  { id: 'thriller', label: '🕵️ Thriller — twists, tension' },
  { id: 'horror', label: '👻 Horror' },
  { id: 'romantic', label: '❤️ Romantic' },
  { id: 'feelgood', label: '😊 Feel-good' },
];
/** What goes into the smart edit — ticked before Analyse / One-click. Off = the AI is told not to make it and the Reel leaves it out. */
interface Want { captions: boolean; hook: boolean; reactions: boolean; sounds: boolean; gifs: boolean; clips: boolean; cutaways: boolean }
const WANT_ALL: Want = { captions: true, hook: true, reactions: true, sounds: true, gifs: true, clips: true, cutaways: true };
const WANT_KEY = 'talk.want';
const WANTS: Array<{ id: keyof Want; label: string; tip: string }> = [
  { id: 'captions', label: '📝 Captions (my words on screen)', tip: 'What you say, written on the screen as you say it' },
  { id: 'hook', label: '🪝 Hook title', tip: 'A big title over the first 3 seconds' },
  { id: 'cutaways', label: '🎬 Film pictures while I talk', tip: 'The film’s slide, trailer or stills on screen when you talk about it (you in the corner / split screen)' },
  { id: 'reactions', label: '😂 Animated stickers & reaction words', tip: 'Emoji / stickers that pop up and words like “Vera level!”' },
  { id: 'sounds', label: '🔊 Sound effects', tip: 'Meme sounds at the funny / big moments' },
  { id: 'gifs', label: '🎞️ Reaction GIFs', tip: 'Reaction GIFs (Indian / Tamil first) at your strongest moments' },
  { id: 'clips', label: '📼 Meme clips', tip: 'Your own meme video clips, cut in full screen with their sound' },
];
const wantsFun = (w: Want) => w.reactions || w.sounds || w.gifs || w.clips;
const POP_W = 900;
const POP_H = 260;
let momentKey = 1;
interface Analysis { token: string; duration: number; model: string; /** the cleaning Auto picked */ cleanUsed?: 'strong' | 'light' | 'off'; hdr?: boolean; /** Gemini couldn't listen: 'speech' = the backup speech-to-text made the plan, 'pauses' = no AI, cut at pauses */ backup?: 'none' | 'speech' | 'pauses'; plan: Plan; noise?: { before: number; after: number } | null; drops?: { ai: number; app: number } }
type Broll = 'none' | 'slide' | 'trailer';
/** trailerId: a film's own trailer (from "Trailer of each film"); '' = the single trailer file */
type Layout = 'split' | 'pip' | 'full';
/** layout '' = the Reel's default; dStart / dEnd = your manual trim of the AI's sentence edges (seconds) */
interface SegUI { keep: boolean; broll: Broll; slide: number; trailerAt: number; trailerId: string; layout: '' | Layout; dStart: number; dEnd: number }
interface Track { id: string; title: string; mood: string }
export interface TalkResult { blob: Blob; url: string; mb: number; seconds: string; credit: string }

const CAP_H = 260;
const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const CAP_STYLES = [
  { id: 'box', label: 'Bold on a colour box' },
  { id: 'outline', label: 'White with black outline' },
  { id: 'pop', label: 'Accent colour, shadow' },
] as const;
type CapStyle = (typeof CAP_STYLES)[number]['id'];
const TRANSITIONS = [
  { id: 'zoom', label: 'Jump cuts + punch-in zoom (talking-head style)' },
  { id: 'cut', label: 'Plain jump cuts' },
  { id: 'flash', label: 'Flash between sentences' },
  { id: 'fade', label: 'Quick fade between sentences' },
];

/**
 * Smart edit: your own talking video → the AI listens (transcript with times, which film you're talking about, retakes) →
 * pauses and retakes are cut, the post's slide (or a clip from your trailer file) is shown while you talk about a film,
 * captions and a hook are added. Every decision is shown and can be changed before the Reel is made.
 */
export function TalkReelEditor({ renderImages, slideLabels, trailer, trailerClips, filmTrailers: filmTrailersProp = {}, onFilmTrailers, tracks, accent = '#FACC15', handle, onResult }: {
  renderImages: () => Promise<Blob[]>;
  /** one label per slide: the film's title on title slides, '' on others */
  slideLabels: string[];
  trailer: File | null;
  trailerClips: Clip[];
  /** one trailer per film (by film title), when added in "Trailer of each film" */
  filmTrailers?: FilmTrailers;
  /** lets the one-click edit add film visuals (stills) for films that have no trailer yet */
  onFilmTrailers?: (v: FilmTrailers | ((v: FilmTrailers) => FilmTrailers)) => void;
  tracks: Track[];
  accent?: string;
  handle?: string;
  onResult: (r: TalkResult) => void;
}) {
  const [video, setVideo] = useState<File | null>(null);
  const videoUrl = useMemo(() => (video ? URL.createObjectURL(video) : null), [video]);
  useEffect(() => () => { if (videoUrl) URL.revokeObjectURL(videoUrl); }, [videoUrl]);
  const player = useRef<HTMLVideoElement>(null);
  const stopAt = useRef<number | null>(null);
  const [script, setScript] = useState<'latin' | 'native'>('latin');
  const [an, setAn] = useState<Analysis | null>(null);
  const [segs, setSegs] = useState<SegUI[]>([]);
  const [caps, setCaps] = useState<Caption[]>([]);
  const [hook, setHook] = useState('');
  /** your ticks: what the smart edit may add (remembered) */
  const [want, setWantState] = useState<Want>(WANT_ALL);
  useEffect(() => {
    const t = setTimeout(() => { try { const v = JSON.parse(localStorage.getItem(WANT_KEY) || 'null'); if (v && typeof v === 'object') setWantState({ ...WANT_ALL, ...v }); } catch { /* keep all on */ } }, 0);
    return () => clearTimeout(t);
  }, []);
  const setWant = (patch: Partial<Want>) => setWantState(w => { const n = { ...w, ...patch }; try { localStorage.setItem(WANT_KEY, JSON.stringify(n)); } catch { /* not saved */ } return n; });
  const hookOn = want.hook;
  const setHookOn = (v: boolean) => setWant({ hook: v });
  const capsOn = want.captions;
  const setCapsOn = (v: boolean) => setWant({ captions: v });
  const [capStyle, setCapStyle] = useState<CapStyle>('box');
  const [transition, setTransition] = useState('zoom');
  const [tighten, setTighten] = useState(true);
  const [mirror, setMirror] = useState(false);
  const [endSlide, setEndSlide] = useState(true);
  // look of the cutaways: reviewer split screen (film above, you below) by default
  const [layout, setLayout] = useState<Layout>('split');
  const [filmOnTop, setFilmOnTop] = useState(true);
  const [ratio, setRatio] = useState(0.5);
  const [face, setFace] = useState(0.35);
  const [labelsOn, setLabelsOn] = useState(true);
  const [capPos, setCapPos] = useState<'auto' | 'bottom' | 'low' | 'middle' | 'top'>('auto');
  const [progressOn, setProgressOn] = useState(false);
  const labelRefs = useRef<Array<HTMLDivElement | null>>([]);
  /** ⚡ one-click: analyse, then make the Reel straight away with the automatic choices */
  const autoRun = useRef(false);
  const [trackId, setTrackId] = useState('');
  const [musicVolume, setMusicVolume] = useState(0.1);
  const [showCaps, setShowCaps] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const capRefs = useRef<Array<HTMLDivElement | null>>([]);
  const hookRef = useRef<HTMLDivElement>(null);
  // funny moments (stickers + sound effects)
  const [cat, setCat] = useState<FunCatalog | null>(null);
  const [moments, setMoments] = useState<Moment[]>([]);
  const [funOn, setFunOn] = useState(true);
  /** how many of the AI's reaction moments to use: strong ones only / clear ones / every one */
  const [funLevel, setFunLevel] = useState<'few' | 'normal' | 'lots'>('lots');
  const [clean, setClean] = useState<'auto' | 'strong' | 'light' | 'off'>('auto');
  /** how many reaction GIFs the app places by itself */
  const [gifCount, setGifCount] = useState(5);
  /** your meme clips the app cuts in by itself */
  const [clipCount, setClipCount] = useState(2);
  /** '' = the app decides the tone from the film and what you say */
  const [toneChoice, setToneChoice] = useState('');
  const [retoning, setRetoning] = useState(false);
  const [hearing, setHearing] = useState<string | null>(null);
  const hearRef = useRef<HTMLAudioElement | null>(null);
  const [fxVolume, setFxVolume] = useState(0.8);
  const [picker, setPicker] = useState<{ kind: 'sound' | 'sticker'; key: number | null } | null>(null);
  const popRefs = useRef<Map<number, HTMLDivElement | null>>(new Map());
  const reloadFun = () => { loadFun().then(setCat).catch(() => null); };
  useEffect(() => { const t = setTimeout(reloadFun, 0); return () => clearTimeout(t); }, []);
  // while the library downloads, refresh every few seconds so new items appear
  const downloading = cat?.status.state === 'running';
  useEffect(() => {
    if (!downloading) return;
    const t = setInterval(reloadFun, 4000);
    return () => clearInterval(t);
  }, [downloading]);

  const momentFor = (at: number, mood: Mood, n: number, text?: string, why?: string, sound?: string): Moment => {
    const p = pickForMood(cat, mood, n);
    // the director's sound for this moment wins ('' = keep it silent)
    if (sound !== undefined) {
      // your own tagged sounds and the real recorded Indian ones (Freesound) come before the built-in sound the director named
      const own = (cat?.moods.find(x => x.id === mood)?.sounds || []).filter(id => /^(m-|fs-)/.test(id));
      p.sound = !sound ? null : own.length ? own[n % own.length] : cat?.items.some(i => i.id === sound) ? sound : p.sound;
    }
    return { key: momentKey++, at: Math.round(at * 10) / 10, mood, sticker: p.sticker, sound: p.sound, text: text || p.text, showText: true, place: n % 2 ? 'right' : 'left', dur: 1.8, why, gif: null, gifMode: 'auto' };
  };
  /** a moment with only the parts you ticked (null when nothing of it is left) */
  const fitWant = (m: Moment, w: Want = want): Moment | null => {
    const clip = isClip(m.gif);
    const out: Moment = { ...m, sticker: w.reactions ? m.sticker : null, showText: w.reactions && m.showText, sound: w.sounds ? m.sound : null, gif: m.gif && (clip ? w.clips : w.gifs) ? m.gif : null };
    return out.sticker || out.sound || out.gif || (out.showText && out.text.trim()) ? out : null;
  };
  const setMoment = (key: number, patch: Partial<Moment>) => setMoments(ms => ms.map(m => (m.key === key ? { ...m, ...patch } : m)));
  const addMoment = (at: number, mood: Mood = 'laugh') => setMoments(ms => [...ms, fitWant(momentFor(at, mood, ms.length)) || momentFor(at, mood, ms.length)].sort((a, b) => a.at - b.at));
  const minStrength = (l: string) => (l === 'few' ? 3 : l === 'normal' ? 2 : 1);
  const aiMoments = (hints: FunHint[] | undefined, level = funLevel) => (hints || []).filter(h => (h.strength ?? 2) >= minStrength(level))
    // a moment with a GIF shows the GIF instead of the emoji (the sound and the reaction word stay)
    .map((h, i) => (h.clip ? { ...momentFor(h.at, h.mood, i, h.text, h.why, ''), gif: h.clip, sticker: null, sound: null, showText: false }
      : h.gif ? { ...momentFor(h.at, h.mood, i, h.text, h.why, h.sound), gif: h.gif, sticker: null } : momentFor(h.at, h.mood, i, h.text, h.why, h.sound)))
    // only the parts you ticked
    .map(m => fitWant(m)).filter((m): m is Moment => !!m);
  const isClip = (id: string | null) => !!id && cat?.items.find(i => i.id === id)?.kind === 'clip';
  const itemName = (id: string | null) => (id ? cat?.items.find(i => i.id === id)?.name || id : '');
  const preview = (id: string) => { new Audio(funFileUrl(id)).play().catch(() => null); };

  // films the AI can recognise = the titles on the post's slides (in slide order)
  const films = useMemo(() => {
    const out: Array<{ label: string; slide: number }> = [];
    slideLabels.forEach((l, i) => { if (l && !out.some(f => f.label === l)) out.push({ label: l, slide: i }); });
    return out;
  }, [slideLabels]);

  // film visuals added by the one-click edit are used straight away (before the parent re-renders)
  const [autoVisuals, setAutoVisuals] = useState<FilmTrailers>({});
  const filmTrailers = useMemo(() => ({ ...autoVisuals, ...filmTrailersProp }), [autoVisuals, filmTrailersProp]);
  /** every film visual the editor knows by id (incl. pictures matched to your talk, which replace a film's first version) */
  const allVisuals = useMemo(() => [...Object.values(filmTrailersProp), ...Object.values(autoVisuals)], [autoVisuals, filmTrailersProp]);

  /** One-click: every film without a trailer gets moving shots made from its official stills. */
  const fetchVisuals = async (): Promise<FilmTrailers> => {
    const got: FilmTrailers = {};
    const missing = films.filter(f => !filmTrailers[f.label]);
    for (const [i, f] of missing.entries()) {
      setBusy(`Getting film visuals ${i + 1}/${missing.length}: ${f.label}…`);
      try { got[f.label] = await addFilmTrailer({ stills: f.label }, { count: 4, length: 2.4, style: 'balanced' }); } catch { /* no stills for this one → its slide is used */ }
    }
    if (Object.keys(got).length) { setAutoVisuals(v => ({ ...v, ...got })); onFilmTrailers?.(v => ({ ...got, ...v })); }
    return { ...filmTrailers, ...got };
  };

  /**
   * For each film shown as pictures: send the sentences you say about it → the backend picks different pictures of that
   * film for each sentence (matched to your words, none repeated) and makes one clip; the sentences then point into it.
   * Anything that fails keeps the plain order made before.
   */
  const matchPictures = async (a: Analysis, next: SegUI[], visuals: FilmTrailers) => {
    const byFilm = new Map<string, number[]>();
    next.forEach((ui, i) => {
      if (ui.broll !== 'trailer' || !ui.trailerId) return;
      const label = Object.entries(visuals).find(([, t]) => t.id === ui.trailerId)?.[0];
      if (!label || !visuals[label].src.stills) return;
      byFilm.set(label, [...(byFilm.get(label) || []), i]);
    });
    const got: FilmTrailers = {};
    const patch: Record<number, Partial<SegUI>> = {};
    for (const [n, [label, idx]] of [...byFilm.entries()].entries()) {
      setBusy(`Picking the right pictures ${n + 1}/${byFilm.size}: ${label}…`);
      try {
        const sentences = idx.map(i => ({ text: a.plan.sentences[i].text, secs: Math.max(0.5, a.plan.sentences[i].end - a.plan.sentences[i].start) }));
        const r = await apiFetch(`/reels/film-trailers/${visuals[label].id}/match`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sentences, tone: a.plan.tone }) }, 0);
        if (!r.ok) continue;
        const m = (await r.json()) as { id: string; name: string; duration: number; at: number[] };
        got[label] = { id: m.id, name: m.name, duration: m.duration, clips: m.at.map((t, k) => ({ start: t, end: Math.min(m.duration, t + sentences[k].secs) })), src: visuals[label].src };
        idx.forEach((i, k) => { patch[i] = { trailerId: m.id, trailerAt: m.at[k] ?? 0 }; });
      } catch { /* keep the plain order for this film */ }
    }
    if (!Object.keys(got).length) return;
    setAutoVisuals(v => ({ ...v, ...got }));
    onFilmTrailers?.(v => ({ ...v, ...got }));
    setSegs(s => s.map((x, i) => (patch[i] ? { ...x, ...patch[i] } : x)));
  };

  const analyse = async (visuals: FilmTrailers = filmTrailers) => {
    if (!video) return;
    setErr(null); setAn(null);
    setBusy(`Uploading ${(video.size / 1e6).toFixed(0)} MB…`);
    try {
      const fd = new FormData();
      fd.append('video', video, video.name);
      const { cutaways: _c, ...aiWant } = want; void _c;
      fd.append('options', JSON.stringify({ films: films.map(f => f.label), script, clean, gifs: want.gifs ? gifCount : 0, clips: want.clips ? clipCount : 0, tone: toneChoice || undefined, want: aiWant }));
      const res = await uploadWithProgress('/reels/talk/analyze', fd, (f, l, t) => setBusy(f >= 1 ? 'Cleaning your voice, listening and picking GIFs… (≈ 30–120 s)' : uploadLabel(f, l, t)));
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as { message?: string }).message || `Failed (${res.status})`);
      const a = body as Analysis;
      setAn(a);
      // Auto → the level it picked, so the Reel is made with exactly what you heard
      if (a.cleanUsed) setClean(a.cleanUsed);
      setHook(a.plan.hook);
      setCaps(a.plan.captions);
      setMoments(aiMoments(a.plan.fun));
      setFunOn(wantsFun(want));
      // cutaways: when you talk about a film (not in your opening line), show its slide; trailer clips in order if a trailer file is loaded
      let firstKept = true;
      let clipNo = 0;
      const perFilm: Record<string, number> = {};
      const next = a.plan.sentences.map(s => {
        const f = s.film ? films[s.film - 1] : undefined;
        const ft = f ? visuals[f.label] : undefined;
        const ui: SegUI = { keep: s.keep, broll: 'none', slide: f?.slide ?? 0, trailerAt: trailerClips[clipNo % Math.max(1, trailerClips.length)]?.start ?? 0, trailerId: '', layout: '', dStart: 0, dEnd: 0 };
        if (s.keep && !firstKept && f && want.cutaways) {
          if (ft?.clips.length) {
            // that film's own trailer, a different shot each time you talk about it
            const k = (perFilm[f.label] = (perFilm[f.label] ?? -1) + 1);
            Object.assign(ui, { broll: 'trailer', trailerId: ft.id, trailerAt: ft.clips[k % ft.clips.length].start });
          } else {
            ui.broll = trailer && trailerClips.length ? 'trailer' : 'slide';
            if (ui.broll === 'trailer') clipNo++;
          }
        }
        if (s.keep) firstKept = false;
        return ui;
      });
      setSegs(next);
      // films whose visuals are pictures (not a trailer): the AI gives every sentence its own pictures that fit what you say
      if (want.cutaways) await matchPictures(a, next, visuals);
    } catch (e) {
      autoRun.current = false;
      setErr((e as Error).message === 'Failed to fetch' ? 'Backend not reachable.' : (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const setSeg = (i: number, patch: Partial<SegUI>) => setSegs(s => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const playPart = (start: number, end: number) => {
    const v = player.current;
    if (!v) return;
    v.currentTime = start;
    stopAt.current = end;
    v.play().catch(() => null);
  };

  const kept = an
    ? an.plan.sentences.map((s, i) => ({ s: segs[i] ? { ...s, start: Math.max(0, s.start + segs[i].dStart), end: Math.min(an.duration, s.end + segs[i].dEnd) } : s, ui: segs[i] })).filter(x => x.ui?.keep && x.s.end > x.s.start + 0.2)
    : [];
  const keptSeconds = kept.reduce((a, x) => a + (x.s.end - x.s.start), 0);
  const usedCaps = capsOn ? caps.filter(c => c.text.trim() && kept.some(x => c.end > x.s.start && c.start < x.s.end)) : [];

  const make = async () => {
    if (!an || !video) return;
    setErr(null);
    try {
      const hasFilmTrailer = (id: string) => !!id && allVisuals.some(t => t.id === id);
      const segments = kept.map(x => {
        const useFilm = x.ui.broll === 'trailer' && hasFilmTrailer(x.ui.trailerId);
        const broll = x.ui.broll === 'trailer' && !useFilm && !trailer ? 'none' : x.ui.broll;
        // the film shown → its title on the split-screen divider
        const filmName = useFilm ? [...Object.entries(filmTrailersProp), ...Object.entries(autoVisuals)].find(([, t]) => t.id === x.ui.trailerId)?.[0]
          : broll === 'slide' ? films.find(f => f.slide === x.ui.slide)?.label
          : broll === 'trailer' && x.s.film ? films[x.s.film - 1]?.label : undefined;
        const label = labelsOn && filmName ? films.findIndex(f => f.label === filmName) : -1;
        return { start: x.s.start, end: x.s.end, broll, slide: x.ui.slide, trailerAt: x.ui.trailerAt, trailerId: useFilm ? x.ui.trailerId : undefined, layout: x.ui.layout || undefined, label: label >= 0 ? label : undefined };
      });
      const needSlides = endSlide || segments.some(s => s.broll === 'slide');
      setBusy(needSlides ? 'Drawing slides…' : 'Drawing captions…');
      const slides = needSlides ? await renderImages() : [];
      setBusy(`Drawing ${usedCaps.length} caption(s)…`);
      const capBlobs: Blob[] = [];
      for (const c of usedCaps) {
        const el = capRefs.current[caps.indexOf(c)];
        if (!el) continue;
        const png = await toPng(el, { width: 1080, height: CAP_H, pixelRatio: 1, backgroundColor: 'transparent' });
        capBlobs.push(await (await fetch(png)).blob());
      }
      // funny moments → effects (text pops are drawn here, like captions)
      const usedMoments = funOn && wantsFun(want) ? moments.map(m => fitWant(m)).filter((m): m is Moment => !!m).filter(m => kept.some(x => m.at >= x.s.start - 0.5 && m.at <= x.s.end + 0.5)) : [];
      const pops: Blob[] = [];
      const fun: Array<Record<string, unknown>> = [];
      for (const m of usedMoments) {
        const pl = PLACES.find(p => p.id === m.place) || PLACES[0];
        // your own GIFs / GIPHY clips are shown bigger than emoji
        const big = !!m.sticker && !m.sticker.startsWith('e-');
        // Left / Right = placed by the app so nothing lands on your face (top corner; in the film's corner during split screen)
        const auto = m.place === 'left' || m.place === 'right';
        if (m.sticker) fun.push({ type: 'sticker', id: m.sticker, at: m.at, dur: big ? Math.max(m.dur, 2.5) : m.dur, x: big ? Math.min(0.68, Math.max(0.32, pl.x)) : pl.x, y: pl.y, size: big ? 560 : 380, ...(auto && !big ? { role: 'emoji', side: m.place } : {}) });
        if (m.gif && isClip(m.gif)) fun.push({ type: 'clip', id: m.gif, at: m.at });
        else if (m.gif) fun.push({ type: 'gif', id: m.gif, at: m.at, dur: Math.max(m.dur, 1.8), mode: m.gifMode });
        if (m.sound) fun.push({ type: 'sound', id: m.sound, at: m.at, volume: fxVolume });
        const el = popRefs.current.get(m.key);
        if (m.showText && m.text.trim() && el) {
          setBusy(`Drawing reaction “${m.text}”…`);
          const png = await toPng(el, { width: POP_W, height: POP_H, pixelRatio: 1, backgroundColor: 'transparent' });
          pops.push(await (await fetch(png)).blob());
          const y = m.sticker ? Math.min(0.9, pl.y + 0.14) : pl.y;
          if (m.gif) continue; // the GIF is the reaction — no word on top of it
          fun.push({ type: 'pop', pop: pops.length - 1, at: m.at, dur: m.dur, x: Math.min(0.66, Math.max(0.34, pl.x)), y, size: 640, ...(auto ? { role: 'word' } : {}) });
        }
      }
      const labelBlobs: Blob[] = [];
      if (labelsOn && segments.some(sg => sg.label != null)) {
        setBusy('Drawing film titles…');
        for (let i = 0; i < films.length; i++) {
          const el = labelRefs.current[i];
          labelBlobs.push(el ? await (await fetch(await toPng(el, { width: 1080, height: 110, pixelRatio: 1, backgroundColor: 'transparent' }))).blob() : new Blob());
        }
      }
      let hookBlob: Blob | null = null;
      if (hookOn && hook.trim() && hookRef.current) {
        const png = await toPng(hookRef.current, { width: 1080, height: 1920, pixelRatio: 1, backgroundColor: 'transparent' });
        hookBlob = await (await fetch(png)).blob();
      }
      const send = async (withVideo: boolean) => {
        const fd = new FormData();
        if (withVideo) fd.append('video', video, video.name);
        if (segments.some(s => s.broll === 'slide')) slides.forEach((b, i) => fd.append('slides', b, `s${i}.jpg`));
        if (trailer && segments.some(s => s.broll === 'trailer' && !s.trailerId)) fd.append('trailer', trailer, trailer.name);
        capBlobs.forEach((b, i) => fd.append('captions', b, `c${i}.png`));
        if (hookBlob) fd.append('hook', hookBlob, 'hook.png');
        if (endSlide && slides.length) fd.append('outro', slides[slides.length - 1], 'outro.jpg');
        pops.forEach((b, i) => fd.append('pops', b, `pop${i}.png`));
        labelBlobs.forEach((b, i) => fd.append('labels', b, `label${i}.png`));
        fd.append('options', JSON.stringify({
          token: an.token, segments, captions: usedCaps.map(c => ({ start: c.start, end: c.end })), capH: CAP_H, fun,
          transition, tighten, mirror, clean, layout, filmOnTop, ratio, face, accent, capPos, progress: progressOn, labelH: 110, hookSeconds: 3, trackId: trackId || undefined, musicVolume, trailerVolume: 0.12,
        }));
        return withVideo ? uploadWithProgress('/reels/talk/render', fd, (f, l, t) => setBusy(f >= 1 ? 'Cutting…' : uploadLabel(f, l, t))) : apiFetch('/reels/talk/render', { method: 'POST', body: fd }, 0);
      };
      setBusy(`Cutting ${segments.length} sentence(s)… (≈ ${Math.max(20, Math.round(keptSeconds * 1.5))} s)`);
      let res = await send(false);
      if (res.status === 410) { setBusy('Uploading your video again (the backend restarted)…'); res = await send(true); }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { message?: string }).message || `Failed (${res.status})`);
      }
      const blob = await res.blob();
      onResult({ blob, url: URL.createObjectURL(blob), mb: blob.size / 1e6, seconds: res.headers.get('X-Reel-Seconds') || keptSeconds.toFixed(1), credit: decodeURIComponent(res.headers.get('X-Reel-Credit') || '') });
    } catch (e) {
      setErr((e as Error).message === 'Failed to fetch' ? 'Backend not reachable.' : (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  // ⚡ one-click: as soon as the analysis is in and the automatic choices are applied, make the Reel
  useEffect(() => {
    if (!autoRun.current || !an || !segs.length) return;
    autoRun.current = false;
    const t = setTimeout(() => { void make(); }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per analysis
  }, [an, segs]);

  const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs';
  const capStyleCss = (): React.CSSProperties =>
    capStyle === 'box' ? { background: accent, color: '#000', padding: '14px 28px', borderRadius: 18 }
    : capStyle === 'outline' ? { color: '#fff', WebkitTextStroke: '3px #000', paintOrder: 'stroke fill', textShadow: '0 4px 14px rgba(0,0,0,0.6)' }
    : { color: accent, textShadow: '0 4px 0 #000, 0 0 24px rgba(0,0,0,0.85)' };

  return (
    <section className="space-y-3">
      <div className="rounded-lg border border-violet-900/60 bg-violet-950/20 p-2.5 text-[11px] text-violet-100">
        <b>Smart edit:</b> record yourself talking about the films (phone or webcam), choose the video here and press <b>Analyse</b>. The AI writes down what you
        say, drops retakes and long pauses, and when you talk about a film it cuts to that film’s slide — or to a clip from the trailer file you loaded in
        <b> From a trailer</b> — with you in the corner. Captions and a hook are added. You can change every choice before making the Reel.
      </div>

      <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/50 p-2.5">
        <div className="flex flex-wrap items-center gap-2 text-slate-200">
          <span className="font-semibold">What the edit may add</span>
          <span className="text-[11px] text-slate-500">— untick anything you don’t want. The AI is told to leave it out, and the Reel won’t have it.</span>
          <button onClick={() => setWant(WANT_ALL)} className="text-[11px] text-indigo-300 hover:underline">All</button>
          <button onClick={() => { setWant({ captions: false, hook: false, reactions: false, sounds: false, gifs: false, clips: false, cutaways: false }); setSegs(sg => sg.map(x => ({ ...x, broll: 'none' }))); }}
            className="text-[11px] text-indigo-300 hover:underline">None (just cut my pauses & retakes)</button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {WANTS.map(w => (
            <label key={w.id} title={w.tip} className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] ${want[w.id] ? 'border-violet-700 bg-violet-950/40 text-slate-100' : 'border-slate-800 text-slate-500 line-through'}`}>
              <input type="checkbox" checked={want[w.id]} onChange={e => {
                const on = e.target.checked;
                setWant({ [w.id]: on });
                // turned off after the analysis → it goes from this edit straight away
                if (!on && w.id === 'cutaways') setSegs(sg => sg.map(x => ({ ...x, broll: 'none' })));
                if (on && w.id !== 'captions' && w.id !== 'hook' && w.id !== 'cutaways') setFunOn(true);
              }} /> {w.label}
            </label>
          ))}
        </div>
        {an && <p className="text-[11px] text-slate-500">Turned something back on after the analysis? Press <b>Analyse again</b> so the AI makes it.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex cursor-pointer items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 px-3 py-1.5 font-semibold text-slate-100">
          <Upload className="w-3.5 h-3.5" /> {video ? 'Change video' : 'Choose your video'}
          <input type="file" accept="video/*" className="hidden" onChange={e => { setVideo(e.target.files?.[0] || null); setAn(null); setSegs([]); }} />
        </label>
        <FromPhone disabled={!!busy} onVideo={f => { setVideo(f); setAn(null); setSegs([]); }} />
        {video && <span className="truncate text-slate-400">{video.name} · {(video.size / 1e6).toFixed(0)} MB</span>}
        <label className="flex items-center gap-1.5">Captions in
          <select value={script} onChange={e => setScript(e.target.value as 'latin' | 'native')} className={sel}>
            <option value="latin">English letters (Tanglish)</option>
            <option value="native">Each language&apos;s own script (தமிழ்)</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5" title="Removes fan / traffic / room noise from your voice — used for the cut and the finished Reel">Clean my voice
          <select value={clean} onChange={e => setClean(e.target.value as typeof clean)} className={sel}>
            <option value="auto">Auto (measures your room)</option>
            <option value="strong">Strong (AI noise removal)</option>
            <option value="light">Light</option>
            <option value="off">Off</option>
          </select>
        </label>
        {want.gifs && <label className="flex items-center gap-1.5" title="Reaction GIFs the app places by itself at your strongest moments — Indian / Tamil reactions first; your own GIFs tagged with a mood are used before GIPHY">GIFs
          <select value={gifCount} onChange={e => setGifCount(Number(e.target.value))} className={sel}>
            <option value={0}>None</option>
            <option value={3}>A few (3)</option>
            <option value={5}>Some (5)</option>
            <option value={10}>Many (10)</option>
          </select>
        </label>}
        {want.clips && <label className="flex items-center gap-1.5" title="Your own meme video clips (Fun library → 🎬 Meme clips), cut in full screen with their sound right after your strongest lines. Each one makes the Reel a few seconds longer.">Meme clips
          <select value={clipCount} onChange={e => setClipCount(Number(e.target.value))} className={sel}>
            <option value={0}>None</option>
            <option value={1}>1</option>
            <option value={2}>2</option>
            <option value={3}>3</option>
            <option value={4}>4</option>
          </select>
        </label>}
        <label className="flex items-center gap-1.5" title="The feeling of the Reel. Auto: decided from the films' genre and what you say. Reactions, sounds and GIFs follow it.">Tone
          <select value={toneChoice} onChange={e => setToneChoice(e.target.value)} className={sel}>
            <option value="">Auto</option>
            {TONES.map(t => <option key={t.id} value={t.id}>{t.label.split(' — ')[0]}</option>)}
          </select>
        </label>
        <button onClick={() => analyse()} disabled={!video || !!busy} className="flex items-center gap-1.5 rounded-md bg-violet-600 hover:bg-violet-700 disabled:opacity-50 px-3 py-1.5 font-semibold text-white">
          {busy && !an ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />} {an ? 'Analyse again' : 'Analyse'}
        </button>
        <button onClick={async () => { autoRun.current = true; setErr(null); analyse(want.cutaways ? await fetchVisuals() : filmTrailers); }} disabled={!video || !!busy}
          title="Analyse and make the Reel in one go — film shots / posters where you talk about each film, captions, hook, reactions. You can still change everything afterwards and make it again."
          className="flex items-center gap-1.5 rounded-md bg-pink-600 hover:bg-pink-700 disabled:opacity-50 px-3 py-1.5 font-semibold text-white">
          <Zap className="w-3.5 h-3.5" /> One-click edit
        </button>
      </div>
      {!films.length && <p className="text-[11px] text-slate-500">This post has no title slides, so there are no slide cutaways — trailer clips and captions still work.</p>}

      {videoUrl && (
        <video ref={player} src={videoUrl} controls playsInline className="max-h-56 rounded-md border border-slate-800 bg-black"
          onTimeUpdate={e => { if (stopAt.current != null && e.currentTarget.currentTime >= stopAt.current) { e.currentTarget.pause(); stopAt.current = null; } }} />
      )}

      {an && (
        <>
          <div className="text-[11px] text-slate-400">
            Heard {an.plan.language} · {an.plan.summary} <span className="text-slate-600">({an.model})</span>
          </div>
          {an.backup === 'speech' && (
            <p className="rounded-md border border-amber-800/60 bg-amber-950/20 px-2 py-1.5 text-[11px] text-amber-200">
              ⚠ Gemini wasn’t available, so the backup AI wrote down your words. Films, captions and retakes were worked out by the app, so check the sentences, and add reactions by hand if there are few. Captions may be in Tamil script.
            </p>
          )}
          {an.backup === 'pauses' && (
            <p className="rounded-md border border-amber-800/60 bg-amber-950/20 px-2 py-1.5 text-[11px] text-amber-200">
              ⚠ No AI was available, so your recording was cut at your pauses: no words, no captions, no automatic reactions. Untick the parts you don’t want, choose the film for each part, and add reactions by hand. Everything else (cuts, layout, pictures, music) works as usual.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-violet-900/60 bg-violet-950/20 px-2 py-1.5 text-[11px] text-slate-200">
            <span className="font-semibold">🎭 Tone of this Reel</span>
            <select value={an.plan.tone || ''} disabled={retoning} className={sel}
              title="Reactions, sounds and GIFs are chosen to fit this tone. Change it and they are picked again."
              onChange={async e => {
                const tone = e.target.value;
                setToneChoice(tone); setRetoning(true); setErr(null);
                try {
                  const r = await apiFetch('/reels/talk/retone', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: an.token, tone }) }, 0);
                  const b = await r.json().catch(() => ({}));
                  if (!r.ok) throw new Error((b as { message?: string }).message === 'SESSION_GONE' ? 'Press Analyse again (the backend restarted).' : (b as { message?: string }).message || `Failed (${r.status})`);
                  const d = b as { fun: FunHint[]; tone: string; toneWhy: string };
                  setAn(a => (a ? { ...a, plan: { ...a.plan, fun: d.fun, tone: d.tone, toneWhy: d.toneWhy } } : a));
                  setFunOn(true);
                  setMoments(aiMoments(d.fun));
                } catch (x) { setErr((x as Error).message === 'Failed to fetch' ? 'Backend not reachable.' : (x as Error).message); } finally { setRetoning(false); }
              }}>
              {!an.plan.tone && <option value="">—</option>}
              {TONES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
            {retoning ? <span className="flex items-center gap-1 text-slate-400"><Loader2 className="w-3 h-3 animate-spin" /> picking reactions that fit…</span>
              : <span className="text-slate-400">{an.plan.toneWhy}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-slate-800 bg-slate-950/50 px-2 py-1.5 text-[11px] text-slate-300">
            {an.noise && clean !== 'off' && (
              <span title="Background noise level in your recording before and after cleaning (lower is quieter)">🔇 Noise: {an.noise.before} dB → <b className="text-emerald-300">{an.noise.after <= -100 ? 'silent' : `${an.noise.after} dB`}</b>{an.noise.before <= -48 ? ' (your recording was already quite clean)' : ''}</span>
            )}
            {(['off', clean === 'off' ? 'strong' : clean] as const).map(level => (
              <button key={level} onClick={async () => {
                hearRef.current?.pause();
                if (hearing === level) { setHearing(null); return; }
                setHearing(level);
                try {
                  const first = an.plan.sentences.find(x => x.keep) || an.plan.sentences[0];
                  const r = await apiFetch('/reels/talk/clean-preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: an.token, clean: level, at: first?.start ?? 0 }) }, 0);
                  if (!r.ok) throw new Error();
                  const a = new Audio(URL.createObjectURL(await r.blob()));
                  hearRef.current = a;
                  a.onended = () => setHearing(null);
                  await a.play();
                } catch { setHearing(null); setErr('Couldn’t play the preview — press Analyse again.'); }
              }} className={`rounded px-2 py-0.5 ${hearing === level ? 'bg-emerald-700 text-white' : 'bg-slate-800 hover:bg-slate-700'}`}>
                {hearing === level ? '■ Stop' : level === 'off' ? '▶ Hear original' : '▶ Hear cleaned'}
              </button>
            ))}
            {an.drops && <span title="Repeated lines, false starts and filler that were unticked automatically">✂️ Retakes found: <b>{an.drops.ai + an.drops.app}</b> ({an.drops.ai} by the AI, {an.drops.app} by the app’s own check)</span>}
            {an.plan.fun && <span>🎞️ GIFs placed: <b>{an.plan.fun.filter(h => h.gif).length}</b></span>}
            {an.plan.fun?.some(h => h.clip) && <span>🎬 Meme clips: <b>{an.plan.fun.filter(h => h.clip).length}</b></span>}
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between font-semibold text-slate-200">
              <span>What you said — tick what stays</span>
              <span className="font-normal text-slate-400">{kept.length}/{an.plan.sentences.length} kept · ≈ {keptSeconds.toFixed(0)} s{tighten ? ' (less after pauses are cut)' : ''}{keptSeconds > 178 ? ' — over 3 min, untick some' : ''}</span>
            </div>
            <div className="max-h-[22rem] space-y-1 overflow-y-auto pr-1">
              {an.plan.sentences.map((s, i) => {
                const ui = segs[i];
                if (!ui) return null;
                const f = s.film ? films[s.film - 1] : undefined;
                return (
                  <div key={i} className={`rounded-md border p-2 ${ui.keep ? 'border-slate-700 bg-slate-950/60' : 'border-slate-800 bg-slate-950/20 opacity-60'}`}>
                    <div className="flex items-start gap-2">
                      <input type="checkbox" checked={ui.keep} onChange={e => setSeg(i, { keep: e.target.checked })} className="mt-0.5" />
                      <button onClick={() => playPart(s.start, s.end)} title="Play this part" className="mt-0.5 text-slate-400 hover:text-white"><Play className="w-3.5 h-3.5" /></button>
                      {ui.keep && <button onClick={() => { setFunOn(true); addMoment(Math.max(s.start, s.end - 0.4)); }} title="Add a funny moment (sticker + sound) at the end of this sentence" className="mt-0.5 text-slate-400 hover:text-pink-300"><Smile className="w-3.5 h-3.5" /></button>}
                      <div className="min-w-0 flex-1">
                        <div className="text-slate-200">{s.text}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10px] text-slate-500">
                          <span title="Trim: move where this sentence starts / ends">
                            <input type="number" step={0.1} value={Math.round((s.start + ui.dStart) * 10) / 10} onChange={e => setSeg(i, { dStart: Math.round((Number(e.target.value) - s.start) * 100) / 100 })} className="w-14 rounded bg-slate-900 px-1 text-slate-300" />
                            –<input type="number" step={0.1} value={Math.round((s.end + ui.dEnd) * 10) / 10} onChange={e => setSeg(i, { dEnd: Math.round((Number(e.target.value) - s.end) * 100) / 100 })} className="w-14 rounded bg-slate-900 px-1 text-slate-300" /> s
                            {(ui.dStart !== 0 || ui.dEnd !== 0) && <button onClick={() => setSeg(i, { dStart: 0, dEnd: 0 })} className="ml-1 text-indigo-300 hover:underline">reset</button>}
                          </span>
                          {s.why !== 'ok' && <span className="rounded bg-amber-900/40 px-1 text-amber-200">AI: {s.why}</span>}
                          {f && <span className="rounded bg-sky-900/40 px-1 text-sky-200">🎬 {f.label}</span>}
                        </div>
                      </div>
                      {ui.keep && (
                        <div className="flex shrink-0 flex-col gap-1">
                          <select value={ui.broll} onChange={e => setSeg(i, { broll: e.target.value as Broll })} className={sel} title="What's on screen while you say this">
                            <option value="none">You, full screen</option>
                            {films.length > 0 && <option value="slide">Slide + you in corner</option>}
                            <option value="trailer" disabled={!trailer && !Object.keys(filmTrailers).length}>Trailer clip + you{trailer || Object.keys(filmTrailers).length ? '' : ' (add a trailer first)'}</option>
                          </select>
                          {ui.broll !== 'none' && (
                            <select value={ui.layout} onChange={e => setSeg(i, { layout: e.target.value as SegUI['layout'] })} className={sel} title="How this cutaway looks">
                              <option value="">Look: Reel default</option>
                              <option value="split">Split (film + you)</option>
                              <option value="pip">You in the corner</option>
                              <option value="full">Film full screen</option>
                            </select>
                          )}
                          {ui.broll === 'slide' && (
                            <select value={ui.slide} onChange={e => setSeg(i, { slide: Number(e.target.value) })} className={sel}>
                              {slideLabels.map((l, k) => <option key={k} value={k}>Slide {k + 1}{l ? ` · ${l}` : ''}</option>)}
                            </select>
                          )}
                          {ui.broll === 'trailer' && Object.keys(filmTrailers).length > 0 && (
                            <select value={ui.trailerId} onChange={e => { const id = e.target.value; const t = Object.values(filmTrailers).find(x => x.id === id); setSeg(i, { trailerId: id, trailerAt: t?.clips[0]?.start ?? 0 }); }} className={sel} title="Which trailer">
                              {trailer && <option value="">Trailer file ({trailer.name})</option>}
                              {!trailer && !ui.trailerId && <option value="">Choose a trailer</option>}
                              {Object.entries(filmTrailers).map(([label, t]) => <option key={t.id} value={t.id}>{label}</option>)}
                            </select>
                          )}
                          {ui.broll === 'trailer' && (
                            <label className="flex items-center gap-1 text-[10px] text-slate-400">from
                              <input type="number" min={0} step={0.5} value={ui.trailerAt} onChange={e => setSeg(i, { trailerAt: Math.max(0, Number(e.target.value) || 0) })} className={`${sel} w-16`} /> s
                            </label>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={hookOn} onChange={e => setHookOn(e.target.checked)} /> Hook</label>
            {hookOn && <input value={hook} onChange={e => setHook(e.target.value)} maxLength={70} className={`${sel} w-64`} placeholder="On-screen hook (first 3 s)" />}
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={capsOn} onChange={e => setCapsOn(e.target.checked)} /> Captions</label>
            {capsOn && <select value={capStyle} onChange={e => setCapStyle(e.target.value as CapStyle)} className={sel}>{CAP_STYLES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select>}
            {capsOn && <button onClick={() => setShowCaps(v => !v)} className="text-indigo-300 hover:underline">{showCaps ? 'Hide' : 'Edit'} caption text ({usedCaps.length})</button>}
          </div>
          {capsOn && showCaps && (
            <div className="grid max-h-56 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
              {caps.map((c, i) => (
                <label key={i} className="flex items-center gap-1.5 text-[11px]">
                  <span className="w-12 shrink-0 text-slate-500">{fmt(c.start)}</span>
                  <input value={c.text} onChange={e => setCaps(cs => cs.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} maxLength={60} className={`${sel} flex-1`} />
                </label>
              ))}
            </div>
          )}
          <div className="space-y-2 rounded-lg border border-pink-900/50 bg-pink-950/10 p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 font-semibold text-slate-200"><input type="checkbox" checked={funOn} onChange={e => setFunOn(e.target.checked)} /> 😂 Funny moments ({moments.length})</label>
              <span className="text-[10px] text-slate-500">animated emoji + sound effect + reaction word, popped in where you joke / react</span>
              <div className="ml-auto flex flex-wrap gap-1.5">
                <select value={funLevel} onChange={e => { const l = e.target.value as typeof funLevel; setFunLevel(l); setFunOn(true); setMoments(aiMoments(an.plan.fun, l)); }} className={sel}
                  title="How many of the AI's reaction moments to use">
                  <option value="lots">Lots ({an.plan.fun?.length || 0})</option>
                  <option value="normal">Normal ({an.plan.fun?.filter(h => (h.strength ?? 2) >= 2).length || 0})</option>
                  <option value="few">Few — big moments only ({an.plan.fun?.filter(h => (h.strength ?? 2) >= 3).length || 0})</option>
                </select>
                <button onClick={() => { setFunOn(true); setMoments(aiMoments(an.plan.fun)); }} disabled={!an.plan.fun?.length}
                  title={an.plan.fun?.length ? 'Put back the moments the AI picked' : 'The AI found no funny moments in this video'}
                  className="flex items-center gap-1 rounded bg-violet-700 px-2 py-1 font-semibold text-white hover:bg-violet-600 disabled:opacity-40"><Sparkles className="w-3 h-3" /> AI picks ({an.plan.fun?.length || 0})</button>
                <button onClick={() => { setFunOn(true); addMoment(player.current?.currentTime || 0); }} title="Add at the point the video above is paused"
                  className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 hover:bg-slate-700"><Plus className="w-3 h-3" /> At video time</button>
                <button onClick={() => setPicker({ kind: 'sticker', key: null })} className="rounded bg-emerald-700 px-2 py-1 font-semibold text-white hover:bg-emerald-600" title="All stickers and sounds · upload your own sounds / GIFs · search GIPHY">Library · upload my own · GIFs</button>
              </div>
            </div>
            <FunLibraryStatus cat={cat} onChanged={reloadFun} />
            {funOn && moments.length > 0 && (
              <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
                {moments.map(m => (
                  <div key={m.key} className="flex flex-wrap items-center gap-1.5 rounded-md border border-slate-800 bg-slate-950/60 p-1.5">
                    <button onClick={() => playPart(Math.max(0, m.at - 2), m.at + 1)} title="Play around this moment" className="text-slate-400 hover:text-white"><Play className="w-3.5 h-3.5" /></button>
                    <input type="number" step={0.1} min={0} value={m.at} onChange={e => setMoment(m.key, { at: Math.max(0, Number(e.target.value) || 0) })} className={`${sel} w-16`} title="Seconds into your recording" />
                    <select value={m.mood} onChange={e => { const mood = e.target.value as Mood; const p = pickForMood(cat, mood, m.key); setMoment(m.key, { mood, sticker: p.sticker, sound: p.sound, text: p.text }); }} className={sel}>
                      {MOODS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
                    </select>
                    <button onClick={() => setPicker({ kind: 'sticker', key: m.key })} title={m.sticker ? `Sticker: ${itemName(m.sticker)} — click to change` : 'Choose a sticker'}
                      className="flex h-8 w-8 items-center justify-center rounded border border-slate-700 bg-slate-900 hover:border-pink-500">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {m.sticker ? <img src={funFileUrl(m.sticker, true)} alt="" className="h-7 w-7 object-contain" /> : <span className="text-[10px] text-slate-500">none</span>}
                    </button>
                    {m.sticker && <button onClick={() => setMoment(m.key, { sticker: null })} title="No sticker" className="text-slate-600 hover:text-white">×</button>}
                    <button onClick={() => setPicker({ kind: 'sticker', key: m.key })} title={m.gif ? `${isClip(m.gif) ? '🎬 Meme clip (cut in after this line, with its sound)' : 'GIF'}: ${itemName(m.gif)} — click to change` : 'Add a reaction GIF or one of your meme clips'}
                      className={`flex h-8 items-center justify-center rounded border px-1 hover:border-pink-500 ${m.gif ? 'border-pink-700 bg-slate-900' : 'border-slate-700 bg-slate-900'}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {m.gif ? <img src={funFileUrl(m.gif, true)} alt="" className={`h-7 w-10 rounded object-cover ${isClip(m.gif) ? 'ring-2 ring-sky-500' : ''}`} /> : <span className="text-[10px] text-slate-500">+ GIF / clip</span>}
                    </button>
                    {m.gif && isClip(m.gif) && <span className="text-[10px] text-sky-300" title="Cut in full screen after this line, with its own sound">🎬 clip</span>}
                    {m.gif && !isClip(m.gif) && (
                      <select value={m.gifMode} onChange={e => setMoment(m.key, { gifMode: e.target.value as Moment['gifMode'] })} className={sel} title="Where the GIF goes — never floating over you">
                        <option value="auto">GIF: film half / full</option>
                        <option value="full">GIF: full screen</option>
                      </select>
                    )}
                    {m.gif && <button onClick={() => setMoment(m.key, { gif: null })} title="No GIF" className="text-slate-600 hover:text-white">×</button>}
                    <button onClick={() => setPicker({ kind: 'sound', key: m.key })} className="max-w-36 truncate rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] hover:border-pink-500" title="Change the sound">
                      🔊 {m.sound ? itemName(m.sound) : 'no sound'}
                    </button>
                    {m.sound && <button onClick={() => preview(m.sound!)} title="Listen" className="text-slate-400 hover:text-white"><Play className="w-3 h-3" /></button>}
                    {m.sound && <button onClick={() => setMoment(m.key, { sound: null })} title="No sound" className="text-slate-600 hover:text-white">×</button>}
                    <label className="flex items-center gap-1"><input type="checkbox" checked={m.showText} onChange={e => setMoment(m.key, { showText: e.target.checked })} />
                      <input value={m.text} onChange={e => setMoment(m.key, { text: e.target.value })} maxLength={24} className={`${sel} w-28`} placeholder="Reaction word" />
                    </label>
                    <select value={m.place} onChange={e => setMoment(m.key, { place: e.target.value as Place })} className={sel} title="Left / Right: the app keeps it off your face (top corner, reaction word at chest height). The others are fixed spots.">
                      {PLACES.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                    </select>
                    <select value={m.dur} onChange={e => setMoment(m.key, { dur: Number(e.target.value) })} className={sel} title="How long it stays">
                      {[1, 1.5, 1.8, 2.5, 3.5].map(d => <option key={d} value={d}>{d} s</option>)}
                    </select>
                    {m.why && <span className="truncate text-[10px] text-slate-500" title={m.why}>AI: {m.why}</span>}
                    <button onClick={() => setMoments(ms => ms.filter(x => x.key !== m.key))} className="ml-auto text-slate-500 hover:text-white" title="Remove"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                ))}
              </div>
            )}
            {funOn && !moments.length && <p className="text-[11px] text-slate-500">No moments yet — press 😊 on a sentence, “At video time”, or let the AI pick (it adds them when you joke, exaggerate or react).</p>}
            {funOn && moments.some(m => m.sound) && (
              <label className="flex items-center gap-1.5 text-[11px]">Sound effects quiet <input type="range" min={0.2} max={1.5} step={0.05} value={fxVolume} onChange={e => setFxVolume(Number(e.target.value))} /> loud</label>
            )}
          </div>

          <div className="space-y-2 rounded-lg border border-sky-900/50 bg-sky-950/10 p-2.5">
            <div className="font-semibold text-slate-200">🎬 Look when a film is on screen</div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <label className="flex items-center gap-1.5">Layout
                <select value={layout} onChange={e => setLayout(e.target.value as Layout)} className={sel}>
                  <option value="split">Reviewer split — film + you</option>
                  <option value="pip">You in the corner</option>
                  <option value="full">Film full screen (your voice continues)</option>
                </select>
              </label>
              {layout === 'split' && (
                <>
                  <label className="flex items-center gap-1.5">Film
                    <select value={filmOnTop ? 'top' : 'bottom'} onChange={e => setFilmOnTop(e.target.value === 'top')} className={sel}>
                      <option value="top">on top, you below</option>
                      <option value="bottom">below, you on top</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5">Size
                    <select value={ratio} onChange={e => setRatio(Number(e.target.value))} className={sel}>
                      <option value={0.5}>Half / half</option>
                      <option value={0.56}>Film bigger</option>
                      <option value={0.44}>You bigger</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5" title="Where your face is in your video — keeps it in frame in your half">Your face is
                    <select value={face} onChange={e => setFace(Number(e.target.value))} className={sel}>
                      <option value={0.15}>near the top</option>
                      <option value={0.35}>upper middle</option>
                      <option value={0.5}>in the middle</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={labelsOn} onChange={e => setLabelsOn(e.target.checked)} /> Film title on the divider</label>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <label className="flex items-center gap-1.5">Captions at
                <select value={capPos} onChange={e => setCapPos(e.target.value as typeof capPos)} className={sel}>
                  <option value="auto">Auto — own band between the film and you (covers neither)</option>
                  <option value="bottom">Lower third</option>
                  <option value="low">Very low (under your chin)</option>
                  <option value="middle">middle</option>
                  <option value="top">top</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5" title="A thin bar along the bottom showing how much of the Reel is left — keeps people watching"><input type="checkbox" checked={progressOn} onChange={e => setProgressOn(e.target.checked)} /> Progress bar</label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-1.5">Cuts
              <select value={transition} onChange={e => setTransition(e.target.value)} className={sel}>{TRANSITIONS.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
            </label>
            <label className="flex items-center gap-1.5" title="Pauses longer than half a second inside a sentence are cut out"><input type="checkbox" checked={tighten} onChange={e => setTighten(e.target.checked)} /> Cut long pauses</label>
            <label className="flex items-center gap-1.5" title="Flip left-right (webcam selfie look)"><input type="checkbox" checked={mirror} onChange={e => setMirror(e.target.checked)} /> Mirror</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={endSlide} onChange={e => setEndSlide(e.target.checked)} /> End with the post&apos;s last slide</label>
            <label className="flex items-center gap-1.5">Music
              <select value={trackId} onChange={e => setTrackId(e.target.value)} className={sel}>
                <option value="">None (your voice only)</option>
                {tracks.map(t => <option key={t.id} value={t.id}>{t.title} · {t.mood}</option>)}
              </select>
            </label>
            {trackId && <label className="flex items-center gap-1.5">quiet <input type="range" min={0.03} max={0.3} step={0.01} value={musicVolume} onChange={e => setMusicVolume(Number(e.target.value))} /> loud</label>}
          </div>
          <button onClick={make} disabled={!!busy || !kept.length || keptSeconds > 120}
            className="flex items-center gap-2 rounded-lg bg-pink-600 hover:bg-pink-700 disabled:opacity-50 px-4 py-2 text-sm font-semibold text-white">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />} Make smart-edit Reel
          </button>
        </>
      )}
      {busy && <p className="text-slate-400">{busy}</p>}
      {err && <p className="text-amber-400">{err}</p>}
      {picker && (
        <FunLibrary cat={cat} kind={picker.kind} onClose={() => setPicker(null)} onChanged={reloadFun}
          onPick={it => {
            const key = picker.key;
            if (key != null) setMoment(key, it.kind === 'sound' ? { sound: it.id } : it.kind === 'clip' ? { gif: it.id, sticker: null, sound: null, showText: false } : it.id.startsWith('e-') ? { sticker: it.id, gif: null } : { gif: it.id, sticker: null });
            else {
              // from "Browse library": new moment at the video's current time with just this item
              const at = Math.round((player.current?.currentTime || 0) * 10) / 10;
              setFunOn(true);
              setMoments(ms => [...ms, { ...momentFor(at, 'laugh', ms.length), sticker: it.kind === 'sticker' && it.id.startsWith('e-') ? it.id : null, gif: it.kind === 'clip' || (it.kind === 'sticker' && !it.id.startsWith('e-')) ? it.id : null, sound: it.kind === 'sound' ? it.id : null, showText: false }].sort((a, b) => a.at - b.at));
            }
            setPicker(null);
          }} />
      )}

      {/* off-screen: caption strips and the hook, drawn by the browser (any script, emoji) and burnt into the video */}
      <div style={{ position: 'fixed', left: -20000, top: 0, pointerEvents: 'none' }} aria-hidden>
        {caps.map((c, i) => (
          <div key={i} ref={el => { capRefs.current[i] = el; }} style={{ width: 1080, height: CAP_H, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 70px' }}>
            <span style={{ fontSize: c.text.length > 28 ? 56 : 68, fontWeight: 900, lineHeight: 1.12, textAlign: 'center', fontFamily: 'var(--font-geist-sans), "Segoe UI", "Nirmala UI", sans-serif', ...capStyleCss() }}>{c.text}</span>
          </div>
        ))}
        {moments.map((m, i) => (
          <div key={m.key} ref={el => { popRefs.current.set(m.key, el); }} style={{ width: POP_W, height: POP_H, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{
              display: 'inline-block', transform: `rotate(${i % 2 ? 4 : -4}deg)`, background: i % 3 === 2 ? accent : '#fff', color: '#000',
              border: '8px solid #000', borderRadius: 28, padding: '12px 36px', boxShadow: '10px 10px 0 #000',
              fontSize: m.text.length > 14 ? 74 : 96, fontWeight: 900, lineHeight: 1.05, textTransform: 'uppercase', whiteSpace: 'nowrap',
              fontFamily: 'var(--font-geist-sans), "Segoe UI", "Nirmala UI", sans-serif',
            }}>{m.text}</span>
          </div>
        ))}
        {films.map((f, i) => (
          <div key={f.label} ref={el => { labelRefs.current[i] = el; }} style={{ width: 1080, height: 110, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ background: accent, color: '#000', fontWeight: 900, fontSize: f.label.length > 26 ? 40 : 52, padding: '10px 34px', borderRadius: 999, maxWidth: 980, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', boxShadow: '0 6px 24px rgba(0,0,0,0.5)', textTransform: 'uppercase', fontFamily: 'var(--font-geist-sans), "Segoe UI", "Nirmala UI", sans-serif' }}>
              🎬 {f.label}
            </span>
          </div>
        ))}
        <div ref={hookRef} style={{ width: 1080, height: 1920, position: 'relative' }}>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 0, padding: '150px 70px 110px', textAlign: 'center', background: 'linear-gradient(180deg, rgba(0,0,0,0.8) 0%, rgba(0,0,0,0.45) 70%, rgba(0,0,0,0) 100%)', color: '#fff', fontFamily: 'var(--font-geist-sans), "Segoe UI", "Nirmala UI", sans-serif' }}>
            {handle && <div style={{ display: 'inline-block', background: accent, color: '#000', fontWeight: 900, fontSize: 32, padding: '8px 22px', borderRadius: 10 }}>{handle}</div>}
            <div style={{ fontSize: hook.length > 30 ? 72 : 92, fontWeight: 900, lineHeight: 1.04, marginTop: 24, textTransform: 'uppercase', textShadow: '0 4px 18px rgba(0,0,0,0.7)' }}>{hook}</div>
          </div>
        </div>
      </div>
    </section>
  );
}
