# Sprint 3R runtime evidence

28 November 2026. Audited baseline `f7ac78a78cd1edfa7962d4718fa9bc18d91bf6a8`. Candidate source SHA-256 `4b2eea66bd17722ee6ce15b6a9a5e3b0e93cb95249bf29b42b49623f253e819e`. Hosted baseline run 46115579702 succeeded on the exact baseline, including PostgreSQL integration. The source fingerprint covers normalized runtime, harness and CI sources using the repository verifier. Local evidence is unsigned. Hosted remediation status is UNRUN_UNCOMMITTED. [Hosted baseline](https://github.com/zyposofttech/ZypoOps-One/actions/runs/46115579702)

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

The register records 33 raw log hashes, command arguments, exit codes, durations, platform, and named test outcomes. Success and skip totals are per execution mode. An archived Sprint 3 health projection produced HEALTHY for an older DOWN product plus a newer HEALTHY Agent, raising the expected assertion failure. That witness used an in-memory reader with the original implementation. Authorization defects on the old commit are documented by source inspection. Corrected denials were exercised in real PostgreSQL transactions. [Evidence register](sprint-3r-evidence/index.json) · [Read-model red witness](sprint-3r-evidence/baseline-health-red.log) · [PostgreSQL and integration results](sprint-3r-evidence/postgres-central.log)

On Windows the harness used a disposable PostgreSQL 16.13 cluster with four-connection Prisma pools. Separate non-owner migration, synthetic provisioning and runtime roles were used. An administrative test fixture supplied deterministic state changes, inspected durable outcomes and observed blocked PostgreSQL backends. Authority calls used the regular scoped runtime or provisioning connection. The original Linux Agent, Helper and both products ran as UID/GID 65534. Each of four installations produced exactly one simulated effect, including across lost acknowledgements and process termination before and after central receipt commit. The fourth installation reconciled its original signed receipt during customer suspension. The Sprint 2R suite exercised all 21 crash-matrix subcases plus the separate committed-disconnect case. [Linux ordinary](sprint-3r-evidence/linux-sprint2.log) · [Linux race](sprint-3r-evidence/linux-race-sprint2.log)
