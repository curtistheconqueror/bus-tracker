import test from "node:test";
import assert from "node:assert/strict";
import {directoryParts,filterDirectory,partsDirectoryText,readDirectory,readDirectorySnapshot,syncDirectorySnapshot,saveDirectoryPart,PARTS_DIRECTORY_KEY} from "../src/lib/defects/parts-directory.ts";
import {PARTS_MEMORY_STORAGE_KEY} from "../src/lib/defects/parts-memory.ts";
import {FLEET_STORAGE_KEY,serializeFleetPayload} from "../src/lib/storage/storage.ts";
import {readFleetBackup,restoreFleetBackup} from "../src/lib/storage/fleet-restore.ts";
import {memoryStorage,render} from "./helpers/setup.mjs";
const fleet=[{id:"qa",n:"99001",l:"west-1",defects:[
 {state:"completed",defectLogHiddenAt:"2026-12-29",partNumber:"00123",partName:"Gasket"},
 {state:"open",parts:[{partNumber:"ZX-1",partName:"Wire"},{partNumber:"0002",partName:"Sensor"},{partNumber:"00123"},{partName:"Unknown part"}],partNumber:"MIRROR",partName:"Stale mirror"},
 {partNumber:"004",category:"Engine",issue:"No start"},
 {partNumber:"zx-1",partName:"Harness",updatedAt:"2026-12-30"},
]}];
const memory={entries:[
 {scope:"issue",category:"Brakes",issue:"Other brake repair",partNumber:"05-A",partName:"Brake fitting",updatedAt:"2026-12-29"},
 {scope:"issue",category:"Electrical",issue:"Other",partNumber:"ZX-1",partName:"Wire",updatedAt:"2026-12-29"},
]};
test("parts reference includes history, multi-part records, remembered parts and the requested seed; preserves exact number strings",()=>{
 const entries=directoryParts(fleet,memory,[]);
 assert.deepEqual(entries.map(p=>p.partNumber).sort(),["0002","00123","004","010416","05-A","zx-1"].sort());
 assert.equal(entries.find(p=>p.partNumber==="010416").partName,"Kneeler module");
 assert.equal(entries.find(p=>p.partNumber==="004").partName,"");
 assert.deepEqual(entries.find(p=>p.partNumber==="zx-1").otherNames,["Wire"]);
 assert.equal(filterDirectory(entries,"WIRE")[0].partNumber,"zx-1");
 assert.equal(filterDirectory(entries,"0012")[0].partName,"Gasket");
 assert.match(partsDirectoryText(entries),/^004 — Name not recorded$/m);
 assert.doesNotMatch(partsDirectoryText(entries),/MIRROR|Unknown part/);
});
test("manual name overrides observation, duplicate add refuses, storage reads latest and repair and memory bytes stay unchanged",()=>{
 const storage=memoryStorage({[FLEET_STORAGE_KEY]:serializeFleetPayload(fleet),[PARTS_MEMORY_STORAGE_KEY]:JSON.stringify(memory)});
 const before=[storage.getItem(FLEET_STORAGE_KEY),storage.getItem(PARTS_MEMORY_STORAGE_KEY)];
 assert.equal(saveDirectoryPart(storage,{partNumber:" ZX-1 ",partName:"Wrong"},false).ok,false);
 assert.equal(saveDirectoryPart(storage,{partNumber:"004",partName:"Starter"},true).ok,true);
 assert.equal(saveDirectoryPart(storage,{partNumber:"000005",partName:"Test bolt"},false).ok,true);
 assert.equal(saveDirectoryPart(storage,{partNumber:"000005",partName:"Correct bolt"},true).ok,true);
 assert.equal(saveDirectoryPart(storage,{partNumber:"010416",partName:"Kneeler module"},false).ok,false);
 assert.deepEqual(readDirectory(storage.getItem(PARTS_DIRECTORY_KEY)).entries,[{partNumber:"004",partName:"Starter"},{partNumber:"000005",partName:"Correct bolt"}]);
 assert.equal(readDirectorySnapshot(storage).parts.find(p=>p.partNumber==="000005").partName,"Correct bolt");
 assert.deepEqual([storage.getItem(FLEET_STORAGE_KEY),storage.getItem(PARTS_MEMORY_STORAGE_KEY)],before);
 const raw=storage.getItem(PARTS_DIRECTORY_KEY);
 storage.setItem=(_key,_value)=>{throw Error("full")};
 assert.equal(saveDirectoryPart(storage,{partNumber:"42",partName:"Test"},false).ok,false);
 assert.equal(storage.getItem(PARTS_DIRECTORY_KEY),raw);
});
test("corrupt and future directory data is not replaced; a partial listing is explicitly reported",()=>{
 for(const raw of ["broken",'{"version":2,"entries":[]}','{"version":1,"entries":[{"partNumber":"42"}]}']){
  const storage=memoryStorage({[PARTS_DIRECTORY_KEY]:raw,[FLEET_STORAGE_KEY]:"unreadable",[PARTS_MEMORY_STORAGE_KEY]:"bad"});
  const result=readDirectorySnapshot(storage);
  assert.equal(result.manualWritable,false);
  assert.equal(result.issues.length,3);
  assert.equal(saveDirectoryPart(storage,{partNumber:"001",partName:"Test"},false).ok,false);
  assert.equal(storage.getItem(PARTS_DIRECTORY_KEY),raw);
 }
});
test("master backup restores parts reference and older or invalid backup keeps current directory",()=>{
 const directory={version:1,entries:[{partNumber:"001",partName:"Part"}]};
 const old=memoryStorage({[PARTS_DIRECTORY_KEY]:JSON.stringify(directory)});
 const source={buses:[{id:"qa",n:"99001",l:"west-1"}]};
 const restore=partsDirectory=>restoreFleetBackup(old,readFleetBackup(JSON.stringify({...source,partsDirectory})).backup);
 assert.equal(restore(undefined).ok,true);
 assert.deepEqual(JSON.parse(old.getItem(PARTS_DIRECTORY_KEY)),directory);
 assert.equal(restore({version:2,entries:[]}).ok,true);
 assert.deepEqual(JSON.parse(old.getItem(PARTS_DIRECTORY_KEY)),directory);
 const updated={version:1,entries:[{partNumber:"002",partName:"Another"}]};
 assert.equal(restore(updated).ok,true);
 assert.deepEqual(JSON.parse(old.getItem(PARTS_DIRECTORY_KEY)),updated);
});
test("Parts is a served route with shared page navigation and no quantities",async()=>{
 const response=await render("/parts");
 assert.equal(response.status,200);
 const html=await response.text();
 assert.match(html,/<h1>Parts<\/h1>/);
 assert.match(html,/Parts directory/);
 assert.match(html,/<a[^>]*href="\/parts"[^>]*aria-current="page"[^>]*>PARTS<\/a>|<a[^>]*aria-current="page"[^>]*href="\/parts"[^>]*>PARTS<\/a>/);
 assert.doesNotMatch(html,/<label[^>]*>Quantity/);
});

test("observations remain durable when old repair history disappears, without overriding manual names",()=>{
 const storage=memoryStorage({[FLEET_STORAGE_KEY]:serializeFleetPayload(fleet),[PARTS_MEMORY_STORAGE_KEY]:JSON.stringify(memory)});
 const first=syncDirectorySnapshot(storage);
 assert.equal(first.parts.length,6);
 const captured=storage.getItem(PARTS_DIRECTORY_KEY);
 assert.ok(readDirectory(captured).valid);
 assert.ok(readDirectory(captured).observed.some(p=>p.partNumber==="004"&&p.partName===""));
 assert.equal(syncDirectorySnapshot(storage).parts.length,6);
 assert.equal(storage.getItem(PARTS_DIRECTORY_KEY),captured);
 assert.equal(saveDirectoryPart(storage,{partNumber:"004",partName:"Starter"},true).ok,true);
 storage.setItem(FLEET_STORAGE_KEY,serializeFleetPayload([]));
 storage.setItem(PARTS_MEMORY_STORAGE_KEY,JSON.stringify({entries:[]}));
 const next=syncDirectorySnapshot(storage);
 assert.equal(next.parts.length,6);
 assert.equal(next.parts.find(p=>p.partNumber==="004").partName,"Starter");
 assert.ok(next.parts.some(p=>p.partNumber==="00123"));
 assert.ok(next.parts.some(p=>p.partNumber==="05-A"));
});
