import {currentIdentity,authorityReason,currentArtifact,currentEntitlement,currentGrant,requireLifecycle,signedAuthority} from './authority.ts';
import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {signMessage,verifyMessage} from '../../../packages/signing-ts/index.ts';
import {SyntheticContext, activeAgent, audit, canon, hash, requireThat, scope, uuid, type Identity, type Tx} from './context.ts';
import {boundKey,currentBackup} from './evidence.ts';

function executionId(binding:string) {
  // uuid.NewSHA1(uuid.NameSpaceOID, []byte(binding)) in packages/deployment.
  const id=createHash('sha1').update(Buffer.from('6ba7b8129dad11d180b400c04fd430c8','hex')).update(binding).digest().subarray(0,16);
  id[6]=(id[6]&15)|80;id[8]=(id[8]&63)|128;
  return id.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
}
async function siteLock(tx:Tx,site:string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${site},5))`;
}
const acceptedOutcomes=new Set(['VERIFIED/SUCCEEDED/NONE','BEFORE_EFFECT/REJECTED/PRECONDITION_FAILED','POST_VERIFY/FAILED/PRECONDITION_FAILED','POST_VERIFY/UNKNOWN/EXECUTION_UNKNOWN','AFTER_EFFECT/FAILED/OTHER_CODED']);
export class JobService {
  readonly ctx:SyntheticContext;
  constructor(ctx:SyntheticContext) {this.ctx=ctx;}
  create(p:Identity,planId:string,grantIds:string[],idempotency:string) {
    this.ctx.authorise(p,['operator']);uuid(planId);uuid(idempotency);
    requireThat(Array.isArray(grantIds)&&grantIds.length>0&&grantIds.length<=8&&new Set(grantIds).size===grantIds.length,'APPROVAL_LIST');grantIds.forEach(uuid);
    const request=hash(canon({planId,grants:[...grantIds].sort()}));
    const cfg=this.ctx.config;
    return this.ctx.database.run(p,async tx=>{
      await siteLock(tx,p.siteId);
      const old=await tx.management_job.findFirst({where:{...scope(p),command_type:'DEPLOY_RELEASE',idempotency_key:idempotency}});
      if(old) {requireThat(old.request_sha256===request,'IDEMPOTENCY_CONFLICT');return old.id;}
      const plan=await tx.deployment_plan.findUniqueOrThrow({where:{id:planId}});
      await requireLifecycle(tx,p,plan.installation_id);
      requireThat(plan.ready,'PREREQUISITE_FAILED');
      const hold=await tx.management_job.findFirst({where:{...scope(p),command_type:'DEPLOY_RELEASE',state:{notIn:['SUCCEEDED','REJECTED','CANCELLED']}}});
      requireThat(!hold,'SITE_HOLD');
      const agent=await tx.site_agent.findFirstOrThrow({where:{installation_id:plan.installation_id,status:'ENROLLED'}});
      const asAgent={...p,role:'agent' as const,agent:agent.id,installation:agent.installation_id};
      await activeAgent(tx,asAgent);
      const identityUntil=await currentIdentity(this.ctx,tx,asAgent);
      const manifest=await currentArtifact(this.ctx,tx,plan.artifact_sha256);
      const product=manifest.body.product_id;
      const parts=(v:string)=>v.split('.').map(Number);
      const av=parts(agent.agent_version),min=parts(manifest.body.min_agent_version);
      requireThat(av.length===3 && min.length===3 && [...av,...min].every(Number.isSafeInteger) && (av[0]>min[0]||av[0]===min[0]&&(av[1]>min[1]||av[1]===min[1]&&av[2]>=min[2])),'AGENT_VERSION');
      const ent=await currentEntitlement(this.ctx,tx,p,product);
      const {proof:backup,validUntil:backupUntil}=await currentBackup(this.ctx,tx,asAgent,plan);
      const proofs=[];
      let deadline=Math.min(Date.now()+300000,Date.parse(manifest.body.expires_at),Date.parse(ent.body.expires_at),backupUntil,identityUntil);
      for(const id of grantIds) {
        const {proof,validUntil}=await currentGrant(this.ctx,tx,p,id,plan.artifact_sha256,'DEPLOY_RELEASE',product,false);
        deadline=Math.min(deadline,validUntil);
        proofs.push(proof);
      }
      const now=new Date();requireThat(deadline>+now,'AUTHORITY_EXPIRED');
      const seq=(await tx.management_job.aggregate({where:{installation_id:plan.installation_id},_max:{job_sequence:true}}))._max.job_sequence??0n;
      const sequence=Number(seq+1n);requireThat(Number.isSafeInteger(sequence),'SEQUENCE_LIMIT');
      const nonce=randomBytes(24).toString('base64url');
      const body={job_id:plan.id,installation_id:plan.installation_id,agent_id:agent.id,command_type:'DEPLOY_RELEASE',params:{manifest_sha256:plan.artifact_sha256,product_key:product,release_channel:'pilot'},sequence,nonce,idempotency_key:idempotency,issued_at:now.toISOString(),not_before:now.toISOString(),expires_at:new Date(deadline).toISOString(),min_agent_version:manifest.body.min_agent_version,approval_grant_ids:grantIds,preconditions:{}};
      const signed=signMessage(canon({contract_id:'MC-03',schema_version:'1.2.0',message_id:randomUUID(),sent_at:now.toISOString(),...scope(p),body}),{contract:'MC-03',scope:scope(p)},cfg.trust,cfg.opsJob.kid,cfg.opsJob.privateKey);
      const bundle=canon({job:JSON.parse(signed),manifest,grants:proofs,backup});
      await tx.management_job.create({data:{...scope(p),id:plan.id,agent_id:agent.id,installation_id:plan.installation_id,command_type:'DEPLOY_RELEASE',idempotency_key:idempotency,nonce,job_sequence:sequence,payload_sha256:hash(signed),state:'RECEIVED',created_at:now,expires_at:new Date(deadline),target_sha256:plan.artifact_sha256,bundle_wire:bundle,execution_id:executionId(hash(bundle)),request_sha256:request}});
      for(const grant_id of grantIds) await tx.job_approval_grant.create({data:{...scope(p),id:randomUUID(),job_id:plan.id,grant_id}});
      for(const state of ['VALIDATED','ACCEPTED']) await tx.management_job.update({where:{id:plan.id},data:{state}});
      await tx.outbox_event.create({data:{...scope(p),id:randomUUID(),event_type:'COMMAND_AVAILABLE',body_sha256:hash(bundle),created_at:now}});
      await audit(tx,p,'JOB_CREATED',plan.id,plan.id);
      return plan.id;
    });
  }
  next(p:Identity) {
    this.ctx.authorise(p,['agent']);
    return this.ctx.database.run(p,async tx=>{
      await siteLock(tx,p.siteId);
      const job=await tx.management_job.findFirst({where:{agent_id:p.agent,installation_id:p.installation,state:'ACCEPTED'},orderBy:{job_sequence:'asc'}});
      if(!job) {await activeAgent(tx,p);return null;}
      const prior=await tx.job_attempt.findFirst({where:{job_id:job.id},orderBy:{attempt_no:'desc'}});
      if(prior && await tx.operational_audit_event.count({where:{correlation_id:job.id,event_code:'DISPATCH_AUTHORITY_ENDED'}})) return null;
      const reason=await this.dispatchReason(tx,p,job);
      if(reason) {
        if(!prior) await tx.management_job.update({where:{id:job.id},data:{state:'REJECTED'}});
        await audit(tx,p,prior?'DISPATCH_AUTHORITY_ENDED':'UNDISPATCHED_AUTHORITY_ENDED',job.id,job.id,'DENIED',reason);
        return null;
      }
      const now=new Date();
      if(prior && (+now-+prior.started_at<250 || prior.attempt_no>=20)) return null;
      await tx.job_attempt.create({data:{...scope(p),id:randomUUID(),job_id:job.id,attempt_no:(prior?.attempt_no??0)+1,state:'DELIVERED',started_at:now}});
      await audit(tx,p,'COMMAND_DISPATCHED',job.id,job.id);
      return job.bundle_wire;
    });
  }
  private dispatchReason(tx:Tx,p:Identity,job:{id:string;expires_at:Date;bundle_wire:string|null;payload_sha256:string}) {
    return authorityReason(async()=>{
      await requireLifecycle(tx,p,p.installation);
      await activeAgent(tx,p);
      const identityUntil=await currentIdentity(this.ctx,tx,p);
      const bundle=JSON.parse(job.bundle_wire!);
      const plan=await tx.deployment_plan.findUniqueOrThrow({where:{id:job.id}});
      const manifest=await currentArtifact(this.ctx,tx,plan.artifact_sha256);
      const product=manifest.body.product_id;
      const command=signedAuthority(this.ctx,canon(bundle.job),'MC-03',p);
      requireThat(command.contract_id==='MC-03' && command.body.agent_id===p.agent && command.body.installation_id===p.installation && command.body.job_id===job.id && hash(canon(command))===job.payload_sha256,'COMMAND_BINDING');
      requireThat(canon(manifest)===canon(bundle.manifest),'ARTIFACT_BINDING');
      const ent=await currentEntitlement(this.ctx,tx,p,product);
      const backup=await currentBackup(this.ctx,tx,p,plan,canon(bundle.backup));
      let deadline=Math.min(+job.expires_at,identityUntil,backup.validUntil,Date.parse(ent.body.expires_at),Date.parse(manifest.body.expires_at));
      const joins=await tx.job_approval_grant.findMany({where:{job_id:job.id}});
      requireThat(joins.length>0 && joins.length===command.body.approval_grant_ids.length && joins.length===bundle.grants.length,'GRANT_BINDING');
      for(const [i,id] of command.body.approval_grant_ids.entries()) {
        requireThat(joins.some(g=>g.grant_id===id),'GRANT_BINDING');
        const {proof,validUntil}=await currentGrant(this.ctx,tx,p,id,plan.artifact_sha256,'DEPLOY_RELEASE',product,true);
        deadline=Math.min(deadline,validUntil);
        requireThat(canon(proof)===canon(bundle.grants[i]),'GRANT_BINDING');
      }
      requireThat(deadline>Date.now(),'AUTHORITY_EXPIRED');
    });
  }
  deliveryStatus(p:Identity,id:string) {
    this.ctx.authorise(p,['operator']);uuid(id);
    return this.ctx.database.run(p,async tx=>{
      const job=await tx.management_job.findUniqueOrThrow({where:{id}});
      const attempts=await tx.job_attempt.count({where:{job_id:id}});
      const receipt=await tx.job_receipt.findUnique({where:{job_id:id}});
      const asAgent={...p,role:'agent' as const,agent:job.agent_id,installation:job.installation_id??undefined};
      const unresolved=job.state==='ACCEPTED' && attempts>0 && (+job.expires_at<=Date.now() || attempts>=20 || await tx.operational_audit_event.count({where:{correlation_id:id,event_code:'DISPATCH_AUTHORITY_ENDED'}})>0 || !!await this.dispatchReason(tx,asAgent,job));
      return {id,state:job.state,attempts,delivery:receipt?'TERMINAL_RECEIPT':unresolved?'RECONCILIATION_REQUIRED':attempts?'AWAITING_RECEIPT':job.state==='REJECTED'?'NEVER_DISPATCHED':'QUEUED',receipt:receipt?.signed_wire??null};
    });
  }
  progress(p:Identity,wire:string) {
    this.ctx.authorise(p,['agent']);
    const m=verifyMessage(wire,{contract:'AUX-01',scope:scope(p)},this.ctx.config.trust);
    requireThat(m.contract_id==='AUX-01','PROGRESS_CONTRACT');
    return this.ctx.database.run(p,async tx=>{
      await siteLock(tx,p.siteId);await activeAgent(tx,p);await boundKey(this.ctx,tx,p,m.signature.kid,'agent_progress');
      const b=m.body,job=await tx.management_job.findFirstOrThrow({where:{id:b.job_id,agent_id:p.agent,installation_id:p.installation,state:'ACCEPTED'}});
      requireThat(b.execution_id===job.execution_id && /^(VERIFY_ARTIFACT|PREFLIGHT|POST_VERIFY|BEFORE_EFFECT|VERIFIED)$/.test(b.stage_code),'PROGRESS_BINDING');
      const first=await tx.job_attempt.findFirst({where:{job_id:job.id,state:'DELIVERED'},orderBy:{attempt_no:'asc'}});
      requireThat(first,'UNDELIVERED');
      const event=Date.parse(b.event_at),sent=Date.parse(m.sent_at);
      // One second of synthetic peer clock skew. Reconnection has no maximum transit delay.
      requireThat(event>=+first.started_at-1000 && event<=sent && sent<=Date.now()+1000,'PROGRESS_TIME');
      const stages={RECEIVED:['VERIFY_ARTIFACT'],VALIDATED:['VERIFY_ARTIFACT','PREFLIGHT'],ACCEPTED:['PREFLIGHT','BEFORE_EFFECT'],RUNNING:['VERIFY_ARTIFACT','BEFORE_EFFECT','POST_VERIFY','VERIFIED']};
      requireThat(stages[b.progress_state].includes(b.stage_code),'PROGRESS_STAGE');
      const prev=await tx.job_progress_event.findFirst({where:{job_id:job.id},orderBy:{sequence_number:'desc'}});
      if(prev?.sequence_number===BigInt(b.sequence_number) && prev.signed_wire===canon(m)) return;
      const states=['RECEIVED','VALIDATED','ACCEPTED','RUNNING'];
      requireThat(BigInt(b.sequence_number)===(prev?.sequence_number??0n)+1n && (!prev || event>=+prev.event_at) && (!prev||states.indexOf(b.progress_state)>=states.indexOf(prev.progress_state)),'PROGRESS_SEQUENCE');
      await tx.job_progress_event.create({data:{...scope(p),id:m.message_id,job_id:job.id,stage_code:b.stage_code,progress_state:b.progress_state,event_at:new Date(b.event_at),sequence_number:b.sequence_number,signed_wire:canon(m)}});
      await audit(tx,p,'PROGRESS_ACCEPTED',m.message_id,job.id);
    });
  }
  receipt(p:Identity,wire:string) {
    this.ctx.authorise(p,['agent']);
    const m=verifyMessage(wire,{contract:'MC-04',scope:scope(p)},this.ctx.config.trust);
    requireThat(m.contract_id==='MC-04','RECEIPT_CONTRACT');
    return this.ctx.database.run(p,async tx=>{
      await siteLock(tx,p.siteId);
      const identity=await activeAgent(tx,p);await boundKey(this.ctx,tx,p,m.signature.kid,'agent_receipt');
      const b=m.body,job=await tx.management_job.findFirstOrThrow({where:{id:b.job_id,agent_id:p.agent,installation_id:p.installation}});
      requireThat(identity.receipt_kid===m.signature.kid && job.execution_id===b.execution_id && job.target_sha256===b.observed_sha256 && b.clock_confidence==='TRUSTED' && acceptedOutcomes.has([b.stage,b.state,b.error_code].join('/')),'RECEIPT_BINDING');
      const prior=await tx.job_receipt.findUnique({where:{job_id:job.id}});
      if(prior) { requireThat(prior.evidence_sha256===hash(canon(m)),'OUTCOME_CONFLICT');return; }
      requireThat(job.state==='ACCEPTED' && await tx.job_attempt.count({where:{job_id:job.id}})>0,'UNDELIVERED');
      await tx.job_receipt.create({data:{...scope(p),id:m.message_id,job_id:job.id,terminal_state:b.state,evidence_sha256:hash(canon(m)),completed_at:new Date(b.event_at),signed_wire:wire}});
      if(b.state!=='REJECTED') await tx.management_job.update({where:{id:job.id},data:{state:'RUNNING'}});
      await tx.management_job.update({where:{id:job.id},data:{state:b.state}});
      await audit(tx,p,'RECEIPT_ACCEPTED',m.message_id,job.id);
    });
  }
}
