# O1 Sprint 3R.1 central remediation

**Sprint 4 remains blocked.** Five findings have implementation evidence. Configuration staging has a remaining decision about consent at the instant a revision becomes durable. The independent verdict on the audited baseline was NO_GO, 8.4/10. This implementation makes zero independent closures.

## Baseline and preservation

The audited revision is 475d04e394d22d5eb4052426aa2b4cb9b2744163, parent f7ac78a78cd1edfa7962d4718fa9bc18d91bf6a8. Its source fingerprint was 4b2eea66bd17722ee6ce15b6a9a5e3b0e93cb95249bf29b42b49623f253e819e. The uncommitted candidate fingerprint is f2855c0efe6a3ee8bcf60478a15728062d1f1f3e83d5c2f081864e67124eba69. The unchanged independent HTML has SHA-256 28bc26dbcac5dff48ffe976bf9847fddfc91d1fa0bf79392794b8d5bf319a018. The original seven closed findings are AUD-S3-P1-02, P2-01, P2-03, P2-04, P2-05, P2-06 and P3-01. Their original tests and historical acceptance artifacts are retained. The accepted Sprint 2R revision is 92b3b4059dc96ea4ec78222d6774f4ad16873c23. Its Agent and Helper runtime boundary, signed contracts, preflight, 21 crash cases and committed-disconnect recovery remain covered.

The baseline register records canonical and workspace hashes before edits, original migration digests and the clean checkout. The dual poll failure and Windows export mismatch are runtime observations. The baseline expiry schedules and lock cycle are source models. Receipt chronology was confirmed by source inspection. No runtime deadlock or expiry reproduction against the old service is claimed.

## Temporal architecture and recovery

The first site-serialized transaction commits an owned reservation. The second confirms the job is still accepted, verifies ownership and validates current lifecycle, predecessor eligibility, enrolled agent and certificate, product entitlement, signed manifest, original command, each consumed approval and enrolled consent, and original backup evidence. The immutable signed command must expire within the shortest current verified deadline. A tighter replacement policy suppresses the old wire. PostgreSQL clock_timestamp(), host wall time and elapsed monotonic time bound the final response on the trusted synthetic host. Time is checked after commit acknowledgement and final synchronous proof verification. Transaction row locks serialize database withdrawal through the publication commit. The local Agent and Helper independently enforce their signed command deadlines and preflight at execution admission. Authority withdrawal after release cannot recall the wire.

A pending reservation has no delivery evidence. A committed possible-publication marker can survive a crash before return and conservatively holds the site for reconciliation. An invocation that knows it withheld bytes can mark only its own attempt unpublished. Before first possible delivery, loss of authority rejects the job. Following possible delivery it preserves the identity, signed wire and site hold. An observed loss latches through audit. Withdrawal restored between polls without an observation permits a new current evaluation. Durable reservation, possible publication, physical transport and verified local effect are distinct events.

Poll ownership starts before pool queuing. Database reservation promotion checks its private attempt ID under the site lock. Recovery after the 250 ms boundary preserves the original signed wire and execution identity. The published lease expires before a later claimant may publish. A delayed or lost receipt is accepted under current signer trust with the original digest and execution identity. A new signed terminal event may precede the first possible-delivery observation by at most one second, must precede or equal its envelope time, and the envelope may lead the trusted observation by at most one second. Byte-identical authenticated historical evidence reconciles idempotently. The terminal state transition and receipt are atomic.

## Configuration decision

Site configuration has a site-wide resource and expected revision. Staging checks the exact canonical settings digest, maker/checker separation, purpose, operation, sole resource and enrolled independent consent. Existing migration 004 consumes the grant in the insertion transaction. Additive 005 checks the exact signer and grant intervals after insertion in a deferred trigger with fixed search path and restricted execute permission. Signer expiry during a wait or audit rolls back the insert and consumption. A commit acknowledged past the deadline returns STAGED_TIME_UNCONFIRMED with the actual revision and consumed grant. Neither result authorizes local application. The architecture owner must decide whether this durable but ineligible outcome satisfies the contract or whether stricter durable-write semantics require a different mechanism. A deferred trigger alone cannot establish validity at the physical commit instant.

## Lock inventory and compatibility

| Path | Order and serialization |
|---|---|
| Deployment admission and polling | Poll try-lock namespace 6 when reserving, site advisory 5, scoped tenant then site then installation shared rows, entitlement reader 3, agent then certificate then backup signing key, grant then enrolled consent, owned job/attempt mutation and audit 1. |
| Registry and replacement | Tenant lifecycle writer locks tenant for update. Successor trigger locks scoped predecessor before validating the link. |
| Enrolment and withdrawal | Claim consumption validates scope before creating identity. Revocation takes agent, certificate then signing-key rows before audit. |
| Health, readiness, telemetry | When both are needed, entitlement precedes identity. Projection takes agent, certificate then signing keys. Telemetry serializes per agent in namespace 4. |
| Catalogue | Artifact digest advisory 2; entitlement writer exclusive 3 pairs with shared readers. Approval uses exact grant and enrolled consent. |
| Configuration and database triggers | Site 5, tenant/site, grant for update then enrolled signer for share, revision, audit 1. Deferred 005 reacquires the signer held by the service. Direct insertion uses 004 grant consumption followed by 005 signer validation. |
| Audit and reconciliation | Site audit chain 1 serializes appends. Receipt serializes with dispatch on site 5. Receipt and job state change commit together. |

Ordered tests wait for PostgreSQL to identify the blocked backend before releasing the winner. A database failure propagates to the caller. The service never retries an external effect. Migrations 001–004 retain their canonical bytes. Migration 005 checks new inserts and preserves historical null approvals. Tests exercise clean installation, ledger replay, legacy branch rejection, valid successor upgrade, real restricted roles and pool context isolation.

## Finding dispositions

### AUD-S3-P1-01 · IMPLEMENTED_SAFE_PUBLICATION_WITH_COMMIT_LIMIT

Admission could outlive a pre-write clock check. Reserve, validate again, commit a publication marker, reverify signatures and bound elapsed time immediately before release. Expiry at scope, site, insertion and audit wait; late commit and mutable signing trust. Compatible authority or restoration before observation permits retrieval. Earlier possible delivery retains the hold. An internal reservation can commit late. A returned wire proves both commits preceded the deadline under the synthetic host clock assumption. Sources: services/ops-api/modules/jobs.ts:81; services/ops-api/modules/authority.ts:75.

### AUD-S3-P2-02 · DECISION_BLOCKED

Consent could expire before the grant while staging waited. Check the shorter deadline after audit, defer an enrolled-consent check, and return explicit uncertainty after a late commit acknowledgement. Signer expires at consent lock and audit wait; failed insert rolls back the consumed grant. Single winning revision; legacy null approval survives upgrade; confirmed stage still requires joint LOCAL-01. PostgreSQL supplies no predicate here at the exact WAL commit instant. A committed uncertain stage consumes the grant. Acceptance of this outcome requires an architecture decision. Sources: services/ops-api/modules/readiness.ts:29; packages/database/migrations/005_configuration_consent/migration.sql:4.

### 3R-P2-01 · IMPLEMENTED

The serialized second request could age into retry eligibility while the first request was still active. The original delay source was unmeasured. Claim the in-process poll synchronously, fence database owners by reservation ID and evaluate retry age from request arrival. Slow poll with eight contenders, 64 under stress; terminal receipt during retry. Process killed before reservation, after reservation or after publication; retry retains identical wire and execution ID. At-least-once transport; process-local ownership covers the call, database fencing covers competing publication attempts. Sources: services/ops-api/modules/jobs.ts:71; tests/central/receipt-process.ts:1.

### 3R-P2-02 · IMPLEMENTED

Projection acquired certificate before signing key while revocation wrote in reverse order. Acquire agent, certificate, then key; obtain entitlement before the identity chain when both are used. Health and onboarding versus revocation, both orders, observed PostgreSQL waiter. Requested revocation commits and subsequent projection loses trust. Dispatch and configuration writer orders tested. Lock graph applies to the shipped service workflows and trigger paths. Sources: services/ops-api/modules/evidence.ts:35; services/ops-api/modules/enrolment.ts:74.

### 3R-P2-03 · IMPLEMENTED

A signed receipt with a matching attempt could carry invalid chronology. Require possible delivery and compare signed event, envelope and database observation. Preserve idempotent replay after signer checks. Pre-delivery, backdated, future, reversed and conflicting receipts denied. Delayed receipt settles original work after suspension or expiry; acknowledgement-loss replay succeeds. Legacy DELIVERED rows use their recorded start time. New receipts allow 1 s skew at the lower and upper boundaries. Sources: services/ops-api/modules/jobs.ts:262; tests/central-hardening/authority.test.ts (receipt chronology).

### 3R-P3-01 · IMPLEMENTED

Incomplete Git attributes allowed Windows conversion of registered evidence bytes. Restore byte-preserving attributes and verify history against index, checkout and archive. Audited Windows export matched only 17/42 and 9/30 in the older registers. Native Windows and Linux fresh materializations match 105/105 logs and four audit documents. Export tree covers the historical evidence changes. Candidate remains unpublished. Sources: docs/audit/.gitattributes:1; scripts/verify-historical-evidence.py:9.

## Verification and freeze

The [runtime results and SHA-256 table](../audit/O1-Sprint-3R.1-Runtime-Evidence.md) and [command register](../audit/sprint-3r1-evidence/index.json) are part of this report. Native Windows and Linux checkout and ZIP export of the evidence tree e9d5642f7422ee9bf480f5d69bc65ec066cecc35 matched all 105 historical log hashes and four archived reports. The runtime fingerprint excludes documentation. An exact-commit candidate diff check awaits publication. Historical whitespace diagnostics do not change archive bytes.

## Changed paths

- docs/audit/.gitattributes
- services/ops-api/modules/authority.ts
- services/ops-api/modules/context.ts
- services/ops-api/modules/enrolment.ts
- services/ops-api/modules/evidence.ts
- services/ops-api/modules/jobs.ts
- services/ops-api/modules/readiness.ts
- tests/central-hardening/authority.test.ts
- tests/central/pipe.ts
- tests/central/receipt-cut.ts
- tests/central/receipt-process.ts
- tests/tenancy/isolation.test.ts
- packages/database/migrations/005_configuration_consent/migration.sql
- scripts/verify-historical-evidence.py
- docs/audit/O1-Sprint-3R-Independent-Reaudit.html
- docs/audit/sprint-3r1-evidence/
- docs/audit/O1-Sprint-3R.1-Runtime-Evidence.md
- docs/audit/O1-Sprint-3R.1-Remediation-Traceability.json
- docs/implementation/O1-Sprint-3R.1.md
- docs/implementation/O1-Sprint-3R.1-Checkpoint.md

## Machine-readable verdict

```json
{
  "O1_SPRINT_3R1_STATUS": "DECISION_BLOCKED_TEST_ONLY",
  "AUDITED_BASELINE_COMMIT": "475d04e394d22d5eb4052426aa2b4cb9b2744163",
  "CANDIDATE_SOURCE_FINGERPRINT": "f2855c0efe6a3ee8bcf60478a15728062d1f1f3e83d5c2f081864e67124eba69",
  "SPRINT_2R_ACCEPTANCE_PRESERVED": "YES_TEST_ONLY",
  "SEVEN_ORIGINAL_CLOSURES_PRESERVED": "YES_EXISTING_REGRESSIONS_PASS",
  "AUD_S3_P1_01": "IMPLEMENTED_SAFE_PUBLICATION_WITH_COMMIT_LIMIT",
  "AUD_S3_P2_02": "DECISION_BLOCKED",
  "AUD_3R_P2_01": "IMPLEMENTED",
  "AUD_3R_P2_02": "IMPLEMENTED",
  "AUD_3R_P2_03": "IMPLEMENTED",
  "AUD_3R_P3_01": "IMPLEMENTED",
  "BASELINE_RED_WITNESSES": "TWO_OBSERVED_FOUR_SOURCE_OR_MODEL",
  "AUTHORITY_CLOCK_DEFINED": "PG_WALL_AND_HOST_MONOTONIC_BOUND",
  "DURABLE_AUTHORITY_BOUNDARY_DEFINED": "RESERVATION_COMMIT_THEN_PUBLICATION_COMMIT",
  "DURABLE_DISPATCH_EXPIRY": "RELEASED_WORK_WITHIN_WINDOW_INTERNAL_RESERVATION_MAY_BE_LATE",
  "POST_COMMIT_PUBLICATION_SAFETY": "PASS_SYNTHETIC_HOST",
  "LOCAL_EXECUTION_AUTHORITY": "PRESERVED_GO_LOCAL_GATE",
  "DURABLE_CONFIGURATION_AUTHORITY": "DECISION_BLOCKED",
  "SITE_AUTHORISER_EXPIRY_RACE": "ROLLBACK_OR_COMMITTED_TIME_UNCONFIRMED",
  "CONCURRENT_POLL_GUARANTEE": "SINGLE_PROCESS_OWNER_FENCED_DATABASE_PUBLICATION",
  "SLOW_POLL_REGRESSION": "PASS",
  "SAFE_REDELIVERY": "PASS_IDENTICAL_BUNDLE",
  "EXECUTION_IDENTITY_IMMUTABILITY": "PASS",
  "DUPLICATE_EFFECT_PREVENTION": "ONE_EFFECT_PER_COMPLETED_INSTALLATION",
  "UNRESOLVED_HOLD_INTEGRITY": "PASS",
  "LOCK_ORDER_INVENTORY": "DOCUMENTED",
  "LOCK_ORDER_CONSISTENCY": "PASS_TESTED_ORDERS",
  "REVOCATION_CONCURRENCY": "PASS",
  "TERMINAL_RECEIPT_CHRONOLOGY": "PASS_1S_SKEW",
  "HISTORICAL_RECEIPT_ACCEPTANCE": "PASS",
  "IDENTICAL_RECEIPT_REDELIVERY": "PASS",
  "MIGRATIONS_001_TO_004_PRESERVED": "YES",
  "ADDITIVE_MIGRATION": "005_CONFIGURATION_CONSENT",
  "LEGACY_DATA_COMPATIBILITY": "PASS",
  "POSTGRESQL_FORCE_RLS": "PASS_SCOPED_TABLES",
  "POSTGRESQL_RUNTIME_ROLE_TESTS": "PASS",
  "HISTORICAL_GIT_BLOB_INTEGRITY": "105_LOGS_4_REPORTS_PASS",
  "WINDOWS_CHECKOUT_INTEGRITY": "PASS",
  "WINDOWS_ARCHIVE_INTEGRITY": "PASS",
  "LINUX_CHECKOUT_INTEGRITY": "PASS",
  "LINUX_ARCHIVE_INTEGRITY": "PASS",
  "SPRINT_2R_EVIDENCE_HASHES": "42/42",
  "SPRINT_3_EVIDENCE_HASHES": "30/30",
  "SPRINT_3R_EVIDENCE_HASHES": "33/33",
  "SPRINT_3R1_EVIDENCE_HASHES": "51/51",
  "TYPESCRIPT_CONTRACT_TESTS": "31/31",
  "CRYPTO_INTEROP": "2/2",
  "CENTRAL_EXISTING_TESTS": "13/13",
  "CENTRAL_3R_HARDENING_TESTS": "33/33",
  "CENTRAL_3R1_HARDENING_TESTS": "37/37",
  "REPEATED_CENTRAL_RUNS": "15 TOTAL; 10 COMPLETE STARTED AFTER FINAL EDIT",
  "CENTRAL_STRESS_REGRESSION": "PASS_64_CONTENDERS",
  "WINDOWS_GO_TESTS": "PASS",
  "LINUX_GO_TESTS": "PASS_NATIVE_WSL",
  "GO_RACE_TESTS": "PASS_WINDOWS_AND_LINUX",
  "SPRINT_2R_CRASH_REGRESSION": "PASS_21_CASES_AND_CR04",
  "FOUR_INSTALLATION_INTEGRATION": "PASS_FOUR",
  "TWO_PRODUCT_INTEGRATION": "PASS_TWO",
  "CENTRAL_CRASH_RECOVERY": "PASS",
  "ACKNOWLEDGEMENT_LOSS_RECOVERY": "PASS",
  "NEWLY_DISCOVERED_DEFECTS": "LATE_CONFIRMATION_AND_MUTABLE_TRUST_CASES_RECORDED",
  "UNRESOLVED_ARCHITECTURE_DECISIONS": "ONE_LITERAL_CONFIGURATION_COMMIT_BOUNDARY",
  "TECHNICAL_FINDINGS_REMEDIATED": "5_OF_6_IMPLEMENTATION_DISPOSITIONS",
  "INDEPENDENT_FINDING_CLOSURES": "0",
  "HOSTED_CI_BASELINE": "SUCCESS_46115579702",
  "HOSTED_CI_SPRINT_3R": "SUCCESS_46286541065",
  "HOSTED_CI_SPRINT_3R1": "UNAVAILABLE_UNPUBLISHED",
  "GOVERNANCE_BLOCKERS": "6_OPEN",
  "OD01_TO_OD08_APPROVED": "0_OF_8",
  "O0_PRODUCTION_GATE": "NO_GO",
  "PRODUCTION_TRUST_INTEGRATION_ALLOWED": "NO",
  "PRODUCTION_OPERATOR_INGRESS_ALLOWED": "NO",
  "REAL_PRIVILEGED_EXECUTION_ALLOWED": "NO",
  "O1_RUNTIME_VERIFIED": "LOCAL_SYNTHETIC_ONLY",
  "CLINICAL_PRODUCTION_READY": "NO",
  "READY_FOR_FOCUSED_INDEPENDENT_REAUDIT": "YES_FOR_FOCUSED_REVIEW_WITH_OPEN_DECISION",
  "READY_FOR_O1_SPRINT_4_TEST_ONLY": "NO"
}
```


## Reproducing the evidence

Run `node infrastructure/local-development/tenancy.mjs` with PostgreSQL 16 tools on PATH or PGBIN pointing to their directory. Set `SPRINT3R1_STRESS=1` for the 64-contender run. The harness supplies disposable scoped accounts and credentials, installs all migrations, checks ledger replay and upgrade, and invokes the tenancy, vertical and hardening suites. The original one-response assertion remains at tests/central/pipe.ts:51. The effect, two local grant consumptions and acknowledgement are checked for each completed installation at tests/central/pipe.ts:45.

The full Windows ordinary and race runs each reported 86 named passes and zero failures. Linux ordinary and race each reported 228 named passes and one expected helper-process entry skip. Counts include subtests. Windows and Linux vet passed. The command register records the cross-compilation arguments and native WSL binary invocations separately.

Run `python scripts/verify-historical-evidence.py --checkout .` for the current checkout. In a repository containing the recorded export tree, use `python scripts/verify-historical-evidence.py --tree e9d5642f7422ee9bf480f5d69bc65ec066cecc35` and `git archive --format=zip --output=evidence.zip e9d5642f7422ee9bf480f5d69bc65ec066cecc35`, then `python scripts/verify-historical-evidence.py --archive evidence.zip`. The older audited commit diff has historical whitespace diagnostics, including preserved logs. The candidate runtime-tree diff check passed. Generated TS and Go bindings matched the baseline after LF normalization. Existing checkout line endings differ across migration files; Git clean-filter hashing confirms exactly the same canonical blobs for 001–004. [Freeze checks](../audit/sprint-3r1-evidence/source-freeze.log)
