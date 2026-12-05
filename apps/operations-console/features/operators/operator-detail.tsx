'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldOff, UserCheck, UserX } from 'lucide-react';
import { hasPermission, useAuth } from '../../auth';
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
  ErrorState,
  PageHeader,
  PanelHeader,
  Skeleton,
  StatusBadge,
  useToast,
} from '../../components/ui';
import { ActivityRowsList } from '../dashboard/operations-dashboard';

export function OperatorDetail({ id }: { id: string }) {
  const api = useOperationsApi();
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [confirmAction, setConfirmAction] = useState<
    'deactivate' | 'activate' | 'revoke' | null
  >(null);

  const query = useQuery(['operators', 'detail', id], (signal) =>
    api.getOperatorById(id, { signal }),
  );

  const statusMutation = useMutation(
    (nextStatus: 'ACTIVE' | 'DEACTIVATED', signal) =>
      api.updateOperatorStatus(id, nextStatus, { signal }),
    {
      onSuccess: (updated) => {
        queryClient.invalidateQueries(['operators']);
        setConfirmAction(null);
        notify({
          title: `Operator ${updated.status.toLowerCase()}`,
          description: `${updated.displayName} (${updated.email})`,
          tone: 'success',
        });
      },
    },
  );

  const revokeMutation = useMutation(
    (_: void, signal) => api.revokeOperatorSessions(id, { signal }),
    {
      onSuccess: (updated) => {
        queryClient.invalidateQueries(['operators']);
        setConfirmAction(null);
        notify({
          title: 'Active sessions revoked',
          description: `Sessions revoked for ${updated.displayName}.`,
          tone: 'warning',
        });
      },
    },
  );

  if (query.isLoading) {
    return <Skeleton label="Loading operator account" />;
  }

  if (query.isError || !query.data) {
    return (
      <section className="panel">
        <ErrorState
          title="Operator not found"
          error={query.error}
          onRetry={query.error?.code === 'NOT_FOUND' ? undefined : query.refetch}
        >
          <Link href="/operators" className="button">
            Operator directory
          </Link>
        </ErrorState>
      </section>
    );
  }

  const { operator, activity } = query.data;
  const canManage = hasPermission(session, 'operators:manage');

  return (
    <>
      <Link href="/operators" className="back-link">
        <ArrowLeft size={14} />
        Operators
      </Link>

      <PageHeader
        title={operator.displayName}
        description={`${operator.id} · ${operator.email}`}
        action={
          <div className="header-actions">
            <StatusBadge
              value={operator.status}
              tone={
                operator.status === 'ACTIVE'
                  ? 'green'
                  : operator.status === 'INVITED'
                    ? 'blue'
                    : 'red'
              }
            />
            {canManage && operator.status !== 'DEACTIVATED' && (
              <Button
                variant="secondary"
                icon={<ShieldOff size={14} />}
                onClick={() => setConfirmAction('revoke')}
              >
                Revoke sessions
              </Button>
            )}
            {canManage &&
              (operator.status === 'DEACTIVATED' ? (
                <Button
                  variant="primary"
                  icon={<UserCheck size={14} />}
                  onClick={() => setConfirmAction('activate')}
                >
                  Activate account
                </Button>
              ) : (
                <Button
                  variant="danger"
                  icon={<UserX size={14} />}
                  onClick={() => setConfirmAction('deactivate')}
                >
                  Deactivate
                </Button>
              ))}
          </div>
        }
      />

      <DetailPanel
        title="Identity & session posture"
        facts={[
          ['IdP subject', operator.idpSubject],
          ['MFA method', operator.mfaMethod],
          ['Session status', operator.sessionStatus],
          ['Assigned roles', operator.roles.join(', ')],
        ]}
      />

      <section className="panel spaced">
        <PanelHeader
          title="Tenant and site assignments"
          note="Authoritative scope enforced by server-side RBAC and PostgreSQL RLS."
        />
        <DataTable
          caption="Operator scope assignments"
          headers={['Role', 'Tenant scope', 'Site scope', 'Valid until']}
        >
          {operator.assignments.map((a, idx) => (
            <tr key={`${a.role}-${idx}`}>
              <td className="mono">{a.role}</td>
              <td>{a.tenantName}</td>
              <td>{a.siteName ?? 'All sites in tenant'}</td>
              <td>{a.validUntil ? a.validUntil.slice(0, 10) : 'Indefinite'}</td>
            </tr>
          ))}
        </DataTable>
      </section>

      <section className="panel spaced">
        <PanelHeader title="Operator activity history" />
        <ActivityRowsList items={activity} />
      </section>

      {confirmAction === 'deactivate' && (
        <ConfirmationDialog
          title="Deactivate operator account"
          description={`Deactivating ${operator.displayName} immediately revokes active sessions and blocks console access.`}
          confirmLabel="Deactivate account"
          destructive
          loading={statusMutation.isPending}
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => void statusMutation.mutateAsync('DEACTIVATED')}
        />
      )}

      {confirmAction === 'activate' && (
        <ConfirmationDialog
          title="Activate operator account"
          description={`Re-enable ${operator.displayName} with their assigned least-privilege roles?`}
          confirmLabel="Activate account"
          loading={statusMutation.isPending}
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => void statusMutation.mutateAsync('ACTIVE')}
        />
      )}

      {confirmAction === 'revoke' && (
        <ConfirmationDialog
          title="Revoke active sessions"
          description={`Force ${operator.displayName} to re-authenticate via Zyposoft SSO + WebAuthn MFA?`}
          confirmLabel="Revoke sessions"
          destructive
          loading={revokeMutation.isPending}
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => void revokeMutation.mutateAsync(undefined)}
        />
      )}
    </>
  );
}
