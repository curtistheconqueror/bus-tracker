/** Device-local operator workspace. No account authentication, cloud connection,
 * Shop Cloud records, network calls, or automatic record deletion.
 * IndexedDB transactions atomically store a report and its image evidence.
 */
import {DEFAULT_OPERATOR_SETTINGS,MAX_CARD_PHOTOS,canConfirmParkedFix,reportIsRecent,matchingCategory,operatorBusNumber,storedOperatorDraft,validateDraft,validatePhoto,visibleReports,type OperatorReport,type ReportDraft} from "./model.ts";
import {MAX_DAMAGE_MARKS,readDamageMarks,exactDamageMark,type DamageMark} from "../defects/bodywork-location.ts";

export const OPERATOR_LOCAL_DB="fleetstep-operator-device-local-v1";
export const OPERATOR_LOCAL_VERSION=1;
export type LocalOperatorRole="operator"|"dispatcher";
export type LocalOperatorProfile={id:string;displayName:string;role:LocalOperatorRole;createdAt:string};
export type LocalOperatorPhoto={id:string;slot:number;blob:Blob;type:string;size:number};
export interface LocalOperatorClient{
 getProfile():Promise<LocalOperatorProfile|null>;
 createProfile(displayName:string,role:LocalOperatorRole):Promise<LocalOperatorProfile>;
 listReports(profileId:string):Promise<OperatorReport[]>;
 listAllReports(profileId:string):Promise<OperatorReport[]>;
 submitReport(profileId:string,draft:ReportDraft,requestId:string,photos?:readonly Blob[]):Promise<OperatorReport>;
 confirmParkedFix(profileId:string,reportId:string,confirmedWhileParked:boolean):Promise<OperatorReport>;
 getPhotos(profileId:string,reportId:string):Promise<LocalOperatorPhoto[]>;
 close():void;
}
export class OperatorLocalError extends Error{
 readonly code:string;
 constructor(message:string,code="local_storage"){super(message);this.name="OperatorLocalError";this.code=code;}
}
function fail(message:string,code?:string):never{throw new OperatorLocalError(message,code);}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA=/^[0-9a-f]{64}$/;
const PROFILE_KEY="device-profile";
const STORES={profiles:"profiles",reports:"reports",photos:"photos"} as const;
type Store=typeof STORES[keyof typeof STORES];
type PhotoMeta={digest:string;type:string;size:number};
type PreparedPhoto=PhotoMeta & {blob:Blob};
type StoredPhoto=LocalOperatorPhoto & {version:1;reportId:string;reporterId:string;digest:string};
type StoredReport=OperatorReport & {version:1;photoDigests:PhotoMeta[]};
type StoredProfile=LocalOperatorProfile & {version:1;key:typeof PROFILE_KEY};
function corrupt():never{return fail("Some saved FleetStep data could not be read safely. Do not clear this device's app or browser data; contact support.","corrupt_storage");}
function uuid(value:unknown){if(typeof value!=="string"||!UUID.test(value))return fail("Invalid device profile or submission identifier.","invalid_id");return value.toLowerCase();}
function record(value:unknown):Record<string,unknown>{if(!value||typeof value!=="object"||Array.isArray(value))return corrupt();return value as Record<string,unknown>;}
function storageFailure(error:unknown):OperatorLocalError{
 if(error instanceof OperatorLocalError)return error;
 const name=error&&typeof error==="object"&&"name" in error?String(error.name):"";
 if(name==="QuotaExceededError")return new OperatorLocalError("Device storage is full. Free up space before saving; this report was not saved.","quota");
 if(name==="SecurityError"||name==="InvalidStateError"||name==="NotAllowedError")return new OperatorLocalError("Device storage is unavailable. Open FleetStep in a browser that permits local storage.","storage_unavailable");
 if(name==="VersionError")return new OperatorLocalError("Saved FleetStep data uses a newer storage version. Update the app before opening it.","storage_version");
 return new OperatorLocalError("Unable to confirm the local storage operation. Try again without discarding your report.","local_storage");
}
function canonicalProfileName(value:unknown):string{
 if(typeof value!=="string")return fail("Enter your name or preferred display name.","invalid_profile");
 const name=value.trim();if(name.length<1||name.length>100||/[\u0000-\u001f\u007f]/.test(name))return fail("Enter a display name of 1–100 characters.","invalid_profile");return name;
}
function profileRole(value:unknown):LocalOperatorRole{if(value!=="operator"&&value!=="dispatcher")return fail("Choose bus operator or dispatcher.","invalid_profile");return value;}
function iso(value:unknown):string{if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value)return corrupt();return value;}
function readProfile(raw:unknown):LocalOperatorProfile{
 const row=record(raw);if(row.version!==1||row.key!==PROFILE_KEY)return corrupt();
 try{const result={id:uuid(row.id),displayName:canonicalProfileName(row.displayName),role:profileRole(row.role),createdAt:iso(row.createdAt)};if(result.id!==row.id||result.displayName!==row.displayName)return corrupt();return result;}catch{return corrupt();}
}
function ownProfile(raw:unknown,profileId:string){if(raw===undefined)return fail("Set up this device's operator profile first.","profile_required");const profile=readProfile(raw);if(profile.id!==uuid(profileId))return fail("That report belongs to a different device profile.","not_owner");return profile;}
function canonicalMarks(raw:unknown):DamageMark[]|null{
 if(!Array.isArray(raw)||raw.length>MAX_DAMAGE_MARKS)return null;
 const marks=readDamageMarks(raw);return marks.length===raw.length&&marks.every((m,i)=>exactDamageMark(m,raw[i]))?marks:null;
}
/** Canonicalize only surrounding whitespace in the textual fleet number.
 * Reject malformed observations instead of stripping, coercing, or truncating.
 */
export function canonicalLocalDraft(draft:ReportDraft,photoCount:number):ReportDraft{
 if(!draft||typeof draft!=="object"||typeof draft.busNumber!=="string"||typeof draft.category!=="string"||typeof draft.symptom!=="string"||typeof draft.details!=="string"||!Array.isArray(draft.answers)||!draft.answers.every(a=>typeof a==="string")||new TextEncoder().encode(JSON.stringify(draft.answers)).length>12000)return fail("Review the observations before saving.","invalid_report");
 if(!["guided","damage","card"].includes(draft.source)||((draft.source==="card")!==(["pretrip","ibs"].includes(draft.cardType??"")))||draft.source!=="card"&&draft.cardType!==null||draft.source!=="card"&&photoCount!==0)return fail("This report has mismatched source or photo information.","invalid_report");
 const marks=canonicalMarks(draft.damageMarks);if(marks===null||((draft.source==="damage"||marks.length>0)&&draft.category!=="exterior"))return fail("Review the damage map before saving.","invalid_report");
 const group=matchingCategory(draft.category);if(!group)return fail("Choose what happened.","invalid_report");
 const p=validateDraft(draft,photoCount);if(p)return fail(p,"invalid_report");
 return storedOperatorDraft({busNumber:operatorBusNumber(draft.busNumber)!,category:group.id,source:draft.source,symptom:draft.symptom,answers:[...draft.answers],details:draft.details,damageMarks:marks,cardType:draft.cardType});
}
function photoMeta(raw:unknown):PhotoMeta{
 const r=record(raw);if(typeof r.type!=="string"||typeof r.size!=="number"||!Number.isInteger(r.size)||validatePhoto({type:r.type,size:r.size})!==null||r.type!==r.type.toLowerCase()||typeof r.digest!=="string"||!SHA.test(r.digest))return corrupt();return {type:r.type,size:r.size,digest:r.digest};
}
function sameMeta(a:PhotoMeta,b:PhotoMeta){return a.digest===b.digest&&a.type===b.type&&a.size===b.size;}
function readReport(raw:unknown):{report:OperatorReport;photoDigests:PhotoMeta[]}{
 const r=record(raw);if(r.version!==1||typeof r.photoCount!=="number"||!Array.isArray(r.photoDigests)||r.photoDigests.length!==r.photoCount||r.photoDigests.length>MAX_CARD_PHOTOS||r.status!=="reported")return corrupt();
 try{const draft=canonicalLocalDraft(r as unknown as ReportDraft,r.photoCount),idValue=uuid(r.id),reporterId=uuid(r.reporterId);if(idValue!==r.id||reporterId!==r.reporterId||draft.busNumber!==r.busNumber)return corrupt();
 const photoDigests=r.photoDigests.map(photoMeta);
 const report:OperatorReport={...draft,id:idValue,reporterId,createdAt:iso(r.createdAt),status:"reported",photoCount:r.photoCount};
 if(r.operatorConfirmedFixedAt!==undefined){const fixedAt=iso(r.operatorConfirmedFixedAt);if(!canConfirmParkedFix(report)||Date.parse(fixedAt)<Date.parse(report.createdAt)||!reportIsRecent(report,Date.parse(fixedAt),DEFAULT_OPERATOR_SETTINGS))return corrupt();report.operatorConfirmedFixedAt=fixedAt;}
 return {report,photoDigests};}catch{return corrupt();}
}
/** Validate a supported raster container signature, not just a filename/MIME.
 * This is local evidence capture, not an OCR/decode or cloud verification claim.
 * HEIC/HEIF may be stored even if the browser cannot render its preview.
 */
export function matchesLocalImageType(bytes:Uint8Array,type:string):boolean{
 const ascii=(a:number,b:number)=>String.fromCharCode(...bytes.slice(a,b));
 switch(type.toLowerCase()){
 case "image/png":return bytes.length>=24&&[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n)&&ascii(12,16)==="IHDR";
 case "image/jpeg":return bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 case "image/webp":return bytes.length>=16&&ascii(0,4)==="RIFF"&&ascii(8,12)==="WEBP";
 case "image/heic":case "image/heif":{
  if(bytes.length<16||ascii(4,8)!=="ftyp")return false;
  const brands=[ascii(8,12)];for(let i=16;i+4<=Math.min(bytes.length,128);i+=4)brands.push(ascii(i,i+4));
  const allowed=["heic","heix","hevc","hevx","heim","heis","hevm","hevs","mif1","msf1"];
  return brands.some(b=>allowed.includes(b));
 }
 default:return false;
 }
}
async function digest(bytes:ArrayBuffer){
 const subtle=globalThis.crypto?.subtle;if(!subtle)return fail("Secure device storage requires a supported browser.","storage_unavailable");
 return Array.from(new Uint8Array(await subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
}
async function preparePhotos(photos:readonly Blob[]):Promise<PreparedPhoto[]>{
 if(!Array.isArray(photos)||photos.length>MAX_CARD_PHOTOS)return fail("Choose up to two photos.","invalid_photo");
 return Promise.all(photos.map(async blob=>{
  if(!(blob instanceof Blob))return fail("Choose a supported image file.","invalid_photo");
  const p=validatePhoto(blob);if(p)return fail(p,"invalid_photo");
  const type=blob.type.toLowerCase();let bytes:ArrayBuffer;
  try{bytes=await blob.arrayBuffer();}catch{return fail("Could not read the selected image. Choose it again.","invalid_photo");}
  if(bytes.byteLength!==blob.size||!matchesLocalImageType(new Uint8Array(bytes,0,Math.min(bytes.byteLength,128)),type))return fail("The file does not match its declared image type. Choose a supported image.","invalid_photo");
  return {blob,type,size:blob.size,digest:await digest(bytes)};
 }));
}
export async function prepareLocalSubmission(draft:ReportDraft,requestId:string,photos:readonly Blob[]=[]){
 const id=uuid(requestId);if(!Array.isArray(photos)||photos.length>MAX_CARD_PHOTOS)return fail("Choose up to two photos.","invalid_photo");
 const fields=canonicalLocalDraft(draft,photos.length),images=await preparePhotos(photos);
 return {id,fields,images};
}
function sameDraft(a:ReportDraft,b:ReportDraft){return a.busNumber===b.busNumber&&a.source===b.source&&a.category===b.category&&a.symptom===b.symptom&&a.details===b.details&&a.cardType===b.cardType&&a.answers.length===b.answers.length&&a.answers.every((v,i)=>v===b.answers[i])&&a.damageMarks.length===b.damageMarks.length&&a.damageMarks.every((m,i)=>exactDamageMark(m,b.damageMarks[i]));}
export function sameLocalSubmission(a:{report:OperatorReport;photoDigests:PhotoMeta[]},b:Awaited<ReturnType<typeof prepareLocalSubmission>>,profileId:string){return a.report.id===b.id&&a.report.reporterId===profileId&&sameDraft(a.report,b.fields)&&a.photoDigests.length===b.images.length&&a.photoDigests.every((m,i)=>sameMeta(m,b.images[i]));}
function readStoredPhotos(raw:unknown,report:OperatorReport,photoDigests:PhotoMeta[]):StoredPhoto[]{
 if(!Array.isArray(raw)||raw.length!==photoDigests.length)return corrupt();
 const rows=raw.map(value=>{const r=record(value);if(r.version!==1||r.reportId!==report.id||r.reporterId!==report.reporterId||typeof r.slot!=="number"||!Number.isInteger(r.slot)||r.slot<1||r.slot>photoDigests.length||r.id!==`${report.id}:${r.slot}`||!(r.blob instanceof Blob))return corrupt();const meta=photoMeta(r);if(r.blob.size!==meta.size||r.blob.type.toLowerCase()!==meta.type||!sameMeta(meta,photoDigests[r.slot-1]))return corrupt();return {version:1 as const,id:r.id,reportId:report.id,reporterId:report.reporterId,slot:r.slot,blob:r.blob,...meta};});
 rows.sort((a,b)=>a.slot-b.slot);if(rows.some((r,i)=>r.slot!==i+1))return corrupt();return rows;
}
async function verifyStoredPhotos(photos:StoredPhoto[]){
 try{const checked=await preparePhotos(photos.map(r=>r.blob));if(!checked.every((p,i)=>sameMeta(p,photos[i])))return corrupt();}catch{return corrupt();}
 return photos.map(({id,slot,blob,type,size})=>({id,slot,blob,type,size}));
}
type LocalOptions={factory?:IDBFactory;clock?:()=>number;newId?:()=>string};
/** Safe transaction runner. Every chained request is queued inside the prior
 * request callback (important on mobile Safari). Resolve only after completion,
 * not a put/add request's success; abort means neither report nor images saved.
 */
function transaction<T>(db:IDBDatabase,stores:Store[],mode:IDBTransactionMode,work:(tx:IDBTransaction,read:<V>(req:IDBRequest<V>,next:(value:V)=>void)=>void,finish:(result:T)=>void)=>void):Promise<T>{
 return new Promise((resolve,reject)=>{
  let tx:IDBTransaction;try{tx=db.transaction(stores,mode);}catch(e){reject(storageFailure(e));return;}
  let result:T,finished=false,problem:unknown;
  const abort=(e:unknown)=>{problem=e;try{tx.abort();}catch{reject(storageFailure(e));}};
  tx.oncomplete=()=>{if(finished&&!problem)resolve(result);else reject(storageFailure(problem??new OperatorLocalError("Device storage did not confirm the operation.")));};
  tx.onabort=()=>reject(storageFailure(problem??tx.error));
  tx.onerror=()=>{problem??=tx.error;};
  const read=<V>(req:IDBRequest<V>,next:(value:V)=>void)=>{req.onsuccess=()=>{try{next(req.result);}catch(e){abort(e);}};req.onerror=()=>{problem??=req.error;};};
  try{work(tx,read,value=>{result=value;finished=true;});}catch(e){abort(e);}
 });
}
export function createLocalOperatorClient(options:LocalOptions={}):LocalOperatorClient{
 const clock=options.clock??(()=>Date.now()),newId=options.newId??(()=>globalThis.crypto.randomUUID());
 const freshId=()=>{try{return uuid(newId());}catch{return fail("This browser cannot generate a secure local profile identifier.","storage_unavailable");}};
 const nowIso=()=>{try{return new Date(clock()).toISOString();}catch{return fail("The device clock is invalid. Correct its date and try again.","invalid_clock");}};
 let connection:IDBDatabase|null=null,opening:Promise<IDBDatabase>|null=null,closed=false;
 function getDb():Promise<IDBDatabase>{
  if(closed)return Promise.reject(new OperatorLocalError("Device storage connection closed. Reopen FleetStep.","storage_unavailable"));
  if(connection)return Promise.resolve(connection);if(opening)return opening;
  let factory:IDBFactory|undefined;try{factory=options.factory??globalThis.indexedDB;}catch(e){return Promise.reject(storageFailure(e));}
  if(!factory)return Promise.reject(new OperatorLocalError("Local device storage is unavailable in this browser.","storage_unavailable"));
  const databaseFactory=factory;
  opening=new Promise((resolve,reject)=>{
   let req:IDBOpenDBRequest;try{req=databaseFactory.open(OPERATOR_LOCAL_DB,OPERATOR_LOCAL_VERSION);}catch(e){reject(storageFailure(e));return;}
   let blocked=false;
   req.onupgradeneeded=event=>{
    try{if(event.oldVersion!==0)return fail("Unsupported FleetStep device storage upgrade.","storage_version");const db=req.result;
     db.createObjectStore(STORES.profiles,{keyPath:"key"});
     db.createObjectStore(STORES.reports,{keyPath:"id"}).createIndex("reporterId","reporterId",{unique:false});
     db.createObjectStore(STORES.photos,{keyPath:"id"}).createIndex("reportId","reportId",{unique:false});
    }catch(e){blocked=true;try{req.transaction?.abort();}catch{/* Already aborted. */}reject(storageFailure(e));}
   };
   req.onblocked=()=>{blocked=true;reject(new OperatorLocalError("FleetStep storage is busy in another tab. Close the other tab and try again.","storage_blocked"));};
   req.onerror=()=>reject(storageFailure(req.error));
   req.onsuccess=()=>{const db=req.result;if(blocked||closed){db.close();reject(new OperatorLocalError("Device storage connection is unavailable.","storage_unavailable"));return;}
    connection=db;db.onversionchange=()=>{db.close();if(connection===db)connection=null;};db.onclose=()=>{if(connection===db)connection=null;};resolve(db);};
  });
  const opened=opening;void opened.then(()=>{if(opening===opened)opening=null;},()=>{if(opening===opened)opening=null;});return opened;
 }
 async function listAllReports(profileId:string){
  const db=await getDb();return transaction<OperatorReport[]>(db,[STORES.profiles,STORES.reports],"readonly",(tx,read,finish)=>{
   read(tx.objectStore(STORES.profiles).get(PROFILE_KEY),raw=>{const profile=ownProfile(raw,profileId);read(tx.objectStore(STORES.reports).index("reporterId").getAll(profile.id),rows=>{const reports=rows.map(r=>readReport(r).report);if(reports.some(r=>r.reporterId!==profile.id))return corrupt();reports.sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));finish(reports);});});
  });
 }
 return {
  async getProfile(){const db=await getDb();return transaction<LocalOperatorProfile|null>(db,[STORES.profiles],"readonly",(tx,read,finish)=>read(tx.objectStore(STORES.profiles).get(PROFILE_KEY),raw=>finish(raw===undefined?null:readProfile(raw))));},
  async createProfile(displayName,role){const name=canonicalProfileName(displayName),chosen=profileRole(role),profile={id:freshId(),displayName:name,role:chosen,createdAt:nowIso()},db=await getDb();
   return transaction<LocalOperatorProfile>(db,[STORES.profiles,STORES.reports,STORES.photos],"readwrite",(tx,read,finish)=>{
    const profiles=tx.objectStore(STORES.profiles);read(profiles.get(PROFILE_KEY),raw=>{
     if(raw!==undefined){const prior=readProfile(raw);if(prior.displayName!==name||prior.role!==chosen)return fail("This device already has a FleetStep operator profile.","profile_exists");finish(prior);return;}
     read(tx.objectStore(STORES.reports).count(),reports=>{if(reports)return corrupt();read(tx.objectStore(STORES.photos).count(),photos=>{if(photos)return corrupt();profiles.add({...profile,key:PROFILE_KEY,version:1} satisfies StoredProfile);finish(profile);});});
    });
   });
  },
  listAllReports,
  async listReports(profileId){const reports=await listAllReports(profileId);return visibleReports(reports,uuid(profileId),DEFAULT_OPERATOR_SETTINGS,clock());},
  async submitReport(profileId,draft,requestId,photos=[]){
   const prepared=await prepareLocalSubmission(draft,requestId,photos),db=await getDb();
   const saved=await transaction<{report:OperatorReport;existingPhotos?:StoredPhoto[]}>(db,[STORES.profiles,STORES.reports,STORES.photos],"readwrite",(tx,read,finish)=>{
    read(tx.objectStore(STORES.profiles).get(PROFILE_KEY),raw=>{const profile=ownProfile(raw,profileId),reports=tx.objectStore(STORES.reports),images=tx.objectStore(STORES.photos);
     read(reports.get(prepared.id),previous=>{
      if(previous!==undefined){const prior=readReport(previous);if(prior.report.reporterId!==profile.id)return fail("That submission belongs to another profile.","not_owner");if(!sameLocalSubmission(prior,prepared,profile.id))return fail("This submission ID already belongs to a different report. Keep the original and do not overwrite it.","submission_conflict");
       read(images.index("reportId").getAll(prepared.id),rawPhotos=>finish({report:prior.report,existingPhotos:readStoredPhotos(rawPhotos,prior.report,prior.photoDigests)}));return;
      }
      read(images.index("reportId").count(prepared.id),orphanCount=>{if(orphanCount)return corrupt();
       const report:OperatorReport={...prepared.fields,id:prepared.id,reporterId:profile.id,createdAt:nowIso(),status:"reported",photoCount:prepared.images.length};
       reports.add({...report,version:1,photoDigests:prepared.images.map(({type,size,digest})=>({type,size,digest}))} satisfies StoredReport);
       prepared.images.forEach((image,i)=>images.add({...image,version:1,id:`${report.id}:${i+1}`,slot:i+1,reportId:report.id,reporterId:profile.id} satisfies StoredPhoto));finish({report});
      });
     });
    });
   });
   // Existing UUID retries verify the original image bytes, not just metadata.
   if(saved.existingPhotos)await verifyStoredPhotos(saved.existingPhotos);return saved.report;
  },
  async confirmParkedFix(profileId,reportId,confirmedWhileParked){
   if(confirmedWhileParked!==true)return fail("Confirm that you personally checked this item while parked.","confirmation_required");
   const requested=uuid(reportId),db=await getDb();
   return transaction<OperatorReport>(db,[STORES.profiles,STORES.reports],"readwrite",(tx,read,finish)=>{
    read(tx.objectStore(STORES.profiles).get(PROFILE_KEY),raw=>{
     const profile=ownProfile(raw,profileId);if(profile.role!=="operator")return fail("Only the operator can confirm a parked check.","not_operator");
     const reports=tx.objectStore(STORES.reports);read(reports.get(requested),rawReport=>{
      if(rawReport===undefined)return fail("The report is not saved on this device.","report_not_found");
      const {report,photoDigests}=readReport(rawReport);if(report.reporterId!==profile.id)return fail("That report belongs to a different profile.","not_owner");
      if(!canConfirmParkedFix(report))return fail("This observation requires maintenance review.","not_parked_check");
      const confirmedAt=nowIso();if(!reportIsRecent(report,Date.parse(confirmedAt),DEFAULT_OPERATOR_SETTINGS))return fail("This report is outside the recent seven-day window.","not_recent");
      if(report.operatorConfirmedFixedAt){finish(report);return;}
      const updated={...report,operatorConfirmedFixedAt:confirmedAt};reports.put({...updated,version:1,photoDigests} satisfies StoredReport);finish(updated);
     });
    });
   });
  },
  async getPhotos(profileId,reportId){const requested=uuid(reportId),db=await getDb();const photos=await transaction<StoredPhoto[]>(db,[STORES.profiles,STORES.reports,STORES.photos],"readonly",(tx,read,finish)=>{
   read(tx.objectStore(STORES.profiles).get(PROFILE_KEY),raw=>{const profile=ownProfile(raw,profileId);read(tx.objectStore(STORES.reports).get(requested),rawReport=>{if(rawReport===undefined)return fail("The report is not saved on this device.","report_not_found");const saved=readReport(rawReport);if(saved.report.reporterId!==profile.id)return fail("That report belongs to another profile.","not_owner");read(tx.objectStore(STORES.photos).index("reportId").getAll(requested),rows=>finish(readStoredPhotos(rows,saved.report,saved.photoDigests)));});});
   });return verifyStoredPhotos(photos);},
  close(){closed=true;connection?.close();connection=null;},
 };
}
