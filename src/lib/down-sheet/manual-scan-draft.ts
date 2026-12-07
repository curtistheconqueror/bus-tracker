import { REPAIR_OPTIONS } from "../defects/repair-catalog.ts";
import { reviewScannedRows, sectionForScannedRow, type ReviewedScanRow, type ScanFleetBus, type ScannedDownSheetRow } from "./down-sheet-scan-import.ts";

type DraftRow = ScannedDownSheetRow & { copiedReview?: true };

const COPY_HEADER = "Bus\tReason\tMechanic / Vendor\tCategory\tRepair";
const LITERAL_PREFIX = "Text: ";

/** Use a visible text prefix that survives spreadsheet paste, rather than a quote an app may strip. */
function clipboardCell(value: string) {
  if (!value.startsWith(LITERAL_PREFIX) && value === value.trim()
    && !/[\t\r\n\u2028\u2029]/u.test(value) && !/^[\s\p{Cc}\p{Cf}]*[=+@＝＋－＠'"-]/u.test(value)) return value;
  return LITERAL_PREFIX + JSON.stringify(value).replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
}

function readClipboardCell(value: string) {
  if (!value.startsWith(LITERAL_PREFIX)) return value;
  const literal: unknown = JSON.parse(value.slice(LITERAL_PREFIX.length));
  if (typeof literal !== "string") throw new Error("Expected clipboard text");
  return literal;
}

export function copyableRecoveryRows(rows: readonly ReviewedScanRow[]) {
  const checked = rows.filter(row => row.selected && row.fleetMatch === "matched");
  if (!checked.length) return "";
  return [COPY_HEADER, ...checked.map(row =>
    [row.busNumber, row.reason, row.assignedTo, row.category, row.repair].map(clipboardCell).join("\t"),
  )].join("\n");
}

export function parseManualScanDraft(
  text: string,
  shift: ScannedDownSheetRow["shift"],
): { rows: DraftRow[]; problem?: never } | { rows?: never; problem: string } {
  const rows: DraftRow[] = [];
  let clipboard = false;
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    if (!rows.length && line.trim() === COPY_HEADER) {
      clipboard = true;
      continue;
    }
    const tabular = line.includes("\t");
    const rawFields = line.split(clipboard || tabular ? "\t" : "|").map(field => field.trim());
    let fields: string[];
    try {
      fields = clipboard ? rawFields.map(readClipboardCell) : rawFields;
    } catch {
      return { problem: `Line ${index + 1}: copied text is incomplete. Copy the checked rows again.` };
    }
    const copiedReview = clipboard || (tabular && (fields.length === 4 || fields.length === 5));
    const [busNumber, reason, assignedTo = "", category = "", repair = ""] = fields;
    if (fields.length > (copiedReview ? 5 : 3) || !/^\d{5}$/.test(busNumber) || (!clipboard && !reason && !(copiedReview && category))) {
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
