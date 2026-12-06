'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../auth';
import { useDataLayer } from '../../data';
import { Button, PageHeader, Skeleton } from '../../components/ui';

interface ProfilePayload {
  operatorId: string;
  subjectId: string;
  issuer: string;
  displayName: string;
  email: string;
  roles: string[];
  permissions: string[];
  authorizedTenants: string[];
  authorizedSites: Array<{ tenantId: string; siteId: string | null }>;
  keycloakAccountUrl: string;
  sessions: Array<{
    id: string;
    isCurrent: boolean;
    issuedAt: string;
    lastActivityAt: string;
    expiresAt: string;
  }>;
}

export function MyProfileView() {
  const { session, adapter } = useAuth();
  const { config } = useDataLayer();
  const [profile, setProfile] = useState<ProfilePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!config.apiBaseUrl) {
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`${config.apiBaseUrl}/api/v1/profile/me`, {
          credentials: 'include',
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { message?: string };
          if (active) setLoadError(err.message ?? `Failed to load profile (HTTP ${res.status}).`);
          return;
        }
        if (active) {
          setProfile((await res.json()) as ProfilePayload);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [config.apiBaseUrl]);

  async function handleRevokeOthers() {
    if (!config.apiBaseUrl) return;
    const res = await fetch(
      `${config.apiBaseUrl}/api/v1/profile/revoke-other-sessions`,
      { method: 'POST', credentials: 'include' },
    );
    if (res.ok) {
      const body = (await res.json()) as { revokedCount: number };
      setNotice(`Revoked ${body.revokedCount} other active session(s).`);
    }
  }

  async function handleSignOut() {
    const { idpLogoutUrl } = await adapter.signOut();
    if (idpLogoutUrl) {
      window.location.assign(idpLogoutUrl);
    } else {
      window.location.assign('/login?reason=logged_out');
    }
  }

  if (loading) {
    return <Skeleton label="Loading operator profile" />;
  }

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

      {loadError && (
        <div className="auth-alert auth-alert-error" role="alert" style={{ marginBottom: 18 }}>
          <p>{loadError}</p>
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
            <Button size="sm" onClick={handleRevokeOthers}>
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
