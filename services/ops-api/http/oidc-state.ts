/**
 * Durable PostgreSQL-backed OIDC PKCE transaction store (replaces in-memory Map).
 * Survives server restarts and supports multi-instance horizontal scaling.
 */

import type { PrismaClient } from '@prisma/client';
import type { PkceState } from './oidc.ts';

const TX_TTL_MS = 5 * 60 * 1000;

export async function saveOidcTransaction(
  prisma: PrismaClient,
  pkce: PkceState,
): Promise<void> {
  const expiresAt = new Date(Date.now() + TX_TTL_MS);
  await prisma.$executeRaw`
    DELETE FROM zop.oidc_auth_transaction WHERE expires_at < now()
  `;
  await prisma.$executeRaw`
    INSERT INTO zop.oidc_auth_transaction (state, nonce, code_verifier, next_path, expires_at)
    VALUES (${pkce.state}, ${pkce.nonce}, ${pkce.codeVerifier}, ${pkce.nextPath}, ${expiresAt})
  `;
}

export async function consumeOidcTransaction(
  prisma: PrismaClient,
  state: string,
): Promise<{ nonce: string; codeVerifier: string; nextPath: string } | null> {
  if (!state) return null;
  const rows = await prisma.$queryRaw<
    Array<{ nonce: string; code_verifier: string; next_path: string; expires_at: Date }>
  >`
    DELETE FROM zop.oidc_auth_transaction
    WHERE state = ${state}
    RETURNING nonce, code_verifier, next_path, expires_at
  `;
  const row = rows[0];
  if (!row || row.expires_at.getTime() < Date.now()) {
    return null;
  }
  return {
    nonce: row.nonce,
    codeVerifier: row.code_verifier,
    nextPath: row.next_path,
  };
}
