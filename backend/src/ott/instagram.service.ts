import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Your Instagram account, read-only (the account name and, for Growth & analytics, its insights).
 * The app never posts: you post from the Instagram app ("Send to phone"). Direct posting was removed.
 *
 * Optional (backend/.env): IG_ACCESS_TOKEN + IG_USER_ID for a Business/Creator account,
 * IG_GRAPH_HOST (default graph.instagram.com; graph.facebook.com for the Facebook-Page flow), IG_GRAPH_VERSION (default v23.0).
 */

const TOKEN_FILE = process.env.IG_TOKEN_FILE || path.join(process.cwd(), '.instagram-token.json');
const REFRESH_AFTER_DAYS = 20; // long-lived tokens last 60 days; refreshing resets that

type Fetch = typeof fetch;

@Injectable()
export class InstagramService {
  private readonly logger = new Logger(InstagramService.name);
  /** Overridable in tests. */
  fetchImpl: Fetch = (...a) => fetch(...a);

  constructor(private readonly prisma: PrismaService) {}

  private get host() {
    return (process.env.IG_GRAPH_HOST || 'graph.instagram.com').replace(/^https?:\/\//, '').replace(/\/$/, '');
  }
  private get version() {
    return process.env.IG_GRAPH_VERSION || 'v23.0';
  }
  private get userId() {
    return process.env.IG_USER_ID?.trim();
  }

  /** Token from env, unless we've refreshed it since (saved locally, git-ignored). */
  private token(): string | undefined {
    const env = process.env.IG_ACCESS_TOKEN?.trim();
    try {
      const saved = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8')) as { token: string; seed: string };
      if (saved.seed === env?.slice(-12)) return saved.token;
    } catch {}
    return env;
  }

  missing(): string[] {
    const m: string[] = [];
    if (!process.env.IG_ACCESS_TOKEN?.trim()) m.push('IG_ACCESS_TOKEN');
    if (!this.userId) m.push('IG_USER_ID');
    return m;
  }

  private url(p: string, params: Record<string, string> = {}) {
    const qs = new URLSearchParams({ ...params, access_token: this.token() || '' });
    return `https://${this.host}/${this.version}/${p}?${qs}`;
  }

  private async graph<T = any>(method: 'GET' | 'POST', p: string, params: Record<string, string> = {}): Promise<T> {
    let res: Response;
    try {
      res = await this.fetchImpl(method === 'GET' ? this.url(p, params) : this.url(p), {
        method,
        ...(method === 'POST' ? { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString() } : {}),
        signal: AbortSignal.timeout(30000),
      });
    } catch (err: any) {
      throw new ServiceUnavailableException(`Couldn't reach Instagram: ${err.message}`);
    }
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok || body?.error) {
      const e = body?.error || {};
      const hint =
        e.code === 190 ? ' — your access token is invalid or expired; generate a new one in the Meta app dashboard.' :
        e.code === 10 || e.code === 200 ? ' — the token is missing a permission this needs.' :
        e.code === 9 || e.code === 4 ? ' — Instagram rate limit reached; try later.' :
        '';
      throw new BadRequestException(`Instagram: ${e.error_user_msg || e.message || `HTTP ${res.status}`}${hint}`);
    }
    return body as T;
  }

  /** Read-only Graph API call (used by analytics). */
  read<T = any>(p: string, params: Record<string, string> = {}): Promise<T> {
    return this.graph<T>('GET', p, params);
  }
  get accountId() {
    return this.userId;
  }
  /** Facebook-Login tokens (graph.facebook.com) aren't auto-refreshed here — they need the app secret. */
  get usesFacebookLogin() {
    return this.host === 'graph.facebook.com';
  }

  /** Which account is connected (read-only — used for your handle and for analytics). */
  async status() {
    const missing = this.missing();
    if (missing.length) return { configured: false, missing };
    try {
      await this.refreshTokenIfDue();
      const me = await this.graph<{ username?: string; id?: string }>('GET', this.userId!, { fields: 'username' });
      return { configured: true, missing, username: me.username || null };
    } catch (err: any) {
      return { configured: false, missing, error: err.message };
    }
  }

  /** Long-lived Instagram-Login tokens expire after 60 days unless refreshed; refresh every ~20 days. */
  private async refreshTokenIfDue() {
    if (this.host !== 'graph.instagram.com') return;
    const env = process.env.IG_ACCESS_TOKEN?.trim();
    if (!env) return;
    let refreshedAt = 0;
    try {
      const saved = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
      if (saved.seed === env.slice(-12)) refreshedAt = saved.refreshedAt || 0;
    } catch {}
    if (Date.now() - refreshedAt < REFRESH_AFTER_DAYS * 86400000) return;
    try {
      const res = await this.fetchImpl(
        `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(this.token()!)}`,
        { signal: AbortSignal.timeout(15000) },
      );
      const body: any = await res.json().catch(() => ({}));
      if (res.ok && body.access_token) {
        fs.writeFileSync(TOKEN_FILE, JSON.stringify({ token: body.access_token, seed: env.slice(-12), refreshedAt: Date.now() }));
        this.logger.log('[Instagram] Access token refreshed.');
      }
    } catch (err: any) {
      this.logger.warn(`[Instagram] Token refresh failed: ${err.message}`);
    }
  }

  /** The token + account id are set (all that reading your account needs). */
  reelMissing(): string[] {
    return this.missing();
  }

  /** Posts made by the app in the past (direct posting is removed — kept so the history still shows). */
  posts(releaseId?: string) {
    return this.prisma.instagramPost.findMany({ where: releaseId ? { releaseId } : {}, orderBy: { createdAt: 'desc' }, take: 50 });
  }
}
