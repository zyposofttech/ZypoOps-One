'use client';

import { useState } from 'react';
import { ExternalLink, KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../auth';
import {
  useMutation,
  useOperationsApi,
  useQuery,
  useQueryClient,
} from '../../data';
import { Button, ErrorState, PageHeader, Skeleton } from '../../components/ui';

export function MyProfileView() {
  const { session, adapter } = useAuth();
  const api = useOperationsApi();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);

  const profileQuery = useQuery(['profile', 'me'], (signal) =>
    api.getMyProfile({ signal }),
  );

  const revokeMutation = useMutation(
    (_: void, signal) => api.revokeMyOtherSessions({ signal }),
    {
      onSuccess: (res) => {
        setNotice(`Revoked ${res.revokedCount} other active session(s).`);
        queryClient.invalidateQueries(['profile', 'me']);
      },
    },
  );

  async function handleSignOut() {
    const { idpLogoutUrl } = await adapter.signOut();
    if (idpLogoutUrl) {
      window.location.assign(idpLogoutUrl);
    } else {
      window.location.assign('/login?reason=logged_out');
    }
  }

  if (profileQuery.isLoading) {
    return <Skeleton label="Loading operator profile" />;
  }

  if (profileQuery.isError) {
    return (
      <>
        <PageHeader
          title="My Profile"
          description="Registered operator identity, assigned scope, active sessions, and Keycloak security settings."
        />
        <section className="panel">
          <ErrorState
            title="Could not load operator profile"
            error={profileQuery.error}
            onRetry={profileQuery.refetch}
          />
        </section>
      </>
    );
  }

  const profile = profileQuery.data;
  const displayName = profile?.displayName ?? session.operator?.displayName ?? 'Operator';
  const email = profile?.email ?? session.operator?.email ?? 'Unavailable';
  const roles = profile?.roles ?? session.operator?.roles ?? [];

  return (
    <>
      <PageHeader
        title="My Profile"
        description="Registered operator identity, assigned scope, active sessions, and Keycloak security settings."
        action={
          <Button variant="danger" icon={<LogOut size={15} />} onClick={handleSignOut}>
            Sign out
          </Button>
        }
      />

      {revokeMutation.error && (
        <div className="auth-alert auth-alert-error" role="alert" style={{ marginBottom: 18 }}>
          <p>{revokeMutation.error.message}</p>
        </div>
      )}

      {notice && (
        <div className="auth-notice" role="status" style={{ marginBottom: 18 }}>
          <ShieldCheck size={16} />
          <p>{notice}</p>
        </div>
      )}

      <div className="batch3-grid-2">
        <section className="panel panel-pad">
          <h2>Registered identity</h2>
          <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 6 }}>
            Identity and password credentials are managed exclusively by Keycloak. Self-service role escalation is disabled.
          </p>
          <dl style={{ marginTop: 18, display: 'grid', gap: 10, fontSize: 13 }}>
            <div>
              <dt className="eyebrow">Display name</dt>
              <dd style={{ margin: '4px 0 0', fontWeight: 600 }}>{displayName}</dd>
            </div>
            <div>
              <dt className="eyebrow">Work email</dt>
              <dd style={{ margin: '4px 0 0' }}>{email}</dd>
            </div>
            <div>
              <dt className="eyebrow">Assigned roles</dt>
              <dd className="batch3-meta-row" style={{ margin: '6px 0 0' }}>
                {roles.map((r) => (
                  <span key={r} className="batch3-pill accent">
                    {r}
                  </span>
                ))}
              </dd>
            </div>
          </dl>

          <div style={{ marginTop: 22, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {profile?.keycloakAccountUrl && (
              <a
                href={profile.keycloakAccountUrl}
                target="_blank"
                rel="noreferrer"
                className="button primary"
              >
                <KeyRound size={14} />
                Change password &amp; MFA in Keycloak
                <ExternalLink size={13} />
              </a>
            )}
          </div>
        </section>

        <section className="panel panel-pad">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <h2>Active sessions ({profile?.sessions.length ?? 1})</h2>
            <Button
              size="sm"
              loading={revokeMutation.isPending}
              onClick={() => void revokeMutation.mutateAsync(undefined)}
            >
              Revoke other sessions
            </Button>
          </div>
          <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 6 }}>
            Sessions enforce an 8-hour maximum lifetime and 30-minute sliding idle timeout.
          </p>
          <div style={{ marginTop: 16, display: 'grid', gap: 10 }}>
            {(profile?.sessions ?? []).map((s) => (
              <div
                key={s.id}
                style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  border: '1px solid var(--line)',
                  background: 'var(--soft)',
                  fontSize: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                  <span>{s.isCurrent ? 'Current browser session' : 'Other active session'}</span>
                  <span className={s.isCurrent ? 'batch3-pill ok' : 'batch3-pill'}>
                    {s.isCurrent ? 'Active' : 'Signed in'}
                  </span>
                </div>
                <div style={{ color: 'var(--muted)', marginTop: 6 }}>
                  Last activity: {new Date(s.lastActivityAt).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
