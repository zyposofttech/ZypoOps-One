-- Additive Migration 009: Batch 3 Functional Completion Hardening
-- Preserves migrations 001_o0 through 008_catalogue_licensing_admin untouched.
-- 1. Enforces fail-closed FORCE ROW LEVEL SECURITY on zop.licence_proposal.
-- 2. Adds durable Keycloak invitation tracking columns to zop.operator_account.
-- 3. Adds maker-checker approval columns & constraints on zop.licence_proposal.
-- 4. Enforces append-only privileges on zop.operator_admin_event for zop_runtime.

BEGIN;

ALTER TABLE zop.operator_account
  ADD COLUMN IF NOT EXISTS username VARCHAR(120),
  ADD COLUMN IF NOT EXISTS invitation_status VARCHAR(24) NOT NULL DEFAULT 'BOUND'
    CHECK (invitation_status IN ('PENDING', 'SENT', 'FAILED', 'BOUND')),
  ADD COLUMN IF NOT EXISTS invitation_error TEXT;

ALTER TABLE zop.licence_proposal
  ADD COLUMN IF NOT EXISTS approved_by VARCHAR(160),
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rejected_reason TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_licence_proposal_maker_checker'
  ) THEN
    ALTER TABLE zop.licence_proposal
      ADD CONSTRAINT chk_licence_proposal_maker_checker
      CHECK (approved_by IS NULL OR approved_by <> created_by);
  END IF;
END $$;

-- Replace permissive Migration 008 policy with strict fail-closed RLS policy
DROP POLICY IF EXISTS licence_proposal_tenant_isolation ON zop.licence_proposal;

CREATE POLICY licence_proposal_tenant_isolation ON zop.licence_proposal
  USING (
    current_setting('app.tenant_id', true) IS NOT NULL
    AND current_setting('app.tenant_id', true) <> ''
    AND tenant_id::text = current_setting('app.tenant_id', true)
    AND (
      current_setting('app.site_id', true) IS NULL
      OR current_setting('app.site_id', true) = ''
      OR site_id::text = current_setting('app.site_id', true)
    )
  )
  WITH CHECK (
    current_setting('app.tenant_id', true) IS NOT NULL
    AND current_setting('app.tenant_id', true) <> ''
    AND tenant_id::text = current_setting('app.tenant_id', true)
    AND (
      current_setting('app.site_id', true) IS NULL
      OR current_setting('app.site_id', true) = ''
      OR site_id::text = current_setting('app.site_id', true)
    )
  );

ALTER TABLE zop.licence_proposal FORCE ROW LEVEL SECURITY;

-- Enforce append-only operator_admin_event for runtime role
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zop_runtime') THEN
    REVOKE UPDATE, DELETE ON zop.operator_admin_event FROM zop_runtime;
    GRANT SELECT, INSERT ON zop.operator_admin_event TO zop_runtime;
    GRANT DELETE ON zop.operator_role TO zop_runtime;
  END IF;
END $$;

COMMIT;
