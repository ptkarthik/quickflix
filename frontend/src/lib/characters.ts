import { apiFetch } from '@/lib/api';

/** Character Spotlight — a film's characters, one character's sources & write-up, and the slides made from it. */

export type CharKind = 'movie' | 'tv';
export interface CharSearchHit { kind: CharKind; id: number; title: string; year: string | null; poster: string | null; language: string | null; overview: string }
export interface CastMember { personId: number; actor: string; character: string; photo: string | null; order: number; episodes?: number }
export interface FilmInfo { kind: CharKind; id: number; title: string; year: string | null; director: string | null; overview: string | null; poster: string | null; backdrop: string | null; language: string | null; genres: string[] }
export interface CriticNote { text: string; quote: string | null; who: string | null; source: string; url: string; about: 'character' | 'performance'; mine?: boolean }
export interface CharacterWriteup {
  intro: string;
  /** five beats; rise / peak are missing on write-ups made before the 10+ slide deck */
  arc: { introduction: string; rise?: string; turningPoint: string; peak?: string; ending: string };
  impact: string;
  /** why they rule the story */
  supremacy?: string;
  /** moments they dominate, in story order */
  powerMoves?: Array<{ title: string; text: string }>;
  traits?: string[];
  bonds?: string;
  /** "did you know" — from the casting / production / box office / legacy text only */
  facts?: string[];
  actorNote: string;
  praised: string[];
  criticised: string[];
  question: string;
  ai: boolean;
  model?: string;
}
export interface CharacterProfile {
  key: string;
  builtAt: string;
  film: FilmInfo;
  character: string;
  actor: { id: number; name: string; gender?: 'male' | 'female' | null; photo: string | null; bio: string | null; knownFor: Array<{ title: string; year: string | null; character: string | null }>; photos: string[] };
  sources: {
    filmArticle: { title: string; url: string } | null;
    wikiBusy?: boolean;
    characterArticle: { title: string; url: string; text: string } | null;
    plot: string[];
    casting: string[];
    legacy: string[];
    trivia?: string[];
  };
  critics: CriticNote[];
  writeup: CharacterWriteup;
  images: { stills: string[]; posters: string[]; character?: string[] };
}

/** inFilm: a still of this film, or a web page that names the film / character — safe for the slides */
export interface PhotoPick { ref: string; thumb: string; source: 'still' | 'web'; label: string; inFilm?: boolean }
export interface CharacterPhotos { photos: PhotoPick[]; checked: boolean; model?: string; note: string }

// ───────────────────────── character intelligence ─────────────────────────
export type LensGroup = 'dimensions' | 'discoveries' | 'audience';
/** the brain's sections: label in the app, top line on the slide, the slide's template */
export const LENSES: Array<{ id: string; group: LensGroup; label: string; kicker: string; layout: SlideLayout; hint: string }> = [
  { id: 'psychology', group: 'dimensions', label: 'Psychological architecture', kicker: 'INSIDE THE MIND', layout: 'standard', hint: 'wounds, fears, desires, beliefs, self-deception' },
  { id: 'arc', group: 'dimensions', label: 'Arc & transformation', kicker: 'THE ARC', layout: 'poster', hint: 'what kind of arc — and why it matters' },
  { id: 'narrative', group: 'dimensions', label: 'Narrative function', kicker: 'STORY FUNCTION', layout: 'split', hint: 'foil, catalyst, stakes, agency' },
  { id: 'symbolism', group: 'dimensions', label: 'Symbolism & subtext', kicker: 'READ BETWEEN THE LINES', layout: 'card', hint: 'symbols, motifs, irony, foreshadowing' },
  { id: 'performance', group: 'dimensions', label: 'Performance craft', kicker: 'THE PERFORMANCE', layout: 'poster', hint: "the actor's specific choices" },
  { id: 'visual', group: 'dimensions', label: 'Visual characterization', kicker: 'THE VISUAL LANGUAGE', layout: 'split', hint: 'costume, colour, framing, light, music' },
  { id: 'relationships', group: 'dimensions', label: 'Relationships & dynamics', kicker: 'THE DYNAMICS', layout: 'split', hint: 'power, rivalry, loyalty, betrayal' },
  { id: 'context', group: 'dimensions', label: 'Social & cultural context', kicker: 'THE CONTEXT', layout: 'standard', hint: 'class, gender, ideology, region, history' },
  { id: 'philosophy', group: 'dimensions', label: 'Moral philosophy', kicker: 'THE MORAL QUESTION', layout: 'quote', hint: 'ethics, justice, violence, ambiguity' },
  { id: 'archetype', group: 'dimensions', label: 'Archetypes & tropes', kicker: 'THE ARCHETYPE', layout: 'crown', hint: 'antihero, tragic hero, trickster — fit or subverted' },
  { id: 'legacy', group: 'dimensions', label: 'Audience perception & legacy', kicker: 'WHY WE REMEMBER', layout: 'poster', hint: 'why audiences connect, debate, misunderstand' },
  { id: 'creator', group: 'dimensions', label: 'Creator intent & behind the scenes', kicker: "THE CREATOR'S INTENT", layout: 'quote', hint: 'what the makers said, casting, inspiration' },
  { id: 'noticed', group: 'discoveries', label: 'Hidden details', kicker: 'DID YOU NOTICE?', layout: 'card', hint: 'details most viewers miss' },
  { id: 'openq', group: 'discoveries', label: 'Open questions', kicker: 'THE OPEN QUESTION', layout: 'quote', hint: 'what the film leaves unanswered' },
  { id: 'better', group: 'discoveries', label: 'Could have been better', kicker: 'COULD HAVE BEEN BETTER', layout: 'card', hint: 'weaknesses in writing or treatment' },
  { id: 'whatif', group: 'discoveries', label: 'What if…', kicker: 'WHAT IF…', layout: 'poster', hint: 'turning points that could change everything' },
  { id: 'ask', group: 'audience', label: 'Ask your followers', kicker: 'YOUR TURN', layout: 'quote', hint: 'debate-starting questions' },
  { id: 'poll', group: 'audience', label: 'This-or-that polls', kicker: 'THIS OR THAT?', layout: 'card', hint: 'two-option polls for the comments' },
];
export const LENS = Object.fromEntries(LENSES.map(l => [l.id, l])) as Record<string, (typeof LENSES)[number]>;
export const GROUP_LABEL: Record<LensGroup, string> = { dimensions: 'Research dimensions', discoveries: 'Discoveries', audience: 'For your audience' };

export interface Insight { kind: string; group: LensGroup; basis: 'fact' | 'analysis'; term: string | null; title: string; text: string; scene: string | null; options?: string[]; quote: string; outlet: string; url: string; sourceKind: string }
export interface Take { title: string; text: string }
export interface Quiz { question: string; options: string[]; answer: string; why: string; quote: string; outlet: string; url: string }
export interface CharacterIntel {
  key: string; builtAt: string;
  sources: Array<{ n: number; outlet: string; url: string; kind: string; chars: number }>;
  insights: Insight[]; takes: Take[]; quiz: Quiz[]; dropped: number; ai: boolean; model?: string;
  excerpts: Array<{ outlet: string; url: string; text: string }>;
  note: string;
}
const ROTATE: SlideLayout[] = ['card', 'split', 'poster', 'quote', 'standard'];
const hash = (t: string) => { let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); };
/** a stable id per insight / quiz / take — so the app knows which are already in the deck */
export const intelId = (kind: 'insight' | 'take' | 'quiz-q' | 'quiz-a', t: string) => `custom-intel-${kind}-${hash(t)}` as CharSlide['id'];
export const isIntelSlide = (s: Pick<CharSlide, 'id'>) => s.id.startsWith('custom-intel-');
/** the key an insight is known by (for "already in the deck") */
export const insightKey = (i: Pick<Insight, 'title' | 'quote'>) => i.title + i.quote;

/** An insight → its slide (pictures come from the caller: the character's photos first). Facts credit their source; analysis says it's analysis. */
export function insightSlide(i: Insight, image: string | null, prevLayout?: SlideLayout): CharSlide {
  const lens = LENS[i.kind] || LENS.noticed;
  let layout = lens.layout;
  if (layout === prevLayout) layout = ROTATE[(ROTATE.indexOf(layout) + 1) % ROTATE.length];
  const viewer = i.sourceKind === 'audience' ? `a viewer's review (TMDB)` : i.outlet;
  const credit = i.kind === 'ask' ? 'Comment your answer 👇' : i.kind === 'poll' ? 'Vote in the comments 👇'
    : i.basis === 'analysis' ? `Analysis · based on ${viewer}` : i.sourceKind === 'audience' ? `From ${viewer}` : `Source: ${i.outlet}`;
  const body = i.kind === 'poll' && i.options?.length === 2 ? `${i.text}\nA. ${i.options[0]}\nB. ${i.options[1]}` : i.text;
  return { id: intelId('insight', insightKey(i)), on: true, kicker: i.term ? `${lens.kicker} · ${i.term.toUpperCase()}` : lens.kicker, heading: i.kind === 'critics' ? i.outlet : i.title, body, image, posY: 35, layout, credit };
}
export function takeSlide(t: Take, image: string | null): CharSlide {
  return { id: intelId('take', t.text), on: true, kicker: 'MY TAKE', heading: t.title || 'My take', body: t.text, image, posY: 35, layout: 'quote', credit: 'My opinion' };
}
/** A quiz → two slides: the question (options A–D, "swipe for the answer") and the answer with its source. */
export function quizSlides(q: Quiz, image: string | null, image2: string | null): CharSlide[] {
  const L = 'ABCD';
  return [
    { id: intelId('quiz-q', q.question), on: true, kicker: 'QUIZ TIME', heading: q.question, body: `${q.options.map((o, i) => `${L[i]}. ${o}`).join('\n')}\nSwipe for the answer →`, image, posY: 35, layout: 'card', credit: 'Comment your answer 👇' },
    { id: intelId('quiz-a', q.question), on: true, kicker: 'THE ANSWER', heading: `${L[q.options.indexOf(q.answer)] || ''}. ${q.answer}`.replace(/^\. /, ''), body: q.why, image: image2, posY: 35, layout: 'poster', credit: `Source: ${q.outlet}` },
  ];
}

async function json<T>(r: Response): Promise<T> {
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { message?: string }).message || `Failed (${r.status})`);
  return j as T;
}
export const charactersApi = {
  search: async (q: string) => json<CharSearchHit[]>(await apiFetch(`/characters/search?q=${encodeURIComponent(q)}`)),
  cast: async (kind: CharKind, id: number) => json<{ film: FilmInfo; cast: CastMember[]; images: { stills: string[]; posters: string[] } }>(await apiFetch(`/characters/${kind}/${id}`)),
  profile: async (body: { kind: CharKind; id: number; personId: number; character: string; refresh?: boolean; rewrite?: boolean; ai?: boolean }) =>
    json<CharacterProfile>(await apiFetch('/characters/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 0)),
  /** pictures of this character: the film's stills + the web, face-checked by AI against the actor's photo (cached) */
  photos: async (body: { kind: CharKind; id: number; personId: number; character: string; refresh?: boolean }) =>
    json<CharacterPhotos>(await apiFetch('/characters/photos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 0)),
  /** character intelligence: insights from reviews & interviews (each backed by its source), quiz, takes (cached) */
  intel: async (body: { kind: CharKind; id: number; personId: number; character: string; refresh?: boolean }) =>
    json<CharacterIntel>(await apiFetch('/characters/intel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 0)),
  /** today's ready-made spotlights (or another day's) */
  daily: async (date?: string) => json<DailySet>(await apiFetch(`/characters/daily${date ? `?date=${date}` : ''}`)),
  dailyBuild: async (force = false) => json<DailySet>(await apiFetch(`/characters/daily/build${force ? '?force=true' : ''}`, { method: 'POST' }, 0)),
  dailyDecide: async (date: string, i: number, decision: 'accepted' | 'skipped' | null) =>
    json<DailySet>(await apiFetch(`/characters/daily/${date}/${i}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision }) })),
  dailySwap: async (date: string, i: number) => json<DailySet>(await apiFetch(`/characters/daily/${date}/${i}/swap`, { method: 'POST' }, 0)),
};

export interface DailyPick {
  slot: 'new' | 'legend-india' | 'legend-world' | 'series' | 'on-this-day'; label: string; reason: string;
  kind: CharKind; tmdbId: number; title: string; year: number | null; language: string | null; poster: string | null;
  personId: number | null; character: string | null; actor: string | null; photo: string | null; intro?: string;
  status: 'queued' | 'building' | 'ready' | 'failed'; error?: string; decision: 'accepted' | 'skipped' | null;
}
export interface DailySet { date: string; madeAt: string; picks: DailyPick[]; building: boolean }

/** Link to the Characters desk with a film already picked (the "Characters" button on every desk). */
export const charactersHref = (kind: string | null | undefined, tmdbId: number | null | undefined, title?: string) =>
  tmdbId ? `/characters?kind=${kind === 'tv' ? 'tv' : 'movie'}&id=${tmdbId}${title ? `&title=${encodeURIComponent(title)}` : ''}` : `/characters${title ? `?q=${encodeURIComponent(title)}` : ''}`;

// ───────────────────────── slides ─────────────────────────

export type SlideId =
  | 'cover' | 'intro'
  | 'arc1' | 'arc2' | 'arc3' | 'arc4' | 'arc5'
  | 'supremacy' | 'power1' | 'power2' | 'power3' | 'power4' | 'traits' | 'bonds' | 'facts'
  | 'impact' | 'critics' | 'verdict' | 'actor' | 'end';
export type CharDesign = 'spotlight' | 'noir' | 'dossier';
export const CHAR_DESIGNS: Array<{ id: CharDesign; label: string; hint: string }> = [
  { id: 'spotlight', label: 'Spotlight', hint: 'Big still on top, your theme’s colours and fonts' },
  { id: 'noir', label: 'Noir', hint: 'Full-bleed black & white, one accent colour, big chapter numbers' },
  { id: 'dossier', label: 'Dossier', hint: 'A case file: typewriter text, clipped photo, stamps' },
];
export interface CharSlide {
  /** a built-in slide, or one you added ("custom-…") */
  id: SlideId | `custom-${string}`;
  on: boolean;
  kicker: string;
  heading: string;
  body: string;
  /** a TMDB path (/abc.jpg), a full URL, or a blob: URL of your own picture */
  image: string | null;
  /** picture position (0 top – 100 bottom) */
  posY: number;
  /** the slide's template (see LAYOUTS_FOR) — 'standard' when not set */
  layout?: SlideLayout;
  /** the second picture ("after") of the U-turn template */
  image2?: string | null;
  /** "Source: The Hindu" / "Opinion" — shown in the slide's footer (insight, quiz and take slides) */
  credit?: string;
  /** a slide you added from the Reel maker's kinds (drawn by CharSpecialSlide, not the design's layouts) */
  kind?: CharSlideKind;
  /** hook slide: blur the picture away ("Guess the character") */
  mystery?: boolean;
  /** the ending slide drawn with one of the desks' ending designs (SlideDesigns OUTRO_DESIGNS); unset = the character's photo style */
  outro?: string;
  /** its background pattern (BACKDROPS id) */
  outroBg?: string;
}
export type CharSlideKind = 'hook' | 'poll' | 'rating' | 'signature';
export const CHAR_KIND_LABEL: Record<CharSlideKind, string> = { hook: 'Hook / question', poll: 'Comment poll', rating: 'My verdict', signature: 'My signature' };

/** A ready-to-edit slide of one of those kinds, written from the character (no AI). */
export function kindSlide(kind: CharSlideKind, p: CharacterProfile, id: CharSlide['id'], image: string | null, posY = 35): CharSlide {
  const name = shortName(p.character);
  const base = { id, on: true, kind, image, posY, kicker: '', heading: '', body: '' };
  if (kind === 'hook') return { ...base, kicker: p.film.title.toUpperCase(), heading: `Do you know ${name}’s full story?`, body: 'Swipe to find out →' };
  if (kind === 'poll') return { ...base, kicker: 'COMMENT 👇', heading: `${name}: hero or villain?`, body: '🦸 Hero\n😈 Villain\n🤷 A bit of both' };
  if (kind === 'rating') return { ...base, kicker: 'MY VERDICT', heading: 'Iconic 🔥', body: '★★★★★' };
  return { ...base, heading: '' };
}
/** one-tap lines for the heading of a hook / poll / verdict slide */
export function kindIdeas(kind: CharSlideKind, p: CharacterProfile): string[] {
  const name = shortName(p.character);
  if (kind === 'hook') return [`Do you know ${name}’s full story?`, 'Guess the character 👀', `Why everyone loves ${name} 👇`, `Is ${name} the greatest character in ${p.film.title}?`, `${name}: the full arc 🔥`, `Nobody talks about this side of ${name}`, 'Swipe if you’re a true fan 👉'];
  if (kind === 'poll') return [`${name}: hero or villain?`, `Rate ${name} out of 10 👇`, `Best ${name} scene? Comment 👇`, `Would ${p.film.title} work without ${name}?`, `${name} or the actor — who made it iconic?`];
  if (kind === 'rating') return ['Iconic 🔥', 'Legendary 👑', 'Underrated 💎', 'Overrated? 🤔', 'Masterclass acting 🎭', 'One of a kind ⭐'];
  return [];
}

// ───────────────────────── templates ─────────────────────────
export type SlideLayout = 'standard' | 'poster' | 'split' | 'card' | 'quote' | 'chapter' | 'turn' | 'crown' | 'list';
export const LAYOUT_LABEL: Record<SlideLayout, string> = {
  standard: 'Classic', poster: 'Poster', split: 'Split', card: 'Card', quote: 'Big quote', chapter: 'Chapter', turn: 'U-turn', crown: 'Crown', list: 'Numbered list',
};
export const LAYOUT_HINT: Record<SlideLayout, string> = {
  standard: 'The design’s own layout', poster: 'Full-bleed picture, huge heading', split: 'Picture on one side, words on the other',
  card: 'A framed card over the picture', quote: 'The text as one big quote', chapter: 'A giant chapter number over the picture',
  turn: 'Before → after: two pictures and the turn between them', crown: 'A crown, the name big and centred — for who rules', list: 'Each line as a numbered point',
};
/** the templates each slide can use (the first is its default) */
export function layoutsFor(id: CharSlide['id']): SlideLayout[] {
  if (id === 'critics' || id === 'verdict' || id === 'actor') return ['standard'];
  if (id === 'cover') return ['standard', 'poster', 'card', 'crown'];
  if (id === 'intro') return ['standard', 'split', 'card', 'poster'];
  if (id === 'arc3') return ['turn', 'chapter', 'split', 'standard', 'card'];
  if (/^arc\d$/.test(id)) return ['chapter', 'split', 'standard', 'card', 'poster', 'turn'];
  if (id === 'supremacy') return ['crown', 'poster', 'card', 'quote', 'standard'];
  if (/^power\d$/.test(id)) return ['poster', 'quote', 'card', 'split', 'crown', 'standard'];
  if (id === 'traits' || id === 'facts') return ['list', 'card', 'standard'];
  if (id === 'bonds') return ['split', 'card', 'standard', 'list'];
  if (id === 'impact') return ['quote', 'card', 'standard', 'poster'];
  if (id === 'end') return ['standard', 'card', 'poster', 'quote'];
  return ['standard', 'poster', 'split', 'card', 'quote', 'chapter', 'turn', 'crown', 'list'];
}
/** a mix through the deck, so it doesn't look the same slide after slide */
const DEFAULT_LAYOUT: Partial<Record<SlideId, SlideLayout>> = {
  arc1: 'chapter', arc2: 'split', arc3: 'turn', arc4: 'poster', arc5: 'chapter',
  supremacy: 'crown', power1: 'poster', power2: 'quote', power3: 'split', power4: 'card',
  traits: 'list', bonds: 'split', facts: 'list', impact: 'quote',
};

// ───────────────────────── he / she ─────────────────────────
export type Pronoun = 'he' | 'she' | 'they';
export const pronounFor = (g: 'male' | 'female' | null | undefined): Pronoun => (g === 'male' ? 'he' : g === 'female' ? 'she' : 'they');
const PRON: Record<Pronoun, { who: string; obj: string }> = { he: { who: 'WHO HE IS', obj: 'him' }, she: { who: 'WHO SHE IS', obj: 'her' }, they: { who: 'WHO THEY ARE', obj: 'them' } };
/** the words the slides use for a pronoun (to switch them later) */
export const pronounWords = (p: Pronoun) => ({ intro: PRON[p].who, impact: `Why the story needs ${PRON[p].obj}`, obj: PRON[p].obj });
export const SLIDE_LABEL: Record<SlideId, string> = {
  cover: 'Cover', intro: 'Intro',
  arc1: 'Arc 1 · Beginning', arc2: 'Arc 2 · Rise', arc3: 'Arc 3 · Turning point', arc4: 'Arc 4 · Peak', arc5: 'Arc 5 · The end',
  supremacy: 'Supremacy', power1: 'Supremacy moment 1', power2: 'Supremacy moment 2', power3: 'Supremacy moment 3', power4: 'Supremacy moment 4',
  traits: 'Defining traits', bonds: 'Allies & rivals', facts: 'Did you know?',
  impact: 'Impact on the film', critics: 'What critics said', verdict: 'Praised vs criticised', actor: 'The actor behind the role', end: 'Question / follow',
};
/** a slide's name in the editor: the built-in name, or the heading of one you added */
export const slideLabel = (s: Pick<CharSlide, 'id' | 'heading'> & { kind?: CharSlideKind }) => (s.id in SLIDE_LABEL ? SLIDE_LABEL[s.id as SlideId] : s.kind ? CHAR_KIND_LABEL[s.kind] : s.heading.trim().slice(0, 28) || 'Your slide');

/** the slides that tell the character's own story — the arc and their supremacy (the deck is built around these) */
export const CORE_SLIDES: SlideId[] = ['arc1', 'arc2', 'arc3', 'arc4', 'arc5', 'supremacy', 'power1', 'power2', 'power3', 'power4', 'traits'];
/** the deck aims for at least this many slides (Instagram allows 20) */
export const MIN_SLIDES = 10;

const pick = <T,>(a: T[], i: number) => a[i % Math.max(1, a.length)] ?? null;
/** "Raja Krishnappa Bairya 'Rocky'" → "Rocky"; "Michael Corleone" → "Michael" */
export const shortName = (character: string) => character.match(/['‘’"“]([^'‘’"“”]{2,24})['’"”]/)?.[1] || character.split(' ')[0];
const bullets = (a: string[] | undefined) => (a || []).map(t => `• ${t}`).join('\n');

/**
 * The slides, filled from the profile (every text is yours to edit) — built around the character's arc (five beats)
 * and their supremacy (why they rule + the moments they dominate). Critics, the actor and the impact are extra slides,
 * turned on only when the deck would otherwise be under 10 (impact is on when there is one).
 */
export function buildSlides(p: CharacterProfile, handle: string, pronoun: Pronoun = pronounFor(p.actor.gender)): CharSlide[] {
  const w = p.writeup;
  const pw = pronounWords(pronoun);
  const st = p.images.stills;
  /** the character's own pictures (Wikipedia article) — the cover and the intro when there are any */
  const ch = p.images.character || [];
  const yr = p.film.year ? ` (${p.film.year})` : '';
  const name = shortName(p.character);
  const pm = w.powerMoves || [];
  let still = 1;
  const next = () => pick(st, still++);
  const s = (id: SlideId, kicker: string, heading: string, body: string, image: string | null, on = true, posY = 35): CharSlide => ({ id, on: on && !!(heading || body), kicker, heading, body, image, posY });
  const arc = (n: number, id: SlideId, heading: string, text: string | undefined) => s(id, `THE ARC · ${String(n).padStart(2, '0')} / 05`, heading, text || '', next(), !!text);
  const slides: CharSlide[] = [
    s('cover', 'CHARACTER SPOTLIGHT', p.character, `${p.film.title}${yr} · played by ${p.actor.name}`, ch[0] || pick(st, 0) || p.film.poster, true, 30),
    s('intro', pw.intro, p.character, w.intro, ch[1] || next(), true),
    arc(1, 'arc1', 'Where it begins', w.arc.introduction),
    arc(2, 'arc2', 'The rise', w.arc.rise),
    arc(3, 'arc3', 'The turning point', w.arc.turningPoint),
    arc(4, 'arc4', 'At full power', w.arc.peak),
    arc(5, 'arc5', 'The end', w.arc.ending),
    s('supremacy', 'SUPREMACY', `Why ${name} rules`, w.supremacy || '', next(), !!w.supremacy),
    ...(['power1', 'power2', 'power3', 'power4'] as const).map((id, i) => s(id, `SUPREMACY MOMENT · ${String(i + 1).padStart(2, '0')}`, pm[i]?.title || '', pm[i]?.text || '', next(), !!pm[i]?.text)),
    s('traits', `WHAT MAKES ${name.toUpperCase()}`, 'Defining traits', bullets(w.traits), next(), !!w.traits?.length),
    s('bonds', 'ALLIES & RIVALS', `${name}’s world`, w.bonds || '', next(), !!w.bonds),
    s('facts', 'DID YOU KNOW?', 'Behind the role', bullets(w.facts), next(), !!w.facts?.length),
    s('impact', 'IMPACT', pw.impact, w.impact, next(), !!w.impact),
    s('critics', 'WHAT CRITICS SAID', `The verdict on ${name}`, '', next(), false),
    s('verdict', 'PRAISED vs CRITICISED', 'The good & the bad', '', next(), false),
    s('actor', 'THE ACTOR BEHIND THE ROLE', p.actor.name, w.actorNote, p.actor.photo, false, 20),
    s('end', 'YOUR TAKE', w.question || `What’s your favourite ${name} moment?`, `Follow ${handle} for more character deep-dives`, next() || p.film.backdrop, true),
  ];
  // under 10? bring in the extras that have something to show (critics' lines, the verdict, the actor)
  const has: Partial<Record<SlideId, boolean>> = {
    critics: p.critics.length > 0, verdict: w.praised.length + w.criticised.length > 0, actor: !!(w.actorNote || p.actor.bio),
  };
  for (const id of ['critics', 'actor', 'verdict'] as SlideId[]) {
    if (slides.filter(x => x.on).length >= MIN_SLIDES) break;
    const x = slides.find(y => y.id === id)!;
    if (has[id]) { x.on = true; if (id === 'actor' && !x.body) x.body = p.actor.bio || ''; }
  }
  // templates: a mix by default; the U-turn gets a second ("after") picture
  for (const x of slides) {
    x.layout = DEFAULT_LAYOUT[x.id as SlideId] || 'standard';
    if (x.layout === 'turn') x.image2 = next();
  }
  return slides;
}


/**
 * Numbers in the top lines follow the slides that are in the post, in their order: "THE ARC · 01 / 05" and
 * "SUPREMACY MOMENT · 01" are counted again after a slide is removed, added, duplicated or moved.
 * (Only these numbered top lines change — any other text you wrote stays as it is.)
 */
export function renumber(slides: CharSlide[]): CharSlide[] {
  const pad = (n: number) => String(n).padStart(2, '0');
  const groups: Array<{ re: RegExp; set: (k: string, n: number, total: number) => string }> = [
    { re: /^\s*THE ARC\b/i, set: (k, n, t) => k.replace(/\d{1,2}\s*\/\s*\d{1,2}/, `${pad(n)} / ${pad(t)}`) },
    { re: /^\s*SUPREMACY MOMENT\b/i, set: (k, n) => k.replace(/(·\s*)\d{1,2}\b/, `$1${pad(n)}`) },
  ];
  let out = slides;
  for (const g of groups) {
    const members = out.filter(s => s.on && g.re.test(s.kicker));
    out = out.map(s => {
      const i = members.indexOf(s);
      if (i < 0) return s;
      const kicker = g.set(s.kicker, i + 1, members.length);
      return kicker === s.kicker ? s : { ...s, kicker };
    });
  }
  return out;
}

/** A picture reference → a displayable URL (TMDB paths get the right size). */
export const imgUrl = (ref: string | null, size: 'w780' | 'w1280' | 'h632' | 'original' = 'w1280') =>
  !ref ? null : ref.startsWith('/') ? `https://image.tmdb.org/t/p/${size}${ref}` : ref;

const tag = (s: string) => s.normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');

export function charCaption(p: CharacterProfile, handle: string, w: CharacterWriteup = p.writeup, insightOutlets: string[] = []): string {
  const yr = p.film.year ? ` (${p.film.year})` : '';
  const tags = ['CharacterSpotlight', tag(p.film.title), tag(p.character), tag(p.actor.name), 'CinemaLovers'].filter(Boolean).map(t => `#${t}`);
  return [
    `🎭 Character Spotlight: ${p.character} — ${p.film.title}${yr}`,
    `Played by ${p.actor.name}${p.film.director ? ` · ${p.film.kind === 'tv' ? 'Created by' : 'Directed by'} ${p.film.director}` : ''}`,
    '',
    w.intro,
    '',
    w.supremacy ? `👑 ${w.supremacy}` : '',
    '',
    `Swipe → the full arc, ${(w.powerMoves || []).length ? 'the supremacy moments, ' : ''}what makes ${pronounWords(pronounFor(p.actor.gender)).obj}${(w.facts || []).length ? ' & facts you may not know' : ''}.`,
    '⚠️ Spoilers ahead.',
    '',
    w.question || `What's your favourite ${p.character} moment? 👇`,
    '',
    `Sources: ${['TMDB', p.sources.filmArticle || p.sources.characterArticle ? 'Wikipedia' : '', ...insightOutlets.filter(o => o !== 'Wikipedia' && !o.startsWith('TMDB'))].filter((x, i, a) => x && a.indexOf(x) === i).join(', ')}`,
    `Follow ${handle} for more character deep-dives`,
    '',
    tags.join(' '),
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
}
