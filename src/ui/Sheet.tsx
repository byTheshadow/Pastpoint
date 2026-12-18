import type { ReactNode } from "react";

export function Sheet({ open, children }: { open: boolean; children: ReactNode }) {
  if (!open) return null;
  return <div className="paper-sheet on">{children}</div>;
}
