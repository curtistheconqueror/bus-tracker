import assert from "node:assert/strict";
import test from "node:test";
import {REPAIR_OPTIONS} from "../src/lib/defects/repair-catalog.ts";
import {DAMAGE_VIEWS,DAMAGE_VIEW_IDS,appendDamageLocation,damageLocationLabel,detailsWithDamageLocation,showExteriorDamageMap,splitDamageLocation} from "../src/lib/defects/bodywork-location.ts";
import {defectLogPayload,defectRow,normalizeCloudConfig} from "../src/lib/cloud/cloud-sync.ts";
import {recentDefectDuplicate,saveDefectLogRecord} from "../src/lib/defects/defect-log-sync.ts";

test("the four map views expose 18 unique, valid round-trip labels",()=>{
 assert.deepEqual(DAMAGE_VIEW_IDS.map(key=>DAMAGE_VIEWS[key].points.length),[4,4,5,5]);
 const all=DAMAGE_VIEW_IDS.flatMap(view=>DAMAGE_VIEWS[view].points.map((_,i)=>damageLocationLabel(view,i)));
 assert.equal(new Set(all).size,18);
 for(const location of all){
  const notes="First note\n• Second note";
  assert.deepEqual(splitDamageLocation(appendDamageLocation(notes,location),location),{notes,location});
 }
 assert.equal(damageLocationLabel("curb",99),"");
});

test("location is optional, removable, and does not consume unrelated free text",()=>{
 const notes="Reported by operator\nDamage location: by left front tire";
 assert.deepEqual(splitDamageLocation(notes),{notes,location:""});
 assert.equal(appendDamageLocation(notes,""),notes);
 assert.equal(appendDamageLocation(notes,"unknown"),notes);
 const old=appendDamageLocation(notes,"Front · Windshield");
 const updated=appendDamageLocation(splitDamageLocation(old,"Front · Windshield").notes,"Rear · Engine access panel");
 assert.equal(updated,notes+"\nDamage location: Rear · Engine access panel");
 assert.equal(appendDamageLocation(splitDamageLocation(updated,"Rear · Engine access panel").notes,""),notes);
});

test("every Bodywork choice remains available; interior and other categories do not show the exterior map",()=>{
 assert.equal(REPAIR_OPTIONS.Bodywork.length,21);
 assert.deepEqual(REPAIR_OPTIONS.Bodywork.slice(0,2),["Exterior damage","Interior damage"]);
 for(const issue of ["","Exterior damage","Accident damage","Bumper","Paint","Body panel"])assert.ok(showExteriorDamageMap("Bodywork",issue),issue);
 for(const issue of ["Interior damage","Interior body repair","Passenger seat - damaged","Interior advertising panel / ad card rack - loose or hanging (R/S)","IBS screen pole - broken","Front door not mounted to floor","Front door can't mount to floor"])assert.equal(showExteriorDamageMap("Bodywork",issue),false,issue);
 assert.equal(showExteriorDamageMap("Brakes",""),false);
});

test("ordinary Defect Log saves and edits carry the marked zone without replacing notes",()=>{
 const time="2026-12-01T22:00:00.000Z",details=appendDamageLocation("Glass cracked near lower edge.","Front · Windshield");
 const defect={id:"d1",category:"Bodywork",issue:"Exterior damage",state:"open",details,damageLocation:"Front · Windshield",operability:"service",source:"defect-log",createdAt:time,updatedAt:time};
 const saved=saveDefectLogRecord([{id:"b1",n:"99999",l:"bay-12",s:"service",defects:[]}],[],"b1",defect,false,time);
 assert.equal(saved.error,null);
 assert.equal(saved.fleet[0].defects[0].details,details);
 const stored=saved.fleet[0].defects[0];
 const reloaded=splitDamageLocation(stored.details,stored.damageLocation);
 const corrected=appendDamageLocation(reloaded.notes,"Front · Destination sign");
 const edited=saveDefectLogRecord(saved.fleet,saved.downEntries,"b1",{...stored,details:corrected,damageLocation:"Front · Destination sign"},false,"2026-12-01T22:01:00.000Z");
 assert.equal(edited.error,null);
 assert.equal(edited.fleet[0].defects.length,1);
 assert.equal(edited.fleet[0].defects[0].details,corrected);
});

test("free text is intact unless the record explicitly identifies a generated location",()=>{
 const notes="Damage location: Front · Windshield";
 assert.deepEqual(splitDamageLocation(notes),{notes,location:""});
 assert.deepEqual(splitDamageLocation(notes,"Rear · Rear bumper"),{notes,location:""});
 assert.deepEqual(detailsWithDamageLocation("Bodywork","Interior damage",notes,"Front · Windshield"),{details:notes,damageLocation:undefined});
});

test("both common save and repeat lookup distinguish two marked zones but not unknown or matching ones",()=>{
 const time="2026-12-01T22:00:00.000Z",category="Bodywork",issue="Exterior damage";
 const make=(id,zone)=>({id,category,issue,operability:"service",state:"open",createdAt:time,...detailsWithDamageLocation(category,issue,"A note",zone)});
 const first=make("front","Front · Windshield"),same=make("same","Front · Windshield"),other=make("rear","Rear · Rear bumper"),unknown=make("unknown","");
 const bus={id:"bus",n:"99999",l:"bay-12",s:"service",defects:[first]};
 assert.equal(recentDefectDuplicate(bus,same,time)?.id,"front");
 assert.equal(recentDefectDuplicate(bus,unknown,time)?.id,"front");
 assert.equal(recentDefectDuplicate(bus,other,time),null);
 assert.equal(saveDefectLogRecord([bus],[],bus.id,same,false,time).error,"recent-duplicate");
 const saved=saveDefectLogRecord([bus],[],bus.id,other,false,time);
 assert.equal(saved.error,null);assert.equal(saved.fleet[0].defects.length,2);
 const edited=saveDefectLogRecord(saved.fleet,[],bus.id,{...saved.fleet[0].defects[1],issue:"Interior damage",details:"Preserved note",damageLocation:undefined},false,time);
 assert.equal(edited.error,null);assert.equal(edited.fleet[0].defects[1].damageLocation,undefined);
 assert.equal(edited.fleet[0].defects[1].details,"Preserved note");
});

test("Shop Cloud retains map provenance through its existing detail blob",()=>{
 const now="2026-12-01T22:00:00.000Z",config=normalizeCloudConfig({url:"https://demo.supabase.co",anonKey:"k".repeat(50),email:"test@example.com",initials:"ts",deviceLabel:"test"});
 const category="Bodywork",issue="Exterior damage",location="Rear · Rear bumper",notes="Scraped";
 const record={id:"cloud-damage",category,issue,state:"open",operability:"service",createdAt:now,...detailsWithDamageLocation(category,issue,notes,location)};
 const row=defectRow(record,"99999",config,now);
 assert.equal(row.detail.damageLocation,location);
 const fromCloud=defectLogPayload([row],now).buses[0].defects[0];
 assert.deepEqual(splitDamageLocation(fromCloud.details,fromCloud.damageLocation),{notes,location});
});

test("edits may clear or keep their location; new or moved reports and changed known zones still check repeats",()=>{
 const time="2026-12-01T22:00:00.000Z",category="Bodywork",issue="Exterior damage";
 const make=(id,zone)=>({id,category,issue,operability:"service",state:"open",createdAt:time,...detailsWithDamageLocation(category,issue,"A note",zone)});
 const front=make("front","Front · Windshield"),rear=make("rear","Rear · Rear bumper"),cleared=make("front","");
 const bus={id:"bus",n:"99999",l:"bay-12",s:"service",defects:[front,rear]};
 assert.equal(recentDefectDuplicate(bus,cleared,time),null);
 const saved=saveDefectLogRecord([bus],[],bus.id,cleared,false,time);
 assert.equal(saved.error,null);assert.equal(saved.fleet[0].defects[0].damageLocation,undefined);
 assert.equal(saved.fleet[0].defects[0].details,"A note");
 assert.equal(saveDefectLogRecord(saved.fleet,[],bus.id,{...rear,state:"completed"},false,time).error,null);
 assert.equal(saveDefectLogRecord([bus],[],bus.id,make("new",""),false,time).error,"recent-duplicate");
 assert.equal(saveDefectLogRecord([bus],[],bus.id,make("front","Rear · Rear bumper"),false,time).error,"recent-duplicate");
 const another={...bus,id:"another",n:"99998",defects:[{...rear,id:"existing-here"}]};
 assert.equal(saveDefectLogRecord([bus,another],[],another.id,cleared,false,time).error,"recent-duplicate");
});
