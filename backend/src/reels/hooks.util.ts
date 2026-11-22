/** AI hook lines for a Reel's cover and ending (the frontend has its own genre-based lines when the AI is off). */

export interface HookFilm {
  title: string; year?: string; genres?: string; tagline?: string; overview?: string; platform?: string;
  /** exact TMDB film (two films can share a title and year — Vijay's Leo and the animated Leo, both 2023) */
  tmdbId?: number; tmdbKind?: 'movie' | 'tv'; language?: string;
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function readHookFilms(raw: unknown): HookFilm[] {
  const list = Array.isArray(raw) ? raw : [];
  return list.slice(0, 10).map(x => {
    const f = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    const id = Number(f.tmdbId);
    return {
      title: str(f.title, 120), year: str(f.year, 8), genres: str(f.genres, 120), tagline: str(f.tagline, 200), overview: str(f.overview, 600), platform: str(f.platform, 60),
      ...(Number.isInteger(id) && id > 0 ? { tmdbId: id, tmdbKind: f.tmdbKind === 'tv' ? ('tv' as const) : ('movie' as const) } : {}),
      ...(str(f.language, 8) ? { language: str(f.language, 8) } : {}),
    };
  }).filter(f => f.title);
}

export function HOOK_PROMPT(films: HookFilm[]) {
  const one = films.length === 1;
  return `You write the opening hook and closing line of an Instagram Reel by a Tamil film reviewer (audience: Tamil Nadu, young, uses Tanglish).
${one ? 'The Reel is about this film:' : `The Reel covers ${films.length} films:`}
${films.map(f => `- "${f.title}"${f.year ? ` (${f.year})` : ''}${f.genres ? ` — ${f.genres}` : ''}${f.platform ? ` — on ${f.platform}` : ''}${f.tagline ? `\n  Official tagline: ${f.tagline}` : ''}${f.overview ? `\n  Story: ${f.overview}` : ''}`).join('\n')}

Write:
- "hooks": 6 cover lines that stop the scroll in 1 second — a question or a bold promise, 3-8 words, built on the genre, the film's highlight and how its makers sell it (the tagline). Mix English and Tanglish (Tamil words in English letters, e.g. "Indha padam paathingala?"). No hashtags, no spoilers, at most one emoji each.
- "sub": for each hook, a 4-10 word second line (the highlight / why watch).
- "endings": 4 closing lines like "Don't miss it!" — short, punchy, ${one ? 'about this film' : 'about these films'}, 2-6 words, English or Tanglish.

Answer JSON only: {"hooks":[{"text":"...","sub":"..."}],"endings":["..."]}`;
}

export function readHooks(raw: unknown): { hooks: Array<{ text: string; sub: string }>; endings: string[] } {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const hooks = (Array.isArray(o.hooks) ? o.hooks : [])
    .map(h => (typeof h === 'string' ? { text: h, sub: '' } : { text: str((h as Record<string, unknown>)?.text, 80), sub: str((h as Record<string, unknown>)?.sub, 100) }))
    .map(h => ({ text: str(h.text, 80).replace(/#\S+/g, '').trim(), sub: h.sub.replace(/#\S+/g, '').trim() }))
    .filter(h => h.text);
  const endings = (Array.isArray(o.endings) ? o.endings : []).map(e => str(e, 60)).filter(Boolean);
  return { hooks: hooks.slice(0, 8), endings: endings.slice(0, 6) };
}

/** The story slides of a Reel (between the trailer shots): the plot, highlights, why watch, who it's for, what you'll feel. */
export interface StoryFilm { story: string; highlights: string[]; why: string; audience: string; feel: string[] }

export function STORY_PROMPT(films: HookFilm[]) {
  return `You write the text slides of an Instagram Reel that recommends films (Tamil audience, young, likes Tanglish). The slides play between trailer shots, so every line must be quick to read.
Films:
${films.map((f, i) => `${i + 1}. "${f.title}"${f.year ? ` (${f.year})` : ''}${f.genres ? ` — ${f.genres}` : ''}${f.platform ? ` — on ${f.platform}` : ''}${f.tagline ? `\n   Official tagline: ${f.tagline}` : ''}${f.overview ? `\n   Story: ${f.overview}` : ''}`).join('\n')}

For EACH film, in the same order, write:
- "story": the premise in 1-2 short sentences (max 220 characters). No spoilers, nothing past the first act.
- "highlights": 3 highlights of the film (performances, music, visuals, twists, emotion — what it is known for), 2-6 words each.
- "why": why it's worth watching, one sentence (max 120 characters), confident and warm.
- "audience": who will love it, one line (max 90 characters), e.g. "Thriller fans who love a slow-burn mystery".
- "feel": 3 emotions it delivers, each one word with one emoji, e.g. "😱 Shock".
Use English with a little Tanglish (Tamil words in English letters) where it feels natural. Don't invent facts you aren't sure of (cast, awards, box office). No hashtags.

Answer JSON only: {"films":[{"story":"...","highlights":["..."],"why":"...","audience":"...","feel":["..."]}]}`;
}

const list = (v: unknown, n: number, max: number) => (Array.isArray(v) ? v : []).map(x => str(x, max).replace(/#\S+/g, '').trim()).filter(Boolean).slice(0, n);

export function readStory(raw: unknown, count: number): StoryFilm[] {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const arr = Array.isArray(o.films) ? o.films : Array.isArray(raw) ? raw : [];
  return arr.slice(0, count).map(x => {
    const f = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    return { story: str(f.story, 260), highlights: list(f.highlights, 4, 60), why: str(f.why, 160), audience: str(f.audience, 120), feel: list(f.feel, 4, 30) };
  });
}
