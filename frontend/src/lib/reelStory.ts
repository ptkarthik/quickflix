/**
 * Story slides for a Reel — they play between the trailer shots: the plot (no spoilers), highlights, why watch it,
 * who it's for, what you'll feel. The app writes them from the film's facts and genre (no AI needed); the AI (Gemini,
 * then the Groq backup) can write sharper ones, and every line can be edited.
 */
import { GenreMood, ReelFilm, genreMood, whereLine } from './reelHooks';

export type StoryKind = 'story' | 'highlights' | 'why' | 'audience' | 'feel';
export interface StoryText { story: string; highlights: string[]; why: string; audience: string; feel: string[] }

export const STORY_KINDS: Array<{ id: StoryKind; label: string; title: string; emoji: string }> = [
  { id: 'story', label: 'The story', title: 'The story', emoji: '📖' },
  { id: 'highlights', label: 'Highlights', title: 'Highlights', emoji: '✨' },
  { id: 'why', label: 'Why watch', title: 'Why watch it', emoji: '💯' },
  { id: 'audience', label: 'Who it’s for', title: 'Perfect for', emoji: '🎯' },
  { id: 'feel', label: 'What you’ll feel', title: 'You’ll feel', emoji: '🎭' },
];

const WHY: Record<GenreMood, string> = {
  horror: 'One for the nights you want a proper scare.',
  thriller: 'Keeps you guessing till the very last scene.',
  action: 'Big-screen energy from start to end — full mass.',
  comedy: 'An easy, fun watch that keeps you smiling.',
  romance: 'A warm love story that stays with you.',
  scifi: 'Big ideas and a world you won’t forget.',
  drama: 'Honest, moving storytelling that hits hard.',
  true: 'A real story worth knowing.',
  any: 'A film worth your time this weekend.',
};
const AUDIENCE: Record<GenreMood, string> = {
  horror: 'Horror fans who love a good scare (not for the faint-hearted!)',
  thriller: 'Anyone who loves twists and edge-of-the-seat mysteries',
  action: 'Mass-action lovers — watch it with your gang',
  comedy: 'The whole family — perfect for a chill weekend',
  romance: 'Romantics and feel-good movie lovers',
  scifi: 'Sci-fi fans and anyone who loves big ideas',
  drama: 'Viewers who love emotional, character-driven films',
  true: 'Anyone who loves real stories and history',
  any: 'Anyone looking for a good watch',
};
const FEEL: Record<GenreMood, string[]> = {
  horror: ['😱 Fear', '🫣 Suspense', '💀 Chills'],
  thriller: ['😰 Tension', '🤯 Shock', '🔍 Curiosity'],
  action: ['🔥 Goosebumps', '⚡ Adrenaline', '👏 Whistles'],
  comedy: ['😂 Laughter', '😊 Joy', '🥳 Fun'],
  romance: ['❤️ Love', '🥹 Warmth', '💭 Nostalgia'],
  scifi: ['🤯 Wonder', '🚀 Thrill', '💭 Thought'],
  drama: ['💔 Heartbreak', '🥹 Hope', '💭 Reflection'],
  true: ['😮 Awe', '💭 Reflection', '✊ Inspiration'],
  any: ['🍿 Fun', '😮 Surprise', '🥹 Feels'],
};

/** The plot in 1–2 sentences (≤ 220 characters), cut on a sentence end. */
export function shortStory(overview?: string | null): string {
  const t = (overview || '').replace(/\s+/g, ' ').trim();
  if (t.length <= 220) return t;
  const parts = t.match(/[^.!?]+[.!?]+/g) || [t];
  let out = '';
  for (const p of parts) { if ((out + p).trim().length > 220) break; out += p; }
  return out.trim() || `${t.slice(0, 215).replace(/\s+\S*$/, '')}…`;
}

/** Highlight ideas from the film's own facts (tagline, genres, where, your rating) — offered, never filled in for you. */
export function highlightIdeas(f: ReelFilm): string[] {
  const genres = (f.genres || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 3).join(' · ');
  return [
    f.tagline ? `“${f.tagline.replace(/^["“]|["”]$/g, '')}”` : '',
    genres,
    whereLine(f),
    f.rating ? `My rating: ${f.rating}/5 ⭐` : '',
    f.year && !genres.includes(f.year) ? `Released ${f.year}` : '',
  ].filter(Boolean);
}

/** Slides the app writes without AI, from the film's facts and genre. Highlights start empty: you pick them. */
export function appStory(f: ReelFilm): StoryText {
  const mood = genreMood(f.genres);
  const highlights: string[] = [];
  return {
    story: shortStory(f.overview) || f.tagline || '',
    highlights,
    why: f.rating && f.rating >= 4 ? `${WHY[mood]} Easily a ${f.rating}/5.` : WHY[mood],
    audience: AUDIENCE[mood],
    feel: FEEL[mood],
  };
}

/** Is there anything to show on this slide? (an empty plot / list is left out of the Reel) */
export function hasText(t: StoryText, k: StoryKind): boolean {
  const v = t[k];
  return Array.isArray(v) ? v.some(x => x.trim()) : !!v.trim();
}
