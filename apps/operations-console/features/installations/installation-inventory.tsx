'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowDownUp, Cpu, ListFilter, Plus } from 'lucide-react';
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
  ShadcnSelect,
  Skeleton,
  StatusBadge,
} from '../../components/ui';

const INSTALLATION_FILTERS = [
  'Healthy',
  'Degraded',
  'Offline',
  'Stale',
  'Unknown',
  'Expiring',
];

function healthLabel(health: string): string {
  if (health === 'DOWN') return 'Offline';
  if (health === 'DEGRADED') return 'Degraded';
  if (health === 'STALE') return 'Stale';
  if (health === 'UNKNOWN') return 'Unknown';
  return 'Healthy';
}

export function InstallationInventory({
  initialFilter = '',
}: {
  initialFilter?: string;
}) {
  const api = useOperationsApi();
  const { session } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState(
    INSTALLATION_FILTERS.includes(initialFilter) ? initialFilter : '',
  );
  const [sort, setSort] = useState<'id' | 'asc' | 'desc'>('id');
  const [page, setPage] = useState(0);

  const query = useQuery(
    ['installations', page, search, filter, sort],
    (signal) =>
      api.listInstallations(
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

  const canManage = hasPermission(session, 'installations:manage');

  return (
    <>
      <PageHeader
        title="Installations"
        description="Inspect registered products, evidence freshness and licence coverage across sites."
        action={
          canManage ? (
            <Link className="button primary" href="/installations/new">
              <Plus size={16} />
              Register installation
            </Link>
          ) : undefined
        }
      />

      <section className="panel">
        <div className="panel-head">
          <div className="title-with-icon">
            <h2>Installation inventory</h2>
            {query.data && (
              <span className="count-pill">{query.data.total}</span>
            )}
          </div>
        </div>

        <FilterBar>
          <SearchField
            ariaLabel="Search installations"
            placeholder="Search installations…"
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(0);
            }}
          />
          <ShadcnSelect
            ariaLabel="Filter installations"
            icon={<ListFilter size={15} />}
            value={filter}
            onChange={(nextVal) => {
              setFilter(nextVal);
              setPage(0);
            }}
            options={[{ value: '', label: 'All statuses' }, ...INSTALLATION_FILTERS.map((v) => ({ value: v, label: v }))]}
          />
          <ShadcnSelect
            ariaLabel="Sort records"
            icon={<ArrowDownUp size={15} />}
            value={sort}
            onChange={(nextVal) => {
              setSort(nextVal as 'id' | 'asc' | 'desc');
              setPage(0);
            }}
            options={[
              { value: 'id', label: 'Record ID' },
              { value: 'asc', label: 'Name A–Z' },
              { value: 'desc', label: 'Name Z–A' },
            ]}
          />
        </FilterBar>

        {query.isLoading ? (
          <div className="panel-pad">
            <Skeleton label="Loading installations" />
          </div>
        ) : query.isError ? (
          <ErrorState
            title="Installation inventory unavailable"
            error={query.error}
            onRetry={query.refetch}
          />
        ) : query.data && query.data.items.length > 0 ? (
          <>
            <DataTable
              headers={[
                'Installation',
                'Site',
                'Version',
                'Licence remaining',
                'Freshness',
                'Health',
              ]}
              caption="Installations directory"
            >
              {query.data.items.map((inst) => (
                <tr key={inst.id}>
                  <td>
                    <Link
                      className="table-identity"
                      href={`/installations/${inst.id}`}
                    >
                      <IconTile icon={Cpu} tone="teal" />
                      <span>
                        <strong>{inst.productName}</strong>
                        <small className="mono">{inst.id}</small>
                      </span>
                    </Link>
                  </td>
                  <td>
                    <Link href={`/sites/${inst.siteId}`}>{inst.siteName}</Link>
                  </td>
                  <td className="mono">
                    {inst.version ? `v${inst.version}` : 'Unverified'}
                  </td>
                  <td>
                    {inst.entitlement.daysRemaining !== null
                      ? `${inst.entitlement.daysRemaining} days`
                      : 'Unassigned'}
                  </td>
                  <td>
                    <StatusBadge value={inst.freshness} />
                  </td>
                  <td>
                    <StatusBadge value={healthLabel(inst.currentHealth)} />
                  </td>
                </tr>
              ))}
            </DataTable>
            <Pagination
              page={query.data.page}
              pageSize={query.data.pageSize}
              pageCount={query.data.pageCount}
              total={query.data.total}
              itemLabel="installations"
              onPageChange={setPage}
            />
          </>
        ) : (
          <EmptyState
            title="No matching installations"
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
