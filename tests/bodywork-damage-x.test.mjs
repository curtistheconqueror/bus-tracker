import test from "node:test";
import assert from "node:assert/strict";
import {damageViewBox,legacyDamageMark,makeDamageMark,nudgeDamageMark,readDamageMark,storedDamageMark,withDamageMark} from "../src/lib/defects/bodywork-location.ts";
import {recentDefectDuplicate,saveDefectLogRecord} from "../src/lib/defects/defect-log-sync.ts";
import {defectLogPayload,defectRow,normalizeCloudConfig} from "../src/lib/cloud/cloud-sync.ts";

const time="2026-12-01T22:00:00.000Z",category="Bodywork",issue="Exterior damage";
const make=(id,mark,details="A shop note")=>({id,category,issue,state:"open",operability:"service",createdAt:time,...withDamageMark(category,issue,details,"",mark)});
const base={id:"bus",n:"99999",l:"bay-12",s:"service",defects:[]};

test("freeform marks store SVG coordinates for all four views and reject malformed or out-of-frame values",()=>{
 for(const view of ["curb","road","front","rear"]){
  const mark=makeDamageMark(view,233.287,84.569);
  assert.deepEqual(readDamageMark(mark),{view,x:233.3,y:84.6});
  assert.equal(nudgeDamageMark(view,mark,3,0).x,236.3);
  assert.ok(damageViewBox(view));
 }
 for(const invalid of [null,{view:"constructor",x:220,y:90},{view:{toString:null},x:220,y:90},{view:23,x:220,y:90},{view:"front",x:30,y:88},{view:"curb",x:120,y:NaN},{view:"rear",x:"220",y:90},{view:"road",x:4,y:209}])
  assert.equal(readDamageMark(invalid),undefined);
});

test("round trips an X with no location text; clearing it does not change the notes",()=>{
 const front=make("front",makeDamageMark("front",233,84));
 const saved=saveDefectLogRecord([base],[],base.id,front,false,time);
 assert.equal(saved.error,null);
 const stored=saved.fleet[0].defects[0];
 assert.equal(stored.details,"A shop note");
 assert.deepEqual(storedDamageMark(stored),{view:"front",x:233,y:84});
 const config=normalizeCloudConfig({url:"https://demo.supabase.co",anonKey:"k".repeat(50),email:"test@example.com",initials:"ts",deviceLabel:"test"});
 const fromCloud=defectLogPayload([defectRow(stored,base.n,config,time)],time).buses[0].defects[0];
 assert.deepEqual(storedDamageMark(fromCloud),storedDamageMark(stored));
 const clear=saveDefectLogRecord(saved.fleet,[],base.id,make("front",undefined),false,time);
 assert.equal(clear.error,null);
 assert.equal(storedDamageMark(clear.fleet[0].defects[0]),undefined);
 assert.equal(clear.fleet[0].defects[0].details,"A shop note");
});

test("legacy named spots still show an X and match nearby taps, not different panels",()=>{
 const legacy={...make("old",undefined),...withDamageMark(category,issue,"A shop note","Front · Windshield")};
 const mark=legacyDamageMark("Front · Windshield"),bus={...base,defects:[legacy]};
 assert.deepEqual(storedDamageMark(legacy),mark);
 assert.match(legacy.details,/Damage location: Front · Windshield$/);
 assert.equal(recentDefectDuplicate(bus,make("near",{...mark,x:mark.x+2}),time)?.id,"old");
 assert.equal(recentDefectDuplicate(bus,make("far",{...mark,x:mark.x-55}),time),null);
 assert.equal(recentDefectDuplicate(bus,make("rear",{...mark,view:"rear"}),time),null);
 assert.equal(recentDefectDuplicate(bus,make("no-x"),time)?.id,"old");
 assert.equal(withDamageMark(category,"Interior damage","A shop note","",mark).damageMark,undefined);
});


test("keyboard nudges reach the bumpers and preserve the orthogonal axis",()=>{
 const bumper=legacyDamageMark("Front · Front bumper");
 assert.equal(bumper.y,170);
 assert.deepEqual(nudgeDamageMark("front",bumper,3,0),{...bumper,x:bumper.x+3});
 const tire={view:"road",x:100,y:161};
 assert.deepEqual(nudgeDamageMark("road",tire,3,0),{...tire,x:103});
 assert.equal(nudgeDamageMark("rear",{view:"rear",x:220,y:157},0,15).y,172);
});

test("a named location written by an old client takes precedence over stale coordinate data",()=>{
 const old={...make("old",makeDamageMark("curb",240,86)),...{details:"A shop note\nDamage location: Front · Windshield",damageLocation:"Front · Windshield"}};
 assert.deepEqual(storedDamageMark(old),legacyDamageMark("Front · Windshield"));
 assert.deepEqual(storedDamageMark({...old,damageMark:{view:{toString:null},x:220,y:90}}),legacyDamageMark("Front · Windshield"));
});
