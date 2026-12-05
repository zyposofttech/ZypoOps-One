'use client';

/**
 * AuthProvider for ZypoOps One Operations Console.
 *
 * Batch 2 (Wave A & D) Rules:
 * - Normal application mode NEVER fabricates a preview operator or fake session.
 * - Resolves session state via the server-side BFF endpoint (/api/auth/session)
 *   when IAM is configured, transitioning cleanly through loading -> authenticated
 *   | unauthenticated | expired.
 * - When IAM is not yet configured (pending OD05/Q05), stays in 'unconfigured'
 *   so protected routes redirect to /login with an honest status.
 * - Isolated fixture identity exists ONLY when NEXT_PUBLIC_ZYPOOPS_DATA_SOURCE=dev-fixture
 *   is explicitly set for automated UI tests.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { getAppConfig } from '../config/app-config';
import { ROLE_PERMISSIONS } from './permissions';
import { sanitizeReturnPath } from './return-path';
import type {
  AuthAdapter,
  AuthStatus,
  OperatorProfile,
  SessionState,
} from './types';

const TEST_FIXTURE_OPERATOR: OperatorProfile = Object.freeze<OperatorProfile>({
  subjectId: 'test-fixture-operator',
  displayName: 'Test Fixture Operator',
  email: 'fixture-test@zyposoft.internal',
  initials: 'TF',
  roleLabel: 'Isolated UI test fixture · Not production auth',
  roles: ['operations_admin', 'provisioner', 'operator'],
  permissions: ROLE_PERMISSIONS.operations_admin,
  tenantScope: 'ALL_ASSIGNED',
});

interface AuthContextValue {
  readonly session: SessionState;
  readonly adapter: AuthAdapter;
  readonly refreshSession: () => Promise<void>;
  readonly markSessionExpired: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const config = useMemo(() => getAppConfig(), []);
  const isFixtureOptIn = config.dataSourceMode === 'dev-fixture';

  const [status, setStatus] = useState<AuthStatus>(() => {
    if (isFixtureOptIn) return 'unconfigured';
    if (!config.iamConfigured) return 'unconfigured';
    return 'loading';
  });

  const [operator, setOperator] = useState<OperatorProfile | null>(() =>
    isFixtureOptIn ? TEST_FIXTURE_OPERATOR : null,
  );
  const [expiresAt, setExpiresAt] = useState<string | null>(null);

  const refreshSession = useCallback(async () => {
    if (isFixtureOptIn) {
      setStatus('unconfigured');
      setOperator(TEST_FIXTURE_OPERATOR);
      return;
    }
    if (!config.iamConfigured) {
      setStatus('unconfigured');
      setOperator(null);
      setExpiresAt(null);
      return;
    }
    setStatus('loading');
    try {
      const response = await fetch('/api/auth/session', {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (response.status === 401) {
        const body = (await response.json().catch(() => null)) as {
          reason?: string;
        } | null;
        setOperator(null);
        setExpiresAt(null);
        setStatus(body?.reason === 'expired' ? 'expired' : 'unauthenticated');
        return;
      }
      if (!response.ok) {
        setOperator(null);
        setExpiresAt(null);
        setStatus('unconfigured');
        return;
      }
      const data = (await response.json()) as {
        authenticated?: boolean;
        operator?: OperatorProfile;
        expiresAt?: string;
      };
      if (data.authenticated && data.operator) {
        setOperator(data.operator);
        setExpiresAt(data.expiresAt ?? null);
        setStatus('authenticated');
      } else {
        setOperator(null);
        setExpiresAt(null);
        setStatus('unauthenticated');
      }
    } catch {
      setOperator(null);
      setExpiresAt(null);
      setStatus('unauthenticated');
    }
  }, [config.iamConfigured, isFixtureOptIn]);

  useEffect(() => {
    if (!isFixtureOptIn && config.iamConfigured) {
      void refreshSession();
    }
  }, [isFixtureOptIn, config.iamConfigured, refreshSession]);

  const session = useMemo<SessionState>(
    () => ({
      status,
      isAuthenticated: status === 'authenticated' && operator !== null,
      isFixtureOptIn,
      operator,
      expiresAt,
      iamDependencyNote:
        'Production operator sign-in requires managed OIDC + WebAuthn MFA approval under OD05 / Q05 and authorised BFF session integration.',
    }),
    [status, operator, isFixtureOptIn, expiresAt],
  );

  const adapter = useMemo<AuthAdapter>(
    () => ({
      providerName: config.iamConfigured
        ? config.idpDisplayName
        : 'Pending OD05 / Q05 Approval',
      isConfigured: config.iamConfigured,
      async beginOidcSignIn(email: string, returnPath: string) {
        const safeNext = sanitizeReturnPath(returnPath);
        if (!config.iamConfigured) {
          return {
            status: 'IAM_PENDING_APPROVAL',
            message: `Managed OIDC sign-in for ${email.trim()} is not enabled yet. Operator identity provider configuration awaits OD05 / Q05 approval.`,
          };
        }
        if (!config.apiBaseUrl) {
          return {
            status: 'SERVICE_UNAVAILABLE',
            message:
              'The authentication gateway is not reachable. Configure NEXT_PUBLIC_ZYPOOPS_API_BASE_URL to enable OIDC sign-in.',
          };
        }
        const params = new URLSearchParams({
          login_hint: email.trim(),
          next: safeNext,
        });
        const redirectUrl = `${config.apiBaseUrl}/api/v1/auth/oidc/start?${params.toString()}`;
        return {
          status: 'REDIRECTING',
          message: `Redirecting to ${config.idpDisplayName}…`,
          redirectUrl,
        };
      },
      async signOut() {
        try {
          await fetch('/api/auth/logout', {
            method: 'POST',
            credentials: 'include',
          });
        } catch {
          // Proceed to clear local session state even if logout request fails.
        }
        setOperator(null);
        setExpiresAt(null);
        setStatus(config.iamConfigured ? 'unauthenticated' : 'unconfigured');
      },
    }),
    [config.iamConfigured, config.idpDisplayName, config.apiBaseUrl],
  );

  const markSessionExpired = useCallback(() => {
    setOperator(null);
    setExpiresAt(null);
    setStatus('expired');
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      adapter,
      refreshSession,
      markSessionExpired,
    }),
    [session, adapter, refreshSession, markSessionExpired],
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
