import { pruneDiagnostics } from "@kernel/maintenance";
import { registerMemoryListeners } from "@apps/memory/register";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { KernelContext, kernel } from "@kernel/context";
import { seedIfNeeded } from "@kernel/seed";
import { StorageBlockedError } from "@kernel/storage";
import { applyHomeSkin, readHomeSkin } from "@kernel/theme";
import { registerXifangListeners } from "@apps/xifang/register";
import { registerYuexiListeners } from "@apps/yuexi/register";
import { registerXiluListeners } from "@apps/xilu/register";
import { startKeepAliveWatcher } from "./pwa/keepalive";
import { startInstallCapture } from "./pwa/install";
import { registerServiceWorker } from "./pwa/register";
import { router } from "./router";
import "./styles.css";
import "./ui/paper.css";
import "./ui/skins.css";
import "./theme-rose.css";
import "./theme-sage.css";
import "./ui/interaction-motion.css";

registerServiceWorker();
startInstallCapture();
startKeepAliveWatcher();
registerXifangListeners(kernel.bus);
registerYuexiListeners(kernel.bus);
registerXiluListeners(kernel.bus);
registerMemoryListeners(kernel.bus);
applyHomeSkin(readHomeSkin());

function BootReady() {
  useEffect(() => {
    const frame = requestAnimationFrame(() => document.getElementById("boot-screen")?.remove());
    return () => cancelAnimationFrame(frame);
  }, []);
  return <RouterProvider router={router} />;
}

function bootMessage(message: string, retry = false) {
  const label = document.getElementById("boot-message");
  if (label) label.textContent = message;
  const button = document.getElementById("boot-retry") as HTMLButtonElement | null;
  if (button) {
    button.hidden = !retry;
    if (retry) button.onclick = () => window.location.reload();
  }
}

async function boot() {
  const slow = window.setTimeout(() => bootMessage("正在准备数据。如果停留过久，请关闭其他已打开的过点星页面后重试。", true), 10000);
  try {
    await seedIfNeeded();
    window.clearTimeout(slow);
    bootMessage("正在进入…");
    void pruneDiagnostics();
    void kernel.bus.resume().catch(() => console.warn("[bus] 事件恢复失败"));
    const resumeEvents = () => { void kernel.bus.resume().catch(() => console.warn("[bus] 事件恢复失败")); };
    window.addEventListener("online", resumeEvents);
    window.setInterval(resumeEvents, 60000);
    const root = document.getElementById("root");
    if (!root) throw new Error("missing #root");
    createRoot(root).render(
      <StrictMode>
        <KernelContext.Provider value={kernel}>
          <BootReady />
        </KernelContext.Provider>
      </StrictMode>,
    );
  } catch (error) {
    window.clearTimeout(slow);
    console.error("[boot] 启动失败", error);
    bootMessage(error instanceof StorageBlockedError ? error.message :
      "打开失败。请检查浏览器的本地存储是否可用，然后重试。", true);
  }
}

void boot();
