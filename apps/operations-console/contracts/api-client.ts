/**
 * Typed frontend-facing Operations API client contract and controlled HTTP transport.
 *
 * Governance boundary:
 * - services/ops-api currently exposes internal NestJS application-context services,
 *   not an approved production HTTP ingress.
 * - When NEXT_PUBLIC_ZYPOOPS_API_BASE_URL is unset, every operation fails closed
 *   with OperationsError('TRANSPORT_DISCONNECTED') rather than silently falling back
 *   to synthetic fixtures.
 * - Privileged dispatch, configuration apply, certificate issuance, and remote
 *   execution are explicitly excluded from this Batch 2 client.
 */

import type { AppConfig } from '../config/app-config';
import type {
  CreateAdditionalSiteInput,
  CreateCustomerAndSiteInput,
  CreateCustomerAndSiteResult,
  CustomerRecord,
  DeploymentStatusRecord,
  FleetAlertGroup,
  FleetOverviewSummary,
  GlobalSearchResult,
  InstallationRecord,
  OperationalActivityRecord,
  OperatorAccountRecord,
  OperatorAccountStatus,
  ProductSummary,
  ProvisionOperatorInput,
  RegisterInstallationInput,
  SiteRecord,
  UpdateCustomerInput,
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
  ): Promise<{
    customer: CustomerRecord;
    sites: readonly SiteRecord[];
    activity: readonly OperationalActivityRecord[];
  }>;

  createCustomerWithInitialSite(
    input: CreateCustomerAndSiteInput,
    options?: RequestOptions,
  ): Promise<CreateCustomerAndSiteResult>;

  updateCustomer(
    customerId: string,
    input: UpdateCustomerInput,
    options?: RequestOptions,
  ): Promise<CustomerRecord>;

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

  createSiteForCustomer(
    input: CreateAdditionalSiteInput,
    options?: RequestOptions,
  ): Promise<SiteRecord>;

  listInstallations(
    query?: PageQuery,
    options?: RequestOptions,
  ): Promise<PaginatedResult<InstallationRecord>>;

  getInstallationById(
    installationId: string,
    options?: RequestOptions,
  ): Promise<{
    installation: InstallationRecord;
    site: SiteRecord;
    customer: CustomerRecord;
    history: readonly OperationalActivityRecord[];
  }>;

  registerInstallation(
    input: RegisterInstallationInput,
    options?: RequestOptions,
  ): Promise<InstallationRecord>;

  listProducts(options?: RequestOptions): Promise<readonly ProductSummary[]>;

  listDeployments(
    options?: RequestOptions,
  ): Promise<readonly DeploymentStatusRecord[]>;

  listAlerts(options?: RequestOptions): Promise<readonly FleetAlertGroup[]>;

  listActivity(
    options?: RequestOptions,
  ): Promise<readonly OperationalActivityRecord[]>;

  listOperators(
    query?: PageQuery,
    options?: RequestOptions,
  ): Promise<PaginatedResult<OperatorAccountRecord>>;

  getOperatorById(
    operatorId: string,
    options?: RequestOptions,
  ): Promise<{
    operator: OperatorAccountRecord;
    activity: readonly OperationalActivityRecord[];
  }>;

  provisionOperator(
    input: ProvisionOperatorInput,
    options?: RequestOptions,
  ): Promise<OperatorAccountRecord>;

  updateOperatorStatus(
    operatorId: string,
    status: OperatorAccountStatus,
    options?: RequestOptions,
  ): Promise<OperatorAccountRecord>;

  revokeOperatorSessions(
    operatorId: string,
    options?: RequestOptions,
  ): Promise<OperatorAccountRecord>;

  searchWorkspace(
    term: string,
    options?: RequestOptions,
  ): Promise<readonly GlobalSearchResult[]>;
}

function buildQueryString(query?: PageQuery): string {
  if (!query) return '';
  const params = new URLSearchParams();
  if (query.page !== undefined) params.set('page', String(query.page));
  if (query.pageSize !== undefined) params.set('pageSize', String(query.pageSize));
  if (query.cursor) params.set('cursor', query.cursor);
  if (query.search) params.set('search', query.search);
  if (query.filter) params.set('filter', query.filter);
  if (query.sortBy) params.set('sortBy', query.sortBy);
  if (query.sortDirection) params.set('sortDirection', query.sortDirection);
  const str = params.toString();
  return str ? `?${str}` : '';
}

/**
 * Controlled HTTP transport boundary wired to canonical Batch 2 /api/v1/* endpoints.
 * Fails closed with OperationsError('TRANSPORT_DISCONNECTED') whenever
 * NEXT_PUBLIC_ZYPOOPS_API_BASE_URL is not configured.
 */
export class HttpOperationsApiClient implements OperationsApiClient {
  readonly mode = 'api' as const;
  private readonly config: AppConfig;

  constructor(config: AppConfig) {
    this.config = config;
  }

  protected async requestJson<T>(
    path: string,
    init: RequestInit & { signal?: AbortSignal } = {},
  ): Promise<T> {
    if (!this.config.apiBaseUrl) {
      throw new OperationsError({
        code: 'TRANSPORT_DISCONNECTED',
        message:
          'The Operations API service is currently disconnected. Configure an authorised HTTP gateway after OD05/Q05 and Sprint 4 integration approval.',
        retryable: true,
        dependency: 'NEXT_PUBLIC_ZYPOOPS_API_BASE_URL + OD05 / Sprint 4 HTTP adapter',
      });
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
          fieldErrors?: Record<string, string>;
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
          fieldErrors: body?.fieldErrors,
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

  getFleetOverview(options?: RequestOptions) {
    return this.requestJson<FleetOverviewSummary>('/api/v1/fleet/overview', {
      signal: options?.signal,
    });
  }

  listCustomers(query?: PageQuery, options?: RequestOptions) {
    return this.requestJson<PaginatedResult<CustomerRecord>>(
      `/api/v1/customers${buildQueryString(query)}`,
      { signal: options?.signal },
    );
  }

  getCustomerById(customerId: string, options?: RequestOptions) {
    return this.requestJson<{
      customer: CustomerRecord;
      sites: readonly SiteRecord[];
      activity: readonly OperationalActivityRecord[];
    }>(`/api/v1/customers/${encodeURIComponent(customerId)}`, {
      signal: options?.signal,
    });
  }

  createCustomerWithInitialSite(
    input: CreateCustomerAndSiteInput,
    options?: RequestOptions,
  ) {
    return this.requestJson<CreateCustomerAndSiteResult>(
      '/api/v1/provisioning/customers-with-site',
      {
        method: 'POST',
        body: JSON.stringify(input),
        signal: options?.signal,
      },
    );
  }

  updateCustomer(
    customerId: string,
    input: UpdateCustomerInput,
    options?: RequestOptions,
  ) {
    return this.requestJson<CustomerRecord>(
      `/api/v1/customers/${encodeURIComponent(customerId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
        signal: options?.signal,
      },
    );
  }

  listSites(query?: PageQuery, options?: RequestOptions) {
    return this.requestJson<PaginatedResult<SiteRecord>>(
      `/api/v1/sites${buildQueryString(query)}`,
      { signal: options?.signal },
    );
  }

  getSiteById(siteId: string, options?: RequestOptions) {
    return this.requestJson<{
      site: SiteRecord;
      customer: CustomerRecord;
      installations: readonly InstallationRecord[];
    }>(`/api/v1/sites/${encodeURIComponent(siteId)}`, {
      signal: options?.signal,
    });
  }

  createSiteForCustomer(
    input: CreateAdditionalSiteInput,
    options?: RequestOptions,
  ) {
    return this.requestJson<SiteRecord>('/api/v1/sites', {
      method: 'POST',
      body: JSON.stringify(input),
      signal: options?.signal,
    });
  }

  listInstallations(query?: PageQuery, options?: RequestOptions) {
    return this.requestJson<PaginatedResult<InstallationRecord>>(
      `/api/v1/installations${buildQueryString(query)}`,
      { signal: options?.signal },
    );
  }

  getInstallationById(installationId: string, options?: RequestOptions) {
    return this.requestJson<{
      installation: InstallationRecord;
      site: SiteRecord;
      customer: CustomerRecord;
      history: readonly OperationalActivityRecord[];
    }>(`/api/v1/installations/${encodeURIComponent(installationId)}`, {
      signal: options?.signal,
    });
  }

  registerInstallation(
    input: RegisterInstallationInput,
    options?: RequestOptions,
  ) {
    return this.requestJson<InstallationRecord>('/api/v1/installations', {
      method: 'POST',
      body: JSON.stringify(input),
      signal: options?.signal,
    });
  }

  listProducts(options?: RequestOptions) {
    return this.requestJson<readonly ProductSummary[]>('/api/v1/products', {
      signal: options?.signal,
    });
  }

  listDeployments(options?: RequestOptions) {
    return this.requestJson<readonly DeploymentStatusRecord[]>(
      '/api/v1/deployments',
      { signal: options?.signal },
    );
  }

  listAlerts(options?: RequestOptions) {
    return this.requestJson<readonly FleetAlertGroup[]>('/api/v1/alerts', {
      signal: options?.signal,
    });
  }

  listActivity(options?: RequestOptions) {
    return this.requestJson<readonly OperationalActivityRecord[]>(
      '/api/v1/activity',
      { signal: options?.signal },
    );
  }

  listOperators(query?: PageQuery, options?: RequestOptions) {
    return this.requestJson<PaginatedResult<OperatorAccountRecord>>(
      `/api/v1/operators${buildQueryString(query)}`,
      { signal: options?.signal },
    );
  }

  getOperatorById(operatorId: string, options?: RequestOptions) {
    return this.requestJson<{
      operator: OperatorAccountRecord;
      activity: readonly OperationalActivityRecord[];
    }>(`/api/v1/operators/${encodeURIComponent(operatorId)}`, {
      signal: options?.signal,
    });
  }

  provisionOperator(input: ProvisionOperatorInput, options?: RequestOptions) {
    return this.requestJson<OperatorAccountRecord>('/api/v1/operators', {
      method: 'POST',
      body: JSON.stringify(input),
      signal: options?.signal,
    });
  }

  updateOperatorStatus(
    operatorId: string,
    status: OperatorAccountStatus,
    options?: RequestOptions,
  ) {
    return this.requestJson<OperatorAccountRecord>(
      `/api/v1/operators/${encodeURIComponent(operatorId)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
        signal: options?.signal,
      },
    );
  }

  revokeOperatorSessions(operatorId: string, options?: RequestOptions) {
    return this.requestJson<OperatorAccountRecord>(
      `/api/v1/operators/${encodeURIComponent(operatorId)}/revoke-sessions`,
      {
        method: 'POST',
        signal: options?.signal,
      },
    );
  }

  searchWorkspace(term: string, options?: RequestOptions) {
    return this.requestJson<readonly GlobalSearchResult[]>(
      `/api/v1/search?q=${encodeURIComponent(term)}`,
      { signal: options?.signal },
    );
  }
}
