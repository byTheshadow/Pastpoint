import { useEffect, useState, type ReactNode } from "react";
import { db, type StoreName } from "@kernel/storage";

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

export function StoreGate({
  status,
  onRetry,
  children,
}: {
  status: StoreStatus;
  onRetry: () => void;
  children: ReactNode;
}) {
  if (status === "loading") {
    return (
      <div className="store-gate" role="status">
        <p>正在打开…</p>
      </div>
    );
  }
  if (status === "error") {
    return (
      <div className="store-gate" role="alert">
        <p>这个页面打不开了。请再进一次，或重新打开网页。</p>
        <button type="button" className="store-gate-btn" onClick={onRetry}>
          再开一次
        </button>
      </div>
    );
  }
  return <>{children}</>;
}
