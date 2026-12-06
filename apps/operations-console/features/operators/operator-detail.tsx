'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Mail, Plus, ShieldOff, Trash2, UserCheck, UserX } from 'lucide-react';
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
  Select,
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
  const [confirmAction, setConfirmAction] = useState<'deactivate' | 'activate' | 'revoke' | null>(null);
  const [assignTenantId, setAssignTenantId] = useState('');
  const [assignRole, setAssignRole] = useState<'operator' | 'provisioner' | 'readonly_auditor' | 'operations_admin'>('operator');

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

  const retryInviteMutation = useMutation(
    (_: void, signal) => api.retryOperatorInvite(id, { signal }),
    {
      onSuccess: (updated) => {
        queryClient.invalidateQueries(['operators']);
        notify({
          title: 'Keycloak invitation resent',
          description: `Activation email re-dispatched for ${updated.email}.`,
          tone: 'success',
        });
      },
    },
  );

  const addAssignmentMutation = useMutation(
    (input: { tenantId: string; roleCode: string; siteId: string | null }, signal) =>
      api.addOperatorAssignment(id, input, { signal }),
    {
      onSuccess: () => {
        setAssignTenantId('');
        queryClient.invalidateQueries(['operators']);
        notify({ title: 'Assignment added', description: `Granted ${assignRole} scope.`, tone: 'success' });
      },
    },
  );

  const removeAssignmentMutation = useMutation(
    (assignmentId: string, signal) => api.removeOperatorAssignment(id, assignmentId, { signal }),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['operators']);
        notify({ title: 'Assignment removed', description: 'Tenant/site scope revoked.', tone: 'warning' });
      },
    },
  );

  if (query.isLoading) return <Skeleton label="Loading operator account" />;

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
            {canManage && operator.status === 'INVITED' && (
              <Button
                variant="secondary"
                loading={retryInviteMutation.isPending}
                icon={<Mail size={14} />}
                onClick={() => void retryInviteMutation.mutateAsync(undefined)}
              >
                Retry invite
              </Button>
            )}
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
          headers={
            canManage
              ? ['Role', 'Tenant scope', 'Site scope', 'Valid until', 'Actions']
              : ['Role', 'Tenant scope', 'Site scope', 'Valid until']
          }
        >
          {operator.assignments.map((a, idx) => {
            const assignmentId = (a as { id?: string }).id;
            return (
              <tr key={assignmentId ?? `${a.role}-${idx}`}>
                <td className="mono">{a.role}</td>
                <td>{a.tenantName}</td>
                <td>{a.siteName ?? 'All sites in tenant'}</td>
                <td>{a.validUntil ? a.validUntil.slice(0, 10) : 'Indefinite'}</td>
                {canManage && (
                  <td>
                    {assignmentId ? (
                      <Button
                        size="sm"
                        variant="danger"
                        loading={removeAssignmentMutation.isPending}
                        icon={<Trash2 size={13} />}
                        onClick={() => void removeAssignmentMutation.mutateAsync(assignmentId)}
                      >
                        Remove
                      </Button>
                    ) : (
                      '—'
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </DataTable>
        {canManage && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!assignTenantId.trim()) return;
              void addAssignmentMutation.mutateAsync({
                tenantId: assignTenantId.trim(),
                roleCode: assignRole,
                siteId: null,
              });
            }}
            className="panel-pad"
            style={{
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
              alignItems: 'center',
              borderTop: '1px solid var(--line)',
            }}
          >
            <input
              value={assignTenantId}
              onChange={(e) => setAssignTenantId(e.target.value)}
              placeholder="Tenant UUID"
              className="search-field"
              style={{ flex: 1, minWidth: 220, height: 38, padding: '0 10px' }}
              required
            />
            <div style={{ minWidth: 180 }}>
              <Select
                value={assignRole}
                onChange={(e) => setAssignRole(e.target.value as typeof assignRole)}
              >
                <option value="operator">operator</option>
                <option value="provisioner">provisioner</option>
                <option value="readonly_auditor">readonly_auditor</option>
                <option value="operations_admin">operations_admin</option>
              </Select>
            </div>
            <Button
              type="submit"
              size="sm"
              variant="primary"
              loading={addAssignmentMutation.isPending}
              icon={<Plus size={14} />}
            >
              Add assignment
            </Button>
          </form>
        )}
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
