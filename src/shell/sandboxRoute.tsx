import type { ComponentType } from "react";
import { SubAppErrorBoundary } from "@kernel/SubAppErrorBoundary";
import type { AppId } from "@kernel/apps";

export function wrapApp(appId: AppId, Page: ComponentType) {
  return function SandboxedPage() {
    return (
      <SubAppErrorBoundary appId={appId}>
        <Page />
      </SubAppErrorBoundary>
    );
  };
}
