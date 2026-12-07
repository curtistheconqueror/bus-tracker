/* One fault on a bus should be one record.

   A repair photographed off the Down Sheet mints its defect id from the entry
   it came in on, and a fresh scan of the same paper sheet mints a fresh entry
   id from the clock. So a bus that stayed on the sheet across three scans ended
   up carrying the same fault three times, each under a different id, each
   looking to the app like a separate problem. Measured on the shop's live board:
   328 open defects, and 21 buses carrying 25 records that say nothing the record
   beside them does not already say.

   It is not only scans. Two of the 21 were typed into the Defect Log by hand on
   different days; the duplicate guard on that form looked back only 48 hours at
   the time, and the second entry came later than that. That window is 120 hours
   now, which would have caught both of them before they were written.

   The cost is not cosmetic. Defect counts drive what a foreman looks at first,
   the shared lists that go out to the crew, and every "how many are down"
   number on the board.

   Two rules govern everything here, and both exist because these are repair
   records rather than display state:

   1. NOTHING IS LOST. Merging folds every field one copy holds and the survivor
      does not into the survivor. The oldest creation stamp wins, because that is
      when the fault was actually first seen. The most severe operability wins,
      so a merge can never quietly put a bus back in service.

   2. ONLY EXACT REPEATS. Records group by category, symptom and details. Two
      genuinely different A/C faults are two faults and are left alone. This
      never guesses that two differently-worded records are "probably" the same
      thing, because being wrong there destroys a real defect and nobody would
      ever know which one. */

import {defectLabel,isUnresolved,mergeReportAttempts,normalizeDefects,normalizeFluids,defectSummary,type StructuredDefect} from "./repair-catalog.ts";
import {blankDefectPart,normalizeDefectParts,withDefectParts,type DefectPart} from "./defect-parts.ts";

const clean=(value:unknown)=>typeof value==="string"?value.trim():"";
import {downSheetDefectIdCandidates,type SyncDownEntry} from "../down-sheet/down-sheet-sync.ts";
/* The identity rule lives on its own so the Down Sheet can ask the same
   question before it writes without these two files importing each other. */
import {comparableFingerprint,defectFingerprint,matchingUnresolvedDefectId,type DuplicateBus} from "./defect-identity.ts";

export {defectFingerprint,matchingUnresolvedDefectId} from "./defect-identity.ts";
export type {DuplicateBus};

export type DuplicateGroupReport={
 busId:string;
 busNumber:string;
 label:string;
 keptId:string;
 droppedIds:string[];
 /* True when the surviving record is one an entry still on the sheet will go on
    writing to. Reported so a test — and a person reading the summary — can see
    the anchor rule actually firing rather than trusting that it did. */
 anchored:boolean;
};

export type DuplicateMergeResult<TBus,TEntry>={
 buses:TBus[];
 entries:TEntry[];
 groups:DuplicateGroupReport[];
 removed:number;
 busesAffected:number;
 relinkedEntries:number;
};

/* Merging is the destructive half, so it stays on the strict fingerprint: what
   the record itself says, and nothing else. Adoption on the Down Sheet can
   afford to also recognise the way a card spells a record out, because the worst
   it can do is update a record that already exists. Getting it wrong here
   deletes one. */
const comparable=comparableFingerprint;

const STATE_RANK:Record<string,number>={open:1,deferred:2,"in-progress":3};

function text(value:unknown){return String(value??"").trim()}

function mergedRecord(group:StructuredDefect[],survivor:StructuredDefect,now:string):StructuredDefect{
 const ordered=[survivor,...group.filter(defect=>defect!==survivor)];
 const firstText=(pick:(defect:StructuredDefect)=>unknown)=>{
  for(const defect of ordered){const value=text(pick(defect));if(value)return value}
  return undefined;
 };
 const firstNumber=(pick:(defect:StructuredDefect)=>unknown)=>{
  for(const defect of ordered){const value=pick(defect);if(typeof value==="number"&&Number.isFinite(value))return value}
  return undefined;
 };
 /* Absent means not ticked in this codebase, so a box nobody ticked stays
    absent rather than becoming an explicit false. */
 const anyTrue=(pick:(defect:StructuredDefect)=>unknown)=>group.some(defect=>pick(defect)===true)||undefined;
 const createdAt=group.map(defect=>text(defect.createdAt)).filter(Boolean).sort()[0]||survivor.createdAt;
 const state=group.reduce((best,defect)=>
  (STATE_RANK[defect.state]||0)>(STATE_RANK[best]||0)?defect.state:best,survivor.state);
 /* Every symptom anyone recorded, kept. Symptoms are not part of the
    fingerprint, so two records that match on category, issue and details can
    still differ here, and dropping one would lose a reported symptom. */
 const symptoms=[...new Set(ordered.flatMap(defect=>defect.symptoms||[]).map(text).filter(Boolean))];
 /* Same reasoning for the fluids: two records that merge into one top-up must
    keep every fluid either of them said went in. normalizeFluids puts them back
    into catalog order and throws out anything that is not one, so a merge
    cannot assemble a list the form could not have produced. */
 const fluids=normalizeFluids(ordered.flatMap(defect=>defect.fluids||[]),survivor.category,survivor.issue);
 /* And every return anyone recorded, kept. Merging two records into one must
    not lose a round trip: the whole point of the tally is that it can only ever
    grow, and a merge that quietly halved it would make the number evidence of
    nothing. Deduplicated by timestamp, so two copies of the same return that
    both travelled through the cloud count once. */
 const reportAttempts=mergeReportAttempts(ordered.flatMap(defect=>defect.reportAttempts||[]),[]);
 /* EVERY PART ANYONE RECORDED, KEPT, for the reason the return tally is kept:
    a merge that quietly halves it makes the number evidence of nothing. This
    was missed when a repair grew a `parts` array - only the survivor's array
    came through `...survivor`, and a merged-away copy contributed nothing but
    its mirrored FIRST part, so a two-part duplicate lost its second one. A cold
    read drove it: `parts:[BB-2,CC-3]` merged away left `AA-1` alone on the
    record. Losing a part number off a repair's history is losing the history
    this app exists to keep.

    READ THROUGH `normalizeDefectParts`, so a copy saved under the old
    single-part shape contributes the part it describes rather than nothing.
    Deduplicated on the NUMBER where there is one and on the NAME where there is
    not, because two copies of the same repair name the same part and it must
    not be counted twice; a name-only row - "the long bolt behind the
    alternator" - is still a part somebody recorded.

    ASSEMBLED, not spread, so the mirrored pair cannot end up describing a
    different part from the array's first row. `withDefectParts` runs last for
    that reason, and it takes `partsUsed` so a ticked-with-nothing-typed copy
    keeps its MISSING PART # through the merge. */
 const mergedParts:DefectPart[]=[];
 const seenParts=new Map<string,number>();
 /* AND EVERY MERGED PART NEEDS AN ID OF ITS OWN, which this union did not give
    them. `normalizeDefectParts` MINTS a default id for a record that has none -
    `part-0` for a legacy one-part record, `part-0, part-1…` for an array
    without ids - so two ordinary one-part copies merged into a list where both
    parts were `part-0`.

    That is the exact failure `defect-parts.ts` keeps ids for in the first
    place: the editor keys its rows by id and `updateDefectPart` /
    `removeDefectPart` FIND a row by id, so with a collision, typing in row 2
    rewrote row 1 and REMOVE on row 2 deleted both. Driven: merging ZZ-9/Belt
    with YY-8 gave ids `[part-0, part-0]`; typing in row 2 gave
    `[YY-80, YY-80]`; removing row 2 left `[""]` - silent loss on a save, with
    the screen still showing ZZ-9.

    An id that is already taken is REPLACED rather than suffixed, through the
    module's own `blankDefectPart`, so there stays one place that mints an id.
    A part keeps its own id when nothing collides, which is every merge that
    does not hit this, so a record is not churned for nothing. The id means
    nothing to anybody by design - the comment on it says so - which is exactly
    why replacing one costs nothing. */
 const usedIds=new Set<string>();
 for(const defect of ordered)
  for(const part of normalizeDefectParts(defect.parts,defect)){
   const key=(part.partNumber||"").trim().toLowerCase()||"name:"+(part.partName||"").trim().toLowerCase();
   if(key==="name:")continue;
   const already=seenParts.get(key);
   if(already!==undefined){
    /* THE SAME NUMBER TWICE IS ONE PART, BUT A NAME IS STILL SOMETHING SOMEBODY
       RECORDED. The first version skipped a repeat outright, so a survivor
       holding `AA-1` with no name and a duplicate holding `AA-1 (Chamber)` kept
       the number and threw the name away - the same kind of loss this whole
       union exists to prevent, one field smaller. The first entry keeps its
       place; a later copy only ever FILLS a gap in it, never overwrites. */
    const held=mergedParts[already];
    if(!clean(held.partName)&&clean(part.partName))
     mergedParts[already]={...held,partName:clean(part.partName)};
    continue;
   }
   seenParts.set(key,mergedParts.length);
   const kept=usedIds.has(part.id)?{...part,id:blankDefectPart().id}:part;
   usedIds.add(kept.id);
   mergedParts.push(kept);
  }
 return withDefectParts({
  ...survivor,
  createdAt,
  updatedAt:now,
  /* Severity never softens through a merge. */
  operability:group.some(defect=>defect.operability==="down")?"down":survivor.operability,
  state,
  ...(symptoms.length?{symptoms}:{}),
  ...(fluids?{fluids}:{}),
  ...(reportAttempts.length?{reportAttempts}:{}),
  diagnosticNote:firstText(defect=>defect.diagnosticNote),
  actionTaken:firstText(defect=>defect.actionTaken),
  shopNotes:firstText(defect=>defect.shopNotes),
  partNumber:firstText(defect=>defect.partNumber),
  partName:firstText(defect=>defect.partName),
  reportedBy:firstText(defect=>defect.reportedBy),
  completedBy:firstText(defect=>defect.completedBy),
  finding:firstText(defect=>defect.finding),
  unit:firstText(defect=>defect.unit),
  quantity:firstNumber(defect=>defect.quantity),
  repairHours:firstNumber(defect=>defect.repairHours),
  diagnosticHours:firstNumber(defect=>defect.diagnosticHours),
  estimateHours:firstNumber(defect=>defect.estimateHours),
  conditionNotDuplicated:anyTrue(defect=>defect.conditionNotDuplicated),
  partsUsed:anyTrue(defect=>defect.partsUsed),
 /* `true` OR NOTHING AT ALL, never an explicit `false`. An explicit false is a
     person UNTICKING the box and it beats any row still in the list - which is
     right on a form and wrong here, because a merge is nobody unticking
     anything. Passed as false, a copy carrying `partNumber:"HX-99"` with no
     `partsUsed` flag at all (the shape a pre-flag record has) had its part
     wiped by the merge. Caught by the Down Sheet's own merge test, which has
     asserted that number survives since long before parts were a list.
     Undefined lets the rows decide, which is the same answer
     `normalizeDefectParts` gives when it reads that record. */
 },mergedParts,anyTrue(defect=>defect.partsUsed)===true?true:undefined);
}

/* Which copy survives.

   An entry still on the Down Sheet wins outright, because that entry will write
   its own id back onto the bus the next time anybody saves it. Keeping any other
   copy would delete the one record that regenerates, and the duplicate would be
   back within a shift.

   With nothing anchoring the group, the oldest record wins: it carries the real
   first-seen date and whatever history has accumulated against it. Ties break on
   id so the same board always merges the same way. */
function chooseSurvivor(group:StructuredDefect[],anchored:Set<string>){
 const anchor=group.filter(defect=>anchored.has(defect.id))
  .sort((left,right)=>left.id.localeCompare(right.id))[0];
 if(anchor)return anchor;
 return [...group].sort((left,right)=>
  text(left.createdAt).localeCompare(text(right.createdAt))||left.id.localeCompare(right.id))[0];
}

/* Merge every exact repeat on every bus, and re-point the sheet at what
   survived.

   Entries are rewritten as well as buses. An entry whose defectId named a record
   that has just been folded away would otherwise re-create it, so it is given
   the survivor's id instead. That is what makes this a merge rather than a
   deletion: the sheet and the log go on describing the same repair, through one
   record instead of several. */
export function mergeDuplicateDefects<TBus extends DuplicateBus,TEntry extends SyncDownEntry>(
 buses:TBus[],entries:TEntry[],now=new Date().toISOString()
):DuplicateMergeResult<TBus,TEntry>{
 const anchoredByBus=new Map<string,Set<string>>();
 for(const entry of entries){
  const set=anchoredByBus.get(entry.busId)||new Set<string>();
  for(const id of downSheetDefectIdCandidates(entry))set.add(id);
  anchoredByBus.set(entry.busId,set);
 }

 const groups:DuplicateGroupReport[]=[];
 const redirectsByBus=new Map<string,Map<string,string>>();
 /* busId -> (what a repair says -> the record that now holds it). An entry
    still on the sheet that describes a merged repair is pointed here even when
    it never named a defect id, because the id it WOULD mint is a new record
    saying the same thing. */
 const mergedByBus=new Map<string,Set<string>>();
 let removed=0;

 const nextBuses=buses.map(bus=>{
  const current=normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id);
  const anchored=anchoredByBus.get(bus.id)||new Set<string>();
  const byFingerprint=new Map<string,StructuredDefect[]>();
  for(const defect of current){
   if(!isUnresolved(defect))continue;
   const fingerprint=defectFingerprint(defect);
   if(!comparable(fingerprint))continue;
   byFingerprint.set(fingerprint,[...(byFingerprint.get(fingerprint)||[]),defect]);
  }
  const dropped=new Set<string>();
  const replacements=new Map<string,StructuredDefect>();
  for(const group of byFingerprint.values()){
   if(group.length<2)continue;
   const survivor=chooseSurvivor(group,anchored);
   const kept=mergedByBus.get(bus.id)||new Set<string>();
   kept.add(survivor.id);
   mergedByBus.set(bus.id,kept);
   const redirect=redirectsByBus.get(bus.id)||new Map<string,string>();
   redirectsByBus.set(bus.id,redirect);
   const merged=mergedRecord(group,survivor,now);
   replacements.set(survivor.id,merged);
   const droppedIds:string[]=[];
   for(const defect of group){
    if(defect===survivor)continue;
    dropped.add(defect.id);
    droppedIds.push(defect.id);
    redirect.set(defect.id,survivor.id);
   }
   removed+=droppedIds.length;
   groups.push({busId:bus.id,busNumber:text(bus.n)||bus.id,label:defectLabel(merged),
    keptId:survivor.id,droppedIds,anchored:anchored.has(survivor.id)});
  }
  if(!dropped.size)return bus;
  /* Survivors keep their position, so a log somebody is looking at does not
     reshuffle itself around them. */
  const defects=current.filter(defect=>!dropped.has(defect.id))
   .map(defect=>replacements.get(defect.id)||defect);
  return {...bus,defects,pendingRepair:defectSummary(defects)};
 });

 const cleanedByBus=new Map(nextBuses.map(bus=>[bus.id,bus]));
 let relinkedEntries=0;
 const nextEntries=entries.map(entry=>{
  /* An entry that named one of the folded records now names the survivor. */
  const redirect=redirectsByBus.get(entry.busId);
  const named=redirect?.get(text(entry.defectId));
  let cardsRelinked=false;
  const repairItems=entry.repairItems?.map(item=>{
   const linkedDefectId=redirect?.get(text(item.linkedDefectId));
   if(!linkedDefectId)return item;
   cardsRelinked=true;
   return {...item,linkedDefectId};
  });
  if(named||cardsRelinked){
   relinkedEntries++;
   return {...entry,...(named?{defectId:named}:{}),...(cardsRelinked?{repairItems}:{})};
  }
  /* And an entry that named nothing, but describes a repair that was just
     merged, is pointed at the survivor too.

     Without this the cleanup undoes itself. An entry mints its defect id from
     its own entry id, so one sitting on the sheet saying exactly what the
     survivor says will write a SECOND record the next time anybody saves it —
     a different id, the same sentence — and the duplicate is back within a
     shift. Naming the survivor makes that save an update.

     Only entries whose single defect comes from the entry's own text: once an
     entry carries repair cards, their existing links were handled above. */
  const carries=(entry.repairItems||[]).some(item=>
   text(item.category)||text(item.repair)||text(item.details));
  if(carries||text(entry.defectId))return entry;
  const merged=mergedByBus.get(entry.busId);
  if(!merged)return entry;
  const target=matchingUnresolvedDefectId(cleanedByBus.get(entry.busId),
   {category:entry.category,repair:entry.repair,reason:entry.customReason});
  if(!target||!merged.has(target))return entry;
  relinkedEntries++;
  return {...entry,defectId:target};
 });

 return {buses:nextBuses,entries:nextEntries,groups,removed,
  busesAffected:new Set(groups.map(group=>group.busId)).size,relinkedEntries};
}
