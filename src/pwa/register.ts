export function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.warn("[pwa] sw register failed", error);
    });
  });
}
