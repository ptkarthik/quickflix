import { NextResponse, type NextRequest } from 'next/server';

/**
 * On a server every page (and the picture fetcher) needs the login; the backend says who is signed in. While you work
 * on your own computer (`next dev`) there is no login. If the backend can't be asked, nothing is shown.
 */
export async function proxy(req: NextRequest) {
  if (process.env.NODE_ENV !== 'production') return NextResponse.next();
  let ok = false;
  try {
    const r = await fetch(`${process.env.BACKEND_URL || 'http://localhost:3000'}/auth/me`, { headers: { cookie: req.headers.get('cookie') || '' }, cache: 'no-store', signal: AbortSignal.timeout(8000) });
    ok = r.ok && ((await r.json()) as { in?: boolean }).in === true;
  } catch { /* stays closed */ }
  if (ok) return NextResponse.next();
  if (req.nextUrl.pathname.startsWith('/api/')) return new NextResponse('Please sign in.', { status: 401 });
  const to = req.nextUrl.clone();
  to.pathname = '/login';
  to.search = `?to=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`;
  return NextResponse.redirect(to);
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon\\.ico$|login$).*)'] };
