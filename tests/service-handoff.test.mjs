import test from "node:test";
import assert from "node:assert/strict";
import {SERVICE_HANDOFF_ISSUES,SERVICE_HANDOFF_CATEGORY,SERVICE_HANDOFF_MS,isServiceHandoff,isExpiredServiceHandoff,serviceHandoffExpiry} from "../src/lib/defects/service-handoff.ts";
import {defaultDefectOperability,normalizeDefects} from "../src/lib/defects/repair-catalog.ts";
import {activeDefectLogCount,activeDefectLogRecords,expiredServiceHandoffRecords,defectLogRecords,recentDefectDuplicate,saveDefectLogRecord} from "../src/lib/defects/defect-log-sync.ts";
import {quickFilterBusIds,quickFilterDefects} from "../src/lib/defects/quick-filters.ts";
import {quickFilterShareText,quickFilterShareHtml} from "../src/lib/defects/quick-filter-share.ts";
import {mergeDuplicateDefects} from "../src/lib/defects/duplicate-defects.ts";
const start=Date.parse("2026-12-25T23:30:00-06:00"),stamp=(time)=>new Date(time).toISOString(),end=start+SERVICE_HANDOFF_MS;
const issue=SERVICE_HANDOFF_ISSUES[2];
const handoff=(overrides={})=>({id:"clean1",category:SERVICE_HANDOFF_CATEGORY,issue,details:"Vomit on front glass",operability:"down",state:"open",source:"defect-log",createdAt:stamp(start),updatedAt:stamp(start),...overrides});
const bus=(defects)=>({id:"bus1",n:"20502",l:"bay-12",s:"out",defects,pendingRepair:""});
test("new cleaning options keep historical cleaning and HAZMAT records permanent",()=>{
 assert.deepEqual(SERVICE_HANDOFF_ISSUES.map(x=>defaultDefectOperability(SERVICE_HANDOFF_CATEGORY,x)),["service","down","down"]);
 assert.equal(isServiceHandoff(handoff()),true);
 for(const other of ["Scheduled Cleaning","Cleaning Required","Biohazard - blood, vomit or faeces (HAZMAT)"])assert.equal(isExpiredServiceHandoff(handoff({issue:other}),end),false);
 assert.equal(isExpiredServiceHandoff(handoff({source:"down-sheet"}),end),false);
 assert.equal(isExpiredServiceHandoff(handoff({category:"Miscellaneous"}),end),false);
 assert.equal(isExpiredServiceHandoff(handoff({createdAt:"invalid"}),end),false);
 assert.equal(serviceHandoffExpiry(handoff({createdAt:undefined})),null);
});
test("expiry uses immutable original report time, exact 24h, and never marks fixed or changes bus status",()=>{
 const record=handoff({updatedAt:stamp(end-1)}), mechanical=handoff({id:"engine",category:"Engine",issue:"Check engine light"});
 const existing=bus([record,mechanical]),original=structuredClone(existing);
 const rows=defectLogRecords([existing],[]);
 assert.deepEqual(activeDefectLogRecords(rows,end-1).map(r=>r.defect.id).sort(),["clean1","engine"]);
 assert.deepEqual(activeDefectLogRecords(rows,end).map(r=>r.defect.id),["engine"]);
 assert.deepEqual(expiredServiceHandoffRecords(rows,end).map(r=>r.defect.id),["clean1"]);
 assert.equal(activeDefectLogCount([existing],end),1);
 assert.deepEqual(existing,original);
 assert.equal(existing.s,"out");
 assert.equal(existing.defects[0].state,"open");
 assert.equal(expiredServiceHandoffRecords(defectLogRecords([bus([handoff({state:"completed"})])],[]),end).length,0);
});
test("servicer-only share contains only unexpired handoffs, including mixed buses, and ordinary share also expires",()=>{
 const mixed=bus([handoff(),handoff({id:"engine",category:"Engine",issue:"Check engine light",details:"Engine runs rough"})]);
 const fresh=stamp(end-1),expired=stamp(end);
 assert.deepEqual(quickFilterBusIds([mixed],"servicing",fresh),["bus1"]);
 assert.deepEqual(quickFilterBusIds([mixed],"servicing",expired),[]);
 assert.deepEqual(quickFilterDefects(mixed,"logged",expired).map(x=>x.id),["engine"]);
 const shared=quickFilterShareText("Servicing",[mixed],"servicing",{now:fresh});
 assert.match(shared,/20502/);assert.match(shared,/Vomit on front glass/);assert.doesNotMatch(shared,/Engine runs rough/);
 assert.match(quickFilterShareHtml("Servicing",[mixed],"servicing",fresh,{now:fresh}),/Vomit on front glass/);
});
test("fresh recurrence is allowed after expiry, archived report can be reviewed, merge cleanup cannot fold recurring handoffs",()=>{
 const old=handoff(),fresh=handoff({id:"clean2",createdAt:stamp(end-10000)});
 assert.equal(recentDefectDuplicate(bus([old]),fresh,stamp(end-1))?.id,"clean1");
 assert.equal(recentDefectDuplicate(bus([old]),fresh,stamp(end)),null);
 const saved=saveDefectLogRecord([bus([old])],[],"bus1",fresh,false,stamp(end));
 assert.equal(saved.error,null);
 const records=normalizeDefects(saved.fleet[0].defects);
 assert.equal(records.find(x=>x.id==="clean2").createdAt,stamp(end));
 assert.equal(records.find(x=>x.id==="clean1").createdAt,stamp(start));
 assert.equal(recentDefectDuplicate(saved.fleet[0],old,stamp(end+1)),null);
 assert.equal(mergeDuplicateDefects(saved.fleet,[],stamp(end+1)).removed,0);
 const edit=saveDefectLogRecord(saved.fleet,[],"bus1",{...records[1],details:"A later note"},false,stamp(end+100));
 assert.equal(edit.error,null);
 assert.equal(edit.fleet[0].defects.find(x=>x.id==="clean2").createdAt,stamp(end));
});

test("routine handoff never releases a bus already held; detailing and biohazard can hold it",()=>{
 const base={...bus([]),l:"road-1",s:"out"};
 const routine=handoff({issue:SERVICE_HANDOFF_ISSUES[0],operability:"service"});
 const saved=saveDefectLogRecord([base],[],"bus1",routine,false,stamp(start));
 assert.equal(saved.fleet[0].s,"out");
 const inService={...base,s:"service"};
 const routineInService=saveDefectLogRecord([inService],[],"bus1",routine,false,stamp(start));
 assert.equal(routineInService.fleet[0].s,"service");
 const unsafe=saveDefectLogRecord([inService],[],"bus1",handoff(),false,stamp(start));
 assert.equal(unsafe.fleet[0].s,"out");
});

test("Quick Search finds spoken descriptions of bodily fluids and cleaning work",async()=>{
 const {searchCatalog}=await import("../src/lib/defects/defect-search.ts");
 for(const query of ["throw up","urine","vomit","bodily fluids"]){
  assert.ok(searchCatalog(query).some(row=>row.value===issue),query);
 }
 assert.ok(searchCatalog("mop").some(row=>row.value===SERVICE_HANDOFF_ISSUES[0]));
 assert.ok(searchCatalog("deep cleaning").some(row=>row.value===SERVICE_HANDOFF_ISSUES[1]));
});

test("operator-tagged temporary report expires at 24h without changing ordinary seven-day lookup",async()=>{
 const {serializeFleetPayload}=await import("../src/lib/storage/storage.ts");
 const {localTaggedOperatorObservations,searchTaggedObservations}=await import("../src/lib/operator-reporting/maintenance-lookup.ts");
 const tag={"operator-reported":{at:stamp(start)}};
 const both=bus([handoff({workStates:tag}),handoff({id:"normal",category:"Engine",issue:"Check engine light",workStates:tag})]);
 const stored=serializeFleetPayload([both]);
 const before=localTaggedOperatorObservations(stored,end-1);
 assert.equal(before.length,2);
 assert.deepEqual(searchTaggedObservations(before,"20502",end).map(r=>r.id),["20502:normal"]);
 assert.deepEqual(localTaggedOperatorObservations(stored,end).map(r=>r.id),["20502:normal"]);
});
