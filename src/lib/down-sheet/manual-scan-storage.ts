import {
  DOWN_SHEET_STORAGE_KEY, FLEET_STORAGE_KEY, announceRecordWrite, readDownSheetPayload,
  readFleetPayload, sameStoredUndoSnapshot, serializeDownSheetPayload, serializeFleetPayload,
  writeDownSheetStorageResult, writeFleetStorageResult, writeSetting,
  type FleetWriteReason,
} from "../storage/storage.ts";

export const SCAN_UNDO_KEY = "pace-down-sheet-scan-undo-v1";
const PENDING = "manual-scan-pending";
const MANUAL = "manual-scan";

type Identified = { id: string };
type StorageAccess = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Change<T> = { id: string; before: T | null; after: T | null };
type DraftUndo<E, B> = { kind: typeof MANUAL; entries: Change<E>[]; fleet: Change<B>[] };
type Pending<E, B> = { kind: typeof PENDING; previous: string | null; change: DraftUndo<E, B> };
type Result = { ok: true } | { ok: false; reason: FleetWriteReason | "conflict" | "no-import"; pending?: boolean };

function readUndo(raw: string | null): unknown {
  try { return JSON.parse(raw ?? "null"); } catch { return null; }
}

export function isPendingManualScan(raw: string | null) {
  const value = readUndo(raw);
  return !!value && typeof value === "object" && "kind" in value && value.kind === PENDING;
}

function changesAreValid(value: unknown): value is Change<Identified>[] {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  for (const row of value) {
    if (!row || typeof row.id !== "string" || !row.id || ids.has(row.id)) return false;
    if (![row.before, row.after].every(record => record === null || (record && record.id === row.id))) return false;
    if (row.before === null && row.after === null) return false;
    ids.add(row.id);
  }
  return true;
}

function draftUndo(value: unknown): value is DraftUndo<Identified, Identified> {
  return !!value && typeof value === "object" && "kind" in value && value.kind === MANUAL
    && "entries" in value && changesAreValid(value.entries)
    && "fleet" in value && changesAreValid(value.fleet) && value.fleet.every(row => row.before && row.after);
}

function indexed<T extends Identified>(rows: T[]) {
  const result = new Map<string, T>();
  for (const row of rows) {
    if (!row || typeof row.id !== "string" || !row.id || result.has(row.id)) return null;
    result.set(row.id, row);
  }
  return result;
}

function equal(left: unknown, right: unknown) {
  return left === right || sameStoredUndoSnapshot(JSON.stringify(left), JSON.stringify(right));
}

function diff<T extends Identified>(before: T[], after: T[]): Change<T>[] | null {
  const original = indexed(before);
  const next = indexed(after);
  if (!original || !next) return null;
  return [...new Set([...original.keys(), ...next.keys()])].flatMap(id => {
    const before = original.get(id) ?? null;
    const after = next.get(id) ?? null;
    return equal(before, after) ? [] : [{ id, before, after }];
  });
}

/** Revert touched rows only. Recovery can encounter either image per row because
 * the two collections may have been written before the tab stopped. */
function reverse<T extends Identified>(rows: T[], change: Change<T>[], recovering: boolean): T[] | null {
  const current = indexed(rows);
  if (!current) return null;
  for (const { id, before, after } of change) {
    const held = current.get(id) ?? null;
    if (recovering && equal(held, before)) continue;
    if (!equal(held, after)) return null;
    if (before) current.set(id, before);
    else current.delete(id);
  }
  return [...current.values()];
}

export function readScanPair<E extends Identified, B extends Identified>(storage: Pick<Storage, "getItem">) {
  const undo = storage.getItem(SCAN_UNDO_KEY);
  const sheetRaw = storage.getItem(DOWN_SHEET_STORAGE_KEY);
  const fleetRaw = storage.getItem(FLEET_STORAGE_KEY);
  if (undo !== storage.getItem(SCAN_UNDO_KEY) || sheetRaw !== storage.getItem(DOWN_SHEET_STORAGE_KEY)
    || fleetRaw !== storage.getItem(FLEET_STORAGE_KEY)) return null;
  const sheet = readDownSheetPayload<E>(sheetRaw);
  const board = readFleetPayload<B>(fleetRaw);
  if (!sheet.valid || !sheet.supported || !board.valid || !board.supported) return null;
  return { undo, sheetRaw, fleetRaw, sheet, board };
}

type Pair<E extends Identified, B extends Identified> = NonNullable<ReturnType<typeof readScanPair<E, B>>>;
const FAILED: Result = { ok: false, reason: "failed", pending: true };
const CONFLICT = { ok: false, reason: "conflict" } as const;

function putUndo(storage: StorageAccess, value: string | null) {
  if (value !== null) return writeSetting(storage, SCAN_UNDO_KEY, value);
  try { storage.removeItem(SCAN_UNDO_KEY); return { ok: true } as const; }
  catch { return { ok: false, reason: "failed" } as const; }
}

/** Co-operating scan tabs serialize recovery and save. The raw checks also
 * detect observed intervening writes by the regular fleet and sheet editors. */
export function withScanStorageLock<T>(action: () => T): Promise<T> {
  return typeof navigator !== "undefined" && navigator.locks
    ? navigator.locks.request(SCAN_UNDO_KEY, () => action())
    : Promise.resolve().then(action);
}

export function recoverManualScan(storage: StorageAccess): Result {
  const pair = readScanPair<Identified, Identified>(storage);
  if (!pair) return FAILED;
  if (!isPendingManualScan(pair.undo)) return { ok: true };
  const pending = readUndo(pair.undo) as Partial<Pending<Identified, Identified>>;
  if (!draftUndo(pending.change) || (pending.previous !== null && typeof pending.previous !== "string")) return FAILED;

  const entries = reverse(pair.sheet.entries, pending.change.entries, true);
  const buses = reverse(pair.board.buses, pending.change.fleet, true);
  if (!entries || !buses) return { ok: false, reason: "conflict", pending: true };

  // The inverse can remove five or more newly added defects. Only rows still
  // equal to the saved draft image are reverted, and no fleet bus can be lost.
  const restored = writePair(storage, pair, entries, buses, pair.undo!, pending.previous, true);
  return restored.ok ? restored : { ...restored, pending: true };
}

function writePair<E extends Identified, B extends Identified>(
  storage: StorageAccess, pair: Pair<E, B>, entries: E[], buses: B[],
  marker: string, finalUndo: string | null, allowDraftDefectLoss: boolean,
): Result {
  const sheetChanged = !equal(entries, pair.sheet.entries);
  const fleetChanged = !equal(buses, pair.board.buses);
  const expectedSheet = sheetChanged ? serializeDownSheetPayload(entries, pair.sheet.envelope) : pair.sheetRaw;
  const expectedFleet = fleetChanged ? serializeFleetPayload(buses, pair.board.envelope) : pair.fleetRaw;
  const holds = (sheet: string | null, fleet: string | null) => storage.getItem(SCAN_UNDO_KEY) === marker
    && storage.getItem(DOWN_SHEET_STORAGE_KEY) === sheet && storage.getItem(FLEET_STORAGE_KEY) === fleet;
  if (!holds(pair.sheetRaw, pair.fleetRaw)) return CONFLICT;
  if (sheetChanged) {
    const saved = writeDownSheetStorageResult(storage, entries, { deferNotification: true });
    if (!saved.ok) return { ok: false, reason: saved.reason ?? "failed" };
  }
  if (!holds(expectedSheet, pair.fleetRaw)) return CONFLICT;
  if (fleetChanged) {
    const saved = writeFleetStorageResult(storage, buses, {
      deferNotification: true, allowBulkDefectLoss: allowDraftDefectLoss,
    });
    if (!saved.ok) return { ok: false, reason: saved.reason ?? "failed" };
  }
  if (!holds(expectedSheet, expectedFleet)) return CONFLICT;
  const saved = putUndo(storage, finalUndo);
  if (!saved.ok) return { ok: false, reason: saved.reason ?? "failed" };
  if (sheetChanged) announceRecordWrite(DOWN_SHEET_STORAGE_KEY);
  if (fleetChanged) announceRecordWrite(FLEET_STORAGE_KEY);
  return { ok: true };
}

function commitDraft<E extends Identified, B extends Identified>(
  storage: StorageAccess, pair: Pair<E, B>, entries: E[], fleet: B[], mode: "apply" | "undo" | "legacy",
): Result {
  const sheetChange = diff(pair.sheet.entries, entries);
  const fleetChange = diff(pair.board.buses, fleet);
  if (!sheetChange || !fleetChange || fleetChange.some(change => !change.before || !change.after)) return CONFLICT;
  const change: DraftUndo<E, B> = { kind: MANUAL, entries: sheetChange, fleet: fleetChange };
  const marker = JSON.stringify({ kind: PENDING, previous: pair.undo, change } satisfies Pending<E, B>);
  if (isPendingManualScan(pair.undo) || storage.getItem(SCAN_UNDO_KEY) !== pair.undo
    || storage.getItem(DOWN_SHEET_STORAGE_KEY) !== pair.sheetRaw
    || storage.getItem(FLEET_STORAGE_KEY) !== pair.fleetRaw) return CONFLICT;
  const saved = writeSetting(storage, SCAN_UNDO_KEY, marker);
  if (!saved.ok) return { ok: false, reason: saved.reason ?? "failed" };
  const written = writePair(storage, pair, entries, fleet, marker, mode === "apply" ? JSON.stringify(change) : null, mode === "undo");
  if (written.ok) return written;
  if (storage.getItem(SCAN_UNDO_KEY) !== marker) return { ...written, pending: true };
  return recoverManualScan(storage).ok ? written : { ...written, pending: true };
}

export function saveManualScan<E extends Identified, B extends Identified>(
  storage: StorageAccess, pair: Pair<E, B>, entries: E[], fleet: B[],
) {
  return commitDraft(storage, pair, entries, fleet, "apply");
}

export function undoManualScan<E extends Identified, B extends Identified>(storage: StorageAccess, pair: Pair<E, B>) {
  const value = readUndo(pair.undo);
  if (!draftUndo(value)) return { ok: false, reason: "no-import" } as const;
  const draft = value as DraftUndo<E, B>;
  const entries = reverse(pair.sheet.entries, draft.entries, false);
  const fleet = reverse(pair.board.buses, draft.fleet, false);
  if (!entries || !fleet) return CONFLICT;
  const result = commitDraft(storage, pair, entries, fleet, "undo");
  return result.ok ? { ...result, entries, fleet } as const : result;
}

export function undoLegacyScan<E extends Identified, B extends Identified>(
  storage: StorageAccess, pair: Pair<E, B>, entries: E[], fleet: B[],
) {
  return commitDraft(storage, pair, entries, fleet, "legacy");
}

export function isManualScanUndo(raw: string | null) {
  const value = readUndo(raw);
  return !!value && typeof value === "object" && "kind" in value && value.kind === MANUAL;
}
