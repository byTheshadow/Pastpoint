import { useEffect, useState } from "react";
import { db, type StoreName } from "@kernel/storage";

export { StoreGate } from "./StoreGate";

export type StoreStatus = "loading" | "ready" | "error";

export function combineStoreStatus(...statuses: StoreStatus[]): StoreStatus {
  if (statuses.some((item) => item === "error")) return "error";
  if (statuses.some((item) => item === "loading")) return "loading";
  return "ready";
}

export function useStoreList<T>(store: StoreName) {
  const [rows, setRows] = useState<T[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<StoreStatus>("loading");
  const [tick, setTick] = useState(0);

  useEffect(() => db.subscribe(store, () => setTick(n => n + 1)), [store]);

  useEffect(() => {
    let alive = true;
    setStatus("loading");
    setError(null);
    db.getAll<T>(store)
      .then((data) => {
        if (!alive) return;
        setRows(data);
        setStatus("ready");
      })
      .catch((err: Error) => {
        if (!alive) return;
        setError(err.message);
        setStatus("error");
      });
    return () => {
      alive = false;
    };
  }, [store, tick]);

  return { rows, error, status, reload: () => setTick((n) => n + 1) };
}
