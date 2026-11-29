# O1 Sprint 3R · Central management remediation

**Local remediation is ready for focused independent review.** Sprint 4 entry remains gated on independent acceptance and a successful hosted run against the separately published remediation commit. The working tree is uncommitted on main at `f7ac78a78cd1edfa7962d4718fa9bc18d91bf6a8`. Candidate source fingerprint is `4b2eea66bd17722ee6ce15b6a9a5e3b0e93cb95249bf29b42b49623f253e819e`.

The original auditor scored Sprint 3 8.7/10, GO_WITH_CONDITIONS_TEST_ONLY, with zero P0, two P1, six P2 and one P3. All 30 original Sprint 3 logs and its source fingerprint were verified before edits. The archived audit SHA-256 is `d02c1987bb0510e3a5d30bfeb7acd806e7cb6946f83bfa2bc562541c360e81db`. The Sprint 2R reviewer’s GO_TEST_ONLY acceptance and its local execution boundary are preserved. [Original audit](../audit/O1-Sprint-3-Independent-Audit.md) · [Traceability and dispositions](../audit/O1-Sprint-3R-Remediation-Traceability.json)

| Finding | Audited cause | Candidate correction or evidence |
|---|---|---|
| AUD-S3-P1-01 | Claim issuance, consumption and queued retrieval lacked a common current authority check. | Lifecycle, entitlement, identity, artifact, backup and enrolled consent are checked under transaction locks. Previously delivered work keeps its execution identity and hold. |
| AUD-S3-P1-02 | The original independent audit lacked hosted and locally reproduced runtime evidence. | Hosted baseline confirmed. Local candidate evidence assembled. Exact-SHA hosted candidate evidence awaits separately authorised publication. |
| AUD-S3-P2-01 | The deployment grant trigger omitted revocation and the configuration trigger accepted a null approval. | Both consumption triggers lock the grant and check real consumption time. An insert without approval fails. Historical null approvals survive upgrade. |
| AUD-S3-P2-02 | Configuration staging omitted current site consent, exact purpose, resource and registry checks. | Staging uses the shared grant verifier under the site lock and consumes atomically with an expected revision. |
| AUD-S3-P2-03 | The latest sample across components masked outages and current identity trust. | Each required component preserves its latest scoped sample, diagnostics and freshness. Current identity and signer trust gate aggregation. |
| AUD-S3-P2-04 | Progress could precede durable dispatch and lacked temporal binding. | Authenticated progress requires an original dispatch, valid state/stage, original execution, ordered time and contiguous sequence. |
| AUD-S3-P2-05 | Customer exit could be reversed and the predecessor relationship could branch. | Exit is terminal for the synthetic workflow. A scoped unique index and insert trigger protect replacement identity, product and epoch. |
| AUD-S3-P2-06 | Historical signed-wire presence and completion were projected as current technical readiness. | Current authority, prerequisite assessment, backup, health and site holds are evaluated separately from historical approvals and the terminal outcome. |
| AUD-S3-P3-01 | Historical milestone documents predated the Sprint 3 commit, hosted result and independent audit. | Dated addenda preserve the earlier record and identify the present candidate and acceptance gates. |

## Authority and concurrency

A successful management admission requires an ACTIVE tenant and site and a REGISTERED installation without a successor. Shared registry row locks coordinate with lifecycle changes and replacement inserts. The site transaction lock serializes job creation, dispatch, receipt intake and configuration revision conflicts. Entitlement readers take the shared counterpart of the revision writer’s advisory lock before selecting the latest product epoch. Grant rows and their independently enrolled consent keys are locked through use. Current Agent authority includes its signed MC-01 and matching scoped, unexpired certificate. Grants require the original purpose, sole resource, exact digest, complete MC-09 signature pair and enrolled key fingerprint. Configuration remains staged behind joint LOCAL-01 approval.

The synthetic MC-08 policy checks the current signed assignment for the same product, its epoch and validity window under WARN_ONLY. The deployed candidate MC-05 has no entitlement-feature requirements. A compatible newer in-window product assignment remains usable. No commercial grace interval grants additional authority. Dispatch also checks time against the shortest applicable signed, consent, identity and backup validity windows.

Dispatch authority becomes durable when the transaction inserting the attempt commits. A competing suspension that acquired its row lock first prevents delivery. Bytes released after an earlier successful commit cannot be recalled. If authority ends before first delivery, central records REJECTED and a bounded audit reason with zero attempts and no fabricated receipt. Once a dispatched job is observed to have lost authority, central keeps its immutable execution ID and site hold for reconciliation. Agent and Helper retain independent local admission. Historical signed receipts can settle the original outcome during customer suspension.

## Database compatibility

Migration 004 preserves migrations 001–003. Existing configuration rows may retain null approval metadata. New inserts require an available scoped, matching grant. Both trigger checks and grant consumption run in the insertion transaction, so a later constraint failure rolls consumption back. Fixed-search-path functions acquire narrow row locks under FORCE RLS. Role privileges on registry tables stay restricted. The migration records start times for new consent keys and preserves legacy unknown start times.

The unique scoped predecessor index rejects branching. The migration checks historical links for same product and advancing epoch under their own RLS scope. Each new successor gets a fresh identity and no inherited credentials. Replaced installations become ineligible through the successor relationship. Clean deployment, replay, a three-migration upgrade with retained historical rows, and rollback on conflicting branches were exercised.

## Observability and recovery

Both connected SINGLE_SITE_LAN products require Agent, Helper and product health. Optional gateway evidence is returned separately. Each component exposes its last accepted state and time, verification time, bounded diagnostics, freshness and current state. The aggregate prioritizes UNTRUSTED, DOWN, DEGRADED, STALE, UNKNOWN and HEALTHY. An unknown profile cannot establish current health. The projection makes no live connection claim.

AUX-01 requires an enrolled signer, the original nonterminal job, its installation and execution, a committed dispatch and contiguous sequence. A one-second synthetic skew allowance applies at dispatch and observation. Delayed valid events can arrive after job expiry. Historical onboarding retains consumed approvals and successful deployment. Current readiness additionally evaluates eligibility, certificate, product assignment, artifact, prerequisites, backup, component health and site holds. Each failed check has a bounded reason.

## Verification and limitations

| Verification | Observed result |
|---|---|
| `node scripts/generate-types.mjs` in a scratch copy, followed by binding comparison | Both TypeScript and Go bindings matched. |
| `pnpm db:generate`, `pnpm lint`, `pnpm typecheck` | Passed. |
| `pnpm test` and `pnpm test:interop` | 31/31 contract cases and 2/2 interoperability cases. |
| `node infrastructure/local-development/tenancy.mjs` (the entry point for `pnpm test:central`) | 5/5 tenancy, 13/13 central (2 parents and 11 subtests), 33/33 hardening. No skips or failures. Includes 120 transactions through a four-connection pool, clean migration, replay and legacy upgrade. |
| `go vet ./...` for Windows and Linux | Both passed. |
| `go test -count=1 -json ./...` and `go test -race -count=1 -json ./...` on Windows | Each passed 18 parents and 68 subtests, zero failures or skips. |
| `go test -c` and `go test -race -c`, followed by unprivileged execution of each binary in WSL2 with `-test.v -test.count=1` | Each mode passed 36 parents and 192 subtests, zero failures and one standalone child-process entry skip. The parent cases exercised actual process termination. |
| `gofmt -l` over all tracked Go files | Ten paths listed in the Windows checkout. After LF normalization the same eight paths were listed on both candidate and audited baseline. No Go source changed. |
| `git diff --check` | Passed. |

The expected archived red health result used an in-memory sample reader. Live baseline authorization-bypass red witnesses were not produced. The original independent source findings and positive and denial tests on the corrected PostgreSQL implementation provide the authorization record. The candidate’s frozen suite detected no remaining runtime failures. Pre-existing Go formatting differences remain. The initial migration validator exposed a non-superuser parameter-setting error during development. The corrected migration passed under the original migration role. These tests cover disposable systems, local synthetic identities and process termination. Physical power-loss durability, customer trust infrastructure and clinical commissioning remain outside the verified scope. [Runtime evidence and commands](../audit/O1-Sprint-3R-Runtime-Evidence.md) · [Full named outcomes and hashes](../audit/sprint-3r-evidence/index.json)

## Changed runtime, harness and CI files

- `.github/workflows/foundation.yml`
- `infrastructure/local-development/tenancy.mjs`
- `packages/database/migrations/004_central_hardening/migration.sql`
- `packages/database/schema.prisma`
- `services/ops-api/modules/authority.ts`
- `services/ops-api/modules/catalogue.ts`
- `services/ops-api/modules/enrolment.ts`
- `services/ops-api/modules/evidence.ts`
- `services/ops-api/modules/jobs.ts`
- `services/ops-api/modules/onboarding.ts`
- `services/ops-api/modules/readiness.ts`
- `services/ops-api/modules/registry.ts`
- `tests/central-hardening/authority.test.ts`
- `tests/central/pipe.ts`
- `tests/central/vertical.test.ts`

The work also adds the audit archive, checkpoint, traceability, raw evidence, register and dated status updates to the five previous Sprint 3 references. The audit attributes preserve the original raw bytes across Git checkout platforms.

## Independent acceptance and governance

The next engineering wave is focused independent Sprint 3R re-audit of the exact source fingerprint. After separate publication authorization, match the hosted commit and verify the complete PostgreSQL central step and published evidence. Sprint 4 test-only console work requires the independent entry decision. Six governance blockers remain open, OD01–OD08 have zero approvals, Q01–Q07 remain open and joint LOCAL-01 approval is outstanding. Production trust integration, operator ingress and clinical operation remain gated.

## Verdict

```text
O1_SPRINT_3R_STATUS: LOCAL_REMEDIATION_COMPLETE_AWAITING_INDEPENDENT_ACCEPTANCE
BASELINE_COMMIT: f7ac78a78cd1edfa7962d4718fa9bc18d91bf6a8
CANDIDATE_SOURCE_FINGERPRINT: 4b2eea66bd17722ee6ce15b6a9a5e3b0e93cb95249bf29b42b49623f253e819e
SPRINT_2R_ACCEPTANCE_PRESERVED: YES
AUD_S3_P1_01: REMEDIATED_AWAITING_INDEPENDENT_VERIFICATION
AUD_S3_P1_02: EVIDENCE_PROVIDED_AWAITING_INDEPENDENT_ACCEPTANCE
AUD_S3_P2_01: REMEDIATED_AWAITING_INDEPENDENT_VERIFICATION
AUD_S3_P2_02: REMEDIATED_AWAITING_INDEPENDENT_VERIFICATION
AUD_S3_P2_03: REMEDIATED_AWAITING_INDEPENDENT_VERIFICATION
AUD_S3_P2_04: REMEDIATED_AWAITING_INDEPENDENT_VERIFICATION
AUD_S3_P2_05: REMEDIATED_AWAITING_INDEPENDENT_VERIFICATION
AUD_S3_P2_06: REMEDIATED_AWAITING_INDEPENDENT_VERIFICATION
AUD_S3_P3_01: REMEDIATED_AWAITING_INDEPENDENT_VERIFICATION
BASELINE_DEFECTS_REPRODUCED: PARTIAL_HEALTH_RED_AUTHORIZATION_SOURCE_WITNESSES_ONLY
CUSTOMER_LIFECYCLE_AUTHORITY: PASS_LOCAL_SYNTHETIC
SITE_LIFECYCLE_AUTHORITY: PASS_LOCAL_SYNTHETIC
CLAIM_ISSUANCE_REVALIDATION: PASS_LOCAL_SYNTHETIC
CLAIM_CONSUMPTION_REVALIDATION: PASS_LOCAL_SYNTHETIC
DISPATCH_AUTHORITY_REVALIDATION: PASS_LOCAL_SYNTHETIC
LIFECYCLE_DISPATCH_RACE_SAFETY: PASS_LOCAL_SYNTHETIC
ENTITLEMENT_REVALIDATION: PASS_LOCAL_SYNTHETIC
SITE_AUTHORISER_REVALIDATION: PASS_LOCAL_SYNTHETIC
UNDELIVERED_JOB_REJECTION: PASS_LOCAL_SYNTHETIC
DELIVERED_JOB_RECONCILIATION: PASS_LOCAL_SYNTHETIC
HISTORICAL_RECEIPT_ACCEPTANCE: PASS_LOCAL_SYNTHETIC
DATABASE_REVOKED_GRANT_DENIAL: PASS_LOCAL_SYNTHETIC
NULL_CONFIG_APPROVAL_BYPASS_CLOSED: PASS_LOCAL_SYNTHETIC
CONFIGURATION_AUTHORISATION_PARITY: PASS_LOCAL_SYNTHETIC
MULTI_COMPONENT_HEALTH: PASS_LOCAL_SYNTHETIC
REVOKED_AGENT_HEALTH_PROJECTION: PASS_LOCAL_SYNTHETIC
AUX01_PRE_DISPATCH_DENIAL: PASS_LOCAL_SYNTHETIC
AUX01_TEMPORAL_VALIDATION: PASS_LOCAL_SYNTHETIC
CUSTOMER_TRANSITION_INTEGRITY: PASS_LOCAL_SYNTHETIC
INSTALLATION_LINEAGE_INTEGRITY: PASS_LOCAL_SYNTHETIC
TECHNICAL_ONBOARDING_TRUTHFULNESS: PASS_LOCAL_SYNTHETIC
HISTORICAL_AND_CURRENT_READINESS_SEPARATION: PASS_LOCAL_SYNTHETIC
ADDITIVE_MIGRATION: 004_CENTRAL_HARDENING
LEGACY_DATA_COMPATIBILITY: PASS_LOCAL_SYNTHETIC
POSTGRESQL_RLS: PASS_LOCAL_SYNTHETIC
POSTGRESQL_RUNTIME_ROLE_TESTS: PASS_LOCAL_SYNTHETIC
FOUR_INSTALLATION_INTEGRATION: PASS_LOCAL_SYNTHETIC
TWO_PRODUCT_INTEGRATION: PASS_LOCAL_SYNTHETIC
CENTRAL_CRASH_RECOVERY: PASS_LOCAL_SYNTHETIC
RECEIPT_REDELIVERY: PASS_LOCAL_SYNTHETIC
DUPLICATE_EFFECT_PREVENTION: PASS_LOCAL_SYNTHETIC
SPRINT_2R_REGRESSION: PASS_21_CRASH_CASES_PLUS_CR04
TYPESCRIPT_TESTS: PASS_31_CONTRACT_46_CENTRAL_INCLUDING_33_HARDENING
CRYPTO_INTEROP: PASS_2_OF_2
POSTGRESQL_TESTS: PASS_5_TENANCY_13_CENTRAL_33_HARDENING
WINDOWS_GO_TESTS: PASS_86_ZERO_SKIPPED
LINUX_GO_TESTS: PASS_228_ONE_SKIPPED
GO_RACE_TESTS: PASS_WINDOWS_86_LINUX_228_ONE_LINUX_SKIP
HOSTED_CI_BASELINE: SUCCESS_46115579702
HOSTED_CI_REMEDIATION: UNRUN_UNCOMMITTED
RUNTIME_EVIDENCE_PACKAGE: VERIFIED_33_LOG_HASHES
TECHNICAL_FINDINGS_REMEDIATED: 8_IMPLEMENTED_1_EVIDENCE_CONDITION_0_INDEPENDENT_CLOSURES
GOVERNANCE_BLOCKERS: 6_OPEN
OD01_TO_OD08_APPROVED: 0_OF_8
O0_PRODUCTION_GATE: NO_GO
PRODUCTION_TRUST_INTEGRATION_ALLOWED: NO
PRODUCTION_OPERATOR_INGRESS_ALLOWED: NO
O1_RUNTIME_VERIFIED: NO_FORMAL_GATE_PASS
CLINICAL_PRODUCTION_READY: NO_GO
READY_FOR_FOCUSED_INDEPENDENT_REAUDIT: YES
READY_FOR_O1_SPRINT_4_TEST_ONLY: NO_PENDING_INDEPENDENT_ACCEPTANCE
```
