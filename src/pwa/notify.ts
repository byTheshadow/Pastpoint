import { savePushSubscription } from "@apps/settings/config";

/**
 * Placeholder VAPID public key (uncompressed P-256).
 * Stored so PushManager.subscribe can run in-browser.
 * The matching private key is NOT on a server — remote FCM/APNs delivery
 * will not work until a real backend owns the keypair.
 */
const PLACEHOLDER_VAPID_PUBLIC =
  "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnpttbiucR_1xMY1lcsAOq7PZZXTCWGkw";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob(base64.replace(/-/g, "+").replace(/_/g, "/").concat(padding));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

export function notificationSupport() {
  return {
    notification: "Notification" in window,
    pushManager: "PushManager" in window,
    serviceWorker: "serviceWorker" in navigator,
  };
}

export function permissionState(): NotificationPermission | "unsupported" {
  if (!("Notification" in window)) return "unsupported";
  return Notification.permission;
}

export async function enableSystemNotifications() {
  if (!("Notification" in window)) {
    throw new Error("这台浏览器没有 Notification API。");
  }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") {
    throw new Error(perm === "denied" ? "系统通知被拒绝了。" : "没有授予通知权限。");
  }

  let subscriptionJson = "";
  if ("serviceWorker" in navigator && "PushManager" in window) {
    const reg = await navigator.serviceWorker.ready;
    try {
      const existing = await reg.pushManager.getSubscription();
      const sub =
        existing ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(PLACEHOLDER_VAPID_PUBLIC),
        }));
      subscriptionJson = JSON.stringify(sub.toJSON());
      await savePushSubscription(subscriptionJson);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        permission: perm,
        subscriptionJson: "",
        warning: `权限已开，但 Push 订阅没做成（${message}）。本机试验通知仍可试；远程推送需要服务端。`,
      };
    }
  }
  return { permission: perm, subscriptionJson };
}

export async function sendTestNotification() {
  if (!("Notification" in window)) {
    throw new Error("这台浏览器没有 Notification API。");
  }
  if (Notification.permission !== "granted") {
    throw new Error("先点「开启系统通知」。iOS 须已加到主屏幕且系统 ≥ 16.4。");
  }
  const title = "过点星";
  const body = "这是本机试验通知。没有推送服务器，不会从云端再发一条。";
  if ("serviceWorker" in navigator) {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(title, {
      body,
      icon: `${import.meta.env.BASE_URL}icons/pwa.png`,
      tag: "pastpoint-test",
    });
    return;
  }
  new Notification(title, { body });
}
