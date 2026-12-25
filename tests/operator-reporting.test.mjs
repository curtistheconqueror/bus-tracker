import assert from "node:assert/strict";
import {test} from "node:test";
import {freshDraft,DEFAULT_OPERATOR_SETTINGS,validateDraft,validatePhoto,visibleReports} from "../src/lib/operator-reporting/model.ts";
const now=Date.UTC(2026,11,24,18);
const sample=(id,reporterId,hours,number="17501")=>({...freshDraft("guided"),id,reporterId,busNumber:number,createdAt:new Date(now-hours*3600000).toISOString(),status:"reported",photoCount:0});
test("operator preview: own reports only, exact seven-day boundary, no actual deletion",()=>{
 const rows=[sample("recent","a",167.999),sample("boundary","a",168),sample("older","a",169),sample("different","b",1),sample("future","a",-1),sample("second","a",1,"15555")];
 assert.deepEqual(visibleReports(rows,"a",DEFAULT_OPERATOR_SETTINGS,now).map(r=>r.id),["second","recent"]);
 assert.deepEqual(visibleReports(rows,"a",DEFAULT_OPERATOR_SETTINGS,now,"175").map(r=>r.id),["recent"]);
 assert.deepEqual(visibleReports(rows,"a",{...DEFAULT_OPERATOR_SETTINGS,visibility:"all"},now).map(r=>r.id),["different","second","recent"]);
 assert.deepEqual(visibleReports(rows,"a",{retentionDays:1,visibility:"own"},now).map(r=>r.id),["second"]);
 assert.equal(rows.length,6);
});
test("operator preview: no invented diagnosis, invalid choices or missing card photos",()=>{
 const draft={...freshDraft("guided"),busNumber:"17501",category:"driving",symptom:"Jerking / hesitation"};
 assert.equal(validateDraft(draft,0),null);
 assert.match(validateDraft({...draft,symptom:"Replace transmission"},0),/Choose/);
 assert.match(validateDraft({...draft,busNumber:"175"},0),/five-digit/);
 assert.match(validateDraft({...draft,category:"other",symptom:"Other symptom"},0),/Describe/);
 const card={...draft,source:"card",cardType:"pretrip"};
 assert.match(validateDraft(card,0),/photo/);
 assert.equal(validateDraft(card,1),null);
 assert.match(validateDraft(card,3),/two/);
 assert.match(validatePhoto({type:"application/pdf",size:1}),/JPEG/);
 assert.match(validatePhoto({type:"image/jpeg",size:0}),/10 MB/);
 assert.equal(validatePhoto({type:"image/heic",size:100}),null);
});
