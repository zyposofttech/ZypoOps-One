import {createPublicKey, generateKeyPairSync, randomBytes} from 'node:crypto';
import {createSyntheticApplication} from '../../services/ops-api/modules/application.ts';
import {SyntheticContext, hash, type Identity} from '../../services/ops-api/modules/context.ts';
import {JobService} from '../../services/ops-api/modules/jobs.ts';
import type {TrustedKey} from '../../packages/signing-ts/index.ts';

import {ReadinessService} from '../../services/ops-api/modules/readiness.ts';
export interface StageCut extends Omit<DispatchCut,'cut'> {
  cut:'after-stage'|'after-confirmation'; approval:string; settings:{pollSeconds:number;profile:string;secretRef:string};
}
export interface ReceiptCut {
  cut:'before'|'after'; token:string;identity:Identity;kid:string;publicPem:string;wire:string;
}
export interface DispatchCut {
  cut:'before-reservation'|'after-reservation'|'after-publication';
  token:string;
  identity:Identity;
  keys:Array<[string,Omit<TrustedKey,'publicKey'> & {pem:string}]>;
}
async function pause(cut:string):Promise<never> {
  process.send?.({barrier:cut});
  // The parent terminates this dedicated process while its Prisma transaction is at the boundary.
  return new Promise(()=>{setInterval(()=>{},1000);});
}
async function execute(input:ReceiptCut|DispatchCut|StageCut) {
  if(process.env.NODE_ENV!=='test' || !process.send) throw Error('TEST_ONLY');
  const {identity}=input;
  const trust=new Map<string,TrustedKey>();
  if('keys' in input){
    for(const [kid,{pem,...key}] of input.keys) trust.set(kid,{...key,publicKey:createPublicKey(pem)});
  }else{
    trust.set(input.kid,{purpose:'agent_receipt',alg:'Ed25519',publicKey:createPublicKey(input.publicPem),tenant_id:identity.tenantId,site_id:identity.siteId});
  }
  const unused={kid:'unused',privateKey:generateKeyPairSync('ed25519').privateKey};
  const app=await createSyntheticApplication({identities:[{tokenHash:hash(input.token),identity}],trust,targets:new Map(),opsIdentity:unused,opsJob:unused,claimKey:randomBytes(32),csrVerifier:'unused',provisionUrl:process.env.PROVISION_URL!});
  const ctx=app.get(SyntheticContext);
  if('approval' in input){
    const db=input.cut==='after-stage'?ctx.database:ctx.provision;
    const run=db.run.bind(db);
    db.run=async(scope,op)=>{await run(scope,op);return pause(input.cut);};
    await app.get(ReadinessService).stage(ctx.authenticate(input.token),0,input.settings,input.approval);
    throw Error('STAGE_BARRIER_MISSED');
  }
  if('keys' in input){
    const run=ctx.database.run.bind(ctx.database);
    let count=0;
    ctx.database.run=async(scope,operation)=>{
      const current=++count;
      const result=await run(scope,async tx=>{
        const value=await operation(tx);
        if(current===1 && input.cut==='before-reservation') await pause(input.cut);
        return value;
      });
      if((current===1 && input.cut==='after-reservation')||(current===2 && input.cut==='after-publication')) await pause(input.cut);
      return result;
    };
    await app.get(JobService).next(ctx.authenticate(input.token));
    throw Error('DISPATCH_BARRIER_MISSED');
  }
  if(input.cut==='before') {
    const run=ctx.database.run.bind(ctx.database);
    ctx.database.run=(scope,operation)=>run(scope,async tx=>{
      await operation(tx);
      return pause('before');
    });
  }
  await app.get(JobService).receipt(ctx.authenticate(input.token),input.wire);
  await pause('after');
}
if(process.send && process.env.NODE_ENV==='test') process.once('message',input=>{
  execute(input as ReceiptCut|DispatchCut|StageCut).catch(()=>{process.send?.({error:'RECEIPT_CHILD_FAILED'});process.exitCode=1;process.disconnect();});
});
