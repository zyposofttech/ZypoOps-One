/**
 * Restricted Local Development HTTP/BFF Server for ZypoOps One (Batch 2 + P2 Auth).
 *
 * Security & Governance Guards:
 * - Refuses to start in NODE_ENV=production.
 * - Requires ZOP_DEV_INTEGRATION_APPROVED=true (local dev opt-in).
 * - Binds strictly to 127.0.0.1.
 * - Handles OIDC PKCE S256 login, Backchannel Logout JWT revocation, and
 *   Keycloak end-session logout.
 */

import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { logError, logInfo, logWarn } from './logger.ts';
import { consumeOidcTransaction, saveOidcTransaction } from './oidc-state.ts';
import { PrismaClient } from '@prisma/client';
import {
  buildAuthorizationUrl,
  buildEndSessionUrl,
  createPkceFlow,
  exchangeCodeAndVerify,
  verifyBackchannelLogoutToken,
  type OidcConfig,
} from './oidc.ts';
import {
  createOperatorSession,
  revokeAllSessionsForSubject,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
  verifyOperatorSession,
} from './session.ts';
import {
  handleCreateCustomerWithSite,
  handleFleetOverview,
  handleListCustomers,
  handleListOperators,
  HttpApiError,
} from './handlers.ts';
import {
  handleCreateSite,
  handleGetCustomerById,
  handleGetSiteById,
  handleListInstallations,
  handleListSites,
  handleRegisterInstallation,
  handleUpdateCustomer,
} from './site-install-handlers.ts';
import {
  handleAssignOperatorScope,
  handleCreateLicenceProposal,
  handleCreateOperator,
  handleCreateProduct,
  handleCreateProductEdition,
  handleCreateProductModule,
  handleGetInstallationById,
  handleGetLicenceById,
  handleGetMyProfile,
  handleGetOperatorById,
  handleGetProductById,
  handleListLicences,
  handleListProducts,
  handleListRealActivity,
  handleListRealAlerts,
  handleRealWorkspaceSearch,
  handleRevokeMyOtherSessions,
  handleRemoveOperatorAssignment,
  handleRetryOperatorInvite,
  handleRevokeOperatorSessions,
  handleUpdateLicenceProposalStatus,
  handleUpdateOperatorStatus,
  handleUpdateProduct,
} from './admin-catalogue-handlers.ts';

if (process.env.NODE_ENV === 'production') {
  console.error(
    'REFUSED: Local dev HTTP/BFF server cannot run in NODE_ENV=production without production OD05/Q05 approval.',
  );
  process.exit(1);
}

if (process.env.ZOP_DEV_INTEGRATION_APPROVED !== 'true') {
  console.error(
    'REFUSED: Set ZOP_DEV_INTEGRATION_APPROVED=true in .env.dev after confirming isolated local dev approval.',
  );
  process.exit(1);
}

const PORT = Number(process.env.OPS_HTTP_PORT || 4100);
const CONSOLE_ORIGIN = (
  process.env.OPS_CONSOLE_ORIGIN || 'http://127.0.0.1:3410'
).replace(/\/+$/, '');

const OIDC_CONFIG: OidcConfig = {
  issuer:
    process.env.OIDC_ISSUER || 'http://127.0.0.1:8080/realms/zypoops-dev',
  clientId: process.env.OIDC_CLIENT_ID || 'zypoops-console-dev',
  redirectUri:
    process.env.OIDC_REDIRECT_URI ||
    `http://127.0.0.1:${PORT}/api/v1/auth/oidc/callback`,
};

const prisma = new PrismaClient();
const STARTED_AT = Date.now();

function parseCookies(req: IncomingMessage): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const pair of header.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    result[pair.slice(0, idx).trim()] = decodeURIComponent(
      pair.slice(idx + 1).trim(),
    );
  }
  return result;
}

async function readTextBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 256 * 1024) {
      throw new HttpApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body too large.');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  const raw = (await readTextBody(req)).trim();
  if (!raw) return {} as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new HttpApiError(400, 'INVALID_INPUT', 'Malformed JSON body.');
  }
}

function setCors(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', CONSOLE_ORIGIN);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function redirect(res: ServerResponse, location: string): void {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.end();
}

function sanitizeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/';
  if (raw.startsWith('/login')) return '/';
  return raw;
}

const server = createServer(async (req, res) => {
  const startedAt = Date.now();
  const requestId =
    (typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id'].trim()) ||
    randomUUID();
  res.setHeader('x-request-id', requestId);
  setCors(res);

  const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
  const pathname = url.pathname;

  res.on('finish', () => {
    if (pathname === '/healthz') return;
    logInfo('http.request', {
      requestId,
      method: req.method ?? 'GET',
      path: pathname,
      status: res.statusCode,
      durationMs: Date.now() - startedAt,
    });
  });

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method === 'GET' && pathname === '/healthz') {
    sendJson(res, 200, {
      status: 'ok',
      service: 'zypoops-ops-api',
      uptimeSec: Math.floor((Date.now() - STARTED_AT) / 1000),
    });
    return;
  }

  if (req.method === 'GET' && pathname === '/readyz') {
    const checks: Record<string, { ok: boolean; error?: string }> = {
      postgres: { ok: false },
      keycloak: { ok: false },
    };
    try {
      await prisma.$queryRaw`SELECT 1`;
      checks.postgres = { ok: true };
    } catch (err) {
      checks.postgres = { ok: false, error: err instanceof Error ? err.message : 'DB unreachable' };
    }
    try {
      const kcRes = await fetch(
        `${OIDC_CONFIG.issuer.replace(/\/+$/, '')}/.well-known/openid-configuration`,
        { signal: AbortSignal.timeout(3000) },
      );
      checks.keycloak = kcRes.ok
        ? { ok: true }
        : { ok: false, error: `HTTP ${kcRes.status}` };
    } catch (err) {
      checks.keycloak = { ok: false, error: err instanceof Error ? err.message : 'IdP unreachable' };
    }
    const ready = checks.postgres.ok && checks.keycloak.ok;
    sendJson(res, ready ? 200 : 503, {
      status: ready ? 'ready' : 'degraded',
      checks,
    });
    return;
  }

  const cookies = parseCookies(req);

  try {
    if (req.method === 'GET' && pathname === '/api/v1/auth/oidc/start') {
      const nextPath = sanitizeNext(url.searchParams.get('next'));
      const loginHint = url.searchParams.get('login_hint') ?? undefined;
      const forcePrompt = url.searchParams.get('prompt') === 'login';
      const pkce = createPkceFlow(nextPath);
      await saveOidcTransaction(prisma, pkce);
      redirect(
        res,
        buildAuthorizationUrl(OIDC_CONFIG, pkce, loginHint, forcePrompt),
      );
      return;
    }

    if (req.method === 'GET' && pathname === '/api/v1/auth/oidc/callback') {
      const state = url.searchParams.get('state') ?? '';
      const code = url.searchParams.get('code') ?? '';
      const flow = state ? await consumeOidcTransaction(prisma, state) : null;

      if (!flow || !code) {
        logWarn('oidc.callback.invalid_state', { requestId, path: pathname });
        redirect(res, `${CONSOLE_ORIGIN}/login?reason=invalid`);
        return;
      }

      try {
        const claims = await exchangeCodeAndVerify(
          OIDC_CONFIG,
          code,
          flow.nonce,
          flow.codeVerifier,
        );
        const { rawToken, expiresAt } = await createOperatorSession(
          prisma,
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
        redirect(res, `${CONSOLE_ORIGIN}${flow.nextPath}`);
      } catch (err) {
        console.error(
          'OIDC callback rejected:',
          err instanceof Error ? err.message : err,
        );
        redirect(res, `${CONSOLE_ORIGIN}/login?reason=denied`);
      }
      return;
    }

    // OIDC Backchannel Logout (invoked by Keycloak on logout / password reset / admin session kill)
    if (
      req.method === 'POST' &&
      pathname === '/api/v1/auth/backchannel-logout'
    ) {
      const raw = await readTextBody(req);
      const params = new URLSearchParams(raw);
      const logoutToken = params.get('logout_token') ?? '';
      if (!logoutToken) {
        sendJson(res, 400, { code: 'INVALID_INPUT', message: 'Missing logout_token.' });
        return;
      }
      try {
        const claims = await verifyBackchannelLogoutToken(
          OIDC_CONFIG,
          logoutToken,
        );
        await revokeAllSessionsForSubject(
          prisma,
          claims.iss,
          claims.sub,
          'IDP_BACKCHANNEL_LOGOUT',
        );
        sendJson(res, 200, { revoked: true });
      } catch {
        sendJson(res, 400, { code: 'INVALID_LOGOUT_TOKEN', message: 'Invalid logout_token.' });
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/v1/auth/session') {
      const verified = await verifyOperatorSession(
        prisma,
        cookies[SESSION_COOKIE_NAME],
      );
      if (!verified.ok) {
        sendJson(res, 401, {
          authenticated: false,
          code: 'UNAUTHENTICATED',
          reason: verified.reason,
        });
        return;
      }
      const c = verified.context;
      sendJson(res, 200, {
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
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/v1/auth/logout') {
      await revokeSessionByToken(prisma, cookies[SESSION_COOKIE_NAME]);
      res.setHeader(
        'Set-Cookie',
        `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
      );
      const idpLogoutUrl = buildEndSessionUrl(
        OIDC_CONFIG,
        `${CONSOLE_ORIGIN}/login?reason=logged_out`,
      );
      sendJson(res, 200, { signedOut: true, idpLogoutUrl });
      return;
    }

    const verified = await verifyOperatorSession(
      prisma,
      cookies[SESSION_COOKIE_NAME],
    );
    if (!verified.ok) {
      sendJson(res, 401, {
        code: 'UNAUTHENTICATED',
        reason: verified.reason,
        message: 'Authentication required.',
      });
      return;
    }
    const ctx = verified.context;

    if (req.method === 'GET' && pathname === '/api/v1/fleet/overview') {
      sendJson(res, 200, await handleFleetOverview(prisma, ctx));
      return;
    }

    if (req.method === 'GET' && pathname === '/api/v1/customers') {
      sendJson(res, 200, await handleListCustomers(prisma, ctx, url));
      return;
    }

    if (
      req.method === 'POST' &&
      pathname === '/api/v1/provisioning/customers-with-site'
    ) {
      const body =
        await readJsonBody<Parameters<typeof handleCreateCustomerWithSite>[2]>(req);
      sendJson(res, 201, await handleCreateCustomerWithSite(prisma, ctx, body));
      return;
    }

    const customerMatch = pathname.match(/^\/api\/v1\/customers\/([^/]+)$/);
    if (customerMatch) {
      const id = decodeURIComponent(customerMatch[1]);
      if (req.method === 'GET') {
        sendJson(res, 200, await handleGetCustomerById(prisma, ctx, id));
        return;
      }
      if (req.method === 'PATCH') {
        const body =
          await readJsonBody<Parameters<typeof handleUpdateCustomer>[3]>(req);
        sendJson(res, 200, await handleUpdateCustomer(prisma, ctx, id, body));
        return;
      }
    }

    if (req.method === 'GET' && pathname === '/api/v1/sites') {
      sendJson(res, 200, await handleListSites(prisma, ctx));
      return;
    }

    if (req.method === 'POST' && pathname === '/api/v1/sites') {
      const body = await readJsonBody<Parameters<typeof handleCreateSite>[2]>(req);
      sendJson(res, 201, await handleCreateSite(prisma, ctx, body));
      return;
    }

    const siteMatch = pathname.match(/^\/api\/v1\/sites\/([^/]+)$/);
    if (siteMatch && req.method === 'GET') {
      sendJson(
        res,
        200,
        await handleGetSiteById(prisma, ctx, decodeURIComponent(siteMatch[1])),
      );
      return;
    }

    if (req.method === 'GET' && pathname === '/api/v1/installations') {
      sendJson(res, 200, await handleListInstallations(prisma, ctx));
      return;
    }

    if (req.method === 'POST' && pathname === '/api/v1/installations') {
      const body =
        await readJsonBody<Parameters<typeof handleRegisterInstallation>[2]>(req);
      sendJson(res, 201, await handleRegisterInstallation(prisma, ctx, body));
      return;
    }

    const installMatch = pathname.match(/^\/api\/v1\/installations\/([^/]+)$/);
    if (installMatch && req.method === 'GET') {
      sendJson(
        res,
        200,
        await handleGetInstallationById(prisma, ctx, decodeURIComponent(installMatch[1])),
      );
      return;
    }

    // Wave B — Complete Operator Management
    if (req.method === 'GET' && pathname === '/api/v1/operators') {
      sendJson(res, 200, await handleListOperators(prisma, ctx));
      return;
    }
    if (req.method === 'POST' && pathname === '/api/v1/operators') {
      const body = await readJsonBody<Parameters<typeof handleCreateOperator>[2]>(req);
      sendJson(res, 201, await handleCreateOperator(prisma, ctx, body));
      return;
    }
    const opStatusMatch = pathname.match(/^\/api\/v1\/operators\/([^/]+)\/status$/);
    if (opStatusMatch && req.method === 'PATCH') {
      const body = await readJsonBody<Parameters<typeof handleUpdateOperatorStatus>[3]>(req);
      sendJson(
        res,
        200,
        await handleUpdateOperatorStatus(prisma, ctx, decodeURIComponent(opStatusMatch[1]), body),
      );
      return;
    }
    const opAssignMatch = pathname.match(/^\/api\/v1\/operators\/([^/]+)\/assignments$/);
    if (opAssignMatch && req.method === 'POST') {
      const body = await readJsonBody<Parameters<typeof handleAssignOperatorScope>[3]>(req);
      sendJson(
        res,
        201,
        await handleAssignOperatorScope(prisma, ctx, decodeURIComponent(opAssignMatch[1]), body),
      );
      return;
    }
    const opRevokeMatch = pathname.match(/^\/api\/v1\/operators\/([^/]+)\/revoke-sessions$/);
    if (opRevokeMatch && req.method === 'POST') {
      sendJson(
        res,
        200,
        await handleRevokeOperatorSessions(prisma, ctx, decodeURIComponent(opRevokeMatch[1])),
      );
      return;
    }
    const opRetryMatch = pathname.match(/^\/api\/v1\/operators\/([^/]+)\/retry-invite$/);
    if (opRetryMatch && req.method === 'POST') {
      sendJson(
        res,
        200,
        await handleRetryOperatorInvite(prisma, ctx, decodeURIComponent(opRetryMatch[1])),
      );
      return;
    }
    const opAssignDelMatch = pathname.match(/^\/api\/v1\/operators\/([^/]+)\/assignments\/([^/]+)$/);
    if (opAssignDelMatch && req.method === 'DELETE') {
      sendJson(
        res,
        200,
        await handleRemoveOperatorAssignment(
          prisma,
          ctx,
          decodeURIComponent(opAssignDelMatch[1]),
          decodeURIComponent(opAssignDelMatch[2]),
        ),
      );
      return;
    }
        const opDetailMatch = pathname.match(/^\/api\/v1\/operators\/([^/]+)$/);
    if (opDetailMatch && req.method === 'GET') {
      sendJson(
        res,
        200,
        await handleGetOperatorById(prisma, ctx, decodeURIComponent(opDetailMatch[1])),
      );
      return;
    }

    // Wave C — My Profile & Account Settings
    if (req.method === 'GET' && pathname === '/api/v1/profile/me') {
      sendJson(res, 200, await handleGetMyProfile(prisma, ctx));
      return;
    }
    if (req.method === 'POST' && pathname === '/api/v1/profile/revoke-other-sessions') {
      sendJson(res, 200, await handleRevokeMyOtherSessions(prisma, ctx));
      return;
    }

    // Waves F & G — Product Catalogue, Editions & Modules
    if (req.method === 'GET' && pathname === '/api/v1/products') {
      sendJson(res, 200, await handleListProducts(prisma, ctx));
      return;
    }
    if (req.method === 'POST' && pathname === '/api/v1/products') {
      const body = await readJsonBody<Parameters<typeof handleCreateProduct>[2]>(req);
      sendJson(res, 201, await handleCreateProduct(prisma, ctx, body));
      return;
    }
    const prodEditionMatch = pathname.match(/^\/api\/v1\/products\/([^/]+)\/editions$/);
    if (prodEditionMatch && req.method === 'POST') {
      const body = await readJsonBody<Parameters<typeof handleCreateProductEdition>[3]>(req);
      sendJson(
        res,
        201,
        await handleCreateProductEdition(prisma, ctx, decodeURIComponent(prodEditionMatch[1]), body),
      );
      return;
    }
    const prodModuleMatch = pathname.match(/^\/api\/v1\/products\/([^/]+)\/modules$/);
    if (prodModuleMatch && req.method === 'POST') {
      const body = await readJsonBody<Parameters<typeof handleCreateProductModule>[3]>(req);
      sendJson(
        res,
        201,
        await handleCreateProductModule(prisma, ctx, decodeURIComponent(prodModuleMatch[1]), body),
      );
      return;
    }
    const prodDetailMatch = pathname.match(/^\/api\/v1\/products\/([^/]+)$/);
    if (prodDetailMatch) {
      const pid = decodeURIComponent(prodDetailMatch[1]);
      if (req.method === 'GET') {
        sendJson(res, 200, await handleGetProductById(prisma, ctx, pid));
        return;
      }
      if (req.method === 'PATCH') {
        const body = await readJsonBody<Parameters<typeof handleUpdateProduct>[3]>(req);
        sendJson(res, 200, await handleUpdateProduct(prisma, ctx, pid, body));
        return;
      }
    }

    // Wave H — Licence Management & Proposals
    if (req.method === 'GET' && pathname === '/api/v1/licences') {
      sendJson(res, 200, await handleListLicences(prisma, ctx));
      return;
    }
    if (req.method === 'POST' && pathname === '/api/v1/licences') {
      const body = await readJsonBody<Parameters<typeof handleCreateLicenceProposal>[2]>(req);
      sendJson(res, 201, await handleCreateLicenceProposal(prisma, ctx, body));
      return;
    }
    const licDetailMatch = pathname.match(/^\/api\/v1\/licences\/([^/]+)$/);
    if (licDetailMatch && req.method === 'GET') {
      sendJson(
        res,
        200,
        await handleGetLicenceById(prisma, ctx, decodeURIComponent(licDetailMatch[1])),
      );
      return;
    }
        const licStatusMatch = pathname.match(/^\/api\/v1\/licences\/([^/]+)\/status$/);
    if (licStatusMatch && req.method === 'PATCH') {
      const body = await readJsonBody<Parameters<typeof handleUpdateLicenceProposalStatus>[3]>(req);
      sendJson(
        res,
        200,
        await handleUpdateLicenceProposalStatus(prisma, ctx, decodeURIComponent(licStatusMatch[1]), body),
      );
      return;
    }

    // Wave J — Real Alerts, Activity & Search (Deployments remain explicitly approval-gated)
    if (req.method === 'GET' && pathname === '/api/v1/alerts') {
      sendJson(res, 200, await handleListRealAlerts(prisma, ctx));
      return;
    }
    if (req.method === 'GET' && pathname === '/api/v1/activity') {
      sendJson(res, 200, await handleListRealActivity(prisma, ctx));
      return;
    }
    if (req.method === 'GET' && pathname === '/api/v1/search') {
      sendJson(res, 200, await handleRealWorkspaceSearch(prisma, ctx, url));
      return;
    }
    if (req.method === 'GET' && pathname === '/api/v1/deployments') {
      res.setHeader('X-ZypoOps-Feature-Status', 'APPROVAL_GATED');
      sendJson(res, 200, []);
      return;
    }

    sendJson(res, 404, {
      code: 'NOT_FOUND',
      message: `No authorised Batch 3 handler for ${req.method} ${pathname}.`,
    });
  } catch (err) {
    if (err instanceof HttpApiError) {
      sendJson(res, err.status, {
        code: err.code,
        message: err.message,
        fieldErrors: err.fieldErrors,
      });
      return;
    }
    logError('http.unhandled_error', err, {
      requestId,
      method: req.method ?? 'GET',
      path: pathname,
      status: 500,
      code: 'INTERNAL_SERVER_ERROR',
    });
    sendJson(res, 500, {
      code: 'OPERATION_REJECTED',
      message: 'An internal operations error occurred.',
      requestId,
    });
  }
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logInfo('server.shutdown', { message: `Received ${signal}; closing HTTP server and Prisma client.` });
  server.close(async () => {
    try {
      await prisma.$disconnect();
    } finally {
      process.exit(0);
    }
  });
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
process.on('SIGINT', () => { void shutdown('SIGINT'); });

server.listen(PORT, '127.0.0.1', () => {
  console.log(
    `ZypoOps One Local Dev HTTP/BFF listening on http://127.0.0.1:${PORT} (OIDC issuer: ${OIDC_CONFIG.issuer})`,
  );
});
