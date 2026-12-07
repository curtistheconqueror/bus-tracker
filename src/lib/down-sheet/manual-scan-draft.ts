import { REPAIR_OPTIONS } from "../defects/repair-catalog.ts";
import { reviewScannedRows, sectionForScannedRow, type ReviewedScanRow, type ScanFleetBus, type ScannedDownSheetRow } from "./down-sheet-scan-import.ts";

type DraftRow = ScannedDownSheetRow & { copiedReview?: true };

/** Keep blank cells in place so the checked rows can be pasted back. */
export function copyableRecoveryRows(rows: readonly ReviewedScanRow[]) {
  const cell = (value: string) => value.replace(/\s+/g, " ").trim();
  return rows.filter(row => row.selected && row.fleetMatch === "matched")
    .map(row => [row.busNumber, row.reason, row.assignedTo, row.category, row.repair].map(cell).join("\t"))
    .join("\n");
}

export function parseManualScanDraft(
  text: string,
  shift: ScannedDownSheetRow["shift"],
): { rows: DraftRow[]; problem?: never } | { rows?: never; problem: string } {
  const rows: DraftRow[] = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const tabular = line.includes("\t");
    const fields = line.split(tabular ? "\t" : "|").map(field => field.trim());
    const copiedReview = tabular && (fields.length === 4 || fields.length === 5);
    const [busNumber, reason, assignedTo = "", category = "", repair = ""] = fields;
    if ((!copiedReview && fields.length > 3) || !/^\d{5}$/.test(busNumber) || (!reason && !(copiedReview && category))) {
      return { problem: `Line ${index + 1}: enter a five-digit bus number and reason separated by a tab or |.` };
    }
    if (copiedReview) {
      const categoryKnown = Object.hasOwn(REPAIR_OPTIONS, category);
      if ((category && !categoryKnown) || (repair && (!categoryKnown || !REPAIR_OPTIONS[category].includes(repair)))) {
        return { problem: "Line " + (index + 1) + ": use a catalog category and a repair from that category." };
      }
    }
    const section = sectionForScannedRow("Pending", reason);
    rows.push({
      pageNumber: 0,
      lineNumber: "margin",
      busNumber,
      reason,
      assignedTo,
      category: copiedReview ? category : "Miscellaneous",
      repair: copiedReview ? repair : "Driver-reported defect",
      ...(copiedReview ? { copiedReview: true as const } : {}),
      section,
      shift,
      operationalStatus: "out",
      confidence: 1,
      reviewNote: "",
    });
  }
  return rows.length ? { rows } : { problem: "Enter at least one bus and reason." };
}

export function reviewManualDraftRows(rows: DraftRow[], fleet: ScanFleetBus[]) {
  return reviewScannedRows(rows, fleet).map((row, index) => {
    const supplied = rows[index];
    if (!supplied.copiedReview) return row;
    // The copied values were chosen during review. Keep them even when the notes suggest a different repair.
    const { reason, assignedTo, category, repair, reviewNote } = supplied;
    return { ...row, reason, assignedTo, category, repair, reviewNote };
  });
}
