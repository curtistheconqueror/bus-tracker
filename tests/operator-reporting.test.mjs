import {setInterlockAnswer,interlockValues,interlockContext,INTERLOCK_SAFETY} from "../src/lib/operator-reporting/interlock.ts";
import {setClimateArea,setClimateValue,climateControlGroups} from "../src/lib/operator-reporting/climate.ts";
import assert from "node:assert/strict";
import {test} from "node:test";
import {freshDraft,DEFAULT_OPERATOR_SETTINGS,validateDraft,validatePhoto,visibleReports,operatorBusNumber,resolveReportedBus} from "../src/lib/operator-reporting/model.ts";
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
 assert.match(validateDraft({...draft,busNumber:"175"},0),/four- or five-digit/);
 assert.match(validateDraft({...draft,category:"other",symptom:"Other symptom"},0),/Describe/);
 const card={...draft,source:"card",cardType:"pretrip"};
 assert.match(validateDraft(card,0),/photo/);
 assert.equal(validateDraft(card,1),null);
 assert.match(validateDraft(card,3),/two/);
 assert.match(validatePhoto({type:"application/pdf",size:1}),/JPEG/);
 assert.match(validatePhoto({type:"image/jpeg",size:0}),/10 MB/);
 assert.equal(validatePhoto({type:"image/heic",size:100}),null);
});

test("climate reporting distinguishes front/rear passenger heat from driver's dash and overhead",()=>{
 const cold={...freshDraft("guided"),busNumber:"17501",category:"climate",symptom:"No heat / too cold"};
 assert.match(validateDraft(cold,0),/where/);
 let a=setClimateArea([],"Rear passenger area");
 a=setClimateArea(a,"Front passenger area");
 assert.deepEqual(climateControlGroups(a),{dash:false,overhead:true});
 a=setClimateValue(a,"Air from vents","Cool air");
 a=setClimateValue(a,"AC system","On");
 a=setClimateValue(a,"AC blower","High");
 a=setClimateValue(a,"Set temperature","80");
 assert.deepEqual(a,["Area: Rear passenger area","Area: Front passenger area","Air from vents: Cool air","AC system: On","AC blower: High","Set temperature: 80"]);
 assert.equal(validateDraft({...cold,answers:a},0),null);
 assert.equal(setClimateValue(a,"Driver dash heat","On").includes("Driver dash heat: On"),false);
 a=setClimateArea(a,"Whole bus");
 assert.deepEqual(a,["Area: Whole bus"]);
 assert.deepEqual(climateControlGroups(a),{dash:true,overhead:true});
 a=setClimateArea(a,"Driver dash / footwell");
 assert.deepEqual(climateControlGroups(a),{dash:true,overhead:false});
 assert.deepEqual(setClimateValue(a,"AC blower","High"),a);
 a=setClimateValue(a,"Driver dash heat","On");
 assert.equal(validateDraft({...cold,answers:a},0),null);
 a=setClimateArea(a,"Not sure");
 assert.deepEqual(a,["Area: Not sure"]);
 assert.equal(validateDraft({...cold,answers:a},0),null);
 assert.match(validateDraft({...cold,answers:["Area: Rear passenger area","Set temperature: 8"]},0),/32 to 120/);
 assert.match(validateDraft({...cold,answers:["Area: Rear passenger area","Area: Whole bus"]},0),/specific areas/);
});

test("interlock reporting captures observed motion, gear and door state without clearing a bus",()=>{
 const draft={...freshDraft("guided"),busNumber:"17501",category:"interlock",symptom:"Interlock concern / not sure"};
 assert.match(validateDraft(draft,0),/interlock observations/);
 let answers=setInterlockAnswer([],"Equipment","Front door open");
 answers=setInterlockAnswer(answers,"Equipment","Bus kneeled");
 answers=setInterlockAnswer(answers,"Before opening / kneeling","Fully stopped");
 answers=setInterlockAnswer(answers,"Gear at the time","In gear");
 answers=setInterlockAnswer(answers,"Observed movement","Stayed stopped / would not move");
 assert.equal(validateDraft({...draft,answers},0),null);
 assert.equal(interlockContext(answers,draft.symptom),"inhibited");
 answers=setInterlockAnswer(answers,"Observed movement","Started moving from a stop");
 assert.equal(interlockContext(answers,draft.symptom),"movement");
 answers=setInterlockAnswer(answers,"Observed movement","Continued rolling");
 answers=setInterlockAnswer(answers,"Before opening / kneeling","Already rolling / moving");
 assert.equal(interlockContext(answers,draft.symptom),"rolling");
 assert.equal(interlockContext(answers,"Bus moved with door open / bus kneeled"),"movement");
 answers=setInterlockAnswer(answers,"Equipment","Not sure");
 assert.deepEqual(interlockValues(answers,"Equipment"),["Not sure"]);
 answers=setInterlockAnswer(answers,"Before opening / kneeling","Not sure");
 answers=setInterlockAnswer(answers,"Gear at the time","Not sure");
 answers=setInterlockAnswer(answers,"Observed movement","Not sure");
 assert.equal(validateDraft({...draft,answers},0),null);
 assert.equal(interlockContext(answers,draft.symptom),"unknown");
 assert.match(INTERLOCK_SAFETY,/never rely on the doors to stop/);
 assert.match(INTERLOCK_SAFETY,/repeat the event to test/);
});


test("four- and five-digit fleet numbers remain exact through every source and mechanic review lookup",()=>{
 const rows=[{n:"2502",id:"four"},{n:"02502",id:"leading-zero"},{n:"25020",id:"five"}];
 for(const number of ["2502","02502","25020"]){
  for(const source of ["guided","damage","card"]){
   const draft={...freshDraft(source),busNumber:number,category:source==="damage"?"exterior":"driving",symptom:source==="damage"?"Dent / scrape":"Jerking / hesitation"};
   assert.equal(validateDraft(draft,source==="card"?1:0),null);
  }
  assert.equal(operatorBusNumber(number),number);
  assert.equal(resolveReportedBus(rows,number),rows.find(row=>row.n===number));
 }
 for(const invalid of ["250","250200","25-02","A2502","2502.0"]){
  assert.equal(operatorBusNumber(invalid),null);
  assert.equal(resolveReportedBus(rows,invalid),null);
 }
 assert.equal(operatorBusNumber(" 2502 "),"2502");
 assert.equal(resolveReportedBus([...rows,{n:"2502",id:"duplicate"}],"2502"),null);
 assert.equal(resolveReportedBus([{n:"25020",id:"five"}],"2502"),null);
});
