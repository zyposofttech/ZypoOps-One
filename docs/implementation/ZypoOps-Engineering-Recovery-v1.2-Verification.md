# ZypoOps One — Engineering Recovery v1.2 Targeted Local Verification Report

- **Date:** 2026-12-06
- **Git Branch:** `engineering-recovery`
- **Git HEAD:** `570a845968653a8769997ea1e4300dce020e4d6f` (*Integrate Engineering Recovery v1.1 and local verification fixes*)
- **Preceding Commits:** `570a845`, `3630826`, `bc247cd`, `94165ea`, `c6ba87e`
- **Readiness Verdict:** `NO_GO` (blocked on architectural resolution of `ZOP-F-002`, `ZOP-F-001`, `ZOP-F-006`, `ZOP-F-011`, and governance approvals `OD01`–`OD08`, `BATCH2-IAM`, `AUX-01`)
- **Architectural Handoff:** [ZypoOps-Recovery-v1.2-Neon-Handoff.md](./ZypoOps-Recovery-v1.2-Neon-Handoff.md)

---

## 1. Summary Status Block

```text
DATABASE_MIGRATION: PASSED
EXISTING_DATABASE_UPGRADE: PASSED
SCHEMA_CONSISTENCY: PASSED
RUNTIME_DATABASE_ROLE: PARTIAL_RLS_ARCHITECTURE_BLOCKED
LOGIN_VERIFIED: BLOCKED_ON_WEBAUTHN_DOMAIN
MFA_VERIFIED: PARTIAL_TEST_REALM_PASSED_APP_LOGIN_BLOCKED
PASSWORD_RECOVERY_VERIFIED: VERIFIED
OPERATOR_MANAGEMENT_VERIFIED: PARTIAL_RLS_BLOCKED_ON_SCOPED_ASSIGNMENTS
CUSTOMER_MANAGEMENT_VERIFIED: BLOCKED_BY_RLS_ARCHITECTURE
SITE_MANAGEMENT_VERIFIED: BLOCKED_BY_RLS_ARCHITECTURE
INSTALLATION_MANAGEMENT_VERIFIED: BLOCKED_BY_RLS_ARCHITECTURE
PRODUCT_CATALOGUE_VERIFIED: VERIFIED
LICENCE_PROPOSALS_VERIFIED: PARTIAL_LIFECYCLE_CONFORMANT_LIVE_BLOCKED_BY_RLS
DASHBOARD_VERIFIED: PARTIAL_VERIFIED
PERSISTENCE_VERIFIED: VERIFIED_FOR_PRODUCTS_IAM_AND_RESTART
BACKEND_BUILD: PASSED
FRONTEND_BUILD: PASSED
FIXTURE_TESTS: PASSED
LIVE_INTEGRATION_TESTS: PASSED
P0_REMAINING: 3
P1_REMAINING: 1
P2_REMAINING: 0
P3_REMAINING: 0
GOVERNANCE_REMAINING: 10
NEON_ARCHITECTURAL_HANDOFF_REQUIRED: YES
READY_FOR_NEXT_BATCH: NO_GO
```

- **Remaining Finding IDs:** P0 (`ZOP-F-001`, `ZOP-F-002`, `ZOP-F-006`); P1 (`ZOP-F-011`; `ZOP-F-009` resolved in v1.2); Governance (`OD01`–`OD08`, `BATCH2-IAM`, `AUX-01`).
- **Additional Non-Executed Suite:** `pnpm test:tenancy` (`tests/tenancy/isolation.test.ts`) was **not run** locally because Windows lacks native PostgreSQL `initdb`/`pg_ctl` binaries (`PGBIN`). Physical roaming/platform authenticator verification remains **manual pending**.

---

## 2. R9.1 — Migration 010 Drift & Schema Reconciliation (`RESOLVED`)

### 2.1 Root Cause Identified
- Migrations `001_o0` through `009_batch3_functional_completion` matched SHA-256 checksums between `_prisma_migrations` in `zypoops_dev` and disk.
- Migration `010_recovery_site_metadata_and_oidc_state` had a checksum mismatch (`zypoops_dev` applied v1.0 `9377586a6a73...` before v1.1 replaced `010` on disk with `d7eb073d7157...`), leaving `zypoops_dev` missing `zop.site.display_name DEFAULT ''`, missing v1.1 `010` `zop_runtime` privileges on `tenant`/`site`/`installation`/`operator_role`, and having minor schema drift against `schema.prisma`.

### 2.2 Non-Destructive Fix Implemented (Preserving Historical `001`–`010`)
- Added idempotent additive migration [011_reconcile_v10_to_v11_upgrade/migration.sql](../../packages/database/migrations/011_reconcile_v10_to_v11_upgrade/migration.sql):
  - Sets `zop.site.display_name SET DEFAULT ''`.
  - Safely alters `customer_legal_entity.contact_email` (`VARCHAR(200)`) and `support_tier` (`VARCHAR(40)`) only when existing row lengths fit.
  - Aligns `oidc_auth_transaction.code_verifier` (`VARCHAR(256)`) and renames `idx_oidc_auth_tx_expires` -> `idx_oidc_auth_transaction_expires_at` idempotently.
  - Re-applies v1.1 `010` `zop_runtime` grants (preserving `operator_admin_event` append-only restrictions).
- Updated [schema.prisma](../../packages/database/schema.prisma) to match (`customer_legal_entity`, `oidc_auth_transaction`, `site_authoriser_key.valid_from`, and foreign-key relations on `licence_proposal` and `operator_admin_audit`).

### 2.3 Verification Results
- **Disposable Fresh Database (`zypoops_fresh_v12`, dropped after run):** Executed `bootstrap-db-roles.sql` (`zop_runtime` `NOBYPASSRLS`) and `prisma migrate deploy` (`001`–`011`). `prisma migrate diff --exit-code` exited `0` (`No difference detected.`).
- **Disposable Upgraded Dev Copy (`zypoops_dev_upgrade_copy`, cloned via `TEMPLATE zypoops_dev`, dropped after run):** `prisma migrate deploy` reported no pending regressions (`011` already applied on `zypoops_dev`), preserved `admin@zyposoft.com`, reconciled `zop_runtime` `DELETE,INSERT,SELECT,UPDATE` grants on `installation`, `operator_role`, `site`, `tenant`, and `prisma migrate diff --exit-code` exited `0` (`No difference detected.`).
- **Persistent `zypoops_dev`:** `prisma migrate status` reported `11 migrations found in prisma/migrations — Database schema is up to date!`. Direct inspection of `zop._prisma_migrations` confirmed all 11 rows (`001_o0` through `011_reconcile_v10_to_v11_upgrade`) have `applied = true` and `rolled_back = false`; `pnpm db:generate`, `prisma validate`, and `prisma migrate diff --exit-code` all exited `0` (`No difference detected.`).

---

## 3. R9.2 — PostgreSQL `zop_runtime` & Tenant-Scoped Workflow Diagnosis (`BLOCKED`)

- With Migration `011` grants applied on `zypoops_dev`, `POST /api/v1/provisioning/customers-with-site` returns `201` and writes `tenant`, `customer_legal_entity`, `site`, and `operator_role`.
- Downstream requests still fail closed with empty/404/403 responses because:
  1. `SessionService.verifyToken` queries `zop.operator_role` inside `db.runAsRuntime()` (`app.tenant_id = ''`), returning `0` rows under `002_runtime` `FORCE ROW LEVEL SECURITY` (`ctx.authorizedTenants` is always `[]`).
  2. Multi-tenant list/overview services (`CustomersService.list`, `SitesService.list`, `InstallationsService.list`, `FleetService.getOverview`) use `runAsRuntime()` (`app.tenant_id = ''`).
  3. `002_runtime` requires **both** `app.tenant_id` AND `app.site_id` on `zop.site` (`id = nullif(app.site_id, '')::uuid`) and `zop.installation` (`site_id = nullif(app.site_id, '')::uuid`), returning `0` rows even when `runScoped(tid, null, ...)` sets `app.site_id = ''`.
- See [ZypoOps-Recovery-v1.2-Neon-Handoff.md](./ZypoOps-Recovery-v1.2-Neon-Handoff.md) Section 3 for the complete table, SQL checks, and proposed architectural fixes.

---

## 4. R9.3 — Keycloak WebAuthn Domain & MFA Enforcement (`DIAGNOSED`)

- **Current `zypoops-dev` Realm (`127.0.0.1:8080`, `webAuthnPolicyRpId: "127.0.0.1"`):**
  - **Password Recovery (`Mailpit`):** `Forgot password?` -> Mailpit `"Reset your ZypoOps One password"` -> reset action token -> new password submission verified cleanly (`task-721`).
  - **WebAuthn Registration:** Rejected by Chromium with `Passkey Error: Passkey registration result is invalid. SecurityError: This is an invalid domain.` because W3C WebAuthn forbids IPv4 literal RP IDs.
- **Isolated `localhost` Test Realm (`zypoops-localhost-test-*`, deleted after test):**
  - Configuring `attributes.frontendUrl = "http://localhost:8080"`, `webAuthnPolicyRpId = "localhost"`, `webAuthnPolicyUserVerificationRequirement = "required"`, and `zypoops-browser-webauthn` execution flow confirmed `window.isSecureContext === true`:
    - Login #1 completed `webauthn-register` via Chromium CDP CTAP2 virtual authenticator + passkey label prompt, returning an OIDC authorization code.
    - Login #2 (after cookie clear) enforced password + mandatory `#authenticateWebAuthnButton` WebAuthn MFA verification, returning a second authorization code.
- **Physical Authenticator Check:** Manual/hardware passkey verification (YubiKey / Windows Hello / Touch ID) remains `MANUAL_PENDING` once `localhost` identity migration is delivered.
- **Preserved Production/Dev Identity Binding:** `zypoops-dev` was left untouched so existing `zop.operator_account.issuer` rows (`http://127.0.0.1:8080/realms/zypoops-dev`) are not orphaned without an approved migration in Neon's next batch.

---

## 5. R9.4 — Ordinary Workflows, Licence Lifecycle & Persistence Verification (`api` Mode)

- **Licence Lifecycle Verification (Priority 4):**
  - SQL CHECK constraints in `008_catalogue_licensing_admin` (`status IN ('DRAFT', 'PROPOSED', 'APPROVED', 'ISSUED', 'EFFECTIVE', 'EXPIRED', 'REVOKED')`) and `009_batch3_functional_completion` (`chk_licence_proposal_maker_checker`: `approved_by IS NULL OR approved_by <> created_by`) align with `LicensingService.transitionStatus`, which permits `PROPOSED`, `APPROVED`, and `REVOKED`, enforces `403 MAKER_CHECKER_REQUIRED` on self-approval, and rejects `ISSUED`/`EFFECTIVE`/`SIGNED`/`ACTIVE` with `403 SIGNING_APPROVAL_REQUIRED`.
  - Updated [licence-management.tsx](../../apps/operations-console/features/licences/licence-management.tsx) from stale `'APPROVED_PENDING_SIGNING'` / `'REJECTED'` to `'APPROVED'` / `'REVOKED'`, matching [api-client.ts](../../apps/operations-console/contracts/api-client.ts) and backend rules while keeping `"Issue signed MC-08 entitlement (approval-gated)"` disabled. Live `POST`/`GET /api/v1/licences` remains blocked behind `zop.operator_role` / `zop.site` RLS.
- **Live Services Running During Verification:**
  - NestJS Ops API (`services/ops-api/src/main.ts`) on `http://127.0.0.1:4100` (`/healthz` `200`, `/readyz` `200`).
  - Next.js Operations Console (`next dev --webpack`) on `http://127.0.0.1:3410` in `NEXT_PUBLIC_ZYPOOPS_DATA_SOURCE=api` mode.
- **Verified Live UI & API Workflows (Including Full Server Restart Persistence):**
  - **Console Direct Login Check:** Navigating `http://127.0.0.1:3410/login` -> `Sign in` -> Keycloak `zypoops-dev` reaches `webauthn-register` and reproduces `SecurityError: This is an invalid domain.` (confirming `localhost` test-realm success does not unblock real Console login until `zypoops-dev` identity migration is delivered).
  - **Operator Lifecycle:** `POST /api/v1/operators` creates Keycloak user + Mailpit `"Update Your Account"` email (`invitationStatus: 'SENT'`); `POST /retry-invite` returns `200` (`'SENT'`); `POST /revoke-sessions` + `PATCH /status` (`DEACTIVATED`) invalidates target sessions (`200` -> `401`); `/profile` renders real PostgreSQL operator.
  - **Product Catalogue, Edition-Module Links, Search, Activity, Alerts & Restart Persistence (`verify_v12_complete_live.mjs`):** Created product + module + edition linked via `moduleIds`; verified `/api/v1/search`, `/api/v1/activity`, `/api/v1/alerts`, `/api/v1/fleet/overview`; **restarted both NestJS (`127.0.0.1:4100`) and Next.js (`127.0.0.1:3410`) processes**; re-queried API and reloaded Console `/products/:id` confirming durable PostgreSQL persistence (`productName`, `1` edition, `1` linked module, `DEACTIVATED` operator state survived restart). Also verified live UI `v1` & `v2` edition creation, reload persistence, `404` `ErrorState`, and `POST /api/v1/auth/logout` session invalidation (`verify_operator_and_ui.mjs`).

---

## 6. R9.5 — Strictly Separated Verification Results (Post-Final-Edit)

| Test Category | Command | Exact Result | Notes / Scope |
| :--- | :--- | :--- | :--- |
| Prisma Generate / Schema | `pnpm db:generate` | **Passed** (`269ms`) | Prisma Client `6.19.3` |
| Prisma Schema Validation | `pnpm exec prisma validate --schema packages/database/schema.prisma` | **Passed** | Valid |
| Prisma Schema Diff | `pnpm exec prisma migrate diff --from-schema-datasource packages/database/schema.prisma --to-schema-datamodel packages/database/schema.prisma --exit-code` | **Passed (exit `0`)** | `No difference detected.` against `zypoops_dev` |
| Backend Typecheck & Lint | `pnpm typecheck` & `pnpm lint` | **Passed** | Zero errors |
| Console Typecheck, Lint, Build | `pnpm --dir apps/operations-console typecheck` / `lint` / `build` | **Passed** | `25/25` routes compiled |
| Management Contract Tests | `pnpm test` (`tests/contract/*.test.ts`) | **31/31 passed** | Unit/contract |
| Cross-Lang Crypto Interop | `pnpm test:interop` (`tests/cryptography/*.test.ts`) | **2/2 passed** | TS <-> Go ES256 & Ed25519 |
| Static Recovery Invariants | `pnpm test:recovery` (`tests/batch3-functional-regression.test.mjs`) | **10/10 passed** | Static/architectural guards |
| Go Vet & Tests (uncached) | `go vet ./cmd/... ./services/... ./tests/...` & `go test -count=1 ./cmd/... ./services/... ./tests/...` | **Passed** | 4 Go test packages passed (`local-helper`, `site-agent`, `cryptography`, `sprint2`) |
| Fixture Playwright Suite | `pnpm --dir apps/operations-console test` | **7/7 passed (`1.1m`)** | Deterministic fixture mode (`tests/console.spec.ts`) |
| Live Integration (No Cookie) | `pnpm test:live` (`tests/recovery-live-integration.test.mjs`) | **4 passed, 1 skipped** | Authenticated CRUD skipped cleanly without `ZOP_TEST_SESSION_COOKIE` |
| Live Integration (Authenticated) | `node scratch/run_live_authenticated_suite.mjs` (`ZOP_TEST_SESSION_COOKIE`) | **5/5 passed** | Temporary `operator_session` + `live-test-*` product cleaned up afterward |
| Live Playwright Smoke | `pnpm --dir apps/operations-console test:live` | **2/2 passed (`3.7s`)** | Real Ops API `/healthz` + Console `/login` OIDC redirect |
| Live UI & PG Matrix Probes | `verify_operator_and_ui.mjs` & `probe_r92_matrix.mjs` | **Passed / Documented** | Product CRUD + operator revocation + exact R9.2 failure matrix |
| Mailpit & `127.0.0.1` WebAuthn Probe | `probe_auth_mfa_mailpit.mjs` | **Password reset passed / WebAuthn blocked** | Reproduces `SecurityError: This is an invalid domain.` on `127.0.0.1` |
| Localhost WebAuthn Realm Probe | `test_r93_localhost_webauthn.mjs` | **Passed** | Proves registration + Login #2 MFA enforcement on `http://localhost:8080` |
| Local PG Tenancy Cluster Suite | `pnpm test:tenancy` (`tests/tenancy/isolation.test.ts`) | **Not run locally** | Requires native PostgreSQL `initdb`/`pg_ctl` binaries (`PGBIN`) on Windows host |
