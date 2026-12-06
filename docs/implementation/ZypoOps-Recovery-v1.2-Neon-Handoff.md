# ZypoOps One — Engineering Recovery v1.2 Architectural Handoff for Gemini Neon

- **Date:** 2026-12-06
- **Prepared By:** Gemini Hydrogen CLI (Local Integration & Verification)
- **Target Branch:** `engineering-recovery`
- **Git HEAD at Start & Verification:** `570a845968653a8769997ea1e4300dce020e4d6f` (*Integrate Engineering Recovery v1.1 and local verification fixes*)
- **Preceding History (`git log -5 --oneline`):** `570a845`, `3630826`, `bc247cd`, `94165ea`, `c6ba87e`
- **Readiness Classification:** `NO_GO` (until architectural blockers `ZOP-F-001`, `ZOP-F-002`, `ZOP-F-006`, `ZOP-F-011` and governance decisions `OD01`–`OD08`, `BATCH2-IAM`, `AUX-01` are resolved)
- **Sanitization Notice:** No database passwords, OIDC secrets, session tokens, reset action-token URLs, or private keys are included in this document.

---

## 1. Exact Git Baseline & Working-Tree Inventory

### 1.1 Preserved v1.1 Local Fixes in `570a845968653a8769997ea1e4300dce020e4d6f`
The local v1.1 integration fixes committed into `engineering-recovery` remain intact:
- `apps/operations-console/data/query-client.tsx` — React 19 StrictMode `fetchQuery` / `useQuery` abort-handling fix for `api` mode.
- `apps/operations-console/data/fixtures/dev-fleet-fixture.ts` — Updated `OperationsError` instantiations to pass `StructuredErrorPayload`.
- `apps/operations-console/.env.local` *(untracked by design)* — Points Console to `NEXT_PUBLIC_ZYPOOPS_DATA_SOURCE=api`, `NEXT_PUBLIC_ZYPOOPS_API_BASE_URL=http://127.0.0.1:4100`, `NEXT_PUBLIC_ZYPOOPS_IAM_CONFIGURED=true`.
- `services/ops-api/src/products/products.module.ts`, `operators/operators.module.ts`, `customers/customers.module.ts`, `sites/sites.module.ts`, `installations/installations.module.ts`, `licensing/licensing.module.ts`, `fleet/fleet.module.ts` — Column alignment (`created_by`, `actor_email`, `target_type`, `::jsonb`, `PENDING_ENROLMENT`), Express 5 parameter handling, and DTO alignment.

### 1.2 Working-Tree Changes Introduced During Engineering Recovery v1.2
| File | Change Type | Purpose |
| :--- | :--- | :--- |
| `packages/database/migrations/011_reconcile_v10_to_v11_upgrade/migration.sql` | Additive SQL migration (`R9.1`) | Non-destructive reconciliation of v1.0->v1.1 upgraded databases (`zop.site.display_name DEFAULT ''`, `zop.customer_legal_entity` width alignment, `zop.oidc_auth_transaction.code_verifier` `VARCHAR(256)` + canonical index `idx_oidc_auth_transaction_expires_at`, and idempotent v1.1 `010` `zop_runtime` privileges). Executes idempotently on fresh DBs and preserves `001`–`010` checksums. |
| `packages/database/schema.prisma` | Prisma schema reconciliation (`R9.1`) | Aligned `customer_legal_entity.contact_email` (`VarChar(200)`), `support_tier` (`VarChar(40)`), `oidc_auth_transaction.code_verifier` (`VarChar(256)` + `idx_oidc_auth_transaction_expires_at`), `site_authoriser_key.valid_from` (`transaction_timestamp()`), and added Prisma relations on `licence_proposal` and `operator_admin_audit` so `prisma migrate diff` reports zero drift on both fresh and upgraded DBs. |
| `apps/operations-console/features/licences/licence-management.tsx` | Ordinary TS defect fix | Aligned `transitionMutation` union and button payloads from stale `'APPROVED_PENDING_SIGNING' | 'REJECTED'` to canonical `'PROPOSED' | 'APPROVED' | 'REVOKED'` matching `contracts/api-client.ts` and `licensing.module.ts`, restoring clean `tsc --noEmit`. |
| `tests/recovery-live-integration.test.mjs` | Live test expansion (`R9.5`) | Expanded authenticated live suite (`ZOP_TEST_SESSION_COOKIE`) to verify `GET /api/v1/operators` and Product CRUD (`POST`, `GET`, `PATCH` to `RETIRED`). |
| `docs/implementation/ZypoOps-Recovery-v1.2-Neon-Handoff.md` | Documentation | This architectural handoff. |
| `docs/implementation/ZypoOps-Engineering-Recovery-v1.2-Verification.md` | Documentation | Full v1.2 local verification report. |

---

## 2. Exact Original Remaining Finding Mapping

Mapped directly from `FINDING_CLOSURE_MATRIX.md` and `docs/implementation/ZypoOps-One-Engineering-Recovery-Local-Verification-v1.1.md`:

| Original ID | Severity | v1.2 Status | Root-Cause Summary |
| :--- | :--- | :--- | :--- |
| `ZOP-F-009` | P1 | **RESOLVED (`R9.1`)** | Schema drift and v1.0->v1.1 Migration `010` reconciliation fixed via `011_reconcile_v10_to_v11_upgrade` and `schema.prisma`; `prisma migrate diff` exits `0` (`No difference detected.`) on both fresh and upgraded DBs. |
| `ZOP-F-002` | **P0** | **BLOCKED (Architecture)** | Mandatory `SET LOCAL ROLE zop_runtime` (`NOBYPASSRLS`) works mechanically, but `SessionService.verifyToken` reads `zop.operator_role` inside `db.runAsRuntime()` (`app.tenant_id = ''`), returning `0` rows under `002_runtime` `FORCE ROW LEVEL SECURITY`. |
| `ZOP-F-001` | **P0** | **BLOCKED (Architecture)** | `002_runtime` `tenant_isolation` on `zop.site` requires **both** `app.tenant_id` AND `id = nullif(current_setting('app.site_id', true), '')::uuid`, blocking tenant-wide site listing (`runScoped(tid, null)` sets `app.site_id = ''`) and `runAsRuntime()` cross-tenant site listing. |
| `ZOP-F-011` | P1 | **BLOCKED (Behind `ZOP-F-002` / `ZOP-F-001`)** | Customer list/detail/update, additional site creation, site detail, installation registration/listing (`ZOP-F-004`), licence proposals, and Overview tenant/site/installation totals are blocked by empty `ctx.authorizedTenants` + `FORCE ROW LEVEL SECURITY`. |
| `ZOP-F-006` | **P0** | **BLOCKED (Config / Identity Migration)** | Keycloak `zypoops-dev` uses `KC_HOSTNAME=http://127.0.0.1:8080` and `webAuthnPolicyRpId="127.0.0.1"`; browsers reject IPv4 literals in WebAuthn (`SecurityError: This is an invalid domain.`). Rebinding `zypoops-dev` to `localhost` changes OIDC `issuer`, impacting existing `zop.operator_account.issuer` bindings. |
| `ZOP-GOV-001` / `ZOP-GOV-002` | GOV (10) | **PENDING HUMAN SIGN-OFF** | `OD01`–`OD08`, `BATCH2-IAM`, `AUX-01` remain unsigned in `docs/adr/CONSOLIDATED_DECISION_REGISTER.md`. |

---

## 3. Blocker A — PostgreSQL `zop_runtime` RLS & Session Authorization Model (`ZOP-F-002`, `ZOP-F-001`, `ZOP-F-011`)

### 3.1 Exact Runtime Failure Matrix Observed Against Live API (`127.0.0.1:4100`) & `zypoops_dev` (Post-Migration 011)

Tested with an active `operations_admin` operator session (`zop.operator_session`, sanitized subject `r92-sub-*`) after `011_reconcile_v10_to_v11_upgrade` applied:

| Operation / Endpoint | Intended Permission / Scope | Expected / Actual DB Runtime Identity | Relevant Tables / Repo | Observed HTTP / SQL Behavior |
| :--- | :--- | :--- | :--- | :--- |
| `POST /api/v1/provisioning/customers-with-site` | `customers:register` (bootstrap customer + initial site + `provisioner` role) | `zop_runtime` | `CustomersService.createWithInitialSite` -> `zop.tenant`, `zop.customer_legal_entity`, `zop.site`, `zop.operator_role` | **HTTP `201`** (direct admin query confirms `tenants: 1, sites: 1, roles: 1` persisted); however uses `runScoped(newTenantId, newSiteId)` as runtime rather than a dedicated audited provisioning boundary. |
| `GET /api/v1/customers` | `customers:read` / all authorized tenants | `zop_runtime` (`app.tenant_id=''`) | `SessionService.verifyToken` (`zop.operator_role`) + `CustomersService.list` (`zop.tenant`) | **HTTP `200 { total: 0, items: [] }`** (`ctx.authorizedTenants` is `[]`; even if populated, `runAsRuntime()` hits `001_o0` `tenant_identity` RLS). |
| `GET /api/v1/customers/:id` & `PATCH /api/v1/customers/:id` | `customers:read` / `customers:manage` on provisioned `tenantId` | `zop_runtime` (`app.tenant_id=''` in `verifyToken`) | `CustomersService.ensureAuthorizedTenant` (`customers.module.ts:25-29`) | **HTTP `404 NOT_FOUND`** (`"Record was not found in your authorised scope."`) because `ctx.authorizedTenants` is empty. |
| `GET /api/v1/sites` | `sites:read` / authorized tenants | `zop_runtime` (`app.tenant_id=''`, `app.site_id=''`) | `SitesService.list` (`zop.site` joined to `zop.tenant`) | **HTTP `200 { total: 0, items: [] }`** (blocked both by empty `authorizedTenants` and `002_runtime` `site` RLS requiring `app.site_id`). |
| `POST /api/v1/sites` & `GET /api/v1/sites/:id` | `sites:manage` / `sites:read` | `zop_runtime` | `SitesService.create` / `SitesService.getById` | **HTTP `404 NOT_FOUND`**. |
| `POST /api/v1/installations` & `GET /api/v1/installations` | `installations:manage` / `installations:read` | `zop_runtime` | `InstallationsService.register` / `list` (`zop.site`, `zop.installation`) | `POST` returns **HTTP `404 NOT_FOUND`**; `GET` returns **HTTP `200 { total: 0, items: [] }`**. |
| `GET /api/v1/fleet/overview` | `customers:read` | `zop_runtime` (`app.tenant_id=''`) | `FleetService.getOverview` (`fleet.module.ts:50-59`) | **HTTP `200 { totalCustomers: 0, totalSites: 0 }`** even when customer/site exist. |
| `POST /api/v1/licences` & `GET /api/v1/licences` | `licences:propose` / `licences:read` | `zop_runtime` | `LicensingService.create` (`licences:propose`) / `list` (`zop.licence_proposal` JOIN `zop.site`) | `POST` returns **HTTP `403 FORBIDDEN`** (`hasSitePermission` fails with empty `siteAssignments`); `GET` returns **HTTP `200 []`** (because `JOIN zop.site` requires non-empty `app.site_id`, while `list` passes `runScoped(tid, null)`). |
| `GET /api/v1/operators/:id` | `operators:read` | `zop_runtime` (`app.tenant_id=''`) | `OperatorsService.getById` (`zop.operator_role`) | Returns `assignments: []` despite `operator_role` rows existing (`POST /operators/:id/assignments` returns `201`). |

*(Note: Prior to Migration `011` reconciling v1.1 `010` grants on `zypoops_dev`, write queries on `zop.tenant` / `zop.site` also failed with PostgreSQL `SQLSTATE 42501: permission denied for table ...` because `zypoops_dev` had applied v1.0's `010` migration checksum `9377586a6a73...` instead of v1.1's `d7eb073d7157...`.)*

### 3.2 Direct PostgreSQL SQL Proof Under `SET LOCAL ROLE zop_runtime`

Executed directly against `zypoops_dev` inside `prisma.$transaction`:
- `SELECT current_user::text` -> `'zop_runtime'`
- With `app.tenant_id = ''`: `SELECT count(*) FROM zop.operator_role WHERE operator_subject = <sub >` -> **`0`**
- With `app.tenant_id = <tid>`: `SELECT count(*) FROM zop.operator_role WHERE operator_subject = <sub >` -> **`2`**
- With `app.tenant_id = <tid>` and `app.site_id = ''`: `SELECT count(*) FROM zop.site WHERE tenant_id = <tid>` -> **`0`**
- With `app.tenant_id = <tid>` and `app.site_id = <sid>`: `SELECT count(*) FROM zop.site WHERE tenant_id = <tid>` -> **`1`**

### 3.3 Exact Source & Migration Excerpts Causing the Conflict

1. **`services/ops-api/src/common/database.service.ts` (`lines 51–74`):**
   - `runScoped(tenantId, siteId, fn)` runs `SET LOCAL ROLE zop_runtime`, sets `app.tenant_id`, and sets `app.site_id` to `''` when `siteId` is `null`.
   - `runAsRuntime(fn)` runs `SET LOCAL ROLE zop_runtime` and sets **both** `app.tenant_id = ''` and `app.site_id = ''`.

2. **`services/ops-api/src/auth/session.service.ts` (`lines 177, 230–241`):**
   ```ts
   return this.db.runAsRuntime(async (tx) => {
     ...
     const roleRows = await tx.$queryRaw<...>`
       SELECT tenant_id::text AS tenant_id, role_code, scope_site_id::text AS scope_site_id
       FROM zop.operator_role
       WHERE operator_subject = ${row.subject}
         AND (valid_until IS NULL OR valid_until > now())
     `;
   ```
   Because `runAsRuntime()` sets `app.tenant_id = ''`, `zop.operator_role`'s RLS policy always filters out every row.

3. **`packages/database/migrations/002_runtime/migration.sql` (`lines 32–43`):**
   ```sql
   FOR r IN SELECT table_name FROM information_schema.columns WHERE table_schema='zop' AND column_name='tenant_id' LOOP
     predicate := 'tenant_id = nullif(current_setting(''app.tenant_id'',true),'''')::uuid';
     IF r.table_name='site' THEN predicate := predicate || ' AND id = nullif(current_setting(''app.site_id'',true),'''')::uuid';
     ELSIF r.table_name='operator_role' THEN predicate := predicate || ' AND (scope_site_id IS NULL OR scope_site_id = nullif(current_setting(''app.site_id'',true),'''')::uuid)';
     ELSIF EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='zop' AND table_name=r.table_name AND column_name='site_id') THEN
       predicate := predicate || ' AND site_id = nullif(current_setting(''app.site_id'',true),'''')::uuid';
     END IF;
     ...
     EXECUTE format('ALTER TABLE zop.%I FORCE ROW LEVEL SECURITY',r.table_name);
   ```
   Notice that **even when `app.tenant_id` is set**, `zop.site` (`id = nullif(app.site_id, '')::uuid`) and `zop.installation` (`site_id = nullif(app.site_id, '')::uuid`) fail closed to `0` rows whenever `app.site_id = ''`. Consequently:
   - `CustomersService.getById` (`customers.module.ts:114, 153-160`) using `runScoped(customerId, null)` returns `sites: []`.
   - `LicensingService.list` (`licensing.module.ts:25, 49-53`) using `runScoped(tid, null)` joins `zop.licence_proposal lp JOIN zop.site s ON s.id = lp.site_id`, returning `[]` even though `009_batch3_functional_completion` updated `licence_proposal`'s own RLS policy to allow empty `app.site_id`.
   - `CustomersService.list` (`customers.module.ts:42`), `SitesService.list` (`sites.module.ts:25`), `InstallationsService.list` (`installations.module.ts:25`), and `FleetService.getOverview` (`fleet.module.ts:50`) all use `runAsRuntime()` (`app.tenant_id = ''`) for cross-tenant control-plane directory views while querying RLS-enforced tables (`zop.tenant`, `zop.customer_legal_entity`, `zop.site`, `zop.installation`).

4. **Customer/Site Provisioning & Update Privileges vs Migration `003`/`004` (`customers.module.ts:216-310`):**
   - `004_central_hardening/migration.sql` (`line 34`) documented *"Runtime receives no UPDATE privilege on registry tables"* and `003_central` used `zop_synthetic_provision` + `operational_audit_event` chained hashing for provisioning tests, whereas v1.1 `010` granted `zop_runtime` `SELECT, INSERT, UPDATE, DELETE` directly on `zop.tenant`, `zop.site`, `zop.installation`, and `zop.operator_role` to unblock runtime NestJS handlers.

### 3.4 Existing Architecture Constraints That Must Not Be Violated
- Do **not** switch runtime connections to `zop_admin` (table owner).
- Do **not** grant `BYPASSRLS` to `zop_runtime` or disable `ENABLE/FORCE ROW LEVEL SECURITY`.
- Do **not** weaken cross-tenant or cross-site isolation for site-scoped operators or remove fail-closed empty-context defaults on untrusted queries.
- Preserve immutability/append-only guarantees on `operator_admin_event` and existing `001`–`011` migration checksums.

### 3.5 Recommended Architectural Fix Needed From Gemini Neon (Design Proposals)
1. **Authenticated Operator Scope Lookup (`ZOP-F-002`):** Replace direct table selection on `zop.operator_role` under empty `app.tenant_id` in `SessionService.verifyToken` (and `OperatorsService.getById`) with a tightly scoped, parameterized, `SECURITY DEFINER` PostgreSQL function (e.g., `zop.read_operator_role_assignments(p_operator_subject text)`, `SET search_path = pg_catalog, zop`, callable by `zop_runtime`, returning only `(id, tenant_id, role_code, scope_site_id)` for non-expired rows matching `p_operator_subject`). Avoid `SECURITY DEFINER` returning unauthenticated data; invoke only after valid `operator_session` verification.
2. **Control-Plane Tenant Directory & Tenant-Wide Queries (`ZOP-F-001`, `ZOP-F-011`):**
   - Stop calling `runAsRuntime()` for multi-tenant lists (`CustomersService.list`, `SitesService.list`, `InstallationsService.list`, `FleetService.getOverview`).
   - Instead, execute **per-authorized-tenant** loops via `db.runScoped(tid, ...)` (or per-site `db.runScoped(tid, siteId, ...)` where site-scoped), AND align RLS/policy predicates on `zop.site` / `zop.installation` (or introduce an explicit session GUC / additive RLS policy pattern such as `app.scope_mode` or `zop.operator_role`-backed policy vs `zop.site_id IS NULL`/wildcard `SECURITY DEFINER` read helper strictly enforcing caller's `operator_subject` + `scope_site_id`), so:
     - When `app.site_id` is set to a UUID, strict single-site isolation holds (`CT-O0-17-CROSS_SITE` invariant preserved).
     - When a tenant-wide authorized operator queries `zop.site` / `zop.installation` / `zop.licence_proposal JOIN zop.site` inside `runScoped(tid, null)` after verified `operator_role` (`scope_site_id IS NULL`), tenant-wide sites and installations are visible **without** weakening site-scoped isolation (`scope_site_id IS NOT NULL`).
   - Make sure existing `tests/tenancy/isolation.test.ts` and Go/TS contract invariants for site-scoped `app.site_id` remain 100% intact.
3. **Provisioning Authority & Audit Alignment:** Clarify (and enforce via additive migration if needed) whether control-plane provisioning (`POST /api/v1/provisioning/customers-with-site`) should execute via a dedicated `SECURITY DEFINER` provisioning procedure / separate `zop_provision` role (recording `operator_admin_event` / `operational_audit_event`) instead of direct `zop_runtime` `UPDATE/DELETE` on `zop.tenant`.

---

## 4. Blocker B — Keycloak WebAuthn Domain & Hostname Identity Alignment (`ZOP-F-006`)

### 4.1 Verified Local Evidence
1. **Current Broken Production/Dev Config (`zypoops-dev`):**
   - `infrastructure/local-development/docker-compose.yml:76`: `KC_HOSTNAME: http://127.0.0.1:8080`
   - `infrastructure/local-development/keycloak/zypoops-dev-realm.json:55`: `"webAuthnPolicyRpId": "127.0.0.1"`
   - `.env.dev` & `services/ops-api/src/auth/oidc.service.ts`: configured with `http://127.0.0.1:8080/realms/zypoops-dev` and `http://127.0.0.1:4100/api/v1/auth/oidc/callback`
   - **Observed Browser Error (Chromium + CDP CTAP2 Virtual Authenticator):**
     - `isSecureContext` on `http://127.0.0.1:8080` is `true`, **yet** clicking Register on `webauthn-register` fails immediately with:
       `Passkey Error: Passkey registration result is invalid. SecurityError: This is an invalid domain.`
     - Reason: Under W3C WebAuthn Level 2/3 Section 5.4.1 / HTML *registrable domain suffix* rules, an IPv4 literal (`127.0.0.1`) is never a valid Relying Party ID (`rp.id`).

2. **Verified Hypothesis on Temporary Isolated `localhost` Test Realm (`zypoops-localhost-test-*`, deleted after test):**
   - Configuring realm `attributes.frontendUrl = "http://localhost:8080"`, `webAuthnPolicyRpId = "localhost"`, `webAuthnPolicyUserVerificationRequirement = "required"`, client redirect/webOrigins on `localhost`, and the identical `zypoops-browser-webauthn` execution flow:
     - `GET http://localhost:8080/realms/<test>/.well-known/openid-configuration` returned `issuer: "http://localhost:8080/realms/<test>"`.
     - Browser `window.isSecureContext === true` on `http://localhost:8080`.
     - **Login #1 (`webauthn-register`)** succeeded with CTAP2 virtual authenticator + passkey label prompt, redirecting with an authorization code.
     - **Login #2 (after clearing cookies)** enforced both username/password AND `#authenticateWebAuthnButton` mandatory WebAuthn verification, succeeding with a second authorization code.

### 4.2 Why This Could Not Be Mutated Unilaterally in v1.2
- `SessionService.createSession` (`session.service.ts:135-145`) binds operators by **`(issuer, subject)`**:
  ```sql
  SELECT id::text AS id, status
  FROM zop.operator_account
  WHERE issuer = ${issuer} AND subject = ${subject}
  ```
- Existing persisted operator accounts in `zypoops_dev` (including `admin@zyposoft.com`) store `issuer = 'http://127.0.0.1:8080/realms/zypoops-dev'`.
- Switching `KC_HOSTNAME` / `OIDC_ISSUER` from `127.0.0.1` to `localhost` without migrating existing `zop.operator_account.issuer` rows (and unifying Console `:3410`, Ops API `:4100`, Keycloak `:8080` SameSite=`Lax` cookie origin, client `redirectUris`, `webOrigins`, and `post.logout.redirect.uris`) would immediately lock out existing operators with `OPERATOR_ACCOUNT_INACTIVE` or break browser session cookies across `127.0.0.1` vs `localhost`.

### 4.3 Exact Changes Needed From Gemini Neon
1. Standardize **all** local dev URLs onto `localhost` across:
   - `infrastructure/local-development/docker-compose.yml` (`KC_HOSTNAME: http://localhost:8080`, `ports` still bound to `127.0.0.1:8080:8080`)
   - `infrastructure/local-development/keycloak/zypoops-dev-realm.json` & `configure-dev-realm.mjs` (`webAuthnPolicyRpId: "localhost"`, `redirectUris: ["http://localhost:4100/api/v1/auth/oidc/callback"]`, `webOrigins: ["http://localhost:3410", "http://localhost:4100"]`, `post.logout.redirect.uris: "http://localhost:3410/login?reason=logged_out"`, keeping internal Docker `backchannel.logout.url: "http://host.docker.internal:4100/..."`)
   - `.env.dev` / `.env.example` & `apps/operations-console/.env.local` / `playwright.live.config.ts` (`http://localhost:3410`, `http://localhost:4100`, `http://localhost:8080`)
   - `infrastructure/local-development/provision-first-operator.mjs`
2. Provide a non-destructive identity-migration path (or idempotent issuer reconciliation step during `provision-first-operator.mjs` / migration) updating existing local dev `zop.operator_account.issuer` from `http://127.0.0.1:8080/realms/zypoops-dev` -> `http://localhost:8080/realms/zypoops-dev` (matching on `(email, subject)` / unique realm binding without duplicating accounts), while preserving mandatory `zypoops-browser-webauthn` MFA.
3. Explicitly note in production deployment docs that HTTPS + real FQDN RP ID is mandatory outside `http://localhost`.

---

## 5. Already-Verified Ordinary Corrections Ready for Next Batch

- **`011_reconcile_v10_to_v11_upgrade/migration.sql` + `packages/database/schema.prisma` (`R9.1`):** Non-destructive upgrade verified on both fresh DB and cloned `zypoops_dev`, plus persistent `zypoops_dev` (`prisma migrate diff` = exit `0`, `No difference detected.`).
- **`apps/operations-console/features/licences/licence-management.tsx`:** Status union mismatch fixed; `pnpm --dir apps/operations-console typecheck`, `lint`, and `build` all pass cleanly.
- **`tests/recovery-live-integration.test.mjs` (`R9.5`):** Authenticated live integration test now exercises `profile/me`, `deployments` gate, `fleet/overview`, `operators`, and Product CRUD (`POST`, `GET`, `PATCH`).

---

## 6. Mandatory Acceptance Scenarios Before Approving Next Batch

When Gemini Neon delivers the updated recovery package, local verification must confirm **every** scenario below passes in full live API mode (`NEXT_PUBLIC_ZYPOOPS_DATA_SOURCE=api`, no dev-fixture, `zop_runtime` `NOBYPASSRLS` enforced):
1. Fresh DB (`001`–`011+`) AND existing upgraded `zypoops_dev` preserve existing rows and pass `prisma migrate diff --exit-code` (`0` drift).
2. Live browser OIDC sign-in on `http://localhost:3410` -> `http://localhost:8080` passes `webauthn-register` AND subsequent Login #2 enforces `webauthn-authenticator` verification -> returns real `zypoops_session` cookie on `localhost`. *(Plus manual check with a physical platform/roaming authenticator).*
3. Authenticated `operations_admin` can create Customer + Initial Site (`POST /api/v1/provisioning/customers-with-site`), immediately see it in `GET /api/v1/customers`, `GET /api/v1/customers/:id`, `GET /api/v1/sites`, `GET /api/v1/fleet/overview`, update customer (`PATCH /api/v1/customers/:id`), add a second site (`POST /api/v1/sites`), register an installation (`POST /api/v1/installations` -> `ZOP-F-004`), and propose + list licence proposals (`POST/GET /api/v1/licences`, preserving `403 MAKER_CHECKER_REQUIRED` & `403 SIGNING_APPROVAL_REQUIRED`).
4. Cross-tenant and cross-site isolation tests verify a single-tenant or single-site scoped operator (`operator_role.scope_site_id` set) **cannot** read or mutate another tenant's or another site's `tenant`, `site`, `installation`, or `licence_proposal` under `zop_runtime` (`FORCE ROW LEVEL SECURITY`).
5. All contract (`31/31`), crypto interop (`2/2`), recovery (`10/10`), live HTTP integration (`5/5+`), Go (`vet` + `test`), Console (`typecheck`, `lint`, `build`, `7/7` fixture Playwright, live Playwright) pass without weakening security or governance gates.
