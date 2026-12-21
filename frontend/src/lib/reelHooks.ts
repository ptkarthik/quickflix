/**
 * Hook covers + ending cards for every Reel: "Have you watched this one?" on the cover (built from the film's genre,
 * its official tagline and where it's out), "Don't miss it!" at the end. These lines need no AI; the AI (Gemini, then
 * the Groq backup) only adds more ideas when it's available.
 */

/** What a Reel's cover / ending knows about a film. */
import { ReelCtx, ctxFromFilms, mysteryFits, niceHeading } from './reelContext';

export interface ReelFilm {
  title: string;
  year?: string;
  genres?: string | null;
  /** official tagline (TMDB) — how the film's makers sell it */
  tagline?: string | null;
  overview?: string | null;
  platform?: string | null;
  /** release date (YYYY-MM-DD) */
  date?: string | null;
  /** your rating out of 5 */
  rating?: number | null;
  /** poster: a TMDB path or a full URL */
  poster?: string | null;
  /** where it's out: OTT / in cinemas / any (world) */
  kind?: 'ott' | 'cinema' | 'world';
  /** the exact TMDB film, so facts are looked up for this film and not a same-name one (Vijay's Leo vs the animated Leo) */
  tmdbId?: number | null;
  tmdbKind?: 'movie' | 'tv';
  /** original language code (ta, te, en …) */
  language?: string | null;
}

const LANG_CODE: Record<string, string> = { tamil: 'ta', telugu: 'te', malayalam: 'ml', kannada: 'kn', hindi: 'hi', marathi: 'mr', bengali: 'bn', punjabi: 'pa', english: 'en', korean: 'ko', japanese: 'ja', gujarati: 'gu' };
/** 'Tamil' / 'ta' → 'ta' */
export const langCode = (l?: string | null) => (!l ? null : /^[a-z]{2}$/.test(l) ? l : LANG_CODE[l.toLowerCase()] || null);

/** What the server needs to find the exact film (sent with /reels/hooks and /reels/story). */
export const filmRef = (f: ReelFilm) => ({ tmdbId: f.tmdbId ?? undefined, tmdbKind: f.tmdbKind, language: f.language ?? undefined });

export interface Hook { text: string; sub: string; src: 'app' | 'ai' }

/** The film's main mood, from its genres — picks the hook lines, the cover's font and colours. */
export type GenreMood = 'horror' | 'thriller' | 'action' | 'comedy' | 'romance' | 'scifi' | 'drama' | 'true' | 'any';

export function genreMood(genres?: string | null): GenreMood {
  const g = (genres || '').toLowerCase();
  if (/horror/.test(g)) return 'horror';
  if (/thriller|mystery|crime/.test(g)) return 'thriller';
  if (/action|war|adventure|western/.test(g)) return 'action';
  if (/comedy|family|animation|kids/.test(g)) return 'comedy';
  if (/romance/.test(g)) return 'romance';
  if (/science|sci-fi|fantasy/.test(g)) return 'scifi';
  if (/documentary|history|biography/.test(g)) return 'true';
  if (/drama|music/.test(g)) return 'drama';
  return 'any';
}

/** Look of each mood: display font, accent colour and a second colour for the glow. */
export const MOOD_LOOK: Record<GenreMood, { font: string; accent: string; glow: string; upper: boolean; label: string }> = {
  horror: { font: 'var(--font-creepster), var(--font-anton), sans-serif', accent: '#ef4444', glow: '#7f1d1d', upper: true, label: 'Horror' },
  thriller: { font: 'var(--font-bebas), var(--font-anton), sans-serif', accent: '#facc15', glow: '#713f12', upper: true, label: 'Thriller' },
  action: { font: 'var(--font-anton), var(--font-bebas), sans-serif', accent: '#f97316', glow: '#7c2d12', upper: true, label: 'Action' },
  comedy: { font: 'var(--font-bungee), var(--font-righteous), sans-serif', accent: '#fde047', glow: '#a16207', upper: false, label: 'Comedy' },
  romance: { font: 'var(--font-playfair), Georgia, serif', accent: '#f472b6', glow: '#831843', upper: false, label: 'Romance' },
  scifi: { font: 'var(--font-orbitron), var(--font-russo), sans-serif', accent: '#22d3ee', glow: '#164e63', upper: true, label: 'Sci-fi' },
  drama: { font: 'var(--font-cinzel), var(--font-playfair), serif', accent: '#fbbf24', glow: '#78350f', upper: false, label: 'Drama' },
  true: { font: 'var(--font-oswald), var(--font-bebas), sans-serif', accent: '#e5e7eb', glow: '#374151', upper: true, label: 'True story' },
  any: { font: 'var(--font-anton), var(--font-bebas), sans-serif', accent: '#facc15', glow: '#713f12', upper: true, label: '' },
};

const BY_MOOD: Record<GenreMood, string[]> = {
  horror: ['Don’t watch this one alone 😱', 'Thairiyam irundha mattum paarunga', 'Sleep with the lights on tonight'],
  thriller: ['You won’t guess the twist 🤯', 'Climax-a yaarum guess panna mudiyadhu', 'Every scene is a clue'],
  action: ['Pure mass. Full goosebumps 🔥', 'Goosebumps guaranteed 🔥', 'Vera level action scenes'],
  comedy: ['Laugh riot guaranteed 😂', 'Family-oda paaka perfect padam', 'Sirichu sirichu vayiru valikkum 😂'],
  romance: ['A love story that stays with you ❤️', 'Feel-good love story idhu ❤️', 'This one will melt your heart'],
  scifi: ['Mind = blown 🤯', 'Idhu vera level imagination', 'Nothing like you’ve seen before'],
  drama: ['This one hits hard 💔', 'Manasa thottu poga koodiya padam', 'A film you’ll feel for days'],
  true: ['A true story you need to know', 'Nijamaave nadandha kadhai', 'Based on a story the world forgot'],
  any: [],
};

const fmtDate = (d?: string | null) => {
  if (!d) return '';
  const t = new Date(`${d.slice(0, 10)}T00:00:00`);
  return Number.isNaN(t.getTime()) ? '' : t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};
const isPast = (d?: string | null) => !!d && new Date(`${d.slice(0, 10)}T23:59:59`).getTime() < Date.now();

/** "Now streaming on Netflix" / "In cinemas from 25 Apr" / "Streaming from 14 Nov on Prime Video". */
export function whereLine(f: ReelFilm): string {
  const when = fmtDate(f.date);
  if (f.platform) return f.date && !isPast(f.date) ? `Streaming from ${when} on ${f.platform}` : `Now streaming on ${f.platform}`;
  if (f.kind === 'cinema') return f.date && !isPast(f.date) ? `In cinemas from ${when}` : 'Now in cinemas';
  return '';
}

/** Second line under a hook: the official tagline, else genre · year · where. */
export function subLine(f: ReelFilm): string {
  if (f.tagline) return f.tagline;
  return [f.genres?.split(',').slice(0, 2).map(s => s.trim()).join(' · '), f.year, f.platform].filter(Boolean).join(' · ');
}

/** Cover lines that need no AI: general questions + lines for the film's genre (English and Tanglish). */
/** Every film still to come (has a date, not passed yet) — the post is "get ready", not "have you watched it?". */
export const allUpcoming = (films: ReelFilm[]) => films.length > 0 && films.every(f => f.kind !== 'world' && !!f.date && !isPast(f.date));

/** Hooks for titles still to come — "get ready", never "have you watched it?". */
function upcomingHooks(films: ReelFilm[]): string[] {
  const n = films.length;
  const cinema = films.every(f => f.kind === 'cinema');
  const where = cinema ? 'cinemas' : films.length === 1 && films[0].platform ? films[0].platform! : 'OTT';
  if (n > 1) return cinema
    ? [`${n} films coming to cinemas 🎬`, 'Coming to cinemas this week 🎟', 'Mark your calendar 📅', 'Which one are you booking first? 👇', 'Indha vaaram theatre-la enna?', 'Save this so you don’t miss them 🔔']
    : [`${n} titles coming to OTT 👀`, 'Coming to OTT this week 🍿', 'Mark your calendar 📅', 'Which one are you waiting for? 👇', 'Indha vaaram OTT-la enna varudhu?', 'Save this so you don’t miss them 🔔'];
  return cinema
    ? ['Coming to cinemas 🎬', 'First day first show? 🎟', 'Mark your calendar 📅', 'Waiting for this one? 👀', 'Indha padam theatre-ku varudhu!', 'Why this is worth the wait 👇']
    : [`Coming to ${where} soon 👀`, 'Waiting for this one? 👀', 'Mark your calendar 📅', 'Set a reminder for this one 🔔', 'Indha padam OTT-ku varudhu!', 'Why this is worth the wait 👇'];
}

/** "films" → "series" when every title is a series, "titles" when it's a mix */
export function swapNoun(text: string, films: ReelFilm[]): string {
  const tv = films.filter(f => f.tmdbKind === 'tv').length;
  if (!tv) return text;
  const all = tv === films.length;
  return text
    .replace(/\bfilms\b/g, all ? 'series' : 'titles').replace(/\bFilms\b/g, all ? 'Series' : 'Titles')
    .replace(/\b(this|the) (film|movie)\b/gi, (_, a) => `${a} ${all ? 'series' : 'title'}`);
}
const H = (lines: Array<string | false | null | undefined>, sub: string): Hook[] => [...new Set(lines.filter((x): x is string => !!x && !!x.trim()))].map(text => ({ text, sub, src: 'app' as const }));

/**
 * Cover lines that need no AI — each section has its own: OTT talks about streaming, cinema about theatres, World
 * recommends, Characters talk about the character, On this day about the birthday / anniversary, Trending about the news.
 */
export function hookIdeas(films: ReelFilm[], ctx: ReelCtx = ctxFromFilms(films)): Hook[] {
  return hookIdeas0(films, ctx).map(h => ({ ...h, text: swapNoun(h.text, films) }));
}
function hookIdeas0(films: ReelFilm[], ctx: ReelCtx): Hook[] {
  const n = films.length;
  const titles = films.map(f => f.title).slice(0, 4).join(' · ');
  const f = films[0];
  if (ctx.desk === 'character') {
    const c = ctx.character || 'this character';
    return H([`${c} — the character everyone remembers`, `Why ${c} works so well 👇`, `Do you remember ${c}?`, `${c}: more than you noticed 👀`, `${c}-a marakka mudiyuma?`, `Everything about ${c} in 60 seconds`], f ? `${f.title}${f.year ? ` (${f.year})` : ''}` : '');
  }
  if (ctx.desk === 'onthisday') {
    const who = ctx.person;
    const known = films.map(x => x.title).slice(0, 3).join(' · ');
    if (who && ctx.event === 'birthday') return H([`Happy birthday, ${who} 🎂`, ctx.years ? `${who} turns ${ctx.years} today 🎂` : `${who}’s birthday today 🎂`, `Celebrating ${who} today 🎉`, `${who}: a life in cinema`, `Happy birthday ${who} 🎉 Your favourite film?`], known);
    if (who && ctx.event === 'remembrance') return H([`Remembering ${who} 🙏`, ctx.years ? `${ctx.years} years without ${who}` : `${who} — never forgotten`, `The legacy of ${who}`, `${who}: gone, never forgotten 🙏`], known);
    // several people of the day
    if (!who && ctx.event === 'birthday') return H(['Born on this day 🎂', 'Happy birthday to these stars 🎂', 'Whose film is your favourite? 👇', ...(ctx.heading ? [niceHeading(ctx.heading)] : [])], known);
    if (!who && ctx.event === 'remembrance') return H(['Remembering them today 🙏', 'Gone, never forgotten 🙏', 'Their work lives on 🙏', ...(ctx.heading ? [niceHeading(ctx.heading)] : [])], known);
    // several films of the day: one line for all of them
    if (n > 1 && !who) return H([ctx.years ? `${n} films turn ${ctx.years} today 🎬` : `${n} films released on this day 🎬`, `Same day, ${n} films 🎬`, 'How many have you watched? 👇', 'Indha padangal nyabagam irukka?', ...(ctx.heading ? [niceHeading(ctx.heading)] : [])], titles);
    if (f) return H([ctx.years ? `${ctx.years} years of ${f.title} 🎬` : `On this day: ${f.title}`, `${f.title} released on this day`, `Do you remember ${f.title}?`, ctx.years ? `${f.title} turns ${ctx.years} today` : `${f.title} — still a favourite?`, 'Indha padam nyabagam irukka?'], subLine(f));
    return H(['On this day in cinema 🎬'], '');
  }
  if (ctx.angle === 'leaving') return H([niceHeading(ctx.heading), 'Missed it in theatres? 🎬', 'From cinemas to OTT 📺', 'When it streams — dates inside 📅', 'Theatre-la miss pannitingala? OTT-la paarunga'], titles);
  if (ctx.angle === 'postponed') return H([niceHeading(ctx.heading), 'Release date changed ⚠️', 'New dates — save this 📅', 'Postponed! Here are the new dates', 'Release date maarirukku ⚠️'], titles);
  if (ctx.angle === 'clash') return H([niceHeading(ctx.heading), 'Box office clash 🥊', 'Same day. Which one are you booking? 🎟', 'Clash-la yaaru jeyippaanga? 🥊', 'Pick your side 👇'], titles);
  if (ctx.desk === 'trend') return H(['Here’s what happened 👇', 'Everyone is talking about this', 'What we know so far', niceHeading(ctx.heading)], '');
  if (!n) return [];
  if (ctx.stage === 'upcoming') {
    const sub = n > 1 ? titles : subLine(f);
    return H([n > 1 ? niceHeading(ctx.heading) : '', ...upcomingHooks(films)], sub);
  }
  const head = n > 1 ? niceHeading(ctx.heading) : '';
  if (n > 1) {
    if (ctx.desk === 'cinema') return H([head, `${n} films in cinemas now 🎬`, 'Which one are you booking this weekend? 🎟', 'Theatre-la enna paakalam?', 'Worth the ticket? Find out 👇', 'Save this before you book 📌'], titles);
    if (ctx.desk === 'world') return H([head, `${n} films you can’t miss 🍿`, `Have you watched these ${n}?`, 'Your next watch is here 🎬', `Evlo padam paathirukeenga? (${n})`, 'Save this for your weekend 📌', 'Why these are must-watch 👇'], titles);
    return H([head, `${n} titles streaming now 🍿`, 'New on OTT — what to watch? 👀', 'Indha weekend OTT-la enna paakalam?', 'Watch or skip? 🤔', `Have you watched these ${n}?`, 'Save this for your weekend 📌'], titles);
  }
  const sub = subLine(f);
  const mood = BY_MOOD[genreMood(f.genres)];
  const rated = f.rating && f.rating >= 4 ? `My rating: ${f.rating}/5 ⭐ Must watch` : '';
  if (ctx.desk === 'cinema') return H(['Now in cinemas — worth the ticket? 🎟', 'Book or skip? 🤔', 'Theatre-la paakalama?', ...mood, rated, 'Why you should watch it on the big screen 👇', 'First day first show-ah? 🎟'], sub);
  if (ctx.desk === 'world') return H(['Have you watched this one?', 'Did you miss this gem? 💎', 'Add this to your watchlist 📌', ...mood, rated, 'Why you should watch this 👇', 'Yen indha padam paakanum? 👇'], sub);
  return H([`Now on ${f.platform || 'OTT'} — worth it?`, 'Watch or skip? 🤔', 'Have you watched this one?', 'Indha padam paathingala?', ...mood, rated, 'Unga watchlist-la idhu irukka?', 'Why you should watch this 👇'], sub);
}

export function endingIdeas(films: ReelFilm[], ctx: ReelCtx = ctxFromFilms(films)): string[] {
  return endingIdeas0(films, ctx).map(t => swapNoun(t, films));
}
function endingIdeas0(films: ReelFilm[], ctx: ReelCtx): string[] {
  const many = films.length > 1;
  if (ctx.desk === 'character') return ['Follow for more characters 🎭', 'Who should I do next? Comment 💬', 'Save this 📌'];
  if (ctx.desk === 'onthisday') {
    if (ctx.event === 'birthday') return [ctx.person ? `Happy birthday, ${ctx.person} 🎂` : 'Happy birthday 🎂', 'Your favourite film of theirs? 💬', 'Wish them in the comments 🎉'];
    if (ctx.event === 'remembrance') return ['Forever remembered 🙏', 'Your favourite film of theirs? 💬', 'Share a memory 💬'];
    return ['Still a favourite? 💬', 'Watch it again this weekend 📌', 'Follow for more cinema history 🎬'];
  }
  if (ctx.angle === 'leaving') return ['Save the OTT dates 📅', 'Missed it? Stream it soon 📺', 'Which one will you watch? 💬'];
  if (ctx.angle === 'postponed') return ['Save the new dates 📅', 'Follow for release updates 🔔', 'Still waiting? Comment 💬'];
  if (ctx.angle === 'clash') return ['Which one are you booking? 💬', 'Pick your side 🥊', 'Save this 📌'];
  if (ctx.desk === 'trend') return ['Follow for updates 🔔', 'What do you think? 💬', 'Share this with a friend 📤'];
  if (ctx.stage === 'upcoming') return many
    ? ['Mark your calendar 📅', 'Which one are you waiting for? 💬', 'Save this list 🔔', 'Miss pannidaadheenga!']
    : ['Mark your calendar 📅', 'Set a reminder 🔔', 'Will you watch it? Comment 💬', 'Miss pannidaadheenga!'];
  if (ctx.desk === 'cinema') return many
    ? ['Book your tickets 🎟', 'Which one first? Comment 💬', 'Save this list 📌', 'Theatre-la paarunga!']
    : ['Book your tickets 🎟', 'Theatre-la miss pannadheenga!', 'Watched it? Tell me 💬', 'Save this 📌'];
  if (ctx.desk === 'world') return many
    ? ['Save this list 📌', 'How many have you seen? 💬', 'Which one first? Comment 💬', 'Miss pannidaadheenga!']
    : ['Add it to your watchlist 📌', 'Watched it? Tell me 💬', 'Don’t miss it!', 'Miss pannidaadheenga!'];
  return many
    ? ['Don’t miss them!', 'Which one first? Comment 💬', 'Save this list 📌', 'Miss pannidaadheenga!']
    : ['Stream it tonight 🍿', 'Add it to your watchlist 📌', 'Watched it? Tell me in comments 💬', 'Miss pannidaadheenga!'];
}

/** A post's title (OTT / cinema / world) as a Reel film. */
export function reelFilmOf(r: { title: string; platform: string | null; releaseDate: string | null; genres: string | null; overview: string | null; posterPath: string | null; originalYear: number | null; myRating: number | null; cinema?: unknown; world?: unknown; tmdbId?: number | null; contentType?: string | null; language?: string | null }, title?: string): ReelFilm {
  return {
    title: title || r.title,
    year: r.originalYear ? String(r.originalYear) : r.releaseDate?.slice(0, 4) || undefined,
    genres: r.genres, overview: r.overview, platform: r.platform, date: r.releaseDate, rating: r.myRating, poster: r.posterPath,
    kind: r.cinema ? 'cinema' : r.world ? 'world' : 'ott',
    tmdbId: r.tmdbId ?? null, tmdbKind: r.contentType === 'tv' || r.contentType === 'series' ? 'tv' : 'movie', language: langCode(r.language),
  };
}

/**
 * "Watch till the end" only works when the end has something worth waiting for. Each tag on the cover promises one
 * thing, and the ending card shows exactly that thing (the payoff):
 *  rating → your rating, big · verdict → your verdict line · where → where to watch · top → the list's top pick ·
 *  story → the story slides (why watch) · film → the film itself (mystery cover: its name is revealed) ·
 *  none → no promise ("Save this for later").
 */
export type Payoff = 'rating' | 'verdict' | 'where' | 'top' | 'story' | 'film' | 'none';
export interface Tease { text: string; payoff: Payoff; /** what the ending shows, in words */ why: string }

/** A verdict from your rating (none without a rating — then you write it). */
export function defaultVerdict(films: ReelFilm[]): string {
  const r = films.length === 1 ? films[0].rating : null;
  if (!r) return '';
  return r >= 4.5 ? 'Must watch 🔥' : r >= 4 ? 'Must watch 👍' : r >= 3 ? 'Worth a watch 👍' : 'Only if you’re a fan';
}

/** Tags the Reel can actually pay off — best first. */
export function teaseIdeas(films: ReelFilm[], ctx: { verdict: string; story: boolean; mystery?: boolean; reel?: ReelCtx }): Tease[] {
  const out: Tease[] = [];
  const desk = ctx.reel?.desk;
  // a character / birthday / news Reel promises no rating, verdict or "where to watch"
  if (desk === 'character' || desk === 'onthisday' || desk === 'trend') {
    if (ctx.story) out.push({ text: 'Keep watching 👇', payoff: 'story', why: 'the story slides follow' });
    out.push({ text: 'Save this for later 📌', payoff: 'none', why: 'no promise — just a nudge to save' });
    return out;
  }
  const one = films.length === 1 ? films[0] : null;
  if (ctx.mystery) {
    const what = films.length > 1 ? 'the films’ names are' : 'the film’s name is';
    out.push({ text: films.length > 1 ? 'Names at the end 👀' : 'Movie name at the end 👀', payoff: 'film', why: `${what} revealed on the ending` });
    out.push({ text: 'Padam peru kadaisila 👀', payoff: 'film', why: `${what} revealed on the ending` });
  }
  if (one?.rating) {
    out.push({ text: 'My rating at the end ⭐', payoff: 'rating', why: `your rating (${one.rating}/5) is revealed on the ending` });
    out.push({ text: 'Kadaisila en rating ⭐', payoff: 'rating', why: `your rating (${one.rating}/5) is revealed on the ending` });
  }
  if (one && ctx.verdict.trim()) {
    out.push({ text: 'My verdict at the end 👇', payoff: 'verdict', why: `your verdict (“${ctx.verdict.trim()}”) is revealed on the ending` });
    out.push({ text: 'Paakalama vendama? Kadaisila 👇', payoff: 'verdict', why: `your verdict (“${ctx.verdict.trim()}”) is revealed on the ending` });
  }
  if (films.length > 1 && ctx.reel?.stage === 'upcoming' && films.some(f => whereLine(f))) out.push({ text: 'Dates at the end 📅', payoff: 'where', why: 'the ending shows when and where each one comes' });
  if (films.length > 1 && ctx.reel?.stage !== 'upcoming') {
    const top = films[films.length - 1].title;
    out.push({ text: 'Best one is at the end 🏆', payoff: 'top', why: `the ending shows “🏆 Top pick: ${top}” (the last film)` });
    out.push({ text: 'Wait for #1 🏆', payoff: 'top', why: `the ending shows “🏆 Top pick: ${top}” (the last film)` });
  }
  if (films.some(f => whereLine(f))) {
    if (desk === 'cinema') out.push({ text: 'Where it’s showing — at the end 🎟', payoff: 'where', why: 'the ending shows where it’s showing, big' });
    else out.push({ text: 'Where to watch — at the end 👀', payoff: 'where', why: 'the ending shows where to watch it, big' });
    out.push({ text: 'Enga paakalam? Kadaisila 👀', payoff: 'where', why: 'the ending shows where to watch it, big' });
  }
  if (ctx.story) out.push({ text: 'Why you should watch it 👇', payoff: 'story', why: 'the story slides (plot, highlights, why watch) follow' });
  out.push({ text: films.length > 1 ? 'Save this list 📌' : 'Save this for later 📌', payoff: 'none', why: 'no promise — just a nudge to save' });
  // a list isn't always a countdown: "the best one is at the end" only when you pick it — never the default
  return films.length > 1 ? [...out.filter(t => t.payoff !== 'top'), ...out.filter(t => t.payoff === 'top')] : out;
}

const MYSTERY: Record<GenreMood, string> = {
  horror: 'The scariest film you haven’t seen 😱',
  thriller: 'A twist you’ll never see coming 🤯',
  action: 'Pure mass — can you name it? 🔥',
  comedy: 'The funniest film you missed 😂',
  romance: 'The love story you missed ❤️',
  scifi: 'A mind-bender you missed 🤯',
  drama: 'A film that will break you 💔',
  true: 'A true story you never heard 😮',
  any: 'A gem you probably missed 💎',
};
const letters = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
const sameText = (a: string, b: string) => !!letters(b) && letters(a).includes(letters(b));

/** Clues for a mystery cover — genre, year, the tagline — never the name (a tagline that names the film is left out). */
export function mysteryClue(f: ReelFilm): string {
  const tag = f.tagline && f.title && !sameText(f.tagline, f.title) ? f.tagline : '';
  return tag || [f.genres?.split(',').slice(0, 2).map(x => x.trim()).join(' · '), f.year].filter(Boolean).join(' · ');
}

/** Hook lines for the mystery cover (the film is hidden; its name is the payoff at the end). */
export function mysteryHooks(films: ReelFilm[], ctx: ReelCtx = ctxFromFilms(films)): Hook[] {
  if (!films.length || !mysteryFits(ctx)) return [];
  return mysteryHooks0(films).map(h => ({ ...h, text: swapNoun(h.text, films) }));
}
function mysteryHooks0(films: ReelFilm[]): Hook[] {
  if (films.length > 1) {
    const sub = films.map(f => f.genres?.split(',')[0]?.trim()).filter(Boolean).join(' · ');
    return [`Guess these ${films.length} films 👀`, 'Can you name them all?', 'Evlo padam guess panna mudiyum? 👀', 'Comment how many you got 👇'].map(text => ({ text, sub, src: 'app' as const }));
  }
  const f = films[0];
  const sub = mysteryClue(f);
  return ['Guess the movie 👀', 'Indha padam enna? 👀', MYSTERY[genreMood(f.genres)], 'Can you name this film?', 'Comment if you know it 👇'].map(text => ({ text, sub, src: 'app' as const }));
}
