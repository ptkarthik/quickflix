/**
 * The smart edit when Gemini can't listen to the recording:
 *  1. backup speech-to-text (Whisper) → sentences, captions and which film each sentence is about — made by the app;
 *  2. no AI at all → the recording is cut into parts at your pauses (no words, no captions), so the Reel can still be made.
 */
import { Silence, TalkCaption, TalkPlan, TalkSentence } from './talk-reel.util';

const r2 = (n: number) => Math.round(n * 100) / 100;
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Which film (1-based) a sentence names: the whole title, or every longer word of it. null = none. */
export function filmMentioned(text: string, films: string[]): number | null {
  const t = ` ${norm(text)} `;
  let best: { i: number; score: number; len: number } | null = null;
  films.forEach((f, i) => {
    const title = norm(f.replace(/\s*\(\d{4}\)\s*$/, ''));
    if (!title) return;
    const words = title.split(' ').filter(w => w.length >= 3);
    const full = t.includes(` ${title} `) || (words.length > 0 && words.every(w => t.includes(` ${w} `)));
    // people say the title's main word ("Schindler" for "Schindler's List") — a long, distinctive word counts too
    const main = [...words].sort((x, y) => y.length - x.length)[0];
    const part = !full && words.length > 1 && !!main && main.length >= 6 && t.includes(` ${main} `);
    const score = full ? 2 : part ? 1 : 0;
    // a full match beats a partial one; then the longer title wins ("Vikram Vedha" over "Vikram")
    if (score && (!best || score > best.score || (score === best.score && title.length > best.len))) best = { i, score, len: title.length };
  });
  return best ? (best as { i: number }).i + 1 : null;
}

export interface Transcript {
  language: string;
  segments: Array<{ start: number; end: number; text: string }>;
  words: Array<{ start: number; end: number; word: string }>;
}

/** Whisper's pieces → the editor's plan. Every sentence is kept here; the app's retake check runs afterwards. */
export function planFromTranscript(tr: Transcript, films: string[], duration: number): TalkPlan {
  let current: number | null = null;
  const sentences: TalkSentence[] = tr.segments
    .map(s => ({ start: r2(Math.max(0, s.start)), end: r2(Math.min(duration, s.end)), text: s.text.replace(/\s+/g, ' ').trim() }))
    .filter(s => s.text && s.end > s.start + 0.15)
    .sort((a, b) => a.start - b.start)
    .map(s => {
      // a film stays "on" until another one is named
      const named = filmMentioned(s.text, films);
      if (named) current = named;
      return { ...s, keep: true, why: 'ok', film: current };
    });
  for (let i = 1; i < sentences.length; i++) if (sentences[i].start < sentences[i - 1].end) sentences[i].start = sentences[i - 1].end;

  // captions: 2–4 words, a new one after a pause or the end of a phrase
  const captions: TalkCaption[] = [];
  let cur: { start: number; end: number; words: string[] } | null = null;
  const flush = () => { if (cur?.words.length) captions.push({ start: r2(cur.start), end: r2(cur.end), text: cur.words.join(' ').slice(0, 60) }); cur = null; };
  for (const w of tr.words) {
    if (cur && (cur.words.length >= 4 || w.start - cur.end > 0.5)) flush();
    if (!cur) cur = { start: w.start, end: w.end, words: [] };
    cur.words.push(w.word);
    cur.end = w.end;
    if (/[.!?,]$/.test(w.word) && cur.words.length >= 2) flush();
  }
  flush();
  for (let i = 0; i < captions.length - 1; i++) captions[i].end = Math.min(captions[i].end, captions[i + 1].start);

  const first = sentences[0]?.text.split(' ').slice(0, 7).join(' ') || '';
  return {
    language: tr.language || 'unknown',
    summary: sentences.map(s => s.text).join(' ').slice(0, 280),
    hook: first,
    sentences,
    captions: captions.filter(c => c.end > c.start + 0.05),
    fun: [],
  };
}

/**
 * No AI at all: talking parts between your pauses, joined into parts of about 2–8 s. There are no words, so no captions;
 * with one film every part is about it, with several you pick the film per part in the editor.
 */
export function planFromPauses(silences: Silence[], duration: number, films: number): TalkPlan {
  const talk: Array<{ start: number; end: number }> = [];
  let t = 0;
  for (const s of [...silences].sort((a, b) => a.s - b.s)) {
    if (s.s - t >= 0.3) talk.push({ start: t, end: s.s });
    t = Math.max(t, s.e);
  }
  if (duration - t >= 0.3) talk.push({ start: t, end: duration });
  const parts: Array<{ start: number; end: number }> = [];
  for (const x of talk) {
    const last = parts[parts.length - 1];
    // join short bits into the previous part when the pause between them is short
    if (last && (last.end - last.start < 2 || x.end - x.start < 0.8) && x.start - last.end < 0.8 && x.end - last.start <= 8) last.end = x.end;
    else parts.push({ ...x });
  }
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const sentences: TalkSentence[] = parts.map((p, i) => ({
    start: r2(Math.max(0, p.start - 0.08)), end: r2(Math.min(duration, p.end + 0.12)),
    text: `Part ${i + 1} (${mmss(p.start)}–${mmss(p.end)})`, keep: true, why: 'ok', film: films === 1 ? 1 : null,
  }));
  for (let i = 1; i < sentences.length; i++) if (sentences[i].start < sentences[i - 1].end) sentences[i].start = sentences[i - 1].end;
  return { language: 'unknown', summary: 'Made without AI: cut at your pauses (no words were recognised).', hook: '', sentences, captions: [], fun: [] };
}

/** Seconds of talking (not pauses) after the AI's last sentence — a lot means the AI stopped writing early. */
export function missedSpeech(plan: TalkPlan, silences: Silence[], duration: number): number {
  const last = plan.sentences.length ? plan.sentences[plan.sentences.length - 1].end : 0;
  if (duration - last < 1) return 0;
  const quiet = silences.reduce((a, s) => a + Math.max(0, Math.min(s.e, duration) - Math.max(s.s, last)), 0);
  return Math.max(0, duration - last - quiet);
}

/**
 * Adds the sentences (and captions) of `extra` that start after `from` to `plan` — keeps the AI's work for the part
 * it did write. A film named earlier carries on into the added sentences. Returns how many sentences were added.
 */
export function appendAfter(plan: TalkPlan, extra: TalkPlan, from: number): number {
  const lastFilm = [...plan.sentences].reverse().find(s => s.film != null)?.film ?? null;
  let film = lastFilm;
  const add = extra.sentences.filter(s => s.start >= from - 0.3 && s.end > from + 0.3).map(s => {
    if (s.film != null && s.film !== lastFilm) film = s.film;
    return { ...s, start: Math.max(s.start, from), film: s.film ?? film };
  });
  plan.sentences.push(...add);
  plan.captions.push(...extra.captions.filter(c => c.start >= from));
  return add.length;
}

/** For the text AI (Gemini or the backup): reactions + a hook from the transcript (it can't hear, it reads). */
export const FUN_FROM_TEXT = (plan: TalkPlan, films: string[], script: 'latin' | 'native', moods: readonly string[], note = '') => `A creator talks to camera for an Instagram Reel about films. Here is what they say, with times in seconds:
${plan.sentences.map(s => `[${s.start.toFixed(1)}-${s.end.toFixed(1)}] ${s.text}`).join('\n')}
${films.length ? `\nThe films: ${films.join(', ')}` : ''}

Return ONLY JSON: {"hook": "on-screen hook for the first seconds, max 7 words${script === 'latin' ? ', Tamil words in English letters (Tanglish)' : ''}", "fun": [{"at": 7.4, "mood": "shock", "text": "WAIT WHAT?!", "why": "the twist", "strength": 3, "gif": "vadivelu shocked"}]}
"fun" = moments for a meme-style reaction: jokes, sarcasm, exaggeration, shocking facts, strong praise, disappointment. "at" = the end time of that sentence. "mood" is one of: ${moods.join(', ')}. "strength" 1-3. "text" 1-3 words. "gif" = a 2-3 word search for a well-known Indian reaction GIF. At least 1.5 s apart, about one every 4 seconds.${note}`;
