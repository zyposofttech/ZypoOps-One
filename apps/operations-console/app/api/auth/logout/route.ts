/**
 * Server-side BFF logout endpoint (/api/auth/logout).
 * Clears the HttpOnly session cookie and forwards revocation upstream when configured.
 */

import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE_NAME = 'zypoops_session';

export async function POST(request: NextRequest) {
  const apiBaseUrl = process.env.NEXT_PUBLIC_ZYPOOPS_API_BASE_URL?.trim();
  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  if (apiBaseUrl && sessionCookie) {
    await fetch(`${apiBaseUrl}/api/v1/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${sessionCookie}`,
      },
    }).catch(() => undefined);
  }

  const response = NextResponse.json({ signedOut: true }, { status: 200 });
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
