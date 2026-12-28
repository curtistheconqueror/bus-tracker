import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLocalOperatorClient,canonicalLocalDraft,prepareLocalSubmission,sameLocalSubmission,matchesLocalImageType,OPERATOR_LOCAL_DB,OPERATOR_LOCAL_VERSION} from '../src/lib/operator-reporting/local-client.ts';
import {freshDraft,MAX_PHOTO_BYTES,operatorReportSymptom,operatorReportAnswers,canConfirmParkedFix,visibleReports,DEFAULT_OPERATOR_SETTINGS} from '../src/lib/operator-reporting/model.ts';
const profileId='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002',requestId='20000000-0000-4000-8000-000000000001';
const epoch=Date.parse('2026-12-25T02:05:00.000Z');
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRhoAAAAASUVORK5CYII=','base64');
const photo=()=>new Blob([PNG],{type:'image/png'});
const draft={...freshDraft('guided'),busNumber:'02502',category:'driving',symptom:'Loses power',answers:['Accelerating'],details:'Observed loss of power'};
const card={...draft,source:'card',cardType:'pretrip'};
const copy=structuredClone;
/** Minimal asynchronous IndexedDB stand-in for transaction behavior tests.
 * Actual browser integration additionally exercises native IndexedDB. */
function fakeFactory(){
 const data=new Map(),schemas=new Map();let opens=0;const fake={data,get opens(){return opens;},failPhotoSlot:0};
 const db={createObjectStore(name,{keyPath}){data.set(name,new Map());schemas.set(name,{keyPath,indexes:new Map()});return {createIndex(indexName,key){schemas.get(name).indexes.set(indexName,key);}};},close(){},transaction(names,mode){
  let pending=0,completeQueued=false,finished=false;const staged=new Map(names.map(n=>[n,mode==='readwrite'?new Map(data.get(n)):data.get(n)]));
  const tx={error:null,oncomplete:null,onabort:null,onerror:null,abort(){if(finished)throw new Error('transaction finished');finished=true;queueMicrotask(()=>tx.onabort?.());},objectStore(name){const values=staged.get(name),schema=schemas.get(name);
   const index=key=>{const field=schema.indexes.get(key);return {getAll(value){return req(()=>[...values.values()].filter(v=>v[field]===value).map(v=>copy(v)));},count(value){return req(()=>[...values.values()].filter(v=>v[field]===value).length);}};};
   return {put(value){return req(()=>{const key=value[schema.keyPath];values.set(key,copy(value));return key;});},get(key){return req(()=>values.has(key)?copy(values.get(key)):undefined);},count(){return req(()=>values.size);},index,add(value){return req(()=>{if(name==='photos'&&fake.failPhotoSlot===value.slot)throw new DOMException('Storage full','QuotaExceededError');const key=value[schema.keyPath];if(values.has(key))throw new DOMException('duplicate','ConstraintError');values.set(key,copy(value));return key;});}};
  }};
  const scheduleComplete=()=>{if(!pending&&!finished&&!completeQueued){completeQueued=true;queueMicrotask(()=>{completeQueued=false;if(pending||finished)return;finished=true;if(mode==='readwrite')for(const [k,v] of staged)data.set(k,v);tx.oncomplete?.();});}};
  const req=fn=>{if(finished)throw new DOMException('Transaction inactive','TransactionInactiveError');pending++;const r={result:undefined,error:null,onsuccess:null,onerror:null};queueMicrotask(()=>{if(finished)return;try{r.result=fn();r.onsuccess?.();}catch(e){r.error=e;tx.error=e;r.onerror?.();tx.onerror?.();if(!finished)tx.abort();}finally{pending--;scheduleComplete();}});return r;};
  scheduleComplete();return tx;
 }};
 fake.open=(name,version)=>{assert.equal(name,OPERATOR_LOCAL_DB);assert.equal(version,OPERATOR_LOCAL_VERSION);opens++;const req={result:db,transaction:{abort(){}},onsuccess:null,onupgradeneeded:null,onblocked:null,onerror:null};queueMicrotask(()=>{if(!data.size)req.onupgradeneeded?.({oldVersion:0});req.onsuccess?.();});return req;};return fake;
}
test('device profile initializes lazily, persists exactly once across reloads, no cloud account',async()=>{
 const factory=fakeFactory();const a=createLocalOperatorClient({factory,clock:()=>epoch,newId:()=>profileId});assert.equal(factory.opens,0);
 assert.equal(await a.getProfile(),null);const p=await a.createProfile(' Driver One ','operator');assert.deepEqual(p,{id:profileId,displayName:'Driver One',role:'operator',createdAt:new Date(epoch).toISOString()});
 assert.deepEqual(await a.createProfile('Driver One','operator'),p);await assert.rejects(a.createProfile('Other','dispatcher'),{code:'profile_exists'});await assert.rejects(a.createProfile('Name','owner'),{code:'invalid_profile'});a.close();
 const b=createLocalOperatorClient({factory,clock:()=>epoch+1000,newId:()=>other});assert.deepEqual(await b.getProfile(),p);assert.deepEqual(await b.listReports(profileId),[]);await assert.rejects(b.listReports(other),{code:'not_owner'});b.close();
});
test('observation rules preserve exact 4/5-digit numbers and refuse invalid card, source and map',async()=>{
 assert.equal(canonicalLocalDraft(draft,0).busNumber,'02502');assert.equal(canonicalLocalDraft({...draft,busNumber:' 2502 '},0).busNumber,'2502');
 for(const busNumber of ['025020','2502x','250','25-02'])assert.throws(()=>canonicalLocalDraft({...draft,busNumber},0),{code:'invalid_report'});
 assert.throws(()=>canonicalLocalDraft(card,0),/Add a photo/);assert.throws(()=>canonicalLocalDraft({...draft,cardType:'pretrip'},0));
 assert.throws(()=>canonicalLocalDraft({...draft,damageMarks:[{view:'curb',x:2,y:50}]},0));
 const damage={...freshDraft('damage'),busNumber:'2502',category:'exterior',symptom:'Dent / scrape',damageMarks:[{view:'curb',x:2.1,y:50}]};assert.deepEqual(canonicalLocalDraft(damage,0).damageMarks,damage.damageMarks);
 for(const marks of [[{view:'other',x:5,y:50}],[{view:'curb',x:2.12,y:50}],[...damage.damageMarks,...damage.damageMarks]])assert.throws(()=>canonicalLocalDraft({...damage,damageMarks:marks},0),{code:'invalid_report'});
});
test('card evidence requires valid supported signature, MIME, size and count; digest tracks exact photo bytes',async()=>{
 assert.ok(matchesLocalImageType(PNG,'image/png'));
 assert.ok(matchesLocalImageType(Uint8Array.from([255,216,255,224]),'image/jpeg'));
 assert.ok(matchesLocalImageType(Buffer.from('RIFF0000WEBPVP8X'),'image/webp'));
 assert.ok(matchesLocalImageType(Buffer.from('0000ftypheic0000'),'image/heic'));
 const prep=await prepareLocalSubmission(card,requestId,[photo()]);assert.equal(prep.images.length,1);assert.match(prep.images[0].digest,/^[a-f0-9]{64}$/);
 const second=await prepareLocalSubmission(card,requestId,[new Blob([PNG,Uint8Array.of(0)],{type:'image/png'})]);assert.notEqual(prep.images[0].digest,second.images[0].digest);
 const base={report:{...prep.fields,id:prep.id,reporterId:profileId,createdAt:new Date(epoch).toISOString(),photoCount:1,status:'reported'},photoDigests:prep.images};
 assert.equal(sameLocalSubmission(base,prep,profileId),true);assert.equal(sameLocalSubmission(base,second,profileId),false);assert.equal(sameLocalSubmission(base,prep,other),false);
 for(const invalid of [new Blob(['not a PNG'],{type:'image/png'}),new Blob([PNG],{type:'image/jpeg'}),new Blob([PNG],{type:'image/svg+xml'}),new Blob([],{type:'image/png'}),new Blob([new Uint8Array(MAX_PHOTO_BYTES+1)],{type:'image/png'})])await assert.rejects(prepareLocalSubmission(card,requestId,[invalid]));
 await assert.rejects(prepareLocalSubmission(card,requestId,[photo(),photo(),photo()]),{code:'invalid_photo'});
});
test('atomic report and photo submission persists across reload and stable retry preserves original receipt',async()=>{
 let now=epoch;const factory=fakeFactory(),a=createLocalOperatorClient({factory,clock:()=>now,newId:()=>profileId});await a.createProfile('Driver One','operator');
 const saved=await a.submitReport(profileId,card,requestId,[photo()]);assert.equal(saved.id,requestId);assert.equal(saved.photoCount,1);assert.equal(saved.reporterId,profileId);assert.equal(saved.busNumber,'02502');assert.equal(saved.status,'reported');a.close();
 now+=10000;const b=createLocalOperatorClient({factory,clock:()=>now});assert.deepEqual(await b.listReports(profileId),[saved]);
 assert.deepEqual(await b.submitReport(profileId,card,requestId,[photo()]),saved);await assert.rejects(b.submitReport(profileId,{...card,details:'Changed'},requestId,[photo()]),{code:'submission_conflict'});
 await assert.rejects(b.submitReport(profileId,card,requestId,[new Blob([PNG,Uint8Array.of(0)],{type:'image/png'})]),{code:'submission_conflict'});
 const blobs=await b.getPhotos(profileId,requestId);assert.equal(blobs.length,1);assert.equal(blobs[0].slot,1);assert.deepEqual(Buffer.from(await blobs[0].blob.arrayBuffer()),PNG);
 await assert.rejects(b.getPhotos(other,requestId),{code:'not_owner'});assert.equal(factory.data.get('reports').size,1);assert.equal(factory.data.get('photos').size,1);
 // Retention affects display only. Archived data and photo bytes still exist.
 now=epoch+7*24*60*60*1000;assert.deepEqual(await b.listReports(profileId),[]);assert.deepEqual(await b.listAllReports(profileId),[saved]);assert.equal((await b.getPhotos(profileId,requestId)).length,1);b.close();
});
test('quota in the second image aborts the entire transaction; retry the same UUID when space permits',async()=>{
 const factory=fakeFactory(),client=createLocalOperatorClient({factory,clock:()=>epoch,newId:()=>profileId});await client.createProfile('Driver One','operator');factory.failPhotoSlot=2;
 await assert.rejects(client.submitReport(profileId,card,requestId,[photo(),photo()]),{code:'quota'});assert.equal(factory.data.get('reports').size,0);assert.equal(factory.data.get('photos').size,0);
 factory.failPhotoSlot=0;assert.equal((await client.submitReport(profileId,card,requestId,[photo(),photo()])).photoCount,2);assert.equal(factory.data.get('photos').size,2);client.close();
});
test('missing or corrupt local records fail visibly rather than clearing, fabricating or overwriting',async()=>{
 const factory=fakeFactory(),client=createLocalOperatorClient({factory,clock:()=>epoch,newId:()=>profileId});await client.createProfile('Driver One','operator');await client.submitReport(profileId,card,requestId,[photo()]);
 factory.data.get('photos').delete(`${requestId}:1`);await assert.rejects(client.getPhotos(profileId,requestId),{code:'corrupt_storage'});await assert.rejects(client.submitReport(profileId,card,requestId,[photo()]),{code:'corrupt_storage'});assert.equal(factory.data.get('reports').size,1);
 // A missing profile with saved reports must not silently claim them as a new operator.
 factory.data.get('profiles').clear();await assert.rejects(client.createProfile('New','dispatcher'),{code:'corrupt_storage'});assert.equal(factory.data.get('reports').size,1);
 const blocked=createLocalOperatorClient({factory:{open(){throw new DOMException('private detail','SecurityError');}}});await assert.rejects(blocked.getProfile(),e=>e.code==='storage_unavailable'&&!e.message.includes('private detail'));
 client.close();
});

test('parked confirmation preserves original report, timestamp, exact bus and seven-day expiry; no driving or card confirmation',async()=>{
 const factory=fakeFactory();let now=epoch;const client=createLocalOperatorClient({factory,clock:()=>now,newId:()=>profileId});
 await client.createProfile('Driver','operator');
 const headlight={...freshDraft("guided"),busNumber:"17501",category:"exterior",symptom:"Headlight not working",answers:["Front"]};
 const saved=await client.submitReport(profileId,headlight,requestId);
 assert.equal(canConfirmParkedFix(saved),true);
 await assert.rejects(client.confirmParkedFix(profileId,requestId,false),{code:"confirmation_required"});
 await assert.rejects(client.confirmParkedFix(other,requestId,true),{code:"not_owner"});
 now+=1000;
 const fixed=await client.confirmParkedFix(profileId,requestId,true);
 assert.deepEqual(fixed,{...saved,operatorConfirmedFixedAt:new Date(now).toISOString()});
 now+=1000;
 assert.deepEqual(await client.confirmParkedFix(profileId,requestId,true),fixed);
 assert.deepEqual(await client.submitReport(profileId,headlight,requestId),fixed);
 const driveId="20000000-0000-4000-8000-000000000002";
 const driving=await client.submitReport(profileId,draft,driveId);
 assert.equal(canConfirmParkedFix(driving),false);
 await assert.rejects(client.confirmParkedFix(profileId,driveId,true),{code:"not_parked_check"});
 const glassId="20000000-0000-4000-8000-000000000003";
 const glass=await client.submitReport(profileId,{...freshDraft("damage"),busNumber:"02502",category:"exterior",symptom:"Cracked glass",damageMarks:[{view:"curb",x:2.1,y:50}]},glassId);
 assert.equal(canConfirmParkedFix(glass),true);
 const cardId="20000000-0000-4000-8000-000000000004";
 const cardReport=await client.submitReport(profileId,{...headlight,source:"card",cardType:"pretrip"},cardId,[photo()]);
 assert.equal(canConfirmParkedFix(cardReport),false);
 await assert.rejects(client.confirmParkedFix(profileId,cardId,true),{code:"not_parked_check"});
 assert.equal(canConfirmParkedFix({...saved,symptom:"Tire looks low / damaged"}),false);
 assert.equal(canConfirmParkedFix({...saved,category:"brakes",symptom:"Pulls left"}),false);
 assert.equal(canConfirmParkedFix({...saved,category:"interlock",symptom:"Bus moves with door open"}),false);
 assert.equal(visibleReports(await client.listReports(profileId),profileId,DEFAULT_OPERATOR_SETTINGS,now,"17501").length,2);
 client.close();
 const reloaded=createLocalOperatorClient({factory,clock:()=>now});assert.deepEqual((await reloaded.listReports(profileId)).find(r=>r.id===requestId),fixed);
 now=epoch+7*86400000;assert.equal((await reloaded.listReports(profileId)).some(r=>r.id===requestId),false);
 await assert.rejects(reloaded.confirmParkedFix(profileId,requestId,true),{code:"not_recent"});
 assert.equal((await reloaded.listAllReports(profileId)).length,4);
 reloaded.close();
});
test('dispatcher cannot mark an operator observation fixed',async()=>{
 const factory=fakeFactory(),client=createLocalOperatorClient({factory,clock:()=>epoch,newId:()=>profileId});
 await client.createProfile("Dispatcher","dispatcher");
 await client.submitReport(profileId,{...freshDraft("guided"),busNumber:"17501",category:"exterior",symptom:"Exterior light"},requestId);
 await assert.rejects(client.confirmParkedFix(profileId,requestId,true),{code:"not_operator"});
 client.close();
});

test('burning smell and smoke reports retain location and direct observations; older sensory reports still reload',async()=>{
 const factory=fakeFactory(),client=createLocalOperatorClient({factory,clock:()=>epoch,newId:()=>profileId});
 await client.createProfile("Test operator","operator");
 const legacy={...freshDraft("guided"),busNumber:"99001",category:"sensory",symptom:"Burning or unusual smell",answers:["Rear"]};
 const legacySmoke={...legacy,symptom:"Smoke"};
 await client.submitReport(profileId,legacy,requestId);
 await client.submitReport(profileId,legacySmoke,"20000000-0000-4000-8000-000000000002");
 const burning={...freshDraft("guided"),busNumber:"99001",category:"burning-smoke",symptom:"Burning smell and smoke",answers:["Area: Rear passenger area","Smell: Burning rubber","Smoke color: White / gray"]};
 const id="20000000-0000-4000-8000-000000000003";
 assert.throws(()=>canonicalLocalDraft({...burning,answers:[]},0),/Not sure/);
 assert.throws(()=>canonicalLocalDraft({...burning,answers:[...burning.answers,"Area: Front passenger area"]},0),/Not sure/);
 assert.throws(()=>canonicalLocalDraft({...burning,symptom:"Visible smoke"},0),/Review the smell/);
 assert.throws(()=>canonicalLocalDraft({...burning,answers:["Area: Not sure","Smoke color: Invalid"]},0),/Review the smell/);
 assert.equal(canonicalLocalDraft({...burning,answers:["Area: Not sure"]},0).answers.at(-1),"Area: Not sure");
 const saved=await client.submitReport(profileId,burning,id);
 assert.equal(saved.category,"sensory");
 assert.equal(saved.symptom,"Smoke");
 assert.deepEqual(saved.answers,["Observation: Burning smell and smoke",...burning.answers]);
 assert.equal(operatorReportSymptom(saved),burning.symptom);
 assert.deepEqual(operatorReportAnswers(saved),burning.answers);
 assert.deepEqual(await client.submitReport(profileId,burning,id),saved);
 assert.equal(canConfirmParkedFix(saved),false);
 await assert.rejects(client.confirmParkedFix(profileId,id,true),{code:"not_parked_check"});
 client.close();
 const reloaded=createLocalOperatorClient({factory,clock:()=>epoch});
 const reports=await reloaded.listReports(profileId);
 assert.equal(reports.length,3);
 assert.deepEqual(reports.find(r=>r.id===id),saved);
 assert.equal(reports.find(r=>r.id===requestId).symptom,legacy.symptom);
 assert.equal(reports.find(r=>r.id==="20000000-0000-4000-8000-000000000002").symptom,"Smoke");
 reloaded.close();
});
