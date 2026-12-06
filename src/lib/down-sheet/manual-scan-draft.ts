import { sectionForScannedRow, type ScannedDownSheetRow } from "./down-sheet-scan-import.ts";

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
    const section = sectionForScannedRow(assignedTo ? "Scheduled Repair" : "Pending", reason);
    rows.push({
      pageNumber: 1,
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
