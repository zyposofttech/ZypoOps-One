# ZypoOps One — Batch 2 Implementation Report (P2 + P3 + P4)

**Baseline Commit:** `5b3d0a0668c0507e5fc0935b10ad8dfaed6b788a`  
**Date:** 5 December 2026  
**Status:** Permitted frontend application foundation, login-first enforcement, BFF auth boundary, Operator/Customer/Site/Installation workflows, and Wave C decision proposal complete. Live OIDC IdP and PostgreSQL-backed NestJS HTTP adapters remain disconnected pending formal sign-off on `docs/adr/BATCH2_IAM_AND_INTEGRATION_DECISION_PROPOSAL.md`.  
**Design-System Conformance:** **UNVERIFIED** (formal ZypoDesign documents reside in external ChatGPT project context and were not supplied in this repository).

---

## 1. Implemented & Verified Scope vs. Approval-Gated Interfaces

| Wave | Status | What Was Implemented | Remaining Gate / Dependency |
|---|---|---|---|
| **Wave A — Login-First Startup** | **Implemented** | Removed default `dev-fixture` fallback in `config/app-config.ts`. Added server-side `middleware.ts` redirecting unauthenticated operational routes to `/login?next=...` with zero dashboard flash and loop prevention (`auth/return-path.ts`). Removed default preview operator from normal mode. | None (works immediately on `pnpm dev`). |
| **Wave B — Enterprise Login UI** | **Implemented** | Standalone `/login` independent of dashboard shell, light/dark theme toggle, inline label-row validation, `?reason=expired\|invalid\|denied\|unavailable` banners, WebAuthn break-glass recovery guidance, zero password input, zero public preview button. | Live OIDC redirect activates once OD05/Q05 IdP is configured. |
| **Wave C — IAM & Integration Decisions** | **Implemented** | Consolidated decision proposal in `docs/adr/BATCH2_IAM_AND_INTEGRATION_DECISION_PROPOSAL.md` covering Entra ID/Auth0 recommendation, dev vs. prod IdP separation, PKCE + WebAuthn MFA, RLS `SET LOCAL`, narrow Sprint 4 HTTP scope, and explicit preservation of the prior AUX-01 condition. | Human sign-off by Security & Architecture Authorities. |
| **Wave D — Operator IAM** | **Interface + BFF Ready (Disconnected)** | Implemented `AuthProvider` (`loading`/`authenticated`/`unauthenticated`/`expired`/`unconfigured`), server-side `/api/auth/session` and `/api/auth/logout` BFF routes clearing `zypoops_session` HttpOnly cookie, and least-privilege `ROLE_PERMISSIONS` (keeping future privileged permissions unassigned). | NestJS OIDC callback & PostgreSQL `007_operator_iam_sessions` migration await OD05/Q05 approval. |
| **Wave E — Operator Management** | **UI & Contracts Implemented** | Added `/operators`, `/operators/new`, and `/operators/[id]` (directory, IdP-delegated provisioning without passwords, role & tenant/site assignments, activation/deactivation, session revocation, activity history). | Backend `/api/v1/operators*` HTTP adapter awaits P2/Sprint 4 approval. |
| **Wave F — Customer Management** | **UI & Contracts Implemented** | Enhanced `/customers/[id]` with canonical lifecycle governance (`ACTIVE` <-> `SUSPENDED_FOR_ONBOARDING` -> `EXITED`, blocking unauthorised `EXITED` reactivation with `LIFECYCLE_APPROVAL_REQUIRED`), additional site registration link, and scoped activity. | Backend `/api/v1/provisioning/customers-with-site` & `/api/v1/customers*` HTTP adapter awaits P3 approval. |
| **Wave G — Site Management** | **UI & Contracts Implemented** | Added `/sites/new` for registering additional sites under existing customers (`RegistryService.createSite`), updated `/sites` and `/sites/[id]` with ownership transfer ceremony notice (`SIGNED_TRANSFER_CEREMONY_REQUIRED`) and installation registration CTA. | Backend `/api/v1/sites*` HTTP adapter awaits P3 approval. |
| **Wave H — Installation Management** | **UI & Contracts Implemented** | Added `/installations/new` (`RegistryService.register` semantics: UUID, product, SHA-256 host binding digest, optional predecessor UUID) and `/installations/[id]` (component freshness breakdown). Newly registered installations display `REGISTERED`, `UNENROLLED`, and `UNKNOWN` health without fabricating heartbeats. | Backend `/api/v1/installations*` HTTP adapter awaits P3 approval. |
| **Wave I — HTTP API & Data Integration** | **Client Wired / Server Gated** | `HttpOperationsApiClient` wired to canonical `/api/v1/*` routes and fails closed (`TRANSPORT_DISCONNECTED`) when `NEXT_PUBLIC_ZYPOOPS_API_BASE_URL` is unset. Frozen Sprint 3R.3 backend (`services/ops-api`) and migrations `001`–`006` remain untouched. | Narrow Sprint 4 HTTP/BFF NestJS controller layer awaits Decision 2 sign-off. |
| **Wave J — Dashboard Integration** | **Implemented** | `OperationsDashboard` handles a fresh empty database (`0` customers, `0` sites, `0` installations) with a clean onboarding CTA and renders an empty telemetry state instead of a fake connectivity chart when `points.length === 0`. | Live DB metrics populate once Wave I HTTP adapter is connected. |
| **Wave K — Database Integrity** | **Preserved** | Existing migrations `001_o0`–`006_proposal_confirmation` and `packages/database/schema.prisma` left 100% untouched. Additive `007_operator_iam_sessions` proposed in Wave C. | Additive migration awaits OD05/Q05 approval. |
| **Wave L — End-to-End Testing** | **Frontend Suite Updated** | Updated `tests/console.spec.ts` covering login-first UI (no preview button, no password field, reason banners), operator provisioning, atomic customer+site onboarding, additional site registration, installation registration with `UNKNOWN` health, and zero `localStorage` business persistence. | Full PostgreSQL + real Dev IdP E2E acceptance test runs once Decision 1 & 2 are approved and NestJS HTTP adapters are connected. |

---

## 2. Startup & Verification Commands

### Normal Application Mode (Login-First)
```powershell
pnpm --dir apps/operations-console dev
# Opening http://127.0.0.1:3410 immediately redirects server-side to /login
# with zero dashboard flash and honest OD05/Q05 configuration status.
```

### Verification Suite (`D:\ZypoOps-One`)
```powershell
pnpm --dir apps/operations-console lint
pnpm --dir apps/operations-console typecheck
pnpm --dir apps/operations-console build
pnpm --dir apps/operations-console test
```
