# ZypoOps One — Engineering Recovery v1.1 Implementation Manifest

- **Repository:** `https://github.com/zyposofttech/ZypoOps-One`
- **Actual Supplied Archive Baseline SHA:** `94165ea73e3afbb59817177255ab0feb193aeaec` *(reconciled directly against the uploaded `ZypoOps-One-94165ea73e3afbb59817177255ab0feb193aeaec` archive; supersedes v1.0's `c6ba87ec` base)*
- **Preserved Management Runtime Baseline:** `16fb94c28103df6a0b6ec99cba8f6d57b6c53259`
- **Recovery Version:** `v1.1 — Architectural Completion`

## Summary of Architectural Completions Over v1.0
1. **Single Authoritative NestJS HTTP Application (`services/ops-api/src/`):** Replaced the raw `node:http` server (`server.ts`) and 1,801-line monolithic `admin-catalogue-handlers.ts` with `OpsAppModule` (`@nestjs/platform-express` + `NestFactory.create`) importing preserved `OperationsModule` alongside 8 cohesive domain modules (`auth/`, `health/`, `fleet/`, `customers/`, `sites/`, `installations/`, `operators/`, `products/`, `licensing/`). `services/ops-api/http/server.ts` is reduced to a 4-line compatibility forwarder to `../src/main.ts`.
2. **Mandatory Non-Owner Runtime DB Isolation (`DatabaseService`):** Removed the optional `ZOP_ENFORCE_RUNTIME_ROLE` toggle. `DatabaseService.runScoped()` and `runAsRuntime()` ALWAYS execute `SET LOCAL ROLE zop_runtime` (NOBYPASSRLS) and fail closed if tenant scope is missing, while supporting a separate `DATABASE_RUNTIME_URL`.
3. **Phishing-Resistant WebAuthn MFA Flow (No Unapproved TOTP):** Removed `CONFIGURE_TOTP` from `zypoops-dev-realm.json` and added an explicit `zypoops-browser-webauthn` Keycloak authentication flow requiring `webauthn-authenticator` at sign-in, plus idempotent non-destructive provisioning in `configure-dev-realm.mjs`.
4. **Unified Frontend Shared Data Architecture:** Extended `OperationsApiClient` (`contracts/api-client.ts`) and `DevFixtureOperationsApiClient` (`dev-fleet-fixture.ts`) with typed Product, Licence, Profile, and Operator Invitation/Assignment methods, and eliminated **all** raw feature-level `fetch()` calls across `product-catalogue.tsx`, `licence-management.tsx`, `my-profile.tsx`, and `operator-detail.tsx`.
5. **Workspace & Live Playwright Separation:** Unified `apps/*` into root `pnpm-workspace.yaml`, added `apps/operations-console/playwright.live.config.ts` + `tests-live/live-smoke.spec.ts` separate from the fixture-based Playwright suite, and updated CI (`.github/workflows/foundation.yml`).

## Preserved Governance Boundaries
- `NODE_ENV=production` refusal, `ZOP_DEV_INTEGRATION_APPROVED=true`, `403 SIGNING_APPROVAL_REQUIRED` MC-08 signing gate, maker-checker constraints, `AUX-01`, and blank human approval signatures (`OD01`–`OD08`, `BATCH2-IAM`, `AUX-01`) remain strictly intact.
- **Production Readiness:** `NO_GO` (pending local Gemini CLI runtime verification and formal human governance approvals).
