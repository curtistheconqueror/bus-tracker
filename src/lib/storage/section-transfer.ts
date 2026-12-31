/* Moving one section of the app between two devices.

   The full backup is all or nothing, and that is the wrong shape for the thing
   that actually happens: a phone with today's Defect Log and last week's map,
   an iPad with today's map and last week's log. Importing either whole backup
   throws away the half the other device did better, so in practice neither ever
   gets imported and both devices drift.

   The awkward part is that the Defect Log and the Fleet Map are not separate
   stores. They are different FIELDS on the same bus record — `defects` on one
   side, `l` and `s` and the rest on the other — so "send me only the defects"
   means merging field-wise into records the other device already has, not
   replacing a file. That is what this module does, and it is the whole reason
   a plain export/import pair could never have covered it.

   Nothing here replaces wholesale. Incoming wins where the two devices describe
   the same thing, and anything only the receiving device has is kept, because
   the alternative is a mechanic's afternoon disappearing on somebody else's
   import. */

import {appendDamageLocation,keepNewerDamageMap,splitDamageLocation} from "../defects/bodywork-location.ts";

export type TransferKind="defect-log"|"down-sheet"|"fleet-map";

/* `carriesRemovals` drives what the import prompt promises, and it is a fact
   about the section rather than a display choice: the Defect Log and the Down
   Sheet both have a tombstone ledger, the Fleet Map has none — a bus is moved,
   never removed — so a map import genuinely cannot take anything away. Saying
   "anything only on this device is kept" on the two that CAN now remove records
   would be a promise the code no longer keeps. */
export const TRANSFER_KINDS:Record<TransferKind,{payloadKind:string;label:string;filePrefix:string;carriesRemovals:boolean}>={
 "defect-log":{payloadKind:"pace-south-defect-log-transfer",label:"Defect Log",filePrefix:"defect-log",carriesRemovals:true},
 "down-sheet":{payloadKind:"pace-south-down-sheet-transfer",label:"Down Sheet",filePrefix:"down-sheet",carriesRemovals:true},
 "fleet-map":{payloadKind:"pace-south-fleet-map-transfer",label:"Fleet Map",filePrefix:"fleet-map",carriesRemovals:false},
};

/* What belongs to the Defect Log and therefore travels with it. Everything else
   on a bus record is the map's, which is what keeps the two transfers from
   overwriting each other when both are sent. */
const DEFECT_FIELDS=["defects","pendingRepair"] as const;

/* And what belongs to the Down Sheet, which no transfer may assert.

   The Down Sheet is the source of truth for whether a bus is down. Entries get
   there off a photographed sheet or typed in by hand, and the map reads that
   membership back rather than deciding it: `reconcileDownSheetMembership` sets
   `down` from the active entries every time they change.

   A Fleet Map file carrying these fields breaks that. A map exported before a
   bus went on the sheet says down:false, and importing it stripped the badge
   off a bus whose Down Sheet entry was sitting right there untouched — the map
   page only re-reconciles when the entries change, and an import does not
   change them. So the map transfer does not carry them at all, and a merge
   keeps whatever the receiving device's own Down Sheet says. To move down
   status, move the Down Sheet. */
const DOWN_SHEET_FIELDS=["down","onDownSheet","downSheetReady"] as const;
/* A HOLD IS DEVICE-LOCAL, so it does not ride a transfer either. Curtis:
   "If someone is asked to hold a bus (like bay 12 guy) then they should know.
   It doesn't need to show up on everybody's screen." Transfers in this shop
   are how one device SEEDS another, so carrying holds would put one person's
   instructions on everybody's board by the back door — the same outcome the
   cloud change was made to prevent. Listing it here also means the merge's
   closing `...pick(current,MAP_EXCLUDED)` keeps the RECEIVER's own hold, so
   importing a board never clears what this phone was told to hold. (Named by
   its mechanism rather than by a line number: the first draft of this comment
   said "line 191", which was nine lines out the moment the comment itself was
   added, because the comment pushed the code down.) */
const HOLD_FIELDS=["hold"] as const;
const MAP_EXCLUDED=[...DEFECT_FIELDS,...DOWN_SHEET_FIELDS,...HOLD_FIELDS];

export type TransferBus={id?:string;n?:string;[key:string]:unknown};
/* `deleted` and `removedEntries` are the two tombstone ledgers, carried on a
   transfer for the same reason the cloud carries them: a removal cannot travel
   as an absence. Without them an import could only ever ADD to the receiver, so
   a sheet cleared on the phone could never be cleared on the iPad by file.

   Named exactly as CloudPullPayload names them, because they mean exactly the
   same thing and are applied by the same two functions. Both optional, so a file
   written by an older version still imports — its ledgers are simply absent and
   the drop is a no-op — and a file written by this version imports into an older
   app, which ignores keys it does not know. */
/* `ledger` rides the Down Sheet transfer because the Down Sheet is what a swap
   IS. Curtis scans from more than one device — "I will be scanning from
   multiple devices, period" — and a ledger that stayed device-local would leave
   each phone holding half the shop's tempo while a forecast read it as all of
   it. Merged on arrival, never replaced: a swap is an event that happened once
   on one device, so the union is the history. */
export type TransferPayload={kind:string;version:number;exportedAt:string;buses?:TransferBus[];entries?:unknown[];deleted?:Record<string,string>;removedEntries?:Record<string,string>;ledger?:unknown[]};

function busKey(bus:{n?:unknown;id?:unknown}){
 const number=String(bus?.n??"").trim();
 return number?"n:"+number.toLowerCase():"id:"+String(bus?.id??"").trim();
}
/* Fleet number first, id second. Two devices that were never seeded from the
   same backup generate different ids for the same bus, and the number is what a
   person means when they say 17549. */
function indexBuses(buses:TransferBus[]){
 const byKey=new Map<string,number>();
 buses.forEach((bus,index)=>{
  const number=String(bus?.n??"").trim();
  if(number)byKey.set("n:"+number.toLowerCase(),index);
  const id=String(bus?.id??"").trim();
  if(id&&!byKey.has("id:"+id))byKey.set("id:"+id,index);
 });
 return byKey;
}
function matchIndex(index:Map<string,number>,bus:TransferBus){
 const number=String(bus?.n??"").trim();
 if(number&&index.has("n:"+number.toLowerCase()))return index.get("n:"+number.toLowerCase())!;
 const id=String(bus?.id??"").trim();
 if(id&&index.has("id:"+id))return index.get("id:"+id)!;
 return -1;
}
function pick<T extends object>(source:T,keys:readonly string[]){
 const out:Record<string,unknown>={};
 for(const key of keys)if(key in source)out[key]=(source as Record<string,unknown>)[key];
 return out;
}
function omit<T extends object>(source:T,keys:readonly string[]){
 const out:Record<string,unknown>={};
 for(const [key,value] of Object.entries(source))if(!keys.includes(key))out[key]=value;
 return out;
}

function envelope(kind:TransferKind,body:Partial<TransferPayload>,now=new Date().toISOString()):TransferPayload{
 return {kind:TRANSFER_KINDS[kind].payloadKind,version:1,exportedAt:now,...body};
}

/* The ledger is omitted rather than sent empty: a file with no removals to carry
   should look exactly like the files this app wrote before it could carry any. */
export function exportDefectLogPayload(buses:TransferBus[],now?:string,deleted?:Record<string,string>){
 const removals=deleted&&Object.keys(deleted).length?{deleted}:{};
 return envelope("defect-log",{buses:buses.map(bus=>({id:bus.id,n:bus.n,...pick(bus,DEFECT_FIELDS)})),...removals},now);
}
export function exportFleetMapPayload(buses:TransferBus[],now?:string){
 return envelope("fleet-map",{buses:buses.map(bus=>omit(bus,MAP_EXCLUDED))},now);
}
export function exportDownSheetPayload(entries:unknown[],now?:string,removedEntries?:Record<string,string>,ledger?:unknown[]){
 const removals=removedEntries&&Object.keys(removedEntries).length?{removedEntries}:{};
 /* Omitted when empty rather than written as [], so a file from a device that
    has never scanned says nothing about the ledger instead of appearing to
    assert an empty one. Same rule the tombstones above follow. */
 const history=ledger&&ledger.length?{ledger}:{};
 return envelope("down-sheet",{entries,...removals,...history},now);
}

export type TransferRead={ok:true;kind:TransferKind;payload:TransferPayload}|{ok:false;error:string};

/* Names the section it actually is, so a Down Sheet file dropped on the Defect
   Log says so rather than "not valid" — which is what a whole-backup import
   said to every one of these files before they existed. */
export function readTransferPayload(text:string,expected:TransferKind):TransferRead{
 let parsed:TransferPayload;
 try{parsed=JSON.parse(text) as TransferPayload}catch{return {ok:false,error:"That file is not readable. Send the exported file itself rather than a copy of the text."}}
 const kind=String(parsed?.kind??"");
 if(kind===TRANSFER_KINDS[expected].payloadKind)return {ok:true,kind:expected,payload:parsed};
 const other=(Object.keys(TRANSFER_KINDS) as TransferKind[]).find(key=>TRANSFER_KINDS[key].payloadKind===kind);
 if(other)return {ok:false,error:"That is a "+TRANSFER_KINDS[other].label+" file. Import it on the "+TRANSFER_KINDS[other].label+" page instead."};
 if(kind==="pace-south-fleet-board-backup")return {ok:false,error:"That is a full backup, not a "+TRANSFER_KINDS[expected].label+" transfer. Use MASTER IMPORT in Settings, which replaces everything on this device."};
 if(kind.startsWith("fleet-"))return {ok:false,error:"That is a report, not a transfer. Reports are for reading and cannot be imported. Use EXPORT "+TRANSFER_KINDS[expected].label.toUpperCase()+" on the other device instead."};
 return {ok:false,error:"That file is not a "+TRANSFER_KINDS[expected].label+" transfer, and nothing was changed."};
}

export type MergeReport={updated:number;added:number;unmatched:string[]};

/* Defects merge by their own id: the same defect edited on both devices takes
   the incoming version except that damage maps use their own edit revision. A
   defect only the receiving device has is kept. A
   bus the receiving device has never heard of is reported rather than invented,
   because giving it a home on the map is the map transfer's job and guessing
   one here would drop a bus into a parking space that may already be full. */
export function mergeDefectLog<T extends TransferBus>(local:T[],payload:TransferPayload){
 const incoming=Array.isArray(payload?.buses)?payload.buses:[];
 const index=indexBuses(local);
 const next=local.slice();
 const report:MergeReport={updated:0,added:0,unmatched:[]};
 for(const bus of incoming){
  const at=matchIndex(index,bus);
  if(at<0){report.unmatched.push(String(bus?.n??bus?.id??"unknown"));continue}
  const current=next[at] as TransferBus;
  const mine=Array.isArray(current.defects)?current.defects as {id?:string;details?:string;damageMapEditedAt?:unknown;damageLocation?:unknown;damageMark?:unknown;damageMarks?:unknown;furtherDiagnosisRequired?:boolean;intentionalSeparateReport?:true}[]:[];
  const theirs=Array.isArray(bus.defects)?bus.defects as typeof mine:[];
  const merged=mine.slice();
  const positions=new Map(mine.map((defect,position)=>[String(defect?.id??""),position]));
  for(const defect of theirs){
   const id=String(defect?.id??"");
   const position=id?positions.get(id):undefined;
   if(position===undefined){merged.push(defect);positions.set(id,merged.length-1)}
   else{
    const kept=keepNewerDamageMap(merged[position],defect);
    if(kept!==defect&&typeof defect.details==="string"){
     const {notes}=splitDamageLocation(defect.details,defect.damageLocation);
     kept.details=typeof kept.damageLocation==="string"?appendDamageLocation(notes,kept.damageLocation):notes;
    }
    // Legacy snapshots lacking this optional field do not explicitly clear it.
    const prior=merged[position];
    merged[position]=typeof kept.furtherDiagnosisRequired!=="boolean"&&typeof prior.furtherDiagnosisRequired==="boolean"?{...kept,furtherDiagnosisRequired:prior.furtherDiagnosisRequired}:kept;
    if(prior.intentionalSeparateReport===true&&merged[position].intentionalSeparateReport!==true)merged[position]={...merged[position],intentionalSeparateReport:true};
   }
  }
  next[at]={...current,defects:merged,...("pendingRepair" in bus?{pendingRepair:bus.pendingRepair}:{})} as T;
  report.updated++;
 }
 return {buses:next,report};
}

/* The map is where a bus lives, so a bus the receiving device does not have is
   added rather than skipped: the incoming record carries a location, which is
   the one thing a new bus needs. Its defects arrive empty and stay empty until
   a Defect Log transfer brings them. */
export function mergeFleetMap<T extends TransferBus>(local:T[],payload:TransferPayload){
 const incoming=Array.isArray(payload?.buses)?payload.buses:[];
 const index=indexBuses(local);
 const next=local.slice();
 const report:MergeReport={updated:0,added:0,unmatched:[]};
 for(const bus of incoming){
  const at=matchIndex(index,bus);
  /* Stripped on the way in as well as on the way out, so a file written by an
     older version, or edited by hand, still cannot assert down status. */
  const mapFields=omit(bus,MAP_EXCLUDED);
  if(at<0){
   /* pendingRepair is a defect field, so a map transfer never carries one. A
      bus arriving without it needs the empty string rather than nothing, for
      the same reason. */
   /* A bus arriving with the map is not on this device's Down Sheet, because
      this device's Down Sheet has never heard of it. It gets its badge when a
      Down Sheet transfer brings the entry. */
   next.push({...mapFields,defects:[],pendingRepair:"",down:false,onDownSheet:false} as unknown as T);
   index.set(busKey(bus),next.length-1);
   report.added++;
   continue;
  }
  const current=next[at] as TransferBus;
  /* The receiving device's defects survive untouched. Sending a map must never
     be a way of quietly clearing somebody's Defect Log.

     Copied with `pick`, which only carries keys that are actually there.
     Writing them back unconditionally set `pendingRepair` to undefined on any
     bus that had never had one, and the Facility Map calls .trim() on it while
     filtering — so importing a map crashed the page rather than moving a bus. */
  /* The local id is kept, always. `mapFields` carries the sending device's id,
     and letting it through re-keyed the bus — which orphaned the RECEIVING
     device's own Down Sheet entries, since those point at the id it had before
     the import, and its buses silently lost their badges. A transfer moves
     what a record says, never what it is called here. */
  next[at]={...current,...mapFields,id:current.id,...pick(current,MAP_EXCLUDED)} as T;
  report.updated++;
 }
 return {buses:next,report};
}

/* Entries merge by id, incoming wins, and an entry only this device has stays
   on the sheet. A bus scheduled here and not there is still scheduled here. */
export function mergeDownSheet<T extends {id?:string}>(local:T[],payload:TransferPayload,buses:TransferBus[]=[]){
 /* An entry points at a bus by the SENDING device's id, and the receiving
    device may call that bus something else — two devices set up separately give
    the same bus different ids. Reconciliation matches on id, so an entry
    arriving with a foreign one put no badge on anything.

    Re-pointed here by fleet number, which is the one name both devices agree
    on. This is also what makes the order of the transfers stop mattering: the
    sheet finds its buses whether or not the map came first. */
 const byNumber=new Map(buses.map(bus=>[String(bus?.n??"").trim().toLowerCase(),String(bus?.id??"")]).filter(([number,id])=>number&&id));
 const repoint=(entry:T)=>{
  const number=String((entry as {busNumber?:unknown})?.busNumber??"").trim().toLowerCase();
  const localId=number?byNumber.get(number):undefined;
  return localId&&localId!==(entry as {busId?:unknown}).busId?{...entry,busId:localId}:entry;
 };
 const incoming=(Array.isArray(payload?.entries)?payload.entries as T[]:[]).map(repoint);
 const next=local.slice();
 const positions=new Map(local.map((entry,position)=>[String(entry?.id??""),position]));
 const report:MergeReport={updated:0,added:0,unmatched:[]};
 for(const entry of incoming){
  const id=String(entry?.id??"");
  const position=id?positions.get(id):undefined;
  if(position===undefined){next.push(entry);positions.set(id,next.length-1);report.added++}
  else {next[position]=entry;report.updated++}
 }
 return {entries:next,report};
}

export function transferFilename(kind:TransferKind,now=new Date()){
 return "pace-"+TRANSFER_KINDS[kind].filePrefix+"-"+now.toISOString().slice(0,10)+".json";
}

export function mergeSummary(kind:TransferKind,report:MergeReport,removed=0){
 const label=TRANSFER_KINDS[kind].label;
 const parts=[report.updated+" updated"];
 if(report.added)parts.push(report.added+" added");
 /* Counted separately and named plainly. Added and updated are both a record
    arriving; this is a record LEAVING, which is the one outcome somebody would
    want to know about without having to go and look. */
 if(removed)parts.push(removed+" removed");
 const lines=[label+" imported: "+parts.join(", ")+"."];
 if(report.unmatched.length)lines.push("Not on this device, so skipped: "+report.unmatched.slice(0,12).join(", ")+(report.unmatched.length>12?" and "+(report.unmatched.length-12)+" more":"")+". Import the Fleet Map first to add them.");
 return lines.join("\n");
}
