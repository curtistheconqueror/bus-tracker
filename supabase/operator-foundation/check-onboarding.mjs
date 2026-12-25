// Used by check-policies.mjs. Every check exercises the installed database's
// actual grants, RLS, authenticated function or trigger; no remote backend.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

export async function checkOnboarding({q,ex,check,deny,login,ids:{a,b,o,u,d,r,photo,key}}) {
  const migration = await fs.readFile(new URL('./0002_operator_onboarding_review.sql',import.meta.url),'utf8');
  const v='00000000-0000-4000-8000-000000000006'; // verified dispatcher applicant
  const w='00000000-0000-4000-8000-000000000007'; // unverified email
  const p='00000000-0000-4000-8000-000000000008'; // trusted-admin reviewer
  const k='00000000-0000-4000-8000-000000000009'; // trusted-admin other owner
  const z='00000000-0000-4000-8000-000000000010'; // applicant later promoted by admin
  const y='00000000-0000-4000-8000-000000000011'; // changed email after request
  const activeReport='10000000-0000-4000-8000-000000000010';
  const unverifiedPhoto='20000000-0000-4000-8000-000000000010';
  const futurePhoto='20000000-0000-4000-8000-000000000011';
  const choose=(id,approve)=>"select (public.operator_decide_membership('"+id+"',"+approve+")).*";
  const enabled=(id,on)=>"select (public.operator_set_member_enabled('"+id+"',"+on+")).*";
  const review=(id,status)=>"select (public.operator_review_report('"+id+"','"+status+"')).*";
  const request=(role)=>"insert into operator_membership_requests(requested_role,display_name) values ('"+role+"',' Test User ') returning user_id,requested_role,display_name,account_email,status";
  const allowedMember=(id,role,enabled)=>({user_id:id,role,enabled});

  await check('onboarding migration rejects legacy tables and leaves 0001 intact',async()=>{
    await ex("reset role; create table public.fleet_snapshots(id uuid primary key)");
    await deny(migration,/separate Supabase project/);
    await ex('rollback;');
    assert.equal((await q("select to_regclass('public.operator_membership_requests') as t"))[0].t,null);
    await ex('drop table public.fleet_snapshots');
  });
  await check('onboarding migration applies and admin provisions reviewer separately',async()=>{
    await ex(migration);
    await ex(`
      update auth.users set email='applicant@example.invalid',email_confirmed_at=now() where id='${u}';
      insert into auth.users(id,email,email_confirmed_at) values
        ('${v}','dispatcher@example.invalid',now()),
        ('${w}','unverified@example.invalid',null),
        ('${p}','reviewer@example.invalid',now()),
        ('${k}','owner2@example.invalid',now()),
        ('${z}','promote@example.invalid',now()),
        ('${y}','before@example.invalid',now());
      insert into operator_members(user_id,role) values ('${p}','reviewer'),('${k}','owner');
    `);
    assert.equal((await q("select role from operator_members where user_id='"+p+"'"))[0].role,'reviewer');
  });
  await check('anonymous and unverified users cannot request membership',async()=>{
    await login('','anon');
    await deny('select * from operator_membership_requests',/permission denied/);
    await deny(request('operator'),/permission denied/);
    await deny(choose(u,true),/permission denied/);
    await deny(enabled(u,true),/permission denied/);
    await deny(review(r,'resolved'),/permission denied/);
    await login(w);
    await deny(request('operator'),/Verified, unassigned account required/);
  });
  await check('verified applicant cannot forge role, actor, email, decision or timestamp',async()=>{
    await login(u);
    await deny(request('owner'),/row-level security|check constraint/);
    await deny(request('reviewer'),/row-level security|check constraint/);
    await deny("insert into operator_membership_requests(user_id,requested_role) values('"+a+"','operator')",/permission denied/);
    await deny("insert into operator_membership_requests(account_email,requested_role) values('different@example.invalid','operator')",/permission denied/);
    await deny("insert into operator_membership_requests(status,requested_role) values('approved','operator')",/permission denied/);
    await deny("insert into operator_membership_requests(requested_at,requested_role) values(now(),'operator')",/permission denied/);
    await deny("insert into operator_membership_requests(decided_by,requested_role) values('"+o+"','operator')",/permission denied/);
    assert.deepEqual(await q(request('operator')),[{user_id:u,requested_role:'operator',display_name:'Test User',account_email:'applicant@example.invalid',status:'pending'}]);
    await deny(request('dispatcher'),/duplicate key|unique constraint/);
    assert.equal((await q('select * from operator_members')).length,0);
    assert.equal((await q('select * from operator_reports')).length,0);
    await deny("insert into operator_reports(bus_number,source,category,symptom) values('2502','guided','a','b')",/row-level security/);
    await deny("update operator_membership_requests set status='approved'",/permission denied/);
    await deny(choose(u,true),/Active owner/);
    await deny(enabled(u,true),/Active owner/);
  });
  await check('requests are private; only owner lists applicant and ordinary roster',async()=>{
    await login(v);await q(request('dispatcher'));
    assert.deepEqual(await q('select user_id from operator_membership_requests'),[{user_id:v}]);
    await login(z);await q(request('operator'));
    await login(a);assert.equal((await q('select * from operator_membership_requests')).length,0);
    await deny(request('operator'),/Verified, unassigned account required/);
    await login(d);await deny(request('operator'),/Verified, unassigned account required/);
    await login(p);assert.equal((await q('select * from operator_membership_requests')).length,0);
    await login(o);
    assert.deepEqual((await q('select user_id from operator_membership_requests order by user_id')).map(x=>x.user_id),[u,v,z]);
    // Owner sees own row plus operators/dispatchers, including disabled; never
    // another owner or reviewer, and not an applicant without membership.
    assert.deepEqual((await q('select user_id from operator_members order by user_id')).map(x=>x.user_id),[a,b,o,d]);
    await deny("update operator_members set role='reviewer' where user_id='"+a+"'",/permission denied/);
    await deny("insert into operator_members(user_id,role) values('"+u+"','owner')",/permission denied/);
    await deny(enabled(p,false),/Eligible operator or dispatcher/);
    await deny(enabled(k,false),/Eligible operator or dispatcher/);
    await deny(enabled(o,false),/Eligible operator or dispatcher/);
  });
  await check('owner decision creates exact requested role, repeated decision idempotent',async()=>{
    await login(o);
    let [approved]=await q(choose(u,true));
    assert.equal(approved.status,'approved');assert.equal(approved.decided_by,o);assert.ok(approved.decided_at);
    assert.deepEqual(await q("select user_id,role,enabled from operator_members where user_id='"+u+"'"),[allowedMember(u,'operator',true)]);
    [approved]=await q(choose(u,true));assert.equal(approved.status,'approved');
    await deny(choose(u,false),/already decided/);
    assert.equal((await q("select * from operator_membership_history where target_user_id='"+u+"'")).length,1);
    const [declined]=await q(choose(v,false));assert.equal(declined.status,'declined');assert.equal(declined.decided_by,o);
    await q(choose(v,false));await deny(choose(v,true),/already decided/);
    assert.equal((await q("select * from operator_members where user_id='"+v+"'")).length,0);
    assert.equal((await q("select * from operator_membership_history where target_user_id='"+v+"'")).length,1);
    await login(v);assert.equal((await q('select status from operator_membership_requests'))[0].status,'declined');
    await deny("insert into operator_reports(bus_number,source,category,symptom) values('2502','guided','a','b')",/row-level security/);
    await login(u);assert.deepEqual(await q('select user_id,role,enabled from operator_members'),[allowedMember(u,'operator',true)]);
    await ex("insert into operator_reports(id,bus_number,source,category,symptom) values('"+activeReport+"','02502','guided','Driving','Jerks')");
  });
  await check('owner cannot approve a stale verified email after the request',async()=>{
    await login(y);await q(request('dispatcher'));
    await ex("reset role; update auth.users set email='after@example.invalid',email_confirmed_at=now() where id='"+y+"'");
    await login(o);await deny(choose(y,true),/Verified account email changed/);
    assert.equal((await q("select * from operator_members where user_id='"+y+"'")).length,0);
    assert.equal((await q("select status from operator_membership_requests where user_id='"+y+"'"))[0].status,'pending');
  });
  await check('disable/re-enable immediately gates same login and audits meaningful changes only',async()=>{
    await login(o);assert.equal((await q(enabled(u,false)))[0].enabled,false);
    await q(enabled(u,false));
    // A lost original approval receipt is not a request to re-enable an account.
    await q(choose(u,true));
    assert.equal((await q("select enabled from operator_members where user_id='"+u+"'")).at(0).enabled,false);
    await login(u);assert.equal((await q('select * from operator_reports')).length,0);
    await deny("insert into operator_reports(bus_number,source,category,symptom) values('2502','guided','a','b')",/row-level security/);
    await login(o);assert.equal((await q(enabled(u,true)))[0].enabled,true);await q(enabled(u,true));
    const history=await q("select action,actor_user_id,role,old_enabled,new_enabled from operator_membership_history where target_user_id='"+u+"' order by changed_at");
    assert.deepEqual(history,[
      {action:'approved',actor_user_id:o,role:'operator',old_enabled:null,new_enabled:true},
      {action:'disabled',actor_user_id:o,role:'operator',old_enabled:true,new_enabled:false},
      {action:'enabled',actor_user_id:o,role:'operator',old_enabled:false,new_enabled:true},
    ]);
    await login(u);
    assert.ok((await q("select * from operator_reports where id='"+activeReport+"'"))[0]);
    await deny("insert into operator_membership_history(target_user_id,actor_user_id,role,action) values('"+u+"','"+o+"','operator','approved')",/permission denied/);
  });
  await check('owner cannot manage or see previously approved member promoted by trusted admin',async()=>{
    await login(o);await q(choose(z,true));
    await ex("reset role; update operator_members set role='reviewer' where user_id='"+z+"'");
    await login(o);
    assert.equal((await q("select * from operator_members where user_id='"+z+"'")).length,0);
    assert.equal((await q("select * from operator_membership_requests where user_id='"+z+"'")).length,0);
    assert.equal((await q("select * from operator_membership_history where target_user_id='"+z+"'")).length,0);
    await deny(enabled(z,false),/Eligible operator or dispatcher/);
    await deny(choose(z,true),/Eligible membership request/);
  });
  await check('reviewer sees all report ages and only verified private evidence',async()=>{
    // Existing verified expired image from 0001. Add both an unverified image
    // and a future verification stamp, neither should be listed to reviewers.
    await ex("reset role; insert into operator_attachments(id,report_id,reporter_id,slot,kind,content_type,size_bytes,verified_at) values ('"+unverifiedPhoto+"','"+activeReport+"','"+u+"',1,'damage_photo','image/png',10,null),('"+futurePhoto+"','"+activeReport+"','"+u+"',2,'damage_photo','image/png',10,now()+interval '1 day')");
    await ex("insert into storage.objects(bucket_id,name) values('operator-report-images','"+u+'/'+activeReport+'/'+unverifiedPhoto+"'),('operator-report-images','"+u+'/'+activeReport+'/'+futurePhoto+"')");
    const total=(await q('select count(*)::int as n from operator_reports'))[0].n;
    await login(p);
    assert.equal((await q('select count(*)::int as n from operator_reports'))[0].n,total);
    assert.equal((await q("select * from operator_reports where bus_number='15514'")).length,1);
    assert.deepEqual(await q('select id from operator_attachments'),[{id:photo}]);
    assert.deepEqual(await q('select name from storage.objects'),[{name:key}]);
    assert.equal((await q('select * from operator_settings')).length,0);
    assert.deepEqual(await q('select user_id from operator_members'),[{user_id:p}]);
    await deny("insert into operator_reports(bus_number,source,category,symptom) values('2502','guided','a','b')",/row-level security/);
    await deny("insert into storage.objects(bucket_id,name) values('operator-report-images','arbitrary')",/row-level security/);
    await deny("update operator_reports set status='resolved'",/permission denied/);
    await deny("delete from operator_reports",/permission denied/);
    await deny("update operator_attachments set verified_at=now()",/permission denied/);
    await deny(enabled(u,false),/Active owner/);
  });
  await check('only review RPC changes status with immutable actor audit, idempotent retry',async()=>{
    await login(p);
    const original=(await q("select id,reporter_id,created_at,bus_number,category,symptom,details,answers,damage_marks,card_type from operator_reports where id='"+r+"'"))[0];
    let [changed]=await q(review(r,'resolved'));assert.equal(changed.status,'resolved');
    [changed]=await q(review(r,'resolved'));assert.equal(changed.status,'resolved');
    const [history]=await q("select report_id,reviewer_id,old_status,new_status from operator_report_review_history where report_id='"+r+"'");
    assert.deepEqual(history,{report_id:r,reviewer_id:p,old_status:'under_review',new_status:'resolved'});
    assert.equal((await q("select * from operator_report_review_history where report_id='"+r+"'")).length,1);
    const preserved=(await q("select id,reporter_id,created_at,bus_number,category,symptom,details,answers,damage_marks,card_type from operator_reports where id='"+r+"'"))[0];
    assert.deepEqual(preserved,original);
    await deny(review(r,'not-a-state'),/Invalid report status/);
    await deny("select public.operator_review_report('"+r+"',null)",/Invalid report status/);
    await deny("insert into operator_report_review_history(report_id,reviewer_id,old_status,new_status) values('"+r+"','"+p+"','resolved','reported')",/permission denied/);
    for(const id of [a,b,o,u,v]) {
      await login(id);await deny(review(r,'reported'),/Active reviewer/);
      assert.equal((await q('select * from operator_report_review_history')).length,0);
    }
    await login('','service_role');
    await deny("update operator_reports set status='reported'",/permission denied/);
    await deny(review(r,'reported'),/permission denied/);
    await ex("reset role; select set_config('request.jwt.claim.sub','',false)");
    await deny("update operator_reports set status='reported' where id='"+r+"'",/Active reviewer identity required/);
  });
  await check('disabled owner cannot read or mutate ordinary membership',async()=>{
    await ex("reset role; update operator_members set enabled=false where user_id='"+k+"'");
    await login(k);
    assert.equal((await q('select * from operator_members')).length,0);
    assert.equal((await q('select * from operator_membership_requests')).length,0);
    assert.equal((await q('select * from operator_membership_history')).length,0);
    await deny(choose(y,true),/Active owner/);
    await deny(enabled(u,false),/Active owner/);
  });
  await check('reviewer revocation blocks same JWT and operator visibility still excludes old or private data',async()=>{
    await ex("reset role; update operator_members set enabled=false where user_id='"+p+"'");
    await login(p);
    assert.equal((await q('select * from operator_reports')).length,0);
    assert.equal((await q('select * from operator_attachments')).length,0);
    assert.equal((await q('select * from storage.objects')).length,0);
    await deny(review(r,'reported'),/Active reviewer/);
    await login(o);
    assert.equal((await q('select * from operator_reports')).length,0);
    assert.equal((await q('select * from operator_attachments')).length,0);
    await ex("update operator_settings set retention_days=7,visibility='all'");
    await login(b);
    assert.equal((await q("select * from operator_reports where bus_number='15514'")).length,0);
    assert.equal((await q('select * from operator_attachments')).length,0);
    assert.equal((await q('select * from storage.objects')).length,0);
  });
}
