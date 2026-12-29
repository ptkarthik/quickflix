'use client';
import type { PersonalCtx } from '@/lib/personalCover';
import { SceneCover, SceneEditor, SceneGallery, namesFilm, type SceneEdit } from '@/covers/SceneCover';
import { isMemory, quietScene, sceneById, sceneFor, themeFor } from '@/covers/scenes';
import { PlatformBar } from '@/components/share/PlatformBar';
import { pictureStatus, postFacts } from '@/lib/youtube';
import { Overlay } from './Overlay';
import { titleKeysOnly, useStored } from '@/lib/useStored';
import { DESIGNED, instagramTakes, isDesigned, reshape, soundSize, SlideSize } from '@/lib/slideSize';
import { SlideSizeSelect } from './SlideSizeSelect';
import React, { useEffect, useRef, useState } from 'react';
import { toJpeg } from '@/lib/snapshot';
import { Check, ChevronDown, ChevronUp, Copy, Download, Eye, LayoutTemplate, Loader2, MessageSquareQuote, RotateCcw, X, SlidersHorizontal } from 'lucide-react';
import { followTitles } from '@/lib/postOrder';
import { usePostLook, DEFAULT_ADJUST, PostLook, SlideAdjust } from '@/lib/postLook';
import { LookPanel } from './PostLayout';
import { ExtrasMap, TitleExtra, extrasApi, ratingChips, withOneLiners } from '@/lib/extras';
import { ExtrasPanel } from './ExtrasPanel';
import { AiCaptionCopy, displayTitle, posterUrl, proxiedPoster } from '@/lib/ott';
import type { PostDomain, PostItem } from '@/lib/postDomain';
import { CoverSlide, ImageSlide, OutroSlide, SLIDE_H, SLIDE_W, SlideBrand, TallCtx, TitleSlide, heightOf } from './OttSlides';
import { InstagramPublish } from './InstagramPublish';
import { HashtagChips } from './HashtagChips';
import { ReelMaker, musicMoodFor } from './ReelMaker';
import { trailerTitleOf } from './YouTubeMarker';
import { hookIdeas, reelFilmOf } from '@/lib/reelHooks';
import { InstagramPreview, PicturePicker, SlideStrip, SlideView } from './CarouselTools';
import { INSIGHT_KINDS, insightSlide, scenesOf, carouselKindsFor, isEmptyInfo, kindLabel, slideStage, InfoKind, InfoSlide, InfoSlideEditor, KIND_LABEL, SlideStyle, TitleSlideNode, newInfoSlide, newPhotoSlide } from './TitleSlides';
import { PhotoPicker } from './PhotoPicker';
import { insightOf } from '@/lib/insights';
import { recountText } from '@/lib/readyPosts';
import { DEFAULT_DESIGN, OUTRO_SHOWS_SUB, OUTRO_SUBS, SlideDesignChoice, outroSubFor, resolveBackdrop, resolveOutro, COVER_DESIGNS } from './SlideDesigns';

/** your own end-slide words for one post ('' = the app's wording) */
interface EndWords { line: string; sub: string }
const NO_END: EndWords = { line: '', sub: '' };
/** ideas for the end slide's main line (you can type anything) */
const END_LINE_IDEAS = [
  'Tag your movie buddy 👇', 'Which one are you watching first?', 'Save this for movie night 🍿', 'Agree with my list?',
  'Comment your #1 👇', 'Follow for more lists like this', 'Which one did I miss?', 'Rate my picks out of 10',
  'Share this with your group chat', 'Watched any of these?',
];
import { DesignControls, DesignGallery } from './DesignGallery';
import { AiCaptionBar } from './AiCaptionBar';
import { WhereResult, captionWithWhereList, whereApi, whereShort, whereSlideText } from '@/lib/where';
import { ThemePicker } from './ThemePicker';
import { DEFAULT_CHOICE, PostTheme, THEME_PRESETS, ThemeChoice, resolveTheme } from '@/lib/themes';
import { THEME_CATEGORIES, THEME_LIBRARY } from '@/lib/themeLibrary';
import { useCustomThemes, usePalettes } from '@/lib/useThemes';

/** Your own slide: uploaded thumbnail / AI poster / web picture / a post made in the editor. */
export interface CustomSlide {
  id: string;
  src: string;
  label: string;
  fit: 'cover' | 'contain';
  text: string;
  /** Finished design (from the editor) — shown exactly, without the handle/page footer. */
  bare: boolean;
  /** An info slide about one title in this carousel (story / highlights / my take / where to watch …). */
  info?: { titleId: string; slide: InfoSlide };
}

export const newCustomSlide = (src: string, label: string, bare = false): CustomSlide => ({ id: crypto.randomUUID(), src, label, fit: 'cover', text: '', bare });

/** Keep your arrangement; new slides go before the end slide, a re-enabled cover goes first. */
function mergeOrder(order: string[], all: string[]): string[] {
  const valid = new Set(all);
  const out = order.filter(k => valid.has(k));
  for (const k of all) {
    if (out.includes(k)) continue;
    const outro = out.indexOf('outro');
    if (k === 'cover') out.unshift(k);
    else if (k !== 'outro' && outro >= 0) out.splice(outro, 0, k);
    else out.push(k);
  }
  return out;
}

const MAX_SLIDES = 20; // Instagram carousel limit (app)
const PREVIEW_SCALE = 0.26;
/** the story slide the app puts right after each title (the poster slide itself never carries the story) */
const storyId = (titleId: string) => `story-${titleId}`;
const isAutoStory = (c: CustomSlide) => c.id.startsWith('story-');
/** what people loved, didn't accept and take away: the app's slide after each title */
const glanceId = (titleId: string) => `glance-${titleId}`;
const isAutoGlance = (c: CustomSlide) => c.id.startsWith('glance-');
/** covers of words only (no drawing) */
const WORD_COVERS = COVER_DESIGNS.filter(d => d.reveal === 'hidden').map(d => ({ id: d.id, name: d.name }));
/** cover + title & story for each + end slide must fit Instagram's limit */
const MAX_WITH_STORY = Math.floor((MAX_SLIDES - 2) / 2);
/** with the story AND what people think on slides of their own */
const MAX_WITH_BOTH = Math.floor((MAX_SLIDES - 2) / 3);
/** the first sentence or so of a story, for a slide that also says what people think */
const shortStory = (t: string) => { const s = t.trim(); if (s.length <= 170) return s; const cut = s.slice(0, 170); const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? ')); return end > 60 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`; };

export interface TitleSlideExtras {
  rank?: number;
  note?: string;
  dateLine?: string;
  prevDateLine?: string;
  badge?: string;
  metaLine?: string;
  ratingText?: string;
  keepPill?: boolean;
  verdict?: string;
  sticker?: React.ReactNode;
}

/**
 * The carousel half of a post: slide strip (drag to arrange, change pictures, add your own slides),
 * per-slide themes, Instagram preview, JPEG download, one-click posting and the caption.
 * The desk (OTT / cinema) supplies the titles, the wording and the caption template.
 */
export function CarouselComposer({
  domain, items, pool, brand, controlsTop, controls, cover, outroLine, titleExtras, coverSticker,
  includeOutro, setIncludeOutro, hideCover, setHideCover, customSlides, setCustomSlides,
  captionTemplate, aiRequest, captionKey, publishKind, slug, onRemoveItem, onTitleOrder, emptyHint, theme: themeProp, onTheme, onPosted, publishBlocked, addTitles,
}: {
  domain: PostDomain;
  /** Titles on this post (in selection order). */
  items: PostItem[];
  /** Titles whose pictures can be used for your own slides. */
  pool: PostItem[];
  brand: SlideBrand;
  controlsTop: React.ReactNode;
  controls: React.ReactNode;
  cover: { kicker: string; heading: string; subheading: string };
  outroLine: string;
  titleExtras: (r: PostItem, rank: number) => TitleSlideExtras;
  /** a special sticker on the cover ("TOP 7"), given how many titles are on the post */
  coverSticker?: (n: number) => React.ReactNode;
  includeOutro: boolean;
  setIncludeOutro: (v: boolean) => void;
  hideCover: boolean;
  setHideCover: (v: boolean) => void;
  customSlides: CustomSlide[];
  setCustomSlides: React.Dispatch<React.SetStateAction<CustomSlide[]>>;
  /** Caption from the template, given the titles in your slide order and the optional AI lines. */
  captionTemplate: (ordered: PostItem[], ai: AiCaptionCopy | null) => string;
  aiRequest: (ordered: PostItem[], tone: string, language: string) => Promise<AiCaptionCopy>;
  /** When this changes (e.g. you switch post type), the caption goes back to the template. */
  captionKey: string;
  publishKind: string;
  slug: string;
  onRemoveItem: (id: string) => void;
  /** you moved a title among the slides: the post's titles in their new order */
  onTitleOrder?: (ids: string[]) => void;
  emptyHint: string;
  /** a theme chosen from outside (ready-made posts) instead of the desk's remembered one */
  theme?: ThemeChoice;
  onTheme?: (t: ThemeChoice) => void;
  /** opens the list to add or take out titles; `then` is run when you're done with it */
  addTitles?: (then: () => void) => void;
  onPosted?: (permalink: string | null) => void;
  /** e.g. "Accept this post first" — posting stays off until it's resolved */
  publishBlocked?: string | null;
}) {
  const [order, setOrder] = useState<string[]>([]);
  const [overrides, setOverrides] = useState<Record<string, { url: string; label: string }>>({});
  const [picker, setPicker] = useState<null | { kind: 'title'; releaseId: string } | { kind: 'custom'; id: string } | { kind: 'new' }>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  // Remembered per desk: post theme, each title's own theme / picture fit, page numbers.
  const [storedTheme, setStoredTheme] = useStored<ThemeChoice>(`carousel.theme.${domain.kind}`, DEFAULT_CHOICE);
  const themeChoice = themeProp ?? storedTheme;
  const setThemeChoice = (t: ThemeChoice) => (onTheme ? onTheme(t) : setStoredTheme(t));
  /** Per-slide theme override: slide key → theme base id ('auto' | preset | custom). */
  const [slideThemes, setSlideThemes] = useStored<Record<string, string>>(`carousel.slideThemes.${domain.kind}`, {}, titleKeysOnly);
  /** The picture on every title slide: fills the slide (default) / poster card / the whole picture; and slides with their own choice. */
  const [savedSize, setSize] = useStored<SlideSize>(`carousel.size.${domain.kind}`, DESIGNED);
  const size = soundSize(savedSize);
  const [allFit, setAllFit] = useStored<'card' | 'full' | 'fit'>(`carousel.fitAll.${domain.kind}`, 'full');
  const [slideFit, setSlideFit] = useStored<Record<string, 'card' | 'full' | 'fit'>>(`carousel.fit.${domain.kind}`, {}, titleKeysOnly);
  /** Per-slide fine-tuning + optional own layout (what's shown / where) for one slide. */
  const [slideAdjust, setSlideAdjust] = useState<Record<string, SlideAdjust>>({});
  const [slideLooks, setSlideLooks] = useState<Record<string, PostLook>>({});
  const [adjustFor, setAdjustFor] = useState<string | null>(null);
  const setAdj = (key: string, patch: Partial<SlideAdjust>) => setSlideAdjust(m => ({ ...m, [key]: { ...(m[key] || DEFAULT_ADJUST), ...patch } }));
  const [customThemes, addCustomTheme] = useCustomThemes();
  // One-liners & ratings per title (shared with the single editor on every desk)
  const [extras, setExtras] = useState<ExtrasMap>({});
  const [extrasFor, setExtrasFor] = useState<string | null>(null);
  const itemIds = items.map(r => r.id).join(',');
  useEffect(() => {
    if (!itemIds) return;
    let stop = false;
    extrasApi.batch(domain.kind, itemIds.split(',')).then(m => { if (!stop) setExtras(prev => ({ ...prev, ...m })); }, () => null);
    return () => { stop = true; };
  }, [domain.kind, itemIds]);
  const setExtra = (e: TitleExtra) => setExtras(m => ({ ...m, [e.refId]: e }));
  // What's on each title slide (your layout for this desk's carousels, remembered)
  const { look, setLook, reset: resetLook, copyToAllDesks } = usePostLook(domain.kind, 'slide');
  const [lookOpen, setLookOpen] = useState(false);
  /** the Reel maker, opened for Instagram / YouTube Short / YouTube video */
  const [reelOpen, setReelOpen] = useState(false);
  /** true only while the Reel's pictures are being drawn */
  const [reelMode, setReelMode] = useState(false);
  /** Page numbers on slides: titles only (matches the rank badges), all slides, or none — remembered. */
  const [pageMode, setPageMode] = useState<'titles' | 'all' | 'off'>(() => {
    try {
      const v = localStorage.getItem(`carousel.pageMode.${domain.kind}`) ?? localStorage.getItem('carousel.pageMode');
      return v === 'all' || v === 'off' ? v : 'titles';
    } catch {
      return 'titles';
    }
  });
  const changePageMode = (m: 'titles' | 'all' | 'off') => {
    setPageMode(m);
    try { localStorage.setItem(`carousel.pageMode.${domain.kind}`, m); } catch {}
  };

  // ── "The story" slide after every title: on for all desks, remembered; yours to edit, move or remove ──
  const [storyWanted, setStoryWanted] = useStored<boolean>('carousel.storySlides', true);
  const storyFits = items.length <= MAX_WITH_STORY;
  const storyOn = storyWanted && storyFits;
  /** made once per title, so one you remove stays removed */
  const storyMade = useRef(new Set<string>());
  useEffect(() => {
    if (!storyOn) return;
    const made: CustomSlide[] = [];
    for (const r of items) {
      if (storyMade.current.has(r.id)) continue;
      const slide = newInfoSlide('story', r, extras[r.id] || null, '');
      if (!slide.body.trim()) continue; // no story known (yet) — never an empty slide
      storyMade.current.add(r.id);
      made.push({ ...newCustomSlide('', `${KIND_LABEL.story} · ${displayTitle(r)}`), id: storyId(r.id), info: { titleId: r.id, slide } });
    }
    if (made.length) setCustomSlides(cs => [...cs, ...made.filter(m => !cs.some(c => c.id === m.id))]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the titles (or their looked-up plots) change
  }, [itemIds, storyOn, extras]);

  // ── "What people think" after every title that is out: loved, not accepted, the takeaway — read from critics and viewers ──
  const [glanceWanted, setGlanceWanted] = useStored<boolean>('carousel.glanceSlides', true);
  const glanceOn = glanceWanted && storyFits;
  const glanceMade = useRef(new Set<string>());
  /** the titles on the post right now (none once it's closed): reviews are read only for these */
  const onPost = useRef(new Set<string>());
  useEffect(() => { onPost.current = new Set(itemIds.split(',')); return () => { onPost.current = new Set(); }; }, [itemIds]);
  const [reading, setReading] = useState<{ done: number; all: number; none: Array<{ id: string; name: string }> }>({ done: 0, all: 0, none: [] });
  const [tries, setTries] = useState(0);
  const readAgain = () => { reading.none.forEach(x => glanceMade.current.delete(x.id)); setReading(x => ({ ...x, none: [] })); setTries(n => n + 1); };
  /** puts slides right after their title and its other slides, also when you have arranged the post yourself */
  const placeAfter = (made: CustomSlide[]) => setOrder(o => {
    if (!o.length) return o;
    const next = [...o];
    for (const m of made) {
      const id = m.info!.titleId; const at = Math.max(next.indexOf(`c:${storyId(id)}`), next.indexOf(`t:${id}`));
      if (at >= 0 && !next.includes(`c:${m.id}`)) next.splice(at + 1, 0, `c:${m.id}`);
    }
    return next;
  });
  useEffect(() => {
    if (!glanceOn) return;
    const todo = items.filter(r => !glanceMade.current.has(r.id) && slideStage(r) === 'released');
    if (!todo.length) return;
    todo.forEach(r => glanceMade.current.add(r.id));
    void Promise.resolve().then(() => setReading(x => ({ ...x, all: x.all + todo.length })));
    todo.forEach(r => void (async () => {
      const a = await insightOf(r, { wanted: () => onPost.current.has(r.id) }).catch(() => null);
      // taken off the post while waiting: read when it comes back
      if (!onPost.current.has(r.id)) { glanceMade.current.delete(r.id); setReading(x => ({ ...x, done: x.done + 1 })); return; }
      const pic = a?.insight ? (await scenesOf(q => domain.images(r.id, q)))[0] : undefined;
      const slide = a?.insight ? insightSlide('glance', a.insight, pic) : null;
      setReading(x => ({ ...x, done: x.done + 1, none: slide ? x.none : [...x.none, { id: r.id, name: displayTitle(r) }] }));
      if (!slide) return;
      const made = { ...newCustomSlide('', `${KIND_LABEL.glance} · ${displayTitle(r)}`), id: glanceId(r.id), info: { titleId: r.id, slide } };
      setCustomSlides(cs => (cs.some(c => c.id === made.id) ? cs : [...cs, made]));
      placeAfter([made]);
    })());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the titles change
  }, [itemIds, glanceOn, tries]);
  /** 7 to 9 titles: no room for two slides after each, so the story's first lines go on top of what people think */
  const together = glanceOn && storyOn && items.length > MAX_WITH_BOTH;
  const hasGlance = (id: string) => glanceOn && customSlides.some(c => c.id === glanceId(id));
  const shownInfo = (c: CustomSlide) => (isAutoGlance(c) ? glanceOn : isAutoStory(c) ? storyOn && !(together && hasGlance(c.info!.titleId)) : true);
  const infoSlideOf = (c: CustomSlide): InfoSlide => {
    const s = c.info!.slide;
    if (!together || !isAutoGlance(c) || s.body.trim()) return s;
    const story = customSlides.find(x => x.id === storyId(c.info!.titleId))?.info?.slide.body || '';
    return story ? { ...s, body: shortStory(story) } : s;
  };

  const allKeys = [
    ...(hideCover ? [] : ['cover']),
    // info slides come right after their title; if the title is removed from the post they go too
    ...items.flatMap(r => [`t:${r.id}`, ...customSlides.filter(c => c.info?.titleId === r.id && shownInfo(c)).sort((a, b) => Number(isAutoGlance(a)) - Number(isAutoGlance(b))).map(c => `c:${c.id}`)]),
    ...customSlides.filter(c => !c.info).map(c => `c:${c.id}`),
    ...(includeOutro ? ['outro'] : []),
  ];
  // a title was added, taken out or moved in the post's list: the slides follow, with your own arrangement around them
  const [seenIds, setSeenIds] = useState(itemIds);
  if (seenIds !== itemIds) {
    setSeenIds(itemIds);
    if (order.length) setOrder(followTitles(order, items.map(r => r.id), k => (k.startsWith('c:') ? customSlides.find(c => `c:${c.id}` === k)?.info?.titleId : undefined)));
  }
  const keys = mergeOrder(order, allKeys);
  // Titles in the order you arranged them — drives ranks, the cover and the caption.
  const slideItems = keys.filter(k => k.startsWith('t:')).map(k => items.find(r => `t:${r.id}` === k)).filter(Boolean) as PostItem[];
  // Nothing picked yet → a placeholder instead of "0 movies worth your time"
  const coverSub = slideItems.length === 0 && /^0 /.test(cover.subheading.trim()) ? 'Pick titles to fill this list' : cover.subheading;
  const withPicture = (r: PostItem): PostItem => (overrides[r.id] ? { ...r, posterPath: overrides[r.id].url } : r);

  // ── where to watch (India) for every title in the post — live, legal sources only ──
  const [whereMap, setWhereMap] = useState<Record<string, WhereResult>>({});
  const [whereInCaption, setWhereInCaption] = useState(true);
  const whereKey = items.map(r => r.id).join(',');
  useEffect(() => {
    let alive = true;
    (async () => {
      for (const r of items) {
        if (!alive) return;
        try {
          const w = await whereApi.get(domain.kind, r.id);
          if (alive) setWhereMap(m => (m[r.id] ? m : { ...m, [r.id]: w }));
        } catch { /* shown as "not checked" */ }
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [whereKey, domain.kind]);
  const noSource = slideItems.filter(r => whereMap[r.id] && whereShort(whereMap[r.id], r) === 'Not streaming in India right now');

  // ── info slides about a title (same as the single-title editor's "More slides") ──
  const [infoEdit, setInfoEdit] = useState<string | null>(null);
  const [photoFor, setPhotoFor] = useState<string | null>(null);
  /** the title whose reviews are being read for a slide you asked for */
  const [adding, setAdding] = useState<string | null>(null);
  /** Puts info slides right after their title (or after that title's other info slides). */
  const insertInfo = (titleId: string, slides: InfoSlide[], edit: boolean) => {
    const r = items.find(x => x.id === titleId);
    if (!r || !slides.length) return;
    const made: CustomSlide[] = slides.map(sl => ({ ...newCustomSlide('', `${KIND_LABEL[sl.kind]} · ${displayTitle(r)}`), info: { titleId, slide: sl } }));
    setCustomSlides(cs => [...cs, ...made]);
    const next = [...keys];
    let at = next.indexOf(`t:${titleId}`);
    while (at >= 0 && next[at + 1]?.startsWith('c:') && customSlides.find(x => `c:${x.id}` === next[at + 1])?.info?.titleId === titleId) at++;
    next.splice(at + 1, 0, ...made.map(c => `c:${c.id}`));
    setOrder(next);
    if (edit) setInfoEdit(made[0].id);
  };
  const addInfo = async (titleId: string, kind: InfoKind) => {
    const r = items.find(x => x.id === titleId);
    if (!r) return;
    if (kind === 'photo') { setPhotoFor(titleId); return; }
    if (INSIGHT_KINDS.includes(kind) && slideStage(r) === 'released') {
      setAdding(titleId);
      const a = await insightOf(r, { first: true }).catch(() => null);
      const pics = a?.insight ? await scenesOf(q => domain.images(r.id, q)) : [];
      setAdding(null);
      const n = customSlides.filter(c => c.info?.titleId === titleId).length;
      const made = a?.insight ? insightSlide(kind, a.insight, pics.length ? pics[n % pics.length] : undefined) : null;
      if (made) { insertInfo(titleId, [made], true); return; }
    }
    let sl = newInfoSlide(kind, r, extras[r.id] || null, r.myReview || '');
    if (kind === 'where' && whereMap[r.id]) sl = { ...sl, body: whereSlideText(whereMap[r.id], r) };
    // across a list: the poll asks which title, the hook uses list lines ("Have you watched these 5?")
    if (kind === 'poll' && slideItems.length > 1) sl = { ...sl, heading: slideItems.every(x => slideStage(x) === 'upcoming') ? 'WHICH ONE ARE YOU WAITING FOR?' : slideItems.every(x => slideStage(x) === 'released' && !x.world) ? 'WHICH ONE DID YOU LOVE?' : 'WHICH ONE FIRST?', body: 'Comment the number 👇', bullets: slideItems.slice(0, 6).map(x => displayTitle(x)) };
    if (kind === 'hook' && slideItems.length > 1) {
      const h = hookIdeas(slideItems.map(x => reelFilmOf(x, displayTitle(x))))[0];
      if (h) sl = { ...sl, heading: h.text.toUpperCase() };
    }
    insertInfo(titleId, [sl], true);
  };
  const patchInfo = (id: string, patch: Partial<InfoSlide>) => setCustomSlides(cs => cs.map(c => (c.id === id && c.info ? { ...c, info: { ...c.info, slide: { ...c.info.slide, ...patch, auto: patch.auto ?? (patch.bullets ? false : c.info.slide.auto) } } } : c)));
  const restyleInfo = (id: string, patch: Partial<SlideStyle>) => setCustomSlides(cs => cs.map(c => (c.id === id && c.info ? { ...c, info: { ...c.info, slide: { ...c.info.slide, style: { ...c.info.slide.style, ...patch } } } } : c)));

  const moveSlide = (from: number, to: number) => {
    if (to < 0 || to >= keys.length || from === to) return;
    const ownerOf = (key: string) => (key.startsWith('c:') ? customSlides.find(c => `c:${c.id}` === key)?.info?.titleId : undefined);
    /** a title and the slides about it that sit right after it */
    const blockAt = (i: number) => {
      let end = i + 1;
      if (keys[i]?.startsWith('t:')) while (end < keys.length && ownerOf(keys[end]) === keys[i].slice(2)) end++;
      return [i, end] as const;
    };
    const k = keys[from];
    if (!k.startsWith('t:')) {
      const next = [...keys];
      next.splice(from, 1);
      next.splice(to, 0, k);
      setOrder(next);
      return;
    }
    // a title takes its story (and other slides about it) along, and never lands between another title and its story
    const [, end] = blockAt(from);
    const block = keys.slice(from, end);
    let at: number;
    if (to > from) {
      const target = Math.max(to, end);
      if (target >= keys.length) return;
      const owner = ownerOf(keys[target]);
      at = blockAt(owner ? Math.max(0, keys.indexOf(`t:${owner}`)) : target)[1];
      if (at <= target) at = target + 1;
    } else {
      const owner = ownerOf(keys[to]);
      const head = owner ? keys.indexOf(`t:${owner}`) : -1;
      at = head >= 0 && head < to ? head : to;
    }
    const rest = keys.filter((_, i) => i < from || i >= end);
    rest.splice(at > from ? at - block.length : at, 0, ...block);
    setOrder(rest);
    onTitleOrder?.(rest.filter(x => x.startsWith('t:')).map(x => x.slice(2)));
  };
  const removeSlide = (key: string) => {
    if (key === 'cover') setHideCover(true);
    else if (key === 'outro') setIncludeOutro(false);
    else if (key.startsWith('c:')) setCustomSlides(cs => cs.filter(c => `c:${c.id}` !== key));
    else if (key.startsWith('t:')) onRemoveItem(key.slice(2));
  };
  const copySlide = (key: string) => {
    const c = customSlides.find(x => `c:${x.id}` === key);
    if (!c) return;
    const n: CustomSlide = { ...newCustomSlide(c.src, c.label), fit: c.fit, text: c.text, bare: c.bare };
    if (c.info) n.info = { titleId: c.info.titleId, slide: { ...c.info.slide, id: `${c.info.slide.id}-${n.id}`, bullets: [...c.info.slide.bullets], style: { ...c.info.slide.style } } };
    setCustomSlides(cs => [...cs, n]);
    setOrder(keys.flatMap(k => (k === key ? [k, `c:${n.id}`] : [k])));
    if (slideThemes[key]) setSlideThemes(m => ({ ...m, [`c:${n.id}`]: m[key] }));
  };
  const updateCustom = (id: string, patch: Partial<CustomSlide>) => setCustomSlides(cs => cs.map(c => (c.id === id ? { ...c, ...patch } : c)));
  const addCustom = (src: string, label: string) => setCustomSlides(cs => [...cs, newCustomSlide(src, label)]);

  // Caption follows the template until you edit it; "Reset to template" goes back to following it.
  const [aiCopy, setAiCopy] = useState<AiCaptionCopy | null>(null);
  const [editedCaption, setEditedCaption] = useState<string | null>(null);
  const [seenKey, setSeenKey] = useState(captionKey);
  if (seenKey !== captionKey) {
    setSeenKey(captionKey);
    setEditedCaption(null);
    setAiCopy(null);
  }
  // Your chosen one-liners become each title's line in the caption (your own note on the post still wins).
  const baseTemplate = captionTemplate(slideItems, withOneLiners(aiCopy, extras));
  const template = whereInCaption ? captionWithWhereList(baseTemplate, slideItems, whereMap, /^\s*1\./m.test(baseTemplate)) : baseTemplate;
  const caption = editedCaption ?? template;
  const captionEdited = editedCaption !== null;

  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [exporting, setExporting] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const totalSlides = keys.length;

  // ── themes: Auto = every title slide follows its own film (genre + poster colours); cover/end follow the first film ──
  const posterOf = (r: PostItem) => proxiedPoster(withPicture(r).posterPath, 'w500');
  const palettes = usePalettes(slideItems.map(posterOf));
  const themeForItem = (r: PostItem | undefined, choice: ThemeChoice) =>
    resolveTheme(choice, { genres: r?.genres, overview: r?.overview, palette: r ? palettes[posterOf(r) || ''] ?? null : null, brandAccent: brand.accent, customThemes });
  const leadItem = slideItems[0];
  const themeOf = (key: string): PostTheme => {
    const own = slideThemes[key];
    const choice = own ? { ...themeChoice, base: own } : themeChoice;
    const r = key.startsWith('t:') ? slideItems.find(x => `t:${x.id}` === key) : leadItem;
    return themeForItem(r, choice);
  };
  const postTheme = themeForItem(leadItem, themeChoice);

  // ── cover & end slide designs: 'auto' = a different one per post (carousel covers never give the films away) ──
  const [design, setDesign] = useState<SlideDesignChoice>(DEFAULT_DESIGN);
  const [gallery, setGallery] = useState<null | 'cover' | 'outro'>(null);
  const [coverOpen, setCoverOpen] = useState(false);
  const dSeed = `${domain.kind}|${slug}|${cover.heading}`;
  const coverBg = resolveBackdrop(design.coverBg, dSeed, 'cover');
  const outroId = resolveOutro(design.outro, dSeed);
  const outroBg = resolveBackdrop(design.outroBg, dSeed, 'outro');
  // ── your own words on the end slide, kept per post (blank = the app's wording) ──
  const endKey = `carousel.end.v1:${domain.kind}|${slug}`;
  const readEnd = (k: string): EndWords => {
    if (typeof window === 'undefined') return NO_END;
    try { return { ...NO_END, ...(JSON.parse(localStorage.getItem(k) || 'null') as Partial<EndWords> | null) }; } catch { return NO_END; }
  };
  const [endWords, setEndWords] = useState<EndWords>(() => readEnd(endKey));
  const [endSeen, setEndSeen] = useState(endKey);
  if (endSeen !== endKey) { setEndSeen(endKey); setEndWords(readEnd(endKey)); }
  const editEnd = (patch: Partial<EndWords>) => {
    const next = { ...endWords, ...patch };
    setEndWords(next);
    try {
      if (!next.line && !next.sub) localStorage.removeItem(endKey);
      else localStorage.setItem(endKey, JSON.stringify(next));
    } catch { /* storage full or off — the words still apply now */ }
  };
  const autoSub = design.outroSub === 'auto' ? outroSubFor(dSeed) : design.outroSub === 'none' ? '' : design.outroSub;
  const outroSub = endWords.sub.trim() || autoSub;
  const endLine = endWords.line.trim() || outroLine;
  const noSwipe = (s: string) => s.replace(/^\s*swipe (for|through)\s*(all\s*)?/i, '').replace(/\s*→\s*$/, '').replace(/\bin \d+ slides\b/i, '').trim();
  // ── the cover: one of 100 drawn theme covers (never a film's poster or name), with your changes to it ──
  const coverKey = `carousel.cover.v2:${domain.kind}|${slug}`;
  const readCover = (k: string): SceneEdit => { if (typeof window === 'undefined') return {}; try { return JSON.parse(localStorage.getItem(k) || '{}') as SceneEdit; } catch { return {}; } };
  const [coverEdit, setCoverEdit] = useState<SceneEdit>(() => readCover(coverKey));
  const [coverSeen, setCoverSeen] = useState(coverKey);
  if (coverSeen !== coverKey) { setCoverSeen(coverKey); setCoverEdit(readCover(coverKey)); }
  const editCover = (e: SceneEdit) => { setCoverEdit(e); try { if (Object.keys(e).length) localStorage.setItem(coverKey, JSON.stringify(e)); else localStorage.removeItem(coverKey); } catch { /* storage full (a big picture): it still applies now */ } };
  // add or remove a title → the number in your own cover headline and end-slide words follows ("Top 5" → "Top 6")
  const prevCount = useRef(items.length);
  useEffect(() => {
    const from = prevCount.current, to = items.length;
    prevCount.current = to;
    if (!from || !to || from === to) return;
    if (coverEdit.head) { const h = recountText(coverEdit.head, from, to); if (h !== coverEdit.head) editCover({ ...coverEdit, head: h }); }
    const line = recountText(endWords.line, from, to), sub = recountText(endWords.sub, from, to);
    if (line !== endWords.line || sub !== endWords.sub) editEnd({ line, sub });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs only when the number of titles changes
  }, [items.length]);
  const inside = slideItems.map(r => displayTitle(r));
  const coverTheme = themeFor({ heading: cover.heading, kicker: cover.kicker, genres: slideItems.map(r => r.genres), desk: domain.kind });
  /** the post's own words, without a line that names a film */
  const secret = (t: string) => (namesFilm(t, inside) ? '' : t);
  const coverWords = {
    kicker: secret(reelMode ? noSwipe(cover.kicker) : cover.kicker),
    head: secret(reelMode ? noSwipe(cover.heading) || cover.heading : cover.heading) || (slideItems.length > 1 ? `${slideItems.length} films you should know` : 'Have you watched this one?'),
    sub: secret(reelMode && /^swipe/i.test(coverSub) ? '' : coverSub),
  };
  const autoScene = isMemory(cover.kicker) ? quietScene(dSeed) : sceneFor(coverTheme, dSeed);
  const coverId = coverEdit.id && (sceneById(coverEdit.id) || WORD_COVERS.some(d => d.id === coverEdit.id)) ? coverEdit.id : autoScene;
  const coverScene = sceneById(coverId);
  const coverNode = (id: string) => {
    const scene = sceneById(id);
    if (scene) return <TallCtx.Consumer>{tall => <SceneCover scene={scene} edit={coverEdit} {...coverWords} handle={brand.handle} hint={!reelMode && slideItems.length > 0 ? 'Swipe →' : ''} tall={tall} />}</TallCtx.Consumer>;
    return <CoverSlide design={id} backdrop={coverBg} kicker={coverEdit.kicker ?? coverWords.kicker} heading={coverEdit.head ?? coverWords.head} subheading={coverEdit.sub ?? coverWords.sub} items={[]} brand={brand} total={slideItems.length} swipe={!reelMode && slideItems.length > 0} theme={themeOf('cover')} />;
  };
  const coverTools = (
    <SceneEditor scene={coverScene || sceneById(autoScene)!} edit={coverEdit} words={coverWords} titles={inside} onChange={editCover} onPick={() => setGallery('cover')} />
  );
  const outroNode = (id: string) => <OutroSlide design={id} backdrop={outroBg} sub={outroSub} brand={brand} line={endLine} theme={themeOf('outro')} />;

  // Reels reuse these slides, but "Swipe for all N →", page numbers (2/5) and "swipe" wording are carousel-only.
  const slideList: SlideView[] = keys.map((k, i) => {
    // Worked out from the current order every render, so moving / adding / removing slides renumbers at once.
    const titleKeys = keys.filter(x => x.startsWith('t:'));
    const page = reelMode || pageMode === 'off' ? ''
      : pageMode === 'all' ? `${i + 1}/${keys.length}`
      : k.startsWith('t:') ? `${titleKeys.indexOf(k) + 1}/${titleKeys.length}` : '';
    const theme = themeOf(k);
    if (k === 'cover') {
      return {
        key: k, kind: 'cover', label: 'Cover',
        node: coverSticker?.(slideItems.length) ? <div style={{ position: 'relative' }}>{coverNode(coverId)}{coverSticker(slideItems.length)}</div> : coverNode(coverId),
      };
    }
    if (k === 'outro') return { key: k, kind: 'outro', label: 'Follow slide', node: outroNode(outroId) };
    if (k.startsWith('c:')) {
      const c = customSlides.find(x => `c:${x.id}` === k)!;
      if (c.info) {
        const r = items.find(x => x.id === c.info!.titleId)!;
        const wr = withPicture(r);
        return { key: k, kind: 'custom', label: c.label, node: <TitleSlideNode slide={infoSlideOf(c)} release={wr} rating={r.myRating} image={posterUrl(wr.posterPath, 'w780')} theme={theme} brand={brand} page={page} /> };
      }
      return { key: k, kind: 'custom', label: c.label, node: <ImageSlide src={c.src} fit={c.fit} text={c.text} brand={brand} page={page} bare={c.bare} theme={theme} /> };
    }
    const r = slideItems.find(x => `t:${x.id}` === k)!;
    const props = titleExtras(r, slideItems.indexOf(r) + 1);
    const chips = ratingChips(r, extras[r.id]);
    return {
      key: k, kind: 'title', label: displayTitle(r),
      node: <TitleSlide item={withPicture(r)} brand={brand} page={page} theme={theme} {...props} oneLiner={extras[r.id]?.oneLiner} ratingChips={chips.length ? chips : undefined} look={slideLooks[k] || look} layout={slideFit[k] || allFit} adjust={slideAdjust[k]} />,
    };
  });

  /** in a Reel the pictures fill the tall screen */
  const slideViews = slideList.map(v => ({ ...v, node: <TallCtx.Provider value={reelMode}>{v.node}</TallCtx.Provider> }));

  const renderOpts = { width: SLIDE_W, height: SLIDE_H, pixelRatio: 1, includeQueryParams: true };
  /** All slides as JPEG blobs, in order (for one-click posting). */
  const renderAll = async (): Promise<Blob[]> => {
    // an unfilled Highlights slide is a reminder in the preview only — it never goes into the post
    const skip = new Set(slideViews.map((v, i) => { const c = v.key.startsWith('c:') ? customSlides.find(x => `c:${x.id}` === v.key) : null; return c?.info && isEmptyInfo(c.info.slide) ? i : -1; }));
    const nodes = slideRefs.current.slice(0, totalSlides).filter((n, i) => n && !skip.has(i)) as HTMLDivElement[];
    if (nodes[0]) await toJpeg(nodes[0], renderOpts).catch(() => null); // warm-up
    const out: Blob[] = [];
    for (const n of nodes) out.push(await (await fetch(await toJpeg(n, { ...renderOpts, height: heightOf(n), quality: 0.95 }))).blob());
    return out;
  };

  /** for Instagram: your size, or 4:5 when it doesn't take that shape */
  const renderForPost = async () => {
    const list = await renderAll();
    return isDesigned(size) || !instagramTakes(size) ? list : Promise.all(list.map(b => reshape(b, size)));
  };

  /** The slides for a Reel: same design, without the carousel-only swipe hint and page numbers. */
  const renderForReel = async (): Promise<Blob[]> => {
    setReelMode(true);
    await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 250))));
    try {
      return await renderAll();
    } finally {
      setReelMode(false);
    }
  };

  const exportAll = async () => {
    setExporting('Preparing…');
    try {
      const blobs = await renderAll();
      // includeQueryParams is essential: every poster goes through /api/proxy-image?url=…, and by default
      // html-to-image caches by URL *without* the query string — which put one film's poster on every slide.
      for (let i = 0; i < blobs.length; i++) {
        setExporting(`Exporting ${i + 1}/${blobs.length}…`);
        const url = URL.createObjectURL(isDesigned(size) ? blobs[i] : await reshape(blobs[i], size));
        const a = document.createElement('a');
        a.href = url;
        a.download = `${slug}-${String(i + 1).padStart(2, '0')}.jpg`;
        a.click();
        await new Promise(r => setTimeout(r, 350)); // let the browser handle each download
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
      setExporting(null);
    } catch (err) {
      setExporting(null);
      alert(`Export failed: ${(err as Error)?.message || err}`);
    }
  };

  const copyCaption = async () => {
    await navigator.clipboard.writeText(caption);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  /** your own separate cover picture: the films of this carousel */
  const ownCover: PersonalCtx = {
    key: `${publishKind}:${slug}:${slideItems[0]?.id || ''}`, section: domain.kind, title: cover.heading, kicker: cover.kicker,
    titles: slideItems.map(r => displayTitle(r)), images: [...slideItems.map(r => overrides[r.id]?.url || r.posterPath), ...customSlides.map(c => c.src)],
    sources: slideItems.map(r => ({ label: displayTitle(r), load: (q?: string) => domain.images(r.id, q) })),
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-6">
      {/* ── controls ── */}
      <div className="space-y-5">
        {controlsTop}
        <section className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <ThemePicker value={themeChoice} onChange={setThemeChoice} resolved={postTheme} customThemes={customThemes} onSaveCustom={addCustomTheme} title="Theme"
            note={themeChoice.base === 'auto' ? 'Auto: each title slide follows its own film (genre + poster colours); cover & end slide follow the first film. Override any slide below it.' : 'One theme for every slide — override any slide below it.'} />
        </section>
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
          <button onClick={() => setLookOpen(o => !o)} className="w-full flex items-center justify-between text-left">
            <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400"><LayoutTemplate className="w-4 h-4" /> What’s on each title slide</span>
            {lookOpen ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
          </button>
          {lookOpen && (
            <LookPanel look={look} onChange={setLook} onReset={resetLook} onCopyAll={copyToAllDesks} surface="slide"
              note={<p className="text-[11px] text-slate-500">Applies to every title slide in this carousel (and future ones on this desk). Show / hide (👁), move onto the picture or below it, resize, reorder, add your own text or labels.</p>} />
          )}
        </section>
        {controls}
        {totalSlides > MAX_SLIDES && <p className="text-xs text-amber-400">Instagram allows {MAX_SLIDES} slides; you have {totalSlides}. Remove some before posting.</p>}
      </div>

      {/* ── preview + export ── */}
      {/* slides stay on screen while you scroll the controls */}
      <div className="space-y-5 min-w-0 xl:sticky xl:top-0 xl:self-start xl:max-h-[calc(100vh-11rem)] xl:overflow-y-auto xl:pr-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-slate-400">{totalSlides} slides • 1080×1350 (Instagram feed 4:5)</div>
          <div className="flex gap-2">
            <button onClick={() => setPreviewOpen(true)} disabled={totalSlides === 0}
              className="flex items-center gap-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 px-4 py-2 text-sm font-semibold">
              <Eye className="w-4 h-4" /> Preview on Instagram
            </button>
            <PlatformBar onVideo={() => setReelOpen(true)} carouselAnchor="ig-share-carousel" disabledReason={totalSlides === 0 ? 'Add a title first' : null} />
            <button onClick={exportAll} disabled={!!exporting || totalSlides === 0}
              className="flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 px-4 py-2 text-sm font-semibold">
              {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              {exporting || `Download ${totalSlides} JPEGs`}
            </button>
          </div>
        </div>
        {totalSlides > 0 && (
          <div id="ig-share-carousel" className="space-y-2">
          <InstagramPublish
            cover={ownCover}
            renderImages={renderForPost}
            caption={caption}
            kind={publishKind}
            onPosted={onPosted}
            title={cover.heading}
            disabledReason={publishBlocked ? publishBlocked : totalSlides > 20 ? `Instagram takes 20 slides at most; this one has ${totalSlides}. Untick some titles (or the end slide).` : caption.length > 2200 ? 'Caption is longer than 2200 characters.' : null}
          />
          </div>
        )}

        {slideItems.length === 0 && customSlides.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-500">{emptyHint}</div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex-1 text-xs text-slate-500">Drag slides (or use ◀ ▶) to arrange them. “Picture” changes a slide’s image for this post only.</p>
          <label className={`flex items-center gap-1.5 text-xs ${storyFits ? 'text-slate-300' : 'text-slate-500'}`} title={storyFits ? 'Each title’s story on its own slide, right after its poster' : `Instagram allows ${MAX_SLIDES} slides — story slides fit up to ${MAX_WITH_STORY} titles`}>
            <input type="checkbox" checked={storyOn} disabled={!storyFits} onChange={e => setStoryWanted(e.target.checked)} /> Story as next slide{storyFits ? '' : ` (up to ${MAX_WITH_STORY} titles)`}
          </label>
          <label className={`flex items-center gap-1.5 text-xs ${storyFits ? 'text-slate-300' : 'text-slate-500'}`} title={storyFits ? 'After each title that is out: what people loved, what they didn’t accept, and what stays with you' : `Instagram allows ${MAX_SLIDES} slides — these fit up to ${MAX_WITH_STORY} titles`}>
            <input type="checkbox" checked={glanceOn} disabled={!storyFits} onChange={e => setGlanceWanted(e.target.checked)} /> What people think as next slide
            {glanceOn && reading.done < reading.all && <span className="text-emerald-300">· reading reviews {reading.done}/{reading.all}…</span>}
            {glanceOn && reading.done >= reading.all && reading.none.length > 0 && <button type="button" onClick={readAgain} className="text-amber-300 underline hover:text-amber-100" title={reading.none.map(x => x.name).join(', ')}>· nothing found for {reading.none.length}, try again</button>}
          </label>
          <label className="flex items-center gap-1.5 text-xs text-slate-400" title="The picture on every title slide (you can still change one slide below it)">Pictures
            <select value={allFit} onChange={e => { setAllFit(e.target.value as typeof allFit); setSlideFit({}); }} className="rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-slate-200">
              <option value="full">Fill the slide</option>
              <option value="card">Poster in a frame</option>
              <option value="fit">Fit whole</option>
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-xs text-slate-400">Page numbers
            <select value={pageMode} onChange={e => changePageMode(e.target.value as 'titles' | 'all' | 'off')} className="rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-slate-200">
              <option value="titles">Titles only (1/{slideItems.length || 'n'}) — matches ranks</option>
              <option value="all">All slides ({keys.length ? `2/${keys.length}` : '2/n'})</option>
              <option value="off">Off</option>
            </select>
          </label>
          <SlideSizeSelect size={size} onSize={setSize} />
        </div>
        <SlideStrip
          restore={[
            ...(hideCover ? [{ label: 'cover slide', onClick: () => setHideCover(false) }] : []),
            ...(!includeOutro ? [{ label: '“Follow” end slide', onClick: () => setIncludeOutro(true) }] : []),
          ]}
          slides={slideViews}
          scale={PREVIEW_SCALE}
          onMove={moveSlide}
          onRemove={removeSlide}
          onCopy={copySlide}
          onAdd={() => setPicker({ kind: 'new' })}
          onPicture={key => setPicker(key.startsWith('t:') ? { kind: 'title', releaseId: key.slice(2) } : { kind: 'custom', id: key.slice(2) })}
          slideRef={(i, el) => { slideRefs.current[i] = el; }}
          extra={s => {
            const themeSelect = (
              <select value={slideThemes[s.key] || ''} title="Theme for this slide"
                onChange={e => setSlideThemes(m => { const n = { ...m }; if (e.target.value) n[s.key] = e.target.value; else delete n[s.key]; return n; })}
                className="w-full rounded bg-slate-950 border border-slate-700 px-1.5 py-1 text-[11px]" style={{ width: SLIDE_W * PREVIEW_SCALE }}>
                <option value="">🎨 Post theme ({themeOf(s.key).name})</option>
                <option value="auto">Auto (this film&apos;s genre)</option>
                <optgroup label="Classic">{THEME_PRESETS.map(t => <option key={t.id} value={t.id}>{t.emoji} {t.name}</option>)}</optgroup>
                {customThemes.length > 0 && <optgroup label="My themes">{customThemes.map(t => <option key={t.id} value={t.id}>✨ {t.name}</option>)}</optgroup>}
                {THEME_CATEGORIES.map(c => (
                  <optgroup key={c} label={c}>{THEME_LIBRARY.filter(t => t.category === c).map(t => <option key={t.id} value={t.id}>{t.emoji} {t.name}</option>)}</optgroup>
                ))}
              </select>
            );
            if (s.kind === 'title') {
              const id = s.key.slice(2);
              const e = extras[id];
              return (
                <div className="space-y-1" style={{ width: SLIDE_W * PREVIEW_SCALE }}>
                  {themeSelect}
                  <div className="flex gap-1 text-[11px]">
                    {([['full', 'Fill'], ['card', 'Poster'], ['fit', 'Fit whole']] as const).map(([f, label]) => (
                      <button key={f} onClick={() => setSlideFit(m => ({ ...m, [s.key]: f }))}
                        title={f === 'card' ? 'Poster in a frame' : f === 'full' ? 'Picture fills the whole slide (edges cropped)' : 'Whole picture, nothing cropped (blurred edges)'}
                        className={`flex-1 rounded px-1.5 py-0.5 ${(slideFit[s.key] || allFit) === f ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'}`}>{label}</button>
                    ))}
                  </div>
                  <button onClick={() => setAdjustFor(a => (a === s.key ? null : s.key))}
                    className={`w-full flex items-center justify-center gap-1 rounded px-1.5 py-1 text-[11px] ${adjustFor === s.key ? 'bg-indigo-600 text-white' : slideAdjust[s.key] || slideLooks[s.key] ? 'bg-amber-700/40 text-amber-100' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
                    <SlidersHorizontal className="w-3 h-3" /> {slideAdjust[s.key] || slideLooks[s.key] ? 'Adjusted — edit' : 'Adjust this slide'}
                  </button>
                  <select value="" onChange={ev => ev.target.value && void addInfo(id, ev.target.value as InfoKind)} title="Add a slide about this title right after it"
                    className="w-full rounded bg-slate-800 border border-slate-700 px-1.5 py-1 text-[11px] text-slate-200">
                    <option value="">{adding === id ? 'Reading the reviews…' : '+ Add for this title…'}</option>
                    {(['photo', ...(items.find(x => x.id === id) ? carouselKindsFor(items.find(x => x.id === id)!) : [])] as InfoKind[]).map(kd => <option key={kd} value={kd}>{kd === 'photo' ? 'Pictures (pick several)…' : items.find(x => x.id === id) ? kindLabel(kd, items.find(x => x.id === id)!) : KIND_LABEL[kd]}</option>)}
                  </select>
                  {(() => {
                    const it = items.find(x => x.id === id);
                    const w = whereMap[id];
                    if (!it) return null;
                    const txt = w ? whereShort(w, it) : 'checking where to watch…';
                    const bad = txt === 'Not streaming in India right now';
                    return (
                      <div title={w?.checkedAt ? `Where to watch in India (checked ${w.checkedAt.slice(0, 16).replace('T', ' ')})` : undefined}
                        className={`truncate rounded px-1.5 py-0.5 text-[10px] ${bad ? 'bg-amber-900/40 text-amber-200' : 'bg-emerald-950/40 text-emerald-200'}`}>
                        {bad ? '⚠ ' : '📺 '}{txt}
                      </div>
                    );
                  })()}
                  <button onClick={() => setExtrasFor(id)} title={e?.oneLiner || 'Add a one-liner and choose ratings'}
                    className={`w-full flex items-center justify-center gap-1 rounded px-1.5 py-1 text-[11px] ${e?.oneLiner ? 'bg-sky-700/40 text-sky-100' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
                    <MessageSquareQuote className="w-3 h-3" /> {e?.oneLiner ? 'Edit one-liner & ratings' : 'One-liner & ratings'}
                  </button>
                </div>
              );
            }
            if (s.kind === 'cover' || s.kind === 'outro') {
              const isCover = s.kind === 'cover';
              return (
                <div className="space-y-1" style={{ width: SLIDE_W * PREVIEW_SCALE }}>
                  {(!isCover || !coverScene) && themeSelect}
                  {isCover ? (
                    <div className="flex gap-1 text-[11px]">
                      <button onClick={() => setGallery('cover')} className="flex-1 rounded bg-pink-600 px-1.5 py-1.5 font-semibold text-white hover:bg-pink-500">100 covers</button>
                      <button onClick={() => setCoverOpen(true)} className="flex-1 rounded bg-slate-700 px-1.5 py-1.5 font-semibold text-white hover:bg-slate-600">Edit cover</button>
                    </div>
                  ) : (
                    <DesignControls part="outro" value={design} onChange={setDesign} width={SLIDE_W * PREVIEW_SCALE} resolved={{ design: outroId, backdrop: outroBg }} onBrowse={() => setGallery('outro')} />
                  )}
                  {!isCover && (
                    <div className="space-y-1 rounded-md border border-slate-700 bg-slate-900/60 p-1.5 text-[11px]">
                      <div className="flex items-center justify-between text-slate-400">
                        <span>End slide words — this post only</span>
                        {(endWords.line || endWords.sub) && <button onClick={() => editEnd(NO_END)} className="underline hover:text-white">Reset</button>}
                      </div>
                      <input value={endWords.line} onChange={e => editEnd({ line: e.target.value })} maxLength={90} list="end-line-ideas"
                        placeholder={`Main line: ${outroLine}`} className="w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-slate-100" />
                      {OUTRO_SHOWS_SUB.has(outroId) ? (
                        <input value={endWords.sub} onChange={e => editEnd({ sub: e.target.value })} maxLength={90} list="end-sub-ideas"
                          placeholder={autoSub ? `Second line: ${autoSub}` : 'Second line'} className="w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-slate-100" />
                      ) : (
                        <p className="text-slate-500">This design has no second line — pick one like Big handle, Polaroid or Quote for two lines.</p>
                      )}
                      <datalist id="end-line-ideas">{END_LINE_IDEAS.map(x => <option key={x} value={x} />)}</datalist>
                      <datalist id="end-sub-ideas">{OUTRO_SUBS.map(x => <option key={x} value={x} />)}</datalist>
                    </div>
                  )}
                </div>
              );
            }
            if (s.kind !== 'custom') return themeSelect;
            const c = customSlides.find(x => `c:${x.id}` === s.key);
            if (!c) return themeSelect;
            if (c.info) {
              return (
                <div className="space-y-1" style={{ width: SLIDE_W * PREVIEW_SCALE }}>
                  {themeSelect}
                  <button onClick={() => setInfoEdit(x => (x === c.id ? null : c.id))}
                    className={`w-full flex items-center justify-center gap-1 rounded px-1.5 py-1 text-[11px] ${infoEdit === c.id ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
                    <SlidersHorizontal className="w-3 h-3" /> Edit text &amp; look
                  </button>
                </div>
              );
            }
            return (
              <div className="space-y-1 text-[11px]" style={{ width: SLIDE_W * PREVIEW_SCALE }}>
                {themeSelect}
                <div className="flex gap-1">
                  {(['cover', 'contain'] as const).map(f => (
                    <button key={f} onClick={() => updateCustom(c.id, { fit: f })}
                      className={`flex-1 rounded px-1.5 py-0.5 ${c.fit === f ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400'}`}>{f === 'cover' ? 'Fill' : 'Fit whole'}</button>
                  ))}
                </div>
                <input value={c.text} onChange={e => updateCustom(c.id, { text: e.target.value })} maxLength={60}
                  className="w-full rounded bg-slate-950 border border-slate-700 px-1.5 py-1" placeholder="Text on slide (optional)" />
                <label className="flex items-center gap-1 text-slate-400"><input type="checkbox" checked={!c.bare} onChange={e => updateCustom(c.id, { bare: !e.target.checked })} /> Show handle & page</label>
              </div>
            );
          }}
        />

        {coverOpen && (
          <Overlay onEscape={() => setCoverOpen(false)}>
            <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4" onClick={() => setCoverOpen(false)}>
              <div role="dialog" aria-label="Edit the cover" className="grid max-h-[92vh] w-full max-w-4xl gap-5 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-4 md:grid-cols-[324px_1fr]" onClick={e => e.stopPropagation()}>
                <div style={{ width: 324, height: 405, overflow: 'hidden', borderRadius: 8 }}><div style={{ width: SLIDE_W, height: SLIDE_H, transform: 'scale(0.3)', transformOrigin: 'top left' }}>{coverNode(coverId)}</div></div>
                <div className="space-y-3"><div className="flex items-center justify-between"><h3 className="text-base font-semibold text-white">Edit the cover</h3><button onClick={() => setCoverOpen(false)} className="rounded-md bg-pink-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-pink-500">Done</button></div>{coverTools}</div>
              </div>
            </div>
          </Overlay>
        )}
        {gallery === 'cover' && <SceneGallery theme={coverTheme} current={coverId} more={WORD_COVERS} render={coverNode} onPick={id => editCover({ ...coverEdit, id })} onClose={() => setGallery(null)} />}
        {gallery === 'outro' && <DesignGallery part="outro" current={outroId} render={outroNode} onPick={id => setDesign(d => ({ ...d, outro: id }))} onClose={() => setGallery(null)} />}
        {photoFor && (() => {
          const r = items.find(x => x.id === photoFor);
          if (!r) return null;
          return (
            <PhotoPicker title={displayTitle(r)} load={q => domain.images(r.id, q)} slotsLeft={Math.max(0, 10 - keys.length)}
              onSlides={customSlides.filter(c => c.info?.titleId === r.id && c.info.slide.kind === 'photo').map(c => c.info!.slide.image || '')}
              onAdd={picks => insertInfo(r.id, picks.map(p => newPhotoSlide(p.url, p.label)), false)} onClose={() => setPhotoFor(null)} />
          );
        })()}
        {infoEdit && (() => {
          const c = customSlides.find(x => x.id === infoEdit);
          const r = c?.info ? items.find(x => x.id === c.info!.titleId) : null;
          const view = slideViews.find(v => v.key === `c:${infoEdit}`);
          if (!c?.info || !r || !view) return null;
          const PS = 0.3;
          return (
            <Overlay onEscape={() => setInfoEdit(null)}>
            <div className="fixed right-0 top-0 bottom-0 z-[70] w-full max-w-[440px] overflow-y-auto overscroll-contain border-l border-slate-700 bg-slate-900/95 backdrop-blur p-4 space-y-3 shadow-2xl">
              <div className="mx-auto overflow-hidden rounded-md border border-slate-700" style={{ width: SLIDE_W * PS, height: SLIDE_H * PS }}>
                <div style={{ transform: `scale(${PS})`, transformOrigin: 'top left', width: SLIDE_W, height: SLIDE_H }}>{view.node}</div>
              </div>
              <InfoSlideEditor key={c.id} slide={infoSlideOf(c)} release={r} list={slideItems} rating={r.myRating} domainKind={domain.kind} loadImages={q => domain.images(r.id, q)} onUpdate={p => patchInfo(c.id, p)} onRestyle={p => restyleInfo(c.id, p)} onClose={() => setInfoEdit(null)} />
              <button onClick={() => setInfoEdit(null)} className="w-full rounded-md bg-indigo-600 hover:bg-indigo-700 py-1.5 text-sm font-semibold text-white">Done</button>
            </div>
            </Overlay>
          );
        })()}
        {adjustFor && (() => {
          const view = slideViews.find(v => v.key === adjustFor);
          if (!view) return null;
          const a = slideAdjust[adjustFor] || DEFAULT_ADJUST;
          const fit = slideFit[adjustFor] || allFit;
          const titleKeys = slideViews.filter(v => v.kind === 'title').map(v => v.key);
          const slider = (label: string, k: keyof SlideAdjust, min: number, max: number, step: number, fmt: (v: number) => string) => (
            <label className="grid grid-cols-[92px_1fr_44px] items-center gap-2 text-xs">
              <span className="text-slate-400">{label}</span>
              <input type="range" min={min} max={max} step={step} value={a[k]} onChange={e => setAdj(adjustFor, { [k]: Number(e.target.value) })} />
              <span className="text-right text-slate-300 tabular-nums">{fmt(a[k])}</span>
            </label>
          );
          const PS = 0.3;
          // Portal to <body>: inside the sticky preview column the drawer was painted under it (clicks missed "Done").
          return (
            <Overlay onEscape={() => setAdjustFor(null)}>
            <div className="fixed right-0 top-0 bottom-0 z-[70] w-full max-w-[440px] overflow-y-auto overscroll-contain border-l border-slate-700 bg-slate-900/95 backdrop-blur p-4 space-y-3 shadow-2xl">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-indigo-400" />
                <h3 className="flex-1 truncate font-bold text-sm">{view.label}</h3>
                <button onClick={() => setAdjustFor(null)} className="p-1 text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
              </div>
              <div className="mx-auto overflow-hidden rounded-md border border-slate-700" style={{ width: SLIDE_W * PS, height: SLIDE_H * PS }}>
                <div style={{ transform: `scale(${PS})`, transformOrigin: 'top left', width: SLIDE_W, height: SLIDE_H }}>{view.node}</div>
              </div>
              <section className="space-y-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Picture</h4>
                <div className="flex gap-1 text-xs">
                  {([['full', 'Fill'], ['card', 'Poster'], ['fit', 'Fit whole']] as const).map(([f, label]) => (
                    <button key={f} onClick={() => setSlideFit(m => ({ ...m, [adjustFor]: f }))} className={`flex-1 rounded px-2 py-1 ${fit === f ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'}`}>{label}</button>
                  ))}
                </div>
                {slider('Zoom', 'zoom', 0.5, 2.5, 0.05, v => `${Math.round(v * 100)}%`)}
                {slider('Left ↔ right', 'x', 0, 100, 1, v => `${v}%`)}
                {slider('Up ↕ down', 'y', 0, 100, 1, v => `${v}%`)}
                {slider('Brightness', 'brightness', 40, 160, 5, v => `${v}%`)}
              </section>
              <section className="space-y-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Shade behind the text</h4>
                {slider('Strength', 'shade', 0, 200, 5, v => `${v}%`)}
                {slider('Reaches up', 'shadeHeight', 30, 160, 5, v => `${v}%`)}
              </section>
              <section className="space-y-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Text</h4>
                {slider('Size', 'textScale', 50, 160, 5, v => `${v}%`)}
                {slider('Up ↕ down', 'textY', -500, 200, 5, v => `${v > 0 ? '+' : ''}${v}`)}
              </section>
              <section className="space-y-2 rounded-lg border border-slate-800 p-2.5">
                <label className="flex items-center gap-2 text-xs text-slate-200">
                  <input type="checkbox" checked={!!slideLooks[adjustFor]} onChange={e => setSlideLooks(m => { const n = { ...m }; if (e.target.checked) n[adjustFor] = JSON.parse(JSON.stringify(look)); else delete n[adjustFor]; return n; })} />
                  Own layout for this slide (show / hide / move / resize each item)
                </label>
                {slideLooks[adjustFor] && (
                  <LookPanel look={slideLooks[adjustFor]} onChange={l => setSlideLooks(m => ({ ...m, [adjustFor]: l }))} onReset={() => setSlideLooks(m => ({ ...m, [adjustFor]: JSON.parse(JSON.stringify(look)) }))} onCopyAll={() => setSlideLooks(m => { const n = { ...m }; for (const k of titleKeys) n[k] = JSON.parse(JSON.stringify(m[adjustFor])); return n; })} surface="slide"
                    note={<p className="text-[11px] text-slate-500">Only this slide. “Use on all desks” here copies this layout to every title slide in this carousel.</p>} />
                )}
              </section>
              <div className="flex flex-wrap gap-2 text-xs">
                <button onClick={() => { setSlideAdjust(m => { const n = { ...m }; for (const k of titleKeys) n[k] = { ...a }; return n; }); setSlideFit(m => { const n = { ...m }; for (const k of titleKeys) n[k] = fit; return n; }); }} className="rounded-md bg-slate-800 hover:bg-slate-700 px-3 py-1.5">Same for all title slides</button>
                <button onClick={() => { setSlideAdjust(m => { const n = { ...m }; delete n[adjustFor]; return n; }); setSlideLooks(m => { const n = { ...m }; delete n[adjustFor]; return n; }); setSlideFit(m => { const n = { ...m }; delete n[adjustFor]; return n; }); }} className="rounded-md bg-slate-800 hover:bg-slate-700 px-3 py-1.5">Reset this slide</button>
                <button onClick={() => setAdjustFor(null)} className="ml-auto rounded-md bg-indigo-600 hover:bg-indigo-700 px-4 py-1.5 font-semibold text-white">Done</button>
              </div>
            </div>
            </Overlay>
          );
        })()}
        {extrasFor && (() => {
          const r = items.find(x => x.id === extrasFor);
          if (!r) return null;
          return (
            <Overlay onEscape={() => setExtrasFor(null)}>
            <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4" onClick={() => setExtrasFor(null)}>
              <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5 space-y-3" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between">
                  <h3 className="font-bold flex items-center gap-2"><MessageSquareQuote className="w-5 h-5 text-sky-400" /> {displayTitle(r)}</h3>
                  <button onClick={() => setExtrasFor(null)} className="p-1 text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
                </div>
                <ExtrasPanel key={r.id} domain={domain.kind} item={r} extra={extras[r.id] || null} onChange={setExtra} />
                <div className="flex justify-end"><button onClick={() => setExtrasFor(null)} className="rounded-md bg-indigo-600 hover:bg-indigo-700 px-4 py-1.5 text-sm font-semibold">Done</button></div>
              </div>
            </div>
            </Overlay>
          );
        })()}
        {reelOpen && <ReelMaker coverAt={slideViews.findIndex(v => v.key === 'cover')} endAt={slideViews.findIndex(v => v.key === 'outro')} coverTools={coverTools} coverSig={JSON.stringify(coverEdit)} ownCover={ownCover} renderImages={renderForReel} caption={caption} slideCount={totalSlides} slug={slug} title={cover.heading} handle={brand.handle} accent={postTheme.accent} kind={`${publishKind}-reel`} trailerTitles={items.map(trailerTitleOf)} mood={musicMoodFor(slideItems.map(r => r.genres || '').join(','))} slideLabels={slideViews.map(v => (v.kind === 'title' ? v.label : ''))} storySlides={slideViews.map(v => customSlides.some(c => `c:${c.id}` === v.key && isAutoStory(c)))} pictureSources={items.map(r => ({ label: displayTitle(r), load: (q?: string) => domain.images(r.id, q) }))} films={slideItems.map(r => { const f = reelFilmOf(r, displayTitle(r)); const own = customSlides.find(c => c.id === storyId(r.id))?.info?.slide.body; return own ? { ...f, overview: own } : f; })} youtube={{ kind: publishKind, slideTexts: [cover.kicker, cover.heading, coverSub, ...slideItems.map(r => r.title)], ...postFacts(slideItems, domain.kind), film: slideItems.length === 1 ? { title: slideItems[0].title, year: slideItems[0].originalYear ? String(slideItems[0].originalYear) : null } : null, pictures: slideItems.map((r, k) => ({ slide: k + 2, status: pictureStatus(r.posterPath) })) }} onClose={() => setReelOpen(false)} onAddFilms={addTitles && (() => { setReelOpen(false); addTitles(() => setReelOpen(true)); })} />}
        {previewOpen && (
          <InstagramPreview slides={slideViews} handle={brand.handle} accent={brand.accent} caption={caption} onMove={moveSlide} onClose={() => setPreviewOpen(false)} />
        )}
        {picker && (() => {
          const ordered = [...slideItems, ...pool.filter(r => !slideItems.includes(r))];
          if (picker.kind === 'title') {
            const r = pool.find(x => x.id === picker.releaseId) || items.find(x => x.id === picker.releaseId);
            if (!r) return null;
            return (
              <PicturePicker title={`Picture for “${displayTitle(r)}”`} releases={[r]} initialReleaseId={r.id} aiTheme={themeOf(`t:${r.id}`).aiTheme} domain={domain}
                current={overrides[r.id]?.url || posterUrl(r.posterPath, 'w780')}
                onPick={(url, label) => setOverrides(o => ({ ...o, [r.id]: { url, label } }))}
                onReset={overrides[r.id] ? () => setOverrides(o => { const n = { ...o }; delete n[r.id]; return n; }) : undefined}
                onClose={() => setPicker(null)} />
            );
          }
          if (picker.kind === 'custom') {
            const c = customSlides.find(x => x.id === picker.id);
            return (
              <PicturePicker title="Change slide picture" releases={ordered} current={c?.src || null} aiTheme={postTheme.aiTheme} domain={domain}
                onPick={(url, label) => updateCustom(picker.id, { src: url, label })} onClose={() => setPicker(null)} />
            );
          }
          return (
            <PicturePicker title="Add a slide" releases={ordered} current={null} aiTheme={postTheme.aiTheme} domain={domain}
              onPick={(url, label) => addCustom(url, label)} onClose={() => setPicker(null)} />
          );
        })()}

        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Caption (template — edit freely)</h3>
            <div className="flex gap-2">
              {captionEdited && (
                <button onClick={() => { setEditedCaption(null); setAiCopy(null); }} className="flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs">
                  <RotateCcw className="w-3.5 h-3.5" /> Reset to template
                </button>
              )}
              <button onClick={copyCaption} className="flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-semibold">
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? 'Copied' : 'Copy caption'}
              </button>
            </div>
          </div>
          <AiCaptionBar
            disabled={slideItems.length === 0}
            active={aiCopy}
            edited={captionEdited}
            request={(tone, language) => aiRequest(slideItems, tone, language)}
            onApply={ai => { setAiCopy(ai); setEditedCaption(null); }}
            onClear={() => { setAiCopy(null); setEditedCaption(null); }}
          />
          <label className="flex items-center gap-1.5 text-xs text-slate-300">
            <input type="checkbox" checked={whereInCaption} onChange={e => setWhereInCaption(e.target.checked)} />
            Add “Where to watch (India)” for every title — licensed platforms only, re-checked live
          </label>
          {noSource.length > 0 && (
            <p className="text-[11px] text-amber-300">
              ⚠ No licensed source in India right now: {noSource.map(r => r.title).join(', ')}. The caption says so honestly — you can remove them, or keep them as a heads-up.
            </p>
          )}
          <textarea value={caption} onChange={e => setEditedCaption(e.target.value)} rows={14}
            className="w-full rounded-md bg-slate-950 border border-slate-700 p-3 text-sm font-mono leading-relaxed" />
          <div className="text-xs text-slate-500">{caption.length}/2200 characters</div>
          <HashtagChips caption={caption} onChange={setEditedCaption} handle={brand.handle} films={slideItems.map(r => ({ title: displayTitle(r), genres: r.world?.genres || r.genres, platform: r.platform, kind: r.cinema ? 'cinema' as const : r.world ? 'world' as const : 'ott' as const }))} />
        </section>

        {slideItems.some(r => !r.posterPath) && (
          <p className="text-xs text-amber-400">
            Some titles have no poster ({slideItems.filter(r => !r.posterPath).map(r => r.title).join(', ')}). Use “Picture” on the slide to pick one.
          </p>
        )}
      </div>
    </div>
  );
}
