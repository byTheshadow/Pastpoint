import { db } from "./storage";

export type Lease = { id: string; token: string };
const TTL = 60000;
export class ResourceBusyError extends Error {
  constructor() { super("此内容正在整理，请稍后重试"); this.name = "ResourceBusyError"; }
}

async function claim(id: string, token: string) {
  const database = await db.open();
  const tx = database.transaction("kernel_meta", "readwrite");
  const store = tx.objectStore("kernel_meta");
  return new Promise<boolean>((resolve, reject) => {
    let acquired = false;
    const req = store.get(id);
    req.onsuccess = () => {
      const current = req.result as { expires?: number } | undefined;
      if (!current || (current.expires ?? 0) <= Date.now()) {
        store.put({ id, token, expires: Date.now() + TTL });
        acquired = true;
      }
    };
    tx.oncomplete = () => resolve(acquired);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("获取锁失败"));
  });
}

async function update(lease: Lease, release: boolean) {
  const database = await db.open();
  const tx = database.transaction("kernel_meta", "readwrite");
  const store = tx.objectStore("kernel_meta");
  const req = store.get(lease.id);
  req.onsuccess = () => {
    if (req.result?.token !== lease.token) return;
    if (release) store.delete(lease.id);
    else store.put({ id: lease.id, token: lease.token, expires: Date.now() + TTL });
  };
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("更新锁失败"));
    tx.onerror = () => reject(tx.error);
  });
}

/** IndexedDB serializes claims across tabs. Writes must check the token atomically. */
export async function withResourceLock<T>(resource: string, work: (lease: Lease) => Promise<T>): Promise<T> {
  const lease = { id: "lease_" + resource, token: crypto.randomUUID() };
  if (!(await claim(lease.id, lease.token))) throw new ResourceBusyError();
  const timer = setInterval(() => { void update(lease, false).catch(() => {}); }, TTL / 3);
  try { return await work(lease); }
  finally {
    clearInterval(timer);
    await update(lease, true).catch(() => {});
  }
}