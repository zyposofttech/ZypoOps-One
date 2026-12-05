'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowDownUp, ListFilter, MapPin, Plus } from 'lucide-react';
import { hasPermission, useAuth } from '../../auth';
import { useOperationsApi, useQuery } from '../../data';
import {
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  IconTile,
  PageHeader,
  Pagination,
  SearchField,
  Skeleton,
  StatusBadge,
} from '../../components/ui';

const HEALTH_FILTERS = ['Healthy', 'Degraded', 'Offline', 'Stale', 'Unknown'];

function healthLabel(health: string): string {
  if (health === 'DOWN') return 'Offline';
  if (health === 'DEGRADED') return 'Degraded';
  if (health === 'STALE') return 'Stale';
  if (health === 'UNKNOWN') return 'Unknown';
  return 'Healthy';
}

export function SiteDirectory() {
  const api = useOperationsApi();
  const { session } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState<'id' | 'asc' | 'desc'>('id');
  const [page, setPage] = useState(0);

  const query = useQuery(['sites', page, search, filter, sort], (signal) =>
    api.listSites(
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

  const canManageSites = hasPermission(session, 'sites:manage');

  return (
    <>
      <PageHeader
        title="Sites"
        description="Explore site locations, connectivity and installed products."
        action={
          canManageSites ? (
            <Link className="button primary" href="/sites/new">
              <Plus size={16} />
              Register site
            </Link>
          ) : undefined
        }
      />

      <section className="panel">
        <div className="panel-head">
          <div className="title-with-icon">
            <h2>Site directory</h2>
            {query.data && (
              <span className="count-pill">{query.data.total}</span>
            )}
          </div>
        </div>

        <FilterBar>
          <SearchField
            ariaLabel="Search sites"
            placeholder="Search sites…"
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(0);
            }}
          />
          <label className="select-control">
            <ListFilter size={15} />
            <select
              aria-label="Filter sites"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(0);
              }}
            >
              <option value="">All health states</option>
              {HEALTH_FILTERS.map((f) => (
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
            <Skeleton label="Loading sites" />
          </div>
        ) : query.isError ? (
          <ErrorState
            title="Site directory unavailable"
            error={query.error}
            onRetry={query.refetch}
          />
        ) : query.data && query.data.items.length > 0 ? (
          <>
            <DataTable
              headers={['Site', 'Customer', 'City', 'Connectivity', 'Health']}
              caption="Sites directory"
            >
              {query.data.items.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Link className="table-identity" href={`/sites/${s.id}`}>
                      <IconTile icon={MapPin} tone="purple" />
                      <span>
                        <strong>{s.name}</strong>
                        <small className="mono">{s.id}</small>
                      </span>
                    </Link>
                  </td>
                  <td>
                    <Link href={`/customers/${s.customerId}`}>
                      {s.customerName}
                    </Link>
                  </td>
                  <td>{s.city}</td>
                  <td>
                    {s.onlineCount} / {s.installationCount} online
                  </td>
                  <td>
                    <StatusBadge value={healthLabel(s.aggregateHealth)} />
                  </td>
                </tr>
              ))}
            </DataTable>
            <Pagination
              page={query.data.page}
              pageSize={query.data.pageSize}
              pageCount={query.data.pageCount}
              total={query.data.total}
              itemLabel="sites"
              onPageChange={setPage}
            />
          </>
        ) : (
          <EmptyState
            title="No matching sites"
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
