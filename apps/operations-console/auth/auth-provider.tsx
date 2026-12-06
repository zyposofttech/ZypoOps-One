'use client';

/**
 * AuthProvider for ZypoOps One Operations Console.
 *
 * Rules:
 * - Normal application mode NEVER fabricates a preview operator or fake session.
 * - Resolves session state via the server-side BFF endpoint (/api/auth/session).
 * - Initiates single-step OIDC Authorization Code + PKCE redirect to the branded
 *   Keycloak login screen without collecting raw passwords in React.
 * - Explicit logout revokes the PostgreSQL session and returns Keycloak's
 *   end-session URL so SSO is terminated cleanly without silent re-auth.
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
        'Sign-in is temporarily unavailable because the identity service is not configured for this environment.',
    }),
    [status, operator, isFixtureOptIn, expiresAt],
  );

  const adapter = useMemo<AuthAdapter>(
    () => ({
      providerName: config.iamConfigured
        ? config.idpDisplayName
        : 'Unavailable',
      isConfigured: config.iamConfigured && Boolean(config.apiBaseUrl),
      async beginOidcSignIn(
        returnPath: string,
        loginHint?: string,
        forceLogin = false,
      ) {
        const safeNext = sanitizeReturnPath(returnPath);
        if (!config.iamConfigured || !config.apiBaseUrl) {
          return {
            status: 'IAM_UNAVAILABLE',
            message:
              'Sign-in is currently unavailable. Please contact your Zyposoft administrator.',
          };
        }
        const params = new URLSearchParams({ next: safeNext });
        if (loginHint?.trim()) {
          params.set('login_hint', loginHint.trim());
        }
        if (forceLogin) {
          params.set('prompt', 'login');
        }
        const redirectUrl = `${config.apiBaseUrl}/api/v1/auth/oidc/start?${params.toString()}`;
        return {
          status: 'REDIRECTING',
          message: 'Redirecting to ZypoOps One sign-in…',
          redirectUrl,
        };
      },
      async signOut() {
        let idpLogoutUrl: string | undefined;
        try {
          const res = await fetch('/api/auth/logout', {
            method: 'POST',
            credentials: 'include',
          });
          if (res.ok) {
            const body = (await res.json().catch(() => null)) as {
              idpLogoutUrl?: string;
            } | null;
            idpLogoutUrl = body?.idpLogoutUrl;
          }
        } catch {
          // Proceed to clear local session state even if logout request fails.
        }
        setOperator(null);
        setExpiresAt(null);
        setStatus(config.iamConfigured ? 'unauthenticated' : 'unconfigured');
        return { idpLogoutUrl };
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
