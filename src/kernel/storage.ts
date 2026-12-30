import type { AppId } from "./apps";

export const STORE_OWNERS = {
  kernel_writers: "kernel",
  kernel_skins: "kernel",
  kernel_meta: "kernel",
  kuolie_posts: "kuolie",
  kuolie_applications: "kuolie",
  kuolie_trials: "kuolie",
  kuolie_friendships: "kuolie",
  yuexi_posts: "yuexi",
  yuexi_applications: "yuexi",
  xifang_rooms: "xifang",
  xifang_phones: "xifang",
  xifang_messages: "xifang",
  xifang_saves: "xifang",
  xilu_records: "xilu",
  messages_inbox: "messages",
  worldbook_entries: "worldbook",
  worldbook_books: "worldbook",
  settings_kv: "settings",
  home_circle_events: "home",
  me_profile: "me",
  memory_notes: "memory",
} as const;

export type StoreName = keyof typeof STORE_OWNERS;

const ALL_STORES = Object.keys(STORE_OWNERS) as StoreName[];

export class StorageGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageGuardError";
  }
}

export class StorageBlockedError extends Error {
  constructor() {
    super("数据库升级被其他页面阻止。请关闭其他过点星页面后刷新重试。");
    this.name = "StorageBlockedError";
  }
}

function openRaw(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("pastpoint", 6);
    let blocked = false;
    req.onblocked = () => { blocked = true; reject(new StorageBlockedError()); };
    req.onupgradeneeded = () => {
      if (blocked) { req.transaction?.abort(); return; }
      const db = req.result;
      for (const name of ALL_STORES) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: "id" });
        }
      }
      const tx = req.transaction!;
      const messages = tx.objectStore("xifang_messages");
      if (!messages.indexNames.contains("room_time")) messages.createIndex("room_time", ["roomId", "createdAt", "id"]);
      const notes = tx.objectStore("memory_notes");
      if (!notes.indexNames.contains("skin_room")) notes.createIndex("skin_room", ["skinId", "roomId"]);
      if (!notes.indexNames.contains("writer_scope")) notes.createIndex("writer_scope", ["ownerWriterId", "scope"]);
      if (!notes.indexNames.contains("skin")) notes.createIndex("skin", "skinId");
    };
    req.onsuccess = () => {
      if (blocked) { req.result.close(); return; }
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  });
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export class SandboxDB {
  private db: IDBDatabase | null = null;
  private opening: Promise<IDBDatabase> | null = null;
  private listeners = new Map<StoreName, Set<() => void>>();
  private channel: BroadcastChannel | null = null;

  private connectChanges() {
    if (this.channel || typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
    this.channel = new BroadcastChannel("pastpoint-store-changes");
    this.channel.onmessage = event => {
      if (Array.isArray(event.data)) this.notify(event.data as StoreName[], false);
    };
  }

  subscribe(store: StoreName, listener: () => void) {
    this.connectChanges();
    const set = this.listeners.get(store) ?? new Set<() => void>();
    set.add(listener);
    this.listeners.set(store, set);
    return () => { set.delete(listener); };
  }

  private notify(stores: StoreName[], broadcast = true) {
    for (const store of new Set(stores)) {
      for (const listener of this.listeners.get(store) ?? []) {
        try { listener(); }
        catch (error) { console.warn(`[storage] listener failed for ${store}`, error); }
      }
    }
    if (broadcast) {
      try {
        this.connectChanges();
        this.channel?.postMessage(stores);
      } catch (error) {
        console.warn("[storage] change broadcast failed", error);
      }
    }
  }

  async open() {
    if (this.db) { try { this.db.transaction("kernel_meta", "readonly"); return this.db; } catch { this.db = null; } }
    if (!this.opening) this.opening = openRaw().then(database => {
      this.db = database;
      const previous = database.onversionchange;
      database.onversionchange = event => { previous?.call(database, event); this.db = null; };
      return database;
    }).finally(() => { this.opening = null; });
    return this.opening;
  }

  private assertWrite(app: AppId | "kernel", store: StoreName) {
    const owner = STORE_OWNERS[store];
    if (app !== owner && app !== "kernel") {
      throw new StorageGuardError(
        `App "${app}" cannot write store "${store}" owned by "${owner}"`,
      );
    }
  }

  async put<T extends { id: string }>(
    app: AppId | "kernel",
    store: StoreName,
    value: T,
  ) {
    this.assertWrite(app, store);
    const db = await this.open();
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(value);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => { this.notify([store]); resolve(); };
      tx.onerror = () => reject(tx.error);
    });
  }

  async get<T>(store: StoreName, id: string): Promise<T | undefined> {
    const db = await this.open();
    const tx = db.transaction(store, "readonly");
    const value = await reqToPromise(tx.objectStore(store).get(id));
    return value as T | undefined;
  }

  async getAll<T>(store: StoreName): Promise<T[]> {
    const db = await this.open();
    const tx = db.transaction(store, "readonly");
    const value = await reqToPromise(tx.objectStore(store).getAll());
    return value as T[];
  }

  async prefixList<T>(store: StoreName, prefix: string): Promise<T[]> {
    const database = await this.open();
    const tx = database.transaction(store, "readonly");
    return reqToPromise(tx.objectStore(store).getAll(IDBKeyRange.bound(prefix, prefix + "\uffff"))) as Promise<T[]>;
  }

  async indexPage<T>(store: StoreName, index: string, range: IDBKeyRange, limit: number, direction: IDBCursorDirection = "prev"): Promise<T[]> {
    const db = await this.open();
    const tx = db.transaction(store, "readonly");
    const request = tx.objectStore(store).index(index).openCursor(range, direction);
    return new Promise((resolve, reject) => {
      const rows: T[] = [];
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor || rows.length >= limit) { resolve(rows); return; }
        rows.push(cursor.value as T);
        if (rows.length >= limit) resolve(rows);
        else cursor.continue();
      };
      tx.onabort = () => reject(tx.error ?? new Error("读取已中止"));
    });
  }
  async indexReduce<T, A>(
    store: StoreName, index: string, range: IDBKeyRange,
    initial: A, reduce: (acc: A, value: T) => A,
  ): Promise<A> {
    const db = await this.open();
    const tx = db.transaction(store, "readonly");
    const request = tx.objectStore(store).index(index).openCursor(range);
    return new Promise((resolve, reject) => {
      let result = initial;
      request.onerror = () => reject(request.error);
      tx.onabort = () => reject(tx.error ?? new Error("读取已中止"));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) { resolve(result); return; }
        try { result = reduce(result, cursor.value as T); cursor.continue(); }
        catch (error) { reject(error); }
      };
    });
  }

  /** Commit related writes together, optionally checking a lease in the same transaction. */
  async atomic(app: AppId | "kernel", operations: Array<
    { store: StoreName; put: { id: string } & Record<string, unknown> } | { store: StoreName; delete: string } | { store: StoreName; clear: true }
  >, lease?: { id: string; token: string }, expected?: { store: StoreName; id: string; value: unknown },
    checks?: { extraLease?: { id: string; token: string }; messagePage?: { roomId: string; messages: unknown[] };
      messageSnapshot?: { roomId: string; messages: unknown[] }; phoneSnapshot?: { id: string; value: unknown }; phoneSnapshots?: Array<{ id: string; value: unknown }>;
      requireIdle?: boolean; memoryVersion?: number; bumpMemoryVersion?: boolean }) {
    for (const op of operations) this.assertWrite(app, op.store);
    const stores = [...new Set<StoreName>([...operations.map(op => op.store), ...(lease || checks?.extraLease || checks?.requireIdle || checks?.memoryVersion !== undefined || checks?.bumpMemoryVersion ? ["kernel_meta" as const] : []), ...(expected ? [expected.store] : []), ...(checks?.messagePage || checks?.messageSnapshot ? ["xifang_messages" as const] : []), ...(checks?.phoneSnapshot || checks?.phoneSnapshots?.length ? ["xifang_phones" as const] : [])])];
    if (!stores.length) return;
    const db = await this.open();
    const tx = db.transaction(stores, "readwrite");
    return new Promise<void>((resolve, reject) => {
      let failure: Error | undefined;
      let nextMemoryVersion: number | undefined;
      const apply = () => {
        try {
          for (const op of operations) {
            const store = tx.objectStore(op.store);
            if ("put" in op) store.put(op.put);
            else if ("delete" in op) store.delete(op.delete);
            else store.clear();
          }
          if (nextMemoryVersion !== undefined)
            tx.objectStore("kernel_meta").put({ id: "memory_data_version", value: nextMemoryVersion });
        } catch (error) {
          failure = error instanceof Error ? error : new Error(String(error));
          tx.abort();
        }
      };
      const checkMemory = () => {
        if (checks?.memoryVersion === undefined && !checks?.bumpMemoryVersion) { apply(); return; }
        const store = tx.objectStore("kernel_meta");
        const req = store.get("memory_data_version");
        req.onsuccess = () => {
          const value = (req.result as { value?: number } | undefined)?.value ?? 0;
          if (checks?.memoryVersion !== undefined && value !== checks.memoryVersion) {
            failure = new Error("记忆已在其他页面变化，请重新整理。"); tx.abort(); return;
          }
          // Write after clears so replace-restore cannot reset the local version.
          if (checks?.bumpMemoryVersion) nextMemoryVersion = value + 1;
          apply();
        };
      };
      tx.oncomplete = () => { this.notify(operations.map(op => op.store)); resolve(); };
      tx.onerror = () => reject(failure ?? tx.error ?? new Error("事务失败"));
      tx.onabort = () => reject(failure ?? tx.error ?? new Error("事务已中止"));
      const checkPage = () => {
        const page = checks?.messageSnapshot ?? checks?.messagePage;
        if (!page) { checkMemory(); return; }
        const range = IDBKeyRange.bound([page.roomId, ""], [page.roomId, "\uffff"]);
        const req = tx.objectStore("xifang_messages").index("room_time").openCursor(range, "prev");
        const rows: unknown[] = [];
        const finish = () => {
          if (JSON.stringify(rows.reverse()) !== JSON.stringify(page.messages)) {
            failure = new Error("对话已变化，请重新请求回复。"); tx.abort();
          } else checkMemory();
        };
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor || (!checks?.messageSnapshot && rows.length >= 60)) { finish(); return; }
          rows.push(cursor.value);
          cursor.continue();
        };
      };
      const checkPhone = () => {
        const snapshots = checks?.phoneSnapshots ?? (checks?.phoneSnapshot ? [checks.phoneSnapshot] : []);
        const check = (index: number) => {
          if (index === snapshots.length) { checkPage(); return; }
          const snapshot = snapshots[index];
          const req = tx.objectStore("xifang_phones").get(snapshot.id);
          req.onsuccess = () => {
            if (JSON.stringify(req.result) !== JSON.stringify(snapshot.value)) {
              failure = new Error("手机权限已变化，请重新请求。"); tx.abort();
            } else check(index + 1);
          };
        };
        check(0);
      };
      const checkExpected = () => {
        if (!expected) { checkPhone(); return; }
        const req = tx.objectStore(expected.store).get(expected.id);
        req.onsuccess = () => {
          if (JSON.stringify(req.result) !== JSON.stringify(expected.value)) {
            failure = new Error("内容已在其他页面变化，请刷新后重试");
            tx.abort();
          } else checkPhone();
        };
      };
      const leases = [lease, checks?.extraLease].filter((item): item is { id: string; token: string } => Boolean(item));
      const checkLease = (index: number) => {
        if (index === leases.length) { checkExpected(); return; }
        const current = leases[index];
        const req = tx.objectStore("kernel_meta").get(current.id);
        req.onsuccess = () => {
          if (req.result?.token !== current.token) {
            failure = new Error("整理锁已失效，请重试");
            tx.abort();
          } else checkLease(index + 1);
        };
      };
      if (checks?.requireIdle) {
        const req = tx.objectStore("kernel_meta").getAll(IDBKeyRange.bound("lease_", "lease_\uffff"));
        req.onsuccess = () => {
          if ((req.result as { expires?: number }[]).some(row => (row.expires ?? 0) > Date.now())) {
            failure = new Error("有任务正在运行，请稍后恢复备份。"); tx.abort();
          } else checkLease(0);
        };
      } else checkLease(0);
    });
  }

  async clearStore(app: AppId | "kernel", store: StoreName) {
    this.assertWrite(app, store);
    const db = await this.open();
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).clear();
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => { this.notify([store]); resolve(); };
      tx.onerror = () => reject(tx.error);
    });
  }

  async delete(app: AppId | "kernel", store: StoreName, id: string) {
    this.assertWrite(app, store);
    const db = await this.open();
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).delete(id);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => { this.notify([store]); resolve(); };
      tx.onerror = () => reject(tx.error);
    });
  }

  async clearOwned(app: AppId) {
    const names = ALL_STORES.filter((name) => STORE_OWNERS[name] === app);
    if (names.length === 0) return;
    const db = await this.open();
    const tx = db.transaction(names, "readwrite");
    for (const name of names) tx.objectStore(name).clear();
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => { this.notify(names); resolve(); };
      tx.onerror = () => reject(tx.error);
    });
  }
}

export const db = new SandboxDB();
