import {normalizeFinding, normalizeRepairCount, normalizeRepairHours} from "../defects/repair-catalog.ts";
import {
  normalizeRepairTimeEstimate,
  repairTimeTotal,
  type RepairTimeEstimate,
} from "./repair-time-estimates.ts";

export type DownSheetRepairItem = {
  id: string;
  category: string;
  repair: string;
  details: string;
  estimateEnabled: boolean;
  timeEstimate: RepairTimeEstimate;
  /* Finished on its own. Repairs on one bus do not land together: brakes can be
     done on Monday and the A/C on Wednesday, and until a card could say so the
     whole entry had to stay open and none of the work could be written down. */
  done?: boolean;
  /* What was done, per repair rather than per entry. Hours especially: an entry
     with three repairs and two hours recorded once would bill those two hours
     three times over as each repair became its own record. */
  actionTaken?: string;
  finding?: string;
  /* How many, where the repair is counted rather than described: air bags
     replaced, radiator fans out. The catalog says which repairs carry one. */
  quantity?: number;
  repairHours?: number;
  diagnosticHours?: number;
};

export function isQuarantineEntry(entry: {
  category?: string;
  repair?: string;
  customReason?: string;
  repairItems?: Array<{category?: string; repair?: string; details?: string}>;
}) {
  const fields = [entry.category, entry.repair, entry.customReason];
  for (const item of entry.repairItems || []) fields.push(item.category, item.repair, item.details);
  return /\bquarantin(?:e|ed)\b/i.test(fields.filter(Boolean).join(" "));
}
function itemId(index: number) {
  return `repair-item-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`;
}

export function blankRepairItem(index = 0): DownSheetRepairItem {
  return {
    id: itemId(index),
    category: "",
    repair: "",
    details: "",
    estimateEnabled: false,
    timeEstimate: normalizeRepairTimeEstimate(undefined, "", ""),
  };
}

export function normalizeRepairItems(
  value: unknown,
  legacy: {category?: string; repair?: string; details?: string; timeEstimate?: unknown; entryCompleted?: boolean},
): DownSheetRepairItem[] {
  if (Array.isArray(value) && value.length) {
    return value.map((raw, index) => {
      const source = raw && typeof raw === "object" ? raw as Partial<DownSheetRepairItem> : {};
      const category = typeof source.category === "string" ? source.category : "";
      const repair = typeof source.repair === "string" ? source.repair : "";
      return {
        id: typeof source.id === "string" && source.id ? source.id : itemId(index),
        category,
        repair,
        details: typeof source.details === "string" ? source.details : "",
        estimateEnabled: source.estimateEnabled !== false,
        timeEstimate: normalizeRepairTimeEstimate(source.timeEstimate, category, repair),
        /* An entry saved before cards could be finished individually has no flag
           on any of them, so a completed entry reads as every repair done. */
        done: source.done === true || legacy.entryCompleted === true,
        actionTaken: typeof source.actionTaken === "string" ? source.actionTaken : "",
        finding: normalizeFinding(source.finding),
        quantity: normalizeRepairCount(source.quantity, category, repair),
        repairHours: normalizeRepairHours(source.repairHours),
        diagnosticHours: normalizeRepairHours(source.diagnosticHours),
      };
    });
  }

  const category = legacy.category || "";
  const repair = legacy.repair || "";
  const details = legacy.details || "";
  if (!category && !repair && !details) return [blankRepairItem()];
  return [{
    id: itemId(0),
    category,
    repair,
    details,
    estimateEnabled: true,
    timeEstimate: normalizeRepairTimeEstimate(legacy.timeEstimate, category, repair),
    done: legacy.entryCompleted === true,
  }];
}

export function repairItemsTotal(items: DownSheetRepairItem[]) {
  return items.reduce((total, item) => total + (item.estimateEnabled ? repairTimeTotal(item.timeEstimate) : 0), 0);
}

export function aggregateRepairItemEstimates(items: DownSheetRepairItem[]): RepairTimeEstimate {
  const enabled = items.filter(item => item.estimateEnabled);
  return enabled.reduce<RepairTimeEstimate>((total, item) => ({
    repairMinutes: total.repairMinutes + item.timeEstimate.repairMinutes,
    diagnosticMinutes: total.diagnosticMinutes + item.timeEstimate.diagnosticMinutes,
    accessMinutes: total.accessMinutes + item.timeEstimate.accessMinutes,
    complicationMinutes: total.complicationMinutes + item.timeEstimate.complicationMinutes,
    heatMinutes: total.heatMinutes + item.timeEstimate.heatMinutes,
    interruptionMinutes: total.interruptionMinutes + item.timeEstimate.interruptionMinutes,
    otherMinutes: total.otherMinutes + item.timeEstimate.otherMinutes,
    notes: [total.notes, item.timeEstimate.notes].filter(Boolean).join(" | "),
  }), {
    repairMinutes: 0,
    diagnosticMinutes: 0,
    accessMinutes: 0,
    complicationMinutes: 0,
    heatMinutes: 0,
    interruptionMinutes: 0,
    otherMinutes: 0,
    notes: "",
  });
}

export function repairItemsReason(items: DownSheetRepairItem[]) {
  return items
    .filter(item => item.category || item.repair || item.details)
    .map(item => [item.category, item.repair, item.details].filter(Boolean).join(" — "))
    .join(" | ");
}

/* How much of an entry is finished, for the row on the sheet. Without it a bus
   with two of three repairs done looks exactly like one that has not been
   touched. */
export function repairItemsProgress(items: DownSheetRepairItem[]) {
  const real = items.filter(item => item.category || item.repair || item.details);
  const done = real.filter(item => item.done).length;
  return {done, total: real.length, complete: real.length > 0 && done === real.length};
}

/* ONE FIXED BY PER ENTRY. An entry signs off every finished repair on it with
   one name - FIXED BY, or the assigned mechanic when FIXED BY is empty - and
   a save credits each finished repair to that name. So ADD TO THAT ENTRY may
   not carry a repair FINISHED under one sign-off into an entry signed by
   another: it would be credited to the wrong person (the publisher's check
   found it). Only that transfer is refused; unfinished repairs carry as they
   always did. Both sides are compared trimmed and in capitals, the way the
   form writes them, and an empty sign-off is a sign-off like any other.

   Returns the two sign-offs when the transfer must be refused, else null. */
export type SignoffSide = {
  completedBy?: string;
  assignmentType?: string;
  assignedTo?: string;
};
export function entrySignoff(entry: SignoffSide) {
  const signoff = (value: string | undefined) => String(value || "").trim().toUpperCase();
  return signoff(entry.completedBy) || (entry.assignmentType === "Mechanic" ? signoff(entry.assignedTo) : "");
}
export function finishedSignoffConflict(carried: DownSheetRepairItem[], from: SignoffSide, into: SignoffSide) {
  if (!carried.some(item => item.done)) return null;
  const ours = entrySignoff(from);
  const theirs = entrySignoff(into);
  return ours === theirs ? null : {ours, theirs};
}

/* Scan import changes the current sheet, but never discard or relabel a
   pre-existing repair card (it may own a live defect or completed work).
   Each distinct, selected written occurrence gets a repair card with its
   own full wording. Keep existing order for legacy defect ownership;
   re-reading the same scan does not add another copy. */
export function mergeScannedRepairItems(prior:DownSheetRepairItem[]|undefined,record:{
 category:string;repair:string;reason:string;observations?:Array<{category:string;repair:string;reason:string}>
}):DownSheetRepairItem[]{
 const original=prior||[];
 const items=[...original];
 const key=(value:string)=>String(value||"").trim().replace(/\s+/g," ").toLowerCase();
 const observations=record.observations?.length?record.observations:[record];
 for(const observation of observations){
  const written=key(observation.reason);
  const exists=items.some(item=>{
   if(item.done||key(item.category)!==key(observation.category)||key(item.repair)!==key(observation.repair))return false;
   const saved=key(item.details);
   /* Older scans put multiple occurrences in one card's slash-separated
      reason. An exact whole segment already represented by that same repair
      does not require a duplicate card. Never match just a substring. */
   return saved===written||Boolean(written&&( " / "+saved+" / ").includes(" / "+written+" / "));
  });
  if(exists)continue;
  items.push({...blankRepairItem(items.length),category:observation.category,repair:observation.repair,details:observation.reason,
   estimateEnabled:true,timeEstimate:normalizeRepairTimeEstimate(undefined,observation.category,observation.repair),done:false});
 }
 return items.length===original.length?original:items;
}
