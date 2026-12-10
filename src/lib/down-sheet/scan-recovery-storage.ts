import { CLOUD_CONFIG_STORAGE_KEY, CLOUD_SENT_STORAGE_KEY } from "../cloud/cloud-sync.ts";
import { DOWN_SHEET_STORAGE_KEY, FLEET_STORAGE_KEY, readDownSheetPayload, readFleetPayload, sameStoredUndoSnapshot, writeDownSheetStorageResult, writeFleetStorageResult, type StorageWriteResult } from "../storage/storage.ts";
import { preserveRecoveryMembership, readRecoveryUndo, RECOVERY_UNDO_FIELD, type RecoveryPatch } from "./scan-recovery-patches.ts";

export { readRecoveryUndo } from "./scan-recovery-patches.ts";

type SheetEntry = { id: string; busId: string; workflow?: string };
type StoragePort = Pick<Storage, "getItem" | "setItem">;

export function recoveryIsLocal(storage: Pick<Storage, "getItem">) {
  return !storage.getItem(CLOUD_CONFIG_STORAGE_KEY) && !storage.getItem(CLOUD_SENT_STORAGE_KEY);
}

export function recoveryUndoToken(envelope: Record<string, unknown>) {
  const patches = readRecoveryUndo(envelope);
  return patches.length ? JSON.stringify(patches) : "";
}

/** Keep a read-time membership projection out of the fleet payload while its
 * exact source row can still be undone. Imports and restores write raw fleet data. */
export function fleetWithoutRecoveryProjection<T extends {id:string;down?:boolean}>(storage: StoragePort, buses:T[]) {
  const sheet = readDownSheetPayload<SheetEntry>(storage.getItem(DOWN_SHEET_STORAGE_KEY));
  if (!recoveryIsLocal(storage) || !sheet.valid || !sheet.supported || !sheet.envelope[RECOVERY_UNDO_FIELD]) {
    return buses;
  }
  const current = readFleetPayload<T>(storage.getItem(FLEET_STORAGE_KEY));
  return preserveRecoveryMembership(buses,current.buses,sheet.entries,sheet.envelope,
    (a,b) => sameStoredUndoSnapshot(JSON.stringify(a),JSON.stringify(b)));
}

export function writeProjectedFleet<T extends {id:string;down?:boolean}>(storage: StoragePort, buses:T[]) {
  const durable = fleetWithoutRecoveryProjection(storage,buses);
  const current = readFleetPayload<T>(storage.getItem(FLEET_STORAGE_KEY));
  if (durable !== buses && current.supported && sameStoredUndoSnapshot(JSON.stringify(current.buses),JSON.stringify(durable))) {
    return {ok:true} as const;
  }
  return writeFleetStorageResult(storage,durable);
}

export function commitRecovery<T extends SheetEntry>(storage: StoragePort, expected: string | null, current: T[], patches: RecoveryPatch<T>[]): ({ok:false; reason?:StorageWriteResult["reason"]} | {ok:true; entries:T[]; undoToken:string}) {
  if (!recoveryIsLocal(storage) || !patches.length) return { ok: false, reason: "failed" };
  const byId = new Map(patches.map(patch => [patch.saved.id, patch]));
  const entries = [...current.map(entry => byId.get(entry.id)?.saved ?? entry),
    ...patches.filter(patch => patch.before === null).map(patch => patch.saved)];
  const result = writeDownSheetStorageResult(storage, entries, { expected, envelopeFields: { [RECOVERY_UNDO_FIELD]: patches } });
  return result.ok ? { ok: true, entries, undoToken: JSON.stringify(patches) } : {ok:false,reason:result.reason};
}

export function undoRecovery<T extends SheetEntry>(storage: StoragePort, expectedToken: string, guardAddition: (saved: T) => boolean) {
  const raw = storage.getItem(DOWN_SHEET_STORAGE_KEY), sheet = readDownSheetPayload<T>(raw);
  const patches = readRecoveryUndo<T>(sheet.envelope);
  if (!recoveryIsLocal(storage) || !sheet.valid || !sheet.supported || !patches.length || JSON.stringify(patches) !== expectedToken) return { ok: false as const };
  const byId = new Map(patches.map(patch => [patch.saved.id, patch]));
  if (patches.some(({ saved, before }) => {
    const matching = sheet.entries.filter(entry => entry.id === saved.id);
    if (matching.length !== 1 || !sameStoredUndoSnapshot(JSON.stringify(matching[0]), JSON.stringify(saved))) return true;
    return !before && (!guardAddition(saved) || sheet.entries.some(entry =>
      entry.id !== saved.id && entry.busId === saved.busId && entry.workflow !== "Completed"));
  })) return { ok: false as const };
  const entries = sheet.entries.flatMap(entry => {
    const patch = byId.get(entry.id);
    return patch ? patch.before ? [patch.before] : [] : [entry];
  });
  const result = writeDownSheetStorageResult(storage, entries, { expected: raw, envelopeFields: { [RECOVERY_UNDO_FIELD]: undefined } });
  return result.ok ? { ok: true as const, entries } : { ok: false as const };
}
