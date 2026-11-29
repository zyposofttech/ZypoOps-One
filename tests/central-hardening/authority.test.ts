import {after,beforeEach,afterEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {PrismaClient,type Prisma} from '@prisma/client';
import {fixture} from '../central/fixture.ts';
import {createSyntheticApplication} from '../../services/ops-api/modules/application.ts';
import {SyntheticContext,canon,hash,scope} from '../../services/ops-api/modules/context.ts';
import {RegistryService} from '../../services/ops-api/modules/registry.ts';
import {EnrolmentService} from '../../services/ops-api/modules/enrolment.ts';
import {ReadinessService} from '../../services/ops-api/modules/readiness.ts';
import {CatalogueService} from '../../services/ops-api/modules/catalogue.ts';
import {JobService} from '../../services/ops-api/modules/jobs.ts';
import {EvidenceService} from '../../services/ops-api/modules/evidence.ts';
import {OnboardingService} from '../../services/ops-api/modules/onboarding.ts';

const admin=new PrismaClient({datasourceUrl:process.env.TEST_ADMIN_URL});
const details={contract:'synthetic',tier:'test',contact:'local',approver:'local',constraint:'test'};
async function setup() {
  const f=fixture(),s=f.installs[0],app=await createSyntheticApplication(f.config);
  const ctx=app.get(SyntheticContext),auth=(i:{token:string})=>ctx.authenticate(i.token);
  const op=auth(s.maker),device=auth(s.device),provision=auth(s.provisioner);
  const registry=app.get(RegistryService),enrol=app.get(EnrolmentService),catalogue=app.get(CatalogueService);
  const readiness=app.get(ReadinessService),jobs=app.get(JobService),evidence=app.get(EvidenceService);
  await registry.createSite(provision,{code:'test',timezone:'UTC',profile:'SINGLE_SITE_LAN',location:'local',connectivity:'loopback',maintenance:'local'},{legalName:'Synthetic',details});
  await registry.register(provision,{id:s.install,product:s.product,hostDigest:'a'.repeat(64)});
  await registry.enrolAuthoriser(provision,s.authoriser,s.consent);
  const claim=()=>enrol.claim(op,s.install,s.installer.identity.actor);
  const consume=(wire:string)=>enrol.consume(auth(s.installer),wire);
  const enroll=async()=>consume(f.enrollment(s,await claim()));
  const manifest=f.unsigned('MC-05',s,{product_id:s.product,release_id:randomUUID(),health_probes:[{name:'ready',probe_type:'HTTP',target:'/local/v1/readiness'}],expires_at:new Date(Date.now()+3600000).toISOString()});
  const digest=await catalogue.publish(provision,f.signed(manifest,f.global.release));
  async function entitlement(epoch:number,offset=3600000,start=-2000) {
    const m=f.unsigned('MC-08',s,{product_id:s.product,policy_epoch:epoch,issued_at:new Date(Date.now()-10000).toISOString(),not_before:new Date(Date.now()+start).toISOString(),expires_at:new Date(Date.now()+offset).toISOString()});
    await catalogue.entitlement(op,f.signed(m,f.global.entitlement));
  }
  await entitlement(1);
  async function grant(config=false) {
    const settings={pollSeconds:60,profile:'LAN',secretRef:'synthetic-ref:test'};
    const target=config?hash(canon(settings)):digest;
    const id=await catalogue.request(op,target,config?'APPLY_SITE_CONFIG':'DEPLOY_RELEASE');
    await catalogue.approve(auth(s.checker),f.grant(s,id,target,config?{operation:'APPLY_SITE_CONFIG',purpose:'CONFIGURATION_CHANGE',resource_scope:['site-config']}:{}));
    return {id,settings};
  }
  async function plan() {
    const bak=randomBytes(32).toString('hex'),now=new Date().toISOString();
    const row=await readiness.plan(op,s.install,digest,bak,[s.category],{cpu:'amd64',ramMB:8192,diskGB:100,os:'ubuntu-lts',clockTrusted:true,online:true,profile:'SINGLE_SITE_LAN',backupReady:true});
    const m=f.unsigned('MC-14',s,{backup_manifest_sha256:bak,last_success_at:now,backup_age_seconds:0,dataset_categories:[s.category]});
    m.sent_at=now;
    await evidence.backup(device,row.id,f.signed(m,s.keys.backup));
    const approval=await grant();
    return {id:row.id,approval:approval.id,create:()=>jobs.create(op,row.id,[approval.id],randomUUID())};
  }
  const customer=(status:'ACTIVE'|'SUSPENDED_FOR_ONBOARDING'|'EXITED')=>registry.updateCustomer(provision,status,details);
  return {f,s,app,ctx,op,device,provision,registry,catalogue,enrol,readiness,jobs,evidence,claim,consume,enroll,plan,grant,entitlement,customer,digest};
}
let h:Awaited<ReturnType<typeof setup>>;
beforeEach(async()=>{h=await setup();});
afterEach(async()=>{await h.app.close();});
after(async()=>{await admin.$disconnect();});

// Commit the change only once PostgreSQL confirms the competing transaction is waiting.
async function race<T>(change:(tx:Prisma.TransactionClient)=>Promise<unknown>,operation:()=>Promise<T>) {
  let outcome:Promise<PromiseSettledResult<T>[]>|undefined;
  await admin.$transaction(async tx=>{
    await change(tx);
    const [{pid}]=await tx.$queryRaw<{pid:number}[]>`SELECT pg_backend_pid() AS pid`;
    outcome=Promise.allSettled([operation()]);
    const deadline=Date.now()+5000;
    for(;;){
      const [{waiting}]=await tx.$queryRaw<{waiting:boolean}[]>`SELECT EXISTS(SELECT FROM pg_stat_activity WHERE ${pid}::int=ANY(pg_blocking_pids(pid))) AS waiting`;
      if(waiting)break;
      assert.ok(Date.now()<deadline,'operation reached the database lock barrier');
    }
  });
  const [result]=await outcome!;
  if(result.status==='rejected')throw result.reason;
  return result.value;
}
const suspend=(tx:Prisma.TransactionClient)=>tx.tenant.update({where:{id:h.s.tenantId},data:{status:'SUSPENDED_FOR_ONBOARDING'}});
test('suspension commits before claim consumption and preserves the unused claim and identity tables',async()=>{
  const c=await h.claim(),wire=h.f.enrollment(h.s,c);
  await assert.rejects(race(suspend,()=>h.consume(wire)),/CUSTOMER_INACTIVE/);
  await assert.rejects(h.claim(),/CUSTOMER_INACTIVE/);
  await h.ctx.database.run(h.op,async tx=>{
    assert.equal((await tx.enrolment_claim.findUniqueOrThrow({where:{id:c.id}})).consumed_at,null);
    assert.equal(await tx.site_agent.count(),0);assert.equal(await tx.certificate_identity.count(),0);
  });
  await h.customer('ACTIVE');await h.consume(wire);
});
test('suspension commits before job creation and preserves the grant and outbox',async()=>{
  await h.enroll();const plan=await h.plan();
  await assert.rejects(race(suspend,plan.create),/CUSTOMER_INACTIVE/);
  assert.equal((await admin.approval_grant.findUniqueOrThrow({where:{id:plan.approval}})).consumed_at,null);
  assert.equal(await admin.management_job.count({where:{id:plan.id}}),0);
  assert.equal(await admin.outbox_event.count({where:scope(h.op)}),0);
});
const changes={
  suspension:()=>h.customer('SUSPENDED_FOR_ONBOARDING'),exit:()=>h.customer('EXITED'),
  site:()=>admin.site.update({where:{id:h.s.siteId},data:{status:'INACTIVE'}}),
  retirement:()=>admin.installation.update({where:{id:h.s.install},data:{status:'RETIRED'}}),
  expiredEntitlement:()=>h.entitlement(2,-1000,-5000),futureEntitlement:()=>h.entitlement(2,3600000,60000),
  entitlementSigner:async()=>{h.f.trust.get(h.f.global.entitlement)!.revoked=true;},
  expiredConsent:()=>admin.site_authoriser_key.update({where:{id:h.s.authoriser},data:{valid_from:new Date(0),valid_until:new Date(1000)}}),
  futureConsent:()=>admin.site_authoriser_key.update({where:{id:h.s.authoriser},data:{valid_from:new Date(Date.now()+60000)}}),
  revokedConsent:()=>admin.site_authoriser_key.update({where:{id:h.s.authoriser},data:{revoked_at:new Date()}}),
  changedConsent:()=>admin.site_authoriser_key.update({where:{id:h.s.authoriser},data:{public_key_sha256:'0'.repeat(64)}}),
};
for(const [name,change] of Object.entries(changes))test('queued dispatch denies '+name+' and retains the consumed approval',async()=>{
  await h.enroll();const plan=await h.plan();await plan.create();
  if(name==='suspension')assert.equal(await race(suspend,()=>h.jobs.next(h.device)),null);
  else {await change();assert.equal(await h.jobs.next(h.device),null);}
  const result=await h.jobs.deliveryStatus(h.op,plan.id);
  assert.equal(result.delivery,'NEVER_DISPATCHED');assert.equal(result.attempts,0);assert.equal(result.receipt,null);
  assert.ok((await admin.approval_grant.findUniqueOrThrow({where:{id:plan.approval}})).consumed_at);
  assert.equal(await admin.operational_audit_event.count({where:{correlation_id:plan.id,event_code:'UNDISPATCHED_AUTHORITY_ENDED',outcome:'DENIED'}}),1);
});
test('compatible revision permits dispatch and suspension preserves original reconciliation after reactivation',async()=>{
  await h.enroll();const plan=await h.plan();await plan.create();await h.entitlement(2);
  assert.ok(await h.jobs.next(h.device));
  await h.customer('SUSPENDED_FOR_ONBOARDING');assert.equal(await h.jobs.next(h.device),null);
  const status=await h.jobs.deliveryStatus(h.op,plan.id);assert.equal(status.delivery,'RECONCILIATION_REQUIRED');assert.equal(status.attempts,1);
  const job=await admin.management_job.findUniqueOrThrow({where:{id:plan.id}});
  const receipt=h.f.signed(h.f.unsigned('MC-04',h.s,{job_id:plan.id,execution_id:job.execution_id,observed_sha256:h.digest,stage:'VERIFIED',state:'SUCCEEDED',error_code:'NONE',event_at:new Date().toISOString()}),h.s.keys.receipt);
  await h.jobs.receipt(h.device,receipt);await h.customer('ACTIVE');await h.jobs.receipt(h.device,receipt);
  assert.equal((await h.jobs.deliveryStatus(h.op,plan.id)).receipt,receipt);
});
test('single replacement preserves historical scope and rejects new predecessor work',async()=>{
  await h.enroll();const plan=await h.plan();
  const replace=(product=h.s.product)=>h.registry.register(h.provision,{id:randomUUID(),hostDigest:'b'.repeat(64),product,replaces:h.s.install});
  await assert.rejects(replace('other-product'),/INVALID_PREDECESSOR/);
  const results=await Promise.allSettled([replace(),replace()]);
  const successes=results.filter(r=>r.status==='fulfilled');assert.equal(successes.length,1);
  const successor=successes[0].value;assert.equal(successor.installation_epoch,2);
  assert.equal(await admin.site_agent.count({where:{installation_id:successor.id}}),0);
  await assert.rejects(h.claim(),/INSTALLATION_INACTIVE/);await assert.rejects(plan.create(),/INSTALLATION_INACTIVE/);
  await h.customer('EXITED');await assert.rejects(h.customer('ACTIVE'),/APPROVAL_REQUIRED/);
});
test('inactive site denies new claim and consumption',async()=>{
  const claim=await h.claim();await changes.site();
  await assert.rejects(h.claim(),/SITE_INACTIVE/);await assert.rejects(h.consume(h.f.enrollment(h.s,claim)),/SITE_INACTIVE/);
});
test('concurrent customer changes cannot reactivate an exited tenant',async()=>{
  await assert.rejects(race(tx=>tx.tenant.update({where:{id:h.s.tenantId},data:{status:'EXITED'}}),()=>h.customer('ACTIVE')),/APPROVAL_REQUIRED/);
  assert.equal((await admin.tenant.findUniqueOrThrow({where:{id:h.s.tenantId}})).status,'EXITED');
});

const configDenials=['suspension','site','expiredConsent','futureConsent','revokedConsent','changedConsent','revokedGrant','wrongPurpose','wrongResource','wrongDigest'] as const;
for(const condition of configDenials)test('configuration staging denies '+condition+' before consuming consent',async()=>{
  const {id,settings}=await h.grant(true);
  if(condition==='revokedGrant')await h.catalogue.revokeGrant(h.op,id);
  else if(condition==='wrongPurpose'||condition==='wrongResource'||condition==='wrongDigest'){
    // Model a persisted legacy grant with valid signatures but incompatible authorization.
    const digest=hash(canon(settings));
    const wire=h.f.grant(h.s,id,digest,{operation:'APPLY_SITE_CONFIG',purpose:condition==='wrongPurpose'?'DEPLOYMENT':'CONFIGURATION_CHANGE',resource_scope:[condition==='wrongResource'?h.s.product:'site-config'],target_digest_sha256:condition==='wrongDigest'?'a'.repeat(64):digest});
    await admin.approval_grant.update({where:{id},data:{signed_wire:wire,ops_grant_sha256:hash(wire)}});
  }else await changes[condition]();
  await assert.rejects(h.readiness.stage(h.op,0,settings,id));
  assert.equal(await admin.site_configuration_revision.count({where:scope(h.op)}),0);
  assert.equal((await admin.approval_grant.findUniqueOrThrow({where:{id}})).consumed_at,null);
});
test('concurrent configuration stages commit a single revision and roll back the losing grant',async()=>{
  const a=await h.grant(true),b=await h.grant(true);
  const attempts=await Promise.allSettled([a,b].map(g=>h.readiness.stage(h.op,0,g.settings,g.id)));
  assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(await admin.approval_grant.count({where:{...scope(h.op),consumed_at:{not:null}}}),1);
  const row=await admin.site_configuration_revision.findFirstOrThrow({where:scope(h.op)});
  assert.equal(row.revision_no,1n);assert.ok(row.approval_id);
  await assert.rejects(h.readiness.stage(h.op,1,a.settings,row.approval_id));
});
test('direct runtime configuration writes enforce approval and roll back failed insertion',async()=>{
  const a=await h.grant(true),b=await h.grant(true),digest=hash(canon(a.settings));
  const insert=(approval_id:string|null,revision_no:number)=>h.ctx.database.run(h.op,tx=>tx.site_configuration_revision.create({data:{...scope(h.op),id:randomUUID(),config_sha256:digest,revision_no,approval_id}}));
  await assert.rejects(insert(null,1),/CONFIG_APPROVAL_REQUIRED/);
  await insert(a.id,1);
  await assert.rejects(insert(b.id,1));
  assert.equal((await admin.approval_grant.findUniqueOrThrow({where:{id:b.id}})).consumed_at,null);
  const results=await Promise.allSettled([insert(b.id,2),insert(b.id,3)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(await admin.site_configuration_revision.count({where:scope(h.op)}),2);
});
test('direct runtime deployment grant consumption enforces scope, operation, target, window and revocation',async()=>{
  await h.enroll();const plan=await h.plan();await plan.create();
  const insert=(id:string)=>h.ctx.database.run(h.op,tx=>tx.job_approval_grant.create({data:{...scope(h.op),id:randomUUID(),grant_id:id,job_id:plan.id}}));
  await assert.rejects(insert(plan.approval));
  const wrongOp=await h.grant(true);await assert.rejects(insert(wrongOp.id),/GRANT_UNAVAILABLE/);
  const other=await h.grant();await admin.approval_grant.update({where:{id:other.id},data:{target_sha256:'e'.repeat(64)}});await assert.rejects(insert(other.id),/GRANT_UNAVAILABLE/);
  const expired=await h.grant();await admin.approval_grant.update({where:{id:expired.id},data:{valid_from:new Date(0),valid_until:new Date(1000)}});await assert.rejects(insert(expired.id),/GRANT_UNAVAILABLE/);
  const revoked=await h.grant();await h.catalogue.revokeGrant(h.op,revoked.id);await assert.rejects(insert(revoked.id),/GRANT_UNAVAILABLE/);
  const racing=await h.grant();
  await assert.rejects(race(tx=>tx.approval_grant.update({where:{id:racing.id},data:{revoked_at:new Date()}}),()=>insert(racing.id)),/GRANT_UNAVAILABLE/);
  const sibling=h.f.installs[2];
  await admin.site.create({data:{id:sibling.siteId,tenant_id:sibling.tenantId,status:'ACTIVE',site_code:'sibling'}});
  const foreign=await h.grant();await admin.approval_grant.update({where:{id:foreign.id},data:{site_id:sibling.siteId}});await assert.rejects(insert(foreign.id),/GRANT_UNAVAILABLE/);
  for(const {id} of [wrongOp,other,expired,revoked,racing,foreign])assert.equal((await admin.approval_grant.findUniqueOrThrow({where:{id}})).consumed_at,null);
});
test('AUX-01 requires durable dispatch, temporal order, supported stage, sequence and original identity',async()=>{
  await h.enroll();const plan=await h.plan();await plan.create();
  const job=await admin.management_job.findUniqueOrThrow({where:{id:plan.id}});
  function event(sequence_number:number,change={},sent_at?:string){
    const m=h.f.unsigned('AUX-01',h.s,{execution_id:job.execution_id,job_id:plan.id,sequence_number,stage_code:'VERIFY_ARTIFACT',progress_state:'RECEIVED',event_at:new Date().toISOString(),...change});
    m.sent_at=sent_at??new Date().toISOString();
    return h.f.signed(m,h.s.keys.progress);
  }
  const accept=(wire:string)=>h.jobs.progress(h.device,wire);
  await assert.rejects(accept(event(1)),/UNDELIVERED/);
  await h.jobs.next(h.device);
  const future=new Date(Date.now()+60000).toISOString();
  await assert.rejects(accept(event(1,{event_at:future},future)),/PROGRESS_TIME/);
  await assert.rejects(accept(event(1,{},future)),/PROGRESS_TIME/);
  await assert.rejects(accept(event(1,{},new Date(0).toISOString())),/PROGRESS_TIME/);
  await assert.rejects(accept(event(1,{event_at:new Date(0).toISOString()})),/PROGRESS_TIME/);
  await assert.rejects(accept(event(1,{execution_id:randomUUID()})),/PROGRESS_BINDING/);
  await assert.rejects(accept(event(1,{stage_code:'POST_VERIFY'})),/PROGRESS_STAGE/);
  await assert.rejects(accept(event(3)),/PROGRESS_SEQUENCE/);
  const sibling=h.f.installs[1];
  const foreign=h.ctx.authenticate(sibling.device.token);
  await assert.rejects(h.jobs.progress(foreign,event(1)));
  const first=event(1,{progress_state:'VALIDATED'});await accept(first);await accept(first);
  await assert.rejects(accept(event(1)),/PROGRESS_SEQUENCE/);await assert.rejects(accept(event(2)),/PROGRESS_SEQUENCE/);
  const second=event(2,{progress_state:'RUNNING'});
  await admin.management_job.update({where:{id:job.id},data:{expires_at:new Date(Date.now()-1)}});
  await accept(second);
  assert.equal(await admin.job_progress_event.count({where:{job_id:job.id}}),2);
  assert.equal((await h.jobs.deliveryStatus(h.op,job.id)).receipt,null);
});
function health(name:string,state:string,captured:number,verified=captured) {
  const body={agent_id:h.s.agent,component_name:name,state,captured_at:new Date(captured).toISOString(),last_verified_at:new Date(verified).toISOString()};
  return h.evidence.health(h.device,h.f.signed(h.f.unsigned('MC-07',h.s,body),h.s.keys.telemetry));
}
const status=()=>h.evidence.status(h.op,h.s.agent,h.s.product);
test('required component states, freshness and signer trust remain independent across telemetry updates',async()=>{
  await h.enroll();const now=Date.now();
  await health('product','DOWN',now-20000);await health('site-agent','HEALTHY',now-10000);
  assert.equal((await status()).health,'DOWN');
  await health('product','HEALTHY',now-10000);assert.equal((await status()).health,'UNKNOWN');
  await health('local-helper','DEGRADED',now-5000);assert.equal((await status()).health,'DEGRADED');
  await health('local-helper','HEALTHY',now-3000,now-310000);assert.equal((await status()).health,'STALE');
  await health('local-helper','HEALTHY',now-1000);const view=await status();assert.equal(view.health,'HEALTHY');
  assert.equal(view.components.find(c=>!c.required)?.current,'UNKNOWN');assert.equal(view.connectivity,'UNVERIFIED');
  await assert.rejects(health('product','DOWN',now-10000),/TELEMETRY_RATE/);
  await assert.rejects(health('product','DOWN',now-20000),/TELEMETRY_RATE/);
  await assert.rejects(health('product','DOWN',now+60000),/HEALTH_POLICY/);
  h.f.trust.get(h.s.keys.telemetry)!.revoked=true;assert.equal((await status()).health,'UNTRUSTED');
  h.f.trust.get(h.s.keys.telemetry)!.revoked=false;await h.enrol.revoke(h.op,h.s.agent);
  const revoked=await status();assert.equal(revoked.health,'UNTRUSTED');assert.equal(revoked.components.find(c=>c.name==='product')?.lastKnown,'HEALTHY');
});

test('historical deployment survives current health, trust, commercial, backup and site-hold blockers',async t=>{
  await h.enroll();const plan=await h.plan();await plan.create();assert.ok(await h.jobs.next(h.device));
  const row=await admin.management_job.findUniqueOrThrow({where:{id:plan.id}});
  const receipt=h.f.signed(h.f.unsigned('MC-04',h.s,{job_id:plan.id,execution_id:row.execution_id,observed_sha256:h.digest,stage:'VERIFIED',state:'SUCCEEDED',error_code:'NONE',event_at:new Date().toISOString()}),h.s.keys.receipt);
  await h.jobs.receipt(h.device,receipt);
  const assess=()=>h.app.get(OnboardingService).assess(h.op,plan.id);
  async function blocked(reason:string){
    const view=await assess();
    assert.deepEqual(view.historical,{approvals:true,verifiedOutcome:true});assert.ok(view.blockers.some(b=>b.check.toUpperCase()===reason && /^[A-Z_]+$/.test(b.reason)),JSON.stringify(view.blockers));
    assert.equal(view.technical,'INCOMPLETE');assert.equal(view.production,'NO_GO');assert.equal(view.clinical,'NO_GO');
  }
  await blocked('HEALTH');
  const now=Date.now();
  for(const name of ['product','local-helper','site-agent'])await health(name,'HEALTHY',now-5000);
  assert.equal((await assess()).technical,'VERIFIED_SYNTHETIC');
  await health('product','DOWN',now-3000);await blocked('HEALTH');await health('product','HEALTHY',now-1000);
  h.f.trust.get(h.f.global.release)!.revoked=true;await blocked('ARTIFACT');h.f.trust.get(h.f.global.release)!.revoked=false;
  const clock=t.mock.method(Date,'now',()=>now+86400001);
  await blocked('ARTIFACT');await blocked('BACKUP');await blocked('ENTITLEMENT');clock.mock.restore();
  await h.customer('SUSPENDED_FOR_ONBOARDING');await blocked('CUSTOMER');await h.customer('ACTIVE');
  const other=await h.plan();await other.create();await blocked('SITEHOLDCLEAR');
  await h.enrol.revoke(h.op,h.s.agent);await blocked('AGENT');
  await h.registry.register(h.provision,{id:randomUUID(),hostDigest:'f'.repeat(64),product:h.s.product,replaces:h.s.install});
  await blocked('INSTALLATION');
  await h.customer('EXITED');await blocked('CUSTOMER');
  assert.equal((await h.jobs.deliveryStatus(h.op,plan.id)).receipt,receipt);
});
