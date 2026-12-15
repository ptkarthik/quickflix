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

/** Where the Reel comes from — each section has its own kind of hook. */
export interface HookCtx { desk?: string; stage?: string; heading?: string; character?: string; person?: string; event?: string; years?: number | null; angle?: string }
export function readHookCtx(raw: unknown): HookCtx {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const s = (k: string) => (typeof o[k] === 'string' ? (o[k] as string).slice(0, 120) : undefined);
  return { desk: s('desk'), stage: s('stage'), heading: s('heading'), character: s('character'), person: s('person'), event: s('event'), angle: s('angle'), years: typeof o.years === 'number' ? o.years : null };
}
/** The section's brief for the AI: what the hooks must be about (and must never say). */
export function hookCtxNote(c: HookCtx, n: number): string {
  const lines: string[] = [];
  if (c.heading && n > 1) lines.push(`The post is titled "${c.heading}" — the hooks are about this list, not about one film.`);
  if (c.angle === 'leaving') lines.push('These films are leaving cinemas for OTT: hooks about "missed it in theatres? it’s coming to streaming" and the OTT dates.');
  else if (c.angle === 'postponed') lines.push('These films’ release dates changed: hooks about the new dates. Do not review the films.');
  else if (c.angle === 'clash') lines.push('These films release on the same day (a box-office clash): hooks about the clash and which one to book.');
  else if (c.desk === 'character') lines.push(`The Reel is about the CHARACTER ${c.character || ''} from this film — hooks about the character (who they are, why they are memorable), not a film review or "watch or skip".`);
  else if (c.desk === 'onthisday') lines.push(c.event === 'birthday' ? `The Reel celebrates ${c.person || 'an artist'}’s birthday${c.years ? ` (turns ${c.years})` : ''} — warm birthday hooks about their career; the films listed are their known work.` : c.event === 'remembrance' ? `The Reel remembers ${c.person || 'an artist'} on their death anniversary${c.years ? ` (${c.years} years)` : ''} — respectful, no jokes, no "watch or skip".` : `The Reel marks this film’s release anniversary${c.years ? ` (${c.years} years)` : ''} — nostalgic hooks ("remember this?").`);
  else if (c.desk === 'trend') lines.push('The Reel is a NEWS story (the "film" title above is the headline) — hooks about the news only; no reviews, no "watch it".');
  else if (c.stage === 'upcoming') lines.push(`These titles are NOT out yet — hooks about the wait, the release date${c.desk === 'cinema' ? ' in cinemas' : ' on OTT'}; never "watched it?", reviews or verdicts.`);
  else if (c.desk === 'cinema') lines.push('These films are in CINEMAS now — talk about theatres and tickets; never "streaming", "OTT" or "binge".');
  else if (c.desk === 'ott') lines.push('These titles are on OTT (streaming) — never mention theatres, tickets or the box office.');
  else if (c.desk === 'world') lines.push('This is a RECOMMENDATION from world cinema (any year): hooks like "have you watched?", "add it to your watchlist"; never "new this week", "in cinemas" or release news.');
  return lines.length ? `\nIMPORTANT — ${lines.join(' ')}\n` : '';
}

export function HOOK_PROMPT(films: HookFilm[], ctx: HookCtx = {}) {
  const one = films.length === 1;
  return `You write the opening hook and closing line of an Instagram Reel by a Tamil film reviewer (audience: Tamil Nadu, young, uses Tanglish).
${one ? 'The Reel is about this film:' : `The Reel covers ${films.length} films:`}
${films.map(f => `- "${f.title}"${f.year ? ` (${f.year})` : ''}${f.genres ? ` — ${f.genres}` : ''}${f.platform ? ` — on ${f.platform}` : ''}${f.tagline ? `\n  Official tagline: ${f.tagline}` : ''}${f.overview ? `\n  Story: ${f.overview}` : ''}`).join('\n')}

Write:
- "hooks": 6 cover lines that stop the scroll in 1 second — a question or a bold promise, 3-8 words, built on the genre, the film's highlight and how its makers sell it (the tagline). Mix English and Tanglish (Tamil words in English letters, e.g. "Indha padam paathingala?"). No hashtags, no spoilers, at most one emoji each.
- "sub": for each hook, a 4-10 word second line (the highlight / why watch).
- "endings": 4 closing lines like "Don't miss it!" — short, punchy, ${one ? 'about this film' : 'about these films'}, 2-6 words, English or Tanglish.
${hookCtxNote(ctx, films.length)}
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
