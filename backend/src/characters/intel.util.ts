/**
 * Character intelligence — the pure parts. Reviews, interviews and analysis about one character are read
 * (the articles Wikipedia cites, TMDB user reviews, Wikipedia's own sections), the AI pulls out what most viewers
 * missed — and every insight must quote an exact sentence from one of those sources, or it's dropped.
 *
 * The rule: nothing invented. An insight is kept only when its supporting sentence is really in the article it
 * names, and its numbers appear in that article too. "My take" suggestions are opinions and are labelled as such.
 */

/**
 * The research dimensions the brain works through — how a film researcher takes a character apart — plus
 * discoveries and ideas for the audience. Every item is a FACT (stated in its source) or an ANALYSIS (an
 * interpretation built on one exact sentence from a source), and names a framework term only when it fits.
 */
export type LensGroup = 'dimensions' | 'discoveries' | 'audience';
export interface Lens { id: string; group: LensGroup; label: string; ask: string; plot?: boolean; viewer?: boolean; pass: 1 | 2 }
export const LENSES: Lens[] = [
  // the 12 research dimensions
  { id: 'psychology', group: 'dimensions', pass: 1, plot: true, viewer: true, label: 'Psychological architecture', ask: 'personality, inner wounds, fears, desires, contradictions, coping mechanisms, beliefs, emotional triggers, self-deception, moral compass' },
  { id: 'arc', group: 'dimensions', pass: 1, plot: true, label: 'Arc & transformation', ask: 'the arc TYPE (flat / positive / negative / tragic), change vs stagnation, the turning point that matters and why, fall, redemption, corruption, revelation — an insight about the arc, never a scene-by-scene retelling' },
  { id: 'narrative', group: 'dimensions', pass: 1, plot: true, label: 'Narrative function', ask: 'the role in the story architecture — protagonist, antagonist, foil, catalyst, mentor; stakes, agency, the decisions that drive the plot, structural importance' },
  { id: 'symbolism', group: 'dimensions', pass: 1, plot: true, viewer: true, label: 'Symbolism & subtext', ask: 'symbols, motifs, metaphors, irony, duality, visual parallels, foreshadowing, hidden meaning' },
  { id: 'performance', group: 'dimensions', pass: 1, label: 'Performance craft', ask: "body language, voice, mannerisms, micro-expressions, physical transformation, restraint vs intensity — the actor's specific choices" },
  { id: 'visual', group: 'dimensions', pass: 1, label: 'Visual characterization', ask: 'costume, colour, framing, camera angles, lighting, blocking, editing, sound design, music / leitmotif, how space shows power' },
  { id: 'relationships', group: 'dimensions', pass: 2, plot: true, viewer: true, label: 'Relationships & dynamics', ask: 'power dynamics, foils, dependency, rivalry, loyalty, betrayal, family patterns, relationships that reveal a different side' },
  { id: 'context', group: 'dimensions', pass: 2, plot: true, label: 'Social & cultural context', ask: 'class, caste (only when the sources raise it), gender, ideology, cultural / regional identity, hierarchy, history, political subtext' },
  { id: 'philosophy', group: 'dimensions', pass: 2, plot: true, viewer: true, label: 'Moral philosophy', ask: 'ethics, justice, violence, duty, freedom, hypocrisy, moral ambiguity, nihilism / existentialism / utilitarianism when they truly apply' },
  { id: 'archetype', group: 'dimensions', pass: 2, plot: true, viewer: true, label: 'Archetypes & tropes', ask: 'the archetype (antihero, tragic hero, trickster, shadow, chosen one…), and how the character fits, subverts or evolves the trope' },
  { id: 'legacy', group: 'dimensions', pass: 2, viewer: true, label: 'Audience perception & legacy', ask: 'why audiences connect, admire, fear, hate or misunderstand the character; iconic status, debates, cultural impact' },
  { id: 'creator', group: 'dimensions', pass: 2, label: 'Creator intent & behind the scenes', ask: 'what the director / writer / actor SAID about the character; casting, inspiration, production design, deleted or changed ideas, intended interpretation' },
  // discoveries
  { id: 'noticed', group: 'discoveries', pass: 1, viewer: true, label: 'Hidden details', ask: 'a detail in a specific scene most viewers miss — a look, a prop, a costume, a line, a shot, a callback' },
  { id: 'openq', group: 'discoveries', pass: 2, plot: true, label: 'Open questions', ask: 'something about the character the film leaves unanswered or ambiguous' },
  { id: 'better', group: 'discoveries', pass: 2, viewer: true, label: 'Could have been better', ask: "a weakness in how the character is written or treated — from a critic's (or a viewer's) criticism; say whose" },
  { id: 'whatif', group: 'discoveries', pass: 2, plot: true, label: 'What if…', ask: 'a "what if" built on a real turning point, and what it would change' },
  // for the audience
  { id: 'ask', group: 'audience', pass: 2, plot: true, label: 'Ask your followers', ask: 'an open, debate-starting question for followers (no right answer)' },
  { id: 'poll', group: 'audience', pass: 2, plot: true, label: 'This-or-that polls', ask: 'a two-option poll — put the two options in "options"' },
];
export const LENS = Object.fromEntries(LENSES.map(l => [l.id, l])) as Record<string, Lens>;

/** The terminology the researcher may use — only when it truly fits and the quote proves it. */
export const TERMS: Record<string, string[]> = {
  'Storytelling': ['Character Arc', 'Flat Arc', 'Positive Arc', 'Negative Arc', 'Tragic Arc', 'Inciting Incident', 'Want vs. Need', 'Internal Conflict', 'External Conflict', 'Stakes', 'Agency', 'Foil', 'Dramatic Irony', 'Characterization', 'Backstory', 'Subtext', 'Setup & Payoff', "Chekhov's Gun", 'Misbelief', 'Fatal Flaw', 'Hamartia', 'Moral Dilemma', 'Revelation', 'Transformation', 'Regression', 'Foreshadowing'],
  'Psychology': ['Attachment Style', 'Defense Mechanism', 'Projection', 'Displacement', 'Rationalization', 'Cognitive Dissonance', 'Shadow Self', 'Persona', 'Trauma Response', 'Emotional Regulation', 'Obsession', 'Narcissistic Traits', 'Paranoia', 'Self-Sabotage', 'Repression', 'Compartmentalization', 'Emotional Masking', 'Hypervigilance', 'Learned Helplessness', 'Empathy', 'Moral Disengagement', 'Self-Concept', 'Locus of Control', 'Emotional Trigger', 'Coping Mechanism'],
  'Film language': ['Mise-en-scène', 'Blocking', 'Framing', 'Shot Composition', 'Low Angle', 'High Angle', 'Close-up', 'Negative Space', 'Color Motif', 'Lighting Contrast', 'Silhouette', 'Visual Motif', 'Symbolic Costume', 'Production Design', 'Sound Motif', 'Leitmotif', 'Camera Movement', 'Editing Rhythm', 'Visual Parallels', 'Subjective Camera', 'Diegetic Sound', 'Non-Diegetic Sound', 'Visual Metaphor', 'Cross-Cutting', 'Contrast Editing'],
  'Philosophy & myth': ['Jungian Archetype', 'The Shadow', 'The Trickster', 'The Mentor', "The Hero's Journey", 'Tragic Hero', 'Antihero', 'Nemesis', 'Hubris', 'Existentialism', 'Nihilism', 'Absurdism', 'Utilitarianism', 'Deontology', 'Machiavellianism', 'Nietzschean Themes', 'Duality', 'Redemption', 'Damnation', 'Allegory', 'Mythic Parallel', 'Fate vs. Free Will'],
};
const TERM_LIST = Object.values(TERMS).flat();
/** the term as the library spells it — or null when it isn't in the library */
export const libraryTerm = (t: unknown): string | null => {
  const k = typeof t === 'string' ? t.trim().toLowerCase().replace(/[^a-z]+/g, '') : '';
  return k ? TERM_LIST.find(x => x.toLowerCase().replace(/[^a-z]+/g, '') === k) || null : null;
};

export interface IntelSource {
  n: number;
  /** "The Hindu", "Film Companion", "TMDB review by …", "Wikipedia" */
  outlet: string;
  url: string;
  kind: 'review' | 'interview' | 'article' | 'audience' | 'wikipedia' | 'plot';
  /** the paragraphs used (about the character / the actor / the scenes) */
  text: string;
}
export interface Insight {
  /** the section (LENSES id) */
  kind: string;
  group: LensGroup;
  /** fact: the source states it · analysis: an interpretation built on the source sentence */
  basis: 'fact' | 'analysis';
  /** the framework term it applies (from the library), if any */
  term: string | null;
  title: string;
  text: string;
  /** the scene it's about, when there is one (the AI's label — a hint, not a fact) */
  scene: string | null;
  /** polls: the two options */
  options?: string[];
  /** the exact sentence from the source that backs it */
  quote: string;
  outlet: string;
  url: string;
  sourceKind: IntelSource['kind'];
}
export interface Take { title: string; text: string }
/** a quiz question for followers — the answer is backed by an exact sentence from a source */
export interface Quiz { question: string; options: string[]; answer: string; why: string; quote: string; outlet: string; url: string }
export interface CharacterIntel {
  key: string;
  builtAt: string;
  sources: Array<Omit<IntelSource, 'text'> & { chars: number }>;
  insights: Insight[];
  /** suggested opinions — yours to rewrite; never shown as fact */
  takes: Take[];
  quiz: Quiz[];
  /** what the AI suggested but couldn't be backed by its source (dropped) */
  dropped: number;
  ai: boolean;
  model?: string;
  /** review paragraphs about the character, to use by hand (the no-AI path) */
  excerpts: Array<{ outlet: string; url: string; text: string }>;
  note: string;
}

// ───────────────────────── which links to read ─────────────────────────

const OUTLETS: Record<string, string> = {
  'thehindu.com': 'The Hindu', 'indianexpress.com': 'The Indian Express', 'newindianexpress.com': 'The New Indian Express', 'hindustantimes.com': 'Hindustan Times',
  'timesofindia.indiatimes.com': 'The Times of India', 'indiatoday.in': 'India Today', 'ndtv.com': 'NDTV', 'firstpost.com': 'Firstpost', 'scroll.in': 'Scroll',
  'thenewsminute.com': 'The News Minute', 'deccanherald.com': 'Deccan Herald', 'cinemaexpress.com': 'Cinema Express', 'filmcompanion.in': 'Film Companion',
  'rediff.com': 'Rediff', 'news18.com': 'News18', 'livemint.com': 'Mint', 'theweek.in': 'The Week', 'onmanorama.com': 'Onmanorama', 'thequint.com': 'The Quint',
  'bollywoodhungama.com': 'Bollywood Hungama', 'pinkvilla.com': 'Pinkvilla', 'galattaplus.com': 'Galatta Plus', 'sify.com': 'Sify', 'dtnext.in': 'DT Next',
  'deccanchronicle.com': 'Deccan Chronicle', 'thehansindia.com': 'The Hans India', 'telanganatoday.com': 'Telangana Today', 'moneycontrol.com': 'Moneycontrol',
  'rogerebert.com': 'RogerEbert.com', 'variety.com': 'Variety', 'hollywoodreporter.com': 'The Hollywood Reporter', 'theguardian.com': 'The Guardian',
  'nytimes.com': 'The New York Times', 'empireonline.com': 'Empire', 'indiewire.com': 'IndieWire', 'slashfilm.com': '/Film', 'screenrant.com': 'Screen Rant',
  'collider.com': 'Collider', 'vulture.com': 'Vulture', 'avclub.com': 'The A.V. Club', 'rollingstone.com': 'Rolling Stone', 'newyorker.com': 'The New Yorker',
  'washingtonpost.com': 'The Washington Post', 'latimes.com': 'Los Angeles Times', 'bbc.com': 'BBC', 'bbc.co.uk': 'BBC', 'telegraph.co.uk': 'The Telegraph',
  'independent.co.uk': 'The Independent', 'theatlantic.com': 'The Atlantic', 'time.com': 'TIME', 'ew.com': 'Entertainment Weekly', 'polygon.com': 'Polygon',
  'gulfnews.com': 'Gulf News', 'khaleejtimes.com': 'Khaleej Times', 'mathrubhumi.com': 'Mathrubhumi', 'manoramaonline.com': 'Manorama', 'cinemavikatan.com': 'Cinema Vikatan',
};
/** sites that aren't readable articles (social posts, databases, video, shops) */
const SKIP = /(?:twitter|x|facebook|instagram|youtube|youtu|imdb|boxofficemojo|the-numbers|spotify|jiosaavn|gaana|apple|amazon|netflix|hotstar|primevideo|zee5|sonyliv|wikipedia|wikidata|wikimedia|google|letterboxd|rottentomatoes|metacritic)\./i;

const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^(?:www|m|amp)\./, ''); } catch { return ''; } };
export function outletName(url: string): string {
  const h = hostOf(url);
  if (OUTLETS[h]) return OUTLETS[h];
  const k = Object.keys(OUTLETS).find(d => h.endsWith(`.${d}`));
  if (k) return OUTLETS[k];
  const base = h.split('.').slice(-2, -1)[0] || h;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

/** "https://web.archive.org/web/2022…/https://x.com/a" → "https://x.com/a" */
export const unArchive = (u: string) => u.replace(/^https?:\/\/web\.archive\.org\/web\/\d+(?:[a-z_]+)?\//i, '');
const slug = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * The article links worth reading, best first: reviews and interviews about this film (the URL names the film),
 * those that also name the character / actor / director first. Each comes with its web.archive.org copy when
 * Wikipedia cites one (a fallback when the live page is gone).
 */
export function pickLinks(links: string[], f: { title: string; year: string | null; director: string | null }, names: string[], max = 14): Array<{ url: string; archive: string | null; kind: IntelSource['kind'] }> {
  const film = slug(f.title).split('-').filter(w => w.length > 1);
  const squashed = film.join('');
  const others = names.map(slug).flatMap(n => n.split('-')).filter(w => w.length > 3);
  const dir = slug(f.director || '').split('-').filter(w => w.length > 3);
  const byOrig = new Map<string, { url: string; archive: string | null }>();
  for (const l of links) {
    const orig = unArchive(l);
    if (!/^https?:\/\//.test(orig) || SKIP.test(hostOf(orig) + '.')) continue;
    const e = byOrig.get(orig) || { url: orig, archive: null };
    if (l !== orig) e.archive = l;
    byOrig.set(orig, e);
  }
  const scored = [...byOrig.values()].map(e => {
    const u = slug(decodeURIComponent(e.url.replace(/^https?:\/\/[^/]+/, '')));
    const sq = u.replace(/-/g, '');
    // the film must be in the address ("kgf-chapter-2" or "kgfchapter2"); a one-word title needs its year or director too
    const hasFilm = film.length > 1 ? film.every(w => u.includes(w)) || sq.includes(squashed) : u.includes(film[0] || '#') && (!!f.year && u.includes(f.year) || dir.some(d => u.includes(d)) || others.some(o => u.includes(o)));
    if (!hasFilm) return null;
    const kind: IntelSource['kind'] = /review/.test(u) ? 'review' : /interview|reveals|opens-up|talks|exclusive|recalls|says/.test(u) ? 'interview' : 'article';
    let score = kind === 'review' ? 3 : kind === 'interview' ? 3 : 1;
    if (others.some(o => u.includes(o))) score += 3;
    if (/scene|climax|ending|explain|decod|detail|easter|hidden|behind|making|shoot|character|role|villain|transform|look|dialogue|monologue|interval|trivia|secret|inspired/.test(u)) score += 2;
    if (/box-office|collection|day-\d|ott|release-date|trailer|teaser|song|lyric|tickets|advance-booking|pre-release/.test(u)) score -= 3;
    if (OUTLETS[hostOf(e.url)]) score += 1;
    return { ...e, kind, score };
  }).filter((x): x is NonNullable<typeof x> => !!x && x.score > 0);
  return scored.sort((a, b) => b.score - a.score).slice(0, max).map(({ url, archive, kind }) => ({ url, archive, kind }));
}

// ───────────────────────── reading an article ─────────────────────────

const ENT: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…' };
export const decode = (s: string) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);

/** The article's paragraphs (the <p> text, no scripts, menus or "read more" lines). */
export function paragraphs(html: string): string[] {
  const body = (html || '').replace(/<(script|style|noscript|nav|header|footer|aside|form|figure|svg)[\s\S]*?<\/\1>/gi, ' ');
  const out: string[] = [];
  for (const m of body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    const t = decode(m[1].replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (t.length < 60) continue;
    if (/^(also read|read more|subscribe|follow us|click here|download the|sign up|advertisement|copyright|©|first published|updated on|disclaimer)/i.test(t)) continue;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

/** The paragraphs about the character (or the actor / the scenes), up to `max` characters — the rest of the review if there's room. */
export function relevant(paras: string[], keys: string[], max = 3600): string {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = keys.length ? new RegExp(`(^|[^\\p{L}])(${keys.map(esc).join('|')})(?![\\p{L}])`, 'iu') : /$^/;
  const scene = /\b(scene|sequence|moment|shot|frame|climax|interval|monologue|dialogue|introduction|entry|ending|flashback|look|costume|performance|portray\w*|character)\b/i;
  const ranked = paras.map((p, i) => ({ p, i, s: (re.test(p) ? 2 : 0) + (scene.test(p) ? 1 : 0) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i);
  const pickedIdx = new Set<number>();
  let len = 0;
  for (const x of ranked) { if (len + x.p.length > max) continue; pickedIdx.add(x.i); len += x.p.length; }
  return paras.filter((_, i) => pickedIdx.has(i)).join('\n');
}

// ───────────────────────── checking the AI ─────────────────────────

/** For comparing a quote with its source: lower case, one kind of quote mark and dash, single spaces. */
export const norm = (s: string) => (s || '').normalize('NFKC').toLowerCase()
  .replace(/[‘’`´]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...')
  .replace(/\s+/g, ' ').replace(/\s([.,;:!?])/g, '$1').trim();

/** Is the quote really in the source text? (exact, after `norm`; the quote's own outer quote marks don't count) */
export function quoteIn(quote: string, source: string): boolean {
  const q = norm(quote).replace(/^["']+|["'.]+$/g, '').trim();
  return q.length >= 25 && norm(source).includes(q);
}
/** Every number in the insight is in its source (no made-up years, counts or crores). */
export function numbersIn(text: string, source: string): boolean {
  const nums = (text.match(/\d[\d,.]*/g) || []).map(n => n.replace(/[,.]+$/, '').replace(/,/g, ''));
  const src = norm(source).replace(/,/g, '');
  return nums.every(n => src.includes(n));
}

/** "Raja Krishnappa Bairya 'Rocky'" → "Rocky"; "Michael Corleone" → "Michael Corleone" (what people call them) */
export const callName = (c: string) => c.match(/['‘’"“]([^'‘’"“”]{2,24})['’"”]/)?.[1] || c;

type Who = { character: string; actor: string; film: string; year: string | null; director: string | null };
const SOURCE_ORDER = 'Trust order when sources disagree: creator interviews > named critics > Wikipedia production / analysis notes > audience reviews (opinions) > the plot (the story only).';
const sourceList = (sources: IntelSource[]) => sources.map(s => `[S${s.n}] ${s.outlet} (${s.kind === 'audience' ? 'an audience review — an opinion, not a critic' : s.kind === 'plot' ? 'the plot — the story only; analysis may build on it, a fact may not' : s.kind})\n${s.text}`).join('\n\n');

/** One research pass over half of the sections (pass 1: dimensions 1–6, hidden details, quiz · pass 2: 7–12, discoveries, audience, takes). */
export function RESEARCH_PROMPT(p: Who, sources: IntelSource[], pass: 1 | 2): string {
  const name = callName(p.character);
  const lenses = LENSES.filter(l => l.pass === pass);
  return [
    `You are a film researcher — film studies, narrative theory, psychology, visual arts, philosophy and filmmaking — who has studied ${p.film}${p.year ? ` (${p.year})` : ''}${p.director ? `, directed by ${p.director}` : ''} frame by frame. You are building a research deep-dive on ${p.character} (played by ${p.actor}) for a Tamil film reviewer's Instagram. Call the character "${name}" (not the full "${p.character}" every time), or he / she.`,
    'Do NOT retell the plot scene by scene. Find the spots nobody analyses — what makes people say "I never thought of that!".',
    'Use ONLY the numbered sources below — no knowledge of your own. Every item must be backed by ONE sentence copied EXACTLY, word for word, from its source (the "quote"); it is checked against the article and dropped if it is not there. Never add facts, names, numbers or quotes that are not in the sources.',
    'basis: "fact" when the source itself states it; "analysis" when it is your interpretation built on that sentence (it will be labelled as analysis). Never present an interpretation as a fact.',
    'term: at most one framework term from the library below, ONLY when it truly fits and the quote proves it — otherwise "". Do not decorate with jargon.',
    SOURCE_ORDER,
    `Sections (aim for 2 strong items per section where the sources allow; skip a section rather than force it; up to ${pass === 1 ? 20 : 24} items):`,
    ...lenses.map(l => `- ${l.id} (${l.label}): ${l.ask}.${l.plot ? '' : ' Not from the plot source.'}${l.viewer ? ' An audience review may back it — then say "one viewer…".' : ''}`),
    'For "better" say whose criticism it is. For "poll" give exactly two short options.',
    'Each item: kind (section id), basis, term, title (2–6 punchy words), text (1–2 sentences, under 230 characters, plain English, no hashtags or emojis), scene ("" if none), source (S number), quote (the exact sentence).',
    pass === 1
      ? 'Then up to 4 "quiz" questions for followers — tricky but fair (a detail, a choice, a line, a behind-the-scenes fact). Each: question (under 110 characters), options (3 or 4, one correct, the others believable), answer (exactly one of the options), why (1 sentence), source, quote (proves the answer). The plot may be used for the quiz.'
      : 'Then 2 "takes": short opinions the reviewer could post as their own ("In my opinion…") — opinion only, no new facts.',
    `Reply as JSON only: {"insights":[{"kind":"${lenses[0].id}","basis":"analysis","term":"","title":"","text":"","scene":"","source":1,"quote":"","options":[]}],${pass === 1 ? '"quiz":[{"question":"","options":["","",""],"answer":"","why":"","source":1,"quote":""}]' : '"takes":[{"title":"","text":""}]'}}`,
    '',
    'Term library:',
    ...Object.entries(TERMS).map(([k, v]) => `${k}: ${v.join(', ')}`),
    '',
    sourceList(sources),
  ].join('\n').slice(0, 80000);
}

const str = (x: unknown, n: number) => (typeof x === 'string' ? x.replace(/\s*#[\p{L}\p{N}_]+/gu, '').replace(/\s+/g, ' ').trim().slice(0, n) : '');

/** The AI's answer → only the items whose quote is really in the source they name (and whose numbers are there too). */
export function readIntel(j: unknown, sources: IntelSource[]): { insights: Insight[]; takes: Take[]; quiz: Quiz[]; dropped: number } | null {
  const o = (j || {}) as { insights?: unknown; takes?: unknown; quiz?: unknown };
  if (!Array.isArray(o.insights) && !Array.isArray(o.quiz)) return null;
  let dropped = 0;
  const insights: Insight[] = [];
  for (const raw of (Array.isArray(o.insights) ? o.insights : []) as Array<Record<string, unknown>>) {
    const lens = LENS[String(raw?.kind)];
    const src = sources.find(s => s.n === Number(raw?.source));
    const text = str(raw?.text, 260);
    const quote = str(raw?.quote, 600);
    const options = Array.isArray(raw?.options) ? (raw.options as unknown[]).map(x => str(x, 50)).filter(Boolean).slice(0, 2) : [];
    if (!lens || !src || !text || !quote || !quoteIn(quote, src.text) || !numbersIn(text, src.text)) { dropped++; continue; }
    // the plot can only back an interpretation (a "fact" from it would just retell the story), and only where the section reads the story
    let basis: Insight['basis'] = raw?.basis === 'fact' ? 'fact' : 'analysis';
    if (src.kind === 'plot') { if (!lens.plot) { dropped++; continue; } basis = 'analysis'; }
    // an audience review is an opinion: it backs only what a viewer noticed / felt, never a fact about the film
    if (src.kind === 'audience') { if (!lens.viewer) { dropped++; continue; } if (lens.id !== 'noticed' && lens.id !== 'legacy') basis = 'analysis'; }
    if (lens.group === 'audience' || lens.id === 'openq' || lens.id === 'whatif') basis = 'analysis';
    if (lens.id === 'poll' && options.length !== 2) { dropped++; continue; }
    // one proof sentence backs one item (the same idea doesn't come back under another section)
    if (insights.some(i => norm(i.title) === norm(str(raw?.title, 60)) || norm(i.quote) === norm(quote))) { dropped++; continue; }
    insights.push({
      kind: lens.id, group: lens.group, basis, term: libraryTerm(raw?.term), title: str(raw?.title, 60) || lens.label, text, scene: str(raw?.scene, 80) || null,
      ...(lens.id === 'poll' ? { options } : {}), quote, outlet: src.outlet, url: src.url, sourceKind: src.kind,
    });
  }
  const takes = (Array.isArray(o.takes) ? o.takes as Array<Record<string, unknown>> : [])
    .map(t => ({ title: str(t?.title, 60), text: str(t?.text, 260) })).filter(t => t.text).slice(0, 3);
  // quiz: the quote is in its source, and the answer is one of the options and is in that source
  const quiz: Quiz[] = [];
  for (const q of (Array.isArray(o.quiz) ? o.quiz as Array<Record<string, unknown>> : [])) {
    const src = sources.find(s => s.n === Number(q?.source));
    const options = (Array.isArray(q?.options) ? q.options as unknown[] : []).map(x => str(x, 60)).filter(Boolean).slice(0, 4);
    const answer = str(q?.answer, 60);
    const quote = str(q?.quote, 600);
    const ok = src && options.length >= 3 && options.some(x => norm(x) === norm(answer)) && quoteIn(quote, src.text) && norm(src.text).includes(norm(answer).replace(/[.!?]+$/, '')) && numbersIn(`${answer} ${str(q?.why, 200)}`, src.text);
    if (!ok || src?.kind === 'audience') { dropped++; continue; }
    quiz.push({ question: str(q.question, 140), options, answer: options.find(x => norm(x) === norm(answer))!, why: str(q.why, 200), quote, outlet: src!.outlet, url: src!.url });
  }
  return { insights: insights.slice(0, 50), takes, quiz: quiz.slice(0, 4), dropped };
}
