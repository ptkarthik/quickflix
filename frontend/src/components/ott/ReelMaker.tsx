'use client';
import { ViralReelsButton } from '@/components/inspiration/ViralReels';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useBrowserBack } from '@/lib/useBrowserBack';
import { Overlay } from './Overlay';
import { ArrowLeft, BookOpen, Clapperboard, ListPlus, Download, Film, Heart, Images, Loader2, Mic, Maximize2, Minimize2, Music, Pause, PenLine, Play, Quote, RefreshCw, Scissors, Smartphone, Sparkles, WandSparkles, Star, Type, Upload, Users, X } from 'lucide-react';
import { JPEG_QUALITY, toCanvas, toJpeg, toPng, withDesigns, type Design } from '@/lib/snapshot';
import { drawArt, isEdited, wordBoxes, placeOf, placed as placedAt, type Art, type Part, type PartEdit } from '@/lib/slideArt';
import { ArtCard, PartsPanel, ReadDesign } from './SlideParts';
import { SceneEditor, SceneGallery } from '@/covers/SceneCover';
import { SignatureCard, SignatureSettings, useSignature } from './ReelSignature';
import { TITLE_ID, TitleSettings, titleClip, useReelTitle, type TitlePrefs } from './ReelTitle';
import type { TrailerTitle } from './YouTubeMarker';
import { API_BASE, apiFetch } from '@/lib/api';
import { fmtDate, proxied } from '@/lib/ott';
import { PLANNED } from '@/lib/director';
import type { PersonalCtx } from '@/lib/personalCover';
import { VideoShareKit } from '@/components/share/VideoShareKit';
import { PlacePicker } from '@/components/share/PlacePicker';
import { usePlaces } from '@/components/share/places';
import type { ShortContext } from '@/lib/youtube';
import { ReelResult as ReelResultT, VoiceCamStudio } from './VoiceCamStudio';
import { TalkReelEditor } from './TalkReelEditor';
import { ReelCaption } from './ReelCaption';
import { FilmShots, addFilmTrailer, type CutSettings, type FilmTrailers, type PictureSource } from './FilmTrailersReel';
import { PhotoPicker } from './PhotoPicker';
import { BookendControl, EndCard, HookCover, IntroCard, ReelBookends, type BookendLook, type CardEdit } from './ReelBookends';
import { Divider, PanelButtons, Strip, useReelView } from './ReelPanels';
import type { ReelTemplate } from '@/lib/reelTemplates';
import { StorySlide, StorySlides, kindNo, type StoryControl, type StoryInfo } from './StorySlides';
import { STORY_KINDS, hasText, type StoryKind } from '@/lib/reelStory';
import { PeekGrid, type Peek } from './Peek';
import { FitNode, FitPicture, Scaled, StillPicture, type PreviewFrame } from './ReelPreview';
import { MediaTray } from './MediaTray';
import { ReelAi } from './ReelAi';
import { EditForMe } from './EditForMe';
import { extrasApi } from '@/lib/extras';
import { ReelStart, type StartChoice, type StartMode } from './ReelStart';
import { STEPS } from './reelSteps';
import { PipelinePanel, PipelineStrip } from './PipelinePanel';
import { usePipeline } from './usePipeline';
import { StoryPanel } from './StoryPanel';
import { MyVoice } from './MyVoice';
import { aiLines, followPieces, growth, isAiVoice, linesFrom, partsOfReel, putVoice, voiceLayer, type VoicePart } from '@/lib/myVoice';
import { useStory } from './useStory';
import { useReview } from './useReview';
import { ReviewPanel } from './ReviewPanel';
import { EditChat } from './EditChat';
import { CheckPanel, FinishedFile, useIssues } from './CheckPanel';
import { useAutoEdit, type EditorHost } from './useAutoEdit';
import { subLen } from '@/lib/autoEdit';
import { cleanTracks, cleanVideo } from '@/lib/cleanVideo';
import { ReelFrom } from './ReelFrom';
import { BackToAdd, ReelAdd, type AddItem } from './ReelAdd';
import { AutoFill, useAutoData, type AutoGot, type AutoSection } from './AutoFill';
import { withTitles, CREDITS, DIM, arrange, creditLines, endHold, inCredits, makeCredits, makeLayer, readBusy, type Busy, optionsFor, type AutoKind, type AutoOption, type Spot, type Taken } from '@/lib/autoFill';
import { VersionsMenu, useVersions } from './ReelVersions';
import { ScriptPanel } from '@/components/share/ScriptPanel';
import type { ScriptSubject } from '@/lib/reelScript';
import { QUEUE_CHANGED } from '@/components/share/ReelQueue';
import { ReelInspector, type CardInfo } from './ReelInspector';
import { useStored } from '@/lib/useStored';
import { ReelPro, type PieceFit, type Lut, type ProTab, type ProTarget } from './ReelPro';
import { cineFile, cineOf, isLight, lightOver, withBursts } from '@/lib/cine';
import { ReelStage, TextCard, type Hold, type Over, type Placed, type Pull } from './ReelStage';
import { ReelTimeline, type Dropped } from './ReelTimeline';
import { ToolCtx } from './ReelTool';
import { kindOf, partsOf, tryTool, withTool, type FxPart, type TextDesign, type Tool } from '@/lib/reelTools';
import { CUT, RAMPS, TRANSITION_LIST, joinsOf, sourceAt, splitFx, type Fx, type Join, type JoinPiece } from '@/lib/pro-core';
import { beatFor, bestStart, listen, onBeat, strongBeats, type Beat, type Heard, type Hit } from '@/lib/beats';
import { MusicEdit, type MusicEditWish, type TrackFit } from './MusicEdit';
import { isJob, sameLanguage, withoutFillers, type AiPiece, type EditStep } from '@/lib/reelAi';
import { Clock, useClock, NO_TRACKS, adjustLayer, clipFrom, stillFrom, dragLayer, dragPart, layerSource, playAt, textStates, unitOf, type TextPics, keepDraft, layerFrom, layersForRender, mediaUrl, newKey, readDraft, sameFilm, textLayer, thumbUrl, withMedia, type Layer, type MediaClip, type MediaFrom, type MediaItem, type MediaList, type RowName, type Tracks } from '@/lib/reelTimeline';
import { call } from '@/lib/library';
import { MOOD_LOOK, genreMood, whereLine, type ReelFilm } from '@/lib/reelHooks';
import { ReelCtxExtra, reelCtxOf } from '@/lib/reelContext';
import { templateOf } from './CoverTemplates';
import { FINALE_OFF, FREEZE_SECS, NO_EDITS, baseId, buildPlan, editPlan, filmsOut, finaleFx, withFinaleTitle, withIntro, type Finale, isPic, pieceId, planPieces, shotId, type PicRef, type PlanEdits, type PlanInput, type PlanItem } from '@/lib/reelPlan';
import { captionWithout } from '@/lib/reelCaption';
import { fitDraft, type DraftSlides } from '@/lib/reelDraft';

interface Track { id: string; title: string; mood: string; credit: string }
type MusicMode = 'none' | 'library' | 'file';
/** what goes in the Reel — any mix */
interface Parts { post: boolean; shots: boolean; story: boolean }
/** the window's sections, left of the preview; the timeline is always below */
const TAB_LABEL: Record<Tab, string> = { pipe: 'Make it for me', voice: 'My voice', plan: 'Plan the video', review: 'My review', chat: 'Ask the editor', check: 'Check', add: 'Add to the Reel', auto: 'Auto-fill the extras', clips: 'Clips & videos', talk: 'Smart edit of my video', slides: 'Post slides & pictures', story: 'Stories', sig: 'My signature', shots: 'Trailer shots', cover: 'Cover & ending', edit: 'Edit by hand', ai: 'AI & styles', from: 'From a Reel', look: 'Sound', finish: 'Export', script: 'Script' };
/** opened from the Add menu */
const EXTRA_IDS = ['texts', 'voice', 'music'];
const ADD_TABS: Tab[] = ['auto', 'clips', 'talk', 'slides', 'story', 'sig', 'shots', 'cover'];
type Tab = 'pipe' | 'plan' | 'voice' | 'add' | 'auto' | 'clips' | 'talk' | 'story' | 'sig' | 'slides' | 'shots' | 'cover' | 'edit' | 'ai' | 'from' | 'look' | 'finish' | 'script' | 'review' | 'chat' | 'check';
/** how everything on the timeline was (for Undo) */
interface Snap { tl: Tracks; edits: PlanEdits; skip: Set<number>; shotSizes: Record<string, string>; filmTrailers: FilmTrailers; /** only when a cover or ending was changed */ cards?: CardEdit; /** only when auto-fill changed the music or the signature */ sound?: { mode: MusicMode; trackId: string; sound: 'trailer' | 'music' | 'mix' | 'none'; sig: boolean; start: number; volume?: number } }
/** your last edit of this post, kept in this browser */
interface Draft { tl: Tracks; edits: PlanEdits; skip: number[]; shotSizes: Record<string, string>; parts: Parts; trailers: FilmTrailers; /** the free music and where it starts: the cuts may be on its beats */ music?: { id: string; start: number; /** picked by you (older drafts: the app may have picked it) */ own?: boolean }; /** the post's slides it was made on: films added or moved since are followed */ slides?: DraftSlides }

/** music the app chose by itself in an older draft: a Reel has no music until you pick some */
const autoPicked = (m: Draft['music'], tracks: Track[], mood: string | undefined, title: string) => !!m && !m.own && m.start === 0 && m.id === (pickTrack(tracks, mood, title) || tracks[0]?.id);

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
/** what "Copy look" takes along */
const LOOK_KEYS = ['look', 'lookAmt', 'grade', 'lut', 'effects', 'move', 'moveAmt'] as const;
const lookOf = (fx?: Fx): Fx => Object.fromEntries(LOOK_KEYS.flatMap(k => (fx?.[k] === undefined ? [] : [[k, fx[k]]])));
const TIME_KEYS = ['speed', 'ramp', 'reverse', 'still', 'smooth'];
/** your change on top of what's there; nothing left = undefined */
function mixFx(fx: Fx | undefined, p: Partial<Fx>): Fx | undefined {
  // a new movement on one half of a split block is that half's own
  const own = fx?.part && ['enter', 'leave', 'move', 'loop'].some(k => k in p) ? { part: undefined } : {};
  const n = Object.fromEntries(Object.entries({ ...fx, ...own, ...p }).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length))) as Fx;
  return Object.keys(n).length ? n : undefined;
}
const without = <T,>(m: Record<string, T> | undefined, id: string): Record<string, T> => { const n = { ...m }; delete n[id]; return n; };
const putIn = <T,>(m: Record<string, T> | undefined, id: string, v: T | undefined): Record<string, T> => (v === undefined ? without(m, id) : { ...m, [id]: v });
/** a block on top with other settings: the same part of its file, so a slower one gets longer */
function layerFx(l: Layer, p: Partial<Fx>): Layer {
  const fx = mixFx(l.fx, p);
  const timed = l.kind === 'video' && Object.keys(p).some(k => TIME_KEYS.includes(k));
  const len = p.still ? p.still : timed && !fx?.still && !l.fx?.still ? Math.round((l.len / unitOf(l.fx)) * unitOf(fx) * 100) / 100 : l.len;
  return { ...l, fx, len };
}
const CAPTION_STYLE = { font: 'poppins', bg: '', color: '#ffffff', strokeW: 12, stroke: '#000000', hi: '#facc15' };
/** words with their times in the Reel → short captions, the spoken word lit */
function captionsOf(words: Array<{ word: string; start: number; end: number }>): Layer[] {
  const out: Layer[] = [];
  let g: typeof words = [];
  const close = (next?: number) => {
    if (!g.length) return;
    const at = g[0].start;
    out.push({ ...textLayer(at, g.map(w => w.word).join(' ')), len: subLen(at, g[g.length - 1].end + 0.35, next), look: 'plain', textSize: 78, style: CAPTION_STYLE, words: 'karaoke', timing: g.map(w => Math.round((w.start - at) * 100) / 100), box: { x: 0, y: 0.62, w: 1, h: 0.16 } });
    g = [];
  };
  for (const w of words) {
    if (g.length && (g.length >= 4 || w.start - g[g.length - 1].end > 0.6 || w.end - g[0].start > 2.4 || /[.!?।]$/.test(g[g.length - 1].word))) close(w.start);
    g.push(w);
  }
  close();
  return out;
}
/** A cover in the video's shape: whole, on a blurred copy of itself when the shape is another one. */
async function cardPicture(b: Blob, size: { w: number; h: number }): Promise<Blob> {
  const img = await createImageBitmap(b);
  if (Math.abs(img.width / img.height - size.w / size.h) < 0.01) return b;
  const c = document.createElement('canvas');
  c.width = size.w; c.height = size.h;
  const g = c.getContext('2d')!;
  const draw = (k: number) => g.drawImage(img, (size.w - img.width * k) / 2, (size.h - img.height * k) / 2, img.width * k, img.height * k);
  g.filter = 'blur(40px)'; draw(Math.max(size.w / img.width, size.h / img.height) * 1.1);
  g.filter = 'none'; draw(Math.min(size.w / img.width, size.h / img.height));
  return new Promise(ok => c.toBlob(x => ok(x || b), 'image/jpeg', JPEG_QUALITY));
}
/** A picture as it goes into the video: covering 1080×1920, or only the middle 1080×1350 of a tall slide. */
async function reshaped(b: Blob, how: 'cover' | 'middle'): Promise<Blob> {
  const img = await createImageBitmap(b);
  const W = 1080, H = how === 'cover' ? 1920 : 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const k = how === 'cover' ? Math.max(W / img.width, H / img.height) : W / img.width;
  c.getContext('2d')!.drawImage(img, (W - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k);
  return new Promise(ok => c.toBlob(x => ok(x || b), 'image/jpeg', JPEG_QUALITY));
}
/** A picture cut to the video's shape, around what matters in it. */
async function covering(b: Blob, size: { w: number; h: number }, focus = 0.5): Promise<Blob> {
  const img = await createImageBitmap(b), k = Math.max(size.w / img.width, size.h / img.height);
  const c = document.createElement('canvas');
  c.width = size.w; c.height = size.h;
  c.getContext('2d')!.drawImage(img, (size.w - img.width * k) * focus, (size.h - img.height * k) * 0.35, img.width * k, img.height * k);
  return new Promise(ok => c.toBlob(x => ok(x || b), 'image/jpeg', JPEG_QUALITY));
}
const isTallPicture = async (b: Blob) => { const i = await createImageBitmap(b).catch(() => null); return !!i && i.height / i.width > 1.7; };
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
/** The beats heard in the Reel, in its own time (the music starts at `lead`, and is silent under your title video). */
const beatsIn = (h: Heard | null, start: number, lead: number, total: number, hush: string): Beat[] => {
  if (!h) return [];
  const quiet = JSON.parse(hush) as Array<[number, number]>;
  return h.beats.map(b => ({ t: Math.round((b.t - start + lead) * 100) / 100, s: b.s })).filter(b => b.t >= lead && b.t < total && !quiet.some(([x, y]) => b.t >= x && b.t < y));
};
/** how long after its start a text or sticker hits */
const hitDelay = (l: Layer, len = l.len) => (l.kind !== 'sound' && (l.cine || l.fx?.enter) ? 0.44 * Math.min(l.fx?.enterLen ?? 0.45, len / 2) : 0);
/**
 * When this block starts so that it hits on a beat: a little later than it would, by a quarter of its time at most, so it can still be read.
 * `ends` = it still ends at `until` (it gets shorter). Worked out from its room, never from how long it is now: the
 * answer has to stay the same when it's asked again.
 */
const hitOn = (l: Layer, at: number, until: number, beats: Beat[], ends: boolean): number => {
  const most = at + Math.min(0.7, (until - at) / 4), late = hitDelay(l, until - at);
  const b = beatFor(beats, at + late, at + late - 0.02, most + late, 0.72);
  if (b === null) return at;
  let to = Math.max(at, b - late);
  if (ends) for (let k = 0; k < 4; k++) to = Math.max(at, b - hitDelay(l, until - to));
  return to;
};
const pickTrack = (tracks: Track[], mood: string | undefined, seed: string) => {
  const pool = mood ? tracks.filter(t => t.mood === mood) : [];
  const list = pool.length ? pool : tracks;
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return list.length ? list[h % list.length].id : '';
};

/** your title video on the timeline, or a half of it */
const isTitleId = (id?: string | null) => !!id && baseId(id) === TITLE_ID;

/** changes made on the cover / ending while they still lay over the post's own slides belong to their own blocks now */
function ownBlocks(t: Tracks, cover: boolean, end: boolean): Tracks {
  const to: Record<string, string> = { ...(cover ? { 'c-cover': 'i-cover' } : {}), ...(end ? { 'c-end': 'i-end' } : {}) };
  if (!Object.keys(to).some(k => t.art?.[k] || t.fx?.[k])) return t;
  const move = <V,>(m: Record<string, V> | undefined) => m && Object.fromEntries(Object.entries(m).map(([k, v]) => [to[k] || k, v]));
  return { ...t, art: move(t.art), fx: move(t.fx) };
}

/**
 * The one Reel maker, always on a timeline (OTT, cinemas, upcoming, world, on this day, news): the Add menu puts in anything — the post's slides, trailer
 * shots of each film (trailer file / link / the film's stills, best moments picked automatically or by you), story slides
 * (plot, highlights, why watch…), your own pictures — and it's laid out in one timeline with one set of options:
 * hook cover & "Don't miss it" ending, transitions, movement, effect, sound & music, your signature card.
 * "Smart edit my video" cleans up a video of you talking and puts it on this same timeline. Then add your voice-over, post or send to phone.
 */
export function ReelMaker({ onAddFilms, coverAt = -1, endAt = -1, coverTools, coverSig, script, ownCover, renderImages, caption, slug, slideCount, onClose, title, kind, releaseId, handle, accent, trailerTitles, mood, slideLabels, pictureSources, films, youtube, reelCtx, initial, storySlides }: {
  /** which slide is the post's cover, its editor, and what changes when the cover does (the slides are then drawn again) */
  coverAt?: number; /** the post's last "follow" slide */ endAt?: number; coverTools?: React.ReactNode; coverSig?: string;
  /** per slide: it tells a film's story. In a Reel those come from Stories (made for a phone screen, with the same words), so none shows twice */
  storySlides?: boolean[];
  /** opened with things already on the timeline (from a template, from the Library) */
  initial?: Tracks;
  /** the post's facts & pictures — the YouTube Short's accuracy check, title and description */
  youtube?: ShortContext;
  /** what the script writer gets (else made from `films`) */
  script?: ScriptSubject;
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
  /** Back: closes this window and opens the post's list of films, to add more (the edit is kept and opens again after it) */
  onAddFilms?: () => void;
  /** default YouTube title */
  title: string;
  kind: string;
  releaseId?: string;
  handle?: string;
  accent?: string;
  /** titles whose official trailer can be watched (YouTube player) to mark clip times */
  trailerTitles?: TrailerTitle[];
  /** music mood to start with (see musicMoodFor) */
  mood?: string;
  /** per slide: the film's title on title slides ('' otherwise) — shots / story slides go after that film's slide */
  slideLabels?: string[];
  /** facts only the post knows — the character's name, whose birthday it is … — so the cover and lines fit */
  reelCtx?: ReelCtxExtra;
}) {
  const single = slideCount <= 1;
  const draftKey = `${kind}|${releaseId || slug}`;
  const madeOn = useMemo((): DraftSlides => {
    const labels = Array.from({ length: slideCount }, (_, i) => (slideLabels ?? (single ? [title] : []))[i] || '');
    return { labels, films: films?.length ? films.map(f => f.title) : [...new Set(labels.filter(Boolean))] };
  }, [slideCount, slideLabels, single, title, films]);
  const [draft] = useState<Draft | null>(() => { const d = initial ? null : readDraft<Draft>(draftKey); return d && fitDraft(d, madeOn); });
  const [restored, setRestored] = useState(!!draft);
  /** your own videos on the main track, and what lies on top: your face, GIFs, texts, sounds */
  const [tl, setTl] = useState<Tracks>(() => ownBlocks(draft?.tl ? withTitles(draft.tl) : initial || NO_TRACKS, coverAt >= 0, endAt >= 0));
  const [clock] = useState(() => new Clock());
  /** a tool you point at plays here, over and over, without changing the Reel */
  const [tryClock] = useState(() => new Clock());
  const [trying, setTrying] = useState<{ tool: Tool; t: number } | null>(null);
  const onTry = useCallback((tool: Tool | null) => { if (tool) clock.pause(); setTrying(tool && { tool, t: clock.t }); }, [clock]);
  /** the selected effect on the Effects row: `owner|key` */
  const [partPick, setPartPick] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  /** more blocks selected with Ctrl / Shift + click (picked is the one whose settings show) */
  const [more, setMore] = useState<string[]>([]);
  /** what Copy took: blocks on top and clips of the main track */
  const [board, setBoard] = useState<{ layers: Layer[]; clips: Array<{ clip: MediaClip; fx?: Fx }> } | null>(null);
  /** the blocks on top as they were when a drag began (moving several together) */
  const dragFrom = useRef<Layer[]>([]);
  const [past, setPast] = useState<Snap[]>([]);
  const [future, setFuture] = useState<Snap[]>([]);
  const [fxTab, setFxTab] = useState<ProTab>('looks');
  const [luts, setLuts] = useState<Lut[]>([]);
  useEffect(() => { call<Lut[]>('/reel-pro/luts').then(setLuts, () => null); }, []);
  const [copied, setCopied] = useState<Fx | null>(null);
  /** the music, listened to: its beats */
  const [heard1, setHeard1] = useState<{ src: string; h: Heard } | null>(null);
  const [fitBusy, setFitBusy] = useState<'edit' | 'music' | 'tracks' | null>(null);
  const [fits, setFits] = useState<TrackFit[]>([]);
  const [beatMsg, setBeatMsg] = useState<string | null>(null);
  /** the texts are drawn off screen only while a Reel is made */
  const [drawTexts, setDrawTexts] = useState(false);
  const [tab, setTabOnly] = useState<Tab>('add');
  /** which shelf the clips open on */
  const [shelf, setShelf] = useState<MediaFrom | undefined>(undefined);
  /** which panels are open, small or big (remembered) */
  const { view, setView, toolsOn, stageOn } = useReelView();
  /** showing a section opens its panel again when it was closed */
  const setTab = (t: Tab) => { setTabOnly(t); setView(v => (v.tools === 'open' && v.big !== 'stage' ? v : { ...v, tools: 'open', big: v.big === 'stage' ? null : v.big })); };
  /** the Reel whose editing you picked */
  const [fromReel, setFromReel] = useState<ReelTemplate | null>(null);
  const [guide, setGuide] = useState(false);
  /** where the smart edit draws its own timeline */
  const [talkDock, setTalkDock] = useState<HTMLDivElement | null>(null);
  /** the smart edit is open: a video of you talking, cleaned up, then put on the timeline as a clip */
  const [talk, setTalk] = useState(false);
  /** it was opened: kept, so you can go back and change it */
  const [talkUsed, setTalkUsed] = useState(false);
  const talkKey = useRef<string | null>(null);
  /** the preview column's box the smart edit draws its live preview into */
  const [talkSlot, setTalkSlot] = useState<HTMLDivElement | null>(null);
  const [parts, setPartsState] = useState<Parts>(() => draft?.parts || { post: !!initial && slideCount > 0, shots: false, story: !!initial && !!storySlides?.some(Boolean) && (films === undefined || films.length > 0) }); // empty: you choose what goes in
  /** one trailer per film of the post — shared by the trailer shots and the smart edit */
  const [filmTrailers, setFilmTrailers] = useState<FilmTrailers>(() => draft?.trailers || {});
  const [cut, setCut] = useState<CutSettings>({ count: 3, length: 2.5, style: 'balanced' });
  /** how big trailer shots are in the frame (see SHOT_SIZES) */
  const [shotSize, setShotSize] = useStored('reel.shotSize', 'fill');
  const framing: 'fit' | 'fill' = shotSize === 'fill' ? 'fill' : 'fit';
  /** a shot's own size (set in the preview), by film + where the shot starts */
  const [shotSizes, setShotSizes] = useState<Record<string, string>>(() => draft?.shotSizes || {});
  const shotKey = (film: string, start: number) => `${film}|${start}`;
  /** the video's shape — remembered for next time */
  const [shape, setShapeState] = useState<Shape>(() => {
    try { const v = localStorage.getItem('reelShape.v1') as Shape | null; return v && SHAPES.some(x => x.id === v) ? v : '9:16'; } catch { return '9:16'; }
  });
  const setShape = (v: Shape) => { setShapeState(v); setResult(null); setPlain(null); setVoiced(null); setRaw(null); setCoverVersions([]); try { localStorage.setItem('reelShape.v1', v); } catch { /* only remembered while open */ } };
  const sizeOf = SHAPES.find(x => x.id === shape) || SHAPES[0];
  /** the longest it may be: a Reel 90 s, a wide video for YouTube 5 minutes */
  const most = sizeOf.w > sizeOf.h ? 300 : 90;
  /** 60 fps: smoother movement (bigger file) — remembered */
  const [fps, setFpsState] = useState<30 | 60>(() => { try { return localStorage.getItem('reelFps.v1') === '60' ? 60 : 30; } catch { return 30; } });
  const setFps = (v: 30 | 60) => { setFpsState(v); setResult(null); setPlain(null); setVoiced(null); setRaw(null); setCoverVersions([]); try { localStorage.setItem('reelFps.v1', String(v)); } catch { /* only this time */ } };
  /** what the backend is doing right now while the Reel is made */
  const [live, setLive] = useState<string | null>(null);
  /** good news (added to the queue) */
  const [note, setNote] = useState<string | null>(null);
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
  const textRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [seconds, setSeconds] = useState(single ? 7 : 3);
  const [transition, setTransition] = useState('fade');
  /** your own clips next to each other: a plain cut, no transition */
  const [cleanCuts, setCleanCuts] = useState(true);
  const [motion, setMotion] = useState(true);
  const [motionStyle, setMotionStyle] = useState('in');
  const [sig, setSig] = useSignature();
  const sigRef = useRef<HTMLDivElement>(null);
  /** your title video, in every Reel */
  const myTitle = useReelTitle(sig.text);
  const renderSignature = async () => {
    if (!sig.on || !sigRef.current) return null;
    const url = await toJpeg(sigRef.current, { width: 1080, height: 1350, pixelRatio: 1, quality: 0.95 });
    return (await fetch(url)).blob();
  };
  // post slides: which ones, your own pictures, the cover picture
  const [skip, setSkip] = useState<Set<number>>(() => new Set(draft?.skip || []));
  const [extras, setExtras] = useState<Array<{ file: File; url: string }>>([]);
  const [extrasAt, setExtrasAt] = useState<'afterCover' | 'end'>('afterCover');
  const [cover, setCover] = useState<'post' | number>('post');
  const [finding, setFinding] = useState<number | null>(null);
  const [fetching, setFetching] = useState(false);
  // story slides
  const story = useRef<StoryControl | null>(null);
  const [storyInfo, setStoryInfo] = useState<StoryInfo>({ films: [], secs: 3.5 });

  const [mode, setMode] = useState<MusicMode>(draft?.music ? 'library' : 'none');
  const [tracks, setTracks] = useState<Track[]>([]);
  const [trackId, setTrackId] = useState(draft?.music?.id || '');
  const [file, setFile] = useState<File | null>(null);
  const [start, setStart] = useState(draft?.music?.start || 0);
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
  const [result, setResult] = useState<{ blob: Blob; url: string; mb: number; seconds: string; credit: string; coverAt?: number | null; /** a cover / ending already in it (they had effects) */ inside?: { cover: boolean; end: boolean } } | null>(null);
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
  /** trailers you saved earlier (any section) are used for their films by themselves */
  const attachSaved = async () => {
    const missing = filmList.filter(f => !filmTrailers[f.label]);
    if (!missing.length) return;
    const b = await call<MediaList>('/reel-media?from=trailer&limit=400').catch(() => null);
    const got: FilmTrailers = {};
    for (const f of missing) {
      const x = b?.items.find(i => i.clips?.length && sameFilm(i.film, f.label));
      if (x) got[f.label] = { id: x.ref.slice(4), name: x.name, duration: x.secs, clips: x.clips!, hasAudio: x.hasAudio, bars: x.bars, src: {} };
    }
    if (Object.keys(got).length) setFilmTrailers(v => ({ ...got, ...v }));
  };
  const setParts = (p: Partial<Parts>) => {
    setPartsState(s => ({ ...s, ...p }));
    // trailer shots look best with a style made for them (soft cuts within a film, bigger ones between films)
    if (p.shots && transition === 'fade') setTransition('dynamic');
    if (p.shots) void attachSaved();
    setResult(null); setPlain(null); setVoiced(null); setRaw(null); setCoverVersions([]);
  };
  /** the Reel as made, before the cover / ending (to put a different cover on without making it again) */
  const [exported, setExported] = useState<string | null>(null);
  const [auto, setAuto] = useState<'scan' | 'save' | null>(null);
  const { places } = usePlaces();
  const [raw, setRaw] = useState<typeof result>(null);
  /** what the finished Reel carries — a cover and an ending are required before it can be posted */
  const [bookended, setBookended] = useState<{ cover: boolean; end: boolean } | null>(null);
  const finish = async (r: NonNullable<typeof result>) => {
    setRaw(r);
    const inside = r.inside;
    // a cover put inside the Reel itself (with slides before / after it) counts as the cover
    const hasCover = !!introPlan?.cover || !!inside?.cover, hasEnd = !!introPlan?.end || !!inside?.end;
    setBookended(null);
    setPlain(null); setVoiced(null);
    setCoverVersions([]);
    let cards = null;
    try { cards = await buildCards(); } catch (e) { setErr(`The cover couldn’t be drawn (${(e as Error).message}) — the Reel is without it.`); }
    if (cards && inside) { cards = { ...cards, cover: inside.cover ? null : cards.cover, end: inside.end ? null : cards.end, versions: inside.cover ? [] : (cards.versions || []).map(v => ({ ...v, end: inside.end ? null : v.end })) }; if (!cards.cover && !cards.end && !cards.versions?.length) cards = null; }
    setShowPlan(false);
    if (!cards) { setResult(r); setTab('finish'); setBookended({ cover: hasCover, end: hasEnd }); return r; }
    const opts = cards.options;
    const put = async (cover: Blob | null, end: Blob | null) => {
      const fd = new FormData();
      fd.append('reel', r.blob, 'reel.mp4');
      if (cover) fd.append('cover', cover, 'cover.jpg');
      if (end) fd.append('end', end, 'end.jpg');
      fd.append('options', JSON.stringify({ ...opts, shape, fps }));
      const res = await apiFetch('/reels/bookend', { method: 'POST', body: fd }, 0);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Failed (${res.status})`);
      const blob = await res.blob();
      const at = res.headers.get('X-Reel-Cover');
      return { ...r, blob, url: URL.createObjectURL(blob), mb: blob.size / 1e6, seconds: res.headers.get('X-Reel-Seconds') || r.seconds, coverAt: at ? Number(at) : r.coverAt };
    };
    const more = cards.versions || [];
    setBusy(more.length ? `Adding the cover & ending (version 1 of ${more.length + 1})…` : 'Adding the cover & ending…');
    let main: NonNullable<typeof result> | null = null;
    try {
      main = await put(cards.cover, cards.end);
      setResult(main);
      setTab('finish');
      setBookended({ cover: !!cards.cover || hasCover, end: !!cards.end || hasEnd });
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
      setBookended({ cover: hasCover, end: hasEnd });
      setErr(`The cover / ending couldn’t be added (${(e as Error).message === 'Failed to fetch' ? 'backend not reachable' : (e as Error).message}) — here’s the Reel without them.`);
    } finally {
      setBusy(null);
    }
    return main || r;
  };

  useEffect(() => {
    apiFetch('/reels/tracks').then(r => r.json()).then((t: Track[]) => { setTracks(t); if (autoPicked(draft?.music, t, mood, title)) setMode('none'); setTrackId(id => id || pickTrack(t, mood, title) || t[0]?.id || ''); }, () => setErr('Backend not reachable — start it and reopen.'));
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
  /** only the story, unless you added another kind */
  const kinds: StoryKind[] = storyOn ? tl.kinds || ['story'] : [];
  const [storyPage, setStoryPage] = useState<StoryKind>('story');
  /** none of the shots has its own sound (film pictures) → "Trailer sound" would be silent: music instead */
  const noOwnSound = hasShots && sound === 'trailer' && !loaded.some(f => filmTrailers[f.label]?.hasAudio);
  const asked = !hasShots ? (mode === 'none' ? 'none' : 'music') : noOwnSound ? (mode === 'none' ? 'none' : 'music') : sound;
  /** the Music row turned off: no music, also in the made Reel */
  const musicOff = !!tl.rows?.off?.includes('music');
  const effSound = musicOff ? (asked === 'music' ? 'none' : asked === 'mix' ? 'trailer' : asked) : asked;
  /** rows turned off: hidden / silent in the preview and in the made Reel */
  const rowsOff = tl.rows?.off || [];
  const shownLayers = rowsOff.length ? tl.layers.map(l => (rowsOff.includes(l.row) ? { ...l, off: true } : l)) : tl.layers;
  const trailerVol = effSound === 'music' || effSound === 'none' ? 0 : trailerVolume * (effSound === 'mix' ? 0.6 : 0.85);
  const usesMusic = effSound === 'music' || effSound === 'mix';
  /** the post's own story slides: Stories shows those films' stories instead */
  /** one cover only: the hook cover opens the Reel in place of the post's own cover slide (that one is used when the hook cover is off) */
  const coverInReel = coverAt >= 0 && parts.post && bookendsOn;
  /** and one ending only, in place of the post's "follow" slide */
  const endInReel = endAt >= 0 && parts.post && bookendsOn;
  /** with your title video right after the hook, the hook cover is a block of its own in front of it */
  const titleFirst = tl.media.some(m => m.title === 'afterCover');
  const coverBlock = coverInReel || (titleFirst && bookendsOn);
  const told = new Set((showBookends ? storySlides || [] : []).flatMap((x, i) => (x ? [i] : [])));
  const planInput = (storyFilms: StoryInfo['films'] | null, storySecs: number): PlanInput => ({
    post: { on: parts.post, count: slideCount, labels, skip: [...skip, ...told, ...(coverInReel && look?.cover ? [coverAt] : []), ...(endInReel && look?.end ? [endAt] : [])], secs: seconds, extras: parts.post ? extras.length : 0, extrasAt, cover, filmCards, endSlide },
    story: storyOn && storyFilms ? { films: storyFilms, secs: storySecs } : null,
    shots: hasShots ? loaded.map(f => ({ label: f.label, slide: f.slide, lens: filmTrailers[f.label].clips.map(c => c.end - c.start) })) : null,
    // the cover and the ending are blocks of their own here: right after the one, right before the other
    sig: sig.on ? { at: sig.at === 'beforeLast' && endInReel && look?.end ? 'end' : sig.at === 'second' && coverBlock && look?.cover ? 'start' : sig.at, secs: sig.seconds } : null,
  });
  const [look, setLook] = useState<BookendLook | null>(null);
  /** your changes in the preview: order, pieces left out, seconds */
  const [edits, setEdits] = useState<PlanEdits>(() => draft?.edits || NO_EDITS);
  // the post got its other slides, or its films changed, while this is open: the edit goes along (an older edit doesn't say what it was made on)
  const [fitted, setFitted] = useState<DraftSlides | null>(draft && !draft.slides ? null : madeOn);
  if (fitted && fitted !== madeOn) {
    setFitted(madeOn);
    const was = { tl, edits, skip: [...skip], trailers: filmTrailers, slides: fitted };
    const now = fitDraft(was, madeOn);
    if (now !== was) { setTl(now.tl); setEdits(now.edits); setSkip(new Set(now.skip)); }
  }
  // a mystery Reel: the post's title slides (they name the film) move to the end — the reveal
  const mysteryLast = look?.mystery ? labels.map((l, i) => (l ? `p${i}` : '')).filter(Boolean) : [];
  /** films you left out (their slide is unticked): gone from the stories, shots, extras, cover, caption and what the AI is told */
  const postOn = parts.post;
  const { isOut, outTitles } = useMemo(() => {
    const own = new Set((showBookends ? storySlides || [] : []).flatMap((x, i) => (x ? [i] : [])));
    const out = postOn ? filmsOut(labels, skip, own) : [];
    const isOut = (t?: string) => !!t && !!out.length && (labels.includes(t) ? out.includes(t) : out.some(x => sameFilm(x, t)));
    return { isOut, outTitles: [...new Set([...out, ...reelFilms.map(f => f.title).filter(isOut)])] };
  }, [postOn, labels, skip, showBookends, storySlides, reelFilms]);
  const filmsIn = useMemo(() => reelFilms.filter(f => !isOut(f.title)), [reelFilms, isOut]);
  const listIn = filmList.filter(f => !isOut(f.label));
  const edited = (items: PlanItem[]) => editPlan(items, { ...edits, last: mysteryLast }).filter(x => (!isPic(x) ? !isOut(loaded[x.film]?.label)
    : x.pic.kind !== 'story' || !isOut(storyInfo.films[x.pic.film]?.title) || !!edits.alone?.includes(baseId(pieceId(x)))));
  const preview = planInput(storyInfo.films, storyInfo.secs);
  const fin = parts.shots ? finale : FINALE_OFF;
  /** slides before / after the cover: they (and the cover) open the Reel */
  /** nothing chosen yet: no cover, ending or signature stands there on its own either */
  const bare = !parts.post && !storyOn && !hasShots && !tl.media.some(m => !m.title);
  const introPlan = !bare && look && bookendsOn && (look.intro || (look.cover && coverBlock) || (look.end && endInReel)) ? { end: !!look.end && endInReel, endSecs: Math.max(look.endSecs, endHold(tl.layers)), pre: !!look.intro?.pre, cover: !!look.cover && (coverBlock || !!look.intro), post: !!look.intro?.post, secs: look.intro?.secs ?? look.coverSecs, preSecs: look.intro?.preSecs, postSecs: look.intro?.postSecs, coverSecs: look.coverSecs } : null;
  /** no hook cover: the title video comes after the post's first slide, which is its cover then */
  const planned = buildPlan(preview);
  const titleAt = !(look?.cover && bookendsOn) && planned.length > 1 && isPic(planned[0]) && (planned[0].pic.kind === 'post' || planned[0].pic.kind === 'extra') ? 1 : 0;
  const plan = withIntro(withFinaleTitle(edited(withMedia(planned, tl.media, tl.fx, titleAt)), fin), introPlan);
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
  const nothing = !pieces || (!parts.post && !storyOn && !hasShots && !tl.media.some(m => !m.title));
  /** music under your own videos only: the same choice as for pictures */
  const track = tracks.find(t => t.id === trackId);
  const talks = tl.media.filter(m => m.talk);
  const credit = result ? [...new Set([result.credit, ...talks.map(m => m.talk!.credit)].filter(Boolean))].join(' · ') : '';
  /** the caption as you made it (language, words, hashtags) — ReelCaption keeps it */
  const [capOut, setCapOut] = useState<string | null>(null);
  const finalCaption = capOut ?? (credit ? `${captionWithout(caption, outTitles)}\n\n${/Animated emoji/.test(credit) ? 'Credits:' : '🎵'} ${credit}` : captionWithout(caption, outTitles));
  // ── the preview: every piece in order, before anything is made ──
  const [postUrls, setPostUrls] = useState<string[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [showPlan, setShowPlan] = useState(false);
  /** slides whose picture fills the tall screen (they can also be shown whole) */
  const [postTall, setPostTall] = useState<boolean[]>([]);
  const fitOf = (id: string) => tl.fits?.[id] || 'fill';
  const postUrlsRef = useRef<string[]>([]);
  /** the design of each slide (null = only a picture), and the parts of the one that's open */
  const [designs, setDesigns] = useState<Record<string, Design | null>>({});
  const [slideParts, setSlideParts] = useState<Part[] | null>(null);
  const [allCovers, setAllCovers] = useState(false);
  const [partOn, setPartOn] = useState<{ id: string; key: string } | null>(null);
  const drawOnce = async () => {
    setDrawing(true);
    try {
      const { blobs, designs: own } = await withDesigns(renderImages);
      setDesigns(d => ({ ...d, ...Object.fromEntries(own.map((x, i) => [`post${i}`, x])) }));
      const urls = blobs.map(b => URL.createObjectURL(b));
      postUrlsRef.current.forEach(u => URL.revokeObjectURL(u));
      postUrlsRef.current = urls;
      setPostTall(await Promise.all(blobs.map(isTallPicture)));
      setPostUrls(urls);
    } catch { /* the preview just shows no post slides */ } finally { setDrawing(false); }
  };
  /** one drawing at a time: the next one waits for the one before */
  const drawLine = useRef<Promise<void>>(Promise.resolve());
  const drawPost = () => { drawLine.current = drawLine.current.then(drawOnce); return drawLine.current; };
  useEffect(() => {
    // after the panel has painted (drawing the post's slides takes a moment)
    const t = setTimeout(() => { drawPost(); }, 600);
    return () => { clearTimeout(t); postUrlsRef.current.forEach(u => URL.revokeObjectURL(u)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the Reel maker opens
  }, []);
  // opened before the post had all its slides: drawn again when the others are there
  const slidesKey = `${slideCount}|${labels.join('|')}`;
  const slidesNow = useRef(slidesKey);
  useEffect(() => {
    if (slidesNow.current === slidesKey) return;
    const t = setTimeout(() => { slidesNow.current = slidesKey; void drawPost(); }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the slides changed
  }, [slidesKey]);
  // the post's cover was changed from here
  const sigNow = useRef(coverSig);
  useEffect(() => {
    if (sigNow.current === coverSig) return;
    const t = setTimeout(() => { sigNow.current = coverSig; void drawPost(); }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the cover changed
  }, [coverSig]);
  const frames: PreviewFrame[] = [];
  /** slides to read the design of (the clicked one, and those you changed) */
  const toRead = new Map<string, React.ReactNode>();
  /** a slide as it is, or opened into its parts when it's selected or changed */
  const slideNode = (id: string, ak: string, node: React.ReactNode, back?: string) => {
    const mine = tl.art?.[id], d = designs[ak];
    if (id !== picked && !isEdited(mine)) return node;
    if (d === undefined && !ak.startsWith('post')) toRead.set(ak, node);
    return d ? <ArtCard design={d} art={mine} back={back} middle={fitOf(id) === 'whole'} onParts={id === picked ? setSlideParts : undefined} /> : node;
  };
  /** which design the cover and the ending are now */
  const cardAk = { cover: `card|cover|${JSON.stringify(look?.cover)}`, end: `card|end|${JSON.stringify(look?.end)}` };
  /** the joined pieces, as far as their transitions matter (the same sum makes the video) */
  const core: JoinPiece[] = [];
  if (!bare) {
    if (look?.cover && bookendsOn && !introPlan?.cover && look.coverMode !== 'over') frames.push({ key: 'cover', ak: cardAk.cover, secs: look.coverSecs, label: 'Hook cover', node: slideNode('c-cover', cardAk.cover, <HookCover {...look.cover} />) });
    plan.forEach((x, n) => {
      if (isPic(x)) {
        const r = x.pic;
        const id = pieceId(x);
        const was = frames.length;
        if (r.kind === 'post') frames.push({ id, ak: `post${r.i}`, key: `p${r.i}-${n}`, secs: x.secs, label: labels[r.i] ? `Slide ${r.i + 1} · ${labels[r.i]}` : `Slide ${r.i + 1}`, node: postUrls[r.i] ? slideNode(id, `post${r.i}`, <FitPicture src={postUrls[r.i]} middle={postTall[r.i] && fitOf(id) === 'whole'} />, postUrls[r.i]) : <FitNode><div style={{ width: 1080, textAlign: 'center', color: '#64748b', fontSize: 60 }}>{drawing ? 'Drawing the slide…' : `Slide ${r.i + 1}`}</div></FitNode> });
        else if (r.kind === 'media') {
          const m = tl.media.find(c => c.key === r.key);
          if (m?.still) { const pic = { src: mediaUrl(m.ref), focus: m.focus, whole: m.size !== 'fill' }; frames.push({ id, key: id, secs: x.secs, label: m.name, mediaKey: m.key, thumb: thumbUrl(m.ref, 0), pic, node: <div style={{ width: 1080, height: 1920 }}><StillPicture pic={pic} /></div> }); }
          else if (m) frames.push({ id, key: id, secs: x.secs, label: m.name, mediaKey: m.key, thumb: thumbUrl(m.ref, m.start + 0.3), video: { src: mediaUrl(m.ref), start: m.start, end: m.end, fill: m.size === 'fill', follow: m.size === 'fill' ? m.follow : undefined, zoom: Number(m.size) || 1, volume: m.volume } });
        } else if (r.kind === 'extra' && extras[r.k]) frames.push({ id, key: `x${r.k}-${n}`, secs: x.secs, label: `My picture ${r.k + 1}`, node: <FitPicture src={extras[r.k].url} fill={fitOf(id) === 'fill'} /> });
        else if (r.kind === 'story') {
          const s = storyInfo.slides?.[r.film];
          const kind = STORY_KINDS[r.j]?.id, step = s?.kinds.indexOf(kind) ?? -1;
          if (s && step >= 0) {
            const ak = `story|${JSON.stringify([s.film, kind, s.text, step, s.kinds.length, accent, s.showTitle, !!look?.mystery])}`;
            frames.push({ id, ak, key: id, secs: x.secs, label: `${kind === 'story' ? 'Story' : STORY_KINDS[r.j].label} · ${s.film.title}`, node: slideNode(id, ak, <StorySlide film={s.film} kind={kind} text={s.text} step={step} steps={s.kinds.length} accent={accent || '#facc15'} showTitle={s.showTitle} hide={!!look?.mystery} />) });
          }
        } else if (r.kind === 'sig') {
          const ak = `sig|${JSON.stringify([sig, handle, accent])}`;
          frames.push({ id, ak, key: `sig-${n}`, secs: x.secs, label: 'My signature', node: slideNode(id, ak, <FitNode><SignatureCard sig={sig} handle={handle || ''} accent={accent} /></FitNode>) });
        }
        else if (r.kind === 'intro') {
          const node = r.part === 'end' ? look?.end && <EndCard {...look.end} /> : r.part === 'cover' ? look?.cover && <HookCover {...look.cover} /> : r.part === 'pre' ? look?.intro?.pre && <IntroCard {...look.intro.pre} /> : look?.intro?.post && <IntroCard {...look.intro.post} />;
          const ak = `card|${r.part}|${r.part === 'end' ? cardAk.end : r.part === 'cover' ? cardAk.cover : JSON.stringify(r.part === 'pre' ? look?.intro?.pre : look?.intro?.post)}`;
          if (node) frames.push({ ak, key: `i-${r.part}`, secs: x.secs, label: r.part === 'end' ? 'Ending' : r.part === 'cover' ? 'Hook cover' : r.part === 'pre' ? 'Pre-cover · the question' : 'Post-cover · the promise', node: slideNode(id, ak, node) });
        } else if (r.kind === 'title' && titleFilm) frames.push({ key: `title-${n}`, secs: x.secs, label: 'Finale · the title', node: <FinaleTitle film={titleFilm} /> });
        if (frames.length > was) { const f = frames[was]; f.pid = id; core.push({ id, len: f.secs, card: !f.video, own: !!f.mediaKey && !f.pic, finale: r.kind === 'title', cutIn: isTitleId(id) }); }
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
          const v = { volume: trailerVol, crop: cropOf(fl.label), clarity: clean.clarity, src: `${API_BASE}/reels/film-trailers/${t.id}/file`, start: c.start, end: c.start + secs * (e.speed || 1), fill: sz === 'fill', zoom: SHOT_SIZES.find(z => z.id === sz)?.zoom || 1, sizeKey: shotKey(fl.label, c.start), size: own || '', rate: e.speed };
          const tag = e.speed ? ' · slow-mo' : e.len ? ' · build-up' : '';
          core.push({ id: shotId(x.film, k), len: secs, film: x.film, cutIn: e.cutIn });
          frames.push({ id: shotId(x.film, k), pid: shotId(x.film, k), key: `f${x.film}-${k}-${n}`, secs, label: `${fl.label} · shot ${k + 1}${tag}`, thumb: thumbUrl(`trl:${t.id}`, c.start + 0.3), shot: { film: fl.label, k }, video: v });
          if (e.freeze) core.push({ id: `fz-${shotId(x.film, k)}`, len: FREEZE_SECS, film: x.film, freeze: true });
          if (e.freeze) frames.push({ pid: `fz-${shotId(x.film, k)}`, key: `fz${x.film}-${k}-${n}`, secs: FREEZE_SECS, label: 'Finale · freeze + hit', thumb: thumbUrl(`trl:${t.id}`, Math.max(c.start, v.end - 0.1)), video: { ...v, start: Math.max(c.start, v.end - 0.1), still: true, zoom: (v.zoom || 1) * 1.12 } });
        });
      }
    });
    if (look?.end && bookendsOn && !introPlan?.end && look.endMode !== 'over') frames.push({ key: 'end', ak: cardAk.end, secs: look.endSecs, label: 'Ending', node: slideNode('c-end', cardAk.end, <EndCard {...look.end} />) });
  }
  // every piece with the time it starts
  const placed: Placed[] = [];
  let tlTotal = 0;
  const joinAfter = new Map(joinsOf(core, transition, tl.joins, cleanCuts).map((j, i) => [core[i].id, j]));
  for (const f of frames) {
    const join = f.pid ? joinAfter.get(f.pid) : undefined;
    placed.push({ ...f, at: tlTotal, fx: f.pid ? tl.fx?.[f.pid] : undefined, join, sel: f.id || f.pid?.replace(/^fz-/, '') || `c-${f.key}` });
    tlTotal = Math.round((tlTotal + f.secs - (join?.d || 0)) * 1000) / 1000;
  }
  const mainPieces = placed.filter(f => f.pid);
  /** seconds of the Reel itself, without a cover and ending put on afterwards */
  const total = mainPieces.length ? mainPieces[mainPieces.length - 1].at + mainPieces[mainPieces.length - 1].secs - mainPieces[0].at : 0;
  const overs: Over[] = [];
  if (bookendsOn && frames.length) {
    if (look?.cover && !introPlan?.cover && look.coverMode === 'over') overs.push({ sel: 'c-cover', ak: designs[cardAk.cover] === null ? undefined : cardAk.cover, fx: tl.fx?.['c-cover'], key: 'cover', label: 'Hook cover', at: 0, secs: Math.min(tlTotal, look.coverSecs), node: slideNode('c-cover', cardAk.cover, <HookCover {...look.cover} />) });
    if (look?.end && !introPlan?.end && look.endMode === 'over') overs.push({ sel: 'c-end', ak: designs[cardAk.end] === null ? undefined : cardAk.end, fx: tl.fx?.['c-end'], key: 'end', label: 'Ending', at: Math.max(0, tlTotal - look.endSecs), secs: look.endSecs, node: slideNode('c-end', cardAk.end, <EndCard {...look.end} />) });
  }
  /** light sweeping over the cover, the ending and the signature when they come */
  const lights: Layer[] = tl.noLight || rowsOff.includes('main') ? [] : placed.filter(f => f.pid && /^(i-(cover|end)$|sig-)/.test(f.key)).map(f => lightOver(f.pid!, f.at, f.secs, f.key === 'i-cover'));
  const allLayers = [...lights, ...withBursts(shownLayers)];
  /** the Reel's music is silent under your title video (it has its own) */
  const hush = JSON.stringify(placed.filter(f => tl.media.some(m => m.title && m.key === f.mediaKey && m.hasAudio && m.volume > 0)).map(f => [f.at, f.at + f.secs]));
  /** a cover that's put in front afterwards: what lies on top moves with the Reel behind it */
  const lead = look?.cover && bookendsOn && !introPlan?.cover && look.coverMode !== 'over' ? look.coverSecs : 0;
  useEffect(() => { clock.setTotal(tlTotal); }, [clock, tlTotal]);
  useEffect(() => () => clock.pause(), [clock]);

  // ── changing the timeline ──
  const editIds = frames.filter(f => f.id).map(f => f.id!);
  const layer = tl.layers.find(l => l.id === picked);
  const pickedFrame = placed.find(f => f.id && f.id === picked) || placed.find(f => !f.id && f.pid && f.pid === picked);
  /** a cover, the slides around it, or the ending */
  const cardPart = /^[ic]-(pre|cover|post|end)$/.exec(picked || '')?.[1] as 'pre' | 'cover' | 'post' | 'end' | undefined;
  const pickedOver = overs.find(o => o.sel === picked);
  const card = cardPart && bookendsOn ? pickedOver || placed.find(f => f.sel === picked) : undefined;
  /** the slide or cover that's open: its parts can be changed */
  const open = pickedFrame?.ak ? { id: pickedFrame.id || pickedFrame.pid!, ak: pickedFrame.ak } : card?.ak ? { id: picked!, ak: card.ak } : null;
  /** the cover and ending as pictures, with what you changed on them */
  const buildCards = async () => {
    const cards = await bookends.current?.build();
    if (!cards) return cards ?? null;
    const own = async (id: 'c-cover' | 'c-end', b: Blob | null) => {
      const art = tl.art?.[id], d = designs[id === 'c-cover' ? cardAk.cover : cardAk.end];
      if (!b || !isEdited(art) || d === null) return b;
      if (!d) throw new Error('The cover you changed is still opening. Try again in a moment.');
      return drawArt(d, art!);
    };
    return { ...cards, cover: await own('c-cover', cards.cover), end: await own('c-end', cards.end) };
  };
  const putCard = (p: CardEdit) => bookends.current?.put?.(p);
  const cardSecs = (sel: string, v: number) => {
    const secs = Math.round(Math.max(1, Math.min(/pre|post/.test(sel) ? 8 : /end/.test(sel) ? 12 : 5, v)) * 10) / 10;
    putCard(/pre$/.test(sel) ? { preSecs: secs } : /post$/.test(sel) ? { postSecs: secs } : /end$/.test(sel) ? { endSecs: secs } : { coverSecs: secs });
  };
  const cardOff = () => putCard(cardPart === 'pre' ? { preOn: false } : cardPart === 'post' ? { postOn: false } : cardPart === 'end' ? { endOn: false } : { coverOn: false });
  const pickedJoin = picked?.startsWith('join:') ? placed.findIndex(f => f.pid && `join:${f.pid}` === picked) : -1;
  const clip = tl.media.find(m => `m-${m.key}` === picked);
  /** nothing selected: transitions go where the white line is nearest */
  const nearJoin = useClock(clock, c => {
    let k = -1, best = Infinity;
    placed.slice(0, -1).forEach((f, i) => { const g = placed[i + 1]; const d = Math.abs(g.at + (f.join?.d || 0) / 2 - c.t); if (f.pid && g.pid && d < best) { best = d; k = i; } });
    return k;
  });
  const scene = trying && !talk ? tryTool(trying.tool, { frames: placed, overs, layers: tl.layers, master: tl.master, total: tlTotal }, picked, placed[pickedJoin >= 0 ? pickedJoin : pickedFrame ? placed.indexOf(pickedFrame) : nearJoin]?.pid, trying.t) : null;
  const sceneFrom = scene?.from ?? -1, sceneTo = scene?.to ?? -1;
  useEffect(() => {
    if (!trying || sceneFrom < 0) return;
    tryClock.playLoop(sceneFrom, sceneTo);
    return () => tryClock.pause();
  }, [trying, sceneFrom, sceneTo, tryClock]);
  const fxOf = (id: string | null) => (id === null ? tl.master : tl.layers.find(l => l.id === id)?.fx || tl.fx?.[id]);
  const pickedPart = partPick && partPick.slice(0, partPick.lastIndexOf('|')) === (picked || 'reel') ? partsOf(fxOf(picked)).find(p => `${picked || 'reel'}|${p.key}` === partPick) : undefined;
  const snap = (): Snap => ({ tl, edits, skip, shotSizes, filmTrailers });
  const putBack = (x: Snap) => { setTl(x.tl); setEdits(x.edits); setSkip(x.skip); setShotSizes(x.shotSizes); setFilmTrailers(x.filmTrailers); setPicked(null); if (x.cards) putCard(x.cards); if (x.sound) { setMode(x.sound.mode); setTrackId(x.sound.trackId); setSound(x.sound.sound); setStart(x.sound.start); if (x.sound.volume !== undefined) setVolume(x.sound.volume); if (sig.on !== x.sound.sig) setSig({ on: x.sound.sig }); } };
  const soundNow = () => ({ mode, trackId, sound, sig: sig.on, start, volume });
  /** call before every change */
  /** while one apply runs several steps, one Undo takes them all back */
  const oneStep = useRef(false);
  /** a video of you was just added: offer to arrange the Reel around what you say */
  const [offer, setOffer] = useState(false);
  const remember = (withCards?: unknown) => { if (oneStep.current) return; const x = { ...snap(), cards: cardPart || withCards === true ? bookends.current?.state?.() : undefined, sound: withCards === true ? soundNow() : undefined }; setPast(p => [...p.slice(-59), x]); setFuture([]); setShowPlan(true); };
  const undo = past.length ? () => { const x = { ...snap(), cards: past[past.length - 1].cards && bookends.current?.state?.(), sound: past[past.length - 1].sound && soundNow() }; putBack(past[past.length - 1]); setPast(p => p.slice(0, -1)); setFuture(f => [...f, x]); } : null;
  const redo = future.length ? () => { const x = { ...snap(), cards: future[future.length - 1].cards && bookends.current?.state?.(), sound: future[future.length - 1].sound && soundNow() }; putBack(future[future.length - 1]); setFuture(f => f.slice(0, -1)); setPast(p => [...p, x]); } : null;
  const setLayer = (id: string, p: Partial<Layer>) => setTl(t => ({ ...t, layers: t.layers.map(l => (l.id === id ? { ...l, ...p } : l)) }));
  const setClip = (key: string, p: Partial<MediaClip>) => setTl(t => ({ ...t, media: t.media.map(m => (m.key === key ? { ...m, ...p } : m)) }));
  const putOrder = (ids: string[]) => setEdits(e => ({ ...e, order: ids }));
  /** your videos into the main track at place `at` */
  const insertMain = (clips: MediaClip[], at: number) => {
    const ids = [...editIds];
    ids.splice(Math.max(0, Math.min(at, ids.length)), 0, ...clips.map(c => `m-${c.key}`));
    setTl(t => ({ ...t, media: [...t.media, ...clips] }));
    putOrder(ids);
    setPicked(`m-${clips[0].key}`);
  };
  /** the place right after the piece under the white line */
  const afterLine = () => {
    const movable = placed.filter(f => f.id);
    if (!movable.length) return 0;
    const k = movable.findIndex(f => clock.t < f.at + f.secs);
    return k < 0 ? movable.length : clock.t <= movable[k].at + 0.02 ? k : k + 1;
  };
  const dropOn = async ({ item, part }: Dropped, row: 'main' | 'over' | 'sound', to: number, parts = part ? [part] : undefined) => {
    setErr(null);
    // a cut or a phone file becomes the timeline's own copy first (it would expire); some sounds don't know their length yet
    const x = item.from === 'cut' || item.from === 'phone' || (!item.secs && (item.kind === 'sound' || item.kind === 'video')) ? await call<MediaItem>('/reel-media/use', { body: { ref: item.ref } }).then(u => ({ ...u, from: item.from })) : item;
    const now = fresh.current!;
    now.remember();
    if (x.kind === 'video' && x.hasAudio && x.from !== 'trailer' && !x.film && !parts && x.secs >= 8 && row !== 'sound') setOffer(true);
    if (row === 'main' && x.kind === 'video') { now.insertMain((parts || [undefined]).map(p => clipFrom(x, p)), to); return; }
    // a picture on the main track is a piece of its own, not something on top
    if (row === 'main' && x.kind === 'image') { now.insertMain([stillFrom(x)], to); return; }
    let at = row === 'main' ? now.timeOf(to) : to;
    const list = (parts || [undefined]).map(p => { const l = layerFrom(x, at, p); const left = Math.round((now.end - at) * 100) / 100; if (left >= 1 && l.len > left) l.len = left; at += l.len; return row === 'sound' && x.kind === 'video' && x.hasAudio ? { ...l, row: 'sound' as const, kind: 'sound' as const, duck: false } : l; });
    setTl(t => ({ ...t, layers: [...t.layers, ...list] }));
    setPicked(list[0].id);
  };
  /** the block that gets another file: same place, same length, same effects */
  const [swap, setSwap] = useState<string | null>(null);
  const swapWith = async (item: MediaItem, part?: { start: number; end: number }) => {
    const x = item.from === 'cut' || item.from === 'phone' ? await call<MediaItem>('/reel-media/use', { body: { ref: item.ref } }) : item;
    const c = clipFrom(x, part), f = placed.find(p => p.id === swap), l = tl.layers.find(p => p.id === swap);
    const fx = (v?: Fx) => { const n = { ...v }; delete n.keys; return n; };
    remember(); setSwap(null);
    if (l) setLayer(l.id, { ref: c.ref, name: c.name, start: c.start, dur: c.dur, hasAudio: c.hasAudio, len: Math.min(l.len, c.dur - c.start || l.len), fx: fx(l.fx) });
    else if (f) replacePiece(f, [{ clip: { ...c, end: Math.min(c.dur, c.start + f.secs * unitOf(f.fx)) }, fx: fx(f.fx) }], 0);
  };
  const addFromTray = (item: MediaItem, where: 'main' | 'over', parts?: Array<{ start: number; end: number }>) => (swap && item.kind === 'video' ? swapWith(item, parts?.[0]).catch(e => setErr((e as Error).message)) : dropOn({ item }, where, where === 'main' ? afterLine() : clock.t >= tlTotal - 0.1 ? 0 : clock.t, parts));
  const timeOf = (place: number) => { const m = placed.filter(f => f.id); return m[place]?.at ?? tlTotal; };
  /** the newest of these, for things that finish later (a copy being made) */
  const fresh = useRef<{ remember: typeof remember; insertMain: typeof insertMain; timeOf: typeof timeOf; hasClip: (key: string) => boolean; end: number } | null>(null);
  useEffect(() => { fresh.current = { remember, insertMain, timeOf, hasClip: key => tl.media.some(m => m.key === key), end: tlTotal }; });

  const moveMain = (id: string, to: number) => { remember(); const ids = editIds.filter(x => x !== id); ids.splice(Math.max(0, Math.min(to, ids.length)), 0, id); putOrder(ids); };
  const pieceSecs = (id: string, v: number) => setEdits(e => ({ ...e, secs: { ...e.secs, [id]: Math.round(Math.max(0.1, Math.min(15, v)) * 100) / 100 } }));
  const setOwnSize = (key: string, v: string) => setShotSizes(m => { const n = { ...m }; if (v) n[key] = v; else delete n[key]; return n; });
  /** `f` = the piece as it was when the drag began */
  const trimMain = (f: Placed, how: 'l' | 'r', dx: number) => {
    if (f.mediaKey) {
      const m = tl.media.find(c => c.key === f.mediaKey);
      if (!m) return;
      if (m.still) { pieceSecs(f.id!, how === 'r' ? f.secs + dx : f.secs - dx); return; }
      if (f.fx?.still) { if (how === 'r') setTl(t => ({ ...t, fx: putIn(t.fx, f.id!, mixFx(f.fx, { still: Math.round(Math.max(0.04, Math.min(15, f.secs + dx)) * 100) / 100 })) })); return; }
      // a faster clip uses up more of its file per second; backwards, its ends are swapped
      const d = dx / unitOf(f.fx);
      setClip(m.key, f.fx?.reverse ? dragPart(f.video!, how === 'l' ? 'r' : 'l', -d, m.dur) : dragPart(f.video!, how, d, m.dur));
      return;
    }
    if (f.shot) {
      const { film, k } = f.shot;
      const t = filmTrailers[film];
      if (!t?.clips[k]) return;
      const was = { start: f.video!.start, end: f.video!.start + f.secs };
      const part = dragPart(was, how, dx, how === 'r' ? Math.min(t.duration, was.start + 10) : t.duration, 0.4);
      const own = shotSizes[shotKey(film, t.clips[k].start)];
      if (own && part.start !== t.clips[k].start) setShotSizes(m => { const n = { ...m }; delete n[shotKey(film, t.clips[k].start)]; n[shotKey(film, part.start)] = own; return n; });
      setFilmTrailers(v => ({ ...v, [film]: { ...v[film], clips: v[film].clips.map((c, i) => (i === k ? { ...c, ...part } : c)) } }));
      return;
    }
    if (f.id && how === 'r') pieceSecs(f.id, f.secs + dx);
  };
  /** pictures and shots taken out. A post slide is unticked, unless other halves of it stay */
  const dropPictures = (ids: string[]) => {
    const gone = new Set(ids);
    const slides = ids.filter(id => /^p\d+(~|$)/.test(id) && editIds.every(x => baseId(x) !== baseId(id) || gone.has(x))).map(baseId);
    const whole = new Set(slides);
    const names = slides.map(id => labels[Number(id.slice(1))]).filter(Boolean);
    if (slides.length) setSkip(v => new Set([...v, ...slides.map(id => Number(id.slice(1)))]));
    setEdits(e => ({ ...e, alone: e.alone?.filter(id => !ids.some(x => baseId(x) === id) && !names.some(l => sameFilm(l, storyInfo.films[Number(/^s(\d+)/.exec(id)?.[1])]?.title))), cuts: e.cuts?.filter(c => !whole.has(baseId(c.id))), removed: [...e.removed.filter(id => !whole.has(baseId(id))), ...ids.filter(id => !whole.has(baseId(id)))] }));
  };
  /** the selected blocks: the one whose settings show, and the others (Ctrl / Shift + click) */
  const group = picked ? [picked, ...more.filter(x => x !== picked)] : [];
  /** several selected: the blocks on top, your clips and pieces of the main track go; the post's slides are left out */
  const removeGroup = () => {
    remember();
    const ids = new Set(group);
    setTl(t => ({ ...t, layers: t.layers.filter(l => !ids.has(l.id)), media: t.media.filter(m => !ids.has(`m-${m.key}`)) }));
    dropPictures(group.filter(id => editIds.includes(id) && !id.startsWith('m-')));
    setPicked(null); setMore([]);
  };
  /** Ctrl / Shift + click: one more selected, or one less */
  const pick = (id: string | null, add?: boolean) => {
    if (add && id && picked) {
      if (id === picked) { setPicked(more[0] ?? null); setMore(m => m.slice(1)); }
      else setMore(m => (m.includes(id) ? m.filter(x => x !== id) : [...m, id]));
      return;
    }
    setMore([]);
    setPicked(id);
  };
  const copyGroup = () => {
    const layers = tl.layers.filter(l => group.includes(l.id));
    const clips = group.flatMap(id => { const f = placed.find(x => x.id === id && x.video); const c = f && ownClip(f); return c ? [{ clip: c, fx: f!.fx }] : []; });
    if (layers.length || clips.length) setBoard({ layers, clips });
  };
  const paste = () => {
    if (!board) return;
    remember();
    const first = Math.min(...board.layers.map(l => l.at));
    const at = clock.t >= tlTotal - 0.1 ? 0 : clock.t;
    const layers = board.layers.map(l => ({ ...l, id: newKey(), at: Math.round((at + l.at - first) * 100) / 100 }));
    if (layers.length) setTl(t => ({ ...t, layers: [...t.layers, ...layers] }));
    if (board.clips.length) {
      const list = board.clips.map(x => ({ ...x, clip: { ...x.clip, key: newKey() } }));
      insertMain(list.map(x => x.clip), afterLine());
      setTl(t => ({ ...t, fx: { ...t.fx, ...Object.fromEntries(list.filter(x => x.fx).map(x => [`m-${x.clip.key}`, x.fx!])) } }));
    }
    setPicked(layers[0]?.id ?? null); setMore(layers.slice(1).map(l => l.id));
  };
  const setMarks = (marks: number[]) => { remember(); setTl(t => ({ ...t, marks })); };
  const addMark = () => setMarks([...(tl.marks || []).filter(m => Math.abs(m - clock.t) > 0.05), Math.round(clock.t * 100) / 100].sort((a, b) => a - b));
  const toggleRow = (row: RowName, what: 'lock' | 'off') => {
    remember();
    setTl(t => { const list = t.rows?.[what] || []; return { ...t, rows: { ...t.rows, [what]: list.includes(row) ? list.filter(x => x !== row) : [...list, row] } }; });
  };
  const removePicked = () => {
    if (more.length && picked) { removeGroup(); return; }
    if (pickedPart) { remember(); putFx(pickedPart.clear); setPartPick(null); return; }
    if (!picked) return;
    remember();
    if (pickedJoin >= 0) { setJoin(placed[pickedJoin].pid!, CUT); return; }
    if (layer) setTl(t => ({ ...t, layers: t.layers.filter(l => l.id !== picked) }));
    else if (clip) setTl(t => ({ ...t, media: t.media.filter(m => m.key !== clip.key) }));
    else if (card) cardOff();
    else if (picked === 'title') setFinale({ title: false });
    else if (pickedFrame) {
      dropPictures([picked]);
    }
    setPicked(null);
  };
  const setJoin = (pid: string, j: Join) => setTl(t => ({ ...t, joins: { ...t.joins, [pid]: j } }));
  /** a film's trailer shot as a clip of its own (its speed, splitting it) */
  const ownClip = (f: Placed): MediaClip | undefined => {
    if (f.mediaKey) return tl.media.find(m => m.key === f.mediaKey);
    const film = f.shot && filmTrailers[f.shot.film];
    return film && f.video ? { key: newKey(), ref: `trl:${film.id}`, name: f.shot!.film, start: f.video.start, end: f.video.start + f.secs, dur: film.duration, hasAudio: !!film.hasAudio, volume: trailerVol, size: f.video.fill ? 'fill' : String(f.video.zoom || 1), duck: false } : undefined;
  };
  /** one piece becomes these clips, in its place, with its transition after the last */
  const replacePiece = (f: Placed, list: Array<{ clip: MediaClip; fx?: Fx }>, pick: number) => {
    const old = f.id!;
    const names = list.map(p => `m-${p.clip.key}`);
    setTl(t => {
      const fxs = without(t.fx, old);
      const after = t.joins?.[old];
      const js = without(t.joins, old);
      list.forEach((p, i) => { if (p.fx) fxs[names[i]] = p.fx; if (i < list.length - 1) js[names[i]] = CUT; else if (after) js[names[i]] = after; });
      return { ...t, media: [...t.media.filter(m => m.key !== f.mediaKey), ...list.map(p => p.clip)], fx: fxs, joins: js };
    });
    setEdits(e => ({ ...e, order: editIds.flatMap(x => (x === old ? names : [x])), removed: f.mediaKey ? e.removed : [...e.removed, old] }));
    setPicked(names[pick]);
  };
  /** the video piece under the white line (the selected one first) and the moment of its file there */
  const atLine = () => {
    const t = clock.t;
    const f = pickedFrame?.video ? pickedFrame : placed.find(x => x.id && x.video && t > x.at && t < x.at + x.secs);
    const base = f && t > f.at && t < f.at + f.secs ? ownClip(f) : undefined;
    return f && base ? { f, base, off: t - f.at, pos: Math.round(sourceAt(base.start, base.end, f.fx, t - f.at).pos * 1000) / 1000 } : null;
  };
  const canSplit = !!layer || placed.some(f => f.id);
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  /** `n` pictures of the video in seconds (rounded down, so it's never one too many) */
  const pics = (n: number) => Math.floor((n / fps) * 1000 + 1e-6) / 1000;
  /** a block cut at these moments (seconds from its start); `pick` = the part that's selected then */
  const chop = (b: Layer | Placed, len: number, at: number[], pick: number) => {
    const from = [0, ...at], lens = from.map((s, i) => r3((at[i] ?? len) - s));
    const fxs: Array<Fx | undefined> = [];
    let rest = b.fx;
    at.forEach((_, i) => { const [x, y] = splitFx(rest, lens[i], r3(len - from[i])); fxs.push(x); rest = y; });
    fxs.push(rest);
    setErr(null);
    remember();
    if ('row' in b) {
      const list = from.map((s, i): Layer => ({ ...b, id: i ? newKey() : b.id, at: r3(b.at + s), start: i ? (b.dur ? r3(layerSource(b, s).pos) : 0) : b.start, len: lens[i], fx: fxs[i] }));
      setTl(v => ({ ...v, layers: v.layers.flatMap(l => (l.id === b.id ? list : [l])) }));
      setPicked(list[pick].id);
      return;
    }
    const base = (b.video || b.pic) && ownClip(b);
    if (base?.still) { replacePiece(b, lens.map((n, i) => ({ clip: { ...base, key: newKey(), end: n }, fx: fxs[i] })), pick); return; }
    if (base) {
      const pos = at.map(s => r3(sourceAt(base.start, base.end, b.fx, s).pos));
      const [a, z] = b.fx?.reverse ? ['end', 'start'] as const : ['start', 'end'] as const;
      replacePiece(b, from.map((_, i) => ({ clip: { ...base, key: newKey(), ...(b.fx?.still ? {} : { ...(i ? { [a]: pos[i - 1] } : {}), ...(i < at.length ? { [z]: pos[i] } : {}) }) }, fx: fxs[i] })), pick);
      return;
    }
    const old = b.id!;
    const ids = from.map((_, i) => (i ? `${baseId(old)}~${newKey()}` : old));
    setTl(v => {
      const after = v.joins?.[old];
      const joins = { ...v.joins };
      ids.forEach((id, i) => { if (i < ids.length - 1) joins[id] = CUT; else if (after) joins[id] = after; });
      const mine = v.art?.[old];
      const fit = v.fits?.[old];
      return { ...v, fx: { ...v.fx, ...Object.fromEntries(ids.map((id, i) => [id, fxs[i]!])) }, joins, ...(fit ? { fits: { ...v.fits, ...Object.fromEntries(ids.map(id => [id, fit])) } } : {}), ...(mine ? { art: { ...v.art, ...Object.fromEntries(ids.map(id => [id, mine])) } } : {}) };
    });
    setEdits(e => ({ ...e, cuts: [...(e.cuts || []), ...ids.slice(1).map((id, i) => ({ id, of: ids[i] }))], secs: { ...e.secs, ...Object.fromEntries(ids.map((id, i) => [id, lens[i]])) }, order: editIds.flatMap(x => (x === old ? ids : [x])) }));
    setPicked(ids[pick]);
  };
  /** the one picture under the white line becomes a block of its own, selected, with the Edit panel open */
  const oneFrame = () => {
    const t = clock.t;
    const on = (at: number, len: number) => t >= at - 0.001 && t <= at + len + 0.001;
    const b = layer && on(layer.at, layer.len) ? layer : pickedFrame?.id && on(pickedFrame.at, pickedFrame.secs) ? pickedFrame : placed.filter(x => on(x.at, x.secs)).pop();
    if (!b) { setErr('Put the white line on the frame you want to edit.'); return; }
    if (!('row' in b) && !b.id) { setErr('The cover, the ending and the finale’s title are edited as a whole. Pick a frame on a slide or a video.'); return; }
    const len = 'row' in b ? b.len : b.secs;
    const n = Math.max(1, Math.round(len * fps));
    const k = Math.max(0, Math.min(n - 1, Math.floor((t - b.at) * fps + 0.1)));
    clock.pause();
    if (n > 1) chop(b, len, [...(k ? [pics(k)] : []), ...(k < n - 1 ? [pics(k + 1)] : [])], k ? 1 : 0);
    else { setErr(null); setPicked(b.id!); }
    clock.seek(b.at + (k + 0.5) / fps);
    setMore([]); setPartPick(null); setShowPlan(true); setTab('edit');
    if ('row' in b && b.kind === 'text') setFxTab('text');
  };
  /**
   * What is under the white line becomes two: any block on top, a slide, a story, your video, a trailer shot. The cut
   * falls on a picture of the video, so a half can be as short as one picture, and nothing jumps where it was cut.
   */
  const split = () => {
    const t = clock.t;
    /** the picture of the video at that moment (rounded down, so it's never one too many) */
    const grid = (v: number) => Math.floor((Math.round(v * fps) / fps) * 1000 + 1e-6) / 1000;
    const one = 1 / fps;
    /** where to cut a block: at least one picture on each side; null = there's only one picture */
    const cutIn = (at: number, len: number) => (Math.round(len * fps) < 2 ? null : grid(Math.max(at + one, Math.min(at + len - one, t))));
    const tooShort = 'This is a single picture of the video already: it can’t be shorter.';
    if (layer) {
      if (t < layer.at - 0.001 || t > layer.at + layer.len + 0.001) { setErr('The white line isn’t on the selected block. Move it there, or click the block you want to split.'); return; }
      const at = cutIn(layer.at, layer.len);
      if (at === null) { setErr(tooShort); return; }
      chop(layer, layer.len, [r3(at - layer.at)], 1);
      return;
    }
    const on = (x: Placed) => t >= x.at - 0.001 && t <= x.at + x.secs + 0.001;
    const f = pickedFrame?.id && on(pickedFrame) ? pickedFrame : placed.filter(x => on(x)).pop();
    if (!f) { setErr('Put the white line on the piece you want to split.'); return; }
    if (!f.id) { setErr('The cover, the ending and the finale’s title can’t be split. Put the white line on a slide or a video.'); return; }
    if (Math.round(f.secs * fps) < 2) { setErr(tooShort); return; }
    chop(f, f.secs, [grid(Math.max(one, Math.min(f.secs - one, t - f.at)))], 1);
  };
  /** the picture under the white line stands still for a second */
  const freezeHere = () => {
    const hit = atLine();
    if (!hit || hit.f.fx?.still) { setErr('Put the white line inside a video to freeze it.'); return; }
    setErr(null);
    remember();
    const { f, base, pos } = hit;
    const start = Math.max(0, Math.min(pos, base.dur - 0.25));
    const fx = mixFx(f.fx, { keys: undefined, part: undefined });
    const still = { clip: { ...base, key: newKey(), start, end: start + 0.2, hasAudio: false, duck: false }, fx: { ...lookOf(f.fx), still: 1 } };
    const a = { ...base, key: newKey(), end: pos }, b = { ...base, key: newKey(), start: pos };
    const [x, y] = f.fx?.reverse ? [b, a] : [a, b];
    const list = [...(hit.off > 0.3 ? [{ clip: x, fx }] : []), still, ...(f.secs - hit.off > 0.3 ? [{ clip: y, fx }] : [])];
    replacePiece(f, list, list.indexOf(still));
  };
  /** what the Edit panel changes: the selected block, or the whole Reel */
  const putFxOn = (id: string | null, p: Partial<Fx>) => {
    if (id === null) { setTl(t => ({ ...t, master: mixFx(t.master, p) })); return; }
    if (tl.layers.some(l => l.id === id)) { setTl(t => ({ ...t, layers: t.layers.map(l => (l.id === id ? layerFx(l, p) : l)) })); return; }
    const f = placed.find(x => x.id && x.id === id);
    if (f?.shot && Object.keys(p).some(k => TIME_KEYS.includes(k))) { const c = ownClip(f); if (c) replacePiece(f, [{ clip: c, fx: mixFx(f.fx, p) }], 0); return; }
    setTl(t => ({ ...t, fx: putIn(t.fx, id, mixFx(t.fx?.[id], p)) }));
  };
  const putFx = (p: Partial<Fx>) => putFxOn(layer ? layer.id : pickedOver ? pickedOver.sel : pickedFrame ? pickedFrame.pid! : null, p);
  /** a part of the open slide changed (null = as it was) */
  const putPart = (id: string, key: string, was: string, c: PartEdit | null) => setTl(t => {
    const mine: Art = { ...t.art?.[id] };
    if (c) mine[key] = Object.fromEntries(Object.entries({ ...mine[key], ...c, was }).filter(([, v]) => v !== undefined)) as PartEdit;
    else delete mine[key];
    return { ...t, art: { ...t.art, [id]: mine } };
  });
  const partKey = partOn && open?.id === partOn.id ? partOn.key : null;
  /** a block was clicked: everything that can be changed on it opens */
  const openEdit = (id: string) => {
    const f = placed.find(x => (x.id || x.pid) === id), l = tl.layers.find(x => x.id === id);
    const o = overs.find(x => x.sel === id) || placed.find(x => x.sel === id && !x.pid);
    if (o && !f?.pid) {
      if (clock.t < o.at || clock.t >= o.at + o.secs) { clock.pause(); clock.seek(o.at + Math.min(o.secs / 2, 0.7)); }
      setFxTab(o.ak ? 'parts' : 'looks'); setTab('edit');
      return;
    }
    if (!f?.pid && !l) return;
    const at = f?.at ?? l!.at, len = f?.secs ?? l!.len;
    if (clock.t < at || clock.t >= at + len) { clock.pause(); clock.seek(at + Math.min(len / 2, 0.7)); }
    const was = tab === 'edit' && picked && !picked.startsWith('join:');
    if (!was || fxTab === 'transition') setFxTab(l ? (l.kind === 'text' ? 'text' : l.kind === 'sound' ? 'sound' : l.kind === 'adjust' ? 'looks' : 'place') : f!.ak && designs[f!.ak] !== null ? 'parts' : 'place');
    setTab('edit');
  };
  /** what a drag in the preview began with */
  const held = useRef<{ what: Hold; id: string; key: string; was: string; part: PartEdit; fx?: Fx; at: number; len: number; text?: number } | null>(null);
  const holdOn = (what: Hold, key?: string) => {
    const l = what === 'layer' ? tl.layers.find(x => x.id === key) : undefined;
    const f = l ? undefined : pickedFrame || (pickedOver && { ...pickedOver, pid: pickedOver.sel });
    if (!l && !f) return;
    remember();
    const from = l || f!, len = l ? l.len : f!.secs;
    held.current = { what, id: l ? l.id : f!.pid!, key: key || '', was: slideParts?.find(p => p.key === key)?.was || '', part: (what === 'part' && tl.art?.[f!.pid!]?.[key!]) || {}, fx: from.fx, at: Math.max(0, Math.min(len, clock.t - from.at)), len, text: l?.kind === 'text' ? l.textSize || 84 : undefined };
  };
  const pullOn = (p: Pull) => {
    const h = held.current;
    if (!h) return;
    const pose = placeOf(h.fx, h.at, h.len);
    if (h.what === 'part') {
      const e = h.part;
      if (p.how === 'size') putPart(h.id, h.key, h.was, { s: Math.max(0.05, Math.min(8, (e.s ?? 1) * p.k)) });
      else if (p.how === 'turn') putPart(h.id, h.key, h.was, { r: Math.round((e.r || 0) + p.deg) });
      else {
        // how many pixels of the slide the preview is wide, and the block's own size and turn
        const wide = Math.max(1080, (sizeOf.w / sizeOf.h) * (sizeOf.h / sizeOf.w > 1.7 ? 1920 : 1440));
        const a = (-pose.r * Math.PI) / 180, x = (p.x * wide) / pose.s, y = (p.y * wide * sizeOf.h) / sizeOf.w / pose.s;
        putPart(h.id, h.key, h.was, { x: Math.round((e.x || 0) + x * Math.cos(a) - y * Math.sin(a)), y: Math.round((e.y || 0) + x * Math.sin(a) + y * Math.cos(a)) });
      }
      return;
    }
    if (p.how === 'size' && h.text) { setLayer(h.id, { textSize: Math.round(Math.max(20, Math.min(260, h.text * p.k))) }); return; }
    // near the middle or straight, it snaps
    const snapTo = (v: number, near: number) => (Math.abs(v) < near ? 0 : v);
    putFxOn(h.id, placedAt(h.fx, h.at, h.len, p.how === 'move' ? { x: snapTo(pose.x + p.x, 0.012), y: snapTo(pose.y + p.y, 0.008) } : p.how === 'size' ? { s: Math.max(0.05, Math.min(8, pose.s * p.k)) } : { r: snapTo(Math.round(pose.r + p.deg), 3) }));
  };
  const addLayer = (l: Layer) => { setTl(t => ({ ...t, layers: [...t.layers, l] })); setPicked(l.id); };
  /** an effect taken off its block: alone, over any part of the Reel */
  const freePart = (owner: string, p: FxPart, at: number, len: number) => { putFxOn(owner === 'reel' ? null : owner, p.clear); addLayer({ ...adjustLayer(at, len), fx: { ...p.free } }); setPartPick(null); setTab('edit'); setFxTab(p.tab); };
  const styled = (d: TextDesign, at: number): Layer => ({ ...textLayer(Math.min(at, Math.max(0, tlTotal - 2.5))), style: d.style, look: d.look, words: d.words, cine: d.cine, ...(d.cine && cineOf(d.cine)?.for === 'name' ? { text: 'NAME\nWho they are', textSize: 58, len: 4, box: { x: 0.05, y: 0.68, w: 0.7, h: 0.12 } } : {}), fx: d.enter ? { enter: d.enter } : undefined });
  const addStyled = (d: TextDesign, at: number) => { remember(); addLayer(styled(d, at)); setTab('edit'); setFxTab('text'); };
  /** a tool from the Edit panel dropped on the timeline */
  const dropTool = (tool: Tool, { owner, join, at }: { owner?: string; join?: string; at: number }) => {
    setErr(null);
    const kind = kindOf(tool);
    if (kind === 'join') {
      if (!join) { setErr('A transition needs two pieces next to each other on the main track.'); return; }
      remember(); setJoin(join, tool.join!); setPicked(`join:${join}`); setTab('edit'); setFxTab('transition');
      const k = placed.findIndex(f => f.pid === join);
      clock.pause(); clock.seek(Math.max(0, placed[k + 1].at - 0.3));
      return;
    }
    const onLayer = tl.layers.find(l => l.id === owner);
    if (kind === 'text') {
      const d = tool.text!;
      if (!onLayer) { addStyled(d, at); return; }
      remember();
      setTl(t => ({ ...t, layers: t.layers.map(l => (l.id === owner ? { ...l, style: d.style, look: d.look, words: d.words, timing: d.words === 'type' ? undefined : l.timing, fx: mixFx(l.fx, { enter: d.enter }) } : l)) }));
      setPicked(onLayer.id); setTab('edit'); setFxTab('text');
      return;
    }
    const inside = (b: { at: number }, len: number) => at >= b.at && at < b.at + len;
    const f = placed.find(x => x.pid && x.sel === owner);
    let on: string | undefined;
    let tabTo: ProTab;
    if (kind === 'top') {
      const ok = (l: Layer) => l.kind !== 'sound' && l.kind !== 'adjust';
      const moves = !!(tool.fx!.enter || tool.fx!.leave || tool.fx!.loop);
      on = (onLayer && ok(onLayer) ? onLayer : undefined)?.id || (moves ? overs.find(o => o.sel === owner)?.sel : undefined) || tl.layers.find(l => ok(l) && inside(l, l.len))?.id;
      tabTo = moves ? 'animate' : 'cutout';
      if (!on) { setErr(`“${tool.name}” works on a text, GIF, picture or video lying on top. Drop it on one.`); return; }
    } else if (kind === 'sound') {
      const g = f || placed.find(x => x.pid && inside(x, x.secs));
      on = onLayer?.hasAudio ? onLayer.id : g?.id && ownClip(g)?.hasAudio ? g.id : undefined;
      tabTo = 'sound';
      if (!on) { setErr(`“${tool.name}” changes a sound. Drop it on a video or sound with something to hear.`); return; }
    } else if (kind === 'speed') {
      const g = f || placed.find(x => x.pid && inside(x, x.secs));
      on = onLayer?.kind === 'video' ? onLayer.id : g?.id && g.video ? g.id : undefined;
      tabTo = 'speed';
      if (!on) { setErr(`“${tool.name}” works on a video. Drop it on one.`); return; }
    } else {
      on = onLayer && !['sound', 'text'].includes(onLayer.kind) ? onLayer.id : overs.some(o => o.sel === owner) ? owner : f?.pid;
      tabTo = tool.fx!.effects ? 'effects' : tool.fx!.move ? 'animate' : 'looks';
      if (!on) {
        const from = Math.max(0, Math.min(at, tlTotal - 0.5));
        remember(); addLayer({ ...adjustLayer(from, Math.round(Math.min(2, tlTotal - from) * 100) / 100), fx: mixFx(undefined, tool.fx!) });
        setTab('edit'); setFxTab(tabTo);
        return;
      }
    }
    remember();
    setPicked(on);
    putFxOn(on, withTool(fxOf(on), tool.fx!));
    setTab('edit'); setFxTab(tabTo);
  };
  const everyPiece = (fx?: Fx) => { remember(); const empty = Object.fromEntries(LOOK_KEYS.map(k => [k, undefined])); setTl(t => { let n = t.fx; for (const id of mainPieces.filter(f => !f.pid!.startsWith('fz-')).map(f => f.pid!)) n = putIn(n, id, mixFx(n?.[id], { ...empty, ...lookOf(fx) })); return { ...t, fx: n }; }); };
  const trimTo = (how: 'l' | 'r') => {
    const t = clock.t;
    const b = layer || pickedFrame;
    const len = layer ? layer.len : pickedFrame?.secs || 0;
    if (!b || t <= b.at + 0.05 || t >= b.at + len - 0.05) { setErr('Put the white line inside the block first.'); return; }
    setErr(null);
    remember();
    const dx = how === 'l' ? t - b.at : t - b.at - len;
    if (layer) setLayer(layer.id, dragLayer(layer, how, dx)); else trimMain(pickedFrame!, how, dx);
  };
  /** its sound as a block of its own */
  const detach = () => {
    const f = pickedFrame;
    const c = f && ownClip(f);
    if (!f || !c) return;
    remember();
    const l: Layer = { ...textLayer(f.at), row: 'sound', kind: 'sound', name: `${c.name} (sound)`, text: undefined, look: undefined, ref: c.ref, start: c.start, dur: c.dur, len: Math.round((c.end - c.start) * 100) / 100, hasAudio: true, volume: c.volume, duck: c.duck, fx: mixFx(undefined, { voice: f.fx?.voice, pan: f.fx?.pan, fadeIn: f.fx?.fadeIn, fadeOut: f.fx?.fadeOut }) };
    if (f.mediaKey) setClip(f.mediaKey, { volume: 0 }); else replacePiece(f, [{ clip: { ...c, volume: 0 }, fx: f.fx }], 0);
    setTl(t => ({ ...t, layers: [...t.layers, l] }));
    setPicked(l.id);
  };
  const duplicate = () => {
    if (layer) { remember(); const l = { ...layer, id: newKey(), at: Math.round((layer.at + layer.len) * 100) / 100 }; setTl(t => ({ ...t, layers: [...t.layers, l] })); setPicked(l.id); return; }
    const c = (pickedFrame?.video || pickedFrame?.pic) && ownClip(pickedFrame);
    if (!c) return;
    remember();
    const n = { ...c, key: newKey(), ...(c.still ? { end: pickedFrame.secs } : {}) };
    const fx = pickedFrame.fx;
    insertMain([n], editIds.indexOf(pickedFrame.id!) + 1);
    if (fx) setTl(t => ({ ...t, fx: { ...t.fx, [`m-${n.key}`]: fx } }));
  };
  /** your selected recording: closer to you, people behind you blurred, no grain, only your voice */
  const [cleaning, setCleaning] = useState<string | null>(null);
  const pickedVideo = layer?.kind === 'video' && !layer.auto && layer.row === 'over' ? layer.ref : pickedFrame?.video && !ownClip(pickedFrame)?.title ? ownClip(pickedFrame)?.ref : undefined;
  const cleanable = pickedVideo && !Object.values(filmTrailers).some(t => `trl:${t.id}` === pickedVideo) ? pickedVideo : null;
  const cleanPicked = async () => {
    const ref = cleanable;
    if (!ref || cleaning) return;
    setErr(null); setCleaning('Cleaning…');
    try {
      const d = await cleanVideo(ref, { zoom: true, blur: true, grain: true, voice: true }, (_, pct) => setCleaning(`Cleaning ${pct} %`));
      if (d.ref === ref) { setNote('This video is cleaned already.'); return; }
      remember();
      setTl(t => cleanTracks(t, new Map([[ref, d]])));
      setNote(`Your video is cleaned${d.did.length ? `: ${d.did.join(', ').toLowerCase()}` : ''}. Undo brings the recording back.`);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setCleaning(null); }
  };
  const addLayers = (list: Layer[]) => { if (!list.length) return; setTl(t => ({ ...t, layers: [...t.layers, ...list] })); };
  /** what is said in the selected block, as captions on the Text row */
  const writeCaptions = async () => {
    const src = proTarget.src;
    if (!src) return;
    const fx = proTarget.fx;
    const { at, len } = proTarget;
    const r = await call<{ words: Array<{ word: string; start: number; end: number }> }>('/reel-pro/words', { body: src });
    const list = captionsOf(r.words.map(w => ({ word: w.word, start: at + playAt(src.start, src.end, fx, w.start), end: at + playAt(src.start, src.end, fx, w.end) })).filter(w => w.start < at + len - 0.1));
    if (!list.length) throw new Error('No words were heard in that part.');
    fresh.current!.remember();
    addLayers(list);
  };
  const pasteCaptions = (text: string) => {
    const words = text.split(/\s+/).filter(Boolean);
    const from = clock.t >= tlTotal - 1 ? 0 : clock.t;
    const per = Math.min(0.38, Math.max(0.12, (tlTotal - from) / Math.max(1, words.length)));
    remember();
    addLayers(captionsOf(words.map((word, i) => ({ word, start: from + i * per, end: from + (i + 1) * per }))));
  };
  /* ───── music and edit together ───── */
  /** what is heard now, in the Reel's time */
  const heardNow = usesMusic && heard1 && heard1.src === previewSrc ? heard1.h : null;
  const beatAt = beatsIn(heardNow, start, lead, tlTotal, hush);
  const shownBeats = beatAt.map(b => b.t);
  const pulsing = !!tl.beat?.pulse;
  const pulses = pulsing ? strongBeats(beatAt, 0.45).map(b => b.t) : [];
  /** the edit follows the music: another track or start is listened to by itself */
  const follows = !!(tl.beat?.pulse || tl.beat?.extras) && usesMusic;
  useEffect(() => {
    if (!follows || !previewSrc) return;
    let on = true;
    listen(previewSrc).then(h => { if (on) setHeard1({ src: previewSrc, h }); }, () => undefined);
    return () => { on = false; };
  }, [follows, previewSrc]);
  const hear = async () => {
    if (!previewSrc) throw new Error('Choose music first.');
    setBeatMsg('Listening to the music…');
    const h = await listen(previewSrc).catch(() => { throw new Error('This music couldn’t be read.'); });
    setHeard1({ src: previewSrc, h });
    return h;
  };
  const readBeats = async () => {
    try { const n = beatsIn(await hear(), start, lead, tlTotal, hush).length; setBeatMsg(n ? `${n} beats found.` : 'No clear beat in this music.'); }
    catch (e) { setBeatMsg(e instanceof Error ? e.message : String(e)); }
  };
  const NO_BEAT = 'No clear beat in this music. Try another track.';
  /** the music stays: your cuts (and texts, stickers, the picture itself) go onto its beats */
  const fitEdit = async (w: MusicEditWish): Promise<string> => {
    setFitBusy('edit');
    setFits([]);
    try {
      const list = beatsIn(await hear(), start, lead, Infinity, hush);
      if (list.length < 4) throw new Error(NO_BEAT);
      remember();
      let at = mainPieces[0]?.at || 0;
      const newSecs: Record<string, number> = {};
      const parts: Record<string, Partial<MediaClip>> = {};
      const shotEnds: Array<{ film: string; k: number; end: number }> = [];
      const shifts: Array<{ from: number; by: number }> = [];
      let cuts = 0, hit = 0;
      mainPieces.forEach((f, i) => {
        const d = f.join?.d || 0;
        let secs = f.secs;
        shifts.push({ from: f.at, by: at - f.at });
        const m = tl.media.find(c => c.key === f.mediaKey);
        // your title video changes length only by you
        if (f.id && i < mainPieces.length - 1 && !f.fx?.still && !f.fx?.ramp && !m?.title) {
          const unit = unitOf(f.fx);
          const t = f.shot && filmTrailers[f.shot.film];
          const max = m ? (f.fx?.reverse ? m.end : m.dur - m.start) * unit : t ? Math.min(10, t.duration - f.video!.start) : 15;
          // a slide with words needs time to be read
          const read = tl.layers.some(l => !l.off && l.kind === 'text' && l.at >= f.at - 0.05 && l.at < f.at + f.secs - d);
          const min = Math.min(secs, Math.max(read ? 2.4 : f.video ? 0.5 : /^s\d/.test(f.id) ? 2 : 1.2, d / 0.45));
          const want = Math.min(max, Math.max(min, secs * (w.pace === 'fast' ? 0.6 : w.pace === 'slow' ? 1.5 : 1)));
          const b = beatFor(list.map(x => ({ ...x, t: x.t + d / 2 - at })), want, min, max, 1.2);
          cuts++;
          if (b !== null) {
            hit++;
            secs = Math.round(b * 100) / 100;
            if (m) parts[m.key] = f.fx?.reverse ? { start: Math.round((m.end - secs / unit) * 100) / 100 } : { end: Math.round((m.start + secs / unit) * 100) / 100 };
            else if (f.shot) shotEnds.push({ ...f.shot, end: f.video!.start + secs });
            else newSecs[f.id] = secs;
          }
        }
        at += secs - d;
      });
      // what you put on top yourself goes along with the piece under it, then onto a beat
      const move = (l: Layer): Layer => {
        if ((l.auto && l.auto.at === l.at && l.auto.len === l.len) || l.len >= tlTotal - 1) return l;
        const by = [...shifts].reverse().find(s => l.at >= s.from - 0.05)?.by || 0;
        const to = l.at + by;
        const next = w.extras && l.row !== 'fx' && !l.timing && !l.fx?.part ? hitOn(l, to, to + l.len, list, false) : to;
        return Math.abs(next - l.at) < 0.005 ? l : { ...l, at: Math.round(Math.max(0, next) * 100) / 100 };
      };
      setTl(t => ({ ...t, beat: w.extras || w.pulse || t.beat ? { extras: w.extras || t.beat?.extras, pulse: w.pulse || t.beat?.pulse } : undefined, layers: t.layers.map(move), media: t.media.map(x => (parts[x.key] ? { ...x, ...parts[x.key] } : x)) }));
      setEdits(e => ({ ...e, secs: { ...e.secs, ...newSecs } }));
      if (shotEnds.length) setFilmTrailers(v => { const n = { ...v }; for (const x of shotEnds) n[x.film] = { ...n[x.film], clips: n[x.film].clips.map((c, i) => (i === x.k ? { ...c, end: x.end } : c)) }; return n; });
      const text = cuts ? `${hit} of ${cuts} cut${cuts === 1 ? '' : 's'} on a beat. The Reel is about ${Math.round(at)} s now.` : 'Nothing to cut here yet.';
      setBeatMsg(text);
      return text;
    } catch (e) { const text = e instanceof Error ? e.message : String(e); setBeatMsg(text); return text; }
    finally { setFitBusy(null); }
  };
  /** the moments of your edit that want a beat, in seconds after the music starts */
  const hitsNow = (): Hit[] => {
    const quiet = JSON.parse(hush) as Array<[number, number]>;
    const loud = (t: number) => t >= lead && !quiet.some(([a, b]) => t > a - 0.05 && t < b - 0.05);
    return [
      ...mainPieces.slice(0, -1).map(f => ({ t: f.at + f.secs - (f.join?.d || 0) / 2, w: 1 })),
      // filled ones go onto the beats by themselves when the edit follows the music
      ...shownLayers.filter(l => !l.off && (l.row === 'text' || l.row === 'over') && !l.timing && !l.fx?.part && !(tl.beat?.extras && l.auto && l.auto.at === l.at) && l.auto?.id !== CREDITS).map(l => ({ t: l.at + hitDelay(l), w: 0.6 })),
    ].filter(x => loud(x.t)).map(x => ({ ...x, t: x.t - lead }));
  };
  const fitText = (f: { on: number; of: number; start: number }) => `${f.on} of ${f.of} cuts, texts and stickers on a beat. The music starts at ${f.start.toFixed(1)} s.`;
  /** your edit stays: the part of this music whose beats fall on it */
  const fitMusic = async () => {
    setFitBusy('music');
    try {
      const hits = hitsNow();
      if (!hits.length) throw new Error('No cuts yet for the music to follow.');
      const h = await hear();
      if (h.beats.length < 4) throw new Error(NO_BEAT);
      const { start: s } = bestStart(h, hits, tlTotal - lead);
      remember(true);
      setStart(s);
      setBeatMsg(fitText({ start: s, on: onBeat(h, hits, s), of: hits.length }));
    } catch (e) { setBeatMsg(e instanceof Error ? e.message : String(e)); }
    finally { setFitBusy(null); }
  };
  /** every free track of this mood, one after another; the best one is put on */
  const tryTracks = async () => {
    if (!track) return;
    const hits = hitsNow();
    if (!hits.length) { setBeatMsg('No cuts yet for the music to follow.'); return; }
    setFitBusy('tracks');
    setFits([]);
    try {
      const list = tracks.filter(t => t.mood === track.mood);
      const found: Array<TrackFit & { match: number }> = [];
      for (const [i, t] of list.entries()) {
        setBeatMsg(`Listening to ${t.title} (${i + 1} of ${list.length})…`);
        const h = await listen(`${API_BASE}/reels/tracks/${t.id}/audio`).catch(() => null);
        if (!h || h.beats.length < 4) continue;
        const b = bestStart(h, hits, tlTotal - lead);
        found.push({ id: t.id, title: t.title, start: b.start, match: b.match, on: onBeat(h, hits, b.start), of: hits.length });
        found.sort((a, c) => c.on - a.on || c.match - a.match);
        setFits([...found]);
      }
      if (!found.length) throw new Error('No track of this mood has a clear beat.');
      remember(true);
      setTrackId(found[0].id);
      setStart(found[0].start);
      setBeatMsg(`${found[0].title}: ${fitText(found[0])}`);
    } catch (e) { setBeatMsg(e instanceof Error ? e.message : String(e)); }
    finally { setFitBusy(null); }
  };
  /** what the AI or a ready-made style suggested and you ticked */
  const applySteps = (steps: EditStep[], offers: MediaItem[], keep: boolean) => {
    remember();
    const t: Tracks = { ...tl, media: [...tl.media], layers: [...tl.layers], fx: { ...tl.fx }, joins: { ...tl.joins } };
    let order = [...editIds];
    const gone = [...edits.removed];
    const secs = { ...edits.secs };
    const drop = new Set(skip);
    const as: Record<string, string> = {};
    const last: Record<string, string> = {};
    const real = (id: string) => as[id] || id;
    const piece = (id: string) => placed.find(f => f.id === id);
    /** that piece as a clip of its own (trailer shots become one) */
    const clipOf = (id: string): MediaClip | undefined => {
      const m = t.media.find(x => `m-${x.key}` === real(id));
      const f = piece(id);
      if (m || !f?.video) return m;
      const c = ownClip(f);
      if (!c) return undefined;
      const now = `m-${c.key}`;
      as[id] = now;
      t.media.push(c);
      order = order.map(x => (x === id ? now : x));
      gone.push(id);
      for (const m2 of [t.fx!, t.joins!] as Array<Record<string, unknown>>) if (m2[id]) { m2[now] = m2[id]; delete m2[id]; }
      return c;
    };
    const fxOf = (on: string) => (on === 'all' ? t.master : t.fx![real(on)]);
    const put = (on: string, p: Partial<Fx>) => { const n = mixFx(fxOf(on), p); if (on === 'all') t.master = n; else t.fx = putIn(t.fx, real(on), n); };
    const one = (x: EditStep): boolean => {
      const on = x.on || '';
      switch (x.do) {
        case 'transition': if (keep && tl.joins?.[on]) return false; t.joins![real(on)] = x.value === 'cut' ? CUT : { type: x.value!, d: x.amount || 0.4, whoosh: x.whoosh || undefined }; return true;
        case 'look': if (keep && (on === 'all' ? tl.master : tl.fx?.[on])?.look) return false; put(on, { look: x.value, lookAmt: x.amount }); return true;
        case 'effect': { const had = fxOf(on)?.effects || []; const was = had.some(e => e.id === x.value); if ((keep && was) || (!was && had.length >= 6)) return false; put(on, { effects: [...had.filter(e => e.id !== x.value), { id: x.value!, k: x.amount || 50 }] }); return true; }
        case 'move': if (keep && (fxOf(on)?.move || fxOf(on)?.keys)) return false; put(on, { move: x.value, moveAmt: x.amount }); return true;
        case 'voice': if (keep && fxOf(on)?.voice) return false; put(on, { voice: x.value }); return true;
        case 'speed': { const was = tl.fx?.[on]; if ((keep && (was?.speed || was?.ramp || was?.still)) || !clipOf(on)) return false; put(on, RAMPS.some(r => r.id === x.value) ? { ramp: x.value, speed: undefined } : { speed: x.amount, ramp: undefined }); return true; }
        case 'text': { const l = textLayer(Math.max(0, x.at || 0), x.text); t.layers.push({ ...l, len: x.len || 2.5, look: 'outline', style: x.style || { font: 'anton', caps: true }, words: x.words, textSize: x.size || 104, box: x.y === undefined ? l.box : { ...l.box, y: x.y }, fx: { enter: x.value, leave: x.leave || 'fade' } }); return true; }
        case 'textstyle': {
          const own = t.layers.filter(l => l.kind === 'text' && !(keep && l.style));
          t.layers = t.layers.map(l => (own.includes(l) ? { ...l, look: 'outline', style: x.style, words: x.words, textSize: x.size || l.textSize, fx: mixFx(l.fx, { enter: x.value || undefined, leave: x.leave }) } : l));
          return own.length > 0;
        }
        case 'over': {
          const o = offers[x.item ?? -1];
          if (!o || (x.at || 0) > tlTotal - 0.3) return false;
          const l = layerFrom(o, x.at || 0);
          t.layers.push({ ...l, len: Math.min(l.len, x.len || 2.5, Math.max(0.3, tlTotal - (x.at || 0))) });
          return true;
        }
        case 'chop': {
          const c = clipOf(on);
          const k = x.lens?.length || 0;
          const was = c && t.fx![real(on)];
          if (!c || k < 2 || was?.ramp || was?.still || was?.reverse) return false;
          // the first shot stays where you cut it; the rest come from all over the video
          const unit = unitOf(was);
          const lo = Math.min(c.start, c.dur * 0.1), hi = Math.max(c.end, c.dur * 0.92);
          const list = x.lens!.map((secs, n): MediaClip => { const len = Math.min(c.dur, secs / unit); const start = Math.max(0, Math.min(n ? lo + ((hi - lo) * n) / k : c.start, c.dur - len)); return { ...c, key: newKey(), start: Math.round(start * 100) / 100, end: Math.round((start + len) * 100) / 100 }; });
          const old = real(on);
          const names = list.map(p => `m-${p.key}`);
          t.media = [...t.media.filter(m => m.key !== c.key), ...list];
          order = order.flatMap(o => (o === old ? names : [o]));
          const after = t.joins![old];
          delete t.joins![old]; delete t.fx![old];
          names.forEach((id, n) => { if (was) t.fx![id] = mixFx(was, { keys: undefined, part: undefined })!; if (n < k - 1) t.joins![id] = CUT; else if (after) t.joins![id] = after; });
          as[on] = names[k - 1];
          return true;
        }
        case 'trim': {
          const f = piece(on);
          if (!f || !x.amount) return false;
          if (!f.video) { secs[on] = Math.max(Math.min(1, f.secs), Math.min(15, x.amount)); return true; }
          const c = clipOf(on);
          if (!c) return false;
          t.media = t.media.map(m => (m.key === c.key ? { ...m, end: Math.min(m.dur, m.start + Math.max(0.4, x.amount! / unitOf(t.fx![real(on)]))) } : m));
          return true;
        }
        case 'remove': { const id = real(on); order = order.filter(o => o !== id); const p = /^p(\d+)$/.exec(id); if (p && !edits.cuts?.some(c => baseId(c.id) === id)) drop.add(Number(p[1])); else if (id.startsWith('m-')) t.media = t.media.filter(m => `m-${m.key}` !== id); else gone.push(id); return true; }
        case 'order': { if (keep && edits.order) return false; const want = (x.order || []).map(real).filter(id => order.includes(id)); const extra = order.filter(id => !want.includes(id)); order = [...want]; for (const id of extra) order.splice(Math.max(0, order.length - 1), 0, id); return true; }
        case 'add': {
          const o = offers[x.item ?? -1];
          if (!o) return false;
          const c = clipFrom(o, { start: x.start!, end: Math.min(o.secs, x.end!) });
          const id = `m-${c.key}`;
          const after = last[on] || real(on);
          const k = order.indexOf(after);
          order.splice(k >= 0 ? k + 1 : Math.max(0, order.length - (order.length > 1 ? 1 : 0)), 0, id);
          last[on] = id;
          t.media.push(c);
          return true;
        }
        case 'music': { const id = pickTrack(tracks, x.value, title); if (!id) return false; setTrackId(id); setMode('library'); if (hasShots && sound === 'trailer') setSound('mix'); return true; }
        default: return false;
      }
    };
    const n = steps.filter(one).length;
    setTl(t);
    setEdits(e => ({ ...e, order: order.join() === editIds.join() ? e.order : order, removed: gone, secs }));
    setSkip(drop);
    setPicked(null);
    clock.pause();
    clock.seek(0);
    return n;
  };
  /* ───── whole-Reel jobs (batch 2): you press them, or the AI asks for them ───── */
  /** the video pieces on the main track, each as a clip */
  const videoPieces = () => mainPieces.flatMap(f => { const c = f.video ? ownClip(f) : undefined; return c ? [{ f, c, fx: f.fx }] : []; });
  /** pieces become these clips, in their places, all at once */
  const replaceMany = (list: Array<{ f: Placed; clips: MediaClip[] }>) => {
    if (!list.length) return;
    const names = new Map(list.map(x => [x.f.id!, x.clips.map(c => `m-${c.key}`)]));
    setTl(t => {
      const fxs = { ...t.fx };
      const js = { ...t.joins };
      let media = t.media;
      for (const { f, clips } of list) {
        const old = f.id!;
        const n = names.get(old)!;
        const fx = fxs[old];
        const after = js[old];
        delete fxs[old];
        delete js[old];
        n.forEach((id, i) => { if (fx) fxs[id] = fx; if (i < n.length - 1) js[id] = CUT; else if (after) js[id] = after; });
        media = [...media.filter(m => m.key !== f.mediaKey), ...clips];
      }
      return { ...t, media, fx: fxs, joins: js };
    });
    setEdits(e => ({ ...e, order: editIds.flatMap(x => names.get(x) || [x]), removed: [...e.removed, ...list.filter(x => !x.f.mediaKey).map(x => x.f.id!)] }));
    setPicked(null);
  };
  const heard = async (c: MediaClip) => call<{ language?: string; words: Array<{ word: string; start: number; end: number }> }>('/reel-pro/words', { body: { ref: c.ref, start: c.start, end: c.end } });
  const jobs = {
    /** the whole Reel about this long: every piece shorter or longer by the same share (covers stay) */
    length: (secs: number) => {
      const fixed = aiPieces.filter(p => p.fixed).reduce((a, p) => a + p.secs, 0);
      const free = aiPieces.filter(p => !p.fixed);
      const have = free.reduce((a, p) => a + p.secs, 0);
      if (!have) throw new Error('Nothing on the timeline to make shorter or longer.');
      // transitions overlap the pieces: that time is lost again, so it's added back
      const overlap = Math.max(0, aiPieces.reduce((a, p) => a + p.secs, 0) - tlTotal);
      const k = Math.max(0.05, (secs - fixed + overlap) / have);
      return applySteps(free.map(p => ({ do: 'trim', on: p.id, amount: Math.max(Math.min(0.6, p.secs), Math.round(p.secs * k * 10) / 10), why: '' })), [], false) ? `About ${secs} s now (as far as the videos are long enough).` : 'Nothing could change.';
    },
    /** what is said → captions, in the language asked for */
    subtitles: async (lang: string) => {
      const list = videoPieces().filter(x => x.c.hasAudio && x.c.volume > 0);
      if (!list.length) throw new Error('No video with sound on the timeline to hear.');
      const made: Layer[] = [];
      let lines = 0;
      for (const { f, c, fx } of list) {
        let r;
        try { r = await heard(c); } catch (e) { if (!made.length) throw e; continue; }
        let caps = captionsOf(r.words.map(w => ({ word: w.word, start: f.at + playAt(c.start, c.end, fx, w.start), end: f.at + playAt(c.start, c.end, fx, w.end) })).filter(w => w.start < f.at + f.secs - 0.1));
        if (caps.length && !sameLanguage(r.language, lang)) {
          const tr = await call<{ lines: string[] }>('/reel-pro/translate', { body: { language: lang, lines: caps.map(l => l.text || '') } });
          // translated lines come whole: they light up word by word, without the spoken timing
          caps = caps.map((l, i) => ({ ...l, text: tr.lines[i] || l.text, words: 'words', timing: undefined }));
        }
        lines += caps.length;
        made.push(...caps);
      }
      if (!made.length) throw new Error('No words were heard.');
      remember();
      addLayers(made);
      return `${lines} subtitle line${lines === 1 ? '' : 's'} in ${lang}. Change any on the Text row.`;
    },
    /** cuts on the beats */
    beats: async () => {
      if (!usesMusic) throw new Error('Pick music first (Sound): the cuts follow its beats.');
      return fitEdit({ pace: 'near', extras: false, pulse: false });
    },
    /** “um”, “ah” … taken out of what people say */
    fillers: async () => {
      const list = videoPieces().filter(x => x.c.hasAudio && !(x.fx?.speed && x.fx.speed !== 1) && !x.fx?.ramp && !x.fx?.still && !x.fx?.reverse);
      if (!list.length) throw new Error('No video with speech on the timeline (pieces with speed changes are left as they are).');
      const out: Array<{ f: Placed; clips: MediaClip[] }> = [];
      let gone = 0;
      for (const { f, c } of list) {
        const keep = withoutFillers(c.start, c.end, (await heard(c)).words);
        if (!keep) continue;
        gone += c.end - c.start - keep.reduce((a, [s, e]) => a + e - s, 0);
        out.push({ f, clips: keep.map(([s, e]) => ({ ...c, key: newKey(), start: Math.round(s * 100) / 100, end: Math.round(e * 100) / 100 })) });
      }
      if (!out.length) return 'No “um” or “ah” heard.';
      remember();
      replaceMany(out);
      return `Took out ${gone.toFixed(1)} s of “um” and “ah” in ${out.length} piece${out.length === 1 ? '' : 's'}.`;
    },
    /** every text on the Reel in another language (a version for that language; Versions keeps the one before) */
    texts: async (lang: string) => {
      const list = tl.layers.filter(l => l.kind === 'text' && l.text?.trim());
      if (!list.length) throw new Error('No texts on the timeline.');
      draftNow();
      const tr = await call<{ lines: string[] }>('/reel-pro/translate', { body: { language: lang, lines: list.map(l => l.text!) } });
      const by = new Map(list.map((l, i) => [l.id, tr.lines[i]]));
      remember();
      setTl(t => ({ ...t, layers: t.layers.map(l => (by.get(l.id) ? { ...l, text: by.get(l.id), name: by.get(l.id)!.slice(0, 40), words: l.words === 'karaoke' ? 'words' : l.words, timing: undefined } : l)) }));
      return `${list.length} text${list.length === 1 ? '' : 's'} now in ${lang}. The one before is under Versions.`;
    },
    /** wide videos full screen, the frame following the main face */
    reframe: async () => {
      const list = videoPieces();
      if (!list.length) throw new Error('No video on the timeline.');
      const out: Array<{ f: Placed; clips: MediaClip[] }> = [];
      for (const { f, c } of list) {
        const r = await call<{ points: Array<[number, number]>; wide: boolean }>('/reel-pro/follow', { body: { ref: c.ref, start: c.start, end: c.end } });
        if (!r.wide) continue;
        out.push({ f, clips: [{ ...c, key: newKey(), size: 'fill', follow: r.points.map(([t, x]) => [Math.round((c.start + t) * 100) / 100, x]) }] });
      }
      if (!out.length) return 'Your videos are already tall.';
      remember();
      replaceMany(out);
      return `${out.length} video${out.length === 1 ? '' : 's'} now fill${out.length === 1 ? 's' : ''} the frame and follow${out.length === 1 ? 's' : ''} the face.`;
    },
  };
  // the jobs read the newest timeline when they run (after the other steps have landed)
  const jobsRef = useRef(jobs);
  useEffect(() => { jobsRef.current = jobs; });
  const settle = () => new Promise(r => setTimeout(r, 120));
  /** a job by name */
  const runJob = async (s: EditStep): Promise<string> => {
    const j = () => jobsRef.current;
    switch (s.do) {
      case 'length': return j().length(s.amount || 30);
      case 'subtitles': return j().subtitles(s.value || 'English');
      case 'fillers': return j().fillers();
      case 'reframe': return j().reframe();
      case 'texts': return j().texts(s.value || 'English');
      case 'beats': return j().beats();
      default: return '';
    }
  };
  /** the ticked steps, then the jobs among them, one after another */
  const applyAll = async (steps: EditStep[], offers: MediaItem[], keep: boolean): Promise<number | { n: number; notes: string[] }> => {
    const plain = steps.filter(s => !isJob(s));
    remember();
    oneStep.current = true;
    try {
      let n = plain.length ? applySteps(plain, offers, keep) : 0;
      const notes: string[] = [];
      for (const s of steps.filter(isJob)) {
        await settle();
        try { const r = await runJob(s); if (r) notes.push(r); n++; } catch (e) { notes.push(e instanceof Error ? e.message : String(e)); }
      }
      return notes.length ? { n, notes } : n;
    } finally { oneStep.current = false; }
  };
  /** a text moves with the face in the video under it: moves (keyframes) you can still change */
  const followFace = async (): Promise<string> => {
    const l = layer;
    if (!l) return '';
    const f = mainPieces.find(x => x.video && l.at >= x.at - 0.05 && l.at < x.at + x.secs);
    const c = f && ownClip(f);
    if (!f || !c) throw new Error('Put the text over a video on the main track.');
    if (f.fx?.speed || f.fx?.ramp || f.fx?.still || f.fx?.reverse) throw new Error('That video’s speed is changed: following works on videos at normal speed.');
    const from = c.start + Math.max(0, l.at - f.at);
    const to = Math.min(c.end, from + l.len);
    const r = await call<{ points: Array<[number, number]>; size: { w: number; h: number } | null }>('/reel-pro/follow', { body: { ref: c.ref, start: from, end: to } });
    const ar = r.size ? r.size.w / r.size.h : 16 / 9;
    const frame = sizeOf.w / sizeOf.h;
    // where the face is across the Reel's frame
    const across = (x: number, at: number) => {
      if (c.size === 'fill') {
        const shown = Math.min(1, frame / ar);
        let mid = 0.5;
        if (c.follow?.length) { const p = c.follow; const ft = from + at; mid = p[p.length - 1][1]; for (let i = 0; i < p.length - 1; i++) if (ft < p[i + 1][0]) { const k = Math.max(0, Math.min(1, (ft - p[i][0]) / Math.max(0.01, p[i + 1][0] - p[i][0]))); mid = p[i][1] + (p[i + 1][1] - p[i][1]) * k; break; } }
        const left = Math.max(0, Math.min(1 - shown, mid - shown / 2));
        return (x - left) / shown;
      }
      const z = Number(c.size) || 1;
      const w = ar >= frame ? 1 : ar / frame;
      return 0.5 + (x - 0.5) * w * z;
    };
    const pts = r.points.map(([t, x]) => [t, Math.min(0.95, Math.max(0.05, across(x, t)))] as const);
    remember();
    const w = Math.min(l.box.w, 0.6);
    const x0 = Math.min(1 - w, Math.max(0, pts[0][1] - w / 2));
    const keys = pts.map(([t, x]) => ({ t: Math.round(Math.min(l.len, t) * 100) / 100, x: Math.round((x - (x0 + w / 2)) * 1000) / 1000, y: 0, s: 1, r: 0, o: 1, ease: 'linear' }));
    setLayer(l.id, { box: { ...l.box, x: x0, w }, fx: mixFx(l.fx, { keys, move: undefined }) });
    return `The text follows the face (${keys.length} moves). Drag the text up or down if it covers the face.`;
  };
  /** a name with who they are, on a golden plate at the bottom left */
  const addNameCaption = () => {
    remember();
    const at = Math.min(clock.t, Math.max(0, tlTotal - 4));
    const l: Layer = { ...textLayer(at, 'NAME\nWho they are'), len: 4, look: 'plain', textSize: 58, box: { x: 0.05, y: 0.68, w: 0.7, h: 0.12 }, cine: 'plate' };
    setTl(t => ({ ...t, layers: [...t.layers, l] }));
    setPicked(l.id);
    setTab('edit'); setFxTab('text');
  };
  /** the names rolling up from the bottom, like a film's end */
  const addCredits = () => {
    remember();
    const len = Math.min(10, Math.max(4, Math.round(tlTotal * 0.3)));
    const at = Math.max(0, Math.min(clock.t, tlTotal - len));
    const text = [...listIn.map(f => f.label), '', `Made by ${handle || 'me'}`, 'Thanks for watching'].join('\n');
    const l: Layer = { ...textLayer(at, text), len, look: 'plain', textSize: 62, box: { x: 0.08, y: 0, w: 0.84, h: 1 }, cine: 'roll', fx: { keys: [{ t: 0, x: 0, y: 1, s: 1, r: 0, o: 1, ease: 'linear' }, { t: len, x: 0, y: -1, s: 1, r: 0, o: 1, ease: 'linear' }] } };
    setTl(t => ({ ...t, layers: [...t.layers, l] }));
    setPicked(l.id);
    setTab('edit'); setFxTab('text');
  };
  // ── your title video: in every Reel, right after the hook cover ──
  /** a piece that has to come after the title, and when it started before (what lies on top of the Reel moves along with it) */
  const titlePush = useRef<{ id: string; at: number } | null>(null);
  const putTitle = (x: NonNullable<typeof myTitle.item>, at: TitlePrefs['at']) => {
    const next = at === 'afterCover' ? placed.filter(f => f.id && !isTitleId(f.id))[titleAt] : undefined;
    titlePush.current = next && tl.layers.length ? { id: next.id!, at: next.at } : null;
    setTl(t => ownBlocks({ ...t, titled: true, media: [...t.media.filter(m => !m.title), titleClip(x, at)] }, at === 'afterCover', false));
    setEdits(e => ({ ...e, order: e.order && e.order.filter(id => !isTitleId(id)), removed: e.removed.filter(id => !isTitleId(id)) }));
  };
  const dropTitle = (forgot: boolean) => {
    const f = placed.find(x => isTitleId(x.id)), next = f && placed.slice(placed.indexOf(f) + 1).find(x => x.id);
    titlePush.current = next && tl.layers.length ? { id: next.id!, at: next.at } : null;
    setTl(t => ({ ...t, titled: !forgot, media: t.media.filter(m => !m.title) }));
    if (isTitleId(picked)) setPicked(null);
  };
  /** the pieces are there, and the cover is known */
  const titleReady = !tl.titled && myTitle.prefs.on && !!myTitle.item && !nothing && (!bookendsOn || !!look);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- once per Reel, when your title video is known
    if (titleReady && myTitle.item) putTitle(myTitle.item, myTitle.prefs.at);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when it can go in
  }, [titleReady]);
  useEffect(() => {
    const p = titlePush.current, now = p && placed.find(f => f.id === p.id);
    if (!p || !now) return;
    titlePush.current = null;
    const by = now.at - p.at;
    if (Math.abs(by) < 0.02) return;
    setTl(t => ({ ...t, layers: t.layers.map(l => (l.at >= p.at - 0.05 && !l.mine && !(l.auto && l.auto.at === l.at) ? { ...l, at: Math.max(0, Math.round((l.at + by) * 100) / 100) } : l)) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- right after the title went in or out
  }, [tl.media]);
  const changeTitle = (p: Partial<TitlePrefs>) => {
    remember();
    const next = { ...myTitle.prefs, ...p }, x = myTitle.list.find(i => i.ref === next.ref) || myTitle.item;
    myTitle.set(p);
    if (!next.on) dropTitle(true); else if (x) putTitle(x, next.at);
  };
  const titleHere = (on: boolean) => { remember(); if (!on) dropTitle(false); else if (myTitle.item) putTitle(myTitle.item, myTitle.prefs.at); };

  // ── auto-fill: the extras for every film on the timeline, in one click ──
  /** the films with everything known about them (genres, tagline: looked up for the stories) */
  const autoFilms = useMemo(() => (showBookends ? filmsIn.map(f => { const s = storyInfo.slides?.find(x => x.film.title === f.title)?.film; return { ...s, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v != null && v !== '')) } as ReelFilm; }) : []), [showBookends, filmsIn, storyInfo.slides]);
  const autoData = useAutoData(autoFilms);
  const [autoPage, setAutoPage] = useState<AutoSection | 'all'>('all');
  const autoOptions = useMemo(() => optionsFor(autoFilms, autoData.got.data, autoData.got.library), [autoFilms, autoData.got]);
  /** where each film is, without the transitions around it */
  const spots = placed.flatMap((f, i): Spot[] => {
    const id = baseId(f.id || '');
    const post = /^p(\d+)$/.exec(id), tale = /^s(\d+)-/.exec(id);
    const label = post ? labels[Number(post[1])] : tale ? storyInfo.slides?.[Number(tale[1])]?.film.title : f.shot?.film;
    const film = label && autoFilms.find(x => x.title === label || sameFilm(x.title, label));
    const before = placed[i - 1]?.join?.d || 0;
    return film ? [{ film: film.title, pid: id, at: f.at + before, len: Math.max(0.2, f.secs - before - (f.join?.d || 0)), kind: post ? 'post' : tale ? 'story' : 'shot' }] : [];
  });
  /** the ending's own time (without one: the last seconds) */
  const endSpot = (() => {
    const i = placed.findIndex(f => f.sel === 'i-end' || f.sel === 'c-end');
    if (i < 0) return { at: Math.max(0, tlTotal - 6), len: Math.min(6, tlTotal) };
    const before = placed[i - 1]?.join?.d || 0;
    return { at: placed[i].at + before, len: placed[i].secs - before };
  })();
  const spotKey = JSON.stringify([spots, endSpot]);
  const onBeats = tl.beat?.extras && beatAt.length ? JSON.stringify(beatAt) : '';
  useEffect(() => {
    const [list, end] = JSON.parse(spotKey) as [Spot[], typeof endSpot];
    const hits = onBeats ? (JSON.parse(onBeats) as Beat[]) : null;
    if (end.len <= 0) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- what auto-fill put on a film goes along when that film moves
    setTl(t => { const layers = arrange(t.layers, list, end, hits ? (l, at, until) => hitOn(l, at, until, hits, true) : undefined); return layers === t.layers ? t : { ...t, layers }; });
  }, [spotKey, tl.layers, onBeats]);
  /** the words already on the film's slide, so nothing is put over them */
  const takenOf = (film: string): Taken[] => {
    const s = spots.find(x => x.film === film && x.kind === 'post') || spots.find(x => x.film === film);
    if (!s || s.kind === 'shot') return [];
    if (s.kind === 'story') return [{ x: 0.05, y: 0.14, w: 0.9, h: 0.11 }, { x: 0.05, y: 0.55, w: 0.9, h: 0.26 }];
    const d = designs[`post${s.pid.slice(1)}`];
    // a slide without its parts (a picture of your own): its words are usually in the lower half
    if (!d) return [{ x: 0.05, y: 0.6, w: 0.9, h: 0.25 }];
    const high = d.h / ((d.w * 16) / 9);
    return wordBoxes(d).map(b => ({ ...b, y: (1 - high) / 2 + b.y * high, h: b.h * high }));
  };
  /** taken off again: put back as it was (with your changes) when it's ticked again */
  const autoGone = useRef(new Map<string, Layer>());
  const autoOn = new Map(tl.layers.filter(l => l.auto && !l.off).map(l => [l.auto!.id, l.text || '']));
  const putAuto = (add: AutoOption[], drop: Array<string>) => {
    const out = new Set(drop);
    const slides = new Map([...new Set(add.map(o => o.film))].map(f => [f, takenOf(f)]));
    const films = new Map(autoFilms.map(f => [f.title, f]));
    const gone = autoGone.current;
    tl.layers.forEach(l => { if (l.auto && out.has(l.auto.id)) gone.set(l.auto.id, l); });
    const kept = tl.layers.filter(l => !l.auto || !out.has(l.auto.id));
    const rank: AutoKind[] = ['text', 'name', 'gif', 'sound'];
    const list = [...kept];
    for (const o of [...add].sort((a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind))) {
      if (list.some(l => l.auto?.id === o.id && !l.off)) continue;
      const others = list.filter(l => l.auto && l.kind !== 'sound' && l.auto.id.split('|')[1] === o.film && l.auto.id.split('|')[0] !== o.kind).map(l => l.box);
      const f = films.get(o.film)!, words = slides.get(o.film)!, picture = calm.current[Number(spots.find(s => s.film === o.film && s.kind === 'post')?.pid.slice(1) ?? -1)];
      // the film's text can come a moment later: its place (up to three lines) is kept free
      if (o.kind !== 'text' && !list.some(l => l.auto?.id.startsWith(`text|${o.film}|`))) others.push(makeLayer({ id: '', kind: 'text', film: o.film, label: '', text: 'x'.repeat(70) }, f, words, picture).box);
      list.push(gone.get(o.id) ? { ...gone.get(o.id)!, off: undefined } : makeLayer(o, f, [...words, ...others], picture));
    }
    setTl(t => ({ ...t, layers: list }));
    if (picked && !list.some(l => l.id === picked) && tl.layers.some(l => l.id === picked)) setPicked(null);
  };
  const creditsLayer = tl.layers.find(l => l.auto?.id === CREDITS && !l.off);
  /** which films roll in the credits; your changes to the other lines stay */
  const putCredits = (films: ReelFilm[], on: boolean, got: AutoGot = autoData.got) => {
    const now = autoFilms.filter(f => inCredits(creditsLayer, f));
    const want = autoFilms.filter(f => (films.includes(f) ? on : now.includes(f)));
    const fresh = want.length ? makeCredits(want.map(f => creditLines(f, got.data[f.title], want.length > 6)), handle || '') : [];
    const old = creditsLayer;
    // the look you gave it stays; only the names change
    setTl(t => ({ ...t, layers: [...t.layers.filter(l => l.auto?.id !== CREDITS && l.auto?.id !== DIM), ...fresh.map(l => (old && l.auto!.id === CREDITS ? { ...l, id: old.id, style: old.style, look: old.look } : l))] }));
    if (!want.length && picked === old?.id) setPicked(null);
  };
  // a film left out leaves the rolling credits too
  const staleCredits = reelFilms.some(f => isOut(f.title) && inCredits(creditsLayer, f));
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the credits follow the films in the Reel
    if (staleCredits) putCredits([], true);
  }, [staleCredits]); // eslint-disable-line react-hooks/exhaustive-deps -- only when a film left
  const KINDS: Partial<Record<AutoSection, AutoKind[]>> = { text: ['text'], name: ['name'], fun: ['gif', 'sound'] };
  const kindsIn = (s: AutoSection[]) => s.flatMap(x => KINDS[x] || []);
  /** the free music that suits these films, the best first */
  const autoTracks = (() => {
    const count = new Map<string, number>();
    autoFilms.forEach(f => { const m = musicMoodFor(f.genres); count.set(m, (count.get(m) || 0) + 1); });
    const order = [...count].sort((a, b) => b[1] - a[1]).map(x => x[0]);
    const fit = order.flatMap(m => tracks.filter(t => t.mood === m));
    const list = (fit.length ? fit : tracks).slice(0, 10);
    return track && !list.some(t => t.id === track.id) ? [track, ...list] : list;
  })();
  const pickMusic = (id: string | null) => {
    if (!id) { setMode('none'); if (hasShots && (sound === 'music' || sound === 'mix')) setSound('trailer'); return; }
    setTrackId(id); setMode('library');
    if (hasShots && (sound === 'trailer' || sound === 'none')) setSound('mix');
    if (musicOff) setTl(t => ({ ...t, rows: { ...t.rows, off: t.rows?.off?.filter(r => r !== 'music') } }));
  };
  /** put on for every film that has none of that kind yet */
  const fillNow = (kinds: AutoKind[], credits: boolean, got: AutoGot) => {
    const all = optionsFor(autoFilms, got.data, got.library);
    const there = (f: string, k: AutoKind) => tl.layers.some(l => l.auto?.id.startsWith(`${k}|${f}|`) && !l.off);
    putAuto(autoFilms.filter(f => spots.some(s => s.film === f.title)).flatMap(f => kinds.filter(k => !there(f.title, k)).flatMap(k => all.find(o => o.film === f.title && o.kind === k) || [])), []);
    if (credits) putCredits(autoFilms, true, got);
  };
  /** which parts of each slide's picture are calm */
  const calm = useRef<Array<Busy | null>>([]);
  const [calmOf, setCalmOf] = useState<string[] | null>(null);
  useEffect(() => {
    let gone = false;
    void Promise.all(postUrls.map(readBusy)).then(b => { if (!gone) { calm.current = b; setCalmOf(postUrls); } });
    return () => { gone = true; };
  }, [postUrls]);
  const drawn = !parts.post || !slideCount || (postUrls.length >= slideCount && calmOf === postUrls);
  const autoFresh = useRef({ fillNow, drawn });
  useEffect(() => { autoFresh.current = { fillNow, drawn }; });
  const fillAuto = async (s: AutoSection[]) => {
    setErr(null);
    remember(true);
    if (s.includes('music') && !usesMusic && autoTracks[0]) pickMusic(pickTrack(autoTracks.filter(t => t.mood === autoTracks[0].mood), undefined, title));
    if (s.includes('cover') && bookendsOn && !(look?.cover && look?.end)) putCard({ coverOn: true, endOn: true });
    if (s.includes('sig') && !sig.on) setSig({ on: true });
    const kinds = kindsIn(s), credits = s.includes('credits');
    if (!autoFilms.length || (!kinds.length && !credits)) return;
    const { facts, all } = autoData.load(autoFilms);
    // the slides have to be drawn to know where they have room
    const ready = async () => { for (let i = 0; i < 75 && !autoFresh.current.drawn; i++) await new Promise(r => setTimeout(r, 200)); };
    // names, emoji, sounds and credits as soon as they're known; the critics' lines can take longer the first time
    const quick = kinds.filter(k => k !== 'text');
    if (quick.length || credits) { const g = await facts; await ready(); autoFresh.current.fillNow(quick, credits, g); await new Promise(r => setTimeout(r, 120)); }
    if (kinds.includes('text')) { const g = await all; await ready(); autoFresh.current.fillNow(['text'], false, g); }
  };
  const openAuto = (s: AutoSection | 'all') => { setAutoPage(s); setTab('auto'); if (autoFilms.length) void autoData.load(autoFilms); };
  const startAuto = (s: AutoSection | 'all') => { setAutoPage(s); setTab('auto'); void fillAuto(s === 'all' ? ['text', 'name', 'credits', 'fun', 'cover', 'sig'] : [s]); };
  /** the next words, names, emoji and sounds in place of the ones that are on */
  const mixAuto = (s: AutoSection[]) => {
    remember(true);
    const add: AutoOption[] = [], drop: string[] = [];
    for (const f of autoFilms) for (const k of kindsIn(s)) {
      const all = autoOptions.filter(o => o.film === f.title && o.kind === k);
      const on = all.filter(o => autoOn.has(o.id));
      if (!on.length || on.length === all.length) continue;
      const from = all.indexOf(on[on.length - 1]) + 1;
      const next = Array.from({ length: all.length }, (_, i) => all[(from + i) % all.length]).slice(0, on.length);
      add.push(...next);
      drop.push(...on.filter(o => !next.includes(o)).map(o => o.id));
    }
    if (add.length) putAuto(add, drop);
    if (s.includes('music') && usesMusic && autoTracks.length > 1) pickMusic(autoTracks[(autoTracks.findIndex(t => t.id === trackId) + 1) % autoTracks.length].id);
  };
  const clearAuto = (s: AutoSection[]) => {
    remember(true);
    const kinds = kindsIn(s);
    const ids = tl.layers.flatMap(l => (l.auto && ((s.includes('credits') && (l.auto.id === CREDITS || l.auto.id === DIM)) || kinds.some(k => l.auto!.id.startsWith(`${k}|`))) ? [l.auto.id] : []));
    if (ids.length) putAuto([], ids);
    if (s.includes('music')) pickMusic(null);
    if (s.includes('cover')) putCard({ coverOn: false, endOn: false });
    if (s.includes('sig')) setSig({ on: false });
  };
  const editAuto = (id: string) => { const l = tl.layers.find(x => x.auto?.id === id); if (!l) return; setPicked(l.id); clock.pause(); clock.seek(l.at + Math.min(0.8, l.len / 2)); setTab('edit'); if (l.kind === 'text') setFxTab('text'); };
  const ownAuto = (s: AutoSection) => {
    if (s === 'text') { addText(); setTab('edit'); setFxTab('text'); }
    else if (s === 'name') addNameCaption();
    else if (s === 'credits') addCredits();
    else if (s === 'fun') { setShelf('library'); setTab('clips'); }
    else setTab(s === 'music' ? 'look' : s);
  };
  /** the script's subject: given by the post, else its films */
  const scriptSubject: ScriptSubject = script ? (outTitles.length ? { ...script, films: script.films.filter(f => !isOut(f.title)) } : script) : {
    topic: listIn.length > 1 ? 'list' : 'single', heading: title,
    films: (films?.length ? filmsIn : []).map(f => ({ title: f.title, year: f.year ? Number(f.year) : null, genres: f.genres, overview: f.overview, language: f.language, tmdbId: f.tmdbId, kind: f.tmdbKind })),
    people: [],
  };
  /** the script's hook as a big text at the start, and each beat's on-screen text at its time */
  const putScriptTexts = (hook: string, texts: Array<{ at: string; text: string }>) => {
    const end = Math.max(3, tlTotal);
    const list: Layer[] = [];
    if (hook) list.push({ ...textLayer(0, hook), len: Math.min(3, end), look: 'outline', textSize: 76, cine: 'slam' });
    const spans = texts.map(b => /(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/.exec(b.at)).map(m => (m ? [Number(m[1]), Number(m[2])] as const : null));
    // the script's timing stretched or squeezed to the Reel's own length
    const k = end / Math.max(1, ...spans.map(x => x?.[1] || 0));
    texts.forEach((b, i) => {
      const sp = spans[i];
      if (!i || !sp || !b.text) return;
      const at = Math.round(sp[0] * k * 10) / 10;
      list.push({ ...textLayer(at, b.text), len: Math.max(0.8, Math.round((sp[1] - sp[0]) * k * 10) / 10), look: 'box', textSize: 64, box: { x: 0.05, y: 0.12, w: 0.9, h: 0.12 }, cine: 'focus' });
    });
    if (!list.length) return;
    remember();
    addLayers(list);
  };
  const addText = () => { remember(); const l: Layer = { ...textLayer(Math.min(clock.t, Math.max(0, tlTotal - 3))), len: 3, cine: 'slam' }; setTl(t => ({ ...t, layers: [...t.layers, l] })); setPicked(l.id); };
  const addAdjust = () => { remember(); const l = adjustLayer(Math.min(clock.t, Math.max(0, tlTotal - 2)), Math.min(2, Math.max(0.5, tlTotal))); setTl(t => ({ ...t, layers: [...t.layers, l] })); setPicked(l.id); setTab('edit'); setFxTab('looks'); };
  const picOf = (f?: Placed) => { const m = /^p(\d+)(~|$)/.exec(f?.pid || ''); return f?.thumb || (m ? postUrls[Number(m[1])] : undefined); };
  /** fill the screen, or whole on a blurred copy: the picked slide, picture, clip or shot (or all of them) */
  const pieceFit = ((): PieceFit | null => {
    const f = pickedFrame;
    if (!f?.id || layer) return null;
    const post = /^p(\d+)(~|$)/.exec(f.id), own = /^x\d/.test(f.id);
    if (!f.video && !f.pic && !own && !(post && postTall[Number(post[1])])) return null;
    return {
      now: f.pic ? (f.pic.whole ? 'whole' : 'fill') : f.video ? (f.video.fill ? 'fill' : (f.video.zoom || 1) <= 1 ? 'whole' : '') : fitOf(f.id),
      set: (v, all) => {
        remember();
        const mine = all ? placed : [f];
        const pics = mine.filter(x => x.id && !x.video && /^[px]\d/.test(x.id)).map(x => x.id!);
        const clips = new Set(mine.map(x => x.mediaKey).filter(Boolean));
        const shots = mine.map(x => x.video?.sizeKey).filter((x): x is string => !!x);
        setTl(t => ({ ...t, fits: { ...t.fits, ...Object.fromEntries(pics.map(id => [id, v])) }, media: t.media.map(m => (clips.has(m.key) ? { ...m, size: v === 'fill' ? 'fill' : '1' } : m)) }));
        if (shots.length) setShotSizes(s => ({ ...s, ...Object.fromEntries(shots.map(k => [k, v === 'fill' ? 'fill' : 'fit'])) }));
      },
    };
  })();
  const proTarget = ((): ProTarget => {
    if (pickedJoin >= 0 && placed[pickedJoin + 1]?.pid) {
      const f = placed[pickedJoin], g = placed[pickedJoin + 1];
      return { kind: 'join', name: `${f.label} → ${g.label}`, at: g.at, len: f.join?.d || 0, join: f.join, maxJoin: Math.min(f.secs, g.secs) * 0.45, afterId: f.pid, a: picOf(f), b: picOf(g) };
    }
    if (layer) return { kind: 'layer', name: layer.kind === 'text' ? `Text: ${layer.text}` : layer.name, fx: layer.fx, at: layer.at, len: layer.len, layer, isVideo: layer.kind === 'video', hasAudio: layer.hasAudio, src: layer.ref && layer.hasAudio && !layer.fx?.reverse ? { ref: layer.ref, start: layer.start, end: layer.start + layer.len / unitOf(layer.fx) } : undefined, a: layer.ref && layer.kind === 'video' ? thumbUrl(layer.ref, layer.start + 0.3) : undefined };
    if (pickedOver) return { kind: 'card', opens: !!pickedOver.ak, name: pickedOver.label, fx: pickedOver.fx, at: pickedOver.at, len: pickedOver.secs };
    if (pickedFrame) {
      const c = ownClip(pickedFrame);
      const i = placed.indexOf(pickedFrame);
      const g = placed[i + 1];
      return { kind: 'piece', opens: !!pickedFrame.ak && designs[pickedFrame.ak] !== null, name: pickedFrame.label, fx: pickedFrame.fx, at: pickedFrame.at, len: pickedFrame.secs, isVideo: !!pickedFrame.video, hasAudio: !!c?.hasAudio && c.volume > 0, src: c && { ref: c.ref, start: c.start, end: c.end }, join: pickedFrame.join, maxJoin: g && Math.min(pickedFrame.secs, g.secs) * 0.45, afterId: g?.pid ? pickedFrame.pid : undefined, a: picOf(pickedFrame), b: picOf(g) };
    }
    const j = placed[nearJoin], k = placed[nearJoin + 1];
    return { kind: 'reel', name: 'The whole Reel', fx: tl.master, at: 0, len: tlTotal, a: (fxTab === 'transition' && picOf(j)) || picOf(placed.find(f => picOf(f))), b: picOf(k), join: j?.join, maxJoin: j && k && Math.min(j.secs, k.secs) * 0.45, afterId: j?.pid };
  })();
  const cardInfo: CardInfo | null = card && cardPart ? {
    name: card.label, secs: card.secs,
    lines: cardPart === 'pre' ? [{ label: 'The question', value: look?.intro?.pre?.text || '', max: 90 }]
      : cardPart === 'post' ? [{ label: 'The promise', value: look?.intro?.post?.text || '', max: 90 }]
      : cardPart === 'end' ? [{ label: 'Ending line', value: look?.end?.text || '', max: 50 }]
      : look?.cover && !templateOf(look.cover.style) ? [{ label: 'Hook line', value: look.cover.hook.text, max: 70 }, { label: 'Second line', value: look.cover.hook.sub, max: 100 }] : [],
  } : null;
  const cardLine = (n: number, v: string) => putCard(cardPart === 'pre' ? { preText: v } : cardPart === 'post' ? { postText: v } : cardPart === 'end' ? { endText: v } : look?.cover ? { hook: { ...look.cover.hook, [n ? 'sub' : 'text']: v } } : {});
  /** the words and the design of the selected slide or cover */
  const wordsTab: Tab | null = cardPart ? 'cover' : picked === 'title' ? 'shots' : picked && baseId(picked) === 'sig' ? 'sig' : picked && /^s\d/.test(picked) ? 'story' : null;
  const openWords = () => {
    if (!wordsTab) return;
    if (wordsTab === 'story') setStoryPage(STORY_KINDS[Number(/^s\d+-(\d+)/.exec(picked!)?.[1])]?.id || 'story');
    setTab(wordsTab);
    if (cardPart) setTimeout(() => document.getElementById(`reel-part-${cardPart === 'pre' || cardPart === 'post' ? 'intro' : cardPart}`)?.scrollIntoView({ block: 'start' }), 60);
  };
  /** an added cover (before or after the Reel) is put on at the very end: effects need it over the Reel */
  const cardAdded = !!card && !pickedOver && picked!.startsWith('c-');
  const coverUi = cardPart === 'cover' ? look?.sceneUi : undefined;
  const partsView = open && (
    <div className="space-y-4">
      {coverAt >= 0 && open.ak === `post${coverAt}` && coverTools && <div className="rounded-md border border-slate-700 p-3">{coverTools}</div>}
      {cardPart === 'cover' && (coverUi
        ? <div className="rounded-md border border-slate-700 p-3"><SceneEditor scene={coverUi.scene} edit={coverUi.edit} words={coverUi.words} titles={coverUi.titles} onStart={remember} onChange={e => putCard({ sceneEdit: e })} onPick={() => setAllCovers(true)} /></div>
        : look?.cover && <button onClick={() => setAllCovers(true)} className="rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-500">All 100 covers</button>)}
      <PartsPanel key={open.id} parts={designs[open.ak] ? slideParts : null} state={designs[open.ak] === null ? 'none' : designs[open.ak] ? 'ready' : 'loading'} art={tl.art?.[open.id]} picked={partKey} onPick={k => setPartOn(k ? { id: open.id, key: k } : null)} onStart={remember}
        onPart={(p, c) => putPart(open.id, p.key, p.was, c)} onResetAll={() => setTl(t => { const art = { ...t.art }; delete art[open.id]; return { ...t, art }; })} />
    </div>
  );
  const closeTools = () => { setPicked(null); setPartPick(null); setView(v => ({ ...v, tools: 'min', big: v.big === 'tools' ? null : v.big })); };
  const fromPieces: AiPiece[] = mainPieces.filter(f => !f.pid!.startsWith('fz-')).map(f => ({ id: f.pid!, label: f.label, secs: f.secs, at: f.at, fixed: !f.id, kind: f.shot ? 'shot' : f.video ? 'video' : 'picture', hasSound: !!f.video && (f.video.volume ?? 1) > 0 }));
  /** what a block of the main track is and says, for the one-click editor */
  const aboutPiece = (f: Placed): { kind: 'slide' | 'story' | 'picture' | 'shot' | 'other'; what?: string } => {
    if (f.shot) return { kind: 'shot' };
    if (f.pic) return { kind: 'picture', what: f.label };
    const tale = /^s(\d+)-(\d+)/.exec(f.id || '');
    if (tale) {
      const t = storyInfo.slides?.[Number(tale[1])]?.text, k = STORY_KINDS[Number(tale[2])]?.id, x = t && k ? t[k] : '';
      return { kind: 'story', what: (Array.isArray(x) ? x.join('; ') : x || '').slice(0, 250) };
    }
    return { kind: /^p\d/.test(f.id || '') ? 'slide' : /^x\d/.test(f.id || '') ? 'picture' : 'other' };
  };
  /** “Edit it for me”: hears and sees the whole timeline, then edits it like a person would */
  const pool = useRef<Array<{ ref: string; label: string; what: string }>>([]);
  const host: EditorHost = {
    post: draftKey, limit: most, music: usesMusic ? { name: (mode === 'file' ? file?.name : tracks.find(t => t.id === trackId)?.title) || 'Music', volume } : null, setMusicVolume: v => setVolume(Math.max(0.1, Math.min(1.5, v))),
    tl, title, total: tlTotal, moods: [...new Set(tracks.map(t => t.mood))], hasMusic: usesMusic,
    pieces: placed.filter(f => f.id).map(f => ({ id: f.id!, at: f.at, secs: f.secs, label: f.label, fx: f.fx, clip: f.mediaKey && !f.pic ? tl.media.find(m => m.key === f.mediaKey) : undefined, ...aboutPiece(f) })),
    films: listIn.map(f => f.label), size: { w: sizeOf.w, h: sizeOf.h },
    shots: listIn.flatMap(f => { const t = filmTrailers[f.label]; return t && !t.src.stills && t.clips.length ? [{ title: f.label, mine: t.own, ref: `trl:${t.id}`, secs: t.duration, zoom: t.bars && clean.trimBars ? Math.min(1.6, Math.max(1, Math.round((t.bars.srcH / t.bars.h) * 100) / 100)) : 1, clips: t.clips.map(c => ({ start: c.start, end: c.end })) }] : []; }),
    put: (t, order, secs, gone) => { clock.pause(); clock.seek(0); setPicked(null); setTl(t); setEdits(e => ({ ...e, order, removed: [...new Set([...e.removed, ...(gone || [])])].filter(id => !order.includes(id)), secs: { ...e.secs, ...secs } })); },
    extra: placed.filter(f => !f.id).reduce((a, f) => a + f.secs - (f.join?.d || 0), 0),
    setTl, captions: captionsOf, undo, needTrailers: attachSaved,
    pictures: () => pool.current,
    critics: async () => {
      if (!autoFilms.length) return [];
      // a post about one film: its reviews on the web (new films have them there first)
      const domain = { single: 'ott', 'cinema-single': 'cinema', 'world-single': 'world' }[kind];
      const [web, got] = await Promise.all([domain && releaseId ? extrasApi.critics(domain, releaseId).then(r => r.reviews, () => []) : [], autoData.load(autoFilms).all]);
      const press = web.flatMap(r => { const text = r.oneLiner || r.headline; return text || r.rating ? [{ by: r.outlet, text: text || 'Only a rating', rating: r.rating ? `${r.rating.value}/${r.rating.best}` : undefined }] : []; });
      const each = autoFilms.map(f => (got.data[f.title]?.lines?.comments || []).map(c => ({ by: c.who, text: autoFilms.length > 1 ? `${f.title}: ${c.text}` : c.text, critic: c.critic })).sort((a, b) => Number(b.critic) - Number(a.critic)));
      // every film gets its turn
      return [...press, ...Array.from({ length: 30 }, (_, i) => each.flatMap(l => l[i] || [])).flat().map(({ by, text }) => ({ by, text }))].slice(0, 30);
    },
    addMusic: m => { const id = pickTrack(tracks, m || mood, title); if (!id) return null; setTrackId(id); setMode('library'); if (hasShots && sound === 'trailer') setSound('mix'); return tracks.find(t => t.id === id)?.title || null; },
    begin: () => { remember(true); oneStep.current = true; }, end: () => { oneStep.current = false; },
    keep: () => { const x = { ...snap(), sound: soundNow() }; return () => putBack(x); },
  };
  const autoEdit = useAutoEdit(host);
  const review = useReview(host, autoEdit);
  const story2 = useStory(host, autoEdit, {
    pictureSources: pictureSources || [], noSpoilers: review.sheet.noSpoilers, slides: renderImages,
    films: reelFilms.map(f => ({ title: f.title, facts: [f.year, f.genres, f.platform && `on ${f.platform}`, f.date && `out ${/^\d{4}-\d\d-\d\d/.test(f.date) ? fmtDate(f.date, { day: 'numeric', month: 'long', year: 'numeric' }) : f.date}`, f.tagline, f.overview].filter(Boolean).join('. ') })),
    points: [...review.sheet.thoughts.map(t => t.text), ...reelFilms.flatMap(f => (f.rating ? [`My rating of ${f.title}: ${f.rating} out of 5`] : []))],
    insertStills: clips => { remember(); insertMain(clips, editIds.length); },
  });
  useEffect(() => { pool.current = story2.assets.filter(a => a.kind === 'picture' && a.ref && !story2.off.includes(a.v)).map(a => ({ ref: a.ref!, label: a.label, what: a.what })); });
  const issues = useIssues(host, review);
  /** you talk in a video of yours: the edit goes around it */
  const recorded = tl.media.some(m => !m.title && !m.still && !m.key.startsWith('plan-') && !m.ref.startsWith('pic:') && m.hasAudio);
  const pipe = usePipeline({ host, story: story2, auto: autoEdit, review, issues, recorded, showSlides: () => { if (!parts.post) setParts({ post: true }); }, fillAuto, exportTo: where => exportTo(where), begin: () => setOffer(false), open: setTab });
  const working = story2.busy || autoEdit.step || review.busy || busy;
  // ── your own voice, part by part ──
  const voiceParts = partsOfReel(placed.map(f => ({ pid: f.pid, key: f.key, label: f.label, at: f.at, secs: f.secs, most: /^i-cover$/.test(f.key) ? 5 : /^i-(pre|post)$/.test(f.key) ? 8 : f.key === 'i-end' ? 12 : f.id && !f.video && !f.shot ? 15 : 0, title: tl.media.some(m => m.title && m.key === f.mediaKey) })), listIn.map(f => f.label));
  const takeVoice = (part: VoicePart | null, x: MediaItem): string | null => {
    remember();
    const now = voiceParts.find(p => p.id === part?.id) || part;
    const take = voiceLayer(x, now, placed[0]);
    const { by, short } = now ? growth(now, x.secs) : { by: {}, short: Math.max(0, x.secs - tlTotal) };
    const more = now ? now.pieces.reduce((a, p) => a + (by[p.pid!] ? by[p.pid!] - p.secs : 0), 0) : 0, end = now ? now.at + now.secs - 0.05 : 0;
    for (const p of now?.pieces || []) if (by[p.pid!]) { if (/^i-/.test(p.key)) cardSecs(`i-${p.key.slice(2)}`, by[p.pid!]); else pieceSecs(p.pid!, by[p.pid!]); }
    // what comes after it moves along; auto-fill and your other recordings follow their own pictures
    setTl(t => ({ ...t, layers: putVoice(t.layers.map(l => (more > 0 && l.at >= end && !l.mine && !(l.auto && l.auto.at === l.at) ? { ...l, at: Math.round((l.at + more) * 100) / 100 } : l)), take, now) }));
    if (short > 0.1) return `Your voice is ${short.toFixed(1)} s longer than ${now ? 'this part can be' : 'the Reel'}. Say it a little shorter, or make the part longer.`;
    return more > 0.05 ? `It’s on the timeline. The picture stays ${more.toFixed(1)} s longer, so your sentence fits.` : 'It’s on the timeline.';
  };
  const pieceSpots = placed.map(f => `${f.pid}:${f.at}`).join('|');
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only when a piece moved: the same list otherwise
    if (tl.layers.some(l => l.mine)) setTl(t => { const layers = followPieces(t.layers, placed); return layers === t.layers ? t : { ...t, layers }; });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `pieceSpots` is where every piece is
  }, [pieceSpots, tl.layers]);
  const seekTo = (t: number) => { clock.pause(); clock.seek(t); setShowPlan(true); };
  const editNow = (wish = '') => { setOffer(false); if (talk) closeTalk(); setTab('ai'); void autoEdit.start(wish, review.brief); };
  const aiPieces: AiPiece[] = placed.filter(f => f.id).map(f => ({ id: f.id!, label: f.label, secs: f.secs, kind: f.shot ? 'shot' : f.video ? 'video' : 'picture', hasSound: !!f.video && (f.video.volume ?? 1) > 0, now: [f.fx?.look && `look ${f.fx.look}`, f.fx?.effects?.map(e => e.id).join('+'), f.fx?.ramp && `ramp ${f.fx.ramp}`, f.fx?.speed && `${f.fx.speed}x`, f.fx?.move, f.join?.d ? `then ${f.join.type}` : ''].filter(Boolean).join(', ') || undefined }));
  const changed = (!initial && (parts.post || parts.shots || parts.story) ? 1 : 0) + Object.keys(tl.fx || {}).length + Object.keys(tl.joins || {}).length + Object.values(tl.art || {}).filter(isEdited).length + Object.keys(tl.fits || {}).length + (tl.master ? 1 : 0) + (tl.noLight ? 1 : 0) + (tl.beat ? 1 : 0) + (start ? 1 : 0) + tl.media.filter(m => !m.title || m.start > 0 || m.end < m.dur || m.volume !== 1).length + (tl.titled && !tl.media.some(m => m.title) ? 1 : 0) + tl.layers.length + (edits.order ? 1 : 0) + (tl.kinds ? 1 : 0) + edits.removed.length + Object.keys(edits.secs).length + skip.size;
  /** earlier versions of this edit (kept in this browser) */
  const versions = useVersions<Draft>(draftKey);
  const musicNow = mode === 'library' && trackId ? { id: trackId, start, own: true } : undefined;
  const draftNow = (): Draft => ({ tl, slides: madeOn, music: musicNow, edits, skip: [...skip], shotSizes, parts, trailers: Object.fromEntries(Object.entries(filmTrailers).filter(([, x]) => !x.src.stills).map(([k, x]) => [k, { ...x, src: { url: x.src.url } }])) });
  const restore = (was: Draft) => {
    const d = fitDraft(was, madeOn);
    if (d.music && !autoPicked(d.music, tracks, mood, title)) { setMode('library'); setTrackId(d.music.id); setStart(d.music.start); } else if (mode === 'library') setMode('none');
    remember(true);
    setTl(ownBlocks(d.tl, coverAt >= 0, endAt >= 0)); setEdits(d.edits); setSkip(new Set(d.skip)); setShotSizes(d.shotSizes); setPartsState(d.parts); setFilmTrailers(v => ({ ...v, ...d.trailers }));
    setPicked(null); setMore([]);
  };
  const startOver = () => { if (changed) remember(true); setStart(0); setMode('none'); setTl(NO_TRACKS); setEdits(NO_EDITS); setSkip(new Set()); setShotSizes({}); setPartsState({ post: false, shots: false, story: false }); setTab('add'); setRestored(false); keepDraft(draftKey, null); };
  // keys: space, S, Delete, Ctrl+Z / Ctrl+Y (not while you type or another window is open)
  const rootRef = useRef<HTMLDivElement>(null);
  const onTop = () => {
    const mid = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
    return !!mid && !!rootRef.current?.querySelector('#reel-studio')?.contains(mid) && !rootRef.current.querySelector('[role=dialog] [role=dialog]');
  };
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keys.current = e => {
      const el = e.target as HTMLElement;
      if (mini || talk || finding != null || el.closest?.('input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable]') || !onTop()) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const go = e.code === 'Space' && !el.closest?.('button, a, video') ? clock.toggle : !ctrl && e.key.toLowerCase() === 's' ? split : !ctrl && e.key.toLowerCase() === 'f' ? oneFrame : !ctrl && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !el.closest?.('input, [role=slider], [role=tab]') ? () => { clock.pause(); clock.seek((Math.floor(clock.t * fps + 0.1) + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? fps : 1)) / fps); } : e.key === 'Delete' || e.key === 'Backspace' ? removePicked : ctrl && e.key.toLowerCase() === 'z' ? (e.shiftKey ? redo : undo) : ctrl && e.key.toLowerCase() === 'y' ? redo : ctrl && e.key.toLowerCase() === 'd' ? duplicate : ctrl && e.key.toLowerCase() === 'c' && !window.getSelection()?.toString() ? copyGroup : ctrl && e.key.toLowerCase() === 'v' && board ? paste : !ctrl && e.key.toLowerCase() === 'm' ? addMark : e.key === 'Escape' && (picked || pickedPart) ? () => (tab === 'edit' && toolsOn ? closeTools() : (setPicked(null), setMore([]), setPartPick(null))) : null;
      if (go) { e.preventDefault(); go(); }
    };
  });
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, []);
  // the edit is kept in this browser (files you picked for this Reel only, like pictures, can't be)
  useEffect(() => {
    if (initial || (!changed && !restored)) return;
    const t = setTimeout(() => {
      const trailers = Object.fromEntries(Object.entries(filmTrailers).filter(([, x]) => !x.src.stills).map(([k, x]) => [k, { ...x, src: { url: x.src.url } }]));
      keepDraft(draftKey, changed ? ({ tl, slides: madeOn, music: mode === 'library' && trackId ? { id: trackId, start, own: true } : undefined, edits, skip: [...skip], shotSizes, parts, trailers } satisfies Draft) : null);
    }, 800);
    return () => clearTimeout(t);
  }, [initial, restored, changed, draftKey, madeOn, tl, edits, skip, shotSizes, parts, filmTrailers, mode, trackId, start]);

  const summary = [parts.post && (single ? '1 picture' : `${slideCount - new Set([...skip, ...told]).size} slides`), parts.post && extras.length && `${extras.length} of yours`, storyOn && `${editIds.filter(id => /^s\d/.test(id)).length} story`, hasShots && `${loaded.length} film(s) of shots`, tl.media.length && `${tl.media.length} clip${tl.media.length === 1 ? '' : 's'}`].filter(Boolean).join(' + ');

  // while the Reel is made: what the backend is doing, every second
  const making = !!busy?.startsWith('Cutting');
  useEffect(() => {
    if (!making) return;
    const t = setInterval(() => {
      apiFetch('/reels/film-trailers/progress').then(r => r.json()).then((j: { now: { step: string } | null }) => setLive(j.now ? `${j.now.step}…` : null), () => null);
    }, 1000);
    return () => { clearInterval(t); setLive(null); };
  }, [making]);

  /** toQueue: made in the background (the render queue) — you can close this and go on */
  const make = async (toQueue = false) => {
    versions.save(`${toQueue ? 'Queued' : 'Made'} a Reel (${Math.round(total)} s)`, draftNow());
    setNote(null);
    setErr(null); setShowPlan(false);
    setResult(null); setPlain(null); setVoiced(null); setRaw(null); setCoverVersions([]);
    audioRef.current?.pause();
    clock.pause();
    setPlaying(false);
    try {
      setBusy('Drawing the pictures…');
      const built = storyOn ? await story.current?.build() : null;
      const input = planInput(built ? built.films.map(f => ({ title: f.title, cards: f.cards.length, js: f.js })) : null, built?.secs ?? storyInfo.secs);
      const items = withIntro(withFinaleTitle(edited(withMedia(buildPlan(input), tl.media, tl.fx, titleAt)), fin), introPlan);
      const intro = introPlan ? await bookends.current?.buildIntro?.() : null;
      // Instagram's cover frame: the middle of the cover (it's inside the Reel now)
      const introCoverAt = introPlan?.cover ? Math.round(((introPlan.pre ? introPlan.preSecs ?? introPlan.secs : 0) + introPlan.coverSecs / 2) * 10) / 10 : null;
      const fxNow = finaleFx(items, lenOf, fin);
      const titleBlob = items.some(x => isPic(x) && x.pic.kind === 'title') && titleRef.current
        ? await (await fetch(await toJpeg(titleRef.current, { width: 1080, height: 1920, pixelRatio: 1, quality: 0.95 }))).blob() : null;
      const needsPost = items.some(x => isPic(x) && x.pic.kind === 'post');
      const { blobs: post, designs: postDesigns } = needsPost ? await withDesigns(renderImages) : { blobs: [] as Blob[], designs: [] as Array<Design | null> };
      // the slides you changed are drawn again, each with its own changes
      const redrawn = new Map<string, Blob>();
      const changedSlides = items.filter(isPic).filter(x => isEdited(tl.art?.[pieceId(x)]));
      for (const [k, x] of changedSlides.entries()) {
        const id = pieceId(x), ak = placed.find(f => f.pid === id)?.ak;
        if (!ak) continue;
        const d = (x.pic.kind === 'post' && postDesigns[x.pic.i]) || designs[ak];
        if (d === null) continue;
        if (!d) throw new Error('A slide you changed is still opening. Try again in a moment.');
        setBusy(`Drawing your changed slides (${k + 1} of ${changedSlides.length})…`);
        redrawn.set(id, await drawArt(d, tl.art![id]));
      }
      const sigBlob = sig.on ? await renderSignature() : null;
      const blobOf = (r: PicRef): Blob | null => r.kind === 'post' ? post[r.i] || null : r.kind === 'extra' ? extras[r.k]?.file || null : r.kind === 'story' ? built?.films[r.film]?.cards[built.films[r.film].js.indexOf(r.j)] || null : r.kind === 'media' ? null : r.kind === 'title' ? titleBlob : r.kind === 'intro' ? intro?.[r.part] || null : sigBlob;
      if (!items.some(x => !isPic(x) || x.pic.kind === 'media' || blobOf(x.pic))) throw new Error(tl.layers.some(l => !l.off) ? 'Put something on the main track first: a clip, or the post’s slides.' : 'Nothing to put in the Reel — tick the post slides, story slides or trailer shots, or add a clip.');
      let ov: Blob | null = null;
      if (overlay && overlayRef.current) ov = await (await fetch(await toPng(overlayRef.current, { width: 1080, height: 1920, pixelRatio: 1, backgroundColor: 'transparent' }))).blob();
      // every text as see-through pictures, one per state when its words come one by one
      let written = allLayers.map(l => (l.kind === 'text' && !isLight(l) && !l.text?.trim() ? { ...l, off: true } : l));
      const many = written.filter(l => l.kind === 'text' && !l.cine && !l.off).reduce((a, l) => a + textStates(l).length, 0);
      if (many > 130) written = written.map(l => (l.words ? { ...l, words: undefined } : l)); // too many pictures: these texts come all at once
      const pics: Blob[] = [];
      const picsOf = new Map<string, TextPics>();
      const titles = written.filter(l => l.kind === 'text' && l.cine && !l.off);
      // the same light twice is drawn once
      const same = new Map<string, TextPics>();
      for (const [i, l] of titles.entries()) {
        setBusy(`Drawing the title effects (${i + 1} of ${titles.length})…`);
        const from = Math.max(0, lead - l.at);
        if (l.len - from < 0.01) continue;
        const key = JSON.stringify([l.cine, l.text, l.len, from, l.style, l.textSize, l.box, l.fx?.part, l.fx?.enterLen]);
        if (same.has(key)) { picsOf.set(l.id, same.get(key)!); continue; }
        const f = await cineFile(l, sizeOf, from);
        if (!f) throw new Error('A title effect couldn’t be drawn. Try again, or pick a plain design for that text.');
        same.set(key, { pics: [pics.length], box: f.box, seq: f.seq, under: isLight(l) });
        picsOf.set(l.id, same.get(key)!);
        pics.push(f.file);
      }
      const textLayers = written.filter(l => l.kind === 'text' && !l.cine && !l.off);
      if (textLayers.length) {
        flushSync(() => setDrawTexts(true));
        await document.fonts.ready;
        for (const [i, l] of textLayers.entries()) {
          setBusy(`Drawing the texts (${i + 1} of ${textLayers.length})…`);
          const states = textStates(l);
          const els = states.map((_, k) => textRefs.current[`${l.id}|${k}`]);
          const full = els[els.length - 1];
          if (!full) continue;
          // cut to the height of the text, around its middle (it turns and grows around it, as in the preview)
          const content = full.querySelector('[data-text]')!.getBoundingClientRect().height + (l.textSize || 84) * 0.9;
          const mid = (l.box.y + l.box.h / 2) * sizeOf.h;
          const half = Math.max(l.box.h * sizeOf.h, content) / 2;
          const top = Math.max(0, Math.floor(mid - half)), bottom = Math.min(sizeOf.h, Math.ceil(mid + half));
          const nums: number[] = [];
          for (const el of els) {
            const whole = await toCanvas(el!, { width: sizeOf.w, height: sizeOf.h, pixelRatio: 1, backgroundColor: 'transparent' });
            const cut = document.createElement('canvas');
            cut.width = sizeOf.w; cut.height = bottom - top;
            cut.getContext('2d')!.drawImage(whole, 0, -top);
            const b = await new Promise<Blob | null>(ok => cut.toBlob(ok, 'image/png'));
            if (b) { nums.push(pics.length); pics.push(b); }
          }
          picsOf.set(l.id, { pics: nums, box: { x: 0, y: top / sizeOf.h, w: 1, h: (bottom - top) / sizeOf.h } });
        }
        setDrawTexts(false);
      }
      // a cover or ending with effects of its own goes in as a picture on top, inside the Reel
      const inside = { cover: overs.some(o => o.key === 'cover' && o.fx), end: overs.some(o => o.key === 'end' && o.fx) };
      const cardLayers: Array<Record<string, unknown>> = [];
      if (inside.cover || inside.end) {
        const cards = await buildCards();
        for (const o of overs) {
          const b = !o.fx ? null : o.key === 'cover' ? cards?.cover : cards?.end;
          if (!b) continue;
          const isCover = o.key === 'cover';
          cardLayers.push({ kind: 'image', pic: pics.length, at: Math.max(0, o.at - lead), len: o.secs, start: 0, volume: 0, box: { x: 0, y: 0, w: 1, h: 1 }, fit: 'cover', fx: { ...(isCover ? { leave: 'fade' } : { enter: 'fade' }), ...o.fx } });
          pics.push(await cardPicture(b, sizeOf));
        }
        if (inside.cover && cards?.versions?.length) setErr('The other cover versions weren’t made: this cover has effects of its own.');
      }
      const send = async (map: FilmTrailers) => {
        const fd = new FormData();
        // one entry per piece; the transitions are the ones the timeline shows
        const list: Array<{ item: Record<string, unknown>; parts: JoinPiece[] }> = [];
        let n = 0;
        const sent = new Map<Blob, number>();
        // your pictures fill the screen, a slide you want whole is cut to its own shape (once per picture)
        const made = new Map<Blob, Blob>();
        const fitted = async (b: Blob | null, id: string, kind: string) => {
          const how = kind === 'extra' && fitOf(id) === 'fill' ? 'cover' as const : kind === 'post' && fitOf(id) === 'whole' ? 'middle' as const : null;
          if (!b || !how || (how === 'middle' && !(await isTallPicture(b)))) return b;
          if (!made.has(b)) made.set(b, await reshaped(b, how));
          return made.get(b)!;
        };
        /** a picture of yours in the video's shape (once per picture, also when it was split) */
        const stills = new Map<string, Blob>();
        const stillBlob = async (m: MediaClip) => {
          const key = `${m.ref}|${m.size}|${m.focus ?? ''}`;
          if (!stills.has(key)) {
            const r = await fetch(mediaUrl(m.ref)).catch(() => null);
            if (!r?.ok) throw new Error(`The picture “${m.name}” isn’t there any more. Take it out, or put another one in its place.`);
            stills.set(key, m.size === 'fill' ? await covering(await r.blob(), sizeOf, m.focus) : await cardPicture(await r.blob(), sizeOf));
          }
          return stills.get(key)!;
        };
        for (const x of items) {
          if (isPic(x)) {
            const id = pieceId(x);
            const own = x.pic.kind === 'media' ? tl.media.find(m => `m-${m.key}` === id) : undefined;
            if (own?.still) {
              const b = await stillBlob(own);
              if (!sent.has(b)) { fd.append('cards', b, `c${n}.jpg`); sent.set(b, n++); }
              list.push({ item: { card: sent.get(b), secs: x.secs, fx: tl.fx?.[id] }, parts: [{ id, len: x.secs, card: true }] });
              continue;
            }
            if (own) { list.push({ item: { media: own.ref, start: own.start, end: own.end, volume: own.volume, duck: own.duck, hush: own.title ? true : undefined, size: own.size, follow: own.size === 'fill' ? own.follow : undefined, fx: tl.fx?.[id] }, parts: [{ id, len: x.secs, own: true, cutIn: isTitleId(id) }] }); continue; }
            const b = await fitted(redrawn.get(id) || blobOf(x.pic), id, x.pic.kind);
            if (!b) continue;
            // the halves of a split picture are the same file
            const known = sent.get(b);
            if (known === undefined) { fd.append('cards', b, `c${n}.jpg`); sent.set(b, n); }
            const finale = x.pic.kind === 'title';
            list.push({ item: { card: known ?? n++, secs: x.secs, fx: tl.fx?.[id], ...(finale ? { finale } : {}) }, parts: [{ id, len: x.secs, card: true, finale }] });
          } else for (const k of x.shots) {
            const id = shotId(x.film, k);
            const e = fxNow[id] || {};
            const len = e.len ?? lenOf(x.film, k);
            list.push({ item: { film: x.film, shots: [k], fx: tl.fx?.[id] }, parts: [{ id, len, film: x.film, cutIn: e.cutIn }, ...(e.freeze ? [{ id: `fz-${id}`, len: FREEZE_SECS, film: x.film, freeze: true }] : [])] });
          }
        }
        const flat = list.flatMap(x => x.parts);
        const pushes = pulsing && usesMusic && previewSrc ? strongBeats(beatsIn(await listen(previewSrc).catch(() => null), start, lead, tlTotal, hush), 0.45).map(b => Math.round((b.t - lead) * 100) / 100) : [];
        const after = joinsOf(flat, transition, tl.joins, cleanCuts);
        const sequence = list.map(x => ({ ...x.item, join: after[flat.indexOf(x.parts[x.parts.length - 1])] }));
        if (ov) fd.append('overlay', ov, 'overlay.png');
        pics.forEach(b => fd.append('pics', b, 'text.png'));
        if (usesMusic && mode === 'file' && file) fd.append('audio', file, file.name);
        fd.append('options', JSON.stringify({
          films: loaded.map((f, fi) => ({ trailerId: map[f.label].id, clips: map[f.label].clips.map((c, k) => {
            const e = fxNow[shotId(fi, k)] || {};
            return { ...c, end: e.len ? Math.round((c.start + e.len) * 100) / 100 : c.end, size: shotSizes[shotKey(f.label, c.start)] || undefined, speed: e.speed, cutIn: e.cutIn || undefined, freeze: e.freeze || undefined };
          }) })),
          sequence, layers: [...layersForRender(written, lead, sizeOf, id => picsOf.get(id)), ...cardLayers], master: pushes.length ? { ...tl.master, pulse: pushes } : tl.master, timebase: 'reel', fps, transition, cleanCuts, framing, trimBars: clean.trimBars, subs: clean.subs, clarity: clean.clarity, shotZoom: SHOT_SIZES.find(x => x.id === shotSize)?.zoom || 1, shape, motion, motionStyle, audio: effSound,
          trackId: usesMusic && mode === 'library' ? trackId || tracks[0]?.id : undefined,
          audioStart: start, musicVolume: effSound === 'mix' ? Math.min(volume, 0.6) * 0.45 : core.some(p => !p.card) ? volume * 0.7 : volume, fadeOut,
          trailerVolume: trailerVol, cardSeconds: seconds, carrySound,
        }));
        if (toQueue) {
          // the cover and ending go along, drawn now (as they are set now)
          let cards = await buildCards().catch(() => null);
          if (cards && inside.cover) cards = { ...cards, cover: null };
          if (cards && inside.end) cards = { ...cards, end: null };
          if (cards?.cover) fd.append('cover', cards.cover, 'cover.jpg');
          if (cards?.end) fd.append('end', cards.end, 'end.jpg');
          fd.append('bookend', JSON.stringify(cards?.options || {}));
          fd.append('title', title);
          fd.append('caption', finalCaption);
          return apiFetch('/reel-queue', { method: 'POST', body: fd }, 0);
        }
        return apiFetch('/reels/film-trailers/render', { method: 'POST', body: fd }, 0);
      };
      if (toQueue) setBusy('Adding it to the queue…');
      else setBusy(`Cutting the shots and joining ${pieces} pieces — about ${Math.max(15, Math.round(total * (fps === 60 ? 1.6 : 1) * (tl.layers.length || tl.master ? 1.4 : 0.8) + Object.keys(tl.fx || {}).length * 2))} s…`);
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
      if (toQueue) { window.dispatchEvent(new Event(QUEUE_CHANGED)); setNote('Added to the queue. It’s made in the background: close this and go on with the next post. When it’s ready, open it from “Reels” at the bottom left.'); return; }
      const blob = await res.blob();
      const at = res.headers.get('X-Reel-Cover');
      if (res.headers.get('X-Reel-Plain-Cuts')) setErr('The transitions couldn’t be made this time, so this video has plain cuts and is a little longer than the timeline. Change anything and export again to retry.');
      return await finish({ blob, url: URL.createObjectURL(blob), mb: blob.size / 1e6, seconds: res.headers.get('X-Reel-Seconds') || total.toFixed(1), credit: decodeURIComponent(res.headers.get('X-Reel-Credit') || ''), coverAt: introCoverAt ?? (inside.cover && look ? Math.min(look.coverSecs / 2, 1.2) : at ? Number(at) : null), inside });
    } catch (e) {
      setErr((e as Error).message === 'Failed to fetch' ? 'The app isn’t running, so the video couldn’t be made. Open start.bat, wait until it says it’s running, then press the button again. Your timeline is kept.' : (e as Error).message === 'Stopped.' ? 'Stopped. Nothing was lost: change what you like and export again.' : (e as Error).message);
    } finally {
      setBusy(null);
      setDrawTexts(false);
    }
  };

  /** everything the video is made from: unchanged = the file you have is still the timeline */
  const timelineNow = () => JSON.stringify([draftNow(), look, storyInfo, filmTrailers, extras.map(x => x.url), extrasAt, cover, coverSig, mode, trackId, file && [file.name, file.size, file.lastModified], start, volume, fadeOut, effSound, trailerVolume, carrySound, overlay, label, finale, clean, filmCards, endSlide, seconds, transition, cleanCuts, motion, motionStyle, shotSize, framing, sig, shape, fps]);

  const fileName = (r: { url: string }) => `${slug}-reel${coverVersions.length > 1 ? `-${(coverVersions.find(v => v.r.url === r.url)?.label || 'version').toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : ''}.mp4`;
  /** The timeline straight to a file: made first when something changed, then the QR code or the download by itself. */
  const exportTo = async (where: 'phone' | 'file') => {
    const now = timelineNow();
    let r = result && exported === now ? result : null;
    if (!r) { setExported(null); r = await make() || null; if (!r) return false; setExported(now); }
    // the share panel makes what the chosen places need, then shows the QR code or saves the files
    setTab('finish'); setShowPlan(false); setAuto(where === 'phone' ? 'scan' : 'save');
    return true;
  };
  const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs';
  const box = 'space-y-2 rounded-lg border border-slate-700 bg-slate-950/40 p-2.5';
  const moods = [...new Set(tracks.map(t => t.mood))];
  // the single film's trailer file, for the smart edit's cutaways (it uses each film's trailer too)
  const oneTrailer = filmList.length === 1 ? filmTrailers[filmList[0].label] : undefined;
  // Closing throws the Reel away — so only the ✕ closes it (with a check), never a stray click outside.
  const mayClose = () => !(busy || result) || window.confirm(busy ? 'The Reel is still being made. Close and stop?' : 'Close the Reel maker? Download it first if you want to keep this Reel.');
  const close = () => { if (mayClose()) onClose(); };
  /** the arrow at the top, and the browser's Back. False = stays open */
  const goBack = () => {
    if (mini) { onClose(); return true; }
    if (!mayClose()) return false;
    if (!initial && changed) keepDraft(draftKey, draftNow()); // the last second of changes too
    (onAddFilms || onClose)();
    return true;
  };
  useBrowserBack(goBack);
  const lutMap = Object.fromEntries(luts.map(l => [l.id, l.matrix]));
  /** how high the timeline is: its rows, what you dragged it to, or all the room */
  /** the preview has the room to itself: an upright video stands at full height beside the timeline, a wide one gets most of the height above it */
  const roomy = stageOn && !toolsOn && !talk && view.big !== 'rows', side = roomy && sizeOf.h >= sizeOf.w;
  const rowsFit = side || view.big === 'rows' || (!toolsOn && !stageOn) ? 'fill' : view.rowsH ? 'fixed' : 'auto';
  const shownTab: Tab = talk ? 'talk' : (tab === 'shots' && !parts.shots) || (tab === 'story' && !kinds.includes(storyPage)) || (tab === 'slides' && !parts.post) ? 'add' : tab;
  /** the step this tab is in, and the tool with its one-line description */
  const step = STEPS.find(s => s.tools.some(t => t.id === shownTab)) || STEPS[0], stepTool = step.tools.find(t => t.id === shownTab);
  const tabLabel = shownTab === 'story' && storyPage !== 'story' ? STORY_KINDS[kindNo(storyPage)].label : TAB_LABEL[shownTab];
  const clear = () => { setResult(null); setPlain(null); setVoiced(null); setRaw(null); setCoverVersions([]); };
  /** leave the smart edit (what you did there is kept) */
  const closeTalk = () => { setTalk(false); setTabOnly('add'); };
  /** the smart edit is made: it becomes a clip on the timeline (made again, it takes the old one's place) */
  const addTalk = async (r: ReelResultT) => {
    closeTalk();
    setBusy('Putting your edited video on the timeline…');
    setErr(null);
    try {
      const fd = new FormData();
      fd.append('video', r.blob, 'my-edited-video.mp4');
      fd.append('name', 'My edited video');
      const res = await apiFetch('/reel-media/mine', { method: 'POST', body: fd }, 0);
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { message?: string }).message || `Failed (${res.status})`);
      const x = await res.json() as MediaItem;
      const now = fresh.current!;
      const made: MediaClip = { ...clipFrom({ ...x, from: 'mine' }), size: shape === '9:16' ? 'fill' : '1', talk: { credit: r.credit || '', trailer: Object.keys(filmTrailers).length > 0 } };
      const old = talkKey.current;
      if (old && now.hasClip(old)) { now.remember(); setClip(old, { ...made, key: old }); setPicked(`m-${old}`); }
      else { talkKey.current = made.key; now.remember(); now.insertMain([made], afterLine()); }
      clear();
      if (r.credit && mode !== 'none' && !hasShots && !/Animated emoji/.test(r.credit)) { setMode('none'); setErr('Your edited video already has music, so the Reel’s own music is off. Turn it on again under Sound.'); }
    } catch (e) {
      setErr(`Your edited video couldn’t be added (${(e as Error).message === 'Failed to fetch' ? 'backend not reachable' : (e as Error).message}). Open Smart edit again: it’s still there.`);
    } finally { setBusy(null); }
  };
  const openPart = (p: keyof Parts, t: Tab) => { if (!parts[p]) setParts({ [p]: true }); setTab(t); };
  const openShelf = (from: MediaFrom) => { setShelf(from); setTab('clips'); };
  const n = (k: number, one: string, many = `${one}s`) => (k ? `${k} ${k === 1 ? one : many}` : '');
  const shown = (re: RegExp) => placed.filter(f => f.id && re.test(f.id)).length;
  const topCount = (k: string) => tl.layers.filter(l => l.kind === k && !l.off).length;
  // ── what's inside each card of the menu, to look at ──
  const inReel = (id: string) => placed.find(f => f.id && baseId(f.id) === id);
  const seeEdit = (id: string) => { setMore([]); setPicked(id); setShowPlan(true); openEdit(id); };
  /** one slide in or out, on its own */
  const putIn1 = (id: string) => {
    remember();
    const here = editIds.filter(x => baseId(x) === id);
    if (here.length) { dropPictures(here); if (picked && here.includes(picked)) setPicked(null); return; }
    if (/^p\d+$/.test(id)) setSkip(v => { const n = new Set(v); n.delete(Number(id.slice(1))); return n; });
    const about = /^s(\d+)-/.exec(id);
    const byHand = about && isOut(storyInfo.films[Number(about[1])]?.title);
    setEdits(e => ({ ...e, removed: e.removed.filter(x => baseId(x) !== id), ...(byHand ? { alone: [...new Set([...(e.alone || []), id])] } : {}) }));
  };
  const peekOf = (id: string, label: string, node?: React.ReactNode): Peek => { const f = inReel(id); return { id, label, node: f?.node ?? node, on: !!f, onToggle: () => putIn1(id), onEdit: f ? () => seeEdit(f.id!) : undefined }; };
  const postPeek: Peek[] = [
    ...Array.from({ length: slideCount }, (_, i) => i).filter(i => !told.has(i)).map(i => peekOf(`p${i}`, single ? title : `${i + 1} · ${labels[i] || (i === 0 ? 'Cover' : i === slideCount - 1 ? 'End' : 'Slide')}`, postUrls[i] ? <FitPicture src={postUrls[i]} middle={postTall[i] && fitOf(`p${i}`) === 'whole'} /> : undefined)),
    ...extras.map((x, k) => peekOf(`x${k}`, `My picture ${k + 1}`, <FitPicture src={x.url} fill={fitOf(`x${k}`) === 'fill'} />)),
  ];
  const storyPeek = (kind: StoryKind): Peek[] => (storyInfo.slides || []).flatMap((s, i) => (hasText(s.text, kind) ? [peekOf(`s${i}-${kindNo(kind)}`, s.film.title, <StorySlide film={s.film} kind={kind} text={s.text} step={0} steps={1} accent={accent || '#facc15'} showTitle={s.showTitle} hide={!!look?.mystery} />)] : []));
  /** pieces that are in the Reel already */
  const peekAll = (list: Array<Pick<Placed, 'key' | 'label' | 'node' | 'thumb'>>): Peek[] => list.map(f => ({ id: f.key, label: f.label, node: f.node, img: f.thumb, on: true }));
  const peekLayers = (list: Layer[]): Peek[] => list.map(l => ({ id: l.id, label: l.kind === 'text' ? l.text || 'Text' : l.name, img: l.ref && l.kind !== 'sound' ? thumbUrl(l.ref, l.start + 0.3) : undefined, on: true }));
  /** the story, why watch, who it's for …: each its own card, in or out on its own */
  const putKind = (k: StoryKind, on: boolean) => {
    const next = STORY_KINDS.map(x => x.id).filter(x => (x === k ? on : kinds.includes(x)));
    remember();
    setTl(t => ({ ...t, kinds: next.length ? next : undefined }));
    if (next.length > 0 !== parts.story) setParts({ story: next.length > 0 });
    // put in again: all of its slides
    if (on) setEdits(e => ({ ...e, removed: e.removed.filter(id => !new RegExp(`^s\\d+-${kindNo(k)}(~|$)`).test(id)) }));
  };
  const KIND_CARD: Record<StoryKind, { name: string; hint: string; Icon: AddItem['Icon'] }> = {
    story: { name: 'Stories', hint: 'Only the story of each film, after its slide', Icon: BookOpen },
    highlights: { name: 'Highlights', hint: 'Up to 4 points per film, that you pick or write', Icon: Star },
    why: { name: 'Why watch', hint: 'One line per film on why to watch it', Icon: Quote },
    audience: { name: 'Who it’s for', hint: 'One line per film on who will like it', Icon: Users },
    feel: { name: 'What you’ll feel', hint: 'The feelings of each film in a few words', Icon: Heart },
  };
  const kindCards = STORY_KINDS.map(({ id: k }): AddItem => {
    const on = kinds.includes(k), c = KIND_CARD[k];
    return { id: k, ...c, now: on ? n(shown(new RegExp(`^s\\d+-${kindNo(k)}(~|$)`)), 'slide') || 'Nothing in it yet' : '', peek: storyPeek(k), onOpen: () => { if (!on) putKind(k, true); setStoryPage(k); setTab('story'); }, onRemove: () => putKind(k, false) };
  });
  const plainText = (l: Layer) => l.kind === 'text' && !l.off && l.auto?.id !== CREDITS && !l.auto?.id.startsWith('name|');
  /** with films: the list of choices opens, and one click (Auto) fills them all; without: your own is added */
  const canAuto = autoFilms.length > 0;
  const addGroups: Array<{ name: string; items: AddItem[]; onAuto?: () => void }> = [
    { name: 'From this post', items: [
      ...(slideCount > 0 ? [{ id: 'post', Icon: Images, name: single ? 'Post picture' : 'Post slides & pictures', hint: 'The post’s slides, and pictures of your own', now: parts.post ? n(shown(/^[px]\d/), 'picture') || 'On' : '', peek: postPeek, onOpen: () => openPart('post', 'slides'), onRemove: () => setParts({ post: false }) }] : []),
      ...(showBookends ? kindCards.slice(0, 1) : []),
      ...(filmList.length ? [{ id: 'shots', Icon: Film, name: 'Trailer shots', hint: 'The best moments of each film’s trailer, after its slide', now: parts.shots ? n(shown(/^f\d/), 'shot') || 'Pick a trailer' : '', peek: peekAll(placed.filter(f => f.shot && f.id)), onOpen: () => openPart('shots', 'shots'), onRemove: () => setParts({ shots: false }) }] : []),
    ] },
    { name: 'More about each film', items: showBookends ? kindCards.slice(1) : [] },
    { name: 'Your own videos', items: [
      { id: 'mine', Icon: Smartphone, name: 'My videos', hint: 'From your phone or computer, or record yourself', now: n(tl.media.filter(m => !m.talk && !m.title && !m.key.startsWith(PLANNED)).length, 'clip'), peek: peekAll(placed.filter(f => f.mediaKey && !f.mediaKey.startsWith(PLANNED) && !isTitleId(f.id))), onOpen: () => openShelf('mine') },
      { id: 'voice', Icon: Mic, name: 'My voice', hint: 'Talk over each film yourself, instead of an AI voice', now: n(tl.layers.filter(l => l.mine).length, 'recording'), onOpen: () => setTab('voice') },
      { id: 'talk', Icon: Mic, name: 'Smart edit my video', hint: 'You talking: pauses cut, the film shown while you talk about it', now: n(talks.length, 'edited video'), onOpen: () => { clock.pause(); setTalkUsed(true); setTalk(true); setTab('talk'); } },
      { id: 'cut', Icon: Scissors, name: 'My cuts', hint: 'Pieces you cut from a longer file, also by person', onOpen: () => openShelf('cut') },
    ] },
    { name: 'Extras', onAuto: canAuto ? () => startAuto('all') : undefined, items: [
      { id: 'text', Icon: Type, name: 'Text', hint: 'Drawn like a film title: gold, sparks, glitch, neon…', now: n(tl.layers.filter(plainText).length, 'text'), peek: peekLayers(tl.layers.filter(plainText)), onAuto: canAuto ? () => startAuto('text') : undefined, onOpen: () => (canAuto ? openAuto('text') : ownAuto('text')) },
      { id: 'name', Icon: Type, name: 'Name caption', hint: 'A name and who they are, on a golden plate', now: n([...autoOn.keys()].filter(k => k.startsWith('name|')).length, 'name'), onAuto: canAuto ? () => startAuto('name') : undefined, onOpen: () => (canAuto ? openAuto('name') : addNameCaption()) },
      { id: 'credits', Icon: Type, name: 'Rolling credits', hint: 'Golden names rolling up, like a film’s end', now: creditsLayer ? 'On' : '', onAuto: canAuto ? () => startAuto('credits') : undefined, onOpen: () => (canAuto ? openAuto('credits') : addCredits()) },
      { id: 'library', Icon: Sparkles, name: 'GIFs, sounds & library', hint: 'Funny GIFs that slam in with sparks, sounds, free clips', now: n(topCount('gif') + topCount('sound'), 'extra'), peek: peekLayers(tl.layers.filter(l => (l.kind === 'gif' || l.kind === 'sound') && !l.off)), onAuto: canAuto ? () => startAuto('fun') : undefined, onOpen: () => (canAuto ? openAuto('fun') : openShelf('library')) },
      { id: 'music', Icon: Music, name: 'Music', hint: 'A free track that suits the film, or your own file', now: usesMusic ? (mode === 'file' ? file?.name : track?.title) || 'On' : '', onAuto: canAuto && !usesMusic ? () => startAuto('music') : undefined, onOpen: () => setTab('look') },
      ...(bookendsOn ? [{ id: 'cover', Icon: Clapperboard, name: 'Cover & ending', hint: 'The hook at the start and the last card', now: [look?.cover && 'cover', look?.end && 'ending'].filter(Boolean).join(' + '), peek: peekAll([...placed, ...overs].filter(f => /^[ic]-/.test(f.sel || ''))), onOpen: () => setTab('cover') }] : []),
      { id: 'title', Icon: Clapperboard, name: 'My title video', hint: 'Your name, animated: in every Reel, right after the hook', now: tl.media.some(m => m.title) ? 'On' : '', peek: peekAll(placed.filter(f => isTitleId(f.id))), onOpen: () => setTab('sig') },
      { id: 'sig', Icon: PenLine, name: 'My signature', hint: 'Your name card', now: sig.on ? 'On' : '', peek: [{ id: 'sig', label: 'My signature', on: sig.on, node: <FitNode><SignatureCard sig={sig} handle={handle || ''} accent={accent} /></FitNode> }], onOpen: () => setTab('sig') },
    ] },
  ];
  const extraStarts: StartChoice[] = [
    { id: 'texts', Icon: Type, name: 'Texts', hint: 'Your points, facts and rating, drawn like film titles' },
    { id: 'voice', Icon: Mic, name: 'AI voice', hint: 'A voice tells it, when you aren’t in the video' },
    { id: 'music', Icon: Music, name: 'Free music', hint: 'A track that suits the film. Unticked = none' },
  ];
  const starts: StartChoice[] = [
    { id: 'mine', Icon: Smartphone, name: 'My video', hint: 'You talking: it is edited first, and everything else goes around it' },
    ...(slideCount > 0 ? [{ id: 'post', Icon: Images, name: single ? 'The post’s picture' : 'The carousel', hint: single ? 'The picture of this post' : `The ${slideCount} slides of this post` }] : []),
    ...(showBookends ? [{ id: 'story', Icon: BookOpen, name: 'Stories', hint: 'The story of each film, as slides' }] : []),
    ...(filmList.length ? [{ id: 'shots', Icon: Film, name: 'Trailer shots', hint: 'With my video: only where they fit what I say' }] : []),
    { id: 'pictures', Icon: Images, name: 'Film pictures', hint: pictureSources?.length ? 'Posters and stills, found for you, and pictures of your own' : 'Pictures of your own' },
    ...extraStarts,
  ];
  const modes: StartMode[] = [
    { id: 'video', Icon: Clapperboard, name: 'A video', hint: 'From pictures, the trailer, your recording, or a mix', sources: starts, on: ['texts'] },
    { id: 'talk', Icon: Mic, name: 'A video from my recording', hint: 'You talk; the edit goes around what you say', sources: [] },
    ...(slideCount > 1 ? [{ id: 'carousel', Icon: Images, name: 'My carousel as a video', hint: `The ${slideCount} slides move, with a plan you approve. The carousel itself stays as it is`, sources: starts.filter(x => ['post', 'shots', 'pictures', ...EXTRA_IDS].includes(x.id)), on: ['post'] }] : []),
    ...(slideCount > 0 ? [{ id: 'slides', Icon: Images, name: single ? 'A picture post' : 'A carousel', hint: 'Goes back to the post, where you design the slides', sources: [] }] : []),
  ];
  const startWith = (mode: string, picks: string[]) => {
    if (mode === 'slides') { close(); return; }
    const ids = mode === 'talk' ? ['mine', 'shots'] : picks;
    const mine = ids.includes('mine');
    // pictures, slides or shots without you on camera: planned first, and only from what is ticked
    if (!mine && (ids.includes('pictures') || ids.some(x => EXTRA_IDS.includes(x)) || mode === 'carousel')) {
      const src = { pictures: ids.includes('pictures'), trailer: ids.includes('shots'), slides: ids.includes('post') };
      setParts({ post: src.slides, story: ids.includes('story'), shots: false });
      story2.begin(src, { texts: ids.includes('texts'), voice: ids.includes('voice'), music: ids.includes('music') });
      setTab('plan');
      return;
    }
    if (mine && ids.includes('pictures')) story2.begin({ pictures: true, trailer: false, slides: false }, {});
    // with your video the shots aren't pieces of their own: “Edit it for me” takes them from the trailer where you talk about them
    if (mine && ids.includes('shots')) void attachSaved();
    setParts({ post: ids.includes('post'), story: ids.includes('story'), shots: ids.includes('shots') && !mine });
    if (mine) openShelf('mine'); else setTab(ids.includes('shots') ? 'shots' : 'add');
  };
  /** pictures shown shorter, so the whole Reel fits */
  const still = placed.filter(f => f.id && !f.video);
  const stillSecs = still.reduce((a, f) => a + f.secs, 0);
  const canFit = total > most && stillSecs - (total - most + 1) >= still.length;
  const fit = () => { remember(); const k = (stillSecs - (total - most + 1)) / stillSecs; setEdits(e => ({ ...e, secs: { ...e.secs, ...Object.fromEntries(still.map(f => [f.id!, Math.max(Math.min(1, f.secs), Math.floor(f.secs * k * 10) / 10)])) } })); };
  // Its own frame on top of everything (not inside the page, so the page's header can't cover it).
  return (
    <Overlay>
    <div ref={rootRef} onClick={e => e.stopPropagation()} className={`fixed inset-0 z-[92] flex items-center justify-center ${view.full ? '' : 'p-2 sm:p-4'} ${mini ? 'pointer-events-none' : 'bg-black/80'}`}>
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
      <div style={{ position: 'fixed', left: -36000, top: 0, pointerEvents: 'none' }} aria-hidden>
        {drawTexts && tl.layers.filter(l => l.kind === 'text' && !l.cine && !l.off).flatMap(l => textStates(l).map((x, k) => <div key={`${l.id}|${k}`} ref={el => { textRefs.current[`${l.id}|${k}`] = el; }}><TextCard l={l} size={sizeOf} accent={accent || '#facc15'} state={x} /></div>))}
      </div>
      <div id="reel-studio" role="dialog" aria-label="Reel maker" className={`flex w-full flex-col overflow-hidden bg-slate-900 shadow-2xl ${view.full ? 'h-full' : 'h-[97vh] max-w-[1600px] rounded-xl border border-slate-700'} ${mini ? 'hidden' : ''}`}>
        <div className="flex shrink-0 items-center gap-3 border-b border-slate-800 px-4 py-2">
          <button onClick={goBack} title={onAddFilms ? 'Add, insert or take out films. Your video is kept and opens again after it' : 'Back to the post'} className="flex shrink-0 items-center gap-1.5 rounded-md bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"><ArrowLeft className="h-4 w-4" /> {onAddFilms ? 'Back · add more films' : 'Back'}</button>
          <h3 className="flex min-w-0 items-center gap-2 font-bold"><Clapperboard className="h-5 w-5 shrink-0 text-pink-400" /> <span className="shrink-0">Make a video</span> <span className="truncate text-xs font-normal text-slate-400">{title}{!talk && summary ? ` · ${summary}` : ''}</span></h3>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <VersionsMenu v={versions} now={draftNow} onRestore={restore} />
            <ViralReelsButton title={filmsIn[0]?.title || title} year={filmsIn[0]?.year} onUse={t => { closeTalk(); setFromReel(t); setTab('from'); }} />
            <button onClick={() => { clock.pause(); setMini(true); }} title="Tuck it away and keep working — the Reel keeps making" className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"><Minimize2 className="h-4 w-4" /> Minimise</button>
            <button onClick={() => setView(v => ({ ...v, full: !v.full }))} aria-pressed={view.full} aria-label={view.full ? 'Smaller window' : 'Fill the screen'} title={view.full ? 'Smaller window' : 'Fill the screen'} className="rounded-md p-1 text-slate-300 hover:bg-slate-800 hover:text-white"><Maximize2 className="h-4 w-4" /></button>
            <button onClick={close} aria-label="Close" title="Close" className="p-1 text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-slate-800 bg-slate-950/40 px-4 py-2 text-xs">
          <button onClick={() => { if (talk) closeTalk(); setTab('pipe'); }} aria-pressed={toolsOn && shownTab === 'pipe'} title="One button for the whole video. You choose which steps run" className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold text-white ${toolsOn && shownTab === 'pipe' ? 'bg-pink-500 ring-2 ring-pink-300' : 'bg-pink-600 hover:bg-pink-500'}`}>{working ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Make it for me</button>
          <span className="px-1 text-slate-400">or do it yourself</span>
          <div role="tablist" aria-label="Sections" className="flex overflow-hidden rounded-md border border-slate-700">
            {STEPS.map((s, i) => { const on = toolsOn && shownTab !== 'pipe' && s === step; return (
              <button key={s.id} role="tab" aria-selected={on} title={s.hint} onClick={() => { if (talk) closeTalk(); if (!on) setTab(s === step && shownTab !== 'pipe' ? tab : s.tools[0].id); }} className={`px-3.5 py-1.5 font-semibold ${on ? 'bg-slate-200 text-slate-900' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'}`}>{i + 1}. {s.label}</button>
            ); })}
          </div>
        </div>

        <PipelineStrip p={pipe} recorded={recorded} busy={working} onOpen={() => setTab('pipe')} />
        <div className={`flex min-h-0 flex-1 ${side ? 'flex-row-reverse' : 'flex-col'}`}>
        <div style={side ? { width: view.sideW || `min(50vw, max(280px, calc((100vh - 150px) * ${(sizeOf.w / sizeOf.h).toFixed(4)} + 24px)))` } : toolsOn || stageOn ? view.big === 'rows' ? { height: '36%' } : undefined : { height: 36 }} className={`flex min-h-0 ${(toolsOn || stageOn) && view.big !== 'rows' && !side ? 'flex-1' : 'shrink-0'}`}>
          {!toolsOn && !side && <Strip label={tabLabel} wide={!stageOn} onOpen={() => setTab(tab)} />}
          <div className={toolsOn ? 'flex min-w-0 flex-1 flex-col border-r border-slate-800' : 'hidden'}>
            <div className="flex h-8 shrink-0 items-center border-b border-slate-800/70 pl-4 pr-2 text-xs">{ADD_TABS.includes(shownTab) && <BackToAdd onBack={() => (talk ? closeTalk() : setTab('add'))} />}<span className="font-semibold text-slate-300">{tabLabel}</span>
              <PanelButtons name="this panel" big={view.big === 'tools'} onMin={() => setView(v => ({ ...v, tools: 'min', big: v.big === 'tools' ? null : v.big }))} onBig={() => setView(v => ({ ...v, big: v.big === 'tools' ? null : 'tools' }))} onClose={closeTools} /></div>
          {stepTool && (
            <div className="shrink-0 space-y-1.5 border-b border-slate-800/70 px-4 py-2 text-xs">
              {step.tools.length > 1 && <div role="tablist" aria-label={`Tools in ${step.label}`} className="flex flex-wrap gap-1.5">{step.tools.map(t => <button key={t.id} role="tab" aria-selected={t === stepTool} title={t.does} onClick={() => setTab(t.id)} className={`rounded-md px-2.5 py-1 font-semibold ${t === stepTool ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'}`}>{t.label}</button>)}</div>}
              <p className="text-slate-300">{stepTool.does}</p>
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 text-xs text-slate-300">
            {restored && changed > 0 && !talk && <p className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-sky-900 bg-sky-950/40 px-3 py-2 text-sky-200">Your last edit of this post is back.<button onClick={startOver} className="font-semibold underline underline-offset-2 hover:text-white">Start fresh</button><button onClick={() => setRestored(false)} aria-label="Hide this" className="ml-auto"><X className="h-3.5 w-3.5" /></button></p>}
            {offer && !autoEdit.step && shownTab !== 'pipe' && (
              <div role="status" className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-pink-700 bg-pink-950/40 px-3 py-2.5 text-slate-100">
                <span className="min-w-52 flex-1">You added a video. Shall I listen to it, go through the whole trailer, and put stories, pictures and trailer shots where you talk about them?</span>
                <button onClick={() => editNow()} className="flex items-center gap-1.5 rounded-md bg-pink-600 px-3 py-1.5 font-semibold text-white hover:bg-pink-500"><WandSparkles className="h-3.5 w-3.5" /> Arrange it for me</button>
                <button onClick={() => setOffer(false)} className="rounded-md bg-slate-800 px-3 py-1.5 font-semibold text-slate-100 hover:bg-slate-700">I’ll do it myself</button>
              </div>
            )}
            {note && <p role="status" className="mb-3 flex items-start gap-2 rounded-md border border-emerald-800 bg-emerald-950/40 px-3 py-2 text-emerald-200"><span className="flex-1">{note}</span><button onClick={() => setNote(null)} aria-label="Hide this"><X className="h-3.5 w-3.5" /></button></p>}
            {err && <p role="alert" className="mb-3 flex items-start gap-2 rounded-md border border-amber-800/60 bg-amber-950/30 px-3 py-2 text-amber-200"><span className="flex-1">{err}</span><button onClick={() => setErr(null)} aria-label="Hide this"><X className="h-3.5 w-3.5" /></button></p>}
            {shownTab === 'edit' && cardAdded && (
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-slate-700 p-3"><span>“{card!.label}” is added {cardPart === 'end' ? 'after' : 'before'} the Reel. Effects work when it plays over the Reel.</span>
                <button onClick={() => { remember(); putCard(cardPart === 'end' ? { endMode: 'over' } : { coverMode: 'over' }); }} className="rounded-md bg-pink-600 px-2.5 py-1 font-semibold text-white hover:bg-pink-500">Play it over the Reel</button></div>
            )}
            {shownTab === 'edit' && cardAdded && partsView}
            {allCovers && look?.cover && <SceneGallery theme={look.coverTheme} current={look.cover.style.replace(/^sc:/, '')} render={id => <div style={{ marginTop: -285 }}><HookCover {...look.cover!} style={`sc:${id}`} /></div>} onPick={id => { remember(); putCard({ coverStyle: `sc:${id}` }); }} onClose={() => setAllCovers(false)} />}
            {[...toRead].map(([ak, node]) => <ReadDesign key={ak} onDone={d => setDesigns(v => ({ ...v, [ak]: d }))}>{node}</ReadDesign>)}
            <ToolCtx.Provider value={{ onTry, onUsed: () => { if (scene) { setTrying(null); clock.pause(); clock.seek(scene.from); } } }}>
            {shownTab === 'from' && <ReelFrom chosen={fromReel} onChoose={setFromReel} title={filmList.length === 1 ? filmList[0].label : title} year={reelFilms.length === 1 ? reelFilms[0].year : undefined} pieces={fromPieces} texts={tl.layers.filter(l => l.kind === 'text').length} total={tlTotal} moods={moods} onApply={applySteps} />}
            {shownTab === 'edit' && !cardAdded && <ReelPro fit={pieceFit} target={proTarget} tab={fxTab} onTab={setFxTab} clock={clock} onSecs={pickedFrame?.id && !pickedFrame.video ? v => pieceSecs(pickedFrame.id!, v) : null}
              partsView={partsView}
              luts={luts} onLut={l => setLuts(v => [l, ...v.filter(x => x.id !== l.id)])} beatsState={beatMsg} onStart={remember} onFx={putFx}
              onLayer={p => layer && setLayer(layer.id, p)} onJoin={j => proTarget.afterId && setJoin(proTarget.afterId, j)}
              onJoinAll={j => setTl(t => ({ ...t, joins: { ...t.joins, ...Object.fromEntries(mainPieces.slice(0, -1).map(f => [f.pid!, j])) } }))}
              onCopy={() => setCopied(lookOf(proTarget.fx))} onPaste={copied ? () => { remember(); putFx(copied); } : null} onAll={pickedFrame ? () => everyPiece(pickedFrame.fx) : null}
              onFreeze={pickedFrame?.video ? freezeHere : null} onTrimTo={layer || pickedFrame?.video ? trimTo : null} onDetach={pickedFrame?.video && !pickedFrame.fx?.speed && !pickedFrame.fx?.ramp && !pickedFrame.fx?.reverse && !pickedFrame.fx?.still ? detach : null}
              onWhole={() => setPicked(null)} onCaptions={proTarget.src && !proTarget.fx?.reverse && !proTarget.fx?.still ? writeCaptions : null} onFollow={layer?.kind === 'text' ? followFace : null} onPasteCaptions={pasteCaptions} onBeats={usesMusic && previewSrc ? readBeats : null} onCutToBeats={shownBeats.length ? () => void fitEdit({ pace: 'near', extras: false, pulse: false }) : null} onAddText={d => addStyled(d, clock.t)} />}
            {shownTab === 'script' && <ScriptPanel subject={scriptSubject} handle={handle} onHook={putScriptTexts} />}
            {shownTab === 'voice' && <MyVoice parts={voiceParts} layers={tl.layers} lines={{ ...aiLines(tl.layers, voiceParts, story2.draft?.segs.map(s => s.say).filter(Boolean) || []), ...tl.say }} clock={clock} total={tlTotal} ai={tl.layers.filter(isAiVoice).length} subject={scriptSubject}
              onLine={(id, text) => setTl(t => ({ ...t, say: { ...t.say, [id]: text } }))}
              onLines={s => { const got = linesFrom(s, voiceParts); remember(); setTl(t => ({ ...t, say: { ...got, ...Object.fromEntries(Object.entries(t.say || {}).filter(([, v]) => v.trim())) } })); return Object.keys(got).length; }}
              onTake={takeVoice} onRemove={id => { remember(); setTl(t => ({ ...t, layers: t.layers.filter(l => l.id !== id) })); }} />}
            {shownTab === 'ai' && <div className="mb-5"><EditForMe e={autoEdit} onStart={editNow} /></div>}
            {shownTab === 'review' && <ReviewPanel r={review} films={listIn.map(f => f.label)} onSeek={seekTo} onEdit={() => editNow()} />}
            {shownTab === 'chat' && <EditChat r={review} undo={undo} talk={tl.media.some(m => !m.title && !m.still && !m.key.startsWith('plan-'))} />}
            {shownTab === 'check' && <CheckPanel issues={issues} r={review} onSeek={seekTo} />}
            {shownTab === 'ai' && <ReelAi title={title} films={listIn.map(f => f.label)} pieces={aiPieces} texts={tl.layers.filter(l => l.kind === 'text').map(l => ({ at: l.at, len: l.len, text: l.text || '' }))} total={tlTotal} moods={moods} onApply={applyAll} hasMusic={usesMusic} onVoice={item => { remember(); addFromTray(item, 'over'); }} />}
            </ToolCtx.Provider>
            {shownTab === 'add' && bare && <ReelStart modes={modes} onStart={startWith} />}
            {shownTab === 'pipe' && <PipelinePanel p={pipe} s={story2} recorded={recorded} slides={slideCount} pictures={!!pictureSources?.length} trailers={filmList.length > 0} listFirst={autoEdit.prefs.listFirst} onListFirst={v => autoEdit.setPrefs({ listFirst: v })} busy={!!working} onPlan={() => setTab('plan')} />}
            {shownTab === 'plan' && <StoryPanel s={story2} talk={recorded} toPlan={pipe.at?.state === 'wait' && pipe.at.queue[pipe.at.i] === 'plan'} moods={moods} slide={id => <Scaled width={54} size={{ w: 1080, h: 1920 }}>{placed.find(f => f.id === id)?.node}</Scaled>} onSeek={g => { const a = story2.draft?.assets.find(q => q.v === g.v), f = a && placed.find(q => q.id === (a.piece || `m-plan-${g.id}`)); if (f) seekTo(f.at + Math.min(0.7, f.secs / 2)); }} onEditTalk={() => setTab('ai')} />}
            {shownTab === 'add' && <ReelAdd groups={addGroups} />}
            {shownTab === 'add' && !bare && <details className="mt-5"><summary className="mb-2 cursor-pointer font-semibold text-slate-200 hover:text-white">Make something else from this post</summary><ReelStart modes={modes} onStart={startWith} /></details>}
            {shownTab === 'auto' && (
              <AutoFill page={autoPage} onPage={setAutoPage} films={autoFilms} data={autoData.got.data} options={autoOptions} busy={autoData.busy} note={autoData.note} on={autoOn}
                onFill={s => void fillAuto(s)} onMix={mixAuto} onClear={clearAuto} onStart={() => remember()} onEdit={editAuto} onOwn={ownAuto}
                onToggle={(list, on) => { remember(); putAuto(on ? list : [], on ? [] : list.map(o => o.id)); }}
                onWords={(id, text) => setTl(t => ({ ...t, layers: t.layers.map(l => (l.auto?.id === id ? { ...l, text, name: text } : l)) }))}
                credits={{ on: !!creditsLayer, films: new Set(autoFilms.filter(f => inCredits(creditsLayer, f)).map(f => f.title)), secs: creditsLayer?.len || 0, toggle: (f, on) => { remember(); putCredits(f, on); }, edit: () => editAuto(CREDITS) }}
                music={{ on: usesMusic && mode === 'library', id: trackId, list: autoTracks, pick: id => { remember(true); pickMusic(id); }, src: id => `${API_BASE}/reels/tracks/${id}/audio` }}
                ends={bookendsOn ? [{ id: 'cover', label: 'Hook cover', on: !!look?.cover, set: on => { remember(true); putCard({ coverOn: on }); } }, { id: 'end', label: 'Ending', on: !!look?.end, set: on => { remember(true); putCard({ endOn: on }); } }] : []}
                sig={{ on: sig.on, label: sig.text || 'My signature', set: on => { remember(true); setSig({ on }); } }} />
            )}
            {shownTab === 'clips' && swap && <p role="status" className="mb-3 flex items-center gap-2 rounded-md border border-pink-700 bg-pink-950/40 px-3 py-2 text-slate-100"><span className="flex-1">Pick the video that takes its place. It keeps the place, length and effects.</span><button onClick={() => setSwap(null)} className="font-semibold underline">Cancel</button></p>}
            {shownTab === 'clips' && <MediaTray key={shelf || ''} open={shelf} films={listIn.map(f => f.label)} clock={clock} onAdd={addFromTray} />}
            <div className={shownTab === 'talk' ? 'space-y-4' : 'hidden'}>
            {talkUsed && (
              <TalkReelEditor renderImages={renderImages} slideLabels={slideLabels ?? (single ? [title] : [])} trailer={oneTrailer?.src.file || null} trailerClips={oneTrailer?.src.file ? oneTrailer.clips : []}
                filmTrailers={filmTrailers} onFilmTrailers={setFilmTrailers} tracks={tracks} accent={accent} handle={handle} previewSlot={talkSlot} timelineSlot={talkDock} onResult={r => { void addTalk(r); }} />
            )}
            </div>
            <div className={shownTab === 'slides' ? 'space-y-4' : 'hidden'}>
              {look?.mystery && (parts.post || (parts.shots && overlay)) && (
                <p className="rounded-md border border-amber-800/60 bg-amber-950/30 p-2 text-[11px] text-amber-200">🕵 Mystery cover: {parts.post ? <>the post’s title slides (they show the name) now play <b>at the end, as the reveal</b> — drag them anywhere in the preview, or remove them</> : <>the <b>title on top of the shots</b> names the film — untick it under Trailer shots</>}. Story slides already hide the poster and name.</p>
              )}
            {parts.post && (
              <section className={box}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-200"><Images className="h-3.5 w-3.5" /> {single ? 'Post picture' : 'Post slides'}</span>
                  <label className="flex items-center gap-1.5">{single ? 'Length' : 'Each slide'}
                    <select value={seconds} onChange={e => setSeconds(Number(e.target.value))} className={sel}>
                      {(single ? [3, 4, 5, 7, 10, 12, 15] : [1.5, 2, 2.5, 3, 4, 5, 6, 8]).map(v => <option key={v} value={v}>{v} s</option>)}
                    </select>
                  </label>
                </div>
                <PeekGrid items={postPeek} />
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

            </div>
            <div className={shownTab === 'story' ? 'space-y-4' : 'hidden'}>
            {showBookends && <StorySlides films={reelFilms} accent={accent} controlRef={story} onInfo={setStoryInfo} mystery={!!look?.mystery} on={kinds} page={storyPage} item={(i, k) => peekOf(`s${i}-${kindNo(k)}`, '')} />}

            </div>
            {(shownTab === 'sig' || shownTab === 'cover') && <label className="flex items-center gap-1.5 text-xs text-slate-300"><input type="checkbox" checked={!tl.noLight} onChange={e => { const on = e.target.checked; remember(); setTl(t => ({ ...t, noLight: on ? undefined : true })); }} /> Light and golden dust sweep over the cover, the ending and the signature</label>}
            <div className={shownTab === 'sig' ? 'space-y-4' : 'hidden'}>
            <TitleSettings prefs={myTitle.prefs} list={myTitle.list} item={myTitle.item} onChange={changeTitle} inReel={tl.media.some(m => m.title)} onHere={titleHere} />
            <SignatureSettings sig={sig} set={setSig} handle={handle || ''} accent={accent} trailer={false} />
            </div>
            <div className={shownTab === 'shots' ? 'space-y-4' : 'hidden'}>
            {parts.shots && (
              <section className={box}>
                <div className="flex items-center gap-1.5 font-semibold text-slate-200"><Film className="h-3.5 w-3.5" /> Trailer shots</div>
                {filmList.length
                  ? <FilmShots films={listIn} value={filmTrailers} onChange={setFilmTrailers} cut={cut} onCut={setCut} trailerTitles={trailerTitles} />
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
            </div>
            <div className={shownTab === 'cover' ? 'space-y-4' : 'hidden'}>
            {bookendsOn && <ReelBookends ctx={ctx} films={reelFilms} out={outTitles} handle={handle || ''} accent={accent} controlRef={bookends} coverInReel={coverBlock} endInReel={endInReel} shown={shownTab === 'cover' && toolsOn} onLook={setLook} storyOn={storyOn} firstSlide={async () => (await renderImages())[0] || null} />}
            {raw && bookendsOn && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                Changed the cover or ending?
                <button disabled={!!busy} onClick={() => { if (voiced && !window.confirm('Your voice-over is on this Reel — put the new cover on and record the voice again?')) return; finish(raw); }}
                  className="rounded bg-amber-700 px-2 py-0.5 font-semibold text-white hover:bg-amber-600 disabled:opacity-50">↻ Put it on this Reel</button>
                <span>(no need to make the Reel again)</span>
              </div>
            )}
            </div>
            <div className={shownTab === 'look' ? 'space-y-4' : 'hidden'}>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-slate-200">Video size</span>
                {SHAPES.map(x => (
                  <button key={x.id} onClick={() => setShape(x.id)} title={`${x.hint} · ${x.w}×${x.h}`}
                    className={`flex items-center gap-1.5 rounded-md px-2 py-1 ${shape === x.id ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
                    <span className="inline-block border-2 border-current" style={{ width: x.w > x.h ? 16 : Math.round((10 * x.w) / x.h * 1.4), height: x.w > x.h ? 9 : 14 }} />{x.label}
                  </button>
                ))}
                <span className="ml-2 font-semibold text-slate-200">Smoothness</span>
                {([30, 60] as const).map(v => (
                  <button key={v} onClick={() => setFps(v)} aria-pressed={fps === v} title={v === 60 ? 'Smoother movement: good for trailer shots, zooms and fast cuts. A bigger file, takes a little longer to make.' : 'The usual Reel'}
                    className={`rounded-md px-2 py-1 ${fps === v ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{v} fps</button>
                ))}
                {shape !== '9:16' && <span className="text-[10px] text-slate-500">{sizeOf.hint}. Cover, story slides and ending keep their middle (where the text is) on a blurred background.</span>}
              </div>

              <section className={box}>
                <div className="font-semibold text-slate-200">Between the pieces</div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5">Transitions
                    <select value={transition} onChange={e => setTransition(e.target.value)} className={sel}>
                      <optgroup label="Styles (best with trailer shots)">{STYLES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</optgroup>
                      <optgroup label="One transition"><option value="mixed">A different one each time</option><option value="none">Plain cuts</option>{TRANSITION_LIST.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</optgroup>
                    </select>
                  </label>
                  {tl.media.length > 1 && <label className="flex items-center gap-1.5" title="No transition between two of your own clips"><input type="checkbox" checked={cleanCuts} onChange={e => setCleanCuts(e.target.checked)} /> Clean cuts between my clips</label>}
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={motion} onChange={e => setMotion(e.target.checked)} /> Movement on pictures</label>
                  {motion && <select value={motionStyle} onChange={e => setMotionStyle(e.target.value)} className={sel}>{MOTIONS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}</select>}
                  <button onClick={() => { setPicked(null); setTab('edit'); setFxTab('looks'); }} className="rounded-md bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-200 hover:bg-slate-700">Looks and effects for the whole Reel</button>
                </div>
              </section>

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
                    {noOwnSound && <span className="text-[11px] text-amber-300">These shots are film pictures: they have no sound of their own{mode === 'none' ? '. Pick “Music only” if you want music.' : ', so music plays.'}</span>}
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
                          <input type="number" min={0} max={600} step="any" value={start} onChange={e => setStart(Math.max(0, Number(e.target.value) || 0))} className={`${sel} w-20`} /> s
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
                <MusicEdit why={!usesMusic ? 'Choose music first: the beats come from it.' : !previewSrc ? 'Choose your music file first.' : null} busy={fitBusy} note={beatMsg} fits={fits} trackId={mode === 'library' ? trackId : ''}
                  onEdit={w => void fitEdit(w)} onMusic={() => void fitMusic()} onTracks={mode === 'library' && track ? () => void tryTracks() : null}
                  onPick={f => { remember(true); setTrackId(f.id); setStart(f.start); setBeatMsg(fitText(f)); }}
                  onPulseOff={tl.beat?.pulse ? () => { remember(); setTl(t => ({ ...t, beat: { ...t.beat, pulse: false } })); } : null} />
                <p className="text-[11px] text-amber-300/90">Film songs / trending audio: make the Reel with no music (or quiet music) and add the song inside the Instagram app — music added there is licensed, while film songs baked into the video usually get the Reel muted or blocked.</p>
                {(() => {
                  // every sound in the Reel, side by side (batch 4: the mixer)
                  const own = mainPieces.flatMap(f => { const m = f.mediaKey ? tl.media.find(x => x.key === f.mediaKey) : undefined; return m?.hasAudio ? [m] : []; });
                  const lay = tl.layers.filter(l => l.hasAudio && (l.kind === 'sound' || l.kind === 'video'));
                  const rows: Array<{ id: string; name: string; v: number; max: number; on: (v: number) => void }> = [
                    ...(mode !== 'none' ? [{ id: 'music', name: 'Music', v: volume, max: 1.5, on: (v: number) => setVolume(Math.max(0.1, v)) }] : []),
                    ...(hasShots ? [{ id: 'trailer', name: 'Trailer sound', v: trailerVolume, max: 1.5, on: (v: number) => setTrailerVolume(Math.max(0.1, v)) }] : []),
                    ...own.map(m => ({ id: m.key, name: m.name, v: m.volume, max: 2, on: (v: number) => setClip(m.key, { volume: v }) })),
                    ...lay.map(l => ({ id: l.id, name: `${l.kind === 'sound' ? '♪' : '▶'} ${l.name}`, v: l.volume, max: 2, on: (v: number) => setLayer(l.id, { volume: v }) })),
                  ];
                  if (rows.length < 2) return null;
                  return (
                    <section className="space-y-1.5 rounded-md border border-slate-800 p-3" aria-label="Mixer">
                      <div className="font-semibold text-slate-200">Mixer <span className="font-normal text-slate-500">every sound in the Reel; double-click a slider for 100%</span></div>
                      {rows.map(r => (
                        <label key={r.id} className="flex items-center gap-2">
                          <span className="w-40 truncate">{r.name}</span>
                          <input type="range" min={0} max={r.max} step={0.05} value={r.v} onPointerDown={remember} onDoubleClick={() => r.on(1)} onChange={e => r.on(Number(e.target.value))} className="flex-1" aria-label={`${r.name} volume`} />
                          <span className="w-10 text-right tabular-nums">{Math.round(r.v * 100)}%</span>
                        </label>
                      ))}
                    </section>
                  );
                })()}
              </section>
            </div>
            <div className={shownTab === 'finish' ? 'grid items-start gap-4 lg:grid-cols-2' : 'hidden'}>
              <div className="min-w-0 space-y-4">
                {!result && <p className="rounded-lg border border-slate-800 p-4 text-slate-400">Press <b className="text-white">Export to phone</b> or <b className="text-white">Download</b> next to the timeline. The Instagram and YouTube versions, your voice-over and the caption are here afterwards.</p>}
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

            {result && <VideoShareKit auto={auto} onAuto={() => setAuto(null)} cover={ownCover} key={result.url} uses={{ trailer: hasShots || talks.some(m => m.talk!.trailer), ownVoice: !!talks.length || !!voiced || tl.layers.some(l => l.mine && !l.off), musicCredit: credit && !/Animated emoji/.test(credit) ? credit : undefined }} video={result.blob} shape={shape} caption={finalCaption} title={title} handle={handle || '@yourhandle'} youtube={youtube} slug={slug} onShape={s => setShape(s)} />}
            {result && (
              <a href={result.url} download={fileName(result)} className="flex items-center justify-center gap-2 rounded-lg bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-semibold text-slate-200">
                <Download className="w-4 h-4" /> Only this video, as made ({result.mb.toFixed(1)} MB · {result.seconds} s)
              </a>
            )}
            {result && <FinishedFile key={`f-${result.url}`} video={result.blob} seconds={Number(result.seconds)} name={fileName(result)} titles={placed.filter(f => isTitleId(f.id)).map(f => [f.at, f.at + f.secs] as [number, number])} />}
            {/* a reminder only — the Reel can be scanned and downloaded without them */}
            {result && bookendsOn && !(bookended?.cover && bookended?.end) && (
              <div className="space-y-1 rounded-lg border border-amber-600/70 bg-amber-950/30 p-3 text-xs text-amber-100">
                <p className="font-semibold">Tip: a cover and an ending help a Reel do better.</p>
                <p className="text-amber-200/90">
                  This Reel has no {[!bookended?.cover && 'hook cover', !bookended?.end && '“Don’t miss it” ending'].filter(Boolean).join(' or ')}.
                  {' '}To add it: in <b>🎬 Cover &amp; ending</b> tick {[!bookended?.cover && '“Hook cover”', !bookended?.end && '“Don’t miss it ending”'].filter(Boolean).join(' and ')}, then export again.
                </p>
              </div>
            )}
            {result && <p className="text-[11px] text-slate-500">Want a film song? Pick <b>No music</b> (or keep this one quiet), then <b>Export to phone</b> and add the song in Instagram — songs added there are licensed, songs baked into the video can get muted.</p>}
              </div>
              <div className="min-w-0 space-y-4">
            {!result && (
              <div className="rounded-lg border border-fuchsia-900/60 bg-fuchsia-950/20 p-2.5 text-[11px] text-fuchsia-200">
                🎙 <b>Voice-over &amp; webcam:</b> export the Reel first, then <b>“Add your voice &amp; face”</b> appears right here. Or record yourself under <b>Add → My videos</b> and place it on the timeline. You watch the Reel play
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
            <ReelCaption caption={caption} out={outTitles} films={showBookends ? filmsIn : []} handle={handle} credit={credit} onCaption={setCapOut} />
              </div>
            </div>
          </div>
          </div>
          {toolsOn && stageOn && <Divider dir="x" onMove={(d, from) => setView(v => ({ ...v, stageW: Math.max(200, Math.min(window.innerWidth * 0.7, from - d)) }))} onReset={() => setView(v => ({ ...v, stageW: undefined }))} />}
          {!stageOn && <Strip label="Preview" wide={!toolsOn} onOpen={() => setView(v => ({ ...v, stage: 'open', big: v.big === 'tools' ? null : v.big }))} />}

          <div style={toolsOn ? { width: view.stageW || 'clamp(210px,24vw,380px)' } : undefined} className={stageOn ? `flex flex-col gap-2 p-3 text-xs ${toolsOn ? 'shrink-0' : 'min-w-0 flex-1'}` : 'hidden'}>
            <div className="flex h-6 shrink-0 items-center gap-1">
              {result ? (['made', 'plan'] as const).map(k => <button key={k} onClick={() => { clock.pause(); setShowPlan(k === 'plan'); }} className={`rounded-md px-2 py-0.5 font-semibold ${(k === 'plan') === showPlan ? 'bg-slate-200 text-slate-900' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{k === 'made' ? 'Made Reel' : 'Timeline'}</button>) : <span className="font-semibold text-slate-300">Preview</span>}
              {scene && <span className="min-w-0 truncate rounded bg-pink-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">Trying: {trying!.tool.name}</span>}
              <div className="ml-auto flex items-center gap-2">
                {!talk && (!result || showPlan) && <label className="flex items-center gap-1 text-[11px] text-slate-400" title="Shows what Instagram and YouTube buttons and text cover"><input type="checkbox" checked={guide} onChange={e => setGuide(e.target.checked)} /> Safe area</label>}
                {!talk && slideCount > 0 && (parts.post || filmCards) && (!result || showPlan) && <button onClick={drawPost} disabled={drawing} aria-label="Draw the slides again" title="Draw the post’s slides again (after you changed the post)" className="text-slate-400 hover:text-white disabled:opacity-40"><RefreshCw className={`h-3.5 w-3.5 ${drawing ? 'animate-spin' : ''}`} /></button>}
                <PanelButtons name="the preview" big={view.big === 'stage'} onMin={() => setView(v => ({ ...v, stage: 'min', big: v.big === 'stage' ? null : v.big }))} onBig={() => setView(v => ({ ...v, big: v.big === 'stage' ? null : 'stage' }))} />
              </div>
            </div>
            <div className="min-h-0 flex-1">
              {result && !showPlan && !scene ? (
                <div className="flex h-full items-center justify-center"><video src={result.url} controls autoPlay playsInline className="max-h-full max-w-full rounded-lg border border-slate-800 bg-black" /></div>
              ) : talk ? <div ref={setTalkSlot} className="mx-auto h-full max-w-[420px] overflow-y-auto" />
                : <ReelStage clock={scene ? tryClock : clock} frames={scene ? scene.frames : placed} overs={scene ? scene.overs : overs} layers={scene ? withBursts(scene.layers) : allLayers} master={scene ? scene.master : pulses.length ? { ...tl.master, pulse: pulses } : tl.master} luts={lutMap} size={sizeOf} accent={accent || '#facc15'} guide={guide} selected={scene ? null : picked} onSelect={id => { setPicked(id); setMore([]); setPartPick(null); if (id && !scene) openEdit(id); }} onBoxStart={remember}
                  part={scene ? null : partKey} art={open ? tl.art?.[open.id] : undefined} onHold={holdOn} onPull={pullOn}
                  onPick={p => { setPartOn(p && open ? { id: open.id, key: p.key } : null); if (p) { setTab('edit'); setFxTab('parts'); } }}
                  onBox={(id, x, y) => setTl(t => ({ ...t, layers: t.layers.map(l => (l.id === id ? { ...l, box: { ...l.box, x: Math.max(0, Math.min(1 - l.box.w, x)), y: Math.max(0, Math.min(1 - l.box.h, y)) } } : l)) }))}
                  music={!scene && usesMusic && previewSrc ? { src: previewSrc, start, at: lead, volume: effSound === 'mix' ? Math.min(volume, 0.6) * 0.45 : Math.min(1, volume * 0.7), hush } : null}
                  empty="Pick something under “Add to the Reel”" />}
            </div>
          </div>
        </div>

        {side && <Divider dir="x" onMove={(d, from) => setView(v => ({ ...v, sideW: Math.max(220, Math.min(window.innerWidth * 0.65, window.innerWidth - from - d)) }))} onReset={() => setView(v => ({ ...v, sideW: undefined }))} />}
        {(toolsOn || stageOn) && view.big !== 'rows' && !talk && !side && <Divider dir="y" onMove={(d, from) => setView(v => ({ ...v, rowsH: Math.max(150, Math.min(window.innerHeight * 0.75, from - d)) }))} onReset={() => setView(v => ({ ...v, rowsH: undefined }))} />}
        <div style={rowsFit === 'fixed' ? { height: view.rowsH } : undefined} className={`border-t border-slate-700 bg-slate-900 ${rowsFit === 'fill' ? 'min-h-0 min-w-0 flex-1' : 'shrink-0'}`}>
          {talk
            ? <div ref={setTalkDock} className="max-h-[38vh] overflow-y-auto p-2" />
            : (
              <ReelTimeline clock={clock} frames={placed} overs={overs} layers={tl.layers} total={tlTotal} size={sizeOf} selected={picked} part={pickedPart ? partPick : null} master={tl.master}
                onPart={(owner, p) => { setPicked(owner === 'reel' ? null : owner); setPartPick(`${owner}|${p.key}`); setShowPlan(true); setTab('edit'); setFxTab(p.tab); }}
                onFreePart={freePart} onPartSecs={(owner, p, secs) => putFxOn(owner === 'reel' ? null : owner, { [p.side === 'leave' ? 'leaveLen' : 'enterLen']: secs })}
                onJoinLen={(pid, d) => { const j = placed.find(f => f.pid === pid)?.join; if (j) setJoin(pid, { ...j, d }); }} onTool={dropTool}
                also={more} marks={tl.marks || []} onMarks={setMarks} rowState={tl.rows || {}} onRow={toggleRow} onCopy={group.length ? copyGroup : null} onPaste={board ? paste : null}
                musicWave={usesMusic && mode === 'library' && trackId ? { ref: `track:${trackId}`, start, volume } : null}
                onSelect={(id, add) => { if (add) { pick(id, true); return; } pick(id); setPartPick(null); if (id) setShowPlan(true); if (id?.startsWith('join:')) { setTab('edit'); setFxTab('transition'); } else if (id) openEdit(id); if (id && /^[ic]-/.test(id) && toolsOn && ['slides', 'story', 'sig'].includes(tab)) setTab('cover'); }}
                onTrimCard={(sel, secs, how, dx) => cardSecs(sel, secs + (how === 'l' ? -dx : dx))} onMusic={() => { setPicked(null); setTab('look'); }} musicOn={toolsOn && shownTab === 'look'} rows={rowsFit !== 'auto' ? 'fill' : roomy ? 'low' : 'open'}
                tools={<PanelButtons name="the timeline" big={view.big === 'rows'} onBig={() => setView(v => ({ ...v, big: v.big === 'rows' ? null : 'rows' }))} />}
                beats={shownBeats} onAdjust={addAdjust} onDuplicate={layer || pickedFrame?.video ? duplicate : null} onClean={cleanable ? () => void cleanPicked() : null} cleaning={cleaning}
                music={usesMusic ? (mode === 'file' ? file?.name || '' : track ? `${track.title} · ${track.mood}` : '') : ''}
                canSplit={canSplit} undo={undo} redo={redo} onStart={() => { dragFrom.current = tl.layers; remember(); }} onMoveMain={moveMain} onSwap={(a, b) => { remember(); putOrder(editIds.map(x => (x === a ? b : x === b ? a : x))); }} onTrimMain={trimMain}
                onMoveLayer={(from, how, dx) => {
                  // several selected: they move together
                  if (how === 'move' && group.length > 1 && group.includes(from.id)) setTl(t => ({ ...t, layers: t.layers.map(l => { const was = group.includes(l.id) && dragFrom.current.find(x => x.id === l.id); return was ? dragLayer(was, 'move', dx) : l; }) }));
                  else setLayer(from.id, dragLayer(from, how, dx));
                }}
                onDrop={(d, row, to) => { dropOn(d, row, to).catch(e => setErr((e as Error).message)); }}
                onSplit={split} onFrame={oneFrame} fps={fps} onDelete={removePicked} onText={addText}
                inspector={pickedPart ? (
                  <><button onClick={() => { setTab('edit'); setFxTab(pickedPart.tab); }} className="flex h-6 items-center gap-1 rounded bg-pink-600 px-2 font-semibold text-white">Edit</button><b className="text-white">{pickedPart.label}</b><span className="text-slate-400">on {picked ? proTarget.name : 'the whole Reel'}{pickedPart.free && (!picked || pickedFrame) ? '. Drag it, or its edge, to put it on any part of the Reel.' : ''}</span></>
                ) : pickedJoin >= 0 ? (
                  <><b className="text-white">{proTarget.join?.d ? TRANSITION_LIST.find(x => x.id === proTarget.join!.type)?.label : 'Plain cut'}</b><span className="text-slate-400">{proTarget.name}{proTarget.join?.d ? ` · ${proTarget.join.d.toFixed(2)} s. Drag its edges to make it longer or shorter.` : ''}</span></>
                ) : picked && (layer || clip || pickedFrame || cardInfo) ? (
                  <>{Math.round((layer?.len ?? pickedFrame?.secs ?? 9) * fps) === 1 && <span title="What you change here changes this one frame. Undo (Ctrl+Z) puts it back into its piece." className="flex h-6 shrink-0 items-center rounded bg-sky-700 px-2 font-semibold text-white">Only this frame</span>}<ReelInspector key={picked} card={cardInfo} onCardLine={cardLine} onCardSecs={v => cardSecs(picked, v)} onCardOff={removePicked} onWords={wordsTab ? openWords : undefined} layer={layer} clip={clip} frame={pickedFrame} sizes={SHOT_SIZES} sizeDefault={SHOT_SIZES.find(x => x.id === shotSize)?.short || ''} onStart={remember}
                    onLayer={p => layer && setLayer(layer.id, p)} onClip={p => clip && setClip(clip.key, p)} onSecs={v => pieceSecs(picked, v)} onShotSize={v => pickedFrame?.video?.sizeKey && setOwnSize(pickedFrame.video.sizeKey, v)}
                    onMore={() => { setTab('edit'); if (layer?.kind === 'text') setFxTab('text'); }} />{(layer?.kind === 'video' || pickedFrame?.mediaKey) && <button onClick={() => { setSwap(picked); setShelf(undefined); setTab('clips'); }} title="Another video in its place" className="flex h-6 shrink-0 items-center rounded bg-slate-800 px-2 font-semibold text-slate-100 hover:bg-slate-700">Replace</button>}</>
                ) : null}>
                {busy ? <span role="status" className="flex max-w-96 items-center gap-1.5 truncate text-amber-300" title={busy}><Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" /> <span className="truncate">{live || busy}</span>
                  {live && <button onClick={() => { void apiFetch('/reels/film-trailers/stop', { method: 'POST' }); }} className="ml-1 shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-semibold text-slate-200 hover:bg-rose-700">Stop</button>}</span>
                  : <span className={total > most ? 'text-amber-300' : 'text-slate-400'}>{nothing ? 'Nothing on the main track yet' : total > most ? `${total.toFixed(0)} s: too long, ${most} s is the limit` : tl.layers.some(l => !l.off && l.at + l.len > tlTotal + 0.3) ? 'Blocks past the end are cut off' : `about ${total.toFixed(0)} s`}</span>}
                {canFit && !busy && <button onClick={() => fit()} title="Shows the pictures a little shorter" className="h-7 rounded-md bg-amber-600 px-2 font-semibold text-white hover:bg-amber-500">Fit to {most} s</button>}
                <button onClick={() => void make(true)} disabled={!!busy || nothing || (usesMusic && mode === 'file' && !file) || total > most} title="Made in the background, one after another: close this and go on with the next post" className="flex h-7 items-center gap-1 rounded-md bg-slate-800 px-2 font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-40"><ListPlus className="h-3.5 w-3.5" /> Queue</button>
                <PlacePicker disabled={!!busy} />
                <button onClick={() => void exportTo('file')} title={`Saves the video for ${places === 'both' ? 'Instagram and YouTube' : places === 'youtube' ? 'YouTube' : 'Instagram'} on this computer`} disabled={!!busy || nothing || (usesMusic && mode === 'file' && !file) || total > most} className="flex h-7 items-center gap-1 rounded-md bg-slate-800 px-2 font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-40"><Download className="h-3.5 w-3.5" /> Download</button>
                <button onClick={() => void exportTo('phone')} title="Your timeline as one video: the QR code to scan opens by itself" disabled={!!busy || nothing || (usesMusic && mode === 'file' && !file) || total > most} className="flex h-7 items-center gap-1.5 rounded-md bg-pink-600 px-3 font-semibold text-white hover:bg-pink-500 disabled:opacity-40">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Smartphone className="h-3.5 w-3.5" />} Export to phone</button>
              </ReelTimeline>
            )}
        </div>
        {side && <Strip label={tabLabel} wide={false} onOpen={() => setTab(tab)} />}
        </div>
      </div>
      {finding != null && pictureSources?.[finding] && (
        <PhotoPicker title={pictureSources[finding].label} load={pictureSources[finding].load} slotsLeft={Math.max(0, 12 - extras.length)}
          onAdd={picks => { addPicked(picks); }} onClose={() => setFinding(null)} />
      )}
    </div>
    </Overlay>
  );
}
