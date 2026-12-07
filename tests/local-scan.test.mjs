import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { localBusColumn, localLooseDraft, localStripDraft } from "../src/lib/down-sheet/local-scan-layout.ts";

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

test("local OCR keeps a bus-column marker and a five-digit code in the reason", () => {
  const { rows } = localStripDraft([
    word("08", 25), word("90021(FAILED)", 160), word("IDOT", 345), word("code", 400), word("12345", 460),
  ], columns, false, 1, "2nd");
  assert.equal(rows[0].reason, "IDOT code 12345 - FAILED");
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

test("sparse rows follow a sloping bus column and omit a crossed row and a totals line", () => {
  const w = (text, x, y, width = 45, height = 16) => ({ ...word(text, x), y, width, height });
  const words = [
    w("90011", 118, 100), w("Coolant", 214, 94), w("leak", 270, 92),
    w("90012", 124, 150), w("Door", 220, 143),
    w("90013", 130, 200), w("A", 216, 194), w("-", 234, 193), w("21", 250, 192),
    w("No", 112, 249), w("90014", 250, 242), w("90015", 315, 240), w("Heat", 118, 269),
    w("Total", 210, 310), w("90077", 300, 310),
  ];
  const column = localBusColumn(words, 950);
  assert.ok(column);
  const { rows, warnings } = localLooseDraft(words, column, 950, 2, "2nd", word => word.text === "90012");
  assert.deepEqual(rows.map(row => [row.busNumber, row.reason, row.repair, row.confidence]), [
    ["90011", "Coolant leak", "Coolant leak", .5],
    ["90013", "A - 21", "A-21", .5],
    ["90014", "No Heat", "Heating - No heat", .5],
    ["90015", "No Heat", "Heating - No heat", .5],
  ]);
  assert.ok(rows.every(row => row.pageNumber === 2 && !row.assignedTo));
  assert.match(warnings[0].message, /cross-out/);
  assert.equal(localBusColumn([w("90011", 90, 100), w("90012", 260, 139), w("90013", 305, 205)], 950), null);
});

test("sparse OCR keeps reasons on their rows and reads separate statuses in a grouped word", () => {
  const w = (text, x, y) => ({ ...word(text, x), y, width: 55, height: 16 });
  const words = [
    w("01", 70, 95), w("90011", 132, 95), w("Brake", 320, 95),
    w("02", 70, 115), w("90012", 132, 115), w("Door", 320, 115),
    w("IDOT", 130, 165), w("90014(READY)/90015(FAILED)", 330, 165),
    w("04", 70, 210), w("90013", 132, 210), w("Coolant", 320, 210),
    w("Total", 205, 250), w("90077", 330, 250),
  ];
  const column = localBusColumn(words, 960);
  assert.ok(column);
  const { rows } = localLooseDraft(words, column, 960, 1, "2nd", () => false);
  assert.deepEqual(rows.map(r => [r.busNumber, r.reason]), [
    ["90011", "Brake"], ["90012", "Door"], ["90014", "IDOT - READY"],
    ["90015", "IDOT - FAILED"], ["90013", "Coolant"],
  ]);
});

test("sparse OCR associates separated READY and FAILED annotations with their own buses", () => {
  const w = (text, x, y) => ({ ...word(text, x), y, width: 45, height: 16 });
  const words = [
    w("90011", 132, 95), w("Brake", 320, 95),
    w("90012", 132, 115), w("Door", 320, 115),
    w("IDOT", 130, 165), w("90014", 310, 165), w("(READY)", 363, 165),
    w("90015", 426, 165), w("[FAILED]", 479, 165),
    w("90013", 132, 210), w("Coolant", 320, 210),
  ];
  const column = localBusColumn(words, 960);
  assert.ok(column);
  const { rows } = localLooseDraft(words, column, 960, 1, "2nd", () => false);
  assert.deepEqual(rows.filter(row => ["90014", "90015"].includes(row.busNumber))
    .map(row => [row.busNumber, row.reason, row.repair]), [
    ["90014", "IDOT - READY", "IDOT Prep"], ["90015", "IDOT - FAILED", "IDOT Prep"],
  ]);
});

test("an incomplete OCR annotation cannot consume the next bus or its marker", () => {
  const w = (text, x, y) => ({ ...word(text, x), y, width: 45, height: 16 });
  for (const [broken, complete] of [["(READY", "(FAILED)"], ["[READY", "[FAILED]"]]) {
    const words = [
      w("90011", 132, 95), w("Brake", 320, 95),
      w("90012", 132, 115), w("Door", 320, 115),
      w("IDOT", 130, 165), w("90014", 310, 165), w(broken, 363, 165),
      w("90015", 426, 165), w(complete, 479, 165),
      w("90013", 132, 210), w("Coolant", 320, 210),
    ];
    const column = localBusColumn(words, 960);
    assert.ok(column);
    const sparse = localLooseDraft(words, column, 960, 2, "2nd", () => false);
    const strip = localStripDraft([
      word("05", 25), word("IDOT", 170), word("90014", 310), word(broken, 363),
      word("90015", 426), word(complete, 479),
    ], columns, false, 2, "2nd");
    for (const { rows, warnings } of [sparse, strip]) {
      assert.deepEqual(rows.filter(row => ["90014", "90015"].includes(row.busNumber))
        .map(row => [row.busNumber, row.reason, row.repair]), [
        ["90014", "IDOT", "IDOT Prep"], ["90015", "IDOT - FAILED", "IDOT Prep"],
      ]);
      assert.ok(warnings.some(warning => warning.page === 2 && /incomplete annotation/i.test(warning.message)));
    }
  }
});

test("production client contains the worker, compiled engine, and model at same-origin paths", async () => {
  await Promise.all(["worker.min.js", "tesseract-core-lstm.wasm.js", "eng.traineddata.gz", "LICENSE"]
    .map(file => access(new URL("../dist/client/offline-sheet-ocr-v1/" + file, import.meta.url))));
});

test("the scanner shell cache replaces the previous cache without touching unrelated caches", async () => {
  const script = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
  const cacheNames = new Set(["pace-bus-tracker-shell-v7", "pace-bus-tracker-shell-v8", "unrelated"]);
  const handlers = new Map();
  let claimed = false;
  runInNewContext(script, {
    self: {
      addEventListener: (type, handler) => handlers.set(type, handler),
      clients: { claim: async () => { claimed = true; } },
    },
    caches: {
      keys: async () => [...cacheNames],
      delete: async name => cacheNames.delete(name),
    },
  });
  let activation;
  handlers.get("activate")({ waitUntil: task => { activation = task; } });
  await activation;
  assert.deepEqual([...cacheNames], ["pace-bus-tracker-shell-v8", "unrelated"]);
  assert.equal(claimed, true);
});
