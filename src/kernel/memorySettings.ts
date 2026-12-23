import { db } from "./storage";

export type MemorySettings = { enabled: boolean; messageThreshold: number; hours: number; onSceneEnd: boolean };
export const DEFAULT_MEMORY_SETTINGS: MemorySettings = { enabled: true, messageThreshold: 20, hours: 24, onSceneEnd: true };
export async function loadMemorySettings(): Promise<MemorySettings> {
  const row = await db.get<{ value: string }>("settings_kv", "memory_settings");
  if (!row) return DEFAULT_MEMORY_SETTINGS;
  try {
    const value = JSON.parse(row.value) as Partial<MemorySettings>;
    return {
      enabled: typeof value.enabled === "boolean" ? value.enabled : true,
      messageThreshold: Math.max(4, Math.min(40, Number(value.messageThreshold) || 20)),
      onSceneEnd: typeof value.onSceneEnd === "boolean" ? value.onSceneEnd : true,
      hours: Math.max(1, Math.min(720, Number(value.hours) || 24)),
    };
  } catch { return DEFAULT_MEMORY_SETTINGS; }
}
export function saveMemorySettings(value: MemorySettings) {
  return db.put("settings", "settings_kv", { id: "memory_settings", value: JSON.stringify(value) });
}