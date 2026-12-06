# ZypoOps One — Consolidated Governance & Decision Register (ZOP-GOV-001)

This register tracks all formal architectural, security, and operational decisions governing ZypoOps One.

**Integrity Rule:** Human approval fields MUST remain blank until explicitly signed by the designated authority. No automated workflow or engineering batch may fabricate or pre-fill approvals.

| Decision ID | Source Document | Scope / Dependency | Current Status | Blocking Impact | Approver | Date |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **OD01** | `docs/adr/OD01_FOR_APPROVAL.md` | Identity & tenant isolation model | `PENDING_HUMAN_APPROVAL` | Production release gate | *(Blank)* | *(Blank)* |
| **OD02** | `docs/adr/OD02_FOR_APPROVAL.md` | Site ownership & transfer ceremony | `PENDING_HUMAN_APPROVAL` | Production site transfer | *(Blank)* | *(Blank)* |
| **OD03** | `docs/adr/OD03_FOR_APPROVAL.md` | Health freshness & staleness semantics | `PENDING_HUMAN_APPROVAL` | Production SLA alerting | *(Blank)* | *(Blank)* |
| **OD04** | `docs/adr/OD04_FOR_APPROVAL.md` | Operational audit & evidence retention | `PENDING_HUMAN_APPROVAL` | Production compliance sign-off | *(Blank)* | *(Blank)* |
| **OD05** | `docs/adr/OD05_FOR_APPROVAL.md` | Production HTTP/BFF ingress & NestJS runtime exposure | `PENDING_HUMAN_APPROVAL` | `NODE_ENV=production` activation | *(Blank)* | *(Blank)* |
| **OD06** | `docs/adr/OD06_FOR_APPROVAL.md` | Privileged deployment & remote agent dispatch | `PENDING_HUMAN_APPROVAL` | `/api/v1/deployments` dispatch | *(Blank)* | *(Blank)* |
| **OD07** | `docs/adr/OD07_FOR_APPROVAL.md` | Support diagnostic bundle & session access | `PENDING_HUMAN_APPROVAL` | Remote support bundles | *(Blank)* | *(Blank)* |
| **OD08** | `docs/adr/OD08_FOR_APPROVAL.md` | Cryptographic MC-08 licence signing authority & KMS | `PENDING_HUMAN_APPROVAL` | Signed MC-08 issuance (`403 SIGNING_APPROVAL_REQUIRED`) | *(Blank)* | *(Blank)* |
| **BATCH2-IAM** | `docs/adr/BATCH2_IAM_AND_INTEGRATION_DECISION_PROPOSAL.md` | Local Keycloak OIDC + PostgreSQL session BFF integration | `LOCAL_DEV_OPT_IN_ONLY` | Production IAM cutover | *(Blank)* | *(Blank)* |
| **AUX-01** | `docs/implementation/O1-Sprint-3R.3.md` | Auxiliary runtime / non-clinical boundary condition | `PENDING_HUMAN_APPROVAL` | Production operational sign-off | *(Blank)* | *(Blank)* |
