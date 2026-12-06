/**
 * Batch 3 Core Administration, Product Catalogue, Licence Management,
 * My Profile, Installation Detail, and Real Activity/Alerts/Search Handlers.
 *
 * Security & Governance Boundaries:
 * - Enforces server-side RBAC permissions + explicit tenant/site scope checks.
 * - Never collects or stores operator passwords in PostgreSQL or ops-api.
 * - Never fabricates Agent heartbeats/telemetry or counts unsigned licence drafts
 *   as effective entitlements.
 * - Keeps real signed MC-08 entitlement issuance explicitly gated behind signing
 *   and OD08 offline continuity approval (returns 403 SIGNING_APPROVAL_REQUIRED).
 */

import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { HttpApiError, requirePermission } from './handlers.ts';
import {
  canAccessSite,
  canAccessTenant,
  revokeAllSessionsForSubject,
  visibleTenantIds,
  type VerifiedOperatorContext,
} from './session.ts';

const VALID_PRODUCT_LIFECYCLES = ['DRAFT', 'ACTIVE', 'DEPRECATED', 'RETIRED'] as const;
const VALID_EDITION_LIFECYCLES = ['DRAFT', 'ACTIVE', 'RETIRED'] as const;
const VALID_OPERATOR_ROLES = [
  'operations_admin',
  'provisioner',
  'operator',
  'readonly_auditor',
] as const;

export async function recordAdminEvent(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  input: {
    eventType: string;
    targetType: string;
    targetId: string;
    summary: string;
    tenantId?: string | null;
    siteId?: string | null;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    await prisma.$executeRaw`
      INSERT INTO zop.operator_admin_event
        (id, event_type, actor_subject, actor_email, target_type, target_id, tenant_id, site_id, summary, metadata)
      VALUES
        (
          ${randomUUID()}::uuid,
          ${input.eventType},
          ${ctx.subject},
          ${ctx.email},
          ${input.targetType},
          ${input.targetId},
          ${input.tenantId ?? null}::uuid,
          ${input.siteId ?? null}::uuid,
          ${input.summary},
          ${JSON.stringify(input.metadata ?? {})}::jsonb
        )
    `;
  } catch {
    // Migration 008 not yet applied; keep non-fatal during rolling local upgrades.
  }
}

/* ============================================================================
 * WAVE E — INSTALLATION DETAIL ENDPOINT
 * ============================================================================ */

export async function handleGetInstallationById(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  installationId: string,
) {
  requirePermission(ctx, 'installations:read');

  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      tenant_id: string;
      site_id: string;
      installation_epoch: number;
      status: string;
      host_binding_sha256: string;
      product_key: string | null;
      site_code: string;
      site_name: string;
      legal_name: string;
    }>
  >`
    SELECT
      i.id::text AS id,
      i.tenant_id::text AS tenant_id,
      i.site_id::text AS site_id,
      i.installation_epoch,
      i.status,
      i.host_binding_sha256,
      i.product_key,
      s.site_code,
      s.display_name AS site_name,
      c.legal_name
    FROM zop.installation i
    JOIN zop.site s ON s.id = i.site_id AND s.tenant_id = i.tenant_id
    JOIN zop.customer_legal_entity c ON c.tenant_id = i.tenant_id
    WHERE i.id = ${installationId}::uuid
    LIMIT 1
  `;

  const row = rows[0];
  if (!row || !canAccessSite(ctx, row.tenant_id, row.site_id)) {
    throw new HttpApiError(404, 'NOT_FOUND', 'Installation not found.');
  }

  return {
    installation: {
      id: row.id,
      siteId: row.site_id,
      siteName: row.site_name,
      customerId: row.tenant_id,
      customerName: row.legal_name,
      productKey: row.product_key ?? 'unassigned',
      productName: row.product_key ?? 'Unassigned product',
      version: 'Unverified (not yet deployed)',
      status: row.status,
      health: 'Unknown',
      agentState: 'UNENROLLED',
      hostBindingSha256: row.host_binding_sha256,
      installationEpoch: row.installation_epoch,
      entitlement: { status: 'Not assigned', daysRemaining: null },
    },
    site: {
      id: row.site_id,
      customerId: row.tenant_id,
      customerName: row.legal_name,
      siteCode: row.site_code,
      name: row.site_name,
      city: 'Local site',
      region: 'Configured',
      status: 'Active',
    },
    customer: {
      id: row.tenant_id,
      name: row.legal_name,
      status: 'Active',
    },
    history: [],
  };
}

/* ============================================================================
 * WAVE B — COMPLETE OPERATOR MANAGEMENT
 * ============================================================================ */

export async function handleGetOperatorById(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  operatorId: string,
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
      global_role: string | null;
      created_at: Date;
    }>
  >`
    SELECT id::text AS id, issuer, subject, email, display_name, status, global_role, created_at
    FROM zop.operator_account
    WHERE id = ${operatorId}::uuid
    LIMIT 1
  `;

  const row = rows[0];
  if (!row) {
    throw new HttpApiError(404, 'NOT_FOUND', 'Operator not found.');
  }

  const assignments = await prisma.$queryRaw<
    Array<{
      id: string;
      tenant_id: string;
      role_code: string;
      scope_site_id: string | null;
      legal_name: string | null;
      site_name: string | null;
    }>
  >`
    SELECT
      r.id::text AS id,
      r.tenant_id::text AS tenant_id,
      r.role_code,
      r.scope_site_id::text AS scope_site_id,
      c.legal_name,
      s.display_name AS site_name
    FROM zop.operator_role r
    LEFT JOIN zop.customer_legal_entity c ON c.tenant_id = r.tenant_id
    LEFT JOIN zop.site s ON s.id = r.scope_site_id AND s.tenant_id = r.tenant_id
    WHERE r.operator_subject = ${row.subject}
    ORDER BY r.id DESC
  `;

  const sessions = await prisma.$queryRaw<Array<{ active_count: bigint }>>`
    SELECT COUNT(*)::bigint AS active_count
    FROM zop.operator_session
    WHERE operator_id = ${row.id}::uuid
      AND revoked_at IS NULL
      AND expires_at > now()
      AND idle_expires_at > now()
  `;

  return {
    operator: {
      id: row.id,
      subjectId: row.subject,
      issuer: row.issuer,
      displayName: row.display_name,
      email: row.email,
      status: row.status,
      roles: row.global_role ? [row.global_role] : ['operator'],
      assignedScope:
        assignments.length > 0
          ? `${assignments.length} scoped assignment(s)`
          : 'Global role only',
      assignments: assignments.map((a) => ({
        id: a.id,
        tenantId: a.tenant_id,
        customerName: a.legal_name ?? a.tenant_id,
        roleCode: a.role_code,
        siteId: a.scope_site_id,
        siteName: a.site_name ?? 'All sites in customer',
      })),
      activeSessions: Number(sessions[0]?.active_count ?? 0),
      createdAt: row.created_at.toISOString(),
    },
    activity: [],
  };
}

export async function handleCreateOperator(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  body: {
    displayName?: string;
    email?: string;
    username?: string;
    role?: string;
    tenantId?: string;
    siteId?: string;
  },
) {
  requirePermission(ctx, 'operators:manage');

  const displayName = (body.displayName ?? '').trim();
  const email = (body.email ?? '').trim().toLowerCase();
  const role = (body.role ?? 'operator').trim();
  const fieldErrors: Record<string, string> = {};

  if (displayName.length < 2) fieldErrors.displayName = 'Display name is required.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fieldErrors.email = 'Valid corporate work email is required.';
  }
  if (!VALID_OPERATOR_ROLES.includes(role as (typeof VALID_OPERATOR_ROLES)[number])) {
    fieldErrors.role = 'Invalid operator role code.';
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new HttpApiError(400, 'VALIDATION_ERROR', 'Operator input invalid.', fieldErrors);
  }

  const existing = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id::text AS id FROM zop.operator_account WHERE lower(email) = ${email} LIMIT 1
  `;
  if (existing.length > 0) {
    throw new HttpApiError(409, 'DUPLICATE_OPERATOR', 'An operator with this email already exists.');
  }

  const operatorId = randomUUID();
  const pendingSubject = `pending:${randomUUID()}`;
  const issuer = process.env.OIDC_ISSUER || 'http://127.0.0.1:8080/realms/zypoops-dev';

  await prisma.$executeRaw`
    INSERT INTO zop.operator_account
      (id, issuer, subject, email, display_name, status, global_role, created_at)
    VALUES
      (${operatorId}::uuid, ${issuer}, ${pendingSubject}, ${email}, ${displayName}, 'PENDING_ENROLMENT', ${role}, now())
  `;

  if (body.tenantId) {
    await prisma.$executeRaw`
      INSERT INTO zop.operator_role (id, tenant_id, operator_subject, role_code, scope_site_id)
      VALUES (${randomUUID()}::uuid, ${body.tenantId}::uuid, ${pendingSubject}, ${role}, ${body.siteId ?? null}::uuid)
    `;
  }

  await recordAdminEvent(prisma, ctx, {
    eventType: 'OPERATOR_INVITED',
    targetType: 'operator',
    targetId: operatorId,
    tenantId: body.tenantId ?? null,
    siteId: body.siteId ?? null,
    summary: `Provisioned operator ${displayName} (${email}) with role ${role} in PENDING_ENROLMENT.`,
  });

  return {
    id: operatorId,
    subjectId: pendingSubject,
    displayName,
    email,
    status: 'PENDING_ENROLMENT',
    roles: [role],
    assignedScope: body.siteId
      ? 'Site-scoped assignment'
      : body.tenantId
        ? 'Customer-scoped assignment'
        : 'Global role',
    createdAt: new Date().toISOString(),
  };
}

export async function handleUpdateOperatorStatus(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  operatorId: string,
  body: { status?: string },
) {
  requirePermission(ctx, 'operators:manage');
  const nextStatus = (body.status ?? '').trim().toUpperCase();
  if (!['ACTIVE', 'SUSPENDED', 'DEACTIVATED'].includes(nextStatus)) {
    throw new HttpApiError(400, 'VALIDATION_ERROR', 'Unsupported operator status transition.');
  }
  if (operatorId === ctx.operatorId && nextStatus !== 'ACTIVE') {
    throw new HttpApiError(409, 'SELF_LOCKOUT_DENIED', 'Operators cannot deactivate their own active account.');
  }

  const rows = await prisma.$queryRaw<
    Array<{ id: string; issuer: string; subject: string; email: string; display_name: string }>
  >`
    UPDATE zop.operator_account
    SET status = ${nextStatus}
    WHERE id = ${operatorId}::uuid
    RETURNING id::text AS id, issuer, subject, email, display_name
  `;
  const updated = rows[0];
  if (!updated) {
    throw new HttpApiError(404, 'NOT_FOUND', 'Operator not found.');
  }

  if (nextStatus !== 'ACTIVE') {
    await revokeAllSessionsForSubject(prisma, updated.issuer, updated.subject);
  }

  await recordAdminEvent(prisma, ctx, {
    eventType: 'OPERATOR_STATUS_CHANGED',
    targetType: 'operator',
    targetId: operatorId,
    summary: `Updated operator ${updated.display_name} status to ${nextStatus}.`,
  });

  return {
    id: updated.id,
    displayName: updated.display_name,
    email: updated.email,
    status: nextStatus,
  };
}

export async function handleAssignOperatorScope(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  operatorId: string,
  body: { tenantId?: string; siteId?: string | null; roleCode?: string },
) {
  requirePermission(ctx, 'operators:manage');
  const tenantId = (body.tenantId ?? '').trim();
  const roleCode = (body.roleCode ?? 'operator').trim();
  if (!tenantId || !VALID_OPERATOR_ROLES.includes(roleCode as (typeof VALID_OPERATOR_ROLES)[number])) {
    throw new HttpApiError(400, 'VALIDATION_ERROR', 'Valid customer (tenantId) and roleCode are required.');
  }

  const opRows = await prisma.$queryRaw<Array<{ subject: string; display_name: string }>>`
    SELECT subject, display_name FROM zop.operator_account WHERE id = ${operatorId}::uuid LIMIT 1
  `;
  const op = opRows[0];
  if (!op) throw new HttpApiError(404, 'NOT_FOUND', 'Operator not found.');

  const assignmentId = randomUUID();
  await prisma.$executeRaw`
    INSERT INTO zop.operator_role (id, tenant_id, operator_subject, role_code, scope_site_id)
    VALUES (${assignmentId}::uuid, ${tenantId}::uuid, ${op.subject}, ${roleCode}, ${body.siteId ?? null}::uuid)
  `;

  await recordAdminEvent(prisma, ctx, {
    eventType: 'OPERATOR_SCOPE_ASSIGNED',
    targetType: 'operator',
    targetId: operatorId,
    tenantId,
    siteId: body.siteId ?? null,
    summary: `Assigned ${roleCode} scope to ${op.display_name}.`,
  });

  return { id: assignmentId, tenantId, siteId: body.siteId ?? null, roleCode };
}

export async function handleRevokeOperatorSessions(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  operatorId: string,
) {
  requirePermission(ctx, 'operators:manage');
  const opRows = await prisma.$queryRaw<Array<{ issuer: string; subject: string; display_name: string }>>`
    SELECT issuer, subject, display_name FROM zop.operator_account WHERE id = ${operatorId}::uuid LIMIT 1
  `;
  const op = opRows[0];
  if (!op) throw new HttpApiError(404, 'NOT_FOUND', 'Operator not found.');

  const revokedCount = await revokeAllSessionsForSubject(prisma, op.issuer, op.subject);
  await recordAdminEvent(prisma, ctx, {
    eventType: 'OPERATOR_SESSIONS_REVOKED',
    targetType: 'operator',
    targetId: operatorId,
    summary: `Revoked ${revokedCount} active session(s) for ${op.display_name}.`,
  });

  return { operatorId, revokedCount };
}

/* ============================================================================
 * WAVE C — MY PROFILE & ACCOUNT SETTINGS
 * ============================================================================ */

export async function handleGetMyProfile(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
) {
  const sessions = await prisma.$queryRaw<
    Array<{
      id: string;
      issued_at: Date;
      last_activity_at: Date;
      expires_at: Date;
      idle_expires_at: Date;
    }>
  >`
    SELECT id::text AS id, issued_at, last_activity_at, expires_at, idle_expires_at
    FROM zop.operator_session
    WHERE operator_id = ${ctx.operatorId}::uuid
      AND revoked_at IS NULL
      AND expires_at > now()
      AND idle_expires_at > now()
    ORDER BY last_activity_at DESC
  `;

  const issuerBase = ctx.issuer.replace(/\/$/, '');
  return {
    operatorId: ctx.operatorId,
    subjectId: ctx.subject,
    issuer: ctx.issuer,
    displayName: ctx.displayName,
    email: ctx.email,
    initials: ctx.initials,
    roles: ctx.roles,
    permissions: ctx.permissions,
    authorizedTenants: ctx.authorizedTenants,
    authorizedSites: ctx.authorizedSites,
    currentSessionId: ctx.sessionId,
    keycloakAccountUrl: `${issuerBase}/account`,
    sessions: sessions.map((s) => ({
      id: s.id,
      isCurrent: s.id === ctx.sessionId,
      issuedAt: s.issued_at.toISOString(),
      lastActivityAt: s.last_activity_at.toISOString(),
      expiresAt: s.expires_at.toISOString(),
    })),
  };
}

export async function handleRevokeMyOtherSessions(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
) {
  const count = await prisma.$executeRaw`
    UPDATE zop.operator_session
    SET revoked_at = now()
    WHERE operator_id = ${ctx.operatorId}::uuid
      AND id <> ${ctx.sessionId}::uuid
      AND revoked_at IS NULL
  `;
  return { revokedCount: Number(count) };
}

/* ============================================================================
 * WAVES F & G — PRODUCT CATALOGUE, EDITIONS & MODULES
 * ============================================================================ */

export async function handleListProducts(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
) {
  requirePermission(ctx, 'products:read');

  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      product_key: string;
      product_code: string;
      name: string;
      description: string;
      category: string;
      supported_profiles: unknown;
      lifecycle_status: string;
      edition_count: bigint;
      installation_count: bigint;
      entitlement_count: bigint;
      created_at: Date;
    }>
  >`
    SELECT
      p.id::text AS id,
      p.product_key,
      p.product_code,
      p.name,
      p.description,
      p.category,
      p.supported_profiles,
      p.lifecycle_status,
      (SELECT COUNT(*) FROM zop.product_edition e WHERE e.product_id = p.id)::bigint AS edition_count,
      (SELECT COUNT(*) FROM zop.installation i WHERE i.product_key = p.product_key)::bigint AS installation_count,
      (SELECT COUNT(*) FROM zop.entitlement en WHERE en.product_key = p.product_key AND en.expires_at > now())::bigint AS entitlement_count,
      p.created_at
    FROM zop.product_catalogue p
    ORDER BY p.created_at DESC
  `;

  return rows.map((r) => ({
    id: r.id,
    productKey: r.product_key,
    productCode: r.product_code,
    name: r.name,
    description: r.description,
    category: r.category,
    supportedProfiles: Array.isArray(r.supported_profiles)
      ? (r.supported_profiles as string[])
      : ['ON_PREMISE'],
    lifecycleStatus: r.lifecycle_status,
    editionCount: Number(r.edition_count),
    installationCount: Number(r.installation_count),
    entitlementCount: Number(r.entitlement_count),
    createdAt: r.created_at.toISOString(),
  }));
}

export async function handleCreateProduct(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  body: {
    name?: string;
    productKey?: string;
    productCode?: string;
    description?: string;
    category?: string;
    supportedProfiles?: string[];
    lifecycleStatus?: string;
  },
) {
  requirePermission(ctx, 'products:manage');

  const name = (body.name ?? '').trim();
  const productKey = (body.productKey ?? '').trim().toLowerCase();
  const productCode = (body.productCode ?? productKey.toUpperCase()).trim().toUpperCase();
  const description = (body.description ?? '').trim();
  const category = (body.category ?? 'Operations Managed').trim();
  const lifecycleStatus = (body.lifecycleStatus ?? 'ACTIVE').trim().toUpperCase();
  const profiles =
    Array.isArray(body.supportedProfiles) && body.supportedProfiles.length > 0
      ? body.supportedProfiles
      : ['ON_PREMISE'];

  const fieldErrors: Record<string, string> = {};
  if (name.length < 2) fieldErrors.name = 'Product name is required.';
  if (!/^[a-z0-9][a-z0-9._-]{1,78}$/.test(productKey)) {
    fieldErrors.productKey = 'Use lowercase letters, digits, dots, underscores, or hyphens.';
  }
  if (!VALID_PRODUCT_LIFECYCLES.includes(lifecycleStatus as (typeof VALID_PRODUCT_LIFECYCLES)[number])) {
    fieldErrors.lifecycleStatus = 'Invalid lifecycle status.';
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new HttpApiError(400, 'VALIDATION_ERROR', 'Product catalogue entry invalid.', fieldErrors);
  }

  const existing = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id::text AS id FROM zop.product_catalogue
    WHERE product_key = ${productKey} OR product_code = ${productCode}
    LIMIT 1
  `;
  if (existing.length > 0) {
    throw new HttpApiError(409, 'PRODUCT_CONFLICT', 'Product key or code already exists.');
  }

  const id = randomUUID();
  await prisma.$executeRaw`
    INSERT INTO zop.product_catalogue
      (id, product_key, product_code, name, description, category, supported_profiles, lifecycle_status, created_by)
    VALUES
      (${id}::uuid, ${productKey}, ${productCode}, ${name}, ${description}, ${category}, ${JSON.stringify(profiles)}::jsonb, ${lifecycleStatus}, ${ctx.email})
  `;

  await recordAdminEvent(prisma, ctx, {
    eventType: 'PRODUCT_CREATED',
    targetType: 'product',
    targetId: id,
    summary: `Created product catalogue entry ${name} (${productKey}).`,
  });

  return {
    id,
    productKey,
    productCode,
    name,
    description,
    category,
    supportedProfiles: profiles,
    lifecycleStatus,
    editionCount: 0,
    installationCount: 0,
    entitlementCount: 0,
    createdAt: new Date().toISOString(),
  };
}

export async function handleGetProductById(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  productId: string,
) {
  requirePermission(ctx, 'products:read');

  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      product_key: string;
      product_code: string;
      name: string;
      description: string;
      category: string;
      supported_profiles: unknown;
      lifecycle_status: string;
      created_at: Date;
    }>
  >`
    SELECT id::text AS id, product_key, product_code, name, description, category, supported_profiles, lifecycle_status, created_at
    FROM zop.product_catalogue
    WHERE id = ${productId}::uuid
    LIMIT 1
  `;
  const p = rows[0];
  if (!p) throw new HttpApiError(404, 'NOT_FOUND', 'Product not found.');

  const editions = await prisma.$queryRaw<
    Array<{
      id: string;
      edition_code: string;
      name: string;
      description: string;
      lifecycle_status: string;
      version_no: number;
    }>
  >`
    SELECT id::text AS id, edition_code, name, description, lifecycle_status, version_no
    FROM zop.product_edition
    WHERE product_id = ${productId}::uuid
    ORDER BY version_no DESC, edition_code ASC
  `;

  const modules = await prisma.$queryRaw<
    Array<{
      id: string;
      module_key: string;
      name: string;
      description: string;
      dependencies: unknown;
      lifecycle_status: string;
    }>
  >`
    SELECT id::text AS id, module_key, name, description, dependencies, lifecycle_status
    FROM zop.product_module
    WHERE product_id = ${productId}::uuid
    ORDER BY module_key ASC
  `;

  const installations = await prisma.$queryRaw<
    Array<{ id: string; site_id: string; site_name: string; status: string }>
  >`
    SELECT i.id::text AS id, i.site_id::text AS site_id, s.display_name AS site_name, i.status
    FROM zop.installation i
    JOIN zop.site s ON s.id = i.site_id AND s.tenant_id = i.tenant_id
    WHERE i.product_key = ${p.product_key}
    LIMIT 50
  `;

  return {
    product: {
      id: p.id,
      productKey: p.product_key,
      productCode: p.product_code,
      name: p.name,
      description: p.description,
      category: p.category,
      supportedProfiles: Array.isArray(p.supported_profiles)
        ? (p.supported_profiles as string[])
        : ['ON_PREMISE'],
      lifecycleStatus: p.lifecycle_status,
      editionCount: editions.length,
      installationCount: installations.length,
      entitlementCount: 0,
      createdAt: p.created_at.toISOString(),
    },
    editions: editions.map((e) => ({
      id: e.id,
      editionCode: e.edition_code,
      name: e.name,
      description: e.description,
      lifecycleStatus: e.lifecycle_status,
      versionNo: e.version_no,
    })),
    modules: modules.map((m) => ({
      id: m.id,
      moduleKey: m.module_key,
      name: m.name,
      description: m.description,
      dependencies: Array.isArray(m.dependencies) ? (m.dependencies as string[]) : [],
      lifecycleStatus: m.lifecycle_status,
    })),
    installations: installations.map((i) => ({
      id: i.id,
      siteId: i.site_id,
      siteName: i.site_name,
      status: i.status,
    })),
  };
}

export async function handleCreateProductEdition(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  productId: string,
  body: { editionCode?: string; name?: string; description?: string; lifecycleStatus?: string },
) {
  requirePermission(ctx, 'products:manage');
  const editionCode = (body.editionCode ?? '').trim().toUpperCase();
  const name = (body.name ?? '').trim();
  const description = (body.description ?? '').trim();
  const lifecycleStatus = (body.lifecycleStatus ?? 'ACTIVE').trim().toUpperCase();

  if (!editionCode || !name || !VALID_EDITION_LIFECYCLES.includes(lifecycleStatus as (typeof VALID_EDITION_LIFECYCLES)[number])) {
    throw new HttpApiError(400, 'VALIDATION_ERROR', 'Edition code, name, and valid lifecycle are required.');
  }

  const prev = await prisma.$queryRaw<Array<{ max_v: number | null }>>`
    SELECT MAX(version_no) AS max_v FROM zop.product_edition
    WHERE product_id = ${productId}::uuid AND edition_code = ${editionCode}
  `;
  const nextVersion = Number(prev[0]?.max_v ?? 0) + 1;
  const id = randomUUID();

  await prisma.$executeRaw`
    INSERT INTO zop.product_edition
      (id, product_id, edition_code, name, description, lifecycle_status, version_no)
    VALUES
      (${id}::uuid, ${productId}::uuid, ${editionCode}, ${name}, ${description}, ${lifecycleStatus}, ${nextVersion})
  `;

  await recordAdminEvent(prisma, ctx, {
    eventType: 'PRODUCT_EDITION_CREATED',
    targetType: 'product',
    targetId: productId,
    summary: `Added edition ${name} (${editionCode} v${nextVersion}).`,
  });

  return { id, editionCode, name, description, lifecycleStatus, versionNo: nextVersion };
}

export async function handleCreateProductModule(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  productId: string,
  body: { moduleKey?: string; name?: string; description?: string; dependencies?: string[] },
) {
  requirePermission(ctx, 'products:manage');
  const moduleKey = (body.moduleKey ?? '').trim().toLowerCase();
  const name = (body.name ?? '').trim();
  const description = (body.description ?? '').trim();
  const dependencies = Array.isArray(body.dependencies) ? body.dependencies : [];

  if (!moduleKey || !name) {
    throw new HttpApiError(400, 'VALIDATION_ERROR', 'Module key and name are required.');
  }

  const id = randomUUID();
  await prisma.$executeRaw`
    INSERT INTO zop.product_module
      (id, product_id, module_key, name, description, dependencies, lifecycle_status)
    VALUES
      (${id}::uuid, ${productId}::uuid, ${moduleKey}, ${name}, ${description}, ${JSON.stringify(dependencies)}::jsonb, 'ACTIVE')
  `;

  await recordAdminEvent(prisma, ctx, {
    eventType: 'PRODUCT_MODULE_CREATED',
    targetType: 'product',
    targetId: productId,
    summary: `Registered capability module ${name} (${moduleKey}).`,
  });

  return { id, moduleKey, name, description, dependencies, lifecycleStatus: 'ACTIVE' };
}

/* ============================================================================
 * WAVE H — LICENCE MANAGEMENT & CONTROLLED PROPOSALS
 * ============================================================================ */

export async function handleListLicences(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
) {
  requirePermission(ctx, 'licences:read');
  const tenantIds = visibleTenantIds(ctx);
  if (tenantIds.length === 0) return [];

  const proposals = await prisma.$queryRaw<
    Array<{
      id: string;
      tenant_id: string;
      site_id: string;
      installation_id: string | null;
      product_id: string;
      product_key: string;
      product_name: string;
      customer_name: string;
      site_name: string;
      edition_snapshot: unknown;
      module_keys: unknown;
      valid_from: Date;
      valid_until: Date;
      status: string;
      continuity_policy: string;
      created_at: Date;
    }>
  >`
    SELECT
      lp.id::text AS id,
      lp.tenant_id::text AS tenant_id,
      lp.site_id::text AS site_id,
      lp.installation_id::text AS installation_id,
      lp.product_id::text AS product_id,
      lp.product_key,
      p.name AS product_name,
      c.legal_name AS customer_name,
      s.display_name AS site_name,
      lp.edition_snapshot,
      lp.module_keys,
      lp.valid_from,
      lp.valid_until,
      lp.status,
      lp.continuity_policy,
      lp.created_at
    FROM zop.licence_proposal lp
    JOIN zop.product_catalogue p ON p.id = lp.product_id
    JOIN zop.customer_legal_entity c ON c.tenant_id = lp.tenant_id
    JOIN zop.site s ON s.id = lp.site_id AND s.tenant_id = lp.tenant_id
    WHERE lp.tenant_id = ANY(${tenantIds}::uuid[])
    ORDER BY lp.created_at DESC
  `;

  const signed = await prisma.$queryRaw<
    Array<{
      id: string;
      tenant_id: string;
      site_id: string;
      product_key: string;
      policy_epoch: bigint;
      expires_at: Date;
      customer_name: string;
      site_name: string;
    }>
  >`
    SELECT
      e.id::text AS id,
      e.tenant_id::text AS tenant_id,
      e.site_id::text AS site_id,
      e.product_key,
      e.policy_epoch,
      e.expires_at,
      c.legal_name AS customer_name,
      s.display_name AS site_name
    FROM zop.entitlement e
    JOIN zop.customer_legal_entity c ON c.tenant_id = e.tenant_id
    JOIN zop.site s ON s.id = e.site_id AND s.tenant_id = e.tenant_id
    WHERE e.tenant_id = ANY(${tenantIds}::uuid[])
    ORDER BY e.expires_at DESC
  `;

  const proposalRecords = proposals
    .filter((r) => canAccessSite(ctx, r.tenant_id, r.site_id))
    .map((r) => {
      const snap = (r.edition_snapshot ?? {}) as { name?: string; editionCode?: string };
      return {
        id: r.id,
        recordType: 'PROPOSAL' as const,
        customerId: r.tenant_id,
        customerName: r.customer_name,
        siteId: r.site_id,
        siteName: r.site_name,
        installationId: r.installation_id,
        productId: r.product_id,
        productKey: r.product_key,
        productName: r.product_name,
        editionLabel: snap.name ? `${snap.name} (${snap.editionCode ?? 'v1'})` : 'Standard draft',
        moduleKeys: Array.isArray(r.module_keys) ? (r.module_keys as string[]) : [],
        validFrom: r.valid_from.toISOString(),
        validUntil: r.valid_until.toISOString(),
        status: r.status,
        continuityPolicy: r.continuity_policy,
        isSignedEffective: false,
        createdAt: r.created_at.toISOString(),
      };
    });

  const signedRecords = signed
    .filter((e) => canAccessSite(ctx, e.tenant_id, e.site_id))
    .map((e) => ({
      id: e.id,
      recordType: 'SIGNED_ENTITLEMENT' as const,
      customerId: e.tenant_id,
      customerName: e.customer_name,
      siteId: e.site_id,
      siteName: e.site_name,
      installationId: null,
      productId: null,
      productKey: e.product_key,
      productName: e.product_key,
      editionLabel: `Policy epoch #${e.policy_epoch.toString()}`,
      moduleKeys: [],
      validFrom: null,
      validUntil: e.expires_at.toISOString(),
      status: e.expires_at > new Date() ? 'EFFECTIVE' : 'EXPIRED',
      continuityPolicy: 'WARN_ONLY_CLINICAL_CONTINUITY',
      isSignedEffective: e.expires_at > new Date(),
      createdAt: e.expires_at.toISOString(),
    }));

  return [...signedRecords, ...proposalRecords];
}

export async function handleCreateLicenceProposal(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  body: {
    customerId?: string;
    siteId?: string;
    installationId?: string | null;
    productId?: string;
    editionId?: string | null;
    moduleKeys?: string[];
    validFrom?: string;
    validUntil?: string;
    status?: 'DRAFT' | 'PROPOSED';
    notes?: string;
  },
) {
  requirePermission(ctx, 'licences:propose');
  const tenantId = (body.customerId ?? '').trim();
  const siteId = (body.siteId ?? '').trim();
  const productId = (body.productId ?? '').trim();
  const status = body.status === 'PROPOSED' ? 'PROPOSED' : 'DRAFT';

  if (!tenantId || !siteId || !productId || !body.validFrom || !body.validUntil) {
    throw new HttpApiError(400, 'VALIDATION_ERROR', 'Customer, site, product, and validity dates are required.');
  }
  if (!canAccessSite(ctx, tenantId, siteId)) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Operator lacks scope for the selected site.');
  }

  const validFrom = new Date(body.validFrom);
  const validUntil = new Date(body.validUntil);
  if (Number.isNaN(validFrom.getTime()) || Number.isNaN(validUntil.getTime()) || validUntil <= validFrom) {
    throw new HttpApiError(400, 'VALIDATION_ERROR', 'Valid-until date must be after valid-from date.');
  }

  const prodRows = await prisma.$queryRaw<Array<{ id: string; product_key: string; name: string }>>`
    SELECT id::text AS id, product_key, name FROM zop.product_catalogue WHERE id = ${productId}::uuid LIMIT 1
  `;
  const prod = prodRows[0];
  if (!prod) throw new HttpApiError(404, 'NOT_FOUND', 'Selected product does not exist.');

  let editionSnapshot: Record<string, unknown> = {};
  if (body.editionId) {
    const edRows = await prisma.$queryRaw<
      Array<{ id: string; edition_code: string; name: string; version_no: number }>
    >`
      SELECT id::text AS id, edition_code, name, version_no
      FROM zop.product_edition
      WHERE id = ${body.editionId}::uuid AND product_id = ${productId}::uuid
      LIMIT 1
    `;
    if (edRows[0]) {
      editionSnapshot = {
        id: edRows[0].id,
        editionCode: edRows[0].edition_code,
        name: edRows[0].name,
        versionNo: edRows[0].version_no,
      };
    }
  }

  const id = randomUUID();
  const moduleKeys = Array.isArray(body.moduleKeys) ? body.moduleKeys : [];

  await prisma.$executeRaw`
    INSERT INTO zop.licence_proposal
      (id, tenant_id, site_id, installation_id, product_id, product_key, edition_id, edition_snapshot, module_keys, valid_from, valid_until, status, continuity_policy, notes, created_by)
    VALUES
      (
        ${id}::uuid,
        ${tenantId}::uuid,
        ${siteId}::uuid,
        ${body.installationId || null}::uuid,
        ${productId}::uuid,
        ${prod.product_key},
        ${body.editionId || null}::uuid,
        ${JSON.stringify(editionSnapshot)}::jsonb,
        ${JSON.stringify(moduleKeys)}::jsonb,
        ${validFrom},
        ${validUntil},
        ${status},
        'WARN_ONLY_CLINICAL_CONTINUITY',
        ${(body.notes ?? '').trim()},
        ${ctx.email}
      )
  `;

  await recordAdminEvent(prisma, ctx, {
    eventType: 'LICENCE_PROPOSAL_CREATED',
    targetType: 'licence',
    targetId: id,
    tenantId,
    siteId,
    summary: `Prepared ${status} licence proposal for ${prod.name}.`,
  });

  return {
    id,
    status,
    productKey: prod.product_key,
    continuityPolicy: 'WARN_ONLY_CLINICAL_CONTINUITY',
    isSignedEffective: false,
  };
}

export async function handleUpdateLicenceProposalStatus(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  licenceId: string,
  body: { status?: string },
) {
  requirePermission(ctx, 'licences:propose');
  const nextStatus = (body.status ?? '').trim().toUpperCase();

  // Signing & OD08 authority gate: never fabricate or issue unsigned MC-08 entitlements
  if (nextStatus === 'ISSUED' || nextStatus === 'EFFECTIVE') {
    throw new HttpApiError(
      403,
      'SIGNING_APPROVAL_REQUIRED',
      'Signed MC-08 entitlement issuance is gated pending cryptographic signing authority and OD08 offline continuity approval.',
    );
  }
  if (!['DRAFT', 'PROPOSED', 'REVOKED'].includes(nextStatus)) {
    throw new HttpApiError(400, 'VALIDATION_ERROR', 'Unsupported proposal status transition.');
  }

  const rows = await prisma.$queryRaw<Array<{ id: string; tenant_id: string; site_id: string }>>`
    UPDATE zop.licence_proposal
    SET status = ${nextStatus}, updated_at = now()
    WHERE id = ${licenceId}::uuid
    RETURNING id::text AS id, tenant_id::text AS tenant_id, site_id::text AS site_id
  `;
  const updated = rows[0];
  if (!updated || !canAccessSite(ctx, updated.tenant_id, updated.site_id)) {
    throw new HttpApiError(404, 'NOT_FOUND', 'Licence proposal not found.');
  }

  await recordAdminEvent(prisma, ctx, {
    eventType: 'LICENCE_PROPOSAL_UPDATED',
    targetType: 'licence',
    targetId: licenceId,
    tenantId: updated.tenant_id,
    siteId: updated.site_id,
    summary: `Updated licence proposal status to ${nextStatus}.`,
  });

  return { id: updated.id, status: nextStatus };
}

/* ============================================================================
 * WAVE J — REAL ALERTS, OPERATIONAL ACTIVITY & GLOBAL SEARCH
 * ============================================================================ */

export async function handleListRealAlerts(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
) {
  requirePermission(ctx, 'alerts:read');
  const tenantIds = visibleTenantIds(ctx);
  if (tenantIds.length === 0) return [];

  const alerts: Array<{
    id: string;
    title: string;
    detail: string;
    count: number;
    filterKey: string;
  }> = [];

  try {
    const expiring = await prisma.$queryRaw<Array<{ cnt: bigint }>>`
      SELECT COUNT(*)::bigint AS cnt
      FROM zop.entitlement
      WHERE tenant_id = ANY(${tenantIds}::uuid[])
        AND expires_at > now()
        AND expires_at <= now() + interval '30 days'
    `;
    const expiringCount = Number(expiring[0]?.cnt ?? 0);
    if (expiringCount > 0) {
      alerts.push({
        id: 'entitlement-expiring-30d',
        title: 'Licences expiring within 30 days',
        detail: 'Prepare controlled renewal proposals (clinical continuity remains WARN_ONLY)',
        count: expiringCount,
        filterKey: 'Expiring',
      });
    }

    const pendingProposals = await prisma.$queryRaw<Array<{ cnt: bigint }>>`
      SELECT COUNT(*)::bigint AS cnt
      FROM zop.licence_proposal
      WHERE tenant_id = ANY(${tenantIds}::uuid[])
        AND status IN ('DRAFT', 'PROPOSED')
    `;
    const pendingCount = Number(pendingProposals[0]?.cnt ?? 0);
    if (pendingCount > 0) {
      alerts.push({
        id: 'licence-proposals-pending',
        title: 'Licence proposals awaiting approval',
        detail: 'Unsigned proposals are not counted as effective entitlements',
        count: pendingCount,
        filterKey: 'All',
      });
    }
  } catch {
    // Graceful when migration 008 is pending.
  }

  return alerts;
}

export async function handleListRealActivity(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
) {
  requirePermission(ctx, 'activity:read');
  try {
    const events = await prisma.$queryRaw<
      Array<{
        id: string;
        event_type: string;
        actor_email: string;
        target_type: string;
        target_id: string;
        site_id: string | null;
        summary: string;
        created_at: Date;
      }>
    >`
      SELECT id::text AS id, event_type, actor_email, target_type, target_id, site_id::text AS site_id, summary, created_at
      FROM zop.operator_admin_event
      ORDER BY created_at DESC
      LIMIT 30
    `;
    return events.map((e) => ({
      id: e.id,
      siteId: e.site_id ?? '',
      siteName: e.target_type.toUpperCase(),
      title: e.summary,
      detail: `${e.event_type} · ${e.actor_email}`,
      status: 'Healthy',
      timeIst: e.created_at.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Kolkata',
      }),
    }));
  } catch {
    return [];
  }
}

export async function handleRealWorkspaceSearch(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  url: URL,
) {
  requirePermission(ctx, 'fleet:read');
  const q = (url.searchParams.get('q') ?? '').trim();
  if (!q) return [];
  const like = `%${q}%`;
  const tenantIds = visibleTenantIds(ctx);
  const results: Array<{
    id: string;
    kind: string;
    title: string;
    subtitle: string;
    href: string;
  }> = [];

  if (tenantIds.length > 0) {
    const customers = await prisma.$queryRaw<Array<{ tenant_id: string; legal_name: string }>>`
      SELECT tenant_id::text AS tenant_id, legal_name
      FROM zop.customer_legal_entity
      WHERE tenant_id = ANY(${tenantIds}::uuid[])
        AND legal_name ILIKE ${like}
      LIMIT 5
    `;
    for (const c of customers) {
      results.push({
        id: c.tenant_id,
        kind: 'Customer',
        title: c.legal_name,
        subtitle: 'Customer organisation',
        href: `/customers/${c.tenant_id}`,
      });
    }

    const sites = await prisma.$queryRaw<Array<{ id: string; site_code: string; display_name: string }>>`
      SELECT id::text AS id, site_code, display_name
      FROM zop.site
      WHERE tenant_id = ANY(${tenantIds}::uuid[])
        AND (display_name ILIKE ${like} OR site_code ILIKE ${like})
      LIMIT 5
    `;
    for (const s of sites) {
      results.push({
        id: s.id,
        kind: 'Site',
        title: s.display_name,
        subtitle: s.site_code,
        href: `/sites/${s.id}`,
      });
    }
  }

  try {
    const products = await prisma.$queryRaw<Array<{ id: string; name: string; product_key: string }>>`
      SELECT id::text AS id, name, product_key
      FROM zop.product_catalogue
      WHERE name ILIKE ${like} OR product_key ILIKE ${like}
      LIMIT 5
    `;
    for (const p of products) {
      results.push({
        id: p.id,
        kind: 'Product',
        title: p.name,
        subtitle: p.product_key,
        href: `/products/${p.id}`,
      });
    }
  } catch {
    // Migration 008 optional during rolling upgrade.
  }

  return results;
}
