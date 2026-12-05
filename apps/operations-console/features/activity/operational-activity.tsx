'use client';

import { useOperationsApi, useQuery } from '../../data';
import {
  EmptyState,
  ErrorState,
  PageHeader,
  PanelHeader,
  Skeleton,
} from '../../components/ui';
import { ActivityRowsList } from '../dashboard/operations-dashboard';

export function OperationalActivity() {
  const api = useOperationsApi();
  const query = useQuery(['activity'], (signal) => api.listActivity({ signal }));

  return (
    <>
      <PageHeader
        title="Activity log"
        description="A chronological record of operational events across the fleet."
      />
      <section className="panel">
        <PanelHeader title="Operational audit timeline" />
        {query.isLoading ? (
          <div className="panel-pad">
            <Skeleton label="Loading activity log" />
          </div>
        ) : query.isError ? (
          <ErrorState
            title="Activity log unavailable"
            error={query.error}
            onRetry={query.refetch}
          />
        ) : query.data && query.data.length > 0 ? (
          <ActivityRowsList items={query.data} />
        ) : (
          <EmptyState
            title="No activity recorded"
            description="Audited operational events will appear here."
          />
        )}
      </section>
    </>
  );
}
