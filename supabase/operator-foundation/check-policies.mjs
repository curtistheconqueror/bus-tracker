// Opt-in authorization regression: no network, remote URL or DB credentials.
// Requires PGlite 0.6.4 outside the app dependency tree. See the access doc.
// The default PGlite constructor uses an in-memory PostgreSQL database.
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const modulePath=process.env.PGLITE_MODULE;
if (!modulePath) throw new Error('Set PGLITE_MODULE to an absolute path to the PGlite 0.6.4 JS entry.');
const {PGlite}=await import(pathToFileURL(resolve(modulePath)).href);
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const migration = await fs.readFile(new URL('./0001_operator_workspace.sql',import.meta.url),'utf8');
const db = new PGlite();
const q=async(sql)=> (await db.query(sql)).rows;
const ex=async(sql)=> db.exec(sql);
const a='00000000-0000-4000-8000-000000000001', b='00000000-0000-4000-8000-000000000002', o='00000000-0000-4000-8000-000000000003', u='00000000-0000-4000-8000-000000000004', d='00000000-0000-4000-8000-000000000005';
let passed=0;
const check=async(name,fn)=>{await fn();passed++;console.log('PASS',name)};
const deny=async(sql,pattern)=>{let denied=false;try{await ex(sql)}catch(e){denied=true;if(pattern)assert.match(e.message,pattern)}assert.ok(denied,sql)};
const login=async(id,role='authenticated')=>ex("reset role; set role "+role+"; select set_config('request.jwt.claim.sub','"+id+"',false)");
try {
await ex(`
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
grant execute on function auth.uid() to anon,authenticated,service_role;
create schema storage;
create table storage.buckets(id text primary key,name text,public bool,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text unique);
alter table storage.objects enable row level security;
grant usage on schema storage to anon,authenticated,service_role;
grant select,insert,update,delete on storage.objects to anon,authenticated,service_role;
create table public.fleet_snapshots(id uuid primary key);
`);
await check('guard rejects legacy Shop Cloud database',async()=>{await deny(migration,/separate Supabase project/);await ex('rollback;');assert.equal((await q("select to_regclass('public.operator_reports') as t"))[0].t,null);await ex('drop table public.fleet_snapshots');});
await check('migration applies to isolated project',async()=>{await ex(migration);assert.equal((await q('select retention_days,visibility from operator_settings'))[0].retention_days,7);assert.equal((await q("select public from storage.buckets"))[0].public,false)});
await ex(`
insert into auth.users(id) values ('${a}'),('${b}'),('${o}'),('${u}'),('${d}');
insert into operator_members(user_id,role,enabled) values ('${a}','operator',true),('${b}','dispatcher',true),('${o}','owner',true),('${d}','operator',false);
insert into operator_reports(id,reporter_id,bus_number,source,category,symptom,created_at) values
 ('10000000-0000-4000-8000-000000000001','${a}','15512','guided','Driving','Loses power',now()-interval '1 day'),
 ('10000000-0000-4000-8000-000000000002','${b}','15513','guided','Brakes','Pulls left',now()-interval '2 days'),
 ('10000000-0000-4000-8000-000000000003','${a}','15514','guided','Driving','Jerks',now()-interval '7 days 1 second'),
 ('10000000-0000-4000-8000-000000000004','${b}','15515','guided','Driving','Jerks',now()-interval '8 days');
`);
await check('exact 168-hour age expires, including with a non-UTC session timezone',async()=>{
  await login(a);
  await ex("set time zone 'America/Chicago'");
  // Use the same statement's clock on both sides so scheduling latency cannot
  // accidentally turn an exact-boundary assertion into an older-age assertion.
  const [row]=await q(`select
    operator_private.visible_report('${a}',statement_timestamp()-interval '168 hours'+interval '1 millisecond') as just_inside,
    operator_private.visible_report('${a}',statement_timestamp()-interval '168 hours') as at_cutoff,
    operator_private.visible_report('${a}',statement_timestamp()-interval '168 hours'-interval '1 millisecond') as just_outside,
    operator_private.visible_report('${a}',statement_timestamp()+interval '1 millisecond') as future`);
  assert.deepEqual(row,{just_inside:true,at_cutoff:false,just_outside:false,future:false});
  await ex("set time zone 'UTC'");
});
await check('anon cannot read or submit',async()=>{await login('', 'anon');await deny('select * from operator_reports',/permission denied/);await deny("insert into operator_reports(bus_number,source,category,symptom) values('2502','guided','a','b')",/permission denied/)});
await check('unassigned and disabled users fail closed',async()=>{for(const id of [u,d]) {await login(id);assert.equal((await q('select * from operator_members')).length,0);assert.equal((await q('select * from operator_reports')).length,0);await deny("insert into operator_reports(bus_number,source,category,symptom) values('2502','guided','a','b')",/row-level security/);}});
await check('own recent only and non-owner settings cannot update',async()=>{await login(a);assert.deepEqual(await q('select bus_number from operator_reports'),[{bus_number:'15512'}]);assert.deepEqual(await q('select user_id from operator_members'),[{user_id:a}]);await ex("update operator_settings set visibility='all'");assert.equal((await q('select visibility from operator_settings'))[0].visibility,'own');await deny("update operator_members set role='owner'",/permission denied/);await deny("insert into operator_members(user_id,role) values('"+u+"','owner')",/permission denied/);});
await check('forged author/time/status, delete, update and invalid card data rejected',async()=>{await login(a);await deny("insert into operator_reports(reporter_id,bus_number,source,category,symptom) values('"+b+"','2502','guided','a','b')",/permission denied/);await deny("insert into operator_reports(created_at,bus_number,source,category,symptom) values(now(),'2502','guided','a','b')",/permission denied/);await deny("insert into operator_reports(status,bus_number,source,category,symptom) values('resolved','2502','guided','a','b')",/permission denied/);await deny("update operator_reports set status='resolved'",/permission denied/);await deny('delete from operator_reports',/permission denied/);await deny("insert into operator_reports(bus_number,source,category,symptom) values('2502','card','a','b')",/check constraint/);});
const r='10000000-0000-4000-8000-000000000005', photo='20000000-0000-4000-8000-000000000001', otherphoto='20000000-0000-4000-8000-000000000002';
await check('submit stamps identity time status and can declare own photo',async()=>{await login(a);let rows=await q("insert into operator_reports(id,bus_number,source,category,symptom,card_type) values('"+r+"','15520','card','Card','Pending review','pretrip') returning reporter_id,status,created_at");assert.equal(rows[0].reporter_id,a);assert.equal(rows[0].status,'reported');assert.ok(rows[0].created_at);await ex("insert into operator_attachments(id,report_id,kind,content_type,size_bytes) values('"+photo+"','"+r+"','defect_card','image/jpeg',123)");await deny("insert into operator_attachments(report_id,kind,content_type,size_bytes) values('10000000-0000-4000-8000-000000000002','damage_photo','image/jpeg',123)",/row-level security/);await deny("insert into operator_attachments(report_id,kind,content_type,size_bytes) values('10000000-0000-4000-8000-000000000003','damage_photo','image/jpeg',123)",/row-level security/);});
const key=a+'/'+r+'/'+photo;
await check('attachments have four bounded slots and cannot forge verification',async()=>{await login(a);await deny("insert into operator_attachments(report_id,slot,kind,content_type,size_bytes) values('"+r+"',1,'damage_photo','image/png',10)",/unique constraint/);await deny("insert into operator_attachments(report_id,slot,kind,content_type,size_bytes) values('"+r+"',5,'damage_photo','image/png',10)",/check constraint/);await deny("update operator_attachments set verified_at=now()",/permission denied/);});
await check('storage upload/read requires exact declared key; overwrite/delete denied',async()=>{await login(a);await deny("insert into storage.objects(bucket_id,name) values('operator-report-images','arbitrary')",/row-level security/);await ex("insert into storage.objects(bucket_id,name) values('operator-report-images','"+key+"')");assert.deepEqual(await q("select name from storage.objects"),[{name:key}]);assert.equal((await q("update storage.objects set name='changed' returning name")).length,0);assert.equal((await q("delete from storage.objects returning name")).length,0);});
await check('dispatcher sees own only and cannot access others photo',async()=>{await login(b);assert.deepEqual(await q('select bus_number from operator_reports'),[{bus_number:'15513'}]);assert.equal((await q('select * from operator_attachments')).length,0);assert.equal((await q('select * from storage.objects')).length,0);await deny("insert into operator_attachments(id,report_id,kind,content_type,size_bytes) values('"+otherphoto+"','"+r+"','defect_card','image/jpeg',123)",/row-level security/);});
await check('owner allowlist settings and atomic audit; cannot grant self role or report access',async()=>{await login(o);assert.equal((await q('select * from operator_reports')).length,0);await deny("update operator_settings set id=2",/permission denied/);await deny("update operator_settings set retention_days=8",/check constraint/);await ex("update operator_settings set visibility='all'");assert.equal((await q('select visibility from operator_settings'))[0].visibility,'all');assert.deepEqual(await q('select changed_by,old_visibility,new_visibility from operator_settings_history'),[{changed_by:o,old_visibility:'own',new_visibility:'all'}]);await ex("update operator_settings set visibility='all'");assert.equal((await q('select * from operator_settings_history')).length,1);});
await check('owner all option broadens only recent reports, never other card images',async()=>{await login(b);assert.deepEqual((await q('select bus_number from operator_reports order by bus_number')).map(x=>x.bus_number),['15512','15513','15520']);assert.equal((await q('select * from operator_attachments')).length,0);assert.equal((await q('select * from storage.objects')).length,0);});
await check('owner can shorten window; reports age off but remain for trusted service',async()=>{await login(o);await ex("update operator_settings set retention_days=1");await login(b);assert.deepEqual((await q('select bus_number from operator_reports order by bus_number')).map(x=>x.bus_number),['15520']);await login('', 'service_role');assert.equal((await q('select * from operator_reports')).length,5);});
await check('attachment expires with parent report and server can verify status only',async()=>{await ex("reset role; update operator_reports set created_at=now()-interval '3 days' where id='"+r+"'");await login('', 'service_role');await deny("update operator_reports set created_at=now()",/permission denied/);await ex("update operator_reports set status='under_review' where id='"+r+"'");await ex("update operator_attachments set verified_at=now() where id='"+photo+"'");await login(a);assert.equal((await q('select * from operator_attachments')).length,0);assert.equal((await q('select * from storage.objects')).length,0);await login('', 'service_role');assert.equal((await q('select * from operator_reports')).length,5);assert.equal((await q('select * from operator_attachments')).length,1);});
await check('exact four- and five-digit bus numbers retain leading zeros; malformed lengths rejected',async()=>{
 await login(a);
 const rows=await q("insert into operator_reports(bus_number,source,category,symptom) values ('2502','guided','driving','Jerks'),('02502','guided','driving','Jerks'),('25020','guided','driving','Jerks') returning bus_number");
 assert.deepEqual(rows.map(row=>row.bus_number),['2502','02502','25020']);
 for(const invalid of ['250','250200','25-02','x2502'])await deny("insert into operator_reports(bus_number,source,category,symptom) values('"+invalid+"','guided','a','b')",/check constraint/);
});
// Isolated onboarding/reviewer migration scenarios are kept separately for
// readability but use this same database, fixtures, and API-role checks.
const {checkOnboarding}=await import('./check-onboarding.mjs');
await checkOnboarding({q,ex,check,deny,login,ids:{a,b,o,u,d,r,photo,key}});
console.log('Checks passed:',passed);
} finally { await db.close(); }
