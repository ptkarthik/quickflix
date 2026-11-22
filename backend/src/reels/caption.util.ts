/**
 * Rewriting a Reel's caption in another language / tone — without ever touching a fact.
 * The caption is split into lines: FACT lines (title & year, ratings, languages · genres · runtime, "Director: …",
 * dates, links, @handles) and the hashtag block stay exactly as they are; only the WORDS (the hook, the blurb, the
 * question at the end) go to the AI, and come back line for line.
 */

export type LineKind = 'fact' | 'tags' | 'words' | 'blank';
export interface CaptionLine { text: string; kind: LineKind }

export const CAPTION_LANGUAGES: Record<string, string> = {
  en: 'English',
  tanglish: 'Tanglish (Tamil written in English letters, casual, the way Tamil people text — e.g. "Indha padam semma!")',
  ta: 'Tamil (Tamil script)',
  hi: 'Hindi (Devanagari script)',
  te: 'Telugu (Telugu script)',
  ml: 'Malayalam (Malayalam script)',
  kn: 'Kannada (Kannada script)',
};
export const CAPTION_TONES: Record<string, string> = {
  hype: 'excited and punchy, like a film buff hyping a find',
  friendly: 'warm and friendly, like recommending to a friend',
  informative: 'clear and informative, calm',
  witty: 'witty and playful',
};

/** Which lines are facts (kept as they are), hashtags (kept) or words (rewritten). */
export function splitCaption(caption: string): CaptionLine[] {
  return caption.replace(/\r\n/g, '\n').split('\n').map((text, i) => {
    const t = text.trim();
    if (!t) return { text, kind: 'blank' as const };
    const words = t.split(/\s+/);
    if (words.every(w => /^#[\p{L}\p{N}_]+$/u.test(w))) return { text, kind: 'tags' as const };
    // facts: anything with a number, a handle, a link, a "label: value", "a • b" — and the first line (the title)
    // (a number in a short line is a fact — "⭐ IMDb 6.4"; in a sentence it's words — "a lost 70s classic" — and the
    // rewrite must keep that number, see mergeCaption)
    if (i === 0 || /@|https?:|www\.| • |·|\|/.test(t) || (/\d/.test(t) && words.length <= 6) || /^\S{0,3}\s*[\p{L} ]{2,24}:\s/u.test(t)) return { text, kind: 'fact' as const };
    return { text, kind: 'words' as const };
  });
}

export function CAPTION_PROMPT(lines: string[], language: string, tone: string, films: string[]): string {
  return [
    `You rewrite lines of an Instagram Reel caption by a film reviewer${films.length ? ` about ${films.join(', ')}` : ''}.`,
    `Write every line in ${CAPTION_LANGUAGES[language] || CAPTION_LANGUAGES.en}. Tone: ${CAPTION_TONES[tone] || CAPTION_TONES.friendly}.`,
    'Rules:',
    '- Return exactly the same number of lines, in the same order — one rewritten line for each line given.',
    '- Keep the meaning of each line. Keep its emojis (you may add one fitting emoji). Keep film titles and names as they are.',
    '- Never add facts: no dates, platforms, prices, cast, ratings or claims that are not in the line.',
    '- No hashtags. Short, natural, the way people really write on Instagram.',
    'Reply as JSON only: {"lines": ["…", "…"]}',
    'Lines:',
    JSON.stringify(lines),
  ].join('\n');
}

/** The AI's lines — only when there's one for every line given (else null: keep the caption as it is). */
export function readLines(j: unknown, n: number): string[] | null {
  const a = (j as { lines?: unknown })?.lines;
  if (!Array.isArray(a) || a.length !== n) return null;
  const out = a.map(x => (typeof x === 'string' ? x.replace(/\s*#[\p{L}\p{N}_]+/gu, '').trim().slice(0, 300) : ''));
  return out.every(Boolean) ? out : null;
}

/** The caption with its word lines replaced (facts, hashtags, blank lines untouched). */
export function mergeCaption(parts: CaptionLine[], rewritten: string[]): string {
  let k = 0;
  const nums = (t: string) => t.match(/\d+(?:[.,]\d+)?/g) || [];
  return parts.map(p => {
    if (p.kind !== 'words') return p.text;
    const r = rewritten[k++];
    // a rewrite that lost or changed a number keeps the original line
    return r && nums(p.text).every(n => r.includes(n)) ? r : p.text;
  }).join('\n');
}
