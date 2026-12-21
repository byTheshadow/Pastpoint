import type { ReactNode } from "react";
import type { StoreStatus } from "./useStore";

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
