BEGIN;
-- Existing enrolments were effective immediately. Preserve their unknown start
-- date and record a start time for newly enrolled consent keys.
ALTER TABLE zop.site_authoriser_key ADD COLUMN valid_from timestamptz;
ALTER TABLE zop.site_authoriser_key ALTER COLUMN valid_from SET DEFAULT transaction_timestamp();
ALTER TABLE zop.site_authoriser_key ADD CHECK(valid_from IS NULL OR valid_from < valid_until);
CREATE OR REPLACE FUNCTION zop.consume_grant() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM id FROM zop.approval_grant WHERE id=NEW.grant_id FOR UPDATE;
 UPDATE zop.approval_grant g SET consumed_at=clock_timestamp()
 FROM zop.management_job j WHERE g.id=NEW.grant_id AND j.id=NEW.job_id
 AND (g.tenant_id,g.site_id)=(NEW.tenant_id,NEW.site_id) AND (j.tenant_id,j.site_id)=(g.tenant_id,g.site_id)
 AND g.operation=j.command_type AND g.target_sha256=j.target_sha256 AND g.consumed_at IS NULL AND g.revoked_at IS NULL
 AND g.valid_from <= clock_timestamp() AND g.valid_until > clock_timestamp()
 AND j.expires_at > clock_timestamp() AND j.state IN ('RECEIVED','VALIDATED','ACCEPTED');
 IF NOT FOUND THEN RAISE EXCEPTION 'GRANT_UNAVAILABLE'; END IF;
 NEW.consumed_at=clock_timestamp();
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION zop.consume_config_grant() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.approval_id IS NULL THEN RAISE EXCEPTION 'CONFIG_APPROVAL_REQUIRED'; END IF;
 PERFORM id FROM zop.approval_grant WHERE id=NEW.approval_id FOR UPDATE;
 UPDATE zop.approval_grant SET consumed_at=clock_timestamp()
 WHERE id=NEW.approval_id AND tenant_id=NEW.tenant_id AND site_id=NEW.site_id AND operation='APPLY_SITE_CONFIG'
 AND target_sha256=NEW.config_sha256 AND consumed_at IS NULL AND revoked_at IS NULL
 AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp();
 IF NOT FOUND THEN RAISE EXCEPTION 'CONFIG_APPROVAL_UNAVAILABLE'; END IF;
 RETURN NEW;
END $$;

-- The migration owner is subject to FORCE RLS. Row locks acquired here last until
-- the calling transaction commits. Runtime receives no UPDATE privilege on registry tables.
CREATE FUNCTION zop.lock_management_scope(installation_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM id FROM zop.tenant WHERE id=nullif(current_setting('app.tenant_id',true),'')::uuid FOR SHARE;
 PERFORM id FROM zop.site WHERE id=nullif(current_setting('app.site_id',true),'')::uuid FOR SHARE;
 PERFORM id FROM zop.installation WHERE id=installation_id FOR SHARE;
END $$;
CREATE FUNCTION zop.lock_consent(authoriser uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT FROM zop.site_authoriser_key WHERE id=authoriser FOR SHARE
$$;
REVOKE ALL ON FUNCTION zop.lock_management_scope(uuid), zop.lock_consent(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION zop.lock_management_scope(uuid), zop.lock_consent(uuid) TO zop_runtime;

-- Unique index construction checks every historical row, including rows hidden by RLS.
CREATE UNIQUE INDEX installation_single_successor ON zop.installation(tenant_id,site_id,replaces_id)
 WHERE replaces_id IS NOT NULL;
-- Validate each historical link under its own RLS scope before accepting the upgrade.
-- PostgreSQL scans the whole relation for CHECK validation. The temporary validator
-- runs only within this transaction. Restore the original scope after each lookup.
CREATE FUNCTION zop.valid_historical_predecessor(t uuid,s uuid,parent uuid,product varchar,epoch integer)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE old_t text:=current_setting('app.tenant_id',true);
        old_s text:=current_setting('app.site_id',true);
        valid boolean;
BEGIN
 PERFORM set_config('app.tenant_id',t::text,true),set_config('app.site_id',s::text,true);
 SELECT EXISTS(SELECT FROM zop.installation i WHERE (i.tenant_id,i.site_id,i.id)=(t,s,parent)
   AND i.product_key=product AND i.installation_epoch=epoch-1) INTO valid;
 PERFORM set_config('app.tenant_id',coalesce(old_t,''),true),set_config('app.site_id',coalesce(old_s,''),true);
 RETURN valid;
END $$;
REVOKE ALL ON FUNCTION zop.valid_historical_predecessor(uuid,uuid,uuid,varchar,integer) FROM PUBLIC;
ALTER TABLE zop.installation ADD CONSTRAINT compatible_historical_lineage CHECK
 (replaces_id IS NULL OR zop.valid_historical_predecessor(tenant_id,site_id,replaces_id,product_key,installation_epoch));
ALTER TABLE zop.installation DROP CONSTRAINT compatible_historical_lineage;
DROP FUNCTION zop.valid_historical_predecessor(uuid,uuid,uuid,varchar,integer);

CREATE FUNCTION zop.check_predecessor() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE prior zop.installation%ROWTYPE;
BEGIN
 IF NEW.replaces_id IS NOT NULL THEN
  SELECT * INTO prior FROM zop.installation WHERE id=NEW.replaces_id AND
   (tenant_id,site_id)=(NEW.tenant_id,NEW.site_id) FOR UPDATE;
  IF NOT FOUND OR NEW.id=prior.id OR prior.status<>'REGISTERED' OR prior.product_key IS NULL
     OR NEW.product_key IS DISTINCT FROM prior.product_key OR NEW.installation_epoch<>prior.installation_epoch+1
  THEN RAISE EXCEPTION 'INVALID_PREDECESSOR'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION zop.check_predecessor() FROM PUBLIC;
CREATE TRIGGER installation_lineage BEFORE INSERT ON zop.installation FOR EACH ROW EXECUTE FUNCTION zop.check_predecessor();
COMMIT;
