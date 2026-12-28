import test from "node:test";
import assert from "node:assert/strict";
import {FURTHER_DIAGNOSIS_LABEL,requiresFurtherDiagnosis,normalizeDefects} from "../src/lib/defects/repair-catalog.ts";
import {saveDefectLogRecord} from "../src/lib/defects/defect-log-sync.ts";
import {busShareText,busShareHtml} from "../src/lib/defects/bus-share.ts";
import {quickFilterShareText,quickFilterShareHtml} from "../src/lib/defects/quick-filter-share.ts";
import {fixedShareText,fixedShareHtml} from "../src/lib/defects/fixed-share.ts";
import {defectRow,defectLogPayload,normalizeCloudConfig} from "../src/lib/cloud/cloud-sync.ts";
import {mergeDefectLog,exportDefectLogPayload} from "../src/lib/storage/section-transfer.ts";
import {mergeDuplicateDefects} from "../src/lib/defects/duplicate-defects.ts";

const now="2026-12-28T05:00:00Z",later="2026-12-28T05:05:00Z";
const defect=(overrides={})=>({id:"qa-defect",category:"Brakes",issue:"Other brake repair",details:"Intermittent noise",state:"open",operability:"service",source:"defect-log",createdAt:now,updatedAt:now,...overrides});
const bus=(records=[])=>({id:"qa-bus",n:"99001",l:"bay-12",s:"service",defects:records,pendingRepair:""});
const save=(fleet,incoming,original)=>saveDefectLogRecord(fleet,[],"qa-bus",incoming,false,later,original);
test("the optional diagnosis flag saves, clears, and leaves unrelated details and workflow untouched",()=>{
 const original=defect();
 assert.equal(requiresFurtherDiagnosis(normalizeDefects([original])[0]),false);
 for(const invalid of ["false",1,{},null])assert.equal(requiresFurtherDiagnosis(normalizeDefects([defect({furtherDiagnosisRequired:invalid})])[0]),false);
 const saved=save([bus()],defect({furtherDiagnosisRequired:true}));
 assert.equal(saved.error,null);
 const stored=saved.fleet[0].defects[0];
 assert.equal(stored.furtherDiagnosisRequired,true);
 assert.equal(stored.details,original.details);
 assert.equal(stored.state,original.state);
 assert.equal(stored.operability,original.operability);
 assert.equal(saved.downEntries.length,0);
 const cleared=save(saved.fleet,{...stored,furtherDiagnosisRequired:false},stored);
 assert.equal(cleared.fleet[0].defects[0].furtherDiagnosisRequired,false);
 const stale=save(saved.fleet,{...original,details:"Unrelated note"},original);
 assert.equal(stale.fleet[0].defects[0].furtherDiagnosisRequired,true);
 const retained=save(cleared.fleet,{...stored,details:"Another note"},stored);
 assert.equal(retained.fleet[0].defects[0].furtherDiagnosisRequired,false);
});
test("cloud and transfer round trips retain both true and explicit false; legacy omission cannot erase tag",()=>{
 const config=normalizeCloudConfig({url:"https://demo.supabase.co",anonKey:"k".repeat(50),email:"shop@example.com",initials:"QA"});
 for(const flag of [true,false]){
  const tagged=defect({furtherDiagnosisRequired:flag});
  const cloud=defectRow(tagged,"99001",config,now);
  assert.equal(cloud.detail.furtherDiagnosisRequired,flag);
  const pulled=mergeDefectLog([bus()],defectLogPayload([cloud],now));
  assert.equal(pulled.buses[0].defects[0].furtherDiagnosisRequired,flag);
  const transfer=JSON.parse(JSON.stringify(exportDefectLogPayload([bus([tagged])],now)));
  assert.equal(mergeDefectLog([bus()],transfer).buses[0].defects[0].furtherDiagnosisRequired,flag);
  const legacy=exportDefectLogPayload([bus([defect()])],later);
  assert.equal(mergeDefectLog([bus([tagged])],legacy).buses[0].defects[0].furtherDiagnosisRequired,flag);
 }
 const current=bus([defect({furtherDiagnosisRequired:true})]);
 const clearing=exportDefectLogPayload([bus([defect({furtherDiagnosisRequired:false})])],later);
 assert.equal(mergeDefectLog([current],clearing).buses[0].defects[0].furtherDiagnosisRequired,false);
});
test("an otherwise identical duplicate with the follow-up flag cannot lose it",()=>{
 const a=defect(),b=defect({id:"second",furtherDiagnosisRequired:true});
 const result=mergeDuplicateDefects([bus([a,b])],[],later);
 assert.equal(result.buses[0].defects.length,1);
 assert.equal(result.buses[0].defects[0].furtherDiagnosisRequired,true);
});
test("focus, filtered and fixed shares carry an amber tag only for explicitly marked records",()=>{
 const a=defect({furtherDiagnosisRequired:true}),b=defect({id:"other",details:"Unmarked issue",furtherDiagnosisRequired:false});
 const entries=[a,b].map(defect=>({defect,state:"OPEN",logged:"Today",updated:"Today"}));
 const texts=[busShareText(bus(),entries,now),quickFilterShareText("Logged",[bus([a,b])],"logged",{now}),fixedShareText([{defect:a,busNumber:"99001",fixed:"Today",logged:"Today"}],"",now)];
 for(const text of texts){assert.ok(text.includes("🟠 "+FURTHER_DIAGNOSIS_LABEL));assert.equal(text.split(FURTHER_DIAGNOSIS_LABEL).length,2)}
 const htmls=[busShareHtml(bus(),entries,now),quickFilterShareHtml("Logged",[bus([a,b])],"logged",now,{now}),fixedShareHtml([{defect:a,busNumber:"99001",fixed:"Today",logged:"Today"}],"",now)];
 for(const html of htmls){assert.equal((html.match(/class="diagnosis-tag"/g)||[]).length,1);assert.match(html,/background:#fff1d6;color:#864600/)}
 const deduplicated=quickFilterShareText("Logged",[bus([defect(),defect({id:"tag",furtherDiagnosisRequired:true})])],"logged",{now});
 assert.equal(deduplicated.split(FURTHER_DIAGNOSIS_LABEL).length,2);
 assert.equal(deduplicated.split("Intermittent noise").length,2);
 assert.doesNotMatch(busShareText(bus(),[entries[1]],now),/Further diagnosis required/);
});
