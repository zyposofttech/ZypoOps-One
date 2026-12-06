# Local Verification Runbook — Consolidated Engineering Recovery v1.0 (Windows PowerShell 5.1)

Execute these commands in PowerShell 5.1 from `D:\ZypoOps-One` (one command per line; do not use `&&`).

## 1. Extract Package & Clean Up Obsolete Files
```powershell
cd D:\ZypoOps-One
tar -xf ZypoOps-One-Engineering-Recovery-v1.0.zip
```

Remove the obsolete files listed in `FILES_TO_REMOVE.txt` (verify `git status` first):
```powershell
Remove-Item -ErrorAction SilentlyContinue apps/operations-console/lib/fleet.ts
Remove-Item -ErrorAction SilentlyContinue REMOVED_FILES.txt
Remove-Item -ErrorAction SilentlyContinue apps/operations-console/pnpm-lock.yaml
```
*(Keep a local untracked `.env.local` if needed, but untrack it from git via `git rm --cached apps/operations-console/.env.local`.)*

## 2. Bootstrap PostgreSQL Roles & Apply Additive Migration 010
```powershell
Get-Content infrastructure/local-development/bootstrap-db-roles.sql | docker exec -i zypoops-postgres-ops psql -U zop_admin -d zypoops_dev
pnpm db:migrate:dev
pnpm db:generate
```

Verify `schema.prisma` validates cleanly:
```powershell
pnpm exec prisma validate --schema packages/database/schema.prisma
```

## 3. Static Typecheck, Lint, and Regression Tests
```powershell
pnpm typecheck
pnpm lint
node --test tests/batch3-functional-regression.test.mjs
pnpm --dir apps/operations-console typecheck
pnpm --dir apps/operations-console lint
pnpm --dir apps/operations-console build
```

## 4. Live Stack & Integration Verification
Start the Ops API in a dedicated terminal (`$env:ZOP_DEV_INTEGRATION_APPROVED='true'`):
```powershell
pnpm ops:dev
```

In another terminal, verify `/healthz`, `/readyz`, and the live integration test suite:
```powershell
Invoke-RestMethod http://127.0.0.1:4100/healthz
Invoke-RestMethod http://127.0.0.1:4100/readyz
node --test tests/recovery-live-integration.test.mjs
```

## 5. Frontend Browser Tests
```powershell
pnpm --dir apps/operations-console test
```
