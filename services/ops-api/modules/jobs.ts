import {authorityWindow,currentIdentity,authorityReason,currentArtifact,currentEntitlement,currentGrant,requireLifecycle,signedAuthority} from './authority.ts';
import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {signMessage,verifyMessage} from '../../../packages/signing-ts/index.ts';
import {SyntheticContext, ServiceError, activeAgent, audit, canon, hash, requireThat, scope, uuid, type Identity, type Tx} from './context.ts';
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
// One unaffiliated poll owns the return path until its promise settles.
// The database also excludes overlapping transaction owners across processes.
const activePolls=new Set<string>();
const retryIntervalMs=250;
const possibleDelivery=['DELIVERED','PUBLICATION_POSSIBLE'];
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
      const manifest=await currentArtifact(this.ctx,tx,plan.artifact_sha256);
      const product=manifest.body.product_id;
      const ent=await currentEntitlement(this.ctx,tx,p,product);
      const agent=await tx.site_agent.findFirstOrThrow({where:{installation_id:plan.installation_id,status:'ENROLLED'}});
      const asAgent={...p,role:'agent' as const,agent:agent.id,installation:agent.installation_id};
      await activeAgent(tx,asAgent);
      const identityUntil=await currentIdentity(this.ctx,tx,asAgent);
      const parts=(v:string)=>v.split('.').map(Number);
      const av=parts(agent.agent_version),min=parts(manifest.body.min_agent_version);
      requireThat(av.length===3 && min.length===3 && [...av,...min].every(Number.isSafeInteger) && (av[0]>min[0]||av[0]===min[0]&&(av[1]>min[1]||av[1]===min[1]&&av[2]>=min[2])),'AGENT_VERSION');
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
  async next(p:Identity) {
    this.ctx.authorise(p,['agent']);
    const owner=[p.tenantId,p.siteId,p.installation,p.agent].join('/');
    if(activePolls.has(owner)) return null;
    activePolls.add(owner);
    try {
      return await this.#poll(p,Date.now());
    } finally {
      activePolls.delete(owner);
    }
  }
  async #poll(p:Identity,requestedAt:number) {
    const result=await this.ctx.database.run(p,async tx=>{
      const [poll]=await tx.$queryRaw<{owned:boolean}[]>`SELECT pg_try_advisory_xact_lock(hashtextextended(${p.agent!},6)) AS owned`;
      if(!poll.owned) return null;
      await siteLock(tx,p.siteId);
      const job=await tx.management_job.findFirst({where:{agent_id:p.agent,installation_id:p.installation,state:'ACCEPTED'},orderBy:{job_sequence:'asc'}});
      if(!job) {await activeAgent(tx,p);return null;}
      const prior=await tx.job_attempt.findFirst({where:{job_id:job.id},orderBy:{attempt_no:'desc'}});
      if(prior && await tx.operational_audit_event.count({where:{correlation_id:job.id,event_code:'DISPATCH_AUTHORITY_ENDED'}})) return null;
      // A pending owner cannot have published: publication also takes siteLock
      // and conditionally promotes exactly its own row.
      if(prior?.state==='PUBLICATION_PENDING' && requestedAt-+prior.started_at<retryIntervalMs) return null;
      if(prior?.state==='PUBLICATION_PENDING'){
        await tx.job_attempt.update({where:{id:prior.id},data:{state:'NOT_PUBLISHED'}});
      }
      const possible=prior && await tx.job_attempt.count({where:{job_id:job.id,state:{in:possibleDelivery}}});
      let deadline=0;
      const reason=await authorityReason(async()=>{ deadline=(await this.dispatchAuthority(tx,p,job)).deadline; });
      if(reason) {
        if(!possible) await tx.management_job.update({where:{id:job.id},data:{state:'REJECTED'}});
        await audit(tx,p,possible?'DISPATCH_AUTHORITY_ENDED':'UNDISPATCHED_AUTHORITY_ENDED',job.id,job.id,'DENIED',reason);
        return null;
      }
      const now=new Date();
      if(prior && prior.attempt_no>=20) {
        if(!possible) await tx.management_job.update({where:{id:job.id},data:{state:'REJECTED'}});
        return null;
      }
      if(prior && requestedAt-+prior.started_at<retryIntervalMs) return null;
      if(prior?.state==='PUBLICATION_POSSIBLE'){
        const published=await tx.operational_audit_event.findFirstOrThrow({where:{resource_id:prior.id,correlation_id:job.id,event_code:'DISPATCH_PUBLICATION'}});
        const [{now:dbNow}]=await tx.$queryRaw<{now:Date}[]>`SELECT clock_timestamp() AS now`;
        if(Math.min(requestedAt,+dbNow)<+published.created_at+retryIntervalMs) return null;
      }
      const attemptId=randomUUID();
      const window=await authorityWindow(tx,deadline);
      if(!window.open()) {
        if(!possible) await tx.management_job.update({where:{id:job.id},data:{state:'REJECTED'}});
        await audit(tx,p,possible?'DISPATCH_AUTHORITY_ENDED':'UNDISPATCHED_AUTHORITY_ENDED',job.id,job.id,'DENIED','AUTHORITY_EXPIRED');
        return null;
      }
      await tx.job_attempt.create({data:{...scope(p),id:attemptId,job_id:job.id,attempt_no:(prior?.attempt_no??0)+1,state:'PUBLICATION_PENDING',started_at:now}});
      await audit(tx,p,'DISPATCH_ADMITTED',attemptId,job.id);
      return {wire:job.bundle_wire,jobId:job.id,attemptId,window};
    });
    if(!result) return null;
    let publicationDenial:string|null=null;
    if(result.window.open()){
      const ready=await this.ctx.database.run(p,async tx=>{
        await siteLock(tx,p.siteId);
        if(!result.window.open()) return false;
        const job=await tx.management_job.findUniqueOrThrow({where:{id:result.jobId}});
        const pending=await tx.job_attempt.findUniqueOrThrow({where:{id:result.attemptId}});
        if(pending.state!=='PUBLICATION_PENDING') return false;
        if(job.state!=='ACCEPTED'){
          await tx.job_attempt.update({where:{id:pending.id},data:{state:'NOT_PUBLISHED'}});
          return false;
        }
        let checkTrust=()=>false;
        const reason=await authorityReason(async()=>{checkTrust=(await this.dispatchAuthority(tx,p,job)).trusted;});
        if(reason){
          await tx.job_attempt.update({where:{id:pending.id},data:{state:'NOT_PUBLISHED'}});
          const prior=await tx.job_attempt.count({where:{job_id:job.id,state:{in:possibleDelivery}}});
          if(!prior) await tx.management_job.update({where:{id:job.id},data:{state:'REJECTED'}});
          await audit(tx,p,prior?'DISPATCH_AUTHORITY_ENDED':'UNDISPATCHED_AUTHORITY_ENDED',job.id,job.id,'DENIED',reason);
          return false;
        }
        const claim=await tx.job_attempt.updateMany({where:{id:result.attemptId,state:'PUBLICATION_PENDING'},data:{state:'PUBLICATION_POSSIBLE'}});
        if(!claim.count) return false;
        // This observation is after the durable admission commit. It bounds
        // a new receipt even when admission had waited on the audit chain.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${p.siteId},1))`;
        const lease=await authorityWindow(tx,result.window.deadline);
        await audit(tx,p,'DISPATCH_PUBLICATION',result.attemptId,result.jobId,'OK','NONE',lease.observed);
        return {lease,checkTrust};
      });
      if(ready){
        if(!ready.checkTrust()) publicationDenial='SIGNATURE_UNTRUSTED';
        else if(result.window.open() && ready.lease.open(+ready.lease.observed+retryIntervalMs)) return result.wire;
      }
    }

    // Only this invocation could have published this attempt. If the process
    // dies here, the durable possible-delivery record conservatively holds it.
    await this.ctx.database.run(p,async tx=>{
      await siteLock(tx,p.siteId);
      const changed=await tx.job_attempt.updateMany({where:{id:result.attemptId,state:{in:['PUBLICATION_PENDING','PUBLICATION_POSSIBLE']}},data:{state:'NOT_PUBLISHED'}});
      if(!changed.count) return;
      const earlier=await tx.job_attempt.count({where:{job_id:result.jobId,state:{in:possibleDelivery}}});
      if(!publicationDenial && result.window.open()){
        await audit(tx,p,'PUBLICATION_SUPPRESSED',result.attemptId,result.jobId,'DENIED','POLL_LEASE_ENDED');
        return;
      }
      if(!earlier) await tx.management_job.updateMany({where:{id:result.jobId,state:'ACCEPTED'},data:{state:'REJECTED'}});
      await audit(tx,p,earlier?'DISPATCH_AUTHORITY_ENDED':'UNDISPATCHED_AUTHORITY_ENDED',result.attemptId,result.jobId,'DENIED',publicationDenial??'AUTHORITY_EXPIRED');
    });
    return null;
  }
  private async dispatchAuthority(tx:Tx,p:Identity,job:{id:string;expires_at:Date;bundle_wire:string|null;payload_sha256:string}) {
    await requireLifecycle(tx,p,p.installation);
    const bundle=JSON.parse(job.bundle_wire!);
    const plan=await tx.deployment_plan.findUniqueOrThrow({where:{id:job.id}});
    const manifest=await currentArtifact(this.ctx,tx,plan.artifact_sha256);
    const product=manifest.body.product_id;
    const command=signedAuthority(this.ctx,canon(bundle.job),'MC-03',p);
    requireThat(command.contract_id==='MC-03' && command.body.agent_id===p.agent && command.body.installation_id===p.installation && command.body.job_id===job.id && hash(canon(command))===job.payload_sha256,'COMMAND_BINDING');
    requireThat(canon(manifest)===canon(bundle.manifest),'ARTIFACT_BINDING');
    const ent=await currentEntitlement(this.ctx,tx,p,product);
    const agent=await activeAgent(tx,p);
    const identityUntil=await currentIdentity(this.ctx,tx,p);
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
    const signedEnd=Date.parse(command.body.expires_at);
    requireThat(Date.parse(command.body.not_before)<=Date.now() && signedEnd>Date.now() && deadline>Date.now(),'AUTHORITY_EXPIRED');
    // The immutable bundle must enforce any tighter current deadline in transit.
    requireThat(signedEnd<=deadline,'AUTHORITY_WINDOW_SHORTENED');
    // Mutable synthetic trust is outside PostgreSQL. Reverify the frozen
    // signed evidence synchronously before handing bytes to the caller.
    const proofs:[string,string,Identity?][]=[
      [agent.identity_wire!,'MC-01',p],[canon(command),'MC-03',p],
      [canon(manifest),'MC-05'],[canon(ent),'MC-08',p],[canon(backup.proof),'MC-14',p],
    ];
    for(const proof of bundle.grants) proofs.push([canon(proof),'MC-09',p]);
    const trusted=()=>{
      try {
        for(const [wire,contract,principal] of proofs) signedAuthority(this.ctx,wire,contract,principal);
        return true;
      }catch(error){
        if(error instanceof ServiceError) return false;
        throw error;
      }
    };
    return {deadline:signedEnd,trusted};
  }
  deliveryStatus(p:Identity,id:string) {
    this.ctx.authorise(p,['operator']);uuid(id);
    return this.ctx.database.run(p,async tx=>{
      const job=await tx.management_job.findUniqueOrThrow({where:{id}});
      const attempts=await tx.job_attempt.count({where:{job_id:id,state:{in:possibleDelivery}}});
      const pending=await tx.job_attempt.count({where:{job_id:id,state:'PUBLICATION_PENDING'}});
      const receipt=await tx.job_receipt.findUnique({where:{job_id:id}});
      const asAgent={...p,role:'agent' as const,agent:job.agent_id,installation:job.installation_id??undefined};
      const latest=await tx.job_attempt.findFirst({where:{job_id:id},orderBy:{attempt_no:'desc'},select:{attempt_no:true}});
      const unresolved=job.state==='ACCEPTED' && attempts>0 && (+job.expires_at<=Date.now() || (latest?.attempt_no??0)>=20 || await tx.operational_audit_event.count({where:{correlation_id:id,event_code:'DISPATCH_AUTHORITY_ENDED'}})>0 || !!await authorityReason(()=>this.dispatchAuthority(tx,asAgent,job)));
      return {id,state:job.state,attempts,delivery:receipt?'TERMINAL_RECEIPT':pending && !attempts?'PENDING_PUBLICATION':unresolved?'RECONCILIATION_REQUIRED':attempts?'AWAITING_RECEIPT':job.state==='REJECTED'?'NEVER_DISPATCHED':'QUEUED',receipt:receipt?.signed_wire??null};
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
      const first=await tx.job_attempt.findFirst({where:{job_id:job.id,state:{in:possibleDelivery}},orderBy:{attempt_no:'asc'}});
      requireThat(first,'UNDELIVERED');
      let anchor=first.started_at;
      if(first.state==='PUBLICATION_POSSIBLE'){
        const stamps=await tx.operational_audit_event.findMany({
          where:{...scope(p),correlation_id:job.id,resource_id:first.id,event_code:'DISPATCH_PUBLICATION'},
          select:{created_at:true,outcome:true,reason_code:true},take:2,
        });
        requireThat(stamps.length===1 && stamps[0].outcome==='OK' && stamps[0].reason_code==='NONE'
          && +stamps[0].created_at>=+first.started_at,'PUBLICATION_EVIDENCE');
        anchor=stamps[0].created_at;
      }
      const event=Date.parse(b.event_at),sent=Date.parse(m.sent_at);
      // One second of synthetic peer clock skew. Reconnection has no maximum transit delay.
      requireThat(event>=+anchor-1000 && event<=sent && sent<=Date.now()+1000,'PROGRESS_TIME');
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
      const first=await tx.job_attempt.findFirst({where:{job_id:job.id,state:{in:possibleDelivery}},orderBy:{attempt_no:'asc'}});
      requireThat(job.state==='ACCEPTED' && first,'UNDELIVERED');
      const stamp=first.state==='DELIVERED'?first.started_at:
        (await tx.operational_audit_event.findFirstOrThrow({where:{correlation_id:job.id,resource_id:first.id,event_code:'DISPATCH_PUBLICATION'}})).created_at;
      const [clock]=await tx.$queryRaw<{observed:Date}[]>`SELECT clock_timestamp() AS observed`;
      const event=Date.parse(b.event_at),sent=Date.parse(m.sent_at);
      requireThat(event>=+stamp-1000 && event<=sent && sent<=+clock.observed+1000,'RECEIPT_TIME');
      await tx.job_receipt.create({data:{...scope(p),id:m.message_id,job_id:job.id,terminal_state:b.state,evidence_sha256:hash(canon(m)),completed_at:new Date(b.event_at),signed_wire:wire}});
      if(b.state!=='REJECTED') await tx.management_job.update({where:{id:job.id},data:{state:'RUNNING'}});
      await tx.management_job.update({where:{id:job.id},data:{state:b.state}});
      await audit(tx,p,'RECEIPT_ACCEPTED',m.message_id,job.id);
    });
  }
}
