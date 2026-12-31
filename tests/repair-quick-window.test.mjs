import {test} from "node:test";
import assert from "node:assert/strict";
import {QUICK_FILTERS,quickFilterUsesRepairDate,quickFilterDefects,quickFilterBusIds,busLoggedMinutes} from "../src/lib/defects/quick-filters.ts";
import {quickFilterShareText,quickFilterShareHtml} from "../src/lib/defects/quick-filter-share.ts";
import {REPAIR_TIME_WINDOWS,REPAIR_TIME_WINDOWS_WITH_SHIFT,TIME_WINDOWS,timeWindowLabel,timeWindowMinutes,withinTimeWindow} from "../src/lib/shared/time-window.ts";

const now="2026-12-30T22:00:00.000Z";
const at=hours=>new Date(Date.parse(now)-hours*3600000).toISOString();
const cases={
 "ac":["A/C and HVAC","Cooling - A/C not cooling",""],
 "check-engine":["Engine","Check engine light","checkEngine"],
 "bad-ramp":["Bus Accessories","Ramp not functioning","badRampKneeler"],
 "no-horn":["Operator/Driver Controls","Horn","noHorn"],
 "farebox":["Tech Services","Farebox - Unlocked / won't lock","farebox"],
 "ibs-ventra":["Tech Services","IBS Screen - No display","ibsVentra"],
 "leak":["Pneumatic System","Air leak",""],
 "add-oil":["Engine","Add oil",""],
 "no-cabin-heat":["A/C and HVAC","Heating - Heater / defroster",""],
};
const make=(key,id,hours,extra={})=>{
 const [category,issue]=cases[key];
 return {id,category,issue,details:id,operability:"down",state:"open",createdAt:hours==null?undefined:at(hours),updatedAt:at(0),source:"defect-log",...extra};
};
test("every fault Quick List narrows the matching open repair lines, not the bus's unrelated activity or updatedAt",()=>{
 assert.equal(QUICK_FILTERS.find(x=>x.key==="check-engine").label,"Check Engine Light");
 assert.deepEqual(QUICK_FILTERS.filter(x=>quickFilterUsesRepairDate(x.key)).map(x=>x.key),Object.keys(cases));
 for(const [key,[,,flag]] of Object.entries(cases)){
  const bus={id:"mixed",n:"99001",defects:[make(key,"RECENT",20),make(key,"STALE",200),make(key,"EXACT48",48),make(key,"OLD48",48.01),make(key,"FIXED",1,{state:"completed"}),make(key,"UNDATED",null)]};
  const older={id:"older",n:"99002",defects:[make(key,"STALE-ONLY",300),{id:"unrelated",category:"Bodywork",issue:"Glass cracked",state:"open",operability:"service",createdAt:at(1)}],...(flag?{[flag]:true}:{})};
  const newer={id:"week",n:"99003",defects:[make(key,"FIVE-DAYS",120,{reportedBy:"ZZ",source:"down-sheet"})]};
  const flagOnly={id:"legacy",n:"99004",pendingRepair:cases[key][1],...(flag?{[flag]:true}:{})};
  const buses=[bus,older,newer,flagOnly];
  const opts={now,maxAgeMinutes:timeWindowMinutes("48h")};
  assert.equal(busLoggedMinutes(quickFilterDefects(older,key,now),new Date(now)),300*60,key);
  assert.deepEqual(quickFilterBusIds(buses,key,now,opts),["mixed"],key);
  assert.deepEqual(quickFilterDefects(bus,key,now,opts).map(d=>d.id),["RECENT","EXACT48"],key);
  assert.deepEqual(quickFilterBusIds(buses,key,now,{maxAgeMinutes:timeWindowMinutes("7d")}),["mixed","week"],key);
  assert.ok(quickFilterBusIds(buses,key,now).includes("legacy"),key+" preserves undated legacy ALL");
  const text=quickFilterShareText("Recent (LAST 48H)",[bus],key,opts);
  const html=quickFilterShareHtml("Recent (LAST 48H)",[bus],key,now,opts);
  for(const out of [text,html]){
   assert.match(out,/LAST 48H/);
   assert.match(out,/RECENT/);
   assert.match(out,/EXACT48/);
   assert.doesNotMatch(out,/STALE|OLD48|FIXED|UNDATED/);
  }
 }
});
test("48H is exact, available only in the extended repair choices, and shares name the window",()=>{
 assert.equal(timeWindowMinutes("48h"),2880);
 assert.equal(timeWindowLabel("48h"),"LAST 48H");
 assert.equal(withinTimeWindow(2880,"48h"),true);
 assert.equal(withinTimeWindow(2880.01,"48h"),false);
 assert.equal(withinTimeWindow(null,"48h"),false);
 assert.equal(TIME_WINDOWS.some(x=>x.key==="48h"),false);
 assert.deepEqual(REPAIR_TIME_WINDOWS.map(x=>x.key),["all","1h","4h","8h","24h","48h","3d","7d"]);
 assert.deepEqual(REPAIR_TIME_WINDOWS_WITH_SHIFT.map(x=>x.key),["all","shift","1h","4h","8h","24h","48h","3d","7d"]);
 for(const key of ["logged","road-call","servicing","not-duplicated","deferred","down-sheet-recommended",null])assert.equal(quickFilterUsesRepairDate(key),false,key);
});
