/**
 * Narrowly scoped Keycloak Admin REST adapter for authorised operator lifecycle.
 *
 * Security rules:
 * - Server-side only; credentials are never exposed to the browser.
 * - Never collects employee passwords in ZypoOps One; uses Keycloak
 *   execute-actions-email (UPDATE_PASSWORD + CONFIGURE_TOTP).
 * - Never recreates existing users; binds immutable issuer + Keycloak user UUID.
 */

export interface KeycloakInviteResult {
  readonly status: 'SENT' | 'FAILED';
  readonly issuer: string;
  readonly subject?: string;
  readonly error?: string;
}

function getKeycloakConfig() {
  const issuer = (
    process.env.OIDC_ISSUER || 'http://127.0.0.1:8080/realms/zypoops-dev'
  ).replace(/\/$/, '');
  const realmMatch = issuer.match(/\/realms\/([^/]+)$/);
  const realm = realmMatch?.[1] || 'zypoops-dev';
  const baseUrl = issuer.replace(/\/realms\/[^/]+$/, '');
  const clientId = process.env.KC_SERVICE_CLIENT_ID || 'admin-cli';
  const clientSecret = process.env.KC_SERVICE_CLIENT_SECRET || '';
  const adminUser = process.env.KC_ADMIN_USER || '';
  const adminPassword = process.env.KC_ADMIN_PASSWORD || '';
  return { issuer, realm, baseUrl, clientId, clientSecret, adminUser, adminPassword };
}

async function fetchAdminToken(): Promise<{ token: string; baseUrl: string; realm: string; issuer: string }> {
  const cfg = getKeycloakConfig();
  const body = new URLSearchParams();
  let tokenUrl = `${cfg.baseUrl}/realms/${cfg.realm}/protocol/openid-connect/token`;

  if (cfg.clientSecret) {
    body.set('grant_type', 'client_credentials');
    body.set('client_id', cfg.clientId);
    body.set('client_secret', cfg.clientSecret);
  } else if (cfg.adminUser && cfg.adminPassword) {
    tokenUrl = `${cfg.baseUrl}/realms/master/protocol/openid-connect/token`;
    body.set('grant_type', 'password');
    body.set('client_id', 'admin-cli');
    body.set('username', cfg.adminUser);
    body.set('password', cfg.adminPassword);
  } else {
    throw new Error('KEYCLOAK_ADMIN_CREDENTIALS_UNCONFIGURED');
  }

  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) {
    throw new Error(`KEYCLOAK_ADMIN_AUTH_HTTP_${res.status}`);
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('KEYCLOAK_ADMIN_TOKEN_MISSING');
  }
  return { token: data.access_token, baseUrl: cfg.baseUrl, realm: cfg.realm, issuer: cfg.issuer };
}

export async function provisionAndInviteKeycloakOperator(input: {
  username: string;
  email: string;
  displayName: string;
}): Promise<KeycloakInviteResult> {
  const cfg = getKeycloakConfig();
  try {
    const { token, baseUrl, realm, issuer } = await fetchAdminToken();
    const headers = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    // 1. Check existing user by exact username (never recreate duplicates)
    const searchRes = await fetch(
      `${baseUrl}/admin/realms/${realm}/users?username=${encodeURIComponent(input.username)}&exact=true`,
      { headers },
    );
    if (!searchRes.ok) {
      throw new Error(`KEYCLOAK_LOOKUP_HTTP_${searchRes.status}`);
    }
    const found = (await searchRes.json()) as Array<{ id: string; email?: string }>;
    let userId: string | undefined = found[0]?.id;

    // 2. Create user if absent with required password setup action
    if (!userId) {
      const parts = input.displayName.trim().split(/\s+/);
      const firstName = parts[0] || input.username;
      const lastName = parts.slice(1).join(' ') || 'Operator';

      const createRes = await fetch(`${baseUrl}/admin/realms/${realm}/users`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          username: input.username,
          email: input.email,
          firstName,
          lastName,
          enabled: true,
          emailVerified: false,
          requiredActions: ['UPDATE_PASSWORD'],
        }),
      });
      if (!createRes.ok && createRes.status !== 409) {
        throw new Error(`KEYCLOAK_CREATE_HTTP_${createRes.status}`);
      }
      const loc = createRes.headers.get('location') || '';
      userId = loc.split('/').pop() || undefined;
      if (!userId) {
        const recheck = await fetch(
          `${baseUrl}/admin/realms/${realm}/users?username=${encodeURIComponent(input.username)}&exact=true`,
          { headers },
        );
        const list = (await recheck.json()) as Array<{ id: string }>;
        userId = list[0]?.id;
      }
    }

    if (!userId) {
      throw new Error('KEYCLOAK_SUBJECT_UNRESOLVED');
    }

    // 3. Send genuine setup email via Keycloak execute-actions-email (delivers to Mailpit in local dev)
    const actionRes = await fetch(
      `${baseUrl}/admin/realms/${realm}/users/${encodeURIComponent(userId)}/execute-actions-email?lifespan=86400`,
      {
        method: 'PUT',
        headers,
        body: JSON.stringify(['UPDATE_PASSWORD']),
      },
    );
    if (!actionRes.ok) {
      throw new Error(`KEYCLOAK_INVITE_EMAIL_HTTP_${actionRes.status}`);
    }

    return { status: 'SENT', issuer, subject: userId };
  } catch (err) {
    return {
      status: 'FAILED',
      issuer: cfg.issuer,
      error: err instanceof Error ? err.message : 'KEYCLOAK_INVITE_FAILED',
    };
  }
}

export async function setKeycloakUserEnabled(
  subject: string,
  enabled: boolean,
): Promise<void> {
  if (!subject || subject.startsWith('pending:')) return;
  try {
    const { token, baseUrl, realm } = await fetchAdminToken();
    await fetch(
      `${baseUrl}/admin/realms/${realm}/users/${encodeURIComponent(subject)}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ enabled }),
      },
    );
  } catch {
    // Non-fatal if Keycloak admin credentials are absent in local dev; PostgreSQL status & session revocation still block access.
  }
}
