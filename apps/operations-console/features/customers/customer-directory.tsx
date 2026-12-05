'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowDownUp, ListFilter, Plus } from 'lucide-react';
import { hasPermission, useAuth } from '../../auth';
import { useOperationsApi, useQuery } from '../../data';
import {
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  PageHeader,
  Pagination,
  SearchField,
  Skeleton,
  StatusBadge,
} from '../../components/ui';

const LIFECYCLE_FILTERS = ['Active', 'Onboarding', 'Suspended', 'Exited'];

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

export function CustomerDirectory() {
  const api = useOperationsApi();
  const { session } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState<'id' | 'asc' | 'desc'>('id');
  const [page, setPage] = useState(0);

  const query = useQuery(
    ['customers', page, search, filter, sort],
    (signal) =>
      api.listCustomers(
        {
          page,
          pageSize: 10,
          search,
          filter,
          sortBy: sort === 'id' ? 'id' : 'name',
          sortDirection: sort === 'desc' ? 'desc' : 'asc',
        },
        { signal },
      ),
  );

  const canRegister = hasPermission(session, 'customers:register');

  return (
    <>
      <PageHeader
        title="Customers"
        description="Manage customer organisations, support tiers and lifecycle status."
        action={
          canRegister ? (
            <Link className="button primary" href="/customers/new">
              <Plus size={16} />
              Onboard customer
            </Link>
          ) : undefined
        }
      />

      <section className="panel">
        <div className="panel-head">
          <div className="title-with-icon">
            <h2>Customer directory</h2>
            {query.data && (
              <span className="count-pill">{query.data.total}</span>
            )}
          </div>
        </div>

        <FilterBar>
          <SearchField
            ariaLabel="Search customers"
            placeholder="Search customers…"
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(0);
            }}
          />
          <label className="select-control">
            <ListFilter size={15} />
            <select
              aria-label="Filter customers"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(0);
              }}
            >
              <option value="">All lifecycles</option>
              {LIFECYCLE_FILTERS.map((f) => (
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
                setSort(e.target.value as 'id' | 'asc' | 'desc');
                setPage(0);
              }}
            >
              <option value="id">Record ID</option>
              <option value="asc">Name A–Z</option>
              <option value="desc">Name Z–A</option>
            </select>
          </label>
        </FilterBar>

        {query.isLoading ? (
          <div className="panel-pad">
            <Skeleton label="Loading customers" />
          </div>
        ) : query.isError ? (
          <ErrorState
            title="Customer directory unavailable"
            error={query.error}
            onRetry={query.refetch}
          />
        ) : query.data && query.data.items.length > 0 ? (
          <>
            <DataTable
              headers={['Customer', 'Region', 'Support tier', 'Sites', 'Lifecycle']}
              caption="Customers directory"
            >
              {query.data.items.map((c) => (
                <tr key={c.id}>
                  <td>
                    <CustomerIdentity
                      name={c.legalName}
                      id={c.id}
                      href={`/customers/${c.id}`}
                    />
                  </td>
                  <td>{c.region}</td>
                  <td>{c.supportTier}</td>
                  <td>{c.siteCount}</td>
                  <td>
                    <StatusBadge value={c.lifecycle} />
                  </td>
                </tr>
              ))}
            </DataTable>
            <Pagination
              page={query.data.page}
              pageSize={query.data.pageSize}
              pageCount={query.data.pageCount}
              total={query.data.total}
              itemLabel="customers"
              onPageChange={setPage}
            />
          </>
        ) : (
          <EmptyState
            title="No matching customers"
            description="Try another search or clear the current filters."
          >
            <button
              type="button"
              className="button"
              onClick={() => {
                setSearch('');
                setFilter('');
                setSort('id');
                setPage(0);
              }}
            >
              Clear filters
            </button>
          </EmptyState>
        )}
      </section>
    </>
  );
}
