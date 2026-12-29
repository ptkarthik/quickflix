import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { Tries, hostingProblems, isHosted, isOpenPath, publicApi, readCookie, samePassword } from './hosted';

const T = 'abcdefghijklmnopqrstuvwx';
const good = { PUBLIC_URL: 'https://cine.example.com/', ADMIN_PASSWORD: 'a long test password', JWT_SECRET: 'x'.repeat(40) };

describe('hosting: what is open', () => {
  it('only signing in, the health check and the phone pages behind their secret link', () => {
    for (const [m, p] of [['GET', '/health'], ['GET', '/auth/me'], ['POST', '/auth/login'], ['GET', `/handoff/${T}`], ['GET', `/handoff/${T}/f/01.jpg`], ['GET', `/phone-inbox/${T}/camera`], ['POST', `/phone-inbox/${T}/upload`], ['POST', `/phone-inbox/${T}/live`]])
      expect([m, p, isOpenPath(m, p)]).toEqual([m, p, true]);
    for (const [m, p] of [['GET', '/'], ['GET', '/ready'], ['POST', '/handoff'], ['DELETE', `/handoff/${T}`], ['GET', '/phone-inbox'], ['POST', '/phone-inbox/live'], ['GET', '/phone-inbox/file/v-1.mp4'], ['POST', `/phone-inbox/${T}`], ['GET', '/uploads/x.png'], ['GET', '/backup/all.zip'],
      ['GET', `/handoff/${T}/../../backup`], ['GET', `/handoff/${T}/%2e%2e%2fbackup`], ['GET', `//handoff/${T}`], ['PUT', '/auth/login'], ['GET', '/healthz']])
      expect([m, p, isOpenPath(m, p)]).toEqual([m, p, false]);
  });
  it('refuses to start online without a real password, secret and https address', () => {
    expect(hostingProblems({})).toEqual([]);
    expect(isHosted({})).toBe(false);
    expect(hostingProblems(good)).toEqual([]);
    expect(publicApi(good)).toBe('https://cine.example.com/backend');
    expect(hostingProblems({ NODE_ENV: 'production' })).toHaveLength(3);
    expect(hostingProblems({ ...good, ADMIN_PASSWORD: 'admin123' })).toHaveLength(1);
    expect(hostingProblems({ ...good, PUBLIC_URL: 'http://cine.example.com' })).toHaveLength(1);
  });
  it('compares passwords and reads the cookie', () => {
    expect(samePassword('abc', 'abc')).toBe(true);
    for (const x of ['abd', '', undefined, ['abc'], { length: 3 }]) expect(samePassword(x, 'abc')).toBe(false);
    expect(samePassword('', '')).toBe(false);
    expect(readCookie('a=1; cineai=x.y=; b=2')).toBe('x.y=');
    expect(readCookie('xcineai=1')).toBeNull();
  });
  it('pauses after 8 wrong passwords, for that address only', () => {
    const t = new Tries();
    for (let i = 0; i < 8; i++) { expect(t.blocked('a', i)).toBe(false); t.wrong('a', i); }
    expect(t.blocked('a', 100)).toBe(true);
    expect(t.blocked('b', 100)).toBe(false);
    expect(t.blocked('a', 16 * 60000)).toBe(false);
  });
});

describe('hosting: the login', () => {
  const before = { ...process.env };
  afterEach(() => { process.env = { ...before }; });
  const run = (a: AuthService, req: object) => {
    const out: { next: boolean; code?: number } = { next: false };
    const res = { setHeader() { /* not looked at */ }, status(c: number) { out.code = c; return { json() { /* not looked at */ } }; } };
    a.gate({ method: 'GET', path: '/ready', headers: {}, socket: { remoteAddress: '172.18.0.2' }, ...req } as never, res as never, () => { out.next = true; });
    return out;
  };
  const signIn = (a: AuthService, password: string) => {
    let c = '';
    a.login({ ip: '1.2.3.4' } as never, { cookie: (_n: string, v: string) => { c = v; } } as never, password);
    return { headers: { cookie: `cineai=${c}` } };
  };

  it('on a server: nothing without a login; a new password ends old logins', () => {
    Object.assign(process.env, good);
    const a = new AuthService(new JwtService({}));
    expect(run(a, {})).toEqual({ next: false, code: 401 });
    expect(run(a, { socket: { remoteAddress: '127.0.0.1' } }).code).toBe(401);
    expect(() => signIn(a, 'wrong')).toThrow('isn’t right');
    const me = signIn(a, good.ADMIN_PASSWORD);
    expect(run(a, me).next).toBe(true);
    const forged = new JwtService({}).sign({ role: 'owner' }, { secret: 'secretKey123' });
    expect(run(a, { headers: { cookie: `cineai=${forged}` } }).code).toBe(401);
    process.env.ADMIN_PASSWORD = 'another long password';
    expect(run(a, me).code).toBe(401);
  });
  it('at home: no login on this computer, only the phone pages for other devices', () => {
    delete process.env.PUBLIC_URL;
    const a = new AuthService(new JwtService({}));
    expect(run(a, { socket: { remoteAddress: '::1' } }).next).toBe(true);
    expect(run(a, { socket: { remoteAddress: '192.168.1.9' } }).code).toBe(403);
    expect(run(a, { path: `/handoff/${T}/`, socket: { remoteAddress: '192.168.1.9' } }).next).toBe(true);
  });
});
