import { normalizedSection, sectionForScannedRow, type ScanImportRecord, type ScannedDownSheetRow } from "./down-sheet-scan-import.ts";
import { DOWN_SHEET_VENDORS } from "./down-sheet-view.ts";
import { blankRepairItem, normalizeRepairItems, type DownSheetRepairItem } from "./down-sheet-repair-items.ts";

export function appendManualScanRepair(
  prior: {
    repairItems?: DownSheetRepairItem[];
    category: string;
    repair: string;
    customReason: string;
    timeEstimate?: unknown;
    workflow: string;
  },
  record: Pick<ScanImportRecord, "category" | "repair" | "reason">,
): DownSheetRepairItem[] {
  // The first card keeps the legacy entry's linked defect in fleet sync.
  const items = normalizeRepairItems(prior.repairItems, {
    category: prior.category, repair: prior.repair, details: prior.customReason,
    timeEstimate: prior.timeEstimate, entryCompleted: prior.workflow === "Completed",
  });
  const duplicate = items.some(item => !item.done && item.category === record.category
    && item.repair === record.repair && item.details.trim() === record.reason.trim());
  if (duplicate) return items;
  return [...items, {
    ...blankRepairItem(items.length), category: record.category, repair: record.repair, details: record.reason,
  }];
}

type DraftFields = Pick<ScanImportRecord, "assignedTo" | "assignmentType" | "reason"> & { section: string };
type DraftAssignment = {
  assignedTo: string;
  assignmentType: "Mechanic" | "Vendor";
  section: ScanImportRecord["section"];
};

export function manualScanAssignment(row: DraftFields, prior?: DraftAssignment): DraftAssignment | null {
  const assignedTo = row.assignedTo.trim();
  if (!assignedTo && prior) {
    return { assignedTo: prior.assignedTo, assignmentType: prior.assignmentType, section: prior.section };
  }
  const givenSection = normalizedSection(row.section);
  const recognizedVendor = DOWN_SHEET_VENDORS.some(([pattern]) => pattern.test(assignedTo));
  const sameAssignee = prior && assignedTo.toLowerCase() === prior.assignedTo.trim().toLowerCase();
  const assignmentType = row.assignmentType
    ?? (givenSection === "Vendor Repair" || recognizedVendor ? "Vendor" : sameAssignee ? prior.assignmentType : undefined);
  if (assignedTo && !assignmentType) return null;
  if (assignmentType === "Vendor") return { assignedTo, assignmentType, section: "Vendor Repair" };
  const section = sectionForScannedRow(
    assignedTo && ["Pending", "Other", "Vendor Repair"].includes(givenSection) ? "Scheduled Repair" : givenSection,
    row.reason,
  );
  return { assignedTo, assignmentType: "Mechanic", section };
}

export function parseManualScanDraft(
  text: string,
  shift: ScannedDownSheetRow["shift"],
): { rows: ScannedDownSheetRow[]; problem?: never } | { rows?: never; problem: string } {
  const rows: ScannedDownSheetRow[] = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const fields = line.trim().split(line.includes("\t") ? /\t/ : /\|/).map(field => field.trim());
    const [busNumber, reason, assignedTo = ""] = fields;
    if (fields.length > 3 || !/^\d{5}$/.test(busNumber) || !reason) {
      return { problem: `Line ${index + 1}: enter a five-digit bus number and reason separated by a tab or |.` };
    }
    const section = manualScanAssignment({ assignedTo, section: "Pending", reason })?.section ?? "Pending";
    rows.push({
      pageNumber: 0,
      lineNumber: "margin",
      busNumber,
      reason,
      assignedTo,
      category: "Miscellaneous",
      repair: "Driver-reported defect",
      section,
      shift,
      operationalStatus: "out",
      confidence: 1,
      reviewNote: "",
    });
  }
  return rows.length ? { rows } : { problem: "Enter at least one bus and reason." };
}
