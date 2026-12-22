'use client';
import type { PersonalCtx } from '@/lib/personalCover';
import { PlatformBar, type ReelTarget } from '@/components/share/PlatformBar';
import { pictureStatus } from '@/lib/youtube';
import { Overlay } from '@/components/ott/Overlay';
/* eslint-disable @next/next/no-img-element -- export-safe <img> via same-origin proxy */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Loader2, X } from 'lucide-react';
import { toJpeg } from '@/lib/snapshot';
import { CoverArt, DOMAINS, dateParts, specById, type CoverContent } from '@/covers';
import { CoverPicker, type CoverChoice } from '@/covers/CoverPicker';
import { DayFacts, DayFilm, DayPerson, awardLine, fmtDay, loadChecked, onThisDayApi, ordinal, saveChecked, tmdbImg } from '@/lib/onthisday';
import { proxied } from '@/lib/ott';
import { langName } from '@/lib/world';
import { THEME_PRESETS, frameBackground, presetById, textureLayers, titleStyle } from '@/lib/themes';
import { THEME_CATEGORIES, THEME_LIBRARY, freshEveryPost, rememberTheme, surpriseTheme } from '@/lib/themeLibrary';
import { InstagramPublish } from '@/components/ott/InstagramPublish';
import { ReelMaker } from '@/components/ott/ReelMaker';
import { ExtraSlide, ExtraSlidesEditor, ExtraSlidesPreview, filledSlides, slideFilled, slideOf } from '@/components/share/ExtraSlides';
import type { DayGroup } from '@/lib/dayGroups';
import { ScriptPanel } from '@/components/share/ScriptPanel';
import type { ScriptSubject } from '@/lib/reelScript';

export type OneSubject = { type: 'birth' | 'death'; person: DayPerson } | { type: 'film'; film: DayFilm };
export type DaySubject = OneSubject | DayGroup;

const W = 1080;
const H = 1350;
const SCALE = 0.42;
const INDUSTRY: Record<string, string> = { ta: 'Kollywood', te: 'Tollywood', hi: 'Bollywood', ml: 'Mollywood', kn: 'Sandalwood', mr: 'Marathi cinema', bn: 'Bengali cinema', en: 'Hollywood', ko: 'K-drama' };
const tag = (s: string) => s.normalize('NFKD').replace(/[^\w]/g, '');

export const subjectKey = (s: DaySubject) => (s.type === 'group' ? `group:${s.event}:${s.id}:${[...s.films.map(f => f.id), ...s.people.map(p => p.wikidataId)].join(',')}` : s.type === 'film' ? `film:${s.film.id}` : `${s.type}:${s.person.wikidataId}`);
/** a group post's first member: what single-subject bits (theme, black & white, cover date) follow */
const leadOf = (g: DayGroup): OneSubject => (g.films.length ? { type: 'film', film: g.films[0] } : { type: g.event === 'death' ? 'death' : 'birth', person: g.people[0] });
const memberLine = (g: DayGroup, i: number) => {
  if (g.films.length) { const f = g.films[i]; return `${f.title}${f.year ? ` (${f.year})` : ''}${f.years ? ` — ${f.years} ${f.years === 1 ? 'year' : 'years'}` : ''}`; }
  const p = g.people[i];
  return g.event === 'death' ? `${p.name}${p.years ? ` — ${ordinal(p.years)} death anniversary` : ''}` : `${p.name}${p.death ? ' — birth anniversary' : p.age ? ` — turns ${p.age}` : ''}`;
};
function groupCaption(g: DayGroup, handle: string, style: number) {
  const n = g.films.length + g.people.length;
  const list = Array.from({ length: n }, (_, i) => `${i + 1}. ${memberLine(g, i)}`);
  const ask = g.films.length ? ['Which one is your favourite? 👇', 'How many of these have you watched? Count in the comments 👇'][style % 2]
    : g.event === 'death' ? 'Their work lives on 🙏 Your favourite film of theirs? 👇' : ['Drop your wishes below 🎂👇', 'Whose film is your all-time favourite? 👇'][style % 2];
  const names = (g.films.length ? g.films.map(f => f.title) : g.people.map(p => p.name)).slice(0, 5).map(x => `#${tag(x)}`).join(' ');
  const lang = g.films[0]?.language || g.people[0]?.industry || '';
  const ind = INDUSTRY[lang] ? `#${tag(INDUSTRY[lang])}` : '';
  return [`${g.films.length ? '🎬' : g.event === 'death' ? '🕯️' : '🎂'} ${g.heading}`, '', ...list, '', ask, '', `Follow ${handle} for daily cinema stories`, `${names} ${ind} #OnThisDay #Cinema`.replace(/\s+/g, ' ').trim()].join('\n');
}
/** one slide per film / person, between a hook and a question */
function groupSlides(g: DayGroup, handle: string): ExtraSlide[] {
  const film = g.films.length > 0;
  const pic = (i: number) => film ? tmdbImg(g.films[i].backdropPath || g.films[i].posterPath, 'w780') : tmdbImg(g.people[i].images[0] || g.people[i].profile, 'h632');
  const posters = film ? g.films.map(f => ({ url: tmdbImg(f.posterPath, 'w500')!, label: f.title })).filter(x => x.url) : g.people.map(p => ({ url: tmdbImg(p.profile || p.images[0], 'h632')!, label: p.name })).filter(x => x.url);
  const n = g.films.length + g.people.length;
  const members = Array.from({ length: n }, (_, i) => {
    if (film) {
      const f = g.films[i];
      const story = (f.overview || '').trim();
      return slideOf({ label: `${i + 1}. ${f.title}`, heading: `${i + 1}. ${f.title.toUpperCase()}`, bg: pic(i), source: 'TMDB',
        body: story.length > 260 ? `${story.slice(0, 257).replace(/\s+\S*$/, '')}…` : story,
        bullets: [f.years ? `🎉 ${f.years} ${f.years === 1 ? 'year' : 'years'} today` : '', f.releaseDate ? `📅 ${f.kind === 'tv' ? 'First aired' : 'Released'} ${fmtDay(f.releaseDate)}` : '', f.people ? `🎬 ${f.kind === 'tv' ? 'Created by' : 'Directed by'} ${f.people.split(',')[0]}` : '', f.score ? `⭐ ${f.score.toFixed(1)} ${f.scoreSource || ''}`.trim() : ''].filter(Boolean) });
    }
    const p = g.people[i];
    const known = p.knownFor.slice(0, 3).map(k => `${k.title}${k.year ? ` (${k.year})` : ''}`);
    return slideOf({ label: `${i + 1}. ${p.name}`, heading: `${i + 1}. ${p.name.toUpperCase()}`, bg: pic(i), source: 'Wikidata · TMDB',
      bullets: [g.event === 'death' ? `🕯️ ${fmtDay(p.birth)} – ${fmtDay(p.death)}${p.years ? ` · ${ordinal(p.years)} death anniversary` : ''}` : p.death ? `🎂 Born ${fmtDay(p.birth)} · birth anniversary` : `🎂 Turns ${p.age} today`,
        p.occupations.length ? `⭐ ${p.occupations.slice(0, 3).join(' • ')}` : '', known.length ? `🎬 ${known.join(', ')}` : ''].filter(Boolean) });
  });
  return [
    slideOf({ label: 'Hook', heading: g.kicker, big: true, gallery: posters.slice(0, 6), body: g.heading, bodyIdeas: [g.heading, film ? `${n} ${n === 1 ? 'title' : 'titles'}. One date.` : `${n} names. One day.`] }),
    ...members,
    slideOf({ label: 'Your question', heading: 'TELL US', big: true, body: film ? 'Which one is your favourite? 👇' : g.event === 'death' ? 'Your favourite film of theirs? 👇' : 'Drop your wishes below 🎂👇',
      bodyIdeas: film ? ['Which one is your favourite? 👇', 'How many have you watched? 👇', 'Rank them in the comments 👇'] : ['Whose film is your favourite? 👇', 'Drop your wishes below 🎂👇', 'Tag a fan 👇'] }),
    slideOf({ label: 'End slide', heading: 'FOLLOW FOR MORE', big: true, body: `Follow ${handle} for daily cinema stories 🎬` }),
  ];
}

function defaults(s: OneSubject) {
  if (s.type === 'film') {
    const f = s.film;
    return {
      kicker: f.years ? `${f.years} ${f.years === 1 ? 'YEAR' : 'YEARS'} OF` : 'ON THIS DAY',
      title: f.title,
      sub: `${f.kind === 'tv' ? 'First aired' : 'Released'} ${fmtDay(f.releaseDate)}`,
      line: [f.people ? `${f.kind === 'tv' ? 'Created by' : 'Directed by'} ${f.people.split(',')[0]}` : '', f.score ? `★ ${f.score.toFixed(1)} ${f.scoreSource || ''}`.trim() : ''].filter(Boolean).join('  •  '),
    };
  }
  const p = s.person;
  const known = p.knownFor.slice(0, 3).map(k => k.title).join(', ');
  if (s.type === 'birth') {
    return {
      kicker: p.death ? 'BIRTH ANNIVERSARY' : 'HAPPY BIRTHDAY',
      title: p.name,
      sub: p.death ? `Born ${fmtDay(p.birth)} · would have turned ${p.age}` : `Turns ${p.age} today`,
      line: known ? `Known for ${known}` : p.occupations.join(' · '),
    };
  }
  return {
    kicker: 'REMEMBERING',
    title: p.name,
    sub: `${p.birth?.slice(0, 4) || ''} – ${p.death?.slice(0, 4) || ''}`.trim().replace(/^– /, ''),
    line: p.years ? `${ordinal(p.years)} death anniversary${known ? ` · ${known}` : ''}` : known,
  };
}

/** Fact lines for the caption (Wikidata / TMDB) — empty without facts. */
function factLines(s: OneSubject, f: DayFacts | null | undefined): string[] {
  if (!f) return [];
  const top = f.awards.slice(0, 3).map(a => `${a.name}${a.year ? ` (${a.year})` : ''}`);
  if (s.type === 'film') return [
    top.length ? `🏆 ${top.join(', ')}${f.awards.length > 3 ? ` + ${f.awards.length - 3} more` : ''}` : '',
    f.boxOffice ? `🎟 Box office: ${f.boxOffice}${f.budget ? ` (budget ${f.budget})` : ''}` : '',
    f.cast.length ? `⭐ ${f.cast.slice(0, 3).map(c => c.name).join(', ')}` : '',
  ].filter(Boolean);
  return [
    f.debut ? `🎬 Debut: ${f.debut.title} (${f.debut.year})${f.credits ? ` · ${f.credits} films & series since` : ''}` : '',
    top.length ? `🏆 ${top.join(', ')}${f.awards.length > 3 ? ` + ${f.awards.length - 3} more` : ''}` : '',
  ].filter(Boolean);
}

function captionFor(s: OneSubject, handle: string, style: number, facts?: DayFacts | null) {
  const extra = factLines(s, facts);
  if (s.type === 'film') {
    const f = s.film;
    const y = f.years || 0;
    const ind = INDUSTRY[f.language || ''] || langName(f.language) || '';
    const lines = [
      [`🎬 ${y} ${y === 1 ? 'year' : 'years'} of ${f.title}!`, `${f.kind === 'tv' ? 'First aired' : 'Released'} on ${fmtDay(f.releaseDate)}.`, f.people ? `${f.kind === 'tv' ? 'Created by' : 'Directed by'} ${f.people.split(',')[0]}.` : '', '', `Where were you when you first watched it? 👇`],
      [`On this day in ${f.year}, ${f.title} hit ${f.kind === 'tv' ? 'screens' : 'theatres'} 🍿`, '', `${y} years later — still on your rewatch list? Rate it 1–10 in the comments!`],
    ][style % 2];
    return [...lines, ...(extra.length ? ['', ...extra] : []), '', `Follow ${handle} for more`, `#${tag(f.title)} #${y}YearsOf${tag(f.title)} ${ind ? `#${tag(ind)}` : ''} #OnThisDay #Cinema`.replace(/\s+/g, ' ').trim()].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
  }
  const p = s.person;
  const known = p.knownFor.slice(0, 3).map(k => `${k.title} (${k.year})`).join(', ');
  const ind = INDUSTRY[p.industry || ''] || '';
  const role = p.occupations[0]?.toLowerCase() || 'artist';
  const lines = s.type === 'birth'
    ? p.death
      ? [`Remembering ${p.name} on their birth anniversary 🙏`, `Born ${fmtDay(p.birth)}.`, known ? `Forever remembered for ${known}.` : '']
      : [
          [`🎂 Happy Birthday, ${p.name}!`, `Turning ${p.age} today.`, known ? `Favourite performance? ${known} — tell us 👇` : 'Drop your wishes 👇'],
          [`Wishing the wonderful ${role} ${p.name} a very happy birthday! 🎉`, known ? `From ${known} — which one is your favourite?` : '', 'Comment your wishes 👇'],
        ][style % 2]
    : [`Remembering ${p.name} 🕯️`, `${fmtDay(p.birth)} – ${fmtDay(p.death)}${p.years ? ` · ${ordinal(p.years)} death anniversary` : ''}.`, known ? `Their work lives on — ${known}.` : ''];
  const tags = s.type === 'birth' && !p.death ? `#HappyBirthday${tag(p.name)} #HBD${tag(p.name)}` : `#Remembering${tag(p.name)} #${tag(p.name)}`;
  return [...lines.filter(Boolean), ...(extra.length ? ['', ...extra] : []), '', `Follow ${handle} for more`, `${tags} ${ind ? `#${tag(ind)}` : ''} #OnThisDay #Cinema`.replace(/\s+/g, ' ').trim()].join('\n');
}

/**
 * The carousel after the cover — the same kinds of slides the movie carousels have: a hook, the story,
 * facts, awards, box office, cast and pictures, your take, a question and an end slide.
 * Facts (Wikidata / Wikipedia / TMDB) start filled in and carry their source; what to highlight and what to
 * say is yours — it starts empty with ideas to click. Slides cycle through different pictures.
 */
function slidesFor(s: OneSubject, facts: DayFacts | null, handle: string): ExtraSlide[] {
  const still = (facts?.pictures || []).filter(p => p.kind === 'still').map(p => tmdbImg(p.path, 'w780')!);
  const photos = (facts?.pictures || []).filter(p => p.kind === 'photo').map(p => tmdbImg(p.path, 'h632')!);
  // a person's post leads with their own photos (a film still may show someone else); a film's with its stills
  const bgs = s.type === 'film' ? [...still, ...photos] : [...photos, ...still];
  let k = 0;
  const nextBg = () => (bgs.length ? bgs[k++ % bgs.length] : null);
  const won = facts?.awards || [];
  const noms = facts?.nominations || [];
  const awardSlide = (name: string) => slideOf({
    label: 'Awards & honours', heading: 'AWARDS & HONOURS', source: 'Wikidata', bg: nextBg(),
    bullets: won.slice(0, 5).map(a => `🏆 ${awardLine(a)}`),
    ideas: [...won.slice(5).map(a => `🏆 ${awardLine(a)}`), ...noms.map(a => `🎖 Nominated: ${awardLine(a)}`), noms.length ? `🎖 ${noms.length} nominations` : '', won.length > 5 ? `🏆 ${won.length} awards in all` : ''],
    ask: facts ? `Wikidata lists no awards for ${name} — add your own facts or untick` : 'loading awards…',
  });
  const end = slideOf({ label: 'End slide', heading: 'FOLLOW FOR MORE', big: true, body: `Follow ${handle} for daily cinema stories 🎬`, bodyIdeas: [`Follow ${handle} for daily cinema stories 🎬`, 'Save this post 📌 Share it with a fan 📤', `More “On this day” every morning — ${handle}`] });

  if (s.type === 'film') {
    const f = s.film;
    const y = f.years || 0;
    const kindWord = f.kind === 'tv' ? 'series' : 'film';
    const story = (f.overview || '').trim();
    const cast = (facts?.cast || []).filter(c => c.photo).slice(0, 6);
    return [
      slideOf({ label: 'Hook', heading: y ? `${f.year} → ${f.year! + y}` : 'ON THIS DAY', big: true, bg: nextBg(),
        body: y ? `${y} years of ${f.title} 🎬` : `${f.title} 🎬`,
        bodyIdeas: [y ? `${y} years of ${f.title} 🎬` : '', y ? `${f.title} turns ${y} today 🎉` : '', `Do you remember watching ${f.title} for the first time?`, facts?.tagline ? `“${facts.tagline}”` : '',
          won.length ? `${won.length} award${won.length === 1 ? '' : 's'}. One ${kindWord}.${y ? ` ${y} years.` : ''}` : '', facts?.budget && facts?.boxOffice ? `Made for ${facts.budget}. Earned ${facts.boxOffice}.` : ''] }),
      slideOf({ label: 'The story (TMDB)', heading: 'THE STORY', source: 'TMDB', bg: nextBg(), body: story.length > 400 ? `${story.slice(0, 397).replace(/\s+\S*$/, '')}…` : story, ask: 'TMDB has no story — write one or untick' }),
      slideOf({ label: 'The details', heading: 'THE DETAILS', source: 'TMDB', bg: nextBg(), bullets: [
        f.releaseDate ? `📅 ${f.kind === 'tv' ? 'First aired' : 'Released'} ${fmtDay(f.releaseDate)}` : '',
        f.language ? `🗣 ${langName(f.language) || f.language}` : '',
        f.genres ? `🎭 ${f.genres.split(',').slice(0, 3).map(x => x.trim()).join(' • ')}` : '',
        facts?.runtime ? `⏱ ${Math.floor(facts.runtime / 60)}h ${String(facts.runtime % 60).padStart(2, '0')}m` : '',
        f.score ? `⭐ ${f.score.toFixed(1)} ${f.scoreSource || ''}`.trim() : '',
        facts?.basedOn && facts.basedOn.toLowerCase() !== f.title.toLowerCase() ? `📖 Based on ${facts.basedOn}` : facts?.basedOn ? '📖 Based on the book of the same name' : '',
      ].filter(Boolean) }),
      slideOf({ label: 'Cast (with photos)', heading: 'THE CAST', source: 'TMDB', gallery: cast.map(c => ({ url: tmdbImg(c.photo, 'h632')!, label: c.character ? `${c.name} as ${c.character}` : c.name })), ask: facts ? 'no cast photos on TMDB — add pictures or untick' : 'loading cast…' }),
      slideOf({ label: 'Behind the camera', heading: 'BEHIND THE CAMERA', source: 'TMDB', bg: nextBg(),
        bullets: (facts?.crew || []).slice(0, 5).map(c => `${c.job === 'Director' ? '🎬' : c.job === 'Music' ? '🎵' : c.job === 'Cinematography' ? '🎥' : '✍️'} ${c.job}: ${c.name}`),
        ideas: f.people ? [`🎬 ${f.kind === 'tv' ? 'Created by' : 'Directed by'} ${f.people.split(',')[0]}`] : [], ask: facts ? 'no crew on TMDB — untick' : 'loading…' }),
      awardSlide(f.title),
      slideOf({ label: 'Box office', heading: 'BOX OFFICE', source: 'Wikidata', bg: nextBg(),
        bullets: [facts?.budget ? `💰 Budget: ${facts.budget}` : '', facts?.boxOffice ? `🎟 Box office: ${facts.boxOffice}` : ''].filter(Boolean),
        ask: facts ? 'Wikidata has no box office figures — left out' : 'loading…' }),
      slideOf({ label: 'In pictures', heading: 'IN PICTURES', gallery: still.slice(0, 4).map(u => ({ url: u, label: '' })), ask: facts ? 'add stills with the picture icon' : 'loading pictures…' }),
      slideOf({ label: 'Did you know? (you pick)', heading: 'DID YOU KNOW?', source: facts?.bio ? 'Wikipedia' : undefined, bg: nextBg(), ask: 'pick a fact below — or untick',
        ideas: [...(facts?.bio?.text.match(/[^.!?]+[.!?]+/g) || []).map(x => x.trim()), facts?.tagline ? `Its tagline: “${facts.tagline}”` : '', noms.length ? `It got ${noms.length} nominations` : ''] }),
      slideOf({ label: 'Why it still matters (your take)', heading: y ? `${y} YEARS LATER` : 'WHY IT STILL MATTERS', bg: nextBg(), ask: 'your take: what made it special — or untick',
        ideas: ['Still on our rewatch list', 'The songs are still on repeat', 'A cult classic now', 'Way ahead of its time', 'The dialogues are still everywhere'] }),
      slideOf({ label: 'Your question', heading: 'TELL US', big: true, bg: nextBg(), body: 'Where were you when you first watched it? 👇', bodyIdeas: ['Where were you when you first watched it? 👇', 'Rate it 1–10 in the comments 👇', 'Favourite scene? Tell us 👇', 'Theatre memory? Share it 👇'] }),
      end,
    ];
  }
  const p = s.person;
  const alive = s.type === 'birth' && !p.death;
  const role = p.occupations[0]?.toLowerCase() || 'artist';
  return [
    slideOf({ label: 'Hook', heading: alive ? 'HAPPY BIRTHDAY' : s.type === 'birth' ? 'BIRTH ANNIVERSARY' : 'REMEMBERING', big: true, bg: nextBg(),
      body: alive ? `Happy Birthday, ${p.name}! 🎂` : `Remembering ${p.name} 🕯️`,
      bodyIdeas: [alive ? `Happy Birthday, ${p.name}! 🎂` : `Remembering ${p.name} 🕯️`,
        facts?.credits && won.length ? `${facts.credits}+ titles. ${won.length} award${won.length === 1 ? '' : 's'}. One ${role}.` : '',
        facts?.debut ? `From ${facts.debut.title} (${facts.debut.year}) to today` : '',
        alive && p.age ? `${p.age} today — and still going strong` : '',
        `Can you name 5 films of ${p.name}? 👇`] }),
    slideOf({ label: 'Who they are (Wikipedia)', heading: alive ? 'THE STORY SO FAR' : 'A LIFE IN CINEMA', source: 'Wikipedia', bg: nextBg(), body: facts?.bio?.text || '', ask: facts ? 'Wikipedia has no summary — write one or untick' : 'loading…' }),
    slideOf({ label: 'Life & career', heading: 'THE JOURNEY', source: 'Wikidata · TMDB', bg: nextBg(), bullets: [
      p.birth ? `🎂 Born ${fmtDay(p.birth)}${facts?.birthplace ? ` in ${facts.birthplace}` : ''}` : '',
      p.death ? `🕯️ Passed away ${fmtDay(p.death)}${p.ageAtDeath ? ` (aged ${p.ageAtDeath})` : ''}` : '',
      facts?.debut ? `🎬 Debut: ${facts.debut.title} (${facts.debut.year})` : '',
      facts?.credits ? `🎞 ${facts.credits} films & series` : '',
      p.occupations.length ? `⭐ ${p.occupations.slice(0, 3).join(' • ')}` : '',
    ].filter(Boolean) }),
    awardSlide(p.name),
    slideOf({ label: 'Known for (you pick)', heading: 'KNOWN FOR', bg: nextBg(), ask: 'pick their films below', ideas: p.knownFor.map(k => `${k.title}${k.year ? ` (${k.year})` : ''}${k.role ? ` — ${k.role}` : ''}`) }),
    slideOf({ label: 'Films (posters, you pick)', heading: 'THE FILMS', gallery: [], ask: 'pick posters with the picture icon' }),
    slideOf({ label: 'In pictures', heading: 'IN PICTURES', gallery: photos.slice(0, 4).map(u => ({ url: u, label: '' })), ask: facts ? 'add pictures with the picture icon' : 'loading pictures…' }),
    slideOf({ label: 'Did you know? (you pick)', heading: 'DID YOU KNOW?', source: facts?.bio ? 'Wikipedia' : undefined, bg: nextBg(), ask: 'pick a fact below — or untick',
      ideas: [...(facts?.bio?.text.match(/[^.!?]+[.!?]+/g) || []).map(x => x.trim()), facts?.birthplace ? `Born in ${facts.birthplace}` : '', noms.length ? `${noms.length} award nominations` : ''] }),
    slideOf({ label: alive ? 'Your wish' : 'Your tribute', heading: alive ? 'HAPPY BIRTHDAY' : 'REMEMBERING', big: true, bg: nextBg(), ask: 'write your message — or untick',
      bodyIdeas: alive ? ['Wishing you many more blockbusters! 🎉', 'Thank you for the memories 🙏', 'Drop your wishes below 👇'] : ['Their work lives on 🙏', 'Gone, but never forgotten 🕯️', 'Thank you for the memories 🙏'] }),
    slideOf({ label: 'Your question', heading: 'TELL US', big: true, bg: nextBg(), body: 'Your favourite film of theirs? 👇', bodyIdeas: ['Your favourite film of theirs? 👇', `Your favourite ${p.name} film? 👇`, 'Favourite scene? Tell us 👇', 'Which role do you love most? 👇'] }),
    end,
  ];
}

export function DayPostMaker({ subject: input, date, handle, onClose }: { subject: DaySubject; date: string; handle: string; onClose: () => void }) {
  const group = input.type === 'group' ? input : null;
  const subject: OneSubject = useMemo(() => (input.type === 'group' ? leadOf(input) : input), [input]);
  const d0 = useMemo(() => (group ? { kicker: group.kicker, title: group.heading, sub: group.sub, line: '' } : defaults(subject)), [group, subject]);
  const [kicker, setKicker] = useState(d0.kicker);
  const [title, setTitle] = useState(d0.title);
  const [sub, setSub] = useState(d0.sub);
  const [line, setLine] = useState(d0.line);
  const [show, setShow] = useState({ kicker: true, sub: true, line: true, handle: true, date: true });
  const images = useMemo(() => {
    if (group) return [...new Set((group.films.length ? group.films.flatMap(f => [f.backdropPath && tmdbImg(f.backdropPath, 'w780'), f.posterPath && tmdbImg(f.posterPath, 'w780')]) : group.people.flatMap(p => [p.profile && tmdbImg(p.profile, 'h632'), ...p.images.slice(0, 2).map(i => tmdbImg(i, 'h632'))])).filter(Boolean) as string[])];
    if (subject.type === 'film') return [subject.film.backdropPath && tmdbImg(subject.film.backdropPath, 'w780'), subject.film.posterPath && tmdbImg(subject.film.posterPath, 'w780')].filter(Boolean) as string[];
    const p = subject.person;
    return [...new Set([...p.images.map(i => tmdbImg(i, 'h632')!), ...p.knownFor.flatMap(k => [k.backdrop && tmdbImg(k.backdrop, 'w780'), k.poster && tmdbImg(k.poster, 'w500')]).filter(Boolean) as string[]])];
  }, [subject, group]);
  const [img, setImg] = useState<string | null>(images[0] || null);
  /** one picture, or a carousel (cover + story / details / pictures / your words) */
  const [format, setFormat] = useState<'single' | 'carousel'>('carousel');
  const carousel = format === 'carousel';
  const [capStyle, setCapStyle] = useState(0);
  const [caption, setCaption] = useState(() => (group ? groupCaption(group, handle, 0) : captionFor(subject, handle, 0)));
  const captionEdited = useRef(false);
  const capStyleRef = useRef(0);
  const [slides, setSlidesRaw] = useState<ExtraSlide[]>(() => (group ? groupSlides(group, handle) : slidesFor(subject, null, handle)));
  /** once you've changed a slide, arriving facts only fill slides you haven't touched */
  const touched = useRef(false);
  const setSlides = (v: ExtraSlide[]) => { touched.current = true; setSlidesRaw(v); };
  const [facts, setFacts] = useState<DayFacts | null>(null);
  const [factsErr, setFactsErr] = useState<string | null>(null);
  useEffect(() => {
    // a group post: its slides are made from the list itself (no facts to wait for)
    if (group) return;
    let stop = false;
    const q = subject.type === 'film'
      ? { type: 'film' as const, kind: subject.film.kind, tmdbId: subject.film.tmdbId, imdbId: subject.film.imdbId }
      : { type: 'person' as const, qid: subject.person.wikidataId, tmdbId: subject.person.tmdbId };
    onThisDayApi.facts(q).then(f => {
      if (stop) return;
      setFacts(f);
      if (!captionEdited.current) setCaption(captionFor(subject, handle, capStyleRef.current, f));
      const fresh = slidesFor(subject, f, handle);
      // untouched: take the full set; touched: refresh only the slides still empty, keep yours
      setSlidesRaw(cur => (!touched.current ? fresh : cur.map(x => { const n = fresh.find(y => y.label === x.label); return n && !slideFilled(x) ? { ...n, id: x.id, on: x.on } : x; })));
    }, (e: Error) => { if (!stop) setFactsErr(e.message); });
    return () => { stop = true; };
  }, [subject, handle, group]);
  const extraRender = useRef<(() => Promise<Blob[]>) | null>(null);
  const shownSlides = carousel ? filledSlides(slides) : [];
  const total = 1 + shownSlides.length;
  /** pictures for photo slides (TMDB): the film's, or the person's photos and their films' stills */
  const pictures = useMemo(() => group ? images.map(u => ({ url: u, label: '' })) : subject.type === 'film'
    ? images.map((u, i) => ({ url: u, label: i === 0 && subject.film.backdropPath ? 'Still' : 'Poster' }))
    : [...subject.person.images.map(i => ({ url: tmdbImg(i, 'h632')!, label: subject.person.name })), ...subject.person.knownFor.flatMap(k => [k.backdrop ? { url: tmdbImg(k.backdrop, 'w780')!, label: k.title } : null, k.poster ? { url: tmdbImg(k.poster, 'w500')!, label: `${k.title} poster` } : null]).filter(Boolean) as Array<{ url: string; label: string }>],
  [subject, images, group]);
  const allPictures = [...pictures, ...(facts?.pictures || []).map(p => ({ url: tmdbImg(p.path, p.kind === 'photo' ? 'h632' : 'w780')!, label: p.label })), ...(facts?.cast || []).filter(c => c.photo).map(c => ({ url: tmdbImg(c.photo, 'h632')!, label: c.name }))]
    .filter((x, i, all) => all.findIndex(y => y.url === x.url) === i);
  /** trailers to cut clips from in the Reel: the film, or the person's best-known films */
  const trailerTitles = group?.films.length ? group.films.map(f => ({ tmdbId: f.tmdbId, kind: f.kind, title: f.title, year: f.year, language: f.language }))
    : group ? group.people.flatMap(p => p.knownFor.slice(0, 1)).map(k => ({ tmdbId: k.tmdbId, kind: k.kind, title: k.title, year: k.year, language: k.language }))
    : subject.type === 'film'
    ? [{ tmdbId: subject.film.tmdbId, kind: subject.film.kind, title: subject.film.title, year: subject.film.year, language: subject.film.language }]
    : subject.person.knownFor.slice(0, 5).map(k => ({ tmdbId: k.tmdbId, kind: k.kind, title: k.title, year: k.year, language: k.language }));
  const [layout, setLayout] = useState<'full' | 'split'>('full');
  /** drawing it for a Reel: the picture fills the tall screen, the text keeps its place in the middle */
  const [tall, setTall] = useState(false);
  const [posY, setPosY] = useState(subject.type === 'film' ? 50 : 20);
  const [zoom, setZoom] = useState(1);
  const [bw, setBw] = useState(subject.type === 'death' || (subject.type === 'birth' && !!subject.person.death));
  const [themeId, setThemeId] = useState(() => (freshEveryPost() ? surpriseTheme(subject.type === 'death' ? 'Black & white' : null).id : subject.type === 'film' ? 'brand' : subject.type === 'death' ? 'drama' : 'romance'));
  const theme = presetById(themeId) || THEME_PRESETS[0];
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  /** the Reel maker, opened for Instagram / YouTube Short / YouTube video */
  const [reel, setReel] = useState<false | { target: ReelTarget }>(false);
  // ── this section's own cover library (~100 covers) — the post becomes that cover when you pick one ──
  const [lib, setLib] = useState<CoverChoice | null>(null);
  const [libOpen, setLibOpen] = useState(false);
  const libSpec = specById('onthisday', lib?.spec);
  const coverContent: CoverContent = {
    kicker: show.kicker ? kicker : '', headline: lib?.headline || title, sub: show.sub ? sub : '',
    images: [img, ...images.filter(u => u !== img)].filter(Boolean).slice(0, 4).map(u => proxied(u)!),
    name: group ? group.heading : subject.type === 'film' ? subject.film.title : subject.person.name,
    title: group ? null : subject.type === 'film' ? subject.film.title : null,
    years: (group ? (group.films.every(f => f.years === group.films[0]?.years) ? group.films[0]?.years : null) : subject.type === 'film' ? subject.film.years : subject.person.years) || null,
    // the day and month only — the weekday of the original year would be wrong for today
    ...(() => { const p = dateParts(show.date ? (subject.type === 'film' ? subject.film.releaseDate : subject.type === 'death' ? subject.person.death : subject.person.birth) : null); return { ...p, date: p.day && p.month ? `${p.day} ${p.month}` : null }; })(),
    handle: show.handle ? handle : '', stickers: lib?.stickers,
  };
  const key = subjectKey(input);
  const [checked, setChecked] = useState(() => !!loadChecked()[`${date}|${key}`]);
  const ref = useRef<HTMLDivElement>(null);
  /** your own separate cover picture */
  const ownCover: PersonalCtx = {
    key: `day:${date}|${key}`, section: 'onthisday', title, kicker, titles: group ? [...group.films.map(f => f.title), ...group.people.map(p => p.name)] : [subject.type === 'film' ? subject.film.title : subject.person.name],
    images: [img, ...allPictures.map(p => p.url)].slice(0, 24), solemn: subject.type === 'death',
  };

  const toggleChecked = (v: boolean) => {
    const all = loadChecked();
    if (v) all[`${date}|${key}`] = new Date().toISOString();
    else delete all[`${date}|${key}`];
    saveChecked(all);
    setChecked(v);
  };

  const render = async (h = H): Promise<Blob> => {
    if (!ref.current) throw new Error('Preview not ready');
    const opts = { width: W, height: h, pixelRatio: 1, includeQueryParams: true, quality: 0.95 };
    await toJpeg(ref.current, opts).catch(() => null);
    return (await fetch(await toJpeg(ref.current, opts))).blob();
  };
  const extras = async () => (carousel && extraRender.current ? extraRender.current() : []);
  const renderAll = async (): Promise<Blob[]> => [await render(), ...(await extras())];
  const renderForReel = async (): Promise<Blob[]> => {
    if (layout !== 'full' || libSpec) return renderAll();
    setTall(true);
    await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 150))));
    let main: Blob;
    try { main = await render(1920); } finally { setTall(false); }
    return [main, ...(await extras())];
  };
  const download = async () => {
    setBusy(true);
    setErr(null);
    try {
      const bs = await renderAll();
      bs.forEach((b, i) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(b);
        a.download = `${title.replace(/[^\w]+/g, '-').toLowerCase()}-${date}${bs.length > 1 ? `-${i + 1}` : ''}.jpg`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'The picture couldn’t be loaded — pick another one.');
    } finally {
      setBusy(false);
    }
  };

  const tSize = title.length > 26 ? 78 : title.length > 16 ? 96 : 118;
  const imgStyle: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'cover', objectPosition: `50% ${posY}%`, transform: `scale(${zoom})`, transformOrigin: `50% ${posY}%`, filter: bw ? 'grayscale(1) contrast(1.05)' : 'none' };
  const texts = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, textAlign: 'center', alignItems: 'center' }}>
      {show.kicker && kicker && <div style={{ fontFamily: theme.bodyFont, fontSize: 34, letterSpacing: 8, fontWeight: 700, color: theme.accent }}>{kicker}</div>}
      <div style={{ ...titleStyle(theme, tSize), maxWidth: 960 }}>{title}</div>
      {show.sub && sub && <div style={{ fontFamily: theme.bodyFont, fontSize: 40, fontWeight: 600, color: theme.text }}>{sub}</div>}
      {show.line && line && <div style={{ fontFamily: theme.bodyFont, fontSize: 30, color: theme.text, opacity: 0.8, maxWidth: 940, lineHeight: 1.3 }}>{line}</div>}
    </div>
  );
  const pad = tall ? (1920 - H) / 2 : 0;
  const footer = (show.handle || show.date) && (
    <div style={{ position: 'absolute', left: 48, right: 48, bottom: 36 + pad, display: 'flex', justifyContent: 'space-between', fontFamily: theme.bodyFont, fontSize: 28, fontWeight: 700, color: theme.text, opacity: 0.9 }}>
      <span style={{ color: theme.accent }}>{show.handle ? handle : ''}</span>
      <span>{show.date ? fmtDay(date, false).toUpperCase() : ''}</span>
    </div>
  );

  const sel = 'rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-xs';
  const field = (label: string, k: keyof typeof show | null, v: string, set: (s: string) => void) => (
    <label className="flex items-center gap-2 text-xs">
      {k ? <input type="checkbox" checked={show[k]} onChange={e => setShow(s => ({ ...s, [k]: e.target.checked }))} /> : <span className="w-[13px]" />}
      <span className="w-16 text-slate-400">{label}</span>
      <input value={v} onChange={e => set(e.target.value)} className={`${sel} flex-1 min-w-0`} />
    </label>
  );
  /** what the script writer gets: every film or person of the post, with their facts */
  const scriptSubject: ScriptSubject = useMemo(() => {
    const fs = group ? group.films : subject.type === 'film' ? [subject.film] : [];
    const ps = group ? group.people : subject.type === 'film' ? [] : [subject.person];
    const event = group ? group.event : subject.type;
    return {
      topic: event === 'film' ? 'anniversary' : event === 'death' ? 'remembering' : 'birthday', heading: title, date: fmtDay(date, false),
      films: fs.map(f => ({ title: f.title, year: f.year, language: langName(f.language) || f.language, genres: f.genres, overview: f.overview, years: f.years, tmdbId: f.tmdbId, kind: f.kind })),
      people: ps.map(p => ({ name: p.name, role: p.occupations[0] || null, age: p.death ? null : p.age, years: p.years, died: p.death, born: p.birth, knownFor: p.knownFor.slice(0, 5).map(k => `${k.title}${k.year ? ` (${k.year})` : ''}${k.role ? ` as ${k.role}` : ''}`) })),
    };
  }, [group, subject, title, date]);
  const checkReason = checked ? null : 'Tick “I’ve checked the facts” to send it to your phone.';
  const checks = group ? (group.films.length ? group.films.map(f => `${f.title}: ${fmtDay(f.releaseDate)}${f.dateConfirmed === false ? ' ⚠ Wikidata lists another date' : f.dateConfirmed ? ' ✓ Wikidata agrees' : ''}`) : group.people.map(p => `${p.name}: ${fmtDay(group.event === 'death' ? p.death : p.birth)}${p.sourcesAgree === false ? ' ⚠ TMDB disagrees' : p.sourcesAgree ? ' ✓ TMDB agrees' : ''}`))
    : subject.type === 'film'
    ? [`TMDB date: ${fmtDay(subject.film.releaseDate)}`, subject.film.dateConfirmed === true ? '✓ Wikidata lists the same date' : subject.film.dateConfirmed === false ? `⚠ Wikidata lists ${subject.film.otherDates.map(x => fmtDay(x)).join(', ')} — not this day` : 'Not cross-checked', subject.film.indiaDate ? `India release (Wikidata): ${fmtDay(subject.film.indiaDate)}` : '']
    : [`${subject.type === 'birth' ? 'Born' : 'Died'} (Wikidata): ${fmtDay(subject.type === 'birth' ? subject.person.birth : subject.person.death)}`, subject.person.sourcesAgree === true ? '✓ TMDB agrees' : subject.person.sourcesAgree === false ? `⚠ TMDB says ${fmtDay(subject.type === 'birth' ? subject.person.tmdbBirth : subject.person.tmdbDeath)}` : 'TMDB has no date to compare'];

  return (
    <Overlay>
    <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto overscroll-contain bg-black/70 p-4">
      <div className="w-full max-w-6xl rounded-xl border border-slate-700 bg-slate-900 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold text-white">Make a post — {title}</h2>
          <button onClick={onClose} className="ml-auto p-1 text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
          <div className="space-y-3 text-sm">
            <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-1 text-xs w-fit">
              {(['carousel', 'single'] as const).map(f => (
                <button key={f} onClick={() => setFormat(f)} className={`rounded-md px-3 py-1.5 font-semibold ${format === f ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}>{f === 'carousel' ? '🎠 Carousel' : '🖼 One picture'}</button>
              ))}
            </div>
            <section className="space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">{carousel ? 'Cover (slide 1)' : 'Text on the picture'}</h3>
              {field('Top line', 'kicker', kicker, setKicker)}
              {field('Name', null, title, setTitle)}
              {field('Line 2', 'sub', sub, setSub)}
              {field('Line 3', 'line', line, setLine)}
              <div className="flex gap-4 pl-[21px] text-xs text-slate-300">
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={show.handle} onChange={e => setShow(s => ({ ...s, handle: e.target.checked }))} /> Handle</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={show.date} onChange={e => setShow(s => ({ ...s, date: e.target.checked }))} /> Date</label>
              </div>
            </section>
            <section className="space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Picture</h3>
              {images.length ? (
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {images.map(u => (
                    <button key={u} onClick={() => setImg(u)} className={`shrink-0 rounded-md overflow-hidden border-2 ${img === u ? 'border-indigo-500' : 'border-transparent'}`}>
                      <img src={u} alt="" className="h-20 w-auto object-cover" />
                    </button>
                  ))}
                </div>
              ) : <p className="text-xs text-amber-400">No pictures found on TMDB — the post will use the theme background.</p>}
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                <select value={layout} onChange={e => setLayout(e.target.value as 'full' | 'split')} className={sel}><option value="split">Picture top, text below</option><option value="full">Full picture, text on top</option></select>
                <label className="flex items-center gap-1.5">Position <input type="range" min={0} max={100} value={posY} onChange={e => setPosY(+e.target.value)} /></label>
                <label className="flex items-center gap-1.5">Zoom <input type="range" min={1} max={1.8} step={0.05} value={zoom} onChange={e => setZoom(+e.target.value)} /></label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={bw} onChange={e => setBw(e.target.checked)} /> Black &amp; white</label>
                <select value={themeId} onChange={e => { setThemeId(e.target.value); rememberTheme(e.target.value); }} className={sel}>
                  <optgroup label="Classic">{THEME_PRESETS.map(t => <option key={t.id} value={t.id}>{t.emoji} {t.name}</option>)}</optgroup>
                  {THEME_CATEGORIES.map(c => (
                  <optgroup key={c} label={c}>{THEME_LIBRARY.filter(t => t.category === c).map(t => <option key={t.id} value={t.id}>{t.emoji} {t.name}</option>)}</optgroup>
                ))}
                </select>
                <button onClick={() => { const t = surpriseTheme(); setThemeId(t.id); rememberTheme(t.id); }} className="rounded-md bg-gradient-to-r from-fuchsia-600 to-indigo-600 px-2 py-1 text-white">🎲 Surprise</button>
              </div>
            </section>
            {carousel && (
              <section className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Slides 2+ — tick, write, click ideas in, add pictures (empty slides are left out)</h3>
                <p className="text-[11px] text-slate-400">{group ? `One slide for each of the ${group.films.length + group.people.length}, from TMDB and Wikidata. Untick any you don’t want.` : facts ? `Facts from ${facts.sources.join(', ') || 'no source found'} — ${facts.awards.length} award${facts.awards.length === 1 ? '' : 's'}, ${facts.nominations.length} nomination${facts.nominations.length === 1 ? '' : 's'}, ${allPictures.length} pictures. Check them before posting.` : factsErr ? `Couldn’t load facts (${factsErr}) — the slides still work with what TMDB gave.` : 'Loading awards, career facts and pictures (Wikidata, Wikipedia, TMDB)…'}</p>
                <ExtraSlidesEditor slides={slides} onChange={setSlides} pictures={allPictures} />
              </section>
            )}
            <section className="space-y-1.5">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Caption</h3>
                <button onClick={() => { const n = capStyle + 1; setCapStyle(n); capStyleRef.current = n; captionEdited.current = false; setCaption(group ? groupCaption(group, handle, n) : captionFor(subject, handle, n, facts)); }} className="text-xs text-indigo-300 hover:text-white">Another style</button>
                <button onClick={() => { navigator.clipboard.writeText(caption); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="ml-auto flex items-center gap-1 text-xs text-slate-300 hover:text-white">{copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} Copy</button>
              </div>
              <textarea value={caption} onChange={e => { captionEdited.current = true; setCaption(e.target.value); }} rows={7} className="w-full rounded-md bg-slate-950 border border-slate-700 p-2 text-xs text-slate-200" />
            </section>
            <ScriptPanel subject={scriptSubject} handle={handle} onCaption={c => { captionEdited.current = true; setCaption(c); }} />
            <section className="rounded-lg border border-slate-700 bg-slate-950/60 p-2.5 space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Check the facts</h3>
              <ul className="text-xs text-slate-300 space-y-0.5">{checks.filter(Boolean).map(f => <li key={f} className={f.startsWith('⚠') ? 'text-amber-400' : ''}>{f}</li>)}</ul>
              <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={checked} onChange={e => toggleChecked(e.target.checked)} /> I’ve checked the facts (date, age, films)</label>
            </section>
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => setLibOpen(true)} className="flex items-center gap-1.5 rounded-md bg-gradient-to-r from-fuchsia-600 to-indigo-600 px-3 py-2 font-semibold text-white" title="Covers made for this section only">🎨 Cover library{libSpec ? ` · ${libSpec.name}` : ''}</button>
              {libSpec && <button onClick={() => setLib(null)} className="text-xs text-slate-400 underline hover:text-white">my own design</button>}
              <button onClick={download} disabled={busy} className="flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 px-3 py-2 text-white">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Download JPEG</button>
              <PlatformBar onVideo={t => setReel({ target: t })} carouselAnchor="ig-share-day" carouselLabel="Post" note={checked ? null : 'You can make everything now. Check the facts before you post.'} />
              <div id="ig-share-day"><InstagramPublish cover={ownCover} renderImages={renderAll} caption={caption} kind={`onthisday-${subject.type}${carousel ? '-carousel' : ''}`} releaseId={key} checkReason={checkReason} /></div>
            </div>
            {err && <p className="text-xs text-amber-400">{err}</p>}
          </div>

          <div className="lg:sticky lg:top-4 self-start space-y-2" style={{ width: W * SCALE }}>
            <div style={{ width: W * SCALE, height: H * SCALE }}>
            <div style={{ transform: `scale(${SCALE})`, transformOrigin: 'top left', width: W, height: H }}>
              <div ref={ref} style={{ width: W, height: H + 2 * pad, position: 'relative', overflow: 'hidden', background: frameBackground(theme) }}>
                {libSpec && <div style={{ position: 'absolute', inset: 0, zIndex: 50 }}><CoverArt spec={libSpec} domain={DOMAINS.onthisday} c={coverContent} /></div>}
                {layout === 'full' ? (
                  <>
                    {img && <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}><img src={proxied(img)!} alt="" crossOrigin="anonymous" style={imgStyle} /></div>}
                    <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, transparent ${tall ? 36 : 30}%, ${theme.bg[1]}dd ${tall ? 63 : 68}%, ${theme.bg[1]} ${tall ? 85 : 100}%)` }} />
                    <div style={{ position: 'absolute', left: 48, right: 48, bottom: 120 + pad }}>{texts}</div>
                  </>
                ) : (
                  <>
                    {img && <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 860, overflow: 'hidden' }}><img src={proxied(img)!} alt="" crossOrigin="anonymous" style={imgStyle} /></div>}
                    <div style={{ position: 'absolute', left: 0, right: 0, top: 640, height: 220, background: `linear-gradient(180deg, transparent, ${theme.bg[0]})` }} />
                    <div style={{ position: 'absolute', left: 48, right: 48, top: 880, bottom: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{texts}</div>
                  </>
                )}
                {textureLayers(theme).map((s, i) => <div key={i} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...s }} />)}
                {footer}
              </div>
            </div>
            </div>
            {carousel && <ExtraSlidesPreview slides={slides} theme={theme} handle={show.handle ? handle : ''} bw={bw} renderRef={extraRender} total={total} />}
            {carousel && <p className="text-[11px] text-slate-500">{total} slide{total === 1 ? '' : 's'} · empty slides are left out</p>}
          </div>
        </div>
      </div>
      {libOpen && <CoverPicker domain="onthisday" content={coverContent} current={lib?.spec || null} onPick={c => setLib(c.spec ? c : null)} onClose={() => setLibOpen(false)} />}
      {reel && <ReelMaker ownCover={ownCover} target={reel ? reel.target : undefined} renderImages={renderForReel} caption={caption} slideCount={total} trailerTitles={trailerTitles} title={title} handle={handle} accent={theme.accent} kind={`onthisday-${group ? `group-${group.event}` : subject.type}`} script={scriptSubject} reelCtx={group ? (group.films.length ? { event: 'anniversary', years: group.films.every(f => f.years === group.films[0].years) ? group.films[0].years : null } : { event: group.event === 'death' ? 'remembrance' : 'birthday' }) : subject.type === 'film' ? { event: 'anniversary', years: subject.film.years } : { person: subject.person.name, event: subject.type === 'birth' ? 'birthday' : 'remembrance', years: subject.type === 'birth' ? (subject.person.death ? null : subject.person.age) : subject.person.years }} releaseId={key} slug={title.replace(/[^\w]+/g, '-').toLowerCase()} youtube={{ kind: `onthisday-${subject.type}`, slideTexts: [title], facts: subject.type === 'film' ? [{ text: `${subject.film.title}${subject.film.year ? ` (${subject.film.year})` : ''} released ${subject.film.releaseDate || ''}${subject.film.language ? ` · ${subject.film.language}` : ''}${subject.film.genres ? ` · ${subject.film.genres}` : ''}`, source: 'TMDB', url: `https://www.themoviedb.org/${subject.film.kind}/${subject.film.tmdbId}` }] : [{ text: `${subject.person.name} — born ${subject.person.birth || 'unknown'}${subject.person.death ? `, died ${subject.person.death}` : ''}; ${subject.person.occupations.join(', ')}`, source: 'Wikidata', url: `https://www.wikidata.org/wiki/${subject.person.wikidataId}` }, ...subject.person.knownFor.slice(0, 6).map(k => ({ text: `${subject.person.name} in ${k.title}${k.year ? ` (${k.year})` : ''}`, source: 'TMDB' }))], film: subject.type === 'film' ? { title: subject.film.title, year: subject.film.year ? String(subject.film.year) : null } : null, pictures: [{ slide: 1, status: pictureStatus(img) }, ...shownSlides.map((x, i) => ({ slide: i + 2, status: pictureStatus(x.image || null) }))] }} onClose={() => setReel(false)}
        films={group?.films.length ? group.films.map(f => ({ title: f.title, year: f.year ? String(f.year) : undefined, genres: f.genres, date: f.releaseDate, poster: f.posterPath, overview: f.overview, kind: 'world' as const, tmdbId: f.tmdbId, tmdbKind: f.kind, language: f.language }))
          : group ? group.people.flatMap(p => p.knownFor.slice(0, 1)).map(k => ({ title: k.title, year: k.year ? String(k.year) : undefined, poster: k.poster, kind: 'world' as const, tmdbId: k.tmdbId, tmdbKind: k.kind, language: k.language }))
          : subject.type === 'film' ? [{ title: subject.film.title, year: subject.film.year ? String(subject.film.year) : undefined, genres: subject.film.genres, date: subject.film.releaseDate, poster: subject.film.posterPath, kind: 'world', tmdbId: subject.film.tmdbId, tmdbKind: subject.film.kind, language: subject.film.language }]
          : subject.person.knownFor.slice(0, 5).map(k => ({ title: k.title, year: k.year ? String(k.year) : undefined, poster: k.poster, kind: 'world' as const, tmdbId: k.tmdbId, tmdbKind: k.kind, language: k.language }))} />}
    </div>
    </Overlay>
  );
}
