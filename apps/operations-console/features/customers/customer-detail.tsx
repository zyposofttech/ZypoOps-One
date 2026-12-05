'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, MapPin, Plus } from 'lucide-react';
import { hasPermission, useAuth } from '../../auth';
import type { CanonicalCustomerLifecycle } from '../../contracts';
import {
  useMutation,
  useOperationsApi,
  useQuery,
  useQueryClient,
} from '../../data';
import {
  Button,
  ConfirmationDialog,
  DataTable,
  DetailPanel,
  EmptyState,
  ErrorState,
  IconTile,
  PageHeader,
  PanelHeader,
  Skeleton,
  StatusBadge,
  useToast,
} from '../../components/ui';
import { ActivityRowsList } from '../dashboard/operations-dashboard';

function siteHealthLabel(health: string): string {
  if (health === 'DOWN') return 'Offline';
  if (health === 'DEGRADED') return 'Degraded';
  if (health === 'STALE') return 'Stale';
  if (health === 'UNKNOWN') return 'Unknown';
  return 'Healthy';
}

export function CustomerDetail({ id }: { id: string }) {
  const api = useOperationsApi();
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [pendingStatus, setPendingStatus] =
    useState<CanonicalCustomerLifecycle | null>(null);

  const query = useQuery(['customers', 'detail', id], (signal) =>
    api.getCustomerById(id, { signal }),
  );

  const lifecycleMutation = useMutation(
    (nextStatus: CanonicalCustomerLifecycle, signal) => {
      const c = query.data!.customer;
      return api.updateCustomer(
        c.id,
        {
          status: nextStatus,
          contractRef: c.contractRef,
          supportTier: c.supportTier,
          contactRef: c.contactRef,
          approverRef: c.approverRef,
          deploymentConstraint: c.deploymentConstraint,
        },
        { signal },
      );
    },
    {
      onSuccess: (updated) => {
        queryClient.invalidateQueries(['customers']);
        queryClient.invalidateQueries(['fleet']);
        setPendingStatus(null);
        notify({
          title: 'Customer lifecycle updated',
          description: `${updated.legalName} is now ${updated.canonicalLifecycle}.`,
          tone: 'success',
        });
      },
    },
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

  const { customer, sites, activity } = query.data;
  const canManageCustomer = hasPermission(session, 'customers:manage');
  const canManageSites = hasPermission(session, 'sites:manage');
  const totalInstallations = sites.reduce((acc, s) => acc + s.installationCount, 0);

  return (
    <>
      <Link className="back-link" href="/customers">
        <ArrowLeft size={14} />
        Customers
      </Link>

      <PageHeader
        title={customer.legalName}
        description={`${customer.id} · Canonical lifecycle: ${customer.canonicalLifecycle}`}
        action={
          <div className="header-actions">
            <StatusBadge value={customer.lifecycle} />
            {canManageSites && customer.canonicalLifecycle !== 'EXITED' && (
              <Link
                href={`/sites/new?customerId=${encodeURIComponent(customer.id)}`}
                className="button primary"
              >
                <Plus size={15} />
                Register site
              </Link>
            )}
          </div>
        }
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
          ['Registered installations', String(totalInstallations)],
        ]}
      />

      {canManageCustomer && (
        <section className="panel spaced">
          <PanelHeader
            title="Lifecycle governance"
            note="ACTIVE and SUSPENDED_FOR_ONBOARDING may transition between each other or exit. EXITED preserves history and requires formal approval to reactivate (LIFECYCLE_APPROVAL_REQUIRED)."
          />
          <div className="lifecycle-bar">
            {customer.canonicalLifecycle === 'EXITED' ? (
              <span className="lifecycle-locked">
                This customer is EXITED. Reactivation is blocked in the UI and
                requires an approved lifecycle ceremony
                (LIFECYCLE_APPROVAL_REQUIRED).
              </span>
            ) : (
              <>
                {customer.canonicalLifecycle !== 'ACTIVE' && (
                  <Button
                    variant="primary"
                    onClick={() => setPendingStatus('ACTIVE')}
                  >
                    Mark ACTIVE
                  </Button>
                )}
                {customer.canonicalLifecycle !== 'SUSPENDED_FOR_ONBOARDING' && (
                  <Button
                    variant="secondary"
                    onClick={() => setPendingStatus('SUSPENDED_FOR_ONBOARDING')}
                  >
                    Suspend for onboarding
                  </Button>
                )}
                <Button
                  variant="danger"
                  onClick={() => setPendingStatus('EXITED')}
                >
                  Mark EXITED
                </Button>
              </>
            )}
          </div>
        </section>
      )}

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

      <section className="panel spaced">
        <PanelHeader title="Scoped operational activity" />
        {activity.length > 0 ? (
          <ActivityRowsList items={activity} />
        ) : (
          <EmptyState
            title="No operational activity yet"
            description="Audited events for this customer's sites will appear here."
          />
        )}
      </section>

      {pendingStatus && (
        <ConfirmationDialog
          title={`Transition customer to ${pendingStatus}`}
          description={
            pendingStatus === 'EXITED'
              ? `Marking ${customer.legalName} as EXITED preserves all installations and evidence. Reactivation later requires formal approval (LIFECYCLE_APPROVAL_REQUIRED).`
              : `Update ${customer.legalName} lifecycle state to ${pendingStatus}?`
          }
          confirmLabel={`Confirm ${pendingStatus}`}
          destructive={pendingStatus === 'EXITED'}
          loading={lifecycleMutation.isPending}
          onCancel={() => setPendingStatus(null)}
          onConfirm={() => void lifecycleMutation.mutateAsync(pendingStatus)}
        />
      )}
    </>
  );
}
