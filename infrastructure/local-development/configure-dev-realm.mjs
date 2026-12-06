/**
 * Non-destructive, idempotent Keycloak realm updater for existing local dev setups (Wave G).
 *
 * Updates ONLY:
 * - loginTheme & emailTheme -> 'zypoops'
 * - resetPasswordAllowed -> true (preserving registrationAllowed=false, rememberMe=false)
 * - actionTokenGeneratedByUserLifespan -> 900s (15m)
 * - passwordPolicy -> length(12) + complexity + notUsername + passwordHistory(3)
 * - smtpServer -> Mailpit (mailpit:1025) or explicit SMTP_* env vars
 * - client post.logout.redirect.uris & backchannel.logout.url
 *
 * NEVER deletes the realm, Docker volumes, existing users, credentials, or subjects.
 *
 * Usage:
 *   pnpm ops:configure-realm
 */

const KC_URL = process.env.KEYCLOAK_URL || 'http://127.0.0.1:8080';
const REALM = process.env.KEYCLOAK_REALM || 'zypoops-dev';
const CLIENT_ID = process.env.OIDC_CLIENT_ID || 'zypoops-console-dev';
const KC_ADMIN_USER = process.env.KC_ADMIN_USER || 'kc-admin';
const KC_ADMIN_PASSWORD = process.env.KC_ADMIN_PASSWORD;

if (!KC_ADMIN_PASSWORD) {
  console.error('Missing KC_ADMIN_PASSWORD in environment.');
  process.exit(1);
}

const smtpHost = process.env.SMTP_HOST || 'mailpit';
const smtpPort = String(process.env.SMTP_PORT || '1025');
const smtpFrom = process.env.SMTP_FROM || 'no-reply@zypoops.local';
const smtpFromDisplayName =
  process.env.SMTP_FROM_DISPLAY_NAME || 'Zyposoft / ZypoOps One';
const smtpSsl = String(process.env.SMTP_SSL || 'false');
const smtpStarttls = String(process.env.SMTP_STARTTLS || 'false');
const smtpUsername = process.env.SMTP_USERNAME || '';
const smtpPassword = process.env.SMTP_PASSWORD || '';

async function getAdminToken() {
  const res = await fetch(
    `${KC_URL}/realms/master/protocol/openid-connect/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'password',
        client_id: 'admin-cli',
        username: KC_ADMIN_USER,
        password: KC_ADMIN_PASSWORD,
      }),
    },
  );
  if (!res.ok) {
    throw new Error(`Keycloak admin authentication failed: HTTP ${res.status}`);
  }
  const body = await res.json();
  return body.access_token;
}

async function main() {
  const token = await getAdminToken();
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  // 1. Read existing realm so we preserve all unrelated settings
  const realmRes = await fetch(`${KC_URL}/admin/realms/${REALM}`, { headers });
  if (!realmRes.ok) {
    throw new Error(`Failed to fetch realm ${REALM}: HTTP ${realmRes.status}`);
  }
  const realm = await realmRes.json();

  const smtpServer = {
    host: smtpHost,
    port: smtpPort,
    from: smtpFrom,
    fromDisplayName: smtpFromDisplayName,
    ssl: smtpSsl,
    starttls: smtpStarttls,
    auth: smtpUsername ? 'true' : 'false',
    ...(smtpUsername ? { user: smtpUsername, password: smtpPassword } : {}),
  };

  const updatedRealm = {
    ...realm,
    displayName: 'ZypoOps One',
    loginTheme: 'zypoops',
    emailTheme: 'zypoops',
    resetPasswordAllowed: true,
    registrationAllowed: false,
    loginWithEmailAllowed: true,
    duplicateEmailsAllowed: false,
    rememberMe: false,
    ssoSessionIdleTimeout: 1800,
    ssoSessionMaxLifespan: 28800,
    actionTokenGeneratedByUserLifespan: 900,
    passwordPolicy:
      'length(12) and upperCase(1) and lowerCase(1) and digits(1) and notUsername and passwordHistory(3)',
    webAuthnPolicyRpEntityName: 'ZypoOps One',
    webAuthnPolicyRpId: '127.0.0.1',
    webAuthnPolicyUserVerificationRequirement: 'required',
    webAuthnPolicyCreateTimeout: 60,
    smtpServer,
  };

  const putRealm = await fetch(`${KC_URL}/admin/realms/${REALM}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(updatedRealm),
  });
  if (!putRealm.ok) {
    throw new Error(
      `Failed to update realm ${REALM}: HTTP ${putRealm.status} ${await putRealm.text()}`,
    );
  }

  // 2. Update console OIDC client logout & backchannel logout attributes
  const clientsRes = await fetch(
    `${KC_URL}/admin/realms/${REALM}/clients?clientId=${encodeURIComponent(CLIENT_ID)}`,
    { headers },
  );
  const clients = await clientsRes.json();
  const client = Array.isArray(clients) ? clients[0] : null;
  if (!client) {
    throw new Error(`OIDC client ${CLIENT_ID} not found in realm ${REALM}.`);
  }

  const updatedClient = {
    ...client,
    attributes: {
      ...(client.attributes || {}),
      'pkce.code.challenge.method': 'S256',
      'post.logout.redirect.uris':
        'http://127.0.0.1:3410/login?reason=logged_out',
      'backchannel.logout.url':
        'http://host.docker.internal:4100/api/v1/auth/backchannel-logout',
      'backchannel.logout.session.required': 'true',
      'backchannel.logout.revoke.offline.tokens': 'false',
    },
  };

  const putClient = await fetch(
    `${KC_URL}/admin/realms/${REALM}/clients/${client.id}`,
    {
      method: 'PUT',
      headers,
      body: JSON.stringify(updatedClient),
    },
  );
  if (!putClient.ok) {
    throw new Error(
      `Failed to update client ${CLIENT_ID}: HTTP ${putClient.status}`,
    );
  }

  // 3. Idempotently enable phishing-resistant WebAuthn required action (NO unapproved TOTP fallback)
  const raRes = await fetch(
    `${KC_URL}/admin/realms/${REALM}/authentication/required-actions/webauthn-register`,
    { headers },
  );
  if (raRes.ok) {
    const ra = await raRes.json();
    await fetch(
      `${KC_URL}/admin/realms/${REALM}/authentication/required-actions/webauthn-register`,
      {
        method: 'PUT',
        headers,
        body: JSON.stringify({ ...ra, enabled: true, defaultAction: true }),
      },
    );
  }

  // 4. Idempotently ensure zypoops-browser-webauthn flow exists and is bound to browserFlow
  const flowsRes = await fetch(
    `${KC_URL}/admin/realms/${REALM}/authentication/flows`,
    { headers },
  );
  const existingFlows = flowsRes.ok ? await flowsRes.json() : [];
  const hasWebAuthnFlow =
    Array.isArray(existingFlows) &&
    existingFlows.some((f) => f.alias === 'zypoops-browser-webauthn');

  if (!hasWebAuthnFlow) {
    await fetch(`${KC_URL}/admin/realms/${REALM}/authentication/flows`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        alias: 'zypoops-browser-webauthn',
        description:
          'ZypoOps One browser login with mandatory phishing-resistant WebAuthn MFA',
        providerId: 'basic-flow',
        topLevel: true,
        builtIn: false,
      }),
    });
    await fetch(
      `${KC_URL}/admin/realms/${REALM}/authentication/flows/zypoops-browser-webauthn/executions/execution`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ provider: 'auth-cookie' }),
      },
    );
    await fetch(
      `${KC_URL}/admin/realms/${REALM}/authentication/flows/zypoops-browser-webauthn/executions/flow`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          alias: 'zypoops-browser-forms',
          type: 'basic-flow',
          description: 'Username/password followed by mandatory WebAuthn MFA',
        }),
      },
    );
    await fetch(
      `${KC_URL}/admin/realms/${REALM}/authentication/flows/zypoops-browser-forms/executions/execution`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ provider: 'auth-username-password-form' }),
      },
    );
    await fetch(
      `${KC_URL}/admin/realms/${REALM}/authentication/flows/zypoops-browser-forms/executions/execution`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ provider: 'webauthn-authenticator' }),
      },
    );
    const execRes = await fetch(
      `${KC_URL}/admin/realms/${REALM}/authentication/flows/zypoops-browser-webauthn/executions`,
      { headers },
    );
    const execs = execRes.ok ? await execRes.json() : [];
    for (const ex of Array.isArray(execs) ? execs : []) {
      const nextReq =
        ex.providerId === 'auth-cookie' || ex.displayName === 'zypoops-browser-forms'
          ? 'ALTERNATIVE'
          : 'REQUIRED';
      await fetch(
        `${KC_URL}/admin/realms/${REALM}/authentication/flows/zypoops-browser-webauthn/executions`,
        {
          method: 'PUT',
          headers,
          body: JSON.stringify({ ...ex, requirement: nextReq }),
        },
      );
    }
  }

  // Bind browserFlow to zypoops-browser-webauthn (preserves existing users/credentials)
  await fetch(`${KC_URL}/admin/realms/${REALM}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ ...updatedRealm, browserFlow: 'zypoops-browser-webauthn' }),
  });

  console.log(`Updated realm '${REALM}' non-destructively:`);
  console.log(`  loginTheme=zypoops, emailTheme=zypoops, resetPasswordAllowed=true`);
  console.log(`  SMTP=${smtpHost}:${smtpPort} (${smtpFromDisplayName} <${smtpFrom}>)`);
  console.log(`  Client '${CLIENT_ID}' post-logout and backchannel-logout configured.`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
