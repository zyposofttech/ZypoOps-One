# ZypoOps One — Consolidated Engineering Recovery v1.0 (R1–R8)

- **Repository:** `https://github.com/zyposofttech/ZypoOps-One`
- **Package Base Commit:** `c6ba87ec457534a519dd53a3a4c50a861b90a33a` *(latest uploaded archive; assessment also referenced `94165ea73e3afbb59817177255ab0feb193aeaec`)*
- **Preserved Management Runtime Baseline:** `16fb94c28103df6a0b6ec99cba8f6d57b6c53259`
- **Delivery Mode:** Changed-files-only archive (`ZypoOps-One-Engineering-Recovery-v1.0.zip`) for local integration and live verification by Gemini CLI on `D:\ZypoOps-One`.

## 1. Preserved Invariants & Governance Boundaries
- Go Site Management Agent, Go Local Helper, `MC-01`–`MC-14`, `AUX-01`, `LOCAL-01`, Migrations `001`–`009` (untouched; additive Migration `010` only), `TenantDatabase`, Sprint 3R.3 NestJS domain services, Keycloak ZypoSoft Editorial login theme, and Operations Console shell are preserved intact.
- `NODE_ENV=production` refusal, `ZOP_DEV_INTEGRATION_APPROVED=true` opt-in guard, signed MC-08 issuance gate (`403 SIGNING_APPROVAL_REQUIRED`), and blank human approval signatures remain strictly enforced.
- No Device Profile Registry, Agent enrolment, or privileged remote deployment was started.

## 2. Finding-by-Finding Remediation Matrix

| Finding ID | Severity | Area | Remediation Implemented | Sandbox Status |
| :--- | :--- | :--- | :--- | :--- |
| `ZOP-F-001` | P0 | `s.display_name` SQL crashes | Added `display_name` (backfilled from `site_code`), `city`, `region` to `zop.site` in Migration `010`; updated `admin-catalogue-handlers.ts`, `handlers.ts`, `site-install-handlers.ts` | `IMPLEMENTED_UNVERIFIED` *(live PG pending)* |
| `ZOP-F-002` | P0 | RLS bypass / `zop_runtime` | Added `SET LOCAL ROLE zop_runtime` inside `runWithRlsScope` (`session.ts`) when `ZOP_ENFORCE_RUNTIME_ROLE=true` + guarded `zop_runtime` grants in Migration `010` | `IMPLEMENTED_UNVERIFIED` *(live PG pending)* |
| `ZOP-F-003` | P0 | Fresh DB migration failure | Added idempotent `infrastructure/local-development/bootstrap-db-roles.sql` creating `zop_migrate`, `zop_runtime`, `zop_synthetic_provision` prior to `prisma migrate deploy` | `IMPLEMENTED_UNVERIFIED` *(live PG pending)* |
| `ZOP-F-004` | P0 | Installation detail DTO crash | Aligned `handleGetInstallationById` in `admin-catalogue-handlers.ts` to canonical `InstallationDetailResponse` (`components: []`, `currentHealth`, `registrationStatus`, `agentStatus`, `version: null`, `customer.legalName`, real `site` fields) | `IMPLEMENTED_UNVERIFIED` *(live UI pending)* |
| `ZOP-F-005` | P0 | Tautological regression tests | Replaced `tests/batch3-functional-regression.test.mjs` with genuine source/schema/realm/DTO tests + added `tests/recovery-live-integration.test.mjs` | `VERIFIED_STATIC_SANDBOX` *(live suite pending)* |
| `ZOP-F-006` | P0 | Missing MFA in Keycloak realm | Enabled `webauthn-register` (`defaultAction: true`, `webAuthnPolicyUserVerificationRequirement: "required"`) and `CONFIGURE_TOTP` in `zypoops-dev-realm.json` | `IMPLEMENTED_UNVERIFIED` *(Keycloak import pending)* |
| `ZOP-F-007` | P0 | Raw HTTP runtime / OIDC state / probes | Added `/healthz`, `/readyz`, PostgreSQL `zop.oidc_auth_transaction` (`oidc-state.ts`), structured JSON logging (`logger.ts`), zero silent 500 swallowing, and graceful `SIGTERM`/`SIGINT` shutdown | `IMPLEMENTED_UNVERIFIED` *(live server pending)* |
| `ZOP-F-008` | P1 | Split-brain NestJS vs HTTP | Added `services/ops-api/http/ops-nest-adapter.ts` bridging preserved `OperationsModule` with the HTTP runtime as the documented composition path while preserving `NODE_ENV=production` refusal | `IMPLEMENTED_UNVERIFIED` |
| `ZOP-F-009` | P1 | Prisma schema drift | Synced `packages/database/schema.prisma` with all 10 models (`operator_account`, `operator_session`, `operator_admin_audit`, `product_catalogue`, `product_edition`, `product_module`, `edition_module`, `licence_proposal`, `operator_admin_event`, `oidc_auth_transaction`) and new columns | `IMPLEMENTED_UNVERIFIED` *(`prisma validate` pending)* |
| `ZOP-F-010` | P1 | Silent UI error swallowing | Added explicit error banners + Retry buttons in `product-catalogue.tsx`, `licence-management.tsx`, and `my-profile.tsx` | `IMPLEMENTED_UNVERIFIED` *(UI build pending)* |
| `ZOP-F-011` | P1 | Dropped geography / empty overview | Persisted `display_name`/`city`/`region`/`contact_email` on customer & site create/read; populated real `regionCount`, `alerts`, `expiringEntitlements`, `recentActivity` in `handleFleetOverview`; added `X-ZypoOps-Feature-Status: APPROVAL_GATED` on `/api/v1/deployments` | `IMPLEMENTED_UNVERIFIED` *(live PG pending)* |
| `ZOP-F-012` | P1 | Missing Batch 3 UI controls | Added Product metadata/lifecycle edit (`PATCH /api/v1/products/:id`), Licence proposal transitions (`PATCH /api/v1/licences/:id/status`), and Operator `Retry invite` + `Add/Remove assignment` controls (`DELETE` added to CORS) | `IMPLEMENTED_UNVERIFIED` *(UI build pending)* |
| `ZOP-F-013` | P2 | Uncached JWKS / no timeout | Added 10-minute TTL JWKS cache (with `kid` miss refresh) and 5-second `AbortSignal.timeout(5000)` in `services/ops-api/http/oidc.ts` | `IMPLEMENTED_UNVERIFIED` |
| `ZOP-F-014` | P2 | Repo hygiene artifacts | Listed `apps/operations-console/.env.local`, `apps/operations-console/pnpm-lock.yaml`, and `REMOVED_FILES.txt` in `FILES_TO_REMOVE.txt` | `PENDING_LOCAL_CLEANUP` |
| `ZOP-F-015` | P2 | Monolithic handler hygiene | Isolated structured logging (`logger.ts`), OIDC state (`oidc-state.ts`), and NestJS composition bridge (`ops-nest-adapter.ts`) out of the HTTP entrypoints | `IMPLEMENTED_UNVERIFIED` |
| `ZOP-F-016` | P3 | Obsolete `lib/fleet.ts` shim | Switched `apps/operations-console/tests/console.spec.ts` to import directly from `../data/fixtures/dev-fleet-fixture` and listed `apps/operations-console/lib/fleet.ts` in `FILES_TO_REMOVE.txt` | `IMPLEMENTED_UNVERIFIED` |
| `ZOP-GOV-001` | GOV | Unapproved governance ADRs | Created `docs/adr/CONSOLIDATED_DECISION_REGISTER.md` with blank human sign-off fields | `APPROVAL_GATED` |
| `ZOP-GOV-002` | GOV | Missing authoritative doc index | Created `docs/standards/AUTHORITATIVE_DOCUMENT_INDEX.md` mapping existing specs and flagging uncommitted standalone specs | `VERIFIED_STATIC_SANDBOX` |

## 3. Honest Production Readiness Assessment
**Production Readiness: `NO_GO` (pending local Gemini CLI runtime verification AND human governance approval of `OD01`–`OD08`, `BATCH2-IAM`, and `AUX-01`).**
