'use client';

import Link from 'next/link';
import { ArrowLeft, MapPin } from 'lucide-react';
import { useOperationsApi, useQuery } from '../../data';
import {
  DataTable,
  DetailPanel,
  EmptyState,
  ErrorState,
  IconTile,
  PageHeader,
  PanelHeader,
  Skeleton,
  StatusBadge,
} from '../../components/ui';

function siteHealthLabel(health: string): string {
  if (health === 'DOWN') return 'Offline';
  if (health === 'DEGRADED') return 'Degraded';
  if (health === 'STALE') return 'Stale';
  if (health === 'UNKNOWN') return 'Unknown';
  return 'Healthy';
}

export function CustomerDetail({ id }: { id: string }) {
  const api = useOperationsApi();
  const query = useQuery(['customers', 'detail', id], (signal) =>
    api.getCustomerById(id, { signal }),
  );

  if (query.isLoading) {
    return <Skeleton label="Loading customer record" />;
  }

  if (query.isError || !query.data) {
    const notFound = query.error?.code === 'NOT_FOUND';
    return (
      <section className="panel">
        <ErrorState
          title={notFound ? 'Customer not found' : 'Customer record unavailable'}
          description={
            notFound
              ? 'This customer record could not be found in the active workspace.'
              : query.error?.message
          }
          error={query.error}
          onRetry={notFound ? undefined : query.refetch}
        >
          <Link href="/customers" className="button">
            Customer directory
          </Link>
        </ErrorState>
      </section>
    );
  }

  const { customer, sites } = query.data;

  return (
    <>
      <Link className="back-link" href="/customers">
        <ArrowLeft size={14} />
        Customers
      </Link>

      <PageHeader
        title={customer.legalName}
        description={`${customer.id} · Canonical lifecycle: ${customer.canonicalLifecycle}`}
        action={<StatusBadge value={customer.lifecycle} />}
      />

      <DetailPanel
        title="Organisation details"
        facts={[
          ['Operating region', customer.region],
          ['Support tier', customer.supportTier],
          ['Operations contact', customer.contactRef],
          ['Contract reference', customer.contractRef],
          ['Approver reference', customer.approverRef],
          ['Deployment constraint', customer.deploymentConstraint],
          ['Registered sites', String(sites.length)],
        ]}
      />

      <section className="panel spaced">
        <PanelHeader title="Registered sites" />
        {sites.length > 0 ? (
          <DataTable
            headers={['Site', 'City', 'Profile', 'Installations', 'Health']}
            caption="Customer sites"
          >
            {sites.map((s) => (
              <tr key={s.id}>
                <td>
                  <Link className="table-identity" href={`/sites/${s.id}`}>
                    <IconTile icon={MapPin} tone="purple" />
                    <span>
                      <strong>{s.name}</strong>
                      <small className="mono">
                        {s.id} · {s.siteCode}
                      </small>
                    </span>
                  </Link>
                </td>
                <td>{s.city}</td>
                <td className="mono">{s.deploymentProfile}</td>
                <td>{s.installationCount}</td>
                <td>
                  <StatusBadge value={siteHealthLabel(s.aggregateHealth)} />
                </td>
              </tr>
            ))}
          </DataTable>
        ) : (
          <EmptyState
            title="No registered sites"
            description="Site records will appear here once they are associated with this customer."
          />
        )}
      </section>
    </>
  );
}
