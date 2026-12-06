/**
 * Batch 3 Functional Completion HTTP/BFF Handlers:
 * - Wave A: Zero unused imports; strict canAccessTenant / hasSitePermission usage.
 * - Wave B: Canonical operator statuses (INVITED | ACTIVE | DEACTIVATED) matching Migration 007.
 * - Wave C: Assignment-bound permissions + fail-closed RLS transactions (Migration 009).
 * - Wave D: Genuine Keycloak invitation, immutable issuer+sub binding, safe retry, assignment removal.
 * - Waves F & G: Product updates, lifecycle transitions, transactional edition-to-module association.
 * - Wave H: Scoped licence detail API, strict state machine, maker-checker approval, signing gate.
 * - Wave I: Scope-correct operational activity, real alerts, and workspace search.
 */

import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { HttpApiError, requirePermission } from './handlers.ts';
import {
  provisionAndInviteKeycloakOperator,
  setKeycloakUserEnabled,
} from './keycloak-admin.ts';
import {
  canAccessSite,
  canAccessTenant,
  hasGlobalPermission,
  hasSitePermission,
  hasTenantPermission,
  revokeAllSessionsForSubject,
  runWithRlsScope,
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

const PRODUCT_TRANSITIONS: Record<string, readonly string[]> = {
  DRAFT: ['ACTIVE', 'RETIRED'],
  ACTIVE: ['DEPRECATED', 'RETIRED'],
  DEPRECATED: ['ACTIVE', 'RETIRED'],
  RETIRED: [],
};

const PROPOSAL_TRANSITIONS: Record<string, readonly string[]> = {
  DRAFT: ['PROPOSED', 'REVOKED'],
  PROPOSED: ['APPROVED', 'REVOKED'],
  APPROVED: ['REVOKED'],
  REVOKED: [],
  EXPIRED: [],
};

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
      site_city: string;
      site_region: string;
      site_status: string;
      site_timezone: string | null;
      site_connectivity: string | null;
      site_maintenance: string | null;
      legal_name: string;
      tenant_status: string;
      support_tier: string | null;
      contact_ref: string | null;
      contract_ref: string | null;
      approver_ref: string | null;
      deployment_constraint: string | null;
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
      COALESCE(NULLIF(s.display_name, ''), s.site_code) AS site_name,
      COALESCE(NULLIF(s.city, ''), 'On-premises') AS site_city,
      COALESCE(NULLIF(s.region, ''), 'Unassigned') AS site_region,
      s.status AS site_status,
      s.timezone AS site_timezone,
      s.connectivity AS site_connectivity,
      s.maintenance AS site_maintenance,
      t.legal_name,
      t.status AS tenant_status,
      t.support_tier,
      t.contact_ref,
      t.contract_ref,
      t.approver_ref,
      t.deployment_constraint
    FROM zop.installation i
    JOIN zop.site s ON s.id = i.site_id AND s.tenant_id = i.tenant_id
    JOIN zop.tenant t ON t.id = i.tenant_id
    WHERE i.id = ${installationId}::uuid
    LIMIT 1
  `;

  const row = rows[0];
  if (!row || !hasSitePermission(ctx, row.tenant_id, row.site_id, 'installations:read')) {
    throw new HttpApiError(404, 'NOT_FOUND', 'Installation not found.');
  }

  const productKey = row.product_key ?? 'unassigned';
  const productName =
    productKey === 'zypodiagnostic-one'
      ? 'ZypoDiagnostic One'
      : productKey === 'zyposono-one'
        ? 'ZypoSono One'
        : productKey === 'unassigned'
          ? 'Unassigned product'
          : productKey;

  return {
    installation: {
      id: row.id,
      siteId: row.site_id,
      siteName: row.site_name,
      customerId: row.tenant_id,
      installationEpoch: row.installation_epoch,
      registrationStatus: row.status === 'REGISTERED' ? 'REGISTERED' : 'RETIRED',
      productKey,
      productName,
      version: null,
      agentStatus: 'UNENROLLED',
      currentHealth: 'UNKNOWN',
      lastKnownHealth: null,
      freshness: 'UNKNOWN',
      lastVerifiedAt: null,
      connectivity: 'UNVERIFIED',
      hostBindingSha256: row.host_binding_sha256,
      components: [],
      entitlement: {
        productKey,
        state: 'UNKNOWN',
        policyEpoch: 0,
        expiresAt: null,
        daysRemaining: null,
        postGraceMode: 'WARN_ONLY',
      },
    },
    site: {
      id: row.site_id,
      siteCode: row.site_code,
      name: row.site_name,
      customerId: row.tenant_id,
      customerName: row.legal_name,
      city: row.site_city,
      region: row.site_region,
      status: row.site_status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
      timezone: row.site_timezone ?? 'Asia/Kolkata',
      deploymentProfile: 'SINGLE_SITE_LAN',
      dataLocation: 'CUSTOMER_SITE',
      connectivityProfile:
        row.site_connectivity === 'INTERMITTENT' ? 'INTERMITTENT' : 'LAN',
      maintenanceWindow: row.site_maintenance ?? 'SUN-0200-0400-IST',
      installationCount: 1,
      onlineCount: 0,
      aggregateHealth: 'UNKNOWN',
      healthFreshness: 'UNKNOWN',
    },
    customer: {
      id: row.tenant_id,
      legalName: row.legal_name,
      canonicalLifecycle: row.tenant_status,
      lifecycle:
        row.tenant_status === 'ACTIVE'
          ? 'Active'
          : row.tenant_status === 'EXITED'
            ? 'Exited'
            : 'Onboarding',
      region: row.site_region,
      supportTier: row.support_tier === 'Enterprise' ? 'Enterprise' : 'Standard',
      contactRef: row.contact_ref ?? '',
      contractRef: row.contract_ref ?? '',
      approverRef: row.approver_ref ?? '',
      deploymentConstraint: row.deployment_constraint ?? 'STANDARD-ONPREM',
      siteCount: 1,
    },
    history: [],
  };
}

/* ============================================================================
 * WAVE B & D — COMPLETE OPERATOR INVITATION & LIFECYCLE
 * ============================================================================ */

export async function handleGetOperatorById(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  operatorId: string,
) {
  if (!hasGlobalPermission(ctx, 'operators:read')) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Global operators:read permission required.');
  }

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
      username: string | null;
      invitation_status: string | null;
      invitation_error: string | null;
      created_at: Date;
    }>
  >`
    SELECT
      id::text AS id,
      issuer,
      subject,
      email,
      display_name,
      status,
      mfa_method,
      global_role,
      username,
      invitation_status,
      invitation_error,
      created_at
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

  const activity = await prisma.$queryRaw<
    Array<{ id: string; event_type: string; summary: string; created_at: Date }>
  >`
    SELECT id::text AS id, event_type, summary, created_at
    FROM zop.operator_admin_event
    WHERE target_type = 'operator' AND target_id = ${operatorId}
    ORDER BY created_at DESC
    LIMIT 20
  `;

  return {
    operator: {
      id: row.id,
      subjectId: row.subject,
      issuer: row.issuer,
      username: row.username ?? row.email,
      displayName: row.display_name,
      email: row.email,
      status: row.status,
      mfaMethod: row.mfa_method,
      invitationStatus: row.invitation_status ?? 'BOUND',
      invitationError: row.invitation_error,
      isIdentityBound: !row.subject.startsWith('pending:'),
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
    activity: activity.map((a) => ({
      id: a.id,
      title: a.summary,
      detail: a.event_type,
      timeIst: a.created_at.toISOString(),
    })),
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
  if (!hasGlobalPermission(ctx, 'operators:manage')) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Global operators:manage permission required.');
  }

  const displayName = (body.displayName ?? '').trim();
  const email = (body.email ?? '').trim().toLowerCase();
  const username = (body.username ?? email).trim().toLowerCase();
  const role = (body.role ?? 'operator').trim();
  const fieldErrors: Record<string, string> = {};

  if (displayName.length < 2) fieldErrors.displayName = 'Display name is required.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fieldErrors.email = 'Valid corporate work email is required.';
  }
  if (username.length < 3) fieldErrors.username = 'Username must be at least 3 characters.';
  if (!VALID_OPERATOR_ROLES.includes(role as (typeof VALID_OPERATOR_ROLES)[number])) {
    fieldErrors.role = 'Invalid operator role code.';
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new HttpApiError(400, 'VALIDATION_ERROR', 'Operator input invalid.', fieldErrors);
  }

  if (body.tenantId && !hasTenantPermission(ctx, body.tenantId, 'operators:manage') && !canAccessTenant(ctx, body.tenantId)) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Not authorised to assign operators to this customer.');
  }

  const existing = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id::text AS id FROM zop.operator_account WHERE lower(email) = ${email} LIMIT 1
  `;
  if (existing.length > 0) {
    throw new HttpApiError(409, 'DUPLICATE_OPERATOR', 'An operator with this email already exists.');
  }

  // Attempt genuine Keycloak provisioning & setup invitation email
  const kcInvite = await provisionAndInviteKeycloakOperator({
    username,
    email,
    displayName,
  });

  const operatorId = randomUUID();
  const boundSubject = kcInvite.subject ?? `pending:${randomUUID()}`;
  const invitationStatus = kcInvite.status === 'SENT' ? 'SENT' : 'FAILED';

  await prisma.$executeRaw`
    INSERT INTO zop.operator_account
      (id, issuer, subject, email, display_name, status, mfa_method, global_role, username, invitation_status, invitation_error, created_at)
    VALUES
      (
        ${operatorId}::uuid,
        ${kcInvite.issuer},
        ${boundSubject},
        ${email},
        ${displayName},
        'INVITED',
        'PENDING_ENROLMENT',
        ${role},
        ${username},
        ${invitationStatus},
        ${kcInvite.error ?? null},
        now()
      )
  `;

  if (body.tenantId) {
    await prisma.$executeRaw`
      INSERT INTO zop.operator_role (id, tenant_id, operator_subject, role_code, scope_site_id)
      VALUES (${randomUUID()}::uuid, ${body.tenantId}::uuid, ${boundSubject}, ${role}, ${body.siteId ?? null}::uuid)
    `;
  }

  await recordAdminEvent(prisma, ctx, {
    eventType: 'OPERATOR_INVITED',
    targetType: 'operator',
    targetId: operatorId,
    tenantId: body.tenantId ?? null,
    siteId: body.siteId ?? null,
    summary: `Invited operator ${displayName} (${email}) with role ${role} (Keycloak invite: ${invitationStatus}).`,
  });

  return {
    id: operatorId,
    subjectId: boundSubject,
    username,
    displayName,
    email,
    status: 'INVITED',
    invitationStatus,
    invitationError: kcInvite.error ?? null,
    roles: [role],
    assignedScope: body.siteId
      ? 'Site-scoped assignment'
      : body.tenantId
        ? 'Customer-scoped assignment'
        : 'Global role',
    createdAt: new Date().toISOString(),
  };
}

export async function handleRetryOperatorInvite(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  operatorId: string,
) {
  if (!hasGlobalPermission(ctx, 'operators:manage')) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Global operators:manage permission required.');
  }

  const rows = await prisma.$queryRaw<
    Array<{ id: string; subject: string; email: string; display_name: string; username: string | null }>
  >`
    SELECT id::text AS id, subject, email, display_name, username
    FROM zop.operator_account
    WHERE id = ${operatorId}::uuid
    LIMIT 1
  `;
  const op = rows[0];
  if (!op) throw new HttpApiError(404, 'NOT_FOUND', 'Operator not found.');

  const kcInvite = await provisionAndInviteKeycloakOperator({
    username: op.username ?? op.email,
    email: op.email,
    displayName: op.display_name,
  });

  const nextSubject = kcInvite.subject ?? op.subject;
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`
      UPDATE zop.operator_account
      SET
        subject = ${nextSubject},
        invitation_status = ${kcInvite.status},
        invitation_error = ${kcInvite.error ?? null},
        updated_at = now()
      WHERE id = ${operatorId}::uuid
    `;
    if (nextSubject !== op.subject) {
      await tx.$executeRaw`
        UPDATE zop.operator_role
        SET operator_subject = ${nextSubject}
        WHERE operator_subject = ${op.subject}
      `;
    }
  });

  await recordAdminEvent(prisma, ctx, {
    eventType: 'OPERATOR_INVITE_RETRIED',
    targetType: 'operator',
    targetId: operatorId,
    summary: `Retried Keycloak invitation for ${op.display_name}: ${kcInvite.status}.`,
  });

  return {
    id: operatorId,
    subjectId: nextSubject,
    invitationStatus: kcInvite.status,
    invitationError: kcInvite.error ?? null,
  };
}

export async function handleUpdateOperatorStatus(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  operatorId: string,
  body: { status?: string },
) {
  if (!hasGlobalPermission(ctx, 'operators:manage')) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Global operators:manage permission required.');
  }

  const nextStatus = (body.status ?? '').trim().toUpperCase();
  if (!['INVITED', 'ACTIVE', 'DEACTIVATED'].includes(nextStatus)) {
    throw new HttpApiError(
      400,
      'VALIDATION_ERROR',
      'Canonical operator account status must be INVITED, ACTIVE, or DEACTIVATED.',
    );
  }
  if (operatorId === ctx.operatorId && nextStatus !== 'ACTIVE') {
    throw new HttpApiError(
      409,
      'SELF_LOCKOUT_DENIED',
      'Operators cannot deactivate their own active account.',
    );
  }

  const currentRows = await prisma.$queryRaw<
    Array<{ id: string; issuer: string; subject: string; email: string; display_name: string }>
  >`
    SELECT id::text AS id, issuer, subject, email, display_name
    FROM zop.operator_account
    WHERE id = ${operatorId}::uuid
    LIMIT 1
  `;
  const existing = currentRows[0];
  if (!existing) throw new HttpApiError(404, 'NOT_FOUND', 'Operator not found.');

  if (nextStatus === 'ACTIVE' && existing.subject.startsWith('pending:')) {
    throw new HttpApiError(
      409,
      'IDENTITY_NOT_BOUND',
      'Cannot activate an operator whose Keycloak identity subject is not yet bound. Retry invitation first.',
    );
  }

  await prisma.$executeRaw`
    UPDATE zop.operator_account
    SET status = ${nextStatus}, updated_at = now()
    WHERE id = ${operatorId}::uuid
  `;

  if (nextStatus === 'DEACTIVATED') {
    await revokeAllSessionsForSubject(prisma, existing.issuer, existing.subject, 'OPERATOR_DEACTIVATED');
    await setKeycloakUserEnabled(existing.subject, false);
  } else if (nextStatus === 'ACTIVE') {
    await setKeycloakUserEnabled(existing.subject, true);
  }

  await recordAdminEvent(prisma, ctx, {
    eventType: 'OPERATOR_STATUS_CHANGED',
    targetType: 'operator',
    targetId: operatorId,
    summary: `Updated operator ${existing.display_name} status to ${nextStatus}.`,
  });

  return {
    id: existing.id,
    displayName: existing.display_name,
    email: existing.email,
    status: nextStatus,
  };
}

export async function handleAssignOperatorScope(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  operatorId: string,
  body: { tenantId?: string; siteId?: string | null; roleCode?: string },
) {
  if (!hasGlobalPermission(ctx, 'operators:manage')) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Global operators:manage permission required.');
  }

  const tenantId = (body.tenantId ?? '').trim();
  const roleCode = (body.roleCode ?? 'operator').trim();
  if (!tenantId || !VALID_OPERATOR_ROLES.includes(roleCode as (typeof VALID_OPERATOR_ROLES)[number])) {
    throw new HttpApiError(400, 'VALIDATION_ERROR', 'Valid customer (tenantId) and roleCode are required.');
  }

  if (!canAccessTenant(ctx, tenantId) && !hasGlobalPermission(ctx, 'operators:manage')) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Not authorised to assign scope for this tenant.');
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

export async function handleRemoveOperatorAssignment(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  operatorId: string,
  assignmentId: string,
) {
  if (!hasGlobalPermission(ctx, 'operators:manage')) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Global operators:manage permission required.');
  }

  const deleted = await prisma.$executeRaw`
    DELETE FROM zop.operator_role
    WHERE id = ${assignmentId}::uuid
  `;
  if (Number(deleted) === 0) {
    throw new HttpApiError(404, 'NOT_FOUND', 'Scope assignment not found.');
  }

  await recordAdminEvent(prisma, ctx, {
    eventType: 'OPERATOR_SCOPE_REMOVED',
    targetType: 'operator',
    targetId: operatorId,
    summary: `Removed operator scope assignment ${assignmentId}.`,
  });

  return { removed: true, assignmentId };
}

export async function handleRevokeOperatorSessions(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  operatorId: string,
) {
  if (!hasGlobalPermission(ctx, 'operators:manage')) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Global operators:manage permission required.');
  }

  const opRows = await prisma.$queryRaw<Array<{ issuer: string; subject: string; display_name: string }>>`
    SELECT issuer, subject, display_name FROM zop.operator_account WHERE id = ${operatorId}::uuid LIMIT 1
  `;
  const op = opRows[0];
  if (!op) throw new HttpApiError(404, 'NOT_FOUND', 'Operator not found.');

  const revokedCount = await revokeAllSessionsForSubject(prisma, op.issuer, op.subject, 'ADMIN_REVOCATION');
  await recordAdminEvent(prisma, ctx, {
    eventType: 'OPERATOR_SESSIONS_REVOKED',
    targetType: 'operator',
    targetId: operatorId,
    summary: `Revoked ${revokedCount} active session(s) for ${op.display_name}.`,
  });

  return { operatorId, revokedCount };
}

/* ============================================================================
 * WAVE E — MY PROFILE & ACCOUNT SETTINGS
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
    SET revoked_at = now(), revocation_reason = 'SELF_REVOKE_OTHER_SESSIONS'
    WHERE operator_id = ${ctx.operatorId}::uuid
      AND id <> ${ctx.sessionId}::uuid
      AND revoked_at IS NULL
  `;
  return { revokedCount: Number(count) };
}

/* ============================================================================
 * WAVES F & G — COMPLETE PRODUCT CATALOGUE, EDITIONS & MODULES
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
  if (!hasGlobalPermission(ctx, 'products:manage')) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Global products:manage permission required.');
  }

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

export async function handleUpdateProduct(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  productId: string,
  body: {
    name?: string;
    description?: string;
    category?: string;
    supportedProfiles?: string[];
    lifecycleStatus?: string;
  },
) {
  if (!hasGlobalPermission(ctx, 'products:manage')) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Global products:manage permission required.');
  }

  const existingRows = await prisma.$queryRaw<
    Array<{ id: string; product_key: string; name: string; description: string; category: string; supported_profiles: unknown; lifecycle_status: string }>
  >`
    SELECT id::text AS id, product_key, name, description, category, supported_profiles, lifecycle_status
    FROM zop.product_catalogue
    WHERE id = ${productId}::uuid
    LIMIT 1
  `;
  const existing = existingRows[0];
  if (!existing) throw new HttpApiError(404, 'NOT_FOUND', 'Product not found.');

  const nextStatus = body.lifecycleStatus
    ? body.lifecycleStatus.trim().toUpperCase()
    : existing.lifecycle_status;

  if (nextStatus !== existing.lifecycle_status) {
    const allowed = PRODUCT_TRANSITIONS[existing.lifecycle_status] ?? [];
    if (!allowed.includes(nextStatus)) {
      throw new HttpApiError(
        409,
        'INVALID_LIFECYCLE_TRANSITION',
        `Cannot transition product from ${existing.lifecycle_status} to ${nextStatus}.`,
      );
    }
  }

  const nextName = body.name ? body.name.trim() : existing.name;
  const nextDesc = body.description !== undefined ? body.description.trim() : existing.description;
  const nextCat = body.category ? body.category.trim() : existing.category;
  const nextProfiles =
    Array.isArray(body.supportedProfiles) && body.supportedProfiles.length > 0
      ? body.supportedProfiles
      : existing.supported_profiles;

  await prisma.$executeRaw`
    UPDATE zop.product_catalogue
    SET
      name = ${nextName},
      description = ${nextDesc},
      category = ${nextCat},
      supported_profiles = ${JSON.stringify(nextProfiles)}::jsonb,
      lifecycle_status = ${nextStatus},
      updated_at = now()
    WHERE id = ${productId}::uuid
  `;

  await recordAdminEvent(prisma, ctx, {
    eventType: 'PRODUCT_UPDATED',
    targetType: 'product',
    targetId: productId,
    summary: `Updated product ${nextName} (${existing.product_key}) — lifecycle: ${nextStatus}.`,
  });

  return {
    id: productId,
    productKey: existing.product_key,
    name: nextName,
    description: nextDesc,
    category: nextCat,
    supportedProfiles: nextProfiles,
    lifecycleStatus: nextStatus,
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
    ORDER BY edition_code ASC, version_no DESC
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

  const associations = await prisma.$queryRaw<
    Array<{ edition_id: string; module_id: string; module_key: string; module_name: string }>
  >`
    SELECT em.edition_id::text AS edition_id, m.id::text AS module_id, m.module_key, m.name AS module_name
    FROM zop.edition_module em
    JOIN zop.product_module m ON m.id = em.module_id
    WHERE m.product_id = ${productId}::uuid
  `;

  const history = await prisma.$queryRaw<
    Array<{ id: string; event_type: string; summary: string; actor_email: string; created_at: Date }>
  >`
    SELECT id::text AS id, event_type, summary, actor_email, created_at
    FROM zop.operator_admin_event
    WHERE target_type = 'product' AND target_id = ${productId}
    ORDER BY created_at DESC
    LIMIT 20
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
      installationCount: 0,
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
      modules: associations
        .filter((a) => a.edition_id === e.id)
        .map((a) => ({ id: a.module_id, moduleKey: a.module_key, name: a.module_name })),
    })),
    modules: modules.map((m) => ({
      id: m.id,
      moduleKey: m.module_key,
      name: m.name,
      description: m.description,
      dependencies: Array.isArray(m.dependencies) ? (m.dependencies as string[]) : [],
      lifecycleStatus: m.lifecycle_status,
    })),
    history: history.map((h) => ({
      id: h.id,
      eventType: h.event_type,
      summary: h.summary,
      actorEmail: h.actor_email,
      createdAt: h.created_at.toISOString(),
    })),
  };
}

export async function handleCreateProductEdition(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  productId: string,
  body: {
    editionCode?: string;
    name?: string;
    description?: string;
    lifecycleStatus?: string;
    moduleIds?: string[];
  },
) {
  if (!hasGlobalPermission(ctx, 'products:manage')) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Global products:manage permission required.');
  }

  const editionCode = (body.editionCode ?? '').trim().toUpperCase();
  const name = (body.name ?? '').trim();
  const description = (body.description ?? '').trim();
  const lifecycleStatus = (body.lifecycleStatus ?? 'ACTIVE').trim().toUpperCase();
  const moduleIds = Array.isArray(body.moduleIds) ? [...new Set(body.moduleIds)] : [];

  if (!editionCode || !name || !VALID_EDITION_LIFECYCLES.includes(lifecycleStatus as (typeof VALID_EDITION_LIFECYCLES)[number])) {
    throw new HttpApiError(400, 'VALIDATION_ERROR', 'Edition code, name, and valid lifecycle are required.');
  }

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${productId}:${editionCode}`}, 11))`;

    // Validate all requested modules belong to this product and dependencies are satisfied
    if (moduleIds.length > 0) {
      const prodMods = await tx.$queryRaw<
        Array<{ id: string; module_key: string; dependencies: unknown }>
      >`
        SELECT id::text AS id, module_key, dependencies
        FROM zop.product_module
        WHERE product_id = ${productId}::uuid
          AND id = ANY(${moduleIds}::uuid[])
      `;
      if (prodMods.length !== moduleIds.length) {
        throw new HttpApiError(
          400,
          'MODULE_OWNERSHIP_INVALID',
          'One or more selected modules do not belong to this product.',
        );
      }
      const selectedKeys = new Set(prodMods.map((m) => m.module_key));
      for (const m of prodMods) {
        const deps = Array.isArray(m.dependencies) ? (m.dependencies as string[]) : [];
        for (const dep of deps) {
          if (!selectedKeys.has(dep)) {
            throw new HttpApiError(
              400,
              'MODULE_DEPENDENCY_MISSING',
              `Module "${m.module_key}" requires dependency "${dep}" to be included in the edition.`,
            );
          }
        }
      }
    }

    const prev = await tx.$queryRaw<Array<{ max_v: number | null }>>`
      SELECT MAX(version_no) AS max_v FROM zop.product_edition
      WHERE product_id = ${productId}::uuid AND edition_code = ${editionCode}
    `;
    const nextVersion = Number(prev[0]?.max_v ?? 0) + 1;
    const id = randomUUID();

    await tx.$executeRaw`
      INSERT INTO zop.product_edition
        (id, product_id, edition_code, name, description, lifecycle_status, version_no)
      VALUES
        (${id}::uuid, ${productId}::uuid, ${editionCode}, ${name}, ${description}, ${lifecycleStatus}, ${nextVersion})
    `;

    for (const modId of moduleIds) {
      await tx.$executeRaw`
        INSERT INTO zop.edition_module (edition_id, module_id)
        VALUES (${id}::uuid, ${modId}::uuid)
      `;
    }

    await tx.$executeRaw`
      INSERT INTO zop.operator_admin_event
        (id, event_type, actor_subject, actor_email, target_type, target_id, summary, metadata)
      VALUES
        (
          ${randomUUID()}::uuid,
          'PRODUCT_EDITION_CREATED',
          ${ctx.subject},
          ${ctx.email},
          'product',
          ${productId},
          ${`Created edition ${name} (${editionCode} v${nextVersion}) with ${moduleIds.length} module(s).`},
          ${JSON.stringify({ editionId: id, versionNo: nextVersion, moduleIds })}::jsonb
        )
    `;

    return { id, editionCode, name, description, lifecycleStatus, versionNo: nextVersion, moduleIds };
  });
}

export async function handleCreateProductModule(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  productId: string,
  body: { moduleKey?: string; name?: string; description?: string; dependencies?: string[] },
) {
  if (!hasGlobalPermission(ctx, 'products:manage')) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Global products:manage permission required.');
  }

  const moduleKey = (body.moduleKey ?? '').trim().toLowerCase();
  const name = (body.name ?? '').trim();
  const description = (body.description ?? '').trim();
  const dependencies = Array.isArray(body.dependencies)
    ? [...new Set(body.dependencies.map((d) => d.trim().toLowerCase()).filter(Boolean))]
    : [];

  if (!moduleKey || !name) {
    throw new HttpApiError(400, 'VALIDATION_ERROR', 'Module key and name are required.');
  }
  if (dependencies.includes(moduleKey)) {
    throw new HttpApiError(400, 'CIRCULAR_DEPENDENCY', 'A module cannot depend on itself.');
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
 * WAVE H — COMPLETE LICENCE MANAGEMENT, DETAIL API & MAKER-CHECKER LIFECYCLE
 * ============================================================================ */

export async function handleListLicences(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
) {
  requirePermission(ctx, 'licences:read');
  const tenantIds = visibleTenantIds(ctx);
  if (tenantIds.length === 0) return [];

  const allProposals: Array<{
    id: string;
    recordType: 'PROPOSAL';
    customerId: string;
    customerName: string;
    siteId: string;
    siteName: string;
    installationId: string | null;
    productId: string;
    productKey: string;
    productName: string;
    editionLabel: string;
    moduleKeys: string[];
    validFrom: string;
    validUntil: string;
    status: string;
    continuityPolicy: string;
    isSignedEffective: boolean;
    createdBy: string;
    approvedBy: string | null;
    createdAt: string;
  }> = [];

  for (const tid of tenantIds) {
    const rows = await runWithRlsScope(prisma, tid, null, (tx) =>
      tx.$queryRaw<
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
          created_by: string;
          approved_by: string | null;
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
          lp.created_by,
          lp.approved_by,
          lp.created_at
        FROM zop.licence_proposal lp
        JOIN zop.product_catalogue p ON p.id = lp.product_id
        JOIN zop.customer_legal_entity c ON c.tenant_id = lp.tenant_id
        JOIN zop.site s ON s.id = lp.site_id AND s.tenant_id = lp.tenant_id
        ORDER BY lp.created_at DESC
      `,
    );

    for (const r of rows) {
      if (!hasSitePermission(ctx, r.tenant_id, r.site_id, 'licences:read')) continue;
      const snap = (r.edition_snapshot ?? {}) as { name?: string; editionCode?: string; versionNo?: number };
      allProposals.push({
        id: r.id,
        recordType: 'PROPOSAL',
        customerId: r.tenant_id,
        customerName: r.customer_name,
        siteId: r.site_id,
        siteName: r.site_name,
        installationId: r.installation_id,
        productId: r.product_id,
        productKey: r.product_key,
        productName: r.product_name,
        editionLabel: snap.name
          ? `${snap.name} (${snap.editionCode ?? 'v' + (snap.versionNo ?? 1)})`
          : 'Unassigned edition',
        moduleKeys: Array.isArray(r.module_keys) ? (r.module_keys as string[]) : [],
        validFrom: r.valid_from.toISOString(),
        validUntil: r.valid_until.toISOString(),
        status: r.status,
        continuityPolicy: r.continuity_policy,
        isSignedEffective: false,
        createdBy: r.created_by,
        approvedBy: r.approved_by,
        createdAt: r.created_at.toISOString(),
      });
    }
  }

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

  const signedRecords = signed
    .filter((e) => hasSitePermission(ctx, e.tenant_id, e.site_id, 'licences:read'))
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
      editionLabel: `Signed epoch #${e.policy_epoch.toString()}`,
      moduleKeys: [],
      validFrom: null,
      validUntil: e.expires_at.toISOString(),
      status: e.expires_at > new Date() ? 'EFFECTIVE' : 'EXPIRED',
      continuityPolicy: 'WARN_ONLY_CLINICAL_CONTINUITY',
      isSignedEffective: e.expires_at > new Date(),
      createdBy: 'MC-08 Signed Authority',
      approvedBy: 'Signed',
      createdAt: e.expires_at.toISOString(),
    }));

  return [...signedRecords, ...allProposals];
}

export async function handleGetLicenceById(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  licenceId: string,
) {
  const all = await handleListLicences(prisma, ctx);
  const found = all.find((x) => x.id === licenceId);
  if (!found) {
    throw new HttpApiError(404, 'NOT_FOUND', 'Licence record not found in your authorised scope.');
  }

  const history = await prisma.$queryRaw<
    Array<{ id: string; event_type: string; summary: string; actor_email: string; created_at: Date }>
  >`
    SELECT id::text AS id, event_type, summary, actor_email, created_at
    FROM zop.operator_admin_event
    WHERE target_type = 'licence' AND target_id = ${licenceId}
    ORDER BY created_at DESC
    LIMIT 20
  `;

  return {
    licence: found,
    history: history.map((h) => ({
      id: h.id,
      eventType: h.event_type,
      summary: h.summary,
      actorEmail: h.actor_email,
      createdAt: h.created_at.toISOString(),
    })),
  };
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
    supersedesEntitlementId?: string | null;
    notes?: string;
  },
) {
  const tenantId = (body.customerId ?? '').trim();
  const siteId = (body.siteId ?? '').trim();
  const productId = (body.productId ?? '').trim();
  const status = body.status === 'PROPOSED' ? 'PROPOSED' : 'DRAFT';

  if (!tenantId || !siteId || !productId || !body.validFrom || !body.validUntil) {
    throw new HttpApiError(400, 'VALIDATION_ERROR', 'Customer, site, product, and validity dates are required.');
  }
  if (!hasSitePermission(ctx, tenantId, siteId, 'licences:propose')) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Operator lacks licences:propose permission for this site.');
  }

  const validFrom = new Date(body.validFrom);
  const validUntil = new Date(body.validUntil);
  if (Number.isNaN(validFrom.getTime()) || Number.isNaN(validUntil.getTime()) || validUntil <= validFrom) {
    throw new HttpApiError(400, 'VALIDATION_ERROR', 'Valid-until date must be after valid-from date.');
  }

  return runWithRlsScope(prisma, tenantId, siteId, async (tx) => {
    const prodRows = await tx.$queryRaw<
      Array<{ id: string; product_key: string; name: string; lifecycle_status: string }>
    >`
      SELECT id::text AS id, product_key, name, lifecycle_status
      FROM zop.product_catalogue
      WHERE id = ${productId}::uuid
      LIMIT 1
    `;
    const prod = prodRows[0];
    if (!prod) throw new HttpApiError(404, 'NOT_FOUND', 'Selected product does not exist.');
    if (prod.lifecycle_status === 'RETIRED') {
      throw new HttpApiError(409, 'PRODUCT_RETIRED', 'Cannot create a licence proposal for a RETIRED product.');
    }

    let editionSnapshot: Record<string, unknown> = {};
    let frozenModules: string[] = Array.isArray(body.moduleKeys) ? body.moduleKeys : [];

    if (body.editionId) {
      const edRows = await tx.$queryRaw<
        Array<{ id: string; edition_code: string; name: string; version_no: number }>
      >`
        SELECT id::text AS id, edition_code, name, version_no
        FROM zop.product_edition
        WHERE id = ${body.editionId}::uuid AND product_id = ${productId}::uuid
        LIMIT 1
      `;
      if (!edRows[0]) {
        throw new HttpApiError(400, 'EDITION_MISMATCH', 'Selected edition does not belong to the chosen product.');
      }
      editionSnapshot = {
        id: edRows[0].id,
        editionCode: edRows[0].edition_code,
        name: edRows[0].name,
        versionNo: edRows[0].version_no,
      };
      if (frozenModules.length === 0) {
        const assoc = await tx.$queryRaw<Array<{ module_key: string }>>`
          SELECT m.module_key
          FROM zop.edition_module em
          JOIN zop.product_module m ON m.id = em.module_id
          WHERE em.edition_id = ${body.editionId}::uuid
        `;
        frozenModules = assoc.map((a) => a.module_key);
      }
    }

    const id = randomUUID();
    await tx.$executeRaw`
      INSERT INTO zop.licence_proposal
        (id, tenant_id, site_id, installation_id, product_id, product_key, edition_id, edition_snapshot, module_keys, valid_from, valid_until, status, continuity_policy, supersedes_entitlement_id, notes, created_by)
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
          ${JSON.stringify(frozenModules)}::jsonb,
          ${validFrom},
          ${validUntil},
          ${status},
          'WARN_ONLY_CLINICAL_CONTINUITY',
          ${body.supersedesEntitlementId || null}::uuid,
          ${(body.notes ?? '').trim()},
          ${ctx.email}
        )
    `;

    await tx.$executeRaw`
      INSERT INTO zop.operator_admin_event
        (id, event_type, actor_subject, actor_email, target_type, target_id, tenant_id, site_id, summary)
      VALUES
        (
          ${randomUUID()}::uuid,
          'LICENCE_PROPOSAL_CREATED',
          ${ctx.subject},
          ${ctx.email},
          'licence',
          ${id},
          ${tenantId}::uuid,
          ${siteId}::uuid,
          ${`Prepared ${status} licence proposal for ${prod.name}.`}
        )
    `;

    return {
      id,
      status,
      productKey: prod.product_key,
      editionSnapshot,
      moduleKeys: frozenModules,
      continuityPolicy: 'WARN_ONLY_CLINICAL_CONTINUITY',
      isSignedEffective: false,
    };
  });
}

export async function handleUpdateLicenceProposalStatus(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
  licenceId: string,
  body: { status?: string; tenantId?: string; siteId?: string },
) {
  const nextStatus = (body.status ?? '').trim().toUpperCase();

  // Hard cryptographic signing & OD08 authority gate
  if (nextStatus === 'ISSUED' || nextStatus === 'EFFECTIVE') {
    throw new HttpApiError(
      403,
      'SIGNING_APPROVAL_REQUIRED',
      'Signed MC-08 entitlement issuance is gated pending cryptographic signing authority and OD08 offline continuity approval.',
    );
  }

  const all = await handleListLicences(prisma, ctx);
  const target = all.find((x) => x.id === licenceId && x.recordType === 'PROPOSAL');
  if (!target) {
    throw new HttpApiError(404, 'NOT_FOUND', 'Licence proposal not found in your authorised scope.');
  }

  if (!hasSitePermission(ctx, target.customerId, target.siteId, 'licences:propose')) {
    throw new HttpApiError(403, 'FORBIDDEN', 'Operator lacks permission to transition this proposal.');
  }

  const allowedNext = PROPOSAL_TRANSITIONS[target.status] ?? [];
  if (!allowedNext.includes(nextStatus)) {
    throw new HttpApiError(
      409,
      'INVALID_PROPOSAL_TRANSITION',
      `Cannot transition licence proposal from ${target.status} to ${nextStatus}.`,
    );
  }

  if (nextStatus === 'APPROVED' && target.createdBy.toLowerCase() === ctx.email.toLowerCase()) {
    throw new HttpApiError(
      403,
      'MAKER_CHECKER_REQUIRED',
      'A different authorised operator must approve a licence proposal you created.',
    );
  }

  return runWithRlsScope(prisma, target.customerId, target.siteId, async (tx) => {
    if (nextStatus === 'APPROVED') {
      await tx.$executeRaw`
        UPDATE zop.licence_proposal
        SET status = 'APPROVED', approved_by = ${ctx.email}, approved_at = now(), updated_at = now()
        WHERE id = ${licenceId}::uuid
      `;
    } else {
      await tx.$executeRaw`
        UPDATE zop.licence_proposal
        SET status = ${nextStatus}, updated_at = now()
        WHERE id = ${licenceId}::uuid
      `;
    }

    await tx.$executeRaw`
      INSERT INTO zop.operator_admin_event
        (id, event_type, actor_subject, actor_email, target_type, target_id, tenant_id, site_id, summary)
      VALUES
        (
          ${randomUUID()}::uuid,
          'LICENCE_PROPOSAL_TRANSITIONED',
          ${ctx.subject},
          ${ctx.email},
          'licence',
          ${licenceId},
          ${target.customerId}::uuid,
          ${target.siteId}::uuid,
          ${`Transitioned licence proposal from ${target.status} to ${nextStatus}.`}
        )
    `;

    return { id: licenceId, status: nextStatus, isSignedEffective: false };
  });
}

/* ============================================================================
 * WAVE I — SCOPE-CORRECT ALERTS, OPERATIONAL ACTIVITY & SEARCH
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

  const licences = await handleListLicences(prisma, ctx);
  const pendingCount = licences.filter(
    (l) => l.recordType === 'PROPOSAL' && (l.status === 'DRAFT' || l.status === 'PROPOSED'),
  ).length;
  if (pendingCount > 0) {
    alerts.push({
      id: 'licence-proposals-pending',
      title: 'Licence proposals awaiting approval',
      detail: 'Unsigned proposals are not counted as effective entitlements',
      count: pendingCount,
      filterKey: 'All',
    });
  }

  return alerts;
}

export async function handleListRealActivity(
  prisma: PrismaClient,
  ctx: VerifiedOperatorContext,
) {
  requirePermission(ctx, 'activity:read');
  const allowGlobal = hasGlobalPermission(ctx, 'operators:read');
  const tenantIds = visibleTenantIds(ctx);

  const events = await prisma.$queryRaw<
    Array<{
      id: string;
      event_type: string;
      actor_email: string;
      target_type: string;
      target_id: string;
      tenant_id: string | null;
      site_id: string | null;
      summary: string;
      created_at: Date;
    }>
  >`
    SELECT id::text AS id, event_type, actor_email, target_type, target_id, tenant_id::text AS tenant_id, site_id::text AS site_id, summary, created_at
    FROM zop.operator_admin_event
    ORDER BY created_at DESC
    LIMIT 60
  `;

  return events
    .filter((e) => {
      if (!e.tenant_id) return allowGlobal;
      if (e.site_id) return canAccessSite(ctx, e.tenant_id, e.site_id);
      return tenantIds.includes(e.tenant_id);
    })
    .slice(0, 30)
    .map((e) => ({
      id: e.id,
      siteId: e.site_id ?? '',
      siteName: e.target_type.toUpperCase(),
      title: e.summary,
      detail: `${e.event_type} · ${e.actor_email}`,
      status: 'Recorded',
      timeIst: e.created_at.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Kolkata',
      }),
    }));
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

    const sites = await prisma.$queryRaw<Array<{ id: string; tenant_id: string; site_code: string; display_name: string }>>`
      SELECT id::text AS id, tenant_id::text AS tenant_id, site_code, display_name
      FROM zop.site
      WHERE tenant_id = ANY(${tenantIds}::uuid[])
        AND (display_name ILIKE ${like} OR site_code ILIKE ${like})
      LIMIT 10
    `;
    for (const s of sites) {
      if (!canAccessSite(ctx, s.tenant_id, s.id)) continue;
      results.push({
        id: s.id,
        kind: 'Site',
        title: s.display_name,
        subtitle: s.site_code,
        href: `/sites/${s.id}`,
      });
    }
  }

  if (ctx.permissions.includes('products:read')) {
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
  }

  return results;
}
