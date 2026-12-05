'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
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
import { ActivityRowsList } from '../dashboard/operations-dashboard';

export function InstallationDetail({ id }: { id: string }) {
  const api = useOperationsApi();
  const query = useQuery(['installations', 'detail', id], (signal) =>
    api.getInstallationById(id, { signal }),
  );

  if (query.isLoading) {
    return <Skeleton label="Loading installation record" />;
  }

  if (query.isError || !query.data) {
    return (
      <section className="panel">
        <ErrorState
          title="Installation not found"
          error={query.error}
          onRetry={query.error?.code === 'NOT_FOUND' ? undefined : query.refetch}
        >
          <Link href="/installations" className="button">
            Installation inventory
          </Link>
        </ErrorState>
      </section>
    );
  }

  const { installation, site, customer, history } = query.data;

  return (
    <>
      <Link href="/installations" className="back-link">
        <ArrowLeft size={14} />
        Installations
      </Link>

      <PageHeader
        title={installation.productName}
        description={`${installation.id} · Epoch ${installation.installationEpoch} · ${site.name}`}
        action={<StatusBadge value={installation.currentHealth} />}
      />

      <DetailPanel
        title="Installation identity & posture"
        facts={[
          ['Registration status', installation.registrationStatus],
          ['Agent association', installation.agentStatus],
          ['Version', installation.version ? `v${installation.version}` : 'Unverified (not yet deployed)'],
          ['Connectivity', installation.connectivity],
          ['Health freshness', installation.freshness],
          ['Entitlement state', installation.entitlement.state],
        ]}
      />

      <p className="owner-line">
        Site <Link href={`/sites/${site.id}`}>{site.name}</Link> · Customer{' '}
        <Link href={`/customers/${customer.id}`}>{customer.legalName}</Link>
      </p>

      <section className="panel">
        <PanelHeader
          title="Component health breakdown"
          note="Required components (site-agent, local-helper, product) govern aggregate health. Stale evidence is never equated with current health."
        />
        <DataTable
          caption="Component health breakdown"
          headers={[
            'Component',
            'Required',
            'Current state',
            'Last known',
            'Freshness',
            'Diagnostics',
          ]}
        >
          {installation.components.map((c) => (
            <tr key={c.name}>
              <td className="mono">{c.name}</td>
              <td>{c.required ? 'Yes' : 'Optional'}</td>
              <td>
                <StatusBadge value={c.current} />
              </td>
              <td>{c.lastKnown ?? 'None'}</td>
              <td>
                <StatusBadge value={c.freshness} />
              </td>
              <td className="mono">
                {c.diagnostics.length > 0 ? c.diagnostics.join(', ') : '—'}
              </td>
            </tr>
          ))}
        </DataTable>
      </section>

      <section className="panel spaced">
        <PanelHeader title="Installation history" />
        {history.length > 0 ? (
          <ActivityRowsList items={history} />
        ) : (
          <EmptyState
            title="No telemetry or deployment history yet"
            description="Verified Agent events will appear here after enrolment."
          />
        )}
      </section>
    </>
  );
}
