/**
 * PostgreSQL-backed operator session store and server-side RBAC resolver.
 *
 * Security rules:
 * - 8-hour absolute session lifetime; 30-minute sliding idle timeout.
 * - Opaque session token stored as SHA-256 hash in zop.operator_session.
 * - Verifies operator account status === 'ACTIVE' on every request.
 * - Supports revoking all sessions for an (issuer, subject) on OIDC backchannel
 *   logout or credential/password reset events.
 */

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';

export const SESSION_COOKIE_NAME = 'zypoops_session';
export const ABSOLUTE_SESSION_MS = 8 * 60 * 60 * 1000; // 8 hours
export const IDLE_SESSION_MS = 30 * 60 * 1000; // 30 minutes

export type OperatorRoleCode =
  | 'operations_admin'
  | 'provisioner'
  | 'operator'
  | 'readonly_auditor';

export interface ScopedAssignment {
  readonly tenantId: string;
  readonly siteId: string | null;
  readonly roleCode: OperatorRoleCode;
  readonly permissions: readonly string[];
}

export interface VerifiedOperatorContext {
  readonly sessionId: string;
  readonly operatorId: string;
  readonly issuer: string;
  readonly subject: string;
  readonly email: string;
  readonly displayName: string;
  readonly initials: string;
  readonly globalRole: OperatorRoleCode | null;
  readonly globalPermissions: readonly string[];
  readonly roles: readonly OperatorRoleCode[];
  readonly permissions: readonly string[];
  readonly assignments: readonly ScopedAssignment[];
  readonly authorizedTenants: readonly string[];
  readonly authorizedSites: readonly { tenantId: string; siteId: string | null }[];
  readonly expiresAt: string;
}

const ROLE_PERMS: Record<OperatorRoleCode, readonly string[]> = {
  operations_admin: [
    'fleet:read',
    'customers:read',
    'customers:register',
    'customers:manage',
    'sites:read',
    'sites:manage',
    'installations:read',
    'installations:manage',
    'products:read',
    'products:manage',
    'licences:read',
    'licences:propose',
    'deployments:read',
    'alerts:read',
    'activity:read',
    'audit:read',
    'operators:read',
    'operators:manage',
  ],
  provisioner: [
    'fleet:read',
    'customers:read',
    'customers:register',
    'customers:manage',
    'sites:read',
    'sites:manage',
    'installations:read',
    'installations:manage',
    'products:read',
    'products:manage',
    'licences:read',
    'licences:propose',
    'deployments:read',
    'alerts:read',
    'activity:read',
    'audit:read',
  ],
  operator: [
    'fleet:read',
    'customers:read',
    'sites:read',
    'installations:read',
    'products:read',
    'licences:read',
    'deployments:read',
    'alerts:read',
    'activity:read',
    'audit:read',
  ],
  readonly_auditor: [
    'fleet:read',
    'customers:read',
    'sites:read',
    'installations:read',
    'products:read',
    'licences:read',
    'activity:read',
    'audit:read',
  ],
};

function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

function toInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'OP';
  return parts
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

export async function createOperatorSession(
  prisma: PrismaClient,
  issuer: string,
  subject: string,
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rows = await prisma.$queryRaw<
    Array<{ id: string; status: string }>
  >`
    SELECT id::text AS id, status
    FROM zop.operator_account
    WHERE issuer = ${issuer} AND subject = ${subject}
    LIMIT 1
  `;

  const account = rows[0];
  if (!account || account.status !== 'ACTIVE') {
    throw new Error('OPERATOR_ACCOUNT_INACTIVE');
  }

  const rawToken = randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ABSOLUTE_SESSION_MS);
  const idleExpiresAt = new Date(now.getTime() + IDLE_SESSION_MS);
  const sessionId = randomUUID();

  await prisma.$executeRaw`
    INSERT INTO zop.operator_session
      (id, operator_id, token_hash, issued_at, last_activity_at, expires_at, idle_expires_at)
    VALUES
      (${sessionId}::uuid, ${account.id}::uuid, ${tokenHash}, ${now}, ${now}, ${expiresAt}, ${idleExpiresAt})
  `;

  return { rawToken, expiresAt };
}

export async function verifyOperatorSession(
  prisma: PrismaClient,
  rawToken: string | undefined,
): Promise<
  | { ok: true; context: VerifiedOperatorContext }
  | { ok: false; reason: 'missing' | 'invalid' | 'expired' }
> {
  if (!rawToken) {
    return { ok: false, reason: 'missing' };
  }

  const tokenHash = hashToken(rawToken);
  const rows = await prisma.$queryRaw<
    Array<{
      session_id: string;
      operator_id: string;
      issuer: string;
      subject: string;
      email: string;
      display_name: string;
      status: string;
      global_role: string | null;
      expires_at: Date;
      idle_expires_at: Date;
      revoked_at: Date | null;
    }>
  >`
    SELECT
      s.id::text AS session_id,
      a.id::text AS operator_id,
      a.issuer,
      a.subject,
      a.email,
      a.display_name,
      a.status,
      a.global_role,
      s.expires_at,
      s.idle_expires_at,
      s.revoked_at
    FROM zop.operator_session s
    JOIN zop.operator_account a ON a.id = s.operator_id
    WHERE s.token_hash = ${tokenHash}
    LIMIT 1
  `;

  const row = rows[0];
  if (!row) {
    return { ok: false, reason: 'invalid' };
  }
  const now = new Date();
  if (row.revoked_at || row.status !== 'ACTIVE') {
    return { ok: false, reason: 'invalid' };
  }
  if (row.expires_at <= now || row.idle_expires_at <= now) {
    return { ok: false, reason: 'expired' };
  }

  const nextIdle = new Date(
    Math.min(row.expires_at.getTime(), now.getTime() + IDLE_SESSION_MS),
  );
  await prisma.$executeRaw`
    UPDATE zop.operator_session
    SET last_activity_at = ${now}, idle_expires_at = ${nextIdle}
    WHERE id = ${row.session_id}::uuid
  `;

  const roleRows = await prisma.$queryRaw<
    Array<{
      tenant_id: string;
      role_code: string;
      scope_site_id: string | null;
    }>
  >`
    SELECT tenant_id::text AS tenant_id, role_code, scope_site_id::text AS scope_site_id
    FROM zop.operator_role
    WHERE operator_subject = ${row.subject}
      AND (valid_until IS NULL OR valid_until > now())
  `;

  const roleSet = new Set<OperatorRoleCode>();
  if (row.global_role && row.global_role in ROLE_PERMS) {
    roleSet.add(row.global_role as OperatorRoleCode);
  }
  for (const r of roleRows) {
    if (r.role_code in ROLE_PERMS) {
      roleSet.add(r.role_code as OperatorRoleCode);
    }
  }

  const globalRole =
    row.global_role && row.global_role in ROLE_PERMS
      ? (row.global_role as OperatorRoleCode)
      : null;
  const globalPermissions = globalRole ? [...ROLE_PERMS[globalRole]] : [];

  const assignments: ScopedAssignment[] = roleRows
    .filter((r) => r.role_code in ROLE_PERMS)
    .map((r) => {
      const code = r.role_code as OperatorRoleCode;
      return {
        tenantId: r.tenant_id,
        siteId: r.scope_site_id,
        roleCode: code,
        permissions: ROLE_PERMS[code],
      };
    });

  const roles = [...roleSet];
  const permSet = new Set<string>(globalPermissions);
  for (const a of assignments) {
    for (const p of a.permissions) {
      permSet.add(p);
    }
  }

  // Strict scope separation: only NULL scope_site_id grants tenant-wide access.
  // Site-scoped operators never inherit tenant-wide access across sibling sites.
  const authorizedTenants = [
    ...new Set(
      assignments
        .filter((a) => a.siteId === null)
        .map((a) => a.tenantId),
    ),
  ];
  const authorizedSites = assignments.map((a) => ({
    tenantId: a.tenantId,
    siteId: a.siteId,
  }));

  return {
    ok: true,
    context: {
      sessionId: row.session_id,
      operatorId: row.operator_id,
      issuer: row.issuer,
      subject: row.subject,
      email: row.email,
      displayName: row.display_name,
      initials: toInitials(row.display_name),
      globalRole,
      globalPermissions,
      roles,
      permissions: [...permSet],
      assignments,
      authorizedTenants,
      authorizedSites,
      expiresAt: row.expires_at.toISOString(),
    },
  };
}

export async function revokeSessionByToken(
  prisma: PrismaClient,
  rawToken: string | undefined,
  reason = 'OPERATOR_LOGOUT',
): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashToken(rawToken);
  await prisma.$executeRaw`
    UPDATE zop.operator_session
    SET revoked_at = now(), revocation_reason = ${reason}
    WHERE token_hash = ${tokenHash} AND revoked_at IS NULL
  `;
}

export async function revokeAllSessionsForSubject(
  prisma: PrismaClient,
  issuer: string,
  subject: string,
  reason = 'IDP_BACKCHANNEL_LOGOUT',
): Promise<number> {
  const count = await prisma.$executeRaw`
    UPDATE zop.operator_session s
    SET revoked_at = now(), revocation_reason = ${reason}
    FROM zop.operator_account a
    WHERE s.operator_id = a.id
      AND a.issuer = ${issuer}
      AND a.subject = ${subject}
      AND s.revoked_at IS NULL
  `;
  return Number(count);
}


export function visibleTenantIds(ctx: VerifiedOperatorContext): string[] {
  return [
    ...new Set([
      ...ctx.authorizedTenants,
      ...ctx.authorizedSites.map((s) => s.tenantId),
    ]),
  ];
}

export function canAccessTenant(
  ctx: VerifiedOperatorContext,
  tenantId: string,
): boolean {
  return ctx.authorizedTenants.includes(tenantId);
}

export function canAccessSite(
  ctx: VerifiedOperatorContext,
  tenantId: string,
  siteId: string,
): boolean {
  if (ctx.authorizedTenants.includes(tenantId)) return true;
  return ctx.authorizedSites.some(
    (s) => s.tenantId === tenantId && (s.siteId === null || s.siteId === siteId),
  );
}

export async function runWithRlsScope<T>(
  prisma: PrismaClient,
  tenantId: string,
  siteId: string | null,
  fn: (tx: Parameters<Parameters<PrismaClient['$transaction']>[0]>[0]) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    if (process.env.ZOP_ENFORCE_RUNTIME_ROLE === 'true') {
      await tx.$executeRawUnsafe('SET LOCAL ROLE zop_runtime');
    }
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
    if (siteId) {
      await tx.$executeRaw`SELECT set_config('app.site_id', ${siteId}, true)`;
    }
    return fn(tx);
  });
}


export function hasGlobalPermission(
  ctx: VerifiedOperatorContext,
  permission: string,
): boolean {
  return ctx.globalPermissions.includes(permission);
}

export function hasTenantPermission(
  ctx: VerifiedOperatorContext,
  tenantId: string,
  permission: string,
): boolean {
  if (ctx.globalPermissions.includes(permission)) return true;
  return ctx.assignments.some(
    (a) =>
      a.tenantId === tenantId &&
      a.siteId === null &&
      a.permissions.includes(permission),
  );
}

export function hasSitePermission(
  ctx: VerifiedOperatorContext,
  tenantId: string,
  siteId: string,
  permission: string,
): boolean {
  if (ctx.globalPermissions.includes(permission)) return true;
  return ctx.assignments.some(
    (a) =>
      a.tenantId === tenantId &&
      (a.siteId === null || a.siteId === siteId) &&
      a.permissions.includes(permission),
  );
}
