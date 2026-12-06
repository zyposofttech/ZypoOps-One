/**
 * OIDC Authorization Code + PKCE S256 & Backchannel Logout JWT verifier
 * for isolated local Keycloak.
 *
 * Security rules:
 * - Verifies ID token and Backchannel Logout JWT RS256/ES256 signatures against IdP JWKS.
 * - Verifies iss, aud, exp, and nonce / backchannel-logout event claims.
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

export interface VerifiedLogoutClaims {
  readonly iss: string;
  readonly sub: string;
  readonly sid?: string;
  readonly aud: string | string[];
  readonly events?: Record<string, unknown>;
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
  forcePrompt = false,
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
  if (forcePrompt) {
    params.set('prompt', 'login');
  }
  return `${cfg.issuer}/protocol/openid-connect/auth?${params.toString()}`;
}

export function buildEndSessionUrl(
  cfg: OidcConfig,
  postLogoutRedirectUri: string,
): string {
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    post_logout_redirect_uri: postLogoutRedirectUri,
  });
  return `${cfg.issuer}/protocol/openid-connect/logout?${params.toString()}`;
}


type CachedJwks = {
  expiresAt: number;
  keys: Array<JsonWebKey & { kid?: string; use?: string }>;
};
const jwksCache = new Map<string, CachedJwks>();
const JWKS_TTL_MS = 10 * 60 * 1000;
const OIDC_HTTP_TIMEOUT_MS = 5_000;

async function fetchJwksKeys(
  issuer: string,
): Promise<Array<JsonWebKey & { kid?: string; use?: string }>> {
  const res = await fetch(`${issuer}/protocol/openid-connect/certs`, {
    signal: AbortSignal.timeout(OIDC_HTTP_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error('OIDC_JWKS_UNAVAILABLE');
  }
  const body = (await res.json()) as {
    keys?: Array<JsonWebKey & { kid?: string; use?: string }>;
  };
  const keys = body.keys ?? [];
  jwksCache.set(issuer, { keys, expiresAt: Date.now() + JWKS_TTL_MS });
  return keys;
}

async function resolveSigningJwk(
  cfg: OidcConfig,
  kid?: string,
): Promise<(JsonWebKey & { kid?: string; use?: string }) | undefined> {
  const match = (keys: Array<JsonWebKey & { kid?: string; use?: string }>) =>
    keys.find((k) => (!kid || k.kid === kid) && (!k.use || k.use === 'sig'));

  const cached = jwksCache.get(cfg.issuer);
  if (cached && cached.expiresAt > Date.now()) {
    const hit = match(cached.keys);
    if (hit) return hit;
  }
  const fresh = await fetchJwksKeys(cfg.issuer);
  return match(fresh);
}

function decodeBase64UrlJson<T>(segment: string): T {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as T;
}

async function verifyJwtWithJwks<T>(cfg: OidcConfig, jwt: string): Promise<T> {
  const parts = jwt.split('.');
  if (parts.length !== 3) {
    throw new Error('OIDC_TOKEN_MALFORMED');
  }
  const [headerSeg, payloadSeg, sigSeg] = parts;
  const header = decodeBase64UrlJson<{ kid?: string; alg?: string }>(headerSeg);
  const claims = decodeBase64UrlJson<T>(payloadSeg);

  const jwk = await resolveSigningJwk(cfg, header.kid);
  if (!jwk) {
    throw new Error('OIDC_SIGNING_KEY_NOT_FOUND');
  }

  const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
  const signingInput = Buffer.from(`${headerSeg}.${payloadSeg}`, 'utf8');
  const signature = Buffer.from(sigSeg, 'base64url');
  const alg = header.alg === 'ES256' ? 'SHA256' : 'RSA-SHA256';

  const verifier = createVerify(alg);
  verifier.update(signingInput);
  if (!verifier.verify(publicKey, signature)) {
    throw new Error('OIDC_SIGNATURE_INVALID');
  }
  return claims;
}

export async function exchangeCodeAndVerify(
  cfg: OidcConfig,
  code: string,
  expectedNonce: string,
  codeVerifier: string,
): Promise<VerifiedIdClaims> {
  const tokenRes = await fetch(`${cfg.issuer}/protocol/openid-connect/token`, {
    signal: AbortSignal.timeout(OIDC_HTTP_TIMEOUT_MS),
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

  const claims = await verifyJwtWithJwks<VerifiedIdClaims>(
    cfg,
    tokenBody.id_token,
  );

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

  return claims;
}

export async function verifyBackchannelLogoutToken(
  cfg: OidcConfig,
  logoutToken: string,
): Promise<VerifiedLogoutClaims> {
  const claims = await verifyJwtWithJwks<VerifiedLogoutClaims>(
    cfg,
    logoutToken,
  );
  if (claims.iss !== cfg.issuer) {
    throw new Error('LOGOUT_ISSUER_MISMATCH');
  }
  const audList = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audList.includes(cfg.clientId)) {
    throw new Error('LOGOUT_AUDIENCE_MISMATCH');
  }
  if (
    !claims.events ||
    !Object.prototype.hasOwnProperty.call(
      claims.events,
      'http://schemas.openid.net/event/backchannel-logout',
    )
  ) {
    throw new Error('LOGOUT_EVENT_MISSING');
  }
  if (!claims.sub) {
    throw new Error('LOGOUT_SUBJECT_MISSING');
  }
  return claims;
}
