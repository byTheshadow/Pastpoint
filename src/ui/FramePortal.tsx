import { useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Pin overlays to the phone `.app-frame` so Pages/iframe do not clip `position:fixed`. */
export function FramePortal({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<Element | null | undefined>(undefined);
  useLayoutEffect(() => {
    setHost(document.querySelector(".app-frame"));
  }, []);
  // The frame can be created in the same render as this portal. Wait for commit
  // so the first visible loading state uses the frame-level positioning rules.
  if (host === undefined) return null;
  if (host === null) return <>{children}</>;
  return createPortal(children, host);
}
