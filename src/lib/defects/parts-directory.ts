import {normalizeDefectParts} from "./defect-parts.ts";
import {normalizePartsMemory,PARTS_MEMORY_STORAGE_KEY} from "./parts-memory.ts";
import {FLEET_STORAGE_KEY,readFleetPayload} from "../storage/storage.ts";

/* A reference, not inventory. Never change a repair or its learned suggestion
   when a reference name is corrected. Numbers are strings, including zeroes. */
export type DirectoryPart={partNumber:string;partName:string};
export type DisplayPart=DirectoryPart & {otherNames:string[]};
export const PARTS_DIRECTORY_KEY="pace-parts-directory-v1";
export const STARTER_PARTS:readonly DirectoryPart[]=[{partNumber:"010416",partName:"Kneeler module"}];

const clean=(v:unknown)=>typeof v==="string"?v.trim():"";
const key=(v:string)=>v.toLowerCase();
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);

export function normalizeDirectory(value:unknown):DirectoryPart[]{
 const rows=record(value)&&Array.isArray(value.entries)?value.entries:[];
 const parts=new Map<string,DirectoryPart>();
 for(const item of rows){
  if(!record(item))continue;
  const partNumber=clean(item.partNumber),partName=clean(item.partName);
  if(partNumber&&partName)parts.set(key(partNumber),{partNumber,partName});
 }
 return [...parts.values()];
}
function normalizeObservations(value:unknown):DirectoryPart[]{
 if(!Array.isArray(value))return [];
 const parts=new Map<string,DirectoryPart>();
 for(const item of value){
  if(!record(item))continue;
  const partNumber=clean(item.partNumber),partName=clean(item.partName);
  if(partNumber)parts.set(JSON.stringify([key(partNumber),key(partName)]),{partNumber,partName});
 }
 return [...parts.values()];
}
export function readDirectory(raw:string|null){
 if(raw===null)return {valid:true,entries:[] as DirectoryPart[],observed:[] as DirectoryPart[]};
 try{
  const value=JSON.parse(raw);
  if(!record(value)||value.version!==1||!Array.isArray(value.entries))return {valid:false,entries:[] as DirectoryPart[],observed:[] as DirectoryPart[]};
  const entries=normalizeDirectory(value);
  // Refuse to overwrite damaged or newer storage, rather than losing entries.
  const observed=normalizeObservations(value.observed);
  return {valid:entries.length===value.entries.length&&(value.observed===undefined||(Array.isArray(value.observed)&&observed.length===value.observed.length)),entries,observed};
 }catch{return {valid:false,entries:[] as DirectoryPart[],observed:[] as DirectoryPart[]}}
}

/* Use every numbered part on every saved repair, including completed/hidden
   ones, using the canonical array-or-legacy reader. No names inferred from a
   symptom or category. Memory is another source, not a replacement for repair
   history: its scope key can overwrite earlier suggestions. */
export function directoryParts(fleet:unknown[],memory:unknown,manual:DirectoryPart[],observed:DirectoryPart[]=[]):DisplayPart[]{
 type Candidate=DirectoryPart&{date:number;priority:number};
 const grouped=new Map<string,Candidate[]>();
 const add=(number:unknown,name:unknown,date:unknown,priority:number)=>{
  const partNumber=clean(number),partName=clean(name);
  if(!partNumber)return;
  const id=key(partNumber),list=grouped.get(id)||[];
  list.push({partNumber,partName,date:Date.parse(clean(date))||0,priority});
  grouped.set(id,list);
 };
 for(const part of observed)add(part.partNumber,part.partName,"",-1);
 for(const bus of fleet){
  if(!record(bus)||!Array.isArray(bus.defects))continue;
  for(const defect of bus.defects){
   if(!record(defect))continue;
   for(const part of normalizeDefectParts(defect.parts,{partNumber:clean(defect.partNumber),partName:clean(defect.partName),partsUsed:defect.partsUsed===true}))
    add(part.partNumber,part.partName,defect.updatedAt||defect.completedAt||defect.createdAt,0);
  }
 }
 for(const entry of normalizePartsMemory(memory).entries)add(entry.partNumber,entry.partName,entry.updatedAt,0);
 for(const part of STARTER_PARTS)add(part.partNumber,part.partName,"",1);
 for(const part of manual)add(part.partNumber,part.partName,"",2);
 return [...grouped.values()].map(list=>{
  const ordered=list.sort((a,b)=>b.priority-a.priority||b.date-a.date||a.partName.localeCompare(b.partName)||a.partNumber.localeCompare(b.partNumber));
  const picked=ordered.find(p=>p.partName)||ordered[0];
  const names=new Map<string,string>();
  for(const p of ordered)if(p.partName&&key(p.partName)!==key(picked.partName)&&!names.has(key(p.partName)))names.set(key(p.partName),p.partName);
  return {partNumber:picked.partNumber,partName:picked.partName,otherNames:[...names.values()]};
 }).sort((a,b)=>(a.partName||"\uffff").localeCompare(b.partName||"\uffff")||a.partNumber.localeCompare(b.partNumber));
}
export function partsDirectoryText(parts:DisplayPart[]){
 return parts.map(part=>part.partNumber+" — "+(part.partName||"Name not recorded")).join("\n");
}
export function filterDirectory(parts:DisplayPart[],query:string){
 const wanted=key(clean(query));
 return wanted?parts.filter(part=>[part.partNumber,part.partName,...part.otherNames].some(v=>key(v).includes(wanted))):parts;
}
function readDirectoryContext(storage:Pick<Storage,"getItem">){
 let manual=readDirectory(null),fleet:unknown[]=[],memory:unknown=null;
 const issues:string[]=[];
 try{manual=readDirectory(storage.getItem(PARTS_DIRECTORY_KEY));if(!manual.valid)issues.push("Saved directory could not be read.")}catch{manual={valid:false,entries:[],observed:[]};issues.push("Saved directory could not be read.")}
 try{const payload=readFleetPayload(storage.getItem(FLEET_STORAGE_KEY));if(payload.valid&&payload.supported)fleet=payload.buses;else issues.push("Repair records could not be read.")}catch{issues.push("Repair records could not be read.")}
 try{const raw=storage.getItem(PARTS_MEMORY_STORAGE_KEY);if(raw!==null){memory=JSON.parse(raw);if(!(Array.isArray(memory)||(record(memory)&&Array.isArray(memory.entries))))issues.push("Remembered parts could not be read.")}}catch{issues.push("Remembered parts could not be read.")}
 return {manual,fleet,memory,issues};
}
export function readDirectorySnapshot(storage:Pick<Storage,"getItem">){
 const {manual,fleet,memory,issues}=readDirectoryContext(storage);
 return {parts:directoryParts(fleet,memory,manual.entries,manual.observed),manualWritable:manual.valid,issues};
}
/* Once seen, a number belongs to the local reference even if the repair is
   later deleted or the one-entry-per-issue memory learns a different part.
   Only append observations; authoritative manual names are never replaced.
   No write on mere render, no write if anything was unreadable, and no write
   if the observation set is unchanged (avoids two tabs bouncing events). */
export function syncDirectorySnapshot(storage:Pick<Storage,"getItem"|"setItem">){
 const {manual,fleet,memory,issues}=readDirectoryContext(storage);
 const current=directoryParts(fleet,memory,[]);
 const captured=current.flatMap(part=>[part,...part.otherNames.map(partName=>({partNumber:part.partNumber,partName}))]);
 let observed=manual.observed;
 if(!issues.length){
  const next=normalizeObservations([...manual.observed,...captured]);
  if(next.length!==manual.observed.length){
   try{
    storage.setItem(PARTS_DIRECTORY_KEY,JSON.stringify({version:1,entries:manual.entries,observed:next}));
    observed=next;
   }catch{issues.push("Newly observed parts could not be retained.")}
  }
 }
 return {parts:directoryParts(fleet,memory,manual.entries,observed),manualWritable:manual.valid,issues};
}
export function saveDirectoryPart(storage:Pick<Storage,"getItem"|"setItem">,draft:DirectoryPart,editing:boolean){
 const partNumber=clean(draft.partNumber),partName=clean(draft.partName);
 if(!partNumber||!partName)return {ok:false,error:"Enter both a part number and name."};
 try{
  // Re-read the current directory before every save. Never mutate the repair
  // records, and don't let a new entry masquerade as a silent name edit.
  const current=readDirectory(storage.getItem(PARTS_DIRECTORY_KEY));
  if(!current.valid)return {ok:false,error:"The saved directory needs attention. Nothing was changed."};
  const existing=readDirectorySnapshot(storage).parts.find(p=>key(p.partNumber)===key(partNumber));
  if(existing&&!editing)return {ok:false,error:"That part number is already listed. Edit its name instead."};
  if(!existing&&editing)return {ok:false,error:"That part is no longer listed. Reopen the entry."};
  const next=[...current.entries.filter(p=>key(p.partNumber)!==key(partNumber)),{partNumber:existing?.partNumber||partNumber,partName}];
  storage.setItem(PARTS_DIRECTORY_KEY,JSON.stringify({version:1,entries:next,observed:current.observed}));
  return {ok:true,error:""};
 }catch{return {ok:false,error:"Not saved. This device refused the write; your entry is still open."}}
}
