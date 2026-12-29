import { STORE_OWNERS, db, type StoreName } from "./storage";

const STORES = Object.keys(STORE_OWNERS) as StoreName[];

export type PastpointDump = {
  app: "pastpoint";
  version: 1;
  exportedAt: string;
  includesSecrets?: boolean;
  stores: Partial<Record<StoreName, unknown[]>>;
};

/** Settings containing credentials or push authentication are excluded by default. */
const SECRET_SETTINGS = new Set(["api_key", "fb_api_key", "gh_gist_token", "push_subscription"]);
export function isSecretSetting(id: string) { return SECRET_SETTINGS.has(id); }

export async function exportPastpoint(options: { includeSecrets?: boolean } = {}): Promise<PastpointDump> {
  const stores: PastpointDump["stores"] = {};
  const database = await db.open();
  const tx = database.transaction(STORES, "readonly");
  await Promise.all(STORES.map(name => new Promise<void>((resolve, reject) => {
    const req = tx.objectStore(name).getAll();
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      stores[name] = name === "kernel_meta"
        ? req.result.filter(row => !String(row.id).startsWith("lease_") && row.id !== "memory_data_version")
        : name === "settings_kv" && !options.includeSecrets
          ? req.result.filter(row => !isSecretSetting(String(row.id))) : req.result;
      resolve();
    };
  })));
  return { app: "pastpoint", version: 1, exportedAt: new Date().toISOString(), includesSecrets: Boolean(options.includeSecrets), stores };
}

export function parseDump(raw: unknown): PastpointDump {
  if (!raw || typeof raw !== "object") throw new Error("不是过点星备份文件。");
  const rec = raw as Record<string, unknown>;
  if (rec.app !== "pastpoint" || rec.version !== 1) throw new Error("备份格式或版本不支持。");
  if (typeof rec.exportedAt !== "string" || !Number.isFinite(Date.parse(rec.exportedAt)))
    throw new Error("备份导出时间无效。");
  if (!rec.stores || typeof rec.stores !== "object" || Array.isArray(rec.stores))
    throw new Error("备份里没有数据仓。");
  const stores = rec.stores as Record<string, unknown>;
  for (const name of STORES) {
    if (!(name in stores)) continue;
    const rows = stores[name];
    if (!Array.isArray(rows) || rows.some(row => !row || typeof row !== "object" ||
      typeof row.id !== "string" || !row.id || (name === "kernel_meta" && row.id.startsWith("lease_"))))
      throw new Error("备份数据格式错误：" + name);
  }
  for (const name of STORES) {
    const rows = stores[name] as Array<Record<string, unknown>> | undefined;
    if (!rows) continue;
    if (new Set(rows.map(row => row.id)).size !== rows.length) throw new Error("备份包含重复编号：" + name);
    const required: Partial<Record<StoreName, string[]>> = {
      kernel_writers: ["kind", "cn", "bio", "createdAt"],
      kernel_skins: ["writerId", "name"],
      worldbook_books: ["title", "scope"],
      worldbook_entries: ["bookId", "title", "content", "trigger"],
      xifang_rooms: ["kind", "status", "stage", "leftSkinId", "rightSkinId", "createdAt"],
      xifang_messages: ["roomId", "writerId", "body", "createdAt", "layer"],
      xifang_saves: ["roomId", "createdAt"],
      xilu_records: ["roomId", "createdAt"],
      memory_notes: ["skinId", "content", "createdAt"],
      kuolie_trials: ["status", "writerA", "writerB", "startedAt", "endsAt"],
    };
    if (rows.some(row => (required[name] ?? []).some(key => typeof row[key] !== "string")))
      throw new Error("备份缺少必要字段：" + name);
    for (const row of rows) {
      if (name === "xifang_phones") {
        const pages = row.pages as Array<Record<string, unknown>>;
        if (typeof row.roomId !== "string" || typeof row.ownerSkinId !== "string" ||
          !Array.isArray(pages) || pages.some(p => !p || typeof p.id !== "string" ||
            !["messages", "notes", "photos"].includes(p.app as string) ||
            typeof p.title !== "string" || typeof p.text !== "string" || typeof p.private !== "boolean") ||
          !Array.isArray(row.grants) || !Array.isArray(row.discoveries) ||
          (row.deviceViewers !== undefined && (!Array.isArray(row.deviceViewers) || row.deviceViewers.some(id => typeof id !== "string"))))
          throw new Error("备份手机数据无效：" + row.id);
      }
      for (const key of ["createdAt", "startedAt", "endsAt", "formedAt", "occurredAt"] as const) {
        if (key in row && (typeof row[key] !== "string" || !Number.isFinite(Date.parse(row[key] as string))))
          throw new Error(`备份时间无效：${name}/${row.id}/${key}`);
      }
      if (name === "kernel_writers" &&
        (!["human", "simulated"].includes(row.kind as string) ||
          typeof row.style !== "string" || !Array.isArray(row.boundaries) ||
          row.boundaries.some(item => typeof item !== "string")))
        throw new Error("备份写作者类型无效：" + row.id);
      if (name === "worldbook_books" && !["global", "kuolie", "yuexi"].includes(row.scope as string))
        throw new Error("备份世界书范围无效：" + row.id);
      if (name === "worldbook_entries" &&
        (!row.scope || typeof row.scope !== "object" ||
          !["global", "kuolie", "yuexi", "skin", "room"].includes((row.scope as { kind?: string }).kind ?? "") ||
          !["always", "keyword"].includes(row.trigger as string) ||
          !Array.isArray(row.keywords) || row.keywords.some(word => typeof word !== "string") ||
          (row.scope as { kind?: string; skinId?: unknown }).kind === "skin" &&
            typeof (row.scope as { skinId?: unknown }).skinId !== "string" ||
          (row.scope as { kind?: string; roomId?: unknown }).kind === "room" &&
            typeof (row.scope as { roomId?: unknown }).roomId !== "string" ||
          row.pipes !== undefined && (!Array.isArray(row.pipes) ||
            row.pipes.some(pipe => !["play", "trial", "kuolie-feed", "yuexi-feed"].includes(pipe)))))
        throw new Error("备份世界书词条无效：" + row.id);
      if (name === "xifang_rooms" &&
        (row.kind !== "play" || !["try", "formal"].includes(row.stage as string) ||
          !["open", "archived"].includes(row.status as string)))
        throw new Error("备份对戏窗口状态无效：" + row.id);
      if (name === "xifang_rooms" && row.skinSnapshots !== undefined) {
        const snapshots = row.skinSnapshots as Record<string, unknown>;
        if (!snapshots || typeof snapshots !== "object" || Array.isArray(snapshots) ||
          ["left", "right"].some(side => {
            const skin = snapshots[side] as Record<string, unknown> | undefined;
            return !skin || typeof skin !== "object" || skin.id !== row[side + "SkinId"] ||
              typeof skin.writerId !== "string" || !skin.writerId;
          })) throw new Error("备份窗口皮设快照无效：" + row.id);
      }
      if (name === "xifang_messages" &&
        (!["in-character", "out-of-character"].includes(row.layer as string) ||
          !(row.skinId === null || typeof row.skinId === "string")))
        throw new Error("备份对戏消息无效：" + row.id);
    }
  }
  return rec as PastpointDump;
}

async function validateImportReferences(dump: PastpointDump, mode: "replace" | "merge") {
  const ids = new Map<StoreName, Set<string>>();
  for (const name of STORES) {
    const rows = dump.stores[name] as Array<{ id: string }> | undefined;
    ids.set(name, new Set((rows ?? []).map(row => row.id)));
  }
  const checked = new Map<string, Promise<boolean>>();
  async function exists(store: StoreName, id: string) {
    if (ids.get(store)?.has(id)) return true;
    if (mode === "replace") return false;
    const key = store + "/" + id;
    if (!checked.has(key)) checked.set(key, db.get(store, id).then(Boolean));
    return checked.get(key)!;
  }
  async function requireRef(store: StoreName, id: string, source: string) {
    if (!await exists(store, id)) throw new Error(`备份引用缺失：${source} → ${store}/${id}`);
  }
  for (const skin of (dump.stores.kernel_skins ?? []) as Array<{ id: string; writerId: string }>)
    await requireRef("kernel_writers", skin.writerId, "kernel_skins/" + skin.id);
  for (const entry of (dump.stores.worldbook_entries ?? []) as Array<{ id: string; bookId: string }>)
    await requireRef("worldbook_books", entry.bookId, "worldbook_entries/" + entry.id);
  for (const room of (dump.stores.xifang_rooms ?? []) as Array<{ id: string; leftSkinId: string; rightSkinId: string;
    skinSnapshots?: { left?: { id: string; writerId: string }; right?: { id: string; writerId: string } } }>) {
    for (const [side, skinId] of [["left", room.leftSkinId], ["right", room.rightSkinId]] as const) {
      const snapshot = room.skinSnapshots?.[side];
      if (snapshot?.id === skinId && typeof snapshot.writerId === "string" && snapshot.writerId) continue;
      else await requireRef("kernel_skins", skinId, "xifang_rooms/" + room.id);
    }
  }
  for (const phone of (dump.stores.xifang_phones ?? []) as Array<{ id: string; roomId: string; ownerSkinId: string }>)
    await requireRef("xifang_rooms", phone.roomId, "xifang_phones/" + phone.id);
  for (const store of ["xifang_messages"] as const) {
    for (const row of (dump.stores[store] ?? []) as Array<{ id: string; roomId: string }>)
      await requireRef("xifang_rooms", row.roomId, store + "/" + row.id);
  }
}

export async function importPastpoint(input: PastpointDump, mode: "replace" | "merge") {
  const dump = parseDump(input);
  if (mode === "replace" && STORES.some(name => name !== "xifang_phones" && !Array.isArray(dump.stores[name])))
    throw new Error("备份缺少数据仓，请使用合并恢复或完整备份。");
  await validateImportReferences(dump, mode);
  const ops: Parameters<typeof db.atomic>[1] = [];
  for (const name of STORES) {
    const rows = dump.stores[name];
    if (!Array.isArray(rows)) { if (mode === "replace" && name === "xifang_phones") ops.push({ store: name, clear: true }); continue; }
    if (mode === "replace") ops.push({ store: name, clear: true });
    for (const row of rows) {
      const item = row as { id: string } & Record<string, unknown>;
      if (name === "kernel_meta" && item.id === "memory_data_version") continue;
      ops.push({ store: name, put: item });
    }
  }
  // A redacted backup must not erase credentials already configured on this device.
  if (mode === "replace") {
    const restored = new Set((dump.stores.settings_kv ?? []).map(row => (row as { id: string }).id));
    const current = await db.getAll<{ id: string }>("settings_kv");
    for (const row of current) {
      if (isSecretSetting(row.id) && !restored.has(row.id)) ops.push({ store: "settings_kv", put: row });
    }
  }
  await db.atomic("kernel", ops, undefined, undefined, { requireIdle: true, bumpMemoryVersion: true });
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
