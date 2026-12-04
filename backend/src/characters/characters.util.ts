/**
 * Character Spotlight — the pure parts: finding a character in Wikipedia text, picking critics' sentences that are
 * really about the character (or the actor's performance), the AI prompt and reading its answer, and the no-AI
 * write-up made only from the sentences found.
 *
 * The rule everywhere: nothing is invented. Critics' lines are exact sentences from a source with its link; the AI
 * only summarises the text it is given, and the no-AI path just arranges those same sentences.
 */

export interface WikiSection { heading: string; level: number; text: string }
export interface CriticNote {
  /** the exact sentence from the source */
  text: string;
  /** the words inside quotation marks, when the sentence quotes someone */
  quote: string | null;
  /** who said it, when the sentence names them ("Roger Ebert", "The New York Times") */
  who: string | null;
  source: string;
  url: string;
  /** what it is about: the character, or the actor's performance */
  about: 'character' | 'performance';
}
/** five beats, in story order: how we meet them → their rise → the turn → their peak (at full power) → the end */
export interface CharacterArc { introduction: string; rise: string; turningPoint: string; peak: string; ending: string }
/** a moment the character shows their power / dominance (from the plot) */
export interface PowerMove { title: string; text: string }
export interface CharacterWriteup {
  intro: string;
  arc: CharacterArc;
  impact: string;
  /** what makes them formidable — why they rule the story */
  supremacy: string;
  /** up to 4 moments they dominate, in story order */
  powerMoves: PowerMove[];
  /** up to 4 defining traits, each with the moment that shows it */
  traits: string[];
  /** allies & rivals, as the text says */
  bonds: string;
  /** up to 4 "did you know" facts — only from the casting / production / legacy / box-office text */
  facts: string[];
  actorNote: string;
  /** short summaries of what critics praised / criticised (from the critics' notes only) */
  praised: string[];
  criticised: string[];
  question: string;
  ai: boolean;
  model?: string;
}

/** "Michael Corleone (uncredited)" / "Luca Brasi / Narrator" → "Michael Corleone" */
export function cleanCharacter(s: string): string {
  return (s || '')
    .split(/\s*\/\s*/)[0]
    .replace(/\((?:uncredited|voice|archive footage|as [^)]*)\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP = new Set(['the', 'mr', 'mrs', 'ms', 'dr', 'don', 'sir', 'lady', 'lord', 'young', 'old', 'big', 'little', 'man', 'woman', 'boy', 'girl', 'officer', 'detective', 'captain', 'agent', 'king', 'queen', 'self', 'himself', 'herself']);
const words = (s: string) => s.split(/[\s'’.-]+/).map(w => w.trim()).filter(w => w.length > 2 && !STOP.has(w.toLowerCase()));

/**
 * The names a character goes by in text: the full name, then each single name that no other character in the cast
 * shares ("Brasi" is safe; "Corleone" is shared by the whole family, so it isn't used).
 */
export function nameKeys(character: string, others: string[] = []): string[] {
  const full = cleanCharacter(character);
  if (!full) return [];
  const mine = words(full);
  const theirs = new Set(others.map(cleanCharacter).filter(o => o && o.toLowerCase() !== full.toLowerCase()).flatMap(words).map(w => w.toLowerCase()));
  const keys = [full, ...mine.filter(w => !theirs.has(w.toLowerCase()))];
  // a one-word name keeps itself; "Don Vito Corleone" → also "Vito Corleone"
  if (mine.length >= 2) keys.splice(1, 0, mine.slice(-2).join(' '));
  return [...new Set(keys.filter(k => k.length > 2))];
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const mentionRe = (keys: string[]) => (keys.length ? new RegExp(`(^|[^\\p{L}])(${keys.map(esc).join('|')})(?![\\p{L}])`, 'iu') : /$^/);

/** Sentences of a text (keeps "Mr. Smith", "St. Louis" and decimals together). */
export function sentences(text: string): string[] {
  return (text || '')
    .replace(/\s+/g, ' ')
    .replace(/\b(Mr|Mrs|Ms|Dr|St|Jr|Sr|vs|No)\./g, '$1․')
    // a name's initial ("Vasishta N. Simha", "A. R. Rahman") isn't the end of a sentence
    .replace(/(^|[\s(])([A-Z])\.(?=\s[A-Z])/g, '$1$2․')
    .split(/(?<=[.!?]["”’]?)\s+(?=["“‘]?[A-Z0-9])/)
    .map(s => s.replace(/․/g, '.').trim())
    .filter(s => s.length > 8);
}

/** Wikipedia's plain-text extract ("== Plot ==" headings) → sections. */
export function splitSections(extract: string): WikiSection[] {
  const out: WikiSection[] = [{ heading: 'Lead', level: 1, text: '' }];
  for (const line of (extract || '').split('\n')) {
    const m = line.match(/^(={2,6})\s*(.+?)\s*\1\s*$/);
    if (m) out.push({ heading: m[2], level: m[1].length, text: '' });
    else out[out.length - 1].text += line + '\n';
  }
  return out.map(s => ({ ...s, text: s.text.trim() })).filter(s => s.text || s.level > 1);
}

/** All the text under headings matching `re` (their sub-sections included). */
export function sectionText(secs: WikiSection[], re: RegExp): string {
  const parts: string[] = [];
  for (let i = 0; i < secs.length; i++) {
    if (!re.test(secs[i].heading)) continue;
    parts.push(secs[i].text);
    for (let j = i + 1; j < secs.length && secs[j].level > secs[i].level; j++) parts.push(secs[j].text);
  }
  return parts.filter(Boolean).join('\n');
}

export const mentions = (text: string, keys: string[]) => {
  const re = mentionRe(keys);
  return sentences(text).filter(s => re.test(s));
};

const PRONOUN = /\b(he|she|they|him|her|his|hers|their|them)\b/i;
/**
 * Plot sentences about the character, each with the sentence before it when a pronoun comes before the character's
 * name — "To protect his reputation, he hires Eeswaran" means nothing without "A rising television star … beats her
 * unconscious." (alone, the AI guessed the film's hero was "he").
 */
export function mentionsInContext(text: string, keys: string[]): string[] {
  const re = mentionRe(keys);
  const all = sentences(text);
  const out: string[] = [];
  all.forEach((s, i) => {
    const m = re.exec(s);
    if (!m) return;
    const before = s.slice(0, m.index + (m[1]?.length || 0));
    const needsPrev = i > 0 && PRONOUN.test(before) && !re.test(all[i - 1]);
    const line = needsPrev ? `${all[i - 1]} ${s}` : s;
    // the previous line already ends with this sentence's context → don't repeat it
    if (out.length && needsPrev && out[out.length - 1].endsWith(all[i - 1])) out[out.length - 1] = `${out[out.length - 1]} ${s}`;
    else out.push(line);
  });
  return out;
}

const OPINION = /\b(critic\w*|review\w*|prais\w*|acclaim\w*|lauded|hailed|panned|performance|portrayal|portrayed\s+\w+ly|regarded|considered one|ranked|named (?:one|among)|greatest|best (?:villain|character|performance)|iconic|memorable|scene-stealing|chilling|menacing|audiences)\b/i;
const QUOTE = /[“"]([^”"]{8,320})[”"]/;
/** "Roger Ebert wrote …", "… wrote Pauline Kael in The New Yorker", "Variety called …" */
export function whoSaid(s: string): string | null {
  const verbs = '(?:wrote|said|called|described|praised|noted|observed|commented|stated|argued|felt|believed|considered|named|ranked|listed|singled out|highlighted|lauded|criticized|criticised)';
  // "The Village Voice's Andrew Sarris believed …" → "Andrew Sarris of The Village Voice"
  const c = s.match(new RegExp(`((?:The\\s)?(?:[A-Z][\\p{L}.&-]+\\s?){1,4})['’]s\\s((?:[A-Z][\\p{L}'’.-]+\\s){1,3})${verbs}\\b`, 'u'));
  if (c) return `${c[2].trim()} of ${c[1].trim()}`;
  const name = "((?:[A-Z][\\p{L}'’.-]+\\s?){1,4}(?:of|for|at)\\s(?:The\\s)?(?:[A-Z][\\p{L}'’.&-]+\\s?){1,4}|(?:The\\s)?(?:[A-Z][\\p{L}'’.&-]+\\s?){1,4})";
  const a = s.match(new RegExp(`${name}\\s?${verbs}\\b`, 'u'));
  if (a && !/^(He|She|They|It|The film|The character|In|However|Critics?|Reviewers?|This|His|Her|Some|Many|Others)\s?$/.test(a[1].trim())) return a[1].trim();
  // "… wrote Pauline Kael" — only right after a quote or a comma, so "felt Puzo and Coppola had …" isn't read as a critic
  const b = s.match(new RegExp(`[”",]\\s?(?:wrote|said|noted|observed|commented|argued|added)\\s(?:by\\s)?${name}`, 'u'));
  return b ? b[1].trim().replace(/[.,;:]+$/, '').replace(/\s(?:as|that|the)$/, '') : null;
}

/**
 * Critics' sentences about this character (or the actor's work in the role), from the Reception / Legacy text.
 * Exact sentences only — each keeps its source and link.
 */
export function criticNotes(text: string, charKeys: string[], actorKeys: string[], source: string, url: string, max = 10): CriticNote[] {
  const c = mentionRe(charKeys);
  const a = mentionRe(actorKeys);
  const seen = new Set<string>();
  const out: CriticNote[] = [];
  for (const s of sentences(text)) {
    const aboutChar = c.test(s);
    if (!aboutChar && !a.test(s)) continue;
    if (seen.has(s)) continue;
    // an opinion, not a plot point: someone named says it, or it's critic / reception language
    if (!whoSaid(s) && !OPINION.test(s)) continue;
    seen.add(s);
    // box office / award lists aren't opinions
    if (/\b(grossed|box office|\$\d|nominat\w+ for|won the|academy award for best)\b/i.test(s) && !QUOTE.test(s)) continue;
    out.push({ text: s.slice(0, 600), quote: s.match(QUOTE)?.[1]?.trim() || null, who: whoSaid(s), source, url, about: aboutChar ? 'character' : 'performance' });
  }
  // quoted, attributed lines first
  return out.sort((x, y) => Number(!!y.quote) + Number(!!y.who) - (Number(!!x.quote) + Number(!!x.who))).slice(0, max);
}

export interface PromptInput {
  film: { title: string; year: string | null; kind: string; director: string | null; overview: string | null };
  character: string;
  actor: string;
  plot: string[];
  characterArticle: string | null;
  casting: string[];
  /** pop culture / legacy sentences */
  legacy?: string[];
  /** production / filming / box office / awards sentences about the film — for "did you know" facts */
  trivia?: string[];
  actorBio: string | null;
  critics: CriticNote[];
}

export function PROFILE_PROMPT(p: PromptInput): string {
  const crit = p.critics.map((c, i) => `[${i + 1}] ${c.text}`).join('\n');
  return [
    `You write a 10+ slide "character spotlight" carousel for an Instagram film reviewer about ${p.character} (played by ${p.actor}) in ${p.film.title}${p.film.year ? ` (${p.film.year})` : ''}, a ${p.film.kind === 'tv' ? 'series' : 'film'}${p.film.director ? ` by ${p.film.director}` : ''}. The focus is the character's ARC and their SUPREMACY — what makes them rule the story.`,
    'Use ONLY the source text below. Do not add events, quotes, awards, numbers or opinions that are not in it. If the text does not cover something, write "" (or an empty array) for it.',
    `WHO DID WHAT must be exactly as written: never guess who "he", "she" or "they" is — only name a person when the text names them for that action. If a sentence says "he hires ${p.character}" and the text doesn't say who "he" is, write "someone hires ${p.character}" (or leave it out). Never link two characters (hires, kills, loves, works for…) unless a sentence says so.`,
    'Spoilers are fine (the reviewer marks them). Each text: 1–2 short, vivid, punchy sentences, under 230 characters, plain English, no hashtags, no emojis. Never repeat the same event in two fields.',
    'arc: five beats in story order — introduction (how we meet them), rise (how they grow / gain power), turningPoint (the moment everything changes), peak (them at full power), ending (where they end up). Each a different event.',
    'supremacy: why this character dominates — their edge, as shown by what they do in the text.',
    'powerMoves: up to 4 different moments where they show their power or dominance, in story order, each {"title":"2–5 word punchy title","text":"what happens"}. Use events the arc beats did not already use when the text has them.',
    'traits: up to 4 defining traits, each "Trait — the moment that shows it" (under 110 characters).',
    'bonds: their key allies and rivals, only as the text describes them.',
    'facts: up to 4 surprising "did you know" facts from the casting / production / box office / legacy text only (numbers exactly as written). Prefer facts about this character or actor; otherwise about the film.',
    'praised / criticised: up to 3 each, short phrases summarising ONLY the numbered critics\' notes below, each with the number of the note it comes from — never from the other text, never invented. Empty arrays if there are no notes.',
    'Reply as JSON only: {"intro":"who the character is","arc":{"introduction":"","rise":"","turningPoint":"","peak":"","ending":""},"supremacy":"","powerMoves":[{"title":"","text":""}],"traits":[""],"bonds":"","facts":[""],"impact":"why the story needs this character","actorNote":"how the actor played / got the role","praised":[{"text":"","note":1}],"criticised":[{"text":"","note":2}],"question":"a question to ask followers about this character"}',
    '',
    `Film summary: ${p.film.overview || '(none)'}`,
    `Plot sentences mentioning ${p.character} (with the sentence before when it says who "he"/"she" is):\n${p.plot.join('\n') || '(none)'}`,
    `About the character:\n${p.characterArticle || '(none)'}`,
    `Legacy / pop culture:\n${(p.legacy || []).join('\n') || '(none)'}`,
    `Casting / production notes:\n${p.casting.join('\n') || '(none)'}`,
    `Production / box office / awards (for facts):\n${(p.trivia || []).join('\n') || '(none)'}`,
    `About ${p.actor}:\n${p.actorBio || '(none)'}`,
    `Critics' notes:\n${crit || '(none)'}`,
  ].join('\n').slice(0, 20000);
}

const str = (x: unknown, n = 260) => (typeof x === 'string' ? x.replace(/\s*#[\p{L}\p{N}_]+/gu, '').replace(/\s+/g, ' ').trim().slice(0, n) : '');
/** praised / criticised points — each must name a real critics' note (1…n), or it's dropped */
const notes = (x: unknown, n: number) => (Array.isArray(x) ? x
  .filter(v => { const k = Number((v as { note?: unknown })?.note); return Number.isInteger(k) && k >= 1 && k <= n; })
  .map(v => str((v as { text?: unknown }).text, 120)).filter(Boolean).slice(0, 3) : []);

/** The AI's answer, cleaned — null when it isn't usable (then the no-AI write-up is used). */
export function readProfile(j: unknown, critics: number): Omit<CharacterWriteup, 'ai' | 'model'> | null {
  const o = (j || {}) as Record<string, unknown>;
  const arc = (o.arc || {}) as Record<string, unknown>;
  const list = (x: unknown, n: number, len: number) => (Array.isArray(x) ? x.map(v => str(v, len)).filter(Boolean).slice(0, n) : []);
  const w = {
    intro: str(o.intro), impact: str(o.impact), actorNote: str(o.actorNote), question: str(o.question, 160),
    arc: { introduction: str(arc.introduction), rise: str(arc.rise), turningPoint: str(arc.turningPoint), peak: str(arc.peak), ending: str(arc.ending) },
    supremacy: str(o.supremacy), bonds: str(o.bonds),
    powerMoves: (Array.isArray(o.powerMoves) ? o.powerMoves : [])
      .map(v => ({ title: str((v as { title?: unknown })?.title, 50), text: str((v as { text?: unknown })?.text) }))
      .filter(v => v.text).slice(0, 4),
    traits: list(o.traits, 4, 140), facts: list(o.facts, 4, 260),
    // without critics' notes there's nothing to summarise — anything here would be made up
    praised: notes(o.praised, critics), criticised: notes(o.criticised, critics),
  };
  return w.intro || w.arc.introduction || w.impact ? w : null;
}

/** plot sentences where the character acts with force / takes control — the "supremacy" moments */
const POWER = /\b(kills?|killed|defeats?|defeated|overpowers?|takes? (?:over|control)|took (?:over|control)|seizes?|seized|conquers?|rules?|ruled|becomes? the|became the|crowned|destroys?|destroyed|escapes?|saves?|rescues?|outwits?|dominat\w+|wins?|won|confronts?|beheads?|massacre\w*|attacks?|storms?|declares?)\b/i;

/** No AI: the write-up is the source sentences themselves, arranged (edit them in the app). */
export function plainWriteup(p: PromptInput): CharacterWriteup {
  const plot = p.plot;
  const at = (f: number) => plot[Math.round(f * (plot.length - 1))] || '';
  const article = sentences(p.characterArticle || '');
  // five beats spread over the plot sentences (no repeats when there are fewer than five)
  const beats = plot.length >= 5 ? [0, 0.25, 0.5, 0.75, 1].map(at) : [0, 1, 2, 3, 4].map(i => plot[i] || '');
  const used = new Set(beats.filter(Boolean));
  const short = (t: string) => (t.length > 260 ? `${t.slice(0, 257).replace(/\s+\S*$/, '')}…` : t);
  // the character does it: their name comes before the power verb ("Rocky kills Shetty", not "Adheera shoots Rocky")
  const name = mentionRe(nameKeys(p.character));
  const theirs = (t: string) => { const n = name.exec(t); const v = POWER.exec(t); return !!n && !!v && n.index < v.index; };
  const power = plot.filter(t => theirs(t) && !used.has(t)).slice(0, 4);
  return {
    intro: article[0] || plot[0] || `${p.character} — played by ${p.actor} in ${p.film.title}.`,
    arc: { introduction: beats[0], rise: beats[1], turningPoint: beats[2], peak: beats[3], ending: beats[4] },
    supremacy: article.find(s => /\b(powerful|feared|ruthless|dominan\w*|legend\w*|invincible|strongest|most dangerous|leader)\b/i.test(s)) || '',
    powerMoves: power.map((t, i) => ({ title: `Power move ${String(i + 1).padStart(2, '0')}`, text: short(t) })),
    traits: [],
    bonds: '',
    facts: [...p.casting.slice(0, 2), ...(p.trivia || []), ...(p.legacy || [])].filter((t, i, a) => t.length >= 40 && a.indexOf(t) === i).slice(0, 4).map(short),
    impact: (p.legacy || [])[0] || article.find(s => /\b(iconic|memorable|famous|symbol|legacy|influence|role in|significan)/i.test(s)) || '',
    actorNote: p.casting[0] || '',
    praised: [], criticised: [],
    question: `What's your favourite ${p.character} moment? 👇`,
    ai: false,
  };
}
