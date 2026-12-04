import {authorityWindow,currentGrant,requireLifecycle} from './authority.ts';
import {randomBytes,randomUUID} from 'node:crypto';
import {verifyMessage} from '../../../packages/signing-ts/index.ts';
import {SyntheticContext, audit, canon, exact, hash, requireThat, scope, uuid, type Identity} from './context.ts';

export interface Assessment {cpu:string; ramMB:number; diskGB:number; os:string; clockTrusted:boolean; online:boolean; profile:string; backupReady:boolean}
export class ReadinessService {
  readonly ctx:SyntheticContext;
  constructor(ctx:SyntheticContext) {this.ctx=ctx;}
  plan(p:Identity,installationId:string,artifact:string,backupDigest:string,categories:string[],a:Assessment) {
    this.ctx.authorise(p,['operator']);uuid(installationId);
    exact(a,['cpu','ramMB','diskGB','os','clockTrusted','online','profile','backupReady']);
    requireThat([a.cpu,a.os,a.profile].every(x=>typeof x==='string' && /^[A-Za-z0-9_-]{1,40}$/.test(x)) && [a.ramMB,a.diskGB].every(x=>Number.isSafeInteger(x)&&x>=0) && [a.clockTrusted,a.online,a.backupReady].every(x=>typeof x==='boolean'),'ASSESSMENT');
    requireThat(/^[a-f0-9]{64}$/.test(backupDigest) && categories.length>0 && categories.length<=5 && new Set(categories).size===categories.length && categories.every(c=>['APP_CONFIG','MANAGEMENT_AGENT','CLINICAL_DB','DICOM_ARCHIVE','FINANCIAL_DB'].includes(c)),'BACKUP_POLICY');
    return this.ctx.database.run(p,async tx=>{
      const install=await tx.installation.findUniqueOrThrow({where:{id:installationId}});
      const stored=await tx.deployment_artifact.findUniqueOrThrow({where:{artifact_sha256:artifact}});
      const m=verifyMessage(stored.signed_wire??'',{contract:'MC-05'},this.ctx.config.trust);
      requireThat(m.contract_id==='MC-05' && install.product_key===m.body.product_id,'PRODUCT_MISMATCH');
      const b=m.body;
      const checks={cpu:a.cpu===b.cpu_arch,ram:a.ramMB>=b.min_memory_mb,disk:a.diskGB>=b.minimum_disk_gb,os:a.os===b.host_os,clock:a.clockTrusted,profile:a.profile===b.topology,backup:!b.backup_evidence_required||a.backupReady};
      const blockers=Object.entries(checks).filter(([,ok])=>!ok).map(([name])=>name);
      const warnings=a.online?[]:['DISCONNECTED'];
      const row=await tx.deployment_plan.create({data:{...scope(p),id:randomUUID(),installation_id:install.id,artifact_sha256:artifact,backup_digest:backupDigest,categories,assessment:canon({inputs:a,blockers,warnings}),ready:blockers.length===0}});
      await audit(tx,p,'READINESS_ASSESSED',row.id,install.id);
      return {id:row.id,ready:row.ready,blockers,warnings};
    });
  }
  async stage(p:Identity,expected:number,settings:{pollSeconds:number;profile:string;secretRef:string},approvalId:string) {
    this.ctx.authorise(p,['operator']);uuid(approvalId);
    exact(settings,['pollSeconds','profile','secretRef']);
    requireThat(Number.isSafeInteger(expected)&&expected>=0 && Number.isInteger(settings.pollSeconds)&&settings.pollSeconds>=15&&settings.pollSeconds<=3600 && ['LAN','INTERMITTENT'].includes(settings.profile) && /^synthetic-ref:[a-z][a-z0-9-]{0,40}$/.test(settings.secretRef),'CONFIG_SCHEMA');
    const secret=randomBytes(32).toString('hex');
    const staged=await this.ctx.database.run(p,async tx=>{
      const raw=canon(settings),digest=hash(raw);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${p.siteId},5))`;
      await requireLifecycle(tx,p);
      const grant=await currentGrant(this.ctx,tx,p,approvalId,digest,'APPLY_SITE_CONFIG','site-config',false);
      const prior=await tx.site_configuration_revision.findFirst({orderBy:{revision_no:'desc'}});
      requireThat((prior?.revision_no??0n)===BigInt(expected),'REVISION_CONFLICT');
      const prev=prior?.settings_wire?JSON.parse(prior.settings_wire):{};
      requireThat(grant.validUntil>Date.now(),'AUTHORITY_EXPIRED');
      const row=await tx.site_configuration_revision.create({data:{...scope(p),id:randomUUID(),revision_no:expected+1,config_sha256:digest,settings_wire:raw,approval_id:approvalId,confirmation_commitment:hash(secret)}});
      await audit(tx,p,'CONFIG_STAGED',row.id,approvalId);
      const window=await authorityWindow(tx,grant.validUntil);
      requireThat(window.open(),'AUTHORITY_EXPIRED');
      return {window,proposalId:row.id,proof:canon(grant.proof),revision:expected+1,digest,changed:Object.keys(settings).filter(k=>prev[k]!==settings[k as keyof typeof settings]),apply:'JOINT_LOCAL01_APPROVAL_REQUIRED'};
    });
    const {window,proof,...revision}=staged;
    const uncertain={...revision,status:'STAGED_TIME_UNCONFIRMED'};
    if(!window.open()) return uncertain;
    const confirmed=await this.ctx.provision.run(p,async tx=>{
      // Only the original invocation owns the commitment preimage. Recheck the
      // dual signature after awaiting a connection and before recording evidence.
      try { verifyMessage(proof,{contract:'MC-09',scope:scope(p)},this.ctx.config.trust); }
      catch { return false; }
      if(!window.open()) return false;
      const [result]=await tx.$queryRaw<{ok:boolean}[]>`SELECT zop.confirm_proposal(
        ${revision.proposalId}::uuid,${approvalId}::uuid,${hash(proof)},${secret},${new Date(window.deadline)}::timestamptz) AS ok`;
      return result.ok;
    }).catch(()=>null);
    // The first transaction already committed. A lost acknowledgement of the
    // second transaction cannot distinguish committed evidence from absence.
    if(confirmed===null) return {...revision,status:'STAGED_CONFIRMATION_UNKNOWN'};
    return confirmed?{...revision,status:'STAGED'}:uncertain;
  }
  proposalStatus(p:Identity,approvalId:string) {
    this.ctx.authorise(p,['operator']);uuid(approvalId);
    return this.ctx.database.run(p,async tx=>{
      const [row]=await tx.$queryRaw<{revision:bigint|null;confirmed:boolean;latest:bigint|null;latest_confirmed:bigint|null}[]>`
        SELECT (SELECT revision_no FROM zop.site_configuration_revision WHERE approval_id=${approvalId}::uuid) AS revision,
          EXISTS(SELECT FROM zop.proposal_confirmation WHERE approval_id=${approvalId}::uuid) AS confirmed,
          max(r.revision_no) AS latest,max(r.revision_no) FILTER (WHERE c.revision_id IS NOT NULL) AS latest_confirmed
        FROM zop.site_configuration_revision r LEFT JOIN zop.proposal_confirmation c ON c.revision_id=r.id`;
      return {status:row.revision===null?'ABSENT':row.confirmed?'STAGED_CONFIRMED':'STAGED_TIME_UNCONFIRMED',
        revision:row.revision?.toString()??null,latestPersisted:row.latest?.toString()??null,
        latestConfirmed:row.latest_confirmed?.toString()??null,effectiveRevision:null,apply:'JOINT_LOCAL01_APPROVAL_REQUIRED'};
    });
  }
}
