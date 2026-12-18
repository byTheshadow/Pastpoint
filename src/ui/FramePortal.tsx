import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Pin overlays to the phone `.app-frame` so Pages/iframe do not clip `position:fixed`. */
export function FramePortal({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<Element | null>(null);

  useEffect(() => {
    setHost(document.querySelector(".app-frame"));
  }, []);

  if (!host) return <>{children}</>;
  return createPortal(children, host);
}
