import { normalizedSection, sectionForScannedRow, type ScanImportRecord, type ScannedDownSheetRow } from "./down-sheet-scan-import.ts";
import { DOWN_SHEET_VENDORS } from "./down-sheet-view.ts";

type DraftFields = { assignedTo: string; section: string; reason: string };
type DraftAssignment = {
  assignedTo: string;
  assignmentType: "Mechanic" | "Vendor";
  section: ScanImportRecord["section"];
};

export function manualScanAssignment(row: DraftFields, prior?: DraftAssignment): DraftAssignment {
  const assignedTo = row.assignedTo.trim();
  if (!assignedTo && prior) {
    return { assignedTo: prior.assignedTo, assignmentType: prior.assignmentType, section: prior.section };
  }
  if (assignedTo && DOWN_SHEET_VENDORS.some(([pattern]) => pattern.test(assignedTo))) {
    return { assignedTo, assignmentType: "Vendor", section: "Vendor Repair" };
  }
  const givenSection = normalizedSection(row.section);
  const section = sectionForScannedRow(
    assignedTo && ["Pending", "Other", "Vendor Repair"].includes(givenSection) ? "Scheduled Repair" : givenSection,
    row.reason,
  );
  return { assignedTo, assignmentType: section === "Vendor Repair" ? "Vendor" : "Mechanic", section };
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
    const { section } = manualScanAssignment({ assignedTo, section: "Pending", reason });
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
