/**
 * Secure first-operator provisioning script for isolated local development.
 *
 * Creates an individual operator account in local Keycloak (zypoops-dev realm)
 * and registers the corresponding zop.operator_account row in PostgreSQL.
 *
 * Never commits passwords: pass FIRST_OPERATOR_PASSWORD via environment variable
 * (and KC_ADMIN_PASSWORD from .env.dev).
 *
 * Usage:
 *   $env:KC_ADMIN_PASSWORD = '...'
 *   $env:FIRST_OPERATOR_EMAIL = 'admin@zyposoft.local'
 *   $env:FIRST_OPERATOR_NAME = 'Local Operations Admin'
 *   $env:FIRST_OPERATOR_PASSWORD = '...'
 *   $env:DATABASE_URL = 'postgresql://zop_admin:...@127.0.0.1:5432/zypoops_dev'
 *   node infrastructure/local-development/provision-first-operator.mjs
 */

import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const KC_URL = process.env.KEYCLOAK_URL || 'http://127.0.0.1:8080';
const REALM = process.env.KEYCLOAK_REALM || 'zypoops-dev';
const KC_ADMIN_USER = process.env.KC_ADMIN_USER || 'kc-admin';
const KC_ADMIN_PASSWORD = process.env.KC_ADMIN_PASSWORD;
const EMAIL = (process.env.FIRST_OPERATOR_EMAIL || '').trim().toLowerCase();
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
  const search = await fetch(
    `${KC_URL}/admin/realms/${REALM}/users?email=${encodeURIComponent(EMAIL)}&exact=true`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  const existing = await search.json();
  if (Array.isArray(existing) && existing.length > 0) {
    return existing[0].id;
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
      username: EMAIL,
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
  return subject;
}

async function main() {
  const token = await getAdminToken();
  const subject = await ensureKeycloakUser(token);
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
          global_role = 'operations_admin',
          updated_at = now()
    `;
    console.log(`Provisioned first operator: ${DISPLAY_NAME} <${EMAIL}>`);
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
