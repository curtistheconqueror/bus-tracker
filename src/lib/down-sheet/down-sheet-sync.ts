import {defectCountField,defectSummary,defectSupportingDetails,normalizeDefects,normalizeFinding,normalizeRepairCount,normalizeRepairHours,normalizeTirePositions,type StructuredDefect,type TirePosition} from "../defects/repair-catalog.ts";
import {stampOperationalChange} from "../shared/operational-time.ts";
import {hasRequiredInteriorCleaning,hasUnresolvedDefects} from "../fleet/smart-status.ts";
import {moveBusToArea,RELOCATION_AREAS} from "../fleet/facility-areas.ts";
import {adoptableDefect} from "../defects/defect-identity.ts";

export type SyncFleetStatus="service"|"defect"|"shop"|"out"|"decommissioned"|"unknown";

export type SyncFleetBus={
 id:string;
 l:string;
 s:SyncFleetStatus;
 mechanic?:string;
 down?:boolean;
 pendingRepair?:string;
 defects?:StructuredDefect[];
 parkedAt?:string;
 lastLocationChangeAt?:string;
 lastStatusChangeAt?:string;
};

export type SyncRepairItem={
 id:string;
 category:string;
 repair:string;
 details:string;
 linkedDefectId?:string;
 tirePositions?:TirePosition[];
 done?:boolean;
 actionTaken?:string;
 finding?:string;
 quantity?:number;
 repairHours?:number;
 diagnosticHours?:number;
};

export type SyncDownEntry={
 id?:string;
 defectId?:string;
 busId:string;
 category:string;
 repair:string;
 customReason:string;
 repairItems?:SyncRepairItem[];
 assignmentType:"Mechanic"|"Vendor";
 assignedTo:string;
 workflow:string;
 operationalStatus:SyncFleetStatus;
 completedBy?:string;
 /* Where the bus should be parked, by area name, when the sheet is where
    somebody is deciding that.

    A bus's status is derived from where it sits — the CNG lots read out of
    service, a shop bay reads work in progress — so setting a status on the
    sheet without being able to move the bus meant the choice was silently
    overridden and the Defect Log went on showing the old one. Rather than
    weaken that rule, the sheet can now move the bus, which is what a foreman
    putting a bus back in service means anyway: it is leaving the lot.

    Absent means leave it where it is, which is what every entry written before
    this existed says. */
 location?:string;
};

function clean(value:unknown){return String(value??"").trim()}

/* Only a mechanic stands in for the technician. A vendor name in FIXED BY would
   read as somebody in this shop having done the work. */
function assignedMechanic(entry:SyncDownEntry){
 return entry.assignmentType==="Mechanic"?clean(entry.assignedTo).toUpperCase():"";
}

export function downSheetRepairSummary(entry:SyncDownEntry){
 return [entry.category,entry.repair,entry.customReason].map(value=>value.trim()).filter(Boolean).join(" - ");
}

function entryKey(entry:SyncDownEntry){return clean(entry.id)||entry.busId}

/* One repair on the sheet is one defect on the bus.

   It used to be one defect per ENTRY: the first card's category and repair
   became the record and the rest were joined into its details. A bus scheduled
   for brakes, A/C and a door arrived in Fixed Repairs as a single record filed
   under brakes, with the other two buried in a string that could not be
   filtered, counted, or given its own parts and hours.

   Identity is the delicate part. An entry stored before repair cards existed
   gets a freshly generated card id on every read, so keying its defect on that
   id would mint a new defect every time the entry was saved. The first card
   therefore adopts the entry's original defect id where one is already on the
   bus, which keeps every live record's history and stays stable across those
   regenerated ids. Every other card keys on its own id, which is persisted the
   moment a second card is added. */
function carriedItems(entry:SyncDownEntry){
 return (entry.repairItems||[]).filter(item=>clean(item.category)||clean(item.repair)||clean(item.details));
}

function legacyDefectIds(entry:SyncDownEntry){
 return [clean(entry.defectId),"downsheet-"+entryKey(entry),"downsheet-"+entry.busId].filter(Boolean);
}

/* Every defect id this entry can write to or adopt, worked out without needing
   the bus.

   Exported because the duplicate cleanup has to know which of several identical
   records an entry still on the sheet would go on re-creating. Choosing any
   other record as the survivor deletes the one thing that regenerates, so the
   duplicate returns on the next save — which looks exactly like the cleanup
   never having worked.

   It lives here, beside the function that does the writing, rather than being
   restated next to the cleanup, because two copies of this rule would drift and
   the symptom would be silent: duplicates quietly coming back days later. */
export function downSheetDefectIdCandidates(entry:SyncDownEntry){
 return [...legacyDefectIds(entry),...carriedItems(entry).flatMap(item=>[item.linkedDefectId,"downsheet-"+entryKey(entry)+"-"+item.id])].filter((id):id is string=>Boolean(id));
}

/* A repair the bus is already carrying is that repair, whoever wrote it down.

   Ids alone were not enough. A card mints its defect id from the entry and the
   card, so a fault already open in the Defect Log — a check engine light, say —
   arrived on the sheet under an id nothing on the bus matched, and the bus ended
   up carrying the same fault twice: once from the log, once from the sheet, each
   looking to the app like a separate problem. Defect counts drive what a foreman
   looks at first and every "how many are down" number on the board, so this is
   not cosmetic.

   The scan already asked this question before writing. Adding it here covers the
   other two ways a repair reaches the sheet — typed in by hand, and pulled on by
   the app when a bus is marked down — so all three behave the same way.

   Only an EXACT repeat is adopted, and only a record still unresolved: a
   genuinely different fault on the same bus is still its own record, and a
   repair completed last month is not reopened by a new one that reads like it.
   A card whose own record already exists keeps it, so editing a card updates
   what it wrote rather than wandering onto a neighbour. */
function defectTargets(entry:SyncDownEntry,current:StructuredDefect[]){
 const items=carriedItems(entry);
 const legacyIds=legacyDefectIds(entry);
 const byId=new Map(current.map(defect=>[defect.id,defect]));
 const legacy=legacyIds.map(id=>byId.get(id)).find(Boolean);
 /* A record a card on THIS entry has taken over (`sheetCard`) is set aside
    before any card is matched, so no OTHER card can adopt it - not even one
    placed ahead of its owner, which used to take it over, owner, credit and
    all (the publisher's check of 203). Its owner finds it by the stamp. Once
    the owning card is gone from the entry - removed, or an entry from before
    repair cards whose card id is made afresh on every read - the record is
    matched as it always was. */
 const owners=new Set(items.map(item=>"downsheet-"+entryKey(entry)+"-"+item.id));
 const ownerHere=(defect:StructuredDefect)=>owners.has(defect.id)?defect.id:defect.sheetCard&&owners.has(defect.sheetCard)?defect.sheetCard:undefined;
 const explicitIds=new Set(items.map(item=>item.linkedDefectId));
 const taken=new Set(current.filter(defect=>ownerHere(defect)||explicitIds.has(defect.id)).map(defect=>defect.id));
 const assigned=new Set<string>();
 const adopt=(category:string,repair:string,details:string,tirePositions?:TirePosition[])=>
  adoptableDefect(current,{category,issue:repair,details,tirePositions},taken);
 /* An adopted record keeps its OWN details. It already says what the card says —
    that is what made it a match — and a card built by the app spells a record
    out, folding its lamp, alarm number and reported symptoms in ahead of the
    note. Writing that sentence back into the details field would flatten those
    structured fields into free text and then repeat them: a record whose symptom
    is "Misfire" would start reading "Misfire — Misfire — ...". */
 if(!items.length){
  const adopted=legacy?undefined:adopt(entry.category,entry.repair,entry.customReason);
  const id=legacy?.id||adopted?.id||legacyIds[0];
  return [{id,category:entry.category,repair:entry.repair,details:adopted?.details??entry.customReason,done:entry.workflow==="Completed",actionTaken:"",finding:undefined,quantity:undefined,repairHours:undefined,diagnosticHours:undefined,tirePositions:undefined,itemId:undefined}];
 }
 return items.flatMap((item,index)=>{
  const own="downsheet-"+entryKey(entry)+"-"+item.id;
  const mine=byId.get(own);
  /* A RECORD THIS CARD TOOK OVER IS STILL THIS CARD'S. Adoption only takes an
     UNRESOLVED record, so once the card finished the record it had taken over
     from the Defect Log, the next save could not find it again and minted a
     second record under the card's own id - the same repair twice, and its 3
     hours counted as 6 (the publisher's check of 202). The save now stamps
     the record it takes over with the card (`sheetCard`), and every later
     save, from any screen, writes back to that record. */
  const claimed=current.find(defect=>defect.sheetCard===own);
  const explicit=item.linkedDefectId?byId.get(item.linkedDefectId):undefined;
  // A missing explicit link must never retarget a different wheel by text.
  const owner=explicit&&ownerHere(explicit);
  if(item.linkedDefectId&&(!explicit||assigned.has(explicit.id)||(owner&&owner!==own)))return [];
  const owned=explicit||mine||claimed;
  /* A record another card has taken over is that card's. */
  const legacyLink=index===0&&legacy&&!owned&&!taken.has(legacy.id)?legacy:undefined;
  const adopted=owned||legacyLink?undefined:adopt(item.category,item.repair,item.details,item.tirePositions);
  const id=owned?.id||legacyLink?.id||adopted?.id||own;
  assigned.add(id);
  taken.add(id);
  /* A record taken over from the Defect Log keeps the Defect Log's name for
     it: renamed there ("Overheating" to "Coolant leak"), the next sheet save
     must not put the old name back (cold read). */
  const source=explicit?.id===own?undefined:explicit||(!mine?claimed:undefined);
  const legacyDetails=legacyLink&&defectSupportingDetails(legacyLink)===item.details?legacyLink.details:undefined;
  return [{id,card:own,claimed:Boolean(source&&source.id!==own),category:source?.category??item.category,repair:source?.issue??item.repair,details:source?.details??adopted?.details??legacyDetails??item.details,done:item.done===true,
   actionTaken:item.actionTaken,finding:item.finding,quantity:item.quantity,repairHours:item.repairHours,diagnosticHours:item.diagnosticHours,
   tirePositions:item.tirePositions,itemId:item.id}];
 });
}

/* Which records on the bus this entry is actually writing to.

   Exported so the Defect Log can name the defect that put a bus on the sheet
   using the SHEET'S OWN answer rather than a second rule beside it. The obvious
   second rule — read the entry's stated defectId — is wrong for two of the four
   doors: an entry typed in by hand states no defectId at all, and one carrying
   repair cards writes a record per card. A badge computed that way says "no
   defect on this bus put it on the sheet" while the sheet is writing to one of
   them, which is worse than no badge. Asking defectTargets cannot disagree with
   what the save does, because it IS what the save does. */
export function downSheetDefectIds(entry:SyncDownEntry,defects:StructuredDefect[]){
 return defectTargets(entry,defects).map(target=>target.id).filter(Boolean);
}

export function downSheetRepairLinks(entry:SyncDownEntry,bus:SyncFleetBus|undefined){
 const links=new Map<string,StructuredDefect>();
 if(!bus)return links;
 const defects=normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id);
 const byId=new Map(defects.map(defect=>[defect.id,defect]));
 for(const target of defectTargets(entry,defects)){
  const saved=byId.get(target.id);
  if(target.itemId&&saved)links.set(target.itemId,saved);
 }
 return links;
}

export function applyDownEntryToFleet<T extends SyncFleetBus>(fleet:T[],entry:SyncDownEntry,now=new Date().toISOString()):T[]{
 /* Moved first, so everything below sees the space the bus is going to be in.
    The status is derived from the location, so doing this the other way round
    would compute the status for where the bus used to be and then move it.

    moveBusToArea picks the first free slot in the area and swaps if it has to,
    the same as dragging a bus on the map. An area with no room leaves the bus
    where it is rather than failing the whole save — the repair details are
    worth more than the move. */
 const relocated=entry.location?moveBusToArea(fleet,entry.busId,entry.location,RELOCATION_AREAS,now).fleet:fleet;
 return relocated.map(bus=>{
  if(bus.id!==entry.busId)return bus;
  const entryCompleted=entry.workflow==="Completed";
  /* The entry's workflow still describes the bus. A repair carries its own,
     because repairs on one bus do not finish together. */
  const openState:StructuredDefect["state"]=entry.workflow==="Deferred"?"deferred":entry.workflow==="In Progress"?"in-progress":"open";
  const current=normalizeDefects(bus.defects,bus.pendingRepair||"",bus.id);
  const targets=defectTargets(entry,current);
  /* A card taken off the sheet does not delete its defect. Coming off a sheet
     is not being repaired, and the bus still has the fault. */
  const defects=[...current];
  for(const target of targets){
   const linked=defects.find(defect=>defect.id===target.id);
   const completed=target.done||entryCompleted;
   /* A record taken over from the Defect Log and FIXED THERE is not reopened
      by a sheet save whose card is still unticked: MARK FIXED in the Defect
      Log was erased by the next save of the row (cold read). The sheet's
      card is the stale side; the record is left exactly as it is. */
   if(linked?.state==="completed"&&(target.tirePositions!==undefined||("claimed" in target&&target.claimed&&!completed)))continue;
   const state:StructuredDefect["state"]=completed?"completed":openState;
   const nextDefect:StructuredDefect={...linked,
    id:target.id,
    category:target.category||"Miscellaneous",
    issue:target.repair||"Repair required",
    details:clean(target.details),
    tirePositions:normalizeTirePositions(target.tirePositions??linked?.tirePositions,target.category,target.repair),
    operability:entry.operationalStatus==="out"?"down":"service",
    state,
    createdAt:linked?.createdAt||now,
    updatedAt:now,
    completedAt:completed?(linked?.completedAt||now):"",
    /* Everything this repair learned goes onto the record Fixed Repairs reads.
       Falling back to the assigned mechanic is the important half: the sheet
       already knew who had the bus and used to drop it, so every completed
       entry arrived unattributed. */
    /* WHO FIXED IT IS WHAT THE FORM'S FIXED BY SAID, WHEN IT WAS FIXED.
       A repair finished in THIS save is credited to the entry's FIXED BY,
       else its mechanic - exactly the name the form showed - and to nobody
       when the form showed nobody (a vendor job). It read the record's own
       name ahead of the mechanic, and a card that adopts an OPEN record from
       the Defect Log carries whatever name that record held: a repair
       finished under JD was saved as fixed by MK (the publisher's check of
       201, after ADD TO THAT ENTRY had compared JD with JD and let it
       through). A name on an open record is not a completion.
       A record that was ALREADY completed keeps the name it was completed
       under, ahead of the entry's FIXED BY: MARK FIXED stamps a FIXED BY on
       the entry, and re-saving would otherwise re-credit every repair JD
       finished earlier to whoever closed the entry (cold read). That holds
       for a repair finished with NO name too: it stays unnamed rather than
       taking the next name the entry is given. A wrong or missing name on a
       finished repair is corrected on that repair in Fixed Repairs. */
    completedBy:completed?(linked?.state==="completed"?clean(linked.completedBy):clean(entry.completedBy)||assignedMechanic(entry)):linked?.completedBy,
    /* A FINISHED CARD HAS AN OPINION ABOUT WHAT WAS DONE. AN UNFINISHED ONE
       DOES NOT, and that distinction is the fix.

       This read `normalizeFinding(target.finding)||linked?.finding` for every
       card, finished or not, so a card still holding an old wording restored it
       onto the record on the next save of that row — changing the mechanic,
       ticking a different card, anything. A finding cleared in the Defect Log
       came straight back, which is the same bug the estimate above is dropped
       to avoid, and `workStates` and `downSheetRecommendation` are deleted
       rather than blanked to avoid.

       REACHABLE, AND NEWLY SO. Everything the sheet collects about finished
       work lives inside ONE `{item.done && …}` block in the editor — FIX /
       STEPS TAKEN, WHAT WAS FOUND, REPAIR HOURS and DIAGNOSTIC HOURS — so a
       card only ever gets any of them while it is finished. Reopening the
       repair leaves the card holding its copies with the box gone, and the
       Defect Log's own finding box, restored to ADVANCED DETAILS this release,
       is what finally gave somebody a way to clear the record's half on an open
       defect. Two surfaces, one field, and the one with no box on screen was
       winning.

       ALL FOUR, not just the finding. The first version of this fixed `finding`
       alone, on reasoning that applies word for word to the other three — and
       REPAIR HOURS and DIAGNOSTIC HOURS are editable on an open defect in the
       Defect Log, so clearing them there and saving the sheet row wrote them
       straight back. Measured through this function, which is how it was found:
       record cleared, unfinished card holding 2 and 1.5, result 2 and 1.5.
       Three of four fixed by comment and one by code is worse than neither.

       Nothing is lost in either direction: anything typed on a finished card
       still reaches the record Fixed Repairs reads, and `{...linked}` above
       keeps whatever the record already holds, including a deliberate clear.
       THE CARD KEEPS ITS OWN COPIES — that is the sheet's record of what that
       mechanic did, and re-ticking the card speaks for it again.

       `completed` IS `target.done||entryCompleted`, which is wider than the
       box. Setting the whole ENTRY to Completed without ticking a card writes
       that card's stored values, box or no box — so an entry completed in one
       press can still restore a stale finding on a record that cleared it.
       Left that way deliberately: marking the entry complete is a statement
       that the work is done, and the card's own text is the only account of it
       there is. The alternative loses fix details on every entry anybody
       completes without ticking each card first, which is the commoner gesture
       and the worse failure. Recorded rather than claimed away. */
    actionTaken:completed?(clean(target.actionTaken)||linked?.actionTaken):linked?.actionTaken,
    finding:completed?(normalizeFinding(target.finding)||linked?.finding):linked?.finding,
    /* The unit travels with the count. Written from the catalog rather than
       carried on the card, so the record reads "2 replaced" and never falls
       back to the quarts the oil entry taught the label. */
    quantity:normalizeRepairCount(target.quantity,target.category,target.repair)??linked?.quantity,
    unit:defectCountField(target.category,target.repair)?.unit||linked?.unit,
    /* The same gate, for the same reason — these two sit in the same block of
       the editor as the two above, so an unfinished card's figures are stale or
       nothing. `work-time.ts` sums them per person per day, and they only ever
       reached the record from a save made while the card WAS finished, so this
       stops a re-write rather than losing anybody's hours. */
    repairHours:completed?(normalizeRepairHours(target.repairHours)??linked?.repairHours):linked?.repairHours,
    diagnosticHours:completed?(normalizeRepairHours(target.diagnosticHours)??linked?.diagnosticHours):linked?.diagnosticHours,
    /* ESTIMATED TIME OF REPAIR IS NOT WRITTEN FROM HERE, and it was for one
       commit. The sheet's estimate boxes and the Defect Log's estimate box
       looked like the same claim, so a card differing from the catalog's
       figure was carried back onto the record.

       A COLD READ MEASURED WHAT THAT ACTUALLY DOES. Type 6 in the Defect Log
       on a bus already on the sheet, then clear it: the card still holds the
       360 minutes it was seeded with, so the next save of that row — changing
       the mechanic, ticking a card, anything — reads 360, finds it is not the
       catalog's 720, and writes the 6 straight back on. A cleared estimate
       that returns is the same bug `workStates` and `downSheetRecommendation`
       are deleted rather than blanked to avoid, and the comment that used to
       sit here claimed the opposite of what the code did.

       Nothing is lost by dropping it: `{...linked}` above keeps whatever the
       record already holds, so the Defect Log's box owns the defect's estimate
       and the sheet's boxes own the sheet's. The one-way seeding stands — a
       card BUILT from an estimated defect starts from that number rather than
       the catalog's — because a new card has nothing to resurrect. */
    source:linked?.source||"down-sheet",
    /* the card that took this record over - see `claimed` in defectTargets */
    ...("card" in target&&target.card&&target.card!==target.id?{sheetCard:target.card}:{})};
   const at=defects.findIndex(defect=>defect.id===target.id);
   if(at>=0)defects[at]=nextDefect;else defects.push(nextDefect);
  }
  const repairAware={...bus,defects,pendingRepair:defectSummary(defects)};
  /* The status a person chose on the sheet stands, whether or not the bus has
     been driven anywhere yet.

     It used to be recomputed from the parking space on every save, which meant
     a bus in a CNG lot read "out of service" no matter what was picked — mark a
     bus back in service, get sidetracked before anyone physically moves it, and
     the board still said out of service with nothing to show the work was done.
     The paperwork changes before the bus does, and the sheet is the paperwork.

     Location still governs MOVEMENT: dragging a bus on the map, or using MOVE
     BUS TO above, re-derives the status from where it lands. So a bus parked
     into a CNG lot still goes out of service on its own; it is only being told
     so from the sheet that no longer overrides a person.

     Two rules survive, because they describe the CONDITION of the bus rather
     than a fact about where it is parked, and both were bundled into the
     location check only by accident of where they were written:

       - a bus that needs interior cleaning is in the shop;
       - a bus with unresolved defects is not plainly "in service", it is in
         service WITH DEFECTS. The status exists precisely to say that, and a
         board reading "In Service" for a bus carrying an open fault would be
         the same class of lie this change is meant to remove. */
  const chosen=entry.operationalStatus;
  const status=chosen==="decommissioned"?chosen
   :hasRequiredInteriorCleaning(repairAware)?"shop"
   :chosen==="service"&&hasUnresolvedDefects(repairAware)?"defect"
   :chosen;
  const next={...repairAware,s:status,
   down:!targets.every(target=>target.done||entryCompleted)&&entry.operationalStatus!=="decommissioned",
   mechanic:entry.assignmentType==="Mechanic"&&entry.assignedTo.trim()?entry.assignedTo.trim():bus.mechanic} as T;
  return stampOperationalChange(bus,next,now) as T;
 });
}
