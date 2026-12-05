'use client';

/**
 * AuthProvider for ZypoOps One Operations Console.
 *
 * Rules:
 * - Never presents a mock profile as an authenticated production operator.
 * - Explicitly surfaces IAM unconfigured state (pending OD05 / Q05).
 * - Supports session-expired and access-denied transitions cleanly.
 */

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { getAppConfig } from '../config/app-config';
import { ROLE_PERMISSIONS } from './permissions';
import type {
  AuthAdapter,
  AuthStatus,
  OperatorProfile,
  SessionState,
} from './types';

const PREVIEW_OPERATOR_PROFILE: OperatorProfile = Object.freeze<OperatorProfile>({
  subjectId: 'preview-unauthenticated',
  displayName: 'Unauthenticated Preview',
  email: 'iam-pending@zyposoft.internal',
  initials: 'OP',
  roleLabel: 'Dev fixture preview · Not authenticated',
  roles: ['provisioner', 'operator'],
  permissions: ROLE_PERMISSIONS.provisioner,
  tenantScope: 'ALL_ASSIGNED',
});

interface AuthContextValue {
  readonly session: SessionState;
  readonly adapter: AuthAdapter;
  readonly markSessionExpired: () => void;
  readonly resetPreviewState: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const config = useMemo(() => getAppConfig(), []);
  const [statusOverride, setStatusOverride] = useState<AuthStatus | null>(null);

  const isPreview = config.dataSourceMode === 'dev-fixture' && !config.iamConfigured;

  const status: AuthStatus =
    statusOverride ?? (config.iamConfigured ? 'unauthenticated' : 'unconfigured');

  const session = useMemo<SessionState>(
    () => ({
      status,
      isAuthenticated: false,
      isPreviewSession: isPreview && status === 'unconfigured',
      operator: isPreview && status === 'unconfigured' ? PREVIEW_OPERATOR_PROFILE : null,
      expiresAt: null,
      iamDependencyNote:
        'Production operator sign-in requires managed OIDC + WebAuthn approval under OD05 / Q05.',
    }),
    [status, isPreview],
  );

  const adapter = useMemo<AuthAdapter>(
    () => ({
      providerName: config.iamConfigured
        ? 'Zyposoft Managed OIDC'
        : 'Pending OD05 / Q05 Approval',
      isConfigured: config.iamConfigured,
      async beginOidcSignIn(email: string) {
        return {
          status: 'IAM_PENDING_APPROVAL',
          message: `Managed OIDC sign-in for ${email.trim()} is not yet enabled. Operator identity provider integration awaits OD05 / Q05 approval (P2).`,
        };
      },
      async signOut() {
        setStatusOverride('unauthenticated');
      },
    }),
    [config.iamConfigured],
  );

  const markSessionExpired = useCallback(() => {
    setStatusOverride('expired');
  }, []);

  const resetPreviewState = useCallback(() => {
    setStatusOverride(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      adapter,
      markSessionExpired,
      resetPreviewState,
    }),
    [session, adapter, markSessionExpired, resetPreviewState],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider.');
  }
  return ctx;
}
