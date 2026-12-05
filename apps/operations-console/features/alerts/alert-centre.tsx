'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useOperationsApi, useQuery } from '../../data';
import {
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  StatusBadge,
} from '../../components/ui';

export function AlertCentre() {
  const api = useOperationsApi();
  const query = useQuery(['alerts'], (signal) => api.listAlerts({ signal }));

  return (
    <>
      <PageHeader
        title="Alert centre"
        description="Review open fleet conditions and their affected installations."
      />
      <section className="panel">
        {query.isLoading ? (
          <div className="panel-pad">
            <Skeleton label="Loading alerts" />
          </div>
        ) : query.isError ? (
          <ErrorState
            title="Alert centre unavailable"
            error={query.error}
            onRetry={query.refetch}
          />
        ) : query.data && query.data.length > 0 ? (
          <DataTable
            caption="Open alert groups"
            headers={[
              'Condition',
              'Priority',
              'Affected installations',
              'Review',
            ]}
          >
            {query.data.map((a) => (
              <tr key={a.id}>
                <td>
                  <strong>{a.title}</strong>
                  <small>{a.detail}</small>
                </td>
                <td>
                  <StatusBadge value={a.severity} />
                </td>
                <td>{a.count}</td>
                <td>
                  <Link
                    className="text-link"
                    href={`/installations?filter=${a.filterKey}`}
                  >
                    View records <ArrowRight size={14} />
                  </Link>
                </td>
              </tr>
            ))}
          </DataTable>
        ) : (
          <EmptyState
            title="No open alerts"
            description="All monitored fleet conditions are currently healthy."
          />
        )}
      </section>
    </>
  );
}
