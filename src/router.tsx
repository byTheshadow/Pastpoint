import { lazy, Suspense, type ComponentType } from "react";
import { createHashRouter } from "react-router-dom";
import { SubAppErrorBoundary } from "@kernel/SubAppErrorBoundary";
import type { AppId } from "@kernel/apps";
import { AppShell } from "./shell/AppShell";
import HomePage from "@apps/home/HomePage";
import { StoreGate } from "@apps/_shared/StoreGate";

const KuoliePage = lazy(() => import("@apps/kuolie/KuoliePage"));
const YuexiPage = lazy(() => import("@apps/yuexi/YuexiPage"));
const XifangPage = lazy(() => import("@apps/xifang/XifangPage"));
const ChatSettingsPage = lazy(() => import("@apps/xifang/ChatSettings"));
const XiluPage = lazy(() => import("@apps/xilu/XiluPage"));
const MessagesPage = lazy(() => import("@apps/messages/MessagesPage"));
const MePage = lazy(() => import("@apps/me/MePage"));
const WorldbookPage = lazy(() => import("@apps/worldbook/WorldbookPage"));
const MemoryPage = lazy(() => import("@apps/memory/MemoryPage"));
const SettingsPage = lazy(() => import("@apps/settings/SettingsPage"));
const PromptsPage = lazy(() => import("@apps/prompts/PromptsPage"));

function sandbox(appId: AppId, Page: ComponentType) {
  return (
    <SubAppErrorBoundary appId={appId}>
      <Suspense fallback={<StoreGate status="loading" onRetry={() => {}} />}>
        <Page />
      </Suspense>
    </SubAppErrorBoundary>
  );
}

export const router = createHashRouter([
  {
    path: "/",
    element: <AppShell />,
    children: [
      {
        index: true,
        element: (
          <SubAppErrorBoundary appId="home">
            <HomePage />
          </SubAppErrorBoundary>
        ),
      },
      { path: "kuolie", element: sandbox("kuolie", KuoliePage) },
      { path: "yuexi", element: sandbox("yuexi", YuexiPage) },
      { path: "xifang", element: sandbox("xifang", XifangPage) },
      { path: "xifang/:roomId", element: sandbox("xifang", XifangPage) },
      { path: "xifang/:roomId/settings", element: sandbox("xifang", ChatSettingsPage) },
      { path: "xilu", element: sandbox("xilu", XiluPage) },
      { path: "messages", element: sandbox("messages", MessagesPage) },
      { path: "me", element: sandbox("me", MePage) },
      { path: "worldbook", element: sandbox("worldbook", WorldbookPage) },
      { path: "memory", element: sandbox("memory", MemoryPage) },
      { path: "prompts", element: sandbox("prompts", PromptsPage) },
      { path: "settings", element: sandbox("settings", SettingsPage) },
    ],
  },
]);
