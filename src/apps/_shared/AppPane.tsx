import type { AppId } from "@kernel/apps";
import type { ReactNode } from "react";

export function AppPane({
  appId,
  children,
  tone = "page",
}: {
  appId: AppId;
  children: ReactNode;
  tone?: "page" | "chat";
}) {
  return (
    <section
      className={tone === "chat" ? "paper-wrap is-chat app-pane" : "paper-wrap app-pane"}
      data-app={appId}
    >
      {children}
    </section>
  );
}
