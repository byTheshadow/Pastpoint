import { useCallback, useSyncExternalStore } from "react";
import type { StoreName } from "@kernel/storage";
import { reloadStore, storeSnapshot, subscribeStore } from "@kernel/storeCache";

export { StoreGate } from "./StoreGate";
export type StoreStatus = "loading" | "ready" | "error";

export function combineStoreStatus(...statuses: StoreStatus[]): StoreStatus {
  if (statuses.some(item => item === "error")) return "error";
  if (statuses.some(item => item === "loading")) return "loading";
  return "ready";
}

export function useStoreList<T>(store: StoreName) {
  const subscribe = useCallback((listener: () => void) => subscribeStore(store, listener), [store]);
  const snapshot = useCallback(() => storeSnapshot(store), [store]);
  const state = useSyncExternalStore(subscribe, snapshot, snapshot);
  const reload = useCallback(() => reloadStore(store), [store]);
  return { rows: state.rows as T[], error: state.error, status: state.status, reload };
}
