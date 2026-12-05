-- Additive Migration 007: Operator IAM Accounts, PostgreSQL Sessions & Admin Audit
-- Preserves migrations 001-006 unchanged.
-- Stores NO operator passwords (authentication is delegated to the OIDC IdP).
-- Reuses existing zop.operator_role for explicit tenant/site assignments.

BEGIN;

CREATE TABLE IF NOT EXISTS zop.operator_account (
  id uuid PRIMARY KEY,
  issuer varchar(240) NOT NULL,
  subject varchar(160) NOT NULL,
  email varchar(240) NOT NULL UNIQUE,
  display_name varchar(160) NOT NULL,
  status varchar(32) NOT NULL CHECK (status IN ('INVITED', 'ACTIVE', 'DEACTIVATED')),
  mfa_method varchar(40) NOT NULL DEFAULT 'PENDING_ENROLMENT'
    CHECK (mfa_method IN ('WEBAUTHN_PASSKEY', 'PENDING_ENROLMENT')),
  global_role varchar(60)
    CHECK (global_role IS NULL OR global_role IN ('operations_admin', 'provisioner', 'operator', 'readonly_auditor')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (issuer, subject)
);

CREATE TABLE IF NOT EXISTS zop.operator_session (
  id uuid PRIMARY KEY,
  operator_id uuid NOT NULL REFERENCES zop.operator_account(id) ON DELETE RESTRICT,
  token_hash char(64) NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  issued_at timestamptz NOT NULL DEFAULT now(),
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  idle_expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revocation_reason varchar(80),
  CHECK (expires_at > issued_at),
  CHECK (idle_expires_at > issued_at)
);

CREATE INDEX IF NOT EXISTS idx_operator_session_operator
  ON zop.operator_session (operator_id, revoked_at, expires_at);

CREATE TABLE IF NOT EXISTS zop.operator_admin_audit (
  id uuid PRIMARY KEY,
  actor_operator_id uuid REFERENCES zop.operator_account(id) ON DELETE RESTRICT,
  target_operator_id uuid REFERENCES zop.operator_account(id) ON DELETE RESTRICT,
  event_code varchar(60) NOT NULL,
  detail varchar(320) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Grant minimal table permissions to zop_runtime when present
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zop_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON zop.operator_account, zop.operator_session TO zop_runtime;
    GRANT SELECT, INSERT ON zop.operator_admin_audit TO zop_runtime;
  END IF;
END $$;

COMMIT;
