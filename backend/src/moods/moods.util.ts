import { wikiToText } from '../extras/critics.util';

/**
 * Weekday moods: "Monday blues", "Friday fright"… Each mood = a kind of film (genres) + the words reviewers use for it.
 * A title joins a mood only when its ratings agree AND several different reviewers described it with those words —
 * nothing is guessed from the genre alone, and no AI is involved.
 */
export interface Mood {
  id: string;
  /** 0 = Sunday … 6 = Saturday */
  day: number;
  emoji: string;
  /** small line on top of the cover */
  kicker: string;
  /** {n} = number of titles */
  heading: string;
  sub: string;
  kind: 'movie' | 'tv';
  genre: RegExp;
  notGenre?: RegExp;
  /** word families: the word shown on the post → how reviewers write it */
  tone: Array<[string, RegExp]>;
  /** at least one reviewer must use one of these words (the mood's own idea, not just a nearby compliment)… */
  must?: string[];
  /** how many reviewers must use them (default 1) */
  mustBy?: number;
  /** …unless the film is of this kind anyway */
  mustUnless?: RegExp;
  yearTo?: number;
  maxSeasons?: number;
}

const t = (label: string, re: string): [string, RegExp] => [label, new RegExp(`\\b(?:${re})\\b`, 'gi')];
const FUNNY = [t('hilarious', 'hilarious(?:ly)?|hilarity|laugh[- ]out[- ]loud|uproarious(?:ly)?'), t('funny', 'funny|funniest|very amusing|comic gem|laughs|laugh riot'), t('witty', 'witty|wit')];
const WARM = [t('heart-warming', 'heart[- ]?warming|warm[- ]?hearted|warmth|big[- ]hearted'), t('uplifting', 'uplifting|feel[- ]?good|joyous|joyful|life[- ]affirming'), t('charming', 'charming|charm|delightful|delight|sweet')];

export const MOODS: Mood[] = [
  // Monday — tired, first day back
  { id: 'monday-blues', day: 1, emoji: '😌', kicker: 'Monday mood', heading: 'Monday Blues? Watch These', sub: 'feel-good films to fix your day', kind: 'movie', genre: /comedy|drama|family|romance|animation|music/i, notGenre: /horror|thriller|crime|war|action/i, tone: WARM },
  { id: 'monday-tired', day: 1, emoji: '😂', kicker: 'Tired after work?', heading: '{n} Comedies That Really Make You Laugh', sub: 'switch off and laugh', kind: 'movie', genre: /comedy/i, notGenre: /horror|war|thriller/i, tone: FUNNY },
  { id: 'monday-family', day: 1, emoji: '👨‍👩‍👧', kicker: 'Monday with family', heading: '{n} Films the Whole Family Will Love', sub: 'good for every age', kind: 'movie', genre: /family/i, notGenre: /horror/i, tone: [...WARM, t('magical', 'magical|enchanting|wonder|wondrous'), t('moving', 'moving|touching|emotional')] },
  // Tuesday — get going
  { id: 'tuesday-push', day: 2, emoji: '💪', kicker: 'Tuesday motivation', heading: 'Need a Push? Watch These', sub: 'true grit, big inspiration', kind: 'movie', genre: /drama|history|music|sport|documentary/i, notGenre: /horror/i, tone: [t('inspiring', 'inspiring|inspirational|inspires|inspired performance'), t('rousing', 'rousing|stirring|triumphant|triumph|crowd[- ]pleas(?:er|ing)'), t('uplifting', 'uplifting|life[- ]affirming|empowering')] },
  { id: 'tuesday-edge', day: 2, emoji: '😱', kicker: 'Tuesday tension', heading: '{n} Edge-of-Your-Seat Thrillers', sub: 'you won’t touch your phone', kind: 'movie', genre: /thriller/i, tone: [t('gripping', 'gripping|riveting|gripped'), t('tense', 'tense|tension|nail[- ]biting|nerve[- ](?:wracking|racking|shredding)|white[- ]knuckle'), t('suspenseful', 'suspense|suspenseful|edge[- ]of[- ](?:the|your)[- ]seat')] },
  { id: 'tuesday-clever', day: 2, emoji: '🧩', kicker: 'Can you solve it?', heading: '{n} Clever Mysteries With Great Twists', sub: 'trust nobody', kind: 'movie', genre: /mystery|crime/i, notGenre: /horror|animation|family|action/i, must: ['clever', 'twisty'], tone: [t('clever', 'clever|cleverly|ingenious|intricate|intricately'), t('twisty', 'twists?|twisty|surprises|unpredictable'), t('smart', 'smart|intelligent|sharp')] },
  // Wednesday — escape the middle of the week
  { id: 'wednesday-fantasy', day: 3, emoji: '🪄', kicker: 'Midweek escape', heading: '{n} Wonderful Fantasy Movies', sub: 'leave this world for two hours', kind: 'movie', genre: /fantasy/i, notGenre: /horror/i, tone: [t('magical', 'magic(?:al)?|enchanting|enchantment|spellbinding|wondrous|sense of wonder|wonderful'), t('imaginative', 'imaginative|imagination|inventive|visionary'), t('beautiful', 'beautiful(?:ly)?|gorgeous|breathtaking|stunning')] },
  { id: 'wednesday-mind', day: 3, emoji: '🌀', kicker: 'Midweek brain workout', heading: '{n} Mind-Bending Movies', sub: 'you’ll want to watch twice', kind: 'movie', genre: /science fiction|mystery|thriller|fantasy/i, notGenre: /family/i, must: ['mind-bending'], mustBy: 2, tone: [t('mind-bending', 'mind[- ]?(?:bending|blowing|boggling|bender)|cerebral|labyrinthine|dizzying|surreal|puzzles?|puzzling|brain[- ]?teas(?:er|ing)|dream[- ]?like|disorient(?:ing|ating)|non[- ]?linear'), t('thought-provoking', 'thought[- ]provoking|intelligent|philosophical|complex|complexity'), t('inventive', 'inventive|ingenious|audacious|originality|visionary')] },
  { id: 'wednesday-adventure', day: 3, emoji: '🗺️', kicker: 'Midweek adventure', heading: '{n} Great Adventures to Get Lost In', sub: 'no leave needed', kind: 'movie', genre: /adventure/i, notGenre: /horror/i, must: ['thrilling', 'spectacular'], tone: [t('thrilling', 'thrilling|exhilarating|exciting|rousing'), t('spectacular', 'spectacular|spectacle|breathtaking|epic|stunning'), t('fun', 'great fun|fun|entertaining|delight(?:ful)?')] },
  // Thursday — throwback & thoughtful
  { id: 'thursday-classic', day: 4, emoji: '🎞️', kicker: 'Throwback Thursday', heading: '{n} Timeless Classics Still Worth It', sub: 'old is gold', kind: 'movie', genre: /./, yearTo: 1996, tone: [t('a masterpiece', 'masterpiece|masterwork|greatest films?|one of the (?:best|greatest)'), t('a classic', 'classic|timeless|landmark|influential'), t('brilliant', 'brilliant(?:ly)?|superb(?:ly)?|perfect(?:ly)?')] },
  { id: 'thursday-stay', day: 4, emoji: '💭', kicker: 'Thursday thoughts', heading: '{n} Films That Stay With You', sub: 'you’ll think about them for days', kind: 'movie', genre: /drama/i, notGenre: /horror|comedy/i, tone: [t('powerful', 'powerful(?:ly)?|devastating(?:ly)?|shattering'), t('unforgettable', 'unforgettable|haunting(?:ly)?|lingers?|indelible'), t('profound', 'profound(?:ly)?|thought[- ]provoking|humane|humanity')] },
  { id: 'thursday-slowburn', day: 4, emoji: '🕯️', kicker: 'Lights off tonight', heading: '{n} Atmospheric Slow Burns', sub: 'patience pays off', kind: 'movie', genre: /thriller|mystery|horror|crime/i, tone: [t('atmospheric', 'atmospheric|atmosphere|moody|brooding'), t('slow-burning', 'slow[- ]burn(?:ing)?|simmering|deliberate(?:ly)? pac(?:ed|ing)'), t('unsettling', 'unsettling|unnerving|eerie|dread|ominous')] },
  // Friday — the weekend starts
  { id: 'friday-fright', day: 5, emoji: '👻', kicker: 'Friday fright night', heading: 'The {n} Most Haunting Thrillers', sub: 'don’t watch alone', kind: 'movie', genre: /horror|thriller|mystery/i, notGenre: /action|science fiction|comedy|animation|adventure/i, must: ['haunting'], mustUnless: /horror/i, tone: [t('haunting', 'haunting(?:ly)?|haunted me|haunts'), t('terrifying', 'terrifying(?:ly)?|scary|scariest|frightening|scares|terror'), t('chilling', 'chilling(?:ly)?|creepy|disturbing(?:ly)?|eerie|unsettling|unnerving')] },
  { id: 'friday-adrenaline', day: 5, emoji: '💥', kicker: 'Weekend starts now', heading: '{n} Pure Adrenaline Action Movies', sub: 'turn the volume up', kind: 'movie', genre: /action/i, tone: [t('thrilling', 'thrilling|exhilarating|electrifying|adrenaline'), t('relentless', 'relentless(?:ly)?|breakneck|non[- ]?stop|kinetic|propulsive'), t('spectacular', 'spectacular(?:ly)?|spectacle|stunning|action sequences|stunts|choreograph(?:y|ed)')] },
  { id: 'friday-crime', day: 5, emoji: '🔫', kicker: 'Friday night crime', heading: '{n} Gritty Crime Stories', sub: 'no heroes here', kind: 'movie', genre: /crime/i, notGenre: /comedy|animation/i, tone: [t('gritty', 'gritty|grit|raw|brutal(?:ly)?|visceral'), t('gripping', 'gripping|riveting|compelling|taut'), t('dark', 'dark|darkly|bleak|grim')] },
  // Saturday — company
  { id: 'saturday-date', day: 6, emoji: '💞', kicker: 'Saturday date night', heading: '{n} Romantic Movies for Date Night', sub: 'one blanket, two people', kind: 'movie', genre: /romance/i, notGenre: /horror|war/i, tone: [t('romantic', 'romantic|love story|romance'), t('full of chemistry', 'chemistry'), t('charming', 'charming|charm|tender(?:ness)?|sweet|delightful')] },
  { id: 'saturday-epic', day: 6, emoji: '🏔️', kicker: 'Big Saturday night', heading: '{n} Epic Movies for a Big Night', sub: 'biggest screen you have', kind: 'movie', genre: /history|war|adventure|action|science fiction/i, notGenre: /comedy/i, tone: [t('epic', 'epic|sweeping|grand(?:eur)?|monumental'), t('spectacular', 'spectacular(?:ly)?|spectacle|awe[- ]inspiring|majestic'), t('breathtaking', 'breathtaking(?:ly)?|stunning(?:ly)?|immersive')] },
  { id: 'saturday-animation', day: 6, emoji: '🎨', kicker: 'Saturday movie night', heading: '{n} Animated Films Adults Love Too', sub: 'not just for kids', kind: 'movie', genre: /animation/i, tone: [t('beautiful', 'beautiful(?:ly)?|gorgeous|stunning|breathtaking'), t('moving', 'moving|touching|poignant|emotional|heartfelt'), t('imaginative', 'imaginative|imagination|inventive|magical|charming')] },
  // Sunday — slow down
  { id: 'sunday-cry', day: 0, emoji: '🥹', kicker: 'Sunday feelings', heading: 'Need a Good Cry? Watch These', sub: 'keep tissues ready', kind: 'movie', genre: /drama|romance/i, notGenre: /horror|action/i, tone: [t('heartbreaking', 'heart[- ]?(?:breaking|rending|wrenching)|tear[- ]?jerker|tears|devastating'), t('moving', 'moving|touching|affecting|poignant|poignancy'), t('emotional', 'emotional(?:ly)?|tender(?:ness)?|bittersweet')] },
  { id: 'sunday-beautiful', day: 0, emoji: '🌅', kicker: 'Slow Sunday', heading: '{n} Beautiful Films for a Quiet Sunday', sub: 'slow down and look', kind: 'movie', genre: /drama|romance|animation|fantasy/i, notGenre: /horror|thriller|action|crime/i, tone: [t('beautiful', 'beautiful(?:ly)?|gorgeous|visually (?:stunning|striking)|exquisite(?:ly)?'), t('poetic', 'poetic|lyrical|dreamlike|meditative|graceful'), t('gentle', 'gentle|quiet(?:ly)?|tender(?:ness)?|delicate')] },
  { id: 'sunday-binge', day: 0, emoji: '📺', kicker: 'Sunday binge', heading: '{n} Series You Can Finish This Sunday', sub: 'one season each', kind: 'tv', genre: /./, maxSeasons: 1, tone: [t('gripping', 'gripping|riveting|compelling|addictive|tense'), t('powerful', 'powerful|devastating|moving|emotional|harrowing'), t('brilliant', 'brilliant(?:ly)?|superb|masterpiece|outstanding|excellent')] },
];

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// ───────────────────────── what reviewers wrote ─────────────────────────

/** one reviewer's words about a title ("who" = the outlet, or a numbered viewer review) */
export interface Voice { who: string; critic: boolean; text: string }

const OUTLET = /\b(times|post|guardian|variety|reporter|empire|herald|tribune|telegraph|independent|newspaper|news|observer|magazine|rolling stone|newsweek|express|hindu|chronicle|today|journal|globe|entertainment weekly|indiewire|ign|screen rant|collider|slant|sight (?:&|and) sound|new yorker|vulture|wire|quint|rediff|firstpost|scroll|film companion|village voice|total film|time out|time|slate|salon|vox|a\.?v\.? club|polygon|the verge|little white lies|rogerebert)\b/i;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** the article's "Critical response" / "Reception" section (with its sub-sections) as wikitext */
export function receptionSection(wikitext: string): string {
  const heads = [...wikitext.matchAll(/^(={2,5})\s*(.+?)\s*\1\s*$/gm)].map(m => ({ level: m[1].length, name: m[2], at: m.index, end: m.index + m[0].length }));
  const pick = heads.find(h => /^critical (response|reception|reviews?|reaction|analysis)|^critics/i.test(h.name)) || heads.find(h => /^(critical )?(reception|reviews?|response)\b/i.test(h.name));
  if (!pick) return '';
  const next = heads.find(h => h.at > pick.at && h.level <= pick.level);
  return wikitext.slice(pick.end, next ? next.at : undefined);
}

/** Each sentence of the section, filed under the outlet it quotes ("He added…" stays with the outlet before it). */
export function criticVoices(wikitext: string, title: string): Voice[] {
  const sec = receptionSection(wikitext);
  if (!sec) return [];
  const out = new Map<string, string[]>();
  const put = (who: string, s: string) => out.set(who, [...(out.get(who) || []), s]);
  const text = wikiToText(sec);
  const sentences = text.replace(/^=+.*=+$/gm, '\n').split(/\n+|(?<!\b[A-Z]\.)(?<!\b(?:Dr|Mr|Mrs|Ms|St|Jr|Sr)\.)(?<=[.!?]["”]?)\s+(?=[A-Z"“])/);
  let last: string | null = null;
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) { last = null; continue; }
    const plain = s.replace(/''/g, '').replace(/\s+/g, ' ');
    if (/consensus/i.test(s)) { put('Rotten Tomatoes consensus', plain); last = null; continue; }
    const named = [...s.matchAll(/''([^']{2,50})''/g)].map(m => m[1].trim()).filter(x => x.toLowerCase() !== title.toLowerCase());
    const byline = s.match(/[A-Z][\w.’'-]+,? (?:of|from|for|writing (?:for|in)|in|at) (?:the )?''([^']{2,50})''/)?.[1]?.trim();
    const outlet = named.find(x => OUTLET.test(x)) || (byline && byline.toLowerCase() !== title.toLowerCase() ? byline : null) || s.match(/\b(Roger Ebert|IGN|IndieWire|RogerEbert\.com|BBC|NPR|CNN|Rediff(?:\.com)?|Sify|Firstpost|Film Companion|Bollywood Hungama)\b/)?.[1] || null;
    if (outlet) { last = outlet; put(outlet, plain); } else if (last && /^(he|she|they|the (?:reviewer|critic)|however|but|also|further)\b/i.test(s)) put(last, plain);
    else last = null;
  }
  return [...out].map(([who, xs]) => ({ who, critic: true, text: xs.join(' ').slice(0, 900) }));
}

const NEGATED = /\b(?:not|never|isn['’]t|wasn['’]t|doesn['’]t|aren['’]t|hardly|barely|lacks?|lacking|lacked|without|fails?|failed|failing|less|least|neither|nor|no|devoid|rather than|supposed(?:ly)?|trying to be|tries to be|attempts? at)\s+(?:[\w’'-]+\s+){0,3}$/i;

/** the mood's words one reviewer used — skipping "not funny", "lacks charm" and words that are in the film's own title */
export function toneIn(text: string, mood: Pick<Mood, 'tone'>, title: string): string[] {
  const body = title.length > 2 ? text.replace(new RegExp(esc(title), 'gi'), '—') : text;
  return mood.tone.filter(([, re]) => [...body.matchAll(re)].some(m => !NEGATED.test(body.slice(Math.max(0, m.index - 60), m.index)))).map(([label]) => label);
}

/** the outlet's name for the small print — not aggregators, summaries or film titles that look like one */
function creditName(v: Voice): string | null {
  const n = v.who.replace(/[\s,;:.]+$/, '').trim();
  return v.critic && n.length > 2 && !/consensus|strikes back|greatest films|^48 hrs|^(msn|yahoo|aol|dailymotion|youtube|imdb)\b/i.test(n) ? n : null;
}

export interface Agreement { reviewers: number; critics: string[]; words: string[] }
/** how many different reviewers describe the title in this mood's words */
export function agreementOf(voices: Voice[], mood: Pick<Mood, 'tone' | 'must' | 'mustBy' | 'mustUnless'>, title: string, genres = ''): Agreement {
  const words = new Map<string, number>();
  const critics: string[] = [];
  let reviewers = 0;
  for (const v of voices) {
    const hit = toneIn(v.text, mood, title);
    if (!hit.length) continue;
    reviewers++;
    const name = creditName(v);
    if (name && !critics.includes(name)) critics.push(name);
    hit.forEach(w => words.set(w, (words.get(w) || 0) + 1));
  }
  if (mood.must && !(mood.mustUnless && mood.mustUnless.test(genres)) && !mood.must.some(w => (words.get(w) || 0) >= (mood.mustBy || 1))) return { reviewers: 0, critics: [], words: [] };
  return { reviewers, critics, words: [...words].filter(([, n]) => n >= 2 || reviewers < 3).sort((a, b) => b[1] - a[1]).map(([w]) => w) };
}

// ───────────────────────── ratings that agree ─────────────────────────

export interface Scores { imdbRating: number | null; imdbVotes: number | null; tmdbRating: number | null; tmdbVotes: number | null; rtCritics: number | null; metascore: number | null }
export const INDIAN = new Set(['ta', 'te', 'ml', 'kn', 'hi', 'mr', 'bn', 'pa', 'gu', 'or', 'as', 'ur']);

/** Every rating we hold is good, from at least two independent sources (a missing one doesn't count either way). */
export function ratingsAgree(s: Scores, indian: boolean): boolean {
  const checks: boolean[] = [];
  if (s.imdbRating != null && (s.imdbVotes || 0) >= (indian ? 2000 : 15000)) checks.push(s.imdbRating >= 7);
  if (s.tmdbRating != null && (s.tmdbVotes || 0) >= (indian ? 15 : 150)) checks.push(s.tmdbRating >= 6.6);
  if (s.rtCritics != null) checks.push(s.rtCritics >= 70);
  if (s.metascore != null) checks.push(s.metascore >= 58);
  return checks.length >= 2 && checks.every(Boolean);
}

export const fitsKind = (m: Mood, w: { kind: string; genres: string | null; year: number | null; seasons?: number | null }) =>
  w.kind === m.kind && m.genre.test(w.genres || '') && !(m.notGenre && m.notGenre.test(w.genres || '')) && !(m.yearTo && (w.year || 9999) > m.yearTo) && !(m.maxSeasons && (w.seasons || 99) > m.maxSeasons);

// ───────────────────────── the words on the post ─────────────────────────

/** "6 reviewers found it haunting or chilling" — the reason on the slide, no names; counts only those two words */
export function whyLine(voices: Voice[], mood: Pick<Mood, 'tone'>, a: Agreement, title: string): string {
  const w = a.words.slice(0, 2);
  const n = voices.filter(v => toneIn(v.text, mood, title).some(x => w.includes(x))).length;
  // two is enough to agree, but the number itself only impresses from three
  return w.length && n >= 2 ? `${n >= 3 ? `${n} reviewers` : 'Reviewers'} found it ${w.join(' or ')}` : '';
}

/** the story in one or two sentences, never cut in the middle of a word */
export function shortStory(overview: string | null, max = 170): string {
  const o = (overview || '').replace(/\s+/g, ' ').trim();
  if (o.length <= max) return o;
  let s = '';
  for (const x of o.split(/(?<!\b(?:Dr|Mr|Mrs|Ms|St|Jr|Sr|Lt|Sgt|Capt|Col|Gen|Prof|No|vs|[A-Z])\.)(?<=[.!?])\s+/)) { if ((s ? s.length + 1 : 0) + x.length > max) break; s = s ? `${s} ${x}` : x; }
  return s.length >= 40 ? s : `${o.slice(0, max - 1).replace(/[\s,;:–—-]+\S*$/, '')}…`;
}

/** stable shuffle: the same week always gives the same list, a new week a new one */
export function weekMix(id: string, week: string): number {
  let h = 2166136261;
  for (const c of `${week}|${id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h / 4294967296;
}
