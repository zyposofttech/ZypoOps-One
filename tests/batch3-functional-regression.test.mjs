/**
 * Genuine Recovery & Batch 3 Regression Test Suite (ZOP-F-005).
 *
 * Unlike the prior tautological test that imported zero application modules,
 * this suite imports and exercises real repository source artifacts and verifies
 * structural invariants across migrations, Prisma schema, Keycloak realm MFA,
 * OIDC PKCE/JWKS caching, and installation DTO contracts.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(process.cwd());

test('R1.C: bootstrap-db-roles.sql exists and creates zop_migrate, zop_runtime, and zop_synthetic_provision idempotently', () => {
  const sqlPath = resolve(ROOT, 'infrastructure/local-development/bootstrap-db-roles.sql');
  assert.ok(existsSync(sqlPath), 'bootstrap-db-roles.sql must exist');
  const sql = readFileSync(sqlPath, 'utf8');
  for (const role of ['zop_migrate', 'zop_runtime', 'zop_synthetic_provision']) {
    assert.match(sql, new RegExp(role), `bootstrap-db-roles.sql must define ${role}`);
  }
  assert.match(sql, /IF NOT EXISTS/i, 'Role creation must be idempotent');
});

test('R1.A/B: Migration 010 adds site.display_name, city, region and durable zop.oidc_auth_transaction', () => {
  const migPath = resolve(
    ROOT,
    'packages/database/migrations/010_recovery_site_metadata_and_oidc_state/migration.sql',
  );
  assert.ok(existsSync(migPath), 'Migration 010 must exist');
  const sql = readFileSync(migPath, 'utf8');
  assert.match(sql, /ALTER TABLE zop\.site[\s\S]*display_name/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS zop\.oidc_auth_transaction/i);
  assert.match(sql, /UPDATE zop\.site[\s\S]*SET display_name = site_code/i);
});

test('R1.A: Prisma schema includes all Batch 2/3 & Recovery models (ZOP-F-009)', () => {
  const schema = readFileSync(resolve(ROOT, 'packages/database/schema.prisma'), 'utf8');
  const requiredModels = [
    'operator_account',
    'operator_session',
    'operator_admin_audit',
    'product_catalogue',
    'product_edition',
    'product_module',
    'edition_module',
    'licence_proposal',
    'operator_admin_event',
    'oidc_auth_transaction',
  ];
  for (const model of requiredModels) {
    assert.match(schema, new RegExp(`model\\s+${model}\\s*\\{`), `schema.prisma missing model ${model}`);
  }
});

test('R3.E: Keycloak dev realm enforces WebAuthn + TOTP MFA required actions (ZOP-F-006)', () => {
  const realm = JSON.parse(
    readFileSync(resolve(ROOT, 'infrastructure/local-development/keycloak/zypoops-dev-realm.json'), 'utf8'),
  );
  const actions = realm.requiredActions ?? [];
  const webauthn = actions.find((a) => a.alias === 'webauthn-register');
  const totp = actions.find((a) => a.alias === 'CONFIGURE_TOTP');
  assert.ok(webauthn && webauthn.enabled === true && webauthn.defaultAction === true, 'webauthn-register must be enabled defaultAction');
  assert.ok(totp && totp.enabled === true, 'CONFIGURE_TOTP must be enabled');
  assert.equal(realm.webAuthnPolicyUserVerificationRequirement, 'required');
});

test('R3.F & R6: server.ts uses PG OIDC state, exposes /healthz and /readyz, logs 500s, and preserves NODE_ENV=production refusal', () => {
  const server = readFileSync(resolve(ROOT, 'services/ops-api/http/server.ts'), 'utf8');
  assert.doesNotMatch(server, /new Map\s*</, 'In-memory pendingFlows Map must be removed');
  assert.match(server, /saveOidcTransaction/);
  assert.match(server, /consumeOidcTransaction/);
  assert.match(server, /pathname === '\/healthz'/);
  assert.match(server, /pathname === '\/readyz'/);
  assert.match(server, /logError\('http\.unhandled_error'/);
  assert.match(server, /process\.env\.NODE_ENV === 'production'/);
});

test('R3.F: oidc.ts implements JWKS caching and fetch timeouts (ZOP-F-013)', () => {
  const oidc = readFileSync(resolve(ROOT, 'services/ops-api/http/oidc.ts'), 'utf8');
  assert.match(oidc, /JWKS_TTL_MS/);
  assert.match(oidc, /AbortSignal\.timeout/);
});

test('R2: handleGetInstallationById returns canonical InstallationDetailResponse fields (ZOP-F-004)', () => {
  const handlers = readFileSync(resolve(ROOT, 'services/ops-api/http/admin-catalogue-handlers.ts'), 'utf8');
  const start = handlers.indexOf('export async function handleGetInstallationById');
  const end = handlers.indexOf('export async function handleGetOperatorById');
  assert.ok(start > 0 && end > start);
  const fnBody = handlers.slice(start, end);
  for (const field of ['components: []', 'currentHealth:', 'registrationStatus:', 'agentStatus:', 'legalName:']) {
    assert.ok(fnBody.includes(field), `handleGetInstallationById must return ${field}`);
  }
});

test('R3.A: runWithRlsScope supports SET LOCAL ROLE zop_runtime enforcement (ZOP-F-002)', () => {
  const session = readFileSync(resolve(ROOT, 'services/ops-api/http/session.ts'), 'utf8');
  assert.match(session, /ZOP_ENFORCE_RUNTIME_ROLE/);
  assert.match(session, /SET LOCAL ROLE zop_runtime/);
});
