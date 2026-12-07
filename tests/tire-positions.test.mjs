import assert from "node:assert/strict";
import { test } from "node:test";
import {
  REPAIR_OPTIONS, TIRE_POSITIONS, defectFromDraft, defectLabel, hasTirePositionField,
  normalizeDefects, normalizeTirePositions,
} from "../src/lib/defects/repair-catalog.ts";
import { searchCatalogForCategory } from "../src/lib/defects/defect-search.ts";
import { recentDefectDuplicate, saveDefectLogRecord } from "../src/lib/defects/defect-log-sync.ts";
import { defectFingerprint } from "../src/lib/defects/defect-identity.ts";
import { applyDownEntryToFleet, downSheetTirePositions } from "../src/lib/down-sheet/down-sheet-sync.ts";
import { defectLogPayload, defectRow } from "../src/lib/cloud/cloud-sync.ts";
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
  assert.deepEqual(downSheetTirePositions(entry, fleet[0]).get(card.id), ["RRO"]);
  const updated = applyDownEntryToFleet(fleet, { ...entry, repairItems: [{ ...card, tirePositions: ["LRI", "RRI"] }] }, stamp);
  assert.equal(updated[0].defects[0].id, linked.id);
  assert.deepEqual(updated[0].defects[0].tirePositions, ["RRI", "LRI"]);
  assert.deepEqual(applyDownEntryToFleet(updated, entry, stamp)[0].defects[0].tirePositions, ["RRI", "LRI"]);
  const cleared = applyDownEntryToFleet(updated, { ...entry, repairItems: [{ ...card, tirePositions: [] }] }, stamp);
  assert.equal(cleared[0].defects[0].tirePositions, undefined);
});
