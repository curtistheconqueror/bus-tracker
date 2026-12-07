import { catalogPickFromWords } from "./scan-catalog-match.ts";
import type { ScannedDownSheetRow } from "./down-sheet-scan-import.ts";

export type LocalScanWarning = { page: number; line?: string; message: string };
export type LocalWord = { text: string; x: number; confidence: number };
export type PositionedWord = LocalWord & { y: number; width: number; height: number };

function busIds(text: string) {
  return [...text.matchAll(/\b\d{5}\b/g)].map(match => match[0]);
}

function removeCandidateIds(text: string, candidates: string[]) {
  const ids = new Set(candidates);
  return text.replace(/\b(\d{5})\b\s*(?:\([^)]*\)|\[[^\]]*\])?/g,
    (match, id: string) => ids.has(id) ? " " : match).replace(/\s+/g, " ").trim();
}

function inspectionPick(reason: string) {
  const code = /\bA\s*[-–]?\s*(15|21)\b/i.exec(reason)?.[1];
  return code ? { category: "Inspection", repair: "A-" + code } :
    /\bIDOT\b/i.test(reason) ? { category: "Inspection", repair: "IDOT Prep" } : null;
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

  const shared = removeCandidateIds(listed.length ? reasonText : [busText, reasonText].join(" "), candidates);
  for (const busNumber of candidates) {
    const suffix = new RegExp("\\b" + busNumber + "\\b\\s*[([]\\s*([^)\\]]+)").exec(busText + " " + reasonText)?.[1].trim();
    const reason = suffix ? [shared, suffix].filter(Boolean).join(" - ") : shared;
    const inspection = inspectionPick(reason);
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

function median(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Track a repeating left-side bus number column even when its printed rules are skewed or absent. */
export function localBusColumn(words: PositionedWord[], width: number) {
  const anchors = words.filter(word => /^\d{5}$/.test(word.text) && word.confidence >= 70 &&
    word.x < width * .32 && word.height >= 8).slice(0, 80);
  let best: PositionedWord[] = [];
  let bestSlope = 0;
  for (const a of anchors) {
    for (const b of anchors) {
      if (b.y - a.y < a.height * 4) continue;
      const slope = (b.x - a.x) / (b.y - a.y);
      if (Math.abs(slope) > .18) continue;
      const nearby = anchors.filter(word => Math.abs(word.x - (a.x + slope * (word.y - a.y))) < a.width * .25);
      if (nearby.length > best.length) {
        best = nearby;
        bestSlope = slope;
      }
    }
  }
  if (best.length < 3) return null;
  const intercept = median(best.map(word => word.x - word.y * bestSlope));
  return { anchors: best, at: (y: number) => intercept + y * bestSlope,
    wordWidth: median(best.map(word => word.width)), wordHeight: median(best.map(word => word.height)) };
}

export type LocalBusColumn = NonNullable<ReturnType<typeof localBusColumn>>;

export function localLooseDraft(
  words: PositionedWord[], column: LocalBusColumn, width: number, page: number, shift: string,
  crosses: (word: PositionedWord) => boolean,
) {
  const rows: ScannedDownSheetRow[] = [];
  const warnings: LocalScanWarning[] = [];
  const grouped = new Map<PositionedWord, PositionedWord[]>();
  const ids = words.filter(word => busIds(word.text).length > 0 && word.confidence >= 65);
  const main = ids.filter(word => Math.abs(word.x - column.at(word.y)) < column.wordWidth * .48);
  const lastMain = Math.max(...main.map(word => word.y));
  for (const word of ids) {
    if (main.includes(word)) {
      grouped.set(word, [word]);
      continue;
    }
    if (word.y < lastMain + column.wordHeight * 1.15 || word.x < column.at(word.y)) continue;
    const group = [...grouped.keys()].find(key => !main.includes(key) && Math.abs(key.y - word.y) < column.wordHeight * .8);
    if (group) grouped.get(group)?.push(word);
    else grouped.set(word, [word]);
  }

  for (const [anchor, busWords] of grouped) {
    const inMain = main.includes(anchor);
    const nearby = words.filter(word => word !== anchor && !busWords.includes(word) &&
      word.y > anchor.y - column.wordHeight * .8 - Math.max(0, word.x - anchor.x) * .07 &&
      word.y < anchor.y + column.wordHeight * (inMain ? .75 : 1.2) &&
      !main.some(other => other !== anchor && Math.abs(word.y - other.y) < Math.abs(word.y - anchor.y) && word.x < other.x + other.width));
    const printed = nearby.find(word => /^\d{1,2}[.:]?$/.test(word.text) &&
      word.x < column.at(word.y) - column.wordWidth * .65 && Math.abs(word.y - anchor.y) < column.wordHeight * .75);
    const lineNumber = printed?.text.replace(/\D/g, "") ?? "";
    const text = nearby.filter(word => word !== printed && word.confidence >= 30 &&
      (inMain ? word.x > anchor.x + anchor.width * .55 : word.x >= column.at(word.y) - column.wordWidth * .75))
      .sort((a, b) => a.x - b.x);
    const reasonWords = text.filter(word => word.x < width * .78);
    // A left-side group heading can wrap below its bus list, as with "No Heat".
    const nextGroup = [...grouped.keys()].filter(word => word.y > anchor.y).reduce((next, word) => Math.min(next, word.y), Infinity);
    const continuation = !inMain ? words.filter(word => word.x >= column.at(word.y) - column.wordWidth * .75 &&
      word.x < anchor.x - anchor.width / 2 && word.y >= anchor.y + column.wordHeight * 1.2 &&
      word.y < Math.min(nextGroup - column.wordHeight, anchor.y + column.wordHeight * 2.2) &&
      word.confidence >= 60 && /^[A-Za-z]+$/.test(word.text)) : [];
    const reason = removeCandidateIds([...reasonWords, ...continuation].map(word => word.text).join(" "),
      busWords.flatMap(word => busIds(word.text)));
    // Without verified column edges, avoid guessing which words name the assignee.
    if (!inMain && !/\b(?:IDOT|prep|PM|A\s*-\s*\d+|no heat|no power|camera|cameras)\b/i.test(reason)) continue;
    const inspection = inspectionPick(reason);
    const pick = inspection ?? catalogPickFromWords(reason);
    const crossed = busWords.some(crosses);
    if (crossed) {
      warnings.push({ page, line: lineNumber, message: "Possible cross-out. Check the photo before adding this line." });
      continue;
    }
    for (const busWord of busWords) {
      const suffix = /[([]\s*(READY|FAILED)\b/i.exec(busWord.text)?.[1];
      for (const busNumber of busIds(busWord.text)) {
        rows.push({
          pageNumber: page, lineNumber, busNumber,
          reason: [reason, suffix].filter(Boolean).join(" - "), assignedTo: "",
          category: pick?.category ?? "", repair: pick?.repair ?? "", section: inspection ? "Inspection" : "Pending",
          shift, operationalStatus: "unknown", confidence: .5,
          reviewNote: "Check the bus and reason against the photo. Enter the mechanic or vendor from the sheet.",
        });
      }
    }
  }
  return { rows, warnings };
}
