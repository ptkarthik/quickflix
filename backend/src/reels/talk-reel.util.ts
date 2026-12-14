/**
 * "Smart edit" Reels from your own talking video:
 *  1. Gemini listens to the sound → sentences with times, which film each one is about, which bits are retakes /
 *     false starts, short caption chunks and an on-screen hook.
 *  2. ffmpeg finds the real pauses (silencedetect) → cuts are snapped onto pauses and long pauses are tightened
 *     (jump cuts), so nothing is cut mid-word even when the AI timings are a little off.
 *  3. Each kept piece is rendered 1080×1920: you full screen (alternate punch-in zoom), or a cutaway — the post's own
 *     slide about that film / a clip from a trailer file you provided — with you in a corner; captions on top.
 *  4. Pieces are joined, the hook goes over the first seconds, an optional end slide and quiet music are added.
 * Only your own recording and files you provide are used — nothing is downloaded from YouTube or anywhere else.
 */

import { FunRender, MOOD_IDS, Mood, funGraph } from './fun.util';

export interface Silence { s: number; e: number }
export interface TalkSentence { start: number; end: number; text: string; keep: boolean; why: string; film: number | null }
export interface TalkCaption { start: number; end: number; text: string }
/** A moment the AI thinks deserves a sticker / sound effect (joke, shock, exaggeration…). */
export interface TalkFun { at: number; mood: Mood; text: string; why: string; /** 3 = big laugh / big twist, 1 = a small reaction */ strength: number; /** search phrase for a reaction GIF */ gifQuery?: string; /** more searches that fit the Reel's tone */ gifQueries?: string[]; /** the sound chosen for this moment ('' = none; undefined = the editor's default for the mood) */ sound?: string; /** library id of the GIF picked for this moment */ gif?: string; /** a meme video clip (with sound) cut in after this moment */ clip?: string }
export interface TalkPlan { language: string; summary: string; hook: string; sentences: TalkSentence[]; captions: TalkCaption[]; fun: TalkFun[]; /** the Reel's tone, decided by the director pass */ tone?: string; toneWhy?: string }

export type BrollKind = 'none' | 'slide' | 'trailer';
/** What the editor sends back: the sentences you kept, each with its cutaway. */
export interface TalkSegment { start: number; end: number; broll: BrollKind; slide?: number; trailerAt?: number; /** a stored film trailer (one per film); else the single trailer file sent with the render */ trailerId?: string; /** override the cutaway layout for this sentence */ layout?: TalkLayout; /** index of the film-title PNG for the split-screen divider */ label?: number }
export interface Piece { seg: number; start: number; end: number; first: boolean }
export type TalkTransition = 'cut' | 'zoom' | 'flash' | 'fade';
export const TALK_TRANSITIONS: TalkTransition[] = ['cut', 'zoom', 'flash', 'fade'];

const W = 1080;
const H = 1920;
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
/** "1:05.3" / "00:01:05" / 65.3 → seconds */
export function toSeconds(v: unknown): number {
  if (typeof v === 'string' && v.includes(':')) {
    const parts = v.split(':').map(Number);
    if (parts.some(n => !Number.isFinite(n))) return 0;
    return parts.reduce((a, n) => a * 60 + n, 0);
  }
  return Math.max(0, num(v));
}
const r2 = (n: number) => Math.round(n * 100) / 100;

/** ffmpeg silencedetect output → pauses. */
export function parseSilences(stderr: string, duration: number): Silence[] {
  const out: Silence[] = [];
  let start: number | null = null;
  for (const line of stderr.split(/\r?\n/)) {
    const a = /silence_start:\s*(-?[\d.]+)/.exec(line);
    if (a) { start = Math.max(0, Number(a[1])); continue; }
    const b = /silence_end:\s*([\d.]+)/.exec(line);
    if (b && start !== null) { out.push({ s: start, e: Number(b[1]) }); start = null; }
  }
  if (start !== null && duration > start) out.push({ s: start, e: duration });
  return out;
}

/** Gemini's JSON → a clean plan (sorted, clamped, no overlaps, film index valid). */
export function cleanPlan(raw: unknown, duration: number, films: number): TalkPlan {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const sentences: TalkSentence[] = (Array.isArray(o.sentences) ? o.sentences : [])
    .map((x: Record<string, unknown>) => {
      const f = num(x?.film, NaN);
      return {
        start: Math.min(duration, toSeconds(x?.start)),
        end: Math.min(duration, toSeconds(x?.end)),
        text: str(x?.text, 400),
        keep: x?.keep !== false && x?.keep !== 'false',
        why: str(x?.why, 20) || 'ok',
        film: Number.isInteger(f) && f >= 1 && f <= films ? f : null,
      };
    })
    .filter(x => x.text && x.end > x.start + 0.15)
    .sort((a, b) => a.start - b.start);
  for (let i = 1; i < sentences.length; i++) {
    if (sentences[i].start < sentences[i - 1].end) sentences[i].start = sentences[i - 1].end;
  }
  const captions: TalkCaption[] = (Array.isArray(o.captions) ? o.captions : [])
    .map((x: Record<string, unknown>) => ({ start: Math.min(duration, toSeconds(x?.start)), end: Math.min(duration, toSeconds(x?.end)), text: str(x?.text, 60) }))
    .filter(x => x.text && x.end > x.start + 0.05)
    .sort((a, b) => a.start - b.start);
  for (let i = 0; i < captions.length - 1; i++) captions[i].end = Math.min(captions[i].end, captions[i + 1].start);
  const fun: TalkFun[] = (Array.isArray(o.fun) ? o.fun : [])
    .map((x: Record<string, unknown>) => ({
      at: Math.min(duration, toSeconds(x?.at)),
      mood: (MOOD_IDS as readonly string[]).includes(String(x?.mood)) ? (x.mood as Mood) : 'laugh',
      text: str(x?.text, 24),
      why: str(x?.why, 80),
      strength: Math.min(3, Math.max(1, Math.round(num(x?.strength, 2)))),
      gifQuery: str(x?.gif, 40) || undefined,
    }))
    .sort((a, b) => a.at - b.at)
    .filter((x, i, a) => i === 0 || x.at - a[i - 1].at >= 1.5) // never two on top of each other
    .slice(0, 60)
    .map(x => ({ ...x, at: r2(x.at) }));
  return {
    language: str(o.language, 40) || 'unknown',
    summary: str(o.summary, 300),
    hook: str(o.hook, 70),
    sentences: sentences.filter(x => x.end > x.start + 0.15).map(x => ({ ...x, start: r2(x.start), end: r2(x.end) })),
    captions: captions.filter(x => x.end > x.start + 0.05).map(x => ({ ...x, start: r2(x.start), end: r2(x.end) })),
    fun,
  };
}

const FILLERS = new Set(['um', 'umm', 'uh', 'uhh', 'hmm', 'hm', 'mm', 'mmm', 'ah', 'ahh', 'aa', 'er', 'eh', 'oh']);
const RETAKE_WORDS = /\b(sorry|once more|one more time|once again|let me (say|start|try) (that |it )?again|retake|cut cut|thirumba|marubadiyum|marupadiyum|innoru (thadava|vaati)|wait wait)\b/i;
const words = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
/** same word, allowing one letter of difference (the transcript spells Tanglish a little differently each time) */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let ea = a.length - 1;
  let eb = b.length - 1;
  while (ea >= i && eb >= i && a[ea] === b[eb]) { ea--; eb--; }
  return ea - i + 1 <= 1 && eb - i + 1 <= 1;
}

/**
 * The app's own retake check (no AI): a sentence is dropped when it is said again right after —
 *  - a false start: its first words are the first words of the next sentence ("The first one is Wolf…" → "The first one is Wolfwalkers…"),
 *  - a repeat: most of its words come again in one of the next two sentences (the LAST take is kept),
 *  - only filler ("um", "hmm"), or an "oops" line ("sorry, once more").
 * Works on the transcript, so it also catches what the AI missed.
 */
export function markRepeats(sentences: TalkSentence[]): TalkSentence[] {
  const out = sentences.map(s => ({ ...s }));
  const toks = out.map(s => words(s.text));
  for (let i = 0; i < out.length; i++) {
    if (!out[i].keep) continue;
    const a = toks[i];
    if (!a.length || a.every(w => FILLERS.has(w))) { out[i].keep = false; out[i].why = 'filler'; continue; }
    if (a.length <= 7 && RETAKE_WORDS.test(out[i].text)) { out[i].keep = false; out[i].why = 'retake'; continue; }
    for (let j = i + 1; j <= i + 2 && j < out.length; j++) {
      const b = toks[j];
      if (b.length < 2 || out[j].start - out[i].end > 12) continue;
      // false start: the first words match the start of a later sentence that goes on further
      const lead = Math.min(a.length, b.length);
      let same = 0;
      while (same < lead && sameWord(a[same], b[same])) same++;
      const falseStart = same >= 2 && same >= Math.min(a.length, 4) && b.length >= a.length;
      // repeat: most of this sentence's words are in the later one (in any order)
      const hit = a.filter(w => b.some(x => sameWord(w, x))).length;
      const repeat = a.length >= 3 && hit / a.length >= 0.75 && b.length >= a.length * 0.7;
      if (falseStart || repeat) { out[i].keep = false; out[i].why = falseStart && same < a.length ? 'false start' : 'retake'; break; }
    }
  }
  return out;
}

/**
 * Read the AI's JSON even when it's wrapped in ``` fences, has text around it, or was cut off at the end
 * (a long video → a long answer). A cut-off answer is closed after its last complete item.
 */
export function parseLooseJson(text: string): unknown {
  const t = text.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  try { return JSON.parse(t); } catch { /* try harder */ }
  const start = t.indexOf('{');
  if (start < 0) return null;
  const end = t.lastIndexOf('}');
  if (end > start) { try { return JSON.parse(t.slice(start, end + 1)); } catch { /* maybe cut off */ } }
  // walk the text; remember every point right after a complete value, with the brackets still open there
  const stack: string[] = [];
  const cuts: Array<{ at: number; close: string }> = [];
  let inStr = false;
  let esc = false;
  for (let i = start; i < t.length; i++) {
    const c = t[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') stack.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') {
      stack.pop();
      if (!stack.length) break;
      cuts.push({ at: i + 1, close: [...stack].reverse().join('') });
    }
  }
  for (let k = cuts.length - 1; k >= Math.max(0, cuts.length - 60); k--) {
    try { return JSON.parse(t.slice(start, cuts[k].at) + cuts[k].close); } catch { /* earlier cut */ }
  }
  return null;
}

/** Move sentence edges onto nearby pauses so a cut never lands mid-word. */
export function snapToPauses(sentences: TalkSentence[], silences: Silence[], tolerance = 0.7): TalkSentence[] {
  const nearest = (t: number, edge: 's' | 'e') => {
    let best: Silence | null = null;
    let d = Infinity;
    for (const x of silences) {
      const dist = x.s <= t && x.e >= t ? 0 : Math.abs(x[edge] - t);
      if (dist <= tolerance && dist < d) { best = x; d = dist; }
    }
    return best;
  };
  const out = sentences.map(s => {
    let { start, end } = s;
    // start: begin just before speech resumes after the nearest pause
    const ps = nearest(start, 'e');
    if (ps) start = Math.max(0, ps.e - 0.1);
    // end: stop just after speech stops at the nearest pause
    const pe = nearest(end, 's');
    if (pe) end = pe.s + 0.15;
    return end > start + 0.2 ? { ...s, start: r2(start), end: r2(end) } : s;
  });
  // never overlap the sentence before
  for (let i = 1; i < out.length; i++) if (out[i].start < out[i - 1].end) out[i] = { ...out[i], start: out[i - 1].end };
  return out.filter(x => x.end > x.start + 0.15);
}

/** Kept segments → pieces; pauses longer than `maxPause` inside a segment are cut out (jump cuts). */
export function buildPieces(segments: TalkSegment[], silences: Silence[], tighten: boolean, maxPause = 0.55): Piece[] {
  const pieces: Piece[] = [];
  segments.forEach((seg, i) => {
    let cur = seg.start;
    let first = true;
    if (tighten) {
      for (const p of silences) {
        if (p.e - p.s < maxPause || p.s <= seg.start || p.e >= seg.end) continue;
        const cutAt = p.s + 0.15;
        if (cutAt - cur >= 0.3) { pieces.push({ seg: i, start: r2(cur), end: r2(cutAt), first }); first = false; }
        cur = Math.max(cur, p.e - 0.12);
      }
    }
    if (seg.end - cur >= 0.3) pieces.push({ seg: i, start: r2(cur), end: r2(seg.end), first });
  });
  return pieces;
}

export const piecesSeconds = (pieces: Piece[]) => pieces.reduce((a, p) => a + (p.end - p.start), 0);

/** "Noise floor dB: -50.6" from ffmpeg astats output (null when it can't be read; -120 for digital silence). */
export function noiseFloor(stderr: string): number | null {
  const m = /Noise floor dB:\s*(-?inf|-?[\d.]+)/.exec(stderr);
  if (!m) return null;
  return /inf/.test(m[1]) ? -120 : Math.round(Number(m[1]));
}

/**
 * Which moments get a reaction GIF: the strongest ones, at least `gap` seconds apart, at most `max`.
 * Returns their indexes in the list.
 */
export function gifMoments(fun: TalkFun[], max: number, gap = 6): number[] {
  const picked: number[] = [];
  const order = fun.map((f, i) => i).sort((a, b) => fun[b].strength - fun[a].strength || fun[a].at - fun[b].at);
  for (const i of order) {
    if (picked.length >= max) break;
    if (picked.every(j => Math.abs(fun[j].at - fun[i].at) >= gap)) picked.push(i);
  }
  return picked.sort((a, b) => a - b);
}

/** ffmpeg: find pauses in the speech + make a small mono MP3 for the AI. */
/**
 * Pauses are found on their OWN copy of the sound, made for finding gaps: full noise removal + a gate, so the gaps
 * between words are really quiet even in a room with a fan or echo. That copy is never heard — what you hear (and
 * what the AI listens to) is the gently cleaned voice. (Finding pauses on the gentle version finds none in most rooms.)
 */
export function pauseFilter(model: string | null): string {
  return `highpass=f=90,${model ? `arnndn=m=${model}:mix=1,` : ''}afftdn=nr=14:nf=-38:tn=1,agate=threshold=0.01:ratio=3:attack=4:release=160,silencedetect=noise=-32dB:d=0.35`;
}

export function analyseArgs(video: string, mp3: string, clean = '', model: string | null = null): string[] {
  return ['-hide_banner', '-nostats', '-y', '-i', video, '-filter_complex',
    `[0:a]asplit=2[hear][find];[hear]${clean ? `${clean},` : ''}astats=measure_perchannel=none:measure_overall=Noise_floor+RMS_level[out];[find]${pauseFilter(model)},anullsink`,
    '-map', '[out]', '-ac', '1', '-ar', '16000', '-b:a', '32k', mp3];
}

/** What the creator ticked for the smart edit. Off = the AI is told not to make it, and the app leaves it out of the Reel. */
export interface TalkWant {
  /** your words on screen */
  captions: boolean;
  /** the on-screen hook title for the first seconds */
  hook: boolean;
  /** animated stickers / emoji + reaction words */
  reactions: boolean;
  /** sound effects */
  sounds: boolean;
  /** reaction GIFs */
  gifs: boolean;
  /** your meme clips cut in */
  clips: boolean;
}
export const WANT_ALL: TalkWant = { captions: true, hook: true, reactions: true, sounds: true, gifs: true, clips: true };
export function readWant(v: unknown): TalkWant {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const out = { ...WANT_ALL };
  for (const k of Object.keys(out) as Array<keyof TalkWant>) if (o[k] === false) out[k] = false;
  return out;
}
/** any of the "funny moment" parts on → the AI looks for moments */
export const wantsFun = (w: TalkWant) => w.reactions || w.sounds || w.gifs || w.clips;
/** The lines added to every AI prompt so it does not make what the creator turned off. '' when everything is on. */
export function wantNote(w: TalkWant): string {
  const off: string[] = [];
  if (!w.captions) off.push('captions (return "captions": [])');
  if (!w.hook) off.push('the hook title (return "hook": "")');
  if (!wantsFun(w)) off.push('all reactions / funny moments (return "fun": [] — no stickers, no sounds, no GIFs, no meme clips)');
  else {
    if (!w.reactions) off.push('animated stickers and on-screen reaction words');
    if (!w.sounds) off.push('sound effects');
    if (!w.gifs) off.push('reaction GIFs');
    if (!w.clips) off.push('meme clips');
  }
  if (!off.length) return '';
  const on = wantsFun(w) ? [w.reactions && 'stickers / reaction words', w.sounds && 'sound effects', w.gifs && 'reaction GIFs', w.clips && 'meme clips'].filter(Boolean) : [];
  return `\nIMPORTANT — the creator has turned these OFF for this Reel. Do NOT make or suggest them: ${off.join('; ')}.${on.length && on.length < 4 ? ` Moments are only used for: ${on.join(', ')}.` : ''}`;
}

export const TALK_PROMPT = (films: string[], script: 'latin' | 'native', want: TalkWant = WANT_ALL) => `You are the assistant of a video editor. The audio is a creator talking to camera for an Instagram Reel about films / series.
${films.length ? `The post is about these titles (index: title):\n${films.map((f, i) => `${i + 1}: ${f}`).join('\n')}` : 'No title list was given.'}

Return ONLY JSON, no markdown:
{
  "language": "languages spoken, e.g. Tamil + English",
  "summary": "one sentence: what the creator says",
  "hook": "on-screen hook title for the first seconds, max 7 words, in the creator's own style${script === 'latin' ? ' (Tamil/other Indian languages written in English letters, like Tanglish)' : ''}",
  "sentences": [{"start": 0.0, "end": 3.2, "text": "what was said", "keep": true, "why": "ok", "film": 2}],
  "captions": [{"start": 0.0, "end": 1.4, "text": "2 to 5 words"}],
  "fun": [{"at": 7.4, "mood": "shock", "text": "WAIT WHAT?!", "why": "the twist is revealed", "strength": 3, "gif": "vadivelu shocked"}]
}
Rules:
- Times are seconds from the start of the audio, with decimals, as accurate as possible.
- "sentences" cover ALL speech, in order, without overlapping.
- keep=false ONLY for: false starts, a sentence repeated as a retake (keep the LAST complete take), "um/uh"-only bits, talking to someone off camera. Then "why" is "retake", "false start", "filler" or "off camera". Otherwise keep=true and why="ok".
- "film": the index of the title that sentence talks about (named, or clearly meant from context); null if none or not in the list.
- "captions": every spoken word, split into chunks of 2–5 words, with exact times. Write exactly what is said — do not translate${script === 'latin' ? '; write Tamil and other Indian-language words in English letters (Tanglish style), English words as English' : '; write each language in its own script'}.
- "fun": EVERY moment where a meme-style reaction (an animated emoji + a sound effect + a reaction word) could make the Reel more fun to watch — be generous, short-form editors add one every few seconds: jokes, sarcasm, exaggeration, a shocking fact, a twist, strong praise, disappointment, something scary / sad / romantic, a number or box-office fact, a rhetorical question, an emphasised word, a dramatic pause. "at" = the second right AFTER the punchline / key word is said. "mood" is one of: ${MOOD_IDS.join(', ')}. "strength": 3 = a big laugh / big reveal, 2 = a clear reaction, 1 = a small accent. "text" = a 1–3 word reaction caption in the creator's style${script === 'latin' ? ' (Tanglish is fine, e.g. "Vera level", "Mokka", "Ayyo")' : ''}. At least 1.5 s apart; aim for roughly one every 3–4 seconds of speech (fewer only if the talk is very serious).
- In "fun", "gif" = a 2–3 word search phrase for a well-known Indian reaction GIF that fits that moment (Tamil / Indian comedy and film reactions first: e.g. "vadivelu laugh", "santhanam comedy", "rajinikanth style", "brahmanandam shock", "indian aunty shocked", "bollywood crying").
- Retakes matter a lot: the creator often says a line, stumbles, and says it again. Whenever words are started and then restarted, put the abandoned part in its OWN sentence with keep=false — even when it is only two or three words — so it can be cut out. Compare each sentence with the next ones: if the same thing is said again, only the last complete version has keep=true.
- Never invent words that were not spoken.${wantNote(want)}`;

/** 9:16 "cover" scale for any input + optional zoom factor. */
const cover = (zoom = 1) => `scale=${Math.round(W * zoom)}:${Math.round(H * zoom)}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},setsar=1`;
/** HDR phone video (HLG / PQ) → normal colours (else it looks grey and washed out once Instagram shows it). */
export const HDR_TO_SDR = 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,';
/** Pieces are only a step in between: kept near-lossless so the final encode is the only one that loses anything. */
const PIECE_V = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-r', '30'];
/** A 4:5 slide shown whole on a blurred copy of itself, with a slow push-in. */
const slideFit = (inp: string, out: string, dur: number) =>
  `${inp}split[sa][sb];[sa]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=30:3,eq=brightness=-0.12[sbg];` +
  `[sb]scale=${W}:-2[sfg];[sbg][sfg]overlay=(W-w)/2:(H-h)/2,` +
  `scale=w='trunc(${W}*(1+0.05*t/${dur.toFixed(2)})/2)*2':h=-2:eval=frame,crop=${W}:${H},setsar=1${out}`;

/** How a cutaway is shown: the film on top + you below (reviewer style), you small in a corner, or the film alone. */
export type TalkLayout = 'split' | 'pip' | 'full';
export const TALK_LAYOUTS: TalkLayout[] = ['split', 'pip', 'full'];
/** auto = on the film half in split screen (never over your face), bottom otherwise; low = as low as Instagram's buttons allow */
export type CapPos = 'auto' | 'film' | 'bottom' | 'low' | 'middle' | 'top';
export const CAP_POSITIONS: CapPos[] = ['auto', 'film', 'bottom', 'low', 'middle', 'top'];

/** Colour of your video (the editor's Colour panel). Neutral = no change. */
export interface Grade {
  /** -0.4 … 0.4 (0 = as filmed) */
  brightness: number;
  /** 0.5 … 1.6 (1) */
  contrast: number;
  /** 0 … 2 (1; 0 = black & white) */
  saturation: number;
  /** 0.6 … 1.6 (1) — lifts or deepens the shadows */
  gamma: number;
  /** -1 cool … 1 warm (0) */
  warmth: number;
  /** 0 … 1.5 (0) */
  sharpen: number;
  /** dark corners */
  vignette: boolean;
  /** smooth out phone grain */
  denoise: boolean;
}
export const GRADE_NEUTRAL: Grade = { brightness: 0, contrast: 1, saturation: 1, gamma: 1, warmth: 0, sharpen: 0, vignette: false, denoise: false };
const lim = (v: unknown, lo: number, hi: number, d: number) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d);
export function readGrade(v: unknown): Grade {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    brightness: lim(o.brightness, -0.4, 0.4, 0), contrast: lim(o.contrast, 0.5, 1.6, 1), saturation: lim(o.saturation, 0, 2, 1), gamma: lim(o.gamma, 0.6, 1.6, 1),
    warmth: lim(o.warmth, -1, 1, 0), sharpen: lim(o.sharpen, 0, 1.5, 0), vignette: o.vignette === true, denoise: o.denoise === true,
  };
}
/** The ffmpeg filters for a grade, ending with "," ('' when nothing changes). */
export function gradeFilter(g: Grade): string {
  const f: string[] = [];
  if (g.denoise) f.push('hqdn3d=1.5:1.5:6:6');
  if (g.brightness || g.contrast !== 1 || g.saturation !== 1 || g.gamma !== 1)
    f.push(`eq=brightness=${g.brightness.toFixed(3)}:contrast=${g.contrast.toFixed(3)}:saturation=${g.saturation.toFixed(3)}:gamma=${g.gamma.toFixed(3)}`);
  if (g.warmth) {
    const w = (g.warmth * 0.14).toFixed(3);
    const c = (-g.warmth * 0.14).toFixed(3);
    f.push(`colorbalance=rs=${w}:rm=${w}:rh=${(g.warmth * 0.06).toFixed(3)}:bs=${c}:bm=${c}:bh=${(-g.warmth * 0.06).toFixed(3)}`);
  }
  if (g.sharpen) f.push(`unsharp=5:5:${g.sharpen.toFixed(2)}:5:5:0`);
  if (g.vignette) f.push('vignette=angle=PI/5');
  return f.length ? `${f.join(',')},` : '';
}

export interface PieceRender {
  talk: string;
  /** your video is HDR (iPhone default) → converted to normal colours */
  hdr?: boolean;
  piece: Piece;
  index: number;
  broll: BrollKind;
  /** slide JPEG for a 'slide' cutaway */
  slideFile?: string;
  /** trailer file + where in it for a 'trailer' cutaway */
  trailerFile?: string;
  trailerAt?: number;
  trailerHasAudio?: boolean;
  trailerVolume: number;
  transition: TalkTransition;
  /** caption PNGs (1080 wide) and their times in the ORIGINAL video */
  captions: Array<{ file: string; start: number; end: number; h: number }>;
  mirror: boolean;
  /** noise removal for your voice (ffmpeg audio filters, '' = none) */
  clean?: string;
  /** your voice already cleaned for the whole recording (DeepFilterNet) — used instead of `clean` */
  voiceFile?: string;
  /** cutaway layout (default 'pip' — the original look) */
  layout?: TalkLayout;
  /** split screen: which half shows the film (default top) */
  filmOnTop?: boolean;
  /** split screen: share of the height for the film (0.4–0.6, default 0.5) */
  ratio?: number;
  /** split screen: where your face is in your video, 0 = top … 1 = bottom (default 0.35) — keeps it in frame when cropping */
  face?: number;
  /** split screen: colour of the divider bar, "#RRGGBB" */
  accent?: string;
  /** split screen: the film's title (PNG, 1080 wide) centred on the divider */
  label?: { file: string; h: number };
  capPos?: CapPos;
  /** split screen: height of the caption band between the two pictures (0 = none, just a divider line) */
  band?: number;
  /** colour of your video (filters from gradeFilter) */
  grade?: string;
  /** the same colour on the film pictures / trailer too */
  gradeFilm?: boolean;
}

const even = (n: number) => Math.round(n / 2) * 2;
/** Height of the caption band between the film and you (split screen) — captions sit there, on neither picture. */
export const CAPTION_BAND = 230;
/** Where things are in the split screen: the film panel, your panel and (optionally) the caption band between them. */
export function splitGeometry(ratio = 0.5, band = 0, filmOnTop = true) {
  const filmH = even((H - band) * Math.min(0.6, Math.max(0.4, ratio)));
  const youH = H - filmH - band;
  const first = filmOnTop ? filmH : youH;
  return { filmH, youH, filmY: filmOnTop ? 0 : youH + band, youY: filmOnTop ? filmH + band : 0, bandY: first, band };
}
const hex = (c?: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? `0x${c.slice(1)}` : '0xFACC15');

/** A picture shown whole inside a w×h panel on a blurred, darker copy of itself (+ optional slow push-in). */
const panelFit = (inp: string, out: string, w: number, h: number, pushDur?: number) =>
  `${inp}split[pa${out}][pb${out}];[pa${out}]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=24:2,eq=brightness=-0.15[pg${out}];` +
  `[pb${out}]scale=${w}:${h}:force_original_aspect_ratio=decrease[pf${out}];[pg${out}][pf${out}]overlay=(W-w)/2:(H-h)/2` +
  (pushDur ? `,scale=w='trunc(${w}*(1+0.05*t/${pushDur.toFixed(2)})/2)*2':h=-2:eval=frame,crop=${w}:${h}` : '') + `,setsar=1[${out}]`;

/** One piece → an intermediate MP4 (1080×1920, 30 fps, AAC 48 kHz stereo — all pieces identical so they join cleanly). */
export function pieceArgs(p: PieceRender, out: string): string[] {
  const dur = r2(p.piece.end - p.piece.start);
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(p.piece.start), '-t', String(dur), '-i', p.talk];
  let n = 1;
  let voiceIn = -1;
  if (p.voiceFile) { args.push('-ss', String(p.piece.start), '-t', String(dur), '-i', p.voiceFile); voiceIn = n++; }
  let brollIn = -1;
  if (p.broll === 'slide' && p.slideFile) { args.push('-loop', '1', '-t', String(dur), '-i', p.slideFile); brollIn = n++; }
  if (p.broll === 'trailer' && p.trailerFile) { args.push('-ss', String(p.trailerAt ?? 0), '-t', String(dur), '-i', p.trailerFile); brollIn = n++; }
  const layout: TalkLayout = p.layout ?? 'pip';
  const split = brollIn >= 0 && layout === 'split';
  let labelIn = -1;
  if (split && p.label) { args.push('-i', p.label.file); labelIn = n++; }
  const capIn: number[] = [];
  const caps = p.captions.filter(c => c.end > p.piece.start && c.start < p.piece.end);
  for (const c of caps) { args.push('-i', c.file); capIn.push(n++); }

  const zoom = p.transition === 'zoom' && p.index % 2 === 1 ? 1.12 : 1;
  const f: string[] = [];
  let v = '[tk]';
  if (split) {
    // reviewer layout: the film in one half, you in the other, an accent bar (and the film's title) between them
    const g = splitGeometry(p.ratio, p.band ?? 0, p.filmOnTop !== false);
    const { filmH, youH } = g;
    const face = Math.min(1, Math.max(0, p.face ?? 0.35));
    f.push(`[0:v]${p.hdr ? HDR_TO_SDR : ''}fps=30,${p.grade || ''}${p.mirror ? 'hflip,' : ''}scale=${even(W * zoom)}:${even(youH * zoom)}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${youH}:(iw-ow)/2:(ih-oh)*${face},setsar=1[you]`);
    f.push(panelFit(`[${brollIn}:v]fps=30,${p.gradeFilm ? p.grade || '' : ''}`, 'film', W, filmH, p.broll === 'slide' ? dur : undefined));
    const top = g.bandY;
    if (g.band > 0) {
      // film / caption band / you — the band is its own strip, so captions cover neither picture
      f.push(`color=c=0x0B0B10:s=${W}x${g.band}:r=30:d=${dur}[bd]`);
      f.push(`${p.filmOnTop === false ? '[you][bd][film]' : '[film][bd][you]'}vstack=inputs=3,drawbox=x=0:y=${top - 3}:w=${W}:h=6:color=${hex(p.accent)}:t=fill,drawbox=x=0:y=${top + g.band - 3}:w=${W}:h=6:color=${hex(p.accent)}:t=fill[st]`);
    } else {
      f.push(`${p.filmOnTop === false ? '[you][film]' : '[film][you]'}vstack=inputs=2,drawbox=x=0:y=${top - 5}:w=${W}:h=10:color=${hex(p.accent)}:t=fill[st]`);
    }
    v = '[st]';
    if (labelIn >= 0 && p.label) {
      // with a band the title sits on the film's edge of the band (not inside it, where the captions are)
      const ly = g.band > 0 ? (p.filmOnTop === false ? top + g.band - 6 : top - p.label.h + 6) : top - Math.round(p.label.h / 2);
      f.push(`${v}[${labelIn}:v]overlay=x=(W-w)/2:y=${Math.max(0, ly)}[lb]`);
      v = '[lb]';
    }
  } else {
    // you (full screen, or small in the corner) — not needed when the film alone fills the screen (ffmpeg refuses unused outputs)
    if (brollIn < 0 || layout !== 'full') f.push(`[0:v]${p.hdr ? HDR_TO_SDR : ''}fps=30,${p.grade || ''}${p.mirror ? 'hflip,' : ''}${cover(zoom)}[tk]`);
    if (brollIn >= 0) {
      const fg = p.gradeFilm ? p.grade || '' : '';
      if (p.broll === 'slide') f.push(slideFit(`[${brollIn}:v]fps=30,${fg}`, '[bg]', dur));
      else f.push(`[${brollIn}:v]fps=30,${fg}${cover()}[bg]`);
      if (layout === 'full') v = '[bg]';
      else {
        // you, small, top-right (clear of Instagram's buttons and caption area)
        f.push(`[tk]scale=360:640,pad=372:652:6:6:color=white[pip]`, `[bg][pip]overlay=x=${W - 372 - 36}:y=170[cv]`);
        v = '[cv]';
      }
    }
  }
  if (p.piece.first && p.transition === 'flash') { f.push(`${v}fade=t=in:st=0:d=0.16:color=white[fx]`); v = '[fx]'; }
  if (p.piece.first && p.transition === 'fade') { f.push(`${v}fade=t=in:st=0:d=0.22[fx]`); v = '[fx]'; }
  caps.forEach((c, i) => {
    const a = r2(Math.max(0, c.start - p.piece.start));
    const b = r2(Math.min(dur, c.end - p.piece.start));
    const bottom = H - 330 - c.h - 40;
    // split screen with the film on top: captions sit at the bottom of the film half, just above the divider / title
    const g = splitGeometry(p.ratio, split ? p.band ?? 0 : 0, p.filmOnTop !== false);
    // split screen: in the caption band when there is one; else (old look) at the bottom of the film half
    const inBand = split && g.band > 0 ? g.bandY + Math.round((g.band - c.h) / 2) : null;
    const onFilm = split && p.filmOnTop !== false ? Math.max(120, g.filmH - (p.label ? Math.round(p.label.h / 2) : 10) - c.h + 30) : bottom;
    const pos = p.capPos ?? 'bottom';
    const y = pos === 'top' ? 250 : pos === 'middle' ? Math.round((H - c.h) / 2) : pos === 'low' ? H - 300 - c.h + 40 : pos === 'auto' ? inBand ?? bottom : pos === 'film' ? onFilm : bottom;
    f.push(`${v}[${capIn[i]}:v]overlay=0:${y}:enable='between(t,${a},${b})'[c${i}]`);
    v = `[c${i}]`;
  });
  f.push(`${v}format=yuv420p[v]`);
  const fadeOut = Math.max(0, dur - 0.03).toFixed(2);
  f.push(`${voiceIn >= 0 ? `[${voiceIn}:a]` : `[0:a]${p.clean ? `${p.clean},` : ''}`}aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.02,afade=t=out:st=${fadeOut}:d=0.03[ta]`);
  if (brollIn >= 0 && p.broll === 'trailer' && p.trailerHasAudio && p.trailerVolume > 0) {
    f.push(`[${brollIn}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${p.trailerVolume}[tra]`, `[ta][tra]amix=inputs=2:duration=first:normalize=0[a]`);
  } else f.push('[ta]anull[a]');
  args.push('-filter_complex', f.join(';'), '-map', '[v]', '-map', '[a]', '-t', String(dur),
    ...PIECE_V, '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2', out);
  return args;
}

/** The end slide as its own piece (same format as the talking pieces, silent), so it can be joined by plain copying. */
/** A meme clip as its own full-screen piece (picture fitted on a blurred copy of itself, its own sound) — same format as the other pieces. */
export function clipPieceArgs(clip: string, secs: number, out: string): string[] {
  const d = r2(secs);
  return ['-hide_banner', '-loglevel', 'error', '-y', '-t', String(d), '-i', clip,
    '-filter_complex', `[0:v]fps=30,split[ca][cb];[ca]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=30:3,eq=brightness=-0.15[cbg];` +
      `[cb]scale=${W}:${H}:force_original_aspect_ratio=decrease[cfg];[cbg][cfg]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p[v];` +
      `[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=0:${d}[a]`,
    '-map', '[v]', '-map', '[a]', '-t', String(d),
    ...PIECE_V, '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2', out];
}

export function outroArgs(image: string, seconds: number, out: string): string[] {
  return ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-framerate', '30', '-t', String(seconds), '-i', image,
    '-filter_complex', `${slideFit('[0:v]fps=30,', '[ov0]', seconds)};[ov0]fade=t=in:st=0:d=0.3,format=yuv420p[v];anullsrc=r=48000:cl=stereo,atrim=0:${seconds}[a]`,
    '-map', '[v]', '-map', '[a]', '-t', String(seconds),
    ...PIECE_V, '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2', out];
}

/**
 * Join the pieces by copying them one after another (no re-encoding, almost no memory). Joining 20+ pieces inside one
 * filter graph made ffmpeg hold the later pieces' frames in memory — gigabytes for a long Reel.
 */
export function joinListArgs(listFile: string, out: string): string[] {
  return ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', '-movflags', '+faststart', out];
}
export const joinList = (files: string[]) => files.map(f => `file '${f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n') + '\n';

export interface FinalRender {
  pieces: string[];
  outro?: string;
  outroSeconds: number;
  hook?: string;
  hookSeconds: number;
  music?: string;
  musicStart: number;
  musicVolume: number;
  total: number;
  /** stickers + sound effects, times already on the Reel's timeline */
  fun?: FunRender[];
  /** a thin progress bar along the bottom in this colour ("#RRGGBB") */
  progress?: string;
  /** music dips automatically while you talk (default on) */
  duck?: boolean;
  /** 'max' = near-original quality (bigger file); default 'high' (best for Instagram) */
  quality?: 'high' | 'max';
}

/** Join the pieces, hook over the start, optional end slide, voice levelled, optional quiet music. */
export function finalArgs(o: FinalRender, out: string): string[] {
  const args = ['-hide_banner', '-loglevel', 'error', '-y'];
  o.pieces.forEach(p => args.push('-i', p));
  let n = o.pieces.length;
  const f: string[] = [];
  const parts = o.pieces.map((_, i) => `[${i}:v][${i}:a]`);
  if (o.outro) {
    args.push('-loop', '1', '-t', String(o.outroSeconds), '-i', o.outro);
    f.push(slideFit(`[${n}:v]fps=30,`, '[ov0]', o.outroSeconds), `[ov0]fade=t=in:st=0:d=0.3,format=yuv420p[ov]`);
    f.push(`anullsrc=r=48000:cl=stereo,atrim=0:${o.outroSeconds}[oa]`);
    parts.push('[ov][oa]');
    n++;
  }
  f.push(`${parts.join('')}concat=n=${parts.length}:v=1:a=1[cv][ca]`);
  let v = '[cv]';
  if (o.hook) {
    args.push('-i', o.hook);
    f.push(`${v}[${n}:v]overlay=0:0:enable='lt(t,${o.hookSeconds})'[hv]`);
    v = '[hv]';
    n++;
  }
  f.push(`[ca]loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[voice0]`);
  let voice = '[voice0]';
  if (o.fun?.length) {
    // funny moments: stickers over the picture, sound effects over the voice
    const fx = funGraph(o.fun, n, v, voice);
    args.push(...fx.args);
    f.push(...fx.filters);
    v = fx.video;
    voice = fx.audio;
    n = fx.next;
  }
  if (o.progress) {
    f.push(`color=c=${hex(o.progress)}:s=${W}x12:r=30[pb]`, `${v}[pb]overlay=x='-w+w*t/${o.total.toFixed(2)}':y=H-12:shortest=1[pv]`);
    v = '[pv]';
  }
  // a light sharpen once at the end (makes phone video look crisp after Instagram's compression), never twice
  f.push(`${v}cas=strength=0.35,format=yuv420p[v]`);
  f.push(`${voice}anull[voice]`);
  if (o.music) {
    args.push('-ss', String(o.musicStart), '-stream_loop', '-1', '-i', o.music);
    const fo = Math.max(0, o.total - 2).toFixed(2);
    f.push(`[${n}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${o.musicVolume},atrim=0:${o.total.toFixed(2)},afade=t=out:st=${fo}:d=2[mu]`);
    if (o.duck !== false) f.push('[voice]asplit=2[vm][vk]', '[mu][vk]sidechaincompress=threshold=0.03:ratio=6:attack=15:release=350[mud]', '[vm][mud]amix=inputs=2:duration=first:normalize=0[a]');
    else f.push('[voice][mu]amix=inputs=2:duration=first:normalize=0[a]');
  } else f.push('[voice]anull[a]');
  args.push('-filter_complex', f.join(';'), '-map', '[v]', '-map', '[a]',
    ...(o.quality === 'max'
      ? ['-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-maxrate', '40M', '-bufsize', '80M', '-profile:v', 'high', '-level', '5.1', '-r', '30']
      : ['-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-maxrate', '16M', '-bufsize', '32M', '-profile:v', 'high', '-level', '4.2', '-r', '30']),
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-c:a', 'aac', '-b:a', o.quality === 'max' ? '320k' : '192k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', out);
  return args;
}
