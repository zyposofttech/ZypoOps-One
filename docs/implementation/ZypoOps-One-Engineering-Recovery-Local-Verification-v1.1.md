# ZypoOps One — Engineering Recovery v1.1 Local Integration & Functional Verification Report

- **Date:** 2026-12-06
- **Git Branch:** `engineering-recovery` (created from `main` at `3630826d6b3ee0e55560e1c8d3eb5b2244c13ffc`)
- **Published Baseline Referenced:** `94165ea73e3afbb59817177255ab0feb193aeaec` (followed by local v1.0 commits `bc247cd` and `3630826`)
- **Applied Package:** Engineering Recovery v1.1 (`IMPLEMENTATION_MANIFEST.md`, `FINDING_CLOSURE_MATRIX.md`, `FILES_TO_REMOVE.txt`, `LOCAL_VERIFICATION.md`)
- **Production Readiness:** `NO_GO`

---

## 1. Environment Status

| Component | Observed Version / State | Endpoint / Location |
| :--- | :--- | :--- |
| Node.js | `v24.14.0` | Local host |
| pnpm | `10.32.1` | Local host |
| Go | `go1.27.4 windows/amd64` | Local host |
| Docker | `29.8.1` (build `4a63305`) | Local host |
| Git | `2.53.0.windows.2` | Local host |
| PostgreSQL 16 | Running (`zypoops-postgres-ops`, healthy) | `127.0.0.1:5439` |
| Keycloak 26.0.7 | Running (`zypoops-keycloak-dev`) | `127.0.0.1:8080` |
| Mailpit v1.21.8 | Running (`zypoops-mailpit-dev`, healthy) | `127.0.0.1:8025` |
| NestJS Ops API | Running (`services/ops-api/src/main.ts`) | `127.0.0.1:4100` |
| Next.js Console | Running (`next dev --webpack`, `api` mode) | `127.0.0.1:3410` |

---

## 2. Package Integration & Changed-File Inventory

- Switched to dedicated branch `engineering-recovery` (with user approval).
- Removed superseded files listed in `FILES_TO_REMOVE.txt`:
  - `services/ops-api/http/{admin-catalogue-handlers,handlers,site-install-handlers,session,oidc,oidc-state,keycloak-admin,logger,ops-nest-adapter}.ts`
  - `REMOVED_FILES.txt` (`apps/operations-console/lib/fleet.ts` and `apps/operations-console/pnpm-lock.yaml` were already removed; `apps/operations-console/.env.local` untracked from git index).
- Preserved unrelated local state and fixed ordinary implementation defects discovered during verification:
  - `apps/operations-console/data/query-client.tsx`: Fixed React 19 StrictMode `fetchQuery` / `useQuery` deadlock in `api` mode where Effect 1 unmount aborted the shared `inFlight` fetch before `.finally()` cleared it, leaving Effect 2 stuck on `Skeleton` forever.
  - `apps/operations-console/data/fixtures/dev-fleet-fixture.ts`: Updated 9 `new OperationsError(...)` calls to pass `StructuredErrorPayload` objects.
  - `apps/operations-console/.env.local` (untracked): Corrected env var names from legacy `NEXT_PUBLIC_OPS_API_BASE_URL` to `NEXT_PUBLIC_ZYPOOPS_DATA_SOURCE=api`, `NEXT_PUBLIC_ZYPOOPS_API_BASE_URL=http://127.0.0.1:4100`, `NEXT_PUBLIC_ZYPOOPS_IAM_CONFIGURED=true`.
  - `services/ops-api/src/products/products.module.ts`: Added `created_by` and `::jsonb` cast on `supported_profiles` in `ProductsService.create` (fixing PostgreSQL `NOT NULL` and `jsonb` vs `text[]` errors).
  - `services/ops-api/src/operators/operators.module.ts`: Added required `actor_email` and `target_type` to `logAdminEvent`; fixed `mfa_method` `'WEBAUTHN'` -> `'PENDING_ENROLMENT'` to satisfy Migration `007` CHECK constraint; switched `addAssignment` and `create` role insert to `db.runScoped(...)`; aligned `getById.activity` to `OperationalActivityRecord`.
  - `services/ops-api/src/customers/customers.module.ts` & `services/ops-api/src/sites/sites.module.ts`: Passed the newly created `siteId` to `db.runScoped(tenantId, siteId, ...)` when inserting into `zop.site`.
  - `services/ops-api/src/installations/installations.module.ts`: Updated `register` to accept `installationId` and `hostBindingDigest` from `RegisterInstallationInput` and perform scoped `zop.site` lookup via `db.runScoped`.
  - `services/ops-api/src/licensing/licensing.module.ts`, `apps/operations-console/contracts/api-client.ts`, `apps/operations-console/features/licences/licence-management.tsx`: Aligned licence proposal lifecycle statuses to Migration `008` CHECK constraint (`DRAFT`, `PROPOSED`, `APPROVED`, `REVOKED`), preserved `403 SIGNING_APPROVAL_REQUIRED` on `ISSUED`/`EFFECTIVE`/`SIGNED`/`ACTIVE`, and persisted `edition_snapshot` + `module_keys`.
  - `services/ops-api/src/fleet/fleet.module.ts`: Aligned `search` (`GlobalSearchResult[]`), `alerts` (`FleetAlertGroup[]`), and `activity`/`overview.recentActivity` (`OperationalActivityRecord[]`) DTO shapes.

---

## 3. Commands Executed & Observed Test Results

| Command | Scope | Result |
| :--- | :--- | :--- |
| `pnpm install` | Unified workspace (`apps/*`, `packages/*`, `services/*`) | Passed (`467ms`) |
| `pnpm db:generate` | Prisma Client `6.19.3` | Passed (`179ms`) |
| `pnpm exec prisma validate --schema packages/database/schema.prisma` | Prisma schema syntax | Passed |
| `pnpm typecheck` | Backend & shared TypeScript (`tsc --noEmit`) | Passed (after Express 5 `req.params` fix) |
| `pnpm lint` | ESLint (`packages`, `services`, `tests`, `scripts`) | Passed |
| `pnpm --dir apps/operations-console typecheck` | Frontend TypeScript (`tsc --noEmit`) | Passed (after `OperationsError` & status union fixes) |
| `pnpm --dir apps/operations-console lint` | Frontend ESLint | Passed |
| `pnpm --dir apps/operations-console build` | Next.js `16.4.6` production webpack build | Passed (25 routes compiled) |
| `pnpm test` | Management contracts (`tests/contract/*.test.ts`) | **31/31 passed** |
| `pnpm test:interop` | TS <-> Go cryptography (`tests/cryptography/*.test.ts`) | **2/2 passed** |
| `pnpm test:recovery` | Architectural recovery suite (`tests/batch3-functional-regression.test.mjs`) | **10/10 passed** |
| `pnpm test:live` (with `ZOP_TEST_SESSION_COOKIE`) | Live NestJS Ops API (`tests/recovery-live-integration.test.mjs`) | **5/5 passed** |
| `go vet ./cmd/... ./services/... ./tests/...` | Go static vet | Passed |
| `go test ./cmd/... ./services/... ./tests/...` | Go regression tests | Passed (`local-helper`, `site-agent`, `cryptography`, `sprint2`) |
| `pnpm --dir apps/operations-console test` | Fixture Playwright suite (`tests/console.spec.ts`) | **7/7 passed** (`46.1s`) |
| `pnpm --dir apps/operations-console test:live` | Live API Playwright smoke (`tests-live/live-smoke.spec.ts`) | **2/2 passed** (`15.2s`) |
| `pnpm test:central` / `tests/tenancy/isolation.test.ts` | Local PG16 cluster runner | **Not executed locally** (requires native PG16 `initdb`/`pg_ctl` binaries via `PGBIN` on Windows) |

---

## 4. Database Installation, Upgrade & Schema Consistency

- **Fresh Database (`zypoops_fresh_verify`, disposable):** Executed v1.1 `bootstrap-db-roles.sql` (`zop_runtime` `NOBYPASSRLS`, `GRANT zop_runtime TO zop_admin`) and `prisma migrate deploy`. All 10 migrations (`001_o0` through `010_recovery_site_metadata_and_oidc_state`) applied cleanly (`Database schema is up to date!`). Dropped disposable `zypoops_fresh_verify` afterward.
- **Existing Database Upgrade (`zypoops_dev`):** `zypoops_dev` already applied v1.0's `010` migration (`checksum: 9377586a6a73`) prior to v1.1 integration, preserving `admin@zyposoft.com` in `zop.operator_account`. Because v1.1 edited `010_recovery_site_metadata_and_oidc_state/migration.sql` in-place rather than introducing `011_*`, `pnpm db:migrate:dev` reports `No pending migrations to apply` and does **not** apply v1.1's `zop_runtime` `INSERT/UPDATE/DELETE` grants on `zop.tenant`, `zop.installation`, or `zop.operator_role` to `zypoops_dev`.
- **Schema Consistency (`prisma migrate diff` on `zypoops_fresh_verify`):** Exited with status `2` due to remaining drift between `packages/database/schema.prisma` and SQL migrations:
  - `customer_legal_entity.contact_email` (`VarChar(240)` vs `VARCHAR(200)`) and `support_tier` (`VarChar(60)` vs `VARCHAR(40)`).
  - `oidc_auth_transaction.code_verifier` (`VarChar(128)` vs `VARCHAR(256)`) and index name (`idx_oidc_auth_tx_expires` vs `idx_oidc_auth_transaction_expires_at`).
  - Missing Prisma foreign keys on `licence_proposal` (`tenant_id`, `(tenant_id, site_id)`) and `operator_admin_audit` (`actor_operator_id`, `target_operator_id`).
  - `site_authoriser_key.valid_from` (`@default(now())` vs `transaction_timestamp()`).

---

## 5. Authentication, Password Recovery, and Business Workflow Evidence

- **NestJS HTTP Application:** `services/ops-api/src/main.ts` (`OpsAppModule` importing `OperationsModule` + 8 modules) started on `127.0.0.1:4100`. `GET /healthz` returned `200 {"status":"ok","service":"zypoops-ops-api"}`; `GET /readyz` returned `200 {"status":"ready","checks":{"postgres":{"ok":true},"keycloak":{"ok":true}}}`.
- **Password Recovery (Mailpit):** Executed `Forgot password?` on Keycloak (`http://127.0.0.1:8080`), received real email `"Reset your ZypoOps One password"` from `no-reply@zypoops.local` in Mailpit (`127.0.0.1:8025`), followed action-token link, set new password, and advanced to `webauthn-register`.
- **WebAuthn MFA (`BLOCKED` — Major Architectural/Config Defect):** After `pnpm ops:configure-realm` bound `zypoops-browser-webauthn` (`webAuthnPolicyRpId: '127.0.0.1'`, `KC_HOSTNAME: http://127.0.0.1:8080`), attempting passkey registration in Playwright Chromium with a CDP CTAP2 virtual authenticator failed with:
  `Passkey Error: Passkey registration result is invalid. SecurityError: This is an invalid domain.`
  *(W3C WebAuthn forbids IPv4 literals such as `127.0.0.1` as RP ID / origin hostname; requires a valid domain such as `localhost` across Keycloak, `.env.dev`, and `operator_account.issuer`.)*
- **Operator Lifecycle & Product Catalogue (`api` mode):** Using a PostgreSQL-backed session (`zop.operator_session`), verified `GET /api/v1/profile/me`, `POST /api/v1/operators` (Keycloak invite + Mailpit `"Update Your Account"` email), operator deactivation (`PATCH /api/v1/operators/:id/status` -> `401` on target session), `POST /api/v1/auth/logout`, and full live UI `/products/new` + `/products/:id` create/edit/module/edition v1 & v2/reload persistence + 404 `ErrorState`.
- **Customer / Site / Installation / Licence Tenant-Scoped Workflows (`BLOCKED` — Major Architectural Defect):**
  - On `zypoops_dev`: `POST /api/v1/provisioning/customers-with-site` returned `500` (`P2010 / 42501: ERROR: permission denied for table tenant`) due to missing v1.1 `010` grants.
  - On fresh v1.1 DB `zypoops_fresh_verify` (`127.0.0.1:4101`): `POST /api/v1/provisioning/customers-with-site` returned `201`, **and immediately afterward `GET /api/v1/customers` returned `200 { total: 0 }`** because `SessionService.verifyToken` queries `zop.operator_role` inside `db.runAsRuntime()` (`SET LOCAL ROLE zop_runtime` + `app.tenant_id = ''`), which fails closed under Migration `002_runtime`'s `FORCE ROW LEVEL SECURITY` policy on `zop.operator_role` (and `zop.site`/`zop.installation` likewise require non-empty `app.tenant_id` and `app.site_id`).

---

## 6. Finding Closure Matrix (v1.1 Local Verification)

| Finding | Sev | Status | Notes |
| :--- | :--- | :--- | :--- |
| `ZOP-F-001` | P0 | `OPEN` | SQL columns/queries implemented, but live `zop.site` reads/writes under `zop_runtime` fail closed due to `002_runtime` RLS (`ZOP-F-002`). |
| `ZOP-F-002` | P0 | `OPEN` | `SET LOCAL ROLE zop_runtime` executes mandatorily, but `SessionService.verifyToken` (`zop.operator_role`), `CustomersService`, `SitesService`, and `InstallationsService` fail closed under `002_runtime` `FORCE ROW LEVEL SECURITY` (`app.tenant_id = ''` / `app.site_id = ''`), and existing `zypoops_dev` lacks v1.1 `010` grants (`42501`). |
| `ZOP-F-003` | P0 | `VERIFIED_CLOSED` | `bootstrap-db-roles.sql` + migrations `001`–`010` succeed on fresh `zypoops_fresh_verify`. |
| `ZOP-F-004` | P0 | `IMPLEMENTED_UNVERIFIED` | Static DTO and `test:recovery` checks pass; live UI blocked behind `ZOP-F-002` tenant/site RLS. |
| `ZOP-F-005` | P0 | `VERIFIED_CLOSED` | `test:recovery` (`10/10`), `test:live` (`5/5`), fixture Playwright (`7/7`), and live smoke Playwright (`2/2`) executed and passed. |
| `ZOP-F-006` | P0 | `BLOCKED` | `zypoops-browser-webauthn` fails in Chromium with `SecurityError: This is an invalid domain.` because `webAuthnPolicyRpId` / `KC_HOSTNAME` uses IPv4 `127.0.0.1` instead of a valid domain (`localhost`). |
| `ZOP-F-007` | P0 | `VERIFIED_CLOSED` | NestJS `OpsAppModule` serves `/healthz`, `/readyz`, PG OIDC transactions, structured JSON logs, and shutdown hooks. |
| `ZOP-F-008` | P1 | `VERIFIED_CLOSED` | Single authoritative NestJS HTTP application in `services/ops-api/src/main.ts` imports `OperationsModule` and all 8 modules; legacy `http/*.ts` handlers deleted. |
| `ZOP-F-009` | P1 | `OPEN` | `prisma validate` and `prisma generate` pass, but `prisma migrate diff` still shows minor type/index/FK drift against `001`–`010`. |
| `ZOP-F-010` | P1 | `VERIFIED_CLOSED` | Zero raw `fetch()` calls in `features/`; StrictMode `QueryClient` abort bug fixed; UI error states verified live. |
| `ZOP-F-011` | P1 | `OPEN` | Overview/alerts/activity endpoints run and `/api/v1/deployments` returns `X-ZypoOps-Feature-Status: APPROVAL_GATED`, while live tenant-scoped counts remain `0` under `ZOP-F-002`. |
| `ZOP-F-012` | P1 | `VERIFIED_CLOSED` | Product catalogue, module, edition v1+v2, and operator controls verified via `OperationsApiClient` + `useMutation` (licence transitions verified statically & aligned to Migration 008 CHECK constraint). |
| `ZOP-F-013` | P2 | `VERIFIED_CLOSED` | JWKS 10m TTL cache + 5s `AbortSignal.timeout` implemented in `OidcService`. |
| `ZOP-F-014` | P2 | `VERIFIED_CLOSED` | `pnpm-workspace.yaml` unifies `apps/*`, `packages/*`, `services/*`; superseded files removed and `.env.local` untracked. |
| `ZOP-F-015` | P2 | `VERIFIED_CLOSED` | Legacy monolithic handlers removed and replaced by modular NestJS services/controllers. |
| `ZOP-F-016` | P3 | `VERIFIED_CLOSED` | `console.spec.ts` passes `7/7` using `SEED_FIXTURE` with `lib/fleet.ts` removed. |
| `ZOP-GOV-001` | GOV | `APPROVAL_GATED` | `OD01`–`OD08`, `BATCH2-IAM`, `AUX-01` remain blank / unapproved. |
| `ZOP-GOV-002` | GOV | `APPROVAL_GATED` | Authoritative document index preserved without altering governance approvals. |

---

## 7. Required Architectural Decisions for Major Defects

1. **Control-Plane RLS Identity & Cross-Tenant Role Discovery (`OD01` / `ZOP-F-002`):**
   - **Affected Files:** `services/ops-api/src/common/database.service.ts`, `services/ops-api/src/auth/session.service.ts`, `services/ops-api/src/customers/customers.module.ts`, `services/ops-api/src/sites/sites.module.ts`, `services/ops-api/src/installations/installations.module.ts`, `services/ops-api/src/operators/operators.module.ts`, `packages/database/migrations/002_runtime/migration.sql`.
   - **Runtime Evidence:** `POST /api/v1/provisioning/customers-with-site` -> `201`, followed by `GET /api/v1/customers` -> `200 { total: 0 }` on `zypoops_fresh_verify` because `SessionService.verifyToken` reads `zop.operator_role` inside `runAsRuntime()` (`app.tenant_id = ''`), returning `0` rows under `002_runtime` `FORCE ROW LEVEL SECURITY`.
   - **Required Decision:** Approve an authoritative PostgreSQL pattern for control-plane operator role discovery and tenant-wide (`scope_site_id IS NULL`) `site`/`installation` listing under `zop_runtime` (e.g., dedicated `SECURITY DEFINER` lookup functions owned by `zop_migrate` with `SET search_path = pg_catalog`, or explicit `app.operator_subject` RLS policy on `zop.operator_role`).
2. **WebAuthn Relying Party Domain (`ZOP-F-006`):**
   - **Affected Files:** `infrastructure/local-development/docker-compose.yml`, `infrastructure/local-development/configure-dev-realm.mjs`, `infrastructure/local-development/keycloak/zypoops-dev-realm.json`, `.env.dev`, `zop.operator_account.issuer`.
   - **Runtime Evidence:** `Passkey Error: Passkey registration result is invalid. SecurityError: This is an invalid domain.` on `http://127.0.0.1:8080`.
   - **Required Decision:** Approve switching the local dev IdP origin/RP ID from IPv4 `127.0.0.1` to a valid domain (`http://localhost:8080` / `rpId: 'localhost'`) and migrating existing `zop.operator_account.issuer` bindings accordingly.
3. **Additive Migration `011` for Existing Databases:**
   - **Affected Files:** `packages/database/migrations/010_recovery_site_metadata_and_oidc_state/migration.sql`.
   - **Runtime Evidence:** `zypoops_dev` failed with `P2010 / 42501: ERROR: permission denied for table tenant` because v1.0's `010` was already applied and v1.1 modified `010` in-place rather than shipping `011_*`.
   - **Required Decision:** Move v1.1's `010` delta (`zop_runtime` grants, `site.display_name` `DEFAULT ''`, `code_verifier` `VARCHAR(256)`) into an additive `011_*` migration so existing upgraded DBs receive it via `prisma migrate deploy`.
