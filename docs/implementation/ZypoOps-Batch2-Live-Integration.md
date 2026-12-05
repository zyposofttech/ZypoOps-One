# ZypoOps One — Batch 2 Live Functional Integration Guide & Status

**Frontend Baseline:** `df8fe5303215e6b2776dc890e02d32b77164a3fc`  
**Frozen Management Runtime Baseline:** `16fb94c28103df6a0b6ec99cba8f6d57b6c53259`  
**Date:** 5 December 2026

---

## 1. Governance & Approval Boundary

- **Development Architecture Implemented:** Isolated local Keycloak (`quay.io/keycloak/keycloak:26.0.7`), OIDC Authorization Code + PKCE S256, PostgreSQL-backed sessions (8h absolute / 30m idle), restricted local loopback HTTP/BFF (`services/ops-api/http/`), and additive Migration `007_operator_iam_sessions`.
- **Approval Safeguards Preserved:**
  - Production OD05/Q05 IdP is **NOT** selected or approved by this batch; `services/ops-api/http/server.ts` refuses to start in `NODE_ENV=production` and requires explicit `ZOP_DEV_INTEGRATION_APPROVED=true` in local dev.
  - Approval signatures in `docs/adr/BATCH2_IAM_AND_INTEGRATION_DECISION_PROPOSAL.md` remain blank for genuine human sign-off.
  - The prior **AUX-01** audit evidence condition remains formally recorded and is **NOT** marked passed or waived.
  - Migrations `001`–`006` and frozen Sprint 3R.3 services (`SyntheticContext`, `RegistryService`, `JobService`, `EvidenceService`, `EnrolmentService`) remain completely untouched.

---

## 2. Local Startup & First-Operator Provisioning (Windows PowerShell on `D:\ZypoOps-One`)

### Step 1 — Configure Local Environment Files (Never Committed)
```powershell
Copy-Item .env.dev.example .env.dev
# Edit .env.dev and replace placeholder passwords (ZOP_DB_ADMIN_PASSWORD, KC_DB_PASSWORD, KC_ADMIN_PASSWORD)

@"
NEXT_PUBLIC_ZYPOOPS_DATA_SOURCE=api
NEXT_PUBLIC_ZYPOOPS_API_BASE_URL=http://127.0.0.1:4100
NEXT_PUBLIC_ZYPOOPS_IAM_CONFIGURED=true
NEXT_PUBLIC_ZYPOOPS_IDP_NAME=Local Keycloak (zypoops-dev)
"@ | Set-Content apps\operations-console\.env.local
```

### Step 2 — Start PostgreSQL 16 + Isolated Local Keycloak
```powershell
docker compose --env-file .env.dev -f infrastructure/local-development/docker-compose.yml up -d
```

### Step 3 — Apply Migrations (`001`–`007`) to Local Operations DB
```powershell
# Load .env.dev DATABASE_URL into current shell, then run:
pnpm db:migrate:dev
```

### Step 4 — Provision Your First Individual Operator Account
```powershell
$env:KC_ADMIN_PASSWORD = '<your-kc-admin-password-from-.env.dev>'
$env:FIRST_OPERATOR_EMAIL = 'admin@zyposoft.local'
$env:FIRST_OPERATOR_NAME = 'Local Operations Admin'
$env:FIRST_OPERATOR_PASSWORD = '<choose-a-local-dev-password>'
pnpm ops:provision-operator
```
*(Keycloak handles the username + password + WebAuthn login UI locally at `http://127.0.0.1:8080`—no external cloud OIDC provider is required, and no passwords are stored in the ZypoOps operations database.)*

### Step 5 — Start Backend HTTP/BFF and Frontend Console
```powershell
# Terminal 1 (Backend HTTP/BFF on 127.0.0.1:4100)
pnpm ops:dev

# Terminal 2 (Frontend Console on 127.0.0.1:3410)
pnpm --dir apps/operations-console dev
```
Open `http://127.0.0.1:3410` -> automatically redirects to `/login` -> enter `admin@zyposoft.local` -> click **Continue with Zyposoft SSO** -> sign in at local Keycloak -> lands on the live PostgreSQL-backed dashboard!

---

## 3. Connected vs. Unavailable Functions

| Function | Status | Notes |
|---|---|---|
| OIDC PKCE S256 login, callback, PostgreSQL session (8h/30m), logout | **Connected (Local Dev)** | `services/ops-api/http/{oidc,session,server}.ts` + local Keycloak `zypoops-dev` |
| Customer directory, detail, atomic customer + initial site creation, lifecycle update | **Connected (Local Dev)** | Blocks `EXITED` reactivation (`409 LIFECYCLE_APPROVAL_REQUIRED`) |
| Additional site registration, site directory & detail | **Connected (Local Dev)** | Scoped to authorised tenants |
| Installation registration & inventory | **Connected (Local Dev)** | Initial state `REGISTERED` / `UNENROLLED` / `UNKNOWN` health (no fake telemetry) |
| Live PostgreSQL dashboard counts (zero-state on fresh DB) | **Connected (Local Dev)** | Updates immediately as customers/sites/installations are created |
| Operator directory | **Connected (Local Dev)** | Reads `zop.operator_account` + active `zop.operator_session` counts |
| Operator provisioning / deactivation via HTTP | **Pending** | First operator provisioned via `pnpm ops:provision-operator`; full Keycloak Admin API sync & maker-checker approval remain next step |
| Agent enrolment, certificate issuance, privileged job dispatch, LOCAL-01 apply | **Unavailable (Intentionally Excluded)** | Remains frozen pending Sprint 4 acceptance gate & OD01–OD08 |

---

## 4. Verification Status

- **Sandbox verification:** Static import, TypeScript hygiene, and frozen-backend integrity checks passed (0 modifications to migrations `001`–`006` or frozen `services/ops-api/modules/*`).
- **Pending local execution on `D:\ZypoOps-One`:** Because Docker, PostgreSQL 16, Keycloak, and outbound npm access are unavailable in the offline sandbox VM, the 15-step live E2E acceptance test (Keycloak sign-in -> PostgreSQL persistence -> restart -> logout) has **not yet been executed** and must be run on `D:\ZypoOps-One` before marking Batch 2 functionally complete.
