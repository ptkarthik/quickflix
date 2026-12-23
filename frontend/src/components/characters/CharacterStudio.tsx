'use client';
/* eslint-disable @next/next/no-img-element -- TMDB thumbnails */
import type { PersonalCtx } from '@/lib/personalCover';
import { BACKDROPS, OUTRO_DESIGNS } from '../ott/SlideDesigns';
import { PlatformBar } from '@/components/share/PlatformBar';
import { pictureLoads } from '@/lib/snapshot';
import { specById, type CoverContent } from '@/covers';
import { CoverPicker, type CoverChoice } from '@/covers/CoverPicker';
import { proxied } from '@/lib/ott';
import { pictureStatus, type ShortContext } from '@/lib/youtube';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Copy, Download, ExternalLink, Loader2, Plus, RefreshCw, Sparkles, Upload } from 'lucide-react';
import { toJpeg } from '@/lib/snapshot';
import { THEME_PRESETS, presetById } from '@/lib/themes';
import { apiFetch } from '@/lib/api';
import { ViralReelsButton } from '@/components/inspiration/ViralReels';
import { THEME_CATEGORIES, THEME_LIBRARY, rememberTheme, surpriseTheme } from '@/lib/themeLibrary';
import { usePersistentState } from '@/components/ott/PostBuilder';
import type { SlideBrand } from '@/components/ott/OttSlides';
import { InstagramPublish } from '@/components/ott/InstagramPublish';
import { ReelMaker, musicMoodFor } from '@/components/ott/ReelMaker';
import {
  CHAR_DESIGNS, CORE_SLIDES, CharDesign, type CharSlideKind, kindIdeas, kindSlide, CharacterPhotos, CharSlide, CharacterProfile, CharacterWriteup, CriticNote, LAYOUT_HINT, LAYOUT_LABEL, MIN_SLIDES, Pronoun, SlideId, buildSlides, type CharacterIntel, type Insight, type Quiz, type Take, insightKey, insightSlide, intelId, isIntelSlide, quizSlides, shortName, takeSlide, layoutsFor, pronounFor, pronounWords, renumber, slideLabel, charCaption, charactersApi, imgUrl,
} from '@/lib/characters';
import { CharSlideView, SLIDE_H, SLIDE_W, type SlideExtras } from './CharSlideView';
import { InstagramCarousel } from './InstagramCarousel';
import { CharacterIntelPanel, type DeckMode } from './CharacterIntelPanel';
import { SignatureFields, useSignature } from '@/components/ott/ReelSignature';

function CharSignatureFields() {
  const [sig, set] = useSignature();
  return <SignatureFields sig={sig} set={set} />;
}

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
  const [slides, setSlidesRaw] = useState<CharSlide[]>([]);
  /** the slides the app turned on for the story deck (the "Story" preset brings these back) */
  const storyOn = useRef<Set<string>>(new Set());
  /** you removed / added / moved slides yourself — then a deck preset is never applied without you asking */
  const userEdited = useRef(false);
  /** every change to the slides renumbers "THE ARC · 01 / 05" and "SUPREMACY MOMENT · 01" to match the post */
  const setSlides = useCallback((u: CharSlide[] | ((v: CharSlide[]) => CharSlide[])) => setSlidesRaw(prev => renumber(typeof u === 'function' ? u(prev) : u)), []);
  const [w, setW] = useState<CharacterWriteup | null>(null);
  const [knownLine, setKnownLine] = useState('');
  const [picks, setPicks] = useState<number[]>([]);
  const [mine, setMine] = useState<CriticNote[]>([]);
  const [design, setDesignState] = useState<CharDesign>(() => read('charStudio.design', 'noir'));
  const [themeId, setThemeId] = useState<string>(() => read('charStudio.theme', 'noir'));
  const theme = presetById(themeId) || THEME_PRESETS[0];
  const [spoiler, setSpoiler] = useState(true);
  /** "Swipe →" on the cover of the carousel — the Reel always gets the cover without it */
  const [swipeCue, setSwipeCueState] = useState(true);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- this browser's choice, after the first paint
  useEffect(() => { setSwipeCueState(read('charStudio.swipe', true)); }, []);
  const setSwipeCue = (v: boolean) => { setSwipeCueState(v); write('charStudio.swipe', v); };
  /** he / she / they on the slides — from the actor's TMDB gender; change it if the character differs */
  const [pronoun, setPronounState] = useState<Pronoun>('they');
  const pronounRef = useRef<Pronoun>('they');
  const [cur, setCur] = useState(0);
  const [caption, setCaption] = useState('');
  const [copied, setCopied] = useState(false);
  /** the Reel maker, opened for Instagram / YouTube Short / YouTube video */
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
    const pr = keepLook ? pronounRef.current : pronounFor(p.actor.gender);
    pronounRef.current = pr;
    setPronounState(pr);
    setSlides(prev => {
      const fresh = buildSlides(p, handle, pr);
      if (!keepLook || !prev.length) { storyOn.current = new Set(fresh.filter(x => x.on).map(x => x.id)); return fresh; }
      // a rewrite keeps your order, your own slides, pictures, positions and which slides are on — only the words change
      const kept = prev.map(o => { const f = fresh.find(x => x.id === o.id); return f ? { ...f, on: o.on, image: o.image, posY: o.posY, layout: o.layout, image2: o.image2, outro: o.outro, outroBg: o.outroBg } : o; });
      return [...kept, ...fresh.filter(f => !prev.some(o => o.id === f.id))];
    });
    setChecked(read(`charStudio.checked.${p.key}`, false));
  }, [handle, setSlides]);

  const load = useCallback(async (opts: { refresh?: boolean; rewrite?: boolean; ai?: boolean } = {}, msg = 'Gathering sources…') => {
    setBusy(msg);
    setErr(null);
    try {
      apply(await charactersApi.profile({ kind, id, personId, character, ...opts }), !!(opts.rewrite || opts.refresh));
    } catch (e) {
      setErr((e as Error).message === 'Failed to fetch' ? 'The app isn’t running. Open start.bat, wait until it says it’s running, then try again.' : (e as Error).message);
    } finally {
      setBusy(null);
    }
  }, [kind, id, personId, character, apply]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- load this character's profile once it's picked
  useEffect(() => { load(); }, [load]);

  const allCritics = useMemo(() => [...(profile?.critics || []), ...mine], [profile, mine]);
  const quotes = picks.map(i => allCritics[i]).filter(Boolean).slice(0, 3);
  const onSlides = slides.filter(s => s.on);
  // ── the Characters cover library (~100 covers made for character posts only) ──
  const libKey = `covers.pick.character.${profile?.key || ''}`;
  const [lib, setLib] = useState<CoverChoice | null>(null);
  const [libOpen, setLibOpen] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this character's chosen cover, remembered in this browser
    try { const v = localStorage.getItem(libKey); setLib(v ? JSON.parse(v) : null); } catch { setLib(null); }
  }, [libKey]);
  const pickLib = (c: CoverChoice) => { const v = c.spec ? c : null; setLib(v); try { if (v) localStorage.setItem(libKey, JSON.stringify(v)); else localStorage.removeItem(libKey); } catch { /* only now */ } };
  const libSpec = specById('character', lib?.spec);
  const coverSlide = slides.find(sl => sl.id === 'cover');
  const coverContent: CoverContent | null = profile ? {
    kicker: spoiler ? `⚠ SPOILERS · ${coverSlide?.kicker || profile.film.title}` : coverSlide?.kicker || profile.film.title,
    headline: lib?.headline || coverSlide?.heading || profile.character,
    title: profile.film.title, name: profile.character, role: profile.actor.name,
    images: [...new Set([coverSlide?.image, ...onSlides.map(sl => sl.image)].filter(Boolean) as string[])].map(u => proxied(u)!).slice(0, 6),
    handle, swipe: swipeCue, stickers: lib?.stickers,
  } : null;
  const extras = (s: CharSlide): SlideExtras | null => profile && w ? ({
    profile, quotes, praised: w.praised, criticised: w.criticised, knownLine, handle, spoiler, swipe: swipeCue, n: onSlides.indexOf(s) + 1, total: onSlides.length,
    coverLib: libSpec && coverContent ? { spec: libSpec, c: coverContent } : null,
  }) : null;
  const slide = slides[cur];
  const setSlide = (patch: Partial<CharSlide>) => setSlides(v => v.map((s, i) => (i === cur ? { ...s, ...patch } : s)));
  // ── the carousel: add / remove / duplicate / bring back / reorder ──
  const at = (s: CharSlide) => slides.findIndex(x => x.id === s.id);
  const newId = () => `custom-${Date.now().toString(36)}` as CharSlide['id'];
  const insertAfter = (i: number, n: CharSlide) => { setSlides(v => [...v.slice(0, i + 1), n, ...v.slice(i + 1)]); setCur(i + 1); };
  const removeSlide = (s: CharSlide) => {
    userEdited.current = true;
    const i = at(s);
    const onNow = slides.filter(x => x.on && x.id !== s.id);
    setSlides(v => (s.id.startsWith('custom-') ? v.filter(x => x.id !== s.id) : v.map(x => (x.id === s.id ? { ...x, on: false } : x))));
    // open the next slide in the post (or the one before)
    const next = onNow.find(x => at(x) > i) || onNow[onNow.length - 1];
    if (next) setCur(slides.indexOf(next) - (s.id.startsWith('custom-') && slides.indexOf(next) > i ? 1 : 0));
  };
  const duplicateSlide = (s: CharSlide) => { userEdited.current = true; insertAfter(at(s), { ...s, id: newId(), on: true, heading: s.heading, kicker: s.kicker }); };
  const addSlide = (after: CharSlide | undefined) => {
    userEdited.current = true;
    const i = after ? at(after) : slides.length - 1;
    insertAfter(i, { id: newId(), on: true, kicker: 'YOUR TAKE', heading: 'Your heading', body: 'Write anything here — a scene you love, a stat, your opinion.', image: after?.image ?? null, posY: after?.posY ?? 35 });
  };
  /** a hook / poll / verdict / signature slide (the Reel maker's kinds), right after the open slide */
  const addKindSlide = (kind: CharSlideKind, after: CharSlide | undefined) => {
    if (!profile) return;
    userEdited.current = true;
    const i = after ? at(after) : slides.length - 1;
    insertAfter(i, kindSlide(kind, profile, newId(), after?.image ?? slides[0]?.image ?? null, after?.posY ?? 35));
  };
  const restoreSlide = (s: CharSlide) => { userEdited.current = true; setSlides(v => v.map(x => (x.id === s.id ? { ...x, on: true } : x))); setCur(at(s)); };
  const moveSlide = (from: CharSlide, to: CharSlide) => {
    userEdited.current = true;
    setSlides(v => {
      const a = v.findIndex(x => x.id === from.id), b = v.findIndex(x => x.id === to.id);
      const n = [...v];
      const [m] = n.splice(a, 1);
      n.splice(b, 0, m);
      setCur(b);
      return n;
    });
  };

  /** slides whose picture you chose yourself — the character photos never replace those */
  const picked = useRef<Set<string>>(new Set());
  /** which picture the strip sets on a U-turn slide: the "before" or the "after" one */
  const [picTarget, setPicTarget] = useState<'image' | 'image2'>('image');
  const choose = (image: string | null) => {
    if (slide) picked.current.add(slide.id);
    setSlide(slide?.layout === 'turn' && picTarget === 'image2' ? { image2: image } : { image });
  };
  const setPronoun = (to: Pronoun) => {
    const a = pronounWords(pronounRef.current), b = pronounWords(to);
    pronounRef.current = to;
    setPronounState(to);
    // only the words the app wrote — your own edits stay
    setSlides(v => v.map(x => ({ ...x, kicker: x.kicker === a.intro ? b.intro : x.kicker, heading: x.heading === a.impact ? b.impact : x.heading })));
  };
  /** a template; the U-turn needs a second ("after") picture — another photo of the character when there is one */
  const setLayout = (layout: NonNullable<CharSlide['layout']>) => {
    if (!slide) return;
    if (layout === 'turn' && !slide.image2) {
      const pool = [...(charPics?.photos.filter(x => x.inFilm).map(x => x.ref) || []), ...(profile?.images.stills || [])];
      setSlide({ layout, image2: pool.find(r => r !== slide.image) || slide.image });
    } else setSlide({ layout, outro: undefined });
  };

  /** pictures of THIS character (face-checked by AI against the actor) — the film's stills are often the lead */
  const [charPics, setCharPics] = useState<CharacterPhotos | null>(null);
  const [picsBusy, setPicsBusy] = useState(false);
  const loadPics = useCallback(async (refresh: boolean, keepCover: boolean) => {
    setPicsBusy(true);
    try {
      const r = await charactersApi.photos({ kind, id, personId, character, refresh });
      setCharPics(r);
      const mine = r.photos.filter(x => x.inFilm).sort((a, b) => Number(a.label.includes('with others')) - Number(b.label.includes('with others'))).map(x => x.ref);
      if (!mine.length) return;
      // put them on the slides (not the actor slide, not a picture you chose); the cover keeps the
      // character's own Wikipedia picture when there is one
      setSlides(v => {
        let k = 0;
        return v.map(sl => {
          if (picked.current.has(sl.id) || sl.id === 'actor') return sl;
          if (sl.id === 'cover' && keepCover) return sl;
          if (mine.length < 2 && !['cover', 'intro', 'supremacy'].includes(sl.id)) return sl;
          const image = mine[k++ % mine.length];
          return sl.layout === 'turn' ? { ...sl, image, image2: mine[k++ % mine.length] } : { ...sl, image };
        });
      });
    } catch { /* the film's stills stay */ } finally { setPicsBusy(false); }
  }, [kind, id, personId, character, setSlides]);
  const pk = profile?.key;
  const hasOwnPic = !!profile?.images.character?.length;
  // once the write-up is in, find the character's pictures (cached after the first time)
  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch once per character
  useEffect(() => { if (pk) { picked.current = new Set(); loadPics(false, hasOwnPic); } }, [pk, hasOwnPic, loadPics]);

  // ── character intelligence: insights from reviews & interviews, a quiz, your takes ──
  const [intel, setIntel] = useState<CharacterIntel | null>(null);
  const [intelBusy, setIntelBusy] = useState(false);
  const [intelErr, setIntelErr] = useState<string | null>(null);
  const [deck, setDeck] = useState<DeckMode | null>(null);
  /** pictures for new slides: the character's checked photos, else the film's stills */
  // the character alone first (a crop of a group photo can lose them), then group photos, then the film's stills
  const photoPool = [...(charPics?.photos.filter(x => x.inFilm).sort((a, b) => Number(a.label.includes('with others')) - Number(b.label.includes('with others'))).map(x => x.ref) || []), ...(profile?.images.stills || [])];
  /** put slides in just before the last one ("Your take / follow"), skipping any already in */
  const insertIntel = (add: CharSlide[], from: CharSlide[]) => {
    const fresh = add.filter(a => !from.some(x => x.id === a.id));
    const end = from.findIndex(x => x.id === 'end');
    const i = end < 0 ? from.length : end;
    return [...from.slice(0, i), ...fresh, ...from.slice(i)];
  };
  const pic = (k: number) => { const p = photoPool; return p.length ? p[k % p.length] : null; };
  const intelCount = () => slides.filter(isIntelSlide).length;
  const addInsight = (i: Insight) => {
    userEdited.current = true;
    const prev = slides.filter(isIntelSlide).slice(-1)[0];
    setSlides(v => insertIntel([insightSlide(i, pic(intelCount() + 1), prev?.layout)], v));
  };
  const addQuiz = (q: Quiz) => { userEdited.current = true; setSlides(v => insertIntel(quizSlides(q, pic(intelCount() + 2), pic(intelCount() + 3)), v)); };
  const addTake = (t: Take) => { userEdited.current = true; setSlides(v => insertIntel([takeSlide(t, pic(intelCount() + 4))], v)); };
  const inDeck = (k: 'insight' | 'quiz' | 'take', key: string) => slides.some(x => x.id === intelId(k === 'quiz' ? 'quiz-q' : k, key));
  /** outlets credited on the slides (for the caption's "Sources:") */
  const outletsInDeck = () => slides.filter(x => x.on && x.credit?.startsWith('Source: ')).map(x => x.credit!.slice(8));

  /** a ready mix: Story (the arc & supremacy), Mix (key beats + the best insights, a take, a quiz) or Deep dive */
  const applyDeck = (mode: DeckMode, data: CharacterIntel | null) => {
    // the built-in slides each preset keeps (story: the whole arc deck)
    const KEEP: Record<DeckMode, string[] | null> = {
      story: null,
      mix: ['cover', 'intro', 'arc1', 'arc3', 'arc5', 'supremacy', 'power1', 'end'],
      research: ['cover', 'intro', 'end'],
      engage: ['cover', 'end'],
    };
    const all = data?.insights || [];
    const pickFrom = (order: string[], n: number, filter: (i: Insight) => boolean = () => true) => {
      // a different section each round, the strongest (first) item of each first
      const byKind = order.map(k => all.filter(i => i.kind === k && filter(i)));
      const out: Insight[] = [];
      for (let r = 0; out.length < n && byKind.some(b => b.length > r); r++) for (const b of byKind) if (b[r] && out.length < n) out.push(b[r]);
      return out;
    };
    const RESEARCH = ['noticed', 'creator', 'psychology', 'symbolism', 'visual', 'performance', 'arc', 'relationships', 'philosophy', 'archetype', 'context', 'legacy', 'narrative', 'better', 'openq', 'whatif'];
    const chosen = mode === 'research' ? pickFrom(RESEARCH, 12)
      : mode === 'mix' ? pickFrom(RESEARCH, 7, i => i.basis === 'fact')
        : mode === 'engage' ? [...pickFrom(['ask'], 2), ...pickFrom(['poll'], 2), ...pickFrom(['openq'], 1)] : [];
    const nQuiz = mode === 'engage' ? 3 : mode === 'story' ? 0 : 1;
    const photos = photoPool;
    const ph = (k: number) => (photos.length ? photos[k % photos.length] : null);
    setSlides(v => {
      const base = v.filter(x => !isIntelSlide(x)).map(x => (x.id.startsWith('custom-') ? x : { ...x, on: storyOn.current.has(x.id) && (!KEEP[mode] || KEEP[mode]!.includes(x.id)) }));
      if (mode === 'story' || !data) return base;
      const add: CharSlide[] = [];
      chosen.forEach((i, k) => add.push(insightSlide(i, ph(k + 1), add[add.length - 1]?.layout)));
      // research: an audience question before the quiz; then the quiz and your take
      if (mode === 'research') { const q = pickFrom(['ask'], 1)[0]; if (q) add.push(insightSlide(q, ph(add.length + 1), add[add.length - 1]?.layout)); }
      data.quiz.slice(0, nQuiz).forEach((q, k) => add.push(...quizSlides(q, ph(add.length + 2 + k), ph(add.length + 3 + k))));
      if (data.takes[0]) add.push(takeSlide(data.takes[0], ph(add.length + 1)));
      let out = insertIntel(add, base);
      // Instagram takes 20 at most
      while (out.filter(x => x.on).length > 20) {
        const last = [...out].reverse().find(x => x.id.startsWith('custom-intel-insight'));
        if (!last) break;
        out = out.filter(x => x !== last);
      }
      return out;
    });
    setDeck(mode);
    setCur(0);
  };
  const applyDeckRef = useRef<typeof applyDeck | null>(null);
  useEffect(() => { applyDeckRef.current = applyDeck; });

  const loadIntel = useCallback(async (refresh: boolean) => {
    setIntelBusy(true);
    setIntelErr(null);
    try {
      const r = await charactersApi.intel({ kind, id, personId, character, refresh });
      setIntel(r);
      // the first time it comes in, and you haven't changed the slides yet: the Research deck (the scene-by-scene arc stays one click away)
      if (!refresh && !userEdited.current && r.insights.length >= 4) applyDeckRef.current?.('research', r);
    } catch (e) {
      setIntelErr((e as Error).message === 'Failed to fetch' ? 'The app isn’t running. Open start.bat, wait until it says it’s running, then try again.' : (e as Error).message);
    } finally { setIntelBusy(false); }
  }, [kind, id, personId, character]);
  // read the reviews once per character (cached after the first time)
  useEffect(() => {
    if (!pk) return;
    userEdited.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new character: its own intelligence
    setDeck(null);
    setIntel(null);
    loadIntel(false);
  }, [pk, loadIntel]);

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
      setWebMsg('The app isn’t running. Open start.bat, wait until it says it’s running, then try again.');
    }
  };
  const upload = (f: File | undefined) => {
    if (!f) return;
    const u = URL.createObjectURL(f);
    setOwnPics(v => [u, ...v]);
    choose(u);
  };

  /** the slides as JPEGs — `reel`: the cover without "Swipe →" (a Reel plays by itself) */
  /** a note after broken pictures were swapped before an export */
  const [swapNote, setSwapNote] = useState<string | null>(null);
  /**
   * Before an export: every slide's picture must load (a web picture can go dead — e.g. a site with a broken
   * certificate). Any that doesn't is swapped for another checked photo of the character (or a film still) that does.
   */
  const fixBrokenPictures = async (): Promise<boolean> => {
    const show = (ref: string | null | undefined) => { const u = imgUrl(ref || null, 'w1280'); return u ? proxied(u) || u : null; };
    const bad: Array<{ id: string; key: 'image' | 'image2' }> = [];
    await Promise.all(onSlides.flatMap(sl => (['image', 'image2'] as const).map(async key => {
      const ref = sl[key];
      if (!ref || ref.startsWith('blob:') || ref.startsWith('data:')) return;
      const u = show(ref);
      if (u && !(await pictureLoads(u))) bad.push({ id: sl.id, key });
    })));
    if (!bad.length) return false;
    const used = new Set(onSlides.map(x => x.image).filter(Boolean) as string[]);
    const spares: string[] = [];
    for (const ref of [...photoPool, ...(profile?.images.stills || [])]) {
      if (spares.length >= bad.length + 2) break;
      if (used.has(ref) || spares.includes(ref)) continue;
      const u = show(ref);
      if (u && await pictureLoads(u)) spares.push(ref);
    }
    let k = 0;
    setSlides(v => v.map(x => {
      const hits = bad.filter(b => b.id === x.id);
      if (!hits.length) return x;
      const patch: Partial<CharSlide> = {};
      for (const h of hits) patch[h.key] = spares.length ? spares[k++ % spares.length] : null;
      return { ...x, ...patch };
    }));
    setSwapNote(`${bad.length} picture${bad.length === 1 ? '' : 's'} couldn’t be loaded (the website is down or blocks it) — swapped for ${spares.length ? 'another photo of the character' : 'no picture'} on ${[...new Set(bad.map(b => slideLabel(slides.find(x => x.id === b.id)!)))].join(', ')}. Check those slides.`);
    await new Promise(r => setTimeout(r, 900)); // let the slides re-draw with the new pictures
    return true;
  };

  const renderAll = async (reel = false): Promise<Blob[]> => {
    await fixBrokenPictures();
    const out: Blob[] = [];
    for (const s of onSlides) {
      const node = reel && s.id === 'cover' && swipeCue ? refs.current['__reel-cover'] : refs.current[s.id];
      if (!node) throw new Error('Preview not ready');
      const opts = { width: SLIDE_W, height: SLIDE_H, pixelRatio: 1, includeQueryParams: true, quality: 0.95 };
      await toJpeg(node, opts).catch(() => null); // first pass loads fonts & pictures
      out.push(await (await fetch(await toJpeg(node, opts))).blob());
    }
    return out;
  };
  const slug = profile ? `${profile.character}-${profile.film.title}`.replace(/[^\w]+/g, '-').toLowerCase() : 'character';
  /** for the YouTube Short: what the deck is built on (research proofs, quiz proofs, Wikipedia, critics) and its pictures */
  const shortCtx = (): ShortContext | undefined => {
    if (!profile) return undefined;
    const inDeckIds = new Set(onSlides.map(x => x.id as string));
    const verifiedPics = charPics?.photos.filter(x => x.inFilm).map(x => x.ref) || [];
    return {
      kind: 'character',
      slideTexts: onSlides.map(x => [x.heading, x.body].filter(Boolean).join('\n')),
      facts: [
        ...(intel?.insights || []).filter(i => inDeckIds.has(intelId('insight', insightKey(i)))).map(i => ({ text: `${i.text} — “${i.quote}”`, source: i.sourceKind === 'audience' ? `${i.outlet} (a viewer)` : i.outlet, url: i.url })),
        ...(intel?.quiz || []).filter(q => inDeckIds.has(intelId('quiz-q', q.question))).map(q => ({ text: `${q.question} Answer: ${q.answer}. “${q.quote}”`, source: q.outlet, url: q.url })),
        ...profile.sources.plot.map(t => ({ text: t, source: 'Wikipedia (plot)', url: profile.sources.filmArticle?.url })),
        ...(profile.sources.characterArticle ? [{ text: profile.sources.characterArticle.text, source: 'Wikipedia', url: profile.sources.characterArticle.url }] : []),
        ...profile.sources.casting.map(t => ({ text: t, source: 'Wikipedia (casting)', url: profile.sources.filmArticle?.url })),
        ...(profile.sources.trivia || []).map(t => ({ text: t, source: 'Wikipedia', url: profile.sources.filmArticle?.url })),
        ...profile.critics.map(c => ({ text: c.text, source: c.source, url: c.url })),
        ...(profile.actor.bio ? [{ text: profile.actor.bio, source: 'TMDB' }] : []),
      ],
      film: { title: profile.film.title, year: profile.film.year, director: profile.film.director, actor: profile.actor.name, character: profile.character },
      // a film still that isn't face-checked may show someone else
      pictures: onSlides.map((x, k) => { const st = pictureStatus(x.image, verifiedPics); return { slide: k + 1, status: st === 'film' && x.id !== 'actor' ? 'web' as const : st, note: st === 'film' && x.id !== 'actor' ? 'a film still — not face-checked' : undefined }; }),
    };
  };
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

  /** your own separate cover picture: the character */
  const ownCover: PersonalCtx = {
    key: `character:${profile.key}`, section: 'character', title: profile.character, kicker: profile.film.title, titles: [profile.character],
    images: [...onSlides.map(x => x.image), ...photoPool, profile.film.poster].slice(0, 30),
  };
  const src = profile.sources;
  const putLine = (t: string) => setSlide({ body: t });
  const sourceList = (title: string, items: string[], href?: string) => items.length ? (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{title}{href && <a href={href} target="_blank" rel="noreferrer" className="text-slate-500 hover:text-white"><ExternalLink className="h-3 w-3" /></a>}</div>
      {items.map((t, i) => (
        <div key={i} className="group flex gap-2 rounded bg-slate-950/60 p-1.5 text-[11px] text-slate-300">
          <span className="flex-1">{t}</span>
          <button onClick={() => putLine(t)} title={`Put this sentence on the “${slideLabel(slide)}” slide`} className="shrink-0 self-start rounded bg-slate-800 px-1.5 py-0.5 text-[10px] opacity-0 group-hover:opacity-100 hover:bg-indigo-600">Use →</button>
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
        {swapNote && <p className="w-full text-amber-300">⚠ {swapNote} <button onClick={() => setSwapNote(null)} className="ml-1 underline">ok</button></p>}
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
            <span className="ml-3 flex items-center gap-1" title="How the slides refer to the character (from the actor’s TMDB gender — change it if the character differs)">
              {(['he', 'she', 'they'] as const).map(k => <button key={k} onClick={() => setPronoun(k)} className={`rounded-md px-2 py-1 capitalize ${pronoun === k ? 'bg-emerald-600 text-white' : 'bg-slate-800 hover:bg-slate-700'}`}>{k}</button>)}
            </span>
            <button onClick={() => setLibOpen(true)} className="ml-3 rounded-md bg-gradient-to-r from-fuchsia-600 to-indigo-600 px-2.5 py-1 font-semibold text-white" title="Covers made for character posts only — case files, mugshot boards, tarot cards…">🎨 Cover library{libSpec ? ` · ${libSpec.name}` : ''}</button>
            {libSpec && <button onClick={() => pickLib({ spec: null })} className="text-slate-400 underline hover:text-white">design’s own cover</button>}
            <label className="ml-auto flex items-center gap-1.5" title="On the carousel’s cover only — the Reel’s cover never shows it"><input type="checkbox" checked={swipeCue} onChange={e => setSwipeCue(e.target.checked)} /> “Swipe →” on the cover</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={spoiler} onChange={e => setSpoiler(e.target.checked)} /> Spoiler mark on the cover</label>
          </section>

          {/* slide list + editor */}
          <section className="rounded-xl border border-slate-800 bg-slate-900 p-3 space-y-2 text-xs text-slate-300">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className={onSlides.length >= MIN_SLIDES ? 'text-emerald-300' : 'text-amber-300'}>{onSlides.length} slides on{onSlides.length < MIN_SLIDES ? ` — aim for ${MIN_SLIDES}+` : ''}{onSlides.length > 20 ? ' — Instagram takes 20 at most, turn some off' : ''}</span>
              <span className="text-slate-500">· the deck is built on the arc (5 beats) and the character’s supremacy; highlighted tabs are that core</span>
              <button onClick={() => setSlides(v => v.map(s => (s.heading || s.body || s.id === 'critics' && quotes.length || s.id === 'verdict' && w.praised.length + w.criticised.length ? { ...s, on: true } : s)))} className="ml-auto rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700">Turn on every slide with text</button>
            </div>
            <div className="flex flex-wrap gap-1">
              {slides.map((s, i) => (
                <button key={s.id} onClick={() => setCur(i)} className={`flex items-center gap-1 rounded-md border px-2 py-1 ${i === cur ? 'border-indigo-400 bg-indigo-600/20 text-white' : CORE_SLIDES.includes(s.id as SlideId) ? 'border-amber-700/70 text-amber-100' : 'border-slate-700'} ${s.on ? '' : 'opacity-50 line-through'}`}>
                  {slideLabel(s)}
                </button>
              ))}
            </div>
            {slide && (
              <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/50 p-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 font-semibold text-slate-200"><input type="checkbox" checked={slide.on} onChange={e => setSlide({ on: e.target.checked })} /> {slideLabel(slide)}</label>
                  <span className="ml-auto flex gap-1">
                    <button onClick={() => move(-1)} disabled={cur === 0} className="rounded bg-slate-800 p-1 hover:bg-slate-700 disabled:opacity-30" title="Earlier"><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button onClick={() => move(1)} disabled={cur === slides.length - 1} className="rounded bg-slate-800 p-1 hover:bg-slate-700 disabled:opacity-30" title="Later"><ArrowDown className="h-3.5 w-3.5" /></button>
                  </span>
                </div>
                {slide.kind === 'signature' && (
                  <div className="space-y-1"><p className="text-[11px] text-slate-400">Your signature card — the same one your Reels and desk posts use. Changes apply everywhere.</p><CharSignatureFields /></div>
                )}
                {slide.kind && slide.kind !== 'signature' && profile && (
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-slate-500">Ideas:</span>
                    {kindIdeas(slide.kind, profile).map(l => <button key={l} onClick={() => setSlide({ heading: l })} className="rounded-full bg-slate-800 px-2 py-0.5 text-slate-300 hover:bg-slate-700">{l}</button>)}
                    {slide.kind === 'hook' && <label className="ml-2 flex items-center gap-1"><input type="checkbox" checked={!!slide.mystery} onChange={e => setSlide({ mystery: e.target.checked })} /> Mystery (blur the picture)</label>}
                  </div>
                )}
                {slide.kind === 'poll' && <p className="text-[11px] text-slate-500">Text below: one answer per line — each becomes a numbered box. Instagram has no feed polls, so people answer in the comments (good for reach).</p>}
                {slide.kind !== 'signature' && <>
                <label className="flex items-center gap-2"><span className="w-16 text-slate-500">Top line</span><input value={slide.kicker} onChange={e => setSlide({ kicker: e.target.value })} className={`${sel} flex-1`} /></label>
                <label className="flex items-center gap-2"><span className="w-16 text-slate-500">Heading</span><input value={slide.heading} onChange={e => setSlide({ heading: e.target.value })} className={`${sel} flex-1`} /></label>
                </>}
                {!slide.kind && (layoutsFor(slide.id).length > 1 || slide.id === 'end') && extras(slide) && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2"><span className="w-16 text-slate-500">Template</span><span className="text-[10px] text-slate-500">{slide.outro ? `Ending design: ${OUTRO_DESIGNS.find(d => d.id === slide.outro)?.name || ''} — heading = main line, text = second line (some designs show it)` : LAYOUT_HINT[slide.layout || 'standard']}</span></div>
                    <div className="flex gap-2 overflow-x-auto pb-1 pl-[72px]">
                      {layoutsFor(slide.id).map(l => {
                        const t = 84 / SLIDE_W;
                        const on = !slide.outro && (slide.layout || 'standard') === l;
                        return (
                          <button key={l} onClick={() => setLayout(l)} title={LAYOUT_HINT[l]} className="shrink-0 text-center">
                            <div className={`overflow-hidden rounded ${on ? 'ring-2 ring-sky-400' : 'ring-1 ring-slate-700 hover:ring-slate-400'}`} style={{ width: 84, height: SLIDE_H * t }}>
                              <div style={{ transform: `scale(${t})`, transformOrigin: 'top left', width: SLIDE_W, height: SLIDE_H, pointerEvents: 'none' }}>
                                <CharSlideView slide={{ ...slide, layout: l, image2: slide.image2 ?? slide.image }} design={design} theme={theme} x={extras(slide)!} />
                              </div>
                            </div>
                            <div className={`mt-1 text-[10px] ${on ? 'text-sky-300' : 'text-slate-400'}`}>{LAYOUT_LABEL[l]}</div>
                          </button>
                        );
                      })}
                      {slide.id === 'end' && OUTRO_DESIGNS.map(d => {
                        const t = 84 / SLIDE_W;
                        const on = slide.outro === d.id;
                        return (
                          <button key={d.id} onClick={() => setSlide({ outro: d.id })} title={`Ending design: ${d.name}`} className="shrink-0 text-center">
                            <div className={`overflow-hidden rounded ${on ? 'ring-2 ring-fuchsia-400' : 'ring-1 ring-slate-700 hover:ring-slate-400'}`} style={{ width: 84, height: SLIDE_H * t }}>
                              <div style={{ transform: `scale(${t})`, transformOrigin: 'top left', width: SLIDE_W, height: SLIDE_H, pointerEvents: 'none' }}>
                                <CharSlideView slide={{ ...slide, outro: d.id }} design={design} theme={theme} x={extras(slide)!} />
                              </div>
                            </div>
                            <div className={`mt-1 w-[84px] truncate text-[10px] ${on ? 'text-fuchsia-300' : 'text-slate-400'}`}>✦ {d.name}</div>
                          </button>
                        );
                      })}
                    </div>
                    {slide.id === 'end' && slide.outro && (
                      <label className="flex items-center gap-2 pl-[72px]"><span className="text-slate-500">Pattern</span>
                        <select value={slide.outroBg || 'auto'} onChange={e => setSlide({ outroBg: e.target.value === 'auto' ? undefined : e.target.value })} className={sel}>
                          <option value="auto">Auto</option>
                          {BACKDROPS.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                        </select>
                      </label>
                    )}
                  </div>
                )}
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
                ) : slide.kind === 'signature' ? null : (
                  <label className="flex items-start gap-2"><span className="w-16 pt-1 text-slate-500">Text</span><textarea rows={slide.body.includes('\n') || slide.body.length > 240 ? 7 : 3} value={slide.body} onChange={e => setSlide({ body: e.target.value })} className={`${sel} flex-1`} /></label>
                )}
                {(slide.id === 'traits' || slide.id === 'facts') && <p className="pl-[72px] text-[10px] text-slate-500">One per line, starting with “• ”. {slide.id === 'facts' ? 'Facts come only from the casting / production / box-office text in Sources — check each one there.' : 'Each trait with the moment that shows it.'}</p>}
                {!slide.body && !slide.heading && CORE_SLIDES.includes(slide.id as SlideId) && <p className="pl-[72px] text-[10px] text-amber-300">The sources didn’t cover this — write it yourself, or hover a plot sentence in Sources below and press “Use →”.</p>}
                {slide.id === 'actor' && <label className="flex items-center gap-2"><span className="w-16 text-slate-500">Known for</span><input value={knownLine} onChange={e => setKnownLine(e.target.value)} className={`${sel} flex-1`} /></label>}
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Picture</span>
                    {slide.layout === 'turn' && (
                      <span className="flex overflow-hidden rounded border border-slate-700">
                        {([['image', 'Before'], ['image2', 'After']] as const).map(([k, l]) => <button key={k} onClick={() => setPicTarget(k)} className={`px-2 py-0.5 ${picTarget === k ? 'bg-sky-600 text-white' : 'hover:bg-slate-800'}`}>{l}</button>)}
                      </span>
                    )}
                    <label className="flex cursor-pointer items-center gap-1 rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700" title="Your own screenshot of the scene"><Upload className="h-3 w-3" /> Your picture<input type="file" accept="image/*" className="hidden" onChange={e => upload(e.target.files?.[0])} /></label>
                    <button onClick={() => choose(null)} className="rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700">None</button>
                    <label className="ml-auto flex items-center gap-1.5">Position <input type="range" min={0} max={100} value={slide.posY} onChange={e => setSlide({ posY: +e.target.value })} /></label>
                  </div>
                  <div className="flex gap-1 overflow-x-auto pb-1">
                    {[...ownPics.map(r => ({ ref: r, thumb: r, label: 'Yours' })), ...(charPics?.photos || []).map(x => ({ ...x, mark: x.inFilm ? 'char' : 'actor' })), ...webPics, ...pictures.filter(x => !charPics?.photos.some(c => c.ref === x.ref)).map(p => ({ ...p, thumb: p.ref.startsWith('/') ? `https://image.tmdb.org/t/p/w185${p.ref}` : p.ref }))].map(p => (
                      <button key={p.ref} onClick={() => choose(p.ref)} title={p.label} className={`relative shrink-0 overflow-hidden rounded border-2 ${(slide.layout === 'turn' && picTarget === 'image2' ? slide.image2 : slide.image) === p.ref ? 'border-indigo-500' : 'mark' in p && p.mark === 'char' ? 'border-emerald-600' : 'mark' in p && p.mark === 'actor' ? 'border-amber-700' : 'border-transparent'}`}>
                        {'mark' in p && <span className={`absolute left-0 top-0 rounded-br px-1 text-[9px] font-bold text-white ${p.mark === 'char' ? 'bg-emerald-600' : 'bg-amber-700'}`}>{p.mark === 'char' ? '✓' : '?'}</span>}
                        <img src={p.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-14 w-auto object-cover" />
                      </button>
                    ))}
                  </div>
                  <form onSubmit={e => { e.preventDefault(); findPictures(webQ ?? `${profile.character} ${profile.film.title} ${profile.film.year || ''}`.trim()); }} className="flex items-center gap-1">
                    <input value={webQ ?? `${profile.character} ${profile.film.title} ${profile.film.year || ''}`.trim()} onChange={e => setWebQ(e.target.value)} className={`${sel} flex-1`} title="Search the web for stills of the character" />
                    <button className="rounded bg-slate-800 px-2 py-1 hover:bg-slate-700">Find pictures</button>
                  </form>
                  <div className="flex items-center gap-2 text-[10px]">
                    {picsBusy ? <span className="flex items-center gap-1 text-slate-400"><Loader2 className="h-3 w-3 animate-spin" /> Finding pictures of {profile.character} (checking faces against {profile.actor.name})… the first time takes 1–2 minutes</span>
                      : charPics ? <span className={charPics.checked ? 'text-emerald-300' : 'text-amber-300'}>{charPics.note} {charPics.photos.some(x => x.inFilm) && <>Green ✓ = {profile.character} in this film (put on your slides); amber ? = {profile.actor.name}, maybe another film.</>}</span> : null}
                    <button disabled={picsBusy} onClick={() => loadPics(true, hasOwnPic)} className="ml-auto shrink-0 rounded bg-slate-800 px-2 py-0.5 text-slate-300 hover:bg-slate-700 disabled:opacity-40" title="Search and check the faces again, and put the results on the slides (pictures you chose stay)">Find {profile.character.split(' ')[0]} pictures again</button>
                  </div>
                  <p className="text-[10px] text-slate-500">{webMsg || 'TMDB stills are of the whole film (often the lead) — “Find pictures” searches the web for the character, or add your own screenshot.'}</p>
                </div>
              </div>
            )}
          </section>

          <CharacterIntelPanel intel={intel} busy={intelBusy} error={intelErr} name={shortName(profile.character)} inDeck={inDeck}
            onAddInsight={addInsight} onAddQuiz={addQuiz} onAddTake={addTake} onUse={putLine} onRefresh={() => loadIntel(true)} deck={deck} onDeck={m => applyDeck(m, intel)} />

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
              {sourceList("Production, box office & awards — for “Did you know?”", src.trivia || [], src.filmArticle?.url)}
              {profile.actor.bio && sourceList(`About ${profile.actor.name} (TMDB)`, [profile.actor.bio])}
            </div>
          </details>

          {/* caption + output */}
          <section className="rounded-xl border border-slate-800 bg-slate-900 p-3 space-y-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-200">Caption</span>
              <button onClick={() => setCaption(charCaption(profile, handle, w, outletsInDeck()))} className="text-indigo-300 hover:text-white">Rebuild from the slides</button>
              <button onClick={() => { navigator.clipboard.writeText(caption); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="ml-auto flex items-center gap-1 text-slate-300 hover:text-white">{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy</button>
            </div>
            <textarea value={caption} onChange={e => setCaption(e.target.value)} rows={8} className={`${sel} w-full font-mono text-[11px]`} />
            <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={checked} onChange={e => toggleCheck(e.target.checked)} /> I’ve read the slides against the sources (story, names, quotes)</label>
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={download} disabled={exporting || !onSlides.length} className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-2 text-white hover:bg-indigo-700 disabled:opacity-50">{exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download {onSlides.length} JPEGs</button>
              <PlatformBar onVideo={() => setReel(true)} carouselAnchor="ig-share-character" disabledReason={!onSlides.length ? 'No slides on' : null} note={checked ? null : 'You can make everything now. Read the slides against the sources before you post.'} extraYoutube={<a href={`/youtube?kind=${profile.film.kind}&id=${profile.film.id}&personId=${profile.actor.id}`} className="flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left hover:bg-slate-800"><span className="mt-0.5 text-red-300">▶</span><span><span className="block text-sm font-semibold text-white">Regular — long video essay</span><span className="block text-[11px] text-slate-400">5–12 min 16:9 deep dive written from the research, with chapters & thumbnail</span></span></a>} />
              <div id="ig-share-character"><InstagramPublish cover={ownCover} renderImages={renderAll} caption={caption} kind="character" releaseId={profile.key} title={`${profile.character} — ${profile.film.title}`} checkReason={checked ? null : 'Tick “I’ve read the slides against the sources” first.'} /></div>
            </div>
          </section>
        </div>

        {/* how it will look on Instagram — and the slides in order (add / remove / reorder) */}
        <div className="self-start xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto xl:pr-1">
          <InstagramCarousel slides={slides} current={slide} onSelect={sl => setCur(at(sl))} design={design} theme={theme} extras={extras} handle={handle} caption={caption}
            nodeRef={(sid, el) => { refs.current[sid] = el; }} onRemove={removeSlide} onDuplicate={duplicateSlide} onAdd={addSlide} onAddKind={addKindSlide} onRestore={restoreSlide} onMove={moveSlide} />
          {/* the cover once more without "Swipe →", off screen — the Reel is made with this one */}
          {swipeCue && (() => {
            const c = onSlides.find(sl => sl.id === 'cover');
            const cx = c && extras(c);
            return c && cx ? (
              <div aria-hidden style={{ position: 'fixed', left: -30000, top: 0, pointerEvents: 'none' }}>
                <CharSlideView ref={el => { refs.current['__reel-cover'] = el; }} slide={c} design={design} theme={theme} x={{ ...cx, swipe: false }} />
              </div>
            ) : null;
          })()}
        </div>
      </div>

      {libOpen && coverContent && <CoverPicker domain="character" content={{ ...coverContent, headline: lib?.headline || coverSlide?.heading || profile?.character || '' }} current={lib?.spec || null} onPick={pickLib} onClose={() => setLibOpen(false)} />}
      {reel && (
        <ReelMaker ownCover={ownCover} youtube={shortCtx()} renderImages={() => renderAll(true)} caption={caption} slideCount={onSlides.length} slug={slug} title={`${profile.character} — ${profile.film.title}`} handle={handle} reelCtx={{ character: profile.character }} accent={theme.accent}
          kind="character-reel" releaseId={profile.key} mood={musicMoodFor(profile.film.genres.join(','))}
          trailerTitles={[{ tmdbId: profile.film.id, kind: profile.film.kind, title: profile.film.title, year: profile.film.year, language: profile.film.language }]}
          slideLabels={onSlides.map(s => (s.id === 'cover' ? profile.film.title : ''))}
          films={[{ title: profile.film.title, year: profile.film.year || undefined, genres: profile.film.genres.join(', '), overview: profile.film.overview, poster: profile.film.poster, kind: 'world', tmdbId: profile.film.id, tmdbKind: profile.film.kind === 'tv' ? 'tv' : 'movie', language: profile.film.language }]}
          onClose={() => setReel(false)} />
      )}
    </div>
  );
}

