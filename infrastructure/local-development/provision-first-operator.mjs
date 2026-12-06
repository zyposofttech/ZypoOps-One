/**
 * Secure first-operator provisioning script for isolated local development.
 *
 * Supports both distinct login ID (FIRST_OPERATOR_USERNAME) and registered email
 * (FIRST_OPERATOR_EMAIL), defaulting username to email for full compatibility
 * with existing provisioned operators. Preserves issuer + subject binding.
 *
 * Usage:
 *   $env:FIRST_OPERATOR_EMAIL = 'admin@zyposoft.com'
 *   $env:FIRST_OPERATOR_USERNAME = 'admin.ops'   # optional; defaults to email
 *   $env:FIRST_OPERATOR_NAME = 'Local Operations Admin'
 *   $env:FIRST_OPERATOR_PASSWORD = '...'
 *   pnpm ops:provision-operator
 */

import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const KC_URL = process.env.KEYCLOAK_URL || 'http://127.0.0.1:8080';
const REALM = process.env.KEYCLOAK_REALM || 'zypoops-dev';
const KC_ADMIN_USER = process.env.KC_ADMIN_USER || 'kc-admin';
const KC_ADMIN_PASSWORD = process.env.KC_ADMIN_PASSWORD;
const EMAIL = (process.env.FIRST_OPERATOR_EMAIL || '').trim().toLowerCase();
const USERNAME = (process.env.FIRST_OPERATOR_USERNAME || EMAIL).trim().toLowerCase();
const DISPLAY_NAME = (process.env.FIRST_OPERATOR_NAME || '').trim();
const PASSWORD = process.env.FIRST_OPERATOR_PASSWORD;

if (!KC_ADMIN_PASSWORD || !EMAIL || !DISPLAY_NAME || !PASSWORD) {
  console.error(
    'Missing required env vars: KC_ADMIN_PASSWORD, FIRST_OPERATOR_EMAIL, FIRST_OPERATOR_NAME, FIRST_OPERATOR_PASSWORD.',
  );
  process.exit(1);
}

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
    throw new Error(`Keycloak admin token request failed: HTTP ${res.status}`);
  }
  const data = await res.json();
  return data.access_token;
}

async function ensureKeycloakUser(token) {
  // Check by email first to preserve existing operator subject without duplicating
  const byEmail = await fetch(
    `${KC_URL}/admin/realms/${REALM}/users?email=${encodeURIComponent(EMAIL)}&exact=true`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  const existing = await byEmail.json();
  if (Array.isArray(existing) && existing.length > 0) {
    return { id: existing[0].id, username: existing[0].username };
  }

  const [firstName, ...rest] = DISPLAY_NAME.split(/\s+/);
  const lastName = rest.join(' ') || 'Operator';

  const createRes = await fetch(`${KC_URL}/admin/realms/${REALM}/users`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      username: USERNAME,
      email: EMAIL,
      firstName,
      lastName,
      enabled: true,
      emailVerified: true,
      credentials: [
        {
          type: 'password',
          value: PASSWORD,
          temporary: false,
        },
      ],
    }),
  });

  if (createRes.status !== 201) {
    const errText = await createRes.text();
    throw new Error(`Keycloak user creation failed (${createRes.status}): ${errText}`);
  }

  const location = createRes.headers.get('location') || '';
  const subject = location.split('/').pop();
  if (!subject) {
    throw new Error('Keycloak did not return created user ID.');
  }
  return { id: subject, username: USERNAME };
}

async function main() {
  const token = await getAdminToken();
  const { id: subject, username } = await ensureKeycloakUser(token);
  const issuer = `${KC_URL}/realms/${REALM}`;
  const prisma = new PrismaClient();
  try {
    const id = randomUUID();
    await prisma.$executeRaw`
      INSERT INTO zop.operator_account (id, issuer, subject, email, display_name, status, mfa_method, global_role)
      VALUES (${id}::uuid, ${issuer}, ${subject}, ${EMAIL}, ${DISPLAY_NAME}, 'ACTIVE', 'WEBAUTHN_PASSKEY', 'operations_admin')
      ON CONFLICT (issuer, subject) DO UPDATE
      SET email = EXCLUDED.email,
          display_name = EXCLUDED.display_name,
          status = 'ACTIVE',
          updated_at = now()
    `;
    console.log(`Provisioned operator: ${DISPLAY_NAME} (login ID: ${username}, email: ${EMAIL})`);
    console.log(`Keycloak issuer: ${issuer}`);
    console.log(`Keycloak subject: ${subject}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
