'use client';

import Link from 'next/link';
import { ArrowLeft, Cpu } from 'lucide-react';
import { useOperationsApi, useQuery } from '../../data';
import {
  DataTable,
  DetailPanel,
  EmptyState,
  ErrorState,
  PageHeader,
  PanelHeader,
  Skeleton,
  StatusBadge,
} from '../../components/ui';

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(iso));
}

function healthLabel(health: string): string {
  if (health === 'DOWN') return 'Offline';
  if (health === 'DEGRADED') return 'Degraded';
  if (health === 'STALE') return 'Stale';
  if (health === 'UNKNOWN') return 'Unknown';
  return 'Healthy';
}

export function SiteDetail({ id }: { id: string }) {
  const api = useOperationsApi();
  const query = useQuery(['sites', 'detail', id], (signal) =>
    api.getSiteById(id, { signal }),
  );

  if (query.isLoading) {
    return <Skeleton label="Loading site record" />;
  }

  if (query.isError || !query.data) {
    const notFound = query.error?.code === 'NOT_FOUND';
    return (
      <section className="panel">
        <ErrorState
          title={notFound ? 'Site not found' : 'Site record unavailable'}
          description={
            notFound
              ? 'Check the site address or return to the site directory.'
              : query.error?.message
          }
          error={query.error}
          onRetry={notFound ? undefined : query.refetch}
        >
          <Link href="/sites" className="button">
            Site directory
          </Link>
        </ErrorState>
      </section>
    );
  }

  const { site, customer, installations } = query.data;

  return (
    <>
      <Link href="/sites" className="back-link">
        <ArrowLeft size={14} />
        Sites
      </Link>

      <PageHeader
        title={site.name}
        description={`${site.id} · ${site.siteCode} · ${site.city}`}
        action={<StatusBadge value={healthLabel(site.aggregateHealth)} />}
      />

      <DetailPanel
        title="Site details"
        facts={[
          ['Region', site.region],
          ['Deployment profile', site.deploymentProfile],
          [
            'Connectivity',
            `${site.onlineCount} of ${site.installationCount} online (${site.connectivityProfile})`,
          ],
          ['Data location', 'Customer site (local authority)'],
          ['Timezone', site.timezone],
          ['Maintenance window', site.maintenanceWindow],
        ]}
      />

      <p className="owner-line">
        Customer organisation{' '}
        <Link href={`/customers/${customer.id}`}>{customer.legalName}</Link>
      </p>

      <section className="panel">
        <PanelHeader
          title="Installation inventory"
          note="Product versions, health freshness and entitlement coverage at this site."
        />
        {installations.length > 0 ? (
          <DataTable
            caption="Site installation inventory"
            headers={[
              'Product / installation',
              'Version',
              'Connectivity',
              'Health',
              'Evidence freshness',
              'Licence expiry',
            ]}
          >
            {installations.map((i) => (
              <tr id={i.id} key={i.id}>
                <td>
                  <span className="table-identity">
                    <span className="icon-tile teal">
                      <Cpu size={17} />
                    </span>
                    <span>
                      <strong>{i.productName}</strong>
                      <small className="mono">{i.id}</small>
                    </span>
                  </span>
                </td>
                <td className="mono">v{i.version}</td>
                <td>
                  <StatusBadge
                    value={i.connectivity === 'OFFLINE' ? 'Offline' : 'Online'}
                  />
                </td>
                <td>
                  <StatusBadge value={healthLabel(i.currentHealth)} />
                </td>
                <td>
                  <StatusBadge value={i.freshness} />
                </td>
                <td>{formatDate(i.entitlement.expiresAt)}</td>
              </tr>
            ))}
          </DataTable>
        ) : (
          <EmptyState
            title="No installations registered"
            description="Installations will appear here once registered and enrolled for this site."
          />
        )}
      </section>
    </>
  );
}
