/**
 * Authentication, operator session, and least-privilege RBAC interfaces.
 *
 * Security & Governance boundaries:
 * - Client-side permissions are UX controls only; server-side API authorization
 *   and PostgreSQL RLS are the authoritative enforcement boundary.
 * - Operator administration NEVER grants implicit Agent, Helper, or clinical permissions.
 * - Never represent an unverified or mock profile as authenticated.
 */

export type OperatorRoleCode =
  | 'operations_admin'
  | 'provisioner'
  | 'operator'
  | 'readonly_auditor';

export type Permission =
  | 'fleet:read'
  | 'customers:read'
  | 'customers:register'
  | 'customers:manage'
  | 'sites:read'
  | 'sites:manage'
  | 'installations:read'
  | 'installations:manage'
  | 'products:read'
  | 'products:manage'
  | 'licences:read'
  | 'licences:propose'
  | 'deployments:read'
  | 'alerts:read'
  | 'activity:read'
  | 'audit:read'
  | 'operators:read'
  | 'operators:manage'
  // Future privileged permissions — kept unassigned until associated capabilities are authorised
  | 'releases:manage'
  | 'deployments:dispatch'
  | 'approvals:execute'
  | 'licensing:manage'
  | 'support:manage';

export type AuthStatus =
  | 'loading'
  | 'unconfigured'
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
  readonly isFixtureOptIn: boolean;
  readonly operator: OperatorProfile | null;
  readonly expiresAt: string | null;
  readonly iamDependencyNote: string;
}

export interface SignInResult {
  readonly status: 'IAM_UNAVAILABLE' | 'REDIRECTING' | 'SERVICE_UNAVAILABLE';
  readonly message: string;
  readonly redirectUrl?: string;
}

export interface AuthAdapter {
  readonly providerName: string;
  readonly isConfigured: boolean;
  beginOidcSignIn(returnPath: string, loginHint?: string, forceLogin?: boolean): Promise<SignInResult>;
  signOut(): Promise<{ idpLogoutUrl?: string }>;
}
