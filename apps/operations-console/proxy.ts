/**
 * Server-side login-first route guard for ZypoOps One Operations Console.
 *
 * Behaviour:
 * - In normal application mode (default), any request to operational routes
 *   without an HttpOnly session cookie ('zypoops_session') receives a server-side
 *   redirect to /login — preventing any unauthenticated dashboard flash.
 * - Preserves validated post-login return paths (?next=...) and prevents redirect loops.
 * - Isolated test-fixture mode (NEXT_PUBLIC_ZYPOOPS_DATA_SOURCE=dev-fixture) is
 *   strictly opt-in and never enabled by default.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { sanitizeReturnPath } from './auth/return-path';

const SESSION_COOKIE_NAME = 'zypoops_session';

const PUBLIC_PATHS = ['/login', '/access-denied', '/session-expired'];

function isPublicPath(pathname: string): boolean {
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api/auth') ||
    pathname === '/favicon.ico' ||
    pathname === '/icon.svg'
  ) {
    return true;
  }
  return PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(p + '/'),
  );
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  // Only allow unauthenticated bypass when explicitly opted into isolated UI test fixtures.
  if (process.env.NEXT_PUBLIC_ZYPOOPS_DATA_SOURCE?.trim() === 'dev-fixture') {
    return NextResponse.next();
  }

  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!sessionCookie) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.search = '';
    const candidate = sanitizeReturnPath(pathname + search);
    if (candidate !== '/') {
      loginUrl.searchParams.set('next', candidate);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon\\.ico|icon\\.svg).*)'],
};
