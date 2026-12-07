import { createWorker, OEM, PSM, type Worker as OcrWorker } from "tesseract.js";
import { localBusColumn, localLooseDraft, localStripDraft, type LocalScanWarning, type PositionedWord } from "./local-scan-layout.ts";
import type { ScannedDownSheetRow } from "./down-sheet-scan-import.ts";

const ASSETS = "/offline-sheet-ocr-v1/";
export type LocalPhotoCrop = { left: number; top: number; right: number; bottom: number; turn: number };

function canvas(width: number, height: number) {
  const image = document.createElement("canvas");
  image.width = width;
  image.height = height;
  const context = image.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Image tools unavailable");
  context.fillStyle = "white";
  context.fillRect(0, 0, width, height);
  return { image, context };
}

function pixels(context: CanvasRenderingContext2D) {
  const { width, height } = context.canvas;
  const rgba = context.getImageData(0, 0, width, height).data;
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) {
    mask[i] = Number(rgba[i * 4] * 3 + rgba[i * 4 + 1] * 6 + rgba[i * 4 + 2] < 1700);
  }
  return mask;
}

function ruledLines(width: number, height: number, value: (x: number, y: number) => number, threshold: number) {
  const lines: number[] = [];
  let start = -1;
  for (let y = 0; y <= height; y++) {
    let count = 0;
    if (y < height) for (let x = 0; x < width; x++) count += value(x, y);
    if (count > width * threshold) {
      if (start < 0) start = y;
    } else if (start >= 0) {
      lines.push(Math.floor((start + y - 1) / 2));
      start = -1;
    }
  }
  return lines;
}

function rotated(source: HTMLCanvasElement, angle: number, scale = 1) {
  const width = Math.round(source.width * scale), height = Math.round(source.height * scale);
  const target = canvas(width, height);
  target.context.translate(width / 2, height / 2);
  target.context.rotate(angle * Math.PI / 180);
  target.context.drawImage(source, -width / 2, -height / 2, width, height);
  return target;
}

function deskew(source: ReturnType<typeof canvas>) {
  let bestAngle = 0, bestScore = -1;
  for (const angle of [0, -.5, .5, -1, 1, -1.5, 1.5, -2, 2, -2.5, 2.5, -3, 3]) {
    const { image, context } = rotated(source.image, angle, .4);
    const mask = pixels(context), { width, height } = image;
    let score = 0;
    for (let y = 0; y < height; y++) {
      let count = 0;
      for (let x = 0; x < width; x++) count += mask[y * width + x];
      score += (count / width) ** 7;
    }
    if (score > bestScore) {
      bestScore = score;
      bestAngle = angle;
    }
  }
  return bestAngle ? rotated(source.image, bestAngle) : source;
}

function words(tsv: string): PositionedWord[] {
  return tsv.split(/\r?\n/).flatMap(line => {
    const [level, , , , , , left, top, width, height, confidence, ...text] = line.split("\t");
    if (level !== "5" || !text.join("").trim()) return [];
    return [{ text: text.join("\t").trim(), x: Number(left) + Number(width) / 2,
      y: Number(top) + Number(height) / 2, width: Number(width), height: Number(height), confidence: Number(confidence) }];
  });
}

function grayValues(context: CanvasRenderingContext2D) {
  const { width, height } = context.canvas;
  const rgba = context.getImageData(0, 0, width, height).data;
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = (rgba[i * 4] * 3 + rgba[i * 4 + 1] * 6 + rgba[i * 4 + 2]) / 10;
  return gray;
}

function crossedWord(gray: Uint8Array, width: number, height: number, word: PositionedWord) {
  const length = word.width * 1.5;
  for (const slope of [-.2, -.1, 0, .1, .2]) {
    for (let center = word.y - word.height * .2; center < word.y + word.height * .22; center += 2) {
      let dark = 0;
      for (let offset = -length / 2; offset < length / 2; offset++) {
        const x = Math.round(word.x + offset), y = Math.round(center + offset * slope);
        if (x < 0 || x >= width || y < 5 || y >= height - 5) continue;
        const i = y * width + x;
        const ink = Math.min(gray[i - width], gray[i], gray[i + width]);
        if (ink + 26 < Math.max(gray[i - 5 * width], gray[i + 5 * width])) dark++;
      }
      if (dark >= length * .85) return true;
    }
  }
  return false;
}

/** Printed bus numbers are sometimes skipped by full-page segmentation. Scan only
 * occupied gaps along the detected number column, without reading new characters
 * into its neighboring reason cells. */
async function fillNumberGaps(
  worker: OcrWorker, image: HTMLCanvasElement, gray: Uint8Array, all: PositionedWord[],
  column: NonNullable<ReturnType<typeof localBusColumn>>, signal: AbortSignal,
) {
  const { width, height } = image;
  const { wordWidth, wordHeight } = column;
  const half = Math.round(wordWidth * .62);
  const heights = new Uint8Array(height);
  for (let y = 11; y < height - 11; y++) {
    const x = Math.round(column.at(y));
    let ink = 0;
    for (let px = Math.max(8, x - half); px < Math.min(width - 8, x + half); px++) {
      const i = y * width + px;
      if (gray[i] + 20 < Math.max(gray[i - 11 * width], gray[i + 11 * width], gray[i - 8], gray[i + 8])) ink++;
    }
    heights[y] = Number(ink >= half * .4 && ink < half * 1.48);
  }
  const found: PositionedWord[] = [];
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
  let last = -99, top = -1, tries = 0;
  for (let y = 0; y <= height + 4 && tries < 32; y++) {
    if (heights[y]) {
      if (top < 0) top = y;
      last = y;
    }
    if (top < 0 || y - last <= 4) continue;
    const start = top;
    top = -1;
    const h = last - start + 1;
    const center = (start + last) / 2;
    if (h < wordHeight * .62 || h > wordHeight * 1.6 ||
      center < column.anchors[0].y - wordHeight * 3.6 ||
      column.anchors.some(word => Math.abs(word.y - center) < wordHeight * .85)) continue;
    signal.throwIfAborted();
    tries++;
    const x = Math.round(column.at(center));
    const gx = Math.max(0, x - half), gy = Math.max(0, start - 2);
    const w = Math.min(width - gx, 2 * half), gh = Math.min(height - gy, h + 4);
    const strip = canvas(w * 2 + 20, gh * 2 + 20);
    strip.context.drawImage(image, gx, gy, w, gh, 10, 10, w * 2, gh * 2);
    const { data } = await worker.recognize(strip.image, {}, { text: false, tsv: true });
    const candidate = words(data.tsv ?? "").find(word => /^\d{5}$/.test(word.text) && word.confidence >= 70);
    if (!candidate) continue;
    const position = { ...candidate, x: gx + (candidate.x - 10) / 2, y: gy + (candidate.y - 10) / 2,
      width: candidate.width / 2, height: candidate.height / 2 };
    if (!all.some(word => word.text === position.text && Math.abs(word.y - position.y) < wordHeight)) found.push(position);
  }
  return found;
}

async function readLoosePage(
  worker: OcrWorker, source: ReturnType<typeof canvas>, page: number, shift: string, signal: AbortSignal,
) {
  const { image, context } = source;
  const { width, height } = image;
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
  const { data } = await worker.recognize(image, {}, { text: false, tsv: true });
  signal.throwIfAborted();
  const all = words(data.tsv ?? "");
  const column = localBusColumn(all, width);
  if (!column) return { rows: [], warnings: [{ page, message: "Could not find a readable bus column. Check the photo and try adjusting its crop or rotation." }] };
  column.anchors.sort((a, b) => a.y - b.y);
  const gray = grayValues(context);
  const recovered = await fillNumberGaps(worker, image, gray, all, column, signal);
  const draft = localLooseDraft([...all, ...recovered], column, width, page, shift, word => crossedWord(gray, width, height, word));
  draft.warnings.unshift({ page, message: "The printed grid could not be verified. Check all rows, including the margins, against the photo." });
  return draft;
}

async function readPage(worker: OcrWorker, photo: File, page: number, shift: string, signal: AbortSignal, crop?: LocalPhotoCrop) {
  const decoded = await createImageBitmap(photo);
  let original: ReturnType<typeof canvas>;
  try {
    signal.throwIfAborted();
    const sourceX = (crop?.left ?? 0) * decoded.width;
    const sourceY = (crop?.top ?? 0) * decoded.height;
    const sourceWidth = decoded.width * ((crop?.right ?? 1) - (crop?.left ?? 0));
    const sourceHeight = decoded.height * ((crop?.bottom ?? 1) - (crop?.top ?? 0));
    if (Math.min(sourceWidth, sourceHeight) < 100) throw new Error("Photo too small");
    const scale = Math.min(1, 1800 / Math.max(sourceWidth, sourceHeight));
    const w = Math.round(sourceWidth * scale), h = Math.round(sourceHeight * scale);
    const turn = crop?.turn ?? 0, sideways = turn % 180 !== 0;
    original = canvas(sideways ? h : w, sideways ? w : h);
    original.context.translate(original.image.width / 2, original.image.height / 2);
    original.context.rotate(turn * Math.PI / 180);
    original.context.drawImage(decoded, sourceX, sourceY, sourceWidth, sourceHeight, -w / 2, -h / 2, w, h);
  } finally {
    decoded.close();
  }
  const { image, context } = deskew(original);
  const mask = pixels(context);
  const { width, height } = image;
  const horizontal = ruledLines(width, height, (x, y) => mask[y * width + x], .72);
  const rows: ScannedDownSheetRow[] = [];
  const warnings: LocalScanWarning[] = [];
  const loose = () => readLoosePage(worker, original, page, shift, signal);
  if (horizontal.length < 3 || horizontal.length > 65) return loose();
  const begin = horizontal[0] + 4, end = horizontal[horizontal.length - 1] - 4;
  if (end - begin < 30) return loose();
  const vertical = ruledLines(end - begin, width, (y, x) => mask[(begin + y) * width + x], .76);
  if (vertical.length !== 5 || vertical.some((x, i) => i > 0 && x - vertical[i - 1] < 30)) return loose();

  const [left, number, reason, assignment, right] = vertical;
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
  for (let i = 1; i < horizontal.length - 1; i++) {
    signal.throwIfAborted();
    const top = horizontal[i] + 4, bottom = horizontal[i + 1] - 4;
    if (bottom - top < 8) {
      warnings.push({ page, message: "One printed line could not be separated. Check the photo." });
      continue;
    }

    let ink = 0, longestStroke = 0;
    for (let y = top; y < bottom; y++) {
      let run = 0;
      for (let x = number + 6; x < right - 5; x++) {
        const black = mask[y * width + x];
        if (Math.abs(x - reason) > 3 && Math.abs(x - assignment) > 3) ink += black;
        run = black && x < assignment - 4 ? run + 1 : 0;
        if (run > longestStroke) longestStroke = run;
      }
    }
    if (ink < 16) continue;

    const strip = canvas(right - left + 12, bottom - top + 20);
    strip.context.drawImage(image, left + 4, top, right - left - 8, bottom - top, 10, 10, right - left - 8, bottom - top);
    const relative = (x: number) => x - left + 6;
    for (const x of [number, reason, assignment]) strip.context.fillRect(relative(x) - 3, 10, 7, bottom - top);
    const { data } = await worker.recognize(strip.image, {}, { text: false, tsv: true });
    const result = localStripDraft(words(data.tsv ?? ""), [relative(number), relative(reason), relative(assignment)],
      longestStroke >= (assignment - number) * .19, page, shift);
    rows.push(...result.rows);
    warnings.push(...result.warnings);
  }
  if (!rows.length) return loose();
  warnings.push({ page, message: "Check the margins and the full photo for any missed buses." });
  return { rows, warnings };
}

export async function readLocalDownSheet(
  photos: readonly File[], start: number, shift: string, signal: AbortSignal,
  onPage: (page: number) => void,
  onRead: (result: { rows: ScannedDownSheetRow[]; warnings: LocalScanWarning[] }) => void,
  adjustment?: LocalPhotoCrop,
) {
  const root = new URL(ASSETS, window.location.origin).href;
  let worker: OcrWorker | undefined;
  let failStartup: (reason: unknown) => void = () => {};
  const startupFailed = new Promise<never>((_, reject) => { failStartup = reject; });
  const abort = () => { void worker?.terminate(); };
  signal.addEventListener("abort", abort, { once: true });
  try {
    signal.throwIfAborted();
    const ready = createWorker("eng", OEM.LSTM_ONLY, {
      workerPath: root + "worker.min.js", corePath: root + "tesseract-core-lstm.wasm.js",
      langPath: root, workerBlobURL: false, cacheMethod: "none", errorHandler: failStartup,
    }).then(async started => {
      if (signal.aborted) await started.terminate();
      signal.throwIfAborted();
      return started;
    });
    worker = await Promise.race([ready, startupFailed]);
    for (let index = start; index < (adjustment ? start + 1 : photos.length); index++) {
      signal.throwIfAborted();
      const page = index + 1;
      onPage(page);
      try {
        onRead(await readPage(worker, photos[index], page, shift, signal, adjustment));
      } catch {
        signal.throwIfAborted();
        onRead({ rows: [], warnings: [{ page, message: "This page could not be read on this device. Enter its rows by hand." }] });
      }
    }
  } finally {
    signal.removeEventListener("abort", abort);
    await worker?.terminate();
  }
}
