import assert from "node:assert/strict";
import { test } from "node:test";
import { appendRecoveryRepair, planDownSheetRecovery } from "../src/lib/down-sheet/scan-recovery-save.ts";
import { commitRecovery, readRecoveryUndo, recoveryUndoToken, recoveryIsLocal, undoRecovery } from "../src/lib/down-sheet/scan-recovery-storage.ts";
import { DOWN_SHEET_STORAGE_KEY, readDownSheetPayload, serializeDownSheetPayload } from "../src/lib/storage/storage.ts";
import { CLOUD_CONFIG_STORAGE_KEY, CLOUD_SENT_STORAGE_KEY, readRemovedEntries, removedEntryRows, EMPTY_CLOUD_CONFIG, downSheetRow } from "../src/lib/cloud/cloud-sync.ts";

const current = { id: "existing", busId: "a", busNumber: "90011", workflow: "In Progress", category: "Engine",
  repair: "Oil leak", customReason: "Leave this alone", assignedTo: "Current mechanic", defectId: "legacy-defect" };
const other = { ...current, id: "unselected", busId: "b", busNumber: "90017" };
const add = { ...current, id: "new", busId: "c", busNumber: "90021" };
const fleet = [{ id: "a", n: "90011", s: "out" }, { id: "b", n: "90017", s: "out" }, { id: "c", n: "90021", s: "shop" }];
const selection = { busId: "a", busNumber: "90011", reason: "Check warning", category: "", repair: "", assignedTo: "" };
function fixture(refuse = false) {
  const state = new Map([[DOWN_SHEET_STORAGE_KEY, serializeDownSheetPayload([current, other], { keep: "metadata" })]]);
  let writes = 0;
  const storage = { getItem: key => state.get(key) ?? null, setItem: (key, data) => {
    if (refuse) throw new DOMException("Full", "QuotaExceededError");
    writes++;
    state.set(key, data);
  } };
  return { storage, state, writes: () => writes, raw: () => storage.getItem(DOWN_SHEET_STORAGE_KEY) };
}

test("reviewed fallback adds a card without overwriting legacy repair, assignment or identity", () => {
  const valid = planDownSheetRecovery([current, other], fleet, [selection], 2);
  assert.deepEqual(valid.issues, []);
  assert.equal(valid.changes[0].existingRepair, "Oil leak — Leave this alone");
  const saved = appendRecoveryRepair(current, valid.changes[0], "new-repair");
  assert.equal(saved.repairItems[0].id, "legacy-defect");
  assert.equal(saved.repairItems[0].details, current.customReason);
  assert.equal(saved.repairItems[1].details, selection.reason);
  assert.equal(saved.assignedTo, current.assignedTo);
  assert.equal(saved.workflow, current.workflow);
  const assigned = planDownSheetRecovery([current], fleet, [{ ...selection, assignedTo: "Other mechanic" }], 2);
  assert.equal(assigned.changes[0].assignedTo, current.assignedTo);
  assert.equal(assigned.issues.length, 1);
});

test("fallback refuses duplicate selections, no reason, mismatched fleet identity and addition at capacity", () => {
  const plan = (rows, limit = 2) => planDownSheetRecovery([current, other], fleet, rows, limit);
  for (const rows of [[selection, selection], [{ ...selection, reason: "" }], [{ ...selection, busId: "b" }],
    [{ ...selection, busId: "c", busNumber: "90021" }]]) assert.ok(plan(rows).issues.length);
});

test("recovery classifies recognized vendors on new entries and leaves mechanic assignments alone", () => {
  const row = { ...selection, busId: "c", busNumber: "90021" };
  for (const [assignedTo, expected] of [["Cummins", "Vendor"], ["Test mechanic", "Mechanic"], ["", "Mechanic"]]) {
    const result = planDownSheetRecovery([current], fleet, [{ ...row, assignedTo }], 3);
    assert.deepEqual(result.issues, []);
    assert.equal(result.changes[0].newAssignmentType, expected);
    assert.equal(result.changes[0].assignedTo, assignedTo);
  }
});

test("one durable sheet write publishes only additions and selected updates, with no tombstone", () => {
  const f = fixture();
  const saved = { ...current, updatedAt: "2026-12-07T01:02:03Z" };
  assert.equal(commitRecovery(f.storage, f.raw(), [current, other], [{ before: current, saved }, { before: null, saved: add }]).ok, true);
  assert.equal(f.writes(), 1);
  const payload = readDownSheetPayload(f.raw());
  assert.equal(payload.envelope.keep, "metadata");
  assert.equal(readRecoveryUndo(payload.envelope).length, 2);
  assert.deepEqual(payload.entries, [saved, other, add]);
  assert.deepEqual(removedEntryRows(readRemovedEntries(f.storage), EMPTY_CLOUD_CONFIG, "now"), []);
  assert.ok(payload.entries.every(row => downSheetRow(row, EMPTY_CLOUD_CONFIG, "now").deleted_at === null));
});

test("local Undo reverses only untouched saved rows and preserves a newer unrelated edit", () => {
  const f = fixture();
  const saved = { ...current, customReason: "edited" };
  const patches = [{ before: current, saved }, { before: null, saved: add }];
  assert.ok(commitRecovery(f.storage, f.raw(), [current, other], patches).ok);
  const newer = { ...other, customReason: "newer untouched" };
  f.state.set(DOWN_SHEET_STORAGE_KEY, serializeDownSheetPayload([saved, newer, add], readDownSheetPayload(f.raw()).envelope));
  assert.equal(undoRecovery(f.storage, recoveryUndoToken(readDownSheetPayload(f.raw()).envelope), () => false).ok, false);
  assert.equal(readRecoveryUndo(readDownSheetPayload(f.raw()).envelope).length, 2);
  assert.deepEqual(undoRecovery(f.storage, recoveryUndoToken(readDownSheetPayload(f.raw()).envelope), () => true), { ok: true, entries: [current, newer] });
  assert.deepEqual(readRemovedEntries(f.storage), {});
});

test("an older tab cannot undo a newer recovery save", () => {
  const f = fixture();
  const first = { ...current, customReason: "First review" };
  assert.ok(commitRecovery(f.storage, f.raw(), [current, other], [{ before: current, saved: first }]).ok);
  const displayed = recoveryUndoToken(readDownSheetPayload(f.raw()).envelope);
  const second = { ...other, customReason: "Second review" };
  assert.ok(commitRecovery(f.storage, f.raw(), [first, other], [{ before: other, saved: second }]).ok);
  const newer = f.raw();
  assert.equal(undoRecovery(f.storage, displayed, () => true).ok, false);
  assert.equal(f.raw(), newer);
});

test("changed target, closed cloud boundary, stale preview and refused storage keep the original data", () => {
  const f = fixture();
  const patch = [{ before: current, saved: { ...current, customReason: "reviewed" } }];
  assert.equal(commitRecovery(f.storage, "stale", [current, other], patch).ok, false);
  assert.equal(f.writes(), 0);
  for (const key of [CLOUD_CONFIG_STORAGE_KEY, CLOUD_SENT_STORAGE_KEY]) {
    f.state.set(key, "{}");
    assert.equal(recoveryIsLocal(f.storage), false);
    assert.equal(commitRecovery(f.storage, f.raw(), [current, other], patch).ok, false);
    f.state.delete(key);
  }
  const full = fixture(true);
  assert.equal(commitRecovery(full.storage, full.raw(), [current, other], patch).reason, "storage-full");
  assert.deepEqual(readRecoveryUndo(readDownSheetPayload(full.raw()).envelope), []);
  assert.equal(commitRecovery(f.storage, f.raw(), [current, other], patch).ok, true);
  f.state.set(DOWN_SHEET_STORAGE_KEY, serializeDownSheetPayload([{...current,customReason:"newer"}, other], readDownSheetPayload(f.raw()).envelope));
  assert.equal(undoRecovery(f.storage, recoveryUndoToken(readDownSheetPayload(f.raw()).envelope), () => true).ok, false);
  assert.equal(readRecoveryUndo(readDownSheetPayload(f.raw()).envelope).length, 1);
});
