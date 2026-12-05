/**
 * Application configuration for ZypoOps One Operations Console.
 *
 * Batch 2 (Wave A) Security & Startup Rules:
 * - Normal application startup ALWAYS runs in 'api' mode (login-first).
 * - Never silently falls back to synthetic dev fixtures.
 * - 'dev-fixture' mode is enabled ONLY when NEXT_PUBLIC_ZYPOOPS_DATA_SOURCE
 *   is explicitly set to 'dev-fixture' (e.g. isolated Playwright UI tests).
 * - Never embed credentials, signing keys, or synthetic identity tokens here.
 */

export type DataSourceMode = 'api' | 'dev-fixture';

export interface AppConfig {
  readonly appName: string;
  readonly environmentLabel: string;
  readonly dataSourceMode: DataSourceMode;
  readonly apiBaseUrl: string | null;
  readonly apiTimeoutMs: number;
  readonly iamConfigured: boolean;
  readonly idpDisplayName: string;
  readonly defaultTimezone: string;
}

function resolveDataSourceMode(): DataSourceMode {
  const explicit = process.env.NEXT_PUBLIC_ZYPOOPS_DATA_SOURCE?.trim();
  if (explicit === 'dev-fixture') {
    return 'dev-fixture';
  }
  return 'api';
}

function resolveApiBaseUrl(): string | null {
  const raw = process.env.NEXT_PUBLIC_ZYPOOPS_API_BASE_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function getAppConfig(): AppConfig {
  const dataSourceMode = resolveDataSourceMode();
  const apiBaseUrl = resolveApiBaseUrl();
  const iamConfigured =
    process.env.NEXT_PUBLIC_ZYPOOPS_IAM_CONFIGURED === 'true';
  const idpDisplayName =
    process.env.NEXT_PUBLIC_ZYPOOPS_IDP_NAME?.trim() || 'Zyposoft SSO (OIDC)';

  return Object.freeze({
    appName: 'ZypoOps One',
    environmentLabel:
      dataSourceMode === 'dev-fixture'
        ? 'Isolated test fixture'
        : apiBaseUrl
          ? 'Operations API connected'
          : 'Operations API disconnected',
    dataSourceMode,
    apiBaseUrl,
    apiTimeoutMs: 12_000,
    iamConfigured,
    idpDisplayName,
    defaultTimezone: 'Asia/Kolkata',
  });
}
