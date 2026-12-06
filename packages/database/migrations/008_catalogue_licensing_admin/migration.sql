-- Batch 3 Additive Migration 008: Product Catalogue, Editions, Modules, Licence Proposals & Admin Activity
-- Preserves migrations 001_o0 through 007_operator_iam_sessions untouched.

CREATE TABLE IF NOT EXISTS zop.product_catalogue (
  id                 UUID PRIMARY KEY,
  product_key        VARCHAR(80) NOT NULL UNIQUE,
  product_code       VARCHAR(40) NOT NULL UNIQUE,
  name               VARCHAR(160) NOT NULL,
  description        TEXT NOT NULL DEFAULT '',
  category           VARCHAR(80) NOT NULL DEFAULT 'Operations Managed',
  supported_profiles JSONB NOT NULL DEFAULT '["ON_PREMISE"]'::jsonb,
  lifecycle_status   VARCHAR(32) NOT NULL DEFAULT 'ACTIVE'
                     CHECK (lifecycle_status IN ('DRAFT', 'ACTIVE', 'DEPRECATED', 'RETIRED')),
  created_by         VARCHAR(160) NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS zop.product_edition (
  id                 UUID PRIMARY KEY,
  product_id         UUID NOT NULL REFERENCES zop.product_catalogue(id) ON DELETE RESTRICT,
  edition_code       VARCHAR(60) NOT NULL,
  name               VARCHAR(140) NOT NULL,
  description        TEXT NOT NULL DEFAULT '',
  lifecycle_status   VARCHAR(32) NOT NULL DEFAULT 'ACTIVE'
                     CHECK (lifecycle_status IN ('DRAFT', 'ACTIVE', 'RETIRED')),
  version_no         INTEGER NOT NULL DEFAULT 1,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, edition_code, version_no)
);

CREATE TABLE IF NOT EXISTS zop.product_module (
  id                 UUID PRIMARY KEY,
  product_id         UUID NOT NULL REFERENCES zop.product_catalogue(id) ON DELETE RESTRICT,
  module_key         VARCHAR(80) NOT NULL,
  name               VARCHAR(140) NOT NULL,
  description        TEXT NOT NULL DEFAULT '',
  dependencies       JSONB NOT NULL DEFAULT '[]'::jsonb,
  lifecycle_status   VARCHAR(32) NOT NULL DEFAULT 'ACTIVE'
                     CHECK (lifecycle_status IN ('DRAFT', 'ACTIVE', 'RETIRED')),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, module_key)
);

CREATE TABLE IF NOT EXISTS zop.edition_module (
  edition_id         UUID NOT NULL REFERENCES zop.product_edition(id) ON DELETE CASCADE,
  module_id          UUID NOT NULL REFERENCES zop.product_module(id) ON DELETE CASCADE,
  PRIMARY KEY (edition_id, module_id)
);

CREATE TABLE IF NOT EXISTS zop.licence_proposal (
  id                        UUID PRIMARY KEY,
  tenant_id                 UUID NOT NULL REFERENCES zop.tenant(id) ON DELETE RESTRICT,
  site_id                   UUID NOT NULL,
  installation_id           UUID NULL,
  product_id                UUID NOT NULL REFERENCES zop.product_catalogue(id) ON DELETE RESTRICT,
  product_key               VARCHAR(80) NOT NULL,
  edition_id                UUID NULL REFERENCES zop.product_edition(id) ON DELETE RESTRICT,
  edition_snapshot          JSONB NOT NULL DEFAULT '{}'::jsonb,
  module_keys               JSONB NOT NULL DEFAULT '[]'::jsonb,
  valid_from                TIMESTAMPTZ NOT NULL,
  valid_until               TIMESTAMPTZ NOT NULL,
  status                    VARCHAR(32) NOT NULL DEFAULT 'DRAFT'
                            CHECK (status IN ('DRAFT', 'PROPOSED', 'APPROVED', 'ISSUED', 'EFFECTIVE', 'EXPIRED', 'REVOKED')),
  continuity_policy         VARCHAR(64) NOT NULL DEFAULT 'WARN_ONLY_CLINICAL_CONTINUITY',
  supersedes_entitlement_id UUID NULL,
  notes                     TEXT NOT NULL DEFAULT '',
  created_by                VARCHAR(160) NOT NULL,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, site_id) REFERENCES zop.site(tenant_id, id) ON DELETE RESTRICT,
  CHECK (valid_until > valid_from)
);

CREATE INDEX IF NOT EXISTS idx_licence_proposal_scope
  ON zop.licence_proposal (tenant_id, site_id, status);

CREATE TABLE IF NOT EXISTS zop.operator_admin_event (
  id              UUID PRIMARY KEY,
  event_type      VARCHAR(64) NOT NULL,
  actor_subject   VARCHAR(160) NOT NULL,
  actor_email     VARCHAR(240) NOT NULL,
  target_type     VARCHAR(48) NOT NULL,
  target_id       VARCHAR(160) NOT NULL,
  tenant_id       UUID NULL,
  site_id         UUID NULL,
  summary         TEXT NOT NULL,
  metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_operator_admin_event_created
  ON zop.operator_admin_event (created_at DESC);

ALTER TABLE zop.licence_proposal ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'zop' AND tablename = 'licence_proposal' AND policyname = 'licence_proposal_tenant_isolation'
  ) THEN
    CREATE POLICY licence_proposal_tenant_isolation ON zop.licence_proposal
      USING (
        current_setting('app.tenant_id', true) IS NULL
        OR current_setting('app.tenant_id', true) = ''
        OR tenant_id::text = current_setting('app.tenant_id', true)
      );
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE ON
  zop.product_catalogue,
  zop.product_edition,
  zop.product_module,
  zop.edition_module,
  zop.licence_proposal,
  zop.operator_admin_event
TO zop_runtime;
