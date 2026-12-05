'use client';

import { useOperationsApi, useQuery } from '../../data';
import {
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
} from '../../components/ui';
import { DeploymentRowsTable } from '../dashboard/operations-dashboard';

export function DeploymentOverview() {
  const api = useOperationsApi();
  const query = useQuery(['deployments'], (signal) =>
    api.listDeployments({ signal }),
  );

  return (
    <>
      <PageHeader
        title="Deployments"
        description="Review the latest product rollouts and their verified receipt outcomes."
      />
      <section className="panel">
        {query.isLoading ? (
          <div className="panel-pad">
            <Skeleton label="Loading deployments" />
          </div>
        ) : query.isError ? (
          <ErrorState
            title="Deployment overview unavailable"
            error={query.error}
            onRetry={query.refetch}
          />
        ) : query.data && query.data.length > 0 ? (
          <DeploymentRowsTable deployments={query.data} />
        ) : (
          <EmptyState
            title="No deployments recorded"
            description="Verified rollout jobs will appear here once dispatched."
          />
        )}
      </section>
    </>
  );
}
