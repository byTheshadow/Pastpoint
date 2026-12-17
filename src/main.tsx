import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { KernelContext, kernel } from "@kernel/context";
import { seedIfNeeded } from "@kernel/seed";
import { registerServiceWorker } from "./pwa/register";
import { router } from "./router";
import "./styles.css";

registerServiceWorker();

async function boot() {
  await seedIfNeeded();
  const root = document.getElementById("root");
  if (!root) throw new Error("missing #root");
  createRoot(root).render(
    <StrictMode>
      <KernelContext.Provider value={kernel}>
        <RouterProvider router={router} />
      </KernelContext.Provider>
    </StrictMode>,
  );
}

void boot();
