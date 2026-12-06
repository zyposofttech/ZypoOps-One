'use client';

/**
 * Protected Operations Console Application Shell.
 *
 * Security & Persistence boundaries:
 * - Server-side proxy.ts enforces login-first redirect for operational routes.
 * - Explicit sign-out revokes the PostgreSQL session and redirects through
 *   Keycloak end-session logout so SSO is terminated cleanly without silent re-auth.
 * - localStorage is used STRICTLY for non-sensitive UI preferences (theme,
 *   notification read state). Business records are NEVER stored in localStorage.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  ArrowRight,
  Bell,
  Building2,
  Check,
  ChevronRight,
  ChevronsUpDown,
  Command,
  Cpu,
  FlaskConical,
  Layers3,
  LayoutDashboard,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  Moon,
  KeyRound,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  UserCircle2,
  PlugZap,
  Plus,
  Search,
  Sun,
  TriangleAlert,
  Users,
} from 'lucide-react';
import {
  canAccessRoute,
  hasPermission,
  requiredPermissionForPath,
  sanitizeReturnPath,
  useAuth,
  type Permission,
} from '../../auth';
import { useDataLayer, useOperationsApi, useQuery } from '../../data';
import {
  Brand,
  Breadcrumb,
  Dialog,
  Drawer,
  EmptyState,
  IconTile,
  SearchField,
  Skeleton,
} from '../ui';
import { AccessDeniedScreen } from '../../features/auth/access-denied-screen';
import { SessionExpiredScreen } from '../../features/auth/session-expired-screen';

interface NavGroup {
  readonly title: string;
  readonly items: readonly {
    readonly label: string;
    readonly href: string;
    readonly icon: typeof LayoutDashboard;
    readonly permission: Permission;
  }[];
}

const NAV_GROUPS: readonly NavGroup[] = [
  {
    title: 'Workspace',
    items: [
      {
        label: 'Overview',
        href: '/',
        icon: LayoutDashboard,
        permission: 'fleet:read',
      },
      {
        label: 'Customers',
        href: '/customers',
        icon: Building2,
        permission: 'customers:read',
      },
      {
        label: 'Sites',
        href: '/sites',
        icon: MapPin,
        permission: 'sites:read',
      },
      {
        label: 'Installations',
        href: '/installations',
        icon: Cpu,
        permission: 'installations:read',
      },
    ],
  },
  {
    title: 'Monitoring',
    items: [
      {
        label: 'Alerts',
        href: '/alerts',
        icon: Bell,
        permission: 'alerts:read',
      },
      {
        label: 'Activity log',
        href: '/activity',
        icon: Activity,
        permission: 'activity:read',
      },
    ],
  },
  {
    title: 'Commercial',
    items: [
      {
        label: 'Products',
        href: '/products',
        icon: Package,
        permission: 'products:read',
      },
      {
        label: 'Licences',
        href: '/licences',
        icon: KeyRound,
        permission: 'licences:read',
      },
    ],
  },
  {
    title: 'Administration',
    items: [
      {
        label: 'Operators',
        href: '/operators',
        icon: Users,
        permission: 'operators:read',
      },
      {
        label: 'My Profile',
        href: '/profile',
        icon: UserCircle2,
        permission: 'fleet:read',
      },
    ],
  },
];

const ROUTE_LABELS: Record<string, string> = {
  customers: 'Customers',
  sites: 'Sites',
  installations: 'Installations',
  alerts: 'Alerts',
  activity: 'Activity log',
  deployments: 'Deployments',
  products: 'Products',
  licences: 'Licences',
  profile: 'My Profile',
  operators: 'Operators',
  new: 'New record',
  'access-denied': 'Access denied',
  'session-expired': 'Session expired',
};

type Overlay = 'search' | 'notifications' | 'profile' | 'navigation' | null;

const THEME_PREF_KEY = 'zypoops-console.theme';
const READ_PREF_KEY = 'zypoops-console.notifications-read';

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { session, adapter } = useAuth();
  const { config, isFixtureMode } = useDataLayer();
  const api = useOperationsApi();

  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [collapsed, setCollapsed] = useState(true);
  const [read, setRead] = useState(false);
  const [query, setQuery] = useState('');

  const isStandaloneAuthRoute = path === '/login';
  const isStateRoute = path === '/access-denied' || path === '/session-expired';
  const canRenderWorkspace =
    isFixtureMode || session.isAuthenticated || isStateRoute;

  const alertsQuery = useQuery(
    ['alerts'],
    (signal) => api.listAlerts({ signal }),
    { enabled: !isStandaloneAuthRoute && !isStateRoute && canRenderWorkspace },
  );

  const searchQuery = useQuery(
    ['search', query],
    (signal) => api.searchWorkspace(query, { signal }),
    { enabled: overlay === 'search', staleTimeMs: 5_000 },
  );

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem(THEME_PREF_KEY);
      if (savedTheme === 'dark' || savedTheme === 'light') {
        setTheme(savedTheme);
      }
      setRead(localStorage.getItem(READ_PREF_KEY) === 'yes');
    } catch {
      // Non-sensitive UI preference storage unavailable; keep defaults.
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    if (isStandaloneAuthRoute || isStateRoute || isFixtureMode) return;
    if (session.status === 'unauthenticated' || session.status === 'unconfigured') {
      const target = sanitizeReturnPath(path);
      const nextParam = target !== '/' ? `?next=${encodeURIComponent(target)}` : '';
      router.replace(`/login${nextParam}`);
    }
  }, [isStandaloneAuthRoute, isStateRoute, isFixtureMode, session.status, path, router]);

  useEffect(() => {
    if (isStandaloneAuthRoute) return;
    const handle = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setQuery('');
        setOverlay((v) => (v === 'search' ? null : 'search'));
      }
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [isStandaloneAuthRoute]);

  function saveUiPref(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignore storage errors for UI preferences.
    }
  }

  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    saveUiPref(THEME_PREF_KEY, next);
  }

  if (isStandaloneAuthRoute) {
    return <>{children}</>;
  }

  if (!isFixtureMode && !isStateRoute && !session.isAuthenticated) {
    if (session.status === 'expired') {
      return (
        <main className="auth-stage" id="content" tabIndex={-1}>
          <SessionExpiredScreen />
        </main>
      );
    }
    return (
      <main className="auth-stage" id="content" tabIndex={-1}>
        <div className="auth-card">
          <Skeleton label="Verifying operator session" />
        </div>
      </main>
    );
  }

  const alerts = alertsQuery.data ?? [];
  const results = searchQuery.data ?? [];
  const dismiss = () => setOverlay(null);

  const parts = path.split('/').filter(Boolean);
  const segments = parts.length ? parts : ['overview'];
  const breadcrumbItems = [
    { label: 'Workspace', href: '/' },
    ...segments.map((part, i) => ({
      label: ROUTE_LABELS[part] ?? (part === 'overview' ? 'Overview' : part),
      href:
        i === segments.length - 1
          ? undefined
          : '/' + parts.slice(0, i + 1).join('/'),
    })),
  ];

  function renderNavLinks() {
    return NAV_GROUPS.map((group) => {
      const permittedItems = group.items.filter((item) =>
        hasPermission(session, item.permission),
      );
      if (permittedItems.length === 0) return null;
      return (
        <div className="nav-group" key={group.title}>
          <div className="nav-label">{group.title}</div>
          {permittedItems.map(({ label, href, icon: Icon }) => {
            const active =
              href === '/'
                ? path === '/'
                : path === href || path.startsWith(href + '/');
            return (
              <Link
                href={href}
                key={href}
                title={label}
                aria-label={label}
                aria-current={active ? 'page' : undefined}
                className={'nav-link' + (active ? ' current' : '')}
                onClick={dismiss}
              >
                <Icon size={18} />
                <span>{label}</span>
                {href === '/alerts' && alerts.length > 0 && (
                  <small>{alerts.length}</small>
                )}
              </Link>
            );
          })}
        </div>
      );
    });
  }

  const requiredPermission = requiredPermissionForPath(path);
  const routeAllowed =
    session.status === 'expired' ? false : canAccessRoute(session, path);

  const operatorName =
    session.operator?.displayName ?? 'Operator sign-in required';
  const operatorRole =
    session.operator?.roleLabel ?? 'Authentication required';
  const operatorInitials = session.operator?.initials ?? '??';

  return (
    <>
      <div className={'app' + (collapsed ? ' collapsed' : '')}>
        <a className="skip" href="#content">
          Skip to content
        </a>

        <aside className="sidebar">
          <Brand />
          <div className="workspace-name">
            <span className="work-icon">
              <Layers3 size={17} />
            </span>
            <div>
              <strong>Operations console</strong>
              <small>Internal workspace</small>
            </div>
          </div>

          <nav aria-label="Primary">{renderNavLinks()}</nav>

          <div className="side-bottom">
            <div className="env" title={config.environmentLabel}>
              {isFixtureMode ? (
                <FlaskConical size={15} />
              ) : (
                <PlugZap size={15} />
              )}
              <span>{config.environmentLabel}</span>
            </div>

            <button
              type="button"
              className="profile"
              onClick={() => setOverlay('profile')}
              aria-label="Operator profile"
            >
              <span className="avatar">{operatorInitials}</span>
              <span>
                <strong>{operatorName}</strong>
                <small>{operatorRole}</small>
              </span>
              <ChevronsUpDown size={14} />
            </button>
            <button
              type="button"
              className="nav-link sidebar-signout-btn"
              aria-label="Sign out"
              title="Sign out"
              onClick={() => {
                void adapter.signOut().then(({ idpLogoutUrl }) => {
                  if (idpLogoutUrl) {
                    window.location.assign(idpLogoutUrl);
                  } else {
                    router.replace('/login?reason=logged_out');
                  }
                });
              }}
            >
              <LogOut size={17} />
              <span>Sign out</span>
            </button>
          </div>
        </aside>

        <div className="workspace">
          <header className="topbar">
            <button
              type="button"
              className="icon-btn mobile-trigger"
              aria-label="Open navigation"
              onClick={() => setOverlay('navigation')}
            >
              <Menu size={19} />
            </button>
            <button
              type="button"
              className="icon-btn desktop-trigger"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setCollapsed(!collapsed)}
            >
              {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>

            <Breadcrumb items={breadcrumbItems} />

            <div className="top-actions">
              <button
                type="button"
                className="search-trigger"
                onClick={() => {
                  setQuery('');
                  setOverlay('search');
                }}
                aria-label="Search workspace"
              >
                <Search size={15} />
                <span>Search workspace</span>
                <kbd>
                  <Command size={10} /> K
                </kbd>
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={toggleTheme}
                aria-label={
                  'Switch to ' +
                  (theme === 'light' ? 'dark' : 'light') +
                  ' theme'
                }
              >
                {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
              </button>
              <div className="monitoring-pill" title={config.environmentLabel}>
                <span className="monitoring-dot" aria-hidden="true" />
                <span>Monitoring</span>
                <b>{alerts.length > 0 ? `${alerts.length} alerts` : 'Live'}</b>
              </div>
              <button
                type="button"
                className="icon-btn bell"
                onClick={() => setOverlay('notifications')}
                aria-label={
                  read ? 'Notifications' : 'Notifications, unread alerts'
                }
              >
                <Bell size={18} />
                {!read && alerts.length > 0 && <i />}
              </button>
              {hasPermission(session, 'customers:register') && (
                <Link href="/customers/new" className="button primary top-cta-btn">
                  <Plus size={14} />
                  <span>New customer</span>
                </Link>
              )}
            </div>
          </header>

          <main id="content" tabIndex={-1}>
            {session.status === 'expired' ? (
              <SessionExpiredScreen />
            ) : !routeAllowed && !isStateRoute ? (
              <AccessDeniedScreen
                requiredPermission={requiredPermission ?? undefined}
              />
            ) : (
              children
            )}
          </main>
        </div>
      </div>

      {overlay === 'navigation' && (
        <Drawer title="Navigation" onClose={dismiss}>
          <nav aria-label="Tablet navigation">{renderNavLinks()}</nav>
          <button
            type="button"
            className="button"
            onClick={() => setOverlay('profile')}
          >
            Operator profile
          </button>
        </Drawer>
      )}

      {overlay === 'profile' && (
        <Dialog title="Operator profile" onClose={dismiss}>
          <div className="profile-detail">
            <span className="avatar">{operatorInitials}</span>
            <div>
              <h3>{operatorName}</h3>
              <p>{operatorRole}</p>
            </div>
          </div>
          <div className="settings-line">
            <span>Authentication state</span>
            <strong>
              {session.isAuthenticated
                ? 'Authenticated'
                : 'Unauthenticated (test fixture)'}
            </strong>
          </div>
          <div className="settings-line">
            <span>Identity provider</span>
            <strong>{adapter.providerName}</strong>
          </div>
          <div className="settings-line">
            <span>Data source</span>
            <strong>{config.environmentLabel}</strong>
          </div>
          <div className="settings-line">
            <span>Appearance</span>
            <button type="button" className="button" onClick={toggleTheme}>
              {theme === 'light' ? <Sun size={15} /> : <Moon size={15} />}{' '}
              {theme === 'light' ? 'Light' : 'Dark'} theme
            </button>
          </div>
          <div className="settings-line">
            <span>Session</span>
            {session.isAuthenticated ? (
              <button
                type="button"
                className="button"
                onClick={async () => {
                  dismiss();
                  const { idpLogoutUrl } = await adapter.signOut();
                  if (idpLogoutUrl) {
                    window.location.assign(idpLogoutUrl);
                  } else {
                    router.replace('/login?reason=logged_out');
                  }
                }}
              >
                <LogOut size={14} /> Sign out
              </button>
            ) : (
              <Link href="/login" className="text-link" onClick={dismiss}>
                <LogIn size={14} /> Open sign-in screen
              </Link>
            )}
          </div>
        </Dialog>
      )}

      {overlay === 'notifications' && (
        <Drawer title="Notifications" onClose={dismiss}>
          <div className="settings-line">
            <span>
              {read || alerts.length === 0
                ? 'All caught up'
                : `${alerts.length} unread alerts`}
            </span>
            <button
              type="button"
              className="text-link"
              disabled={read || alerts.length === 0}
              onClick={() => {
                setRead(true);
                saveUiPref(READ_PREF_KEY, 'yes');
              }}
            >
              <Check size={14} />
              Mark all read
            </button>
          </div>
          {alerts.map((a) => (
            <Link
              key={a.id}
              onClick={dismiss}
              className="notification"
              href={`/installations?filter=${a.filterKey}`}
            >
              <IconTile
                icon={TriangleAlert}
                tone={a.severity === 'Critical' ? 'red' : 'amber'}
              />
              <div>
                <strong>{a.title}</strong>
                <p>
                  {a.count} installations · {a.detail}
                </p>
              </div>
              <ChevronRight size={16} />
            </Link>
          ))}
          {alerts.length === 0 && (
            <EmptyState
              title="No active notifications"
              description={
                alertsQuery.isError
                  ? 'Connect the Operations API to view live fleet alerts.'
                  : 'All monitored conditions are clear.'
              }
            />
          )}
          <Link href="/alerts" onClick={dismiss} className="text-link">
            Open alert centre <ArrowRight size={14} />
          </Link>
        </Drawer>
      )}

      {overlay === 'search' && (
        <Dialog title="Search workspace" onClose={dismiss}>
          <SearchField
            large
            autoFocus
            ariaLabel="Search all records"
            placeholder="Search names, products or IDs…"
            value={query}
            onChange={setQuery}
          />
          <p className="eyebrow">
            {query.trim() ? 'Matching records' : 'Customer directory'}
          </p>
          <div className="results">
            {results.map((r) => {
              const Icon =
                r.kind === 'Customer'
                  ? Building2
                  : r.kind === 'Site'
                    ? MapPin
                    : Cpu;
              return (
                <Link key={`${r.kind}-${r.id}`} onClick={dismiss} href={r.href}>
                  <IconTile icon={Icon} />
                  <div>
                    <strong>{r.name}</strong>
                    <small>
                      {r.kind} · {r.meta}
                    </small>
                  </div>
                  <ChevronRight size={15} />
                </Link>
              );
            })}
            {!results.length && (
              <EmptyState
                title={
                  searchQuery.isError
                    ? 'Search unavailable'
                    : 'No matching records'
                }
                description={
                  searchQuery.isError
                    ? searchQuery.error?.message ??
                      'Operations API search service is disconnected.'
                    : 'Try another name, city or record ID.'
                }
              />
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
