/**
 * Authentication and session state interfaces for ZypoOps One.
 *
 * Security & Governance boundary:
 * - Production identity provider integration is subject to OD05 / Q05 approval
 *   (managed OIDC + WebAuthn MFA).
 * - Never represent a mock or preview profile as authenticated.
 * - Never embed hardcoded administrator passwords or synthetic bearer tokens.
 */

export type OperatorRoleCode =
  | 'provisioner'
  | 'operator'
  | 'readonly_auditor';

export type Permission =
  | 'fleet:read'
  | 'customers:read'
  | 'customers:onboard'
  | 'sites:read'
  | 'installations:read'
  | 'deployments:read'
  | 'alerts:read'
  | 'activity:read';

export type AuthStatus =
  | 'unconfigured' // IAM provider not yet connected (pending OD05/Q05)
  | 'unauthenticated'
  | 'authenticated'
  | 'expired';

export interface OperatorProfile {
  readonly subjectId: string;
  readonly displayName: string;
  readonly email: string;
  readonly initials: string;
  readonly roleLabel: string;
  readonly roles: readonly OperatorRoleCode[];
  readonly permissions: readonly Permission[];
  readonly tenantScope: 'ALL_ASSIGNED' | string;
}

export interface SessionState {
  readonly status: AuthStatus;
  readonly isAuthenticated: boolean;
  readonly isPreviewSession: boolean;
  readonly operator: OperatorProfile | null;
  readonly expiresAt: string | null;
  readonly iamDependencyNote: string;
}

export interface AuthAdapter {
  readonly providerName: string;
  readonly isConfigured: boolean;
  beginOidcSignIn(email: string): Promise<{ status: 'IAM_PENDING_APPROVAL' | 'REDIRECTING'; message: string }>;
  signOut(): Promise<void>;
}
