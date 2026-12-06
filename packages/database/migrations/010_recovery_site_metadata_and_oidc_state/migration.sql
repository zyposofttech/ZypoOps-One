-- Additive Migration 010: Consolidated Engineering Recovery
-- Preserves migrations 001_o0 through 009_batch3_functional_completion untouched.
-- 1. Adds persisted site display_name, city, and region to zop.site (closes ZOP-F-001 & ZOP-F-011).
-- 2. Adds persisted customer metadata (contact_email, region, support_tier, contract_ref) to zop.customer_legal_entity.
-- 3. Adds durable PostgreSQL zop.oidc_auth_transaction store replacing in-memory OIDC state Map (closes ZOP-F-007).
-- 4. Grants least-privilege runtime access to zop_runtime.

BEGIN;

ALTER TABLE zop.site
  ADD COLUMN IF NOT EXISTS display_name VARCHAR(200),
  ADD COLUMN IF NOT EXISTS city VARCHAR(120),
  ADD COLUMN IF NOT EXISTS region VARCHAR(80);

-- Safe deterministic backfill for existing rows without fabricating geography
UPDATE zop.site
SET display_name = site_code
WHERE display_name IS NULL OR btrim(display_name) = '';

ALTER TABLE zop.site
  ALTER COLUMN display_name SET NOT NULL;

ALTER TABLE zop.customer_legal_entity
  ADD COLUMN IF NOT EXISTS contact_email VARCHAR(240),
  ADD COLUMN IF NOT EXISTS region VARCHAR(80),
  ADD COLUMN IF NOT EXISTS support_tier VARCHAR(60),
  ADD COLUMN IF NOT EXISTS contract_ref VARCHAR(120);

CREATE TABLE IF NOT EXISTS zop.oidc_auth_transaction (
  state         VARCHAR(128) PRIMARY KEY,
  nonce         VARCHAR(128) NOT NULL,
  code_verifier VARCHAR(128) NOT NULL,
  next_path     VARCHAR(512) NOT NULL DEFAULT '/',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at    TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_oidc_auth_tx_expires
  ON zop.oidc_auth_transaction (expires_at);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zop_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON zop.oidc_auth_transaction TO zop_runtime;
    GRANT SELECT, INSERT, UPDATE ON zop.site, zop.customer_legal_entity TO zop_runtime;
  END IF;
END $$;

COMMIT;
