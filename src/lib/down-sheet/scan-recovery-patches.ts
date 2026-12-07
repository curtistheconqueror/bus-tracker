type SheetEntry = { id: string; busId: string; updatedAt?: string; workflow?: string };
export type RecoveryPatch<T> = { saved: T; before: T | null };
export const RECOVERY_UNDO_FIELD = "fallbackScanUndo";

export function readRecoveryUndo<T extends SheetEntry>(envelope: Record<string, unknown>): RecoveryPatch<T>[] {
  const value = envelope[RECOVERY_UNDO_FIELD];
  if (!Array.isArray(value) || !value.length || value.length > 98) return [];
  return value.every(item => item && typeof item.saved?.id === "string" && typeof item.saved?.busId === "string"
    && (item.before === null || item.before?.id === item.saved.id)
    && value.filter(other => other?.saved?.id === item.saved.id).length === 1) ? value as RecoveryPatch<T>[] : [];
}

/** Pending recovery additions already drive the visible membership from the
 * sheet. Avoid making that projection a second, durable source of membership. */
export function preserveRecoveryMembership<T>(
  next: T[], current: T[], sheet: SheetEntry[], envelope: Record<string, unknown>,
  sameEntry: (a: SheetEntry, b: SheetEntry) => boolean,
) {
  const pending = new Set(readRecoveryUndo(envelope).filter(({ before, saved }) => {
    if (before || saved.workflow === "Completed") return false;
    const active = sheet.filter(entry => entry.busId === saved.busId && entry.workflow !== "Completed");
    return active.length === 1 && sameEntry(active[0], saved);
  }).map(({ saved }) => saved.busId));
  if (!pending.size) return next;
  const tracked = (bus: T) => bus as { id?: string; down?: boolean };
  const prior = new Map(current.map(bus => [tracked(bus).id, tracked(bus).down]));
  let changed = false;
  const durable = next.map(bus => {
    const { id, down } = tracked(bus);
    const previous = prior.get(id);
    if (!id || !pending.has(id) || !prior.has(id) || down !== true || previous === true) return bus;
    changed = true;
    return { ...bus, down: previous };
  });
  return changed ? durable : next;
}
