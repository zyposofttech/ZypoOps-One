# ZypoOps One — Authoritative Document Index (ZOP-GOV-002)

This index establishes the single authoritative map of technical, governance, and implementation documents present in the `ZypoOps-One` repository, and explicitly notes external specifications not yet committed to `docs/`.

## 1. Architecture Decision Records (`docs/adr/`)
- `docs/adr/CONSOLIDATED_DECISION_REGISTER.md` — Master governance approval register (`OD01`–`OD08`, `BATCH2-IAM`, `AUX-01`).
- `docs/adr/ADR-O1-3R1-001-Configuration-Temporal-Authority.md` — Configuration & temporal authority model.
- `docs/adr/BATCH2_IAM_AND_INTEGRATION_DECISION_PROPOSAL.md` — Local Keycloak OIDC + PostgreSQL session architecture.
- `docs/adr/OD01_FOR_APPROVAL.md` through `docs/adr/OD08_FOR_APPROVAL.md` — Individual operational decisions awaiting human sign-off.

## 2. Implementation Baselines (`docs/implementation/`)
- `docs/implementation/ZypoOps-One-Engineering-Recovery-v1.0.md` — Consolidated Engineering Recovery v1.0 (R1–R8) remediation record.
- `docs/implementation/ZypoOps-Batch3-Administration-Products-Licensing.md` — Batch 3 Administration, Product Catalogue, and Licensing baseline.
- `docs/implementation/ZypoOps-Batch2-Live-Integration.md` — Batch 2 live Keycloak + PostgreSQL integration.
- `docs/implementation/ZypoOps-P2-Login-And-Recovery.md` — Editorial login, OIDC PKCE, and Keycloak recovery flows.
- `docs/implementation/O1-Sprint-3-API-Service-Catalogue.md` — Canonical NestJS domain service catalogue (`RegistryService`, `CatalogueService`, `EnrolmentService`, `JobService`, `ReadinessService`, `EvidenceService`, `OnboardingService`).
- `docs/implementation/O1-Sprint-3R.3.md` — Preserved Sprint 3R.3 management runtime baseline (`MC-01`–`MC-14`, `AUX-01`, `LOCAL-01`).

## 3. External Specifications Not Yet Committed to `docs/`
- **Standalone ZypoOps One Architecture Specification & BRD:** Not yet committed in `docs/standards/`. Do not claim formal compliance against uncommitted versions.
- **ZypoDesign / ZypoSoft Editorial Formal Design System Specification:** Visual tokens are implemented in `apps/operations-console` and `infrastructure/local-development/keycloak/themes/zypoops/`, but the standalone formal design-system specification document is not yet committed in `docs/standards/`.
