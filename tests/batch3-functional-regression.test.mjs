/**
 * Genuine Architectural & Recovery v1.1 Regression Suite (ZOP-F-005).
 *
 * Verifies the authoritative NestJS HTTP architecture, mandatory zop_runtime RLS
 * isolation, phishing-resistant WebAuthn Keycloak MFA flow (no unapproved TOTP),
 * zero raw feature-level fetch() calls in the Operations Console, Migration 010,
 * Prisma schema parity, and preserved governance gates.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());

function walkFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

test('R1: bootstrap-db-roles.sql creates NOBYPASSRLS zop_runtime and grants it to zop_admin', () => {
  const sql = readFileSync(
    resolve(ROOT, 'infrastructure/local-development/bootstrap-db-roles.sql'),
    'utf8',
  );
  assert.match(sql, /CREATE ROLE zop_runtime NOLOGIN NOBYPASSRLS/i);
  assert.match(sql, /GRANT zop_runtime TO zop_admin/i);
});

test('R1: Migration 010 adds site metadata, durable OIDC state, and zop_runtime grants', () => {
  const sql = readFileSync(
    resolve(
      ROOT,
      'packages/database/migrations/010_recovery_site_metadata_and_oidc_state/migration.sql',
    ),
    'utf8',
  );
  assert.match(sql, /ALTER TABLE zop\.site[\s\S]*display_name/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS zop\.oidc_auth_transaction/i);
  assert.match(sql, /REVOKE UPDATE, DELETE ON zop\.operator_admin_event FROM zop_runtime/i);
});

test('R1: Prisma schema includes all Batch 2/3 & Recovery models and default on site.display_name', () => {
  const schema = readFileSync(resolve(ROOT, 'packages/database/schema.prisma'), 'utf8');
  for (const model of [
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
  ]) {
    assert.match(schema, new RegExp(`model\\s+${model}\\s*\\{`));
  }
  assert.match(schema, /display_name\s+String\s+@default\(""\)/);
});

test('R2/R6: Single authoritative NestJS HTTP app in services/ops-api/src/main.ts preserves governance gates', () => {
  const mainTs = readFileSync(resolve(ROOT, 'services/ops-api/src/main.ts'), 'utf8');
  assert.match(mainTs, /NestFactory\.create\(OpsAppModule/);
  assert.match(mainTs, /OperationsModule/);
  assert.match(mainTs, /process\.env\.NODE_ENV === 'production'/);
  assert.match(mainTs, /enableShutdownHooks\(\)/);
  const legacyServer = readFileSync(resolve(ROOT, 'services/ops-api/http/server.ts'), 'utf8');
  assert.match(legacyServer, /import '\.\.\/src\/main\.ts'/);
  assert.doesNotMatch(legacyServer, /createServer/);
});

test('R3: DatabaseService enforces mandatory SET LOCAL ROLE zop_runtime (not optional)', () => {
  const dbSvc = readFileSync(
    resolve(ROOT, 'services/ops-api/src/common/database.service.ts'),
    'utf8',
  );
  assert.match(dbSvc, /SET LOCAL ROLE zop_runtime/);
  assert.doesNotMatch(dbSvc, /ZOP_ENFORCE_RUNTIME_ROLE/);
  assert.match(dbSvc, /MISSING_TENANT_SCOPE/);
});

test('R3: Keycloak realm enforces phishing-resistant WebAuthn flow with NO unapproved TOTP fallback', () => {
  const realm = JSON.parse(
    readFileSync(
      resolve(ROOT, 'infrastructure/local-development/keycloak/zypoops-dev-realm.json'),
      'utf8',
    ),
  );
  const actions = realm.requiredActions ?? [];
  assert.ok(actions.some((a) => a.alias === 'webauthn-register' && a.enabled && a.defaultAction));
  assert.ok(!actions.some((a) => a.alias === 'CONFIGURE_TOTP'), 'Unapproved TOTP fallback must not be enabled');
  assert.equal(realm.browserFlow, 'zypoops-browser-webauthn');
  assert.equal(realm.webAuthnPolicyUserVerificationRequirement, 'required');
});

test('R4: Zero raw feature-level fetch() calls remain in apps/operations-console/features/', () => {
  const featureFiles = walkFiles(resolve(ROOT, 'apps/operations-console/features')).filter((f) =>
    f.endsWith('.ts') || f.endsWith('.tsx'),
  );
  assert.ok(featureFiles.length > 0);
  for (const file of featureFiles) {
    const content = readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /\bfetch\s*\(/, `Raw fetch() found in ${file}`);
  }
});

test('R2: InstallationsModule returns canonical InstallationDetailResponse fields (ZOP-F-004)', () => {
  const mod = readFileSync(
    resolve(ROOT, 'services/ops-api/src/installations/installations.module.ts'),
    'utf8',
  );
  for (const field of ['components: []', 'currentHealth:', 'registrationStatus:', 'agentStatus:', 'legalName:']) {
    assert.ok(mod.includes(field), `InstallationsModule must return ${field}`);
  }
});

test('R8: LicensingModule preserves 403 SIGNING_APPROVAL_REQUIRED and maker-checker enforcement', () => {
  const mod = readFileSync(
    resolve(ROOT, 'services/ops-api/src/licensing/licensing.module.ts'),
    'utf8',
  );
  assert.match(mod, /SIGNING_APPROVAL_REQUIRED/);
  assert.match(mod, /MAKER_CHECKER_REQUIRED/);
});

test('R9: Root pnpm-workspace.yaml unifies apps/*, packages/*, and services/*', () => {
  const ws = readFileSync(resolve(ROOT, 'pnpm-workspace.yaml'), 'utf8');
  assert.match(ws, /-\s+apps\/\*/);
  assert.match(ws, /-\s+packages\/\*/);
  assert.match(ws, /-\s+services\/\*/);
  assert.ok(existsSync(resolve(ROOT, 'apps/operations-console/playwright.live.config.ts')));
});
