/**
 * OIDC Authorization Code + PKCE S256 client for isolated local Keycloak.
 *
 * Security rules:
 * - Verifies ID token RS256/ES256 signature against IdP JWKS endpoint.
 * - Verifies iss, aud, exp, and nonce claims.
 * - Never exposes IdP tokens to browser storage.
 */

import {
  createHash,
  createPublicKey,
  createVerify,
  randomBytes,
  type JsonWebKey,
} from 'node:crypto';

export interface OidcConfig {
  readonly issuer: string;
  readonly clientId: string;
  readonly redirectUri: string;
}

export interface PkceState {
  readonly state: string;
  readonly nonce: string;
  readonly codeVerifier: string;
  readonly codeChallenge: string;
  readonly nextPath: string;
}

export interface VerifiedIdClaims {
  readonly iss: string;
  readonly sub: string;
  readonly email?: string;
  readonly name?: string;
  readonly nonce?: string;
  readonly exp: number;
  readonly aud: string | string[];
}

export function createPkceFlow(nextPath: string): PkceState {
  const state = randomBytes(24).toString('base64url');
  const nonce = randomBytes(24).toString('base64url');
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');
  return { state, nonce, codeVerifier, codeChallenge, nextPath };
}

export function buildAuthorizationUrl(
  cfg: OidcConfig,
  pkce: PkceState,
  loginHint?: string,
): string {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    scope: 'openid profile email',
    state: pkce.state,
    nonce: pkce.nonce,
    code_challenge: pkce.codeChallenge,
    code_challenge_method: 'S256',
  });
  if (loginHint?.trim()) {
    params.set('login_hint', loginHint.trim());
  }
  return `${cfg.issuer}/protocol/openid-connect/auth?${params.toString()}`;
}

function decodeBase64UrlJson<T>(segment: string): T {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as T;
}

export async function exchangeCodeAndVerify(
  cfg: OidcConfig,
  code: string,
  expectedNonce: string,
  codeVerifier: string,
): Promise<VerifiedIdClaims> {
  const tokenRes = await fetch(`${cfg.issuer}/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: cfg.clientId,
      redirect_uri: cfg.redirectUri,
      code,
      code_verifier: codeVerifier,
    }),
  });

  if (!tokenRes.ok) {
    throw new Error(`OIDC_TOKEN_EXCHANGE_FAILED_${tokenRes.status}`);
  }

  const tokenBody = (await tokenRes.json()) as { id_token?: string };
  if (!tokenBody.id_token) {
    throw new Error('OIDC_ID_TOKEN_MISSING');
  }

  const parts = tokenBody.id_token.split('.');
  if (parts.length !== 3) {
    throw new Error('OIDC_ID_TOKEN_MALFORMED');
  }
  const [headerSeg, payloadSeg, sigSeg] = parts;
  const header = decodeBase64UrlJson<{ kid?: string; alg?: string }>(headerSeg);
  const claims = decodeBase64UrlJson<VerifiedIdClaims>(payloadSeg);

  if (claims.iss !== cfg.issuer) {
    throw new Error('OIDC_ISSUER_MISMATCH');
  }
  const audList = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audList.includes(cfg.clientId)) {
    throw new Error('OIDC_AUDIENCE_MISMATCH');
  }
  if (!claims.exp || claims.exp * 1000 <= Date.now()) {
    throw new Error('OIDC_TOKEN_EXPIRED');
  }
  if (claims.nonce !== expectedNonce) {
    throw new Error('OIDC_NONCE_MISMATCH');
  }

  // Verify signature using IdP JWKS
  const jwksRes = await fetch(`${cfg.issuer}/protocol/openid-connect/certs`);
  if (!jwksRes.ok) {
    throw new Error('OIDC_JWKS_UNAVAILABLE');
  }
  const jwks = (await jwksRes.json()) as {
    keys?: Array<JsonWebKey & { kid?: string; use?: string }>;
  };
  const jwk = jwks.keys?.find(
    (k) => (!header.kid || k.kid === header.kid) && (!k.use || k.use === 'sig'),
  );
  if (!jwk) {
    throw new Error('OIDC_SIGNING_KEY_NOT_FOUND');
  }

  const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
  const signingInput = Buffer.from(`${headerSeg}.${payloadSeg}`, 'utf8');
  const signature = Buffer.from(sigSeg, 'base64url');
  const alg = header.alg === 'ES256' ? 'SHA256' : 'RSA-SHA256';

  const verifier = createVerify(alg);
  verifier.update(signingInput);
  const valid = verifier.verify(publicKey, signature);
  if (!valid) {
    throw new Error('OIDC_SIGNATURE_INVALID');
  }

  return claims;
}
