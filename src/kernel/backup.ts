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
  for (const name of STORES) {
    stores[name] = await db.getAll(name);
  }
  return {
    app: "pastpoint",
    version: 1,
    exportedAt: new Date().toISOString(),
    stores,
  };
}

export function parseDump(raw: unknown): PastpointDump {
  if (!raw || typeof raw !== "object") throw new Error("不是过点星备份文件。");
  const rec = raw as Record<string, unknown>;
  if (rec.app !== "pastpoint") throw new Error("不是过点星备份文件。");
  if (!rec.stores || typeof rec.stores !== "object") throw new Error("备份里没有数据仓。");
  return rec as PastpointDump;
}

export async function importPastpoint(dump: PastpointDump, mode: "replace" | "merge") {
  for (const name of STORES) {
    const rows = dump.stores[name];
    if (!Array.isArray(rows)) continue;
    if (mode === "replace") {
      await db.clearStore("kernel", name);
    }
    for (const row of rows) {
      if (!row || typeof row !== "object" || !("id" in row) || typeof (row as { id: unknown }).id !== "string") {
        continue;
      }
      await db.put("kernel", name, row as { id: string });
    }
  }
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
