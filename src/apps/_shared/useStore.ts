import { useEffect, useState } from "react";
import { db, type StoreName } from "@kernel/storage";

export function useStoreList<T>(store: StoreName) {
  const [rows, setRows] = useState<T[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    db.getAll<T>(store)
      .then((data) => {
        if (alive) setRows(data);
      })
      .catch((err: Error) => {
        if (alive) setError(err.message);
      });
    return () => {
      alive = false;
    };
  }, [store, tick]);

  return { rows, error, reload: () => setTick((n) => n + 1) };
}
