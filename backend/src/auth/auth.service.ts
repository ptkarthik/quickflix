import { HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { NextFunction, Request, Response } from 'express';
import { COOKIE, Tries, isHosted, isOpenPath, isThisComputer, publicUrl, readCookie, samePassword, signingKey } from './hosted';

const DAYS = 30;

/** One password for the whole app, asked only when it runs on a server. The login is a cookie that scripts can't read. */
@Injectable()
export class AuthService {
  private readonly tries = new Tries();
  constructor(private readonly jwt: JwtService) {}

  signedIn(req: Request): boolean {
    const token = readCookie(req.headers.cookie);
    if (!token) return false;
    try { return this.jwt.verify<{ role?: string }>(token, { secret: signingKey(), algorithms: ['HS256'] }).role === 'owner'; } catch { return false; }
  }

  /** what the website asks before it shows a page */
  me(req: Request) { return { hosted: isHosted(), in: !isHosted() || this.signedIn(req) }; }

  private cookie = (res: Response, value: string, days: number) => res.cookie(COOKIE, value, {
    httpOnly: true, sameSite: 'lax', secure: publicUrl().startsWith('https:'), path: '/', maxAge: days * 24 * 3600 * 1000,
  });

  login(req: Request, res: Response, password: unknown) {
    if (!isHosted()) return { ok: true };
    const who = req.ip || 'unknown';
    if (this.tries.blocked(who)) throw new HttpException('Too many wrong passwords. Wait 15 minutes, then try again.', 429);
    if (!samePassword(password, process.env.ADMIN_PASSWORD || '')) {
      this.tries.wrong(who);
      throw new UnauthorizedException('That password isn’t right.');
    }
    this.tries.right(who);
    this.cookie(res, this.jwt.sign({ role: 'owner' }, { secret: signingKey(), algorithm: 'HS256', expiresIn: `${DAYS}d` }), DAYS);
    return { ok: true };
  }

  logout(res: Response) { this.cookie(res, '', 0); return { ok: true }; }

  /**
   * In front of everything, also the saved pictures. On a server: only with a login. On your own computer: the app only
   * for this computer; other devices on the Wi-Fi get just the phone pages.
   */
  gate = (req: Request, res: Response, next: NextFunction) => {
    if (isOpenPath(req.method, req.path)) return next();
    if (isHosted()) {
      if (this.signedIn(req)) { res.setHeader('Cache-Control', 'private'); return next(); }
      return void res.status(401).json({ statusCode: 401, message: 'Please sign in.' });
    }
    if (isThisComputer(req.socket.remoteAddress)) return next();
    return void res.status(403).json({ statusCode: 403, message: 'The app can only be used on the computer it runs on.' });
  };
}
