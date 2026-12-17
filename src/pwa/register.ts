export function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  const swUrl = `${import.meta.env.BASE_URL}sw.js`;
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register(swUrl).catch((error) => {
      console.warn("[pwa] sw register failed", error);
    });
  });
}
