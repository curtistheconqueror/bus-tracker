import { REPAIR_OPTIONS } from "../defects/repair-catalog.ts";
import { reviewScannedRows, sectionForScannedRow, type ReviewedScanRow, type ScanFleetBus, type ScannedDownSheetRow } from "./down-sheet-scan-import.ts";

type DraftRow = ScannedDownSheetRow & { copiedReview?: true };

const COPY_HEADER = "Bus\tReason\tMechanic / Vendor\tCategory\tRepair";
const RECOVERY_HEADER = COPY_HEADER + "\tFleetStep recovery draft";
const RECOVERY_END = "End of FleetStep recovery draft\t";
const INCOMPLETE_COPY = "The copied draft is incomplete. Paste the full block, including its header and final row count.";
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
  return [RECOVERY_HEADER, ...checked.map(row =>
    [row.busNumber, row.reason, row.assignedTo, row.category, row.repair].map(clipboardCell).join("\t"),
  ), RECOVERY_END + checked.length].join("\n");
}

export function parseManualScanDraft(
  text: string,
  shift: ScannedDownSheetRow["shift"],
): { rows: DraftRow[]; problem?: never } | { rows?: never; problem: string } {
  const rows: DraftRow[] = [];
  const lines = text.split(/\r?\n/);
  const firstLine = lines.findIndex(line => line.trim());
  const header = lines[firstLine]?.trim();
  const framed = header === RECOVERY_HEADER;
  const clipboard = framed || header === COPY_HEADER;
  let declaredCount: string | null = null;
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    if (clipboard && index === firstLine) continue;
    if (declaredCount !== null) return { problem: INCOMPLETE_COPY };
    if (framed && line.startsWith(RECOVERY_END)) {
      declaredCount = line.slice(RECOVERY_END.length).trim();
      continue;
    }
    const tabular = line.includes("\t");
    const cells = line.split(clipboard || tabular ? "\t" : "|");
    // A spreadsheet may pad data rows to the width of the framed draft header.
    if (framed && cells.length === 6 && cells[5] === "") cells.pop();
    if (framed && cells.length !== 5) return { problem: INCOMPLETE_COPY };
    const rawFields = cells.map(field => field.trim());
    let fields: string[];
    try {
      fields = clipboard ? rawFields.map(readClipboardCell) : rawFields;
    } catch {
      return { problem: `Line ${index + 1}: copied text is incomplete. Copy the checked rows again.` };
    }
    const copiedReview = clipboard || (tabular && (fields.length === 4 || fields.length === 5));
    const [busNumber, reason = "", assignedTo = "", category = "", repair = ""] = fields;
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
  if (framed && declaredCount !== String(rows.length)) return { problem: INCOMPLETE_COPY };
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
