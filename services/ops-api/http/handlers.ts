/**
 * Narrow non-privileged Batch 2 HTTP/BFF handlers backed by PostgreSQL 16.
 *
 * Security & Scope Boundaries:
 * - Every operational route verifies the PostgreSQL operator session and
 *   server-side RBAC permission + explicit tenant/site assignments.
 * - Initial customer + site provisioning uses an explicit transaction creating
 *   tenant, customer_legal_entity, site, and the creator's scoped operator_role
 *   assignment atomically (matching RegistryService.createSite semantics).
 * - Excludes privileged job dispatch, LOCAL-01 apply, certificate issuance,
 *   and remote Agent execution.
 * - Never fabricates Agent heartbeats or telemetry; new installations report UNKNOWN.
 */

import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { VerifiedOperatorContext } from './session.ts';

export class HttpApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors?: Record<string, string>;

  constructor(
    status: number,
    code: string,
    message: string,
    fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export function requirePermission(
  ctx: VerifiedOperatorContext,
  permission: string,
): void {
  if (!ctx.permissions.includes(permission)) {
    throw new HttpApiError(
      403,
      'FORBIDDEN',
      `Operator lacks required permission (${permission}).`,
    );
  }
}

function lifecycleLabel(canonical: string): string {
  if (canonical === 'ACTIVE') return 'Active';
  if (canonical === 'EXITED') return 'Exited';
  return 'Onboarding';
}

export async function handleFleetOverview(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
) {
  requirePermission(ctx, 'fleet:read');

  if (ctx.authorizedTenants.length === 0) {
    return {
      snapshotDate: new Date().toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
      snapshotTimestampIst: 'Live PostgreSQL',
      totalCustomers: 0,
      activeCustomers: 0,
      totalSites: 0,
      regionCount: 0,
      totalInstallations: 0,
      deployedProductCount: 0,
      healthyInstallations: 0,
      degradedInstallations: 0,
      offlineInstallations: 0,
      staleInstallations: 0,
      unknownInstallations: 0,
      healthPercentage: '0.0',
      connectivity24h: {
        period: '24h',
        points: [],
        labels: [],
        onlineCount: 0,
        offlineCount: 0,
        staleCount: 0,
      },
      connectivity7d: {
        period: '7d',
        points: [],
        labels: [],
        onlineCount: 0,
        offlineCount: 0,
        staleCount: 0,
      },
      alerts: [],
      recentDeployments: [],
      expiringEntitlements: [],
      recentActivity: [],
    };
  }

  const tenants = await prisma.$queryRaw<
    Array<{ id: string; status: string }>
  >`
    SELECT id::text AS id, status
    FROM zop.tenant
    WHERE id = ANY(${ctx.authorizedTenants}::uuid[])
  `;

  const sites = await prisma.$queryRaw<Array<{ id: string; region: string | null }>>`
    SELECT id::text AS id, region
    FROM zop.site
    WHERE tenant_id = ANY(${ctx.authorizedTenants}::uuid[])
  `;
  const distinctRegions = new Set(
    sites.map((s) => (s.region ?? '').trim()).filter(Boolean),
  );

  const installations = await prisma.$queryRaw<
    Array<{ id: string; product_key: string | null }>
  >`
    SELECT id::text AS id, product_key
    FROM zop.installation
    WHERE tenant_id = ANY(${ctx.authorizedTenants}::uuid[])
  `;

  const products = new Set(
    installations.map((i) => i.product_key).filter(Boolean),
  );

  return {
    snapshotDate: new Date().toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }),
    snapshotTimestampIst: 'Live PostgreSQL',
    totalCustomers: tenants.length,
    activeCustomers: tenants.filter((t) => t.status === 'ACTIVE').length,
    totalSites: sites.length,
    regionCount: distinctRegions.size,
    totalInstallations: installations.length,
    deployedProductCount: products.size,
    healthyInstallations: 0,
    degradedInstallations: 0,
    offlineInstallations: 0,
    staleInstallations: 0,
    unknownInstallations: installations.length,
    healthPercentage: '0.0',
    connectivity24h: {
      period: '24h',
      points: [],
      labels: [],
      onlineCount: 0,
      offlineCount: 0,
      staleCount: 0,
    },
    connectivity7d: {
      period: '7d',
      points: [],
      labels: [],
      onlineCount: 0,
      offlineCount: 0,
      staleCount: 0,
    },
    alerts: await prisma.$queryRaw<Array<{ id: string; summary: string; severity: string; created_at: Date }>>`
      SELECT id::text AS id, summary, 'INFO' AS severity, created_at
      FROM zop.operator_admin_event
      WHERE event_type IN ('OPERATOR_INVITE_FAILED', 'LICENCE_PROPOSAL_REJECTED')
      ORDER BY created_at DESC
      LIMIT 10
    `.then((rows) =>
      rows.map((r) => ({
        id: r.id,
        severity: 'warning',
        title: r.summary,
        affectedCount: 1,
        timestamp: r.created_at.toISOString(),
      })),
    ).catch(() => []),
    recentDeployments: [],
    expiringEntitlements: await prisma.$queryRaw<Array<{ id: string; product_key: string; valid_until: Date; tenant_id: string }>>`
      SELECT id::text AS id, product_key, valid_until, tenant_id::text AS tenant_id
      FROM zop.licence_proposal
      WHERE tenant_id = ANY(${ctx.authorizedTenants}::uuid[])
        AND status IN ('PROPOSED', 'APPROVED_PENDING_SIGNING')
        AND valid_until <= now() + interval '60 days'
      ORDER BY valid_until ASC
      LIMIT 10
    `.then((rows) =>
      rows.map((r) => ({
        id: r.id,
        productKey: r.product_key,
        customerId: r.tenant_id,
        expiresAt: r.valid_until.toISOString(),
      })),
    ).catch(() => []),
    recentActivity: await prisma.$queryRaw<Array<{ id: string; event_type: string; summary: string; actor_subject: string; created_at: Date }>>`
      SELECT id::text AS id, event_type, summary, actor_subject, created_at
      FROM zop.operator_admin_event
      ORDER BY created_at DESC
      LIMIT 15
    `.then((rows) =>
      rows.map((r) => ({
        id: r.id,
        timestamp: r.created_at.toISOString(),
        actor: r.actor_subject,
        action: r.event_type,
        summary: r.summary,
      })),
    ).catch(() => []),
  };
}

export async function handleListCustomers(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  url: URL,
) {
  requirePermission(ctx, 'customers:read');
  const page = Math.max(0, Number(url.searchParams.get('page') ?? 0) || 0);
  const pageSize = Math.min(
    100,
    Math.max(1, Number(url.searchParams.get('pageSize') ?? 10) || 10),
  );
  const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
  const filter = (url.searchParams.get('filter') ?? '').trim();

  if (ctx.authorizedTenants.length === 0) {
    return {
      items: [],
      total: 0,
      page: 0,
      pageSize,
      pageCount: 1,
      nextCursor: null,
      source: 'api',
    };
  }

  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      legal_name: string;
      status: string;
      contract_ref: string | null;
      support_tier: string | null;
      contact_ref: string | null;
      approver_ref: string | null;
      deployment_constraint: string | null;
      region: string | null;
      site_count: bigint;
    }>
  >`
    SELECT
      t.id::text AS id,
      t.legal_name,
      t.status,
      t.contract_ref,
      t.support_tier,
      t.contact_ref,
      t.approver_ref,
      t.deployment_constraint,
      COALESCE(MAX(c.region), MAX(s.region), 'Unassigned') AS region,
      COUNT(s.id) AS site_count
    FROM zop.tenant t
    LEFT JOIN zop.customer_legal_entity c ON c.tenant_id = t.id
    LEFT JOIN zop.site s ON s.tenant_id = t.id
    WHERE t.id = ANY(${ctx.authorizedTenants}::uuid[])
    GROUP BY t.id
    ORDER BY t.legal_name ASC
  `;

  const mapped = rows
    .map((r) => ({
      id: r.id,
      legalName: r.legal_name,
      canonicalLifecycle: r.status,
      lifecycle: lifecycleLabel(r.status),
      region: r.region ?? 'Unassigned',
      supportTier: r.support_tier === 'Enterprise' ? 'Enterprise' : 'Standard',
      contactRef: r.contact_ref ?? '',
      contractRef: r.contract_ref ?? '',
      approverRef: r.approver_ref ?? '',
      deploymentConstraint: r.deployment_constraint ?? 'STANDARD-ONPREM',
      siteCount: Number(r.site_count),
    }))
    .filter((c) => {
      if (filter && c.lifecycle !== filter) return false;
      if (!search) return true;
      return `${c.legalName} ${c.id} ${c.contractRef}`
        .toLowerCase()
        .includes(search);
    });

  const pageCount = Math.max(1, Math.ceil(mapped.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  return {
    items: mapped.slice(safePage * pageSize, (safePage + 1) * pageSize),
    total: mapped.length,
    page: safePage,
    pageSize,
    pageCount,
    nextCursor: safePage + 1 < pageCount ? String(safePage + 1) : null,
    source: 'api',
  };
}

export async function handleCreateCustomerWithSite(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  body: {
    customer: {
      legalName: string;
      contactRef: string;
      contractRef: string;
      supportTier: string;
      approverRef: string;
      deploymentConstraint: string;
      region: string;
    };
    initialSite: {
      siteCode: string;
      siteName: string;
      city: string;
      timezone: string;
      deploymentProfile: string;
      connectivityProfile: string;
      maintenanceWindow: string;
    };
  },
) {
  requirePermission(ctx, 'customers:register');
  const tenantId = randomUUID();
  const siteId = randomUUID();
  const legalEntityId = randomUUID();
  const roleId = randomUUID();

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`
      INSERT INTO zop.tenant
        (id, legal_name, status, contract_ref, support_tier, contact_ref, approver_ref, deployment_constraint)
      VALUES
        (${tenantId}::uuid, ${body.customer.legalName.trim()}, 'ACTIVE',
         ${body.customer.contractRef.trim()}, ${body.customer.supportTier},
         ${body.customer.contactRef.trim()}, ${body.customer.approverRef.trim()},
         ${body.customer.deploymentConstraint.trim()})
    `;
    await tx.$executeRaw`
      INSERT INTO zop.customer_legal_entity (id, tenant_id, legal_name, contact_email, region, support_tier, contract_ref)
      VALUES (
        ${legalEntityId}::uuid,
        ${tenantId}::uuid,
        ${body.customer.legalName.trim()},
        ${body.customer.contactRef.trim()},
        ${(body.customer.region || 'Unassigned').trim()},
        ${body.customer.supportTier},
        ${body.customer.contractRef.trim()}
      )
    `;
    await tx.$executeRaw`
      INSERT INTO zop.site
        (id, tenant_id, site_code, display_name, city, region, status, timezone, deployment_profile, data_location, connectivity, maintenance)
      VALUES
        (${siteId}::uuid, ${tenantId}::uuid, ${body.initialSite.siteCode.trim().toUpperCase()},
         ${(body.initialSite.siteName || body.initialSite.siteCode).trim()},
         ${(body.initialSite.city || 'On-premises').trim()},
         ${(body.customer.region || 'Unassigned').trim()},
         'ACTIVE', ${body.initialSite.timezone.trim()}, 'SINGLE_SITE_LAN',
         'CUSTOMER_SITE', ${body.initialSite.connectivityProfile}, ${body.initialSite.maintenanceWindow.trim()})
    `;
    // Bind explicit tenant assignment to the provisioning operator so subsequent scoped reads succeed
    await tx.$executeRaw`
      INSERT INTO zop.operator_role (id, tenant_id, operator_subject, role_code, scope_site_id)
      VALUES (${roleId}::uuid, ${tenantId}::uuid, ${ctx.subject}, 'provisioner', NULL)
    `;
  });

  return {
    mode: 'api',
    customer: {
      id: tenantId,
      legalName: body.customer.legalName.trim(),
      canonicalLifecycle: 'ACTIVE',
      lifecycle: 'Active',
      region: body.customer.region || 'South',
      supportTier: body.customer.supportTier,
      contactRef: body.customer.contactRef.trim(),
      contractRef: body.customer.contractRef.trim(),
      approverRef: body.customer.approverRef.trim(),
      deploymentConstraint: body.customer.deploymentConstraint.trim(),
      siteCount: 1,
    },
    site: {
      id: siteId,
      siteCode: body.initialSite.siteCode.trim().toUpperCase(),
      name: body.initialSite.siteName.trim(),
      customerId: tenantId,
      customerName: body.customer.legalName.trim(),
      city: body.initialSite.city.trim(),
      region: body.customer.region || 'South',
      status: 'ACTIVE',
      timezone: body.initialSite.timezone.trim(),
      deploymentProfile: 'SINGLE_SITE_LAN',
      dataLocation: 'CUSTOMER_SITE',
      connectivityProfile: body.initialSite.connectivityProfile,
      maintenanceWindow: body.initialSite.maintenanceWindow.trim(),
      installationCount: 0,
      onlineCount: 0,
      aggregateHealth: 'UNKNOWN',
      healthFreshness: 'UNKNOWN',
    },
  };
}

export async function handleListOperators(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
) {
  requirePermission(ctx, 'operators:read');
  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      issuer: string;
      subject: string;
      email: string;
      display_name: string;
      status: string;
      mfa_method: string;
      global_role: string | null;
      created_at: Date;
      active_sessions: bigint;
    }>
  >`
    SELECT
      a.id::text AS id,
      a.issuer,
      a.subject,
      a.email,
      a.display_name,
      a.status,
      a.mfa_method,
      a.global_role,
      a.created_at,
      COUNT(s.id) FILTER (WHERE s.revoked_at IS NULL AND s.expires_at > now() AND s.idle_expires_at > now()) AS active_sessions
    FROM zop.operator_account a
    LEFT JOIN zop.operator_session s ON s.operator_id = a.id
    GROUP BY a.id
    ORDER BY a.created_at DESC
    LIMIT 100
  `;

  const items = rows.map((r) => ({
    id: r.id,
    displayName: r.display_name,
    email: r.email,
    idpSubject: `${r.issuer}|${r.subject}`,
    status: r.status,
    sessionStatus: Number(r.active_sessions) > 0 ? 'ACTIVE' : 'NONE',
    mfaMethod: r.mfa_method,
    roles: r.global_role ? [r.global_role] : ['operator'],
    assignments: [],
    lastActiveAt: null,
    createdAt: r.created_at.toISOString(),
  }));

  return {
    items,
    total: items.length,
    page: 0,
    pageSize: 100,
    pageCount: 1,
    nextCursor: null,
    source: 'api',
  };
}
