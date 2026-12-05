# ZypoOps-One

**A product-neutral operations and deployment control plane for Zyposoft software.**

ZypoOps One is being developed to manage the lifecycle of Zyposoft applications installed at customer locations: site registration, secure agent identity, software release delivery, operational health, authorised maintenance, and auditable execution.

The platform separates **central operations management** from **customer-local application data and clinical control**. It is designed to support ZypoSono One initially and additional Zyposoft products through the same management protocols, without embedding product-specific clinical logic in the Site Agent.

> **Project status:** Active development. The Sprint 3R.3 backend remains frozen pending the Sprint 4 acceptance gate. The P1 Operations Console application foundation (`apps/operations-console`) establishes the production-intended frontend architecture, design system, typed domain/API contracts, data-management layer, and identity UI structure without enabling unapproved production IAM or restricted management ingress. The platform is **not approved for customer deployment, production-trust integration or clinical use**.

## What ZypoOps One is designed to do

- **Manage multiple products and sites:** A shared operational model for customer organisations, installations, agents and globally reusable signed software artifacts.
- **Verify management commands:** Contract-based messages with Ed25519/ES256 signatures, signing-key purpose restrictions, tenant/site binding and replay protection.
- **Support controlled updates:** Signed release references, site-authorised actions, local readiness checks, backup evidence and recoverable execution workflows.
- **Keep sites operational during disconnections:** A local Go agent with a durable SQLite WAL ledger and resilient receipt handling.
- **Preserve customer data boundaries:** Patient records, medical images and clinical decisions remain with the customer-local application; routine central PHI collection is outside the management model.
- **Provide accountable operations:** Tenant isolation, structured technical telemetry and traceable execution evidence.

## Architecture

```text
                    CENTRAL OPERATIONS
       +---------------------------------------------------+
       | Operations Console   | NestJS Operations API      |
       | (Next.js 16 / React) | (Frozen Sprint 3R.3 core)  |
       | PostgreSQL + Prisma  | Signed jobs / audit trail  |
       +----------------------+----------------------------+
                                      |
                         Outbound agent connection
                                      |
                    CUSTOMER SITE / ON-PREMISES
       +---------------------------------------------------+
       | Go Site Agent                                     |
       | - Contract and signature verification             |
       | - SQLite WAL job and receipt ledger               |
       | - Offline/restart recovery                        |
       +----------------------------+----------------------+
                                    | Restricted Unix socket
       +----------------------------v----------------------+
       | Local Helper (independent authorisation boundary) |
       | - Peer credential validation                      |
       | - Signature / consent / artifact re-verification  |
       | - Allow-listed operations                         |
       +----------------------------+----------------------+
                                    |
                   Product-specific local management API
                       +------------+-------------+
                       |                          |
                 ZypoSono One             Other Zyposoft apps
                 (local authority)         (local authority)
```

## Technology stack

| Layer | Technologies |
|---|---|
| Operations Console (`apps/operations-console`) | Next.js 16, React 19, TypeScript 5.9, Lucide React, Inter Variable, Playwright |
| Backend foundation (`services/ops-api`) | NestJS 11, TypeScript, Node.js 24 |
| Database (`packages/database`) | PostgreSQL 16, Prisma 6, row-level security |
| Site-side services | Go, SQLite WAL, Linux Unix-domain sockets |
| Contracts | JSON Schema Draft 2020-12; MC-01–MC-14, AUX-01 and LOCAL-01 |
| Security foundation | RFC 8785 canonical JSON, Ed25519, ES256, key-purpose and site-scope enforcement |
| Tooling and CI | pnpm 10, Go tests, Node test runner, Playwright, GitHub Actions |

Exact versions are pinned in [`package.json`](package.json), [`apps/operations-console/package.json`](apps/operations-console/package.json), [`.node-version`](.node-version), [`go.mod`](go.mod), `pnpm-lock.yaml` and `go.sum`.

## Repository layout

```text
.github/workflows/          Foundation & Operations Console CI
apps/
  operations-console/       Next.js 16 Operations Console (P1 application foundation)
    app/                    App Router routes (overview, customers, sites, installations,
                            deployments, alerts, activity, login, access-denied, session-expired)
    auth/                   Authentication, session state and permission interfaces
    components/
      ui/                   Standardised Zyposoft design-system primitives
      shell/                Permission-aware protected application shell
    config/                 Typed application configuration (fail-closed production defaults)
    contracts/              Canonical domain contracts, structured errors and HTTP API client
    data/                   Typed query/mutation manager, validation schemas and dev fixture adapter
    features/               Modular feature screens (dashboard, customers, sites, installations,
                            deployments, alerts, activity, auth)
    tests/                  Playwright browser tests and test utilities
packages/
  database/                 Prisma models, SQL migrations and tenant context
  management-contracts/     Schemas, generated types and strict decoding
  signing-ts/               TypeScript signing and verification
  signing-go/               Go signing and verification
  local-policy/             Site-side authorisation rules
  local-store/              SQLite access
services/
  ops-api/                  NestJS application-context foundation (Sprint 3R.3 frozen)
  site-agent/               Go Site Agent and recovery tests
  local-helper/             Restricted helper and Linux socket tests
infrastructure/
  local-development/        Disposable PostgreSQL integration harness
tests/                      Contracts, cryptography, tenancy and fixtures
docs/
  adr/                      Proposed architecture decision records (OD01–OD08)
  implementation/           Sprint reports, P1 Product Foundation report and specifications
```

## Local development

### Prerequisites

- Node.js (`24.14.0`, see `.node-version`) and `pnpm@10.32.1`.
- Go toolchain version specified in `go.mod` (required for interoperability and Go tests).
- PostgreSQL **16** binaries (`initdb`, `pg_ctl`, `postgres`, `psql`) for the isolated database tests.
- A Linux environment (or WSL2) for `SO_PEERCRED` socket tests.

### Install workspace and frontend dependencies

```powershell
git clone https://github.com/zyposofttech/ZypoOps-One.git
cd ZypoOps-One
corepack enable
pnpm install --frozen-lockfile
pnpm generate
pnpm db:generate
pnpm --dir apps/operations-console install --frozen-lockfile
```

### Run the Operations Console (`apps/operations-console`)

```powershell
# Local development with isolated in-memory fixture adapter (no localStorage business data)
pnpm --dir apps/operations-console dev
# Open http://127.0.0.1:3410
```

### Operations Console verification commands

```powershell
pnpm --dir apps/operations-console lint
pnpm --dir apps/operations-console typecheck
pnpm --dir apps/operations-console build
pnpm --dir apps/operations-console exec playwright install chromium
pnpm --dir apps/operations-console test
```

### Operations Console environment configuration

| Variable | Values | Default | Purpose |
|---|---|---|---|
| `NEXT_PUBLIC_ZYPOOPS_DATA_SOURCE` | `api` \| `dev-fixture` | `dev-fixture` in dev; `api` in production | Selects controlled HTTP API client (`api`, fails closed when disconnected) vs. explicit isolated dev/test fixture adapter (`dev-fixture`). Never silently falls back from `api` to fixtures. |
| `NEXT_PUBLIC_ZYPOOPS_API_BASE_URL` | `https://...` or `http://127.0.0.1:...` | unset (disconnected) | Base URL for future authorised Operations API HTTP gateway (P2/P3). |
| `NEXT_PUBLIC_ZYPOOPS_IAM_CONFIGURED` | `true` \| `false` | `false` | Indicates whether managed OIDC/WebAuthn IdP integration (OD05/Q05) is active. |

### Run backend foundation checks

```powershell
pnpm lint
pnpm typecheck
pnpm test
pnpm test:interop
go vet ./...
go test -count=1 ./...
```

### Test PostgreSQL tenant isolation

```powershell
$env:PGBIN = 'C:\Program Files\PostgreSQL\16\bin'
node infrastructure/local-development/tenancy.mjs
```

## Implementation boundaries & security posture

- **Frozen backend:** The Sprint 3R.3 backend (`services/ops-api`) remains frozen; no unrestricted HTTP management ingress is enabled.
- **No `localStorage` business persistence:** Customer and site records are never stored in browser `localStorage`; `localStorage` is restricted strictly to non-sensitive UI preferences (theme, notification read state).
- **No synthetic production auth:** The login UI and operator profile never claim a mock profile is authenticated or embed hardcoded credentials; production operator sign-in awaits **OD05 / Q05** approval (P2).
- **Clinical separation:** The local clinical application remains authoritative for patient records, DICOM studies and clinical workflows.
- **Governance:** Architecture decisions **OD01–OD08**, policy choices **Q01–Q07**, and the Sprint 4 independent acceptance gate remain pending before production deployment.

## Documentation

- [P1 Product Foundation report & backend capability mapping](docs/implementation/ZypoOps-P1-Product-Foundation.md)
- [O1 Sprint 3 API service catalogue](docs/implementation/O1-Sprint-3-API-Service-Catalogue.md)
- [Architecture decisions awaiting approval](docs/adr/)
- [Operations Platform Master BRD v1.2](docs/implementation/specifications/Zyposoft_Operations_Platform_Master_BRD_v1.2.pdf)
- [O0 Consolidated Technical Design v1.2](docs/implementation/specifications/Zyposoft_Operations_Platform_O0_Consolidated_Remediation_v1.2.pdf)
- [ZypoSono One Master BRD v1.5](docs/implementation/specifications/ZypoSono_One_Master_BRD_v1.5.pdf)

## Project ownership

Developed by **Zyposoft Technologies Private Limited**.

The repository is publicly visible, but **no licence file is currently published**. Do not assume that public visibility grants permission to reuse or redistribute the source. For collaboration, licensing or deployment enquiries, contact Zyposoft through its official channels.
