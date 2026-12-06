/**
 * Customer detail/update, Site, Installation, and Operator detail/mutation
 * handlers for the restricted local dev HTTP/BFF server (Waves E, F, G, H).
 */

import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { VerifiedOperatorContext } from './session.ts';
import { HttpApiError, requirePermission } from './handlers.ts';

function ensureAuthorizedTenant(
  ctx: VerifiedOperatorContext,
  tenantId: string,
): void {
  if (!ctx.authorizedTenants.includes(tenantId)) {
    throw new HttpApiError(404, 'NOT_FOUND', 'Record was not found in your authorised scope.');
  }
}

export async function handleGetCustomerById(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  customerId: string,
) {
  requirePermission(ctx, 'customers:read');
  ensureAuthorizedTenant(ctx, customerId);

  const [t] = await prisma.$queryRaw<
    Array<{
      id: string;
      legal_name: string;
      status: string;
      contract_ref: string | null;
      support_tier: string | null;
      contact_ref: string | null;
      approver_ref: string | null;
      deployment_constraint: string | null;
    }>
  >`
    SELECT id::text AS id, legal_name, status, contract_ref, support_tier, contact_ref, approver_ref, deployment_constraint
    FROM zop.tenant WHERE id = ${customerId}::uuid LIMIT 1
  `;
  if (!t) throw new HttpApiError(404, 'NOT_FOUND', 'Customer not found.');

  const siteRows = await prisma.$queryRaw<
    Array<{
      id: string;
      site_code: string;
      display_name: string | null;
      city: string | null;
      region: string | null;
      status: string;
      timezone: string | null;
      deployment_profile: string | null;
      connectivity: string | null;
      maintenance: string | null;
      install_count: bigint;
    }>
  >`
    SELECT s.id::text AS id, s.site_code, s.display_name, s.city, s.region, s.status, s.timezone, s.deployment_profile, s.connectivity, s.maintenance,
           COUNT(i.id) AS install_count
    FROM zop.site s
    LEFT JOIN zop.installation i ON i.site_id = s.id AND i.tenant_id = s.tenant_id
    WHERE s.tenant_id = ${customerId}::uuid
    GROUP BY s.id
    ORDER BY s.site_code ASC
  `;

  return {
    customer: {
      id: t.id,
      legalName: t.legal_name,
      canonicalLifecycle: t.status,
      lifecycle:
        t.status === 'ACTIVE'
          ? 'Active'
          : t.status === 'EXITED'
            ? 'Exited'
            : 'Suspended',
      region: 'South',
      supportTier: t.support_tier === 'Enterprise' ? 'Enterprise' : 'Standard',
      contactRef: t.contact_ref ?? '',
      contractRef: t.contract_ref ?? '',
      approverRef: t.approver_ref ?? '',
      deploymentConstraint: t.deployment_constraint ?? 'STANDARD-ONPREM',
      siteCount: siteRows.length,
    },
    sites: siteRows.map((s) => ({
      id: s.id,
      siteCode: s.site_code,
      name: s.display_name || s.site_code,
      customerId: t.id,
      customerName: t.legal_name,
      city: s.city || 'On-premises',
      region: s.region || 'Unassigned',
      status: s.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
      timezone: s.timezone ?? 'Asia/Kolkata',
      deploymentProfile: 'SINGLE_SITE_LAN',
      dataLocation: 'CUSTOMER_SITE',
      connectivityProfile: s.connectivity === 'INTERMITTENT' ? 'INTERMITTENT' : 'LAN',
      maintenanceWindow: s.maintenance ?? 'SUN-0200-0400-IST',
      installationCount: Number(s.install_count),
      onlineCount: 0,
      aggregateHealth: 'UNKNOWN',
      healthFreshness: 'UNKNOWN',
    })),
    activity: [],
  };
}

export async function handleUpdateCustomer(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  customerId: string,
  body: {
    status: 'ACTIVE' | 'SUSPENDED_FOR_ONBOARDING' | 'EXITED';
    contractRef: string;
    supportTier: string;
    contactRef: string;
    approverRef: string;
    deploymentConstraint: string;
  },
) {
  requirePermission(ctx, 'customers:manage');
  ensureAuthorizedTenant(ctx, customerId);

  const [prev] = await prisma.$queryRaw<Array<{ status: string }>>`
    SELECT status FROM zop.tenant WHERE id = ${customerId}::uuid LIMIT 1
  `;
  if (!prev) throw new HttpApiError(404, 'NOT_FOUND', 'Customer not found.');
  if (prev.status === 'EXITED' && body.status !== 'EXITED') {
    throw new HttpApiError(
      409,
      'LIFECYCLE_APPROVAL_REQUIRED',
      'Reactivating an EXITED customer requires formal approval (LIFECYCLE_APPROVAL_REQUIRED).',
    );
  }

  await prisma.$executeRaw`
    UPDATE zop.tenant
    SET status = ${body.status},
        contract_ref = ${body.contractRef},
        support_tier = ${body.supportTier},
        contact_ref = ${body.contactRef},
        approver_ref = ${body.approverRef},
        deployment_constraint = ${body.deploymentConstraint}
    WHERE id = ${customerId}::uuid
  `;

  return (await handleGetCustomerById(prisma, ctx, customerId)).customer;
}

export async function handleListSites(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
) {
  requirePermission(ctx, 'sites:read');
  if (ctx.authorizedTenants.length === 0) {
    return {
      items: [],
      total: 0,
      page: 0,
      pageSize: 10,
      pageCount: 1,
      nextCursor: null,
      source: 'api',
    };
  }

  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      tenant_id: string;
      legal_name: string;
      site_code: string;
      display_name: string | null;
      city: string | null;
      region: string | null;
      status: string;
      timezone: string | null;
      connectivity: string | null;
      maintenance: string | null;
      install_count: bigint;
    }>
  >`
    SELECT s.id::text AS id, s.tenant_id::text AS tenant_id, t.legal_name, s.site_code, s.display_name, s.city, s.region, s.status,
           s.timezone, s.connectivity, s.maintenance, COUNT(i.id) AS install_count
    FROM zop.site s
    JOIN zop.tenant t ON t.id = s.tenant_id
    LEFT JOIN zop.installation i ON i.site_id = s.id AND i.tenant_id = s.tenant_id
    WHERE s.tenant_id = ANY(${ctx.authorizedTenants}::uuid[])
    GROUP BY s.id, t.legal_name
    ORDER BY s.site_code ASC
    LIMIT 100
  `;

  const items = rows.map((s) => ({
    id: s.id,
    siteCode: s.site_code,
    name: s.display_name || s.site_code,
    customerId: s.tenant_id,
    customerName: s.legal_name,
    city: s.city || 'On-premises',
    region: s.region || 'Unassigned',
    status: s.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
    timezone: s.timezone ?? 'Asia/Kolkata',
    deploymentProfile: 'SINGLE_SITE_LAN',
    dataLocation: 'CUSTOMER_SITE',
    connectivityProfile: s.connectivity === 'INTERMITTENT' ? 'INTERMITTENT' : 'LAN',
    maintenanceWindow: s.maintenance ?? 'SUN-0200-0400-IST',
    installationCount: Number(s.install_count),
    onlineCount: 0,
    aggregateHealth: 'UNKNOWN',
    healthFreshness: 'UNKNOWN',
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

export async function handleCreateSite(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  body: {
    customerId: string;
    siteCode: string;
    siteName: string;
    city: string;
    timezone: string;
    connectivityProfile: string;
    maintenanceWindow: string;
  },
) {
  requirePermission(ctx, 'sites:manage');
  ensureAuthorizedTenant(ctx, body.customerId);

  const siteId = randomUUID();
  const siteCode = body.siteCode.trim().toUpperCase();
  const displayName = body.siteName.trim() || siteCode;
  const city = body.city.trim() || 'On-premises';
  const region = (body as { region?: string }).region?.trim() || 'Unassigned';
  await prisma.$executeRaw`
    INSERT INTO zop.site
      (id, tenant_id, site_code, display_name, city, region, status, timezone, deployment_profile, data_location, connectivity, maintenance)
    VALUES
      (${siteId}::uuid, ${body.customerId}::uuid, ${siteCode}, ${displayName}, ${city}, ${region}, 'ACTIVE',
       ${body.timezone.trim()}, 'SINGLE_SITE_LAN', 'CUSTOMER_SITE',
       ${body.connectivityProfile}, ${body.maintenanceWindow.trim()})
  `;

  return {
    id: siteId,
    siteCode,
    name: body.siteName.trim() || siteCode,
    customerId: body.customerId,
    customerName: '',
    city: body.city.trim(),
    region,
    status: 'ACTIVE',
    timezone: body.timezone.trim(),
    deploymentProfile: 'SINGLE_SITE_LAN',
    dataLocation: 'CUSTOMER_SITE',
    connectivityProfile: body.connectivityProfile,
    maintenanceWindow: body.maintenanceWindow.trim(),
    installationCount: 0,
    onlineCount: 0,
    aggregateHealth: 'UNKNOWN',
    healthFreshness: 'UNKNOWN',
  };
}

export async function handleGetSiteById(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  siteId: string,
) {
  requirePermission(ctx, 'sites:read');
  const [row] = await prisma.$queryRaw<
    Array<{
      id: string;
      tenant_id: string;
      legal_name: string;
      site_code: string;
      display_name: string | null;
      city: string | null;
      region: string | null;
      status: string;
      timezone: string | null;
      connectivity: string | null;
      maintenance: string | null;
    }>
  >`
    SELECT s.id::text AS id, s.tenant_id::text AS tenant_id, t.legal_name, s.site_code, s.display_name, s.city, s.region, s.status,
           s.timezone, s.connectivity, s.maintenance
    FROM zop.site s
    JOIN zop.tenant t ON t.id = s.tenant_id
    WHERE s.id = ${siteId}::uuid AND s.tenant_id = ANY(${ctx.authorizedTenants}::uuid[])
    LIMIT 1
  `;
  if (!row) throw new HttpApiError(404, 'NOT_FOUND', 'Site not found.');

  const instRows = await prisma.$queryRaw<
    Array<{
      id: string;
      product_key: string | null;
      status: string;
      installation_epoch: number;
    }>
  >`
    SELECT id::text AS id, product_key, status, installation_epoch
    FROM zop.installation
    WHERE site_id = ${siteId}::uuid AND tenant_id = ${row.tenant_id}::uuid
    ORDER BY id ASC
  `;

  const installations = instRows.map((i) => ({
    id: i.id,
    siteId: row.id,
    siteName: row.display_name || row.site_code,
    customerId: row.tenant_id,
    installationEpoch: i.installation_epoch,
    registrationStatus: i.status === 'REGISTERED' ? 'REGISTERED' : 'RETIRED',
    productKey: i.product_key ?? 'zyposono-one',
    productName:
      i.product_key === 'zypodiagnostic-one'
        ? 'ZypoDiagnostic One'
        : 'ZypoSono One',
    version: null,
    agentStatus: 'UNENROLLED',
    currentHealth: 'UNKNOWN',
    lastKnownHealth: null,
    freshness: 'UNKNOWN',
    lastVerifiedAt: null,
    connectivity: 'UNVERIFIED',
    components: [],
    entitlement: {
      productKey: i.product_key ?? 'zyposono-one',
      state: 'UNKNOWN',
      policyEpoch: 0,
      expiresAt: null,
      daysRemaining: null,
      postGraceMode: 'WARN_ONLY',
    },
  }));

  return {
    site: {
      id: row.id,
      siteCode: row.site_code,
      name: row.display_name || row.site_code,
      customerId: row.tenant_id,
      customerName: row.legal_name,
      city: row.city || 'On-premises',
      region: row.region || 'Unassigned',
      status: row.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
      timezone: row.timezone ?? 'Asia/Kolkata',
      deploymentProfile: 'SINGLE_SITE_LAN',
      dataLocation: 'CUSTOMER_SITE',
      connectivityProfile:
        row.connectivity === 'INTERMITTENT' ? 'INTERMITTENT' : 'LAN',
      maintenanceWindow: row.maintenance ?? 'SUN-0200-0400-IST',
      installationCount: installations.length,
      onlineCount: 0,
      aggregateHealth: 'UNKNOWN',
      healthFreshness: 'UNKNOWN',
    },
    customer: {
      id: row.tenant_id,
      legalName: row.legal_name,
      canonicalLifecycle: 'ACTIVE',
      lifecycle: 'Active',
      region: 'South',
      supportTier: 'Standard',
      contactRef: '',
      contractRef: '',
      approverRef: '',
      deploymentConstraint: 'STANDARD-ONPREM',
      siteCount: 1,
    },
    installations,
  };
}

export async function handleListInstallations(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
) {
  requirePermission(ctx, 'installations:read');
  if (ctx.authorizedTenants.length === 0) {
    return {
      items: [],
      total: 0,
      page: 0,
      pageSize: 10,
      pageCount: 1,
      nextCursor: null,
      source: 'api',
    };
  }

  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      site_id: string;
      tenant_id: string;
      site_code: string;
      display_name: string | null;
      product_key: string | null;
      status: string;
      installation_epoch: number;
    }>
  >`
    SELECT i.id::text AS id, i.site_id::text AS site_id, i.tenant_id::text AS tenant_id,
           s.site_code, s.display_name, i.product_key, i.status, i.installation_epoch
    FROM zop.installation i
    JOIN zop.site s ON s.id = i.site_id AND s.tenant_id = i.tenant_id
    WHERE i.tenant_id = ANY(${ctx.authorizedTenants}::uuid[])
    ORDER BY i.id ASC
    LIMIT 100
  `;

  const items = rows.map((i) => ({
    id: i.id,
    siteId: i.site_id,
    siteName: i.display_name || i.site_code,
    customerId: i.tenant_id,
    installationEpoch: i.installation_epoch,
    registrationStatus: i.status === 'REGISTERED' ? 'REGISTERED' : 'RETIRED',
    productKey: i.product_key ?? 'zyposono-one',
    productName:
      i.product_key === 'zypodiagnostic-one'
        ? 'ZypoDiagnostic One'
        : 'ZypoSono One',
    version: null,
    agentStatus: 'UNENROLLED',
    currentHealth: 'UNKNOWN',
    lastKnownHealth: null,
    freshness: 'UNKNOWN',
    lastVerifiedAt: null,
    connectivity: 'UNVERIFIED',
    components: [],
    entitlement: {
      productKey: i.product_key ?? 'zyposono-one',
      state: 'UNKNOWN',
      policyEpoch: 0,
      expiresAt: null,
      daysRemaining: null,
      postGraceMode: 'WARN_ONLY',
    },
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

export async function handleRegisterInstallation(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  body: {
    siteId: string;
    installationId: string;
    productKey: string;
    hostBindingDigest: string;
    replacesId?: string;
  },
) {
  requirePermission(ctx, 'installations:manage');
  const [site] = await prisma.$queryRaw<
    Array<{ id: string; tenant_id: string; site_code: string }>
  >`
    SELECT id::text AS id, tenant_id::text AS tenant_id, site_code
    FROM zop.site
    WHERE id = ${body.siteId}::uuid AND tenant_id = ANY(${ctx.authorizedTenants}::uuid[])
    LIMIT 1
  `;
  if (!site) throw new HttpApiError(404, 'NOT_FOUND', 'Site not found in authorised scope.');

  await prisma.$executeRaw`
    INSERT INTO zop.installation
      (id, tenant_id, site_id, installation_epoch, status, host_binding_sha256, product_key, replaces_id)
    VALUES
      (${body.installationId}::uuid, ${site.tenant_id}::uuid, ${site.id}::uuid, 1,
       'REGISTERED', ${body.hostBindingDigest.toLowerCase()}, ${body.productKey},
       ${body.replacesId ? body.replacesId : null}::uuid)
  `;

  return {
    id: body.installationId,
    siteId: site.id,
    siteName: site.site_code,
    customerId: site.tenant_id,
    installationEpoch: 1,
    registrationStatus: 'REGISTERED',
    productKey: body.productKey,
    productName:
      body.productKey === 'zypodiagnostic-one'
        ? 'ZypoDiagnostic One'
        : 'ZypoSono One',
    version: null,
    agentStatus: 'UNENROLLED',
    currentHealth: 'UNKNOWN',
    lastKnownHealth: null,
    freshness: 'UNKNOWN',
    lastVerifiedAt: null,
    connectivity: 'UNVERIFIED',
    components: [],
    entitlement: {
      productKey: body.productKey,
      state: 'UNKNOWN',
      policyEpoch: 0,
      expiresAt: null,
      daysRemaining: null,
      postGraceMode: 'WARN_ONLY',
    },
  };
}
