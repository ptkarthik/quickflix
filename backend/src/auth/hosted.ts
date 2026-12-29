import { createHash, timingSafeEqual } from 'node:crypto';

type Env = Record<string, string | undefined>;

/** "https://cine.example.com": the address people open. Set only when the app runs on a server. */
export const publicUrl = (env: Env = process.env): string => (env.PUBLIC_URL || '').trim().replace(/\/+$/, '');

/** On a server: a login is needed. On your own computer (start.bat) nothing asks for a password. */
export const isHosted = (env: Env = process.env): boolean => !!publicUrl(env) || env.NODE_ENV === 'production';

/** The backend's own address as the outside world sees it. The web server passes /backend/… on to it. */
export const publicApi = (env: Env = process.env): string => (publicUrl(env) ? `${publicUrl(env)}/backend` : '');

/** What is missing before this may be opened to the internet; empty = fine. */
export function hostingProblems(env: Env = process.env): string[] {
  if (!isHosted(env)) return [];
  const out: string[] = [];
  const url = publicUrl(env);
  let u: URL | null = null;
  try { u = new URL(url); } catch { /* said below */ }
  const own = !!u && ['localhost', '127.0.0.1'].includes(u.hostname);
  if (!u || u.pathname !== '/' || !(u.protocol === 'https:' || (own && u.protocol === 'http:'))) out.push('PUBLIC_URL must be the full address with https, for example https://cine.example.com');
  if ((env.ADMIN_PASSWORD || '').length < 12) out.push('ADMIN_PASSWORD must be at least 12 characters');
  if ((env.JWT_SECRET || '').length < 32) out.push('JWT_SECRET must be at least 32 random characters');
  return out;
}

const digest = (s: string) => createHash('sha256').update(s).digest();
/** compares without telling by its speed how much was right */
export const samePassword = (given: unknown, real: string): boolean => typeof given === 'string' && !!real && timingSafeEqual(digest(given), digest(real));

/** Logins are signed with this. A new password or secret ends every login made before. */
export const signingKey = (env: Env = process.env): string => digest(`${env.JWT_SECRET || ''}\n${env.ADMIN_PASSWORD || ''}`).toString('hex');

export const COOKIE = 'cineai';
export function readCookie(header: string | undefined, name = COOKIE): string | null {
  for (const part of (header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

const TOKEN = '[A-Za-z0-9_-]{20,40}';
const PHONE_READ = new RegExp(`^/(handoff|phone-inbox)/${TOKEN}(/|$)`);
const PHONE_SEND = new RegExp(`^/phone-inbox/${TOKEN}/(live|upload)/?$`);
/**
 * Open without a login: signing in, "is it alive", and the phone's own pages. Those are behind a long secret link (from
 * the QR code) that the pages check themselves.
 */
export function isOpenPath(method: string, path: string): boolean {
  const read = method === 'GET' || method === 'HEAD';
  if (/%2f|%5c|\\|\/\.\.?(\/|$)|\/\//i.test(path)) return false;
  if (path === '/health') return read;
  if (path === '/auth/login' || path === '/auth/logout') return method === 'POST';
  if (path === '/auth/me') return read;
  return read ? PHONE_READ.test(path) : method === 'POST' && PHONE_SEND.test(path);
}

/** Is this the computer the app runs on? */
export const isThisComputer = (address: string | undefined): boolean => /^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/.test(address || '');

/** Wrong passwords: 8 tries, then a pause of 15 minutes for that address. */
export class Tries {
  private readonly seen = new Map<string, { n: number; since: number }>();
  constructor(private readonly max = 8, private readonly pause = 15 * 60000) {}
  blocked(who: string, now = Date.now()): boolean {
    const t = this.seen.get(who);
    if (t && now - t.since > this.pause) { this.seen.delete(who); return false; }
    return !!t && t.n >= this.max;
  }
  wrong(who: string, now = Date.now()) {
    const t = this.seen.get(who);
    if (this.seen.size > 5000) for (const [k, v] of this.seen) if (now - v.since > this.pause) this.seen.delete(k);
    // each wrong try starts the pause again
    this.seen.set(who, { n: (t && now - t.since <= this.pause ? t.n : 0) + 1, since: now });
  }
  right(who: string) { this.seen.delete(who); }
}
