/**
 * Reel templates learnt from a viral Short: Gemini watches it from its YouTube link (Google's own video
 * understanding — nothing is downloaded here) and describes its cuts, caption style, beats, hook, meme / GIF /
 * sound moments and music. Only the style is kept: your Reel uses your trailer, your voice, your GIFs and sounds.
 */
import { MOOD_IDS, Mood } from './fun.util';
import { EDIT_PROMPT, ReelEdit, readEdit } from './reel-edit.util';

export const TEMPLATE_FORMATS = ['clip-edit', 'talking-review', 'list', 'fan-edit', 'explainer', 'other'] as const;
export type TemplateFormat = (typeof TEMPLATE_FORMATS)[number];
/** The display fonts the app has (the frontend maps each id to its CSS font). */
export const TEMPLATE_FONTS = ['anton', 'bebas', 'oswald', 'teko', 'archivo', 'poppins', 'geist', 'bungee', 'russo', 'orbitron', 'stencil', 'playfair', 'abril', 'slab', 'cinzel', 'creepster', 'righteous', 'marker', 'pacifico', 'dancing', 'typewriter', 'monoton'] as const;
export type TemplateFont = (typeof TEMPLATE_FONTS)[number];
const FONT_HINTS = `anton = heavy condensed sans (meme / mass), bebas = tall thin condensed caps, oswald = condensed sans, teko = sporty condensed, archivo = very heavy wide sans, poppins = clean rounded geometric sans (most "TikTok / Instagram" captions), geist = plain modern sans, bungee = blocky urban, russo = techno, orbitron = sci-fi, stencil = military stencil, playfair = elegant serif, abril = fat display serif, slab = slab serif, cinzel = epic roman caps, creepster = horror drip, righteous = fun rounded, marker = handwritten marker, pacifico = surf script, dancing = romantic script, typewriter = typewriter, monoton = neon lines`;
export const FUN_KINDS = ['sound', 'gif', 'meme', 'sticker', 'zoom', 'shake', 'flash', 'freeze'] as const;
export type FunKindT = (typeof FUN_KINDS)[number];
export const BEAT_NAMES = ['hook', 'setup', 'build', 'twist', 'payoff', 'cta', 'other'] as const;

export interface CaptionStyle {
  font: TemplateFont;
  /** the AI's own words for the look, e.g. "bold white condensed caps, black outline" */
  look: string;
  weight: 'regular' | 'bold' | 'black';
  case: 'upper' | 'title' | 'sentence' | 'lower';
  color: string;
  /** a second colour for key words (e.g. yellow), or null */
  highlight: string | null;
  outline: boolean;
  box: boolean;
  position: 'top' | 'middle' | 'bottom';
  size: 'small' | 'medium' | 'large';
  wordsPerCaption: number;
  animation: 'none' | 'pop' | 'word-by-word' | 'typewriter' | 'slide';
}
export interface ReelTemplate {
  id: string;
  url: string;
  title: string;
  channel: string | null;
  views: number | null;
  film: string | null;
  madeAt: string;
  model: string;
  format: TemplateFormat;
  duration: number;
  /** when each shot starts (seconds) */
  cuts: number[];
  /** how long each shot lasts */
  shots: number[];
  beats: Array<{ from: number; to: number; name: (typeof BEAT_NAMES)[number]; what: string }>;
  hook: { text: string; pattern: string };
  captions: CaptionStyle;
  texts: Array<{ at: number; text: string }>;
  fun: Array<{ at: number; kind: FunKindT; what: string; mood: Mood | ''; search: string }>;
  music: { kind: 'song' | 'score' | 'trailer-audio' | 'voice-only' | 'none'; name: string | null; energy: 'low' | 'medium' | 'high'; drops: number[] };
  transitions: string[];
  pace: string;
  why: string[];
  tips: string[];
  /** where the creator's face and the film footage sit over time (templates made before this was added have none) */
  layout?: LayoutSeg[];
  /** its editing in the timeline's own tools (templates made before this have none: see plainEdit) */
  edit?: ReelEdit;
  /** read from a video of yours (its ref), not from a link */
  ref?: string;
}

/** full = only the person; film = only film footage; split = person in one half, film in the other; pip = film full, person in a small window */
export const LAYOUT_MODES = ['full', 'film', 'split', 'pip'] as const;
export type LayoutMode = (typeof LAYOUT_MODES)[number];
export const FACE_SPOTS = ['top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;
export type FaceSpot = (typeof FACE_SPOTS)[number];
export interface LayoutSeg { from: number; to: number; mode: LayoutMode; face: FaceSpot; round: boolean }

/** Layout segments → checked, sorted, gap-free, covering 0…duration. */
export function readLayout(raw: unknown, duration: number): LayoutSeg[] {
  const list = (Array.isArray(raw) ? raw : []).slice(0, 30).map((x: any) => {
    const mode = pick(String(x?.mode || '').replace(/^full-face$/, 'full').replace(/^film-only$/, 'film'), LAYOUT_MODES, 'film');
    const face = pick(x?.face, FACE_SPOTS, mode === 'pip' ? 'bottom-right' : 'bottom');
    return { from: r1(num(x?.from, 0, duration, 0)), to: r1(num(x?.to, 0, duration, 0)), mode, face, round: x?.round === true || x?.faceShape === 'circle' };
  }).filter(s => s.to > s.from).sort((a, b) => a.from - b.from);
  if (!list.length) return [];
  // no gaps / overlaps: each segment runs until the next one starts; the first starts at 0, the last ends at the end
  return list.map((s, i) => ({ ...s, from: i === 0 ? 0 : s.from, to: i === list.length - 1 ? duration : list[i + 1].from })).filter(s => s.to - s.from >= 0.2);
}

/** A sensible layout when the template has none (made before layouts were read) or you override the face position. */
export function layoutOf(t: Pick<ReelTemplate, 'format' | 'duration' | 'beats' | 'layout'>, override?: { mode?: LayoutMode; face?: FaceSpot } | null): LayoutSeg[] {
  const base: LayoutSeg[] = t.layout?.length ? t.layout
    : t.format === 'talking-review' || t.format === 'explainer'
      // talking: your face for the hook, then you + the film split
      ? [{ from: 0, to: Math.min(3, t.duration), mode: 'full', face: 'bottom', round: false }, ...(t.duration > 3 ? [{ from: Math.min(3, t.duration), to: t.duration, mode: 'split' as const, face: 'bottom' as const, round: false }] : [])]
      : [{ from: 0, to: t.duration, mode: 'film', face: 'bottom', round: false }];
  if (!override?.mode && !override?.face) return base;
  return base.map(s => ({ ...s, ...(override.mode ? { mode: override.mode } : {}), ...(override.face ? { face: override.face } : {}) }));
}

export function TEMPLATE_PROMPT() {
  return `You are a short-form video editor. Watch this YouTube Short closely — every second, the picture AND the sound — and describe HOW it is made, so a Tamil film reviewer can make a reel about a different film in the same style (their own trailer footage, their own voice, their own GIFs and sounds; nothing is copied).

Return JSON only, with these keys:
- "format": one of ${TEMPLATE_FORMATS.join(', ')} ("clip-edit" = a film scene/trailer cut with captions, "talking-review" = a person talking to camera with cutaways, "list" = countdown / top N, "fan-edit" = music-driven montage).
- "duration": length in seconds.
- "cuts": every time (seconds, one decimal) a new shot starts, including 0. Be precise; list every hard cut.
- "beats": the structure, in order, covering the whole video: [{"from":s,"to":s,"name":one of ${BEAT_NAMES.join('|')},"what":"what happens / is said / shown — one line"}].
- "hook": {"text":"the words said or shown in the first 3 seconds","pattern":"the reusable formula behind it, e.g. 'shocking question + close-up of the villain'"}.
- "captions": the main on-screen text style: {"font": the closest of ${TEMPLATE_FONTS.join(', ')} (${FONT_HINTS}), "look":"your own words", "weight":"regular|bold|black", "case":"upper|title|sentence|lower", "color":"#hex", "highlight":"#hex for emphasised words, or null", "outline":true/false, "box":true/false (text on a solid box), "position":"top|middle|bottom", "size":"small|medium|large", "wordsPerCaption":number, "animation":"none|pop|word-by-word|typewriter|slide"}. If there is no on-screen text, describe what a caption in this style would most likely look like and set "wordsPerCaption" to 0.
- "texts": every on-screen text: [{"at":s,"text":"..."}] (max 30).
- "fun": every meme moment, reaction GIF, sticker, sound effect (vine boom, bruh, record scratch, whoosh, laugh track…), zoom punch-in, shake, flash or freeze frame: [{"at":s,"kind":one of ${FUN_KINDS.join('|')},"what":"what it is, e.g. 'vine boom', 'shocked Vadivelu reaction GIF', 'fast zoom on the face'","mood":one of ${MOOD_IDS.join('|')} or "","search":"2-4 words to find something similar on GIPHY or a sound library"}].
- "music": {"kind":"song|score|trailer-audio|voice-only|none","name":"the song / score if you clearly recognise it, else null","energy":"low|medium|high","drops":[seconds where the beat drops / music hits]}.
- "layout": how the screen is laid out over time, covering the whole video in order: [{"from":s,"to":s,"mode":"full|film|split|pip","face":"top|bottom|top-left|top-right|bottom-left|bottom-right","round":true/false}]. "full" = only the creator's face / body fills the screen; "film" = only film footage / pictures (no person); "split" = the person in one half and film footage in the other ("face" = which half the PERSON is in: top or bottom); "pip" = film footage fills the screen with the person in a small window ("face" = which corner; "round": true if that window is a circle). Add a new entry every time the layout changes.
${EDIT_PROMPT()}
- "transitions": the transitions used, e.g. ["hard cut","whip pan","zoom"].
- "pace": one sentence on the pacing.
- "why": 3 short reasons it works / went viral.
- "tips": 3-5 tips for a reviewer making a reel about ANOTHER film in this style (what to say in the hook, where to put the strongest shot, when to drop a meme).
Only describe what is really in the video. Don't guess song names.`;
}

const num = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(String(v).toLowerCase() as T) ? (String(v).toLowerCase() as T) : d);
const hex = (v: unknown, d: string | null) => { const s = str(v, 9); return /^#[0-9a-f]{6}$/i.test(s) ? s.toUpperCase() : /^#[0-9a-f]{3}$/i.test(s) ? `#${s.slice(1).split('').map(c => c + c).join('')}`.toUpperCase() : d; };
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Shot changes → shot lengths (the last shot runs to the end). Duplicate / too-close cuts are merged. */
export function shotsFrom(cuts: number[], duration: number): { cuts: number[]; shots: number[] } {
  const sorted = [...new Set(cuts.filter(c => Number.isFinite(c) && c >= 0 && c < duration - 0.15).map(r1))].sort((a, b) => a - b);
  const out: number[] = [];
  for (const c of [0, ...sorted]) if (!out.length || c - out[out.length - 1] >= 0.25) out.push(c);
  const shots = out.map((c, i) => r1((out[i + 1] ?? duration) - c)).filter(s => s > 0);
  return { cuts: out.slice(0, shots.length), shots };
}

/** The AI's description → a template (every field checked; null when it didn't really watch the video). */
export function readTemplate(raw: unknown, meta: { id: string; url: string; title: string; channel: string | null; views: number | null; film: string | null; model: string; seconds?: number | null }): ReelTemplate | null {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const duration = r1(num(o.duration, 1, 600, meta.seconds || 0) || meta.seconds || 0);
  if (!duration) return null;
  const { cuts, shots } = shotsFrom((Array.isArray(o.cuts) ? o.cuts : []).map(Number), duration);
  const c = (o.captions && typeof o.captions === 'object' ? o.captions : {}) as Record<string, unknown>;
  const at = (v: unknown) => r1(num(v, 0, duration, 0));
  const tpl: ReelTemplate = {
    id: meta.id, url: meta.url, title: meta.title, channel: meta.channel, views: meta.views, film: meta.film, madeAt: new Date().toISOString(), model: meta.model,
    format: pick(o.format, TEMPLATE_FORMATS, 'other'),
    duration, cuts, shots,
    beats: (Array.isArray(o.beats) ? o.beats : []).slice(0, 12).map((b: any) => ({ from: at(b?.from), to: at(b?.to), name: pick(b?.name, BEAT_NAMES, 'other'), what: str(b?.what, 200) }))
      .filter((b: { from: number; to: number }) => b.to > b.from).sort((a: { from: number }, b: { from: number }) => a.from - b.from),
    hook: { text: str(o.hook?.text, 200), pattern: str(o.hook?.pattern, 200) },
    captions: {
      font: pick(c.font, TEMPLATE_FONTS, 'poppins'),
      look: str(c.look, 160),
      weight: pick(c.weight, ['regular', 'bold', 'black'] as const, 'bold'),
      case: pick(c.case, ['upper', 'title', 'sentence', 'lower'] as const, 'sentence'),
      color: hex(c.color, '#FFFFFF')!,
      highlight: hex(c.highlight, null),
      outline: c.outline === true,
      box: c.box === true,
      position: pick(c.position, ['top', 'middle', 'bottom'] as const, 'bottom'),
      size: pick(c.size, ['small', 'medium', 'large'] as const, 'medium'),
      wordsPerCaption: Math.round(num(c.wordsPerCaption, 0, 20, 4)),
      animation: pick(c.animation, ['none', 'pop', 'word-by-word', 'typewriter', 'slide'] as const, 'none'),
    },
    texts: (Array.isArray(o.texts) ? o.texts : []).slice(0, 30).map((t: any) => ({ at: at(t?.at), text: str(t?.text, 160) })).filter((t: { text: string }) => t.text),
    fun: (Array.isArray(o.fun) ? o.fun : []).slice(0, 30).map((f: any) => ({
      at: at(f?.at), kind: pick(f?.kind, FUN_KINDS, 'sound'), what: str(f?.what, 120),
      mood: (MOOD_IDS as readonly string[]).includes(String(f?.mood)) ? (f.mood as Mood) : ('' as const), search: str(f?.search, 50),
    })).filter((f: { what: string }) => f.what),
    music: {
      kind: pick(o.music?.kind, ['song', 'score', 'trailer-audio', 'voice-only', 'none'] as const, 'none'),
      name: str(o.music?.name, 120) || null,
      energy: pick(o.music?.energy, ['low', 'medium', 'high'] as const, 'medium'),
      drops: (Array.isArray(o.music?.drops) ? o.music.drops : []).slice(0, 20).map(at),
    },
    transitions: (Array.isArray(o.transitions) ? o.transitions : []).slice(0, 8).map((t: unknown) => str(t, 40)).filter(Boolean),
    pace: str(o.pace, 240),
    why: (Array.isArray(o.why) ? o.why : []).slice(0, 5).map((t: unknown) => str(t, 200)).filter(Boolean),
    tips: (Array.isArray(o.tips) ? o.tips : []).slice(0, 6).map((t: unknown) => str(t, 240)).filter(Boolean),
    layout: readLayout(o.layout, duration),
    edit: readEdit(o.edit, duration) || undefined,
  };
  // it must have really watched: a structure, or cuts, or text it read
  if (!tpl.beats.length && tpl.shots.length < 2 && !tpl.texts.length) return null;
  return tpl;
}

/**
 * The template's shot lengths for a Reel of `target` seconds (same rhythm, stretched or squeezed), each shot
 * 0.4–8 s, at most 40 shots. No target → the template's own lengths.
 */
export function rhythmFor(t: Pick<ReelTemplate, 'shots' | 'duration'>, target?: number | null): number[] {
  if (t.shots.length < 2) return [];
  const want = target && target > 2 ? target : t.duration;
  const k = want / t.shots.reduce((a, b) => a + b, 0);
  const out: number[] = [];
  let total = 0;
  for (const s of t.shots) {
    if (out.length >= 40 || total >= want - 0.2) break;
    const len = Math.min(8, Math.max(0.4, r1(s * k)));
    out.push(len);
    total += len;
  }
  return out;
}

/** A YouTube link → its video id (Shorts, watch, youtu.be). */
export function youtubeId(url: string): string | null {
  return (String(url || '').match(/(?:youtube\.com\/(?:shorts\/|watch\?v=|embed\/)|youtu\.be\/)([\w-]{11})/) || [])[1] || null;
}

// ───────────────────────── a Reel for YOUR film, made from a template ─────────────────────────

export type ScriptLang = 'en' | 'mix' | 'ta';
export interface FilmBrief { title: string; year?: string; genres?: string[]; tagline?: string; overview?: string; cast?: string[]; director?: string | null }
/** a beat's on-screen captions, and what to SAY on camera during it (pointers, not a script) */
export interface BeatLines { beat: number; lines: string[]; say?: string[] }
export interface ReelPlan {
  seconds: number;
  hook: string;
  captions: Array<{ start: number; end: number; text: string }>;
  fun: Array<{ at: number; kind: FunKindT; what: string; mood: Mood | ''; search: string }>;
  zooms: number[];
  /** what to say, beat by beat, on your Reel's timeline — for recording your talking video */
  talk: Array<{ from: number; to: number; beat: string; what: string; say: string[] }>;
}

/** The AI writes the on-screen lines for your film, beat by beat, in the template's style. */
export function SCRIPT_PROMPT(t: ReelTemplate, film: FilmBrief, lang: ScriptLang) {
  const words = t.captions.wordsPerCaption || 5;
  const tongue = lang === 'ta' ? 'spoken Tamil in Tamil script (names of people / films can stay in English)' : lang === 'mix' ? 'Tanglish — English mixed with Tamil words in English letters ("padam vera level", "mass scene")' : 'simple English';
  return `You write the on-screen captions of an Instagram Reel by a Tamil film reviewer, copying the STRUCTURE and STYLE of a viral Short, but about a different film.

The viral Short (${t.format}, ${Math.round(t.duration)} s): hook "${t.hook.text}" — formula: ${t.hook.pattern}
Its beats:
${t.beats.map((b, i) => `${i}. ${b.name} (${b.from}-${b.to}s): ${b.what}`).join('\n')}

YOUR film: ${film.title}${film.year ? ` (${film.year})` : ''}${film.genres?.length ? ` — ${film.genres.join(', ')}` : ''}${film.director ? ` — directed by ${film.director}` : ''}${film.cast?.length ? ` — starring ${film.cast.join(', ')}` : ''}
${film.tagline ? `Official tagline: ${film.tagline}\n` : ''}${film.overview ? `Story: ${film.overview}\n` : ''}
Write in ${tongue}. Each caption at most ${words + 2} words (the template shows ~${words} at a time), punchy, readable in a second. Follow the template's hook formula for the hook. For each beat, 1-3 captions that do for YOUR film what that beat does in the template. No spoilers past the set-up. Use only the facts above — no invented awards, box office, ratings or names. No hashtags; at most one emoji per caption.
For each beat also give "say": 1-3 short pointers (4-12 words each, same language) for what the reviewer says on camera during that beat — ideas to talk about, not a script.

Answer JSON only: {"hook":"...","beats":[{"beat":0,"lines":["..."],"say":["..."]}]}`;
}

export function readScript(raw: unknown, t: ReelTemplate): { hook: string; beats: BeatLines[] } | null {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const hook = str(o.hook, 120).replace(/#[\p{L}_]\S*/gu, '').trim();
  const beats: BeatLines[] = (Array.isArray(o.beats) ? o.beats : [])
    .map((b: any) => ({
      beat: Math.round(Number(b?.beat)),
      lines: (Array.isArray(b?.lines) ? b.lines : []).map((l: unknown) => str(l, 120).replace(/#[\p{L}_]\S*/gu, '').trim()).filter(Boolean).slice(0, 3),
      say: (Array.isArray(b?.say) ? b.say : []).map((l: unknown) => str(l, 160).replace(/#[\p{L}_]\S*/gu, '').trim()).filter(Boolean).slice(0, 3),
    }))
    .filter((b: BeatLines) => Number.isInteger(b.beat) && b.beat >= 0 && b.beat < t.beats.length && (b.lines.length || b.say?.length));
  if (!hook && !beats.length) return null;
  return { hook, beats };
}

/** Without AI: the hook and lines from the film's own facts (title, tagline, story, cast). */
export function plainScript(t: ReelTemplate, film: FilmBrief): { hook: string; beats: BeatLines[] } {
  const n = Math.max(3, t.captions.wordsPerCaption || 5);
  const chunks = (s: string) => { const w = s.split(/\s+/).filter(Boolean); const out: string[] = []; for (let i = 0; i < w.length && out.length < 6; i += n) out.push(w.slice(i, i + n).join(' ')); return out; };
  const pool = [
    ...(film.tagline ? [film.tagline] : []),
    ...chunks((film.overview || '').split(/(?<=[.!?])\s+/).slice(0, 2).join(' ')),
    ...(film.cast?.length ? [`${film.cast.slice(0, 2).join(' & ')}`] : []),
    ...(film.director ? [`Directed by ${film.director}`] : []),
  ];
  const beats = t.beats.map((b, i) => ({ beat: i, lines: b.name === 'cta' || i === t.beats.length - 1 ? [`${film.title} — watch it!`] : b.name === 'hook' ? [] : pool.splice(0, 1) })).filter(b => b.lines.length);
  return { hook: `${film.title}${film.year ? ` (${film.year})` : ''}${film.genres?.[0] ? ` — ${film.genres[0]}` : ''}`, beats };
}

/**
 * Everything on YOUR Reel's timeline (`seconds` long): the hook caption over the first beat's start, each beat's
 * lines spread across that beat, the template's GIF / sound moments and zooms at the same relative points.
 */
export function planReel(t: ReelTemplate, script: { hook: string; beats: BeatLines[] }, seconds: number): ReelPlan {
  const k = seconds / t.duration;
  const at = (s: number) => r1(Math.min(seconds - 0.2, Math.max(0, s * k)));
  const captions: ReelPlan['captions'] = [];
  const firstEnd = t.beats[0] ? at(t.beats[0].to) : Math.min(3, seconds);
  const hookEnd = Math.min(Math.max(2, Math.min(3.5, firstEnd)), seconds);
  if (script.hook) captions.push({ start: 0, end: r1(hookEnd), text: script.hook });
  for (const b of script.beats) {
    const beat = t.beats[b.beat];
    if (!beat) continue;
    let from = at(beat.from);
    const to = at(beat.to);
    if (b.beat === 0 && script.hook) from = Math.max(from, hookEnd); // the hook owns the start
    if (to - from < 0.8) continue;
    // every caption stays up long enough to read (≥ 1.5 s): a short beat keeps only its first lines
    const lines = b.lines.slice(0, Math.max(1, Math.floor((to - from) / 1.5)));
    const each = (to - from) / lines.length;
    lines.forEach((text, i) => captions.push({ start: r1(from + i * each), end: r1(Math.min(to, from + i * each + Math.min(each, 4))), text }));
  }
  const fun = t.fun.filter(f => !['zoom', 'shake', 'flash', 'freeze'].includes(f.kind)).map(f => ({ ...f, at: at(f.at) }));
  const zooms = t.fun.filter(f => f.kind === 'zoom' || f.kind === 'shake').map(f => at(f.at));
  const talk = t.beats.map((b, i) => ({ from: at(b.from), to: r1(Math.min(seconds, b.to * k)), beat: b.name, what: b.what, say: script.beats.find(x => x.beat === i)?.say || [] }));
  return { seconds: r1(seconds), hook: script.hook, captions: captions.filter(c => c.end - c.start >= 0.5), fun, zooms, talk };
}
