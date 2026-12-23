import type { AppId } from "@kernel/apps";
import type { ReactNode } from "react";

const AURA_APPS: AppId[] = ["kuolie", "yuexi", "worldbook", "memory", "prompts", "settings", "me"];

export function AppPane({
  appId,
  children,
  tone = "page",
}: {
  appId: AppId;
  children: ReactNode;
  tone?: "page" | "chat";
}) {
  const aura = AURA_APPS.includes(appId);
  return (
    <section
      className={tone === "chat" ? "paper-wrap is-chat app-pane" : "paper-wrap app-pane"}
      data-app={appId}
      data-aura={aura ? "paper" : undefined}
    >
      {children}
    </section>
  );
}
