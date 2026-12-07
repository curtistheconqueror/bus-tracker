import { sectionForScannedRow, type ReviewedScanRow, type ScannedDownSheetRow } from "./down-sheet-scan-import.ts";

/** Copy checked fleet matches as the same three columns the draft accepts. */
export function copyableRecoveryRows(rows: ReviewedScanRow[]) {
  const cell = (value: string) => value.replace(/\s+/g, " ").trim();
  return rows.filter(row => row.selected && row.fleetMatch === "matched")
    .map(row => [row.busNumber, row.reason, row.assignedTo].map(cell).join("\t"))
    .join("\n");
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
    const section = sectionForScannedRow("Pending", reason);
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
