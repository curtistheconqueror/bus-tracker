import assert from "node:assert/strict";
import { test } from "node:test";
import {
  REPAIR_OPTIONS, TIRE_POSITIONS, defectFromDraft, defectLabel, hasTirePositionField,
  normalizeDefects, normalizeTirePositions,
} from "../src/lib/defects/repair-catalog.ts";
import { searchCatalogForCategory } from "../src/lib/defects/defect-search.ts";
import { recentDefectDuplicate, saveDefectLogRecord } from "../src/lib/defects/defect-log-sync.ts";
import { adoptableDefect, defectFingerprint, matchingUnresolvedDefectId } from "../src/lib/defects/defect-identity.ts";
import { mergeDuplicateDefects } from "../src/lib/defects/duplicate-defects.ts";
import { applyDownEntryToFleet, downSheetTirePositionLabels } from "../src/lib/down-sheet/down-sheet-sync.ts";
import { defectLogPayload, defectRow } from "../src/lib/cloud/cloud-sync.ts";
import { mergeDefectLog } from "../src/lib/storage/section-transfer.ts";

const stamp = "2026-12-07T04:00:00.000Z";
const later = "2026-12-07T04:10:00.000Z";
const category = "Tires and Wheels";
const issue = "Flat / air leak";
const report = {
  id: "tire-legacy", category, issue, details: "Flat after the morning run.",
  operability: "down", state: "open", source: "defect-log", createdAt: stamp,
};
const rro = { ...report, id: "rear-outer", tirePositions: ["RRO"] };
const rri = { ...report, id: "rear-inner", tirePositions: ["RRI"] };
const bus = { id: "bus-qa", n: "90011", s: "service", l: "garage-1", defects: [] };
const sheet = {
  id: "sheet-1", busId: bus.id, busNumber: bus.n, category, repair: issue,
  customReason: report.details, assignmentType: "Mechanic", assignedTo: "QA",
  workflow: "Scheduled", operationalStatus: "out",
};

test("the six position labels and tire catalog eligibility are exact", () => {
  assert.deepEqual(TIRE_POSITIONS, ["C/S Front", "R/S Front", "RRO", "RRI", "LRO", "LRI"]);
  for (const title of REPAIR_OPTIONS[category]) assert.equal(hasTirePositionField(category, title), true);
  assert.equal(searchCatalogForCategory("low air", category).inCategory[0].value, issue);
  assert.equal(hasTirePositionField(category, ""), false);
  assert.equal(hasTirePositionField("Brakes", "ABS warning"), false);
  assert.equal(hasTirePositionField("Bus Accessories", "Ramp, Lift and Kneeler - Wheelchair ramp"), false);
  assert.deepEqual(normalizeTirePositions(["LRI", "RRI", "RRI", "C/S Front", "unknown"], category, issue), [
    "C/S Front", "RRI", "LRI",
  ]);
  assert.equal(normalizeTirePositions([], category, issue), undefined);
  assert.equal(normalizeTirePositions("RRO", category, issue), undefined);
});

test("an existing defect saves and clears positions without changing its note or legacy records", () => {
  const first = saveDefectLogRecord([bus], [], bus.id, { ...rro, tirePositions: ["RRO", "C/S Front"] }, false, stamp);
  const [reopened] = normalizeDefects(first.fleet[0].defects);
  assert.deepEqual(reopened.tirePositions, ["C/S Front", "RRO"]);
  assert.equal(reopened.details, report.details);
  assert.match(defectLabel(reopened), /C\/S Front, RRO/);
  const cleared = saveDefectLogRecord(first.fleet, [], bus.id, { ...reopened, tirePositions: [] }, false, later);
  assert.equal(cleared.error, null);
  assert.deepEqual(normalizeDefects(cleared.fleet[0].defects).map(d => [d.id, d.details, d.tirePositions]),
    [[rro.id, report.details, undefined]]);
  assert.equal(normalizeDefects([report])[0].tirePositions, undefined);
  assert.equal(normalizeDefects([{ ...rro, category: "Brakes", issue: "ABS warning" }])[0].tirePositions, undefined);
});

test("same-description RRO and RRI reports stay independent, alongside a positionless report", () => {
  const first = saveDefectLogRecord([bus], [], bus.id, rro, false, stamp);
  assert.equal(recentDefectDuplicate(first.fleet[0], rri, stamp), null);
  assert.equal(recentDefectDuplicate(first.fleet[0], { ...rri, tirePositions: ["RRO"] }, stamp)?.id, rro.id);
  const second = saveDefectLogRecord(first.fleet, [], bus.id, rri, false, stamp);
  const third = saveDefectLogRecord(second.fleet, [], bus.id, report, false, stamp);
  assert.deepEqual(third.fleet[0].defects.map(defect => [defect.id, defect.tirePositions]), [
    [rro.id, ["RRO"]], [rri.id, ["RRI"]], [report.id, undefined],
  ]);
});

test("the existing Shop Cloud detail round trip keeps wheel records separate and propagates a clear", () => {
  const { id, ...draft } = rri;
  const mapDefect = defectFromDraft({ ...draft, tirePositions: ["RRI", "R/S Front"] }, "select", id);
  assert.deepEqual(mapDefect.tirePositions, ["R/S Front", "RRI"]);
  assert.equal(defectFromDraft(draft, "manual", id).tirePositions, undefined);

  const send = (records, at) => {
    const rows = records.map(item => defectRow(item, bus.n, { initials: "QA", deviceLabel: "Fixture" }, at));
    return defectLogPayload(JSON.parse(JSON.stringify(rows)), at);
  };
  const receiver = { ...bus, id: "device-b-bus", defects: [report] };
  const initial = mergeDefectLog([receiver], send([rro, mapDefect], stamp)).buses;
  const cleared = saveDefectLogRecord(initial, [], receiver.id, { ...rro, tirePositions: [] }, false, later);
  const update = cleared.fleet[0].defects.find(item => item.id === rro.id);
  const pulled = mergeDefectLog(initial, send([update], later)).buses;
  assert.deepEqual(normalizeDefects(pulled[0].defects).map(d => [d.id, d.details, d.tirePositions]), [
    [report.id, report.details, undefined],
    [rro.id, report.details, undefined],
    [mapDefect.id, report.details, ["R/S Front", "RRI"]],
  ]);
});

test("Down Sheet only displays positions on an established link of the same repair", () => {
  const card = (id, extra = {}) => ({ id, category, repair: issue, details: report.details, ...extra });
  const inner = { ...rri, sheetCard: "downsheet-sheet-1-inner" };
  const fleetBus = { ...bus, defects: [rro, inner] };
  const entry = { ...sheet, defectId: rro.id, repairItems: [card("outer"), card("inner"), card("unlinked")] };
  assert.deepEqual([...downSheetTirePositionLabels(entry, fleetBus)], [["outer", "RRO"], ["inner", "RRI"]]);
  const changed = { ...entry, repairItems: [card("outer"), card("inner", { repair: "Tire wear" })] };
  assert.deepEqual([...downSheetTirePositionLabels(changed, fleetBus)], [["outer", "RRO"]]);
  const unbound = { ...sheet, repairItems: [card("first")] };
  assert.equal(downSheetTirePositionLabels(unbound, { ...bus, defects: [rro] }).size, 0);
  assert.equal(downSheetTirePositionLabels({ ...entry, defectId: report.id }, { ...bus, defects: [report] }).size, 0);
  const fixed = applyDownEntryToFleet([fleetBus], { ...entry, workflow: "Completed", repairItems: entry.repairItems.slice(0, 2) }, later);
  assert.deepEqual(fixed[0].defects.map(d => [d.id, d.state, d.tirePositions]), [
    [rro.id, "completed", ["RRO"]], [rri.id, "completed", ["RRI"]],
  ]);
});

test("unlinked scans preserve exact non-tire adoption and leave ambiguous wheels unassigned", () => {
  const brakes = { ...report, id: "brakes-a", category: "Brakes", issue: "ABS warning" };
  const second = { ...brakes, id: "brakes-b" };
  const scan = { category, repair: issue, reason: report.details };
  assert.equal(matchingUnresolvedDefectId({ ...bus, defects: [brakes, second] }, {
    category: brakes.category, repair: brakes.issue, reason: brakes.details,
  }), brakes.id);
  assert.equal(adoptableDefect([brakes, second], brakes, new Set([brakes.id]))?.id, second.id);
  assert.equal(matchingUnresolvedDefectId({ ...bus, defects: [rro] }, scan), rro.id);
  assert.equal(matchingUnresolvedDefectId({ ...bus, defects: [report] }, scan), report.id);
  assert.equal(matchingUnresolvedDefectId({ ...bus, defects: [rro, rri] }, scan), undefined);
  assert.equal(adoptableDefect([rro, rri], report, new Set([rro.id])), undefined);
});

test("duplicate cleanup distinguishes each position and text containing a separator", () => {
  const pipeNote = { ...report, id: "pipe-note", details: report.details + "|RRO" };
  const copy = { ...rro, id: "copy-rro" };
  assert.notEqual(defectFingerprint(pipeNote), defectFingerprint(rro));
  assert.notEqual(defectFingerprint(rro), defectFingerprint(rri));
  const result = mergeDuplicateDefects([{ ...bus, defects: [rro, rri, report, pipeNote, copy] }], [
    { ...sheet, defectId: rro.id },
  ], later);
  assert.equal(result.removed, 1);
  assert.deepEqual(result.buses[0].defects.map(d => d.id), [rro.id, rri.id, report.id, pipeNote.id]);
  assert.equal(result.entries[0].defectId, rro.id);
});
