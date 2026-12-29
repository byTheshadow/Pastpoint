import { db, type StoreName } from "./storage";

export type StoreSnapshot = { rows: unknown[]; status: "loading" | "ready" | "error"; error: string | null };
type Entry = {
  snapshot: StoreSnapshot;
  listeners: Set<() => void>;
  pending: boolean;
  revision: number;
};

const entries = new Map<StoreName, Entry>();

function entryFor(store: StoreName): Entry {
  let entry = entries.get(store);
  if (!entry) {
    entry = { snapshot: { rows: [], status: "loading", error: null }, listeners: new Set(), pending: false, revision: 0 };
    entries.set(store, entry);
    const current = entry;
    // Keep cached entries coherent even while their page is unmounted.
    db.subscribe(store, () => {
      current.revision++;
      if (current.listeners.size) void refresh(store);
      else current.snapshot = { ...current.snapshot, status: "loading", rows: [], error: null };
    });
  }
  return entry;
}

function emit(entry: Entry) {
  for (const listener of entry.listeners) listener();
}

export function storeSnapshot(store: StoreName): StoreSnapshot {
  return entryFor(store).snapshot;
}

export function subscribeStore(store: StoreName, listener: () => void) {
  const entry = entryFor(store);
  entry.listeners.add(listener);
  if (entry.snapshot.status === "loading") void refresh(store);
  return () => { entry.listeners.delete(listener); };
}

export async function refresh(store: StoreName) {
  const entry = entryFor(store);
  if (entry.pending) return;
  entry.pending = true;
  const revision = entry.revision;
  try {
    const rows = await db.getAll(store);
    if (revision === entry.revision) {
      entry.snapshot = { rows, status: "ready", error: null };
      emit(entry);
    }
  } catch (error) {
    if (revision === entry.revision) {
      const message = error instanceof Error ? error.message : String(error);
      entry.snapshot = { ...entry.snapshot, status: entry.snapshot.status === "ready" ? "ready" : "error", error: message };
      emit(entry);
    }
  } finally {
    entry.pending = false;
    if (revision !== entry.revision && entry.listeners.size) void refresh(store);
  }
}

export function reloadStore(store: StoreName) {
  const entry = entryFor(store);
  entry.revision++;
  void refresh(store);
}
