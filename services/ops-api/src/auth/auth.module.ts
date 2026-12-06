import { Controller, Module } from '@nestjs/common';
import type { Request, Response } from 'express';
import { DatabaseService } from '../common/database.service.ts';
import { HttpApiError, logWarn } from '../common/errors-and-logger.ts';
import { defineInjectable, defineRoute, parseCookies } from '../common/nest-helpers.ts';
import { OidcService } from './oidc.service.ts';
import { SESSION_COOKIE_NAME, SessionService } from './session.service.ts';

const CONSOLE_ORIGIN = (
  process.env.OPS_CONSOLE_ORIGIN || 'http://127.0.0.1:3410'
).replace(/\/+$/, '');

function sanitizeNext(raw: string | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/';
  if (raw.startsWith('/login')) return '/';
  return raw;
}

export class AuthController {
  private readonly oidc: OidcService;
  private readonly sessions: SessionService;

  constructor(oidc: OidcService, sessions: SessionService) {
    this.oidc = oidc;
    this.sessions = sessions;
  }

  async oidcStart(req: Request, res: Response) {
    const nextPath = sanitizeNext(
      typeof req.query.next === 'string' ? req.query.next : undefined,
    );
    const loginHint =
      typeof req.query.login_hint === 'string' ? req.query.login_hint : undefined;
    const forcePrompt = req.query.prompt === 'login';
    const pkce = this.oidc.createPkceFlow(nextPath);
    await this.oidc.saveTransaction(pkce);
    res.redirect(302, this.oidc.buildAuthorizationUrl(pkce, loginHint, forcePrompt));
  }

  async oidcCallback(req: Request, res: Response) {
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const flow = state ? await this.oidc.consumeTransaction(state) : null;

    if (!flow || !code) {
      logWarn('oidc.callback.invalid_state', { path: req.path });
      res.redirect(302, `${CONSOLE_ORIGIN}/login?reason=invalid`);
      return;
    }

    try {
      const claims = await this.oidc.exchangeCodeAndVerify(
        code,
        flow.nonce,
        flow.codeVerifier,
      );
      const { rawToken, expiresAt } = await this.sessions.createSession(
        claims.iss,
        claims.sub,
      );
      const maxAge = Math.max(
        1,
        Math.floor((expiresAt.getTime() - Date.now()) / 1000),
      );
      res.setHeader(
        'Set-Cookie',
        `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`,
      );
      res.redirect(302, `${CONSOLE_ORIGIN}${flow.nextPath}`);
    } catch (err) {
      logWarn('oidc.callback.rejected', {
        path: req.path,
        message: err instanceof Error ? err.message : String(err),
      });
      res.redirect(302, `${CONSOLE_ORIGIN}/login?reason=denied`);
    }
  }

  async backchannelLogout(req: Request) {
    const body = req.body as { logout_token?: string } | string | undefined;
    const logoutToken =
      typeof body === 'string'
        ? new URLSearchParams(body).get('logout_token') ?? ''
        : body?.logout_token ?? '';
    if (!logoutToken) {
      throw new HttpApiError(400, 'INVALID_INPUT', 'Missing logout_token.');
    }
    try {
      const claims = await this.oidc.verifyBackchannelLogoutToken(logoutToken);
      await this.sessions.revokeAllForSubject(
        claims.iss,
        claims.sub,
        'IDP_BACKCHANNEL_LOGOUT',
      );
      return { revoked: true };
    } catch {
      throw new HttpApiError(400, 'INVALID_LOGOUT_TOKEN', 'Invalid logout_token.');
    }
  }

  async getSession(req: Request, res: Response) {
    const cookies = parseCookies(req.headers.cookie);
    const verified = await this.sessions.verifyToken(cookies[SESSION_COOKIE_NAME]);
    if (!verified.ok) {
      res.status(401);
      return {
        authenticated: false,
        code: 'UNAUTHENTICATED',
        reason: verified.reason,
      };
    }
    const c = verified.context;
    return {
      authenticated: true,
      expiresAt: c.expiresAt,
      operator: {
        subjectId: c.subject,
        displayName: c.displayName,
        email: c.email,
        initials: c.initials,
        roleLabel: c.roles.join(', '),
        roles: c.roles,
        permissions: c.permissions,
        tenantScope:
          c.authorizedTenants.length > 0
            ? `${c.authorizedTenants.length} assigned`
            : 'NONE',
      },
    };
  }

  async logout(req: Request, res: Response) {
    const cookies = parseCookies(req.headers.cookie);
    await this.sessions.revokeToken(cookies[SESSION_COOKIE_NAME]);
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    );
    const idpLogoutUrl = this.oidc.buildEndSessionUrl(
      `${CONSOLE_ORIGIN}/login?reason=logged_out`,
    );
    return { signedOut: true, idpLogoutUrl };
  }
}

Controller('api/v1/auth')(AuthController);
defineInjectable(AuthController, [OidcService, SessionService]);
defineRoute(AuthController.prototype, 'oidcStart', 'GET', 'oidc/start');
defineRoute(AuthController.prototype, 'oidcCallback', 'GET', 'oidc/callback');
defineRoute(AuthController.prototype, 'backchannelLogout', 'POST', 'backchannel-logout', 200);
defineRoute(AuthController.prototype, 'getSession', 'GET', 'session');
defineRoute(AuthController.prototype, 'logout', 'POST', 'logout', 200);

export class AuthModule {}
Module({
  controllers: [AuthController],
  providers: [DatabaseService, OidcService, SessionService],
  exports: [DatabaseService, OidcService, SessionService],
})(AuthModule);
