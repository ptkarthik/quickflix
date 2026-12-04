import { ForbiddenException } from '@nestjs/common';
export interface PostedResult {
  externalId: string;
  permalink: string | null;
  postId: string;
}

export const isJpeg = (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8;
/** MP4/MOV: "ftyp" box at byte 4. */
export const isMp4 = (b: Buffer) => b.length > 12 && b.toString('latin1', 4, 8) === 'ftyp';

/** Same requestId → same promise/outcome, so a double click or retry can never post twice. Failures may be retried. */
export class Idempotent {
  private readonly inFlight = new Map<string, Promise<any>>();
  run<T>(requestId: string, fn: () => Promise<T>): Promise<T> {
    if (!requestId || requestId.length > 100) return Promise.reject(new Error('requestId is required'));
    const existing = this.inFlight.get(requestId);
    if (existing) return existing;
    const p = fn();
    this.inFlight.set(requestId, p);
    p.catch(() => this.inFlight.delete(requestId));
    return p;
  }
}

/** YouTube limits: title ≤ 100 chars with no < >, description ≤ 5000, tags ≤ 500 chars total. */
export function youtubeMeta(input: { title: string; description: string; tags?: string[] }) {
  const clean = (s: string) => s.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  let title = clean(input.title) || 'New video';
  if (title.length > 100) title = title.slice(0, 99).replace(/\s+\S*$/, '') + '…';
  const description = input.description.replace(/[<>]/g, '').slice(0, 5000);
  const tags: string[] = [];
  let len = 0;
  for (const t of input.tags || []) {
    const tag = t.replace(/^#/, '').replace(/[<>,]/g, '').trim();
    if (!tag || tags.includes(tag) || len + tag.length + 1 > 480) continue;
    tags.push(tag);
    len += tag.length + 1;
  }
  return { title, description, tags };
}

/** Hashtags in a caption → tags. */
export const hashtagsOf = (caption: string) => (caption.match(/#[\p{L}\p{N}_]+/gu) || []).map(t => t.slice(1));

/**
 * Your posting limit on Meta (Instagram, Facebook): Meta restricts accounts that post like a machine, so posts made
 * from this app are kept human-paced — at most 2 a day, at least 3 hours apart. ("Send to phone" isn't counted:
 * you post those from the Instagram app yourself.)
 */
export const PACE = { perDay: 2, gapHours: 3 };
/** null = fine to post now; otherwise why not, and when it's possible again */
export function paceCheck(times: Date[], now = Date.now()): string | null {
  const ms = times.map(t => new Date(t).getTime()).filter(t => Number.isFinite(t) && now - t < 86_400_000).sort((a, b) => a - b);
  const at = (t: number) => new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', hour: 'numeric', minute: '2-digit' });
  if (ms.length >= PACE.perDay) return `Posting limit: ${PACE.perDay} posts a day from this app (to keep your account clear of Meta's automation checks). Next possible ${at(ms[0] + 86_400_000)} IST — or use “Send to phone” and post it yourself now.`;
  const last = ms[ms.length - 1];
  if (last && now - last < PACE.gapHours * 3_600_000) return `Posting limit: posts from this app are kept ${PACE.gapHours} hours apart. Next possible ${at(last + PACE.gapHours * 3_600_000)} IST — or use “Send to phone”.`;
  return null;
}

/**
 * Direct posting is OFF: the app never uploads to Instagram, Facebook or YouTube — it prepares the post / Reel /
 * Short / video with its texts and you post it yourself ("Send to phone"). Set DIRECT_POSTING=on in backend/.env
 * only if you ever want the old upload routes back.
 */
export const directPostingOn = () => (process.env.DIRECT_POSTING || '').toLowerCase() === 'on';
export function assertNoDirectPosting(): void {
  if (!directPostingOn()) throw new ForbiddenException('Direct posting is turned off — the app prepares everything and you post it yourself (use “Send to phone”).');
}
