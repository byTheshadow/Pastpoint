import type { ReactNode } from "react";
import { FramePortal } from "./FramePortal";

export function Sheet({
  open,
  children,
  variant = "page",
}: {
  open: boolean;
  children: ReactNode;
  variant?: "page" | "trial";
}) {
  if (!open) return null;
  return (
    <FramePortal>
      <div className={variant === "trial" ? "paper-sheet is-trial on" : "paper-sheet on"}>
        {children}
      </div>
    </FramePortal>
  );
}
