/**
 * Reel scripts in the voice of a top Tamil film creator: hooks for the first 3 seconds, an open question kept till the
 * end, timed lines to say with what to show, a character spotlight per film, and a comment-bait ending.
 * The AI gets only facts we fetched (TMDB / Wikidata / Wikipedia) — opinions and energy are its own, facts are not.
 */

export type ScriptLang = 'tanglish' | 'tamil' | 'english';
export type ScriptVibe = 'hype' | 'nostalgia' | 'story' | 'roast' | 'emotional';
export type ScriptTopic = 'anniversary' | 'birthday' | 'remembering' | 'list' | 'single';
export interface ScriptFilm {
  title: string; year?: number | null; language?: string | null; genres?: string | null; overview?: string | null;
  /** years since release (anniversaries) */ years?: number | null; note?: string | null;
  director?: string | null; music?: string | null; tagline?: string | null; boxOffice?: string | null; awards?: string[];
  cast?: Array<{ name: string; character: string | null }>; trivia?: string | null;
}
export interface ScriptPerson {
  name: string; role?: string | null; age?: number | null; years?: number | null; died?: string | null; born?: string | null;
  knownFor?: string[]; debut?: string | null; awards?: string[]; bio?: string | null;
}
export interface ScriptAsk {
  topic: ScriptTopic; heading: string; date?: string | null; secs: 30 | 60 | 90; lang: ScriptLang; vibe: ScriptVibe;
  characters: boolean; films: ScriptFilm[]; people: ScriptPerson[]; handle?: string | null; wish?: string | null;
}
export interface ScriptBeat { at: string; say: string; show: string; text: string }
export interface ReelScript {
  title: string;
  hooks: Array<{ line: string; how: string }>;
  /** the question opened at the start and answered at the end (keeps people watching) */
  loop: string;
  beats: ScriptBeat[];
  characters: Array<{ film: string; character: string; actor: string; take: string }>;
  cta: string;
  caption: string;
  by: string;
}

const str = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/[ \t]+/g, ' ').trim().slice(0, n) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const arr = (v: unknown, n: number) => (Array.isArray(v) ? v.slice(0, n) : []);
const LANGS: ScriptLang[] = ['tanglish', 'tamil', 'english'];
const VIBES: ScriptVibe[] = ['hype', 'nostalgia', 'story', 'roast', 'emotional'];
const TOPICS: ScriptTopic[] = ['anniversary', 'birthday', 'remembering', 'list', 'single'];

export function readScriptAsk(raw: unknown): ScriptAsk {
  const x = (raw || {}) as Record<string, unknown>;
  const pick = <T extends string>(v: unknown, l: T[], d: T): T => (l.includes(v as T) ? (v as T) : d);
  const secs = [30, 60, 90].includes(Number(x.secs)) ? (Number(x.secs) as 30 | 60 | 90) : 60;
  return {
    topic: pick(x.topic, TOPICS, 'list'), heading: str(x.heading, 140), date: str(x.date, 20) || null, secs,
    lang: pick(x.lang, LANGS, 'tanglish'), vibe: pick(x.vibe, VIBES, 'story'), characters: x.characters !== false,
    handle: str(x.handle, 40) || null, wish: str(x.wish, 300) || null,
    films: arr(x.films, 10).map(f => f as Record<string, unknown>).filter(f => str(f?.title, 120)).map(f => ({
      title: str(f.title, 120), year: num(f.year), language: str(f.language, 20) || null, genres: str(f.genres, 80) || null,
      overview: str(f.overview, 600) || null, years: num(f.years), note: str(f.note, 200) || null,
      director: str(f.director, 80) || null, music: str(f.music, 80) || null, tagline: str(f.tagline, 140) || null,
      boxOffice: str(f.boxOffice, 60) || null, awards: arr(f.awards, 4).map(a => str(a, 100)).filter(Boolean),
      cast: arr(f.cast, 6).map(c => c as Record<string, unknown>).map(c => ({ name: str(c?.name, 60), character: str(c?.character, 60) || null })).filter(c => c.name),
      trivia: str(f.trivia, 400) || null,
    })),
    people: arr(x.people, 10).map(p => p as Record<string, unknown>).filter(p => str(p?.name, 80)).map(p => ({
      name: str(p.name, 80), role: str(p.role, 60) || null, age: num(p.age), years: num(p.years), died: str(p.died, 20) || null, born: str(p.born, 20) || null,
      knownFor: arr(p.knownFor, 6).map(k => str(k, 80)).filter(Boolean), debut: str(p.debut, 80) || null,
      awards: arr(p.awards, 4).map(a => str(a, 100)).filter(Boolean), bio: str(p.bio, 400) || null,
    })),
  };
}

const VIBE_TEXT: Record<ScriptVibe, string> = {
  hype: 'MASS / HYPE: theatre-FDFS energy, punchy short sentences, build-up and payoff like a hero entry, whistle-worthy lines.',
  nostalgia: 'NOSTALGIA: "andha naal nyabagam" feel — where were you then, theatre memories, songs on repeat, 90s/2000s kids references, warm and personal.',
  story: 'STORYTELLER: the way the best Tamil film YouTubers narrate — set up a situation, a twist, a "but here is the thing", vivid but tight.',
  roast: 'FUN ROAST: playful, meme-aware, light sarcasm and comparisons — affectionate, never insulting people, castes, bodies or communities.',
  emotional: 'EMOTIONAL: soft, respectful, goosebump moments; for remembrance days keep it dignified — no jokes about the person.',
};
const LANG_TEXT: Record<ScriptLang, string> = {
  tanglish: 'Write every spoken line ("say") in TANGLISH: Tamil words written in English letters, mixed with English the way Chennai youth really talk ("Indha padam release aagi 8 varusham aachu, but still enna oru vibe!"). Natural spoken Tamil (pesura Tamil), not textbook Tamil, not translated English. Keep film titles and names as they are.',
  tamil: 'Write every spoken line ("say") in Tamil script (தமிழ்), natural spoken style (பேச்சு வழக்கு), not formal written Tamil. English film words people actually use (mass, scene, climax) may stay in English.',
  english: 'Write the spoken lines in simple Indian English, warm and conversational, with an occasional Tamil word people love (semma, mass, vera level).',
};
const TOPIC_TEXT: Record<ScriptTopic, string> = {
  anniversary: 'These titles were released on this day in earlier years: an anniversary Reel ("X years of …").',
  birthday: 'These people have their birthday today (if "died" is given: their birth anniversary — speak with respect).',
  remembering: 'Remembrance day of these people (their death anniversary): respectful tribute, celebrate their work.',
  list: 'A recommendation list Reel ("watch these").',
  single: 'A Reel about one title.',
};

const factsOf = (a: ScriptAsk) => [
  ...a.films.map((f, i) => [
    `FILM ${i + 1}: ${f.title}${f.year ? ` (${f.year})` : ''}${f.language ? ` · ${f.language}` : ''}${f.genres ? ` · ${f.genres}` : ''}${f.years ? ` · ${f.years} years since release` : ''}`,
    f.note && `  note: ${f.note}`, f.director && `  director: ${f.director}`, f.music && `  music: ${f.music}`, f.tagline && `  tagline: "${f.tagline}"`,
    f.overview && `  story: ${f.overview}`, f.boxOffice && `  box office: ${f.boxOffice}`, f.awards?.length && `  awards: ${f.awards.join('; ')}`,
    f.cast?.length && `  cast (actor as character): ${f.cast.map(c => (c.character ? `${c.name} as ${c.character}` : c.name)).join('; ')}`,
    f.trivia && `  from Wikipedia: ${f.trivia}`,
  ].filter(Boolean).join('\n')),
  ...a.people.map((p, i) => [
    `PERSON ${i + 1}: ${p.name}${p.role ? ` · ${p.role}` : ''}${p.age != null ? ` · ${p.died ? 'would have turned' : 'turns'} ${p.age}` : ''}${p.years ? ` · ${p.years} years since passing` : ''}`,
    p.born && `  born: ${p.born}`, p.died && `  died: ${p.died}`, p.knownFor?.length && `  known for: ${p.knownFor.join(', ')}`,
    p.debut && `  debut: ${p.debut}`, p.awards?.length && `  awards: ${p.awards.join('; ')}`, p.bio && `  from Wikipedia: ${p.bio}`,
  ].filter(Boolean).join('\n')),
].join('\n\n');

export function scriptPrompt(a: ScriptAsk): string {
  const n = a.secs === 30 ? '5 to 7' : a.secs === 60 ? '8 to 11' : '11 to 15';
  return `You are the scriptwriter behind one of the most-watched Tamil cinema Instagram/YouTube Shorts pages. You think like the top Tamil film YouTubers and reviewers: you know what makes a Tamil audience stop scrolling, comment and share. You are NOT a generic assistant: no "Hey guys, today we are going to talk about", no "In conclusion", no corporate tone, no emojis inside spoken lines.

REEL: ${a.heading || 'cinema Reel'}${a.date ? ` — ${a.date}` : ''}. ${TOPIC_TEXT[a.topic]}
LENGTH: about ${a.secs} seconds of talking (${n} beats).
VIBE: ${VIBE_TEXT[a.vibe]}
LANGUAGE: ${LANG_TEXT[a.lang]}
${a.wish ? `THE CREATOR ASKS (follow it): "${a.wish}"` : ''}

FACTS (the ONLY facts you may state — never invent dates, numbers, box office, awards, dialogues, quotes or characters; never call a title a hit, blockbuster or flop unless its box office is given; opinions, feelings and questions are free):
${factsOf(a) || '(none)'}

HOW TOP REELS ARE BUILT (follow all):
1. HOOK in the first 3 seconds, understandable even on mute: a bold claim, a "X years aachu!" shock, a nostalgic trigger, a question that hurts not to answer, or a contrarian take. Give 3 hooks, each a DIFFERENT technique, each max 14 words.
2. OPEN LOOP: right after the hook, open one small question you only answer at the very end (e.g. which one is the most underrated, which character still lives rent-free in our heads). Put it in "loop".
3. Every beat earns its place: one idea, one visual. Each beat 2–8 seconds. Vary rhythm: short punch, then a longer story line.
4. Per title: what it is in one vivid line, why people still talk about it, and (when cast with character names is given) a CHARACTER moment — talk about the character, what made them iconic or relatable, from the given facts only.
5. Pattern interrupts: a quick "wait…", a comparison, a direct question to the viewer — not every line a statement.
6. Payoff: close the loop, then a CTA that makes people comment (pick a side, rate 1-10, tag a friend who…), not just "like and share".
7. "show": what to put on screen for that beat (poster of X, trailer shot of X, cast photo, text card) — practical for an editor.
8. "text": the on-screen text for that beat, max 6 words, English or Tanglish, punchy (it must work on mute).

${a.characters ? `CHARACTERS: for each film WITH a cast list above, pick exactly ONE character (from that list only, spelled exactly as listed) worth a spotlight and give a "take" (1–2 spoken lines in the same language) — why that character is iconic, relatable or misunderstood. Weave at least one of these into the beats.` : 'CHARACTERS: return "characters": [].'}

Answer ONLY with JSON:
{"title":"a scroll-stopping Reel name (max 8 words)","hooks":[{"line":"…","how":"technique in 2-4 English words"}],"loop":"…","beats":[{"at":"0-3s","say":"…","show":"…","text":"…"}],"characters":[{"film":"…","character":"…","actor":"…","take":"…"}],"cta":"…","caption":"Instagram caption in the same language, 2-4 short lines, then 6-10 hashtags (Tamil cinema tags + titles)"}`;
}

/** Only what makes sense survives; characters only from the given cast lists. */
export function readScript(raw: unknown, a: ScriptAsk, by: string): ReelScript | null {
  const x = (raw || {}) as Record<string, unknown>;
  const hooks = arr(x.hooks, 5).map(h => h as Record<string, unknown>).map(h => ({ line: str(h?.line, 160), how: str(h?.how, 40) })).filter(h => h.line);
  const beats = arr(x.beats, 20).map(b => b as Record<string, unknown>).map(b => ({ at: str(b?.at, 12), say: str(b?.say, 400), show: str(b?.show, 160), text: str(b?.text, 60) })).filter(b => b.say);
  if (hooks.length < 1 || beats.length < 3) return null;
  const known = new Map(a.films.flatMap(f => (f.cast || []).filter(c => c.character).map(c => [`${f.title}|${c.character!.toLowerCase()}`, c] as const)));
  const characters = !a.characters ? [] : arr(x.characters, 10).map(c => c as Record<string, unknown>).flatMap(c => {
    const film = a.films.find(f => f.title.toLowerCase() === str(c?.film, 120).toLowerCase());
    const ch = str(c?.character, 60).toLowerCase();
    const actor = str(c?.actor, 60).toLowerCase();
    const mine = film ? [...known.entries()].filter(([k]) => k.startsWith(`${film.title}|`)) : [];
    // the exact character; else the one whose actor it names; else a fuller name ("Maari" → "Maari (Maariyappan)") — never a shorter one
    const hit = (mine.find(([k]) => k.endsWith(`|${ch}`)) || mine.find(([, v]) => actor && v.name.toLowerCase() === actor) || (ch.length >= 4 ? mine.find(([k]) => ch.includes(k.split('|')[1]) || k.split('|')[1].split(/[\s(/]+/).includes(ch)) : undefined))?.[1];
    // it names an actor who doesn't play that character: the take is about someone else
    if (hit && actor && hit.name.toLowerCase() !== actor && !hit.name.toLowerCase().includes(actor) && !actor.includes(hit.name.toLowerCase())) return [];
    return film && hit && str(c?.take, 400) ? [{ film: film.title, character: hit.character!, actor: hit.name, take: str(c.take, 400) }] : [];
  });
  return { title: str(x.title, 80) || a.heading, hooks: hooks.slice(0, 3), loop: str(x.loop, 200), beats, characters, cta: str(x.cta, 200), caption: str(x.caption, 1500), by };
}

/** Without any AI: a plain but usable Tanglish script from the facts. */
export function plainScript(a: ScriptAsk): ReelScript {
  const ta = a.lang !== 'english';
  const items = a.films.length ? a.films.map(f => ({ name: f.title, line: ta ? `${f.title}${f.year ? ` (${f.year})` : ''}${f.years ? ` — ${f.years} varusham aachu!` : ''}${f.director ? ` ${f.director} direction.` : ''}` : `${f.title}${f.year ? ` (${f.year})` : ''}${f.years ? ` — ${f.years} years already!` : ''}`, ch: f.cast?.find(c => c.character) }))
    : a.people.map(p => ({ name: p.name, line: ta ? `${p.name}${p.knownFor?.length ? ` — ${p.knownFor.slice(0, 2).join(', ')} nyabagam irukka?` : ''}` : `${p.name}${p.knownFor?.length ? ` — remember ${p.knownFor.slice(0, 2).join(', ')}?` : ''}`, ch: undefined }));
  const per = Math.max(3, Math.round((a.secs - 10) / Math.max(1, items.length)));
  let t = 3;
  const beats: ScriptBeat[] = [{ at: '0-3s', say: ta ? `${a.heading} — last varaikum paarunga, oru question irukku!` : `${a.heading} — stay till the end, there's a question for you!`, show: 'Cover with all posters', text: a.heading.slice(0, 40) }];
  for (const it of items) { beats.push({ at: `${t}-${t + per}s`, say: it.line, show: `Poster / trailer shot of ${it.name}`, text: it.name }); t += per; }
  beats.push({ at: `${t}-${t + 5}s`, say: ta ? 'Ungaloda favourite edhu? Comment-la sollunga!' : 'Which one is your favourite? Tell me in the comments!', show: 'All posters together', text: 'Your pick? 👇' });
  return {
    title: a.heading, hooks: [{ line: beats[0].say, how: 'open question' }], loop: ta ? 'Ungaloda favourite edhu?' : 'Which one is your favourite?', beats,
    characters: a.characters ? a.films.flatMap(f => { const c = f.cast?.find(x => x.character); return c ? [{ film: f.title, character: c.character!, actor: c.name, take: ta ? `${c.character} character-a yaarum marakka mudiyadhu.` : `Nobody forgets ${c.character}.` }] : []; }) : [],
    cta: beats[beats.length - 1].say, caption: `${a.heading}\n\n#TamilCinema #Kollywood #OnThisDay`, by: 'no AI',
  };
}
