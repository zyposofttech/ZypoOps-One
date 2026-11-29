# ZypoOps One — O1 Sprint 3 Independent Central Management, Security and Integration Audit

**Audit Date:** 28 November 2026  
**Repository:** `https://github.com/zyposofttech/ZypoOps-One` (branch `main`)  
**Accepted Sprint 2R Baseline Commit:** `92b3b4059dc96ea4ec78222d6774f4ad16873c23` (score `9.2/10`, `GO_TEST_ONLY`, 8/8 closed)  
**Audited Sprint 3 Candidate Commit:** `f7ac78a78cd1edfa7962d4718fa9bc18d91bf6a8` (`O1 Sprint 3 Waves 3A–3I are complete`)  
**Verified Candidate Source Fingerprint:** `317b3a84a38c49e3f6a94cb6a4415fc7afb4f4e23e8fbf3a30458b0044d8dc29`  
**Audit Mode:** Independent, read-only security, architecture, PostgreSQL/Prisma, and distributed-persistence audit (no source modifications; no Sprint 4 implementation)

---

## 1. Executive Verdict

- **Independent O1 Sprint 3 Engineering Verdict (Test-Only Scope):** **`GO_WITH_CONDITIONS_TEST_ONLY`**
- **Ready for O1 Sprint 4 (Test-Only):** **`CONDITIONAL`** (strictly gated on closing `AUD-S3-P1-01` and `AUD-S3-P1-02`)
- **Overall Engineering Score:** **8.7 / 10**
- **Sprint 2R Acceptance Preserved:** **`YES`** (unchanged Go Agent, Local Helper, product simulators, and Sprint 2R regression tests remain intact with 0 regressions)
- **O0 Production Gate:** **`NO_GO`** (`0/8` human approvals on `OD01–OD08`; `Q01–Q07` open)
- **Clinical Production Readiness:** **`NO_GO`**

| Severity | Count | Finding IDs | Blocks Sprint 4? | Blocks Production? |
|---|---:|---|---|---|
| **P0 (Critical)** | 0 | None | No | No |
| **P1 (High)** | 2 | `AUD-S3-P1-01`, `AUD-S3-P1-02` | **Yes (2 conditions)** | **Yes** |
| **P2 (Medium)** | 6 | `AUD-S3-P2-01` through `AUD-S3-P2-06` | No | Yes |
| **P3 (Low)** | 1 | `AUD-S3-P3-01` | No | No |
| **GOV (Governance)** | 6 | `AUD-S2-GOV-01` through `AUD-S2-GOV-06` | No (test-only) | **Yes (Hard Stop)** |

The Sprint 3 central management foundation (`services/ops-api/modules/`, `packages/database/migrations/003_central/`, `cmd/synthetic-csr/`, `tests/central/`) is cleanly architected, preserves all accepted Sprint 2R components, enforces strong cryptographic PoP/dual-consent/RLS isolation, and implements real process-level `SIGKILL` receipt commit-boundary testing. **Zero P0 defects were found.** However, unconditional `GO_TEST_ONLY` is blocked by **two P1 conditions**:
1. **`AUD-S3-P1-01`:** Customer suspension/exit (`SUSPENDED_FOR_ONBOARDING` / `EXITED`) is not enforced in `EnrolmentService.claim()`/`consume()` or `JobService.next()`, and `JobService.next()` does not recheck active entitlement or DB `site_authoriser_key` validity before dispatching queued jobs.
2. **`AUD-S3-P1-02`:** Hosted CI run `46115579702` (in progress when the audit was initiated) is on a private repository and could not be independently verified from this audit sandbox, where Go 1.27.4 and PostgreSQL 16 binaries are also unavailable; independent confirmation of a green CI run on the remediated SHA (including `pnpm test:central`) is required before Sprint 4 entry.

---

## 2. Exact Audited Revision and Source Fingerprint

- **Audited Commit SHA:** `f7ac78a78cd1edfa7962d4718fa9bc18d91bf6a8` (source archive `ZypoOps-One-f7ac78a78cd1edfa7962d4718fa9bc18d91bf6a8`, no `.git/` metadata included).
- **Independently Computed Source Fingerprint:** `317b3a84a38c49e3f6a94cb6a4415fc7afb4f4e23e8fbf3a30458b0044d8dc29` (via `python3 scripts/verify-sprint2r-evidence.py --fingerprint`) — **exact match** to `docs/audit/sprint-3-evidence/index.json`.
- **Archived Sprint 2R Acceptance Report SHA-256:** `bb92034aaae3a229fb9cc8fd9b628ff0a6e79178d029ec9bec55208ca03d3e57` (`docs/audit/O1-Sprint-2R-Independent-Acceptance.md`) — **exact match**.
- **Contract Binding Drift Check:** Independently ran `node scripts/generate-types.mjs` in an isolated temp copy — **`TS_DRIFT: ZERO`**, **`GO_DRIFT: ZERO`**.

---

## 3. Evidence Integrity and Hosted CI

- **Local Sprint 3 Evidence Register (`docs/audit/sprint-3-evidence/index.json`):** Independently verified **30 / 30** raw log files byte-for-byte against their SHA-256 digests (`0` mismatches).
- **Test Count Reconciliation (Zero Inflation):** Independently reconciled `postgres-central.log` and test sources: `31` TS contract tests, `2` crypto interop tests, `5` PG16 tenancy groups (120 pooled tx over 4 connections, 3 migrations + 0 pending on replay), `13` central test events (`2` parents + `11` subtests across `registry.test.ts` and `vertical.test.ts`), `86` Windows Go pass events (`18` parents + `68` subtests), and `228` Linux Go pass events (`36` parents + `192` subtests + `1` `TestServiceProcess` skip).
- **Hosted CI Run `46115579702`:** Private repository URL inaccessible to `google:browse`; `.github/workflows/foundation.yml` is correctly wired to run `pnpm test:central` (line 42) and retain `foundation-evidence-<sha>` artifacts, but run `46115579702` completion status and SHA match remain **`IMPLEMENTED_UNVERIFIED`** (`AUD-S3-P1-02`).

---

## 4. Preserved Sprint 2R Acceptance

The accepted Go Site Agent (`services/site-agent/`), restricted Local Helper (`services/local-helper/`), product simulators (`products/`), local policy/store/unixpeer packages, and Sprint 2R test suites were **not modified** in `f7ac78a7...`. The Sprint 2R 21-case `TestCrashMatrix` + CR04 regression logs in `docs/audit/sprint-3-evidence/linux-sprint2.log` and `linux-race-sprint2.log` remain green (`140` pass, `0` fail, `1` skip). **No previously closed Sprint 2R finding is reopened.**

---

## 5. Waves 3A–3I Assessment

| Wave | Scope | Assessment | Key Findings |
|---|---|---|---|
| **3A** | Central NestJS app, scoped principals, bounded errors, dual pool cleanup | **Strong (`VERIFIED_SOURCE`)** | Clean `WeakSet` principal binding, `NODE_ENV=test` + loopback DB guards, `secured()` denial audit proxy |
| **3B** | Customer, legal entity, site, installation registry & lineage | **Partial (`PARTIALLY_IMPLEMENTED`)** | `AUD-S3-P2-05` (`EXITED -> ACTIVE` allowed; no `UNIQUE(replaces_id)` constraint) |
| **3C** | Synthetic enrolment (`MC-02` -> `MC-01`, Ed25519 PKCS#10 CSR, HMAC) | **Blocked (`FAILED` — P1)** | `AUD-S3-P1-01` (`claim()` and `consume()` omit `tenant.status === 'ACTIVE'` / `site.status === 'ACTIVE'`) |
| **3D** | Global `MC-05` artifacts, `MC-08` entitlements, dual-proof `MC-09` approvals | **Strong (`VERIFIED_SOURCE`)** | Clean advisory-locked global reuse, strict maker!=checker, site-authoriser fingerprint binding |
| **3E** | Central job orchestration, installation sequence, dispatch & site holds | **Blocked (`FAILED` — P1)** | `AUD-S3-P1-01` (`next()` omits customer/entitlement/DB site-authoriser revalidation); `AUD-S3-P2-01` (`consume_grant()` trigger omits `revoked_at IS NULL`) |
| **3F** | `AUX-01` progress, `MC-04` terminal receipts, `MC-07` telemetry, `MC-14` backup | **Partial (`PARTIALLY_IMPLEMENTED`)** | `AUD-S3-P2-03` (`status()` masks unhealthy component & revoked agent); `AUD-S3-P2-04` (`progress()` before dispatch) |
| **3G** | Prerequisites (`deployment_plan`), configuration staging & offline continuity | **Partial (`PARTIALLY_IMPLEMENTED`)** | `AUD-S3-P2-02` (`stage()` omits DB `site_authoriser_key` check); `AUD-S3-P2-01` (nullable `approval_id` trigger bypass) |
| **3H** | Append-only audit chain & technical onboarding projection | **Partial (`PARTIALLY_IMPLEMENTED`)** | Strong advisory-locked hash chain; `AUD-S3-P2-06` (`assess()` skips current MC-05 verification, holds, and health) |
| **3I** | Four-installation two-product integration & receipt crash boundaries | **Strong (`EVIDENCE_ACCEPTED` / `AUD-S3-P1-02`)** | Uses real accepted Go Agent, Helper, and Unix sockets; real `SIGKILL` receipt process harness |

---

## 6. Central Identity and Authorisation (Audit A)

- **Test-Only Guards:** `SyntheticContext` (`services/ops-api/modules/context.ts:48-53`) strictly enforces `process.env.NODE_ENV === 'test'`, 32-byte `claimKey`, non-empty `identities`, loopback runtime URL (`zop_runtime`), and loopback provisioning URL (`zop_synthetic_provision`).
- **Principal Integrity:** Principals are `Object.freeze()`d and registered in a private `#issued = new WeakSet<object>()`; forged objects or principals from a prior application instance fail `authorise()` with `FORBIDDEN`. Tokens are 64-hex-char strings matched by SHA-256 hash; raw tokens never appear in denial audit events.
- **Denial Proxy & Pool Cleanup:** `secured()` (`application.ts:18-36`) catches errors, maps arbitrary DB/internal errors to `OPERATION_REJECTED`, writes a scoped `DENIED_<METHOD>` audit event if the site exists, and rethrows `ServiceError`. Both `TenantDatabase` and `SyntheticContext` implement `onModuleDestroy()` to close both Prisma pools cleanly.
- **Pipe Isolation:** `tests/central/pipe.ts` exposes only `next`, `pending`, `progress`, `receipt`, and `done` over an inherited private stdio pipe with constant-time token comparison (`timingSafeEqual`); signing/provisioning keys are never exposed over transport.

---

## 7. PostgreSQL Migration and RLS (Audit B)

- **Additive Compatibility:** `003_central/migration.sql` preserves `001_o0` and `002_runtime` untouched, adds nullable columns for backward compatibility, creates `zop.deployment_plan` with `ENABLE` and `FORCE ROW LEVEL SECURITY` and composite `(tenant_id, site_id, installation_id)` FK, adds `UNIQUE(tenant_id, site_id, installation_id, job_sequence)`, and adds partial unique index `single_active_agent` on `site_agent(installation_id) WHERE status='ENROLLED'`.
- **Role Separation:** `zop_runtime` and `zop_synthetic_provision` are both created with `NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`. `zop_synthetic_provision` receives narrow `SELECT, INSERT` on provisioning/catalogue/audit tables and `UPDATE` only on `zop.tenant` metadata/status columns.
- **Trigger & Nullable-Field Defects (`AUD-S3-P2-01`):**
  1. `003_central` added `approval_grant.revoked_at` and enforced `revoked_at IS NULL` in `zop.consume_config_grant()` (`003_central/migration.sql:88`), but **did not update `zop.consume_grant()`** (`002_runtime/migration.sql:59-70`), leaving DB-level deployment grant consumption blind to `revoked_at`.
  2. `zop.consume_config_grant()` (`003_central/migration.sql:85`) returns `NEW` immediately when `NEW.approval_id IS NULL`, creating a DB-level bypass for direct `zop_runtime` inserts omitting `approval_id`.

---

## 8. Synthetic Enrolment (Audit D)

- **Cryptographic Proof-of-Possession:** `EnrolmentService.consume()` (`services/ops-api/modules/enrolment.ts:35-67`) verifies `MC-02` signature and scope, intended `installer_id`, `Ed25519` algorithm, PKCS#10 CSR signature and public-key equality against the enrolled PoP key via bounded subprocess `cmd/synthetic-csr/main.go` (16 KiB stdin cap, 8 KiB stdout cap, 2s timeout, `windowsHide: true`, trailing-PEM rejection), constant-time HMAC `token_proof`, `host_binding_sha256`, and atomic single-use `updateMany({..., consumed_at: null, expires_at: {gt: now}})`.
- **Blocking Defect (`AUD-S3-P1-01`):** Neither `EnrolmentService.claim()` (`enrolment.ts:28`) nor `EnrolmentService.consume()` (`enrolment.ts:48`) verifies that the owning customer (`tenant.status === 'ACTIVE'`) or site (`site.status === 'ACTIVE'`) is active. A suspended or exited customer can still generate bootstrap claims and enrol new active Agents.

---

## 9. Artifact, Entitlement and Approval Lifecycle (Audit E)

- **Global Artifacts (`catalogue.ts:8-33`):** `publish()` validates `MC-05` signature/expiry/single `/local/v1/readiness` probe, serializes via `pg_advisory_xact_lock`, enforces `UNIQUE(product_key, release_id, channel)`, and rejects conflicting metadata or wire for an existing digest while supporting idempotent reuse across tenants/installations.
- **Entitlements (`catalogue.ts:34-46`):** Enforces scoped `MC-08` verification, strictly increasing `policy_epoch` per site/product under advisory lock, and explicit `post_grace_mode === 'WARN_ONLY'`. Expiry never deletes customer records or interrupts local product workflows.
- **Dual-Proof Approvals (`catalogue.ts:47-83`):** Enforces prior `signing_attestation` maker request, separate authenticated `checker_id`, exact target digest, single-element `resource_scope`, independently enrolled `site_authoriser_key` fingerprint/expiry/revocation, and nested `ZOP-SITE-CONSENT-V1` signature.

---

## 10. Management Job Orchestration (Audit F)

- **Job Admission (`jobs.ts:19-73`):** Strong transactional admission under `siteLock`: checks idempotency (`request_sha256`), `tenant.status === 'ACTIVE'`, `plan.ready`, site-wide hold (`state NOT IN ('SUCCEEDED','REJECTED','CANCELLED')`), active enrolled agent, `MC-05` expiry & semver `min_agent_version`, active `MC-08` entitlement, fresh plan-bound `MC-14` backup & `boundKey`, `FOR UPDATE` locks on `approval_grant` rows + `MC-09` & DB `site_authoriser_key` revalidation, installation-scoped `job_sequence`, deterministic `executionId(hash(bundle))`, atomic `job_approval_grant` consumption, and `outbox_event` creation.
- **Dispatch Revalidation Defect (`AUD-S3-P1-01`):** `JobService.next()` (`jobs.ts:74-101`) checks `activeAgent`, `job.expires_at`, revoked signing keys in `ctx.config.trust`, and `approval_grant.revoked_at`, **but omits** `tenant.status === 'ACTIVE'`, `site.status === 'ACTIVE'`, current `MC-08` entitlement validity, and DB `site_authoriser_key` revocation/expiry. If a customer is suspended/exited or entitlement expires after `create()` and before `next()`, central still dispatches the queued job.
- **Safety Holds:** Undelivered expired/revoked jobs transition to `REJECTED` without releasing consumed grants; delivered expired jobs remain `ACCEPTED` (`RECONCILIATION_REQUIRED`), preserving the site-wide hold.

---

## 11. Progress and Receipt Reconciliation (Audit G)

- **Progress (`AUX-01`, `jobs.ts:112-127`):** Verifies `agent_progress` key binding, `execution_id`, allow-listed `stage_code`, monotonic `progress_state` and `sequence_number`, idempotent last-event redelivery, and rejects late progress after terminal state (`state: 'ACCEPTED'` filter). **Gap (`AUD-S3-P2-04`):** Accepts `AUX-01` before any `job_attempt` exists (`attempts == 0`) and does not bound `event_at`/`sent_at`.
- **Terminal Receipts (`MC-04`, `jobs.ts:128-145`):** Enforces `activeAgent`, `boundKey(..., 'agent_receipt')`, `identity.receipt_kid === m.signature.kid`, `execution_id`, `observed_sha256`, `clock_confidence === 'TRUSTED'`, 5 allow-listed `(stage, state, error_code)` tuples, prior delivery (`job_attempt.count > 0`), immutable first receipt (`evidence_sha256` exact match on redelivery, `OUTCOME_CONFLICT` otherwise), and transactional state projection.

---

## 12. Telemetry and Backup Evidence (Audit H)

- **MC-07 Telemetry (`evidence.ts:27-51`):** Enforces `agent_telemetry` key binding, `clock_confidence === 'TRUSTED'`, 5-minute freshness window, allow-listed `component_name` (4 values) and `diagnostic_codes` (4 values), and 1s per-component rate limit under advisory lock. **Gap (`AUD-S3-P2-03`):** `EvidenceService.status()` inspects only the single latest `health_sample` across all components (so a newer healthy `site-agent` sample masks an unhealthy `product` sample) and continues reporting `HEALTHY` for up to 5 minutes after `site_agent.status === 'REVOKED'`.
- **MC-14 Backup (`evidence.ts:13-26`):** Enforces `agent_backup_receipt` key binding, `sent_at <= now`, `last_success_at <= sent_at`, `< 24h` age, exact `backup_age_seconds`, `encrypted`, `integrity_verified`, `error_state === 'NONE'`, and exact match to `deployment_plan.backup_digest` and sorted `categories`. No backup contents or PHI are transmitted.

---

## 13. Configuration and Prerequisite Assessment (Audit I)

- **Prerequisites (`readiness.ts:9-27`):** Typed `Assessment` validated against `MC-05` `cpu_arch`, `min_memory_mb`, `minimum_disk_gb`, `host_os`, `topology`, `clockTrusted`, and `backup_evidence_required`, persisting an immutable `deployment_plan` (`ready` flag, blockers, `DISCONNECTED` warning).
- **Configuration Staging (`readiness.ts:28-45`):** Enforces strict schema (`pollSeconds` 15–3600, `LAN|INTERMITTENT`, `synthetic-ref:...`), expected revision optimistic concurrency, `MC-09` signature, and atomic grant consumption via `zop.consume_config_grant()`, returning `apply: 'JOINT_LOCAL01_APPROVAL_REQUIRED'`. **Gap (`AUD-S3-P2-02`):** Does not recheck DB `site_authoriser_key` (`revoked_at: null`, `valid_until > now`), `tenant.status === 'ACTIVE'`, or `resource_scope`/`purpose` (asymmetric with `jobs.ts:53-57`).

---

## 14. Audit Integrity and Onboarding (Audit J)

- **Operational Audit Chain (`context.ts:79-89`, `onboarding.ts:21-36`):** Per-site `pg_advisory_xact_lock` serializes `event_seq`, linking `previous_chain_sha256` and canonical `event_sha256`. `history()` verifies chain continuity on every paginated read and honestly reports `externalAnchor: 'UNAVAILABLE'` (no false WORM claims).
- **Technical Onboarding (`onboarding.ts:6-20`):** Derives `VERIFIED_SYNTHETIC` vs `INCOMPLETE` from durable rows while keeping `clinical: 'NO_GO'` and `production: 'NO_GO'`. **Gap (`AUD-S3-P2-06`):** `artifact` check tests only `!!artifact.signed_wire` (not current MC-05 validity/revocation), and `assess()` omits checks for active unresolved site holds or current `MC-07` health.

---

## 15. Four-Installation Integration (Audit K)

- `tests/central/worker/main_linux.go` directly imports and executes the **actual accepted** `services/site-agent`, `services/local-helper`, `products/simulator`, `products/zyposono-sim`, and `products/mock-secondary` over real Linux Unix-domain sockets (`SO_PEERCRED`) and a private stdio pipe (`tests/central/pipe.ts`).
- `tests/central/vertical.test.ts` exercises 2 tenants, 3 sites, 4 installations (2 `zyposono-sim`, 2 `mock-secondary`), genuine `MC-02` enrolment, central reopen at multiple points, acknowledgement loss + byte-identical redelivery, offline local continuity (`app.SetActivity(true, true, "")`), and ops-job key revocation during redelivery on installation 4.

---

## 16. Central Crash Consistency (Audit L)

- `tests/central/receipt-cut.ts` and `tests/central/receipt-process.ts` spawn a dedicated Node/NestJS child process connected to the **same live PostgreSQL 16 instance** and issue `SIGKILL` at two real boundaries:
  - **Before commit (`cut: 'before'`):** Child executes `JobService.receipt()` inside `ctx.database.run()` and pauses before transaction commit -> parent sends `SIGKILL` -> PostgreSQL rolls back -> independent `deliveryStatus` confirms `receipt === null`.
  - **After commit (`cut: 'after'`):** Child commits `JobService.receipt()` and pauses before acknowledgement -> parent sends `SIGKILL` -> independent `deliveryStatus` confirms exact `receipt === wire` -> Agent redelivers idempotently with 1 product effect.
- **Note:** Job-creation, enrolment, and dispatch-attempt crash boundaries are covered by NestJS application-context reopen (`reopen()`) rather than `SIGKILL` subprocesses; physical power-loss durability remains out of scope (`AUD-S2-GOV-06`).

---

## 17. Findings Register

See machine-readable register in `O1-Sprint-3-Findings.json`. Summary of all 9 technical findings (`0 P0`, `2 P1`, `6 P2`, `1 P3`) and 6 governance blockers (`GOV`):

| ID | Sev | File & Line | Summary | Blocks S4? | Blocks Prod? |
|---|---|---|---|---|---|
| `AUD-S3-P1-01` | **P1** | `enrolment.ts:28,48`; `jobs.ts:74-101` | Customer suspension/exit not enforced in `claim()`/`consume()`/`next()`; `next()` skips entitlement & DB `site_authoriser_key` revalidation | **Yes** | **Yes** |
| `AUD-S3-P1-02` | **P1** | `.github/workflows/foundation.yml`; CI `46115579702` | Hosted CI `46115579702` status & live PG16/Go/Linux execution unverified in this audit sandbox | **Yes** | **Yes** |
| `AUD-S3-P2-01` | **P2** | `002_runtime/migration.sql:59-70`; `003_central/migration.sql:85` | `zop.consume_grant()` ignores `revoked_at`; `zop.consume_config_grant()` skips trigger when `approval_id IS NULL` | No | Yes |
| `AUD-S3-P2-02` | **P2** | `services/ops-api/modules/readiness.ts:34-37` | `ReadinessService.stage()` omits DB `site_authoriser_key`, `tenant.status`, and `resource_scope`/`purpose` checks | No | Yes |
| `AUD-S3-P2-03` | **P2** | `services/ops-api/modules/evidence.ts:45-50` | `EvidenceService.status()` masks unhealthy component behind newer healthy component & ignores `REVOKED` agent | No | Yes |
| `AUD-S3-P2-04` | **P2** | `services/ops-api/modules/jobs.ts:112-127` | `JobService.progress()` accepts `AUX-01` before dispatch (`attempts == 0`) & omits `event_at`/`sent_at` bounds | No | Yes |
| `AUD-S3-P2-05` | **P2** | `registry.ts:33-57`; `003_central/migration.sql:65` | `updateCustomer()` allows `EXITED -> ACTIVE`; `installation.replaces_id` lacks `UNIQUE` (branched lineage) | No | Yes |
| `AUD-S3-P2-06` | **P2** | `services/ops-api/modules/onboarding.ts:17` | `OnboardingService.assess()` skips current MC-05 validity, unresolved site holds, and current `MC-07` health | No | Yes |
| `AUD-S3-P3-01` | **P3** | `O1-Sprint-3.md:107`; `O1-Sprint-3-Runtime-Evidence.md:83` | Reports still claim candidate is uncommitted / CI unrun at `f7ac78a7...` | No | No |
| `AUD-S2-GOV-01..06` | **GOV** | `docs/adr/OD01..OD08`; `services/ops-api/app.ts` | All 6 production governance blockers remain open (`0/8` ADRs approved) | No | **Yes** |

---

## 18. Actual Runtime Evidence

| Check | Execution Basis | Observed Outcome |
|---|---|---|
| Candidate source fingerprint (`317b3a84...`) | Independently executed (`scripts/verify-sprint2r-evidence.py --fingerprint`) | **PASS (EXACT MATCH)** |
| 30 Sprint 3 evidence logs SHA-256 | Independently executed (Python `hashlib.sha256` vs `sprint-3-evidence/index.json`) | **PASS (30/30 MATCH, 0 mismatches)** |
| Sprint 2R acceptance report SHA-256 | Independently executed (`sha256sum`) | **PASS (`bb92034a...`)** |
| Contract binding drift (`types.ts`, `types_generated.go`) | Independently executed (`node scripts/generate-types.mjs` + `diff -u`) | **PASS (ZERO DRIFT)** |
| Central test count & `postgres-central.log` reconciliation | Independently inspected raw log & test sources | **PASS (`3` migrations + `0` pending, `5/5` tenancy, `13/13` central)** |
| Go ordinary/`-race`, PG16, TS, Linux worker, Hosted CI `46115579702` | Sandbox lacks Go/PG16/`node_modules`; private GitHub CI inaccessible | **Local evidence checksummed; hosted CI `46115579702` unverified (`AUD-S3-P1-02`)** |

---

## 19. BRD Requirement Gaps

See `O1-Sprint-3-Traceability.csv` for full wave-by-wave classification. Within O1 test-only scope, the only material BRD behavioral gaps are those captured in `AUD-S3-P1-01` (OP01-FR-05, OP33-FR-03, OP12-FR-03 customer suspension/exit & dispatch authority revalidation) and `AUD-S3-P2-01..06` (defense-in-depth DB trigger, config staging parity, multi-component health projection, pre-dispatch progress, lifecycle transitions, onboarding hold/health projection). Production-only BRD requirements (OP06 OIDC/MFA, OP10/28 TPM/PKI, OP26 real OCI rollouts, OP08 external WORM anchor) remain legitimately `GOVERNANCE_BLOCKED` / `OUT_OF_SCOPE`.

---

## 20. Sprint 4 Service-Readiness Assessment

`services/ops-api/modules/` provides solid write workflows and single-record getters (`inventory`, `artifact`, `deliveryStatus`, `status`, `assess`, `history`) with safe `ServiceError` codes and role checks. Before the Sprint 4 Operations Console can render list views without bypassing service boundaries, Sprint 4 should add scoped, paginated read-model queries (all read-only over `TenantDatabase`) for:
1. Paginated **jobs list** (filterable by site/installation/state) + **job attempts** & **AUX-01 progress** history per job.
2. **Artifact catalogue** list, **entitlement** revision history, and **approval request / grant** list (pending vs. issued vs. consumed/revoked).
3. **Backup status** list, **deployment plan** list, **configuration revision** history, and **per-component health** summary (alongside fixing `AUD-S3-P2-03`).
4. **Safe presentation boundary:** Never expose raw `SyntheticContext`, test tokens, or internal NestJS service proxies directly to a browser; keep Sprint 4 UI strictly behind a test-only BFF/adapter with explicit synthetic-mode banners and no production ingress (`AUD-S2-GOV-05`).

---

## 21. Remaining Governance Restrictions (Unchanged)

All six production governance blockers (`AUD-S2-GOV-01` through `AUD-S2-GOV-06`) remain **OPEN**: `OD01–OD08` (`0/8` signed), `Q01–Q07` open, joint `LOCAL-01` sign-off open, OS service-account isolation unimplemented, TPM/PKI/CA/KMS/TUF/mTLS gated, OIDC/MFA/production ingress gated, and physical power-loss/real OCI/hold-release/clinical commissioning gated.

---

## 22. Permitted & Prohibited Next-Sprint Scope + Mandatory Verdict

See `O1-Sprint-3-Sprint4-Entry-Gate.md` for full entry conditions and Sprint 4 scope boundaries.

```text
AUDITED_COMMIT: f7ac78a78cd1edfa7962d4718fa9bc18d91bf6a8
ACCEPTED_SPRINT_2R_BASELINE: 92b3b4059dc96ea4ec78222d6774f4ad16873c23
CANDIDATE_SOURCE_FINGERPRINT: 317b3a84a38c49e3f6a94cb6a4415fc7afb4f4e23e8fbf3a30458b0044d8dc29
SOURCE_FINGERPRINT_VERIFIED: YES
EVIDENCE_INTEGRITY: PASS_30_OF_30_LOGS_VERIFIED
HOSTED_CI_CURRENT_COMMIT: UNVERIFIED_PRIVATE_REPO_46115579702
SPRINT_2R_ACCEPTANCE_PRESERVED: YES_ZERO_REGRESSIONS
WAVE_3A_CENTRAL_APPLICATION: VERIFIED_SOURCE_STRONG
WAVE_3B_CUSTOMER_SITE_INSTALLATION: PARTIALLY_IMPLEMENTED_P2_LIFECYCLE_LINEAGE
WAVE_3C_SYNTHETIC_ENROLMENT: FAILED_P1_SUSPENDED_CUSTOMER_BYPASS
WAVE_3D_ARTIFACT_ENTITLEMENT_APPROVAL: VERIFIED_SOURCE_STRONG
WAVE_3E_JOB_ORCHESTRATION: FAILED_P1_DISPATCH_REVALIDATION_AND_P2_TRIGGER
WAVE_3F_RECEIPTS_TELEMETRY_BACKUP: PARTIALLY_IMPLEMENTED_P2_HEALTH_AND_PROGRESS
WAVE_3G_CONFIG_PREREQUISITES_OFFLINE: PARTIALLY_IMPLEMENTED_P2_STAGE_AUTHORISER
WAVE_3H_AUDIT_ONBOARDING: PARTIALLY_IMPLEMENTED_P2_ONBOARDING_PROJECTION
WAVE_3I_INTEGRATED_VERTICAL_SLICE: EVIDENCE_ACCEPTED_HOSTED_CI_PENDING
CENTRAL_AUTHORITY_BOUNDARIES: VERIFIED_SOURCE_STRONG
TEST_ONLY_TRANSPORT_ISOLATION: VERIFIED_SOURCE_PRIVATE_PIPE
RUNTIME_DATABASE_LEAST_PRIVILEGE: VERIFIED_SOURCE_NON_OWNER_NOBYPASSRLS
PROVISIONING_DATABASE_LEAST_PRIVILEGE: VERIFIED_SOURCE_SCOPED_GRANTS
MIGRATION_003_COMPATIBILITY: PARTIALLY_IMPLEMENTED_P2_TRIGGER_GAPS
TENANT_AND_SITE_ISOLATION: VERIFIED_SOURCE_FORCE_RLS
INSTALLATION_AGENT_IDENTITY_BINDING: VERIFIED_SOURCE_STRONG
SYNTHETIC_ENROLMENT_POP: VERIFIED_SOURCE_ED25519_CSR_HMAC
SINGLE_USE_CLAIM_CONSUMPTION: VERIFIED_SOURCE_ATOMIC_UPDATE
GLOBAL_ARTIFACT_IMMUTABILITY: VERIFIED_SOURCE_ADVISORY_LOCKED
ENTITLEMENT_LIFECYCLE: PARTIALLY_IMPLEMENTED_DISPATCH_RECHECK_GAP
INDEPENDENT_SITE_CONSENT: VERIFIED_SOURCE_DUAL_PROOF
CENTRAL_APPROVAL_CONSUMPTION: PARTIALLY_IMPLEMENTED_P2_TRIGGER_REVOKED_AT
JOB_IDEMPOTENCY: VERIFIED_SOURCE_REQUEST_SHA256
INSTALLATION_SEQUENCE_INTEGRITY: VERIFIED_SOURCE_UNIQUE_PER_INSTALLATION
DISPATCH_AUTHORITY_REVALIDATION: FAILED_AUD_S3_P1_01
UNRESOLVED_SITE_HOLDS: VERIFIED_SOURCE_SITE_WIDE
AUX01_PROGRESS: PARTIALLY_IMPLEMENTED_P2_PRE_DISPATCH_ALLOWED
MC04_TERMINAL_BINDING: VERIFIED_SOURCE_STRONG
TERMINAL_RECEIPT_IMMUTABILITY: VERIFIED_SOURCE_EVIDENCE_SHA256
MC07_TELEMETRY_PRIVACY: PARTIALLY_IMPLEMENTED_P2_COMPONENT_MASKING
MC14_BACKUP_BINDING: VERIFIED_SOURCE_PLAN_BOUND
CONFIGURATION_STAGING_AUTHORITY: PARTIALLY_IMPLEMENTED_P2_MISSING_DB_KEY_CHECK
AUDIT_CHAIN_INTEGRITY: VERIFIED_SOURCE_ADVISORY_LOCKED_HASH_CHAIN
TECHNICAL_ONBOARDING_TRUTHFULNESS: PARTIALLY_IMPLEMENTED_P2_STALE_ARTIFACT_HOLD_GAP
FOUR_INSTALLATION_INTEGRATION: EVIDENCE_ACCEPTED_2_TENANTS_3_SITES_4_INSTALLS
TWO_PRODUCT_NEUTRALITY: VERIFIED_SOURCE_ZYPOSONO_AND_MOCK_SECONDARY
CENTRAL_CRASH_BEFORE_COMMIT: EVIDENCE_ACCEPTED_REAL_SIGKILL_PROCESS
CENTRAL_CRASH_AFTER_COMMIT: EVIDENCE_ACCEPTED_REAL_SIGKILL_PROCESS
ACKNOWLEDGEMENT_LOSS_RECOVERY: EVIDENCE_ACCEPTED_IDENTICAL_RECEIPT_REDELIVERY
DUPLICATE_EFFECT_PREVENTION: EVIDENCE_ACCEPTED_ONE_EFFECT_PER_INSTALL
REVOKED_KEY_RECOVERY_REGRESSION: PASS_NO_REGRESSION_VS_SPRINT_2R
POSTGRESQL_RUNTIME_TESTS: IMPLEMENTED_UNVERIFIED_IN_SANDBOX_LOCAL_LOG_CHECKSUMMED
CENTRAL_RUNTIME_TESTS: IMPLEMENTED_UNVERIFIED_IN_SANDBOX_LOCAL_LOG_CHECKSUMMED
LINUX_RUNTIME_TESTS: IMPLEMENTED_UNVERIFIED_IN_SANDBOX_LOCAL_LOG_CHECKSUMMED
GO_RACE_REGRESSION: IMPLEMENTED_UNVERIFIED_IN_SANDBOX_LOCAL_LOG_CHECKSUMMED
TEST_INTEGRITY: VERIFIED_SOURCE_COUNTS_RECONCILED_ZERO_INFLATION
SPRINT_4_SERVICE_READINESS: CONDITIONAL_NEEDS_P1_FIX_AND_READ_MODELS
P0_FINDINGS: 0
P1_FINDINGS: 2
P2_FINDINGS: 6
P3_FINDINGS: 1
GOVERNANCE_BLOCKERS: 6_OPEN (AUD-S2-GOV-01..06)
OVERALL_ENGINEERING_SCORE: 8.7/10
O1_SPRINT_3_INDEPENDENT_VERDICT: GO_WITH_CONDITIONS_TEST_ONLY
OD01_TO_OD08_APPROVED: 0_OF_8
O0_PRODUCTION_GATE: NO_GO
PRODUCTION_TRUST_INTEGRATION_ALLOWED: NO
PRODUCTION_OPERATOR_INGRESS_ALLOWED: NO
O1_RUNTIME_VERIFIED: NO_FORMAL_GATE_PASS
CLINICAL_PRODUCTION_READY: NO_GO
REMEDIATION_REQUIRED: YES_2_P1_CONDITIONS_BEFORE_SPRINT_4
READY_FOR_O1_SPRINT_4_TEST_ONLY: CONDITIONAL_ON_AUD_S3_P1_01_AND_AUD_S3_P1_02
```
