# O1 Sprint 3R.2 | Durable configuration authority

**Local synthetic implementation and verification complete.** AUD-S3-P2-02 is ready for consolidated independent review alongside the other five Sprint 3R findings. Sprint 4 remains blocked pending publication, exact-SHA hosted CI, verified hosted artifacts and independent acceptance. Six governance blockers remain open, OD01 through OD08 have zero approvals and Q01 through Q07 remain open. Production trust, operator ingress, privileged execution, customer deployment, clinical operation and configuration activation remain outside authorization.

## Decision and implementation

The Architecture Owner of Zyposoft Technologies Private Limited approved ADR-O1-3R1-001 on 4 December 2026. The supplied record and its SHA-256 are preserved in the [ADR](../adr/ADR-O1-3R1-001-Configuration-Temporal-Authority.md). The MC-09 schema and existing service catalogue already support the signed staging input. No normative contract or wire change was necessary. Joint production contract approval and independent finding closure are separate decisions.

Baseline 5a45f1c4df14a036fb53d6c665a06905d54bb132 had source fingerprint f2855c0efe6a3ee8bcf60478a15728062d1f1f3e83d5c2f081864e67124eba69. Hosted run 47276653061 succeeded against that exact SHA. The working-tree candidate fingerprint is 84e76adec68b3a60210242e1e9ab28404737f9c803cbbeddc5d09d74d514229b. It is unpublished. Lint, type checking, Prisma generation, all 31 contract tests and both cryptographic interoperability tests passed. Existing Sprint 2R local execution, 3R.1 dispatch, concurrency, receipt chronology and historical integrity contracts retain their local regression coverage.

Previously the staging response conveyed temporal uncertainty only in memory. Migration 006 adds a nullable commitment to the revision and a separately scoped confirmation table. Only the creating invocation retains a random 256-bit secret. The first transaction commits the exact configuration, commitment and consumed grant together. The service observes acknowledgement within the original conservative database/host deadline, rechecks the dual signature and uses the provisioner connection to call a narrowly granted function. PostgreSQL checks the secret preimage, scoped revision and grant, digest, independent signer, full signed grant hash and authority deadline. Evidence binds observation time and operation identity (revision UUID and one-time approval UUID). Table writes are restricted, the function uses a fixed search path, and FORCE RLS covers the new table. The runtime may read confirmations but cannot insert, alter or invoke the confirming function. Provisioner access alone cannot reproduce a missing preimage.

Absence of confirmation means quarantined. A failed first transaction rolls back its consumption. A successful transaction with a late observation or failed trust check retains its revision and consumed approval. A failure to acknowledge the separate evidence transaction returns STAGED_CONFIRMATION_UNKNOWN; the read-only proposalStatus lookup settles the outcome without another write. Losing the entire staging response is handled by the same grant lookup. Earlier withdrawals serialize with staging; a subsequent withdrawal cannot change a historical observation. Confirmation proves a timely historical staging observation on trusted synthetic clocks. It gives no guarantee about exact physical commit timestamps or current application authority.

The read model returns latest persisted and latest confirmed revisions separately. Effective revision is always null in this management service. There is no activation writer. A fresh attempt for identical content requires new independent consent and a new revision. A direct insert, a crash after the first commit, and all historical rows without evidence remain ineligible. Future application must independently verify current authority, exact digest, LOCAL-01 controls, clinical maintenance locks and readiness.

## Acceptance evidence

| Brief cases | Evidence and expected result |
|---|---|
| A, B, J | Existing expired-consent, lock-wait, audit-wait and both withdrawal orders, plus a deferred constraint rollback after tentative consumption. |
| C, K, O | Late acknowledgement and post-stage signing trust withdrawal leave an unconfirmed latest proposal. An earlier confirmed revision remains distinguishable. |
| D, E, F, G, P | Child killed after each durable boundary. Recovery by grant, denial of reuse, and fresh consent for the same digest. Both outcomes of lost confirmation acknowledgement are tested. |
| H, I | Prior race with two grants and a shared expected revision, plus simultaneous requests sharing the same grant. Only one revision commits. |
| L, M, N | Restricted runtime insertion remains quarantined. Unauthorized direct writes/function calls fail. Scoped reads exclude other tenants and sites. |
| Q, R | Populated migration ledger upgrades through 005 to 006, historical null approvals survive with no confirmation. Database restart preserves all stored states. |
| S, T | Confirmed and quarantined reads both return a null effective revision and retain the independent local approval requirement. |

## Change inventory and verification

Runtime changes are confined to readiness.ts, the Prisma schema, additive migration 006, the PostgreSQL tenancy harness, authority hardening tests, tenancy role checks and the existing IPC cut harness (receipt-process.ts and receipt-cut.ts). Documentation changes comprise the ADR, this report, the checkpoint, runtime evidence, the traceability JSON, the evidence register and raw logs, and byte-preserving attributes for the new logs. Migrations 001 through 005 retain their canonical Git bytes. The proposal and confirmation assume trusted isolated service code, restricted roles and the published synthetic clock model. Database superusers and compromised hosts are outside that boundary.

[Runtime results and hashes](../audit/O1-Sprint-3R.2-Runtime-Evidence.md) | [Machine-readable verdict](../audit/O1-Sprint-3R.2-Remediation-Traceability.json) | [Hosted baseline](https://github.com/zyposofttech/ZypoOps-One/actions/runs/47276653061)
