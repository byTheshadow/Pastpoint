import { STORE_OWNERS, db, type StoreName } from "./storage";

const STORES = Object.keys(STORE_OWNERS) as StoreName[];

export type PastpointDump = {
  app: "pastpoint";
  version: 1;
  exportedAt: string;
  stores: Partial<Record<StoreName, unknown[]>>;
};

export async function exportPastpoint(): Promise<PastpointDump> {
  const stores: PastpointDump["stores"] = {};
  const database = await db.open();
  const tx = database.transaction(STORES, "readonly");
  await Promise.all(STORES.map(name => new Promise<void>((resolve, reject) => {
    const req = tx.objectStore(name).getAll();
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      stores[name] = name === "kernel_meta"
        ? req.result.filter(row => !String(row.id).startsWith("lease_")) : req.result;
      resolve();
    };
  })));
  return { app: "pastpoint", version: 1, exportedAt: new Date().toISOString(), stores };
}

export function parseDump(raw: unknown): PastpointDump {
  if (!raw || typeof raw !== "object") throw new Error("不是过点星备份文件。");
  const rec = raw as Record<string, unknown>;
  if (rec.app !== "pastpoint" || rec.version !== 1) throw new Error("备份格式或版本不支持。");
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
      xifang_rooms: ["kind", "status", "createdAt"],
      xifang_messages: ["roomId", "body", "createdAt", "layer"],
      memory_notes: ["content", "createdAt"],
      kuolie_trials: ["status", "writerA", "writerB"],
      kernel_skins: ["writerId"],
    };
    if (rows.some(row => (required[name] ?? []).some(key => typeof row[key] !== "string")))
      throw new Error("备份缺少必要字段：" + name);
  }
  return rec as PastpointDump;
}

export async function importPastpoint(input: PastpointDump, mode: "replace" | "merge") {
  const dump = parseDump(input);
  if (mode === "replace" && STORES.some(name => !Array.isArray(dump.stores[name])))
    throw new Error("备份缺少数据仓，请使用合并恢复或完整备份。");
  const ops: Parameters<typeof db.atomic>[1] = [];
  for (const name of STORES) {
    const rows = dump.stores[name];
    if (!Array.isArray(rows)) continue;
    if (mode === "replace") ops.push({ store: name, clear: true });
    for (const row of rows) ops.push({ store: name, put: row as { id: string } & Record<string, unknown> });
  }
  await db.atomic("kernel", ops, undefined, undefined, { requireIdle: true });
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
