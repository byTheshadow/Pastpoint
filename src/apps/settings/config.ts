import { db } from "@kernel/storage";
import type { LlmConfig } from "@kernel/llm";

const IDS = {
  base: "api_base",
  key: "api_key",
  model: "api_model",
} as const;

type Row = { id: string; value: string };

async function get(id: string) {
  const row = await db.get<Row>("settings_kv", id);
  return row?.value ?? "";
}

export async function loadLlmConfig(): Promise<LlmConfig> {
  const [baseUrl, apiKey, model] = await Promise.all([
    get(IDS.base),
    get(IDS.key),
    get(IDS.model),
  ]);
  return { baseUrl, apiKey, model };
}

export async function saveLlmConfig(partial: {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}) {
  if (partial.baseUrl !== undefined) {
    await db.put("settings", "settings_kv", { id: IDS.base, value: partial.baseUrl.trim() });
  }
  if (partial.apiKey !== undefined && partial.apiKey.length > 0) {
    await db.put("settings", "settings_kv", { id: IDS.key, value: partial.apiKey });
  }
  if (partial.model !== undefined) {
    await db.put("settings", "settings_kv", { id: IDS.model, value: partial.model });
  }
}

export async function hasStoredKey() {
  const key = await get(IDS.key);
  return key.length > 0;
}
