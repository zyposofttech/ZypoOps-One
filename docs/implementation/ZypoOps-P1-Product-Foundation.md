# ZypoOps One — P1 Product Foundation Report

**Baseline:** Frontend `b128e788b9a7adc6daf516c2a7ac18e4d4ade717` · Frozen Backend `16fb94c28103df6a0b6ec99cba8f6d57b6c53259`  
**Date:** 5 December 2026  
**Scope:** Waves A through G — Production-Intended Application Foundation (`apps/operations-console`)

---

## 1. Mandatory Source Document Inventory & Applicability

| Requested Document | Repository Status | Location / Applicability to ZypoOps One |
|---|---|---|
| Zyposoft Operations Platform Master BRD v1.2 | **Available** | `docs/Zyposoft_Operations_Platform_Master_BRD_v1.2.pdf` (and `docs/implementation/specifications/`). Authoritative product scope & non-clinical control-plane charter. |
| O0 Consolidated Technical Architecture v1.2 | **Available** | `docs/Zyposoft_Operations_Platform_O0_Consolidated_Remediation_v1.2.pdf`. Authoritative technical baseline, trust boundaries, MC-01..MC-14, RLS, and helper isolation. |
| O1 Sprint 3 API Service Catalogue | **Available** | `docs/implementation/O1-Sprint-3-API-Service-Catalogue.md`. Authoritative internal NestJS service contracts (`RegistryService`, `EnrolmentService`, `CatalogueService`, `ReadinessService`, `EvidenceService`, `JobService`, `OnboardingService`). |
| Architecture Decision Records (OD01–OD08) | **Available (Proposed)** | `docs/adr/OD01_FOR_APPROVAL.md` – `OD08_FOR_APPROVAL.md`. Governance gates including OD05/Q05 (Operator IAM & RLS). |
| ZypoSono One Master BRD v1.5 | **Available (Reference Only)** | `docs/ZypoSono_One_Master_BRD_v1.5.pdf`. First managed product reference; clinical rules NOT substituted into central ops. |
| ZypoDiagnostic One Master BRD v2.1 | **Available (Out of Scope)** | `docs/ZypoDiagnostic_One_Master_BRD_v2.1.pdf`. Clinical diagnostic product BRD; explicitly NOT substituted for ZypoOps One operations requirements. |
| ZypoOps architecture specification (standalone) | **Unavailable in repo** | Covered in practice by O0 Consolidated Technical Architecture v1.2 + Sprint 1–3R.3 implementation reports. |
| Technology baseline (standalone) | **Unavailable in repo** | Pinned in `package.json`, `apps/operations-console/package.json`, `.node-version`, `go.mod`, and `pnpm-lock.yaml`. |
| Repository structure / Module system / Data & contracts / Dependency integration register (standalone) | **Unavailable in repo** | Derived directly from repository tree, `packages/management-contracts/`, `packages/database/schema.prisma`, and `services/ops-api/modules/`. |
| ZypoDesign System v1.0 / Design tokens / Component catalogue / UX Interaction Standard / Accessibility Standard / Login UI Specification | **Unavailable in repo** | Formal standalone PDFs/Markdown specs are not present in this repository. Wave B & Wave E preserve the approved visual identity in `apps/operations-console/app/styles.css`, standardise semantic tokens and WCAG-aligned interactive primitives, and apply Zyposoft's calm, zero-layout-shift login UX standard. |

---

## 2. Waves A–G Summary

### Wave A — Application Architecture
Established clear, maintainable ownership inside `apps/operations-console/` without creating empty placeholder modules:
- `app/`: App Router routes (preserving all 8 working operational screens + adding `/login`, `/access-denied`, `/session-expired`).
- `config/`: Typed `AppConfig` (`config/app-config.ts`) with fail-closed production defaults (`api` mode in production, `dev-fixture` in local dev) and zero embedded secrets.
- `contracts/`: Canonical domain contracts, structured backend/transport errors, pagination/filtering, and `OperationsApiClient` + `HttpOperationsApiClient`.
- `auth/`: Authentication types, permission matrix (`ROLE_PERMISSIONS`, `ROUTE_PERMISSIONS`), and honest `AuthProvider`.
- `data/`: Typed `QueryClient` (caching, `AbortController` cancellation, prefix invalidation, deduplication, `useQuery`, `useMutation`), canonical validation (`validation.ts`), `DataProvider`, and isolated `data/fixtures/dev-fleet-fixture.ts`.
- `components/ui/` & `components/shell/`: Standardised design-system primitives and permission-aware protected shell.
- `features/`: Modular feature implementations for `dashboard`, `customers`, `sites`, `installations`, `deployments`, `alerts`, `activity`, and `auth`.

### Wave B — Design System
Preserved the established teal/slate visual identity (`--accent: #12685e` / `#80dfc5`, `--canvas: #f5f7f8` / `#10191e`, dark connectivity surface `#142d38`, Inter Variable typography) while adding semantic spacing, radius, elevation, and typography tokens in `app/styles.css` and standardising all required primitives under `components/ui/`:
- `Button`, `Input`, `Select`, `Checkbox`, `FormField` (including inline label-row validation with zero layout shift)
- `DataTable`, `Pagination`, `SearchField`, `FilterBar`
- `StatusBadge`, `Card`, `Skeleton`, `EmptyState`, `ErrorState` (with structured error code, dependency note, and contextual retry), `ToastProvider` / `useToast`
- `Dialog`, `Drawer`, `ConfirmationDialog`, `Tooltip`, `Dropdown`
- `PageHeader`, `PanelHeader`, `Breadcrumb`, `Tabs`, `Brand`, `IconTile`, `DetailPanel`

### Wave C — API & Domain Data Contracts
Inspected all 9 `services/ops-api/modules/*.ts` services, `docs/implementation/O1-Sprint-3-API-Service-Catalogue.md`, and `packages/database/schema.prisma`.

#### Backend Capability Mapping

| Frontend Capability | Classification | Backend Reference / Status | Dependency |
|---|---|---|---|
| Atomic customer + initial site onboarding (`createCustomerWithInitialSite`) | **1. Existing backend-supported operation** | `RegistryService.createSite(p, site, customer)` — creates `tenant`, `customer_legal_entity`, and `site` in one transaction. No standalone `createCustomer` API exists. | P3 HTTP provisioning adapter + OD05 operator IAM |
| Update customer metadata & lifecycle | **1. Existing backend-supported operation** | `RegistryService.updateCustomer` (`ACTIVE` <-> `SUSPENDED_FOR_ONBOARDING` -> `EXITED`). | P3 HTTP adapter + OD05 IAM |
| Scoped site inventory (`getSiteById` / installations at site) | **1. Existing backend-supported operation** | `RegistryService.inventory` (single-site cursor `1–100`). | P3 HTTP read adapter + OD05 RLS context |
| Installation component health & entitlement status | **1. Existing backend-supported operation** | `EvidenceService.status` (`components[]`, `freshness: FRESH\|STALE\|UNKNOWN`, `current`, `lastKnown`, `entitlement`). Stale health is never equated with current health. | P3 HTTP read adapter + redaction layer |
| Single-site hash-chained audit history | **1. Existing backend-supported operation** | `OnboardingService.history` (cursor `1–100`). | P3 HTTP read adapter |
| Single-job delivery & receipt status | **1. Existing backend-supported operation** | `JobService.deliveryStatus` (redacted — signed terminal wire withheld from ordinary UI responses). | P3 HTTP read adapter |
| Fleet overview KPIs, cross-tenant/cross-site customer list, site list, installation list | **2. Required read-model projection** | Not present in Sprint 3R.3 (`O1-Sprint-3-API-Service-Catalogue.md` explicitly defers fleet lists, cross-installation pagination, filtering, and presentation endpoints to Sprint 4). | Sprint 4 acceptance gate + RLS-safe read-model queries |
| Fleet deployments list, alert aggregations, global workspace search | **3. Required future HTTP adapter** | Presentation projections aggregating `management_job`, `health_sample`, and `entitlement` without exposing `signed_wire` or internal secrets. | Sprint 4 HTTP presentation gateway |
| Operator authentication, session cookies, MFA & role resolution | **4. Operation requiring outstanding approval** | `SyntheticContext.authenticate` is strictly test-only (`NODE_ENV=test`). | **OD05 / Q05** (Managed OIDC + WebAuthn MFA & break-glass) |
| Site ownership transfer, `EXITED` reactivation, `LOCAL-01` config apply, production job dispatch | **4. Operation requiring outstanding approval** | Returns `SIGNED_TRANSFER_CEREMONY_REQUIRED`, `LIFECYCLE_APPROVAL_REQUIRED`, `JOINT_LOCAL01_APPROVAL_REQUIRED`. | **OD01–OD08, Q01–Q07**, Sprint 4 independent acceptance gate |

### Wave D — Application Data Management
- Removed `localStorage` customer business-record persistence (`zypoops-console.customers.v1`).
- Retained `localStorage` strictly for non-sensitive UI preferences (`zypoops-console.theme`, `zypoops-console.notifications-read`).
- Moved synthetic data into `data/fixtures/dev-fleet-fixture.ts` (in-memory session mutations only).
- `HttpOperationsApiClient` fails closed with structured `TRANSPORT_DISCONNECTED` / `ADAPTER_NOT_APPROVED` errors in `'api'` mode and never silently falls back to synthetic data.

### Wave E — Identity & Application Shell
- Added `/login` (`LoginScreen`), `/access-denied` (`AccessDeniedScreen`), and `/session-expired` (`SessionExpiredScreen`).
- `AppShell` enforces permission-aware navigation filtering, route guards, and honest operator session display (`Unauthenticated (IAM pending OD05/Q05)` — never claims a mock profile is authenticated, zero hardcoded passwords).

### Wave F — Existing Module Improvements
Refactored all 8 existing screens into `features/` using `useQuery` / `useMutation` and `components/ui`:
1. Operations Dashboard (`/`)
2. Customer Management (`/customers`, `/customers/[id]`)
3. Customer & Initial Site Onboarding (`/customers/new`, aligned atomically with `RegistryService.createSite`)
4. Site Management (`/sites`, `/sites/[id]`)
5. Installation Inventory (`/installations`, with explicit `Freshness` and `Health` columns)
6. Deployment Overview (`/deployments`)
7. Alert Centre (`/alerts`)
8. Operational Activity (`/activity`)

### Wave G — Development Quality & CI
- Updated `apps/operations-console/package.json` lint scope to include all new directories (`app auth components config contracts data features lib tests`) while keeping `pnpm-lock.yaml` dependencies unchanged.
- Added dedicated `operations-console` job to `.github/workflows/foundation.yml` (install, lint, typecheck, build, Playwright Chromium browser tests) while preserving the `foundation` backend CI job intact.
- Updated root `README.md` and expanded `apps/operations-console/tests/console.spec.ts`.

---

## 3. Next Batch Preparation (P2 & P3)

### P2 — Identity and Access Management

**Actual Governance Blockers (require human sign-off before production enablement):**
1. **OD05 / Q05 Approval:** Formal selection of Managed OIDC provider, WebAuthn/passkey MFA policy, break-glass recovery procedure, and operator account lifecycle.
2. **Operator Role & Tenant Mapping Policy:** Confirmation of how OIDC claims map to `zop.operator_role` (`provisioner`, `operator`, `readonly_auditor`) and tenant/site RLS bindings (`SET LOCAL`).

**Ordinary Engineering Tasks (ready once OD05/Q05 is signed):**
1. Implement NestJS HTTP Auth Guard + HttpOnly/Secure/SameSite session cookie exchange (BFF pattern or token-exchange endpoint in `services/ops-api`).
2. Replace `AuthProvider`'s `beginOidcSignIn` stub with real OIDC authorization-code + PKCE redirect and `/api/auth/session` introspection.
3. Enforce server-side session expiry (`401 UNAUTHENTICATED` -> `/session-expired`) and RBAC denials (`403 FORBIDDEN` -> `/access-denied`).

### P3 — Persistent Customer, Site and Installation Management

**Actual Governance Blockers:**
1. **Sprint 4 Independent Acceptance Gate:** Required before adding cross-site fleet list/pagination read models and production HTTP ingress to `services/ops-api`.
2. **P2 Operator IAM:** Required so every HTTP request carries a verified operator identity into PostgreSQL RLS (`TenantDatabase.run`).

**Smallest Authorised Integration Boundary:**
Expose a minimal, redacted, read/provision HTTP adapter layer over the frozen Sprint 3R.3 core (without exposing `signed_wire`, keys, or privileged job dispatch):
1. `POST /api/v1/provisioning/customers-with-site` -> delegates strictly to `RegistryService.createSite` (requires `provisioner` role).
2. `GET /api/v1/fleet/overview`, `GET /api/v1/customers`, `GET /api/v1/sites`, `GET /api/v1/installations` -> RLS-scoped, cursor/page-bounded (`1–100`) read-model projections combining `RegistryService.inventory` and `EvidenceService.status`.
3. `GET /api/v1/sites/:siteId/activity` -> delegates to `OnboardingService.history`.

**Ordinary Engineering Tasks (once boundary is approved):**
1. Wire `HttpOperationsApiClient` methods to the approved `/api/v1/*` routes using `requestJson`.
2. Add contract integration tests against the disposable PostgreSQL 16 harness verifying tenant/site RLS isolation through HTTP.
3. Run Playwright E2E suite against the real loopback HTTP API + PostgreSQL test cluster.
