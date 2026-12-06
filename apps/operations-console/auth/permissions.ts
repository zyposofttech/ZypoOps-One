/**
 * Least-privilege permission matrix and route UX guards for ZypoOps One.
 *
 * NOTE: Server-side API authorization and PostgreSQL RLS are the authoritative
 * security boundary. Future privileged permissions (releases:manage,
 * deployments:dispatch, approvals:execute, licensing:manage, support:manage)
 * remain unassigned until their capabilities are authorised.
 */

import type { OperatorRoleCode, Permission, SessionState } from './types';

export const ROLE_PERMISSIONS: Record<OperatorRoleCode, readonly Permission[]> =
  {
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
      'activity:read',
      'audit:read',
    ],
  };

export const UNASSIGNED_FUTURE_PERMISSIONS: readonly Permission[] = [
  'releases:manage',
  'deployments:dispatch',
  'approvals:execute',
  'licensing:manage',
  'support:manage',
];

export const ROUTE_PERMISSIONS: ReadonlyArray<{
  prefix: string;
  permission: Permission;
}> = [
  { prefix: '/operators/new', permission: 'operators:manage' },
  { prefix: '/operators', permission: 'operators:read' },
  { prefix: '/customers/new', permission: 'customers:register' },
  { prefix: '/customers', permission: 'customers:read' },
  { prefix: '/sites/new', permission: 'sites:manage' },
  { prefix: '/sites', permission: 'sites:read' },
  { prefix: '/installations/new', permission: 'installations:manage' },
  { prefix: '/installations', permission: 'installations:read' },
  { prefix: '/deployments', permission: 'deployments:read' },
  { prefix: '/alerts', permission: 'alerts:read' },
  { prefix: '/activity', permission: 'activity:read' },
  { prefix: '/', permission: 'fleet:read' },
];

export function hasPermission(
  session: SessionState,
  permission: Permission,
): boolean {
  if (
    session.status === 'loading' ||
    session.status === 'expired' ||
    session.status === 'unauthenticated' ||
    session.status === 'unconfigured'
  ) {
    // Only explicit isolated test-fixture opt-in allows inspecting UI without an IdP.
    if (session.isFixtureOptIn && session.operator) {
      return session.operator.permissions.includes(permission);
    }
    return false;
  }
  if (!session.operator) {
    return false;
  }
  return session.operator.permissions.includes(permission);
}

export function requiredPermissionForPath(pathname: string): Permission | null {
  if (
    pathname === '/login' ||
    pathname === '/access-denied' ||
    pathname === '/session-expired'
  ) {
    return null;
  }
  for (const rule of ROUTE_PERMISSIONS) {
    if (
      rule.prefix === '/'
        ? pathname === '/'
        : pathname === rule.prefix || pathname.startsWith(rule.prefix + '/')
    ) {
      return rule.permission;
    }
  }
  return null;
}

export function canAccessRoute(
  session: SessionState,
  pathname: string,
): boolean {
  const required = requiredPermissionForPath(pathname);
  if (!required) return true;
  return hasPermission(session, required);
}
