import assert from "node:assert/strict";
import { test } from "node:test";
import {
  REPAIR_OPTIONS, TIRE_POSITIONS, defectFromDraft, defectLabel, hasTirePositionField,
  normalizeDefects, normalizeTirePositions,
} from "../src/lib/defects/repair-catalog.ts";
import { searchCatalogForCategory } from "../src/lib/defects/defect-search.ts";
import { recentDefectDuplicate, saveDefectLogRecord } from "../src/lib/defects/defect-log-sync.ts";
import { defectFingerprint, matchingUnresolvedDefectId } from "../src/lib/defects/defect-identity.ts";
import { mergeDuplicateDefects } from "../src/lib/defects/duplicate-defects.ts";
import { applyDownEntryToFleet, downSheetRepairLinks } from "../src/lib/down-sheet/down-sheet-sync.ts";
import { normalizeRepairItems, repairItemFromDefect } from "../src/lib/down-sheet/down-sheet-repair-items.ts";
import { defectLogPayload, defectRow, downSheetPayload, downSheetRow } from "../src/lib/cloud/cloud-sync.ts";
import { mergeDefectLog } from "../src/lib/storage/section-transfer.ts";

const stamp = "2026-12-07T04:00:00.000Z";
const category = "Tires and Wheels";
const issue = "Flat / air leak";
const report = {
  id: "tire-one", category, issue, details: "Flat after the morning run.",
  operability: "down", state: "open", source: "defect-log", createdAt: stamp,
};
const bus = { id: "bus-qa", n: "90011", s: "service", l: "garage-1", defects: [] };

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

test("the same defect can save, reopen, and clear positions while details stay intact", () => {
  const first = saveDefectLogRecord([bus], [], bus.id, { ...report, tirePositions: ["RRI", "C/S Front"] }, false, stamp);
  const [reopened] = normalizeDefects(first.fleet[0].defects);
  assert.deepEqual(reopened.tirePositions, ["C/S Front", "RRI"]);
  assert.equal(reopened.details, report.details);
  assert.match(defectLabel(reopened), /C\/S Front, RRI/);
  const later = "2026-12-07T04:10:00.000Z";
  const cleared = saveDefectLogRecord(first.fleet, [], bus.id, { ...reopened, tirePositions: [] }, false, later);
  assert.equal(cleared.error, null);
  assert.equal(normalizeDefects(cleared.fleet[0].defects)[0].tirePositions, undefined);
  assert.equal(cleared.fleet[0].defects[0].details, report.details);
  assert.equal(normalizeDefects([report])[0].tirePositions, undefined);
  assert.equal(normalizeDefects([{ ...report, category: "Brakes", issue: "ABS warning", tirePositions: ["RRO"] }])[0].tirePositions, undefined);
});

test("a fresh report on the same bus stays independent when it names a different wheel", () => {
  const first = saveDefectLogRecord([bus], [], bus.id, { ...report, tirePositions: ["RRO"] }, false, stamp);
  const other = { ...report, id: "tire-two", tirePositions: ["RRI"] };
  assert.equal(recentDefectDuplicate(first.fleet[0], other, stamp), null);
  assert.notEqual(defectFingerprint(first.fleet[0].defects[0]), defectFingerprint(other));
  assert.equal(recentDefectDuplicate(first.fleet[0], { ...other, tirePositions: ["RRO"] }, stamp)?.id, report.id);
  const second = saveDefectLogRecord(first.fleet, [], bus.id, other, false, stamp);
  assert.equal(second.fleet[0].defects.length, 2);
  assert.deepEqual(second.fleet[0].defects.map(defect => defect.tirePositions), [["RRO"], ["RRI"]]);
});

test("map construction and the existing Shop Cloud detail round trip preserve all selections", () => {
  const { id, ...draft } = report;
  const defect = defectFromDraft({ ...draft, tirePositions: ["LRO", "R/S Front"] }, "select", id);
  assert.deepEqual(defect.tirePositions, ["R/S Front", "LRO"]);
  const cloud = defectRow(defect, bus.n, { initials: "QA", deviceLabel: "Fixture" }, stamp);
  assert.deepEqual(cloud.detail.tirePositions, defect.tirePositions);
  const payload = defectLogPayload([cloud], stamp);
  const merged = mergeDefectLog([bus], payload).buses;
  assert.deepEqual(normalizeDefects(merged[0].defects)[0].tirePositions, defect.tirePositions);
  assert.equal(merged[0].defects[0].details, report.details);
  assert.equal(defectFromDraft({ ...draft, tirePositions: ["RRO"] }, "manual", id).tirePositions, undefined);
});

test("Down Sheet position edits update the linked defect, and an untouched card keeps its value", () => {
  const linked = { ...report, tirePositions: ["RRO"] };
  const card = { id: "card-1", category, repair: issue, details: report.details };
  const entry = {
    id: "sheet-1", defectId: linked.id, busId: bus.id, category, repair: issue,
    customReason: report.details, repairItems: [card], assignmentType: "Mechanic",
    assignedTo: "", workflow: "Scheduled", operationalStatus: "out",
  };
  const fleet = [{ ...bus, defects: [linked] }];
  assert.deepEqual(downSheetRepairLinks(entry, fleet[0]).get(card.id)?.tirePositions, ["RRO"]);
  const updated = applyDownEntryToFleet(fleet, { ...entry, repairItems: [{ ...card, tirePositions: ["LRI", "RRI"] }] }, stamp);
  assert.equal(updated[0].defects[0].id, linked.id);
  assert.deepEqual(updated[0].defects[0].tirePositions, ["RRI", "LRI"]);
  assert.deepEqual(applyDownEntryToFleet(updated, entry, stamp)[0].defects[0].tirePositions, ["RRI", "LRI"]);
  const cleared = applyDownEntryToFleet(updated, { ...entry, repairItems: [{ ...card, tirePositions: [] }] }, stamp);
  assert.equal(cleared[0].defects[0].tirePositions, undefined);
});

const sheet = {
  id: "sheet-1", busId: bus.id, busNumber: bus.n, category, repair: issue,
  customReason: report.details, assignmentType: "Mechanic", assignedTo: "QA",
  workflow: "Scheduled", operationalStatus: "out",
};
const rro = { ...report, id: "rear-outer", tirePositions: ["RRO"] };
const rri = { ...report, id: "rear-inner", tirePositions: ["RRI"] };

test("generated Down Sheet cards keep each tire defect ID through normalization, sync, and completion", () => {
  const existing = [rro, rri];
  const generated = { ...sheet, repairItems: existing.map(repairItemFromDefect) };
  const cloud = downSheetRow(generated, { initials: "QA", deviceLabel: "Fixture" }, stamp);
  const returned = downSheetPayload([cloud], stamp).entries[0];
  const repairItems = normalizeRepairItems(returned.repairItems, {});
  const entry = { ...generated, repairItems };
  assert.deepEqual(repairItems.map(item => item.linkedDefectId), [rro.id, rri.id]);
  assert.ok(repairItems.every(item => item.tirePositions === undefined));
  const fleet = [{ ...bus, defects: existing }];
  assert.deepEqual([...downSheetRepairLinks(entry, fleet[0]).values()].map(defect => defect.tirePositions), [["RRO"], ["RRI"]]);

  const oneFixed = { ...entry, repairItems: [{ ...repairItems[0], done: true }, repairItems[1]] };
  const first = applyDownEntryToFleet(fleet, oneFixed, stamp);
  assert.deepEqual(first[0].defects.map(({ id, state }) => [id, state]), [[rro.id, "completed"], [rri.id, "open"]]);
  const allFixed = { ...oneFixed, workflow: "Completed" };
  const second = applyDownEntryToFleet(first, allFixed, stamp);
  const reopened = applyDownEntryToFleet(second, allFixed, stamp);
  assert.deepEqual(reopened[0].defects.map(({ id, state, details, tirePositions }) => [id, state, details, tirePositions]), [
    [rro.id, "completed", report.details, ["RRO"]], [rri.id, "completed", report.details, ["RRI"]],
  ]);
});

test("a completed linked defect keeps its positions and credit on a stale draft", () => {
  const original = { ...rro, state: "completed", completedBy: "MK", completedAt: stamp };
  const card = repairItemFromDefect(rro);
  const stale = { ...sheet, repairItems: [{ ...card, tirePositions: ["LRO"] }] };
  const fleet = [{ ...bus, defects: [original] }];
  assert.equal(downSheetRepairLinks(stale, fleet[0]).get(card.id)?.state, "completed");
  for (const workflow of ["Scheduled", "Completed"]) {
    const next = applyDownEntryToFleet(fleet, { ...stale, workflow }, stamp)[0].defects[0];
    assert.deepEqual([next.id, next.state, next.tirePositions, next.completedBy], [original.id, "completed", ["RRO"], "MK"]);
  }
});

test("positionless scans can link a unique match but cannot choose between wheels", () => {
  const scan = { category, repair: issue, reason: report.details };
  assert.equal(matchingUnresolvedDefectId({ ...bus, defects: [rro] }, scan), rro.id);
  assert.equal(matchingUnresolvedDefectId({ ...bus, defects: [report] }, scan), report.id);
  assert.equal(matchingUnresolvedDefectId({ ...bus, defects: [rro, rri] }, scan), undefined);
  assert.equal(matchingUnresolvedDefectId({ ...bus, defects: [rro, report] }, scan), undefined);
  const card = { id: "scan-card", category, repair: issue, details: report.details };
  const positioned = { ...sheet, defectId: rri.id, repairItems: [card] };
  const fleet = [{ ...bus, defects: [rro, rri] }];
  const unbound = { ...positioned, defectId: undefined, repairItems: [repairItemFromDefect(rro), card] };
  assert.equal(downSheetRepairLinks(unbound, fleet[0]).has(card.id), false, "reserving RRO does not identify an unknown wheel as RRI");
  const after = applyDownEntryToFleet(fleet, { ...positioned, workflow: "Completed" }, stamp);
  assert.deepEqual(after[0].defects.map(({ id, state, tirePositions }) => [id, state, tirePositions]), [
    [rro.id, "open", ["RRO"]], [rri.id, "completed", ["RRI"]],
  ]);
});

test("duplicate cleanup keeps distinct tire positions and note delimiters, and relinks safely", () => {
  const otherNote = { ...report, id: "note-with-pipe", details: report.details + "|RRO" };
  assert.notEqual(defectFingerprint(otherNote), defectFingerprint(rro));
  const clone = { ...rro, id: "rear-outer-copy" };
  const unique = mergeDuplicateDefects([{ ...bus, defects: [rro, clone] }], [sheet], stamp);
  assert.equal(unique.removed, 1);
  assert.equal(unique.entries[0].defectId, rro.id);
  const mixed = mergeDuplicateDefects([{ ...bus, defects: [rro, clone, rri, otherNote] }], [sheet], stamp);
  assert.equal(mixed.removed, 1);
  assert.deepEqual(mixed.buses[0].defects.map(defect => defect.id), [rro.id, rri.id, otherNote.id]);
  assert.equal(mixed.entries[0].defectId, undefined);

  const named = { ...sheet, defectId: rro.id, repairItems: [repairItemFromDefect(clone), repairItemFromDefect(rri)] };
  const folded = mergeDuplicateDefects([{ ...bus, defects: [rro, clone, rri] }], [named], stamp);
  const [cleaned] = folded.entries;
  assert.deepEqual(cleaned.repairItems.map(item => item.linkedDefectId), [rro.id, rri.id]);
  const after = applyDownEntryToFleet(folded.buses, { ...cleaned, workflow: "Completed" }, stamp);
  assert.deepEqual(after[0].defects.map(({ id, state }) => [id, state]), [[rro.id, "completed"], [rri.id, "completed"]]);
});
