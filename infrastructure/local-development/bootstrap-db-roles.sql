-- Idempotent Pre-Migration Database Role Bootstrap (ZOP-F-003)
-- Must execute BEFORE `prisma migrate deploy` on any fresh PostgreSQL database.
-- Provisions restricted non-owner roles so Migration 008 and runtime RLS never fail.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zop_migrate') THEN
    CREATE ROLE zop_migrate LOGIN PASSWORD 'zop_migrate_local_dev';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zop_runtime') THEN
    CREATE ROLE zop_runtime LOGIN PASSWORD 'zop_runtime_local_dev' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zop_synthetic_provision') THEN
    CREATE ROLE zop_synthetic_provision LOGIN PASSWORD 'zop_synth_local_dev' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS zop;
GRANT USAGE ON SCHEMA zop TO zop_runtime, zop_synthetic_provision;
GRANT ALL ON SCHEMA zop TO zop_migrate;
