import { apiFetch } from '@/lib/api';
import type { CharKind } from '@/lib/characters';
import type { PostItem } from '@/lib/postDomain';

/** YouTube: a long-form video essay from the checked character research, a film's money facts, the upload kit. */

export interface EssayPoint { item: number | null; narration: string; onScreen: string; credit: string | null; basis: 'fact' | 'analysis' | null }
export interface EssayChapter { title: string; points: EssayPoint[] }
export interface Essay {
  key: string; builtAt: string; lang: string; minutes: number;
  title: string; hook: string; chapters: EssayChapter[]; question: string; outro: string;
  ai: boolean; model?: string; dropped: number; note: string;
}
export interface MoneyFact { label: string; text: string; source: string; url: string }
export interface Money { facts: MoneyFact[]; note: string }
export interface YoutubeKit {
  titles: string[]; description: string; tags: string[]; hashtags: string[]; thumbnails: string[]; pinned: string;
  ai: boolean; model?: string; times: string; fullDescription: string;
}

async function json<T>(r: Response): Promise<T> {
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { message?: string }).message || `Failed (${r.status})`);
  return j as T;
}
type Who = { kind: CharKind; id: number; personId: number; character: string };
const post = (path: string, body: unknown) => apiFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 0);
export const youtubeApi = {
  essay: async (w: Who & { lang: string; minutes: number; handle: string; refresh?: boolean }) => json<Essay>(await post('/characters/essay', w)),
  kit: async (w: Who & { lang: string; handle: string; chapters: Array<{ title: string; seconds: number }> }) => json<YoutubeKit>(await post('/characters/youtube-kit', w)),
  money: async (kind: CharKind, id: number) => json<Money>(await apiFetch(`/characters/money/${kind}/${id}`, undefined, 0)),
};

/** Spoken seconds for a line (about 2.4 words a second, a little breathing room) — same as the backend. */
export const speakSeconds = (t: string, min = 4, max = 45) => Math.max(min, Math.min(max, Math.round(((t || '').trim().split(/\s+/).filter(Boolean).length / 2.4 + 1.2) * 10) / 10));

// ───────────────────────── the video's frames ─────────────────────────

export type FrameKind = 'title' | 'hook' | 'chapter' | 'point' | 'question' | 'outro';
export interface Frame {
  key: string;
  kind: FrameKind;
  /** chapter number (1-based) for chapter / point frames */
  chapter: number;
  chapterTitle: string;
  heading: string;
  /** what you say over this frame */
  narration: string;
  credit: string | null;
  basis: 'fact' | 'analysis' | null;
  image: string | null;
  seconds: number;
}

/** The essay → the video's frames, in order, each timed to its narration; pictures cycle through `photos`. */
export function essayFrames(e: Essay, w: { name: string; film: string; year: string | null; actor: string; handle: string }, photos: string[]): Frame[] {
  let k = 0;
  const pic = () => (photos.length ? photos[k++ % photos.length] : null);
  const f: Frame[] = [
    { key: 'title', kind: 'title', chapter: 0, chapterTitle: 'Intro', heading: e.title, narration: '', credit: null, basis: null, image: pic(), seconds: 4 },
    { key: 'hook', kind: 'hook', chapter: 0, chapterTitle: 'Intro', heading: e.hook, narration: e.hook, credit: null, basis: null, image: pic(), seconds: speakSeconds(e.hook) },
  ];
  e.chapters.forEach((c, ci) => {
    f.push({ key: `c${ci}`, kind: 'chapter', chapter: ci + 1, chapterTitle: c.title, heading: c.title, narration: '', credit: null, basis: null, image: pic(), seconds: 3.5 });
    c.points.forEach((p, pi) => f.push({ key: `c${ci}p${pi}`, kind: 'point', chapter: ci + 1, chapterTitle: c.title, heading: p.onScreen, narration: p.narration, credit: p.credit, basis: p.basis, image: pic(), seconds: speakSeconds(p.narration) }));
  });
  f.push({ key: 'q', kind: 'question', chapter: e.chapters.length + 1, chapterTitle: 'Your take', heading: e.question, narration: e.question, credit: null, basis: null, image: pic(), seconds: speakSeconds(e.question, 6) });
  f.push({ key: 'outro', kind: 'outro', chapter: e.chapters.length + 1, chapterTitle: 'Your take', heading: e.outro, narration: e.outro, credit: null, basis: null, image: pic(), seconds: speakSeconds(e.outro, 6) });
  void w;
  return f;
}

/** The video's chapters with their lengths (for YouTube's chapter times). */
export function frameChapters(frames: Frame[]): Array<{ title: string; seconds: number }> {
  const out: Array<{ title: string; seconds: number }> = [];
  for (const fr of frames) {
    const last = out[out.length - 1];
    if (last && last.title === fr.chapterTitle) last.seconds += fr.seconds;
    else out.push({ title: fr.chapterTitle, seconds: fr.seconds });
  }
  return out;
}

/** The whole script, as you'd read it (chapter headings + the lines), for a teleprompter or to copy. */
export function scriptText(e: Essay): string {
  return [`${e.title}`, '', e.hook, '', ...e.chapters.flatMap((c, i) => [`— Chapter ${i + 1}: ${c.title} —`, ...c.points.map(p => `${p.narration}${p.credit ? `  [${p.credit}]` : ''}`), '']), e.question, '', e.outro].join('\n');
}

export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ───────────────────────── Shorts from posts: the check + the YouTube title & description ─────────────────────────

export interface ShortFact { text: string; source: string; url?: string | null }
/** what a post hands to the YouTube Short panel: the facts it's built on, where to watch (verified only), its pictures */
export interface ShortContext {
  kind: string;
  slideTexts: string[];
  facts: ShortFact[];
  whereToWatch?: string | null;
  film?: { title?: string | null; year?: string | null; director?: string | null; actor?: string | null; character?: string | null } | null;
  /** each slide's picture and where it comes from */
  pictures?: Array<{ slide: number; status: 'verified' | 'film' | 'web' | 'yours' | 'none'; note?: string }>;
  hashtags?: string[];
}
export interface SentenceCheck { text: string; verdict: 'backed' | 'opinion' | 'check'; source?: string | null; why?: string }
export interface ShortKit { title: string; description: string; checks: SentenceCheck[]; ai: boolean; model?: string }
export const shortKitApi = async (ctx: ShortContext & { caption: string; handle: string }) => json<ShortKit>(await post('/characters/short-kit', ctx));

/** a picture's origin from its reference: a TMDB path is the film's own still / poster; a blob is yours; else the web */
export const pictureStatus = (ref: string | null | undefined, verified: string[] = []): 'verified' | 'film' | 'web' | 'yours' | 'none' =>
  !ref ? 'none' : verified.includes(ref) ? 'verified' : ref.startsWith('/') || /image\.tmdb\.org\//.test(ref) ? 'film' : ref.startsWith('blob:') || ref.startsWith('data:') ? 'yours' : 'web';

/**
 * A desk post's facts (OTT / Cinema / World titles): platform + date (credited to the source, "not confirmed" unless it
 * is), JustWatch streaming, TMDB overview & genres, the news headline, your own rating / review — and where to watch,
 * only from confirmed or corroborated data or JustWatch.
 */
export function postFacts(items: PostItem[], domain: 'ott' | 'cinema' | 'world'): { facts: ShortFact[]; whereToWatch: string | null } {
  const facts: ShortFact[] = [];
  const where: string[] = [];
  const day = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  for (const r of items) {
    const name = `${r.title}${r.seasonNumber ? ` Season ${r.seasonNumber}` : ''}`;
    const verified = r.trust === 'CONFIRMED' || r.trust === 'CORROBORATED';
    if (domain === 'world') facts.push({ text: `${name}${r.world?.year ? ` (${r.world.year})` : ''}`, source: 'TMDB' });
    else {
      const what = domain === 'cinema' ? 'in theatres' : r.platform || 'platform not announced';
      facts.push({ text: `${name}: ${what}${r.releaseDate ? ` from ${day(r.releaseDate)}` : ''}${r.language ? ` · ${r.language}` : ''}`, source: verified ? r.sourceName || (r.trust === 'CONFIRMED' ? 'official source' : 'two or more sources') : `${r.sourceName || 'a news report'} (not confirmed)`, url: r.sourceUrl });
      if (verified && (domain === 'cinema' || r.platform)) where.push(`${name} — ${what}${r.releaseDate ? `, from ${day(r.releaseDate)}` : ''}`);
    }
    if (r.liveStatus === 'LIVE' && r.livePlatforms) {
      facts.push({ text: `${name} is streaming in India on ${r.livePlatforms}`, source: 'JustWatch India', url: 'https://www.justwatch.com/in' });
      if (!where.some(w => w.startsWith(`${name} — `))) where.push(`${name} — streaming on ${r.livePlatforms} (India)`);
    }
    if (r.originalYear) facts.push({ text: `${name} first released in ${r.originalYear}`, source: 'TMDB' });
    if (r.overview) facts.push({ text: `${name}: ${r.overview}`, source: 'TMDB' });
    if (r.genres) facts.push({ text: `${name} — genres: ${r.genres}`, source: 'TMDB' });
    if (r.headline) facts.push({ text: r.headline, source: r.sourceName || 'news', url: r.sourceUrl });
    if (r.myRating != null) facts.push({ text: `My rating for ${name}: ${r.myRating}/5`, source: 'your rating' });
    if (r.myReview) facts.push({ text: r.myReview, source: 'your review' });
  }
  return { facts, whereToWatch: where.length ? where.slice(0, 6).join('; ') : null };
}
