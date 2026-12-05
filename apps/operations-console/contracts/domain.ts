/**
 * Canonical frontend-facing domain data contracts for ZypoOps One (Batch 2).
 *
 * Boundaries:
 * - Preserves canonical backend identifiers, lifecycle states, and authority boundaries.
 * - Never exposes signed management wires (MC-01..MC-14, AUX-01), signing keys,
 *   bootstrap secrets, raw internal evidence, or clinical/PHI records.
 * - Explicitly distinguishes current health from stale/unknown/last-known health.
 */

import type { OperatorRoleCode } from '../auth/types';

/** Canonical tenant lifecycle states in services/ops-api/modules/registry.ts */
export type CanonicalCustomerLifecycle =
  | 'ACTIVE'
  | 'SUSPENDED_FOR_ONBOARDING'
  | 'EXITED';

/** Display-friendly operational status derived from canonical lifecycle */
export type CustomerLifecycleLabel =
  | 'Active'
  | 'Onboarding'
  | 'Suspended'
  | 'Exited';

export type SupportTier = 'Standard' | 'Enterprise';

export type OperatingRegion = 'South' | 'West' | 'North' | 'East';

export type DeploymentProfile = 'SINGLE_SITE_LAN';

export type ConnectivityProfile = 'LAN' | 'INTERMITTENT';

/** Canonical health states in services/ops-api/modules/evidence.ts */
export type CanonicalHealthState =
  | 'HEALTHY'
  | 'DEGRADED'
  | 'DOWN'
  | 'STALE'
  | 'UNKNOWN'
  | 'UNTRUSTED';

export type HealthFreshness = 'FRESH' | 'STALE' | 'UNKNOWN';

export type ManagedComponentName =
  | 'site-agent'
  | 'local-helper'
  | 'product'
  | 'site-gateway';

export interface ComponentHealthSummary {
  readonly name: ManagedComponentName;
  readonly required: boolean;
  readonly current: CanonicalHealthState;
  readonly lastKnown: CanonicalHealthState | null;
  readonly capturedAt: string | null;
  readonly lastVerifiedAt: string | null;
  readonly freshness: HealthFreshness;
  readonly diagnostics: readonly string[];
}

export type EntitlementState =
  | 'ASSIGNED'
  | 'EXPIRED'
  | 'NOT_EFFECTIVE'
  | 'UNKNOWN';

export interface EntitlementSummary {
  readonly productKey: string;
  readonly state: EntitlementState;
  readonly policyEpoch: number;
  readonly expiresAt: string | null;
  readonly daysRemaining: number | null;
  readonly postGraceMode: 'WARN_ONLY';
}

export interface CustomerRecord {
  readonly id: string;
  readonly legalName: string;
  readonly canonicalLifecycle: CanonicalCustomerLifecycle;
  readonly lifecycle: CustomerLifecycleLabel;
  readonly region: OperatingRegion;
  readonly supportTier: SupportTier;
  readonly contactRef: string;
  readonly contractRef: string;
  readonly approverRef: string;
  readonly deploymentConstraint: string;
  readonly siteCount: number;
}

export interface SiteRecord {
  readonly id: string;
  readonly siteCode: string;
  readonly name: string;
  readonly customerId: string;
  readonly customerName: string;
  readonly city: string;
  readonly region: OperatingRegion;
  readonly status: 'ACTIVE' | 'INACTIVE';
  readonly timezone: string;
  readonly deploymentProfile: DeploymentProfile;
  readonly dataLocation: 'CUSTOMER_SITE';
  readonly connectivityProfile: ConnectivityProfile;
  readonly maintenanceWindow: string;
  readonly installationCount: number;
  readonly onlineCount: number;
  readonly aggregateHealth: CanonicalHealthState;
  readonly healthFreshness: HealthFreshness;
}

export interface InstallationRecord {
  readonly id: string;
  readonly siteId: string;
  readonly siteName: string;
  readonly customerId: string;
  readonly installationEpoch: number;
  readonly registrationStatus: 'REGISTERED' | 'RETIRED';
  readonly hostBindingDigest?: string;
  readonly replacesId?: string | null;
  readonly productKey: string;
  readonly productName: string;
  readonly version: string | null;
  readonly agentStatus: 'ENROLLED' | 'REVOKED' | 'UNENROLLED';
  readonly currentHealth: CanonicalHealthState;
  readonly lastKnownHealth: CanonicalHealthState | null;
  readonly freshness: HealthFreshness;
  readonly lastVerifiedAt: string | null;
  readonly connectivity: 'ONLINE' | 'OFFLINE' | 'UNVERIFIED';
  readonly components: readonly ComponentHealthSummary[];
  readonly entitlement: EntitlementSummary;
}

export interface ProductSummary {
  readonly productKey: string;
  readonly displayName: string;
  readonly latestVersion: string;
  readonly channel: 'pilot' | 'stable';
  readonly activeInstallations: number;
}

/** Canonical delivery projections in services/ops-api/modules/jobs.ts */
export type JobDeliveryProjection =
  | 'QUEUED'
  | 'PENDING_PUBLICATION'
  | 'AWAITING_RECEIPT'
  | 'TERMINAL_RECEIPT'
  | 'NEVER_DISPATCHED'
  | 'RECONCILIATION_REQUIRED';

export type DeploymentOutcomeLabel =
  | 'Completed'
  | 'In progress'
  | 'Scheduled'
  | 'Reconciliation required'
  | 'Rejected';

export interface DeploymentStatusRecord {
  readonly id: string;
  readonly installationId: string;
  readonly siteId: string;
  readonly siteName: string;
  readonly productName: string;
  readonly version: string;
  readonly state: string;
  readonly delivery: JobDeliveryProjection;
  readonly outcome: DeploymentOutcomeLabel;
  readonly attempts: number;
  readonly recordedAt: string;
  readonly timeIst: string;
}

export type AlertSeverity = 'Critical' | 'Warning' | 'Advisory';

export interface FleetAlertGroup {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly count: number;
  readonly severity: AlertSeverity;
  readonly filterKey: 'Offline' | 'Expiring' | 'Degraded' | 'Stale';
}

export interface OperationalActivityRecord {
  readonly id: string;
  readonly eventCode: string;
  readonly title: string;
  readonly detail: string;
  readonly siteId: string;
  readonly siteName: string;
  readonly status: string;
  readonly occurredAt: string;
  readonly timeIst: string;
}

export interface ConnectivitySeries {
  readonly period: '24h' | '7d';
  readonly points: readonly number[];
  readonly labels: readonly string[];
  readonly onlineCount: number;
  readonly offlineCount: number;
  readonly staleCount: number;
}

export interface FleetOverviewSummary {
  readonly snapshotDate: string;
  readonly snapshotTimestampIst: string;
  readonly totalCustomers: number;
  readonly activeCustomers: number;
  readonly totalSites: number;
  readonly regionCount: number;
  readonly totalInstallations: number;
  readonly deployedProductCount: number;
  readonly healthyInstallations: number;
  readonly degradedInstallations: number;
  readonly offlineInstallations: number;
  readonly staleInstallations: number;
  readonly unknownInstallations: number;
  readonly healthPercentage: string;
  readonly connectivity24h: ConnectivitySeries;
  readonly connectivity7d: ConnectivitySeries;
  readonly alerts: readonly FleetAlertGroup[];
  readonly recentDeployments: readonly DeploymentStatusRecord[];
  readonly expiringEntitlements: readonly InstallationRecord[];
  readonly recentActivity: readonly OperationalActivityRecord[];
}

/**
 * Atomic customer + initial site onboarding input aligned with
 * RegistryService.createSite(principal, site, customer).
 */
export interface CreateCustomerAndSiteInput {
  readonly customer: {
    readonly legalName: string;
    readonly contactRef: string;
    readonly contractRef: string;
    readonly supportTier: SupportTier;
    readonly approverRef: string;
    readonly deploymentConstraint: string;
    readonly region: OperatingRegion;
  };
  readonly initialSite: {
    readonly siteCode: string;
    readonly siteName: string;
    readonly city: string;
    readonly timezone: string;
    readonly deploymentProfile: DeploymentProfile;
    readonly connectivityProfile: ConnectivityProfile;
    readonly maintenanceWindow: string;
  };
}

export interface CreateCustomerAndSiteResult {
  readonly customer: CustomerRecord;
  readonly site: SiteRecord;
  readonly mode: 'api' | 'dev-fixture';
}

export interface UpdateCustomerInput {
  readonly status: CanonicalCustomerLifecycle;
  readonly contractRef: string;
  readonly supportTier: SupportTier;
  readonly contactRef: string;
  readonly approverRef: string;
  readonly deploymentConstraint: string;
}

export interface CreateAdditionalSiteInput {
  readonly customerId: string;
  readonly siteCode: string;
  readonly siteName: string;
  readonly city: string;
  readonly timezone: string;
  readonly deploymentProfile: DeploymentProfile;
  readonly connectivityProfile: ConnectivityProfile;
  readonly maintenanceWindow: string;
}

export interface RegisterInstallationInput {
  readonly siteId: string;
  readonly installationId: string;
  readonly productKey: 'zyposono-one' | 'zypodiagnostic-one';
  readonly hostBindingDigest: string;
  readonly replacesId?: string;
}

export type OperatorAccountStatus = 'ACTIVE' | 'INVITED' | 'DEACTIVATED';
export type OperatorSessionStatus = 'ACTIVE' | 'NONE' | 'REVOKED';

export interface OperatorAssignment {
  readonly role: OperatorRoleCode;
  readonly tenantId: string | null;
  readonly tenantName: string;
  readonly siteId: string | null;
  readonly siteName: string | null;
  readonly validUntil: string | null;
}

export interface OperatorAccountRecord {
  readonly id: string;
  readonly displayName: string;
  readonly email: string;
  readonly idpSubject: string;
  readonly status: OperatorAccountStatus;
  readonly sessionStatus: OperatorSessionStatus;
  readonly mfaMethod: 'WEBAUTHN_PASSKEY' | 'PENDING_ENROLMENT';
  readonly roles: readonly OperatorRoleCode[];
  readonly assignments: readonly OperatorAssignment[];
  readonly lastActiveAt: string | null;
  readonly createdAt: string;
}

export interface ProvisionOperatorInput {
  readonly displayName: string;
  readonly email: string;
  readonly role: OperatorRoleCode;
  readonly tenantScope: string;
  readonly siteScope?: string;
}

export interface GlobalSearchResult {
  readonly id: string;
  readonly name: string;
  readonly meta: string;
  readonly kind: 'Customer' | 'Site' | 'Installation' | 'Operator';
  readonly href: string;
}
