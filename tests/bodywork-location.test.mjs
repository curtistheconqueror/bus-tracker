import assert from "node:assert/strict";
import test from "node:test";
import {REPAIR_OPTIONS} from "../src/lib/defects/repair-catalog.ts";
import {DAMAGE_VIEWS,DAMAGE_VIEW_IDS,appendDamageLocation,damageLocationLabel,showExteriorDamageMap,splitDamageLocation} from "../src/lib/defects/bodywork-location.ts";
import {saveDefectLogRecord} from "../src/lib/defects/defect-log-sync.ts";

test("the four map views expose 18 unique, valid round-trip labels",()=>{
 assert.deepEqual(DAMAGE_VIEW_IDS.map(key=>DAMAGE_VIEWS[key].points.length),[4,4,5,5]);
 const all=DAMAGE_VIEW_IDS.flatMap(view=>DAMAGE_VIEWS[view].points.map((_,i)=>damageLocationLabel(view,i)));
 assert.equal(new Set(all).size,18);
 for(const location of all){
  const notes="First note\n• Second note";
  assert.deepEqual(splitDamageLocation(appendDamageLocation(notes,location)),{notes,location});
 }
 assert.equal(damageLocationLabel("curb",99),"");
});

test("location is optional, removable, and does not consume unrelated free text",()=>{
 const notes="Reported by operator\nDamage location: by left front tire";
 assert.deepEqual(splitDamageLocation(notes),{notes,location:""});
 assert.equal(appendDamageLocation(notes,""),notes);
 assert.equal(appendDamageLocation(notes,"unknown"),notes);
 const old=appendDamageLocation(notes,"Front · Windshield");
 const updated=appendDamageLocation(splitDamageLocation(old).notes,"Rear · Engine access panel");
 assert.equal(updated,notes+"\nDamage location: Rear · Engine access panel");
 assert.equal(appendDamageLocation(splitDamageLocation(updated).notes,""),notes);
});

test("every Bodywork choice remains available; interior and other categories do not show the exterior map",()=>{
 assert.equal(REPAIR_OPTIONS.Bodywork.length,19);
 assert.deepEqual(REPAIR_OPTIONS.Bodywork.slice(0,2),["Exterior damage","Interior damage"]);
 for(const issue of ["","Exterior damage","Accident damage","Bumper","Paint","Body panel"])assert.ok(showExteriorDamageMap("Bodywork",issue),issue);
 for(const issue of ["Interior damage","Interior body repair","Passenger seat - damaged","Interior advertising panel / ad card rack - loose or hanging (R/S)","IBS screen pole - broken"])assert.equal(showExteriorDamageMap("Bodywork",issue),false,issue);
 assert.equal(showExteriorDamageMap("Brakes",""),false);
});

test("ordinary Defect Log saves and edits carry the marked zone without replacing notes",()=>{
 const time="2026-12-01T22:00:00.000Z",details=appendDamageLocation("Glass cracked near lower edge.","Front · Windshield");
 const defect={id:"d1",category:"Bodywork",issue:"Exterior damage",state:"open",details,operability:"service",source:"defect-log",createdAt:time,updatedAt:time};
 const saved=saveDefectLogRecord([{id:"b1",n:"99999",l:"bay-12",s:"service",defects:[]}],[],"b1",defect,false,time);
 assert.equal(saved.error,null);
 assert.equal(saved.fleet[0].defects[0].details,details);
 const reloaded=splitDamageLocation(saved.fleet[0].defects[0].details);
 const corrected=appendDamageLocation(reloaded.notes,"Front · Destination sign");
 const edited=saveDefectLogRecord(saved.fleet,saved.downEntries,"b1",{...defect,details:corrected},false,"2026-12-01T22:01:00.000Z");
 assert.equal(edited.error,null);
 assert.equal(edited.fleet[0].defects.length,1);
 assert.equal(edited.fleet[0].defects[0].details,corrected);
});
