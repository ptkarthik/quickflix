'use client';
import { ViralReelsButton } from '@/components/inspiration/ViralReels';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Check, Clapperboard, Download, Film, Images, Loader2, Mic, Maximize2, Minimize2, Music, Pause, Play, Upload, X } from 'lucide-react';
import { toJpeg, toPng } from '@/lib/snapshot';
import { SignatureCard, SignatureSettings, useSignature } from './ReelSignature';
import type { TrailerTitle } from './YouTubeMarker';
import { API_BASE, apiFetch } from '@/lib/api';
import { proxied } from '@/lib/ott';
import type { PersonalCtx } from '@/lib/personalCover';
import { VideoShareKit } from '@/components/share/VideoShareKit';
import { TARGET_LABEL, type ReelTarget } from '@/components/share/PlatformBar';
import type { ShortContext } from '@/lib/youtube';
import { ReelResult as ReelResultT, VoiceCamStudio } from './VoiceCamStudio';
import { TalkReelEditor } from './TalkReelEditor';
import { ReelCaption } from './ReelCaption';
import { FilmShots, addFilmTrailer, type CutSettings, type FilmTrailers, type PictureSource } from './FilmTrailersReel';
import { PhotoPicker } from './PhotoPicker';
import { BookendControl, EndCard, HookCover, IntroCard, ReelBookends, type BookendLook } from './ReelBookends';
import { StorySlide, StorySlides, type StoryControl, type StoryInfo } from './StorySlides';
import { FitNode, FitPicture, ReelPreview, type PreviewFrame } from './ReelPreview';
import { MOOD_LOOK, genreMood, whereLine, type ReelFilm } from '@/lib/reelHooks';
import { ReelCtxExtra, reelCtxOf } from '@/lib/reelContext';
import { FINALE_OFF, FREEZE_SECS, NO_EDITS, buildPlan, editPlan, finaleFx, withFinaleTitle, withIntro, type Finale, isPic, picId, planPieces, planSeconds, shotId, type PicRef, type PlanEdits, type PlanInput, type PlanItem } from '@/lib/reelPlan';

interface Track { id: string; title: string; mood: string; credit: string }
type MusicMode = 'none' | 'library' | 'file';
/** what goes in the Reel — any mix */
interface Parts { post: boolean; shots: boolean; story: boolean }

/** Style presets (soft cuts inside a film, bigger ones between films) — best with trailer shots. */
/** The finished video's shape — the Reel (9:16) unless you pick another. */
type Shape = '9:16' | '4:5' | '1:1' | '16:9';
const SHAPES: Array<{ id: Shape; label: string; hint: string; w: number; h: number }> = [
  { id: '9:16', label: 'Reel 9:16', hint: 'Instagram Reels & Stories, YouTube Shorts, WhatsApp status — full phone screen', w: 1080, h: 1920 },
  { id: '4:5', label: 'Feed 4:5', hint: 'Instagram / Facebook feed video — the tallest a feed post can be', w: 1080, h: 1350 },
  { id: '1:1', label: 'Square 1:1', hint: 'Square feed video (Instagram, Facebook, X)', w: 1080, h: 1080 },
  { id: '16:9', label: 'Wide 16:9', hint: 'YouTube video, laptop / TV, X', w: 1920, h: 1080 },
];
/** trailer shots: the whole shot, bigger (cropped to the frame), or the whole screen */
const SHOT_SIZES = [
  { id: 'fit', short: 'Whole', label: 'Whole shot, blurred background', zoom: 1 },
  { id: '1.3', short: '130%', label: 'Bigger (130%) — sides trimmed a little', zoom: 1.3 },
  { id: '1.6', short: '160%', label: 'Much bigger (160%)', zoom: 1.6 },
  { id: '2', short: '200%', label: 'Huge (200%)', zoom: 2 },
  { id: 'fill', short: 'Full screen', label: 'Fill the screen (crops the sides)', zoom: 1 },
];

/** The finale's title card: the film's name on black, in its genre's font and colour (like a trailer's last card). */
export function FinaleTitle({ film }: { film: ReelFilm }) {
  const look = MOOD_LOOK[genreMood(film.genres)];
  const ac = look.label ? look.accent : '#facc15';
  const where = whereLine(film);
  const n = [...film.title].length;
  const size = n <= 10 ? 170 : n <= 18 ? 130 : n <= 28 ? 100 : 78;
  return (
    <div style={{ width: 1080, height: 1920, background: '#000', color: '#fff', position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 34, textAlign: 'center', padding: '0 70px', fontFamily: 'var(--font-poppins), "Segoe UI", sans-serif' }}>
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse at 50% 50%, ${look.glow}55 0%, rgba(0,0,0,0) 60%)` }} />
      {film.year && <div style={{ position: 'relative', fontSize: 34, letterSpacing: 16, fontWeight: 700, opacity: 0.7 }}>{film.year}</div>}
      <div style={{ position: 'relative', fontFamily: look.font, fontSize: size, lineHeight: 1.02, color: '#fff', textTransform: look.upper ? 'uppercase' : 'none', textShadow: `0 0 40px ${look.glow}, 0 0 90px ${look.glow}`, wordBreak: 'break-word' }}>{film.title}</div>
      <div style={{ position: 'relative', width: 260, height: 6, background: ac, borderRadius: 3 }} />
      {where && <div style={{ position: 'relative', fontSize: 40, letterSpacing: 6, fontWeight: 800, color: ac, textTransform: 'uppercase' }}>{where}</div>}
    </div>
  );
}

const STYLES = [
  { id: 'dynamic', label: '🎬 Dynamic — slides, zooms, wipes' },
  { id: 'smooth', label: '🎬 Smooth — soft fades' },
  { id: 'punchy', label: '🎬 Punchy — hard cuts, flashes' },
  { id: 'cinematic', label: '🎬 Cinematic — dips to black' },
];
/** a style preset as one transition, for a Reel of pictures only */
const STYLE_AS = { dynamic: 'mixed', smooth: 'fade', punchy: 'fadewhite', cinematic: 'fadeblack' } as Record<string, string>;
const TRANSITIONS = [
  { id: 'mixed', label: '✨ Mixed (a different one each time)' },
  { id: 'fade', label: 'Crossfade' },
  { id: 'fadeblack', label: 'Dip to black' },
  { id: 'fadewhite', label: 'Flash (dip to white)' },
  { id: 'dissolve', label: 'Dissolve' },
  { id: 'slideleft', label: 'Slide left' },
  { id: 'slideup', label: 'Slide up' },
  { id: 'smoothleft', label: 'Smooth slide' },
  { id: 'smoothup', label: 'Smooth slide up' },
  { id: 'wipeleft', label: 'Wipe' },
  { id: 'wipeup', label: 'Wipe up' },
  { id: 'circleopen', label: 'Circle reveal' },
  { id: 'circleclose', label: 'Circle close' },
  { id: 'radial', label: 'Clock wipe' },
  { id: 'zoomin', label: 'Zoom in' },
  { id: 'pixelize', label: 'Pixelate' },
  { id: 'hblur', label: 'Blur swipe' },
  { id: 'squeezeh', label: 'Squeeze' },
  { id: 'diagtl', label: 'Diagonal' },
  { id: 'horzopen', label: 'Doors open' },
  { id: 'vertopen', label: 'Split open' },
  { id: 'none', label: 'Cut (no transition)' },
];
const EFFECTS = [
  { id: 'none', label: 'No effect' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'punchy', label: 'Punchy colours' },
  { id: 'warm', label: 'Warm' },
  { id: 'cool', label: 'Cool' },
  { id: 'vintage', label: 'Vintage film' },
  { id: 'grain', label: 'Film grain' },
  { id: 'vignette', label: 'Vignette' },
  { id: 'bw', label: 'Black & white' },
];
const MOTIONS = [
  { id: 'in', label: 'Zoom in' },
  { id: 'out', label: 'Zoom out' },
  { id: 'alt', label: 'In / out (alternate)' },
  { id: 'pan', label: 'Slow pan' },
];

/** Free-library mood that suits a film's genres (the music library is grouped by mood). */
export function musicMoodFor(genres?: string | null): string {
  const g = genres || '';
  if (/horror|thriller|crime|mystery/i.test(g)) return 'Thriller / mystery';
  if (/action|war|adventure|western/i.test(g)) return 'Action / epic';
  if (/comedy|family|animation|kids/i.test(g)) return 'Fun / comedy';
  if (/science|sci-fi|fantasy/i.test(g)) return 'Electronic / retro';
  if (/romance|drama|music|documentary|history/i.test(g)) return 'Calm / emotional';
  return 'Action / epic';
}
const pickTrack = (tracks: Track[], mood: string | undefined, seed: string) => {
  const pool = mood ? tracks.filter(t => t.mood === mood) : [];
  const list = pool.length ? pool : tracks;
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return list.length ? list[h % list.length].id : '';
};

/**
 * The one Reel maker (OTT, cinemas, upcoming, world, on this day, news): tick what goes in — the post's slides, trailer
 * shots of each film (trailer file / link / the film's stills, best moments picked automatically or by you), story slides
 * (plot, highlights, why watch…), your own pictures — and it's laid out in one timeline with one set of options:
 * hook cover & "Don't miss it" ending, transitions, movement, effect, sound & music, your signature card.
 * "My video (smart edit)" starts from a video of you talking instead. Then add your voice-over, post or send to phone.
 */
export function ReelMaker({ ownCover, renderImages, caption, slug, slideCount, onClose, title, kind, releaseId, handle, accent, trailerTitles, autoMake = false, mood, slideLabels, pictureSources, films, youtube, target, reelCtx }: {
  /** what this video is for (Instagram Reel / YouTube Short / YouTube video) — fixes its shape and the share panel */
  target?: ReelTarget;
  /** the post's facts & pictures — the YouTube Short's accuracy check, title and description */
  youtube?: ShortContext;
  /** the film(s) of the post — for the hook cover ("Have you watched this one?"), the story slides and the "Don't miss it" ending */
  films?: ReelFilm[];
  /** the post, for your own separate cover picture */
  ownCover?: PersonalCtx;
  /** "Find pictures": the post's photo search, per title */
  pictureSources?: PictureSource[];
  renderImages: () => Promise<Blob[]>;
  caption: string;
  slug: string;
  slideCount: number;
  onClose: () => void;
  /** default YouTube title */
  title: string;
  kind: string;
  releaseId?: string;
  handle?: string;
  accent?: string;
  /** titles whose official trailer can be watched (YouTube player) to mark clip times */
  trailerTitles?: TrailerTitle[];
  /** "Reel with music": make it right away from the slides with music that suits the film */
  autoMake?: boolean;
  /** music mood to start with (see musicMoodFor) */
  mood?: string;
  /** per slide: the film's title on title slides ('' otherwise) — shots / story slides go after that film's slide */
  slideLabels?: string[];
  /** facts only the post knows — the character's name, whose birthday it is … — so the cover and lines fit */
  reelCtx?: ReelCtxExtra;
}) {
  const single = slideCount <= 1;
  /** "My video (smart edit)": a video of you talking drives the Reel instead */
  const [talk, setTalk] = useState(false);
  /** the preview column's box the smart edit draws its live preview into */
  const [talkSlot, setTalkSlot] = useState<HTMLDivElement | null>(null);
  const [parts, setPartsState] = useState<Parts>({ post: true, shots: false, story: false });
  /** one trailer per film of the post — shared by the trailer shots and the smart edit */
  const [filmTrailers, setFilmTrailers] = useState<FilmTrailers>({});
  const [cut, setCut] = useState<CutSettings>({ count: 3, length: 2.5, style: 'balanced' });
  /** how big trailer shots are in the frame (see SHOT_SIZES) */
  const [shotSize, setShotSize] = useState('fit');
  const framing: 'fit' | 'fill' = shotSize === 'fill' ? 'fill' : 'fit';
  /** a shot's own size (set in the preview), by film + where the shot starts */
  const [shotSizes, setShotSizes] = useState<Record<string, string>>({});
  const shotKey = (film: string, start: number) => `${film}|${start}`;
  /** the video's shape — remembered for next time */
  /** the shapes this video may have: a YouTube Short is 9:16, a YouTube video 16:9, an Instagram Reel 9:16 (or a 4:5 / 1:1 feed video) */
  const allowed: Shape[] = target === 'youtube-short' ? ['9:16'] : target === 'youtube-video' ? ['16:9'] : target === 'instagram' ? ['9:16', '4:5', '1:1'] : SHAPES.map(x => x.id);
  const [shape, setShapeState] = useState<Shape>(() => {
    if (target === 'youtube-video') return '16:9';
    if (target === 'youtube-short') return '9:16';
    try { const v = localStorage.getItem('reelShape.v1') as Shape | null; return v && allowed.includes(v) ? v : '9:16'; } catch { return '9:16'; }
  });
  // opened again for another place (e.g. Instagram after a YouTube video): its shape must be one that place takes
  const allowedKey = allowed.join(',');
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- keep the shape valid for the chosen platform
    if (!allowed.includes(shape)) setShapeState(allowed[0]);
  }, [allowedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const setShape = (v: Shape) => { setShapeState(v); setResult(null); setPlain(null); setVoiced(null); setRaw(null); setCoverVersions([]); try { localStorage.setItem('reelShape.v1', v); } catch { /* only remembered while open */ } };
  const sizeOf = SHAPES.find(x => x.id === shape) || SHAPES[0];
  const [sound, setSound] = useState<'trailer' | 'music' | 'mix' | 'none'>('trailer');
  const [trailerVolume, setTrailerVolume] = useState(1);
  /** slides between shots: the trailer's sound keeps going under them (not silence) */
  const [carrySound, setCarrySound] = useState(true);
  const [overlay, setOverlay] = useState(false);
  /** how the trailer shots end — remembered for next time */
  const [finale, setFinaleState] = useState<Finale>(() => {
    try { return { buildUp: true, slowMo: true, freeze: true, title: true, ...JSON.parse(localStorage.getItem('reelFinale.v1') || '{}') }; } catch { return { buildUp: true, slowMo: true, freeze: true, title: true }; }
  });
  const setFinale = (p: Partial<Finale>) => setFinaleState(s => { const n = { ...s, ...p }; try { localStorage.setItem('reelFinale.v1', JSON.stringify(n)); } catch { /* only this time */ } return n; });
  const titleRef = useRef<HTMLDivElement>(null);
  /** cleaning up trailer shots: burned-in subtitles (the bottom strip cut off), black bars trimmed, clarity — remembered */
  const [clean, setCleanState] = useState<{ subs: number; trimBars: boolean; clarity: 'off' | 'natural' | 'strong' }>(() => {
    const d = { subs: 0, trimBars: true, clarity: 'natural' as const };
    try { return { ...d, ...JSON.parse(localStorage.getItem('reelClean.v1') || '{}') }; } catch { return d; }
  });
  const setClean = (p: Partial<typeof clean>) => setCleanState(s => { const n = { ...s, ...p }; try { localStorage.setItem('reelClean.v1', JSON.stringify(n)); } catch { /* only this time */ } return n; });
  /** what the clean-up cuts off a film's trailer (fractions), for the preview */
  const cropOf = (label: string) => {
    const t = filmTrailers[label];
    if (!t || t.src.stills) return undefined;
    const b = clean.trimBars ? t.bars : null;
    const c = b ? { t: b.y / b.srcH, b: (b.srcH - b.y - b.h) / b.srcH, l: b.x / b.srcW, r: (b.srcW - b.x - b.w) / b.srcW } : { t: 0, b: 0, l: 0, r: 0 };
    c.b += clean.subs * (1 - c.t - c.b);
    return c;
  };
  const [label, setLabel] = useState('Official trailer');
  /** post slides off: each film's slide before its shots / the post's last slide at the end */
  const [filmCards, setFilmCards] = useState(true);
  const [endSlide, setEndSlide] = useState(true);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [seconds, setSeconds] = useState(single ? 7 : 3);
  const [transition, setTransition] = useState('fade');
  const [motion, setMotion] = useState(true);
  const [motionStyle, setMotionStyle] = useState('in');
  const [effect, setEffect] = useState('none');
  const [sig, setSig] = useSignature();
  const sigRef = useRef<HTMLDivElement>(null);
  const renderSignature = async () => {
    if (!sig.on || !sigRef.current) return null;
    const url = await toJpeg(sigRef.current, { width: 1080, height: 1350, pixelRatio: 1, quality: 0.95 });
    return (await fetch(url)).blob();
  };
  // post slides: which ones, your own pictures, the cover picture
  const [skip, setSkip] = useState<Set<number>>(new Set());
  const [extras, setExtras] = useState<Array<{ file: File; url: string }>>([]);
  const [extrasAt, setExtrasAt] = useState<'afterCover' | 'end'>('afterCover');
  const [cover, setCover] = useState<'post' | number>('post');
  const [finding, setFinding] = useState<number | null>(null);
  const [fetching, setFetching] = useState(false);
  // story slides
  const story = useRef<StoryControl | null>(null);
  const [storyInfo, setStoryInfo] = useState<StoryInfo>({ films: [], secs: 3.5 });

  const [mode, setMode] = useState<MusicMode>('library');
  const [tracks, setTracks] = useState<Track[]>([]);
  const [trackId, setTrackId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [start, setStart] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [fadeOut, setFadeOut] = useState(1.5);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  /** tucked away: the page is usable again; the Reel keeps making in the background */
  const [mini, setMini] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // the post's films (title slides, in order)
  const filmList = useMemo(() => {
    const out: Array<{ label: string; slide: number }> = [];
    (slideLabels ?? (single ? [title] : [])).forEach((l, i) => { if (l && !out.some(f => f.label === l)) out.push({ label: l, slide: i }); });
    return out;
  }, [slideLabels, single, title]);
  const labels = useMemo(() => Array.from({ length: slideCount }, (_, i) => (slideLabels ?? (single ? [title] : []))[i] || ''), [slideLabels, single, title, slideCount]);
  const [result, setResult] = useState<{ blob: Blob; url: string; mb: number; seconds: string; credit: string; coverAt?: number | null } | null>(null);
  /** the same Reel with different covers (you ticked more cover designs) — pick the one to post */
  const [coverVersions, setCoverVersions] = useState<Array<{ label: string; r: NonNullable<typeof result> }>>([]);
  const audioRef = useRef<HTMLAudioElement>(null);
  /** hook cover + "Don't miss it" ending — put on every kind of Reel once it's made */
  const bookends = useRef<BookendControl | null>(null);
  /** films={[]} (e.g. a news story): no film → no film cover / ending / story slides */
  const showBookends = films === undefined || films.length > 0;
  /** a news Reel has no film of its own but still gets a cover and an ending — in news words */
  const news = kind.startsWith('news');
  const bookendsOn = showBookends || news;
  const reelFilms = useMemo<ReelFilm[]>(() => (films?.length ? films : filmList.length ? filmList.map(f => ({ title: f.label })) : [{ title }]), [films, filmList, title]);
  const ctx = useMemo(() => reelCtxOf(kind, films?.length ? reelFilms : news ? [] : reelFilms, title, reelCtx), [kind, films, reelFilms, news, title, reelCtx]);
  const setParts = (p: Partial<Parts>) => {
    setPartsState(s => ({ ...s, ...p }));
    // trailer shots look best with a style made for them (soft cuts within a film, bigger ones between films)
    if (p.shots && transition === 'fade') setTransition('dynamic');
    setResult(null); setPlain(null); setVoiced(null); setRaw(null); setCoverVersions([]);
  };
  /** the Reel as made, before the cover / ending (to put a different cover on without making it again) */
  const [raw, setRaw] = useState<typeof result>(null);
  /** what the finished Reel carries — a cover and an ending are required before it can be posted */
  const [bookended, setBookended] = useState<{ cover: boolean; end: boolean } | null>(null);
  const finish = async (r: NonNullable<typeof result>) => {
    setRaw(r);
    // a cover put inside the Reel itself (with slides before / after it) counts as the cover
    const coverInReel = !!introPlan?.cover;
    setBookended(null);
    setPlain(null); setVoiced(null);
    setCoverVersions([]);
    let cards = null;
    try { cards = await bookends.current?.build(); } catch (e) { setErr(`The cover couldn’t be drawn (${(e as Error).message}) — the Reel is without it.`); }
    if (!cards) { setResult(r); setBookended({ cover: coverInReel, end: false }); return; }
    const opts = cards.options;
    const put = async (cover: Blob | null, end: Blob | null) => {
      const fd = new FormData();
      fd.append('reel', r.blob, 'reel.mp4');
      if (cover) fd.append('cover', cover, 'cover.jpg');
      if (end) fd.append('end', end, 'end.jpg');
      fd.append('options', JSON.stringify({ ...opts, shape: talk ? '9:16' : shape }));
      const res = await apiFetch('/reels/bookend', { method: 'POST', body: fd }, 0);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Failed (${res.status})`);
      const blob = await res.blob();
      const at = res.headers.get('X-Reel-Cover');
      return { ...r, blob, url: URL.createObjectURL(blob), mb: blob.size / 1e6, seconds: res.headers.get('X-Reel-Seconds') || r.seconds, coverAt: at ? Number(at) : r.coverAt };
    };
    const more = cards.versions || [];
    setBusy(more.length ? `Adding the cover & ending (version 1 of ${more.length + 1})…` : 'Adding the cover & ending…');
    try {
      const main = await put(cards.cover, cards.end);
      setResult(main);
      setBookended({ cover: !!cards.cover || coverInReel, end: !!cards.end });
      if (more.length) {
        const list = [{ label: cards.label || 'Main', r: main }];
        setCoverVersions(list);
        for (const [i, v] of more.entries()) {
          setBusy(`Version ${i + 2} of ${more.length + 1}: ${v.label} cover…`);
          try { list.push({ label: v.label, r: await put(v.cover, v.end) }); setCoverVersions([...list]); }
          catch (e) { setErr(`The ${v.label} version couldn’t be made (${(e as Error).message}) — the others are ready.`); }
        }
      }
    } catch (e) {
      setResult(r);
      setBookended({ cover: coverInReel, end: false });
      setErr(`The cover / ending couldn’t be added (${(e as Error).message === 'Failed to fetch' ? 'backend not reachable' : (e as Error).message}) — here’s the Reel without them.`);
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    apiFetch('/reels/tracks').then(r => r.json()).then((t: Track[]) => { setTracks(t); setTrackId(id => id || pickTrack(t, mood, title) || t[0]?.id || ''); }, () => setErr('Backend not reachable — start it and reopen.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on open (mood / title don't change while it's open)
  }, []);
  const fileUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (fileUrl) URL.revokeObjectURL(fileUrl); }, [fileUrl]);
  /** the Reel without your voice, kept while a voiced version exists (switch back / re-record on the clean one) */
  const [plain, setPlain] = useState<ReelResultT | null>(null);
  const [voiced, setVoiced] = useState<ReelResultT | null>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => { for (const x of [result, raw]) if (x && !urls.current.includes(x.url)) urls.current.push(x.url); }, [result, raw]);
  useEffect(() => () => { urls.current.forEach(u => URL.revokeObjectURL(u)); }, []);
  // your pictures' previews are freed when the Reel maker closes
  const extrasRef = useRef(extras);
  useEffect(() => { extrasRef.current = extras; }, [extras]);
  useEffect(() => () => extrasRef.current.forEach(x => URL.revokeObjectURL(x.url)), []);
  /** pictures picked in the photo picker (web / TMDB / official / pasted / uploaded) → files for the Reel */
  const addPicked = async (picks: Array<{ url: string; label: string }>) => {
    setFetching(true);
    try {
      const got: Array<{ file: File; url: string }> = [];
      for (const [k, p] of picks.slice(0, 12 - extras.length).entries()) {
        const r = await fetch(proxied(p.url) || p.url).catch(() => null);
        if (!r?.ok) continue;
        const b = await r.blob();
        if (!b.type.startsWith('image/')) continue;
        const f = new File([b], `picked${Date.now()}${k}.${b.type.split('/')[1] || 'jpg'}`, { type: b.type });
        got.push({ file: f, url: URL.createObjectURL(f) });
      }
      setExtras(x => [...x, ...got]);
      if (got.length < picks.length) setErr(`${picks.length - got.length} picture(s) couldn’t be downloaded — try another.`);
    } finally {
      setFetching(false);
    }
  };

  const previewSrc = mode === 'file' ? fileUrl : mode === 'library' && trackId ? `${API_BASE}/reels/tracks/${trackId}/audio` : null;
  const togglePlay = () => {
    const a = audioRef.current;
    if (!a || !previewSrc) return;
    if (playing) { a.pause(); setPlaying(false); return; }
    a.currentTime = start;
    a.volume = Math.min(1, volume);
    a.play().then(() => setPlaying(true), () => setErr('Couldn’t play this track.'));
  };

  // ── the timeline ──
  const loaded = filmList.filter(f => filmTrailers[f.label]?.clips.length);
  const hasShots = parts.shots && loaded.length > 0;
  const storyOn = parts.story && showBookends;
  /** none of the shots has its own sound (film pictures) → "Trailer sound" would be silent: music instead */
  const noOwnSound = hasShots && sound === 'trailer' && !loaded.some(f => filmTrailers[f.label]?.hasAudio);
  const effSound = !hasShots ? (mode === 'none' ? 'none' : 'music') : noOwnSound ? 'music' : sound;
  const usesMusic = effSound === 'music' || effSound === 'mix';
  const planInput = (storyFilms: StoryInfo['films'] | null, storySecs: number): PlanInput => ({
    post: { on: parts.post, count: slideCount, labels, skip: [...skip], secs: seconds, extras: parts.post ? extras.length : 0, extrasAt, cover, filmCards, endSlide },
    story: storyOn && storyFilms ? { films: storyFilms, secs: storySecs } : null,
    shots: hasShots ? loaded.map(f => ({ label: f.label, slide: f.slide, lens: filmTrailers[f.label].clips.map(c => c.end - c.start) })) : null,
    sig: sig.on ? { at: sig.at, secs: sig.seconds } : null,
  });
  const [look, setLook] = useState<BookendLook | null>(null);
  /** your changes in the preview: order, pieces left out, seconds */
  const [edits, setEdits] = useState<PlanEdits>(NO_EDITS);
  // a mystery Reel: the post's title slides (they name the film) move to the end — the reveal
  const mysteryLast = look?.mystery ? labels.map((l, i) => (l ? `p${i}` : '')).filter(Boolean) : [];
  const edited = (items: PlanItem[]) => editPlan(items, { ...edits, last: mysteryLast });
  const preview = planInput(storyInfo.films, storyInfo.secs);
  const fin = parts.shots ? finale : FINALE_OFF;
  /** slides before / after the cover: they (and the cover) open the Reel */
  const introPlan = look?.intro && bookendsOn && !talk ? { pre: !!look.intro.pre, cover: !!look.cover, post: !!look.intro.post, secs: look.intro.secs, coverSecs: look.coverSecs } : null;
  const plan = withIntro(withFinaleTitle(edited(buildPlan(preview)), fin), introPlan);
  /** a shot's length (seconds) */
  const lenOf = (film: number, k: number) => { const c = filmTrailers[loaded[film]?.label]?.clips[k]; return c ? c.end - c.start : 0; };
  const fx = finaleFx(plan, lenOf, fin);
  /** the film whose title ends the trailer shots */
  const titlePic = plan.find(x => isPic(x) && x.pic.kind === 'title');
  const titleFilm: ReelFilm | null = (() => {
    if (!titlePic || !isPic(titlePic) || titlePic.pic.kind !== 'title') return null;
    const label = loaded[titlePic.pic.film]?.label || '';
    const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    return reelFilms.find(f => norm(f.title) === norm(label)) || (reelFilms.length === 1 ? reelFilms[0] : { title: label });
  })();
  const pieces = planPieces(plan);
  const joinD = hasShots
    ? (transition === 'none' ? 0 : transition === 'punchy' ? 0.08 : 0.4)
    : (transition === 'none' ? 0 : 0.6);
  const total = Math.max(0, planSeconds(plan, preview.shots) - Math.max(0, pieces - 1) * joinD);
  const nothing = !pieces || (!parts.post && !storyOn && !hasShots);
  const track = tracks.find(t => t.id === trackId);
  const credit = result?.credit || '';
  /** the caption as you made it (language, words, hashtags) — ReelCaption keeps it */
  const [capOut, setCapOut] = useState<string | null>(null);
  const finalCaption = capOut ?? (credit ? `${caption}\n\n${/Animated emoji/.test(credit) ? 'Credits:' : '🎵'} ${credit}` : caption);
  // ── the preview: every piece in order, before anything is made ──
  const [postUrls, setPostUrls] = useState<string[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [showPlan, setShowPlan] = useState(false);
  const postUrlsRef = useRef<string[]>([]);
  const drawPost = async () => {
    setDrawing(true);
    try {
      const blobs = await renderImages();
      const urls = blobs.map(b => URL.createObjectURL(b));
      postUrlsRef.current.forEach(u => URL.revokeObjectURL(u));
      postUrlsRef.current = urls;
      setPostUrls(urls);
    } catch { /* the preview just shows no post slides */ } finally { setDrawing(false); }
  };
  useEffect(() => {
    // after the panel has painted (drawing the post's slides takes a moment)
    const t = setTimeout(() => { if (!autoMake) drawPost(); }, 600);
    return () => { clearTimeout(t); postUrlsRef.current.forEach(u => URL.revokeObjectURL(u)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the Reel maker opens
  }, []);
  const frames: PreviewFrame[] = [];
  if (!talk) {
    if (look?.cover && bookendsOn && !introPlan) frames.push({ key: 'cover', secs: look.coverSecs, label: look.coverMode === 'over' ? 'Hook cover (over the start)' : 'Hook cover', node: <HookCover {...look.cover} /> });
    plan.forEach((x, n) => {
      if (isPic(x)) {
        const r = x.pic;
        const id = picId(r);
        if (r.kind === 'post') frames.push({ id, key: `p${r.i}-${n}`, secs: x.secs, label: labels[r.i] ? `Slide ${r.i + 1} · ${labels[r.i]}` : `Slide ${r.i + 1}`, node: postUrls[r.i] ? <FitPicture src={postUrls[r.i]} /> : <FitNode><div style={{ width: 1080, textAlign: 'center', color: '#64748b', fontSize: 60 }}>{drawing ? 'Drawing the slide…' : `Slide ${r.i + 1}`}</div></FitNode> });
        else if (r.kind === 'extra' && extras[r.k]) frames.push({ id, key: `x${r.k}-${n}`, secs: x.secs, label: `My picture ${r.k + 1}`, node: <FitPicture src={extras[r.k].url} /> });
        else if (r.kind === 'story') {
          const s = storyInfo.slides?.[r.film];
          const kind = s?.kinds[r.j];
          if (s && kind) frames.push({ id, key: `s${r.film}-${r.j}`, secs: x.secs, label: `Story · ${kind}`, node: <StorySlide film={s.film} kind={kind} text={s.text} step={r.j} steps={s.kinds.length} accent={accent || '#facc15'} showTitle={s.showTitle} hide={!!look?.mystery} /> });
        } else if (r.kind === 'sig') frames.push({ id, key: `sig-${n}`, secs: x.secs, label: 'My signature', node: <FitNode><SignatureCard sig={sig} handle={handle || ''} accent={accent} /></FitNode> });
        else if (r.kind === 'intro') {
          const node = r.part === 'cover' ? look?.cover && <HookCover {...look.cover} /> : r.part === 'pre' ? look?.intro?.pre && <IntroCard {...look.intro.pre} /> : look?.intro?.post && <IntroCard {...look.intro.post} />;
          if (node) frames.push({ key: `i-${r.part}`, secs: x.secs, label: r.part === 'cover' ? 'Hook cover' : r.part === 'pre' ? 'Pre-cover · the question' : 'Post-cover · the promise', node });
        } else if (r.kind === 'title' && titleFilm) frames.push({ key: `title-${n}`, secs: x.secs, label: 'Finale · the title', node: <FinaleTitle film={titleFilm} /> });
      } else {
        const fl = loaded[x.film];
        const t = fl && filmTrailers[fl.label];
        if (t) x.shots.forEach(k => {
          const c = t.clips[k];
          if (!c) return;
          const e = fx[shotId(x.film, k)] || {};
          const own = shotSizes[shotKey(fl.label, c.start)];
          const sz = own || shotSize;
          const secs = e.len ?? c.end - c.start;
          const v = { crop: cropOf(fl.label), clarity: clean.clarity, src: `${API_BASE}/reels/film-trailers/${t.id}/file`, start: c.start, end: c.start + secs * (e.speed || 1), fill: sz === 'fill', zoom: SHOT_SIZES.find(z => z.id === sz)?.zoom || 1, sizeKey: shotKey(fl.label, c.start), size: own || '', rate: e.speed };
          const tag = e.speed ? ' · slow-mo' : e.len ? ' · build-up' : '';
          frames.push({ id: shotId(x.film, k), key: `f${x.film}-${k}-${n}`, secs, label: `${fl.label} · shot ${k + 1}${tag}`, video: v });
          if (e.freeze) frames.push({ key: `fz${x.film}-${k}-${n}`, secs: FREEZE_SECS, label: 'Finale · freeze + hit', video: { ...v, start: Math.max(c.start, v.end - 0.1), still: true, zoom: (v.zoom || 1) * 1.12 } });
        });
      }
    });
    if (look?.end && bookendsOn) frames.push({ key: 'end', secs: look.endSecs, label: look.endMode === 'over' ? 'Ending (over the last seconds)' : 'Ending', node: <EndCard {...look.end} /> });
  }

  // editing the timeline from the preview
  const editIds = frames.filter(f => f.id).map(f => f.id!);
  const planEdit = {
    move: (id: string, to: number) => {
      const ids = editIds.filter(x => x !== id);
      ids.splice(Math.max(0, Math.min(to, ids.length)), 0, id);
      setEdits(e => ({ ...e, order: ids }));
    },
    remove: (id: string) => {
      const m = /^p(d+)$/.exec(id);
      if (m) setSkip(s => new Set(s).add(Number(m[1])));
      else setEdits(e => ({ ...e, removed: [...e.removed, id] }));
    },
    secs: (id: string, v: number) => setEdits(e => ({ ...e, secs: { ...e.secs, [id]: Math.max(1, Math.min(15, v)) } })),
    reset: () => { setEdits(NO_EDITS); setSkip(new Set()); setShotSizes({}); },
    shotSize: (key: string, v: string) => setShotSizes(m => { const n = { ...m }; if (v) n[key] = v; else delete n[key]; return n; }),
    shotSizes: SHOT_SIZES,
    shotDefault: SHOT_SIZES.find(x => x.id === shotSize)?.short || '',
    changed: (edits.order ? 1 : 0) + edits.removed.length + Object.keys(edits.secs).length + skip.size + Object.keys(shotSizes).length,
  };

  const summary = [parts.post && (single ? '1 picture' : `${slideCount - skip.size} slides`), parts.post && extras.length && `${extras.length} of yours`, storyOn && `${storyInfo.films.reduce((a, f) => a + f.cards, 0)} story`, hasShots && `${loaded.length} film(s) of shots`].filter(Boolean).join(' + ');

  const make = async () => {
    setErr(null); setShowPlan(false);
    setResult(null); setPlain(null); setVoiced(null); setRaw(null); setCoverVersions([]);
    audioRef.current?.pause();
    setPlaying(false);
    try {
      setBusy('Drawing the pictures…');
      const built = storyOn ? await story.current?.build() : null;
      const input = planInput(built ? built.films.map(f => ({ title: f.title, cards: f.cards.length })) : null, built?.secs ?? storyInfo.secs);
      const items = withIntro(withFinaleTitle(edited(buildPlan(input)), fin), introPlan);
      const intro = introPlan ? await bookends.current?.buildIntro?.() : null;
      // Instagram's cover frame: the middle of the cover (it's inside the Reel now)
      const introCoverAt = introPlan?.cover ? Math.round(((introPlan.pre ? introPlan.secs : 0) + introPlan.coverSecs / 2) * 10) / 10 : null;
      const fxNow = finaleFx(items, lenOf, fin);
      const titleBlob = items.some(x => isPic(x) && x.pic.kind === 'title') && titleRef.current
        ? await (await fetch(await toJpeg(titleRef.current, { width: 1080, height: 1920, pixelRatio: 1, quality: 0.95 }))).blob() : null;
      const needsPost = items.some(x => isPic(x) && x.pic.kind === 'post');
      const post = needsPost ? await renderImages() : [];
      const sigBlob = sig.on ? await renderSignature() : null;
      const blobOf = (r: PicRef): Blob | null => r.kind === 'post' ? post[r.i] || null : r.kind === 'extra' ? extras[r.k]?.file || null : r.kind === 'story' ? built?.films[r.film]?.cards[r.j] || null : r.kind === 'title' ? titleBlob : r.kind === 'intro' ? intro?.[r.part] || null : sigBlob;
      const pics = items.filter(isPic).map(x => ({ blob: blobOf(x.pic), secs: x.secs })).filter((x): x is { blob: Blob; secs: number } => !!x.blob);
      const withShots = items.some(x => !isPic(x));
      if (!withShots) {
        // pictures only → the slide Reel (zoom / pan on each picture, any transition)
        if (!pics.length) throw new Error('Nothing to put in the Reel — tick the post slides, story slides or trailer shots.');
        const fd = new FormData();
        pics.forEach((p, i) => fd.append('slides', p.blob, `slide-${i + 1}.jpg`));
        if (mode === 'file' && file) fd.append('audio', file, file.name);
        fd.append('options', JSON.stringify({ seconds, durations: pics.map(p => p.secs), transition: STYLE_AS[transition] || transition, motion, motionStyle, effect, trackId: mode === 'library' ? trackId : undefined, audioStart: start, volume, fadeOut, shape }));
        setBusy(`Making the Reel (${Math.round(total)} s video — about ${Math.max(10, Math.round(pics.length * 4))} s)…`);
        const res = await apiFetch('/reels/render', { method: 'POST', body: fd }, 0);
        if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { message?: string }).message || `Failed (${res.status})`);
        const blob = await res.blob();
        await finish({ blob, url: URL.createObjectURL(blob), mb: blob.size / 1e6, seconds: res.headers.get('X-Reel-Seconds') || total.toFixed(1), credit: decodeURIComponent(res.headers.get('X-Reel-Credit') || ''), coverAt: introCoverAt });
        return;
      }
      // pictures + trailer shots → the mix Reel
      let ov: Blob | null = null;
      if (overlay && overlayRef.current) ov = await (await fetch(await toPng(overlayRef.current, { width: 1080, height: 1920, pixelRatio: 1, backgroundColor: 'transparent' }))).blob();
      const send = async (map: FilmTrailers) => {
        const fd = new FormData();
        const sequence: Array<{ card?: number; secs?: number; film?: number; shots?: number[] }> = [];
        let n = 0;
        for (const x of items) {
          if (isPic(x)) {
            const b = blobOf(x.pic);
            if (!b) continue;
            fd.append('cards', b, `c${n}.jpg`);
            sequence.push({ card: n++, secs: x.secs, ...(x.pic.kind === 'title' ? { finale: true } : {}) });
          } else sequence.push({ film: x.film, shots: x.shots });
        }
        if (ov) fd.append('overlay', ov, 'overlay.png');
        if (usesMusic && mode === 'file' && file) fd.append('audio', file, file.name);
        fd.append('options', JSON.stringify({
          films: loaded.map((f, fi) => ({ trailerId: map[f.label].id, clips: map[f.label].clips.map((c, k) => {
            const e = fxNow[shotId(fi, k)] || {};
            return { ...c, end: e.len ? Math.round((c.start + e.len) * 100) / 100 : c.end, size: shotSizes[shotKey(f.label, c.start)] || undefined, speed: e.speed, cutIn: e.cutIn || undefined, freeze: e.freeze || undefined };
          }) })),
          sequence, transition, framing, trimBars: clean.trimBars, subs: clean.subs, clarity: clean.clarity, shotZoom: SHOT_SIZES.find(x => x.id === shotSize)?.zoom || 1, shape, effect, motion, motionStyle, audio: effSound,
          trackId: usesMusic && mode === 'library' ? trackId || tracks[0]?.id : undefined,
          audioStart: start, musicVolume: effSound === 'mix' ? Math.min(volume, 0.6) * 0.45 : volume * 0.7, fadeOut,
          trailerVolume: trailerVolume * (effSound === 'mix' ? 0.6 : 0.85), cardSeconds: seconds, carrySound,
        }));
        return apiFetch('/reels/film-trailers/render', { method: 'POST', body: fd }, 0);
      };
      setBusy(`Cutting the shots and joining ${pieces} pieces — about ${Math.max(20, Math.round(total * 1.2))} s…`);
      let res = await send(filmTrailers);
      if (res.status === 400) {
        const b = await res.clone().json().catch(() => ({}));
        if ((b as { message?: string }).message === 'TRAILER_GONE') {
          // backend restarted → add the same trailers again (files are still here; links are fetched again), keep your shots
          setBusy('The backend restarted — adding the trailers again…');
          const fresh: FilmTrailers = {};
          for (const f of loaded) fresh[f.label] = { ...(await addFilmTrailer(filmTrailers[f.label].src, cut)), clips: filmTrailers[f.label].clips };
          setFilmTrailers(v => ({ ...v, ...fresh }));
          res = await send({ ...filmTrailers, ...fresh });
        }
      }
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { message?: string }).message || `Failed (${res.status})`);
      const blob = await res.blob();
      const at = res.headers.get('X-Reel-Cover');
      await finish({ blob, url: URL.createObjectURL(blob), mb: blob.size / 1e6, seconds: res.headers.get('X-Reel-Seconds') || total.toFixed(1), credit: decodeURIComponent(res.headers.get('X-Reel-Credit') || ''), coverAt: introCoverAt ?? (at ? Number(at) : null) });
    } catch (e) {
      setErr((e as Error).message === 'Failed to fetch' ? 'Backend not reachable.' : (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  // "Reel with music": start as soon as the music list is in (once)
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoMake || autoStarted.current || !trackId) return;
    autoStarted.current = true;
    setTimeout(() => { make(); }, 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoMake, trackId]);

  const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs';
  const box = 'space-y-2 rounded-lg border border-slate-700 bg-slate-950/40 p-2.5';
  const moods = [...new Set(tracks.map(t => t.mood))];
  // the single film's trailer file, for the smart edit's cutaways (it uses each film's trailer too)
  const oneTrailer = filmList.length === 1 ? filmTrailers[filmList[0].label] : undefined;
  // Closing throws the Reel away — so only the ✕ closes it (with a check), never a stray click outside.
  const close = () => {
    if ((busy || result) && !window.confirm(busy ? 'The Reel is still being made. Close and stop?' : 'Close the Reel maker? Download it first if you want to keep this Reel.')) return;
    onClose();
  };
  const chip = (on: boolean, onClick: () => void, Icon: React.ElementType, text: string, hint: string, disabled = false) => (
    <button onClick={onClick} disabled={disabled} title={hint}
      className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold disabled:opacity-40 ${on ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
      <span className={`flex h-3.5 w-3.5 items-center justify-center rounded-sm border ${on ? 'border-white bg-white text-pink-600' : 'border-slate-500'}`}>{on && <Check className="h-3 w-3" />}</span>
      <Icon className="w-3.5 h-3.5" /> {text}
    </button>
  );

  // Its own frame on top of everything (not inside the page, so the page's header can't cover it).
  return createPortal(
    <div className={`fixed inset-0 z-[90] flex items-center justify-center p-2 sm:p-4 ${mini ? 'pointer-events-none' : 'bg-black/80'}`}>
      {sig.on && (
        <div style={{ position: 'fixed', left: -30000, top: 0, pointerEvents: 'none' }} aria-hidden>
          <div ref={sigRef}><SignatureCard sig={sig} handle={handle || ''} accent={accent} /></div>
        </div>
      )}
      {mini && (
        <div className="pointer-events-auto fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full border border-pink-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 shadow-2xl">
          {busy ? <Loader2 className="w-4 h-4 animate-spin text-pink-400" /> : <Clapperboard className="w-4 h-4 text-pink-400" />}
          <span>{busy ? `Reel: ${busy}` : result ? 'Reel ready' : 'Reel maker'}</span>
          <button onClick={() => setMini(false)} className="flex items-center gap-1 rounded-full bg-pink-600 hover:bg-pink-700 px-2.5 py-1 font-semibold text-white"><Maximize2 className="w-3 h-3" /> Open</button>
          <button onClick={close} title="Close" className="p-0.5 text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
        </div>
      )}
      {titleFilm && (
        <div style={{ position: 'fixed', left: -24000, top: 0, pointerEvents: 'none' }} aria-hidden>
          <div ref={titleRef}><FinaleTitle film={titleFilm} /></div>
        </div>
      )}
      {parts.shots && overlay && (
        <div style={{ position: 'fixed', left: -20000, top: 0, pointerEvents: 'none' }} aria-hidden>
          <div ref={overlayRef} style={{ width: 1080, height: 1920, position: 'relative', background: 'transparent', fontFamily: 'var(--font-geist-sans), "Segoe UI", sans-serif', color: '#fff' }}>
            <div style={{ position: 'absolute', left: 0, right: 0, top: 0, padding: '150px 70px 90px', textAlign: 'center', background: 'linear-gradient(180deg, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.5) 70%, rgba(0,0,0,0) 100%)' }}>
              {label && <div style={{ display: 'inline-block', background: accent || '#FACC15', color: '#000', fontWeight: 900, fontSize: 34, padding: '8px 22px', borderRadius: 10, letterSpacing: 2, textTransform: 'uppercase' }}>{label}</div>}
              <div style={{ fontSize: title.length > 28 ? 64 : 84, fontWeight: 900, lineHeight: 1.05, marginTop: 22, textShadow: '0 4px 18px rgba(0,0,0,0.7)' }}>{title}</div>
            </div>
            {handle && <div style={{ position: 'absolute', left: 0, right: 0, bottom: 260, textAlign: 'center', fontSize: 40, fontWeight: 800, textShadow: '0 3px 12px rgba(0,0,0,0.8)' }}>{handle}</div>}
          </div>
        </div>
      )}
      <div className={`flex h-[96vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl ${mini ? 'hidden' : ''}`}>
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-5 py-3">
          <h3 className="font-bold flex items-center gap-2"><Clapperboard className="w-5 h-5 text-pink-400" /> {target ? `Make ${target === 'instagram' ? 'an' : 'a'} ${TARGET_LABEL[target]}` : 'Make a Reel'} <span className="text-xs font-normal text-slate-400">{talk ? 'from my video' : summary || 'pick what goes in'} → {talk ? '1080×1920' : `${sizeOf.w}×${sizeOf.h}`} MP4</span></h3>
          <div className="flex items-center gap-1">
            <ViralReelsButton title={reelFilms[0]?.title || title} year={reelFilms[0]?.year} />
            <button onClick={() => setMini(true)} title="Tuck it away and keep working — the Reel keeps making" className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"><Minimize2 className="w-4 h-4" /> Minimise</button>
            <button onClick={close} title="Close" className="p-1 text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">
        <div className="grid md:grid-cols-[1fr_280px] gap-5">
          <div className="min-w-0 space-y-4 text-xs text-slate-300">
            {!talk && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-slate-200">Video size</span>
                {SHAPES.filter(x => allowed.includes(x.id)).map(x => (
                  <button key={x.id} onClick={() => setShape(x.id)} title={`${x.hint} · ${x.w}×${x.h}`}
                    className={`flex items-center gap-1.5 rounded-md px-2 py-1 ${shape === x.id ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
                    <span className="inline-block border-2 border-current" style={{ width: x.w > x.h ? 16 : Math.round((10 * x.w) / x.h * 1.4), height: x.w > x.h ? 9 : 14 }} />{x.label}
                  </button>
                ))}
                {shape !== '9:16' && <span className="text-[10px] text-slate-500">{sizeOf.hint}. Cover, story slides and ending keep their middle (where the text is) on a blurred background.</span>}
              </div>
            )}
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-200">What’s in your Reel <span className="font-normal text-slate-500">— tick any mix</span></div>
              <div className="flex flex-wrap gap-1.5">
                {chip(!talk && parts.post, () => { setTalk(false); setParts({ post: !(parts.post && !talk) }); }, Images, single ? 'Post picture' : 'Post slides', 'The post’s slides (and your own pictures)')}
                {chip(!talk && parts.shots, () => { setTalk(false); setParts({ shots: !(parts.shots && !talk) }); }, Film, 'Trailer shots', 'Shots from each film’s trailer — a file, a link, or the film’s stills; best moments picked for you or by you')}
                {showBookends && chip(!talk && parts.story, () => { setTalk(false); setParts({ story: !(parts.story && !talk) }); }, BookOpen, 'Story slides', 'The plot, highlights, why watch, who it’s for, what you’ll feel')}
                <span className="mx-1 self-center text-slate-600">or</span>
                {chip(talk, () => { setTalk(t => !t); setResult(null); setPlain(null); setVoiced(null); setRaw(null); setCoverVersions([]); }, Mic, 'My video (smart edit)', 'Start from a video of you talking — pauses cut, the film’s slide / trailer shown while you talk about it')}
              </div>
              {!talk && look?.mystery && (parts.post || (parts.shots && overlay)) && (
                <p className="rounded-md border border-amber-800/60 bg-amber-950/30 p-2 text-[11px] text-amber-200">🕵 Mystery cover: {parts.post ? <>the post’s title slides (they show the name) now play <b>at the end, as the reveal</b> — drag them anywhere in the preview, or remove them</> : <>the <b>title on top of the shots</b> names the film — untick it under Trailer shots</>}. Story slides already hide the poster and name.</p>
              )}
              {!talk && <p className="text-[11px] text-slate-500">All in one timeline: each film’s story slides come after its post slide and its trailer shots play in between; the end slide stays last. One set of options below for everything.</p>}
            </div>

            {bookendsOn && <ReelBookends ctx={ctx} films={reelFilms} handle={handle || ''} accent={accent} controlRef={bookends} onLook={setLook} storyOn={storyOn} firstSlide={async () => (await renderImages())[0] || null} />}
            {busy === 'Adding the cover & ending…' && talk && <p className="flex items-center gap-1.5 text-amber-300"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {busy}</p>}
            {raw && bookendsOn && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                Changed the cover or ending?
                <button disabled={!!busy} onClick={() => { if (voiced && !window.confirm('Your voice-over is on this Reel — put the new cover on and record the voice again?')) return; finish(raw); }}
                  className="rounded bg-amber-700 px-2 py-0.5 font-semibold text-white hover:bg-amber-600 disabled:opacity-50">↻ Put it on this Reel</button>
                <span>(no need to make the Reel again)</span>
              </div>
            )}

            {talk && (
              <TalkReelEditor renderImages={renderImages} slideLabels={slideLabels ?? (single ? [title] : [])} trailer={oneTrailer?.src.file || null} trailerClips={oneTrailer?.src.file ? oneTrailer.clips : []}
                filmTrailers={filmTrailers} onFilmTrailers={setFilmTrailers} tracks={tracks} accent={accent} handle={handle} previewSlot={talkSlot} onResult={r => { finish(r); setShowPlan(false); }} />
            )}

            {!talk && parts.post && (
              <section className={box}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-200"><Images className="h-3.5 w-3.5" /> {single ? 'Post picture' : 'Post slides'}</span>
                  <label className="flex items-center gap-1.5">{single ? 'Length' : 'Each slide'}
                    <select value={seconds} onChange={e => setSeconds(Number(e.target.value))} className={sel}>
                      {(single ? [3, 4, 5, 7, 10, 12, 15] : [1.5, 2, 2.5, 3, 4, 5, 6, 8]).map(v => <option key={v} value={v}>{v} s</option>)}
                    </select>
                  </label>
                </div>
                {!single && (
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[11px] text-slate-400">Slides (click to leave one out):</span>
                    {Array.from({ length: slideCount }, (_, i) => {
                      const lb = labels[i] || (i === 0 ? 'Cover' : i === slideCount - 1 ? 'End' : '');
                      const off = skip.has(i);
                      return (
                        <button key={i} onClick={() => setSkip(s => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })}
                          title={off ? 'Left out — click to put it back' : 'In the Reel — click to leave it out'}
                          className={`rounded px-2 py-0.5 text-[11px] ${off ? 'bg-slate-900 text-slate-600 line-through' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'}`}>
                          {i + 1}{lb ? ` · ${lb}` : ''}{labels[i] && hasShots && filmTrailers[labels[i]]?.clips.length ? ' 🎬' : ''}
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex cursor-pointer items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] font-semibold hover:bg-slate-700" title="Your own pictures for this Reel — stills, a cover you made, posters…">
                    <Upload className="w-3 h-3" /> ＋ My pictures
                    <input type="file" accept="image/*" multiple className="hidden" onChange={e => {
                      const fs = Array.from(e.target.files || []).filter(f => f.type.startsWith('image/')).slice(0, 12 - extras.length);
                      setExtras(x => [...x, ...fs.map(f => ({ file: f, url: URL.createObjectURL(f) }))]);
                      e.target.value = '';
                    }} />
                  </label>
                  {(pictureSources?.length ?? 0) > 0 && (
                    pictureSources!.length === 1
                      ? <button onClick={() => setFinding(0)} disabled={fetching} className="flex items-center gap-1 rounded bg-violet-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-violet-600 disabled:opacity-50" title="TMDB, official trailers and the web — the same picker as the post">🔎 Find pictures (TMDB / web)</button>
                      : <select value="" onChange={e => { if (e.target.value !== '') setFinding(Number(e.target.value)); }} disabled={fetching} className={sel} title="TMDB, official trailers and the web — the same picker as the post">
                          <option value="">🔎 Find pictures of…</option>
                          {pictureSources!.map((s, i) => <option key={s.label + i} value={i}>{s.label}</option>)}
                        </select>
                  )}
                  {fetching && <span className="flex items-center gap-1 text-[11px] text-slate-400"><Loader2 className="w-3 h-3 animate-spin" /> adding…</span>}
                  {extras.map((x, k) => (
                    <span key={x.url} className={`relative inline-block rounded border ${cover === k ? 'border-pink-500' : 'border-slate-700'}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={x.url} alt="" className="h-12 w-auto rounded" />
                      <button onClick={() => { URL.revokeObjectURL(x.url); setExtras(list => list.filter((_, j) => j !== k)); setCover(c => (c === k ? 'post' : typeof c === 'number' && c > k ? c - 1 : c)); }}
                        className="absolute -right-1.5 -top-1.5 rounded-full bg-slate-900 px-1 text-[10px] text-slate-300 hover:text-white" title="Remove">×</button>
                    </span>
                  ))}
                  {extras.length > 0 && (
                    <>
                      <label className="flex items-center gap-1.5 text-[11px]">put them
                        <select value={extrasAt} onChange={e => setExtrasAt(e.target.value as typeof extrasAt)} className={sel}>
                          <option value="afterCover">after the cover</option>
                          <option value="end">at the end</option>
                        </select>
                      </label>
                      <label className="flex items-center gap-1.5 text-[11px]" title="The Reel starts with this picture">Start with
                        <select value={String(cover)} onChange={e => setCover(e.target.value === 'post' ? 'post' : Number(e.target.value))} className={sel}>
                          <option value="post">the post’s first slide</option>
                          {extras.map((x, k) => <option key={x.url} value={k}>my picture {k + 1}</option>)}
                        </select>
                      </label>
                    </>
                  )}
                </div>
              </section>
            )}

            {!talk && storyOn && <StorySlides films={reelFilms} accent={accent} controlRef={story} onInfo={setStoryInfo} mystery={!!look?.mystery} />}

            {!talk && parts.shots && (
              <section className={box}>
                <div className="flex items-center gap-1.5 font-semibold text-slate-200"><Film className="h-3.5 w-3.5" /> Trailer shots</div>
                {filmList.length
                  ? <FilmShots films={filmList} value={filmTrailers} onChange={setFilmTrailers} cut={cut} onCut={setCut} trailerTitles={trailerTitles} />
                  : <p className="text-slate-400">This post has no film to take shots from.</p>}
                <div className="space-y-1 border-t border-slate-800 pt-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <span className="font-semibold text-slate-200" title="Clean up the trailer's picture">✨ Clean up</span>
                    <label className="flex items-center gap-1.5" title="Burned-in subtitles can't be erased — the strip at the bottom where they sit is cut off and the picture fills the frame">Subtitles
                      <select value={String(clean.subs)} onChange={e => setClean({ subs: Number(e.target.value) })} className={sel}>
                        <option value="0">Keep</option>
                        <option value="0.12">Remove — small strip</option>
                        <option value="0.18">Remove — medium strip</option>
                        <option value="0.25">Remove — large strip</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-1.5" title="Letterbox bars (often where subtitles are) are found when the trailer is added, and cut off — a bigger picture"><input type="checkbox" checked={clean.trimBars} onChange={e => setClean({ trimBars: e.target.checked })} /> Trim black bars</label>
                    <span className="flex items-center gap-1" title="Cleans the noise of a compressed trailer, sharpens it at the Reel's size, a touch more contrast and colour">Clarity
                      {(['off', 'natural', 'strong'] as const).map(k => (
                        <button key={k} onClick={() => setClean({ clarity: k })} className={`rounded-md px-2 py-0.5 capitalize ${clean.clarity === k ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{k}</button>
                      ))}
                    </span>
                  </div>
                  {loaded.some(f => filmTrailers[f.label]?.bars) && clean.trimBars && <p className="text-[10px] text-emerald-300">Black bars found in {loaded.filter(f => filmTrailers[f.label]?.bars).map(f => f.label).join(', ')} — trimmed.</p>}
                  {clean.subs > 0 && <p className="text-[10px] text-slate-500">Check a shot in the preview: if a subtitle still shows, pick a bigger strip. Film pictures (stills) are never cut.</p>}
                </div>
                <div className="space-y-1 border-t border-slate-800 pt-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <span className="font-semibold text-slate-200" title="How the trailer shots end — like a real trailer's climax">🎬 Finale</span>
                    {([['buildUp', 'Build-up cuts', 'The shots before the last one get quicker and quicker'], ['slowMo', 'Slow-mo last shot', 'The final shot slows down, its sound too'], ['freeze', 'Freeze + hit', 'The last frame freezes and pushes in, a flash and a deep hit'], ['title', 'Black + title', 'Then black, and the film’s title fades in']] as const).map(([k, l, tip]) => (
                      <label key={k} className="flex items-center gap-1.5" title={tip}><input type="checkbox" checked={finale[k]} onChange={e => setFinale({ [k]: e.target.checked })} /> {l}</label>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-500">On the Reel’s last trailer shot (and the ones right before it) — see it in the preview.</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800 pt-2">
                  <span className="font-semibold text-slate-200" title="How big the trailer picture is inside the video">Shot size</span>
                  {SHOT_SIZES.map(x => (
                    <button key={x.id} onClick={() => setShotSize(x.id)} title={x.label}
                      className={`rounded-md px-2 py-1 ${shotSize === x.id ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{x.short}</button>
                  ))}
                  <span className="text-[10px] text-slate-500">for every shot — or pick a shot in the preview to give it its own size</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-800 pt-2">
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={overlay} onChange={e => setOverlay(e.target.checked)} /> Title &amp; handle on top of the shots</label>
                  {overlay && <input value={label} onChange={e => setLabel(e.target.value)} maxLength={30} placeholder="Label (e.g. Official trailer)" className={`${sel} w-40`} />}
                  {!parts.post && slideCount > 0 && <label className="flex items-center gap-1.5"><input type="checkbox" checked={filmCards} onChange={e => setFilmCards(e.target.checked)} /> Film&apos;s slide before its shots</label>}
                  {!parts.post && slideCount > 0 && <label className="flex items-center gap-1.5"><input type="checkbox" checked={endSlide} onChange={e => setEndSlide(e.target.checked)} /> End with the post&apos;s last slide</label>}
                </div>
              </section>
            )}

            {!talk && (
              <section className={box}>
                <div className="font-semibold text-slate-200">Look</div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5">Transitions
                    <select value={transition} onChange={e => setTransition(e.target.value)} className={sel}>
                      <optgroup label="Styles (best with trailer shots)">{STYLES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</optgroup>
                      <optgroup label="One transition">{TRANSITIONS.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</optgroup>
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={motion} onChange={e => setMotion(e.target.checked)} /> Movement on pictures</label>
                  {motion && <select value={motionStyle} onChange={e => setMotionStyle(e.target.value)} className={sel}>{MOTIONS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}</select>}
                  <label className="flex items-center gap-1.5">Effect
                    <select value={effect} onChange={e => setEffect(e.target.value)} className={sel}>{EFFECTS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
                  </label>
                </div>
              </section>
            )}

            {!talk && (
              <section className={box}>
                <div className="font-semibold text-slate-200 flex items-center gap-1.5"><Music className="w-3.5 h-3.5" /> Sound</div>
                {hasShots && (
                  <div className="flex flex-wrap items-center gap-2">
                    {([['trailer', 'Trailer sound'], ['mix', 'Trailer + music'], ['music', 'Music only'], ['none', 'Silent']] as const).map(([k, l]) => (
                      <button key={k} onClick={() => { setSound(k); if ((k === 'music' || k === 'mix') && mode === 'none') setMode('library'); }}
                        className={`rounded-md px-2.5 py-1 ${sound === k ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{l}</button>
                    ))}
                    {(effSound === 'trailer' || effSound === 'mix') && (
                      <label className="flex items-center gap-1.5">Trailer volume <input type="range" min={0.1} max={1.5} step={0.05} value={trailerVolume} onChange={e => setTrailerVolume(Number(e.target.value))} /> {Math.round(trailerVolume * 100)}%</label>
                    )}
                    {(effSound === 'trailer' || effSound === 'mix') && (parts.post || storyOn || filmCards || endSlide) && (
                      <label className="flex items-center gap-1.5" title="Off: the slides are silent between the shots">
                        <input type="checkbox" checked={carrySound} onChange={e => setCarrySound(e.target.checked)} /> Keep the trailer sound going under the slides
                      </label>
                    )}
                    {noOwnSound && <span className="text-[11px] text-amber-300">These shots are film pictures — no trailer sound, so music plays.</span>}
                  </div>
                )}
                {(!hasShots || usesMusic) && (
                  <>
                    <div className="flex gap-1">
                      {([['none', 'No music'], ['library', 'Free library'], ['file', 'My music file']] as const).filter(([k]) => !hasShots || k !== 'none').map(([k, l]) => (
                        <button key={k} onClick={() => { setMode(k); audioRef.current?.pause(); setPlaying(false); }}
                          className={`rounded-md px-3 py-1.5 ${mode === k ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{l}</button>
                      ))}
                    </div>
                    {mode === 'library' && (
                      <div className="space-y-1.5">
                        <select value={trackId} onChange={e => { setTrackId(e.target.value); audioRef.current?.pause(); setPlaying(false); }} className={`${sel} w-full`}>
                          {moods.map(m => <optgroup key={m} label={m}>{tracks.filter(t => t.mood === m).map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>)}
                        </select>
                        <p className="text-[11px] text-slate-500">Royalty-free tracks by Kevin MacLeod (CC BY 4.0) — free to use; the required credit is added to your caption automatically.{track ? ` Mood: ${track.mood}.` : ''}</p>
                      </div>
                    )}
                    {mode === 'file' && (
                      <label className="flex items-center gap-2 rounded-md border border-dashed border-slate-700 px-3 py-2 cursor-pointer hover:border-slate-500">
                        <Upload className="w-4 h-4" /> {file ? file.name : 'Choose an MP3 / M4A / WAV you have the rights to use'}
                        <input type="file" accept="audio/*" className="hidden" onChange={e => { setFile(e.target.files?.[0] || null); setPlaying(false); }} />
                      </label>
                    )}
                    {mode !== 'none' && (
                      <div className="flex flex-wrap items-center gap-3">
                        <button onClick={togglePlay} disabled={!previewSrc} className="flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-2.5 py-1.5">
                          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />} {playing ? 'Stop' : 'Listen'}
                        </button>
                        <label className="flex items-center gap-1.5">Start at
                          <input type="number" min={0} max={600} step={1} value={start} onChange={e => setStart(Math.max(0, Number(e.target.value) || 0))} className={`${sel} w-16`} /> s
                        </label>
                        <label className="flex items-center gap-1.5">Volume
                          <input type="range" min={0.1} max={1.5} step={0.05} value={volume} onChange={e => setVolume(Number(e.target.value))} /> {Math.round(volume * 100)}%
                        </label>
                        <label className="flex items-center gap-1.5">Fade out
                          <select value={fadeOut} onChange={e => setFadeOut(Number(e.target.value))} className={sel}>{[0, 1, 1.5, 2, 3].map(v => <option key={v} value={v}>{v ? `${v} s` : 'none'}</option>)}</select>
                        </label>
                        {previewSrc && <audio ref={audioRef} src={previewSrc} onEnded={() => setPlaying(false)} preload="none" />}
                      </div>
                    )}
                  </>
                )}
                <p className="text-[11px] text-amber-300/90">Film songs / trending audio: make the Reel with no music (or quiet music) and add the song inside the Instagram app — music added there is licensed, while film songs baked into the video usually get the Reel muted or blocked.</p>
              </section>
            )}

            {!talk && <SignatureSettings sig={sig} set={setSig} handle={handle || ''} accent={accent} trailer={false} />}

            {!talk && (
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={make} disabled={!!busy || nothing || (usesMusic && mode === 'file' && !file) || total > 90}
                  className="flex items-center gap-2 rounded-lg bg-pink-600 hover:bg-pink-700 disabled:opacity-50 px-4 py-2 text-sm font-semibold text-white">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clapperboard className="w-4 h-4" />} {result ? 'Make again' : 'Make Reel'}
                </button>
                <span className="text-slate-400">
                  {nothing ? (parts.shots && !hasShots && !parts.post && !storyOn ? 'Add shots for a film above (Auto visuals needs no trailer).' : 'Tick what goes in the Reel.') : `${pieces} piece(s) · ≈ ${total.toFixed(0)} s${total > 90 ? ' — over Instagram’s 90 s: fewer slides / shorter shots' : ''}`}
                  {parts.shots && !hasShots && (parts.post || storyOn) && ' · no trailer shots yet — the Reel is made without them'}
                </span>
                {busy && <span className="w-full text-slate-400">{busy}</span>}
              </div>
            )}
            {err && <p className="text-amber-400">{err}</p>}
            {autoMake && (
              <div className="rounded-lg border border-pink-900/60 bg-pink-950/20 p-2.5 text-[11px] text-pink-100">
                🎵 <b>Reel with music:</b> made from your slides with “{track?.title || '…'}” ({track?.mood || 'free library'}) to suit the film. Change the music, speed or effects above and press <b>Make Reel</b> again —
                or <b>Send to phone</b> to put a film song on it in the Instagram app.
              </div>
            )}

            {!result && (
              <div className="rounded-lg border border-fuchsia-900/60 bg-fuchsia-950/20 p-2.5 text-[11px] text-fuchsia-200">
                🎙 <b>Voice-over &amp; webcam:</b> make the Reel first — then <b>“Add your voice &amp; face”</b> appears right here. You watch the Reel play
                and record your voice over it (your face in a corner is optional); the music is lowered under your voice automatically.
                Tip: pick <b>No music</b> or quiet music if you’ll talk throughout.
              </div>
            )}

            {result && (
              <VoiceCamStudio base={plain ?? result} onDone={v => { setPlain(p => p ?? result); setVoiced(v); setResult(v); }} />
            )}
            {plain && voiced && (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-400">Use:</span>
                <button onClick={() => setResult(voiced)} className={`rounded-md px-2.5 py-1 ${result === voiced ? 'bg-fuchsia-600 text-white' : 'bg-slate-800 text-slate-300'}`}>With my voice</button>
                <button onClick={() => setResult(plain)} className={`rounded-md px-2.5 py-1 ${result === plain ? 'bg-fuchsia-600 text-white' : 'bg-slate-800 text-slate-300'}`}>Without</button>
              </div>
            )}
            <ReelCaption caption={caption} films={showBookends ? reelFilms : []} handle={handle} credit={credit} onCaption={setCapOut} />
          </div>

          <div className="space-y-2 md:sticky md:top-0 md:self-start">
            {result && (
              <div className="flex gap-1 text-xs">
                <button onClick={() => setShowPlan(false)} className={`rounded-md px-2.5 py-1 ${!showPlan ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-300'}`}>Made Reel</button>
                <button onClick={() => setShowPlan(true)} className={`rounded-md px-2.5 py-1 ${showPlan ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-300'}`}>{talk ? 'Preview edit' : 'Preview plan'}</button>
              </div>
            )}
            {coverVersions.length > 1 && !showPlan && (
              <div className="space-y-1 rounded-md border border-emerald-900/60 bg-emerald-950/20 p-1.5 text-[11px]">
                <div className="text-emerald-200">Same Reel, {coverVersions.length} covers — pick the one to download / post:</div>
                <div className="flex flex-wrap gap-1">
                  {coverVersions.map(v => (
                    <button key={v.label} onClick={() => { setResult(v.r); setPlain(null); setVoiced(null); }}
                      className={`rounded-md px-2 py-1 ${result?.url === v.r.url || plain?.url === v.r.url ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{v.label}</button>
                  ))}
                </div>
              </div>
            )}
            {talk && (!result || showPlan) ? (
              <div ref={setTalkSlot} />
            ) : !talk && (!result || showPlan) ? (
              <ReelPreview frames={frames} edit={planEdit} size={sizeOf} onRefresh={parts.post || filmCards ? drawPost : undefined} refreshing={drawing} />
            ) : (
              <div style={{ aspectRatio: talk ? '9 / 16' : `${sizeOf.w} / ${sizeOf.h}` }} className="w-full rounded-lg overflow-hidden border border-slate-800 bg-black flex items-center justify-center">
                {result ? <video src={result.url} controls autoPlay playsInline className="w-full h-full" /> : <span className="text-xs text-slate-600 px-6 text-center">{busy ? 'Working…' : 'Your Reel preview appears here — then you can add your voice-over'}</span>}
              </div>
            )}
            {busy && !result && <p className="flex items-center gap-1.5 text-[11px] text-amber-300"><Loader2 className="h-3 w-3 animate-spin" /> {busy}</p>}
            {result && <VideoShareKit cover={ownCover} key={result.url} uses={{ trailer: (!talk && parts.shots) || (talk && Object.keys(filmTrailers).length > 0), ownVoice: talk || !!voiced, musicCredit: credit && !/Animated emoji/.test(credit) ? credit : undefined }} video={result.blob} shape={shape} caption={finalCaption} title={title} handle={handle || '@yourhandle'} youtube={youtube} slug={slug} only={target} onShape={target && target !== 'instagram' ? undefined : (s => allowed.includes(s) && setShape(s))} />}
            {result && (
              <a href={result.url} download={`${slug}-reel${coverVersions.length > 1 ? `-${(coverVersions.find(v => v.r.url === result.url)?.label || 'version').toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : ''}.mp4`} className="flex items-center justify-center gap-2 rounded-lg bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-semibold text-slate-200">
                <Download className="w-4 h-4" /> Only this video, as made ({result.mb.toFixed(1)} MB · {result.seconds} s)
              </a>
            )}
            {/* a reminder only — the Reel can be scanned and downloaded without them */}
            {result && bookendsOn && !(bookended?.cover && bookended?.end) && (
              <div className="space-y-1 rounded-lg border border-amber-600/70 bg-amber-950/30 p-3 text-xs text-amber-100">
                <p className="font-semibold">Tip: a cover and an ending help a Reel do better.</p>
                <p className="text-amber-200/90">
                  This Reel has no {[!bookended?.cover && 'hook cover', !bookended?.end && '“Don’t miss it” ending'].filter(Boolean).join(' or ')}.
                  {' '}To add it: in <b>🎬 Cover &amp; ending</b> tick {[!bookended?.cover && '“Hook cover”', !bookended?.end && '“Don’t miss it ending”'].filter(Boolean).join(' and ')}, then click <b>Make Reel</b> again.
                </p>
              </div>
            )}
            {result && <p className="text-[11px] text-slate-500">Want a film song? Pick <b>No music</b> (or keep this one quiet), Make Reel, then <b>Send to phone</b> and add the song in Instagram — songs added there are licensed, songs baked into the video can get muted.</p>}
          </div>
        </div>
        </div>
      </div>
      {finding != null && pictureSources?.[finding] && (
        <PhotoPicker title={pictureSources[finding].label} load={pictureSources[finding].load} slotsLeft={Math.max(0, 12 - extras.length)}
          onAdd={picks => { addPicked(picks); }} onClose={() => setFinding(null)} />
      )}
    </div>,
    document.body,
  );
}
