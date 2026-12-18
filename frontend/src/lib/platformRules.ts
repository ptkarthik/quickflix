/**
 * The rules check before anything goes to your phone. The app never posts: you post from the Instagram / YouTube app
 * yourself. This check makes sure what you post fits each platform's published limits, and reminds you of the rules
 * that need a tap inside the app (AI labels, the "altered content" box).
 *
 * Where the numbers come from (checked Dec 2026 — platforms change these; update here when they do):
 *  · Instagram: up to 5 hashtags per post / Reel (Instagram @creators, 18 Dec 2025); 20 slides per carousel;
 *    captions cut at 2,200 characters; Reels up to 3 min are recommended to non-followers;
 *    originality rule (Apr 2026): accounts that mostly repost others' clips are not recommended;
 *    realistic AI images / video need an AI label (Dec 2026) or they lose recommendations.
 *  · YouTube: title ≤ 100 characters, description ≤ 5,000; Shorts up to 3 min, and a Short over 1 min with any
 *    Content ID claim (e.g. a studio trailer) is blocked; realistic altered / synthetic content must be disclosed in
 *    the upload ("Altered content"); "inauthentic content" (template-made, repetitive) can't earn money.
 */

export type PostTarget = 'instagram-post' | 'instagram-reel' | 'instagram-story' | 'youtube-short' | 'youtube-video' | 'image';
export const TARGET_NAME: Record<PostTarget, string> = {
  'instagram-post': 'Instagram post', 'instagram-reel': 'Instagram Reel', 'instagram-story': 'Instagram Story',
  'youtube-short': 'YouTube Short', 'youtube-video': 'YouTube video', image: 'picture',
};

/** what's in the post — only the maker knows */
export interface PostUses {
  /** clips from an official trailer (the studio owns them) */
  trailer?: boolean;
  /** your own voice or face (smart edit / voice-over) — makes it original */
  ownVoice?: boolean;
  /** a realistic AI-made picture, face or voice (not just AI-written text) */
  aiRealistic?: boolean;
  /** a music credit the licence asks for (e.g. "Kevin MacLeod (CC BY 4.0)") — must be in the caption */
  musicCredit?: string;
}

export type RuleLevel = 'ok' | 'warn' | 'stop';
export interface RuleItem { level: RuleLevel; text: string; /** what to do (in the app or here) */ fix?: string }

/** hashtags need a letter — "#1" is a rank, not a hashtag */
const tagsIn = (s: string) => s.match(/(^|\s)#(?=[\p{N}_]*\p{L})[\p{L}\p{N}_]+/gu)?.length ?? 0;
/** The caption with only its first `n` hashtags (the rest taken out; repeats count once). */
export function keepTags(caption: string, n = 5): string {
  const seen = new Set<string>();
  return caption
    .replace(/(^|[ \t]+)(#(?=[\p{N}_]*\p{L})[\p{L}\p{N}_]+)/gmu, (m, pre: string, t: string) => {
      const k = t.toLowerCase();
      if (seen.has(k) || seen.size >= n) return pre.includes('\n') ? pre : '';
      seen.add(k);
      return m;
    })
    .split('\n').map(l => l.replace(/[ \t]+$/, '')).join('\n')
    .replace(/\n{3,}/g, '\n\n').trimEnd();
}
export const tooManyTags = (caption: string) => tagsIn(caption) > 5;
const mentionsIn = (s: string) => s.match(/(^|\s)@[\w.]+/g)?.length ?? 0;

async function videoSeconds(b: Blob): Promise<number | null> {
  if (typeof document === 'undefined') return null;
  const url = URL.createObjectURL(b);
  try {
    return await new Promise<number | null>(res => {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.onloadedmetadata = () => res(Number.isFinite(v.duration) ? v.duration : null);
      v.onerror = () => res(null);
      setTimeout(() => res(null), 5000);
      v.src = url;
    });
  } finally { URL.revokeObjectURL(url); }
}
async function imageSize(b: Blob): Promise<{ w: number; h: number } | null> {
  try { const bm = await createImageBitmap(b); const s = { w: bm.width, h: bm.height }; bm.close(); return s; } catch { return null; }
}

/** Check a post against its platform's rules. `stop` = the platform would refuse or cut it — fix it first. */
export async function checkPost(o: { target: PostTarget; files: Blob[]; caption: string; ytTitle?: string; ytDescription?: string; uses?: PostUses }): Promise<RuleItem[]> {
  const out: RuleItem[] = [];
  const add = (level: RuleLevel, text: string, fix?: string) => out.push({ level, text, fix });
  const { target, files, caption, uses = {} } = o;
  const video = files.find(f => f.type.startsWith('video/'));
  const ig = target.startsWith('instagram');
  const yt = target.startsWith('youtube');
  const secs = video ? await videoSeconds(video) : null;

  add('ok', 'You post it yourself from the official app — nothing is posted or scheduled automatically.');

  if (ig) {
    if (target !== 'instagram-story') {
      const tags = tagsIn(caption);
      if (tags > 5) add('stop', `${tags} hashtags — Instagram allows 5 per post / Reel.`, 'Keep your best 5 hashtags.');
      else add('ok', `${tags} hashtag${tags === 1 ? '' : 's'} (Instagram allows 5).`);
      if (caption.length > 2200) add('stop', `Caption is ${caption.length} characters — Instagram cuts it at 2,200.`, 'Shorten the caption.');
      else add('ok', `Caption is ${caption.length.toLocaleString('en-IN')} characters (Instagram allows 2,200).`);
      const at = mentionsIn(caption);
      if (at > 20) add('stop', `${at} @mentions — Instagram allows 20.`, 'Tag fewer accounts.');
      else if (at > 0) add('ok', `${at} @mention${at === 1 ? '' : 's'} (Instagram allows 20).`);
    }
    if (target === 'instagram-post' && !video) {
      if (files.length > 20) add('stop', `${files.length} slides — a carousel takes 20.`, 'Untick some slides.');
      else add('ok', files.length === 1 ? '1 picture — a single post.' : `${files.length} slides (an Instagram carousel takes up to 20).`);
      const sz = await imageSize(files[0]);
      if (sz) {
        const r = sz.w / sz.h;
        if (r < 0.79 || r > 1.92) add('warn', `Slides are ${sz.w}×${sz.h} — Instagram crops feed posts outside 4:5 to 1.91:1.`, 'Use the 4:5 (1080×1350) size.');
        else add('ok', `Slides are ${sz.w}×${sz.h} — fits the feed.`);
      }
    }
    if (target === 'instagram-reel' && secs != null) {
      if (secs > 20 * 60) add('stop', `Reel is ${Math.round(secs / 60)} min — Instagram takes up to 20 min.`, 'Make it shorter.');
      else if (secs > 180) add('warn', `Reel is ${Math.round(secs)} s — only Reels up to 3 min are recommended to people who don’t follow you.`, 'Keep it under 3 minutes for reach.');
      else add('ok', `Reel is ${Math.round(secs)} s (3 min or less is recommended to new viewers).`);
    }
    if (target !== 'instagram-story') add('ok', 'Music: add it in the Instagram app (🎵) — Instagram licenses its library. Business accounts only get royalty-free sounds there; Creator accounts get the full library.');
  }

  if (yt) {
    const title = o.ytTitle ?? '';
    const desc = o.ytDescription ?? '';
    if (!title.trim()) add('stop', 'No YouTube title.', 'Write a title.');
    else if (title.length > 100) add('stop', `Title is ${title.length} characters — YouTube takes 100.`, 'Shorten the title.');
    else if (/[<>]/.test(title)) add('stop', 'Title has “<” or “>” — YouTube refuses those.', 'Remove them.');
    else add('ok', `Title ${title.length}/100 characters.`);
    if (desc.length > 5000) add('stop', `Description is ${desc.length} characters — YouTube takes 5,000.`, 'Shorten it.');
    const tags = tagsIn(`${title} ${desc}`);
    if (tags > 15) add('warn', `${tags} hashtags — with too many, YouTube ignores them all.`, 'Keep 3–5; the first 3 show above the title.');
    if (target === 'youtube-short' && secs != null) {
      if (secs > 180) add('stop', `Short is ${Math.round(secs)} s — Shorts are up to 3 minutes.`, 'Make it 3 min or less, or post it as a regular video (16:9).');
      else add('ok', `Short is ${Math.round(secs)} s (Shorts: up to 3 min).`);
      if (uses.trailer && secs > 60) add('warn', 'A Short over 1 minute with ANY Content ID claim is blocked — trailer clips are often claimed by the studio.', 'Keep this Short under 60 s, or cut the trailer shots.');
    }
    if (uses.trailer) add('warn', 'Trailer clips belong to the studio — they may be claimed (Content ID). A claim usually means ads go to the studio, not a strike, but it can block the video in some countries.', 'Keep clips short and talk over them (review / commentary).');
    add('warn', 'Repetitive, template-made videos can’t earn money on YouTube (“inauthentic content”).', 'Vary each video — your own voice, opinion and edit make it yours.');
  }

  if (uses.trailer && ig) add('warn', 'Trailer clips are the studio’s — Instagram stops recommending accounts that mostly repost others’ clips.', uses.ownVoice ? 'Your own voice / face is in it — that counts as your take. 👍' : 'Add your voice or face (smart edit / voice-over) so it’s your review, not a repost.');
  if (uses.ownVoice) add('ok', 'Your own voice / face is in it — original content.');
  if (uses.aiRealistic) {
    if (ig) add('warn', 'It has a realistic AI-made picture, face or voice — Instagram needs the AI label, or the post isn’t recommended.', 'When posting: Advanced settings → turn on “AI label”.');
    if (yt) add('warn', 'It has realistic AI-made content — YouTube asks you to disclose it.', 'In the upload: Altered content → “Yes”.');
  }
  if (uses.musicCredit && !caption.includes(uses.musicCredit.split('(')[0].trim()) && !(o.ytDescription || '').includes(uses.musicCredit.split('(')[0].trim())) {
    add('stop', `The music’s licence needs its credit in the ${yt ? 'description' : 'caption'}: ${uses.musicCredit}`, 'Put the credit back in.');
  } else if (uses.musicCredit) add('ok', 'Music credit is in the text (its licence asks for it).');
  return out;
}

/** the checklist as plain lines for the phone page (warnings and stops only, with what to do) */
export const phoneNotes = (items: RuleItem[]) => items.filter(i => i.level !== 'ok').map(i => `${i.level === 'stop' ? '⛔' : '⚠️'} ${i.text}${i.fix ? ` → ${i.fix}` : ''}`);
