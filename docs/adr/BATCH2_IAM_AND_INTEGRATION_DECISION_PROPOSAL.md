# Batch 2 — Operator IAM (OD05 / Q05) & Narrow Sprint 4 Integration Decision Proposal

**STATUS: PROPOSED — ARCHITECTURE & SECURITY AUTHORITY APPROVAL REQUIRED**  
**Date:** 5 December 2026  
**Scope:** Minimum decisions required to connect live OIDC operator authentication (P2) and non-privileged persistent Customer, Site, and Installation HTTP/PostgreSQL workflows (P3/P4).

---

## 1. Decision 1 — Managed OIDC Identity Provider (OD05 / Q05)

### Recommendation
- **Production Managed OIDC Provider (Recommended):** **Microsoft Entra ID** (or **Auth0 Enterprise** if Zyposoft does not standardise on Microsoft 365). Entra ID natively supports OIDC Authorization Code + PKCE, phishing-resistant FIDO2/WebAuthn passkeys, Conditional Access, SCIM lifecycle hooks, and India data residency options without self-hosting operational burden.
- **Isolated Development IdP Environment (Separate Approval):** A dedicated non-production tenant (Entra External/Dev tenant, Auth0 Dev tenant, or isolated local Keycloak container strictly for `NODE_ENV=development` / CI) with zero trust overlap with production keys or production operator accounts.

### Normative IAM Controls Proposed for Sign-Off
| Control Area | Proposed Standard |
|---|---|
| OIDC Flow | Authorization Code Flow with **PKCE (S256)** and server-side state/nonce verification in the BFF/API layer. No implicit flow; no access tokens stored in browser `localStorage` or `sessionStorage`. |
| MFA Policy | Mandatory phishing-resistant **WebAuthn / FIDO2 passkey** enrolment for all operators; SMS/email OTP disallowed. |
| Session Cookies | Server-issued opaque session ID in `HttpOnly`, `Secure`, `SameSite=Lax` cookie (`zypoops_session`), backed by server-side session store in PostgreSQL (or Redis). |
| Session Lifetime | 8-hour absolute maximum; 30-minute idle timeout; immediate server-side revocation on logout, role downgrade, or account deactivation. |
| Operator Provisioning & Lifecycle | Individual corporate accounts only (no shared admin logins); no passwords stored in ZypoOps PostgreSQL. States: `INVITED` -> `ACTIVE` -> `DEACTIVATED`. |
| Role & Tenant/Site Assignments | Resolved exclusively server-side from verified OIDC `sub` mapped to `zop.operator_role` (least-privilege: `readonly_auditor`, `operator`, `provisioner`, `operations_admin`). Browser-supplied roles/tenant claims are rejected. |
| Maker-Checker & Privilege Separation | `operations_admin` manages operator accounts/roles only and grants **zero** implicit Agent, Local Helper, or clinical permissions. Privileged role escalations require maker-checker sign-off. |
| Emergency Break-Glass Recovery | Two sealed hardware FIDO2 keys held under dual-custody Security Authority procedure; break-glass login triggers immediate out-of-band security alert and mandatory post-incident audit. |
| PostgreSQL RLS Context | Every authenticated HTTP request executes inside `TenantDatabase.run(verifiedIdentity, ...)` using transaction-local `SET LOCAL` with a non-owner runtime DB role (`zop_runtime` / narrow provisioning role) that cannot bypass `FORCE ROW LEVEL SECURITY`. |

---

## 2. Decision 2 — Narrow Sprint 4 Non-Privileged HTTP/BFF Integration Authorisation

### Scope Requested
Authorise a narrow, non-privileged NestJS HTTP/BFF adapter over the frozen Sprint 3R.3 core (`16fb94c28103df6a0b6ec99cba8f6d57b6c53259`) limited strictly to:
1. **Authentication BFF:** `GET /api/v1/auth/oidc/start`, `GET /api/v1/auth/oidc/callback`, `GET /api/v1/auth/session`, `POST /api/v1/auth/logout`.
2. **Operators:** `GET /api/v1/operators`, `GET /api/v1/operators/:id`, `POST /api/v1/operators`, `PATCH /api/v1/operators/:id/status`, `POST /api/v1/operators/:id/revoke-sessions`.
3. **Customers:** `GET /api/v1/customers`, `GET /api/v1/customers/:id`, `POST /api/v1/provisioning/customers-with-site` (delegates to `RegistryService.createSite`), `PATCH /api/v1/customers/:id` (delegates to `RegistryService.updateCustomer`; blocks `EXITED` reactivation).
4. **Sites:** `GET /api/v1/sites`, `GET /api/v1/sites/:id`, `POST /api/v1/sites` (delegates to `RegistryService.createSite`).
5. **Installations:** `GET /api/v1/installations`, `GET /api/v1/installations/:id`, `POST /api/v1/installations` (delegates to `RegistryService.register`; initial health `UNKNOWN`).
6. **Dashboard & Activity Read Models:** `GET /api/v1/fleet/overview`, `GET /api/v1/alerts`, `GET /api/v1/activity`, `GET /api/v1/search` (bounded pagination `1–100`, redacted — never exposing `signed_wire`, keys, or clinical data).

### Explicitly Excluded (Remain Blocked)
- Privileged job dispatch (`JobService.create` / `next`), `LOCAL-01` configuration apply, certificate issuance / agent enrolment (`EnrolmentService`), site ownership transfer (`SIGNED_TRANSFER_CEREMONY_REQUIRED`), and `EXITED` customer reactivation (`LIFECYCLE_APPROVAL_REQUIRED`).
- **AUX-01 Audit Evidence Condition:** The prior Sprint 3/3R AUX-01 audit evidence condition remains formally recorded and is **NOT waived** by this narrow non-privileged integration proposal.

### Additive Database Migration Proposal (Post-Approval)
Preserves migrations `001_o0` through `006_proposal_confirmation` completely unchanged. Requires one additive migration (`007_operator_iam_sessions`) adding:
- `zop.operator_account` (`id`, `idp_subject`, `email`, `display_name`, `status`, `mfa_method`, `created_at`, `updated_at`)
- `zop.operator_session` (`id`, `operator_id`, `token_hash`, `expires_at`, `revoked_at`, `created_at`)

---

## 3. Sign-Off Block

| Decision Track | Authority Required | Decision (Approve / Reject) | Approver & Date |
|---|---|---|---|
| Isolated Dev IdP + Local PostgreSQL Integration | Architecture Authority | __________________ | __________________ |
| Production Managed OIDC IdP (OD05 / Q05) | Security Authority & Architecture Authority | __________________ | __________________ |
| Narrow Non-Privileged Sprint 4 HTTP/BFF Scope | Security Authority & Product Sponsor | __________________ | __________________ |
