# ZypoOps One — P2 Complete Login & Password Recovery Report

**Baseline Commit:** `51d66902821479da6675f1e0742e7ae5409d2e0f`  
**Date:** 6 December 2026

---

## 1. Summary of Implemented Capabilities (Waves A–J + CI Fix)

- **Wave A & B — Branded Keycloak 26.0.7 Login Theme (`infrastructure/local-development/keycloak/themes/zypoops/`):**
  - Inherits `keycloak.v2` (`login/theme.properties`) and `base` (`email/theme.properties`)—preserving Keycloak's native form actions, hidden fields, show/hide password controls, password manager compatibility, paste support, and WebAuthn MFA templates.
  - Branded with ZypoOps One logo lockup, teal/slate design tokens (`#12685e`, `#f5f7f8` / `#10191e`), light & dark (`prefers-color-scheme: dark`) support, Inter typography, WCAG focus rings, **Welcome back** heading, **Login ID or email address** + **Password** + **Forgot password?** + **Sign in** controls, double-submit protection, and **Zyposoft Technologies Private Limited** footer.
  - Zero password fields in Next.js or NestJS; Keycloak remains the sole credential authority.
- **Wave C — Single Login Experience:**
  - Opening `http://127.0.0.1:3410` redirects via `/login` directly to `/api/v1/auth/oidc/start` -> branded Keycloak login screen -> OIDC PKCE callback -> PostgreSQL session -> dashboard. Eliminates the previous double-login step.
  - `/login` stops cleanly on `?reason=logged_out|expired|invalid|denied|unavailable` or when IAM is unconfigured, preventing redirect loops and unwanted silent re-authentication after explicit logout.
- **Wave D — Distinct Login ID & Email Support:**
  - Updated `provision-first-operator.mjs` to support optional `FIRST_OPERATOR_USERNAME` (defaulting to `FIRST_OPERATOR_EMAIL` for backward compatibility) while preserving existing Keycloak subjects and `issuer + subject` binding in `zop.operator_account`.
- **Waves E, F, G, H, I — Forgot Password, Mailpit & Non-Destructive Realm Update:**
  - Added pinned `axllent/mailpit:v1.21.8` (`mailpit:1025` internal SMTP, `127.0.0.1:8025` loopback Web inbox) and mounted `./keycloak/themes/zypoops:/opt/keycloak/themes/zypoops:ro` in `docker-compose.yml`.
  - Enabled `resetPasswordAllowed: true`, `actionTokenGeneratedByUserLifespan: 900`, password policy (`length(12)` + complexity + `notUsername` + `passwordHistory(3)`), and Mailpit SMTP in `zypoops-dev-realm.json`.
  - Created branded HTML + plain-text password reset email templates (`email/html/password-reset.ftl`, `email/text/password-reset.ftl`) with safe generic confirmation copy that never reveals whether an account exists.
  - Created **non-destructive idempotent realm updater** (`pnpm ops:configure-realm` -> `infrastructure/local-development/configure-dev-realm.mjs`) that updates an existing Keycloak realm without deleting volumes, users, credentials, or PostgreSQL records.
- **Wave J — Backchannel Logout & End-Session Logout:**
  - Added `POST /api/v1/auth/backchannel-logout` in `services/ops-api/http/server.ts` verifying Keycloak's signed `logout_token` JWT via JWKS and revoking all active `zop.operator_session` rows for `(issuer, sub)`.
  - Updated `POST /api/v1/auth/logout` and `AppShell` sign-out to revoke the PostgreSQL session, clear `zypoops_session`, and redirect through Keycloak's end-session endpoint to `/login?reason=logged_out`.
- **Section 15 — CI Playwright Fix:**
  - Fixed the outdated `OD05/Q05` assertion in `apps/operations-console/tests/console.spec.ts` (workflow run `47559913986`) and added assertions verifying zero internal jargon, zero password input in React, and clean `?reason=logged_out` / `?reason=expired` handling.

---

## 2. Non-Destructive Upgrade & Verification Steps on `D:\ZypoOps-One`

```powershell
# 1. Extract the P2 Auth & Recovery package directly into D:\ZypoOps-One
tar -xf "$HOME\Downloads\ZypoOps-One-P2-Login-And-Recovery.zip" -C "D:\ZypoOps-One"

# 2. Bring up Mailpit and mount the zypoops theme into Keycloak (NON-DESTRUCTIVE — keeps all volumes & data!)
docker compose --env-file .env.dev -f infrastructure/local-development/docker-compose.yml up -d

# 3. Apply theme, resetPasswordAllowed, Mailpit SMTP, and backchannel logout to existing zypoops-dev realm
docker inspect zypoops-keycloak-dev --format '{{range .Config.Env}}{{println .}}{{end}}' | ForEach-Object {
  if ($_ -match '^KC_BOOTSTRAP_ADMIN_USERNAME=(.*)$') { $env:KC_ADMIN_USER = $Matches[1] }
  if ($_ -match '^KC_BOOTSTRAP_ADMIN_PASSWORD=(.*)$') { $env:KC_ADMIN_PASSWORD = $Matches[1] }
}
pnpm ops:configure-realm

# 4. Run lint, typecheck, build, and Playwright tests
pnpm lint
pnpm typecheck
pnpm --dir apps/operations-console lint
pnpm --dir apps/operations-console typecheck
pnpm --dir apps/operations-console build
pnpm --dir apps/operations-console test

# 5. Restart backend (pnpm ops:dev) and frontend (pnpm --dir apps/operations-console dev)
#    Open http://127.0.0.1:3410 -> branded ZypoOps One login screen appears directly!
#    Open http://127.0.0.1:8025 -> Mailpit inbox for testing Forgot Password emails!
```

---

## 3. Verification Honesty Notice

- Static import and frozen-file checks passed in the offline sandbox (0 modifications to migrations `001`–`006`, management contracts, Agent, or Helper).
- Live end-to-end password-reset email delivery via Mailpit, Keycloak password reset completion, and live screenshots have **not** been executed in the offline sandbox VM and must be verified on `D:\ZypoOps-One` using the steps above before claiming live password recovery is verified.
