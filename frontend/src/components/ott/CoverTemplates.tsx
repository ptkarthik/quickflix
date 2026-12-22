'use client';
/* eslint-disable @next/next/no-img-element -- rasterised by html-to-image */
/**
 * 50+ ready-made Reel covers: 8 layouts (guess-the-movie quiz, emoji riddle, blurred frame, fan test, watch-or-skip,
 * my rating, 3 reasons, breaking news) × 7 wordings (English / Tanglish / Tamil) × 10 colour themes.
 * Mystery layouts never show the film's name or a readable poster — the ending reveals it.
 */
import React from 'react';
import { posterUrl, proxied } from '@/lib/ott';
import { swapNoun, type ReelFilm } from '@/lib/reelHooks';
import { ReelCtx, ctxFromFilms, mysteryFits } from '@/lib/reelContext';

const W = 1080;
const H = 1920;

export type TplLayout = 'quiz' | 'emoji' | 'blurframe' | 'fantest' | 'watchskip' | 'rating' | 'reasons' | 'news';
export interface CoverTheme { id: string; name: string; bg: string; accent: string; glow: string; text: string; font: string; upper: boolean }
export interface CoverTemplate {
  id: `tpl-${string}`;
  name: string;
  group: string;
  layout: TplLayout;
  theme: CoverTheme;
  /** the top pill, the big line, the bottom line — {title} {genre} {year} {where} are filled in (never {title} on a mystery cover) */
  kicker: string;
  head: string;
  foot: string;
  mystery: boolean;
}

const F = (v: string, fb: string) => `var(${v}), ${fb}`;
export const COVER_THEMES: CoverTheme[] = [
  { id: 'noir', name: 'Noir Gold', bg: 'linear-gradient(160deg,#0b0b0f 0%,#1c1608 55%,#000 100%)', accent: '#facc15', glow: '#a16207', text: '#ffffff', font: F('--font-bebas', 'Impact, sans-serif'), upper: true },
  { id: 'neon', name: 'Neon Night', bg: 'linear-gradient(160deg,#12001f 0%,#2a0038 50%,#05000a 100%)', accent: '#f0abfc', glow: '#c026d3', text: '#ffffff', font: F('--font-righteous', '"Segoe UI", sans-serif'), upper: false },
  { id: 'mass', name: 'Kollywood Mass', bg: 'linear-gradient(160deg,#1a0500 0%,#4a1300 55%,#000 100%)', accent: '#fb923c', glow: '#ea580c', text: '#ffffff', font: F('--font-anton', 'Impact, sans-serif'), upper: true },
  { id: 'horror', name: 'Horror Red', bg: 'linear-gradient(170deg,#050000 0%,#2b0000 60%,#000 100%)', accent: '#ef4444', glow: '#7f1d1d', text: '#fee2e2', font: F('--font-creepster', 'Impact, cursive'), upper: true },
  { id: 'thriller', name: 'Thriller Blue', bg: 'linear-gradient(160deg,#020617 0%,#0c2a4a 55%,#000 100%)', accent: '#22d3ee', glow: '#0e7490', text: '#e0f2fe', font: F('--font-oswald', '"Arial Narrow", sans-serif'), upper: true },
  { id: 'vhs', name: 'Retro VHS', bg: 'linear-gradient(170deg,#1f0b3a 0%,#7c1d6f 50%,#f97316 100%)', accent: '#fde047', glow: '#ec4899', text: '#ffffff', font: F('--font-monoton', 'Impact, cursive'), upper: true },
  { id: 'pastel', name: 'Pastel Pop', bg: 'linear-gradient(160deg,#fce7f3 0%,#e0e7ff 55%,#cffafe 100%)', accent: '#db2777', glow: '#f9a8d4', text: '#1e1b4b', font: F('--font-poppins', '"Segoe UI", sans-serif'), upper: false },
  { id: 'paper', name: 'Newspaper', bg: 'linear-gradient(180deg,#f5f0e1 0%,#e8dfc4 100%)', accent: '#b91c1c', glow: '#d6caa6', text: '#111111', font: F('--font-playfair', 'Georgia, serif'), upper: false },
  { id: 'royal', name: 'Royal Purple', bg: 'linear-gradient(160deg,#0f0520 0%,#3b0764 55%,#000 100%)', accent: '#c4b5fd', glow: '#7c3aed', text: '#ffffff', font: F('--font-cinzel', 'Georgia, serif'), upper: true },
  { id: 'matrix', name: 'Matrix Green', bg: 'linear-gradient(170deg,#000 0%,#02200d 60%,#000 100%)', accent: '#4ade80', glow: '#15803d', text: '#dcfce7', font: F('--font-orbitron', '"Segoe UI", sans-serif'), upper: true },
];

/** 7 wordings per layout: [kicker, head, foot] */
const WORDS: Record<TplLayout, { group: string; mystery: boolean; name: string; lines: Array<[string, string, string]> }> = {
  quiz: { group: 'Guess the movie', mystery: true, name: 'Quiz', lines: [
    ['Why you should watch it', 'GUESS THE MOVIE 🎬', 'You won’t know the facts until you’ve seen the film'],
    ['Only 1% get this', 'Can you name this film?', 'Comment your answer before the reveal 👇'],
    ['Tamil cinema quiz', 'Indha padam enna? 👀', 'Answer kadaisila irukku — skip pannadheenga'],
    ['Movie buff test', 'Name it in 3 seconds ⏱', 'Real fans get it from the clues alone'],
    ['Watch till the end', 'இந்த படம் என்ன?', 'பதில் கடைசியில் 👀'],
    ['Hidden gem alert', 'Guess this hidden gem 💎', 'Most people have never heard of it'],
    ['Weekend pick', 'What should you watch tonight?', 'The answer is at the end of this reel'],
  ] },
  emoji: { group: 'Emoji riddle', mystery: true, name: 'Emoji riddle', lines: [
    ['Emoji challenge', 'Guess the movie from emojis', 'Comment your answer 👇'],
    ['Decode it', 'Emojis la irukku padam 🧩', 'Correct answer kadaisila'],
    ['3 emojis · 1 film', 'Can you crack it?', 'Tag a friend who knows films 🎬'],
    ['Brain test', 'One film. Few emojis.', 'Only real cinema fans can guess'],
    ['Quiz time', 'எமோஜியில் ஒரு படம்', 'கமெண்டில் சொல்லுங்கள் 👇'],
    ['Level: hard', 'Name this film', 'Reveal at the end 👀'],
    ['Fan test', 'Read the emojis 👀', 'First correct comment gets pinned 📌'],
  ] },
  blurframe: { group: 'Blurred poster', mystery: true, name: 'Blurred frame', lines: [
    ['Look closely', 'Guess the poster 🖼', 'The poster is revealed at the end'],
    ['Zoom in 🔍', 'Recognise this poster?', 'Comment before you scroll'],
    ['Poster quiz', 'Blur la irundhalum theriyuma?', 'Answer kadaisila 👀'],
    ['Fans only', 'One look. One guess.', 'You get one chance 😏'],
    ['Quiz', 'இந்த போஸ்டர் தெரியுமா?', 'பதில் கடைசியில்'],
    ['Eye test', 'Can you see the film?', 'Most people get this wrong'],
    ['Mystery film', 'Guess before it clears', 'Watch till the end 👀'],
  ] },
  fantest: { group: 'Fan test', mystery: true, name: 'Fan test card', lines: [
    ['Fan test · Q1', 'Which film is this?', 'Answer at the end ⏳'],
    ['Cinema IQ', 'Know your films?', 'Score yourself in the comments'],
    ['Pop quiz', 'Indha clues vechu sollunga', 'Correct-a sonna follow pannunga 😄'],
    ['Movie trivia', 'Three clues. One film.', 'No Googling 🙅'],
    ['வினாடி வினா', 'இந்த படம் எது?', 'பதில் கடைசியில்'],
    ['Expert level', 'Only true fans know this', 'Prove it in the comments 👇'],
    ['Daily quiz', 'Today’s mystery film', 'New quiz every day — follow along'],
  ] },
  watchskip: { group: 'Watch or skip', mystery: false, name: 'Watch or skip', lines: [
    ['{genre} · {year}', 'Watch or skip?', 'My honest verdict at the end'],
    ['Honest review', '{title}: worth it?', 'Watch the full reel before deciding'],
    ['Weekend pick', 'Paakalama vendama?', 'Verdict kadaisila 👀'],
    ['{where}', 'Should you watch {title}?', 'Save this for your weekend 📌'],
    ['விமர்சனம்', 'பார்க்கலாமா? வேண்டாமா?', 'முடிவு கடைசியில்'],
    ['No spoilers', 'Time pass or must-watch?', 'Decide in 60 seconds'],
    ['Quick verdict', 'Hit or miss?', 'Comment your verdict 👇'],
  ] },
  rating: { group: 'My rating', mystery: false, name: 'My rating', lines: [
    ['My rating', '{title}', 'Rating revealed at the end ⭐'],
    ['Honest rating', 'How many stars?', 'Guess my rating in the comments'],
    ['Rating', 'Evlo stars kudukkalam?', 'Kadaisila solren ⭐'],
    ['{genre} · {year}', 'Rate this one', 'Your rating vs mine 👇'],
    ['மதிப்பீடு', 'எத்தனை நட்சத்திரம்?', 'கடைசியில் சொல்கிறேன்'],
    ['Overrated or underrated?', '{title}', 'Stay till the end'],
    ['Final score', 'Out of 5?', 'Agree or disagree? 👇'],
  ] },
  reasons: { group: '3 reasons', mystery: false, name: '3 reasons', lines: [
    ['{where}', '3 reasons to watch {title}', 'Number 3 will surprise you'],
    ['Why it works', 'Why everyone loves this film', 'Save this before you watch 📌'],
    ['Must watch', 'Indha padam paaka 3 reasons', 'Last reason dhaan highlight 🔥'],
    ['{genre}', 'Don’t miss this {genre} film', 'Here’s why 👇'],
    ['காரணங்கள்', 'பார்க்க 3 காரணங்கள்', 'கடைசி காரணம் தான் ஹைலைட்'],
    ['Hidden gem', 'Why nobody talks about this', 'It deserves more love'],
    ['Weekend watch', 'Before you watch {title}…', 'Know these 3 things'],
  ] },
  news: { group: 'Breaking news', mystery: false, name: 'Breaking news', lines: [
    ['BREAKING', '{title} is out — {where}', 'Full details in this reel'],
    ['JUST IN', 'Everyone is talking about {title}', 'Here’s what you need to know'],
    ['ALERT', '{title} — {where}', 'Save this so you don’t miss it 📌'],
    ['FLASH NEWS', 'Indha vaaram must-watch: {title}', 'Full update inside'],
    ['செய்தி', '{title} — {where}', 'முழு விவரம் இந்த ரீலில்'],
    ['TRENDING', 'Why {title} is trending', 'The reason will surprise you'],
    ['THIS WEEK', 'Your weekend plan: {title}', 'Tag your movie buddy 👇'],
  ] },
};

const LAYOUTS: TplLayout[] = ['quiz', 'emoji', 'blurframe', 'fantest', 'watchskip', 'rating', 'reasons', 'news'];
/** 56 templates: each layout's 7 wordings, spread over the themes */
export const COVER_TEMPLATES: CoverTemplate[] = LAYOUTS.flatMap((layout, li) => WORDS[layout].lines.map(([kicker, head, foot], wi) => {
  const theme = layout === 'news' && wi % 2 === 0 ? COVER_THEMES[7] : COVER_THEMES[(li * 3 + wi) % COVER_THEMES.length];
  return { id: `tpl-${layout}-${wi + 1}` as const, name: `${WORDS[layout].name} · ${theme.name}`, group: WORDS[layout].group, layout, theme, kicker, head, foot, mystery: WORDS[layout].mystery };
}));
export const TEMPLATE_GROUPS = [...new Set(COVER_TEMPLATES.map(t => t.group))];
export const templateOf = (id: string) => COVER_TEMPLATES.find(t => t.id === id) || null;

const GENRE_EMOJI: Array<[RegExp, string[]]> = [
  [/action/i, ['💥', '🔫']], [/thriller|crime/i, ['🔪', '🕵️']], [/horror/i, ['👻', '🩸']], [/romance/i, ['❤️', '💍']], [/comedy/i, ['😂', '🎭']],
  [/drama/i, ['🎭', '😢']], [/science fiction|sci-fi/i, ['🚀', '👽']], [/fantasy/i, ['🐉', '✨']], [/family/i, ['👨‍👩‍👧']], [/animation/i, ['🎨']],
  [/mystery/i, ['🔍']], [/war/i, ['⚔️']], [/history/i, ['🏛️']], [/music/i, ['🎵']], [/adventure/i, ['🗺️']], [/documentary/i, ['🎥']],
];
const emojisFor = (genres?: string | null) => {
  const out: string[] = [];
  for (const [re, e] of GENRE_EMOJI) if (re.test(genres || '')) for (const x of e) if (!out.includes(x) && out.length < 4) out.push(x);
  return out.length ? out : ['🎬', '❓'];
};

/** fill {title} {genre} {year} {where}; a mystery cover never gets the name */
function fill(s: string, f: ReelFilm | undefined, mystery: boolean, n = 1, place = 'OTT') {
  const genre = (f?.genres || '').split(',')[0]?.trim() || 'Must-watch';
  const where = f?.kind === 'cinema' ? 'in cinemas' : f?.platform ? `on ${f.platform}` : f?.kind === 'world' ? 'worth your time' : 'now streaming';
  return s
    .replace(/\{n\}/g, String(n))
    .replace(/\{place\}/g, place)
    .replace(/\{title\}/g, mystery ? 'this film' : f?.title || 'this film')
    .replace(/\{genre\}/g, genre)
    .replace(/\{year\}/g, f?.year || '')
    .replace(/\{where\}/g, where)
    .replace(/\s+·\s*$/, '').replace(/^\s*·\s+/, '').trim();
}
const sizeFor = (t: string, big: number, width = 940) => {
  const byLength = t.length <= 14 ? big : t.length <= 24 ? big * 0.82 : t.length <= 38 ? big * 0.66 : big * 0.54;
  const longest = Math.max(1, ...t.split(/\s+/).map(w => [...w].length));
  return Math.min(byLength, width / (longest * 0.7));
};

/** Your changes to a template (per template, remembered): words, what's shown, theme, headline size. */
export interface TplEdit {
  kicker?: string; head?: string; foot?: string;
  /** the big piece in the middle: "?" (quiz / poster), the emojis, "3", "?/5", or "WATCH ✅|SKIP ❌" */
  center?: string;
  /** clue chips / fan-test clues — your own list */
  clues?: string[];
  /** theme id (COVER_THEMES) */
  theme?: string;
  /** headline size, 0.6–1.5 */
  scale?: number;
  hide?: Partial<Record<TplPart, boolean>>;
}
export type TplPart = 'kicker' | 'head' | 'foot' | 'center' | 'clues' | 'poster' | 'handle';
/** the parts each layout has (the editor shows only these) */
export const TPL_PARTS: Record<TplLayout, TplPart[]> = {
  quiz: ['kicker', 'head', 'center', 'clues', 'foot', 'handle'],
  emoji: ['kicker', 'head', 'center', 'clues', 'foot', 'handle'],
  blurframe: ['kicker', 'head', 'center', 'foot', 'handle'],
  fantest: ['kicker', 'head', 'clues', 'foot', 'handle'],
  watchskip: ['kicker', 'head', 'poster', 'center', 'foot', 'handle'],
  rating: ['kicker', 'head', 'poster', 'center', 'foot', 'handle'],
  reasons: ['kicker', 'center', 'poster', 'head', 'foot', 'handle'],
  news: ['kicker', 'poster', 'head', 'foot', 'handle'],
};
export const PART_LABEL: Record<TplPart, string> = { kicker: 'Top line', head: 'Headline', foot: 'Bottom line', center: 'Centre piece', clues: 'Clues', poster: 'Poster', handle: 'Your handle' };

/**
 * The words a template uses for THIS Reel: a list gets list words ("Guess these 5 films"), a film still to come gets
 * "coming soon" words, a film in cinemas gets ticket words — never "Can you name this film?" over five films.
 */
const LIST_WORDS: Partial<Record<TplLayout, Array<[string, string, string]>>> = {
  quiz: [
    ['Movie quiz', 'Guess these {n} films 👀', 'Names revealed at the end'],
    ['Only 1% get all', 'Can you name all {n}?', 'Comment your score 👇'],
    ['Tamil cinema quiz', 'Evlo padam guess panna mudiyum? 👀', 'Answer kadaisila irukku'],
    ['Movie buff test', '{n} films. How many can you name?', 'Real fans get them from the clues'],
    ['Watch till the end', 'இந்த படங்கள் என்ன?', 'பதில் கடைசியில் 👀'],
    ['Hidden gems', 'Guess these hidden gems 💎', 'Most people know only one'],
    ['Weekend picks', 'Your next {n} watches — guess them', 'The names are at the end'],
  ],
  fantest: [
    ['Fan test', 'How many can you name?', 'Score yourself in the comments'],
    ['Cinema IQ', '{n} films. {n} clues.', 'No Googling 🙅'],
    ['Pop quiz', 'Evlo padam theriyum? Sollunga', 'Score-a comment pannunga 😄'],
    ['Movie trivia', 'Name all {n}?', 'Answers at the end ⏳'],
    ['வினாடி வினா', 'இந்த {n} படங்கள் எவை?', 'பதில் கடைசியில்'],
    ['Expert level', 'Only true fans get all {n}', 'Prove it in the comments 👇'],
    ['Daily quiz', 'Today’s {n} mystery films', 'New quiz every day — follow along'],
  ],
};
const NEWS_LIST: Record<'ott' | 'cinema', Array<[string, string, string]>> = {
  ott: [['THIS WEEK', '{n} new on OTT', 'The full list in this reel'], ['JUST IN', 'New on OTT: {n} titles', 'Where to watch each one inside'], ['OTT ALERT', 'Your OTT list for the week', 'Save this so you don’t miss them 📌'], ['FLASH NEWS', 'Indha vaaram OTT-la {n} padam', 'Full list inside'], ['செய்தி', 'இந்த வாரம் OTT-யில் {n} படங்கள்', 'முழு பட்டியல் இந்த ரீலில்'], ['TRENDING', '{n} titles everyone is streaming', 'Which one first? 👇'], ['THIS WEEKEND', 'Your weekend streaming plan', 'Tag your movie buddy 👇']],
  cinema: [['THIS WEEK', '{n} films in cinemas', 'The full list in this reel'], ['NOW SHOWING', '{n} films to book this week', 'Which one first? 👇'], ['BOX OFFICE', 'What’s playing in cinemas', 'Save this before you book 📌'], ['FLASH NEWS', 'Indha vaaram theatre-la {n} padam', 'Full list inside'], ['செய்தி', 'இந்த வாரம் திரையரங்கில் {n} படங்கள்', 'முழு பட்டியல் இந்த ரீலில்'], ['TRENDING', '{n} films everyone is booking', 'Tag your movie buddy 👇'], ['THIS WEEKEND', 'Your theatre plan this weekend', 'Save this 📌']],
};
const NEWS_UPCOMING: Array<[string, string, string]> = [
  ['COMING SOON', '{title} — {where}', 'Save the date 📅'], ['FIRST LOOK', '{title} is coming', 'Everything you need to know'], ['MARK THE DATE', '{title} — {where}', 'Set a reminder 🔔'],
  ['FLASH NEWS', '{title} varudhu!', 'Date inside 📅'], ['செய்தி', '{title} — விரைவில்', 'தேதி இந்த ரீலில்'], ['HYPE', 'Why everyone is waiting for {title}', 'The reason will surprise you'], ['THIS MONTH', 'Coming soon: {title}', 'Tag your movie buddy 👇'],
];
const NEWS_UPCOMING_LIST: Array<[string, string, string]> = [
  ['COMING SOON', '{n} titles coming to {place}', 'The dates are inside 📅'], ['MARK THE DATES', 'Coming to {place}: {n} titles', 'Save this 🔔'], ['FLASH NEWS', 'Adutha {n} release-ga', 'Dates inside 📅'],
  ['செய்தி', 'விரைவில் {n} படங்கள்', 'தேதிகள் இந்த ரீலில்'], ['HYPE', 'The {n} releases everyone is waiting for', 'Which one are you waiting for? 👇'], ['THIS MONTH', 'Your release calendar', 'Save this 📅'], ['UPCOMING', '{n} titles to watch out for', 'Tag your movie buddy 👇'],
];
const REASONS_UPCOMING: Array<[string, string, string]> = [
  ['{where}', '3 reasons to wait for {title}', 'Number 3 is the best'], ['Why the hype', 'Why everyone is waiting for {title}', 'Save this 📌'], ['Coming soon', 'Indha padam-ku wait panna 3 reasons', 'Last reason dhaan highlight 🔥'],
  ['{genre}', 'A {genre} film worth waiting for', 'Here’s why 👇'], ['காரணங்கள்', 'காத்திருக்க 3 காரணங்கள்', 'கடைசி காரணம் தான் ஹைலைட்'], ['Mark the date', 'Before {title} comes out…', 'Know these 3 things'], ['First look', '3 things we know about {title}', 'Number 3 will surprise you'],
];
const WATCHSKIP_CINEMA: Array<[string, string, string]> = [
  ['In cinemas', 'Worth the ticket?', 'My honest verdict at the end'], ['Honest review', '{title}: book or skip?', 'Watch the full reel before you book'], ['Weekend pick', 'Theatre-la paakalama?', 'Verdict kadaisila 👀'],
  ['{genre} · {year}', 'Should you book {title}?', 'Save this before you book 📌'], ['விமர்சனம்', 'தியேட்டரில் பார்க்கலாமா?', 'முடிவு கடைசியில்'], ['No spoilers', 'Theatre now or wait for OTT?', 'Decide in 60 seconds'], ['Quick verdict', 'Hit or miss?', 'Comment your verdict 👇'],
];

/** Does this template fit the Reel? (the Reel maker shows only the ones that do) */
export function tplFits(t: CoverTemplate, ctx: ReelCtx, films: ReelFilm[]): boolean {
  // character / birthday / news Reels, and cinema news (leaving for OTT, new dates, clashes): the templates' words don't fit
  if (ctx.desk === 'character' || ctx.desk === 'onthisday' || ctx.desk === 'trend' || ctx.angle) return false;
  const one = films.length === 1;
  switch (t.layout) {
    case 'quiz': case 'fantest': return mysteryFits(ctx);
    case 'emoji': case 'blurframe': return mysteryFits(ctx) && one;
    case 'watchskip': return one && ctx.stage === 'released';
    case 'rating': return one && ctx.stage === 'released' && films[0]?.rating != null;
    case 'reasons': return one;
    case 'news': return ctx.desk === 'ott' || ctx.desk === 'cinema';
    default: return true;
  }
}

function wordsFor(tpl: CoverTemplate, films: ReelFilm[], ctx: ReelCtx): [string, string, string] {
  const i = Math.max(0, Number(tpl.id.split('-').pop()) - 1);
  const pick = (a?: Array<[string, string, string]>) => (a?.length ? a[i % a.length] : null);
  const many = films.length > 1;
  const alt = many
    ? tpl.layout === 'news' ? (ctx.stage === 'upcoming' ? NEWS_UPCOMING_LIST : NEWS_LIST[ctx.desk === 'cinema' ? 'cinema' : 'ott']) : LIST_WORDS[tpl.layout]
    : ctx.stage === 'upcoming' && tpl.layout === 'news' ? NEWS_UPCOMING
    : ctx.stage === 'upcoming' && tpl.layout === 'reasons' ? REASONS_UPCOMING
    : ctx.desk === 'cinema' && tpl.layout === 'watchskip' ? WATCHSKIP_CINEMA : undefined;
  return pick(alt) || [tpl.kicker, tpl.head, tpl.foot];
}

/** the template's own words / clues / centre piece for this film (before your edits) */
export function tplDefaults(tpl: CoverTemplate, films: ReelFilm[], ctx: ReelCtx = ctxFromFilms(films)) {
  const f = films.length === 1 ? films[0] : undefined;
  const [k, h, ft] = wordsFor(tpl, films, ctx);
  const place = ctx.desk === 'cinema' ? 'cinemas' : 'OTT';
  const F2 = (x: string) => swapNoun(fill(x, f, tpl.mystery, films.length, place), films);
  const clues = f ? [f.genres?.split(',')[0]?.trim(), f.year, ctx.stage === 'upcoming' ? 'Coming soon' : f.kind === 'cinema' ? 'In cinemas' : f.platform ? 'Streaming now' : ''].filter(Boolean) as string[] : [swapNoun(`${films.length} films`, films)];
  const center = tpl.layout === 'emoji' ? emojisFor(f?.genres).join(' ') : tpl.layout === 'reasons' ? '3' : tpl.layout === 'rating' ? '?/5' : tpl.layout === 'watchskip' ? 'WATCH ✅|SKIP ❌' : '?';
  return { kicker: F2(k), head: F2(h), foot: F2(ft), clues, center };
}

/** A template cover, 1080×1920 — the text stays in the middle 1080×1440 (Instagram's profile grid). */
export function TemplateCover({ tpl: given, films, bg, handle, edit, secret }: { /** never the film's poster or name */ secret?: boolean; tpl: CoverTemplate; films: ReelFilm[]; bg: string | null; handle: string; edit?: TplEdit | null }) {
  const tpl = secret ? { ...given, mystery: true } : given;
  const f = films.length === 1 ? films[0] : undefined;
  const e = edit || {};
  const t = COVER_THEMES.find(x => x.id === e.theme) || tpl.theme;
  const d = tplDefaults(tpl, films);
  // your words (placeholders work there too); an empty edit = the template's own words
  const kicker = e.kicker !== undefined ? fill(e.kicker, f, tpl.mystery, films.length) : d.kicker;
  const head = e.head !== undefined ? fill(e.head, f, tpl.mystery, films.length) : d.head;
  const foot = e.foot !== undefined ? fill(e.foot, f, tpl.mystery, films.length) : d.foot;
  const clues = (e.clues ?? d.clues).map(c => fill(c, f, tpl.mystery, films.length)).filter(Boolean);
  const center = e.center !== undefined ? e.center : d.center;
  const on = (p: TplPart) => !e.hide?.[p] && !(secret && p === 'poster');
  const sc = Math.min(1.5, Math.max(0.6, e.scale || 1));
  const poster = on('poster') && f?.poster ? proxied(posterUrl(f.poster, 'w780')) : null;
  const light = t.id === 'pastel' || t.id === 'paper';
  const base: React.CSSProperties = { width: W, height: H, position: 'relative', overflow: 'hidden', background: t.bg, color: t.text, fontFamily: 'var(--font-poppins), "Segoe UI", sans-serif' };
  const headCss: React.CSSProperties = { fontFamily: t.font, textTransform: t.upper ? 'uppercase' : 'none', lineHeight: 1.05, letterSpacing: t.upper ? 1 : 0, wordBreak: 'break-word', textShadow: light ? 'none' : `0 6px 26px rgba(0,0,0,0.8), 0 0 40px ${t.glow}` };
  const hs = (big: number, width?: number) => sizeFor(head, big, width) * sc;
  const pill = (top: number) => on('kicker') && kicker && (
    <div style={{ position: 'absolute', left: 0, right: 0, top, display: 'flex', justifyContent: 'center' }}>
      <div style={{ background: t.accent, color: light ? '#fff' : '#000', fontWeight: 900, fontSize: 40, padding: '12px 36px', borderRadius: 999, letterSpacing: 1, boxShadow: '0 10px 30px rgba(0,0,0,0.35)' }}>{kicker}</div>
    </div>
  );
  const handleEl = on('handle') && handle && <div style={{ fontSize: 34, fontWeight: 800, opacity: 0.85 }}>{handle}</div>;
  const footEl = on('foot') && foot && <div style={{ fontSize: 40, fontWeight: 600, fontStyle: 'italic', opacity: 0.9, lineHeight: 1.25 }}>“{foot}”</div>;
  const headEl = (style: React.CSSProperties) => on('head') && head && <div style={{ ...headCss, ...style }}>{head}</div>;
  // the film behind, blurred past reading (mystery) or softly (reveal) — tinted with the theme
  const backdrop = bg && <img src={bg} alt="" style={{ position: 'absolute', inset: -120, width: W + 240, height: H + 240, objectFit: 'cover', filter: tpl.mystery ? 'blur(48px) brightness(0.32) saturate(1.3)' : 'blur(22px) brightness(0.35)', opacity: light ? 0.25 : 1 }} />;
  const glow = <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(circle at 50% 50%, ${t.glow}88 0%, rgba(0,0,0,0) 58%)` }} />;
  const chips = on('clues') && clues.length > 0 && (
    <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
      {clues.map((c, i) => <span key={`${c}${i}`} style={{ border: `3px solid ${t.accent}`, color: t.accent, borderRadius: 999, padding: '6px 26px', fontSize: 34, fontWeight: 800 }}>{c}</span>)}
    </div>
  );
  const bottom = (top: number, children: React.ReactNode) => <div style={{ position: 'absolute', left: 70, right: 70, top, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22, textAlign: 'center' }}>{children}</div>;
  const big = (txt: string, size: number, top: number) => on('center') && txt && <div style={{ position: 'absolute', left: 0, right: 0, top, textAlign: 'center', fontFamily: t.font, fontSize: size / Math.max(1, [...txt].length * 0.55), lineHeight: 1, color: t.accent, textShadow: `0 0 80px ${t.accent}, 0 0 160px ${t.glow}` }}>{txt}</div>;

  switch (tpl.layout) {
    case 'quiz':
      return (
        <div style={base}>{backdrop}{glow}{pill(250)}
          {headEl({ position: 'absolute', left: 60, right: 60, top: 380, textAlign: 'center', fontSize: hs(118) })}
          {big(center, 540, 590)}
          {bottom(1250, <>{chips && <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: 4, opacity: 0.7 }}>CLUES</div>}{chips}{footEl}{handleEl}</>)}
        </div>
      );
    case 'emoji':
      return (
        <div style={base}>{backdrop}{glow}{pill(250)}
          {headEl({ position: 'absolute', left: 60, right: 60, top: 380, textAlign: 'center', fontSize: hs(108) })}
          {on('center') && center && (
            <div style={{ position: 'absolute', left: 90, right: 90, top: 680, height: 420, borderRadius: 48, background: light ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.08)', border: `4px solid ${t.accent}`, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 30, fontSize: Math.min(170, 820 / Math.max(1, center.split(/\s+/).filter(Boolean).length)) }}>
              {center.split(/\s+/).filter(Boolean).map((x, i) => <span key={i}>{x}</span>)}
            </div>
          )}
          {bottom(1200, <>{chips}{footEl}{handleEl}</>)}
        </div>
      );
    case 'blurframe':
      return (
        <div style={base}>{glow}{pill(250)}
          {headEl({ position: 'absolute', left: 60, right: 60, top: 370, textAlign: 'center', fontSize: hs(104) })}
          <div style={{ position: 'absolute', left: 250, top: 560, width: 580, height: 800, background: '#fff', padding: 22, transform: 'rotate(-3deg)', boxShadow: '0 30px 80px rgba(0,0,0,0.6)', overflow: 'hidden' }}>
            <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', background: '#111' }}>
              {(f?.poster || bg) && <img src={(f?.poster ? proxied(posterUrl(f.poster, 'w780')) : bg)!} alt="" style={{ position: 'absolute', inset: -60, width: 'calc(100% + 120px)', height: 'calc(100% + 120px)', objectFit: 'cover', filter: 'blur(38px) saturate(1.2)' }} />}
              {on('center') && center && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: t.font, fontSize: 380 / Math.max(1, [...center].length * 0.55), color: t.accent, textShadow: '0 0 60px rgba(0,0,0,0.8)' }}>{center}</div>}
            </div>
          </div>
          {bottom(1420, <>{footEl}{handleEl}</>)}
        </div>
      );
    case 'fantest':
      return (
        <div style={base}>{backdrop}{glow}
          {/* the card fills the middle of the frame (Instagram's grid shows the middle 1080×1440) */}
          <div style={{ position: 'absolute', left: 80, right: 80, top: 260, bottom: 330, display: 'flex', alignItems: 'center' }}>
            <div style={{ width: '100%', borderRadius: 48, background: light ? '#ffffffd9' : 'rgba(10,10,14,0.84)', border: `6px solid ${t.accent}`, padding: '80px 64px', display: 'flex', flexDirection: 'column', gap: 46, textAlign: 'left', boxShadow: `0 30px 90px rgba(0,0,0,0.55), 0 0 60px ${t.glow}55` }}>
              {on('kicker') && kicker && <div style={{ fontSize: 42, fontWeight: 900, letterSpacing: 5, color: t.accent }}>{kicker.toUpperCase()}</div>}
              {headEl({ fontSize: hs(130, 800), textShadow: 'none' })}
              <div style={{ height: 5, borderRadius: 3, background: t.accent, opacity: 0.6 }} />
              {on('clues') && clues.map((c, i) => (
                <div key={`${c}${i}`} style={{ display: 'flex', alignItems: 'center', gap: 28, fontSize: 58, fontWeight: 700 }}>
                  <span style={{ width: 92, height: 92, flexShrink: 0, borderRadius: 999, background: t.accent, color: light ? '#fff' : '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 50 }}>{i + 1}</span>{c}
                </div>
              ))}
              {on('foot') && foot && <div style={{ fontSize: 46, fontWeight: 600, fontStyle: 'italic', opacity: 0.85 }}>{foot}</div>}
            </div>
          </div>
          {bottom(1630, handleEl)}
        </div>
      );
    case 'watchskip': {
      const [yes, no] = (center || '').split('|').map(s => s.trim());
      return (
        <div style={base}>{backdrop}{glow}{pill(250)}
          {poster && <img src={poster} alt="" style={{ position: 'absolute', left: 300, top: 380, width: 480, height: 720, objectFit: 'cover', borderRadius: 26, border: '6px solid #fff', boxShadow: '0 30px 80px rgba(0,0,0,0.7)' }} />}
          {bottom(poster ? 1140 : 700, <>
            {headEl({ fontSize: hs(112) })}
            {on('center') && (yes || no) && (
              <div style={{ display: 'flex', gap: 40 }}>
                {yes && <span style={{ background: '#16a34a', color: '#fff', fontWeight: 900, fontSize: 56, padding: '14px 44px', borderRadius: 22, whiteSpace: 'nowrap' }}>{yes}</span>}
                {no && <span style={{ background: '#dc2626', color: '#fff', fontWeight: 900, fontSize: 56, padding: '14px 44px', borderRadius: 22, whiteSpace: 'nowrap' }}>{no}</span>}
              </div>
            )}
            {footEl}{handleEl}
          </>)}
        </div>
      );
    }
    case 'rating':
      return (
        <div style={base}>{backdrop}{glow}{pill(250)}
          {poster && <img src={poster} alt="" style={{ position: 'absolute', left: 330, top: 380, width: 420, height: 630, objectFit: 'cover', borderRadius: 24, border: `6px solid ${t.accent}`, boxShadow: '0 30px 80px rgba(0,0,0,0.7)' }} />}
          {bottom(poster ? 1060 : 620, <>
            {headEl({ fontSize: hs(100) })}
            {on('center') && center && <div style={{ fontFamily: t.font, fontSize: 200, lineHeight: 1, color: t.accent, textShadow: `0 0 60px ${t.glow}` }}>{center}</div>}
            {on('center') && <div style={{ fontSize: 80, letterSpacing: 10, color: t.accent, opacity: 0.6 }}>☆☆☆☆☆</div>}
            {footEl}{handleEl}
          </>)}
        </div>
      );
    case 'reasons':
      return (
        <div style={base}>{backdrop}{glow}{pill(250)}
          {big(center, 560, 330)}
          {poster && <img src={poster} alt="" style={{ position: 'absolute', right: 90, top: 640, width: 300, height: 450, objectFit: 'cover', borderRadius: 20, border: '5px solid #fff', transform: 'rotate(6deg)', boxShadow: '0 24px 60px rgba(0,0,0,0.7)' }} />}
          {bottom(1130, <>{headEl({ fontSize: hs(104) })}{footEl}{handleEl}</>)}
        </div>
      );
    case 'news':
    default:
      return (
        <div style={base}>{backdrop}
          {on('kicker') && (
            <div style={{ position: 'absolute', left: 0, right: 0, top: 250, height: 120, background: t.accent, display: 'flex', alignItems: 'center', paddingLeft: 70, gap: 24 }}>
              {kicker && <span style={{ background: light ? '#111' : '#000', color: '#fff', fontWeight: 900, fontSize: 48, padding: '6px 22px', letterSpacing: 4 }}>{kicker.toUpperCase()}</span>}
              <span style={{ color: light ? '#fff' : '#000', fontWeight: 800, fontSize: 40 }}>{new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
            </div>
          )}
          {poster && <img src={poster} alt="" style={{ position: 'absolute', left: 70, top: 430, width: 940, height: 640, objectFit: 'cover', objectPosition: 'center 25%', border: `8px solid ${light ? '#111' : '#fff'}` }} />}
          {bottom(poster ? 1120 : 560, <>
            {headEl({ fontSize: hs(96), textAlign: 'left', alignSelf: 'stretch' })}
            <div style={{ alignSelf: 'stretch', height: 6, background: t.accent }} />
            {on('foot') && foot && <div style={{ alignSelf: 'stretch', textAlign: 'left', fontSize: 42, fontWeight: 600, opacity: 0.85 }}>{foot}</div>}
            {handleEl}
          </>)}
        </div>
      );
  }
}

/** Edit the chosen template: every text, show / hide each part, the theme, the headline size. */
export function TemplateEditor({ tpl, films, edit, onChange }: { tpl: CoverTemplate; films: ReelFilm[]; edit: TplEdit | undefined; onChange: (e: TplEdit | null) => void }) {
  const e = edit || {};
  const d = tplDefaults(tpl, films);
  const set = (p: Partial<TplEdit>) => onChange({ ...e, ...p });
  const hidden = (p: TplPart) => !!e.hide?.[p];
  const toggle = (p: TplPart) => set({ hide: { ...e.hide, [p]: !hidden(p) } });
  const lt = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const names = tpl.mystery && films.some(f => lt(f.title).length > 1 && [e.kicker, e.head, e.foot, ...(e.clues || [])].some(x => x && lt(x).includes(lt(f.title))));
  const inp = 'min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[12px] text-slate-100';
  const eye = (p: TplPart) => (
    <button type="button" onClick={() => toggle(p)} title={hidden(p) ? 'Show it' : 'Hide it'} className={`w-7 shrink-0 rounded px-1 py-1 text-[12px] ${hidden(p) ? 'bg-slate-800 text-slate-500' : 'bg-fuchsia-700/60 text-white'}`}>{hidden(p) ? '🚫' : '👁'}</button>
  );
  const text = (p: 'kicker' | 'head' | 'foot', placeholder: string) => (
    <div key={p} className="flex items-center gap-1.5">
      {eye(p)}<span className="w-24 shrink-0 text-[11px] text-slate-400">{PART_LABEL[p]}</span>
      <input value={e[p] ?? d[p]} onChange={ev => set({ [p]: ev.target.value })} disabled={hidden(p)} placeholder={placeholder} className={`${inp} disabled:opacity-40`} maxLength={90} />
    </div>
  );
  const centerHint: Record<TplLayout, string> = { quiz: 'e.g. ? or ??? or 🎬', emoji: 'emojis, separated by spaces', blurframe: 'e.g. ?', fantest: '', watchskip: 'left button | right button', rating: 'e.g. ?/5', reasons: 'e.g. 3 or 5', news: '' };
  const clues = e.clues ?? d.clues;
  return (
    <div className="space-y-1.5 rounded-md border border-fuchsia-800/60 bg-slate-950/60 p-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold text-fuchsia-200">✏️ Edit this cover</span>
        <select value={e.theme || tpl.theme.id} onChange={ev => set({ theme: ev.target.value })} className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[11px]" title="Colour theme">
          {COVER_THEMES.map(th => <option key={th.id} value={th.id}>🎨 {th.name}</option>)}
        </select>
        <label className="flex items-center gap-1 text-[11px] text-slate-400" title="Headline size">Size
          <input type="range" min={0.6} max={1.5} step={0.05} value={e.scale || 1} onChange={ev => set({ scale: Number(ev.target.value) })} className="w-24" />
        </label>
        <button type="button" onClick={() => onChange(null)} className="ml-auto rounded bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700" title="Back to the template’s own words and look">↺ Reset</button>
      </div>
      {TPL_PARTS[tpl.layout].map(p => {
        if (p === 'kicker' || p === 'head' || p === 'foot') return text(p, PART_LABEL[p]);
        if (p === 'center') return (
          <div key={p} className="flex items-center gap-1.5">
            {eye(p)}<span className="w-24 shrink-0 text-[11px] text-slate-400">{PART_LABEL[p]}</span>
            <input value={e.center ?? d.center} onChange={ev => set({ center: ev.target.value })} disabled={hidden(p)} placeholder={centerHint[tpl.layout]} className={`${inp} disabled:opacity-40`} maxLength={40} />
          </div>
        );
        if (p === 'clues') return (
          <div key={p} className="flex items-start gap-1.5">
            {eye(p)}<span className="w-24 shrink-0 pt-1 text-[11px] text-slate-400">{PART_LABEL[p]}</span>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
              {clues.map((c, i) => (
                <span key={i} className="flex items-center gap-0.5 rounded-full border border-slate-700 bg-slate-900 pl-2 pr-0.5">
                  <input value={c} onChange={ev => set({ clues: clues.map((x, j) => (j === i ? ev.target.value : x)) })} disabled={hidden(p)} className="w-24 bg-transparent py-0.5 text-[11px] outline-none" maxLength={30} />
                  <button type="button" onClick={() => set({ clues: clues.filter((_, j) => j !== i) })} disabled={hidden(p)} className="px-1 text-slate-500 hover:text-red-400" title="Remove">×</button>
                </span>
              ))}
              {clues.length < 5 && <button type="button" onClick={() => set({ clues: [...clues, 'New clue'] })} disabled={hidden(p)} className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700">+ clue</button>}
            </div>
          </div>
        );
        return (
          <div key={p} className="flex items-center gap-1.5">
            {eye(p)}<span className="text-[11px] text-slate-400">{PART_LABEL[p]}{p === 'poster' ? ' (the film’s poster)' : ''}</span>
          </div>
        );
      })}
      <p className="text-[10px] text-slate-500">{'{title}'} {'{genre}'} {'{year}'} {'{where}'} are filled in for the film{tpl.mystery ? ' ({title} stays “this film” — the cover keeps it a secret)' : ''}.</p>
      {names && <p className="text-[11px] text-amber-400">⚠ Your words name the film — on a mystery cover that gives the answer away.</p>}
    </div>
  );
}

/** what the ending reveals for each layout — the cover's promise is kept */
export const TPL_PAYOFF: Record<TplLayout, 'film' | 'rating' | 'verdict' | 'where' | null> = {
  quiz: 'film', emoji: 'film', blurframe: 'film', fantest: 'film', watchskip: 'verdict', rating: 'rating', reasons: null, news: 'where',
};
