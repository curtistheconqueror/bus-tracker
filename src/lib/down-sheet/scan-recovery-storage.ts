import { CLOUD_CONFIG_STORAGE_KEY, CLOUD_SENT_STORAGE_KEY } from "../cloud/cloud-sync.ts";
import { DOWN_SHEET_STORAGE_KEY, readDownSheetPayload, sameStoredUndoSnapshot, writeDownSheetStorageResult, type StorageWriteResult } from "../storage/storage.ts";

type SheetEntry = { id: string; busId: string };
type StoragePort = Pick<Storage, "getItem" | "setItem">;
type Patch<T> = { saved: T; before: T | null };
const UNDO = "fallbackScanUndo";

export function recoveryIsLocal(storage: Pick<Storage, "getItem">) {
  return !storage.getItem(CLOUD_CONFIG_STORAGE_KEY) && !storage.getItem(CLOUD_SENT_STORAGE_KEY);
}

export function readRecoveryUndo<T extends SheetEntry>(envelope: Record<string, unknown>): Patch<T>[] {
  const value = envelope[UNDO];
  if (!Array.isArray(value) || !value.length || value.length > 98) return [];
  return value.every(item => item && typeof item.saved?.id === "string" && typeof item.saved?.busId === "string"
    && (item.before === null || item.before?.id === item.saved.id)
    && value.filter(other => other?.saved?.id === item.saved.id).length === 1) ? value as Patch<T>[] : [];
}

export function recoveryUndoToken(envelope: Record<string, unknown>) {
  const patches = readRecoveryUndo(envelope);
  return patches.length ? JSON.stringify(patches) : "";
}

export function commitRecovery<T extends SheetEntry>(storage: StoragePort, expected: string | null, current: T[], patches: Patch<T>[]): StorageWriteResult {
  if (!recoveryIsLocal(storage) || !patches.length) return { ok: false, reason: "failed" };
  const byId = new Map(patches.map(patch => [patch.saved.id, patch]));
  const entries = [...current.map(entry => byId.get(entry.id)?.saved ?? entry),
    ...patches.filter(patch => patch.before === null).map(patch => patch.saved)];
  return writeDownSheetStorageResult(storage, entries, { expected, envelopeFields: { [UNDO]: patches } });
}

export function undoRecovery<T extends SheetEntry>(storage: StoragePort, expectedToken: string, guardAddition: (saved: T) => boolean) {
  const raw = storage.getItem(DOWN_SHEET_STORAGE_KEY), sheet = readDownSheetPayload<T>(raw);
  const patches = readRecoveryUndo<T>(sheet.envelope);
  if (!recoveryIsLocal(storage) || !sheet.valid || !sheet.supported || !patches.length || JSON.stringify(patches) !== expectedToken) return { ok: false as const };
  const byId = new Map(patches.map(patch => [patch.saved.id, patch]));
  if (patches.some(({ saved, before }) => {
    const matching = sheet.entries.filter(entry => entry.id === saved.id);
    return matching.length !== 1 || !sameStoredUndoSnapshot(JSON.stringify(matching[0]), JSON.stringify(saved)) || (!before && !guardAddition(saved));
  })) return { ok: false as const };
  const entries = sheet.entries.flatMap(entry => {
    const patch = byId.get(entry.id);
    return patch ? patch.before ? [patch.before] : [] : [entry];
  });
  const result = writeDownSheetStorageResult(storage, entries, { expected: raw, envelopeFields: { [UNDO]: undefined } });
  return result.ok ? { ok: true as const, entries } : { ok: false as const };
}
