/**
 * Server-side BFF session introspection endpoint (/api/auth/session).
 *
 * Security rules:
 * - Never trusts browser-supplied roles or tenant claims.
 * - Fails closed when no verified session cookie or authorised IAM gateway exists.
 * - Never promotes SyntheticContext into production authentication.
 */

import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE_NAME = 'zypoops_session';

export async function GET(request: NextRequest) {
  const iamConfigured =
    process.env.NEXT_PUBLIC_ZYPOOPS_IAM_CONFIGURED === 'true';
  const apiBaseUrl = process.env.NEXT_PUBLIC_ZYPOOPS_API_BASE_URL?.trim();

  if (!iamConfigured || !apiBaseUrl) {
    return NextResponse.json(
      {
        authenticated: false,
        code: 'IAM_NOT_CONFIGURED',
        message:
          'Operator IAM and authorised BFF session introspection await OD05 / Q05 approval.',
      },
      { status: 503 },
    );
  }

  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!sessionCookie) {
    return NextResponse.json(
      {
        authenticated: false,
        code: 'UNAUTHENTICATED',
        reason: 'missing',
      },
      { status: 401 },
    );
  }

  try {
    const upstream = await fetch(`${apiBaseUrl}/api/v1/auth/session`, {
      headers: {
        Accept: 'application/json',
        Cookie: `${SESSION_COOKIE_NAME}=${sessionCookie}`,
      },
      cache: 'no-store',
    });

    if (upstream.status === 401) {
      const body = (await upstream.json().catch(() => ({}))) as {
        reason?: string;
      };
      return NextResponse.json(
        {
          authenticated: false,
          code: 'UNAUTHENTICATED',
          reason: body.reason ?? 'invalid',
        },
        { status: 401 },
      );
    }

    if (!upstream.ok) {
      return NextResponse.json(
        {
          authenticated: false,
          code: 'SERVICE_UNAVAILABLE',
          message: 'Upstream session introspection service is unavailable.',
        },
        { status: 503 },
      );
    }

    const payload = await upstream.json();
    return NextResponse.json(payload, { status: 200 });
  } catch {
    return NextResponse.json(
      {
        authenticated: false,
        code: 'SERVICE_UNAVAILABLE',
        message: 'Unable to reach the upstream authentication service.',
      },
      { status: 503 },
    );
  }
}
