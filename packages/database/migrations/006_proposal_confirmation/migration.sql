BEGIN;
-- Only an original staging invocation holds the random preimage. Older
-- proposals and direct inserts without a commitment can never be confirmed.
ALTER TABLE zop.site_configuration_revision ADD COLUMN confirmation_commitment char(64)
 CHECK (confirmation_commitment ~ '^[0-9a-f]{64}$');
CREATE TABLE zop.proposal_confirmation (
 revision_id uuid PRIMARY KEY, tenant_id uuid NOT NULL, site_id uuid NOT NULL,
 approval_id uuid NOT NULL UNIQUE, config_sha256 char(64) NOT NULL,
 proof_sha256 char(64) NOT NULL, signer_id uuid NOT NULL, signer_kid varchar(120) NOT NULL,
 observed_at timestamptz NOT NULL, deadline timestamptz NOT NULL CHECK(observed_at < deadline),
 FOREIGN KEY(tenant_id,site_id,revision_id) REFERENCES zop.site_configuration_revision(tenant_id,site_id,id),
 FOREIGN KEY(tenant_id,site_id,approval_id) REFERENCES zop.approval_grant(tenant_id,site_id,id)
);
ALTER TABLE zop.proposal_confirmation ENABLE ROW LEVEL SECURITY;
ALTER TABLE zop.proposal_confirmation FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON zop.proposal_confirmation USING
 (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid AND site_id=nullif(current_setting('app.site_id',true),'')::uuid);
GRANT SELECT ON zop.proposal_confirmation TO zop_runtime;
CREATE FUNCTION zop.confirm_proposal(revision uuid, grant_id uuid, proof text, secret text, original_deadline timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE inserted integer;
BEGIN
 INSERT INTO zop.proposal_confirmation
 SELECT r.id,r.tenant_id,r.site_id,g.id,r.config_sha256,g.ops_grant_sha256,k.id,k.key_id,
        statement_timestamp(),original_deadline
 FROM zop.site_configuration_revision r JOIN zop.approval_grant g
 ON (r.tenant_id,r.site_id,r.approval_id)=(g.tenant_id,g.site_id,g.id)
 JOIN zop.site_authoriser_key k ON (g.tenant_id,g.site_id,g.site_authoriser_key_id)=(k.tenant_id,k.site_id,k.key_id)
 WHERE r.id=revision AND g.id=grant_id AND g.ops_grant_sha256=proof
 AND r.confirmation_commitment=encode(sha256(convert_to(secret,'UTF8')),'hex')
 AND r.config_sha256=g.target_sha256 AND g.consumed_at IS NOT NULL
 AND k.id=(g.signed_wire::jsonb #>> '{body,site_authoriser_id}')::uuid
 AND clock_timestamp()<original_deadline AND original_deadline<=least(k.valid_until,g.valid_until)
 AND original_deadline<=(g.signed_wire::jsonb #>> '{body,valid_until}')::timestamptz;
 GET DIAGNOSTICS inserted=ROW_COUNT;
 RETURN inserted=1;
END $$;
REVOKE ALL ON FUNCTION zop.confirm_proposal(uuid,uuid,text,text,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION zop.confirm_proposal(uuid,uuid,text,text,timestamptz) TO zop_synthetic_provision;
COMMIT;
