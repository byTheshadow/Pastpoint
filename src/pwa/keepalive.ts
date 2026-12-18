import { loadKeepAlive } from "@apps/settings/config";

const PING_MS = 25000;
let timer: number | null = null;
let started = false;

function ping() {
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "keepalive" });
  } catch {
    /* ignore */
  }
}

function stopTimer() {
  if (timer != null) {
    window.clearInterval(timer);
    timer = null;
  }
}

export async function applyKeepAlive() {
  const on = await loadKeepAlive();
  stopTimer();
  if (!on) return;
  ping();
  timer = window.setInterval(ping, PING_MS);
}

export function startKeepAliveWatcher() {
  if (started) return;
  started = true;
  void applyKeepAlive();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void applyKeepAlive();
  });
}
