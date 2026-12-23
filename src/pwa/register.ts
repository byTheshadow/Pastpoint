export function registerServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const swUrl = `${import.meta.env.BASE_URL}sw.js`;
  const register = () => {
    void navigator.serviceWorker.register(swUrl, { updateViaCache: "none" }).then(registration => {
      const check = () => { if (navigator.onLine) void registration.update().catch(() => {}); };
      window.addEventListener("online", check);
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
    }).catch(error => console.warn("[pwa] sw register failed", error));
  };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
