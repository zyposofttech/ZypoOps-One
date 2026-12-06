# Local Verification Runbook — Engineering Recovery v1.1 (Windows PowerShell 5.1)

Run one command per line from `D:\ZypoOps-One` (do not use `&&`).

## 1. Extract Package & Remove Superseded Files
```powershell
cd D:\ZypoOps-One
tar -xf ZypoOps-One-Engineering-Recovery-v1.1.zip

# Remove retired legacy HTTP handlers replaced by services/ops-api/src/ NestJS modules
@(
  'services\ops-api\http\admin-catalogue-handlers.ts',
  'services\ops-api\http\handlers.ts',
  'services\ops-api\http\site-install-handlers.ts',
  'services\ops-api\http\session.ts',
  'services\ops-api\http\oidc.ts',
  'services\ops-api\http\oidc-state.ts',
  'services\ops-api\http\keycloak-admin.ts',
  'services\ops-api\http\logger.ts',
  'services\ops-api\http\ops-nest-adapter.ts',
  'apps\operations-console\lib\fleet.ts',
  'apps\operations-console\pnpm-lock.yaml',
  'REMOVED_FILES.txt'
) | ForEach-Object { Remove-Item -ErrorAction SilentlyContinue $_ }

# Untrack .env.local from git while preserving your local file on disk
git rm --cached --ignore-unmatch apps/operations-console/.env.local
```

## 2. Install Unified Workspace Dependencies (`@nestjs/platform-express` + unified `pnpm-lock.yaml`)
```powershell
Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force
pnpm install
```

## 3. Start Docker Stack, Bootstrap Roles & Apply Migration 010
```powershell
docker compose --env-file .env.dev -f infrastructure/local-development/docker-compose.yml up -d
Get-Content .env.dev | ForEach-Object {
  if ($_ -match '^\s*([^#][^=]+?)=(.*)$') {
    [Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim().Trim('"'), 'Process')
  }
}
Get-Content infrastructure/local-development/bootstrap-db-roles.sql | docker exec -i zypoops-postgres-ops psql -U zop_admin -d zypoops_dev
pnpm db:migrate:dev
pnpm db:generate
pnpm exec prisma validate --schema packages/database/schema.prisma
```

## 4. Apply Non-Destructive Keycloak WebAuthn MFA Flow
```powershell
pnpm ops:configure-realm
```

## 5. Run Static Gates & Architectural Regression Suite
```powershell
pnpm typecheck
pnpm lint
pnpm test:recovery
pnpm --dir apps/operations-console typecheck
pnpm --dir apps/operations-console lint
pnpm --dir apps/operations-console build
```

## 6. Start Authoritative NestJS Ops API (Terminal 1) & Console (Terminal 2)
Terminal 1:
```powershell
cd D:\ZypoOps-One
node --env-file=.env.dev services/ops-api/src/main.ts
```

Terminal 2:
```powershell
cd D:\ZypoOps-One
pnpm --dir apps/operations-console dev
```

## 7. Run Live Health Probes, Integration Tests & Both Playwright Suites (Terminal 3)
```powershell
cd D:\ZypoOps-One
Invoke-RestMethod http://127.0.0.1:4100/healthz
Invoke-RestMethod http://127.0.0.1:4100/readyz
pnpm test:live
pnpm --dir apps/operations-console test
pnpm --dir apps/operations-console test:live
```
