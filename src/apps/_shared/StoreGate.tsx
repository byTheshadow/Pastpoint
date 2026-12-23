import type { ReactNode } from "react";
import { FramePortal } from "../../ui/FramePortal";
import type { StoreStatus } from "./useStore";

export function StoreGate({
  status,
  onRetry,
  children,
}: {
  status: StoreStatus;
  onRetry: () => void;
  children?: ReactNode;
}) {
  if (status === "loading") {
    return (
      <FramePortal>
        <div className="store-gate is-loading" role="status" aria-live="polite">
          <i className="store-gate-orb a" aria-hidden="true" />
          <i className="store-gate-orb b" aria-hidden="true" />
          <div className="store-gate-card">
            <span className="store-gate-pulse" aria-hidden="true" />
            <p>正在打开这一页…</p>
          </div>
        </div>
      </FramePortal>
    );
  }
  if (status === "error") {
    return (
      <FramePortal>
        <div className="store-gate is-error" role="alert">
          <div className="store-gate-card">
            <p>这个页面打不开了。请再进一次，或重新打开网页。</p>
            <button type="button" className="store-gate-btn" onClick={onRetry}>
              再开一次
            </button>
          </div>
        </div>
      </FramePortal>
    );
  }
  return <>{children}</>;
}
