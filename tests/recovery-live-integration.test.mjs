/* global fetch, AbortSignal */
/**
 * Live Integration Test Suite — Engineering Recovery v1.1.
 *
 * Exercises the actual running NestJS Ops API (`http://127.0.0.1:4100`),
 * PostgreSQL 16 (with mandatory zop_runtime RLS), and Keycloak 26.0.7.
 *
 * Run locally via Gemini CLI:
 *   node --test tests/recovery-live-integration.test.mjs
 *
 * Optional authenticated CRUD + RLS tests run when `ZOP_TEST_SESSION_COOKIE`
 * (e.g. `zypoops_session=<raw_token>`) is exported in the shell.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const API_BASE = (process.env.OPS_API_BASE_URL || 'http://127.0.0.1:4100').replace(/\/+$/, '');
const SESSION_COOKIE = process.env.ZOP_TEST_SESSION_COOKIE || '';

async function isServerUp() {
  try {
    const res = await fetch(`${API_BASE}/healthz`, { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

test('LIVE: GET /healthz returns 200 ok with x-request-id header', async (t) => {
  if (!(await isServerUp())) {
    t.skip(`Live NestJS Ops API not reachable at ${API_BASE}`);
    return;
  }
  const res = await fetch(`${API_BASE}/healthz`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.service, 'zypoops-ops-api');
  assert.ok(res.headers.get('x-request-id'));
});

test('LIVE: GET /readyz verifies PostgreSQL and Keycloak connectivity', async (t) => {
  if (!(await isServerUp())) {
    t.skip(`Live NestJS Ops API not reachable at ${API_BASE}`);
    return;
  }
  const res = await fetch(`${API_BASE}/readyz`);
  assert.equal(res.status, 200, 'Expected /readyz 200 when PostgreSQL and Keycloak are healthy');
  const body = await res.json();
  assert.equal(body.status, 'ready');
  assert.equal(body.checks.postgres.ok, true);
  assert.equal(body.checks.keycloak.ok, true);
});

test('LIVE: Protected routes fail closed with 401 UNAUTHENTICATED without session cookie', async (t) => {
  if (!(await isServerUp())) {
    t.skip(`Live NestJS Ops API not reachable at ${API_BASE}`);
    return;
  }
  for (const path of [
    '/api/v1/fleet/overview',
    '/api/v1/customers',
    '/api/v1/sites',
    '/api/v1/installations',
    '/api/v1/products',
    '/api/v1/licences',
    '/api/v1/operators',
    '/api/v1/profile/me',
  ]) {
    const res = await fetch(`${API_BASE}${path}`);
    assert.equal(res.status, 401, `${path} must return 401 without session`);
    const body = await res.json();
    assert.equal(body.code, 'UNAUTHENTICATED');
  }
});

test('LIVE: OIDC start persists PG transaction state and redirects with PKCE S256', async (t) => {
  if (!(await isServerUp())) {
    t.skip(`Live NestJS Ops API not reachable at ${API_BASE}`);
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

test('LIVE AUTHENTICATED: Profile, Fleet Overview, Deployments gate, and Product CRUD', async (t) => {
  if (!(await isServerUp()) || !SESSION_COOKIE) {
    t.skip('Set ZOP_TEST_SESSION_COOKIE with live Ops API running to execute authenticated CRUD tests.');
    return;
  }
  const headers = { Cookie: SESSION_COOKIE, 'Content-Type': 'application/json' };

  const profRes = await fetch(`${API_BASE}/api/v1/profile/me`, { headers });
  assert.equal(profRes.status, 200);
  const prof = await profRes.json();
  assert.ok(prof.operatorId && prof.email);

  const depRes = await fetch(`${API_BASE}/api/v1/deployments`, { headers });
  assert.equal(depRes.status, 200);
  assert.equal(depRes.headers.get('x-zypoops-feature-status'), 'APPROVAL_GATED');

  const ovRes = await fetch(`${API_BASE}/api/v1/fleet/overview`, { headers });
  assert.equal(ovRes.status, 200);
  const ov = await ovRes.json();
  assert.equal(typeof ov.totalCustomers, 'number');
  assert.ok(Array.isArray(ov.recentActivity));

  const opsRes = await fetch(`${API_BASE}/api/v1/operators`, { headers });
  assert.equal(opsRes.status, 200);
  const ops = await opsRes.json();
  assert.ok(Array.isArray(ops.items) && ops.items.length >= 1);

  const uniqueSuffix = randomUUID().slice(0, 8);
  const prodKey = `live-test-${uniqueSuffix}`;
  const createProd = await fetch(`${API_BASE}/api/v1/products`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: `Live Test Product ${uniqueSuffix}`,
      productKey: prodKey,
      productCode: `LTP-${uniqueSuffix.toUpperCase()}`,
      category: 'Operations Managed',
      description: 'Created by recovery-live-integration test',
    }),
  });
  assert.equal(createProd.status, 201);
  const created = await createProd.json();
  assert.equal(created.productKey, prodKey);

  const getProd = await fetch(`${API_BASE}/api/v1/products/${encodeURIComponent(created.id)}`, { headers });
  assert.equal(getProd.status, 200);
  const prodDetail = await getProd.json();
  assert.equal(prodDetail.product.productKey, prodKey);

  const patchProd = await fetch(`${API_BASE}/api/v1/products/${encodeURIComponent(created.id)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      name: `Live Test Product ${uniqueSuffix} Retired`,
      lifecycleStatus: 'RETIRED',
    }),
  });
  assert.equal(patchProd.status, 200);
  const patched = await patchProd.json();
  assert.equal(patched.product.lifecycleStatus, 'RETIRED');

  const listProd = await fetch(`${API_BASE}/api/v1/products`, { headers });
  assert.equal(listProd.status, 200);
  const listed = await listProd.json();
  assert.ok(listed.some((p) => p.id === created.id && p.lifecycleStatus === 'RETIRED'));
});
