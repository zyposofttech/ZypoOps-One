'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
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
  MapPin,
  Menu,
  Moon,
  PanelLeftClose,
  Search,
  Sun,
  TriangleAlert,
} from 'lucide-react';
import {
  alerts,
  initialCustomers,
  installations,
  sites,
  type Customer,
} from '../lib/fleet';
import { Brand, Dialog, Empty, IconTile } from './shared';

const Workspace = createContext<{
  customers: Customer[];
  addCustomer: (customer: Customer) => void;
  ready: boolean;
}>({
  customers: initialCustomers,
  addCustomer: () => {},
  ready: false,
});
export const useWorkspace = () => useContext(Workspace);
const nav = [
  {
    title: 'Workspace',
    items: [
      { label: 'Overview', href: '/', icon: LayoutDashboard },
      { label: 'Customers', href: '/customers', icon: Building2 },
      { label: 'Sites', href: '/sites', icon: MapPin },
      { label: 'Installations', href: '/installations', icon: Cpu },
    ],
  },
  {
    title: 'Monitoring',
    items: [
      { label: 'Alerts', href: '/alerts', icon: Bell },
      { label: 'Activity log', href: '/activity', icon: Activity },
    ],
  },
];
const labels: Record<string, string> = {
  customers: 'Customers',
  sites: 'Sites',
  installations: 'Installations',
  alerts: 'Alerts',
  activity: 'Activity log',
  deployments: 'Deployments',
  new: 'Onboard customer',
};
type Overlay = 'search' | 'notifications' | 'profile' | 'navigation' | null;
const storeKey = 'zypoops-console.customers.v1';
function readAdded(): Customer[] {
  const data: unknown = JSON.parse(localStorage.getItem(storeKey) ?? '[]');
  return Array.isArray(data)
    ? data.filter(
        (c): c is Customer =>
          c &&
          ['id', 'name', 'region', 'email', 'tier'].every(
            (k) => typeof c[k] === 'string',
          ) &&
          c.lifecycle === 'Onboarding',
      )
    : [];
}
export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [extra, setExtra] = useState<Customer[]>([]);
  const [ready, setReady] = useState(false);
  const [theme, setTheme] = useState('light');
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [read, setRead] = useState(false);
  const [query, setQuery] = useState('');
  const [storageMessage, setStorageMessage] = useState('');
  const customers = [...initialCustomers, ...extra];
  useEffect(() => {
    try {
      setExtra(readAdded());
      setTheme(
        localStorage.getItem('zypoops-console.theme') === 'dark'
          ? 'dark'
          : 'light',
      );
      setRead(localStorage.getItem('zypoops-console.read') === 'yes');
    } catch {
      setStorageMessage(
        'Browser storage is unavailable. This session uses in-memory records.',
      );
    }
    setReady(true);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setQuery('');
        setOverlay((v) => (v === 'search' ? null : 'search'));
      }
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, []);
  function persist(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      setStorageMessage(
        'Changes are available for this session only. Browser storage is unavailable.',
      );
    }
  }
  function addCustomer(customer: Customer) {
    const next = [...extra, customer];
    setExtra(next);
    persist(storeKey, JSON.stringify(next));
  }
  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    persist('zypoops-console.theme', next);
  }
  const parts = path.split('/').filter(Boolean);
  const segments = parts.length ? parts : ['overview'];
  const dismiss = () => setOverlay(null);
  function navLinks() {
    return nav.map((group) => (
      <div className="nav-group" key={group.title}>
        <div className="nav-label">{group.title}</div>
        {group.items.map(({ label, href, icon: Icon }) => {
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
              {href === '/alerts' && <small>{alerts.length}</small>}
            </Link>
          );
        })}
      </div>
    ));
  }
  const allResults = [
    ...customers.map((c) => ({
      name: c.name,
      meta: c.id,
      kind: 'Customer',
      href: '/customers/' + c.id,
      icon: Building2,
    })),
    ...sites.map((s) => ({
      name: s.name,
      meta: s.id + ' · ' + s.city,
      kind: 'Site',
      href: '/sites/' + s.id,
      icon: MapPin,
    })),
    ...installations.map((i) => ({
      name: i.product,
      meta: i.id,
      kind: 'Installation',
      href: '/sites/' + i.siteId + '#' + i.id,
      icon: Cpu,
    })),
  ];
  const term = query.toLowerCase().trim();
  const results = term
    ? allResults
        .filter((r) =>
          (r.name + ' ' + r.meta + ' ' + r.kind).toLowerCase().includes(term),
        )
        .slice(0, 12)
    : allResults.slice(0, 4);
  return (
    <Workspace.Provider value={{ customers, addCustomer, ready }}>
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
          <nav aria-label="Primary">{navLinks()}</nav>
          <div className="side-bottom">
            <div className="env">
              <FlaskConical size={15} />
              <span>Synthetic environment</span>
            </div>
            <button
              className="profile"
              onClick={() => setOverlay('profile')}
              aria-label="Operator profile"
            >
              <span className="avatar">AK</span>
              <span>
                <strong>Anika Kapoor</strong>
                <small>Operations analyst</small>
              </span>
              <ChevronsUpDown size={14} />
            </button>
          </div>
        </aside>
        <div className="workspace">
          <header className="topbar">
            <button
              className="icon-btn mobile-trigger"
              aria-label="Open navigation"
              onClick={() => setOverlay('navigation')}
            >
              <Menu size={19} />
            </button>
            <button
              className="icon-btn desktop-trigger"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setCollapsed(!collapsed)}
            >
              <PanelLeftClose size={18} />
            </button>
            <nav className="breadcrumbs" aria-label="Breadcrumb">
              <Link href="/">Workspace</Link>
              {segments.map((part, i) => (
                <span key={part}>
                  <ChevronRight size={13} />
                  {i === segments.length - 1 ? (
                    <b aria-current="page">
                      {labels[part] ??
                        (part === 'overview' ? 'Overview' : part)}
                    </b>
                  ) : (
                    <Link href={'/' + parts.slice(0, i + 1).join('/')}>
                      {labels[part] ?? part}
                    </Link>
                  )}
                </span>
              ))}
            </nav>
            <div className="top-actions">
              <button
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
              <button
                className="icon-btn bell"
                onClick={() => setOverlay('notifications')}
                aria-label={
                  read ? 'Notifications' : 'Notifications, unread alerts'
                }
              >
                <Bell size={18} />
                {!read && <i />}
              </button>
            </div>
          </header>
          <main id="content" tabIndex={-1}>
            {storageMessage && <p role="status">{storageMessage}</p>}
            {children}
          </main>
        </div>
      </div>
      {overlay === 'navigation' && (
        <Dialog title="Navigation" onClose={dismiss} drawer>
          <nav aria-label="Tablet navigation">{navLinks()}</nav>
          <button className="button" onClick={() => setOverlay('profile')}>
            Operator profile
          </button>
        </Dialog>
      )}
      {overlay === 'profile' && (
        <Dialog title="Operator profile" onClose={dismiss}>
          <div className="profile-detail">
            <span className="avatar">AK</span>
            <div>
              <h3>Anika Kapoor</h3>
              <p>Operations analyst · Demo profile</p>
            </div>
          </div>
          <div className="settings-line">
            <span>Appearance</span>
            <button className="button" onClick={toggleTheme}>
              {theme === 'light' ? <Sun size={15} /> : <Moon size={15} />}{' '}
              {theme === 'light' ? 'Light' : 'Dark'} theme
            </button>
          </div>
          <div className="settings-line">
            <span>Workspace</span>
            <strong>Internal operations</strong>
          </div>
        </Dialog>
      )}
      {overlay === 'notifications' && (
        <Dialog title="Notifications" drawer onClose={dismiss}>
          <div className="settings-line">
            <span>
              {read ? 'All caught up' : alerts.length + ' unread alerts'}
            </span>
            <button
              className="text-link"
              disabled={read}
              onClick={() => {
                setRead(true);
                persist('zypoops-console.read', 'yes');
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
              href={'/installations?filter=' + a.filter}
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
          <Link href="/alerts" onClick={dismiss} className="text-link">
            Open alert centre <ArrowRight size={14} />
          </Link>
        </Dialog>
      )}
      {overlay === 'search' && (
        <Dialog title="Search workspace" onClose={dismiss}>
          <label className="search-field large">
            <Search size={18} />
            <input
              autoFocus
              placeholder="Search names, products or IDs…"
              aria-label="Search all records"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <p className="eyebrow">
            {term ? 'Matching records' : 'Customer directory'}
          </p>
          <div className="results">
            {results.map((r) => (
              <Link key={r.meta} onClick={dismiss} href={r.href}>
                <IconTile icon={r.icon} />
                <div>
                  <strong>{r.name}</strong>
                  <small>
                    {r.kind} · {r.meta}
                  </small>
                </div>
                <ChevronRight size={15} />
              </Link>
            ))}
            {!results.length && (
              <Empty
                title="No matching records"
                description="Try another name, city or record ID."
              />
            )}
          </div>
        </Dialog>
      )}
    </Workspace.Provider>
  );
}
