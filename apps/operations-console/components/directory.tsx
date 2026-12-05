'use client';
import Link from 'next/link';
import { useState } from 'react';
import {
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Cpu,
  ListFilter,
  MapPin,
  Plus,
  Search,
} from 'lucide-react';
import {
  atSite,
  forCustomer,
  installations,
  siteById,
  siteHealth,
  sites,
  type Customer,
} from '../lib/fleet';
import { DataTable, Empty, IconTile, PageHead, Status } from './shared';
import { useWorkspace } from './shell';

type Kind = 'Customers' | 'Sites' | 'Installations';
type Row = {
  id: string;
  name: string;
  href: string;
  subtitle: string;
  search: string;
  filters: string[];
  cells: React.ReactNode[];
};
export function CustomerIdentity({
  name,
  id,
  href,
}: {
  name: string;
  id: string;
  href: string;
}) {
  return (
    <Link className="table-identity" href={href}>
      <span className={'initials tint-' + (name.charCodeAt(0) % 4)}>
        {name
          .split(/\s+/)
          .slice(0, 2)
          .map((s) => s[0])
          .join('')}
      </span>
      <span>
        <strong>{name}</strong>
        <small className="mono">{id}</small>
      </span>
    </Link>
  );
}
function directoryRows(kind: Kind, customers: Customer[]): Row[] {
  if (kind === 'Customers')
    return customers.map((c) => ({
      id: c.id,
      name: c.name,
      href: '/customers/' + c.id,
      subtitle: c.id,
      search: c.region + ' ' + c.tier,
      filters: [c.lifecycle],
      cells: [
        c.region,
        c.tier,
        forCustomer(c.id).length,
        <Status key="status" value={c.lifecycle} />,
      ],
    }));
  if (kind === 'Sites')
    return sites.map((s) => {
      const customer = customers.find((c) => c.id === s.customerId)!;
      const units = atSite(s.id);
      const connected = units.filter((i) => i.health !== 'Offline').length;
      return {
        id: s.id,
        name: s.name,
        href: '/sites/' + s.id,
        subtitle: s.id,
        search: customer.name + ' ' + s.city + ' ' + s.region,
        filters: [siteHealth(s.id)],
        cells: [
          <Link key="customer" href={'/customers/' + customer.id}>
            {customer.name}
          </Link>,
          s.city,
          connected + ' / ' + units.length + ' online',
          <Status key="status" value={siteHealth(s.id)} />,
        ],
      };
    });
  return installations.map((i) => ({
    id: i.id,
    name: i.product,
    href: '/sites/' + i.siteId + '#' + i.id,
    subtitle: i.id,
    search: siteById(i.siteId).name + ' ' + i.version,
    filters: [i.health, ...(i.expiryDays <= 30 ? ['Expiring'] : [])],
    cells: [
      siteById(i.siteId).name,
      'v' + i.version,
      i.expiryDays + ' days',
      <Status key="status" value={i.health} />,
    ],
  }));
}
const settings = {
  Customers: {
    description:
      'Manage customer organisations, support tiers and lifecycle status.',
    headers: ['Customer', 'Region', 'Support tier', 'Sites', 'Lifecycle'],
    filters: ['Active', 'Onboarding', 'Suspended', 'Exited'],
    all: 'All lifecycles',
  },
  Sites: {
    description: 'Explore site locations, connectivity and installed products.',
    headers: ['Site', 'Customer', 'City', 'Connectivity', 'Health'],
    filters: ['Healthy', 'Degraded', 'Offline'],
    all: 'All health states',
  },
  Installations: {
    description:
      'Inspect deployed products, connectivity and licence coverage across sites.',
    headers: ['Installation', 'Site', 'Version', 'Licence remaining', 'Health'],
    filters: ['Healthy', 'Degraded', 'Offline', 'Expiring'],
    all: 'All statuses',
  },
};
export function Directory({
  kind,
  initialFilter = '',
}: {
  kind: Kind;
  initialFilter?: string;
}) {
  const { customers } = useWorkspace();
  const config = settings[kind];
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState(
    config.filters.includes(initialFilter) ? initialFilter : '',
  );
  const [sort, setSort] = useState('id');
  const [page, setPage] = useState(0);
  const rows = directoryRows(kind, customers);
  const term = query.trim().toLowerCase();
  const filtered = rows
    .filter(
      (r) =>
        (!filter || r.filters.includes(filter)) &&
        (r.name + ' ' + r.id + ' ' + r.search).toLowerCase().includes(term),
    )
    .sort((a, b) =>
      sort === 'id'
        ? a.id.localeCompare(b.id)
        : sort === 'asc'
          ? a.name.localeCompare(b.name)
          : b.name.localeCompare(a.name),
    );
  const size = 10;
  const pageCount = Math.max(1, Math.ceil(filtered.length / size));
  const current = Math.min(page, pageCount - 1);
  return (
    <>
      <PageHead
        title={kind}
        description={config.description}
        action={
          kind === 'Customers' && (
            <Link className="button primary" href="/customers/new">
              <Plus size={16} />
              Onboard customer
            </Link>
          )
        }
      />
      <section className="panel">
        <div className="panel-head">
          <div className="title-with-icon">
            <h2>
              {kind === 'Installations'
                ? 'Installation inventory'
                : kind === 'Customers'
                  ? 'Customer directory'
                  : 'Site directory'}
            </h2>
            <span className="count-pill">{rows.length}</span>
          </div>
        </div>
        <div className="toolbar">
          <label className="search-field">
            <Search size={16} />
            <input
              aria-label={'Search ' + kind.toLowerCase()}
              placeholder={'Search ' + kind.toLowerCase() + '…'}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </label>
          <label className="select-control">
            <ListFilter size={15} />
            <select
              aria-label={'Filter ' + kind.toLowerCase()}
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(0);
              }}
            >
              <option value="">{config.all}</option>
              {config.filters.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
          <label className="select-control">
            <ArrowDownUp size={15} />
            <select
              aria-label="Sort records"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(0);
              }}
            >
              <option value="id">Record ID</option>
              <option value="asc">Name A–Z</option>
              <option value="desc">Name Z–A</option>
            </select>
          </label>
        </div>
        {filtered.length > 0 ? (
          <DataTable headers={config.headers} caption={kind + ' directory'}>
            {filtered.slice(current * size, (current + 1) * size).map((r) => (
              <tr key={r.id}>
                <td>
                  {kind === 'Customers' ? (
                    <CustomerIdentity name={r.name} id={r.id} href={r.href} />
                  ) : (
                    <Link className="table-identity" href={r.href}>
                      <IconTile
                        icon={kind === 'Sites' ? MapPin : Cpu}
                        tone={kind === 'Sites' ? 'purple' : 'teal'}
                      />
                      <span>
                        <strong>{r.name}</strong>
                        <small className="mono">{r.subtitle}</small>
                      </span>
                    </Link>
                  )}
                </td>
                {r.cells.map((cell, i) => (
                  <td key={i}>{cell}</td>
                ))}
              </tr>
            ))}
          </DataTable>
        ) : (
          <Empty
            title={'No matching ' + kind.toLowerCase()}
            description="Try another search or clear the current filters."
          >
            <button
              className="button"
              onClick={() => {
                setQuery('');
                setFilter('');
                setPage(0);
              }}
            >
              Clear filters
            </button>
          </Empty>
        )}
        <footer className="table-footer">
          <span aria-live="polite">
            {filtered.length ? current * size + 1 : 0}–
            {Math.min((current + 1) * size, filtered.length)} of{' '}
            {filtered.length} {kind.toLowerCase()}
          </span>
          <div>
            <button
              className="icon-btn"
              aria-label="Previous page"
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <span>
              {current + 1} / {pageCount}
            </span>
            <button
              className="icon-btn"
              aria-label="Next page"
              disabled={current + 1 >= pageCount}
              onClick={() => setPage(current + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </footer>
      </section>
    </>
  );
}
