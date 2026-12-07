import { createWorker, OEM, PSM, type Worker as OcrWorker } from "tesseract.js";
import { localStripDraft, type LocalScanWarning, type LocalWord } from "./local-scan-layout.ts";
import type { ScannedDownSheetRow } from "./down-sheet-scan-import.ts";

const ASSETS = "/offline-sheet-ocr-v1/";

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
    mask[i] = Number(rgba[i * 4] * 3 + rgba[i * 4 + 1] * 6 + rgba[i * 4 + 2] < 1400);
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
    if (score > bestScore * 1.04) {
      bestScore = score;
      bestAngle = angle;
    }
  }
  return bestAngle ? rotated(source.image, bestAngle) : source;
}

function words(tsv: string): LocalWord[] {
  return tsv.split(/\r?\n/).flatMap(line => {
    const [level, , , , , , left, , width, , confidence, ...text] = line.split("\t");
    if (level !== "5" || !text.join("").trim()) return [];
    return [{ text: text.join("\t").trim(), x: Number(left) + Number(width) / 2, confidence: Number(confidence) }];
  });
}

async function readPage(worker: OcrWorker, photo: File, page: number, shift: string, signal: AbortSignal) {
  const decoded = await createImageBitmap(photo);
  let original: ReturnType<typeof canvas>;
  try {
    signal.throwIfAborted();
    if (Math.min(decoded.width, decoded.height) < 100) throw new Error("Photo too small");
    const scale = Math.min(1, 1800 / Math.max(decoded.width, decoded.height));
    original = canvas(Math.round(decoded.width * scale), Math.round(decoded.height * scale));
    original.context.drawImage(decoded, 0, 0, original.image.width, original.image.height);
  } finally {
    decoded.close();
  }
  const { image, context } = deskew(original);
  const mask = pixels(context);
  const { width, height } = image;
  const horizontal = ruledLines(width, height, (x, y) => mask[y * width + x], .72);
  const rows: ScannedDownSheetRow[] = [];
  const warnings: LocalScanWarning[] = [];
  const unreadable = { rows, warnings: [{ page, message: "Could not locate the printed grid. Check the whole photo and enter any rows by hand." }] };
  if (horizontal.length < 3 || horizontal.length > 65) return unreadable;
  const begin = horizontal[0] + 4, end = horizontal[horizontal.length - 1] - 4;
  if (end - begin < 30) return unreadable;
  const vertical = ruledLines(end - begin, width, (y, x) => mask[(begin + y) * width + x], .76);
  if (vertical.length !== 5 || vertical.some((x, i) => i > 0 && x - vertical[i - 1] < 30)) return unreadable;

  const [left, number, reason, assignment, right] = vertical;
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
  if (!rows.length) warnings.push({ page, message: "No rows were read clearly. Check the photo for missed buses." });
  warnings.push({ page, message: "Check the margins and the full photo for any missed buses." });
  return { rows, warnings };
}

export async function readLocalDownSheet(
  photos: readonly File[], start: number, shift: string, signal: AbortSignal,
  onPage: (page: number) => void,
  onRead: (result: { rows: ScannedDownSheetRow[]; warnings: LocalScanWarning[] }) => void,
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
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
    for (let index = start; index < photos.length; index++) {
      signal.throwIfAborted();
      const page = index + 1;
      onPage(page);
      try {
        onRead(await readPage(worker, photos[index], page, shift, signal));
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
