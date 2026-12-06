-- Idempotent PostgreSQL role bootstrap for ZypoOps One (R1.C / ZOP-F-003 & ZOP-F-002).
-- Run as database superuser/owner (e.g., zop_admin) BEFORE `prisma migrate deploy`.
-- Keeps migration/bootstrap identities separate from the non-owner runtime role `zop_runtime`.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zop_migrate') THEN
    CREATE ROLE zop_migrate NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zop_runtime') THEN
    CREATE ROLE zop_runtime NOLOGIN NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zop_synthetic_provision') THEN
    CREATE ROLE zop_synthetic_provision NOLOGIN NOBYPASSRLS;
  END IF;
END $$;

ALTER ROLE zop_runtime NOBYPASSRLS;

CREATE SCHEMA IF NOT EXISTS zop;
GRANT USAGE ON SCHEMA zop TO zop_runtime, zop_synthetic_provision;
GRANT ALL ON SCHEMA zop TO zop_migrate;

-- Allow zop_admin to switch into zop_runtime via SET LOCAL ROLE zop_runtime inside scoped transactions
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zop_admin') THEN
    GRANT zop_runtime TO zop_admin;
  END IF;
END $$;
