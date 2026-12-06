/**
 * Server-side BFF logout endpoint (/api/auth/logout).
 * Clears the HttpOnly session cookie, revokes the PostgreSQL session upstream,
 * and returns the IdP end-session URL so explicit logout also terminates the
 * Keycloak SSO session without automatic silent re-authentication.
 */

import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE_NAME = 'zypoops_session';

export async function POST(request: NextRequest) {
  const apiBaseUrl = process.env.NEXT_PUBLIC_ZYPOOPS_API_BASE_URL?.trim();
  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  let idpLogoutUrl: string | undefined;

  if (apiBaseUrl && sessionCookie) {
    const upstream = await fetch(`${apiBaseUrl}/api/v1/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${sessionCookie}`,
      },
    }).catch(() => null);

    if (upstream?.ok) {
      const body = (await upstream.json().catch(() => null)) as {
        idpLogoutUrl?: string;
      } | null;
      idpLogoutUrl = body?.idpLogoutUrl;
    }
  }

  const response = NextResponse.json(
    { signedOut: true, idpLogoutUrl },
    { status: 200 },
  );
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
}
