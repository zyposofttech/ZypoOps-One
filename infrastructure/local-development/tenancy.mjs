// Creates a fresh loopback-only, SCRAM-authenticated PG16 cluster. Never accepts an existing database URL.
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,readFileSync,cpSync,copyFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import path from 'node:path';
import assert from 'node:assert/strict';
const bin=name=>path.join(process.env.PGBIN||'',name);
assert.match(execFileSync(bin('postgres'),['--version'],{encoding:'utf8'}),/PostgreSQL\) 16\./);
mkdirSync('.work',{recursive:true});
const dir=path.resolve(mkdtempSync('.work/pg16-')),data=path.join(dir,'data');
const passwords=Array.from({length:4},()=>randomBytes(32).toString('hex'));
const bind=createServer();await new Promise(resolve=>bind.listen(0,'127.0.0.1',resolve));
const port=bind.address().port;await new Promise(resolve=>bind.close(resolve));
const pgpass=path.join(dir,'init-password');
writeFileSync(pgpass,passwords[0],{mode:0o600});
const dbUrl=(user,password,database='postgres')=>'postgresql://'+user+':'+password+'@127.0.0.1:'+port+'/'+database+'?schema=zop&connection_limit=4';
const sql=(user,password,input,database='postgres')=>execFileSync(bin('psql'),['-X','-q','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p',String(port),'-U',user,'-d',database],{input,env:{...process.env,PGPASSWORD:password}});
const prisma=(args,env,schema='packages/database/schema.prisma')=>execFileSync(process.execPath,['node_modules/prisma/build/index.js',...args,'--schema',schema],{env,stdio:'inherit'});
let started=false;
try{
 execFileSync(bin('initdb'),['-D',data,'-U','test_admin','--auth=scram-sha-256','--encoding=UTF8','--locale=C','--pwfile='+pgpass],{stdio:'inherit'});
 rmSync(pgpass);
 execFileSync(bin('pg_ctl'),['-D',data,'-l',path.join(dir,'server.log'),'-o','-h 127.0.0.1 -p '+port+(process.platform==='win32'?'':" -k ''"),'-w','start'],{stdio:'inherit'});started=true;
 sql('test_admin',passwords[0],"CREATE ROLE zop_migrate LOGIN NOSUPERUSER NOCREATEROLE NOBYPASSRLS PASSWORD '"+passwords[1]+"'; CREATE ROLE zop_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD '"+passwords[2]+"'; CREATE ROLE zop_synthetic_provision LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD '"+passwords[3]+"'; GRANT CREATE ON DATABASE postgres TO zop_migrate; CREATE SCHEMA zop AUTHORIZATION zop_migrate;");
 const env={...process.env,DATABASE_URL:dbUrl('zop_migrate',passwords[1])};
 prisma(['migrate','deploy'],env);prisma(['migrate','deploy'],env);
 // Upgrade a second database from the exact three-migration archive with real legacy data.
 sql('test_admin',passwords[0],'CREATE DATABASE legacy OWNER zop_migrate');
 const archived=path.join(dir,'legacy-schema');
 mkdirSync(path.join(archived,'migrations'),{recursive:true});
 copyFileSync('packages/database/schema.prisma',path.join(archived,'schema.prisma'));
 for(const name of ['001_o0','002_runtime','003_central','migration_lock.toml'])
   cpSync(path.join('packages/database/migrations',name),path.join(archived,'migrations',name),{recursive:true});
 const upgrade={...env,DATABASE_URL:dbUrl('zop_migrate',passwords[1],'legacy')};
 prisma(['migrate','deploy'],upgrade,path.join(archived,'schema.prisma'));
 const tenant='10000000-0000-4000-8000-000000000001',site='20000000-0000-4000-8000-000000000002';
 sql('test_admin',passwords[0],`INSERT INTO zop.tenant(id,legal_name,status) VALUES ('${tenant}','Legacy','ACTIVE');
 INSERT INTO zop.site(id,tenant_id,site_code,status) VALUES ('${site}','${tenant}','legacy','ACTIVE');
 INSERT INTO zop.site_configuration_revision(id,tenant_id,site_id,config_sha256,revision_no) VALUES(gen_random_uuid(),'${tenant}','${site}',repeat('a',64),1);
 INSERT INTO zop.installation(id,tenant_id,site_id,installation_epoch,status,host_binding_sha256,product_key) VALUES
 ('30000000-0000-4000-8000-000000000003','${tenant}','${site}',1,'REGISTERED',repeat('b',64),'legacy');
 INSERT INTO zop.installation SELECT gen_random_uuid(),tenant_id,site_id,2,status,host_binding_sha256,product_key,id FROM zop.installation;`,'legacy');
 // An incompatible copy must fail atomically. Preserve both original successors.
 sql('test_admin',passwords[0],'CREATE DATABASE branched WITH TEMPLATE legacy OWNER zop_migrate');
 sql('test_admin',passwords[0],"INSERT INTO zop.installation SELECT gen_random_uuid(),tenant_id,site_id,installation_epoch,status,host_binding_sha256,product_key,replaces_id FROM zop.installation WHERE replaces_id IS NOT NULL",'branched');
 const conflict=spawnSync(bin('psql'),['-X','-q','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p',String(port),'-U','zop_migrate','-d','branched','-f','packages/database/migrations/004_central_hardening/migration.sql'],{env:{...process.env,PGPASSWORD:passwords[1]},encoding:'utf8'});
 assert.notEqual(conflict.status,0);assert.match(conflict.stdout+conflict.stderr,/installation_single_successor/);
 const survivors=sql('test_admin',passwords[0],"SELECT count(*) FROM zop.installation WHERE replaces_id IS NOT NULL",'branched');
 assert.match(survivors.toString(),/^\s*2\s*$/m);
 console.log('PASS branched legacy lineage blocked upgrade and preserved both successors');
 for(const name of ['004_central_hardening','005_configuration_consent'])
   cpSync(path.join('packages/database/migrations',name),path.join(archived,'migrations',name),{recursive:true});
 prisma(['migrate','deploy'],upgrade,path.join(archived,'schema.prisma'));
 prisma(['migrate','deploy'],upgrade);prisma(['migrate','deploy'],upgrade);
 assert.match(sql('test_admin',passwords[0],'SELECT count(*) FROM zop.proposal_confirmation','legacy').toString(),/^\s*0\s*$/m);
 console.log('PASS 005 to 006 upgrade left historical revisions unconfirmed');
 const historical=sql('test_admin',passwords[0],"SELECT count(*) FROM zop.site_configuration_revision WHERE approval_id IS NULL AND revision_no=1; SELECT count(*) FROM zop.installation WHERE replaces_id IS NOT NULL;",'legacy').toString();
 assert.equal((historical.match(/^\s*1\s*$/gm)||[]).length,2);
 console.log('PASS 003 to 004 upgrade preserved the historical null approval and predecessor link');

 if(process.argv.includes('--introspect')) prisma(['db','pull'],env);
 prisma(['generate'],env);
 execFileSync(process.execPath,['--test','tests/tenancy/isolation.test.ts'],{env:{...env,TEST_ADMIN_URL:dbUrl('test_admin',passwords[0]),DATABASE_URL:dbUrl('zop_runtime',passwords[2])},stdio:'inherit'});
 const tools=path.join(dir,'test-tools');mkdirSync(tools);
 const csrVerifier=path.join(tools,process.platform==='win32'?'csr.exe':'csr');
 const worker=path.join(tools,'worker');
 execFileSync('go',['build','-o',csrVerifier,'./cmd/synthetic-csr'],{stdio:'inherit'});
 execFileSync('go',['build','-o',worker,'./tests/central/worker'],{env:{...process.env,GOOS:'linux',GOARCH:process.arch==='arm64'?'arm64':'amd64',CGO_ENABLED:'0'},stdio:'inherit'});
 execFileSync(process.execPath,['--test','tests/central/*.test.ts'],{env:{...process.env,NODE_ENV:'test',SYNTHETIC_CSR:csrVerifier,SYNTHETIC_WORKER:worker,DATABASE_URL:dbUrl('zop_runtime',passwords[2]),PROVISION_URL:dbUrl('zop_synthetic_provision',passwords[3])},stdio:'inherit'});

 execFileSync(process.execPath,['--test','tests/central-hardening/*.test.ts'],{env:{...process.env,NODE_ENV:'test',SYNTHETIC_CSR:csrVerifier,TEST_ADMIN_URL:dbUrl('test_admin',passwords[0]),DATABASE_URL:dbUrl('zop_runtime',passwords[2]),PROVISION_URL:dbUrl('zop_synthetic_provision',passwords[3])},stdio:'inherit'});

 const snapshot=`SELECT r.id,c.revision_id IS NOT NULL AS confirmed FROM zop.site_configuration_revision r
   LEFT JOIN zop.proposal_confirmation c ON c.revision_id=r.id ORDER BY r.id`;
 const beforeRestart=sql('test_admin',passwords[0],snapshot).toString();
 assert.match(beforeRestart,/\| f/);assert.match(beforeRestart,/\| t/);
 execFileSync(bin('pg_ctl'),['-D',data,'-m','fast','-l',path.join(dir,'server.log'),'-w','restart'],{stdio:'inherit'});
 assert.equal(sql('test_admin',passwords[0],snapshot).toString(),beforeRestart);
 console.log('PASS PostgreSQL restart retained every confirmed and quarantined proposal');

} catch(error) {
 if(started)console.error(readFileSync(path.join(dir,'server.log'),'utf8').split(/\r?\n/).filter(line=>line.includes('ERROR:')).slice(-5).join('\n'));
 throw error;
} finally {
 if(started)execFileSync(bin('pg_ctl'),['-D',data,'-m','fast','-w','stop'],{stdio:'inherit'});
 rmSync(dir,{recursive:true,force:true});
}
