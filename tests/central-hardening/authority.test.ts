import {after,beforeEach,afterEach,test,type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {PrismaClient,type Prisma} from '@prisma/client';
import {killAtCentralBoundary} from '../central/receipt-cut.ts';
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
async function race<T>(change:(tx:Prisma.TransactionClient)=>Promise<unknown>,operation:()=>Promise<T>,onBlocked?:()=>void) {
  let outcome:Promise<PromiseSettledResult<T>[]>|undefined;
  await admin.$transaction(async tx=>{
    await change(tx);
    const [{pid}]=await tx.$queryRaw<{pid:number}[]>`SELECT pg_backend_pid() AS pid`;
    outcome=Promise.allSettled([operation()]);
    const deadline=Date.now()+5000;
    for(;;){
      const [{waiting}]=await tx.$queryRaw<{waiting:boolean}[]>`SELECT EXISTS(SELECT FROM pg_stat_activity WHERE ${pid}::int=ANY(pg_blocking_pids(pid))) AS waiting`;
      if(waiting){onBlocked?.();break;}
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

test('3R.1 dispatch withholds bytes when the clock passes expiry during commit acknowledgement',async t=>{
  await h.enroll();
  const plan=await h.plan();
  await plan.create();
  const db=h.ctx.database;
  const original=db.run.bind(db);
  let advance=true;
  t.mock.method(db,'run',async (...args:Parameters<typeof db.run>)=>{
    const result=await original(...args);
    if(advance) {
      advance=false;
      const expired=Date.now()+86400000;
      t.mock.method(Date,'now',()=>expired);
    }
    return result;
  });
  assert.equal(await h.jobs.next(h.device),null);
  const status=await h.jobs.deliveryStatus(h.op,plan.id);
  assert.equal(status.delivery,'NEVER_DISPATCHED');
  assert.equal(status.receipt,null);
  assert.equal(await admin.job_attempt.count({where:{job_id:plan.id,state:'NOT_PUBLISHED'}}),1);
});


test('3R.1 configuration final consent failure rolls back revision and consumption',async()=>{
  const {id,settings}=await h.grant(true);
  await changes.expiredConsent();
  await assert.rejects(h.ctx.database.run(h.op,tx=>tx.site_configuration_revision.create({
    data:{...scope(h.op),id:randomUUID(),revision_no:1,config_sha256:hash(canon(settings)),approval_id:id}
  })));
  assert.equal(await admin.site_configuration_revision.count({where:scope(h.op)}),0);
  assert.equal((await admin.approval_grant.findUniqueOrThrow({where:{id}})).consumed_at,null);
});

const dispatchBarriers={
  scope:(tx:Prisma.TransactionClient)=>tx.$queryRaw`SELECT id FROM zop.tenant WHERE id=${h.s.tenantId}::uuid FOR UPDATE`,
  site:(tx:Prisma.TransactionClient)=>tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${h.s.siteId},5))`,
  insert:(tx:Prisma.TransactionClient)=>tx.$executeRaw`LOCK TABLE zop.job_attempt IN SHARE MODE`,
  audit:(tx:Prisma.TransactionClient)=>tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${h.s.siteId},1))`,
};
for(const [boundary,lock] of Object.entries(dispatchBarriers)) {
  test('3R.1 dispatch expiry at PostgreSQL '+boundary+' wait withholds first delivery',async t=>{
    await h.enroll();
    const plan=await h.plan();await plan.create();
    const job=await admin.management_job.findUniqueOrThrow({where:{id:plan.id}});
    const wire=await race(lock,()=>h.jobs.next(h.device),()=>{
      t.mock.method(Date,'now',()=>+job.expires_at+1);
    });
    assert.equal(wire,null);
    const status=await h.jobs.deliveryStatus(h.op,plan.id);
    assert.equal(status.delivery,'NEVER_DISPATCHED');
    assert.equal(status.receipt,null);
    assert.equal(await admin.job_attempt.count({where:{job_id:plan.id,state:'PUBLICATION_POSSIBLE'}}),0);
  });
}

test('3R.1 signer expires while stage is waiting for enrolled consent',async t=>{
  const grant=await h.grant(true);
  const end=Date.now()+60_000;
  await admin.site_authoriser_key.update({where:{id:h.s.authoriser},data:{valid_until:new Date(end)}});
  await assert.rejects(race(
    tx=>tx.$queryRaw`SELECT id FROM zop.site_authoriser_key WHERE id=${h.s.authoriser}::uuid FOR UPDATE`,
    ()=>h.readiness.stage(h.op,0,grant.settings,grant.id),
    ()=>{t.mock.method(Date,'now',()=>end+1);}
  ),/CONSENT_BINDING/);
  assert.equal(await admin.site_configuration_revision.count({where:scope(h.op)}),0);
  assert.equal((await admin.approval_grant.findUniqueOrThrow({where:{id:grant.id}})).consumed_at,null);
});

test('3R.1 overlapping slow polls have one owner and later retry preserves the bundle',{timeout:10000},async t=>{
  await h.enroll();
  const plan=await h.plan();
  await plan.create();
  const db=h.ctx.database,run=db.run.bind(db);
  const committed=Promise.withResolvers<void>(),release=Promise.withResolvers<void>();
  let first=true;
  t.mock.method(db,'run',async (...args:Parameters<typeof db.run>)=>{
    const result=await run(...args);
    if(first){first=false;committed.resolve();await release.promise;}
    return result;
  });
  const pending=h.jobs.next(h.device);
  try {
    await committed.promise;
    // The barrier keeps the first call in flight past the existing retry interval.
    await new Promise(resolve=>setTimeout(resolve,300));
    const count=process.env.SPRINT3R1_STRESS==='1'?64:8;
    const others=await Promise.all(Array.from({length:count},()=>h.jobs.next(h.device)));
    assert.deepEqual(others,Array(count).fill(null));
  } finally { release.resolve(); }
  const wire=await pending;
  assert.ok(wire);
  await new Promise(resolve=>setTimeout(resolve,300));
  assert.equal(await h.jobs.next(h.device),wire);
  assert.equal(await admin.job_attempt.count({where:{job_id:plan.id}}),2);
});

// Pause the first service transaction after its operation, with all locks held.
// Release only once PostgreSQL identifies the second backend as its waiter.
async function ordered<A,B>(t:TestContext,db:typeof h.ctx.database,first:()=>Promise<A>,second:()=>Promise<B>,transactionNumber=1) {
  const original=db.run.bind(db),ready=Promise.withResolvers<number>(),release=Promise.withResolvers<void>();
  let calls=0;
  const hook=t.mock.method(db,'run',async (p:Parameters<typeof db.run>[0],op:Parameters<typeof db.run>[1])=>{
    if(++calls!==transactionNumber) return original(p,op);
    return original(p,async tx=>{
      const value=await op(tx);
      const [{pid}]=await tx.$queryRaw<{pid:number}[]>`SELECT pg_backend_pid() AS pid`;
      ready.resolve(pid);await release.promise;
      return value;
    });
  });
  const left=first();
  const pid=await Promise.race([ready.promise,left.then(()=>{throw Error('barrier missed');})]);
  const right=Promise.allSettled([second()]);
  try {
    const end=performance.now()+4000;
    for(;;){
      const [{blocked}]=await admin.$queryRaw<{blocked:boolean}[]>`SELECT EXISTS(SELECT FROM pg_stat_activity WHERE ${pid}::int=ANY(pg_blocking_pids(pid))) AS blocked`;
      if(blocked) break;
      assert.ok(performance.now()<end,'second backend waited on first');
    }
  } finally {release.resolve();hook.mock.restore();}
  const [a,[b]]=await Promise.all([left,right]);
  return {a,b};
}

for(const projection of ['health','onboarding']) for(const first of ['projection','revocation']){
  test('3R.1 ordered '+projection+' and agent '+first+' first',async t=>{
    await h.enroll();const plan=await h.plan();
    const read=async()=>projection==='health'?(await status()).identityValid:(await h.app.get(OnboardingService).assess(h.op,plan.id)).current.agent;
    const revoke=()=>h.enrol.revoke(h.op,h.s.agent);
    if(first==='projection'){
      const result=await ordered(t,h.ctx.database,read,revoke);
      assert.equal(result.a,true);assert.equal(result.b.status,'fulfilled');
    }else{
      const result=await ordered(t,h.ctx.database,revoke,read);
      assert.deepEqual(result.b,{status:'fulfilled',value:false});
    }
    assert.equal(await read(),false);
  });
}

for(const change of ['suspend','entitlement','successor','certificate','backupSigner'] as const){
  for(const first of ['writer','dispatch']){
    test('3R.1 ordered dispatch and '+change+' '+first+' first',async t=>{
      await h.enroll();const plan=await h.plan();await plan.create();
      const next=()=>h.jobs.next(h.device);
      const provision=change==='suspend'||change==='successor';
      const raw=change==='certificate'||change==='backupSigner';
      const direct=(tx:Prisma.TransactionClient)=>change==='certificate'
        ?tx.certificate_identity.updateMany({where:{installation_id:h.s.install},data:{revoked_at:new Date()}})
        :tx.site_signing_key.updateMany({where:{kid:h.s.keys.backup},data:{revoked_at:new Date()}});
      const write=async()=>{
        if(change==='suspend') await h.customer('SUSPENDED_FOR_ONBOARDING');
        else if(change==='entitlement') await h.entitlement(2,-1000,-5000);
        else if(change==='successor') await h.registry.register(h.provision,{id:randomUUID(),hostDigest:'b'.repeat(64),product:h.s.product,replaces:h.s.install});
        else await direct(admin);
      };
      if(first==='dispatch'){
        const result=await ordered(t,h.ctx.database,next,write,2);
        assert.ok(result.a);assert.equal(result.b.status,'fulfilled');
        assert.equal(await next(),null);
        assert.equal((await h.jobs.deliveryStatus(h.op,plan.id)).delivery,'RECONCILIATION_REQUIRED');
      }else if(raw){
        assert.equal(await race(direct,next),null);
      }else{
        const result=await ordered(t,provision?h.ctx.provision:h.ctx.database,write,next);
        assert.deepEqual(result.b,{status:'fulfilled',value:null});
      }
      assert.equal(await admin.job_receipt.count({where:{job_id:plan.id}}),0);
    });
  }
}

test('3R.1 receipt chronology binds publication, event, envelope and observation',async()=>{
  await h.enroll();const plan=await h.plan();await plan.create();
  const job=await admin.management_job.findUniqueOrThrow({where:{id:plan.id}});
  const receipt=(event:number,sent:number)=>{
    const m=h.f.unsigned('MC-04',h.s,{job_id:job.id,execution_id:job.execution_id,observed_sha256:h.digest,stage:'VERIFIED',state:'SUCCEEDED',error_code:'NONE',event_at:new Date(event).toISOString()});
    m.sent_at=new Date(sent).toISOString();return h.f.signed(m,h.s.keys.receipt);
  };
  const before=Date.now();
  await assert.rejects(h.jobs.receipt(h.device,receipt(before,before)),/UNDELIVERED/);
  await h.jobs.next(h.device);
  const now=Date.now();
  for(const [event,sent] of [[before-60000,now],[now+60000,now+60000],[now,now+60000],[now,now-100]]){
    await assert.rejects(h.jobs.receipt(h.device,receipt(event,sent)),/RECEIPT_TIME/);
  }
  assert.equal(await admin.job_receipt.count({where:{job_id:job.id}}),0);
  const valid=receipt(now,now);
  await h.customer('SUSPENDED_FOR_ONBOARDING');
  await admin.management_job.update({where:{id:job.id},data:{expires_at:new Date(0)}});
  await h.jobs.receipt(h.device,valid);
  await h.jobs.receipt(h.device,valid);
  assert.equal(await admin.job_receipt.count({where:{job_id:job.id}}),1);
});

for(const cut of ['before-reservation','after-reservation','after-publication'] as const){
  test('3R.1 central poll termination '+cut,{timeout:15000},async()=>{
    await h.enroll();const plan=await h.plan();await plan.create();
    const original=await admin.management_job.findUniqueOrThrow({where:{id:plan.id}});
    await killAtCentralBoundary({cut,token:h.s.device.token,identity:h.s.device.identity,
      keys:[...h.f.trust].map(([kid,{publicKey,...key}])=>[kid,{...key,pem:String(publicKey.export({type:'spki',format:'pem'}))}])});
    const attempts=await admin.job_attempt.findMany({where:{job_id:plan.id}});
    assert.deepEqual(attempts.map(a=>a.state),cut==='before-reservation'?[]:cut==='after-reservation'?['PUBLICATION_PENDING']:['PUBLICATION_POSSIBLE']);
    const end=performance.now()+4000;
    let wire:string|null=null;
    while(!wire && performance.now()<end) wire=await h.jobs.next(h.device);
    assert.equal(wire,original.bundle_wire);
    assert.equal((await admin.management_job.findUniqueOrThrow({where:{id:plan.id}})).execution_id,original.execution_id);
    assert.equal(await admin.job_receipt.count({where:{job_id:plan.id}}),0);
  });
}

test('3R.1 withdrawal restored between polls retains authority only when no poll observed loss',async()=>{
  await h.enroll();const plan=await h.plan();await plan.create();
  const wire=await h.jobs.next(h.device);assert.ok(wire);
  await h.customer('SUSPENDED_FOR_ONBOARDING');
  await h.customer('ACTIVE');
  const end=performance.now()+4000;
  let retried:string|null=null;
  while(!retried && performance.now()<end) retried=await h.jobs.next(h.device);
  assert.equal(retried,wire);
  await h.customer('SUSPENDED_FOR_ONBOARDING');
  assert.equal(await h.jobs.next(h.device),null);
  await h.customer('ACTIVE');assert.equal(await h.jobs.next(h.device),null);
  assert.equal((await h.jobs.deliveryStatus(h.op,plan.id)).delivery,'RECONCILIATION_REQUIRED');
});

test('3R.1 staging rolls back when enrolled consent expires while waiting for audit',async()=>{
  const grant=await h.grant(true);
  const expires=Date.now()+1800;
  await admin.site_authoriser_key.update({where:{id:h.s.authoriser},data:{valid_until:new Date(expires)}});
  let outcome:Promise<PromiseSettledResult<unknown>[]>|undefined;
  await admin.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${h.s.siteId},1))`;
    const [{pid}]=await tx.$queryRaw<{pid:number}[]>`SELECT pg_backend_pid() AS pid`;
    outcome=Promise.allSettled([h.readiness.stage(h.op,0,grant.settings,grant.id)]);
    const end=performance.now()+4000;
    for(;;){
      const [{blocked}]=await tx.$queryRaw<{blocked:boolean}[]>`SELECT EXISTS(SELECT FROM pg_stat_activity WHERE ${pid}::int=ANY(pg_blocking_pids(pid))) AS blocked`;
      if(blocked) break;
      assert.ok(performance.now()<end,'stage reached the audit lock');
    }
    await tx.$executeRaw`SELECT pg_sleep_until(${new Date(expires+20)}::timestamptz)`;
  });
  assert.equal((await outcome!)[0].status,'rejected');
  assert.equal(await admin.site_configuration_revision.count({where:scope(h.op)}),0);
  assert.equal((await admin.approval_grant.findUniqueOrThrow({where:{id:grant.id}})).consumed_at,null);
});

test('3R.1 receipt settling a job between retry reservation and publication suppresses retry',async t=>{
  await h.enroll();const plan=await h.plan();await plan.create();
  assert.ok(await h.jobs.next(h.device));await new Promise(resolve=>setTimeout(resolve,300));
  const job=await admin.management_job.findUniqueOrThrow({where:{id:plan.id}});
  const wire=h.f.signed(h.f.unsigned('MC-04',h.s,{job_id:job.id,execution_id:job.execution_id,observed_sha256:h.digest,stage:'VERIFIED',state:'SUCCEEDED',error_code:'NONE',event_at:new Date().toISOString()}),h.s.keys.receipt);
  const db=h.ctx.database,run=db.run.bind(db);let pending=true;
  t.mock.method(db,'run',async (...args:Parameters<typeof db.run>)=>{
    const result=await run(...args);
    if(pending){pending=false;await h.jobs.receipt(h.device,wire);}
    return result;
  });
  assert.equal(await h.jobs.next(h.device),null);
  assert.equal((await h.jobs.deliveryStatus(h.op,plan.id)).receipt,wire);
});

for(const change of ['grant','consent']) for(const first of ['stage','withdrawal']){
  test('3R.1 configuration '+change+' withdrawal with '+first+' first',async t=>{
    const {id,settings}=await h.grant(true);
    const stage=()=>h.readiness.stage(h.op,0,settings,id);
    const direct=(tx:Prisma.TransactionClient)=>change==='grant'
      ?tx.approval_grant.updateMany({where:{id},data:{revoked_at:new Date()}})
      :tx.site_authoriser_key.updateMany({where:{id:h.s.authoriser},data:{revoked_at:new Date()}});
    if(first==='withdrawal'){
      await assert.rejects(race(direct,stage),/CONSENT_BINDING|GRANT_UNAVAILABLE/);
    }else{
      const result=await ordered(t,h.ctx.database,stage,()=>direct(admin));
      assert.equal(result.a.status,'STAGED');assert.equal(result.b.status,'fulfilled');
    }
    assert.equal(await admin.site_configuration_revision.count({where:scope(h.op)}),first==='stage'?1:0);
    assert.equal(!!(await admin.approval_grant.findUniqueOrThrow({where:{id}})).consumed_at,first==='stage');
  });
}

test('3R.1 late configuration confirmation reports indeterminate committed staging',async t=>{
  const {id,settings}=await h.grant(true);
  const db=h.ctx.database,run=db.run.bind(db);
  t.mock.method(db,'run',async (...args:Parameters<typeof db.run>)=>{
    const result=await run(...args);
    const late=Date.now()+86400000;t.mock.method(Date,'now',()=>late);
    return result;
  });
  const result=await h.readiness.stage(h.op,0,settings,id);
  assert.equal(result.status,'STAGED_TIME_UNCONFIRMED');
  assert.equal(result.apply,'JOINT_LOCAL01_APPROVAL_REQUIRED');
  assert.equal(await admin.site_configuration_revision.count({where:scope(h.op)}),1);
  assert.ok((await admin.approval_grant.findUniqueOrThrow({where:{id}})).consumed_at);
});

test('3R.1 late retry publication withholds bytes and preserves the first possible delivery',async t=>{
  await h.enroll();const plan=await h.plan();await plan.create();
  assert.ok(await h.jobs.next(h.device));await new Promise(resolve=>setTimeout(resolve,300));
  const db=h.ctx.database,run=db.run.bind(db);let calls=0;
  t.mock.method(db,'run',async (...args:Parameters<typeof db.run>)=>{
    const result=await run(...args);
    if(++calls===2){
      const late=Date.now()+86400000;t.mock.method(Date,'now',()=>late);
    }
    return result;
  });
  assert.equal(await h.jobs.next(h.device),null);
  const view=await h.jobs.deliveryStatus(h.op,plan.id);
  assert.equal(view.attempts,1);assert.equal(view.delivery,'RECONCILIATION_REQUIRED');assert.equal(view.receipt,null);
});

test('3R.1 exhausted reservation budget with a prior possible delivery requires reconciliation',async()=>{
  await h.enroll();const plan=await h.plan();await plan.create();assert.ok(await h.jobs.next(h.device));
  await admin.job_attempt.create({data:{...scope(h.op),id:randomUUID(),job_id:plan.id,attempt_no:20,state:'NOT_PUBLISHED',started_at:new Date()}});
  assert.equal(await h.jobs.next(h.device),null);
  const view=await h.jobs.deliveryStatus(h.op,plan.id);
  assert.equal(view.delivery,'RECONCILIATION_REQUIRED');assert.equal(view.attempts,1);
});

test('3R.1 mutable signing trust withdrawn after publication commit withholds the bundle',async t=>{
  await h.enroll();const plan=await h.plan();await plan.create();
  const db=h.ctx.database,run=db.run.bind(db);let calls=0;
  t.mock.method(db,'run',async (...args:Parameters<typeof db.run>)=>{
    const result=await run(...args);
    if(++calls===2) h.f.trust.get(h.f.global.entitlement)!.revoked=true;
    return result;
  });
  assert.equal(await h.jobs.next(h.device),null);
  const view=await h.jobs.deliveryStatus(h.op,plan.id);
  assert.equal(view.delivery,'NEVER_DISPATCHED');assert.equal(view.receipt,null);
});

for(const cut of ['after-stage','after-confirmation'] as const){
  test('3R.2 recovery after process termination '+cut,async()=>{
    const {id,settings}=await h.grant(true);
    await killAtCentralBoundary({cut,token:h.s.maker.token,identity:h.s.maker.identity,approval:id,settings,
      keys:[...h.f.trust].map(([kid,{publicKey,...key}])=>[kid,{...key,pem:String(publicKey.export({type:'spki',format:'pem'}))}])});
    const status=await h.readiness.proposalStatus(h.op,id);
    assert.equal(status.status,cut==='after-stage'?'STAGED_TIME_UNCONFIRMED':'STAGED_CONFIRMED');
    assert.equal(status.latestPersisted,'1');assert.equal(status.effectiveRevision,null);
    assert.equal(status.latestConfirmed,cut==='after-stage'?null:'1');
    await assert.rejects(h.readiness.stage(h.op,1,settings,id),/GRANT_UNAVAILABLE/);
    const fresh=await h.grant(true);
    assert.equal((await h.readiness.stage(h.op,1,settings,fresh.id)).status,'STAGED');
    assert.equal((await h.readiness.proposalStatus(h.op,id)).status,status.status);
    const newer=await h.readiness.proposalStatus(h.op,fresh.id);
    assert.equal(newer.latestConfirmed,'2');assert.equal(newer.effectiveRevision,null);
  });
}
test('3R.2 mutable consent trust withdrawn after persistence quarantines latest revision',async t=>{
  const first=await h.grant(true);
  await h.readiness.stage(h.op,0,first.settings,first.id);
  const second=await h.grant(true);
  const db=h.ctx.database,run=db.run.bind(db);
  const hook=t.mock.method(db,'run',async (...args:Parameters<typeof db.run>)=>{
    const result=await run(...args);
    h.f.trust.delete(h.s.consent);
    return result;
  });
  assert.equal((await h.readiness.stage(h.op,1,second.settings,second.id)).status,'STAGED_TIME_UNCONFIRMED');
  hook.mock.restore();
  const state=await h.readiness.proposalStatus(h.op,second.id);
  assert.equal(state.latestPersisted,'2');assert.equal(state.latestConfirmed,'1');assert.equal(state.effectiveRevision,null);
});
test('3R.2 concurrent staging of identical grant consumes once and binds immutable confirmation',async()=>{
  const {id,settings}=await h.grant(true);
  const results=await Promise.allSettled([h.readiness.stage(h.op,0,settings,id),h.readiness.stage(h.op,0,settings,id)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const [e]=await h.ctx.database.run(h.op,tx=>tx.$queryRaw<{approval_id:string;proof_sha256:string;signer_id:string;config_sha256:string}[]>`SELECT * FROM zop.proposal_confirmation`);
  assert.equal(e.approval_id,id);assert.equal(e.signer_id,h.s.authoriser);assert.equal(e.config_sha256,hash(canon(settings)));
  assert.equal(e.proof_sha256,(await admin.approval_grant.findUniqueOrThrow({where:{id}})).ops_grant_sha256);
  for(const scope of [{tenantId:randomUUID(),siteId:h.op.siteId},{tenantId:h.op.tenantId,siteId:randomUUID()}]){
    assert.deepEqual(await h.ctx.database.run(scope,tx=>tx.$queryRaw`SELECT * FROM zop.proposal_confirmation`),[]);
    assert.deepEqual(await h.ctx.database.run(scope,tx=>tx.$queryRaw`SELECT * FROM zop.site_configuration_revision`),[]);
  }
});
test('3R.2 direct insertion quarantined and table or function promotion denied to runtime',async()=>{
  const {id,settings}=await h.grant(true),revision=randomUUID();
  await h.ctx.database.run(h.op,tx=>tx.site_configuration_revision.create({data:{...scope(h.op),id:revision,revision_no:1,
    approval_id:id,settings_wire:canon(settings),config_sha256:hash(canon(settings))}}));
  await assert.rejects(h.ctx.database.run(h.op,tx=>tx.$executeRaw`INSERT INTO zop.proposal_confirmation DEFAULT VALUES`),/permission denied/);
  await assert.rejects(h.ctx.database.run(h.op,tx=>tx.$queryRaw`SELECT zop.confirm_proposal(${revision}::uuid,${id}::uuid,'x','x',now())`),/permission denied/);
  await assert.rejects(h.ctx.database.run(h.op,tx=>tx.$executeRaw`UPDATE zop.site_configuration_revision SET settings_wire='{}'`),/permission denied/);
  assert.equal((await h.readiness.proposalStatus(h.op,id)).status,'STAGED_TIME_UNCONFIRMED');
});

for(const committed of [false,true]) test('3R.2 lost confirmation acknowledgement with commit '+committed,async t=>{
  const {id,settings}=await h.grant(true);
  const db=h.ctx.provision,run=db.run.bind(db);
  t.mock.method(db,'run',async (...args:Parameters<typeof db.run>)=>{
    if(committed) await run(...args);
    throw Error('SIMULATED_CONNECTION_LOSS');
  });
  const response=await h.readiness.stage(h.op,0,settings,id);
  assert.equal(response.status,'STAGED_CONFIRMATION_UNKNOWN');
  const status=await h.readiness.proposalStatus(h.op,id);
  assert.equal(status.status,committed?'STAGED_CONFIRMED':'STAGED_TIME_UNCONFIRMED');
  await assert.rejects(h.readiness.stage(h.op,1,settings,id),/GRANT_UNAVAILABLE/);
  assert.equal(status.effectiveRevision,null);
});

test('3R.2 deferred consent expires between successful insert and transaction completion',async()=>{
  const {id,settings}=await h.grant(true);
  const [clock]=await admin.$queryRaw<{expiry:Date}[]>`SELECT clock_timestamp()+interval '2 seconds' AS expiry`;
  await admin.site_authoriser_key.update({where:{id:h.s.authoriser},data:{valid_until:clock.expiry}});
  await assert.rejects(h.ctx.database.run(h.op,async tx=>{
    await tx.site_configuration_revision.create({data:{...scope(h.op),id:randomUUID(),revision_no:1,
      approval_id:id,settings_wire:canon(settings),config_sha256:hash(canon(settings))}});
    assert.ok((await tx.approval_grant.findUniqueOrThrow({where:{id}})).consumed_at);
    await tx.$executeRaw`SELECT pg_sleep_until(${clock.expiry}::timestamptz)`;
    await tx.$executeRaw`SET CONSTRAINTS ALL IMMEDIATE`;
  }),/CONFIG_CONSENT_UNAVAILABLE/);
  assert.equal((await h.readiness.proposalStatus(h.op,id)).status,'ABSENT');
  assert.equal((await admin.approval_grant.findUniqueOrThrow({where:{id}})).consumed_at,null);
});

async function progressFixture(){
  await h.enroll();
  const plan=await h.plan();await plan.create();
  const job=await admin.management_job.findUniqueOrThrow({where:{id:plan.id}});
  const submit=(time:number,sequence_number=1)=>{
    const message=h.f.unsigned('AUX-01',h.s,{execution_id:job.execution_id,job_id:job.id,sequence_number,
      stage_code:'VERIFY_ARTIFACT',progress_state:'RECEIVED',event_at:new Date(time).toISOString()});
    message.sent_at=new Date(Math.max(time,Date.now())).toISOString();
    return h.jobs.progress(h.device,h.f.signed(message,h.s.keys.progress));
  };
  return {job,submit};
}

test('3R.3 AUX-01 one-second publication boundary remains anchored across retry',async()=>{
  const {job,submit}=await progressFixture();
  assert.ok(await h.jobs.next(h.device));
  const attempt=await admin.job_attempt.findFirstOrThrow({where:{job_id:job.id}});
  const stamp=await admin.operational_audit_event.findFirstOrThrow({where:{correlation_id:job.id,resource_id:attempt.id,event_code:'DISPATCH_PUBLICATION'}});
  const published=+stamp.created_at;
  // An earlier reservation makes both sides of the one-second boundary distinguishable on every host.
  await admin.job_attempt.update({where:{id:attempt.id},data:{started_at:new Date(published-3000)}});
  await assert.rejects(submit(published-1001),/PROGRESS_TIME/);
  assert.equal(await admin.job_progress_event.count({where:{job_id:job.id}}),0);
  assert.equal((await h.jobs.deliveryStatus(h.op,job.id)).receipt,null);
  assert.equal((await admin.management_job.findUniqueOrThrow({where:{id:job.id}})).state,'ACCEPTED');
  await admin.$executeRaw`SELECT pg_sleep_until(${new Date(published+300)}::timestamptz)`;
  assert.ok(await h.jobs.next(h.device));
  await submit(published-1000);await submit(published+1,2);
  assert.equal(await admin.job_progress_event.count({where:{job_id:job.id}}),2);
});

for(const state of ['PUBLICATION_PENDING','NOT_PUBLISHED','PUBLICATION_POSSIBLE','DELIVERED']){
  test('3R.3 AUX-01 first attempt evidence '+state,async()=>{
    const {job,submit}=await progressFixture();
    const start=Date.now()-5000;
    await admin.job_attempt.create({data:{...scope(h.op),id:randomUUID(),job_id:job.id,attempt_no:1,state,started_at:new Date(start)}});
    if(state==='DELIVERED') await submit(start-1000);
    else await assert.rejects(submit(start),state==='PUBLICATION_POSSIBLE'?/PUBLICATION_EVIDENCE/:/UNDELIVERED/);
    assert.equal(await admin.job_progress_event.count({where:{job_id:job.id}}),state==='DELIVERED'?1:0);
    assert.equal(await admin.job_receipt.count({where:{job_id:job.id}}),0);
  });
}
