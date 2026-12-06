-- Additive Migration 011: Non-Destructive v1.0 -> v1.1 Upgrade Reconciliation (R9.1)
-- Preserves migrations 001_o0 through 010_recovery_site_metadata_and_oidc_state untouched.
-- Reconciles existing databases that previously applied v1.0 Migration 010 with v1.1 schema/grants,
-- and executes idempotently as a no-op on fresh v1.1 installations.

BEGIN;

-- 1. Ensure zop.site.display_name has DEFAULT '' (required by v1.1 schema.prisma & Prisma create calls)
ALTER TABLE zop.site
  ALTER COLUMN display_name SET DEFAULT '';

-- 2. Reconcile zop.customer_legal_entity column widths safely without truncating existing rows
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM zop.customer_legal_entity
    WHERE char_length(contact_email) > 200 OR char_length(support_tier) > 40
  ) THEN
    ALTER TABLE zop.customer_legal_entity
      ALTER COLUMN contact_email TYPE VARCHAR(200),
      ALTER COLUMN support_tier TYPE VARCHAR(40);
  END IF;
END $$;

-- 3. Ensure zop.oidc_auth_transaction.code_verifier is VARCHAR(256) and canonical index exists
ALTER TABLE zop.oidc_auth_transaction
  ALTER COLUMN code_verifier TYPE VARCHAR(256);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'zop'
      AND tablename = 'oidc_auth_transaction'
      AND indexname = 'idx_oidc_auth_tx_expires'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'zop'
      AND tablename = 'oidc_auth_transaction'
      AND indexname = 'idx_oidc_auth_transaction_expires_at'
  ) THEN
    ALTER INDEX zop.idx_oidc_auth_tx_expires RENAME TO idx_oidc_auth_transaction_expires_at;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_oidc_auth_transaction_expires_at
  ON zop.oidc_auth_transaction (expires_at);

-- 4. Re-apply v1.1 Migration 010 zop_runtime grants idempotently for upgraded v1.0 databases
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
