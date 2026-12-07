import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DOWN_SHEET_STORAGE_KEY, FLEET_STORAGE_KEY, readDownSheetStorage, readFleetStorage,
  serializeDownSheetPayload, serializeFleetPayload, writeFleetStorageResult,
} from "../src/lib/storage/storage.ts";
import {
  isManualScanUndo, isPendingManualScan, readScanPair, recoverManualScan,
  saveManualScan, SCAN_UNDO_KEY, undoLegacyScan, undoManualScan,
} from "../src/lib/down-sheet/manual-scan-storage.ts";
import { applyCloudPull, readCloudBoardForPush } from "../src/lib/cloud/cloud-live.ts";

function storage(map = new Map()) {
  return {
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: key => map.delete(key),
    copy: () => storage(new Map(map)),
  };
}

function setup() {
  const store = storage();
  const buses = Array.from({ length: 6 }, (_, i) => ({ id: "bus-" + i, notes: "prior", defects: [] }));
  const entries = [{ id: "entry-0", busId: "bus-0", repair: "Prior repair" }];
  const nextEntries = buses.map(({ id }, i) => ({ id: "entry-" + i, busId: id, repair: "Draft repair" }));
  const nextFleet = buses.map((bus, i) => i < 5
    ? { ...bus, notes: "draft", defects: [{ id: "added-by-draft-" + i, details: "Synthetic repair" }] } : bus);
  store.setItem(FLEET_STORAGE_KEY, serializeFleetPayload(buses, { keepFutureField: "fleet" }));
  store.setItem(DOWN_SHEET_STORAGE_KEY, serializeDownSheetPayload(entries, { keepFutureField: "sheet" }));
  return { store, buses, entries, nextEntries, nextFleet };
}

function replaceCollection(store, key, items) {
  const serialize = key === FLEET_STORAGE_KEY ? serializeFleetPayload : serializeDownSheetPayload;
  store.setItem(key, serialize(items, { keepFutureField: key === FLEET_STORAGE_KEY ? "fleet" : "sheet" }));
}

test("the normal five-defect safeguard still refuses a whole-fleet restore", () => {
  const { store, buses, nextFleet } = setup();
  replaceCollection(store, FLEET_STORAGE_KEY, nextFleet);
  assert.equal(writeFleetStorageResult(store, buses).reason, "bulk-loss");
  assert.deepEqual(readFleetStorage(store).buses, nextFleet);
});

test("Undo of five draft-added defects keeps unrelated later edits and envelopes", () => {
  const { store, buses, entries, nextEntries, nextFleet } = setup();
  // The last bus is deliberately outside this draft.
  const touchedEntries = nextEntries.slice(0, 5);
  assert.deepEqual(saveManualScan(store, readScanPair(store), touchedEntries, nextFleet), { ok: true });
  assert.equal(isManualScanUndo(store.getItem(SCAN_UNDO_KEY)), true);
  const laterEntry = { id: "later-entry", busId: "bus-5", repair: "Later repair" };
  const laterBus = { ...buses[5], notes: "Edited elsewhere", defects: [{ id: "keep-this-defect" }] };
  replaceCollection(store, DOWN_SHEET_STORAGE_KEY, [...touchedEntries, laterEntry]);
  replaceCollection(store, FLEET_STORAGE_KEY, [...nextFleet.slice(0, 5), laterBus]);
  const reloaded = store.copy();
  assert.ok(undoManualScan(reloaded, readScanPair(reloaded)).ok);
  assert.deepEqual(readDownSheetStorage(reloaded).entries, [...entries, laterEntry]);
  assert.deepEqual(readFleetStorage(reloaded).buses, [...buses.slice(0, 5), laterBus]);
  assert.equal(readFleetStorage(reloaded).envelope.keepFutureField, "fleet");
  assert.equal(readDownSheetStorage(reloaded).envelope.keepFutureField, "sheet");
  assert.equal(reloaded.getItem(SCAN_UNDO_KEY), null);
});

test("Undo stops on a later edit to a touched bus and preserves both collections and its snapshot", () => {
  const { store, nextEntries, nextFleet } = setup();
  assert.ok(saveManualScan(store, readScanPair(store), nextEntries, nextFleet).ok);
  const laterFleet = nextFleet.map((bus, i) => i ? bus : { ...bus, notes: "Newer work on this bus" });
  replaceCollection(store, FLEET_STORAGE_KEY, laterFleet);
  const before = readScanPair(store);
  assert.deepEqual(undoManualScan(store, before), { ok: false, reason: "conflict" });
  assert.deepEqual(readScanPair(store), before);
});

test("a stale cross-tab snapshot cannot clobber a newer record when applying the draft", () => {
  const { store, entries, nextEntries, nextFleet } = setup();
  const stale = readScanPair(store);
  const newer = [{ ...entries[0], repair: "Another tab's edit" }];
  replaceCollection(store, DOWN_SHEET_STORAGE_KEY, newer);
  assert.deepEqual(saveManualScan(store, stale, nextEntries, nextFleet), { ok: false, reason: "conflict" });
  assert.deepEqual(readDownSheetStorage(store).entries, newer);
  assert.equal(store.getItem(SCAN_UNDO_KEY), null);
});

test("failure writing the fleet rolls back the sheet and retains any previous Undo", () => {
  const { store, buses, entries, nextEntries, nextFleet } = setup();
  const previous = JSON.stringify({ entries, fleet: buses });
  store.setItem(SCAN_UNDO_KEY, previous);
  const before = readScanPair(store);
  const originalSet = store.setItem;
  let sawPending = false;
  store.setItem = (key, value) => {
    if (key === FLEET_STORAGE_KEY) {
      sawPending = true;
      assert.equal(isPendingManualScan(store.getItem(SCAN_UNDO_KEY)), true);
      assert.equal(readCloudBoardForPush(store), null);
      assert.equal(applyCloudPull(store, {}, () => assert.fail("announced a half-save")).ok, false);
      throw new DOMException("Synthetic error", "QuotaExceededError");
    }
    originalSet(key, value);
  };
  assert.deepEqual(saveManualScan(store, before, nextEntries, nextFleet), { ok: false, reason: "storage-full" });
  assert.ok(sawPending);
  assert.deepEqual(readScanPair(store), before);
  assert.ok(readCloudBoardForPush(store));
});

test("a failed Undo fleet write keeps the committed draft and the Undo remains retryable", () => {
  const { store, nextEntries, nextFleet } = setup();
  assert.ok(saveManualScan(store, readScanPair(store), nextEntries, nextFleet).ok);
  const before = readScanPair(store);
  const originalSet = store.setItem;
  store.setItem = (key, value) => {
    if (key === FLEET_STORAGE_KEY) throw new Error("Synthetic write failure");
    originalSet(key, value);
  };
  assert.deepEqual(undoManualScan(store, before), { ok: false, reason: "failed" });
  assert.deepEqual(readScanPair(store), before);
  store.setItem = originalSet;
  assert.ok(undoManualScan(store, readScanPair(store)).ok);
});

test("reload recovers an interruption after either write while preserving unrelated newer rows", () => {
  for (const stopAt of [FLEET_STORAGE_KEY, SCAN_UNDO_KEY]) {
    const { store, buses, entries, nextEntries, nextFleet } = setup();
    const originalSet = store.setItem;
    let interrupted;
    store.setItem = (key, value) => {
      if (key === stopAt && isPendingManualScan(store.getItem(SCAN_UNDO_KEY)) && !interrupted) {
        interrupted = store.copy();
      }
      originalSet(key, value);
    };
    assert.ok(saveManualScan(store, readScanPair(store), nextEntries.slice(0, 5), nextFleet).ok);
    assert.ok(interrupted);
    assert.equal(readCloudBoardForPush(interrupted), null);
    const laterBus = { ...buses[5], notes: "saved in another tab" };
    const laterEntry = { id: "later-entry", busId: "bus-5", repair: "saved in another tab" };
    replaceCollection(interrupted, FLEET_STORAGE_KEY, [...readFleetStorage(interrupted).buses.slice(0, 5), laterBus]);
    replaceCollection(interrupted, DOWN_SHEET_STORAGE_KEY, [...readDownSheetStorage(interrupted).entries, laterEntry]);
    assert.deepEqual(recoverManualScan(interrupted), { ok: true });
    assert.deepEqual(readDownSheetStorage(interrupted).entries, [...entries, laterEntry]);
    assert.deepEqual(readFleetStorage(interrupted).buses, [...buses.slice(0, 5), laterBus]);
    assert.equal(interrupted.getItem(SCAN_UNDO_KEY), null);
  }
});

test("an interrupted operation refuses to roll back a now-edited draft row", () => {
  const { store, nextEntries, nextFleet } = setup();
  const originalSet = store.setItem;
  let interrupted;
  store.setItem = (key, value) => {
    if (key === FLEET_STORAGE_KEY) interrupted = store.copy();
    originalSet(key, value);
  };
  assert.ok(saveManualScan(store, readScanPair(store), nextEntries, nextFleet).ok);
  const laterEntries = nextEntries.map((entry, i) => i ? entry : { ...entry, repair: "Don't erase another user's edit" });
  replaceCollection(interrupted, DOWN_SHEET_STORAGE_KEY, laterEntries);
  const before = readScanPair(interrupted);
  assert.deepEqual(recoverManualScan(interrupted), { ok: false, reason: "conflict", pending: true });
  assert.deepEqual(readScanPair(interrupted), before);
  assert.equal(readCloudBoardForPush(interrupted), null);
});

test("a legacy whole-snapshot Undo rejected by the bulk safeguard keeps the snapshot and both collections", () => {
  const { store, buses, entries, nextEntries, nextFleet } = setup();
  replaceCollection(store, FLEET_STORAGE_KEY, nextFleet);
  replaceCollection(store, DOWN_SHEET_STORAGE_KEY, nextEntries);
  store.setItem(SCAN_UNDO_KEY, JSON.stringify({ entries, fleet: buses }));
  const before = readScanPair(store);
  assert.deepEqual(undoLegacyScan(store, before, entries, buses), { ok: false, reason: "bulk-loss" });
  assert.deepEqual(readScanPair(store), before);
});
