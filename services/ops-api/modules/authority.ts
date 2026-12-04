import {verifyMessage} from '../../../packages/signing-ts/index.ts';
import {ServiceError, canon, hash, requireThat, scope, type Identity, type SyntheticContext, type Tx} from './context.ts';

// Only admission and dispatch take these locks. Read-only history and local
// reconciliation do not depend on a customer's present commercial eligibility.
export async function lifecycle(tx:Tx,p:Identity,installation?:string) {
  await tx.$executeRaw`SELECT zop.lock_management_scope(${installation??null}::uuid)`;
  const customer=await tx.tenant.findUnique({where:{id:p.tenantId}});
  const site=await tx.site.findUnique({where:{id:p.siteId}});
  const install=installation?await tx.installation.findUnique({where:{id:installation}}):null;
  const successor=installation?await tx.installation.count({where:{replaces_id:installation}}):0;
  return {customer:customer?.status==='ACTIVE',site:site?.status==='ACTIVE',installation:!installation||(install?.status==='REGISTERED' && successor===0)};
}
export async function requireLifecycle(tx:Tx,p:Identity,installation?:string) {
  const eligibility=await lifecycle(tx,p,installation);
  requireThat(eligibility.customer,'CUSTOMER_INACTIVE');
  requireThat(eligibility.site,'SITE_INACTIVE');
  requireThat(eligibility.installation,'INSTALLATION_INACTIVE');
}
export function signedAuthority(ctx:SyntheticContext,wire:string|null,contract:string,p?:Identity) {
  try {return verifyMessage(wire??'',{contract,scope:p?scope(p):undefined},ctx.config.trust);}
  catch {throw new ServiceError('SIGNATURE_UNTRUSTED');}
}
export async function currentArtifact(ctx:SyntheticContext,tx:Tx,digest:string) {
  const row=await tx.deployment_artifact.findUnique({where:{artifact_sha256:digest}});
  const m=signedAuthority(ctx,row?.signed_wire??null,'MC-05');
  requireThat(row?.state==='PUBLISHED' && m.contract_id==='MC-05' && hash(canon(m))===digest && m.body.product_id===row.product_key && Date.parse(m.sent_at)<=Date.now() && Date.parse(m.body.expires_at)>Date.now(),'ARTIFACT_EXPIRED');
  return m;
}
export async function currentEntitlement(ctx:SyntheticContext,tx:Tx,p:Identity,product:string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtextextended(${p.siteId},3))`;
  const row=await tx.entitlement.findFirst({where:{...scope(p),product_key:product},orderBy:{policy_epoch:'desc'}});
  requireThat(row,'ENTITLEMENT_MISSING');
  const m=signedAuthority(ctx,row.signed_wire,'MC-08',p);
  requireThat(m.contract_id==='MC-08' && m.body.product_id===product && hash(canon(m))===row.entitlement_sha256 && BigInt(m.body.policy_epoch)===row.policy_epoch && m.body.post_grace_mode==='WARN_ONLY','ENTITLEMENT_INVALID');
  requireThat(Date.parse(m.body.not_before)<=Date.now(),'ENTITLEMENT_NOT_EFFECTIVE');
  requireThat(Date.parse(m.body.expires_at)>Date.now(),'ENTITLEMENT_EXPIRED');
  return m;
}
export async function currentGrant(ctx:SyntheticContext,tx:Tx,p:Identity,id:string,digest:string,operation:'APPLY_SITE_CONFIG'|'DEPLOY_RELEASE',resource:string,consumed:boolean) {
  await tx.$queryRaw`SELECT id FROM zop.approval_grant WHERE id=${id}::uuid FOR UPDATE`;
  const g=await tx.approval_grant.findUnique({where:{id}});
  const now=Date.now();
  requireThat(g && !g.revoked_at && Boolean(g.consumed_at)===consumed && g.operation===operation && g.target_sha256===digest && +g.valid_from<=now && +g.valid_until>now,'GRANT_UNAVAILABLE');
  const m=signedAuthority(ctx,g.signed_wire,'MC-09',p);
  requireThat(m.contract_id==='MC-09','GRANT_BINDING');
  const b=m.body;
  requireThat(b.grant_id===id && b.operation===operation && b.target_digest_sha256===digest && b.resource_scope.length===1 && b.resource_scope[0]===resource && b.purpose===(operation==='DEPLOY_RELEASE'?'DEPLOYMENT':'CONFIGURATION_CHANGE') && b.maker_id===g.maker_id && b.checker_id===g.checker_id && b.operator_id===b.maker_id && b.maker_id!==b.checker_id && Date.parse(b.valid_from)<=now && Date.parse(b.valid_until)>now && hash(canon(m))===g.ops_grant_sha256,'GRANT_BINDING');
  await tx.$executeRaw`SELECT zop.lock_consent(${b.site_authoriser_id}::uuid)`;
  const signer=await tx.site_authoriser_key.findUnique({where:{id:b.site_authoriser_id}});
  const key=ctx.config.trust.get(b.site_authoriser_attestation.kid);
  requireThat(key && signer && !signer.revoked_at && (!signer.valid_from || +signer.valid_from<=Date.now()) && +signer.valid_until>Date.now() && signer.key_id===b.site_authoriser_attestation.kid && signer.key_id===g.site_authoriser_key_id && signer.algorithm===key.alg && signer.public_key_sha256===hash(key.publicKey.export({type:'spki',format:'der'})),'CONSENT_BINDING');
  return {proof:m,validUntil:Math.min(+g.valid_until,Date.parse(b.valid_until),+signer.valid_until)};
}
export async function authorityReason(work:()=>Promise<unknown>) {
  try {await work();return null;}
  catch(error) {if(error instanceof ServiceError)return error.code;throw error;}
}

export async function currentIdentity(ctx:SyntheticContext,tx:Tx,p:Identity) {
  const record=await tx.site_agent.findFirst({where:{id:p.agent,installation_id:p.installation,status:'ENROLLED'}});
  requireThat(record?.identity_wire,'IDENTITY_UNAVAILABLE');
  const m=signedAuthority(ctx,record.identity_wire,'MC-01',p);
  requireThat(m.contract_id==='MC-01' && m.body.agent_id===record.id && m.body.installation_id===record.installation_id,'IDENTITY_UNAVAILABLE');
  await tx.$queryRaw`SELECT id FROM zop.certificate_identity WHERE installation_id=${record.installation_id}::uuid AND serial=${m.body.cert_serial} FOR SHARE`;
  const now=new Date();
  const valid=await tx.certificate_identity.findFirst({where:{installation_id:record.installation_id,serial:m.body.cert_serial,revoked_at:null,not_before:{lte:now},not_after:{gt:now}}});
  requireThat(valid,'IDENTITY_UNAVAILABLE');
  return +valid.not_after;
}

// The database clock and the central process share a trusted synthetic host.
// Start the monotonic interval before the query, so query latency only
// shortens the remaining window. Round up the DB timestamp precision loss.
export async function authorityWindow(tx:Tx, deadline:number) {
  const sampledAt=performance.now();
  const [row]=await tx.$queryRaw<{observed:Date}[]>`SELECT clock_timestamp() AS observed`;
  return {
    deadline,observed:row.observed,
    open:(until=deadline)=>Math.max(Date.now(),+row.observed+1+Math.ceil(performance.now()-sampledAt))<Math.min(deadline,until),
  };
}
