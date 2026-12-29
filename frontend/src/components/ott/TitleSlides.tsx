'use client';
/* eslint-disable @next/next/no-img-element -- rasterised by html-to-image */
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Copy, Eye, EyeOff, ImagePlus, Loader2, Mic, Plus, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import { toJpeg } from '@/lib/snapshot';
import type { ImageResults, PostItem } from '@/lib/postDomain';
import { PhotoPicker } from './PhotoPicker';
import { TitleExtra, extrasApi, knownRatings } from '@/lib/extras';
import { STAGE_COPY, Stage, VERDICT_CHOICES, countdown, sinceLine, stageOf, verdictOf } from '@/lib/ottStage';
import { TICKET_VERDICTS, ticketVerdict } from '@/lib/cinemaCaptions';
import { cinemaLanguages } from '@/lib/cinema';
import { displayTitle, fmtDate, languageLabel, posterUrl, proxied } from '@/lib/ott';
import { genreList, lengthLabel, streamingIn } from '@/lib/world';
import { PostTheme, frameBackground, textureLayers, titleStyle } from '@/lib/themes';
import { OutroSlide, SLIDE_H, SLIDE_W, SlideBrand, TallCtx, heightOf, useTall } from './OttSlides';
import { BACKDROPS, OUTRO_DESIGNS, OUTRO_SUBS, outroSubFor, resolveBackdrop, resolveOutro } from './SlideDesigns';
import { SignatureCard, SignatureFields, useSignature } from './ReelSignature';
import { hookIdeas, mysteryHooks, reelFilmOf } from '@/lib/reelHooks';
import { appStory } from '@/lib/reelStory';
import { useFilmLines } from '@/lib/filmLines';
import { Insight, useInsight } from '@/lib/insights';
import { useStored } from '@/lib/useStored';

/* 'why' | 'ratings' | 'review' are older kinds — still drawn if saved, no longer offered. */
export type InfoKind = 'story' | 'highlights' | 'take' | 'where' | 'text' | 'end' | 'photo' | 'why' | 'ratings' | 'review'
  /* from the Reel maker, now also as still slides */
  | 'hook' | 'audience' | 'feel' | 'verdict' | 'poll' | 'signature'
  /* stage slides: when & where (countdown for upcoming titles) · if you liked it, try these */
  | 'date' | 'similar'
  /* from critics' and viewers' reviews: what to look for · what stays with you · loved / not accepted / takeaway on one slide */
  | 'lookfor' | 'takeaway' | 'glance'
  /* cinema: certificate · runtime · languages; family friendly (from the certificate); theatre or OTT (your call) */
  | 'details' | 'family' | 'bigscreen'
  /* the parts of a review: your own points, empty until you add one */
  | ReviewPart;
type ReviewPart = 'cast' | 'direction' | 'camera' | 'score' | 'technical' | 'strengths' | 'weaknesses';
export interface SlideStyle {
  /** % of normal size */
  headSize: number;
  bodySize: number;
  valign: 'top' | 'middle' | 'bottom';
  align: 'left' | 'center';
  /** px up (−) / down (+) */
  y: number;
  header: boolean;
  bg: 'blur' | 'clear' | 'plain';
  bullet: '▸' | '✓' | '•' | 'none';
  stars: boolean;
  /** picture slides: fill the slide (edges cropped) or show the whole picture (blurred edges) */
  fit: 'fill' | 'fit';
  /** picture slides: how much to darken it (0–80 %) so text stays readable */
  shade: number;
}
export interface InfoSlide { id: string; kind: InfoKind; on: boolean; heading: string; body: string; bullets: string[]; style?: Partial<SlideStyle>; auto?: boolean; /** picture slides */ image?: string; imageLabel?: string; /** end slide: design / pattern / second line ('auto' = varies per title) */ design?: string; backdrop?: string; sub?: string; /** hook slide: hide the title and poster (guess the film) */ mystery?: boolean }
export interface TitleSlidesState { order: string[]; slides: InfoSlide[]; swipeHint: boolean; pages: boolean; /** the slides came in by themselves once: what you remove stays removed */ filled?: boolean }
type Saved = TitleSlidesState;

const DEFAULT_STYLE: SlideStyle = { headSize: 100, bodySize: 100, valign: 'top', align: 'left', y: 0, header: true, bg: 'blur', bullet: '▸', stars: true, fit: 'fill', shade: 0 };
const styleOf = (s: InfoSlide): SlideStyle => ({ ...DEFAULT_STYLE, ...(s.kind === 'why' ? { bullet: '✓' as const } : {}), ...s.style });

export const KIND_LABEL: Record<InfoKind, string> = {
  story: 'The story', highlights: 'Highlights', take: 'My take', where: 'Where to watch', text: 'Your own text', end: 'Follow slide', photo: 'Picture',
  why: 'Why watch', ratings: 'Ratings', review: 'My review',
  hook: 'Hook / question', audience: 'Who it’s for', feel: 'What you’ll feel', verdict: 'Verdict', poll: 'Comment poll', signature: 'My signature',
  date: 'When & where', similar: 'If you liked it…',
  cast: 'Performances', direction: 'Direction', camera: 'Cinematography', score: 'Music & score', technical: 'Technical side', strengths: 'What people loved', weaknesses: 'What people didn’t accept',
  lookfor: 'What to look for', takeaway: 'The takeaway', glance: 'In short',
  details: 'Certificate & runtime', family: 'Family friendly?', bigscreen: 'Theatre or OTT?',
};
export const OFFERED: InfoKind[] = ['hook', 'story', 'highlights', 'why', 'audience', 'feel', 'take', 'verdict', 'where', 'poll', 'text', 'signature', 'end'];
/**
 * What a title's slides talk about depends on where it is:
 *  upcoming → when & where (countdown), the story, why wait for it, who it's for, will you watch it?
 *  released → watch or skip, ratings, what reviewers say, who it's for, if you liked it…, watched it?
 */
const CINEMA_OFFERED: Record<Stage, InfoKind[]> = {
  upcoming: ['hook', 'date', 'story', 'why', 'audience', 'details', 'feel', 'poll', 'text', 'signature', 'end'],
  released: ['hook', 'glance', 'lookfor', 'why', 'takeaway', 'verdict', 'bigscreen', 'family', 'ratings', 'highlights', 'details', 'story', 'audience', 'feel', 'take', 'poll', 'text', 'signature', 'end'],
};
const CINEMA_RECOMMENDED: Record<Stage, InfoKind[]> = {
  upcoming: ['date', 'story', 'why', 'poll'],
  released: ['verdict', 'bigscreen', 'family', 'poll'],
};
const OFFERED_BY_STAGE: Record<Stage, InfoKind[]> = {
  upcoming: ['hook', 'date', 'story', 'why', 'audience', 'feel', 'highlights', 'poll', 'text', 'signature', 'end'],
  released: ['hook', 'glance', 'lookfor', 'why', 'takeaway', 'verdict', 'ratings', 'highlights', 'story', 'audience', 'feel', 'take', 'similar', 'where', 'poll', 'text', 'signature', 'end'],
};
/** The few slides to start with, per stage. */
const RECOMMENDED_BY_STAGE: Record<Stage, InfoKind[]> = {
  upcoming: ['date', 'story', 'why', 'poll'],
  released: ['verdict', 'ratings', 'highlights', 'poll'],
};
/** World's catalogue titles are always "already out"; OTT / cinema go by their date. */
export const slideStage = (r: PostItem): Stage => (r.world ? 'released' : stageOf(r));
/** Wordings to tick on a review slide; none is added by itself. */
const REVIEW_IDEAS: Record<ReviewPart, string[]> = {
  cast: ['The lead carries the film', 'Strong supporting cast', 'Great chemistry', 'Performances feel natural', 'Some roles are underwritten'],
  direction: ['Confident direction', 'Keeps you hooked', 'Good control of tone', 'Loses grip in places'],
  camera: ['Beautiful frames', 'Great use of light', 'Camera work adds tension', 'Looks ordinary'],
  score: ['Songs stay with you', 'The score lifts the scenes', 'Music fits the mood', 'Score is too loud in places'],
  technical: ['Crisp editing', 'Sound design stands out', 'Good production design', 'Convincing VFX', 'VFX could be better'],
  strengths: ['Story', 'Performances', 'Music', 'Visuals', 'Climax', 'Humour'],
  weaknesses: ['Slow in places', 'A little long', 'Predictable', 'Second half dips', 'Weak ending'],
};
const isReviewPart = (k: InfoKind): k is ReviewPart => k in REVIEW_IDEAS;
export const offeredFor = (r: PostItem): InfoKind[] => {
  const list = (r.cinema ? CINEMA_OFFERED : OFFERED_BY_STAGE)[slideStage(r)];
  // opinions about a film make sense once it is out
  return slideStage(r) === 'released' ? list.flatMap(k => (k === 'poll' ? [...(Object.keys(REVIEW_IDEAS) as ReviewPart[]), k] : [k])) : list;
};
const recommendedFor = (r: PostItem) => (r.cinema ? CINEMA_RECOMMENDED : RECOMMENDED_BY_STAGE)[slideStage(r)];
/** A kind's name for this title ("Why wait for it" before it's out). */
export const kindLabel = (k: InfoKind, r: PostItem) => (k === 'why' && slideStage(r) === 'upcoming' ? 'Why wait for it' : KIND_LABEL[k]);
/** Kinds a bulk carousel can add after a title (pictures are picked separately). */
export const carouselKindsFor = (r: PostItem) => offeredFor(r).filter(k => k !== 'end');
/** Kinds a bulk carousel can add after any title (pictures are picked separately). */
export const CAROUSEL_KINDS: InfoKind[] = ['hook', 'story', 'highlights', 'why', 'audience', 'feel', 'take', 'verdict', 'where', 'poll', 'text', 'signature'];
const CINEMA_POLL: Record<Stage, string[]> = {
  upcoming: ['🔥 FDFS!', '🎟 This weekend', '📺 Will wait for OTT'],
  released: ['🔥 Loved it', '👍 Worth the ticket', '📺 Should’ve waited for OTT'],
};
const BIGSCREEN_IDEAS = ['🎬 Watch it in theatres', '🔊 Big screen + good sound — a must', '🍿 Theatre for fans, OTT for others', '📺 You can wait for OTT'];
/** Poll answers for one title (a carousel's poll lists its titles instead). */
export const POLL_ONE = ['🔥 Watching it this weekend', '📌 On my watchlist', '😴 Not for me'];
export const MAIN = 'main';
const uid = () => Math.random().toString(36).slice(2, 9);
const key = (domain: string, id: string) => `titleSlides.${domain}.${id}`;

/** Common, unattributed ways people describe a genre — used when no reviews are found. */
const GENRE_LINES: Array<[RegExp, string[]]> = [
  [/thriller|crime|mystery/i, ['Edge-of-the-seat thriller', 'Twists you won’t see coming', 'Tight, gripping screenplay']],
  [/horror/i, ['Genuinely chilling', 'Atmosphere that stays with you', 'Watch it with the lights off']],
  [/action|adventure|war/i, ['Mass moments that land', 'Relentless action', 'Big-screen energy']],
  [/romance/i, ['Heartwarming love story', 'Chemistry that works', 'Music you’ll replay']],
  [/comedy/i, ['Laugh-out-loud fun', 'Light, breezy watch', 'Perfect with friends']],
  [/drama/i, ['Intense, emotional drama', 'Linear story — never boring', 'Performances that hit hard']],
  [/family|animation/i, ['Feel-good family watch', 'Warm and wholesome', 'Fun for all ages']],
  [/science fiction|sci-fi|fantasy/i, ['Mind-bending ideas', 'Stunning visuals', 'A world you get lost in']],
  [/documentary|history/i, ['Eye-opening true story', 'Powerful and honest', 'Stays with you']],
];
/** In the title's own genre order (Drama, Crime → drama lines first). */
const genreLines = (genres?: string | null) => {
  const out: string[] = [];
  for (const g of (genres || '').split(',').map(x => x.trim()).filter(Boolean)) {
    for (const [re, lines] of GENRE_LINES) if (re.test(g)) for (const l of lines) if (!out.includes(l)) out.push(l);
  }
  return out;
};

function sentences(text: string | null | undefined, n = 380) {
  const t = (text || '').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > 120 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

/** Plain facts we already have — offered as chips (you choose). */
function factsOf(r: PostItem): string[] {
  const w = r.world;
  const out: string[] = [];
  if (w?.people) out.push(`${w.kind === 'tv' ? 'Created by' : 'Directed by'} ${w.people.split(',').slice(0, 2).join(', ')}`);
  const g = w ? genreList(w, 3) : (r.genres || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 3);
  if (g.length) out.push(g.join(' • '));
  if (w) { const l = lengthLabel(w); if (l) out.push(l); }
  if (r.language) out.push(`${languageLabel(r.language) || r.language}${w?.year ? ` • ${w.year}` : r.releaseDate ? ` • ${r.releaseDate.slice(0, 4)}` : ''}`);
  return out;
}

/** A Highlights slide you haven't filled in yet — shown as a reminder in the preview, left out of the post. */
export const isEmptyInfo = (s: InfoSlide) =>
  ((isReviewPart(s.kind) || s.kind === 'highlights' || s.kind === 'ratings' || s.kind === 'similar' || s.kind === 'details' || s.kind === 'lookfor' || s.kind === 'takeaway' || s.kind === 'glance') && !s.bullets.some(b => b.trim()) && !s.body.trim())
  || ((s.kind === 'verdict' || s.kind === 'family' || s.kind === 'bigscreen') && !s.body.trim());
/** What an empty slide asks you for. */
export const EMPTY_ASK: Partial<Record<InfoKind, string>> = {
  highlights: 'Pick your highlights', ratings: 'Add the ratings', similar: 'Add titles like it', verdict: 'Pick your verdict',
  details: 'Add the details', family: 'Add the certificate', bigscreen: 'Pick: theatre or OTT',
};

// ───────────────────────── what people really think (from reviews) ─────────────────────────
export const INSIGHT_KINDS: InfoKind[] = ['strengths', 'lookfor', 'weaknesses', 'why', 'audience', 'takeaway', 'glance', 'feel'];
const INSIGHT_HEADING: Partial<Record<InfoKind, string>> = {
  strengths: 'WHAT PEOPLE LOVED', weaknesses: 'WHAT PEOPLE DIDN’T ACCEPT', lookfor: 'WHAT TO LOOK FOR', why: 'WHY WATCH IT', audience: 'IS IT FOR YOU?', takeaway: 'WHAT STAYS WITH YOU', feel: 'YOU’LL FEEL',
};
const asPoint = (icon: string) => (x: string) => `${icon} ${x.replace(/\.$/, '')}`;
/** every line there is for a kind of slide, best first (the slide starts with a few, the rest are offered) */
export function insightPoints(kind: InfoKind, i: Insight): string[] {
  const plain = (xs: string[]) => xs.map(x => x.replace(/\.$/, ''));
  if (kind === 'strengths' || kind === 'weaknesses' || kind === 'lookfor' || kind === 'why' || kind === 'takeaway') return plain(i[kind]);
  if (kind === 'feel') return i.feel;
  if (kind === 'audience') return [...i.fit.map(asPoint('✅')), ...i.skip.map(asPoint('⛔'))];
  if (kind === 'glance') return [...i.strengths.map(asPoint('❤️')), ...i.weaknesses.map(asPoint('👎')), ...i.lookfor.map(asPoint('👀')), ...i.takeaway.map(asPoint('💭'))];
  if (kind === 'highlights') return plain([...i.strengths, ...i.lookfor]);
  const about: Partial<Record<InfoKind, RegExp>> = {
    cast: /\b(?:perform|acting|actor|actress|cast|chemistry|role|plays|as the)/i, direction: /\b(?:direct|staging|staged|pace|pacing|tone|build)/i, camera: /\b(?:camera|frame|shot|light|visual|look of|colou?r)/i,
    score: /\b(?:music|score|song|sound|theme tune)/i, technical: /\b(?:edit|sound|effects|vfx|cgi|design|sets?\b|costume)/i,
  };
  return about[kind] ? plain([...i.strengths, ...i.weaknesses, ...i.lookfor].filter(x => about[kind]!.test(x))) : [];
}
/** a slide filled from the reviews; null when they say nothing for it */
export function insightSlide(kind: InfoKind, i: Insight, image?: string): InfoSlide | null {
  const all = insightPoints(kind, i);
  const of = (xs: string[], icon: string, n: number) => xs.slice(0, n).map(asPoint(icon));
  const bullets = kind === 'glance' ? [...of(i.strengths, '❤️', 2), ...of(i.weaknesses, '👎', 1), ...of(i.takeaway.length ? i.takeaway : i.lookfor, i.takeaway.length ? '💭' : '👀', 1)]
    : kind === 'audience' ? [...of(i.fit, '✅', 3), ...of(i.skip, '⛔', 2)] : all.slice(0, kind === 'takeaway' ? 2 : kind === 'feel' ? 3 : 4);
  if (!bullets.length || (kind === 'glance' && !i.strengths.length)) return null;
  const heading = kind === 'glance' ? (i.tag && i.tag.length <= 40 ? i.tag : 'In short').toUpperCase() : INSIGHT_HEADING[kind] || KIND_LABEL[kind].toUpperCase();
  const look: Partial<SlideStyle> = kind === 'takeaway' ? { bodySize: 125, bullet: 'none' } : kind === 'feel' ? { align: 'center', bullet: 'none', bodySize: 130 }
    : kind === 'glance' || kind === 'audience' ? { bullet: 'none' } : { bullet: kind === 'strengths' || kind === 'why' ? '✓' : '▸' };
  return { id: uid(), kind, on: true, heading, body: '', bullets, style: { valign: 'middle', ...(image ? { bg: 'clear' as const } : {}), ...look }, ...(image ? { image } : {}) };
}
/** wide scenes of the title, all different: one behind each slide */
export async function scenesOf(load?: (q?: string) => Promise<ImageResults>): Promise<string[]> {
  const r = await load?.().catch(() => null);
  return r ? [...new Set([...r.tmdb.filter(x => x.kind === 'backdrop'), ...r.official].map(x => x.url))] : [];
}

/** A slide that is just a picture of the title (still / poster / your own upload) — text on it is optional. */
export function newPhotoSlide(url: string, label = ''): InfoSlide {
  return { id: uid(), kind: 'photo', on: true, heading: '', body: '', bullets: [], image: url, imageLabel: label, style: { header: false, valign: 'bottom', bodySize: 90 } };
}
export function newInfoSlide(kind: InfoKind, r: PostItem, extra: TitleExtra | null, review: string): InfoSlide {
  return defaults(kind, r, extra, review);
}
function defaults(kind: InfoKind, r: PostItem, extra: TitleExtra | null, review: string): InfoSlide {
  const base: InfoSlide = { id: uid(), kind, on: true, heading: KIND_LABEL[kind].toUpperCase(), body: '', bullets: [] };
  const w = r.world;
  const stage = slideStage(r);
  const copy = STAGE_COPY[stage];
  if (kind === 'date') {
    const cinema = !!r.cinema;
    const when = r.releaseDate ? fmtDate(r.releaseDate, { weekday: 'long', day: 'numeric', month: 'long' }) : r.liveStatus === 'LIVE' ? 'Now streaming' : 'Date to be announced';
    const where = cinema ? '🎬 In cinemas' : r.platform ? `📺 ${r.platform}` : '';
    const bullets = stage === 'upcoming'
      ? [where, countdown(r.releaseDate) ? `⏳ ${countdown(r.releaseDate)}` : '', '🔔 Save this post as a reminder']
      : [where, sinceLine(r.releaseDate, undefined, cinema ? 'In cinemas since' : 'Streaming since')];
    return {
      ...base, heading: stage === 'upcoming' ? (cinema ? 'IN CINEMAS FROM' : 'STREAMING FROM') : cinema ? 'IN CINEMAS NOW' : 'NOW STREAMING',
      body: stage === 'upcoming' ? when : '', bullets: bullets.filter(Boolean),
      style: { valign: 'middle', align: 'center', bullet: 'none', bodySize: 120 },
    };
  }
  if (kind === 'ratings') {
    const k = knownRatings(r, extra);
    const chips = (['imdb', 'rt', 'metacritic', 'letterboxd', 'rtAudience', 'tmdb', 'my'] as const).map(x => k[x]?.chip).filter(Boolean) as string[];
    return { ...base, heading: 'RATINGS', bullets: [...chips, ...(extra?.criticChips || [])].slice(0, 5), style: { valign: 'middle', bullet: '•' } };
  }
  if (kind === 'similar') return { ...base, heading: 'IF YOU LIKED IT, TRY', bullets: [], style: { valign: 'middle' } };
  const c = r.cinema;
  if (kind === 'details') {
    const rt = c?.runtime ? `⏱ ${Math.floor(c.runtime / 60)}h ${String(c.runtime % 60).padStart(2, '0')}m` : '';
    const langs = c ? cinemaLanguages(c) : [];
    return { ...base, heading: 'GOOD TO KNOW', bullets: [c?.certificate ? `🎫 Certificate: ${c.certificate}` : '', rt, langs.length ? `🗣 ${langs.join(' • ')}` : '', c?.production ? `🎬 ${c.production.split(',').slice(0, 2).join(', ')}` : '', r.genres ? `🎭 ${r.genres.split(',').slice(0, 3).map(x => x.trim()).join(' • ')}` : ''].filter(Boolean), style: { valign: 'middle', bullet: 'none' } };
  }
  // straight from the censor certificate — no certificate, no claim
  if (kind === 'family') {
    const cert = (c?.certificate || '').toUpperCase().replace(/\s+/g, '');
    const body = !cert ? '' : cert === 'U' ? `✅ Yes — rated U\nfor all ages` : cert.startsWith('U/A') || cert.startsWith('UA') ? `👨‍👩‍👧 With parental guidance\nrated ${c!.certificate}` : cert === 'A' ? '🔞 Adults only — rated A' : `Rated ${c!.certificate}`;
    return { ...base, heading: 'FAMILY FRIENDLY?', body, style: { valign: 'middle', align: 'center', bodySize: 120 } };
  }
  if (kind === 'bigscreen') return { ...base, heading: 'THEATRE OR OTT?', body: '', style: { valign: 'middle', align: 'center', bodySize: 130 } };
  if (kind === 'story') return { ...base, heading: 'THE STORY', body: sentences(w?.overview || r.overview || extra?.omdbPlot) };
  // you pick the highlights yourself — the slide starts empty; reviewers' lines and genre lines are offered as ideas
  if (kind === 'highlights') return { ...base, bullets: [], auto: true };
  if (kind === 'take') return { ...base, heading: 'MY TAKE', body: review || extra?.oneLiner || '' };
  if (kind === 'where') {
    const where = w ? streamingIn(w).join(' • ') : r.cinema ? `In cinemas${r.releaseDate ? ` from ${fmtDate(r.releaseDate, { day: 'numeric', month: 'long' })}` : ''}` : [r.platform, r.releaseDate ? fmtDate(r.releaseDate, { weekday: 'short', day: 'numeric', month: 'long' }) : ''].filter(Boolean).join(' • ');
    return { ...base, body: where || 'Add where to watch', style: { valign: 'middle' } };
  }
  if (kind === 'end') return { ...base, heading: '', body: 'Save it for your watchlist!' };
  const film = reelFilmOf({ ...r, originalYear: r.originalYear ?? w?.year ?? null, overview: w?.overview || r.overview, genres: w?.genres || r.genres }, displayTitle(r));
  const story = appStory(film);
  if (kind === 'hook') {
    const h = hookIdeas([film])[0];
    return { ...base, heading: (h?.text || 'Have you watched this one?').toUpperCase(), body: 'Swipe to find out →', style: { header: false, valign: 'middle', align: 'center', headSize: 130 } };
  }
  if (kind === 'why') return { ...base, heading: copy.whyHeading, body: story.why, style: { valign: 'middle' } };
  if (kind === 'audience') return { ...base, heading: 'PERFECT FOR', body: story.audience, style: { valign: 'middle' } };
  if (kind === 'feel') return { ...base, heading: 'YOU’LL FEEL', bullets: story.feel, style: { valign: 'middle', align: 'center', bullet: 'none', bodySize: 130 } };
  // your verdict comes from your own rating — none yet → the slide waits for you to pick one (never made up)
  if (kind === 'verdict') return c
    ? { ...base, heading: 'WORTH THE TICKET?', body: ticketVerdict(r.myRating), style: { valign: 'middle', align: 'center', stars: true } }
    : { ...base, heading: stage === 'released' ? 'WATCH OR SKIP?' : 'VERDICT', body: verdictOf(r.myRating), style: { valign: 'middle', align: 'center', stars: true } };
  if (kind === 'poll' && c) return stage === 'upcoming'
    ? { ...base, heading: 'FIRST DAY FIRST SHOW?', body: 'Comment your answer 👇', bullets: CINEMA_POLL.upcoming, style: { valign: 'middle', align: 'center' } }
    : { ...base, heading: 'WATCHED IT?', body: 'Comment your verdict 👇', bullets: CINEMA_POLL.released, style: { valign: 'middle', align: 'center' } };
  if (kind === 'poll') return { ...base, heading: w ? 'YOUR PICK?' : copy.pollHeading, body: w ? 'Comment your answer 👇' : copy.pollBody, bullets: w ? POLL_ONE : copy.pollAnswers, style: { valign: 'middle', align: 'center' } };
  if (kind === 'signature') return { ...base, heading: '', body: '' };
  if (isReviewPart(kind)) return { ...base, style: { valign: 'middle', bodySize: 115, bullet: kind === 'strengths' ? '✓' : '•' } };
  return { ...base, heading: 'YOUR HEADING', body: '' };
}

function load(domain: string, id: string): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(key(domain, id)) || 'null');
    return v && Array.isArray(v.order) && Array.isArray(v.slides) ? v : null;
  } catch {
    return null;
  }
}

/** This title's extra slides (saved in this browser per title). Shared by the editor's slide list and its preview. */
export function useTitleSlides(domainKind: string, id: string) {
  const [state, setState] = useState<Saved>(() => load(domainKind, id) || { order: [MAIN], slides: [], swipeHint: true, pages: false });
  useEffect(() => { try { localStorage.setItem(key(domainKind, id), JSON.stringify(state)); } catch {} }, [state, domainKind, id]);
  const active = state.order.filter(x => x === MAIN || state.slides.find(s => s.id === x)?.on);
  const move = (from: number, to: number) => setState(s => {
    const shown = s.order.filter(x => x === MAIN || s.slides.find(v => v.id === x)?.on);
    if (to < 0 || to >= shown.length) return s;
    const ids = [...shown];
    const [m] = ids.splice(from, 1);
    ids.splice(to, 0, m);
    let k = 0;
    return { ...s, order: s.order.map(x => (shown.includes(x) ? ids[k++] : x)) };
  });
  return { state, setState, active, move };
}

/** Draw one extra slide (full size, 1080×1350). */
export function TitleSlideNode({ slide, release, rating, image, theme, brand, page = '' }: {
  slide: InfoSlide; release: PostItem; extra?: TitleExtra | null; rating: number | null; image: string | null; theme: PostTheme; brand: SlideBrand; page?: string;
}) {
  if (slide.kind === 'signature') return <SignatureSlide accent={theme.accent} handle={brand.handle} />;
  return slide.kind === 'end'
    ? <OutroSlide brand={brand} line={slide.body || 'Save it for your watchlist!'} theme={theme}
        design={resolveOutro(slide.design || 'auto', release.id)} backdrop={resolveBackdrop(slide.backdrop || 'auto', release.id, 'outro')}
        sub={!slide.sub || slide.sub === 'auto' ? outroSubFor(release.id) : slide.sub === 'none' ? '' : slide.sub} />
    : <InfoSlideView slide={slide} release={release} rating={rating} image={image} theme={theme} brand={brand} page={page} />;
}

/** Your saved signature card (the same one Reels use), as a carousel slide. */
function SignatureSlide({ accent, handle }: { accent: string; handle: string }) {
  const [sig] = useSignature();
  return <SignatureCard sig={sig} handle={handle} accent={accent} />;
}

export interface TitleSlidesApi {
  render: (renderMain: () => Promise<Blob>, reel?: boolean) => Promise<Blob[]>;
  count: number;
  swipeHint: boolean;
}

/**
 * Optional extra slides about ONE title. First time: Story · Highlights · My take (as few as possible). Every slide can be
 * shown/hidden, edited, restyled (sizes, position, alignment, background), moved or deleted; more can be added.
 */
export function TitleSlides({ domainKind, release, extra, rating, review, image, theme, brand, apiRef, state, setState, loadImages }: {
  /** pictures of this title (TMDB / official trailers / web) — to add as slides */
  loadImages?: (q?: string) => Promise<ImageResults>;
  domainKind: 'ott' | 'cinema' | 'world';
  state: TitleSlidesState;
  setState: React.Dispatch<React.SetStateAction<TitleSlidesState>>;
  release: PostItem;
  extra: TitleExtra | null;
  rating: number | null;
  review: string;
  image: string | null;
  theme: PostTheme;
  brand: SlideBrand;
  apiRef: React.MutableRefObject<TitleSlidesApi | null>;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  // a released title brings its slides by itself: what people loved, didn't accept, what to look for, why, for whom, the takeaway
  const [auto, setAuto] = useStored<boolean>('titleSlides.fromReviews', true);
  const released = slideStage(release) === 'released';
  const [wanted, setWanted] = useState(false);
  const fillNow = released && ((auto && !state.filled && state.slides.length === 0) || wanted);
  const { insight, message, busy, ask } = useInsight(release, fillNow || (released && state.slides.some(s => INSIGHT_KINDS.includes(s.kind))));
  const scenes = useRef<string[] | null>(null);
  const loadScenes = async () => (scenes.current ||= await scenesOf(loadImages));
  useEffect(() => {
    if (!fillNow || !insight) return;
    let alive = true;
    void loadScenes().then(pics => {
      if (!alive) return;
      const story = defaults('story', release, extra, review);
      const made = [...(story.body ? [story] : []), ...(['strengths', 'lookfor', 'weaknesses', 'why', 'audience', 'takeaway'] as InfoKind[]).map(k => insightSlide(k, insight)).filter((x): x is InfoSlide => !!x)]
        .map((s, n) => (pics.length ? { ...s, image: pics[n % pics.length], style: { ...s.style, bg: 'clear' as const } } : s));
      setWanted(false);
      setState(s => {
        // pressed by hand: only the kinds that are not there yet
        const fresh = made.filter(m => !s.slides.some(x => x.kind === m.kind));
        return { ...s, filled: true, slides: [...s.slides, ...fresh], order: [...s.order, ...fresh.map(m => m.id)] };
      });
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the reviews have been read
  }, [fillNow, insight]);
  const [picking, setPicking] = useState(false);
  const [reel, setReel] = useState(false);
  const [reviewLines, setReviewLines] = useState<string[] | null>(null);
  const refs = useRef<Record<string, HTMLDivElement | null>>({});

  const active = state.order.filter(id => id === MAIN || state.slides.find(s => s.id === id)?.on);
  // an unfilled Highlights slide isn't posted, so it isn't counted
  const extraCount = active.filter(id => { const sl = state.slides.find(x => x.id === id); return !sl || !isEmptyInfo(sl); }).length - 1;
  const update = (id: string, patch: Partial<InfoSlide>) => setState(s => ({ ...s, slides: s.slides.map(x => (x.id === id ? { ...x, ...patch, auto: patch.auto ?? (patch.bullets ? false : x.auto) } : x)) }));
  const restyle = (id: string, patch: Partial<SlideStyle>) => setState(s => ({ ...s, slides: s.slides.map(x => (x.id === id ? { ...x, style: { ...x.style, ...patch } } : x)) }));

  /** What reviewers commonly say (from the critics search) → the Highlights slide, without names. */
  const findHighlights = async () => {
    try {
      const r = await extrasApi.critics(domainKind, release.id);
      const lines = (r.highlights || []).map(h => h.text);
      setReviewLines(lines);
    } catch {
      setReviewLines([]);
    }
  };

  const add = (kinds: InfoKind[]) => {
    const pics = scenes.current || [];
    const made = kinds.map((k, n) => (insight && released && INSIGHT_KINDS.includes(k) && insightSlide(k, insight, pics.length ? pics[(state.slides.length + n) % pics.length] : undefined)) || defaults(k, release, extra, review));
    setState(s => ({ ...s, slides: [...s.slides, ...made], order: [...s.order, ...made.map(m => m.id)] }));
    if (kinds.includes('highlights') && reviewLines == null) void findHighlights();
  };
  const addPhotos = (picks: Array<{ url: string; label: string }>) => {
    const made = picks.map(p => newPhotoSlide(p.url, p.label));
    setState(s => ({ ...s, slides: [...s.slides, ...made], order: [...s.order, ...made.map(m => m.id)] }));
  };
  const photoPicker = picking && loadImages && (
    <PhotoPicker title={displayTitle(release)} load={loadImages} onSlides={state.slides.filter(x => x.kind === 'photo').map(x => x.image || '')}
      slotsLeft={Math.max(0, 10 - active.length)} onAdd={addPhotos} onClose={() => setPicking(false)} />
  );
  const copySlide = (id: string) => {
    const fresh = uid();
    setState(s => {
      const one = s.slides.find(x => x.id === id);
      return one ? { ...s, slides: [...s.slides, { ...one, id: fresh, bullets: [...one.bullets], style: { ...one.style } }], order: s.order.flatMap(x => (x === id ? [x, fresh] : [x])) } : s;
    });
  };
  const remove = (id: string) => setState(s => ({ ...s, slides: s.slides.filter(x => x.id !== id), order: s.order.filter(x => x !== id) }));
  const move = (id: string, d: -1 | 1) => setState(s => {
    const o = [...s.order];
    const i = o.indexOf(id);
    const j = i + d;
    if (i < 0 || j < 0 || j >= o.length) return s;
    [o[i], o[j]] = [o[j], o[i]];
    return { ...s, order: o };
  });

  useEffect(() => {
    apiRef.current = {
      count: extraCount,
      swipeHint: state.swipeHint,
      render: async (renderMain, asReel = false) => {
        if (asReel) {
          setReel(true);
          await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 200))));
        }
        try {
          const opts = { width: SLIDE_W, height: SLIDE_H, pixelRatio: 1, includeQueryParams: true, quality: 0.95 };
          const out: Blob[] = [];
          for (const id of active) {
            if (id === MAIN) { out.push(await renderMain()); continue; }
            const node = refs.current[id];
            const sl = state.slides.find(x => x.id === id);
            if (!node || (sl && isEmptyInfo(sl))) continue;
            const o = { ...opts, height: heightOf(node) };
            await toJpeg(node, o).catch(() => null);
            out.push(await (await fetch(await toJpeg(node, o))).blob());
          }
          return out;
        } finally {
          if (asReel) setReel(false);
        }
      },
    };
  });

  const pageOf = (id: string) => (state.pages && !reel ? `${active.indexOf(id) + 1}/${active.length}` : '');
  const S = 0.13;

  const fromReviews = released && (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-900/60 bg-emerald-950/20 p-2 text-xs text-slate-300">
      <button disabled={busy} onClick={() => setWanted(true)} className="flex items-center gap-1.5 rounded-md bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 px-3 py-1.5 font-semibold text-white">
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />} {busy ? 'Reading critics and viewers… (up to a minute)' : 'Add what people think'}
      </button>
      {insight && !busy && <button onClick={() => void ask(true)} className="rounded-md bg-slate-800 hover:bg-slate-700 px-2 py-1.5 text-slate-200" title="Reads the reviews again; new points show up as ideas when you click a slide">Find more points</button>}
      {insight && !busy && <span className="text-slate-500" title="Only shown here, never on the slides">{insight.critics} critics and {insight.viewers} viewers read</span>}
      {message && !busy && <span className="text-amber-300">{message}</span>}
      <label className="ml-auto flex items-center gap-1.5 text-slate-400"><input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} /> Add them by itself for every title</label>
    </div>
  );

  return (
    <div className="space-y-3">
      {fromReviews}
      {state.slides.length === 0 ? (
        <div className="space-y-2 rounded-lg border border-dashed border-slate-700 p-3 text-xs text-slate-400">
          <p>{slideStage(release) === 'upcoming'
            ? <>This title isn’t out yet, so the slides get people ready: <b>when &amp; where</b> (with a countdown), <b>the story</b>, <b>why wait for it</b> and a <b>“will you watch it?”</b> poll.</>
            : <>This title is out, so the slides help people decide: <b>watch or skip</b> (from your rating), <b>ratings</b>, <b>highlights</b> (you pick — reviewers’ lines are offered) and a <b>“watched it?”</b> poll.</>}
            {' '}Everything is optional — edit, restyle, move, hide or delete any slide, or add more.</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => add(recommendedFor(release))} className="flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 font-semibold text-white"><Sparkles className="w-3.5 h-3.5" /> Add {recommendedFor(release).map(k => kindLabel(k, release)).join(' · ')}</button>
            {loadImages && <button onClick={() => setPicking(true)} className="flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 px-3 py-1.5 font-semibold text-slate-200"><ImagePlus className="w-3.5 h-3.5" /> Add pictures as slides</button>}
          </div>
          {photoPicker}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={state.swipeHint} onChange={e => setState(s => ({ ...s, swipeHint: e.target.checked }))} /> “Swipe to know more →” on the title picture</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={state.pages} onChange={e => setState(s => ({ ...s, pages: e.target.checked }))} /> Page numbers</label>
            <button onClick={() => { if (window.confirm('Remove all extra slides for this title?')) setState({ order: [MAIN], slides: [], swipeHint: true, pages: false, filled: true }); }} className="ml-auto flex items-center gap-1 text-slate-500 hover:text-red-400"><RotateCcw className="w-3 h-3" /> Remove all</button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-2">
            {state.order.map((id, i) => {
              const s = state.slides.find(x => x.id === id);
              const on = id === MAIN || !!s?.on;
              return (
                <div key={id} className={`shrink-0 space-y-1 ${on ? '' : 'opacity-40'}`} style={{ width: SLIDE_W * S }}>
                  <div className={`relative overflow-hidden rounded-md border ${editing === id ? 'border-indigo-500' : 'border-slate-800'}`} style={{ width: SLIDE_W * S, height: SLIDE_H * S }}>
                    {id === MAIN ? (
                      <div className="flex h-full items-center justify-center bg-slate-800 p-2 text-center text-[10px] text-slate-300">Title picture</div>
                    ) : s && (
                      <button onClick={() => setEditing(e => (e === id ? null : id))} className="block text-left">
                        <div style={{ transform: `scale(${S})`, transformOrigin: 'top left', width: SLIDE_W, height: SLIDE_H }}>
                          <div ref={el => { refs.current[id] = el; }}>
                            <TallCtx.Provider value={reel}><TitleSlideNode slide={s} release={release} rating={rating} image={image} theme={theme} brand={brand} page={pageOf(id)} /></TallCtx.Provider>
                          </div>
                        </div>
                      </button>
                    )}
                    <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[9px] text-white">{i + 1}</span>
                  </div>
                  <div className="flex items-center gap-0.5 text-[10px]">
                    <button onClick={() => move(id, -1)} disabled={i === 0} className="p-0.5 text-slate-400 disabled:opacity-30" title="Move left"><ArrowLeft className="w-3 h-3" /></button>
                    <button onClick={() => move(id, 1)} disabled={i === state.order.length - 1} className="p-0.5 text-slate-400 disabled:opacity-30" title="Move right"><ArrowRight className="w-3 h-3" /></button>
                    {s && <button onClick={() => update(id, { on: !s.on })} className="p-0.5 text-slate-400" title={s.on ? 'Hide this slide' : 'Show this slide'}>{s.on ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}</button>}
                    {s && <button onClick={() => copySlide(id)} className="p-0.5 text-slate-400 hover:text-white" title="Make a copy"><Copy className="w-3 h-3" /></button>}
                    {s && <button onClick={() => { remove(id); if (editing === id) setEditing(null); }} className="ml-auto p-0.5 text-slate-500 hover:text-red-400" title="Delete"><Trash2 className="w-3 h-3" /></button>}
                  </div>
                  <div className="truncate text-[10px] text-slate-500">{id === MAIN ? 'Title picture' : KIND_LABEL[s!.kind]}</div>
                </div>
              );
            })}
          </div>

          {editing && (() => {
            const s = state.slides.find(x => x.id === editing);
            return s ? <InfoSlideEditor key={s.id} slide={s} release={release} extra={extra} rating={rating} domainKind={domainKind} loadImages={loadImages} onUpdate={p => update(s.id, p)} onRestyle={p => restyle(s.id, p)} onClose={() => setEditing(null)} /> : null;
          })()}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-500">Add a slide:</span>
            {offeredFor(release).map(k => <button key={k} onClick={() => add([k])} className="rounded-md bg-slate-800 hover:bg-slate-700 px-2 py-1 text-slate-300">+ {kindLabel(k, release)}</button>)}
            {loadImages && <button onClick={() => setPicking(true)} className="flex items-center gap-1 rounded-md bg-indigo-700/60 hover:bg-indigo-600 px-2 py-1 text-white"><ImagePlus className="w-3 h-3" /> + Pictures</button>}
          </div>
          {photoPicker}
          <p className="text-[11px] text-slate-500">Click a slide to edit its text and look · ◀ ▶ move (the title picture too) · 👁 hide · 🗑 delete. Saved for this title. Instagram allows up to 10 slides.</p>
        </>
      )}
    </div>
  );
}

const FEEL_IDEAS = ['🔥 Goosebumps', '😱 Fear', '😂 Laughter', '❤️ Love', '🥹 Warmth', '💔 Heartbreak', '🤯 Shock', '😰 Tension', '⚡ Adrenaline', '👏 Whistles', '💭 Nostalgia', '🍿 Fun'];
const POLL_IDEAS = [...POLL_ONE, '1️⃣ First half', '2️⃣ Second half', '🔁 Rewatch', '⭐ 5/5'];
/** theatre-vs-OTT answers only make sense for a film in cinemas */
const CINEMA_POLL_IDEAS = ['👍 Theatre', '📺 OTT'];
const VERDICTS = ['Must watch 🔥', 'Worth a watch 👍', 'One-time watch', 'Binge it this weekend 🍿', 'Only if you love the genre', 'Skip it 😴'];

function SignatureEditor() {
  const [sig, set] = useSignature();
  return <SignatureFields sig={sig} set={set} />;
}

/** Edit one info slide: heading, text / points (with reviewer & genre ideas) and its look. Used by single posts and bulk carousels. */
export function InfoSlideEditor({ slide: s, release, list, rating, domainKind, onUpdate, onRestyle, onClose, loadImages, extra }: {
  /** this title's saved extras (ratings…) — offered on the Ratings slide */
  extra?: TitleExtra | null;
  loadImages?: (q?: string) => Promise<ImageResults>;
  /** the carousel's titles (hook / poll ideas speak about the whole list) */
  list?: PostItem[];
  slide: InfoSlide;
  release: PostItem;
  rating: number | null;
  domainKind: 'ott' | 'cinema' | 'world';
  onUpdate: (patch: Partial<InfoSlide>) => void;
  onRestyle: (patch: Partial<SlideStyle>) => void;
  onClose: () => void;
}) {
  const [reviewLines, setReviewLines] = useState<string[] | null>(null);
  const [looking, setLooking] = useState(false);
  const [changing, setChanging] = useState(false);
  const findHighlights = async () => {
    setLooking(true);
    try {
      const r = await extrasApi.critics(domainKind, release.id);
      const lines = (r.highlights || []).map(h => h.text);
      setReviewLines(lines);
    } catch {
      setReviewLines([]);
    } finally {
      setLooking(false);
    }
  };
  // a new Highlights slide looks up what reviewers commonly say (no names) — offered as ideas; you pick
  useEffect(() => {
    if (s.kind !== 'highlights' || !s.auto) return;
    const t = setTimeout(findHighlights, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const update = (_id: string, patch: Partial<InfoSlide>) => onUpdate(patch);
  const restyle = (_id: string, patch: Partial<SlideStyle>) => onRestyle(patch);
  const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs';
  const seg = (on: boolean) => `px-2 py-0.5 rounded ${on ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`;
  const facts = factsOf(release);
  const genreIdeas = genreLines(release.world?.genres || release.genres);
  const st = styleOf(s);
  const fromReviews = slideStage(release) === 'released' && (INSIGHT_KINDS.includes(s.kind) || isReviewPart(s.kind) || s.kind === 'highlights');
  const { insight, busy: readingAll, ask } = useInsight(release, fromReviews);
  const said = insight ? insightPoints(s.kind, insight) : [];
  const hasBullets = s.bullets.length > 0 || ['lookfor', 'takeaway', 'glance'].includes(s.kind) || (fromReviews && s.kind !== 'feel') || isReviewPart(s.kind) || s.kind === 'highlights' || s.kind === 'text' || s.kind === 'feel' || s.kind === 'poll' || s.kind === 'ratings' || s.kind === 'similar' || s.kind === 'date' || s.kind === 'details';
  const hasBody = !isReviewPart(s.kind) && !['lookfor', 'takeaway'].includes(s.kind) && (s.kind !== 'glance' || !!s.body) && s.kind !== 'highlights' && s.kind !== 'feel' && s.kind !== 'ratings' && s.kind !== 'similar' && s.kind !== 'details';
  const stage = slideStage(release);
  const ratingIdeas = Object.values(knownRatings(release, extra)).map(x => x?.chip).filter(Boolean) as string[];
  const film = reelFilmOf({ ...release, originalYear: release.originalYear ?? release.world?.year ?? null, overview: release.world?.overview || release.overview, genres: release.world?.genres || release.genres }, displayTitle(release));
  /** what critics and viewers say about this very film */
  const { lines: critic, busy: reading } = useFilmLines([film], !fromReviews && (s.kind === 'why' || s.kind === 'audience' || s.kind === 'feel'));
  const own = critic[film.title];
  const pool = said.length && s.kind !== 'feel' ? said : s.kind === 'feel' ? [...said, ...(own?.feel || []), ...FEEL_IDEAS] : s.kind === 'poll' ? [...(release.cinema ? [...CINEMA_POLL[stage], ...CINEMA_POLL_IDEAS] : STAGE_COPY[stage].pollAnswers), ...POLL_IDEAS] : s.kind === 'ratings' ? ratingIdeas
    : isReviewPart(s.kind) ? REVIEW_IDEAS[s.kind]
    : s.kind === 'why' || s.kind === 'audience' || s.kind === 'lookfor' || s.kind === 'takeaway' || s.kind === 'glance' || s.kind === 'similar' || s.kind === 'date' || s.kind === 'details' ? [] : [...(reviewLines || []), ...genreIdeas, ...facts];
  const ideas = pool.filter((f, k, a) => a.indexOf(f) === k && !s.bullets.includes(f));
  const films = list && list.length > 1 ? list.map(x => reelFilmOf(x, displayTitle(x))) : [film];
  const lineIdeas: string[] = s.kind === 'hook' ? [...(s.mystery && films.length === 1 ? mysteryHooks(films) : hookIdeas(films)).map(h => h.text)]
    : s.kind === 'bigscreen' ? BIGSCREEN_IDEAS
    : s.kind === 'verdict' ? (release.cinema ? [ticketVerdict(rating ?? release.myRating), ...TICKET_VERDICTS] : [verdictOf(rating ?? release.myRating), ...VERDICT_CHOICES, ...VERDICTS]).filter((x, i, a) => x && a.indexOf(x) === i)
      : fromReviews && said.length ? []
      : s.kind === 'why' ? [...(own?.why || []), appStory(film).why]
        : s.kind === 'audience' ? [...(own?.audience || []), appStory(film).audience]
          : s.kind === 'poll' ? [STAGE_COPY[stage].pollBody, 'Comment your answer 👇', 'Comment the number 👇', 'Tell me in the comments 💬'].filter((x, i, a) => a.indexOf(x) === i) : [];
  const lineTarget: 'heading' | 'body' = s.kind === 'hook' ? 'heading' : 'body';
  return (
              <div className="space-y-2.5 rounded-lg border border-indigo-900/60 bg-indigo-950/20 p-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-200">{KIND_LABEL[s.kind]}</span>
                  <button onClick={onClose} className="ml-auto p-0.5 text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
                </div>
                {s.kind === 'photo' && (
                  <div className="flex items-center gap-2">
                    {s.image && <img src={proxied(s.image) || ''} alt="" className="h-14 w-11 rounded object-cover" />}
                    <span className="min-w-0 flex-1 truncate text-[11px] text-slate-400">{s.imageLabel || 'Picture'} · text on it is optional</span>
                    {loadImages && <button onClick={() => setChanging(true)} className="rounded-md bg-slate-800 hover:bg-slate-700 px-2 py-1 text-slate-200">Change picture</button>}
                    {changing && loadImages && <PhotoPicker title={displayTitle(release)} load={loadImages} multi={false} onAdd={p => onUpdate({ image: p[0].url, imageLabel: p[0].label })} onClose={() => setChanging(false)} />}
                  </div>
                )}
                {s.kind !== 'photo' && s.image && (
                  <div className="flex items-center gap-2">
                    <img src={proxied(s.image) || ''} alt="" className="h-11 w-16 rounded object-cover" />
                    <span className="flex-1 text-[11px] text-slate-400">The scene behind the text</span>
                    {loadImages && <button onClick={() => setChanging(true)} className="rounded-md bg-slate-800 hover:bg-slate-700 px-2 py-1 text-slate-200">Change picture</button>}
                    <button onClick={() => onUpdate({ image: undefined })} className="rounded-md bg-slate-800 hover:bg-slate-700 px-2 py-1 text-slate-300">Use the title’s picture</button>
                    {changing && loadImages && <PhotoPicker title={displayTitle(release)} load={loadImages} multi={false} onAdd={p => onUpdate({ image: p[0].url })} onClose={() => setChanging(false)} />}
                  </div>
                )}
                {s.kind === 'end' && (
                  <div className="grid grid-cols-3 gap-1">
                    <select value={s.design || 'auto'} onChange={e => update(s.id, { design: e.target.value })} className={sel} title="End slide design">
                      <option value="auto">✨ Design: auto</option>{OUTRO_DESIGNS.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                    <select value={s.backdrop || 'auto'} onChange={e => update(s.id, { backdrop: e.target.value })} className={sel} title="Background pattern">
                      <option value="auto">Pattern: auto</option>{BACKDROPS.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                    <select value={s.sub || 'auto'} onChange={e => update(s.id, { sub: e.target.value })} className={sel} title="Second line (some designs)">
                      <option value="auto">2nd line: auto</option><option value="none">2nd line: none</option>{OUTRO_SUBS.map(x => <option key={x} value={x}>{x}</option>)}
                    </select>
                  </div>
                )}
                {s.kind === 'signature' && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-slate-400">Your signature card — the same one your Reels use. Changes here apply everywhere.</p>
                    <SignatureEditor />
                  </div>
                )}
                {s.kind === 'hook' && (
                  <label className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" checked={!!s.mystery} onChange={e => { onUpdate({ mystery: e.target.checked }); onRestyle({ header: !e.target.checked && styleOf(s).header }); }} /> Mystery — hide the title &amp; poster (“Guess the film”), reveal on the next slide</label>
                )}
                {lineIdeas.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    <span className="text-slate-500">{lineTarget === 'heading' ? 'Hook ideas:' : reading ? 'Reading what critics say…' : 'Ideas:'}</span>
                    {lineIdeas.slice(0, 10).map(l => <button key={l} onClick={() => onUpdate(lineTarget === 'heading' ? { heading: s.kind === 'hook' ? l.toUpperCase() : l } : { body: l })} className="rounded-full bg-slate-800 hover:bg-slate-700 px-2 py-0.5 text-slate-300">{l}</button>)}
                  </div>
                )}
                {s.kind !== 'end' && s.kind !== 'signature' && <input value={s.heading} onChange={e => update(s.id, { heading: e.target.value })} maxLength={40} className={`${sel} w-full`} placeholder="Heading (leave empty to hide)" />}
                {hasBody && s.kind !== 'signature' && (
                  <textarea value={s.body} onChange={e => update(s.id, { body: e.target.value })} rows={s.kind === 'story' || s.kind === 'take' || s.kind === 'text' ? 5 : s.kind === 'photo' ? 3 : 2} maxLength={700}
                    className="w-full rounded-md bg-slate-950 border border-slate-700 p-2" placeholder={s.kind === 'take' ? 'Your own view of the film — in your words (or Tamil / Tanglish)' : s.kind === 'end' ? 'Line on the follow slide' : s.kind === 'photo' ? 'Optional text on the picture (a dialogue, a fact, “Interval block 🔥” …)' : 'Text'} />
                )}
                {s.kind === 'take' && <p className="flex items-center gap-1 text-[11px] text-fuchsia-300"><Mic className="w-3 h-3" /> Want to say it instead? Use <b>Make Reel → Add your voice &amp; face</b> — your voice plays over these slides.</p>}
                {hasBullets && (
                  <div className="space-y-1">
                    {s.bullets.map((b, k) => (
                      <div key={k} className="flex items-center gap-1.5">
                        <span className="text-slate-500">•</span>
                        <input value={b} onChange={e => update(s.id, { bullets: s.bullets.map((x, n) => (n === k ? e.target.value : x)) })} maxLength={140} className={`${sel} flex-1`} />
                        <button onClick={() => update(s.id, { bullets: s.bullets.filter((_, n) => n !== k) })} className="p-0.5 text-slate-500 hover:text-red-400"><X className="w-3 h-3" /></button>
                      </div>
                    ))}
                    {isEmptyInfo(s) && <p className="text-[11px] text-amber-300">{EMPTY_ASK[s.kind] || 'Add your points'}: {s.kind === 'similar' ? 'type the titles, one per point' : 'tap an idea below or write your own'}. Until you add one, this slide is left out of the post.</p>}
                    {s.bullets.length < 6 && <button onClick={() => update(s.id, { bullets: [...s.bullets, ''] })} className="flex items-center gap-1 text-indigo-300 hover:text-white"><Plus className="w-3 h-3" /> Add a point</button>}
                    {s.kind === 'highlights' && !said.length && (
                      <div className="flex items-center gap-2 text-[11px] text-slate-400">
                        {looking ? <span className="flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Reading what reviewers say…</span>
                          : reviewLines == null ? <button onClick={findHighlights} className="text-sky-300 hover:text-white">Find what reviewers say</button>
                            : <span>{reviewLines.length ? `${reviewLines.length} lines reviewers commonly use (no names) — tap one below to add it` : 'No reviews found — genre lines below, or write your own.'}</span>}
                      </div>
                    )}
                    {fromReviews && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        {readingAll ? <span className="flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Reading critics and viewers…</span>
                          : <button onClick={() => void ask(true)} className="text-sky-300 hover:text-white">Find more points in the reviews</button>}
                      </div>
                    )}
                    {ideas.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        <span className="text-slate-500">Ideas:</span>
                        {ideas.slice(0, 14).map(f => (
                          <button key={f} disabled={s.bullets.length >= 6} onClick={() => update(s.id, { bullets: [...s.bullets, f] })} className="rounded-full bg-slate-800 hover:bg-slate-700 disabled:opacity-30 px-2 py-0.5 text-slate-300">{f}</button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {s.kind !== 'end' && s.kind !== 'signature' && (
                  <div className="space-y-1.5 rounded-md border border-slate-800 bg-slate-950/50 p-2">
                    <div className="font-semibold text-slate-400">Look of this slide</div>
                    <label className="grid grid-cols-[84px_1fr_40px] items-center gap-2">Heading size<input type="range" min={50} max={160} step={5} value={st.headSize} onChange={e => restyle(s.id, { headSize: +e.target.value })} /><span className="text-right">{st.headSize}%</span></label>
                    <label className="grid grid-cols-[84px_1fr_40px] items-center gap-2">Text size<input type="range" min={50} max={170} step={5} value={st.bodySize} onChange={e => restyle(s.id, { bodySize: +e.target.value })} /><span className="text-right">{st.bodySize}%</span></label>
                    <label className="grid grid-cols-[84px_1fr_40px] items-center gap-2">Move up/down<input type="range" min={-300} max={300} step={10} value={st.y} onChange={e => restyle(s.id, { y: +e.target.value })} /><span className="text-right">{st.y}</span></label>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="w-[84px]">Position</span>
                      {(['top', 'middle', 'bottom'] as const).map(v => <button key={v} onClick={() => restyle(s.id, { valign: v })} className={seg(st.valign === v)}>{v}</button>)}
                      <span className="ml-2">Align</span>
                      {(['left', 'center'] as const).map(v => <button key={v} onClick={() => restyle(s.id, { align: v })} className={seg(st.align === v)}>{v}</button>)}
                    </div>
                    {s.kind === 'photo' ? (
                      <>
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="w-[84px]">Picture</span>
                          {([['fill', 'Fill the slide'], ['fit', 'Whole picture']] as const).map(([v, l]) => <button key={v} onClick={() => restyle(s.id, { fit: v })} className={seg(st.fit === v)}>{l}</button>)}
                        </div>
                        <label className="grid grid-cols-[84px_1fr_40px] items-center gap-2">Darken<input type="range" min={0} max={80} step={5} value={st.shade} onChange={e => restyle(s.id, { shade: +e.target.value })} /><span className="text-right">{st.shade}%</span></label>
                      </>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="w-[84px]">Background</span>
                        {([['blur', 'Blurred picture'], ['clear', 'Clear picture'], ['plain', 'Plain theme']] as const).map(([v, l]) => <button key={v} onClick={() => restyle(s.id, { bg: v })} className={seg(st.bg === v)}>{l}</button>)}
                      </div>
                    )}
                    {hasBullets && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="w-[84px]">Bullets</span>
                        {(['▸', '✓', '•', 'none'] as const).map(v => <button key={v} onClick={() => restyle(s.id, { bullet: v })} className={seg(st.bullet === v)}>{v}</button>)}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-3">
                      <label className="flex items-center gap-1.5"><input type="checkbox" checked={st.header} onChange={e => restyle(s.id, { header: e.target.checked })} /> Title &amp; poster at the top</label>
                      {(s.kind === 'take' || s.kind === 'review' || s.kind === 'verdict') && <label className="flex items-center gap-1.5"><input type="checkbox" checked={st.stars} onChange={e => restyle(s.id, { stars: e.target.checked })} /> My stars{rating == null ? ' (rate it in section 4)' : ''}</label>}
                      <button onClick={() => update(s.id, { style: {} })} className="ml-auto text-slate-500 hover:text-white">Reset look</button>
                    </div>
                  </div>
                )}
              </div>
  );
}

/** light words on a dark theme (a dark shadow would smear dark words) */
const isDarkBg = (t: PostTheme) => { const h = /^#([0-9a-f]{6})/i.exec(t.bg[0])?.[1]; if (!h) return true; const n = parseInt(h, 16); return ((n >> 16) * 3 + ((n >> 8) & 255) * 6 + (n & 255)) / 10 < 128; };
/** the points' letters, a little smaller when they would not fit the slide */
function fitSize(points: string[], start: number, k: number, room: number): number {
  for (let f = start * k; f > 24; f -= 2) {
    const high = points.reduce((n, p) => n + Math.ceil(p.length / (870 / (f * 0.6))) * f * 1.3, 0) + (points.length - 1) * 26 * k;
    if (high <= room) return f;
  }
  return 24;
}

/** One info slide (1080×1350). Everything on it follows the slide's own look settings. */
function InfoSlideView({ slide, release, rating, image, theme: t, brand, page }: {
  slide: InfoSlide; release: PostItem; rating: number | null; image: string | null; theme: PostTheme; brand: SlideBrand; page: string;
}) {
  const st = styleOf(slide);
  const { pad, h: FH } = useTall();
  const photo = slide.kind === 'photo';
  const pic = proxied(slide.image || image || posterUrl(release.posterPath, 'w780'));
  const thumb = proxied(posterUrl(release.posterPath, 'w342') || image);
  const text = slide.body.trim();
  const bullets = slide.bullets.filter(b => b.trim());
  const k = st.bodySize / 100;
  const auto = (n: number) => (n > 500 ? 34 : n > 380 ? 38 : n > 260 ? 44 : n > 150 ? 50 : 56);
  const year = release.world?.year || (release.releaseDate ? release.releaseDate.slice(0, 4) : '');
  const center = st.align === 'center';
  const top = st.header ? 270 : 110;
  const showStars = (slide.kind === 'take' || slide.kind === 'review' || slide.kind === 'verdict') && st.stars && rating != null;
  const mystery = slide.kind === 'hook' && !!slide.mystery;
  const big = slide.kind === 'verdict' || slide.kind === 'hook';
  const poll = slide.kind === 'poll';
  /** the story and what people think on one slide: the story in small letters */
  const tight = slide.kind === 'glance' && !!text;
  /** the slide has a scene of its own: it may be seen */
  const scene = !photo && !!slide.image && st.bg === 'clear';
  const bulletSize = fitSize(bullets, bullets.length > 4 ? 40 : 48, k, FH - top - 140 - 2 * pad - (slide.heading ? 34 + 30 + Math.ceil(slide.heading.length / (936 / (72 * (st.headSize / 100) * 0.68))) * 74 * (st.headSize / 100) : 0) - (text ? 34 + (tight ? Math.ceil(text.length / 40) * 36 * k * 1.38 : Math.ceil(text.length / 34) * 66) : 0));
  return (
    <div data-tall={pad ? '' : undefined} style={{ width: SLIDE_W, height: FH, position: 'relative', overflow: 'hidden', background: photo ? '#000' : frameBackground(t), color: photo ? '#fff' : t.text, textShadow: photo ? '0 2px 14px rgba(0,0,0,0.7)' : !!slide.image && st.bg === 'clear' && isDarkBg(t) ? '0 2px 10px rgba(0,0,0,0.75)' : undefined, fontFamily: `${t.bodyFont}, var(--font-tamil)` }}>
      {photo && pic && (
        <>
          {st.fit === 'fit' && <img src={pic} alt="" style={{ position: 'absolute', inset: -60, width: SLIDE_W + 120, height: FH + 120, objectFit: 'cover', filter: 'blur(40px) brightness(0.45)' }} />}
          <img src={pic} alt="" style={{ position: 'absolute', inset: 0, width: SLIDE_W, height: FH, objectFit: st.fit === 'fit' ? 'contain' : 'cover' }} />
          {(st.shade > 0 || text || slide.heading) && (
            <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, rgba(0,0,0,${st.shade / 200}) 0%, rgba(0,0,0,${st.shade / 100}) 45%, rgba(0,0,0,${Math.min(0.85, st.shade / 100 + (text || slide.heading ? 0.45 : 0.15))}) 100%)` }} />
          )}
        </>
      )}
      {mystery && pic && <img src={pic} alt="" style={{ position: 'absolute', inset: -160, width: SLIDE_W + 320, height: FH + 320, objectFit: 'cover', filter: 'blur(70px) brightness(0.3) saturate(1.3)' }} />}
      {!mystery && !photo && pic && st.bg === 'blur' && <img src={pic} alt="" style={{ position: 'absolute', inset: -60, width: SLIDE_W + 120, height: FH + 120, objectFit: 'cover', filter: 'blur(36px) brightness(0.32) saturate(1.2)' }} />}
      {!mystery && !photo && pic && st.bg === 'clear' && <img src={pic} alt="" style={{ position: 'absolute', inset: 0, width: SLIDE_W, height: FH, objectFit: 'cover', filter: slide.image ? 'brightness(0.6) saturate(1.15)' : 'brightness(0.42)' }} />}
      {!photo && st.bg !== 'plain' && <div style={{ position: 'absolute', inset: 0, background: scene ? `linear-gradient(180deg, ${t.bg[0]}8c 0%, ${t.bg[0]}80 35%, ${t.bg[1]}c4 100%)` : `linear-gradient(180deg, ${t.bg[0]}88, ${t.bg[1]}dd)` }} />}
      {!photo && textureLayers(t).map((s, i) => <div key={i} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...s }} />)}
      {st.header && !mystery && (
        <div style={{ position: 'absolute', left: 72, right: 72, top: 64 + pad, display: 'flex', alignItems: 'center', gap: 24, justifyContent: center ? 'center' : 'flex-start' }}>
          {thumb && <img src={thumb} alt="" style={{ width: 92, height: 138, objectFit: 'cover', borderRadius: 12, boxShadow: '0 10px 30px rgba(0,0,0,0.5)' }} />}
          <div style={{ minWidth: 0 }}>
            <div style={{ ...titleStyle(t, 44), lineHeight: 1.05, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 760 }}>{displayTitle(release)}</div>
            {year && <div style={{ fontSize: 26, opacity: 0.7, marginTop: 6 }}>{year}</div>}
          </div>
        </div>
      )}
      <div style={{
        position: 'absolute', left: 72, right: 72, top: top + pad, bottom: 140 + pad, display: 'flex', flexDirection: 'column', gap: 34,
        justifyContent: st.valign === 'middle' ? 'center' : st.valign === 'bottom' ? 'flex-end' : 'flex-start',
        alignItems: center ? 'center' : 'flex-start', textAlign: center ? 'center' : 'left', transform: st.y ? `translateY(${st.y}px)` : undefined,
      }}>
        {slide.heading && (
          <div>
            <div style={{ ...titleStyle(t, 72 * (st.headSize / 100)), lineHeight: 1.02 }}>{slide.heading}</div>
            <div style={{ width: 120, height: 8, borderRadius: 4, background: t.accent, marginTop: 22, marginLeft: center ? 'auto' : 0, marginRight: center ? 'auto' : 0 }} />
          </div>
        )}
        {showStars && <div style={{ fontSize: 64 * k, color: t.accent, letterSpacing: 6 }}>{'★'.repeat(Math.floor(rating!))}{rating! % 1 ? '½' : ''} <span style={{ fontSize: 44 * k, color: t.text }}>{rating}/5</span></div>}
        {text && slide.kind === 'hook' && <div style={{ fontSize: 40 * k, fontWeight: 800, padding: '14px 36px', borderRadius: 999, background: t.accent, color: '#111', alignSelf: center ? 'center' : 'flex-start' }}>{text}</div>}
        {text && slide.kind !== 'hook' && <div style={{ fontSize: (tight ? 36 : slide.kind === 'where' ? 52 : big ? 92 : auto(text.length)) * k, lineHeight: big ? 1.1 : 1.38, fontWeight: slide.kind === 'where' || big ? 800 : 500, color: big ? t.accent : undefined, opacity: 0.95, whiteSpace: 'pre-wrap' }}>{text}</div>}
        {poll && bullets.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 * k, width: '100%', alignItems: 'stretch' }}>
            {bullets.map((b, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 26, fontSize: 46 * k, fontWeight: 700, padding: `${22 * k}px 34px`, borderRadius: 28, border: `4px solid ${t.accent}`, background: 'rgba(0,0,0,0.28)', textAlign: 'left' }}>
                <span style={{ flexShrink: 0, width: 72 * k, height: 72 * k, borderRadius: '50%', background: t.accent, color: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900 }}>{i + 1}</span>
                <span>{b}</span>
              </div>
            ))}
          </div>
        )}
        {isEmptyInfo(slide) && (
          <div style={{ border: `4px dashed ${t.accent}`, borderRadius: 28, padding: '36px 44px', fontSize: 42, fontWeight: 700, lineHeight: 1.35, opacity: 0.85, textAlign: 'center', alignSelf: 'stretch' }}>
            ✍️ {EMPTY_ASK[slide.kind] || 'Fill this slide'}<div style={{ fontSize: 30, fontWeight: 500, marginTop: 12, opacity: 0.8 }}>Click this slide → tap ideas or write your own. Left out of the post until then.</div>
          </div>
        )}
        {!poll && bullets.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 26 * k, alignItems: center ? 'center' : 'stretch' }}>
            {bullets.map((b, i) => (
              <div key={i} style={{ display: 'flex', gap: 22, fontSize: bulletSize, lineHeight: 1.3, fontWeight: 600 }}>
                {st.bullet !== 'none' && <span style={{ color: t.accent, fontWeight: 900 }}>{st.bullet}</span>}<span>{b}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div style={{ position: 'absolute', left: 72, right: 72, bottom: 56 + pad, display: 'flex', justifyContent: 'space-between', fontSize: 30, fontWeight: 700 }}>
        <span style={{ color: t.accent }}>{brand.handle}</span>
        <span style={{ opacity: 0.6 }}>{page}</span>
      </div>
    </div>
  );
}
