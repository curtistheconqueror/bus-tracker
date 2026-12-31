import {reportReturnIdentity} from "./report-returns.ts";
import {isExpiredServiceHandoff,isServiceHandoff} from "./service-handoff.ts";
import {damageMapRevision,exactDamageMark,nextDamageMapRevision,sameDamageMap,withAcceptedDamageMap,recordedDamageLocation,sameDamageMark,storedDamageMarks,showExteriorDamageMap} from "./bodywork-location.ts";
import {defectSupportingDetails,defectSummary,hasWorkState,isUnresolved,mergeReportAttempts,normalizeDefects,ROAD_CALL_KEY,type DefectState,type StructuredDefect} from "./repair-catalog.ts";
import {applyRoadCall,clearRoadCall,type RoadCallEvent} from "../fleet/road-calls.ts";
import {estimateFromHours,normalizeRepairTimeEstimate} from "../down-sheet/repair-time-estimates.ts";
import {downSheetDefectIds} from "../down-sheet/down-sheet-sync.ts";
import {roadServiceStatus,statusForLocation,type FleetStatus} from "../fleet/smart-status.ts";
import {stampOperationalChange} from "../shared/operational-time.ts";
/* The plain name of a parking space, for reports that leave the app. Lived on
   the Defect Log page, then here; now re-exported from location-label.ts,
   which is the one copy that knows a trouble bay from the rest of the garage.
   Kept exported from here because every caller already imports it from this
   module. */
import {locationLabel} from "../fleet/location-label.ts";
export {locationLabel};

export type DefectLogFleetBus={
 id:string;n:string;s:FleetStatus;l:string;mechanic?:string;shift?:string;roadcall?:boolean;down?:boolean;
 parkedAt?:string;lastLocationChangeAt?:string;lastStatusChangeAt?:string;pendingRepair?:string;defects?:StructuredDefect[];bay12Watch?:boolean;
 /* Dated breakdowns out on the road, appended and never rewritten. The card
    shows the last seven days of them; the rest stay for the pattern. */
 roadCalls?:RoadCallEvent[];
};

export type DefectLogDownEntry={
 id:string;defectId?:string;busId:string;busNumber:string;category:string;repair:string;customReason:string;
 /* Set on a row this app created, absent on a row off the office's scanned
    sheet. `src/lib/down-sheet/entry-origin.ts` owns what it means. */
 addedInApp?:true;
 /* Carried through because a modern entry writes one record per card, so the
    cards are what say which defects the sheet has. Optional: an entry stored
    before cards existed has none. */
 repairItems?:{id:string;category:string;repair:string;details:string;done?:boolean}[];
 assignmentType:"Mechanic"|"Vendor";assignedTo:string;section:"Pending"|"Accident"|"Scheduled Repair"|"Inspection"|"Vendor Repair"|"Roadcall"|"Other";
 shift:"1st"|"2nd"|"3rd";workflow:"Scheduled"|"In Progress"|"Waiting for Parts"|"On Hold"|"Completed"|"Deferred";
 operationalStatus:FleetStatus;priority:"Routine"|"High"|"Critical";timeEstimate:ReturnType<typeof normalizeRepairTimeEstimate>;
 createdAt:string;updatedAt:string;updatedBy:string;completedAt:string;history:{at:string;initials:string;action:string}[];
};

export type DefectLogRecord={bus:DefectLogFleetBus;defect:StructuredDefect;createdAt:string;updatedAt:string;onDownSheet:boolean;
 /* The entry that has this exact defect on the sheet, when one does. Carried on
    the record so a card can say WHICH defect put the bus on the sheet, and what
    the sheet says about it, without re-deriving the link at render time. */
 downSheetEntry?:DefectLogDownEntry};
export type DefectLogBusGroup={bus:DefectLogFleetBus;records:DefectLogRecord[];updatedAt:string};

export function isPendingDownSheetRecord(record:DefectLogRecord,activeDownBusIds:ReadonlySet<string>){
 if(!isUnresolved(record.defect)||record.onDownSheet||activeDownBusIds.has(record.bus.id))return false;
 const quarantineText=[
  record.defect.category,record.defect.issue,record.defect.details,
  record.defect.diagnosticNote,record.defect.actionTaken,
 ].filter(Boolean).join(" ");
 return record.bus.s==="out"||/\bquarantin(?:e|ed)\b/i.test(quarantineText);
}

export function isDefectLogCleanupCandidate(record:DefectLogRecord,activeDownBusIds:ReadonlySet<string>){
 if(record.defect.defectLogHiddenAt)return false;
 if(record.defect.source==="defect-log"&&isUnresolved(record.defect))return false;
 if(!isUnresolved(record.defect))return true;
 return record.bus.s==="out"||activeDownBusIds.has(record.bus.id);
}

/* Which record on which bus. It used to take bare defect ids and walk the WHOLE
   fleet hiding every match, which is only safe while no two buses can hold the
   same id - and changing a bus number used to make exactly that pair. Curtis
   moved a defect to the right bus, tidied the leftover off the wrong one, and
   the tidy-up reached across and hid the good copy too: two defects on Bus
   17532 the log would not draw and the duplicate check would not let him log
   again. Saying the bus out loud is what stops a removal travelling. */
export type DefectLogHideTarget={busId:string;defectId:string};
export function hideDefectLogRecords(fleet:DefectLogFleetBus[],targets:Iterable<DefectLogHideTarget>,now=new Date().toISOString()){
 const byBus=new Map<string,Set<string>>();
 for(const target of targets)(byBus.get(target.busId)||byBus.set(target.busId,new Set()).get(target.busId)!).add(target.defectId);
 if(!byBus.size)return fleet;
 return fleet.map(bus=>{
  const hiddenIds=byBus.get(bus.id);
  if(!hiddenIds)return bus;
  const defects=normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id);
  if(!defects.some(defect=>hiddenIds.has(defect.id)))return bus;
  return {...bus,defects:defects.map(defect=>hiddenIds.has(defect.id)?{...defect,defectLogHiddenAt:now}:defect)};
 });
}

/* The bus a record is leaving, if it is leaving one.

   A defect id belongs to exactly ONE bus. Changing the bus number in the editor
   used to COPY rather than move: the save looked for the id on the bus it was
   handed, did not find it, and appended - leaving the original in place on the
   old bus under the same id. Two buses holding one id is corruption everywhere
   it touches, because the Down Sheet link map, the log's hide flag and the
   cloud's own row key are all keyed by defect id alone. */
function busHoldingDefect(fleet:DefectLogFleetBus[],defectId:string,exceptBusId:string){
 return fleet.find(bus=>bus.id!==exceptBusId&&normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id).some(defect=>defect.id===defectId));
}
/* Takes the record off the bus it came from and leaves that bus otherwise
   alone. pendingRepair is rebuilt because it is a summary of the defects that
   are left; `s` is deliberately NOT recomputed, because a bus's status is a
   call somebody made about the bus and a repair moving off it is not new
   information about whether it can run. */
function takeDefectOffBus(fleet:DefectLogFleetBus[],busId:string,defectId:string,downEntries:DefectLogDownEntry[]){
 return fleet.map(bus=>{
  if(bus.id!==busId)return bus;
  const kept=normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id).filter(defect=>defect.id!==defectId);
  /* down is re-read off the sheet, never decided here. If the repair that left
     was this bus's only active sheet entry, that entry has gone with it and the
     bus is no longer on the sheet - the DS badge has to follow, or the old bus
     keeps a flag for work now filed under another one. `s` is a different
     matter and is deliberately left alone: a bus's status is a call somebody
     made about the bus, and a repair moving off it is not new information
     about whether it can run. */
  return {...bus,defects:kept,pendingRepair:defectSummary(kept),down:downEntries.some(entry=>entry.busId===bus.id&&entry.workflow!=="Completed")};
 });
}

function shiftFromFleet(value?:string):"1st"|"2nd"|"3rd"{return value==="Evening"?"2nd":value==="Night"?"3rd":"1st"}
function workflowForState(state:DefectState):DefectLogDownEntry["workflow"]{return state==="completed"?"Completed":state==="deferred"?"Deferred":state==="in-progress"?"In Progress":"Scheduled"}

function repairStatus(bus:DefectLogFleetBus,defects:StructuredDefect[],state:DefectState){
 if(bus.s==="decommissioned")return bus.s;
 const repairAware={...bus,defects,pendingRepair:defectSummary(defects)};
 if(state==="in-progress")return "shop";
 if(defects.some(defect=>isUnresolved(defect)&&defect.operability==="down"))return "out";
 const located=statusForLocation(bus.l,bus.s,repairAware);
 if(located!==bus.s||bus.l.startsWith("east-")||bus.l.startsWith("west-")||bus.l.startsWith("road-")||bus.l.startsWith("garage-")||bus.l.startsWith("bay-")||bus.l.startsWith("body-"))return located;
 return bus.s==="service"||bus.s==="defect"?roadServiceStatus(repairAware):bus.s;
}

/* THE STATUS A BUS IS LEFT WITH WHEN RECORDS A SCAN FILED COME OFF IT, OR GO
   BACK ON.

   Filing a scan goes through `saveDefectLogRecord`, which moves the bus's
   status: a bus in service with its first open defect becomes DEFECT. Taking
   the scan back out rebuilt the defects and left that status standing — a cold
   read measured a bus on the road reading DEFECT with nothing on it, and a heat
   sheet does that to sixty buses in one press.

   So the status is worked out again, by the one rule a save uses, and ONLY
   WHILE THE STATUS IS STILL THE ONE THAT RULE GIVES for what the bus carries
   now. Anything else is a call somebody made since — in progress in the shop,
   held out by a foreman — and `takeDefectOffBus` above says why that is left
   alone: a record leaving is not new information about whether a bus can run.

   The clock is stamped only when the status actually moves, the way a save
   stamps it.

   It cannot give back a status the filing itself flattened. A bus marked OUT
   with nothing downing it became DEFECT when the scan filed on it, exactly as
   it would for a defect logged by hand, and nothing recorded what it had
   been. */
export function statusAfterDefectChange<T extends DefectLogFleetBus>(bus:T,before:StructuredDefect[],after:StructuredDefect[],now=new Date().toISOString()):T{
 const next={...bus,defects:after,pendingRepair:defectSummary(after)} as T;
 if(repairStatus(bus,before,"open")!==bus.s)return next;
 const s=repairStatus(bus,after,"open");
 return s===bus.s?next:stampOperationalChange(bus,{...next,s},now) as T;
}

export function activeDefectLogCount(fleet:DefectLogFleetBus[],now=Date.now()){
 return fleet.reduce((count,bus)=>count+normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id).filter(defect=>defect.source==="defect-log"&&isUnresolved(defect)&&!defect.defectLogHiddenAt&&!isExpiredServiceHandoff(defect,now)).length,0);
}
/* How far back the form looks before calling a new report a repeat of one the
   bus is already carrying.

   It was 48 hours, and the live board proved that too short: of the 25
   duplicate records found on it, two were typed into this form by hand on
   different days, the second one landing after the two-day window had closed.
   A fault reported Monday and reported again Thursday is the same fault; a
   week is not.

   Widening is safe because the guard only ever matches a record that is STILL
   UNRESOLVED and visible in the Defect Log. A finished or removed repair does
   not match, so a genuine recurrence still gets its own record
   no matter how soon it returns.

   The label is exported beside the number so the wording a mechanic reads
   cannot drift away from the rule the code enforces. */
export const RECENT_DUPLICATE_WINDOW_HOURS=120;
export const RECENT_DUPLICATE_WINDOW_LABEL="5 days";
const RECENT_DUPLICATE_WINDOW_MS=RECENT_DUPLICATE_WINDOW_HOURS*60*60*1000;
function sameRepairIdentity(left:StructuredDefect,right:StructuredDefect){
 return left.category.trim().toLowerCase()===right.category.trim().toLowerCase()&&left.issue.trim().toLowerCase()===right.issue.trim().toLowerCase();
}
export function recentDefectDuplicate(bus:DefectLogFleetBus,incoming:StructuredDefect,now=new Date().toISOString()){
 const currentTime=Date.parse(now);
 if(!Number.isFinite(currentTime)||!incoming.category.trim()||!incoming.issue.trim())return null;
 const current=normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id);
 // Reviewing an expired handoff must not collide with a fresh recurrence.
 if(isServiceHandoff(incoming)&&current.some(defect=>defect.id===incoming.id&&sameRepairIdentity(defect,incoming)))return null;
 const locations=storedDamageMarks(incoming);
 const sameExisting=current.find(defect=>defect.id===incoming.id&&sameRepairIdentity(defect,incoming));
 if(sameExisting&&(incoming.state==="completed"||!showExteriorDamageMap(incoming.category,incoming.issue)))return null;
 // A report already filed on this bus can be edited or lose its optional
 // marker. This is not a new report, a bus move, or a change to a known zone.
 if(showExteriorDamageMap(incoming.category,incoming.issue)&&current.some(defect=>{
  if(defect.id!==incoming.id||!sameRepairIdentity(defect,incoming))return false;
  if(!locations.length)return true;
  const previous=storedDamageMarks(defect);
  return locations.every(mark=>previous.some(old=>defect.intentionalSeparateReport===true?sameDamageMark(old,mark):exactDamageMark(old,mark)));
 }))return null;
 return current.filter(defect=>{
  if(defect.id===incoming.id||!isUnresolved(defect)||defect.defectLogHiddenAt||!sameRepairIdentity(defect,incoming)||isExpiredServiceHandoff(defect,currentTime))return false;
  const loggedTime=Date.parse(defect.createdAt||defect.updatedAt||""),age=currentTime-loggedTime;
  if(!Number.isFinite(loggedTime)||age<0||age>=RECENT_DUPLICATE_WINDOW_MS)return false;
  if(!locations.length)return true;
  const existingLocations=storedDamageMarks(defect);
  return !existingLocations.length||locations.every(mark=>existingLocations.some(old=>sameDamageMark(mark,old)));
 }).sort((a,b)=>Date.parse(b.createdAt||b.updatedAt||"")-Date.parse(a.createdAt||a.updatedAt||""))[0]||null;
}
/* A new-report decision is scoped to the draft and matching active record.
   Selection alone does not write it and an unexpected new match refuses save. */
export type SeparateReportOverride={busId:string;draftId:string;duplicateId:string;duplicateIdentity:string};
/* Every defect an active sheet entry is writing to, and the entry doing it.

   It used to read only the entry's STATED defectId, which named at most one
   record and is empty on every entry typed in by hand. A bus could sit on the
   sheet for a fault open in the log and no record would know it. Asking the
   sheet's own downSheetDefectIds covers all four doors — the stated id, the
   ids an entry mints per card, and the record a card adopts because the bus
   already had it. */
function downSheetEntryByDefectId(fleet:DefectLogFleetBus[],downEntries:DefectLogDownEntry[]){
 const linked=new Map<string,DefectLogDownEntry>();
 for(const entry of downEntries){
  if(entry.workflow==="Completed")continue;
  const bus=fleet.find(item=>item.id===entry.busId);
  if(!bus)continue;
  for(const id of downSheetDefectIds(entry,normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id)))
   /* First entry wins. Two active entries for one bus is already blocked on
      save, so this only decides a tie that should not exist. */
   if(!linked.has(id))linked.set(id,entry);
 }
 return linked;
}

export function defectLogRecords(fleet:DefectLogFleetBus[],downEntries:DefectLogDownEntry[]):DefectLogRecord[]{
 const linked=downSheetEntryByDefectId(fleet,downEntries);
 return fleet.flatMap(bus=>normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id).filter(defect=>defect.source==="defect-log").map(defect=>{
  const createdAt=defect.createdAt||bus.parkedAt||new Date(0).toISOString();
  const downSheetEntry=linked.get(defect.id);
  return {bus,defect,createdAt,updatedAt:defect.updatedAt||createdAt,onDownSheet:Boolean(downSheetEntry),
   ...(downSheetEntry?{downSheetEntry}:{})};
 })).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
}

/* What the sheet says about a repair, in one line, for the banner on the
   defect. The workflow leads because it answers "is anybody on it"; the shift
   and the name answer "who". */
export function downSheetEntryLabel(entry:DefectLogDownEntry){
 const who=entry.assignmentType==="Vendor"
  ?(entry.assignedTo.trim()?"Vendor: "+entry.assignedTo.trim():"Vendor")
  :entry.assignedTo.trim().toUpperCase();
 return [entry.workflow,entry.shift?entry.shift+" shift":"",entry.section,who].map(part=>String(part||"").trim()).filter(Boolean).join(" · ");
}

/* The active entries for a bus that no defect listed under it accounts for.

   A bus can be on the sheet for something that was never typed into the Defect
   Log — a scan, or a repair logged straight onto the sheet — and in that case
   the DS badge on the card is true while none of the defects under it carries
   the banner. Saying so is the difference between "the app is not telling me
   which one" and "none of these is the one". */
export function unexplainedDownSheetEntries(records:DefectLogRecord[],busId:string,downEntries:DefectLogDownEntry[]){
 const named=new Set(records.filter(record=>record.downSheetEntry).map(record=>record.downSheetEntry!.id));
 return downEntries.filter(entry=>entry.busId===busId&&entry.workflow!=="Completed"&&!named.has(entry.id));
}
/* The card's age is independent of search and feed windows. Use the original
   logged stamp, not the record's parking-date fallback or its last edit. */
export function oldestActiveDefectLoggedAtByBus(records:readonly DefectLogRecord[]):ReadonlyMap<string,string>{
 const oldest=new Map<string,{stamp:string;time:number}>();
 for(const {bus,defect} of records){
  if(!isUnresolved(defect)||defect.defectLogHiddenAt||!defect.createdAt)continue;
  const time=Date.parse(defect.createdAt);
  if(!Number.isFinite(time))continue;
  const previous=oldest.get(bus.id);
  if(!previous||time<previous.time)oldest.set(bus.id,{stamp:defect.createdAt,time});
 }
 return new Map([...oldest].map(([busId,{stamp}])=>[busId,stamp]));
}

export function activeDefectLogRecords(records:readonly DefectLogRecord[],now=Date.now()){
 return records.filter(record=>!record.defect.defectLogHiddenAt&&!isExpiredServiceHandoff(record.defect,now));
}

export function expiredServiceHandoffRecords(records:readonly DefectLogRecord[],now=Date.now()){
 return records.filter(record=>isUnresolved(record.defect)&&isExpiredServiceHandoff(record.defect,now));
}

export function groupDefectLogRecords(records:DefectLogRecord[]):DefectLogBusGroup[]{
 const groups=new Map<string,DefectLogBusGroup>();
 records.forEach(record=>{
  const current=groups.get(record.bus.id);
  if(current){current.records.push(record);if(record.updatedAt>current.updatedAt)current.updatedAt=record.updatedAt}
  else groups.set(record.bus.id,{bus:record.bus,records:[record],updatedAt:record.updatedAt});
 });
 return [...groups.values()].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
}

/* Returns take the UNION of what is stored and what is being saved, rather than
   letting the spread pick a winner. An editor opened before a return was
   stamped carries the older, shorter list, and would otherwise overwrite the
   stamp with its stale copy — losing a return silently, which is the one thing
   a tally must never do. Absent stays absent so no fingerprint moves. */
function attemptsPatch(existing:StructuredDefect|undefined,incoming:StructuredDefect){
 const merged=mergeReportAttempts(existing?.reportAttempts,incoming.reportAttempts);
 return merged.length?{reportAttempts:merged}:{};
}

export function findFleetDefect(fleet:DefectLogFleetBus[],id:string){
 for(const bus of fleet){
  const found=normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id).find(defect=>defect.id===id);
  if(found)return found;
 }
 return undefined;
}

// Map Undo belongs only in the draft. A saved mark change never creates
// a whole-report Undo entry; existing lifecycle actions still own the report.
export function canUndoSavedDefect(previous:StructuredDefect|undefined,saved:StructuredDefect|undefined){
 return damageMapRevision(previous?.damageMapEditedAt)===damageMapRevision(saved?.damageMapEditedAt);
}

export function saveDefectLogRecord(
 fleet:DefectLogFleetBus[],
 downEntries:DefectLogDownEntry[],
 busId:string,
 incoming:StructuredDefect,
 onDownSheet:boolean,
 now=new Date().toISOString(),
 original?:StructuredDefect,
 separateReportOverride?:SeparateReportOverride,
){
 const bus=fleet.find(item=>item.id===busId);
 if(!bus)return {fleet,downEntries,error:"missing-bus" as const};
 const current=normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id);
 const existing=current.find(defect=>defect.id===incoming.id);
 /* Any OTHER bus still holding this id. Checked on every save, not only when
    the bus number changed, because the invariant is "one bus per defect id"
    and a pair that already went wrong has to be able to heal: saving either
    copy collapses them back to one. Only the arrival is called a move - a
    stray copy being swept up is a repair, not a decision somebody made. */
 const strayOn=busHoldingDefect(fleet,incoming.id,bus.id);
 const leaving=existing?undefined:strayOn;
 const prior=existing??(leaving?normalizeDefects(leaving.defects,leaving.pendingRepair||"",leaving.id).find(defect=>defect.id===incoming.id):undefined);
 const revision=damageMapRevision(prior?.damageMapEditedAt);
 if(prior&&revision!==damageMapRevision(incoming.damageMapEditedAt)){
  const compatibleCategory=showExteriorDamageMap(original?.category??"",original?.issue??"")===showExteriorDamageMap(incoming.category,incoming.issue);
  if(!original||original.id!==incoming.id||!compatibleCategory||!sameDamageMap(original,incoming))return {fleet,downEntries,error:"stale-damage-map" as const};
  incoming=withAcceptedDamageMap(prior,incoming);
 }
 const duplicate=incoming.issue==="Manual entry"||incoming.issue==="Unspecified issue"?null:recentDefectDuplicate(bus,incoming,now);
 const deliberateNew=Boolean(duplicate&&!prior&&separateReportOverride
  &&separateReportOverride.busId===bus.id&&separateReportOverride.draftId===incoming.id
  &&separateReportOverride.duplicateId===duplicate.id
  &&separateReportOverride.duplicateIdentity===reportReturnIdentity(duplicate));
 if(separateReportOverride&&!deliberateNew)return {fleet,downEntries,error:"stale-duplicate-choice" as const,duplicate:duplicate??undefined};
 if(duplicate&&!deliberateNew)return {fleet,downEntries,error:"recent-duplicate" as const,duplicate};
 const state=incoming.state;
 /* THE TWO FIELDS THAT ARE DELETED RATHER THAN SET TO UNDEFINED are taken from
   the incoming record instead of being left to the spread.

   `{...existing,...incoming}` cannot express "this field is gone". Both
   setDefectWorkState and setDownSheetRecommendation DELETE their key when the
   last tick comes off — deliberately, to keep stored records clean — and a
   missing key does not override the one `existing` still carries. So the value
   came straight back on the next read and the untick looked like it had not
   worked.

   `parts` is the third, found by a reviewer rather than by me: `withDefectParts`
   deletes it when a repair comes back down to one part, so a record that had
   held two kept both after a REMOVE, and after unticking PARTS USED entirely -
   `normalizeDefectParts` read them straight back off the stored array. Exactly
   the shape of the two below, in a change whose own comment pointed at this
   line and did not follow it.

   workStates was fixed when it was found; downSheetRecommendation had the same
   bug and was found the same way, by driving the button in a browser and
   reading the record back. Turning RECOMMEND FOR DOWN SHEET off did nothing
   that survived a save — in the editor, and on the two surfaces that list
   recommendations. Anything else added to repair-catalog.ts that deletes its
   key belongs on this line too; grep it for `delete next.`.

   Every caller passes a complete defect built from the record it is editing,
   never a partial patch, so reading these straight off the incoming copy is
   what the callers already mean. A future caller that passes a patch would
   have to carry both fields with it. */
 const location=recordedDamageLocation(incoming), marks=location?[]:storedDamageMarks(incoming);
 const before=prior&&!recordedDamageLocation(prior)?storedDamageMarks(prior):[];
 const changed=location!==(prior?recordedDamageLocation(prior):"")||before.length!==marks.length||before.some((mark,i)=>!exactDamageMark(mark,marks[i]));
 const damageMapEditedAt=changed?nextDamageMapRevision(revision,now):revision||undefined;
 if(changed&&!damageMapEditedAt)return {fleet,downEntries,error:"damage-map-revision-unavailable" as const};
 // An untouched checkbox in an older/open draft must not overwrite a newer
 // tag. A deliberate false is different from an absent field on a legacy record.
 const diagnosisFlag=original?.id===incoming.id&&original.furtherDiagnosisRequired===incoming.furtherDiagnosisRequired
  ?prior?.furtherDiagnosisRequired:typeof incoming.furtherDiagnosisRequired==="boolean"?incoming.furtherDiagnosisRequired:prior?.furtherDiagnosisRequired;
 const defect:StructuredDefect={...existing,...incoming,workStates:incoming.workStates,downSheetRecommendation:incoming.downSheetRecommendation,parts:incoming.parts,furtherDiagnosisRequired:diagnosisFlag,damageLocation:location||undefined,damageMark:marks.at(-1),damageMarks:marks.length>1?marks:undefined,damageMapEditedAt,...attemptsPatch(existing,incoming),...(deliberateNew||prior?.intentionalSeparateReport===true?{intentionalSeparateReport:true as const}:{}),createdAt:isServiceHandoff(incoming)?prior?.createdAt||now:existing?.createdAt||incoming.createdAt||now,updatedAt:now,completedAt:state==="completed"?(incoming.completedAt||now):"",reportedLocation:existing?.reportedLocation||incoming.reportedLocation||bus.l,source:incoming.source||existing?.source||"defect-log",...(leaving?{movedFromBusNumber:leaving.n,movedAt:now}:{})},supportingDetails=defectSupportingDetails(defect);
 const defects=existing?current.map(item=>item.id===defect.id?defect:item):[...current,defect];
 const existingDown=downEntries.find(entry=>entry.defectId===defect.id);
 let nextDown=downEntries;
 if(onDownSheet&&state!=="completed"){
  const workflow=workflowForState(state),historyItem={at:now,initials:defect.reportedBy||"",action:existingDown?"Updated from Defect Log":"Added from Defect Log"};
  /* busId as well as busNumber. The update branch renamed the entry's bus and
     left its id pointing at the old one, so a moved repair showed the new
     number on a sheet row still filed under the bus it left. */
  const linked:DefectLogDownEntry=existingDown?{...existingDown,busId:bus.id,busNumber:bus.n,category:defect.category,repair:defect.issue,customReason:supportingDetails,workflow,operationalStatus:defect.operability==="down"?"out":state==="in-progress"?"shop":"defect",updatedAt:now,updatedBy:defect.reportedBy||existingDown.updatedBy,completedAt:"",history:[...(existingDown.history||[]),historyItem]}:{/* ADDED VIA APP. A row created by ticking DOWN SHEET in the Defect Log, by the DEFERRED board, by RECOMMENDED or by the evening review has never been on the office's scanned paper. Stamped only on the NEW branch: the update branch above is writing onto a row that already exists and whose origin is already recorded, and overwriting that would relabel a row read off the office's sheet as the app's own. Cleared by the next scan that names the bus - see src/lib/down-sheet/entry-origin.ts. */addedInApp:true as const,id:"repair-"+defect.id,defectId:defect.id,busId:bus.id,busNumber:bus.n,category:defect.category,repair:defect.issue,customReason:supportingDetails,assignmentType:"Mechanic",assignedTo:bus.mechanic||"",section:bus.roadcall?"Roadcall":"Pending",shift:shiftFromFleet(bus.shift),workflow,operationalStatus:defect.operability==="down"?"out":state==="in-progress"?"shop":"defect",priority:defect.operability==="down"?"High":"Routine",timeEstimate:estimateFromHours(defect.estimateHours,defect.category,defect.issue),createdAt:defect.createdAt||now,updatedAt:now,updatedBy:defect.reportedBy||"",completedAt:"",history:[historyItem]};
  nextDown=existingDown?downEntries.map(entry=>entry.id===existingDown.id?linked:entry):[linked,...downEntries];
 }else if(existingDown&&existingDown.workflow!=="Completed"){
  nextDown=downEntries.map(entry=>entry.id===existingDown.id?{...entry,workflow:"Completed",completedAt:now,updatedAt:now,updatedBy:defect.reportedBy||entry.updatedBy,history:[...(entry.history||[]),{at:now,initials:defect.reportedBy||"",action:state==="completed"?"Repair completed from Defect Log":"Removed from active Down Sheet"}]}:entry);
 }
 const hasActiveDown=nextDown.some(entry=>entry.busId===bus.id&&entry.workflow!=="Completed");
 const nextBusBase={...bus,defects,pendingRepair:defectSummary(defects),down:hasActiveDown};
 // A servicer handoff is not a clearance decision. A handoff with a
 // removal-from-service choice can hold the vehicle, but routine cleaning
 // must not release an existing hold or change the current vehicle status.
 const handoffStatus=isServiceHandoff(defect)&&state==="open"&&!onDownSheet
  ?(bus.s==="decommissioned"?bus.s:defects.some(item=>isUnresolved(item)&&item.operability==="down")?"out":bus.s)
  :repairStatus(nextBusBase,defects,state);
 const nextBus=stampOperationalChange(bus,{...nextBusBase,s:handoffStatus},now) as DefectLogFleetBus;
 const placed=fleet.map(item=>item.id===bus.id?nextBus:item);
 const nextFleet=strayOn?takeDefectOffBus(placed,strayOn.id,defect.id,nextDown):placed;

 /* A road call is recorded the moment the box goes from unticked to ticked,
    and only then.

    The transition is what matters, not the box's state: re-saving a repair
    that road-called last week must not record a second breakdown, or the
    count that makes a pattern visible becomes a count of how many times
    somebody opened the form. `existing` is the record as it was stored before
    this save, which is the only place that answer can come from. */
 const wasRoadCall=Boolean(existing&&hasWorkState(existing,ROAD_CALL_KEY)),isRoadCall=hasWorkState(defect,ROAD_CALL_KEY);
 if(isRoadCall&&!wasRoadCall){
  const applied=applyRoadCall(nextFleet,bus.id,
   {id:"road-call-"+defect.id+"-"+now,at:now,by:defect.reportedBy||undefined,defectId:defect.id},undefined,now);
  return {fleet:applied.fleet,downEntries:nextDown,error:null,roadCall:{moved:applied.moved,target:applied.target}};
 }
 /* Taking the tick back. Inside the undo window the whole thing is withdrawn -
    the event and the move it caused - because a wrong tap never happened.
    Outside it the flag still comes off, but the breakdown stays recorded. */
 if(!isRoadCall&&wasRoadCall){
  const cleared=clearRoadCall(nextFleet,bus.id,now);
  return {fleet:cleared.fleet,downEntries:nextDown,error:null,roadCall:{withdrawn:cleared.withdrawn,restored:cleared.restored}};
 }
 return {fleet:nextFleet,downEntries:nextDown,error:null};
}

export function returnDefectLogBusToService(
 fleet:DefectLogFleetBus[],
 downEntries:DefectLogDownEntry[],
 busId:string,
 defectId:string,
 now=new Date().toISOString(),
){
 const bus=fleet.find(item=>item.id===busId);
 if(!bus)return {fleet,downEntries,status:null,error:"missing-bus" as const};
 if(bus.s==="decommissioned")return {fleet,downEntries,status:bus.s,error:"decommissioned" as const};
 const current=normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id),target=current.find(defect=>defect.id===defectId);
 if(!target||target.source!=="defect-log")return {fleet,downEntries,status:bus.s,error:"missing-defect" as const};
 const defects=current.map(defect=>defect.id===defectId?{...defect,operability:"service" as const,state:defect.state==="in-progress"?"open" as const:defect.state,updatedAt:now}:defect);
 const status:FleetStatus=defects.some(defect=>isUnresolved(defect)&&defect.operability==="down")?"out":"defect";
 const nextBus=stampOperationalChange(bus,{...bus,s:status,defects,pendingRepair:defectSummary(defects)},now) as DefectLogFleetBus;
 const nextDown=downEntries.map(entry=>entry.busId!==bus.id||entry.workflow==="Completed"?entry:{...entry,operationalStatus:status,updatedAt:now,history:[...(entry.history||[]),{at:now,initials:"",action:"Returned to service from Defect Log"}]});
 return {fleet:fleet.map(item=>item.id===bus.id?nextBus:item),downEntries:nextDown,status,error:null};
}
export function syncLinkedDownEntriesFromFleet<T extends DefectLogDownEntry>(entries:T[],bus:DefectLogFleetBus,now=new Date().toISOString(),updatedBy=""):T[]{
 const defects=normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id);
 return entries.map(entry=>{
  if(entry.busId!==bus.id||!entry.defectId)return entry;
  const defect=defects.find(item=>item.id===entry.defectId);if(!defect)return entry;
  const completed=defect.state==="completed",workflow=workflowForState(defect.state),supportingDetails=defectSupportingDetails(defect),changed=entry.workflow!==workflow||entry.category!==defect.category||entry.repair!==defect.issue||entry.customReason!==supportingDetails;
  if(!changed)return entry;
  return {...entry,category:defect.category,repair:defect.issue,customReason:supportingDetails,workflow,operationalStatus:completed?roadServiceStatus({...bus,defects,pendingRepair:defectSummary(defects)}):defect.operability==="down"?"out":defect.state==="in-progress"?"shop":"defect",updatedAt:now,updatedBy:updatedBy||defect.reportedBy||entry.updatedBy,completedAt:completed?(entry.completedAt||now):"",history:[...(entry.history||[]),{at:now,initials:updatedBy||defect.reportedBy||"",action:completed?"Completed from Bus Settings":"Updated from Bus Settings"}]} as T;
 });
}
