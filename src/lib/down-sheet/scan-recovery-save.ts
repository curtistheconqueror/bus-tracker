import { REPAIR_OPTIONS } from "../defects/repair-catalog.ts";
import { normalizeRepairTimeEstimate, type RepairTimeEstimate } from "./repair-time-estimates.ts";
import type { DownSheetRepairItem } from "./down-sheet-repair-items.ts";
import type { ReviewedScanRow } from "./down-sheet-scan-import.ts";
import { DOWN_SHEET_VENDORS } from "./down-sheet-view.ts";

type RepairFields = { category: string; repair: string; details: string };
type Entry = {
  id: string; defectId?: string; busId: string; busNumber: string; workflow: string;
  category: string; repair: string; customReason: string; assignedTo: string;
  timeEstimate?: RepairTimeEstimate; repairItems?: DownSheetRepairItem[];
};
type Bus = { id: string; n: string; s: string; roadcall?: boolean };
export type RecoverySelection = Pick<ReviewedScanRow, "busId" | "busNumber" | "reason" | "category" | "repair" | "assignedTo">;
export type RecoveryChange = {
  busNumber: string; busId: string; entryId: string | null; fields: RepairFields; assignedTo: string;
  priorAssignee: string; existingRepair?: string; newAssignmentType: "Vendor" | "Mechanic";
};
export type RecoveryPlan = { changes: RecoveryChange[]; issues: string[] };

const sameRepair = (a: RepairFields, b: RepairFields) =>
  a.category === b.category && a.repair === b.repair && a.details.trim() === b.details.trim();

function legacyItem(entry: Entry): RepairFields {
  return { category: entry.category || "", repair: entry.repair || "", details: entry.customReason || "" };
}

export function planDownSheetRecovery(entries: readonly Entry[], fleet: readonly Bus[], selected: readonly RecoverySelection[], limit: number): RecoveryPlan {
  const changes: RecoveryChange[] = [];
  const issues: string[] = [];
  const active = entries.filter(entry => entry.workflow !== "Completed");
  const selections = new Map<string, number>();
  for (const row of selected) selections.set(row.busId, (selections.get(row.busId) ?? 0) + 1);
  for (const row of selected) {
    const bus = fleet.filter(bus => bus.n === row.busNumber);
    const existing = active.filter(entry => entry.busId === row.busId || entry.busNumber === row.busNumber);
    const reject = (message: string) => issues.push(row.busNumber + " — " + message);
    if (bus.length !== 1 || bus[0].id !== row.busId || bus[0].s === "decommissioned" || existing.length > 1
      || (existing.length === 1 && existing[0].busId !== row.busId) || selections.get(row.busId) !== 1) {
      reject("Choose one current fleet match and one draft row for this bus.");
      continue;
    }
    const current = existing[0];
    if (!current && bus[0].roadcall) {
      reject("Add this pending road call through Add Down Bus so its status is updated with the sheet entry.");
      continue;
    }
    if (current && row.assignedTo.trim() && row.assignedTo.trim() !== (current.assignedTo || "")) {
      reject("Clear the draft assignee to keep the existing assignment, or change the assignment in the normal editor.");
    }
    const details = row.reason.trim();
    const valid = Object.hasOwn(REPAIR_OPTIONS, row.category) && REPAIR_OPTIONS[row.category].includes(row.repair);
    if (!details && !valid) {
      reject("Enter a reason or choose a category and repair.");
      continue;
    }
    if (row.category && row.repair && !valid) {
      reject("Choose a repair from the selected category.");
      continue;
    }
    const fields = { category: valid ? row.category : "Miscellaneous", repair: valid ? row.repair : "Driver-reported defect", details };
    const previous = current?.repairItems?.length ? current.repairItems : current ? [legacyItem(current)] : [];
    if (previous.some(item => sameRepair(fields, item))) {
      reject("This repair is already on the active entry.");
      continue;
    }
    changes.push({
      busNumber: row.busNumber, busId: row.busId, entryId: current?.id ?? null, fields,
      assignedTo: current ? current.assignedTo : row.assignedTo.trim(),
      newAssignmentType: !current && DOWN_SHEET_VENDORS.some(([, name]) =>
        name === row.assignedTo.trim().replace(/\s+/g, " ").toUpperCase() ||
        (name === "BUS & TRUCK" && /^bus\s+and\s+truck$/i.test(row.assignedTo.trim()))) ? "Vendor" : "Mechanic",
      priorAssignee: current?.assignedTo ?? "",
      ...(current ? { existingRepair: previous.map(item => [item.repair, item.details].filter(Boolean).join(" — ")).join(" / ") } : {}),
    });
  }
  const additions = changes.filter(change => !change.entryId).length;
  if (additions > Math.max(0, limit - active.length)) issues.push("The selected additions exceed the active Down Sheet capacity.");
  return { changes, issues: [...new Set(issues)] };
}

function repairCard(id: string, fields: RepairFields, estimate?: RepairTimeEstimate): DownSheetRepairItem {
  return {
    id, ...fields, done: false, estimateEnabled: Boolean(estimate), actionTaken: "", finding: "",
    timeEstimate: normalizeRepairTimeEstimate(estimate, fields.category, fields.repair),
  };
}

export function appendRecoveryRepair<T extends Entry>(entry: T, change: RecoveryChange, newId: string): T {
  const prior = entry.repairItems?.length ? entry.repairItems :
    [repairCard(entry.defectId ?? entry.id + "-original", legacyItem(entry), entry.timeEstimate)];
  return { ...entry, repairItems: [...prior, repairCard(newId, change.fields)] };
}

export function recoveryRepairCard(id: string, change: RecoveryChange) {
  return repairCard(id, change.fields);
}
