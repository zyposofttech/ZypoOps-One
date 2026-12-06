# ZypoOps One — Batch 3: Core Administration, Product Catalogue & Licence Management

- **Baseline Commit:** `72bcf2ebdf78ec4d84db70ad045e25be7b746bc2`
- **Date:** 2026-12-06
- **Status:** Implemented & Statically Audited (Live Runtime Verification Pending Local Execution on `D:\ZypoOps-One`)

## 1. Implemented Functionality

### Wave A — Ordinary Corrections & Hardening
- **Frontend TS2345 Fix (CI run `47615417276`):** Replaced `'customers:write'` in `apps/operations-console/components/shell/app-shell.tsx` with canonical `'customers:register'`.
- **`.env.dev` Git Hygiene:** Updated `.gitignore` to exclude `.env`, `.env.dev`, `.env.local`, and `.env.*.local` while preserving `.env.example` and `.env.dev.example`. Run `git rm --cached .env.dev` locally to untrack without deleting the local file.
- **Credential Rotation Required (Previously Committed in `.env.dev`):** Rotate `OPS_DB_PASSWORD`, `KC_DB_PASSWORD`, `KC_ADMIN_PASSWORD`, and update `DATABASE_URL` locally before any shared environment use.
- **Strict Scope & RLS Hardening (`services/ops-api/http/session.ts`):** Separated `authorizedTenants` (`scope_site_id IS NULL` only) from `authorizedSites` (`(tenantId, siteId)` pairs) so site-scoped operators cannot inherit tenant-wide access across sibling sites. Added `canAccessTenant`, `canAccessSite`, `visibleTenantIds`, and `runWithRlsScope` using parameterized `set_config('app.tenant_id', ...)` / `set_config('app.site_id', ...)`.

### Wave B — Complete Operator Management
- Added backend HTTP endpoints in `services/ops-api/http/admin-catalogue-handlers.ts` and `services/ops-api/http/server.ts`:
  - `GET /api/v1/operators/:id` (operator details, role/customer/site assignments, active session count)
  - `POST /api/v1/operators` (duplicate email check, `PENDING_ENROLMENT` persistence, optional tenant/site assignment, append-only admin event)
  - `PATCH /api/v1/operators/:id/status` (activate/suspend/deactivate with self-lockout protection and automatic PostgreSQL session revocation)
  - `POST /api/v1/operators/:id/assignments` (assign role and customer/site scope)
  - `POST /api/v1/operators/:id/revoke-sessions`

### Wave C — My Profile & Account Settings
- Added `GET /api/v1/profile/me` and `POST /api/v1/profile/revoke-other-sessions`.
- Added `/profile` (`apps/operations-console/app/profile/page.tsx` + `features/profile/my-profile.tsx`) showing registered identity, roles, active sessions, revoke-other-sessions action, Sign out, and direct Keycloak Account Console link for password & MFA management (zero password collection in Next.js).

### Waves D & E — Customer, Site & Installation Completion
- Added missing backend `GET /api/v1/installations/:id` with strict site-scope verification (`canAccessSite`), returning canonical `REGISTERED` / `UNENROLLED` / `Unknown` health without fabricating Agent heartbeats.

### Waves F & G — Product Catalogue, Editions & Capability Modules
- Added additive Migration `008_catalogue_licensing_admin` (`zop.product_catalogue`, `zop.product_edition`, `zop.product_module`, `zop.edition_module`) preserving migrations `001`–`007` untouched.
- Added `GET/POST /api/v1/products`, `GET /api/v1/products/:id`, `POST /api/v1/products/:id/editions`, `POST /api/v1/products/:id/modules`.
- Added `/products`, `/products/new`, and `/products/[id]` preserving immutable canonical `product_key` semantics and versioned editions.

### Wave H — Licence Management & Controlled Proposals
- Added `zop.licence_proposal` with RLS enabled and immutable `edition_snapshot` JSONB so edition edits never silently alter existing customer proposals.
- Added `GET/POST /api/v1/licences` and `PATCH /api/v1/licences/:id/status` distinguishing `DRAFT | PROPOSED | APPROVED | ISSUED | EFFECTIVE | EXPIRED | REVOKED` and keeping `WARN_ONLY_CLINICAL_CONTINUITY` explicit.
- Added `/licences`, `/licences/new`, and `/licences/[id]`. Unsigned proposals are never counted as effective entitlements.

### Waves I, J & L — Real Alerts/Activity/Search & Approved Full-Screen Studio Layout
- Connected `/api/v1/alerts`, `/api/v1/activity`, and `/api/v1/search` to live PostgreSQL records (`zop.entitlement`, `zop.licence_proposal`, `zop.operator_admin_event`, `zop.customer_legal_entity`, `zop.site`, `zop.product_catalogue`).
- Implemented the approved full-screen working canvas (`max-width: none; width: 100%`), expandable/collapsible studio sidebar (`68px` icon rail / `220px` labeled sidebar), dedicated sidebar **Sign out** button, and Commercial (`Products`, `Licences`) + Administration (`Operators`, `My Profile`) navigation while preserving the ZypoSoft Editorial login screens untouched.

## 2. Approval-Gated Functionality (Explicitly Enforced)
- **Signed MC-08 Entitlement Issuance:** `PATCH /api/v1/licences/:id/status` with `ISSUED` or `EFFECTIVE` returns `403 SIGNING_APPROVAL_REQUIRED` pending cryptographic signing authority and OD08 offline continuity sign-off.
- **Privileged Remote Deployments & Agent Enrolment:** Excluded from Batch 3 (`/api/v1/deployments` returns `[]`; certificate issuance and Agent/Helper execution remain frozen).
- **Governance Sign-Offs:** Blank human approval signatures in `docs/adr/BATCH2_IAM_AND_INTEGRATION_DECISION_PROPOSAL.md` and `AUX-01` remain unwaived. Not production-ready.

## 3. Missing Source Documents (Noted Honestly)
- Full binary PDFs for *Zyposoft Operations Platform Master BRD v1.2*, *O0 Consolidated Technical Architecture v1.2*, and *ZypoDesign* live outside the repository archive; implementation adheres strictly to the verified Prisma schema, `services/ops-api/modules/*` contracts, and prior Batch 1/2/P2 implementation documents present in the repository.

## 4. Local Verification Commands (`D:\ZypoOps-One`)
Because this offline sandbox lacks Docker, PostgreSQL, Keycloak, and `node_modules`, run Wave M verification locally:

```powershell
# 1. Extract Batch 3 files and untrack .env.dev without deleting your local copy
tar -xf "$HOME\Downloads\ZypoOps-One-Batch3-Admin-Products-Licensing.zip" -C "D:\ZypoOps-One"
git rm --cached .env.dev

# 2. Apply additive Migration 008 to local PostgreSQL
Get-Content packages\database\migrations\008_catalogue_licensing_admin\migration.sql -Raw | docker exec -i zypoops-postgres-ops psql -U zop_admin -d zypoops_dev

# 3. Restart backend & run full lint / typecheck / build / Playwright suite
pnpm lint
pnpm typecheck
pnpm --dir apps/operations-console lint
pnpm --dir apps/operations-console typecheck
pnpm --dir apps/operations-console build
pnpm --dir apps/operations-console test
```
