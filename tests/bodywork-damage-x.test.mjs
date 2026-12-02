import test from "node:test";
import assert from "node:assert/strict";
import {MAX_DAMAGE_MARKS,damageMapRevision,damageViewBox,legacyDamageMark,makeDamageMark,nudgeDamageMark,readDamageMark,readDamageMarks,storedDamageMark,storedDamageMarks,withDamageMark,withDamageMarks} from "../src/lib/defects/bodywork-location.ts";
import {canUndoSavedDefect,recentDefectDuplicate,saveDefectLogRecord} from "../src/lib/defects/defect-log-sync.ts";
import {mergeDefectLog} from "../src/lib/storage/section-transfer.ts";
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
 const clear=saveDefectLogRecord(saved.fleet,[],base.id,{...make("front",undefined),damageMapEditedAt:stored.damageMapEditedAt},false,time);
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

test("a multi-mark report retains more than ten distinct Xs and no typed locations",()=>{
 const marks=Array.from({length:12},(_,i)=>makeDamageMark(i<7?"curb":"road",70+i*16,84));
 const defect={...make("multi",undefined),...withDamageMarks(category,issue,"A shop note","",marks)};
 const saved=saveDefectLogRecord([base],[],base.id,defect,false,time);
 assert.equal(saved.error,null);
 const record=saved.fleet[0].defects[0];
 assert.equal(record.details,"A shop note");
 assert.deepEqual(storedDamageMarks(record),marks);
 const config=normalizeCloudConfig({url:"https://demo.supabase.co",anonKey:"k".repeat(50),email:"test@example.com",initials:"ts",deviceLabel:"test"});
 const fromCloud=defectLogPayload([defectRow(record,base.n,config,time)],time).buses[0].defects[0];
 assert.deepEqual(storedDamageMarks(fromCloud),marks);
 assert.deepEqual(storedDamageMarks({...fromCloud,damageMark:undefined}),marks.slice(0,-1));
 const replacement=makeDamageMark("rear",220,100);
 const editedBy226={...fromCloud,damageMark:replacement};
 const reconciled=[...marks.slice(0,-1),replacement];
 assert.deepEqual(storedDamageMarks(editedBy226),reconciled);
 const collided={...fromCloud,damageMark:marks[0]};
 assert.deepEqual(storedDamageMarks(collided),[...marks.slice(1,-1),marks[0]]);
 const collisionSaved=saveDefectLogRecord(saved.fleet,[],base.id,collided,false,time);
 assert.equal(collisionSaved.error,null);
 assert.deepEqual(collisionSaved.fleet[0].defects[0].damageMark,marks[0]);
 const resaved=saveDefectLogRecord(saved.fleet,[],base.id,editedBy226,false,time);
 assert.equal(resaved.error,null);
 assert.deepEqual(resaved.fleet[0].defects[0].damageMarks,reconciled);
 const cleared=saveDefectLogRecord(saved.fleet,[],base.id,{...make("multi",undefined),damageMapEditedAt:record.damageMapEditedAt},false,time);
 assert.equal(cleared.error,null);
 assert.deepEqual(storedDamageMarks(cleared.fleet[0].defects[0]),[]);
 assert.equal(cleared.fleet[0].defects[0].damageMarks,undefined);
});

test("known extra areas are not rejected as a repeat, but a recorded subset still is",()=>{
 const a=makeDamageMark("curb",91,88),b=makeDamageMark("front",219,90),c=makeDamageMark("rear",220,100);
 const create=(id,marks)=>({...make(id,undefined),...withDamageMarks(category,issue,"A shop note","",marks)});
 const bus={...base,defects:[create("old",[a,b])]};
 assert.equal(recentDefectDuplicate(bus,create("subset",[b]),time)?.id,"old");
 assert.equal(recentDefectDuplicate(bus,create("has-extra",[a,b,c]),time),null);
 assert.equal(recentDefectDuplicate(bus,create("unknown",[]),time)?.id,"old");
 assert.equal(saveDefectLogRecord([bus],[],base.id,create("old",[b]),false,time).error,null);
 assert.deepEqual(readDamageMarks([a,null,a,{view:{toString:null},x:1,y:2},b]),[a,b]);
});

test("maximum-size records preserve every mark and oversized imported arrays are never scanned",()=>{
 const marks=Array.from({length:MAX_DAMAGE_MARKS},(_,i)=>makeDamageMark("curb",35+i,84));
 const atLimit={...make("limit",undefined),...withDamageMarks(category,issue,"A shop note","",marks)};
 assert.deepEqual(storedDamageMarks(atLimit),marks);
 const oversized=Array(MAX_DAMAGE_MARKS+1).fill(marks[0]);
 Object.defineProperty(oversized,0,{get(){throw new Error("read an oversized array entry")}});
 assert.deepEqual(storedDamageMarks({...atLimit,damageMarks:oversized}),[marks.at(-1)]);
 assert.deepEqual(readDamageMarks(oversized),[]);
 assert.deepEqual(storedDamageMarks({...atLimit,damageMarks:[marks[0],null,marks.at(-1)]}),[marks.at(-1)]);
});

test("stale drafts, transfers and cloud snapshots cannot replace a newer mark edit or clear",()=>{
 const a=makeDamageMark("front",210,90),b=makeDamageMark("rear",221,100);
 const create={...make("race",undefined),...withDamageMarks(category,issue,"Original note","",[a,b])};
 const first=saveDefectLogRecord([base],[],base.id,create,false,time);
 const observed=first.fleet[0].defects[0];
 const notesOnly=saveDefectLogRecord(first.fleet,[],base.id,{...observed,details:"Note update"},false,"2026-12-01T22:05:00.000Z");
 assert.equal(notesOnly.fleet[0].defects[0].damageMapEditedAt,observed.damageMapEditedAt);
 const clear=saveDefectLogRecord(notesOnly.fleet,[],base.id,{...observed,...withDamageMarks(category,issue,"Clear all","",[])},false,"2026-12-01T22:06:00.000Z");
 assert.equal(clear.error,null);
 const cleared=clear.fleet[0].defects[0];
 assert.ok(cleared.damageMapEditedAt>observed.damageMapEditedAt);
 assert.deepEqual(storedDamageMarks(cleared),[]);
 const refused=saveDefectLogRecord(clear.fleet,[],base.id,{...observed,details:"Stale draft"},false,"2026-12-01T22:07:00.000Z");
 assert.equal(refused.error,"stale-damage-map");
 assert.equal(refused.fleet,clear.fleet);
 const config=normalizeCloudConfig({url:"https://demo.supabase.co",anonKey:"k".repeat(50),email:"test@example.com",initials:"ts",deviceLabel:"test"});
 const staleLegacy={...observed,details:"Old client can still edit notes",damageMapEditedAt:undefined,updatedAt:"2026-12-01T22:15:00.000Z"};
 const staleCloud=defectLogPayload([defectRow(staleLegacy,base.n,config,time)],time);
 const fromCloud=mergeDefectLog(clear.fleet,staleCloud).buses[0].defects[0];
 assert.equal(fromCloud.details,staleLegacy.details);
 assert.equal(fromCloud.damageMapEditedAt,cleared.damageMapEditedAt);
 assert.deepEqual(storedDamageMarks(fromCloud),[]);
 const transfer=defectLogPayload([defectRow(cleared,base.n,config,time)],time);
 assert.deepEqual(storedDamageMarks(mergeDefectLog(first.fleet,transfer).buses[0].defects[0]),[]);
 const sameClock=mergeDefectLog(first.fleet,{buses:[{n:base.n,defects:[{...observed,damageMark:a,damageMarks:undefined}]}]}).buses[0].defects[0];
 assert.deepEqual(storedDamageMarks(sameClock),[a,b]);
});


test("same-clock edits converge; stale notes survive, stale map edits do not",()=>{
 const a=makeDamageMark("front",210,90),b=makeDamageMark("rear",221,100);
 const map=(defect,marks,notes)=>({...defect,...withDamageMarks(category,issue,notes,"",marks)});
 const create=make("race",undefined);
 const baseline=saveDefectLogRecord([base],[],base.id,create,false,time).fleet;
 const original=baseline[0].defects[0];
 const savedA=saveDefectLogRecord(baseline,[],base.id,map(original,[a],"A"),false,time).fleet;
 const savedB=saveDefectLogRecord(baseline,[],base.id,map(original,[b],"B"),false,time).fleet;
 const x=savedA[0].defects[0],y=savedB[0].defects[0];
 assert.equal(x.damageMapEditedAt.slice(0,16),y.damageMapEditedAt.slice(0,16));
 assert.notEqual(x.damageMapEditedAt,y.damageMapEditedAt);
 const transfer=defects=>({buses:[{n:base.n,defects}]});
 const receivedA=mergeDefectLog(savedA,transfer([y])).buses[0].defects[0];
 const receivedB=mergeDefectLog(savedB,transfer([x])).buses[0].defects[0];
 assert.equal(receivedA.damageMapEditedAt,receivedB.damageMapEditedAt);
 assert.deepEqual(storedDamageMarks(receivedA),storedDamageMarks(receivedB));
 const notes=saveDefectLogRecord(savedA,[],base.id,{...original,details:"My note"},false,time,original);
 assert.equal(notes.error,null);
 assert.equal(notes.fleet[0].defects[0].details,"My note");
 assert.deepEqual(storedDamageMarks(notes.fleet[0].defects[0]),[a]);
 const change=saveDefectLogRecord(savedA,[],base.id,map(original,[b],"My note"),false,time,original);
 assert.equal(change.error,"stale-damage-map");
 assert.equal(damageMapRevision("1796162400000"),"");
 assert.equal(damageMapRevision("9999999999999999-"+"f".repeat(32)),"");
});

test("draft Undo is not offered after saving marks; ordinary defect history is unchanged",()=>{
 const a=makeDamageMark("front",210,90);
 const entered=saveDefectLogRecord([base],[],base.id,make("edit",a),false,time).fleet;
 const saved=entered[0].defects[0];
 assert.equal(canUndoSavedDefect(undefined,saved),false);
 const clear=saveDefectLogRecord(entered,[],base.id,{...saved,damageMark:undefined},false,time).fleet[0].defects[0];
 assert.equal(canUndoSavedDefect(saved,clear),false);
 const ordinary=saveDefectLogRecord(entered,[],base.id,{...saved,details:"Notes only"},false,time).fleet[0].defects[0];
 assert.equal(canUndoSavedDefect(saved,ordinary),true);
 assert.equal(canUndoSavedDefect(undefined,make("normal",undefined)),true);
});

test("Shop Cloud reports a replaced map and does not discard local edits made while sending",async()=>{
 const {confirmShopCloudMaps}=await import("../src/lib/cloud/cloud-client.ts");
 const {applyMapReadbacks}=await import("../src/lib/cloud/cloud-live.ts");
 const {serializeFleetPayload,FLEET_STORAGE_KEY}=await import("../src/lib/storage/storage.ts");
 const {memoryStorage}=await import("./helpers/setup.mjs");
 const config=normalizeCloudConfig({url:"https://demo.supabase.co",anonKey:"k".repeat(50),email:"test@example.com",initials:"ts",deviceLabel:"test"});
 const a=makeDamageMark("front",210,90),b=makeDamageMark("rear",221,100);
 const submitted=saveDefectLogRecord([base],[],base.id,make("roundtrip",a),false,time).fleet[0].defects[0];
 const accepted={...submitted,damageMark:b,details:"Other writer's note"};
 const row=defectRow(submitted,base.n,config,time),selected=defectRow(accepted,base.n,config,time);
 const connection=result=>({from(table){
  assert.equal(table,"bus_defects");
  return {select(){return {in(column,ids){
   assert.equal(column,"defect_id");assert.deepEqual(ids,[submitted.id]);return Promise.resolve(result);
  }}}};
 }});
 const {readbacks:confirmations}=await confirmShopCloudMaps(connection({data:[selected],error:null}),[row],time);
 assert.equal(confirmations.length,1,"an equal-revision payload mismatch is not treated as confirmed");
 const storage=memoryStorage({[FLEET_STORAGE_KEY]:serializeFleetPayload([{...base,defects:[{...submitted,details:"New local note"}]}])});
 const events=[];
 assert.equal(applyMapReadbacks(storage,confirmations,(key,value)=>events.push({key,value})),true);
 assert.deepEqual(events,[{key:FLEET_STORAGE_KEY,value:storage.getItem(FLEET_STORAGE_KEY)}]);
 const current=JSON.parse(storage.getItem(FLEET_STORAGE_KEY)).buses[0].defects[0];
 assert.deepEqual(storedDamageMarks(current),[b]);
 assert.equal(current.details,"New local note");
 const newer=saveDefectLogRecord([{...base,defects:[submitted]}],[],base.id,{...submitted,damageMark:{...a,x:250}},false,time).fleet;
 const edited=memoryStorage({[FLEET_STORAGE_KEY]:serializeFleetPayload(newer)});
 assert.equal(applyMapReadbacks(edited,confirmations,()=>assert.fail("unchanged maps must not announce")),true);
 assert.deepEqual(storedDamageMarks(JSON.parse(edited.getItem(FLEET_STORAGE_KEY)).buses[0].defects[0]),[{...a,x:250}]);
 const deletedAt="2026-12-01T22:02:00.000Z";
 const {readbacks:deletion}=await confirmShopCloudMaps(connection({data:[{...selected,deleted_at:deletedAt}],error:null}),[row],time);
 assert.equal(deletion[0].deletedAt,deletedAt,"a shop deletion is a reconciled result, not repeated push failure");
 const keptAfterDelete=memoryStorage({[FLEET_STORAGE_KEY]:serializeFleetPayload([{...base,defects:[{...submitted,updatedAt:"2026-12-01T22:03:00.000Z"}]}])});
 assert.equal(applyMapReadbacks(keptAfterDelete,deletion,()=>assert.fail("a newer local report is kept")),true);
 assert.equal(JSON.parse(keptAfterDelete.getItem(FLEET_STORAGE_KEY)).buses[0].defects.length,1);
 assert.equal(applyMapReadbacks(storage,deletion,()=>{}),true);
 assert.equal(JSON.parse(storage.getItem(FLEET_STORAGE_KEY)).buses[0].defects.length,0);
 const missing=await confirmShopCloudMaps(connection({data:[],error:null}),[row],time);
 assert.deepEqual(missing,{readbacks:[],unconfirmed:[submitted.id]});
 const legacy={...submitted,damageMapEditedAt:undefined};
 const legacySend=defectRow(legacy,base.n,config,time);
 const legacyResult=await confirmShopCloudMaps(connection({data:[selected],error:null}),[legacySend],time);
 assert.equal(legacyResult.readbacks.length,1,"an old unversioned copy still confirms the shop's versioned map");
 const onWire=row=>JSON.parse(JSON.stringify(row));
 const anotherLegacy=onWire(defectRow({...legacy,damageMark:b},base.n,config,time));
 const legacyMismatch=await confirmShopCloudMaps(connection({data:[anotherLegacy],error:null}),[legacySend],time);
 assert.equal(legacyMismatch.readbacks.length,1,"legacy disagreement reconciles the shop's actual marks");
 assert.deepEqual(legacyMismatch.unconfirmed,[]);
 const legacySame=await confirmShopCloudMaps(connection({data:[onWire(legacySend)],error:null}),[legacySend],time);
 assert.deepEqual(legacySame,{readbacks:[],unconfirmed:[]});
 const missingRevision=await confirmShopCloudMaps(connection({data:[onWire(legacySend)],error:null}),[row],time);
 assert.deepEqual(missingRevision,{readbacks:[],unconfirmed:[submitted.id]});
 const malformed=onWire({...legacySend,detail:{...legacySend.detail,damageMapEditedAt:"malformed"}});
 assert.deepEqual(await confirmShopCloudMaps(connection({data:[malformed],error:null}),[legacySend],time),{readbacks:[],unconfirmed:[submitted.id]});
 const legacyMismatchStorage=memoryStorage({[FLEET_STORAGE_KEY]:serializeFleetPayload([{...base,defects:[legacy]}])});
 assert.equal(applyMapReadbacks(legacyMismatchStorage,legacyMismatch.readbacks,()=>{}),true);
 assert.deepEqual(storedDamageMarks(JSON.parse(legacyMismatchStorage.getItem(FLEET_STORAGE_KEY)).buses[0].defects[0]),[b]);
 const legacyStorage=memoryStorage({[FLEET_STORAGE_KEY]:serializeFleetPayload([{...base,defects:[legacy]}])});
 assert.equal(applyMapReadbacks(legacyStorage,legacyResult.readbacks,()=>{}),true);
 assert.deepEqual(storedDamageMarks(JSON.parse(legacyStorage.getItem(FLEET_STORAGE_KEY)).buses[0].defects[0]),[b]);
});
