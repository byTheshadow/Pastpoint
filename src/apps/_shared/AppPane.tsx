import type { AppId } from "@kernel/apps";
import { APP_LABELS } from "@kernel/apps";
import { STORE_OWNERS } from "@kernel/storage";
import type { ReactNode } from "react";

export function AppPane({
  appId,
  children,
}: {
  appId: AppId;
  children: ReactNode;
}) {
  const stores = Object.entries(STORE_OWNERS)
    .filter(([, owner]) => owner === appId)
    .map(([name]) => name);

  return (
    <section className="app-pane">
      <header className="app-pane-head">
        <h1>{APP_LABELS[appId]}</h1>
        <p className="app-pane-own">
          本仓：{stores.length ? stores.join(" · ") : "只读 kernel 身份"}
        </p>
      </header>
      {children}
    </section>
  );
}
