BEGIN;
-- A direct INSERT uses the same enrolled signer as the signed grant. A
-- deferred recheck covers waits after insertion, including the audit chain.
CREATE FUNCTION zop.check_configuration_consent() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  consent zop.site_authoriser_key%ROWTYPE;
  grant_row zop.approval_grant%ROWTYPE;
  observed timestamptz;
BEGIN
  SELECT * INTO STRICT grant_row FROM zop.approval_grant
   WHERE (tenant_id,site_id,id)=(NEW.tenant_id,NEW.site_id,NEW.approval_id);
  SELECT * INTO consent FROM zop.site_authoriser_key
   WHERE (tenant_id,site_id)=(NEW.tenant_id,NEW.site_id)
     AND id=(grant_row.signed_wire::jsonb #>> '{body,site_authoriser_id}')::uuid
     AND key_id=grant_row.site_authoriser_key_id FOR SHARE;
  observed := clock_timestamp();
  IF consent.id IS NULL OR consent.revoked_at IS NOT NULL
     OR consent.valid_from > observed OR consent.valid_until <= observed
     OR grant_row.revoked_at IS NOT NULL OR grant_row.valid_until <= observed
     OR grant_row.valid_from > observed THEN
    RAISE EXCEPTION 'CONFIG_CONSENT_UNAVAILABLE';
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION zop.check_configuration_consent() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER configuration_consent_at_completion
AFTER INSERT ON zop.site_configuration_revision DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION zop.check_configuration_consent();
COMMIT;
