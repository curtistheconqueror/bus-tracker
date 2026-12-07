import { catalogPickFromWords } from "./scan-catalog-match.ts";
import type { ScannedDownSheetRow } from "./down-sheet-scan-import.ts";

export type LocalScanWarning = { page: number; line?: string; message: string };
export type LocalWord = { text: string; x: number; confidence: number };

function busIds(text: string) {
  return [...text.matchAll(/\b\d{5}\b/g)].map(match => match[0]);
}

export function localStripDraft(words: LocalWord[], columns: [number, number, number], crossed: boolean, page: number, shift: string) {
  const [numberColumn, reasonColumn, assignmentColumn] = columns;
  const rows: ScannedDownSheetRow[] = [];
  const warnings: LocalScanWarning[] = [];
  const line = words.filter(word => word.x < numberColumn).map(word => word.text).join("")
    .match(/^\d{1,2}(?=[.:]?$)/)?.[0];
  const warn = (message: string) => warnings.push({ page, line, message });

  if (crossed) {
    warn("Possible cross-out. Check the photo before adding this line.");
    return { rows, warnings };
  }

  const busWords = words.filter(word => word.x >= numberColumn && word.x < reasonColumn);
  const reasonWords = words.filter(word => word.x >= reasonColumn && word.x < assignmentColumn);
  const assignedTo = words.filter(word => word.x >= assignmentColumn).map(word => word.text).join(" ");
  const busText = busWords.map(word => word.text).join(" ");
  const reasonText = reasonWords.map(word => word.text).join(" ");
  const listed = busIds(busText);
  const candidates = [...new Set(listed.length ? listed : busIds(reasonText))];
  if (!line || !candidates.length || (!listed.length && /\d/.test(busText))) {
    warn("Could not verify the line or bus number. Check the photo and add any missing row by hand.");
    return { rows, warnings };
  }

  const shared = (listed.length ? reasonText : [busText, reasonText].join(" "))
    .replace(/\b\d{5}\b\s*(?:\([^)]*\)|\[[^\]]*\])?/g, "").replace(/\s+/g, " ").trim();
  for (const busNumber of candidates) {
    const suffix = new RegExp("\\b" + busNumber + "\\b\\s*[([]\\s*([^)\\]]+)").exec(reasonText)?.[1].trim();
    const reason = suffix ? [shared, suffix].filter(Boolean).join(" - ") : shared;
    const code = /\bA[\s-]?(15|21)\b/i.exec(reason)?.[1];
    const inspection = code ? { category: "Inspection", repair: "A-" + code } :
      /\bIDOT\b/i.test(reason) ? { category: "Inspection", repair: "IDOT Prep" } : null;
    const pick = inspection ?? catalogPickFromWords(reason);
    const busWord = [...busWords, ...reasonWords].find(word => busIds(word.text).includes(busNumber));
    const unsure = !busWord || busWord.confidence < 75 || !reason;
    if (unsure) warn("Uncertain reading. Compare the bus and reason with the photo.");
    rows.push({
      pageNumber: page, lineNumber: line, busNumber, reason, assignedTo,
      category: pick?.category ?? "", repair: pick?.repair ?? "", section: inspection ? "Inspection" : "Pending",
      shift, operationalStatus: "unknown", confidence: unsure ? .5 : .7,
      reviewNote: "Read on this device. Check the photo before selecting this row.",
    });
  }
  return { rows, warnings };
}
