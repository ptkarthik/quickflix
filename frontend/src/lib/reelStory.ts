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

const WHY: Record<GenreMood, string[]> = {
  horror: ['One for the nights you want a proper scare.', 'Dark, tense and best watched after midnight.', 'It knows exactly when to frighten you.'],
  thriller: ['Keeps you guessing till the very last scene.', 'One clue leads to another, and you can’t stop.', 'A mystery you’ll want to solve yourself.'],
  action: ['Big-screen energy from start to end — full mass.', 'The kind of action that deserves loud speakers.', 'Fights, speed and a hero to cheer for.'],
  comedy: ['An easy, fun watch that keeps you smiling.', 'Light, silly and just right after a long day.', 'Good jokes and people you’ll like.'],
  romance: ['A warm love story that stays with you.', 'Two people you’ll root for all the way.', 'Soft, sweet and a little bit sad.'],
  scifi: ['Big ideas and a world you won’t forget.', 'A trip to a world you’ve never seen.', 'It asks “what if?” and runs with it.'],
  drama: ['Honest, moving storytelling that hits hard.', 'Real people, real problems, no shortcuts.', 'Small moments that say a lot.'],
  true: ['A real story worth knowing.', 'It happened, and that makes it hit harder.', 'The true story behind the headlines.'],
  any: ['A film worth your time this weekend.', 'A good pick when you can’t decide.', 'Give it one evening.'],
};
const AUDIENCE: Record<GenreMood, string[]> = {
  horror: ['Horror fans who love a good scare (not for the faint-hearted!)', 'Friends who dare each other to watch', 'Anyone who sleeps fine after a scary film'],
  thriller: ['Anyone who loves twists and edge-of-the-seat mysteries', 'People who guess the culprit out loud', 'Crime-story fans on a quiet night'],
  action: ['Mass-action lovers — watch it with your gang', 'Anyone who wants a hero and a big fight', 'Weekend watchers with the volume up'],
  comedy: ['The whole family — perfect for a chill weekend', 'Anyone who needs a laugh tonight', 'Friends with snacks and no plans'],
  romance: ['Romantics and feel-good movie lovers', 'Date night at home', 'Anyone who believes in second chances'],
  scifi: ['Sci-fi fans and anyone who loves big ideas', 'Dreamers who look up at the stars', 'Anyone who loves to ask “what if?”'],
  drama: ['Viewers who love emotional, character-driven films', 'Anyone in the mood for a serious story', 'People who like films about people'],
  true: ['Anyone who loves real stories and history', 'People who google the facts afterwards', 'Documentary fans who want a film tonight'],
  any: ['Anyone looking for a good watch', 'Movie lovers open to something new', 'A free evening and a good mood'],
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

/** a slide's text as its separate lines (one per row) */
export const linesOf = (t: string) => t.split('\n').map(x => x.trim()).filter(Boolean);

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

/** Slides the app writes without AI, from the film's facts and genre. Highlights start empty: you pick them. `n`: which of the genre's lines (films of one genre in a list get different ones). */
export function appStory(f: ReelFilm, n = 0): StoryText {
  const mood = genreMood(f.genres);
  const highlights: string[] = [];
  return {
    story: shortStory(f.overview) || f.tagline || '',
    highlights,
    why: f.rating && f.rating >= 4 ? `${WHY[mood][n % 3]} Easily a ${f.rating}/5.` : WHY[mood][n % 3],
    audience: AUDIENCE[mood][n % 3],
    feel: FEEL[mood],
  };
}

/** Is there anything to show on this slide? (an empty plot / list is left out of the Reel) */
export function hasText(t: StoryText, k: StoryKind): boolean {
  const v = t[k];
  return Array.isArray(v) ? v.some(x => x.trim()) : !!v.trim();
}
