/**
 * Application configuration for ZypoOps One Operations Console.
 *
 * Security boundary:
 * - Never embed credentials, signing keys, or synthetic identity tokens here.
 * - Production builds fail closed to 'api' mode unless explicitly opted into
 *   'dev-fixture' for isolated test/preview verification.
 */

export type DataSourceMode = 'api' | 'dev-fixture';

export interface AppConfig {
  readonly appName: string;
  readonly environmentLabel: string;
  readonly dataSourceMode: DataSourceMode;
  readonly apiBaseUrl: string | null;
  readonly apiTimeoutMs: number;
  readonly iamConfigured: boolean;
  readonly defaultTimezone: string;
}

function resolveDataSourceMode(): DataSourceMode {
  const explicit = process.env.NEXT_PUBLIC_ZYPOOPS_DATA_SOURCE?.trim();
  if (explicit === 'api' || explicit === 'dev-fixture') {
    return explicit;
  }
  return process.env.NODE_ENV === 'production' ? 'api' : 'dev-fixture';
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

  return Object.freeze({
    appName: 'ZypoOps One',
    environmentLabel:
      dataSourceMode === 'dev-fixture'
        ? 'Dev fixture mode'
        : apiBaseUrl
          ? 'API transport configured'
          : 'API disconnected',
    dataSourceMode,
    apiBaseUrl,
    apiTimeoutMs: 12_000,
    iamConfigured,
    defaultTimezone: 'Asia/Kolkata',
  });
}
