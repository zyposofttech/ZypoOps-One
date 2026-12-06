-- Additive Migration 010: Recovery Site/Customer Metadata, Durable OIDC State, and zop_runtime Grants
-- Preserves migrations 001_o0 through 009_batch3_functional_completion untouched.

BEGIN;

-- 1. Add missing site display metadata (resolves ZOP-F-001 & ZOP-F-011)
ALTER TABLE zop.site
  ADD COLUMN IF NOT EXISTS display_name VARCHAR(200) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS city VARCHAR(120),
  ADD COLUMN IF NOT EXISTS region VARCHAR(80);

UPDATE zop.site
SET display_name = site_code
WHERE display_name = '' OR display_name IS NULL;

-- 2. Add customer legal entity geography/contact metadata (resolves ZOP-F-011)
ALTER TABLE zop.customer_legal_entity
  ADD COLUMN IF NOT EXISTS contact_email VARCHAR(200),
  ADD COLUMN IF NOT EXISTS region VARCHAR(80),
  ADD COLUMN IF NOT EXISTS support_tier VARCHAR(40),
  ADD COLUMN IF NOT EXISTS contract_ref VARCHAR(120);

-- 3. Durable PostgreSQL-backed OIDC PKCE transaction store (replaces in-memory Map, resolves ZOP-F-007)
CREATE TABLE IF NOT EXISTS zop.oidc_auth_transaction (
  state         VARCHAR(128) PRIMARY KEY,
  nonce         VARCHAR(128) NOT NULL,
  code_verifier VARCHAR(256) NOT NULL,
  next_path     VARCHAR(512) NOT NULL DEFAULT '/',
  expires_at    TIMESTAMPTZ  NOT NULL,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_oidc_auth_transaction_expires_at
  ON zop.oidc_auth_transaction (expires_at);

-- 4. Guarded least-privilege runtime grants for non-owner role zop_runtime (ZOP-F-002)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zop_runtime') THEN
    GRANT USAGE ON SCHEMA zop TO zop_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      zop.tenant,
      zop.customer_legal_entity,
      zop.site,
      zop.installation,
      zop.operator_account,
      zop.operator_session,
      zop.operator_role,
      zop.product_catalogue,
      zop.product_edition,
      zop.product_module,
      zop.edition_module,
      zop.licence_proposal,
      zop.oidc_auth_transaction
    TO zop_runtime;
    GRANT SELECT, INSERT ON zop.operator_admin_event TO zop_runtime;
    REVOKE UPDATE, DELETE ON zop.operator_admin_event FROM zop_runtime;
    GRANT SELECT, INSERT ON zop.operator_admin_audit TO zop_runtime;
  END IF;
END $$;

COMMIT;
