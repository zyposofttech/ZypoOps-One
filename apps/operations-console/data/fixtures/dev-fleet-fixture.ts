/**
 * Explicit development and Playwright test fixture adapter for ZypoOps One.
 *
 * Rules:
 * - Never used as production business logic.
 * - Never silently substituted when 'api' mode is disconnected.
 * - Does NOT persist customer or site business records to localStorage;
 *   mutations during dev/test sessions live strictly in memory.
 * - Explicitly distinguishes FRESH vs STALE health evidence.
 */

import type {
  CanonicalHealthState,
  ComponentHealthSummary,
  CreateCustomerAndSiteInput,
  CreateCustomerAndSiteResult,
  CustomerRecord,
  DeploymentStatusRecord,
  FleetAlertGroup,
  FleetOverviewSummary,
  GlobalSearchResult,
  InstallationRecord,
  OperatingRegion,
  OperationalActivityRecord,
  OperationsApiClient,
  PageQuery,
  PaginatedResult,
  ProductSummary,
  RequestOptions,
  SiteRecord,
} from '../../contracts';
import { OperationsError } from '../../contracts';

export const FIXTURE_SNAPSHOT_DATE = '5 Dec 2026';
export const FIXTURE_SNAPSHOT_TIME_IST = '16:30 IST';
export const FIXTURE_REGIONS: readonly OperatingRegion[] = [
  'South',
  'West',
  'North',
  'East',
];

const LOCATIONS: readonly (readonly [string, string, string])[] = [
  ['Bengaluru', 'Mysuru', 'Chennai'],
  ['Pune', 'Mumbai', 'Nashik'],
  ['Jaipur', 'Delhi', 'Lucknow'],
  ['Kolkata', 'Bhubaneswar', 'Patna'],
];

const CUSTOMER_NAMES = [
  'Aster Vale Diagnostics',
  'Cobalt Medical Group',
  'Meridian Imaging',
  'Fernwood Health',
  'Indigo Ridge Hospitals',
  'Westmere Diagnostics',
  'Northgate Imaging',
  'Birchline Medical',
  'Amberfield Health',
  'Stoneleaf Diagnostics',
  'Silverfern Imaging',
  'Eastvale Medical',
  'Cedar Arch Clinics',
  'Lakeview Imaging Group',
  'Highland Vale Health',
  'Riverstone Diagnostics',
  'Juniper Cross Health',
  'Orchid Lane Medical',
  'Maple Crest Imaging',
  'Elmbridge Clinics',
  'Saffron Hill Health',
  'Willow Arc Diagnostics',
  'Copperfield Medical',
  'Bluehaven Imaging',
] as const;

const key = (prefix: string, value: number) =>
  prefix + '-' + String(value).padStart(4, '0');

export function formatFixtureExpiryDate(days: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(Date.UTC(2026, 11, 5 + days));
}

function expiryIso(days: number): string {
  return new Date(Date.UTC(2026, 11, 5 + days, 0, 0, 0)).toISOString();
}

function buildComponents(
  state: CanonicalHealthState,
  freshness: 'FRESH' | 'STALE' | 'UNKNOWN',
): readonly ComponentHealthSummary[] {
  const capturedAt =
    freshness === 'FRESH'
      ? '2026-12-05T10:58:00.000Z'
      : '2026-12-05T09:12:00.000Z';
  const productState: CanonicalHealthState =
    state === 'DOWN'
      ? 'DOWN'
      : state === 'DEGRADED'
        ? 'DEGRADED'
        : state === 'STALE'
          ? 'STALE'
          : 'HEALTHY';

  return [
    {
      name: 'site-agent',
      required: true,
      current: state === 'DOWN' ? 'DOWN' : state === 'STALE' ? 'STALE' : 'HEALTHY',
      lastKnown: state === 'DOWN' ? 'DOWN' : 'HEALTHY',
      capturedAt,
      lastVerifiedAt: capturedAt,
      freshness,
      diagnostics: state === 'DOWN' ? ['LOCAL_OFFLINE'] : ['HEALTH_OK'],
    },
    {
      name: 'local-helper',
      required: true,
      current: state === 'STALE' ? 'STALE' : 'HEALTHY',
      lastKnown: 'HEALTHY',
      capturedAt,
      lastVerifiedAt: capturedAt,
      freshness,
      diagnostics: ['HEALTH_OK'],
    },
    {
      name: 'product',
      required: true,
      current: productState,
      lastKnown: state === 'DEGRADED' ? 'DEGRADED' : 'HEALTHY',
      capturedAt,
      lastVerifiedAt: capturedAt,
      freshness,
      diagnostics: state === 'DEGRADED' ? ['STORAGE_LOW'] : ['HEALTH_OK'],
    },
    {
      name: 'site-gateway',
      required: false,
      current: 'UNKNOWN',
      lastKnown: null,
      capturedAt: null,
      lastVerifiedAt: null,
      freshness: 'UNKNOWN',
      diagnostics: [],
    },
  ];
}

function buildSeedData() {
  const baseCustomers: CustomerRecord[] = CUSTOMER_NAMES.map((name, i) => {
    const lifecycle =
      i < 20
        ? 'Active'
        : i < 22
          ? 'Onboarding'
          : i === 22
            ? 'Suspended'
            : 'Exited';
    const canonicalLifecycle =
      i < 20
        ? 'ACTIVE'
        : i < 23
          ? 'SUSPENDED_FOR_ONBOARDING'
          : 'EXITED';
    const slug = name.split(' ')[0].toLowerCase();
    return {
      id: key('CUS', 1001 + i),
      legalName: name,
      canonicalLifecycle,
      lifecycle,
      region: FIXTURE_REGIONS[i % 4],
      supportTier: i % 3 === 0 ? 'Enterprise' : 'Standard',
      contactRef: `operations@${slug}.example`,
      contractRef: `CTR-2026-${String(1001 + i)}`,
      approverRef: `approver-${slug}-01`,
      deploymentConstraint: 'STANDARD-ONPREM',
      siteCount: i < 8 ? 3 : i < 20 ? 2 : 0,
    };
  });

  const baseSites: SiteRecord[] = baseCustomers.slice(0, 20).flatMap((c, i) =>
    Array.from({ length: i < 8 ? 3 : 2 }, (_, j) => {
      const siteId = key('SIT', 2001 + i * 3 + j);
      const city = LOCATIONS[i % 4][j];
      const prefix = c.legalName.split(' ')[0];
      return {
        id: siteId,
        siteCode: `${prefix.slice(0, 3).toUpperCase()}-${city.slice(0, 3).toUpperCase()}-0${j + 1}`,
        name: `${prefix} ${['Central', 'East Wing', 'Park Campus'][j]}`,
        customerId: c.id,
        customerName: c.legalName,
        city,
        region: c.region,
        status: 'ACTIVE' as const,
        timezone: 'Asia/Kolkata',
        deploymentProfile: 'SINGLE_SITE_LAN' as const,
        dataLocation: 'CUSTOMER_SITE' as const,
        connectivityProfile: j === 2 ? 'INTERMITTENT' : 'LAN',
        maintenanceWindow: 'SUN-0200-0400-IST',
        installationCount: 0,
        onlineCount: 0,
        aggregateHealth: 'HEALTHY' as CanonicalHealthState,
        healthFreshness: 'FRESH' as const,
      };
    }),
  );

  const baseInstallations: InstallationRecord[] = baseSites.flatMap((site, i) =>
    Array.from({ length: i < 32 ? 3 : 2 }, (_, j) => {
      const n = i * 3 + j;
      const isOffline = n % 31 === 4;
      const isDegraded = !isOffline && n % 19 === 6;
      const currentHealth: CanonicalHealthState = isOffline
        ? 'DOWN'
        : isDegraded
          ? 'DEGRADED'
          : 'HEALTHY';
      const freshness = isOffline ? 'STALE' : 'FRESH';
      const daysRemaining =
        n === 1 ? 6 : n === 14 ? 12 : n === 26 ? 21 : 45 + ((n * 7) % 290);
      const productName = j === 1 ? 'ZypoDiagnostic One' : 'ZypoSono One';
      const productKey = j === 1 ? 'zypodiagnostic-one' : 'zyposono-one';
      return {
        id: key('INS', 3001 + n),
        siteId: site.id,
        siteName: site.name,
        customerId: site.customerId,
        installationEpoch: 1,
        registrationStatus: 'REGISTERED' as const,
        productKey,
        productName,
        version: j === 1 ? '2.1.0' : i % 5 === 0 ? '1.7.3' : '1.8.2',
        agentStatus: 'ENROLLED' as const,
        currentHealth,
        lastKnownHealth: isDegraded ? 'DEGRADED' : 'HEALTHY',
        freshness,
        lastVerifiedAt:
          freshness === 'FRESH'
            ? '2026-12-05T10:58:00.000Z'
            : '2026-12-05T09:12:00.000Z',
        connectivity: isOffline ? 'OFFLINE' : 'ONLINE',
        components: buildComponents(currentHealth, freshness),
        entitlement: {
          productKey,
          state: 'ASSIGNED',
          policyEpoch: 4,
          expiresAt: expiryIso(daysRemaining),
          daysRemaining,
          postGraceMode: 'WARN_ONLY',
        },
      };
    }),
  );

  // Compute site aggregates from installations
  const enrichedSites: SiteRecord[] = baseSites.map((site) => {
    const units = baseInstallations.filter((u) => u.siteId === site.id);
    const onlineCount = units.filter((u) => u.connectivity !== 'OFFLINE').length;
    const aggregateHealth: CanonicalHealthState = units.some(
      (u) => u.currentHealth === 'DOWN',
    )
      ? 'DOWN'
      : units.some((u) => u.currentHealth === 'DEGRADED')
        ? 'DEGRADED'
        : units.some((u) => u.currentHealth === 'STALE')
          ? 'STALE'
          : 'HEALTHY';
    return {
      ...site,
      installationCount: units.length,
      onlineCount,
      aggregateHealth,
      healthFreshness: units.some((u) => u.freshness === 'STALE')
        ? 'STALE'
        : 'FRESH',
    };
  });

  return {
    customers: baseCustomers,
    sites: enrichedSites,
    installations: baseInstallations,
  };
}

export const SEED_FIXTURE = buildSeedData();

function computeAlerts(
  installations: readonly InstallationRecord[],
): readonly FleetAlertGroup[] {
  const offlineCount = installations.filter(
    (i) => i.connectivity === 'OFFLINE',
  ).length;
  const expiringCount = installations.filter(
    (i) => i.entitlement.daysRemaining <= 30,
  ).length;
  const degradedCount = installations.filter(
    (i) => i.currentHealth === 'DEGRADED',
  ).length;

  return [
    {
      id: 'connectivity',
      title: 'Installations offline',
      count: offlineCount,
      detail: 'No recent verified heartbeat (stale evidence)',
      severity: 'Critical',
      filterKey: 'Offline',
    },
    {
      id: 'licences',
      title: 'Licences expiring soon',
      count: expiringCount,
      detail: 'Due within 30 days',
      severity: 'Warning',
      filterKey: 'Expiring',
    },
    {
      id: 'health',
      title: 'Degraded installations',
      count: degradedCount,
      detail: 'Health review required',
      severity: 'Advisory',
      filterKey: 'Degraded',
    },
  ];
}

function buildDeployments(
  installations: readonly InstallationRecord[],
): readonly DeploymentStatusRecord[] {
  const indices = [8, 21, 42, 61, 80, 93];
  const times = ['16:12', '15:48', '14:35', '13:08', '11:24', '09:57'];
  const outcomes: DeploymentStatusRecord['outcome'][] = [
    'Completed',
    'Completed',
    'In progress',
    'Completed',
    'Scheduled',
    'Completed',
  ];
  const deliveries: DeploymentStatusRecord['delivery'][] = [
    'TERMINAL_RECEIPT',
    'TERMINAL_RECEIPT',
    'AWAITING_RECEIPT',
    'TERMINAL_RECEIPT',
    'QUEUED',
    'TERMINAL_RECEIPT',
  ];
  return indices.map((idx, i) => {
    const unit = installations[idx];
    return {
      id: `JOB-${String(5001 + i)}`,
      installationId: unit.id,
      siteId: unit.siteId,
      siteName: unit.siteName,
      productName: unit.productName,
      version: unit.version,
      state:
        outcomes[i] === 'Completed'
          ? 'SUCCEEDED'
          : outcomes[i] === 'In progress'
            ? 'ACCEPTED'
            : 'QUEUED',
      delivery: deliveries[i],
      outcome: outcomes[i],
      attempts: outcomes[i] === 'Scheduled' ? 0 : 1,
      recordedAt: `2026-12-05T${times[i]}:00+05:30`,
      timeIst: times[i],
    };
  });
}

function buildActivity(
  installations: readonly InstallationRecord[],
  deployments: readonly DeploymentStatusRecord[],
): readonly OperationalActivityRecord[] {
  const firstOffline = installations.find((i) => i.connectivity === 'OFFLINE');
  const items: OperationalActivityRecord[] = [];
  if (firstOffline) {
    items.push({
      id: 'EVT-9001',
      eventCode: 'HEARTBEAT_OVERDUE',
      title: 'Heartbeat overdue',
      siteId: firstOffline.siteId,
      siteName: firstOffline.siteName,
      detail: `${firstOffline.id} stopped reporting (health evidence stale).`,
      status: 'Offline',
      occurredAt: '2026-12-05T16:18:00+05:30',
      timeIst: '16:18',
    });
  }
  deployments.forEach((d, idx) => {
    items.push({
      id: `EVT-${9002 + idx}`,
      eventCode:
        d.outcome === 'Completed'
          ? 'DEPLOYMENT_VERIFIED'
          : d.outcome === 'In progress'
            ? 'DEPLOYMENT_DISPATCHED'
            : 'DEPLOYMENT_SCHEDULED',
      title: `Deployment ${d.outcome.toLowerCase()}`,
      siteId: d.siteId,
      siteName: d.siteName,
      detail: `${d.productName} · v${d.version}`,
      status: d.outcome,
      occurredAt: d.recordedAt,
      timeIst: d.timeIst,
    });
  });
  return items;
}

function paginate<T>(
  items: readonly T[],
  query: PageQuery = {},
): PaginatedResult<T> {
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 10));
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(Math.max(0, query.page ?? 0), pageCount - 1);
  const slice = items.slice(page * pageSize, (page + 1) * pageSize);
  return {
    items: slice,
    total: items.length,
    page,
    pageSize,
    pageCount,
    nextCursor: page + 1 < pageCount ? String(page + 1) : null,
    source: 'dev-fixture',
  };
}

function checkAborted(options?: RequestOptions): void {
  if (options?.signal?.aborted) {
    throw new OperationsError({
      code: 'REQUEST_ABORTED',
      message: 'The request was cancelled.',
      retryable: true,
    });
  }
}

export class DevFixtureOperationsApiClient implements OperationsApiClient {
  readonly mode = 'dev-fixture' as const;
  private customers: CustomerRecord[];
  private sites: SiteRecord[];
  private installations: InstallationRecord[];

  constructor() {
    const seed = buildSeedData();
    this.customers = [...seed.customers];
    this.sites = [...seed.sites];
    this.installations = [...seed.installations];
  }

  async getFleetOverview(
    options?: RequestOptions,
  ): Promise<FleetOverviewSummary> {
    checkAborted(options);
    const healthyCount = this.installations.filter(
      (i) => i.currentHealth === 'HEALTHY' && i.freshness === 'FRESH',
    ).length;
    const degradedCount = this.installations.filter(
      (i) => i.currentHealth === 'DEGRADED',
    ).length;
    const offlineCount = this.installations.filter(
      (i) => i.connectivity === 'OFFLINE',
    ).length;
    const staleCount = this.installations.filter(
      (i) => i.freshness === 'STALE',
    ).length;
    const onlineCount = this.installations.length - offlineCount;
    const deployments = buildDeployments(this.installations);
    const expiring = this.installations
      .filter((i) => i.entitlement.daysRemaining <= 30)
      .sort((a, b) => a.entitlement.daysRemaining - b.entitlement.daysRemaining);

    return {
      snapshotDate: FIXTURE_SNAPSHOT_DATE,
      snapshotTimestampIst: FIXTURE_SNAPSHOT_TIME_IST,
      totalCustomers: this.customers.length,
      activeCustomers: this.customers.filter((c) => c.lifecycle === 'Active')
        .length,
      totalSites: this.sites.length,
      regionCount: FIXTURE_REGIONS.length,
      totalInstallations: this.installations.length,
      deployedProductCount: 2,
      healthyInstallations: healthyCount,
      degradedInstallations: degradedCount,
      offlineInstallations: offlineCount,
      staleInstallations: staleCount,
      healthPercentage: (
        (100 * healthyCount) /
        Math.max(1, this.installations.length)
      ).toFixed(1),
      connectivity24h: {
        period: '24h',
        points: [
          118, 119, 119, 121, 120, 121, 120, 119, 118, 118, 116, 119, 120, 119,
          122, 122, 123, 121, 122, 121, 120, 122, 122, 121, 122, 124, 124, 123,
          124, 123, 121, 118, 117, 120, 121, 123, 122, 123, 125, 124, 125, 124,
          123, 124, 123, 124, 123, onlineCount,
        ],
        labels: ['16:30', '20:30', '00:30', '04:30', '08:30', '12:30', '16:30'],
        onlineCount,
        offlineCount,
        staleCount,
      },
      connectivity7d: {
        period: '7d',
        points: [
          113, 114, 117, 115, 118, 119, 118, 116, 119, 122, 119, 120, 121, 122,
          120, 121, 119, 117, 119, 122, 123, 122, 124, 121, 120, 119, 122, 124,
          123, 124, 125, 123, onlineCount,
        ],
        labels: [
          '29 Nov',
          '30 Nov',
          '1 Dec',
          '2 Dec',
          '3 Dec',
          '4 Dec',
          '5 Dec',
        ],
        onlineCount,
        offlineCount,
        staleCount,
      },
      alerts: computeAlerts(this.installations),
      recentDeployments: deployments,
      expiringEntitlements: expiring,
      recentActivity: buildActivity(this.installations, deployments),
    };
  }

  async listCustomers(
    query: PageQuery = {},
    options?: RequestOptions,
  ): Promise<PaginatedResult<CustomerRecord>> {
    checkAborted(options);
    const term = (query.search ?? '').trim().toLowerCase();
    const filter = query.filter ?? '';
    const sortBy = query.sortBy ?? 'id';
    const dir = query.sortDirection ?? 'asc';

    const filtered = this.customers
      .filter((c) => {
        if (filter && c.lifecycle !== filter) return false;
        if (!term) return true;
        return `${c.legalName} ${c.id} ${c.region} ${c.supportTier} ${c.contractRef}`
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => {
        const cmp =
          sortBy === 'name'
            ? a.legalName.localeCompare(b.legalName)
            : a.id.localeCompare(b.id);
        return dir === 'desc' ? -cmp : cmp;
      });

    return paginate(filtered, query);
  }

  async getCustomerById(
    customerId: string,
    options?: RequestOptions,
  ): Promise<{ customer: CustomerRecord; sites: readonly SiteRecord[] }> {
    checkAborted(options);
    const customer = this.customers.find((c) => c.id === customerId);
    if (!customer) {
      throw new OperationsError({
        code: 'NOT_FOUND',
        message: 'Customer record was not found in the active workspace.',
        retryable: false,
        status: 404,
      });
    }
    const sites = this.sites.filter((s) => s.customerId === customer.id);
    return { customer, sites };
  }

  async createCustomerWithInitialSite(
    input: CreateCustomerAndSiteInput,
    options?: RequestOptions,
  ): Promise<CreateCustomerAndSiteResult> {
    checkAborted(options);
    const duplicate = this.customers.some(
      (c) =>
        c.legalName.toLowerCase() === input.customer.legalName.toLowerCase(),
    );
    if (duplicate) {
      throw new OperationsError({
        code: 'INVALID_LEGAL_NAME',
        message: 'An organisation with this name already exists.',
        retryable: false,
        fieldErrors: {
          legalName: 'An organisation with this name already exists.',
        },
      });
    }

    const nextCustomerNum =
      Math.max(...this.customers.map((c) => Number(c.id.slice(4)))) + 1;
    const nextSiteNum =
      Math.max(...this.sites.map((s) => Number(s.id.slice(4)))) + 1;

    const customerId = key('CUS', nextCustomerNum);
    const siteId = key('SIT', nextSiteNum);

    const customer: CustomerRecord = {
      id: customerId,
      legalName: input.customer.legalName,
      canonicalLifecycle: 'SUSPENDED_FOR_ONBOARDING',
      lifecycle: 'Onboarding',
      region: input.customer.region,
      supportTier: input.customer.supportTier,
      contactRef: input.customer.contactRef,
      contractRef: input.customer.contractRef,
      approverRef: input.customer.approverRef,
      deploymentConstraint: input.customer.deploymentConstraint,
      siteCount: 1,
    };

    const site: SiteRecord = {
      id: siteId,
      siteCode: input.initialSite.siteCode,
      name: input.initialSite.siteName,
      customerId,
      customerName: customer.legalName,
      city: input.initialSite.city,
      region: customer.region,
      status: 'ACTIVE',
      timezone: input.initialSite.timezone,
      deploymentProfile: input.initialSite.deploymentProfile,
      dataLocation: 'CUSTOMER_SITE',
      connectivityProfile: input.initialSite.connectivityProfile,
      maintenanceWindow: input.initialSite.maintenanceWindow,
      installationCount: 0,
      onlineCount: 0,
      aggregateHealth: 'UNKNOWN',
      healthFreshness: 'UNKNOWN',
    };

    this.customers = [...this.customers, customer];
    this.sites = [...this.sites, site];

    return { customer, site, mode: 'dev-fixture' };
  }

  async listSites(
    query: PageQuery = {},
    options?: RequestOptions,
  ): Promise<PaginatedResult<SiteRecord>> {
    checkAborted(options);
    const term = (query.search ?? '').trim().toLowerCase();
    const filter = query.filter ?? '';
    const sortBy = query.sortBy ?? 'id';
    const dir = query.sortDirection ?? 'asc';

    const healthLabel = (h: CanonicalHealthState) =>
      h === 'DOWN'
        ? 'Offline'
        : h === 'DEGRADED'
          ? 'Degraded'
          : h === 'STALE'
            ? 'Stale'
            : h === 'UNKNOWN'
              ? 'Unknown'
              : 'Healthy';

    const filtered = this.sites
      .filter((s) => {
        if (filter && healthLabel(s.aggregateHealth) !== filter) return false;
        if (!term) return true;
        return `${s.name} ${s.id} ${s.siteCode} ${s.customerName} ${s.city} ${s.region}`
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => {
        const cmp =
          sortBy === 'name'
            ? a.name.localeCompare(b.name)
            : a.id.localeCompare(b.id);
        return dir === 'desc' ? -cmp : cmp;
      });

    return paginate(filtered, query);
  }

  async getSiteById(
    siteId: string,
    options?: RequestOptions,
  ): Promise<{
    site: SiteRecord;
    customer: CustomerRecord;
    installations: readonly InstallationRecord[];
  }> {
    checkAborted(options);
    const site = this.sites.find((s) => s.id === siteId);
    if (!site) {
      throw new OperationsError({
        code: 'NOT_FOUND',
        message: 'Site record was not found in the active workspace.',
        retryable: false,
        status: 404,
      });
    }
    const customer = this.customers.find((c) => c.id === site.customerId)!;
    const installations = this.installations.filter((i) => i.siteId === site.id);
    return { site, customer, installations };
  }

  async listInstallations(
    query: PageQuery = {},
    options?: RequestOptions,
  ): Promise<PaginatedResult<InstallationRecord>> {
    checkAborted(options);
    const term = (query.search ?? '').trim().toLowerCase();
    const filter = query.filter ?? '';
    const sortBy = query.sortBy ?? 'id';
    const dir = query.sortDirection ?? 'asc';

    const matchesFilter = (i: InstallationRecord): boolean => {
      if (!filter) return true;
      if (filter === 'Healthy') return i.currentHealth === 'HEALTHY';
      if (filter === 'Degraded') return i.currentHealth === 'DEGRADED';
      if (filter === 'Offline') return i.connectivity === 'OFFLINE';
      if (filter === 'Stale') return i.freshness === 'STALE';
      if (filter === 'Expiring') return i.entitlement.daysRemaining <= 30;
      return true;
    };

    const filtered = this.installations
      .filter((i) => {
        if (!matchesFilter(i)) return false;
        if (!term) return true;
        return `${i.productName} ${i.id} ${i.siteName} ${i.version}`
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => {
        const cmp =
          sortBy === 'name'
            ? a.productName.localeCompare(b.productName)
            : a.id.localeCompare(b.id);
        return dir === 'desc' ? -cmp : cmp;
      });

    return paginate(filtered, query);
  }

  async listProducts(
    options?: RequestOptions,
  ): Promise<readonly ProductSummary[]> {
    checkAborted(options);
    return [
      {
        productKey: 'zyposono-one',
        displayName: 'ZypoSono One',
        latestVersion: '1.8.2',
        channel: 'pilot',
        activeInstallations: this.installations.filter(
          (i) => i.productKey === 'zyposono-one',
        ).length,
      },
      {
        productKey: 'zypodiagnostic-one',
        displayName: 'ZypoDiagnostic One',
        latestVersion: '2.1.0',
        channel: 'pilot',
        activeInstallations: this.installations.filter(
          (i) => i.productKey === 'zypodiagnostic-one',
        ).length,
      },
    ];
  }

  async listDeployments(
    options?: RequestOptions,
  ): Promise<readonly DeploymentStatusRecord[]> {
    checkAborted(options);
    return buildDeployments(this.installations);
  }

  async listAlerts(
    options?: RequestOptions,
  ): Promise<readonly FleetAlertGroup[]> {
    checkAborted(options);
    return computeAlerts(this.installations);
  }

  async listActivity(
    options?: RequestOptions,
  ): Promise<readonly OperationalActivityRecord[]> {
    checkAborted(options);
    return buildActivity(
      this.installations,
      buildDeployments(this.installations),
    );
  }

  async searchWorkspace(
    term: string,
    options?: RequestOptions,
  ): Promise<readonly GlobalSearchResult[]> {
    checkAborted(options);
    const all: GlobalSearchResult[] = [
      ...this.customers.map((c) => ({
        id: c.id,
        name: c.legalName,
        meta: c.id,
        kind: 'Customer' as const,
        href: `/customers/${c.id}`,
      })),
      ...this.sites.map((s) => ({
        id: s.id,
        name: s.name,
        meta: `${s.id} · ${s.city}`,
        kind: 'Site' as const,
        href: `/sites/${s.id}`,
      })),
      ...this.installations.map((i) => ({
        id: i.id,
        name: i.productName,
        meta: i.id,
        kind: 'Installation' as const,
        href: `/sites/${i.siteId}#${i.id}`,
      })),
    ];

    const normalized = term.trim().toLowerCase();
    if (!normalized) return all.slice(0, 4);
    return all
      .filter((r) =>
        `${r.name} ${r.meta} ${r.kind}`.toLowerCase().includes(normalized),
      )
      .slice(0, 12);
  }
}
