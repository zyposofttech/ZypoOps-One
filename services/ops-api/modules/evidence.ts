import {authorityReason,currentEntitlement,currentIdentity,signedAuthority} from './authority.ts';
import {decode} from '../../../packages/management-contracts/index.ts';
import {createPublicKey} from 'node:crypto';
import {verifyMessage} from '../../../packages/signing-ts/index.ts';
import {SyntheticContext, activeAgent, audit, canon, requireThat, scope, uuid, type Identity, type Tx} from './context.ts';

export async function boundKey(ctx:SyntheticContext,tx:Tx,p:Identity,kid:string,purpose:string) {
  await tx.$queryRaw`SELECT kid FROM zop.site_signing_key WHERE kid=${kid} AND agent_id=${p.agent}::uuid FOR SHARE`;
  const now=new Date(), row=await tx.site_signing_key.findFirst({where:{...scope(p),kid,purpose,agent_id:p.agent,valid_from:{lte:now},valid_until:{gt:now},revoked_at:null}});
  const key=ctx.config.trust.get(kid);
  requireThat(row && key && !key.revoked && key.publicKey.equals(createPublicKey(row.public_key_pem)),'SIGNER_BINDING');
  return +row.valid_until;
}
export async function currentBackup(ctx:SyntheticContext,tx:Tx,p:Identity,plan:{id:string;artifact_sha256:string;backup_digest:string;categories:string[]},original?:string) {
  const row=await tx.backup_status.findFirst({where:{operation_id:plan.id,agent_id:p.agent,target_sha256:plan.artifact_sha256,status:'VERIFIED',signed_wire:original},orderBy:{last_verified_at:'desc'}});
  const m=signedAuthority(ctx,row?.signed_wire??null,'MC-14',p);
  requireThat(m.contract_id==='MC-14','BACKUP_CONTRACT');
  const b=m.body,success=Date.parse(b.last_success_at),sent=Date.parse(m.sent_at);
  requireThat(success<=sent && sent<=Date.now() && success+86400000>Date.now() && Math.floor((sent-success)/1000)===b.backup_age_seconds && b.encrypted && b.integrity_verified && b.error_state==='NONE' && b.backup_manifest_sha256===plan.backup_digest && canon([...plan.categories].sort())===canon([...b.dataset_categories].sort()),'BACKUP_STALE');
  const signerUntil=await boundKey(ctx,tx,p,m.signature.kid,'agent_backup_receipt');
  return {proof:m,validUntil:Math.min(signerUntil,success+86400000)};
}
const diagnostics=new Set(['HEALTH_OK','STORAGE_LOW','QUEUE_BACKLOG','LOCAL_OFFLINE']);
function historicalSample(wire:string|null|undefined,p:Identity,agent:string,component:string) {
  if(!wire)return null;
  try {
    const m=decode(wire);
    if(m.contract_id==='MC-07' && m.tenant_id===p.tenantId && m.site_id===p.siteId &&
       m.body.agent_id===agent && m.body.component_name===component && m.body.diagnostic_codes.every(c=>diagnostics.has(c)))return m;
  } catch { /* Legacy rows may lack a decodable signed sample. */ }
  return null;
}
// Both supported synthetic installations run an Agent, Helper and managed product.
// The test profiles have no mandatory gateway. An observed gateway is shown separately.
export async function componentHealth(ctx:SyntheticContext,tx:Tx,p:Identity,agent:string) {
  await tx.$queryRaw`SELECT id FROM zop.site_agent WHERE id=${agent}::uuid FOR SHARE`;
  const identity=await tx.site_agent.findUniqueOrThrow({where:{id:agent},include:{installation:true}});
  const principal={...p,agent,installation:identity.installation_id};
  const valid=identity.status==='ENROLLED' && !(await authorityReason(()=>currentIdentity(ctx,tx,principal)));
  const site=await tx.site.findUniqueOrThrow({where:{id:p.siteId},select:{deployment_profile:true}});
  const supported=site.deployment_profile==='SINGLE_SITE_LAN' && !!identity.installation.product_key;
  const components=[];
  for(const name of ['site-agent','local-helper','product','site-gateway']) {
    const sample=await tx.health_sample.findFirst({where:{agent_id:agent,component_code:name},orderBy:[{captured_at:'desc'},{id:'desc'}]});
    const last=historicalSample(sample?.signed_wire,p,agent,name);
    const body=last?.body;
    const trusted=valid && (!sample?.signed_wire || (last && !await authorityReason(async()=>{
      const m=signedAuthority(ctx,sample!.signed_wire,'MC-07',p);
      requireThat(m.contract_id==='MC-07' && m.body.component_name===name && m.body.agent_id===agent,'HEALTH_BINDING');
      await boundKey(ctx,tx,principal,m.signature.kid,'agent_telemetry');
    })));
    const fresh=body && Date.now()-Date.parse(body.last_verified_at)<=300000;
    const state=!trusted?'UNTRUSTED':!body?'UNKNOWN':!fresh?'STALE':body.state;
    components.push({name,required:name!=='site-gateway',current:state,lastKnown:body?.state??null,capturedAt:body?.captured_at??null,lastVerifiedAt:body?.last_verified_at??null,freshness:!body?'UNKNOWN':fresh?'FRESH':'STALE',diagnostics:body?.diagnostic_codes??[]});
  }
  const required=components.filter(c=>c.required);
  const health=!supported && valid?'UNKNOWN':['UNTRUSTED','DOWN','DEGRADED','STALE','UNKNOWN','HEALTHY'].find(state=>required.some(c=>c.current===state))??'UNKNOWN';
  return {identity:identity.status,identityValid:valid,version:identity.agent_version,profile:site.deployment_profile,product:identity.installation.product_key,health,components,connectivity:'UNVERIFIED'};
}
export class EvidenceService {
  readonly ctx:SyntheticContext;
  constructor(ctx:SyntheticContext) {this.ctx=ctx;}
  backup(p:Identity,id:string,wire:string) {
    this.ctx.authorise(p,['agent']);uuid(id);
    const m=verifyMessage(wire,{contract:'MC-14',scope:scope(p)},this.ctx.config.trust);
    requireThat(m.contract_id==='MC-14','BACKUP_CONTRACT');
    const b=m.body,sent=Date.parse(m.sent_at),success=Date.parse(b.last_success_at),age=Date.now()-success;
    requireThat(sent<=Date.now() && success<=sent && age>=0 && age<86400000 && Math.floor((sent-success)/1000)===b.backup_age_seconds && b.encrypted&&b.integrity_verified&&b.error_state==='NONE','BACKUP_UNAVAILABLE');
    return this.ctx.database.run(p,async tx=>{
      await activeAgent(tx,p);await boundKey(this.ctx,tx,p,m.signature.kid,'agent_backup_receipt');
      const plan=await tx.deployment_plan.findFirstOrThrow({where:{id,installation_id:p.installation}});
      requireThat(plan.backup_digest===b.backup_manifest_sha256 && canon([...plan.categories].sort())===canon([...b.dataset_categories].sort()),'BACKUP_BINDING');
      await tx.backup_status.create({data:{...scope(p),id:m.message_id,agent_id:p.agent,operation_id:plan.id,target_sha256:plan.artifact_sha256,signed_wire:canon(m),backup_manifest_sha256:b.backup_manifest_sha256,status:'VERIFIED',last_verified_at:new Date(success)}});
      await audit(tx,p,'BACKUP_VERIFIED',m.message_id,id);
    });
  }
  health(p:Identity,wire:string) {
    this.ctx.authorise(p,['agent']);
    const m=verifyMessage(wire,{contract:'MC-07',scope:scope(p)},this.ctx.config.trust);
    requireThat(m.contract_id==='MC-07'&&m.body.agent_id===p.agent,'HEALTH_BINDING');
    const b=m.body,time=Date.parse(b.captured_at),verified=Date.parse(b.last_verified_at??'');
    requireThat(b.clock_confidence==='TRUSTED' && time<=Date.now()&&time>Date.now()-300000&&verified<=time && ['site-gateway','site-agent','local-helper','product'].includes(b.component_name) && b.diagnostic_codes.every(c=>diagnostics.has(c)),'HEALTH_POLICY');
    return this.ctx.database.run(p,async tx=>{
      await activeAgent(tx,p);await boundKey(this.ctx,tx,p,m.signature.kid,'agent_telemetry');
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${p.agent!},4))`;
      const last=await tx.health_sample.findFirst({where:{agent_id:p.agent,component_code:b.component_name},orderBy:{captured_at:'desc'}});
      requireThat(!last || time>=+last.captured_at+1000,'TELEMETRY_RATE');
      await tx.health_sample.create({data:{...scope(p),id:m.message_id,agent_id:p.agent,component_code:b.component_name,numeric_value:b.queue_depth,captured_at:new Date(time),signed_wire:canon(m)}});
      await audit(tx,p,'HEALTH_INGESTED',m.message_id,p.agent!);
    });
  }
  status(p:Identity,agent:string,product:string) {
    this.ctx.authorise(p,['operator']);uuid(agent);
    return this.ctx.database.run(p,async tx=>{
      const reason=await authorityReason(()=>currentEntitlement(this.ctx,tx,p,product));
      const projection=await componentHealth(this.ctx,tx,p,agent);
      requireThat(projection.product===product,'PRODUCT_MISMATCH');
      const entitlement=reason==='ENTITLEMENT_EXPIRED'?'EXPIRED':reason==='ENTITLEMENT_NOT_EFFECTIVE'?'NOT_EFFECTIVE':reason?'UNKNOWN':'ASSIGNED';
      return {...projection,entitlement,clinicalAuthorisation:'NONE'};
    });
  }
}
