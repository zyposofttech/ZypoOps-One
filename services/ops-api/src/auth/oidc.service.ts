/**
 * NestJS OIDC PKCE S256 + JWKS Cache + PostgreSQL Transaction State Service.
 *
 * - 10-minute TTL JWKS cache with kid-miss refresh and 5s fetch timeout (ZOP-F-013).
 * - Durable PostgreSQL `zop.oidc_auth_transaction` state store (ZOP-F-007).
 * - Verifies RS256/ES256 signatures, iss, aud, exp, and nonce / backchannel-logout events.
 */

import {
  createHash,
  createPublicKey,
  createVerify,
  randomBytes,
  type JsonWebKey,
} from 'node:crypto';
import { DatabaseService } from '../common/database.service.ts';
import { defineInjectable } from '../common/nest-helpers.ts';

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

const JWKS_TTL_MS = 10 * 60 * 1000;
const OIDC_HTTP_TIMEOUT_MS = 5_000;
const TX_TTL_MS = 5 * 60 * 1000;

type CachedJwks = {
  expiresAt: number;
  keys: Array<JsonWebKey & { kid?: string; use?: string }>;
};

export class OidcService {
  readonly config: OidcConfig;
  private readonly jwksCache = new Map<string, CachedJwks>();
  private readonly db: DatabaseService;

  constructor(db: DatabaseService) {
    this.db = db;
    const port = Number(process.env.OPS_HTTP_PORT || 4100);
    this.config = {
      issuer: (
        process.env.OIDC_ISSUER || 'http://127.0.0.1:8080/realms/zypoops-dev'
      ).replace(/\/+$/, ''),
      clientId: process.env.OIDC_CLIENT_ID || 'zypoops-console-dev',
      redirectUri:
        process.env.OIDC_REDIRECT_URI ||
        `http://127.0.0.1:${port}/api/v1/auth/oidc/callback`,
    };
  }

  createPkceFlow(nextPath: string): PkceState {
    const state = randomBytes(24).toString('base64url');
    const nonce = randomBytes(24).toString('base64url');
    const codeVerifier = randomBytes(32).toString('base64url');
    const codeChallenge = createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');
    return { state, nonce, codeVerifier, codeChallenge, nextPath };
  }

  buildAuthorizationUrl(
    pkce: PkceState,
    loginHint?: string,
    forcePrompt = false,
  ): string {
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      scope: 'openid profile email',
      state: pkce.state,
      nonce: pkce.nonce,
      code_challenge: pkce.codeChallenge,
      code_challenge_method: 'S256',
    });
    if (loginHint?.trim()) params.set('login_hint', loginHint.trim());
    if (forcePrompt) params.set('prompt', 'login');
    return `${this.config.issuer}/protocol/openid-connect/auth?${params.toString()}`;
  }

  buildEndSessionUrl(postLogoutRedirectUri: string): string {
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      post_logout_redirect_uri: postLogoutRedirectUri,
    });
    return `${this.config.issuer}/protocol/openid-connect/logout?${params.toString()}`;
  }

  async saveTransaction(pkce: PkceState): Promise<void> {
    const expiresAt = new Date(Date.now() + TX_TTL_MS);
    await this.db.runAsRuntime(async (tx) => {
      await tx.$executeRaw`
        DELETE FROM zop.oidc_auth_transaction WHERE expires_at < now()
      `;
      await tx.$executeRaw`
        INSERT INTO zop.oidc_auth_transaction (state, nonce, code_verifier, next_path, expires_at)
        VALUES (${pkce.state}, ${pkce.nonce}, ${pkce.codeVerifier}, ${pkce.nextPath}, ${expiresAt})
      `;
    });
  }

  async consumeTransaction(
    state: string,
  ): Promise<{ nonce: string; codeVerifier: string; nextPath: string } | null> {
    if (!state) return null;
    return this.db.runAsRuntime(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{ nonce: string; code_verifier: string; next_path: string; expires_at: Date }>
      >`
        DELETE FROM zop.oidc_auth_transaction
        WHERE state = ${state}
        RETURNING nonce, code_verifier, next_path, expires_at
      `;
      const row = rows[0];
      if (!row || row.expires_at.getTime() < Date.now()) return null;
      return {
        nonce: row.nonce,
        codeVerifier: row.code_verifier,
        nextPath: row.next_path,
      };
    });
  }

  private async fetchJwksKeys(): Promise<
    Array<JsonWebKey & { kid?: string; use?: string }>
  > {
    const res = await fetch(
      `${this.config.issuer}/protocol/openid-connect/certs`,
      { signal: AbortSignal.timeout(OIDC_HTTP_TIMEOUT_MS) },
    );
    if (!res.ok) throw new Error('OIDC_JWKS_UNAVAILABLE');
    const body = (await res.json()) as {
      keys?: Array<JsonWebKey & { kid?: string; use?: string }>;
    };
    const keys = body.keys ?? [];
    this.jwksCache.set(this.config.issuer, {
      keys,
      expiresAt: Date.now() + JWKS_TTL_MS,
    });
    return keys;
  }

  private async resolveSigningJwk(kid?: string) {
    const match = (keys: Array<JsonWebKey & { kid?: string; use?: string }>) =>
      keys.find((k) => (!kid || k.kid === kid) && (!k.use || k.use === 'sig'));
    const cached = this.jwksCache.get(this.config.issuer);
    if (cached && cached.expiresAt > Date.now()) {
      const hit = match(cached.keys);
      if (hit) return hit;
    }
    return match(await this.fetchJwksKeys());
  }

  private async verifyJwt<T>(jwt: string): Promise<T> {
    const parts = jwt.split('.');
    if (parts.length !== 3) throw new Error('OIDC_TOKEN_MALFORMED');
    const [headerSeg, payloadSeg, sigSeg] = parts;
    const header = JSON.parse(
      Buffer.from(headerSeg, 'base64url').toString('utf8'),
    ) as { kid?: string; alg?: string };
    const claims = JSON.parse(
      Buffer.from(payloadSeg, 'base64url').toString('utf8'),
    ) as T;

    const jwk = await this.resolveSigningJwk(header.kid);
    if (!jwk) throw new Error('OIDC_SIGNING_KEY_NOT_FOUND');

    const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
    const alg = header.alg === 'ES256' ? 'SHA256' : 'RSA-SHA256';
    const verifier = createVerify(alg);
    verifier.update(Buffer.from(`${headerSeg}.${payloadSeg}`, 'utf8'));
    if (!verifier.verify(publicKey, Buffer.from(sigSeg, 'base64url'))) {
      throw new Error('OIDC_SIGNATURE_INVALID');
    }
    return claims;
  }

  async exchangeCodeAndVerify(
    code: string,
    expectedNonce: string,
    codeVerifier: string,
  ): Promise<VerifiedIdClaims> {
    const tokenRes = await fetch(
      `${this.config.issuer}/protocol/openid-connect/token`,
      {
        signal: AbortSignal.timeout(OIDC_HTTP_TIMEOUT_MS),
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: this.config.clientId,
          redirect_uri: this.config.redirectUri,
          code,
          code_verifier: codeVerifier,
        }),
      },
    );
    if (!tokenRes.ok) {
      throw new Error(`OIDC_TOKEN_EXCHANGE_FAILED_${tokenRes.status}`);
    }
    const tokenBody = (await tokenRes.json()) as { id_token?: string };
    if (!tokenBody.id_token) throw new Error('OIDC_ID_TOKEN_MISSING');

    const claims = await this.verifyJwt<VerifiedIdClaims>(tokenBody.id_token);
    if (claims.iss !== this.config.issuer) throw new Error('OIDC_ISSUER_MISMATCH');
    const audList = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!audList.includes(this.config.clientId)) {
      throw new Error('OIDC_AUDIENCE_MISMATCH');
    }
    if (!claims.exp || claims.exp * 1000 <= Date.now()) {
      throw new Error('OIDC_TOKEN_EXPIRED');
    }
    if (claims.nonce !== expectedNonce) throw new Error('OIDC_NONCE_MISMATCH');
    return claims;
  }

  async verifyBackchannelLogoutToken(
    logoutToken: string,
  ): Promise<VerifiedLogoutClaims> {
    const claims = await this.verifyJwt<VerifiedLogoutClaims>(logoutToken);
    if (claims.iss !== this.config.issuer) throw new Error('LOGOUT_ISSUER_MISMATCH');
    const audList = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!audList.includes(this.config.clientId)) {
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
    if (!claims.sub) throw new Error('LOGOUT_SUBJECT_MISSING');
    return claims;
  }
}

defineInjectable(OidcService, [DatabaseService]);
