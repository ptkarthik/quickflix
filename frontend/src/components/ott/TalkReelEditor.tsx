'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toPng } from '@/lib/snapshot';
import { Hand, Loader2, Play, Plus, Scissors, Smile, Sparkles, Trash2, Type, Upload, Wand2, Zap } from 'lucide-react';
import { createPortal } from 'react-dom';
import { API_BASE, apiFetch } from '@/lib/api';
import { PreviewMoment, PreviewPiece, TalkPreview } from './TalkPreview';
import { TLClip, TLItem, TalkTimeline } from './TalkTimeline';
import { OnText, TEXT_H, TEXT_POS, TEXT_STYLES, TEXT_W, TextChip, TextPos, TextSize, TextStyleId } from './talkText';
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
/** The Colour panel (same values the export uses). */
interface Grade { brightness: number; contrast: number; saturation: number; gamma: number; warmth: number; sharpen: number; vignette: boolean; denoise: boolean }
const GRADE0: Grade = { brightness: 0, contrast: 1, saturation: 1, gamma: 1, warmth: 0, sharpen: 0, vignette: false, denoise: false };
const FILTERS: Array<{ id: string; label: string; g: Partial<Grade> }> = [
  { id: 'none', label: 'Original', g: {} },
  { id: 'bright', label: '☀️ Bright & clear', g: { brightness: 0.06, contrast: 1.08, saturation: 1.08, sharpen: 0.5 } },
  { id: 'warm', label: '🌅 Warm', g: { warmth: 0.5, saturation: 1.08, contrast: 1.04 } },
  { id: 'cool', label: '❄️ Cool', g: { warmth: -0.5, contrast: 1.05 } },
  { id: 'cinematic', label: '🎬 Cinematic', g: { contrast: 1.16, saturation: 0.88, warmth: 0.18, gamma: 0.94, vignette: true } },
  { id: 'vivid', label: '🌈 Vivid', g: { saturation: 1.35, contrast: 1.1 } },
  { id: 'moody', label: '🌑 Moody', g: { brightness: -0.05, contrast: 1.2, saturation: 0.75, warmth: -0.15, vignette: true } },
  { id: 'vintage', label: '📼 Vintage', g: { contrast: 0.88, saturation: 0.72, warmth: 0.45, gamma: 1.08 } },
  { id: 'bw', label: '⚫ Black & white', g: { saturation: 0, contrast: 1.18 } },
];
/** the export's colour as a CSS filter, for the live preview (a close match) */
const gradeCss = (g: Grade) => {
  const f = [`brightness(${(1 + g.brightness * 1.4 + (g.gamma - 1) * 0.35).toFixed(3)})`, `contrast(${g.contrast.toFixed(3)})`, `saturate(${g.saturation.toFixed(3)})`];
  if (g.warmth > 0) f.push(`sepia(${(g.warmth * 0.32).toFixed(3)})`);
  if (g.warmth < 0) f.push(`hue-rotate(${(g.warmth * -14).toFixed(1)}deg)`, `saturate(${(1 + g.warmth * 0.1).toFixed(3)})`);
  return f.join(' ');
};
const isNeutral = (g: Grade) => JSON.stringify(g) === JSON.stringify(GRADE0);
let textKey = 1;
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
export function TalkReelEditor({ renderImages, slideLabels, trailer, trailerClips, filmTrailers: filmTrailersProp = {}, onFilmTrailers, tracks, accent = '#FACC15', handle, onResult, previewSlot, timelineSlot }: {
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
  /** where the live preview of the edit is drawn (the Reel maker's preview column) */
  previewSlot?: HTMLElement | null;
  /** the dock at the bottom of the Reel window: the timeline is always there */
  timelineSlot?: HTMLElement | null;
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
  // ── the editor: timeline, texts, colour, export quality ──
  const [texts, setTexts] = useState<OnText[]>([]);
  const textRefs = useRef<Map<number, HTMLDivElement | null>>(new Map());
  const [grade, setGrade] = useState<Grade>(GRADE0);
  const [gradeFilms, setGradeFilms] = useState(false);
  const [quality, setQuality] = useState<'high' | 'max'>('high');
  const [selected, setSelected] = useState<string | null>(null);
  /** the preview's position (recording time) and jumps asked by the timeline */
  const [playhead, setPlayhead] = useState(0);
  const [seek, setSeek] = useState<{ t: number; n: number } | undefined>(undefined);
  const seekTo = (t: number) => { setPlayhead(t); setSeek(x => ({ t, n: (x?.n || 0) + 1 })); };
  const [manual, setManual] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [texting, setTexting] = useState(false);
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

  /** default cutaways: when you talk about a film (not in your opening line), show its trailer / pictures / slide */
  const autoSegs = (a: Analysis, visuals: FilmTrailers, cutaways = want.cutaways): SegUI[] => {
    let firstKept = true;
    let clipNo = 0;
    const perFilm: Record<string, number> = {};
    return a.plan.sentences.map(s => {
      const f = s.film ? films[s.film - 1] : undefined;
      const ft = f ? visuals[f.label] : undefined;
      const ui: SegUI = { keep: s.keep, broll: 'none', slide: f?.slide ?? 0, trailerAt: trailerClips[clipNo % Math.max(1, trailerClips.length)]?.start ?? 0, trailerId: '', layout: '', dStart: 0, dEnd: 0 };
      if (s.keep && !firstKept && f && cutaways) {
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
  };

  const analyse = async (visuals: FilmTrailers = filmTrailers, byHand = false) => {
    if (!video) return;
    setErr(null); setAn(null); setManual(byHand); setTexts([]); setSelected(null);
    setBusy(`Uploading ${(video.size / 1e6).toFixed(0)} MB…`);
    try {
      const fd = new FormData();
      fd.append('video', video, video.name);
      const { cutaways: _c, ...aiWant } = want; void _c;
      fd.append('options', JSON.stringify({ films: films.map(f => f.label), script, clean, gifs: want.gifs ? gifCount : 0, clips: want.clips ? clipCount : 0, tone: toneChoice || undefined, want: aiWant, manual: byHand || undefined }));
      const res = await uploadWithProgress('/reels/talk/analyze', fd, (f, l, t) => setBusy(f >= 1 ? (byHand ? 'Cleaning your voice and finding your pauses…' : 'Cleaning your voice, listening and picking GIFs… (≈ 30–120 s)') : uploadLabel(f, l, t)));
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
      const next = autoSegs(a, visuals, want.cutaways && !byHand);
      setSegs(next);
      // films whose visuals are pictures (not a trailer): the AI gives every sentence its own pictures that fit what you say
      if (want.cutaways && !byHand) await matchPictures(a, next, visuals);
    } catch (e) {
      autoRun.current = false;
      setErr((e as Error).message === 'Failed to fetch' ? 'The app isn’t running. Open start.bat, wait until it says it’s running, then try again.' : (e as Error).message);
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

  // ── live preview of the edit (drawn in the Reel maker's preview column) ──
  const trailerUrl = useMemo(() => (trailer ? URL.createObjectURL(trailer) : null), [trailer]);
  useEffect(() => () => { if (trailerUrl) URL.revokeObjectURL(trailerUrl); }, [trailerUrl]);
  /** the post's slides as pictures, for slide cutaways and the end slide in the preview */
  const [slideUrls, setSlideUrls] = useState<string[]>([]);
  const needSlidePics = !!an && (endSlide || segs.some(x => x.keep && x.broll === 'slide'));
  const drawSlidePics = async () => {
    try {
      const blobs = await renderImages();
      setSlideUrls(old => { old.forEach(u => URL.revokeObjectURL(u)); return blobs.map(b => URL.createObjectURL(b)); });
    } catch { /* the preview shows the film's name instead */ }
  };
  useEffect(() => {
    if (!needSlidePics || slideUrls.length) return;
    const t = setTimeout(() => { void drawSlidePics(); }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when slides are first needed
  }, [needSlidePics]);
  const previewPieces: PreviewPiece[] = kept.map(x => {
    const byId = x.ui.trailerId ? [...Object.entries(filmTrailersProp), ...Object.entries(autoVisuals)].find(([, t]) => t.id === x.ui.trailerId) : undefined;
    const tUrl = x.ui.broll === 'trailer' ? (byId ? `${API_BASE}/reels/film-trailers/${x.ui.trailerId}/file` : trailerUrl || undefined) : undefined;
    const filmName = byId?.[0] || (x.ui.broll === 'slide' ? films.find(f => f.slide === x.ui.slide)?.label : x.s.film ? films[x.s.film - 1]?.label : undefined);
    const broll: PreviewPiece['broll'] = x.ui.broll === 'trailer' && !tUrl ? 'none' : x.ui.broll;
    return { start: x.s.start, end: x.s.end, broll, slideUrl: slideUrls[x.ui.slide], trailerUrl: tUrl, trailerAt: x.ui.trailerAt, layout: x.ui.layout || layout, label: labelsOn ? filmName : undefined };
  });
  const previewMoments: PreviewMoment[] = funOn && wantsFun(want)
    ? moments.map(m => fitWant(m)).filter((m): m is Moment => !!m).map(m => ({
      at: m.at, dur: Math.max(m.dur, m.gif ? 1.8 : 0), text: m.text, showText: m.showText, sound: !!m.sound, clip: isClip(m.gif),
      stickerUrl: m.sticker ? funFileUrl(m.sticker, true) : undefined, gifUrl: m.gif && !isClip(m.gif) ? funFileUrl(m.gif, true) : undefined,
    }))
    : [];

  // ── timeline ──
  const tlClips: TLClip[] = an ? an.plan.sentences.map((s, i) => ({ s, ui: segs[i], i })).filter(x => x.ui?.keep).map(x => ({
    i: x.i, start: Math.max(0, x.s.start + x.ui.dStart), end: Math.min(an.duration, x.s.end + x.ui.dEnd), text: x.s.text, broll: x.ui.broll,
    film: x.ui.broll === 'slide' ? films.find(f => f.slide === x.ui.slide)?.label : x.s.film ? films[x.s.film - 1]?.label : undefined,
  })).filter(c => c.end > c.start + 0.2) : [];
  const firstStart = tlClips[0]?.start ?? 0;
  const tlItems: TLItem[] = [
    ...(hookOn && hook.trim() ? [{ id: 'hook', row: 'caption' as const, start: firstStart, end: firstStart + 3, label: `🪝 ${hook}`, tone: 'bg-fuchsia-700 text-white', locked: true }] : []),
    ...(capsOn ? caps.map((c, i) => ({ id: `cap${i}`, row: 'caption' as const, start: c.start, end: c.end, label: c.text, tone: 'bg-slate-600 text-white' })) : []),
    ...texts.map(x => ({ id: `t${x.key}`, row: 'text' as const, start: x.at, end: x.at + x.dur, label: `🔤 ${x.text}`, tone: 'bg-amber-600 text-black' })),
    ...(funOn ? moments.map(m => ({
      id: `m${m.key}`, row: 'fx' as const, start: m.at, end: m.at + m.dur,
      label: `${isClip(m.gif) ? '📼' : m.gif ? '🎞' : m.sticker ? '😀' : ''}${m.sound ? '🔊' : ''} ${m.showText && !m.gif ? m.text : ''}`.trim() || '·',
      tone: m.gif ? 'bg-pink-700 text-white' : 'bg-rose-600 text-white',
    })) : []),
  ];
  const onTlMove = (id: string, start: number, end: number) => {
    const r = (n: number) => Math.round(n * 100) / 100;
    if (id.startsWith('cap')) { const i = Number(id.slice(3)); setCaps(cs => cs.map((c, j) => (j === i ? { ...c, start: r(start), end: r(end) } : c))); }
    else if (id.startsWith('t')) { const k = Number(id.slice(1)); setTexts(ts => ts.map(x => (x.key === k ? { ...x, at: r(start), dur: r(Math.max(0.5, end - start)) } : x))); }
    else if (id.startsWith('m')) setMoment(Number(id.slice(1)), { at: r(start), dur: r(Math.max(0.6, end - start)) });
  };
  const onTlTrim = (i: number, start: number, end: number) => {
    const s0 = an?.plan.sentences[i];
    if (!s0) return;
    setSeg(i, { dStart: Math.round((start - s0.start) * 100) / 100, dEnd: Math.round((end - s0.end) * 100) / 100 });
  };
  /** the playhead, moved into a kept part when it sits in a cut one (so what you add is in the Reel) */
  const atPlayhead = () => {
    if (tlClips.some(c => playhead >= c.start && playhead < c.end)) return playhead;
    return (tlClips.find(c => c.start > playhead) || tlClips[tlClips.length - 1])?.start ?? playhead;
  };
  /** the clip under the playhead (or the selected one) */
  const clipAt = () => (selected?.startsWith('c') ? tlClips.find(c => `c${c.i}` === selected) : undefined) || tlClips.find(c => playhead >= c.start && playhead < c.end);
  /** ✂ split your clip at the playhead into two (each can have its own film picture / be removed) */
  const splitAtPlayhead = () => {
    const c = clipAt();
    if (!an || !c) return;
    const at = Math.round(playhead * 100) / 100;
    if (at < c.start + 0.3 || at > c.end - 0.3) { setErr('Move the playhead inside a clip (not at its edge) to split it.'); return; }
    const s0 = an.plan.sentences[c.i];
    const words = s0.text.split(/\s+/);
    const cutW = Math.max(1, Math.min(words.length - 1, Math.round(words.length * ((at - c.start) / (c.end - c.start)))));
    const a1 = { ...s0, end: at, text: words.slice(0, cutW).join(' ') || s0.text };
    const a2 = { ...s0, start: at, text: words.slice(cutW).join(' ') || s0.text };
    setAn({ ...an, plan: { ...an.plan, sentences: [...an.plan.sentences.slice(0, c.i), a1, a2, ...an.plan.sentences.slice(c.i + 1)] } });
    setSegs(sg => { const u = sg[c.i]; return [...sg.slice(0, c.i), { ...u, dEnd: 0 }, { ...u, dStart: 0 }, ...sg.slice(c.i + 1)]; });
    setSelected(null); setErr(null);
  };
  const deleteSelected = () => {
    const id = selected;
    if (!id) return;
    if (id.startsWith('cap')) { const i = Number(id.slice(3)); setCaps(cs => cs.map((c, j) => (j === i ? { ...c, text: '' } : c))); }
    else if (id.startsWith('t')) { const k = Number(id.slice(1)); setTexts(ts => ts.filter(x => x.key !== k)); }
    else if (id.startsWith('m')) { const k = Number(id.slice(1)); setMoments(ms => ms.filter(m => m.key !== k)); }
    else if (id.startsWith('c')) setSeg(Number(id.slice(1)), { keep: false });
    else if (id === 'hook') setHookOn(false);
    setSelected(null);
  };
  const addText = (text = 'Your text', at = atPlayhead()) => {
    const key = textKey++;
    const t: OnText = { key, at: Math.round(at * 10) / 10, dur: 2.2, text, style: 'pill', pos: 'top', size: 'm' };
    setTexts(ts => [...ts, t].sort((a, b) => a.at - b.at));
    setSelected(`t${key}`);
  };
  /** ✨ texts from what you say (AI; without it, the film's name where you first talk about it) */
  const autoTexts = async () => {
    if (!an) return;
    setTexting(true); setErr(null);
    try {
      const r = await apiFetch('/reels/talk/texts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sentences: kept.map(x => ({ ...x.s })), films: films.map(f => f.label), script }) }, 0);
      const b = (await r.json().catch(() => ({}))) as { texts?: Array<{ at: number; dur: number; text: string }> };
      if (!r.ok) throw new Error(`Failed (${r.status})`);
      const got = (b.texts || []).map((x, n) => ({ key: textKey++, at: x.at, dur: x.dur, text: x.text, style: (n % 2 ? 'accent' : 'pill') as TextStyleId, pos: 'top' as TextPos, size: 'm' as TextSize }));
      if (!got.length) setErr('No texts were found to add — add your own with “+ Text”.');
      setTexts(ts => [...ts.filter(x => !got.some(g => Math.abs(g.at - x.at) < 1)), ...got].sort((a, b2) => a.at - b2.at));
    } catch (e) { setErr((e as Error).message === 'Failed to fetch' ? 'The app isn’t running. Open start.bat, wait until it says it’s running, then try again.' : (e as Error).message); } finally { setTexting(false); }
  };
  /** ✨ let the AI arrange everything again from its analysis (film pictures, captions, hook, reactions) */
  const aiArrange = () => {
    if (!an) return;
    setSegs(sg => autoSegs(an, filmTrailers, want.cutaways).map((u, i) => ({ ...u, keep: sg[i]?.keep ?? u.keep, dStart: sg[i]?.dStart ?? 0, dEnd: sg[i]?.dEnd ?? 0 })));
    setCaps(an.plan.captions);
    if (an.plan.hook) setHook(an.plan.hook);
    setMoments(aiMoments(an.plan.fun));
    setFunOn(wantsFun(want));
  };
  /** 🧹 start from a clean timeline: no film pictures, reactions or texts (captions stay) */
  const clearAll = () => {
    setSegs(sg => sg.map(u => ({ ...u, broll: 'none' })));
    setMoments([]); setTexts([]); setSelected(null);
  };
  /** 🪄 measures your video's light and colour and sets the Colour panel to correct it */
  const autoFix = async () => {
    if (!videoUrl) return;
    setFixing(true);
    try {
      const v = document.createElement('video');
      v.muted = true; v.src = videoUrl; v.preload = 'auto';
      await new Promise<void>((ok, bad) => { v.onloadeddata = () => ok(); v.onerror = () => bad(new Error('read')); });
      const c = document.createElement('canvas');
      c.width = 72; c.height = 128;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      let n = 0, sum = 0, sq = 0, sat = 0, warm = 0;
      for (const f of [0.12, 0.3, 0.5, 0.7, 0.88]) {
        v.currentTime = (v.duration || 1) * f;
        await new Promise(ok => { v.onseeked = ok; });
        ctx.drawImage(v, 0, 0, c.width, c.height);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
          const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          sum += y; sq += y * y; sat += Math.max(r, g, b) - Math.min(r, g, b); warm += r - b; n++;
        }
      }
      const mean = sum / n;
      const sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
      const cl = (x: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, x)) * 100) / 100;
      setGrade(g => ({
        ...g,
        brightness: cl((0.47 - mean) * 0.7, -0.2, 0.22),
        gamma: cl(mean < 0.35 ? 1.12 : mean > 0.62 ? 0.92 : 1, 0.8, 1.2),
        contrast: cl(0.21 / Math.max(0.08, sd), 0.9, 1.3),
        saturation: cl(sat / n < 0.16 ? 1.18 : sat / n > 0.42 ? 0.92 : 1.05, 0.8, 1.3),
        warmth: cl(warm / n < -0.05 ? 0.25 : warm / n > 0.18 ? -0.15 : g.warmth, -0.5, 0.5),
        sharpen: Math.max(g.sharpen, 0.4),
      }));
    } catch { setErr('Couldn’t read the video to fix its colour.'); } finally { setFixing(false); }
  };
  const selText = selected?.startsWith('t') ? texts.find(x => `t${x.key}` === selected) : undefined;
  const selMoment = selected?.startsWith('m') ? moments.find(m => `m${m.key}` === selected) : undefined;
  const selCap = selected?.startsWith('cap') ? Number(selected.slice(3)) : -1;
  const selClip = selected && /^c\d/.test(selected) ? Number(selected.slice(1)) : -1;
  const setText = (k: number, patch: Partial<OnText>) => setTexts(ts => ts.map(x => (x.key === k ? { ...x, ...patch } : x)));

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
      // your on-screen texts → pictures placed at their spot (same look as the preview)
      // (a text in a cut part shows from the next kept part, as on the timeline)
      for (const x of texts.filter(x => x.text.trim() && kept.some(k => x.at <= k.s.end))) {
        const el = textRefs.current.get(x.key);
        if (!el) continue;
        setBusy(`Drawing text “${x.text}”…`);
        const png = await toPng(el, { width: TEXT_W, height: TEXT_H, pixelRatio: 1, backgroundColor: 'transparent' });
        pops.push(await (await fetch(png)).blob());
        fun.push({ type: 'pop', pop: pops.length - 1, at: x.at, dur: x.dur, x: 0.5, y: TEXT_POS.find(p => p.id === x.pos)?.y ?? 0.44, size: TEXT_W });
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
          grade: isNeutral(grade) ? undefined : grade, gradeFilms, quality,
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
      setErr((e as Error).message === 'Failed to fetch' ? 'The app isn’t running. Open start.bat, wait until it says it’s running, then try again.' : (e as Error).message);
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

  const timeline = (
    <TalkTimeline clips={tlClips} items={tlItems} music={tracks.find(t => t.id === trackId)?.title || ''} playhead={playhead} selected={selected}
              onSeek={seekTo} onSelect={setSelected} onMove={onTlMove} onTrimClip={onTlTrim} />
  );

  return (
    <section className="space-y-3">
      {timelineSlot && createPortal(timeline, timelineSlot)}
      {previewSlot && createPortal(
        <TalkPreview videoUrl={videoUrl} pieces={previewPieces} captions={usedCaps} capCss={capStyleCss()} hook={hookOn ? hook : ''} moments={previewMoments}
          filmOnTop={filmOnTop} ratio={ratio} mirror={mirror} accent={accent} progress={progressOn} analysed={!!an}
          endSlideUrl={endSlide ? slideUrls[slideUrls.length - 1] : undefined}
          seek={seek} onTime={setPlayhead} look={isNeutral(grade) ? undefined : gradeCss(grade)} vignette={grade.vignette} lookFilm={gradeFilms} texts={texts} />,
        previewSlot,
      )}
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
        <button onClick={() => analyse(filmTrailers, true)} disabled={!video || !!busy}
          title="No AI: your recording is cut at its pauses and you arrange everything yourself on the timeline — film pictures, texts, GIFs, sounds, music, colour."
          className="flex items-center gap-1.5 rounded-md bg-slate-700 hover:bg-slate-600 disabled:opacity-50 px-3 py-1.5 font-semibold text-white">
          <Hand className="w-3.5 h-3.5" /> Edit by hand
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
          {an.backup === 'pauses' && manual && (
            <p className="rounded-md border border-slate-700 bg-slate-900/60 px-2 py-1.5 text-[11px] text-slate-300">
              ✋ Editing by hand: your recording is cut at its pauses. Arrange it on the timeline — remove or split clips, add film pictures, texts, GIFs, sounds and music, and fix the colour. Press <b>✨ AI arrange</b> any time after <b>Analyse</b> to let the AI do it.
            </p>
          )}
          {an.backup === 'pauses' && !manual && (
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
                } catch (x) { setErr((x as Error).message === 'Failed to fetch' ? 'The app isn’t running. Open start.bat, wait until it says it’s running, then try again.' : (x as Error).message); } finally { setRetoning(false); }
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
          {/* ── the editor: toolbar, timeline, selected item, colour ── */}
          <div className="space-y-2 rounded-lg border border-indigo-900/60 bg-indigo-950/10 p-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="mr-1 font-semibold text-slate-200">🎛 Editor</span>
              <button onClick={splitAtPlayhead} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 hover:bg-slate-700" title="Split the clip under the playhead in two"><Scissors className="h-3 w-3" /> Split</button>
              <button onClick={deleteSelected} disabled={!selected} className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 hover:bg-slate-700 disabled:opacity-40" title="Remove the selected block (a clip goes back to the list below, unticked)"><Trash2 className="h-3 w-3" /> Delete</button>
              <span className="mx-1 text-slate-600">|</span>
              <button onClick={() => addText()} className="flex items-center gap-1 rounded bg-amber-600 px-2 py-1 font-semibold text-black hover:bg-amber-500"><Type className="h-3 w-3" /> Text</button>
              <button onClick={() => { setFunOn(true); setPicker({ kind: 'sticker', key: null }); }} className="rounded bg-pink-700 px-2 py-1 font-semibold text-white hover:bg-pink-600" title="Stickers, GIFs and meme clips from your library — added at the playhead">+ Sticker / GIF</button>
              <button onClick={() => { setFunOn(true); setPicker({ kind: 'sound', key: null }); }} className="rounded bg-rose-700 px-2 py-1 font-semibold text-white hover:bg-rose-600" title="Sound effects from your library — added at the playhead">+ Sound</button>
              <button onClick={() => { setFunOn(true); addMoment(atPlayhead()); }} className="rounded bg-slate-800 px-2 py-1 hover:bg-slate-700" title="A reaction (emoji + sound + word) picked for its mood">+ Reaction</button>
              <span className="mx-1 text-slate-600">|</span>
              <button onClick={autoTexts} disabled={texting} className="flex items-center gap-1 rounded bg-violet-700 px-2 py-1 font-semibold text-white hover:bg-violet-600 disabled:opacity-50" title="On-screen texts from what you say (film names, numbers, strong lines)">
                {texting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />} Auto texts</button>
              <button onClick={aiArrange} disabled={manual} className="flex items-center gap-1 rounded bg-violet-700 px-2 py-1 font-semibold text-white hover:bg-violet-600 disabled:opacity-40"
                title={manual ? 'Press Analyse (not “Edit by hand”) to let the AI arrange' : 'Let the AI arrange film pictures, captions, hook and reactions again (your cuts stay)'}><Wand2 className="h-3 w-3" /> AI arrange</button>
              <button onClick={clearAll} className="rounded bg-slate-800 px-2 py-1 hover:bg-slate-700" title="Remove all film pictures, reactions and texts — arrange by hand">🧹 Clear</button>
            </div>
            {!timelineSlot && timeline}

            {/* the selected block */}
            {selClip >= 0 && segs[selClip] && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-emerald-900/60 bg-emerald-950/20 p-2 text-[11px]">
                <span className="font-semibold text-emerald-200">🎥 Clip</span>
                <span className="max-w-xs truncate text-slate-400">{an.plan.sentences[selClip]?.text}</span>
                <select value={segs[selClip].broll} onChange={e => setSeg(selClip, { broll: e.target.value as Broll })} className={sel} title="What's on screen while you say this">
                  <option value="none">You, full screen</option>
                  {films.length > 0 && <option value="slide">Film slide + you</option>}
                  <option value="trailer" disabled={!trailer && !Object.keys(filmTrailers).length}>Film trailer / pictures + you</option>
                </select>
                {segs[selClip].broll === 'slide' && films.length > 0 && (
                  <select value={segs[selClip].slide} onChange={e => setSeg(selClip, { slide: Number(e.target.value) })} className={sel}>
                    {films.map(f => <option key={f.slide} value={f.slide}>{f.label}</option>)}
                  </select>
                )}
                {segs[selClip].broll === 'trailer' && Object.keys(filmTrailers).length > 0 && (
                  <select value={segs[selClip].trailerId} onChange={e => { const t = Object.values(filmTrailers).find(x => x.id === e.target.value); setSeg(selClip, { trailerId: e.target.value, trailerAt: t?.clips[0]?.start ?? 0 }); }} className={sel}>
                    {trailer && <option value="">The trailer file</option>}
                    {Object.entries(filmTrailers).map(([label, t]) => <option key={t.id} value={t.id}>{label}</option>)}
                  </select>
                )}
                {segs[selClip].broll !== 'none' && (
                  <select value={segs[selClip].layout} onChange={e => setSeg(selClip, { layout: e.target.value as SegUI['layout'] })} className={sel}>
                    <option value="">Layout: the Reel&apos;s default</option>
                    <option value="split">Split screen</option>
                    <option value="pip">Film + you in the corner</option>
                    <option value="full">Film only</option>
                  </select>
                )}
                <button onClick={() => seekTo(tlClips.find(c => c.i === selClip)?.start ?? 0)} className="text-indigo-300 hover:underline">Go to it</button>
              </div>
            )}
            {selCap >= 0 && caps[selCap] && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-700 bg-slate-900/60 p-2 text-[11px]">
                <span className="font-semibold">📝 Caption</span>
                <input value={caps[selCap].text} onChange={e => setCaps(cs => cs.map((x, j) => (j === selCap ? { ...x, text: e.target.value } : x)))} maxLength={60} className={`${sel} w-72`} />
                <span className="text-slate-500">Empty = no caption here. Style and position for all captions are below.</span>
              </div>
            )}
            {selected === 'hook' && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-fuchsia-900/60 bg-fuchsia-950/20 p-2 text-[11px]">
                <span className="font-semibold">🪝 Hook (first 3 s)</span>
                <input value={hook} onChange={e => setHook(e.target.value)} maxLength={70} className={`${sel} w-72`} />
              </div>
            )}
            {selText && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-900/60 bg-amber-950/20 p-2 text-[11px]">
                <span className="font-semibold text-amber-200">🔤 Text</span>
                <input value={selText.text} onChange={e => setText(selText.key, { text: e.target.value })} maxLength={60} className={`${sel} w-56`} autoFocus />
                <select value={selText.style} onChange={e => setText(selText.key, { style: e.target.value as TextStyleId })} className={sel}>{TEXT_STYLES.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
                <select value={selText.pos} onChange={e => setText(selText.key, { pos: e.target.value as TextPos })} className={sel}>{TEXT_POS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
                <select value={selText.size} onChange={e => setText(selText.key, { size: e.target.value as TextSize })} className={sel}>
                  <option value="s">Small</option><option value="m">Medium</option><option value="l">Large</option>
                </select>
                <label className="flex items-center gap-1">for <input type="number" step={0.1} min={0.5} max={10} value={selText.dur} onChange={e => setText(selText.key, { dur: Math.max(0.5, Number(e.target.value) || 2) })} className={`${sel} w-14`} /> s</label>
              </div>
            )}
            {selMoment && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-pink-900/60 bg-pink-950/20 p-2 text-[11px]">
                <span className="font-semibold text-pink-200">😂 Effect</span>
                {selMoment.sticker && <span className="flex items-center gap-1">😀 {itemName(selMoment.sticker)} <button onClick={() => setMoment(selMoment.key, { sticker: null })} className="text-slate-400 hover:text-white">✕</button></span>}
                {selMoment.gif && <span className="flex items-center gap-1">{isClip(selMoment.gif) ? '📼' : '🎞'} {itemName(selMoment.gif)} <button onClick={() => setMoment(selMoment.key, { gif: null })} className="text-slate-400 hover:text-white">✕</button></span>}
                {selMoment.sound && <span className="flex items-center gap-1">🔊 {itemName(selMoment.sound)} <button onClick={() => preview(selMoment.sound!)} className="text-slate-400 hover:text-white">▶</button><button onClick={() => setMoment(selMoment.key, { sound: null })} className="text-slate-400 hover:text-white">✕</button></span>}
                <button onClick={() => setPicker({ kind: 'sticker', key: selMoment.key })} className="rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700">Change picture</button>
                <button onClick={() => setPicker({ kind: 'sound', key: selMoment.key })} className="rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700">{selMoment.sound ? 'Change sound' : 'Add sound'}</button>
                <label className="flex items-center gap-1"><input type="checkbox" checked={selMoment.showText} onChange={e => setMoment(selMoment.key, { showText: e.target.checked })} /> word</label>
                {selMoment.showText && <input value={selMoment.text} onChange={e => setMoment(selMoment.key, { text: e.target.value })} maxLength={24} className={`${sel} w-32`} />}
              </div>
            )}
            {!selected && <p className="text-[11px] text-slate-500">Click a block to change it. New texts, stickers, GIFs and sounds go in at the red playhead — click the ruler (or play the preview) to move it.</p>}

            {/* colour */}
            <div className="space-y-1.5 rounded-md border border-slate-800 bg-slate-950/60 p-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-slate-200">🎨 Colour & filters</span>
                <button onClick={autoFix} disabled={fixing} className="flex items-center gap-1 rounded bg-emerald-700 px-2 py-0.5 font-semibold text-white hover:bg-emerald-600 disabled:opacity-50" title="Measures your video's light and colour and corrects it">
                  {fixing ? <Loader2 className="h-3 w-3 animate-spin" /> : '🪄'} Auto-fix</button>
                {FILTERS.map(f => (
                  <button key={f.id} onClick={() => setGrade({ ...GRADE0, ...f.g })} className="rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700">{f.label}</button>
                ))}
                <button onClick={() => setGrade(GRADE0)} className="text-indigo-300 hover:underline">Reset</button>
              </div>
              <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
                {([
                  ['brightness', 'Brightness', -0.4, 0.4, 0.01],
                  ['contrast', 'Contrast', 0.5, 1.6, 0.01],
                  ['saturation', 'Colour', 0, 2, 0.01],
                  ['gamma', 'Shadows (dark ↔ lifted)', 0.6, 1.6, 0.01],
                  ['warmth', 'Cool ↔ warm', -1, 1, 0.01],
                  ['sharpen', 'Sharpen', 0, 1.5, 0.05],
                ] as const).map(([k, label, lo, hi, st]) => (
                  <label key={k} className="flex items-center gap-2">
                    <span className="w-36 shrink-0 text-slate-400">{label}</span>
                    <input type="range" min={lo} max={hi} step={st} value={grade[k]} onChange={e => setGrade(g => ({ ...g, [k]: Number(e.target.value) }))} className="flex-1" />
                    <span className="w-9 text-right text-slate-500">{grade[k].toFixed(2)}</span>
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1"><input type="checkbox" checked={grade.vignette} onChange={e => setGrade(g => ({ ...g, vignette: e.target.checked }))} /> Dark corners (vignette)</label>
                <label className="flex items-center gap-1" title="Smooths phone grain in low light"><input type="checkbox" checked={grade.denoise} onChange={e => setGrade(g => ({ ...g, denoise: e.target.checked }))} /> Smooth grain</label>
                <label className="flex items-center gap-1"><input type="checkbox" checked={gradeFilms} onChange={e => setGradeFilms(e.target.checked)} /> Also on the film pictures</label>
                <span className="text-slate-500">The preview shows it live (sharpen and grain only in the made Reel).</span>
              </div>
            </div>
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
          <label className="flex items-center gap-1.5 text-[11px]" title="High: best for Instagram / YouTube. Maximum: as close to your original as possible — bigger file, takes longer.">Export quality
            <select value={quality} onChange={e => setQuality(e.target.value as 'high' | 'max')} className={sel}>
              <option value="high">High (1080×1920, best for Instagram)</option>
              <option value="max">Maximum (near-original, bigger file)</option>
            </select>
          </label>
          <button onClick={make} disabled={!!busy || !kept.length || keptSeconds > 120}
            className="flex items-center gap-2 rounded-lg bg-pink-600 hover:bg-pink-700 disabled:opacity-50 px-4 py-2 text-sm font-semibold text-white">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />} Put it on the timeline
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
              const at = Math.round((an ? atPlayhead() : player.current?.currentTime || 0) * 10) / 10;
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
        {texts.map(x => (
          <div key={x.key} ref={el => { textRefs.current.set(x.key, el); }} style={{ width: TEXT_W, height: TEXT_H, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <TextChip t={x} accent={accent} u={px => `${px}px`} />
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
