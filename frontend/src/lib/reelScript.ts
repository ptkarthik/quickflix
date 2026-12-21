import { call } from './library';

/** A Reel script from the server (backend: scripts/script.util.ts). */
export type ScriptLang = 'tanglish' | 'tamil' | 'english';
export type ScriptVibe = 'hype' | 'nostalgia' | 'story' | 'roast' | 'emotional';
export type ScriptTopic = 'anniversary' | 'birthday' | 'remembering' | 'list' | 'single';
export interface ScriptFilmIn { title: string; year?: number | null; language?: string | null; genres?: string | null; overview?: string | null; years?: number | null; note?: string | null; tmdbId?: number | null; kind?: 'movie' | 'tv' }
export interface ScriptPersonIn { name: string; role?: string | null; age?: number | null; years?: number | null; died?: string | null; born?: string | null; knownFor?: string[] }
export interface ScriptSubject { topic: ScriptTopic; heading: string; date?: string | null; films: ScriptFilmIn[]; people: ScriptPersonIn[] }
export interface ReelScript {
  title: string; hooks: Array<{ line: string; how: string }>; loop: string;
  beats: Array<{ at: string; say: string; show: string; text: string }>;
  characters: Array<{ film: string; character: string; actor: string; take: string }>;
  cta: string; caption: string; by: string;
}
export const VIBES: Array<[ScriptVibe, string]> = [['story', 'Storyteller'], ['hype', 'Mass hype'], ['nostalgia', 'Nostalgia'], ['roast', 'Fun roast'], ['emotional', 'Emotional']];
export const LANGS: Array<[ScriptLang, string]> = [['tanglish', 'Tanglish'], ['tamil', 'தமிழ்'], ['english', 'English']];

export const writeScript = (s: ScriptSubject, o: { secs: 30 | 60 | 90; lang: ScriptLang; vibe: ScriptVibe; characters: boolean; wish?: string; handle?: string; fresh?: boolean }) =>
  call<ReelScript>('/reel-script', { body: { ...s, ...o } });

/** the whole script as plain text (to copy, or keep on the phone) */
export function scriptText(s: ReelScript, hook = 0): string {
  return [
    s.title.toUpperCase(), '',
    `HOOK: ${s.hooks[hook]?.line || ''}`, ...s.hooks.filter((_, i) => i !== hook).map(h => `  (or: ${h.line})`), '',
    ...s.beats.map(b => `[${b.at}] ${b.say}\n   on screen: ${b.text} · show: ${b.show}`), '',
    ...(s.characters.length ? ['CHARACTER SPOTLIGHT', ...s.characters.map(c => `${c.character} (${c.actor}, ${c.film}): ${c.take}`), ''] : []),
    `ENDING: ${s.cta}`, '', 'CAPTION', s.caption,
  ].join('\n');
}
