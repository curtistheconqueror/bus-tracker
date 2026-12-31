import assert from "node:assert/strict";
import {test} from "node:test";
import {hideDefectLogRecords,recentDefectDuplicate,saveDefectLogRecord,activeDefectLogRecords,defectLogRecords} from "../src/lib/defects/defect-log-sync.ts";
import {applyReportReturn,reportReturnIdentity,reportTotal} from "../src/lib/defects/report-returns.ts";
import {mergeDuplicateDefects} from "../src/lib/defects/duplicate-defects.ts";
import {mergeDefectLog,exportDefectLogPayload} from "../src/lib/storage/section-transfer.ts";
import {defectRow,defectLogPayload,normalizeCloudConfig} from "../src/lib/cloud/cloud-sync.ts";
const now="2026-12-30T22:00:00.000Z",later="2026-12-30T22:10:00.000Z";
const old={id:"old",category:"Brakes",issue:"Brakes sticking / dragging",details:"Same complaint",operability:"down",state:"open",source:"defect-log",createdAt:"2026-12-28T22:00:00.000Z",updatedAt:"2026-12-28T22:00:00.000Z",reportAttempts:[{at:"2026-12-29T22:00:00.000Z",by:"QA"}]};
const newDraft={id:"new",category:old.category,issue:old.issue,details:old.details,operability:"down",state:"open",source:"defect-log",createdAt:now,updatedAt:now};
const board=defects=>[{id:"test-bus",n:"99015",l:"garage-12",s:"out",defects}];
const save=(fleet,draft=newDraft,override)=>saveDefectLogRecord(fleet,[],"test-bus",draft,false,later,undefined,override);
const separate={busId:"test-bus",draftId:"new",duplicateId:"old",duplicateIdentity:reportReturnIdentity(old)};

test("fixed, removed-from-log, and truly deleted repairs no longer block a fresh defect or increment their old tally",()=>{
 const hidden=hideDefectLogRecords(board([old]),[{busId:"test-bus",defectId:"old"}],now);
 const closed={...old,state:"completed",completedAt:now};
 for(const fleet of [hidden,board([closed]),board([])]){
  const original=JSON.stringify(fleet);
  assert.equal(recentDefectDuplicate(fleet[0],newDraft,later),null);
  const result=save(fleet);
  assert.equal(result.error,null);
  assert.equal(JSON.stringify(fleet),original,"old state is not rewritten");
  const fresh=result.fleet[0].defects.find(d=>d.id==="new");
  assert.ok(fresh);
  assert.equal(reportTotal(fresh),1);
  assert.equal(activeDefectLogRecords(defectLogRecords(result.fleet,[]),Date.parse(later)).filter(r=>r.defect.state!=="completed").length,1);
  if(fleet[0].defects.length)assert.equal(reportTotal(result.fleet[0].defects.find(d=>d.id==="old")),2);
  assert.equal(applyReportReturn(fleet,"test-bus","old",later,"QA").result.counted,false,"a stale return button cannot write history");
  assert.equal(mergeDuplicateDefects(result.fleet,[],later).removed,0,"cleanup must not fold separate recurrence into closed or hidden history");
 }
});

test("active duplicate blocks normally, deliberate scoped new report saves independently and future matching prefers latest",()=>{
 const fleet=board([old]);
 assert.equal(recentDefectDuplicate(fleet[0],newDraft,later)?.id,"old");
 assert.equal(save(fleet).error,"recent-duplicate");
 for(const override of [{...separate,busId:"other"},{...separate,draftId:"other"},{...separate,duplicateId:"other"}])assert.equal(save(fleet,newDraft,override).error,"stale-duplicate-choice");
 const result=save(fleet,newDraft,separate);
 assert.equal(result.error,null);
 assert.equal(result.fleet[0].defects.length,2);
 const fresh=result.fleet[0].defects.find(d=>d.id==="new");
 assert.equal(fresh.intentionalSeparateReport,true);
 assert.equal(reportTotal(fresh),1);
 assert.equal(reportTotal(result.fleet[0].defects[0]),2);
 assert.equal(recentDefectDuplicate(result.fleet[0],{...newDraft,id:"third"},later)?.id,"new");
 const attempted=applyReportReturn(result.fleet,"test-bus","new",later,"QA");
 assert.equal(attempted.result.counted,true);
 assert.equal(reportTotal(attempted.fleet[0].defects[0]),2);
 assert.equal(reportTotal(attempted.fleet[0].defects[1]),2);
 assert.equal(mergeDuplicateDefects(attempted.fleet,[],later).removed,0);
 const edited=save(result.fleet,{...fresh,details:"A separate observation"});
 assert.equal(edited.error,null,"independent record remains editable");
 const fixed=save(result.fleet,{...old,state:"completed",completedAt:later});
 assert.equal(fixed.error,null,"closing original does not collide with new complaint");
 assert.equal(fixed.fleet[0].defects.find(d=>d.id==="new").state,"open");
});

test("the deliberate new-record identity survives transfer, stale omission and Shop Cloud detail encoding",()=>{
 const distinct=save(board([old]),newDraft,separate).fleet[0].defects[1];
 const config=normalizeCloudConfig({url:"https://demo.supabase.co",anonKey:"k".repeat(50),email:"shop@example.com",initials:"QA"});
 const row=defectRow(distinct,"99015",config,later);
 assert.equal(row.detail.intentionalSeparateReport,true);
 const pulled=mergeDefectLog(board([old]),defectLogPayload([row],later)).buses;
 assert.equal(pulled[0].defects.find(d=>d.id==="new").intentionalSeparateReport,true);
 const without={...distinct};delete without.intentionalSeparateReport;
 const legacy=exportDefectLogPayload(board([without]),later);
 const merged=mergeDefectLog(pulled,legacy).buses;
 assert.equal(merged[0].defects.find(d=>d.id==="new").intentionalSeparateReport,true);
 assert.equal(mergeDuplicateDefects(merged,[],later).removed,0);
});

test("staged return refuses a changed repair identity and preserves stored attempts on inactive records",()=>{
 const expected=reportReturnIdentity(old);
 const changed={...old,category:"Engine",issue:"Check engine light"};
 const stale=board([changed]);
 const refused=applyReportReturn(stale,"test-bus","old",later,"QA",expected);
 assert.equal(refused.result.reason,"identity-changed");
 assert.equal(refused.result.counted,false);
 assert.equal(refused.fleet,stale);
 assert.equal(reportTotal(refused.fleet[0].defects[0]),2);
 const unchanged=applyReportReturn(board([{...old,details:"Another mechanic added a note"}]),"test-bus","old",later,"QA",expected);
 assert.equal(unchanged.result.counted,true);
 assert.equal(unchanged.result.returns,2);
 for(const retired of [{...old,state:"completed",completedAt:now},{...old,defectLogHiddenAt:now}]){
  const fleet=board([retired]),r=applyReportReturn(fleet,"test-bus","old",later,"QA",expected);
  assert.deepEqual(r.result,{counted:false,returns:1,at:old.reportAttempts[0].at,reason:"not-active"});
  assert.equal(r.fleet,fleet);
 }
});

test("a separate-report override cannot automatically save after its selected duplicate disappears or changes",()=>{
 for(const defects of [[],[{...old,state:"completed",completedAt:now}],[{...old,defectLogHiddenAt:now}],[{...old,category:"Engine",issue:"Check engine light"}],[{...old,id:"other"}]]){
  const fleet=board(defects),result=save(fleet,newDraft,separate);
  assert.equal(result.error,"stale-duplicate-choice");
  assert.equal(result.fleet,fleet);
  assert.equal(result.fleet[0].defects.some(d=>d.id==="new"),false);
 }
 const newAfterConfirmation=save(board([]));
 assert.equal(newAfterConfirmation.error,null);
 assert.equal(reportTotal(newAfterConfirmation.fleet[0].defects[0]),1);
});

test("intentional separate damage report accepts a small correction, not a collision in a genuinely different area",()=>{
 const mark={view:"curb",x:239,y:127},other={view:"rear",x:220,y:115};
 const body={...old,category:"Bodywork",issue:"Exterior damage",damageMark:mark};
 const existingOther={...body,id:"other",damageMark:other,createdAt:"2026-12-27T22:00:00.000Z"};
 const draft={...newDraft,category:body.category,issue:body.issue,damageMark:mark};
 const initial=save(board([body,existingOther]),draft,{...separate,duplicateIdentity:reportReturnIdentity(body)});
 assert.equal(initial.error,null);
 const created=initial.fleet[0].defects.find(d=>d.id==="new");
 assert.equal(created.intentionalSeparateReport,true);
 const corrected=save(initial.fleet,{...created,damageMark:{...mark,x:240}});
 assert.equal(corrected.error,null);
 assert.equal(corrected.fleet[0].defects.find(d=>d.id==="new").damageMark.x,240);
 assert.equal(corrected.fleet[0].defects.find(d=>d.id==="old").damageMark.x,239);
 const collision=save(corrected.fleet,{...corrected.fleet[0].defects.find(d=>d.id==="new"),damageMark:other});
 assert.equal(collision.error,"recent-duplicate");
 assert.equal(collision.duplicate.id,"other");
});
