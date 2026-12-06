# ZypoOps One — Batch 3 Functional Completion Report

- **Baseline Commit:** `c6ba87ec457534a519dd53a3a4c50a861b90a33a`
- **Date:** 2026-12-06
- **Scope Status:** Functionally Implemented & Statically Audited for Permitted Local Integration Scope (Not Production Ready)

## 1. Capability Status Matrix

| Capability | Status | Notes |
| --- | --- | --- |
| Wave A — Backend ESLint fix (`canAccessTenant` actively enforced) | **IMPLEMENTED** | Resolves CI run `47618971363` |
| Wave B — Additive Migration `009_batch3_functional_completion` & canonical operator status (`INVITED`/`ACTIVE`/`DEACTIVATED`) | **IMPLEMENTED** | Preserves migrations `001`–`008` untouched |
| Wave C — Assignment-bound RBAC (`hasGlobalPermission`, `hasTenantPermission`, `hasSitePermission`) & fail-closed `FORCE ROW LEVEL SECURITY` on `zop.licence_proposal` | **IMPLEMENTED** | Site-scoped roles cannot leak across sibling sites |
| Wave D — Genuine Keycloak operator invitation (`keycloak-admin.ts`), immutable `issuer+sub` binding, retry invite, assignment removal | **IMPLEMENTED** | Uses `execute-actions-email` (zero password collection in Console) |
| Wave E — My Profile (`/profile`, active sessions, revoke other sessions, Keycloak account link) | **IMPLEMENTED** | Self-service role escalation disabled |
| Waves F & G — Product Catalogue metadata/lifecycle updates, transactional edition-to-module association (`zop.edition_module`), dependency validation | **IMPLEMENTED** | Preserves immutable `product_key` & historical revisions |
| Wave H — Scoped `GET /api/v1/licences/:id`, strict proposal state machine, maker-checker approval check (`approved_by <> created_by`) | **IMPLEMENTED** | Unsigned proposals never counted as effective entitlements |
| Wave I — Scope-correct `/api/v1/activity`, `/api/v1/alerts`, `/api/v1/search` | **IMPLEMENTED** | Append-only `operator_admin_event` enforced for `zop_runtime` |
| Wave J — Live end-to-end verification (PostgreSQL + Keycloak + Mailpit on `D:\ZypoOps-One`) | **NOT_IMPLEMENTED** (Pending local run) | Offline sandbox has no Docker/PostgreSQL/Keycloak |
| Signed MC-08 entitlement issuance & OD08 offline continuity sign-off | **APPROVAL_GATED** | Returns `403 SIGNING_APPROVAL_REQUIRED` |
| Privileged remote deployment, Agent enrolment, production certificate issuance, `AUX-01` | **APPROVAL_GATED** | Explicitly excluded; frozen Agent/Helper untouched |

## 2. Local Verification Commands (`D:\ZypoOps-One`)

```powershell
# 1. Extract Batch 3 Completion patch
tar -xf "$HOME\Downloads\ZypoOps-One-Batch3-Completion.zip" -C "D:\ZypoOps-One"

# 2. Apply additive Migration 009 (non-destructive)
Get-Content packages\database\migrations\009_batch3_functional_completion\migration.sql -Raw | docker exec -i zypoops-postgres-ops psql -v ON_ERROR_STOP=1 -U zop_admin -d zypoops_dev

# 3. Run full lint, typecheck, regression tests, and Playwright suite
pnpm lint
pnpm typecheck
node --test tests/batch3-functional-regression.test.mjs
pnpm --dir apps/operations-console lint
pnpm --dir apps/operations-console typecheck
pnpm --dir apps/operations-console build
pnpm --dir apps/operations-console test
```
