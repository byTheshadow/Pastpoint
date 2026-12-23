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

function openRaw(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("pastpoint", 5);
    req.onupgradeneeded = () => {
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
    req.onsuccess = () => resolve(req.result);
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

  async open() {
    if (this.db) return this.db;
    this.db = await openRaw();
    return this.db;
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
      tx.oncomplete = () => resolve();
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

  async clearStore(app: AppId | "kernel", store: StoreName) {
    this.assertWrite(app, store);
    const db = await this.open();
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).clear();
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async delete(app: AppId | "kernel", store: StoreName, id: string) {
    this.assertWrite(app, store);
    const db = await this.open();
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).delete(id);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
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
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

export const db = new SandboxDB();
