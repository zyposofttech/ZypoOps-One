/**
 * Permission matrix and route authorisation helpers for ZypoOps One.
 */

import type { OperatorRoleCode, Permission, SessionState } from './types';

export const ROLE_PERMISSIONS: Record<OperatorRoleCode, readonly Permission[]> =
  {
    provisioner: [
      'fleet:read',
      'customers:read',
      'customers:onboard',
      'sites:read',
      'installations:read',
      'deployments:read',
      'alerts:read',
      'activity:read',
    ],
    operator: [
      'fleet:read',
      'customers:read',
      'sites:read',
      'installations:read',
      'deployments:read',
      'alerts:read',
      'activity:read',
    ],
    readonly_auditor: [
      'fleet:read',
      'customers:read',
      'sites:read',
      'installations:read',
      'activity:read',
    ],
  };

export const ROUTE_PERMISSIONS: ReadonlyArray<{
  prefix: string;
  permission: Permission;
}> = [
  { prefix: '/customers/new', permission: 'customers:onboard' },
  { prefix: '/customers', permission: 'customers:read' },
  { prefix: '/sites', permission: 'sites:read' },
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
  if (session.status === 'expired' || session.status === 'unauthenticated') {
    return false;
  }
  if (!session.operator) {
    // Unconfigured dev-fixture preview allows read/preview inspection
    // without claiming authenticated operator identity.
    return session.isPreviewSession;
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
