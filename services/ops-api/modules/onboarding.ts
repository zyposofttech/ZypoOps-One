import {authorityReason,currentArtifact,currentEntitlement,lifecycle} from './authority.ts';
import {componentHealth,currentBackup} from './evidence.ts';
import {SyntheticContext,canon,hash,scope,uuid,requireThat,type Identity} from './context.ts';

export class OnboardingService {
  readonly ctx:SyntheticContext;
  constructor(ctx:SyntheticContext) {this.ctx=ctx;}
  assess(p:Identity,planId:string) {
    this.ctx.authorise(p,['operator']);uuid(planId);
    return this.ctx.database.run(p,async tx=>{
      const plan=await tx.deployment_plan.findUniqueOrThrow({where:{id:planId}});
      const install=await tx.installation.findUniqueOrThrow({where:{id:plan.installation_id}});
      const job=await tx.management_job.findUnique({where:{id:planId}});
      const receipt=await tx.job_receipt.findUnique({where:{job_id:planId}});
      const agent=job?await tx.site_agent.findUnique({where:{id:job.agent_id}}):await tx.site_agent.findFirst({where:{installation_id:install.id,status:'ENROLLED'}});
      const historical={approvals:await tx.job_approval_grant.count({where:{job_id:planId}})>0,verifiedOutcome:job?.state==='SUCCEEDED' && receipt?.terminal_state==='SUCCEEDED'};
      const eligible=await lifecycle(tx,p,install.id);
      const customer=await tx.tenant.findUniqueOrThrow({where:{id:p.tenantId}});
      const artifact=await authorityReason(async()=>{
        const m=await currentArtifact(this.ctx,tx,plan.artifact_sha256);
        requireThat(m.body.product_id===install.product_key,'PRODUCT_MISMATCH');
      });
      const entitlement=await authorityReason(()=>currentEntitlement(this.ctx,tx,p,install.product_key??''));
      const health=agent?await componentHealth(this.ctx,tx,p,agent.id):null;
      const backup=agent?await authorityReason(()=>currentBackup(this.ctx,tx,{...p,agent:agent.id,installation:install.id},plan)):'BACKUP_UNAVAILABLE';
      const held=await tx.management_job.count({where:{...scope(p),command_type:'DEPLOY_RELEASE',state:{notIn:['SUCCEEDED','REJECTED','CANCELLED']}}});
      const current={...eligible,customer:eligible.customer && !!customer.contract_ref && !!customer.approver_ref,agent:!!health?.identityValid,entitlement:!entitlement,artifact:!artifact,prerequisites:plan.ready,backup:!backup,health:health?.health==='HEALTHY',siteHoldClear:held===0};
      const checks={...current,...historical};
      const reasons:Record<keyof typeof checks,string>={
        customer:'CUSTOMER_INELIGIBLE',site:'SITE_INACTIVE',installation:'INSTALLATION_INACTIVE',
        agent:'IDENTITY_UNAVAILABLE',entitlement:entitlement??'ENTITLEMENT_INVALID',artifact:artifact??'ARTIFACT_INVALID',
        prerequisites:'PREREQUISITE_FAILED',backup:backup??'BACKUP_UNAVAILABLE',health:'HEALTH_'+(health?.health??'UNKNOWN'),
        siteHoldClear:'SITE_HOLD',approvals:'HISTORICAL_APPROVAL_MISSING',verifiedOutcome:'VERIFIED_OUTCOME_MISSING'
      };
      const blockers=(Object.keys(checks) as (keyof typeof checks)[]).filter(key=>!checks[key]).map(key=>({check:key,reason:reasons[key]}));
      return {historical,current,checks,blockers,technical:blockers.length?'INCOMPLETE':'VERIFIED_SYNTHETIC',clinical:'NO_GO',production:'NO_GO'};
    });
  }
  history(p:Identity,after=0,limit=50) {
    this.ctx.authorise(p,['operator']);
    requireThat(Number.isSafeInteger(after)&&after>=0&&Number.isInteger(limit)&&limit>0&&limit<=100,'PAGE_LIMIT');
    return this.ctx.database.run(p,async tx=>{
      const events=await tx.operational_audit_event.findMany({where:{...scope(p),event_seq:{gt:after}},orderBy:{event_seq:'asc'},take:limit});
      const prior=after?await tx.operational_audit_event.findFirst({where:{...scope(p),event_seq:BigInt(after)}}):null;
      requireThat(!after||prior,'AUDIT_CURSOR');
      let previous=prior?.event_sha256??'0'.repeat(64),seq=BigInt(after);
      for(const row of events){
        const {event_sha256,previous_chain_sha256,created_at,event_seq,...entry}=row;
        requireThat(++seq===event_seq && previous===previous_chain_sha256 && hash(canon({...entry,previous_chain_sha256,created_at:created_at.toISOString(),event_seq:event_seq.toString()}))===event_sha256,'AUDIT_CHAIN');
        previous=event_sha256;
      }
      return {events,cursor:Number(seq),head:previous,externalAnchor:'UNAVAILABLE'};
    });
  }
}
