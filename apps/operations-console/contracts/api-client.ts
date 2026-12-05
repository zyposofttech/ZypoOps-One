/**
 * Typed frontend-facing Operations API client contract and controlled HTTP transport.
 *
 * Governance boundary:
 * - services/ops-api currently exposes internal NestJS application-context services,
 *   not an approved production HTTP ingress.
 * - Do NOT invent live HTTP endpoints or enable restricted management ingress.
 * - When running in 'api' mode without an approved HTTP adapter, fail closed with
 *   OperationsError('TRANSPORT_DISCONNECTED' | 'ADAPTER_NOT_APPROVED') rather than
 *   silently falling back to synthetic fixtures.
 */

import type { AppConfig } from '../config/app-config';
import type {
  CreateCustomerAndSiteInput,
  CreateCustomerAndSiteResult,
  CustomerRecord,
  DeploymentStatusRecord,
  FleetAlertGroup,
  FleetOverviewSummary,
  GlobalSearchResult,
  InstallationRecord,
  OperationalActivityRecord,
  ProductSummary,
  SiteRecord,
} from './domain';
import { OperationsError, toOperationsError } from './errors';
import type { PageQuery, PaginatedResult } from './pagination';

export interface RequestOptions {
  readonly signal?: AbortSignal;
}

export interface OperationsApiClient {
  readonly mode: 'api' | 'dev-fixture';

  getFleetOverview(options?: RequestOptions): Promise<FleetOverviewSummary>;

  listCustomers(
    query?: PageQuery,
    options?: RequestOptions,
  ): Promise<PaginatedResult<CustomerRecord>>;

  getCustomerById(
    customerId: string,
    options?: RequestOptions,
  ): Promise<{ customer: CustomerRecord; sites: readonly SiteRecord[] }>;

  createCustomerWithInitialSite(
    input: CreateCustomerAndSiteInput,
    options?: RequestOptions,
  ): Promise<CreateCustomerAndSiteResult>;

  listSites(
    query?: PageQuery,
    options?: RequestOptions,
  ): Promise<PaginatedResult<SiteRecord>>;

  getSiteById(
    siteId: string,
    options?: RequestOptions,
  ): Promise<{
    site: SiteRecord;
    customer: CustomerRecord;
    installations: readonly InstallationRecord[];
  }>;

  listInstallations(
    query?: PageQuery,
    options?: RequestOptions,
  ): Promise<PaginatedResult<InstallationRecord>>;

  listProducts(options?: RequestOptions): Promise<readonly ProductSummary[]>;

  listDeployments(
    options?: RequestOptions,
  ): Promise<readonly DeploymentStatusRecord[]>;

  listAlerts(options?: RequestOptions): Promise<readonly FleetAlertGroup[]>;

  listActivity(
    options?: RequestOptions,
  ): Promise<readonly OperationalActivityRecord[]>;

  searchWorkspace(
    term: string,
    options?: RequestOptions,
  ): Promise<readonly GlobalSearchResult[]>;
}

/**
 * Capability classification distinguishing backend-supported operations,
 * required read-model projections, future HTTP adapters, and approval-gated items.
 */
export type CapabilityCategory =
  | 'EXISTING_BACKEND_SERVICE'
  | 'REQUIRED_READ_MODEL_PROJECTION'
  | 'REQUIRED_FUTURE_HTTP_ADAPTER'
  | 'OUTSTANDING_APPROVAL_REQUIRED';

export interface BackendCapabilityDescriptor {
  readonly operation: string;
  readonly category: CapabilityCategory;
  readonly backendReference: string;
  readonly dependency: string;
}

export const BACKEND_CAPABILITY_MATRIX: readonly BackendCapabilityDescriptor[] =
  [
    {
      operation: 'createCustomerWithInitialSite',
      category: 'EXISTING_BACKEND_SERVICE',
      backendReference: 'RegistryService.createSite (atomic tenant + legal entity + site)',
      dependency: 'Requires P3 HTTP provisioning adapter + OD05 operator IAM',
    },
    {
      operation: 'getSiteById / scoped inventory',
      category: 'EXISTING_BACKEND_SERVICE',
      backendReference: 'RegistryService.inventory (single-site cursor 1-100)',
      dependency: 'Requires P3 HTTP read adapter + OD05 tenant/site scoping',
    },
    {
      operation: 'getInstallationHealth / entitlement',
      category: 'EXISTING_BACKEND_SERVICE',
      backendReference: 'EvidenceService.status (components[], freshness, entitlement)',
      dependency: 'Requires P3 HTTP read adapter + redaction boundary',
    },
    {
      operation: 'listActivity (per-site audit trail)',
      category: 'EXISTING_BACKEND_SERVICE',
      backendReference: 'OnboardingService.history (hash-chained audit cursor 1-100)',
      dependency: 'Requires P3 HTTP read adapter + cross-site projection for fleet view',
    },
    {
      operation: 'getFleetOverview / listCustomers / listSites / listInstallations',
      category: 'REQUIRED_READ_MODEL_PROJECTION',
      backendReference: 'Cross-site fleet list & pagination (deferred to Sprint 4 scope)',
      dependency: 'Sprint 4 acceptance gate + RLS-safe fleet read-model endpoints',
    },
    {
      operation: 'listDeployments / listAlerts / searchWorkspace',
      category: 'REQUIRED_FUTURE_HTTP_ADAPTER',
      backendReference: 'JobService.deliveryStatus + EvidenceService.status aggregations',
      dependency: 'Sprint 4 HTTP presentation adapters with redaction',
    },
    {
      operation: 'Operator authentication & session management',
      category: 'OUTSTANDING_APPROVAL_REQUIRED',
      backendReference: 'SyntheticContext.authenticate is test-only (NODE_ENV=test)',
      dependency: 'OD05 / Q05 managed OIDC + WebAuthn IdP & break-glass approval',
    },
    {
      operation: 'Site ownership transfer / EXITED reactivation / LOCAL-01 config apply',
      category: 'OUTSTANDING_APPROVAL_REQUIRED',
      backendReference:
        'SIGNED_TRANSFER_CEREMONY_REQUIRED / LIFECYCLE_APPROVAL_REQUIRED / JOINT_LOCAL01_APPROVAL_REQUIRED',
      dependency: 'OD01–OD08, Q01–Q07 & Sprint 4 independent acceptance gate',
    },
  ];

/**
 * Controlled HTTP transport boundary.
 * Fails closed with structured OperationsError whenever an approved HTTP API
 * gateway is not configured or returns an error.
 */
export class HttpOperationsApiClient implements OperationsApiClient {
  readonly mode = 'api' as const;
  private readonly config: AppConfig;

  constructor(config: AppConfig) {
    this.config = config;
  }

  private disconnectedError(operation: string, dependency: string): OperationsError {
    return new OperationsError({
      code: this.config.apiBaseUrl ? 'ADAPTER_NOT_APPROVED' : 'TRANSPORT_DISCONNECTED',
      message: this.config.apiBaseUrl
        ? `The ${operation} HTTP adapter is not yet connected to an authorised Operations API.`
        : 'The Operations API service is currently disconnected. No authorised HTTP transport is configured for this environment.',
      retryable: true,
      dependency,
    });
  }

  protected async requestJson<T>(
    path: string,
    init: RequestInit & { signal?: AbortSignal } = {},
  ): Promise<T> {
    if (!this.config.apiBaseUrl) {
      throw this.disconnectedError(
        path,
        'Configure NEXT_PUBLIC_ZYPOOPS_API_BASE_URL after P2/P3 HTTP ingress approval (OD05/Q05).',
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.apiTimeoutMs);
    const onExternalAbort = () => controller.abort();
    init.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const response = await fetch(`${this.config.apiBaseUrl}${path}`, {
        ...init,
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
          ...init.headers,
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          code?: string;
          message?: string;
          correlationId?: string;
        } | null;

        throw new OperationsError({
          code:
            response.status === 401
              ? 'UNAUTHENTICATED'
              : response.status === 403
                ? 'FORBIDDEN'
                : response.status === 404
                  ? 'NOT_FOUND'
                  : 'SERVICE_UNAVAILABLE',
          message:
            body?.message ??
            `Operations API responded with HTTP ${response.status}.`,
          retryable: response.status >= 500 || response.status === 429,
          status: response.status,
          correlationId: body?.correlationId,
        });
      }

      return (await response.json()) as T;
    } catch (error) {
      if (controller.signal.aborted && !init.signal?.aborted) {
        throw new OperationsError({
          code: 'REQUEST_TIMEOUT',
          message: 'The Operations API request timed out.',
          retryable: true,
        });
      }
      throw toOperationsError(error);
    } finally {
      clearTimeout(timer);
      init.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  async getFleetOverview(): Promise<FleetOverviewSummary> {
    throw this.disconnectedError(
      'fleet overview',
      'Sprint 4 read-model projection & OD05 operator IAM',
    );
  }

  async listCustomers(): Promise<PaginatedResult<CustomerRecord>> {
    throw this.disconnectedError(
      'customer directory',
      'Sprint 4 fleet customer projection & OD05 operator IAM',
    );
  }

  async getCustomerById(): Promise<{
    customer: CustomerRecord;
    sites: readonly SiteRecord[];
  }> {
    throw this.disconnectedError(
      'customer detail',
      'P3 RegistryService.inventory HTTP adapter & OD05 operator IAM',
    );
  }

  async createCustomerWithInitialSite(): Promise<CreateCustomerAndSiteResult> {
    throw this.disconnectedError(
      'customer and initial site onboarding',
      'P3 RegistryService.createSite HTTP adapter & OD05 operator IAM',
    );
  }

  async listSites(): Promise<PaginatedResult<SiteRecord>> {
    throw this.disconnectedError(
      'site directory',
      'Sprint 4 fleet site projection & OD05 operator IAM',
    );
  }

  async getSiteById(): Promise<{
    site: SiteRecord;
    customer: CustomerRecord;
    installations: readonly InstallationRecord[];
  }> {
    throw this.disconnectedError(
      'site detail',
      'P3 RegistryService.inventory HTTP adapter & OD05 operator IAM',
    );
  }

  async listInstallations(): Promise<PaginatedResult<InstallationRecord>> {
    throw this.disconnectedError(
      'installation inventory',
      'Sprint 4 installation projection & EvidenceService.status adapter',
    );
  }

  async listProducts(): Promise<readonly ProductSummary[]> {
    throw this.disconnectedError(
      'product catalogue',
      'CatalogueService HTTP read adapter',
    );
  }

  async listDeployments(): Promise<readonly DeploymentStatusRecord[]> {
    throw this.disconnectedError(
      'deployment overview',
      'JobService.deliveryStatus fleet adapter',
    );
  }

  async listAlerts(): Promise<readonly FleetAlertGroup[]> {
    throw this.disconnectedError(
      'alert centre',
      'Sprint 4 fleet health & entitlement alert aggregation',
    );
  }

  async listActivity(): Promise<readonly OperationalActivityRecord[]> {
    throw this.disconnectedError(
      'operational activity',
      'OnboardingService.history HTTP adapter',
    );
  }

  async searchWorkspace(): Promise<readonly GlobalSearchResult[]> {
    throw this.disconnectedError(
      'workspace search',
      'Sprint 4 fleet search read-model adapter',
    );
  }
}
