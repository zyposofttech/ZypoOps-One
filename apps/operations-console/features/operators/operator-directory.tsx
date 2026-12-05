'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ListFilter, Plus, ShieldCheck } from 'lucide-react';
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

const STATUS_FILTERS = ['ACTIVE', 'INVITED', 'DEACTIVATED'];

export function OperatorDirectory() {
  const api = useOperationsApi();
  const { session } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(0);

  const query = useQuery(['operators', page, search, filter], (signal) =>
    api.listOperators(
      { page, pageSize: 10, search, filter },
      { signal },
    ),
  );

  const canManage = hasPermission(session, 'operators:manage');

  return (
    <>
      <PageHeader
        title="Operators"
        description="Manage individual operator accounts, least-privilege roles and tenant/site assignments."
        action={
          canManage ? (
            <Link href="/operators/new" className="button primary">
              <Plus size={16} />
              Provision operator
            </Link>
          ) : undefined
        }
      />

      <section className="panel">
        <div className="panel-head">
          <div className="title-with-icon">
            <h2>Operator directory</h2>
            {query.data && (
              <span className="count-pill">{query.data.total}</span>
            )}
          </div>
        </div>

        <FilterBar>
          <SearchField
            ariaLabel="Search operators"
            placeholder="Search operators…"
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(0);
            }}
          />
          <label className="select-control">
            <ListFilter size={15} />
            <select
              aria-label="Filter operators"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(0);
              }}
            >
              <option value="">All account states</option>
              {STATUS_FILTERS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </FilterBar>

        {query.isLoading ? (
          <div className="panel-pad">
            <Skeleton label="Loading operators" />
          </div>
        ) : query.isError ? (
          <ErrorState
            title="Operator directory unavailable"
            error={query.error}
            onRetry={query.refetch}
          />
        ) : query.data && query.data.items.length > 0 ? (
          <>
            <DataTable
              headers={[
                'Operator',
                'Roles',
                'MFA',
                'Session',
                'Account status',
              ]}
              caption="Operator directory"
            >
              {query.data.items.map((op) => (
                <tr key={op.id}>
                  <td>
                    <Link className="table-identity" href={`/operators/${op.id}`}>
                      <IconTile icon={ShieldCheck} tone="teal" />
                      <span>
                        <strong>{op.displayName}</strong>
                        <small className="mono">
                          {op.id} · {op.email}
                        </small>
                      </span>
                    </Link>
                  </td>
                  <td className="mono">{op.roles.join(', ')}</td>
                  <td>
                    <StatusBadge
                      value={
                        op.mfaMethod === 'WEBAUTHN_PASSKEY'
                          ? 'WebAuthn'
                          : 'Pending MFA'
                      }
                      tone={
                        op.mfaMethod === 'WEBAUTHN_PASSKEY' ? 'green' : 'amber'
                      }
                    />
                  </td>
                  <td>
                    <StatusBadge
                      value={op.sessionStatus}
                      tone={
                        op.sessionStatus === 'ACTIVE'
                          ? 'green'
                          : op.sessionStatus === 'REVOKED'
                            ? 'red'
                            : 'neutral'
                      }
                    />
                  </td>
                  <td>
                    <StatusBadge
                      value={op.status}
                      tone={
                        op.status === 'ACTIVE'
                          ? 'green'
                          : op.status === 'INVITED'
                            ? 'blue'
                            : 'red'
                      }
                    />
                  </td>
                </tr>
              ))}
            </DataTable>
            <Pagination
              page={query.data.page}
              pageSize={query.data.pageSize}
              pageCount={query.data.pageCount}
              total={query.data.total}
              itemLabel="operators"
              onPageChange={setPage}
            />
          </>
        ) : (
          <EmptyState
            title="No matching operators"
            description="Try another search or clear the current filters."
          >
            <button
              type="button"
              className="button"
              onClick={() => {
                setSearch('');
                setFilter('');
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
