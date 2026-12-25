import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bindOperatorLiveClient,validateOperatorLiveConfig,operatorReportPayload,decodeOperatorReport,LIVE_CARD_CAPTURE_ENABLED} from '../src/lib/operator-reporting/live-client.ts';
import {freshDraft} from '../src/lib/operator-reporting/model.ts';
const operator='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002',requestId='20000000-0000-4000-8000-000000000001';
const stamp='2026-12-25T02:05:00.123456+00:00';
const draft={...freshDraft('guided'),busNumber:'02502',category:'driving',symptom:'Loses power',answers:['Accelerating'],details:'Test observation'};
const data=value=>({data:value,error:null});
const error=()=>({data:null,error:{message:'PRIVATE error: do not expose',code:'x'}});
const row=(payload,reporter=operator)=>({...payload,reporter_id:reporter,created_at:stamp,status:'reported',operator_attachments:[]});
const member=(user_id=operator,role='operator')=>({user_id,role,enabled:true,created_at:stamp});
const request=(user_id=operator,role='operator')=>({user_id,requested_role:role,display_name:'Driver one',account_email:'driver@example.test',status:'pending',requested_at:stamp,decided_at:null,decided_by:null});
function fake(handler,{user=operator,role='operator'}={}){
 const calls=[];let listener;let verified=0;
 const sdk={auth:{onAuthStateChange(cb){listener=cb;return {data:{subscription:{unsubscribe(){calls.push({action:'dispose'});}}}};},getUser(){verified++;return Promise.resolve(user?data({user:{id:user,email:'driver@example.test'}}):{data:{user:null},error:{name:'AuthSessionMissingError'}});},signInWithPassword(args){calls.push({action:'signin',args});return Promise.resolve(data({session:{}}));},signUp(args){calls.push({action:'signup',args});return Promise.resolve(data({session:null}));},signOut(args){calls.push({action:'signout',args});listener?.('SIGNED_OUT',null);return Promise.resolve({error:null});}},
 from(table){const q={table,action:'read',eq:{},order:[],limit:null,or:null};const execute=()=>{calls.push(structuredClone(q));if(table==='operator_members'&&q.single==='maybe'&&q.eq.user_id===user)return Promise.resolve(data(role?member(user,role):null));return Promise.resolve(handler(q));};
 const builder={select(fields){q.fields=fields;return this;},eq(key,value){q.eq[key]=value;return this;},order(key,opts){q.order.push([key,opts]);return this;},limit(value){q.limit=value;return this;},or(value){q.or=value;return this;},insert(value){q.action='insert';q.value=value;return this;},update(value){q.action='update';q.value=value;return this;},single(){q.single='yes';return execute();},maybeSingle(){q.single='maybe';return execute();},then(resolve,reject){return execute().then(resolve,reject);}};return builder;
 },rpc(name,args){const q={action:'rpc',name,args};calls.push(q);return Promise.resolve(handler(q));}};
 return {sdk,calls,get verified(){return verified;},emit(session,event='SIGNED_IN'){listener?.(event,session);}};
}
test('only a dedicated HTTPS project and public key are accepted; no secret/service JWT',()=>{
 const projectRef='abcdefghijklmnopqrst',shopProjectRef='zyxwvutsrqponmlkjihg',config={url:`https://${projectRef}.supabase.co`,projectRef,shopProjectRef,publishableKey:'sb_publishable_abcdefghijklmnopqrst'};
 assert.deepEqual(validateOperatorLiveConfig(config),config);
 const encoded=payload=>Buffer.from(JSON.stringify(payload)).toString('base64url');
 const legacy=role=>`${encoded({alg:'HS256'})}.${encoded({role,ref:projectRef})}.signature`;
 assert.equal(validateOperatorLiveConfig({...config,publishableKey:legacy('anon')}).publishableKey,legacy('anon'));
 for(const patch of [{shopProjectRef:projectRef},{url:`https://${shopProjectRef}.supabase.co`},{url:`http://${projectRef}.supabase.co`},{url:`https://${projectRef}.supabase.co.evil.test`},{url:`https://${projectRef}.supabase.co/extra`},{url:`https://user:pass@${projectRef}.supabase.co`},{publishableKey:'sb_secret_abcdefghijklmnop'},{publishableKey:legacy('service_role')},{publishableKey:`${encoded({alg:'HS256'})}.${encoded({role:'anon',ref:shopProjectRef})}.signature`}])assert.throws(()=>validateOperatorLiveConfig({...config,...patch}),{code:'invalid_config'});
});
test('typed payload preserves exact bus strings, excludes identity, time and security fields, refuses photos and invalid marks',()=>{
 const p=operatorReportPayload({...draft,reporterId:other,status:'resolved',createdAt:'yesterday'},requestId);
 assert.deepEqual(Object.keys(p).sort(),['id','bus_number','source','category','symptom','details','answers','damage_marks','card_type'].sort());
 assert.equal(p.bus_number,'02502');assert.equal(operatorReportPayload({...draft,busNumber:'2502'},requestId).bus_number,'2502');
 for(const bus of ['25020x','025020','25-02','250'])assert.throws(()=>operatorReportPayload({...draft,busNumber:bus},requestId));
 assert.equal(LIVE_CARD_CAPTURE_ENABLED,false);
 assert.throws(()=>operatorReportPayload({...draft,source:'card',cardType:'pretrip'},requestId,1),{code:'photo_disabled'});
 assert.throws(()=>operatorReportPayload(draft,requestId,1),{code:'photo_disabled'});
 const damage={...freshDraft('damage'),busNumber:'2502',category:'exterior',symptom:'Dent / scrape',damageMarks:[{view:'curb',x:10.1,y:15.1}]};
 assert.deepEqual(operatorReportPayload(damage,requestId).damage_marks,damage.damageMarks);
 for(const marks of [[{view:'not-a-view',x:1,y:1}],[{view:'curb',x:-1,y:15}],[{view:'curb',x:1.11,y:15}],[...damage.damageMarks,...damage.damageMarks]])assert.throws(()=>operatorReportPayload({...damage,damageMarks:marks},requestId));
});
test('decoder keeps observations and shows only verified attachment metadata',()=>{
 const p=operatorReportPayload(draft,requestId);
 const decoded=decodeOperatorReport({...row(p),operator_attachments:[{verified_at:null},{verified_at:stamp},{verified_at:'invalid'}]});
 assert.equal(decoded.photoCount,1);assert.equal(decoded.busNumber,'02502');assert.deepEqual(decoded.answers,draft.answers);
 const bad=decodeOperatorReport({...row(p),category:'Unmapped',damage_marks:[{view:'bad',x:1,y:1}],answers:[{html:'<x>'}]});
 assert.equal(bad.rawCategory,'Unmapped');assert.deepEqual(bad.answers,[]);assert.deepEqual(bad.damageMarks,[]);assert.match(bad.dataWarning,/answers.*damage-map.*category/i);
});
test('verified Auth identity and membership gate every sensitive operation; unapproved/owner cannot read reports',async()=>{
 for(const role of [null,'owner']){
  const f=fake(()=>data([]),{role}),client=bindOperatorLiveClient(f.sdk);
  assert.equal((await client.getIdentity()).role,role);
  await assert.rejects(client.listReports(),{code:'not_authorized'});
  assert.equal(f.calls.filter(q=>q.table==='operator_reports').length,0);assert.ok(f.verified>=2);
  client.dispose();
 }
 const f=fake(()=>data([]),{user:null}),client=bindOperatorLiveClient(f.sdk);assert.equal(await client.getIdentity(),null);await assert.rejects(client.listReports(),{code:'sign_in_required'});client.dispose();
});
test('sign-up has no role metadata; membership request uses server-owned identity and explicit role; duplicate reconciliation',async()=>{
 let pending=null;const f=fake(q=>{if(q.table==='operator_membership_requests'){if(q.action==='insert'){assert.deepEqual(q.value,{requested_role:'operator',display_name:'Driver one'});pending=request();return error();}return data(pending);}throw new Error('unexpected');},{role:null});
 const client=bindOperatorLiveClient(f.sdk);assert.deepEqual(await client.signUp(' driver@example.test ','p@ssword'),{needsEmailConfirmation:true});
 assert.deepEqual(f.calls.find(x=>x.action==='signup').args,{email:'driver@example.test',password:'p@ssword'});
 const received=await client.requestMembership('operator',' Driver one ');assert.equal(received.userId,operator);assert.equal(received.status,'pending');
 assert.equal((await client.requestMembership('operator')).status,'pending');assert.equal(f.calls.filter(x=>x.action==='insert').length,1);
 await assert.rejects(client.requestMembership('owner'),/Choose operator or dispatcher/);client.dispose();
});
test('owner-only decisions and settings use exact RPC allowlist, no update of membership rows from browser',async()=>{
 let settings={retention_days:7,visibility:'own'};
 const f=fake(q=>{if(q.action==='rpc'){if(q.name==='operator_decide_membership')return data({...request(other),status:q.args.approve?'approved':'declined'});if(q.name==='operator_set_member_enabled')return data({...member(other),enabled:q.args.enabled});}
 if(q.table==='operator_settings'){if(q.action==='update')settings=q.value;return data(settings);}throw new Error('unexpected');},{role:'owner'});
 const client=bindOperatorLiveClient(f.sdk);
 assert.equal((await client.approveMembership(other)).status,'approved');assert.equal((await client.declineMembership(other)).status,'declined');assert.equal((await client.disableMembership(other)).enabled,false);
 assert.deepEqual(await client.saveSettings({retentionDays:3,visibility:'all'}),{retentionDays:3,visibility:'all'});
 await assert.rejects(client.saveSettings({retentionDays:8,visibility:'all'}));
 assert.deepEqual(f.calls.filter(q=>q.action==='rpc').map(q=>[q.name,q.args]),[['operator_decide_membership',{request_user_id:other,approve:true}],['operator_decide_membership',{request_user_id:other,approve:false}],['operator_set_member_enabled',{member_user_id:other,enabled:false}]]);
 assert.ok(!f.calls.some(q=>q.table==='operator_members'&&q.action!=='read'));client.dispose();
});
test('stable UUID reconciles lost success and rejects changed observations; never overwrites existing data',async()=>{
 let saved=null;
 const f=fake(q=>{if(q.table==='operator_reports'){if(q.action==='insert'){assert.equal(q.value.id,requestId);saved=row(q.value);return error();}assert.equal(q.eq.id,requestId);assert.equal(q.eq.reporter_id,operator);return data(saved);}throw new Error('unexpected');});
 const client=bindOperatorLiveClient(f.sdk);
 const received=await client.submitReport(draft,requestId);assert.equal(received.id,requestId);assert.equal(received.status,'reported');assert.equal(received.reporterId,operator);
 assert.equal((await client.submitReport(draft,requestId)).id,requestId);assert.equal(f.calls.filter(q=>q.action==='insert').length,1);
 await assert.rejects(client.submitReport({...draft,details:'Changed'},requestId),{code:'submission_conflict'});
 assert.ok(!f.calls.some(q=>q.table==='operator_reports'&&q.action==='update'));client.dispose();
});
test('unconfirmed insert is surfaced without duplicate generation or raw error details',async()=>{
 const f=fake(q=>q.action==='insert'?error():data(null)),client=bindOperatorLiveClient(f.sdk);
 await assert.rejects(client.submitReport(draft,requestId),e=>e.code==='submission_unknown'&&!e.message.includes('PRIVATE'));
 assert.deepEqual(f.calls.filter(q=>q.action==='insert').map(q=>q.value.id),[requestId]);client.dispose();
});
test('authorized report paging uses precise immutable timestamp/id cursor, review changes status via RPC only',async()=>{
 const p=operatorReportPayload(draft,requestId);const first=Array.from({length:100},(_,i)=>row({...p,id:`20000000-0000-4000-8000-${(100-i).toString().padStart(12,'0')}`}));const additional=row({...p,id:'20000000-0000-4000-8000-000000000000'});let updated=false;
 const f=fake(q=>{if(q.action==='rpc'){updated=true;assert.deepEqual(q.args,{report_id:requestId,next_status:'under_review'});return data(row(p));}
 if(q.table==='operator_reports')return data(q.single?{...row(p),status:updated?'under_review':'reported'}:q.or?[additional]:first);throw new Error('unexpected');},{role:'reviewer'});
 const client=bindOperatorLiveClient(f.sdk);assert.equal((await client.listReports()).length,101);
 const pages=f.calls.filter(q=>q.table==='operator_reports');assert.equal(pages.length,2);assert.equal(pages[0].limit,100);assert.match(pages[1].or,/2026-12-25T02:05:00\.123456\+00:00/);assert.match(pages[1].or,/id.lt.20000000-0000-4000-8000-000000000001/);
 assert.equal((await client.reviewReport(requestId,'under_review')).status,'under_review');await assert.rejects(client.submitReport(draft,requestId),{code:'not_authorized'});client.dispose();
});

test('same-user auth refresh leaves a draft alone; real identity changes and sign-out notify',async()=>{
 const f=fake(()=>data([])),client=bindOperatorLiveClient(f.sdk);let changes=0;client.onAuthChange(()=>changes++);
 const session={user:{id:operator}};f.emit(session,'INITIAL_SESSION');await new Promise(r=>setTimeout(r,10));assert.equal(changes,1);
 f.emit(session,'TOKEN_REFRESHED');f.emit(session,'SIGNED_IN');await new Promise(r=>setTimeout(r,10));assert.equal(changes,1);
 f.emit({user:{id:other}},'SIGNED_IN');await new Promise(r=>setTimeout(r,10));assert.equal(changes,2);
 f.emit(null,'SIGNED_OUT');await new Promise(r=>setTimeout(r,10));assert.equal(changes,3);client.dispose();
});
test('writes without a matching readback do not falsely report success',async()=>{
 const owner=fake(q=>q.table==='operator_settings'?data({retention_days:7,visibility:'own'}):error(),{role:'owner'}),ownerClient=bindOperatorLiveClient(owner.sdk);
 await assert.rejects(ownerClient.saveSettings({retentionDays:3,visibility:'all'}),{code:'write_conflict'});ownerClient.dispose();
 const old=row(operatorReportPayload(draft,requestId));
 const reviewer=fake(q=>q.action==='rpc'?data(old):data(old),{role:'reviewer'}),reviewerClient=bindOperatorLiveClient(reviewer.sdk);
 await assert.rejects(reviewerClient.reviewReport(requestId,'under_review'),{code:'write_conflict'});reviewerClient.dispose();
});
