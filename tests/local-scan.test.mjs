import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { test } from "node:test";
import { localStripDraft } from "../src/lib/down-sheet/local-scan-layout.ts";

const columns = [100, 300, 800];
const word = (text, x, confidence = 96) => ({ text, x, confidence });

test("on-device draft keeps inspection markers attached to the correct bus", () => {
  const { rows, warnings } = localStripDraft([
    word("05", 25), word("IDOT", 170),
    word("90021(FAILED)", 350), word("90022(READY)", 520),
  ], columns, false, 1, "2nd");
  assert.deepEqual(rows.map(row => [row.busNumber, row.reason, row.repair]), [
    ["90021", "IDOT - FAILED", "IDOT Prep"],
    ["90022", "IDOT - READY", "IDOT Prep"],
  ]);
  assert.deepEqual(warnings, []);
});

test("local OCR preserves page, shared repair code, and assignment boundaries", () => {
  const { rows } = localStripDraft([
    word("06", 25), word("PM'S", 170), word("90023", 340), word("90024", 420), word("A-21", 510), word("Test Vendor", 850),
  ], columns, false, 2, "2nd");
  assert.deepEqual(rows.map(row => [row.pageNumber, row.lineNumber, row.busNumber, row.reason, row.repair, row.assignedTo]), [
    [2, "06", "90023", "PM'S A-21", "A-21", "Test Vendor"],
    [2, "06", "90024", "PM'S A-21", "A-21", "Test Vendor"],
  ]);
});

test("crossed, ambiguous and unnumbered lines cannot become local candidates", () => {
  const crossed = localStripDraft([word("03", 25), word("90018", 170), word("Ramp", 350)], columns, true, 1, "2nd");
  const ambiguous = localStripDraft([word("11", 25), word("9612", 170), word("Brake warning 12345", 350)], columns, false, 2, "3rd");
  const margin = localStripDraft([word("90041", 170), word("Rear door sticking", 350)], columns, false, 2, "2nd");
  for (const result of [crossed, ambiguous, margin]) {
    assert.deepEqual(result.rows, []);
    assert.equal(result.warnings.length, 1);
  }
  assert.equal(crossed.warnings[0].line, "03");
  assert.match(crossed.warnings[0].message, /cross-out/);
});

test("low-confidence local reads keep a visible uncertainty warning", () => {
  const { rows, warnings } = localStripDraft([
    word("09", 25), word("96182", 170, 55), word("Oil leak", 350),
  ], columns, false, 2, "3rd");
  assert.equal(rows[0].confidence, .5);
  assert.equal(rows[0].operationalStatus, "unknown");
  assert.equal(warnings[0].page, 2);
  assert.match(warnings[0].message, /Uncertain/);
});

test("production client contains the worker, compiled engine, and model at same-origin paths", async () => {
  await Promise.all(["worker.min.js", "tesseract-core-lstm.wasm.js", "eng.traineddata.gz", "LICENSE"]
    .map(file => access(new URL("../dist/client/offline-sheet-ocr-v1/" + file, import.meta.url))));
});
