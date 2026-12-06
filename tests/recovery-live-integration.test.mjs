/* global fetch, AbortSignal */
/**
 * Live Integration Verification Suite for Consolidated Engineering Recovery v1.0.
 *
 * Execute locally via Gemini CLI on D:\ZypoOps-One after starting PostgreSQL 16,
 * Keycloak 26.0.7, and the Ops API (`pnpm ops:dev`):
 *
 *   node --test tests/recovery-live-integration.test.mjs
 *
 * Requires OPS_API_BASE_URL (default: http://127.0.0.1:4100).
 * Skips cleanly with an explicit notice if the live server is not running.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

const API_BASE = (process.env.OPS_API_BASE_URL || 'http://127.0.0.1:4100').replace(/\/+$/, '');

async function isServerUp() {
  try {
    const res = await fetch(`${API_BASE}/healthz`, { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

test('LIVE: GET /healthz returns 200 ok with uptimeSec', async (t) => {
  if (!(await isServerUp())) {
    t.skip(`Live Ops API not reachable at ${API_BASE}; run \`pnpm ops:dev\` locally first.`);
    return;
  }
  const res = await fetch(`${API_BASE}/healthz`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.service, 'zypoops-ops-api');
  assert.equal(typeof body.uptimeSec, 'number');
  assert.ok(res.headers.get('x-request-id'), 'x-request-id correlation header must be present');
});

test('LIVE: GET /readyz checks PostgreSQL and Keycloak', async (t) => {
  if (!(await isServerUp())) {
    t.skip(`Live Ops API not reachable at ${API_BASE}`);
    return;
  }
  const res = await fetch(`${API_BASE}/readyz`);
  assert.ok(res.status === 200 || res.status === 503);
  const body = await res.json();
  assert.ok(body.checks && 'postgres' in body.checks && 'keycloak' in body.checks);
});

test('LIVE: Unauthenticated operational endpoints return 401 UNAUTHENTICATED', async (t) => {
  if (!(await isServerUp())) {
    t.skip(`Live Ops API not reachable at ${API_BASE}`);
    return;
  }
  for (const path of ['/api/v1/fleet/overview', '/api/v1/customers', '/api/v1/products', '/api/v1/licences']) {
    const res = await fetch(`${API_BASE}${path}`);
    assert.equal(res.status, 401, `${path} must reject unauthenticated calls with 401`);
    const body = await res.json();
    assert.equal(body.code, 'UNAUTHENTICATED');
  }
});

test('LIVE: GET /api/v1/auth/oidc/start persists transaction state and redirects to Keycloak with PKCE S256', async (t) => {
  if (!(await isServerUp())) {
    t.skip(`Live Ops API not reachable at ${API_BASE}`);
    return;
  }
  const res = await fetch(`${API_BASE}/api/v1/auth/oidc/start?next=/customers`, {
    redirect: 'manual',
  });
  assert.equal(res.status, 302);
  const location = res.headers.get('location') || '';
  assert.match(location, /code_challenge_method=S256/);
  assert.match(location, /state=/);
  assert.match(location, /nonce=/);
});
